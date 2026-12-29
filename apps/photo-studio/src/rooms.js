import {finish} from './materials.js?v=46'
import * as T from 'threepipe'
// Room-local dimensions use the same unit as the equipment rig. All rigid
// pieces of each material family are drawn in a single batch per room.
const v=(...a)=>new T.Vector3(...a),Y=v(0,1,0),pi=Math.PI
const ink=0x19191c,metal=0x55555b,silver=0xb9b6ae,brass=0xd39b51
function kit(root){
 const groups=new Map()
 function put(type,p,q,scale,c){
   if(!groups.has(type))groups.set(type,[])
   groups.get(type).push([new T.Matrix4().compose(p,q,scale),new T.Color(c)])
 }
 function b(x,y,z,w,h,d,c=ink,ang=0,type='panel'){
   if([0x915c35,0x83583b,0xb0845b,0x8b492a,0x965638].includes(c))type='walnut'
   if([0xb39d85,0xd6c6ac,0xb9aca2,0xd6c9bf,0xcbc1b6].includes(c))type='lime'
   if(c===0x101012||c===0x111113)type='nylon'
   put(type,v(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(...(Array.isArray(ang)?ang:[0,ang,0]))),v(w,h,d),c)
 }
 function t(from,to,r,c=silver,type='tube'){
   const a=v(...from),end=v(...to),axis=end.clone().sub(a)
   const len=axis.length()
   if(len<1e-6)return
   put(type,a.lerp(end,.5),new T.Quaternion().setFromUnitVectors(Y,axis.normalize()),v(r,len,r),c)
 }
 function wire(points,r,c=ink){
   const path=new T.CatmullRomCurve3(points.map(p=>v(...p))).getPoints(points.length*6)
   for(let i=1;i<path.length;i++)t(path[i-1].toArray(),path[i].toArray(),r,c,'cable')
 }
 function flush(){
   for(const [type,list] of groups){
     const tube=['tube','cable','lathe','matte','neon'].includes(type)
     const shape=tube?new T.CylinderGeometry(1,1,1,type==='lathe'?96:type==='cable'?7:20):new T.BoxGeometry()
     const m=['glow','neon'].includes(type)?new T.MeshBasicMaterial({toneMapped:false}):
        new T.MeshStandardMaterial({roughness:type==='lathe'?.26:type==='tube'?.32:type==='trim'?.36:.66,metalness:['tube','lathe','trim'].includes(type)?.78:.14})
     if(['walnut','lime','nylon'].includes(type))finish(m,type,type==='walnut'?.84:1.33)
     if(type==='curtain'){finish(m,'curtain',1.15);m.roughness=.95;m.metalness=0}
     if(type==='panel')finish(m,'enamel',3,'local',.44)
     if(type==='cable')finish(m,'rubber',4,'local',.55)
     if(type==='lathe'||type==='trim'||type==='tube')finish(m,'aluminium',1.7)
     const batch=new T.InstancedMesh(shape,m,list.length)
     list.forEach(([mat,c],i)=>{batch.setMatrixAt(i,mat);batch.setColorAt(i,c)})
     batch.receiveShadow=true;root.add(batch)
   }
 }
 return {b,t,wire,flush}
}
export function bench(box){
 const base=new T.Group();box.add(base)
 const {b,t,flush}=kit(base)
 b(0,-.405,0,4.63,.09,3.79,0xa58b68)
 for(const [y,h,r,c] of [[-.36,.048,1.11,ink],[-.312,.238,1.14,0x6e5741],[-.074,.018,1.146,brass],[-.056,.036,1.138,ink],[-.02,.007,1.125,silver]])
   t([0,y,0],[0,y+h,0],r,c,'lathe')
 for(let j=0;j<8;j++)t([0,-.29+.022*j,0],[0,-.288+.022*j,0],1.142,0x4b3b31,'lathe')
 for(let j=0;j<120;j++){
    const a=j*pi/60
    b(1.142*Math.sin(a),-.102,1.142*Math.cos(a),.006,j%5?.027:.052,.005,j%5?metal:silver,a)
 }
 b(0,-.066,1.145,.052,.134,.043,brass,0,'trim')
 // Extrusion joints, hex sockets, articulated negative fill flags.
 for(const s of [-1,1]){
    for(const z of [-1.84,1.84])for(const y of [-.38,2.36]){
       b(s*2.27,y,z,.14,.14,.14,ink)
       t([s*2.27,y,z+.069],[s*2.27,y,z+.085],.044,silver)
       t([s*2.27,y,z+.085],[s*2.27,y,z+.088],.023,ink)
       b(s*2.27,.99,z,.089,2.75,.089)
       b(s*2.27,.99,z+.045,.018,2.72,.005,metal)
    }
    for(const y of [-.38,2.36]){
       b(0,y,1.84,4.48,.113,.092)
       b(0,y,1.891,4.49,.009,.006,metal)
       b(s*2.27,y,0,.11,.11,3.67)
    }
    t([s*2.19,-.31,1.783],[s*2.19,2.29,1.783],.023,0xffe6ba,'neon')
    b(s*1.82,-.31,1.39,.41,.1,.32)
    const nodes=[[s*1.82,-.29,1.39],[s*1.82,.01,1.39],[s*1.57,.31,1.21],[s*1.55,.6,1.05]]
    nodes.forEach(([x,y,z],j)=>{
       if(j)t(nodes[j-1],[x,y,z],.053,ink)
       t([x-.092,y,z],[x+.092,y,z],.096,ink)
       t([x+s*.09,y,z],[x+s*.115,y,z],.043,silver)
       t([x+s*.11,y,z],[x+s*.19,y+.055,z],.024,brass)
    })
    b(s*1.46,.72,1.025,.55,1.18,.036,0x111113,[0,-s*.94,-s*.13])
    for(let i=0;i<5;i++){
       const x=s*(2.97+i*.39),z=-2.1-(i%2)*.4,h=.51+.18*((i*7)%5)
       t([x,-.45,z],[x,h,z],.183,i%2?metal:ink,'lathe')
       for(let k=0;k<5;k++)t([x,h-k*.058,z],[x,h-k*.058+.02,z],.19,k===4?brass:ink)
    }
 }
 for(let i=0;i<2;i++)b(-3+i*.092,-.423,1.39,.038,.03,1.36,silver,.47+i*.12,'trim')
 for(let i=0;i<2;i++)t([-3.45,-.45+i*.17,.28],[-3.45,-.29+i*.17,.28],.428,brass,'lathe')
 flush()
 return base
}
export function macroRail(){
 const group=new T.Group(),{b,t,flush}=kit(group)
 b(0,.087,0,.47,.126,1.96)
 for(const s of [-1,1]){
    t([s*.195,.166,-1],[s*.195,.166,1],.045,silver)
    for(const z of [-.87,.87])t([s*.15,0,z],[s*.15,.047,z],.076,ink)
 }
 for(let i=-40;i<=40;i++)b(.24,.104,i*.023,.011,i%5?.034:.08,.009,silver)
 b(0,.211,0,.61,.108,.54,metal)
 t([0,.25,0],[0,.36,0],.219,ink,'lathe')
 t([0,.325,0],[0,.34,0],.222,brass,'lathe')
 for(const z of [0,.82]){
    t([-.43,.164,z],[.33,.164,z],.054,silver)
    t([-.48,.164,z],[-.34,.164,z],.115,brass,'lathe')
    for(let k=0;k<28;k++){
       const a=k*pi/14
       t([-.477,.164+.115*Math.sin(a),z+.115*Math.cos(a)],[-.347,.164+.115*Math.sin(a),z+.115*Math.cos(a)],.005,0x816033)
    }
 }
 flush()
 const neck=new T.Mesh(new T.CylinderGeometry(.052,.086,1,40),new T.MeshStandardMaterial({color:metal,roughness:.29,metalness:.7}))
 group.add(neck)
 const collar=new T.Mesh(new T.CylinderGeometry(.128,.116,.138,48),new T.MeshStandardMaterial({color:ink,metalness:.64,roughness:.32}))
 const upper=new T.Mesh(new T.CylinderGeometry(.047,.064,1,36),new T.MeshStandardMaterial({color:silver,metalness:.82,roughness:.21}))
 group.add(collar,upper)
 return {group,neck,collar,upper}
}

