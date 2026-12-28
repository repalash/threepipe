# GNM on the mesh of "nobody": where each vertex is on the GNM head, then displacements by place
import numpy as np, json, os, sys
from scipy.spatial import cKDTree
# the folder with the exported heads (data24, data58, data90), the bakes and gnm_head.npz, and a clone of github.com/google/gnm
S=os.path.join(os.environ['FACE_WORK'],''); GNM=os.path.join(os.environ['GNM'],'')
g=np.load(S+'gnm_head.npz'); T=g['template_vertex_positions'].astype(np.float64); GN=[str(x) for x in g['vertex_group_names']]; G=g['vertex_groups']; IB=g['vertex_identity_basis']; EB=g['expression_basis']; J=g['template_joint_positions'].astype(float)
grp=lambda n:G[GN.index(n)]>.5
ext=grp('skin_exterior')
def mlp(name):
    d=np.load(GNM+'gnm/shape/data/semantic_sampler/%s_decoder_model.npz'%name); n=len(d['activations'])
    def f(x):
        for i in range(n):
            x=x@d['kernel_%d'%i]+d['bias_%d'%i]
            if str(d['activations'][i])=='relu' or d['activations'][i]==b'relu': x=np.maximum(x,0)
        return x
    return f,int(d['latent_dim']),int(d['condition_dim'])
def load(d,n,t=np.float32): return np.fromfile(S+d+'/'+n+'.bin',t)
def meta(d): return json.load(open(S+d+'/meta.json'))
def normals(P,F):
    n=np.zeros_like(P); f=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]])
    for k in range(3): np.add.at(n,F[:,k],f)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
def blur_field(X,D,Q,sig,k=48,w=None):
    d,i=cKDTree(X).query(Q,k=k); a=np.exp(-.5*(d/sig)**2)*(1 if w is None else w[i])+1e-12
    return (a[...,None]*D[i]).sum(1)/a.sum(1,keepdims=True)
def smooth(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def registered():
    z=np.load(S+'reg.npz'); return z['Y'],z['Rm'],z['sc'],z['XT']
