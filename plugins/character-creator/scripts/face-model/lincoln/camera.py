# the camera of the photo: from the landmarks and the head
from scan import *
from landmarks import IDX
from scipy.optimize import least_squares
from PIL import Image,ImageDraw
z=np.load(D+'head.npz'); x=np.load(D+'x.npy'); lm=np.load(D+'photo_lm.npy'); im=Image.open(D+'photo.png').convert('RGB'); inv=np.full(len(XT),-1); inv[X]=np.arange(len(X)); has=inv[IDX]>=0; import shape as SHP
# where the landmarks are on the detailed head with its real surface
low=SHP.LOW; at_=low[inv[IDX[has]]]; tr=cKDTree(P0); d,i=tr.query(at_,k=6); w=1/(d+1e-4); w/=w.sum(1,keepdims=True); L=(w[...,None]*z['P'][i]).sum(1); p=lm[has]
use=(L[:,1]>-.055)&(L[:,2]>.03); L,p=L[use],p[use]; W_,H_=im.size; print('landmarks',len(L))
def proj(q,V):
    om=q[:3]; th=np.linalg.norm(om); K=np.array([[0,-om[2],om[1]],[om[2],0,-om[0]],[-om[1],om[0],0]])/max(th,1e-9); R=np.eye(3)+np.sin(th)*K+(1-np.cos(th))*K@K; v=V@R.T+np.array([q[3],q[4],-np.exp(q[5])]); f=np.exp(q[6]); return np.c_[W_/2+f*v[:,0]/-v[:,2],H_/2-f*v[:,1]/-v[:,2]]
q=np.r_[0,0,0,0,0,np.log(2.5),np.log(2.5*W_/.32)]
for s in (60,25,12): q=least_squares(lambda q:np.r_[((proj(q,L)-p)/s).ravel(),(q[5]-np.log(2.5))/.4],q,loss='soft_l1').x
e=np.linalg.norm(proj(q,L)-p,axis=1); mm=np.exp(q[5])/np.exp(q[6])*1e3; print('turn deg',np.degrees(q[:3]).round(1),'distance m',np.exp(q[5]).round(2),'fov deg',np.degrees(2*np.arctan(H_/2/np.exp(q[6]))).round(1),'landmarks off: median px',np.median(e).round(1),'=',(np.median(e)*mm).round(1),'mm'); np.save(D+'cam.npy',q)
d=ImageDraw.Draw(im); F=load('data24','index',np.uint32).reshape(-1,3)
for a,b in zip(p,proj(q,L)): d.line((*a,*b),fill=(255,60,60),width=4); d.ellipse((b[0]-5,b[1]-5,b[0]+5,b[1]+5),fill=(60,220,90))
im.resize((700,int(700*H_/W_))).save(D+'cam.jpg',quality=88)
