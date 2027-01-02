// What stands at the walls of the two stages: from the set kit of Light Studio (README.md, Walk-in studios)
// Millwork and grip storage. Geometry is batched by finish.
export function dress({T,pi,add,rod,box,zone,wire,rand,buckets,config}){
 zone('Furniture')
 if(config.black){
  box('caseBox',.232,1.96,9.51,.36,.036,2.9,.004)
  for(const z of [8.31,9.4,10.68]){
   box('steel',.1,1.83,z,.042,.36,.043)
   rod('steel',[.1,1.72,z],[.39,1.942,z],.012)
   box('body',.223,2.136,z,.321,.313,.37,.023)
   box('trim',.387,2.18,z,.012,.04,.093)
   for(const d of [-1,1])box('iron',.392,2.226,z+d*.128,.015,.076,.033)
  }
  for(let i=0;i<7;i++){
   const z=9.75+.086*i,h=2.09+.12*rand()
   rod('coat',[.26,1.98,z],[.26,h,z],.037)
   rod('metal',[.26,h-.04,z],[.26,h-.022,z],.038)
  }
  for(let i=0;i<14;i++){
   const z=8.7+.23*rand(),x=.28+.09*rand(),h=.21+rand()*.52
   wire('leaf',[[x,2.14,z],[.44,2,z+.04],[.46,1.9-h*.4,z],[.46,1.94-h,z-.061]],.0028)
   for(let j=0;j<7;j++){
    const g=new T.SphereGeometry(.041,9,6).scale(.56,1.1,.64).rotateZ((rand()-.5)*1.8)
    add(g,'leaf',.45+.039*rand(),1.96-j*h/7,z+rand()*.074-j*.015)
   }
  }
  rod('felt',[.27,1.98,8.85],[.27,2.17,8.85],.103,.14)
 }
 function cabinet(x,z,dir){
  box('ply',x,.913,z,.72,.052,3.09,.007)
  box('coat',x,.455,z,.64,.86,3)
  for(const dz of [-1.5,-.51,.51,1.5])box('ply',x,.474,z+dz,.708,.861,.035)
  for(const side of [-1,1])for(let i=0;i<3;i++){
   const h=.218+.266*i,f=x+dir*.334,t=z+side
   box('ply',f,h,t,.035,.258,.944,.004)
   box('coat',f+dir*.019,h+.065,t,.022,.026,.16,.008)
  }
  box('ply',x,.498,z,.692,.026,1)
  for(const h of [.272,.707])for(const dz of [-.24,.24]){
   box('caseBox',x+dir*.074,h,z+dz,.487,.34,.453,.016)
   box('trim',x+dir*.32,h+.041,z+dz,.009,.056,.139,.004)
   box('coat',x+dir*.326,h+.041,z+dz,.009,.032,.117,.004)
  }
 }
 cabinet(8.607,7,-1);cabinet(.388,9.53,1)
 for(const dz of [-1.41,1.41]){
  box('coat',8.83,1.92,7+dz,.084,1.1,.072)
  for(let y=1.42;y<2.42;y+=.268)box('metal',8.7,y,7+dz,.34,.04,.03)
 }
 ;['coat','shutter','oat','cycPaper'].forEach((m,i)=>{
  const y=1.49+i*.268
  rod('trim',[8.58,y,5.52],[8.58,y,8.48],.034)
  rod(m,[8.58,y,5.66],[8.58,y,8.34],.12,.12,40)
  for(const z of [5.63,8.34])rod('coat',[8.58,y,z],[8.58,y,z+.032],.108)
 })
 function flight(x,y,z,w,h){
  box('caseBox',x,y,z,.645,h,w,.012)
  for(const k of [1,-1]){
   for(const v of [h*.5,-h*.5,h*.29])box('trim',x,y+v,z,.676,.023,w+.015,.003)
   for(const i of [1,-1]){
    box('trim',x+.322*k,y,z+w*.5*i,.028,h,.029)
    for(const j of [1,-1])box('metal',x+.309*k,y+j*(h/2-.013),z+(w*.5-.015)*i,.079,.074,.076,.015)
   }
   box('trim',x-.336,y+h*.26,z+w*.25*k,.035,.105,.078,.008)
   box('coat',x-.36,y+h*.26,z+w*.25*k,.018,.068,.042)
  }
  box('trim',x-.335,y-.032,z,.024,.092,.207,.012)
  box('coat',x-.354,y-.032,z,.025,.058,.172,.009)
  rod('metal',[x-.38,y-.037,z-.082],[x-.38,y-.037,z+.082],.011)
 }
 for(let i=0;i<3;i++)flight(8.44,.303+i*.49,4.75,1.02-.174*i,.46)
 for(const x of [8.18,8.68])for(const z of [4.32,5.18]){
  rod('rubber',[x-.018,.036,z],[x+.018,.036,z],.036,.036,20)
  box('trim',x,.062,z,.049,.03,.033)
  rod('metal',[x-.02,.036,z],[x+.02,.036,z],.017)
 }
 for(const dz of [-.58,.41]){
  const z=9.53+dz
  rod('coat',[1.254,0,z],[1.254,.05,z],.256,.26,44)
  rod('seat',[1.254,.045,z],[1.254,.478,z],.281,.28,60)
  for(const h of [.078,.409,.475])add(new T.TorusGeometry(.278,.006,8,54).rotateX(pi/2),'seat',1.254,h,z)
 }
 for(const [x,z] of [[.36,9.48],[8.64,6.44]]){
  rod('metal',[x,.938,z],[x,1.33,z],.095,.079,32)
  rod('coat',[x,1.32,z],[x,1.36,z],.086,.057)
  wire('coat',[[x,1.28,z+.06],[x,1.23,z+.144],[x,1.07,z+.142],[x,1.06,z+.069]],.016)
  for(let i=0;i<3;i++){
   const b=z+.32+.156*i
   rod('oat',[x,.94,b],[x,1.05,b],.041,.054,28)
   add(new T.TorusGeometry(.057,.004,8,24).rotateX(pi/2),'oat',x,1.05,b)
  }
 }
 rod('coat',[.426,.94,8.91],[.426,.971,8.91],.116)
 rod('metal',[.426,.96,8.91],[.426,1.5,8.91],.012)
 rod('coat',[.426,1.359,8.91],[.426,1.574,8.91],.184,.048,42)
 rod('bulb',[.426,1.35,8.91],[.426,1.358,8.91],.162)
 box('coat',.35,1.105,10.55,.45,.334,.57,.018)
 for(let j=0;j<18;j++)box('steel',.58,1.09,10.34+j*.023,.015,.23,.007)
 if(config.black&&config.contact){
  for(const [k,gs] of buckets)if(k.startsWith('Furniture/'))for(const g of gs){
   if(g.attributes.position.getX(0)<3)g.translate(0,0,-1.9)
  }
 }
}
