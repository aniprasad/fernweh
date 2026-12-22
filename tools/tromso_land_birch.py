"""Bent fork and leader sprays for the 3-D mountain birches."""
import math
import random

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage


def spray(rng, dense):
    segments = []

    def branch(start, angle, length, radius, level, count):
        direction = np.array([math.sin(angle), math.cos(angle)])
        bend = rng.uniform(-.22, .22)
        p = start
        side = rng.choice((-1, 1))
        for i in range(count):
            t = (i+1)/count
            turn = bend*t + rng.uniform(-.19, .19)
            v = direction + turn*np.array([direction[1], -direction[0]])
            q = p + v*(length/count)
            r = radius*(1-.77*i/count)
            segments.append((p, q, r))
            if level and i > 0 and (level >= 2 or rng.random() < .74):
                side = -side if rng.random() < .84 else side
                spread = rng.uniform(.37, 1.08)*side
                tilt = angle*.71 + spread + bend*t
                part = length*rng.uniform(.24, .51)*(.55+.45*math.sin(2.96*t))
                branch(p, tilt, part, r*rng.uniform(.42, .65), level-1,
                       rng.randint(4, 6) if level > 1 else 3)
            p = q

    branch(np.zeros(2), rng.uniform(-.07, .07), 1, 5.2 if dense else 3.3, 3, 19 if dense else 12)
    if dense:
        branch(np.array([0., .14]), rng.choice([-1, 1])*.31, .64, 2.8, 3, 10)
    highest = max(p[1] for _, p, _ in segments)
    widest = max(abs(p[0]) for _, p, _ in segments)
    scale = 3
    image = Image.new('RGBA', (256*scale, 512*scale))
    draw = ImageDraw.Draw(image)

    def pixel(p):
        return (int(scale*(128+119*p[0]/widest)), int(scale*(508-501*p[1]/highest)))

    for a, b, radius in segments:
        x, y = pixel(a)
        u, v = pixel(b)
        w = max(2, round(scale*radius*(2.15 if dense else 1.92)))
        bark = rng.randrange(39, 78) + min(40, w*2)
        draw.line((x, y, u, v), fill=(bark,)*3+(255,), width=w)
        horizontal = abs(x-u)/max(math.hypot(x-u, y-v), 1)
        if rng.random() < .13+.56*horizontal:
            rime = rng.randrange(164, 246)
            reach = rng.uniform(.43, .98)
            lift = int(w*.39)
            draw.line((x, y-lift, int(x+(u-x)*reach), int(y+(v-y)*reach)-lift),
                      fill=(rime,)*3+(255,), width=max(1, round(w*.48)))
    tile = np.array(image.resize((256, 512), Image.Resampling.LANCZOS))
    empty = tile[:, :, 3] < 23
    z, x = ndimage.distance_transform_edt(empty, return_distances=False, return_indices=True)
    tile[empty, :3] = tile[z[empty], x[empty], :3]
    tile[:, :, 3] = np.clip(tile[:, :, 3]*1.27, 1, 255)
    return Image.fromarray(tile)


def twigs(out):
    rng = random.Random(654880)
    atlas = Image.new('RGBA', (1024, 1024))
    for i in range(8):
        atlas.paste(spray(rng, i >= 4), (256*(i % 4), 512*(i//4)))
    atlas.save(out/'twigs.webp', quality=91, method=5)
