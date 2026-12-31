import {
    Bone,
    BufferAttribute,
    BufferGeometry2,
    Color,
    DoubleSide,
    type IWebGLRenderer,
    MathUtils,
    Mesh2,
    Object3D2,
    PhysicalMaterial,
    Skeleton,
    SkinnedMesh,
    Sphere,
    Texture,
    Vector3,
    type WebGLRenderer,
    type WebGLRenderTarget,
} from 'threepipe'
import {
    coilTurns, createHairGeometrySteps, createIrisMapsSteps, createScleraMapSteps, EYE_DEFAULTS, eyeCorner, eyeLids, EyePlugin, growHairSteps, type HairCoils, HairPlugin,
    type HairSettings, type HairStrands, IRIS_COLORS, type IrisMaps, type IrisOptions, Pace, type ScleraOptions, seededRandom, SkinPlugin, type Steps,
} from '@threepipe/plugin-human'
import {type CharacterExpression, type CharacterInfo, CharacterRig} from '@threepipe/plugin-character'
import {type FaceIdentity, FaceModel, smoothNormals} from './FaceModel'
import {fitHaircut, HAIRCUTS, type Haircut, haircutStrands, headWith, readHaircut} from './haircut'
import {type JewelrySettings, makeJewelry} from './jewelry'
import {growLashes} from './lashes'
import {dressTop, funnelNeck, type TopSettings} from './top'
import type {FaceFolds} from './folds'
import {FaceSkin, type FaceSkinSettings, type FacePicture} from './FaceSkin'

/** Eumelanin (0.2 blond, 1.3 brown, 6 black) and pheomelanin (red) */
export type HairPigment = [number, number]
export const HAIR_COLORS = {black: [6, 0], darkBrown: [3.6, 0.15], brown: [2.1, 0.1], lightBrown: [1.1, 0.12], auburn: [0.6, 1.4], ginger: [0.2, 1.1], blond: [0.26, 0.12], platinum: [0.08, 0.03]} satisfies Record<string, HairPigment>
export type HairColor = keyof typeof HAIR_COLORS | HairPigment

/** All that makes a person: plain data, to save, to send and to mix. Everything can be left out */
export interface FaceRecipe extends FaceIdentity {
    /** 24 to 90 */
    age?: number
    skin?: FaceSkinSettings & {
        /** Strength of the highlight, 1 is normal */
        shine?: number
        /** Depth of the pores in the highlight */
        pores?: number
        /** How far light spreads in the skin, 1 is normal */
        scatter?: number
        /** Age of the skin, when it is not that of the shape */
        age?: number
        /** URL of a picture of a skin, laid out like those of scripts/face-model/templates.py. See {@link FacePicture} for the two numbers */
        picture?: string
        pictureAmount?: number
        pictureRelief?: number
    }
    eyes?: {
        color?: keyof typeof IRIS_COLORS | IrisOptions
        /** Radius, mm */
        pupil?: number
        /** How far the lids are open, 1 is normal */
        open?: number
        /** How red the veins in the white are: 0 none, 1 normal, 3 bloodshot */
        veins?: number
        /** How yellow the white is, 0 to 1 */
        yellow?: number
        /** How bright the white is, 1 is normal. Eyes in shadow, or with dark lids, look best with 0.6 to 0.8 */
        white?: number
        /** How bright the lights are that one sees in the eyes, 1 is normal */
        shine?: number
        /** `amount` 1 is normal, up to 3. `length` 1 is normal. `curl` 0 to 1 */
        lashes?: {amount?: number, length?: number, curl?: number}
    }
    hair?: {
        /** 0: bald, 1: normal */
        amount?: number
        /** mm. Above 30 it lies on the head, above 80 it falls on the shoulders */
        length?: number
        /** mm, at the sides and the back of the neck, when it is cut shorter there */
        sides?: number
        /** How far the hairline has gone back in the middle, 0 to 1 */
        line?: number
        /** The same at the temples, 0 to 1 */
        temples?: number
        /** Size of the bald spot at the crown, 0 to 1 */
        crown?: number
        /** 0: straight, 1: coils */
        curls?: number
        /** A haircut that someone made: a name from {@link HAIRCUTS} or a URL, in place of hair that grows by the numbers here. Of these, `amount`, `color`, `grey` and `shine` count */
        cut?: string
        /** Ringlets in place of {@link curls}: how wide they are, mm. 3 to 6 for coily hair, up to 20 for curly hair. Hair keeps its length, so it looks shorter */
        coils?: number
        color?: HairColor
        /** Share of white hair */
        grey?: number
        comb?: 'none' | 'back' | 'forward' | 'left' | 'right' | 'parted'
        /** How much the hair stands off the head */
        volume?: number
        /** Strength of the highlights, also of brows and beard. 1 is normal */
        shine?: number
    }
    /** `amount`: how dense, 1 is normal, up to 3. `width`: how broad the brow is, 0.6 for a narrow one, 1.5 for a bushy one. `length` of the hairs in mm, 8 is normal */
    brows?: {
        amount?: number
        width?: number
        length?: number
        color?: HairColor
        /** URL of a picture, laid out like that of the skin: brows grow where it is bright, in place of the usual shape and {@link width} */
        mask?: string
    }
    /** Lines and folds, each with a strength: 1 is usual for the age, 0 none, 1.5 strong. Each person has their own. null: those of the head that the model was made from */
    lines?: FaceFolds | null
    /** The fine fair hair all over the face, that one sees from near. 1 is normal, 0 for none */
    fuzz?: number
    beard?: {
        /** 0: none, 1: dense */
        amount?: number
        /** mm */
        length?: number
        style?: 'full' | 'goatee' | 'curtain'
        color?: HairColor
        /** Share of white hair, else that of {@link hair} */
        grey?: number
        /** 0: straight, 1: small curls */
        curls?: number
        /** Width of the hairs, 1 is normal */
        width?: number
        /** Length of the moustache, at the chin, and of the sides up to the ears, as shares of {@link length}. 1 is the same, 0 none */
        moustache?: number
        chin?: number
        sides?: number
        /** URL of a picture of where it grows, in place of {@link style}: white is dense. Laid out like those of scripts/face-model/templates.py */
        mask?: string
    }
    /** What they wear: a round neck of black cotton, or a high collar, in `cotton` or `leather` */
    top?: TopSettings
    jewelry?: JewelrySettings
}

interface Data {
    uv: BufferAttribute
    neck: Uint8Array
    thickness: Uint16Array
    masks: Record<'lips' | 'scalp' | 'beard' | 'goatee', Uint8Array>
    strands: {points: Float32Array, counts: Uint8Array, radius: Float32Array, taper: Float32Array, triangles: Uint32Array, kind: Uint8Array}
    shirt: Float32Array
    morphs: Float32Array[]
    /** Teeth, gums and tongue */
    mouth?: {position: Float32Array, index: Uint16Array, color: Uint8Array, modes: Int8Array, morphs: Float32Array[], open: Float32Array[]}
}
const data = new WeakMap<FaceModel, Promise<Data>>()
/** Expressions of the model, and the two shapes of closing eyes */
const MORPHS = ['smile', 'pucker', 'frown', 'blinkHalf', 'blink'] as const
/** 0 to 1 each. `grin` is a smile that shows the teeth and `open` a mouth that opens, both together a laugh: for models that have a mouth inside */
export interface FaceExpression {smile?: number, pucker?: number, frown?: number, blink?: number, grin?: number, open?: number}

/** Lids turn around the eye: by way of the half closed shape. These are its two weights */
const halfShut = (shut: number) => shut < 0 ? 2 * shut : 1 - Math.abs(2 * shut - 1), fullShut = (shut: number) => Math.max(0, 2 * shut - 1)
/** What the expressions move, for lids that are this far closed at rest */
function expressions(lids: number, mouth: string[]): CharacterExpression[] {
    const times = [0, ...lids < 0 ? [lids / (lids - 1)] : [], (0.5 - lids) / (1 - lids), 1], shut = times.map(t => lids + t * (1 - lids))
    const name = (m: typeof MORPHS[number]) => `head.morphTargetInfluences[${m}]`
    return [
        ...(['smile', 'pucker', 'frown'] as const).map(m => ({name: m, tracks: [{name: name(m), times: [0, 1], values: [0, 1]}]})),
        {name: 'blink', tracks: [{name: name('blinkHalf'), times, values: shut.map(halfShut)}, {name: name('blink'), times, values: shut.map(fullShut)}]},
        // the teeth and the tongue go along
        ...mouth.map(m => ({name: m, tracks: ['head', 'mouth'].map(node => ({name: `${node}.morphTargetInfluences[${m}]`, times: [0, 1], values: [0, 1]})).concat(
            // the cheeks push the lower lids up: without it a smile looks false
            m === 'grin' ? [{name: name('blinkHalf'), times: [0, 1], values: [0, 0.24]}] : [])})),
    ]
}

