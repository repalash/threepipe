import {
    BufferAttribute,
    BufferGeometry2,
    DoubleSide,
    FullScreenQuad,
    type IWebGLRenderer,
    LinearFilter,
    LinearMipmapLinearFilter,
    Mesh,
    NoBlending,
    NoColorSpace,
    OrthographicCamera,
    Scene,
    ShaderMaterial,
    SRGBColorSpace,
    Texture,
    Vector3,
    Vector4,
    type WebGLRenderer,
    WebGLRenderTarget,
} from 'threepipe'
import {seededRandom} from '@threepipe/plugin-human'
import type {FaceModel} from './FaceModel'
import vert from './shaders/faceSkin.vert.glsl'
import frag from './shaders/faceSkin.frag.glsl'

/** The skin of a face. Amounts are 0 for none and 1 for a lot, if nothing else is said */
export interface FaceSkinSettings {
    /** -0.4 very light, 0.3 light brown, 0.9 brown, 2 very dark */
    melanin?: number
    /** Redness of cheeks, nose and ears */
    blood?: number
    /** Soft patches that are darker or redder than others */
    unevenness?: number
    freckles?: number
    /** Number of moles, up to 24 */
    moles?: number
    /** Brown spots of old skin */
    spots?: number
    /** Red spots */
    blemishes?: number
    /** Takes away the marks that the maps have, for a clear skin */
    clear?: number
    /** Redness of the lips */
    lips?: number
    /** Shadow of a shaved beard */
    shaved?: number
    /** Depth of the fine wrinkles, 1 is normal. The large folds are part of the shape and go with the age */
    wrinkles?: number
    /** Size of the pores, 1 is normal. They are different ones for each `seed` */
    poreSize?: number
    /** Oil on the nose, the forehead and the chin */
    oil?: number
    /** Another number, other places for all of these */
    seed?: number
}
/** A picture of the skin of someone, laid out like the maps: from an image model, a photo that was unrolled, or painted */
export interface FacePicture {
    image: ImageBitmap | HTMLImageElement | HTMLCanvasElement
    /** The face as one sees it, the forehead at the top (default), like the pictures of scripts/face-model/templates.py. false: like the maps of the model, upside down */
    upright?: boolean
    /** Share of it, 1 for only the picture */
    amount?: number
    /** Relief that is made from it: dark lines and points become deep. 0: keeps the pores of the maps */
    relief?: number
}
export const FACE_SKIN_DEFAULTS: Required<FaceSkinSettings> = {melanin: 0, blood: 0.2, unevenness: 0.5, freckles: 0, moles: 4, spots: 0, blemishes: 0, clear: 0.3, lips: 0.2, shaved: 0, wrinkles: 1, poreSize: 1, oil: 0.5, seed: 0}

const MOLES = 24
type MapName = 'color' | 'normal' | 'detail' | 'narrow'
const SIZES: Record<MapName, number> = {color: 4096, normal: 4096, detail: 2048, narrow: 2048}

/**
 * Draws the maps of the skin of one person on the GPU: maps of two ages are mixed, and what makes each person's skin their
 * own is drawn into them: tone, redness, freckles, moles, spots. Pores and marks change sides, so that two faces do not have
 * the same.
 */
export class FaceSkin {
    readonly targets: Record<MapName, WebGLRenderTarget>
    private _maps = new Map<string, Promise<Texture>>()
    private _quad = new FullScreenQuad()
    private _scene = new Scene()
    private _camera = new OrthographicCamera()
    private _chart: Mesh
    private _materials = new Map<string, ShaderMaterial>()
    private _uniforms = {
        tA: {value: null as Texture | null}, tB: {value: null as Texture | null}, age: {value: 0}, seed: {value: new Vector3()},
        tone: {value: new Vector4()}, marks: {value: new Vector4()}, more: {value: new Vector3()},
        moles: {value: Array.from({length: MOLES}, () => new Vector4())}, places: {value: [] as Vector3[]}, eyes: {value: [] as Vector3[]}, mouth: {value: new Vector3()}, oil: {value: 0}, folds: {value: 0}, relief: {value: new Vector3(1, 1, 0.65)}, tOwn: {value: null as Texture | null}, own: {value: new Vector4()},
    }

