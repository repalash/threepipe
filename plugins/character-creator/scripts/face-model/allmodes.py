"""All of GNM's numbers for a head in the model, after base.py: the first 100 modes stay as they are, the others follow them.

People from GNM's sampler need few of them. A face that was fitted to a picture needs all: with 100, 1.3 mm of it are lost.
"""
import json
import numpy as np
from lib import *
B = S + 'base/'
info = json.load(open(B + 'model.json'))
Y, Rm, sc, XT = registered()
z, lay = np.load(S + 'basis.npz'), np.load(S + 'lay.npz')
heads = [i for i, n in enumerate(str(x) for x in g['identity_names']) if n.startswith('head')]
count, n, old = len(heads), info['modes']['vertices'], info['modes']['count']
if old == count: raise SystemExit('the model has them all')

def power(p):
    w, v = np.linalg.eigh(z['C'] + 1e-4 * np.eye(count))
    return (v * np.maximum(w, 1e-12) ** p) @ v.T

# as in base.py: white in how people differ, then the largest movements first
from shape import B as low
moved = np.einsum('nm,nvc->mvc', power(.5), low)
_, q = np.linalg.eigh(np.einsum('avc,bvc->ab', moved, moved))
q = q[:, ::-1]
cage = np.einsum('nvk,jk->nvj', IB[heads][:, lay['SK']], Rm * 1.) * sc @ lay['r'].T * float(lay['k'])
full = np.einsum('nm,nvc->mvc', power(.5) @ q, cage)
was = np.fromfile(B + 'modes.bin', np.int8).reshape(old, n, 3) / 127. * np.array(info['modes']['scale'])[:, None, None]
sign = np.ones(count)
sign[:old] = np.sign((full[:old] * was).sum((1, 2)))
full *= sign[:, None, None]
print('the first %d are as before, mm: %.3f' % (old, np.abs(full[:old] - was).max() * 1e3))
to = (power(-.5) @ q * sign).T  # from GNM's numbers, less their mean

scale = np.abs(full).reshape(count, -1).max(1)
np.round(full / scale[:, None, None] * 127).astype(np.int8).tofile(B + 'modes.bin')
info['modes'].update(count=count, scale=scale.tolist())
start = to @ (np.load(S + 'fit24.npz')['x'] - z['mean'])
print('the man of the mesh as before: %.3f' % np.abs(start[:old] - info['start']).max())
info['start'] = info['start'] + start[old:].tolist()
s = np.load(S + 'sliders.npz')
np.round((to @ s['D']).T, 4).astype(np.float32).tofile(B + 'sliders.bin')

# the last layer of the sampler, in modes
d = np.load(GNM + 'gnm/shape/data/semantic_sampler/identity_decoder_model.npz')
last = len(d['activations']) - 1
parts, layers = [], []
for i in range(last + 1):
    k, b = d['kernel_%d' % i], d['bias_%d' % i]
    if i == last: k, b = k[:, heads] @ to.T, to @ (b[heads] - z['mean'])
    layers.append([int(k.shape[0]), int(k.shape[1])])
    parts += [k.astype(np.float16).ravel(), b.astype(np.float16).ravel()]
print('layers', layers, 'before', info['decoder']['layers'])
np.concatenate(parts).tofile(B + 'decoder.bin')
info['decoder']['layers'] = layers
np.savez(S + 'tomodes.npz', to=to, mean=z['mean'], heads=heads)
json.dump(info, open(B + 'model.json', 'w'))
