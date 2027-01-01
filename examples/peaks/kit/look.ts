import {
    ACESFilmicToneMapping,
    Color,
    ColorRepresentation,
    DirectionalLight2,
    FogExp2,
    SRGBColorSpace,
    ThreeViewer,
    TonemapPlugin,
    Vector2,
    Vector3,
    VignettePlugin,
} from 'threepipe'
import {BloomPlugin, SSGIPlugin, SSReflectionPlugin} from '@threepipe/webgi-plugins'
import {ColorGradePlugin} from './grade.js'
import {polyHavenHdri} from './assets.js'

/** A stage's light and lens: sky, sun, mist, exposure, grade and the settings of the screen-space passes. */
export interface Look {
    /** Poly Haven HDRI: the sky's light and the backdrop. */
    sky: string
    skyLight?: Partial<SkyLight>
    /** Intensity of the sky's light, and brightness of the backdrop. */
    fill: number
    backgroundIntensity: number
    /** Direction in degrees (azimuth from +x toward +z), intensity in three.js units, colour temperature. */
    sun: {azimuth: number, elevation: number, intensity: number, kelvin: number}
    fog: {color: ColorRepresentation, density: number}
    exposure: number
    grade: Parameters<ColorGradePlugin['set']>[0]
    vignette: number
    plugins: {ssgi?: Record<string, any>, ssr?: Record<string, any>, bloom?: Record<string, any>}
}

/**
 * Black-body color of a light source in sRGB (Tanner Helland's curve fit of the Planckian locus, 1000-40000 K).
 */
export function kelvinToColor(kelvin: number, target = new Color()) {
    const t = kelvin / 100
    const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592)
    const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492)
    const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307
    const c = (x: number) => Math.min(255, Math.max(0, x)) / 255
    return target.setRGB(c(r), c(g), c(b), SRGBColorSpace)
}


/** How far before the middle of the shadow box the light stands, metres: tall trunks shade from over 100 m away. */
const DISTANCE = 190

/** The sun, with a shadow box that the game moves along with the camera. */
export class Sun {
    readonly light = new DirectionalLight2()
    /** Toward the sun. */
    readonly dir = new Vector3()

    constructor(readonly viewer: ThreeViewer) {
        this.light.name = 'Sun'
        this.light.castShadow = true
        this.light.shadowBias = -0.0002
        viewer.scene.addObject(this.light)
        viewer.scene.addObject(this.light.target)
    }

    /** `radius`: half the width of the shadow box, metres. */
    set(s: Look['sun'], shadowMapSize: number, radius = 30) {
        const az = s.azimuth * Math.PI / 180, el = s.elevation * Math.PI / 180, l = this.light
        this.dir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az))
        kelvinToColor(s.kelvin, l.color)
        l.intensity = s.intensity
        // a new vector, not setScalar: the light makes its map again only when the property is set. Resized in place, the
        // old map keeps its size and holds a corner of the shadows
        l.shadowMapSize = new Vector2(shadowMapSize, shadowMapSize)
        l.shadowFrustum = radius * 2.2
        l.shadowNear = 0.01 * radius
        l.shadowFar = DISTANCE + radius * 2.2
        // about two texels: enough against acne, small enough to keep contact shadows attached
        l.shadowNormalBias = 2 * l.shadowFrustum / shadowMapSize
    }

    private _right = new Vector3()
    private _up = new Vector3()

    /** Centres the shadow box, in whole texels of its map as the light sees them: the edges of resting shadows do not crawl. */
    follow(x: number, y: number, z: number) {
        const l = this.light, p = l.target.position.set(x, y, z), texel = l.shadowFrustum / l.shadowMapSize.x
        this._right.set(0, 1, 0).cross(this.dir).normalize()
        this._up.crossVectors(this.dir, this._right)
        for (const axis of [this._right, this._up]) {
            const a = p.dot(axis)
            p.addScaledVector(axis, Math.round(a / texel) * texel - a)
        }
        l.position.copy(p).addScaledVector(this.dir, DISTANCE)
        l.target.updateMatrixWorld()
        l.updateMatrixWorld()
    }
}

export async function applyLook(viewer: ThreeViewer, sun: Sun, look: Look, shadowMapSize: number) {
    const scene = viewer.scene
    scene.background = await setSky(viewer, look.sky, look.skyLight)
    scene.backgroundIntensity = look.backgroundIntensity
    scene.environmentIntensity = look.fill
    sun.set(look.sun, shadowMapSize)
    // threepipe materials have fog off by default: each mesh the game adds turns it on (fogify in render/ground.ts)
    ;(scene as any).fog = new FogExp2(new Color(look.fog.color).getHex(), look.fog.density)
    for (const [P, o] of [[SSGIPlugin, look.plugins.ssgi], [SSReflectionPlugin, look.plugins.ssr], [BloomPlugin, look.plugins.bloom]] as const) {
        const p = viewer.getPlugin(P as any) as any
        if (!p || !o) continue
        p.enabled = true
        Object.assign(p.pass, o)
        p.pass.setDirty()
    }
    const tonemap = viewer.getPlugin(TonemapPlugin)
    if (tonemap) Object.assign(tonemap, {toneMapping: ACESFilmicToneMapping, exposure: look.exposure})
    viewer.getPlugin(ColorGradePlugin)?.set(look.grade)
    const vignette = viewer.getPlugin(VignettePlugin)
    if (vignette) { vignette.enabled = look.vignette > 0; vignette.power = look.vignette }
    viewer.setDirty()
}

