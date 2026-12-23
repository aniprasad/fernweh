"""Pack the Swiss-only detail maps. Run after tools.bake; the scans are Poly Haven CC0."""

import math
import random
import struct

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance
from scipy import interpolate, ndimage, spatial

from .bake import CACHE, OUT, download
from .daylight import roof_heights
from .rio_surfaces import bleed


def scan(name, channel='diff', group='Textures'):
    ext = 'png' if channel.endswith('alpha') else 'jpg'
    url = f'https://dl.polyhaven.org/file/ph-assets/{group}/{ext}/1k/{name}/{name}_{channel}_1k.{ext}'
    return Image.open(download(url))


def plant(name, prefix=''):
    image = scan(name, prefix+'diff', 'Models').convert('RGBA')
    alpha = np.asarray(scan(name, prefix+'alpha', 'Models'))
    if alpha.ndim == 3:
        alpha = alpha[:, :, 0]
    image.putalpha(Image.fromarray((alpha / (257 if alpha.dtype.itemsize > 1 else 1)).astype('uint8')))
    return image


def cutout(source, box):
    # A few neighbouring objects on these tightly packed sheets overlap the crop.
    image = source.crop(box)
    mask = np.asarray(image.getchannel('A'))
    labels, _ = ndimage.label(mask > 48, structure=np.ones((3, 3)))
    largest = np.argmax(np.bincount(labels.ravel())[1:])+1
    image.putalpha(Image.fromarray(mask*ndimage.binary_dilation(labels == largest)))
    return image


def stamp(image, twig, x, y, angle, width, height, gain):
    tile = twig.resize((round(width), round(height)), Image.Resampling.LANCZOS)
    tile = ImageEnhance.Brightness(tile).enhance(gain)
    tile = tile.rotate(-math.degrees(angle), Image.Resampling.BICUBIC, expand=True)
    x += .48 * height * math.sin(angle)
    y -= .48 * height * math.cos(angle)
    image.alpha_composite(tile, (round(x-tile.width/2), round(y-tile.height/2)))


