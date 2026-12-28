import {
    Bone,
    BufferAttribute,
    BufferGeometry2,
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
import {createIrisMaps, IRIS_COLORS, type IrisOptions} from '../eye/irisMaps'
import {EyePlugin} from '../eye/EyePlugin'
import {growHair} from '../hair/growHair'
import {HairPlugin} from '../hair/HairPlugin'
import {SkinPlugin} from '../skin/SkinPlugin'
import {type FaceIdentity, FaceModel, smoothNormals} from './FaceModel'
import {FaceSkin, type FaceSkinSettings} from './FaceSkin'

/** Eumelanin (0.2 blond, 1.3 brown, 6 black) and pheomelanin (red) */
export type HairPigment = [number, number]
export const HAIR_COLORS = {black: [6, 0], darkBrown: [3, 0.15], brown: [1.6, 0.1], lightBrown: [0.75, 0.16], auburn: [0.6, 1.4], ginger: [0.2, 1.1], blond: [0.26, 0.12], platinum: [0.08, 0.03]} satisfies Record<string, HairPigment>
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
    }
    eyes?: {
        color?: keyof typeof IRIS_COLORS | IrisOptions
        /** Radius, mm */
        pupil?: number
        /** How far the lids are open, 1 is normal */
        open?: number
    }
    hair?: {
        /** 0: bald, 1: normal */
        amount?: number
        /** mm. Above 30 it lies on the head, above 80 it falls on the shoulders */
        length?: number
        /** mm, at the sides and the back of the neck, when it is cut shorter there */
        sides?: number
        /** 0: straight, 1: coils */
        curls?: number
        color?: HairColor
        /** Share of white hair */
        grey?: number
        comb?: 'none' | 'back' | 'forward' | 'left' | 'right' | 'parted'
        /** How much the hair stands off the head */
        volume?: number
        /** Strength of the highlights, also of brows and beard. 1 is normal */
        shine?: number
    }
    /** `amount`: 1 is normal, up to 4 for thick ones */
    brows?: {amount?: number, color?: HairColor}
    beard?: {amount?: number, length?: number, style?: 'full' | 'goatee' | 'curtain', color?: HairColor}
}

interface Data {
    uv: BufferAttribute
    neck: Uint8Array
    thickness: Uint16Array
    masks: Record<'lips' | 'scalp' | 'beard' | 'goatee', Uint8Array>
    strands: {points: Float32Array, counts: Uint8Array, radius: Float32Array, taper: Float32Array, triangles: Uint32Array, kind: Uint8Array}
    shirt: Float32Array
    scleras: Texture[]
    morphs: Float32Array[]
}
const data = new WeakMap<FaceModel, Promise<Data>>()
/** Expressions of the model, and the two shapes of closing eyes */
const MORPHS = ['smile', 'pucker', 'frown', 'blinkHalf', 'blink'] as const
export interface FaceExpression {smile?: number, pucker?: number, frown?: number, blink?: number}

