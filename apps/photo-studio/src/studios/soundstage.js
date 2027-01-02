// The rooms of the White Cyclorama and the Black Stage: from the set kit of Light Studio (README.md, Walk-in studios)
// All dimensions in metres. North is -Z, Y is up.
export function shell({pi,box,rod,zone,sheet,buckets,config:c}){
 const black=c.black
 // Preserve the already fitted equipment and separate the hero pedestal.
 for(const [k,gs] of buckets){
  const [group,m]=k.split('/')
  if(['Floor','Structure','Trees','Lounge','Exterior','Windows','Utilities','Furniture','Curtains'].includes(group)||group==='Shoot'&&m!=='stone'){
   gs.forEach(g=>g.dispose());buckets.delete(k)
  }
 }
 zone('Floor')
 box('slab',4.5,-.091,6,9,.18,12)
 zone('Set')
 const wall=black?'wallDark':'wall'
 box(wall,4.5,2.4,-.1,9.4,4.8,.2)
 for(const x of [-.1,9.1])box(wall,x,2.4,6,.2,4.8,12)
 box(wall,4.5,2.4,12.1,9.4,4.8,.2)
 box('acoustic',4.5,4.88,6,9,.16,12)
 for(let i=0;i<9;i++)for(let j=0;j<12;j++)box('felt',i+.5,4.775,j+.5,.984,.05,.984,.006)
 // Two-level bolted grid. The joists run between, rather than through, the wall channels.
 for(let x=.35;x<9;x+=1.38){
  box('steel',x,4.45,6,.064,.094,11.92)
  for(const y of [4.403,4.497])box('steel',x,y,6,.106,.012,11.92)
 }
 for(let z=.53;z<12;z+=1.54){
  box('steel',4.5,4.31,z,8.96,.118,.055)
  for(const y of [4.25,4.37])box('steel',4.5,y,z,8.96,.011,.099)
  for(let x=.35;x<9;x+=1.38){
   box('steel',x,4.387,z,.15,.026,.155)
   for(const dx of [-.063,.063])rod('trim',[x+dx,4.35,z],[x+dx,4.422,z],.012,.012,6)
  }
  for(const x of [.046,8.954])box('steel',x,2.22,z,.092,4.44,.16)
 }
 for(const x of [.112,8.888]){
  for(const y of [3.72,3.78])rod('steel',[x,y,.3],[x,y,11.8],.014)
  for(const z of [7.51,10.87]){
   rod('steel',[x,.38,z],[x,3.72,z],.013)
   box('metal',x,.39,z,.093,.169,.164,.008)
   for(const j of [-1,1])rod('coat',[x-.057,.39,z+j*.036],[x+.057,.39,z+j*.036],.024)
  }
 }
 // Shutter, guide rails, hood, operator chain, and personnel door.
 for(let i=0;i<44;i++)box('shutter',4.4,.036+i*.0715,11.915,3.22,.069,.058,.006)
 for(const x of [2.77,6.03]){
  box('steel',x,1.6,11.86,.09,3.2,.137,.006)
  for(let j=0;j<8;j++)box('coat',x,.125+j*.39,11.781,.022,.022,.027)
 }
 rod('shutter',[2.62,3.25,11.78],[6.18,3.25,11.78],.155,.155,40)
 for(const x of [2.59,6.21])box('steel',x,3.25,11.777,.103,.36,.38,.012)
 for(const j of [-1,1])rod('metal',[6.16+.02*j,.85,11.74],[6.16+.02*j,3.24,11.74],.004)
 box('steel',6.75,1.127,11.91,1.076,2.254,.105)
 box('shutter',6.75,1.10,11.835,.973,2.177,.065,.005)
 box('trim',6.39,1.014,11.783,.052,.19,.036,.008)
 rod('trim',[6.38,1.05,11.729],[6.53,1.05,11.729],.018)
 box('metal',6.98,2.05,11.76,.29,.087,.107,.014)
 if(!black){
  // Continuous quarter cylinders and spherical patch, all with tangent joins.
  const R=1.2,cen=1.4
  const deckWidth=c.contact?6.42:7.5
  box('cyc',1.4+deckWidth/2,-.015,3.95,deckWidth,.034,5.1)
  sheet('cyc',1,56,(u,v)=>[cen+u*deckWidth,.002+R*(1-Math.cos(pi*v/2)),cen-R*Math.sin(pi*v/2)])
  sheet('cyc',56,1,(u,v)=>[cen-R*Math.sin(pi*u/2),.002+R*(1-Math.cos(pi*u/2)),cen+v*5.1])
  const curve=(a,h,r)=>[cen-r*Math.sin(a),h,cen-r*Math.cos(a)]
  sheet('cyc',48,44,(u,v)=>curve(u*pi/2,.002+R*(1-Math.cos(v*pi/2)),R*Math.sin(v*pi/2)))
  sheet('cyc',48,1,(u,v)=>curve(u*pi/2,1.202+v*2.898,R))
  box('cyc',1.4+deckWidth/2,2.651,.172,deckWidth,2.898,.056)
  box('cyc',.172,2.651,3.95,.056,2.898,5.1)
 }else{
  zone('Floor')
  box('blackDeck',4.5,-.004,3.5,7,.02,6,.006)
  zone('Set')
  // Four cross-braced runs hung below the acoustic ceiling.
  for(const [x,z,dx,dz,n] of [[.65,.8,1,0,22],[.65,7.45,1,0,22],[.65,.8,0,1,19],[8.35,.8,0,1,19]]){
   const pt=(i,h,e)=>[x+dx*i*.35+dz*e,h,z+dz*i*.35+dx*e]
   for(const e of [-.08,.08]){
    for(const h of [4.033,4.25])rod('steel',pt(0,h,e),pt(n,h,e),.02)
    for(let j=0;j<n;j++){
     rod('steel',pt(j,4.033,e),pt(j+.5,4.25,e),.008,.008,6)
     rod('steel',pt(j+.5,4.25,e),pt(j+1,4.033,e),.008,.008,6)
    }
   }
   for(let i=0;i<=n;i++)rod('steel',pt(i,4.033,-.084),pt(i,4.033,.084),.013)
  }
  for(const side of [0,1,2]){
   const len=side===0?8.64:side===1?(c.contact?5.65:7.22):4.1
   sheet('velvet',Math.round(55*len),23,(u,v)=>{
    const t=u*len,a=t*29+.52*Math.cos(v*5+t*3)+.62*Math.sin(t*2.7)+.41*Math.cos(v*8+t)*Math.exp(-6*v)
    const x=.25+.055*Math.sin(a)+.02*Math.cos(2*a+.2)+.035*(1-v)
    const h=.032+4.12*v+.014*Math.sin(a*2.4)
    return side===0?[t+.18,h,x]:[side===1?x:9-x,h,.24+t]
   })
  }
 }
}
