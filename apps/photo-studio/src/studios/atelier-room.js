// The Jewellery Atelier and what lies on its bench: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {pi} from './forms.js'
export function shell({group,box,rod,cyl,hoop}){
 group('Envelope')
 box('floor',1.8,-.04,1.7,3.6,.08,3.4)
 box('lime',1.8,2.7,1.7,3.6,.10,3.4)
 box('lime',1.8,1.325,-.06,3.8,2.65,.12)
 box('lime',1.8,1.325,3.46,3.8,2.65,.12)
 for(let x of [-.06,3.66])box('lime',x,1.325,1.7,.12,2.65,3.4)
 for(let x of [.017,3.583])box('walnut',x,.057,1.7,.035,.114,3.4,.004)
 for(let z of [.017,3.383])box('walnut',1.8,.057,z,3.6,.114,.035,.004)
 group('Frieze')
 for(let j=0;j<3;j++)for(let s of [-1,1]){
  const r=.059-j*.014,y=2.628-j*.025
  box('walnut',1.8,y,1.7+s*(1.7-r*.5),3.6,.024,r)
  box('wood',1.8+s*(1.8-r*.5),y,1.7,r,.024,3.4)
 }
 group('South door')
 box('walnut',1.8,1.06,3.373,.90,2.12,.06,.006)
 for(let x of [1.32,2.28])box('wood',x,1.1,3.358,.078,2.2,.098,.007)
 box('wood',1.8,2.164,3.351,1.04,.09,.098,.005)
 for(let [y,h] of [[.47,.64],[1.47,1.04]]){
  box('shadow',1.8,y,3.34,.688,h,.021)
  box('wood',1.8,y,3.325,.66,h-.03,.032,.012)
 }
 box('brass',2.138,1,3.32,.042,.174,.031,.005)
 rod('brass',[2.14,1.04,3.32],[2.14,1.04,3.261],.017)
 rod('brass',[2.14,1.04,3.261],[2.015,1.04,3.261],.012)
 group('Shutter',.775,0,0);box('lime',-.03,1.327,.89,.071,2.65,1.78)
 box('glass',.01,1.52,.90,.015,1.32,1.4)
 for(const z of [.2,1.6])box('wood',.043,1.52,z,.101,1.42,.066,.006)
 for(const y of [.86,2.18])box('wood',.043,y,.9,.154,.067,1.46,.007)
 for(let j=0;j<26;j++)box('wood',.088,.924+j*.048,.9,.05,.006,1.337,.001).rotation.z=.49
 for(const z of [.42,1.38])cyl('ink',.09,.91,z,.0022,1.24)
 group('Bench')
 box('work',1.8,.8475,.535,1.8,.045,.97,.006)
 box('wood',1.8,.774,.953,1.8,.1,.1,.005)
 function drawer(x,y,z,w,h){
  box('wood',x,y,z,w-.007,h-.005,.031,.004)
  box('walnut',x,y,z+.017,w-.035,h-.032,.005,.002)
  box('wood',x,y,z+.02,w-.044,h-.041,.004,.001)
  if(w>.35){
   for(const s of [-1,1])rod('brass',[x+s*.064,y,z+.015],[x+s*.064,y,z+.042],.006)
   rod('brass',[x-.078,y,z+.043],[x+.078,y,z+.043],.0065)
  }else{
   box('brass',x,y,z+.018,.066,.029,.008,.003)
   box('tag',x,y,z+.023,.054,.017,.003)
   box('brass',x,y-.022,z+.028,.052,.012,.023,.004)
  }
 }
 for(const x of [1.13,2.47]){
  box('walnut',x,.413,.519,.458,.826,.884,.009)
  for(let i=0;i<5;i++)drawer(x,.123+i*.154,.98,.443,.151)
 }
 box('walnut',1.8,1.855,.179,1.8,.934,.344,.008)
 for(let i=0;i<4;i++){
  let x=1.125+i*.45
  box('wood',x,1.855,.36,.445,.92,.033,.005)
  box('walnut',x,1.855,.378,.352,.821,.014,.007)
  const u=x+(i%2?-.18:.18)
  cyl('brass',u,1.479,.412,.007,.176)
  for(let y of [1.505,1.634])rod('brass',[u,y,.381],[u,y,.412],.005)
 }
 for(let x of [1.37,2.23])box('strip',x,1.382,.278,.7,.019,.039,.007)
 for(let side of [-1,1]){
  const high=side>0,h=high?2.18:.875,len=high?1.60:1.5
  const bank=group(high?'Instrument chest':'Storage',high?3.117:0,0,high?.8:2.5)
  bank.rotation.y=-side*pi/2
  box('walnut',0,h/2,.177,len,h,.354)
  let count=high?12:5
  for(let i=0;i<5;i++)for(let j=0;j<count;j++)drawer((i-2)*len/5,.063+(j+.5)*(h-.093)/count,.371,len/5-.015,(h-.093)/count)
  box('wood',0,h,.209,len,.039,.417,.004)
 }
 group('Upper return')
 for(let side of [-1,1]){
  const x=1.8+side*.787
  box('walnut',x,1.135,.153,.218,.526,.272,.006)
  for(let i=0;i<5;i++)drawer(x,.932+i*.101,.296,.206,.098)
 }
 group('Trim')
 for(let x of [.9,1.35,1.8,2.25,2.7])box('walnut',x,1.376,.34,.014,.021,.059,.002)
 for(let y of [1.376,2.322])box('wood',1.8,y,.367,1.8,.027,.041,.003)
 box('walnut',1.8,.88,.071,1.8,.047,.049,.002)
 box('brass',1.8,.82,1.005,1.8,.006,.008)
 for(let j of [-1,1]){
  box('wood',1.8+j*.207,.781,1.011,.404,.072,.014,.004)
  rod('brass',[1.8+j*.209,.778,1.017],[1.8+j*.209,.778,1.036],.016)
 }
 group('Stool',1.785,0,1.42)
 cyl('brass',0,.023,0,.141,.03,.105);cyl('ink',0,.053,0,.039,.43,.032);cyl('brass',0,.30,0,.034,.141)
 cyl('leather',0,.456,0,.18,.082,.18,80);hoop('brass',0,.46,0,.181,.004).rotation.x=pi/2
 hoop('leather',0,.532,0,.169,.012).rotation.x=pi/2
 for(let i=0;i<4;i++){
  let x=.17*Math.cos(i*pi/2),z=.17*Math.sin(i*pi/2)
  rod('brass',[0,.111,0],[x,.063,z],.016);cyl('ink',x,0,z,.022,.059)
 }
 group('Box',1.8,.87,.48)
 box('deck',0,.006,0,.3,.012,.30,.00034)
 box('back',0,.129,-.146,.29,.24,.004)
 for(let s of [-1,1]){
  box(s<0?'left':'right',s*.146,.131,0,.004,.236,.29)
  for(let z of [-.146,.146])box('ink',s*.146,.128,z,.014,.26,.014,.001)
  for(let y of [.008,.251])box('ink',s*.146,y,0,.015,.014,.30,.001)
 }
 box('ink',0,.251,-.146,.30,.016,.016)
 box('ink',0,.251,.146,.30,.014,.014)
 box('ink',0,.256,-.127,.296,.009,.037,.003)
 box('back',0,.248,-.127,.256,.004,.033)
}
function brilliant(){
 const out=[],point=(r,y,t)=>[.00437*r*Math.cos(t),y,.00437*r*Math.sin(t)]
 const tri=(a,b,c)=>out.push(...a,...b,...c)
 for(let i=0;i<8;i++){
  let a=i*pi/4,b=a+pi/4,m=(a+b)*.5
  const t=e=>point(.56,.00123,e),s=e=>point(.795,.00088,e),g=e=>point(1,0,e),p=e=>point(.74,-.00082,e)
  tri([0,.00123,0],t(b),t(a));tri(t(a),t(b),s(m))
  tri(s(m),g(m),g(a));tri(s(m),g(b),g(m));tri(s(m),g(a),t(a));tri(s(m),t(b),g(b))
  tri(p(m),g(a),g(m));tri(p(m),g(m),g(b));tri(g(a),p(m),[0,-.00277,0]);tri(p(m),g(b),[0,-.00277,0])
 }
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(out,3));geo.computeVertexNormals();return geo
}
export function outfit(tools){
 const {group,box,cyl,rod,hoop,put}=tools
 group('Strip',1.938,1.009,.48)
 box('ink',0,0,0,.012,.168,.104,.004)
 box('mini',-.006,0,0,.003,.152,.089,.003)
 group('Lamp',1.048,.87,.48)
 cyl('brass',0,0,0,.083,.017,.08);cyl('brass',0,.017,0,.078,.019,.034)
 const pts=[[0,.032,0],[0,.177,0],[-.066,.461,-.068],[.156,.407,.057]]
 pts.forEach(([x,y,z],i)=>{
   if(i)for(const b of [-.011,.011])rod('brass',[x,y,z+b],[pts[i-1][0],pts[i-1][1],pts[i-1][2]+b],.006)
   rod('brass',[x,y,z-.022],[x,y,z+.022],.023)
   rod('ink',[x,y,z+.022],[x,y,z+.026],.009)
 })
 const lamp=group('Shade',1.204,1.277,.537);lamp.rotation.z=.41;lamp.rotation.x=.078
 const profile=[[.039,.019],[.042,.017],[.05,.012],[.065,.004],[.076,-.006],[.086,-.021],[.094,-.041],[.098,-.06],[.099,-.078],[.098,-.08],[.093,-.08],[.09,-.05],[.077,-.026],[.046,.01]]
 put(new T.LatheGeometry(profile.map(a=>new T.Vector2(...a)),80),'brass',0,0,0)
 for(let h of [-.078,-.071,.014])hoop('brass',0,h,0,h>0?.047:.099,.0016,80).rotation.x=pi/2
 for(let h of [.041,.047,.053,.059])hoop('ink',0,h,0,.027,.0016,48).rotation.x=pi/2
 cyl('brass',0,.017,0,.035,.044,.028)
 cyl('bulb',0,-.08,0,.093,.003)
 hoop('brass',0,-.079,0,.096,.004).rotation.x=pi/2
 for(let i=0;i<3;i++){
  const x=[1.246,1.501,2.341][i],z=[.715,.594,.581][i]
  const tray=group('Velvet '+i,x,.87,z);tray.rotation.y=i===0?.082:-.11
  box('velvet',0,.008,0,.22,.015,.146,.004)
  for(let j of [-1,1]){
   box('velvet',j*.105,.019,0,.01,.036,.146,.003)
   box('velvet',0,.019,j*.068,.206,.036,.01,.003)
  }
  for(let j=-2;j<=2;j++)rod('velvet',[-.101,.015,.024*j],[.101,.015,.024*j],.0125)
  for(let j of [-1,1])box('velvet',j*.037,.021,0,.006,.018,.129,.001)
  for(let j=0;j<(i?1:2);j++){
    hoop('gold',j*.068,.03,j*.048-.012,.0097,.0016)
    put(brilliant(),'gem',j*.068,.04,j*.048-.012)
  }
 }
 group('Tools')
 for(let i=0;i<3;i++){
  const x=2.05+i*.101,h=.087+.051*(i%3)
  cyl('ink',x,.87,.306,.041,h)
  for(let j=0;j<7;j++)cyl(j===4?'brass':'rubber',x,.873+h*j/8,.306,.042,.003)
  cyl('metal',x,.87+h,.306,.033,.002)
  cyl('optic',x,.873+h,.306,.027,.001)
 }
 cyl('brass',1.237,.87,.312,.043,.104)
 cyl('ink',1.237,.974,.312,.04,.001)
 for(let i=0;i<7;i++){
  let a=i*2.4,x=1.237+.059*Math.cos(a),z=.312+.058*Math.sin(a),y=1.031+.019*Math.cos(i*7)
  rod(i%2?'wood':'brass',[1.237,.877,.312],[x,y,z],.004,.005)
  rod('metal',[x,y,z],[x,y+.02,z],.005)
  rod('wood',[x,y+.02,z],[x,y+.052,z],.007,.001)
 }
 box('wood',1.402,.885,.218,.153,.03,.061,.003)
 for(let i=0;i<9;i++)cyl('metal',1.341+i*.015,.90,.218,.003,.082+i*.006)
 for(let i=0;i<3;i++)for(const s of [-1,1])rod(i?'metal':'brass',[1.369+i*.046,.875,.77],[1.463+i*.046+s*.007,.875,.864],.0033,.0012)
 for(let x of [1.246,2.573]){
  cyl('brass',x,.87,.498,.037,.04);cyl('brass',x,.912,.498,.038,.007)
  cyl('brass',x,.919,.498,.007,.008)
 }
 cyl('ink',2.099,.87,.58,.027,.053,.018)
 cyl('brass',2.099,.923,.58,.021,.004);cyl('optic',2.099,.927,.58,.018,.002)
 for(const s of [-1,1]){
  const frame=group('Technical study',s<0?.044:2.235,s<0?1.358:1.161,s<0?2.48:.052)
  if(s<0)frame.rotation.y=pi/2;else frame.scale.setScalar(.75)
  box('brass',0,0,0,.365,.509,.021,.004)
  box('paper',0,0,.013,.343,.485,.009)
  for(let j=0;j<2;j++){
   hoop('wood',0,.106-j*.21,.018,.062,.0011).scale.x=j?1:.84
   hoop('wood',0,.106-j*.21,.018,.055,.001)
   hoop('wood',0,.166-j*.21,.018,.021,.001,8)
   box('wood',0,.029-j*.21,.018,.238,.00065,.001)
  }
 }
  // A shop-worn walnut tray of gravers, a brass wire gauge and a pin vise.
 group('Engraver case',2.364,.87,.816).rotation.y=-.18
 box('wood',0,.013,0,.31,.026,.215,.005)
 box('leather',0,.028,0,.293,.007,.199,.002)
 for(let i=-2;i<=2;i++){
  const z=i*.037
  rod('walnut',[.106,.047,z],[.039,.047,z],.0155,.010)
  rod('brass',[.11,.047,z],[.105,.047,z],.012)
  rod('brass',[.04,.047,z],[.024,.047,z],.01,.008)
  rod('metal',[.024,.047,z],[-.104,.047,z],.0044,.0025+i*.0009)
  for(let x of [-.069,.015])box('wood',x,.037,z,.014,.012,.037)
 }
 group('Wire gauge',2.122,.87,.813).rotation.y=.36
 box('brass',0,.002,0,.148,.004,.069,.004)
 for(let j=0;j<2;j++)for(let i=0;i<9;i++)
   cyl('iron',-.058+i*.0145,.004,.016-j*.03,.0024+i*.00027+j*.001,.0003)
 // Spring clips and edge binding on the tent
 group('Edge binding',1.8,.87,.48)
 for(let s of [-1,1]){
   for(let i=0;i<6;i++)box('rubber',s*.146,.028+.037*i,.15,.009,.009,.003)
   for(let z of [-.127,.122]){
    box('ink',s*.146,.252,z,.018,.01,.027,.002)
    rod('brass',[s*.146,.257,z],[s*.146,.259,z],.003)
   }
   box('ink',s*.123,.256,-.005,.04,.004,.296)
 }
 // Shelves on the sideboard
 group('Sideboard objects',.205,.895,2.09)
 for(let i=0;i<6;i++){
   let z=.22+i*.124,h=.105+.07*Math.sin(i*7.4)
   cyl('bronze',0,0,z,.045,h)
   cyl('brass',0,h,z,.048,.008)
   cyl('ink',0,h+.008,z,.012,.014)
   cyl('walnut',0,.014,z,.046,.011)
 }
 for(let i=0;i<4;i++){
   box('leather',.026,.025+i*.05,-.109,.217,.05,.26,.01)
   box('brass',.135,.026+i*.05,-.109,.009,.024,.043,.003)
 }
 group('Reference library')
 for(let i=0;i<9;i++){
  const x=1.547+i*.044,h=.194+.069*Math.sin(2.04*i)**2
  box(i===5?'leather':i%3?'walnut':'iron',x,.87+h/2,.135,.046,h,.16,.004)
  for(let y of [.893,.906,.85+h])box('brass',x,y,.216,.043,.002,.003)
  box('tag',x,.87+h*.66,.216,.029,.032,.003)
 }
 for(let i=0;i<4;i++){
  const x=2.331+.081*i
  cyl('bronze',x,.87,.403,.033,.095)
  cyl('paper',x,.895,.403,.034,.042)
  cyl('brass',x,.966,.403,.035,.01)
  cyl('ink',x,.977,.403,.009,.009)
 }
 for(let j=0;j<2;j++){
  const frame=group('Proportion studies',1.265+.233*j,1.176,.041)
  frame.rotation.z=.049*(1-2*j)
  box('walnut',0,0,0,.23,.307,.028,.004)
  box('paper',0,0,.016,.211,.288,.005)
  for(let i=0;i<5;i++)hoop('wood',0,.043,.019,.064-.006*i,.00069,8+j*16).rotation.z=i*.13
  for(let i=0;i<7;i++)box('wood',0,-.051-i*.008,.019,.144-.008*(i%3),.00071,.001)
 }
}
