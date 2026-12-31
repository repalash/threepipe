# 7: lays GNM's cage on the detailed head, so that its subdivided surface is that of the head: lips on lips, lids on lids
from lib import *
import cc, scipy.sparse as sp, time
from scipy.sparse.linalg import splu
Y,Rm,sc,XT=registered(); z=np.load(S+'basis.npz'); fz=np.load(S+'fit24.npz'); names=[str(x) for x in g['identity_names']]; H=[i for i,m in enumerate(names) if m.startswith('head')]
turn=lambda D:np.einsum('nvk,jk->nvj',D,Rm)*sc
SK=np.flatnonzero(grp('skin')); back=np.full(len(T),-1); back[SK]=np.arange(len(SK)); sel=np.isin(g['quads'],SK).all(1); Q=back[g['quads'][sel]]; UVQ=g['quad_uvs'][sel].astype(float); n=len(SK)
C=XT[SK]+np.tensordot(fz['x'],turn(IB[H][:,SK]),1)
# the small turn and size that fit.py found besides
a=C[back[z['X']]]; b=fz['pos']; ca,cb=a.mean(0),b.mean(0); u,s,vt=np.linalg.svd((a-ca).T@(b-cb)); r=(u@vt).T; k=s.sum()/((a-ca)**2).sum(); C=(C-ca)@r.T*k+cb; print('as fit.py has it, mm',(np.linalg.norm(C[back[z['X']]]-b,axis=1).max()*1e3).round(4)); C0=C.copy()
q,M,_=cc.fine(Q,n); lab=lambda *k:np.asarray(M@np.max([grp(x)[SK].astype(float) for x in k],0)).ravel()
P=load('data24','position').reshape(-1,3).astype(float); R=load('data24','region',np.uint8); reg=meta('data24')['regions']; PN=normals(P,load('data24','unique',np.uint32)[load('data24','index',np.uint32).reshape(-1,3)]); UN=load('data24','unique',np.uint32); PN=PN[UN]
is_=lambda *k:np.isin(R,[reg.index(x) for x in k]); own=np.arange(len(P))==UN
sock,lip=lab('mouth_sock')>.5,(lab('upper_lip','lower_lip')>.5)
E=meta('data24')['eyes']; eyes=[np.array(E[k]['merkez']) for k in 'LR']
inlid=np.zeros(M.shape[0],bool)
kinds={'mouth':(sock,is_('agizici')),'lips':(lip&~sock,is_('dudak')),'ears':(lab('ears')>.5,is_('kulak','kafaderisi','yanak','boyun')),'skin':(~sock&~lip&~(lab('ears')>.5),~is_('agizici','burunici','dudak','kapakici'))}
A=cc.neighbours(Q,n); L=sp.diags(np.asarray(A.sum(1)).ravel())-A; L=sp.diags(1/np.asarray(A.sum(1)).ravel())@L; I3=sp.eye(3).tocsr(); LL=sp.kron(L.T@L,I3).tocsr()
trees={k:(np.flatnonzero(t&own),cKDTree(P[t&own])) for k,(_,t) in kinds.items()}
gm=np.asarray(M@np.ones(n)).ravel(); area=1.
for it,(stiff,far) in enumerate([(30,.02),(12,.015),(6,.012),(3,.01),(1.5,.008),(.8,.006),(.4,.005),(.25,.004),(.18,.004),(.14,.003)]):
    F=M@C; N=cc.normals(F,q); W=np.zeros(len(F)); D=np.zeros_like(F); TN=N.copy()
    for k,(mine,_) in kinds.items():
        ids,t=trees[k]; w=np.flatnonzero(mine); d,i=t.query(F[w],k=10,workers=-1); i=ids[i]; c=(PN[i]*N[w][:,None]).sum(2); cost=d+np.where(c>.35,0,.05)*1.; j=cost.argmin(1); r_=np.arange(len(w)); h=i[r_,j]; ok=cost[r_,j]<far*(3 if k=='mouth' else 1)
        D[w]=P[h]-F[w]; TN[w]=PN[h]; W[w]=ok*({'mouth':.15,'lips':2.,'ears':.8,'skin':1.}[k])
    # in the direction of the head's normal, and a little along the surface so that points do not swim
    e=(D*TN).sum(1); rows=np.arange(len(F)); J=sp.csr_matrix((TN.ravel(),(np.repeat(rows,3),np.arange(3*len(F)))),(len(F),3*len(F)))@sp.kron(M,I3).tocsr(); w=sp.diags(W)
    t_=.03 if it<8 else .06; G=(J.T@w@J)+t_*sp.kron(M.T@w@M,I3)+stiff*len(F)/n*LL+1e-5*sp.eye(3*n); b_=J.T@(W*e)+t_*(M.T@(W[:,None]*D)).ravel()-stiff*len(F)/n*(LL@(C-C0).ravel())
    C=C+splu(G.tocsc()).solve(b_).reshape(-1,3)
    F=M@C; print(it,'stiff',stiff,'on the head',(W>0).mean().round(3),'off mm:',{k:(np.abs(((P[trees[k][0]][trees[k][1].query(F[m])[1]]-F[m])*PN[trees[k][0]][trees[k][1].query(F[m])[1]]).sum(1)).mean()*1e3).round(2) for k,(m,_) in kinds.items()},'moved',(np.linalg.norm(C-C0,axis=1).mean()*1e3).round(2),flush=True)
np.savez(S+'lay.npz',C=C,C0=C0,SK=SK,Q=Q,UVQ=UVQ,r=r,k=k)
