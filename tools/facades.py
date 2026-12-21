"""Generate the photographic architectural material & detail atlas chalets.webp.

Uses preexisting CC0 photographic textures in public/wengen/ (timber, planks,
concrete, paving, limestone) with deterministic seeded NumPy/Pillow processing.
Each of the 4x4 cells has a gutter to prevent mipmap bleed.
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage


ROOT = Path(__file__).resolve().parents[1]
WENGEN = ROOT / "public" / "wengen"
CELL = 384
GUTTER = CELL // 16
ACTIVE = CELL - 2 * GUTTER


def load_tex(name: str, size: int = ACTIVE) -> np.ndarray:
    with Image.open(WENGEN / f"{name}.webp") as im:
        im = im.convert("RGB").resize((size, size), Image.Resampling.LANCZOS)
        return np.asarray(im, dtype=np.float32) / 255.0


def load_gray(name: str, size: int = ACTIVE) -> np.ndarray:
    with Image.open(WENGEN / f"{name}.webp") as im:
        im = im.convert("L").resize((size, size), Image.Resampling.LANCZOS)
        return np.asarray(im, dtype=np.float32) / 255.0


def seamless_blend(arr: np.ndarray, margin: int = 36) -> np.ndarray:
    """Make an arbitrary photo tile seamlessly across X and Y via periodic crossfade."""
    h, w = arr.shape[:2]
    out = arr.copy()
    rolled_x = np.roll(out, w // 2, axis=1)
    wx = np.zeros(w, dtype=np.float32)
    t = np.linspace(0.0, 1.0, margin, dtype=np.float32)
    t = t * t * (3.0 - 2.0 * t)
    wx[:margin] = 0.5 * (1.0 - t)
    wx[-margin:] = 0.5 * t
    out = out * (1.0 - wx[None, :, None]) + rolled_x * wx[None, :, None]

    rolled_y = np.roll(out, h // 2, axis=0)
    wy = np.zeros(h, dtype=np.float32)
    wy[:margin] = 0.5 * (1.0 - t)
    wy[-margin:] = 0.5 * t
    out = out * (1.0 - wy[:, None, None]) + rolled_y * wy[:, None, None]
    return out


def pad_cell(tile: np.ndarray, wrap_x: bool = True, wrap_y: bool = True) -> np.ndarray:
    arr = np.clip(tile, 0.0, 1.0)
    mode_x = "wrap" if wrap_x else "edge"
    mode_y = "wrap" if wrap_y else "edge"
    arr = np.pad(arr, ((GUTTER, GUTTER), (0, 0), (0, 0)), mode=mode_y)
    arr = np.pad(arr, ((0, 0), (GUTTER, GUTTER), (0, 0)), mode=mode_x)
    return (arr * 255.0 + 0.5).astype(np.uint8)


def fbm_periodic(rng: np.random.Generator, size: int, sigmas: list[tuple[float, float]]) -> np.ndarray:
    out = np.zeros((size, size), dtype=np.float32)
    total = 0.0
    for sigma, weight in sigmas:
        noise = rng.standard_normal((size, size)).astype(np.float32)
        out += ndimage.gaussian_filter(noise, sigma=sigma, mode="wrap") * weight
        total += weight
    out /= max(total, 1e-6)
    std = float(out.std())
    return out / max(std, 1e-6)


def make_horizontal_timber(base: np.ndarray, rng: np.random.Generator,
                           tint: tuple[float, float, float], contrast: float,
                           courses: int, desat: float = 0.25) -> np.ndarray:
    tile = seamless_blend(base, 28)
    luma = tile @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    tile = tile * (1.0 - desat) + luma[:, :, None] * desat
    mean_l = float(luma.mean())
    tile = mean_l + (tile - mean_l) * contrast
    tile *= np.array(tint, dtype=np.float32) / max(mean_l, 0.1)

    y = np.arange(ACTIVE, dtype=np.float32)
    course_h = ACTIVE / courses
    course_idx = np.floor(y / course_h).astype(int)
    local_y = (y % course_h) / course_h

    # Subtle per-course tone variation and horizontal notched-log shadow grooves
    course_var = rng.uniform(0.91, 1.08, size=courses).astype(np.float32)
    row_mod = course_var[course_idx]
    groove = np.ones(ACTIVE, dtype=np.float32)
    groove *= 1.0 - 0.54 * np.exp(-((local_y / 0.052) ** 2))
    groove *= 1.0 - 0.32 * np.exp(-(((1.0 - local_y) / 0.042) ** 2))
    bevel = 1.0 + 0.07 * np.exp(-(((local_y - 0.10) / 0.05) ** 2)) - 0.05 * local_y

    macro = fbm_periodic(rng, ACTIVE, [(32.0, 0.65), (10.0, 0.35)])
    shade = (row_mod * groove * bevel)[:, None] * (1.0 + 0.055 * macro)
    return np.clip(tile * shade[:, :, None], 0.02, 0.96)


def make_vertical_barn_timber(planks_v: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    tile = seamless_blend(planks_v, 28)
    luma = tile @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    # Desaturate toward weathered alpine silver-brown mountain spruce
    desat = luma[:, :, None] * np.array([1.04, 0.98, 0.90], dtype=np.float32)
    tile = tile * 0.32 + desat * 0.68
    tile *= 0.44 / max(float(tile.mean()), 0.1)

    boards = 14
    x = np.arange(ACTIVE, dtype=np.float32)
    bw = ACTIVE / boards
    bidx = np.floor(x / bw).astype(int)
    lx = (x % bw) / bw
    bvar = rng.uniform(0.86, 1.13, size=boards).astype(np.float32)[bidx]
    seam = 1.0 - 0.55 * np.exp(-((lx / 0.046) ** 2)) - 0.38 * np.exp(-(((1.0 - lx) / 0.046) ** 2))
    streak = ndimage.gaussian_filter(rng.standard_normal((ACTIVE, ACTIVE)).astype(np.float32),
                                     sigma=(42.0, 3.0), mode="wrap")
    streak /= max(float(streak.std()), 1e-6)
    shade = (bvar * seam)[None, :] * (1.0 + 0.06 * streak)
    return np.clip(tile * shade[:, :, None], 0.03, 0.94)


def make_plaster(concrete: np.ndarray, rng: np.random.Generator, ashlar: bool = False) -> np.ndarray:
    tile = seamless_blend(concrete, 36)
    luma = tile @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    luma_hi = luma - ndimage.gaussian_filter(luma, sigma=18.0, mode="wrap")
    macro = fbm_periodic(rng, ACTIVE, [(48.0, 0.65), (14.0, 0.35)])
    base = np.array([0.87, 0.855, 0.828], dtype=np.float32)[None, None, :]
    out = base + (luma_hi[:, :, None] * (0.36 if not ashlar else 0.28)) + (macro[:, :, None] * 0.018)
    warmth = fbm_periodic(rng, ACTIVE, [(38.0, 1.0)]) * 0.008
    out[:, :, 0] += warmth
    out[:, :, 2] -= warmth * 0.7

    if ashlar:
        rows = 8
        y = np.arange(ACTIVE, dtype=np.float32)
        rh = ACTIVE / rows
        ly = (y % rh) / rh
        ridx = np.floor(y / rh).astype(int)
        h_seam = 1.0 - 0.12 * np.exp(-((ly / 0.024) ** 2)) + 0.03 * np.exp(-(((ly - 0.042) / 0.020) ** 2))
        out *= h_seam[:, None, None]
        cols = 4
        cw = ACTIVE / cols
        x = np.arange(ACTIVE, dtype=np.float32)[None, :]
        shift = (ridx[:, None] % 2) * (cw * 0.5)
        lx = ((x + shift) % cw) / cw
        v_seam = 1.0 - 0.048 * (np.exp(-((lx / 0.016) ** 2)) + np.exp(-(((1.0 - lx) / 0.016) ** 2)))
        out *= v_seam[:, :, None]
    else:
        wash = ndimage.gaussian_filter(rng.standard_normal((ACTIVE, ACTIVE)).astype(np.float32),
                                       sigma=(50.0, 6.0), mode="wrap")
        wash /= max(float(wash.std()), 1e-6)
        out *= 1.0 + 0.016 * wash[:, :, None]
    return np.clip(out, 0.05, 0.98)


def make_stone_masonry(paving: np.ndarray, limestone: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Coursed rough alpine granite/limestone foundation masonry (Sockel)."""
    rock = seamless_blend(np.stack([limestone] * 3, axis=-1), 28)[:, :, 0]
    rock_hi = rock - ndimage.gaussian_filter(rock, sigma=14.0, mode="wrap")
    pav_l = seamless_blend(paving, 28) @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    pav_hi = pav_l - ndimage.gaussian_filter(pav_l, sigma=16.0, mode="wrap")

    rows = 10
    yy, xx = np.mgrid[0:ACTIVE, 0:ACTIVE].astype(np.float32)
    rh = ACTIVE / rows
    # Subtle organic undulation of stone course heights
    wobble = ndimage.gaussian_filter(rng.standard_normal((ACTIVE, ACTIVE)).astype(np.float32), sigma=(6.0, 18.0), mode="wrap")
    wobble /= max(float(wobble.std()), 1e-6)
    yw = (yy + wobble * 1.6) % ACTIVE
    r_idx = np.floor(yw / rh).astype(int) % rows
    ly = (yw % rh) / rh

    cols = 6
    cw = ACTIVE / cols
    row_shift = rng.uniform(0.0, cw, size=rows).astype(np.float32)[r_idx]
    xw = (xx + row_shift + wobble * 2.0) % ACTIVE
    c_idx = np.floor(xw / cw).astype(int) % cols
    lx = (xw % cw) / cw

    # Recessed mortar joints between dressed/rough alpine stones
    h_mortar = np.exp(-((ly / 0.065) ** 2)) + np.exp(-(((1.0 - ly) / 0.055) ** 2))
    v_mortar = np.exp(-((lx / 0.042) ** 2)) + np.exp(-(((1.0 - lx) / 0.042) ** 2))
    mortar = np.clip(np.maximum(h_mortar, v_mortar), 0.0, 1.0)
    # Stone face relief: slightly brighter upper bevel, shadowed bottom edge
    bevel = 0.94 + 0.10 * np.exp(-(((ly - 0.14) / 0.10) ** 2)) - 0.08 * np.exp(-(((1.0 - ly - 0.08) / 0.08) ** 2))

    # Realistic per-stone mineral tone (warm grey, alpine limestone, faint ochre-granite)
    s_val = rng.uniform(0.46, 0.68, size=(rows, cols)).astype(np.float32)[r_idx, c_idx]
    s_warm = rng.uniform(-0.025, 0.035, size=(rows, cols)).astype(np.float32)[r_idx, c_idx]
    stone_l = s_val * bevel + rock_hi * 0.34 + pav_hi * 0.22
    stone_rgb = np.stack([stone_l * (1.03 + s_warm), stone_l * 1.00, stone_l * (0.94 - s_warm)], axis=-1)
    mortar_rgb = np.array([0.36, 0.35, 0.33], dtype=np.float32)[None, None, :] + pav_hi[:, :, None] * 0.12
    out = stone_rgb * (1.0 - 0.78 * mortar[:, :, None]) + mortar_rgb * (0.78 * mortar[:, :, None])
    return np.clip(out, 0.04, 0.94)


