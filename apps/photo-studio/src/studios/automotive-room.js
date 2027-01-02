// The hall of the Automotive Studio and its equipment: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {MeshoptDecoder as decoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import {pi} from './forms.js'
export function hall({box,group,put,cyl,hoop,rod}){
 const shell=group('Cyclorama')
 // Quarter sweeps around a rounded rectangle, including toroidal corner pieces.
 const rows=[],pts=[],ix=[]
 for(let k=0;k<=40;k++){
  const a=k*pi/80,r=2.2*(.001+Math.sin(a))
  const row=[]
  for(const side of [-1,1]){
    const arc=[]
    for(let j=0;j<=36;j++){
     const t=j*pi/72
     arc.push([side*(9.7978+r*Math.sin(t)),-7.7978-r*Math.cos(t)])
    }
    arc.push([side*(9.7978+r),7.2])
    row.push(...(side===1?arc:arc.reverse()))
  }
  rows.push([row,2.2*(1-Math.cos(a))])
 }
 rows.push([rows.at(-1)[0],7.74])
 for(const [row,y] of rows)row.forEach(([x,z],i)=>{
  const n=pts.length/3,L=row.length
  if(i&&n>=L)ix.push(n-1-L,n-1,n,n-1-L,n,n-L)
  pts.push(x,y,z)
 })
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.setIndex(ix);g.computeVertexNormals()
 put(g,'wall',0,-.0004,0)
 box('floor',0,-.05,1,24,.1,22)
 const deck=group('Rotary floor')
 cyl('disc',0,.0004,0,3.5,.006,3.5,240)
 hoop('alloy',0,-.008,0,3.516,.019,256).rotation.x=pi/2
 group('Bay')
 box('roof',0,9.04,1,24,.08,22)
 box('dark',0,4.5,12,24,9,.12)
 box('shutter',0,2.7,11.9,6.4,5.4,.09)
 for(const s of [-1,1]){
  box('dark',s*11.94,4.5,9.6,.12,9,4.8)
  box('steel',s*2.98,4.5,7.25,.23,9,.28)
 }
 for(let j=0;j<8;j++){
  const z=-9+j*2.85
  for(const y of [7.96,8.71])box('steel',0,y,z,23.9,.11,.13)
  for(let i=0;i<20;i++)rod('steel',[-11.9+i*1.19,7.96+i%2*.75,z],[-10.71+i*1.19,8.71-i%2*.75,z],.047,.047,10)
 }
 const sky=group('Floating silk',0,4.6,0)
 box('skirt',0,.26,0,10,.5,5,.046);box('silk',0,.012,0,9.934,.028,4.934,.008)
 for(const a of [-1,1]){
   box('steel',0,.035,2.49*a,10.045,.072,.082)
   box('steel',0,.498,2.49*a,10.045,.038,.082)
   box('steel',a*4.98,.034,0,.076,.07,5)
   for(let j=-6;j<=6;j++){
     box('steel',j*.758,.251,2.505*a,.022,.48,.014)
     box('alloy',j*.758,.431,2.521*a,.045,.061,.022)
   }
 }
 return {shell,deck,sky}
}
export async function rig(tools,files){
 const [doc,b]=await Promise.all([fetch(files+'kit.json').then(r=>r.json()),fetch(files+'kit.bin').then(r=>r.arrayBuffer()),decoder.ready])
 const tripod=tools.group('Capture camera',-2.36,0,6.13);let cart
 for(const {name,mat,off,v,i,a,b:len} of doc.parts){
   const bytes=new Uint8Array(12*v),indices=new Uint32Array(i)
   decoder.decodeVertexBuffer(bytes,v,12,new Uint8Array(b,off,a))
   decoder.decodeIndexBuffer(new Uint8Array(indices.buffer),i,4,new Uint8Array(b,off+a,len))
   const p=new Float32Array(v*3),n=new Float32Array(v*3),ar=new Int16Array(bytes.buffer)
   for(let j=0;j<v;j++)for(let k=0;k<3;k++){
    p[j*3+k]=ar[j*6+k]/14000;n[j*3+k]=ar[j*6+k+3]/32767
   }
   const g=new T.BufferGeometry()
   g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('normal',new T.BufferAttribute(n,3));g.setIndex(new T.BufferAttribute(indices,1))
   if(!cart&&name.startsWith('Cart'))cart=tools.group('Tether cart',2.55,0,6.01)
   const m=mat==='lcd'?(cart?'display':'finder'):mat==='red'?'tail':mat==='trim'||mat==='tick'?'alloy':mat==='lens'?'glass':mat==='rubber'?'rubber':'steel'
   tools.put(g,m,0,0,0).name=name
 }
 tripod.rotation.y=-.37;cart.rotation.y=-.26;return {tripod,cart}
}
export async function gear(t,files){
 const {group,box,rod,cyl,hoop}=t,{cart,tripod}=await rig(t,files),strips=[],lines=[]
 const rigging=group('Bay · shutter and joists'),hangers=[]
 for(let i=0;i<72;i++)box('steel',0,.04+.075*i,11.84,6.44,.013,.024)
 for(let i=-8;i<=8;i++)box('steel',1.41*i,8.9,1,.085,.18,21.9)
 const link=new T.TorusGeometry(.021,.006,5,10).toNonIndexed(),chain=new T.BufferGeometry()
 const coords=[],normals=[]
 for(let j=0;j<134;j++){
   const q=link.clone().scale(1,1.62,1).rotateY(j%2*pi/2+.25).translate(0,7.68-j*.043,0)
   coords.push(...q.attributes.position.array);normals.push(...q.attributes.normal.array)
 }
 chain.setAttribute('position',new T.Float32BufferAttribute(coords,3))
 chain.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
 for(let i=-1;i<=1;i++)for(const s of [-1,1]){
   const offset=rigging.children.length;const x=i*4.42,z=s*2.21
   box('carbon',x,7.78,z,.28,.29,.45,.035)
   lines.push(cyl('alloy',x,0,z,.012,1))
   t.put(chain,'chain',x+.061,0,z)
   for(let j=0;j<4;j++)hoop('steel',x+.1+j*.018,7.48,z,.26,.014)
   for(const a of rigging.children.slice(offset)){a.userData={x:a.position.x,z:a.position.z};hangers.push(a)}
 }
 for(const s of [-1,1]){
  group('Service',s*2.98,0,7.25)
  for(let i=0;i<4;i++)cyl(i%2?'steel':'alloy',s*(i*.051+.17),0,0,.021,9)
  for(const i of [-1,1])box('steel',0,4.5,.147*i,.34,9,.034)
  box('steel',s*.25,1.74,-.22,.4,.53,.19,.02)
  for(const i of [0,1,2])box(i===1?'tail':'alloy',s*(.14+i*.077),1.8,-.32,.04,.06,.02)
  box('shutter',s*4.2,1.14,4.53,1.15,2.25,.11)
  box('alloy',s*3.8,1,4.45,.16,.03,.08)
  box('steel',s*1.9,.46,4,3.4,.92,.78)
  box('alloy',s*1.9,.94,4,3.46,.044,.84)
  for(let j=0;j<4;j++){
   const x=s*(.65+j*.82)
   box('dark',x,.49,3.59,.78,.796,.024)
   box('alloy',x,.81,3.56,.23,.023,.055)
   for(let i=0;i<=j;i++)cyl('steel',x+i*.13,.97,3.86,.05,.11+.07*i)
  }
  for(let i=0;i<3;i++){
    const h=1.46+i*.4
    box('steel',1.96*s,h,4.395,3.27,.05,.42)
    for(let j=0;j<11;j++)box(j%4===0?'shutter':'dark',s*(.66+j*.259),h+.15,4.38,.225,.21+.042*Math.sin(i+j),.278,.018)
  }
  for(let j=0;j<4;j++){
    const x=s*(.65+j*.79)
    cyl('steel',x,2.65,3.42,.213,.137,.06)
    cyl('amber',x,2.635,3.42,.196,.023)
    cyl('steel',x,2.77,3.42,.009,5.34)
  }
  for(const [x,y,z] of [[0,2.52,-.265],[0,5.24,-.265],[-.09,2.31,.285],[-.09,3.18,.285],[1.44,2,4.16],[3.33,2.24,4.16]]){
    box('steel',s*x,y,z+(z===.285?-.12:.12),.25,.51,.17,.025)
    cyl('amber',s*x,y-.12,z,.055,.24)
    for(let i=-2;i<=2;i++)hoop('steel',s*x,y+i*.072,z,.073,.007).rotation.x=pi/2
  }
  box('steel',s*2,.0004,7.6,3.98,.002,.14)
  for(let i=0;i<3;i++)box('alloy',s*2,.002,7.55+.05*i,3.98,.002,.005)
  const arm=group(s<0?'Left strip':'Right strip',s*5.86,0,-2)
  strips.push(arm);arm.rotation.y=-s*1.04
  for(const a of [-1,1]){
   box('steel',.26*a,.14,0,.05,.07,.91)
   for(const b of [-1,1]){
    cyl('alloy',a*.26,.098,b*.407,.026,.049)
    rod('alloy',[a*.26-.036,.057,b*.407],[a*.26+.036,.057,b*.407],.019)
    rod('rubber',[a*.26-.028,.058,b*.407],[a*.26+.028,.058,b*.407],.056)
    rod('steel',[a*.26,.16,b*.42],[0,.76,-.15],.022)
   }
   box('steel',a*.122,1.45,0,.034,2.12,.31)
  }
  cyl('steel',0,.11,-.23,.036,1.65)
  box('carbon',0,1.45,-.083,.251,2.1,.25,.018)
  box(s<0?'left':'right',0,1.45,.15,.198,2.05,.015)

 }
 for(const [x,z] of [[3.42,6.25],[-3.59,6.3],[5.08,8.32],[-5.22,8],[4.44,4.3],[-4.7,4.6]]){
  const c=group('Flight case',x,0,z);c.rotation.y=x*.09
  box('carbon',0,.4,0,.886,.612,.553,.016)
  for(const y of [.1,.55,.71])for(const s of [-1,1]){
   box('alloy',0,y,s*.28,.91,.025,.02)
   box('alloy',s*.45,y,0,.02,.025,.57)
  }
  for(const s of [-1,1])for(const b of [-1,1]){
    box('alloy',s*.45,.4,b*.28,.026,.61,.03)
    box('alloy',s*.28,.53,b*.29,.081,.12,.014,.006)
    box('steel',s*.28,.53,b*.299,.045,.077,.01)
    rod('rubber',[s*.395,.05,b*.23],[s*.35,.05,b*.23],.05)
  }
 }
 group('Catwalk',-6.82,0,9.37)
 box('steel',0,2.22,0,4.65,.14,1.1)
 for(let i=0;i<5;i++)cyl('steel',-2.3+1.15*i,2.22,-.52,.03,1.16)
 for(const y of [2.8,3.36])rod('steel',[-2.32,y,-.52],[2.32,y,-.52],.032)
 group("Stowed cable",-2.28,0,-4.88)
 for(let i=0;i<7;i++)hoop("rubber",0,.022+.009*i,0,.346+.021*i,.017).rotation.x=pi/2
 rod("rubber",[.32,.022,-.16],[1.14,.026,-.31],.017);rod("steel",[1.14,.034,-.31],[1.33,.034,-.345],.039)
 return {hangers,cart,tripod,strips,lines}
}
