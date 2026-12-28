import {
    _testFinish, _testStart,
    AmbientLight2,
    Bone,
    BufferAttribute,
    BufferGeometry,
    DataTexture,
    DataUtils,
    DoubleSide,
    HalfFloatType,
    LinearFilter,
    LinearMipmapLinearFilter,
    LinearSRGBColorSpace,
    LoadingScreenPlugin,
    MathUtils,
    Mesh,
    NoColorSpace,
    PhysicalMaterial,
    ProgressivePlugin,
    RectAreaLight2,
    RGBAFormat,
    Skeleton,
    SkinnedMesh,
    SRGBColorSpace,
    SSAAPlugin,
    Texture,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {
    AreaLightShadowPlugin,
    createIrisMaps,
    EyePlugin,
    growHair,
    HairPlugin,
    IRIS_COLORS,
    PortraitCameraPlugin,
    SkinPlugin,
} from '@threepipe/plugin-human'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

// Two people who do not exist. Head mesh, skin maps, strands and shirt of both: "nobody" by Ediz Ege Mercan (MIT,
// https://github.com/EddizEge/nobody). Shape of the second one and the expressions: GNM by Google (Apache 2.0,
// https://github.com/google/gnm), carried over to that mesh.
const DATA = 'https://files.threepipe.org/a/5ecd2497ed0ed8c4/'

interface Quantized {min: number[], size: number[]}
interface FaceInfo {
    eyes: {L: number[], R: number[]}, eyeRadius: number, strands: number
    position: Quantized, hair_points: Quantized, shirt: Quantized
    morphs: Record<string, number>
}
type Pigment = [number, number]

const PEOPLE = {
    first: {file: 'a', iris: 'green', tone: 0, rootShade: 0},
    second: {file: 'b', iris: 'dark', tone: 0.7, rootShade: 1},
} as const
const PIGMENTS: Record<string, Pigment | null> = {natural: null, black: [6, 0], brown: [1.6, 0.2], auburn: [0.6, 1.4], blond: [0.2, 0.35], white: [0.02, 0]}
const EXPRESSIONS = {smile: 'Smile', pucker: 'Kiss', frown: 'Frown', blink: 'Close eyes'}
const VIEWS: Record<string, [number[], number[]]> = {
    'Three quarter': [[0.409, 0.083, 1.47], [-0.004, 0.004, 0.03]],
    Front: [[0, 0.03, 1.5], [0, 0.004, 0.03]],
    Side: [[1.45, 0.03, 0.15], [0, 0.004, 0.02]],
    Back: [[-0.5, 0.1, -1.4], [0, 0, 0]],
    'Close up': [[0.12, 0.03, 0.5], [0.012, 0.014, 0.08]],
}

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    renderScale: 'auto',
    msaa: true,
    rgbm: false,
    tonemap: false, // the portrait camera has its own curve
    plugins: [LoadingScreenPlugin, new ProgressivePlugin(64), SSAAPlugin, AreaLightShadowPlugin, HairPlugin, EyePlugin, new SkinPlugin(1024), new PortraitCameraPlugin(1.85)],
})

const state = {
    person: 'first' as keyof typeof PEOPLE,
    smile: 0, pucker: 0, frown: 0, blink: 0,
    turn: 0, nod: 0,
    follow: true, iris: 'green' as keyof typeof IRIS_COLORS, pupil: 1.6,
    tone: 0, scatter: 1, shine: 1, pores: 1.6,
    hair: true, hairColor: 'natural', hairWidth: 1, curls: 0.55, hairLength: 26,
    lightAngle: -30, lightHeight: 38, lightSize: 1, key: 1, fill: 1, rim: 1, room: 1,
}

const read = async(name: string) => {
    const r = await fetch(DATA + name)
    if (!r.ok) throw new Error(`${name}: ${r.status}`)
    return r.arrayBuffer()
}
const unpack = (data: Uint16Array, {min, size}: Quantized) => Float32Array.from(data, (v, i) => min[i % 3] + v / 65535 * size[i % 3])

