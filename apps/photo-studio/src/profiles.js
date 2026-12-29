import * as T from 'threepipe'

// An analytic angular mask, evaluated in the optical frame of the fixture.
// Angles are the full beam width. Offsets are fractions of the beam radius.
export const profiles = ['Open', 'Spot', 'Window', 'Blinds', 'Slit', 'Split', 'Grid']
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
