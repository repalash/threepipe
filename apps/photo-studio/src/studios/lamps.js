// What every walk-in studio does with the lamps and the product of the person: their light and soft shadows in the room, and the dark below the
// product. For the materials of studios/, which have the place P and the normal N in metres of the room
export const lampGLSL=`
varying vec3 P,N;
uniform vec3 sunTint;
uniform float plinth;
uniform vec2 seed;
uniform sampler2D under;uniform vec4 underAt;
// 0 to 6: the lamps of the person. 7: the main lamp of a stage
uniform int lamps;uniform vec3 lampAt[8],lampTo[8],lampTint[8];
uniform mat4 lampPV[8];uniform vec2 lampSize[8];uniform sampler2D lampDepth;
float lampHash(vec2 p){vec3 p3=fract(p.xyx*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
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
 vec2 wide=.5*lampSize[j]/(LAMP_TAN*far),at=vec2(lampHash(floor(gl_FragCoord.xy)+seed+float(j)*7.),lampHash(floor(gl_FragCoord.yx)+seed.yx+float(j)*11.+31.));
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
vec3 lampLight(vec3 base,vec3 n){
 vec3 light=vec3(0.);
 for(int j=0;j<lamps;j++){
  vec3 w=lampAt[j]-P;float r2=dot(w,w);w/=sqrt(r2);
  light+=base*lampTint[j]*max(0.,dot(n,w))*max(0.,-dot(lampTo[j],w))/(r2+.01)*lampShadow(j,P,n);
 }
 return light;
}
// Where the product stands: dark below it
float belowProduct(){
 if(underAt.w<=0.||abs(N.y)<.5||abs(P.y-underAt.y)>.02)return 1.;
 vec2 f=(P.xz-underAt.xz)/underAt.w+.5;
 if(any(greaterThan(abs(f-.5),vec2(.5))))return 1.;
 return exp(-dot(textureLod(under,f,2.6).rgb,vec3(.95,.5,.2)));
}
// 1 in the sun, 0 in the shadow of the product: for a room whose own shadows are too coarse for it
uniform sampler2D ownShadow;uniform mat4 ownPV;
float pastProduct(vec3 p,vec3 n){
 vec3 q=(ownPV*vec4(p+n*.0006,1.)).xyz*.5+.5;
 if(any(greaterThan(abs(q-.5),vec3(.5))))return 1.;
 float open=0.,a=lampHash(floor(gl_FragCoord.xy)+seed+3.)*6.283;
 for(int i=0;i<16;i++){
  float t=float(i)*2.39996+a;
  open+=step(q.z-.0012,textureLod(ownShadow,q.xy+.0045*sqrt((float(i)+.5)/16.)*vec2(sin(t),cos(t)),0.).r)/16.;
 }
 return open;
}
// A colour that is on film already, as the light that gives it: the film of hall.js turned around
vec3 unfilm(vec3 d,float knee,float gamma){vec3 x=min(pow(max(d,0.),vec3(1./gamma)),.996);return knee*x/(1.-x);}
vec3 studioLamps(vec3 c,vec3 base,vec3 n){return c*belowProduct()+lampLight(base,n);}
`