async function image(name: string, srgb = false) {
    const bitmap = await createImageBitmap(new Blob([await read(name)], {type: 'image/avif'}), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'})
    const t = new Texture(bitmap as any)
    t.flipY = false
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
    t.generateMipmaps = true
    t.minFilter = LinearMipmapLinearFilter
    t.anisotropy = 8
    t.needsUpdate = true
    return t
}

/** The smooth normals of the head, for vertices that are doubled at the seams of the UVs too */
function normalsOf(position: Float32Array, index: Uint32Array, unique: Uint32Array) {
    const n = new Float32Array(position.length)
    for (let t = 0; t < index.length; t += 3) {
        const a = 3 * index[t], b = 3 * index[t + 1], c = 3 * index[t + 2]
        const ux = position[b] - position[a], uy = position[b + 1] - position[a + 1], uz = position[b + 2] - position[a + 2]
        const vx = position[c] - position[a], vy = position[c + 1] - position[a + 1], vz = position[c + 2] - position[a + 2]
        const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
        for (let k = 0; k < 3; k++) {
            const i = 3 * unique[index[t + k]]
            n[i] += x
            n[i + 1] += y
            n[i + 2] += z
        }
    }
    const out = new Float32Array(position.length)
    for (let i = 0; i < unique.length; i++) {
        const u = 3 * unique[i], l = Math.hypot(n[u], n[u + 1], n[u + 2]) || 1
        for (let k = 0; k < 3; k++) out[3 * i + k] = n[u + k] / l
    }
    return out
}

const common = (async() => ({
    index: new Uint32Array(await read('common/index.bin')),
    uv: new Uint16Array(await read('common/uv.bin')),
    unique: new Uint32Array(await read('common/unique.bin')),
}))()

/** Everything of one person, in one object */
async function loadPerson(id: keyof typeof PEOPLE) {
    const {file, rootShade} = PEOPLE[id], at = file + '/'
    const info = JSON.parse(new TextDecoder().decode(await read(at + 'face.json'))) as FaceInfo
    const names = Object.keys(info.morphs)
    const [{index, uv, unique}, positions, thickness, scalp, turns, morphs, map, normalMap, roughnessMap, detailMap, scleras, shirtPoints, strands] = await Promise.all([
        common, read(at + 'position.bin'), read(at + 'thickness.bin'), read(at + 'scalp.bin'), read(at + 'neck.bin'),
        Promise.all(names.map(async n => read(at + `morph_${n}.bin`))),
        image(at + 'color.avif', true), image(at + 'normal.avif'), image(at + 'narrow.avif'), image(at + 'detail.avif'),
        Promise.all([image(at + 'sclera_L.avif'), image(at + 'sclera_R.avif')]), read(at + 'shirt.bin'),
        Promise.all(['points', 'count', 'radius', 'taper', 'pigment', 'triangle'].map(async n => read(at + `hair_${n}.bin`))),
    ])
    const position = unpack(new Uint16Array(positions), info.position), normal = normalsOf(position, index, unique), count = position.length / 3

    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(position, 3))
    g.setAttribute('normal', new BufferAttribute(normal, 3))
    g.setAttribute('uv', new BufferAttribute(uv, 2, true))
    g.setAttribute('skinThickness', new BufferAttribute(Float32Array.from(new Uint16Array(thickness), v => v * 1e-6), 1))
    g.setAttribute('scalp', new BufferAttribute(new Uint8Array(scalp), 1, true))
    g.setIndex(new BufferAttribute(index, 1))
    // the head turns on the neck, the shoulders stay
    const share = new Uint8Array(turns), bones = new Uint8Array(4 * count), weights = new Uint8Array(4 * count)
    for (let i = 0; i < count; i++) {
        bones[4 * i + 1] = 1
        weights[4 * i] = 255 - share[i]
        weights[4 * i + 1] = share[i]
    }
    g.setAttribute('skinIndex', new BufferAttribute(bones, 4))
    g.setAttribute('skinWeight', new BufferAttribute(weights, 4, true))
    g.morphTargetsRelative = true
    g.morphAttributes.position = []
    g.morphAttributes.normal = []
    for (let m = 0; m < names.length; m++) {
        const move = Float32Array.from(new Int16Array(morphs[m]), v => v / 32767 * info.morphs[names[m]])
        const moved = normalsOf(move.map((v, i) => v + position[i]), index, unique)
        g.morphAttributes.position.push(new BufferAttribute(move, 3))
        g.morphAttributes.normal.push(new BufferAttribute(moved.map((v, i) => v - normal[i]), 3))
    }

    const skin = new PhysicalMaterial({name: 'skin', map, normalMap, roughnessMap, roughness: 1, side: DoubleSide})
    SkinPlugin.EnableSkin(skin, {scatterDistance: [0.36, 0.125, 0.095], wideSmooth: 0, poreHighlight: state.pores, detailMap: detailMap as any})
    const head = new SkinnedMesh(g, skin)
    head.name = 'head'
    const chest = new Bone(), neck = new Bone()
    neck.position.set(0, -0.12, -0.03)
    chest.add(neck)
    head.add(chest)
    head.bind(new Skeleton([chest, neck]))
    head.morphTargetInfluences = names.map(() => 0)
    head.morphTargetDictionary = Object.fromEntries(names.map((n, i) => [n, i]))
    head.castShadow = head.receiveShadow = true

    const eyes = (['L', 'R'] as const).map((side, i) => {
        const eye = EyePlugin.CreateEye(info.eyeRadius, {...createIrisMaps(IRIS_COLORS[PEOPLE[id].iris]), scleraMap: scleras[i] as any, scleraColor: '#a08c80', pupil: state.pupil})
        eye.position.fromArray(info.eyes[side]).sub(neck.position)
        eye.castShadow = false // it lies behind the lids: then a glance does not draw all shadows again
        const tissue = EyePlugin.CreateTissue(info.eyeRadius, eye.position.x > 0 ? -1 : 1)
        tissue.position.copy(eye.position)
        neck.add(eye as any, tissue as any)
        return eye
    })

    // the strands of the original: all of the first person, only brows and lashes of the second
    const [points, counts, radius, taper, pigment, triangles] = strands
    const natural = Float32Array.from(new Int16Array(pigment), v => v / 4000)
    const settings = {scatter: 0.6, specular: 0.6, minWidth: 0.1}
    const hairs = [HairPlugin.CreateHair({
        points: unpack(new Uint16Array(points), info.hair_points), counts: new Uint8Array(counts), triangles: new Uint32Array(triangles),
        radius: Float32Array.from(new Uint16Array(radius), v => v * 1e-8), taper: Float32Array.from(new Uint8Array(taper), v => v / 255), pigment: natural,
    }, settings)]
    HairPlugin.Follow(hairs[0], head as any)

    const shirt = new Mesh(new BufferGeometry(), new PhysicalMaterial({name: 'shirt', color: '#101014', roughness: 0.9, sheen: 1, sheenRoughness: 0.6, sheenColor: '#1a1a20' as any, side: DoubleSide}))
    const cloth = unpack(new Uint16Array(shirtPoints), info.shirt), around = 160, faces: number[] = []
    for (let i = 0; i < cloth.length / 3 / around - 1; i++) {
        for (let j = 0; j < around; j++) {
            const a = i * around + j, b = i * around + (j + 1) % around
            faces.push(a, a + around, b, b, a + around, b + around)
        }
    }
    shirt.geometry.setAttribute('position', new BufferAttribute(cloth, 3))
    shirt.geometry.setIndex(faces)
    shirt.geometry.computeVertexNormals()
    shirt.castShadow = shirt.receiveShadow = true

    return {id, head, neck, eyes, hairs, shirt, skin, natural, grown: rootShade > 0}
}
type Person = Awaited<ReturnType<typeof loadPerson>>

