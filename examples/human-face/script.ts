import {
    _testFinish, _testStart,
    Bone,
    BufferAttribute,
    BufferGeometry,
    DoubleSide,
    LinearMipmapLinearFilter,
    LoadingScreenPlugin,
    MathUtils,
    Mesh,
    NoColorSpace,
    PhysicalMaterial,
    ProgressivePlugin,
    Skeleton,
    SkinnedMesh,
    SRGBColorSpace,
    SSAAPlugin,
    Texture,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {
    createIrisMaps,
    eyeCorner, eyeLids,
    EyePlugin,
    gatherTufts,
    growHair,
    HairPlugin,
    IRIS_COLORS,
    SkinPlugin,
} from '@threepipe/plugin-human'
import {AreaLightShadowPlugin, PortraitCameraPlugin, SoftboxPlugin} from '@threepipe/webgi-plugins'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {onPhone, portraitStudio} from '../examples-utils/portrait-studio.js'

// Two people who do not exist. Head mesh, skin maps, strands and shirt of both: "nobody" by Ediz Ege Mercan (MIT,
// https://github.com/EddizEge/nobody). Shape of the second one and the expressions: GNM by Google (Apache 2.0,
// https://github.com/google/gnm), carried over to that mesh.
const DATA = 'https://files.threepipe.org/a/5ecd2497ed0ed8c4/'
// with more oil on the nose and the forehead, and no light through the nostrils
const BETTER = 'https://files.threepipe.org/a/4d3daf56b9a646a1/'
// the same maps of the skin at half the size
const SMALL = 'https://files.threepipe.org/a/bdeb9e69907a15bf/'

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
const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    renderScale: 'auto',
    msaa: true,
    rgbm: false,
    tonemap: false, // the portrait camera has its own curve
    maxQueuedFrames: 2, // changes do not wait for many frames of the picture before
    plugins: [LoadingScreenPlugin, new ProgressivePlugin(64), SSAAPlugin, AreaLightShadowPlugin, SoftboxPlugin, HairPlugin, EyePlugin, new SkinPlugin(1024), new PortraitCameraPlugin(1.85)],
})

const state = {
    person: 'first' as keyof typeof PEOPLE,
    smile: 0, pucker: 0, frown: 0, blink: 0,
    turn: 0, nod: 0,
    follow: true, iris: 'green' as keyof typeof IRIS_COLORS, pupil: 1.6,
    tone: 0, scatter: 1, shine: 1, pores: 1.9,
    hair: true, hairColor: 'natural', hairWidth: 1, curls: 0.55, hairLength: 26,
}

const read = async(name: string, from = DATA) => {
    const r = await fetch(from + name)
    if (!r.ok) throw new Error(`${name}: ${r.status}`)
    return r.arrayBuffer()
}
const unpack = (data: Uint16Array, {min, size}: Quantized) => Float32Array.from(data, (v, i) => min[i % 3] + v / 65535 * size[i % 3])

