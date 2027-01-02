// The materials, the sky and the city of the Rooftop: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {lampGLSL} from './lamps.js'
const colors={deck:0x746b63,cement:0xb8aa9d,brick:0x90452e,steel:0x463f3c,wood:0x8d6344,zinc:0x9b9c9e,black:0x16171b,white:0xf5f5ed,silver:0xe3e6e9,chrome:0x989898,tan:0xb96121,sky:0x86b0ee,city:0x72665d,lamp:0xffac44,tag:0xef6c1e,cap:0xc9c4bc}
const vertexShader=`
varying vec3 P,N,O; varying vec2 U;attribute vec3 own;
void main(){
 vec4 p=modelMatrix*vec4(position,1.);
 P=p.xyz;O=own;U=uv;N=transpose(inverse(mat3(modelMatrix)))*normal;
 gl_Position=projectionMatrix*viewMatrix*p;
}`
const fragmentShader=`${lampGLSL}
varying vec3 O;varying vec2 U;
uniform vec3 base,sunDir;
uniform float k,key,hour,fill,wet,spin,reflected;
uniform mat4 sunPV,reflectPV;
uniform samplerCube localMap;
uniform sampler2D shadow,cloud,contact,mirror,stone,oak,brick,skyNoon,skyGold,skyNight;
float sq(float x){return x*x;}
float hash(vec2 x){vec3 p=fract(x.xyx*vec3(.1031,.1030,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float noise(vec2 x){return texture2D(stone,x).r-.5;}
float direct,day,dusk,bulbs;
vec3 sun,horizon,zenith,amb;
const vec3 gold=vec3(1.,.385,.099);
void clock(){
 float h=sunDir.y;
 day=smoothstep(-.19,.068,h);
 direct=smoothstep(-.022,.084,h);
 dusk=1.-smoothstep(.246,.62,h);
 bulbs=1.-smoothstep(.01,.412,h);
 sun=mix(vec3(1.83,1.693,1.49),vec3(7.12,1.8,.279),dusk)*direct*key*sunTint;
 float last=smoothstep(-.38,-.087,h);
 zenith=mix(vec3(.008,.017,.047),mix(vec3(.032,.191,.691),vec3(.135,.15,.232),dusk),day);
 horizon=mix(mix(vec3(.021,.048,.114),vec3(1.,.481,.206),last),mix(vec3(.331,.784,1.81),vec3(5.73,1.19,.207),dusk),day);
 amb=mix(vec3(.046,.062,.108),mix(vec3(.249,.311,.442),vec3(.082,.141,.28),dusk),day);
}
vec3 sky(vec3 r){
 float y=max(.0,r.y),d=length(sunDir-r);
 float shine=exp(-2.84*d)*direct;
 vec3 air=mix(horizon,zenith,1.-exp(-5.7*pow(y,1.095)));
 vec2 uv=.5+.143*r.xz/(y+.088)+vec2(.005*hour,.173);
 vec2 toward=normalize(sunDir.xz-r.xz*.36)*.006;
 float cover=texture2D(cloud,uv).r;
 float cover1=textureLod(cloud,uv+toward,2.82).r;
 float cover2=textureLod(cloud,uv+toward*2.8,3.937).r;
 float layer=textureLod(cloud,uv,1.86).r;
 float density=.55*cover+.28*layer+.17*textureLod(cloud,uv*.58+.23,2.61).r;
 float optical=(1.-exp(-4.19*density))*smoothstep(.016,.126,y);
 float rim=clamp((layer-cover1)*2.64+(layer-cover2)*1.48,.0,1.);
 vec3 dark=mix(vec3(.008,.014,.038),mix(vec3(.394,.517,.717),vec3(.127,.078,.113),dusk),day);
 float lit=exp(-4.67*(cover1+.46*cover2));
 vec3 light=dark+sun*(.123*lit+.528*rim)*(.212+1.78*shine)+vec3(.65,.674,.71)*day*(1.-dusk)*lit;
 air=mix(air,light,optical);
 air+=sun*(.006/(.0011+d*d)+.246*exp(-3.88*d)+115.*(1.-smoothstep(.014,.018,d)))*exp(-1.11*optical);
 return air;
}
vec3 distancePlate(vec3 r){
 vec3 air=sky(r);
 float az=atan(r.x,-r.z);
 float h=atan(r.y,length(r.xz));
 vec2 uv=vec2(.598+az*.774,.395+h*3.17);
 if(uv.y>1.)return air;
 uv.y=max(uv.y,.001);
 vec4 noon=texture2D(skyNoon,uv),golden=texture2D(skyGold,uv),night=texture2D(skyNight,uv);
 float g=1.-smoothstep(.179,.529,sunDir.y),b=1.-smoothstep(-.23,.011,sunDir.y);
 vec3 unlit=noon.rgb*vec3(1.03,.694,.54);
 vec3 x=mix(noon.rgb,mix(unlit,golden.rgb,smoothstep(.37,.977,golden.a)),g);
 x=mix(x,mix(noon.rgb*vec3(.18,.22,.36),night.rgb,smoothstep(.19,.947,night.a)),b);
 vec3 linear=pow(clamp(x,0.,1.),vec3(2.12));
 linear=.644*linear/max(vec3(.05),1.-linear);
 float haze=.013+.022*smoothstep(-.037,.1,h);
 linear+=haze*mix(zenith,horizon,.27)+sun*.106*exp(-4.8*length(r-sunDir));
 return mix(air,linear,smoothstep(.079,.914,noon.a));
}
float shadowAt(vec3 p){
 vec3 u=(sunPV*vec4(p,1.)).xyz*.5+.5;
 float s=0.;
 for(int j=0;j<9;j++){
  float a=float(j)*2.4;
  float d=texture2D(shadow,u.xy+vec2(cos(a),sin(a))*(.00033*sqrt(float(j)))).r;
  s+=smoothstep(-.000166,.000062,d-u.z+.00014);
 }
 return s/9.;
}
vec3 film(vec3 c){return max(vec3(.000001),c);}
vec3 cityLight(vec3 p,vec3 n){
 vec2 uv=vec2(p.x+p.z,p.y);
 float seed=hash(floor(U*1.37));
 float pitch=.885+seed*.71;
 vec2 grid=uv/vec2(pitch,1.89),pane=abs(fract(grid)-.5);
 float w=(1.-smoothstep(.286,.356,pane.x))*(1.-smoothstep(.231,.331,pane.y));
 float room=hash(floor(grid)+seed);
 float column=smoothstep(.34,.45,pane.x);
 float trim=step(.468,pane.y);
 vec3 wall=mix(vec3(.109,.059,.046),vec3(.236,.271,.322),seed);
 vec3 c=mix(wall*(.697+.315*column+.34*trim),vec3(.027,.059,.117)+room*.081,w)*(amb+sun*max(.0,dot(n,sunDir)));
 c+=pow(bulbs,2.17)*w*step(.51,room)*mix(gold,vec3(.43,.662,1.),step(.56,seed))*sq(room)*1.57;
 c*=.326+seed*1.083;
 c+=step(.87,seed)*.396*vec3(.429,.479,.544)*day*w;
 c+=vec3(1.,.536,.184)*bulbs*step(55.95,P.y)*step(.7,trim)*.86;
 float fog=.034;
 return mix(c,mix(zenith,horizon,.21)*.536,fog);
}
void main(){
 if(reflected==1.&&(k==0.||P.y<0.&&k!=11.&&k!=12.))discard;
 clock();
 vec3 v=normalize(cameraPosition-P),n=normalize(N);if(dot(v,n)<0.)n=-n;
 if(k==11.){gl_FragColor=vec4(film(distancePlate(-v)),1.);return;}
 if(k==12.){gl_FragColor=vec4(film(cityLight(P,n)),1.);return;}
 vec3 r=reflect(-v,n);
 float F=pow(1.-max(0.,dot(v,n)),4.);
 vec2 uv=abs(n.y)>.72?P.xz:vec2(P.x+P.z,P.y);
 float dirt=noise(uv*.257)+.73*noise(uv*1.38),grain=hash(floor(uv*1200.))-.5;
 vec3 a=base;
 if(k==0.||k==1.)a*=clamp(.83+dirt*5.9+grain*.25,.22,1.85);
 if(k==2.)a=pow(texture2D(brick,uv*.321).rgb,vec3(2.24))*vec3(1.07,.67,.55);
 if(k==4.){
  float u=atan(O.x,O.z)/6.2831853*64.;
  vec2 woodUV=vec2(P.y*.331,u*.082);
  a=pow(texture2D(oak,woodUV).rgb,vec3(2.43))*.472;
  a=mix(a,vec3(.127,.116,.104),.43*hash(vec2(floor(u),5.)));
  a*=.754+.541*hash(vec2(31.,floor(u)));
  a*=.267+.733*smoothstep(.01,.06,min(fract(u),1.-fract(u)));
  a*=.7+.3*smoothstep(.0,.133,abs(fract((P.y/.897-2.612)/.319+.5)-.5));
 }
 if(k==2.){
  vec3 tile=texture2D(brick,uv*.321).rgb;
  float grout=smoothstep(.577,.759,tile.g);
  a=mix(a*vec3(.829,.751,.728),vec3(.471,.359,.284),grout*.83);
  a*=.49+.51*smoothstep(.0,.68,P.y+2.*dirt);
 }
 
 float ao=1.;
 if(k==0.){
  vec2 map=P.xz/vec2(18.,20.)+.5;
  ao=exp(-3.2*textureLod(contact,map,.5).r-1.71*textureLod(contact,map,3.).g-1.45*textureLod(contact,map,5.).b);
  ao*=mix(1.,.19+.81*smoothstep(.418,.716,length(P.xz)),plinth);
  a*=mix(.27,1.,smoothstep(.001,.003,min(abs(fract(P.x*.45+.3)-.5),abs(fract(P.z*.45+.2)-.5))));
 }
 vec3 light=amb*(.664+.357*n.y);
 // Low-angle fill from the concrete deck
 light+=day*vec3(.107,.072,.039)*max(0.,.55-n.y)*exp(-.641*P.y);
 
 float sh=shadowAt(P+n*.017)*pastProduct(P,n);
 light+=sun*max(0.,dot(n,sunDir))*sh;
 vec3 gap=vec3(abs(P.x)-8.716,P.y-.516,abs(P.z)-9.716);
 float lamp=min(length(vec3(gap.xy,P.z-5.*clamp(round(P.z/5.),-1.,1.))),length(vec3(P.x-5.*clamp(round(P.x/5.),-1.,1.),gap.yz)));
 lamp=min(lamp,length(vec3(abs(P.x)-3.265,P.y-.551,abs(P.z)-9.661)));lamp=min(lamp,length(P-vec3(4.965,2.32,5.998)));lamp=min(lamp,length(P-vec3(5.023,2.16,-4.92)));
 light+=gold*bulbs*.46/(.074+lamp*lamp);
 light+=fill*vec3(.79,.812,1.)*exp(-dot(P.xz,P.xz)*2.33)*(.107+.532*max(0.,dot(n,normalize(vec3(-1.,.4,.652)))));
 vec3 c=a*light*ao;
 if(k==13.)c=gold*(.32+max(.0,bulbs+.189*dusk)*14.);
 if(k==14.||k==10.)c+=vec3(.49,.104,.013)*(.54+grain*.21);
 if(k==6.&&P.y<.552&&length(P.xz)<.38)c+=vec3(.016,.017,.018)*(.51+.49*n.y);
 if(k==0.||k==1.)c+=vec3(.018,.014,.009)*day*(.27+max(0.,n.y));
 
 #ifdef AS_MADE
 if(k==1.&&P.y>.478&&length(P.xz)<.478){
   vec2 q=abs(P.xz)-vec2(.144,.073);
   c*=1.-.89*exp(-dot(q,q)*364.);
 }
 #endif
 if(k==7.)c+=vec3(1.,.803,.58)*(.29+.31*day);
 if(k==0.){
   vec2 joint=abs(fract(P.xz/2.21+vec2(.32,.16))-.5);
   float gap=min(joint.x,joint.y);
   c*=.409+.141*grain+1.26*(dirt-.11);
   c*=.26+.74*smoothstep(.001,.004,gap);
   c+=.062*day*exp(-sq((gap-.004)*531.));
  }
 if(k==1.&&length(P.xz)<.48){
   vec2 drum=vec2(atan(P.z,P.x)*.47,P.y);
   float stain=noise(drum*vec2(1.6,.471))-.068;
   float pores=hash(floor(drum*317.));
   c*=clamp(.91+3.8*stain+.526*grain,.24,1.54);
   c*=.19+.81*smoothstep(.0,.086,P.y+.746*stain);
   c*=1.-.75*step(.981,pores);
   c*=1.-.34*exp(-sq((P.y-.468)*188.));
   c+=max(.0,n.x)*day*gold*.083;
 #ifdef AS_MADE
   if(n.y>.65)c*=.53+.47*smoothstep(.09,.31,length(P.xz));
 #endif
 }
 if(k==4.)c=mix(c,vec3(.81,.75,.72)*dot(c,vec3(.37,.65,.18)),.66)*2.37;
 if(k==0.&&P.y<.07)c+=max(0.,direct)*.039*gold*sh;
 
 if(k==5.)c=c*vec3(.28,.37,.56)+vec3(.018,.016,.014)*day;
 if(k==3.)c+=vec3(.043,.033,.027)*day*(.6+.45*n.y);
 if(k==2.)c*=.67+.33*smoothstep(.0,.57,P.y);
 
 if(k==0.)c+=wet*.62*gold*bulbs*exp(-sq((abs(P.x)-5.)*2.3)-sq((abs(P.z)-7.)*.456));
 if(k==1.&&abs(P.x)<.61&&abs(P.z)<.61)c+=.187*gold*direct*max(.0,dot(n,sunDir));
 if(k==7.)c*=vec3(.961,.821,.709);
 
 if(k==15.||k==8.||k==9.||k==5.)c+=sky(r)*(.102+F*.386);
 if(k==0.){
  float erosion=noise(uv*.119)+.44*noise(uv*.38)+.2*noise(uv*2.13);
  float valley=erosion+.028*sin(P.x*2.98+P.z*2.13)+.023*sin(dot(P.xz,vec2(3.7,-2.1)));
  valley+=.081*exp(-sq(P.x*2.07)-sq((P.z-.954)*3.31));
  float pool=wet*smoothstep(.058,.166,valley);
 
  float gloss=(.046+.932*pool*pool)*wet;
  float frost=smoothstep(.044,.117,dirt+.046*grain);
  c*=mix(vec3(.94),vec3(.152,.171,.191),wet*.36+.64*pool);
  c+=frost*light*.029;
  if(reflected<.5&&wet>.001){
   vec4 clip=reflectPV*vec4(P,1.);
   vec2 m=clip.xy/clip.w*.5+.5;
   vec2 wobble=(vec2(noise(P.xz*.727),noise(P.zx*.716)+.009*grain)-.068)*mix(.093,.006,pool);
   vec3 refl=textureLod(mirror,m+wobble,3.24-3.06*pool).rgb;
   vec3 spec=pow(refl,vec3(2.18));
   c+=gloss*ao*spec*(.36+.98*F);
  }
  c+=sun*sh*pow(max(0.,dot(r,sunDir)),92.+pool*82.)*(.13+1.04*pool);
   c*=mix(1.,.22+.78*smoothstep(.442,.606,length(P.xz)),plinth);
 
 }
 if(k==15.||k==8.||k==9.||k==5.||k==3.){
  vec3 q=normalize(r+vec3(0.,dirt*.094,0.));
  vec3 spec=pow(textureLod(localMap,q,k==5.?3.4:2.03).rgb,vec3(2.21));
  float line=exp(-sq((r.x+.861)*18.))*smoothstep(-.21,.21,r.z)+exp(-sq((r.x-.621)*13.))*smoothstep(-.31,.16,r.z);
  float edge=exp(-sq((r.y-.488)*13.));
  vec3 keyLight=vec3(.89,.92,1.)*fill*(line+.637*edge);
  vec3 rim=vec3(1.,.462,.103)*exp(-sq((r.x+.924)*13.))*(.32+.67*bulbs);
  vec3 glint=sun*sh*pow(max(0.,dot(r,sunDir)),94.)*2.37;
  if(k==15.||k==8.||k==9.){
    float stroke=hash(floor(vec2(O.x*2160.,O.y*45.)));
    c=c*(k==9.?.12:.371)+spec*.74+keyLight*.894+rim+glint+.16*F;
    float strip=.189+.294*pow(.5+.5*cos(r.x*18.+.611),5.);
    c+=.428*strip*vec3(.974,.943,.9)*(.723+.414*day);
    c+=.82*vec3(.97,.826,.593)*exp(-sq((r.x+.54)*11.));
    c*=.829+.217*stroke;
    if(k==15.)c=c*.91+spec*.52;
    c+=vec3(1.,.91,.76)*.79*exp(-sq((r.x+.34)*29.));
    c+=vec3(1.,.381,.039)*.85*exp(-sq((r.x+.868)*17.));
    c*=.91+.153*grain;
    if(k==8.)c*=.646+.354*cos(O.x*144.);
    c*=.566+.434*smoothstep(.54,.733,P.y);
  }else{
    c=c*(.71+3.74*dirt+.085*grain)+(spec*.118+glint*.381)*(.6+.4*F);
    if(k==3.)c*=.37;
  }
 }
 if(k==1.){
  float wear=smoothstep(.044,.117,dirt+.057*grain);
  c*=.938-.54*wear; c+=vec3(.16,.085,.024)*day*max(0.,n.x+.22);
  c*=.276+.724*smoothstep(.0,.076,P.y+noise(uv*.29)*.283);
 }
 if(k==4.)c*=vec3(.79,.942,1.04)*(.86+4.*dirt+.185*grain);
 if(k==2.||k==1.||k==4.)c+=.036*light*smoothstep(.011,.16,dirt+.031*grain);
 if(k==5.||k==4.||k==1.||k==3.)c*=clamp(.704+2.53*(dirt-.097)+.26*grain,.42,1.32);
 if(k==5.)c+=.023*amb;
 if(k==0.||k==1.)c+=gold*(.13*bulbs+.026*dusk)/(.123+lamp*lamp);
 if(k==0.){
  float band=pow(max(0.,dot(normalize(r.xz),normalize(sunDir.xz))),62.);
  c+=sh*gold*band*wet*direct*dusk*(.14+max(.0,dirt-.075)*6.);
 }
 if(k==0.)c*=mix(1.,.48+.52*smoothstep(.29,.39,length(P.xz)),plinth);
 if(k==1.&&length(P.xz)<.475&&P.y<.477)c+=.086*day*vec3(1.,.73,.49)*clamp(.9+8.*dirt,.0,1.);
 #ifdef AS_MADE
 if(k==1.&&P.y>.477&&length(P.xz)<.474){
   vec2 contactPt=abs(mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*P.xz)-vec2(.144,.073);
   c*=.27+.73*smoothstep(.013,.064,length(contactPt));
 }
 #endif

 if(k==5.)c=mix(c,vec3(dot(c,vec3(.24,.46,.3))),.444);
 if(k==0.&&P.z>-.77&&P.z<.74){
   float shadowDistance=length(P.xz+sunDir.xz*clamp(.417/max(sunDir.y,.1),.0,.57));
   c*=1.-plinth*.368*direct*(1.-smoothstep(.32,.49,shadowDistance));
 }
 if(k==3.||k==5.){
   float rust=smoothstep(.145,.229,dirt+.066*grain+.031*sin(13.*P.y));
   c=mix(c,vec3(.289,.065,.014)*(.118+light),rust*.883);
   c+=sun*.35*sh*pow(max(.0,dot(r,sunDir)),21.);
  }
  if(k==4.||k==3.||k==5.||k==8.||k==15.){
   c+=sun*dusk*.422*pow(max(.0,1.-dot(n,v)),2.4)*max(0.,dot(n,sunDir)+.24);
  }
  if(k==8.||k==15.||k==9.){
   float warmEdge=pow(abs(n.x),6.)+.34*pow(max(.0,n.y),5.);
   c+=gold*bulbs*(warmEdge*2.28+.77*exp(-sq((r.x+.637)*18.)));
   c+=bulbs*vec3(.358,.571,.987)*exp(-sq((r.x-.598)*17.));
  }
  if(k==0.){
    vec2 front=vec2(abs(P.x)-3.265,abs(P.z)-9.515);
    vec2 side=vec2(abs(P.x)-8.59,P.z-5.*clamp(round(P.z/5.),-1.,1.));
    float hot=min(dot(front,front),dot(side,side));
    c+=bulbs*gold*(1.27*exp(-hot*.82)+.272/(hot+.29))*ao;
  }
 if(k!=13.)c=studioLamps(c,a,n);
 gl_FragColor=vec4(film(c),1.);
}`
export async function surfaces(u,files){
 await Promise.all(Object.entries({skyNoon:'noon.webp',skyGold:'gold.webp',skyNight:'night.webp',oak:'oak.webp',brick:'brick.webp',stone:'cement.webp',cloud:'clouds.webp'}).map(async ([k,s])=>{
 const t=await new T.TextureLoader().loadAsync(files+s);t.wrapS=t.wrapT=T.MirroredRepeatWrapping;u[k]={value:t}
 }))
 const cache={}
 return name=>cache[name]??=new T.ShaderMaterial({side:T.DoubleSide,vertexShader,fragmentShader,uniforms:{...u,k:{value:Object.keys(colors).indexOf(name)},base:{value:new T.Color(colors[name]??0x45392b)}}})
}