const loaded = new Map<string, Promise<Person>>()
let person: Person | undefined

function pigmentOf(natural?: Float32Array): (i: number) => Pigment {
    const p = PIGMENTS[state.hairColor]
    if (!p) return i => natural ? [natural[2 * i], natural[2 * i + 1]] : [4, 0.4]
    // each strand a little darker or lighter
    return i => {
        const k = Math.exp(0.7 * (Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1 - 0.5))
        return [p[0] * k, p[1] * k]
    }
}

/** The hair that is grown here: on the scalp of the second person */
function grow(p: Person) {
    if (!p.grown) return
    const old = p.hairs[1]
    const hair = HairPlugin.CreateHair(growHair(p.head.geometry as any, {
        count: 240000, mask: 'scalp', length: state.hairLength / 1000, lengthVariation: 0.4, radius: 4.6e-5, points: 10, gravity: 0,
        curl: state.curls, curls: 1 + state.hairLength / 9, pigment: [6, 0],
    }), {scatter: 0.8, specular: 1.2, minWidth: 0.15, depth: 0.9})
    HairPlugin.Follow(hair, p.head as any)
    p.hairs[1] = hair
    if (!old) return
    old.removeFromParent()
    old.geometry.dispose()
    ;(old as any).dispose?.()
}

const key = new RectAreaLight2(0xffffff, 1, 1, 1), fill = new RectAreaLight2(0xffffff, 1, 3.6, 2.4), rim = new RectAreaLight2(0xffffff, 1, 0.3, 1.4)
const room = new AmbientLight2(0xffffff, 1)
const center = new Vector3(0, -0.01, 0.05)

