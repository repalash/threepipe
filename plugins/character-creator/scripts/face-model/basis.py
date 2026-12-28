# 2: what GNM's identity numbers do to the vertices of its skin, and how real faces vary (from its own sampler)
from lib import *
import time
Y,Rm,sc,XT=registered()
P24=load('data24','position').reshape(-1,3).astype(float); un=load('data24','unique',np.uint32)
X=np.flatnonzero(ext&(Y[:,1]>-.17)); names=[str(x) for x in g['identity_names']]; H=[i for i,n in enumerate(names) if n.startswith('head')]; print('low vertices',len(X),'head components',len(H))
B=np.einsum('nvk,jk->nvj',IB[H][:,X],Rm*1.)*sc   # n x low x 3
print('spread of a component, mm rms:',(np.sqrt((B**2).sum(2).mean(1))*1e3).round(2)[[0,1,2,5,10,20,40,80,120,169]])
# what the decoder gives
f,lat,cond=mlp('identity'); rng=np.random.default_rng(1)
def dec(z,sex,eth): 
    c=np.zeros((len(z),cond),np.float32); c[:,:2]=sex; c[:,2:]=eth; return f(np.hstack([z,c]))[:,H]
R=np.concatenate([dec(rng.normal(size=(300,lat)).astype('float32'),np.eye(2)[s],np.eye(4)[e]) for s in (0,1) for e in range(4)]); mean=R.mean(0); sd=R.std(0); print('decoder: mean size',np.abs(mean).max().round(2),'sd first',sd[:8].round(2),'last',sd[-4:].round(3))
C=np.cov(R.T); ev=np.linalg.eigvalsh(C)[::-1]; print('own dimensions of 2400 decoded faces, share in the first 10,20,40,80:',[(ev[:k].sum()/ev.sum()).round(4) for k in (10,20,40,80)])
disp=lambda idv: np.tensordot(idv,B,1)
fm=dec(rng.normal(size=(400,lat)).astype('float32'),[1,0],[.25]*4).mean(0); ml=dec(rng.normal(size=(400,lat)).astype('float32'),[0,1],[.25]*4).mean(0); d=np.linalg.norm(disp(fm-ml),axis=1)*1e3; print('female against male, mm mean/max',d.mean().round(2),d.max().round(2))
np.savez(S+'basis.npz',B=B.astype(np.float32),X=X,mean=mean,C=C)
