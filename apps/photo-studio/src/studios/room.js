// The room of the Daylight Loft and its equipment, built by code: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
const V=(...a)=>new T.Vector3(...a), pi=Math.PI
export async function build(scene,spec,config,loader){
 let seed=76221
 const rand=()=> (seed=Math.imul(seed,16807)>>>0)/4294967296
 const layers={},buckets=new Map()
 for(const id of ['Structure','Floor','Windows','Curtains','Utilities','Trees','Shoot','Furniture','Camera','Cart','Grip','Lounge','Exterior','Subject','Flag','Head','Lead','Practicals','Set','Modifiers',...Array.from({length:8},(_,j)=>'Stand'+j)]){
  const o=new T.Group();o.name=id;scene.add(o);layers[id]=o
 }
 let zone='Structure'
 function add(g,m,x=0,y=0,z=0){
   g.translate(x,y,z)
   if(!g.attributes.normal)g.computeVertexNormals()
   const key=zone+'/'+m
   if(!buckets.has(key))buckets.set(key,[])
   buckets.get(key).push(g)
 }
 function box(m,x,y,z,w,h,d,r=0,a=0){
  const g=r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d)
  if(a)g.rotateY(a)
  add(g,m,x,y,z)
 }
 function rod(m,a,b,r,t=r,n=12){
  a=V(...a);b=V(...b)
  const dir=b.clone().sub(a),g=new T.CylinderGeometry(t,r,dir.length(),n)
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,1,0),dir.normalize()))
  add(g,m,...a.lerp(b,.5).toArray())
 }
 function wire(m,pts,r,n=28){add(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(a=>V(...a))),n,r,8),m)}
 function sheet(m,w,h,fn){
  const g=new T.PlaneGeometry(1,1,w,h),uv=g.attributes.uv
  for(let i=0;i<uv.count;i++)g.attributes.position.setXYZ(i,...fn(uv.getX(i),uv.getY(i)))
  g.computeVertexNormals();add(g,m)
 }
 const [W,H,L]=spec.roomXYZ,th=spec.wall
 const bays=spec.windows.intervalsZ.map(([a,b])=>(a+b)/2)
 if(!config.indoor){
 zone='Floor'
 box('slab',W/2,-.09,L/2,W,.18,L)
 zone='Structure'
 box('plaster',4.5,2.4,-th/2,W+2*th,H,th)
 for(const [a,b] of [[0,.6],[3.4,4.6],[7.4,8.6],[11.4,12]])box('brick',-th/2,H/2,(a+b)/2,th,H,b-a)
 for(const z of bays){
  box('brick',-th/2,.41,z,th,.82,2.8)
  box('brick',-th/2,4.46,z,th,.68,2.8)
  box('chalk',-.13,.797,z,.414,.06,2.94,.006)
 }
 for(const [z,w] of [[4.5,9],[11,2]])box('brick',W+th/2,H/2,z,th,H,w)
 box('brick',W+th/2,3.5,9.5,th,2.6,1)
 for(const x of [1.475,7.525])box('brick',x,H/2,L+th/2,3.65,H,th)
 box('brick',4.5,3.875,L+th/2,2.4,1.85,th)
 box('chalk',4.5,3.044,11.985,2.83,.18,.065,.006)
 box('chalk',4.5,4.91,6,9.68,.2,12.7)
 for(let i=0;i<64;i++)box('boards',(i+.5)*9/64,4.816,6,9/64-.002,.032,12,.0025)
 for(const z of spec.ceiling.beamZ){
  box('beam',4.5,4.64,z,9,.32,.24,.006)
  for(const x of [.06,8.94]){
   box('beam',x,4.448,z,.12,.079,.32,.003)
   box('beam',x,4.375,z,.096,.078,.256,.003)
  }
 }
 zone='Windows'
 for(const z of bays){
  for(const s of [-1,1]){
   box('iron',-.215,2.47,z+s*1.37,.104,3.3,.06,.004)
   box('iron',-.215,2.47+s*1.62,z,.104,.06,2.72,.004)
   box('zinc',-.159,2.47,z+s*1.38,.009,3.28,.014)
  }
  for(let j=1;j<5;j++){
   const u=z-1.34+j*.536
   box('iron',-.212,2.47,u,.056,3.18,.027,.002)
   box('iron',-.182,2.47,u,.012,3.18,.036)
  }
  for(let j=1;j<6;j++){
   const y=.88+.53*j
   box('iron',-.217,y,z,.05,.027,2.68,.002)
   box('iron',-.19,y,z,.009,.032,2.68)
  }
  for(let j=0;j<5;j++)for(let i=0;i<6;i++)box('glass',-.222,1.145+.53*i,z-1.072+.536*j,.005,.509,.514)
  box('iron',-.16,1.94,z,.03,.034,.136,.004)
  rod('bronze',[-.15,1.94,z],[-.11,1.9,z+.116],.012)
  rod('bronze',[.21,4.22,z-1.88],[.21,4.22,z+1.88],.014)
  for(const s of [-1,1]){
   rod('bronze',[0,4.22,z+s*1.79],[.21,4.22,z+s*1.79],.012)
   const phase=rand()*4
   for(let j=0;j<9;j++){
    const ring=new T.TorusGeometry(.024,.003,6,15)
    add(ring,'bronze',.21,4.211,z+s*(1.098+j*.088))
   }
   zone='Curtains'
   sheet('linen',126,52,(u,v)=>{
    const q=u*46.6+phase+Math.sin(v*4+u*6)*1.37*(1-v)+.29*Math.cos(u*19+v*6)+.88*Math.sin(u*16)
    const pleat=Math.sin(q)+.18*Math.sin(2*q+1.4)
    const slack=(1-v)**4
    return [.218+(.05+.032*slack+.012*Math.sin(u*26+v*2))*pleat+.035*Math.sin(v*6+u*9)+slack*.05,
     .011+4.184*v+(.014-.013*v)*Math.sin(u*24)+.022*slack*(1+Math.cos(2*q)),
     z+s*(1.082+.72*u+(.12*u-.24)*slack+.078*Math.sin(v*5+u*4+phase)+.028*Math.sin(8*v+phase)*(1.-v))]
   })
   zone='Windows'
  }
 }
 for(const x of [3.34,4.5,5.66])box('iron',x,1.475,12.095,.08,2.95,.11,.003)
 for(const y of [.055,2.313,2.91])box('iron',4.5,y,12.09,2.4,.085,.125,.003)
 box('iron',4.5,.018,12.045,2.4,.036,.09);for(const x of [3.92,5.08]){
  box('reed',x,1.265,12.11,1.08,2.08,.024)
  box('iron',x,.113,12.071,1.085,.22,.056,.003)
  for(const v of [x-.516,x+.516])box('iron',v,1.18,12.058,.041,2.27,.048)
  const u=x+(x<4.5?.496:-.496)
  for(const y of [.91,1.21])rod('iron',[u,y,11.943],[u,y,12.07],.014)
  rod('iron',[u,.89,11.943],[u,1.23,11.943],.018)
 }
 box('reed',4.5,2.61,12.11,2.25,.52,.02)
 box('iron',9.21,1.1,9.5,.03,2.2,1);box('door',9.14,1.10,9.5,.067,2.19,.98,.006)
 for(const z of [9.02,9.98])box('beam',9.02,1.1,z,.12,2.2,.064,.003)
 box('beam',9.02,2.18,9.5,.12,.06,1.03)
 box('bronze',9.095,1,9.17,.022,.156,.076,.002)
 rod('bronze',[9.09,1.03,9.17],[9,1.03,9.17],.018)
 rod('bronze',[9,1.03,9.17],[9,1.03,9.31],.014)
 for(const x of [3.40,5.60])for(const y of [.24,1.20,2.14])rod('bronze',[x,y,12.014],[x,y+.107,12.014],.012)
 zone='Utilities'
 for(const z of bays){
  for(let j=0;j<20;j++){
   const v=z+(j-9.5)*.078
   for(const x of [.097,.204]){
    box('ivory',x,.397,v,.069,.544,.044,.021)
    if(j===1||j===18)box('ivory',x,.082,v,.04,.158,.038,.012)
   }
   for(const y of [.154,.636])box('ivory',.15,y,v,.171,.067,.047,.022)
  }
  for(const y of [.156,.632])rod('ivory',[.152,y,z-.8],[.152,y,z+.8],.034)
  for(const s of [-1,1]){
   rod('bronze',[.15,.15,z+s*.8],[.15,.15,z+s*.882],.017)
   rod('bronze',[.15,0,z+s*.88],[.15,.159,z+s*.88],.014)
   rod('bronze',[.15,.154,z+s*.88],[.15,.207,z+s*.88],.022,.029,8)
  }
 }
 for(const x of [.037,8.963]){
  rod('copper',[x,4.298,0],[x,4.298,12],.013)
  for(let j=0;j<14;j++)rod('bronze',[x,4.298,j*.88],[x,4.298,.035+j*.88],.019)
 }
 for(const z of [.53,2.58,4.89,8.18,10.89]){
  rod('copper',[8.963,1.25,z],[8.963,4.30,z],.013)
  for(const y of [1.55,2.69,3.82])box('bronze',8.971,y,z,.056,.023,.049)
  box('zinc',8.953,1.246,z,.088,.153,.119,.008)
  box('ivory',8.90,1.246,z,.022,.073,.035,.004)
  for(const y of [1.19,1.301])rod('iron',[8.905,y,z],[8.911,y,z],.004)
 }
 for(const x of spec.ceiling.railX){
  rod('iron',[x,4.05,1],[x,4.05,9],.026)
  for(const z of [1.5,4.5,7.5]){
   rod('iron',[x,4.05,z],[x,4.48,z],.012)
   for(const y of [4.086,4.46])box('iron',x,y,z,.065,.047,.065,.005)
  }
 }
 for(const z of [1.3,4.56,8.7]){
  rod('iron',[1.93,4.102,z],[7.07,4.102,z],.022)
  for(const x of spec.ceiling.railX)box('zinc',x,4.07,z,.092,.103,.078,.006)
 }
 for(const x of [3,6])for(const z of [3,7]){
  box('ivory',x,4.45,z,.163,.058,1.52,.007)
  for(const a of [-1,1]){
   rod('tube',[x+a*.044,4.39,z-.74],[x+a*.044,4.39,z+.74],.015)
   box('ivory',x,4.41,z+a*.74,.16,.09,.035)
   rod('zinc',[x,4.45,z+a*.54],[x,4.80,z+a*.54],.005)
  }
 }
 zone='Trees'
 // Branching canopy in front of a distant street panorama.
 for(const [x,z,y,w,r] of [[-2.6,2.3,4.32,6.2,.27],[-2.1,7.4,4.35,-5.7,-.38],[-3.23,10.58,5.28,6.1,.17],[-4,-2.6,3.5,-7,.21],[-3,16.2,5.15,-5.5,0],[-5.4,7.8,5.5,6.85,.5],[-6.1,1.4,4.26,-6.24,-.39],[-7.8,12.3,7.55,7.48,.05],[-8.3,-6.6,4.8,8.6,.44],[-4.63,4.2,3.49,8.42,-.22],[-5.33,10.54,3.52,-8.81,.46],[-6.62,-1.23,3.15,8.34,.29],[-5.33,7.8,1.91,3.66,.04],[-6.62,2.67,2.236,4.914,.04]]){
  sheet(x===-4.63||x===-5.33||x===-6.62?'distant':'canopy',32,10,(u,v)=>[x-.6*Math.sin(u*3.14)+.14*Math.sin(u*5+v*2),y+Math.abs(w)*.565*(v-.5)+r*(u-.5),z+w*(u-.5)])
 }
 }
 zone='Shoot'
 const parts=['camera','camera-tripod','rolling-silk','light-stand','road-case','perfume']
 const glbs=new Map()
 await Promise.all(parts.map(async id=>{
   const g=(await loader.loadAsync('https://files.threepipe.org/a/3c7e2c61115875c7/light-studio-'+id+'.glb')).scene
   glbs.set(id,g)
 }))
 function from(id,x,y,z,sx=1,sy=sx,sz=sx,ry=0){
  const data=glbs.get(id)
  data.scale.set(sx,sy,sz);data.position.set(x,y,z);data.rotation.y=ry
  data.updateMatrixWorld(true)
  data.traverse(o=>{
   if(!o.isMesh)return
   const name=o.material.name
   let m=({Aluminium:'metal',Carbon:'rubber',Plain:'iron','Lit silk':'silk',Metal:'metal',Rubber:'rubber',Enamel:'iron',Palladium:'metal','Champagne trim':'bronze',Light:'bronze'})[name]||'lens'
   if(id==='perfume'&&name.includes('crystal'))m='amber'
   if(id==='backdrop-bar'||id==='camera-tripod'&&m==='metal'||id==='camera'&&!['lens','bronze'].includes(m))m='iron'
   const g=o.geometry.clone(); for(const k of ['position','normal']){const a=g.attributes[k];if(!a)continue;const b=new T.Float32BufferAttribute(new Float32Array(a.count*3),3);for(let j=0;j<a.count;j++)b.setXYZ(j,a.getX(j),a.getY(j),a.getZ(j));g.setAttribute(k,b)}g.applyMatrix4(o.matrixWorld);add(g,m)
  })
 }
 zone='Camera'
 from('camera-tripod',4.50,0,5.518,1.35,.899,1.35)
 // Ball seat, pan bearing, worm drive and Arca clamp
 function drum(m,x,y,z,r,h,n=40){rod(m,[x,y-h/2,z],[x,y+h/2,z],r,r,n)}
 function front(m,x,y,z,r,d,n=48){rod(m,[x,y,z-d/2],[x,y,z+d/2],r,r,n)}
 function ring(m,x,y,z,r,t){add(new T.TorusGeometry(r,t,8,64),m,x,y,z)}
 function dial(x,y,z,r,h,m='body'){
  drum(m,x,y,z,r,h)
  for(let i=0;i<32;i++){
   const a=i*pi/16
   box('coat',x+r*Math.sin(a),y,z+r*Math.cos(a),.001,h*.87,.001,0,a)
  }
  drum('coat',x,y+h*.5,z,r*.83,.001)
  box('tick',x,y+h*.5+.0007,z+r*.49,.0015,.0006,r*.37)
 }
 for(const [y,r,h,m] of [[1.255,.041,.041,'body'],[1.275,.042,.002,'bronze'],[1.283,.043,.012,'coat'],[1.291,.041,.003,'trim'],[1.309,.038,.034,'body'],[1.327,.043,.008,'coat']])drum(m,4.5,y,5.65,r,h)
 for(let j=0;j<60;j++){
   const a=j*pi/30
   box('tick',4.5+.0431*Math.sin(a),1.283,5.65+.0431*Math.cos(a),.00055,j%5?.0024:.006,.00032,0,a)
 }
 for(const sign of [-1,1]){
   rod('trim',[4.5+sign*.028,1.31,5.65],[4.5+sign*.056,1.31,5.65],.008)
   rod('coat',[4.5+sign*.049,1.31,5.65],[4.5+sign*.066,1.31,5.65],.017,.017,36)
   for(let j=0;j<32;j++){
    const a=j*pi/16
    box('body',4.5+sign*.057,1.31+.017*Math.cos(a),5.65+.017*Math.sin(a),.014,.0014,.0014)
   }
 }
 zone='Head'
 box('body',4.5,1.339,5.65,.105,.017,.082,.003)
 box('coat',4.5,1.351,5.65,.095,.008,.069,.002)
 front('trim',4.479,1.31,5.684,.0068,.012)
 front('coat',4.479,1.31,5.691,.003,.001,6)
 from('camera',4.5,1.354,5.65,1.08,1.08,1.08,pi)
 // Hood, rubber eye cup and rear controls
 box('coat',4.5,1.465,5.754,.059,.039,.024,.009)
 box('body',4.5,1.465,5.767,.043,.026,.005,.005)
 box('lens',4.5,1.465,5.770,.032,.019,.002,.004)
 box('body',4.498,1.407,5.741,.152,.099,.035,.012)
 box('rubber',4.493,1.405,5.757,.099,.072,.016,.004)
 box('lcd',4.493,1.405,5.765,.088,.0586,.002,.0008)
 for(let j=0;j<5;j++){
  const y=1.38+j*.014
  front('body',4.436,y,5.758,.005,.009)
  front('coat',4.436,y,5.763,.0041,.0018)
  if(j%2)ring('tick',4.436,y,5.764,.00175,.00025)
  else box('tick',4.436,y,5.764,.003,.00047,.0003)
 }
 for(const [x,y,r] of [[4.555,1.400,.012],[4.554,1.425,.005],[4.551,1.38,.004],[4.564,1.38,.004],[4.548,1.442,.004],[4.562,1.442,.004],[4.536,1.452,.004],[4.441,1.451,.004]]){
  front('body',x,y,5.758,r+.001,.010)
  front('coat',x,y,5.764,r,.004)
  ring('iron',x,y,5.766,r*.92,.00043)
  if(r>.01){
   for(let j=0;j<24;j++){
    const a=j*pi/12
    front(j%6?'body':'tick',x+.0092*Math.sin(a),y+.0092*Math.cos(a),5.766,.00084,.001)
   }
   front('iron',x,y,5.767,.005,.003)
  }else ring('tick',x,y,5.766,r*.36,.00025)
 }
 box('coat',4.571,1.41,5.747,.016,.074,.025,.007)
 dial(4.545,1.47,5.714,.016,.009)
 dial(4.449,1.47,5.713,.015,.012)
 drum('red',4.553,1.477,5.698,.004,.003)
 for(const x of [4.49,4.51])box('trim',x,1.486,5.716,.003,.003,.022)
 box('coat',4.5,1.485,5.716,.018,.002,.022)
 // Focus grip, internal baffles and the front coating
 const X=4.499,Y=1.416
 for(const [z,r,d,k] of [[5.543,.046,.008,'body'],[5.556,.0465,.002,'bronze'],[5.579,.046,.034,'rubber'],[5.607,.046,.012,'coat'],[5.637,.046,.015,'body']])front(k,X,Y,z,r,d,80)
 for(let i=0;i<108;i++){
   const a=i*pi/54
   box('coat',X+.046*Math.sin(a),Y+.046*Math.cos(a),5.579,.0013,.0014,.029)
   if(i%3===0)front(i===0?'red':'tick',X+.0417*Math.sin(a),Y+.0417*Math.cos(a),5.5388,.00055,.001,8)
 }
 front('coat',X,Y,5.538,.039,.002,80)
 for(let i=0;i<5;i++)ring(i===4?'iron':'body',X,Y,5.536,.029+i*.002,.00087)
 add(new T.SphereGeometry(1,64,24).scale(.029,.029,.003),'optic',X,Y,5.536)
 box('orange',4.406,1.41,5.73,.039,.013,.015,.003)
 for(let i=0;i<6;i++)rod('orange',[4.388-i*.003,1.41,5.73],[4.386-i*.003,1.41,5.73],.007)
 box('body',4.425,1.41,5.73,.008,.023,.021,.003)
 zone='Shoot'
 zone='Grip'
 from('rolling-silk',1.91,0,2.9,1.23,1,1,pi/2-.25)
 zone='Shoot'
 for(const x of [2.467,6.533]){
   rod('iron',[x,.04,.85],[x,3.25,.85],.024,.015)
   for(let j=0;j<3;j++){
    const a=2*pi*j/3
    const tip=[x+.41*Math.sin(a),.02,.85+.41*Math.cos(a)]
    rod('iron',[x,.31,.85],tip,.013)
    rod('iron',[x,.091,.85],tip,.009)
   }
   for(const y of [.35,1.24,2.42,3.23]){box('iron',x,y,.85,.073,.091,.062,.006);rod('trim',[x,y,.85],[x,y,.918],.009);box('body',x,y,.921,.073,.016,.018,.005)}
  }
  rod('iron',[2.392,3.24,.85],[6.608,3.24,.85],.023)
 
 sheet('paper',1,52,(u,v)=>{
  const s=v*6.4,a=Math.max(0,Math.min(pi/2,(s-2.65)/.6))
  return [2.72+3.56*u,.006+Math.max(0,2.65-s)+.6*(1-Math.sin(a)),.85+.6*(1-Math.cos(a))+Math.max(0,s-2.65-.3*pi)]
 })
 rod('paper',[2.648,3.24,.85],[6.352,3.24,.85],.063,.063,36)
 box('stone',4.5,.431,2.7,.46,.85,.46,.004)
 zone='Subject'
 from('perfume',4.5,.856,2.70,.85)
 zone='Flag'
 for(let k=0;k<2;k++){
   const [[x,z],[u,v]]=spec.flagXZ.slice(k,k+2)
   box('coat',(x+u)/2,1.23,(z+v)/2,Math.hypot(u-x,v-z),2.46,.035,.006,-Math.atan2(v-z,u-x))
 }
 zone='Cart'
 // Digital cart. Four independent forks with twin cheek plates, brakes and bearings.
 for(const x of [6.12,6.96])for(const z of [5.26,5.74]){
  drum('iron',x,.534,z,.018,.813)
  for(const y of [.149,.466,.896,.951])drum('trim',x,y,z,.021,.022)
  box('zinc',x,.135,z,.074,.012,.069,.004)
  drum('iron',x,.116,z,.031,.026)
  const w=z+(x<6.2?.023:-.023)
  for(const s of [-1,1]){
   const u=x+s*.023
   rod('zinc',[u,.116,z],[u,.052,w],.017,.013)
   rod('trim',[u,.052,w],[u+s*.01,.052,w],.008,.008,6)
  }
  rod('rubber',[x-.017,.052,w],[x+.017,.052,w],.052,.052,36)
  rod('zinc',[x-.019,.052,w],[x+.019,.052,w],.031,.031,24)
  box('coat',x,.083,w+.043,.044,.009,.049,.003)
 }
 for(const y of [.158,.494,.923]){
  box('body',6.54,y,5.5,.94,.031,.602,.008)
  box('rubber',6.54,y+.017,5.5,.911,.005,.564,.002)
  for(const s of [-1,1]){
   box('iron',6.54,y+.019,5.5+s*.296,.926,.037,.01,.003)
   box('iron',6.54+s*.462,y+.016,5.50,.012,.042,.59,.003)
   for(const x of [6.114,6.24,6.84,6.966])front('trim',x,y+.016,5.5+s*.302,.004,.005,6)
  }
 }
 for(const s of [-1,1]){
  const x=6.54+s*.421
  wire('iron',[[x,.887,5.26],[x+s*.111,.945,5.26],[x+s*.129,.951,5.31],[x+s*.129,.951,5.69],[x+s*.111,.945,5.74],[x,.887,5.74]],.013)
  rod('rubber',[x+s*.135,.953,5.365],[x+s*.135,.953,5.635],.019)
 }
 from('road-case',6.51,.178,5.5,.75,.44,.51)
 // Field power, signal cables, coiled tether and straps
 box('body',6.778,.605,5.508,.211,.181,.36,.017)
 for(let i=0;i<10;i++)box('coat',6.694+i*.018,.604,5.69,.01,.103,.006,.002)
 for(let i=0;i<7;i++)add(new T.TorusGeometry(.135+i*.002,.005,7,60).rotateX(pi/2),'orange',6.382,.521+i*.0105,5.55)
 for(const s of [-1,1])box('rubber',6.382+.14*s,.556,5.55,.046,.079,.028,.005)
 wire('coat',[[6.75,.66,5.34],[6.71,.678,5.15],[6.574,.89,5.14],[6.56,1.27,5.29]],.006)
 // VESA mast and three-sided sun hood
 drum('body',6.54,.961,5.349,.096,.036)
 drum('iron',6.54,1.142,5.349,.029,.351)
 for(const y of [.992,1.211,1.305])drum('zinc',6.54,y,5.349,.033,.016)
 box('body',6.54,1.285,5.401,.078,.095,.117,.009)
 const theta=-.36
 function mon(k,x,y,z,w,h,d,r=0){box(k,6.54+x*Math.cos(theta)+z*Math.sin(theta),1.31+y,5.466+z*Math.cos(theta)-x*Math.sin(theta),w,h,d,r,theta)}
 mon('iron',0,0,0,.673,.425,.055,.011)
 mon('coat',0,0,.027,.645,.407,.009,.003)
 mon('lcd',0,.002,.033,.594,.396,.002)
 mon('rubber',0,.213,.074,.682,.009,.196,.003)
 for(const s of [-1,1])mon('rubber',s*.337,.036,.074,.008,.353,.193,.002)
 for(let i=0;i<6;i++)mon(i?'zinc':'orange',.312,-.164+i*.021,.033,.009,.008,.004)
 for(let i=0;i<12;i++)mon('coat',-.221+i*.012,.153,-.028,.006,.074,.004)
 // Compact keyboard, pointing surface, compute unit and SSD dock
 box('zinc',6.507,.955,5.673,.346,.021,.128,.008,-.08)
 for(let j=0;j<5;j++)for(let i=0;i<16;i++){
  if(j===4&&i>3&&i<11)continue
  const x=(i-7.5)*.0205
  box('coat',6.507+x, .970,5.632+j*.021+.08*x,.018,.009,.018,.002,-.08)
 }
 box('coat',6.499,.97,5.715,.139,.009,.018,.002,-.08)
 box('trim',6.777,.954,5.68,.109,.02,.125,.01,-.08)
 box('zinc',6.809,.977,5.414,.175,.066,.172,.016)
 for(let j=0;j<2;j++)box('coat',6.752+.035*j,.976,5.5,.019,.007,.003,.001)
 box('body',6.198,.977,5.52,.102,.067,.18,.009)
 for(let j=0;j<3;j++){
  box('iron',6.167+j*.031,1.022,5.514,.02,.053,.127,.003)
  box('bronze',6.167+j*.031,1.038,5.578,.016,.009,.001)
 }
 zone='Lead'
 wire('orange',[[4.373,1.41,5.73],[4.32,1.4,5.76],[4.23,1.21,5.88],[4.15,.146,6.08],[4.185,.015,6.214],[4.43,.012,6.419],[5.05,.013,6.54],[5.54,.013,6.505],[5.97,.018,6.15],[6.04,.108,5.96],[6.088,.68,5.61],[6.156,.978,5.55]],.006,95)
 zone='Furniture'
  // Grip heads with milled slots, stepped disks, swivel handles and riser latches
 for(let i=0;i<8;i++){
   const z=2.3+i*.235,x=8.39+(i%2)*.225,h=1.67+.22*Math.sin(i*2.36)+i*.034
   zone='Stand'+i
   from('light-stand',x,0,z,.325,h/1.84,.325)
   const X=x-.065
   rod('metal',[X,.18,z],[X,h+.092,z],.019,.012,20)
   rod('iron',[X,.36,z],[X,h-.59,z],.022)
   for(const y of [.32,h-.62,h-.28]){
    drum('iron',X,y,z,.029,.068)
    drum('metal',X,y-.034,z,.031,.007)
    rod('metal',[X,y,z],[X-.064,y,z],.006)
    box('rubber',X-.064,y,z,.012,.07,.021,.005)
   }
   for(const [dx,r,len,m] of [[.012,.046,.05,'metal'],[-.022,.052,.022,'zinc'],[-.037,.048,.007,'coat'],[-.051,.051,.019,'trim'],[-.076,.018,.031,'iron'],[-.1,.012,.029,'metal']]){
    rod(m,[X+dx-len/2,h,z],[X+dx+len/2,h,z],r,r,32)
   }
   for(let j=0;j<4;j++){
    const a=j*pi/2+.57
    const y=h+.031*Math.cos(a),q=z+.031*Math.sin(a)
    rod('coat',[X-.062,y,q],[X-.059,y,q],.005+j*.0016)
   }
   const a=.45+.74*i
   const pt=t=>[X-.098-t*t*.95,h+t*Math.cos(a),z+t*Math.sin(a)]
   for(const j of [-1,1]){
    rod('iron',pt(0),pt(.096*j),.01,.011)
    rod('rubber',pt(.035*j),pt(.096*j),.014,.016)
    add(new T.SphereGeometry(.016,12,8),'rubber',...pt(.096*j))
   }
   const d=.08*Math.sin(i*17)
   rod('metal',[X-.043,.38,z-d],[X-.043,h+.18,z+d*.11],.009)
   rod('bronze',[X-.043,h+.177,z+d*.11],[X-.043,h+.223,z+d*.135],.008,.006)
   for(const y of [h+.024,h+.052,h+.087])drum('iron',X,y,z,.016,.005)
   for(const t of [-1,1])rod('iron',[x+.11,.17,z+t*.094],[x+.11,.39,z+t*.094],.009)
 }
 if(!config.indoor){
 zone='Furniture'
 for(const y of [.18,.38])rod('iron',[8.61,y,2.16],[8.61,y,4.08],.019)
 from('road-case',8.62,0,4.50,.72,1.87,.62)
 for(let j=0;j<3;j++){
  box('zinc',8.59,.126,2.35+j*.59,.63,.058,.57,.012)
  for(const x of [8.35,8.81])for(const z of [2.11+j*.59,2.57+j*.59])rod('rubber',[x-.012,.057,z],[x+.012,.057,z],.057)
 }
 for(let i=0;i<3;i++)rod(['ivory','oak','paper'][i],[8.73,0,5.05+i*.2],[8.898,2.68+.05*i,5.05+i*.2],.086,.086,28)
 for(let i=0;i<4;i++)box('oak',8.3175+i*.195,.858,7.225,.194,.10,2.45,.004)
 for(const z of [6.13,8.32])for(const x of [8.351,8.88])box('oak',x,.405,z,.115,.81,.125,.008)
 for(const z of [6.65,7.803]){
  box('oak',8.6,.714,z,.68,.18,1.125,.006)
  box('iron',8.248,.732,z,.024,.043,.154,.011)
  wire('bronze',[[8.24,.727,z-.073],[8.20,.717,z-.052],[8.2,.716,z+.052],[8.24,.727,z+.073]],.008)
 }
 box('oak',8.601,.112,7.225,.614,.077,2.22)
 for(let i=0;i<3;i++){
  const z=6.42+.68*i,h=.31+.085*Math.sin(7*i)
  box(i?'zinc':'oak',8.554,.147+h/2,z,.453,h,.527,.012)
  box(i?'zinc':'oak',8.554,.139+h,z,.478,.053,.536,.008)
  box('bronze',8.309,.088+h,z,.023,.123,.057,.004)
  box('iron',8.301,.078+h,z,.015,.037,.025)
 }
 for(const z of [6.787,7.19,7.85]){
  box('oak',8.45,.81,z,.4,.024,.04)
  rod('iron',[8.32,.375,z],[8.32,.69,z],.012)
 }
 for(const z of [6.59,7.806]){
  box('iron',8.253,.621,z,.026,.014,1.103)
  box('iron',8.256,.809,z,.024,.011,1.103)
  for(const i of [-1,1])rod('iron',[8.22,.73,z+.089*i],[8.26,.73,z+.089*i],.008)
 }
 rod('ivory',[8.397,.966,7.4],[8.492,.966,8.07],.056,.056,30)
 rod('rubber',[8.339,.92,7.19],[8.339,.972,7.19],.071)
 for(let j=0;j<6;j++)rod('oak',[8.62,.95,7.31],[8.62+rand()*.082,1.2+.046*rand(),7.31-.056*rand()],.006)
 box('rubber',8.458,.982,6.76,.053,.145,.098,.019)
 add(new T.SphereGeometry(.045,16,10),'ivory',8.454,1.061,6.76)
 rod('zinc',[8.42,.976,6.76],[8.41,.976,6.76],.035)
 
 rod('bronze',[8.57,.92,6.35],[8.57,1.29,6.431],.017);rod('bronze',[8.57,1.29,6.431],[8.51,1.51,6.912],.015)
 rod('metal',[8.51,1.33,6.91],[8.51,1.51,6.91],.144,.037,32)
 rod('bronze',[8.57,.91,6.35],[8.57,.949,6.35],.133)
 for(let i=0;i<6;i++)rod(i%2?'bronze':'zinc',[8.66,.91,7.12+i*.19],[8.66,.94+.135*rand(),7.12+i*.19],.055)
 rod('bronze',[8.62,.91,7.30],[8.62,1.061,7.30],.052,.057,32)
 // Hinged task light, spun metal shade and power lead
 for(const [y,z] of [[.961,6.35],[1.29,6.431],[1.49,6.902]]){
   rod('iron',[8.513,y,z],[8.605,y,z],.027)
   rod('bronze',[8.508,y,z],[8.516,y,z],.018,.018,6)
 }
 rod('zinc',[8.55,.96,6.415],[8.55,1.253,6.475],.007)
 rod('zinc',[8.55,1.25,6.46],[8.503,1.451,6.89],.007)
 add(new T.TorusGeometry(.144,.004,8,56).rotateX(pi/2),'bronze',8.51,1.329,6.91)
 add(new T.SphereGeometry(.042,24,12),'bulb',8.51,1.335,6.91)
 wire('coat',[[8.51,1.51,6.91],[8.53,1.546,6.85],[8.57,1.318,6.42],[8.681,.941,6.343],[8.87,.92,6.401],[8.9,1.244,5.84],[8.89,1.245,4.89]],.004)
 for(const z of [7.75,8.06]){
   const x=8.38
   wire('bronze',[[x,1.081,z-.023],[x,1.095,z-.12],[x,.949,z-.116],[x,.927,z+.009],[x,.931,z+.05]],.016)
   drum('iron',x,1.014,z+.01,.009,.177)
   for(let j=0;j<14;j++)drum('zinc',x,.953+j*.007,z+.01,.012,.002)
   drum('bronze',x,1.106,z+.01,.028,.012)
   rod('iron',[x-.06,.959,z+.01],[x+.06,.959,z+.01],.004)
 }
 zone='Lounge'
 // The upholstery is pulled in at each welt, with a shallow seat depression.
 function padded(m,at,w,h,d,rx,rz,round,seat=false){
   const g=new RoundedBoxGeometry(w,h,d,9,round),p=g.attributes.position,n=g.attributes.normal
   for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),u=x*2/w,v=y*2/h,t=z*2/d
    const s=Math.abs(v),edge=Math.max(Math.abs(u),Math.abs(t))
    const tuck=.008*Math.exp(-Math.pow((s-.61)*14,2))
    const wrinkle=.006*(.48*Math.sin(63*u+7*v+34*t)+.72*Math.sin(41*t-7*u+5*v))*Math.pow(edge,3)
    const pressure=seat?-.038*Math.exp(-3.4*(u*u+t*t))*Math.max(0,v):0
    const off=.014*(1-s*s)-tuck+wrinkle
    p.setXYZ(i,x+n.getX(i)*off,y+n.getY(i)*(.03*(1-edge)+wrinkle)+pressure,z+n.getZ(i)*off)
   }
   g.computeVertexNormals();g.rotateX(rx);g.rotateZ(rz);add(g,m,...at)
 }
 box('jute',1.93,.012,9.86,2.3,.024,2.9,.009)
 for(const x of [.64,1.31])for(const z of [8.98,10.82])rod('bark',[x,.024,z],[x,.17,z],.044,.056)
 padded('leather',[.956,.226,9.90],.968,.249,2.29,0,0,.056)
 padded('leather',[.623,.56,9.90],.282,.694,2.24,0,.105,.097)
 for(const s of [-1,1]){
   const z=9.9+s*.443
   padded('leather',[1.032,.438,z],.807,.215,.872,0,0,.064,true)
   padded('leather',[.782,.72,z],.252,.493,.862,.008*s,.17,.094)
   padded('leather',[.968,.468,9.9+s*1.015],.971,.496,.245,0,0,.078)
   rod('leather',[.53,.673,9.9+s*1.014],[1.39,.673,9.9+s*1.014],.152,.142,36)
   for(const x of [1.389,1.412,1.425]){
    const r=.141-(x-1.389)*1.32
    add(new T.TorusGeometry(r,.0047,7,48).rotateY(pi/2),'piping',x,.673,9.9+s*1.014)
   }
   add(new T.SphereGeometry(1,32,28).scale(.047,.139,.139),'leather',1.392,.673,9.9+s*1.014)
   for(const y of [.384,.505])wire('piping',[[.69,y,z-.424],[1.334,y,z-.424],[1.433,y,z-.376],[1.443,y,z],[1.433,y,z+.376],[1.334,y,z+.424],[.69,y,z+.424]],.004,85)
   wire('piping',[[.915,.556,z-.408],[.874,.844,z-.408],[.827,.931,z-.381],[.831,.951,z],[.827,.931,z+.381],[.874,.844,z+.408],[.915,.556,z+.408]],.0048,75)
   for(let i=0;i<9;i++)front('bronze',1.362,.233+i*.034,9.90+s*1.142,.0045,.005)
 }
 padded('twill',[1.03,.74,9.363],.223,.412,.473,-.244,.414,.098)
 // The throw follows the arm and hangs down the outside.
 function drape(u,v){
  const a=Math.max(0,Math.min(pi,(v-.13)*4.85))
  const t=Math.max(0,v-.13-pi/4.85)
  const wave=.021*Math.sin(31*u+1.9*v)+.011*Math.sin(62*u-4*v)+.008*Math.sin(10*u)
  return [.88+.48*u+.044*Math.sin(v*6+u*2),.676+(.204+wave)*Math.sin(a)-t*2.24-.18*Math.max(.13-v,0)+.023*Math.sin(u*13+v),10.914-(.196+wave)*Math.cos(a)+t*.3]
 }
 sheet('wool',112,66,drape)
 for(let j=0;j<66;j++){
  const [x,y,z]=drape(j/65,1)
  rod('wool',[x,y,z],[x+.011*Math.sin(j),y-.068-.013*Math.cos(j),z+.009],.0026)
 }
 for(let j=0;j<186;j++)rod('jute',[3.06,.014,8.426+.0155*j],[3.117+.011*Math.sin(j),.006,8.43+.0155*j],.0034)
 // Low table, stacked clothbound volumes, turning marks on an open ceramic dish.
 for(let i=0;i<4;i++){
  const x=2.092+i*.16
  box('oak',x,.324,9.94,.159,.094,1.32,.004)
  for(const z of [9.358,10.522])box('oak',x,.15,z,.159,.262,.115,.004)
 }
 for(let j=0;j<3;j++){
  const y=.374+j*.038,w=.304-j*.024,d=.362-j*.021,r=.15-j*.113
  box('ivory',2.304,y+.017,9.728,w-.008,.03,d-.007,.002,r)
  for(const h of [0,.034])box(['olive','twill','clay'][j],2.304,y+h,9.728,w,.004,d,.001,r)
  box(['olive','twill','clay'][j],2.304-.5*w*Math.cos(r),y+.017,9.728+.5*w*Math.sin(r),.006,.035,d,.001,r)
 }
 function turned(m,x,y,z,profile){add(new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),56),m,x,y,z)}
 turned('pottery',2.352,.372,10.219,[[0,0],[.069,0],[.071,.013],[.108,.029],[.143,.074],[.143,.081],[.137,.081],[.131,.071],[.096,.038],[.054,.022],[0,.022]])
 for(const y of [.4,.405,.409])add(new T.TorusGeometry(.107+(y-.4)*.8,.0015,5,50).rotateX(pi/2),'pottery',2.352,y,10.219)
 // Olive canvas work coat on a bent wire hanger.
 box('oak',6.8,1.824,11.955,1.15,.123,.065,.01)
 for(let i=0;i<5;i++)wire('iron',[[6.38+.21*i,1.82,11.938],[6.38+.21*i,1.798,11.849],[6.38+.21*i,1.842,11.78],[6.38+.21*i,1.913,11.813]],.01)
 wire('bronze',[[6.76,1.77,11.816],[6.744,1.838,11.825],[6.801,1.868,11.817],[6.837,1.826,11.817],[6.8,1.744,11.817]],.005)
 function garment(u,v,side){
   const a=(u-.5)*6.05,w=.242+.035*v-.116*Math.pow(1-v,13)
   return [6.8+Math.sin(a)*w-.042*v+.019*Math.sin(a*6+v*3)+side*(.218+.12*v),1.757-.803*v-.041*Math.abs(Math.sin(a))+.019*Math.sin(u*29)*v,11.818-(side?.061:.104)*Math.cos(a)-.036*Math.sin(a*7+v*3)-.06*v]
 }
 sheet('olive',74,22,(u,v)=>garment(u,v,0))
 for(const s of [-1,1]){
   wire('olive',[[6.8+.16*s,1.675,11.816],[6.8+.244*s,1.628,11.809],[6.8+.29*s,1.398,11.772],[6.8+.328*s,1.123,11.69]],.083)
   wire('piping',Array.from({length:17},(_,j)=>garment(s>0?.996:.004,j/16,0)),.005)
   box('olive',6.776+s*.128,1.26,11.675,.13,.135,.024,.012)
 }
 for(let j=0;j<6;j++)front('bronze',6.796-.006*j,1.624-j*.099,11.65,.008,.006)
 // Fiddle-leaf fig with shaped laminae, lateral branching and a rolled planter lip.
 const figX=2.65,figZ=11.596
 turned('pottery',figX,0,figZ,[[.176,0],[.19,.018],[.245,.407],[.253,.42],[.253,.448],[.25,.457],[.232,.457],[.224,.408],[.18,.08]])
 drum('bark',figX,.407,figZ,.231,.022)
 for(let k=0;k<3;k++){
   const b=k*2.39
   function stem(t){return [figX+.19*t*Math.sin(b)+.021*Math.cos(t*8),.414+(1.54-k*.263)*t,figZ+.118*t*Math.cos(b)]}
   wire('bark',Array.from({length:9},(_,j)=>stem(j/8)),.014)
   for(let j=0;j<12;j++){
    const [x,y,z]=stem(.27+j*.065),a=j*2.39+b,r=.23+.167*rand(),rise=.146+.164*rand()
    const p=(u,v)=>{
      const d=(.22+.94*u)*r,w=Math.pow(Math.max(0,Math.sin(u*pi)),.57)*(.21+.045*Math.sin(10*u))*(v-.5)
      return [x+d*Math.cos(a)-w*Math.sin(a),y+rise*(u+.14)-.178*u*u+.49*Math.abs(w)+.013*Math.sin(u*24)*Math.abs(v-.5),z+d*Math.sin(a)+w*Math.cos(a)]
    }
    rod('bark',[x,y,z],p(.05,.5),.004)
    sheet(j%3?'plant':'fig',10,6,p)
    wire('vein',Array.from({length:7},(_,j)=>p(j/7,.5)),.0019,10)
   }
 }
 zone='Exterior'
 // The near roofline is independent of the distant skyline and follows the street.
 for(let i=0;i<8;i++){
  const z=-13.5+5.6*i,x=-12.3-.48*(i%3),h=-.18+.79*Math.sin(i*1.22)+.31*(i%2)
  box('stock',x-2.38,h-3.1,z,4.76,6.2,5.59)
  for(let j=0;j<3;j++){
   const q=z+(j-1)*1.64
   box('trimstone',x+.06,h-1.25,q,.17,1.75,1.15)
   box('streetglass',x+.163,h-1.25,q,.054,1.58,.967)
   box('trimstone',x+.2,h-1.24,q,.053,.051,1.)
   box('trimstone',x+.2,h-1.24,q,.05,1.601,.052)
   box('trimstone',x+.16,h-2.11,q,.32,.099,1.28)
  }
  for(const s of [1,-1]){
   add(new T.BoxGeometry(3.341,.132,5.65).rotateZ(-s*.55),'slate',x-2.4+s*1.39,h+.76,z)
   if(s>0)box('trimstone',x+.08,h-.081,z,.221,.16,5.6)
   for(let j=0;j<3;j++){
    const q=z+s*2.37,xp=x-1.46-.34*j
    if(!j){
     box('stock',x-1.8,h+1.54,q,1.28,1.47,.51)
     box('trimstone',x-1.8,h+2.255,q,1.43,.127,.615)
    }
    rod('clay',[xp,h+2.31,q],[xp,h+2.84,q],.116,.092)
    for(const t of [2.37,2.77,2.84])rod('clay',[xp,h+t,q],[xp,h+t+.035,q],.121)
    rod('coat',[xp,h+2.875,q],[xp,h+2.881,q],.079)
   }
  }
  rod('clay',[x-2.4,h+1.643,z-2.8],[x-2.4,h+1.643,z+2.8],.092)
  rod('iron',[x+.27,h-.17,z+2.2],[x+.27,h-5,z+2.2],.048)
 }
 // Lead flashing, coping, iron gutters and two banks of sash windows.
 for(let i=0;i<8;i++){
   const z=-13.5+i*5.6,x=-12.3-.48*(i%3),h=-.18+.79*Math.sin(i*1.22)+.31*(i%2)
   box('slate',x+.242,h-.075,z,.212,.139,5.6)
   for(let j=0;j<3;j++){
    const q=z+(j-1)*1.64
    for(const v of [0,2.71]){
      if(v>0)box('streetglass',x+.16,h-1.25-v,q,.034,1.58,.967)
      for(const side of [-1,1]){
       box('slate',x+.235,h-1.25-v,q+side*.51,.117,1.744,.093)
       box('trimstone',x+.253,h-1.25-v,q+side*.481,.051,1.633,.039)
       box('trimstone',x+.208,h-1.25-v,q+side*.156,.048,1.58,.026)
       box('trimstone',x+.214,h-1.25+side*.392-v,q,.047,.031,.962)
      }
      box('trimstone',x+.211,h-.413-v,q,.27,.159,1.22)
      box('slate',x+.219,h-2.182-v,q,.234,.06,1.277)
    }
   }
   for(const q of [z-2.37,z+2.37]){
     box('slate',x-1.79,h+1.48,q,1.352,.224,.566)
     box('slate',x-1.79,h+2.13,q,1.336,.073,.579)
   }
   if(i%3!==1){
    rod('zinc',[x-1.36,h+.72,z+.72],[x-1.36,h+2.96,z+.72],.023)
    rod('iron',[x-1.36,h+2.78,z+.29],[x-1.36,h+2.78,z+1.18],.016)
    for(let j=0;j<6;j++)rod('iron',[x-1.6,h+2.78,z+.29+j*.17],[x-1.12,h+2.78,z+.29+j*.17],.014)
   }
 }
 }
 if(config.buildSet)await config.buildSet({T,layers,buckets,V,pi,rod,box,add,sheet,wire,zone:id=>zone=id,rand,spec,config})
 // Merge static meshes by material within independently switchable layers.
 for(const [key,gs] of buckets){
  const [group,m]=key.split('/')
  let vertices=0,indices=0
  for(const g of gs){vertices+=g.attributes.position.count;indices+=g.index?.count??g.attributes.position.count}
  const pos=new Float32Array(vertices*3),nor=new Float32Array(vertices*3),uv=new Float32Array(vertices*2)
  const idx=vertices>=65535?new Uint32Array(indices):new Uint16Array(indices)
  let base=0,corner=0
  const res=m==='brick'?[1.82,2.12]:[3,3]
  for(const g of gs){
    const p=g.attributes.position,n=g.attributes.normal
    for(let i=0;i<p.count;i++){
     const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=n.getX(i),b=n.getY(i),c=n.getZ(i)
     const k=3*(i+base),j=2*(i+base)
     pos[k]=x;pos[k+1]=y;pos[k+2]=z
     nor[k]=a;nor[k+1]=b;nor[k+2]=c
     if(m==='lcd'||m==='canopy'||m==='distant'){uv[j]=g.attributes.uv.getX(i);uv[j+1]=g.attributes.uv.getY(i)}
     else if(Math.abs(b)>.65){uv[j]=x/res[0];uv[j+1]=z/res[1]}
     else {uv[j]=(Math.abs(a)>.58?z:x)/res[0];uv[j+1]=y/res[1]}
    }
    const nidx=g.index?.count??p.count
    for(let i=0;i<nidx;i++)idx[corner++]=base+(g.index?g.index.getX(i):i)
    base+=p.count
    g.dispose()
  }
  gs.length=0
  const geo=new T.BufferGeometry()
  for(const [k,array,count] of [['position',pos,3],['normal',nor,3],['uv',uv,2]])geo.setAttribute(k,new T.BufferAttribute(array,count))
  geo.setIndex(new T.BufferAttribute(idx,1))
  const o=new T.Mesh(geo);o.name=key;o.userData.finish=m;layers[group].add(o)
 }
 return layers
}
