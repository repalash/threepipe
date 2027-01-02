// The materials of the Mediterranean Villa: from the set kit of Light Studio (README.md, Walk-in studios)
import {lampGLSL} from './lamps.js'
export const villaShader=`${lampGLSL}
varying vec2 U;
uniform sampler2D oak,cement,depthTex,silkDepth,veilDepth,subjectDepth,hud,displayTex;
uniform mat4 sunPV,subjectPV;uniform vec3 L,col;uniform float kind,lamp,overhead,linenAmount,diffuser,staging,bounceStrength;
float sq(vec2 x){return dot(x,x);}
float spot(vec2 x,vec2 y){return exp(-sq(x/y));}
vec3 horizon(vec3 d){
 float h=d.y+.01;
 float island=.056*exp(-pow(abs(d.x-.012)*8.,2.))+.043*exp(-pow(abs(d.x-.51)*6.,2.))+.0025*sin(94.*d.x)+.001*sin(183.*d.x);
 if(h>max(0.,island))return mix(vec3(1.52,1.83,2.31),vec3(.36,.86,2.03),smoothstep(.0,.34,h));
 if(h>0.){
   float slope=texture2D(cement,d.xy*vec2(13.,3.)+vec2(h*.95,0.)).r;
   float rock=texture2D(cement,d.xy*vec2(42.,16.)).r;
   return mix(vec3(.27,.45,.74),vec3(.59,.68,.84),clamp(.39+(slope-.5)*4.1+(rock-.5)*1.81,0.,1.));
 }
 vec2 w=vec2(atan(d.x,-d.z)*7.,6.*log(.139-h));
 float bend=texture2D(cement,w*.26).x;
 w+=vec2(.52*(bend-.5),.044*sin(3.23*w.x)+.043*(bend-.5));
 float rip=texture2D(cement,w*vec2(.37,1.32)).g;
 float glitter=texture2D(cement,w*vec2(1.1,2.21)+.024*rip).g;
 float crest=texture2D(cement,w*vec2(.16,.6)).g;
 float spark=fract(sin(dot(floor(w*vec2(17.,35.)),vec2(42.35,18.67)))*12321.);
 return vec3(.061,.242,.523)*max(.35,1.+(rip-.5)*3.+(crest-.5)*2.)+.18*exp(h*19.)+.84*smoothstep(.63,.725,glitter+.68*(rip-.5)+.138*spark);
}
uniform sampler2D footprint,villaBounce;
vec4 atlas(vec3 s,float lobe,float page){
 vec2 uv=vec2((s.x+22.*lobe)/132.,(s.y+12.*floor(s.z)+336.*page)/1008.);
 vec4 v=mix(texture2D(villaBounce,uv),texture2D(villaBounce,uv+vec2(0.,12./1008.)),fract(s.z));
 return v*v;
}
vec3 gather(vec3 s,float k,vec3 az,vec3 el){
 vec4 a=atlas(s,k,0.),b=atlas(s,k,1.),c=atlas(s,k,2.);
 return vec3(dot(az,mat3(a.xyz,vec3(a.w,b.xy),vec3(b.zw,c.x))*el),c.yz);
}
vec3 field(vec3 n){
 vec3 s=clamp((P+n*.128)*vec3(22./9.,12./4.8,28./12.),vec3(.5),vec3(21.5,11.5,27.49));s.z-=.5;
 float h=degrees(asin(L.y)),z=clamp(degrees(atan(-L.x,-L.z))/48.,-1.,1.);
 vec3 az=vec3(max(0.,-z),1.-abs(z),max(z,0.));
 float e=clamp((h-17.)/(h<17.?9.:25.),-1.,1.);
 vec3 el=vec3(max(0.,-e),1.-abs(e),max(e,0.));
 vec3 w=n*n,j=step(n,vec3(0.)),b=vec3(0.);
 if(w.x>.001)b+=w.x*gather(s,j.x,az,el);
 if(w.y>.001)b+=w.y*gather(s,j.y+2.,az,el);
 if(w.z>.001)b+=w.z*gather(s,j.z+4.,az,el);
 return b;
}
float ground(){
 vec2 u=P.xz/vec2(9.,12.);
 return exp(-3.43*textureLod(footprint,u,1.1).r-3.4*textureLod(footprint,u,3.63).g-1.56*textureLod(footprint,u,5.91).b);
}
float visibility(vec3 n){
 vec3 q=(sunPV*vec4(P+.012*n,1.)).xyz*.5+.5;
 vec3 b=(subjectPV*vec4(P+.00085*n,1.)).xyz*.5+.5;
 float shadow=0.;
 float spread=clamp(.00073+.00043*max(0.,P.z),.00079,.004);
 for(int j=0;j<24;j++){
  float t=float(j)*2.39996;
  shadow+=step(q.z-.00055,texture2D(depthTex,q.xy+spread*sqrt((float(j)+.5)/24.)*vec2(sin(t),cos(t))).x);
 }
 shadow*=1./24.;
 #ifdef AS_MADE
 if(kind==7.||kind==11.)shadow*=step(b.z-.0011,texture2D(subjectDepth,b.xy).x);
 #else
 // The product in the sun, on the plinth or on the floor, with the soft edge of a sun
 if(all(lessThan(abs(b-.5),vec3(.5)))){
  float open=0.;
  for(int j=0;j<16;j++){
   float t=float(j)*2.39996+lampHash(floor(gl_FragCoord.xy)+seed)*6.283;
   open+=step(b.z-.0011,texture2D(subjectDepth,b.xy+.0035*sqrt((float(j)+.5)/16.)*vec2(sin(t),cos(t))).x)/16.;
  }
  shadow*=open;
 }
 #endif
 if(kind!=8.)shadow*=1.-.72*diffuser*step(texture2D(silkDepth,q.xy).x+.00043,q.z);
 if(kind!=26.)shadow*=1.-.83*linenAmount*step(texture2D(veilDepth,q.xy).x+.00043,q.z);
 return shadow;
}
void main(){
 vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.),v=normalize(cameraPosition-P),r=reflect(-v,n);
 if(kind==24.){gl_FragColor=vec4(horizon(-v),1.);return;}
 if(kind==9.){vec4 h=texture2D(hud,U);gl_FragColor=vec4(mix(texture2D(displayTex,U).rgb,h.rgb,h.a),1.);return;}
 if(kind==6.){gl_FragColor=vec4(vec3(6.,3.,.88)*lamp,1.);return;}
 float d=max(0.,dot(n,L)),direct=overhead*visibility(n);
 vec3 b=field(n);
 vec3 indirect=bounceStrength*(vec3(.16,.134,.107)+b.x*vec3(5.6,4.65,3.68)*overhead+b.y*vec3(.77,.89,1.05)+b.z*vec3(1.82,1.62,1.47));
 indirect+=vec3(.056,.049,.041);
 if(P.z<-.48)indirect=vec3(.43,.51,.64)*(.76+.21*n.y);
 vec3 base=col;
 float grain=texture2D(cement,U*1.46).g,wide=texture2D(cement,U*.51).r,fine=texture2D(cement,U*8.1).r;
 float rock=max(.42,1.+2.38*(grain-.5)+1.63*(wide-.5)+1.04*(fine-.5));
 if(kind==22.)base*=mix(1.,rock,.73);
 if(kind==23.){
   vec2 grid=vec2(P.x-.5*mod(floor(1.5*P.z),2.),P.z*1.5);
   vec2 e=abs(fract(grid)-.5)*vec2(1.,.6667);
   float edge=min(e.x,.33333-e.y);
   float hue=fract(23.381*sin(dot(floor(grid+vec2(.5,0.)),vec2(34.81,64.91))));
   float pores=texture2D(cement,P.xz*vec2(5.3,11.)+.56*hue).r;
   float stria=texture2D(cement,P.xz*vec2(.34,2.2)+.31*grain+hue).g;
   base*=mix(vec3(.81,.79,.78),vec3(1.07,1.05,1.01),hue)*(.81+.19*smoothstep(.0,.013+min(.015,fwidth(edge)),edge))*(.81+.37*stria-.37*(1.-smoothstep(.32,.396,pores)));
 }
 if(kind==31.)base=vec3(.104,.073,.041)*(.29+1.47*grain)*max(.19,1.+3.5*(texture2D(oak,U*vec2(13.,1.41)).r-.54));
 if(kind==27.)base*=clamp(.84+2.96*(fine-.49)+.06*cos(P.y*215.+14.*wide)+.9*smoothstep(.54,.635,grain+.53*(fine-.5)),.52,1.78);
 if(kind==26.)base*=.73+.34*grain;
 if(kind==23.||kind==7.){
  float pits=texture2D(cement,U*vec2(4.5,8.)).r;
  base*=.81+.183*smoothstep(.404,.49,pits)+.072*sin(16.*P.z+grain*10.8)+.63*(fine-.52);
 }
 if(kind==23.||kind==7.||kind==27.||kind==28.){
  vec2 tile=floor(vec2(P.x-.5*mod(floor(P.z*1.5),2.),P.z*1.5));
  float streak=texture2D(cement,U*vec2(1.9,5.2)+.09*wide).r;
  base*=rock*(.68+.56*streak+.106*fract(sin(dot(tile,vec2(43.,81.)))*9281.));
 }
 if(kind==25.){
  vec2 plank=P.y>4.?vec2(P.x,P.z+P.y):P.z>11.?P.yx:P.x>8.?vec2(P.z,P.x+P.y):vec2(P.x,P.z+P.y);
  float y=plank.y+.015*sin(4.5*plank.x+plank.y*18.)+.01*fine;
  float split=abs(fract(13.*y+sin(plank.x+5.*y)*.59)-.5);
  float fissure=(1.-smoothstep(.012,.05+fwidth(y)*3.,split))*smoothstep(.498,.58,grain);
  float wood=texture2D(oak,vec2(plank.x*.38,y*1.31)).r;
  base*=rock*max(.089,1.+(wood-.57)*2.36-.72*fissure+.21*sin(y*324.+wood*5.)+.67*(fine-.5));
 }
 if(kind==29.)base*=.37+.97*abs(n.y)+.38*grain;
 if(kind==30.)base*=.02+1.12*fine+.78*grain+.043*sin(P.y*941.)*sin(P.z*712.);
 float edge=pow(max(.001,1.-abs(dot(n,v))),3.);
 vec3 sun=vec3(4.43,3.73,3.07)*sunTint;
 vec3 c=base*(indirect+direct*d*sun);
 if(kind==8.||kind==26.){
  c=base*(indirect+.14+(.18+.72*abs(n.z))*(.41+direct*.53*abs(dot(n,L))))*(.67+.65*fine);
 }
 if(kind==29.){
   float sky=.24+.76*smoothstep(-.69,.95,n.y);
   vec3 leaf=mix(vec3(.082,.093,.036),vec3(.364,.387,.239),sky);
   c=leaf*(.36+.33*sky+direct*(.41+1.33*abs(dot(n,L))))*(.38+grain);
   c+=vec3(.198,.24,.221)*pow(1.-abs(dot(v,n)),5.)*(.28+direct);
 }
 if(kind==26.){
   float fold=.56+.44*abs(n.z);
   float wrap=abs(dot(L,n));
   c+=vec3(1.,.94,.78)*overhead*fold*(.155+direct*(.51+wrap*1.13))*(.64+.66*fine);
 }
 if(kind==23.){
   vec3 a=P+max(0.,P.z)/max(.02,-r.z)*r;
   float x=mod(a.x-.18,2.88)-1.44;
   float opening=(1.-smoothstep(1.08,1.46,length(vec2(x,max(0.,a.y-2.62))))) * step(0.,a.x)*step(a.x,9.)*step(.01,-r.z);
   c+=overhead*vec3(.27,.254,.23)*pow(max(0.,dot(r,L)),16.)*(.24+direct);
   c+=vec3(.19,.21,.24)*opening*(.35+.97*edge)*(.24+grain);
  }
  if(kind==30.)c*=.62+.38*smoothstep(.475,.74,P.y)+.14*n.y+.2*abs(n.z);
  if(kind==30.||kind==27.)c+=.056*pow(abs(dot(n,normalize(vec3(.7,.43,-.35)))),5.);
 if(kind==10.||kind==18.||kind==16.||kind==17.){
  float band=pow(abs(r.x),12.)+.44*pow(max(0.,r.y),5.)+pow(max(0.,-r.z),16.);
  c+=vec3(1.,.94,.82)*(band+.49*edge+4.*direct*pow(max(0.,dot(r,L)),76.))*(kind==10.?1.05:kind==17.?.36:.049);
 }
 if(kind==11.)c=vec3(1.,.211,.006)*(.113+.19*indirect.x+overhead*(.164+2.5*edge+1.42*pow(abs(r.x),16.)))+c*.21;
 vec3 delta=vec3(8.44,1.274,7.56)-P;
 c+=base*lamp*staging*vec3(.39,.16,.048)*max(0.,dot(n,normalize(delta)))/(.091+dot(delta,delta));
 if(P.y<.008&&P.z>0.)c*=ground();
 if(kind==22.&&P.x<.05&&abs(P.z-6.45)<1.78)c*=.53+.47*smoothstep(.4,1.48,P.y);
 if(kind==25.&&P.x<2.15&&P.y<.38)c*=.69+2.1*abs(.50-grain);
 if(kind==28.)c*=.74+.38*grain;
 #ifdef AS_MADE
 if(kind==7.&&n.y>.6)c*=1.-.51*spot(P.xz-vec2(4.5,2.7),vec2(.048));
 #endif
 float corner=min(min(abs(P.x),abs(P.x-9.)),abs(P.z-12.));
 c*=1.-.24*exp(-6.*max(0.,4.8-P.y))*(1.-abs(n.y))-.23*exp(-8.*max(P.y,0.))*(1.-abs(n.y))-.21*exp(-7.*corner)*abs(n.y);
 c=studioLamps(c,base,n);
 gl_FragColor=vec4(c,kind==26.?.54+.44*linenAmount:1.);
}`
