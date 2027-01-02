"""Mist by depth, sun haze and the film look over a render. python grade.py in.exr out.jpg"""
import sys, numpy as np, OpenEXR
from PIL import Image
from scipy.ndimage import gaussian_filter as G
f = OpenEXR.File(sys.argv[1]); ch = {}
for p in f.parts:
    for k, c in p.channels.items(): ch[k] = np.asarray(c.pixels)
def get(s): return next(v for k, v in ch.items() if k.lower().endswith(s))
c = next((v for k, v in ch.items() if 'combined' in k.lower() and v.ndim==3), None)
if c is None: c = np.stack([next(v for k, v in ch.items() if 'combined' in k.lower() and k.endswith('.'+x)) for x in 'RGB'],-1)
c = c[...,:3].astype(float); z = next(v for k, v in ch.items() if 'mist' in k.lower()); z = (z if z.ndim==2 else z[...,0]).astype(float); h, w = z.shape
R = [float(q) for q in sys.argv[4].split(',')] if len(sys.argv)>4 else [0,1,0,1]; X, Y = np.meshgrid(np.linspace(R[0],R[1],w),np.linspace(1-R[3],1-R[2],h)); dist = z*100
m = 1-np.exp(-np.maximum(dist-8,0)*.0115); g = np.exp(-(((X-.86)/.34)**2+((Y-.08)/.5)**2)); mist = np.array([.15,.18,.115])*.8+g[...,None]*np.array([1.,.93,.7])*.3
m = np.where(dist>98,1,m); c = c*(1-m[...,None])+mist*m[...,None]
c = c+np.array([.0075,.009,.0055]); L = c.mean(-1,keepdims=True); c = c+.06*np.stack([G(np.minimum(c[...,i],6)*(c[...,i]>1),w/(R[1]-R[0])*.012) for i in range(3)],-1)*[1,.9,.7]
c *= float(sys.argv[3]) if len(sys.argv)>3 else 1.0
c = np.clip((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0,1); c = np.where(c<=.0031308,12.92*c,1.055*np.maximum(c,1e-9)**(1/2.4)-.055)
c = np.clip(c,0,1); c = c*.72+.28*(c*c*(3-2*c)); l = c.mean(-1,keepdims=True); c = np.clip((l+(c-l)*1.04)*[1.02,1,.95],0,1); v = 1-.22*((X-.5)**2+(Y-.5)**2)*2
Image.fromarray((c*v[...,None]*255).astype(np.uint8)).save(sys.argv[2],quality=93)
