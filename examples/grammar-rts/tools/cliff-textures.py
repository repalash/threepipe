"""The pictures of the cliffs, made ready for the game out of the four Palash had drawn (files.threepipe.org/a/74d86aeaa2a10870):
python3 tools/cliff-textures.py <folder with cliff-face.png, cliff-face-height.png, rock-top.png, scree.png> textures/
A picture is 6 m across; what lies deepest in it is 0.42 m behind what stands out most."""
import sys
import numpy as np
from PIL import Image

D, O = sys.argv[1] + '/', sys.argv[2] + '/'
ACROSS, DEEP = 6, 0.42


def soft(a, s):
    """blurred by s dots, over the seams"""
    f = np.exp(-2 * (np.pi * s) ** 2 * (np.fft.fftfreq(a.shape[0])[:, None] ** 2 + np.fft.fftfreq(a.shape[1])[None] ** 2))
    return np.fft.ifft2(np.fft.fft2(a) * f).real.astype(np.float32)


Image.open(D + 'cliff-face.png').convert('RGB').save(O + 'cliff-face.webp', quality=88, method=6)
for n in ('rock-top', 'scree'):
    Image.open(D + n + '.png').convert('RGB').resize((1024, 1024), Image.LANCZOS).save(O + n + '.webp', quality=86, method=6)
h = soft(np.asarray(Image.open(D + 'cliff-face-height.png').convert('L')).astype(np.float32) / 255, 0.8)
size = h.shape[0]
# relief: how it slopes to the right and up (red, green), how far out it is (blue)
k = DEEP * size / (2 * ACROSS)
gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k, -(np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
to = lambda g: np.clip(g / 2.5 * 0.5 + 0.5, 0, 1)
print('steeper than it can say:', (np.abs(gx) > 2.5).mean().round(4), (np.abs(gy) > 2.5).mean().round(4))
Image.fromarray((np.stack([to(gx), to(gy), np.clip(h, 0, 1)], -1) * 255 + 0.5).astype(np.uint8)).save(O + 'cliff-relief.webp', quality=92, method=6)
# what the rock is carved by: softened to what a grid four to the metre can hold
c = np.clip(soft(h, size / ACROSS * 0.09), 0, 1).reshape(128, size // 128, 128, size // 128).mean((1, 3))
print('carved from', c.min().round(2), 'to', c.max().round(2))
Image.fromarray((c * 255 + 0.5).astype(np.uint8)).save(O + 'cliff-carve.png', optimize=True)
