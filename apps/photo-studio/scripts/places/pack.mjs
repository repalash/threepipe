// pack.mjs <folder> <out.glb>: baked light as one picture and colours per vertex, compressed
import fs from 'node:fs'; import {createRequire} from 'node:module'
const q=createRequire('/home/user/threepipe/package.json'),{Document,NodeIO}=q('@gltf-transform/core'),{ALL_EXTENSIONS,KHRMaterialsUnlit,EXTMeshoptCompression,EXTTextureWebP}=q('@gltf-transform/extensions'),{weld,meshopt,join,dedup,prune,reorder,quantize}=q('@gltf-transform/functions'),sharp=q('sharp'),{MeshoptEncoder,MeshoptSimplifier}=await import('/home/user/threepipe/node_modules/meshoptimizer/index.js')
await MeshoptEncoder.ready
const [,,dir,out]=process.argv,{w,h}=JSON.parse(fs.readFileSync(dir+'/atlas.json')),M=JSON.parse(fs.readFileSync(dir+'/meshes.json')),bin=fs.readFileSync(dir+'/meshes.bin'),f=fs.readFileSync(dir+'/atlas.f32'),A=new Float32Array(f.buffer,f.byteOffset,w*h*4),PEAK=4
const get=r=>r&&new (globalThis[r[2]])(bin.buffer.slice(bin.byteOffset+r[0],bin.byteOffset+r[0]+r[1]*4))
const srgb=x=>{x=Math.min(1,Math.max(0,x/PEAK));return x<=.0031308?x*12.92:1.055*x**(1/2.4)-.055}
// the edges of each piece run on over the empty pixels, so that no black line shows
const px=Buffer.alloc(w*h*4),full=new Uint8Array(w*h);for(let i=0;i<w*h;i++){if(A[i*4+3]>0){for(let c=0;c<3;c++)px[i*4+c]=Math.round(srgb(A[i*4+c])*255);px[i*4+3]=255;full[i]=1}}
let front=[];for(let i=0;i<w*h;i++)if(full[i])front.push(i);
for(let n=0;n<6;n++){const next=[];for(const i of front){const x=i%w;for(const [d,ok] of [[-1,x>0],[1,x<w-1],[-w,i>=w],[w,i<w*(h-1)]]){const j=i+d;if(!ok||full[j])continue;full[j]=1;px[j*4]=px[i*4];px[j*4+1]=px[i*4+1];px[j*4+2]=px[i*4+2];px[j*4+3]=255;next.push(j)}}front=next}
let img=sharp(px,{raw:{width:w,height:h,channels:4}}).flip().removeAlpha();const S=+(process.env.TEX||4096);if(w>S)img=img.resize(S,Math.round(h*S/w));const webp=await img.webp({quality:+(process.env.Q||82),effort:5}).toBuffer()
const d=new Document(),buf=d.createBuffer(),unlit=d.createExtension(KHRMaterialsUnlit);d.createExtension(EXTTextureWebP).setRequired(true)
const mat=(n,a=1)=>d.createMaterial(n).setExtension('KHR_materials_unlit',unlit.createUnlit()).setDoubleSided(true).setBaseColorFactor([1,1,1,a]).setExtras({peak:PEAK})
const big=mat('Baked').setBaseColorTexture(d.createTexture('light').setImage(webp).setMimeType('image/webp')),fine=mat('Baked colours'),cloth=mat('Baked cloth').setAlphaMode('BLEND'),scene=d.createScene('room'),groups=new Map()
let drop=0
for(const m of M){const p=get(m.p),e=m.matrix,x=get(m.x),map=get(m.map),t=get(m.t),c=get(m.c),n=map?map.length:p.length/3,P=new Float32Array(n*3)
 for(let k=0;k<n;k++){const s=map?map[k]:k;for(let a=0;a<3;a++)P[k*3+a]=e[a]*p[s*3]+e[4+a]*p[s*3+1]+e[8+a]*p[s*3+2]+e[12+a]}
 const glass=/\/(glass|streetglass)$/i.test(m.name)&&m.transparent;if(glass){drop++;continue}
 const pr=d.createPrimitive().setAttribute('POSITION',d.createAccessor().setType('VEC3').setArray(P).setBuffer(buf)),ix=m.mirrored?x.slice().reverse():x
 pr.setIndices(d.createAccessor().setType('SCALAR').setArray(ix).setBuffer(buf))
 if(m.textured){for(let k=0;k<n;k++)t[k*2+1]=1-t[k*2+1];pr.setAttribute('TEXCOORD_0',d.createAccessor().setType('VEC2').setArray(t).setBuffer(buf)).setMaterial(big)}
 else{const C=new Uint8Array(n*4);for(let k=0;k<n;k++){for(let a=0;a<3;a++)C[k*4+a]=Math.round(255*Math.sqrt(Math.min(1,Math.max(0,c[k*4+a]/PEAK))));C[k*4+3]=m.transparent?Math.round(255*Math.min(1,Math.max(0,c[k*4+3]))):255}
  pr.setAttribute('COLOR_0',d.createAccessor().setType('VEC4').setArray(C).setNormalized(true).setBuffer(buf)).setMaterial(m.transparent?cloth:fine)}
 const g=m.name.split('/')[0];if(!groups.has(g)){const o=d.createNode(g);scene.addChild(o);groups.set(g,o)}groups.get(g).addChild(d.createNode(m.name).setMesh(d.createMesh(m.name).addPrimitive(pr)))}
await d.transform(weld(),dedup(),join({keepNamed:false}),prune({keepExtras:true}))
await d.transform(meshopt({encoder:MeshoptEncoder,level:'high'}))
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder});await io.write(out,d)
console.log('picture',(webp.length/1e6).toFixed(2)+'MB','glb',(fs.statSync(out).size/1e6).toFixed(2)+'MB',groups.size,'groups',[...groups.keys()].join(),'left out',drop)