function roadCase(k,x,y,z,w,h,d){
 const {b,t}=k
 b(x,y+h/2,z,w,h,d,0x1f1e21)
 for(const i of [-1,1]){
    for(const j of [-1,1]){
       b(x+i*w/2,y+h/2,z+j*d/2,.03,h,.03,silver,0,'trim')
       for(const a of [0,h])b(x+i*w/2,y+a,z+j*d/2,.065,.07,.065,silver,0,'trim')
    }
    for(const a of [0,h*.72,h]){
       b(x,y+a,z+i*d/2,w,.029,.019,silver,0,'trim')
       b(x+i*w/2,y+a,z,.019,.029,d,silver,0,'trim')
    }
    b(x+i*w*.32,y+h*.72,z+d*.51,.069,.106,.034,silver,0,'trim')
 }
 b(x,y+h*.4,z+d*.51,.29,.114,.028,metal,0,'trim')
 t([x-.107,y+h*.4,z+d*.54],[x+.107,y+h*.4,z+d*.54],.016,ink)
}
export function atelier(legs,prep){
 const k=kit(legs),{b,t}=k
 b(0,-2.23,-.32,2.79,.09,4.24,metal)
 for(const x of [-1.32,1.32])for(const z of [-2.33,1.8]){
    t([x-.048,-2.47,z],[x+.048,-2.47,z],.13,ink)
    t([x-.052,-2.47,z],[x+.052,-2.47,z],.064,silver)
    b(x,-2.36,z,.14,.15,.08,metal)
    b(x,-.23,z,.092,.38,.092,ink)
 }
 roadCase(k,-.65,-2.18,1.14,.97,.78,1.16)
 for(let i=0;i<2;i++){
    b(.673,-1.986+i*.393,1.25,.96,.38,1,0x915c35)
    b(.673,-1.934+i*.393,1.752,.34,.075,.012,0x261b16)
 }
 for(const x of [-1.59,1.59]){
    t([x,-.045,-2.59],[x,2.81,-2.59],.029,silver)
    for(const y of [.15,1.27,2.55]){
       t([x,y,-2.59],[x,y+.12,-2.59],.052,metal)
       t([x,y+.06,-2.59],[x,y+.06,-2.47],.027,silver)
    }
 }
 t([-1.79,2.69,-2.59],[1.79,2.69,-2.59],.038,silver)
 t([-1.545,2.536,-2.59],[1.545,2.536,-2.59],.108,0x976244,'lathe')
 k.flush()
 const p=kit(prep)
 for(const i of [-1,1]){
    const x=i*4.36
    p.b(x,3.16,-5.75,3.42,.085,.68,0x83583b)
    p.b(x,3.096,-5.49,3.34,.045,.052,0xffbe73,0,'glow')
    for(let j=0;j<10;j++){
       const px=x-1.46+j*.31,h=.19+(j*7%5)*.068
       p.t([px,3.21,-5.66],[px,3.21+h,-5.66],.094,[brass,metal,ink][j%3])
       p.t([px,3.21+h,-5.66],[px,3.31+h,-5.66],.059,silver)
    }
    for(let j=0;j<3;j++){
       const px=i*(2.25+j*.8)
       p.t([px,4.96,-6.39],[px,4.96,-6.02],.025,brass)
       for(let m=0;m<4;m++){
          const path=[]
          for(let n=0;n<=12;n++)path.push([px+(.25+m*.019)*Math.cos(n*pi/6),4.53+.427*Math.sin(n*pi/6),-6.135+m*.02])
          p.wire(path,.019)
       }
    }
 }
 for(let j=0;j<5;j++){
    const x=3.25+j*.42,h=4.65-.31*(j%3)
    p.t([x,0,-3.18],[x,h,-3.18],.199,[0xe5c7a5,0x975337,0x823c35,0x596554,0x827669][j],'matte')
    p.t([x,h,-3.18],[x,h+.089,-3.18],.154,0xa97c53)
 }
 p.b(4.09,1.62,-2.96,2.28,.074,.044)
 roadCase(p,-3.38,.035,-3.2,1.064,1.26,1.16)
 p.flush()
}