async function readData(model: FaceModel): Promise<Data> {
    const {read, info} = model, bytes = async(n: string) => new Uint8Array(await read(n + '.bin'))
    const [uv, neck, thickness, lips, scalp, beard, goatee, points, counts, radius, taper, triangles, kind, shirt, ...morphs] = await Promise.all([
        read('uv.bin'), bytes('neck'), read('thickness.bin'), bytes('lips'), bytes('scalp'), bytes('beard'), bytes('goatee'),
        read('hair_points.bin'), bytes('hair_count'), read('hair_radius.bin'), bytes('hair_taper'), read('hair_triangle.bin'), bytes('hair_kind'), read('shirt.bin'),
        ...MORPHS.slice(0, 3).map(async m => model.movement('morph_' + m)),
    ] as const)
    let mouth: Data['mouth']
    if (info.mouth) {
        const names = info.mouth.expressions, [at, index, color, modes, ...moves] = await Promise.all([
            read('mouth.bin'), read('mouth_index.bin'), bytes('mouth_color'), read('mouth_modes.bin'), ...names.map(async n => model.movement('mouth_' + n)), ...names.map(async n => model.movement('morph_' + n)),
        ] as const)
        mouth = {position: FaceModel.Unpack(at, info.mouth), index: new Uint16Array(index), color, modes: new Int8Array(modes), morphs: moves.slice(0, names.length) as Float32Array[], open: moves.slice(names.length) as Float32Array[]}
    }
    return {
        mouth, uv: new BufferAttribute(new Uint16Array(uv), 2, true), neck, thickness: new Uint16Array(thickness), masks: {lips, scalp, beard, goatee},
        strands: {
            points: FaceModel.Unpack(points, info.hair_points), counts, radius: Float32Array.from(new Uint16Array(radius), v => v * 1e-8),
            taper: Float32Array.from(taper, v => v / 255), triangles: new Uint32Array(triangles), kind,
        },
        shirt: FaceModel.Unpack(shirt, info.shirt), morphs: morphs as Float32Array[],
    }
}

/** The shirt: rings of 160 points, with the first one again at the end, so that each place has its own UV */
export function shirtGeometry(points: Float32Array) {
    const cloth = new BufferGeometry2(), around = 160, rings = points.length / 3 / around, faces: number[] = [], places = new Float32Array(3 * rings * (around + 1)), flat = new Float32Array(2 * rings * (around + 1))
    for (let i = 0; i < rings; i++) {
        for (let j = 0; j <= around; j++) {
            const at = i * (around + 1) + j, from = 3 * (i * around + j % around)
            places.set(points.subarray(from, from + 3), 3 * at)
            flat.set([j / around, i / (rings - 1)], 2 * at)
            if (i < rings - 1 && j < around) faces.push(at, at + 1, at + around + 1, at + 1, at + around + 2, at + around + 1)
        }
    }
    cloth.setAttribute('position', new BufferAttribute(places, 3))
    cloth.setAttribute('uv', new BufferAttribute(flat, 2))
    cloth.setIndex(faces)
    cloth.computeVertexNormals()
    const bend = cloth.attributes.normal as BufferAttribute, one = new Vector3(), other = new Vector3()
    for (let i = 0; i < rings; i++) {
        const a = i * (around + 1), b = a + around
        one.fromBufferAttribute(bend, a).add(other.fromBufferAttribute(bend, b)).normalize()
        bend.setXYZ(a, one.x, one.y, one.z)
        bend.setXYZ(b, one.x, one.y, one.z)
    }
    return cloth
}

/** What long hair lies on: skull, face, neck and shoulders */
const BODY = [[0, 0.036, 0, 0.099], [0, 0.0, 0.03, 0.092], [0, -0.055, 0.03, 0.07], [0, -0.105, -0.005, 0.064], [0.12, -0.24, -0.045, 0.085], [-0.12, -0.24, -0.045, 0.085], [0, -0.24, -0.05, 0.11]]
    .map(([x, y, z, r]) => new Sphere(new Vector3(x, y, z), r))

/** Keeps long hair out of the face: it goes by at the side where it grows */
function besideFace(p: Vector3, root: Vector3) {
    if (p.z < 0.015 || p.y > 0.1) return
    const half = 0.074 * Math.sqrt(MathUtils.smoothstep(0.1 - p.y, -0.004, 0.075)) * MathUtils.smoothstep(p.z, 0.015, 0.06)
    const side = Math.abs(root.x) > 0.004 ? Math.sign(root.x) : Math.sign(p.x) || 1
    if (p.x * side < half) p.x = side * half
}
const pigmentOf = (color: HairColor = 'brown'): HairPigment => typeof color === 'string' ? HAIR_COLORS[color] : color
/** The irises that were made. They take a while and there are only a few: dispose() takes them off the GPU, not from here */
const irises: Partial<Record<keyof typeof IRIS_COLORS, IrisMaps>> = {}
/** Text of data that is the same for the same data, in whatever order it was put together */
const textOf = (v: unknown): string => JSON.stringify(v, (_, o) => o && typeof o === 'object' && !Array.isArray(o) ? ArrayBuffer.isView(o) ? Array.from(o as any) :
    Object.fromEntries(Object.entries(o).filter(e => e[1] !== undefined).sort((a, b) => a[0] < b[0] ? -1 : 1)) : o)
/** All that is drawn as strands. Fuzz: the fine hair of the face */
const STRANDS = ['hair', 'brows', 'beard', 'fuzz'] as const
/** What each part of a person is made from: it is made again only when this changes */
/** How much hair is left where it goes back: from the front, at the temples, and around the crown */
function hairline(line: number, temples: number, crown: number) {
    const {smoothstep, lerp} = MathUtils
    // thin at the edge: hair is so dense that a third of it still looks like all of it
    return (p: Vector3) => {
        // the way over the head from front to back, in degrees: the hair of the model begins at about 28, the top is at 85
        const over = Math.atan2(p.y - 0.04, p.z + 0.01) * 180 / Math.PI, side = Math.abs(p.x), wave = 2.5 * Math.sin(170 * p.x + 1) + 1.5 * Math.sin(410 * p.x) + 2 * Math.sin(260 * p.z + 90 * p.x)
        const from = 22 + 56 * line + 44 * temples * Math.exp(-0.5 * ((side - 0.045) / 0.019) ** 2) + wave
        const front = p.z > -0.09 ? lerp(smoothstep(over, from - 9, from + 15) ** 2.6, 1, smoothstep(side, 0.059, 0.074)) : 1
        const r = 0.062 * crown * (1 + 0.1 * Math.sin(5 * Math.atan2(p.x, p.z + 0.05))), d = Math.hypot(p.x, p.y - 0.112, p.z + 0.052)
        return front * (crown ? lerp(1, smoothstep(d, 0.35 * r, 1.35 * r) ** 2.2, Math.min(1, 1.6 * crown)) : 1)
    }
}
/** Reads how bright a picture is, laid out like the templates: the forehead at the top */
function sampler(image?: ImageBitmap) {
    if (!image) return undefined
    const w = Math.min(1024, image.width), h = Math.min(1024, image.height), canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const c = canvas.getContext('2d', {willReadFrequently: true})!
    c.drawImage(image, 0, 0, w, h)
    const {data: pixels} = c.getImageData(0, 0, w, h)
    return (u: number, v: number) => pixels[4 * (Math.min(h - 1, Math.max(0, Math.floor((1 - v) * h))) * w + Math.min(w - 1, Math.max(0, Math.floor(u * w)))) + 1] / 255
}
const inputs = {
    shape: (r: FaceRecipe) => [r.lines, r.neck, r.seed, r.feminine, r.ancestry, r.variety, r.shape, r.modes, r.age ?? 30],
    iris: (r: FaceRecipe) => [r.eyes?.color ?? 'brown'],
    sclera: (r: FaceRecipe) => [r.eyes?.veins, r.eyes?.yellow, r.seed],
    // a haircut lies on the shape of this person
    hair: (r: FaceRecipe): unknown[] => [r.hair, r.seed, ...r.hair?.cut ? inputs.shape(r) : []],
    brows: (r: FaceRecipe) => [r.brows, r.eyes?.lashes, r.hair?.color, r.hair?.grey, r.hair?.shine, r.seed],
    beard: (r: FaceRecipe) => [r.beard, r.hair?.color, r.hair?.grey, r.hair?.shine, r.seed],
    fuzz: (r: FaceRecipe) => [r.fuzz, r.hair?.color, r.skin?.melanin, r.seed],
}
const irisOf = ({eyes}: FaceRecipe): IrisOptions => typeof eyes?.color === 'object' ? eyes.color : IRIS_COLORS[eyes?.color ?? 'brown']
/** For the eyes of {@link Face.eyes}, each with its own veins */
const scleraOf = ({eyes, seed = 0}: FaceRecipe, size = 1024): ScleraOptions[] => [0, 1].map(i => ({size, veins: eyes?.veins ?? 1, yellow: eyes?.yellow ?? 0.15, seed: 2 * seed + i + 1, nose: i ? 1 : -1}))
interface Made extends Record<typeof STRANDS[number], Mesh2 | undefined> {shape: FaceForm, iris: IrisMaps, sclera: Texture[]}
/** A head with all that its expressions need */
interface FaceForm {modes: ArrayLike<number>, position: Float32Array, normal: Float32Array, eyes: [number[], number[]], lids?: Float32Array[], normals?: Float32Array[]}
/** The next person, worked out ahead */
interface Ahead {pace: Pace, surface: Float32Array | null, parts: {[K in keyof Made]?: {key: string, value: Promise<Made[K]>}}, stopped?: boolean}
/** The white of an eye, in the shadow of its lids */
const SCLERA = '#c2aa9c'
type Part = 'top' | 'jewelry' | 'shape' | 'skin' | 'iris' | 'sclera' | 'eyes' | typeof STRANDS[number]

