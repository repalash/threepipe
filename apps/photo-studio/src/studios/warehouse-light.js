// The materials of the Creative Warehouse: from the set kit of Light Studio (README.md, Walk-in studios)
import * as T from 'threepipe'
import {lampGLSL} from './lamps.js'
const keys='floor brick steel wood window sky stone red slat bulb paper teal orange blue yellow chrome black neon1 neon2 case tape leather leaf white rim face dial grille peg tool lens ledger ply pine print'.split(' ')
const vertexShader=`varying vec3 P,N,O;varying vec2 U;attribute vec3 own;
void main(){vec4 p=modelMatrix*vec4(position,1.);P=p.xyz;O=own;U=uv;
 N=transpose(inverse(mat3(modelMatrix)))*normal;gl_Position=projectionMatrix*viewMatrix*p;}`
const fragmentShader=`${lampGLSL}
varying vec3 O;varying vec2 U;uniform vec3 L;
uniform sampler2D brick,wood,rough;
uniform sampler2D mirror;uniform float reflected;uniform mat4 reflectPV;uniform float spin;uniform float key,fill,k,shelf,readLamp;
uniform vec3 pink,bolt,rings;
float sq(float x){return x*x;}
float grit(vec2 p){return texture2D(rough,p).r-.5;}
float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
const vec3 warm=vec3(1.,.56,.26),day=vec3(.89,.921,1.);
uniform vec3 neon0,neon1;
uniform mat4 sunPV;
uniform sampler2D shadow,contact,indirect;
float point(vec3 v,float w){return exp(-dot(v,v)/(w*w));}
float distSegment(vec2 x,vec2 a,vec2 b){
 vec2 d=b-a;return length(x-a-d*clamp(dot(x-a,d)/dot(d,d),0.,1.));
}
float signDist(vec2 x){
 const vec2 shape[8]=vec2[8](vec2(.19,.742),vec2(-.065,.66),vec2(-.369,-.04),vec2(-.056,.04),vec2(-.229,-.68),vec2(.356,.183),vec2(.063,.11),vec2(.19,.742));
 float d=1.;
 for(int j=0;j<7;j++)d=min(d,distSegment(x,shape[j],shape[j+1]));
 return d;
}
vec3 bounce(vec3 p){
 vec3 t=clamp((p+vec3(7.,0.,8.))*vec3(32./14.,15./6.,36./16.),vec3(.5),vec3(31.5,14.5,35.5));
 vec2 uv=vec2(t.x,t.z+36.*floor(t.y-.5))/vec2(32.,540.);
 vec4 w=.2713*mix(texture2D(indirect,uv),texture2D(indirect,uv+vec2(0.,1./15.)),fract(t.y-.5));
 return day*w.x*key+warm*w.y*fill+(bolt*w.z+rings*w.w)*shelf;
}
float shadowAt(vec3 p){
 vec3 u=(sunPV*vec4(p,1.)).xyz*.5+.5;
 float s=0.;
 for(int j=0;j<12;j++){
  float a=float(j)*2.4;
  float d=texture2D(shadow,u.xy+vec2(cos(a),sin(a))*(.00032*sqrt(float(j)))).r;
  s+=smoothstep(-.00023,.00014,d-u.z+.00019);
 }
 return s/12.;
}
void main(){
 if(reflected>.5&&(k==0.||P.y<.004))discard;
 vec3 n=normalize(N),v=normalize(cameraPosition-P);if(dot(v,n)<0.)n=-n;
 vec2 localXZ=mat2(cos(spin),sin(spin),-sin(spin),cos(spin))*P.xz;
 vec3 r=reflect(-v,n);float f=pow(max(0.,1.-dot(v,n)),4.);
 vec2 uv=abs(n.y)>.65?P.xz:vec2(P.x+P.z,P.y);
 float dirt=grit(uv*.327)+.53*grit(uv*1.22),sn=hash(floor(uv*1789.))-.5;
 vec3 a=vec3(.102,.077,.068);
 if(k==0.)a*=.32*clamp(.934+4.*dirt+.171*sn,.43,1.84);
 if(k==1.){
   vec3 base=texture2D(brick,uv*.309).rgb;
   float mortar=smoothstep(.64,.82,base.g);
   a=pow(base,vec3(1.91))*mix(vec3(1.28,.48,.31),vec3(1.44,1.32,1.16),mortar);
   float peel=smoothstep(.064,.126,grit(uv*.134)+.64*grit(uv*.87)+.021*sn);
   a=mix(a,vec3(.55,.47,.38),peel*.49)*clamp(.91+4.*dirt,.4,1.56);
 }
 if(k==32.||k==33.)a=pow(texture2D(wood,uv.yx*vec2(.47,.83)).rgb,vec3(1.33))*vec3(1.52,1.06,.78);
 if(k==34.)a=texture2D(brick,U*.26+vec2(floor(P.z*3.)*.43)).rgb*mix(vec3(.046,.16,.24)*(.12+.78*hash(vec2(floor(P.z*3.),1.))),vec3(1.32,.224,.087)*(.06+.94*hash(vec2(floor(P.z*3.),1.))),smoothstep(.34,.38,U.y+sin(U.x*7.)*.088));
 if(k==2.)a=vec3(.026,.027,.032)*(1.+dirt*3.);
 if(k==3.)a=pow(texture2D(wood,uv*.418).rgb,vec3(2.3))*vec3(.56,.44,.32);
 if(k==7.)a=vec3(.32,.011,.001);
 if(k==8.)a=vec3(.091,.082,.073);
 if(k==10.)a=pink;
 if(k==11.)a=vec3(.001,.374,.382);
 if(k==12.)a=vec3(1.29,.112,.003);
 if(k==13.)a=vec3(.006,.076,.584);
 if(k==14.)a=vec3(1.,.455,.003);
 if(k==15.||k==26.)a=vec3(.56,.594,.634);
 if(k==16.||k==19.||k==25.||k==27.||k==30.)a=vec3(.018,.016,.017);
 if(k==20.)a=vec3(.91,.658,.254);
 if(k==21.)a=vec3(.243,.085,.016);
 if(k==22.)a=vec3(.074,.155,.013);
 if(k==23.)a=vec3(.86,.776,.6);
 if(k==24.||k==28.)a=vec3(.633,.337,.112)*(.4+texture2D(wood,uv).rgb);
 if(k==29.)a=vec3(.095,.144,.111);
 if(k==31.)a=vec3(.126,.056,.031);
 float facing=max(0.,dot(n,L));
 float sun=facing>.02?shadowAt(P+n*.023)*facing*pastProduct(P,n):0.;
 vec3 left=neon0+vec3(0.,1.57,.114)-P,right=neon1+vec3(0.,1.61,.114)-P;
 vec3 spill=(bolt/(.24+dot(left,left))+rings/(.24+dot(right,right)))*shelf;
 vec3 soft=day*sunTint*key*(.049+.292*max(0.,dot(n,normalize(vec3(-1.,.67,.39))))+.086*max(n.y,0.));
 vec3 pend=vec3(0.);
 for(int i=0;i<3;i++){
  float z=i==0?-5.:i==1?.91:5.16;
  vec3 d=vec3(clamp(floor(P.x/3.75+.5),-1.,1.)*3.75,3.56,z)-P;
  pend+=warm*max(0.,dot(n,normalize(d)))*2.6/(.48+dot(d,d));
 }
 float spot=0.;
 for(int i=0;i<2;i++){
  vec3 o=vec3(i==0?-2.99:2.99,1.957,.635);
  vec3 d=o-P;
  float cone=smoothstep(.58,.92,dot(normalize(d),normalize(o-vec3(0.,1.021,-.34))));
  spot+=cone*(.23+.77*max(0.,dot(n,normalize(d))))*8./(.81+dot(d,d));
 }
 vec3 light=soft+vec3(1.,.907,.738)*sunTint*key*sun*6.42+pend*fill*.677+bounce(P+n*.14)*.367+spill*.108+vec3(1.,.869,.746)*spot*readLamp;
 float ao=1.;
 if(k==0.||k==10.&&P.y<.015&&P.z>-.77){
  vec2 map=P.xz/vec2(14.,16.)+.5;
  ao*=exp(-4.*textureLod(contact,map,.9).r-2.7*textureLod(contact,map,3.3).g-1.89*textureLod(contact,map,5.1).b);
  ao*=mix(1.,.18+.82*smoothstep(.367,.61,length(P.xz)),plinth);
 }
 if(k==1.)ao*=.39+.61*smoothstep(0.,.62,P.y);
 #ifdef AS_MADE
 if(k==10.&&P.y>.86&&P.y<.884)ao*=1.-.89*point(vec3(P.x*.48,0.,P.z),.143);
 #endif
 if(k==11.||k==12.){
   float d=k==11.?signDist(O.xy-vec2(0.,.11)):min(abs(length(O.xy-vec2(0.,.15))-.422),abs(length(O.xy-vec2(0.,.15))-.565));
   light+=shelf*(k==11.?bolt:rings)*.22*exp(-6.*d);
 }
 if(k==10.){
  light+=vec3(.91,.72,.56)*readLamp*(.51+1.13*exp(-.71*sq(P.y-.95)-.81*sq(P.x+.86)));
  if(length(P.xz)<.399&&P.y<.881&&abs(n.y)<.4)light*=.29+.71*max(0.,dot(n,normalize(vec3(-.82,.61,.277))));
 }
 if(k==0.||k==10.&&P.y<.015&&P.z>-.77){
  float d=distSegment(P.xz,vec2(0.),vec2(1.47,-.47));
  ao*=mix(1.,.24+.76*smoothstep(.27,.539,d),plinth);
  ao*=.25+.75*smoothstep(.14,.86,min(7.-abs(P.x),8.-abs(P.z)));
 }
 if(k==0.)light+=spill*.82;
 if(k==28.)light*=.46+.12*sin(P.x);
 vec3 c=a*light*ao;
 if(k==11.||k==12.){
  float d=k==11.?signDist(O.xy-vec2(0.,.11)):abs(abs(length(O.xy-vec2(0.,.15))-.494)-.072);
  c+=(k==11.?bolt:rings)*shelf*(exp(-23.*d)*1.89+.061*exp(-5.*d));
 }
 if(k==5.)c=day*key*4.;
 if(k==4.){
  vec2 xy=(P.zy-v.zy*6./max(v.x,.11));
  vec2 pane=abs(fract(xy/vec2(1.38,2.6))-.5);
  float wall=step(2.3+1.47*sin(xy.x*.23),xy.y);
  vec3 b=pow(texture2D(brick,xy*.26).rgb,vec3(1.58))*.47;
  if(pane.x<.281&&pane.y<.327)b=vec3(.119,.178,.191);
  vec3 t=mix(b,vec3(1.76,1.91,2.17),wall);
  float leaf=grit(xy*.104)+.94*grit(xy*.476)+grit(xy*1.112)+.057*cos(xy.x*1.57);
  t=mix(t,vec3(.127,.209,.038),smoothstep(.059,.125,leaf-.01*abs(xy.y)));
  c=(t+.231)*key*3.72;
 }
 if(k==9.)c=vec3(1.,.482,.105)*(P.y<2.4?readLamp:fill)*9.;
 if(k==24.&&abs(P.y-1.957)<.16&&abs(P.x)>2.75&&abs(P.x)<3.58)c+=warm*readLamp;
 if(k==3.&&P.y>4.)c*=.45;
 if(k==1.)c*=.51+.3*grit(uv*.284);
 if(k==0.)c*=clamp(.89+4.*dirt+sn*.176,.49,1.38);
 if(k==0.)c+=.013*key*smoothstep(.04,.11,grit(P.xz*.37)+.81*grit(P.xz*3.1));
 if(k==1.)c+=.098*key*max(0.,n.x+.4)*smoothstep(.071,.169,grit(uv*.174)+grit(uv*1.6));
 if(k==15.)c+=.183*key*pow(max(.0,n.y),4.);
 if(k==17.||k==18.)c+=shelf*vec3(.97,.872,.787)*1.04;
 if(k==9.&&P.y<2.4)c*=.56+.44*sin(329.*length(O.xz));
 if(k==14.&&P.y<1.25&&length(P.xz)<.369){
  float nick=grit(O.xy*35.)+sn*.094;
  if(P.y<.926||abs(localXZ.x)>.243)c=mix(c,vec3(.031,.021,.014),smoothstep(.09,.139,nick)*.89);
  c+=key*vec3(1.,.92,.73)*exp(-sq((P.y-1.171)*1650.))*smoothstep(.7,.86,n.z);
 }
 if(k==27.)c*=.664+.247*max(.0,O.z/.11);
 if(k==25.)c*=.53;
 if(k==2.||k==19.)c*=.57;
 if(k==10.&&P.z<-.4&&P.y>.0045){
  float beam=exp(-sq((P.x+.61)*1.36)-sq((P.y-1.04)*1.42))+.73*exp(-sq((P.x-.89)*1.6)-sq((P.y-1.32)*1.38));
  c=mix(c, pink*(.58*key+.24*fill+readLamp*(.11+1.8*beam)+.49*sun)+readLamp*vec3(.167,.028,.009)*beam,smoothstep(.46,.9,-P.z)*.81);
 }
 if(k==10.&&P.y>.875&&P.y<.889&&length(P.xz)<.403)c+=.081*day*pow(f,.48)*key;
 if(k==26.)c*=.91+.057*sn;
 
 if(k==17.)c=(bolt+.077)*shelf*12.;
 if(k==18.)c=(rings+.069)*shelf*12.;
 // The ceiling rails, glowing strips and two wall signs give specular cues at product scale.
 float ridges=pow(max(0.,cos(atan(r.z,r.x)*10.)),17.);
 float top=exp(-sq((r.y-.56)*27.))*smoothstep(-.6,.7,r.z);
 float side=exp(-sq((r.x+.91)*31.))*smoothstep(-.38,.72,r.z);
 vec3 highlight=day*key*(1.82*top+1.24*side+.19*pow(max(0.,r.y),4.)+.08*f);
 highlight+=shelf*(bolt*point(r-normalize(left),.32)+rings*point(r-normalize(right),.31))*1.15;
 highlight+=readLamp*warm*point(r-normalize(vec3(-.73,.27,.641)),.107)*2.99;
 if(k==0.&&reflected<.5){
  vec4 clip=reflectPV*vec4(P,1.);
  vec2 m=clip.xy/clip.w*.5+.5;
  vec2 noise=vec2(dirt+sn*.037,grit(uv*.792)+sn*.041)*.113;
  vec3 sampleCol=textureLod(mirror,m+noise,2.26+4.7*dirt).rgb;
  vec3 reflectedLight=pow(sampleCol,vec3(3.3));
  float sat=max(sampleCol.r,max(sampleCol.g,sampleCol.b))-min(sampleCol.r,min(sampleCol.g,sampleCol.b));
  float wet=clamp(.72+5.*dirt,.42,1.);
  c+=ao*wet*(.035+.21*f+1.03*sat)*reflectedLight;
  c+=ao*shelf*(bolt*exp(-sq((P.x-neon0.x)*1.6))+rings*exp(-sq((P.x-neon1.x)*1.6)))*.421*exp(-sq((P.z-1.)*.6));
 }
 if(k==14.){
  c*=vec3(2.45,.796,.374);
  c+=highlight*(.54+.46*f)+vec3(.042,.016,.002)*f;
  if(P.y<1.25&&P.y>.877&&length(P.xz)<.365){
   float rim=exp(-sq((length(vec2(localXZ.x,P.y)-vec2(-.12,1.039))-.119)*151.));
   c*=.99-.54*rim;
   c*=1.-.6*exp(-sq((length(vec2(localXZ.x,P.y)-vec2(.111,.991))-.052)*69.));
   c+=day*key*(top*2.35+.172*pow(max(0.,n.y),2.));
   c+=rings*shelf*.517*pow(max(0.,-r.x),24.);
   c+=bolt*shelf*.39*pow(max(0.,r.x),31.);
   c*=.44+.56*smoothstep(.893,1.03,P.y);
  }
 }
 if(k==15.){
  vec3 chrome=vec3(.77,.788,.823);
  c=c*.118+chrome*(.031+.48*ridges+.27*r.y*r.y+.13*step(0.,r.y))*key+highlight*1.67;
  c+=.21*pink*max(0.,-r.y)*readLamp;
 }
 if(k==26.){
  vec2 xy=O.xz;
  float radial=length(xy),a=atan(xy.y,xy.x);
  float spun=.291+.097*cos(a*4.)+.42*pow(abs(cos(2.*a-.31)),7.)+.151*sin(radial*4116.)+.035*sn;
  c=vec3(1.,.802,.758)*spun*(key+.29*readLamp)+highlight*.17;
 }
 if(k==27.){
  vec2 q=O.xz*142.;
  q.x+=.5*mod(floor(q.y),2.);
  vec2 z=fract(q)-.5;float hole=length(z);
  float x=clamp(fwidth(hole)*.64,.019,.147);
  c=(.342+.67*smoothstep(.34-x,.34+x,hole))*vec3(.029,.027,.034)*(key+readLamp*.22);
  c*=.19+.81*smoothstep(.299-x,.299+x,hole);
  c+=vec3(.077)*max(0.,z.y+.14)*exp(-sq((hole-.36)*25.))*key;
 }
 if(k==28.){
  c*=.47+.53*smoothstep(.109,.148,length(fract((P.xy+P.zy)*23.)-.5));
 }
 if(k==2.||k==16.||k==19.||k==25.||k==30.){
  c+=highlight*(k==25.||k==30.?.54:.115)+.028*day*f*key;
  if(k==16.||k==25.)c*=.52;
  if(k==19.||k==16.)c*=max(.2,.71+5.*dirt+sn*.52);
 }
 if(k==10.&&P.y>.87&&length(P.xz)<.395){
   c+=day*(.064*side+.16*f)*key;
   #ifdef AS_MADE
   if(n.y>.98){
    vec2 b=max(abs(localXZ)-vec2(.205,.051),0.);
    c*=.19+.81*smoothstep(.0,.071,length(b));
   }
   #endif
 }
 if(k==8.)c*=.28+.72*abs(n.z);
 if(k==0.){
  vec2 edge=abs(fract(P.xz/2.8+.47)-.5);
  c*=.57+.43*smoothstep(.0005,.0019,min(edge.x,edge.y));
 }
 // Practical lamp veiling and hot Fresnel lenses.
 for(int i=0;i<2;i++){
  vec3 q=vec3(i==0?-3.08:3.08,1.957,.789)-cameraPosition;
  if(length(P-cameraPosition)>length(q)-.27)c+=warm*readLamp*(.335*point(v+normalize(q),.027)+.021*point(v+normalize(q),.064));
 }
 if(k==4.)c*=1.41;
 if(k==9.)c*=vec3(2.3,1.42,.69);
 if(k==28.)c*=.58;
 if(k==32.||k==33.)c+=a*(k==32.?.47:1.46)*key;
 if(k==22.)c=a*(.49+light)*(1.2+.69*U.y+.34*sn)+vec3(.043,.09,.002)*key*(1.-smoothstep(.0,.04,abs(U.x-.5)));
 if(P.z>4.8&&P.y<4.25&&k!=0.)c+=a*key*(.38+max(0.,-n.z)*.4);
 if(P.x>3.86&&abs(P.z)<3.22&&P.y<3.35&&k!=0.)c+=a*(.127*key+fill*.319/(.34+sq(P.y-1.94)+sq(abs(P.z)-1.45)));
 
 if(k==19.||k==2.)c+=vec3(.165,.122,.086)*smoothstep(.117,.195,grit(uv*1.74)+.081*sn)*key;
 if(k!=4.&&k!=5.&&k!=9.&&k!=17.&&k!=18.)c=studioLamps(c,a,n);
 gl_FragColor=vec4(max(c,vec3(.00001)),1.);
}`
export async function surfaces(u,files){
 for(const [k,s] of Object.entries({wood:'oak.webp',brick:'brick.webp',rough:'cement.webp'})){
 const t=await new T.TextureLoader().loadAsync(files+s);t.wrapS=t.wrapT=T.MirroredRepeatWrapping;u[k]={value:t}
 }
 const data=new Uint8Array(await(await fetch(files+'room.bin')).arrayBuffer())
 const t=new T.DataTexture(data,32,540);t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;u.indirect={value:t}
 const cache={}
 return key=>cache[key]??=new T.ShaderMaterial({vertexShader,fragmentShader,side:T.DoubleSide,uniforms:{...u,k:{value:keys.indexOf(key)}}})
}
