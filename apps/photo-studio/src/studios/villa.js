// The Mediterranean Villa: from the set kit of Light Studio (README.md, Walk-in studios)
import {indoor} from './stages.js'
import {furnish} from './villa-gear.js'
import {villaShader} from './villa-light.js'
export const finishes={lime:0xefe8df,wood:0x634a39,rock:0xc6a683,paving:0xc5bcb1,stone:0xc9bdae,foam:0xffffff,joint:0xb1a399,ocean:0xbbe4ff,linen:0xfffaf3,clay:0xb77b52,leaf:0x717847,sage:0x989765,leafDark:0x424921,skyBlue:0x677181,sand:0xc39f7c,cream:0xd7c6b4,lemon:0xfac426}
export function architecture({T,pi,buckets,box,rod,zone,sheet,add}){
 for(const [k,g] of buckets)if(/^(Shoot|Structure|Floor|Windows|Exterior|Furniture|Lounge|Trees|Curtains|Utilities)\//.test(k)){g.forEach(x=>x.dispose());buckets.delete(k)}
 zone('Structure')
 // Elliptic soffits and jambs. U is the span of the opening, D runs through the wall.
 function vault(horizontal,centre,r,h,rise,depth){
  const xyz=(u,y,d)=>horizontal?[centre+u,y,-d]:[-d,y,centre+u]
  const edge=t=>[-r*Math.cos(t*pi),h+rise*Math.sin(t*pi)]
  sheet('lime',72,4,(u,v)=>xyz(...edge(u),v*depth))
  for(const d of [0,depth])sheet('lime',72,2,(u,v)=>{const [x,y]=edge(u);return xyz(x,y+(4.8-y)*v,d)})
  for(const j of [-1,1])sheet('lime',2,2,(u,v)=>xyz(j*r,h*v,depth*u))
 }
 for(const x of [1.62,4.5,7.38])vault(true,x,1.21,2.62,1.21,.42)
 for(const [a,b] of [[0,.41],[2.83,3.29],[5.71,6.17],[8.59,9]])box('lime',(a+b)/2,2.4,-.21,b-a,4.8,.42)
 vault(false,6.45,1.77,1.32,.92,.55)
 for(const z of [2.34,10.11])box('lime',-.28,2.4,z,.56,4.8,z<5?4.68:3.78)
 box('lime',-.63,2.4,6.45,.16,4.8,3.6)
 box('lime',9.21,2.4,6,.42,4.8,12)
 box('lime',4.5,2.4,12.19,9,4.8,.38)
 zone('Utilities')
 box('lime',4.5,4.92,6,9.2,.24,12.7)
 zone('Structure')
 for(let i=0;i<7;i++)box('wood',4.5,4.68,.84+i*1.69,9.02,.24,.22,.013)
 for(let i=0;i<16;i++)box('wood',3.3375+i*.155,1.49,11.958,.153,2.98,.079,.005)
 for(const x of [3.22,5.78])box('wood',x,1.53,11.924,.103,3.06,.152,.006)
 box('wood',4.5,3.036,11.924,2.65,.122,.152,.006)
 for(const x of [4.32,4.68]){
  box('iron',x,1.16,11.899,.079,.21,.036,.005)
  add(new T.TorusGeometry(.078,.009,10,42),'iron',x,1.106,11.853)
  rod('bronze',[x,1.184,11.886],[x,1.184,11.837],.016)
 }
 zone('Floor')
 box('joint',4.5,-.051,4,9,.09,16.12)
 for(let i=0;i<24;i++)for(let j=0;j<=9;j++){
  const x=(i%2?.5:0)+j,lo=Math.max(0,x-.5),hi=Math.min(9,x+.5);if(hi<=lo)continue
  box('paving',(hi+lo)/2,-.031, -4+(i+.5)*2/3,hi-lo-.008,.062,.659,.0055)
 }
 zone('Structure')
 box('rock',4.5,.219,-4,9,.438,.24)
 for(let j=0;j<10;j++)box('paving',.45+.9*j,.469,-4,.897,.062,.32,.009)
 zone('Set')
 add(new T.SphereGeometry(43,40,24),'ocean',4.5,1,4)
}
const c=indoor(false,'https://files.threepipe.org/a/52b55c7b8f06efcf/')
export const villa={...c,villa:true,noMirror:true,softbox:null,hidden:[],exposure:1.04,lightField:loadField,
 placement:{0:[4.02,7.35,0],1:[1.79,3.05,-17],2:[7.35,2.64,36],3:[6.1,6.96,4]},
 palette:{...c.palette,...finishes},kinds:{...c.kinds,lime:22,paving:23,ocean:24,wood:25,linen:26,clay:27,rock:28,leaf:29,sage:29,leafDark:29,sand:30,cream:30,skyBlue:30,bark:31},
 shader:villaShader,
 buildSet(ctx){architecture(ctx);for(const g of ctx.buckets.get('Head/orange')||[]){g.scale(-1,1,1);g.translate(9,0,0)}furnish(ctx)}}
async function loadField(T,files){
 const response=await fetch(files+'irradiance.bin')
 if(!response.ok)throw Error('Villa irradiance unavailable')
 const data=new Uint8Array(await response.arrayBuffer())
 if(data.length!==532224)throw Error('Villa irradiance size mismatch')
 const t=new T.DataTexture(data,132,1008,T.RGBAFormat)
 t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true
 return t
}
