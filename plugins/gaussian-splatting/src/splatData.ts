import {Color, Quaternion, Vector3} from 'threepipe'
import {defines, ExtSplats, PackedSplats, SplatMesh, utils} from '@sparkjsdev/spark'

/**
 * The constant of the spherical harmonic of degree 0, `1 / (2 sqrt(pi))`: the diffuse color of a splat is
 * `0.5 + SH_C0 * SH_DEGREE_0_COEF_0` (KHR_gaussian_splatting, "Calculating color from Spherical Harmonics").
 */
export const SH_C0 = 0.2820947917738781

/**
 * Number of coefficients (each an RGB triple) of the spherical harmonics of degree 1, 2 and 3.
 */
export const SH_DEGREE_COEFS = [3, 5, 7] as const

/**
 * The splats of a {@link SplatMesh} in float arrays, one entry per splat (see {@link readSplatData}).
 */
export interface SplatData {
    count: number
    /** x, y, z */
    positions: Float32Array
    /** x, y, z, w (glTF order), unit length */
    rotations: Float32Array
    /** linear (not log) */
    scales: Float32Array
    /** linear, 0 to 1 */
    opacities: Float32Array
    /** r, g, b: Spark's color, sRGB display values, `0.5 + SH_C0 * SH0` */
    colors: Float32Array
    /**
     * The spherical harmonics of degree 1 to `sh.length` (at most 3): `sh[l - 1][k]` has the r, g, b of coefficient `k`
     * (order m = -l to l, as in the KHR_gaussian_splatting attributes `SH_DEGREE_l_COEF_k`) for each splat.
     */
    sh: Float32Array[][]
}

/**
 * The splats of a {@link SplatMesh} for a glTF file: centers, rotations, scales, opacities, colors and the spherical
 * harmonics of degree 1 to 3, in local space, decoded from Spark's storage (`PackedSplats` or `ExtSplats`). Another
 * splat source (set as `splats` in code) is read with `forEachSplat`, without spherical harmonics.
 *
 * Returns `undefined` when the mesh has no splats to read, which includes a mesh loaded with level of detail (the
 * `lod` import option): Spark keeps only its level of detail tree then (`packedSplats.lodSplats`), not the splats of
 * the file; and paged splats (a `.rad` file, `mesh.paged`): Spark has only the pages needed for the current view.
 *
 * The values are Spark's quantized ones (`PackedSplats` keeps centers as half floats, colors and opacities in 8 bits,
 * log scales in 8 bits, rotations in 24 bits, the spherical harmonics in 7, 8 and 6 bits).
 */
export function readSplatData(mesh: SplatMesh): SplatData | undefined {
    if (mesh.paged) return undefined // a .rad file: only the pages of the current view are loaded
    const packed = mesh.packedSplats
    const ext = mesh.extSplats
    if (packed?.packedArray && packed.numSplats > 0) return readPackedSplats(packed)
    if (ext && ext.numSplats > 0) return readExtSplats(ext)
    const splats = mesh.splats
    if (!splats || splats === packed || splats === ext || !splats.getNumSplats()) return undefined
    const data = allocSplatData(splats.getNumSplats(), 0)
    splats.forEachSplat((i, center, scales, quaternion, opacity, color) => {
        if (i < data.count) setSplatData(data, i, center, scales, quaternion, opacity, color)
    })
    return data
}

function allocSplatData(count: number, shDegree: number): SplatData {
    return {
        count,
        positions: new Float32Array(count * 3),
        rotations: new Float32Array(count * 4),
        scales: new Float32Array(count * 3),
        opacities: new Float32Array(count),
        colors: new Float32Array(count * 3),
        sh: SH_DEGREE_COEFS.slice(0, shDegree).map(n => Array.from({length: n}, () => new Float32Array(count * 3))),
    }
}

function setSplatData(d: SplatData, i: number, center: Vector3, scales: Vector3, q: Quaternion, opacity: number, color: Color) {
    const i3 = i * 3, i4 = i * 4
    d.positions[i3] = center.x
    d.positions[i3 + 1] = center.y
    d.positions[i3 + 2] = center.z
    // Spark's decoded quaternions are unit length (octahedral axis normalized, w = cos(theta / 2))
    d.rotations[i4] = q.x
    d.rotations[i4 + 1] = q.y
    d.rotations[i4 + 2] = q.z
    d.rotations[i4 + 3] = q.w
    d.scales[i3] = scales.x
    d.scales[i3 + 1] = scales.y
    d.scales[i3 + 2] = scales.z
    // the opacity of level of detail splats can be up to 2 (lodOpacity), KHR_gaussian_splatting allows 0 to 1
    d.opacities[i] = Math.min(1, Math.max(0, opacity))
    d.colors[i3] = color.r
    d.colors[i3 + 1] = color.g
    d.colors[i3 + 2] = color.b
}

