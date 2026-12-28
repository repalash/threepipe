# the four maps of an age from a bake: python3 skinmaps.py <bake folder> <out folder> color|normal|rest
import sys, os, numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
S=os.path.join(os.environ['FACE_WORK'],''); B,o=S+sys.argv[1]+'/',S+sys.argv[2]+'/'; os.makedirs(o,exist_ok=True)
def smooth(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
I=lambda n,s=None:(lambda im: im if s is None else im.resize((s,s),Image.BOX))(Image.open(B+n+'.png'))
u=lambda x: np.round(np.clip(x,0,1)*255).astype(np.uint8); which=sys.argv[3]
if which=='color': c=(np.asarray(I('color_rgb').convert('RGB'))/255.).astype(np.float32)**2.2; c=np.where(c<.0031308,12.92*c,1.055*c**(1/2.4)-.055); Image.fromarray(u(c)).save(o+'color.avif',quality=88,subsampling='4:4:4',speed=7)
if which=='normal': t=(np.asarray(I('slope_rgb').convert('RGB'))[...,:2]/255.-.50196).astype(np.float32)*4; l=1/np.sqrt(1+(t**2).sum(-1)); Image.fromarray(u(np.dstack([-t[...,0]*l,-t[...,1]*l,l])*.5+.5)).save(o+'normal.avif',quality=90,subsampling='4:4:4',speed=7)
if which=='rest':
    r=np.asarray(I('rough_rgb',2048).convert('RGB'))/255.; film=np.asarray(I('rough_a',2048).convert('L'))/255.; sp=np.asarray(I('slope_a',2048).convert('L'))/255.; ca=np.asarray(I('color_a',2048).convert('L'))/255.
    a=.92*np.sqrt(r[...,0]*r[...,1]); oil=r[...,2]; y=.5*smooth(oil,.1,.9); nar=np.sqrt(a*(.92-.27*y)); wide=np.sqrt(np.minimum(a+.16,.7)); sh=(.34+.3*oil)*(1-y)+.8*y; sh=sh*(1-film)+.95*film; hl=.5*.7*(.8+.4*oil)*sp*2
    Image.fromarray(np.dstack([u(ca),u(wide),u(1-sh),u(hl)]),'RGBA').save(o+'detail.avif',quality=88,subsampling='4:4:4',speed=7); Image.fromarray(u(nar)).convert('RGB').save(o+'narrow.avif',quality=88,speed=7)
