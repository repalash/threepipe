import json, os
import numpy as np
from PIL import Image
from ai_edge_litert.interpreter import Interpreter
M=json.load(open(os.path.join(os.environ['FACE_WORK'],'lincoln','glr','metadata.json'))); L=M['signatures'][0]['tasks'][0]['landmarks']; IDX=np.array(L['landmark_indices'])
_i=Interpreter(os.path.join(os.environ['FACE_WORK'],'lincoln','glr','model.tflite'),num_threads=4); _s=_i.get_signature_runner('serving_default')
def landmarks(im,box):
    """im: PIL RGB; box: centre x, y and side of a square around the face. Goes over it twice, the second time around what it found"""
    for k in range(3):
        cx,cy,s=box; c=im.crop((int(cx-s/2),int(cy-s/2),int(cx+s/2),int(cy+s/2))).resize((448,448),Image.BICUBIC); d=_i.get_signature_list()['serving_default']; t=next(iter(_s.get_input_details().values()))
        a=np.asarray(c)[None]; a=a.astype(np.uint8) if t['dtype']==np.uint8 else (a/255.).astype(np.float32); o=_s(image=a); P=o['landmarks_pixel'][0]; sig={q:v.shape for q,v in o.items()}
        P=P/448*s+np.array([cx-s/2,cy-s/2]); lo,hi=P.min(0),P.max(0); box=(*((lo+hi)/2),(hi-lo).max()*1.2)
    return P,o,sig
if __name__=='__main__':
    im=Image.open(os.path.join(os.environ['FACE_WORK'],'lincoln','photo.png')).convert('RGB'); t=next(iter(_s.get_input_details().values())); print(t['shape'],t['dtype'])
    P,o,sig=landmarks(im,(im.width/2,im.height*.5,im.width*1.05)); print(sig); np.save(os.path.join(os.environ['FACE_WORK'],'lincoln','photo_lm.npy'),P)
