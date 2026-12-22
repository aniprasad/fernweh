"""Bake the tram's surface and tree atlases from the shipped local assets."""

import math
from pathlib import Path
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

from tools.rio_surfaces import bleed


PUBLIC = Path(__file__).resolve().parents[1] / 'public'
OUT = PUBLIC / 'new-york'


def road_wear():
    # Match the three 8 px/m crops in stops.webp. Keep markings and the
    # original baked light in that map; this one only identifies materials.
    stops = Image.open(OUT / 'stops.webp')
    atlas = Image.new('RGB', stops.size)
    lanes = np.fromfile(OUT / 'lanes.bin', '<i2').reshape(-1, 121, 3)[:, :, [0, 2]] * .1
    for left, top, x0, z0, w, h in [(0, 0, -96, -48, 1536, 1536),
                                    (0, 1536, -96, 816, 1536, 1536),
                                    (1536, 0, -40, 102, 512, 3072)]:
        r, g, b = np.asarray(stops.crop((left, top, left+w, top+h)), np.int16).transpose(2, 0, 1)
        lawn = (g-b > 17) & (g >= r-3) & (b < 99)
        lawn = ndimage.grey_closing(ndimage.grey_opening(lawn, 5), 5)
        # Close stripes up to a metre wide, even where their white paint
        # sits in a blue building shadow and is darker than a sunlit walk.
        asphalt = (r < 95) & (g < 96) & (g-b < 13) & ~lawn
        asphalt = ndimage.grey_opening(ndimage.grey_closing(asphalt, 9), 5)

        def distance(mask):
            d = ndimage.distance_transform_edt(mask) - ndimage.distance_transform_edt(~mask)
            return np.clip(128 + d * 16, 0, 255).astype('uint8')

        # The two contact paths follow the traffic, including the turning
        # lane. Do not burn long tyre tracks beneath the parked cars.
        tracks = Image.new('L', (w, h), 128)
        pen = ImageDraw.Draw(tracks)
        rng = random.Random(1969)
        for lane in lanes[:13]:
            tangent = np.gradient(lane, axis=0)
            tangent /= np.linalg.norm(tangent, axis=1, keepdims=True)
            side = tangent[:, [1, 0]] * [1, -1]
            local = lane - [x0, z0]
            for d in [-.81, .81]:
                pen.line(list(map(tuple, (local+side*d)*8)), 255, 3, joint='curve')
            # Saw-cut utility patches, with a strip of darker sealant.
            for i in rng.sample(range(3, 117), 9):
                centre = local[i] + side[i]*rng.uniform(-1.35, 1.35)
                along = tangent[i]*rng.uniform(.46, 2.15)
                across = side[i]*rng.uniform(.27, .98)
                corners = [tuple((centre + a*along + b*across)*8) for a, b in
                           [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
                pen.polygon(corners, rng.randrange(53, 109), outline=0, width=1)
        worn = np.asarray(tracks.filter(ImageFilter.GaussianBlur(.91)))
        atlas.paste(Image.fromarray(np.dstack((distance(asphalt), distance(lawn), worn))), (left, top))
    atlas.resize((1024, 1536), Image.Resampling.BOX).save(OUT / 'wear.webp', lossless=True, method=6)


# One side of each blade, from petiole to tip, and the ends of its principal veins.
# London plane, honey locust leaflet, pin oak, red maple.
BLADES = [
    ([(0, 0), (.14, -.04), (.28, .01), (.42, .11), (.34, .15), (.51, .29),
      (.32, .28), (.29, .38), (.49, .46), (.58, .64), (.39, .58), (.38, .67),
      (.24, .58), (.18, .65), (.16, .79), (.1, .77), (0, 1)], [5, 9, 11]),
    ([(0, 0), (.12, .06), (.2, .21), (.23, .55), (.21, .8), (.14, .94), (0, 1)], [4]),
    ([(0, 0), (.07, .08), (.23, .19), (.15, .21), (.09, .26), (.15, .34),
      (.29, .38), (.26, .42), (.31, .49), (.1, .43), (.08, .48), (.18, .57),
      (.32, .61), (.28, .66), (.31, .73), (.11, .68), (.08, .74), (.17, .85),
      (.08, .84), (0, 1)], [2, 8, 14, 17]),
    ([(0, 0), (.13, -.04), (.32, .07), (.38, .18), (.21, .21), (.45, .36),
      (.43, .42), (.55, .61), (.36, .57), (.36, .62), (.15, .48), (.23, .69),
      (.16, .67), (.13, .86), (.09, .81), (0, 1)], [3, 7, 11]),
]


def blade(species, scan):
    # Project the vein grain of the Shrub 03 scan onto a new silhouette;
    # the original tropical branch cutouts never appear in New York.
    profile, veins = BLADES[species]
    mask = Image.new('L', (144, 144))
    ribs = Image.new('L', mask.size)
    def xy(point, sign=1):
        return (72 + sign*point[0]*112, 128 - point[1]*112)

    points = [xy(pt) for pt in profile] + [xy(pt, -1) for pt in reversed(profile)]
    ImageDraw.Draw(mask).polygon(points, 255)
    pen = ImageDraw.Draw(ribs)
    pen.line([xy((0, 0)), xy((0, 1))], 255, 3)
    for side in [-1, 1]:
        for i in veins:
            t = max(0, profile[i][1] - .26) if species == 2 else .03
            pen.line([xy((0, t)), xy(profile[i], side)], 201, 2)
    y, x = np.mgrid[:144, :144]
    fold = np.tanh((x-72)/11) * .23
    value = .91 + .064*scan + np.asarray(ribs)/1400 + .13*(1-y/144) - fold*.35
    return value, fold, np.asarray(mask)


def sprig(species, variant, leaf):
    # Work at twice display resolution. R = value, GB = card tangent-space
    # normal, A = coverage. Shade the lower sprays before the outer leaves.
    rng = random.Random(1976 + species*11 + variant)
    tile = Image.new('RGBA', (768, 768))
    wood = Image.new('RGBA', tile.size)
    pen = ImageDraw.Draw(wood)
    value, fold, mask = leaf

    def shoot(p, angle, length):
        return p + np.array((math.sin(angle), -math.cos(angle))) * length

    def stem(p, q, thickness):
        pen.line([tuple(p), tuple(q)], (61, 128, 128, 255), thickness)

    def attach(p, angle, length, light):
        dx, dy = math.cos(angle), math.sin(angle)
        tip = shoot(p, angle, length)
        if np.linalg.norm(tip-384) > 360:
            return
        mid = (p + tip) * .5
        tilt = .0011*(mid-384) + [rng.uniform(-.38, .38), rng.uniform(-.38, .38)]
        lum = np.clip(value * light * rng.uniform(.79, 1.15), .36, 1)
        planes = [lum*255, 128+127*(tilt[0]+fold*dx), 128+127*(tilt[1]+fold*dy), mask]
        image = Image.fromarray(np.clip(np.dstack(planes), 0, 255).astype('uint8'))
        h = round(length * 144 / 112)
        image = image.resize((round(h*rng.uniform(.65, 1.05)), h), Image.Resampling.LANCZOS)
        image = image.rotate(-math.degrees(angle), Image.Resampling.BICUBIC, expand=True)
        tile.alpha_composite(image, (round(mid[0]-image.width/2), round(mid[1]-image.height/2)))

    root, top = np.array([370, 572]), np.array([391, 225])
    stem(root, top, 7)
    for i in range(23):
        a = i*2.39996 + rng.uniform(-.34, .34) + variant*2.4
        radius = rng.uniform(193, 298) if i < 18 else rng.uniform(70, 154)
        base = root + (top-root) * (rng.uniform(.23, .77) + .2*math.cos(a))
        tip = shoot(np.array([384, 384]), a, radius)
        elbow = base + (tip-base)*.28 + rng.uniform(-38, 38)
        stem(base, elbow, 4)
        stem(elbow, tip, 3)
        n = [9, 5, 11, 12][species]
        for j in range(n):
            t = (j+.5)/n
            p = elbow + t*(tip-elbow)
            angle = a + (-1 if j%2 else 1)*rng.uniform(.62, 1.65)
            light = .52 + .19*i/23 + .16*t
            if species == 1:
                end = shoot(p, angle, rng.uniform(87, 128))
                stem(p, end, 2)
                for k in range(7):
                    anchor = p + (end-p)*(k+1)/8
                    for sign in [-1, 1]:
                        attach(anchor, angle + sign*rng.uniform(.90, 1.32), rng.uniform(17, 26), light)
                attach(end, angle, 18, light)
            else:
                petiole = shoot(p, angle, rng.uniform(9, 29))
                stem(p, petiole, 2)
                attach(petiole, angle+rng.uniform(-.36, .36),
                       [67, 0, 80, 60][species]*rng.uniform(.74, 1.2), light)
    return Image.alpha_composite(wood, tile).resize((384, 384), Image.Resampling.LANCZOS)


def crown(species, sprays, overhead):
    # Cheaper whole-tree proxies for the far bank and the reflection pass.
    rng = random.Random(1910 + species)
    image = Image.new('RGBA', (256, 256))
    pen = ImageDraw.Draw(image)
    if not overhead:
        pen.polygon([(122, 252), (125, 173), (131, 119), (132, 171), (133, 252)], (55, 128, 128, 255))
        for i in range(4):
            pen.line([(127, 172-i*10), (64+i*42, 97)], (59, 128, 128, 255), 4)
    for i in range(56):
        t = i/56
        a = i*2.39996 + rng.uniform(-.3, .3)
        d = math.sqrt(1-t) * (86 + 14*math.sin(a*5. + species))
        x, y = d*math.cos(a), d*math.sin(a)
        cx, cy = 128+x, 128+y
        if not overhead:
            cy = 93 + y*(.53 if species == 1 else .65) + .0016*x*x
            cx = 128 + x*[.98, 1, .89, .86][species] + (cy-95)*.08
        size = rng.randrange(47, 73)
        clump = sprays[i%2].resize((size, size), Image.Resampling.LANCZOS)
        clump = clump.rotate(rng.randrange(360), Image.Resampling.BICUBIC)
        # Keep the radial lobe normal even when the smallest leaves mip out.
        pixels = np.asarray(clump, np.float32)
        pixels[:, :, 0] *= rng.uniform(.64, 1.15) + .22*t - .10*y/90
        pixels[:, :, 1:3] = 128 + (pixels[:, :, 1:3]-128)*.47 + [x*.77, y*(.77 if overhead else -.77)]
        image.alpha_composite(Image.fromarray(np.clip(pixels, 0, 255).astype('uint8')),
                              (round(cx-size/2), round(cy-size/2)))
    return image


def foliage():
    scan = Image.open(PUBLIC / 'rio' / 'leaves.webp').crop((66, 637, 177, 903)).convert('L')
    scan = np.asarray(scan.resize((144, 144)), np.float32)
    scan = (scan-scan.mean()) / scan.std()
    sprigs = Image.new('RGBA', (1536, 768))
    crowns = Image.new('RGBA', (1024, 512))
    for species in range(4):
        leaf = blade(species, scan)
        sprays = [sprig(species, i, leaf) for i in range(2)]
        for i in range(2):
            sprigs.paste(bleed(sprays[i]), (384*species, 384*i))
            crowns.paste(bleed(crown(species, sprays, i == 1)), (256*species, 256*i))
    sprigs.save(OUT / 'sprigs.webp', quality=93, method=6)
    crowns.save(OUT / 'crowns.webp', quality=89, method=6)


if __name__ == '__main__':
    road_wear()
    foliage()
