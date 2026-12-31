"""check.py <fit.npz> <image> [number of the picture in a fit to several]: the fitted head over the picture, and how far its landmarks are"""
import sys, numpy as np
from PIL import Image, ImageDraw
from gnm.shape import gnm_numpy
from scipy.spatial.transform import Rotation as R
d = np.load(sys.argv[1]); im = Image.open(sys.argv[2]).convert('RGB'); F = int(sys.argv[3]) if len(sys.argv) > 3 else 0; at = lambda a: a[0, min(F, a.shape[1] - 1), 0]; v = lambda k: at(d[k + '.value'])
g = gnm_numpy.GNM.from_custom_file('gnm_head.npz')
X = np.asarray(g(identity=v('p.gnm.identity').astype(np.float32), expression=v('p.gnm.expression').astype(np.float32), rotations=v('p.gnm.rotations').astype(np.float32), translation=v('p.gnm.translation').astype(np.float32)))
C = (X - v('p.camera.position')) @ R.from_rotvec(v('p.camera.rotation')).as_matrix().T
best = None
for sy in (1, -1):
    for sz in (1, -1):
        z = C[:, 2] * sz; p = np.c_[C[:, 0] / z, sy * C[:, 1] / z] * v('p.camera.focal_length') + v('p.camera.principal_point')
        e = np.abs(p[d['o.landmarks.correspondences.indices']] - at(d['o.landmarks.points'])).max(1) if d['o.landmarks.correspondences.indices'].max() < len(p) else np.array([1e9])
        if z.min() > 0 and (best is None or np.median(e) < np.median(best[1])): best = p, e, z, (sy, sz)
p, e, z, s = best; L = at(d['o.landmarks.points']); eyes = np.linalg.norm(p[X[:, 0].argmin()] - p[X[:, 0].argmax()])
print(sys.argv[2], 'landmarks off, px: median %.2f, 90%% %.2f; head %.0f px wide' % (np.median(e), np.percentile(e, 90), eyes), 'signs', s, 'focal', v('p.camera.focal_length').round())
T = g.triangles; a, b, c = p[T[:, 0]], p[T[:, 1]], p[T[:, 2]]; n = np.cross(C[T[:, 1]] - C[T[:, 0]], C[T[:, 2]] - C[T[:, 0]]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; view = -(C[T].mean(1)); view /= np.linalg.norm(view, axis=1, keepdims=True); f = (n * view).sum(1); f = f if (f > 0).sum() > (f < 0).sum() * .2 and True else -f
o = np.argsort(-z[T].mean(1)); clay = im.copy().convert('RGB'); D = ImageDraw.Draw(clay); light = np.array([.3, .6 * -s[0], -.7 * s[1]]); light = light / np.linalg.norm(light); sh = np.clip(np.abs(f), 0, 1)
for t in o:
    if f[t] > 0: k = int(60 + 180 * sh[t] ** .8); D.polygon([tuple(a[t]), tuple(b[t]), tuple(c[t])], fill=(k, k, int(k * .97)))
w, h = im.size; out = Image.new('RGB', (3 * w, h)); out.paste(im, (0, 0)); out.paste(Image.blend(im, clay, .5), (w, 0)); out.paste(clay, (2 * w, 0)); q = ImageDraw.Draw(out)
for x, y in L[::3]: q.ellipse([x + w - 2, y - 2, x + w + 2, y + 2], fill=(200, 255, 0))
out.thumbnail((1800, 900)); out.save(sys.argv[1].replace('.npz', f'-{F}.jpg' if len(sys.argv) > 3 else '.jpg'), quality=90); np.savez(sys.argv[1].replace('.npz', f'-{F}-mesh.npz' if len(sys.argv) > 3 else '-mesh.npz'), p=p, z=z, X=X, C=C, signs=s)