/**
 * A signed integer of `bits` bits that starts at bit `bitStart` of the words `words[base]`, `words[base + 1]`, ...
 * (little endian bit order, as Spark's `encodeSh1Rgb`, `encodeSh2Rgb` and `encodeSh3Rgb` write them).
 */
function readSint(words: Uint32Array, base: number, bitStart: number, bits: number): number {
    const w = base + (bitStart >>> 5)
    const offset = bitStart & 31
    let v = words[w] >>> offset
    if (offset + bits > 32) v |= words[w + 1] << (32 - offset)
    v &= (1 << bits) - 1
    return v >= 1 << (bits - 1) ? v - (1 << bits) : v
}

// Spark's PackedSplats spherical harmonics, per degree: 32-bit words per splat, bits per value, quantization max.
// Decoded as in Spark's shaders evaluatePackedSH1/2/3 (spark.module.js, defineEvalPackedSH1): value * shMax / max
const PACKED_SH = [
    {key: 'sh1', words: 2, bits: 7, max: 63, encodingMax: 'sh1Max'},
    {key: 'sh2', words: 4, bits: 8, max: 127, encodingMax: 'sh2Max'},
    {key: 'sh3', words: 4, bits: 6, max: 31, encodingMax: 'sh3Max'},
] as const

function readPackedSplats(packed: PackedSplats): SplatData {
    const n = packed.numSplats
    const encoding = packed.splatEncoding
    const shDegree = packed.getNumSh()
    const d = allocSplatData(n, shDegree)
    const array = packed.packedArray!
    for (let i = 0; i < n; i++) {
        const s = utils.unpackSplat(array, i, encoding)
        setSplatData(d, i, s.center, s.scales, s.quaternion, s.opacity, s.color)
    }
    for (let l = 0; l < shDegree; l++) {
        const {key, words, bits, max, encodingMax} = PACKED_SH[l]
        const shWords = packed.extra[key] as Uint32Array
        const scale = (encoding[encodingMax] ?? 1) / max
        const coefs = d.sh[l]
        const values = coefs.length * 3
        for (let i = 0; i < n; i++) {
            const base = i * words
            for (let v = 0; v < values; v++) {
                coefs[(v / 3) | 0][i * 3 + v % 3] = readSint(shWords, base, v * bits, bits) * scale
            }
        }
    }
    return d
}

// ExtSplats spherical harmonics: one encodeExtRgb word per coefficient, 4 words per splat in each array. As read by
// Spark's evaluateExtSH1, evaluateExtSH12 and evaluateExtSH3: sh1 = [d1 c0, d1 c1, d1 c2, d2 c0], sh2 = [d2 c1..c4],
// sh3a = [d3 c0..c3], sh3b = [d3 c4..c6]
const EXT_SH_WORDS: [key: string, word: number][][] = [
    [['sh1', 0], ['sh1', 1], ['sh1', 2]],
    [['sh1', 3], ['sh2', 0], ['sh2', 1], ['sh2', 2], ['sh2', 3]],
    [['sh3a', 0], ['sh3a', 1], ['sh3a', 2], ['sh3a', 3], ['sh3b', 0], ['sh3b', 1], ['sh3b', 2]],
]

function readExtSplats(ext: ExtSplats): SplatData {
    const n = ext.numSplats
    const shDegree = ext.getNumSh()
    const d = allocSplatData(n, shDegree)
    for (let i = 0; i < n; i++) {
        const s = utils.decodeExtSplat(ext.extArrays, i)
        setSplatData(d, i, s.center, s.scales, s.quaternion, s.opacity, s.color)
    }
    for (let l = 0; l < shDegree; l++) {
        const words = EXT_SH_WORDS[l]
        for (let k = 0; k < words.length; k++) {
            const array = ext.extra[words[k][0]] as Uint32Array
            const coef = d.sh[l][k]
            for (let i = 0; i < n; i++) {
                const c = utils.decodeExtRgb(array[i * 4 + words[k][1]])
                coef[i * 3] = c.r
                coef[i * 3 + 1] = c.g
                coef[i * 3 + 2] = c.b
            }
        }
    }
    return d
}

/**
 * Splat values for {@link createSplatMesh}: `get(i)` fills the scratch fields for splat `i`.
 */
export interface SplatWriteSource {
    count: number
    /** degree of the spherical harmonics, 0 to 3 */
    shDegree: number
    /**
     * Read splat `i`: set `center`, `scales`, `quaternion`, `opacity`, `color` (Spark's color, sRGB display values) and
     * `sh[l - 1]` (r, g, b of each coefficient of degree l, in order) of the given splat.
     */
    get(i: number, splat: SplatWriteValues): void
}

