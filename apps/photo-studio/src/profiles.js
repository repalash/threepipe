import * as T from 'threepipe'

// An analytic angular mask, evaluated in the optical frame of the fixture.
// Angles are the full beam width. Offsets are fractions of the beam radius.
export const profiles = ['Open', 'Spot', 'Window', 'Blinds', 'Slit', 'Split', 'Grid', 'Slats', 'Leaves', 'Door']
export function defaults(l) {
    l.pattern ??= l.kind === 'spot' ? 1 : 0
    l.cone ??= l.kind === 'spot' ? 35 : 68
    l.feather ??= l.pattern === 1 ? 0.42 : 0.14
    l.shift ??= 0
}
/** Whether the light is a projector with a cut-out plate: the patterns with edges. A Fresnel only throws a soft round pool. */
export const isProjector = l => l?.kind === 'spot' && l.pattern > 1 && l.pattern < 6
export function opticsFrame(light, lamp) {
    const {pattern = 0, cone = 72, feather = 0.15, shift = 0} = lamp
    const matrix = new T.Matrix4().makeRotationFromQuaternion(light.quaternion).transpose()
    matrix.multiply(new T.Matrix4().makeTranslation(-light.position.x, -light.position.y, -light.position.z))
    return {matrix, params: new T.Vector4(pattern, Math.tan((cone * Math.PI) / 360), feather, shift)}
}
// CPU counterpart for the linear environment probe and the inspector preview.
export function mask(x, y, p) {
    if (p.x === 0) return 1
    if (p.x >= 7) {
        const f = Math.max(0.004, p.z),
            edge = t => {
                const a = Math.min(1, Math.max(0, 0.5 - (0.5 * t) / f))
                return a * a * (3 - 2 * a)
            }
        const a = p.w
        const box = edge(Math.max(Math.abs(x), Math.abs(y)) - 1)
        if (p.x === 7) return box * edge(Math.abs(y * 3.35 - Math.round(y * 3.35)) / 3.35 - a * 0.14925)
        if (p.x === 9) return box * edge(Math.abs(x + 0.27 * (1 - a)) - 0.76 * a)
        let gate = 1
        for (let i = 0; i < 27; i++) {
            const dx = x - 0.73 * Math.sin(i * 7.43) - 0.65 * (a - 0.5),
                dy = y - 0.68 * Math.cos(i * 3.42)
            const c = Math.cos(i * 7),
                h = Math.sin(i * 7)
            gate *= 1 - edge(Math.hypot(dx * c + dy * h, (-dx * h + dy * c) * 2.2) - 0.129)
        }
        return box * gate
    }
    x -= p.w
    const u = Math.abs(x),
        v = Math.abs(y),
        f = Math.max(0.004, p.z)
    const edge = t => {
        const a = Math.min(1, Math.max(0, 0.5 - (0.5 * t) / f))
        return a * a * (3 - 2 * a)
    }
    const box = edge(Math.max(u, v) - 1)
    switch (p.x) {
        case 1:
            return edge(Math.hypot(u, v) - 1)
        case 2:
            return box * edge(0.048 - u) * edge(0.048 - v)
        case 3:
            return box * edge(Math.abs(y * 2.65 + 0.5 - Math.floor(y * 2.65 + 0.5) - 0.5) * 0.37736 - 0.105)
        case 4:
            return edge(Math.max(u - 1, v - 0.18))
        case 5:
            return box * edge(Math.abs(v - 0.39) - 0.165)
        case 6:
            return Math.pow(1 / (1 + 0.66 * (x * x + y * y)), 3)
    }
    return 1
}
export const projectionGLSL = `
float cutEdge(float t,float f){return 1.-smoothstep(-f,f,t);}
float beamMask(vec3 pt,vec4 param){
    if(param.x<.5)return 1.;
    if(pt.z>=0.)return 0.;
    if(param.x>6.5){
       vec2 p=pt.xy/(-pt.z*param.y);
       float f=max(.004,param.z),a=param.w;
       float gate=cutEdge(max(abs(p.x),abs(p.y))-1.,f);
       if(param.x<7.5)return gate*cutEdge(abs(fract(p.y*3.35+.5)-.5)/3.35-.14925*a,f);
       if(param.x>8.5)return gate*cutEdge(abs(p.x+.27*(1.-a))-.76*a,f);
       for(int j=0;j<27;j++){
           float i=float(j);
           vec2 q=p-vec2(.73*sin(i*7.43)+.65*(a-.5),.68*cos(i*3.42));
           vec2 dir=vec2(cos(i*7.),sin(i*7.));
           gate*=1.-cutEdge(length(vec2(dot(q,dir),dot(q,vec2(-dir.y,dir.x))*2.2))-.129,f);
       }
       return gate;
    }
    vec2 xy=pt.xy/(-pt.z*param.y)-vec2(param.w,0.);
    vec2 q=abs(xy);
    float f=max(.004,param.z);
    float box=cutEdge(max(q.x,q.y)-1.,f);
    if(param.x<1.5)return cutEdge(length(q)-1.,f);
    if(param.x<2.5)return box*cutEdge(.048-q.x,f)*cutEdge(.048-q.y,f);
    if(param.x<3.5)return box*cutEdge(abs(fract(xy.y*2.65+.5)-.5)*.37736-.105,f);
    if(param.x<4.5)return cutEdge(max(q.x-1.,q.y-.18),f);
    if(param.x<5.5)return box*cutEdge(abs(q.y-.39)-.165,f);
    return pow(1./(1.+.66*dot(xy,xy)),3.);
}`
export const lightingGLSL =
    projectionGLSL +
    `
uniform mat4 opticalFrame[8];
uniform vec4 projector[8];
uniform vec3 returnLight;
float beamAt(int i,vec3 worldPos){
   if(projector[i].x<.5)return 1.;
   return beamMask((opticalFrame[i]*vec4(worldPos,1.)).xyz,projector[i]);
}`
