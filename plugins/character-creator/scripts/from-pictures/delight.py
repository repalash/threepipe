"""delight.py <out.jpg>: from skinuv-tmp.npz to a skin picture: without the light, whole, with even tone where no picture sees the skin"""
import os, sys, numpy as np, cv2
from PIL import Image
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - .055)
z = np.load('skinuv-tmp.npz'); col, w, n, mask = z['col'].astype(np.float64), z['w'].astype(np.float64), z['nn'].astype(np.float64), z['mask']; N = len(w)
g = np.load('gnm_head.npz'); names = [str(x) for x in g['vertex_group_names']]; T, UV = g['triangles'], g['triangle_uvs'].astype(float); sk = (g['vertex_groups'][names.index('skin')] > .5)[T].all(1)
def paint(*groups):
    v = np.max([g['vertex_groups'][names.index(k)] for k in groups], 0); m = np.zeros((N, N), np.float32)
    for t in np.flatnonzero(sk & (v[T].mean(1) > .5)): cv2.fillConvexPoly(m, np.round(np.c_[UV[t, :, 0] * N, (1 - UV[t, :, 1]) * N]).astype(np.int32), 1.)
    return m
face, lips, brows, ears = paint('hockey_mask', 'nose_region', 'forehead_region', 'left_orbital_region', 'right_orbital_region', 'left_infraorbital_region', 'right_infraorbital_region', 'left_zygomatic_region', 'right_zygomatic_region', 'left_cheek_region', 'right_cheek_region', 'upper_lip_region', 'lower_lip_region', 'chin_region', 'left_brow_region', 'right_brow_region', 'middle_brow_region', 'left_temple_region', 'right_temple_region'), paint('upper_lip', 'lower_lip'), paint('left_brow_region', 'right_brow_region'), paint('ears')
Y = col @ [.2126, .7152, .0722]; sat = (col.max(2) - col.min(2)) / (col.max(2) + 1e-4)
tone = np.median(col[(face > 0) & (w > .5) & (lips == 0) & (brows == 0)], 0); print('tone', tone.round(3))
hair = (sat < .45 * np.median(sat[(face > 0) & (w > .5)])) & (Y > 1.1 * tone @ [.2126, .7152, .0722]); hair = cv2.dilate(cv2.morphologyEx(hair.astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5))), np.ones((25, 25)))
middle = cv2.erode(cv2.morphologyEx((face > 0).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((151, 151))), np.ones((130, 130))); hair = hair * (1 - middle) # there it is shine
brows = cv2.dilate(brows * (cv2.GaussianBlur(Y, (0, 0), 3) < .45 * tone @ [.2126, .7152, .0722]).astype(np.float32), np.ones((9, 9))) # only the hair itself
region = cv2.dilate(np.maximum(face, 0), np.ones((61, 61))) * (1 - cv2.dilate(ears, np.ones((9, 9)))) # the face and a bit around it
# the brows of the picture say where brows grow (`brows.mask`), and leave the skin
if os.environ.get('BROWS'):
    dark = np.clip((.62 - cv2.GaussianBlur(Y, (0, 0), 4) / (tone @ [.2126, .7152, .0722])) / .35, 0, 1) * (cv2.dilate(brows, np.ones((25, 25))) > 0) * (w > .02); kept = np.zeros_like(dark) # the largest piece on each side, and not the shade that goes down beside the nose
    for side in (slice(0, N // 2), slice(N // 2, N)):
        d = dark[:, side]; k, lab_, st, _ = cv2.connectedComponentsWithStats((d > .15).astype(np.uint8)); big = lab_ == 1 + st[1:, 4].argmax(); top = np.where(big.any(0), big.argmax(0), N); down = np.arange(N)[:, None] - top[None]; kept[:, side] = d * big * (down < 46)
    kept = np.sqrt(kept * kept[:, ::-1]) # what both sides have
    all_dark, dark = dark, cv2.GaussianBlur(kept, (0, 0), 4); Image.fromarray((255 * dark.clip(0, 1)).astype(np.uint8)).save(os.environ['BROWS']); w = w * (cv2.dilate(((kept if os.environ.get('KEEP') else all_dark) > .06).astype(np.uint8), np.ones((15, 15))) == 0); brows = brows * 0
# the lashes of the picture lie on the skin around the eyes: ours are strands. The edge of the lids, and what is dark a bit around
hole = np.zeros((N, N), np.uint8); eyes_ = paint('eye_sockets'); seen = cv2.erode(cv2.morphologyEx((face > 0).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((181, 181))), np.ones((25, 25))); hole = cv2.morphologyEx(((face == 0) | (eyes_ > 0)).astype(np.uint8) * seen, cv2.MORPH_OPEN, np.ones((41, 41)))
rim = cv2.morphologyEx((eyes_ > 0).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9))); outline, _ = cv2.findContours(rim, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); rim = cv2.drawContours(np.zeros((N, N), np.uint8), outline, -1, 1, -1)
ell = lambda a, b=None: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (a, b or a))
# KEEP: the fit lies on the picture so well that the crease, the line of the lashes, the corners and the lower lid can stay as they are in it
KEEP = float(os.environ.get('KEEP') or 0); edge_of = KEEP * cv2.GaussianBlur(cv2.dilate(rim, ell(136, 116)).astype(np.float64), (0, 0), 13)[..., None]
# those that stand out beside the outer corner
far_out = np.zeros((N, N), np.uint8)
for c in outline:
    x, y, a, b = cv2.boundingRect(c)
    if a > 40: far_out[y - 45:y + b + 25, (x - 95 if x < N / 2 else x + a + 12):(x - 12 if x < N / 2 else x + a + 95)] = 1
