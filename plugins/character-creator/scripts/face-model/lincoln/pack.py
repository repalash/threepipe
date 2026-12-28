# the person for the page: numbers in modes, and the surface
from scan import *
import shape as SHP
z=np.load(D+'head.npz'); x=np.load(D+'x.npy'); M=S+'model/'; I=json.load(open(M+'model.json')); mc=I['modes']['count']
# to modes, as model.py does it
def sym(A,p): w,v=np.linalg.eigh(A); return (v*np.maximum(w,1e-12)**p)@v.T
Vr=C+1e-4*np.eye(n); Vh,Vih=sym(Vr,.5),sym(Vr,-.5); BM=np.einsum('nm,nvc->mvc',Vh,B); w_,q_=np.linalg.eigh(np.einsum('avc,bvc->ab',BM,BM)); q_=q_[:,::-1]; m=(q_.T@Vih@(x-mean))[:mc]; m0=np.array(I['start']); X0=(q_.T@Vih@(fixed['x']-mean))[:mc]; print('same modes as the model',np.abs(m0-X0).max())
np.savez(D+'modes.npz',m=m); json.dump({'modes':m.round(4).tolist()},open(D+'modes.json','w')); np.save(D+'target.npy',z['P'])
