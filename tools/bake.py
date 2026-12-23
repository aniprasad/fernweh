"""Build the small, redistributable Wengen scene. Not needed to run the game.

Python 3.10+, numpy, scipy, Pillow with libtiff and WebP, requests.
Source: Federal Office of Topography swisstopo, in Swiss LV95 metres.
"""
import gzip
import math
import re
import struct
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import requests
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage, interpolate, spatial
from .daylight import alpine_meadow, bake_light, refine_ridges, refine_span, summit_detail, sunlight
from .facades import build_atlas
from .foliage import spruces


ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache" / "swiss"
OUT = ROOT / "public" / "wengen"
E, N = 2637700, 1162100  # scene origin; +x is east, +z is south
DOCKS = [(-705, 325, 1282.5), (772, -447, 2229.5)]


def download(url):
    name = url.split("?")[0].split("/")
    path = CACHE / ("-".join(name[-3:]) if name[-1].endswith((".jpeg", ".terrain")) else name[-1])
    if not path.exists():
        time.sleep(.4)  # four workers at most; stay below the WMTS fair-use limit
        response = requests.get(url, timeout=60, headers={"User-Agent": "Fernweh/0.2 (scenery preparation)"})
        response.raise_for_status()
        path.write_bytes(response.content)
    return path


def each_tile(fn, tiles):
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(fn, tiles))


def swiss_file(product, edition, tile, suffix):
    stem = f"{product}_{edition}_{tile}"
    return download(f"https://data.geo.admin.ch/ch.swisstopo.{product}/{stem}/{stem}_{suffix}")


def mosaic(product, edition, east, north, count, rows=None, editions=None):
    color = product == "swissimage-dop10"
    rows = rows or count
    shape = (500 * rows, 500 * count)
    data = np.empty((*shape, 3), np.uint8) if color else np.empty(shape, np.float32)

    def tile(cell):
        i, j = cell
        suffix = "2_2056.tif" if color else "2_2056_5728.tif"
        key = f"{east+i}-{north+rows-1-j}"
        path = swiss_file(product, (editions or {}).get(key, edition), key, suffix)
        with Image.open(path) as image:
            data[j*500:(j+1)*500, i*500:(i+1)*500] = image

    each_tile(tile, np.ndindex(count, rows))
    return data


def summit_survey(points):
    # Tschuggen, Jungfrau, then the contiguous Eiger / Mönch north faces.
    # The canton boundary cuts across two different survey editions.
    dem_years = dict.fromkeys(["2641-1153", "2641-1154"], "2024")
    photo_years = dict.fromkeys(["2644-1156", "2640-1153", "2640-1154",
                                "2641-1153", "2641-1154", "2641-1155"], "2023")
    atlas = Image.new("RGB", (2560, 2048))
    windows = [
        (2637, 1160, 2, 0, 1024, (138, 14, .025, 1280)),
        (2639, 1153, 3, 1280, 1024, (154, 15, .025, 1280)),
        (2642, 1156, 5, 0, 0, (106, 18, .020, 2560)),
    ]
    for e, n, rows, left, top, projection in windows:
        height = mosaic("swissalti3d", "2025", e, n, 3, rows, dem_years)
        ortho = mosaic("swissimage-dop10", "2024", e, n, 3, rows, photo_years)
        points, image = summit_detail(points, height, ortho, e*1000 - E, N - (n+rows)*1000, projection)
        atlas.paste(image, (left, top))
    atlas.save(OUT / "summits.webp", quality=91, method=5)
    return points


