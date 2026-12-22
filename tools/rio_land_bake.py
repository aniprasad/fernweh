"""Build the redistributable Rio de Janeiro (Morro da Urca -> Pao de Acucar) land assets.

Not needed at runtime in the browser. Run from the repository root:
    python -m tools.rio_land_bake

Requires Python 3.10+, numpy, scipy, Pillow (libtiff + WebP), requests.

Open-licensed data sources (all free, public, no API key / account required):
  1. Copernicus DEM GLO-30 (AWS Open Data S3, tiles S23_00_W044_00, S24_00_W044_00, S23_00_W043_00)
     Licence: Copernicus WorldDEM-30 Full, Free & Open Licence
  2. Copernicus Sentinel-2 L2A 10m (AWS Earth Search COG, scene S2C_23KPQ_20260112_1_L2A)
     Licence: Copernicus Sentinel Data Legal Notice (EU Reg. 1159/2013)
  3. ESA WorldCover 10m 2021 v200 (AWS Open Data S3, tile S24W045)
     Licence: CC BY 4.0
  4. Data.Rio / IPP Prefeitura da Cidade do Rio de Janeiro:
     - Limite do Municipio do Rio de Janeiro (Cartografia/Limites_administrativos/FeatureServer/0)
     - Uso do Solo 2019 (Cartografia/Uso_do_Solo/FeatureServer/10)
     Licence: CC BY 4.0 (verified via https://www.data.rio/data.json)
"""
from __future__ import annotations

import json
import math
import struct
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import requests
from PIL import Image, ImageDraw, ImageFilter
from scipy import interpolate, ndimage, spatial

from .rio_city import streets

# The WorldCover tile is 36,000 pixels square.
Image.MAX_IMAGE_PIXELS = 36000**2

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache" / "rio"
OUT = ROOT / "public" / "rio" / "land"

# Fixed coordinate contract:
#   x = (lon + 43.16) * 102550 (east)
#   z = -(lat + 22.95) * 110745 (south)
ORIGIN_LON = -43.16
ORIGIN_LAT = -22.95
SCALE_X = 102550.0
SCALE_Z = 110745.0

# Fixed late-afternoon sun direction
SUN = np.array([-0.86, 0.50, -0.26], dtype=np.float64)
SUN /= np.linalg.norm(SUN)

# Estimated boarding floors under the two terminal roofs in IPP Edificacoes 2013.
URCA_ANCHOR = (-356.0, 216.0, 119.0)
SUGAR_ANCHOR = (353.0, 393.0, -52.0)
CABLE_MIDSPAN_SAG = 27.0
RUN = math.hypot(SUGAR_ANCHOR[0] - URCA_ANCHOR[0], SUGAR_ANCHOR[2] - URCA_ANCHOR[2])
AXIS_X = (SUGAR_ANCHOR[0] - URCA_ANCHOR[0]) / RUN
AXIS_Z = (SUGAR_ANCHOR[2] - URCA_ANCHOR[2]) / RUN

S2_TCI_URL = (
    "https://sentinel-cogs.s3.us-west-2.amazonaws.com/"
    "sentinel-s2-l2a-cogs/23/K/PQ/2026/1/S2C_23KPQ_20260112_1_L2A/TCI.tif"
)

HEADERS = {"User-Agent": "Fernweh/0.3 (Rio scenery preparation)"}


def lonlat_to_xz(lon: np.ndarray | float, lat: np.ndarray | float):
    return (lon - ORIGIN_LON) * SCALE_X, -(lat - ORIGIN_LAT) * SCALE_Z


def xz_to_lonlat(x: np.ndarray | float, z: np.ndarray | float):
    return x / SCALE_X + ORIGIN_LON, -z / SCALE_Z + ORIGIN_LAT


def wgs84_to_utm23s(lon: np.ndarray, lat: np.ndarray):
    a = 6378137.0
    f = 1.0 / 298.257223563
    e2 = f * (2.0 - f)
    ep2 = e2 / (1.0 - e2)
    k0 = 0.9996
    phi = np.deg2rad(lat)
    lam = np.deg2rad(lon)
    lam0 = np.deg2rad(-45.0)
    sinp = np.sin(phi)
    cosp = np.cos(phi)
    tanp = np.tan(phi)
    N = a / np.sqrt(1.0 - e2 * sinp * sinp)
    T = tanp * tanp
    C = ep2 * cosp * cosp
    A = cosp * (lam - lam0)
    M = a * (
        (1.0 - e2 / 4.0 - 3.0 * e2**2 / 64.0 - 5.0 * e2**3 / 256.0) * phi
        - (3.0 * e2 / 8.0 + 3.0 * e2**2 / 32.0 + 45.0 * e2**3 / 1024.0) * np.sin(2.0 * phi)
        + (15.0 * e2**2 / 256.0 + 45.0 * e2**3 / 1024.0) * np.sin(4.0 * phi)
        - (35.0 * e2**3 / 3072.0) * np.sin(6.0 * phi)
    )
    E = 500000.0 + k0 * N * (
        A
        + (1.0 - T + C) * A**3 / 6.0
        + (5.0 - 18.0 * T + T**2 + 72.0 * C - 58.0 * ep2) * A**5 / 120.0
    )
    Nr = 10000000.0 + k0 * (
        M
        + N * tanp * (
            A**2 / 2.0
            + (5.0 - T + 9.0 * C + 4.0 * C**2) * A**4 / 24.0
            + (61.0 - 58.0 * T + T**2 + 600.0 * C - 330.0 * ep2) * A**6 / 720.0
        )
    )
    return E, Nr


def download(name: str, url: str) -> Path:
    path = CACHE / name
    if not path.exists():
        print(f"Downloading {name} ...")
        r = requests.get(url, headers=HEADERS, timeout=180)
        r.raise_for_status()
        path.write_bytes(r.content)
    return path


def fetch_datario():
    lim_p = CACHE / "datario_limite_municipio.json"
    if not lim_p.exists():
        print("Fetching Data.Rio Limite do Municipio (CC BY 4.0) ...")
        r = requests.get(
            "https://pgeo3.rio.rj.gov.br/arcgis/rest/services/Cartografia/"
            "Limites_administrativos/FeatureServer/0/query",
            params={"where": "1=1", "outFields": "objectid", "outSR": 4326, "f": "json"},
            headers=HEADERS,
            timeout=90,
        )
        r.raise_for_status()
        if not r.json().get("features"):
            raise ValueError("Missing Data.Rio municipal boundary")
        lim_p.write_bytes(r.content)

    uso_p = CACHE / "datario_uso2019.json"
    if not uso_p.exists():
        print("Fetching Data.Rio Uso do Solo 2019 (CC BY 4.0) ...")
        url = (
            "https://pgeo3.rio.rj.gov.br/arcgis/rest/services/Cartografia/"
            "Uso_do_Solo/FeatureServer/10/query"
        )
        all_feats = []
        offset = 0
        while True:
            r = requests.get(
                url,
                params={
                    "geometry": "-43.245,-23.005,-43.140,-22.895",
                    "geometryType": "esriGeometryEnvelope",
                    "inSR": 4326,
                    "spatialRel": "esriSpatialRelIntersects",
                    "outFields": "objectid,usoagregad,grupo",
                    "outSR": 4326,
                    "resultOffset": offset,
                    "resultRecordCount": 1000,
                    "f": "json",
                },
                headers=HEADERS,
                timeout=90,
            )
            r.raise_for_status()
            r = r.json()
            if "error" in r or not r.get("features"):
                raise ValueError(f"Missing land-use features: {r.get('error', offset)}")
            feats = r["features"]
            all_feats.extend(feats)
            if not r.get("exceededTransferLimit") or not feats:
                break
            offset += len(feats)
        uso_p.write_text(json.dumps(all_feats), encoding="utf-8")

    return (
        json.loads(lim_p.read_text(encoding="utf-8")),
        json.loads(uso_p.read_text(encoding="utf-8")),
    )


def fetch_sentinel2_tci():
    """Fetch only the ~46x46 km Rio tiles from the Sentinel-2 L2A COG via Range requests."""
    E0, N0 = wgs84_to_utm23s(np.array([ORIGIN_LON]), np.array([ORIGIN_LAT]))
    e_orig, n_orig = float(E0[0]), float(N0[0])
    e_min, e_max = e_orig - 23000.0, e_orig + 23000.0
    n_min, n_max = n_orig - 23000.0, n_orig + 23000.0

    hdr_path = CACHE / "s2_tci_hdr.bin"
    if not hdr_path.exists():
        r = requests.get(S2_TCI_URL, headers={**HEADERS, "Range": "bytes=0-65535"}, timeout=30)
        r.raise_for_status()
        hdr_path.write_bytes(r.content)
    buf = hdr_path.read_bytes()
    endian = "<" if buf[:2] == b"II" else ">"
    _, ifd_off = struct.unpack_from(endian + "HI", buf, 2)
    (n_tags,) = struct.unpack_from(endian + "H", buf, ifd_off)
    tags = {}
    for i in range(n_tags):
        t, typ, cnt, val = struct.unpack_from(endian + "HHII", buf, ifd_off + 2 + i * 12)
        tags[t] = (typ, cnt, val)
    W, H = tags[256][2], tags[257][2]
    tw, th = tags[322][2], tags[323][2]
    spp = tags[277][2]
    pred = tags.get(317, (0, 0, 1))[2]
    sx, sy, _ = struct.unpack_from(endian + "3d", buf, tags[33550][2])
    _, _, _, ox, oy, _ = struct.unpack_from(endian + "6d", buf, tags[33922][2])
    ntx = math.ceil(W / tw)
    cnt = tags[324][1]
    offs = struct.unpack_from(endian + f"{cnt}I", buf, tags[324][2])
    cnts = struct.unpack_from(endian + f"{cnt}I", buf, tags[325][2])

    c0 = max(0, int((e_min - ox) / sx))
    c1 = min(W, int(math.ceil((e_max - ox) / sx)))
    r0 = max(0, int((oy - n_max) / sy))
    r1 = min(H, int(math.ceil((oy - n_min) / sy)))
    tx0, tx1 = c0 // tw, (c1 - 1) // tw
    ty0, ty1 = r0 // th, (r1 - 1) // th

    def fetch_tile(cell):
        ty, tx = cell
        idx = ty * ntx + tx
        tp = CACHE / f"s2_tci_t{ty}_{tx}.bin"
        if not tp.exists():
            o, l = offs[idx], cnts[idx]
            rr = requests.get(S2_TCI_URL, headers={**HEADERS, "Range": f"bytes={o}-{o+l-1}"}, timeout=60)
            rr.raise_for_status()
            tp.write_bytes(rr.content)
        raw = zlib.decompress(tp.read_bytes())
        tile = np.frombuffer(raw, dtype=np.uint8).reshape((th, tw, spp)).copy()
        if pred == 2:
            tile = np.cumsum(tile, axis=1, dtype=np.uint32).astype(np.uint8)
        return ty, tx, tile

    cells = [(ty, tx) for ty in range(ty0, ty1 + 1) for tx in range(tx0, tx1 + 1)]
    out = np.zeros(((ty1 - ty0 + 1) * th, (tx1 - tx0 + 1) * tw, spp), dtype=np.uint8)
    with ThreadPoolExecutor(max_workers=6) as pool:
        for ty, tx, tile in pool.map(fetch_tile, cells):
            out[(ty - ty0) * th : (ty - ty0 + 1) * th, (tx - tx0) * tw : (tx - tx0 + 1) * tw, :] = tile

    crop = out[r0 - ty0 * th : r1 - ty0 * th, c0 - tx0 * tw : c1 - tx0 * tw]
    return crop, ox + c0 * sx, oy - r0 * sy, sx, sy


