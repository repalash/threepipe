"""over.py <picture> <render> <out>: the picture, our render from the camera that camera.py gives, and both half and half. Also how far the colours are apart"""
import sys, numpy as np
from PIL import Image
a = Image.open(sys.argv[1]).convert('RGB'); b = Image.open(sys.argv[2]).convert('RGB').resize(a.size, Image.LANCZOS); w, h = a.size
out = Image.new('RGB', (3 * w, h)); [out.paste(m, (w * i, 0)) for i, m in enumerate((a, b, Image.blend(a, b, .5)))]; out.save(sys.argv[3], quality=93)
A, B = (np.asarray(m.resize((w // 8, h // 8), Image.BOX)).astype(float) for m in (a, b)); face = np.s_[h // 32:h // 12, w // 32:3 * w // 32]
print('mean distance of the colours, of 255: all %.1f, the middle %.1f' % (np.abs(A - B).mean(), np.abs(A[face] - B[face]).mean()))
