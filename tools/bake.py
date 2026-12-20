"""Build the small, redistributable Wengen scene. Not needed to run the game.

Python 3.10+, numpy, scipy, Pillow with libtiff and WebP, requests.
Source: Federal Office of Topography swisstopo, in Swiss LV95 metres.
"""
import gzip
import math
import random
import re
import struct
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import requests
from PIL import Image, ImageDraw
from scipy import ndimage, interpolate, spatial


ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache" / "swiss"
OUT = ROOT / "public" / "wengen"
E, N = 2637700, 1162100  # scene origin; +x is east, +z is south


def download(url):
    name = url.split("?")[0].split("/")
    path = CACHE / ("-".join(name[-3:]) if name[-1].endswith((".jpeg", ".terrain")) else name[-1])
    if not path.exists():
        time.sleep(.32)  # four workers at most; stay well below the WMTS fair-use limit
        response = requests.get(url, timeout=60, headers={"User-Agent": "FirstLift/0.1 (scenery preparation)"})
        response.raise_for_status()
        path.write_bytes(response.content)
    return path


def each_tile(fn, tiles):
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(fn, tiles))


def swiss_file(product, edition, tile, suffix):
    stem = f"{product}_{edition}_{tile}"
    return download(f"https://data.geo.admin.ch/ch.swisstopo.{product}/{stem}/{stem}_{suffix}")


def mosaic(product, edition, east, north, count):
    color = product == "swissimage-dop10"
    data = np.empty((500 * count, 500 * count, 3), np.uint8) if color else np.empty((500 * count, 500 * count), np.float32)

    def tile(cell):
        i, j = cell
        suffix = "2_2056.tif" if color else "2_2056_5728.tif"
        path = swiss_file(product, edition, f"{east+i}-{north+count-1-j}", suffix)
        with Image.open(path) as image:
            data[j*500:(j+1)*500, i*500:(i+1)*500] = image

    each_tile(tile, np.ndindex(count, count))
    return data


