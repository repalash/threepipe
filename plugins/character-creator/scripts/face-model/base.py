# 8: a new base for FaceModel: GNM's cage subdivided, with the surface of the detailed head on it. All folds are the mean of both
# sides, so that no lump of one side is left. Writes $FACE_WORK/base in the format of model.py. The old model is read from $OLD
from lib import *
import cc, scipy.sparse as sp, os, sys, shutil
from surface import Surface, sides
O=S+'base/'; OLD=os.path.join(os.environ['OLD'],''); os.makedirs(O,exist_ok=True); old=json.load(open(OLD+'model.json')); info={k:old[k] for k in ('neighbours','eyeRadius','ages')}; info['halfSkins']=True; info['license']='Head: GNM by Google, Apache License 2.0, https://github.com/google/gnm. Surface and skin: "nobody", Copyright (c) 2026 Ediz Ege Mercan, MIT License, https://github.com/EddizEge/nobody'
Y,Rm,sc,XT=registered(); z=np.load(S+'basis.npz'); H_=[i for i,m in enumerate(str(x) for x in g['identity_names']) if m.startswith('head')]; turn=lambda D:np.einsum('nvk,jk->nvj',D,Rm)*sc; L_=np.load(S+'lay.npz'); r,k=L_['r'],L_['k']; C,C0,SK,Q,UVQ=[L_[k] for k in ('C','C0','SK','Q','UVQ')]; n=len(SK); UVQ=np.round(UVQ*65535)/65535
# what the fit cannot place: the corners of the mouth, torn on the detailed head, and the linings of the lids. They follow the points
# around them. The linings go from the edge of the lid back to the eyeball, and then behind it
from scipy.sparse.linalg import splu
eyesP=[np.array(e) for e in old['eyes']['24']]; Ac=cc.neighbours(Q,n); sk_=grp('eye_sockets')[SK]; low_=np.flatnonzero(grp('lower_lip')[SK]&(C[:,2]>.085)); fr_=sk_.copy()
for x_ in (-1,1): fr_|=np.linalg.norm(C-C[low_[np.argmax(x_*C[low_,0])]],axis=1)<.0055
fr_=np.flatnonzero(fr_); kn_=np.setdiff1d(np.arange(n),fr_); Lc_=(sp.diags(np.asarray(Ac.sum(1)).ravel())-Ac).tocsr(); d_=C-C0; C[fr_]=C0[fr_]+splu(Lc_[fr_][:,fr_].tocsc()).solve(-(Lc_[fr_][:,kn_]@d_[kn_]))
rows=np.where(sk_,99,0); cur=np.flatnonzero(~sk_)
for k_ in range(1,12): nb=np.unique(Ac[cur].indices); cur=nb[rows[nb]==99]; rows[cur]=k_
print('rows of the linings',np.bincount(rows)[1:]); tuck=np.array([0,.0004,-.0003,-.0008]+[-.0011]*96)[rows]
for e in eyesP: v=C-e; l=np.linalg.norm(v,axis=1); m=sk_&(l<.03); C[m]=e+v[m]/l[m,None]*np.minimum(l,old['eyeRadius']+tuck)[m,None]
q,M,uvq=cc.fine(Q,n,2,UVQ); nf=M.shape[0]; F=M@C; FN=cc.normals(F,q); print('points',nf,'triangles',2*len(q))
lab=lambda *k:np.asarray(M@np.max([grp(x)[SK].astype(float) for x in k],0)).ravel()
# the points that are drawn: those at a seam once for each UV, in the order of SculptHead.ts
corner=np.c_[q.ravel(),np.round(uvq.reshape(-1,2)*20000)].astype(np.int64); _,first,inv=np.unique(corner,axis=0,return_index=True,return_inverse=True); o=np.argsort(first); rank=np.empty_like(o); rank[o]=np.arange(len(o)); at=rank[inv.reshape(-1)].reshape(-1,4); drawn=q.ravel()[first[o]]; uv=uvq.reshape(-1,2)[first[o]]; tri=np.stack([at[:,[0,1,2]],at[:,[0,2,3]]],1).reshape(-1,3); un=np.full(nf,-1); un[drawn[::-1]]=np.arange(len(drawn))[::-1]; un=un[drawn]; own=np.flatnonzero(un==np.arange(len(drawn))); print('drawn',len(drawn))
# the detailed head of the old model, repaired as it is
rd=lambda f,t:np.fromfile(OLD+f+'.bin',t); un16=lambda f:np.array(old[f]['min'])+rd(f,np.uint16).reshape(-1,3)/65535*np.array(old[f]['size']); i16=lambda f:rd(f,np.int16).reshape(-1,3)/32767*old[f]['scale']
P=un16('position'); PF=rd('index',np.uint32).reshape(-1,3).astype(int); PU=rd('unique',np.uint32); P24=load('data24','position').reshape(-1,3).astype(float); R=load('data24','region',np.uint8); reg=meta('data24')['regions']; is_=lambda *k:np.isin(R,[reg.index(x) for x in k]); PN=normals(P24,PU[PF])[PU]
kindp=np.zeros(len(P),int); kindp[is_('dudak')]=1; kindp[is_('agizici')]=2; kindp[is_('burunici')]=3; kindp[is_('kapakici')]=4; ft=kindp[PF]; kt=np.where((ft==ft[:,:1]).all(1),ft[:,0],np.where((ft==1).any(1)&~(ft==2).any(1),0,ft.min(1)))
sock,lip=lab('mouth_sock')>.5,lab('upper_lip','lower_lip')>.5; kf=np.where(sock,2,np.where(lip,1,0))
# what lies far behind the lids and in the nose has no partner: it stays where the cage is
TQ=np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]]); mouth=P24[is_('dudak')&(P24[:,2]>.1)].mean(0); sp_=sides(P24,PU[PF],eyesP,mouth)[PU]; sf_=sides(F,TQ,eyesP,mouth)
surf=Surface(P24,PN,PF,kt,sp_); t,w,d=surf.at(F,FN,kf,k=24,side=sf_); print('distance to the head mm',(d[~sock].mean()*1e3).round(3),'95%',(np.percentile(d[~sock],95)*1e3).round(2)); hold=1-smooth(d,.0015,.004)
A=cc.neighbours(q,nf); W=sp.diags(1/np.asarray(A.sum(1)).ravel())@A
def soften(v,k,s=.5):
    for _ in range(k): v=(1-s)*v+s*(W@v)
    return v
