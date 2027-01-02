// The White Cyclorama and the Black Stage: from the set kit of Light Studio (README.md, Walk-in studios)
import {lights} from './practicals.js'
import {kinds,studioShader} from './stage-light.js'
import {dress} from './outfit.js'
import {shell} from './soundstage.js'
export function indoor(black,files){
 const palette={panel:0xfffefe,warm:0xffab66,cool:0x8bcaff,seat:0xac552c,caseBox:0x232325,cycPaper:0xfffefc,oat:0xe6d9c7,ply:0xc3a381,bulb:0xffcf91,wall:0xbcbab7,wallDark:0x2d3035,acoustic:0x18181b,steel:0x65646a,cyc:0xfdfcf9,blackDeck:0x202127,velvet:0x1b1b20,shutter:0x747577,felt:0x35363a,slab:0x938b85,stone:black?0x25262b:0xf4f3f1}
 if(black)Object.assign(palette,{shutter:0x424343,felt:0x19191d,slab:0x786f6a,steel:0x3b3838,velvet:0x141416,blackDeck:0x09090b,ply:0xb68c65})
 return {files,black,indoor:true,contact:true,level:8,palette,kinds,exposure:black?1.12:.81,hidden:['panel'],
  // The softbox above the product: the middle, width and depth
  softbox:{at:[4.5,3.575,3.25],size:[3,2]},
  // Tripod, silk, V-flat and cart: x, z and the turn in degrees
  placement:black?{0:[4.5,7.59,0],1:[1.69,2.86,4],2:[7.21,1.88,10],3:[6.54,7.68,0]}:{0:[4.5,7.25,0],2:[7.05,1.79,14],3:[5.86,7.68,4]},
  buildSet(ctx){shell(ctx);dress(ctx);lights(ctx)},
  shader:studioShader(black,true)}
}
export const white=indoor(false,'https://files.threepipe.org/a/0f53e03d9d118844/')
export const black=indoor(true,'https://files.threepipe.org/a/f8568b331d1497f1/')
