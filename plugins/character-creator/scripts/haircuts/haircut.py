"""A haircut for the face model from a mesh of hair in sheets (cards), as games use them.

    FACE_WORK=... python3 haircut.py <mesh.obj> <out> [strands] [mm lower]

The texture of such a mesh runs along the hair: each strand follows a line of the same u, from triangle to triangle. Writes <out>.cut: for
each strand the triangle of the head that it grows on, and POINTS places, in the space of the head at rest. The strands are in a random
order: the first half of them is the same haircut, for phones.
"""
import json, os, sys
import numpy as np
from scipy.spatial import cKDTree

POINTS = 14
UNIT = .1  # of MakeHuman: decimetres


def head():
    """The face model at rest: places, normals and triangles"""
    folder = os.path.join(os.environ['FACE_WORK'], 'base', '')
    info = json.load(open(folder + 'model.json'))
    h = np.array(info['position']['min']) + np.fromfile(folder + 'position.bin', np.uint16).reshape(-1, 3) / 65535 * np.array(info['position']['size'])
    f = np.fromfile(folder + 'index.bin', np.uint32).reshape(-1, 3).astype(int)
    n, faces = np.zeros_like(h), np.cross(h[f[:, 1]] - h[f[:, 0]], h[f[:, 2]] - h[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], faces)
    return h, n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-20), f, np.array(info['eyes']['24'])[:, 1].mean()


def read_obj(path):
    v, t, corners = [], [], []
    for line in open(path, errors='ignore'):
        a = line.split()
        if not a: continue
        if a[0] == 'v': v.append(a[1:4])
        elif a[0] == 'vt': t.append(a[1:3])
        elif a[0] == 'f':
            c = [tuple(int(x) for x in q.split('/')[:2]) for q in a[1:]]
            corners += [(c[0], c[k], c[k + 1]) for k in range(1, len(c) - 1)]
    corners = np.array(corners) - 1
    return np.array(v, float) * UNIT, np.array(t, float), corners[:, :, 0], corners[:, :, 1]


def neighbours(ids, of=None):
    """For each side of each triangle 3 * triangle + side of the one beside it, or -1. `of`: only the sides that have none there"""
    open_, out = {}, np.full(ids.shape, -1)
    for f in range(len(ids)):
        for k in range(3):
            if of is not None and of[f, k] >= 0: continue
            e = tuple(sorted((ids[f, k], ids[f, (k + 1) % 3])))
            o = open_.pop(e, None)
            if o is None: open_[e] = (f, k)
            else: out[f, k], out[o] = 3 * o[0] + o[1], 3 * f + k
    return out


def trace(v, uv, tv, tt, count, random):
    """Strands from places all over the mesh, to both ends of it"""
    u = uv[:, 0][tt]
    beside = neighbours(tt)
    # over a cut in the texture a strand goes on where the sheet does
    _, same = np.unique(np.round(v, 5), axis=0, return_inverse=True)
    same = same.reshape(-1)[tv]
    over = neighbours(same, beside).tolist()
    corner, area = v[tv], np.linalg.norm(np.cross(v[tv[:, 1]] - v[tv[:, 0]], v[tv[:, 2]] - v[tv[:, 0]]), axis=1)
    U, B, S, C = u.tolist(), beside.tolist(), same.tolist(), corner.tolist()

    def across(f, k, q):
        a, b = U[f][k], U[f][(k + 1) % 3]
        s = (q - a) / (b - a) if b != a else .5
        return s, [x + s * (y - x) for x, y in zip(C[f][k], C[f][(k + 1) % 3])]

    def leaves(f, q, came): return next((m for m in range(3) if m != came and (U[f][m] - q) * (U[f][(m + 1) % 3] - q) <= 0), -1)

    def walk(f, k, q):
        points = []
        for _ in range(400):
            s, p = across(f, k, q)
            points.append(p)
            to, cut = B[f][k], False
            if to < 0:
                to, cut = over[f][k], True
                if to < 0 or len(points) < 2: break
            g, j = divmod(to, 3)
            if cut:
                t = s if S[g][j] == S[f][k] else 1 - s
                q = U[g][j] + t * (U[g][(j + 1) % 3] - U[g][j])
            m = leaves(g, q, j)
            if m < 0: break
            if cut:  # only when it goes on the same way
                d, e = np.subtract(across(g, m, q)[1], points[-1]), np.subtract(points[-1], points[-2])
                if d @ e < .5 * np.sqrt((d @ d) * (e @ e)): break
            f, k = g, m
        return points

    strands, tries = [], 0
    while len(strands) < count and tries < 12 * count:
        some = random.choice(len(tv), 4096, p=area / area.sum())
        at = (u[some] * random.dirichlet((1, 1, 1), 4096)).sum(1)
        for f, q in zip(some.tolist(), at.tolist()):
            tries += 1
            sides = [k for k in range(3) if (U[f][k] - q) * (U[f][(k + 1) % 3] - q) < 0]
            if len(sides) == 2: strands.append(np.array(walk(f, sides[0], q)[::-1] + walk(f, sides[1], q)))
    length = np.array([np.linalg.norm(np.diff(s, axis=0), axis=1).sum() for s in strands])
    # a long one was met more often
    keep = (random.random(len(length)) < np.percentile(length, 30) / np.maximum(length, 1e-9)) & (length > .02)
    return [s for s, k in zip(strands, keep) if k]