def photo(level, step, size, filename):
    # Small, fixed near and horizon cutouts of SWISSIMAGE. The middle distance
    # comes from the separate full-resolution 2 m download product.
    x0 = round((E - 2420000) / step) - size // 2
    y0 = round((1350000 - N) / step) - size // 2
    result = Image.new("RGB", (size, size))

    def tile(cell):
        x, y = cell
        path = download("https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/"
                        f"default/current/2056/{level}/{x}/{y}.jpeg")
        with Image.open(path) as image:
            result.paste(image, (x*256-x0, y*256-y0))

    each_tile(tile, ((x, y) for y in range(y0//256, (y0+size-1)//256+1)
                     for x in range(x0//256, (x0+size-1)//256+1)))
    result.save(OUT / filename, quality=91, method=5)


def degrees(x, z):
    # swisstopo LV95 -> WGS84 approximation for locating distant terrain tiles.
    a, b = (E+x-2600000)/1e6, (N-z-1200000)/1e6
    lon = 2.6779094 + 4.728982*a + .791484*a*b + .1306*a*b*b - .0436*a**3
    lat = 16.9023892 + 3.238272*b - .270978*a*a - .002528*b*b - .0447*a*a*b - .014*b**3
    return lon*100/36, lat*100/36


def terrain(ground):
    # A denser grid around the cabin preserves parallax; the horizon needs far
    # fewer samples per square kilometre.
    axis = np.rint(225 * np.sinh(np.linspace(-np.arcsinh(20000/225), np.arcsinh(20000/225), 513))).astype("<i2")
    x, z = np.meshgrid(axis.astype(float), axis.astype(float))
    lon, lat = degrees(x, z)
    heights = np.empty_like(x)
    radius = np.maximum(np.abs(x), np.abs(z))
    near = radius < 1240
    heights[near] = ndimage.map_coordinates(ground, [(1164000-N+z[near])/2-.5, (E-2636000+x[near])/2-.5], order=1)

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
        select = mask & (tx == i) & (ty == j)
        grid = interpolate.LinearNDInterpolator((u, v), low+(high-low)*h)
        heights[select] = grid(px[select]-i, py[select]-j)

    for level, mask in [(13, ~near & (radius < 4500)), (11, radius >= 4500)]:
        px, py = (lon+180)*2**level/180, (lat+90)*2**level/180
        tx, ty = px.astype(int), py.astype(int)
        each_tile(sample, set(zip(tx[mask], ty[mask])))
    if not np.all(np.isfinite(heights)) or heights[256, 256] < 1400:
        raise ValueError("Incomplete or misplaced terrain")
    save_mesh(x, z, heights)
    print(f"Terrain: {heights.min():.0f}-{heights.max():.0f} m, center {heights[256, 256]:.1f} m")
    return axis, heights


def save_mesh(x, z, height):
    # Retain the largest *screen-space* departures from a coarse surface, so
    # a flat meadow costs little and the outline of each peak stays sharp.
    along = np.clip(((x-30)*1477 - (z+66)*772) / (1477**2 + 772**2), -.1, .1)
    distance = np.sqrt((x-1477*along-30)**2 + (z+772*along+66)**2 + (height-1711-947*along)**2)
    keep = np.zeros_like(x, bool)
    keep[::8, ::8] = True
    for _ in range(12):
        surface = interpolate.LinearNDInterpolator((z[keep], x[keep]), height[keep])
        error = np.abs(height - surface(z, x)) * 800 / distance
        candidates = np.flatnonzero((error > 1.45) & (error == ndimage.maximum_filter(error, 3)))
        if not len(candidates):
            break
        available = 65535 - keep.sum()
        if len(candidates) >= available:
            keep.flat[candidates[np.argsort(error.flat[candidates])[-available:]]] = True
            break
        keep.flat[candidates] = True
    triangles = spatial.Delaunay(np.column_stack((z[keep], x[keep]))).simplices
    with (OUT / "terrain.bin").open("wb") as out:
        out.write(struct.pack("<H", keep.sum()))
        np.column_stack((x[keep], z[keep])).astype("<i2").tofile(out)
        np.rint(height[keep]*10).astype("<u2").tofile(out)
        triangles.astype("<u2").tofile(out)
    print(f"Terrain mesh: {len(triangles)} triangles")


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


def forest(ground, built):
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

    each_tile(surface, np.ndindex(3, 2))
    height = ndimage.gaussian_filter(np.maximum(canopy-ground, 0), .65)
    peaks = (height == ndimage.maximum_filter(height, size=3)) & (height > 4) & (height < 45) & ~built
    j, i = np.where(peaks)
    rng = np.random.default_rng(7)
    x, z = i*2+1+2636000-E, j*2+1+N-1164000
    keep = rng.random(len(i)) > np.clip((np.hypot(x, z)-600)/660, 0, 1)
    trees = np.stack([x, ground[j, i]-1.2, z, height[j, i]+2.8], axis=1)[keep]
    np.rint(trees * 10).astype("<i2").tofile(OUT / "trees.bin")
    print(f"Forest: {len(trees)} crowns")


def spruces():
    # Draw overlapping whorls of needle-covered boughs at double resolution.
    # One atlas keeps the whole stand in a single draw call.
    rng = random.Random(158)
    atlas = Image.new("RGBA", (2048, 1024))
    brush = ImageDraw.Draw(atlas)
    for tree in range(4):
        cx = tree*512 + 256
        brush.polygon([(cx-6, 1023), (cx, 8), (cx+6, 1023)], fill="#463f30")
        start = rng.uniform(.08, .26)
        for tier in range(64):
            t = tier/64
            base = 1004*(1-start)*(1-t) + 12
            radius = (185+tree*12) * (1-t)**.78
            for branch in range(7):
                a = (branch+tier*.6+rng.uniform(-.36, .36))*math.tau/7
                span = radius*rng.uniform(.55, 1.04)
                shade = rng.uniform(.62, 1.06) + .28*t - .18*math.cos(a)
                for j in range(36):
                    distance = j/36
                    x = cx + math.cos(a)*span*distance
                    y = base + span*(.28*math.sin(a)*distance + .46*distance**1.45)
                    width = (6 + .22*span) * (1-.62*distance)
                    light = shade * rng.uniform(.69, 1.26) * (.7+.5*distance)
                    color = (int(48*light), int(75*light), int(49*light))
                    for side in (-1, 1):
                        brush.line((x, y, x+side*width*rng.random(), y+width*rng.uniform(-.4, 1.3)),
                                   fill=color, width=max(2, int(width*.24)))
    atlas.resize((1024, 512), Image.Resampling.LANCZOS).save(OUT / "spruce.webp", quality=94)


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
        u = (1792 + x[index[hit], col] / 10).astype(int)
        v = (1792 + z[index[hit], col] / 10).astype(int)
        result[hit, col] = terrain[v, u]
    Image.fromarray(result).save(OUT / "reflection.webp", quality=84)


def cliff():
    path = download("https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/marble_cliff_04/marble_cliff_04_diff_1k.jpg")
    with Image.open(path) as image:
        image.convert("L").save(OUT / "limestone.webp", quality=91)


if __name__ == "__main__":
    CACHE.mkdir(exist_ok=True, parents=True)
    OUT.mkdir(exist_ok=True, parents=True)
    dtm = mosaic("swissalti3d", "2025", 2636, 1160, 4)
    axis, heights = terrain(dtm)
    imagery = mosaic("swissimage-dop10", "2024", 2634, 1158, 8)
    Image.fromarray(imagery).save(OUT / "valley.webp", quality=90, method=5)
    footprint = buildings(imagery)
    forest(dtm, footprint)
    spruces()
    photo(26, .5, 2560, "slope.webp")
    photo(20, 10, 3584, "peaks.webp")
    sky()
    reflection(axis, heights)
    cliff()
