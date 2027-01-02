import * as T from 'threepipe'
import {SETS} from './assets.js'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {fromInventory} from './inventory.js'
import {finish} from './materials.js'
import {lightingGLSL} from './profiles.js'

const V = (...a) => new T.Vector3(...a),
    pi = Math.PI
const palette = {
    window: ['#bbc6d5', '#e9dfcd', '#aaa39b', 0.82],
    sun: ['#ebcaa2', '#e9d1ac', '#ccac86', 1.28],
    curtain: ['#ffebe1', '#f2ddc6', '#dbc4b8', 0.9],
    blinds: ['#aa7d59', '#e3c097', '#ac845e', 0.58],
    foliage: ['#d4b189', '#edd4ad', '#ac8860', 0.75],
    skylight: ['#3a3837', '#dac9b5', '#4f4c4b', 0.31],
    doorway: ['#27302e', '#dbb990', '#403932', 0.32],
    lamp: ['#693c23', '#dda76c', '#5b3622', 0.32],
    neon: ['#171426', '#74545d', '#281e32', 0.3],
    candles: ['#41281b', '#e3b57a', '#624531', 0.24],
}
let vista, coast
export async function loadLandscape() {
    const load = key =>
        new Promise(resolve => {
            const tex = new T.TextureLoader().load(
                SETS + key + '.webp',
                () => resolve(tex),
                undefined,
                () => resolve(tex)
            )
            tex.colorSpace = T.SRGBColorSpace
            tex.anisotropy = 8
        })
    ;[vista, coast] = await Promise.all([load('grove'), load('coast')])
}
function exterior() {
    if (!vista) {
        vista = new T.TextureLoader().load(
            SETS + 'grove.webp',
            () => window.dispatchEvent(new Event('outside-ready')),
            undefined,
            () => window.dispatchEvent(new Event('outside-ready'))
        )
        vista.colorSpace = T.SRGBColorSpace
    }
    return vista
}
export function locationID(settings) {
    if (settings.place) return null
    const id = settings.lamps[0]?.source
    return settings.scenery !== false && palette[id] ? id : null
}
export function stageLibrary(parent, photo) {
    const cache = new Map()
    const plane = photo ? null : new T.WebGLRenderTarget(512, 384, {generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter})
    const mirror = new T.PerspectiveCamera()
    const reflection = {setMirror: {value: plane?.texture}, setMirrorMatrix: {value: new T.Matrix4()}, polish: {value: 0}}
    let active
    return {
        plane,
        // Ground bounce is drawn once per dirty set view. Keep the floor out of its own reflection.
        reflect(gl, world, eye, look, d, enabled) {
            const id = active?.group.userData.location
            const amount = {sun: 0, lamp: 0, neon: 0.21, candles: 0.105, skylight: 0.08, foliage: 0.08, blinds: 0.088}[id] ?? 0.125
            reflection.polish.value = enabled && eye.position.y > -2.6 * d ? amount : 0
            if (!reflection.polish.value || !active) return
            mirror.copy(eye, false)
            mirror.position.y = -5.3 * d - eye.position.y
            mirror.up.set(0, -1, 0)
            mirror.lookAt(look.x, -5.3 * d - look.y, look.z)
            mirror.updateMatrixWorld()
            reflection.setMirrorMatrix.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
            const before = gl.getRenderTarget(),
                auto = gl.shadowMap.autoUpdate
            try {
                gl.shadowMap.autoUpdate = false
                active.deckMesh.visible = false
                gl.setRenderTarget(plane)
                gl.render(world, mirror)
            } finally {
                gl.setRenderTarget(before)
                active.deckMesh.visible = true
                gl.shadowMap.autoUpdate = auto
            }
        },
        get current() {
            return active
        },
        hide() {
            if (active) active.group.visible = false
        },
        sync(s, d, center, pose) {
            if (active) active.group.visible = false
            const id = locationID(s)
            if (!id) {
                active = null
                return
            }
            if (!cache.has(id)) {
                const set = build(id, photo, reflection)
                parent.add(set.group)
                cache.set(id, set)
            }
            active = cache.get(id)
            active.group.visible = true
            active.group.scale.setScalar(d)
            active.place(s, d, center, pose)
            return active
        },
    }
}
// The subject's longest side is one unit. The top of every display is y=0.
function build(id, photo, reflection) {
    const [wallTint, stoneTint, deckTint] = palette[id],
        floor = -2.65
    const group = new T.Group(),
        emitter = new T.Group(),
        actions = []
    group.name = 'Location / ' + id
    // the light of a lamp is beside the lamp: it shines on when the lamp itself is not in the photo
    const glow = new T.Group()
    group.add(emitter, glow)
    emitter.name = 'Source / ' + id
    emitter.userData.index = 0
    group.userData.location = id
    const U = value => ({value})
    const u = {
        sizeUnit: U(1),
        energy: U(1),
        aperture: U(0.5),
        keyTint: U(new T.Color()),
        keyAt: U(V()),
        secondAt: U(V()),
        wallColor: U(new T.Color(wallTint)),
        slot: U(new T.Matrix4()),
        pattern: U(new T.Vector4()),
        lit: U(1),
    }
    function mesh(parent, g, m, x, y, z) {
        const o = new T.Mesh(g, m)
        o.position.set(x, y, z)
        parent.add(o)
        o.castShadow = !m.isMeshBasicMaterial
        o.receiveShadow = true
        return o
    }
    function box(parent, m, x, y, z, w, h, t, r = 0) {
        return mesh(
            parent,
            r ? new RoundedBoxGeometry(w, h, t, 2, Math.min(r, w * 0.49, h * 0.49, t * 0.49)) : new T.BoxGeometry(w, h, t),
            m,
            x,
            y,
            z
        )
    }
    function cylinder(parent, m, x, y, z, r, h, rb = r, n = 32) {
        return mesh(parent, new T.CylinderGeometry(r, rb, h, n), m, x, y, z)
    }
    function ring(parent, m, x, y, z, r, t) {
        const o = mesh(parent, new T.TorusGeometry(r, t, 8, 64), m, x, y, z)
        o.rotation.x = pi / 2
        return o
    }
    function tube(parent, m, pts, r, n = 24, closed = false) {
        return mesh(
            parent,
            new T.TubeGeometry(
                new T.CatmullRomCurve3(
                    pts.map(p => V(...p)),
                    closed
                ),
                n,
                r,
                8,
                closed
            ),
            m,
            0,
            0,
            0
        )
    }
    function material(color, roughness = 0.53, metalness = 0, texture = '', scale = 0.42) {
        const m = new T.MeshStandardMaterial({color, roughness, metalness})
        if (texture) finish(m, texture, scale, 'local', 0.7)
        return m
    }
    /** A material the light of the set changes: a newer version of the object keeps it (inventory.js) */
    const live = (m, name) => {
        m.name = name
        m.userData.live = true
        return m
    }
    const steel = material(0x8e8b84, 0.28, 0.85),
        brass = material(0xbf8846, 0.29, 0.81),
        bronze = material(0x584436, 0.31, 0.68),
        black = material(0x1d1c1d, 0.39, 0.46),
        rubber = material(0x1c1916, 0.8)
    const plaster = material(0xe3daca, 0.79, 0, 'lime', 0.23),
        wood = material(0x643b23, 0.51, 0, 'walnut', 0.28)
    const dark = material(0x17171b, 0.74, 0.25, 'deck', 0.24)
    const plane = new T.PlaneGeometry(1, 1)
    function contact(parent, x, y, z, w, h, density = 0.75, color = 0x160f09) {
        const m = new T.MeshBasicMaterial({color, transparent: true, depthWrite: false, opacity: density})
        m.onBeforeCompile = s => {
            s.fragmentShader = s.fragmentShader.replace(
                '#include <opaque_fragment>',
                'diffuseColor.a*=pow(max(0.,1.-length(uvC)),2.);\n#include <opaque_fragment>'
            )
            s.vertexShader =
                'varying vec2 uvC;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nuvC=uv*2.-1.;')
            s.fragmentShader = 'varying vec2 uvC;\n' + s.fragmentShader
        }
        const o = mesh(parent, plane, m, x, y + 0.004, z)
        o.rotation.x = -pi / 2
        o.scale.set(w, h, 1)
        return o
    }
    // Architectural surfaces share projection coordinates with the subject. Only
    // the hero view has the camera's filtered depth atlas and caustic buffers.
    function surface(type, color, texture, repeat, contrast = 1) {
        const top = type === 'podium'
        const shadowed = !photo && type === 'floor'
        const m = shadowed ? new T.MeshStandardMaterial({color}) : new T.MeshBasicMaterial({color})
        finish(m, texture, repeat, 'local', contrast)
        const base = m.onBeforeCompile,
            code = top && photo
        m.customProgramCacheKey = () => ['place', id, type, !!photo].join('-')
        m.onBeforeCompile = (s, r) => {
            base(s, r)
            Object.assign(s.uniforms, u)
            if (code) Object.assign(s.uniforms, photo.u)
            if (shadowed) Object.assign(s.uniforms, reflection)
            s.vertexShader =
                'varying vec3 pw,nw;\n' +
                s.vertexShader.replace(
                    '#include <project_vertex>',
                    '#include <project_vertex>\npw=(modelMatrix*vec4(transformed,1.)).xyz;nw=mat3(modelMatrix)*normal;'
                )
            if (shadowed)
                s.fragmentShader = s.fragmentShader.replace(
                    '#include <shadowmap_pars_fragment>',
                    '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>'
                )
            s.fragmentShader =
                (code ? photo.shadows : lightingGLSL) +
                `
       varying vec3 pw,nw;
       uniform float sizeUnit,energy,aperture,lit;
       uniform vec3 keyAt,secondAt,keyTint,wallColor;
       uniform mat4 slot;
       uniform vec4 pattern;
       ${code ? 'uniform sampler2D footprint,caustics; uniform float glassFloor;' : ''}
       ${shadowed ? 'uniform sampler2D setMirror;uniform mat4 setMirrorMatrix;uniform float polish;' : ''}
       #define LOCATION_${id}
       #define SURFACE_${type}
     ` +
                s.fragmentShader.replace(
                    '#include <opaque_fragment>',
                    `
       vec3 p=pw/sizeUnit;
       vec3 N=normalize(nw);
       vec3 toLamp=keyAt-p;
       float incidence=max(dot(normalize(toLamp),N),0.);
       float focusLight=exp(-dot(p.xy-vec2(-.86,.94),p.xy-vec2(-.86,.94))*.17);
       float gate=beamMask((slot*vec4(p,1.)).xyz,pattern);
       float visibility=1.;
       vec3 caustic=vec3(0.);
       ${
           code
               ? `
       if(N.y>.5){
         visibility=sampleLight(0,pw);
         vec2 q=p.xz/2.8+.5;
         if(shadowsOn&&all(lessThan(abs(q-.5),vec2(.5)))){
           vec3 occ=textureLod(footprint,q,3.).rgb;
           visibility*=exp(-dot(occ,vec3(.85,.36,.14)));
           if(glassFloor>.5){
             vec2 st=p.xz*.295+.5;
             caustic=(textureLod(caustics,st,1.65).rgb+.48*textureLod(caustics,st,3.4).rgb)*vec3(1.8,.81,.14);
           }
         }
       }`
               : ''
       }
       float groundAO=1.;
       #ifdef SURFACE_floor
         vec2 dist=max(abs(p.xz)-vec2(1.24,1.02),0.);
         groundAO=(1.-.89*exp(-length(dist)*4.))*(1.-.58*exp(-abs(p.z+3.12)*2.));
         float streak=exp(-pow(abs(p.x-keyAt.x*.71)*.65,2.));
         float splotch=exp(-.045*dot(p.xz,p.xz));
         vec3 power=vec3(.048+.30*splotch)+keyTint*(.22*streak+.61*splotch*gate)*energy;
       #endif
       #ifdef SURFACE_wall
         groundAO=.67+.33*smoothstep(-2.65,-.8,p.y);
         vec3 power=(.34+.89*focusLight)*mix(vec3(1.),keyTint,.38)*(.18+.82*energy);
         #ifdef LOCATION_window
           power*=.74+.29*exp(-p.x*p.x*.14);
         #endif
       #endif
       #ifdef SURFACE_podium
         vec3 power=(.28+.17*max(N.y,0.))*vec3(1.,.91,.84)+keyTint*energy*gate*visibility*(.17+1.33*incidence);
         groundAO=(.73+.27*smoothstep(-2.65,-2.0,p.y))*(.64+.36*visibility);
       #endif

       #ifdef LOCATION_sun
        #ifdef SURFACE_floor
          vec2 grout=abs(fract(p.xz/2.)-.5);
          power=vec3(.34+energy*1.13)*(.73+.27*smoothstep(.001,.009,min(grout.x,grout.y)));
        #endif
        #ifdef SURFACE_wall
          power=vec3(.28+.54*energy+.18*focusLight);
        #endif
        #ifdef SURFACE_podium
          power=vec3(.25)+keyTint*energy*visibility*(.12+1.61*incidence);
        #endif
       #endif

       #ifdef LOCATION_curtain
         #ifdef SURFACE_wall
          float bands=.82+.09*cos(p.x*7.+aperture*4.+p.y*.45)+.034*cos(16.*p.x+p.y)+.09*cos(3.*p.x);
          power=vec3(.29+(.5+.93*focusLight)*energy*bands);
         #endif
         #ifdef SURFACE_floor
          power+=vec3(1.,.74,.58)*energy*exp(-.139*pow(abs(p.x+2.4),2.))*(.44+.07*sin(p.z*8.));
         #endif
       #endif

       #ifdef LOCATION_blinds
         float sunSlope=clamp(keyAt.y/max(1.,-keyAt.x),.24,1.);
         float stripe=p.y-.52+sunSlope*(p.x*.8-p.z*.33)+pattern.y*(slot[0].y-.29)*p.z;
         float wMix=.5-smoothstep(.22,5.,length(p.xz))*.14;
         float band=1.-smoothstep(aperture*wMix-.071,aperture*wMix+.071,abs(fract(stripe/(.384+.018*abs(p.z))+.51)-.5));
         float limit=(1.-smoothstep(1.2,4.1,p.y+.48*p.x))*smoothstep(-4.33,-2.87,p.x)*(1.-smoothstep(1.05,5.18,p.x))*smoothstep(-4.1,-1.8,p.z+p.x*.35+2.);
         float spill=exp(-.057*dot(p.xy,p.xy));
         power=vec3(1.,.83,.67)*(.103+.17*spill)+keyTint*energy*visibility*(band*limit*(.20+1.38*spill)+.19*incidence);
         #ifdef SURFACE_floor
           power*=.68;
         #endif
       #endif

       #ifdef LOCATION_foliage
        vec2 leaves=vec2(p.x*.55-p.z*.9,p.y+.41*p.x+.29*p.z);
        leaves.x+=aperture*1.51;
        float gaps=0.;
        for(int layer=0;layer<3;layer++){
          leaves=mat2(.94,.55,-.55,.94)*leaves+vec2(13.7,54.3);
          vec2 leafUV=leaves*vec2(2.7,4.2);
          vec2 ij=floor(leafUV);
          float g=fract(sin(dot(ij,vec2(76.45,28.73)))*825.7);
          vec2 st=fract(leafUV)-.5+vec2(g-.5,fract(g*12.43)-.5)*.23;
          float v=length(vec2(st.x,st.y+st.x*(g-.5)));
          gaps+=smoothstep(.48,.84,g)*(1.-smoothstep(.08,.48,v));
        }
        float canopy=.07+.75*smoothstep(-.4,.8,sin(leaves.x*2.8)+sin(leaves.y*4.));
        power=vec3(.29,.25,.22)+keyTint*energy*visibility*(.09+2.45*gaps*canopy+.32*gate);
        #ifdef SURFACE_floor
         power*=.51;
        #endif
       #endif

       #ifdef LOCATION_skylight
        #ifdef SURFACE_floor
          power=vec3(.31)+vec3(1.,.83,.71)*energy*10.5*exp(-dot(p.xz,p.xz)/(.85+5.2*aperture));
        #endif
        #ifdef SURFACE_wall
          power=vec3(.23+.59*energy*exp(-dot(p.xy,p.xy)*.064));
        #endif
        #ifdef SURFACE_podium
          power=vec3(.13)+keyTint*energy*(.14+incidence*1.43*visibility)*exp(-.32*dot(p.xz,p.xz));
        #endif
       #endif

       #ifdef LOCATION_doorway
         float hGate=p.y+.64*p.x-.04*p.z-.59+(slot[0].y-.32)*.35;
         float slash=1.-smoothstep(aperture*.94,aperture*1.53+.15,abs(hGate));
         power=vec3(.22)+vec3(1.,.72,.36)*slash*energy*visibility*(1.15+.7*incidence);
         #ifdef SURFACE_wall
           power=vec3(.81)+vec3(44.,15.2,5.94)*slash*energy*exp(-.2*max(0.,p.x+3.));
         #endif
         #ifdef SURFACE_floor
           power=vec3(.41)+vec3(4.41,2.5,1.26)*energy*(1.-smoothstep(.75*aperture,1.68*aperture+.05,abs(p.z-.08*p.x)));
         #endif
       #endif

       #ifdef LOCATION_lamp
         #ifdef SURFACE_floor
           vec2 q=fract(p.xz/.89)-.5;
           float filigree=1.-smoothstep(.006,.036,abs(length(q)-.45));
           power*=.61+.63*filigree;
         #endif
         #ifdef SURFACE_wall
           float dist=length((p.xy-keyAt.xy+vec2(0.,2.1))*vec2(.46,.53));
           float spill=smoothstep(-.16,.12,keyAt.y-p.y-.86+.22*dist);
           power=vec3(.24)+vec3(1.85,1.41,.76)*energy*exp(-dist*dist*.36)*(.21+spill);
         #endif
         #ifdef SURFACE_podium
           power+=vec3(.52,.36,.22)*energy*visibility;
         #endif
       #endif

       #ifdef LOCATION_neon
          float pink=exp(-.21*pow(abs(p.x-keyAt.x*.33),2.));
          float cyan=exp(-.28*pow(abs(p.x-secondAt.x*.32),2.));
          vec3 duo=keyTint*energy*pink+vec3(.007,.99,1.)*lit*cyan;
          power=vec3(.074)+duo*2.38;
          #ifdef SURFACE_floor
           power*=2.71;
           power+=duo*duo*6.;
          #endif
          #ifdef SURFACE_wall
           power+=duo*1.4+vec3(.28,.47,.68);
          #endif
          #ifdef SURFACE_podium
           power=vec3(.47,.37,.31)+duo*(1.06+2.4*max(0.,N.y))*visibility;
           caustic*=.18;
          #endif
       #endif

       #ifdef LOCATION_candles
        #ifdef SURFACE_wall
          float dist=length(p.xy-keyAt.xy);
          power=vec3(.15)+vec3(1.,.84,.63)*energy*1.6*exp(-dist*dist*.33);
        #endif
        #ifdef SURFACE_floor
          power=vec3(.41)+vec3(1.,.61,.28)*energy*1.39*exp(-.35*dot(p.xz,p.xz));
        #endif
        #ifdef SURFACE_podium
          power=vec3(.24)+keyTint*energy*visibility*(.46+1.1*incidence)*exp(-.57*length(toLamp));
        #endif
       #endif

       outgoingLight=diffuseColor.rgb*power*groundAO+caustic;
       ${
           shadowed
               ? `
       outgoingLight*=.56+.44*getShadowMask();
       if(polish>0.){
          vec4 mp=setMirrorMatrix*vec4(pw,1.);
          vec2 uvMirror=mp.xy/mp.w*.5+.5;
          vec3 rc=textureLod(setMirror,uvMirror,3.38+diffuseColor.r*.55).rgb;
          outgoingLight+=rc*polish*groundAO;
       }`
               : ''
       }
       #include <opaque_fragment>
     `
                )
        }
        return m
    }
    const deck = surface('floor', deckTint, 'concrete', 0.17, 0.78)
    const wall = surface('wall', wallTint, 'lime', 0.19, 0.115)
    const stone = surface('podium', stoneTint, 'lime', 0.93, 0.9)
    const deckMesh = box(group, deck, 0, floor - 0.08, 0, 44, 0.16, 40)
    deckMesh.castShadow = false
    const plinth = box(group, stone, 0, floor / 2, 0, 2.5, -floor, 2.06, 0.021)
    plinth.name = 'Honed travertine'
    box(group, bronze, 0, floor + 0.024, 0, 2.515, 0.048, 2.075, 0.007)
    contact(group, 0, 0.001, 0, 1.45, 0.62, 0.9)
    contact(group, 0, floor + 0.002, 0, 6, 4.3, 0.46)
    const far = box(group, wall, 0, 1.8, -3.25, 10, 8.9, 0.26, 0.035)
    function caster(parent, x, z) {
        box(parent, steel, x, 0.33, z, 0.27, 0.05, 0.28, 0.01)
        cylinder(parent, steel, x, 0.27, z, 0.081, 0.09)
        for (const s of [-1, 1]) box(parent, steel, x + s * 0.063, 0.198, z, 0.024, 0.175, 0.137, 0.009)
        cylinder(parent, rubber, x, 0.114, z, 0.115, 0.108).rotation.z = pi / 2
        cylinder(parent, steel, x, 0.114, z, 0.052, 0.151).rotation.z = pi / 2
        contact(parent, x, 0, z, 0.72, 0.62)
    }
    function framing(parent, w, h) {
        for (const s of [-1, 1]) {
            box(parent, plaster, s * (w / 2 + 0.22), h / 2 + 0.75, 0, 0.44, h + 0.83, 0.53, 0.018)
            box(parent, plaster, 0, 0.55 + (s > 0 ? h + 0.406 : 0), 0, w, 0.42, 0.53, 0.01)
            box(parent, bronze, s * (w / 2 - 0.05), h / 2 + 0.75, 0.017, 0.107, h, 0.145, 0.012)
            box(parent, bronze, 0, 0.8 + (s > 0 ? h - 0.1 : 0), 0.017, w, 0.1, 0.15, 0.012)
            box(parent, brass, s * (w / 2 - 0.119), h / 2 + 0.75, 0.072, 0.021, h, 0.04)
            box(parent, black, (s * w) / 2, 0.375, 0, 0.42, 0.08, 1.18, 0.024)
            for (const z of [-0.45, 0.45]) caster(parent, (s * w) / 2, z)
        }
    }
    function garden(parent, w, h, y, z) {
        const outside = new T.MeshBasicMaterial({map: exterior(), side: T.DoubleSide, toneMapped: false})
        const shift = U(0)
        outside.onBeforeCompile = s => {
            s.uniforms.perspectiveShift = shift
            s.vertexShader =
                'uniform float perspectiveShift;\n' +
                s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x+=perspectiveShift;')
        }
        const sky = mesh(parent, plane, outside, 0, y, z)
        sky.scale.set(w, h, 1)
        exterior().repeat.set(0.405, 1)
        actions.push((l, p, amount, on) => {
            outside.map = l.outside === 'sunset' ? coast : exterior()
            outside.color.set(l.outside === 'sunset' ? 0xffae74 : 0xffffff).multiplyScalar(on ? 1.15 : 0.035)
            shift.value = 0.148 + 0.085 * Math.sin(l.angle * 0.01745 + 1.6)
        })
        return sky
    }
    function shell() {
        box(group, dark, 0, 2, -8, 34, 16, 0.1)
        for (let i = -28; i <= 28; i++) box(group, black, i * 0.52, 2, -7.9, 0.055, 16, 0.17)
        for (const y of [3.8, 6.8, 8.4]) box(group, black, 0, y, -7.73, 31, 0.116, 0.22)
        for (const x of [-9, -6, 5.6, 9.4]) box(group, black, x, 2, -7.7, 0.2, 16, 0.21)
        for (let i = 0; i < (id === 'neon' ? 0 : 5); i++) {
            const x = 5.52 + 0.63 * i
            cylinder(group, material([0xd8ccae, 0x9b4934, 0x363c42, 0x8a8e84, 0xe1c8b0][i]), x, 1.24, -4.97, 0.292, 7.72)
            cylinder(group, steel, x, 5.16, -4.97, 0.093, 0.18)
        }
        box(group, black, 6.8, 5.35, -4.97, 3.6, 0.13, 0.29)
        for (let i = 0; i < 3; i++) {
            const x = -6.8,
                y = floor + 0.63 + i * 1.26
            box(group, black, x, y, -4.9, 2.96, 1.22, 2.16, 0.065)
            for (const s of [-1, 1]) {
                box(group, steel, x, y + s * 0.56, -4.9, 2.99, 0.053, 2.18)
                box(group, steel, x + s * 1.36, y, -3.8, 0.094, 1.2, 0.055)
                box(group, steel, x + s * 0.9, y + 0.08, -3.78, 0.21, 0.22, 0.052, 0.02)
            }
        }
    }

    if (id === 'sun') {
        // Roof terrace, low parapet, silk bounce on a rolling two-point yoke.
        far.scale.set(1.12, 0.76, 1)
        far.position.set(2.45, 0.73, -3.67)
        const horizon = mesh(group, plane, new T.MeshBasicMaterial({map: coast, side: T.DoubleSide, toneMapped: false}), 5.7, 2.5, -14)
        horizon.scale.set(45, 22.5, 1)
        box(group, plaster, -8.31, -1.76, -4.32, 11, 1.78, 0.5, 0.018)
        box(group, plaster, -8.31, -0.82, -4.32, 11.2, 0.14, 0.72, 0.02)
        const silk = live(material(0xffebd2, 0.79, 0, 'silk', 0.4), 'Lit silk')
        silk.emissive.set(0xfce1bc)
        silk.emissiveIntensity = 0.69
        const frame = new T.Group()
        emitter.add(frame)
        frame.position.y = 3.8
        frame.rotation.x = -0.26
        box(frame, silk, 0, 0, 0, 4.67, 5.85, 0.026)
        for (const s of [-1, 1]) {
            const x = s * 2.38
            cylinder(frame, steel, x, 0, 0, 0.044, 6.04)
            box(frame, steel, 0, s * 2.97, 0, 4.8, 0.077, 0.077, 0.015)
            cylinder(emitter, steel, x, 2.12, 0, 0.048, 3.57)
            cylinder(emitter, steel, x, 1.19, 0, 0.069, 1.62)
            for (const y of [0.58, 1.95, 3.8]) {
                cylinder(emitter, black, x, y, 0, 0.108, 0.145)
                box(emitter, steel, x, y, 0.111, 0.33, 0.051, 0.06, 0.012)
            }
            box(emitter, steel, x, 0.38, 0, 0.15, 0.113, 2.67, 0.017)
            for (const side of [-1, 1]) {
                caster(emitter, x, side * 1.21)
                tube(
                    emitter,
                    steel,
                    [
                        [x, 0.39, side * 1.08],
                        [x, 0.87, side * 0.56],
                        [x, 1.39, 0],
                    ],
                    0.038
                )
                for (let j = -8; j <= 8; j++) box(frame, bronze, x * 0.976, j * 0.326, 0, 0.22, 0.023, 0.039)
            }
        }
        actions.push((l, p, a, on) => {
            emitter.position.set(-3.97, floor, 0.62)
            emitter.rotation.y = 0.93 + (l.angle + 57) * 0.011
            horizon.position.y = 2.38 + (a - 0.7) * 6
            horizon.position.x = 5.7 + (l.angle + 57) * 0.093
            silk.emissiveIntensity = on ? 0.88 : 0.035
        })
    }

    if (id === 'curtain') {
        shell()
        far.position.z = -4.52
        far.scale.set(1.78, 1.23, 1)
        const scrim = live(new T.MeshBasicMaterial({color: 0xffe1cd}), 'Scrim')
        box(emitter, scrim, 0, 5, -0.13, 11, 10, 0.065)
        for (let j = -5; j <= 5; j += 2.5) box(emitter, plaster, j, 5, -0.04, 0.106, 10, 0.12)
        for (const y of [0.25, 3.4, 7.3, 9.92]) box(emitter, plaster, 0, y, -0.035, 10, 0.09, 0.1)
        box(emitter, steel, 0, 9.85, 0.22, 10.95, 0.094, 0.12)
        // Cloth is tessellated along the warp. Slack grows below the header tape.
        for (let i = 0; i < 6; i++) {
            const g = new T.PlaneGeometry(1, 1, 106, 46),
                v = g.attributes.position
            for (let j = 0; j < v.count; j++) {
                const x = v.getX(j) + 0.5,
                    t = 0.5 - v.getY(j),
                    ph = i * 2.7
                const b = Math.sin(t * t * 3) * (0.54 + 0.38 * Math.sin(ph)) + t ** 10 * 0.23
                const phi = 2 * pi * (5.43 * x + 0.27 * Math.sin(13 * x + t * 3 + ph) * t + 0.13 * Math.sin(6 * t + ph))
                v.setXYZ(
                    j,
                    (x - 0.5) * (1.94 + 0.47 * t) + 0.52 * b,
                    9.8 * (1 - t) + 0.03 + 0.095 * t ** 14 * Math.sin(9 * x + ph),
                    0.205 * Math.sin(phi) + 0.073 * Math.sin(0.48 * phi) + b + 0.026 * Math.sin(x * 115)
                )
            }
            g.computeVertexNormals()
            const fabric = live(material(0xffd9c5, 0.97, 0, 'silk', 0.61), 'Linen')
            Object.assign(fabric, {
                transparent: true,
                depthWrite: false,
                side: T.DoubleSide,
                opacity: 0.48,
                emissive: new T.Color(0xffdfce),
                emissiveIntensity: 0.4,
            })
            const pre = fabric.onBeforeCompile
            fabric.onBeforeCompile = (s, r) => {
                pre(s, r)
                s.fragmentShader = s.fragmentShader.replace(
                    '#include <opaque_fragment>',
                    'outgoingLight*=.56+.53*abs(normal.z);diffuseColor.a+=.24*pow(1.-abs(normal.z),2.);\n#include <opaque_fragment>'
                )
            }
            fabric.customProgramCacheKey = () => 'silkVeil'
            const o = mesh(emitter, g, fabric, (i - 2.5) * 1.69, 0, 0.37 + i * 0.035)
            o.castShadow = false
            o.name = 'Drape ' + (i + 1)
            actions.push((l, p, a, on) => {
                o.position.x = (i - 2.5) * 1.69 + (i < 3 ? -1 : 1) * (1 - a) * 1.78
                o.scale.z = 0.53 + 0.73 * a
                fabric.emissiveIntensity = on ? 0.18 : 0.03
                scrim.color.set(on ? 0xfff0dc : 0x332922).multiplyScalar(on ? 3 : 1)
            })
        }
        for (let j = 0; j < 36; j++) cylinder(emitter, brass, j * 0.288 - 5.04, 9.77, 0.24, 0.033, 0.21)
        for (let i = 0; i < 7; i++) {
            const x = 4.85 + i * 0.29
            cylinder(group, steel, x, 0.13, -2.86, 0.039, 5.42)
            for (const y of [-0.74, 0.83, 2.46]) {
                cylinder(group, black, x, y, -2.86, 0.073, 0.135)
                box(group, steel, x, y, -2.75, 0.196, 0.035, 0.057)
            }
        }
        box(group, black, 5.7, -2.29, -2.86, 2.5, 0.12, 0.83)
        for (const x of [4.6, 6.8]) {
            const c = new T.Group()
            group.add(c)
            c.position.set(x, floor, -2.86)
            caster(c, 0, 0)
        }
        actions.push(() => {
            emitter.rotation.y = 1.02
            emitter.position.z = -1.6
        })
    }

    if (id === 'blinds') {
        shell()
        const w = 5.3,
            h = 8.24
        const blade = material(0x66381e, 0.38, 0, 'walnut', 0.35)
        const panel = live(new T.MeshBasicMaterial({color: 0xffbe74}), 'Backlight')
        box(emitter, panel, 0, 0.64 + h / 2, -0.215, w - 0.09, h, 0.012)
        for (const s of [-1, 1]) {
            const x = (s * w) / 2
            cylinder(emitter, brass, x, 0.546 + h / 2, 0, 0.059, h + 0.28)
            cylinder(emitter, brass, x, h + 0.695, 0, 0.106, 0.115)
            cylinder(emitter, black, x, 0.54, 0, 0.11, 0.17)
            box(emitter, brass, x, 0.37, 0, 0.23, 0.105, 1.65, 0.023)
            for (const z of [-0.71, 0.71]) caster(emitter, x, z)
            box(emitter, bronze, 0, s > 0 ? h + 0.64 : 0.61, 0, w, 0.105, 0.32, 0.019)
        }
        for (let i = 0; i < 26; i++) {
            const slat = box(emitter, blade, 0, 0.8 + (i * h) / 26, 0, w - 0.105, 0.037, 0.376, 0.015)
            slat.name = 'Slat ' + (i + 1)
            actions.push((l, p, a) => (slat.rotation.x = (1 - a) * 1.15))
        }
        for (const x of [-2.12, -0.67, 0.67, 2.12]) {
            for (const z of [-0.145, 0.145]) cylinder(emitter, bronze, x, 0.63 + h / 2, z, 0.009, h, 0.009, 6)
            for (let i = 0; i < 26; i++) box(emitter, brass, x, 0.771 + (i * h) / 26, 0, 0.025, 0.016, 0.33)
        }
        actions.push((l, p, a, on) => {
            panel.visible = on
            panel.color.set(l.outside === 'sunset' ? 0xff8f39 : 0xffd298).multiplyScalar(1.92)
            emitter.rotation.y = 0.79 + (l.angle + 82) * 0.01745
        })
    }

    if (id === 'foliage') {
        shell()
        far.scale.set(0.96, 1.01, 1)
        const opening = new T.Group()
        group.add(opening)
        opening.position.set(-5.4, 1.96, 0.6)
        opening.rotation.y = 1.08
        garden(opening, 10.44, 9.9, 0, -0.35)
        for (const s of [-1, 1]) {
            box(opening, black, s * 5.03, 0, 0, 0.38, 10.2, 0.63)
            box(opening, black, 0, s * 4.91, 0, 10.35, 0.38, 0.63)
            box(opening, steel, s * 4.87, 0, 0.39, 0.04, 9.7, 0.06)
            box(group, black, s * 3.41, 6.91, 0, 0.145, 0.18, 11)
        }
        const pot = material(0xa4774d, 0.72, 0.08, 'lime', 1.4),
            bark = material(0x5b3a1c, 0.91, 0, 'walnut', 1.55)
        const tree = new T.Group()
        tree.name = 'Olive tree'
        emitter.add(tree)
        const pts = [
            [0.006, 0],
            [0.51, 0],
            [0.56, 0.04],
            [0.69, 0.44],
            [0.76, 0.97],
            [0.73, 1.31],
            [0.68, 1.46],
            [0.72, 1.53],
            [0.72, 1.6],
            [0.61, 1.6],
            [0.58, 1.4],
        ]
        mesh(
            tree,
            new T.LatheGeometry(
                pts.map(a => new T.Vector2(...a)),
                56
            ),
            pot,
            0,
            0,
            0
        )
        ring(tree, pot, 0, 1.54, 0, 0.706, 0.04)
        cylinder(tree, rubber, 0, 1.47, 0, 0.626, 0.07)
        contact(tree, 0, 0, 0, 3.94, 2.83)
        let seed = 493
        const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
        const g = new T.SphereGeometry(1, 5, 3), // a leaf is a few pixels long, and there are 3900
            leaves = new T.InstancedMesh(g, material(0xffffff, 0.58, 0.035), 3900)
        const leaf = new T.Object3D(),
            color = new T.Color()
        let count = 0
        tube(
            tree,
            bark,
            [
                [0, 1.4, 0],
                [-0.07, 2.06, 0.08],
                [0.13, 2.56, 0],
                [0.04, 3.05, 0],
            ],
            0.117
        )
        for (let i = 0; i < 11; i++) {
            const a = i * 2.39,
                x = Math.cos(a),
                z = Math.sin(a)
            const origin = V(0.05, 2.48 + i * 0.039, 0),
                mid = V(x * 0.95, 3.32 + rand() * 0.83, z * 0.86)
            const end = V(x * (1.51 + rand() * 1.1), 3.6 + rand() * 2.18, z * 1.92)
            const path = new T.CatmullRomCurve3([origin, mid, end])
            mesh(tree, new T.TubeGeometry(path, 15, 0.049, 7), bark, 0, 0, 0)
            for (let j = 0; j < 10; j++) {
                const b = path.getPoint(0.39 + (0.61 * j) / 10)
                const tip = b.clone().add(V(rand() * 1.31 - 0.62, 0.37 + 0.74 * rand(), rand() * 1.46 - 0.68))
                tube(
                    tree,
                    bark,
                    [
                        b.toArray(),
                        tip
                            .clone()
                            .lerp(b, 0.55)
                            .add(V(0.04, 0.075, -0.04))
                            .toArray(),
                        tip.toArray(),
                    ],
                    0.014,
                    5
                )
                for (let k = 0; k < 32; k++) {
                    const phi = k * 2.41 + rand() * 0.6
                    leaf.position.lerpVectors(b, tip, rand()).add(V(Math.cos(phi) * 0.132, 0.08 * rand(), Math.sin(phi) * 0.132))
                    leaf.rotation.set(rand() * 1.44, phi, 0.41 + rand() * 0.84)
                    leaf.scale.set(0.067 + 0.106 * rand(), 0.022 + rand() * 0.016, 0.011)
                    leaf.updateMatrix()
                    leaves.setMatrixAt(count, leaf.matrix)
                    color.setHSL(0.158 + 0.075 * rand(), 0.32 + 0.31 * rand(), 0.07 + 0.17 * rand())
                    leaves.setColorAt(count++, color)
                }
            }
        }
        leaves.count = count
        leaves.castShadow = true
        tree.add(leaves)
        actions.push((l, p, a) => {
            emitter.position.set(p.x + 0.94, floor, p.z - 1.91)
            tree.scale.set(1.2, 1.18, 1.16)
            tree.rotation.y = a * 1.84
        })
    }

    if (id === 'skylight') {
        const graphite = material(0x262427, 0.83, 0.05, 'concrete', 0.25),
            liner = material(0xc2bfb8, 0.76, 0, 'lime', 0.46)
        liner.emissive.set(0x797a79)
        far.position.z = -6.72
        far.scale.x = 2.2
        for (const s of [-1, 1]) box(group, graphite, s * 9, 1.57, 0, 0.44, 8.45, 13.8)

        for (const s of [-1, 1]) {
            const panel = box(emitter, graphite, 0, 0, 0, 10, 0.19, 20.65)
            const side = box(emitter, liner, 0, 0.48, 0, 0.17, 1.08, 7.4)
            const lintel = box(emitter, liner, 0, 0.48, s * 3.72, 6, 1.08, 0.18)
            const surround = box(emitter, graphite, 0, 0, s * 7.02, 7.4, 0.19, 6.62)
            const curb = box(emitter, black, 0, 1.55, 0, 0.166, 0.125, 7.41)
            actions.push((l, p, a) => {
                const radius = 1.52 + 2.74 * a
                side.position.x = curb.position.x = s * (radius + 0.085)
                panel.position.x = s * (radius + 5)
                lintel.scale.x = radius / 3
                surround.scale.x = radius / 3.7
            })
        }
        const sky = new T.MeshBasicMaterial({color: 0xe0f1ff, side: T.DoubleSide})
        const clouds = exterior().clone()
        clouds.repeat.set(0.27, 0.214)
        clouds.offset.set(0.59, 0.775)
        clouds.needsUpdate = true
        sky.map = clouds
        const window = mesh(emitter, plane, sky, 0, 1.063, 0)
        window.rotation.x = pi / 2
        actions.push((l, p, a, on) => {
            emitter.rotation.y = 0
            emitter.position.copy(p)
            emitter.position.y -= 0.88
            window.scale.set(3.17 + 5.48 * a, 7.6, 1)
            sky.color.set(l.outside === 'sunset' ? 0xffcc95 : 0xffffff).multiplyScalar(on ? 1.28 : 0.04)
            liner.emissiveIntensity = on ? 1.13 : 0.04
        })
    }

    if (id === 'doorway') {
        const jamb = Object.assign(material(0x232825, 0.79, 0, 'lime', 0.37), {name: 'Wall'}),
            elm = material(0x18463e, 0.47, 0.04, 'walnut', 0.58),
            trim = material(0x235046, 0.49, 0.09, 'oak', 0.41)
        far.scale.set(1.84, 1.51, 1)
        const frame = new T.Group()
        emitter.add(frame)
        const height = 8.64,
            w = 3.98
        garden(frame, w, height, height * 0.5, -0.368)
        for (const s of [-1, 1]) {
            box(frame, jamb, s > 0 ? 2.68 : 4.46 * s, 5.38, 0, s > 0 ? 1.46 : 4.99, 10.76, 0.78, 0.021)
            box(frame, elm, s * 1.966, 4.3, 0.28, 0.21, 8.73, 0.28, 0.015)
            box(frame, trim, s * 2.115, 4.3, 0.416, 0.154, 8.75, 0.119, 0.011)
            box(frame, bronze, s * 1.88, 4.3, 0.42, 0.043, 8.68, 0.054)
        }
        box(frame, jamb, 0, 9.69, 0, 4, 2.17, 0.78)
        box(frame, elm, 0, 8.55, 0.32, 4.14, 0.19, 0.26, 0.015)
        box(frame, brass, 0, 0.027, 0, 3.93, 0.05, 0.96)
        const door = new T.Group()
        door.name = 'Door leaf'
        frame.add(door)
        door.position.set(1.875, 0.064, 0.49)
        box(door, elm, -1.88, 4.2, 0, 3.76, 8.4, 0.206, 0.023)
        for (const [y, h] of [
            [1.87, 2.83],
            [5.9, 4.04],
        ]) {
            for (const side of [-1, 1]) {
                box(door, trim, -1.88, y, side * 0.117, 2.79, h - 0.13, 0.053, 0.019)
                for (let j = 0; j < 3; j++)
                    for (const dir of [-1, 1]) {
                        const r = 1.4 + j * 0.074,
                            ht = h / 2 - 0.079 + j * 0.074
                        box(door, j === 1 ? elm : trim, -1.88 + dir * r, y, side * (0.153 + 0.017 * j), 0.081, 2 * ht, 0.074, 0.019)
                        box(door, j === 1 ? elm : trim, -1.88, y + dir * ht, side * (0.153 + 0.017 * j), 2 * r + 0.06, 0.081, 0.074, 0.019)
                    }
            }
        }
        box(door, brass, -3.51, 3.56, 0.13, 0.19, 0.724, 0.07, 0.035)
        cylinder(door, brass, -3.51, 3.71, 0.242, 0.082, 0.27).rotation.x = pi / 2
        box(door, brass, -3.27, 3.72, 0.366, 0.56, 0.093, 0.093, 0.042)
        for (const h of [0.61, 3.8, 7.69]) cylinder(door, brass, 0, h, 0.061, 0.072, 0.362)
        actions.push((l, p, a) => {
            emitter.rotation.y = 0.825 + (l.angle + 93) * 0.01745
            emitter.position.z = p.z + 0.72
            emitter.position.x -= 0.38
            door.rotation.y = 0.97 * a
        })
    }

    if (id === 'lamp') {
        const base = material(0x362114, 0.24, 0.28, 'walnut', 0.27)
        const inlay = material(0xd59642, 0.25, 0.83)
        inlay.emissive.set(0x431d04)
        const linen = live(new T.MeshBasicMaterial({color: 0xffba5e, side: T.DoubleSide, vertexColors: true}), 'Shade linen')
        const stem = [
            [0, 0],
            [0.55, 0],
            [0.57, 0.081],
            [0.54, 0.17],
            [0.45, 0.18],
            [0.43, 0.27],
            [0.29, 0.29],
            [0.12, 0.4],
            [0.07, 0.58],
            [0.13, 0.62],
            [0.12, 0.71],
            [0.069, 0.72],
            [0.076, 0.89],
            [0.176, 1.29],
            [0.151, 1.36],
            [0.08, 1.41],
            [0.137, 1.49],
            [0.124, 1.58],
            [0.079, 1.62],
            [0.092, 1.93],
        ]
        const turn = (parent, m, profile, x, y, z) =>
            mesh(
                parent,
                new T.LatheGeometry(
                    profile.map(a => new T.Vector2(...a)),
                    80
                ),
                m,
                x,
                y,
                z
            )
        const stand = [
            [0, 0],
            [1, 0],
            [1.08, 0.087],
            [1.04, 0.21],
            [0.66, 0.28],
            [0.28, 0.42],
            [0.17, 0.78],
            [0.143, 1.41],
            [0.21, 1.94],
            [0.33, 2.19],
            [0.64, 2.52],
            [1.13, 2.55],
            [1.14, 2.67],
            [1.09, 2.74],
            [0, 2.74],
        ]
        turn(emitter, base, stand, 0, 0, 0)
        contact(emitter, 0, 0, 0, 4.32, 4.32, 0.97)
        for (let i = 0; i < 10; i++) {
            const a = i * 0.2 * pi,
                c = Math.cos(a),
                s = Math.sin(a)
            tube(
                emitter,
                bronze,
                [
                    [0.9 * c, 0.19, 0.9 * s],
                    [0.41 * c, 0.63, 0.41 * s],
                    [0.35 * c, 1.59, 0.35 * s],
                    [0.88 * c, 2.5, 0.88 * s],
                ],
                0.056
            )
        }
        for (const h of [0.19, 2.55, 2.68]) ring(emitter, inlay, 0, h, 0, h === 0.19 ? 1.03 : 1.14, 0.021)
        turn(emitter, inlay, stem, 0, 2.74, 0)
        for (const h of [2.93, 3.03, 3.46, 4.05, 4.31]) ring(emitter, brass, 0, h, 0, h < 3 ? 0.55 : h < 3.2 ? 0.389 : 0.14, 0.027)
        const shade = new T.Group()
        shade.name = 'Shade'
        emitter.add(shade)
        shade.position.y = 5.184
        const geom = new T.CylinderGeometry(0.987, 1.59, 2.19, 160, 18, true),
            attr = geom.attributes.position,
            col = []
        for (let j = 0; j < attr.count; j++) {
            const r = (j % 161) % 2 ? 0.944 : 1,
                y = attr.getY(j)
            attr.setX(j, attr.getX(j) * r)
            attr.setZ(j, attr.getZ(j) * r)
            const light = ((j % 161) % 2 ? 0.8 : 2.45) * (0.64 + 0.79 * Math.exp(-y * y * 1.9))
            col.push(light, light, light)
        }
        geom.computeVertexNormals()
        geom.setAttribute('color', new T.Float32BufferAttribute(col, 3))
        mesh(shade, geom, linen, 0, 0, 0)
        for (const y of [-1, 1]) {
            for (let s = 0; s < 3; s++) ring(shade, inlay, 0, (1.094 - s * 0.042) * y, 0, (y > 0 ? 0.98 : 1.58) - 0.012 * s * y, 0.019)
        }
        cylinder(shade, material(0x392c1b), 0, 1.17, 0, 0.068, 0.19)
        const light = new T.PointLight(0xffaa52, 0, 0, 2)
        glow.add(light)
        light.position.y = 4.37
        tube(
            emitter,
            rubber,
            [
                [0.28, 2.84, 0],
                [1.27, 2.59, 0],
                [1.53, 0.15, 0],
                [2.1, 0.037, -0.1],
                [3.9, 0.042, -0.72],
            ],
            0.024
        )
        far.scale.set(2.4, 1.45, 1)
        far.position.z = -4.6
        for (const x of [-6, -5.8, -2.86, -2.7, 3.61, 3.77, 6.38, 6.54]) {
            box(group, bronze, x, 1.73, -4.38, 0.083, 8.85, 0.09, 0.009)
            box(group, inlay, x, 1.73, -4.32, 0.014, 8.85, 0.018)
        }
        for (const s of [-1, 1])
            for (let j = 0; j < 3; j++) {
                const x = 5.06 + s * (0.1 + 0.092 * j)
                tube(
                    group,
                    brass,
                    [
                        [x, -2.65, -4.31],
                        [x, 0.61, -4.31],
                        [x, 3.63 - 0.6 * j, -4.31],
                        [5.02 + s * 1.27, 5.68 - 0.51 * j, -4.31],
                    ],
                    0.035,
                    56
                )
            }
        box(group, base, 0, -2.45, -4.26, 16, 0.43, 0.22)
        box(group, inlay, 0, -2.21, -4.22, 16, 0.038, 0.26)
        const velvet = material(0x7f472a, 0.91, 0.01, 'silk', 0.71)
        for (let j = 0; j < 25; j++) cylinder(group, velvet, -6.7 + j * 0.102, 1.69, -3.22 + 0.134 * Math.sin(j * 1.63), 0.171, 8.92)
        const chair = new T.Group()
        chair.name = 'Lounge chair'
        group.add(chair)
        chair.position.set(-6, floor, 1.28)
        const cushion = material(0x875333, 0.89, 0, 'silk', 0.81)
        cylinder(chair, cushion, 0, 0.83, 0, 1.44, 0.83)
        for (let j = 0; j < 15; j++) {
            const a = (j - 7) * 0.156
            const o = box(chair, cushion, Math.sin(a) * 1.34, 1.69, -Math.cos(a) * 1.34, 0.28, 2.6 - 0.73 * Math.abs(a), 0.45, 0.135)
            o.rotation.y = -a
        }
        for (const x of [-1, 1]) for (const z of [-0.74, 0.74]) cylinder(chair, bronze, x, 0.28, z, 0.069, 0.56)
        actions.push((l, p, a, on, s, d) => {
            emitter.rotation.y = pi
            light.intensity = on ? 8 * d * d : 0
            light.distance = 6 * d
            linen.color.set(l.color).multiplyScalar(on ? 1.14 : 0.043)
            shade.scale.set(0.83 + a * 0.5, 1, 0.83 + a * 0.5)
        })
    }

    if (id === 'neon') {
        shell()
        far.position.set(1.77, 1.56, -5.4)
        far.scale.set(1.54, 1.33, 1)
        const right = new T.Group()
        group.add(right)
        right.userData.index = 1
        for (const [side, parent] of [
            [-1, emitter],
            [1, right],
        ]) {
            const path =
                side < 0
                    ? [
                          [-1.84, 2.3, 0],
                          [-1.82, 3.85, 0],
                          [-0.65, 5.59, 0],
                          [1.13, 6.4, 0],
                          [2.63, 6.14, 0],
                          [2.85, 5.12, 0],
                          [0.58, 3.78, 0],
                          [-1.03, 2.18, 0],
                      ]
                    : [
                          [0, 2.02, 0],
                          [0, 4.01, 0],
                          [0, 7.14, 0],
                      ]
            const color = side < 0 ? 0xff0872 : 0x00dbff
            const layers = []
            for (const [r, alpha] of [
                [0.066, 1],
                [0.099, 0.81],
                [0.135, 0.39],
                [0.194, 0.16],
                [0.288, 0.071],
                [0.41, 0.033],
                [0.61, 0.011],
            ]) {
                const m = new T.MeshBasicMaterial({
                    color,
                    transparent: alpha < 1,
                    opacity: alpha,
                    toneMapped: false,
                    blending: alpha < 1 ? T.AdditiveBlending : T.NormalBlending,
                    depthWrite: alpha === 1,
                })
                if (alpha === 1) live(m, 'Tube')
                const bulb = tube(parent, m, path, r, side < 0 ? 140 : 8, side < 0)
                if (alpha === 1) bulb.name = 'Bulb'
                layers.push([bulb, m, alpha])
                bulb.renderOrder = 2
            }
            const x = side < 0 ? -0.69 : 0.24
            for (const z of [-0.88, 0.56]) {
                box(parent, black, x, 0.42, z, side < 0 ? 2.9 : 1.76, 0.124, 0.162, 0.027)
                for (const sign of [-1, 1]) caster(parent, x + sign * (side < 0 ? 1.31 : 0.78), z)
            }
            for (const xx of [x - 0.5, x + 0.5]) box(parent, black, xx, 0.42, -0.18, 0.19, 0.126, 1.59, 0.014)
            const h = side < 0 ? 5.62 : 7.21
            cylinder(parent, steel, x, h * 0.5 + 0.23, -0.18, 0.054, h - 0.42)
            for (const y of [0.55, 2.14, 3.97, h]) {
                cylinder(parent, black, x, y, -0.18, 0.093, 0.15)
                box(parent, steel, x, y, -0.065, 0.104, 0.092, 0.28, 0.018)
            }
            tube(
                parent,
                rubber,
                [
                    [side < 0 ? -1.84 : 0, 2.27, -0.086],
                    [x - 0.62, 0.29, -0.29],
                    [x - 1.05, 0.03, -0.78],
                    [x - 1.62, 0.025, -1.44],
                    [x - 2.89, 0.025, -1.64],
                ],
                0.024
            )
            actions.push((l, p, a, on, s, d, ctr, pose) => {
                const other = s.lamps[1],
                    lamp = side < 0 ? l : other
                if (!lamp || (side > 0 && !lamp.straight)) {
                    parent.visible = false
                    return
                }
                const q = pose(lamp, d, ctr).pos.divideScalar(d)
                parent.position.set(q.x, floor, q.z)
                parent.rotation.y = side < 0 ? 0.04 : -0.32
                const active = s.solo < 0 ? lamp.on : s.solo === (side < 0 ? 0 : 1)
                parent.visible = !photo || lamp.showSource
                if (side > 0) u.secondAt.value.copy(q)
                for (const [bulb, m, alpha] of layers) {
                    bulb.scale.x = side < 0 ? 0.61 + lamp.amount * 0.6 : 0.59 + lamp.amount * 0.61
                    m.color.set(lamp.color).multiplyScalar(active ? 1.6 : 0.016)
                    if (alpha === 1 && active) m.color.lerp(new T.Color(0xffffff), 0.48)
                }
            })
        }
        const liquor = material(0xa26227, 0.24, 0.37)
        liquor.emissive.set(0x351900)
        for (let j = 0; j < 4; j++) {
            const y = 0.82 + j * 1.05
            box(group, wood, -7.43, y, -5.32, 3.16, 0.12, 0.74)
            box(group, new T.MeshBasicMaterial({color: 0xffaa43}), -7.43, y - 0.045, -4.955, 3.11, 0.035, 0.081)
            for (let b = 0; b < 10; b++) {
                const x = -8.82 + b * 0.301,
                    h = 0.36 + 0.15 * Math.cos(b * 97 + j)
                cylinder(group, liquor, x, y + h / 2 + 0.06, -5.24, 0.085, h)
                cylinder(group, brass, x, y + h + 0.15, -5.24, 0.04, 0.18)
            }
        }
        for (let i = 0; i < 6; i++) box(group, black, 0, 7.38, -5 + i * 2.35, 18, 0.1, 0.12)
    }

    if (id === 'candles') {
        shell()
        far.position.z = -3.25
        far.scale.set(0.92, 1, 1)
        const alcove = material(0x47332a, 0.85, 0.06, 'concrete', 0.29)
        for (const s of [-1, 1]) {
            box(group, alcove, s * 4.11, 1.8, -1.31, 0.92, 8.9, 4.2, 0.038)
            box(group, bronze, s * 3.63, 1.68, 0.77, 0.018, 8.65, 0.065)
        }
        box(group, alcove, 0, 6.12, -1.31, 8.98, 0.58, 4.2, 0.028)
        const cluster = new T.Group()
        emitter.add(cluster)
        cluster.scale.set(0.83, 0.83, 0.83)
        const wicks = material(0x21140c, 0.97)
        const light = new T.PointLight(0xff9430, 0, 0, 2)
        glow.add(light)
        light.position.y = 3.41
        for (const [x, z, h, r] of [
            [-0.144, -0.14, 0.89, 0.129],
            [0.08, -0.12, 0.633, 0.104],
            [-0.303, 0.091, 0.5, 0.134],
            [-0.037, 0.14, 0.303, 0.111],
            [-0.207, 0.27, 0.195, 0.092],
        ]) {
            const wax = live(material(0xf2c78a, 0.53, 0.02), 'Wax')
            const g = new T.CylinderGeometry(r, r, h, 64, 10),
                v = g.attributes.position
            for (let i = 0; i < v.count; i++) {
                const f = Math.atan2(v.getX(i), v.getZ(i)),
                    a = 1 + 0.013 * Math.sin(19 * f) + 0.009 * Math.sin(11 * f)
                v.setXYZ(
                    i,
                    v.getX(i) * a,
                    v.getY(i) + (v.getY(i) > h * 0.49 ? 0.007 * Math.sin(6 * f) + 0.005 * Math.sin(15 * f) : 0),
                    v.getZ(i) * a
                )
            }
            g.computeVertexNormals()
            wax.emissive.set(0xffa245)
            wax.onBeforeCompile = s => {
                s.vertexShader =
                    'varying float wickDepth;\n' +
                    s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nwickDepth=uv.y;')
                s.fragmentShader =
                    'varying float wickDepth;\n' +
                    s.fragmentShader.replace(
                        '#include <emissivemap_fragment>',
                        '#include <emissivemap_fragment>\ntotalEmissiveRadiance*=.038+.89*pow(wickDepth,4.5);'
                    )
            }
            mesh(cluster, g, wax, x, h / 2, z)
            contact(cluster, x, 0, z, r * 4, r * 4)
            cylinder(cluster, wicks, x, h + 0.014, z, 0.006, 0.045)
            const flame = new T.Group()
            flame.name = 'Flame ' + (cluster.children.filter(o => o.name).length + 1)
            cluster.add(flame)
            flame.position.set(x, h + 0.012, z)
            const pts = [
                [0, 0],
                [0.013, 0.004],
                [0.019, 0.039],
                [0.013, 0.078],
                [0.005, 0.117],
                [0, 0.14],
            ]
            for (const [n, radius] of [1, 1.52, 2.17, 3.76, 5.1].entries()) {
                const fire = new T.MeshBasicMaterial({
                    color: n ? 0xff780b : 0xffedb3,
                    transparent: n > 0,
                    toneMapped: false,
                    opacity: n ? 0.4 / (n * n) : 1,
                    depthWrite: n === 0,
                    blending: n ? T.AdditiveBlending : T.NormalBlending,
                })
                const flameMesh = mesh(
                    flame,
                    new T.LatheGeometry(
                        pts.map(a => new T.Vector2(...a)),
                        28
                    ),
                    fire,
                    0,
                    0,
                    0
                )
                flameMesh.scale.set(radius, 1 + n * 0.046, radius)
            }
            actions.push((l, p, a, on, s, d) => {
                wax.emissiveIntensity = on ? 0.72 + a * 0.72 : 0
                flame.visible = on
                flame.scale.y = 0.28 + 1.12 * a
                light.intensity = on ? d * d * 1.14 * (0.3 + a) : 0
                light.distance = 6 * d
            })
        }
        actions.push((l, p) => {
            emitter.position.set(p.x + 0.056, 0, p.z - 0.042)
            emitter.rotation.y = 0
        })
    }

    if (id === 'window') {
        shell()
        const w = 4.8,
            h = 7.86
        framing(emitter, w, h)
        garden(emitter, w, h, h / 2 + 0.75, -0.09)
        box(emitter, bronze, 0, h / 2 + 0.75, 0.02, 0.095, h, 0.137, 0.012)
        for (const s of [-1, 1]) {
            const rail = box(emitter, bronze, 0, 0, 0.02, w, 0.105, 0.137, 0.01)
            rail.name = s > 0 ? 'Upper rail' : 'Lower rail'
            actions.push((l, p, a) => (rail.position.y = h / 2 + 0.75 + s * h * (0.06 + 0.19 * a)))
            for (let j = 0; j < 3; j++) cylinder(emitter, brass, s * (w / 2 - 0.03), 1.3 + 3.1 * j, 0.126, 0.037, 0.167)
        }
    }
    const objects = {
        window: 'window',
        sun: 'rolling-silk',
        curtain: 'curtain',
        blinds: 'blinds',
        foliage: 'olive-tree',
        doorway: 'door',
        lamp: 'reading-lamp',
        neon: 'neon-loop',
        candles: 'candles',
    }
    if (objects[id]) fromInventory(emitter, objects[id])
    const chair = group.getObjectByName('Lounge chair')
    if (chair) fromInventory(chair, 'lounge-chair')
    function place(s, d, center, pose) {
        const l = s.lamps[0],
            a = l.amount,
            {pos, aim} = pose(l, d, center),
            p = pos.clone().divideScalar(d)
        const on = s.solo < 0 ? l.on : s.solo === 0
        const eye = new T.PerspectiveCamera()
        eye.position.copy(p)
        eye.lookAt(aim.clone().divideScalar(d))
        eye.rotateZ((l.roll * pi) / 180)
        u.slot.value
            .makeRotationFromQuaternion(eye.quaternion)
            .transpose()
            .multiply(new T.Matrix4().makeTranslation(-p.x, -p.y, -p.z))
        u.pattern.value.set(l.pattern || 0, Math.tan(((l.cone || 45) * pi) / 360), l.feather || 0.035, l.shift || 0)
        u.sizeUnit.value = d
        u.keyAt.value.copy(p)
        u.keyTint.value.set(l.color)
        u.energy.value = on ? 2 ** ((l.ev - (l.meter ?? l.ev)) * 0.75) : 0
        u.aperture.value = a
        emitter.position.set(p.x, floor, p.z)
        emitter.rotation.y = Math.atan2(-p.x, -p.z) - 0.72
        emitter.visible = !photo || l.showSource

        if (id === 'neon') {
            const c = s.lamps[1]
            u.lit.value = c?.straight && (s.solo < 0 ? c.on : s.solo === 1) ? 2 ** (c.ev - 2.23) : 0
        }

        for (const fn of actions) fn(l, p, a, on, s, d, center, pose)
        glow.position.copy(emitter.position)
        glow.quaternion.copy(emitter.quaternion)
    }
    return {group, emitter, place, deckMesh}
}
