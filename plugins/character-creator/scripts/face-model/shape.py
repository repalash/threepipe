# the shape of a person, as FaceModel.ts does it
from fit import *
fz=np.load(S+'fit24.npz'); X0,LOW=fz['x'],fz['pos']; P24=P0; F=load('data24','index',np.uint32).reshape(-1,3); UN=load('data24','unique',np.uint32); M24=meta('data24'); EYES={k:np.array(v['merkez']) for k,v in M24['eyes'].items()}; R_=.0116; K=16; SIG=.004
T24=cKDTree(LOW)
GAP=cKDTree(LOW).query(LOW,k=7)[0][:,1:].mean(1); GAP=blur_field(LOW,GAP[:,None],LOW,.012,64)[:,0]
def weights(Q,k=K):
    """how much each vertex goes with which points of the coarse head: a bell as wide as the space between these points there.
    It has to be smooth itself: smoothing along the mesh does little where its vertices are close"""
    d,i=T24.query(Q,k=k+1,workers=-1); w=.85*blur_field(LOW,GAP[:,None],Q,.012,64)[:,0]; a=np.exp(-.5*(d[:,:k]/w[:,None])**2)*np.maximum(1-(d[:,:k]/d[:,k:])**2,0)**2+1e-12; return i[:,:k],a/a.sum(1,keepdims=True)
WI,WW=weights(P24); fade=smooth(P24[:,1],-.19,-.13)
def field(low,i=WI,w=WW): return (w[...,None]*low[i]).sum(1)
def eyes_of(low,strength=.6):
    out={}
    for k,e in EYES.items():
        r=np.linalg.norm(P24-e,axis=1); ring=(r>.012)&(r<.02)&(P24[:,2]>e[2]); out[k]=(ring,field(low)[ring].mean(0))
    return out
def move(Q,d,low,strength=.7):
    """moves points: near an eyeball with it, and only along its surface"""
    q=Q+d
    for k,(ring,de) in eyes_of(low).items():
        e=EYES[k]; rel=Q-e; r=np.linalg.norm(rel,axis=1); w=1-smooth(r,.0145,.026); tan=strength*(d-de); a=rel+tan; l=np.linalg.norm(a,axis=1); a=a/np.maximum(l,1e-9)[:,None]*r[:,None]; q=np.where(w[:,None]>0,e+de+a*w[:,None]+(rel+d-de)*(1-w[:,None]),q)
    return q
from expr import repair
EVEN=repair(P24,F,UN,list(EYES.values()))-P24
def shape(idv,k=1.): 
    low=np.tensordot(k*(idv-X0),B,1); d=field(low)*fade[:,None]; return move(P24,d,low)+EVEN,{k_:(EYES[k_]+v[1]).tolist() for k_,v in eyes_of(low).items()},low
fd,lat,cond=mlp('identity'); Hn=n
def decode(z,g_,e_): return fd(np.concatenate([z[None].astype('float32'),np.array([[*g_,*e_]],np.float32)],1))[0][:Hn]
