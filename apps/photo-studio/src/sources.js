import * as T from 'threepipe'
import {ASSETS, SETS} from './assets.js'
import {placeIDs, placePicture, places} from './places.js'
// name, control, default value, optical profile, reference material
export const sources = {
    window: ['Garden window', 'Crossbar spacing', 0.58, 0],
    sun: ['Noonday sun', 'Sun height', 0.7, 0],
    curtain: ['Linen curtain', 'Gather', 0.75, 0],
    blinds: ['Wood blinds', 'Slat opening', 0.53, 7],
    foliage: ['Olive shade', 'Branch position', 0.53, 8],
    skylight: ['Roof lantern', 'Opening', 0.77, 1],
    doorway: ['Open doorway', 'Door opening', 0.41, 9],
    lamp: ['Reading lamp', 'Shade flare', 0.67, 0],
    neon: ['Neon loop', 'Loop width', 0.65, 0],
    candles: ['Candlelight', 'Flame height', 0.62, 0],
}
export const ids = Object.keys(sources)
const SHORT = ['Window', 'Sun', 'Curtain', 'Blinds', 'Olive tree', 'Skylight', 'Doorway', 'Lamp', 'Neon', 'Candles']
/** Every place to shoot in: the four studios, then the sets with a light of their own. [value of the picker, short name, picture in SETS, name] */
export const sets = [
    ['Light box', 'Lightbox', 'studios/lightbox', 'Jewelry Lightbox'],
    ['Tabletop', 'Atelier', 'studios/atelier', 'Product Atelier'],
    ['Studio', 'Loft', 'studios/loft', 'Portrait Loft'],
    ['Soundstage', 'Soundstage', 'studios/soundstage', 'Automotive Soundstage'],
    ...ids.map((id, i) => ['set:' + id, SHORT[i], 'sources/' + id, sources[id][0]]),
    ...placeIDs.map(id => ['place:' + id, places[id].short, placePicture(id), places[id].name]),
]
/** The address of a picture of `sets` */
export const setPicture = name => (name.startsWith('https:') ? name : SETS + name + '.webp')
export function makeSources(panel, rig) {
    const src = (id, a, b, r, w, h, power, tint, extra = {}) => ({
        ...panel(sources[id][0], a, b, r, w, h, power, tint),
        kind: 'panel',
        source: id,
        amount: sources[id][2],
        meter: power,
        pattern: sources[id][3],
        cone: 47,
        feather: 0.025,
        roll: 0,
        shift: 0,
        showSource: true,
        outside: 'daylight',
        ...extra,
    })
    const card = (a, ev, color = '#fff9e9') => panel('Bounce card', a, 20, 1.64, 0.54, 1.38, ev, color)
    const edge = (a, ev, color = '#ffeecc') => panel('Edge strip', a, 16, 1.32, 0.17, 1.51, ev, color)
    const add = (bg, ambient, lamps, ev, surface = 'lime', sheen = 0.15) =>
        rig(lamps[0].name, bg, ambient, lamps, ev, sheen, surface, 0.58, 0.22)
    add('#c2c8d0', 0.53, [src('window', -92, 13, 3.95, 4.6, 6.8, -2.22, '#eff7ff'), card(70, -2.6), edge(139, 0.27)], -0.52)
    add('#f2cca4', 0.6, [src('sun', -57, 53, 2.65, 0.4, 0.4, 3.91, '#fff0ca'), card(65, -1.48, '#bbe0ff'), edge(-139, 0.05)], -0.48)
    add('#f3d7cf', 0.8, [src('curtain', -94, 14, 4.38, 5.8, 6.85, -2.48, '#fff0de'), card(49, -1.35), edge(151, 0.2)], -0.3, 'silk')
    add(
        '#bc896b',
        0.15,
        [
            src('blinds', -82, 22, 4.24, 0.7, 0.8, 3.05, '#ffe2af', {roll: -8, cone: 28, feather: 0.035}),
            edge(139, 0.42),
            card(63, -3.1, '#c7defd'),
        ],
        -0.54
    )
    add(
        '#dbbe93',
        0.32,
        [
            src('foliage', -79, 29, 4.35, 0.86, 0.8, 3.23, '#ffe4aa', {roll: -7, cone: 23, feather: 0.067}),
            edge(120, 0.14),
            card(48, -2.6, '#d9ffd6'),
        ],
        -0.63
    )
    add(
        '#57585f',
        0.22,
        [src('skylight', -17, 86, 4.88, 4.7, 4.25, 0.12, '#eaf4ff', {feather: 0.3, cone: 38}), edge(-103, -0.52), card(63, -1.9)],
        -0.47,
        'concrete'
    )
    add(
        '#47504b',
        0.12,
        [
            src('doorway', -93, 19, 4.04, 0.81, 0.85, 3.19, '#ffda96', {roll: -11, cone: 41, feather: 0.065}),
            edge(138, -0.04),
            card(48, -2.5, '#c8f7ff'),
        ],
        -0.32
    )
    add(
        '#815139',
        0.32,
        [src('lamp', -123, 27, 3.54, 2.42, 1.95, 0.04, '#ffc176'), edge(142, -0.32), card(34, -1.3, '#ffdab0')],
        -0.24,
        'walnut',
        0.32
    )
    add(
        '#272335',
        0.13,
        [
            src('neon', -114, 13, 3.91, 0.24, 4.93, 2.19, '#ff167c'),
            src('neon', 107, 12, 5.82, 0.22, 5.12, 2.46, '#1decff', {name: 'Cyan tube', straight: true}),
            card(30, -1.74, '#b6deff'),
        ],
        -0.36,
        'bench',
        0.58
    )
    add(
        '#74462c',
        0.21,
        [src('candles', -134, 3, 0.914, 0.38, 0.39, 2.05, '#ffaf54'), edge(131, -0.45, '#ff983f'), card(36, -1.55, '#ffd29b')],
        -0.13,
        'concrete',
        0.25
    )
}
// Derive photographic emitters from one editable prop. Never mutate the saved shot.
export function resolve(l) {
    if (!l?.source) return l
    const x = l.amount
    switch (l.source) {
        case 'sun':
            return {...l, elevation: 9 + 71 * x}
        case 'blinds':
        case 'foliage':
        case 'doorway':
            return {...l, shift: x}
        case 'curtain':
            return {...l, w: l.w * (1.15 - 0.75 * x), ev: l.ev + 0.65 * x}
        case 'skylight':
            return {...l, w: l.w * (0.35 + x), h: l.h * (0.35 + x), cone: 14 + 34 * x}
        case 'neon':
            return {...l, w: l.w * (0.6 + x)}
        case 'lamp':
            return {...l, w: l.w * (0.58 + x * 0.75)}
        case 'candles':
            return {...l, ev: l.ev + Math.log2(0.24 + 1.3 * x)}
        default:
            return l
    }
}
const panorama = {}
function outside(id) {
    if (!panorama[id]) {
        const tex = new T.TextureLoader().load(ASSETS + 'pictures/' + id + '-scene.webp')
        tex.colorSpace = T.SRGBColorSpace
        tex.wrapS = T.RepeatWrapping
        panorama[id] = tex
        // Reuse the studio's full, linear outdoor panorama when it arrives.
        fetch(ASSETS + 'environments/' + id + '.exr')
            .then(r => r.arrayBuffer())
            .then(data => {
                const raw = new T.EXRLoader().setDataType(T.HalfFloatType).parse(data)
                const hdr = new T.DataTexture(raw.data, raw.width, raw.height, T.RGBAFormat, T.HalfFloatType)
                hdr.minFilter = hdr.magFilter = T.LinearFilter
                hdr.wrapS = T.RepeatWrapping
                hdr.needsUpdate = true
                panorama[id] = hdr
                window.dispatchEvent(new Event('outside-ready'))
            })
            .catch(() => {})
    }
    return panorama[id]
}
const V = (...a) => new T.Vector3(...a)
const pi = Math.PI
const cube = new T.BoxGeometry(),
    ball = new T.SphereGeometry(0.5, 18, 12),
    tube = new T.CylinderGeometry(0.5, 0.5, 1, 32)
