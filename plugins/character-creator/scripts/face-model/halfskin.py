# 10: the maps of the skin at half the size, for phones: python3 halfskin.py <folder with *.avif> <out folder>
# A page on a phone may only use about 1 GB, and its screen does not show more
import os, sys, numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
a,o=sys.argv[1],sys.argv[2]; os.makedirs(o,exist_ok=True)
for f in ('color','normal','detail','narrow'):
    im=Image.open(f'{a}/{f}.avif'); im.load(); v=np.asarray(im).astype(np.float32); h,w=v.shape[0]//2,v.shape[1]//2; mean=lambda x:x.reshape(h,2,w,2,-1).mean((1,3))
    if f=='normal': n=mean(v[...,:3]/127.5-1); v=(n/np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1e-6)+1)*127.5
    elif f=='color': c=v[...,:3]/255; c=mean(np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)); v=255*np.where(c<.0031308,12.92*c,1.055*c**(1/2.4)-.055)
    else: v=mean(v)
    v=np.clip(np.round(v),0,255).astype(np.uint8); mode='RGBA' if v.shape[-1]==4 else 'RGB'; Image.fromarray(v,mode).save(f'{o}/{f}.avif',quality=90,subsampling='4:4:4',speed=6); print(f,im.size,'->',(w,h),os.path.getsize(f'{o}/{f}.avif')//1000,'KB',flush=True)
