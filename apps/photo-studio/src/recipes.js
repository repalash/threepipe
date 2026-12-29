// Dimensions are expressed relative to the measured long axis of the subject.
export function panel(name,angle,elevation,dist,w,h,ev,color='#ffffff'){
    return {name,angle,elevation,dist,w,h,ev,color,on:true}
}
const key=(...p)=>panel('Key',...p),rim=(...p)=>panel('Rim',...p),fill=(...p)=>panel('Fill',...p)
function projector(pattern,angle,height,cone,roll,feather,ev,color,shift=0){
    return {...panel('Projector',angle,height,2.15,.34,.34,ev,color),kind:'spot',pattern,cone,roll,feather,shift}
 }
export const rigs=[
 ['Sunbeam','#dda87a',.46,[panel('Strip key',-48,34,2.3,.72,2.3,.6,'#fff2dd'),rim(-130,42,2,.52,1.4,1.8,'#ffe2b7'),fill(56,15,2.1,1,1.5,-1.5)]],
 ['Soft wrap','#dedfe2',.8,[key(-35,33,2.45,2.7,2,-1),fill(42,18,2,1.4,1.7,-2),rim(-169,32,2.2,1.8,.6,-.45)]],
 ['Dark field','#262427',.22,[panel('Edge L',-118,8,1.7,.29,1.85,1.4),panel('Edge R',119,10,1.7,.38,1.9,1.2,'#fff2cc'),panel('Silk',175,70,1.5,1.2,.8,-.6)]],
 ['Cool silver','#b0c0d0',.47,[key(48,47,2,.8,1.65,.55,'#ddecff'),rim(-127,19,1.9,.42,2,1),fill(4,6,2,.5,1.4,-2)]],
 ['High key','#ffffff',1.17,[key(-75,32,2.15,2,2.6,-1),fill(65,13,2.2,1,2.3,-.4),rim(176,20,1.9,2.6,2,.4)]],
 ['Hard cut','#ce8c68',.32,[key(53,40,2.65,.36,.75,3,'#ffdfaf'),rim(-143,20,1.8,.5,1.45,.6),fill(-35,27,2,.4,1.8,-2)]],
 ['Twin strips','#55565b',.42,[panel('Strip L',-63,14,2,.42,1.96,1.2),panel('Strip R',63,14,2,.42,1.96,1.1),rim(160,51,2,1.5,1.7,0)]],
 ['Blue hour','#364063',.26,[key(-50,10,1.8,.7,2,1,'#86b8ff'),rim(97,23,1.65,.7,1.8,.6,'#ffa48b'),fill(-142,49,1.9,1,1,1.2,'#9293ff')]],
 ['Porcelain','#efdfcc',.82,[key(12,68,1.6,2.3,1.6,-1.3),fill(-76,7,1.35,.78,1.4,-.6),rim(146,22,2.1,1,1.2,.2)]],
 ['Silhouette','#82828a',.12,[key(-137,12,1.5,.23,1.87,1.7),rim(136,10,1.7,.32,2.18,1.6)]],
 ['Window','#d5d1cc',.68,[panel('Window',-64,34,2.6,1.2,2.1,.78,'#dfebff'),panel('Card',82,16,1.5,.7,1.2,-.7),rim(137,31,1.7,.3,1.55,.6)]],
 ['Warm dusk','#d58466',.4,[key(32,22,2,.72,1.48,.4,'#ffcc9e'),rim(-130,12,1.5,1.16,1.2,1.3,'#ff9e5a'),fill(5,55,2.6,1.2,1.3,-1,'#cddeff')]],
 ['Overhead silk','#a5a1a0',.36,[panel('Overhead',0,86,1.65,1.98,.84,.1),panel('Driver strip',-75,21,2,.2,1.15,.7),rim(116,22,1.8,.3,1.4,1.5)]],
 ['Night drive','#161930',.15,[panel('Roof strip',65,72,1.56,2.5,.35,1.4,'#e4e8ff'),rim(129,5,2,.12,.86,2.8,'#ff402f'),fill(-57,5,1.3,.45,.86,.8,'#4f85ff')]],
 ['Butterfly','#b4a39c',.55,[key(0,46,1.8,1.5,1.45,-.46),fill(12,-7,1.6,1.1,.4,-.92),rim(159,40,2,.5,1.4,1)]],
 ['Crosslight','#403c42',.28,[key(35,34,1.75,1.24,1.1,0,'#ffe1c9'),rim(-125,30,1.65,.5,2,.64,'#b8d2ff')]],
 ['Grand tour','#898487',.25,[panel('Ceiling silk',-86,86,.645,1.35,.68,-.83,'#fff1de'),panel('Nose',-6,15,1.02,.13,.64,.95,'#ffdfbf'),rim(-132,18,1.15,.68,.09,2.15,'#ffdaa9'),panel('Sill',151,13,.96,.14,.61,1.34)]],
 ['Dial study','#453934',.54,[key(-42,48,1.9,.6,1.3,-.14,'#ffe8bc'),rim(107,18,1.3,.24,1.45,.4),fill(-121,24,1.5,.42,1.5,.45)]],
 ['Rembrandt','#685549',.21,[key(-28,32,1.54,1.3,1.2,-.32,'#ffe8d5'),fill(63,15,1.8,1.35,1.4,-2.6,'#ccdfff'),rim(139,31,1.57,.37,1.27,.72,'#ffe6c6')]],
 ['Showroom','#c7c5c3',.36,[panel('Raft',22,79,1.2,1.16,1.14,-.4),panel('Rail',-72,18,1.14,.94,.13,.7),panel('Rear',148,26,1.45,.53,1.1,.35),fill(4,1,1.8,.68,.38,-1.25)]],
 ['Venetian','#bd845e',.15,[projector(3,-21,26,37,-28,.024,3.12,'#ffe1b1'),rim(138,20,1.7,.28,1.6,.9,'#ffc395'),fill(46,12,2,.94,1.5,-2,'#dfe2ff')]],
 ['North window','#9eabb9',.32,[projector(2,-31,29,33,12,.038,3.32,'#e3efff',.31),rim(128,20,1.65,.36,1.7,.64,'#fff6e9'),fill(56,5,1.7,1.2,1.6,-2.6)]],
 ['Pool of light','#a78173',.11,[projector(1,-28,55,24,0,.31,3.56,'#ffdcbb'),rim(110,12,1.62,.19,1.66,1.4,'#ffbc88'),fill(-155,34,2,1.2,.32,.45,'#bacdff')]],
 ['Prism cut','#635467',.18,[projector(4,14,19,42,32,.035,3.5,'#f1e1ff'),rim(107,13,1.6,.23,1.74,1.55,'#ffa268'),fill(-97,17,1.7,.41,1.61,.98,'#93abff')]],
 ['Double slit','#745660',.17,[projector(5,-17,15,34,-46,.035,3.28,'#ffd8b6'),rim(124,20,1.72,.21,1.7,1.18,'#ffd9ac'),fill(-100,40,2,1,1,-1,'#a5c6ff')]],
 ['Gridded key','#817c7c',.21,[{...key(-36,29,1.56,1,1.1,.45,'#ffe3d4'),pattern:6,cone:27},rim(131,29,1.88,.19,1.7,1.57,'#b1ceff'),fill(64,10,1.86,.89,1.5,-3)]]
]
// Named emitters are independent. Long axes follow the modifier's local X axis.
const strip=(name,angle,elevation,dist,w,h,ev,color,roll=0,kind='panel')=>({...panel(name,angle,elevation,dist,w,h,ev,color),roll,kind})
const silk=(a,e,d,w,h,ev,c)=>strip('Overhead silk',a,e,d,w,h,ev,c,0,'silk')
const octa=(a,e,d,w,ev,c)=>strip('Octa',a,e,d,w,w,ev,c,0,'octa')
const ice='#cde2ff',cream='#ffdfb9',white='#fffefa',blue='#6697ff',amber='#ff884d'
const settings=new Map()
function rig(title,bg,ambient,lighting,exposure,sheen,surface='auto',textureAmount=.55,bounce=.14){
    settings.set(rigs.length,{exposure,sheen,surface,textureAmount,bounce})
    rigs.push([title,bg,ambient,lighting])
}
// 26–29 • automotive
rig('Sculpted GT','#696f7d',.31,[
 silk(-88,85,.74,1.57,.56,-1.12,white),strip('Hood sweep',-31,22,1.09,.16,.68,.47,ice,-20),
 strip('Shoulder',-136,21,1.14,.88,.084,1.69,cream,-9),strip('Rocker',149,8,1.13,.13,.52,1.06,ice),
 strip('Wheels',68,6,1.3,.72,.14,-.62,white),strip('Roofline',-82,34,1.2,1.18,.062,.94,white)
],-.48,.38,'concrete',.29)
rig('Cobalt tunnel','#171d33',.15,[
 silk(90,82,.88,1.4,.16,.65,ice),strip('Portal L',-106,14,1.08,1.17,.069,1.6,blue),
 strip('Portal R',106,14,1.08,1.17,.069,.38,blue),strip('Tail',166,8,.97,.16,.53,2.19,'#ff493c'),
 strip('Headlight',-15,6,1.07,.06,.61,2.05,white),fill(36,27,1.3,.85,.35,-1.46,ice)
],-.26,.68,'bench',.28)
rig('White hangar','#e3e6e9',.57,[
 silk(88,84,.97,1.44,.87,-1.48),strip('Side wall',-98,16,1.3,1.39,.32,-.49,ice),
 strip('Rear wall',176,18,1.21,1.12,.44,-.46,white),strip('Wheel wash',69,12,1.31,1.14,.33,-1.16),
 strip('Fender',-22,24,1.32,.16,.76,.83,cream,18)
],-.43,.17,'paper',.14)
rig('Copper horizon','#a46648',.22,[
 strip('Sunset',-129,6,1.09,1.35,.15,1.65,amber),silk(84,76,1.08,1.43,.66,-1.22,cream),
 strip('Nose',-18,9,1.16,.12,.77,1.16,white),strip('Rear flare',127,26,1.12,.67,.08,1.9,cream,-24),
 strip('Lower door',71,4,1.4,.96,.27,-.56,ice)
],-.46,.42,'concrete',.34)
// 30–33 • polished metals and enamel
rig('Atelier teal','#304042',.46,[
 strip('West silk',-54,39,1.58,.72,1.44,-.59,cream,-12,'softbox'),strip('Crystal line',-12,26,1.42,.16,1.43,-1.68,white,24),
 strip('Crown',99,8,1.27,.21,1.39,.33,white),strip('Bracelet',-133,15,1.37,.28,1.5,.48,ice),
 silk(7,79,1.53,1.44,.49,-.42,white),fill(45,7,1.72,1.14,.68,-2.46,ice)
],-.37,.38,'bench',.32)
rig('Pearl sweep','#e2d6c8',.68,[
 octa(-37,31,1.96,1.48,-.88,white),strip('Fine edge',-103,12,1.26,.17,1.22,.68,cream),silk(-5,78,1.36,1.38,.42,-.64),
 strip('Cool edge',122,19,1.51,.28,1.57,.59,ice),fill(44,12,1.71,1.16,.69,-1.58)
],-.38,.24,'silk',.23)
rig('Black ceramic','#17171b',.19,[
 strip('Blade',-64,14,1.31,.12,1.63,1.45,white,-22),strip('Reverse',141,24,1.49,.24,1.2,1.48,ice),
 strip('Lip',-142,37,1.26,.77,.086,1.57,cream,14),silk(0,78,1.63,1.25,.31,-.47),
 strip('Dial',-23,5,1.72,.71,.91,-1.69,white)
],-.18,.51,'rubber',.22)
rig('Amber facets','#674634',.31,[
 strip('Lustre',-50,21,1.32,.35,1.13,.18,cream),strip('Rim',125,29,1.46,.15,1.22,1.47,amber),
 strip('Kicker',-144,12,1.31,.18,1.52,.6,ice),projector(1,31,48,25,-15,.35,2.72,cream),silk(0,81,1.42,1.23,.58,-1.32)
],-.25,.39,'walnut',.24)
// 34–36 • shoes and soft goods
rig('Trackside','#c8c3b9',.49,[
 strip('Upper',-58,35,1.98,1.48,.94,-.21,white,-27,'softbox'),strip('Knit rake',84,13,1.46,.28,1.68,.02,cream),
 strip('Heel',-146,14,1.43,.26,1.32,.46,ice),silk(43,78,1.8,1.34,.64,-.84),
 strip('Tread',-5,6,1.55,1.35,.19,-1.25,ice)
],-.39,.08,'concrete',.55)
rig('Afterburn','#53352f',.21,[
 projector(4,-9,25,55,31,.12,3.56,cream),strip('Amber edge',-129,22,1.5,.49,1.5,.66,amber),
 strip('Ice edge',123,37,1.46,.28,1.4,.87,ice),octa(-35,39,1.83,1.18,-1.61,white)
],-.3,.17,'rubber',.43)
rig('Cool catalog','#bfcbd7',.68,[
 silk(-72,82,1.74,1.72,1.03,-1.32,ice),octa(-28,32,1.85,1.53,-.73,white),
 strip('Seam',124,16,1.52,.31,1.61,.36,white),fill(63,15,1.53,1.04,.74,-1.62)
],-.48,.18,'paper',.2)
// 37–39 • skin and sculpture
rig('Sculptor','#7d6a62',.23,[
 octa(-27,31,1.63,1.28,-.41,'#ffe7d2'),strip('Shoulder',138,22,1.58,.29,1.13,.41,cream),
 strip('Crown',-155,47,1.74,1.13,.35,.15,ice),fill(62,14,1.82,1.26,1.45,-2.62,ice)
],-.92,0,'paper',.35,.09)
rig('Beauty dish','#c9b9b1',.46,[
 octa(12,36,1.52,1.06,-.31,white),strip('Chin card',9,-6,1.23,1.22,.36,-1.37,cream),
 strip('Left ear',-122,17,1.87,.31,1.34,.17,ice),strip('Right ear',139,19,1.86,.29,1.31,.13,white)
],-.97,0,'paper',.13)
rig('Two gels','#29223f',.15,[
 octa(-28,21,1.92,1.13,-.04,'#ffe1d4'),strip('Ultraviolet',108,14,1.49,.57,1.42,.21,'#aa72ff'),
 strip('Cyan',-126,21,1.61,.37,1.48,.62,'#5eddff'),silk(64,82,1.56,.93,.3,-.66,ice)
],-.75,0,'paper',.32)
// 40–41 • fragrance and jewellery
rig('Glass contour','#715541',.3,[
 strip('Left line',-112,6,1.34,.18,1.61,.87,cream),strip('Right line',117,12,1.27,.12,1.68,.75,white),
 strip('Label',-22,26,1.81,.71,.86,-.98,white),strip('Through glass',175,6,1.28,.52,1.02,.21,cream),
 silk(-7,83,1.47,1.22,.48,-.36),strip('Cap',67,34,1.37,.19,.63,.34,ice,-18)
],-.45,.58,'bench',.15)
rig('Eight facets','#413f48',.28,[
 ...Array.from({length:7},(_,i)=>strip('Facet '+(i+1),[-150,-105,-58,-16,39,94,145][i],[18,38,12,41,26,9,43][i],1.5,.12,i%2?.84:1.29,[.87,.63,.55,-.72,.24,1.08,.63][i],[cream,white,ice,white,cream,white,ice][i],i%2?27:-14)),
 silk(-64,84,1.43,1.13,.56,-1.19)
],-.32,.42,'aluminium',.18)
export const recommended={
 aster:[0,40,20,21,22,23,24,25],car:[26,27,28,29,16,19,13,12,9,6],watch:[30,31,32,33,41,17,2,6,13,9,3],
 digital:[17,30,32,33,31,2],portrait:[37,38,39,18,25,20,21,23,7],shoe:[34,35,36,28,1,20,21,7,23,22],ring:[2,41,33,32,31,40,17,22,24,9,6,13,3]
}
export const BUILT_IN=rigs.length
const added=new Map()
// A lighting preset from outside the app, the person's own or the catalog's: the rig's index. `info`: its key (one rig per
// key), where it comes from ('mine' or 'catalog') and its drive item or its credit.
export function addRig(lighting,info){
 const known=[...added].find(([,a])=>a.info.key===info.key)?.[0]
 const i=known??rigs.length
 let title=lighting.title,n=2
 while(rigs.some((r,j)=>j!==i&&r[0]===title))title=lighting.title+' ('+(n++)+')'
 rigs[i]=[title,lighting.bg,lighting.ambient,lighting.lamps]
 added.set(i,{lighting:{...structuredClone(lighting),title},info})
 return i
}
export const rigInfo=i=>added.get(i)?.info
// Out of the lists; shots that use it keep their own copy of the lights
export function removeRig(i){if(added.has(i))added.get(i).info.removed=true}
export const listed=i=>!added.get(i)?.info.removed
export function recipe(i){if(added.has(i))return structuredClone(added.get(i).lighting);const [title,bg,ambient,lamps]=rigs[i];return {title,bg,ambient,surface:'auto',textureScale:1,textureAmount:.78,bounce:i>=20?.39:.18,lamps:structuredClone(lamps),exposure:i===18?-.96:i===16?-.44:0,solo:-1,shadow:true,room:'studio',sheen:i===2?.76:i===6?.34:i===16?.27:i===17?.49:i===18?0:.12,beam:i===0?1:i===5?.58:i===10?.94:0,tilt:i===10?-30:22,...settings.get(i)}}
