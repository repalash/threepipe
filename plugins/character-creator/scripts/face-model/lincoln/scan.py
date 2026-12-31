# fits the face model to a scan: landmarks on a picture of it give the start, then point to plane
import os,sys
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from fit import *
D=os.path.join(os.environ['FACE_WORK'],'lincoln','')
fixed=np.load(S+'fit24.npz')
def similarity(a,b,w):
    w=w/w.sum(); ca,cb=(a*w[:,None]).sum(0),(b*w[:,None]).sum(0); A,B_=a-ca,b-cb; u,s,vt=np.linalg.svd((A*w[:,None]).T@B_); d=np.diag([1,1,np.sign(np.linalg.det(u@vt))]); R=(u@d@vt).T; k=(s*np.diag(d)).sum()/((A**2).sum(1)*w).sum(); return k,R,cb-k*R@ca
def lift(name,V,F):
    from casts import splat; from landmarks import landmarks,IDX; from PIL import Image,ImageDraw
    im,pos=splat(V,F); I=Image.fromarray((im*255).clip(0,255).astype(np.uint8)).convert('RGB'); lm,o,_=landmarks(I,(450,480,760)); sg=o['landmarks_variances'][0][:,0]
    dr=ImageDraw.Draw(I); [dr.ellipse((x-2,y-2,x+2,y+2),fill=(255,60,60)) for x,y in lm]; I.save(D+name+'_lm.jpg'); xy=lm.round().astype(int).clip(1,898); p=np.stack([np.nanmedian(pos[y-1:y+2,x-1:x+2].reshape(-1,3),0) for x,y in xy]); return IDX,p,sg
def fit_scan(Q,QN,idx,lm,wl,keepout,sigma=.0004,rounds=22,low_y=-.12):
    """Q, QN: points of the scan in metres; idx, lm: vertices of GNM and their places on it. keepout(points of the model at rest) -> weight"""
    inv=np.full(len(XT),-1); inv[X]=np.arange(len(X)); has=(inv[idx]>=0)&np.isfinite(lm).all(1)&(wl>0); li=inv[idx[has]]; lp=lm[has]; lw=wl[has]
    x=mean.copy(); s0=XT[X]+np.tensordot(x,B,1); 
    for q_ in range(8): k,R,t0=similarity(s0[li],lp,lw if not q_ else lw/(1+(e_/.005)**2)); e_=np.linalg.norm(k*s0[li]@R.T+t0-lp,axis=1)
    lw=lw/(1+(e_/.006)**2); lw=lw/lw.max(); k00=k; print('start: scale',k.round(3),'landmarks off mm',(np.median(e_)*1e3).round(1))
    tr=cKDTree(Q); gf=g['triangles']; gf=gf[np.isin(gf,X).all(1)]; G=np.zeros((len(XT),3)); W0=keepout(XT[X])
    for it in range(rounds):
        # the scan in the space of the model
        s0=XT[X]+np.tensordot(x,B,1); pos=k*s0@R.T+t0; G[X]=pos; nn=normals(G,gf)[X]; reach=np.interp(it,[0,rounds*.6],[.012,.004])
        d,i=tr.query(pos,k=10); cs=(QN[i]*nn[:,None]).sum(2); cost=d+np.where(cs>.65,0,.02); j=cost.argmin(1); a=np.arange(len(pos)); hit=i[a,j]; N=QN[hit]; off=Q[hit]-pos; res=(off*N).sum(1); ok=(cost[a,j]<reach)*W0; w=ok/(1+(res/.0015)**2)
        # unknowns: parameters, shift, turn, scale (all in the space of the scan)
        A0r=k*np.einsum('nvc,dc->vdn',B,R); L=pos-t0
        rows=lambda N_,sel: np.concatenate([np.einsum('vdn,vd->vn',A0r[sel],N_),N_,np.cross(L[sel],N_),(L[sel]*N_).sum(1)[:,None]],1)
        J=rows(N,slice(None)); eff=400./sigma**2/max(w.sum(),1); H=eff*(J*w[:,None]).T@J; b=eff*(J*(w*res)[:,None]).sum(0)
        lam=np.interp(it,[0,rounds*.7],[1.,.12])
        for c in range(3): Jl=rows(np.repeat(np.eye(3)[c][None],len(li),0),li); r=lp[:,c]-pos[li,c]; ww=lw*lam/.003**2/len(li)*300; H+=(Jl*ww[:,None]).T@Jl; b+=(Jl*(ww*r)[:,None]).sum(0)
        H[:n,:n]+=Vi; b[:n]-=Vi@(x-mean); H[n:,n:]+=np.eye(7)*1e-3; H[-1,-1]+=1/.02**2; b[-1]-=np.log(k/k00)/.02**2; dx=np.linalg.solve(H,b); x=x+dx[:n]; t0=t0+dx[n:n+3]; om=dx[n+3:n+6]; th=np.linalg.norm(om); K_=np.array([[0,-om[2],om[1]],[om[2],0,-om[0]],[-om[1],om[0],0]])/max(th,1e-12); R=(np.eye(3)+np.sin(th)*K_+(1-np.cos(th))*K_@K_)@R; k*=1+dx[n+6]
    f=(w>.2); print('fitted: scale',round(k,3),'distance to the scan mm: mean',(np.abs(res[f]).mean()*1e3).round(2),'p95',(np.percentile(np.abs(res[f]),95)*1e3).round(2),'on',f.mean().round(2),'of the skin; how unusual',np.sqrt((x-mean)@Vi@(x-mean)/n).round(2)); return x,k,R,t0