function setLights() {
    const place = (light: RectAreaLight2, color: number[], power: number, angle: number, height: number, distance: number) => {
        const a = angle * Math.PI / 180, h = height * Math.PI / 180
        light.color.setRGB(color[0], color[1], color[2]).multiplyScalar(0.756)
        light.intensity = power
        light.visible = power > 0
        light.position.set(Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)).multiplyScalar(distance).add(center)
        light.lookAt(center)
    }
    // the same light from a lamp of any size
    key.width = 1.25 * state.lightSize
    key.height = 2.1 * state.lightSize
    place(key, [3.855, 4.007, 4.263], state.key / state.lightSize ** 2, state.lightAngle, state.lightHeight, 1.3)
    place(fill, [0.328, 0.341, 0.363], state.fill, 101, 15, 1.7)
    place(rim, [3.064, 3.125, 3.226], state.rim, 136, 25, 1.4)
    room.color.setRGB(0.111, 0.11, 0.109)
    room.intensity = state.room
    for (const l of [key, fill, rim, room]) l.setDirty()
}

/** Expression, pose, skin, eyes and hair, from the panel to the person */
function apply(what: 'all' | 'pose' | 'look' = 'all') {
    const p = person
    if (!p) return
    if (what !== 'look') {
        const m = p.head.morphTargetInfluences!, at = p.head.morphTargetDictionary!
        m[at.smile] = state.smile
        m[at.pucker] = state.pucker
        m[at.frown] = state.frown
        // lids turn around the eye: by way of the half closed shape
        m[at.blinkHalf] = 1 - Math.abs(2 * state.blink - 1)
        m[at.blink] = Math.max(0, 2 * state.blink - 1)
        p.neck.rotation.set((state.nod + 5) * Math.PI / 180, (state.turn - 7) * Math.PI / 180, 0, 'YXZ')
        p.neck.updateMatrixWorld(true)
        look()
    }
    if (what !== 'pose') {
        const s = p.skin.userData._skin!
        s.scatter = state.scatter
        s.poreHighlight = state.pores
        p.skin.specularIntensity = state.shine
        // more or less melanin in the skin above the blood: it takes blue first, red last
        p.skin.color.setRGB(Math.exp(-state.tone), Math.exp(-1.12 * state.tone), Math.exp(-1.25 * state.tone))
        p.skin.setDirty()
        for (const e of p.eyes) (e.material as any).userData._eye.pupil = state.pupil
        p.hairs.forEach(h => {
            h.visible = state.hair
            ;(h.material as any).userData._hair.width = state.hairWidth
        })
    }
    viewer.setDirty()
}
function paintHair() {
    person?.hairs.forEach((h, i) => HairPlugin.SetPigment(h, pigmentOf(i ? undefined : person!.natural)))
    viewer.setDirty()
}
function paintEyes() {
    if (!person) return
    const maps = createIrisMaps(IRIS_COLORS[state.iris])
    for (const e of person.eyes) {
        Object.assign((e.material as any).userData._eye, maps)
        ;(e.material as any).setDirty()
    }
}

