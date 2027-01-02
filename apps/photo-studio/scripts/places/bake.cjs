// bake.cjs <studio path> <out> : the finished light of a studio, as its own renderer draws it, into textures and vertex colours
const {chromium}=require('playwright'),fs=require('fs'),path=require('path')
const [,,studio,out]=process.argv, HIDE=/^(Camera|Head|Lead|Subject|Product|Atmosphere)$/
;(async()=>{
const t0=Date.now(),say=(...a)=>console.log(((Date.now()-t0)/1000).toFixed(0)+'s',...a)
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']}),p=await(await b.newContext({viewport:{width:640,height:360}})).newPage();p.on('pageerror',e=>say('ERR',e.message));p.on('console',m=>/error|ERROR/.test(m.text())&&say(m.text().slice(0,500)))
await p.goto('https://files.threepipe.org/p/photo-studio-lab/'+studio+'?capture=1');await p.waitForFunction(()=>window.loft&&window.loft.scene,null,{timeout:90000});say('scene')
fs.mkdirSync(out,{recursive:true})
// 1. the meshes, in metres, and which are large and flat (texture) or fine (a colour per vertex)
const list=await p.evaluate(hide=>{const l=window.loft,re=new RegExp(hide),H=window.H={};l.view?.(0);l.draw(640,360);const out=[]
 const names=m=>{const a=[];for(let n=m;n&&n!==l.scene;n=n.parent)a.push(n.name);return a}
 l.scene.updateMatrixWorld(true);let i=0
 l.scene.traverse(m=>{if(!m.isMesh||!m.material?.isShaderMaterial)return;for(let n=m;n;n=n.parent)if(!n.visible)return
  const nm=names(m);if(nm.some(x=>re.test(x))||m.geometry.type==='SphereGeometry'&&!m.name)return
  const g=m.geometry,P=g.attributes.position,X=g.index,n=X?X.count:P.count;let area=0;const a=P.array,v=j=>X?X.getX(j):j,e=m.matrixWorld.elements,sc=Math.cbrt(Math.abs(m.matrixWorld.determinant()))
  for(let j=0;j<n;j+=3){const q=[0,1,2].map(k=>{const w=v(j+k);return[P.getX(w),P.getY(w),P.getZ(w)]}),u=q[1].map((x,k)=>x-q[0][k]),w=q[2].map((x,k)=>x-q[0][k]);area+=.5*Math.hypot(u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0])}
  area*=sc*sc;H[i]=m;out.push({i:i++,name:nm.reverse().join('/'),tris:n/3,verts:P.count,area,mirrored:m.matrixWorld.determinant()<0,transparent:!!m.material.transparent,matrix:[...e],count:m.isInstancedMesh?m.count:0})})
 return out},HIDE.source)
for(const m of list)m.textured=!m.transparent&&m.area/m.tris>.0016&&m.tris<20000
say(list.length,'meshes',list.reduce((a,m)=>a+m.tris,0),'triangles; textured',list.filter(m=>m.textured).length,list.filter(m=>m.textured).reduce((a,m)=>a+m.tris,0),'area',list.filter(m=>m.textured).reduce((a,m)=>a+m.area,0).toFixed(0)+'m²')
const b64=x=>Buffer.from(x.buffer,x.byteOffset,x.byteLength).toString('base64'),un=(s,T)=>{const q=Buffer.from(s,'base64');return new T(q.buffer.slice(q.byteOffset,q.byteOffset+q.length))}
for(const m of list){const g=await p.evaluate(i=>{const g=window.H[i].geometry,f=a=>{const u=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let s='';for(let k=0;k<u.length;k+=32768)s+=String.fromCharCode.apply(null,u.subarray(k,k+32768));return btoa(s)}
 const full=a=>{const o=new Float32Array(a.count*a.itemSize);for(let k=0;k<a.count;k++)for(let c=0;c<a.itemSize;c++)o[k*a.itemSize+c]=a.getComponent(k,c);return o}
 const n=g.attributes.position.count;return{p:f(full(g.attributes.position)),n:f(full(g.attributes.normal)),u:g.attributes.uv?f(full(g.attributes.uv)):null,x:f(g.index?Uint32Array.from(g.index.array):Uint32Array.from({length:n},(_,k)=>k))}},m.i)
 m.p=un(g.p,Float32Array);m.n=un(g.n,Float32Array);m.u=g.u?un(g.u,Float32Array):new Float32Array(m.p.length/3*2);m.x=un(g.x,Uint32Array)}
say('geometry read')
// 2. an atlas for the large ones, in metres so that each gets the same number of pixels
const W=await import('./node_modules/watlas/dist/index.js').catch(async()=>await import('watlas'));await W.Initialize?.();const at=new W.Atlas(),tex=list.filter(m=>m.textured)
const world=m=>{const o=new Float32Array(m.p.length),e=m.matrix;for(let k=0;k<o.length;k+=3){const[x,y,z]=[m.p[k],m.p[k+1],m.p[k+2]];for(let c=0;c<3;c++)o[k+c]=e[c]*x+e[4+c]*y+e[8+c]*z+e[12+c]}return o}
for(const m of tex){m.w=world(m);const far=/Exterior|Trees|Sea|Outside|Skyline/i.test(m.name)?.18:1;for(let k=0;k<m.w.length;k++)m.w[k]*=far;const r=at.addMesh({vertexCount:m.w.length/3,vertexPositionData:m.w,vertexPositionStride:12,indexCount:m.x.length,indexData:m.x,});if(r)say('atlas',m.name,r)}
const SIZE=+(process.env.SIZE||4096);at.generate({},{resolution:SIZE,padding:3,bilinear:true,blockAlign:false,bruteForce:false});say('atlas',at.width,at.height,'charts',at.chartCount,'pages',at.atlasCount,'px/m',at.texelsPerUnit)
tex.forEach((m,k)=>{const r=at.getMesh(k),nv=r.vertexCount;m.map=new Uint32Array(nv);m.t=new Float32Array(nv*2);for(let j=0;j<nv;j++){const v=r.getVertex(j);m.map[j]=v.xref;m.t[j*2]=v.uv[0]/at.width;m.t[j*2+1]=v.uv[1]/at.height}m.ax=new Uint32Array(r.indexCount);r.getIndexArray(m.ax)})
fs.writeFileSync(out+'/atlas.json',JSON.stringify({w:at.width,h:at.height}))
// 3. each surface, drawn by its own shader: into its place in the atlas, and as a point per vertex
await p.evaluate(()=>{const l=window.loft,T=window.T3=l.scene.constructor;window.bakeMaterial=(mat,points)=>{const c=mat.clone();c.uniforms=mat.uniforms;c.defines={...mat.defines};c.vertexShader=mat.vertexShader.replace(/gl_Position\s*=\s*[^;]+;/,points?'gl_Position=vec4(place*2.-1.,0.,1.);gl_PointSize=1.;':'gl_Position=vec4(place*2.-1.,0.,1.);').replace('void main','attribute vec2 place;\nvoid main');c.fragmentShader=mat.fragmentShader.replace(/gl_FrontFacing/g,'true').replace(/(dFdx|dFdy)\(P\)/g,points?'vec3(0.)':'$1(P)');c.side=2;c.transparent=false;c.depthTest=false;c.depthWrite=false;c.blending=0;c.extensions=mat.extensions;return c}})
const dec=`const dec=(s,T)=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return new T(u.buffer)}`
const read=`const readBack=(gl,rt,w,h)=>{const a=new Float32Array(w*h*4);gl.readRenderTargetPixels(rt,0,0,w,h,a);return a}`
const aw=at.width,ah=at.height
await p.evaluate(new Function('a',`const l=window.loft;const M=Object.values(window.H)[0],G=M.geometry.constructor;`),0)
const ctor=await p.evaluate(async()=>{const T=await import('https://files.threepipe.org/p/photo-studio-lab/vendor/threepipe.mjs');window.T3=T;return !!T.WebGLRenderTarget});say('three',ctor)
await p.evaluate(([w,h])=>{const T=window.T3,gl=window.loft.gl;window.RT=new T.WebGLRenderTarget(w,h,{type:T.FloatType,minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:false});gl.setRenderTarget(window.RT);gl.setClearColor(0,0);gl.clear();gl.setRenderTarget(null)},[aw,ah])
for(const m of tex){await p.evaluate(new Function('[i,x,map,t]',`${dec};const T=window.T3,l=window.loft,m=window.H[i],g=m.geometry,M=dec(map,Uint32Array),n=M.length,geo=new T.BufferGeometry();for(const k of ['position','normal','uv']){const a=g.attributes[k];if(!a)continue;const o=new Float32Array(n*a.itemSize);for(let j=0;j<n;j++)for(let c=0;c<a.itemSize;c++)o[j*a.itemSize+c]=a.getComponent(M[j],c);geo.setAttribute(k,new T.BufferAttribute(o,a.itemSize))}geo.setAttribute('place',new T.BufferAttribute(dec(t,Float32Array),2));geo.setIndex(new T.BufferAttribute(dec(x,Uint32Array),1));
 const o=new T.Mesh(geo,window.bakeMaterial(m.material,false));o.matrixAutoUpdate=false;o.matrix.copy(m.matrixWorld);o.frustumCulled=false;const s=new T.Scene();s.add(o);l.gl.autoClear=false;l.gl.setRenderTarget(window.RT);l.gl.render(s,l.cam);l.gl.setRenderTarget(null);geo.dispose();o.material.dispose()`),[m.i,b64(m.ax),b64(m.map),b64(m.t)])}
say('atlas drawn')
const rows=256,parts=[];for(let y=0;y<ah;y+=rows){const hh=Math.min(rows,ah-y);parts.push(un(await p.evaluate(([y,w,h])=>{const a=new Float32Array(w*h*4);window.loft.gl.readRenderTargetPixels(window.RT,0,y,w,h,a);const u=new Uint8Array(a.buffer);let s='';for(let k=0;k<u.length;k+=32768)s+=String.fromCharCode.apply(null,u.subarray(k,k+32768));return btoa(s)},[y,aw,hh]),Float32Array))}
const A=new Float32Array(aw*ah*4);let o=0;for(const q of parts){A.set(q,o);o+=q.length}fs.writeFileSync(out+'/atlas.f32',Buffer.from(A.buffer));say('atlas read')
for(const m of list.filter(m=>!m.textured)){const c=await p.evaluate(i=>{const T=window.T3,l=window.loft,m=window.H[i],g=m.geometry,n=g.attributes.position.count,w=Math.min(2048,n),h=Math.ceil(n/w),geo=new T.BufferGeometry();for(const k of ['position','normal','uv'])if(g.attributes[k])geo.setAttribute(k,g.attributes[k]);const q=new Float32Array(n*2);for(let j=0;j<n;j++){q[j*2]=(j%w+.5)/w;q[j*2+1]=(Math.floor(j/w)+.5)/h}geo.setAttribute('place',new T.BufferAttribute(q,2));const rt=new T.WebGLRenderTarget(w,h,{type:T.FloatType,depthBuffer:false}),o=new T.Points(geo,window.bakeMaterial(m.material,true));o.matrixAutoUpdate=false;o.matrix.copy(m.matrixWorld);o.frustumCulled=false;const s=new T.Scene();s.add(o);l.gl.setRenderTarget(rt);l.gl.setClearColor(0,0);l.gl.clear();l.gl.render(s,l.cam);const a=new Float32Array(w*h*4);l.gl.readRenderTargetPixels(rt,0,0,w,h,a);l.gl.setRenderTarget(null);rt.dispose();o.material.dispose();const u=new Uint8Array(a.buffer,0,n*16);let t='';for(let k=0;k<u.length;k+=32768)t+=String.fromCharCode.apply(null,u.subarray(k,k+32768));return btoa(t)},m.i);m.c=un(c,Float32Array)}
say('vertices read')
const bin=[];let off=0;const put=a=>{if(!a)return null;const q=Buffer.from(a.buffer,a.byteOffset,a.byteLength),r=[off,a.length,a.constructor.name];bin.push(q);off+=q.length;return r}
fs.writeFileSync(out+'/meshes.json',JSON.stringify(list.map(m=>({name:m.name,textured:m.textured,transparent:m.transparent,matrix:m.matrix,mirrored:m.mirrored,p:put(m.p),n:put(m.n),x:put(m.textured?m.ax:m.x),map:put(m.map),t:put(m.t),c:put(m.c)}))));fs.writeFileSync(out+'/meshes.bin',Buffer.concat(bin));say('written',(off/1e6).toFixed(0)+'MB')
await b.close()})().catch(e=>{console.log('FAILED',e.stack.slice(0,900));process.exit(1)})