async function image(name: string, srgb = false, from = DATA) {
    const bitmap = await createImageBitmap(new Blob([await read(name, from)], {type: 'image/avif'}), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'})
    const t = new Texture(bitmap as any)
    t.flipY = false
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
    t.generateMipmaps = true
    t.minFilter = LinearMipmapLinearFilter
    t.anisotropy = 8
    t.needsUpdate = true
    if (onPhone) t.onUpdate = () => bitmap.close() // the GPU has it then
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

/** The shirt: rings of 160 points, one above the other. With UVs, that need a seam */
function clothOf(points: Float32Array) {
    const around = 160, rings = points.length / 3 / around, place = new Float32Array(3 * rings * (around + 1)), uv = new Float32Array(2 * rings * (around + 1)), faces: number[] = []
    for (let i = 0; i < rings; i++) {
        for (let j = 0; j <= around; j++) {
            const at = i * (around + 1) + j, from = 3 * (i * around + j % around)
            place.set(points.subarray(from, from + 3), 3 * at)
            uv.set([j / around, i / (rings - 1)], 2 * at)
            if (i < rings - 1 && j < around) faces.push(at, at + 1, at + around + 1, at + 1, at + around + 2, at + around + 1)
        }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(place, 3))
    g.setAttribute('uv', new BufferAttribute(uv, 2))
    g.setIndex(faces)
    g.computeVertexNormals()
    // the same on both sides of the seam
    const n = g.attributes.normal, a = new Vector3(), b = new Vector3()
    for (let i = 0; i < rings; i++) {
        const one = i * (around + 1), other = one + around
        a.fromBufferAttribute(n, one).add(b.fromBufferAttribute(n, other)).normalize()
        for (const at of [one, other]) n.setXYZ(at, a.x, a.y, a.z)
    }
    return g
}

/** Some of the strands */
function select({points, counts, triangles, radius, taper, pigment}: Parameters<typeof half>[0], stays: (strand: number) => boolean) {
    const keep = Uint8Array.from(counts, (_, i) => stays(i) ? 1 : 0), all = new Uint8Array(points.length / 3)
    for (let i = 0, at = 0; i < counts.length; at += counts[i++]) if (keep[i]) all.fill(1, at, at + counts[i])
    return {
        points: points.filter((_, i) => all[Math.floor(i / 3)]), taper: taper.filter((_, i) => all[i]), counts: counts.filter((_, i) => keep[i]), triangles: triangles.filter((_, i) => keep[i]),
        radius: radius.filter((_, i) => keep[i]), pigment: pigment.filter((_, i) => keep[i >> 1]),
    }
}

/** Every second strand where `thin` says so, wider for the one that is not there. The others stay */
function half({points, counts, triangles, radius, taper, pigment}: {points: Float32Array, counts: Uint8Array, triangles: Uint32Array, radius: Float32Array, taper: Float32Array, pigment: Float32Array}, thin: (triangle: number) => boolean) {
    const less = Uint8Array.from(triangles, t => thin(t) ? 1 : 0), stays = less.map((l, i) => l && i % 2 ? 0 : 1), keep = new Uint8Array(points.length / 3)
    for (let i = 0, at = 0; i < counts.length; at += counts[i++]) if (stays[i]) keep.fill(1, at, at + counts[i])
    return {
        points: points.filter((_, i) => keep[Math.floor(i / 3)]), taper: taper.filter((_, i) => keep[i]),
        counts: counts.filter((_, i) => stays[i]), triangles: triangles.filter((_, i) => stays[i]),
        radius: radius.map((r, i) => less[i] ? 1.74 * r : r).filter((_, i) => stays[i]), pigment: pigment.filter((_, i) => stays[i >> 1]),
    }
}

/** Everything of one person, in one object */
async function loadPerson(id: keyof typeof PEOPLE) {
    const {file, rootShade} = PEOPLE[id], at = file + '/', maps = onPhone ? SMALL : DATA
    const info = JSON.parse(new TextDecoder().decode(await read(at + 'face.json'))) as FaceInfo
    const names = Object.keys(info.morphs)
    const [{index, uv, unique}, positions, thickness, scalp, turns, morphs, map, normalMap, roughnessMap, detailMap, scleras, shirtPoints, strands] = await Promise.all([
        common, read(at + 'position.bin'), read(at + 'thickness.bin', BETTER), read(at + 'scalp.bin'), read(at + 'neck.bin'),
        Promise.all(names.map(async n => read(at + `morph_${n}.bin`))),
        image(at + 'color.avif', true, maps), image(at + 'normal.avif', false, maps), image(at + 'narrow.avif', false, onPhone ? BETTER + 'half/' : BETTER), image(at + 'detail.avif', false, onPhone ? BETTER + 'half/' : BETTER),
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

    const skin = new PhysicalMaterial({name: 'skin', map, normalMap, roughnessMap, roughness: 0.85, side: DoubleSide})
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
        const eye = EyePlugin.CreateEye(info.eyeRadius, {...createIrisMaps(IRIS_COLORS[PEOPLE[id].iris]), scleraMap: scleras[i] as any, scleraColor: '#c2aa9c', limbus: 0.7, limbusWidth: 1, relief: 0.75, irisColor: '#6b5f50', pupil: state.pupil, lids: eyeLids(position, index, info.eyes[side], info.eyeRadius)})
        eye.position.fromArray(info.eyes[side]).sub(neck.position)
        eye.castShadow = false // it lies behind the lids: then a glance does not draw all shadows again
        const nose = eye.position.x > 0 ? -1 : 1, tissue = EyePlugin.CreateTissue(info.eyeRadius, nose)
        EyePlugin.FitTissue(tissue, nose, eyeCorner(position, index, info.eyes[side], nose, info.eyeRadius), info.eyeRadius)
        tissue.position.copy(eye.position)
        neck.add(eye as any, tissue as any)
        return eye
    })

    // the strands of the original: all of the first person, only brows and lashes of the second
    const [points, counts, radius, taper, pigment, triangles] = strands
    const settings = {scatter: 0.5, specular: 0.55, minWidth: 0.22, tufts: 0.8, depth: 1.5}
    const all = {
        points: unpack(new Uint16Array(points), info.hair_points), counts: new Uint8Array(counts), triangles: new Uint32Array(triangles),
        // a beard is thinner in the data than what the original draws from near
        radius: Float32Array.from(new Uint16Array(radius), v => (v < 1600 ? 2.2 : 1) * v * 1e-8), taper: Float32Array.from(new Uint8Array(taper), v => v / 255), pigment: Float32Array.from(new Int16Array(pigment), v => v / 4000),
    }
    const own = onPhone ? half(all, t => g.attributes.scalp.getX(index[3 * t]) > 0.1) : all
    // on the scalp strands lean together in small tufts
    gatherTufts(own, i => 0.4 * g.attributes.scalp.getX(index[3 * own.triangles[i]]))
    // more than half of the beard is white: single hairs that catch the light, where the hair of the head lies in its own shadow. Brows and lashes have 8 points
    const isBeard = Uint8Array.from(own.triangles, (t, i) => own.counts[i] !== 8 && g.attributes.scalp.getX(index[3 * t]) < 0.1 ? 1 : 0), white = (i: number) => own.pigment[2 * i] < 0.05
    own.radius.forEach((r, i) => {
        if (!isBeard[i]) {
            // the hair of the head covers the skin
            if (own.counts[i] !== 8) own.radius[i] = 1.35 * r
            return
        }
        // some of the white ones are thick, most are hardly there
        own.radius[i] = r * (!white(i) ? 1.6 : i * 0.618 % 1 < 0.3 ? 2.3 : 0.9)
        if (!white(i)) own.pigment[2 * i] *= 2.4
    })
    const beardHair = select(own, i => !!isBeard[i]), restHair = select(own, i => !isBeard[i])
    const hairs = [HairPlugin.CreateHair(restHair, settings), HairPlugin.CreateHair(beardHair, {scatter: 0.58, specular: 1.15, minWidth: 0.3, depth: 0.8, tufts: 0.3})]
    for (const h of hairs) HairPlugin.Follow(h, head as any)
    // hairs: head, beard, fuzz, and what grow() adds
    // the fine fair hair all over a face: it is there only from near
    const balls = [info.eyes.L, info.eyes.R], fuzz = HairPlugin.CreateHair(growHair(g as any, {
        count: onPhone ? 65000 : 130000, seed: 5, points: 4, length: 0.0021, lengthVariation: 0.7, radius: 9e-6, curl: 0.2, curls: 0.6, gravity: 0, pigment: [0.08, 0],
        where: p => {
            const eye = Math.min(...balls.map(c => Math.hypot(p.x - c[0], 1.25 * (p.y - c[1]), p.z - c[2]))), mouth = Math.hypot(0.62 * p.x, 1.7 * (p.y + 0.053), p.z - 0.103)
            return p.z < -0.02 || p.y > 0.085 || p.y < -0.115 ? 0 : MathUtils.smoothstep(eye, 0.0165, 0.024) * MathUtils.smoothstep(mouth, 0.013, 0.019) * MathUtils.lerp(0.12, 1, MathUtils.smoothstep(Math.abs(p.x), 0.025, 0.062)) * MathUtils.smoothstep(Math.hypot(p.x, p.y + 0.014, p.z - 0.12), 0.014, 0.034)
        },
        comb: p => new Vector3(0.6 * Math.sign(p.x) + 0.5 * Math.sin(9e3 * p.x + 7e3 * p.y), p.y > 0.035 ? -0.2 : -1, -0.25).multiplyScalar(1.7),
    }), {scatter: 0.6, specular: 0.7, movingMinWidth: 0.45, fade: 0.3, depth: 0.15, tufts: 0})
    fuzz.castShadow = false
    hairs.push(fuzz)
    HairPlugin.Follow(fuzz, head as any)

    const shirt = new Mesh(clothOf(unpack(new Uint16Array(shirtPoints), info.shirt)), new PhysicalMaterial({name: 'shirt', color: '#101014', roughness: 0.9, sheen: 1, sheenRoughness: 0.6, sheenColor: '#1a1a20' as any, side: DoubleSide}))
    // its shadows are collected in a texture, in place of looking them up for each pixel
    shirt.userData.areaShadowMap = 512
    shirt.castShadow = shirt.receiveShadow = true

    return {id, head, neck, eyes, hairs, shirt, skin, natural: [restHair.pigment, beardHair.pigment], grown: rootShade > 0}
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
    const old = p.hairs[3]
    const hair = HairPlugin.CreateHair(growHair(p.head.geometry as any, {
        count: onPhone ? 120000 : 240000, mask: 'scalp', length: state.hairLength / 1000, lengthVariation: 0.4, radius: onPhone ? 8e-5 : 4.6e-5, points: 10, gravity: 0,
        curl: state.curls, curls: 1 + state.hairLength / 9, pigment: [6, 0], tufts: 0.6 * (1 - state.curls),
    }), {scatter: 0.8, specular: 1.2, minWidth: 0.25, depth: 0.9, tufts: 1})
    HairPlugin.Follow(hair, p.head as any)
    p.hairs[3] = hair
    if (!old) return
    old.removeFromParent()
    old.geometry.dispose()
    ;(old as any).dispose?.()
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
    person?.hairs.forEach((h, i) => { if (i !== 2) HairPlugin.SetPigment(h, pigmentOf(person!.natural[i])) })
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
    if (!next.hairs[3]) grow(next)
    state.tone = PEOPLE[id].tone
    state.iris = PEOPLE[id].iris
    state.hairColor = 'natural'
    viewer.scene.addObject(next.head as any)
    viewer.scene.addObject(next.shirt as any)
    paintEyes()
    paintHair()
    apply()
}

async function init() {
    const studio = portraitStudio(viewer, viewer.getPlugin(PortraitCameraPlugin)!, look)
    studio.focusOn(() => person?.eyes)

    await show(new URLSearchParams(location.search).get('person') === 'second' ? state.person = 'second' : 'first')

    viewer.canvas.addEventListener('pointermove', e => {
        const box = viewer.canvas.getBoundingClientRect()
        pointer = e.buttons ? null : {x: (e.clientX - box.left) / box.width * 2 - 1, y: 1 - (e.clientY - box.top) / box.height * 2}
        if (state.follow) look()
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(!onPhone))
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
            {...studio.lightUi, expanded: true},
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
            studio.cameraUi,
        ],
    }
    ui.appendChild(panel)
}

_testStart()
init().finally(_testFinish)
