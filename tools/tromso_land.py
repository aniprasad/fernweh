"""Bake the winter landscape with `python -m tools.tromso_land`.

Modified Kartverket DTM, DOM, N50 and Matrikkelen Bygning (CC BY 4.0).
The snow detail uses Rob Tuytel's Snow 01 and Snow 02 (Poly Haven, CC0).
"""
import re

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

from .tromso_data import DETAIL, GRIDS, ORIGIN, OUT, download, gml, grid
from .tromso_land_birch import twigs
from .tromso_land_mesh import RUN, grade, local, mesh, ramp


LAND = OUT/'land'


def save(name, channels, quality=88):
    data = np.stack([np.clip(c*255, 0, 255).astype('uint8') for c in channels], axis=-1)
    Image.fromarray(data).save(LAND/name, quality=quality, method=5)


def resize(data, size):
    return np.array(Image.fromarray(data).resize((size, size), Image.Resampling.BILINEAR))


def axes(name):
    n, step, cx, cz = GRIDS[name]
    a = (np.arange(n, dtype=np.float32) - (n-1)/2)*step
    return a+cx, a[:, None]+cz


def surveys():
    grids = {}
    for name, (_, step, _, _) in GRIDS.items():
        h = grid(name)
        # The source DEM writes open sea at exactly zero. Give it a sloping
        # submerged bed so it cannot show through the animated water surface.
        water = h <= .015
        depth = ndimage.distance_transform_cdt(water, metric='chessboard')
        h[water] = -np.minimum(5, .25 + .45*step*depth[water])
        grids[name] = h
    grade(grids['near'])
    return grids


def project(points, name):
    n, step, x, z = GRIDS[name]
    return (points-[x, z])/step + (n-1)*.5


def coordinates(text):
    return (np.fromstring(text, sep=' ').reshape(-1, 2)-ORIGIN)*[1, -1]


def woodlands():
    masks = {name: Image.new('L', (n, n)) for name, (n, *_) in GRIDS.items()}
    src = gml('N50Arealdekke')
    for polygon in re.finditer(r'<app:Skog .*?</app:Skog>', src, re.S):
        rings = [coordinates(s) for s in re.findall(r'<gml:posList>([^<]+)', polygon[0])]
        if not rings:
            continue
        limits = np.array([rings[0].min(axis=0), rings[0].max(axis=0)])
        for name, mask in masks.items():
            low, high = project(limits, name)
            if (high < 0).any() or (low >= mask.width).any():
                continue
            pen = ImageDraw.Draw(mask)
            for i, ring in enumerate(rings):
                pen.polygon(project(ring, name).ravel().tolist(), fill=int(i == 0))
    return {name: np.array(im) for name, im in masks.items()}


def buildings():
    points = []
    for x, z, kind in re.findall(r'<gml:pos>([\d.]+) ([\d.]+)</gml:pos>[^:]*'
                                 r'</gml:Point>\s*</app:representasjonspunkt>\s*'
                                 r'<app:bygningstype>(\d+)', gml('MatrikkelenBygning')):
        radius = 5 if kind.startswith('18') else 9 if kind.startswith('1') else 15
        points.append((float(x)-ORIGIN[0], ORIGIN[1]-float(z), radius))
    if not points:
        raise ValueError('Missing building centres')
    return np.asarray(points)


def parcels(points, name, margin=0):
    n, step, *_ = GRIDS[name]
    mask = Image.new('L', (n, n))
    pen = ImageDraw.Draw(mask)
    for (x, z), r in zip(project(points[:, :2], name), points[:, 2]/step+margin):
        if -r <= x < n+r and -r <= z < n+r:
            pen.ellipse((x-r, z-r, x+r, z+r), fill=1)
    return np.array(mask)


def roads():
    paths = []
    for link in re.findall(r'<app:Veglenke .*?</app:Veglenke>', gml('N50Samferdsel'), re.S):
        if '<app:medium>T<' not in link or '<app:vegfase>P<' in link:
            continue
        if '<app:typeVeg>enkelBilveg<' not in link:
            continue
        category = re.search(r'<app:vegkategori>(\w)', link)[1]
        width = {'E': 10, 'F': 8, 'K': 6, 'P': 4}[category]
        line = coordinates(re.search(r'<gml:posList>([^<]+)', link)[1])
        if (line.min(0) < 7000).all() and (line.max(0) > -8000).all():
            paths.append((line, width))
    return paths


def pavement(paths, name):
    n, step, *_ = GRIDS[name]
    factor = 2 if name == 'town' else 1
    im = Image.new('L', (n*factor, n*factor))
    draw = ImageDraw.Draw(im)
    for line, width in paths:
        pts = (project(line, name)+.5)*factor-.5
        draw.line(pts.ravel().tolist(), 255, max(1, round(width*factor/step)), joint='curve')
    return np.array(im.resize((n, n), Image.Resampling.BILINEAR))


