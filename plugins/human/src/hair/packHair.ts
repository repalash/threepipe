import type {HairStrands} from './HairPlugin'

/** What {@link packHair} says about its bytes: how many there are of what, and the ranges of the whole numbers */
export interface PackedHairInfo {
    version: 1
    strands: number
    /** Points of each strand, or 0 when they differ: then the numbers are in the bytes */
    points: number
    /** Steps between two points, in the unit of the hair */
    step: number
    rootMin: number[]
    rootSize: number[]
    radiusMin: number
    radiusSize: number
    /** `strand`: every strand has the same width along it. `point`: each point its own. Left out: the default */
    taper?: 'strand' | 'point'
    pigment?: boolean
    triangles?: boolean
}

/** Numbers one byte each, first all low ones: in this order they compress best */
class Bytes {
    data: Uint8Array
    at = 0
    constructor(from: number | Uint8Array) { this.data = typeof from === 'number' ? new Uint8Array(from) : from }
    /** A place for `count` numbers of two bytes */
    pair(count: number) {
        const low = this.data.subarray(this.at, this.at += count), high = this.data.subarray(this.at, this.at += count)
        return {low, high}
    }
    single(count: number) { return this.data.subarray(this.at, this.at += count) }
}
type Pair = ReturnType<Bytes['pair']>
/** Small numbers of both signs as small positive ones */
const put = ({low, high}: Pair, i: number, v: number) => {
    const z = v < 0 ? -2 * v - 1 : 2 * v
    low[i] = z & 255
    high[i] = z >> 8
}
const get = ({low, high}: Pair, i: number) => {
    const z = low[i] | high[i] << 8
    return z & 1 ? -(z + 1 >> 1) : z >> 1
}
const FAR = 32767
const PIGMENT = 90 // steps of the square root: 1% for brown, up to 8

const sizeOf = ({strands: n, points, taper, pigment, triangles}: PackedHairInfo, total: number) =>
    (points ? 0 : 2 * n) + 6 * n + 6 * (total - n) + n + (taper === 'strand' ? points : taper === 'point' ? total : 0) + (pigment ? 2 * n + (n + 7 >> 3) : 0) + (triangles ? 4 * n : 0)

/**
 * Strands as few bytes, to be compressed further: 119,145 strands of 7 points are 10 MB as numbers and 2 MB after deflate.
 * The roots are exact to 1/65535 of the size of the hair, and the points to half a {@link PackedHairInfo.step}.
 * Strands that are sorted by their triangle, as `growHair()` makes them, get the smallest.
 * @param precision steps for the mean way between two points
 */
export function packHair(strands: HairStrands, precision = 100): {info: PackedHairInfo, bytes: Uint8Array} {
    const {points: p, counts, radius, taper, pigment, triangles} = strands, n = counts.length, total = p.length / 3
    let row = n ? counts[0] : 0, most = 0, way = 0
    const start = new Uint32Array(n), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    let rMin = Infinity, rMax = -Infinity
    for (let i = 0, first = 0; i < n; first += counts[i++]) {
        start[i] = first
        if (counts[i] !== row) row = 0
        most = Math.max(most, counts[i])
        rMin = Math.min(rMin, radius[i])
        rMax = Math.max(rMax, radius[i])
        for (let k = 0; k < 3; k++) {
            min[k] = Math.min(min[k], p[3 * first + k])
            max[k] = Math.max(max[k], p[3 * first + k])
        }
        for (let o = 3 * first, end = o + 3 * (counts[i] - 1); o < end; o += 3) way += Math.hypot(p[o + 3] - p[o], p[o + 4] - p[o + 1], p[o + 5] - p[o + 2])
    }
    if (!n) min.fill(rMin = rMax = 0) && max.fill(0)
    let same = !!row && !!taper
    for (let i = row; same && i < total; i++) same = Math.abs(taper![i] - taper![i % row]) < 1 / 512
    const size = max.map((v, k) => v - min[k] || 1)
    const info: PackedHairInfo = {
        version: 1, strands: n, points: row, step: way / Math.max(1, total - n) / precision || 1,
        rootMin: min, rootSize: size, radiusMin: rMin, radiusSize: rMax - rMin || 1,
        ...taper ? {taper: same ? 'strand' : 'point'} : {}, ...pigment ? {pigment: true} : {}, ...triangles ? {triangles: true} : {},
    }
    const out = new Bytes(sizeOf(info, total)), {step} = info
    if (!row) {
        const a = out.pair(n)
        for (let i = 0; i < n; i++) put(a, i, counts[i])
    }
    const last = new Int32Array(n), before = new Int32Array(n)
    for (let k = 0; k < 3; k++) {
        const roots = out.pair(n), root = new Float64Array(n)
        for (let i = 0, prev = 0; i < n; i++) {
            const v = Math.round((p[3 * start[i] + k] - min[k]) / size[k] * 65535)
            // the way around, when that is shorter: the difference always fits
            put(roots, i, (v - prev) << 16 >> 16)
            prev = v
            root[i] = min[k] + v / 65535 * size[k]
        }
        // in whole steps from the root, so that errors do not add up. Stored is how much each step differs from the one before it
        last.fill(0)
        before.fill(0)
        const moves = out.pair(total - n)
        for (let j = 1, at = 0; j < most; j++) {
            for (let i = 0; i < n; i++) {
                if (j >= counts[i]) continue
                const move = Math.round((p[3 * (start[i] + j) + k] - root[i]) / step) - last[i]
                const change = Math.max(-FAR, Math.min(FAR, move - before[i]))
                put(moves, at++, change)
                before[i] += change
                last[i] += before[i]
            }
        }
    }
    const thick = out.single(n)
    for (let i = 0; i < n; i++) thick[i] = Math.round((radius[i] - rMin) / info.radiusSize * 255)
    if (taper) {
        const widths = out.single(same ? row : total)
        for (let i = 0; i < widths.length; i++) widths[i] = Math.round(taper[i] * 255)
    }
    if (pigment) {
        // negative pheomelanin is a pigment without colour
        const colors = out.single(2 * n), minus = out.single(n + 7 >> 3)
        for (let i = 0; i < n; i++) {
            for (let k = 0; k < 2; k++) colors[k * n + i] = Math.min(255, Math.round(Math.sqrt(Math.abs(pigment[2 * i + k])) * PIGMENT))
            if (pigment[2 * i + 1] < 0) minus[i >> 3] |= 1 << (i & 7)
        }
    }
    if (triangles) {
        const low = out.pair(n), high = out.pair(n)
        for (let i = 0, prev = 0; i < n; i++) {
            const d = triangles[i] - prev, z = d < 0 ? -2 * d - 1 : 2 * d
            low.low[i] = z & 255
            low.high[i] = z >>> 8 & 255
            high.low[i] = z >>> 16 & 255
            high.high[i] = z >>> 24
            prev = triangles[i]
        }
    }
    return {info, bytes: out.data}
}

