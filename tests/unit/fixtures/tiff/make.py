# Makes the TIFF test files with tifffile: pip install tifffile numpy, then python3 make.py in this folder.
# expect.json: the value of each file at an image position (x, y, z) of the volume the test reads, and its size and
# spacing: the reference for tests/unit/volume-tiff.test.ts.
import json
import os
import numpy as np
import tifffile

rng = np.random.default_rng(4)
out = {}
X, Y, Z = 12, 10, 4


def record(name, vol, spacing, units, frame=0):
    """vol: z, y, x (the volume read with fieldIndex = frame)"""
    out[name] = {'size': [X, Y, vol.shape[0]], 'spacing': spacing, 'units': units, 'frame': frame,
                 'probe': [4, 3, 2], 'v': float(vol[2, 3, 4]), 'min': float(vol.min()), 'max': float(vol.max())}


# OME-TIFF, T=2 C=2 Z=4, zlib compressed, physical sizes in micrometres; the test reads t=1, c=1 (frame 3)
ome = rng.integers(0, 60000, (2, 2, Z, Y, X)).astype(np.uint16)
tifffile.imwrite('stack.ome.tif', ome, ome=True, compression='zlib',
                 metadata={'axes': 'TCZYX', 'PhysicalSizeX': 0.5, 'PhysicalSizeY': 0.6, 'PhysicalSizeZ': 2.0})
record('stack.ome.tif', ome[1, 1], [0.5, 0.6, 2.0], 'um', frame=3)

# ImageJ hyperstack, T=1 Z=4 C=3 (ImageJ order TZCYX), spacing 1.5 micron, resolution 2 pixels per micron
ij = rng.integers(0, 255, (1, Z, 3, Y, X)).astype(np.uint8)
tifffile.imwrite('hyper.tif', ij, imagej=True, resolution=(2.0, 2.0), metadata={'axes': 'TZCYX', 'spacing': 1.5, 'unit': 'micron'})
record('hyper.tif', ij[0, :, 2], [0.5, 0.5, 1.5], 'um', frame=2)

# plain pages, float32, no metadata
pages = rng.random((Z, Y, X)).astype(np.float32)
tifffile.imwrite('pages.tif', pages, photometric='minisblack', metadata=None)  # one page per slice
record('pages.tif', pages, [1, 1, 1], 'px')

# a single RGB image: a texture
rgb = rng.integers(0, 255, (Y, X, 3)).astype(np.uint8)
tifffile.imwrite('single.tif', rgb, photometric='rgb', metadata=None)
out['single.tif'] = {'size': [X, Y], 'rgb': [int(c) for c in rgb[3, 4]], 'probe': [4, 3]}

# numbered single-page slices (a folder of them), int16
os.makedirs('slices', exist_ok=True)
sl = rng.integers(-1000, 1000, (Z, Y, X)).astype(np.int16)
for k in range(Z):
    tifffile.imwrite('slices/slice_%03d.tif' % (k + 1), sl[k], metadata=None)
record('slices', sl, [1, 1, 1], 'px')

# single images in other photometric models, read as RGB(A) textures; the reference is Pillow's RGB, CMYK is turned
# into RGB as geotiff does (r = (1 - c) (1 - k), TIFF defines no colour conversion for it)
from PIL import Image
pal_idx = rng.integers(0, 4, (Y, X)).astype(np.uint8)
cmap = np.zeros((3, 256), np.uint16)
cmap[:, :4] = (np.array([[0, 0, 0], [65535, 0, 0], [0, 32768, 65535], [65535, 65535, 0]]).T)
tifffile.imwrite('palette.tif', pal_idx, photometric='palette', colormap=cmap, metadata=None)
grey = rng.integers(0, 255, (Y, X)).astype(np.uint8)
tifffile.imwrite('white.tif', grey, photometric='miniswhite', metadata=None)
cmyk = rng.integers(0, 255, (Y, X, 4)).astype(np.uint8)
tifffile.imwrite('cmyk.tif', cmyk, photometric='separated', metadata=None)
for name in ['palette.tif', 'white.tif']:
    out[name] = {'size': [X, Y], 'rgb': [int(c) for c in np.asarray(Image.open(name).convert('RGB'))[3, 4]], 'probe': [4, 3]}
c, m, y, k = (cmyk[3, 4].astype(np.float64) / 255)
out['cmyk.tif'] = {'size': [X, Y], 'rgb': [round(255 * (1 - c) * (1 - k)), round(255 * (1 - m) * (1 - k)), round(255 * (1 - y) * (1 - k))], 'probe': [4, 3]}

# OME-TIFF RGB over time (T=2, Z=4, 3 samples per pixel; SizeC=3 counts the samples): frame 3 is t=1, sample 0
rgbt = rng.integers(0, 255, (2, Z, Y, X, 3)).astype(np.uint8)
tifffile.imwrite('rgb_time.ome.tif', rgbt, ome=True, photometric='rgb', metadata={'axes': 'TZYXS'})
record('rgb_time.ome.tif', rgbt[1, :, :, :, 0], [1, 1, 1], 'px', frame=3)

# OME-TIFF with units per axis: x and y in nm, z in micrometres (spacing in nm)
units = rng.integers(0, 255, (Z, Y, X)).astype(np.uint8)
tifffile.imwrite('units.ome.tif', units, ome=True, metadata={'axes': 'ZYX', 'PhysicalSizeX': 500, 'PhysicalSizeXUnit': 'nm',
                                                             'PhysicalSizeY': 500, 'PhysicalSizeYUnit': 'nm', 'PhysicalSizeZ': 2, 'PhysicalSizeZUnit': 'µm'})
record('units.ome.tif', units, [500, 500, 2000], 'nm')

# numbered RGB slices: the volume is one sample of the pixels; the test reads green (fieldIndex 1)
os.makedirs('slices_rgb', exist_ok=True)
slrgb = rng.integers(0, 255, (Z, Y, X, 3)).astype(np.uint8)
for k in range(Z):
    tifffile.imwrite('slices_rgb/slice_%03d.tif' % (k + 1), slrgb[k], photometric='rgb', metadata=None)
record('slices_rgb', slrgb[:, :, :, 1], [1, 1, 1], 'px', frame=1)

json.dump(out, open('expect.json', 'w'), indent=1)
print({k: v['size'] for k, v in out.items()})
