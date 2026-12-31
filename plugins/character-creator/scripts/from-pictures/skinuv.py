"""skinuv.py <out.png> <fit-mesh.npz:image> ...: the skin of a fitted head as a texture in GNM's UVs, from its pictures, without their light"""
import sys, numpy as np, time
from PIL import Image
import cv2
N = 2048; t0 = time.time()
g = np.load('gnm_head.npz'); T = g['triangles']; UV = g['triangle_uvs'].astype(float); names = [str(x) for x in g['vertex_group_names']]; G = lambda n: g['vertex_groups'][names.index(n)] > .5
skin = G('skin')[T].all(1); T, UV = T[skin], UV[skin]
middle = np.zeros((N, N), np.uint8); [cv2.fillConvexPoly(middle, np.round(np.c_[UV[t, :, 0] * N, (1 - UV[t, :, 1]) * N]).astype(np.int32), 1) for t in np.flatnonzero(G('hockey_mask')[T].all(1))]; middle = cv2.erode(cv2.morphologyEx(middle, cv2.MORPH_CLOSE, np.ones((151, 151))), np.ones((110, 110))) > 0
# each texel: its triangle and its place in it. The top of the picture is v = 1
def raster(pts, size, values, depth=None):
    out = np.zeros((size[1], size[0], values.shape[2]), np.float32); mask = np.zeros((size[1], size[0]), bool); zb = np.full((size[1], size[0]), np.inf, np.float32)
    lo = np.floor(pts.min(1)).astype(int); hi = np.ceil(pts.max(1)).astype(int)
    for t in range(len(pts)):
        x0, y0 = max(lo[t, 0], 0), max(lo[t, 1], 0); x1, y1 = min(hi[t, 0] + 1, size[0]), min(hi[t, 1] + 1, size[1])
        if x0 >= x1 or y0 >= y1: continue
        a, b, c = pts[t]; d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-9: continue
        X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
        u = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d; v = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d; w = 1 - u - v; m = (u >= -.02) & (v >= -.02) & (w >= -.02)
        if depth is not None:
            z = u * depth[t, 0] + v * depth[t, 1] + w * depth[t, 2]; m &= z < zb[y0:y1, x0:x1]; zb[y0:y1, x0:x1][m] = z[m]
        val = u[..., None] * values[t, 0] + v[..., None] * values[t, 1] + w[..., None] * values[t, 2]; out[y0:y1, x0:x1][m] = val[m]; mask[y0:y1, x0:x1] |= m
    return out, mask, zb
uv = np.c_[UV[..., 0:1] * N, (1 - UV[..., 1:2]) * N].reshape(-1, 3, 2) if UV.ndim == 3 else None
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - .055)
total = np.zeros((N, N, 3)); weight = np.zeros((N, N))
for a in sys.argv[2:]:
    f, im = a.split(':'); d = np.load(f); I = np.asarray(Image.open(im).convert('RGB')).astype(np.float32) / 255; H, W = I.shape[:2]
    p, C, X = d['p'], d['C'], d['X']; n = np.zeros_like(X); fn = np.cross(X[T[:, 1]] - X[T[:, 0]], X[T[:, 2]] - X[T[:, 0]]); [np.add.at(n, T[:, k], fn) for k in range(3)]; n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    view = -C / np.linalg.norm(C, axis=1, keepdims=True); cn = np.zeros_like(C); fc = np.cross(C[T[:, 1]] - C[T[:, 0]], C[T[:, 2]] - C[T[:, 0]]); [np.add.at(cn, T[:, k], fc) for k in range(3)]; cn /= np.linalg.norm(cn, axis=1, keepdims=True) + 1e-12; face = (cn * view).sum(1); 
    tip = G('nose_region') if 'nose_region' in names else np.ones(len(X), bool); face *= np.sign(face[tip].mean()); cn *= np.sign((cn * view).sum(1)[tip].mean())
    _, _, zb = raster(p[T], (W, H), np.zeros((len(T), 3, 1)), d['z'][T])
    att = np.concatenate([p, d['z'][:, None], face[:, None], cn], 1).astype(np.float32); tex, mask, _ = raster(uv, (N, N), att[T])
    x, y, z, fa, nn = tex[..., 0], tex[..., 1], tex[..., 2], tex[..., 3], tex[..., 4:7]
    col = lin(cv2.remap(I, x, y, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT).clip(0, 1)); near = cv2.remap(np.where(np.isinf(zb), 9, zb).astype(np.float32), x, y, cv2.INTER_NEAREST, borderMode=cv2.BORDER_CONSTANT, borderValue=9)
    seen = mask & (z < near + .006) & (x > 2) & (y > 2) & (x < W - 3) & (y < H - 3); w = seen * np.clip((fa - .25) / .5, 0, 1) ** 1.5
    print(im, 'texels seen %.2f of the skin' % (seen.sum() / mask.sum()), '%.0f s' % (time.time() - t0)); all_ = mask
    sat = (col.max(2) - col.min(2)) / (col.max(2) + 1e-4); y_ = col @ [.2126, .7152, .0722]; hair = cv2.dilate(((sat < .5) & (y_ > .12)).astype(np.uint8), np.ones((9, 9))) > 0; hair &= cv2.GaussianBlur(hair.astype(np.float32), (0, 0), 12) > .5; w = w * ~(hair & ~middle)
    total += col * w[..., None]; weight += w
np.savez('skinuv-tmp.npz', col=(total / np.maximum(weight, 1e-6)[..., None]).astype(np.float32), w=np.minimum(weight, 1).astype(np.float32), nn=nn.astype(np.float32), mask=all_)
Image.fromarray((srgb(total / np.maximum(weight, 1e-6)[..., None]).clip(0, 1) * 255 * (weight > .02)[..., None]).astype(np.uint8)).save(sys.argv[1])
