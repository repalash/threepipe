import os
import numpy as np, trimesh
from PIL import Image
D=os.path.join(os.environ['FACE_WORK'],'lincoln','')
PITCH={'mills':22,'volk':14}
def mesh(n):
    s=trimesh.load(D+n+'.glb'); g=s.to_geometry(); V=np.asarray(g.vertices,float); 
    a=np.radians(PITCH[n]); c,q=np.cos(a),np.sin(a); V=V@np.array([[1,0,0],[0,c,-q],[0,q,c]]).T
    V-= (V.min(0)+V.max(0))/2; return V,np.asarray(g.faces)
def splat(V,F,size=900,mm=300,n=6000000,light=(-.4,.5,.8),seed=0):
    """front view along +z: shading, depth and place of what is seen"""
    a,b,c=V[F[:,0]],V[F[:,1]],V[F[:,2]]; N=np.cross(b-a,c-a); A=np.linalg.norm(N,axis=1); N/=np.maximum(A,1e-12)[:,None]; rng=np.random.default_rng(seed); t=rng.choice(len(F),n,p=A/A.sum()); r=np.sqrt(rng.random(n)); s=rng.random(n); P=a[t]*(1-r)[:,None]+b[t]*(r*(1-s))[:,None]+c[t]*(r*s)[:,None]

    k=size/mm; x=((P[:,0]+mm/2)*k).astype(int); y=((mm/2-P[:,1])*k).astype(int); ok=(x>=0)&(x<size)&(y>=0)&(y<size)&(N[t][:,2]>-.2); x,y,P,t=x[ok],y[ok],P[ok],t[ok]; o=np.argsort(P[:,2]); im=np.full((size,size),.12); pos=np.full((size,size,3),np.nan); l=np.array(light)/np.linalg.norm(light); sh=.25+.75*np.maximum(N[t]@l,0); im[y[o],x[o]]=sh[o]; pos[y[o],x[o]]=P[o]; return im,pos
if __name__=='__main__':
    w=Image.new('L',(1800,900))
    for i,n in enumerate(('mills','volk')):
        V,F=mesh(n); im,_=splat(V,F); w.paste(Image.fromarray((im*255).clip(0,255).astype(np.uint8)),(900*i,0))
    w.save(D+'mv.jpg')