const target = new Vector3(), v = new Vector3()
let pointer: {x: number, y: number} | null = null
/** The eyes look at the pointer, or into the camera, as far as eyes turn */
function look() {
    const camera = viewer.scene.mainCamera
    if (!person) return
    target.copy(camera.position)
    if (state.follow && pointer) {
        target.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position).setLength(camera.position.length() * 0.6).add(camera.position)
    }
    person.eyes.forEach((eye, i) => {
        v.copy(target)
        person!.neck.worldToLocal(v).sub(eye.position)
        const yaw = MathUtils.clamp(Math.atan2(v.x, v.z), -0.5, 0.5), pitch = MathUtils.clamp(Math.atan2(v.y, Math.hypot(v.x, v.z)), -0.3, 0.3)
        // people see a little beside the axis of their eyes
        eye.rotation.set(-pitch + 0.026, yaw + (i ? -1 : 1) * 0.07, 0, 'YXZ')
        eye.setDirty()
    })
}

async function show(id: keyof typeof PEOPLE) {
    if (!loaded.has(id)) loaded.set(id, loadPerson(id))
    const next = await loaded.get(id)!
    if (state.person !== id) return // another one was chosen meanwhile
    if (person) {
        person.head.removeFromParent()
        person.shirt.removeFromParent()
    }
    person = next
    if (!next.hairs[1]) grow(next)
    state.tone = PEOPLE[id].tone
    state.iris = PEOPLE[id].iris
    state.hairColor = 'natural'
    viewer.scene.addObject(next.head as any)
    viewer.scene.addObject(next.shirt as any)
    paintEyes()
    paintHair()
    apply()
}

function view(name: string) {
    const camera = viewer.scene.mainCamera, [from, to] = VIEWS[name]
    camera.position.fromArray(from)
    camera.target.fromArray(to)
    camera.setDirty()
    look()
}

/** The wall of the studio: a soft spot beside the head */
function wall() {
    const w = 96, h = 64, data = new Uint16Array(w * h * 4)
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const u = (x / (w - 1) * 1.05 - 0.525 - 0.44) / 0.74, s = (y / (h - 1) * 0.74 - 0.37 + 0.144) / 0.5, l = 0.52 * (0.0164 + 0.0309 * Math.exp(-u * u - s * s))
            data.set([0.974 * l, l, 1.091 * l, 1].map(c => DataUtils.toHalfFloat(c)), 4 * (y * w + x))
        }
    }
    const t = new DataTexture(data, w, h, RGBAFormat, HalfFloatType)
    t.minFilter = t.magFilter = LinearFilter
    t.colorSpace = LinearSRGBColorSpace
    t.needsUpdate = true
    return t
}

