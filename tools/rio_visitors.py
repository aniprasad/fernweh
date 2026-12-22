"""Bake one visitor pack offline. Defaults to the original full-journey Rio cast."""

from argparse import ArgumentParser
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import subprocess

from PIL import Image
import requests


ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.cache' / 'cast'
REV = '0943055db6ec570bcef9f2c8b41c9e5467c808f9'
SOURCE = f'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/{REV}/Assets'

# The exporter names the materials after the internal model, not the directory.
CASTS = {
    'rio': {
        'f002': 'Female_Adult_02', 'f003': 'Female_Adult_03', 'f008': 'Female_Adult_08',
        'f006': 'Female_Adult_17', 'f013': 'Sports_Female_02', 'm001': 'Male_Adult_11',
        'm002': 'Male_Adult_01', 'm007': 'Male_Adult_12', 'm017': 'Male_Adult_09',
        'm019': 'Male_Adult_16', 'm026': 'Sports_Male_04', 'm027': 'Male_Adult_20',
    },
    'new-york': {
        'f001': 'Female_Adult_01', 'f014': 'Business_Female_01',
        'f019': 'Female_Adult_13', 'f202': 'Female_Adult_06',
        'm004': 'Male_Adult_03', 'm006': 'Male_Adult_04',
        'm014': 'Male_Adult_08', 'm016': 'Business_Male_05',
    },
    'wengen': {
        'f004': 'Female_Adult_04', 'f012': 'Female_Adult_12', 'f017': 'Female_Adult_14',
        'm009': 'Male_Adult_05', 'm022': 'Male_Adult_17', 'm024': 'Male_Adult_10',
    },
}
# All selected women and only these men use a separate opacity map.
MASKED_MEN = {'m002', 'm004', 'm006', 'm009', 'm014', 'm017', 'm024'}
CLIPS = {
    'f': {
        'wait': 'idle_waiting_01', 'listen': 'gestic_listen_neutral_01',
        'talk': 'gestic_talk_relaxed_01', 'watch': 'idle_look_around_02',
        'bench': 'sit_chair_idle_neutral_01', 'table': 'sit_table_idle_neutral_01',
        'work': 'work_table', 'phone': 'cell_phone_textmessage', 'walk': 'walk_stroll_01',
    },
    'm': {
        'wait': 'idle_neutral_02', 'watch': 'idle_look_around_01',
        'listen': 'gestic_listen_relaxed_01', 'talk': 'gestic_talk_neutral_01',
        'picture': 'take_picture', 'work': 'work_table', 'table': 'sit_table_idle_neutral_01',
        'walk': 'walk_stroll_01',
    },
}


def download(path):
    file = CACHE / Path(path).name
    if not file.exists():
        r = requests.get(f'{SOURCE}/{path}', timeout=90)
        r.raise_for_status()
        file.write_bytes(r.content)


def main(route='rio'):
    CACHE.mkdir(parents=True, exist_ok=True)
    urls, models, animations = [], [], {}
    cast = CASTS[route]
    columns = 2 if route == 'wengen' else 4
    rows = (len(cast) + columns - 1) // columns
    atlas = Image.new('RGBA', (columns * 896, rows * 640))
    for i, (code, name) in enumerate(cast.items()):
        category = 'Adults' if '_Adult_' in name else 'Professions'
        directory = f'Avatars/{category}/{name}'
        urls.append(f'{directory}/Export/{name}.fbx')
        regions = {}
        for part, x, y, size in [('body', 4, 64, 512), ('head', 522, 4, 368), ('opacity', 578, 380, 256)]:
            if part == 'opacity' and code.startswith('m') and code not in MASKED_MEN:
                continue
            urls.append(f'{directory}/Textures/{code}_{part}_color.tga')
            regions[part] = (x + i % columns * 896, y + i // columns * 640, size)
        models.append(dict(code=code, name=name, regions=regions))
    for sex, clips in CLIPS.items():
        for gesture, clip in clips.items():
            if route != 'rio' and gesture in ('work', 'table'):
                continue
            motion = 'xy' if gesture == 'walk' else 'static'
            file = f'{sex}_{clip}.max.fbx'
            urls.append(f'Animations/all_animations_max_motextr_{motion}/{file}')
            animations[f'{sex}_{gesture}'] = file
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(download, urls))
    for model in models:
        for part, (x, y, size) in model['regions'].items():
            with Image.open(CACHE / f"{model['code']}_{part}_color.tga") as img:
                atlas.paste(img.resize((size, size), Image.Resampling.LANCZOS), (x, y))
    atlas.save(ROOT / 'public' / route / 'visitors.webp', quality=88, method=6)
    subprocess.run(['node', 'tools/rio_visitors.mjs'], check=True, cwd=ROOT, text=True,
                   input=json.dumps(dict(route=route, models=models, clips=animations, size=atlas.size)))


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('route', choices=CASTS, nargs='?', default='rio')
    main(parser.parse_args().route)
