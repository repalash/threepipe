// The materials of the Jewellery Atelier: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {jewel} from './atelier-jewels.js'
import {lampGLSL} from './lamps.js'
const tones={floor:0x7a4a31,wood:0x754329,walnut:0x512d1c,lime:0xa99d8d,brass:0xb28443,tag:0xa49473,shadow:0x251810,work:0x3d3736,glass:0xeeeef3,leather:0x702935,ink:0x222124,strip:0xffdb9a,gold:0xffbb54,deck:0x232022,left:0xffebd5,right:0xfff7ef,back:0xffeee2,velvet:0x68142a,metal:0xb9b3ab,rubber:0x1d1c20,optic:0x24303b,mini:0xffffff,bulb:0xffe3a3,gem:0xbbcede,paper:0xe0c8a3,body:0x242429,coat:0x141316,trim:0xc8c6c1,bronze:0xc89443,lens:0x1e1b19,tick:0xccc6ba,lcd:0x101016,red:0xaf2018,iron:0x19191b,orange:0x181718}
export async function surfaces(U,files){
 const field=new T.DataTexture(new Uint8Array(await (await fetch(files+'alcove.bin')).arrayBuffer()),24,480,T.RGBAFormat)
 field.minFilter=field.magFilter=T.LinearFilter;field.needsUpdate=true
 U.baked={value:field};U.bounce={value:1};U.occlusion={value:null}
 const tex=new T.TextureLoader()
 for(const k of ['oak','cement','hide']){
  const t=await tex.loadAsync(files+k+'.webp')
  t.wrapS=t.wrapT=T.MirroredRepeatWrapping
  U[k]={value:t}
 }
 const ids=Object.keys(tones),cache={}
 return key=>cache[key]??=(key==='gold'||key==='gem')?jewel(U,key==='gem'):new T.ShaderMaterial({
 side:T.DoubleSide,uniforms:{...U,k:{value:ids.indexOf(key)},base:{value:new T.Color(tones[key]??0x322e2b)}},
 vertexShader:`varying vec3 P,N,O;varying vec2 UV;attribute vec3 own;
 void main(){O=own;UV=uv;P=(modelMatrix*vec4(position,1.)).xyz;N=mat3(modelMatrix)*normal;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
 fragmentShader:`${lampGLSL}
 varying vec3 O;varying vec2 UV;uniform vec2 stool;uniform float reverse,k,key,fill,rear,desk,windowLight,ceiling;
 uniform mat4 reflectPV;uniform sampler2D mirror;uniform float bounce;uniform sampler2D baked,occlusion;uniform sampler2D oak,cement,hide;uniform vec3 base;
 float sat(float x){return clamp(x,0.,1.);}
 float spot(vec2 p,vec2 r){return exp(-dot(p/r,p/r));}
 vec3 tungsten=vec3(1.,.58,.282);
 float lamp(vec3 d,vec3 n){return (.045+max(0.,dot(normalize(d),n)))/(.048+dot(d,d));}
 vec4 roomBounce(vec3 p){
  vec3 q=clamp(p*vec3(24./3.6,20./2.65,24./3.4),vec3(.5),vec3(23.5,19.5,23.49));
  q.z-=.5;
  vec2 at=vec2(q.x,q.y+20.*floor(q.z))/vec2(24.,480.);
  vec4 f=mix(texture2D(baked,at),texture2D(baked,at+vec2(0.,1./24.)),fract(q.z));
  return f*f;
 }
 float contact(){
  vec2 at=(P.xz-vec2(.9,.05))/vec2(1.8,.97);
  return exp(-2.89*textureLod(occlusion,at,1.61).r-1.04*textureLod(occlusion,at,3.71).g-.615*textureLod(occlusion,at,5.5).b);
 }
 void main(){
 vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.),v=normalize(cameraPosition-P),r=reflect(-v,n);
 float edge=pow(1.-sat(dot(n,v)),4.);
 vec2 uv=abs(n.y)>.6?P.xz:abs(n.x)>.6?P.zy:P.xy;
 float fine=texture2D(cement,uv*5.).r,coarse=texture2D(cement,uv*.97).r;
 vec3 pigment=base*(.66+.39*fine+.29*coarse);
 if(k<2.5){
  vec2 g=uv;
  if(k==0.){
   g=mat2(.707,-.707,.707,.707)*uv;
   vec2 f=mod(floor(g/.086),12.);
   if(mod(f.x+f.y,12.)<6.)g=g.yx;
   g.y+=floor(g.y/.086)*.38;
  }else if(P.y<1.54)g=g.yx;
  float timber=texture2D(oak,vec2(g.x*1.96+.027*sin(g.y*8.),g.y*.52)).r;
  pigment*=max(.15,.88+3.33*(timber-.59)+.41*(fine-.51));
 }
 if(k==3.)pigment*=.65+.66*coarse;
 if(k==9.)pigment*=.6+texture2D(hide,uv*3.).r;
 vec3 w=vec3(mix(.855,2.745,reverse),1.47,.91)-P,a=vec3(1.23,1.198,.537)-P,b=vec3(clamp(P.x,.58,3.02),1.355,.31)-P;
 vec4 bnc=roomBounce(P+n*.094);
 vec3 amb=vec3(.066,.057,.049)*(.8+.2*n.y)+bounce*(vec3(.74,.83,1.)*bnc.x*windowLight+tungsten*(bnc.y*desk+bnc.z*ceiling)+vec3(.91,.84,.74)*bnc.w*(fill+rear+key)*.31);
 
 vec3 light=amb+windowLight*vec3(.64,.688,.771)*lamp(w,n)*(.225+.068*smoothstep(-.6,.6,sin((P.y+.31*P.x+.07*P.z)*112.)));
 light+=ceiling*tungsten*lamp(b,n)*.064*smoothstep(-.12,.22,b.y);
 light+=desk*tungsten*lamp(a,n)*.176*smoothstep(-.08,.16,a.y);
 vec3 q=P-vec3(1.8,.882,.48);
 vec3 panel=vec3(.97,.855,.739)*(key*lamp(vec3(.139,.106,0.)-q,n)+fill*lamp(vec3(-.139,.106,0.)-q,n)+rear*lamp(vec3(.0,.106,-.144)-q,n));
 light+=.053*panel+reverse*vec3(.29,.216,.148)*(1.-smoothstep(-.7,.6,P.z));
 float ao=1.-.42*exp(-8.*P.y)-.31*exp(-13.*min(min(P.x,3.6-P.x),min(P.z+reverse*1.27,3.4-P.z)));
 vec3 c=pigment*light;
 float gloss=pow(max(0.,dot(r,normalize(w))),13.)+pow(max(0.,dot(r,normalize(b))),22.)+.74*pow(max(0.,dot(r,normalize(a))),25.);
 if(k<2.5||k==7.||k==9.)c+=.049*gloss*vec3(1.,.79,.55)*(.37+fine)+.044*edge;
 if(k==4.||k==12.)c=base*(light*.31+.21+gloss*4.+1.28*edge+.45*pow(abs(r.y),5.));
 if(k==10.||k>=25.)c+=.041*gloss+.029*edge+.026*pow(abs(r.x),19.);
 if(k==7.||k==13.){
  vec3 refl=P+max(0.,1.16-P.y)*r/max(.01,r.y);
  float box=spot((refl.xz-vec2(1.8,.48)),vec2(.25,.145));
  float spec=pow(max(0.,dot(r,normalize(a))),9.);
  c+=vec3(.34,.21,.11)*spec*desk*(.19+fine);
  c+=vec3(.18,.16,.145)*box*(key+rear+fill)*.31;
  c*=mix(.29,1.32,coarse+.8*(fine-.5));
  if(k==7.&&n.y>.5)c*=contact();
 }
 if(k==4.||k==18.||k==12.||k==28.){
  vec3 metal=k==18.?vec3(.61,.61,.62):vec3(.82,.47,.167);
  float highlight=pow(1.-abs(r.y-.24)*.72,18.)*1.82+.31*pow(abs(r.y),9.);
  c=metal*(.026+light*.079+gloss*2.7+highlight+.38*edge+.37*step(.0,r.y)*abs(r.y))*(.79+fine*.35);
 }
 if(k==17.)c*=.22;
 if(k==0.){
  float seat=spot(P.xz-stool,vec2(.36));
  c*=.88-.52*seat-.56*exp(-max(.0,P.z-1.)*3.22);
 }
 
 if(k==8.)c=vec3(.99,1.05,1.18)*(.11+1.58*windowLight)*(.67+.64*fine);
 if(k==11.)c=vec3(1.,.631,.25)*(.2+5.*ceiling);
 if(k>=14.&&k<=16.)c=base*(.056+(k==14.?fill:k==15.?key:rear)*(.17+1.56*q.y+.154*coarse));
 if(k==21.)c=base*key*.91;if(k==22.)c=base*desk*3.;if(k==23.||k==29.)c=base*(.26+light*.26+gloss*2.+edge);if(k==17.)c+=base*edge*1.8+.01*fine;
 #ifdef AS_MADE
 if(k==13.)c*=1.-.79*spot(q.xz,vec2(.012,.008));
 #endif
 if(k==7.)c*=1.-plinth*.78*spot(max(abs(q.xz)-vec2(.134),0.),vec2(.044));
 if(k==0.)c*=1.-.58*spot(P.xz-stool,vec2(.29));
 if(k==3.){
   c*=.284+.24*(coarse-.5);
   c*=1.-.64*step(P.z,.25)*exp(-abs(P.y-.87)*8.)-.43*step(P.z,.15)*exp(-abs(P.y-1.62)*7.);
 }
 if(k<=2.){
   vec2 g=uv;
   float joint=1.,tone=1.;
   if(k==0.){
     g=mat2(.707,-.707,.707,.707)*uv/.082;
     vec2 grid=floor(g);
     float run=mod(grid.x+grid.y,12.);
     if(run>=6.){g=g.yx;run-=6.;}
     vec2 b=vec2((run+fract(g.x))/6.,fract(g.y));
     vec2 gap=min(b,1.-b)*vec2(6.,1.);
     joint=.25+.75*smoothstep(.004,.019,min(gap.x,gap.y));
     float hash=dot(floor(g-vec2(run,0.)),vec2(27.523,15.11));
     tone=.58+.79*fract(sin(hash)*934.);
     g=b.yx*vec2(.1,.52)+sin(hash);
   }else if(P.y<1.39)g=g.yx;
   float h=g.x*503.+1.63*sin(g.y*7.+g.x*48.)+.37*sin(168.*g.x);
   float grain=.94+(.12*sin(h)+.059*sin(h*2.19)+.07*sin(h*.234))*exp(-.21*fwidth(h))+.05*sin(h*.088);
   vec3 walnut=k==1.?vec3(.092,.047,.024):vec3(.061,.032,.018);
   if(k==0.)walnut=vec3(.191,.108,.061);
   c=.71*walnut*grain*joint*tone*(light*.65+.125)+vec3(.018,.014,.012)*(gloss+.54*edge)*grain+.0017*panel;
 }
 if(k==16.)c*=smoothstep(.013,.135,q.y)*.71+.014;
 if(k>=14.&&k<=16.)c*=vec3(.92,.814,.69);
 if(k==16.)c=mix(vec3(.011,.009,.009),c,smoothstep(.012,.049,q.y));
 if(k>=14.&&k<=16.){
    float power=k==14.?fill:k==15.?key:rear;
    float side=k==16.?q.x:q.z;
    float wrap=smoothstep(0.,.07,q.y)*(1.-.51*smoothstep(.082,.144,abs(side)));
    c=vec3(1.,.787,.578)*(.01+power*(.09+.91*wrap+.51*spot(vec2(side,q.y-.116),vec2(.079,.11))));
    if(k==16.)c=mix(vec3(.011,.009,.009),c,smoothstep(.009,.061,q.y));
 }
 if(k==7.&&n.y>.6)c+=vec3(.192,.134,.094)*(.44*key+.3*rear+.26*fill)*spot(q.xz,vec2(.302,.31))*contact();
 if(k==10.||k>=25.)c+=vec3(.065,.054,.045)*gloss+.013*panel*(.13+edge);
 if(k==4.){
   vec3 sweep=normalize(vec3(.74,.37,.13));
   float glint=pow(max(.0,dot(r,sweep)),32.)+pow(abs(dot(r,normalize(vec3(.81,-.45,.23)))),69.);
   c=c*vec3(.415,.372,.326)*(.37+3.*pow(abs(r.x),8.)+.7*fine)+vec3(.99,.682,.41)*glint*1.83;
 }
 if(k==7.)c*=.38+.17*fine;
 if(k==7.&&n.y>.56)c+=vec3(.24,.15,.089)*desk*spot(P.xz-vec2(1.28,.617),vec2(.153,.286))*contact();
 if(k==17.)c*=.42+.68*texture2D(hide,uv*6.).r;
 if(k==3.&&P.z>3.29)c+=vec3(.07,.039,.012)*windowLight*exp(-2.*abs(P.x-1.8));
 
 if(k==3.&&P.z<.04)c+=vec3(1.,.506,.17)*ceiling*.29*exp(-abs(1.355-P.y)*10.)*spot(vec2(P.x-1.8,0.),vec2(1.18,1.));
 if(k==8.)c*=.48;
 if(k==3.&&P.z<.045){c*=1.-.43*spot(P.xy-vec2(1.81,1.034),vec2(.254,.23))-.31*spot(P.xy-vec2(.866,1.215),vec2(.18,.291));}
 if(k==7.)c*=1.-.69*spot(P.xz-vec2(1.79,.846),vec2(.104,.128));
 if(k==7.)c+=vec3(.104,.049,.011)*desk*spot(P.xz-vec2(1.276,.548),vec2(.19,.17))*contact();
 if(k==13.)c+=vec3(.07,.046,.031)*spot(q.xz,vec2(.07,.048));
 if(k==13.){
   vec4 p=reflectPV*vec4(P,1.);
   vec2 uv=p.xy/p.w*.5+.5;
   float dist=length(q.xz);
   vec4 gold=textureLod(mirror,uv,clamp(72.*dist+2.,1.5,4.));
   c*=.145+.27*smoothstep(.001,.01,dist);c=mix(c,vec3(.011,.009,.009),smoothstep(.043,.14,dist));
   c+=vec3(.032,.024,.018)*spot(q.xz,vec2(.015,.021));
   c+=.56*pow(max(gold.rgb,vec3(0.)),vec3(2.1))*step(.0,p.w)*step(max(abs(uv.x-.5),abs(uv.y-.5)),.5);
 #ifdef AS_MADE
   c*=1.-.97*spot(q.xz-vec2(.0011,.0011),vec2(.005,.00245));
 #endif
 }
 if(k==7.)c*=1.-plinth*.45*spot(q.xz,vec2(.28,.35));
 if(k==17.)c+=vec3(.044,.006,.007)*abs(n.y)*fine;
 if(k==24.)c*=.58;
 if(k==8.)c*=.68+.146*sin(47.*P.z)*sin(32.*P.y)+.36*coarse;
 if(k==0.)c+=vec3(.023,.013,.007)*spot(P.xz-stool,vec2(.96,.73))*(1.-.89*spot(P.xz-stool,vec2(.21)));
 if(k==13.&&length(cameraPosition-vec3(1.8,.893,.48))>.38)c+=.043*(fill+rear+key)*spot(q.xz,vec2(.1,.081))*smoothstep(.023,.094,length(q.xz));
 c*=ao;
 c*=mix(vec3(1.),sunTint,k==15.||k==21.?1.:.4*spot(q.xz,vec2(.3)));
 if(k!=8.&&k!=11.&&(k<14.||k>16.)&&k!=21.&&k!=22.)c=studioLamps(c,pigment,n);
 gl_FragColor=vec4(max(c,0.),1.);
 }`})
}