Y = col @ [.2126, .7152, .0722]; lash = cv2.dilate((far_out * (cv2.GaussianBlur(Y, (0, 0), 2.5) < .55 * tone @ [.2126, .7152, .0722])).astype(np.uint8), ell(13)) 
lash = np.maximum(lash, cv2.dilate(rim, ell(64))); w = w * (lash == 0) if not KEEP else w * (w > .3)
use = w * (region > 0) * (hair == 0); use = cv2.erode(use, np.ones((7, 7)))
fit = (use > .25) & (lips == 0) & (brows == 0)
def soft(x, m, s): return cv2.GaussianBlur(x * (m[..., None] if x.ndim == 3 else m), (0, 0), s) / np.maximum(cv2.GaussianBlur(m, (0, 0), s)[..., None] if x.ndim == 3 else cv2.GaussianBlur(m, (0, 0), s), 1e-4)
m = (use > .02).astype(np.float64); logc = np.log(np.maximum(col, 1e-4)); plain = m * (1 - lips) * (1 - brows)
# the light on a face is soft: large changes of brightness are its light, not its skin. Changes of colour are skin, more of them stay
low = soft(logc, plain, 60); mean = np.median(logc[fit], 0); d = low - mean; grey = d.mean(2, keepdims=True); keep = cv2.GaussianBlur(np.maximum(lips, brows).astype(np.float64), (0, 0), 5)[..., None]
flat = logc - (.8 * grey + .85 * (d - grey)) * (1 - .5 * edge_of)
# and what is as large as a cheek or the hollow of an eye
small = soft(flat, plain, 24); e = small - np.median(small[fit], 0); flat = flat - .85 * e * (1 - keep) * (1 - .85 * edge_of)
# all that is wider than some pores becomes one tone: skin varies there too, but a picture with light in it does not say how
EVEN = float(os.environ.get('EVEN', '.9')); tone_ = np.median(flat[fit], 0); wide = soft(flat, plain, 11); flat = flat - EVEN * (wide - tone_) * (1 - keep) * (1 - .85 * edge_of)
# shine, and the dark of small folds: not much more than what is around
near = soft(flat, plain, 9); e = (flat - near).mean(2, keepdims=True); flat = flat - (np.maximum(e - .06, 0) * .75 + np.minimum(e + .2, 0) * .4) * (1 - keep) * (1 - .7 * edge_of)
# the shine of lips
lip = np.maximum(lips, 0).astype(np.float64); red = soft(flat, lip * m, 40); shine = np.maximum((flat - red).mean(2, keepdims=True) - (.2 if KEEP else .12), 0); flat = flat - (.55 if KEEP else .8) * shine * cv2.GaussianBlur(lip, (0, 0), 3)[..., None]
flat = np.exp(flat)
# the rest: the tone goes on from the border, and ends in the usual one; with the fine grain of a face
base = np.median(flat[fit], 0); lf = np.log(np.maximum(flat, 1e-4)); inner = cv2.erode(m, np.ones((21, 21))) * (1 - keep[..., 0]); num, den = .02 * np.log(base)[None, None], np.full(m.shape, .02)[..., None]
for s_ in (12, 40, 110): num = num + soft(lf, inner, s_) * np.minimum(cv2.GaussianBlur(inner, (0, 0), s_), 1)[..., None] / s_ * 12; den = den + np.minimum(cv2.GaussianBlur(inner, (0, 0), s_), 1)[..., None] / s_ * 12
rng = np.random.default_rng(2); grain = sum(a * cv2.resize(rng.normal(size=(N // s, N // s)), (N, N), interpolation=cv2.INTER_CUBIC) for s, a in ((2, .035), (8, .02), (64, .03), (256, .03))); rest = num / den + grain[..., None]
# far in from the outer border, but close to the mouth, the eyes and the nostrils
whole = cv2.morphologyEx(np.pad(m, 200), cv2.MORPH_CLOSE, np.ones((181, 181)))[200:-200, 200:-200]; ed = (cv2.GaussianBlur(cv2.erode(whole, np.ones((41, 41))), (0, 0), 14) * cv2.GaussianBlur(cv2.erode(m, np.ones((5, 5))), (0, 0), 2.5))[..., None]; out = np.exp(lf * ed + rest * (1 - ed))
# between the lips: the inside of a lip, darker and redder, where the picture shows a dark line or nothing
mouth = cv2.morphologyEx((lips > 0).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((91, 91))); lt = np.median(flat[(lips > 0) & (m > 0)], 0); dark = (flat.mean(2) < (.12 if KEEP else .55) * lt.mean()) | (m == 0); inner_ = cv2.GaussianBlur(cv2.dilate((mouth * dark).astype(np.uint8), np.ones((3, 3) if KEEP else (9, 9))).astype(np.float64) * mouth, (0, 0), 4)[..., None]; out = np.exp(np.log(np.maximum(out, 1e-4)) * (1 - inner_) + np.log(lt * [.72, .6, .62]) * inner_)
# SIDE: the eye of one side for both (`left` in the texture), when a part of the other one is not seen
if KEEP and os.environ.get('SIDE'):
    half_ = np.zeros((N, N, 1)); half_[:, (slice(N // 2, N) if os.environ['SIDE'] == 'left' else slice(0, N // 2))] = 1; area = np.clip(cv2.GaussianBlur(cv2.dilate(np.maximum(rim, rim[:, ::-1]), ell(150, 130)).astype(np.float64), (0, 0), 11), 0, 1)[..., None] * half_; out = out * (1 - area) + out[:, ::-1] * area
# the edge of the lids: a line of lashes on the upper one, stronger to the outside, a thin one below, and the wet corner at the nose. On the
# head of GNM the eye ends where the white does: what one sees of it further on is skin
yy, xx = np.mgrid[0:N, 0:N].astype(np.float64); make = float(os.environ.get('LINE', '0'))
for c in outline:
    x, y, a, b = cv2.boundingRect(c)
    if a < 40 or not make: continue
    P = c[:, 0].astype(float); nose = 1 if x < N / 2 else -1; inn, outer = P[(nose * P[:, 0]).argmax()], P[(nose * P[:, 0]).argmin()]; one = cv2.drawContours(np.zeros((N, N), np.uint8), [c], -1, 1, -1)
    far = cv2.distanceTransform(1 - one, cv2.DIST_L2, 5); t = np.clip((xx - inn[0]) / (outer[0] - inn[0]), -.3, 1.4); mid = inn[1] + (outer[1] - inn[1]) * t; up = 1 / (1 + np.exp((yy - mid) / 5)); near_ = (t > -.05) & (t < 1.15)
    # how wide the line is, px: 4 are 1 mm
    wide_ = up * (3 + 11 * np.clip(t, 0, 1) ** 1.5) + (1 - up) * (2.5 + 4 * np.clip(t, 0, 1) ** 2); ink = np.clip(1.5 - far / wide_, 0, 1) * near_ * (.95 * up + .55 * (1 - up))
    # the wet corner: a drop that ends 4 mm further in, with a dark edge
    dx, dy = nose * (xx - inn[0]) / 21, (yy - inn[1] - 3) / (9 * np.clip(1 - .8 * nose * (xx - inn[0]) / 21, .05, 1.6)); drop = np.clip(1.6 - 1.6 * np.abs(dy) ** 2, 0, 1) * (dx > -.35) * np.clip((1 - dx) * 6, 0, 1); rim_ = np.clip(1.35 - np.abs(np.abs(dy) - 1.15) / .4, 0, 1) * (dx > -.2) * np.clip((1.12 - dx) * 6, 0, 1)
    for mask_, tint, much in ((ink, [.010, .006, .005], make), (rim_, [.03, .012, .008], 0 if KEEP else .75 * make), (drop, [.15, .055, .042], 0 if KEEP else .9 * make)): k_ = cv2.GaussianBlur(mask_, (0, 0), 1.3)[..., None] * much; out = out * (1 - k_) + np.array(tint) * k_
out = out * np.array([float(x) for x in os.environ.get('TIMES', '1,1,1').split(',')]) # how much lighter, so that it looks like the picture in our light
Image.fromarray((srgb(out).clip(0, 1) * 255).astype(np.uint8)).save(sys.argv[1], quality=95); print('base sRGB', (srgb(base) * 255).round())
