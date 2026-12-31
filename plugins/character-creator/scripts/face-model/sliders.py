# 4: named sliders: measures of the face, each a linear function of the parameters; the most likely change of a face for it
from shape import *
T_=XT[X]; ei={k:k_ for k,k_ in zip('LR',(grp('left_eye'),grp('right_eye')))}
gX=lambda n: np.flatnonzero(grp(n)[X])
def ext_(sel,axis,sign,share=.04):
    v=T_[sel][:,axis]*sign; k=max(3,int(len(sel)*share)); return sel[np.argsort(-v)[:k]]
def at(sel,axis): w=np.zeros((len(X),3)); w[sel,axis]=1/len(sel); return w
mid=np.flatnonzero(np.abs(T_[:,0]-T_[:,0].mean())<.006)
face=np.flatnonzero(T_[:,2]>.0); nose,ul,ll,chin,ears=[gX(n) for n in ('nose_region','upper_lip_region','lower_lip_region','chin_region','ears')]; ul2,ll2=gX('upper_lip'),gX('lower_lip'); fore=gX('forehead_region')
zyg=np.concatenate([gX('left_zygomatic_region'),gX('right_zygomatic_region')]); par=np.concatenate([gX('left_parotid_region'),gX('right_parotid_region')]); chk=np.concatenate([gX('left_cheek_region'),gX('right_cheek_region')]); brow=np.concatenate([gX(a+'_brow_region') for a in ('left','right')]); orb=np.concatenate([gX(a+'_orbital_region') for a in ('left','right')]); mb=gX('middle_brow_region')
width=lambda sel,share=.05: at(ext_(sel,0,1,share),0)-at(ext_(sel,0,-1,share),0)
band=lambda y0,y1: np.flatnonzero((T_[:,1]>y0)&(T_[:,1]<y1)&(T_[:,2]>-.04)&~np.isin(np.arange(len(X)),ears))
yn=T_[ext_(nose,2,1)][:,1].mean(); ym=T_[ul2][:,1].mean(); yc=T_[ext_(chin,1,-1)][:,1].mean(); ye=np.mean([e[1] for e in EYES.values()]); print('eye, nose tip, mouth, chin y',[round(v,3) for v in (ye,yn,ym,yc)])
tip=ext_(nose,2,1); bridge=np.intersect1d(nose,np.flatnonzero((T_[:,1]>ye-.012)&(T_[:,1]<ye+.004))); bridge=bridge if len(bridge)>3 else ext_(nose,1,1)
M={
 'faceWidth':width(band(ye-.03,ye-.01)),'faceLength':at(ext_(fore,1,1),1)-at(ext_(chin,1,-1),1),'jawWidth':width(band(ym-.008,ym+.006)),'chinWidth':width(chin,.1),'chinLength':at(ll2,1)-at(ext_(chin,1,-1),1),'chinForward':at(ext_(chin,2,1),2)-at(ul2,2),
 'cheekbones':width(zyg),'cheeks':at(chk,2)*.5+width(chk)*.5,'foreheadHeight':at(ext_(fore,1,1),1)-at(brow,1),'browHeight':at(brow,1)-at(orb,1),'browForward':at(ext_(np.concatenate([brow,mb]),2,1),2)-at(orb,2),
 'eyeSpacing':width(orb,.3),'noseWidth':width(nose),'noseLength':at(bridge,1)-at(ext_(nose,1,-1,.08),1),'noseForward':at(tip,2)-at(chk,2),'noseBridge':at(bridge,2)-at(orb,2),'noseTip':at(tip,1)-at(ext_(nose,1,-1,.08),1),
 'mouthWidth':width(np.concatenate([ul2,ll2])),'lips':at(ext_(ul2,1,1,.15),1)-at(ext_(ll2,1,-1,.15),1),'mouthForward':at(np.concatenate([ul2,ll2]),2)-at(chk,2),'earSize':at(ext_(ears,1,1),1)-at(ext_(ears,1,-1),1),'earsOut':width(ears,.1)-width(band(ye-.03,ye-.01)),
}
Nn=list(M); W_=np.stack([M[k] for k in Nn]); L=np.einsum('mvc,nvc->mn',W_,B); V=C+1e-6*np.eye(n)
sd=np.sqrt(np.einsum('mn,nk,mk->m',L,V,L)); print({k:round(v*1e3,1) for k,v in zip(Nn,sd)})
Ln=L/sd[:,None]; G=Ln@V@Ln.T
# a slider changes its own measure by one spread of real faces and leaves the others, softly
Dm=V@Ln.T@np.linalg.inv(G+.12*np.eye(len(Nn))); Dm=Dm/np.diag(Ln@Dm)
eff=Ln@Dm; print('own effect 1, most on another:',{k:round(np.abs(np.delete(eff[:,i],i)).max(),2) for i,k in enumerate(Nn)}); print('how unusual one step is',{k:round(float(np.sqrt(Dm[:,i]@np.linalg.inv(V)@Dm[:,i])),1) for i,k in enumerate(Nn)})
np.savez(S+'sliders.npz',names=Nn,D=Dm.astype(np.float32),L=Ln)
