# 6: packs GNM's own head for the browser, into FACE_WORK/cage: the cage that HeadCage subdivides, how people and expressions
# move it, and its named regions. Needs register.py, basis.py and sliders.py before it
from lib import *
import os
O=S+'cage/'; os.makedirs(O,exist_ok=True); info={'version':1,'license':'Head model: GNM by Google, Apache License 2.0, https://github.com/google/gnm'}
MODES=128
Y,Rm,sc,XT=registered(); z=np.load(S+'basis.npz'); B,X,mean,C=z['B'].astype(float),z['X'],z['mean'],z['C']; n=len(B)
names=[str(x) for x in g['identity_names']]; H=[i for i,m in enumerate(names) if m.startswith('head')]; turn=lambda D:np.einsum('nvk,jk->nvj',D,Rm)*sc
back=np.full(len(T),-1); back[X]=np.arange(len(X)); CUT=float(os.environ.get('CUT','-.15')); ok=np.isin(g['quads'],X).all(1)&((XT+0)[g['quads']][:,:,1].mean(1)>CUT); Q=back[g['quads'][ok]]; UV=g['quad_uvs'][ok]
# only points that a quad uses
used=np.unique(Q); keep=X[used]; again=np.full(len(X),-1); again[used]=np.arange(len(used)); Q=again[Q]; B=B[:,used]; V=len(used); print('points',V,'quads',len(Q))
# numbers that are independent and vary by 1 from person to person, those that move most first
def sym(A,p): w,v=np.linalg.eigh(A); return (v*np.maximum(w,1e-12)**p)@v.T
Vr=C+1e-4*np.eye(n); Vh,Vih=sym(Vr,.5),sym(Vr,-.5); BM=np.einsum('nm,nvc->mvc',Vh,B); w_,q_=np.linalg.eigh(np.einsum('avc,bvc->ab',BM,BM)); q_=q_[:,::-1]; M=np.einsum('nm,nvc->mvc',q_,BM)
print('left out, mm rms',(np.sqrt((M[MODES:]**2).sum((0,2)).mean())*1e3).round(3)); M=M[:MODES]
def small(A,name): s=np.maximum(np.abs(A).reshape(len(A),-1).max(1),1e-12); np.round(A/s[:,None,None]*127).astype(np.int8).tofile(O+name+'.bin'); return s.tolist()
P=XT[keep]+np.tensordot(mean,B,1); # the lower edge is where the quads were cut: straight, and the same for all people
ed=np.sort(np.stack([Q,np.roll(Q,-1,1)],2).reshape(-1,2),1); u_,c_=np.unique(ed,axis=0,return_counts=True); rim=np.unique(u_[c_==1]); rim=rim[P[rim,1]<-.11]; low=P[rim,1].mean(); near=np.zeros(V); near[rim]=1
for i in range(5): s_=np.zeros(V); k_=np.zeros(V); np.add.at(s_,u_[:,0],near[u_[:,1]]); np.add.at(s_,u_[:,1],near[u_[:,0]]); np.add.at(k_,u_.ravel(),1); near=np.maximum(near,.8*s_/k_)
near[P[:,1]>-.105]=0; hold=1-smooth(near,0,1); M*=hold[None,:,None]; P[rim,1]=low; print('rim',len(rim))
P.astype(np.float32).tofile(O+'points.bin'); Q.astype(np.uint16).tofile(O+'quads.bin'); np.round(UV*65535).astype(np.uint16).tofile(O+'uvs.bin')
info.update(points=V,quads=len(Q),modes={'count':MODES,'scale':small(M,'modes')})
# eyeballs: where they turn, and how that goes with the person
info['eyes']=[]
to=lambda v:np.linalg.lstsq(np.c_[T,np.ones(len(T))],XT,rcond=None)[0].T@np.append(v,1); JB=g['joint_identity_basis'][H]
for k,side in ((2,'left_eye'),(3,'right_eye')):
    e=np.flatnonzero(grp(side)&grp('scleras')); BJ=JB[:,k]@Rm.T*sc; c=to(J[k])+mean@BJ; w=XT[e]+np.tensordot(mean,turn(IB[H][:,e]),1); r=np.median(np.linalg.norm(w-c,axis=1)); mv=(Vh@q_[:,:MODES]).T@BJ
    info['eyes'].append({'center':c.round(6).tolist(),'radius':round(float(r),6),'modes':mv.round(7).tolist()}); d=np.sort(np.linalg.norm(P-c,axis=1))[:60]; print(side,c.round(4),'radius mm',(r*1000).round(2),'skin nearest mm',(d[[0,20,59]]*1000).round(2))
# regions: a bit for each
R=['forehead_region','left_brow_region','middle_brow_region','right_brow_region','left_temple_region','right_temple_region','left_orbital_region','right_orbital_region','left_infraorbital_region','right_infraorbital_region','left_zygomatic_region','right_zygomatic_region','left_cheek_region','right_cheek_region','left_parotid_region','right_parotid_region','nose_region','upper_lip_region','lower_lip_region','chin_region','upper_lip','lower_lip','ears','eye_sockets','hockey_mask']
b=np.zeros(V,np.uint32)
for k,m in enumerate(R): b|=(grp(m)[keep]).astype(np.uint32)<<k
b.tofile(O+'regions.bin'); info['regions']=[{'upper_lip_region':'above_mouth','lower_lip_region':'below_mouth'}.get(m,m.replace('_region','')) for m in R]
mi=g['mirror_indices'][keep]; pl=np.full(len(T),-1); pl[keep]=np.arange(V); m=pl[mi]; m[m<0]=np.flatnonzero(m<0); m.astype(np.uint16).tofile(O+'mirror.bin')
z_=np.load(S+'sliders.npz'); D=np.stack([(q_.T@Vih@z_['D'][:,i])[:MODES] for i in range(z_['D'].shape[1])]); D.astype(np.float32).tofile(O+'sliders.bin'); info['sliders']=[str(x) for x in z_['names']]
# expressions, by their names in GNM's sampler
fe,le,ce=mlp('expression'); import re; NM=dict((a,int(i)) for a,i in re.findall(r'^\s+([A-Z_]+) = (\d+)',open(GNM+'gnm/shape/semantic_sampler.py').read().split('class Expression')[1],re.M)); print(NM)
# our name: theirs, and the parts of the face that move: 'eye' leaves out the mouth, 'lower' the eyes and brows
E=[]; info['expressions']=[]; part=np.array([('eye_region' in str(x)) for x in g['expression_names']])
for ours,theirs,where,much in (('browsUp','SURPRISE','eye',1.),('browsDown','COMPRESS_FACE','eye',1.),('squint','SQUINT','eye',1.),('smile','HAPPY','lower',1.),('pucker','PUCKER','lower',1.)):
    c=np.zeros((1,le+ce),np.float32); c[0,le+NM[theirs]]=1; v=fe(c)[0][:EB.shape[0]]*(part if where=='eye' else ~part)*much; E.append(np.tensordot(v,EB[:,keep],1)@Rm.T*sc); info['expressions'].append(ours); print(ours,'mm mean/max',(np.linalg.norm(E[-1],axis=1)*1e3).mean().round(2),(np.linalg.norm(E[-1],axis=1)*1e3).max().round(2))
if E: info['expressionScale']=small(np.stack(E),'expressions')
json.dump(info,open(O+'head.json','w')); print('MB',sum(os.path.getsize(O+f) for f in os.listdir(O))/1e6)