/**
 * A person, from a {@link FaceModel} and a recipe. {@link object} goes into the scene. It needs {@link SkinPlugin},
 * {@link EyePlugin} and {@link HairPlugin} in the viewer.
 */
export class Face {
    readonly object = new Object3D2()
    readonly head: SkinnedMesh
    readonly neck = new Bone()
    readonly eyes: Mesh2[]
    readonly material: PhysicalMaterial
    readonly skin: FaceSkin
    readonly shirt: Mesh2
    /** Teeth, gums and tongue, when the model has them */
    readonly mouth?: Mesh2
    /** Moves its face and its eyes. In a viewer with `CharacterPlugin`, `CharacterPlugin.Get(face.object)` does it too */
    readonly rig: CharacterRig
    /**
     * The surface of a scan of this person: how much further each vertex goes than the numbers say, x, y and z for each.
     * It is not part of the recipe. Set it before {@link set}
     */
    surface: Float32Array | null = null
    private _tissues: Mesh2[]
    private _worn = textOf([undefined, false])
    private _jewelry: Mesh2[] = []
    private _recipe: FaceRecipe = {}
    private _done: Partial<Record<Part, string>> = {}
    /** How far the lids are closed at rest */
    private _lids = 0
    private _surface: Float32Array | null = null
    /** How far the lids were closed when the eyes got to know where they are */
    private _lidsAt?: number
    private _hair: Partial<Record<typeof STRANDS[number], Mesh2>> = {}
    private _iris?: IrisMaps
    private static _disposeIris(maps?: IrisMaps) {
        maps?.irisMap.dispose()
        maps?.irisHeightMap.dispose()
    }
    /** The head at rest with its masks, where hair grows */
    private _rest = new BufferGeometry2()
    private _queue: Promise<unknown> = Promise.resolve()
    private _scleraSize: number

    private constructor(readonly model: FaceModel, private _data: Data, private _renderer: IWebGLRenderer | WebGLRenderer, scale: number, private _strandShare: number) {
        this._scleraSize = scale < 1 ? 512 : 1024
        const {info, count, index, unique, rest} = model, d = _data, g = new BufferGeometry2(), normal = smoothNormals(rest, index, unique)
        g.setAttribute('position', new BufferAttribute(Float32Array.from(rest), 3))
        g.setAttribute('normal', new BufferAttribute(Float32Array.from(normal), 3))
        g.setAttribute('uv', d.uv)
        g.setAttribute('skinThickness', new BufferAttribute(Float32Array.from(d.thickness, v => v * 1e-6), 1))
        g.setIndex(new BufferAttribute(index, 1))
        // the head turns on the neck, the shoulders stay
        const bones = new Uint8Array(4 * count), weights = new Uint8Array(4 * count)
        for (let i = 0; i < count; i++) {
            bones[4 * i + 1] = 1
            weights[4 * i] = 255 - d.neck[i]
            weights[4 * i + 1] = d.neck[i]
        }
        g.setAttribute('skinIndex', new BufferAttribute(bones, 4))
        g.setAttribute('skinWeight', new BufferAttribute(weights, 4, true))
        g.morphTargetsRelative = true
        const opens = info.mouth?.expressions ?? [], names = [...MORPHS, ...opens]
        g.morphAttributes.position = names.map((_, i) => new BufferAttribute(d.morphs[i] ?? d.mouth?.open[i - MORPHS.length] ?? new Float32Array(3 * count), 3))
        g.morphAttributes.normal = names.map(() => new BufferAttribute(new Float32Array(3 * count), 3))

        this._rest.setAttribute('position', new BufferAttribute(rest, 3))
        this._rest.setAttribute('normal', new BufferAttribute(normal, 3))
        this._rest.setAttribute('uv', d.uv)
        for (const [name, mask] of Object.entries(d.masks)) this._rest.setAttribute(name, new BufferAttribute(mask, 1, true))
        this._rest.setIndex(g.index!)

        this.skin = new FaceSkin(model, d.uv, d.masks, model.read, scale)
        const {color, normal: relief, detail, narrow} = this.skin.targets
        this.material = new PhysicalMaterial({name: 'skin', map: color.texture as any, normalMap: relief.texture as any, roughnessMap: narrow.texture as any, roughness: 0.88, side: DoubleSide})
        SkinPlugin.EnableSkin(this.material, {scatterDistance: [0.36, 0.125, 0.095], wideSmooth: 0, detailMap: detail.texture as any})
        this.head = new SkinnedMesh(g, this.material)
        this.head.name = 'head'
        const chest = new Bone()
        this.neck.position.set(0, -0.12, -0.03)
        chest.add(this.neck)
        this.head.add(chest)
        this.head.bind(new Skeleton([chest, this.neck]))
        this.head.morphTargetInfluences = names.map(() => 0)
        this.head.morphTargetDictionary = Object.fromEntries(names.map((n, i) => [n, i]))
        this.head.castShadow = this.head.receiveShadow = true

        this.eyes = [0, 1].map(() => {
            const eye = EyePlugin.CreateEye(info.eyeRadius, {scleraColor: SCLERA, limbus: 0.7, limbusWidth: 1, relief: 0.75})
            eye.castShadow = false // it lies behind the lids: then a glance does not draw all shadows again
            return eye
        })
        this._tissues = [-1, 1].map(nose => EyePlugin.CreateTissue(info.eyeRadius, nose as 1 | -1))
        this.neck.add(...this.eyes as any[], ...this._tissues as any[])

        if (d.mouth) {
            const m = new BufferGeometry2()
            m.setAttribute('position', new BufferAttribute(new Float32Array(d.mouth.position.length), 3))
            m.setAttribute('color', new BufferAttribute(d.mouth.color, 3, true))
            m.setIndex(new BufferAttribute(d.mouth.index, 1))
            m.morphTargetsRelative = true
            m.morphAttributes.position = d.mouth.morphs.map(a => new BufferAttribute(a, 3))
            this.mouth = new Mesh2(m, new PhysicalMaterial({name: 'mouth', vertexColors: true, roughness: 0.22}) as any) as any
            this.mouth!.name = 'mouth'
            this.mouth!.morphTargetInfluences = opens.map(() => 0)
            this.mouth!.morphTargetDictionary = Object.fromEntries(opens.map((n, i) => [n, i]))
            this.mouth!.receiveShadow = true
            this.mouth!.castShadow = false // the lips are in front of it
            this.neck.add(this.mouth as any)
        }

        const cloth = shirtGeometry(d.shirt)
        this.shirt = new Mesh2(cloth, new PhysicalMaterial({name: 'shirt', color: '#101014', roughness: 0.9, sheen: 1, sheenRoughness: 0.6, sheenColor: '#1a1a20' as any, side: DoubleSide}) as any) as any
        this.shirt.name = 'shirt'
        this.shirt.userData.areaShadowMap = 512
        this.shirt.castShadow = this.shirt.receiveShadow = true
        this.object.name = 'face'
        this.object.add(this.head as any, this.shirt as any)
        this.neck.name = 'neck'
        this.eyes.forEach((e, i) => {
            e.name = i ? 'eyeRight' : 'eyeLeft'
            // people see a little beside the axis of their eyes
            e.rotation.set(0.026, (i ? -1 : 1) * 0.07, 0, 'YXZ')
        })
        this.object.userData.character = {eyes: this.eyes.map(e => e.name), head: 'neck', expressions: expressions(0, opens), license: model.license} satisfies CharacterInfo
        this.rig = CharacterRig.Of(this.object as any)
    }

