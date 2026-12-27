import * as T from 'threepipe'
import {RectAreaLightUniformsLib} from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js'

const rad = Math.PI / 180
export const preset = () => [
    {name: 'Key', angle: -43, distance: 37, height: 38, power: 100, size: 23, color: '#fff0da', on: true},
    {name: 'Fill', angle: 59, distance: 41, height: 22, power: 36, size: 19, color: '#c6d8ff', on: true},
    {name: 'Rim', angle: 153, distance: 35, height: 32, power: 134, size: 12, color: '#dee8ff', on: true},
]
export const rig = {lamps: preset(), solo: -1, shadows: true, ao: 1.15, ambient: 62, rotation: 0}
export function position(l: ReturnType<typeof preset>[number]) {
    const theta = rad * l.angle + rig.rotation
    return new T.Vector3(Math.sin(theta) * l.distance, l.height, Math.cos(theta) * l.distance).multiplyScalar(0.01)
}
export const enabled = (i: number) => (rig.solo >= 0 ? rig.solo === i : rig.lamps[i].on)
export const proportions = [1.23, 1.38, 2.55]

// Orthographic prepass. Distances here and in the light projections are metres.
const occlusion = `
uniform sampler2D uDepth,uNormal;
uniform vec2 texel,span;
uniform float rangeZ;
uniform bool fast;
varying vec2 vUv;
void main(){
 float center=texture2D(uDepth,vUv).r;
 if(center>.9999){gl_FragColor=vec4(1.);return;}
 vec3 n=normalize(texture2D(uNormal,vUv).xyz*2.-1.);
 float phi=6.2831853*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 vec2 v=vec2(cos(phi),sin(phi));
 float amount=0.;
 int count=fast?12:32;
 // Interleaved spiral, biased toward fine tooling and fillets.
 for(int i=0;i<32;i++){
   if(i>=count)break;
   float s=(float(i)+.45)/float(count);
   vec2 delta=round(v*(1.6+.044*s*s/(texel.x*span.x)))*texel;
   vec2 uv=vUv+delta;
   float d=texture2D(uDepth,uv).r;
   vec3 p=vec3(delta*span,(center-d)*rangeZ);
   float r=length(p);
   float h=max(0.,(dot(n,p)-.000065)/max(.00001,r)-.041);
   amount+=h*(1.-smoothstep(.006,.057,r));
   v=mat2(-.73737,.67549,-.67549,-.73737)*v;
 }
 gl_FragColor=vec4(vec3(exp(-4.15*amount/float(count))),1.);
}`
const blur = `
uniform sampler2D uDepth,uNormal,sourceTex;
uniform vec2 axis;
uniform float rangeZ;
varying vec2 vUv;
void main(){
 float z=texture2D(uDepth,vUv).r;
 if(z>.9999){gl_FragColor=vec4(1.);return;}
 vec3 n=texture2D(uNormal,vUv).xyz*2.-1.;
 float v=0.,sum=0.;
 for(int j=-3;j<=3;j++){
   vec2 uv=vUv+axis*float(j);
   float d=abs(texture2D(uDepth,uv).r-z)*rangeZ;
   vec3 b=texture2D(uNormal,uv).xyz*2.-1.;
   float w=exp(-.21*float(j*j)-d*530.)*pow(max(0.,dot(n,b)),6.);
   v+=texture2D(sourceTex,uv).r*w;sum+=w;
 }
 gl_FragColor=vec4(vec3(v/max(.0001,sum)),1.);
}`