def west_wall():
    # The window looks across the valley all the way up. The regional
    # panorama has 14 m texels on this slope; keep the paths and gullies.
    height = mosaic("swissalti3d", "2025", 2630, 1157, 6, 8)
    photo = mosaic("swissimage-dop10", "2024", 2630, 1157, 6, 8)
    if not np.isfinite(height).all() or height.min() <= 0:
        raise ValueError("Missing survey for the west wall")

    # Separate the small ribs from the broad lighting in relief.webp.
    dz, dx = np.gradient(height, 2.)
    up = 1 / np.sqrt(1 + dx * dx + dz * dz)
    exposure = (11 - 9 * dx - 5 * dz) * up / np.sqrt(227.)
    direct = sunlight(height, 2.) * exposure.clip(0, 1)
    facets = direct - ndimage.uniform_filter(direct, 19)
    hollows = (height - ndimage.uniform_filter(height, 31)) * up
    shape = .49 * facets + .17 * np.tanh(hollows / 3.)

    # Open up the shadows in the original photo before relighting.
    grey = np.asarray(Image.fromarray(photo).convert("L"), np.float32) / 255
    soft = ndimage.gaussian_filter(grey, 2.)
    gain = (1 + shape) * (1 + .44 * (grey - soft))
    lift = .062 * (1 - np.clip(soft / .26, 0, 1)) ** 2
    colour = photo.astype(np.float32) / 255 * gain[..., None] + lift[..., None]
    wall = Image.fromarray(np.rint(colour.clip(0, 1) * 255).astype(np.uint8))
    wall.resize((1536, 2048), Image.Resampling.LANCZOS).save(OUT / "west.webp", quality=87, method=6)


