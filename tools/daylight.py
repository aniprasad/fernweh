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


def project_face(height, tone, x0, z0, bearing, top, step, width):
    """Unwrap the vertical face from the telescope, not straight down from the air."""
    eye_x, eye_z, eye_y = 786, -413, 2231
    # Bound all ray marches to this source tile. A first crossing gives
    # the visible ledge, even where the ridge folds back on itself.
    distance = np.arange(10., 11200., 1.5, dtype=np.float32)[:, None]
    slopes = np.tan(np.deg2rad(top - (np.arange(1024)+.5)*step))
    data = np.zeros((1024, width, 3), np.float32)
    for part in np.array_split(np.arange(width), width//64):
        a = np.deg2rad(bearing + (part+.5) * step)
        xx = ((eye_x-x0-1) + np.sin(a)*distance) * .5
        zz = ((eye_z-z0-1) - np.cos(a)*distance) * .5
        levels = ndimage.map_coordinates(height, [zz, xx], order=1, cval=-1e6)
        profile = (levels - eye_y) / distance
        horizon = np.maximum.accumulate(profile, axis=0)
        for k, i in enumerate(part):
            index = np.searchsorted(horizon[:, k], slopes)
            valid = index < len(distance)
            j = index[valid]
            if not j.size:
                continue
            factor = (slopes[valid] - profile[j-1, k]) / np.maximum(1e-9, profile[j, k]-profile[j-1, k])
            x = xx[j-1, k] + factor * (xx[j, k] - xx[j-1, k])
            z = zz[j-1, k] + factor * (zz[j, k] - zz[j-1, k])
            for channel in range(3):
                data[valid, i, channel] = ndimage.map_coordinates(tone[:, :, channel], [z, x], order=1)
    # Dilate only outside the skyline, so linear sampling cannot fetch black
    # along the edge or from unseen valleys as the cabin moves.
    missing = np.all(data == 0, axis=2)
    nearest = ndimage.distance_transform_edt(missing, return_distances=False, return_indices=True)
    data[missing] = data[nearest[0][missing], nearest[1][missing]]
    return Image.fromarray(np.rint(data*255).astype(np.uint8))


def summit_detail(points, height, ortho, x0, z0, projection):
    """Keep the actual two-metre skyline as seen through the lookout lens."""
    rows, cols = height.shape
    if not np.isfinite(height).all() or height.min() < 0:
        raise ValueError("Missing mountain survey data")
    x = x0 + 1 + 2*np.arange(cols)
    z = z0 + 1 + 2*np.arange(rows)[:, None]
    dx, dz = x - 786, z + 413
    distance = np.hypot(dx, dz)
    slope = (height-2231) / distance
    angles = np.rint(np.arctan2(dx, dz) * 2400).astype(np.int32)
    angles -= angles.min()
    skyline = np.full(angles.max()+1, -np.inf)
    np.maximum.at(skyline, angles, slope)
    edge = np.minimum(np.minimum(x-x0, x0+2*cols-x), np.minimum(z-z0, z0+2*rows-z))
    select = (edge > 80) & (height > 2270)
    rim = select & (slope == skyline[angles])

    # The same surface supplies small shadows and details on faces too
    # steep to read well from an orthophoto alone.
    south, east = np.gradient(height, 2.)
    normal = 1 / np.sqrt(1 + south*south + east*east)
    facing = normal * (11 - 9*east - 5*south) / np.sqrt(227)
    contrast = facing - ndimage.gaussian_filter(facing, 13)
    recess = height - ndimage.gaussian_filter(height, 5)
    # A vertical cliff can rise tens of metres between two raster cells.
    # Suppress that sampling artefact rather than drawing long streaks.
    confidence = np.clip((normal-.06)*2.9, 0, 1)
    field = .5 + np.clip(.48*contrast + .021*recess*normal, -.42, .42)*confidence
    grey = np.asarray(Image.fromarray(ortho).convert("L"), np.float32)/255
    coarse = ndimage.gaussian_filter(grey, 4)
    detail = np.clip(.5 + (grey - coarse) * confidence, 0, 1)
    grey = coarse + (grey - coarse) * confidence
    tone = np.stack([grey, field, detail], axis=2)
    image = project_face(height, tone, x0, z0, *projection)

    inside = ((points[:, 0] >= x0) & (points[:, 0] < x0+2*cols)
              & (points[:, 1] >= z0) & (points[:, 1] < z0+2*rows))
    px, pz, ph = points[inside].T
    samples = [(pz-z0-1)/2, (px-x0-1)/2]
    weight = ndimage.map_coordinates(edge, samples, order=1).clip(0, 80)/80
    weight *= np.clip((ph-2210)/60, 0, 1)
    points[inside, 2] += weight*(ndimage.map_coordinates(height, samples, order=1, mode="nearest")-ph)

    # Add rock ribs and breaks of slope at a bounded cost away from the crest.
    strength = np.where(select & (slope > skyline[angles]-.19), abs(recess), 0.)
    ribs = (strength > 4.) & (strength == ndimage.maximum_filter(strength, 19))
    j, i = np.where(rim | ribs)
    extra = np.column_stack((x[i], z[j, 0], height[j, i]))
    occupied = set(zip(px, pz))
    keep = [(a, b) not in occupied for a, b in extra[:, :2]]
    return np.vstack((points, extra[keep])), image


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


def roof_heights(out, size, step):
    roofs = Image.new("F", (size, size))
    draw = ImageDraw.Draw(roofs)
    raw = np.fromfile(out/"village.bin", "<i2").reshape(-1, 12)
    triangles = raw[:, :9].reshape(-1, 3, 3)*.1
    levels = triangles[:, :, 1].mean(axis=1)
    for i in np.argsort(levels):
        draw.polygon([(x/step+size/2, z/step+size/2) for x, _, z in triangles[i]], fill=float(levels[i]))
    return np.asarray(roofs)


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
    buildings = np.maximum(roof_heights(out, size, 1) - ground, 0.)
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
