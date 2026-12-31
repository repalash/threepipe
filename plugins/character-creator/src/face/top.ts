import {DataTexture, LinearFilter, LinearMipMapLinearFilter, MathUtils, PhysicalMaterial, RepeatWrapping, RGBAFormat} from 'threepipe'
import {seededRandom} from '@threepipe/plugin-human'

/** What a person wears */
export interface TopSettings {
    /** `crew`: a round neck. `funnel`: a high collar that stands off the neck */
    style?: 'crew' | 'funnel'
    material?: 'cotton' | 'leather'
    color?: string
}
export const TOP_DEFAULTS: Required<TopSettings> = {style: 'crew', material: 'cotton', color: '#101014'}

const AROUND = 160, mm = 1e-3, TAU = 2 * Math.PI

/** The points of a neck around its axis: how far the skin is from it at some heights. `skin`: the points of the head at rest */
function neckOf(skin: ArrayLike<number>, axis: number) {
    const STEP = 6 * mm, LOW = -0.2, ROWS = 22, COLUMNS = 36, far = new Float32Array(ROWS * COLUMNS)
    let chin = 0
    for (let i = 0; i < skin.length; i += 3) {
        const x = skin[i], y = skin[i + 1], z = skin[i + 2] - axis
        if (z > 0.095 && Math.abs(x) < 0.012 && y > -0.13) chin = Math.min(chin, y)
        const row = Math.round((y - LOW) / STEP)
        if (row < 0 || row >= ROWS) continue
        const at = row * COLUMNS + (Math.floor((Math.atan2(x, z) / TAU + 1) * COLUMNS) % COLUMNS), r = Math.hypot(x, z)
        if (r < 0.13) far[at] = Math.max(far[at], r)
    }
    // places without skin get the mean of those around, then all go over into each other: no steps
    for (let k = 0; k < 14; k++) {
        const old = far.slice()
        for (let row = 0; row < ROWS; row++) for (let c = 0; c < COLUMNS; c++) {
            let sum = 0, all = 0
            for (const [r, d] of [[row, c - 1], [row, c + 1], [row - 1, c], [row + 1, c], [row, c], [row, c]]) {
                const v = r < 0 || r >= ROWS ? 0 : old[r * COLUMNS + (d + COLUMNS) % COLUMNS]
                if (v > 0) {
                    sum += v
                    all++
                }
            }
            if (all) far[row * COLUMNS + c] = sum / all
        }
    }
    return {chin, radius: (turn: number, y: number) => {
        const v = MathUtils.clamp((y - LOW) / STEP, 0, ROWS - 1), u = (turn / TAU + 1) * COLUMNS - 0.5, row = Math.min(ROWS - 2, Math.floor(v)), c = Math.floor(u), at = (r: number, d: number) => far[r * COLUMNS + (d + COLUMNS) % COLUMNS]
        return MathUtils.lerp(MathUtils.lerp(at(row, c), at(row, c + 1), u - c), MathUtils.lerp(at(row + 1, c), at(row + 1, c + 1), u - c), v - row)
    }}
}

