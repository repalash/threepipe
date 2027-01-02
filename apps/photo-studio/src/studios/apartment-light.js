// The materials of the Luxury Apartment: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {lampGLSL} from './lamps.js'
const keys='floor ceiling rug city sash linen walnut brass art art2 ivory rust glass amber onyx opal pleat dome paper spine leaf shade stripe earth thread water'.split(' ')
const vertexShader=`varying vec3 P,N,O; varying vec2 U;attribute vec3 own;
void main(){
 vec4 p=modelMatrix*vec4(position,1.);P=p.xyz;O=own;U=uv;
 N=transpose(inverse(mat3(modelMatrix)))*normal;
 gl_Position=projectionMatrix*viewMatrix*p;
}`
const fragmentShader=`${lampGLSL}
varying vec3 O;varying vec2 U;
uniform float probePass;uniform sampler2D mirror;uniform mat4 reflectPV;uniform float macro,reflected;
uniform sampler2D wood,city,rough;
uniform float key,fill,k;
vec4 film(vec3 d){return vec4(unfilm(d,.72,.46),1.);}
float sq(float x){return x*x;}
float grit(vec2 p){return texture2D(rough,p).r-.5;}
vec3 skyline(vec3 d,float blur){
 float a=atan(d.x,-d.z);
 vec2 uv=vec2(.126+.853*a,.463+2.185*d.y);
 float y=clamp(uv.y,.012,.994);
 vec3 sky=textureLod(city,vec2(uv.x,y),blur).rgb;
 sky=mix(sky,textureLod(city,vec2(.62-uv.x*.94,y),blur).rgb,1.-smoothstep(-.175,.024,uv.x));
 sky=mix(sky,textureLod(city,vec2(.645+.185*sin(uv.x*5.),y),blur).rgb,smoothstep(1.27,1.53,uv.x));
 return mix(sky,vec3(.13,.15,.201),.144)*vec3(1.04,.97,.89);
}
uniform float readLamp,shelf;
uniform sampler2D indirect,contact;
uniform vec3 arc,desk,chair;
const vec3 warm=vec3(1.,.455,.175),cool=vec3(.38,.5,1.);
float lamp(vec3 d,vec3 n,float size){
 return (.072+.93*max(0.,dot(n,normalize(d))))/(size+dot(d,d));
}
float point(vec3 d,float radius){
 return exp(-dot(d,d)/(radius*radius));
}
vec3 ambient(vec3 p){
 vec3 s=clamp((p+vec3(4.3,0.,3.8))*vec3(32./8.6,14./3.2,28./7.6),vec3(.5),vec3(31.5,13.5,27.5));
 vec2 uv=vec2(s.x,s.z+28.*floor(s.y-.5))/vec2(32.,392.);
 vec4 q=mix(texture2D(indirect,uv),texture2D(indirect,uv+vec2(0.,1./14.)),fract(s.y-.5))*.2713;
 return (dot(q.xyz,vec3(key,readLamp,shelf))*warm+q.w*cool*fill)*.53;
}
float shelves(vec3 p,vec3 n){
 float t=0.;
 for(int i=0;i<2;i++){
  vec3 b=i==0?vec3(abs(p.z),p.y,p.x+4.3):vec3(abs(p.x),p.y,3.8-p.z);
  vec3 Nl=i==0?vec3(n.z*sign(p.z),n.y,n.x):vec3(n.x*sign(p.x),n.y,-n.z);
  vec3 ray=vec3(1.144,1.012,.262)-b;
  t+=.78*lamp(ray,Nl,.038)*(.33+.67*smoothstep(-.05,.17,ray.y))*exp(-dot(ray,ray)*2.3);
  t+=2.36*exp(-12.*dot(ray.xy,ray.xy)-9.*sq(b.z));
  float h=clamp(ceil((b.y-1.183)/.462),0.,3.)*.462+1.187;
  vec3 strip=vec3(clamp(b.x,1.87,2.98),h,.255)-b;
  t+=.106*lamp(strip,Nl,.026)*exp(-2.2*dot(strip,strip))*smoothstep(-.02,.06,strip.y);
 }
 return t;
}
float speck(vec3 p){return fract(52.982*fract(dot(floor(p.xy*2100.+p.z*vec2(81.,2100.)),vec2(.06711056,.00583715))))-.5;}
vec3 picture(){
 vec2 uv=U+vec2(grit(U*1.3)+grit(U*vec2(24.,1.4)),grit(U*3.7))*.43;
 if(k==9.)uv=vec2(1.-uv.y,uv.x);
 vec3 c=vec3(.44,.356,.24);
 if(abs(uv.x-.34)<.18&&abs(uv.y-.61)<.23)c=vec3(.34,.059,.012);
 if(abs(uv.x-.65)<.19&&abs(uv.y-.296)<.126)c=vec3(.033,.021,.016);
 if(abs(uv.x-.186)<.009||abs(uv.y-.46)<.004)c*=.23;
 if(abs(uv.x-.701)<.1&&uv.y>.72)c*=.31;
 float m=grit(U*vec2(32.,1.5))*9.+grit(U*3.)*7.;
 if(abs(uv.x-.42)<.029&&uv.y>.31)c*=.093;
 if(uv.y<.57&&uv.y>.51)c=mix(c,vec3(.068,.026,.013),.41);
 return c*max(.08,.81+m);
}
void main(){
 if(probePass>.5&&k==12.){gl_FragColor=film(vec3(.046,.029,.026));return;}
 if(reflected>.5&&(P.y<.3721||k==12.))discard;
 vec3 n=normalize(N),v=normalize(cameraPosition-P);if(dot(v,n)<0.)n=-n;
 vec3 r=reflect(-v,n);float f=pow(max(0.,1.-dot(v,n)),4.);
 if(k==3.){vec3 sky=skyline(-v,macro*1.74)*sqrt(fill);
  sky+=vec3(1.,.69,.36)*(.31*key*point(r-normalize(arc-P),.022)+.21*readLamp*point(r-normalize(desk-P),.038));
  gl_FragColor=film(sky);return;}
 vec2 grain=k==0.?P.xz:vec2(P.x+P.z,P.y);
 vec3 tint=texture2D(wood,grain.yx*vec2(.61,1.4)).rgb;
 float w=pow(.196+tint.r,2.2);
 vec3 a=vec3(.089,.036,.013)*w;
 if(k==1.)a=vec3(.69,.56,.449);
 if(k==2.)a=vec3(.961,.777,.656)*(1.+grit(P.xz*.65)*6.6+grit(P.xz*3.4)*4.5+.71*speck(P));
 if(k==4.||k==14.)a=vec3(.014,.011,.009);
 if(k==5.)a=vec3(.42,.253,.158)*(.76+.24*sin(46.*O.x));
 if(k==7.)a=vec3(.7,.345,.092);
 if(k==8.||k==9.)a=picture();
 if(k==10.)a=vec3(.979,.875,.765);
 if(k==11.)a=vec3(.387,.057,.012);
 if(k==12.)a=vec3(.028,.017,.009);
 if(k==13.)a=vec3(.94,.315,.028);
 if(k==18.)a=vec3(.88,.736,.57);if(k==19.)a=vec3(.15,.066,.036);if(k==20.)a=vec3(.09,.174,.032);if(k==23.)a=vec3(.454,.261,.123);if(k==24.)a=vec3(.65,.236,.052);
 if(k==11.)a=vec3(.196,.028,.003);
 if(k==0.||k==6.)a*=vec3(1.,1.18,1.44);
 vec3 da=arc-P,db=desk-P;
 float L=key*2.56*lamp(da,n,.12)/(1.+.189*dot(da,da))+readLamp*1.84*lamp(db,n,.107)/(1.+.34*dot(db,db))+shelf*shelves(P,n);
 vec3 cityDir=normalize(vec3(.24,.35,-1.));
 vec3 sun=cool*.064*fill*(.2+.6*max(.0,dot(n,cityDir))+.4*max(.0,n.x));
 vec3 total=(L+(sunTint-1.)*key*2.56*lamp(da,n,.12)/(1.+.189*dot(da,da)))*warm+ambient(P+n*.087)*.29+sun*.28;
 float ao=1.;
 if(k==0.||k==2.){
  vec2 uv=P.xz/vec2(8.6,7.6)+.5;
  ao*=exp(-3.9*textureLod(contact,uv,1.6).r-2.27*textureLod(contact,uv,4.1).g-1.83*textureLod(contact,uv,5.6).b);
  vec2 foot=max(abs(P.xz+vec2(1.595,.12))-vec2(.438,1.48),0.);
  float base=length(P.xz),sofa=length(foot),seat=length(P.xz-chair.xz);
  ao*=mix(1.,.024+.976*smoothstep(.386,.59,base),plinth);
  ao*=.035+.965*smoothstep(.032,.264,sofa);
  ao*=.031+.969*smoothstep(.344,.588,seat);
  ao*=1.-.54*exp(-sq(length(P.xz+.248*arc.xz)/.851));
  if(k==0.)ao*=.36+.64*smoothstep(0.,.081,length(max(abs(P.xz)-vec2(2.6,2.175),0.)));
  ao*=1.-plinth*.66*point(vec3(P.x*.8,0.,P.z),.81);
  ao*=1.-.46*point(vec3(P.x+1.61,0.,P.z*.44),.696);
  ao*=1.-.42*point(vec3(P.x-chair.x,0.,P.z-chair.z),.67);
 }
 if(k==10.||k==11.||k==24.){
  ao*=.23+.77*smoothstep(.01,.38,P.y);
  if(k==11.)a+=pow(f,.34)*vec3(.503,.118,.028);
  if(k==10.)a*=1.-.09*exp(-sq((P.y-.44)/.037));
  if(k==10.)ao*=.73+.27*smoothstep(-1.98,-1.34,P.x);
  if(k==10.){
    float gap=abs(fract((P.z+.12)/.918)-.5);
    ao*=1.-.52*exp(-gap*26.);
    ao*=.67+.33*smoothstep(.0,.21,abs(P.y-.444)+abs(P.x+1.746));
  }
  vec2 cloth=vec2(P.x+P.z*.78,P.y-.54*P.x+.76*P.z)*209.;
  cloth+=.24*vec2(speck(P),speck(P.yzx));
  float stitch=exp(-sq((length(fract(cloth)-.5)-.335)*10.));
  a*=.734+.554*stitch;
  a*=.99+speck(P)*.918+grit(vec2(P.x+P.z,P.y+P.z)*9.)*.81;
  a+=sqrt(f)*(k==10.?vec3(.22):vec3(.62,.19,.052));
 }
 if(k==5.)ao*=.29+.7*abs(sin(O.x*23.+.23*sin(1.86*O.y)));
 if(k==6.)ao*=.75+.25*abs(n.y);
 if(k==8.||k==9.)total+=shelf*warm*1.53*exp(-3.*sq(1.-U.y)-3.*sq(U.x-.5));
 if(k==7.)ao*=.34+.66*abs(dot(n,v));
 vec3 c=total*a*ao;
 if(k==11.)c+=warm*ao*(key+readLamp)*.181*pow(1.-abs(dot(v,n)),2.4)*(.33+.67*max(n.y,0.));
 if(k==18.)c*=.63+.37*abs(sin(P.y*4800.));
 if(k==24.)c=warm*L*.345;
 if(k==7.||k==14.||k==12.||k==13.){
   float h=key*point(r-normalize(da),.158)+readLamp*point(r-normalize(db),.134);
   c+=a*warm*h*6.+(.009+f*.144)*skyline(r,2.)*fill;
 }
 // Polished materials share the city and the two practicals.
 vec3 spec=skyline(r,2.43)*fill;
 float stripe=pow(max(0.,cos(atan(r.z,r.x)*17.)),18.);
 float orb=key*point(r-normalize(da),.096)+readLamp*point(r-normalize(db),.121);
 if(k==7.||k==14.||k==17.){
  vec3 metal=k==14.?vec3(.039,.037,.034):vec3(.96,.462,.129);
  c=c*.25+metal*(spec*spec*.48+warm*(orb*10.+stripe*.34*shelf+.052*L));
  if(k==14.)c*=.093;
  if(k==7.&&P.y<.35&&length(P.xz)<.49){
    float flutes=.52+.48*cos(114.*atan(P.x,P.z));
    float glint=pow(max(0.,dot(normalize(P.xz),normalize(v.xz+normalize(da.xz)*.53))),12.);
    c=metal*warm*(.037+glint*.43*key+orb*2.7+.13*shelf)*(.14+.86*flutes)*smoothstep(.01,.16,P.y);
  }
 }
 if(k==12.){
  vec4 clip=reflectPV*vec4(P,1.);
  vec2 uv=clip.xy/clip.w*.5+.5;
  vec3 col=textureLod(mirror,uv,.42).rgb;
  float edge=smoothstep(.668,.675,length(P.xz));
  #ifdef AS_MADE
  float shadow=1.-.84*point(P-vec3(-.181,.372,.101),.066);
  #else
  float shadow=pow(belowProduct(),.5);
  #endif
  gl_FragColor=film(shadow*(col*mix(.363,.815,f)*vec3(1.,.839,.508)+.049*warm*pow(dot(col,vec3(.29,.61,.1)),.74)+.012+edge*warm*.27));
  gl_FragColor.rgb+=lampLight(vec3(.03),n);
  return;
 }
 if(k==15.)c=vec3(8.,2.79,.86)*(P.y>1.55?key:shelf)*(.53+.78*dot(n,v));
 if(k==16.)c=vec3(4.66,1.65,.468)*readLamp*(.84+.19*sin(377.*U.x));
 if(k==17.)c=vec3(4.42,1.17,.17)*shelf*(.013+.86*exp(-12.*abs(n.y-.13))+.034*f+.47*pow(max(0.,cos(35.*atan(n.x,n.z))),18.));
 if(k==22.)c=vec3(3.,1.24,.38)*shelf;
 if(k!=13.&&k!=12.&&probePass<.5){
   c+=warm*(key*.024*point(normalize(arc-cameraPosition)+v,.097)+readLamp*.019*point(normalize(desk-cameraPosition)+v,.093));
 }
 if(k<15.||k>17.)c=studioLamps(c,a,n);
 gl_FragColor=vec4(max(c,vec3(.00001)),1.);
}`
export async function surfaces(u,files){
 for(const [k,s] of Object.entries({wood:'oak.webp',city:'city.webp',rough:'cement.webp'})){
 const t=await new T.TextureLoader().loadAsync(files+s);t.wrapS=t.wrapT=T.MirroredRepeatWrapping;u[k]={value:t}
 }
 const e=new T.DataTexture(new Uint8Array(await(await fetch(files+'room.bin')).arrayBuffer()),32,392)
 e.minFilter=e.magFilter=T.LinearFilter;e.needsUpdate=true;u.indirect={value:e}
 const cache={}
 return key=>cache[key]??=new T.ShaderMaterial({vertexShader,fragmentShader,side:T.DoubleSide,uniforms:{...u,k:{value:keys.indexOf(key)}}})
}