async function readData(model: FaceModel): Promise<Data> {
    const {read, info} = model, bytes = async(n: string) => new Uint8Array(await read(n + '.bin'))
    const image = async(name: string) => {
        const t = new Texture(await createImageBitmap(new Blob([await read(name)], {type: 'image/avif'}), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'}) as any)
        t.flipY = false
        t.needsUpdate = true
        return t
    }
    const [uv, neck, thickness, lips, scalp, beard, goatee, points, counts, radius, taper, triangles, kind, shirt, L, R, ...morphs] = await Promise.all([
        read('uv.bin'), bytes('neck'), read('thickness.bin'), bytes('lips'), bytes('scalp'), bytes('beard'), bytes('goatee'),
        read('hair_points.bin'), bytes('hair_count'), read('hair_radius.bin'), bytes('hair_taper'), read('hair_triangle.bin'), bytes('hair_kind'), read('shirt.bin'),
        image('sclera_L.avif'), image('sclera_R.avif'), ...MORPHS.slice(0, 3).map(async m => model.movement('morph_' + m)),
    ] as const)
    return {
        uv: new BufferAttribute(new Uint16Array(uv), 2, true), neck, thickness: new Uint16Array(thickness), masks: {lips, scalp, beard, goatee},
        strands: {
            points: FaceModel.Unpack(points, info.hair_points), counts, radius: Float32Array.from(new Uint16Array(radius), v => v * 1e-8),
            taper: Float32Array.from(taper, v => v / 255), triangles: new Uint32Array(triangles), kind,
        },
        shirt: FaceModel.Unpack(shirt, info.shirt), scleras: [L, R], morphs: morphs as Float32Array[],
    }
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
type Part = 'shape' | 'skin' | 'iris' | 'eyes' | 'hair' | 'brows' | 'beard'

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
    readonly expression: Required<FaceExpression> = {smile: 0, pucker: 0, frown: 0, blink: 0}
    /**
     * The surface of a scan of this person: how much further each vertex goes than the numbers say, x, y and z for each.
     * It is not part of the recipe. Set it before {@link set}
     */
    surface: Float32Array | null = null
    private _tissues: Mesh2[]
    private _recipe: FaceRecipe = {}
    private _done: Partial<Record<Part, string>> = {}
    private _surface: Float32Array | null = null
    private _hair: Partial<Record<'hair' | 'brows' | 'beard', Mesh2>> = {}
    private _iris?: ReturnType<typeof createIrisMaps>
    private static _disposeIris(maps?: ReturnType<typeof createIrisMaps>) {
        maps?.irisMap.dispose()
        maps?.irisHeightMap.dispose()
    }
    /** The head at rest with its masks, where hair grows */
    private _rest = new BufferGeometry2()
    private _queue: Promise<unknown> = Promise.resolve()

    private constructor(readonly model: FaceModel, private _data: Data, private _renderer: IWebGLRenderer | WebGLRenderer, scale: number) {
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
        g.morphAttributes.position = MORPHS.map((_, i) => new BufferAttribute(d.morphs[i] ?? new Float32Array(3 * count), 3))
        g.morphAttributes.normal = MORPHS.map(() => new BufferAttribute(new Float32Array(3 * count), 3))

        this._rest.setAttribute('position', new BufferAttribute(rest, 3))
        this._rest.setAttribute('normal', new BufferAttribute(normal, 3))
        this._rest.setAttribute('uv', d.uv)
        for (const [name, mask] of Object.entries(d.masks)) this._rest.setAttribute(name, new BufferAttribute(mask, 1, true))
        this._rest.setIndex(g.index!)

        this.skin = new FaceSkin(model, d.uv, d.masks, model.read, scale)
        const {color, normal: relief, detail, narrow} = this.skin.targets
        this.material = new PhysicalMaterial({name: 'skin', map: color.texture as any, normalMap: relief.texture as any, roughnessMap: narrow.texture as any, roughness: 1, side: DoubleSide})
        SkinPlugin.EnableSkin(this.material, {scatterDistance: [0.36, 0.125, 0.095], wideSmooth: 0, detailMap: detail.texture as any})
        this.head = new SkinnedMesh(g, this.material)
        this.head.name = 'head'
        const chest = new Bone()
        this.neck.position.set(0, -0.12, -0.03)
        chest.add(this.neck)
        this.head.add(chest)
        this.head.bind(new Skeleton([chest, this.neck]))
        this.head.morphTargetInfluences = MORPHS.map(() => 0)
        this.head.morphTargetDictionary = Object.fromEntries(MORPHS.map((n, i) => [n, i]))
        this.head.castShadow = this.head.receiveShadow = true

        this.eyes = d.scleras.map(scleraMap => {
            const eye = EyePlugin.CreateEye(info.eyeRadius, {scleraMap: scleraMap as any, scleraColor: '#a08c80'})
            eye.castShadow = false // it lies behind the lids: then a glance does not draw all shadows again
            return eye
        })
        this._tissues = [-1, 1].map(nose => EyePlugin.CreateTissue(info.eyeRadius, nose as 1 | -1))
        this.neck.add(...this.eyes as any[], ...this._tissues as any[])

        const cloth = new BufferGeometry2(), around = 160, faces: number[] = []
        for (let i = 0; i < d.shirt.length / 3 / around - 1; i++) {
            for (let j = 0; j < around; j++) {
                const a = i * around + j, b = i * around + (j + 1) % around
                faces.push(a, a + around, b, b, a + around, b + around)
            }
        }
        cloth.setAttribute('position', new BufferAttribute(d.shirt, 3))
        cloth.setIndex(faces)
        cloth.computeVertexNormals()
        this.shirt = new Mesh2(cloth, new PhysicalMaterial({name: 'shirt', color: '#101014', roughness: 0.9, sheen: 1, sheenRoughness: 0.6, sheenColor: '#1a1a20' as any, side: DoubleSide}) as any) as any
        this.shirt.name = 'shirt'
        this.shirt.castShadow = this.shirt.receiveShadow = true
        this.object.name = 'face'
        this.object.add(this.head as any, this.shirt as any)
    }

    /** @param options `scale`: size of the maps of the skin, 0.5 for a quarter of the memory */
    static async Create(model: FaceModel, renderer: IWebGLRenderer | WebGLRenderer, recipe: FaceRecipe = {}, {scale = 1} = {}): Promise<Face> {
        let d = data.get(model)
        if (!d) data.set(model, d = readData(model))
        const face = new Face(model, await d, renderer, scale)
        await face.set(recipe)
        return face
    }

    /** The recipe as it is now */
    get recipe(): FaceRecipe { return structuredClone(this._recipe) }

    /** The numbers of this person, to blend it with others */
    get modes() { return this.model.identity(this._recipe) }

    /**
     * Changes the person. Only what differs from before is done again.
     * @param quick for a slider that is still moving: the shape without what takes longer
     */
    async set(recipe: FaceRecipe, quick = false): Promise<void> {
        this._recipe = structuredClone(recipe)
        // one after the other; of those that wait only the last one matters
        const next = this._queue.then(async() => {
            if (JSON.stringify(this._recipe) === JSON.stringify(recipe)) await this._apply(recipe, quick)
        })
        this._queue = next.catch(() => { /* the caller gets it */ })
        return next
    }

    private async _apply(r: FaceRecipe, quick: boolean) {
        const age = r.age ?? 30, {shine, pores, scatter, age: skinAge = age, ...skin} = r.skin ?? {}
        if (this.surface !== this._surface) {
            this._surface = this.surface
            delete this._done.shape
        }
        const changed = (part: Part, ...by: unknown[]) => {
            const key = JSON.stringify(by)
            if (this._done[part] === key) return false
            this._done[part] = key
            return true
        }
        if (!quick) this.skin.load(skinAge).catch(() => { /* draw() below reports it */ })
        if (changed('shape', r.neck, r.seed, r.feminine, r.ancestry, r.variety, r.shape, r.modes && Array.from(r.modes), age, quick)) await this._shape(r, age, quick)
        this.material.specularIntensity = shine ?? 1
        Object.assign(this.material.userData._skin!, {scatter: scatter ?? 1, poreHighlight: pores ?? 1.3})
        this.material.setDirty()
        if (!quick && changed('skin', skin, skinAge)) {
            await this.skin.draw(this._renderer, skinAge, skin)
            this.material.setDirty()
        }
        const color = r.eyes?.color ?? 'brown', old = this._iris
        if (changed('iris', color)) this._iris = createIrisMaps(typeof color === 'string' ? IRIS_COLORS[color] : color)
        if (changed('eyes', r.eyes)) {
            for (const e of this.eyes) {
                Object.assign((e.material as any).userData._eye, this._iris, {pupil: r.eyes?.pupil ?? 1.7, irisColor: '#cdc6c0'})
                ;(e.material as any).setDirty()
            }
        }
        if (old !== this._iris) Face._disposeIris(old)
        this.setExpression({})
        if (quick) return
        if (changed('hair', r.hair, r.seed)) this._growHair(r)
        if (changed('brows', r.brows, r.hair?.color, r.hair?.grey, r.hair?.shine)) this._setBrows(r)
        if (changed('beard', r.beard, r.hair?.color, r.hair?.grey, r.hair?.shine, r.seed)) this._growBeard(r)
    }

    private async _shape(r: FaceRecipe, age: number, quick: boolean) {
        const {model} = this, g = this.head.geometry, shape = await model.shape(model.identity(r), age, {neck: r.neck ?? 1 - 0.75 * (r.feminine ?? 0.5), rounds: quick ? 2 : 8, surface: this.surface}), {position, normal, eyes} = shape
        for (const [name, values] of [['position', position], ['normal', normal]] as const) {
            const a = g.attributes[name] as BufferAttribute
            a.array.set(values)
            a.needsUpdate = true
        }
        eyes.forEach((e, i) => {
            this.eyes[i].position.fromArray(e).sub(this.neck.position)
            this._tissues[i].position.copy(this.eyes[i].position)
        })
        if (!quick) {
            const half = MORPHS.indexOf('blinkHalf')
            const lids = await Promise.all([model.lids('blinkHalf', age, shape), model.lids('blink', age, shape)])
            lids.forEach((d, i) => (g.morphAttributes.position[half + i].array as Float32Array).set(d))
            const moved = new Float32Array(position.length)
            MORPHS.forEach((_, m) => {
                const d = g.morphAttributes.position[m].array, n = g.morphAttributes.normal[m].array as Float32Array
                for (let i = 0; i < moved.length; i++) moved[i] = position[i] + d[i]
                smoothNormals(moved, model.index, model.unique, n as Float32Array<ArrayBuffer>)
                for (let i = 0; i < n.length; i++) n[i] -= normal[i]
            })
            // three.js reads morph targets again only after this
            g.dispose()
        }
        // while a slider moves the bounds of before are good enough
        if (quick && g.boundingSphere) return
        g.computeBoundingBox()
        g.computeBoundingSphere()
        g.userData.boundsVersion = (g.userData.boundsVersion ?? 0) + 1
    }

    private _setHair(part: 'hair' | 'brows' | 'beard', hair?: Mesh2) {
        const old = this._hair[part]
        if (old) {
            old.removeFromParent()
            old.geometry.dispose()
            ;(old.material as any).dispose()
        }
        this._hair[part] = hair
        if (!hair) return
        hair.name = part
        HairPlugin.Follow(hair, this.head as any, this._rest.attributes.position)
    }

    private _growHair({hair: h = {}, seed = 0}: FaceRecipe) {
        const {amount = 1, length = 12, sides = length, curls = 0.1, color, grey = 0, comb = 'none', volume = 0.5, shine = 1} = h
        if (amount <= 0) return this._setHair('hair')
        const long = length > 80, lies = length > 30, mm = 1e-3, way = new Vector3(), lay = MathUtils.clamp(length / 14, 0, 2.6)
        // the way it is combed: from a parting to the sides, or all to one side
        const part = comb === 'left' ? 0.032 : comb === 'right' ? -0.032 : 0, down = new Vector3(0, -1, 0)
        const strands = growHair(this._rest as any, {
            count: Math.round((long ? 480000 : MathUtils.lerp(460000, 340000, Math.min(1, length / 40))) * amount), mask: 'scalp', seed: seed + 1,
            // shorter from the height of the brows down
            length: sides < length ? (p: Vector3) => mm * MathUtils.lerp(sides, length, MathUtils.smoothstep(p.y, 0.03, 0.085)) : length * mm,
            lengthVariation: long ? 0.16 : 0.3, radius: long ? 3.8e-5 : 4.2e-5, points: long ? 26 : lies ? 16 : length > 25 ? 12 : 7,
            gravity: long ? 4.5 : lies ? 0.5 : 0.15 * lay * (1 - curls), lieOn: long ? BODY : undefined, hug: lies && !long ? (3 + 16 * volume) * mm : 0, steer: long && comb !== 'forward' ? besideFace : undefined, volume: (2 + (long ? 16 : 11) * volume) * mm,
            clump: MathUtils.clamp(length / 40, 0, 1) * (long ? 0.55 : 0.5) * (1 - 0.3 * curls), clumps: long ? 2600 : 3800,
            curl: curls * (long ? 0.1 : 0.6), curls: (long ? 3 : 1) + length / (long ? 40 : 9), pigment: pigmentOf(color), grey,
            comb: comb === 'none' && !lies ? undefined : (p, n) => {
                if (lies && comb !== 'forward') {
                    if (comb === 'back') way.set(0.5 * Math.sign(p.x), 0.05, -1)
                    else way.set(p.x > part ? 1 : -1, long ? -0.2 : 0.1, -0.5)
                } else if (comb === 'forward') way.set(0, -0.1, 1)
                else if (comb === 'back') way.set(0.15 * Math.sign(p.x), 0.05, -1)
                else way.set(comb === 'left' ? -1 : 1, 0, -0.25)
                way.normalize()
                // where the skin faces that way, down: else the hair would stand around one point there
                return way.lerp(down, MathUtils.smoothstep(Math.abs(way.dot(n)), 0.35, 0.8)).multiplyScalar(long ? 1.5 : lay)
            },
        })
        this._setHair('hair', HairPlugin.CreateHair(strands, {scatter: 0.8, specular: 1.1 * shine, minWidth: 0.15, depth: long ? 0.7 : 0.9}))
    }

    private _growBeard({beard: b = {}, hair, seed = 0}: FaceRecipe) {
        const {amount = 0, length = 3, style = 'full', color = hair?.color} = b
        if (amount <= 0) return this._setHair('beard')
        // a curtain leaves out the lips, what is under them and the cheeks: it goes from the ears along the jaw
        const [mx, my] = this.model.info.places.mouth, curtain = (p: Vector3) => {
            const side = Math.abs(p.x - mx), edge = my - 0.018 + 1.6 * Math.max(0, side - 0.034)
            return MathUtils.smoothstep(edge - p.y, -0.005, 0.007) * MathUtils.smoothstep(p.y, -0.13, -0.108)
        }
        this._setHair('beard', HairPlugin.CreateHair(growHair(this._rest as any, {
            count: Math.round(420000 * amount), mask: style === 'goatee' ? 'goatee' : 'beard', where: style === 'curtain' ? curtain : undefined, seed: seed + 2, length: length * 1e-3, lengthVariation: 0.5, radius: 4.8e-5,
            points: length > 8 ? 9 : 6, gravity: 0.9, curl: 0.35, curls: 1 + length / 9, pigment: pigmentOf(color), grey: hair?.grey ?? 0, comb: () => new Vector3(0, -0.9, 0.15),
        }), {scatter: 0.7, specular: 0.8 * (hair?.shine ?? 1), minWidth: 0.12, depth: 0.8}))
    }

    /** Brows and lashes: strands of the head that the model was made from */
    private _setBrows({brows: b = {}, hair}: FaceRecipe) {
        const {amount = 1, color = hair?.color} = b, s = this._data.strands, [eu, pheo] = pigmentOf(color), grey = 0.7 * (hair?.grey ?? 0)
        const keep: number[] = [], points: number[] = [], taper: number[] = []
        let first = 0
        s.counts.forEach((n, i) => {
            const brow = s.kind[i] === 2, chance = (k: number) => Math.abs(Math.sin(i * 78.233 + k * 37.719) * 43758.5453) % 1
            // thick brows have the same strands again, a little beside
            for (let copy = 0; copy < (brow ? amount : 1); copy++) {
                if (brow && chance(copy) >= amount - copy) continue
                keep.push(i)
                const x = copy ? 0.0032 * (chance(copy + 10) - 0.5) : 0, y = copy ? 0.0026 * (chance(copy + 20) - 0.5) : 0
                for (let j = first; j < first + n; j++) {
                    points.push(s.points[3 * j] + x, s.points[3 * j + 1] + y, s.points[3 * j + 2])
                    taper.push(s.taper[j])
                }
            }
            first += n
        })
        const pigment = keep.flatMap(i => {
            const k = Math.exp(0.8 * (Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1 - 0.5)), brow = s.kind[i] === 2
            if (brow && Math.abs(Math.sin(i * 39.425) * 43758.5453) % 1 < grey) return [0.05, 0]
            // with fair hair brows are light brown, lashes darker still. Paler ones look green in cool light: the pigment is yellow
            return [Math.max(eu * 1.2, brow ? 0.8 : 2.5) * k, Math.max(pheo, brow && eu < 0.7 ? 0.25 : 0) * k]
        })
        this._setHair('brows', HairPlugin.CreateHair({
            points: new Float32Array(points), counts: keep.map(i => s.counts[i]), triangles: keep.map(i => s.triangles[i]), taper, pigment,
            radius: keep.map(i => s.radius[i] * (s.kind[i] === 2 ? 0.75 + 0.3 * Math.min(1.5, amount) : 1)),
        }, {scatter: 0.6, specular: 0.6 * (hair?.shine ?? 1), minWidth: 0.1}))
    }

    /** Smile, pucker, frown and blink, 0 to 1. What is left out stays */
    setExpression(e: FaceExpression) {
        const {smile, pucker, frown, blink: shut} = Object.assign(this.expression, e)
        // eyes that are more open than normal are a bit of the opposite of closing
        const blink = MathUtils.lerp(0.3 * (1 - (this._recipe.eyes?.open ?? 1)), 1, shut)
        // lids turn around the eye: by way of the half closed shape
        MORPHS.forEach((name, i) => {
            this.head.morphTargetInfluences![i] = {smile, pucker, frown, blinkHalf: blink < 0 ? 2 * blink : 1 - Math.abs(2 * blink - 1), blink: Math.max(0, 2 * blink - 1)}[name]
        })
    }

    /** Turns the head, in degrees: to its left, down and to its shoulder */
    turn(yaw: number, pitch = 0, roll = 0) {
        this.neck.rotation.set(pitch * MathUtils.DEG2RAD, yaw * MathUtils.DEG2RAD, roll * MathUtils.DEG2RAD, 'YXZ')
        this.neck.updateMatrixWorld(true)
    }

    /** Both eyes look at a place in the world, as far as eyes turn */
    lookAt(target: Vector3) {
        const v = new Vector3()
        this.neck.updateWorldMatrix(true, false)
        this.eyes.forEach((eye, i) => {
            this.neck.worldToLocal(v.copy(target)).sub(eye.position)
            const yaw = MathUtils.clamp(Math.atan2(v.x, v.z), -0.5, 0.5), pitch = MathUtils.clamp(Math.atan2(v.y, Math.hypot(v.x, v.z)), -0.3, 0.3)
            // people see a little beside the axis of their eyes
            eye.rotation.set(0.026 - pitch, yaw + (i ? -1 : 1) * 0.07, 0, 'YXZ')
            eye.setDirty?.()
        })
    }

    /**
     * For saving: gives {@link object} to `save` with the maps of the skin as pictures and without the strands, which glTF
     * files can't have yet. Like `face.baked(o => viewer.export(o, {exportExt: 'glb'}))`
     */
    async baked<T>(save: (object: Object3D2) => Promise<T>): Promise<T> {
        const {color, normal, detail, narrow} = this.skin.targets, m = this.material as any, skin = m.userData._skin, made: Texture[] = []
        const picture = (target: WebGLRenderTarget) => {
            const {width, height} = target, pixels = new Uint8ClampedArray(4 * width * height), canvas = document.createElement('canvas')
            ;(this._renderer as WebGLRenderer).readRenderTargetPixels(target, 0, 0, width, height, pixels)
            canvas.width = width
            canvas.height = height
            canvas.getContext('2d')!.putImageData(new ImageData(pixels, width, height), 0, 0)
            const t = new Texture(canvas)
            t.name = target.texture.name
            t.colorSpace = target.texture.colorSpace
            t.flipY = false
            t.needsUpdate = true
            made.push(t)
            return t
        }
        const strands = this.strands, before = {map: m.map, normalMap: m.normalMap, roughnessMap: m.roughnessMap}, {detailMap} = skin
        Object.assign(m, {map: picture(color), normalMap: picture(normal), roughnessMap: picture(narrow)})
        skin.detailMap = picture(detail)
        for (const h of strands) h.removeFromParent()
        try {
            return await save(this.object)
        } finally {
            Object.assign(m, before)
            skin.detailMap = detailMap
            for (const h of strands) this.head.add(h as any)
            for (const t of made) t.dispose()
            this.material.setDirty()
        }
    }

    get strands(): Mesh2[] { return Object.values(this._hair).filter(h => !!h) }

    /** @param disposeTarget `renderManager.disposeTarget` of the viewer */
    dispose(disposeTarget: (t: WebGLRenderTarget) => void) {
        this.object.removeFromParent()
        for (const part of ['hair', 'brows', 'beard'] as const) this._setHair(part)
        Face._disposeIris(this._iris)
        this.skin.dispose(disposeTarget)
        this.head.geometry.dispose()
        this.shirt.geometry.dispose()
        this._rest.dispose()
        for (const e of [...this.eyes, ...this._tissues]) {
            e.geometry.dispose()
            ;(e.material as any).dispose()
        }
        this.material.dispose()
        ;(this.shirt.material as any).dispose()
    }
}