take=lambda V:(w[...,None]*V[PF[t]]).sum(1) if V.ndim==2 else (w*V[PF[t]]).sum(1)
# where neighbours found places that move apart in some age or expression, one of them is wrong. There, and in the linings, the
# movements are spread evenly from the skin around
lidskin=np.max([(np.linalg.norm(F-e,axis=1)<.022)&((F[:,0]-e[0])*np.sign(e[0])>-.0095)&((F[:,0]-e[0])*np.sign(e[0])<.0125) for e in eyesP],0)>0 # lids do stretch this much, but not at their corners
FEEL=[i16(f)[None] for f in ('age58','age90','morph_smile','morph_frown','morph_pucker')]; ea,eb=q.ravel(),np.roll(q,-1,1).ravel(); el=np.linalg.norm(F[ea]-F[eb],axis=1); bad=sock|(hold<.95)|(lab('eye_sockets')>.05)
for f in FEEL: v=take(f[0]); j_=(np.linalg.norm(v[ea]-v[eb],axis=1)>.00025+1.1*el)&~lidskin[ea]; bad[ea[j_]]=True; bad[eb[j_]]=True
# the inside of the nose is not told apart in GNM's head, and nothing that faces another way is the same place
inner=is_('burunici')[PF[t]].any(1); fits=((take(PN)*FN).sum(1)>.35); nose=np.linalg.norm(F-np.array(old['places']['nose'])-[0,-.008,0],axis=1)<.024; bad|=nose&(inner|~fits)
for x_ in (-1,1): # the corners of the mouth, where the skin of the detailed head is torn
    c_=F[lip][np.argmax(x_*F[lip][:,0]*(F[lip][:,2]>.085))]; bad|=np.linalg.norm(F-c_,axis=1)<.0045