def photo(level, step, size, east=0, south=0):
    # Small, fixed near and horizon cutouts of SWISSIMAGE. The middle distance
    # comes from the separate full-resolution 2 m download product.
    x0 = round((E + east - 2420000) / step) - size // 2
    y0 = round((1350000 - N + south) / step) - size // 2
    result = Image.new("RGB", (size, size))

    def tile(cell):
        x, y = cell
        path = download("https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/"
                        f"default/current/2056/{level}/{x}/{y}.jpeg")
        with Image.open(path) as image:
            result.paste(image, (x*256-x0, y*256-y0))

    each_tile(tile, ((x, y) for y in range(y0//256, (y0+size-1)//256+1)
                     for x in range(x0//256, (x0+size-1)//256+1)))
    return result


def save_photo(image, filename, width):
    # Keep the original footprint and georeferencing, but avoid allocating
    # full survey resolution (and its mip chain) for the distant landscape.
    if width < image.width:
        image = image.resize((width, width), Image.Resampling.LANCZOS)
        image = image.filter(ImageFilter.UnsharpMask(radius=1.2, percent=45, threshold=2))
    image.save(OUT / filename, quality=92, method=5)


def degrees(x, z):
    # swisstopo LV95 -> WGS84 approximation for locating distant terrain tiles.
    a, b = (E+x-2600000)/1e6, (N-z-1200000)/1e6
    lon = 2.6779094 + 4.728982*a + .791484*a*b + .1306*a*b*b - .0436*a**3
    lat = 16.9023892 + 3.238272*b - .270978*a*a - .002528*b*b - .0447*a*a*b - .014*b**3
    return lon*100/36, lat*100/36


def regional_heights(region):
    """Sample the two Swiss terrain levels on a common 10 m grid for offline lighting."""
    axis = np.arange(-20000, 20001, 10, dtype=float)
    heights = np.full((len(axis), len(axis)), np.nan, np.float32)
    longitudes, _ = degrees(axis, 0)
    _, latitudes = degrees(0, axis)

    def sample(key):
        # Swiss federal 3D terrain service: quantized-mesh vertices are delta
        # encoded, with unsigned zigzag and a per-tile height range.
        i, j = key
        path = download(f"https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/20250101/{level}/{i}/{j}.terrain?v=1.43646.0")
        raw = path.read_bytes()
        if raw.startswith(b"\x1f\x8b"):
            raw = gzip.decompress(raw)
        low, high = struct.unpack_from("<ff", raw, 24)
        count, = struct.unpack_from("<I", raw, 88)
        packed = np.frombuffer(raw, "<u2", 3*count, 92).astype(np.int32).reshape(3, count)
        u, v, h = np.cumsum((packed >> 1) ^ -(packed & 1), axis=1) / 32767
        # Bound the interpolation work to a single tile plus projection skew.
        col = np.searchsorted(longitudes, np.array([i, i+1]) * step - 180)
        row = np.searchsorted(-latitudes, 90 - np.array([j+1, j]) * step)
        rows = slice(max(0, row[0]-36), row[1]+36)
        cols = slice(max(0, col[0]-36), col[1]+36)
        x, z = np.meshgrid(axis[cols], axis[rows])
        lon, lat = degrees(x, z)
        px, py = (lon+180)/step-i, (lat+90)/step-j
        select = (px >= 0) & (py >= 0) & (px < 1) & (py < 1)
        select &= np.maximum(abs(x), abs(z)) <= extent
        grid = interpolate.LinearNDInterpolator((u, v), low+(high-low)*h)
        heights[rows, cols][select] = grid(px[select], py[select])

    for level, extent in [(11, 20000), (13, 11200)]:
        step = 180 / 2**level
        bounds = np.array([degrees(x, z) for x in [-extent, extent] for z in [-extent, extent]])
        ids = ((bounds + [180, 90])/step).astype(int)
        x0, z0 = ids.min(axis=0)
        x1, z1 = ids.max(axis=0)
        each_tile(sample, ((i, j) for j in range(z0, z1+1) for i in range(x0, x1+1)))

    # Keep the sheer west wall opposite Wengen, not just the immediate route,
    # in the high-resolution swissALTI3D survey. Feather its outside boundary.
    tile = heights[1710:2410, 1530:2230]
    x, z = np.meshgrid(np.arange(700), np.arange(700))
    detail = ndimage.map_coordinates(region, [z*5-.5, x*5-.5], order=1, mode="nearest")
    feather = np.clip(np.minimum.reduce([z, x, 699-x, 699-z])/14, 0, 1)
    tile += (detail - tile) * feather
    if not np.all(np.isfinite(heights)):
        raise ValueError("Missing Swiss terrain samples")
    return heights


def terrain(ground, regional):
    axis = np.rint(225 * np.sinh(np.linspace(-np.arcsinh(20000/225), np.arcsinh(20000/225), 513))).astype("<i2")
    x, z = np.meshgrid(axis.astype(float), axis.astype(float))
    heights = ndimage.map_coordinates(regional, [2000+z/10, 2000+x/10], order=1)
    near = np.maximum(abs(x), abs(z)) < 1240
    heights[near] = ndimage.map_coordinates(ground, [(1164000-N+z[near])/2-.5, (E-2636000+x[near])/2-.5], order=1)
    mesh = save_mesh(x, z, heights, ground, regional)
    print(f"Terrain: {heights.min():.0f}-{heights.max():.0f} m, center {heights[256, 256]:.1f} m")
    return axis, heights, mesh


def save_mesh(x, z, height, ground, regional):
    # Give the near field its own detail budget before refining the skylines.
    outer = np.array([46, 50, 56, 62, 70, 78, 88, 100, 114, 130, 148, 168, 190, 214, 240, 270, 300])
    samples = np.r_[-outer[::-1], np.arange(-42, 43, 2), outer]
    budget = 52000
    # Retain the largest *screen-space* departures from a coarse surface, so
    # a flat meadow costs little and the outline of each peak stays sharp.
    along = np.clip(((x-30)*1477 - (z+66)*772) / (1477**2 + 772**2), -.5, .5)
    distance = np.sqrt((x-1477*along-30)**2 + (z+772*along+66)**2 + (height-1711-947*along)**2)
    keep = np.zeros_like(x, bool)
    keep[::8, ::8] = True
    for _ in range(12):
        surface = interpolate.LinearNDInterpolator((z[keep], x[keep]), height[keep])
        error = np.abs(height - surface(z, x)) * 800 / distance
        candidates = np.flatnonzero((error > 1.45) & (error == ndimage.maximum_filter(error, 3)))
        if not len(candidates):
            break
        available = budget - keep.sum()
        if len(candidates) >= available:
            keep.flat[candidates[np.argsort(error.flat[candidates])[-available:]]] = True
            break
        keep.flat[candidates] = True
    points = np.column_stack((x[keep], z[keep], height[keep]))
    # Concentrate detail at the decks, thinning out towards the far meadows.
    for dx, dz, floor in DOCKS:
        gx, gz = np.meshgrid(samples, samples)
        gx, gz = dx + gx.ravel(), dz + gz.ravel()
        terrain = ndimage.map_coordinates(ground, [(1164000-N+gz)/2-.5, (E-2636000+gx)/2-.5], order=1)
        offset = np.column_stack((gx-dx, gz-dz))
        side, along = offset @ [-.461, -.887], offset @ [.887, -.461]
        blend = np.clip(np.minimum(17-np.abs(along), 18-np.abs(side+1))/5, 0, 1)
        if dx < 0:
            blend = np.maximum(blend, np.clip(np.minimum(23-np.abs(along), 32-np.abs(side+13))/7, 0, 1))
            pit = (side > -4) & (side < 14.5) & (np.abs(along) < 11)
            terrain += blend * (floor - np.where(pit, 2.35, .55) - terrain)
        else:
            terrain += blend * (np.minimum(terrain, floor - .5) - terrain)
        # Preserve survey ridges beyond the platform while removing coincident samples.
        outside = np.max(np.abs(points[:, :2]-[dx, dz]), axis=1) > 48
        site = np.column_stack((gx, gz, terrain))
        near = np.max(np.abs(site[:, :2]-[dx,dz]), axis=1) <= 48
        spacing = spatial.cKDTree(points[outside, :2]).query(site[:, :2])[0]
        points = np.vstack((points[outside], site[near | (spacing > 3)]))
    points = summit_survey(refine_ridges(points, regional))
    return write_mesh(refine_span(points, ground))


def write_mesh(points):
    if len(np.unique(points[:, :2], axis=0)) != len(points) or not np.isfinite(points).all():
        raise ValueError("Invalid or duplicated terrain samples")
    if (points[:, 2] < 0).any() or (points[:, 2] > 6553.5).any():
        raise ValueError("Altitude outside the unsigned decimetre range")
    triangles = spatial.Delaunay(points[:, [1, 0]]).simplices
    # Draw nearer ridges first, so the GPU can reject hidden slopes before shading them.
    radius = np.hypot(*points[triangles[:, 0], :2].T)
    triangles = triangles[np.argsort(radius // 128, kind="stable")]
    with (OUT / "terrain.bin").open("wb") as out:
        out.write(struct.pack("<I", len(points)))
        points[:, :2].astype("<i2").tofile(out)
        np.rint(points[:, 2]*10).astype("<u2").tofile(out)
        if len(points) % 2:
            out.write(b"\0\0")
        triangles.astype("<u4").tofile(out)
    print(f"Terrain mesh: {len(triangles)} triangles")
    return points


def buildings(ortho):
    # SwissBUILDINGS3D 2.0 DXF files contain indexed, triangulated POLYFACE
    # entities. Keep roofs and walls in local decimetres, not the source files.
    vertices = re.compile(rb"AcDbPolyFaceMeshVertex\s+10\s+(\S+)\s+20\s+(\S+)\s+30\s+(\S+)")
    faces = re.compile(rb"AcDbFaceRecord[^A-Z]+?\s71\s+(-?\d+)\s+72\s+(-?\d+)\s+73\s+(-?\d+)")
    town = []
    mask = Image.new("L", (2000, 2000))
    draw = ImageDraw.Draw(mask)
    for tile in ("1228-42", "1229-31", "1228-44", "1229-33"):
        path = swiss_file("swissbuildings3d_2", "2020-03", tile, "2056_5728.dxf.zip")
        with zipfile.ZipFile(path) as source:
            meshes = source.read(source.namelist()[0]).split(b"\nPOLYLINE\r\n")[1:]
        for data in meshes:
            points = np.asarray(vertices.findall(data), float)
            if not len(points):
                continue
            points = (points - [E, N, 0])[:, [0, 2, 1]] * [1, 1, -1]
            cx, _, cz = points.mean(axis=0)
            if np.hypot(cx, cz) > 2100:
                continue
            if any(np.hypot(cx-x, cz-z) < radius for x, z, radius in
                   [(-705, 325, 37), (772, -447, 26), (933, -240, 20)]):
                continue  # replaced by the detailed, open station models
            indices = np.abs(np.asarray(faces.findall(data), int)) - 1
            triangles = points[indices]
            rgb = ortho[round((1166000-N+cz)/2), round((E-2634000+cx)/2)]
            floor = points[:, 1].min()
            # Extend foundations into the simplified ground where it slopes.
            triangles[:, :, 1] -= (triangles[:, :, 1] < floor+.15) * 3
            for tri in triangles:
                draw.polygon([((x+E-2636000)/2, (1164000-N+z)/2) for x, _, z in tri], fill=1)
            town.append(np.column_stack([np.rint(triangles.reshape(-1, 9)*10), np.tile(rgb, (len(triangles), 1))]))
    town = np.concatenate(town)
    town.astype("<i2").tofile(OUT / "village.bin")
    print(f"Village: {len(town)} triangles")
    return ndimage.binary_dilation(np.asarray(mask), iterations=2)


def forest(ground, built, mesh):
    # Lidar crown tops, excluding structures. The imagery still supplies the
    # shadows and ground colour between trees.
    canopy = np.zeros_like(ground)

    def surface(cell):
        i, j = cell
        tile = f"{2636+i}-{1162-j}"
        edition = "2023" if tile == "2638-1161" else "2022"
        path = swiss_file("swisssurface3d-raster", edition, tile, "0.5_2056_5728.tif")
        with Image.open(path) as image:
            top = np.asarray(image).reshape(500, 4, 500, 4).max(axis=(1, 3))
        canopy[500+j*500:1000+j*500, i*500:(i+1)*500] = top

    each_tile(surface, [*np.ndindex(3, 2), (0, 2), (1, 2)])
    height = ndimage.gaussian_filter(np.maximum(canopy-ground, 0), .65)
    peaks = (height == ndimage.maximum_filter(height, size=3)) & (height > 4) & (height < 45) & ~built
    j, i = np.where(peaks)
    rng = np.random.default_rng(7)
    x, z = i*2+1+2636000-E, j*2+1+N-1164000
    density = np.clip((1260 - np.hypot(x, z))/660, 0, 1)
    # The far side of the village is still in front of the rider, even
    # though it is a long way from midspan. Fade before the canopy map ends.
    village = np.hypot(x+705, z-325)
    rim = np.clip((1260 - np.maximum(abs(x), abs(z)))/140, 0, 1)
    woodland = np.clip((1010-village)/650, 0, 1) * rim
    density = np.maximum(density, woodland * (village > 105))
    # Thin trees near the alpine treeline; lidar also picks up cliff edges.
    density *= np.clip((2040 - ground[j, i])/170, 0, 1)
    keep = rng.random(len(i)) < density
    trees = np.stack([x, ground[j, i]-1.2, z, height[j, i]+2.8], axis=1)[keep]
    seat_trees(trees, mesh)


def seat_trees(trees, mesh):
    # Use the same decimetres and axis order as write_mesh. Swapping the axes
    # flips diagonals on regular tiles, enough to float trees on a cliff.
    terrain = interpolate.LinearNDInterpolator(mesh[:, [1, 0]], np.rint(mesh[:, 2]*10)*.1)
    trees[:, 1] = terrain(trees[:, [2, 0]]) - 1.2
    np.rint(trees * 10).astype("<i2").tofile(OUT / "trees.bin")
    print(f"Forest: {len(trees)} crowns")


def sky():
    path = download("https://dl.polyhaven.org/file/ph-assets/HDRIs/extra/Tonemapped%20JPG/kloofendal_48d_partly_cloudy_puresky.jpg")
    # Decode the high-resolution CC0 panorama at a quarter of its native size.
    with Image.open(path) as image:
        image.draft("RGB", (4096, 2048))
        image.crop((0, 0, image.width, image.height//2)).resize((4096, 1024), Image.Resampling.LANCZOS).save(
            OUT / "sky.webp", quality=92)


def reflection(axis, heights):
    # Project the valley around midspan once for reflections on glass and
    # brushed steel. The playable view always uses the moving 3D geometry.
    sky = np.asarray(Image.open(OUT / "sky.webp").resize((1024, 256)))
    terrain = np.asarray(Image.open(OUT / "peaks.webp"))
    angle = np.linspace(-math.pi, math.pi, 1024, endpoint=False)
    distance = np.geomspace(15, 17000, 1024)[:, None]
    x = np.cos(angle)*distance + 30
    z = np.sin(angle)*distance - 66
    h = interpolate.RegularGridInterpolator((axis, axis), heights)((z, x))
    horizon = np.maximum.accumulate(np.arctan2(h-1711, distance), axis=0)
    rays = np.linspace(math.pi/2, -math.pi/2, 512)
    result = np.zeros((512, 1024, 3), np.uint8)
    result[:256] = np.roll(sky, -20, axis=1)
    for col in range(1024):
        index = np.searchsorted(horizon[:, col], rays)
        hit = index < len(distance)
        u = (terrain.shape[1] * (.5 + x[index[hit], col] / 35840)).astype(int)
        v = (terrain.shape[0] * (.5 + z[index[hit], col] / 35840)).astype(int)
        result[hit, col] = terrain[v, u]
    Image.fromarray(result).save(OUT / "reflection.webp", quality=84)


def cliff():
    path = download("https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/marble_cliff_04/marble_cliff_04_diff_1k.jpg")
    with Image.open(path) as image:
        image.convert("L").save(OUT / "limestone.webp", quality=91)
    # Three independent detail fields, sampled at different scales in the
    # landscape shader. Retain local contrast without tinting the survey.
    fields = []
    for name in ["cliff_side", "aerial_grass_rock", "aerial_rocks_02"]:
        path = download(f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{name}/{name}_diff_1k.jpg")
        with Image.open(path) as image:
            values = np.asarray(image.convert("L"), dtype=np.float32)
        values = 127.5 + (values-values.mean()) * (43/values.std())
        fields.append(Image.fromarray(values.clip(0, 255).astype(np.uint8)))
    Image.merge("RGB", fields).save(OUT / "alpine.webp", quality=94, method=5)


def station_surfaces():
    for name, source in [("timber", "oak_wood_planks"), ("planks", "brown_planks_03"),
                         ("concrete", "concrete_wall_007"), ("paving", "concrete_pavement")]:
        path = download(f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{source}/{source}_diff_1k.jpg")
        with Image.open(path) as image:
            if name == "planks":
                image = image.transpose(Image.Transpose.ROTATE_90)
            image.save(OUT / f"{name}.webp", quality=88, method=5)
    save_photo(photo(26, .5, 3072, -865, 325), "village.webp", 2560)
    save_photo(photo(27, .25, 2048, 772, -447), "ridge.webp", 2048)


if __name__ == "__main__":
    CACHE.mkdir(exist_ok=True, parents=True)
    OUT.mkdir(exist_ok=True, parents=True)
    region = mosaic("swissalti3d", "2025", 2633, 1158, 7)
    dtm = region[500:2500, 1500:3500]
    regional = regional_heights(region)
    axis, heights, mesh = terrain(dtm, regional)
    imagery = mosaic("swissimage-dop10", "2024", 2634, 1158, 8)
    save_photo(Image.fromarray(imagery), "valley.webp", 3072)
    footprint = buildings(imagery)
    forest(dtm, footprint, mesh)
    bake_light(OUT, regional, dtm)
    spruces()
    save_photo(photo(26, .5, 2560), "slope.webp", 2048)
    save_photo(photo(20, 10, 3584), "peaks.webp", 2560)
    west_wall()
    sky()
    reflection(axis, heights)
    cliff()
    station_surfaces()
    alpine_meadow(OUT, mesh)
    build_atlas()
