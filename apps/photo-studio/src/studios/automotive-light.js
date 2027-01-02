// The materials of the Automotive Studio: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {lampGLSL} from './lamps.js'
const keys='wall floor disc steel dark roof shutter silk skirt paint glass rubber carbon alloy rim caliper rotor led tail amber left right display finder chain'.split(' ')
const vert=`varying vec3 P,N,O;attribute vec3 own;
void main(){O=own;P=(modelMatrix*vec4(position,1.)).xyz;N=mat3(modelMatrix)*normal;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`
const frag=`${lampGLSL}
varying vec3 O;uniform float k,key,fill;
uniform mat4 reflectPV;
uniform sampler2D mirror,contact,cement,indirect;
uniform float high,stripL,stripR,bay;
uniform vec3 east,west,silkSize;
vec3 amber=vec3(1.,.415,.103);
float sq(float x){return x*x;}
float pool(vec3 a){return 1./(1.+dot(a,a));}
vec3 bounce(){
 vec3 p=clamp(P+vec3(12.,0.,10.),vec3(.5),vec3(23.5,8.5,21.5));
 vec2 b=vec2(p.x,p.z+22.*floor(p.y-.5))/vec2(24,198);
 vec4 a=mix(texture2D(indirect,b),texture2D(indirect,b+vec2(0.,22./198.)),fract(p.y-.5))*.2125;
 return vec3(a.r*key+a.g*fill+a.b*(stripL+stripR)*.5)+a.a*bay*amber;
}
float lamp(vec3 pt){
 vec3 q=pt-P;q.y-=clamp(q.y,-1.025,1.025);return pool(q*.86);
}
uniform vec3 enamel;
uniform float coat;
uniform sampler2D monitor;
float bank(vec3 lightPos,vec3 r){
 vec3 norm=normalize(-lightPos),delta=lightPos-P;
 float t=dot(norm,delta)/min(-.001,dot(norm,r));
 vec3 q=P+r*t-lightPos;
 return step(.001,t)*(1.-smoothstep(.1,.185,abs(dot(q,vec3(norm.z,0.,-norm.x)))))*(1.-smoothstep(1.01,1.05,abs(q.y-1.45)));
}
vec3 lacquer(vec3 n,vec3 v,vec3 r,float edge,float poolTop,vec3 indirectLight){
 // Mirror rays intersect the hoisted diffuser and the two rolling banks.
 vec3 hit=P+r*((high-P.y)/max(.001,r.y));
 vec2 rect=abs(hit.xz-vec2(0.,silkSize.z))-silkSize.xy*.5;
 float dist=max(rect.x,rect.y);
 float panel=step(.0,r.y)*(1.-smoothstep(-.082,.102,dist))*key;
 float roll=exp(-sq(dist*.72))*key;
 float strips=stripL*bank(west,r)+stripR*bank(east,r);
 float facing=max(.0,n.y),smoothEdge=pow(1.-max(.0,dot(v,n)),2.);
 // Graded perimeter bounce and a narrow bright return at the cove shoulder.
 float y=r.y+.013*r.x;
 float width=clamp(fwidth(y)*.53,.019,.09);
 float shoulder=exp(-sq((y-.775)/width))*key;
 float sweep=exp(-sq((y-.636)/max(width,.029)))*(.45*stripL+.55*stripR);
 float broad=exp(-sq((y-.784)/.059))*fill;
 float curve=exp(-sq((y-.394)/.035))*fill;
 float bar=exp(-sq((y-.38)/.013))*fill;
 float halo=exp(-sq((y-.38)/.171))*fill;
 float low=exp(-sq((y+.52)/.028))*fill;
 float white=(panel*(.026+.47*roll)+strips*.76+shoulder*5.36+sweep*1.3+bar*.74+low*.074);
 vec3 coatLight=vec3(1.,.974,.968)*white*(.24+1.07*smoothEdge)*coat;
 float base=.006+.12*facing*poolTop+.29*halo+.03*fill*max(.0,-n.y)+.015*key*roll;
 if(k==9.)return enamel*(base+5.9*shoulder+1.4*sweep+1.27*broad+.62*curve+.59*low+indirectLight*.15+panel*.041+strips*1.94)+coatLight+vec3(.012*edge);
 if(k==10.)return vec3(.001+.001*halo+.003*panel+.051*roll*panel+.064*strips)+coatLight*.083;
 if(k==11.)return vec3(.006+.014*facing+.012*halo+.031*roll+.033*edge+.014*max(0.,r.y));
 if(k==12.)return vec3(.00075+.003*halo+.032*edge)+.063*coatLight;
 float chrome=k==13.?1.:k==14.?.22:.38;
 if(k==13.||k==14.)chrome*=.7+1.86*smoothstep(.42,.92,abs(r.y))+.45*edge;
 if(k==16.)chrome*=.48+1.4*max(0.,.85-P.y);
 return chrome*(vec3(.016+.026*fill+.012*facing+.158*halo+panel*.92+.33*roll+.13*edge)+coatLight*1.9);
}
void main(){
 vec3 n=normalize(N),v=normalize(cameraPosition-P);if(dot(v,n)<0.)n=-n;
 vec3 r=reflect(-v,n);float edge=pow(1.-max(.0,dot(v,n)),4.);
 float top=smoothstep(.68,.92,r.y),line=exp(-pow(abs(r.y-.24)*7.,2.));
 float light=.07+.49*max(.0,n.y);
 vec3 c=vec3(.036*light+.042*edge);
 float h=high*.25;
 vec3 indirectLight=bounce();
 float poolTop=pool(vec3(max(abs(P.x)-3.,0.),P.y*.58,max(abs(P.z)-1.44,0.))/(3.8*h)) *key/max(.64,h);
 float wings=stripL*lamp(west+vec3(0,1.45,0))+stripR*lamp(east+vec3(0,1.45,0));
 vec3 ap=vec3(abs(P.x),P.yz);
 float warm=bay*(pool((ap-vec3(2.98,2.52,6.985))*1.94)+pool((ap-vec3(2.98,5.24,6.985))*2.)+pool(ap-vec3(4.42,2.,11.41))+pool(ap-vec3(6.31,2.24,11.41)));
 float base=texture2D(cement,(P.xz+P.y*vec2(.217,1.))*.34).r-.5;
 float grain=texture2D(cement,P.xz*2.2).r-.5;
 vec3 field=indirectLight+vec3(.008+.3*poolTop+.28*wings)+warm*amber;
 if(k==0.){
   float arc=pool(vec3(P.x*.114,P.y*.42,(P.z+10.)*.14));
   arc*=1.-smoothstep(2.,6.,P.y)*.87;
   c=vec3(1.,.95,.922)*(.018*fill+fill*.47*arc+.45*poolTop+.23*wings+.47*indirectLight)*(.92+.21*base)*mix(vec3(1.),vec3(1.08,.933,.84),smoothstep(2.,11.,abs(P.x)));
 }
 if(k==0.)c*=1.-.36*smoothstep(2.,7.8,P.y);
 if(k==0.)c=mix(vec3(.164,.155,.147)*fill,c,smoothstep(0.,.97,P.y));
 if(k==1.||k==2.){
  bool disc=k==2.;
  vec2 coord=P.xz*.05+.5;
  float occ=.82*textureLod(contact,coord,1.).r+.56*textureLod(contact,coord,2.98).g+.72*textureLod(contact,coord,5.).b+.34*textureLod(contact,coord,6.).b;
  vec4 m=reflectPV*vec4(P,1.);
  vec2 st=.5+.5*m.xy/m.w;
  float stroke=texture2D(cement,vec2(P.x*.6,P.z*4.)).r-.5;
  float scatter=.67*base+.75*grain+.42*stroke;
  float lod=(disc?1.28:2.65)+scatter*2.;
  vec3 ref=textureLod(mirror,st+vec2(.003,.024)*scatter,lod).rgb;
  vec3 direct=vec3(1.,.942,.914)*(.034*fill+.68*poolTop+.44*wings)+amber*warm*.75+indirectLight;
  c=direct*(disc?.016:.205)*max(.52,1.+(disc?.18:.43)*base+1.65*grain+stroke*1.65);
  c+=pow(ref,vec3(2.2))*(disc?.53+.13*edge:.24+.51*edge);
  if(!disc){float streak=0.;for(int i=0;i<2;i++){vec3 pt=i==0?west:east;vec2 ray=normalize(cameraPosition.xz-pt.xz),q=P.xz-pt.xz;float df=dot(q,ray);streak+=(i==0?stripL:stripR)*exp(-sq(dot(q,vec2(ray.y,-ray.x))/.165)-sq((df-1.77)/4.7))*smoothstep(-.25,.4,df);}
  c+=vec3(4.28*streak+.126*wings+.096*poolTop);occ*=1.-smoothstep(7.1,7.69,-P.z);}
  vec2 delta=abs((P.xz+cameraPosition.xz*P.y*.001)+v.xz*(high/max(.012,v.y))-vec2(0.,silkSize.z))-silkSize.xy*.5;
  vec2 blur=max(vec2(0.),delta);
  float spec=exp(-.18*dot(blur,blur));
  c+=key*(disc?.062:.98)*spec*vec3(1.,.97,.926);
  float abrasion=.5+.5*sin(P.x*38.+P.z*210.+sin(P.z*50.)+scatter*14.);
  c*=1.+(abrasion-.5)*.038+clamp(scatter,-.3,.3)*.61;
  c*=max(.018,exp(-4.8*occ));
  if(!disc)c=mix(c,vec3(.164,.155,.147)*fill,smoothstep(7.55,7.86,max(-P.z,abs(P.x)-2.)));
 }
 if(k==3.||k==4.||k==5.||k==6.||k==8.||k==12.){
  c=(k==3.?.079:k==6.?.15:.031)*field*(.22+max(n.y,0.)+.52*abs(n.x))+.001+(.002+.064*edge+.028*line)*(.22+field);
  if(k==6.)c+=vec3(.012)*fill;
 }
 if(k==3.)c+=.013*(.1+warm*amber);
 if(k==13.&&P.y<.025&&abs(length(P.xz)-3.51)<.045)c+=.38*key;
 if(k==1.)c*=1.-.72*smoothstep(6.68,7.95,P.z);
 if(k==4.||k==6.)c+=.037*warm*amber;
 if(k==3.||k==4.||k==6.) {
   vec3 t=vec3(mod(ap.x-3.236,.79)-.395,P.y-2.49,P.z-10.67);
   c+=bay*amber*(.089*pool(t*2.7)*smoothstep(3.21,3.74,ap.x)*(1.-smoothstep(6.,6.6,ap.x))+.06*warm);
   c+=vec3(.023,.021,.018)*smoothstep(5.,8.,P.y)*(.32+.64*abs(n.y));
   if(k==6.)c+=.024*vec3(1.,.78,.62)*bay*pool(vec3(ap.x*.5,P.y-2.,0.));
 }
 if(k==8.)c*=.51; if(k==12.)c*=.21;
 if(k==7.)c=vec3(key*(1.06+4.75*max(.0,1.-dot(O.xz/vec2(5.1,2.73),O.xz/vec2(5.1,2.73)))));
 if(k==19.)c=bay*amber*vec3(41.,7.,2.);
 if(k==20.||k==21.)c=vec3(6.)*(k==20.?stripL:stripR);
 if(k>=9.&&k<=16.)c=lacquer(n,v,r,edge,poolTop,indirectLight)*(.26+.74*smoothstep(0.,.19,P.y));
 if(k==15.)c=vec3(1.,.32,.008)*(.43+light);
 if(k==17.)c=vec3(4.5,6.9,12.);
 if(k==18.)c=vec3(3.,.004,.012);
 if(k==24.){if(P.y<high+.46)discard;c=vec3(.041+.26*abs(n.y));}
 if(k==22.||k==23.){
   vec2 uv=k==22.?(O.xy-vec2(-.011,1.312))/vec2(.556,.396)+.5:(O.xy-vec2(-.007,1.405))/vec2(.088,.058)+.5;
   c=pow(texture2D(monitor,uv).rgb,vec3(2.1))*.77;
 }
 if(k==9.||k==10.)c*=1.-.66*smoothstep(.65,1.,-r.y);
 if(k==1.||k==2.){float falloff=length(P.xz)/9.;c*=vec3(1.,.976,.95)*max(.58,1.08-.52*sq(falloff));}
 if(k==3.&&P.z>7.2)c+=amber*bay*.18*pool(6.*(ap-vec3(2.9,2.31,7.535)));
 // The colour of the silk: on itself, and elsewhere by its share of the light there
 float share=k==7.?1.:poolTop/(poolTop+.65*wings+.05*fill+.001);
 if(k<17.||k>23.)c*=mix(vec3(1.),sunTint,share);
 if(k!=7.&&k<17.||k>23.)c=studioLamps(c,vec3(k==0.?.47:k==1.?.205:k==2.?.03:.08),n);
 gl_FragColor=vec4(c,1.);
}`
export async function surfaces(u,files){
 const m=await new T.TextureLoader().loadAsync(files+'cement.webp');m.wrapS=m.wrapT=T.MirroredRepeatWrapping
 u.cement={value:m}
 const t=new T.DataTexture(new Uint8Array(await (await fetch(files+'bounce.bin')).arrayBuffer()),24,198)
 t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;u.indirect={value:t}
 const cache={}
 return key=>cache[key]??=new T.ShaderMaterial({vertexShader:vert,fragmentShader:frag,side:T.DoubleSide,uniforms:{...u,k:{value:keys.indexOf(key)}}})
}