for _ in range(2): bad=bad|(W@bad.astype(float)>0)
fr,kn=np.flatnonzero(bad),np.flatnonzero(~bad); LW=(sp.diags(np.asarray(A.sum(1)).ravel()+1e-9)-A).tocsr(); solve=splu(LW[fr][:,fr].tocsc()); LB=LW[fr][:,kn]; print('filled',len(fr))
def fill(V): V=V.copy(); V[fr]=solve.solve(-(LB@V[kn])); return V
# the other side of each point
mi=cc.mirror(q,M@T[SK]); X_=M@T[SK]; print('mirror: without one',(mi<0).sum(),'off mm',(np.linalg.norm(X_[mi]-X_*[-1,1,1],axis=1).max()*1e3).round(3))
beside=np.zeros(nf,int); beside[q.ravel()]=np.roll(q,-1,1).ravel()
def frame(X):
    N=cc.normals(X,q); a=X[beside]-X; a-=(a*N).sum(1,keepdims=True)*N; a/=np.maximum(np.linalg.norm(a,axis=1,keepdims=True),1e-12); return np.stack([a,np.cross(N,a),N],2)
def both(V,X,share=1.):
    """the mean of a movement and that of the other side, in the axes of the skin X"""
    E=frame(X); N=E[:,:,2]; a=X[beside[mi]]*1.-X[mi]; # the axes at the other side that mirror ours: along the same edge
    e=X[mi[beside]]-X[mi]; m=N[mi]; e=e-(e*m).sum(1,keepdims=True)*m; e/=np.maximum(np.linalg.norm(e,axis=1,keepdims=True),1e-12); G=np.stack([e,-np.cross(m,e),m],2)
    v=np.einsum('vck,vc->vk',E,V); u=np.einsum('vck,vc->vk',G,V[mi]); return np.einsum('vck,vk->vc',E,(1-share/2)*v+share/2*u)
X0=M@C0; H=F+fill(take(P)-F)
near=lambda c,r0,r1:1-smooth(np.linalg.norm(X0-c,axis=1),r0,r1)
lids_=np.max([near(e,.019,.030) for e in eyesP],0)
# the lids stay as they are: those of each side meet when they close
D=H-X0; Ds=both(D,X0); Ds=Ds+lids_[:,None]*(D-Ds)
# the surface is GNM's own, smooth, so that nobody wears the folds, eye bags, lips and lids of the detailed head. What its ages move is
# kept as ages, below. GNM has a larger eyeball (14.9 mm) with a flat front. Ours is as large as a real one: it sits at the same place
# with the same front, and the lids are laid on it, as high above it as they were
x_=np.load(S+'fit24.npz')['x']; zb_=np.load(S+'basis.npz'); bk=np.full(len(T),-1); bk[SK]=np.arange(n); man_=lambda I:XT[I]+np.tensordot(x_,turn(IB[H_][:,I]),1); ca_=man_(SK)[bk[zb_['X']]].mean(0); cb_=np.load(S+'fit24.npz')['pos'].mean(0); put_=lambda I:(man_(I)-ca_)@r.T*k+cb_
print('placed as the cage, mm',(np.abs(put_(SK)-C0).max()*1e3).round(4)); balls=[]
for side_ in ('left_eye','right_eye'):
    P_=put_(np.flatnonzero(grp(side_)&grp('scleras'))); s_=np.linalg.lstsq(np.c_[2*P_,np.ones(len(P_))],(P_**2).sum(1),rcond=None)[0]; balls.append((s_[:3],float(np.sqrt(s_[3]+s_[:3]@s_[:3]))))
