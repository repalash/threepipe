import * as T from 'threepipe'

// The two geometry states share a 24 × 13 × 32 lattice. Each cell has
// 96 first-hit samples, in equal-area directions, baked against the loft meshes.
// For each change in lighting, project these locations into the current shadow
// maps. The result holds mean incoming energy and its first angular moment.
export async function transport(gl,u,url){
 const res=await fetch(url)
 if(!res.ok)throw Error('Missing light transport data')
 const buffer=new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
 if(buffer.length!==2304*832*4)throw Error('Incomplete light transport data')
 const half=buffer.length/2
 for(let i=0;i<half;i++)buffer[i+half]^=buffer[i]
 const hits=new T.DataTexture(buffer,2304,832,T.RGBAFormat)
 hits.needsUpdate=true
 const irradiance=new T.WebGLRenderTarget(24,416,{type:T.HalfFloatType,depthBuffer:false})
 const scene=new T.Scene(),eye=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const mat=new T.ShaderMaterial({
  uniforms:{...u,hits:{value:hits}},
  vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:`
  uniform sampler2D hits,depthTex,veilDepth,silkDepth;
  uniform float staging,linenAmount,diffuser;
  uniform vec3 L;
  uniform mat4 sunPV;
  vec3 unpackOct(vec2 a){
   a=a*2.-1.;vec3 n=vec3(a,1.-abs(a.x)-abs(a.y));
   if(n.z<0.)n.xy=(1.-abs(n.yx))*sign(n.xy);
   return normalize(n);
  }
  void main(){
   ivec2 uv=ivec2(gl_FragCoord.xy);
   vec3 p=(vec3(float(uv.x),float(uv.y%13),float(uv.y/13))+.5)*vec3(.375,4.8/13.,.375);
   vec4 total=vec4(0.);
   for(int j=0;j<96;j++){
    vec4 hit=texelFetch(hits,ivec2(uv.x*96+j,uv.y+int(staging)*416),0);
    if(hit.w<.04)continue;
    vec3 n=unpackOct(hit.gb);
    float gain=max(dot(n,L),0.)*hit.a;
    if(gain<.0001)continue;
    float h=1.-2.*(float(j)+.5)/96.,r=sqrt(1.-h*h),a=float(j)*2.39996323;
    vec3 dir=vec3(r*cos(a),h,r*sin(a));
    float d=hit.r*hit.r*16.;
    vec3 pos=p+dir*d+n*(.009+.017*sqrt(d));
    vec3 q=(sunPV*vec4(pos,1.)).xyz*.5+.5;
    float passSun=step(q.z,texture(depthTex,q.xy).r+.00015);
    float passLinen=1.-linenAmount*step(texture(veilDepth,q.xy).r+.0001,q.z);
    float passSilk=1.-.87*diffuser*staging*step(texture(silkDepth,q.xy).r+.0001,q.z);
    total+=vec4(dir,1.)*gain*passSun*passLinen*passSilk;
   }
   gl_FragColor=total/96.;
  }`
 })
 const screen=new T.Mesh(new T.PlaneGeometry(2,2),mat)
 screen.frustumCulled=false;scene.add(screen)
 return {texture:irradiance.texture,update(){
  gl.setRenderTarget(irradiance);gl.clear();gl.render(scene,eye)
 }}
}