    /**
     * @param options `scale`: size of the maps of the skin, 0.5 for a quarter of the memory. `strands`: share of the strands of hair, which are wider
     * then. For phones: `{scale: 0.5, strands: 0.5}`
     */
    static async Create(model: FaceModel, renderer: IWebGLRenderer | WebGLRenderer, recipe: FaceRecipe = {}, {scale = 1, strands = 1} = {}): Promise<Face> {
        let d = data.get(model)
        if (!d) data.set(model, d = readData(model))
        const face = new Face(model, await d, renderer, scale, strands)
        await face.set(recipe)
        return face
    }

    /** Pictures of recipes, by their URL. One that does not load is left out, with a warning */
    private _pictures = new Map<string, Promise<ImageBitmap | undefined>>()
    private async _picture(url: string) {
        let image = this._pictures.get(url)
        if (!image) {
            // those of a few people: the pictures are large
            for (const old of [...this._pictures.keys()].slice(0, -3)) this._pictures.delete(old)
            this._pictures.set(url, image = fetch(url).then(async x => {
                if (!x.ok) throw new Error(`${x.status}`)
                return createImageBitmap(await x.blob(), {premultiplyAlpha: 'none'})
            }).catch(e => {
                console.warn(`Face: cannot load the picture ${url.slice(0, 120)}`, e)
                this._pictures.delete(url)
                return undefined
            }))
        }
        return image
    }

    /** The recipe as it is now */
    get recipe(): FaceRecipe { return structuredClone(this._recipe) }

    private _brought = false
    /** Puts a picture of a skin on the face, or takes it off again (null). It is not part of the recipe, unlike `skin.picture` with its URL. A saved GLB has both */
    async setPicture(picture: FacePicture | null) {
        await this._queue
        this._brought = !!picture
        this.skin.setPicture(picture)
        delete this._done.skin
        return this.set(this._recipe)
    }

    /** The numbers of this person, to blend it with others */
    get modes() { return this.model.identity(this._recipe) }

    /**
     * Changes the person. Only what differs from before is done again.
     * @param quick for a slider that is still moving: the shape without what takes longer
     */
    async set(recipe: FaceRecipe, quick = false): Promise<void> {
        const r = this._recipe = structuredClone(recipe)
        // one after the other; of those that wait only the last one matters
        const next = this._queue.then(async() => {
            if (this._recipe === r) await this._apply(r, quick)
        })
        this._queue = next.catch(() => { /* the caller gets it */ })
        return next
    }

    private _ahead?: Ahead
    /**
     * Works out a person ahead, a few ms at a time in turns with all else that the page does. {@link set} with the same recipe then only
     * has to show them, and finishes at once what is not ready. One person at a time: another one takes its place.
     */
    async prepare(recipe: FaceRecipe): Promise<void> {
        this._forget()
        const r = structuredClone(recipe), pace = new Pace(), ahead: Ahead = this._ahead = {pace, surface: this.surface, parts: {}}
        // to the GPU now, one at a time: large ones take a while there
        const upload = async(textures: Texture[]) => {
            for (const t of textures) {
                await pace.rest()
                if (pace.now || ahead.stopped) return
                ;(this._renderer as WebGLRenderer).initTexture(t)
            }
        }
        let before: Promise<unknown> = this.skin.load(r.skin?.age ?? r.age ?? 30).then(upload).catch(() => { /* set() reports it */ })
        for (const part of Object.keys(inputs) as (keyof Made)[]) {
            const key = textOf(inputs[part](r))
            if (this._done[part] === key) continue
            const value = before.then(async() => {
                if (ahead.stopped) throw new Error('Someone else comes next')
                return this._make(part, r, pace)
            }) as Promise<any>
            ahead.parts[part] = {key, value}
            before = value.then(async(made?: Mesh2) => {
                const hair = made?.isObject3D ? made.geometry.userData.__hair : undefined
                if (hair) await upload([hair.points, hair.strands])
            }).catch(() => { /* set() makes it again, and reports it */ })
        }
        await before
    }

    /** What was worked out ahead and is not needed */
    private _forget() {
        const ahead = this._ahead
        if (!ahead) return
        this._ahead = undefined
        ahead.stopped = true
        for (const part of STRANDS) ahead.parts[part]?.value.then(hair => hair && this._freeHair(hair)).catch(() => { /* there is none */ })
    }

    /** A part of a person: the one that was worked out ahead, when it is the same */
    private async _part<K extends keyof Made>(part: K, key: string, r: FaceRecipe): Promise<Made[K]> {
        const ahead = this._ahead, ready = ahead?.parts[part]
        if (ready?.key === key && ahead!.surface === this.surface) {
            delete ahead!.parts[part]
            ahead!.pace.hurry()
            try {
                return await ready.value as Made[K]
            } catch { /* once more */ }
        }
        return this._make(part, r, new Pace(true))
    }

    private async _make<K extends keyof Made>(part: K, r: FaceRecipe, pace: Pace): Promise<Made[K]> {
        const make: {[P in keyof Made]: () => Promise<Made[P]>} = {
            shape: async() => this._form(r, pace),
            iris: async() => {
                const color = r.eyes?.color ?? 'brown'
                return typeof color === 'string' ? irises[color] ??= await pace.run(createIrisMapsSteps(irisOf(r))) : pace.run(createIrisMapsSteps(color))
            },
            sclera: async() => {
                const out: Texture[] = []
                for (const o of scleraOf(r, this._scleraSize)) out.push(await pace.run(createScleraMapSteps(o)))
                return out
            },
            hair: async() => r.hair?.cut && (r.hair.amount ?? 1) > 0 ? this._wearCut(r, r.hair.cut, pace) : pace.run(this._growHair(r)), brows: async() => pace.run(this._makeBrows(r, r.brows?.mask ? sampler(await this._picture(r.brows.mask)) : undefined)), beard: async() => pace.run(this._growBeard(r, r.beard?.mask && (r.beard.amount ?? 0) > 0 ? sampler(await this._picture(r.beard.mask)) : undefined)), fuzz: async() => pace.run(this._growFuzz(r)),
        }
        return make[part]()
    }

    private async _apply(r: FaceRecipe, quick: boolean) {
        const before = {...this._done}
        try {
            await this._applyAll(r, quick)
        } catch (e) {
            // what changed may be half there, like after a file that did not load: the next call makes it again
            for (const part of Object.keys(this._done) as Part[]) if (this._done[part] !== before[part]) delete this._done[part]
            throw e
        }
    }

