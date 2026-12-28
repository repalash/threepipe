from scan import *
import scipy.sparse as sp
from scipy.sparse.linalg import splu
P24=load('data24','position').reshape(-1,3).astype(float); F=load('data24','index',np.uint32).reshape(-1,3); UN=load('data24','unique',np.uint32); REG=load('data24','region',np.uint8); rn=meta('data24')['regions']; at=lambda *n_: np.isin(REG,[rn.index(q) for q in n_])
EY=[np.array(v['merkez']) for v in meta('data24')['eyes'].values()]; gf=g['triangles']; gf=gf[np.isin(gf,X).all(1)]
def ereg(q): return np.min([np.linalg.norm(q-c,axis=1) for c in EY],0)
def keep(name):
    q=XT[X]; w=smooth(ereg(q),.017,.024)
    if name=='volk': return w*smooth(q[:,1],-.115,-.1)*smooth(q[:,2],0.,.025)*np.where(q[:,1]>-.03,.35,1)
    return w*smooth(q[:,1],-.048,-.034)*smooth(q[:,2],-.085,-.06)
Sc=[]
for n_ in ('volk','mills'): z=np.load(D+n_+'_fit.npz'); Sc.append(dict(name=n_,k=float(z['k']),R=z['R'],t=z['t'],Q=z['Q'],N=z['N'],tree=cKDTree(z['Q']),W=keep(n_)))
x=np.mean([np.load(D+q+'_fit.npz')['x'] for q in ('volk','mills')],0); G=np.zeros((len(XT),3)); sigma=.0004
for it in range(20):
    m_=n+7*len(Sc); H=np.zeros((m_,m_)); b=np.zeros(m_); s0=XT[X]+np.tensordot(x,B,1); info=[]
    for i_,c in enumerate(Sc):
        k,R,t0=c['k'],c['R'],c['t']; pos=k*s0@R.T+t0; G[X]=pos; nn=normals(G,gf)[X]; d,i=c['tree'].query(pos,k=10); cs=(c['N'][i]*nn[:,None]).sum(2); cost=d+np.where(cs>.65,0,.02); j=cost.argmin(1); a=np.arange(len(pos)); hit=i[a,j]; N=c['N'][hit]; res=((c['Q'][hit]-pos)*N).sum(1); w=(cost[a,j]<.006)*c['W']/(1+(res/.0015)**2); L=pos-t0
        J=np.concatenate([np.einsum('vdn,vd->vn',k*np.einsum('nvc,dc->vdn',B,R),N),N,np.cross(L,N),(L*N).sum(1)[:,None]],1); e=400./sigma**2/w.sum(); h=e*(J*w[:,None]).T@J; r=e*(J*(w*res)[:,None]).sum(0); s_=np.r_[np.arange(n),n+7*i_+np.arange(7)]; H[np.ix_(s_,s_)]+=h; b[s_]+=r; H[n+7*i_+6,n+7*i_+6]+=1/.03**2; b[n+7*i_+6]-=np.log(k/1.0)/.03**2; f=w>.1; info.append((np.abs(res[f]).mean()*1e3).round(2))
    H[:n,:n]+=Vi; b[:n]-=Vi@(x-mean); dx=np.linalg.solve(H+np.eye(m_)*1e-6,b); x=x+dx[:n]
    for i_,c in enumerate(Sc):
        q=dx[n+7*i_:n+7*i_+7]; om=q[3:6]; th=np.linalg.norm(om); K_=np.array([[0,-om[2],om[1]],[om[2],0,-om[0]],[-om[1],om[0],0]])/max(th,1e-12); c['R']=(np.eye(3)+np.sin(th)*K_+(1-np.cos(th))*K_@K_)@c['R']; c['t']=c['t']+q[:3]; c['k']*=1+q[6]
np.savez(D+'joint_sim.npz',**{c['name']+'_'+q:c[q] for c in Sc for q in 'kRt'})
print('one man, both masks: mm',info,'scales',[round(c['k'],3) for c in Sc],'how unusual',np.sqrt((x-mean)@Vi@(x-mean)/n).round(2)); np.save(D+'x.npy',x)
# the smooth head of this person on the detailed mesh, in the space of the model
import shape as SHP
P,ey,low=SHP.shape(x)
# the surface of the masks, carried to it: along the normal, where it can be trusted
nv=len(P); fu=UN[F]; ij=np.r_[fu[:,[0,1]],fu[:,[1,2]],fu[:,[2,0]]]; A=sp.csr_matrix((np.ones(2*len(ij)),(np.r_[ij[:,0],ij[:,1]],np.r_[ij[:,1],ij[:,0]])),(nv,nv)); A.data[:]=1; deg=np.asarray(A.sum(1)).ravel(); Lp=sp.diags(deg)-A; live=(UN==np.arange(nv))&(deg>0)
def blur(f,times):
    W=sp.diags(1/np.maximum(deg,1))@A
    for _ in range(times): f=f+.6*(W@f-f)
    return f
