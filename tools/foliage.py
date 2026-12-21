"""Generate the 4-column alpine spruce foliage atlas (`spruce.webp`).

Drop-in replacement for `tools/bake.py:spruces`. Preserves 4 evenly sized
columns with upright orientation (apex v=0, base v=1) for `forest.ts` and `stations.ts`.
"""

from __future__ import annotations

import math
from pathlib import Path
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[1] / "public" / "wengen"


def _needle_stamps(rng: np.random.Generator, count: int = 24, size: int = 33):
    half = (size - 1) * 0.5
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    xx, yy = (xx - half) / half, (yy - half) / half
    r2 = xx * xx + yy * yy
    stamps = []
    for i in range(count):
        alpha = np.zeros((size, size), np.float32)
        lit = np.full((size, size), 0.78, np.float32)
        hanging = (i % 3 == 0)
        base = math.pi * 0.5 if hanging else float(rng.uniform(-math.pi, math.pi))
        fan = float(rng.uniform(1.3, 2.2)) if hanging else float(rng.uniform(2.4, math.tau))
        n = int(rng.integers(10, 16))
        for k in range(n):
            ang = base + ((k / max(1, n - 1)) - 0.5) * fan + float(rng.uniform(-0.35, 0.35))
            ca, sa = math.cos(ang), math.sin(ang)
            ox = float(rng.uniform(-0.22, 0.22))
            oy = float(rng.uniform(-0.24, 0.14)) if hanging else float(rng.uniform(-0.22, 0.22))
            dx, dy = xx - ox, yy - oy
            along, across = dx * ca + dy * sa, -dx * sa + dy * ca
            length = float(rng.uniform(0.42, 0.86))
            t = np.clip(along / length, 0.0, 1.0)
            barbs = 0.65 + 0.35 * np.sin(along * float(rng.uniform(22, 34)) - np.abs(across) * 16 + float(rng.uniform(0, math.tau)))
            w = (0.095 + 0.105 * (1.0 - 0.6 * t)) * barbs
            sa_k = np.where(
                (along >= -0.08) & (along <= length),
                (np.clip(1.0 - np.abs(across) / np.maximum(w, 1e-3), 0.0, 1.0) ** 0.58)
                * np.clip((along + 0.10) * 6.5, 0.0, 1.0)
                * np.clip((length - along) * 6.5, 0.0, 1.0),
                0.0,
            )
            lit = np.where(sa_k > alpha, 0.72 + 0.26 * t + 0.10 * barbs, lit)
            alpha = np.maximum(alpha, sa_k)
        grain = np.clip(rng.normal(1.0, 0.10, (size, size)).astype(np.float32), 0.72, 1.24)
        alpha = np.clip(alpha * grain * np.clip((1.0 - r2) * 3.0, 0.0, 1.0), 0.0, 1.0)
        stamps.append((alpha, np.clip(lit * (1.0 - 0.12 * yy), 0.55, 1.18)))
    return stamps


def _splat(rgb, alpha, cx, cy, sa_src, sl_src, col, sx, sy, opacity):
    h, w = alpha.shape
    sh, sw = sa_src.shape
    tw, th = max(5, int(round(sw * sx))), max(5, int(round(sh * sy)))
    yi = np.clip(np.rint(np.linspace(0, sh - 1, th)).astype(np.int32), 0, sh - 1)
    xi = np.clip(np.rint(np.linspace(0, sw - 1, tw)).astype(np.int32), 0, sw - 1)
    x0, y0 = int(round(cx - tw * 0.5)), int(round(cy - th * 0.5))
    dx0, dy0, dx1, dy1 = max(0, x0), max(0, y0), min(w, x0 + tw), min(h, y0 + th)
    if dx0 >= dx1 or dy0 >= dy1:
        return
    sa = sa_src[yi][:, xi][dy0 - y0 : dy1 - y0, dx0 - x0 : dx1 - x0] * opacity
    sl = sl_src[yi][:, xi][dy0 - y0 : dy1 - y0, dx0 - x0 : dx1 - x0]
    da = alpha[dy0:dy1, dx0:dx1]
    oa = sa + da * (1.0 - sa)
    rgb[dy0:dy1, dx0:dx1] = (
        sl[:, :, None] * col * sa[:, :, None] + rgb[dy0:dy1, dx0:dx1] * (da * (1.0 - sa))[:, :, None]
    ) / np.maximum(oa, 1e-5)[:, :, None]
    alpha[dy0:dy1, dx0:dx1] = oa


