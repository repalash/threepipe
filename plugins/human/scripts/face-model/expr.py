# expressions of GNM on the detailed mesh, and repairs around lids and lips
from lib import *
Y,Rm,sc,XT=registered(); f,lat,cond=mlp('identity'); P0=load('data24','position').reshape(-1,3).astype(float)
fe,le,ce=mlp('expression'); NAMES='SURPRISE DISGUST SUCK COMPRESS_FACE STRETCH_FACE HAPPY SQUINT PLATYSMA BLOW FUNNELER SMILE_WIDE CORNERS_DOWN PUCKER WINK_LEFT WINK_RIGHT MOUTH_LEFT MOUTH_RIGHT LIPS_ROLL_IN SNARL TONGUE_CENTER'.split()
gf=g['triangles']; YN=normals(Y,gf); skin=grp('skin'); L=.012
def expression(name,Pbase,Pface,F,eyes,seed=0,z=0.):
    """displacement of the vertices for a GNM expression. Pbase: the head that GNM lies on"""
    c=np.zeros((1,ce),np.float32); c[0,NAMES.index(name)]=1; v=fe(np.concatenate([np.random.default_rng(seed).normal(size=(1,le)).astype('float32')*z,c],1))[0]
    D=np.tensordot(v[:EB.shape[0]],EB,1)@Rm.T*sc
    N=normals(Pbase,F); near=np.flatnonzero(skin); X=np.hstack([Y[near],YN[near]*L]); Q=np.hstack([Pbase,N*L])
    d,i=cKDTree(X).query(Q,k=12); w=np.exp(-.5*(d/.004)**2)+1e-9; out=(w[...,None]*D[near][i]).sum(1)/w.sum(1,keepdims=True)
    out*=smooth(Pbase[:,1],-.17,-.11)[:,None]
    for e in eyes: out*=smooth(np.linalg.norm(Pface-np.array(e),axis=1),.0135,.021)[:,None]
    return out
def closed(D,P,F,eyes,inside,amount=1.):
    """an expression with the lips kept together: the gap that it opens is taken back, the lower lip and the chin more than the upper one"""
    N=normals(P,F); mid=np.mean([np.array(e) for e in eyes],0)
    box=np.flatnonzero((np.abs(P[:,0]-mid[0])<.034)&(P[:,1]<mid[1]-.045)&(P[:,1]>mid[1]-.1)&(P[:,2]>mid[2]-.012)&~inside)
    up,lo=box[N[box,1]<-.45],box[N[box,1]>.45]
    d,i=cKDTree(P[lo]).query(P[up]); k=d<.0025; a,b=up[k],lo[i[k]]
    line=(P[a]+P[b])/2; gap=D[a]-D[b]; gap[:,1]=np.maximum(gap[:,1],0); print('lip pairs',k.sum(),'gap mm',(gap[:,1].max()*1e3).round(1))
    X=np.linspace(line[:,0].min(),line[:,0].max(),60); w=np.exp(-.5*((X[:,None]-line[:,0])/.005)**2)+1e-12; G=(w[...,None]*gap).sum(1)/w.sum(1,keepdims=True); LY=(w*line[:,1]).sum(1)/w.sum(1); LZ=(w*line[:,2]).sum(1)/w.sum(1)
    x=P[:,0]; g_=np.stack([np.interp(x,X,G[:,c]) for c in range(3)],1); ly=np.interp(x,X,LY); lz=np.interp(x,X,LZ); side=np.maximum(np.maximum(X[0]-x,x-X[-1]),0)
    r=np.sqrt((P[:,1]-ly)**2+side**2+np.minimum(P[:,2]-lz+.008,0)**2); above=smooth(P[:,1]-ly,-.0004,.0004)
    fu=np.exp(-.5*(r/.008)**2); fl=np.exp(-.5*(r/.016)**2)
    # both parts meet at the corners
    E=D+amount*g_*((1-above)*fl*.7-above*fu*.3)[:,None]
    # inner lips and lining: the movement of the skin that is seen, spread along the mesh (harmonic), and back from the lips
    import scipy.sparse as sp; from scipy.sparse.linalg import factorized
    un=load('data58','unique',np.uint32); f=un[F]; n=len(P); own=np.arange(n)==un
    free=inside|((r<.03)&(N[:,2]<.15)&(P[:,2]<lz)&(np.abs(P[:,1]-ly)<.02)&(np.abs(x-mid[0])<.034))|((r<.0035)&(side<.001)); free=free[un]&own
    i=np.concatenate([f[:,0],f[:,1],f[:,2],f[:,1],f[:,2],f[:,0]]); jj=np.concatenate([f[:,1],f[:,2],f[:,0],f[:,0],f[:,1],f[:,2]]); A=sp.csr_matrix((np.ones(len(i)),(i,jj)),(n,n)); A.data[:]=1
    Lp=sp.diags(np.asarray(A.sum(1)).ravel()+1e-9)-A; u=np.flatnonzero(free); k=np.flatnonzero(~free&own); solve=factorized(Lp[u][:,u].tocsc()); B=-Lp[u][:,k]
    for c in range(3): E[u,c]=solve(B@E[k,c])
    soft=(smooth(-r,-.013,-.007)*(side<.004))[:,None]*own[:,None]; W=sp.diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1))@A
    for _ in range(150): E=E+soft*.7*(W@E-E)
    dd=cKDTree(P[k]).query(P[u])[0]; E[u,2]-=.006*smooth(dd,.0012,.006); return E[un]