balls.sort(key=lambda b:-b[0][0]); R0=old['eyeRadius']; eyesN=[c_+[0,0,R_-R0] for c_,R_ in balls]; print('eyes',[e.round(5).tolist() for e in eyesN],'were',[e.round(5).tolist() for e in eyesP],'GNM radius mm',[round(R_*1e3,2) for _,R_ in balls])
def onball(V):
    V=V.copy()
    for (c_,R_),e in zip(balls,eyesN):
        v=V-c_; l=np.linalg.norm(v,axis=1); m=(l<.034)&(v[:,2]>.001); h=np.clip(l[m]-R_,-.0025,.02); rho=np.hypot(v[m,0],v[m,1]); rc=np.minimum(rho,.0097)
        d_=e[2]+np.sqrt((R0+h)**2-np.minimum(rc,.97*(R0+h))**2)-c_[2]-np.sqrt((R_+h)**2-rc**2); V[m,2]+=d_*(1-smooth(rho,.0097,.0155))*(1-smooth(h,.0035,.0095))
    return V
layer=onball(X0)-X0
mm=lambda a:(np.linalg.norm(a,axis=1).mean()*1e3).round(2); print('his head against GNM mm',mm(D),'mean of both sides',mm(Ds),'lids laid on the ball',mm(layer))
B24=X0+layer; body=1-smooth(X0[:,1],-.185,-.125); B24=B24+body[:,None]*(H-B24)
# the linings of the lids go on behind the eyeball, from the edge of the lid on
lin=(M@np.clip(rows-1,0,1).astype(float)).clip(0,1); near_=np.min([np.linalg.norm(F-e,axis=1) for e in eyesP],0)
def behind(V,eyes,R=.0116):
    V=V.copy()
    for e in eyes:
        v=V-np.array(e); l=np.linalg.norm(v,axis=1); m=(l<.019)&(lin>0); to=np.minimum(l,R-.0007); V[m]=np.array(e)+v[m]/l[m,None]*(l+lin*(to-l))[m,None]
    return V
old['eyes']={a:[e.tolist() for e in eyesN] for a in old['eyes']}
def clear(V,eyes,least=.0004):
    """the skin of the lids stays outside of the eyeball"""
    V=V.copy()
    for e in eyes: v=V-np.array(e); l=np.linalg.norm(v,axis=1); m=(l<R0+least)&(v[:,2]>.002)&(lin<.02); V[m]=np.array(e)+v[m]/l[m,None]*(R0+least)
    return V
print('lids in the ball: points',(np.min([np.linalg.norm(B24-e,axis=1)+9*((B24[:,2]<e[2]+.002)|(lin>.02)) for e in eyesN],0)<R0).sum()); B24=clear(behind(B24,old['eyes']['24']),eyesN)
# the body stays under the shirt
sh=un16('shirt'); ring=160; si=np.arange(len(sh)).reshape(-1,ring); su=np.roll(sh[si],-1,1)-np.roll(sh[si],1,1); sv=np.gradient(sh[si],axis=0); sn=np.cross(su,sv).reshape(-1,3); sn/=np.maximum(np.linalg.norm(sn,axis=1,keepdims=True),1e-12); sn*=np.sign((sn*(sh-np.array([0,-.25,-.03]))).sum(1).mean()); st=cKDTree(sh); low_y=B24[:,1]<-.125
def under(V):
    """moves the body under the shirt, and what is beside it a little too: a neck has no steps"""
    def push(V,most):
        d_,j_=st.query(V,k=6); g_=np.exp(-.5*(d_/.006)**2)+1e-9; g_/=g_.sum(1,keepdims=True); pt=(g_[...,None]*sh[j_]).sum(1); nn=(g_[...,None]*sn[j_]).sum(1); nn/=np.linalg.norm(nn,axis=1,keepdims=True); h_=((V-pt)*nn).sum(1); rim_=j_[:,0]//ring
        return -nn*np.minimum(np.maximum(h_+.005,0)*(rim_>0)*(V[:,1]<-.115),most)[:,None]
    V=V.copy(); i=V[:,1]<-.10; free_=(i&(V[:,1]>-.2))[:,None]
    for step in range(6):
        D_=np.zeros_like(V); D_[i]=push(V[i],.004); size=np.linalg.norm(D_,axis=1); wide=D_
        for _ in range(60): wide=np.where((size>1e-5)[:,None],D_,(W@wide)*free_)
        V+=soften(wide,8)
    D_=np.zeros_like(V); D_[i]=push(V[i],.02); return V+soften(D_,3,.4)
