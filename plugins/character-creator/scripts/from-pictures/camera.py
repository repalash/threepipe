"""camera.py <fit.npz> <picture>: the camera of a picture in the space of our head: place, target, fov, and roll in degrees"""
import json, os, sys, numpy as np
W = os.path.join(os.environ['FACE_WORK'], '')
from gnm.shape import gnm_numpy
lay,reg=np.load(W+'lay.npz'),np.load(W+'reg.npz'); g=gnm_numpy.GNM.from_custom_file('gnm_head.npz'); G0=np.load('gnm_head.npz'); names=[str(x) for x in G0['vertex_group_names']]
t=lambda V:((np.asarray(V)@reg['Rm'].T*reg['sc'])@lay['r'].T*float(lay['k'])); man=np.zeros(253,np.float32); man[:170]=np.load(W+'fit24.npz')['x']; o=np.median(lay['C0']-t(g(identity=man))[lay['SK']],0)
d=np.load(sys.argv[1]); k=int(sys.argv[2]); x=d['p.gnm.identity.value'].reshape(-1)[:253].astype(np.float32); ours=t(g(identity=x))+o; m=np.load(sys.argv[1].replace('.npz',f'-{k}-mesh.npz')); C=m['C'].astype(float); f=G0['vertex_groups'][names.index('hockey_mask')]>.5
a,b=C[f],ours[f]; a0,b0=a.mean(0),b.mean(0); u,s,vt=np.linalg.svd((a-a0).T@(b-b0)); D=np.diag([1,1,np.sign(np.linalg.det(u@vt))]); R=(u@D@vt).T; sc=(s*np.diag(D)).sum()/((a-a0)**2).sum(); to=lambda p:(np.asarray(p)-a0)@R.T*sc+b0; print('off mm',np.linalg.norm(to(a)-b,axis=1).mean()*1e3,'scale',sc,file=sys.stderr)
sg=m['signs']; cam=to(np.zeros(3)); fwd=to([0,0,float(sg[1])])-cam; fwd/=np.linalg.norm(fwd); up=to([0,-float(sg[0]),0])-cam; up/=np.linalg.norm(up); foc=d['p.camera.focal_length.value'][0,k,0].mean(); right=np.cross(fwd,[0,1,0]); right/=np.linalg.norm(right); u0=np.cross(right,fwd); roll=np.degrees(np.arctan2(up@right,up@u0)); far=np.linalg.norm(b0-cam)
print(json.dumps({'camera':[*cam.round(4).tolist(),*(cam+fwd*far).round(4).tolist()],'focal':float(foc),'roll':round(float(roll),2)}))
