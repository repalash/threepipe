# 9: the maps of the skin in the UVs of the new base: python3 baseskin.py places | python3 baseskin.py <age>
# Each texel finds its place on the detailed head and reads the old maps there. The relief is turned into the new axes
from lib import *
import cc, os, sys
from multiprocessing import Pool
from PIL import Image
from scipy.ndimage import distance_transform_edt, map_coordinates
from surface import Surface
Image.MAX_IMAGE_PIXELS=None
O=S+'base/'; OLD=os.path.join(os.environ['OLD'],''); SIZE=int(os.environ.get('SIZE','4096')); b=np.load(S+'base.npz'); q,uvq,F=b['q'],b['uvq'],b['F']
tq=np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]]); tuv=np.concatenate([uvq[:,[0,1,2]],uvq[:,[0,2,3]]])
PF=np.fromfile(OLD+'index.bin',np.uint32).reshape(-1,3).astype(int); PU=np.fromfile(OLD+'unique.bin',np.uint32); ouv=np.fromfile(OLD+'uv.bin',np.uint16).reshape(-1,2)/65535; P24=load('data24','position').reshape(-1,3).astype(float); PN=normals(P24,PU[PF])[PU]
def raster(uv,N):
    """triangle of each texel and the weights of its corners"""
    p=uv*N-.5; lo=np.floor(p.min(1)).astype(int); hi=np.ceil(p.max(1)).astype(int); size=(hi-lo+1).max(1); T_=np.full((N,N),-1,np.int32); B=np.zeros((N,N,2),np.float32); e1,e2=p[:,1]-p[:,0],p[:,2]-p[:,0]; det=e1[:,0]*e2[:,1]-e1[:,1]*e2[:,0]
    for s in np.unique(size):
        ids=np.flatnonzero((size==s)&(np.abs(det)>1e-9)); gy,gx=np.mgrid[0:s,0:s]
        for part in np.array_split(ids,max(1,len(ids)*s*s//4000000)):
            x=lo[part,0][:,None]+gx.ravel(); y=lo[part,1][:,None]+gy.ravel(); dx,dy=x-p[part,0,0][:,None],y-p[part,0,1][:,None]; u=(dx*e2[part,1][:,None]-dy*e2[part,0][:,None])/det[part][:,None]; v=(dy*e1[part,0][:,None]-dx*e1[part,1][:,None])/det[part][:,None]
            m=(u>=-1e-4)&(v>=-1e-4)&(u+v<=1.0001)&(x>=0)&(y>=0)&(x<N)&(y<N); k=np.repeat(part[:,None],s*s,1)[m]; T_[y[m],x[m]]=k; B[y[m],x[m],0]=u[m]; B[y[m],x[m],1]=v[m]
    return T_,B
def axes(p,uv,N):
    """as three.js has them for a normal map: along growing u and v, the longer one is 1"""
    e1,e2,d1,d2=p[1]-p[0],p[2]-p[0],uv[1]-uv[0],uv[2]-uv[0]; c1,c2=np.cross(e2,N),np.cross(N,e1); a=c1*d1[:,:1]+c2*d2[:,:1]; b_=c1*d1[:,1:]+c2*d2[:,1:]; det=np.maximum((a*a).sum(1),(b_*b_).sum(1)); s=np.where(det>0,1/np.sqrt(np.maximum(det,1e-30)),0)[:,None]; sg=np.sign((np.cross(e1,e2)*N).sum(1))[:,None]; return a*s*sg,b_*s*sg
def work(a):
    X,N,k=a; return SURF.at(X,N,k,k=8)
if __name__=='__main__' and sys.argv[1]=='places':
    T_,B=raster(tuv,SIZE); y,x=np.nonzero(T_>=0); t=T_[y,x]; w=np.c_[1-B[y,x].sum(1),B[y,x]]; print('texels',len(t),'share',(len(t)/SIZE**2).__round__(3),flush=True)
    FN=cc.normals(F,q); X=sum(w[:,[k]]*F[tq[t,k]] for k in range(3)); N=sum(w[:,[k]]*FN[tq[t,k]] for k in range(3)); N/=np.linalg.norm(N,axis=1,keepdims=True)
    M=cc.fine(np.load(S+'lay.npz')['Q'],len(np.load(S+'lay.npz')['SK']))[1]; SK=np.load(S+'lay.npz')['SK']; lab=lambda *k:np.asarray(M@np.max([grp(x_)[SK].astype(float) for x_ in k],0)).ravel()
    kf=np.where(lab('mouth_sock')>.5,2,np.where(lab('upper_lip','lower_lip')>.5,1,0)); R=load('data24','region',np.uint8); reg=meta('data24')['regions']; is_=lambda *k:np.isin(R,[reg.index(x_) for x_ in k]); kindp=np.zeros(len(P24),int); kindp[is_('dudak')]=1; kindp[is_('agizici')]=2; kindp[is_('burunici')]=3; ft=kindp[PF]; kt=np.where((ft==ft[:,:1]).all(1),ft[:,0],np.where((ft==1).any(1)&~(ft==2).any(1),0,ft.min(1)))
    # skin and lips meet softly: both may look at both
    kt=np.where(kt==1,0,kt); k=np.where(kf[tq[t,0]]==1,0,kf[tq[t,0]]); SURF=Surface(P24,PN,PF,kt)
    parts=np.array_split(np.arange(len(t)),160)
    with Pool(4) as pool: r=pool.map(work,[(X[p],N[p],k[p]) for p in parts],chunksize=1)
    ot=np.concatenate([a[0] for a in r]); ow=np.concatenate([a[1] for a in r]); print('off mm',(np.concatenate([a[2] for a in r]).mean()*1e3).round(3),flush=True)
    at=sum(ow[:,[k]]*ouv[PF[ot,k]] for k in range(3)); On=sum(ow[:,[k]]*PN[PF[ot,k]] for k in range(3)); On/=np.linalg.norm(On,axis=1,keepdims=True)
    a0,b0=axes([P24[PF[ot,k]] for k in range(3)],[ouv[PF[ot,k]] for k in range(3)],On); a1,b1=axes([F[tq[t,k]] for k in range(3)],[tuv[t,k] for k in range(3)],N)
    # the slope a0*x + b0*y as a1*x' + b1*y'
    aa,ab,bb=(a1*a1).sum(1),(a1*b1).sum(1),(b1*b1).sum(1); det=np.maximum(aa*bb-ab*ab,1e-9); g_=lambda v:(((v*a1).sum(1)*bb-(v*b1).sum(1)*ab)/det,((v*b1).sum(1)*aa-(v*a1).sum(1)*ab)/det); m=np.stack([*g_(a0),*g_(b0)],1).clip(-3,3)
    np.savez(S+'places.npz',y=y.astype(np.int16),x=x.astype(np.int16),at=at.astype(np.float32),m=m.astype(np.float32)); print('turn of the axes, median',np.median(m,0).round(2))
elif __name__=='__main__':
    age=sys.argv[1]; z=np.load(S+'places.npz'); y,x,at,m=z['y'],z['x'],z['at'],z['m']; o=O+'skin'+age+'/'; os.makedirs(o,exist_ok=True)
    have=np.zeros((SIZE,SIZE),bool); have[y,x]=True; fill=distance_transform_edt(~have,return_distances=False,return_indices=True)
    def read(name,cubic=False):
        im=np.asarray(Image.open(OLD+'skin'+age+'/'+name+'.avif')).astype(np.float32); h,w=im.shape[:2]; c=[at[:,1]*h-.5,at[:,0]*w-.5]; return np.stack([map_coordinates(im[...,k],c,order=3 if cubic else 1,mode='nearest') for k in range(im.shape[2])],1)
    def write(name,v,size,q_,mode=None):
        out=np.zeros((SIZE,SIZE,v.shape[1]),np.float32); out[y,x]=v; out=out[fill[0],fill[1]]; im=np.clip(np.round(out),0,255).astype(np.uint8)
        if size!=SIZE: im=np.asarray(Image.fromarray(im,mode).resize((size,size),Image.BOX))
        Image.fromarray(im,mode).save(o+name+'.avif',quality=q_,subsampling='4:4:4',speed=7); print(age,name,os.path.getsize(o+name+'.avif')//1000,'KB',flush=True)
    if len(sys.argv)<3: write('color',read('color',True)[:,:3],SIZE,88)
    n=read('normal',len(sys.argv)<3)[:,:3]/127.5-1; n[:,2]=np.maximum(n[:,2],.05); s=n[:,:2]/n[:,2:]; r=np.stack([s[:,0]*m[:,0]+s[:,1]*m[:,2],s[:,0]*m[:,1]+s[:,1]*m[:,3]],1); l=1/np.sqrt(1+(r**2).sum(1)); 
    if len(sys.argv)<3: write('normal',np.stack([r[:,0]*l,r[:,1]*l,l],1)*127.5+127.5,SIZE,90)
    # the shine of a scalp under hair is patchy: there, that of the forehead
    q_,uvq_=b['q'],b['uvq']; T_,B=raster(tuv,SIZE); t=T_[y,x]; w=np.c_[1-B[y,x].sum(1),B[y,x]]; sc=np.zeros(len(F)); sc[b['drawn'][b['own']]]=np.fromfile(O+'scalp.bin',np.uint8)[b['own']]/255.; sk=smooth(sum(w[:,k]*sc[tq[t,k]] for k in range(3)),.05,.45)[:,None]
    P_=sum(w[:,[k]]*F[tq[t,k]] for k in range(3)); brow=(np.abs(P_[:,0])<.035)&(P_[:,1]>.055)&(P_[:,1]<.08)&(P_[:,2]>.06); print('forehead',brow.sum())
    dt=read('detail'); md=np.median(dt[brow],0); print('detail of the forehead',md,'scalp',np.median(dt[sk[:,0]>.9],0)); nr=read('narrow')[:,:1]; mn=np.median(nr[brow],0); keep=.25
    write('detail',np.c_[dt[:,:1],dt[:,1:]*(1-sk*(1-keep))+md[1:]*sk*(1-keep)],SIZE//2,88,'RGBA'); write('narrow',np.repeat(nr*(1-sk*(1-keep))+mn*sk*(1-keep),3,1),SIZE//2,88)