def hairline(share,P,grow=.012,close=.014):
    """a fuller hairline: closes the bays of the temples and moves the forehead's a little"""
    A=share>.5; C=cKDTree(P[A]).query(P)[0]<grow+close; d=cKDTree(P[~C]).query(P)[0]; new=smooth(d,close-.0035,close+.0035)*smooth(P[:,1],.045,.068)*smooth(P[:,2],-.01,.02)
    return np.maximum(share,new)
def even(D,F,un,times=25):
    """smooths a movement along the mesh (so not across the lips)"""
    import scipy.sparse as sp
    n=len(D); f=un[F]; i=np.concatenate([f[:,0],f[:,1],f[:,2],f[:,1],f[:,2],f[:,0]]); j=np.concatenate([f[:,1],f[:,2],f[:,0],f[:,0],f[:,1],f[:,2]]); A=sp.csr_matrix((np.ones(len(i)),(i,j)),(n,n)); A.data[:]=1; k=np.asarray(A.sum(1)).ravel(); W=sp.diags(1/np.maximum(k,1))@A
    E=D[un].copy()*0; E[un]=D; has=(k>0)[:,None]
    for _ in range(times): E=np.where(has,.4*E+.6*(W@E),E)
    return E[un]
def lids(D,P,F,un,eyes,times,R=.0116):
    """closing lids stretch smooth: evens out the skin of the lids where it moved, off the eyeball"""
    import scipy.sparse as sp
    n=len(P); f=un[F]; i=np.concatenate([f[:,0],f[:,1],f[:,2],f[:,1],f[:,2],f[:,0]]); j=np.concatenate([f[:,1],f[:,2],f[:,0],f[:,0],f[:,1],f[:,2]]); A=sp.csr_matrix((np.ones(len(i)),(i,j)),(n,n)); A.data[:]=1; k=np.asarray(A.sum(1)).ravel(); W=sp.diags(1/np.maximum(k,1))@A
    Q=(P+D)[un]; mv=np.linalg.norm(D[un],axis=1); own=(np.arange(n)==un)
    for c in eyes:
        c=np.array(c); r=np.linalg.norm(Q-c,axis=1); w=(smooth(mv,.0003,.0025)*smooth(r,R+.0004,R+.0012)*(r<.032)*own)[:,None]
        # the weight spreads softly over the lid
        for _ in range(times): Q=np.where(w>0,Q+w*.6*(W@Q-Q),Q)
        v=Q-c; l=np.linalg.norm(v,axis=1); front=(v[:,2]>.002)&(w[:,0]>0)&(l<R+.0007); Q[front]=c+v[front]/l[front,None]*(R+.0007)
    return Q[un]-P
