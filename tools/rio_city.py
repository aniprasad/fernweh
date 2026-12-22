"""Make Rio neighborhoods from IPP and Google Research Open Buildings v3 (CC BY 4.0)."""
import gzip
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import requests
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache" / "rio"
OUT = ROOT / "public" / "rio"
BASE = "https://storage.googleapis.com/open-buildings-data/v3/points_s2_level_6_gzip_no_header"
CITY = "https://services5.arcgis.com/mgrvZxGU0bSJbVld/arcgis/rest/services/Quadras_Lotes_Edificacoes/FeatureServer/0"
STREETS = "https://pgeo3.rio.rj.gov.br/arcgis/rest/services/CadLog/Trechos_Logradouros/MapServer/0"
BOUNDS = "-43.208,-22.983,-43.146,-22.916"
RECORD = np.dtype([("centre", "<i2", 2), ("shape", "u1", 4)])


def local(points):
    return (np.asarray(points)[:, :2] + [43.16, 22.95]) * [102550, -110745]


def features(layer, box, where, fields):
    key = "FID" if layer == CITY else "objectid"
    offset = 0
    while True:
        cache = CACHE / f"ipp-{key}-{box}-{offset}.json"
        if not cache.exists():
            response = requests.get(layer + "/query", params={
                "geometry": box, "geometryType": "esriGeometryEnvelope", "where": where, "f": "json",
                "inSR": 4326, "outSR": 4326, "returnZ": "false", "geometryPrecision": 6,
                "maxAllowableOffset": .000008, "orderByFields": key, "outFields": key + "," + fields,
                "resultOffset": offset, "resultRecordCount": 2000,
            }, timeout=90)
            response.raise_for_status()
            page = response.json()
            if "error" in page or not page.get("features"):
                raise ValueError(f"Missing IPP features: {page.get('error', offset)}")
            cache.write_bytes(response.content)
        else:
            page = json.loads(cache.read_bytes())
        yield from page["features"]
        if not page.get("exceededTransferLimit"):
            return
        offset += len(page["features"])


def centres(tile):
    path = CACHE / f"open-buildings-{tile}.npy"
    if not path.exists():
        values = []
        with requests.get(f"{BASE}/{tile}_buildings.csv.gz", stream=True, timeout=120) as response:
            response.raise_for_status()
            with gzip.GzipFile(fileobj=response.raw) as source:
                for line in source:
                    lat, lon, area, score, _ = line.split(b",")
                    z = -(float(lat) + 22.95) * 110745
                    if abs(z) > 11500:
                        continue
                    x = (float(lon) + 43.16) * 102550
                    if x*x + z*z < 11500**2 and float(score) >= .75 and float(area) >= 32:
                        values.append((x, z, float(area)))
        if not values:
            raise ValueError(f"No Rio building points in tile {tile}")
        np.save(path, np.array(values))
    return np.load(path)


def pack(xy, width, depth, angle, height):
    data = np.empty(len(xy), dtype=RECORD)
    data["centre"] = np.rint(xy)
    data["shape"] = np.rint(np.stack((width*2, depth*2, angle % np.pi * 256/np.pi, height), axis=1)).clip(0, 255)
    return data


