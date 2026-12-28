import {DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, NearestFilter, RGBAFormat, UniformsLib} from 'three'

const SIZE = 64
let loading: Promise<void> | undefined
let ready = false

/**
 * Loads the tables that three.js needs for the highlights of a `RectAreaLight` (linearly transformed cosines, Heitz et
 * al. 2016). Without them such a light has only its diffuse part. threepipe calls it for the first area light, so scenes
 * without one do not download them (34 KB gzipped, a file of their own in the ES build).
 *
 * three.js gives the textures to a material once, when it sets it up. So they are made at once, with values that give no
 * highlight, and filled when the tables are there: materials that were drawn before need no new shader.
 *
 * @returns nothing when the tables are there, else a promise for them.
 */
export function loadAreaLightTables(): Promise<void> | undefined {
    if (ready) return undefined
    if (loading) return loading
    const lib = UniformsLib as any
    if (lib.LTC_FLOAT_1 && !lib.LTC_FLOAT_1.userData?.isAreaLightTable) { // RectAreaLightUniformsLib.init() was called
        ready = true
        return undefined
    }
    if (!lib.LTC_FLOAT_1) {
        for (const k of [1, 2]) {
            lib['LTC_FLOAT_' + k] = table(k, false)
            lib['LTC_HALF_' + k] = table(k, true)
        }
    }
    loading = import('./areaLightTables.data').then(({areaLightTables}) => {
        for (const k of [1, 2]) {
            const half = decodeAreaLightTable(areaLightTables[k - 1])
            fill(lib['LTC_HALF_' + k], half)
            fill(lib['LTC_FLOAT_' + k], Float32Array.from(half, DataUtils.fromHalfFloat))
        }
        ready = true
    }).catch(e => {
        console.error('RectAreaLight: could not load the tables for its highlights', e)
    }).finally(() => {
        loading = undefined
    })
    return loading
}

/** Half floats of a table in areaLightTables.data.ts, x, y, z and w of each texel together */
export function decodeAreaLightTable(base64: string): Uint16Array {
    const bytes = atob(base64), n = SIZE * SIZE, half = new Uint16Array(4 * n)
    for (let i = 0; i < half.length; i++) {
        const at = i % 4 * n + Math.floor(i / 4)
        half[i] = bytes.charCodeAt(at) | bytes.charCodeAt(half.length + at) << 8
    }
    return half
}

function table(k: number, half: boolean) {
    const data = half ? new Uint16Array(SIZE * SIZE * 4) : new Float32Array(SIZE * SIZE * 4)
    // the first one holds a matrix, here the identity; the second one the strength of the highlight, here 0
    const one = half ? DataUtils.toHalfFloat(1) : 1
    if (k === 1) for (let i = 0; i < data.length; i += 4) data[i] = data[i + 3] = one
    const t = new DataTexture(data, SIZE, SIZE, RGBAFormat, half ? HalfFloatType : FloatType)
    t.magFilter = LinearFilter
    t.minFilter = NearestFilter
    t.userData.isAreaLightTable = true
    t.needsUpdate = true
    return t
}

function fill(texture: DataTexture | undefined, data: Float32Array | Uint16Array) {
    if (!texture?.userData.isAreaLightTable) return // replaced meanwhile by RectAreaLightUniformsLib.init()
    ;(texture.image.data as unknown as Float32Array).set(data)
    texture.needsUpdate = true
}
