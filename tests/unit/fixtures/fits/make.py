# Makes the FITS test files with astropy: pip install astropy numpy, then python3 make.py in this folder.
# expect.json: what astropy reads (scaled values; undefined values as NaN) at a position (x, y, z), the size, the
# smallest defined value and the number of undefined values: the reference for tests/unit/volume-fits.test.ts.
import json
import numpy as np
from astropy.io import fits

rng = np.random.default_rng(5)
out = {}
X, Y, Z = 12, 10, 4


def record(name, frame=0, hdu=None):
    with fits.open(name) as f:
        h = hdu if hdu is not None else next(i for i, x in enumerate(f) if x.data is not None and x.data.ndim >= 2)
        d = np.asarray(f[h].data, dtype=np.float64)  # scaled, BLANK as NaN
    while d.ndim > 3:
        d = d.reshape((-1,) + d.shape[-3:])[frame]
    finite = d[np.isfinite(d)]
    out[name] = {'size': [d.shape[2], d.shape[1], d.shape[0]], 'frame': frame, 'probe': [4, 3, 2], 'v': float(d[2, 3, 4]),
                 'min': float(finite.min()), 'max': float(finite.max()), 'blanks': int((~np.isfinite(d)).sum())}


# 16-bit with BSCALE and BZERO and BLANK
raw = rng.integers(-3000, 3000, (Z, Y, X)).astype(np.int16)
raw[0, 0, :3] = -32768
hdu = fits.PrimaryHDU(raw)
hdu.header['BSCALE'] = 0.5
hdu.header['BZERO'] = 100.0
hdu.header['BLANK'] = -32768
hdu.header['OBJECT'] = 'Test cube'
hdu.writeto('scaled16.fits', overwrite=True, output_verify='silentfix')
record('scaled16.fits')

# unsigned 16-bit (BZERO 32768)
fits.PrimaryHDU(rng.integers(0, 65535, (Z, Y, X)).astype(np.uint16)).writeto('uint16.fits', overwrite=True)
record('uint16.fits')

# float32 cube with NaNs in an IMAGE extension after an empty primary HDU, gzip compressed
cube = rng.normal(0, 1, (Z, Y, X)).astype(np.float32)
cube[1, 2, 3] = np.nan
cube[3, :, 0] = np.nan
fits.HDUList([fits.PrimaryHDU(), fits.ImageHDU(cube, name='SCI')]).writeto('ext_nan.fits.gz', overwrite=True)
record('ext_nan.fits.gz')

# float64, 4 axes (2 Stokes parameters): the second
fits.PrimaryHDU(rng.random((2, Z, Y, X))).writeto('stokes64.fits', overwrite=True)
record('stokes64.fits', frame=1)

# 32 and 64-bit integers, 8-bit
fits.PrimaryHDU(rng.integers(-100000, 100000, (Z, Y, X)).astype(np.int32)).writeto('int32.fits', overwrite=True)
record('int32.fits')
fits.PrimaryHDU(rng.integers(-10**12, 10**12, (Z, Y, X)).astype(np.int64)).writeto('int64.fits', overwrite=True)
record('int64.fits')
fits.PrimaryHDU(rng.integers(0, 255, (Z, Y, X)).astype(np.uint8)).writeto('uint8.fits', overwrite=True)
record('uint8.fits')

# an empty primary HDU, an ASCII table (it has 2 axes too), then the image: the image is read
img = rng.random((Z, Y, X)).astype(np.float32)
cols = fits.ColDefs([fits.Column(name='name', format='A8', array=np.array(['abcdefgh'] * 6)), fits.Column(name='v', format='E12.4', array=np.arange(6.0))])
fits.HDUList([fits.PrimaryHDU(), fits.TableHDU.from_columns(cols), fits.ImageHDU(img)]).writeto('table_first.fits', overwrite=True)
record('table_first.fits', hdu=2)

json.dump(out, open('expect.json', 'w'), indent=1)
print({k: (v['size'], v['blanks']) for k, v in out.items()})
