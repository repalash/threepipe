"""Pictures of the skin for an image model, or to paint on: the face as one sees it, forehead up, left is left.

    python3 templates.py <folder of the model> <lay.npz> <out>

Writes skin-colour-<age>.png and guide.png, where each part of the head has its name. Face.setPicture() takes such pictures back.
The layout of the model is upside down, so these are its maps with the rows the other way round.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

base, lay, out = (Path(a) for a in sys.argv[1:4])
out.mkdir(parents=True, exist_ok=True)
SIZE = 2048
info = json.loads((base / 'model.json').read_text())
uv = np.fromfile(base / 'uv.bin', np.uint16).reshape(-1, 2) / 65535
points = np.array(info['position']['min']) + np.fromfile(base / 'position.bin', np.uint16).reshape(-1, 3) / 65535 * np.array(info['position']['size'])


def place(x, y):
    return x * SIZE, (1 - y) * SIZE


for folder in sorted(base.glob('skin*')):
    picture = Image.open(folder / 'color.avif').convert('RGB').resize((SIZE, SIZE), Image.LANCZOS)
    picture.transpose(Image.FLIP_TOP_BOTTOM).save(out / f'skin-colour-{folder.name[4:]}.png')

guide = Image.open(out / 'skin-colour-58.png')
guide = Image.blend(guide, Image.new('RGB', guide.size, '#222'), .35)
draw = ImageDraw.Draw(guide)
for quad in np.load(lay)['UVQ']:
    draw.line([place(*p) for p in [*quad, quad[0]]], fill='#7fb2e6')
at = {k: np.array(v) for k, v in info['places'].items()}
eyes = [np.array(e) + [0, .004, .012] for e in info['eyes']['58']]
names = [
    ('nose', at['nose']), ('chin', at['chin']), ('forehead', at['forehead']), ('mouth', [0, -.0535, .106]), ('left cheek', at['cheekL']), ('right cheek', at['cheekR']),
    ('left ear', at['earL']), ('right ear', at['earR']), ('eye', eyes[0]), ('eye', eyes[1]), ('front of the neck', [0, -.13, .03]), ('top of the head', [0, .13, 0]),
    ('back of the head', [.03, .05, -.1]), ('back of the head', [-.03, .05, -.1]), ('back of the neck', [.03, -.1, -.075]), ('back of the neck', [-.03, -.1, -.075]),
]
font = ImageFont.truetype('DejaVuSans-Bold.ttf', 46)
inside = (uv[:, 0] > .86) & (uv[:, 1] > .9)  # of the mouth
for name, p in names:
    far = np.linalg.norm(points - np.array(p), axis=1)
    far[inside] = 9
    x, y = place(*uv[far.argmin()])
    draw.text((min(max(x, 230), SIZE - 230), min(max(y, 40), SIZE - 40)), name, font=font, fill='white', stroke_width=6, stroke_fill='black', anchor='mm')
draw.text((SIZE - 200, 60), 'inside of the mouth', font=font, fill='#ffe28a', stroke_width=6, stroke_fill='black', anchor='rm')
guide.save(out / 'guide.png')