async function init() {
    viewer.scene.backgroundColor = null
    viewer.scene.background = wall() as any
    for (const l of [key, fill, rim, room]) viewer.scene.addObject(l)
    setLights()
    const camera = viewer.scene.mainCamera, lens = viewer.getPlugin(PortraitCameraPlugin)!
    ;(camera as any).fov = 14.4
    camera.autoNearFar = false
    camera.near = 0.05
    camera.far = 10
    lens.aperture = 0.0085
    view('Three quarter')

    await show(new URLSearchParams(location.search).get('person') === 'second' ? state.person = 'second' : 'first')

    // sharp at the nearer eye
    viewer.addEventListener('preRender', () => {
        if (!person) return
        const d = Math.min(...person.eyes.map(e => e.getWorldPosition(v).sub(camera.position).dot(camera.getWorldDirection(target)))) - 0.012
        if (Math.abs(d - lens.focus) > 1e-3 && d > 0.05) lens.focus = d
    })
    viewer.canvas.addEventListener('pointermove', e => {
        const box = viewer.canvas.getBoundingClientRect()
        pointer = e.buttons ? null : {x: (e.clientX - box.left) / box.width * 2 - 1, y: 1 - (e.clientY - box.top) / box.height * 2}
        if (state.follow) look()
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    const slider = (label: string, name: keyof typeof state, min: number, max: number, onChange: () => void) => ({type: 'slider', label, bounds: [min, max], property: [state, name], onChange})
    const choice = (label: string, name: keyof typeof state, names: string[], onChange: () => void) => ({type: 'dropdown', label, property: [state, name], children: names.map(n => ({label: n, value: n})), onChange})
    const pose = () => apply('pose'), looks = () => apply('look')
    const panel: any = {
        type: 'folder', label: 'Human Face', expanded: true, children: [
            choice('Person', 'person', Object.keys(PEOPLE), () => {
                show(state.person).then(() => panel.uiRefresh?.(true, 'postFrame'))
            }),
            {type: 'folder', label: 'Expression', expanded: true, children: [
                ...Object.entries(EXPRESSIONS).map(([k, label]) => slider(label, k as any, 0, 1, pose)),
                slider('Turn', 'turn', -35, 35, pose), slider('Nod', 'nod', -20, 20, pose),
            ]},
            {type: 'folder', label: 'Light', expanded: true, children: [
                slider('Angle', 'lightAngle', -180, 180, setLights), slider('Height', 'lightHeight', -20, 80, setLights), slider('Size', 'lightSize', 0.1, 1.5, setLights),
                slider('Key', 'key', 0, 3, setLights), slider('Fill', 'fill', 0, 4, setLights), slider('Rim', 'rim', 0, 4, setLights), slider('Room', 'room', 0, 6, setLights),
            ]},
            {type: 'folder', label: 'Skin', children: [
                slider('Melanin', 'tone', -0.4, 2, looks), slider('Scattering', 'scatter', 0, 3, looks), slider('Shine', 'shine', 0, 2, looks), slider('Pores', 'pores', 0, 3, looks),
            ]},
            {type: 'folder', label: 'Eyes', children: [
                choice('Colour', 'iris', Object.keys(IRIS_COLORS), paintEyes), slider('Pupil', 'pupil', 0.9, 4, looks),
                {type: 'checkbox', label: 'Follow pointer', property: [state, 'follow'], onChange: look},
            ]},
            {type: 'folder', label: 'Hair', children: [
                {type: 'checkbox', label: 'Hair', property: [state, 'hair'], onChange: looks},
                choice('Colour', 'hairColor', Object.keys(PIGMENTS), paintHair), slider('Thickness', 'hairWidth', 0.4, 2.5, looks),
                ...['Length', 'Curls'].map(label => ({
                    ...slider(label, label === 'Length' ? 'hairLength' : 'curls', label === 'Length' ? 4 : 0, label === 'Length' ? 60 : 1, () => {
                        if (!person) return
                        grow(person)
                        paintHair()
                        apply('look')
                    }), hidden: () => !person?.grown,
                })),
            ]},
            {type: 'folder', label: 'Camera', children: [
                ...Object.keys(VIEWS).map(name => ({type: 'button', label: name, value: () => view(name)})),
                {type: 'slider', label: 'Aperture', bounds: [0, 0.03], property: [lens, 'aperture']},
                {type: 'slider', label: 'Exposure', bounds: [0.3, 5], property: [lens, 'exposure']},
                {type: 'slider', label: 'Contrast', bounds: [0.8, 2], property: [lens, 'contrast']},
                {type: 'slider', label: 'Grain', bounds: [0, 0.05], property: [lens, 'grain']},
            ]},
        ],
    }
    ui.appendChild(panel)
}

_testStart()
init().finally(_testFinish)