def lining(uv): return (uv[:,1]<.077)&(np.abs(uv[:,0]-.5)<.2)

def corners(P,F,un,eyes,times=14):
    """evens out torn triangles at the outer corners of the lids"""
    import scipy.sparse as sp
    n=len(P); f=un[F]; i=np.concatenate([f[:,0],f[:,1],f[:,2],f[:,1],f[:,2],f[:,0]]); j=np.concatenate([f[:,1],f[:,2],f[:,0],f[:,0],f[:,1],f[:,2]]); A=sp.csr_matrix((np.ones(len(i)),(i,j)),(n,n)); A.data[:]=1; k=np.asarray(A.sum(1)).ravel(); W=sp.diags(1/np.maximum(k,1))@A
    Q=P[un].copy(); own=np.arange(n)==un
    for c in eyes:
        c=np.array(c); x=(Q[:,0]-c[0])*np.sign(c[0]); w=(smooth(x,.0055,.0085)*smooth(-x,-.0165,-.0135)*smooth(-np.abs(Q[:,1]-c[1]),-.0075,-.005)*(Q[:,2]>c[2]-.004)*own)[:,None]
        for _ in range(times): Q=Q+w*.6*(W@Q-Q)
    return Q[un]

def like_other_eye(P,F,un,eyes):
    """The young head has a hump between the lid and the brow of the left eye that the right one does not have, and all faces
    would get it. That place takes the shape of the other side, mirrored. eyes: left, right"""
    import scipy.sparse as sp; from scipy.sparse.linalg import splu
    L_,R_=[np.array(e) for e in eyes]; flip=np.array([-1.,1,1]); rng=np.random.default_rng(0); f=un[F]; n=len(P); own=np.arange(n)==un
    A=sp.csr_matrix((np.ones(6*len(f)),(np.r_[f[:,0],f[:,1],f[:,2],f[:,1],f[:,2],f[:,0]],np.r_[f[:,1],f[:,2],f[:,0],f[:,0],f[:,1],f[:,2]])),(n,n)); A.data[:]=1; Lp=sp.diags(np.asarray(A.sum(1)).ravel())-A
    # dense points of the skin around the right eye, mirrored
    N=normals(P,f); a,b,c=P[f[:,0]],P[f[:,1]],P[f[:,2]]; k=np.flatnonzero(np.linalg.norm((a+b+c)/3-R_,axis=1)<.062); ar=np.linalg.norm(np.cross(b-a,c-a),axis=1)[k]; t=k[rng.choice(len(k),900000,p=ar/ar.sum())]; q,s_=np.sqrt(rng.random(len(t))),rng.random(len(t)); bc=np.stack([1-q,q*(1-s_),q*s_],1)
    Q=((P[f[t]]*bc[...,None]).sum(1)-R_)*flip+L_; QN=(N[f[t]]*bc[...,None]).sum(1)*flip; QN/=np.linalg.norm(QN,axis=1,keepdims=True); tr=cKDTree(Q)
    v=P-L_; r=np.linalg.norm(v,axis=1); w=smooth(r,.0142,.0180)*(1-smooth(r,.034,.047))*smooth(v[:,1],.002,.010)*smooth(v[:,2],-.010,.0)*smooth(v[:,0],-.016,-.004); zone=np.flatnonzero(own&(r<.055)); sel=zone[w[zone]>.001]; cur=P[un].copy()
    for reach in (.007,.004,.002):
        Nc=normals(cur,f); Nc[own]=even(Nc,f,un,15)[own]; Nc/=np.maximum(np.linalg.norm(Nc,axis=1,keepdims=True),1e-12)
        d,i=tr.query(cur[sel],k=60,workers=-1); off=Q[i]-cur[sel][:,None]; al=(off*Nc[sel][:,None]).sum(2); side=np.linalg.norm(off-al[...,None]*Nc[sel][:,None],axis=2); g_=np.exp(-.5*(side/.0010)**2)*((QN[i]*Nc[sel][:,None]).sum(2)>.5)*(np.abs(al)<reach); m=g_.sum(1); h=np.zeros(n); cf=np.zeros(n); h[sel]=(g_*al).sum(1)/np.maximum(m,1e-9); cf[sel]=smooth(m,.3,3.)
        M=(sp.diags(cf[zone]*3.)+Lp[zone][:,zone]*4.+sp.eye(len(zone))*1e-4).tocsc(); x=np.zeros(n); x[zone]=splu(M).solve(cf[zone]*3.*h[zone]); cur=cur+Nc*(x*w)[:,None]
    D=even(cur-P[un],f,un,25); print('left eye like the right one: moved mm, most',(np.linalg.norm(D[own],axis=1).max()*1e3).round(2)); return P+D[un]
