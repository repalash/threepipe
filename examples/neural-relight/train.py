"""Bake a diffuse test scene and jointly fit a lightmap and its GLSL decoder."""
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn

OUT = Path(__file__).parent / "bake"
SIZE = 96
# Center and radius. The three planes are floor, back and left wall.
BALLS = [[-.83, .89, -.38, .89], [.92, .58, .19, .58], [-.06, .31, 1.04, .31]]
COLORS = [[.64, .56, .46], [.69, .62, .52], [.69, .15, .055],
          [.85, .82, .72], [.035, .29, .28], [.77, .19, .05]]
SUN = [1.1, .98, .81]
TRAIN = np.linspace(-1, 1, 33, dtype=np.float32)
TEST = np.array([-.71875, .15625, .71875], dtype=np.float32)


def surfaces(size, centers=False):
    """Uniform UV grids in the same orientation as PlaneGeometry and SphereGeometry."""
    axis = (np.arange(size, dtype=np.float32) + .5) / size if centers else np.linspace(0, 1, size, dtype=np.float32)
    u, v = np.meshgrid(axis, axis)
    u, v = u.ravel(), v.ravel()
    z = u * 0
    points = [np.stack(p, 1) for p in ((6*u-3, z, 2-4*v), (6*u-3, 3*v, z-2), (z-3, 3*v, 2-4*u))]
    normals = [z[:, None] + n for n in np.eye(3, dtype=np.float32)[[1, 2, 0]]]
    areas = [z + a for a in (24, 18, 12)]
    phi, theta = 2*np.pi*u, np.pi*(1-v)
    n = np.stack([-np.cos(phi)*np.sin(theta), np.cos(theta), np.sin(phi)*np.sin(theta)], 1)
    for x, y, depth, radius in BALLS:
        points.append(n * radius + np.array([x, y, depth], np.float32))
        normals.append(n)
        areas.append(2*np.pi**2 * radius**2 * np.sin(theta))
    return (np.concatenate(points), np.concatenate(normals), np.concatenate(areas)/size**2,
            np.repeat(np.arange(len(points)), size**2))


def direct(p, n, ids, times):
    # Sample a strip light in slope space. Only the center direction enters N dot L.
    slopes = 1.5*times + np.linspace(-.155, .155, 17, dtype=np.float32)[:, None]
    x, y, z = p.T[:, :, None]
    visibility = np.zeros((len(p), len(times)), np.float32)
    for slope in slopes:
        distance = (x+3) / np.maximum(-slope, 1e-6)
        blocked = (slope < 0) & (y + distance < 3) & (z + .65*distance < 2) & (ids[:, None] != 2)
        for i, (cx, cy, cz, r) in enumerate(BALLS):
            dot = (cx-x)*slope + (cy-y) + (cz-z)*.65
            delta = (cx-x)**2 + (cy-y)**2 + (cz-z)**2 - r*r
            blocked |= (ids[:, None] != i+3) & (dot > 0) & (dot**2 > delta*(slope**2+1+.65**2))
        visibility += ~blocked
    light = np.stack([times*1.5, np.ones_like(times), np.full_like(times, .65)])
    light /= np.linalg.norm(light, axis=0)
    return visibility / len(slopes), np.maximum(0, n @ light)


def form_factors(p, n, patches):
    """Diffuse patch quadrature with finite footprint regularization near contact."""
    q, normal, area, _ = patches
    delta = q[None, :, :] - p[:, None, :]
    d2 = np.maximum(1e-8, np.einsum('ijk,ijk->ij', delta, delta))
    a = np.maximum(0, np.einsum('ijk,ik->ij', delta, n))
    b = np.maximum(0, -np.einsum('ijk,jk->ij', delta, normal))
    f = (a*b/d2) * area / (np.pi*d2 + area)
    for x, y, z, r in BALLS:
        c = np.array([x, y, z], np.float32) - p
        proj = np.einsum('ijk,ik->ij', delta, c)
        hit = (proj > 0) & (proj < d2) & (proj**2 > d2*((c*c).sum(1)[:, None]-r*r+1e-5))
        f[hit] = 0
    return f / np.maximum(1, f.sum(1, keepdims=True))


def bake(times):
    # Reuse geometry across all lights. Iterate radiosity on coarse patches,
    # then gather at the full resolution of the six UV charts.
    patches = surfaces(16, centers=True)
    p, n, _, ids = patches
    f = form_factors(p, n, patches)
    sun = np.array(SUN, np.float32)
    sky = np.array([.135, .17, .22], np.float32)
    albedo = np.array(COLORS, np.float32)[ids, None]
    vis, cosine = direct(p, n, ids, times)
    base = (vis*cosine)[..., None]*sun + (1-f.sum(1))[:, None, None]*sky
    outgoing = albedo * base
    for _ in range(2):
        outgoing = albedo * (base + (f @ outgoing.reshape(len(f), -1)).reshape(base.shape))

    p, n, _, ids = surfaces(SIZE)
    vis, cosine = direct(p, n, ids, times)
    bounce = []
    for part in np.array_split(np.arange(len(p)), 96):
        f = form_factors(p[part], n[part], patches)
        incoming = (f @ outgoing.reshape(len(f.T), -1)).reshape(len(part), len(times), 3)
        bounce.append(incoming + (1-f.sum(1))[:, None, None]*sky)
    return torch.from_numpy(np.concatenate([vis[..., None], np.concatenate(bounce)], 2)), cosine, ids


def light(t):
    return torch.stack([t, t*t, torch.sin(t*torch.pi), torch.cos(t*torch.pi)], -1)


