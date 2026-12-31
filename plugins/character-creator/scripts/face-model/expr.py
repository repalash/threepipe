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
_W={}
def around(F,un):
    """how each vertex lies between its neighbours. Mean value weights (Floater 2003): with the plain average of the neighbours a
    movement would shift wherever they are not evenly spread, and leave scratches"""
    import scipy.sparse as sp
    n=len(un); key=len(F)
    if key not in _W:
        P=load('data24','position').reshape(-1,3).astype(float); f=un[F]; I=[]; J=[]; V=[]
        for a,b,c in ((0,1,2),(1,2,0),(2,0,1)):
            u=P[f[:,b]]-P[f[:,a]]; v=P[f[:,c]]-P[f[:,a]]; lu=np.maximum(np.linalg.norm(u,axis=1),1e-6); lv=np.maximum(np.linalg.norm(v,axis=1),1e-6); cs=np.clip((u*v).sum(1)/lu/lv,-.999,1); t=np.sqrt((1-cs)/(1+cs))+1e-6; I+=[f[:,a],f[:,a]]; J+=[f[:,b],f[:,c]]; V+=[t/lu,t/lv]
        A=sp.csr_matrix((np.concatenate(V),(np.concatenate(I),np.concatenate(J))),(n,n)); k=np.asarray(A.sum(1)).ravel(); _W[key]=(sp.diags(1/np.maximum(k,1e-12))@A,(k>0)[:,None])
    return _W[key]
def even(D,F,un,times=25):
    """smooths a movement along the mesh (so not across the lips)"""
    W,has=around(F,un); E=D[un].copy()*0; E[un]=D
    for _ in range(times): E=np.where(has,.4*E+.6*(W@E),E)
    return E[un]
def lids(D,P,F,un,eyes,times,R=.0116):
    """closing lids stretch smooth: evens out the skin of the lids where it moved, off the eyeball"""
    n=len(P); W=around(F,un)[0]
    Q=(P+D)[un]; mv=np.linalg.norm(D[un],axis=1); own=(np.arange(n)==un)
    for c in eyes:
        c=np.array(c); r=np.linalg.norm(Q-c,axis=1); w=(smooth(mv,.0003,.0025)*smooth(r,R+.0004,R+.0012)*(1-smooth(r,.022,.036))*own)[:,None]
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

def flatten(P,F,un,w,steps,faces):
    """Moves the skin to a curved patch through evenly spread samples around each point: takes out lumps and folds that are
    smaller than the patch. The mesh is much denser at some places, so its own vertices would not do.
    w: how much, for each vertex. steps: size of the patch, most movement"""
    f=un[F]; own=np.arange(len(P))==un; rng=np.random.default_rng(0); out=P.copy(); K=280
    for sigma,most in steps:
        A,B,C=out[f[faces,0]],out[f[faces,1]],out[f[faces,2]]; c=np.cross(B-A,C-A); ar=np.linalg.norm(c,axis=1); m=int(.9*K*ar.sum()/2/(np.pi*(2.6*sigma)**2)); t=rng.choice(len(ar),m,p=ar/ar.sum()); q,r=np.sqrt(rng.random(m)),rng.random(m); Q=A[t]*(1-q)[:,None]+B[t]*(q*(1-r))[:,None]+C[t]*(q*r)[:,None]; QN=c[t]/ar[t][:,None]; tr=cKDTree(Q); sel=np.flatnonzero(own&(w>.002)); go=np.zeros_like(P)
        for part in np.array_split(sel,max(1,len(sel)//1500)):
            d,i=tr.query(out[part],k=K,distance_upper_bound=2.6*sigma,workers=-1); ok=np.isfinite(d); i=np.where(ok,i,0); g_=np.where(ok,np.exp(-.5*(d/sigma)**2),0)
            n=(g_[...,None]*QN[i]).sum(1); n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12); g_=g_*np.clip((QN[i]*n[:,None]).sum(2),0,1); u=np.cross(n,[.1,.9,.3]); u/=np.linalg.norm(u,axis=1,keepdims=True); v=np.cross(n,u); o=(Q[i]-out[part][:,None])/sigma; x,yy,zz=[(o*k[:,None]).sum(2) for k in (u,v,n)]
            M=np.stack([np.ones_like(x),x,yy,x*x,x*yy,yy*yy],-1); G=M*g_[...,None]; h=np.linalg.solve(np.einsum('kni,knj->kij',G,M)+1e-3*np.eye(6),np.einsum('kni,kn->ki',G,zz)[...,None])[:,0,0]*sigma
            go[part]=n*(most*np.tanh(h/most)*w[part])[:,None]
        out=(out+even(go[un],F,un,3))[un]
    return out
def repair(P,F,un,eyes,age=24):
    """The heads have flaws that all faces would get: lumps between the lids and the brows, folds on one side of the neck and
    where it meets the shoulders, a ridge along the right side of the jaw. Old skin keeps its folds, but not the crumpled neck"""
    eyes=[np.array(e) for e in eyes]; y=P[:,1]-(eyes[0][1]+eyes[1][1])/2; f=un[F]; region=load('data24','region',np.uint8); names=meta('data24')['regions']; is_=lambda *k:np.isin(region,[names.index(i) for i in k])
    one=lambda w,k:even(np.repeat(w.astype(float)[:,None],3,1),F,un,k)[:,0]*smooth(w.astype(float),0,.3); out=P
    skin=~is_('kapakici','agizici','burunici','kulak','dudak')[f].any(1)
    for e in eyes:
        # old lids hang over the eye: only the puffs over their fold go
        v=(P-e)*[np.sign(e[0]),1,1]; r=np.linalg.norm(v,axis=1); w=smooth(r,*((.0150,.0190) if age==24 else (.0155,.0185)))*(1-smooth(r,.036,.050))*smooth(v[:,1],.002,.010)*smooth(v[:,2],-.012,.0)*~is_('kapakici')
        out=flatten(out,F,un,w,((.0075,.004),(.0060,.003)) if age==24 else ((.0060,.004),(.0060,.003),(.0050,.002)),skin&(np.linalg.norm(P[f].mean(1)-e,axis=1)<.075))
    print('over the eyes',age,': moved mm, most',(np.linalg.norm(out-P,axis=1).max()*1e3).round(2))
    before=out; big={24:.013,58:.010,90:.007}[age]; low=skin&(y[f].max(1)<-.045)&(y[f].min(1)>-.24)
    a=one(is_('boyun','govde')*smooth(-y,.085,.115)*(1-smooth(-y,.185,.215)),40); b=one(is_('cenealti','boyun')*smooth(-y,.060,.078),60)
    out=flatten(out,F,un,b,((.58*big,.004),(.005,.003)),low); out=flatten(out,F,un,a,((big,.012),(big,.010),(.7*big,.006)),low)
    d=np.linalg.norm(out-before,axis=1); print('neck',age,': moved mm mean',(d[a>.5].mean()*1e3).round(2),'most',(d.max()*1e3).round(2)); return out
