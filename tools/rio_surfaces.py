"""Pack CC0 surface scans and foliage for Rio. No runtime downloads."""

import math
from pathlib import Path
import random
import struct

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageOps
import requests
from scipy import ndimage


ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.cache'
OUT = ROOT / 'public' / 'rio'
RNG = random.Random(1912)


def photo(name, suffix='diff', folder='Textures'):
    ext = 'png' if suffix.endswith('alpha') else 'jpg'
    file = CACHE / f'{name}_{suffix}_1k.{ext}'
    if not file.exists():
        stem = f'https://dl.polyhaven.org/file/ph-assets/{folder}'
        r = requests.get(f'{stem}/{ext}/1k/{name}/{file.name}', timeout=60)
        r.raise_for_status()
        file.write_bytes(r.content)
    return Image.open(file)


def values(image):
    return np.asarray(image.convert('L'), dtype=np.float32) / 255


def contrast(data, scale):
    return (data - data.mean()) * (scale / data.std())


def pack(name, channels, quality=88):
    data = np.stack(channels, axis=-1)
    Image.fromarray(np.clip(data * 255, 0, 255).astype('uint8')).save(OUT / name, quality=quality, method=6)


def surfaces():
    road = values(photo('aerial_asphalt_01'))
    grass = values(photo('grass_ground'))
    leaves = values(photo('leafy_grass'))
    stone = values(photo('pebble_embedded_pavement'))
    pack('ground.webp', [
        .5 + contrast(road, .119) + contrast(values(photo('asphalt_01')), .064),
        .5 + contrast(grass, .126) + contrast(leaves, .108),
        .5 + contrast(stone, .14),
    ], 93)
    rock = values(photo('rock_face_04'))
    normal = np.asarray(photo('rock_face_04', 'nor_gl'), dtype=np.float32) / 255
    pack('land/gneiss.webp', [
        .49 + contrast(rock, .16) + contrast(rock - ndimage.gaussian_filter(rock, 7, mode='wrap'), .05),
        .5 + (normal[:, :, 0] - .5) * 1.32, .5 + (normal[:, :, 1] - .5) * 1.32,
    ], 92)
    photo('palm_tree_bark').resize((384, 768), Image.Resampling.LANCZOS).save(OUT / 'palm.webp', quality=85)


