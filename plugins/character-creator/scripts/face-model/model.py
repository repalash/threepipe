# 5: packs the model for the browser into FACE_WORK/model
from shape import *
from expr import expression,closed,lids,corners,even,lining,hairline,repair
import os
z_=np.load(S+'sliders.npz'); O=S+'model/'; os.makedirs(O,exist_ok=True); info={}
MODES=100
def sym(A,p): w,v=np.linalg.eigh(A); return (v*np.maximum(w,1e-12)**p)@v.T
Vr=C+1e-4*np.eye(n); Vh,Vih=sym(Vr,.5),sym(Vr,-.5); BM=np.einsum('nm,nvc->mvc',Vh,B); Gm=np.einsum('avc,bvc->ab',BM,BM); w_,q_=np.linalg.eigh(Gm); q_=q_[:,::-1]; Bq=np.einsum('nm,nvc->mvc',q_,BM)
left=np.sqrt((Bq[MODES:]**2).sum((0,2)).mean())*1e3; print('left out by',MODES,'modes, mm rms',left.round(3))
to=lambda v: (q_.T@Vih@(v-mean))[:MODES]                 # parameters to modes
Bq=Bq[:MODES]; x0=to(X0); print('first man in modes, size per root(n)',np.sqrt((x0**2).mean()).round(2))
sc_=np.abs(Bq).reshape(MODES,-1).max(1); np.round(Bq/sc_[:,None,None]*127).astype(np.int8).tofile(O+'modes.bin'); info['modes']={'count':MODES,'vertices':len(LOW),'scale':sc_.tolist()}; info['start']=x0.tolist()
qerr=np.sqrt((((np.round(Bq/sc_[:,None,None]*127)/127*sc_[:,None,None]-Bq)**2).sum((0,2))).mean())*1e3; print('rounding, mm rms',qerr.round(3))
# the decoder, its last layer in modes
d_=np.load(GNM+'gnm/shape/data/semantic_sampler/identity_decoder_model.npz'); na=len(d_['activations']); Pm=(q_.T@Vih)[:MODES]; lay=[]; buf=[]
for i in range(na):
    k,b=d_['kernel_%d'%i],d_['bias_%d'%i]
    if i==na-1: k=k[:,:n]@Pm.T; b=Pm@(b[:n]-mean)
    lay.append([k.shape[0],k.shape[1]]); buf+=[k.astype(np.float16).ravel(),b.astype(np.float16).ravel()]
    print('layer',k.shape,str(d_['activations'][i]))
np.concatenate(buf).tofile(O+'decoder.bin'); info['decoder']={'layers':lay,'latent':lat}
D_=np.stack([(q_.T@Vih)[:MODES]@z_['D'][:,i] for i in range(z_['D'].shape[1])]); np.round(D_,4).astype(np.float32).tofile(O+'sliders.bin'); info['sliders']=[str(x) for x in z_['names']]
# bases for each age
uv=load('data58','uv').reshape(-1,2); sh58=load('data58','shirt_P').reshape(-1,3)/1000.; P58=load('data58','position').reshape(-1,3).astype(float); d58=cKDTree(sh58).query(P58)[0]; wS=np.maximum((1-smooth(d58,.004,.055))*smooth(-P58[:,1],.075,.12),smooth(-P58[:,1],.15,.19))[:,None]
def q16(a,name,lo=None):
    lo,hi=a.min(0),a.max(0); r=np.maximum(hi-lo,1e-9); np.round((a-lo)/r*65535).astype(np.uint16).tofile(O+name+'.bin'); info[name]={'min':lo.tolist(),'size':r.tolist()}
def i16(a,name): s=float(np.abs(a).max()); np.round(a/s*32767).astype(np.int16).tofile(O+name+'.bin'); info[name]={'scale':s}
def under(P):
    d,_=cKDTree(sh58).query(P,k=1); u=smooth(-P[:,1],.135,.165)*(1-smooth(d,.02,.04)); inner=P-np.array([0,-.2,-.02]); inner[:,1]*=.6; inner/=np.linalg.norm(inner,axis=1,keepdims=True); return P-inner*(u*.012)[:,None]
bases={}
for a in (24,58,90):
    P=load(f'data{a}','position').reshape(-1,3).astype(float); P=under(P*(1-wS)+P58*wS); e=[np.array(v['merkez']) for v in meta(f'data{a}')['eyes'].values()]; P=corners(P,F,UN,e) if a==24 else P; before=P; P=repair(P,F,UN,e,a); shift=P-before if a==24 else shift; bases[a]=(P,e)
q16(bases[24][0],'position'); info['eyeRadius']=.0116; info['ages']=[24,58,90]; info['eyes']={str(a):[x.tolist() for x in bases[a][1]] for a in bases}
for a in (58,90): i16(bases[a][0]-bases[24][0],f'age{a}'); print('age',a,'moves mm mean',np.linalg.norm(bases[a][0]-bases[24][0],axis=1).mean()*1e3)
P=bases[24][0]; e=bases[24][1]
fade_=fade*(1-wS[:,0]); live=UN==np.arange(len(P)); print('own vertices',live.sum())
def put(Q,name):
    i,w=weights(Q); w16=np.round(w*65535).astype(int); w16[:,0]+=65535-w16.sum(1); i.astype(np.uint16).tofile(O+name+'_index.bin'); w16.clip(0,65535).astype(np.uint16).tofile(O+name+'_weight.bin')
