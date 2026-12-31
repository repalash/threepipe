# 9: an open mouth: teeth, gums and tongue of GNM's head, and two expressions that part the lips. Adds to $FACE_WORK/base, after base.py
from lib import *
import cc, os, scipy.sparse as sp
O=S+'base/'; info=json.load(open(O+'model.json')); Y,Rm,sc,XT=registered(); turn=lambda D:np.einsum('nvk,jk->nvj',D,Rm)*sc
L_=np.load(S+'lay.npz'); r,k,SK,Q,UVQ=[L_[x] for x in ('r','k','SK','Q','UVQ')]; b=np.load(S+'base.npz'); F,B24,drawn=b['F'],b['B24'],b['drawn']; n=len(SK)
H=[i for i,m in enumerate(str(x) for x in g['identity_names']) if m.startswith('head')]; eyes=[np.array(e) for e in info['eyes']['24']]
_,M,_=cc.fine(Q,n,2,np.round(UVQ*65535)/65535)
# --- the cage of the mouth, where fit.py and lay.py have the head
z=np.load(S+'basis.npz'); fz=np.load(S+'fit24.npz'); MO=np.flatnonzero(grp('teeth')|grp('gums')|grp('tongue')); back=np.full(len(T),-1); back[SK]=np.arange(n)
at=lambda I:XT[I]+np.tensordot(fz['x'],turn(IB[H][:,I]),1); a=at(SK)[back[z['X']]]; ca,cb=a.mean(0),fz['pos'].mean(0); C=(at(MO)-ca)@r.T*k+cb; print('the head is where lay.py has it, mm',(np.abs((at(SK)-ca)@r.T*k+cb-L_['C0']).max()*1e3).round(4))
# the lips are those of the detailed head, a little further in than GNM's: the teeth make room, the lower ones more
low=grp('lower_teeth_and_gums')[MO]|grp('tongue')[MO]; C=C-np.where(low[:,None],[0,.0012,.0021],[0,-.0003,.0007])
back[:]=-1; back[MO]=np.arange(len(MO)); q=back[g['quads'][np.isin(g['quads'],MO).all(1)]]; q1,M1=cc.fine(q,len(MO),1)[:2]; print('mouth: points',M1.shape[0],'triangles',2*len(q1))
# --- the numbers of a person move it as they move the cage of the skin: the same mix of GNM's
ms=np.array(info['modes']['scale']); modes=np.fromfile(O+'modes.bin',np.int8).reshape(len(ms),-1)/127.*ms[:,None]; Bs=(turn(IB[H][:,SK])@r.T*k).reshape(len(H),-1); mix=np.linalg.lstsq(Bs.T,modes.T,rcond=None)[0]; print('mix: off mm',(np.abs(Bs.T@mix-modes.T).max()*1e3).round(2)); Bm=np.einsum('nm,nvc->mvc',mix,turn(IB[H][:,MO])@r.T*k)
Bf=np.einsum('vu,muc->mvc',M1.toarray(),Bm); sm=np.abs(Bf).reshape(len(ms),-1).max(1)
# --- expressions
fe,le,ce=mlp('expression'); NAMES='SURPRISE DISGUST SUCK COMPRESS_FACE STRETCH_FACE HAPPY SQUINT PLATYSMA BLOW FUNNELER SMILE_WIDE CORNERS_DOWN PUCKER WINK_LEFT WINK_RIGHT MOUTH_LEFT MOUTH_RIGHT LIPS_ROLL_IN SNARL TONGUE_CENTER'.split()
A=cc.neighbours(cc.fine(Q,n,2)[0],len(F)); W=sp.diags(1/np.asarray(A.sum(1)).ravel())@A; near=np.min([np.linalg.norm(F-e,axis=1) for e in eyes],0); open_={}
for name,(of,much) in {'grin':('SMILE_WIDE',.9),'open':('STRETCH_FACE',.85)}.items():
    c=np.zeros((1,ce),np.float32); c[0,NAMES.index(of)]=1; w=fe(np.concatenate([np.zeros((1,le),np.float32),c],1))[0]; move=lambda I:much*np.tensordot(w,turn(EB[:,I]),1)@r.T*k
    D=(M@move(SK))*((1-smooth(-F[:,1],.13,.19))*smooth(near,.0135,.021))[:,None]
    # a jaw that drops does not pull the brows
    if name=='open': D*=(1-smooth(F[:,1],-.012,.03))[:,None]
    open_[name]=(.6*D+.4*(W@D),M1@move(MO)); print(name,'skin mm',(np.linalg.norm(D,axis=1).max()*1e3).round(1),'teeth and tongue mm',(np.linalg.norm(open_[name][1],axis=1).max()*1e3).round(1))
# --- colours: enamel, gums, tongue, darker to the back, where little light comes
P1=M1@C; lab=lambda x:np.clip(np.asarray(M1@grp(x)[MO].astype(float)).ravel(),0,1); t_,gu,to=lab('teeth'),lab('gums'),lab('tongue'); col=(t_[:,None]*[.50,.425,.325]+gu[:,None]*[.42,.13,.115]+to[:,None]*[.40,.125,.11])/np.maximum(t_+gu+to,1e-6)[:,None]
deep=smooth(P1[:,2].max()-P1[:,2],.003,.032); col*=(1-.86*deep)[:,None]; rng=np.random.default_rng(3); col*=(1+.05*t_*np.sin(900*P1[:,0]+rng.uniform(0,6)))[:,None]
s16=lambda a,name:(lambda s:(np.round(a/s*32767).astype(np.int16).tofile(O+name+'.bin'),info.__setitem__(name,{'scale':s})))(float(np.abs(a).max()))
lo,hi=P1.min(0),P1.max(0); np.round((P1-lo)/(hi-lo)*65535).astype(np.uint16).tofile(O+'mouth.bin'); np.concatenate([q1[:,[0,1,2]],q1[:,[0,2,3]]]).astype(np.uint16).tofile(O+'mouth_index.bin'); np.round(col*255).astype(np.uint8).tofile(O+'mouth_color.bin'); np.round(Bf/sm[:,None,None]*127).astype(np.int8).tofile(O+'mouth_modes.bin')
info['mouth']={'min':lo.tolist(),'size':(hi-lo).tolist(),'scale':sm.tolist(),'expressions':list(open_)}
for name,(a,m) in open_.items(): s16(a[drawn],'morph_'+name); s16(m,'mouth_'+name)
json.dump(info,open(O+'model.json','w')); print('added MB',round(sum(os.path.getsize(O+f) for f in os.listdir(O) if 'mouth' in f or 'grin' in f or 'open' in f)/1e6,2))
OUT=os.environ.get('LOOK','')
if OUT:
    import shutil
    TQ=np.concatenate([b['q'][:,[0,1,2]],b['q'][:,[0,2,3]]]); T1=np.concatenate([q1[:,[0,1,2]],q1[:,[0,2,3]]])
    for name,mixed in {'m_grin':{'grin':1},'m_open':{'open':1},'m_laugh':{'grin':.8,'open':.55},'m_rest':{}}.items():
        a=B24+sum((v*open_[x][0] for x,v in mixed.items()),0); m=P1+sum((v*open_[x][1] for x,v in mixed.items()),0); V=np.r_[a,m]; X=np.r_[TQ,T1+len(a)]; V.astype(np.float32).tofile(OUT+name+'_p.bin'); normals(V,X).astype(np.float32).tofile(OUT+name+'_n.bin'); X.astype(np.uint32).tofile(OUT+name+'_i.bin'); shutil.copy(OUT+'b_24_eyes.json',OUT+name+'_eyes.json')