def hillsides():
    # Resolve the scale between individual trees and the satellite raster.
    # Tile a small height field of interlocking crowns and light the relief
    # from the same WNW as the terrain. Keep both diffuse and cavity response.
    rng = np.random.default_rng(2295)
    field = np.zeros((1024, 1024), np.float32)
    for radius in (7, 12, 18, 24):
        seeds = np.full_like(field, -50)
        points = rng.integers(0, 1024, (2, 162000 // radius**2))
        seeds[tuple(points)] = rng.uniform(.26*radius, .74*radius, size=points.shape[1])
        z, x = np.mgrid[-radius:radius+1, -radius:radius+1]
        cap = np.sqrt(np.maximum(0, radius**2 - x*x - z*z))
        peaks = ndimage.grey_dilation(seeds, footprint=cap>0, structure=cap, mode='wrap')
        np.maximum(field, peaks, out=field)
    for s, h in ((1.16, .64), (3.43, 1.39)):
        field += contrast(ndimage.gaussian_filter(rng.normal(size=field.shape), s, mode='wrap'), h)
    dz, dx = np.gradient(field)
    diffuse = (.5 + .86*dx + .26*dz) / np.sqrt(1+dx*dx+dz*dz)
    rim = field - ndimage.gaussian_filter(field, 29, mode='wrap')
    sand = values(photo('aerial_beach_01'))
    pack('land/cover.webp', [.5 + contrast(diffuse, .203), .5 + contrast(rim, .173),
                             .5 + contrast(sand, .142)], 91)


def shore():
    # Trace sea-level crossings on the actual rendered triangles. A 2 m
    # foreshore avoids the 27 m navigation grid's squared-off surf lines.
    raw = (OUT / 'land' / 'terrain.bin').read_bytes()
    n, = struct.unpack_from('<I', raw)
    xz = np.frombuffer(raw, '<i2', 2*n, 4).reshape(-1, 2)
    y = np.frombuffer(raw, '<i2', n, 4+4*n)
    faces = np.frombuffer(raw, '<u4', offset=4+6*n+2*(n % 2)).reshape(-1, 3)
    land = Image.new('L', (1536, 1536))
    draw = ImageDraw.Draw(land)
    close = (np.abs(xz[faces]) < 1900).all(axis=2).any(axis=1)
    for face in faces[close & (y[faces] > 0).any(axis=1)]:
        points, height = xz[face] * .5 + 768, y[face].astype(float)
        polygon = []
        for j in range(3):
            a, b = height[j-1], height[j]
            if (a > 0) != (b > 0):
                polygon.append(tuple(points[j-1] + (points[j]-points[j-1]) * (a/(a-b))))
            if b > 0:
                polygon.append(tuple(points[j]))
        draw.polygon(polygon, fill=255)
    metres = ndimage.distance_transform_edt(np.asarray(land) == 0)*2
    distance = ndimage.gaussian_filter(metres, .72)
    Image.fromarray(np.minimum(distance * 2, 255).astype('uint8')).save(OUT / 'bay' / 'swash.png', optimize=True)


def cutouts(name, boxes):
    prefix = 'leaves_' if name == 'island_tree_01' else ''
    tile = photo(name, prefix + 'diff', 'Models').convert('RGBA')
    mask = np.asarray(photo(name, prefix + 'alpha', 'Models'))
    tile.putalpha(Image.fromarray((mask / (257 if mask.dtype.itemsize == 2 else 1)).astype('uint8')))
    return [tile.crop(box) for box in boxes]


def bleed(image, threshold=16):
    # Retain colour outside the cut edge through WebP encoding and mipmapping.
    pixels = np.array(image)
    empty = pixels[:, :, 3] < threshold
    nearest = ndimage.distance_transform_edt(empty, return_distances=False, return_indices=True)
    pixels[empty, :3] = pixels[nearest[0][empty], nearest[1][empty], :3]
    pixels[empty, 3] = 1
    return Image.fromarray(pixels)


def pinna():
    image = Image.new('RGBA', (256, 512))
    pen = ImageDraw.Draw(image)
    pen.line((128, 507, 128, 10), fill='#8a953f', width=4)
    for side in (-1, 1):
        for i in range(67):
            t = (i + RNG.random() * .5) / 67
            x, y = 128, 476 - t * 455
            r = side * (7 + 104 * math.sin(t * 2.84 + .27)**.56) * RNG.uniform(.79, 1.06)
            sweep = RNG.uniform(14, 53) * (1 - t) + 18
            light = RNG.uniform(.55, 1.3)
            pen.polygon([(x, y), (x + .62*r, y - .51*sweep), (x + r, y - sweep),
                         (x + .67*r, y - .51*sweep + 6), (x, y + 6)],
                        fill=tuple(int(v * light) for v in (95, 125, 54)))
            pen.line((x, y, x + r, y - sweep), fill='#748034', width=1)
    return image


def sprig(leaves, shape):
    image = Image.new('RGBA', (256, 512))
    pen = ImageDraw.Draw(image)
    for i in range(5):
        base = (128, 507 - i * 53)
        tip = (128 + (1 if i % 2 else -1) * RNG.randrange(51, 91), 181 - i * 30)
        pen.line([base, tip], fill='#756339', width=3)
        for j in range(13):
            x, y = (int(a + (b-a)*j/12) for a, b in zip(base, tip))
            h = RNG.randrange(53, 91)
            leaf = RNG.choice(leaves).resize((int(h * shape), h), Image.Resampling.LANCZOS)
            leaf = ImageEnhance.Brightness(leaf).enhance(RNG.uniform(.78, 1.53))
            leaf = leaf.rotate((1 if j % 2 else -1) * RNG.randrange(25, 78), expand=True)
            image.alpha_composite(leaf, (x - leaf.width//2 + (1 if j % 2 else -1)*h//4, y - leaf.height//2))
    return image


def foliage():
    laurel = cutouts('island_tree_01', [(14, 18, 153, 524), (165, 18, 351, 406), (525, 46, 671, 375)])
    shrub = cutouts('shrub_03', [(28, 316, 320, 666), (318, 119, 537, 384), (48, 687, 251, 930)])
    fern, = cutouts('fern_02', [(87, 112, 245, 976)])
    grass, = cutouts('grass_bermuda_01', [(429, 697, 634, 1019)])
    palm = pinna()
    cards = [laurel[1], laurel[2], fern, palm, shrub[1], grass, sprig(shrub, .68), sprig(laurel, .42)]
    atlas = Image.new('RGBA', (1024, 1024))
    for i, card in enumerate(cards):
        cell = card.resize((244, 500), Image.Resampling.LANCZOS)
        atlas.paste(bleed(ImageOps.expand(cell, 6)), (i % 4 * 256, i // 4 * 512))
    atlas.save(OUT / 'leaves.webp', quality=90, method=6)

    # A crown seen from above. Each twig has its own leaf direction, depth,
    # self-shading and oblique normal. Bake those into the existing RGBA layout.
    atlas = Image.new('RGBA', (1024, 1024))
    for variant in range(4):
        crown = Image.new('RGBA', (512, 512))
        fronds = 21 if variant == 3 else 209
        for j in range(fronds):
            t = j / fronds
            a = j * 2.399963 + RNG.uniform(-.18, .18)
            dx, dy = math.cos(a), math.sin(a)
            r = math.sqrt(1-t) * (172 + 22*math.cos((5+variant)*a) + RNG.uniform(-21, 19))
            if variant == 3:
                r, w, h, card = 104 - 59*t, 64, 236 - int(108*t), palm
            else:
                h = RNG.randrange(64, 155) + 12*variant
                w = int(h * RNG.uniform(.36, .66))
                card = cards[6 + (variant + j//5) % 2]
            bough = card.resize((w, h), Image.Resampling.LANCZOS)
            bough = bough.rotate(math.degrees(-a)-90, Image.Resampling.BICUBIC, expand=True)
            lum = values(bough)
            value = (.58 + RNG.uniform(-.22, .17) + .22*t) * (.34 + 1.69*lum)
            nx = .5 + .24*dx + RNG.uniform(-.19, .19) + (lum-.42)*.41
            nz = .5 + .24*dy + RNG.uniform(-.19, .19) - (lum-.42)*.38
            data = np.stack([value, nx, nz, values(bough.getchannel('A'))], axis=-1)
            bough = Image.fromarray(np.clip(data * 255, 0, 255).astype('uint8'))
            crown.alpha_composite(bough, (int(256 + r*dx - bough.width/2), int(256 + r*dy - bough.height/2)))
        atlas.paste(bleed(crown), (variant % 2 * 512, variant // 2 * 512))
    atlas.save(OUT / 'land' / 'crowns.webp', quality=88, method=6)


if __name__ == '__main__':
    CACHE.mkdir(exist_ok=True)
    surfaces()
    foliage()
    hillsides()
    shore()
