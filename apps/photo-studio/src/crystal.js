// Lookup generated from the same curves as the display mesh. Rays travel in mm.
import * as T from 'threepipe'
import {projectionGLSL} from './profiles.js'
export function profileMap(profiles, point, axis) {
    const width = 768,
        height = 384,
        data = new Float32Array(width * height * 4)
    let k = 1
    for (let j = 0; j < height; j++) {
        const y = ((j + 0.5) * 108) / height
        while (k < profiles.length - 1 && profiles[k][1] < y) k++
        const a = profiles[k - 1],
            b = profiles[k]
        const row = a.map((v, i) => T.MathUtils.lerp(v, b[i], (y - a[1]) / (b[1] - a[1])))
        let u = -Math.PI
        for (let i = 0; i < width; i++) {
            const phi = ((i + 0.5) / width - 0.5) * Math.PI * 2
            let lo = u - 0.012,
                hi = Math.PI + 0.05,
                p
            for (let it = 0; it < 17; it++) {
                u = (lo + hi) / 2
                p = point(row, u)
                const angle = Math.atan2(p[0] - axis(y), p[2])
                if (u > Math.PI || (u >= -Math.PI && angle > phi)) hi = u
                else lo = u
            }
            data[4 * (j * width + i)] = Math.hypot(p[0] - axis(y), p[2])
        }
    }
    for (let j = 0; j < height; j++)
        for (let i = 0; i < width; i++) {
            const id = (x, z) => 4 * (Math.min(height - 1, Math.max(0, z)) * width + ((x + width) % width))
            const ix = id(i, j),
                a = ((i + 0.5) / width - 0.5) * Math.PI * 2
            const dr = ((data[id(i + 1, j)] - data[id(i - 1, j)]) * width) / (4 * Math.PI * Math.max(0.01, data[ix]))
            const n = new T.Vector3(
                Math.sin(a) - dr * Math.cos(a),
                (-(data[id(i, j + 1)] - data[id(i, j - 1)]) * height) / 216,
                Math.cos(a) + dr * Math.sin(a)
            )
            n.y -= (n.x * (39 - (42 * j) / height)) / 106
            n.normalize().toArray(data, ix + 1)
        }
    const tex = new T.DataTexture(
        T.DataUtils ? Uint16Array.from(data, x => T.DataUtils.toHalfFloat(x)) : data,
        width,
        height,
        T.RGBAFormat,
        T.DataUtils ? T.HalfFloatType : T.FloatType
    )
    tex.wrapS = T.RepeatWrapping
    tex.magFilter = tex.minFilter = T.LinearFilter
    tex.needsUpdate = true
    return tex
}
export const trace = `
uniform sampler2D bodyField;
vec4 shellAt(vec3 p) {
    float t=clamp(p.y/106.,0.,1.);
    vec2 q=vec2(p.x+11.5-t*(39.-21.*t),p.z);
    vec4 layer=textureLod(bodyField,vec2(atan(q.x,q.y)*.15915494+.5,p.y/108.),0.);
    float outside=length(q)-layer.r;
    if(-p.y>outside)return vec4(-p.y,0.,-1.,0.);
    if(p.y-107.8>outside)return vec4(p.y-107.8,0.,1.,0.);
    return vec4(outside,normalize(layer.gba));
}
vec3 exitSurface(inout vec3 p,vec3 ray){
    float lo=.03,hi=145.;
    for(int j=0;j<12;j++){
        float t=(lo+hi)*.5;
        if(shellAt(p+ray*t).x>0.)hi=t;
        else lo=t;
    }
    p+=ray*lo;
    return shellAt(p).yzw;
}`
// Refract rays from each panel through the actual sample and accumulate on a
// ground plane. A mip pyramid filters the point splats for finite emitter size.
export function causticPass(renderer) {
    const map = new T.WebGLRenderTarget(768, 768, {generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, depthBuffer: false})
    const uniforms = {
        lampFrame: {value: null},
        cut: {value: null},
        bodyField: {value: null},
        source: {value: new T.Vector3()},
        gain: {value: new T.Color()},
        span: {value: 1},
        toWorld: {value: new T.Matrix4()},
    }
    const mat = new T.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        blending: T.AdditiveBlending,
        transparent: true,
        uniforms,
        vertexShader:
            trace +
            projectionGLSL +
            `
 uniform mat4 lampFrame;uniform vec4 cut;
 uniform mat4 toWorld;uniform vec3 source;uniform float span;varying float power;
 void main(){
    vec3 p=position*1000.,inc=normalize(p-source);
    float w=max(0.,-dot(normal,inc));
    vec3 ray=refract(inc,normal,1./1.46);
    vec3 n=exitSurface(p,ray);
    vec3 outRay=refract(ray,-n,1.46);
    vec3 pt=(toWorld*vec4(p*.001,1.)).xyz;
    vec3 r=normalize(mat3(toWorld)*(outRay+vec3(0.,.000001,0.)));
    float t=pt.y/max(.001,-r.y);
    vec2 ground=(pt+r*t).xz/span;
    power=beamMask((lampFrame*toWorld*vec4(position,1.)).xyz,cut)*w*smoothstep(.045,.55,-r.y)*smoothstep(.0,.045,position.y)*smoothstep(.107,.085,position.y);
    gl_Position=vec4(ground*.59,0.,1.);
    gl_PointSize=6.;
 }`.replace('smoothstep(.107,.085,position.y)', '(1.-smoothstep(.085,.107,position.y))'),
        fragmentShader: `uniform vec3 gain;varying float power;void main(){vec2 p=gl_PointCoord-.5;gl_FragColor=vec4(gain*power*exp(-14.*dot(p,p)),1.);}`,
    })
    const scene = new T.Scene(),
        camera = new T.Camera(),
        points = new T.Points(new T.BufferGeometry(), mat)
    points.frustumCulled = false
    scene.add(points)
    const inverse = new T.Matrix4()
    let last = ''
    function draw(mesh, lights, span) {
        if (!mesh) {
            last = ''
            return
        }
        mesh.updateWorldMatrix(true, false)
        const state = [
            ...mesh.matrixWorld.elements,
            ...lights.flatMap(({light: l, params}) => [
                ...(params?.toArray() || []),
                ...l.quaternion.toArray(),
                ...l.position.toArray(),
                ...l.color.toArray(),
                l.intensity,
                l.width,
                l.height,
            ]),
        ].join(',')
        if (state === last) return
        last = state
        inverse.copy(mesh.matrixWorld).invert()
        uniforms.toWorld.value.copy(mesh.matrixWorld)
        uniforms.bodyField.value = mesh.material.bodyField
        uniforms.span.value = span
        // One light ray per vertex. Indexed triangles otherwise project each
        // vertex once per adjoining face, multiplying both GPU work and energy.
        if (points.geometry.attributes.position !== mesh.geometry.attributes.position) {
            points.geometry.dispose()
            points.geometry = new T.BufferGeometry()
            for (const attr of ['position', 'normal']) points.geometry.setAttribute(attr, mesh.geometry.attributes[attr])
        }
        const old = renderer.autoClear
        renderer.setRenderTarget(map)
        renderer.autoClear = false
        renderer.clear()
        for (const {light: l, matrix, params} of lights) {
            if (!l.intensity) continue
            uniforms.lampFrame.value = matrix
            uniforms.cut.value = params
            uniforms.source.value.copy(l.position).applyMatrix4(inverse).multiplyScalar(1000)
            uniforms.gain.value.copy(l.color).multiplyScalar((0.108 * Math.sqrt(l.width * l.height * l.intensity)) / span)
            renderer.render(scene, camera)
        }
        renderer.autoClear = old
    }
    return {draw, texture: map.texture}
}
