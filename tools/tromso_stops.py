"""Rebuild the Fjellheisen snow masks, lookout map and preview riders."""
from pathlib import Path
import subprocess

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter, map_coordinates

from .tromso_data import GRIDS, grid


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public' / 'tromso' / 'stops'
PX = 96  # same metre grid as the walking surfaces, x = -26.5 to -10.5
SIZE = 16 * PX


def chart():
    # Matte ink and shaded contours. The labels are typeset onto this
    # north-up square in the station, at 7,300 m per panel.
    n, step, cx, cz = GRIDS['town']
    axis = (np.arange(1024, dtype=np.float32)+.5)*7300/1024
    u, v = (axis-5520-cx)/step, (axis-4880-cz)/step
    h = map_coordinates(grid('town'), np.broadcast_arrays(v[:,None]+(n-1)/2, u+(n-1)/2), order=1)
    sky = gaussian_filter(h, 1.15)
    dz,dx = np.gradient(sky,7300/1024)
    hill = np.clip(.26*(dx+dz)-.31*h/500, -.36,.21)
    contours = np.abs(sky/40 - np.rint(sky/40)) < np.clip(.11*np.hypot(dx,dz),.018,.08)
    tint = 1+hill-.13*contours
    result = np.where((h>.08)[:,:,None], [225,219,191]*tint[:,:,None], [62,106,120])
    Image.fromarray(np.clip(result,0,255).astype('uint8')).save(OUT/'island.webp',quality=92,method=6)


def soles():
    # Packed heel, broken lugs under the ball and an uncompressed arch.
    image = Image.new('L', (32, 72))
    d = ImageDraw.Draw(image)
    d.rounded_rectangle((6, 41, 26, 68), 7, 166)
    d.ellipse((4, 3, 28, 41), 188)
    for y in [11, 18, 25, 32, 48, 57, 63]:
        d.line([(2, y - 4), (16, y + 2), (30, y - 4)], 16, 3)
    d.line((16, 3, 17, 39), 48, 2)
    return image.filter(ImageFilter.GaussianBlur(.85))


def tracks(canvas, route, rng):
    boot = soles()
    left = 1
    for a, b in zip(route, route[1:]):
        a = np.array(a)
        delta = b - a
        length = np.linalg.norm(delta)
        stride = delta / length
        d = rng.uniform(.12, .53)
        while d < length:
            left *= -1
            x, z = a + stride * d + left * np.array([-stride[1], stride[0]]) * rng.uniform(.07, .17)
            heading = np.degrees(np.arctan2(-stride[0], -stride[1])) + rng.uniform(-11, 11) + left * 5
            size = rng.uniform(.87, 1.17) * PX
            patch = boot.resize((round(size * .142), round(size * .31)), Image.Resampling.LANCZOS)
            patch = patch.rotate(heading, resample=Image.Resampling.BICUBIC, expand=True)
            u, v = round((x + 26.5) * PX - patch.width / 2), round((z + 8) * PX - patch.height / 2)
            canvas.paste(int(rng.integers(67, 239)), (u, v, u + patch.width, v + patch.height), patch)
            d += rng.uniform(.46, .73)


def yard():
    # Passenger berth coordinates. The bend at the bottom of Solliveien
    # follows the last driveway in N50. The turnaround and bays are inferred.
    rng = np.random.default_rng(553)
    ppm, size = 16, 1280
    x = np.arange(size, dtype=np.float32)[None, :]/ppm-48
    z = np.arange(size, dtype=np.float32)[:, None]/ppm-52
    wear = Image.new('L', (size, size))
    draw = ImageDraw.Draw(wear)

    def drive(route, width, intensity):
        points = np.array(route)
        t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
        samples = np.linspace(0, t[-1], int(t[-1]*ppm))
        lane = CubicSpline(t, points)(samples)
        normal = np.gradient(lane, axis=0)[:, ::-1]*[1, -1]
        normal /= np.linalg.norm(normal, axis=1)[:, None]

        def path(at, span, color):
            pts = ((lane + [48, 52] + normal*at)*ppm).ravel().tolist()
            draw.line(pts, int(color), max(1, round(span*ppm)), joint='curve')

        path(0, width, intensity)
        for _ in range(8):
            drift = rng.normal(0, .37) + .14*np.sin(samples*rng.uniform(.09,.32)+rng.uniform(0,6))
            for side in [-1, 1]:
                path((side*.79+drift)[:, None], rng.uniform(.10,.21), intensity+rng.uniform(-28,65))

    drive([(-4.9,-41),(-3.7,-35.7),(-2.72,-24.41),(-7,-19),(-11.32,-15.1),(-16.7,-11),
           (-22.9,-10.2),(-26.6,-7.35),(-26.4,-2.4),(-24.2,.1)], 5.7, 145)
    drive([(-3.4,-31),(-2.5,-22),(1,-16.6),(8,-15.4),(13,-13),(14.6,-8.7),(14.2,4.8)], 4.8, 117)
    drive([(12,-14.6),(6.35,-15.9),(-1,-16.1),(-9.46,-14.88),(-15.36,-12.5)], 5.2, 119)
    drive([(-20.9,-9.85),(-25.2,-9.1),(-27.1,-6.4),(-27.35,-2.4),(-26.96,2.8)], 3.6, 91)
    # Compaction, contact shade and light spill are separate, so their
    # balance can change smoothly as the evening gets darker.
    shade = np.zeros((size,size), np.float32)
    light = np.zeros_like(shade)

    def footprint(cx, cz, w, d, amount, blur):
        u = np.maximum(0, np.abs(x-cx)-w*.5)
        v = np.maximum(0, np.abs(z-cz)-d*.5)
        np.maximum(shade, amount*np.exp(-(u*u+v*v)/blur**2), out=shade)

    for cx, cz, width, length in [(-7.2,-9.1,2.1,5.65),(-2.97,-8.7,1.84,4.24),
                                   (.25,-8.8,1.84,4.32),(6.19,-8.8,1.89,4.34),(9.4,-8.6,1.85,4.14)]:
        drive([(cx-4,-16.6),(cx-1.1,-15.9),(cx,-13.9),(cx,cz)], 2.55, 82)
        footprint(cx, cz, width, length, .93, .64)
    footprint(2.33, 0, 19.0, 9.72, .97, 2.6)
    footprint(-12.6, 0, 12.6, 9.94, .74, 2.2)
    footprint(-18.4, 0, 7.3, 10.18, .36, 1.8)
    footprint(17.83, .3, .79, 24, .69, 2.1)
    footprint(-23.3, 6.22, 8, 1.27, .59, 1.7)
    for cx, cz, radius, strength in [(-23.4,-7.4,5,.84),(-20.77,4.6,3.3,.53),(-14,-5,3.1,.58),
                                      (13.73,4.5,4.7,.92),(12,-10,5.5,.57),(-2.8,-23.5,4.8,.7),
                                      (-.2,4,4.1,.51),(7,4,4.1,.46),(-6,4.4,4.8,.55)]:
        light += strength*np.exp(-((x-cx)**2+(z-cz)**2)/(radius*radius))
    rough = rng.normal(0,1,shade.shape).astype(np.float32)
    slush = gaussian_filter(np.array(wear, dtype=np.float32)/255, .9)
    slush *= 1+.47*gaussian_filter(rough,1.2)+1.5*gaussian_filter(rough,6)
    packed = np.stack([slush,shade,light], axis=2)
    Image.fromarray(np.clip(255*packed,0,255).astype('uint8')).save(OUT/'yard.webp',quality=91,method=6)


