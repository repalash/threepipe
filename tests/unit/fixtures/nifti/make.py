# Makes the NIfTI test files with nibabel: pip install nibabel, then python3 make.py in this folder.
# expect.json is what nibabel reads from each file: the reference for tests/unit/volume-nifti.test.ts.
import json
import nibabel as nib
import numpy as np

rng = np.random.default_rng(1)
out = {}


def record(name):
    im = nib.load(name)
    d = np.asarray(im.dataobj, dtype=np.float64)  # scaled by scl_slope and scl_inter
    if d.ndim > 3:
        d = d.reshape(d.shape[:3] + (-1,))[..., 1 if 'frame' in name else 0]
    out[name] = {'shape': list(im.shape[:3]), 'affine': np.asarray(im.affine)[:3].tolist(), 'min': float(d.min()),
                 'max': float(d.max()), 'v': float(d[3, 2, 1]), 'idx': 3 + 2 * im.shape[0] + 1 * im.shape[0] * im.shape[1]}


def save(name, img):
    nib.save(img, name)
    record(name)


# 1) qform only (LPS-like axes), int16 with a slope and an intercept, big endian
a = np.diag([-1.2, -1.0, 2.0, 1.0])
a[:3, 3] = [10, 20, -30]
im = nib.Nifti1Image(rng.integers(0, 4000, (6, 5, 4)).astype('i2'), None)
im.set_qform(a, code=1)
im.set_sform(None, code=0)
im.header.set_slope_inter(1, -1024)
nib.save(im, 'q_lps_be.nii')
# nibabel writes this machine's byte order: write the big endian file by hand (header, no extension, data)
src = nib.load('q_lps_be.nii')
bh = src.header.as_byteswapped('>')
bh['vox_offset'] = 352
bh['scl_slope'] = 1  # nibabel moves the scaling off the header it loads
bh['scl_inter'] = -1024
raw = np.asarray(src.dataobj.get_unscaled()).astype('>i2').tobytes(order='F')
open('q_lps_be.nii', 'wb').write(bh.binaryblock + b'\0' * 4 + raw)
record('q_lps_be.nii')

# 2) sform only, oblique and mirrored (det < 0), float32, gzip
th = 0.3
R = np.array([[np.cos(th), -np.sin(th), 0], [np.sin(th), np.cos(th), 0], [0, 0, 1]])
A = np.eye(4)
A[:3, :3] = R @ np.diag([0.5, 0.7, -0.9])
A[:3, 3] = [1, 2, 3]
im = nib.Nifti1Image(rng.random((6, 5, 4)).astype('f4'), A)
im.set_qform(None, code=0)
im.set_sform(A, code=2)
save('s_oblique_mirror.nii.gz', im)

# 3) NIfTI-2, 4D, uint16: frame 1 is read
save('n2_4d_frame.nii', nib.Nifti2Image(rng.integers(0, 60000, (6, 5, 4, 3)).astype('u2'), np.diag([2, 2, 2, 1])))

# 4) a label map
im = nib.Nifti1Image(rng.integers(0, 5, (6, 5, 4)).astype('u1'), np.eye(4))
im.header.set_intent('label')
save('labels.nii', im)

json.dump(out, open('expect.json', 'w'), indent=1)
