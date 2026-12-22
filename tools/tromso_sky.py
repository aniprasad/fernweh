"""Grade CC0 skies and integrate light along folded auroral sheets offline."""
import numpy as np
from PIL import Image
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates
from scipy.signal import fftconvolve

from .tromso_data import GRIDS, OUT, download, grid


def sky(name):
    file = f'{name}_puresky.jpg'
    path = download(file, 'https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/' + file)
    with Image.open(path) as im:
        return np.asarray(im.crop((0, 0, im.width, im.height // 2)).resize((4096, 1024), Image.Resampling.LANCZOS),
                          dtype=np.float32) / 255


def store(name, rgb, quality):
    Image.fromarray(np.clip(rgb * 255 + .5, 0, 255).astype(np.uint8)).save(OUT / name, quality=quality, method=6)


def reflection(dusk):
    # Midspan light probe for brushed steel, never used as a scenery backdrop.
    angle = np.linspace(-np.pi, np.pi, 1024, endpoint=False)
    distance = np.geomspace(1, 30000, 896)[:, None]
    x, z = np.cos(angle)*distance - 7, np.sin(angle)*distance - 4
    terrain = np.zeros_like(x)
    for name in ['fells', 'town', 'near']:
        width, step, cx, cz = GRIDS[name]
        u, v = (x-cx)/step + width/2-.5, (z-cz)/step + width/2-.5
        use = (u >= 0) & (v >= 0) & (u < width-1) & (v < width-1)
        terrain[use] = map_coordinates(grid(name), [v[use], u[use]], order=1)
    silhouette = np.maximum.accumulate(np.arctan2(terrain-223, distance), axis=0)
    elevations = np.linspace(np.pi/2, -np.pi/2, 512)
    result = np.zeros((512, 1024, 3))
    cols = np.rint((.27+np.arctan2(-np.cos(angle),-np.sin(angle))/(2*np.pi))*dusk.shape[1]).astype(int)
    result[:256] = dusk[::4, cols % dusk.shape[1]]
    for col in range(1024):
        at = np.searchsorted(silhouette[:,col], elevations)
        hit = at < len(distance)
        j = at[hit]
        y = terrain[j,col]
        shade = .61-.25*np.clip((terrain[j,col]-terrain[j-1,col])/(distance[j,0]-distance[j-1,0]), 0, 1)
        snow = shade[:,None] * [.87, .92, 1.]
        color = np.where((y < .2)[:,None], [.19, .27, .39], snow)
        mist = 1 - np.exp(-distance[j]/9000)
        result[hit,col] = color*(1-mist) + mist*[.56,.64,.78]
    return result


def curtains():
    # Lower edge of each curtain: azimuth west of north, apparent elevation,
    # emission. A fold can cross the same meridian several times.
    ribbons = [
        [(2.87,.09,0), (2.23,.11,.29), (1.72,.146,.38), (1.39,.219,.47),
         (1.21,.27,.81), (1.01,.31,.48), (.8,.316,.86), (.674,.279,.55),
         (.721,.243,.53), (.807,.236,.79), (.776,.273,.49), (.52,.335,.62),
         (.253,.327,.82), (.02,.233,.48), (-.25,.196,.49), (-.61,.17,.18),
         (-1.04,.13,.26), (-1.64,.075,0)],
        [(2.55,.074,0), (1.5,.093,.12), (1.08,.156,.24), (.958,.192,.16),
         (.722,.175,.1), (.51,.149,.26), (.07,.163,.41), (-.39,.147,.15),
         (-.56,.116,.18), (-1.12,.096,0)],
        [(2.2,.127,0), (1.9,.206,.21), (1.63,.332,.23), (1.52,.52,.27),
         (1.61,.58,.21), (1.67,.503,.16), (1.38,.457,.13), (.89,.49,.12),
         (.35,.61,0)],
    ]
    rng = np.random.default_rng(421)
    h, w = 768, 3072
    field = np.zeros((h, w, 3), dtype=np.float32)
    for i, path in enumerate(ribbons):
        length = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0)[:, :2], axis=1))]
        t = np.linspace(0, length[-1], int(2600*length[-1]))
        az, base, strength = CubicSpline(length, path)(t).T

        def noise(scale):
            s = gaussian_filter1d(rng.normal(size=len(t)), scale)
            return s / s.std()

        base += .012*noise(117) + .003*noise(37) + .0012*noise(6)
        az += .009*noise(66) + .002*noise(12)
        intensity = np.exp(.39*noise(185) + .26*noise(46) + .28*noise(9) + .26*noise(2))
        density = np.zeros((h, w), dtype=np.float32)
        np.add.at(density, (np.rint(base*h).astype(int), np.rint((.5+az/(2*np.pi))*w).astype(int)),
                  np.maximum(0, strength)*intensity*w/(2*np.pi*2600))
        # A sharp lower rim, the main green emission, then a soft reddish
        # component higher up. Integrate overlapping columns before toning.
        for channel, (rise, fall, width, blur) in enumerate([(.006,.041,1.5,4),(.018,.114,.66,7),(.115,.183,4,16)]):
            y = np.arange(h) / h * (1.65 if i == 1 else 1)
            profile = (1-np.exp(-y/rise))*np.exp(-y/fall)
            column = fftconvolve(density, profile[:, None], axes=0)[:h]
            field[:, :, channel] += gaussian_filter(column, (blur,width))
    return 1-np.exp(-np.maximum(field,0)*[1.0,.76,.85])


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    dusk = sky('qwantani_dusk_2')
    clouds = np.roll(sky('kloppenheim_07'), 350, axis=1).mean(axis=2, keepdims=True)
    texture = clouds - gaussian_filter(clouds, (42, 42, 0), mode=('reflect','wrap','nearest'))
    y = np.linspace(0, 1, dusk.shape[0], dtype=np.float32)[:, None, None]
    dusk = dusk**1.54 * [.93, 1.02, 1.15] + texture * (.25 + .48 * y)
    store('dusk.webp', dusk, 91)
    store('reflection.webp', reflection(dusk), 84)
    stars = sky('qwantani_night').mean(axis=2, keepdims=True)
    # Remove the source's local light dome; only keep the fine structure.
    stars -= gaussian_filter(stars, (22, 22, 0), mode=('reflect','wrap','nearest'))
    store('stars.webp', np.repeat((stars-.09) * 2.7, 3, axis=2), 86)
    store('curtains.webp', curtains(), 94)
