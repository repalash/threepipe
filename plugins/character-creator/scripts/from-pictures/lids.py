import sys,numpy as np
from PIL import Image,ImageDraw
g=np.load('gnm_head.npz'); n=[str(x) for x in g['vertex_group_names']]; G=lambda k:g['vertex_groups'][n.index(k)]>.5; so=G('eye_sockets'); sk=G('skin'); T=g['quads']; out=[]
E=set()
for q in T:
    c=so[q]
    if c.any() and not c.all():
        for a,b in zip(q,np.roll(q,-1)):
            if so[a] and so[b]: E.add((min(a,b),max(a,b)))
for f,im in zip(sys.argv[2::2],sys.argv[3::2]):
    m=np.load(f); d=np.load(sys.argv[1]); k=int(f.split('-')[-2]); I=Image.open(im).convert('RGB'); S=4; p=m['p']; e=p[so]; 
    for side in (0,1):
        X=m['X']; s=so&((X[:,0]>0)==(side==0)); c=p[s].mean(0); B=(c[0]-80,c[1]-55,c[0]+80,c[1]+55); J=I.crop(tuple(int(v) for v in B)).resize((640,440),Image.LANCZOS); D=ImageDraw.Draw(J); o=np.array([int(B[0]),int(B[1])])
        for a,b in E:
            if s[a]: D.line([tuple((p[a]-o)*S),tuple((p[b]-o)*S)],fill=(255,60,60),width=2)
        L=d['o.landmarks.points'][0,k,0]
        for q in L:
            u=(q-o)*S
            if 0<u[0]<640 and 0<u[1]<440: D.ellipse([u[0]-3,u[1]-3,u[0]+3,u[1]+3],fill=(200,255,0))
        out.append(J)
o=Image.new('RGB',(1280,440*(len(out)//2))); [o.paste(j,(640*(i%2),440*(i//2))) for i,j in enumerate(out)]; o.save('lids.jpg',quality=90)