def distant_blocks(points):
    # The IPP building survey covers the near city. Keep outlying wards and
    # the opposite side of the bay, which are not in the municipality of Rio.
    lower, upper = local(np.fromstring(BOUNDS, sep=",").reshape(2, 2))
    x, z = points[:, :2].T
    points = points[(x < lower[0]) | (x > upper[0]) | (z > lower[1]) | (z < upper[1])]
    x, z, area = points.T
    distance = np.hypot(x, z)
    # The far batches are one face per roof group, not boxes. Preserve
    # smaller blocks in Niteroi and the narrow gaps between waterfront towers.
    step = np.select([distance < 3600, distance < 6400], [42, 24], default=44)
    cells = np.stack((x // step, z // step, step), axis=1)
    order = np.argsort(-area, kind="stable")
    keep = order[np.unique(cells[order], axis=0, return_index=True)[1]]
    keep = keep[np.argsort(distance[keep])]

    # Nearby roof centres form rows. Folding the bearings into one quadrant
    # aligns both sides of a city block without needing a second street dataset.
    xy = points[:, :2]
    radii, neighbors = cKDTree(xy).query(xy[keep], 15)
    dx, dz = (xy[neighbors[:, 1:]] - xy[keep, None]).T
    alignment = np.exp(4j * np.arctan2(dz, dx)).mean(axis=0)
    angle = np.angle(alignment) / 4
    rng = np.random.default_rng(1913)
    n = len(keep)
    angle += rng.integers(2, size=n) * np.pi / 2
    size = np.maximum(np.sqrt(area[keep]), .72 * step[keep])
    size = np.minimum(size, np.clip(radii[:, 3] * 1.28, np.minimum(step[keep], 54), 54))
    aspect = rng.uniform(.66, .96, n)

    # Open Buildings points have no height field.
    x, z, area = points[keep].T
    centro = (x < 0) & (z < -3990) & (x > -4270) & (z > -7100)
    ocean = (x < -900) & (z > 1340) & (z < 4150)
    large = np.clip((np.sqrt(area) - 10) / 13, 0, 1)
    floors = 1.6 + rng.random(n) * 2.5 + large * rng.uniform(3, 15, n)
    floors += ocean * large * 3 + centro * large * rng.uniform(0, 19, n)
    return pack(points[keep, :2], size*aspect, size/aspect, angle, floors*3.1)


def municipal_blocks():
    # Short, low houses are only large enough to distinguish below the tram.
    records = {}
    for bounds, where in [(BOUNDS, "ALTURA>8 AND Shape__Area>90"),
                          ("-43.176,-22.962,-43.146,-22.938", "ALTURA>2 AND Shape__Area>28")]:
        for feature in features(CITY, bounds, where, "ALTURA,Shape__Area"):
            attr = feature["attributes"]
            points = local(feature["geometry"]["rings"][0])
            delta = np.diff(points, axis=0)
            # Fit oriented blocks using the dominant axes of each roof.
            direction = np.arctan2(delta[:, 1], delta[:, 0])
            angle = np.angle(np.sum(np.exp(4j*direction) * np.sum(delta**2, axis=1))) * .25
            c, s = np.cos(angle), np.sin(angle)
            basis = np.array([[c, -s], [s, c]])
            aligned = points @ basis
            lo, hi = aligned.min(axis=0), aligned.max(axis=0)
            x, z = ((lo + hi) * .5) @ basis.T
            width, depth = hi - lo
            if min(width, depth) < 2 or max(width, depth) > 150:
                continue
            # Avoid filling courtyards with one large opaque block.
            scale = np.clip(np.sqrt(attr["Shape__Area"]/(width*depth)), .61, 1)
            records[attr["FID"]] = x, z, width*scale, depth*scale, angle, attr["ALTURA"]
    entries = np.asarray(list(records.values()))
    x, z, width, depth, angle, height = entries.T
    distance = np.hypot(x, z)
    keep = (distance < 1660) | (height > 14) | (width*depth > 215)
    return pack(entries[keep, :2], width[keep], depth[keep], angle[keep], height[keep])


def streets():
    for item in features(STREETS, BOUNDS, "1=1", "hierarquia,tipo_trecho,tipo_logra_abr"):
        attr = item["attributes"]
        kind = attr["tipo_logra_abr"]
        if attr["tipo_trecho"] != "Normal" or not kind or kind.strip() in ("Trl", "Esc", "Bc", "Prç"):
            continue
        wide = (attr["hierarquia"] or "").startswith("Arterial")
        for line in item["geometry"]["paths"]:
            yield local(line), wide


def pavement(buildings):
    # Same 6144 m square as the in-game overlay, 3 m per pixel.
    shape = (2048, 2048)
    def pixels(xz):
        return [tuple(p) for p in np.rint((xz + [4544, 3772]) / 3).astype(int)]

    density, lanes, shade = [Image.new("L", shape) for _ in range(3)]
    blocks = ImageDraw.Draw(density)
    shadow = ImageDraw.Draw(shade)
    road = ImageDraw.Draw(lanes)
    for line, wide in streets():
        path = pixels(line)
        blocks.line(path, 220, 7 if wide else 4)
        road.line(path, 225 if wide else 164, 4 if wide else 2)
    for (x,z), (w,d,angle,h) in buildings:
        if -660 < x < 620 and -105 < z < 225:
            continue
        theta = angle * np.pi / 256
        c, s = np.cos(theta), np.sin(theta)
        footprint = np.array([[-1,-1], [1,-1], [1,1], [-1,1]]) * [w*.25, d*.25]
        outline = footprint @ np.array([[c,s], [-s,c]]) + [x,z]
        blocks.polygon(pixels(outline), 255)
        projected = outline + np.array([1.72,.52]) * min(90,h)
        shadow.polygon(pixels(projected), 205)
        for i in range(4):
            shadow.polygon(pixels(np.vstack((outline[[i-1,i]], projected[[i,i-1]]))), 205)
    near = ndimage.distance_transform_edt(np.asarray(density) == 0)
    urban = Image.fromarray((np.clip(1 - near / 8, 0, 1)*255).astype(np.uint8))
    Image.merge("RGB", [urban, lanes, shade.filter(ImageFilter.GaussianBlur(.53))]).save(
        OUT / "streets.webp", quality=90, method=5)


if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(2) as pool:
        detections = np.vstack(list(pool.map(centres, ("0099", "009b"))))
    near = municipal_blocks()
    pavement(near)
    buildings = np.concatenate((near, distant_blocks(detections)))
    buildings.tofile(OUT / "blocks.bin")
    print(f"{len(near)} IPP blocks, {len(buildings)} total, {buildings.nbytes} bytes")