before=B24; B24=under(B24); print('under the shirt: moved mm most',(np.linalg.norm(B24-before,axis=1).max()*1e3).round(1),'points',(np.linalg.norm(B24-before,axis=1)>1e-4).sum())
pull=B24-H; print('moved from his head mm',mm(pull))
def moved(name,k=2):
    """a movement of the old model on the new points, a little smoother than its edges are long"""
    return soften(fill(take(i16(name))),k,.4)
ages={a:moved(f'age{a}') for a in (58,90)}; skull=soften(take(rd('scalp',np.uint8)/255.),20)
def calm(v): low=soften(v,400); return v+(skull*.85)[:,None]*(low-v)
# the edges of the lids of the detailed head sag unevenly, and would not close
rim=soften(np.max([1-smooth(np.linalg.norm(B24-e,axis=1),.0135,.02) for e in eyesN],0),8)[:,None]
ages={a:behind(under(B24+calm(v)*(1-.65*rim)+soften(calm(v),60)*.35*rim),old['eyes'][str(a)])-B24 for a,v in ages.items()}; morph={}
edge_=(lab('eye_sockets')>.05)&(M@rows<.25)
def shut(V,rest_,eyes):
    """turns the upper lid on around the eyeball until its edge meets that of the lower one"""
    V=V.copy()
    for e in eyes*3:
        e=np.array(e); v=V-e; near=(np.linalg.norm(v,axis=1)<.0165)&(v[:,2]>.002); an=np.arctan2(v[:,1],v[:,2]); up=np.flatnonzero(edge_&near&(sf_>.3)); lo=np.flatnonzero(edge_&near&(sf_<-.3)); X=np.linspace(-.0135,.0135,40); at_x=lambda i,val:np.array([(np.exp(-.5*((v[i,0]-x_)/.0015)**2)*val[i]).sum()/max(np.exp(-.5*((v[i,0]-x_)/.0015)**2).sum(),1e-9) for x_ in X])
        ru,rl=at_x(up,an),at_x(lo,an); ends=np.clip((.0132-np.abs(X))/.0015,0,1); gap=np.clip(ru-rl+.01,-.1,.6)*ends; print('lids apart mm',(gap.max()*13).round(2)); x=np.clip(v[:,0],X[0],X[-1]); above=an-np.interp(x,X,ru); w=(1-smooth(above,.0,1.0))*(1-smooth(np.linalg.norm(v,axis=1),.0155,.021))*smooth(sf_,-.3,.3)*(v[:,2]>-.002); t_=-np.interp(x,X,gap)*w; c_,s_=np.cos(t_),np.sin(t_); V[:,1]=e[1]+c_*v[:,1]+s_*v[:,2]; V[:,2]=e[2]+c_*v[:,2]-s_*v[:,1]
    # over the eyeball and the cornea, with the thickness of a lid
    for e in eyes:
        v=V-np.array(e); l=np.linalg.norm(v,axis=1); m=(v[:,2]>.003)&(l<.0165)&(lin<.02)&(np.abs(sf_)>.05); V[m]=np.array(e)+v[m]/l[m,None]*np.maximum(l[m],.0116+.0005+.0013*smooth(v[m,2]/l[m],.75,.95))[:,None]
    return V
