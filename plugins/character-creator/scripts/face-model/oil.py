# maps with more oil on the nose, the forehead and the chin, and no light through the nostrils, for examples/human-face:
# python3 oil.py <folder of the person> <data24 or data58> <out folder>
import sys, os, numpy as np
from lib import *
from PIL import Image, ImageDraw, ImageFilter
a,d,o=sys.argv[1:4]; os.makedirs(o,exist_ok=True); os.makedirs(o.replace('/better/','/better/half/'),exist_ok=True)
R=load(d,'region',np.uint8); reg=meta(d)['regions']; is_=lambda *k:np.isin(R,[reg.index(x) for x in k]); uv=load(d,'uv').reshape(-1,2); F=load(d,'index',np.uint32).reshape(-1,3).astype(int); P=load(d,'position').reshape(-1,3).astype(float)
tip=P[is_('burunucu')].mean(0); near=lambda c,s:np.exp(-.5*(np.linalg.norm(P-c,axis=1)/s)**2); v=np.clip(near(tip+[0,.002,.004],.012)+.35*near(P[is_('alin')].mean(0),.026)+.3*near(P[is_('cene')].mean(0),.010),0,1)*~is_('dudak','agizici','burunici')*.75
N=2048; im=Image.new('L',(N,N)); dr=ImageDraw.Draw(im); m=(v[F].mean(1)*255).astype(int)
for t,k in zip(F,m):
    if k>1: dr.polygon([tuple(uv[i]*N) for i in t],fill=int(k),outline=int(k))
g=np.asarray(im.filter(ImageFilter.GaussianBlur(5))).astype(float)/255; rng=np.random.default_rng(3); n=np.asarray(Image.fromarray((rng.random((64,64))*255).astype(np.uint8)).resize((N,N),Image.BICUBIC)).astype(float)/255; g=g*(.75+.5*n)
D=np.asarray(Image.open(a+'/detail.avif')).astype(float); D[...,3]=np.minimum(255,D[...,3]*(1+1.1*g)); D[...,2]*=1-.45*g; w=np.asarray(Image.open(a+'/narrow.avif').convert('RGB')).astype(float)*(1-.3*g)[...,None]; u=lambda x:np.clip(np.round(x),0,255).astype(np.uint8)
for f,x,mode in (('detail',D,'RGBA'),('narrow',w,'RGB')):
    i=Image.fromarray(u(x),mode); i.save(f'{o}/{f}.avif',quality=88,subsampling='4:4:4',speed=6); i.resize((N//2,N//2),Image.BOX).save(f"{o.replace('/better/','/better/half/')}/{f}.avif",quality=90,subsampling='4:4:4',speed=6)
t=np.fromfile(a+'/thickness.bin',np.uint16); t[is_('burunici')]=np.maximum(t[is_('burunici')],14000); t.tofile(o+'/thickness.bin'); print(o,'nostrils',is_('burunici').sum(),'oil',g.max().round(2))
