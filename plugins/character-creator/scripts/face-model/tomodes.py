"""tomodes.py <fit.npz> [more fits of the same person]: a person of GNM Head as the `modes` of a recipe. After allmodes.py

A fit is what Google's GNM Prediction gives for a picture, with `p.gnm.identity.value`. Several are averaged.
"""
import json, os, sys
import numpy as np
m = np.load(os.path.join(os.environ['FACE_WORK'], 'tomodes.npz'))
x = np.mean([np.load(f)['p.gnm.identity.value'].reshape(-1)[m['heads']] for f in sys.argv[1:]], 0)
print(json.dumps([round(float(v), 3) for v in m['to'] @ (x - m['mean'])]))
