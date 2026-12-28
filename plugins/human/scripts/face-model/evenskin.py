"""Takes out of the baked skin maps what belongs to one portrait and not to skin: patches of colour on one side only, a seam at
the back of the head where the left and the right edge of the maps meet, and relief that is stronger on the forehead than elsewhere.
evenskin.py <folder with skin24, skin58, skin90> <out>. The UV map is the same on both sides: u and 1 - u."""
import sys,os
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
def blur(x,s): # wide blurs on a small copy; the back of the head goes on over the edge
    k=2**max(0,int(np.log2(s/5))); h,w=x.shape; y=x.reshape(h//k,k,w//k,k).mean((1,3)); y=gaussian_filter(y,s/k,mode=('nearest','wrap')); return y if k==1 else np.asarray(Image.fromarray(y.astype(np.float32)).resize((w,h),3))
def ball(size,u,v,ru,rv):
    y,x=np.mgrid[0:size,0:size].astype(np.float32)/size; return np.exp(-.5*(((x-u)/ru)**2+((y-v)/rv)**2)**2)
def color(src,dst):
    c=np.asarray(Image.open(src).convert('RGB')).astype(np.float32)/255; n=len(c); lin=np.log(np.maximum(c,.01)**2.2)
    back=np.abs(c-c[int(.02*n),int(.1*n)]).max(-1)<.03; back[n//6:]=False; edge=np.argmin(back[:n//5],0); lin=np.where(back[...,None],lin[np.minimum(edge+4,n-1),np.arange(n)][None],lin) # around the neck: its colour, for the blurs
    keep=np.maximum.reduce([ball(n,.398,.675,.044,.023),ball(n,.602,.675,.044,.023),ball(n,.5,.475,.10,.05)]) # eyes and lips
    keep=np.maximum(keep,np.clip((.10-np.mgrid[0:n,0:n][0]/n)/.02,0,1)*(np.abs(np.mgrid[0:n,0:n][1]/n-.5)<.17)) # inside of the mouth
    out=np.empty_like(c); near=np.stack([blur(lin[...,i],36) for i in range(3)],-1); wide=np.stack([blur(lin[...,i],300) for i in range(3)],-1); wide=(wide+wide[:,::-1])/2
    # of the two sides the one that is less of a patch counts more
    off=np.linalg.norm(near-wide,axis=-1); w=np.exp(-(off/.10)**2)+1e-3; w=blur(w,40); a=w/(w+w[:,::-1]); both=near*a[...,None]+near[:,::-1]*(1-a[...,None])
    # and what is a patch on both sides gets weaker
    d=both-wide; s=np.linalg.norm(d,axis=-1,keepdims=True); both=wide+d*(.16*np.tanh(s/.16)/np.maximum(s,1e-6))
    fine=lin-near; other=fine[:,::-1]; b=np.clip((off-off[:,::-1]-.10)/.15,0,1); b=blur(b,20)[...,None]; fine=fine*(1-b)+other*b
    r=both+fine; k=keep[...,None]; r=r*(1-k)+lin*k; out=np.exp(r/2.2); Image.fromarray((out*255+.5).clip(0,255).astype(np.uint8)).save(dst,quality=82,speed=6)
    e=lambda z:np.abs(z[400:,20:80].mean(1)-z[400:,-80:-20].mean(1)).max()*255; return 'color '+src[-18:]+' seam %.0f -> %.0f of 255'%(e(c),e(out))
def normal(src,dst,most):
    c=np.asarray(Image.open(src).convert('RGB')).astype(np.float32)/127.5-1; n=len(c); f=np.stack([c[...,i]-blur(c[...,i],24) for i in (0,1)],-1); r=np.sqrt(np.maximum(blur((f**2).sum(-1),60),1e-8)); rough=np.minimum(1,most/r); keep=np.maximum(ball(n,.395,.675,.06,.04),ball(n,.605,.675,.06,.04)); g=rough*(1-keep)+keep
    c[...,:2]=c[...,:2]-f+f*g[...,None]; c[...,2]=np.sqrt(np.maximum(1-(c[...,:2]**2).sum(-1),.01)); Image.fromarray(((c+1)*127.5+.5).clip(0,255).astype(np.uint8)).save(dst,quality=88,speed=6,subsampling='4:4:4'); return 'normal %s relief of the forehead %.2f -> %.2f'%(src[-19:],r[n*3//4,n//2],r[n*3//4,n//2]*g[n*3//4,n//2])
if __name__=='__main__':
    a,b=sys.argv[1:3]; J=[]
    with ProcessPoolExecutor(3) as ex:
        for age,most in ((24,.15),(58,.20),(90,.24)):
            os.makedirs(f'{b}/skin{age}',exist_ok=True); J+=[ex.submit(color,f'{a}/skin{age}/color.avif',f'{b}/skin{age}/color.avif'),ex.submit(normal,f'{a}/skin{age}/normal.avif',f'{b}/skin{age}/normal.avif',most)]
        for j in J: print(j.result(),flush=True)