def _wood(rgb, alpha, x0, y0, x1, y1, r0, r1, col):
    h, w = alpha.shape
    pad = int(math.ceil(max(r0, r1))) + 2
    bx0, bx1 = max(0, int(min(x0, x1)) - pad), min(w, int(max(x0, x1)) + pad)
    by0, by1 = max(0, int(min(y0, y1)) - pad), min(h, int(max(y0, y1)) + pad)
    if bx0 >= bx1 or by0 >= by1:
        return
    yy, xx = np.mgrid[by0:by1, bx0:bx1].astype(np.float32)
    dx, dy = x1 - x0, y1 - y0
    t = np.clip(((xx - x0) * dx + (yy - y0) * dy) / (dx * dx + dy * dy + 1e-6), 0.0, 1.0)
    dist = np.hypot(xx - (x0 + t * dx), yy - (y0 + t * dy))
    rad = r0 + (r1 - r0) * t
    sa = np.clip(rad + 0.65 - dist, 0.0, 1.0) * 0.96
    if not np.any(sa > 0.01):
        return
    side = np.clip(dist / np.maximum(rad, 0.5), 0.0, 1.0)
    shade = (0.72 + 0.32 * (1.0 - side * side)) * (0.9 + 0.1 * np.sin(yy * 0.55 + xx * 0.9))
    da = alpha[by0:by1, bx0:bx1]
    oa = sa + da * (1.0 - sa)
    rgb[by0:by1, bx0:bx1] = (
        shade[:, :, None] * col * sa[:, :, None] + rgb[by0:by1, bx0:bx1] * (da * (1.0 - sa))[:, :, None]
    ) / np.maximum(oa, 1e-5)[:, :, None]
    alpha[by0:by1, bx0:bx1] = oa