/** A high collar on the rings of a shirt, in place of its hem. It gives rings from the inside of the collar to the end of the shirt */
export function funnelNeck(shirt: Float32Array, skin: ArrayLike<number>, seed = 1): Float32Array {
    const AXIS = -0.02, FROM = 5, INNER = 9, EDGE = 5, OUTER = 40, THICK = 3.6 * mm, neck = neckOf(skin, AXIS), rows = INNER + EDGE + OUTER, out = new Float32Array(3 * AROUND * rows + shirt.length - 3 * AROUND * FROM)
    const random = seededRandom(seed), waves = Array.from({length: 7}, (_, i) => ({n: 2 + Math.floor(i * 0.9 + 2 * random()), s: 3 + 9 * random(), p: TAU * random(), a: (0.5 + random()) / (1 + 0.35 * i)}))
    const turns = Array.from({length: AROUND}, (_, j) => Math.atan2(shirt[3 * (AROUND * FROM + j)], shirt[3 * (AROUND * FROM + j) + 2] - AXIS))
    const tops = turns.map(turn => MathUtils.lerp(-0.078, Math.min(-0.112, neck.chin - 7 * mm), MathUtils.smoothstep(0.5 + 0.5 * Math.cos(turn), 0.1, 1)))
    // as wide as the neck, but round: a collar has no corners
    let wide = turns.map((turn, j) => neck.radius(turn, tops[j] - 9 * mm))
    const even = (from: number[], least: number) => from.map((v, j) => Math.max(0.5 * v + 0.25 * (from[(j + 1) % AROUND] + from[(j + AROUND - 1) % AROUND]), least * v))
    for (let k = 0; k < 60; k++) wide = even(wide, k < 20 ? 0.95 : 0)
    const folds = (turn: number, s: number) => waves.reduce((sum, w) => sum + w.a * Math.sin(w.n * turn + w.s * s + w.p), 0) * 0.75 * mm * Math.sin(Math.PI * MathUtils.clamp(s * 1.05, 0, 1))
    // seams: where the collar is sewn to the shirt, and down the front. The cloth is drawn in there, and thicker beside it
    const seam = (d: number, w: number) => 0.9 * mm * (Math.exp(-((d / w - 1.6) ** 2)) + Math.exp(-((d / w + 1.6) ** 2))) - 1.2 * mm * Math.exp(-((d / w) ** 2))
    for (let j = 0; j < AROUND; j++) {
        const base = 3 * (AROUND * FROM + j), bx = shirt[base], by = shirt[base + 1], bz = shirt[base + 2] - AXIS, turn = turns[j], top = tops[j], r0 = Math.hypot(bx, bz), r1 = wide[j] + 11 * mm
        const height = top - by, outer = (s: number): [number, number] => {
            // steep, then a round way into the shoulder
            const a = (1 - s) ** 3.2
            const y = by + height * s, r = r1 + (r0 - r1) * a + folds(turn, s) + 1.5 * mm * s * s + seam(s - 0.24, 0.022) + seam(turn, 0.028)
            // the skin of neck and shoulders stays under it
            const under = s < 0.7 ? neck.radius(turn, y) + 7 * mm - r : 0
            return [r + (under > 0 ? under * MathUtils.smoothstep(s, 0, 0.12) * (1 - MathUtils.smoothstep(s, 0.45, 0.7)) : 0), y]
        }
        const [er, ey] = outer(1)
        const place = (row: number, r: number, y: number) => {
            const o = 3 * (row * AROUND + j)
            out[o] = r * Math.sin(turn)
            out[o + 1] = y
            out[o + 2] = r * Math.cos(turn) + AXIS
        }
        for (let i = 0; i < INNER; i++) {
            const down = 34 * mm * (1 - i / INNER), [r] = outer(1 - Math.min(0.9, down / Math.max(height, 1 * mm)))
            place(i, Math.min(r, er + 2 * mm) - THICK, ey - down)
        }
        for (let i = 0; i < EDGE; i++) {
            const a = Math.PI * (1 - i / (EDGE - 1))
            place(INNER + i, er - THICK / 2 + THICK / 2 * Math.cos(a), ey + THICK / 2 * Math.sin(a))
        }
        for (let i = 0; i < OUTER; i++) place(INNER + EDGE + i, ...outer(1 - (i + 1) / (OUTER + 1)))
    }
    out.set(shirt.subarray(3 * AROUND * FROM), 3 * AROUND * rows)
    return out
}

/** The grain of leather as a normal map, that repeats: cells with furrows between them (Worley, 1996) */
function leatherGrain(size = 512, cells = 26) {
    const random = seededRandom(5), px = Float32Array.from({length: cells * cells}, () => random()), py = Float32Array.from({length: cells * cells}, () => random()), h = new Float32Array(size * size), data = new Uint8Array(4 * size * size)
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const u = x / size * cells, v = y / size * cells, cx = Math.floor(u), cy = Math.floor(v)
            let near = 9, next = 9
            for (let k = 0; k < 9; k++) {
                const ix = cx + k % 3 - 1, iy = cy + Math.floor(k / 3) - 1, at = (iy + cells) % cells * cells + (ix + cells) % cells, d = Math.hypot(ix + px[at] - u, iy + py[at] - v)
                if (d < near) {
                    next = near
                    near = d
                } else if (d < next) next = d
            }
            h[y * size + x] = MathUtils.smoothstep(next - near, 0.02, 0.32) - 0.25 * near
        }
    }
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const at = (a: number, b: number) => h[(b + size) % size * size + (a + size) % size], nx = 2.2 * (at(x - 1, y) - at(x + 1, y)), ny = 2.2 * (at(x, y - 1) - at(x, y + 1)), l = Math.hypot(nx, ny, 1)
            data.set([nx / l, ny / l, 1 / l, 1].map(c => Math.round(127.5 + 127.5 * c)), 4 * (y * size + x))
        }
    }
    const map = new DataTexture(data, size, size, RGBAFormat)
    map.wrapS = map.wrapT = RepeatWrapping
    map.minFilter = LinearMipMapLinearFilter
    map.magFilter = LinearFilter
    map.generateMipmaps = true
    map.anisotropy = 8
    map.repeat.set(9, 11)
    map.needsUpdate = true
    return map
}

/** Makes the material of a top like the settings say */
export function dressTop(material: PhysicalMaterial, {material: kind = TOP_DEFAULTS.material, color = TOP_DEFAULTS.color}: TopSettings) {
    const leather = kind === 'leather', m = material as any
    m.color.set(color)
    m.roughness = leather ? 0.5 : 0.9
    m.sheen = leather ? 0 : 1
    m.clearcoat = leather ? 0.15 : 0
    m.clearcoatRoughness = 0.35
    if (leather !== !!m.normalMap) {
        m.normalMap?.dispose()
        m.normalMap = leather ? leatherGrain() : null
        m.normalScale.setScalar(1.5)
        m.needsUpdate = true
    }
    m.setDirty()
}
