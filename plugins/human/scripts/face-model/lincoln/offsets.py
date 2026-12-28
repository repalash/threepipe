# writes FACE_WORK/lincoln/out: the surface, the numbers and the camera for the page
from scan import *
import scipy.sparse as sp
from PIL import Image
O=D+'out/'; os.makedirs(O,exist_ok=True); P=np.load(D+'target.npy'); q=P0
w=smooth(q[:,1],-.135,-.1)[:,None]; import shape as SHP; d=(P-SHP.shape(np.load(D+'x.npy'))[0])*w; s=np.abs(d).max(); print('surface: mean mm',(np.linalg.norm(d,axis=1).mean()*1e3).round(2),'max',(s*1e3).round(1)); np.round(d/s*32767).astype(np.int16).tofile(O+'surface.bin')
c=np.load(D+'cam.npy'); th=np.linalg.norm(c[:3]); json.dump({'surface':float(s),'modes':json.load(open(D+'modes.json'))['modes'],'camera':{'turn':c[:3].tolist(),'shift':c[3:5].tolist(),'distance':float(np.exp(c[5])),'fov':float(np.degrees(2*np.arctan(2193/2/np.exp(c[6]))))}},open(O+'person.json','w'))
im=Image.open(D+'photo.png').convert('L'); print(im.size); im.save(O+'photo.jpg',quality=90); print(os.listdir(O))
