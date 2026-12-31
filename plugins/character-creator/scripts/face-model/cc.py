# Catmull-Clark subdivision, as src/sculpt/subdivide.ts does it and in the same order of points
import numpy as np, scipy.sparse as sp
def subdivide(Q,n,uv=None):
    """one step: new quads, the matrix that gives the new points from the old ones, new UVs of the corners"""
    m=len(Q); a=Q.reshape(-1); b=np.roll(Q,-1,1).reshape(-1); key=np.minimum(a,b).astype(np.int64)*n+np.maximum(a,b); _,first,inv=np.unique(key,return_index=True,return_inverse=True)
    order=np.argsort(first); rank=np.empty_like(order); rank[order]=np.arange(len(order)); e=rank[inv.reshape(-1)]; E=len(order); ends=np.stack([a[first[order]],b[first[order]]],1); many=np.bincount(e,minlength=E); f=np.repeat(np.arange(m),4)
    face=sp.csr_matrix((np.full(4*m,.25),(f,a)),(m,n)); mid=sp.csr_matrix((np.full(2*E,.5),(np.repeat(np.arange(E),2),ends.ravel())),(E,n)); fe=sp.csr_matrix((np.ones(4*m),(e,f)),(E,m)); inner=many==2
    edge=sp.diags(np.where(inner,.5,1.))@mid+sp.diags(np.where(inner,.25,0.))@(fe@face)
    val=np.bincount(a,minlength=n).astype(float); val[val==0]=1; vf=sp.csr_matrix((np.ones(4*m),(a,f)),(n,m)); ve=sp.csr_matrix((np.ones(2*E),(ends.ravel(),np.repeat(np.arange(E),2))),(n,E))
    rim=np.flatnonzero(~inner); isb=np.zeros(n); isb[ends[rim].ravel()]=1; ed=sp.csr_matrix((np.full(2*len(rim),.125),(np.r_[ends[rim,0],ends[rim,1]],np.r_[ends[rim,1],ends[rim,0]])),(n,n)); two=np.asarray((ed>0).sum(1)).ravel()==2
    V=sp.diags(1-isb)@(sp.diags(1/val**2)@(vf@face)+sp.diags(2/val**2)@(ve@mid)+sp.diags((val-3)/val))+sp.diags(isb*two)@(ed+.75*sp.eye(n))+sp.diags(isb*~two)
    s=e.reshape(m,4); c=n+E+np.arange(m); q=np.stack([np.stack([Q[:,i],n+s[:,i],c,n+s[:,i-1]],1) for i in range(4)],1).reshape(-1,4)
    if uv is not None: u=uv; uv=np.stack([np.stack([u[:,i],(u[:,i]+u[:,(i+1)%4])/2,u.mean(1),(u[:,i]+u[:,i-1])/2],1) for i in range(4)],1).reshape(-1,4,2)
    return q,sp.vstack([V,edge,face]).tocsr(),uv
def fine(Q,n,steps=2,uv=None):
    M=sp.eye(n).tocsr()
    for _ in range(steps): Q,m,uv=subdivide(Q,M.shape[0],uv); M=(m@M).tocsr()
    return Q,M,uv
def normals(P,Q):
    n=np.zeros_like(P); f=np.cross(P[Q[:,2]]-P[Q[:,0]],P[Q[:,3]]-P[Q[:,1]])
    for k in range(4): np.add.at(n,Q[:,k],f)
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-15)
def neighbours(Q,n):
    a=Q.ravel(); b=np.roll(Q,-1,1).ravel(); A=sp.csr_matrix((np.ones(2*len(a)),(np.r_[a,b],np.r_[b,a])),(n,n)); A.data[:]=1; return A
def mirror(Q,P):
    """the point at the other side of each point, by walking over the mesh from one pair of quads: exact also where lips touch"""
    from collections import deque
    from scipy.spatial import cKDTree
    n=len(P); out=np.full(n,-1); T=cKDTree(P); d,j=T.query(P*[-1,1,1]); edge={}
    for i,q in enumerate(Q.tolist()):
        for k in range(4): edge[q[k],q[(k+1)%4]]=(i,k)
    good=d[Q].max(1); start=None
    for i in np.argsort(good)[:200]:
        a,b=int(j[Q[i,0]]),int(j[Q[i,1]])
        if (b,a) in edge: start=(i,0)+edge[b,a]; break
    Ql=Q.tolist(); todo=deque([start]); done=set()
    while todo:
        i,k,m,l=todo.popleft()
        if i in done: continue
        done.add(i); a,b=Ql[i],Ql[m]; c=[b[(l+1-t)%4] for t in range(4)] # the corner k+t of the one is l+1-t of the other
        for t in range(4): out[a[(k+t)%4]]=c[t]
        for t in range(4):
            e=edge.get((a[(k+t+1)%4],a[(k+t)%4])); f=edge.get((c[t],c[(t+1)%4]))
            if e and f and e[0] not in done: todo.append((*e,*f))
    return out
