"""Bake terrain lighting and contact shadows for Fernweh's fixed summer morning."""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage, interpolate


def refine_ridges(points, dem):
    """Spend extra triangles on visible Alpine silhouettes, not unseen valleys."""
    axis = np.arange(-1150, 1151)
    x, z = np.meshgrid(axis * 10, axis * 10)
    height = dem[850:3151, 850:3151]
    radius = np.hypot(x, z)
    visible = np.zeros_like(height, bool)
    angles = np.arange(4096) * (2*np.pi/4096)
    # The sightlines change significantly on the ascent. Cover three windows
    # along the trip, including the view from the open-air deck.
    for east, south, eye in [(-580, 260, 1360), (30, -70, 1720), (790, -417, 2231)]:
        for a in np.split(angles, 8):
            reach = np.arange(1, 1500)[:, None]
            i = np.rint(east/10 + reach * np.cos(a)).astype(int) + 1150
            j = np.rint(south/10 + reach * np.sin(a)).astype(int) + 1150
            i, j = i.clip(0, 2300), j.clip(0, 2300)
            slope = (height[j, i] - eye) / reach
            # Ignore the station's own footprint. Allow neighbouring faces to
            # become visible as the camera moves between the sample points.
            slope[:6] = -1000
            seen = slope + .06 > np.maximum.accumulate(slope, axis=0)
            visible[j[seen], i[seen]] = True
    visible = ndimage.maximum_filter(visible, 7) & (radius > 1150) & (radius < 11200)
    # New vertices only on points of maximum projected error. Retain the
    # original floor and stem elevations in the near field.
    for _ in range(5):
        render = interpolate.LinearNDInterpolator(points[:, :2], points[:, 2])
        error = np.zeros_like(height)
        error[visible] = abs(render(x[visible], z[visible]) - height[visible]) * 900 / radius[visible]
        peaks = np.flatnonzero((error > .86) & (error == ndimage.maximum_filter(error, 5)))
        if not len(peaks):
            break
        idx = peaks[np.argsort(error.flat[peaks])[-15600:]]
        points = np.vstack([points, np.column_stack((x.flat[idx], z.flat[idx], height.flat[idx]))])
        visible.flat[idx] = False
    return points