def needles():
    rng = random.Random(1283)
    source = plant('fir_tree_01', 'twig_')
    twigs = [cutout(source, box) for box in [
        (189, 40, 448, 323), (664, 35, 967, 380), (303, 408, 658, 797),
        (641, 468, 985, 855), (489, 262, 650, 410),
    ]]
    atlas = Image.new('RGBA', (1024, 1024))
    boughs = []
    # Four full-colour sprays for the nearest crowns and the station shadow map.
    for i in range(4):
        bough = Image.new('RGBA', (256, 512))
        draw = ImageDraw.Draw(bough)
        def spine(t):
            return 128 + 11*math.sin(t*5+i)*t, 507 - 455*t

        for j in range(30):
            draw.line([spine(j/30), spine((j+1)/30)], fill='#443121', width=6-j//6)
        for side in (-1, 1):
            for j in range(31):
                t = (j+rng.random())/32
                x, y = spine(t)
                angle = side * rng.uniform(.48, 1.22) * (1.10-.42*t)
                h = (64+52*math.sin(2.7*t+.38)) * rng.uniform(.68, 1.04) * (1-.30*t)
                for k in range(2):
                    stamp(bough, rng.choice(twigs), x, y, angle*(1-.52*k), h*rng.uniform(.49,.78),
                          h, rng.uniform(.64, 1.14) * (.72+.38*t+.07*k))
        stamp(bough, twigs[i], *spine(.91), 0, 61, 86, 1.22)
        pixels = np.array(bough)
        pixels[:, :, 3] = np.clip(pixels[:, :, 3].astype(float)*1.38, 0, 255)
        boughs.append(Image.fromarray(pixels.astype('uint8')))
        atlas.paste(bleed(boughs[-1], 10), (256*i, 0))

    # More distant trees use a single folded whorl. Bake the same shoots,
    # their depth and the outward normal of each branchlet in one lookup.
    for i in range(2):
        whorl = Image.new('RGBA', (512, 512))
        for j in range(18):
            angle = j*2.399963 + rng.uniform(-.18, .18)
            length = rng.uniform(155, 216) if j < 9 else rng.uniform(80, 161)
            ca, sa = math.cos(angle), math.sin(angle)
            tile = boughs[rng.randrange(4)].resize((int(length*.67), int(length)), Image.Resampling.LANCZOS)
            alpha = np.array(tile.getchannel('A'), dtype=float)
            value = np.asarray(tile.convert('L'), dtype=float)
            row, col = np.mgrid[0:tile.height, 0:tile.width]
            side = (col / tile.width - .5)*1.38 + rng.uniform(-.18, .18)
            tip = 1.-row/tile.height
            packed = np.stack([.20+value/180+tip*.17, .5+.21*sa+.48*ca*side,
                               .5-.21*ca+.48*sa*side, alpha/175], axis=-1)
            arm = Image.fromarray(np.clip(packed*255, 0, 255).astype('uint8'))
            stamp(whorl, arm, 256, 256, angle, tile.width, tile.height, 1)
        atlas.paste(bleed(whorl, 10), (512*i, 512))
    atlas.save(OUT/'needles.webp', quality=88, method=6)


def herbs():
    rng = random.Random(2230)
    grass = plant('grass_medium_01')
    clumps = [cutout(grass, box) for box in [
        (208, 762, 532, 910), (245, 915, 506, 1012), (598, 888, 821, 1010), (29, 893, 197, 1012),
    ]]
    flower = cutout(plant('dandelion_01'), (593, 22, 806, 254))
    atlas = Image.new('RGBA', (512, 512))
    for i in range(4):
        tile = Image.new('RGBA', (256, 256))
        pen = ImageDraw.Draw(tile)
        for j in range(7):
            w, h = rng.randint(96, 163), rng.randint(84, 171)
            stamp(tile, rng.choice(clumps), rng.randint(w//2+4, 252-w//2), 253,
                  rng.uniform(-.11, .11), w, h, .83+.09*j)
        for j in range(13):
            x, y = rng.randint(35, 220), rng.randint(25, 139)
            offset = (128-x)*.51 + rng.randint(-24,24)
            pen.line([(x+offset*t, y+(254-y)*t*t) for t in np.linspace(0,1,17)], fill='#7b8742', width=1)
            if i >= 2 and j < 7:
                r = rng.randrange(6, 11)
                if i == 2 and j % 2:
                    tile.alpha_composite(flower.resize((2*r, 2*r), Image.Resampling.LANCZOS), (x-r, y-r))
                else:
                    tint = '#edf0d8' if i == 2 or j % 3 else '#6576c7'
                    for a in np.arange(5)*math.tau/5:
                        cx, cy = x+.52*r*math.cos(a), y+.52*r*math.sin(a)
                        pen.ellipse((cx-3,cy-2,cx+3,cy+2), fill=tint)
                    pen.ellipse((x-2,y-2,x+2,y+2), fill='#eec23e')
            else:
                for k in range(7):
                    pen.line((x,y+2*k,x+(-1)**k*3,y+2*k-7), fill='#b7ad72')
        pen.rectangle((0,251,255,255), fill=(0,0,0,0))
        atlas.paste(bleed(tile, 10), (256*(i%2), 256*(i//2)))
    atlas.save(OUT/'herbs.webp', quality=88, method=6)


def planters():
    # Reassemble the petal scan into red and pink clusters for window boxes.
    leaves = plant('celandine_01')
    petals = np.array(plant('shrub_sorrel_01').crop((479, 427, 841, 789)))
    petals[petals[:, :, 0] < petals[:, :, 1], 3] = 0
    atlas = Image.new('RGBA', (768, 384))
    rng = random.Random(158)
    for i, box in enumerate([(15, 5, 223, 292), (435, 37, 617, 283),
                             (758, 118, 985, 426), (561, 282, 739, 497)]):
        tile = cutout(leaves, box).resize((180, 184), Image.Resampling.LANCZOS)
        atlas.paste(bleed(tile), (192*i+6, 4))
        blossom = petals.copy()
        blossom[:, :, 1] = petals[:, :, 1]*(.15+.08*i)
        blossom[:, :, 2] = petals[:, :, 2]*(.19+.09*i)
        flower = Image.fromarray(blossom)
        ImageDraw.Draw(flower).ellipse((137,137,225,225), fill='#642227')
        spray = Image.new('RGBA', (256, 256))
        pen = ImageDraw.Draw(spray)
        centres = []
        for j in range(15):
            angle = j*2.4
            radius = 77*math.sqrt(1-j/15)
            x, y = 128+math.cos(angle)*radius, 91+math.sin(angle)*radius*.76
            centres.append((x, y))
            pen.line([(120,255),(135,148),(x,y)], fill='#536932', width=5)
        for j, (x, y) in enumerate(centres):
            size = rng.randint(55, 82)
            tile = flower.resize((size, round(size*rng.uniform(.63, 1))), Image.Resampling.LANCZOS)
            tile = tile.rotate(rng.randrange(360), Image.Resampling.BICUBIC, expand=True)
            tile = ImageEnhance.Brightness(tile).enhance(.60+.04*j)
            spray.alpha_composite(tile, (round(x-tile.width/2), round(y-tile.height/2)))
        atlas.paste(bleed(spray.resize((192,192), Image.Resampling.LANCZOS)), (192*i,192))
    atlas.save(OUT/'planters.webp', quality=91, method=6)


def normalize(a):
    return (a-a.mean())/a.std()


def surfaces():
    # 12.66 m Marble Cliff 04: original luminance with tangent-space normals.
    # Pack the signed channels in display space; the runtime never gamma decodes them.
    nx, ny, _ = scan('marble_cliff_04', 'nor_gl').split()
    grey = Image.open(OUT/'limestone.webp').convert('L')
    Image.merge('RGB', [grey, nx, ny]).save(OUT/'strata.webp', quality=92, method=6)

    # Native scans: 2 m pasture, 2 m angular scree, 1 m worn grass. Bake the
    # fixed morning light into the small-scale relief, not the survey colour.
    fields = []
    for name in ['leafy_grass', 'rocky_trail', 'grass_path_2']:
        diffuse = np.asarray(scan(name).convert('L'), dtype=np.float32)
        normal = np.asarray(scan(name, 'nor_gl'), dtype=np.float32)/127.5-1
        lit = normal @ [9, -5, 11]
        height = .5 + .143*normalize(diffuse) + .078*normalize(lit)
        tile = Image.fromarray(np.clip(height*255, 0, 255).astype('uint8'))
        fields.append(tile.resize((640, 640), Image.Resampling.LANCZOS))
    Image.merge('RGB', fields).save(OUT/'sward.webp', quality=94, method=6)


# Traces on the shipped SWISSIMAGE crops: east, south, half-width in metres.
LOWER = [
    [(-685.5,219,.68),(-686,242,.6),(-685,258,.62),(-686,262,.6),(-688.7,266,.73),
     (-689,269,.71),(-687,276,.62),(-682.2,286,.65),(-675,299,.65),(-667,312,.64),(-665,317,.74),(-665,322,1.05)],
    [(-689,263,.73),(-688.8,265,.8),(-688.7,266,.73)],
    [(-687,276.5,.54),(-701,299,.62),(-706,303,.85),(-712,304,1.05),(-720,309,.9)],
    [(-706,303,.53),(-713.9,286,.47),(-714.4,273,.44),(-704,260,.49),(-700,254,.74)],
    [(-668,310,.6),(-681,317,.59),(-690,321,.8),(-700,330,1.2)],
    [(-665,316,.49),(-648,303,.48),(-627,288,.6)],
]
UPPER = [
    [(773,-437,1.25),(781,-433,1.44),(792,-433,1.56),(803,-435,1.42),(812,-440,1.19),(830,-442,1.2),(839,-449,1.7)],
    [(795,-508,1.8),(797,-501,1.9),(795,-495,2.0),(787,-485,2.24),(785,-481,2.42),
     (785,-477,2.36),(788,-471,2.09),(794,-465,1.85),(802,-460,1.81),(812,-455,1.72),
     (824,-451.5,1.76),(837,-449.8,2.1),(855,-447,1.65),(888,-443,1.65),(895,-441,1.62),
     (900,-436,1.78),(904,-429,1.8),(908,-414,1.8),(915,-391,1.77)],
    [(838,-449,2.19),(842,-440,1.75),(850,-429,1.67),(861,-418,1.58),(869,-410,1.65),
     (872,-400,1.56),(879,-373,1.53),(886.8,-339,1.49),(894,-304,1.62)],
    [(869,-410,1.99),(870,-423,1.67),(872,-431,1.71),(878,-440,1.84),(886,-443,1.69)],
    [(840,-449,1.9),(851,-462,1.4),(856,-467,1.8)],
    [(836,-409,2.8),(849,-409,1.45),(861,-409,1.52),(869,-410,1.9)],
]


def trail_distance(x, z, paths):
    dist = np.full(x.shape, 10.)
    for path in paths:
        for (a, b, r), (c, d, s) in zip(path, path[1:]):
            dx, dz = c-a, d-b
            u = np.clip(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz), 0, 1)
            dist = np.minimum(dist, np.hypot(x-a-u*dx, z-b-u*dz) - (r+u*(s-r)))
    return dist


def terrain():
    raw = (OUT/'terrain.bin').read_bytes()
    n, = struct.unpack_from('<I', raw)
    xz = np.frombuffer(raw, '<i2', 2*n, 4).reshape(-1, 2)
    y = np.frombuffer(raw, '<u2', n, 4+4*n)*.1
    faces = np.frombuffer(raw, '<u4', offset=4+6*n+2*(n % 2)).reshape(-1, 3)
    return xz, y, faces


def village_spruces():
    # Decorative station planting, separate from the LiDAR forest.
    # Use the same centimetre records for the branch meshes and shadows.
    local = np.array([
        (-35,-12,11),(-34,-8,6),(-13,-14,13),(-11,-17,8),(6,-17,10),(17,-14,12),
        (17,9,12),(-12,15,11),(5,17,10),(-35,16,14),(-16,13,7),(-37,-6,9),
        (47.1,3.87,7.4),(38.4,5.88,4.4),(32.26,4.48,5.4),(27.9,17.2,7.4),
        (56.3,18.9,6.5),(35.04,-13.22,6.4),(18.4,27.03,5.6),
        (12.35,27.82,4.6),(1.74,28.73,6.5),
    ])
    xz, y, _ = terrain()
    near = np.max(np.abs(xz-[-705,325]),axis=1) < 110
    axis = np.array([1195,-621])/math.hypot(1195,621)
    right = np.array([axis[1],-axis[0]])
    world = [-707,320] + (local[:, :1]-5.4)*right + local[:, 1:2]*axis
    ground = interpolate.LinearNDInterpolator(xz[near],y[near])(world)
    if not np.isfinite(ground).all():
        raise ValueError('Station planting outside the Wengen survey')
    records = np.column_stack([local, ground-1282.62])
    np.rint(records*100).astype('<i2').tofile(OUT/'spruces.bin')
    return np.column_stack([world,local[:, 2]])


def station_field(upper):
    # Remove the original roof and apron photographed on the ground. Project
    # the replacement roofs along the same morning sunlight as the terrain.
    if upper:
        centre, span, dock = (832,-410), 224, (772.5,-447.2)
        clear = [(759,-456),(773,-466),(789,-470),(801,-451),(809,-446),
                 (811,-434),(803,-425),(790,-423),(770,-429)]
        roofs = [(6.2,2.65,18.5,14.2,12), (-5.4,2.6,6.5,13.6,9),
                 (-17.7,0,14.9,4.2,4), (-30.8,0,11.4,11.6,8)]
    else:
        centre, span, dock = (-670,285), 128, (-704.5,324.8)
        clear = [(-727,297),(-706,289),(-687,311),(-682,322),(-705,337),(-717,321)]
        roofs = [(2.3,-1.6,26.6,18.1,10.5), (-22.6,10,12.8,9.6,10),
                 (-33.4,9.9,10.6,9.2,10), (-24.2,-15.4,11.2,8.6,6)]

    def pixels(points):
        return list(map(tuple, ((np.asarray(points)-centre)/span+.5)*512))

    repair = Image.new('L', (512,512))
    ImageDraw.Draw(repair).polygon(pixels(clear), 255)
    if not upper:
        # The recreation ground has new geometry, including small putting
        # lanes. Restore grass under the bright marks in the summer photo.
        ImageDraw.Draw(repair).polygon(pixels([(-733,280),(-719,255),(-706,263),
                                               (-701,298),(-722,309),(-733,304)]), 247)
    shade = Image.new('L', (512,512))
    pen = ImageDraw.Draw(shade)
    for x, z, w, d, height in roofs:
        corners = np.array([[-1,-1],[-1,1],[1,1],[1,-1]]) * [w/2,d/2] + [x,z]
        ground = corners @ [[-.461,-.887],[.887,-.461]] + dock
        shadow = np.vstack((ground, ground - height*np.array([9,5])/11))
        pen.polygon(pixels(shadow[spatial.ConvexHull(shadow).vertices]), 255)
    shadows = ndimage.gaussian_filter(np.asarray(shade), .66*512/span)
    if not upper:
        crowns = Image.new('L', shade.size)
        pen = ImageDraw.Draw(crowns)
        rng = random.Random(1756)
        for x, z, height in village_spruces():
            for t in np.linspace(.09,1,24):
                radius = .19*height*(1-t)**.72
                centre_x, centre_z = x-9*t*height/11, z-5*t*height/11
                for j in range(7):
                    angle = j*2.4+51*t
                    reach = radius*rng.uniform(.4,.93)
                    u = centre_x+reach*math.cos(angle)
                    v = centre_z+reach*math.sin(angle)
                    r = radius*.49+.085
                    pen.ellipse(pixels([(u-r,v-r),(u+r,v+r)]), fill=rng.randint(152,241))
        shadows = np.maximum(shadows, ndimage.gaussian_filter(np.asarray(crowns), .32*512/span))
    return ndimage.gaussian_filter(np.asarray(repair), 1.4*512/span), shadows


def verges():
    z, x = (np.mgrid[0:512, 0:512]+.5)/512-.5
    tiles = []
    for upper, distance in enumerate([trail_distance(x*128-670, z*128+285, LOWER),
                                      trail_distance(x*224+832, z*224-410, UPPER)]):
        edge = np.clip(128+64*distance, 0, 255).astype('uint8')
        tiles.append(np.dstack((edge, *station_field(upper))))
    Image.fromarray(np.vstack(tiles)).save(OUT/'trails.png', optimize=True)

    # Interpolate roots on the shipped triangles, including the station grading.
    xz, y, faces = terrain()
    close = np.max(np.abs(xz-[-670,285]),axis=1) < 80
    tri = np.column_stack([xz[:,0], y, xz[:,1]])[faces[close[faces].any(axis=1)]]
    area = np.abs(np.cross(tri[:,1]-tri[:,0], tri[:,2]-tri[:,0])[:,1]) / 2
    rng = np.random.default_rng(71057)
    a, b, c = tri[rng.choice(len(tri), size=110000, p=area/area.sum())].transpose(1,0,2)
    u, v = rng.random((2, len(a), 1))
    x, y, z = (a + (b-a)*np.minimum(u,v) + (c-a)*(1-np.maximum(u,v))).T
    edge = trail_distance(x,z,LOWER)
    ortho = np.asarray(Image.open(OUT/'village.webp'), dtype=float)
    r, g, b = ortho[((z-325)/.6+1280).astype(int), ((x+865)/.6+1280).astype(int)].T
    keep = (edge > .10) & (edge < 4.5) & (g > r*1.10) & (g > b*1.25) & (g > 48)
    keep &= (rng.random(len(edge)) < 1.2/(1+.75*edge.clip(min=0)))
    samples = np.column_stack([(x[keep]+705)*100, (y[keep]-1282.5)*100, (z[keep]-325)*100, g[keep]])
    np.rint(samples).astype('<i2').tofile(OUT/'verge.bin')


def canopy():
    # The ground's contact map cannot tell whether a crown rises out of
    # a neighbour's shadow. Sweep over both LiDAR trees and village roofs.
    xz, y, _ = terrain()
    local = np.max(np.abs(xz),axis=1) < 1740
    surface = interpolate.LinearNDInterpolator(xz[local, ::-1], y[local])
    axis = np.arange(-1279, 1280, 2)
    heights = np.maximum(surface(axis[:, None], axis[None, :]), roof_heights(OUT, len(axis), 2))
    trees = np.fromfile(OUT/'trees.bin', '<i2').reshape(-1,4)*.1
    row, col = np.mgrid[-5:6, -5:6]
    for x, y, z, h in trees:
        i, j = int((x+1280)//2), int((z+1280)//2)
        crown = y + h*(1-.72*np.hypot(col*2,row*2)/(.39*h**.78))
        patch = heights[j-5:j+6, i-5:i+6]
        np.maximum(patch, crown, out=patch)
    for i in range(len(axis)-2, -1, -1):
        sun = (4*heights[:-1,i+1] + 5*heights[1:,i+1] - 22)/9
        heights[:-1,i] = np.maximum(heights[:-1,i], sun)
    encoded = np.clip((heights-900)*255/1200+.5, 0, 255).astype('uint8')
    Image.fromarray(encoded).save(OUT/'canopy.webp', lossless=True, method=6)


def weather():
    # A seamless high layer of broken cumulus, advected once in world space.
    rng = np.random.default_rng(947)
    field = sum(gain*normalize(ndimage.gaussian_filter(rng.normal(size=(256,256)), sigma, mode='wrap'))
                for sigma, gain in [(16,1.),(7,.68),(3,.41),(1,.20)])
    Image.fromarray(np.clip(128+45*normalize(field), 0, 255).astype('uint8')).save(OUT/'clouds.webp', quality=93)


if __name__ == '__main__':
    CACHE.mkdir(exist_ok=True, parents=True)
    needles()
    herbs()
    planters()
    surfaces()
    verges()
    canopy()
    weather()
