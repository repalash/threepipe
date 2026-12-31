"""calm.py <fit.npz> <picture> <out>: what the calm face of a picture adds to the head of a fit, for `Face.surface`"""
import os, sys, numpy as np
W = os.path.join(os.environ['FACE_WORK'], ''); sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'face-model')); import cc
from gnm.shape import gnm_numpy
lay,reg,bb=np.load(W+'lay.npz'),np.load(W+'reg.npz'),np.load(W+'base.npz'); g=gnm_numpy.GNM.from_custom_file('gnm_head.npz'); G0=np.load('gnm_head.npz'); names=[str(x) for x in G0['vertex_group_names']]
t=lambda V:((np.asarray(V)@reg['Rm'].T*reg['sc'])@lay['r'].T*float(lay['k']))[lay['SK']]; d=np.load(sys.argv[1]); k=int(sys.argv[2]); x=d['p.gnm.identity.value'].reshape(-1)[:253].astype(np.float32); e=d['p.gnm.expression.value'][0,k,0].astype(np.float32)
e[np.array(['eye' in str(n) or 'pupil' in str(n) for n in G0['expression_names']])]=0; D=t(g(identity=x,expression=e))-t(g(identity=x)); M=cc.fine(lay['Q'],len(lay['C']),2,lay['UVQ'])[1]
fine=(M@D)[bb['drawn']]; print('mm: median %.2f most %.2f'%(np.median(np.linalg.norm(fine,axis=1))*1e3,np.linalg.norm(fine,axis=1).max()*1e3)); fine.astype(np.float32).tofile(sys.argv[3])