def load_dem_tiles():
    """Load Copernicus GLO-30 DEM tiles covering lat [-23.3, -22.7], lon [-43.5, -42.8]."""
    tiles = {}
    for key in ["S23_00_W044_00", "S24_00_W044_00", "S23_00_W043_00"]:
        p = download(
            f"Copernicus_DSM_COG_10_{key}_DEM.tif",
            f"https://copernicus-dem-30m.s3.amazonaws.com/"
            f"Copernicus_DSM_COG_10_{key}_DEM/Copernicus_DSM_COG_10_{key}_DEM.tif",
        )
        im = Image.open(p)
        sx, sy = im.tag_v2[33550][0], im.tag_v2[33550][1]
        lon0, lat0 = im.tag_v2[33922][3], im.tag_v2[33922][4]
        arr = np.array(im, dtype=np.float32)
        tiles[key] = (arr, lon0, lat0, sx, sy)
    return tiles


def sample_glo30(tiles, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    lon, lat = xz_to_lonlat(x, z)
    out = np.zeros_like(x, dtype=np.float32)
    for key, (arr, lon0, lat0, sx, sy) in tiles.items():
        # Copernicus GLO-30 is RasterPixelIsPoint: pixel (0,0) center is (lon0, lat0)
        c = (lon - lon0) / sx
        r = (lat0 - lat) / sy
        h, w = arr.shape
        valid = (c >= 0) & (c <= w - 1.001) & (r >= 0) & (r <= h - 1.001)
        if not np.any(valid):
            continue
        # Bicubic interpolation eliminates 30m pixel grid stairstepping in slope & hillshade
        out[valid] = ndimage.map_coordinates(arr, [r[valid], c[valid]], order=3, mode="nearest")
    return np.maximum(0.0, out)


def load_worldcover():
    p = download(
        "ESA_WorldCover_10m_2021_v200_S24W045_Map.tif",
        "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
        "ESA_WorldCover_10m_2021_v200_S24W045_Map.tif",
    )
    im = Image.open(p)
    sx, sy = im.tag_v2[33550][0], im.tag_v2[33550][1]
    lon0, lat0 = im.tag_v2[33922][3], im.tag_v2[33922][4]
    # Crop to Rio + Niteroi 50x50 km region
    lon_min, lon_max = -43.42, -42.90
    lat_min, lat_max = -23.18, -22.70
    c0 = int((lon_min - lon0) / sx) - 2
    c1 = int((lon_max - lon0) / sx) + 3
    r0 = int((lat0 - lat_max) / sy) - 2
    r1 = int((lat0 - lat_min) / sy) + 3
    crop = np.array(im.crop((c0, r0, c1, r1)), dtype=np.uint8)
    return crop, lon0 + c0 * sx, lat0 - r0 * sy, sx, sy


def sample_worldcover(wc_tuple, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    crop, lon0, lat0, sx, sy = wc_tuple
    lon, lat = xz_to_lonlat(x, z)
    c = np.clip(np.floor((lon - lon0) / sx).astype(np.int32), 0, crop.shape[1] - 1)
    r = np.clip(np.floor((lat0 - lat) / sy).astype(np.int32), 0, crop.shape[0] - 1)
    return crop[r, c]


def sample_s2_rgb(s2_tuple, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    crop, e0, n0, sx, sy = s2_tuple
    lon, lat = xz_to_lonlat(x, z)
    E, N = wgs84_to_utm23s(lon, lat)
    c = (E - e0) / sx - 0.5
    r = (n0 - N) / sy - 0.5
    out = np.empty((*x.shape, 3), dtype=np.float32)
    for ch in range(3):
        out[..., ch] = ndimage.map_coordinates(crop[..., ch], [r, c], order=1, mode="nearest")
    return out / 255.0


def ring_signed_area(ring) -> float:
    arr = np.asarray(ring, dtype=np.float64)
    return float(0.5 * np.sum(arr[:-1, 0] * arr[1:, 1] - arr[1:, 0] * arr[:-1, 1]))


def rasterize_datario(lim_json, uso_json, x0: float, z0: float, step: float, nx: int, nz: int):
    """Rasterize Data.Rio CC BY 4.0 coastline and land-use classes onto a local metric grid."""
    x1 = x0 + nx * step
    z1 = z0 + nz * step

    def ring_pts(ring):
        arr = np.asarray(ring, dtype=np.float64)
        px = (arr[:, 0] - ORIGIN_LON) * (SCALE_X / step) - x0 / step
        pz = -(arr[:, 1] - ORIGIN_LAT) * (SCALE_Z / step) - z0 / step
        if px.max() < -10 or px.min() > nx + 10 or pz.max() < -10 or pz.min() > nz + 10:
            return None
        return list(zip(px.tolist(), pz.tolist()))

    # 1. Municipal land mask
    land_img = Image.new("L", (nx, nz), 0)
    draw_l = ImageDraw.Draw(land_img)
    for feat in lim_json.get("features", []):
        # Sort outer rings first, then holes
        rings = feat["geometry"]["rings"]
        outers, holes = [], []
        for rg in rings:
            pts = ring_pts(rg)
            if pts is None:
                continue
            if ring_signed_area(rg) < 0:
                outers.append(pts)
            else:
                holes.append(pts)
        for pts in outers:
            draw_l.polygon(pts, fill=255)
        for pts in holes:
            draw_l.polygon(pts, fill=0)

    # 2. Uso do Solo 2019 masks: rock_sand, forest, grass, water, urban_leisure
    masks = {k: Image.new("L", (nx, nz), 0) for k in ("rock_sand", "forest", "grass", "water", "leisure", "urban")}
    draws = {k: ImageDraw.Draw(im) for k, im in masks.items()}

    for feat in uso_json:
        cls = (feat["attributes"].get("usoagregad") or "").lower()
        if "aflor" in cls:
            key = "rock_sand"
        elif "arb" in cls:
            key = "forest"
        elif "gram" in cls:
            key = "grass"
        elif "hídri" in cls or "hidri" in cls:
            key = "water"
        elif "lazer" in cls:
            key = "leisure"
        else:
            key = "urban"
        rings = feat["geometry"]["rings"]
        outers, holes = [], []
        for rg in rings:
            pts = ring_pts(rg)
            if pts is None:
                continue
            if ring_signed_area(rg) < 0:
                outers.append(pts)
            else:
                holes.append(pts)
        d = draws[key]
        for pts in outers:
            d.polygon(pts, fill=255)
        for pts in holes:
            d.polygon(pts, fill=0)

    rio_land = np.asarray(land_img) > 127
    uso_water = np.asarray(masks["water"]) > 127
    rio_land &= ~uso_water
    return {
        "rio_land": rio_land,
        "rock_sand": np.asarray(masks["rock_sand"]) > 127,
        "forest": np.asarray(masks["forest"]) > 127,
        "grass": np.asarray(masks["grass"]) > 127,
        "water": uso_water,
        "leisure": np.asarray(masks["leisure"]) > 127,
        "urban": np.asarray(masks["urban"]) > 127,
    }


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def apply_peak_and_urban_corrections(
    H: np.ndarray,
    X: np.ndarray,
    Z: np.ndarray,
    land: np.ndarray,
    wc: np.ndarray,
    step: float,
) -> np.ndarray:
    """Correct Copernicus GLO-30 DSM artifacts:
      1. De-clutter urban high-rise DSM lumps on flat coastal neighborhoods (Copacabana,
         Botafogo, Flamengo, Urca flat, Centro, Ipanema, Niteroi Icarai) so 3D buildings sit
         on true flat ground (~2-6m) instead of 30m radar blobs.
      2. Restore SAR-truncated granite monoliths (Pao de Acucar 396m, Corcovado 710m,
         Dois Irmaos 533m/497m, Pedra da Gavea 844m, Pedra Bonita 696m, Niteroi ridges).
      3. Sculpt crisp Morro da Urca & Pao de Acucar station pads and guarantee cable clearance.
      4. Enforce strict coastline sign: >0 on land, <=0 offshore.
    """
    h = H.astype(np.float32).copy()

    # 1. Strip DSM high-rise & park-tree lumps on flat coastal plains (preserving hillside neighborhoods)
    built_or_park = ((wc == 50) | (wc == 30) | (wc == 10)) & land
    if np.any(built_or_park):
        rad = max(2, int(round(130.0 / step)))
        land_for_pct = np.where(land, h, 999.0)
        low_ground = ndimage.percentile_filter(land_for_pct, 10, size=2 * rad + 1)
        low_ground = np.where(low_ground > 500.0, 3.0, low_ground)
        low_ground = ndimage.gaussian_filter(low_ground, max(1.0, 36.0 / step))
        # Strongly flatten built-up coastal plains (Copacabana, Botafogo, Flamengo, Centro, Ipanema, Icarai)
        # AND flat coastal landfill parks (Aterro do Flamengo, Santos Dumont) where low_ground < 12m
        flat_built = (wc == 50) & land & (low_ground < 16.0) & (h < 65.0)
        flat_park = (wc != 50) & land & (low_ground < 7.5) & (h < 36.0) & (X < -1050.0) & (Z < -1200.0)
        flat_plain = flat_built | flat_park
        plain_w = ndimage.gaussian_filter(flat_plain.astype(np.float32), max(1.0, 26.0 / step))
        plain_w *= smoothstep(18.0, 7.0, low_ground)
        target_flat = np.clip(low_ground, 2.2, 14.0)
        h = h + plain_w * np.minimum(0.0, target_flat - h)

    # Mildly smooth residual 30m DEM quantization noise on natural slopes (keep sharp ridges intact)
    if step <= 8.0:
        h_s = ndimage.gaussian_filter(h, 9.0 / step)
        h = np.where(land, h_s, h)

    # The radar surface smooths rock spires. Lift local ridges rather than
    # displacing them toward the nominal summit coordinates.
    # Each entry: (x_center, z_center, target_h, rx, rz, angle_deg, reposition_peak)
    # reposition_peak=True only for Corcovado where SAR layover shifted the sharp needle ~135m west.
    peaks = [
        # Corcovado (710m at true Christ the Redeemer site -22.95192, -43.21049 -> x=-5179, z=210)
        (-5179.0, 210.0, 710.0, 320.0, 260.0, -18.0, True),
        # Morro Dona Marta (362m, proportional lift at GLO-30 peak)
        (-3860.0, -400.0, 362.0, 340.0, 280.0, 15.0, False),
        # Morro de Sao Joao (241m)
        (-2160.0, 1140.0, 241.0, 340.0, 260.0, -20.0, False),
        # Morro da Babilonia (238m — already 237m in GLO-30, tiny clean crest)
        (-990.0, 835.0, 240.0, 280.0, 220.0, 12.0, False),
        # Morro Cara de Cao (98m)
        (710.0, -1030.0, 100.0, 240.0, 170.0, -35.0, False),
        # Dois Irmaos twin granite peaks (533m west, 497m east)
        (-8140.0, 4480.0, 533.0, 460.0, 360.0, 15.0, False),
        (-7620.0, 4560.0, 495.0, 360.0, 290.0, 15.0, False),
        # Pedra da Gavea (844m)
        (-12765.0, 5370.0, 844.0, 620.0, 480.0, -12.0, False),
        # Pedra Bonita (696m)
        (-12460.0, 4140.0, 696.0, 500.0, 400.0, 10.0, False),
        # Pico da Tijuca (1021m)
        (-13000.0, -670.0, 1021.0, 600.0, 480.0, 0.0, False),
        # Niteroi silhouettes across Guanabara Bay (anchored to true GLO-30 hill crests!):
        # Morro do Pico / Fortaleza de Santa Cruz (230m)
        (3646.0, -1446.0, 232.0, 540.0, 420.0, -25.0, False),
        # Morro da Viracao / Parque da Cidade Niteroi (272m)
        (7235.0, -2584.0, 274.0, 720.0, 520.0, 20.0, False),
        # Morro do Cavalao Niteroi (210m)
        (6210.0, -4276.0, 210.0, 540.0, 420.0, 15.0, False),
        # Pedra do Elefante / Itacoatiara (412m)
        (13930.0, 2092.0, 412.0, 760.0, 540.0, 10.0, False),
    ]
    for cx, cz, th, rx, rz, ang, repos in peaks:
        if cx + 2.5 * rx < X.min() or cx - 2.5 * rx > X.max():
            continue
        if cz + 2.5 * rz < Z.min() or cz - 2.5 * rz > Z.max():
            continue
        ca, sa = math.cos(math.radians(ang)), math.sin(math.radians(ang))
        dx, dz = X - cx, Z - cz
        u = (dx * ca + dz * sa) / rx
        v = (-dx * sa + dz * ca) / rz
        r2 = u * u + v * v
        mask = (r2 < 4.0) & land
        if not np.any(mask):
            continue
        bell = np.exp(-r2[mask] * 1.15) * smoothstep(4.0, 1.2, r2[mask])
        if repos:
            # Corcovado's radar crest is offset from the monument.
            target_spike = th * np.exp(-np.power(r2[mask], 0.85) * 0.95)
            h[mask] = np.maximum(h[mask], h[mask] * (1.0 - bell) + target_spike * bell)
            # Smooth boost to exact 710m at crest center
            core = np.exp(-r2[mask] * 4.5)
            cur_c = float(np.max(h[mask]))
            if cur_c < th:
                h[mask] += (th - cur_c) * core
        else:
            core_mask = (r2 < 0.85) & land
            if not np.any(core_mask):
                continue
            masked_h = np.where(core_mask, h, -1e9)
            pk_idx = int(np.argmax(masked_h))
            pr, pc = np.unravel_index(pk_idx, h.shape)
            cur_peak = float(h[pr, pc])
            if cur_peak > 20.0 and th > cur_peak + 1.0:
                dxp, dzp = X - X[pr, pc], Z - Z[pr, pc]
                up = (dxp * ca + dzp * sa) / rx
                vp = (-dxp * sa + dzp * ca) / rz
                r2p = up * up + vp * vp
                mp = (r2p < 4.0) & land
                bell_p = np.exp(-r2p[mp] * 1.15) * smoothstep(4.0, 1.2, r2p[mp])
                gain = (th / cur_peak) - 1.0
                h[mp] *= 1.0 + gain * bell_p

    # Broaden the radar-smoothed summit to follow the two terminal terraces.
    if X.min() < 900.0 and X.max() > -800.0 and Z.min() < 500.0 and Z.max() > -400.0:
        dx_s = X - 417.0
        dz_s = Z + 48.0
        ca, sa = math.cos(math.radians(8.0)), math.sin(math.radians(8.0))
        us = dx_s * ca + dz_s * sa
        vs = -dx_s * sa + dz_s * ca
        along = np.minimum(0., us+49.) / 103. + np.maximum(0., us) / 270.
        cross = (vs + 5. * np.sin(us*.026)) / np.where(vs < 0., 152., 176.)
        rho_s = np.hypot(along, cross)
        # Shallow ribs break up the crown and the steep western face.
        rho_s += smoothstep(.27, .62, rho_s) * (
            .024*np.sin(vs*.06 + us*.019) + .018*np.cos(vs*.139 - us*.026)
            + .011*np.sin(vs*.28 + us*.063))
        dome_core = 396.5 * np.exp(-np.minimum(rho_s, 3.)**2.46 * .75)

        # Organic multi-frequency granite ribs & water-carved flutes on steep flanks
        ang_s = np.arctan2(vs, us)
        ribs = (
            4.5 * np.sin(ang_s * 6.0 + 0.5)
            + 2.6 * np.sin(ang_s * 11.0 - 1.3)
            + 1.4 * np.cos(ang_s * 17.0 + us * 0.02)
        ) * smoothstep(0.28, 0.68, rho_s) * smoothstep(1.36, 0.78, rho_s)
        dome_profile = dome_core + ribs + (np.sin(us*.085 + vs*.021)*1.7 + np.cos(.11*vs)) * smoothstep(.22, .75, rho_s)

        sugar_w = smoothstep(1.45, 0.55, rho_s) * smoothstep(185.0, 295.0, X) * land
        sugar_w = np.maximum(sugar_w, smoothstep(0.88, 0.30, rho_s) * land)
        h = h * (1.0 - sugar_w) + np.maximum(dome_profile, h * 0.80) * sugar_w

        # Seats under the two terminal buildings.
        ux_c, uz_c = AXIS_X, AXIS_Z
        vx_c, vz_c = -AXIS_Z, AXIS_X
        dx_p4 = X - SUGAR_ANCHOR[0]
        dz_p4 = Z - SUGAR_ANCHOR[2]
        al4 = dx_p4 * ux_c + dz_p4 * uz_c
        ac4 = dx_p4 * vx_c + dz_p4 * vz_c
        r4 = np.hypot((al4 - 4.0) / 22.0, ac4 / 17.0)
        pad4 = smoothstep(1.55, 0.55, r4)
        h = h + pad4 * (390.5 - h)

        # Morro da Urca.
        dx_u = X - (-445.0)
        dz_u = Z - 138.0
        ca_u, sa_u = math.cos(math.radians(-16.0)), math.sin(math.radians(-16.0))
        uu = dx_u * ca_u + dz_u * sa_u
        vu = -dx_u * sa_u + dz_u * ca_u
        rho_u = np.sqrt((uu / 168.0) ** 2 + (vu / 108.0) ** 2)
        urca_dome = 220.5 * np.exp(-np.power(np.clip(rho_u, 0.0, 2.5), 2.75) * 0.54)
        urca_w = smoothstep(1.30, 0.62, rho_u) * land
        h = h * (1.0 - urca_w * 0.65) + np.maximum(h, urca_dome) * (urca_w * 0.65)

        dx_p3 = X - URCA_ANCHOR[0]
        dz_p3 = Z - URCA_ANCHOR[2]
        al3 = dx_p3 * ux_c + dz_p3 * uz_c
        ac3 = dx_p3 * vx_c + dz_p3 * vz_c
        r3 = np.hypot((al3 + 6.0) / 23.0, ac3 / 18.0)
        pad3 = smoothstep(1.55, 0.55, r3)
        h = h + pad3 * (213.5 - h)

        # --- Guaranteed Cable Corridor Clearance (approx. 27m midspan sag) ---
        al = (X - URCA_ANCHOR[0]) * ux_c + (Z - URCA_ANCHOR[2]) * uz_c
        ac = (X - URCA_ANCHOR[0]) * vx_c + (Z - URCA_ANCHOR[2]) * vz_c
        t = al / RUN
        y_cable = URCA_ANCHOR[1] + (SUGAR_ANCHOR[1] - URCA_ANCHOR[1]) * t - 4.0 * CABLE_MIDSPAN_SAG * t * (1.0 - t)
        # Cut a shallow entrance below the uphill platform as well as the main
        # clearance. A flat upper pad otherwise buries the last metres of cable.
        from_stop = np.minimum(al, RUN-al)
        corridor = smoothstep(-9., 0., from_stop) * smoothstep(41., 14., np.abs(ac))
        max_allowed = y_cable - 2.5 - 17.5 * smoothstep(0., 52., from_stop)
        excess = np.maximum(0.0, h - max_allowed)
        h = h - corridor * excess

        # Deepen forested saddle slightly between x=-190 and x=+235 so the lush chasm reads cleanly
        col_zone = smoothstep(-250.0, -140.0, X) * smoothstep(265.0, 155.0, X) * smoothstep(210.0, 90.0, np.abs(ac))
        h = np.where(col_zone > 0, h - col_zone * np.maximum(0.0, h - 138.0) * 0.60, h)

    # 4. Crisp Coastline & Sea-Level Enforcement (<= 0 offshore, > 0 on land)
    dist_land = ndimage.distance_transform_edt(land) * step
    dist_water = ndimage.distance_transform_edt(~land) * step

    # Keep gentle sandy beaches & low waterfronts realistically above sea level (+0.4m..+3.5m)
    # without artificial cliffs, while allowing rocky headlands to drop steeply to y=0.
    beach_slope = np.clip(0.45 + 0.055 * dist_land, 0.45, 3.8)
    # Smoothly pull coastline land edge down toward beach_slope only if near shore AND low
    low_shore = smoothstep(45.0, 8.0, dist_land) * smoothstep(28.0, 6.0, h)
    h = np.where(land, np.maximum(0.45, h * (1.0 - low_shore) + np.minimum(h, beach_slope) * low_shore), h)
    # Ensure land is strictly positive (> 0.35m) everywhere
    h = np.where(land, np.maximum(0.35, h), h)
    # Offshore dips smoothly below 0 (-0.5m right off waterline to -4.5m offshore shelf)
    seabed = -np.clip(0.55 + 0.08 * dist_water, 0.55, 4.5)
    h = np.where(land, h, seabed)

    return h.astype(np.float32)


def fuse_land_mask(
    X: np.ndarray,
    Z: np.ndarray,
    wc: np.ndarray,
    dr: dict | None,
    step: float,
) -> np.ndarray:
    """Combine Data.Rio CC BY 4.0 municipal coastline with ESA WorldCover 10m (Niteroi/outer)."""
    wc_land = (wc != 80) & (wc != 0)
    if dr is None:
        return wc_land
    rio_land = dr["rio_land"]
    # Within 220m of Data.Rio's Rio municipal coastline (and inside Rio side), trust Data.Rio's
    # sub-metre surveyed coastline; outside (Niteroi across the 1.6km bay mouth), trust WorldCover 10m.
    rad = max(1, int(round(220.0 / step)))
    rio_zone = ndimage.binary_dilation(rio_land, iterations=rad)
    land = np.where(rio_zone, rio_land, wc_land)
    land &= ~dr["water"]
    return land


def dilate_into_water(arr: np.ndarray, land: np.ndarray) -> np.ndarray:
    """Fill offshore pixels with nearest land pixel values so mipmaps never bleed dark sea."""
    if np.all(land) or not np.any(land):
        return arr
    idx = ndimage.distance_transform_edt(~land, return_distances=False, return_indices=True)
    out = arr.copy()
    out[~land] = arr[idx[0][~land], idx[1][~land]]
    return out


def shade_height(H: np.ndarray, step: float):
    """Sweep WNW to ESE. Store the elevation below which a point is in shade."""
    f = SUN[2] / SUN[0]
    rise_per_col = step * SUN[1] / -SUN[0]
    horizon = H[:, 0].astype(np.float32).copy()
    heights = np.empty_like(H, dtype=np.float32)
    heights[:, 0] = horizon - 10
    for i in range(1, H.shape[1]):
        shifted = heights[:, i]
        shifted[0] = horizon[0]
        shifted[1:] = (1.0 - f) * horizon[1:] + f * horizon[:-1]
        shifted -= rise_per_col
        np.maximum(shifted, H[:, i], out=horizon)
    return heights


def canopy_shade(ground, trees):
    # One metre per texel under the crossing. Low branches and the ground
    # get shade from taller crowns without a second shadow pass in WebGL.
    axis = np.arange(2048, dtype=np.float32) * .25 + .125
    heights = ndimage.map_coordinates(ground, np.meshgrid(axis, axis, indexing="ij"), order=1)
    for x, z, y, h, r, meta in trees:
        x, z = x + 1023.5, z + 1023.5
        if min(x,z,2047-x,2047-z) < r+1:
            continue
        if meta & 7 == 6:
            r *= .6
        rows, cols = np.ogrid[int(z-r):int(z+r)+1, int(x-r):int(x+r)+1]
        d2 = ((cols-x)**2 + (rows-z)**2) / (r*r)
        canopy = np.where(d2 < .94, y + h * (.985 - .34*d2), 0.)
        heights[rows,cols] = np.maximum(heights[rows,cols], canopy)
    cast = ndimage.gaussian_filter(shade_height(heights, 1.), .65)
    Image.fromarray(np.rint(cast * .6).clip(0, 255).astype(np.uint8)).save(OUT / "canopy.png", optimize=True)


def compute_relief(H: np.ndarray, step: float, size: int) -> Image.Image:
    """Bake afternoon sun visibility, diffuse incidence and sky occlusion."""
    dz, dx = np.gradient(H, step)
    inv_len = 1.0 / np.sqrt(1.0 + dx * dx + dz * dz)
    diffuse = (-dx * SUN[0] + SUN[1] - dz * SUN[2]) * inv_len
    gap = H - shade_height(H, step)

    sun_vis = np.clip(0.5 + gap / max(step * 0.85, 4.0), 0.0, 1.0)
    sun_vis = ndimage.gaussian_filter(sun_vis, 0.7)

    # Multi-scale sky ambient occlusion (canyons, saddles, cliff bases)
    sky = np.ones_like(H, dtype=np.float32)
    for r_m in (28.0, 130.0, 520.0):
        rad = max(1, int(round(r_m / step)))
        if rad * 2 + 1 < min(H.shape):
            avg = ndimage.uniform_filter(H, 2 * rad + 1)
            sky -= 0.24 * np.clip((avg - H) / (r_m * 0.48), 0.0, 1.0)
    sky = np.clip(sky, 0.25, 1.0)

    chs = []
    for field in (diffuse * 0.5 + 0.5, sun_vis, sky):
        im = Image.fromarray(np.rint(np.clip(field, 0.0, 1.0) * 255.0).astype(np.uint8))
        if im.size != (size, size):
            im = im.resize((size, size), Image.Resampling.LANCZOS)
        chs.append(im)
    return Image.merge("RGB", chs)


def make_granite_texture(size: int = 512) -> Image.Image:
    """Generate a seamless procedural Rio striated augen-gneiss / granite texture.
      R: fine crystal grain + exfoliation fractures
      G: vertical dark water-runoff striations (listras negras of Sugarloaf & Corcovado)
      B: broad curved gneiss foliation & warm/cool mineral patches
    """
    def tileable_fbm(octaves, sx_base, sy_base, seed_offset=0):
        r = np.random.default_rng(4242 + seed_offset)
        acc = np.zeros((size, size), dtype=np.float32)
        amp = 1.0
        amp_sum = 0.0
        fy = np.fft.fftfreq(size)[:, None]
        fx = np.fft.fftfreq(size)[None, :]
        for k in range(octaves):
            white = r.standard_normal((size, size)).astype(np.float32)
            spec = np.fft.fft2(white)
            sigma_x = (sx_base * (2**k)) / size
            sigma_y = (sy_base * (2**k)) / size
            filt = np.exp(-0.5 * ((fx / max(sigma_x, 1e-4)) ** 2 + (fy / max(sigma_y, 1e-4)) ** 2))
            filt[0, 0] = 0.0
            layer = np.fft.ifft2(spec * filt).real.astype(np.float32)
            layer /= max(float(layer.std()), 1e-5)
            acc += layer * amp
            amp_sum += amp
            amp *= 0.54
        acc /= amp_sum
        return np.clip(0.5 + 0.24 * acc, 0.0, 1.0)

    # R: sharp angular exfoliation seams + granite grain
    grain = tileable_fbm(5, 8, 8, seed_offset=1)
    # Ridged fracture cracks (slightly inclined exfoliation sheets)
    f_raw = tileable_fbm(3, 5, 11, seed_offset=2)
    cracks = np.clip(1.0 - np.abs(f_raw - 0.5) * 8.5, 0.0, 1.0)
    # Mix in the existing CC0 cliff material, retaining high-frequency joint detail.
    rock = np.asarray(Image.open(ROOT / "public" / "wengen" / "limestone.webp")
                      .convert("L").resize((size, size)), dtype=np.float32) / 255
    detail = rock - ndimage.gaussian_filter(rock, size/24, mode="wrap")
    chan_r = np.clip(.50 + grain * .44 - cracks * .18 + detail * 1.50 - .15, 0., 1.)

    # G: iconic vertical dark runoff streaks (high horizontal frequency, long vertical correlation!)
    streaks_broad = tileable_fbm(5, 9, 3.1, seed_offset=11)
    streaks_fine = tileable_fbm(4, 32, 4.6, seed_offset=12)
    # Smoothly warp streaks horizontally with wrap-around bilinear interpolation (zero aliasing!)
    y_idx = np.broadcast_to(np.arange(size, dtype=np.float32)[:, None], (size, size))
    x_idx = np.broadcast_to(np.arange(size, dtype=np.float32)[None, :], (size, size))
    warp = (tileable_fbm(3, 3, 3, seed_offset=13) - 0.5) * size * .046
    xw = (x_idx + warp) % size
    sb = ndimage.map_coordinates(streaks_broad, [y_idx, xw], order=1, mode="wrap")
    sf = ndimage.map_coordinates(streaks_fine, [y_idx, xw], order=1, mode="wrap")
    s_comb = 0.62 * sb + 0.38 * sf
    chan_g = smoothstep(.22, .70, s_comb + .15*(rock-.60))

    # B: broad curved augen-gneiss mineral tone variation
    foliation = tileable_fbm(4, 3.5, 7.0, seed_offset=21)
    chan_b = np.clip(foliation, 0.0, 1.0)

    rgb = np.stack([chan_r, chan_g, chan_b], axis=-1)
    return Image.fromarray(np.rint(rgb * 255.0).astype(np.uint8))


def build_landclass(
    X: np.ndarray,
    Z: np.ndarray,
    H: np.ndarray,
    land: np.ndarray,
    wc: np.ndarray,
    s2: np.ndarray,
    dr: dict | None,
    step: float,
) -> np.ndarray:
    """Compute continuous [R=rock, G=forest, B=beach_sand] masks in 0..1."""
    dz, dx = np.gradient(H, step)
    slope = np.hypot(dx, dz)  # tan(angle)
    dist_water = ndimage.distance_transform_edt(land) * step

    # Sentinel-2 greenness & sand warmth heuristics (works across BOTH Rio and Niteroi!)
    r, g, b = s2[..., 0], s2[..., 1], s2[..., 2]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    green_ex = g - 0.52 * r - 0.48 * b
    s2_veg = smoothstep(0.012, 0.065, green_ex) * smoothstep(0.45, 0.18, lum)
    # Bright warm sand near sea level
    sand_warm = smoothstep(0.32, 0.58, lum) * smoothstep(-0.02, 0.04, r - b) * smoothstep(0.06, 0.01, green_ex)
    s2_beach = sand_warm * smoothstep(140.0, 18.0, dist_water) * smoothstep(8.5, 1.5, H) * land

    # Base ESA WorldCover masks (10=tree, 30=grass, 50=built, 60=bare, 95=mangrove)
    forest = ((wc == 10) | (wc == 95)).astype(np.float32) * 0.85 + s2_veg * 0.35
    rock = (wc == 60).astype(np.float32) * 0.8 * smoothstep(5.0, 14.0, H)
    beach = s2_beach.astype(np.float32)

    # Use IPP land use for the Rio side of the bay.
    if dr is not None:
        in_uso = (X >= -8600.0) & (X <= 2000.0) & (Z >= -6000.0) & (Z <= 6000.0)
        # Bare rock vs sandy beach inside Data.Rio's 'Afloramentos rochosos e depositos sedimentares'
        dr_rs = dr["rock_sand"] & in_uso & land
        dr_beach = dr_rs & (H < 6.5) & (slope < 0.22) & (dist_water < 190.0)
        dr_rock = dr_rs & ~dr_beach
        # Override cleanly inside Uso do Solo coverage
        urban_green = np.maximum(.60 * s2_veg, dr["leisure"] * (.26 + .56*s2_veg))
        green = np.maximum(dr["forest"] * .95 + dr["grass"] * .22, urban_green)
        forest = np.where(in_uso, green, forest)
        rock = np.where(in_uso, np.maximum(rock * 0.35, dr_rock.astype(np.float32)), rock)
        beach = np.where(in_uso, np.maximum(beach * 0.45, dr_beach.astype(np.float32)), beach)
        # Keep Praia Vermelha, Praia da Urca, Praia de Fora, Botafogo, Flamengo, Copacabana crisp
        beach = np.where(dr_beach, 1.0, beach)

    # Steep granite domes everywhere (Sugarloaf, Corcovado, Dois Irmaos, Pedra da Gavea, Niteroi cliffs)
    steep_rock = smoothstep(0.88, 1.48, slope) * smoothstep(18.0, 50.0, H) * land
    # Highlight Corcovado's famous bare granite summit cliff facing east toward Botafogo & Sugarloaf
    corc_d = np.hypot(X - (-5179.0), Z - 210.0)
    corc_rock = smoothstep(320.0, 130.0, corc_d) * smoothstep(470.0, 590.0, H) * land
    rock = np.clip(np.maximum.reduce([rock, steep_rock, corc_rock]), 0.0, 1.0)

    # Keep forested lower col ridge (x in [-200, 255]) lush tropical green unless genuinely sheer rock
    col_veg = smoothstep(-220.0, -120.0, X) * smoothstep(285.0, 235.0, X) * smoothstep(210.0, 110.0, np.abs(Z - 15.0))
    rock *= 1.0 - 0.85 * col_veg * smoothstep(1.45, 0.85, slope)

    # Keep sheer bare granite walls free of forest mask
    forest = np.clip(forest * (1.0 - 0.85 * smoothstep(0.55, 0.95, rock)) * (1.0 - beach), 0.0, 1.0)
    # Slightly soften mask edges for smooth shader blending
    sigma = max(0.5, 4.0 / step)
    rock = ndimage.gaussian_filter(rock, sigma)
    forest = ndimage.gaussian_filter(forest, sigma)
    beach = ndimage.gaussian_filter(beach, max(0.4, 2.5 / step))

    lc = np.stack([rock, forest, beach], axis=-1).astype(np.float32)
    lc = dilate_into_water(lc, land)
    return np.clip(lc, 0.0, 1.0)


def enhance_albedo(
    s2: np.ndarray,
    lc: np.ndarray,
    H: np.ndarray,
    X: np.ndarray,
    Z: np.ndarray,
    land: np.ndarray,
    near: bool,
) -> Image.Image:
    """Clean Sentinel-2 L2A albedo for relighting:
      - Dilate land pixels into water (zero coastal dark-water bleeding!)
      - De-shadow morning shadow trough on Sugarloaf's steep west granite wall
      - Gently refine sandy beaches & Atlantic forest saturation in near view
      - Neutralize white satellite station roofs directly below 3D station footprints
    """
    rgb = s2.astype(np.float32).copy()

    # 1. De-shadow the 10:08 AM morning shadow on Sugarloaf's west cliff (x=215..405, z=-165..+55)
    # Replace dark shadow pixels on that granite wall with warm-neutral Rio gneiss base tone.
    if X.min() < 450.0 and X.max() > 150.0:
        w_cliff = (
            smoothstep(205.0, 260.0, X)
            * smoothstep(420.0, 355.0, X)
            * smoothstep(145.0, 65.0, np.abs(Z + 55.0))
        )
        lum = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
        shadow_mask = w_cliff * smoothstep(0.29, 0.10, lum)
        # Blend toward forest green at lower/outer skirt, warm granite on the upper sheer rock
        rock_base = np.array([0.49, 0.45, 0.40], dtype=np.float32)
        forest_base = np.array([0.13, 0.26, 0.11], dtype=np.float32)
        rock_w = np.clip(lc[..., 0] * 1.4, 0.0, 1.0)[..., None]
        fill_col = forest_base * (1.0 - rock_w) + rock_base * rock_w
        rgb = rgb * (1.0 - shadow_mask[..., None]) + fill_col * shadow_mask[..., None]

    # 2. Gently sharpen & clean tropical forest & golden beaches in near texture
    rock, forest, beach = lc[..., 0], lc[..., 1], lc[..., 2]
    # Warm golden-cream Rio sand (Praia Vermelha, Copacabana, Botafogo, Praia de Fora)
    sand_col = np.array([0.84, 0.76, 0.61], dtype=np.float32)
    b_mix = (0.58 if near else 0.35) * smoothstep(0.25, 0.85, beach)
    rgb = rgb * (1.0 - b_mix[..., None]) + sand_col * b_mix[..., None]

    # Rich deep emerald-olive Mata Atlantica tone on forested hills (prevents washed-out satellite haze)
    forest_boost = smoothstep(0.35, 0.85, forest) * land
    lum = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
    # Subtle contrast & botanical warmth without oversaturating
    veg_target = np.stack([
        np.clip(rgb[..., 0] * 0.88 + 0.02, 0.04, 0.45),
        np.clip(rgb[..., 1] * 1.06 + 0.03, 0.08, 0.52),
        np.clip(rgb[..., 2] * 0.82 + 0.015, 0.03, 0.35),
    ], axis=-1)
    rgb = rgb + (veg_target - rgb) * (0.45 * forest_boost[..., None])

    # 3. Gently tone down white satellite station/plaza roofs beneath 3D station sites & Morro da Urca terrace
    if near:
        for sx, sz, rad_in, rad_out, col in [
            (URCA_ANCHOR[0], URCA_ANCHOR[2], 14.0, 34.0, (0.36, 0.36, 0.32)),
            (-455.0, 150.0, 38.0, 82.0, (0.33, 0.35, 0.29)),   # Morro da Urca plateau plaza & Estacao II roofs
            (SUGAR_ANCHOR[0], SUGAR_ANCHOR[2], 12.0, 26.0, (0.43, 0.41, 0.37)),
        ]:
            d = np.hypot(X - sx, Z - sz)
            lum_l = 0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2]
            pad = smoothstep(rad_out, rad_in, d) * smoothstep(0.32, 0.54, lum_l)
            stone_pad = np.array(col, dtype=np.float32)
            rgb = rgb * (1.0 - 0.88 * pad[..., None]) + stone_pad * (0.88 * pad[..., None])

    # 4. Dilate land RGB cleanly into offshore water pixels (zero dark shoreline bleed!)
    rgb = dilate_into_water(rgb, land)

    # Mild atmospheric dehaze on raw Sentinel-2 (removes faint blue Rayleigh veil from orbital photo)
    rgb = np.clip((rgb - np.array([0.025, 0.030, 0.042], dtype=np.float32)) * 1.08, 0.0, 1.0)
    im = Image.fromarray(np.rint(rgb * 255.0).astype(np.uint8))
    if near:
        im = im.filter(ImageFilter.UnsharpMask(radius=1.1, percent=40, threshold=2))
    return im


def build_adaptive_mesh(
    H_near: np.ndarray, x0_n: float, z0_n: float, step_n: float,
    H_mid: np.ndarray, x0_m: float, z0_m: float, step_m: float,
    H_far: np.ndarray, x0_f: float, z0_f: float, step_f: float,
    land_near: np.ndarray, land_mid: np.ndarray, land_far: np.ndarray,
):
    """Build an adaptive Delaunay TIN terrain mesh over [-22000, +22000] with:
      - 4-6m detail on Sugarloaf, Morro da Urca, station pads, cable col & Praia Vermelha
      - crisp coastal silhouette vertices along Rio & Niteroi beaches/headlands
      - screen-space silhouette refinement on Corcovado, Tijuca, Dois Irmaos, Niteroi ridges
      - sparse offshore seabed vertices at -4.0m
    """
    def eval_h(px: np.ndarray, pz: np.ndarray) -> np.ndarray:
        out = ndimage.map_coordinates(
            H_far, [(pz - z0_f) / step_f, (px - x0_f) / step_f], order=1, mode="nearest"
        )
        in_m = (px >= x0_m + 32) & (px <= x0_m + (H_mid.shape[1] - 1) * step_m - 32) & (
            pz >= z0_m + 32) & (pz <= z0_m + (H_mid.shape[0] - 1) * step_m - 32)
        if np.any(in_m):
            out[in_m] = ndimage.map_coordinates(
                H_mid, [(pz[in_m] - z0_m) / step_m, (px[in_m] - x0_m) / step_m], order=1, mode="nearest"
            )
        in_n = (px >= x0_n + 16) & (px <= x0_n + (H_near.shape[1] - 1) * step_n - 16) & (
            pz >= z0_n + 16) & (pz <= z0_n + (H_near.shape[0] - 1) * step_n - 16)
        if np.any(in_n):
            out[in_n] = ndimage.map_coordinates(
                H_near, [(pz[in_n] - z0_n) / step_n, (px[in_n] - x0_n) / step_n], order=1, mode="nearest"
            )
        return out

    pts_list = []

    # Give the triangulation offshore samples on both sides of each inlet.
    outer_ax = np.linspace(-22000.0, 22000.0, 41)
    OX, OZ = np.meshgrid(outer_ax, outer_ax)
    pts_list.append(np.column_stack((OX.ravel(), OZ.ravel())))
    # Medium water grid across Guanabara Bay & nearshore ocean (step ~220m inside +-9km)
    bay_ax = np.arange(-9000.0, 9001.0, 225.0)
    BX, BZ = np.meshgrid(bay_ax, bay_ax)
    pts_list.append(np.column_stack((BX.ravel(), BZ.ravel())))

    axis = np.rint(360.0 * np.sinh(np.linspace(-np.arcsinh(22000.0 / 360.0), np.arcsinh(22000.0 / 360.0), 89)))
    gx, gz = np.meshgrid(axis, axis)
    gh = eval_h(gx.ravel(), gz.ravel())
    keep_base = gh > -3.5
    pts_list.append(np.column_stack((gx.ravel()[keep_base], gz.ravel()[keep_base])))

    # 2. High-detail core on Sugarloaf, Morro da Urca, station pads & Praia Vermelha
    hx = np.arange(-680, 781, 10, dtype=np.float64)
    hz = np.arange(-280, 421, 10, dtype=np.float64)
    HX, HZ = np.meshgrid(hx, hz)
    hero_h = eval_h(HX.ravel(), HZ.ravel())
    keep_hero = hero_h > -2.6
    pts_list.append(np.column_stack((HX.ravel()[keep_hero], HZ.ravel()[keep_hero])))

    # Extra 5m detail directly around both station pads and Sugarloaf sheer western cliff & dome
    for cx, cz, rx, rz in [
        (URCA_ANCHOR[0], URCA_ANCHOR[2], 65, 50),
        (SUGAR_ANCHOR[0], SUGAR_ANCHOR[2], 80, 65),
        (305.0, -52.0, 65, 75),
        (435.0, -48.0, 85, 65),
    ]:
        px = np.arange(int(cx - rx), int(cx + rx) + 1, 5, dtype=np.float64)
        pz = np.arange(int(cz - rz), int(cz + rz) + 1, 5, dtype=np.float64)
        PX, PZ = np.meshgrid(px, pz)
        pts_list.append(np.column_stack((PX.ravel(), PZ.ravel())))

    # Sample the coastline and two rows of adjacent seabed.
    def coast_points(land_mask, x0, z0, step, stride, min_dist, max_dist):
        land_edge = land_mask ^ ndimage.binary_erosion(land_mask)
        water_moat = (~land_mask) & ndimage.binary_dilation(land_mask, iterations=2)
        both = land_edge | water_moat
        rr, cc = np.where(both)
        if not len(rr):
            return np.empty((0, 2))
        px = x0 + cc * step
        pz = z0 + rr * step
        d = np.hypot(px, pz)
        sel = (d >= min_dist) & (d <= max_dist) & (((rr + cc) % stride) == 0) & ((rr % max(1, stride // 2)) == 0)
        return np.column_stack((px[sel], pz[sel]))

    pts_list.append(coast_points(land_near, x0_n, z0_n, step_n, 3, 0.0, 2020.0))
    pts_list.append(coast_points(land_mid, x0_m, z0_m, step_m, 3, 1950.0, 6250.0))
    pts_list.append(coast_points(land_far, x0_f, z0_f, step_f, 2, 6100.0, 21500.0))

    pts = np.vstack([p for p in pts_list if len(p)])
    pts = np.rint(pts).astype(np.int32)
    pts = np.clip(pts, -22000, 22000)
    pts = np.unique(pts, axis=0)
    print(f"Initial mesh seed vertices: {len(pts):,}")

    # Include the low Praia window and Urca rail: ridges hidden from the
    # upper car form the horizon when looking out of the first one.
    eyes = [
        np.array([-671., 59., 528.]),
        np.array([-422., 222., 193.]),
        np.array([-340.0, 228.0, 114.0]),
        np.array([4.0, 286.0, 27.0]),
        np.array([355.0, 400.0, -61.0]),
    ]

    def refine_grid(pts_in, H_g, land_g, x0_g, z0_g, step_g, budget, min_err, r_min, r_max, nms_size):
        nz_g, nx_g = H_g.shape
        xs_g = x0_g + np.arange(nx_g) * step_g
        zs_g = z0_g + np.arange(nz_g) * step_g
        XG, ZG = np.meshgrid(xs_g, zs_g)
        rad = np.hypot(XG, ZG)
        cand_mask = (rad >= r_min) & (rad <= r_max) & ndimage.binary_dilation(land_g, iterations=1)
        dist = np.minimum.reduce([
            np.sqrt((XG - e[0]) ** 2 + (ZG - e[2]) ** 2 + (H_g - e[1]) ** 2) for e in eyes
        ])
        dist = np.maximum(dist, 60.0)

        pts_cur = pts_in.astype(np.float64)
        for it in range(5):
            if len(pts_cur) >= budget:
                break
            hz_cur = eval_h(pts_cur[:, 0], pts_cur[:, 1])
            surf = interpolate.LinearNDInterpolator(pts_cur, hz_cur, fill_value=-4.0)
            approx = surf(XG[cand_mask], ZG[cand_mask])
            err = np.zeros_like(H_g, dtype=np.float32)
            err[cand_mask] = np.abs(H_g[cand_mask] - approx) * 900.0 / dist[cand_mask]
            peaks = np.flatnonzero((err > min_err) & (err == ndimage.maximum_filter(err, nms_size)))
            if not len(peaks):
                break
            avail = budget - len(pts_cur)
            take = min(avail, 6500)
            if len(peaks) > take:
                peaks = peaks[np.argsort(err.flat[peaks])[-take:]]
            extra = np.rint(np.column_stack((XG.flat[peaks], ZG.flat[peaks]))).astype(np.int32)
            pts_cur = np.unique(np.vstack((pts_cur.astype(np.int32), extra)), axis=0).astype(np.float64)
            print(f"  refine iter {it+1} (step={step_g}m): +{len(extra):,} -> total {len(pts_cur):,}")
        return pts_cur.astype(np.int32)

    pts = refine_grid(pts, H_near, land_near, x0_n, z0_n, step_n, 48000, 0.72, 0.0, 2020.0, 3)
    pts = refine_grid(pts, H_mid, land_mid, x0_m, z0_m, step_m, 63000, 0.68, 1200.0, 6300.0, 3)
    pts = refine_grid(pts, H_far, land_far, x0_f, z0_f, step_f, 74000, 0.58, 5000.0, 21800.0, 3)

    # A small height error along a skyline reads very differently from the
    # same error inside a hill. Restore the highest surveyed angle in each
    # bearing bin, separately for headlands, the opposite shore and back range.
    crests = [pts]
    for grid, x0, z0, step, start, end in [
        (H_near, x0_n, z0_n, step_n, 580, 1820),
        (H_mid, x0_m, z0_m, step_m, 1820, 5550),
        (H_far, x0_f, z0_f, step_f, 5550, 13100),
    ]:
        row, col = np.where(grid > 18)
        x, z = x0 + step * col, z0 + step * row
        radius = np.hypot(x, z)
        ok = (radius > start) & (radius <= end)
        x, z, y = x[ok], z[ok], grid[row[ok], col[ok]]
        for ex, ey, ez in eyes[:2]:
            bearing = np.rint(np.arctan2(z-ez, x-ex) / .00165)
            order = np.argsort((ey-y) / np.hypot(x-ex, z-ez))
            pick = order[np.unique(bearing[order], return_index=True)[1]]
            crests.append(np.column_stack((x[pick], z[pick])).astype(np.int32))
    pts = np.vstack(crests)

    # Split triangles cutting across coves.
    pts = np.unique(np.clip(pts, -22000, 22000), axis=0)
    for pass_idx in range(3):
        heights = eval_h(pts[:, 0].astype(np.float64), pts[:, 1].astype(np.float64))
        tri = spatial.Delaunay(pts.astype(np.float64)).simplices.astype(np.uint32)
        # Check triangle centroids and edge midpoints where interpolated mesh height > +0.15m while real terrain < -0.25m
        p0, p1, p2 = pts[tri[:, 0]], pts[tri[:, 1]], pts[tri[:, 2]]
        h0, h1, h2 = heights[tri[:, 0]], heights[tri[:, 1]], heights[tri[:, 2]]
        probes = [
            ((p0 + p1 + p2) / 3.0, (h0 + h1 + h2) / 3.0),
            ((p0 + p1) * 0.5, (h0 + h1) * 0.5),
            ((p1 + p2) * 0.5, (h1 + h2) * 0.5),
            ((p2 + p0) * 0.5, (h2 + h0) * 0.5),
        ]
        fixes = []
        for mid_xy, mid_mesh_h in probes:
            cand = mid_mesh_h > 0.15
            if not np.any(cand):
                continue
            real_h = eval_h(mid_xy[cand, 0], mid_xy[cand, 1])
            bad = real_h < -0.25
            if np.any(bad):
                fixes.append(np.rint(mid_xy[cand][bad]).astype(np.int32))
        if not fixes:
            print(f"  water-bridge check pass {pass_idx+1}: 0 bridges found!")
            break
        extra_w = np.unique(np.vstack(fixes), axis=0)
        before = len(pts)
        pts = np.unique(np.vstack((pts, np.clip(extra_w, -22000, 22000))), axis=0)
        print(f"  water-bridge fix pass {pass_idx+1}: +{len(pts) - before:,} water verts -> total {len(pts):,}")
        if len(pts) == before:
            break

    heights = eval_h(pts[:, 0].astype(np.float64), pts[:, 1].astype(np.float64))
    tri = spatial.Delaunay(pts.astype(np.float64)).simplices.astype(np.uint32)
    p0 = pts[tri[:, 0]]
    p1 = pts[tri[:, 1]]
    p2 = pts[tri[:, 2]]
    # cross_y = (z1 - z0)*(x2 - x0) - (x1 - x0)*(z2 - z0)
    cross_y = (p1[:, 1] - p0[:, 1]) * (p2[:, 0] - p0[:, 0]) - (p1[:, 0] - p0[:, 0]) * (p2[:, 1] - p0[:, 1])
    flip = cross_y < 0
    tri[flip, 1], tri[flip, 2] = tri[flip, 2].copy(), tri[flip, 1].copy()

    # Sort triangles near-to-far from midspan (0, 30) in 128m shells for early-Z GPU rejection
    cx = (pts[tri[:, 0], 0] + pts[tri[:, 1], 0] + pts[tri[:, 2], 0]) / 3.0
    cz = (pts[tri[:, 0], 1] + pts[tri[:, 1], 1] + pts[tri[:, 2], 1]) / 3.0
    r_shell = np.hypot(cx, cz - 30.0) // 128.0
    tri = tri[np.argsort(r_shell, kind="stable")]

    # Write terrain.bin:
    #   uint32 vertexCount
    #   int16[2 * N] x, z (metres)
    #   int16[N] y (signed decimetres)
    #   uint16 pad if N is odd
    #   uint32[3 * M] triangle indices
    n_v = len(pts)
    y_dm = np.rint(np.clip(heights * 10.0, -32000.0, 32000.0)).astype("<i2")
    with (OUT / "terrain.bin").open("wb") as f:
        f.write(struct.pack("<I", n_v))
        pts.astype("<i2").tofile(f)
        y_dm.tofile(f)
        if n_v % 2:
            f.write(b"\x00\x00")
        tri.astype("<u4").tofile(f)

    sz_kb = (OUT / "terrain.bin").stat().st_size / 1024.0
    print(f"Wrote terrain.bin: {n_v:,} verts, {len(tri):,} tris ({sz_kb:.1f} KB), y=[{heights.min():.1f}, {heights.max():.1f}]m")
    return pts, heights


def write_elev_bin(tiers):
    """Write multi-tier continuous heightfield elev.bin for fast synchronous elevation(x, z)."""
    with (OUT / "elev.bin").open("wb") as f:
        f.write(struct.pack("<II", 0x52494F45, len(tiers)))  # 'RIOE'
        for x0, z0, step, H in tiers:
            nz, nx = H.shape
            f.write(struct.pack("<fffII", float(x0), float(z0), float(step), nx, nz))
        for _, _, _, H in tiers:
            np.rint(np.clip(H * 10.0, -32000.0, 32000.0)).astype("<i2").tofile(f)
    sz_kb = (OUT / "elev.bin").stat().st_size / 1024.0
    print(f"Wrote elev.bin: {len(tiers)} tiers ({sz_kb:.1f} KB)")


def generate_tropical_trees(
    H_near: np.ndarray, land_near: np.ndarray, lc_near: np.ndarray,
    x0_n: float, z0_n: float, step_n: float,
    H_mid: np.ndarray, land_mid: np.ndarray, lc_mid: np.ndarray,
    x0_m: float, z0_m: float, step_m: float,
):
    """Generate ~15,000 instanced Mata Atlantica tropical canopy trees + coastal palms.

    Placed strictly on real forested land (Data.Rio + WorldCover), avoiding bare granite
    walls, sandy beaches, water, both station footprints, and guaranteeing >= 16m vertical
    clearance below the cable span!
    """
    rng = np.random.default_rng(771122)
    dz_n, dx_n = np.gradient(H_near, step_n)
    slope_n = np.hypot(dx_n, dz_n)
    dz_m, dx_m = np.gradient(H_mid, step_m)
    slope_m = np.hypot(dx_m, dz_m)

    ux_c, uz_c = AXIS_X, AXIS_Z
    vx_c, vz_c = -AXIS_Z, AXIS_X

    trees = []  # (x, z, y, height, radius, meta)

    def place_band(x_min, x_max, z_min, z_max, spacing, use_near, min_forest, max_count):
        gx = np.arange(x_min, x_max, spacing)
        gz = np.arange(z_min, z_max, spacing)
        GX, GZ = np.meshgrid(gx, gz)
        px = GX.ravel() + (rng.random(GX.size) - 0.5) * spacing * 0.88
        pz = GZ.ravel() + (rng.random(GZ.size) - 0.5) * spacing * 0.88

        if use_near:
            c = (px - x0_n) / step_n
            r = (pz - z0_n) / step_n
            ok = (c >= 1) & (c < H_near.shape[1] - 2) & (r >= 1) & (r < H_near.shape[0] - 2)
            px, pz, c, r = px[ok], pz[ok], c[ok], r[ok]
            y = ndimage.map_coordinates(H_near, [r, c], order=1)
            sl = ndimage.map_coordinates(slope_n, [r, c], order=1)
            rk = ndimage.map_coordinates(lc_near[..., 0], [r, c], order=1)
            fr = ndimage.map_coordinates(lc_near[..., 1], [r, c], order=1)
            bc = ndimage.map_coordinates(lc_near[..., 2], [r, c], order=1)
            ld = land_near[np.rint(r).astype(int), np.rint(c).astype(int)]
        else:
            c = (px - x0_m) / step_m
            r = (pz - z0_m) / step_m
            ok = (c >= 1) & (c < H_mid.shape[1] - 2) & (r >= 1) & (r < H_mid.shape[0] - 2)
            px, pz, c, r = px[ok], pz[ok], c[ok], r[ok]
            y = ndimage.map_coordinates(H_mid, [r, c], order=1)
            sl = ndimage.map_coordinates(slope_m, [r, c], order=1)
            rk = ndimage.map_coordinates(lc_mid[..., 0], [r, c], order=1)
            fr = ndimage.map_coordinates(lc_mid[..., 1], [r, c], order=1)
            bc = ndimage.map_coordinates(lc_mid[..., 2], [r, c], order=1)
            ld = land_mid[np.rint(r).astype(int), np.rint(c).astype(int)]

        # Exclude near band overlap when sampling mid band
        if not use_near:
            outside = (np.abs(px) > 1050.0) | (np.abs(pz - 100.0) > 1100.0)
        else:
            outside = np.ones_like(px, dtype=bool)

        d_u = np.hypot(px - URCA_ANCHOR[0], pz - URCA_ANCHOR[2])
        d_s = np.hypot(px - SUGAR_ANCHOR[0], pz - SUGAR_ANCHOR[2])
        # Also keep Estacao II (first-leg arrival on west side of Morro da Urca) & helipad terrace clear
        d_u2 = np.hypot(px - (-485.0), pz - 165.0)

        # Tropical trees can cling up to ~48 deg rocky forest slopes, never on sheer granite (>54 deg)
        valid = (
            outside
            & ld
            & (y > 2.0)
            & (fr >= min_forest)
            & (rk < 0.42)
            & (bc < 0.15)
            & (sl < 1.25)
            & (d_u > 34.0)
            & (d_s > 30.0)
            & (d_u2 > 34.0)
        )
        # Allow a few picturesque coastal palms right behind Praia Vermelha & Praia da Urca & Botafogo
        palm_cand = (
            outside
            & ld
            & (y > 1.8)
            & (y < 14.0)
            & (bc > 0.08)
            & (bc < 0.55)
            & (sl < 0.25)
            & (d_u > 40.0)
            & (rng.random(len(px)) < 0.35)
        )
        sel = valid | palm_cand
        px, pz, y, sl, fr, is_palm = px[sel], pz[sel], y[sel], sl[sel], fr[sel], palm_cand[sel] & ~valid[sel]

        if not len(px):
            return

        # Compute tree dimensions (broad tropical Atlantic rainforest crowns!)
        # Larger, denser canopies in sheltered valleys/col; slightly tighter on windy ridges/cliffs
        ridge_factor = np.clip(1.12 - 0.32 * sl - 0.0005 * y, 0.62, 1.15)
        h_tree = (8.5 + rng.random(len(px)) * 9.5) * ridge_factor
        r_crown = h_tree * (0.37 + rng.random(len(px)) * 0.26)
        # Palms are taller, slenderer
        h_tree = np.where(is_palm, 11.0 + rng.random(len(px)) * 6.5, h_tree)
        r_crown = np.where(is_palm, 3.6 + rng.random(len(px)) * 1.6, r_crown)

        # Enforce strict cable corridor clearance (treetop <= y_cable - 16m!)
        al = (px - URCA_ANCHOR[0]) * ux_c + (pz - URCA_ANCHOR[2]) * uz_c
        ac = (px - URCA_ANCHOR[0]) * vx_c + (pz - URCA_ANCHOR[2]) * vz_c
        in_span = (al > -25.0) & (al < RUN + 25.0) & (np.abs(ac) < 34.0)
        t = np.clip(al / RUN, 0.0, 1.0)
        y_cab = URCA_ANCHOR[1] + (SUGAR_ANCHOR[1] - URCA_ANCHOR[1]) * t - 4.0 * CABLE_MIDSPAN_SAG * t * (1.0 - t)
        clear = ~in_span | (y + h_tree < y_cab - 16.0)
        px, pz, y, h_tree, r_crown, is_palm = px[clear], pz[clear], y[clear], h_tree[clear], r_crown[clear], is_palm[clear]

        # Cap count if needed (keeping closest / densest first)
        if len(px) > max_count:
            idx = rng.choice(len(px), size=max_count, replace=False)
            px, pz, y, h_tree, r_crown, is_palm = px[idx], pz[idx], y[idx], h_tree[idx], r_crown[idx], is_palm[idx]

        # Keep flowering crowns sparse, especially over the saddle.
        u_sp = rng.random(len(px))
        sp = np.zeros(len(px), dtype=np.int32)
        sp[u_sp > 0.42] = 1
        sp[u_sp > 0.75] = 2
        sp[u_sp > 0.89] = 3
        sp[u_sp > 0.993] = 4
        sp[u_sp > 0.998] = 5
        sp[is_palm] = 6
        seed = rng.integers(0, 4096, size=len(px), dtype=np.int32)
        meta = ((seed << 3) | sp).astype(np.int32)

        for i in range(len(px)):
            trees.append((px[i], pz[i], y[i], h_tree[i], r_crown[i], meta[i]))

    # The denser band covers the saddle and the two peaks.
    place_band(-1050.0, 1050.0, -1000.0, 1200.0, 9.2, True, 0.42, 11500)
    # Band 2: Mid-distance hillside forests (Morro da Babilonia, Leme, Morro da Viuva, Sao Joao, Botafogo hills, Flamengo park trees)
    place_band(-2900.0, 1400.0, -2800.0, 2600.0, 24.0, False, 0.52, 5500)

    # Rows of smaller street trees break up the closely spaced roofs. Placement
    # follows the public street centre lines; individual trees are illustrative.
    for line, wide in streets():
        if np.min(np.hypot(*line.T)) > 1750:
            continue
        delta = np.diff(line, axis=0)
        distance = np.r_[0, np.cumsum(np.hypot(*delta.T))]
        for along in np.arange(rng.uniform(3, 12), distance[-1], 12 if wide else 16):
            if rng.random() < .34:
                continue
            i = np.searchsorted(distance, along, side="right") - 1
            u, v = delta[i] / (distance[i+1] - distance[i])
            curb = (8.4 if wide else 4.9) * rng.choice([-1, 1])
            x, z = line[i] + (along-distance[i])*np.array([u,v]) + curb*np.array([v,-u])
            if max(abs(x), abs(z)) > 1830:
                continue
            row, col = round((z-z0_n)/step_n), round((x-x0_n)/step_n)
            y = H_near[row, col]
            if not 1.4 < y < 33 or slope_n[row, col] > .38 or lc_near[row, col, 0] > .3:
                continue
            palm = rng.random() < (.35 if wide else .09)
            h = rng.uniform(10, 16) if palm else rng.uniform(6, 11)
            meta = int(rng.integers(4096)) << 3 | (6 if palm else int(rng.integers(4)))
            trees.append((x, z, y, h, h*(.29 if palm else .46), meta))

    n = len(trees)
    arr = np.empty((n, 6), dtype="<i2")
    for i, (tx, tz, ty, th, tr, tm) in enumerate(trees):
        arr[i, 0] = int(round(np.clip(tx * 2.0, -32767, 32767)))   # 0.5m precision
        arr[i, 1] = int(round(np.clip(tz * 2.0, -32767, 32767)))
        arr[i, 2] = int(round(np.clip(ty * 10.0, -32767, 32767)))  # 0.1m precision
        arr[i, 3] = int(round(np.clip(th * 10.0, 10, 1000)))
        arr[i, 4] = int(round(np.clip(tr * 10.0, 10, 1000)))
        arr[i, 5] = np.int16(tm & 0x7FFF)

    with (OUT / "trees.bin").open("wb") as f:
        f.write(struct.pack("<I", n))
        arr.tofile(f)
    sz_kb = (OUT / "trees.bin").stat().st_size / 1024.0
    print(f"Wrote trees.bin: {n:,} tropical trees ({sz_kb:.1f} KB)")
    canopy_shade(H_near[256:769,256:769], trees)


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)

    print("=== 1. Loading verified open geodata ===")
    dem_tiles = load_dem_tiles()
    wc_data = load_worldcover()
    s2_data = fetch_sentinel2_tci()
    lim_json, uso_json = fetch_datario()

    # --- Tier 0 / Near grid: [-2048, +2048] at 4m (1025 x 1025) ---
    print("\n=== 2. Building Near 4m grid ([-2048, +2048]) ===")
    step_n = 4.0
    ax_n = np.arange(-2048.0, 2048.1, step_n)
    XN, ZN = np.meshgrid(ax_n, ax_n)
    dr_n = rasterize_datario(lim_json, uso_json, -2048.0, -2048.0, step_n, len(ax_n), len(ax_n))
    wc_n = sample_worldcover(wc_data, XN, ZN)
    land_n = fuse_land_mask(XN, ZN, wc_n, dr_n, step_n)
    H_n = apply_peak_and_urban_corrections(sample_glo30(dem_tiles, XN, ZN), XN, ZN, land_n, wc_n, step_n)
    s2_n = sample_s2_rgb(s2_data, XN, ZN)
    lc_n = build_landclass(XN, ZN, H_n, land_n, wc_n, s2_n, dr_n, step_n)

    # --- Tier 1 / Mid grid: [-6400, +6400] x [-5600, +5600] at 16m (801 x 701) ---
    print("\n=== 3. Building Mid 16m grid ([-6400..6400, -5600..5600]) ===")
    step_m = 16.0
    ax_mx = np.arange(-6400.0, 6400.1, step_m)
    ax_mz = np.arange(-5600.0, 5600.1, step_m)
    XM, ZM = np.meshgrid(ax_mx, ax_mz)
    dr_m = rasterize_datario(lim_json, uso_json, -6400.0, -5600.0, step_m, len(ax_mx), len(ax_mz))
    wc_m = sample_worldcover(wc_data, XM, ZM)
    land_m = fuse_land_mask(XM, ZM, wc_m, dr_m, step_m)
    H_m = apply_peak_and_urban_corrections(sample_glo30(dem_tiles, XM, ZM), XM, ZM, land_m, wc_m, step_m)
    s2_m = sample_s2_rgb(s2_data, XM, ZM)
    lc_m = build_landclass(XM, ZM, H_m, land_m, wc_m, s2_m, dr_m, step_m)
    # Match the overlapping samples to the finer grid.
    mx_in = (XM >= -2048.0) & (XM <= 2048.0) & (ZM >= -2048.0) & (ZM <= 2048.0)
    H_m[mx_in] = ndimage.map_coordinates(H_n, [(ZM[mx_in] + 2048.0) / step_n, (XM[mx_in] + 2048.0) / step_n], order=1)

    # --- Tier 2 / Far grid: [-22528, +22528] at 44m (1025 x 1025) ---
    print("\n=== 4. Building Far 44m grid ([-22528, +22528]) ===")
    step_f = 44.0
    ax_f = np.arange(-22528.0, 22528.1, step_f)
    XF, ZF = np.meshgrid(ax_f, ax_f)
    dr_f = rasterize_datario(lim_json, uso_json, -22528.0, -22528.0, step_f, len(ax_f), len(ax_f))
    wc_f = sample_worldcover(wc_data, XF, ZF)
    land_f = fuse_land_mask(XF, ZF, wc_f, dr_f, step_f)
    H_f = apply_peak_and_urban_corrections(sample_glo30(dem_tiles, XF, ZF), XF, ZF, land_f, wc_f, step_f)
    s2_f = sample_s2_rgb(s2_data, XF, ZF)
    lc_f = build_landclass(XF, ZF, H_f, land_f, wc_f, s2_f, dr_f, step_f)
    fx_in = (XF >= -6400.0) & (XF <= 6400.0) & (ZF >= -5600.0) & (ZF <= 5600.0)
    H_f[fx_in] = ndimage.map_coordinates(H_m, [(ZF[fx_in] + 5600.0) / step_m, (XF[fx_in] + 6400.0) / step_m], order=1)

    # --- Verification printouts of key landmarks, station pads & cable span clearance ---
    print("\n=== 5. Verification: Landmarks, Station Pads & Cable Clearance ===")
    def h_at(x, z):
        if abs(x) <= 2048 and abs(z) <= 2048:
            return float(ndimage.map_coordinates(H_n, [[(z + 2048) / step_n], [(x + 2048) / step_n]], order=1)[0])
        if abs(x) <= 6400 and abs(z) <= 5600:
            return float(ndimage.map_coordinates(H_m, [[(z + 5600) / step_m], [(x + 6400) / step_m]], order=1)[0])
        return float(ndimage.map_coordinates(H_f, [[(z + 22528) / step_f], [(x + 22528) / step_f]], order=1)[0])

    for label, x, z in [
        ("Urca terminal", URCA_ANCHOR[0], URCA_ANCHOR[2]),
        ("Urca summit (-420,120)", -420, 120),
        ("Col midspan (4,27)", 4, 27),
        ("Sugarloaf west wall (310,-50)", 310, -50),
        ("Sugarloaf terminal", SUGAR_ANCHOR[0], SUGAR_ANCHOR[2]),
        ("Sugarloaf peak (430,-48)", 430, -48),
        ("Praia Vermelha (-620,560)", -620, 560),
        ("Praia Vermelha water (-450,550)", -450, 550),
        ("Botafogo anchorage", -2050, -320),
        ("Botafogo bay water (-1400,-400)", -1400, -400),
        ("Copacabana flat (-2200,2200)", -2200, 2200),
        ("Flamengo park (-1550,-2800)", -1550, -2800),
        ("Corcovado (-5179,210)", -5179, 210),
        ("Dois Irmaos (-8140,4480)", -8140, 4480),
        ("Pedra da Gavea (-12765,5370)", -12765, 5370),
        ("Niteroi Sta Cruz (3646,-1446)", 3646, -1446),
        ("Niteroi Viracao (7235,-2584)", 7235, -2584),
        ("Guanabara Bay water (1200,-2500)", 1200, -2500),
    ]:
        print(f"  {label:35s}: {h_at(x, z):6.1f} m")

    min_clr = 1e9
    for i in range(1, 20):
        t = i / 20.0
        x = URCA_ANCHOR[0] + (SUGAR_ANCHOR[0] - URCA_ANCHOR[0]) * t
        z = URCA_ANCHOR[2] + (SUGAR_ANCHOR[2] - URCA_ANCHOR[2]) * t
        yc = URCA_ANCHOR[1] + (SUGAR_ANCHOR[1] - URCA_ANCHOR[1]) * t - 4.0 * CABLE_MIDSPAN_SAG * t * (1.0 - t)
        ht = h_at(x, z)
        clr = yc - ht
        min_clr = min(min_clr, clr)
    print(f"  Minimum terrain clearance along cable span (t=0.05..0.95): {min_clr:.1f} m")

    # --- Bake textures ---
    print("\n=== 6. Baking Textures ===")
    # 6a. Near albedo (2048x2048 covering [-2048, +2048] at 2m/px)
    ax_a = np.linspace(-2048.0, 2048.0, 2048, endpoint=False) + 1.0
    XA, ZA = np.meshgrid(ax_a, ax_a)
    s2_a = sample_s2_rgb(s2_data, XA, ZA)
    H_a = ndimage.map_coordinates(H_n, [(ZA + 2048.0) / step_n, (XA + 2048.0) / step_n], order=1)
    land_a = ndimage.map_coordinates(land_n.astype(np.float32), [(ZA + 2048.0) / step_n, (XA + 2048.0) / step_n], order=1) > 0.5
    lc_a = np.stack([
        ndimage.map_coordinates(lc_n[..., ch], [(ZA + 2048.0) / step_n, (XA + 2048.0) / step_n], order=1)
        for ch in range(3)
    ], axis=-1)
    albedo_near = enhance_albedo(s2_a, lc_a, H_a, XA, ZA, land_a, near=True)
    albedo_near.save(OUT / "albedo_near.webp", quality=90, method=5)

    # 6b. Far albedo (2048x2048 covering [-22528, +22528] at 22m/px)
    ax_af = np.linspace(-22528.0, 22528.0, 2048, endpoint=False) + 11.0
    XAF, ZAF = np.meshgrid(ax_af, ax_af)
    s2_af = sample_s2_rgb(s2_data, XAF, ZAF)
    H_af = ndimage.map_coordinates(H_f, [(ZAF + 22528.0) / step_f, (XAF + 22528.0) / step_f], order=1)
    land_af = ndimage.map_coordinates(land_f.astype(np.float32), [(ZAF + 22528.0) / step_f, (XAF + 22528.0) / step_f], order=1) > 0.5
    lc_af = np.stack([
        ndimage.map_coordinates(lc_f[..., ch], [(ZAF + 22528.0) / step_f, (XAF + 22528.0) / step_f], order=1)
        for ch in range(3)
    ], axis=-1)
    albedo_far = enhance_albedo(s2_af, lc_af, H_af, XAF, ZAF, land_af, near=False)
    albedo_far.save(OUT / "albedo_far.webp", quality=90, method=5)

    # 6c. Landclass maps (near: [-4096, +4096] 1024x1024; far: [-22528, +22528] 1024x1024)
    # Build near landclass covering [-4096, +4096] from Mid (16m) overridden with Near (4m) inside [-2048, +2048]
    ax_lc = np.linspace(-4096.0, 4096.0, 1024, endpoint=False) + 4.0
    XLC, ZLC = np.meshgrid(ax_lc, ax_lc)
    lc_near_out = np.stack([
        ndimage.map_coordinates(lc_m[..., ch], [(ZLC + 5600.0) / step_m, (XLC + 6400.0) / step_m], order=1)
        for ch in range(3)
    ], axis=-1)
    in_lc_n = (XLC >= -2048.0) & (XLC <= 2048.0) & (ZLC >= -2048.0) & (ZLC <= 2048.0)
    for ch in range(3):
        lc_near_out[in_lc_n, ch] = ndimage.map_coordinates(
            lc_n[..., ch], [(ZLC[in_lc_n] + 2048.0) / step_n, (XLC[in_lc_n] + 2048.0) / step_n], order=1
        )
    Image.fromarray(np.rint(np.clip(lc_near_out, 0.0, 1.0) * 255.0).astype(np.uint8)).save(
        OUT / "landclass_near.webp", quality=92, method=5
    )
    Image.fromarray(np.rint(np.clip(lc_f, 0.0, 1.0) * 255.0).astype(np.uint8)).resize(
        (1024, 1024), Image.Resampling.LANCZOS
    ).save(OUT / "landclass_far.webp", quality=90, method=5)

    # 6d. Relief maps (baked afternoon sunlight, ray-marched cast shadows, terrain sky AO)
    compute_relief(H_n, step_n, 1024).save(OUT / "relief_near.webp", quality=94, method=5)
    compute_relief(H_f, step_f, 2048).save(OUT / "relief_far.webp", quality=94, method=5)

    # 6e. Striated Rio gneiss / granite procedural texture
    make_granite_texture(1024).save(OUT / "granite.webp", quality=94, method=5)

    # --- Build adaptive mesh, elevation lookup binary, and tropical forest ---
    print("\n=== 7. Building terrain.bin, elev.bin & trees.bin ===")
    build_adaptive_mesh(
        H_n, -2048.0, -2048.0, step_n,
        H_m, -6400.0, -5600.0, step_m,
        H_f, -22528.0, -22528.0, step_f,
        land_n, land_m, land_f,
    )

    # Elev tiers: Tier 0 = [-1024, +1024] @ 4m (513x513), Tier 1 = [-6400..6400, -5600..5600] @ 16m (801x701),
    # Tier 2 = [-22528, +22528] @ 88m (513x513)
    H_t0 = H_n[256:769, 256:769]  # exact [-1024..+1024] @ 4m!
    H_t2 = H_f[::2, ::2]          # exact [-22528..+22528] @ 88m!
    write_elev_bin([
        (-1024.0, -1024.0, 4.0, H_t0),
        (-6400.0, -5600.0, 16.0, H_m),
        (-22528.0, -22528.0, 88.0, H_t2),
    ])

    generate_tropical_trees(
        H_n, land_n, lc_n, -2048.0, -2048.0, step_n,
        H_m, land_m, lc_m, -6400.0, -5600.0, step_m,
    )

    # Summary of output sizes
    print("\n=== Baked asset summary (public/rio/land) ===")
    total = 0
    for p in sorted(OUT.iterdir()):
        sz = p.stat().st_size
        total += sz
        print(f"  {p.name:24s} {sz/1024:8.1f} KB")
    print(f"  {'TOTAL':24s} {total/1024/1024:8.2f} MB")


if __name__ == "__main__":
    main()