def streets(paths, sites):
    n, step, *_ = GRIDS['town']
    lane = pavement(paths, 'town').astype(np.float32)/255
    lights = np.zeros_like(lane)
    rng = np.random.default_rng(7730620)
    for line, width in paths:
        if width < 5:
            continue
        distance = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
        locations = np.arange(rng.uniform(3, 24), distance[-1], 27 if width >= 8 else 33)
        poles = np.column_stack([np.interp(locations, distance, v) for v in line.T])
        x, z = project(poles, 'town').round().astype(int).T
        valid = (x >= 0) & (x < n) & (z >= 0) & (z < n)
        lights[z[valid], x[valid]] = rng.uniform(.59, 1., valid.sum())*(1 if width >= 8 else .76)
    spill = ndimage.gaussian_filter(lights, 1.42)*10 + ndimage.gaussian_filter(lane, 3.2)*.55
    roofs = ndimage.gaussian_filter(parcels(sites, 'town').astype(np.float32), .88)
    glow = spill + .18*ndimage.gaussian_filter(roofs, 2.75)
    save('streets.webp', [glow, lane, roofs], 92)
    print(f'Urban snow: {len(paths):,} polylines, {np.count_nonzero(lights):,} pools')


def forest(name, h, woods, sites, paths):
    _, step, *_ = GRIDS[name]
    x, z = axes(name)
    across, along = local(x, z)
    distance = np.hypot(across, np.maximum(np.maximum(-along, along-RUN), 0))
    dom = grid(name, 'DOM')
    crown = dom-h
    slope = np.hypot(*np.gradient(h, step))
    lower = (np.abs(across+7) < 30) & (np.abs(along) < 26)
    upper = (np.abs(across+9) < 42) & (np.abs(along-RUN) < 46)
    line = (np.abs(across) < 9.5+.16*np.maximum(crown, 0)) & (along > -15) & (along < RUN)
    roof = parcels(sites, name, 1.5).astype(bool)
    # Registry points alone miss the ends of industrial and apartment
    # blocks. Reject coherent raised patches in the non-woodland DOM.
    size = 7 if step == 1 else 5
    blocks = (ndimage.minimum_filter(crown, size=size) > 2.1) & (woods == 0)
    roof |= ndimage.maximum_filter(blocks, size=size+4)
    paved = ndimage.maximum_filter(pavement(paths, name), size=3) > 48
    clear = lower | upper | line | (h < 1) | (h > 379)
    natural = ~clear & ~roof & ~paved
    # Filter at a crown radius, not at the LiDAR sample pitch. At the
    # treeline the low, multi-stemmed birches have much smaller crowns.
    if name == 'near':
        peak = ndimage.maximum_filter(crown, size=5)
        dense = (h > 263) & (distance < 185)
        peak[dense] = ndimage.maximum_filter(crown, size=3)[dense]
        peak[distance > 200] = ndimage.maximum_filter(crown, size=7)[distance > 200]
        peak[distance > 442] = ndimage.maximum_filter(crown, size=9)[distance > 442]
    else:
        peak = ndimage.maximum_filter(crown, size=7)
        natural &= (np.maximum(np.abs(x), np.abs(z)) > 768) & (distance < 4600)
    keep = (crown == peak) & natural & (crown > np.clip(3.7-.008*h, 1.55, 3.6))
    keep &= (crown < 20) & (slope < 1.24)
    i, j = np.nonzero(keep)
    height = np.minimum(crown[i, j], 18 - 16*ramp(h[i, j], 200, 375))
    trees = np.column_stack((2*x[j], 2*z[i, 0], height*10)).round().astype('<i2')
    print(f'{name}: {len(trees):,} birches, {height.min():.1f}–{height.max():.1f} m')
    canopy = ramp(crown, .74, 4.5)
    canopy[clear | roof | paved | (crown > 20)] = 0
    density = ndimage.gaussian_filter(canopy, 2.55/step)
    discard = lower | upper | line | (crown < 1.25) | (h < 1)
    dom[discard] = h[discard]
    return trees, density, dom


def shadow(h, step, top):
    # Low, diffuse southwest light. Sample terrain ridges along the ray;
    # the local surface model also catches the broken canopy and roofs.
    mask = np.zeros_like(h)
    for k in (2, 3, 5, 7, 10, 14, 19, 25, 32, 41, 52, 68, 87, 115, 163, 224):
        j = round(.382/.924*k)
        ground = h[:-j, k:]
        elevated = top[j:, :-k] if k*step < 66 else h[j:, :-k]
        excess = elevated - ground - .32/.924*k*step
        target = mask[:-j, k:]
        np.maximum(target, excess/(.81+.083*k*step), out=target)
    return ndimage.gaussian_filter(np.minimum(mask, 1), .97)