def evenly(strands, n):
    """Each with n points, as far from each other"""
    out = np.zeros((len(strands), n, 3))
    for i, s in enumerate(strands):
        way = np.r_[0, np.cumsum(np.linalg.norm(np.diff(s, axis=0), axis=1))]
        for k in range(3): out[i, :, k] = np.interp(np.linspace(0, way[-1], n), way, s[:, k])
    return out


def main(path, out, count=45000, lower=0):
    random = np.random.default_rng(5)
    H, N, F, eyes = head()
    top = H[:, 1].max()
    # the scalp: above the forehead, down to the ears and the neck behind
    scalp = H[:, 1] > np.interp(H[:, 2], [-.06, -.02, .03, .075], [eyes - .045, eyes - .01, eyes + .03, eyes + .048])
    Hs, Ns, tree = H[scalp], N[scalp], cKDTree(H[scalp])
    v, uv, tv, tt = read_obj(path)
    P = evenly(trace(v, uv, tv, tt, count, random), POINTS)

    # onto the head: top on top, then what lies on the scalp comes to the scalp, by its size and its place
    high = np.percentile(v[:, 1], 99.5)
    z, zs = v[v[:, 1] > high - .09][:, 2], Hs[Hs[:, 1] > top - .09][:, 2]
    P += [0, top + .012 - high, (zs.min() + zs.max()) / 2 - (np.percentile(z, 2) + np.percentile(z, 98)) / 2]
    P[..., 0] -= (np.percentile(P[..., 0], 1) + np.percentile(P[..., 0], 99)) / 2
    for _ in range(25):
        q = P[P[..., 1] > top - .1]
        q = q[random.choice(len(q), 4000)]
        i = tree.query(q)[1]
        off = ((q - Hs[i]) * Ns[i]).sum(1)
        low = off < np.percentile(off, 40)
        a, b = q[low], Hs[i[low]] + .004 * Ns[i[low]]
        ma, mb = a.mean(0), b.mean(0)
        P = (P - ma) * np.clip(((a - ma) * (b - mb)).sum() / ((a - ma) ** 2).sum(), .98, 1.02) + ma + (mb - ma) * [0, 1, 1]

    # what lies on the scalp is not always what the head is like: by hand, mm
    P[..., 1] -= lower / 1000

    # the root is the end that is nearer to the scalp, or higher. It goes to the skin, and the start of the strand with it
    first, last = tree.query(P[:, 0])[0] - .25 * P[:, 0, 1], tree.query(P[:, -1])[0] - .25 * P[:, -1, 1]
    P[last < first] = P[last < first][:, ::-1]
    d, i = tree.query(P[:, 0])
    P, root = P[d < .045], Hs[i[d < .045]]
    P += np.exp(-np.arange(POINTS) / (.1 * POINTS))[None, :, None] * (root[:, None] - P[:, :1])
    # a sheet is thin: strands lie some way in or out of it
    t = np.linspace(0, 1, POINTS)[None, :, None]
    P += (random.normal(0, .0022, (len(P), 1, 3)) + random.normal(0, .0012, (len(P), 1, 3)) * t) * np.minimum(1, 4 * t)

    # and not in the head
    everything = cKDTree(H)
    for _ in range(3):
        flat = P.reshape(-1, 3)
        d, i = everything.query(flat)
        off = ((flat - H[i]) * N[i]).sum(1)
        inside = (off < .0025) & (d < .03)
        inside[::POINTS] = False
        flat[inside] += (.0028 - off[inside])[:, None] * N[i[inside]]

    random.shuffle(P)
    used, triangle = np.unique(F), np.zeros(len(H), np.uint32)
    triangle[F.ravel()] = np.repeat(np.arange(len(F)), 3)
    low, size = P.reshape(-1, 3).min(0), np.ptp(P.reshape(-1, 3), 0)
    with open(out + '.cut', 'wb') as f:
        # read by readHaircut() in src/face/haircut.ts
        np.array([0x54554348, 1, len(P), POINTS], np.uint32).tofile(f)
        np.r_[low, size].astype(np.float32).tofile(f)
        triangle[used[cKDTree(H[used]).query(P[:, 0])[1]]].tofile(f)
        np.round((P - low) / size * 65535).astype(np.uint16).tofile(f)
    print(out, len(P), 'strands')


if __name__ == '__main__': main(*sys.argv[1:3], *map(int, sys.argv[3:5]))