    private async _applyAll(r: FaceRecipe, quick: boolean) {
        const age = r.age ?? 30, {shine, pores, scatter, age: skinAge = age, ...skin} = r.skin ?? {}
        if (this.surface !== this._surface) {
            this._surface = this.surface
            delete this._done.shape
        }
        const changed = (part: Part, key: string) => {
            // a recipe without this part has no key: it still has to be made once
            if (part in this._done && this._done[part] === key) return false
            this._done[part] = key
            return true
        }
        const key = (part: keyof Made) => textOf(inputs[part](r))
        if (!quick) this.skin.load(skinAge).catch(() => { /* draw() below reports it */ })
        // all that takes time first: then everything changes in the same frame
        const form = changed('shape', key('shape') + (quick ? ' quick' : '')) ? quick ? await this._form(r, new Pace(true), true) : await this._part('shape', key('shape'), r) : undefined
        const strands = STRANDS, hair: {part: typeof STRANDS[number], mesh?: Mesh2}[] = []
        if (!quick) for (const part of strands) if (changed(part, key(part))) hair.push({part, mesh: await this._part(part, key(part), r)})
        const old = this._iris
        if (changed('iris', key('iris'))) this._iris = await this._part('iris', key('iris'), r)
        const sclera = !quick && changed('sclera', key('sclera')) ? await this._part('sclera', key('sclera'), r) : undefined
        const skinChanged = !quick && changed('skin', textOf([skin, skinAge, r.lines, r.seed]))
        if (skinChanged) await this.skin.load(skinAge)
        const lids = 0.3 * (1 - (r.eyes?.open ?? 1))
        if (form || lids !== this._lids) {
            this.rig.change(() => {
                if (form) this._setForm(form)
                this._lids = lids
                // eyes that are more open than normal are a bit of the opposite of closing
                this.head.morphTargetInfluences![MORPHS.indexOf('blinkHalf')] = halfShut(lids)
                this.rig.info.expressions = expressions(lids, this.model.info.mouth?.expressions ?? [])
            })
        }
        if (!quick && (form || lids !== this._lidsAt)) {
            this._lidsAt = lids
            const g = this.head.geometry, half = MORPHS.indexOf('blinkHalf'), by = g.morphAttributes.position[half].array
            for (const [i, e] of this.eyes.entries()) {
                const center = e.position.clone().add(this.neck.position).toArray(), radius = this.model.info.eyeRadius, nose = i ? 1 : -1
                const at = eyeLids(g.attributes.position.array, g.index!.array, center, radius, [{by, amount: halfShut(lids)}])
                if (form) EyePlugin.FitTissue(this._tissues[i], nose, eyeCorner(g.attributes.position.array, g.index!.array, center, nose, radius), radius)
                Object.assign((e.material as any).userData._eye, {lids: at})
                ;(e.material as any).setDirty()
            }
        }
        this.material.specularIntensity = shine ?? 1
        Object.assign(this.material.userData._skin!, {scatter: scatter ?? 1, poreHighlight: pores ?? 1.9})
        this.material.setDirty()
        if (skinChanged) {
            this.skin.setFolds(r.lines === null ? null : (await this.model.folds()).skin(r.lines ?? {}, r.seed ?? 0))
            if (!this._brought) {
                const {picture, pictureAmount: amount, pictureRelief: relief} = skin, image = picture ? await this._picture(picture) : undefined
                this.skin.setPicture(image ? {image, amount, relief} : null)
            }
            await this.skin.draw(this._renderer, skinAge, skin)
            this.material.setDirty()
        }
        if (changed('eyes', textOf(r.eyes))) {
            for (const e of this.eyes) {
                Object.assign((e.material as any).userData._eye, this._iris, {pupil: r.eyes?.pupil ?? 1.7, irisColor: '#b9b1a7', iris: irisOf(r), scleraColor: '#' + new Color(SCLERA).multiplyScalar(r.eyes?.white ?? 1).getHexString(), catchlight: EYE_DEFAULTS.catchlight * (r.eyes?.shine ?? 1)})
                ;(e.material as any).setDirty()
            }
            for (const t of this._tissues) {
                (t.material as any).color.setScalar(r.eyes?.white ?? 1)
                ;(t.material as any).setDirty()
            }
        }
        if (old !== this._iris) Face._disposeIris(old)
        if (sclera) {
            this.eyes.forEach((e, i) => {
                const eye = (e.material as any).userData._eye
                eye.scleraMap?.dispose()
                Object.assign(eye, {scleraMap: sclera[i], sclera: scleraOf(r, this._scleraSize)[i]})
                ;(e.material as any).setDirty()
            })
        }
        for (const {part, mesh} of hair) this._setHair(part, mesh)
        const {top = {}} = r, worn = textOf([top.style, top.style === 'funnel' && r.seed])
        // a collar goes around the neck of this person
        if (!quick && (this._worn !== worn || form && top.style === 'funnel')) {
            this._worn = worn
            const before = this.shirt.geometry
            this.shirt.geometry = shirtGeometry(top.style === 'funnel' ? funnelNeck(this._data.shirt, this.head.geometry.attributes.position.array, r.seed) : this._data.shirt) as any
            before.dispose()
        }
        if (!quick && (changed('jewelry', textOf(r.jewelry)) || form && this._jewelry.length)) {
            this._dropJewelry()
            const {earL, earR} = this.model.info.places
            this._jewelry = makeJewelry(r.jewelry ?? {}, this.head.geometry.attributes.position.array, {left: this._moved(earL), right: this._moved(earR)})
            for (const m of this._jewelry) {
                m.position.copy(this.neck.position).negate()
                this.neck.add(m as any)
            }
        }
        if (changed('top', textOf([top.material, top.color]))) dressTop(this.shirt.material as any, top)
    }

    private _dropJewelry() {
        for (const m of this._jewelry) {
            m.removeFromParent()
            m.geometry.dispose()
            ;(m.material as any).dispose()
        }
        this._jewelry = []
    }

    /** Where a place of the model is on this person: it goes with the nearest point of the skin */
    private _moved(at: number[]): number[] {
        const {rest} = this.model, now = this.head.geometry.attributes.position.array
        let near = Infinity, i = 0
        for (let k = 0; k < rest.length; k += 3) {
            const d = (rest[k] - at[0]) ** 2 + (rest[k + 1] - at[1]) ** 2 + (rest[k + 2] - at[2]) ** 2
            if (d < near) {
                near = d
                i = k
            }
        }
        return [0, 1, 2].map(k => at[k] + now[i + k] - rest[i + k])
    }

    /** The head of a person. `quick`: without what its expressions need */
    private async _form(r: FaceRecipe, pace: Pace, quick = false): Promise<FaceForm> {
        const {model} = this, age = r.age ?? 30, rest = pace.now ? undefined : async() => pace.rest()
        const modes = model.identity(r), shape = await model.shape(modes, age, {neck: r.neck ?? 1 - 0.75 * (r.feminine ?? 0.5), surface: this.surface, folds: r.lines === null ? undefined : r.lines ?? {}, seed: r.seed, rest}), {position, normal, eyes} = shape
        if (quick) return {modes, position, normal, eyes}
        const lids: Float32Array[] = [], normals: Float32Array[] = [], half = MORPHS.indexOf('blinkHalf')
        for (const name of ['blinkHalf', 'blink'] as const) {
            await pace.rest()
            lids.push(await model.lids(name, age, shape))
        }
        const stored = this.head.geometry.morphAttributes.position
        for (let m = 0; m < stored.length; m++) {
            await pace.rest()
            const d = lids[m - half] ?? stored[m].array, moved = new Float32Array(position.length)
            for (let i = 0; i < moved.length; i++) moved[i] = position[i] + d[i]
            const n = smoothNormals(moved, model.index, model.unique)
            for (let i = 0; i < n.length; i++) n[i] -= normal[i]
            normals.push(n)
        }
        return {modes, position, normal, eyes, lids, normals}
    }

    /** The teeth of a person: the numbers move them like the rest of the head */
    private _setMouth(modes: ArrayLike<number>) {
        const d = this._data.mouth, {info} = this.model
        if (!d || !this.mouth) return
        const g = this.mouth.geometry, to = g.attributes.position.array as Float32Array, n = to.length, {x, y, z} = this.neck.position, off = [x, y, z]
        for (let i = 0; i < n; i++) to[i] = d.position[i] - off[i % 3]
        for (let k = 0; k < info.modes.count; k++) {
            const s = (modes[k] - info.start[k]) * info.mouth!.scale[k] / 127
            if (s) for (let i = 0, o = k * n; i < n; i++, o++) to[i] += s * d.modes[o]
        }
        g.attributes.position.needsUpdate = true
        g.computeVertexNormals()
        g.computeBoundingSphere()
    }

