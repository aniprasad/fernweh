"""Build the full-journey Rio cast, not required to run or build the game."""

from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import subprocess

from PIL import Image
import requests


ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.cache' / 'cast'
OUT = ROOT / 'public' / 'rio'
REV = '0943055db6ec570bcef9f2c8b41c9e5467c808f9'
SOURCE = f'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/{REV}/Assets'

# The exporter names the materials after the internal model, not the directory.
ADULTS = {
    'f002': 'Female_Adult_02', 'f003': 'Female_Adult_03', 'f008': 'Female_Adult_08',
    'f006': 'Female_Adult_17', 'f013': 'Sports_Female_02', 'm001': 'Male_Adult_11',
    'm002': 'Male_Adult_01', 'm007': 'Male_Adult_12', 'm017': 'Male_Adult_09',
    'm019': 'Male_Adult_16', 'm026': 'Sports_Male_04', 'm027': 'Male_Adult_20',
}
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


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    urls, models, animations = [], [], {}
    atlas = Image.new('RGBA', (4 * 896, 3 * 640))
    for i, (code, name) in enumerate(ADULTS.items()):
        category = 'Professions' if name.startswith('Sports') else 'Adults'
        directory = f'Avatars/{category}/{name}'
        urls.append(f'{directory}/Export/{name}.fbx')
        regions = {}
        for part, x, y, size in [('body', 4, 64, 512), ('head', 522, 4, 368), ('opacity', 578, 380, 256)]:
            if part == 'opacity' and code not in ('m002', 'm017') and code.startswith('m'):
                continue
            urls.append(f'{directory}/Textures/{code}_{part}_color.tga')
            regions[part] = (x + i % 4 * 896, y + i // 4 * 640, size)
        models.append(dict(code=code, name=name, regions=regions))
    for sex, clips in CLIPS.items():
        for gesture, clip in clips.items():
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
    atlas.save(OUT / 'visitors.webp', quality=88, method=6)
    subprocess.run(['node', 'tools/rio_visitors.mjs'], check=True, cwd=ROOT, text=True,
                   input=json.dumps(dict(models=models, clips=animations, size=atlas.size)))


if __name__ == '__main__':
    main()
