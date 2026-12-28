"""
Small TIFF files with known pixels for tests/tiff.test.ts, written by Pillow: 4 x 3 RGB / RGBA, the four compressions
and byte orders Blender and image editors commonly write. Run: python tests/fixtures-tiff/gen.py
"""
import os
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__))
W, H = 4, 3
px = [((x * 60) % 256, (y * 90) % 256, (x * 30 + y * 40) % 256, 255 - x * 20) for y in range(H) for x in range(W)]
rgba = Image.new('RGBA', (W, H)); rgba.putdata(px)
rgb = rgba.convert('RGB')
rgb.save(os.path.join(here, 'rgb-raw.tif'), compression='raw')
rgb.save(os.path.join(here, 'rgb-lzw.tif'), compression='tiff_lzw')
rgb.save(os.path.join(here, 'rgb-deflate.tif'), compression='tiff_adobe_deflate')
rgba.save(os.path.join(here, 'rgba-lzw.tif'), compression='tiff_lzw')
# big-endian (MM): Pillow writes little-endian only, so a baseline uncompressed RGB file written field by field
import struct
data = bytes(c for p in px for c in p[:3])
entries = [(256, 3, 1, W), (257, 3, 1, H), (258, 3, 3, None), (259, 3, 1, 1), (262, 3, 1, 2), (273, 4, 1, None),
           (277, 3, 1, 3), (278, 3, 1, H), (279, 4, 1, len(data)), (284, 3, 1, 1)]
ifd_size = 2 + 12 * len(entries) + 4
bps_at = 8 + ifd_size
strip_at = bps_at + 6
out = b'MM' + struct.pack('>HI', 42, 8) + struct.pack('>H', len(entries))
for tag, typ, count, value in entries:
    if tag == 258: out += struct.pack('>HHII', tag, typ, count, bps_at)
    elif tag == 273: out += struct.pack('>HHII', tag, typ, count, strip_at)
    elif typ == 3: out += struct.pack('>HHIHH', tag, typ, count, value, 0)
    else: out += struct.pack('>HHII', tag, typ, count, value)
out += struct.pack('>I', 0) + struct.pack('>HHH', 8, 8, 8) + data
open(os.path.join(here, 'rgb-be.tif'), 'wb').write(out)
assert Image.open(os.path.join(here, 'rgb-be.tif')).convert('RGB').tobytes() == rgb.tobytes()  # Pillow reads it back
with open(os.path.join(here, 'pixels.json'), 'w') as fh:
    import json; json.dump({'width': W, 'height': H, 'rgba': [list(p) for p in px]}, fh)
print('ok')