Lq=sp.diags(1/np.asarray(A.sum(1)).ravel())@A-sp.eye(nf)
def unfold(V,rest_,eyes):
    """a closed lid is a smooth skin over the eyeball: its fold goes when it closes. The edges stay where they meet"""
    D_=V-rest_; far_=smooth(np.min([np.linalg.norm(rest_-np.array(e),axis=1) for e in eyes],0),.0135,.018); V=rest_+D_+far_[:,None]*(soften(D_,60)-D_)
    for e in eyes:
        e=np.array(e); r_=np.linalg.norm(rest_-e,axis=1); I=np.flatnonzero((r_<.026)&(rest_[:,2]>e[2]-.004)&(lin<.02)); held=edge_[I]|(M@rows>0)[I]&(lab('eye_sockets')[I]>.05); moves_=np.linalg.norm(V[I]-rest_[I],axis=1)
        # how much a point is where it was: not at all on the lid that moved, all of it where nothing moves
        stay=np.where(held,30.,.0015+3*smooth(r_[I],.0165,.0245)**2); full_=np.zeros(nf); inside=np.zeros(nf,bool); inside[I]=True; rows_=np.flatnonzero(inside&(np.asarray(abs(Lq)@(~inside).astype(float)).ravel()<1e-9)); J=Lq[rows_]; Jf,Jk=J[:,I],J
        smooth_to=(J@rest_)*smooth(r_[rows_],.0165,.0245)[:,None]; push=np.zeros(len(I)); aim=V[I].copy(); X=V[I].copy()
        for it in range(6):
            K=(Jf.T@Jf+sp.diags(stay*1e-2+push)).tocsc(); X=splu(K).solve(Jf.T@smooth_to+(stay*1e-2)[:,None]*V[I]+push[:,None]*aim); v=X-e; l=np.linalg.norm(v,axis=1); least=.0116+.0009+.0011*smooth(v[:,2]/l,.72,.95); under_=(l<least)&(v[:,2]>.002)&~held; push=np.where(under_,1.,push*(l<least+.0002)); aim=e+v/l[:,None]*least[:,None]
        V[I]=X
    return V
fe_,le_,ce_=mlp('expression'); N_='SURPRISE DISGUST SUCK COMPRESS_FACE STRETCH_FACE HAPPY SQUINT PLATYSMA BLOW FUNNELER SMILE_WIDE CORNERS_DOWN PUCKER WINK_LEFT WINK_RIGHT MOUTH_LEFT MOUTH_RIGHT LIPS_ROLL_IN SNARL TONGUE_CENTER'.split(); wink=np.zeros_like(X0)
for w_ in ('WINK_LEFT','WINK_RIGHT'): c_=np.zeros((1,ce_),np.float32); c_[0,N_.index(w_)]=1; D_=M@(np.tensordot(fe_(np.concatenate([np.zeros((1,le_),np.float32),c_],1))[0],turn(EB[:,SK]),1)@r.T*k); e=eyesN[0 if D_[(X0[:,0]>0)].__abs__().sum()>D_[X0[:,0]<0].__abs__().sum() else 1]; D_=D_*(1-smooth(np.linalg.norm(X0-e,axis=1),.018,.03))[:,None]; print(w_,'moves mm',(np.linalg.norm(D_,axis=1).max()*1e3).round(1)); wink+=D_
wink=onball(X0+wink)-onball(X0)
for a in (24,58,90):
    at_=B24+(ages[a] if a>24 else 0)
    for b in ('blink','blinkHalf'): to=at_+wink*(1 if b=='blink' else .42); morph[f'{b}{a}']=behind(unfold(shut(to,at_,old['eyes'][str(a)]),at_,old['eyes'][str(a)]) if b=='blink' else to,old['eyes'][str(a)])-at_
