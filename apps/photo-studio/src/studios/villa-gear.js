// Plants, linen and furniture of the Mediterranean Villa: from the set kit of Light Studio (README.md, Walk-in studios)
// Dressing is independent from the architectural shell and the movable grip kit.
export function furnish({T,box,add,rod,zone,sheet,rand,pi}){
 const R=(x,y,z)=>new T.Vector3(x,y,z)
 const vase=(x,y,z,h,r,bowl=false)=>{
  const shape=bowl?[[.002,0],[.35,0],[.39,.13],[.69,.26],[.89,.57],[1,1],[.93,1],[.84,.66],[.69,.42],[.46,.32],[.002,.3]]:[[.002,0],[.63,.005],[.66,.025],[.68,.076],[.84,.23],[.96,.47],[1,.62],[.96,.71],[.83,.812],[.65,.89],[.61,.945],[.685,.947],[.68,.995],[.585,1],[.55,.934],[.57,.87],[.77,.75],[.87,.58],[.53,.14],[.002,.08]]
  const g=new T.LatheGeometry(shape.map(([a,b])=>new T.Vector2(a*r,b*h)),48)
  const ps=g.attributes.position
  for(let i=0;i<ps.count;i++){
   const theta=Math.atan2(ps.getZ(i),ps.getX(i)),t=ps.getY(i)/h
   const scale=1+.016*Math.sin(5*theta+2*t)+.008*Math.cos(9*theta+3*t)
   ps.setXYZ(i,ps.getX(i)*scale,ps.getY(i)+.003*t*Math.sin(7*theta),ps.getZ(i)*scale)
  }
  g.computeVertexNormals()
  add(g,bowl?'rock':'clay',x,y,z)
 }
 function olive(x,y,z,s,small=false){
  const origin=R(x,y,z),pt=(a,b,c)=>origin.clone().addScaledVector(R(a,b,c),s)
  const vertices=[],ids=[]
  function point(p){vertices.push(p.x,p.y,p.z)}
  function limb(points,r0,r1,winding){
   const cr=new T.CatmullRomCurve3(points),steps=14
   const g=new T.TubeGeometry(cr,steps,1,13),v=g.attributes.position
   for(let j=0;j<=steps;j++){
    const t=j/steps,o=cr.getPointAt(t)
    for(let i=0;i<=13;i++){
     const a=2*pi*i/13+2.4*t+winding
     const r=(r0*(1-t)+r1*t)*(1+.21*Math.sin(a*4+t*4)+.13*Math.cos(a*7)+.15*Math.sin(t*11)+.34*Math.exp(-t*15))
     const b=j*14+i,q=R().fromBufferAttribute(v,b).sub(o).multiplyScalar(r*s).add(o)
     v.setXYZ(b,q.x,q.y,q.z)
    }
   }
   g.computeVertexNormals();add(g,'bark')
  }
  const fork=pt(-.07,.63,.028)
  limb([origin,pt(-.08,.17,.021),pt(.012,.38,.075),fork,pt(.01,.79,.037)],small?.036:.143,small?.018:.069,1)
  if(!small)for(let i=0;i<6;i++){
   const a=i*1.047
   limb([pt(.18*Math.sin(a),0,.18*Math.cos(a)),pt(-.08+.109*Math.sin(a+.7),.18,.022+.11*Math.cos(a+.7)),pt(.008+.074*Math.sin(a+1.1),.404,.076+.071*Math.cos(a+1.1)),fork],.043,.008,a)
  }
  const c=small?.79:1
  for(let j=0;j<7;j++){
   const th=j*2.4+.1,dx=Math.cos(th),dz=Math.sin(th),r=(j<5?.54+.16*rand():.19)*c
   const k=pt(r*dx*.74,.77+.11*rand(),r*dz*.72),p=pt(dx*r,1.17+rand()*.22+(j>=5?.43:0),dz*r)
   limb([j%3===0?pt(.003,.44,.066):fork,pt(dx*r*.49,.65+.25*rand(),dz*r*.46),k,k.clone().lerp(p,.53).add(R(.068*s,.071*s,-.087*s)),p],small?.016:.06,small?.005:.017,th)
   for(let l=0;l<7;l++){
    const a=l*2.4+th+.28*rand(),b=p.clone().addScaledVector(R(.34*c*Math.cos(a),.19+.34*Math.sin(l*4.7+th),.33*c*Math.sin(a)),s)
    const m=p.clone().lerp(b,.49).addScaledVector(R(.06*dz,.04,-.07*dx),s)
    const stick=(o,e,w)=>rod('bark',o.toArray(),e.toArray(),s*w,s*w*.53,5)
    stick(p,m,.012*c);stick(m,b,.009*c)
    for(let i=0;i<10;i++){
     const u=i*2.4+a,origin=m.clone().lerp(b,.48+.52*rand())
     const tip=b.clone().addScaledVector(R(.255*c*Math.cos(u),.48*rand()-.141,.255*c*Math.sin(u)),s)
     stick(origin,tip,.0035*c)
     for(let h=0;h<(small?14:40);h++){
      const theta=u+h*2.4,q=origin.clone().lerp(tip,Math.sqrt(rand()))
      q.addScaledVector(R(Math.cos(theta),rand()-.5,Math.sin(theta)),s*.096*rand())
      const d=R(Math.cos(theta),1.39*rand()-.84,Math.sin(theta)).normalize().multiplyScalar(s*(.072+.064*rand()))
      const w=R(-Math.sin(theta),2*rand()-1,Math.cos(theta)).normalize().multiplyScalar(s*(.009+rand()*.01))
      const o=q.clone().addScaledVector(d,.49),ii=vertices.length/3
      point(q);point(o.clone().sub(w));point(o.add(w));point(q.add(d))
      ids.push(ii,ii+1,ii+2,ii+2,ii+1,ii+3)
     }
    }
   }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setIndex(ids);g.computeVertexNormals();add(g,'leaf')
 }
 zone('Trees')
 for(const x of [1.59,7.79]){
  vase(x,0,(x<4?-1.83:-2.47),.81,.38)
  rod('bark',[x,.752,(x<4?-1.83:-2.47)],[x,.769,(x<4?-1.83:-2.47)],.226)
  olive(x,.752,(x<4?-1.83:-2.47),.99)
 }
 zone('Curtains')
 rod('bronze',[.08,4.21,.12],[8.92,4.21,.12],.019)
 for(const x of [.34,3.06,5.94,8.66]){
  sheet('linen',120,55,(u,v)=>{
   const hem=Math.exp(-v*32),tie=Math.exp(-Math.pow((v-.316)/.12,2)),a=pi*19*u+.37*Math.sin(v*6+u*9)+.31*hem
   const w=.68+.23*v-.39*tie+.24*hem
   return [x+(u-.5)*w+.026*Math.sin(v*13),.012+v*4.154+.027*hem*(1+Math.sin(a)),.166+.061*(Math.sin(a)+.31*Math.sin(a*2))*(1-.36*tie)+.076*hem+.036*Math.sin(v*6+7*u)]
  })
  for(let i=0;i<11;i++)add(new T.TorusGeometry(.036,.005,8,16).rotateY(pi/2),'bronze',x-.415+i*.083,4.197,.12)
  add(new T.TorusGeometry(.2,.016,8,40).rotateX(pi/2).scale(1.12,1,.61),'sand',x,1.32,.17)
 }
 zone('Shoot')
 rod('stone',[4.5,.001,2.7],[4.5,.856,2.7],.215,.215,96)
 zone('Lounge')
 box('lime',-.02,.161,6.45,1.15,.322,4.85,.038)
 box('cream',.079,.411,6.45,.916,.178,3.54,.074)
 // A pinched textile skin, inflated at its centre and rolled at the seams.
 function cushion(z,w,h,m,x,y,lean){
  for(const sign of [-1,1])sheet(m,36,30,(u,v)=>{
   const a=2*u-1,b=2*v-1,loft=Math.pow(Math.max(.00001,(1-a*a)*(1-b*b)),.32)
   const wrinkle=.024*Math.sin(27*a+b*8)*Math.pow(Math.abs(b),5)+.013*Math.sin(b*19+a*7)*Math.pow(Math.abs(a),6)
   return [x+sign*loft*(.202+wrinkle*1.98)-b*.081,y+b*h*.5*(.875+.123*a*a+.02*Math.sin(5*a+z))+a*lean,z+a*w*.5*(.96+.052*b*b)-b*lean]
  })
 }
 for(const [i,z] of [5.18,5.833,6.45,7.067,7.72].entries())cushion(z,.712,i===2?.38:.622,i%2?'cream':'sand',-.068,i===2?.67:.78,.084*Math.sin(i+2))
 for(const z of [5.59,7.31])cushion(z,.48,.47,'skyBlue',.149,.701,z>6?.066:-.047)
 vase(.552,0,8.463,.84,.319);olive(.552,.812,8.463,.57,true)
 vase(.18,.322,4.42,.452,.204)
 rod('wood',[1.47,.001,6.45],[1.47,.286,6.45],.309,.31,60)
 rod('wood',[1.47,.286,6.45],[1.47,.37,6.45],.625,.62,96)
 for(let i=0;i<3;i++){
  const y=.294+i*.033
  add(new T.TorusGeometry(.62,.003,5,80).rotateX(pi/2),'wood',1.47,y,6.45)
 }
 vase(1.47,.37,6.45,.116,.22,true)
 for(let i=0;i<7;i++)add(new T.SphereGeometry(.043,22,12).scale(.95,.94,1.17).rotateY(i*1.24),'lemon',1.47+Math.cos(i*2.4)*(.12-i*.013),.463+i*.011,6.45+.092*Math.sin(i*2.4))
 zone('Furniture')
 box('wood',8.55,.88,6.22,.82,.121,3.36,.012)
 for(const z of [4.72,7.72])for(const x of [8.27,8.8]){
  box('wood',x,.41,z,.123,.82,.112,.004)
  rod('wood',[x,.476,z],[x,.81,z+(z<6?.31:-.31)],.043,.045,4)
  for(const h of [.86,.906])rod('iron',[8.134,h,z],[8.146,h,z],.008)
 }
 for(const z of [5.32,6.22,7.12]){
  box('caseBox',8.51,.354,z,.56,.54,.78,.016)
  for(const h of [.091,.458,.496,.615])box('metal',8.51,h,z,.568,.017,.791)
  for(const d of [-1,1]){
   box('metal',8.228,.355,z+d*.38,.028,.531,.023)
   box('trim',8.211,.46,z+d*.247,.03,.125,.072,.005)
   box('iron',8.189,.46,z+d*.247,.014,.066,.037)
   for(const x of [8.31,8.7])rod('rubber',[x-.02,.042,z+d*.301],[x+.02,.042,z+d*.301],.043)
  }
  box('trim',8.21,.306,z,.027,.086,.18,.012);box('iron',8.194,.306,z,.022,.061,.15,.004)
 }
 vase(8.49,.944,4.94,.36,.155);olive(8.49,1.26,4.94,.34,true)
 vase(8.54,.944,5.3,.228,.125);vase(8.6,.944,6.9,.44,.167);vase(8.45,.944,6.14,.116,.22,true)
 rod('bronze',[8.44,.95,7.56],[8.44,1.44,7.56],.012)
 rod('bronze',[8.44,.95,7.56],[8.44,.968,7.56],.11)
 rod('bronze',[8.44,1.3,7.56],[8.44,1.45,7.56],.156,.043,40)
 rod('bulb',[8.44,1.293,7.56],[8.44,1.30,7.56],.142)
}
