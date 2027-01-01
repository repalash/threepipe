"""Slices for the game: <name>.webp (colour with cut-out, linear light / RANGE in sRGB), <name>_d.webp (depth in the slice, red;
water green; leaves blue). python pack.py <in prefix> <out dir>"""
import sys, os, json, numpy as np, OpenEXR
from PIL import Image
from scipy.ndimage import distance_transform_edt as EDT, gaussian_filter as G, binary_erosion, zoom
src, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True); man = json.load(open(src+'.json')); RANGE = 3.0
enc = lambda c: np.where(c<=.0031308,12.92*c,1.055*np.maximum(c,1e-9)**(1/2.4)-.055)
k = next(i for i,s in enumerate(man['slices']) if s['name']=='f'); man['slices'].insert(k,dict(man['slices'][k],name='n',soft=True))   # the front slice in two: leaves, and the rest
def pack(s):
    f = f"{src}_{'f' if s['name']=='n' else s['name']}.exr"
    if not os.path.exists(f): return
    ch = {k: np.asarray(c.pixels).astype(np.float32) for p in OpenEXR.File(f).parts for k, c in p.channels.items()}
    k = next(k for k in ch if 'combined' in k.lower()); c = ch[k] if ch[k].ndim==3 else np.stack([ch[k.rsplit('.',1)[0]+'.'+x] for x in 'RGBA'],-1)
    one = lambda q: (lambda v: v if v.ndim==2 else v[...,0])(next(v for n, v in ch.items() if q(n.lower())))
    z = one(lambda n: 'depth' in n); ix = one(lambda n: 'index' in n); a = np.clip(c[...,3],0,1); rgb = c[...,:3]/np.maximum(a,1e-3)[...,None]
    solid = (a>.6)&(z<1e5); d = np.clip((z-s['dist']-s['near'])/(s['far']-s['near']),0,1)
    i = EDT(~solid, return_distances=False, return_indices=True); rgb, d = rgb[tuple(i)], d[tuple(i)]          # colour and depth run on past the cut
    y = s['y']+(s['near']+d*(s['far']-s['near']))                                                               # metres from the road
    X = np.linspace(s['x0'],s['x1'],s['w'])[None]; V = np.linspace(s['v1'],s['v0'],s['h'])[:,None]
    m = 1-np.exp(-np.maximum(y-6,0)*.0125); g = np.exp(-(((X-17)/22)**2+((V-16)/13)**2))*np.clip(y/40,0,1)
    rgb = rgb*(1-m[...,None])+(np.array([.12,.144,.092])+g[...,None]*np.array([.3,.28,.21]))*m[...,None]
    rgb = rgb+np.array([.0075,.009,.0055])                  # the veil of the lens and the air: no shadow is black
    if s['name']=='h':                                       # behind the last trees: the mist, whole
        far = np.array([.12,.144,.092])+g[...,None]*np.array([.3,.28,.21]); k = a[...,None]; rgb = np.where(k>0,rgb,far)*k+far*(1-k); a = np.ones_like(a); d = np.where(solid,d,1.)
    leaf = (ix==2)&solid
    if s['name']=='f':                                       # the stream and its stones, as if the leaves before them were not there
        q = EDT(leaf, return_distances=False, return_indices=True); rgb, a, d = rgb[tuple(q)], a[tuple(q)], d[tuple(q)]; r = .3*s['w']/(s['x1']-s['x0']); lw = np.clip(G(leaf.astype(np.float32),.1*s['w']/(s['x1']-s['x0']))*2-.6,0,1)[...,None]; rgb = rgb*(1-lw)+np.stack([G(rgb[...,i],r) for i in range(3)],-1)*lw
    if s['name']=='n':                                       # only those leaves, out of the lens's focus, soft edges and all
        r = .085*s['w']/(s['x1']-s['x0']); al = leaf.astype(np.float32); ab = G(al,r); rgb = np.stack([G(rgb[...,i]*al,r) for i in range(3)],-1)/np.maximum(ab,1e-3)[...,None]; a = ab; solid = leaf
    img = np.clip(enc(np.clip(rgb/RANGE,0,1)),0,1); Image.fromarray((np.dstack([img,a])*255+.5).astype(np.uint8)).save(f"{out}/{s['name']}.webp",quality=86,method=4,exact=True)
    w, l = G((ix==1).astype(np.float32),1.2), G((ix==2).astype(np.float32),1.5); ppm = s['w']/(s['x1']-s['x0'])
    # the shape: calm over leaves and moss (a picture pulled over jagged depth smears), true where the ground and the log are
    wgt = solid.astype(np.float32); blur = lambda r: G(d*wgt+1e-4*d,r*ppm)/(G(wgt,r*ppm)+1e-4)
    calm = blur(3. if s['name']=='n' else .9); fine = blur(.22); lf = np.clip(G((ix==2).astype(np.float32),.25*ppm)*2.2,0,1); edge = np.clip(np.abs(fine-calm)*(s['far']-s['near'])/1.2,0,1)
    k_ = np.maximum(lf, edge*(1-np.clip(w*2,0,1))) if s['name']!='b' else lf
    dd = np.dstack([fine*(1-k_)+calm*k_,w,l]); Image.fromarray((dd*255+.5).astype(np.uint8)).resize((s['w']//2,s['h']//2),Image.BILINEAR).save(f"{out}/{s['name']}_d.webp",quality=92,method=4)
    print(s['name'],s['w'],s['h'],'opaque %.0f%%'%(100*solid.mean()),os.path.getsize(f"{out}/{s['name']}.webp")//1024,'kB')
if __name__ == '__main__':
    from multiprocessing import Pool
    with Pool(3) as p: p.map(pack, man['slices'], chunksize=1)
    man['range'] = RANGE; man['slices'] = [s for s in man['slices'] if os.path.exists(f"{out}/{s['name']}.webp")]; json.dump(man,open(out+'/stage.json','w'))