# expressions: those of GNM, on its own points. The lips stay together: the least bent change that takes back what opens
fe,le,ce=mlp('expression'); NAMES='SURPRISE DISGUST SUCK COMPRESS_FACE STRETCH_FACE HAPPY SQUINT PLATYSMA BLOW FUNNELER SMILE_WIDE CORNERS_DOWN PUCKER WINK_LEFT WINK_RIGHT MOUTH_LEFT MOUTH_RIGHT LIPS_ROLL_IN SNARL TONGUE_CENTER'.split()
Ac=cc.neighbours(Q,n); Lc=sp.diags(1/np.asarray(Ac.sum(1)).ravel())@Ac-sp.eye(n); up_,lo_=[np.flatnonzero(grp(x_)[SK]&(C[:,2]>.085)) for x_ in ('upper_lip','lower_lip')]; dd,ii=cKDTree(C[lo_]).query(C[up_]); k_=dd<.0016; pa,pb=up_[k_],lo_[ii[k_]]; print('pairs of the lips',len(pa),'of',len(up_)); PR=sp.csr_matrix((np.r_[np.ones(len(pa)),-np.ones(len(pa))],(np.tile(np.arange(len(pa)),2),np.r_[pa,pb])),(len(pa),n)); far=sp.diags(smooth(np.linalg.norm(C-mouth,axis=1),.018,.05)*.3+3e-4)
def together(D): return D+splu((Lc.T@Lc+far+4*PR.T@PR).tocsc()).solve(np.asarray(-4*PR.T@(PR@D)))
for m,(name,much,shut) in {'smile':('SMILE_WIDE',.8,1),'pucker':('PUCKER',.9,1),'frown':('CORNERS_DOWN',1.3,1)}.items():
    c_=np.zeros((1,ce),np.float32); c_[0,NAMES.index(name)]=1; w_=fe(np.concatenate([np.zeros((1,le),np.float32),c_],1))[0]; D_=much*np.tensordot(w_,turn(EB[:,SK]),1)@r.T*k; E_=together(D_) if shut else D_; gap=lambda D:((D[pa]-D[pb])*1e3); print(m,'opens mm',np.abs(gap(D_)).max(0).round(1),'then',np.abs(gap(E_)).max(0).round(1)); morph[m]=soften((M@E_)*((1-smooth(-F[:,1],.13,.19))*smooth(near_,.0135,.021))[:,None],1)
np.savez(S+'base.npz',B24=B24,F=F,q=q,drawn=drawn,un=un,uv=uv,tri=tri,own=own,uvq=uvq,at=at,side=sf_)
# --- the files
def out(a,name): a.tofile(O+name+'.bin')
def q16(a,name): lo,hi=a.min(0),a.max(0); r=np.maximum(hi-lo,1e-9); out(np.round((a-lo)/r*65535).astype(np.uint16),name); info[name]={'min':lo.tolist(),'size':r.tolist()}
def s16(a,name): k=float(np.abs(a).max()); out(np.round(a/k*32767).astype(np.int16),name); info[name]={'scale':k}
u8=lambda a,name: out(np.round(np.clip(a,0,1)*255).astype(np.uint8)[drawn],name)
for f in ('decoder','sliders','shirt'): shutil.copy(OLD+f+'.bin',O+f+'.bin')
for f in ('sclera_L.avif','sclera_R.avif','LICENSE-gnm.txt','LICENSE-nobody.txt'): shutil.copy(OLD+f,O+f)
info.update({k:old[k] for k in ('start','decoder','sliders','eyes','shirt','places')})
q16(B24[drawn],'position'); out(tri.astype(np.uint32),'index'); out(un.astype(np.uint32),'unique'); out(np.round(uv*65535).astype(np.uint16),'uv')
for a,v in ages.items(): s16(v[drawn],f'age{a}')
for m,v in morph.items(): s16(v[drawn],'morph_'+m)
for m in ('neck','scalp','beard','goatee','lips','throat','fade'):
    v=take(rd(m,np.uint8)/255.); v=v if m=='fade' else (v+v[mi])/2; u8(soften(v,50 if m=='scalp' else 3),m) # a hairline is soft
