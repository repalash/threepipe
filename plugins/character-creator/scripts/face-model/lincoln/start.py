from scan import *
from casts import mesh
import trimesh
eyes=[np.array(v['merkez']) for v in meta('data24')['eyes'].values()]
for n_ in ('volk','mills'):
    V,F=mesh(n_); V=V/1e3; N=normals(V,F); idx,p,sg=lift(n_,V*1e3,F); p=p/1e3
    # merge doubled vertices for the normals
    key,un=np.unique(V.round(6),axis=0,return_inverse=True); un=un.ravel(); N=np.zeros((len(key),3)); fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); [np.add.at(N,un[F[:,k]],fn) for k in range(3)]; N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-15)
    def keep(q):
        e=np.min([np.linalg.norm(q-c,axis=1) for c in eyes],0); w=smooth(e,.017,.024)*smooth(q[:,1],-.125,-.1)*smooth(-q[:,2],-.0,.03) if False else smooth(e,.017,.024)*smooth(q[:,1],-.115,-.095)
        if n_=='volk': w=w*(smooth(-q[:,1],-.095,-.075))*smooth(q[:,2],-.005,.02)
        else: w=w*np.maximum(smooth(q[:,1],-.045,-.03),0)*smooth(q[:,2],-.09,-.06)
        return w
    out=fit_scan(key,N,idx,p,1/np.maximum(sg,np.percentile(sg,20)),keep); np.savez(D+n_+'_fit.npz',x=out[0],k=out[1],R=out[2],t=out[3],Q=key,N=N)
a,b=[np.load(D+f'{q}_fit.npz')['x'] for q in ('volk','mills')]; print('the two masks against each other, mm:',(np.linalg.norm(np.tensordot(a-b,B,1),axis=1).mean()*1e3).round(2),'; against the average man:',(np.linalg.norm(np.tensordot(a-mean,B,1),axis=1).mean()*1e3).round(2))