const metal = new T.MeshStandardMaterial({color: 0x403931, metalness: 0.71, roughness: 0.29}),
    brass = new T.MeshStandardMaterial({color: 0xbe8d4f, metalness: 0.78, roughness: 0.26})
const chalk = new T.MeshStandardMaterial({color: 0xddd2bf, roughness: 0.82}),
    timber = new T.MeshStandardMaterial({color: 0x76442b, roughness: 0.48})
const green = new T.MeshStandardMaterial({color: 0x205552, roughness: 0.6}),
    wax = new T.MeshStandardMaterial({color: 0xffdfad, roughness: 0.48})
export function fixture(id) {
    const group = new T.Group(),
        head = new T.Group(),
        base = new T.Group()
    group.add(head, base)
    base.visible = false
    const glow = new T.MeshBasicMaterial({side: T.DoubleSide})
    function mesh(g, m, x, y, z, w = 1, h = 1, d = 1, parent = head) {
        const o = new T.Mesh(g, m)
        parent.add(o)
        o.position.set(x, y, z)
        o.scale.set(w, h, d)
        return o
    }
    const box = (...p) => mesh(cube, ...p),
        rod = (...p) => mesh(tube, ...p)
    const dynamic = [],
        wheels = []
    const opening = ['window', 'doorway', 'blinds', 'curtain', 'foliage', 'skylight'].includes(id)
    let pane
    if (opening) {
        const mat = new T.ShaderMaterial({
            side: T.DoubleSide,
            uniforms: {field: {value: null}, gain: {value: 1}},
            vertexShader:
                'varying vec3 wp;void main(){vec4 p=modelMatrix*vec4(position,1.);wp=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
            fragmentShader: `varying vec3 wp;uniform sampler2D field;uniform float gain;
     void main(){
       vec3 d=normalize(wp-cameraPosition);
       vec2 st=vec2(.50+atan(d.z,d.x)*.15915565,.49+asin(clamp(d.y,-1.,1.))*.31831);
       vec3 c=texture2D(field,st).rgb;
       gl_FragColor=vec4((c*.94+vec3(.15,.18,.22))*gain,1.);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
     }`,
        })
        pane = box(mat, 0, 0, 0.035, 1, 1, 0.002)
        for (const sign of [-1, 1]) {
            box(chalk, 0.54 * sign, 0, 0.015, 0.08, 1.14, 0.11)
            box(chalk, 0, 0.535 * sign, 0.015, 1, 0.07, 0.11)
            box(metal, 0.49 * sign, 0, -0.022, 0.024, 1, 0.03)
            box(metal, 0, 0.492 * sign, -0.022, 1, 0.016, 0.03)
        }
    }
    if (id === 'window') {
        box(metal, 0, 0, -0.025, 0.016, 1, 0.03)
        for (const s of [-1, 1]) dynamic.push(box(metal, 0, s / 6, -0.025, 1, 0.014, 0.027))
    }
    if (id === 'blinds') {
        for (let j = 0; j < 13; j++) dynamic.push(box(timber, 0, (j - 6) / 13, -0.045, 0.978, 0.011, 0.097))
        for (const s of [-1, 1]) {
            box(brass, s * 0.415, 0, -0.097, 0.004, 1, 0.004)
            box(brass, s * 0.404, 0, -0.097, 0.003, 1, 0.004)
        }
        box(brass, 0, 0.509, -0.046, 1.04, 0.046, 0.068)
    }
    if (id === 'curtain') {
        const g = new T.PlaneGeometry(1, 1, 128, 28),
            a = g.attributes.position
        for (let i = 0; i < a.count; i++) {
            const x = a.getX(i),
                y = a.getY(i)
            a.setZ(i, 0.032 * Math.sin(78 * x + 1.2 * y) + 0.007 * Math.sin(145 * x + y) - 0.09 * (0.5 - y) * Math.cos(6 * x))
        }
        g.computeVertexNormals()
        const voile = new T.MeshStandardMaterial({
            color: 0xfff1e2,
            transparent: true,
            opacity: 0.8,
            side: T.DoubleSide,
            roughness: 0.9,
            emissive: 0xdbc7ac,
            emissiveIntensity: 0.5,
        })
        for (const s of [-1, 1]) dynamic.push(mesh(g, voile, 0.25 * s, 0, -0.12, 0.5, 1.07, 1))
        box(brass, 0, 0.54, -0.1, 1.24, 0.016, 0.025)
    }
    if (id === 'doorway') {
        const door = new T.Group()
        head.add(door)
        door.position.set(0.5, 0, -0.04)
        dynamic.push(door)
        box(green, -0.5, 0, 0, 1, 1, 0.048, door)
        for (const y of [-0.23, 0.24]) for (const x of [-0.73, -0.27]) box(green, x, y, -0.03, 0.35, 0.39, 0.027, door)
        box(brass, -0.93, 0, -0.05, 0.042, 0.114, 0.02, door)
        box(brass, -0.87, 0, -0.09, 0.16, 0.019, 0.027, door)
    }
    if (id === 'foliage') {
        const leaf = new T.MeshStandardMaterial({color: 0x5e7644, roughness: 0.67})
        const trunk = new T.Group()
        head.add(trunk)
        dynamic.push(trunk)
        for (let j = 0; j < 7; j++) {
            const path = new T.CatmullRomCurve3([
                V(-0.41, -0.54, -0.09),
                V(-0.36, -0.2, -0.12),
                V(-0.3 + 0.09 * j, 0.22 - 0.07 * j, -0.14),
                V(-0.53 + 0.16 * j, 0.5 - 0.17 * Math.sin(j * 1.4), -0.14),
            ])
            mesh(new T.TubeGeometry(path, 14, 0.004, 5, false), timber, 0, 0, 0, 1, 1, 1, trunk)
            for (let i = 0; i < 43; i++) {
                const p = path.getPoint(0.42 + (0.57 * i) / 43),
                    s = i % 2 ? 1 : -1
                const o = mesh(ball, leaf, p.x + s * 0.035, p.y, p.z + 0.043 * Math.cos(i * 5 + j), 0.105, 0.024, 0.015, trunk)
                o.rotation.set(i * 0.81, 0.6 * Math.sin(j + i), s * (0.4 + 0.45 * Math.cos(i * 7)))
            }
        }
        rod(timber, -0.41, -0.53, -0.15, 0.23, 0.21, 0.22)
    }
    if (id === 'sun') {
        mesh(ball, glow, 0, 0, 0, 0.95, 0.95, 0.95)
        for (const r of [0.61, 0.74]) mesh(new T.TorusGeometry(r, 0.012, 6, 48), brass, 0, 0, 0)
    }
    if (id === 'lamp') {
        const g = new T.CylinderGeometry(0.315, 0.5, 0.78, 128, 3, true),
            a = g.attributes.position
        for (let i = 0; i < a.count; i++) {
            const f = i % 2 ? 0.966 : 1
            a.setX(i, a.getX(i) * f)
            a.setZ(i, a.getZ(i) * f)
        }
        g.computeVertexNormals()
        const fabric = new T.MeshStandardMaterial({side: T.DoubleSide, color: 0xffe2ae, emissive: 0xffc98e, emissiveIntensity: 0.88})
        dynamic.push(mesh(g, fabric, 0, 0, 0))
        for (const s of [-1, 1]) mesh(new T.TorusGeometry(s === 1 ? 0.315 : 0.498, 0.012, 8, 72), brass, 0, s * 0.39, 0).rotation.x = pi / 2
        mesh(ball, glow, 0, 0, 0, 0.27, 0.43, 0.27)
    }
    if (id === 'neon') {
        const curve = new T.CatmullRomCurve3(
            [V(-0.35, 0.42, 0), V(0.2, 0.46, 0), V(0.44, 0.29, 0), V(0.09, -0.06, 0), V(-0.33, -0.42, 0), V(-0.49, -0.19, 0)],
            true
        )
        dynamic.push(mesh(new T.TubeGeometry(curve, 96, 0.022, 10, true), glow, 0, 0, 0))
        dynamic.push(rod(glow, 0, 0, 0, 0.075, 0.94, 0.075))
        for (const s of [-1, 1]) box(metal, 0, s * 0.464, 0.045, 0.079, 0.034, 0.1)
    }
    if (id === 'candles') {
        for (const [x, y, z] of [
            [-0.7, -0.15, 0],
            [-0.32, 0.29, 0.15],
            [0.09, -0.05, -0.22],
            [0.5, 0.15, 0.11],
            [0.86, -0.42, 0.03],
        ]) {
            rod(wax, x, y - 0.59, z, 0.35, 1.18, 0.35)
            rod(metal, x, y + 0.034, z, 0.018, 0.09, 0.018)
            for (let i = 0; i < 6; i++)
                mesh(ball, wax, x + 0.16 * Math.sin(i), y - 0.06, z + 0.16 * Math.cos(i), 0.056, 0.17 + 0.075 * Math.sin(i * 17), 0.056)
            dynamic.push(mesh(ball, glow, x, y + 0.16, z, 0.084, 0.18, 0.084))
        }
    }
    const support = new T.Group()
    group.add(support)
    for (const x of opening ? [-1, 1] : [0]) {
        const leg = mesh(tube, metal, 0, 0, 0, 1, 1, 1, support)
        const foot = mesh(id === 'lamp' ? tube : cube, id === 'lamp' ? brass : metal, 0, 0, 0, 1, 1, 1, support)
        const balls = []
        if (opening) for (let j = 0; j < 2; j++) balls.push(mesh(ball, metal, 0, 0, 0, 1, 1, 1, support))
        wheels.push({x, leg, foot, balls})
    }
    const eye = new T.PerspectiveCamera()
    function updateSource(l, pos, aim, d, floor, on, selection, set) {
        group.position.copy(pos)
        eye.position.copy(pos)
        eye.lookAt(aim)
        head.quaternion.copy(eye.quaternion)
        head.rotateZ(((l.roll || 0) * pi) / 180)
        const vertical = ['lamp', 'candles', 'neon', 'window', 'doorway', 'blinds', 'curtain', 'foliage'].includes(id)
        if (vertical) {
            const yaw = Math.atan2(pos.x - aim.x, pos.z - aim.z)
            head.rotation.set(
                0,
                yaw + (['window', 'doorway', 'blinds', 'curtain', 'foliage'].includes(id) ? 0.8 * Math.sin(2 * yaw) : 0),
                0
            )
            if (id === 'neon') head.rotateZ(((l.roll || 0) * pi) / 180)
        }
        const a = l.amount
        let w = l.w,
            h = l.h
        if (['blinds', 'foliage', 'doorway'].includes(id)) {
            w = id === 'doorway' ? 1.34 : 1.95
            h = 2.58
        }
        if (id === 'neon') w = l.straight ? 0.67 : 0.82 + a * 0.76
        const z = id === 'lamp' || id === 'candles' ? w : Math.min(h, w)
        head.scale.set(d * w, d * h, d * z)
        if (pane) {
            pane.material.uniforms.field.value = outside(l.outside)
            pane.material.uniforms.gain.value = on ? 1.38 : 0.035
        }
        glow.color.set(l.color).multiplyScalar(on ? 4.5 : 0.05)
        if (id === 'blinds') for (const o of dynamic) o.rotation.x = (1 - a) * 1.15
        if (id === 'window') dynamic.forEach((o, i) => (o.position.y = (i ? 1 : -1) * (0.06 + 0.19 * a)))
        if (id === 'curtain')
            dynamic.forEach((o, i) => {
                o.scale.x = 0.12 + 0.4 * a
                o.position.x = (i ? 1 : -1) * (0.5 - o.scale.x / 2)
            })
        if (id === 'foliage') dynamic[0].rotation.z = (a - 0.5) * 0.7
        if (id === 'doorway') dynamic[0].rotation.y = -1.62 * a
        if (id === 'lamp') dynamic[0].material.emissiveIntensity = on ? 0.91 : 0.01
        if (id === 'neon') {
            dynamic[0].visible = !l.straight
            dynamic[1].visible = !!l.straight
        }
        if (id === 'candles')
            dynamic.forEach(o => {
                o.scale.y = 0.08 + 0.2 * a
                o.visible = on
            })
        support.visible = set && id !== 'sun' && id !== 'skylight' && id !== 'candles'
        if (id === 'lamp') support.visible = true
        support.rotation.y = vertical ? head.rotation.y : 0
        for (const {x, leg, foot, balls} of wheels) {
            const r = d * (id === 'lamp' ? 0.033 : 0.018),
                level = id === 'lamp' ? Math.max(floor, 0) : floor,
                dy = level - pos.y,
                span = Math.max(0.001, -dy - 0.35 * h * d)
            leg.position.set(x * w * d * 0.51, dy + span * 0.5, 0)
            leg.scale.set(2 * r, span, 2 * r)
            foot.position.set(leg.position.x, dy + 2 * r, 0)
            foot.scale.set(id === 'lamp' ? w * 0.54 * d : r * 4, r * 1.5, id === 'lamp' ? w * 0.54 * d : 0.55 * d)
            balls.forEach((o, j) => {
                o.position.set(leg.position.x, dy + r, (j ? 1 : -1) * 0.22 * d)
                o.scale.setScalar(r * 2.1)
            })
        }
    }
    return {group, updateSource}
}