export function tether(){
 const root=new T.Group()
 const points=Array.from({length:8},(_,i)=>v(i,0,0))
 const curve=new T.CatmullRomCurve3(points)
 const material=new T.MeshStandardMaterial({color:0x19191a,roughness:.49})
 const cord=new T.Mesh(new T.TubeGeometry(curve,50,.008,8),material)
 root.add(cord)
 const plug=new T.Mesh(new T.BoxGeometry(.043,.052,.124),material)
 root.add(plug)
 let signature=''
 function update(camera,d,y){
   const body=camera.children[0]
   const start=v(-.064,0,.167).multiplyScalar(body.scale.x).applyQuaternion(body.quaternion).add(camera.position).multiplyScalar(1/d)
   const key=start.toArray().join(',')+':'+y
   if(key===signature)return
   signature=key
   const {x,z}=start
   plug.position.copy(start)
   points[0].copy(start)
   points[1].copy(start).add(v(-.31,-.17,.08))
   points[2].set(x-.58,y+.56,z+.29)
   points[3].set(x-1.11,y+.022,z+.27)
   points[4].set(x-2.1,y+.018,z+.08)
   points[5].set(-2.77,y+.018,2.24)
   points[6].set(-3.02,y+.018,.34)
   points[7].set(-4.6,y+.018,-4.7)
   curve.updateArcLengths()
   const old=cord.geometry
   cord.geometry=new T.TubeGeometry(curve,50,.015,8)
   old.dispose()
 }
 return {root,update}
}