/** The strands of {@link packHair} */
export function unpackHair(info: PackedHairInfo, bytes: Uint8Array): HairStrands {
    if (info.version !== 1) throw new Error(`Hair of version ${info.version} needs a newer version of @threepipe/plugin-human`)
    const {strands: n, points: row, step, rootMin: min, rootSize: size} = info, from = new Bytes(bytes)
    const counts = new Uint16Array(n), start = new Uint32Array(n)
    if (row) counts.fill(row)
    else {
        const a = from.pair(n)
        for (let i = 0; i < n; i++) counts[i] = get(a, i)
    }
    let total = 0, most = 0
    for (let i = 0; i < n; i++) {
        start[i] = total
        total += counts[i]
        most = Math.max(most, counts[i])
    }
    if (bytes.length !== sizeOf(info, total)) throw new Error('unpackHair: the data does not go with its description')
    const points = new Float32Array(3 * total), last = new Int32Array(n), before = new Int32Array(n), root = new Float64Array(n)
    for (let k = 0; k < 3; k++) {
        const roots = from.pair(n)
        for (let i = 0, v = 0; i < n; i++) {
            v = v + get(roots, i) & 65535
            points[3 * start[i] + k] = root[i] = min[k] + v / 65535 * size[k]
        }
        last.fill(0)
        before.fill(0)
        const moves = from.pair(total - n)
        for (let j = 1, at = 0; j < most; j++) {
            for (let i = 0; i < n; i++) {
                if (j >= counts[i]) continue
                before[i] += get(moves, at++)
                last[i] += before[i]
                points[3 * (start[i] + j) + k] = root[i] + last[i] * step
            }
        }
    }
    const strands: HairStrands = {points, counts, radius: Float32Array.from(from.single(n), v => info.radiusMin + v / 255 * info.radiusSize)}
    if (info.taper) {
        const widths = from.single(info.taper === 'strand' ? row : total)
        strands.taper = Float32Array.from({length: total}, (_, i) => widths[info.taper === 'strand' ? i % row : i] / 255)
    }
    if (info.pigment) {
        const colors = from.single(2 * n), minus = from.single(n + 7 >> 3), pigment = strands.pigment = new Float32Array(2 * n)
        for (let i = 0; i < n; i++) {
            for (let k = 0; k < 2; k++) pigment[2 * i + k] = (colors[k * n + i] / PIGMENT) ** 2
            if (minus[i >> 3] >> (i & 7) & 1) pigment[2 * i + 1] *= -1
        }
    }
    if (info.triangles) {
        const low = from.pair(n), high = from.pair(n), triangles = strands.triangles = new Uint32Array(n)
        for (let i = 0, t = 0; i < n; i++) {
            const z = (low.low[i] | low.high[i] << 8 | high.low[i] << 16 | high.high[i] << 24) >>> 0
            triangles[i] = t += z & 1 ? -((z + 1) / 2) : z / 2
        }
    }
    return strands
}
