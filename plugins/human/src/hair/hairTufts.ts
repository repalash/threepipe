import {finish, type Steps} from '../utils/steps'
import type {HairStrands} from './HairPlugin'

/** Tufts are this share of the length of the strands wide, but not more than so many times their radius */
const LENGTH_SHARE = 0.35, MOST_RADII = 80
const STEPS = 15

/**
 * The tuft that each strand is in: strands that grow near each other lie together, catch the light together and leave dark
 * gaps between them. One byte for each strand: high four bits a random number of the tuft, low four how near its edge the
 * strand grows, 0 in the middle.
 *
 * Tufts are the cells (Worley, "A cellular texture basis function", 1996) around random points, in the space that the hair
 * grows in. Their size follows from the length and the radius of the strands, in steps of 1.41, so that neighbours agree.
 * @param cells gets a number for each strand, the same for those in one tuft
 */
export function *hairTufts({points: p, counts, radius}: Pick<HairStrands, 'points' | 'counts' | 'radius'>, cells?: Int32Array): Steps<Uint8Array> {
    const n = counts.length, tufts = new Uint8Array(n)
    for (let i = 0, first = 0; i < n; first += counts[i++]) {
        if (i % 8192 === 8191) yield
        const o = 3 * first
        let length = 0
        for (let a = o, end = o + 3 * (counts[i] - 1); a < end; a += 3) length += Math.hypot(p[a + 3] - p[a], p[a + 4] - p[a + 1], p[a + 5] - p[a + 2])
        const level = Math.round(2 * Math.log2(Math.max(1e-9, Math.min(LENGTH_SHARE * length, MOST_RADII * radius[i]))))
        const size = 2 ** (level / 2), x = p[o] / size, y = p[o + 1] / size, z = p[o + 2] / size
        const cx = Math.floor(x - 0.5), cy = Math.floor(y - 0.5), cz = Math.floor(z - 0.5)
        let near = Infinity, next = Infinity, own = 0, cell = 0
        for (let k = 0; k < 8; k++) {
            const ix = cx + (k & 1), iy = cy + (k >> 1 & 1), iz = cz + (k >> 2)
            let h = Math.imul(ix, 0x8da6b343) ^ Math.imul(iy, 0xd8163841) ^ Math.imul(iz, 0xcb1ab31f) ^ Math.imul(level, 0x9e3779b1)
            h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d)
            h = Math.imul(h ^ h >>> 12, 0x297a2d39)
            h ^= h >>> 15
            const d = Math.hypot(ix + 0.15 + 0.7 * (h & 255) / 255 - x, iy + 0.15 + 0.7 * (h >>> 8 & 255) / 255 - y, iz + 0.15 + 0.7 * (h >>> 16 & 255) / 255 - z)
            if (d < near) {
                next = near
                near = d
                own = h >>> 24
                cell = h
            } else if (d < next) next = d
        }
        if (cells) cells[i] = cell
        tufts[i] = own >> 4 << 4 | Math.round(STEPS * Math.min(1, near / next))
    }
    return tufts
}

const PLACES = 9

/**
 * Makes the strands of each tuft lean together towards their tips, as thick short hair and beards do. It changes the points.
 * @param amount 0: nothing, 1: the tips meet. Or a function of the strand
 */
export function gatherTufts(strands: HairStrands, amount: number | ((strand: number) => number)): void { finish(gatherTuftsSteps(strands, amount)) }

/** {@link gatherTufts} in small pieces */
export function *gatherTuftsSteps(strands: HairStrands, amount: number | ((strand: number) => number)): Steps<void> {
    const {points: p, counts} = strands, n = counts.length, cells = new Int32Array(n), row = 3 * PLACES + 1
    yield *hairTufts(strands, cells)
    // the mean strand of each tuft, at some places along it
    const number = new Map<number, number>(), tuft = new Int32Array(n), much = new Float32Array(n)
    for (let i = 0; i < n; i++) {
        much[i] = typeof amount === 'number' ? amount : amount(i)
        if (!(much[i] > 0)) continue
        let k = number.get(cells[i])
        if (k === undefined) number.set(cells[i], k = number.size)
        tuft[i] = k
    }
    yield
    const mean = new Float64Array(row * number.size)
    for (let i = 0, first = 0; i < n; first += counts[i++]) {
        if (!(much[i] > 0)) continue
        const last = counts[i] - 1, o = row * tuft[i]
        for (let j = 0; j < PLACES; j++) {
            const at = j / (PLACES - 1) * last, a = Math.min(last - 1, Math.floor(at)), f = at - a
            for (let k = 0; k < 3; k++) mean[o + 3 * j + k] += p[3 * (first + a) + k] * (1 - f) + p[3 * (first + a + 1) + k] * f
        }
        mean[o + row - 1]++
    }
    yield
    for (let i = 0, first = 0; i < n; first += counts[i++]) {
        if (!(much[i] > 0)) continue
        const last = counts[i] - 1, o = row * tuft[i], many = mean[o + row - 1]
        for (let j = 1; j <= last; j++) {
            const t = j / last, at = t * (PLACES - 1), a = Math.min(PLACES - 2, Math.floor(at)), f = at - a, w = much[i] * t ** 1.2
            for (let k = 0; k < 3; k++) {
                const q = 3 * (first + j) + k
                p[q] += w * ((mean[o + 3 * a + k] * (1 - f) + mean[o + 3 * a + 3 + k] * f) / many - p[q])
            }
        }
    }
}
