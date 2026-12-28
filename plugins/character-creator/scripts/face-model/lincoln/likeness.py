# likeness: python3 likeness.py <photo> <picture>... prints the distance of each picture to the photo for dlib's face
# recognition. 0 is the same picture, under 0.6 it says that it is the same person. DLIB_MODELS: the models of the
# package face_recognition_models (CC0)
import dlib,sys,os,numpy as np
from PIL import Image
M=os.path.join(os.environ['DLIB_MODELS'],''); det=dlib.cnn_face_detection_model_v1(M+'mmod_human_face_detector.dat'); sp=dlib.shape_predictor(M+'shape_predictor_68_face_landmarks.dat'); net=dlib.face_recognition_model_v1(M+'dlib_face_recognition_resnet_model_v1.dat')
def vec(f,box=None,h=500):
    im=Image.open(f).convert('L').convert('RGB'); im=im.crop(box) if box else im; im=im.resize((int(h*im.width/im.height),h),Image.BICUBIC); a=np.asarray(im).copy(); d=det(a,1)
    if not d: return None
    r=max(d,key=lambda q:q.confidence).rect; return np.array(net.compute_face_descriptor(a,sp(a,r),20))
if __name__=='__main__':
    ref=vec(sys.argv[1])
    for f in sys.argv[2:]: v=vec(f); print('no face' if v is None else f'{np.linalg.norm(v-ref):.2f}',f)