// Loft floor and walls are in subject units, with the top of the plinth at zero.
export function portraitLoft(){
 const root=new T.Group(),k=kit(root),{b,t}=k
 const oak=0xb0845b,day=0xfff4de
 b(0,-.63,0,.792,1.26,.792,0xb39d85)
 b(0,-.014,0,.81,.028,.81,0xd6c6ac)
 b(0,-1.227,0,.825,.044,.825,0x705b4a)
 for(const x of [-1.92,1.92]){
    t([x,-1.26,-2.49],[x,2.694,-2.49],.028,ink)
    for(const y of [1.99,2.22,2.45]){
       b(x,y,-2.49,.115,.1,.24,ink)
    }
    for(let i=0;i<3;i++)t([x,-1.07,-2.49],[x+.32*Math.sin(i*2.094),-1.256,-2.49+.32*Math.cos(i*2.094)],.018)
 }
 for(const [i,c] of [0x908072,0xa15942,0xe1cba9].entries()){
    const y=1.99+i*.23
    t([-1.92,y,-2.49],[1.92,y,-2.49],.049,ink)
    t([-1.79,y,-2.49],[1.79,y,-2.49],.094,c,'matte')
    for(const x of [2.01,2.044]){
       t([x,y,-2.49],[x,.68,-2.49],.005,ink)
       for(let j=0;j<36;j++)t([x,.66+j*.037,-2.49],[x,.682+j*.037,-2.49],.009,metal)
    }
 }
 // Staggered limewashed stretcher bond, a fluted curtain and exposed joists.
 b(0,1.22,-4.41,13,5.3,.095,0x8a7669)
 for(let i=0;i<34;i++)for(let j=-15;j<16;j++){
    const noise=Math.sin(i*34+j*73)
    b(j*.41+.205*(i%2),-1.193+i*.153,-4.33+.005*noise,.4,.144,.082,noise>.74?0xb9aca2:noise<-.5?0xd6c9bf:0xcbc1b6)
 }
 for(let i=0;i<30;i++)b(2.78+i*.117,1.26,-3.92+.035*Math.sin(i*2.43),.174,5.05,.069,i%2?0x282326:ink,i%2?.65:-.65,'curtain')
 for(let i=-5;i<=5;i++){
    b(i*1.07,3.462,0,.106,.238,9.4,oak)
    t([-5.41,3.2,i*1.19],[5.5,3.2,i*1.19],.062,metal)
    b(-4.36,1.53,i*1.12,.098,4.49,.056,ink)
 }
 b(-9.82,1.53,0,.09,8.51,26,0xe1f1ff,0,'glow')
 b(-4.414,-.88,0,.232,.8,12,0xcfba9f)
 for(let j=0;j<6;j++)b(-4.36,-.47+j*.744,0,.093,.044,12,ink)
 b(-4.36,-.458,0,.324,.071,12,0xbfb2a1)
 for(let j=-6;j<5;j++){
    const z=j*1.6,h=.89+.46*Math.cos(j*346)
    b(-7.1,h-1.08,z,.36,2.16,1.59,0xb5a397,0,'glow')
    b(-6.862,h,z,.19,.053,1.65,0xd1c3b8,0,'glow')
    for(let l=0;l<5;l++)for(let n=0;n<4;n++)
        b(-6.9,h-.27-.36*n,z-.604+l*.3,.05,.235,.145,(j*n+l)%3?0x80818a:0x9397a1,0,'glow')
 }
 for(const i of [-1,1])t([-7.12,.18,-1.44+.32*i],[-7.12,1.2,-1.44+.22*i],.029,metal)
 t([-7.12,1.12,-1.44],[-7.12,1.87,-1.44],.36,0x654738,'matte')
 for(const y of [1.18,1.74,1.88])t([-7.12,y,-1.44],[-7.12,y+.039,-1.44],.375,metal)
 // Folding canvas chair and wardrobe rail.
 for(const s of [-1,1]){
    const x=2.68+s*.353
    t([x,-1.25,-2.51],[x,-.542,-1.92],.031,oak)
    t([x,-1.25,-1.92],[x,-.542,-2.51],.031,oak)
    t([x,-.61,-2.51],[x,-.104,-2.59],.027,oak)
    b(x,-.365,-2.22,.069,.052,.637,oak)
    b(x,-.458,-1.99,.039,.224,.042,oak)
    const foot=-1.86+s*.81
    t([3.12,-1.16,foot],[3.8,-1.16,foot],.023,metal)
    for(const x of [3.16,3.76])t([x,-1.202,foot-.024],[x,-1.202,foot+.024],.062,ink)
    t([3.46,-1.18,-1.86+s*.81],[3.46,.868,-1.86+s*.81],.017)
 }
 b(2.68,-.555,-2.21,.75,.047,.648,0x8b492a)
 b(2.68,-.244,-2.58,.738,.193,.037,0x965638)
 t([3.46,.86,-2.73],[3.46,.86,-.99],.023)
 for(let j=0;j<7;j++){
    const z=-1.15-j*.196
    t([3.46,.89,z],[3.46,.657,z],.009,silver)
    for(const s of [-1,1])t([3.46,.67,z],[3.46+s*.296,.54,z],.018,oak)
    const c=[0x594a43,0x8a7f70,0x383537,0xc6b7a0][j%4]
    b(3.46,-.043,z,.486,1.2-.07*(j%3),.12,c,.056*j)
    for(let side of [-1,1]){
       t([3.46+side*.245,.492,z],[3.46+side*.361,-.276,z],.088,c,'matte')
       t([3.46+side*.218,.54,z],[3.46+side*.047,.601,z],.078,c,'matte')
    }
 }
 k.flush()
 return root
}

