"""Shared offline Kartverket extracts. Coordinates are metres east and south of the line centre."""
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import requests
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.cache' / 'north'
OUT = ROOT / 'public' / 'tromso'
ORIGIN = np.array([654880, 7730620])
# Width in samples, pixel size in metres, x and z of centre.
GRIDS = {
    'near': (1536, 1, 0, 0),
    'harbor': (2816, 2, -1330, -928),
    'town': (3072, 4, -1280, -400),
    'fells': (2048, 30, 0, 0),
}
DETAIL = {
    'western': (2560, 10, -14080, -2816),
    'northern': (2048, 10, 1024, -15232),
}


def download(name, url, params=None):
    path = CACHE / name
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        response = requests.get(url, params=params, timeout=150)
        response.raise_for_status()
        path.write_bytes(response.content)
    return path


def gml(layer):
    product = 'MatrikkelenBygning' if layer == 'MatrikkelenBygning' else 'N50Kartdata'
    name = f'Basisdata_5501_Tromso_25833_{product}_GML.zip'
    url = f'https://nedlasting.geonorge.no/geonorge/Basisdata/{product}/GML/{name}'
    with ZipFile(download(name, url)) as archive:
        member = next(f for f in archive.namelist() if layer in f and f.endswith('.gml'))
        return archive.read(member).decode('utf-8')


def grid(area, model='DTM'):
    size, step, x, z = (GRIDS | DETAIL)[area]
    e, n = ORIGIN + [x, -z]
    r = size * step // 2
    url = f'https://hoydedata.no/arcgis/rest/services/NHM_{model}_25833/ImageServer/exportImage'
    path = download(f'{model}-{area}.tif', url, {
        'f': 'image', 'bbox': f'{e-r},{n-r},{e+r},{n+r}', 'bboxSR': 25833, 'imageSR': 25833,
        'size': f'{size},{size}', 'format': 'tiff', 'pixelType': 'F32',
        'interpolation': 'RSP_BilinearInterpolation', 'compression': 'LZ77',
    })
    with Image.open(path) as image:
        if image.size != (size, size) or image.mode != 'F':
            raise ValueError(f'Unexpected {model} grid: {image.size}, {image.mode}')
        heights = np.array(image)
        # Some versions of the service write sparse TIFFs. The empty tiles
        # over open water have no bytes; Pillow may read file headers there.
        if 325 in image.tag_v2:
            tw, th = image.tag_v2[322], image.tag_v2[323]
            for i, length in enumerate(image.tag_v2[325]):
                if not length:
                    row, col = divmod(i, (size + tw - 1) // tw)
                    heights[row*th:(row+1)*th, col*tw:(col+1)*tw] = 0
    if not np.isfinite(heights).all() or heights.max() > 1800 or heights.min() < -12:
        raise ValueError(f'Invalid elevation in {path}')
    return heights
