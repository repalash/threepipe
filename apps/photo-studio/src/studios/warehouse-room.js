// The Creative Warehouse and its equipment: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {V,pi} from './forms.js'
export function room({group,box,rod,cyl,hoop}){
 group('Factory')
 box('floor',0,-.081,0,14,.162,16)
 box('brick',7.114,3,0,.23,6,16)
 for(const s of [-1,1]){
  box('brick',0,3,8.1*s,14,6,.2)
  box('brick',-7.137,s<0?.45:4.95,0,.29,s<0?.9:1.9,16)
  const roof=group('Timber roof',s*3.5,5.25,0)
  roof.rotation.z=-s*Math.atan(1.5/7)
  for(const x of [-2.47,.0,2.47])box('wood',x,0,0,x===0?1.32:2.24,.16,16)
  for(const x of [-1,1])box('sky',x*1.01,.026,0,.74,.049,16)
  for(let z=-7.75;z<8;z+=.5)box('steel',0,-.098,z,7.18,.043,.039)
  for(const x of [-1.385,-.645,.645,1.385])box('steel',x,-.14,0,.064,.118,16)
  group('Long beams')
  for(const y of [4.17,4.43])box('steel',s*6.86,y,0,.12,.11,16)
  cyl('steel',s*6.32,0,7.64,.063,4.43)
  rod('red',[s*6.59,4.06,-7.96],[s*6.59,4.06,7.96],.055)
  for(let z=-7.5;z<8;z+=1.32)rod('steel',[s*6.59,4.06,z],[s*6.59,4.06,z+.08],.071)
 }
 for(const z of [-7.86,-4,0,4,7.86]){
  group('Bay',0,0,z)
  box('brick',-7.11,2.4,0,.342,3.3,.54)
  for(const s of [-1,1]){
   const x=s*6.756
   for(const a of [-1,1])box('steel',x+a*.086,2.25,0,.027,4.5,.203)
   box('steel',x,2.25,0,.173,4.5,.043)
   box('steel',x,.178,0,.236,.356,.268)
   box('steel',x,4.22,0,.28,.4,.28)
   for(let j=0;j<6;j++){
    const ax=j*1.13,bx=ax+1.13,h=5.68-ax*.214
    rod('steel',[s*ax,4.23,0],[s*ax,h,0],.043,.043,8)
    rod('steel',[s*bx,4.23,0],[s*ax,h,0],.056,.056,8)
    box('steel',s*ax,4.23,0,.187,.26,.19)
   }
   box('steel',s*3.39,4.97,0,6.96,.185,.14).rotation.z=-s*.211
  }
  box('steel',0,4.23,0,13.73,.159,.17)
  for(const y of [4.14,4.32])box('steel',0,y,0,13.81,.028,.224)
 }
 for(const z of [-6,-2,2,6]){
  group('Daylight',-6.98,0,z)
  box('window',-.14,2.45,0,.025,3.12,3.5)
  box('stone',0,.901,0,.416,.136,3.64)
  for(let j=-4;j<=4;j++)box('steel',0,2.45,j*.432,.075,3.13,j%4?.029:.074)
  for(let j=-3;j<=3;j++)box('steel',0,2.468+j*.499,0,.076,j%3?.029:.056,3.51)
 }
 group('Loading door',0,0,7.97)
 for(let i=0;i<52;i++)box('slat',0,i*.07+.034,-.064,4,.069,.057,.012)
 for(const x of [-2.03,2.03])box('steel',x,1.83,-.082,.112,3.66,.225)
 rod('steel',[-2.16,3.76,-.15],[2.16,3.76,-.15],.154)
 for(const z of [-5,.91,5.16])for(const x of [-3.75,0,3.75]){
  group('Pendant',x,0,z)
  const y=3.352-.183*Math.cos(x+z)
  cyl('steel',0,y+.23,0,.011,1.5)
  cyl('steel',0,y+.18,0,.073,.132)
  cyl('steel',0,y,0,.243,.207,.084,48)
  cyl('bulb',0,y-.008,0,.231,.009)
  hoop('steel',0,y,0,.24,.009).rotation.x=pi/2
 }
}
export function furnish(t){
 const {group,box,put,rod,cyl}=t
 const sweep=group('Seamless',0,0,-1.97)
 const points=[[0,2.87],[0,1.185]]
 for(let i=1;i<=96;i++){const a=i*pi/192;points.push([1.18*(1-Math.cos(a)),1.185-1.18*Math.sin(a)])}
 points.push([3.6,.005])
 const g=new T.PlaneGeometry(3,1,1,points.length-1),pos=g.attributes.position
 points.forEach(([z,y],j)=>{for(let i=0;i<2;i++)pos.setXYZ(2*j+i,i*3-1.5,y,z)})
 for(let j=0;j<points.length;j++){
  const a=Math.max(0,Math.min(96,j-1))*pi/192
  for(let i=0;i<2;i++)g.attributes.normal.setXYZ(2*j+i,0,Math.sin(a),Math.cos(a))
 }
 put(g,'paper',0,0,0).name='continuous paper'
 for(let i=0;i<3;i++){const h=2.87+i*.187
  rod(['paper','blue','yellow'][i],[-1.5,h,-.074],[1.5,h,-.074],.081,.081,64)
 }
 const {hoop}=t
 let seed=147
 const rng=()=>((seed=seed*16807%2147483647)/2147483647)
 const tube=(m,p,r,steps=40)=>put(new T.TubeGeometry(new T.CatmullRomCurve3(p.map(a=>V(...a))),steps,r,8),m,0,0,0)
 const line=(m,p,r)=>{for(let i=1;i<p.length;i++)rod(m,p[i-1],p[i],r,r,12)}
 const face=(m,x,y,z,r,d,n=40)=>rod(m,[x,y,z],[x,y,z+d],r,r,n)
 function wheel(x,z){
  cyl('chrome',x,.07,z,.013,.07)
  for(const i of [-1,1])box('chrome',x+i*.021,.069,z+.012,.007,.054,.044,.003)
  rod('black',[x-.018,.047,z+.028],[x+.018,.047,z+.028],.047)
  rod('chrome',[x-.028,.047,z+.028],[x+.028,.047,z+.028],.019)
 }
 function stand(x,z,h){
  cyl('chrome',x,.155,z,.027,h-.155,.017)
  for(const j of [.235,.368,.74*h,h-.1]){
   cyl('black',x,j,z,.036,.042)
   rod('chrome',[x,j+.02,z],[x+.063,j+.02,z],.008)
   cyl('chrome',x+.063,j,z,.009,.048)
  }
  for(let i=0;i<3;i++){
   const a=2.0944*i+.194,X=x+.436*Math.sin(a),Z=z+.436*Math.cos(a)
   rod('chrome',[x,.413,z],[X,.127,Z],.014)
   rod('chrome',[x,.19,z],[X*.66+x*.34,.225,Z*.66+z*.34],.008)
   wheel(X,Z)
  }
 }
 for(const s of [-1,1]){
  stand(s*1.623,-.092,3.286)
  for(let j=0;j<3;j++){
   const h=2.87+j*.187
   rod('chrome',[s*1.5,h,-.074],[s*1.675,h,-.074],.032)
   rod('black',[s*1.503,h,-.074],[s*1.547,h,-.074],.064)
  }
 }
 const flats=[]
 for(const s of [-1,1]){
  const a=group(s<0?'Bolt':'Rings',s*2.72,0,-1.436)
  flats.push(a);a.rotation.y=-s*.429
  box(s<0?'teal':'orange',0,1.46,0,2,2.6,.074,.013)
  for(const j of [-1,1]){
   box('pine',j*.962,1.46,-.093,.071,2.6,.076)
   box('steel',j*.768,.142,0,.061,.051,.696)
   for(const q of [-1,1])wheel(j*.768,q*.287)
  }
  for(const j of [.203,1.071,1.928,2.72])box('pine',0,j,-.089,1.85,.064,.071)
  box('pine',0,1.46,-.134,.074,3.08,.041).rotation.z=-s*.648
  if(s<0){
   const p=[[.19,.742],[-.065,.66],[-.369,-.04],[-.056,.04],[-.229,-.68],[.356,.183],[.063,.11],[.19,.742]].map(([x,y])=>[x,y+1.57,.103])
   line('neon1',p,.016)
   for(const a of p)rod('steel',[a[0],a[1],.04],a,.011)
  }else{
   for(const r of [.422,.565])hoop('neon2',0,1.61,.106,r,.017,112)
   for(let i=0;i<6;i++)rod('steel',[.49*Math.sin(i*1.047),1.61+.49*Math.cos(i*1.047),.05],[.49*Math.sin(i*1.047),1.61+.49*Math.cos(i*1.047),.102],.015)
  }
  box('ply',0,1.46,-.047,1.988,2.59,.022)
 }
 group('Podium')
 cyl('paper',0,.005,0,.39,.878,.39,128)
 const lamps=[]
 for(const s of [-1,1]){
  const g=group('Fresnel',s*3.213,0,.635);lamps.push(g);g.rotation.y=-s*.758
  stand(0,0,1.688)
  box('steel',0,1.687,0,.443,.056,.039)
  for(const i of [-1,1]){
   box('steel',i*.204,1.817,0,.028,.275,.039)
   rod('chrome',[i*.178,1.955,0],[i*.248,1.955,0],.033)
   box('black',i*.231,1.906,0,.025,.134,.026,.011)
  }
  face('black',0,1.957,-.224,.174,.412,56)
  for(let j=0;j<10;j++)hoop(j===8?'chrome':'steel',0,1.957,-.191+j*.043,.174,.009)
  face('bulb',0,1.957,.188,.154,.012)
  for(let j=1;j<=9;j++)hoop('rim',0,1.957,.201,j*.016,.0018)
  for(const i of [-1,1]){
   box('black',.215*i,1.957,.297,.01,.287,.225,.004).rotation.y=i*.586
   box('black',0,1.957+.208*i,.298,.321,.009,.221,.003).rotation.x=-i*.534
  }
  tube('black',[[0,1.91,-.22],[.12,1.424,-.32],[.014,.89,-.143],[.137,.11,-.256],[.64,.014,.246]],.009)
  group('Patch cable',s*3.214,0,.634)
  tube('black',[[0,.012,0],[s*.705,.012,.37],[s*1.166,.012,1.38],[s*.113,.012,2.34],[s*.674,.014,2.716],[s*1.5,.012,2.165],[s*1.239,.012,1.922],[s*.643,.012,2.763],[s*.171,.012,3.185],[-s*1.84,.012,3.54],[-s*2.65,.012,4.169]],.011,153)
 }
 function camera(x,y,z){
  box('black',x,y,z,.247,.152,.106,.021)
  for(const j of [-1,1])box('chrome',x,y+j*.064,z,.247,.025,.109,.008)
  box('black',x,y+.094,z,.082,.054,.079,.014)
  for(let i=0;i<6;i++)face(i%2?'black':'chrome',x,y,z+.056+i*.028,.072-.003*i,.028)
  face('lens',x,y,z+.225,.049,.008)
  box('face',x-.017,y,z-.055,.149,.089,.004)
  cyl('chrome',x+.089,y+.076,z,.021,.022)
 }
 const tripod=group('Capture',-1.433,0,2.628);tripod.rotation.y=pi-.461
 for(let j=0;j<3;j++){
  const x=.575*Math.cos(j*2.094),z=.575*Math.sin(j*2.094)
  rod('chrome',[x,.031,z],[x*.065,1.176,z*.065],.015,.026)
  rod('black',[x*.473,.678,z*.473],[x*.078,1.158,z*.078],.029)
  cyl('black',x,0,z,.034,.064)
 }
 cyl('black',0,1.114,0,.071,.213);rod('steel',[0,1.24,0],[.21,1.171,-.394],.016)
 camera(0,1.396,0)
 function crate(x,y,z,w,h,angle){
  const g=group('Road case',x,y,z);g.rotation.y=angle
  const d=.62*w
  box('case',0,h/2,0,w,h,d,.016)
  for(const s of [-1,1]){
   for(const a of [-1,1]){
    box('chrome',w*s*.5,h/2,d*a*.5,.026,h,.026,.005)
    for(const b of [.019,h-.019])box('chrome',w*s*.5,b,d*a*.5,.071,.058,.071,.011)
   }
   for(const v of [.017,h-.127,h-.013]){
    box('chrome',w*s/2,v,0,.022,.018,d)
    box('chrome',0,v,d*s/2,w,.018,.022)
   }
   box('chrome',s*w*.319,h-.125,d*.5,.065,.102,.016)
   box('black',s*w*.319,h-.125,d*.5+.011,.03,.057,.008)
  }
  box('chrome',0,h*.37,d*.5,.209,.106,.016)
  box('black',0,h*.37,d*.5+.01,.174,.081,.013)
  box('chrome',0,h*.37,d*.5+.02,.158,.018,.007)
  box('tape',w*.31,h*.29,d*.5+.002,.109,.051,.005).rotation.z=.08
 }
 for(const [x,z,a] of [[-4.24,1.764,.453],[-5.31,-2.52,.23],[4.8,-2.4,-.42],[4.46,3.18,-.556],[-4.31,-4.388,.26],[3.439,6.752,2.5],[-5.28,4.19,.38],[3.29,-5.76,2.97],[-2.57,7.179,3.16]]){
  crate(x,0,z,1.17,.68,a);if(z<.3||z>5)crate(x,.685,z,.95,.479,a+.089)
 }
 const colors=['tape','teal','paper','white','yellow','blue','orange','black','red']
 for(let k=0;k<2;k++){
  group('Stock',k?4.35:-4.295,0,k?-3.774:-.349)
  for(let i=0;i<13;i++){
   const x=(i%7)*.164-.493,h=1.67+.83*rng(),z=i<7?0:-.172
   const a=-.09+rng()*.035
   rod(colors[(i+3*k)%9],[x,.005,z],[x+a*h,h,z],.079)
   cyl('black',x+a*h,h,z,.047,.002)
  }
 }
 const work=group('Work bench',4.46,0,-.126);work.rotation.y=-1.29
 box('rim',0,.899,0,5.22,.104,.853,.018)
 for(const j of [-1,1]){
  box('tool',j*2.045,.428,0,.924,.838,.767,.025)
  for(let i=0;i<7;i++){
   box('tool',j*2.045,.095+i*.112,.397,.873,.101,.026,.007)
   box('chrome',j*2.045,.115+i*.112,.43,.21,.015,.061)
  }
  for(const y of [.347,1.27,2.727])box('steel',0,y,-.447,5.271,.078,.069)
  for(const x of [1.64,2.566])box('steel',j*x,1.428,-.457,.05,2.84,.071)
  box('wood',0,2.764,-.302,5.284,.066,.446)
  cyl('bulb',j*1.514,2.11,.137,.144,.164,.048)
  rod('black',[j*1.514,2.25,.137],[j*1.514,2.464,-.421],.021)
  for(let i=0;i<6;i++){
   const x=j*(.325+.282*i)
   cyl(i%2?'tool':'case',x,.952,.12,.097,.136+rng()*.17)
   cyl('chrome',x,.965,.12,.1,.016)
   box('ledger',x,2.866,-.264,.18,.142,.27,.014)
   hoop(colors[i+1],x,1.893,-.298,.072,.023)
   rod('steel',[x,1.948,-.45],[x,1.948,-.25],.011)
   box('black',x,1.44,-.346,.038,.344,.044,.013)
   cyl(colors[i+1],x,1.276,-.346,.033,.148)
  }
  for(let i=0;i<2;i++)hoop('black',j*2.203,1.832,-.271+i*.041,.23,.023)
  for(let i=0;i<3;i++)box('white',.125*j,1.46+i*.34,-.376,.237,.271,.008).rotation.z=j*.101
  camera(j*1.24,1.033,.348)
  const x=1.18*j
  cyl('leather',x,.586,1.05,.212,.074)
  for(let i=0;i<3;i++){
   const dx=Math.cos(i*2.094),dz=Math.sin(i*2.094)
   rod('steel',[x+.229*dx,0,1.05+.229*dz],[x+.162*dx,.59,1.05+.162*dz],.022)
  }
  hoop('chrome',x,.204,1.05,.201,.011).rotation.x=pi/2
 }
 // Reference prints, tape rack, goosenecks, tools and parts drawers
 for(let j=0;j<13;j++){
  const x=-1.89+j*.312,y=2.371+.033*Math.cos(j*17)
  box('white',x,y,-.375,.281,.344,.009).rotation.z=.035*Math.sin(j)
  box('print',x,y+.013,-.368,.251,.274,.009)
  box('tape',x,y+.172,-.362,.086,.041,.01).rotation.z=.21
 }
 for(const sign of [-1,1]){
  for(let j=0;j<5;j++){
   const x=sign*(.344+j*.271)
   rod('chrome',[x,1.631,-.302],[x+.047,1.792,-.302],.009)
   rod('red',[x-.042,1.48,-.302],[x,1.631,-.302],.019)
   rod('red',[x+.058,1.48,-.302],[x,1.631,-.302],.019)
   hoop('chrome',x,1.696,-.293,.027,.006,18)
   for(let i=0;i<3;i++){
    const h=.073+rng()*.216,xx=x+i*.083,z=-.121+rng()*.122
    cyl(colors[(j*2+i)%9],xx,.96,z,.038,h,.038,14)
    cyl('chrome',xx,.96+h,z,.039,.019,.039,14)
    cyl('white',xx,.994,z,.039,.043,.039,14)
   }
  }
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){
   const x=sign*(1.788+j*.178),y=1.007+i*.11
   box('tool',x,y,-.124,.172,.101,.382)
   box('white',x,y,.069,.063,.025,.008)
  }
  for(let j=0;j<7;j++)cyl(j%2?'tape':'black',sign*2.22,.952+j*.048,.256,.103,.045)
  camera(sign*1.951,1.482,-.146)
  const x=2.34*sign
  rod('black',[x,.958,.193],[x+sign*.16,1.71,.193],.022)
  rod('chrome',[x+sign*.16,1.71,.193],[x-sign*.22,1.774,.272],.016)
  cyl('bulb',x-sign*.22,1.651,.272,.112,.052,.046)
  cyl('tool',x-sign*.22,1.663,.272,.132,.113,.045)
  for(let j=0;j<4;j++){const t=sign*(1.832+j*.214);hoop(colors[8-j],t,2.09,-.294,.081,.012,25);hoop('white',t,2.09,-.288,.061,.007,25)}
 }
 box('peg',0,1.882,-.414,5.158,1.629,.051)
 for(const [x,y,z] of [[-5.3,.7,1.94],[-5.49,.88,-3.8],[4.965,2.8,-1.44],[5.36,2.8,.78],[-4.71,.685,-4.267]]){
  group('Fern',x,y,z);cyl('leather',0,0,0,.103,.228,.158)
  for(let j=0;j<21;j++){
   const a=rng()*pi*2,h=.23+rng()*.43,r=.19+rng()*.29
   const p=[]
   for(let i=0;i<=7;i++){
    const u=i/7,b=a+.03*Math.sin(u*4),X=u*r*Math.cos(b),Z=u*r*Math.sin(b),Y=.19+h*u+.197*Math.sin(pi*u)-u*u*(j%3?.59:.044)
    p.push([X,Y,Z])
    if(i>=1)for(const l of [-1,1]){
      const g=new T.PlaneGeometry(1,1,2,6),p=g.attributes.position
      const len=(.11+.064*Math.sin(u*3.14))*(1.2-.4*u)
      for(let k=0;k<p.count;k++){
       const v=.5-p.getY(k),w=p.getX(k)*Math.pow(Math.sin(v*pi),.72)
       p.setXYZ(k,w*len*.46,len*(.48*v-.72*v*v+.12*Math.abs(w)),len*v)
      }
      g.computeVertexNormals();const m=put(g,'leaf',X,Y,Z)
      m.rotation.set(-.74+u*1.22,pi/2-a+l*.96,l*.375,'YXZ')
    }
   }
   tube('leaf',p,.003,10)
  }
 }
 // Working clutter around the marks. Leave the operator path down the centre.
 crate(-2.875,.002,2.376,.916,.478,.329)
 crate(3.914,.002,-1.145,.772,.508,-.31)
 crate(-3.786,.002,-5.44,1.07,.597,.11)
 group('Feeder leads')
 tube('black',[[-3.18,.014,.51],[-2.94,.019,1.174],[-1.982,.014,1.94],[-2.267,.013,2.27],[-2.07,.013,2.654],[-.631,.014,2.424],[.215,.014,2.678],[1.4,.013,2.389],[2.23,.013,2.418],[2.725,.013,1.85],[3.137,.013,.635]],.012,163)
 for(let j=0;j<3;j++)hoop('black',1.986+j*.043,.014+j*.012,2.086,.316-.03*j,.012).rotation.x=pi/2
 group('West radiator',-6.6,0,1.93)
 for(let i=0;i<17;i++)box('steel',0,.395,.104*i,.227,.715,.066,.028)
 rod('rim',[0,.155,-.57],[0,.155,2.62],.053)
 for(const s of [-1,1]){
  group('Tie downs',s*3.18,0,.643)
  for(const j of [-1,1]){
   box('case',j*.121,.104,.034,.192,.18,.28,.065).rotation.z=-j*.319
   box('red',j*.121,.181,.034,.034,.029,.251,.013).rotation.z=-j*.319
  }
 }
 group('Film cart',-4.283,0,-2.934)
 for(const j of [-1,1])for(const s of [-1,1]){
  cyl('chrome',s*.536,.12,j*.324,.018,.961)
  wheel(s*.536,j*.324)
 }
 for(const h of [.183,.533,.883])box('steel',0,h,0,1.12,.067,.69,.012)
 for(let i=0;i<7;i++)cyl(i%2?'blue':'black',.13*i-.44,.918,.174,.061,.149+.184*rng())
 camera(0,1.012,-.174)
 group('Prints',4.46,0,-.126).rotation.y=-1.29
 for(let j=0;j<17;j++){
  const x=-1.478+j*.17,h=.073+rng()*.17
  box(j%3?'ledger':'white',x,2.788+h*.5,-.329,.135,h,.181,.008)
  box('tape',x,2.824,-.234,.098,.028,.008)
 }
 for(let j=0;j<6;j++){
   const x=.422+j*.071
   box('case',x,1.356,-.309,.017,.19,.017)
   cyl('chrome',x,1.421,-.309,.006,.161)
 }
 for(const s of [-1,1]){
  group('Vent fins',s*3.213,0,.635).rotation.y=-s*.758
  for(let j=0;j<4;j++)hoop('rim',0,1.957,.205,.12+j*.008,.002,68)
  rod('steel',[-.221,1.957,0],[.22,1.957,0],.019)
 }
 group('Spare lights',3.763,0,5.879)
 stand(0,0,1.77)
 face('steel',0,1.845,0,.224,-.368)
 face('bulb',0,1.845,-.366,.182,-.006)
 group('South chain' ,2.26,0,7.7)
 for(let j=0;j<55;j++)hoop('steel',0,.344+j*.061,0,.039,.009,12).rotation.y=(j%2)*1.22
 return {flats,sweep,lamps,tripod}
}
