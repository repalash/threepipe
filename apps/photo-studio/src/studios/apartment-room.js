// The Luxury Apartment and its furniture: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {V,pi} from './forms.js'
export function room({box,put,group,cyl}){
 group('Planks')
 for(let i=0;i<40;i++)box('floor',-4.3+.215*(i+.5),-.032,0,.214,.064,7.6,.001)
 box('ceiling',0,3.23,0,8.64,.06,7.62)
 box('rug',0,.012,0,5.2,.022,4.35,.009)
 for(let j=0;j<2;j++){
  const width=j?7.6:8.6,count=j?6:7
  const win=group(j?'East window':'North window',j?4.3:0,0,j?0:-3.8);win.rotation.y=j?-pi/2:0
  box('city',0,1.6,-.048,width,3.2,.03)
  for(let i=0;i<=count;i++)box('sash',width*(i/count-.5),1.6,.033,.056,3.2,.127,.003)
  for(const y of [.047,3.12])box('sash',0,y,.025,width,.089,.11)
  for(const s of [-1,1]){
   const g=new T.PlaneGeometry(.97,3.14,176,22),a=g.attributes.position
   for(let i=0;i<a.count;i++){
    const x=a.getX(i),y=a.getY(i),u=46*x+.42*Math.sin(y*1.86+x*4.)+.53*Math.sin(11*x)
    a.setXYZ(i,x*(1.-.046*y),y+.008*Math.sin(u),.063*Math.sin(u)+.016*Math.sin(2*u+.7)+.009*Math.sin(9*x))
   }
   g.computeVertexNormals();put(g,'linen',s*(width*.5-.55),1.59,j?.22:.41)
  }
 }
 for(let j=0;j<2;j++){
  const width=j?8.6:7.6
  const bank=group(j?'South library':'West gallery',j?0:-4.3,0,j?3.8:0);bank.rotation.y=j?pi:pi/2
  box('walnut',0,1.6,-.04,width,3.2,.08)
  for(let i=-5;i<=5;i++)box('walnut',i*.554,.384,.226,.55,.616,.452,.004)
  box('walnut',0,.713,.242,6.16,.046,.49,.006)
  box('sash',0,.043,.17,6.04,.084,.34)
  for(const s of [-1,1]){
   for(const x of [1.77,3.065])box('walnut',x*s,1.94,.17,.047,2.4,.34)
   for(let l=0;l<5;l++)box('walnut',2.414*s,1.22+.462*l,.177,1.29,.038,.354,.004)
  }
  box('brass',0,1.899,.044,2.015,1.635,.074)
  box(j?'art2':'art',0,1.899,.086,1.96,1.58,.023)
  if(j){box('sash',-3.617,1.176,.008,.961,2.352,.019);box('walnut',-3.617,1.178,.026,.937,2.312,.032);cyl('brass',-3.25,.92,.063,.015,.286)}
 }
}
export function furnish(t){
 const {group,put,box,cyl,hoop}=t
 let seed=147
 const rand=()=>((seed=seed*16807%2147483647)/2147483647)
 const orb=(m,x,y,z,a,b=a,c=a)=>{const o=put(new T.SphereGeometry(1,40,26),m,x,y,z);o.scale.set(a,b,c);return o}
 const tube=(m,pts,r)=>put(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p=>V(...p))),64,r,10,false),m,0,0,0)
 const turn=(m,x,y,z,profile,n=64)=>put(new T.LatheGeometry(profile.map(([a,b])=>new T.Vector2(a,b)),n),m,x,y,z)
 const vessel=(m,x,y,z,h)=>{const o=turn(m,x,y,z,[[0,0],[.25,0],[.39,.18],[.41,.42],[.31,.67],[.15,.82],[.14,1],[.104,1],[.1,.51],[0,.4]]);o.scale.setScalar(h)}
 const dish=(x,y,z)=>turn('brass',x,y,z,[[0,0],[.047,0],[.07,.009],[.091,.033],[.103,.066],[.1,.067],[.087,.035],[.064,.014],[.034,.008],[0,.008]])
 const ellipse=(m,x,y,z,w,h,d,e=.42)=>{
  // Signed powers retain a continuous upholstered crown across the flat faces.
  const g=new T.SphereGeometry(1,76,52),p=g.attributes.position,F=x=>Math.sign(x)*Math.pow(Math.abs(x),e)
  for(let i=0;i<p.count;i++){const a=F(p.getX(i)),b=F(p.getY(i)),c=F(p.getZ(i));p.setXYZ(i,w*a*.5,h*b*.5-(m==="ivory"&&w>.8&&h<.48?.033*Math.max(b,0)*(1-a*a)*(1-c*c):0),d*c*.5)}
  g.computeVertexNormals();return put(g,m,x,y,z)
 }
 const sofa=group('Sofa',-1.595,0,-.12)
 box('sash',0,.066,0,.89,.08,2.92,.036)
 for(let j=-1;j<=1;j++){
  // Top welt follows the signed-power profile of the seat.
  const edge=[],f=x=>Math.sign(x)*Math.pow(Math.abs(x),.361)
  for(let k=0;k<=100;k++){
   const a=f(Math.cos(k*pi/50))*.95,c=f(Math.sin(k*pi/50))*.95
   edge.push([.066+.487*a,.246+.211*.778-.026*(1-a*a)*(1-c*c),j*.918+.4535*c])
  }
  put(new T.TubeGeometry(new T.CatmullRomCurve3(edge.map(x=>V(...x))),144,.0037,6,true),'thread',0,0,0)
  ellipse('ivory',.066,.246,j*.918,.974,.422,.907,.361)
  ellipse('ivory',-.395,.463,j*.947,.38,.802,.932,.424).rotation.z=.092
 }
 for(const j of [-1,1]){
  ellipse('ivory',.014,.371,j*1.424,1.107,.709,.373,.424)
  for(let i=0;i<2;i++){
   const o=ellipse(i?'ivory':'rust',-.103+i*.115,.65,j*(1.029-.47*i),.237,.505,.55,.63)
   o.rotation.set(j*(.13-.21*i),-.25*j,.26+.08*i)
  }
 }
 const chair=group('Club chair',1.65,0,-.402);chair.rotation.y=-1.16
 cyl('sash',0,.021,0,.391,.081)
 ellipse('rust',0,.208,.038,.803,.365,.792,.79)
 ellipse('rust',0,.407,.046,.796,.177,.805,.82)
 const ring=new T.PlaneGeometry(1,1,132,44),p=ring.attributes.position,edge=[]
 for(let i=0;i<p.count;i++){
  const u=p.getX(i)*2,v=(p.getY(i)+.5)*pi*2,theta=u*2.41,cap=Math.pow(Math.max(0,1-Math.pow(u,16)),.5),h=.667+.242*Math.cos(u*1.87)
  const radius=.425+(.069+.023*Math.sin(v))*Math.sign(Math.cos(v))*Math.pow(Math.abs(Math.cos(v)),.55)*cap
  const y=.044+(h-.044)*(.5+.5*Math.sign(Math.sin(v))*Math.pow(Math.abs(Math.sin(v)),.49)*cap)
  p.setXYZ(i,radius*Math.sin(theta),y,-radius*Math.cos(theta))
  if(Math.floor(i/133)===33)edge.push([radius*Math.sin(theta),y,-radius*Math.cos(theta)])
 }
 ring.computeVertexNormals();put(ring,'rust',0,0,0);tube('thread',edge,.0032)
 const table=group('Table')
 cyl('brass',0,.023,0,.445,.329,.445,128)
 for(let j=0;j<114;j++){const a=j*2*pi/114;cyl('brass',.445*Math.sin(a),.034,.445*Math.cos(a),.011,.304,.011,16)}
 cyl('glass',0,.352,0,.675,.02,.675,192)
 hoop('brass',0,.353,0,.674,.003,180).rotation.x=pi/2
 for(let i=0;i<2;i++){
   const y=.39+i*.037
   for(const t of [-1,0,1])box(t?i?'spine':'paper':'paper',.257,y+t*.017,-.084,.29+t*t*.009,t?.003:.032,.213+t*t*.009,.001).rotation.y=-.15+.207*i
 }
 dish(.257,.446,-.084)
 const arc=group('Arc',-2.14,0,1.83)
 cyl('brass',0,.023,0,.192,.037,.19,80)
 tube('brass',[[0,.06,0],[0,.88,0],[.13,1.59,-.156],[.468,2.031,-.536],[.82,2.192,-.888],[.955,2.122,-1.02],[.97,2.046,-1.045]],.012)
 orb('opal',.97,1.911,-1.045,.15)
 const side=group('Pleats',-1.694,0,-2.053)
 cyl('walnut',0,.024,0,.301,.502)
 for(let i=0;i<60;i++){const a=i*pi/30;cyl('walnut',.302*Math.sin(a),.03,.302*Math.cos(a),.012,.49,.012,8)}
 cyl('brass',0,.526,0,.336,.015,.336,64)
 vessel('earth',0,.541,0,.477);cyl('brass',0,.977,0,.025,.22)
 const shade=new T.CylinderGeometry(.172,.244,.331,120,1,true),attr=shade.attributes.position
 for(let j=1;j<attr.count;j+=2){attr.setX(j,attr.getX(j)*.944);attr.setZ(j,attr.getZ(j)*.944)}
 shade.computeVertexNormals();put(shade,'pleat',0,1.164,0)
 for(let j=0;j<2;j++){
  const bank=group(j?'South contents':'West contents',j?0:-4.3,0,j?3.8:0);bank.rotation.y=j?pi:pi/2
  for(const s of [-1,1]){
   const x=s*1.144
   cyl('brass',x,.736,.262,.091,.267,.091,48)
   put(new T.SphereGeometry(.226,64,24,0,2*pi,0,pi/2),'dome',x,1.004,.262)
   orb('opal',x,.998,.262,.056)
   for(let i=0;i<4;i++){
    const y=i===0?.736:1.239+.462*(i-1)
    box('stripe',s*2.413,1.194+i*.462,.253,1.196,.017,.042)
    const start=s*2.413-.49
    if((i+j+(s>0?1:0))%2===0){
     for(let n=0;n<8;n++){const h=.166+.2*rand();box(rand()<.43?'paper':'spine',start+n*.068,y+h/2,.16,.065,h,.165,.003);for(const t of [.14,.21,.77])box('brass',start+n*.068,y+h*t,.244,.058,.004,.003)}
     vessel(i===0?'brass':'earth',start+.86,y,.184,.298)
    }else{
     for(let n=0;n<3;n++)box(n%2?'spine':'paper',start+.801,y+.025+n*.049,.18,.298,.047,.213,.004).rotation.y=rand()*.13
     hoop('brass',start+.247,y+.149,.174,.115,.034).rotation.y=.53
    }
   }
   if(s===-1){
    vessel('earth',s*2.32,2.166,.156,.191)
    for(let i=0;i<72;i++){
     const z=.22+rand()*.237,t=rand()*6.28,x=s*2.32+rand()*.36-.18,y=2.381-rand()*.71*smooth(z)
     orb('leaf',x,y,z,.048,.097,.027).rotation.set(t,.26,rand()*1.34)
    }
   }
  }
 }
 return {sofa,chair,table,arc,side}
}
function smooth(z){return Math.max(.08,(z-.297)*5.7)}
