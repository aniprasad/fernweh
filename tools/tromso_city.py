"""Bake the sound, town and suburbs. Run `python -m tools.tromso_city`.

Source: Kartverket, CC BY 4.0. Matrikkelen building *points* are not outlines:
fit the massing to NHM surface returns above bare earth; use N50 outlines for
the big complexes and the local street grid outside the lidar coverage.
No aerial photographs, addresses, registry IDs or network requests at runtime.
"""
import math
import re
import struct
from collections import defaultdict
from functools import lru_cache

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
from scipy.spatial import cKDTree

from .tromso_data import GRIDS, ORIGIN, OUT, gml, grid

DEST = OUT / 'city'
RNG = np.random.default_rng(7724)
HUT, HOUSE, FLATS, SHOPS, INDUSTRY, HOTEL = range(6)
DRIVE, STREET, HIGHWAY, BRIDGE, SANDNESSUND, QUAY, MOLE, PONTOON = range(8)


def features(layer, types):
    for rec in gml(layer).split('<gml:featureMember>')[1:]:
        kind = rec.split('<app:', 1)[1].split(' ', 1)[0]
        if kind not in types:
            continue
        coords = re.search(r'<gml:pos(?:List)?>([^<]+)', rec)
        if not coords:
            continue
        points = np.fromstring(coords[1], sep=' ').reshape(-1, 2)
        points = (points - ORIGIN) * [1, -1]
        if np.min(np.hypot(*points.T)) < 13600:
            yield kind, points, rec


def tag(rec, name):
    match = re.search(fr'<app:{name}>([^<]+)', rec)
    return match[1] if match else ''


def streets():
    # Keep tunnels dark. Stitch links through intersections by road number
    # and heading, so a car can follow the entire 862, including both ramps.
    links, nodes = [], defaultdict(list)
    samples, bearings = [], []
    for _, path, rec in features('Samferdsel', {'Veglenke'}):
        if tag(rec, 'medium') == 'U' or tag(rec, 'typeVeg') != 'enkelBilveg':
            continue
        road = tag(rec, 'vegnummer')
        kind = HIGHWAY if road else DRIVE if tag(rec, 'vegkategori') == 'P' else STREET
        if tag(rec, 'medium') == 'L' and np.linalg.norm(path[-1]-path[0]) > 900:
            if path[0, 0] < -3000:
                links.append((SANDNESSUND, road, path))
                continue
            kind = BRIDGE
        for end in (0, -1):
            nodes[road, min(kind, HIGHWAY), tuple(path[end])].append((len(links), end))
        links.append((kind, road, path))
        delta = np.diff(path, axis=0)
        counts = np.ceil(np.hypot(*delta.T) / 8).astype(int)
        for a, d, n in zip(path, delta, counts):
            if n:
                samples.extend(a + (np.arange(n)[:, None]+.5)/n*d)
                bearings.extend([math.atan2(d[1], d[0])] * n)

    def heading(v):
        delta = v[min(len(v)-1, 2)]-v[0]
        return delta / max(.01, np.linalg.norm(delta))

    paths = []
    used = set()
    for idx in sorted(range(len(links)), key=lambda i: -len(links[i][2])):
        if idx in used:
            continue
        used.add(idx)
        kind, road, path = links[idx]
        if kind != SANDNESSUND:
            for _ in range(2):
                path = path[::-1]
                while True:
                    options = []
                    for i, end in nodes[road, min(kind, HIGHWAY), tuple(path[-1])]:
                        if i not in used:
                            v = links[i][2][::1 if end == 0 else -1]
                            options.append((-heading(path[::-1]) @ heading(v), i, end))
                    if not options:
                        break
                    dot, i, end = max(options)
                    if dot < (-.45 if road else .71):
                        break
                    used.add(i)
                    kind = max(kind, links[i][0])
                    path = np.vstack((path, links[i][2][::1 if end == 0 else -1][1:]))
        if kind == BRIDGE and path[0, 0] < path[-1, 0]:
            path = path[::-1]
        if kind == BRIDGE:
            assert np.min(np.hypot(*(path+[274.47, 1142.17]).T)) < .01
            assert np.min(np.hypot(*(path+[1136.23, 1697.48]).T)) < .01
        if kind != DRIVE or np.min(np.hypot(*path.T)) < 1100:
            paths.append((kind, path))
    return paths, cKDTree(samples), np.array(bearings)


