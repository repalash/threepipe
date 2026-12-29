# where points lie on the detailed head: the nearest triangle and the place in it, among those that belong to them
import numpy as np
from scipy.spatial import cKDTree
class Surface:
    """P, N: points and normals of a mesh, F: its triangles. kind: a number for each triangle"""
    def __init__(s,P,N,F,kind,side=None): s.P,s.N,s.F,s.kind,s.side=P,N,F,kind,side; s.tree={k:(np.flatnonzero(kind==k),) for k in np.unique(kind)}; c=P[F].mean(1); s.tree={k:(i,cKDTree(c[i])) for k,(i,) in s.tree.items()}
    def at(s,X,XN,kind,k=10,turn=.004,side=None):
        """for points X with normals XN: triangle, weights of its corners, distance"""
        tri=np.zeros(len(X),np.int64); w=np.zeros((len(X),3)); dist=np.full(len(X),9.)
        for kd,(ids,t) in s.tree.items():
            sel=np.flatnonzero(kind==kd)
            for part in np.array_split(sel,max(1,len(sel)//60000)):
                if not len(part): continue
                p=X[part]; i=ids[t.query(p,k=min(k,len(ids)),workers=-1)[1]].reshape(len(part),-1); A,B,C=[s.P[s.F[i,c]] for c in range(3)]; u,v,r=B-A,C-A,p[:,None]-A
                uu,uv,vv,ru,rv=[(a*b).sum(-1) for a,b in ((u,u),(u,v),(v,v),(r,u),(r,v))]; det=np.maximum(uu*vv-uv*uv,1e-24); b=(vv*ru-uv*rv)/det; c=(uu*rv-uv*ru)/det
                b=np.maximum(b,0); c=np.maximum(c,0); o=np.maximum(b+c,1); b/=o; c/=o; q=A+b[...,None]*u+c[...,None]*v; n=s.N[s.F[i]].mean(2); d=np.linalg.norm(p[:,None]-q,axis=-1)+(0 if side is None else .004*np.abs(s.side[s.F[i]].mean(2)-side[part][:,None]))+turn*np.clip(.5-(n*XN[part][:,None]).sum(-1),0,2)
                j=d.argmin(1); z=np.arange(len(part)); tri[part]=i[z,j]; w[part]=np.stack([1-b-c,b,c],-1)[z,j]; dist[part]=np.linalg.norm(p-q[z,j],axis=1)
        return tri,w,dist
def sides(P,F,eyes,mouth):
    """for each point: 1 above an opening (lids, lips), -1 below it, 0 far away. By the way along the skin, for lips that touch each other"""
    import scipy.sparse as sp
    from scipy.sparse.csgraph import dijkstra
    i=F[:,[0,1,2]].ravel(); j=F[:,[1,2,0]].ravel(); n=len(P); A=sp.csr_matrix((np.linalg.norm(P[i]-P[j],axis=1)+1e-7,(i,j)),(n,n)); A=A.maximum(A.T); out=np.zeros(n)
    for c,up,low,wide in [(e,.0085,-.009,.018) for e in eyes]+[(mouth,.010,-.013,.024)]:
        v=P-c; near=(np.abs(v[:,0])<wide)&(v[:,2]>-.004)&(np.abs(v[:,1])<.022); used=np.zeros(n,bool); used[i]=True
        du,dl=[dijkstra(A,True,np.flatnonzero(near&used&m),min_only=True,limit=.05) for m in (v[:,1]>up,v[:,1]<low)]
        d=np.minimum(du,dl); s=np.tanh((np.minimum(dl,.06)-np.minimum(du,.06))/.003)*np.clip((.045-d)/.01,0,1); s[~np.isfinite(d)]=0; s*=np.linalg.norm(v,axis=1)<.045; out=np.where(np.abs(s)>np.abs(out),s,out)
    return out