    private _setForm({position, normal, eyes, lids, normals, modes}: FaceForm) {
        this._setMouth(modes)
        const g = this.head.geometry
        for (const [name, values] of [['position', position], ['normal', normal]] as const) {
            const a = g.attributes[name] as BufferAttribute
            a.array.set(values)
            a.needsUpdate = true
        }
        eyes.forEach((e, i) => {
            this.eyes[i].position.fromArray(e).sub(this.neck.position)
            this._tissues[i].position.copy(this.eyes[i].position)
        })
        if (lids && normals) {
            const half = MORPHS.indexOf('blinkHalf')
            lids.forEach((d, i) => (g.morphAttributes.position[half + i].array as Float32Array).set(d))
            normals.forEach((n, m) => (g.morphAttributes.normal[m].array as Float32Array).set(n))
            // three.js reads morph targets again only after this
            g.dispose()
        } else if (g.boundingSphere) return // while a slider moves the bounds of before are good enough
        g.computeBoundingBox()
        g.computeBoundingSphere()
        g.userData.boundsVersion = (g.userData.boundsVersion ?? 0) + 1
    }

    private _setHair(part: typeof STRANDS[number], hair?: Mesh2) {
        const old = this._hair[part]
        old?.removeFromParent()
        this._hair[part] = hair
        // the old hair goes when the new one is there: else three.js would throw the shaders away and make them again
        if (old && !hair) this._freeHair(old)
        if (!hair) return
        if (old) {
            this._oldHair.add(old)
            hair.onAfterRender = (_renderer, _scene, _camera, _geometry, material) => {
                if (material !== hair.material as any) return
                hair.onAfterRender = () => { /* once */ }
                this._freeHair(old)
            }
        }
        hair.name = part
        if (part === 'fuzz') hair.castShadow = false
        HairPlugin.Follow(hair, this.head as any, this._grownOn.get(hair) ?? this._rest.attributes.position)
    }

    /** Hair that was replaced, and is still on the GPU */
    private _oldHair = new Set<Mesh2>()
    private _freeHair(hair: Mesh2) {
        this._oldHair.delete(hair)
        hair.geometry.dispose()
        ;(hair.material as any).dispose()
    }

    private *_strands(strands: Steps<HairStrands>, settings: HairSettings): Steps<Mesh2> {
        return HairPlugin.CreateHair(yield *createHairGeometrySteps(yield *strands), settings)
    }

    private _cuts = new Map<string, Promise<Haircut>>()
    /** The vertices that hair was made for, when these are not those of the model at rest */
    private _grownOn = new WeakMap<Mesh2, BufferAttribute>()

    /** A haircut from a file ({@link HAIRCUTS}), with short hair of the same colour under it */
    private async _wearCut(r: FaceRecipe, name: string, pace: Pace): Promise<Mesh2> {
        const url = HAIRCUTS[name] ?? name, {amount = 1, color, grey = 0, shine = 1} = r.hair ?? {}, mm = 1e-3
        if (!url.includes('/')) throw new Error(`Face: no haircut ${name}. There are: ${Object.keys(HAIRCUTS).join(', ')}, or a URL`)
        let cut = this._cuts.get(url)
        if (!cut) {
            this._cuts.set(url, cut = fetch(url).then(async a => {
                if (!a.ok) throw new Error(`Face: the haircut ${url} did not load (${a.status})`)
                return readHaircut(await a.arrayBuffer())
            }))
            cut.catch(() => this._cuts.delete(url)) // asked for again the next time
        }
        const {position, normal} = await this._form(r, pace, true), now = position.slice(), out = normal.slice(), share = this._strandShare, seed = r.seed ?? 0
        const fitted = await pace.run(fitHaircut(await cut, {rest: this._rest.attributes.position.array, now, normal: out}, Math.min(1, amount) * share))
        const head = headWith(this._rest, now, out), pigment = pigmentOf(color), wider = 1 / share ** 0.8
        const under = await pace.run(growHairSteps(head as any, {count: Math.round(130000 * share), mask: 'scalp', seed: seed + 1, length: 14 * mm, lengthVariation: 0.4, points: 6, radius: 4.2e-5 * wider, edge: 0.3, gravity: 0.5, pigment, grey, comb: (p, n) => {
            // down and to the back, flat on the head
            const way = new Vector3(0.5 * Math.sign(p.x), -0.5, -1)
            return way.lerp(new Vector3(0, -1, 0), MathUtils.smoothstep(Math.abs(way.dot(n)), 0.5, 1)).multiplyScalar(3)
        }}))
        const hair = HairPlugin.CreateHair(await pace.run(createHairGeometrySteps(haircutStrands(fitted, under, {pigment, grey, radius: 4.6e-5 * wider}, seededRandom(seed + 7)))), {scatter: 0.6, specular: 1.7 * shine, roughness: 0.3, minWidth: 0.25, depth: 1.5, tufts: 0.35})
        this._grownOn.set(hair, head.attributes.position as BufferAttribute)
        return hair
    }

    private *_growHair({hair: h = {}, seed = 0}: FaceRecipe): Steps<Mesh2 | undefined> {
        const {amount = 1, length = 12, sides = length, curls = 0.1, color, grey = 0, comb = 'none', volume = 0.5, shine = 1, line = 0, temples = 0, crown = 0, coils = 0} = h
        if (amount <= 0) return undefined
        const mm = 1e-3, springs: HairCoils | undefined = coils > 0 ? {radius: coils / 2 * mm} : undefined, long = length > 80 && !springs, lies = length > 30 && !springs, way = new Vector3(), lay = MathUtils.clamp(length / 14, 0, 2.6), waves = long ? 3 + length / 40 : 1 + length / 13
        // the way it is combed: from a parting to the sides, or all to one side
        const part = comb === 'left' ? 0.032 : comb === 'right' ? -0.032 : 0, down = new Vector3(0, -1, 0)
        return yield *this._strands(growHairSteps(this._rest as any, {
            count: Math.round((springs ? 230000 : long ? 480000 : MathUtils.lerp(460000, 340000, Math.min(1, length / 40))) * amount * this._strandShare), mask: 'scalp', where: line || temples || crown ? hairline(line, temples, crown) : undefined, seed: seed + 1,
            // shorter from the height of the brows down
            length: sides < length ? (p: Vector3) => mm * MathUtils.lerp(sides, length, MathUtils.smoothstep(p.y, 0.03, 0.085)) : length * mm,
            coils: springs, lengthVariation: springs ? 0.12 : long ? 0.16 : 0.3, radius: (springs ? 4.6e-5 : long ? 3.8e-5 : 4.2e-5) / this._strandShare ** 0.8, points: springs ? Math.min(48, Math.ceil(9 * coilTurns(length * mm, springs)) + 4) : long ? 26 : lies ? 16 : Math.max(length > 25 ? 12 : 7, Math.ceil(6 * waves * Math.min(1, 2 * curls)) + 1), edge: 0.35,
            gravity: springs ? 0.1 : long ? 4.5 : lies ? 0.5 : 0.15 * lay * (1 - curls), lieOn: long ? BODY : undefined, hug: lies && !long ? (3 + 16 * volume) * mm : 0, steer: long && comb !== 'forward' ? besideFace : undefined, volume: (2 + (long ? 16 : 11) * volume) * mm,
            clump: springs ? 0 : MathUtils.clamp(length / 40, 0, 1) * (long ? 0.75 : 0.5) * (1 - 0.3 * curls), clumps: long ? 1500 : 3800, tufts: lies || springs ? 0 : 0.7 * (1 - curls) * MathUtils.smoothstep(length, 3, 14),
            curl: springs ? 0 : curls * (long ? 0.1 : 0.6), curls: waves, pigment: pigmentOf(color), grey,
            comb: comb === 'none' && !lies ? undefined : (p, n) => {
                if (lies && comb !== 'forward') {
                    if (comb === 'back') way.set(0.5 * Math.sign(p.x), 0.05, -1)
                    else way.set(p.x > part ? 1 : -1, long ? -0.2 : 0.1, -0.5)
                } else if (comb === 'forward') way.set(0, -0.1, 1)
                else if (comb === 'back') way.set(0.15 * Math.sign(p.x), 0.05, -1)
                else way.set(comb === 'left' ? -1 : 1, 0, -0.25)
                way.normalize()
                // where the skin faces that way, down: else the hair would stand around one point there
                return way.lerp(down, MathUtils.smoothstep(Math.abs(way.dot(n)), 0.35, 0.8)).multiplyScalar(springs ? 0.4 : long ? 1.5 : lay)
            },
        }), {scatter: springs ? 0.75 : long ? 0.5 : 0.65, specular: (springs ? 0.9 : long ? 2 : 1.3) * shine, roughness: long ? 0.28 : 0.35, minWidth: 0.25, depth: springs ? 0.45 : long ? 1.1 : 0.9, tufts: springs ? 0.25 : long ? 0.7 : lies ? 0.6 : MathUtils.lerp(0.4, 1, MathUtils.smoothstep(length, 3, 14))})
    }

