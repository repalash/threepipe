// Procedural pieces (threepipe's own): stone courses (walls, plinths, towers, chimneys). A pure function of a box
// size, its parameters and a seed; the box is centred on the origin, X along the wall, Y up, Z out of the face.

import type {MeshData} from './mesh.js'
import {between, PieceBuilder, pieceRandom, type V3, type PieceShape} from './pieces-mesh.js'

/** The parameters of `stones` (metres) */
export interface StonesParams {
    /** a course's height (the count is the nearest that fits; the courses then fill the height) */
    course: number
    /** a stone's length, from … to */
    lengthMin: number
    lengthMax: number
    /** the mortar joint between stones */
    gap: number
    /** each stone's bevel radius and its segments */
    bevel: number
    segments: number
    /** how far a stone may sit back from the face, and its sides shrink into the joints (up to) */
    jitter: number
    /** how far the mortar behind the stones is set back from the face */
    mortar: number
}

/**
 * Stone courses: rows of stones of random lengths (scaled so each row fills the width; the first stone of a row a
 * random part of one, so the joints do not line up), each a bevelled box through the depth, joints of `gap` between
 * them, and the mortar: a block behind the stones whose face is set back by `mortar`. The stones at the box's sides
 * reach them; the random set-back is relative to the least (a stone is on the face).
 */
export function stones(size: V3, p: StonesParams, seed: number, shape?: PieceShape): MeshData {
    const b = new PieceBuilder(shape)
    const rand = pieceRandom(seed)
    const [sx, sy, sz] = size
    const x0 = -sx / 2, y0 = -sy / 2, zb = -sz / 2, zf = sz / 2
    const courses = Math.max(1, Math.round(sy / p.course))
    const h = sy / courses
    const lmin = Math.min(p.lengthMin, p.lengthMax), lmax = Math.max(p.lengthMin, p.lengthMax)
    const parts: {min: V3, max: V3, back: number}[] = []
    for (let c = 0; c < courses; c++) {
        const lengths: number[] = [between(rand, lmin, lmax) * between(rand, 0.35, 1)]
        let sum = lengths[0]
        while (sum < sx) {
            const l = between(rand, lmin, lmax)
            lengths.push(l)
            sum += l
        }
        // the row fills the width: the stones scaled to it (a short last stone merges into the one before)
        if (lengths.length > 1 && lengths[lengths.length - 1] - (sum - sx) < lmin * 0.4) {
            const last = lengths.pop()!
            sum -= last
        }
        const scale = sx / sum
        const ya = y0 + c * h, yz = c === courses - 1 ? sy / 2 : ya + h
        let x = x0
        lengths.forEach((l, i) => {
            const xe = i === lengths.length - 1 ? sx / 2 : x + l * scale
            // the joints: half a gap on each inner side, and a random shrink into them; none at the box's sides
            const shrink = () => rand() * p.jitter * 0.5
            const min: V3 = [i === 0 ? x : x + p.gap / 2 + shrink(), c === 0 ? ya : ya + p.gap / 2 + shrink(), zb]
            const max: V3 = [i === lengths.length - 1 ? xe : xe - p.gap / 2 - shrink(), c === courses - 1 ? yz : yz - p.gap / 2 - shrink(), zf]
            parts.push({min, max, back: rand() * p.jitter})
            x = xe
        })
    }
    const least = Math.min(...parts.map(q => q.back))
    for (const q of parts) {
        q.max[2] = zf - Math.min(q.back - least, sz * 0.4)
        if (q.max[0] > q.min[0] && q.max[1] > q.min[1]) {
            // its back is behind the mortar (without joints, the stones are the back)
            b.addBox(q.min, q.max, {radius: p.bevel, segments: p.segments, grain: 0, uvOffset: [between(rand, 0, 4), between(rand, 0, 4)], skip: p.gap > 0 ? ['-z'] : []})
        }
    }
    // the mortar behind, its face set back (no thinner than a tenth of the depth); the box's back is the mortar's
    if (p.gap > 0) b.addBox([x0, y0, zb], [sx / 2, sy / 2, Math.max(zb + sz * 0.1, zf - p.mortar)])
    return b.finish()
}