// Fits a short track and pedestal to the live camera position. Local +Z
// points away from the subject, with wheels perpendicular to the sleepers.
export function cameraDolly(){
 const root=new T.Group(),{b,t,wire,flush}=kit(root)
 const rubber=0x121215
 for(let i=-5;i<=5;i++)b(i*.089,.006,0,.029,.012,.239,0x51433a)
 for(const s of [-1,1]){
    t([-.476,.017,s*.079],[.476,.017,s*.079],.0072,silver)
    for(const j of [-1,1]){
       const x=j*.102,z=s*.079
       t([x,.047,z-.015],[x,.047,z+.015],.025,rubber)
       t([x,.047,z-.017],[x,.047,z+.017],.019,silver)
       t([x,.047,z-.02],[x,.047,z+.02],.01,ink)
       b(x,.067,z,.043,.036,.026,metal)
       b(x,.088,z,.014,.006,.014,brass)
    }
 }
 b(0,.074,0,.316,.023,.212,0x232326,0,'trim')
 for(let j=0;j<13;j++)b(-.142+j*.024,.086,0,.002,.001,.205,metal)
 t([-.105,.083,.023],[-.105,.166,.023],.009,metal)
 t([-.105,.162,.023],[-.105,.182,.023],.047,ink,'lathe')
 t([.142,.08,0],[.207,.257,0],.006,silver)
 t([.207,.257,-.072],[.207,.257,.072],.009,ink)
 for(const s of [-1,1])t([.207,.257,s*.068],[.207,.257,s*.074],.01,brass)
 t([0,.084,0],[0,.099,0],.052,metal)
 wire([[.024,.09,0],[.044,.093,.06],[.118,.086,.101],[.173,.01,.165],[.312,.004,.27],[.52,.004,.17]],.003,ink)
 flush()
 const tube=new T.Mesh(new T.CylinderGeometry(.026,.038,1,36),new T.MeshStandardMaterial({color:0x25272a,metalness:.72,roughness:.24}))
 const head=new T.Mesh(new T.CylinderGeometry(.037,.031,.022,40),new T.MeshStandardMaterial({color:0x585252,roughness:.31,metalness:.75}))
 root.add(tube,head)
 return {root,align(camera,d){
    const body=camera.children[0]
    const mount=v(0,-.051,.151).multiplyScalar(body.scale.x).applyQuaternion(body.quaternion).add(camera.position).multiplyScalar(1/d)
    root.position.set(mount.x,.001,mount.z)
    root.rotation.y=Math.atan2(camera.position.x,camera.position.z)-.15
    const h=Math.max(.006,mount.y-.104)
    tube.scale.y=h;tube.position.y=.093+h*.5;head.position.y=h+.095
 }}
}
export function stageDressing(hardware){
 const k=kit(hardware),{b,t,wire}=k
 // Vertical strips along the two returns of the cove and their spill.
 for(const sign of [-1,1]){
   const x=-1.07+.86*sign,z=-1.09-.86*sign
   b(x,.441,z,.13,.724,.037,ink,.79)
   b(x+.017,.441,z+.017,.099,.68,.012,0xffe3bb,.79,'glow')
   for(let i=0;i<26;i++)b(x+.022,.104+.026*i,z+.022,.102,.003,.008,0xd2a47d,.79,'glow')
   t([x,0,z],[x,.44,z],.012,silver)
   for(let j=0;j<3;j++)t([x,.055,z],[x+Math.sin(j*2.094)*.113,.005,z+Math.cos(j*2.094)*.113],.007,ink)
 }
 // Rolling solids and storage clear the central sweep.
 for(const i of [-1,1]){
    const x=i*1.14-.35,z=-.34-i*1.39
    b(x,.371,z,.306,.602,.024,0x101012,-i*.49)
    for(const j of [-1,1]){
       const px=x+.135*j,pz=z+i*.072*j
       t([px,.042,pz],[px,.687,pz],.006,metal)
       t([px,.04,pz-.112],[px,.04,pz+.112],.007,silver)
       for(const sign of [-1,1])t([px-.009,.022,pz+sign*.099],[px+.009,.022,pz+sign*.099],.018,ink)
    }
    for(let j=0;j<3;j++)roadCase(k,-1.19+i*.72,.013,-i*(1.6+j*.245),.22,.196,.212)
    for(let j=0;j<7;j++){
       const z=-2.25+j*.62
       b(i*3.37,1.36,z,.033,.036,.48,0xffe8c5,0,'glow')
       b(i*3.4,1.39,z,.162,.045,.536,metal)
    }
    // Practical wall strips, conduit, steel columns.
    for(let j=-4;j<=4;j++){
       b(j*.943,.489,i*5.015,.054,.98,.129,metal)
       b(j*.943,.604,i*4.934,.315,.09,.05,ink)
       b(j*.943,.597,i*4.899,.237,.042,.015,0xffc07f,0,'glow')
       for(let n=0;n<9;n++)b(j*.943+n*.101,1.46,i*5.147,.019,2.87,.044,0x403c39)
    }
    for(const z of [-1.46,1.56]){
       b(.116,.006,z,2.74,.001,.077,ink)
       for(let j=0;j<125;j++)b(-1.24+j*.022,.007,z,.004,.002,.076,metal)
    }
    b(.74*i,.006,.38,.186,.001,.009,0xe3ac5c)
    b(.74*i,.006,.38,.01,.001,.124,0xe3ac5c)
    wire([[.13*i,.013,-1.41],[.92*i,.006,-1.49],[1.39*i,.006,-1.16],[1.82*i,.011,-1.4],[2.38*i,.008,-1.16]],.004)
 }
 for(let x=-3;x<=3;x++){
    for(const z of [-2.35,1.6]){
       t([x,1.24,z],[x,2.4,z],.003,metal)
       b(x,1.26,z,.063,.104,.08,ink)
       b(x,1.231,z+.044,.04,.024,.013,brass)
       wire([[x,1.265,z],[x+.044,1.152,z+.056],[x+.126,1.18,z+.033],[x+.156,1.19,z]],.004)
    }
 }
 k.flush()
}