def write_paths(paths):
    # Finer quantization for the streets closest to the passenger.
    with (DEST / 'streets.bin').open('wb') as file:
        for kind, p in paths:
            scale = 8 if np.max(np.abs(p)) < 4095 else 2
            points = np.rint(p*scale).clip(-32767, 32767).astype('<i2')
            points = points[np.r_[True, np.any(np.diff(points, axis=0), axis=1)]]
            if len(points) > 1:
                file.write(struct.pack('<HH', kind + (8 if scale == 8 else 0), len(points)))
                file.write(points.tobytes())


def harbor_field(earth, surface, paths):
    # A 4 m shoreline field shared by the snow and the water. The first
    # channel measures shelter from open water, not surveyed sea depth.
    n, step, cx, cz = GRIDS['harbor']
    # Keep the inner 4 km around the bridge, both shores and the lift.
    half = 1024
    crop = slice(n//2-half, n//2+half)
    earth, surface = earth[crop, crop], surface[crop, crop]
    n = 2*half
    coast = earth <= .015
    reach = ndimage.distance_transform_edt(coast).astype(np.float32)*step
    shelter = np.exp(-reach/66)
    lights = Image.new('L', (n, n))
    pen = ImageDraw.Draw(lights)
    for kind, path in paths:
        if kind < QUAY:
            continue
        xy = (path-[cx, cz])/step + (n-1)*.5
        pen.line(xy.ravel().tolist(), [255, 49, 121][kind-QUAY], width=3)
    quays = np.asarray(lights, np.float32)/255
    spill = 2.6*ndimage.gaussian_filter(quays, 4) + 4.3*ndimage.gaussian_filter(quays, 18)

    # Snow in the lee of a roof or stand of birches takes less direct
    # light. Keep ferry and bridge returns out of the land shadow.
    raised = np.where(coast, 0, np.clip(surface-earth, 0, 26))
    # The original halls are replaced by the two walkable stations.
    for x, z in [(-196, -273), (188, 262)]:
        i, j = round((x-cx)/step)+half, round((z-cz)/step)+half
        raised[j-14:j+14, i-14:i+14] = 0
    top = earth + raised
    shade = np.zeros_like(raised)
    for i in (1, 2, 4, 7, 11, 16, 23):
        j = round(i*.414)
        block = (top[j:, :-i]-earth[:n-j, i:]-.346*i*step)/(3.+i*.54)
        block *= np.clip(raised[j:, :-i]/1.7, 0, 1)
        np.maximum(shade[:n-j, i:], block, out=shade[:n-j, i:])
    shade = ndimage.gaussian_filter(shade.clip(0, 1), 1.19)
    shade *= (~coast)*np.clip((earth-1.)/3., 0, 1)
    data = np.stack([shelter, spill.clip(0, 1), shade], axis=2)
    small = data.reshape(n//2, 2, n//2, 2, 3).mean(axis=(1, 3))
    # Preserve small pier lights without WebP chroma subsampling.
    pixels = (np.rint(small*15)*17).astype('uint8')
    Image.fromarray(pixels).save(DEST/'harbor.webp', lossless=True, method=6)


def use(t):
    if t in (181, 182, 183, 214, 231, 999):
        return HUT
    if 140 <= t <= 159:
        return FLATS
    if t < 200:
        return HOUSE
    if t in (511, 519):
        return HOTEL
    if t < 300 or 400 <= t < 500 or 640 <= t <= 659:
        return INDUSTRY
    return SHOPS


def basis(angle):
    c, s = math.cos(angle), math.sin(angle)
    return np.array([[c, s], [-s, c]])


def outline_parts(p):
    # Orthogonal wings rather than a single box spanning a courtyard. Fold
    # the bearings modulo a right angle to give long gable ends equal say.
    v = np.diff(p, axis=0)
    angle = np.angle(np.sum(np.exp(4j*np.arctan2(*v.T[::-1]))*np.hypot(*v.T))) / 4
    axes = basis(angle)
    local = p @ axes.T
    origin = local.min(axis=0)
    mask = Image.new('L', tuple(np.ceil(np.ptp(local, axis=0)).astype(int)+1))
    ImageDraw.Draw(mask).polygon((local-origin).ravel().tolist(), 1)
    remaining = np.array(mask)
    for _ in range(7):
        # Largest inscribed rectangle by histogram sweep.
        heights = np.zeros(mask.width+1, dtype=int)
        best = (0,)
        for j, row in enumerate(remaining):
            heights[:-1] = (heights[:-1]+1)*row
            stack = []
            for x, h in enumerate(heights):
                a = x
                while stack and stack[-1][1] > h:
                    a, b = stack.pop()
                    if min(x-a, b) >= 6:
                        best = max(best, ((x-a)*b, a, j+1-b, x, j+1))
                if not stack or stack[-1][1] < h:
                    stack.append((a, h))
        if best[0] < 90:
            break
        _, x, z, right, bottom = best
        remaining[z:bottom, x:right] = 0
        center = (origin + np.array([x+right-1, z+bottom-1])*.5) @ axes
        yield center, right-x, bottom-z, angle


def harbor_profile(t, p):
    # N50 generalises each of these to ONE solid outline. Recover the open
    # court at Vervet and the setbacks of the two tall hotels from the DOM.
    center = p.mean(axis=0)
    if t == 531 and np.hypot(*(center+[963, 1507])) < 35:
        return [
            (-996, -1550, 33, 14, 2.36, 16, SHOPS), (-973, -1553, 31, 17, .61, 23, FLATS),
            (-945, -1534, 35, 19, .61, 27, FLATS), (-916, -1514, 30, 19, .62, 32, FLATS),
            (-901, -1495, 18, 14, 1.1, 18, FLATS), (-1027, -1504, 32, 16, 1.11, 11, SHOPS),
            (-1006, -1480, 23, 20, .46, 21, FLATS), (-980, -1469, 36, 12, .46, 12, SHOPS),
            (-949, -1453, 25, 23, .46, 22, FLATS), (-914, -1457, 36, 14, 2.63, 17, FLATS),
        ]
    if t == 311 and np.hypot(*(center+[1400, 902])) < 20:
        return [
            (-1394, -900, 83, 48, 2.64, 9, SHOPS), (-1414, -903, 31, 24, 2.64, 21, SHOPS),
            (-1385, -899, 50, 22, 1.29, 39, HOTEL), (-1366, -914, 40, 20, 1.13, 17, SHOPS),
        ]
    if t == 511 and np.hypot(*(center+[1052, 1609])) < 24:
        return [(-1059, -1619, 46, 22, .47, 38, HOTEL), (-1030, -1594, 39, 30, .66, 12, HOTEL)]
    return []


def rooms():
    # A transmitted-light atlas, not a diffuse facade. The shader can vary
    # occupancy, lamp colour and reflection independently of the silhouettes.
    rng = np.random.default_rng(440)
    atlas = Image.new('L', (8*112, 4*112))
    y, x = np.mgrid[0:112, 0:112]
    for i in range(32):
        bulb = rng.integers(19, 94)
        ceiling = i % 3 == 0
        level = rng.integers(22, 44) if ceiling else rng.integers(58, 86)
        r = np.hypot(x-bulb, y-level)
        glow = 64+42*(1-y/112) + 117*np.exp(-r/31) + 91*np.exp(-r/8)
        img = Image.fromarray(glow.clip(0, 255).astype('uint8'))
        draw = ImageDraw.Draw(img)
        if ceiling:
            draw.line((bulb, 0, bulb, level-6), 59, 1)
        else:
            draw.line((bulb, level, bulb, 105), 48, 2)
        draw.polygon([(bulb-8, level), (bulb-4, level-10),
                      (bulb+5, level-10), (bulb+8, level)], 219)
        draw.line((bulb-7, level, bulb+7, level), 255)
        edge = 3 if bulb > 56 else 79
        height = rng.integers(38, 79)
        draw.rectangle((edge, height, edge+30, 112), 54)
        for j in range(4):
            b = edge+4+j*5
            draw.rectangle((b, height-rng.integers(5, 13), b+3, height), int(rng.integers(41, 86)))
        draw.rectangle((0, rng.integers(90, 108), 112, 112), 44)
        light = np.array(img).astype(float)
        if i % 4 == 1:
            stop = rng.integers(31, 95)
            light[:stop] *= .59+.24*np.cos(y[:stop]*1.52)
            light[stop:stop+2] = 41
        else:
            edge = rng.integers(5, 39) + 2*np.sin(y*.054)
            gathered = (x < edge) | (112-x < edge*rng.uniform(.34, 1.36))
            folds = .51+.17*np.cos(.69*x+y*.008)+.09*np.sin(x*.27)
            light[gathered] = 18+light[gathered]*folds[gathered]
        pane = Image.fromarray(light.clip(0,255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.28))
        atlas.paste(pane, (i%8*112, i//8*112))
    atlas.save(DEST/'rooms.webp', quality=90, method=6)


@lru_cache(None)
def window(radius):
    y, x = np.mgrid[-radius:radius+1, -radius:radius+1]
    return np.stack([x, y], axis=-1)


class Survey:
    def __init__(self, area):
        size, self.step, x, z = GRIDS[area]
        self.origin = np.array([x, z]) - (size-1)*self.step*.5
        self.earth = grid(area)
        self.surface = grid(area, 'DOM')
        # Fourth angular moment of the strong roof edges, locally averaged.
        gy, gx = np.gradient(ndimage.gaussian_filter(self.surface-self.earth, .8))
        strength = gx*gx + gy*gy
        edges = (gx+1j*gy)**4 / (.3+strength)**2
        self.axes = ndimage.gaussian_filter(edges, 6.8/self.step)

    def inside(self, center):
        u = (center-self.origin)/self.step
        return u.min() > 14 and u.max() < len(self.earth)-15

    def sample(self, center, offsets):
        xy = ((center-self.origin+offsets)/self.step).T[::-1]
        y = ndimage.map_coordinates(self.earth, xy, order=1, mode='nearest')
        roof = ndimage.map_coordinates(self.surface, xy, order=1, mode='nearest')
        return y.T, roof.T

    def fit(self, center, kind, street, nominal):
        ix, iz = np.rint((center-self.origin)/self.step).astype(int)
        moment = self.axes[iz, ix] + .033*np.exp(4j*street)
        angle = np.angle(moment)/4
        axes = basis(angle)
        radius = [6, 11, 22, 19, 23, 22][kind]
        earth, roof = self.sample(center, window(radius) @ axes)
        bare = self.earth[iz, ix]
        core = roof[radius-2:radius+3, radius-2:radius+3]
        peak = np.percentile(core, 70)-bare
        if peak < (1.7 if kind == HUT else 2.9):
            return None
        # Starting at the registered point, grow a rectangle to where the
        # surface drops towards the street, rejecting trees and higher roofs.
        cut = max(1.45, min(.46*peak, peak-1.2))
        score = np.clip((roof-earth-cut)*.95, -1.4, .94)
        score[roof > bare+peak+3.8] = -.7
        expected = (nominal[0]+nominal[1])*.25
        penalty = .14 + .76*np.maximum(0, np.arange(radius+1)/expected-.8)**2

        def span(line):
            def reach(v):
                return np.argmax(np.cumsum(v-penalty))
            return radius-reach(line[radius::-1]), radius+1+reach(line[radius:])

        x1, x2 = span(score[radius-1:radius+2].mean(axis=0))
        z1, z2 = span(score[:, x1:x2].mean(axis=1))
        x1, x2 = span(score[z1:z2].mean(axis=0))
        if min(x2-x1, z2-z1) < (3 if kind == HUT else 5):
            return None
        offset = np.array([x1+x2-1, z1+z2-1])*.5 - radius
        center = center + offset @ axes
        w, d = x2-x1-.36, z2-z1-.36
        interior = roof[z1+1:z2-1, x1+1:x2-1]
        base = np.median(earth[z1:z2, x1:x2])
        low, high = np.percentile(interior, [31, 88])-base
        if high < 1.65:
            return None
        if d > w:
            angle += math.pi/2
            w, d = d, w
        rise = 0
        if kind == HOUSE or (kind == HUT and d > 3) or (kind == SHOPS and high < 13 and d < 14):
            if high-low > .42 or (kind == HOUSE and high < 8.5):
                rise = min(max((high-low)*1.95, d*.195), d*.365, high*.44, 4.3)
        h = np.clip(high-.78*rise, nominal[2]*.56, nominal[2]*1.62 if kind <= HOUSE else 47)
        return center, w, d, angle, h, rise


def bake():
    DEST.mkdir(parents=True, exist_ok=True)
    rooms()
    paths, road_grid, bearings = streets()
    parcels = []
    for _, p, rec in features('MatrikkelenBygning', {'Bygning'}):
        if tag(rec, 'bygningsstatus') not in ('TB', 'FA', 'MB', 'MF', 'FS'):
            continue
        t = int(tag(rec, 'bygningstype'))
        if t in (411, 231) or (use(t) == HUT and np.hypot(*p[0]) > 1750):
            continue
        parcels.append((p[0], t, rec.count('<app:bruksenhet>')))
    points = np.array([p[0] for p in parcels])
    sites = cKDTree(points)
    covered = np.zeros(len(points), dtype=bool)
    dist, nearest = road_grid.query(points)
    near, harbor = Survey('near'), Survey('harbor')
    buildings = []

    def add(center, w, d, angle, h, rise, kind):
        for station in ([-196.4, -272.6], [188.44, 261.95]):
            closest = np.maximum(0, np.abs(basis(angle) @ (center-station)) - [w/2, d/2])
            if np.hypot(*closest) < 32:
                return
        buildings.append((round(center[0]*2), round(center[1]*2), round(w*8), round(d*8),
                          round(angle*256/math.pi) % 256, round(h*4), round(rise*10), kind))

    water = {'KaiBrygge': QUAY, 'Pir': QUAY, 'Molo': MOLE, 'Flytebrygge': PONTOON}
    for name, p, rec in features('BygningerOgAnlegg', {*water, 'Bygning'}):
        if name in water:
            if np.min(np.hypot(*p.T)) < 5800:
                paths.append((water[name], p))
            continue
        if len(p) < 4:
            continue
        t = int(tag(rec, 'bygningstype') or 999)
        if t == 669 and np.hypot(*(p.mean(axis=0)+[1628, 465])) < 40:
            continue  # Polaria's leaning ice floes
        profile = harbor_profile(t, p)
        for center, w, d, angle in outline_parts(p):
            axes = basis(angle)
            ids = sites.query_ball_point(center, np.hypot(w, d)/2+4)
            mask = np.all(np.abs((points[ids]-center) @ axes.T) < np.array([w, d])/2+2, axis=1)
            covered[np.array(ids, dtype=int)[mask]] = True
            if profile:
                continue
            kind = INDUSTRY if t in (181, 231, 999) else use(t)
            h = [4, 7, 15, 12, 9, 20][kind] * RNG.uniform(.81, 1.19)
            if harbor.inside(center):
                dirt, surface = harbor.sample(center, (window(5)*[w*.08, d*.08]) @ axes)
                measured = np.percentile(surface-dirt, 74)
                if 3.5 < measured < 50:
                    h = measured
            add(center, w, d, angle, h, 0, kind)
        for x, z, w, d, angle, h, kind in profile:
            add(np.array([x, z]), w, d, angle, h, 0, kind)

    mapped = len(buildings)
    for i, (center, t, units) in enumerate(parcels):
        if covered[i] or (t == 671 and (np.hypot(*(center+[203, 1049])) < 25 or
                                        np.hypot(*(center+[1397, 1054])) < 25)):
            continue
        if t == 669 and np.hypot(*(center+[1628, 465])) < 30:
            continue
        kind = use(t)
        size = [(6, 4.6, 2.8), (12.4, 8.9, 5.1), (23, 14, 14), (18, 13, 10),
                (22, 14, 8), (24, 15, 16)][kind]
        if kind == FLATS:
            size = (min(37, 16+units*.23), 13, 17 if t in (143, 146) else 10)
        if t == 131:
            size = (9, 6.7, 5.7)
        angle = bearings[nearest[i]]
        survey = near if near.inside(center) else harbor if harbor.inside(center) else None
        fit = survey.fit(center, kind, angle, size) if survey else None
        if fit:
            add(*fit, kind)
            continue
        if dist[i] < (4.5 if kind == HUT else 6):
            continue
        w, d, h = size * RNG.uniform([.82, .84, .77], [1.19, 1.13, 1.24])
        if RNG.random() < .35 and dist[i] > w/2+3:
            angle += math.pi/2
        if t == 131:
            angle += math.pi/2
        rise = RNG.uniform(.18, .34)*d if kind in (HUT, HOUSE) else 0
        add(center, w, d, angle, h, rise, kind)

    # Separate registry points within a terrace can fit the same roof.
    # Preserve the mapped wings and discard only redundant fitted centres.
    coords = np.array(buildings)[:, :2]*.5
    index = cKDTree(coords)
    skip = np.zeros(len(buildings), dtype=bool)
    for i in sorted(range(len(buildings)), key=lambda j: -buildings[j][5]):
        if skip[i]:
            continue
        _, _, w, d, angle, *_ = buildings[i]
        half = np.array([w, d])*.06
        for j in index.query_ball_point(coords[i], np.hypot(*half)):
            if j != i and j >= mapped and np.all(np.abs(basis(angle*math.pi/256) @ (coords[j]-coords[i])) < half):
                skip[j] = True
    with (DEST / 'roofs.bin').open('wb') as file:
        for i, building in enumerate(buildings):
            if not skip[i]:
                file.write(struct.pack('<hhHHBBBB', *building))
    write_paths(paths)
    harbor_field(harbor.earth, harbor.surface, paths)
    print(sum(~skip), 'roofs;', len(paths), 'road and waterfront runs')


if __name__ == '__main__':
    bake()