out(np.round(take(rd('thickness',np.uint16).astype(float))[drawn]).astype(np.uint16),'thickness')
# the numbers of a person: the same ones, for all points of the cage
from shape import B as Bx,C as Cv,n as nm,LOW,weights
X=z['X']; sym=lambda A,p:(lambda w,v:(v*np.maximum(w,1e-12)**p)@v.T)(*np.linalg.eigh(A)); Vh=sym(Cv+1e-4*np.eye(nm),.5); BM=np.einsum('nm,nvc->mvc',Vh,Bx); _,q_=np.linalg.eigh(np.einsum('avc,bvc->ab',BM,BM)); q_=q_[:,::-1][:,:old['modes']['count']]; ms=np.array(old['modes']['scale']); om=rd('modes',np.int8).reshape(len(ms),-1,3)/127.*ms[:,None,None]; Bo=np.einsum('nm,nvc->mvc',q_,BM); sg=np.sign((Bo*om).sum((1,2))); q_=q_*sg; print('modes as before, mm',(np.abs(Bo*sg[:,None,None]-om).max()*1e3).round(3))
Bs=turn(IB[H_][:,SK])@r.T*k; back=np.full(len(T),-1); back[SK]=np.arange(n); j=back[X]; print('basis as in fit.py, mm',(np.abs(Bs[:,j]-Bx).max()*1e3).round(3)); Bm=np.einsum('nm,nvc->mvc',Vh@q_,Bs); sc_=np.abs(Bm).reshape(len(ms),-1).max(1); out(np.round(Bm/sc_[:,None,None]*127).astype(np.int8),'modes'); info['modes']={'count':len(ms),'vertices':n,'scale':sc_.tolist()}
K_=info['neighbours']; ptr,ind,dat=M.indptr,M.indices,M.data; I=np.zeros((nf,K_),int); V=np.zeros((nf,K_)); row=np.repeat(np.arange(nf),np.diff(ptr)); od=np.lexsort((-np.abs(dat),row)); pos=np.arange(len(dat))-ptr[row[od]]; m_=pos<K_; I[row[od][m_],pos[m_]]=ind[od][m_]; V[row[od][m_],pos[m_]]=dat[od][m_]; print('most of a row that 16 points leave out',(1-V.sum(1)).max().round(4)); V/=V.sum(1,keepdims=True)
def put(i,v,name): v=np.round(v*65535).astype(int); v[:,0]+=65535-v.sum(1); out(i.astype(np.uint16),name+'_index'); out(v.clip(0,65535).astype(np.uint16),name+'_weight')
fo=drawn[own]; put(I[fo],V[fo],'move')
lid=np.flatnonzero(np.linalg.norm(morph['blink24'][fo],axis=1)>2e-4); out(own[lid].astype(np.uint32),'lids'); print('lid points',len(lid))
for b in ('blink','blinkHalf'): i,v=weights((B24+morph[b+'24'])[fo[lid]]); put(j[i],v,b)
# brows and lashes grow at the same places
pts=un16('hair_points'); cnt=rd('hair_count',np.uint8); ht=rd('hair_triangle',np.uint32); root=pts[np.r_[0,np.cumsum(cnt)[:-1]]]; kq=np.zeros(len(TQ),int); kq[(kf[TQ]==2).any(1)]=2; ns=Surface(F,FN,TQ,kq,sf_); hn=PN[PF[ht]].mean(1); nt,nw,nd=ns.at(root,hn/np.linalg.norm(hn,axis=1,keepdims=True),np.zeros(len(root),int),k=24,side=sp_[PF[ht]].mean(1)); print('hair roots off mm',(nd.mean()*1e3).round(2),(nd.max()*1e3).round(2))
mv=(nw[...,None]*pull[TQ[nt]]).sum(1); q16(pts+np.repeat(mv,cnt,0),'hair_points'); half=len(q); out(np.where(nt<half,2*nt,2*(nt-half)+1).astype(np.uint32),'hair_triangle')
for f in ('hair_count','hair_kind','hair_radius','hair_taper'): shutil.copy(OLD+f+'.bin',O+f+'.bin')
json.dump(info,open(O+'model.json','w')); print('MB',sum(os.path.getsize(O+f) for f in os.listdir(O) if os.path.isfile(O+f))/1e6)
OUT=os.environ.get('LOOK','')
if OUT:
    def dump(name,V,eyes='24'): V.astype(np.float32).tofile(OUT+name+'_p.bin'); cc.normals(V,q).astype(np.float32).tofile(OUT+name+'_n.bin'); TQ.astype(np.uint32).tofile(OUT+name+'_i.bin'); json.dump({k_:{'merkez':e,'yaricap':.0116} for k_,e in zip('LR',old['eyes'][eyes])},open(OUT+name+'_eyes.json','w'))
    dump('b_24',B24); dump('b_58',B24+ages[58],'58'); dump('b_90',B24+ages[90],'90'); dump('b_blink',B24+morph['blink24']); dump('b_smile',B24+morph['smile']); dump('b_frown',B24+morph['frown']); dump('b_pucker',B24+morph['pucker']); dump('b_half',B24+morph['blinkHalf24']); dump('b_blink90',B24+ages[90]+morph['blink90'],'90')
