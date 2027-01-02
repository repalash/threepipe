// The materials of the two stages: from the set kit of Light Studio (README.md, Walk-in studios)
import {lampGLSL} from './lamps.js'
// Real-time key occlusion, diffuse cards, broad strip reflections and localized contact terms.
export const kinds={wall:19,wallDark:19,cyc:1,slab:2,blackDeck:3,velvet:4,panel:5,bulb:6,stone:7,silk:8,lcd:9,metal:10,steel:20,trim:10,amber:11,ply:12,seat:13,warm:14,cool:15,optic:16,lens:16,bronze:17,iron:18,caseBox:18,body:18,shutter:21,coat:18}
export function studioShader(black,revised){return `${lampGLSL}
varying vec2 U;
uniform sampler2D cement,oak,mirror,depthTex,silkDepth,hud,displayTex,subjectDepth;
uniform mat4 mirrorPV,sunPV,subjectPV;
uniform vec3 col,L,silkPos,tripodPos,flagPos,cartPos;
uniform float ice,copper,kind,overhead,lamp,bounceStrength,linenAmount,staging,diffuser;
const float dark=${black?'1.':'0.'};
float sq(vec2 a){return dot(a,a);}
float spot(vec2 p,vec2 extent){return exp(-sq(p/extent));}
uniform sampler2D footprint;
float contactVisibility(vec2 world){
 vec2 uv=world/vec2(9.,12.);
 vec3 h=textureLod(footprint,uv,1.32).rgb;
 vec3 m=textureLod(footprint,uv,3.48).rgb;
 vec3 a=textureLod(footprint,uv,5.4).rgb;
 vec3 wide=textureLod(footprint,uv,6.46).rgb;
 return exp(-3.45*h.x-2.43*m.y-1.74*a.y-.87*wide.z);
}
void main(){
 vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.),v=normalize(cameraPosition-P),r=reflect(-v,n);
 float edge=pow(1.-max(0.,dot(n,v)),4.);
 if(kind==9.){vec4 h=texture2D(hud,U);gl_FragColor=vec4(mix(texture2D(displayTex,U).rgb*1.35,h.rgb,h.a),1.);return;}
 if(kind==5.||kind==14.||kind==15.||kind==6.){
  vec3 c=kind==6.?vec3(1.,.52,.17)*lamp:(kind==14.?copper*vec3(1.,.16,.012):kind==15.?ice*vec3(.028,.42,1.):overhead*vec3(1.,1.-dark*.13,1.-dark*.31));
  gl_FragColor=vec4(vec3(kind==14.||kind==15.?.015:.38)+c*(dark>.5&&kind==5.?1.76:6.8)*(.95+.08*texture2D(cement,U).g),1.);return;
 }
 vec3 key=vec3(4.5,3.58,3.25)-P;
 vec2 p=P.xz-vec2(4.5,2.7);
 vec3 q=(sunPV*vec4(P+.007*n,1.)).xyz*.5+.5;
 float shadow=0.,cloth=step(texture2D(silkDepth,q.xy).r+.0007,q.z);
 for(int i=0;i<12;i++){
  float a=float(i)*2.4;
  vec2 b=vec2(cos(a),sin(a))*.00187*sqrt(float(i));
  shadow+=step(texture2D(depthTex,q.xy+b).r+.0016,q.z)/12.;
 }
 #ifndef AS_MADE
 // The product below the softbox: a shadow as soft as a lamp of that size throws it
 if(underAt.w>0.&&n.y>.5&&abs(P.y-underAt.y)<.02)shadow=max(shadow,1.-lampShadow(7,P,n));
 #else
 if(kind==7.&&n.y>.9){
  vec3 u=(subjectPV*vec4(P+.002*n,1.)).xyz*.5+.5;
  shadow=max(shadow,step(texture2D(subjectDepth,u.xy).r+.001,u.z));
 }
 #endif
 float keyVis=(1.-.76*shadow)*(1.-.7*linenAmount*diffuser*cloth);
 float grain=texture2D(cement,P.xz*.34+P.y*.27).g;
 vec3 base=col;
 if(kind==2.)base*=.61+.81*grain+dark*.29*(grain-.47);
 if(kind==12.)base*=.48+.96*texture2D(oak,vec2(P.z*.92,P.y*1.03+P.x*.4)).g;
 if(kind==13.)base*=.68+.53*texture2D(cement,U*14.).g;
 if(kind==4.)base*=.74+.43*grain;
 if(kind==7.)base*=1.+1.8*dark;
 float amb=(.245+.12*n.y+.13*bounceStrength)*(1.-.77*dark);
 float soft=(.12+max(0.,dot(normalize(key),n)))*8./(2.+dot(key,key))+.515*max(0.,dot(n,L));
 float cove=kind==1.?1.29*exp(-.11*sq(p))+.26:0.;
 vec3 c=base*(amb+overhead*(.204+keyVis*(soft+cove))*(1.-.44*dark));
 if(kind==8.)c=base*(.36+overhead*mix(1.7,.29,dark))*(.82+.18*linenAmount);
 vec3 k=vec3(.426,1.34,8.91-1.9*dark)-P;
 c+=staging*lamp*base*vec3(1.,.56,.275)*.42*max(0.,dot(n,normalize(k)))*smoothstep(.24,.84,normalize(k).y)/(.052+dot(k,k));
 if(dark>0.){
  vec3 a=vec3(2.55,1.37,1.92)-P,b=vec3(6.45,1.37,1.92)-P;
  c+=(base+.12*edge)*(ice*vec3(.21,.53,1.)*max(0.,dot(n,normalize(a)))/(.28+dot(a,a))+copper*vec3(1.,.31,.09)*max(0.,dot(n,normalize(b)))/(.28+dot(b,b)))*4.;
 }
 if(dark>0.&&kind==4.)c*=vec3(.63,.59,.55);
 if(dark>0.&&kind==11.)c=c*.38+(.11+.9*edge)*vec3(1.,.43,.06);
 if(dark>0.&&kind==4.)c+=.0028*(1.+n.x)*vec3(1.,.72,.53)*overhead;
 if(dark>0.&&kind==2.)c+=vec3(.25,.164,.10)*overhead*grain*spot(P.xz-vec2(4.,7.),vec2(3.64,3.9));
 if(dark>0.&&kind==3.)c+=vec3(.135,.071,.018)*overhead*spot(p,vec2(.51,.43));
 if(kind>=10.||kind==4.){
  float strip=pow(max(0.,1.-abs(r.y-.33)),21.)+.54*pow(abs(r.x),17.)+pow(max(0.,dot(r,normalize(key))),38.);
  float spec=kind==10.?1.58:kind==11.?.82:kind==16.?.31:kind==17.?.9:kind==18.?.048:kind==4.?.006:.04;
  if(kind==11.)c=c*.47+vec3(.48,.114,.003)*(1.-dark*.64)*(.23+overhead*.65)*(1.-edge);
  c+=(kind==17.?vec3(1.,.72,.35):vec3(1.))*(.18+overhead)*spec*(strip+.25*edge);
 }
 if(dark>0.){
  // Broad fill on the shooting lane and the aluminium rim of the camera rig.
  vec2 delta=P.xz-tripodPos.xz;
  if(kind==3.)c+=overhead*vec3(.056,.042,.031)*spot(delta,vec2(1.72,1.16))*(.66+grain);
  if(kind==2.)c+=vec3(1.,.56,.21)*lamp*.24*spot(P.xz-vec2(1.02,6.75),vec2(.96,1.84));
  if(kind==18.||kind==16.||kind==0.){
   float highlight=pow(abs(r.x),6.)+.15*edge+.11*max(0.,n.y);
   c+=overhead*vec3(.205,.17,.134)*highlight*spot(delta,vec2(.6,.57));
  }
  if(kind==7.)c+=.07*overhead*vec3(1.,.81,.57)*max(n.y,0.);
 }
 if(${revised?'true':'false'}){
  // Projected area and inverse distance reduce the contribution near the ends of the cove.
  float keyArea=1.32*max(.025,dot(n,normalize(key)))*max(.03,normalize(key).y)/(1.+.096*dot(key,key));
  float plaster=texture2D(cement,U*1.1).g;
  float fleck=texture2D(cement,U*14.).r;
  float atten=.52+.38*overhead;
  if(kind==1.){
   float floorN=max(n.y,0.);
   float pool=exp(-.075*sq(p));
   float bend=4.*floorN*(1.-floorN);
   float field=.22+.18*bounceStrength+(.23+.36*max(n.z,0.))*pool+.135*floorN;
   field+=keyVis*(.67*keyArea+.28*pool*floorN);
   field-=.188*bend+.056*exp(-sq((P.xz-vec2(1.38))/1.5));
   c=base*max(.12,field)*(.95+.074*plaster+.019*fleck)*(.32+.68*overhead);
  }else if(kind==7.){
   c=base*(.28+.15*bounceStrength+overhead*keyVis*(keyArea+.5*max(0.,dot(n,L))))*(.86+.25*plaster+.09*fleck);
  }else if(kind==19.||kind==2.){
   vec2 tile=kind==2.?P.xz:vec2(abs(n.x)>.5?P.z:P.x,P.y);
   float aggregate=texture2D(cement,tile*.58).g;
   float cloud=texture2D(cement,tile*.163).r;
   float worn=max(.41,.95+2.15*(aggregate-.49)+1.22*(cloud-.49)+.38*(fleck-.5));
   float dirt=exp(-max(P.y,0.)*6.)*(1.-abs(n.y));
   float lighting=.31+.16*bounceStrength+overhead*(.18+.39*max(n.y,0.)+keyVis*(keyArea+.22*max(0.,dot(n,L))));
   c=col*lighting*mix(.48+.92*plaster,worn,kind==2.?1.:.62)*(1.-.35*dirt);
   c*=1.-.24*exp(-max(0.,4.65-P.y)*1.9);
  }else if(kind==20.||kind==10.||kind==21.){
   float metal=kind==10.?1.:.45;
   float bands=.065+.19*abs(n.y)+.31*pow(abs(r.y),7.)+.68*pow(max(0.,dot(r,normalize(key))),12.);
   bands+=.34*pow(max(0.,1.-abs(r.y-.14)),19.)+.24*edge;
   float wear=.72+.37*plaster+.22*fleck;
   bands+=.13*pow(.5+.5*sin(P.y*535.+36.*plaster),4.)+.14*(plaster-.45);
   c=(col*(.18+bands)*wear+metal*vec3(.79,.84,.91)*bands*bands*.48)*atten;
   if(kind==10.)c*=2.28;
   if(kind==21.)c*=1.-.24*exp(-abs(P.y)*1.87);
  }else if(kind==8.)c*=.59;
  if(P.y>4.11)c*=1.-.61*spot(P.xz-vec2(4.5,3.25),vec2(2.,1.49));
 }
 // The hanging key and work lamp have different colour temperatures.
 if(dark>.5){
  vec3 tungsten=vec3(1.,.43,.115);
  vec3 pool=vec3(.49,1.34,7.01)-P;
  float lamps=lamp*staging/(.23+dot(pool,pool));
  float reach=spot(P.xz-vec2(4.56,5.76),vec2(4.62,4.78));
  vec3 a=vec3(2.55,clamp(P.y,.34,2.14),1.91)-P,b=vec3(6.45,clamp(P.y,.34,2.14),1.91)-P;
  vec3 blue=ice*vec3(.14,.58,1.),gold=copper*vec3(1.,.34,.054);
  vec3 spill=blue*(.045+max(0.,dot(n,normalize(a))))/(.42+dot(a,a))+gold*(.045+max(0.,dot(n,normalize(b))))/(.42+dot(b,b));
  if(kind==4.){
    float velvet=.42+.58*smoothstep(-.88,.98,n.x*.94+n.z*.31);
    float fuzz=pow(1.-abs(dot(n,v)),2.)*.013;
    c=vec3(1.,.834,.67)*(.0018+overhead*(.012*velvet*velvet+.001+fuzz)*(.34+.66*spot(vec2(P.x-4.5,P.y-2.1),vec2(5.,2.62))))*(.64+.68*texture2D(cement,U*1.1).g);
    c+=.21*spill*(.16+velvet);
  }else if(kind==2.){
    c*=vec3(.31,.297,.284);
    c+=overhead*vec3(.31,.266,.245)*reach*max(.06,grain*2.31-.65)*keyVis;
    c+=.43*spill;
  }else if(kind==3.){
    c=vec3(.009,.007,.006)+overhead*vec3(.06,.036,.02)*spot(p,vec2(1.23,1.25))*(.17+grain)+.061*spill;
  }else if(kind==7.){
    c=vec3(1.,.88,.75)*(.012+overhead*(.01+.029*max(n.x,0.)+.135*max(n.y,0.)))*keyVis+.29*spill;
    c+=.03*(blue+gold)*spot(p,vec2(.21))*smoothstep(.824,.86,P.y);
  }else if(kind==11.){
    float f=pow(1.-max(0.,dot(n,v)),1.5);
    float shoulder=smoothstep(.89,.944,P.y);
    c=vec3(1.,.158,.004)*(.032+overhead*(.17+4.81*f+.34*shoulder+1.95*pow(abs(r.x),16.)))+vec3(.28,.127,.087)*c+.44*spill;
    // Golden rim of the key reflected in the fluted glass. Filter the strip
    // across its pixel footprint so the highlight survives long shots.
    float wide=smoothstep(.001,.006,length(fwidth(P)));
    float glint=pow(max(0.,1.-abs(r.x-.55)*.94),mix(28.,4.,wide));
    float band=exp(-pow(abs(P.y-.927)/(.002+.012*wide),2.));
    c+=overhead*(vec3(1.,.75,.47)*(glint*(1.85+wide*7.)+band*(.15+13.*wide))
       +vec3(1.,.41,.042)*wide*(2.1+2.2*f));
  }else if(kind==8.)c*=vec3(.96,.91,.87);
  else if(kind==19.||kind==20.||kind==21.)c*=vec3(1.1,.97,.81);
  else c+=.10*spill+.021*overhead*vec3(1.,.85,.7)*(.15+abs(n.x)*.46+edge);
  if(kind==12.||kind==13.)c*=vec3(1.32,1.13,.98);
  c+=2.28*lamps*tungsten*(.048+max(0.,dot(normalize(pool),n))*(base+.047))*(.22+smoothstep(-.28,.4,pool.y));
  if(kind==7.)c+=overhead*vec3(.17,.11,.074)*spot(p,vec2(.29))*smoothstep(.836,.862,P.y);
  if(kind==18.||kind==0.||kind==16.)c*=.45;
  if(kind==12.)c*=.71;
  if(kind==19.||kind==21.)c*=.59;
  c+=vec3(.22,.089,.021)*lamp*spot(P.xz-vec2(.96,7.05),vec2(.66,.94))*exp(-1.6*P.y);
  c*=vec3(1.085,.991,.868);
 }
 if(kind>=1.&&kind<=3.&&n.y>.72){
  float ao=plinth*(spot(max(abs(p)-.214,0.),vec2(.11))*.71+spot(p,vec2(.77))*.27);
  ao+=.84*spot(P.xz-cartPos.xz,vec2(.73,.51))+.52*spot(P.xz-tripodPos.xz,vec2(.48));
  ao+=.38*spot(P.xz-silkPos.xz,vec2(.35,1.14))+.62*spot(P.xz-flagPos.xz,vec2(.54,.49));
  ao+=.7*spot(P.xz-vec2(8.52,6.),vec2(.55,2.85))+.68*spot(P.xz-vec2(.46,9.5-1.9*dark),vec2(.59,1.95));
  for(int j=0;j<2;j++)ao+=.85*spot(P.xz-vec2(1.254,8.95-1.9*dark+.99*float(j)),vec2(.315));
  if(${revised?'true':'false'}&&P.y<.022){
   c*=contactVisibility(P.xz)*(1.-staging*min(.56,.38*ao));
  }else c*=1.-staging*min(.94,ao);
  if(kind==2.||kind==3.){
   vec4 h=mirrorPV*vec4(P,1.);vec2 uv=h.xy/h.w*.5+.5;
   vec3 ref=textureLod(mirror,uv+(grain-.5)*.009,kind==2.?2.37:2.39).rgb;
   c=mix(c,ref,(kind==3.?.39:.12)+edge*.33);
  }
 }
 #ifdef AS_MADE
 if(kind==7.&&n.y>.8)c*=1.-.4*spot(p,vec2(.054));
 #endif
 float corner=min(min(P.x,9.-P.x),min(P.z,12.-P.z));
 if(kind!=1.)c*=1.-.22*exp(-8.*max(0.,corner))-.22*exp(-14.*abs(P.y));
 c*=mix(vec3(1.),sunTint,1.-.4*dark);
 c=studioLamps(c,base,n);
 gl_FragColor=vec4(max(vec3(.00018),c),1.);
}`}