def _dilate(rgb: np.ndarray, alpha: np.ndarray, passes: int = 12) -> np.ndarray:
    """Propagate dark-damped foliage RGB into transparent exterior to prevent bright/black mip halos."""
    out = rgb.copy()
    valid = alpha > 0.12
    h, w = valid.shape
    for _ in range(passes):
        if np.all(valid):
            break
        acc = np.zeros_like(out)
        wsum = np.zeros((h, w), np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ys, xs = slice(max(0, -dy), min(h, h - dy)), slice(max(0, -dx), min(w, w - dx))
            yd, xd = slice(max(0, dy), min(h, h + dy)), slice(max(0, dx), min(w, w + dx))
            wt = valid[ys, xs].astype(np.float32)
            acc[yd, xd] += out[ys, xs] * wt[:, :, None]
            wsum[yd, xd] += wt
        fill = (~valid) & (wsum > 0.0)
        # Slightly dampen padded exterior color so distant mipmaps never form pale halos
        out[fill] = (acc[fill] / wsum[fill, None]) * 0.95
        valid |= fill
    if not np.all(valid) and np.any(alpha > 0.25):
        out[~valid] = rgb[alpha > 0.25].mean(axis=0) * 0.85
    return out


# (crown_start, max_r_frac, taper, shoulder, droop, upturn, whorls, branches, curtain, base, tip, shadow, asym, gap)
SPECIES = [
    (0.895, 0.425, 0.76, 0.10, 0.46, 0.18, 29, 7, 1.05, (.155, .232, .158), (.218, .295, .185), (.058, .096, .086), 0.22, 0.09),
    (0.915, 0.455, 0.66, 0.20, 0.52, 0.14, 30, 8, 1.22, (.162, .238, .154), (.226, .302, .182), (.054, .092, .082), 0.24, 0.07),
    (0.885, 0.435, 0.60, 0.28, 0.36, 0.22, 27, 7, 0.92, (.138, .216, .170), (.195, .276, .198), (.052, .090, .092), 0.28, 0.13),
    (0.905, 0.395, 0.84, 0.06, 0.40, 0.24, 28, 7, 0.96, (.176, .248, .158), (.248, .318, .188), (.064, .100, .084), 0.24, 0.10),
]


def _render_column(col_w: int, col_h: int, idx: int, stamps, rng: np.random.Generator):
    crown_start, r_frac, taper, shld, droop_g, upturn_g, n_whorls, n_br_base, curt, bc, tc, sc_col, asym_g, gap_p = SPECIES[idx]
    base_col, tip_col, shadow_col = (np.array(c, np.float32) for c in (bc, tc, sc_col))
    bark = np.array((0.20, 0.15, 0.115), np.float32)
    rgb, alpha = np.zeros((col_h, col_w, 3), np.float32), np.zeros((col_h, col_w), np.float32)
    cx, px_scale, n_st = col_w * 0.5, col_w / 384.0, len(stamps)
    sway_a, sway_p = float(rng.uniform(2.0, 5.0)) * px_scale, float(rng.uniform(0, math.tau))
    trunk_x = lambda v: cx + math.sin(v * math.pi * 1.35 + sway_p) * sway_a * (1.0 - v)

    prims = []
    for i in range(20):
        v0, v1 = 0.045 + 0.955 * i / 20, 0.045 + 0.955 * (i + 1) / 20
        prims.append((-1.5, 0, (trunk_x(v0), v0 * col_h, trunk_x(v1), v1 * col_h,
                                (0.8 + 4.8 * v0 ** 1.4) * px_scale, (0.8 + 4.8 * v1 ** 1.4) * px_scale,
                                bark * (0.55 if v0 < 0.84 else 0.95))))
    for _ in range(5):
        v, side = float(rng.uniform(0.87, 0.95)), -1.0 if rng.random() < 0.5 else 1.0
        tx, ty, bl = trunk_x(v), v * col_h, float(rng.uniform(12, 26)) * px_scale
        prims.append((-2.0, 0, (tx, ty, tx + side * bl, ty + bl * 0.36, 1.3 * px_scale, 0.45 * px_scale, bark * 0.65)))

    def push(x, y, z, rn, wr, th, sx, sy, under, hj, hang=False, op=0.92):
        if y < 4 or y > col_h - 8 or x < 4 or x > col_w - 4:
            return
        zn = max(-1.0, min(1.0, z / max(wr, 1.0)))
        # Keep outer rim contrast restrained so trees never acquire a pale glowing edge
        ao = 0.46 + 0.54 * (rn ** 0.72)
        depth = 0.52 + 0.48 * (0.5 + 0.5 * zn)
        tip_w = min(1.0, max(0.0, 0.12 + 0.72 * rn + 0.10 * (1.0 - th)))
        col = base_col * (1.0 - tip_w) + tip_col * tip_w + hj
        shade = ao * depth * (0.86 + 0.18 * (1.0 - th)) * (1.0 - 0.44 * under) * float(rng.uniform(0.88, 1.12))
        sw = max(0.0, min(1.0, 1.0 - shade))
        final = col * (0.60 + 0.56 * shade) * (1.0 - 0.46 * sw) + shadow_col * (0.46 * sw)
        si = (int(rng.integers(0, (n_st + 2) // 3)) * 3 if hang else int(rng.integers(0, n_st))) % n_st
        prims.append((z, 1, (x, y, si, final, sx, sy, op)))

    waves = rng.uniform(0, math.tau, 4)
    ts = np.sort(np.clip(np.linspace(0, 1, n_whorls) ** 1.30 + rng.uniform(-0.014, 0.014, n_whorls) * (0.35 + 0.65 * np.linspace(0, 1, n_whorls)), 0, 1))
    golden = 2.39996323
    for wi, t in enumerate(ts):
        tf = float(t)
        va = 0.022 + tf * (crown_start - 0.022)
        xa, ya = trunk_x(va), va * col_h
        wave = 1.0 + 0.15 * math.sin(tf * 13 + waves[0]) + 0.11 * math.cos(tf * 25 + waves[1]) + 0.08 * math.sin(tf * 6.5 + waves[2])
        lim = col_w * min(0.468, 0.215 + 0.265 * va)
        wr = min(lim, (10 * px_scale + col_w * r_frac * (tf ** taper)) * wave * (1 + shld * math.sin(tf * math.pi) * (1 - 0.35 * tf)) * (1 - 0.12 * max(0.0, (tf - 0.86) / 0.14) ** 1.5))

        cr = (0.58 + 0.65 * (0.25 + 0.75 * tf)) * px_scale
        for _ in range(2):
            push(xa + float(rng.uniform(-6, 6)) * px_scale, ya + float(rng.uniform(-3, 9)) * px_scale,
                 float(rng.uniform(-6, 4)), 0.15, wr, tf, cr * 1.15, cr * 0.95, 0.65, np.zeros(3, np.float32), op=0.94)

        nb = n_br_base if tf > 0.12 else max(4, n_br_base - 2)
        for bi in range(nb):
            if 0.32 < tf < 0.85 and rng.random() < gap_p:
                continue
            az = wi * golden + (bi / nb) * math.tau + float(rng.uniform(-0.38, 0.38))
            ca, sa = math.cos(az), math.sin(az)
            bl = min(lim * 0.99, wr * float(rng.uniform(0.62, 1.16)) * (1 + asym_g * math.sin(az * 1.3 + waves[3] + tf * 5.2)))
            by0 = ya + float(rng.uniform(-7, 7)) * px_scale * (0.3 + 0.7 * tf)
            dr = bl * droop_g * (0.12 + 1.08 * tf ** 1.05) * float(rng.uniform(0.76, 1.28))
            ul = -bl * 0.28 * max(0.0, 1.0 - tf * 3.6)
            ut = bl * upturn_g * (0.35 + 0.65 * tf) * float(rng.uniform(0.7, 1.35))
            hj = rng.uniform(-0.018, 0.018, 3).astype(np.float32)

            steps = max(4, int(math.ceil(bl / (7.2 * px_scale))))
            for si in range(1, steps + 1):
                u = si / steps
                bx = xa + ca * bl * u + float(rng.uniform(-2.4, 2.4)) * px_scale
                bz = sa * bl * u
                by = by0 + ul * u + dr * u ** 1.38 - ut * u ** 3.0 + float(rng.uniform(-2.5, 2.5)) * px_scale
                sc = (0.50 + 0.58 * (0.25 + 0.75 * tf)) * (1.08 - 0.56 * u ** 1.1) * px_scale
                push(bx, by, bz, u, wr, tf, sc * float(rng.uniform(0.85, 1.22)), sc * float(rng.uniform(0.75, 1.12)), 0.0, hj)

                if tf > 0.14 and 0.18 < u < 0.96 and rng.random() < 0.78:
                    drop = (7 + 22 * tf) * (1 - 0.3 * u) * curt * float(rng.uniform(0.55, 1.35)) * px_scale
                    nh = 2 if drop > 15 * px_scale else 1
                    for hi in range(nh):
                        hf = (hi + 1) / (nh + 0.25)
                        hsc = sc * (0.86 - 0.16 * hf)
                        push(bx + ca * 2.5 * hf + float(rng.uniform(-3, 3)) * px_scale, by + drop * hf,
                             bz - 1.5 - 1.5 * hi, max(0.15, u * (0.88 - 0.12 * hf)), wr, tf,
                             hsc * 0.85, hsc * 1.18, 0.42 + 0.28 * hf, hj, hang=True, op=0.88)

                if tf > 0.15 and 0.28 < u < 0.82 and si % 3 == 0 and rng.random() < 0.75:
                    for side in (-1.0, 1.0):
                        if rng.random() < 0.35:
                            continue
                        saz = az + side * float(rng.uniform(0.45, 0.92))
                        sca, ssa = math.cos(saz), math.sin(saz)
                        sl = bl * (0.28 + 0.22 * (1 - u)) * float(rng.uniform(0.65, 1.25))
                        ss = max(2, int(math.ceil(sl / (6.8 * px_scale))))
                        for ki in range(1, ss + 1):
                            su = ki / ss
                            sx, sz = bx + sca * sl * su, bz + ssa * sl * su
                            sy = by + sl * su * su * (0.26 + 0.30 * tf) - sl * 0.08 * su ** 3
                            if abs(sx - cx) > col_w * min(0.468, 0.215 + 0.265 * max(0.0, min(1.0, sy / col_h))):
                                break
                            ssc = sc * (0.86 - 0.36 * su)
                            push(sx, sy, sz, min(1.0, math.hypot(sx - xa, sz) / max(wr, 1.0)), wr, tf,
                                 ssc * float(rng.uniform(0.85, 1.18)), ssc * float(rng.uniform(0.80, 1.12)), 0.12 * su, hj)

    for k in range(14):
        v = 0.009 + k * 0.0034
        sc = (0.30 + 0.028 * k) * px_scale
        push(trunk_x(v) + float(rng.uniform(-3, 3)) * px_scale * k / 14, v * col_h, 18 + k * 0.1,
             0.75, 18.0, 0.02, sc, sc * 1.18, 0.0, np.zeros(3, np.float32), op=0.95)

    prims.sort(key=lambda item: item[0])
    for _, kind, pl in prims:
        if kind == 0:
            _wood(rgb, alpha, *pl)
        else:
            bx, by, si, col, sx, sy, op = pl
            _splat(rgb, alpha, bx, by, stamps[si][0], stamps[si][1], col, sx, sy, op)

    alpha = np.clip((alpha - 0.04) / 0.82, 0.0, 1.0)
    return _dilate(np.clip(rgb, 0.0, 1.0), alpha, 12), alpha


def generate_spruce_atlas(width: int = 1536, height: int = 768, seed: int = 2026) -> Image.Image:
    stamps = _needle_stamps(np.random.default_rng(seed))
    cw = width // 4
    rgba = np.empty((height, width, 4), np.uint8)
    for col in range(4):
        c_rgb, c_a = _render_column(cw, height, col, stamps, np.random.default_rng(seed + 193 * (col + 1)))
        rgba[:, col * cw : (col + 1) * cw, :3] = np.rint(np.clip(c_rgb, 0, 1) * 255).astype(np.uint8)
        rgba[:, col * cw : (col + 1) * cw, 3] = np.rint(np.clip(c_a, 0, 1) * 255).astype(np.uint8)
    return Image.fromarray(rgba, mode="RGBA")


def spruces(out_dir: Path = OUT) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    target = out_dir / "spruce.webp"
    generate_spruce_atlas().save(target, format="WEBP", quality=91, method=5)
    return target


if __name__ == "__main__":
    path = spruces()
    arr = np.asarray(Image.open(path))
    m = arr[:, :, 3] > 120
    print(f"{path.name}: {path.stat().st_size / 1024:.1f} KiB, {arr.shape[1]}x{arr.shape[0]}, opaque={m.mean():.3f}, mean_rgb={arr[m, :3].mean(axis=0).round(1).tolist()}")
