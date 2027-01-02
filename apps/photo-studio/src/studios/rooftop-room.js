// The Rooftop, its equipment and the houses around it: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {pi,V} from './forms.js'
import {locationKit} from './location.js'
export function room(t){
 const {group,box,cyl,rod,hoop}=t
 group('Roof')
 box('deck',0,-.16,0,18,.32,20)
 for(let s of [-1,1]){
  box('cement',s*8.9,.39,0,.2,.78,20)
  box('cement',0,.39,s*9.9,18,.78,.2)
  box('zinc',s*8.9,.788,0,.238,.039,20)
  box('zinc',0,.788,s*9.9,18,.039,.238)
 }
 group('Service hut',6.65,0,-6.6)
 for(let x of [-1.81,1.81])cyl('steel',x,0,1.62,.048,2.779)
 for(let j of [0,1,2,3])box('zinc',-1.45,.456+j*.524,1.65,.079,.079,.046)
 box('brick',0,1.41,0,3.7,2.82,3.2)
 box('zinc',0,2.84,0,3.88,.15,3.35)
 box('steel',-.82,1.13,1.616,1.19,2.26,.126)
 group('Tank',-6.168,0,-7.48).scale.y=.897
 for(let j=0;j<7;j++){
  const h=2.612+j*.319
  hoop('steel',0,h,0,1.166,.023,128).rotation.x=pi/2
  for(let a of [.22,1.53,3.35,4.59]){
   const x=1.18*Math.sin(a),z=1.18*Math.cos(a)
   box('steel',x,h,z,.152,.074,.038).rotation.y=a
   for(let k of [-.049,.049])rod('zinc',[x+k*Math.cos(a),h,z-k*Math.sin(a)],[x+k*Math.cos(a)+.033*Math.sin(a),h,z-k*Math.sin(a)+.033*Math.cos(a)],.013)
  }
 }
 for(let j=0;j<64;j++){
  const a=pi*j/32
  cyl('steel',1.159*Math.sin(a),2.56,1.159*Math.cos(a),.006,2.061,.006,6)
  if(j%4===0)rod('steel',[1.21*Math.sin(a),4.626,1.21*Math.cos(a)],[0,5.195,0],.011)
 }
 cyl('steel',0,5.145,0,.104,.159)
 for(let s of [-1,1]){
  cyl('steel',1.327,0,s*.245,.027,4.86)
  box('steel',0,2.356,s*.924,2.391,.181,.137)
  box('steel',s*.924,2.358,0,.14,.176,2.394)
 }
 for(let j=0;j<18;j++){
  rod('zinc',[1.327,.23+j*.267,-.237],[1.327,.23+j*.267,.237],.018)
  if(j%3===2&&j>5)hoop('steel',1.49,.23+j*.267,0,.368,.011).rotation.x=pi/2
 }
 for(let a of [-1.1,0,1.1])cyl('steel',1.49+.368*Math.cos(a),2.36,.368*Math.sin(a),.011,2.434)
 cyl('zinc',-.418,0,.516,.08,2.491)
 cyl('wood',0,2.56,0,1.16,2.063,1.16,80)
 cyl('zinc',0,4.623,0,1.206,.54,.063,80)
 cyl('steel',0,2.419,0,1.163,.142,1.163,80)
 for(let s of [-1,1])for(let j of [-1,1]){
  let x=s*.924,z=j*.924
  box('cement',x,.166,z,.49,.332,.49)
  box('steel',x,1.37,z,.141,2.18,.141)
  rod('steel',[x,.325,z],[-x,2.398,z],.05)
  rod('steel',[x,.325,z],[x,2.398,-z],.05)
 }
 group('Vent',3.23,0,-6.73)
 box('zinc',0,.738,0,1.28,1.24,1.88,.045)
 box('black',0,.79,.943,1.04,.799,.026)
 box('zinc',-1.21,.838,0,1.29,.77,.88,.08)
 box('zinc',-1.814,.435,0,.788,.831,.88,.084)
 for(let j=0;j<=16;j++){
  const a=j*pi/32,b=-1.416-.797*Math.sin(a),y=.438+.797*Math.cos(a)
  box('zinc',b,y,0,.041,.098,.902).rotation.z=a
 }
 for(let i=0;i<10;i++)box('zinc',0,.432+.083*i,.969,1.08,.035,.119).rotation.x=.46
 for(let s of [-1,1])for(let j of [-1,1]){
  box('cement',s*.497,.079,j*.74,.354,.158,.34)
  box('steel',s*.561,.78,.949,.047,.914,.071)
  box('zinc',s*.64,.74,.732*j,.045,1.25,.047)
  box('zinc',s*.64,.74,.732*j,.057,.041,1.89)
 }
 for(let x of [-1.565,-.969])box('steel',x,.838,0,.044,.821,.919)
 group('Weather door',5.83,0,-4.921)
 box('steel',0,1.11,.011,1.033,2.154,.026)
 box('black',.419,1.025,.039,.069,.19,.03)
 rod('chrome',[.426,1.071,.098],[.292,1.071,.098],.021)
 for(let y of [.32,1.1,1.96])cyl('chrome',-.526,y,.037,.02,.124)
  for(let j of [-1,1])box('steel',-.545*j,1.121,.055,.042,2.257,.051)
 box('chrome',-.347,.984,.097,.166,.042,.054)
 for(let i=0;i<2;i++){
  cyl('zinc',1.314+i*.138,0,.004,.031,2.46)
  rod('zinc',[1.314+i*.138,2.46,.004],[2.689,2.46,.004],.031)
 }
 group('Plant services')
 for(let s of [-1,1]){
  for(let j=0;j<3;j++){
   const y=.152+j*.102
   rod(j===1?'steel':'zinc',[s*8.695,y,-9.713],[s*8.695,y,9.72],.032)
   rod('zinc',[-8.691,y,9.7*s],[8.696,y,9.7*s],.031)
   for(let i=-9;i<=9;i+=2)box('steel',s*8.701,.239,i,.149,.37,.043)
  }
 }
 for(let [x,z,h] of [[-6,5,1.19],[-5.34,5.7,.965],[6.6,4,1.41]]){
  box('cement',x,.12,z,.955,.24,.955)
  cyl('zinc',x,.22,z,.283,h)
  for(let k=0;k<4;k++)cyl('steel',x,h+.17+k*.074,z,.367,.063,.293)
  cyl('zinc',x,h+.451,z,.422,.166,.055)
 }
 for(let s of [-1,1])for(let x of [-3.265,3.265]){
   group('Roof markers',x,.551,9.713*s).rotation.y=s===1?pi:0
   box('black',0,0,0,.171,.244,.075,.018)
   cyl('lamp',0,-.088,.078,.065,.183)
   for(let j of [-1,1])cyl('steel',0,j*.091,.078,.078,.019)
 }
 for(let j=0;j<12;j++){
  const a=Math.floor(j/3)*pi/2
  group('Bulkhead',Math.sin(a)*9.715+(j%3-1)*5*Math.cos(a)-Math.sin(a),.514,Math.cos(a)*9.715-(j%3-1)*5*Math.sin(a)).rotation.y=a+pi
  box('steel',0,0,0,.224,.284,.075,.028)
  cyl('lamp',0,-.106,.088,.071,.21)
  for(let i of [-1,0,1]){
   cyl('steel',0,i*.104,.088,.092,.014)
   cyl('steel',i*.052,-.107,.157,.006,.219)
  }
 }
 for(let x of [5.01,7.16,7.342,8.356]){
  group('Conduit',x,0,-4.931)
  cyl('zinc',0,.021,0,.023,2.628)
  for(let y of [.317,.88,1.83,2.43])box('steel',0,y,0,.113,.04,.074)
  box('steel',0,.62,.02,.122,.172,.089,.01)
 }
 group('Coping',6.65,2.631,-6.6)
 for(let y of [.067,.144])box('cement',0,y,.0,3.79,.051,3.25)
 // Southern riser, exhaust ducts and support on the return side
 group('South exhaust',4.398,0,4.61)
 for(let i=0;i<2;i++){
   let x=i*1.57
   box('cement',x,.09,0,1.36,.18,2.41)
   box('zinc',x,.634,0,1.29,.966,2.27,.038)
   box('steel',x,.687,-1.139,1.162,.655,.063)
   for(let j=0;j<7;j++)box('zinc',x,.404+.097*j,-1.19,1.096,.043,.163,.009).rotation.x=-.496
   for(let z of [-1.126,-.37,.37,1.126])box('steel',x,.61,z,1.315,.993,.024)
 }
 group('South riser',6.63,0,7.515)
 box('brick',0,1.646,0,3.67,3.29,2.68)
 box('zinc',0,3.319,0,3.87,.148,2.84)
 box('black',-1.045,1.14,-1.36,1.206,2.28,.095)
 box('steel',-1.045,1.107,-1.42,1.103,2.21,.038)
 cyl('lamp',-1.665,2.187,-1.517,.104,.26)
 for(let x of [-.25,-.1,.35,1.17]){
  cyl('zinc',x,0,-1.416,.045,2.873)
  rod('zinc',[x,2.873,-1.416],[1.859,2.873,-1.416],.045)
 }
 group('Cooling riser',-5.681,0,5.14)
 for(let j of [-1,1]){
   box('cement',j*.934,.198,0,.587,.396,.617)
   box('steel',j*.934,1.917,0,.179,3.23,.167)
   rod('steel',[j*.934,.416,-.02],[-j*.934,3.283,-.02],.082)
   cyl('zinc',j*.833,.471,.218,.083,3.06)
 }
 box('steel',0,3.421,0,2.247,.264,2.126)
 cyl('zinc',0,3.527,0,1.049,1.584,1.049,64)
 for(let y of [3.639,4.01,4.389,4.75,5.09])hoop('steel',0,y,0,1.053,.032).rotation.x=pi/2
 group('Door light',5.023,2.02,-4.92)
 cyl('lamp',0,0,0,.116,.277)
 cyl('black',0,.277,0,.138,.074)
}
export function furnish(t){
 const {group,box,cyl,put,rod,hoop}=t,{capture,stand,crate}=locationKit(t)
 group('Drum')
 cyl('cement',0,0,0,.46,.48,.46,128)
 const flats=[]
 for(let s of [-1,1]){
  let g=group(s<0?'White bounce':'Black cutter',s<0?-1.314:1.41,0,s<0?-.22:-.26)
  g.rotation.y=-s*1.707;flats.push(g)
  stand(0,0,1.73)
  box('black',0,.122,-.169,.278,.166,.215,.065).rotation.z=.19
  for(let j of [-1,1]){
   box('steel',j*.305,1.106,.137,.017,1.174,.041)
   box('steel',0,1.106+j*.572,.137,.621,.018,.041)
   rod('chrome',[0,1.106+j*.46,0],[0,1.106+j*.46,.134],.013)
  }
  box(s<0?'white':'black',0,1.106,.137,.607,1.13,.038)
 }
 const tripod=capture(.64,3.4,pi+.18)
 crate(2.154,0,2.763,.654,.416,-.134)
 group('Leads')
 put(new T.TubeGeometry(new T.CatmullRomCurve3([V(-3.96,.012,4.57),V(-2.31,.013,3.29),V(-2.87,.013,2.805),V(-3.49,.013,3.071),V(-3.029,.014,3.258),V(-1.508,.012,2.35),V(-1.182,.012,.084)]),98,.008,7),'black',0,0,0)
 for(let _=0;_<2;_++){
   for(let i=0;i<3;i++){
    const z=-8.828+i*.107
    rod('zinc',[-8.38,.061,z],[2.664,.061,z],.031)
   }
 }
 
 for(let i=0;i<3;i++)hoop('black',2.727,.017+i*.014,1.918,.398+i*.024,.011).rotation.x=pi/2
 put(new T.TubeGeometry(new T.CatmullRomCurve3([V(2.126,.019,2.644),V(2.817,.018,2.355),V(2.794,.018,1.537),V(3.978,.018,1.109),V(5.42,.016,1.635),V(6.742,.018,-4.995)]),96,.009,8),'black',0,0,0)
 return {flats,tripod}
}
export function world(t){
 const {group,box,put,cyl}=t
 const city=group('City')
 let seed=114
 const rand=()=>((seed=seed*16807%2147483647)/2147483647)
 // The 56-metre ring is real geometry, so roofs and chimneys have parallax.
 for(let i=0;i<69;i++){
  const a=2*pi*i/69,d=50+rand()*9,w=3.59+1.85*rand(),h=-2.9+3.92*rand()
  const x=d*Math.sin(a),z=-d*Math.cos(a)
  box('city',x,h-14,z,w,28,w*.81)
  box('city',x,h,z,w+.099,.137,w*.81+.098)
  box('city',x+.1*w,h+.413,z,w*.31,.826,.83)
  if(i%4===1){
   for(let j of [-1,1])box('city',x+j*.45,h+.309,z-.78,.054,.69,.041)
   cyl('city',x,h+.587,z-.78,.618,1.231,.618,16)
   cyl('city',x,h+1.818,z-.78,.66,.33,.023,16)
  }
 }
 // One geometry for the skyline. Preserve local positions for facade randomisation.
 const buildings=city.children.filter(m=>m.name==='city')
 const ps=[],ns=[],ids=[],centres=[]
 for(const o of buildings){
  const g=o.geometry,b=ps.length/3
  for(const i of g.index.array)ids.push(i+b)
  o.updateMatrix();g.applyMatrix4(o.matrix)
  ps.push(...g.attributes.position.array);ns.push(...g.attributes.normal.array);
  for(let i=0;i<g.attributes.position.count;i++)centres.push(o.position.x,o.position.z)
  city.remove(o);g.dispose()
 }
 const shell=new T.BufferGeometry()
 shell.setIndex(ids)
 for(const [key,val,size] of [['position',ps,3],['normal',ns,3],['uv',centres,2]])shell.setAttribute(key,new T.Float32BufferAttribute(val,size))
 put(shell,'city',0,0,0)
 put(new T.SphereGeometry(840,64,32),'sky',0,0,0)
 return city
}
