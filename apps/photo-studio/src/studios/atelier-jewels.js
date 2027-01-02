// Gold and diamonds on the trays of the Jewellery Atelier: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
const vertexShader=`varying vec3 P,N,O,I;varying mat3 axes;attribute vec3 own;
void main(){
 P=(modelMatrix*vec4(position,1.)).xyz;axes=mat3(modelMatrix);N=axes*normal;
 O=own;I=transpose(axes)*(P-cameraPosition);
 gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
}`
const env=`
 varying vec3 P,N,O,I;varying mat3 axes;
 uniform float key,fill,rear,desk,ceiling;
 vec3 tent(vec3 p,vec3 d){
   vec3 o=p-vec3(1.8,.882,.48);
   vec3 t=(vec3(sign(d.x)*.144,d.y>0.?.237:0.,sign(d.z)*.144)-o)/d;
   float k=min(t.x,min(t.y,t.z));
   vec3 a=o+k*d;
   vec3 soft=vec3(.95,.867,.812);
   vec3 c=vec3(.005,.004,.003);
   if(k==t.x){
     float lamp=d.x>0.?key:fill;
     float border=1.-smoothstep(.132,.145,abs(a.z));
     c+=soft*lamp*border*(.31+.99*smoothstep(.0,.16,a.y));
     if(d.x>0.){
      float b=max(abs(a.y-.127)/.076,abs(a.z)/.044);
      c*=.16+.84*smoothstep(1.04,1.13,b);
      c+=vec3(1.,.93,.89)*key*4.1*(1.-smoothstep(.94,1.02,b));
     }
   }else if(k==t.z&&d.z<0.){
      c+=soft*rear*(.052+1.85*smoothstep(.013,.17,a.y))*(1.-smoothstep(.129,.145,abs(a.x)));
   }else if(k==t.y&&d.y>0.){
      c+=vec3(.95,.81,.65)*ceiling*(.043+.71*exp(-pow(abs(a.z+.044)/.028,2.)));
   }else if(d.z>0.){
      c+=soft*.51*(d.x>0.?key:fill)*smoothstep(.053,.114,abs(a.x))*(1.-smoothstep(.162,.225,a.y));
      c+=vec3(.62,.45,.3)*desk*.22*max(0.,-d.x);
      c+=vec3(.4,.52,.8)*smoothstep(.76,.90,d.y);
   }
   if(k==t.y&&d.y<0.)c+=vec3(.76,.55,.31)*(.019+.164*pow(abs(d.x),4.)+2.4*exp(-pow(abs(d.z+.34)*14.,2.))*(d.x>0.?key:fill));
   if(k==t.x)c*=.51+.54*smoothstep(-.05,.035,a.z)+1.75*exp(-pow(abs(a.z+.081)/.013,2.));
   float bar=smoothstep(.039,.043,abs(a.z))*(1.-smoothstep(.062,.065,abs(a.z)));
   if(k==t.x)c=mix(c*1.4,vec3(.001),bar);
   if(k==t.y&&d.y<0.&&abs(d.z+.34)>.108)c*=.092;
   return c;
 }
`
const yellow=`
void main(){
 vec3 n=normalize(N),v=normalize(cameraPosition-P);if(dot(n,v)<0.)n=-n;
 vec3 r=reflect(-v,n);
 float edge=pow(1.-max(0.,dot(n,v)),5.);
 vec3 F=mix(vec3(1.,.45,.098),vec3(.99,.93,.77),edge);
 vec3 reflected=tent(P,r);
 if(abs(P.x-1.8)>.15)reflected=vec3(.21+pow(abs(r.y),8.)+1.33*pow(max(.0,r.z),6.));
 vec3 linear=F*(reflected*1.22+.0012+vec3(.012,.006,.002)*abs(n.y)+vec3(.9,.836,.766)*smoothstep(1.16,4.1,reflected.r));
 gl_FragColor=vec4(max(linear,0.),1.);
}`
const gem=`
// Internal pavilion reflections use eight sectors and a critical-angle test.
// Crown normals come from the actual triangular faces.
void main(){
 vec3 normal=normalize(N),v=normalize(cameraPosition-P);
 if(dot(normal,v)<0.)normal=-normal;
 vec3 r=refract(-v,normal,1./2.417),local=transpose(axes)*r;
 vec3 pos=O/.00437;
 vec3 accum=tent(P,reflect(-v,normal))*.21;
 for(int i=0;i<4;i++){
   float side=local.y>0.?1.:-1.;
   float len=side>0.?(.343-pos.y)/local.y:12.;
   vec3 best=vec3(0.,1.,0.);
   for(int j=0;j<16;j++){
    float angle=(float(j)+.5)*.392699;
    vec3 face=normalize(vec3(cos(angle),side>0.?1.18:-1.154,sin(angle)));
    float f=dot(face,local),dist=(length(face.xz)*.981-dot(pos,face))/f;
    if(f>.0&&dist>.0005&&dist<len){best=face;len=dist;}
   }
   pos+=local*len;
   vec3 outDir=refract(local,-best,2.417);
   if(dot(outDir,outDir)>.5){
    vec3 ray=axes*outDir;
    vec3 light=tent(P,ray)*vec3(.86,.99,1.2);
    float glint=pow(abs(dot(ray,normalize(vec3(.5,.45,.7)))),27.);
    float pin=pow(abs(cos(atan(ray.z,ray.x)*4.+.19)),11.);
    accum+=light*(.96+.54*glint)+glint*.49+vec3(1.,.907,.788)*pin*.47*key;
    break;
   }
   local=reflect(local,best);
 }
 accum+=vec3(.051,.068,.098)*(.1+abs(local.y));
 gl_FragColor=vec4(max(accum,0.),1.);
}`
export function jewel(U,diamond){return new T.ShaderMaterial({uniforms:U,vertexShader,fragmentShader:env+(diamond?gem:yellow),side:T.DoubleSide})}