    private *_growBeard({beard: b = {}, hair, seed = 0}: FaceRecipe, mask?: (u: number, v: number) => number): Steps<Mesh2 | undefined> {
        const {amount = 0, length = 3, style = 'full', color = hair?.color, grey = hair?.grey ?? 0, curls = 0.1, width = 1, moustache = 1, chin = 1, sides = 1} = b, {smoothstep, lerp} = MathUtils
        if (amount <= 0) return undefined
        // a curtain leaves out the lips, what is under them and the cheeks: it goes from the ears along the jaw
        const [mx, my] = this.model.info.places.mouth, curtain = (p: Vector3) => {
            const side = Math.abs(p.x - mx), edge = my - 0.018 + 1.6 * Math.max(0, side - 0.034)
            return smoothstep(edge - p.y, -0.005, 0.007) * smoothstep(p.y, -0.13, -0.108)
        }
        // three areas that go over into each other: above the mouth and down to its corners, the chin, and from there to the ears
        const share = (p: Vector3) => {
            const side = Math.abs(p.x - mx), above = smoothstep(p.y - my, -0.012 + 0.35 * Math.max(0, side - 0.02), 0.002) * (1 - smoothstep(side, 0.03, 0.042)), middle = 1 - smoothstep(side, 0.022, 0.048)
            return lerp(lerp(sides, chin, middle), moustache, above)
        }
        const same = moustache === 1 && chin === 1 && sides === 1, long = smoothstep(length, 8, 30)
        return yield *this._strands(growHairSteps(this._rest as any, {
            count: Math.round(420000 * amount * this._strandShare), mask: mask ? undefined : style === 'goatee' ? 'goatee' : 'beard',
            where: mask || !same || style === 'curtain' ? (p, _, uv) => (mask ? mask(uv.x, uv.y) : style === 'curtain' ? curtain(p) : 1) * (same ? 1 : smoothstep(share(p), 0.02, 0.12)) : undefined,
            seed: seed + 2, length: same ? length * 1e-3 : p => length * 1e-3 * share(p), lengthVariation: 0.5, radius: 3.6e-5 * width / this._strandShare ** 0.8,
            points: Math.ceil(6 * (1 + length / 12) * (1 + 0.6 * curls)) + 2, tufts: 0.35 * (1 - 0.6 * curls), clump: 0.16 * long, clumps: 9000, gravity: 0.9 + 0.5 * long, curl: lerp(0.27, 0.42, curls), curls: (1 + length / 16) * (1 + 0.7 * curls),
            pigment: pigmentOf(color), grey, comb: p => {
                // a moustache goes to both sides, off the lips. The rest goes down, and at the jaw a bit to the front
                const x = p.x - mx, above = smoothstep(p.y - my, -0.004, 0.006) * (1 - smoothstep(Math.abs(x), 0.03, 0.042)), side = Math.sign(x) * smoothstep(Math.abs(x), 0, 0.004)
                return new Vector3((0.4 + 1.1 * long) * above * side + 0.35 * Math.sin(700 * p.x + 300 * p.y), -0.9 - 0.9 * long * (1 - 0.6 * above), lerp(0.15, 0.5, long) * (1 - above))
            },
        }), {scatter: 0.7, specular: 0.8 * (hair?.shine ?? 1), minWidth: 0.2, depth: 0.8, tufts: 0.8})
    }

    /** The fine fair hair that is all over a face, but not on the lids and the lips. One sees it from near, and where light comes from the side */
    private *_growFuzz({fuzz = 1, hair, skin, seed = 0}: FaceRecipe): Steps<Mesh2 | undefined> {
        if (fuzz <= 0) return undefined
        const {places, eyes, ages} = this.model.info, [mx, my, mz] = places.mouth, [nx, ny, nz] = places.nose, balls = eyes[ages[0]], way = new Vector3(), [eu, pheo] = pigmentOf(hair?.color)
        return yield *this._strands(growHairSteps(this._rest as any, {
            count: Math.round(130000 * fuzz * this._strandShare), seed: seed + 4, points: 4, length: p => p.y > 0.045 ? 0.0014 : 0.0021, lengthVariation: 0.7, radius: 9e-6, curl: 0.2, curls: 0.6, gravity: 0,
            where: p => {
                if (p.z < -0.02 || p.y < -0.115 || p.y > 0.085) return 0
                const eye = Math.min(...balls.map(c => Math.hypot(p.x - c[0], 1.25 * (p.y - c[1]), p.z - c[2]))), mouth = Math.hypot(0.62 * (p.x - mx), 1.7 * (p.y - my), p.z - mz), nose = Math.hypot(p.x - nx, p.y - ny, p.z - nz)
                // most of it is on the cheeks and beside the ears, little on the nose
                return MathUtils.smoothstep(eye, 0.0165, 0.024) * MathUtils.smoothstep(mouth, 0.013, 0.019) * MathUtils.smoothstep(nose, 0.014, 0.034) * MathUtils.lerp(0.12, 1, MathUtils.smoothstep(Math.abs(p.x), 0.025, 0.062)) *
                    (1 - MathUtils.smoothstep(p.y, 0.05, 0.085)) * MathUtils.smoothstep(p.y, -0.115, -0.085)
            },
            // down and to the ears, on the forehead to the sides
            // no two of them the same way
            comb: p => way.set(0.5 * Math.sin(9e3 * p.x + 7e3 * p.y) + Math.sign(p.x) * MathUtils.lerp(0.45, 1, MathUtils.smoothstep(p.y, 0.02, 0.05)), MathUtils.lerp(-1, -0.15, MathUtils.smoothstep(p.y, 0.02, 0.05)), -0.25).multiplyScalar(1.7),
            // fair, also for people with dark hair, but dark on dark skin, whatever colour the hair is dyed
            pigment: [Math.max(MathUtils.clamp(0.2 * eu, 0.06, 0.6), 2.5 * MathUtils.smoothstep(skin?.melanin ?? 0, 0.1, 1.1)), Math.min(0.1, 0.2 * pheo)],
        }), {scatter: 0.6, specular: 0.7, minWidth: 0.3, movingMinWidth: 0.45, fade: 0.3, depth: 0.15, tufts: 0})
    }

