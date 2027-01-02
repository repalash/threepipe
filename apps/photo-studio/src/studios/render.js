// The renderer of the walk-in studios, from the set kit of Light Studio (README.md, Walk-in studios). Units are metres.
import * as T from 'threepipe'
import {build} from './room.js'
import {transport} from './transport.js'
import {gltfLoader} from '../loaders.js'
const palette={tube:0xfff8ed,clay:0xb66039,stock:0x96583b,trimstone:0xe3d5bb,slate:0x565452,streetglass:0x2c3946,fig:0x758133,vein:0x819244,pottery:0xbbac93,piping:0x69321c,twill:0xddccb6,bulb:0xffe7bb,wool:0xd1bb9d,tick:0xf3eedf,body:0x26252a,coat:0x111217,trim:0xadaaa5,optic:0x192329,red:0xaf2109,olive:0x544e3b,distant:0xffffff,canopy:0xffffff,slab:0x726b64,brick:0xf8f4ef,plaster:0xe7dfd4,beam:0xe1d9cc,boards:0xeee7db,chalk:0xe8dfd2,iron:0x29282a,zinc:0x736d67,glass:0xffffff,bronze:0xa07951,linen:0xfff1db,ivory:0xd6cbbb,copper:0xaf633e,door:0x918b80,reed:0x80705f,leaf:0x96a140,gold:0xd6a936,bark:0x624a37,metal:0x838080,rubber:0x201f1e,amber:0xb45a12,lens:0x142129,stone:0xe1c09a,paper:0xf2eadc,silk:0xf8efdf,oak:0xac7349,jute:0x967452,leather:0x824725,plant:0x40512a,lcd:0xeeeeee,orange:0xff6506}
const V=(...p)=>new T.Vector3(...p)
const vert=`varying vec3 P,N; varying vec2 U;
void main(){N=mat3(modelMatrix)*normal;P=(modelMatrix*vec4(position,1.)).xyz;U=uv;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`
const frag=`
varying vec3 P,N;varying vec2 U;
uniform mat4 sunPV,mirrorPV,subjectPV;
uniform sampler2D indirect,veilDepth,subjectDepth;
uniform float linenAmount,bounceStrength,overhead,moved;
uniform vec3 silkPos,cartPos,tripodPos,flagPos;
vec4 sampleLight(vec3 w){
 vec3 f=clamp(w/vec3(.375,4.8/13.,.375)-.5,vec3(0.),vec3(23.,12.,31.));
 float slab=floor(f.z);
 vec2 a=(f.xy+.5+vec2(0.,slab*13.))/vec2(24.,416.);
 return mix(texture2D(indirect,a),texture2D(indirect,a+vec2(0.,1./32.)),fract(f.z));
}
uniform sampler2D depthTex,cement,brick,mirror,skyline,canopy,displayTex,bounce,oak,hud,silkDepth,hide;
uniform vec3 col,L,sunTint;
uniform vec2 seed;
uniform sampler2D under;uniform vec4 underAt;
uniform int lamps;uniform vec3 lampAt[7],lampTo[7],lampTint[7];
uniform mat4 lampPV[7];uniform vec2 lampSize[7];uniform sampler2D lampDepth;
uniform float daylight,exposure,staging,lamp,diffuser;
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
float hash(vec2 p){vec3 p3=fract(p.xyx*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float shadow(vec3 p,vec3 n){
 vec3 q=(sunPV*vec4(p+.0034*n,1.)).xyz*.5+.5;
 float vis=0.;float t=hash(floor(gl_FragCoord.xy)+seed) * 6.283;
 mat2 rot=mat2(-.737,.676,-.676,-.737);
 vec2 v=vec2(cos(t),sin(t));
 for(int i=0;i<16;i++){
  float a=sqrt((float(i)+.5)/16.);
  float d=texture2D(depthTex,q.xy+v*a*(.00035+.00016*max(p.x,0.))).r;
  vis+=smoothstep(-.00016,.00016,d-q.z+.000115+.00025*a);
  v=rot*v;
 }
 return vis*.0625;
}
// The shadow of lamp j: softer with the size of the lamp, and with the distance from what throws it. One tile of 4 by 2 for each lamp
const float LAMP_TAN=1.19,LAMP_NEAR=.01,LAMP_FAR=16.;
float lampGap(int j,vec2 q){
 vec2 tile=vec2(float(j%4),float(j/4));
 float d=textureLod(lampDepth,(tile+clamp(q,vec2(.001),vec2(.999)))*vec2(.25,.5),0.).r;
 return LAMP_NEAR*LAMP_FAR/(LAMP_FAR-d*(LAMP_FAR-LAMP_NEAR));
}
float lampShadow(int j,vec3 p,vec3 n){
 vec4 h=lampPV[j]*vec4(p+n*.0015,1.);
 if(h.w<LAMP_NEAR)return 1.;
 vec2 q=h.xy/h.w*.5+.5;
 if(any(greaterThan(abs(q-.5),vec2(.5))))return 1.;
 // Even points over the lamp, which is a rectangle (the R2 sequence), moved by another amount in each pixel
 float far=h.w,bias=.0015+.004*far,near=0.,hits=0.;
 vec2 wide=.5*lampSize[j]/(LAMP_TAN*far),at=vec2(hash(floor(gl_FragCoord.xy)+seed+float(j)*7.),hash(floor(gl_FragCoord.yx)+seed.yx+float(j)*11.+31.));
 // Counts what stands between this point and the lamp, and not what is only near that line in the picture of the lamp
 vec2 search=clamp(2.*wide,vec2(.003),vec2(.2));
 for(int i=0;i<16;i++){
  at=fract(at+vec2(.7548777,.5698403));
  vec2 o=(at-.5)*search;float z=lampGap(j,q+o);
  if(z<far-bias&&all(lessThanEqual(abs(o),max(.5*wide*(far-z)/z,vec2(.0006))))){near+=z;hits+=1.;}
 }
 near=hits<.5?far:near/hits;
 vec2 soft=clamp(wide*(far-near)/near,vec2(.0012),vec2(.24));
 float closed=0.;
 for(int i=0;i<24;i++){
  at=fract(at+vec2(.7548777,.5698403));
  closed+=step(lampGap(j,q+(at-.5)*soft),far-bias);
 }
 return mix(1.-min(1.,closed/24.),1.,smoothstep(.44,.5,max(abs(q.x-.5),abs(q.y-.5))));
}
float edge(float d){return .42+.58*smoothstep(-.1,1.25,d);}
vec3 environment(vec3 r){
 vec3 c=vec3(.094,.066,.05)+.54*sat(.45+r.y);
 float f=-1./min(-.001,r.x);
 vec2 yz=P.yz+P.x*f*r.yz;
 float open=min(1.65-abs(yz.x-2.47),1.4-abs(mod(yz.y,4.)-2.));
 float mull=min(abs(fract((yz.x-.88)/.53+.5)-.5),abs(fract((yz.y-.66)/.536+.5)-.5));
 c+=vec3(3.1,2.94,2.73)*smoothstep(-.17,.1,open)*smoothstep(.0,.09,mull)*step(-.15,-r.x);
 c+=vec3(.96,.89,.77)*smoothstep(.2,.65,r.z)*smoothstep(.08,.14,abs(r.x))*(1.-smoothstep(.25,.38,abs(r.x)));
 return c;
}
vec3 bump(vec3 n,float height){
 vec3 dx=dFdx(P),dy=dFdy(P);
 vec3 a=cross(dy,n),b=cross(n,dx);float det=dot(dx,a);
 return normalize(n-(a*dFdx(height)+b*dFdy(height))*sign(det)/max(.000000001,abs(det)));
}
void main(){
 vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.);
 vec3 V=normalize(cameraPosition-P),C=col;
 vec3 tex=texture2D(cement,U).rgb;float grain=tex.g*1.85;
 float variation=(texture2D(cement,U*.527+.34).g-.48);
 float bright=0.;
 vec3 R=reflect(-V,n);
 #if defined(CANOPY)||defined(DISTANT)
 vec4 branch=texture2D(canopy,U);
 if(branch.a<.44)discard;
 gl_FragColor=vec4(pow(branch.rgb,vec3(2.2))*vec3(2.28,1.51,.55)+.054,1.);return;
 #endif
 #if defined(STOCK)||defined(SLATE)||defined(TRIMSTONE)||defined(STREETGLASS)
 vec3 b=texture2D(brick,U*1.58).rgb;
 C*=pow(b,vec3(4.5))*(.83+1.27*variation);
 #ifdef STOCK
 vec2 course=P.zy*vec2(4.66,13.333);
 course.x+=.5*mod(floor(course.y),2.);
 C*=.67+.56*hash(floor(course));
 C=mix(C,vec3(.59,.42,.29),.38*(1.-smoothstep(.01,.114,min(fract(course.x)*3.,fract(course.y)))));
 C*=.61+.39*smoothstep(.02,.4,abs(mod(P.z+13.5+.82,1.64)-.82));
 #endif
 #ifdef SLATE
 vec2 tile=vec2(P.z*3.86,P.y*7.4);
 tile.x+=.5*mod(floor(tile.y),2.);
 C*=.55+.62*hash(floor(tile));
 C*=.43+.57*smoothstep(.04,.16,fract(tile.y))*smoothstep(.0,.07,fract(tile.x));
 #endif
 vec3 street=C*(.7+.84*max(0.,dot(n,normalize(vec3(-1.,.55,.9))))+.35*variation);
 #ifdef STREETGLASS
 street+=vec3(.041,.066,.081)*(.8+.4*sin(14.*P.z));
 #endif
 gl_FragColor=vec4(street+.022,1.);return;
 #elif defined(BRICK)
 vec2 coord=U+vec2(variation*.018,.003*(grain-.9));
 vec3 b=texture2D(brick,coord).rgb;
 float chalk=texture2D(cement,U*.38+.82).g;
 float chip=smoothstep(.08,.34,b.r-b.g);
 float wash=smoothstep(.3,.63,chalk+variation*.6);
 C*=mix(pow(b,vec3(2.63)),vec3(.93,.884,.836),.39*wash);
 C*=mix(vec3(.97,.945,.907),vec3(.71,.48,.36),chip)*(1.+variation*.77+.54*(grain-.87));
 C*=.69+.31*smoothstep(0.,.38,P.y+variation*.7);
 n=bump(n,.011*b.g+.0011*grain);
 #elif defined(LEATHER)
 vec3 tri=pow(abs(n),vec3(5.)); tri/=dot(tri,vec3(1.));
 vec3 skin=texture2D(hide,P.zy*1.44).rgb*tri.x+texture2D(hide,P.xz*1.44).rgb*tri.y+texture2D(hide,P.xy*1.44).rgb*tri.z;
 C=pow(skin,vec3(1.88))*vec3(1.12,1.23,1.17)*(1.+.48*variation);
 n=bump(n,skin.g*.0054+.00066*grain);
 R=reflect(-V,n);
 #elif defined(POTTERY)
 float spot=texture2D(cement,U*12.).r;
 C*=.68+.54*grain-.46*smoothstep(.615,.72,spot);
 n=bump(n,spot*.0009);
 #elif defined(BOARDS) || defined(BEAM)
 C*=1.18+variation*.78+.27*(texture2D(cement,U*vec2(7.,.47)).g-.48);
 #ifdef BOARDS
 float plank=abs(fract(P.x*6.25)-.5);
 float aa=max(.01,fwidth(P.x)*4.);
 C*=(.97+.045*sin(floor(P.x*6.25)*57.))*(1.-.49*(1.-smoothstep(.004,.016+aa,plank))*min(1.,.054/aa));
 #endif
 #elif defined(OAK) || defined(BARK)
 vec2 wood=vec2(abs(n.y)>.58?P.z:U.x*3.,abs(n.y)>.58?P.x:P.y);
 if(abs(n.x)>.7&&P.y<.81&&P.y>.14&&P.x>8.3)wood=wood.yx;
 vec3 rings=texture2D(oak,wood*vec2(.55,.89)).rgb;
 C*=pow(max(vec3(.2),rings*vec3(1.37,2.26,3.72)),vec3(1.82))*(.58+.63*variation+grain*.125);
 C*=.79+.4*texture2D(cement,U*5.67).g;
 n=bump(n,.0019*rings.r);
 #elif defined(BODY)||defined(COAT)||defined(RUBBER)
 float fleck=texture2D(cement,U*123.).r;
 C*=.38+1.32*fleck;
 #elif defined(JUTE)
 vec2 r=abs(P.xz-vec2(1.93,9.86));
 float edgeR=min(1.15-r.x,1.45-r.y);
 vec2 weave=sin(P.xz*vec2(935.,573.))*max(vec2(0.),1.-fwidth(P.xz)*110.);
 C*=.73+.22*weave.x+.17*weave.y+.7*variation+.49*(grain-.93);
 C*=.65+.35*smoothstep(.001,.006,abs(fract(edgeR*21.)-.3)*.05+step(.156,edgeR));
 C*=.27+.73*smoothstep(-.02,.245,length(max(abs(P.xz-vec2(2.33,9.94))-vec2(.275,.58),0.))+.06);
 float seatShadow=length(max(abs(P.xz-vec2(.962,9.9))-vec2(.418,1.08),0.));
 C*=.092+.908*smoothstep(0.,.316,seatShadow);
 for(int i=0;i<2;i++)C*=1.-.66*exp(-length(max(abs(P.xz-vec2(2.33,9.358+1.164*float(i)))-vec2(.285,.045),0.))*32.);
 #elif defined(WOOL)||defined(TWILL)
 C*=.73+.19*grain+.94*variation+.135*sin(P.y*487.)*sin(P.z*599.);
 n=bump(n,.0014*texture2D(cement,U*14.).g);
 C*=.84+.16*smoothstep(.55,.94,P.y);
 #elif defined(OLIVE)||defined(LEATHER)||defined(JUTE)
 C*=.63+.78*texture2D(cement,U*15.).r+.77*variation;
 #elif defined(STONE) || defined(CHALK)
 C*=.84+1.21*variation+1.85*(texture2D(cement,U*vec2(5.,24.)+grain*.026).g-.44);
 #elif defined(SLAB)
 vec2 joint=abs(fract(P.xz/3.+.5)-.5)*3.;
 vec2 aa=min(vec2(.035),fwidth(P.xz));
 vec2 line=1.-smoothstep(vec2(.001),.0035+aa,joint);
 C*=max(.35,.94+1.71*(grain-.88)+variation*1.44+.32*(texture2D(cement,U*3.7).g-.48))* (1.-.43*max(line.x,line.y));
 #elif defined(REED)
 float ridge=sin(P.x*393.);
 C*=.28+.12*ridge+.22*pow(sat(ridge),8.)+1.9*exp(-sq((P.y-.12*P.x-.77+.08*ridge)*2.5))+1.08*exp(-sq((P.y-.12*P.x-1.88)*5.));
 #else
 C*=.94+.31*(grain-.85);
 #endif
 float dist=abs(mod(P.z,4.)-2.);
 float win=exp(-sq(dist*.64)-sq((P.y-2.47)*.46));
 float viewLight=.4+.57*max(0.,dot(n,normalize(vec3(-P.x,2.45-P.y,0.))));
 float diffuse=(.179+.113*max(n.y,0.)+.14*viewLight+.61*win/(1.+P.x))*(1.22-.051*P.x);
 vec3 ambient=vec3(1.,.856,.736)*diffuse+viewLight*vec3(.65,.584,.506)/(1.+.34*P.x);
 vec3 d=abs(P-vec3(4.5,2.4,6.));
 vec3 corner=vec3(4.5,2.4,6.)-d+abs(n)*3.;
 float ao=edge(corner.x)*edge(corner.y)*edge(corner.z);
 float lit=shadow(P,n);
 #ifndef LINEN
 if(linenAmount>.001){
   vec3 qv=(sunPV*vec4(P,1.)).xyz*.5+.5;
   vec2 pen=vec2(.0018+.00051*max(P.x,0.),0.);
   float absorb=0.;
   for(int j=0;j<6;j++){
    float a=float(j)*2.4;
    absorb+=step(texture2D(veilDepth,qv.xy+vec2(cos(a),sin(a))*pen.x*sqrt(float(j))).r+.00012,qv.z);
   }
   lit*=1.-linenAmount*absorb/6.;
 }
 #endif
 #if defined(STONE)||defined(PAPER)||defined(SLAB)||defined(AMBER)||defined(METAL)
 vec3 qb=(subjectPV*vec4(P+.00064*n,1.)).xyz*.5+.5;
 if(staging>.5&&all(lessThan(abs(qb-.5),vec3(.5)))){
   float weight=0.;
   for(int j=0;j<8;j++){
    float a=float(j)*2.4;
    weight+=step(texture2D(subjectDepth,qb.xy+vec2(cos(a),sin(a))*.0029*sqrt(float(j))).r+.00021,qb.z);
   }
   lit*=1.-weight*.125;
 }
 #endif
 if(P.x>7.9)lit*=.425;
 #ifdef SLAB
 n=bump(n,.0011*grain);
 #endif
 #ifndef SILK
 vec3 sunpos=(sunPV*vec4(P,1.)).xyz*.5+.5;
 float occlusion=0.;
 if(diffuser*staging>.5){
  for(int i=0;i<8;i++){
    float a=float(i)*2.4;
    vec2 ofs=vec2(cos(a),sin(a))*.003*sqrt(float(i));
    occlusion+=step(texture2D(silkDepth,sunpos.xy+ofs).r+.001,sunpos.z);
  }
  lit*=1.-.11*occlusion;
  vec3 toFrame=silkPos-P;
  ambient+=vec3(.82,.716,.56)*max(0.,dot(n,normalize(toFrame)))/(1.+dot(toFrame,toFrame)*.48);
 }
 #endif
 #ifdef PAPER
 ao*=.91;
 #endif
 #ifdef PAPER
 vec2 a=abs(P.xz);
 float occ=0.;
 if(staging>.5){
   occ+=2.1*exp(-9.*length(max(abs(P.xz-vec2(4.5,2.7))-.23,0.)));
   occ+=.65*exp(-3.5*length(max(abs(P.xz-cartPos.xz)-vec2(.46,.33),0.)));
   occ+=1.15*exp(-4.8*length(max(abs(P.xz-vec2(8.63,5.35))-vec2(.36,3.15),0.)));
   occ+=1.06*exp(-5.*length(max(abs(P.xz-vec2(.96,9.9))-vec2(.48,1.15),0.)));
   occ+=.50*exp(-2.6*length(max(abs(P.xz-flagPos.xz)-vec2(.52,.33),0.)));
   occ+=.36*exp(-1.9*length(P.xz-tripodPos.xz));
 }
 ao*=exp(-occ);
 #endif
 #if defined(SLAB)||defined(BOARDS)||defined(BRICK)||defined(PLASTER)
 vec2 atlas;
 #ifdef SLAB
 atlas=vec2(P.z,P.x);
 #elif defined(BOARDS)
 atlas=vec2(P.z,9.+P.x);
 #elif defined(BRICK)
 if(abs(n.x)>.65)atlas=vec2(P.z,(P.x<4.5?18.1:23.1)+P.y);
 else atlas=vec2(P.x,33.1+P.y);
 #else
 atlas=vec2(P.x,28.1+P.y);
 #endif
 vec3 flux=texture2D(bounce,(atlas+vec2(0.,staging*(1.-moved)*39.))/vec2(12.,78.)).rgb;
 ao=pow(max(.025,1.-flux.b),2.35);
 ambient=vec3(.136,.108,.085)+vec3(1.,.955,.9)*sq(flux.r)*2.19+vec3(1.,.75,.50)*sq(flux.g)*2.28;
 #endif
 #ifdef PAPER
 lit*=.22;
 ao*=1.07+.68*exp(-.69*sq(P.x-4.5)-.44*sq(P.y-.88));
 #endif
 #ifdef STONE
 lit*=.57;
 #endif
 #ifdef RUBBER
 C*=.7+.62*sat(n.x+.5);
 #endif
 #if defined(STONE)||defined(PAPER)||defined(SLAB)
 // Where the product stands: dark below it
 if(underAt.w>0.&&abs(N.y)>.5&&abs(P.y-underAt.y)<.02){
  vec2 f=(P.xz-underAt.xz)/underAt.w+.5;
  if(all(lessThan(abs(f-.5),vec2(.5)))){float shade=exp(-dot(textureLod(under,f,2.6).rgb,vec3(.95,.5,.2)));ao*=shade;lit*=mix(1.,shade,.5);}
 }
 #endif
 float ndl=max(dot(n,L),0.);
 float fres=pow(1.-sat(dot(n,V)),4.);
 float spec=pow(max(dot(R,L),0.),68.);
 vec3 sun=sunTint*daylight*mix(.56,1.,smoothstep(.16,.28,L.y));
 vec4 bounceLight=sampleLight(P+n*.254);
 float gain=clamp(bounceLight.a+1.78*dot(n,bounceLight.xyz),0.,.152);
 vec3 secondary=vec3(1.,.875,.75)*sun*(gain*3.85*bounceStrength);
 vec3 color=C*((ambient*.79+secondary)*ao+sun*lit*ndl*3.45);
 #if defined(BRICK) || defined(BEAM) || defined(PLASTER)
 color+=C*.048*exp(-sq((P.y-1.76)*.65))*vec3(1.,.74,.51);
 #endif
 #ifdef TUBE
 color=vec3(.51,.49,.46)+overhead*vec3(4.5,4.7,5.);
 #else
 vec3 bank=vec3(P.x<4.5?3.:6.,4.39,P.z<5.?3.:7.)-P;
 color+=overhead*C*max(0.,dot(n,normalize(bank)))*vec3(.94,.96,1.)*(.24+3./(1.+dot(bank,bank)));
 #endif
 for(int j=0;j<lamps;j++){
  vec3 w=lampAt[j]-P;float r2=dot(w,w);w/=sqrt(r2);
  color+=C*lampTint[j]*max(0.,dot(n,w))*max(0.,-dot(lampTo[j],w))/(r2+.01)*lampShadow(j,P,n);
 }
 #ifdef BULB
 color=vec3(.65,.56,.41)+lamp*vec3(8.,4.6,1.71);
 #else
 vec3 bulb=vec3(8.51,1.324,6.91)-P;
 float dist2=dot(bulb,bulb);
 vec3 wi=normalize(bulb);
 float cone=smoothstep(.52,.93,wi.y);
 color+=staging*lamp*vec3(1.,.54,.248)*cone*max(0.,dot(n,wi))*(.52*C+.125*pow(max(0.,dot(R,wi)),32.))/(dist2+.02);
 #endif
 #ifdef OAK
 color+=C*vec3(.17,.09,.06)*max(0.,n.y);
 if(P.z>9.&&P.x<3.){
   float pot=max(0.,length(P.xz-vec2(2.352,10.219))-.066);
   float book=length(max(abs(P.xz-vec2(2.304,9.728))-vec2(.139,.176),0.));
   color*=1.-.84*exp(-min(book,pot)*47.);
 }
 #endif
 #ifdef SLAB
 color*=.93+.1*grain;
 #endif
 color+=vec3(.26,.18,.10)*spec*lit;
 #if defined(SLAB)
 vec4 q=mirrorPV*vec4(P,1.);
 vec2 mc=q.xy/q.w*.5+.5;
 vec2 normal=texture2D(cement,U*1.77).rg-.46;
 vec3 reflection=textureLod(mirror,mc+normal*.037,1.19+grain*.88).rgb;
 color+=min(vec3(2.5),reflection)*(.22+.81*fres)*(.22+grain*.71)*ao;
 #elif defined(LINEN) || defined(SILK)
 float seam=.88+.12*smoothstep(.001,.027,abs(P.y-.088));
 color=C*(.91+.58*exp(-sq((P.y-2.27)*.71)))*seam*(.52+.48*smoothstep(0.,.84,P.y))*(.19+.42*abs(n.x)+.65*pow(abs(n.x),4.)+1.24*lit*abs(dot(L,n)))*(.96+.51*variation+.16*(grain-.88))*vec3(1.,.875,.742);
 #ifdef LINEN
 float band=1.-smoothstep(.001,.012,abs(P.y-.118));
 float thread=texture2D(cement,vec2(P.z*7.,P.y*3.)).g;
 float weave=sin(P.y*1540.)*sin(P.z*1370.)*max(0.,1.-length(fwidth(P))*205.);
 float k=clamp(linenAmount/.81,0.,1.);
 float path=1./max(.23,abs(dot(n,V)));
 float opacity=clamp(1.-exp(-(linenAmount*3.4+.065)*path)+.14*band+.14*(thread-.5)+.05*weave,.08,.99);
 color*=vec3(1.,.975,.912)*(.77+.22*k+.3*(thread-.48));
 color+=vec3(1.,.77,.48)*lit*(.23+.36*pow(max(dot(-V,L),0.),3.));
 gl_FragColor=vec4(color,opacity);return;
 #endif
 #elif defined(LEAF) || defined(GOLD)
 color=C*(.75+abs(n.x)*.85+lit*1.16);
 #elif defined(BODY)||defined(COAT)||defined(RUBBER)
 float grit=texture2D(cement,U*118.).g;
 color+=vec3(.83,.77,.71)*environment(R)*(.011+.094*fres)*(.45+grit)+.041*pow(sat(dot(R,L)),16.)*lit;
 #elif defined(OPTIC)
 float rho=length(P.xy-vec2(4.499,1.416))/.036;
 color=vec3(.001,.002,.004)+vec3(.002,.013,.014)*smoothstep(.29,.31,rho)+.034*environment(R)*vec3(.51,.85,1.2)
   +vec3(.08,.14,.2)*exp(-sq((rho-.67)*41.))*.28
   +vec3(.049,.112,.11)*exp(-sq(length((P.xy-vec2(4.492,1.428))*vec2(38.,90.))*1.56));
 #elif defined(TRIM)||defined(METAL) || defined(BRONZE) || defined(COPPER) || defined(ZINC) || defined(IRON) || defined(LENS)
 color=color*.47+C*environment(R)*(.74+.44*R.y)+environment(R)*(.007+fres*.064)+1.45*spec*lit;
 #elif defined(PLANT)||defined(FIG)
 color+=C*(.11+.65*max(0.,n.y))+environment(R)*(.009+fres*.035);
 #elif defined(LEATHER)
 float wear=texture2D(hide,U*4.3).g;
 color+=environment(R)*(.009+fres*.087)*(.61+wear)+vec3(.19,.139,.095)*pow(sat(dot(R,L)),26.)*lit;
 color*=.57+.43*smoothstep(.13,.84,P.y);
 color*=1.-.58*exp(-14.*length(max(abs(P-vec3(1.03,.739,9.36))-vec3(.14,.17,.227),0.)));
 color*=.62+.38*smoothstep(.01,.088,abs(P.y-.334));
 #elif defined(IVORY)
 color+=environment(R)*(.013+.07*fres);
 #elif defined(AMBER)
 float h=(P.y-.856)/.092;
 float edgeG=pow(abs(n.x),.7);
 color=vec3(.196,.044,.002)*(.23+edgeG*.68+.96*h)+vec3(1.,.45,.065)*1.32*exp(-sq((h-.146)*13.))*(.31+edgeG);
 color*=.39+.61*smoothstep(.02,.15,abs(h-.057));
 color+=vec3(.26,.16,.084)*pow(sat(dot(R,normalize(vec3(-1.,.55,1.)))),28.)+environment(R)*(.024+fres*.59)+vec3(.55,.36,.085)*pow(sat(dot(R,L)),12.);
 #elif defined(GLASS)
 gl_FragColor=vec4(.58,.59,.61,.033+fres*.16);return;
 #elif defined(LCD)
 vec4 graphics=texture2D(hud,U);
 color=mix(texture2D(displayTex,U).rgb*1.45,graphics.rgb,graphics.a);
 #elif defined(REED)
 color=C*vec3(.89,.86,.79)*(.5+.55*exp(-.47*abs(P.x-4.5)));
 #endif
 gl_FragColor=vec4(max(color,vec3(.001)),1.);
}`
const post=`varying vec2 v;
uniform sampler2D img,zTex;
uniform mat4 invP;uniform vec2 px,seed;
uniform float exposure,focus,blur,mist,kelvin,stock,filmGrain,aperture;
uniform sampler2D shadowMapSun;
uniform mat4 worldEye,lightPV;
float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
vec3 pos(vec2 p){
 vec4 q=invP*vec4(p*2.-1.,texture2D(zTex,p).r*2.-1.,1.);return q.xyz/q.w;
}
void main(){
 vec3 p=pos(v);vec3 c=texture2D(img,v).rgb;
 #ifdef AS_MADE
 vec3 n=normalize(cross(dFdx(p),dFdy(p)));
 #else
 // The surface beside an edge, and not the one behind it: on each axis the neighbour that is nearer in depth
 vec3 xa=pos(v+vec2(px.x,0.))-p,xb=p-pos(v-vec2(px.x,0.)),ya=pos(v+vec2(0.,px.y))-p,yb=p-pos(v-vec2(0.,px.y));
 vec3 n=cross(abs(xa.z)<abs(xb.z)?xa:xb,abs(ya.z)<abs(yb.z)?ya:yb);n/=max(length(n),1e-12);
 #endif
 float d=-p.z,ao=0.;float theta=hash(gl_FragCoord.xy+seed)*6.28;
 vec2 dir=vec2(cos(theta),sin(theta));mat2 spin=mat2(-.737,.676,-.676,-.737);
 for(int j=0;j<20;j++){
   float a=(float(j)+1.)*.05;
   vec2 p2=v+dir*(.002+.32*a*a)/max(d,.9)*vec2(1.,px.y/px.x);
   vec3 delta=pos(p2)-p;float len=length(delta);
   ao+=max(dot(n,delta)/max(.001,len)-.12,0.)*(1.-smoothstep(.0,.43,len));
   dir=spin*dir;
 }
 c*=exp(-ao*.227);
 if(blur>.0){
  float radius=min(.039,blur*abs(d-focus)/max(d,.025));
  if(radius>px.y*.8){
   float weight=1.;
   for(int j=0;j<28;j++){
    dir=spin*dir;
    float blade=cos(.392699)/cos(mod(atan(dir.y,dir.x)+.392699,.785398)-.392699);
    vec2 tap=v+dir*vec2(px.x/px.y,1.)*radius*sqrt((float(j)+.5)/28.)*mix(1.,blade,clamp(aperture*.12,0.,1.));
    float z=-pos(tap).z;
    float w=smoothstep(.0,.75,abs(z-focus)/max(z,.001)*blur/radius);
    c+=textureLod(img,tap,clamp(log2(radius/px.y)-1.8,0.,3.7)).rgb*w;weight+=w;
   }
   c/=weight;
  }
 }
 if(mist>.0001){
  vec3 ray=mat3(worldEye)*normalize(p);
  float total=min(length(p),12.);
  vec3 origin=worldEye[3].xyz;
  vec3 base=(lightPV*vec4(origin,1.)).xyz*.5+.5;
  vec3 stepLS=mat3(lightPV)*ray*total/16.;
  float shaft=0.,jitter=hash(gl_FragCoord.xy+seed);
  for(int j=0;j<16;j++){
   float t=float(j)+jitter;
   vec3 w=origin+ray*t*total/16.;
   vec3 q=base+t*stepLS;
   if(w.x>0.&&w.y<4.8&&w.z>0.&&w.z<12.)shaft+=step(q.z,texture2D(shadowMapSun,q.xy).r);
  }
  c+=mist*total*vec3(.0078,.0052,.00325)*shaft/16.;
 }
 vec3 bloom=textureLod(img,v,4.2).rgb;
 c+=.09*max(bloom-.68,0.);
 float wb=(kelvin-5350.)/3200.;
 c*=vec3(exp(wb*.36),exp(wb*.028),exp(-wb*.515));
 vec3 warm=vec3(1.0,.56,.27);
 c+=stock*warm*.048*max(0.,dot(bloom,vec3(.24,.63,.13))-.83);
 c*=exposure*(1.-.54*dot(v-.5,v-.5));
 vec3 base=clamp(c*(1.65*c+.16)/(c*(1.56*c+.77)+.242),0.,1.);
 float lum=dot(c,vec3(.2627,.678,.0593));
 c=mix(c,vec3(lum),.17*smoothstep(.95,5.,lum));
 vec3 curve=(c*(2.09*c+.12))/(c*(2.17*c+.89)+.206);
 curve=curve*vec3(1.032,1.,.966)+vec3(.003,.006,.011)*(1.-smoothstep(.05,.32,lum));
 c=clamp(mix(base,curve,stock),0.,1.);
 c=pow(c,vec3(.48))+filmGrain*(hash(v*2305.)-.5)*(.4+1.-abs(c.g-.5)*1.75);
 gl_FragColor=vec4(c,1.);
}`
export async function create(gl,config={},samples=4){
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(55,16/9,.025,100)
 const spec=await (await fetch(config.files+'layout.json')).json()
 const u={},U=(k,v)=>u[k]={value:v}
 const texLoader=new T.TextureLoader()
 const maps=Promise.all((config.indoor?['cement','oak']:['cement','brick','skyline','canopy','oak','bounce','hide']).map(async k=>{
  const m=await texLoader.loadAsync(config.files+k+'.webp')
  if(k==='bounce'){m.flipY=false;m.needsUpdate=true;U(k,m);return}
  m.wrapS=m.wrapT=T.MirroredRepeatWrapping;m.anisotropy=8;U(k,m)
 }))
 const layers=await build(scene,spec,config,gltfLoader(gl))
 if(config.level===3)for(const k of ['Shoot','Camera','Head','Lead','Cart','Flag','Grip','Subject',...Array.from({length:8},(_,j)=>'Stand'+j)])layers[k].visible=false
 await maps
 if(config.indoor){U("canopy",u.cement.value);U("skyline",u.cement.value)}
 const target=(w=1,h=1)=>new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,depthTexture:new T.DepthTexture(w,h)})
 const main=target();main.samples=samples;const mirror=target(),display=target(600,400)
 const depthSize=config.indoor?1536:2048;const depth=new T.WebGLRenderTarget(depthSize,depthSize,{depthTexture:new T.DepthTexture(depthSize,depthSize)})
 const light=new T.OrthographicCamera(-8.7,8.7,8.7,-8.7,.1,45)
 const depthMaterial=new T.MeshBasicMaterial({side:T.DoubleSide})
 const cutout=new T.MeshBasicMaterial({side:T.DoubleSide,map:u.canopy.value,alphaTest:.45});const sky=new T.Mesh(new T.SphereGeometry(65,48,24),new T.ShaderMaterial({uniforms:u,side:T.BackSide,vertexShader:vert,fragmentShader:`
 varying vec3 P;uniform sampler2D skyline;
 void main(){
  vec3 ray=normalize(P-cameraPosition);
  vec3 q=cameraPosition+ray*(-12.-cameraPosition.x)/min(ray.x,-.005);
  vec2 uv=vec2(.5+(6.-q.z)/31.,.51+(q.y-1.6)/13.);
  vec3 s=texture2D(skyline,clamp(uv,vec2(-2.,.005),vec2(3.,.994))).rgb;
  gl_FragColor=vec4(pow(s,vec3(2.15))*2.59+.094,1.);}`}))
 if(!config.indoor)scene.add(sky)
 const silks=new T.WebGLRenderTarget(1024,1024,{depthTexture:new T.DepthTexture(1024,1024)})
 U('silkDepth',silks.depthTexture);U('lamp',1);U('diffuser',1)
 U('sunPV',new T.Matrix4());U('L',V(-1,.3138,.39).normalize());U('mirrorPV',new T.Matrix4());U('depthTex',depth.depthTexture);U('daylight',3.56);U('seed',new T.Vector2());U('underAt',new T.Vector4());U('sunTint',new T.Color(1,.69,.409));U('lamps',0);for(const k of ['lampAt','lampTo','lampTint'])U(k,Array.from({length:7},()=>V()));U('lampPV',Array.from({length:7},()=>new T.Matrix4()));U('lampSize',Array.from({length:7},()=>new T.Vector2()));U('staging',1);U('mirror',mirror.texture);U('displayTex',display.texture)
 const veil=new T.WebGLRenderTarget(1024,1024,{depthTexture:new T.DepthTexture(1024,1024)})
 const contact=new T.WebGLRenderTarget(512,512,{depthTexture:new T.DepthTexture(512,512)})
 const closeLight=new T.OrthographicCamera(-.24,.24,.24,-.24,.05,3)
 U('subjectPV',new T.Matrix4());U('subjectDepth',contact.depthTexture);U('veilDepth',veil.depthTexture)
 U('ice',1);U('copper',1);U('overhead',0);U('moved',0);U('silkPos',V(1.91,1.47,2.9));U('cartPos',V(6.54,0,5.5));U('flagPos',V(7.16,0,2.74));U('tripodPos',V(4.5,0,5.65))
 U('linenAmount',.48);U('bounceStrength',1)
 // Look up from the slab. Store falloff at three heights for a filtered ground visibility map.
 let floorPass=()=>{}
 if(config.contact){
  const bounds=new T.OrthographicCamera(-4.5,4.5,6,-6,.001,4.8)
  bounds.position.set(4.5,-.015,6);bounds.up.set(0,0,1);bounds.lookAt(4.5,1,6)
  const ground=new T.WebGLRenderTarget(1024,1280,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  const bottom=new T.ShaderMaterial({side:T.DoubleSide,vertexShader:`varying float y;void main(){vec4 p=modelMatrix*vec4(position,1.);y=p.y;gl_Position=projectionMatrix*viewMatrix*p;}`,fragmentShader:`varying float y;void main(){gl_FragColor=vec4(exp(-max(0.,y-.014)*vec3(30.,6.,1.3)),1.);}`})
  U('footprint',ground.texture)
  floorPass=()=>{
   const hidden=[layers.Floor,layers.Set,layers.Practicals,layers.Exterior,layers.Curtains,layers.Lead,layers.Structure].filter(g=>g.visible)
   const bg=scene.background,prev=scene.overrideMaterial
   hidden.forEach(o=>o.visible=false);scene.overrideMaterial=bottom;scene.background=new T.Color(0)
   pass(bounds,ground)
   scene.background=bg;scene.overrideMaterial=prev;hidden.forEach(o=>o.visible=true)
  }
 }
 const field=config.indoor?{texture:u.cement.value,update(){}}:await transport(gl,u,config.files+'hits.bin')
 U('indirect',field.texture)
 const overlay=document.createElement('canvas');overlay.width=900;overlay.height=600
 const ctx=overlay.getContext('2d');ctx.fillStyle='#101113e0'
 for(const y of [0,545])ctx.fillRect(0,y,900,55)
 ctx.fillStyle='#faf9eb';ctx.font='bold 29px monospace'
 ctx.fillText('M    RAW + J     AF-S                342',30,38)
 ctx.fillText('1/160     F4.0       ±0.0       ISO 100',30,584)
 ctx.strokeStyle='#e9ede9b0';ctx.lineWidth=3
 for(const i of [-1,1])for(const j of [-1,1]){const x=450+i*140,y=300+j*124;ctx.beginPath();ctx.moveTo(x-i*29,y);ctx.lineTo(x,y);ctx.lineTo(x,y-j*28);ctx.stroke()}
 ctx.strokeRect(811,16,50,23);ctx.fillRect(818,22,31,11)
 U('hud',new T.CanvasTexture(overlay))
 if(config.lightField)U('villaBounce',await config.lightField(T))
 if(config.palette)Object.assign(palette,config.palette)
 const under=new T.WebGLRenderTarget(512,512,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
 const lampTile=gl.capabilities.maxTextureSize<8192?512:1024,lampMap=new T.WebGLRenderTarget(4*lampTile,2*lampTile,{depthTexture:new T.DepthTexture(4*lampTile,2*lampTile,T.UnsignedIntType)})
 U('lampDepth',lampMap.depthTexture)
 U('under',under.texture) // before the materials, which copy the list
 const materials={}
 scene.traverse(o=>{
   if(!o.userData.finish)return
   const k=o.userData.finish
   if(!materials[k])materials[k]=new T.ShaderMaterial({uniforms:{...u,kind:{value:config.kinds?.[k]||0},col:{value:new T.Color(palette[k])}},side:T.DoubleSide,transparent:k==='glass'||k==='linen',depthWrite:k!=='glass'&&k!=='linen',defines:config.indoor?{}:{[k.toUpperCase()]:1},vertexShader:vert,fragmentShader:config.shader||(config.fragment?config.fragment(frag):frag).replace('mat3(cameraMatrixWorld)','transpose(mat3(viewMatrix))')})
   o.material=materials[k];if(k==='linen'){o.renderOrder=3;o.material.forceSinglePass=true}
 })
 const scr=new T.Scene(),eye=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const final=new T.ShaderMaterial({uniforms:{seed:u.seed,kelvin:{value:5350},stock:{value:.76},filmGrain:{value:.016},aperture:{value:4},mist:{value:config.indoor?0:.54},worldEye:{value:cam.matrixWorld},lightPV:u.sunPV,shadowMapSun:u.depthTex,img:{value:main.texture},zTex:{value:main.depthTexture},invP:{value:cam.projectionMatrixInverse},blur:{value:0},focus:{value:1},exposure:{value:config.exposure||1.09},px:{value:new T.Vector2()}},depthTest:false,vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:post})
 scr.add(new T.Mesh(new T.PlaneGeometry(2,2),final))
 const shootCam=new T.PerspectiveCamera(3.95,1.5,.01,20)
 shootCam.position.set(4.5,1.4,5.41);shootCam.lookAt(V(...spec.captureCamera.target))
 const reflCam=new T.PerspectiveCamera()
 function pass(camera,rt){gl.setRenderTarget(rt);gl.clear();gl.render(scene,camera)}
 // The product: what its shadow is drawn of, and who draws the product itself into a picture of the room (places.js)
 const aim={center:V(4.5,.91,2.7),half:.24,draw:null}
 // The product from below, by its height over the ground: for the contact shadow
 const upward=new T.OrthographicCamera()
 const height=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{underAt:u.underAt},vertexShader:'varying float h;uniform vec4 underAt;void main(){vec4 p=modelMatrix*vec4(position,1.);h=max(0.,p.y-underAt.y)/underAt.w*2.8;gl_Position=projectionMatrix*viewMatrix*p;}',fragmentShader:'varying float h;void main(){gl_FragColor=vec4(exp(-h*36.),exp(-h*8.),exp(-h*1.55),1.);}'})
 function groundShadow(){
  const {x,y,z,w}=u.underAt.value,before=gl.getClearColor(new T.Color()),alpha=gl.getClearAlpha(),shown=layers.Subject.visible
  Object.assign(upward,{left:-w/2,right:w/2,top:w/2,bottom:-w/2,near:0,far:w*2});upward.updateProjectionMatrix()
  upward.position.set(x,y-.01*w,z);upward.up.set(0,0,1);upward.lookAt(x,y+1,z);upward.updateMatrixWorld()
  layers.Subject.visible=true;gl.setClearColor(0,0)
  layers.Subject.traverse(o=>{if(o.isMesh)o.material=height})
  gl.setRenderTarget(under);gl.clear();gl.render(layers.Subject,upward);gl.setRenderTarget(null)
  gl.setClearColor(before,alpha);layers.Subject.visible=shown
 }
 function aimProduct(center,length,ground){
  if(ground!==undefined){u.underAt.value.set(center.x,ground,center.z,length*2.8);groundShadow()}
  aim.center.copy(center);aim.half=Math.max(.03,length*.9)
  Object.assign(closeLight,{left:-aim.half,right:aim.half,top:aim.half,bottom:-aim.half,far:Math.max(3,aim.half*6)});closeLight.updateProjectionMatrix()
 }
 function productShadow(){
   closeLight.position.copy(aim.center).addScaledVector(u.L.value,Math.max(1.36,aim.half*2));closeLight.lookAt(aim.center);closeLight.updateMatrixWorld()
   u.subjectPV.value.multiplyMatrices(closeLight.projectionMatrix,closeLight.matrixWorldInverse)
   const prev=scene.overrideMaterial
   scene.overrideMaterial=depthMaterial
   for(const o of layers.Subject.children)o.layers.set(4)
   closeLight.layers.set(4);pass(closeLight,contact)
   for(const o of layers.Subject.children)o.layers.set(0)
   scene.overrideMaterial=prev;gl.setRenderTarget(null)
 }
 function refresh(){
   const center=V(3,2,6)
   light.position.copy(center).addScaledVector(u.L.value,19);light.lookAt(center);light.updateMatrixWorld()
   u.sunPV.value.multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse)
   const skip=[]
   scene.traverse(o=>{if(o===sky||config.indoor&&(o.parent===layers.Set||o.parent===layers.Practicals)||o.parent===layers.Exterior||['glass','silk','linen','distant'].includes(o.userData.finish)){skip.push(o);o.visible=false}})
   const prev=[]
   scene.traverse(o=>{if(o.isMesh && o.visible){prev.push([o,o.material]);o.material=o.userData.finish==='canopy'?cutout:depthMaterial}})
   for(const o of layers.Subject.children)o.layers.set(4)
   pass(light,depth)
   for(const o of layers.Subject.children)o.layers.set(0)
   const cloth=layers.Curtains.children.find(o=>o.userData.finish==='linen')
   if(cloth){const prevCloth=cloth.material
   cloth.visible=true;cloth.layers.set(3);light.layers.set(3);cloth.material=depthMaterial
   pass(light,veil)
   cloth.material=prevCloth;cloth.layers.set(0);cloth.visible=false;light.layers.set(0)}
   const silk=layers.Grip.children.find(o=>o.userData.finish==='silk')
   const original=silk.material
   silk.visible=true;silk.material=depthMaterial;silk.layers.set(2);light.layers.set(2)
   pass(light,silks)
   light.layers.set(0);silk.layers.set(0);silk.material=original
   for(const [o,m] of prev)o.material=m
   skip.forEach(o=>o.visible=true)
   floorPass();productShadow();field.update()
   const lcd=[]
   scene.traverse(o=>{if(o.userData.finish==='lcd'){lcd.push(o);o.visible=false}})
   const shown=layers.Head.visible
   layers.Head.visible=false;u.displayTex.value=null;pass(shootCam,display);aim.draw?.(shootCam,display);u.displayTex.value=display.texture;layers.Head.visible=shown;lcd.forEach(o=>o.visible=true)
   gl.setRenderTarget(null)
 }
 function reflectRoom(cam){
   reflCam.copy(cam,false);reflCam.position.y*=-1;reflCam.up.copy(cam.up);reflCam.up.y*=-1
   const f=cam.getWorldDirection(V());f.y*=-1;reflCam.lookAt(f.add(reflCam.position));reflCam.updateMatrixWorld()
   u.mirrorPV.value.multiplyMatrices(reflCam.projectionMatrix,reflCam.matrixWorldInverse)
   layers.Floor.visible=false;u.mirror.value=null;pass(reflCam,mirror);aim.draw?.(reflCam,mirror);u.mirror.value=mirror.texture;layers.Floor.visible=true
 }
 function draw(w,h){
   cam.aspect=w/h;cam.updateProjectionMatrix();cam.updateMatrixWorld()
   if(w!==main.width||h!==main.height){
    main.setSize(w,h);if(!config.noMirror)mirror.setSize(Math.ceil(w*.62),Math.ceil(h*.62));final.uniforms.px.value.set(1/w,1/h)
   }
   if(cam.fov>7&&!config.noMirror)reflectRoom(cam)
   pass(cam,main);gl.setRenderTarget(null);gl.clear();gl.render(scr,eye)
 }
 // The room for another camera, with what `aim.draw` adds, in `main`: light, before the film
 // `turn`: which one of a photo made of many, each a little beside the other; 0: the only one
 // `aside`: groups of the room that this picture leaves out. Their shadows and mirror images stay
 function expose(camera,w,h,turn=0,aside=[]){
   const n=turn?0:samples
   if(main.samples!==n){main.samples=n;main.dispose()}
   u.seed.value.set(turn*37.3%101,turn*61.7%97)
   if(w!==main.width||h!==main.height){main.setSize(w,h);mirror.setSize(Math.ceil(w*.62),Math.ceil(h*.62));final.uniforms.px.value.set(1/w,1/h)}
   reflectRoom(camera)
   for(const o of aside)o.visible=false
   pass(camera,main);for(const o of aside)o.visible=true
   aim.draw?.(camera,main)
   return main
 }
 // The film: contact shading, glow and its curve, over the picture in `main` or over `light`
 function develop(camera,exposure,light=main.texture){
   const f=final.uniforms
   f.worldEye.value=camera.matrixWorld;f.invP.value=camera.projectionMatrixInverse;f.img.value=light;f.blur.value=0
   f.exposure.value=(config.exposure||1.09)*exposure
   gl.setRenderTarget(null);gl.render(scr,eye)
   f.img.value=main.texture
 }
 // The depth of the room and the product as lamp `i` sees them
 const lampEye=new T.PerspectiveCamera(100,1,.01,16)
 function lampShadows(i,at,to){
  lampEye.position.copy(at);lampEye.up.set(0,Math.abs(to.y)>.99?0:1,Math.abs(to.y)>.99?1:0);lampEye.lookAt(V().copy(at).add(to));lampEye.updateMatrixWorld()
  u.lampPV.value[i].multiplyMatrices(lampEye.projectionMatrix,lampEye.matrixWorldInverse)
  const hidden=[],before=gl.getRenderTarget(),clears=gl.autoClear
  scene.traverse(o=>{if(o.visible&&(o===sky||o===layers.Exterior||o===layers.Trees||['glass','linen'].includes(o.userData.finish)))hidden.push(o)})
  for(const o of hidden)o.visible=false
  const subject=layers.Subject.visible;layers.Subject.visible=true;scene.overrideMaterial=depthMaterial
  u.lampDepth.value=null
  lampMap.viewport.set(i%4*lampTile,Math.floor(i/4)*lampTile,lampTile,lampTile);lampMap.scissor.copy(lampMap.viewport);lampMap.scissorTest=true
  gl.autoClear=true;gl.setRenderTarget(lampMap);gl.render(scene,lampEye)
  u.lampDepth.value=lampMap.depthTexture
  gl.autoClear=clears;gl.setRenderTarget(before);scene.overrideMaterial=null;layers.Subject.visible=subject
  for(const o of hidden)o.visible=true
 }
 // What one sees from a point, all around: 512 × 256 pixels of light, the first row at the bottom
 function surroundings(at){
  const cube=new T.WebGLCubeRenderTarget(512,{type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter}),six=new T.CubeCamera(.02,120,cube)
  six.coordinateSystem=gl.coordinateSystem;six.updateCoordinateSystem()
  const out=new T.WebGLRenderTarget(512,256,{type:T.FloatType,depthBuffer:false}),{draw}=aim,before=gl.getRenderTarget(),clears=gl.autoClear
  const unfold=new T.FullScreenQuad(new T.ShaderMaterial({uniforms:{cube:{value:cube.texture}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
   fragmentShader:'varying vec2 v;uniform samplerCube cube;void main(){float a=(v.x-.5)*6.28318531,b=(v.y-.5)*3.14159265;gl_FragColor=vec4(textureCube(cube,vec3(-cos(b)*cos(a),sin(b),cos(b)*sin(a))).rgb,1.);}'}))
  const data=new Float32Array(512*256*4)
  try{
   aim.draw=null;gl.autoClear=true
   six.children.forEach((face,i)=>{
    face.position.copy(at);face.updateMatrixWorld()
    reflectRoom(face);gl.setRenderTarget(cube,i);gl.render(scene,face)
   })
   gl.setRenderTarget(out);unfold.render(gl);gl.readRenderTargetPixels(out,0,0,512,256,data)
  }finally{
   aim.draw=draw;gl.autoClear=clears;gl.setRenderTarget(before)
   for(const it of [cube,out,unfold.material,unfold])it.dispose()
  }
  return data
 }
 // How much of the sun reaches the product, 0 to 1: past the window bars, the leaves, the linen and the silk
 const meter=new T.WebGLRenderTarget(1,1,{type:T.FloatType,depthBuffer:false})
 const gauge=new T.FullScreenQuad(new T.ShaderMaterial({uniforms:{...u,at:{value:aim.center},half:{value:0}},vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`
  uniform sampler2D depthTex,veilDepth,silkDepth;uniform mat4 sunPV;uniform float linenAmount,diffuser,staging,span;uniform vec3 at;
  void main(){
   float sum=0.;
   for(int i=0;i<216;i++){
    vec3 p=at+span*((vec3(float(i%6),float((i/6)%6),float(i/36))+.5)/6.-.5),q=(sunPV*vec4(p,1.)).xyz*.5+.5;
    sum+=step(q.z,texture(depthTex,q.xy).r+.0003)*(1.-linenAmount*step(texture(veilDepth,q.xy).r+.0001,q.z))*(1.-.88*diffuser*staging*step(texture(silkDepth,q.xy).r+.0001,q.z));
   }
   gl_FragColor=vec4(sum/216.);
  }`}))
 gauge.material.uniforms.span={value:0};delete gauge.material.uniforms.half
 function sunSeen(length){
  const before=gl.getRenderTarget(),px=new Float32Array(4)
  gauge.material.uniforms.span.value=length
  gl.setRenderTarget(meter);gauge.render(gl);gl.readRenderTargetPixels(meter,0,0,1,1,px);gl.setRenderTarget(before)
  return px[0]
 }
 const scouting=[
   [[2.61,1.46,11.04],[3.61,1.39,1.7],19.5],
   [[6.65,1.51,4.47],[0,1.36,3.95],15.7],
   [[4.32,1.51,2.31],[4.65,1.31,11.85],20.5],
   [[6.56,1.17,6.49],[8.83,1.118,6.14],14.6],
   [[7.45,3.91,9.53],[4.29,.31,4.85],19.4],
   [[4.735,1.516,6.342],[4.574,1.384,5.752],47],
   [[4.163,1.558,5.09],[4.5,1.412,5.648],64],
   [[5.26,1.73,7.13],[6.49,.72,5.47],22.5],
   [[7.24,1.854,4.44],[8.34,1.64,3.39],37],
   [[3.66,1.26,8.06],[1.18,.64,9.966],28],
   [[1.78,1.75,6.06],[-10.2,1.655,5.27],24],[[4.5,1.4,5.41],[4.5,.9075,2.70],294]]
 spec.views.push({id:7,title:'Front element'},{id:8,title:'Tether cart'},{id:9,title:'Grip hardware'},{id:10,title:'Lounge'},{id:11,title:'Roofline'},{id:12,title:'On set'})
 spec.views.forEach((v,i)=>{[v.position,v.target,v.lensMM]=scouting[i];if(config.cameras?.[i])Object.assign(v,config.cameras[i])})
 if(config.indoor)spec.views=spec.views.map(({position,target,lensMM},i)=>({id:i+1,title:config.names[i],note:config.notes[i],meterEV:config.cameras[i]?.meterEV||0,position,target,lensMM,clip:config.cameras?.[i]?.clip||.025,hfov:Math.round(2*Math.atan(18/lensMM)*1800/Math.PI)/10}))
 function view(i){
  const v=spec.views[i]
  if(config.indoor)final.uniforms.exposure.value=(config.exposure||1.09)*2**(v.meterEV||0)
  const elevation=i===3?10:17
  if(!config.indoor&&Math.abs(u.L.value.y-Math.sin(elevation*Math.PI/180))>.0005)sun(elevation)
  cam.near=config.cameras?.[i]?.clip||.025;cam.position.fromArray(v.position);cam.lookAt(V(...v.target))
  final.uniforms.focus.value=cam.position.distanceTo(V(...v.target))
  final.uniforms.blur.value=[0,0,0,.004,0,.013,.015,.009,.01,.006,0,.012][i]
  if(config.villa)final.uniforms.blur.value=config.level<6?0:[0,.002,0,.003,0,.008,.012,.006,.006,.004,.005,.009][i];else if(config.contact&&(i===5||i===3))final.uniforms.blur.value=i===5?.0032:0; baseBlur=final.uniforms.blur.value;cam.fov=2*Math.atan(20.25/(2*v.lensMM))*180/Math.PI
 }
 let baseBlur=0,angle=0,azimuth=21.3058
 function sun(degrees,az=azimuth){
   azimuth=az
   const a=az*Math.PI/180,e=(config.indoor&&!config.villa?47+degrees*.8:degrees)*Math.PI/180
   if(config.villa)u.L.value.set(-Math.sin(a)*Math.cos(e),Math.sin(e),-Math.cos(a)*Math.cos(e));else u.L.value.set(-Math.cos(a)*Math.cos(e),Math.sin(e),Math.sin(a)*Math.cos(e));refresh()
 }
 const pivot=V(4.5,.856,2.7)
 function rotate(degrees,lights=true){
   angle=((degrees%360)+360)%360
   const o=layers.Subject
   o.rotation.y=angle*Math.PI/180
   o.position.copy(pivot).applyQuaternion(o.quaternion).negate().add(pivot)
   if(lights)refresh();else productShadow()
 }
 function captureProbe(size=256){
  const probe=new T.PerspectiveCamera(90,1,.005,120)
  const rt=target(size,size),faces=[],vis=layers.Subject.visible
  const masks=[]
  scene.traverse(o=>{if(o.userData.finish==='lcd')masks.push([o,o.visible])})
  const orientation=[[1,0,0,0,1,0],[-1,0,0,0,1,0],[0,1,0,0,0,1],[0,-1,0,0,0,-1],[0,0,1,0,1,0],[0,0,-1,0,1,0]]
  probe.position.set(4.5,.92,2.7)
  try{
   layers.Subject.visible=false;refresh()
   for(const [o] of masks)o.visible=false
   for(const [x,y,z,i,j,k] of orientation){
    probe.up.set(i,j,k);probe.lookAt(probe.position.clone().add(V(x,y,z)));probe.updateMatrixWorld()
    reflectRoom(probe);pass(probe,rt)
    const face=new Uint16Array(size*size*4)
    gl.readRenderTargetPixels(rt,0,0,size,size,face)
    if(!face.some(value=>value!==0))throw Error('No HDR data from this device')
    faces.push(face)
   }
   return faces
  }finally{
   rt.dispose();layers.Subject.visible=vis;for(const [o,v] of masks)o.visible=v
   gl.setRenderTarget(null);refresh()
  }
 }
 if(config.indoor){u.overhead.value=1;sun(17,config.azimuth??21.3)}else refresh();view(0)
 const ray=new T.Raycaster()
 function focusAt(x,y){
   cam.updateMatrixWorld();ray.setFromCamera(new T.Vector2(x,y),cam)
   const candidates=[]
   scene.traverseVisible(o=>{if(o.isMesh&&o.userData.finish&&!['glass','canopy','distant'].includes(o.userData.finish))candidates.push(o)})
   const pick=ray.intersectObjects(candidates,false)[0]
   if(!pick)return
   final.uniforms.focus.value=-pick.point.applyMatrix4(cam.matrixWorldInverse).z
   return final.uniforms.focus.value
 }
 return {lampShadows,aim,aimProduct,productShadow,expose,develop,surroundings,sunSeen,main,shootCam,focusAt,get baseBlur(){return baseBlur},sun,gl,scene,cam,final,spec,view,draw,u,layers,refresh,palette,rotate,captureProbe,get angle(){return angle},get azimuth(){return azimuth}}
}
