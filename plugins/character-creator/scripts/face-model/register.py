# 1: lays GNM's template on the head, by landmarks and then softly by closest points. Expressions are carried over by it
from lib import *
P=load('data24','position').reshape(-1,3).astype(float); R=load('data24','region',np.uint8); U=load('data24','unique',np.uint32); F=load('data24','index',np.uint32).reshape(-1,3); m=meta('data24'); reg=m['regions']
eyes=np.array([m['eyes']['L']['merkez'],m['eyes']['R']['merkez']]); r=lambda *n: np.isin(R,[reg.index(x) for x in n])
# similarity: eyes, tip of the nose, chin, ears
def marks(X,nose,chin,earL,earR,e): 
    return np.array([e[0],e[1],X[nose][X[nose][:,2].argmax()],X[chin][X[chin][:,2].argmax()],X[earL].mean(0),X[earR].mean(0)])
a=marks(T,grp('nose_region')&ext,grp('chin_region')&ext,grp('ears')&(T[:,0]>0),grp('ears')&(T[:,0]<0),J[2:]); b=marks(P,r('burunucu'),r('cene'),r('kulak')&(P[:,0]>0),r('kulak')&(P[:,0]<0),eyes)
ca,cb=a.mean(0),b.mean(0); u,s,vt=np.linalg.svd((a-ca).T@(b-cb)); Rm=(u@np.diag([1,1,np.sign(np.linalg.det(u@vt))])@vt).T; sc=s.sum()/((a-ca)**2).sum(); X=lambda p:(p-ca)@Rm.T*sc+cb
Y=X(T); print('scale',sc,'marks mm',np.linalg.norm(X(a)-b,axis=1)*1000)
# then bend GNM softly onto this head: closest points with like normals, smoothed, from coarse to fine
gf=g['triangles']; face=~r('agizici','burunici','kapakici','govde'); Q=P[face]; PN=normals(P,F)[face]; tq=cKDTree(Q); keep=ext&(Y[:,1]>-.16)
marksrc=X(a); 
for sig in (.05,.035,.025,.018,.013,.010,.010):
    n=normals(Y,gf); d,i=tq.query(Y[keep],k=12); c=(PN[i]*n[keep][:,None]).sum(2); cost=d+np.where(c>.5,0,.05); j=cost.argmin(1); hit=i[np.arange(len(i)),j]; ok=cost[np.arange(len(i)),j]<.03
    D=np.zeros((len(Y),3)); D[keep]=Q[hit]-Y[keep]; w=np.zeros(len(Y)); w[np.flatnonzero(keep)[ok]]=1
    Xs=np.vstack([Y[w>0]]); Y=Y+blur_field(Xs,D[w>0],Y,sig,k=200)
    print('sigma',sig,'distance mm',round(d[:,0].mean()*1000,2),'moved',round(np.linalg.norm(D[w>0],axis=1).mean()*1000,2))
np.savez(S+'reg.npz',Y=Y,Rm=Rm,sc=sc,XT=X(T))
print('eyes after',[(Y[grp(x)].mean(0)-e)*1000 for x,e in zip(('left_eye','right_eye'),eyes)])
for gn,rn in (('nose_region','burunucu'),('upper_lip_region','ustdudakderisi'),('chin_region','cene'),('ears','kulak')):
    q=Y[grp(gn)&ext]; dd,_=cKDTree(q).query(P[r(rn)]); print(gn,'<-',rn,'mm',round(dd.mean()*1000,2))
