import type {HairStrands} from './HairPlugin'
import {cellHash, gaussian, seededRandom} from '../utils/random'
import type {Steps} from '../utils/steps'

/** Hair that curls in ringlets: the strands of a lock share one spring. Lengths are in the unit of the strands */
export interface HairCoils {
    /** From the middle of a spring to its strands. Coily hair 1 to 3 mm, curly hair 4 to 10 mm */
    radius: number
    /** Way along the spring for one turn. Default: 1.3 times the radius, where the turns lie on each other */
    pitch?: number
    /** Half the width of a lock. Default: a fifth of the radius */
    width?: number
    /** Space between the locks. Default: 1.6 times the radius, where they lie into each other */
    space?: number
    /** Share of the strands that curl on their own */
    stray?: number
    seed?: number
}

/** The lock that each strand is in: the nearest of random points, one in each cell of a grid in the space that the hair grows in */
function locksOf({points: p, counts}: HairStrands, space: number, seed: number) {
    const n = counts.length, lock = new Int32Array(n), number = new Map<number, number>()
    for (let i = 0, first = 0; i < n; first += counts[i++]) {
        const o = 3 * first, x = p[o] / space, y = p[o + 1] / space, z = p[o + 2] / space
        let near = Infinity, own = 0
        for (let k = 0; k < 27; k++) {
            const ix = Math.floor(x) + k % 3 - 1, iy = Math.floor(y) + Math.floor(k / 3) % 3 - 1, iz = Math.floor(z) + Math.floor(k / 9) - 1
            const h = cellHash(ix, iy, iz, seed)
            const d = Math.hypot(ix + (h & 255) / 255 - x, iy + (h >>> 8 & 255) / 255 - y, iz + (h >>> 16 & 255) / 255 - z)
            if (d < near) {
                near = d
                own = h
            }
        }
        let k = number.get(own)
        if (k === undefined) number.set(own, k = number.size)
        lock[i] = k
    }
    return {lock, count: number.size}
}

/**
 * Winds the strands into ringlets, along the way that the hair of each lock goes. They keep their length, so hair gets shorter
 * to look at: 25 mm in springs of 2 mm stand off 5 mm. Needs about 9 points for each turn, see {@link coilTurns}. Changes the points.
 */
export function *coilHairSteps(strands: HairStrands, {radius, pitch = 1.3 * radius, width = 0.2 * radius, space = 1.6 * radius, stray = 0.06, seed = 1}: HairCoils): Steps<void> {
    const {points: p, counts} = strands, n = counts.length, {lock, count} = locksOf(strands, space, seed), random = seededRandom(seed)
    yield
    // the middle of the roots, and the way to the tips
    const mean = new Float64Array(7 * count)
    for (let i = 0, first = 0; i < n; first += counts[i++]) {
        const o = 7 * lock[i], a = 3 * first, b = a + 3 * (counts[i] - 1), l = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]) || 1
        for (let k = 0; k < 3; k++) {
            mean[o + k] += p[a + k]
            mean[o + 3 + k] += (p[b + k] - p[a + k]) / l
        }
        mean[o + 6]++
    }
    // each lock: where, two sides of its axis, the axis, phase, way around, size
    const locks = Array.from({length: count}, (_, i) => {
        const o = 7 * i, m = mean[o + 6], at = [0, 1, 2].map(k => mean[o + k] / m), turned = [0, 1, 2].map(k => mean[o + 3 + k] / m + 0.22 * gaussian(random))
        const l = Math.hypot(...turned) || 1, [x, y, z] = turned.map(v => v / l)
        // any way across the axis (Duff et al., "Building an Orthonormal Basis, Revisited", JCGT 2017)
        const sign = z < 0 ? -1 : 1, a = -1 / (sign + z), b = x * y * a
        // a few hairs alone, like at a hairline, are shorter, and make no ring that one sees from afar
        const full = Math.min(1, m * count / n / 0.55)
        return {at, full, u: [1 + sign * x * x * a, sign * b, -sign * x], v: [b, sign + y * y * a, -y], w: [x, y, z], phase: 2 * Math.PI * random(), around: random() < 0.5 ? 1 : -1, size: Math.exp(0.22 * gaussian(random)), pitch: Math.exp(0.2 * gaussian(random))}
    })
    yield
    for (let i = 0, first = 0; i < n; first += counts[i++]) {
        if (i % 4096 === 4095) yield
        const c = locks[lock[i]], many = counts[i], own = random() < stray, o = 3 * first
        let length = 0
        for (let a = o, end = o + 3 * (many - 1); a < end; a += 3) length += Math.hypot(p[a + 3] - p[a], p[a + 4] - p[a + 1], p[a + 5] - p[a + 2])
        // hair too short for a turn or two, like at a hairline, makes smaller ones
        length *= 0.5 + 0.5 * c.full
        const small = (0.35 + 0.65 * Math.min(1, length / (9 * radius))) * (0.65 + 0.35 * c.full), R = small * radius * c.size * (own ? 0.7 + 0.9 * random() : 1), P0 = small * pitch * c.pitch * (own ? 1 + 1.5 * random() : 1),
            // six points for a turn at least: longer springs where there would be more turns than that
            P = Math.max(P0, Math.sqrt(Math.max(0, (6 * length / (many - 1)) ** 2 - (2 * Math.PI * R) ** 2))), turn = Math.hypot(P, 2 * Math.PI * R)
        // the place of the strand in its lock: it keeps it all the way, in the axes of the spring
        const r = width * c.size * Math.sqrt(random()), f = 2 * Math.PI * random(), out = r * Math.cos(f), up = r * Math.sin(f)
        const phase = c.phase + (own ? 2 * gaussian(random) : 0.1 * gaussian(random))
        // the way out of the skin: how the strand began
        const nl = Math.hypot(p[o + 3] - p[o], p[o + 4] - p[o + 1], p[o + 5] - p[o + 2]) || 1, out0 = [0, 1, 2].map(k => (p[o + 3 + k] - p[o + k]) / nl)
        for (let j = 1; j < many; j++) {
            const s = length * j / (many - 1), turns = s / turn, angle = phase + c.around * 2 * Math.PI * turns
            // it leaves the skin where it grows, and joins the others within half a turn
            const e = Math.min(1, turns / 0.45), joins = e * e * (3 - 2 * e), away = R * (0.35 + 0.65 * joins) + out, a = away * Math.cos(angle), b = away * Math.sin(angle), h = turns * P + up * joins + 0.4 * R * joins
            for (let k = 0; k < 3; k++) {
                const spring = c.at[k] + a * c.u[k] + b * c.v[k] + h * c.w[k], straight = p[o + k] + h * c.w[k]
                p[o + 3 * j + k] = straight + (spring - straight) * joins
            }
            // a spring that leans does not go into the skin
            const high = out0[0] * (p[o + 3 * j] - p[o]) + out0[1] * (p[o + 3 * j + 1] - p[o + 1]) + out0[2] * (p[o + 3 * j + 2] - p[o + 2]), lift = 0.2 * Math.min(s, radius) - high
            if (lift > 0) for (let k = 0; k < 3; k++) p[o + 3 * j + k] += lift * out0[k]
        }
    }
}

/** Turns of a strand of some length in such a spring */
export const coilTurns = (length: number, {radius, pitch = 1.3 * radius}: HairCoils) => length / Math.hypot(pitch, 2 * Math.PI * radius)