def make_clay_roof_tiles(concrete: np.ndarray, limestone: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Overlapping Swiss interlocking clay tiles (Falzziegel), oriented down-slope (+Y)."""
    rows, cols = 14, 16
    yy, xx = np.mgrid[0:ACTIVE, 0:ACTIVE].astype(np.float32)
    rh = ACTIVE / rows
    cw = ACTIVE / cols
    r_idx = np.floor(yy / rh).astype(int) % rows
    ly = (yy % rh) / rh
    shift = (r_idx % 2) * (cw * 0.5)
    c_idx = np.floor(((xx + shift) % ACTIVE) / cw).astype(int) % cols
    lx = ((xx + shift) % cw) / cw

    profile_x = (
        0.58
        + 0.22 * np.cos((lx - 0.5) * 2.0 * np.pi)
        - 0.14 * np.exp(-(((lx - 0.13) / 0.08) ** 2))
        - 0.24 * np.exp(-((lx / 0.048) ** 2))
        - 0.24 * np.exp(-(((1.0 - lx) / 0.048) ** 2))
    )
    lap_shadow = 1.0 - 0.58 * np.exp(-((ly / 0.105) ** 2))
    lip_light = 1.0 + 0.09 * np.exp(-(((1.0 - ly - 0.05) / 0.05) ** 2))
    slope_grad = 0.88 + 0.18 * ly

    tile_val = rng.uniform(0.87, 1.12, size=(rows, cols)).astype(np.float32)[r_idx, c_idx]
    tile_warm = rng.uniform(-0.03, 0.035, size=(rows, cols)).astype(np.float32)[r_idx, c_idx]

    conc_l = concrete @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    grit = (conc_l - float(conc_l.mean())) * 0.34 + (limestone - float(limestone.mean())) * 0.20
    moss = fbm_periodic(rng, ACTIVE, [(34.0, 0.6), (10.0, 0.4)])
    weather = 1.0 - 0.14 * np.clip(moss - 0.2, 0.0, 1.6)

    shade = (0.70 + 0.32 * profile_x) * lap_shadow * lip_light * slope_grad * tile_val * weather + grit * 0.32
    r = shade * (0.86 + tile_warm)
    g = shade * (0.70 + tile_warm * 0.25)
    b = shade * (0.60 - tile_warm * 0.4)
    return np.clip(np.stack([r, g, b], axis=-1), 0.05, 0.96)


def make_slate_shingles(limestone: np.ndarray, concrete: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Staggered alpine dark slate / Eternit roof shingles with stone grain."""
    rows, cols = 16, 12
    yy, xx = np.mgrid[0:ACTIVE, 0:ACTIVE].astype(np.float32)
    rh = ACTIVE / rows
    cw = ACTIVE / cols
    r_idx = np.floor(yy / rh).astype(int) % rows
    ly = (yy % rh) / rh
    shift = (r_idx % 2) * (cw * 0.5)
    c_idx = np.floor(((xx + shift) % ACTIVE) / cw).astype(int) % cols
    lx = ((xx + shift) % cw) / cw

    h_lap = 1.0 - 0.50 * np.exp(-((ly / 0.085) ** 2))
    v_gap = 1.0 - 0.40 * (np.exp(-((lx / 0.030) ** 2)) + np.exp(-(((1.0 - lx) / 0.030) ** 2)))
    bottom_edge = 1.0 + 0.09 * np.exp(-(((1.0 - ly - 0.035) / 0.035) ** 2))

    # Refined natural slate variation (avoid loud checkerboard contrast)
    s_val = rng.uniform(0.90, 1.09, size=(rows, cols)).astype(np.float32)[r_idx, c_idx]
    s_cool = rng.uniform(-0.015, 0.015, size=(rows, cols)).astype(np.float32)[r_idx, c_idx]

    stone_hi = limestone - ndimage.gaussian_filter(limestone, sigma=18.0, mode="wrap")
    conc_hi = (concrete @ np.array([0.299, 0.587, 0.114], dtype=np.float32))
    conc_hi -= ndimage.gaussian_filter(conc_hi, sigma=16.0, mode="wrap")
    macro = fbm_periodic(rng, ACTIVE, [(38.0, 0.65), (12.0, 0.35)])

    shade = 0.68 * h_lap * v_gap * bottom_edge * s_val * (1.0 + 0.055 * macro) + stone_hi * 0.24 + conc_hi * 0.14
    r = shade * (0.99 - s_cool)
    g = shade * 1.00
    b = shade * (1.02 + s_cool)
    return np.clip(np.stack([r, g, b], axis=-1), 0.05, 0.95)


def make_standing_seam_metal(concrete: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Architectural standing-seam alpine metal roof (zinc/copper/anthracite)."""
    seams = 8
    yy, xx = np.mgrid[0:ACTIVE, 0:ACTIVE].astype(np.float32)
    sw = ACTIVE / seams
    s_idx = np.floor(xx / sw).astype(int) % seams
    lx = (xx % sw) / sw

    rib_dark = 1.0 - 0.58 * np.exp(-(((lx - 0.024) / 0.016) ** 2)) - 0.34 * np.exp(-(((lx - 0.986) / 0.014) ** 2))
    rib_hi = 1.0 + 0.22 * np.exp(-(((lx - 0.050) / 0.014) ** 2))
    oil_can = 1.0 + 0.022 * np.sin(lx * np.pi)
    panel_var = rng.uniform(0.95, 1.05, size=seams).astype(np.float32)[s_idx]

    locks = 3
    lh = ACTIVE / locks
    ly = (yy % lh) / lh
    lock_seam = 1.0 - 0.17 * np.exp(-((ly / 0.015) ** 2)) + 0.05 * np.exp(-(((ly - 0.024) / 0.013) ** 2))

    conc_l = concrete @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    conc_hi = conc_l - ndimage.gaussian_filter(conc_l, sigma=20.0, mode="wrap")
    streak = ndimage.gaussian_filter(rng.standard_normal((ACTIVE, ACTIVE)).astype(np.float32),
                                     sigma=(48.0, 5.0), mode="wrap")
    streak /= max(float(streak.std()), 1e-6)

    shade = 0.78 * rib_dark * rib_hi * oil_can * panel_var * lock_seam * (1.0 + 0.028 * streak) + conc_hi * 0.14
    return np.clip(np.stack([shade * 0.99, shade * 1.00, shade * 1.015], axis=-1), 0.06, 0.97)


def make_wood_shingles(timber: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Traditional weathered alpine larch wood roof shingles (Holzschindeln)."""
    grain_src = np.rot90(seamless_blend(timber, 24), 1)
    grain_l = grain_src @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    grain_hi = grain_l - ndimage.gaussian_filter(grain_l, sigma=12.0, mode="wrap")

    rows, cols = 18, 22
    yy, xx = np.mgrid[0:ACTIVE, 0:ACTIVE].astype(np.float32)
    rh = ACTIVE / rows
    cw = ACTIVE / cols
    r_idx = np.floor(yy / rh).astype(int) % rows
    ly = (yy % rh) / rh
    row_shift = rng.uniform(0.0, cw, size=rows).astype(np.float32)[r_idx]
    c_idx = np.floor(((xx + row_shift) % ACTIVE) / cw).astype(int) % cols
    lx = ((xx + row_shift) % cw) / cw

    lap = 1.0 - 0.50 * np.exp(-((ly / 0.095) ** 2))
    gap = 1.0 - 0.36 * (np.exp(-((lx / 0.045) ** 2)) + np.exp(-(((1.0 - lx) / 0.045) ** 2)))
    svar = rng.uniform(0.84, 1.14, size=(rows, cols)).astype(np.float32)[r_idx, c_idx]
    macro = fbm_periodic(rng, ACTIVE, [(36.0, 0.65), (10.0, 0.35)])

    shade = 0.68 * lap * gap * svar * (1.0 + 0.075 * macro) + grain_hi * 0.36
    return np.clip(np.stack([shade * 1.03, shade * 0.99, shade * 0.92], axis=-1), 0.05, 0.95)


def make_flat_gravel(limestone: np.ndarray, concrete: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Flat-roof alpine pea-gravel / tarred terrace aggregate."""
    conc_l = concrete @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    fine = rng.standard_normal((ACTIVE, ACTIVE)).astype(np.float32)
    pebbles = ndimage.gaussian_filter(fine, sigma=1.1, mode="wrap")
    pebbles /= max(float(pebbles.std()), 1e-6)
    coarse = fbm_periodic(rng, ACTIVE, [(42.0, 0.55), (15.0, 0.30), (4.0, 0.15)])
    rock_hi = limestone - ndimage.gaussian_filter(limestone, sigma=20.0, mode="wrap")

    yy = np.arange(ACTIVE, dtype=np.float32)[:, None]
    seam_y = 1.0 - 0.08 * np.exp(-((((yy % (ACTIVE / 4)) / (ACTIVE / 4)) / 0.018) ** 2))
    shade = (0.64 + 0.075 * pebbles + 0.055 * coarse + 0.18 * rock_hi + (conc_l - 0.5) * 0.14) * seam_y
    return np.clip(np.stack([shade * 1.01, shade * 1.00, shade * 0.98], axis=-1), 0.08, 0.92)


def make_eave_soffit(planks_h: np.ndarray, planks_v: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Exposed wooden roof rafters and dark tongue-and-groove soffit boards."""
    base = make_horizontal_timber(planks_h, rng, (0.34, 0.25, 0.19), 1.10, 14, desat=0.30)
    rafters = 6
    x = np.arange(ACTIVE, dtype=np.float32)
    rw = ACTIVE / rafters
    lx = (x % rw) / rw
    rafter_mask = np.clip(1.0 - np.abs(lx - 0.5) / 0.13, 0.0, 1.0)
    rafter_mask = np.where(np.abs(lx - 0.5) < 0.11, 1.0, rafter_mask)
    shadow = 1.0 - 0.54 * np.exp(-(((lx - 0.65) / 0.07) ** 2)) - 0.32 * np.exp(-(((lx - 0.35) / 0.05) ** 2))

    r_wood = seamless_blend(planks_v, 24)
    rl = r_wood @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    r_wood = (r_wood * 0.55 + rl[:, :, None] * 0.45) * np.array([0.92, 0.72, 0.54], dtype=np.float32)
    out = base * shadow[None, :, None] * 0.80
    out = out * (1.0 - rafter_mask[None, :, None]) + r_wood * rafter_mask[None, :, None]
    return np.clip(out, 0.02, 0.85)


def make_balcony(planks_h: np.ndarray, planks_v: np.ndarray, rng: np.random.Generator,
                 flowers: bool = False) -> np.ndarray:
    """Carved Bernese Oberland chalet wooden balcony balustrade (seamless X, clamped Y)."""
    wood_h = make_horizontal_timber(planks_h, rng, (0.36, 0.26, 0.19), 1.15, 6, desat=0.28)
    wood_v = seamless_blend(planks_v, 24)
    vl = wood_v @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    wood_v = np.clip((wood_v * 0.60 + vl[:, :, None] * 0.40) * np.array([1.08, 0.84, 0.63], dtype=np.float32), 0.04, 0.85)
    warm_rail = make_horizontal_timber(planks_h, rng, (0.44, 0.32, 0.23), 1.10, 3, desat=0.28)

    yy, xx = np.mgrid[0:ACTIVE, 0:ACTIVE].astype(np.float32)
    yn = yy / ACTIVE
    xn = xx / ACTIVE

    # Deep shadowed recessed balcony porch cavity behind the wooden balustrade
    cavity = wood_h * (0.12 + 0.08 * (1.0 - yn[:, :, None]))

    # Classic flat-sawn carved Bernese wooden chalet balusters (10 broad boards per tile, below handrail)
    balusters = 10
    bx = (xn * balusters) % 1.0
    notch = 0.050 * np.exp(-(((yn - 0.34) / 0.060) ** 2)) + 0.050 * np.exp(-(((yn - 0.62) / 0.060) ** 2))
    half_w = 0.425 - notch
    below_rail = np.clip((yn - 0.11) * 45.0, 0.0, 1.0)
    in_bal = np.clip((half_w - np.abs(bx - 0.5)) * 32.0, 0.0, 1.0) * below_rail
    bal_bevel = (0.88 + 0.18 * np.cos((bx - 0.5) * np.pi * 2.0)) * (1.0 - 0.16 * yn)
    b_idx = (np.floor(xn * balusters).astype(int)) % balusters
    b_var = rng.uniform(0.88, 1.12, size=balusters).astype(np.float32)[b_idx]
    bal_col = wood_v * (bal_bevel * b_var)[:, :, None]

    out = cavity * (1.0 - in_bal[:, :, None]) + bal_col * in_bal[:, :, None]

    # Top weathered timber handrail (yn 0.04..0.13)
    under_rail_shadow = 1.0 - 0.50 * np.exp(-((np.maximum(0.0, yn - 0.13) / 0.055) ** 2))
    out *= np.where(yn > 0.13, under_rail_shadow, 1.0)[:, :, None]
    rail_m = np.clip((0.045 - np.abs(yn - 0.085)) * 65.0, 0.0, 1.0)
    rail_grad = 1.16 - 0.38 * np.clip((yn - 0.04) / 0.09, 0.0, 1.0)
    out = out * (1.0 - rail_m[:, :, None]) + (warm_rail * rail_grad[:, :, None]) * rail_m[:, :, None]

    # Lower balcony deck fascia beam (yn 0.77..0.92) + dark deck underside lip (0.92..1.0)
    fascia_m = np.clip((0.075 - np.abs(yn - 0.845)) * 60.0, 0.0, 1.0)
    fascia_grad = 1.06 - 0.40 * np.clip((yn - 0.77) / 0.15, 0.0, 1.0)
    out = out * (1.0 - fascia_m[:, :, None]) + (wood_h * 0.94 * fascia_grad[:, :, None]) * fascia_m[:, :, None]
    slab_bot = np.clip((yn - 0.91) / 0.09, 0.0, 1.0)
    out *= (1.0 - 0.68 * slab_bot)[:, :, None]

    if flowers:
        # Subtle, natural-scale alpine geranium planter nestled along handrail
        fx0, fx1 = 0.18, 0.82
        f_shadow = np.exp(-(((yn - 0.24) / 0.08) ** 2)) * np.clip((xn - fx0) * 16, 0, 1) * np.clip((fx1 - xn) * 16, 0, 1)
        out *= (1.0 - 0.38 * f_shadow)[:, :, None]

        foliage_a = np.zeros((ACTIVE, ACTIVE), dtype=np.float32)
        foliage_rgb = np.zeros((ACTIVE, ACTIVE, 3), dtype=np.float32)
        for _ in range(380):
            cx = rng.uniform(fx0 * ACTIVE, fx1 * ACTIVE)
            cy = rng.uniform(0.055 * ACTIVE, 0.215 * ACTIVE)
            rx = rng.uniform(4.0, 10.5)
            ry = rng.uniform(3.5, 9.0)
            x0, x1 = max(0, int(cx - rx - 2)), min(ACTIVE, int(cx + rx + 3))
            y0, y1 = max(0, int(cy - ry - 2)), min(ACTIVE, int(cy + ry + 3))
            dy_g = (yy[y0:y1, x0:x1] - cy) / ry
            dx_g = (xx[y0:y1, x0:x1] - cx) / rx
            m = np.clip((1.0 - (dx_g * dx_g + dy_g * dy_g)) * 2.5, 0.0, 1.0)
            top_lit = 0.60 + 0.45 * np.clip(1.0 - (cy / (0.22 * ACTIVE)), 0.0, 1.0)
            tone = rng.uniform(0.72, 1.12) * top_lit
            col = np.array([0.13 * tone, 0.23 * tone, 0.12 * tone], dtype=np.float32)
            foliage_rgb[y0:y1, x0:x1] = foliage_rgb[y0:y1, x0:x1] * (1.0 - m[:, :, None]) + col * m[:, :, None]
            foliage_a[y0:y1, x0:x1] = np.maximum(foliage_a[y0:y1, x0:x1], m)

        bloom_palette = [
            np.array([0.60, 0.15, 0.15], dtype=np.float32),
            np.array([0.68, 0.22, 0.21], dtype=np.float32),
            np.array([0.48, 0.11, 0.12], dtype=np.float32),
            np.array([0.72, 0.40, 0.41], dtype=np.float32),
            np.array([0.82, 0.77, 0.73], dtype=np.float32),
        ]
        for _ in range(110):
            cx = rng.uniform((fx0 + 0.03) * ACTIVE, (fx1 - 0.03) * ACTIVE)
            cy = rng.uniform(0.065 * ACTIVE, 0.185 * ACTIVE)
            base_c = bloom_palette[int(rng.integers(0, len(bloom_palette)))]
            for _ in range(4):
                bx_c = cx + rng.uniform(-5.0, 5.0)
                by_c = cy + rng.uniform(-4.0, 4.0)
                r = rng.uniform(1.8, 3.5)
                x0, x1 = max(0, int(bx_c - r - 1)), min(ACTIVE, int(bx_c + r + 2))
                y0, y1 = max(0, int(by_c - r - 1)), min(ACTIVE, int(by_c + r + 2))
                if x1 <= x0 or y1 <= y0:
                    continue
                d2 = ((xx[y0:y1, x0:x1] - bx_c) ** 2 + (yy[y0:y1, x0:x1] - by_c) ** 2) / (r * r)
                m = np.clip((1.0 - d2) * 2.5, 0.0, 1.0)
                lit = base_c * rng.uniform(0.80, 1.10)
                foliage_rgb[y0:y1, x0:x1] = foliage_rgb[y0:y1, x0:x1] * (1.0 - m[:, :, None]) + lit * m[:, :, None]
                foliage_a[y0:y1, x0:x1] = np.maximum(foliage_a[y0:y1, x0:x1], m)

        out = out * (1.0 - foliage_a[:, :, None]) + foliage_rgb * foliage_a[:, :, None]

    return np.clip(out, 0.02, 0.94)


def make_louvered_shutter(timber: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Neutral-bright photographic wooden louvered shutter for per-building tinting."""
    grain = np.rot90(seamless_blend(timber, 20), 1)
    gl = grain @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    ghi = gl - ndimage.gaussian_filter(gl, sigma=14.0, mode="wrap")

    yy, xx = np.mgrid[0:ACTIVE, 0:ACTIVE].astype(np.float32)
    yn = yy / ACTIVE
    xn = xx / ACTIVE

    shade = np.full((ACTIVE, ACTIVE), 0.80, dtype=np.float32) + ghi * 0.20
    border_d = np.minimum(np.minimum(xn, 1.0 - xn), np.minimum(yn, 1.0 - yn))
    shade *= 0.65 + 0.35 * np.clip(border_d / 0.035, 0.0, 1.0)

    in_x = (xn > 0.15) & (xn < 0.85)
    in_top = (yn > 0.08) & (yn < 0.47)
    in_bot = (yn > 0.54) & (yn < 0.92)
    in_louvers = in_x & (in_top | in_bot)

    slats = 20
    ly = (yn * slats) % 1.0
    slat_shade = (0.48 + 0.44 * np.sin(ly * np.pi)) * (1.0 - 0.52 * np.exp(-((ly / 0.16) ** 2)))
    recess_x = np.clip((np.minimum(xn - 0.15, 0.85 - xn)) / 0.04, 0.0, 1.0)
    recess_y = np.where(
        in_top,
        np.clip(np.minimum(yn - 0.08, 0.47 - yn) / 0.03, 0.0, 1.0),
        np.clip(np.minimum(yn - 0.54, 0.92 - yn) / 0.03, 0.0, 1.0),
    )
    louver_val = slat_shade * (0.58 + 0.42 * recess_x * recess_y) + ghi * 0.14
    shade = np.where(in_louvers, louver_val, shade)

    macro = fbm_periodic(rng, ACTIVE, [(28.0, 1.0)])
    shade *= 1.0 + 0.03 * macro
    return np.clip(np.stack([shade * 1.01, shade * 1.00, shade * 0.98], axis=-1), 0.05, 0.98)


def make_window_interior(rng: np.random.Generator) -> np.ndarray:
    """Photographic soft Swiss room interior & sheer parted curtains behind glass."""
    yy, xx = np.mgrid[0:ACTIVE, 0:ACTIVE].astype(np.float32)
    yn = yy / ACTIVE
    xn = xx / ACTIVE

    depth = 0.09 + 0.065 * np.exp(-(((xn - 0.5) / 0.34) ** 2)) * np.exp(-(((yn - 0.48) / 0.38) ** 2))
    room_tex = fbm_periodic(rng, ACTIVE, [(38.0, 0.7), (14.0, 0.3)])
    room = np.stack([
        depth * (1.06 + 0.16 * room_tex),
        depth * (1.02 + 0.14 * room_tex),
        depth * (0.98 + 0.12 * room_tex),
    ], axis=-1)

    edge_curve = 0.25 + 0.10 * np.sin(yn * np.pi * 0.95) - 0.07 * (1.0 - yn)
    left_curtain = np.clip((edge_curve - xn) / 0.09, 0.0, 1.0)
    right_curtain = np.clip((edge_curve - (1.0 - xn)) / 0.09, 0.0, 1.0)
    curtain_mask = np.maximum(left_curtain, right_curtain)
    folds = 0.76 + 0.24 * np.sin(xn * 68.0 + 0.7 * np.sin(yn * 6.0))
    top_valance = 1.0 - 0.54 * np.exp(-((yn / 0.10) ** 2))
    curtain_col = np.array([0.78, 0.76, 0.72], dtype=np.float32)[None, None, :] * folds[:, :, None] * top_valance[:, :, None]
    alpha = curtain_mask * 0.54 * (0.85 + 0.15 * folds)
    out = room * (1.0 - alpha[:, :, None]) + curtain_col * alpha[:, :, None]

    vig = np.clip(np.minimum(np.minimum(xn, 1.0 - xn), np.minimum(yn, 1.0 - yn)) / 0.09, 0.0, 1.0)
    out *= (0.48 + 0.52 * vig)[:, :, None]
    return np.clip(out, 0.015, 0.92)


def build_atlas() -> Path:
    rng = np.random.default_rng(2026)
    timber = load_tex("timber")
    planks_h = load_tex("planks")
    concrete = load_tex("concrete")
    paving = load_tex("paving")
    limestone = load_gray("limestone")

    planks_v = np.rot90(planks_h, 1)

    tiles = [
        # Row 0: Wall timbers & plaster
        (0, 0, make_horizontal_timber(timber, rng, (0.58, 0.45, 0.32), 1.08, 11, desat=0.32), True, True),
        (1, 0, make_horizontal_timber(planks_h, rng, (0.35, 0.25, 0.19), 1.15, 10, desat=0.28), True, True),
        (2, 0, make_vertical_barn_timber(planks_v, rng), True, True),
        (3, 0, make_plaster(concrete, rng, ashlar=False), True, True),
        # Row 1: Stone plinth & primary pitched roofs
        (0, 1, make_stone_masonry(paving, limestone, rng), True, True),
        (1, 1, make_clay_roof_tiles(concrete, limestone, rng), True, True),
        (2, 1, make_slate_shingles(limestone, concrete, rng), True, True),
        (3, 1, make_standing_seam_metal(concrete, rng), True, True),
        # Row 2: Wood shingles, flat gravel, eave soffit rafters, hotel ashlar plaster
        (0, 2, make_wood_shingles(timber, rng), True, True),
        (1, 2, make_flat_gravel(limestone, concrete, rng), True, True),
        (2, 2, make_eave_soffit(planks_h, planks_v, rng), True, True),
        (3, 2, make_plaster(concrete, rng, ashlar=True), True, True),
        # Row 3: Chalet balconies, louvered shutter, soft window interior/curtains
        (0, 3, make_balcony(planks_h, planks_v, rng, flowers=False), True, False),
        (1, 3, make_balcony(planks_h, planks_v, rng, flowers=True), True, False),
        (2, 3, make_louvered_shutter(timber, rng), False, False),
        (3, 3, make_window_interior(rng), False, False),
    ]

    atlas = np.zeros((CELL * 4, CELL * 4, 3), dtype=np.uint8)
    for col, row, tile, wx, wy in tiles:
        atlas[row * CELL:(row + 1) * CELL, col * CELL:(col + 1) * CELL] = pad_cell(tile, wx, wy)

    out_path = WENGEN / "chalets.webp"
    Image.fromarray(atlas, mode="RGB").save(out_path, quality=88, method=5)
    size_kb = out_path.stat().st_size / 1024.0
    print(f"Wrote {out_path} ({atlas.shape[1]}x{atlas.shape[0]}, {size_kb:.1f} KiB)")
    return out_path


if __name__ == "__main__":
    build_atlas()
