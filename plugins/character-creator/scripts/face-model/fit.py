# 3: fits the parameters of GNM to a head: point to plane, with the spread of real faces as the prior
from lib import *
Y,Rm,sc,XT=registered(); f,lat,cond=mlp('identity'); P0=load('data24','position').reshape(-1,3).astype(float)
import time
z=np.load(S+'basis.npz'); B,X,mean,C=z['B'].astype(float),z['X'],z['mean'],z['C']; n=len(B); Vi=np.linalg.inv(C+1e-4*np.eye(n)); A0=B.transpose(1,2,0)
def fit(data,sigma=.0006,rounds=14,start=None):
    P=load(data,'position').reshape(-1,3).astype(float); F=load(data,'index',np.uint32).reshape(-1,3); R=load(data,'region',np.uint8); reg=meta(data)['regions']; skip=np.isin(R,[reg.index(x) for x in ('agizici','burunici','kapakici','govde','dudak')]); Q=P[~skip]; QN=normals(P,F)[~skip]; t=cKDTree(Q)
    gf=g['triangles']; x=mean.copy() if start is None else start.copy(); q=np.zeros(7); base=XT.copy(); full=np.zeros_like(XT)
    c0=XT[X].mean(0); G=np.zeros((len(XT),3))
    lips=(grp('upper_lip')|grp('lower_lip')|grp('eyes')|grp('eye_sockets')|grp('mouth_sock'))[X]
    for it in range(rounds):
        S0=XT[X]+np.tensordot(x,B,1); s=1+q[6]; w_=q[3:6]; L=(S0-c0); pos=c0+s*(L+np.cross(w_,L))+q[:3]
        G[:]=0; G[X]=pos; nn=normals(G,gf[np.isin(gf,X).all(1)])[X]
        d,i=t.query(pos,k=8); cs=(QN[i]*nn[:,None]).sum(2); cost=d+np.where(cs>.6,0,.02); j=cost.argmin(1); a=np.arange(len(pos)); hit=i[a,j]; ok=(cost[a,j]<.012)&~lips&(pos[:,1]>-.13)
        N=QN[hit]; res=((Q[hit]-pos)*N).sum(1); tang=(Q[hit]-pos)-res[:,None]*N
        h=1/(1+(res/.002)**2); wt=ok*h*(1+2*smooth(pos[:,2],.02,.06))
        # normal rows, and weak rows for the rest
        J=np.concatenate([np.einsum('vck,vc->vk',A0,N),N,np.cross(L,N),(L*N).sum(1)[:,None]],1); H_=(J*wt[:,None]).T@J; b=(J*(wt*(res))[:,None]).sum(0)
        k=.02
        for c in range(3):
            e=np.eye(3)[c]; Jt=np.concatenate([A0[:,c],np.repeat(e[None],len(pos),0),np.cross(L,np.repeat(e[None],len(pos),0)),L[:,c:c+1]],1); H_+=k*(Jt*wt[:,None]).T@Jt; b+=k*(Jt*(wt*tang[:,c])[:,None]).sum(0)
        eff=300.; H_=H_/wt.sum()*eff/sigma**2; b=b/wt.sum()*eff/sigma**2; H_[:n,:n]+=Vi; b[:n]-=Vi@(x-mean); H_[n:,n:]+=np.diag([1e2]*3+[1e1]*3+[1e1])
        dx=np.linalg.solve(H_,b); x+=dx[:n]; q+=dx[n:]
    f=(pos[:,2]>.03)&ok; print(data,'distance to the head: all mm',(np.abs(res[ok]).mean()*1e3).round(3),'face',(np.abs(res[f]).mean()*1e3).round(3),'p95',(np.percentile(np.abs(res[f]),95)*1e3).round(2),'how unusual',np.sqrt((x-mean)@Vi@(x-mean)/n).round(2),'scale',(1+q[6]).round(3),'shift mm',(q[:3]*1e3).round(1))
    return x,q,c0,pos
if __name__=='__main__':
    x,q,c0,pos=fit('data24',.0006); np.savez(S+'fit24.npz',x=x,pos=pos)