def refine_span(points, ground):
    # Native two-metre cell centres are on odd metres. A half-cell offset
    # averages across the cliff edge at the lookout, rounding its silhouette.
    samples = []
    for x0, x1, z0, z1, tolerance in [(251, 1091, -747, -35, .48), (-945, -465, 85, 565, .85)]:
        x, z = np.meshgrid(np.arange(x0, x1, 2), np.arange(z0, z1, 2))
        survey = ground[(1899+z)//2, (1699+x)//2]
        graded = ((np.maximum(abs(x-772), abs(z+447)) <= 25)
                  | (np.maximum(abs(x+705), abs(z-325)) <= 48))
        samples.append(np.column_stack((x[~graded], z[~graded], survey[~graded])))
        for size in (7, 5, 3, 3, 3, 1):
            local = points[(points[:, 0] > x0-120) & (points[:, 0] < x1+120)
                           & (points[:, 1] > z0-120) & (points[:, 1] < z1+120)]
            approx = interpolate.LinearNDInterpolator(local[:, [1, 0]], local[:, 2])(z, x)
            error = np.abs(approx - survey)
            error[graded] = 0
            peaks = np.flatnonzero((error > tolerance) & (error == ndimage.maximum_filter(error, size)))
            if not len(peaks):
                break
            points = np.vstack((points, np.column_stack((x.flat[peaks], z.flat[peaks], survey.flat[peaks]))))

    # On a regular grid the global triangulation can choose a different
    # diagonal than either local mesh. Retain any remaining sharp breaks.
    samples = np.concatenate(samples)
    for _ in range(4):
        surface = interpolate.LinearNDInterpolator(points[:, [1, 0]], points[:, 2])
        missed = np.abs(surface(samples[:, [1, 0]]) - samples[:, 2]) > 1.25
        if not missed.any():
            return points
        points = np.vstack((points, samples[missed]))
    return points


def sunlight(height, step):
    # Sweep a horizon from the east. At each metre west the ray rises 11/9 m
    # toward the sun and samples 5/9 m to the south (same vector as the scene).
    horizon = height[:, -1].copy()
    gap = np.empty_like(height)
    for i in range(height.shape[1]-1, -1, -1):
        horizon[:-1] = (4*horizon[:-1] + 5*horizon[1:]) / 9
        horizon -= step * 11/9
        gap[:, i] = height[:, i] - horizon
        np.maximum(horizon, height[:, i], out=horizon)
    return np.clip(.5 + gap / step, 0, 1)


def pack(target, *fields, size):
    channels = []
    for field in fields:
        source = Image.fromarray((field.clip(0, 1)*255 + .5).astype(np.uint8))
        channels.append(source.resize((size, size), Image.Resampling.LANCZOS))
    Image.merge("RGB", channels).save(target, quality=94, method=5)


def bake_light(out, regional, ground):
    # Red: lit face direction. Green: whether the sun clears the ridgeline.
    # Blue: sky occlusion from surrounding ridges and shallow gullies.
    dz, dx = np.gradient(regional, 10.)
    diffuse = (11-9*dx-5*dz) / np.sqrt(227 * (1 + dx*dx + dz*dz))
    sky = np.ones_like(regional)
    for radius in [3, 16, 68]:
        surroundings = ndimage.uniform_filter(regional, 2*radius+1)
        sky -= .22 * np.clip((surroundings-regional) / (radius*3), 0, 1)
    pack(out/"relief.webp", diffuse*.5+.5, sunlight(regional, 10.), sky, size=2048)

    # One metre per sample, centred on the cableway. Project actual surveyed
    # roofs and LiDAR crowns onto the ground so they don't float above it.
    size = 3072
    base = np.arange(size, dtype=np.float32) - size/2 + .5
    ground = ndimage.map_coordinates(ground, np.meshgrid((1900+base)/2-.5, (1700+base)/2-.5,
                                    indexing="ij"), order=1)
    roofs = Image.new("F", (size, size))
    draw = ImageDraw.Draw(roofs)
    raw = np.fromfile(out/"village.bin", "<i2").reshape(-1, 12)
    triangles = raw[:, :9].reshape(-1, 3, 3)*.1
    levels = triangles[:, :, 1].mean(axis=1)
    for i in np.argsort(levels):
        triangle = triangles[i]
        draw.polygon([(x+size/2, z+size/2) for x, _, z in triangle], fill=float(levels[i]))
    buildings = np.maximum(np.asarray(roofs) - ground, 0.)
    surface = ground + buildings
    trees = np.fromfile(out/"trees.bin", "<i2").reshape(-1, 4)*.1
    for x, y, z, h in trees:
        radius = int(np.ceil(h*.17))
        j, i = round(z+size/2), round(x+size/2)
        extent = np.arange(-radius, radius) + .5
        cone = y + h * (1 - .68 * np.hypot(extent[:, None], extent) / radius)
        patch = surface[j-radius:j+radius, i-radius:i+radius]
        np.maximum(patch, cone, out=patch)
    shade = sunlight(surface, 1.) * np.clip(1. - .24*(surface-ground), 0, 1)
    nearby = ndimage.gaussian_filter((surface-ground).clip(0, 8)/8, 2.2)
    # 2 m micro-relief is useful at the two stops, but not at the horizon.
    dz, dx = np.gradient(ground)
    steepness = 1 / np.sqrt(1 + dx*dx + dz*dz)
    incidence = (11 - 9*dx - 5*dz) * steepness / np.sqrt(227)
    pack(out/"contact.webp", ndimage.gaussian_filter(shade, .9) * (1-.36*nearby),
         incidence*.5+.5, steepness, size=2048)


def alpine_meadow(out, mesh):
    """Small patches of foliage where the actual orthophoto shows meadow."""
    rng = np.random.default_rng(711)
    ground = interpolate.LinearNDInterpolator(mesh[:, [1, 0]], mesh[:, 2])
    ridge = np.asarray(Image.open(out/"ridge.webp")).astype(np.float32)
    # A dense collar around the footpath and a few clumps beyond. Leave the
    # paths, roofs, cliff and service buildings in the photograph unobscured.
    x, z = rng.uniform([729, -500], [919, -230], size=(108000, 2)).T
    h = ground(z, x)
    dz = ground(z+.5, x)-ground(z-.5, x)
    dx = ground(z, x+.5)-ground(z, x-.5)
    r, g, b = ridge[((z+447)*4+1024).astype(int), ((x-772)*4+1024).astype(int)].T
    d = np.hypot(x-788, z+416)
    density = .65 / (1 + (d/85)**2)
    density *= .82 + .18*np.cos(x*.72 + np.sin(z)) * np.sin(z*.46)
    keep = ((g > r*1.05) & (g > b*1.16) & (g > 54) & (np.hypot(dx, dz) < .86)
            & (rng.random(len(h)) < density))
    samples = np.column_stack(((x[keep]-772)*100, (h[keep]-2229.5)*100, (z[keep]+447)*100, g[keep]))
    np.rint(samples).astype('<i2').tofile(out/"meadow.bin")
    print(f"Meadow: {len(samples)} tufts")