const half = (h: number) => {
    const e = (h >> 10) & 31, m = h & 1023, s = h >> 15 ? -1 : 1
    return s * (e === 0 ? m * 5.960464477539063e-8 : e === 31 ? 65504 : Math.pow(2, e - 15) * (1 + m / 1024))
}

/** Options of {@link litSky}. */
export interface SkyLight {
    /** Albedo of the ground painted below the horizon, lit by the sky's mean radiance (0 keeps the HDRI's own). */
    ground: number
    /** Ground color multiplier (warm earth by default). */
    tint: [number, number, number]
    /** Saturation of the sky light, 1 = as photographed. */
    saturation: number
}
const SKY_LIGHT: SkyLight = {ground: 0.25, tint: [1, 0.92, 0.8], saturation: 0.55}
/** Brightest pixel of the lighting copy, in mean sky luminances (clamps the painted sun; see {@link litSky}). */
const sunCap = 8
let skyLight: SkyLight = SKY_LIGHT

const toHalf = (() => {
    const f = new Float32Array(1), u = new Uint32Array(f.buffer)
    return (v: number) => {
        f[0] = v
        const x = u[0], s = (x >> 16) & 0x8000, e = ((x >> 23) & 0xff) - 127 + 15
        return e <= 0 ? s : e >= 31 ? s | 0x7c00 : s | (e << 10) | ((x & 0x7fffff) >> 13)
    }
})()

/**
 * The lighting copy of an equirectangular HDRI. Poly Haven "puresky" images continue the sky below the horizon, so a
 * downward face (an arcade vault, the underside of a balcony) is lit blue from below, where a real one sees the warm
 * ground; and a clear sky's deep blue tints every shadow, which a photographer's white balance would not keep. This
 * paints a ground of the given albedo below the horizon and trims the saturation. Cached per source and options.
 */
export function litSky(raw: any, o: SkyLight = skyLight) {
    const img = raw?.image, data = img?.data, w = img?.width, h = img?.height
    if (!data || !w || !h) return null
    const key = JSON.stringify(o)
    raw.userData.__lit ??= {}
    if (raw.userData.__lit[key]) return raw.userData.__lit[key]
    const st = data.length / (w * h)
    const isHalf = data instanceof Uint16Array
    const rd = isHalf ? half : (x: number) => x, wr = isHalf ? toHalf : (x: number) => x
    const out = data.slice()
    // sky radiance: mean over the upper half, cosine weighted, the sun disk clamped (the sun is the scene's light)
    const sum = [0, 0, 0]
    let wsum = 0
    for (let y = 0; y < h; y++) {
        const el = (0.5 - (y + 0.5) / h) * Math.PI, wy = Math.max(0, Math.sin(el)) * Math.cos(el)
        for (let x = 0; x < w; x++) {
            const k = (y * w + x) * st
            const r = rd(data[k]), g = rd(data[k + 1]), b = rd(data[k + 2])
            const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
            const c = [l + (r - l) * o.saturation, l + (g - l) * o.saturation, l + (b - l) * o.saturation]
            for (let i = 0; i < 3; i++) out[k + i] = wr(c[i])
            if (wy > 0) {
                for (let i = 0; i < 3; i++) sum[i] += Math.min(c[i], 20) * wy
                wsum += wy
            }
        }
    }
    // The sun disk (and any other pixel far above the sky) is clamped in the lighting copy as well: the scene's
    // directional light is the sun, with shadows; the painted one lit every surface a second time, unshadowed, as a
    // bright environment term that no occlusion of the sky removes. The backdrop keeps the original.
    const cap = sunCap * Math.max(1e-3, (0.2126 * sum[0] + 0.7152 * sum[1] + 0.0722 * sum[2]) / Math.max(wsum, 1e-6))
    for (let k = 0; k < w * h * st; k += st) {
        const r = rd(out[k]), g = rd(out[k + 1]), b = rd(out[k + 2])
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
        if (l <= cap) continue
        const f = cap / l
        out[k] = wr(r * f); out[k + 1] = wr(g * f); out[k + 2] = wr(b * f)
    }
    if (o.ground > 0) {
        const ground = sum.map((v, c) => v / wsum * o.ground * o.tint[c])
        const blend = Math.max(2, Math.round(h / 64)), y0 = Math.floor(h / 2) - blend
        for (let y = y0; y < h; y++) {
            const t = Math.min(1, (y - y0) / (2 * blend))
            for (let x = 0; x < w; x++) {
                const k = (y * w + x) * st
                for (let c = 0; c < 3; c++) out[k + c] = wr(rd(out[k + c]) * (1 - t) + ground[c] * t)
            }
        }
    }
    const lit = new raw.constructor(out, w, h, raw.format, raw.type, raw.mapping)
    for (const p of ['colorSpace', 'flipY', 'generateMipmaps', 'magFilter', 'minFilter', 'wrapS', 'wrapT', 'name']) lit[p] = raw[p]
    lit.needsUpdate = true
    lit.userData = {__raw: raw}
    raw.userData.__lit[key] = lit
    return lit
}

/** Loads a Poly Haven HDRI, lights the scene with its {@link litSky} copy, and returns the original for the backdrop. */
export async function setSky(viewer: ThreeViewer, id: string, o?: Partial<SkyLight>) {
    if (o) skyLight = {...skyLight, ...o}
    await viewer.setEnvironmentMap(polyHavenHdri(id))
    const scene = viewer.scene
    const raw = scene.environment as any
    const lit = litSky(raw)
    if (!lit) return raw
    raw.userData.__skyRaw = true
    const dispose = scene.autoDisposeSceneMaps
    scene.autoDisposeSceneMaps = false // the original stays in use as the backdrop
    scene.environment = lit
    scene.autoDisposeSceneMaps = dispose
    return raw
}