    /** Brows and lashes: strands of the head that the model was made from */
    /** The middle of the brows: the height for each distance from the middle of the face, from where the strands of the model are */
    private _arch() {
        const {counts, points, kind} = this._data.strands, at: [number, number][] = []
        let first = 0
        counts.forEach((n, i) => {
            if (kind[i] === 2) at.push([Math.abs(points[3 * first]), points[3 * first + 1]])
            first += n
        })
        at.sort((a, b) => a[0] - b[0])
        const from = at[Math.floor(at.length * 0.01)][0], to = at[Math.floor(at.length * 0.985)][0], steps = 8
        // the lower half is where they are dense: above it are single ones up to the forehead
        const heights = Array.from({length: steps}, (_, k) => {
            const near = at.filter(a => Math.abs((a[0] - from) / (to - from) * (steps - 1) - k) < 0.75).map(a => a[1]).sort((x, y) => x - y)
            return near[Math.floor(near.length * 0.42)]
        })
        const even = heights.map((h, k) => k && k < steps - 1 ? (heights[k - 1] + 2 * h + heights[k + 1]) / 4 : h)
        return {from, to, height: (x: number) => {
            const v = MathUtils.clamp((x - from) / (to - from), 0, 1) * (steps - 1), k = Math.min(steps - 2, Math.floor(v))
            return MathUtils.lerp(even[k], even[k + 1], v - k)
        }}
    }
    private *_makeBrows(r: FaceRecipe, mask?: (u: number, v: number) => number): Steps<Mesh2 | undefined> {
        const {brows: b = {}, hair, seed = 0} = r
        const {amount = 1, width = 1, length = 8, color = hair?.color} = b, s = this._data.strands, [eu, pheo] = pigmentOf(color), arch = this._arch()
        const along = (p: Vector3) => (Math.abs(p.x) - arch.from) / (arch.to - arch.from)
        // broad at the nose, narrow at the tail
        const half = (t: number) => 0.0042 * width * MathUtils.smoothstep(t, -0.06, 0.12) * (1 - 0.72 * MathUtils.smoothstep(t, 0.45, 1)), way = new Vector3()
        const beside = (p: Vector3, t: number) => (p.y - arch.height(Math.abs(p.x))) / Math.max(half(t), 1e-4)
        const brows = amount > 0 ? yield *growHairSteps(this._rest as any, {
            // the count is for the whole head
            count: 520000, seed: seed + 3, points: 8, radius: 4.6e-5, lengthVariation: 0.45, curl: 0.05, curls: 1, gravity: 0, tufts: 0.25,
            where: (p, _, uv) => {
                if (p.z < 0.03) return 0
                if (mask) return 0.8 * amount * mask(uv.x, uv.y)
                const t = along(p)
                if (t < -0.06 || t > 1.04) return 0
                const v = Math.abs(beside(p, t))
                return v > 1.4 ? 0 : 0.62 * amount * (1 - MathUtils.smoothstep(v, 0.2, 1.4)) * MathUtils.smoothstep(t, -0.06, 0.24) * (1 - 0.5 * MathUtils.smoothstep(t, 0.85, 1.04))
            },
            length: p => 1e-3 * length * (1 - 0.35 * MathUtils.smoothstep(along(p), 0.6, 1)),
            // up beside the nose, then outwards, and down along the tail. The upper and the lower ones meet in the middle
            comb: p => {
                const t = along(p), up = MathUtils.lerp(1.5, 0.12, MathUtils.smoothstep(t, 0, 0.35)) - 0.55 * MathUtils.smoothstep(t, 0.55, 1)
                return way.set(Math.sign(p.x) * MathUtils.lerp(0.35, 1, MathUtils.smoothstep(t, 0, 0.3)), up - 0.45 * MathUtils.clamp(beside(p, t), -1, 1), 0).normalize().multiplyScalar(2.6)
            },
            // with fair hair brows are light brown. Paler ones look green in cool light: the pigment is yellow
            pigment: [Math.max(eu * 1.2, 0.8), Math.max(pheo, eu < 0.7 ? 0.25 : 0)], grey: 0.7 * (hair?.grey ?? 0),
        }) : undefined
        // the lashes grow where the model has theirs: along the edges of the lids
        const p = s.points, {eyes, ages} = this.model.info, roots: {at: number[], eye: number[], upper: boolean, strand: number}[] = []
        let first = 0
        s.counts.forEach((n, i) => {
            const at = [p[3 * first], p[3 * first + 1], p[3 * first + 2]]
            if (s.kind[i] > 2) roots.push({at, eye: eyes[ages[0]][at[0] > 0 ? 0 : 1], upper: s.kind[i] === 3, strand: i})
            first += n
        })
        const {points, taper, of: grown, count} = growLashes(roots, r.eyes?.lashes ?? {}, seededRandom(seed * 7 + 5)), keep = grown.map(i => roots[i].strand)
        const pigment = keep.flatMap(i => {
            const k = Math.exp(0.8 * (Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1 - 0.5))
            return [Math.max(eu * 1.2, 2.5) * k, pheo * k]
        })
        const all = (own: number[], of?: ArrayLike<number>) => of ? own.concat(Array.from(of)) : own
        return HairPlugin.CreateHair(yield *createHairGeometrySteps({
            points: new Float32Array(all(points, brows?.points)), counts: all(keep.map(() => count), brows?.counts), triangles: all(keep.map(i => s.triangles[i]), brows?.triangles),
            taper: all(taper, brows?.taper), pigment: all(pigment, brows?.pigment), radius: all(keep.map(() => 4.5e-5), brows?.radius),
        }), {scatter: 0.6, specular: 0.6 * (hair?.shine ?? 1), minWidth: 0.2, tufts: 0.3})
    }

    /** Smile, pucker, frown and blink, 0 to 1. What is left out stays */
    setExpression(e: FaceExpression) { if (this.rig.setExpression(e as Record<string, number>)) this._drawAgain() }

    /** Turns the head, in degrees: to its left, down and to its shoulder */
    turn(yaw: number, pitch = 0, roll = 0) {
        this.rig.turn(yaw, pitch, roll)
        this._drawAgain()
    }

    /** A viewer that stands still draws again */
    private _drawAgain() { this.object.setDirty?.({change: 'face', refreshScene: false}) }

    /** Both eyes look at a place in the world, as far as eyes turn */
    lookAt(target: Vector3) {
        this.rig.lookAt(target)
        if (this.rig.update()) for (const eye of this.eyes) eye.setDirty?.()
    }

    /**
     * For saving: gives {@link object} to `save` with the maps of the skin as pictures. Like
     * `face.baked(o => viewer.export(o, {exportExt: 'glb'}))`
     */
    async baked<T>(save: (object: Object3D2) => Promise<T>): Promise<T> {
        const {color, normal, detail, narrow} = this.skin.targets, m = this.material as any, skin = m.userData._skin, made: Texture[] = []
        // detail keeps its alpha, which JPEG has not
        const picture = async(target: WebGLRenderTarget, type: 'jpeg' | 'png' = 'jpeg') => {
            const {width, height} = target, pixels = new Uint8ClampedArray(4 * width * height), canvas = document.createElement('canvas')
            ;(this._renderer as WebGLRenderer).readRenderTargetPixels(target, 0, 0, width, height, pixels)
            canvas.width = width
            canvas.height = height
            canvas.getContext('2d')!.putImageData(new ImageData(pixels, width, height), 0, 0)
            const t = new Texture(canvas), blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/' + type, 0.95))
            t.name = target.texture.name
            t.colorSpace = target.texture.colorSpace
            t.flipY = false
            t.userData.mimeType = 'image/' + type
            // the writer takes these bytes as they are
            if (blob) (t.source as any)._sourceImgBuffer = await blob.arrayBuffer()
            made.push(t)
            return t
        }
        const maps = await Promise.all([picture(color), picture(normal), picture(narrow), picture(detail, 'png')])
        const before = {map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap}, {detailMap} = skin
        // glTF has roughness and metalness in one picture. The skin has no metalness, whatever is in it
        Object.assign(m, {map: maps[0], normalMap: maps[1], roughnessMap: maps[2], metalnessMap: maps[2]})
        skin.detailMap = maps[3]
        try {
            return await save(this.object)
        } finally {
            Object.assign(m, before)
            skin.detailMap = detailMap
            for (const t of made) t.dispose()
            this.material.setDirty()
        }
    }

    get strands(): Mesh2[] { return Object.values(this._hair).filter(h => !!h) }

    /** @param disposeTarget `renderManager.disposeTarget` of the viewer */
    dispose(disposeTarget: (t: WebGLRenderTarget) => void) {
        this.object.removeFromParent()
        for (const part of STRANDS) this._setHair(part)
        for (const hair of this._oldHair) this._freeHair(hair)
        this._forget()
        Face._disposeIris(this._iris)
        this.skin.dispose(disposeTarget)
        this.head.geometry.dispose()
        this.shirt.geometry.dispose()
        this._dropJewelry()
        this._rest.dispose()
        for (const image of this._pictures.values()) image.then(i => i?.close()).catch(() => { /* it was not loaded */ })
        for (const e of [...this.eyes, ...this._tissues, ...this.mouth ? [this.mouth] : []]) {
            e.geometry.dispose()
            ;(e.material as any).dispose()
        }
        this.material.dispose()
        ;(this.shirt.material as any).dispose()
    }
}
