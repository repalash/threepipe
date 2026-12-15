# Makes the MetaImage test files with ITK: pip install SimpleITK, then python3 make.py in this folder.
# expect.json is what ITK reads from each file (the voxel to LPS transform, values): the reference for
# tests/unit/volume-metaimage.test.ts.
import json
import numpy as np
import SimpleITK as sitk

rng = np.random.default_rng(2)
out = {}


def record(name, frame=0):
    im = sitk.ReadImage(name)
    a = sitk.GetArrayFromImage(im).astype(np.float64)  # z, y, x (, channel)
    if im.GetNumberOfComponentsPerPixel() > 1:
        a = a[..., frame]
    if im.GetDimension() == 4:
        a = a[frame]
    d = np.array(im.GetDirection()).reshape(im.GetDimension(), -1)[:3, :3]
    sp = np.array(im.GetSpacing())[:3]
    out[name] = {'shape': list(im.GetSize())[:3], 'frame': frame, 'lps': (d * sp).tolist(), 'origin': list(im.GetOrigin())[:3],
                 'min': float(a.min()), 'max': float(a.max()), 'v': float(a[1, 2, 3]), 'idx': 3 + 2 * im.GetSize()[0] + 1 * im.GetSize()[0] * im.GetSize()[1]}


# 1) oblique axes, int16, compressed .mha
im = sitk.GetImageFromArray(rng.integers(-1000, 2000, (4, 5, 6)).astype(np.int16))
im.SetSpacing((0.5, 0.7, 1.5))
im.SetOrigin((10, -20, 30))
th = 0.4
R = np.array([[np.cos(th), 0, np.sin(th)], [0, 1, 0], [-np.sin(th), 0, np.cos(th)]])
im.SetDirection(tuple(R.flatten()))
sitk.WriteImage(im, 'oblique_zip.mha', useCompression=True)
record('oblique_zip.mha')

# 2) float32 in a separate data file (.mhd + .raw), a mirrored grid
im = sitk.GetImageFromArray(rng.random((4, 5, 6)).astype(np.float32))
im.SetDirection((-1, 0, 0, 0, 1, 0, 0, 0, 1))
sitk.WriteImage(im, 'mirror.mhd')
record('mirror.mhd')

# 3) two channels (a vector image), channel 1 is read
im = sitk.GetImageFromArray(rng.integers(0, 255, (4, 5, 6, 2)).astype(np.uint8), isVector=True)
sitk.WriteImage(im, 'channels.mha')
record('channels.mha', 1)

# 4) text data (BinaryData = False), written by hand: SimpleITK writes binary only. int16 with negative values
a = rng.integers(-1000, 2000, (4, 5, 6)).astype(np.int16)
with open('ascii.mha', 'w') as f:
    f.write('ObjectType = Image\nNDims = 3\nBinaryData = False\nDimSize = 6 5 4\nElementSpacing = 1 1 2\n'
            'TransformMatrix = 1 0 0 0 1 0 0 0 1\nOffset = 1 2 3\nElementType = MET_SHORT\nElementDataFile = LOCAL\n')
    for z in range(4):
        for y in range(5):
            f.write(' '.join(str(v) for v in a[z, y]) + '\n')
record('ascii.mha')

# 5) compressed data in a separate file after a 100-byte prefix (HeaderSize), written by hand; ITK skips the prefix
# before inflating (SimpleITK 2.5 needs CompressedDataSize with it)
import zlib
a = rng.integers(0, 4000, (4, 5, 6)).astype(np.uint16)
z = zlib.compress(a.tobytes())
with open('prefixed.zraw', 'wb') as f:
    f.write(bytes(100) + z)
with open('prefixed.mhd', 'w') as f:
    f.write('ObjectType = Image\nNDims = 3\nBinaryData = True\nBinaryDataByteOrderMSB = False\nCompressedData = True\n'
            'DimSize = 6 5 4\nElementSpacing = 1 1 1\nTransformMatrix = 1 0 0 0 1 0 0 0 1\nOffset = 0 0 0\n'
            'ElementType = MET_USHORT\nCompressedDataSize = %d\nHeaderSize = 100\nElementDataFile = prefixed.zraw\n' % len(z))
record('prefixed.mhd')

# 6) LOCAL data with HeaderSize = -1: padding after the header, the image in the last bytes (written by hand)
a = rng.integers(0, 250, (4, 5, 6)).astype(np.uint8)
with open('tail.mha', 'wb') as f:
    f.write(b'ObjectType = Image\nNDims = 3\nBinaryData = True\nDimSize = 6 5 4\nElementSpacing = 1 1 1\n'
            b'TransformMatrix = 1 0 0 0 1 0 0 0 1\nOffset = 0 0 0\nElementType = MET_UCHAR\nHeaderSize = -1\nElementDataFile = LOCAL\n')
    f.write(bytes([255] * 37) + a.tobytes())
record('tail.mha')

json.dump(out, open('expect.json', 'w'), indent=1)