own=np.flatnonzero(live); put(P24[own],'move'); np.round(fade_*255).astype(np.uint8).tofile(O+'fade.bin'); info['neighbours']=K
# expressions; the lids for each age, and the weights where the lids are when closed
ex={k:even(expression(v[0],P24,P,F,e)*v[1],F,UN) for k,v in {'smile':('SMILE_WIDE',.8),'pucker':('PUCKER',.9),'frown':('CORNERS_DOWN',1.3)}.items()}; ex['smile']=closed(ex['smile'],P,F,e,lining(uv),1.)
for k,v in ex.items(): i16(v,'morph_'+k)
bl={}
for a in (24,58,90):
    for nme,t in (('blink',40),('blinkHalf',12)): bl[a,nme]=lids(load(f'data{a}',nme).reshape(-1,3).astype(float),bases[a][0],F,UN,bases[a][1],t); i16(bl[a,nme],f'morph_{nme}{a}')
lid=np.flatnonzero(live&(np.linalg.norm(bl[24,'blink'],axis=1)>2e-4)); print('lid vertices',len(lid)); lid.astype(np.uint32).tofile(O+'lids.bin'); put((P24+bl[24,'blink'])[lid],'blink'); put((P24+bl[24,'blinkHalf'])[lid],'blinkHalf')
# places: neck, scalp, beard, thickness
nk=smooth(P58[:,1]+.25*np.maximum(0,P58[:,2]-.02),-.185,-.1)*smooth(d58,.004,.045); nk=np.maximum(nk,smooth(P58[:,1],-.115,-.085)); nk=even(np.repeat(nk[:,None],3,1),F,UN,40)[:,0]
u8=lambda a,nme: np.round(np.clip(a,0,1)*255).astype(np.uint8).tofile(O+nme+'.bin')
ms=lambda m: np.clip(load('data24','mask_'+m),0,1); u8(nk,'neck'); u8(hairline(ms('sac'),P),'scalp'); u8(np.max([ms('biyik'),ms('cenesakal')],0),'goatee'); u8(np.max([ms('biyik'),ms('cenesakal'),ms('yanaksakal'),ms('boyunsakal')*.8,ms('favori')],0),'beard')
np.clip(np.round(load('data24','thickness')*1e6),0,65535).astype(np.uint16).tofile(O+'thickness.bin'); F.astype(np.uint32).tofile(O+'index.bin'); UN.astype(np.uint32).tofile(O+'unique.bin'); np.round(uv*65535).astype(np.uint16).tofile(O+'uv.bin'); q16(sh58,'shirt')
# brows and lashes
kind=load('data24','hair_kind',np.uint8); cnt=load('data24','hair_count',np.uint8); kp=np.isin(kind,[2,3,4]); ow=np.repeat(np.arange(len(cnt)),cnt); pts=load('data24','hair_points').reshape(-1,3).astype(float); pts=pts+shift[F[load('data24','hair_triangle',np.uint32)]].mean(1)[ow]; # brows go with the skin
q16(pts[kp[ow]],'hair_points'); np.round(load('data24','hair_taper')[kp[ow]]*255).astype(np.uint8).tofile(O+'hair_taper.bin'); cnt[kp].tofile(O+'hair_count.bin'); kind[kp].tofile(O+'hair_kind.bin'); load('data24','hair_triangle',np.uint32)[kp].tofile(O+'hair_triangle.bin'); rad=load('data24','hair_radius')*np.where(kind==2,.8,1); np.round(rad[kp]*1e8).astype(np.uint16).tofile(O+'hair_radius.bin')
R=load('data24','region',np.uint8); reg=M24['regions']; at=lambda n: R==reg.index(n)
places={'nose':P24[at('burunucu')].mean(0),'chin':P24[at('cene')].mean(0),'forehead':P24[at('alin')].mean(0),'mouth':P24[at('dudak')&(P24[:,2]>.07)].mean(0)}
for n_,r_ in (('cheek','elmacik'),('ear','kulak')):
    for s_,k_ in ((1,'L'),(-1,'R')): places[n_+k_]=P24[at(r_)&(P24[:,0]*s_>0)].mean(0)
info['places']={k:v.round(5).tolist() for k,v in places.items()}
soft=lambda a,times: even(np.repeat(a.astype(float)[:,None],3,1),F,UN,times)[:,0]
u8(soft(at('dudak'),6),'lips'); tw=np.maximum(np.maximum(at('boyun'),at('govde')),.45*at('cenealti'))*smooth(-P24[:,1],.04,.075)*(1-smooth(-P24[:,1],.145,.200)); kt=~(at('agizici')|at('kapakici')|at('burunici')|at('kulak')); tw=blur_field(P24[kt],tw[kt][:,None],P24,.007,300)[:,0]*(1-soft(at('agizici'),2)); np.round(np.clip(tw,0,1)*255).astype(np.uint8).tofile(O+'throat.bin') # by distance: the neck and the body are not one mesh
json.dump(info,open(O+'model.json','w')); print({f:round(os.path.getsize(O+f)/1e6,2) for f in sorted(os.listdir(O))},'MB',sum(os.path.getsize(O+f) for f in os.listdir(O))/1e6)