    /** @param read gives a map: `skin24/color.avif` */
    constructor(private _model: FaceModel, uv: BufferAttribute, masks: {lips: Uint8Array, beard: Uint8Array}, private _read: (name: string) => Promise<ArrayBuffer>, private _scale = 1) {
        const {places, eyes, ages} = _model.info, at = (name: string) => new Vector3().fromArray(places[name]).multiplyScalar(1000)
        this._uniforms.places.value = ['nose', 'chin', 'forehead', 'cheekL', 'cheekR', 'earL', 'earR'].map(at)
        this._uniforms.mouth.value = at('mouth')
        this._uniforms.eyes.value = eyes[ages[0]].map(e => new Vector3().fromArray(e).multiplyScalar(1000))
        const g = new BufferGeometry2(), all = new Uint8Array(4 * _model.count)
        for (let i = 0; i < _model.count; i++) all.set([masks.lips[i], masks.beard[i], 0, 0], 4 * i)
        // the head at rest: marks stay at their place on the skin when the face changes
        g.setAttribute('position', new BufferAttribute(_model.rest, 3))
        g.setAttribute('uv', uv)
        g.setAttribute('places', new BufferAttribute(all, 4, true))
        g.setAttribute('shift', new BufferAttribute(new Float32Array(2 * _model.count), 2))
        g.setAttribute('strength', new BufferAttribute(new Uint8Array(2 * _model.count), 2, true))
        g.setIndex(new BufferAttribute(_model.index, 1))
        this._chart = new Mesh(g)
        this._chart.frustumCulled = false
        this._scene.add(this._chart)
        this.targets = Object.fromEntries((Object.keys(SIZES) as MapName[]).map(name => {
            const size = SIZES[name] * _scale
            const t = new WebGLRenderTarget(size, size, {
                generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 8, depthBuffer: false,
                colorSpace: name === 'color' ? SRGBColorSpace : NoColorSpace,
            })
            t.texture.name = 'faceSkin_' + name
            return [name, t]
        })) as any
    }

    private async _map(age: number, name: MapName) {
        const small = this._scale <= 0.5, key = `skin${age}/${small && this._model.info.halfSkins ? 'half/' : ''}${name}.avif`
        let map = this._maps.get(key)
        if (!map) {
            this._maps.set(key, map = this._read(key).then(async data => {
                const size = SIZES[name] * this._scale, bitmap = await createImageBitmap(new Blob([data], {type: 'image/avif'}), {
                    premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...small ? {resizeWidth: size, resizeHeight: size, resizeQuality: 'high' as const} : {},
                })
                const t = new Texture(bitmap as any)
                // the GPU has it then: a decoded map is 64 MB
                t.onUpdate = () => bitmap.close()
                t.flipY = false
                t.colorSpace = name === 'color' ? SRGBColorSpace : NoColorSpace
                t.generateMipmaps = true
                t.minFilter = LinearMipmapLinearFilter
                t.anisotropy = 4
                t.needsUpdate = true
                return t
            }))
            // one that did not load is asked for again the next time
            map.catch(() => { if (this._maps.get(key) === map) this._maps.delete(key) })
        }
        return map
    }

    private _material(kind: string, chart: boolean) {
        const key = kind + chart
        let m = this._materials.get(key)
        if (!m) {
            this._materials.set(key, m = new ShaderMaterial({
                uniforms: this._uniforms, vertexShader: vert, fragmentShader: frag, defines: {...kind ? {[kind]: ''} : {}, ...chart ? {['FACE_CHART']: ''} : {}},
                blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false, side: DoubleSide,
            }))
        }
        return m
    }

    /** The maps go along with the folds of a person ({@link FoldMaker.skin}), or null for those of the model */
    setFolds(folds: {shift: Float32Array, strength: Uint8Array} | null) {
        const {shift, strength} = this._chart.geometry.attributes as Record<string, BufferAttribute>
        this._uniforms.folds.value = folds ? 1 : 0
        if (!folds) return
        ;(shift.array as Float32Array).set(folds.shift)
        ;(strength.array as Uint8Array).set(folds.strength)
        shift.needsUpdate = strength.needsUpdate = true
    }

    /** Skin that someone brought, or null. {@link Face.setPicture} shows it */
    setPicture(picture: FacePicture | null) {
        const u = this._uniforms, old = u.tOwn.value
        if (picture?.image !== old?.image) {
            old?.dispose()
            u.tOwn.value = null
        }
        if (!picture) {
            u.own.value.set(0, 0, 0, 0)
            return
        }
        if (!u.tOwn.value) {
            const t = u.tOwn.value = new Texture(picture.image as any)
            t.flipY = false
            t.colorSpace = SRGBColorSpace
            t.generateMipmaps = true
            t.minFilter = LinearMipmapLinearFilter
            t.magFilter = LinearFilter
            t.anisotropy = 4
            t.needsUpdate = true
        }
        u.own.value.set(picture.amount ?? 1, picture.relief ?? 1, picture.upright === false ? 0 : 1, 1 / Math.max(512, picture.image.width))
    }