// Search for occluders before filtering. The penumbra grows with blocker distance
// and the apparent angular width of the current softbox.
const shadowCode = `
uniform sampler2D lightDepth[3];
uniform mat4 lightProjection[3];
uniform vec2 spread[3];
uniform bool castRig,quickRig;
float visibility(sampler2D tex, vec4 clip, vec2 size){
 if(!castRig)return 1.;
 vec3 q=clip.xyz*.5+.5;
 if(any(greaterThan(abs(q-.5),vec3(.499))))return 1.;
 vec2 dir=vec2(.82,.57);
 float blocker=0.,num=0.;
 for(int j=0;j<9;j++){
  vec2 uv=q.xy+dir*(.001+.00048*float(j));
  float d=q.z-texture2D(tex,uv).r;
  if(d>.00045){blocker+=d;num+=1.;}
  dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
 }
 #ifdef STUDIO_GROUND
 if(num<.5){blocker=.025;num=1.;}
 #else
 if(num<.5)return 1.;
 #endif
 vec2 r=clamp((blocker/num)*size,.0008,.080);
 float sum=0.;
 #ifdef STUDIO_GROUND
 r=clamp(size*.072,.022,.086);
 #endif
 int steps=quickRig?7:18;
 for(int j=0;j<20;j++){
  if(j>=steps)break;
  vec2 tap=dir*sqrt((float(j)+.35)/float(steps))*r;
  float d=q.z-texture2D(tex,q.xy+tap).r;
  sum+=smoothstep(.00012,.00063,d-.095*length(tap));
  dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
 }
 return 1.-sum/float(steps);
}`
// The floor combines the blurred height field with each softbox's projected shadow.
export const groundShaders = {
    vertexShader: `
varying vec2 vUv;
varying vec3 world;
void main() {
    vUv = uv;
    world = (modelMatrix * vec4(position, 1.)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`,
    fragmentShader: `#define STUDIO_GROUND
${shadowCode}
varying vec3 world;
uniform vec3 weights,spill;
varying vec2 vUv;uniform vec3 edge;uniform sampler2D shadowField;uniform vec2 direction;
  void main(){vec2 p=vec2(vUv.x,1.-vUv.y);float alpha=0.;
    for(int i=0;i<12;i++){
      float a=float(i)*2.39996;vec2 delta=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/12.);
      alpha+=.74*textureLod(shadowField,p+delta*.007,2.1).r+
      .43*textureLod(shadowField,p+delta*.028-direction*.14,3.45).g+
      .4*textureLod(shadowField,p+delta*.068-direction,5.).b;
    }
    if(edge.x>0.)alpha*=smoothstep(0.,edge.z,abs(mix(gl_FragCoord.x,gl_FragCoord.y,edge.y)-edge.x));
    float a=alpha/12.;
 float s=0.;
 if(castRig&&a>.0003){
  s=dot(weights,vec3(
    1.-visibility(lightDepth[0],lightProjection[0]*vec4(world,1.),spread[0]),
    1.-visibility(lightDepth[1],lightProjection[1]*vec4(world,1.),spread[1]),
    1.-visibility(lightDepth[2],lightProjection[2]*vec4(world,1.),spread[2])));
 }
 gl_FragColor=vec4(vec3(.002,.003,.006)+spill*.013*smoothstep(.09,.48,a),min(.97,a*1.18+s*.34*smoothstep(0.,.11,a)));
    #include <colorspace_fragment>
  }`,
}
const passVertex = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}'
const U = <V>(value: V) => ({value})
function target(w: number, h: number, depth = false) {
    const t = new T.WebGLRenderTarget(w, h, {depthBuffer: depth})
    if (depth) t.depthTexture = new T.DepthTexture(w, h, T.UnsignedIntType)
    return t
}
export function createEffects(
    renderer: T.WebGLRenderer,
    scene: T.Scene,
    stage: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>,
    floor: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>,
) {
    RectAreaLightUniformsLib.init()
    const lights = rig.lamps.map(() => new T.RectAreaLight2())
    scene.add(...lights)
    const maps = lights.map(() => target(1024, 1024, true))
    const cameras = lights.map(() => new T.OrthographicCamera(-0.23, 0.23, 0.23, -0.23, 0.01, 1.2))
    const vectors = lights.map(() => new T.Vector2())
    const normalPass = new T.MeshNormalMaterial({side: T.DoubleSide})
    const shadowMat = new T.MeshBasicMaterial({side: T.DoubleSide, colorWrite: false})
    const g = target(1, 1, true),
        raw = target(1, 1),
        tmp = target(1, 1),
        ao = target(1, 1)
    const passU = {
        uDepth: U(g.depthTexture),
        uNormal: U(g.texture),
        texel: U(new T.Vector2()),
        span: U(new T.Vector2()),
        rangeZ: U(1),
        sourceTex: U<T.Texture | null>(null),
        axis: U(new T.Vector2()),
        fast: U(false),
    }
    const qscene = new T.Scene(),
        qcam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const shader = (code: string) =>
        new T.ShaderMaterial({
            vertexShader: passVertex,
            fragmentShader: code,
            uniforms: passU,
            depthTest: false,
            depthWrite: false,
        })
    const ssao = shader(occlusion),
        bilateral = shader(blur)
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), ssao)
    quad.frustumCulled = false
    qscene.add(quad)
    const common = {
        lightProjection: U(lights.map(() => new T.Matrix4())),
        lightDepth: U(maps.map((m) => m.depthTexture)),
        spread: U(vectors),
        castRig: U(true),
        quickRig: U(false),
        occlusionMap: U(ao.texture),
        strength: U(0),
    }
    const floorU = floor.material.uniforms
    Object.assign(floorU, common, {weights: U(new T.Vector3()), spill: U(new T.Color())})
    // Evaluate occlusion in linear space, before transmission, tone mapping and MSAA resolve.
    const lighting = T.ShaderChunk.lights_fragment_begin.replace(
        'rectAreaLight = rectAreaLights[ i ];',
        `
   rectAreaLight = rectAreaLights[ i ];
   rectAreaLight.color *= visibility(lightDepth[ i ],lightProjection[ i ]*vec4(rigWorld+rigNormal*.00034,1.),spread[ i ]);
 `,
    )
    function attach(materials: T.MeshPhysicalMaterial[]) {
        for (const m of materials)
            if (m.isMeshStandardMaterial) {
                m.customProgramCacheKey = () => 'studio-shading-3'
                m.onBeforeCompile = (s) => {
                    Object.assign(s.uniforms, common)
                    s.vertexShader =
                        'varying vec3 rigWorld,rigNormal;varying vec2 rigUv;\n' +
                        s.vertexShader.replace(
                            '#include <project_vertex>',
                            `
     #include <project_vertex>
     rigUv=gl_Position.xy/gl_Position.w*.5+.5;
     rigWorld=(modelMatrix*vec4(transformed,1.)).xyz;
     rigNormal=normalize(mat3(modelMatrix)*normal);
    `,
                        )
                    s.fragmentShader =
                        shadowCode +
                        'varying vec3 rigWorld,rigNormal;varying vec2 rigUv;uniform sampler2D occlusionMap;uniform float strength;\n' +
                        s.fragmentShader.replace('#include <lights_fragment_begin>', lighting).replace(
                            '#include <aomap_fragment>',
                            `
     #include <aomap_fragment>
     float obsc=strength>0.?pow(max(.055,texture2D(occlusionMap,rigUv).r),strength):1.;
     #ifdef USE_TRANSMISSION
      obsc=mix(obsc,1.,transmission*.87);
     #endif
     reflectedLight.indirectDiffuse*=obsc;
     reflectedLight.indirectSpecular*=mix(obsc,1.,.12*(1.-material.roughness));
     reflectedLight.directDiffuse*=mix(1.,obsc,.24);
     reflectedLight.directSpecular*=mix(1.,obsc,.18);
     #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect*=mix(obsc,1.,.18);
     #endif
     #ifdef USE_SHEEN
      sheenSpecularIndirect*=obsc;
     #endif
    `,
                        )
                }
            }
    }
    const last = ['', '', '']
    let invalid = true,
        lastAO = ''
    function update(center: T.Vector3, changed: boolean, ground: boolean, fast: boolean, ambientGain: number) {
        common.castRig.value = rig.shadows
        common.quickRig.value = passU.fast.value = fast
        scene.environmentIntensity = ((ambientGain * rig.ambient) / 100) * (rig.solo < 0 ? 1 : 0.025)
        if (changed) {
            invalid = true
            lastAO = ''
        }
        let total = 0
        const tint = new T.Color(0, 0, 0),
            direction = new T.Vector2()
        for (const [i, l] of rig.lamps.entries()) {
            const light = lights[i],
                cam = cameras[i],
                pos = position(l)
            light.position.copy(pos)
            light.lookAt(center)
            light.width = 0.01 * l.size
            light.height = light.width * proportions[i]
            light.intensity = enabled(i) ? l.power * 0.185 : 0
            light.color.set(l.color)
            const d = Math.max(0.05, pos.distanceTo(center))
            vectors[i].set(light.width, light.height).multiplyScalar((0.5 * (cam.far - cam.near)) / (0.46 * d))
            const flux = (light.intensity * light.width * light.height) / (d * d)
            floorU.weights.value.setComponent(i, flux)
            total += flux
            tint.add(light.color.clone().multiplyScalar(flux))
            direction.addScaledVector(new T.Vector2(-pos.x, -pos.z).normalize(), flux)
            const hash = pos.toArray().concat(center.toArray()).join(',')
            if (!rig.shadows) {
                last[i] = ''
                continue
            }
            if (!invalid && last[i] === hash) continue
            last[i] = hash
            cam.position.copy(pos).sub(center).normalize().multiplyScalar(0.57).add(center)
            cam.lookAt(center)
            cam.updateMatrixWorld()
            common.lightProjection.value[i].multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
            scene.overrideMaterial = shadowMat
            floor.visible = stage.visible = false
            renderer.setRenderTarget(maps[i])
            renderer.render(scene, cam)
            renderer.setRenderTarget(null)
            scene.overrideMaterial = null
            stage.visible = true
            floor.visible = ground
        }
        const base = rig.solo < 0 ? 0.11 + (0.64 * rig.ambient) / 62 : 0.045
        const intensity = (rig.solo < 0 ? 0.27 : 0.12) * Math.min(1.5, total / 14)
        stage.material.uniforms.tint.value
            .setRGB(base, base, base)
            .add(tint.multiplyScalar(intensity / Math.max(total, 0.01)))
        floorU.direction.value.copy(direction).multiplyScalar(0.064 / Math.max(1, total))
        invalid = false
        floorU.weights.value.multiplyScalar(1 / Math.max(total, 1))
    }
    function view(camera: T.OrthographicCamera, width: number, height: number, ground: boolean, wire: boolean) {
        common.strength.value = wire ? 0 : rig.ao
        if (wire || rig.ao <= 0) return
        const ratio = Math.min(renderer.getPixelRatio(), Math.sqrt((passU.fast.value ? 3.8e5 : 1.48e6) / (width * height)))
        const w = Math.ceil(width * ratio),
            h = Math.ceil(height * ratio)
        camera.updateMatrixWorld()
        const stamp = [...camera.matrixWorld.elements, ...camera.projectionMatrix.elements, w, h, passU.fast.value].join(',')
        if (stamp === lastAO) return
        lastAO = stamp
        for (const t of [g, raw, tmp, ao]) t.setSize(w, h)
        const clip = renderer.getScissorTest()
        renderer.setScissorTest(false)
        stage.visible = floor.visible = false
        scene.overrideMaterial = normalPass
        renderer.setRenderTarget(g)
        renderer.render(scene, camera)
        scene.overrideMaterial = null
        stage.visible = true
        floor.visible = ground
        passU.texel.value.set(1 / w, 1 / h)
        passU.span.value.set((camera.right - camera.left) / camera.zoom, (camera.top - camera.bottom) / camera.zoom)
        passU.rangeZ.value = camera.far - camera.near
        quad.material = ssao
        renderer.setRenderTarget(raw)
        renderer.render(qscene, qcam)
        quad.material = bilateral
        passU.axis.value.set(1 / w, 0)
        passU.sourceTex.value = raw.texture
        renderer.setRenderTarget(tmp)
        renderer.render(qscene, qcam)
        passU.axis.value.set(0, 1 / h)
        passU.sourceTex.value = tmp.texture
        renderer.setRenderTarget(ao)
        renderer.render(qscene, qcam)
        renderer.setRenderTarget(null)
        renderer.setScissorTest(clip)
    }
    return {attach, update, view}
}