def relief(name, terrain, woods, canopy=None, top=None):
    n, step, *_ = GRIDS[name]
    if name == 'town':
        n, step = 2048, 6
        h = resize(terrain, n)
        woods = resize(woods.astype(np.float32), n)
    else:
        h = terrain
    if name == 'near':
        density = canopy
    else:
        density = ndimage.gaussian_filter(woods.astype(np.float32), 1.2)*.74
        if name == 'town':
            size, scale, cx, cz = GRIDS['harbor']
            x, z = axes('town')
            x = np.linspace(x.min()+1, x.max()-1, n, dtype=np.float32)
            z = np.linspace(z.min()+1, z.max()-1, n, dtype=np.float32)[:, None]
            u, v = (x-cx)/scale+(size-1)/2, (z-cz)/scale+(size-1)/2
            edge = np.minimum(np.minimum(u, size-1-u), np.minimum(v, size-1-v))
            observed = ndimage.map_coordinates(canopy, np.broadcast_arrays(v, u), order=1)
            density += (observed-density)*ramp(edge, 0, 100)
        density *= 1-ramp(h, 305, 406)
    dz, dx = np.gradient(h, step)
    slope = np.hypot(dx, dz)
    up = 1/np.sqrt(1+slope*slope)
    sky = .96-.38*(1-up)
    convexity = np.zeros_like(h)
    for w in (5, 15, 43, 113):
        relief = (h-ndimage.uniform_filter(h, w))/(step*w)
        sky += np.minimum(relief, 0)*1.16
        convexity += np.clip(relief, -.1, .1)
    occlusion = shadow(h, step, h if top is None else top)
    direct = np.clip((.32 + .924*dx - .382*dz)*up*.95, 0, 1)
    direct *= (1-.88*occlusion)*(1-.75*density)
    sky = np.clip(sky, .45, 1)*(1-.41*density)*(1-.089*occlusion)
    # Snow fills concave gullies. Bedrock breaks through at convex shoulders
    # and on steeper ledges; tree cover helps anchor the snow mantle.
    stone = .85*(slope-.12)+.58*convexity-.24*density
    if name != 'near':
        stone += .085
    save(name+'.webp', [sky, direct, stone], 91 if name == 'near' else 88)


def ridgelines():
    # The west-facing views cross the whole island. Preserve the smaller
    # gullies and snow cornices there without adding distant triangles.
    n, size = 2560, 12
    x = (np.arange(n, dtype=np.float32)+.5)*size-25600
    z = x[:, None]+5120
    h = np.zeros((n,n), np.float32)
    weight = np.zeros_like(h)
    for name, (width, step, cx, cz) in DETAIL.items():
        u, v = (x-cx)/step+(width-1)/2, (z-cz)/step+(width-1)/2
        edge = np.minimum(np.minimum(u, width-1-u), np.minimum(v, width-1-v))
        coverage = ramp(edge, 1, 48)
        heights = ndimage.map_coordinates(grid(name), np.broadcast_arrays(v,u), order=1)
        h += (heights-h)*coverage
        np.maximum(weight, coverage, out=weight)
    dz,dx = np.gradient(h, size)
    slope = np.hypot(dx,dz)
    crest = (h-ndimage.uniform_filter(h,9))/size
    fold = (h-ndimage.uniform_filter(h,35))/(size*5)
    up = 1/np.sqrt(1+slope*slope)
    face = (.92*dx-.38*dz)*up
    shade = (.52+.52*face+.19*crest+.085*fold)*(1-.69*shadow(h,size,h))
    rock = 1.43*(slope-.14)+.19*fold+.22*crest
    save('gullies.webp', [shade, rock, weight*ramp(h,64,160)], 92)


def snow():
    def scan(name, channel):
        file = f'{name}_{channel}_1k.jpg'
        path = download(file, f'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{name}/{file}')
        with Image.open(path) as image:
            return np.asarray(image, dtype=np.float32)

    def contrast(field):
        return (field-field.mean())/field.std()

    soft = contrast(scan('snow_02', 'disp'))
    grain = contrast(scan('snow_01', 'disp'))
    pores = contrast(scan('snow_01', 'ao'))
    normal = scan('snow_01', 'nor_gl')
    save('crust.webp', [
        .5 + .11*soft + .067*grain + .054*pores,
        .5 + .154*contrast(normal[:, :, 0]),
        .5 - .154*contrast(normal[:, :, 1]),
    ], 92)


def landscape():
    LAND.mkdir(exist_ok=True, parents=True)
    grids = surveys()
    mesh(grids, LAND)
    woods = woodlands()
    sites, paths = buildings(), roads()
    streets(paths, sites)
    near, canopy, top = forest('near', grids['near'], woods['near'], sites, paths)
    relief('near', grids['near'], woods['near'], canopy, top)
    harbor, canopy, _ = forest('harbor', grids['harbor'], woods['harbor'], sites, paths)
    np.vstack([near, harbor]).tofile(LAND/'birches.bin')
    relief('town', grids['town'], woods['town'], canopy)
    relief('fells', grids['fells'], woods['fells'])


if __name__ == '__main__':
    landscape()
    ridgelines()
    snow()
    twigs(LAND)