    /** Loads the maps for an age */
    async load(age: number): Promise<Texture[]> {
        const [a, b, t] = this._model.agesAround(age), names = Object.keys(SIZES) as MapName[]
        return Promise.all([...new Set([t < 1 ? a : b, t > 0 ? b : a])].flatMap(v => names.map(async n => this._map(v, n))))
    }

    /** Lets go of the maps of all other ages. They load again when they are needed */
    private _keepOnly(ages: number[]) {
        for (const [key, map] of this._maps) {
            if (ages.some(a => key.startsWith(`skin${a}/`))) continue
            this._maps.delete(key)
            map.then(t => t.dispose()).catch(() => { /* it was not loaded */ })
        }
    }

    /** Places of moles, spread over the front and the sides of the head and the neck */
    private _setMoles(count: number, seed: number) {
        const random = seededRandom(seed * 31 + 5), {rest} = this._model, u = this._uniforms
        u.moles.value.forEach((m, i) => {
            let v = 0
            for (let k = 0; k < 60; k++) {
                v = 3 * Math.floor(random() * this._model.count)
                m.set(1000 * rest[v], 1000 * rest[v + 1], 1000 * rest[v + 2], 0)
                const z = m.z
                m.w = z > 0 && m.y > -150 && u.eyes.value.every(e => e.distanceTo(m as any) > 18) && u.mouth.value.distanceTo(m as any) > 17 ? 1 : 0
                if (m.w) break
            }
            const r = random()
            m.w *= i < count ? 0.5 + 1.5 * r * r * r + 0.3 * random() : 0
        })
    }

    /** Draws the maps. `age` and the settings are those of the recipe of the face */
    async draw(renderer: IWebGLRenderer | WebGLRenderer, age: number, settings: FaceSkinSettings = {}, only?: MapName[]) {
        await this.load(age)
        const s = {...FACE_SKIN_DEFAULTS, ...settings}, u = this._uniforms, [a, b, t] = this._model.agesAround(age), random = seededRandom(s.seed * 101 + 3)
        u.seed.value.set(random() * 9, random() * 9, random() * 9)
        u.tone.value.set(s.melanin, s.blood, s.unevenness, s.unevenness)
        u.marks.value.set(s.freckles, s.spots, s.blemishes, s.clear)
        u.more.value.set(s.lips, s.shaved, 1)
        u.oil.value = s.oil
        u.relief.value.set(s.wrinkles, s.poreSize, 0.65)
        this._setMoles(s.moles, s.seed)
        const jobs = await Promise.all((only ?? Object.keys(SIZES) as MapName[]).map(async name => ({name, a: await this._map(t < 1 ? a : b, name), b: await this._map(t > 0 ? b : a, name)})))
        const last = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel()
        const autoClear = renderer.autoClear, xr = renderer.xr.enabled
        renderer.autoClear = false
        renderer.xr.enabled = false
        for (const job of jobs) {
            const kind = {color: 'FACE_COLOR', normal: 'FACE_NORMAL', detail: 'FACE_DETAIL', narrow: 'FACE_NARROW'}[job.name]
            u.tA.value = job.a
            u.tB.value = job.b
            u.age.value = t > 0 && t < 1 ? t : 0
            renderer.setRenderTarget(this.targets[job.name])
            this._quad.material = this._material(kind, false)
            // the whole map first, so that the colour goes on past the edges of the charts
            this._quad.render(renderer as WebGLRenderer)
            this._chart.material = this._material(kind, true)
            renderer.render(this._scene, this._camera)
        }
        // for what keeps something made from them, like the light in the skin
        for (const job of jobs) this.targets[job.name].texture.version++
        if (this._scale < 1) this._keepOnly([t < 1 ? a : b, t > 0 ? b : a])
        renderer.setRenderTarget(last, face, mip)
        renderer.autoClear = autoClear
        renderer.xr.enabled = xr
    }

    dispose(disposeTarget: (t: WebGLRenderTarget) => void) {
        for (const m of this._maps.values()) m.then(t => t.dispose()).catch(() => { /* it was not loaded */ })
        for (const m of this._materials.values()) m.dispose()
        this._uniforms.tOwn.value?.dispose()
        this._chart.geometry.dispose()
        this._quad.dispose()
        Object.values(this.targets).forEach(disposeTarget)
    }
}