q=P24; er=ereg(q); r24=lambda *a: at(*a).astype(float)
inner=blur(r24('agizici','burunici','kapakici','kapak','dudak')*1.,8); hole=blur(r24('agizici','burunici','kapakici')*1.,14); browm=blur(np.maximum(load('data24','mask_kas_L'),load('data24','mask_kas_R'))[UN].astype(float),45); far=smooth(er,.0165,.022)
n24=normals(P24,F)[UN]
# lids of an older man, where the masks have none
a58=np.fromfile(S+'model/age58.bin',np.int16).reshape(-1,3)/32767.*json.load(open(S+'model/model.json'))['age58']['scale']
P=P+a58*blur(1-smooth(er,.017,.024),6)[UN][:,None]*.8; cur=P.copy()
cover={'volk':far*smooth(-q[:,1],.004,.022)*smooth(q[:,1],-.100,-.088)*smooth(q[:,2]-.25*np.maximum(-.05-q[:,1],0),.040,.062)*smooth(n24[:,1],-.75,-.45),'mills':far*smooth(q[:,1]-.9*np.maximum(np.abs(q[:,0])-.045,0),-.050,-.032)*smooth(q[:,2],.0,.03)*(1-blur(r24('kulak'),40).clip(0,.3)/.3)}
# each place from one cast: the older face above, the bare jaw and cheeks below
vk=smooth(-q[:,1]+.75*np.maximum(np.abs(q[:,0])-.022,0),.028,.046); cover['volk']=blur(cover['volk']*vk,30); cover['mills']=cover['mills']*(1-blur(smooth(cover['volk'],.0,.9),30))
# dense points on the casts, with smooth normals
from casts import mesh
rng=np.random.default_rng(1)
for c in Sc:
    V,Fm=mesh(c['name']); V=V/1e3; key,un=np.unique(V.round(6),axis=0,return_inverse=True); un=un.ravel()[Fm]; fn=np.cross(key[un[:,1]]-key[un[:,0]],key[un[:,2]]-key[un[:,0]]); Nv=np.zeros_like(key); [np.add.at(Nv,un[:,k_],fn) for k_ in range(3)]; Nv/=np.maximum(np.linalg.norm(Nv,axis=1,keepdims=True),1e-15)
    ar=np.linalg.norm(fn,axis=1); t_=rng.choice(len(un),1500000,p=ar/ar.sum()); r_=np.sqrt(rng.random(len(t_))); s_=rng.random(len(t_)); bc=np.stack([1-r_,r_*(1-s_),r_*s_],1); c['Q']=(key[un[t_]]*bc[...,None]).sum(1); nn_=(Nv[un[t_]]*bc[...,None]).sum(1); c['N']=nn_/np.linalg.norm(nn_,axis=1,keepdims=True); c['tree']=cKDTree(c['Q'])
D_=np.zeros((nv,3)); Wt=np.zeros(nv); cur=P.copy()
for rnd,reach in ((0,.010),(1,.005),(2,.003),(3,.002)):
    N0=normals(cur,F); N0=N0[UN]; num=np.zeros(nv); den=np.zeros(nv)
    for c in Sc:
        w0=cover[c['name']]*(1-smooth(inner,.15,.6))*(1-smooth(hole,.12,.45))*(1-smooth(browm,.03,.18) if c['name']=='mills' else 1); sel=np.flatnonzero(live&(w0>.01)); p=c['k']*cur[sel]@c['R'].T+c['t']; nn=N0[sel]@c['R'].T; d,i=c['tree'].query(p,k=24,workers=-1); off=c['Q'][i]-p[:,None]; al=(off*nn[:,None]).sum(2); side=np.linalg.norm(off-al[...,None]*nn[:,None],axis=2); good=(c['N'][i]*nn[:,None]).sum(2)>.45; ww=np.exp(-.5*(side/.0006)**2)*good*(np.abs(al)<reach); s_=ww.sum(1); h=(ww*al).sum(1)/np.maximum(s_,1e-9)/c['k']; cf=w0[sel]*smooth(s_,.2,.9); num[sel]+=cf*h; den[sel]+=cf
    # where nothing is known the change fades smoothly
    h0=num/np.maximum(den,1e-6); conf=smooth(den,.05,.6); sel=np.flatnonzero(live); M=(sp.diags(conf[sel]*90.)+Lp[sel][:,sel]*(1. if not rnd else .35)+sp.eye(len(sel))*(2e-4 if not rnd else .02)).tocsc(); h=np.zeros(nv); h[sel]=splu(M).solve(conf[sel]*90.*h0[sel]); cur=cur+(N0*h[:,None])[UN]; print('round',rnd,'moved mm mean',np.abs(h[conf>.5]).mean().round(5)*1e3,'p95',np.percentile(np.abs(h[conf>.5]),95).round(5)*1e3,'known',(conf>.5).mean().round(2))
cur=cur+(np.stack([blur(cur[:,k_],3) for k_ in range(3)],1)-cur)*smooth(conf,.1,.6)[UN][:,None]*.7
np.savez(D+'head.npz',P=cur,P0=P,eyes=np.array([ey['L'],ey['R']]),conf=conf)