export interface SplatWriteValues {
    center: Vector3
    scales: Vector3
    quaternion: Quaternion
    opacity: number
    color: Color
    /** degree 1, 2, 3: 9, 15 and 21 values */
    sh: [Float32Array, Float32Array, Float32Array]
}

/**
 * Make a {@link SplatMesh} with the given splats, stored as Spark stores the splats of a file: in a `PackedSplats` with
 * Spark's default encoding (the one its decoders use for `.ply` and `.spz` files), or in an `ExtSplats` (float centers,
 * half float colors and log scales, 32-bit rotations, 8-bit spherical harmonics with an exponent) with `ext`.
 * The splats are written once, into arrays of the size Spark's textures need (no copy when they are uploaded).
 */
export function createSplatMesh(source: SplatWriteSource, ext = false): SplatMesh {
    const n = source.count
    const maxSplats = utils.computeMaxSplats(n)
    const shDegree = Math.min(3, Math.max(0, source.shDegree))
    const v: SplatWriteValues = {
        center: new Vector3(), scales: new Vector3(), quaternion: new Quaternion(), opacity: 1, color: new Color(),
        sh: [new Float32Array(9), new Float32Array(15), new Float32Array(21)],
    }
    if (ext) {
        const extArrays: [Uint32Array, Uint32Array] = [new Uint32Array(maxSplats * 4), new Uint32Array(maxSplats * 4)]
        const extra: Record<string, Uint32Array> = {}
        // sh1 holds the first coefficient of degree 2 too (see EXT_SH_WORDS)
        if (shDegree >= 1) extra.sh1 = new Uint32Array(maxSplats * 4)
        if (shDegree >= 2) extra.sh2 = new Uint32Array(maxSplats * 4)
        if (shDegree >= 3) {
            extra.sh3a = new Uint32Array(maxSplats * 4)
            extra.sh3b = new Uint32Array(maxSplats * 4)
        }
        for (let i = 0; i < n; i++) {
            source.get(i, v)
            const {center: c, scales: s, quaternion: q, color} = v
            utils.encodeExtSplat(extArrays, i, c.x, c.y, c.z, s.x, s.y, s.z, q.x, q.y, q.z, q.w, v.opacity, color.r, color.g, color.b)
            // not Spark's encodeExtSh12Rgb: Spark 2.4.0 reads the coefficients of degree 2 at k * 5 instead of k * 3
            for (let l = 0; l < shDegree; l++) {
                const words = EXT_SH_WORDS[l]
                const sh = v.sh[l]
                for (let k = 0; k < words.length; k++) {
                    extra[words[k][0]][i * 4 + words[k][1]] = utils.encodeExtRgb(sh[k * 3], sh[k * 3 + 1], sh[k * 3 + 2])
                }
            }
        }
        const extSplats = new ExtSplats({extArrays, numSplats: n, extra})
        return new SplatMesh({extSplats})
    }
    // a new object: SplatMesh copies the encoding of its options into the PackedSplats
    const splatEncoding: PackedSplats['splatEncoding'] = {...defines.DEFAULT_SPLAT_ENCODING}
    const packedArray = new Uint32Array(maxSplats * 4)
    const extra: Record<string, Uint32Array> = {}
    for (let l = 0; l < shDegree; l++) extra[PACKED_SH[l].key] = new Uint32Array(maxSplats * PACKED_SH[l].words)
    for (let i = 0; i < n; i++) {
        source.get(i, v)
        const {center: c, scales: s, quaternion: q, color} = v
        utils.setPackedSplat(packedArray, i, c.x, c.y, c.z, s.x, s.y, s.z, q.x, q.y, q.z, q.w, v.opacity, color.r, color.g, color.b, splatEncoding)
        if (shDegree >= 1) utils.encodeSh1Rgb(extra.sh1, i, v.sh[0], splatEncoding)
        if (shDegree >= 2) utils.encodeSh2Rgb(extra.sh2, i, v.sh[1], splatEncoding)
        if (shDegree >= 3) utils.encodeSh3Rgb(extra.sh3, i, v.sh[2], splatEncoding)
    }
    const packedSplats = new PackedSplats({packedArray, numSplats: n, extra, splatEncoding})
    const mesh = new SplatMesh({packedSplats, splatEncoding})
    // SplatMesh sets numSplats from a PackedSplats only when it loads one or renders (update), not from an initialized
    // one: the bounds (setupSplatObject) need it before the first render
    mesh.numSplats = n
    return mesh
}