def snow(upper):
    rng = np.random.default_rng(1854 + upper)
    x = (np.arange(SIZE, dtype=np.float32)[None, :] + .5) / PX - 26.5
    z = (np.arange(SIZE, dtype=np.float32)[:, None] + .5) / PX - 8

    def noise(cells, rows=None):
        tile = Image.fromarray(rng.standard_normal((rows or cells, cells), dtype=np.float32))
        return np.asarray(tile.resize((SIZE, SIZE), Image.Resampling.BICUBIC))

    drift = .14 * noise(14, 9) + .084 * noise(48, 23) + .036 * noise(114) + .046 * noise(512)
    if upper:
        edge = np.minimum(np.minimum(x + 26, -10 - x), np.minimum(z + 8, 5.6 - z))
        snow = .085 + .79 * np.exp(-np.maximum(0, edge) * 1.7) + .064 * noise(240, 23)
        snow += .23 * np.exp(-((z + 5.7) ** 2) / 2.2) + .105 * noise(18, 28) + drift
        paths = [
            [(-11, .64), (-18, .1), (-19.3, -2.4), (-19.7, -7.3)],
            [(-25, -6.91), (-20, -5.7), (-17, -5.3), (-14, -6.9)],
            [(-21, 5), (-22, 2.7), (-24, -.3), (-25, -5.8)],
            [(-10.8, -5.8), (-12.6, -6.7), (-18, -6.6), (-23, -7.1)],
        ]
    else:
        windrow = np.abs(z - .21 * np.sin(.9 * x)) + .09 * noise(16)
        snow = np.clip((windrow - .6) * .39, 0, .85) + .23 + drift
        snow -= .39 * np.exp(-((x + 12.3) ** 2) / 2) + .16 * np.exp(-(z - 1.3) ** 2)
        snow += .15 * noise(19, 84) + .08 * noise(590)
        paths = [
            [(-25, -.6), (-19, -1.11), (-16, -.5), (-12, 0)],
            [(-23, -1.8), (-15.1, -3.59), (-14.4, -4.29)],
            [(-11.3, 2.87), (-14.8, 2.2), (-19, 1.33), (-22, .5)],
            [(-11.7, .2), (-14, .8), (-16, 1.5), (-18.4, 3.1), (-21, 3.82)],
        ]
    marks = Image.new('L', (SIZE, SIZE))
    for path in paths:
        tracks(marks, path, rng)
    pressure = np.asarray(marks, dtype=np.float32) / 255
    ridge = np.asarray(marks.filter(ImageFilter.GaussianBlur(1.7)), dtype=np.float32) / 255
    mask = np.clip(snow, .04, .97) + .83 * ridge - 1.44 * pressure
    Image.fromarray(np.clip(255 * mask, 0, 255).astype('uint8')).save(
        OUT / ('terrace.webp' if upper else 'approach.webp'), quality=82, method=6)


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True, parents=True)
    chart()
    yard()
    for top in [True, False]:
        snow(top)
    with Image.open(ROOT / 'public' / 'wengen' / 'visitors.webp') as image:
        subprocess.run(['node', '--experimental-strip-types', 'tools/tromso_stops.mjs'], cwd=ROOT,
                       input=image.convert('RGBA').tobytes(), check=True)