def calm_neck(P,F,un,eyes):
    """The neck has cords and folds on one side, and a ridge runs along the right side of the jaw. All faces would get them.
    The neck gets smooth, the jaw loses the ridge and keeps its edge"""
    from scipy.sparse import csr_matrix
    y=P[:,1]-(eyes[0][1]+eyes[1][1])/2; z=P[:,2]; f=un[F]; region=load('data24','region',np.uint8); names=meta('data24')['regions']; is_=lambda *k:np.isin(region,[names.index(i) for i in k])
    one=lambda w,k:even(np.repeat(w[:,None],3,1),F,un,k)[:,0]*smooth(w,0,.3); own=np.arange(len(P))==un; rng=np.random.default_rng(0)
    a=one(is_('boyun').astype(float)*smooth(-y,.085,.115),150); b=one(is_('cenealti','boyun').astype(float)*smooth(-y,.060,.078),60); out=P.copy()
    skin=is_('boyun','cenealti','cene','yanak','govde','kafaderisi')[f].all(1)&(y[f].max(1)<-.045)
    # each point goes to a curved patch through evenly spread samples around it: the mesh is much denser at some places
    for w,sigma,most in ((b,.0075,.004),(b,.005,.003),(a,.013,.012),(a,.009,.006)):
        A,B,C=out[f[skin,0]],out[f[skin,1]],out[f[skin,2]]; c=np.cross(B-A,C-A); ar=np.linalg.norm(c,axis=1); t=rng.choice(len(ar),70000,p=ar/ar.sum()); q,r=np.sqrt(rng.random(len(t))),rng.random(len(t)); Q=A[t]*(1-q)[:,None]+B[t]*(q*(1-r))[:,None]+C[t]*(q*r)[:,None]; QN=c[t]/ar[t][:,None]; tr=cKDTree(Q); sel=np.flatnonzero(own&(w>.002))
        for part in np.array_split(sel,max(1,len(sel)//1500)):
            d,i=tr.query(out[part],k=260,distance_upper_bound=2.6*sigma,workers=-1); ok=np.isfinite(d); i=np.where(ok,i,0); g_=np.where(ok,np.exp(-.5*(d/sigma)**2),0)
            n=(g_[...,None]*QN[i]).sum(1); n/=np.linalg.norm(n,axis=1,keepdims=True); g_=g_*np.clip((QN[i]*n[:,None]).sum(2),0,1); u=np.cross(n,[.1,.9,.3]); u/=np.linalg.norm(u,axis=1,keepdims=True); v=np.cross(n,u); o=(Q[i]-out[part][:,None])/sigma; x,yy,zz=[(o*k[:,None]).sum(2) for k in (u,v,n)]
            M=np.stack([np.ones_like(x),x,yy,x*x,x*yy,yy*yy],-1); G=M*g_[...,None]; h=np.linalg.solve(np.einsum('kni,knj->kij',G,M)+1e-4*np.eye(6),np.einsum('kni,kn->ki',G,zz)[...,None])[:,0,0]*sigma
            out[part]+=n*(most*np.tanh(h/most)*w[part])[:,None]
        out=out[un]
    d=np.linalg.norm(out-P,axis=1); print('neck: moved mm mean',(d[a>.5].mean()*1e3).round(2),'most',(d.max()*1e3).round(2)); return out
def repair(P,F,un,eyes): return calm_neck(like_other_eye(P,F,un,eyes),F,un,[np.array(e) for e in eyes])
