import {stageLibrary, loadLandscape} from './locations.js'
import {resolve, fixture, ids} from './sources.js'
import {readMaterials, surfaceControls, tileShader, swatches} from './materials.js'
import {causticPass} from './crystal.js'
import {openPlace, placeRoom} from './places.js'
import {opticsFrame, mask, lightingGLSL} from './profiles.js'
import {compileBoth} from './stages.js'
import * as T from 'threepipe'
import {environmentFile} from './catalog'
import {ASSETS} from './assets.js'
import {RectAreaLightUniformsLib} from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js'
import {EXRExporter} from 'three/examples/jsm/exporters/EXRExporter.js'

const v = (...a) => new T.Vector3(...a),
    U = value => ({value}),
    rad = Math.PI / 180
export const MAX = 8
export function pose(l, d, center) {
    const a = l.angle * rad,
        b = l.elevation * rad
    const pos = v(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b))
        .multiplyScalar(l.dist * d)
        .add(center)
    pos.y = Math.max(pos.y, d * 0.03)
    const aim = l.aim ? v(...l.aim).multiplyScalar(d) : center
    return {pos, aim}
}
// Meter-based geometry. A depth map along each source axis gives the contact point
// and a distance-dependent estimate of penumbra width. A separate view looks up.
const shadows =
    lightingGLSL +
    `
uniform sampler2D shadowAtlas;
uniform mat4 projectionLight[8];
uniform vec2 halfSize[8];
uniform vec3 activeFlux[8];
uniform vec4 sourceUV[8];
float apertureMask(int i,vec3 surface,vec3 dir){
   vec4 info=sourceUV[i];
   if(info.x<.5)return 1.;
   vec3 origin=(opticalFrame[i]*vec4(surface,1.)).xyz;
   vec3 slope=mat3(opticalFrame[i])*dir;
   if(slope.z<.0001)return 1.;
   vec2 q=(origin.xy-slope.xy*(origin.z/slope.z))/info.zw;
   float a=info.y;
   if(info.x<1.5){
     vec2 gap=abs(q);
     return .025+.975*smoothstep(.004,.026,min(gap.x,abs(gap.y-(.06+.19*a))));
   }
   if(info.x==3.)return .76+.23*cos(83.*q.x);
   if(info.x==4.)return .08+.92*smoothstep(.0,.10,abs(fract(q.y*6.)-.5)-.45*(1.-a));
   if(info.x==7.)return .05+.95*smoothstep(-.02,.03,q.x+a-.5);
   if(info.x==8.)return .68+.32*cos(q.x*114.);
   if(info.x==10.)return .09+.91*pow(max(0.,cos(26.*q.x)),3.);
   return 1.;
}
uniform bool shadowsOn, quickPass;
// Isolate every tap inside one 4 x 2 atlas tile, including the PCSS search.
float readDepth(vec2 offset,vec2 uv){
    return texture2D(shadowAtlas,(offset+clamp(uv,vec2(.00099),vec2(.99901)))*vec2(.25,.5)).r;
}
float testShadow(vec2 tile,vec4 pos,vec2 radius){
    if(!shadowsOn)return 1.;
    vec3 q=pos.xyz*.5+.5;
    if(any(greaterThan(abs(q-.5),vec3(.4999))))return 1.;
    float phase=6.2831853*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    vec2 dir=vec2(cos(phase),sin(phase));
    float center=readDepth(tile,q.xy);
    float dist=max(.001,q.z-center);
    vec2 penumbra=clamp(dist*radius,.001,.09);
    #ifdef SURFACE
    if(quickPass){
        if(center>=q.z-.00065)return 1.;
    }else{
    // Find nearby occluders even when the centre ray misses. This removes
    // the abrupt boundary under a chin or bezel lit by a wide area source.
    vec2 search=clamp(radius*.042,.002,.04);
    float sum=max(0.,q.z-center-.001);
    float count=step(.0001,sum);
    vec2 spoke=dir;
    for(int j=0;j<8;j++){
        vec2 uv=spoke*sqrt((float(j)+.5)/8.)*search;
        float gap=q.z-readDepth(tile,q.xy+uv);
        float hit=smoothstep(.0007,.002,gap-.42*length(uv));
        sum+=gap*hit;count+=hit;
        spoke=mat2(-.73737,.67549,-.67549,-.73737)*spoke;
    }
    if(count<.001)return 1.;
    penumbra=clamp(radius*(sum/count),.001,.072);
    }
    #else
    penumbra=max(penumbra,clamp(radius*.055,.002,.055));
    #endif
    float blocked=0.;
    int taps=quickPass?6:16;
    for(int j=0;j<16;j++){
        if(j>=taps)break;
        vec2 uv=dir*sqrt((float(j)+.5)/float(taps))*penumbra;
        float depth=readDepth(tile,q.xy+uv);
        blocked+=smoothstep(.00025,.0015,q.z-depth-.07*length(uv));
        dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
    }
    return 1.-blocked/float(taps);
}
float sampleLight(int i,vec3 world){
    vec4 pos=projectionLight[i]*vec4(world,1.);
    if(dot(activeFlux[i],activeFlux[i])<1e-10)return 0.;
    return testShadow(vec2(float(i%4),float(i/4)),pos,halfSize[i]);
}`
const sweep =
    tileShader +
    `
varying vec2 uv0;
uniform mat4 eye,unprojectRay;
uniform vec3 paper,focus;
uniform vec2 bgCenter;
uniform float span,ambient;
uniform sampler2D footprint,reflectionMap,caustics;
uniform float sheen,glassFloor,beam,tilt;
uniform int plain; // 1: white to the edges, with the shadow on it. 2: black

void main(){
    vec2 clip=uv0*2.-1.;
    vec3 r=normalize(mat3(eye)*(unprojectRay*vec4(clip,1.,1.)).xyz);
    vec3 origin=eye[3].xyz;
    float t=-origin.y/min(-.00001,r.y);
    vec3 point=origin+t*r;
    float d=length(point.xz)/span;
    float pool=exp(-.33*d*d)*step(r.y,0.)*step(0.,t);
    vec3 projected=vec3(0.);
    // Intersect the projected pattern with the floor and a curved rear sweep.
    // A flat screen-space pattern would slide over the model as the lens moves.
    vec3 back=normalize(vec3(-origin.x,0.,-origin.z)+vec3(.00001,0.,0.));
    float wallT=(span*1.12-dot(origin,back))/max(.001,dot(r,back));
    float depth=min(t,wallT)-.08*span*pow(max(0.,1.-abs(t-wallT)/(.32*span)),2.);
    vec3 screen=origin+max(.0,depth)*r;
    vec3 shaped=vec3(0.);
    float weight=.001;
    for(int j=0;j<8;j++){
        vec3 power=activeFlux[j];
        float vis=1.;
        if(pool>.001 && dot(power,vec3(1.))>.0001)vis=sampleLight(j,point);
        projected+=power*(1.-vis);
        if(projector[j].x>.5&&dot(power,power)>.00001){
            float profile=beamAt(j,screen);
            float hit=sampleLight(j,screen);
            shaped+=power*profile*hit;
        }
        weight+=dot(power,vec3(.33333));
    }
    float a=0.;
    vec2 uv=vec2(point.x,point.z)/(2.8*span)+.5;
    if(shadowsOn&&pool>.0001&&all(lessThan(abs(uv-.5),vec2(.5)))){
        for(int j=0;j<12;j++){
            float angle=float(j)*2.39996;
            vec2 dp=vec2(cos(angle),sin(angle))*sqrt((float(j)+.5)/12.);
            a+=textureLod(footprint,uv+dp*.005,1.7).r*.9+textureLod(footprint,uv+dp*.019,3.2).g*.57+textureLod(footprint,uv+dp*.055,5.).b*.32;
        }
    }
    if(plain>0){
        // the long shadows fade before the edge of the picture, which goes on in the white of a page
        float frame=smoothstep(.98,.55,max(abs(clip.x),abs(clip.y)))*smoothstep(1.3,.5,d);
        float lit=plain==2?0.:(1.-.75*frame*pool*clamp(dot(projected,vec3(.3333))/weight,0.,1.))*(1.-min(.80,a/16.));
        #ifdef TONE_MAPPING
        gl_FragColor=linearToOutputTexel(vec4(vec3(lit),1.));
        #else
        gl_FragColor=vec4(vec3(lit*1.5),1.); // as light: seen through glass and by the path tracer, which map it to (nearly) white. Brighter would bleach coloured glass
        #endif
        return;
    }
    float glow=exp(-1.15*dot(clip-bgCenter,clip-bgCenter));
    float wash=(.38+glow*.65+.20*pool+.09*clip.y)*(.08+.55*ambient+.48*(1.-exp(-.4*weight)));
    vec3 c=paper*wash*(vec3(1.)-.75*pool*clamp(projected/weight,0.,1.))*(1.-min(.80,a/16.));
    c+=paper*shaped*.235*(1.-min(.85,a/15.));
    c+=paper*returnLight*.034*pool;
    if(sourceUV[0].x>0.&&dot(activeFlux[0],activeFlux[0])>0.){
       float id=sourceUV[0].x;
       if(id==4.||id==5.||id==7.)c*=.32+1.1*beamAt(0,screen);
       if(id==6.)c*=.26+1.2*pool*exp(-d*d*.78);
       if(id==8.||id==10.)c*=.46+vec3(1.,.61,.26)*exp(-dot(clip+vec2(.5,.14),clip+vec2(.5,.14)))*1.4;
       if(id==9.)c+=.044*pool*(activeFlux[0]*(1.-smoothstep(-1.,.4,clip.x))+activeFlux[1]*smoothstep(-.4,1.,clip.x));
    }
    if(beam>0.){
        float stripe=clip.y-clip.x*tilt;
        float light=exp(-pow(abs((stripe-.20)*6.),2.))*.47+exp(-pow(abs((stripe+.31)*5.3),2.))*.98;
        float offset=exp(-.81*dot(clip-vec2(.38,-.12),clip-vec2(.38,-.12)));
        c*=mix(vec3(1.),vec3(.094,.083,.076)+vec3(1.,.83,.65)*offset*(.54+light*1.25),beam);
    }
    // Fold a continuous world-space tile onto the seamless wall. The floor
    // remains fixed when the camera moves around the subject.
    vec2 floorUV=(screen.xz+back.xz*screen.y)/span;
    vec3 stock=surfaceGrain(floorUV);
    float relief=dot(stock,vec3(.24,.65,.11))-1.;
    c*=stock;
    float fall=clamp(smoothstep(.02,.78,d)-.32*relief,0.,1.);
    if(sheen>0. && pool>.001){
        vec2 st=vec2(uv0.x,1.-uv0.y);
        vec4 mirror=vec4(0.);
        for(int i=0;i<24;i++){
            float fi=float(i)+.5;
            float theta=fi*2.4+fract(dot(gl_FragCoord.xy,vec2(.75488,.56984)))*2.4;
            vec2 off=vec2(cos(theta),sin(theta))*sqrt(fi/24.);
            mirror+=textureLod(reflectionMap,st+off*(.004+.058*fall),1.25+3.25*fall);
        }
        mirror/=24.;
        float gloss=clamp(sheen*pool*exp(-1.45*d)*(1.+.36*relief),0.,1.);
        c=mix(c,c*(1.-mirror.a)+mirror.rgb/(1.+mirror.rgb*.6),gloss);
    }
    if(glassFloor>.5&&pool>.001&&shadowsOn){
        vec2 st=point.xz*.295/span+.5;
        vec3 caustic=textureLod(caustics,st,1.5).rgb*.84+textureLod(caustics,st,3.4).rgb*.56;
        c+=caustic*vec3(1.5,.91,.34)*pool*paper;
    }
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
    c*=1.+grain*.026;
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`
async function readMap(id) {
    const file = id.startsWith('catalog:') ? await environmentFile(id.slice(8)) : {url: ASSETS + 'environments/' + id + '.exr', ext: 'exr'}
    const res = await fetch(file.url)
    if (!res.ok) throw Error('Could not load this environment')
    return new (file.ext === 'hdr' ? T.RGBELoader : T.EXRLoader)().setDataType(T.FloatType).parse(await res.arrayBuffer())
}
export async function createOptics(canvas) {
    const mapsReady = Promise.all([readMaterials(), loadLandscape()])
    RectAreaLightUniformsLib.init()
    const renderer = new T.WebGLRenderer({canvas, antialias: true, alpha: false, preserveDrawingBuffer: true})
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.outputColorSpace = T.SRGBColorSpace
    const scene = new T.Scene(),
        camera = new T.PerspectiveCamera(),
        root = new T.Group()
    scene.add(root)
    const sourceRoot = new T.Group(),
        sourceSlots = new Map()
    sourceRoot.name = 'Practical fixtures'
    scene.add(sourceRoot)
    const sourceUV = Array.from({length: 8}, () => new T.Vector4())
    function showSources(lamps, solo, d, ctr) {
        for (const entry of sourceSlots.values()) entry.group.visible = false
        for (const [i, l] of lamps.entries()) {
            if (!l.source || !l.showSource || (locations.current && (i === 0 || l.straight))) continue
            const key = i + ':' + l.source
            if (!sourceSlots.has(key)) {
                const prop = fixture(l.source)
                sourceSlots.set(key, prop)
                sourceRoot.add(prop.group)
            }
            const prop = sourceSlots.get(key),
                {pos, aim} = pose(l, d, ctr)
            prop.group.visible = true
            prop.updateSource(l, pos, aim, d, 0, solo < 0 ? l.on : solo === i, false, false)
        }
        sourceRoot.visible = true
    }
    const shadowMat = new T.MeshBasicMaterial({side: T.DoubleSide, colorWrite: false})
    const footprint = new T.WebGLRenderTarget(512, 512, {generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter})
    const u = {
        sourceUV: U(sourceUV),
        opticalFrame: U([]),
        projector: U([]),
        returnLight: U(v()),
        eye: U(camera.matrixWorld),
        unprojectRay: U(camera.projectionMatrixInverse),
        span: U(1),
        ambient: U(1),
        shadowsOn: U(true),
        quickPass: U(false),
        paper: U(new T.Color()),
        bgCenter: U(new T.Vector2()),
        footprint: U(footprint.texture),
        projectionLight: U([]),
        halfSize: U([]),
        activeFlux: U([]),
    }
    const caustics = causticPass(renderer)
    const mirror = new T.PerspectiveCamera(),
        flip = new T.Matrix4().makeScale(1, -1, 1)
    const reflected = new T.WebGLRenderTarget(640, 640, {
        type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
        generateMipmaps: true,
        minFilter: T.LinearMipmapLinearFilter,
    })
    Object.assign(u, {
        beam: U(0),
        tilt: U(0.4),
        sheen: U(0.16),
        glassFloor: U(0),
        plain: U(0),
        caustics: U(caustics.texture),
        reflectionMap: U(reflected.texture),
    })
    const heightMat = new T.ShaderMaterial({
        uniforms: {span: u.span},
        side: T.DoubleSide,
        vertexShader:
            'varying float h;uniform float span;void main(){vec4 p=modelMatrix*vec4(position,1.);h=p.y/span;gl_Position=projectionMatrix*viewMatrix*p;}',
        fragmentShader: 'varying float h;void main(){gl_FragColor=vec4(exp(-h*36.),exp(-h*8.),exp(-h*1.55),1.);}',
    })
    const down = new T.OrthographicCamera()
    // One depth sampler for all eight emitters keeps textured models within
    // WebGL2 texture limits. Preserve untouched tiles between light edits.
    const tile = renderer.capabilities.maxTextureSize < 3072 ? 512 : 768
    const atlas = new T.WebGLRenderTarget(4 * tile, 2 * tile)
    atlas.depthTexture = new T.DepthTexture(4 * tile, 2 * tile, T.UnsignedIntType)
    atlas.scissorTest = true
    u.shadowAtlas = U(atlas.depthTexture)
    const entries = Array.from({length: MAX}, () => {
        u.opticalFrame.value.push(new T.Matrix4())
        u.projector.value.push(new T.Vector4(0, 1, 0, 0))
        u.projectionLight.value.push(new T.Matrix4())
        u.halfSize.value.push(new T.Vector2())
        u.activeFlux.value.push(v())
        const light = new T.RectAreaLight2()
        scene.add(light)
        return {light, cam: new T.OrthographicCamera(), hash: ''}
    })
    const stock = surfaceControls()
    Object.assign(u, stock.uniforms)
    const sky = new T.Mesh(
        new T.PlaneGeometry(2, 2),
        new T.ShaderMaterial({
            uniforms: u,
            depthWrite: false,
            depthTest: false,
            vertexShader: 'varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,.99999,1.);}',
            fragmentShader: shadows + sweep,
        })
    )
    sky.frustumCulled = false
    sky.renderOrder = -1000
    scene.add(sky)
    const locations = stageLibrary(scene, {u, shadows})
    const environments = {}
    const opened = {} // the walk-in studios (places.js)
    async function readEnvironment(id) {
        if (id.startsWith('place:')) {
            // what it looks like around the product is drawn when the sun and the product are there (setup)
            opened[id] = await openPlace(id.slice(6), renderer)
            environments[id] = {...environments.studio, own: false}
            return
        }
        const raw = await readMap(id)
        prepareRoom(raw.data, raw.width, raw.height, id)
        setEnvironment(id, raw)
    }
    function setEnvironment(id, raw) {
        const {data} = raw
        const tex = new T.DataTexture(data, raw.width, raw.height, T.RGBAFormat, T.FloatType)
        tex.mapping = T.EquirectangularReflectionMapping
        tex.needsUpdate = true
        const pm = new T.PMREMGenerator(renderer)
        const env = pm.fromEquirectangular(tex)
        tex.dispose()
        pm.dispose()
        if (id.startsWith('place:') && environments[id].own) environments[id].env.dispose()
        environments[id] = {env, raw, data, own: true}
    }
    await readEnvironment('studio')
    // One request for a room, however many ask for it at once; a failed one can be asked for again
    const reading = {}
    const loadRoom = id => (environments[id] ? Promise.resolve() : (reading[id] ??= readEnvironment(id).finally(() => delete reading[id])))
    let {raw, data} = environments.studio
    scene.environment = environments.studio.env.texture
    const lightChunk = T.ShaderChunk.lights_fragment_begin
        .replace(
            'rectAreaLight = rectAreaLights[ i ];',
            'rectAreaLight = rectAreaLights[ i ]; rectAreaLight.color *= sampleLight( UNROLLED_LOOP_INDEX, shadowWorld ) * beamAt( UNROLLED_LOOP_INDEX, shadowWorld );'
        )
        .replace(
            /RE_Direct_RectArea\([^;]+;/,
            match =>
                'if(dot(rectAreaLight.color,rectAreaLight.color)>0.){ vec3 beforeLight=reflectedLight.directSpecular; ' +
                match +
                ' if(sourceUV[UNROLLED_LOOP_INDEX].x>.5){vec3 rv=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix);reflectedLight.directSpecular=mix(beforeLight,reflectedLight.directSpecular,apertureMask(UNROLLED_LOOP_INDEX,shadowWorld,rv));}}'
        )
    // Glass without a volume (glTF: thickness 0), like a watch crystal, a lamp's glass or a window: light goes through it
    const isPane = mat => mat?.transmission > 0.5 && !mat.thickness && !mat.bodyField
    const patched = new WeakSet()
    const covers = [],
        panes = []
    let bottle = null
    function prepare(group) {
        bottle = null
        covers.length = panes.length = 0
        group.traverse(m => {
            if (!m.isMesh) return
            if (m.visible && m.userData.clearCover) covers.push(m)
            else if (m.visible && [].concat(m.material).every(isPane)) panes.push(m)
            for (const mat of [].concat(m.material)) {
                if (mat?.bodyField) bottle = m
                if (!mat?.isMeshStandardMaterial || patched.has(mat)) continue
                patched.add(mat)
                const old = mat.onBeforeCompile,
                    key = mat.customProgramCacheKey()
                mat.customProgramCacheKey = () => key + '-studioPCSS'
                mat.onBeforeCompile = function (s, r) {
                    old.call(this, s, r)
                    Object.assign(s.uniforms, u)
                    s.vertexShader =
                        'varying vec3 shadowWorld;uniform float span;\n' +
                        s.vertexShader.replace(
                            '#include <project_vertex>',
                            `
                        #include <project_vertex>
                        shadowWorld=(modelMatrix*vec4(transformed,1.)).xyz+normalize(mat3(modelMatrix)*normal)*span*.0019;
                    `
                        )
                    s.fragmentShader =
                        '#define SURFACE\nuniform float span;varying vec3 shadowWorld;\n' +
                        shadows +
                        '\n' +
                        s.fragmentShader.replace('#include <lights_fragment_begin>', lightChunk).replace(
                            '#include <lights_fragment_end>',
                            `
                        #if defined( RE_IndirectDiffuse )
                            // A diffuse hemispherical return with the floor's tint and near-field falloff.
                            float facingDown=inverseTransformDirection(geometryNormal,viewMatrix).y;
                            float floorWeight=clamp(.46-.46*facingDown,0.,1.)/(1.+max(0.,shadowWorld.y/span)*1.8);
                            irradiance+=returnLight*floorWeight;
                            #if defined( RE_IndirectSpecular )
                               radiance+=returnLight*floorWeight*.13;
                            #endif
                        #endif
                        #include <lights_fragment_end>`
                        )
                }
                mat.needsUpdate = true
            }
        })
    }
    function project(c, pos, aim, radius, d) {
        c.position.copy(pos)
        c.lookAt(aim)
        c.updateMatrixWorld()
        Object.assign(c, {left: -radius, right: radius, bottom: -radius, top: radius, near: 0.0005 * d, far: 4.5 * d})
        c.updateProjectionMatrix()
    }
    let place = null
    const stale = new Set()
    function setup(settings, d, center, changed, moving) {
        const {bg, ambient, exposure, solo, shadow} = settings
        const lamps = settings.lamps.map(resolve)
        place = (settings.place && opened[placeRoom(settings.place)]) || null
        if (place) {
            // a room that is not as it was looks another way from the product: drawn when nothing moves
            if (place.sync(scene, root, d, lamps, solo, pose, center, changed).moved) stale.add(place.id)
            place.keepCamera(camera, center)
            if (!moving && stale.delete(place.id)) setEnvironment(placeRoom(place.id), place.surroundings())
        }
        locations.hide()
        sourceRoot.visible = false
        for (const [i, q] of sourceUV.entries()) {
            const l = lamps[i]
            q.set(l?.source ? ids.indexOf(l.source) + 1 : 0, l?.amount || 0, (l?.w || 1) * d, (l?.h || 1) * d)
        }
        const room = environments[place ? placeRoom(place.id) : settings.room] || environments.studio
        scene.environment = room.env.texture
        raw = room.raw
        data = room.data
        const id = settings.surface === 'auto' || !settings.surface ? 'paper' : settings.surface
        stock.use(id, (swatches[id]?.[4] || 1) / (settings.textureScale || 1), settings.textureAmount ?? 0.76)
        u.sheen.value = settings.sheen ?? 0.1
        u.plain.value = settings.backdrop ?? +(settings.surface === 'plain' && new T.Color(bg).getHex() === 0xffffff)
        u.beam.value = settings.beam || 0
        u.tilt.value = (settings.tilt ?? 22) * 0.018
        u.glassFloor.value = bottle ? 1 : 0
        renderer.toneMappingExposure = 2 ** exposure
        scene.environmentIntensity = solo < 0 ? ambient : 0.025
        u.paper.value.set(bg)
        u.ambient.value = scene.environmentIntensity
        u.shadowsOn.value = shadow
        u.quickPass.value = !!moving
        u.span.value = d
        const previous = renderer.getRenderTarget()
        sky.visible = false
        // The depth override is opaque. Exclude the watch crystal and glazing
        // from this pass so the dial and cabin still receive their key light.
        for (const pane of covers) pane.visible = false
        if (changed) {
            down.up.set(0, 0, 1)
            project(down, v(0, -0.01 * d, 0), v(), d * 1.4, d)
            scene.overrideMaterial = heightMat
            renderer.setClearColor(0)
            renderer.setRenderTarget(footprint)
            renderer.render(scene, down)
        }
        scene.overrideMaterial = shadowMat
        for (const pane of panes) pane.visible = false // it still touches the ground: only its shadow goes
        const bounce = u.returnLight.value.setScalar(0)
        let sx = 0,
            sy = 0,
            total = 0.001
        for (let i = 0; i < MAX; i++) {
            const e = entries[i],
                {light, cam} = e,
                l = lamps[i]
            const active = l && (solo === -1 ? l.on : solo === i)
            u.projector.value[i].x = 0
            u.activeFlux.value[i].setScalar(0)
            light.intensity = 0
            if (changed) e.hash = ''
            if (!active) continue
            const {pos, aim} = pose(l, d, center)
            light.position.copy(pos)
            light.lookAt(aim)
            light.rotateZ((l.roll || 0) * rad)
            light.color.set(l.color)
            const {matrix, params} = opticsFrame(light, l)
            u.opticalFrame.value[i].copy(matrix)
            u.projector.value[i].copy(params)
            e.matrix = matrix
            e.params = params
            light.width = l.w * d
            light.height = l.h * d
            light.intensity = 19 * 2 ** l.ev
            if (place && !i) {
                // the sun of the room: as much as gets through to the product, in the colour it has at this height
                light.intensity *= place.reached
                for (const [j, c] of ['r', 'g', 'b'].entries()) light.color[c] *= place.cast[j]
            }
            const distance = Math.max(0.1 * d, pos.distanceTo(aim))
            const flux = Math.min(18, (light.intensity * light.width * light.height) / distance ** 2)
            u.activeFlux.value[i].set(light.color.r, light.color.g, light.color.b).multiplyScalar(flux)
            // Estimate incident light on 25 patches around the subject.
            // Keep the optical mask in this integration so cutters affect the return.
            let floorFlux = 0
            const probe = v()
            for (let x = -2; x <= 2; x++)
                for (let z = -2; z <= 2; z++) {
                    probe.set(x * 0.32 * d, 0, z * 0.32 * d).applyMatrix4(matrix)
                    const distSq = probe.lengthSq()
                    if (probe.z >= 0 || distSq < 1e-12) continue
                    const gate = mask(probe.x / (-probe.z * params.y), probe.y / (-probe.z * params.y), params)
                    floorFlux +=
                        gate *
                        Math.min(18, (light.intensity * light.width * light.height * -probe.z * Math.max(0, pos.y)) / (distSq * distSq))
                }
            bounce.addScaledVector(v(light.color.r, light.color.g, light.color.b), floorFlux / 25)
            const local = center.clone().applyMatrix4(matrix)
            e.transmit = local.z < 0 ? mask(local.x / (-local.z * params.y), local.y / (-local.z * params.y), params) : 0
            sx += (pos.x / distance) * flux
            sy += (pos.y / distance) * flux
            total += flux
            u.halfSize.value[i].set(l.w, l.h).multiplyScalar((0.6 * d) / distance)
            const hash = pos
                .toArray()
                .concat(aim.toArray(), l.roll || 0)
                .join(',')
            if (!shadow || e.hash === hash) continue
            e.hash = hash
            project(
                cam,
                pos
                    .clone()
                    .sub(aim)
                    .normalize()
                    .multiplyScalar(d * 2)
                    .add(center),
                center,
                d * 1.45,
                d
            )
            cam.rotateZ((l.roll || 0) * rad)
            cam.updateMatrixWorld()
            u.projectionLight.value[i].multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
            atlas.viewport.set((i % 4) * tile, Math.floor(i / 4) * tile, tile, tile)
            atlas.scissor.copy(atlas.viewport)
            renderer.setRenderTarget(atlas)
            renderer.render(scene, cam)
        }
        bounce.multiply(v(u.paper.value.r, u.paper.value.g, u.paper.value.b)).multiplyScalar(solo < 0 ? (settings.bounce ?? 0) : 0)
        u.bgCenter.value.set((-0.3 * sx) / total, -0.25 + (0.21 * sy) / total)
        for (const pane of [...covers, ...panes]) pane.visible = true
        scene.overrideMaterial = null
        if (bottle && shadow) caustics.draw(bottle, entries, d)
        if (u.sheen.value > 0.001 && !place) {
            const a = camera.aspect
            const k = Math.min(moving ? 320 : 980, Math.max(160, renderer.domElement.height * 0.86))
            reflected.setSize(Math.round(a * k), Math.round(k))
            mirror.copy(camera)
            mirror.matrixAutoUpdate = false
            mirror.matrix.copy(flip).multiply(camera.matrixWorld).multiply(flip)
            mirror.matrixWorldNeedsUpdate = true
            renderer.setRenderTarget(reflected)
            renderer.setClearColor(0, 0)
            renderer.render(scene, mirror)
            renderer.setClearColor(0, 1)
        }
        locations.sync({...settings, lamps}, d, center, pose)
        showSources(lamps, solo, d, center)
        sky.visible = !place
        renderer.setRenderTarget(previous)
    }
    /** Draws what `setup` put in the scene on the canvas: the photo */
    function paint() {
        if (place) place.paint(scene, camera, renderer.toneMappingExposure, true)
        else renderer.render(scene, camera)
    }
    function exportMap(settings, d, center, w = 2048) {
        // Linear pinhole probe at the subject center. Panels are intersected in
        // fixture-local coordinates. This is the radiance, before display exposure.
        const h = w / 2,
            pixels = new Float32Array(w * h * 4),
            ray = v(),
            q = v()
        const sources = entries.flatMap(({light, transmit}) =>
            light.intensity
                ? [
                      {
                          light,
                          transmit,
                          normal: v(0, 0, 1).applyQuaternion(light.quaternion),
                          q: light.quaternion.clone().invert(),
                          offset: light.position.clone().sub(center),
                      },
                  ]
                : []
        )
        for (let y = 0; y < h; y++) {
            const b = ((y + 0.5) / h - 0.5) * Math.PI,
                k = Math.cos(b)
            for (let x = 0; x < w; x++) {
                const a = ((x + 0.5) / w - 0.5) * 2 * Math.PI
                ray.set(k * Math.cos(a), Math.sin(b), k * Math.sin(a))
                const j = 4 * (x + w * y),
                    idx = 4 * (Math.floor((x / w) * raw.width) + raw.width * Math.floor((y / h) * raw.height))
                for (let c = 0; c < 3; c++) pixels[j + c] = data[idx + c] * scene.environmentIntensity
                pixels[j + 3] = 1
                let near = Infinity
                for (const s of sources) {
                    const cos = ray.dot(s.normal)
                    if (cos < 0.00001) continue
                    const t = s.offset.dot(s.normal) / cos
                    if (t <= 0 || t > near) continue
                    q.copy(ray).multiplyScalar(t).sub(s.offset).applyQuaternion(s.q)
                    const l = s.light
                    if (Math.abs(q.x) > l.width * 0.5 || Math.abs(q.y) > l.height * 0.5) continue
                    near = t
                    const energy = l.intensity * s.transmit
                    pixels[j] = l.color.r * energy
                    pixels[j + 1] = l.color.g * energy
                    pixels[j + 2] = l.color.b * energy
                }
            }
        }
        const dt = new T.DataTexture(pixels, w, h, T.RGBAFormat, T.FloatType)
        const output = new EXRExporter().parse(dt)
        dt.dispose()
        return new Blob([output], {type: 'image/x-exr'})
    }
    await mapsReady
    return {
        renderer,
        camera,
        root,
        scene,
        setup,
        paint,
        prepare,
        exportMap,
        loadRoom,
        hasRoom: id => !!environments[id],
        /** Compiles what `setup` put in the scene, without holding up the page. */
        warm: () => Promise.all([compileBoth(renderer, scene, camera, reflected), place?.warm()]),
        rawRoom: () => raw,
        /** The walk-in studio of the last `setup`, or nothing (places.js) */
        placeNow: () => place,
        roomData: environments.studio.raw,
    }
}

const cards = [
    [-3.8, -1.5, -1.4, 1.06, 3.9, 4.1, [0.65, 0.72, 1]],
    [3, -1.45, 0.45, 1.7, 2.2, 1.5, [0.65, 0.78, 1]],
    [-3.6, 3.8, 2.2, 3.9, 4.9, 6.8, [1, 0.975, 0.93]],
    [2.95, 1.6, 2.5, 1.5, 3.75, 5.5, [0.96, 0.98, 1]],
    [2.4, 2.1, -3, 0.52, 5, 12.4, [0.7, 0.81, 1]],
    [-3, 0.8, -3, 0.85, 3.2, 6.9, [0.82, 0.9, 1]],
    [0.4, 5, -0.8, 4.5, 1.3, 3.1, [1, 0.99, 0.97]],
]
function prepareRoom(data, width, height, id) {
    const studio = id === 'studio'
    const panels = cards.map(([x, y, z, w, h, energy, color]) => {
        const axis = new T.Vector3(x, y, z)
        const size = axis.length()
        axis.normalize()
        const right = new T.Vector3(0, 1, 0).cross(axis).normalize()
        const up = axis.clone().cross(right)
        return {axis, right, up, energy, color, hw: w / (size * 2), hh: h / (size * 2)}
    })
    const d = new T.Vector3()
    for (let row = 0; row < height; row++) {
        const lat = Math.PI * ((row + 0.5) / height - 0.5)
        for (let col = 0; col < width; col++) {
            const lon = Math.PI * 2 * ((col + 0.5) / width - 0.5)
            d.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon))
            const p = (row * width + col) * 4
            for (let c = 0; c < 3; c++) {
                const value = Math.max(0, data[p + c])
                if (studio) data[p + c] = Math.min(value, 9) * 0.52 + 0.029 + Math.max(0, -d.y) * 0.134
                else if (id === 'sunset') data[p + c] = Math.min(90, value) * [1.35, 0.88, 0.64][c]
                else data[p + c] = Math.min(value, 35) * [0.9, 0.96, 1.05][c]
            }
            if (!studio) continue
            for (const panel of panels) {
                const dist = panel.axis.dot(d)
                if (dist < 0.6) continue
                const x = Math.abs(panel.right.dot(d)) / (dist * panel.hw)
                const y = Math.abs(panel.up.dot(d)) / (dist * panel.hh)
                if (x > 1.06 || y > 1.06) continue
                const edge = 1 - T.MathUtils.smoothstep(Math.max(x, y), 0.94, 1.05)
                const value = edge * panel.energy * (1 - 0.34 * y - 0.16 * x)
                for (let c = 0; c < 3; c++) data[p + c] += panel.color[c] * value
            }
        }
    }
}