def fit(target):
    # Initialize the eight surface features only from training angles.
    x = target.flatten(1)
    x = x - x.mean(0)
    _, axes = torch.linalg.eigh(x.T @ x)
    code = x @ axes[:, -8:]
    code = nn.Parameter((code / (4*code.std(0)+1e-6)).clamp(-.9, .9))
    model = nn.Sequential(nn.Linear(12, 24), nn.Softsign(), nn.Linear(24, 24),
                          nn.Softsign(), nn.Linear(24, 4), nn.Sigmoid())
    optimizer = torch.optim.Adam([{'params': model.parameters()}, {'params': [code]}], lr=.008)
    lights = light(torch.from_numpy(TRAIN))
    for step in range(5000):
        if step in (3400, 4500):
            for group in optimizer.param_groups:
                group['lr'] *= .3
        i = torch.randint(len(code), (4096,))
        j = torch.randint(len(lights), i.shape)
        # Add half a quantization step of noise to tolerate RGBA8 storage.
        features = code[i] + (torch.rand(len(i), 8)-.5) * (2/255)
        pred = model(torch.cat([features, lights[j]], 1))
        error = pred - target[i, j]
        loss = error[:, 0].square().mean() + 10*error[:, 1:].square().mean()
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
        with torch.no_grad():
            code.clamp_(-1, 1)
        if step % 1000 == 0:
            print(step, loss.item(), flush=True)
    # Refine one code against all 33 targets at once. This also corrects rarely
    # sampled shadow boundaries without changing the shared decoder.
    model.requires_grad_(False)
    for chunk, batch in zip(code.detach().split(1024), target.split(1024)):
        values = chunk.clone().requires_grad_()
        refine = torch.optim.Adam([values], lr=.003)
        for step in range(25):
            xy = torch.cat([values[:, None].expand(-1, len(lights), -1),
                            lights.expand(len(batch), -1, -1)], 2)
            diff = model(xy) - batch
            loss = diff[..., 0].square().mean() + 10*diff[..., 1:].square().mean()
            refine.zero_grad()
            loss.backward()
            refine.step()
            with torch.no_grad():
                values.clamp_(-1, 1)
                if step == 19:
                    refine.param_groups[0]['lr'] = .0008
        chunk.copy_(values.detach())
    return model, code.detach()


def main():
    OUT.mkdir(exist_ok=True)
    torch.set_num_threads(1)
    torch.manual_seed(37)
    target, cosine, ids = bake(np.concatenate([TRAIN, TEST]))
    print('Baked', target.shape, flush=True)
    model, code = fit(target[:, :len(TRAIN)])
    packed = ((code+1)*127.5).round().byte()
    ref = target[:, len(TRAIN):]
    with torch.no_grad():
        pred = torch.stack([model(torch.cat([packed.float()/127.5-1, l.expand(len(code), -1)], 1))
                            for l in light(torch.from_numpy(TEST))], 1)
    error = (pred-ref).numpy()
    rgb = (error[:, :, 1:] + error[:, :, :1]*cosine[:, len(TRAIN):, None]*SUN) * np.array(COLORS)[ids, None]
    mae = np.abs(rgb).mean((0, 2))
    print('Held-out linear RGB MAE', mae, 'RMSE', np.sqrt((rgb**2).mean()), 'max', np.abs(rgb).max())
    print('P99', np.quantile(np.abs(rgb), .99), 'worst (chart, v, u, light, channel)',
          np.unravel_index(np.abs(rgb).argmax(), (len(COLORS), SIZE, SIZE, len(TEST), 3)))
    # Each test direction is midway between two training directions.
    right = np.searchsorted(TRAIN, TEST)
    linear = (.5*(target[:, right-1]+target[:, right])-ref).numpy()
    baseline = (linear[:, :, 1:]+linear[:, :, :1]*cosine[:, len(TRAIN):, None]*SUN)*np.array(COLORS)[ids, None]
    print('Linear interpolation MAE', np.abs(baseline).mean(), 'RMSE', np.sqrt((baseline**2).mean()))
    for count in (2, 5, 9, 33):
        # Quantize the baseline to the same bytes per chart as each feature map.
        samples = np.linspace(0, len(TRAIN)-1, count, dtype=int)
        data = (target[:, samples] * 255).round() / 255
        t = (TEST+1) * (count-1)/2
        i = t.astype(int)
        delta = data[:, i].numpy()*(1-t+i)[None, :, None] + data[:, i+1].numpy()*(t-i)[None, :, None] - ref.numpy()
        err = (delta[:, :, 1:]+delta[:, :, :1]*cosine[:, len(TRAIN):, None]*SUN)*np.array(COLORS)[ids, None]
        print(count, 'RGBA8 lightmaps MAE', np.abs(err).mean(), 'RMSE', np.sqrt((err**2).mean()))
    layers = [dict(weights=m.weight.detach().flatten().tolist(), biases=m.bias.detach().tolist(),
                   activation='sigmoid' if m.out_features == 4 else 'softsign')
              for m in model if isinstance(m, nn.Linear)]
    meta = dict(size=SIZE, colors=COLORS, balls=BALLS, sun=SUN, angles=TEST.tolist(),
                mae=mae.tolist(), network=dict(inputs=12, layers=layers))
    (OUT / 'model.json').write_text(json.dumps(meta, separators=(',', ':')) + '\n')
    with (OUT / 'maps.bin').open('wb') as out:
        for group in [packed[:, :4], packed[:, 4:], *(ref*255).round().byte().unbind(1)]:
            out.write(group.contiguous().numpy().tobytes())


if __name__ == '__main__':
    main()
