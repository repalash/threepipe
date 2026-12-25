// Procedural pieces (threepipe's own): wood. Planks (boards side by side: walls, floors, doors, fences) and a
// timber frame (sill, posts, rails, plate and braces on a wall face). Pure functions of a box size, their parameters
// and a seed; the box is centred on the origin, X along the wall, Y up, Z out of the face (pieces-mesh.ts).

import type {MeshData} from './mesh.js'
import {affine, between, frontShift, PieceBuilder, pieceRandom, type V3, type PieceShape} from './pieces-mesh.js'

/** The parameters of `planks` (metres) */
export interface PlanksParams {
    /** the planks' length along X or Y (default Y: upright boards) */
    axis: 'x' | 'y'
    /** a plank's width (the count is the nearest that fits; the width then fills the box) */
    width: number
    /** the gap between planks */
    gap: number
    /** each plank's bevel radius and its segments (1: a chamfer) */
    bevel: number
    segments: number
    /** how far a plank may sit back from the face (up to) */
    jitterDepth: number
    /** how much shorter a plank may be at each end (up to) */
    jitterLength: number
    /** how far a plank's face may lean back along its length (up to, at its far end) */
    jitterTilt: number
    /** a board behind the planks, closing the gaps: its thickness as a fraction of the depth (0: none) */
    backing: number
}

/**
 * Planks: boards side by side across the box, each its full length along `axis` (bar its jitter), its full depth from
 * the back; the jitter of each plank (sitting back, shorter ends, a lean) is random by the seed and made relative to
 * the least of the planks, so some plank still reaches each side of the box. A backing board behind closes the gaps.
 */
export function planks(size: V3, p: PlanksParams, seed: number, shape?: PieceShape): MeshData {
    const b = new PieceBuilder(shape)
    const rand = pieceRandom(seed)
    const along = p.axis === 'x' ? 0 : 1, across = 1 - along
    const lo: V3 = [-size[0] / 2, -size[1] / 2, -size[2] / 2], hi: V3 = [size[0] / 2, size[1] / 2, size[2] / 2]
    const span = size[across]
    let n = Math.max(1, Math.round((span + p.gap) / (p.width + p.gap)))
    let w = (span - (n - 1) * p.gap) / n
    if (!(w > 0)) {
        n = 1
        w = span
    }
    const gap = n > 1 ? (span - n * w) / (n - 1) : 0
    const parts = Array.from({length: n}, () => ({
        back: rand() * p.jitterDepth, start: rand() * p.jitterLength, end: rand() * p.jitterLength,
        tilt: rand() * p.jitterTilt, flip: rand() < 0.5, uv: [between(rand, 0, 3), between(rand, 0, 3)] as [number, number],
    }))
    // relative to the least: some plank reaches the face, and each end
    for (const k of ['back', 'start', 'end'] as const) {
        const least = Math.min(...parts.map(q => q[k]))
        for (const q of parts) q[k] -= least
    }
    // the plank on the face does not lean (a lean starts at the plank's end, past its bevel: it would not reach)
    for (const q of parts) if (q.back === 0) q.tilt = 0
    const depth = size[2]
    // the jitter stays inside the plank's own depth (a thin plank leans and sits back less)
    const room = depth * 0.45
    parts.forEach((q, i) => {
        const min: V3 = [...lo], max: V3 = [...hi]
        min[across] = lo[across] + i * (w + gap)
        max[across] = i === n - 1 ? hi[across] : min[across] + w
        min[along] = lo[along] + Math.min(q.start, size[along] * 0.2)
        max[along] = hi[along] - Math.min(q.end, size[along] * 0.2)
        max[2] = hi[2] - Math.min(q.back, room)
        // a lean back along the plank: 0 at one end, all of it at the other (the face stays a plane)
        const t = Math.min(q.tilt, room - Math.min(q.back, room))
        const len = max[along] - min[along]
        const slope = (q.flip ? 1 : -1) * t / len
        const at0 = q.flip ? -t - slope * min[along] : -slope * min[along]
        const deform = t > 0 ? frontShift(min[2], max[2], at0, along === 0 ? slope : 0, along === 1 ? slope : 0) : undefined
        b.addBox(min, max, {radius: p.bevel, segments: p.segments, grain: along, uvOffset: q.uv, deform})
    })
    if (p.backing > 0 && n > 1 && gap > 0) {
        const thick = Math.min(p.backing, 1) * depth
        b.addBox(lo, [hi[0], hi[1], lo[2] + thick], {grain: along})
    }
    return b.finish()
}

/** The parameters of `frame` (metres) */
export interface FrameParams {
    /** a post's width */
    post: number
    /** the height of the sill, the plate and the rails */
    beam: number
    /** the bays' width it aims for (the count is the nearest; the posts are then even) */
    spacing: number
    /** the rails across each bay, evenly between the sill and the plate */
    rails: number
    /** which bays have a diagonal brace: the two end bays, none, every bay, or a cross in every bay */
    braces: 'ends' | 'none' | 'all' | 'cross'
    /** a brace's width */
    brace: number
    /** each timber's bevel radius and its segments */
    bevel: number
    segments: number
    /** 1: a sill along the bottom, a plate along the top; 0: posts the full height */
    sill: number
    plate: number
    /** 1: posts at the ends and between the bays; 0: none (braces or rails alone, a bay's infill of a wall framed apart) */
    posts: number
    /** which way the braces lean: toward the nearer end of the frame (`out`), or all to the left or the right */
    lean: 'out' | 'left' | 'right'
    /** how far a timber may sit back from the face (up to) */
    jitter: number
}

/**
 * A timber frame: a sill and a plate the full width, posts between them at both ends and evenly between (bays near
 * `spacing`; or no posts), rails across each bay, and braces: a diagonal from a bay's bottom corner to its top corner
 * below the first rail, leaning toward the nearer end (or `lean`'s side; `cross` adds the other diagonal, set back).
 * A brace is a box sheared into the bay, its ends cut level with the sill and the rail. Each timber sits back from
 * the face by a random amount (relative to the least: a timber is on the face).
 */
export function frame(size: V3, p: FrameParams, seed: number, shape?: PieceShape): MeshData {
    const b = new PieceBuilder(shape)
    const rand = pieceRandom(seed)
    const [sx, sy, sz] = size
    const x0 = -sx / 2, x1 = sx / 2, y0 = -sy / 2, y1 = sy / 2, zb = -sz / 2, zf = sz / 2
    const post = p.posts ? Math.min(p.post, sx / 2) : 0
    const beam = Math.min(p.beam, sy / 4)
    const yb = p.sill ? y0 + beam : y0, yt = p.plate ? y1 - beam : y1
    const bays = Math.max(1, Math.round((sx - post) / p.spacing))
    const step = (sx - post) / bays
    const timbers: {min: V3, max: V3, grain: number, deform?: ReturnType<typeof affine>, back?: number}[] = []
    if (p.sill) timbers.push({min: [x0, y0, zb], max: [x1, yb, zf], grain: 0})
    if (p.plate) timbers.push({min: [x0, yt, zb], max: [x1, y1, zf], grain: 0})
    const posts: number[] = []
    for (let k = 0; k <= bays; k++) posts.push(x0 + k * step)
    if (p.posts) for (const x of posts) timbers.push({min: [x, yb, zb], max: [x + post, yt, zf], grain: 1})
    // the rails' bottoms, evenly between the sill and the plate
    const rails = Math.max(0, Math.round(p.rails))
    const railYs: number[] = []
    for (let r = 1; r <= rails; r++) railYs.push(yb + (yt - yb) * r / (rails + 1) - beam / 2)
    for (let k = 0; k < bays; k++) {
        const xl = posts[k] + post, xr = posts[k + 1]
        if (xr - xl <= 0) continue
        for (const y of railYs) timbers.push({min: [xl, y, zb], max: [xr, y + beam, zf], grain: 0})
        const braced = p.braces === 'all' || p.braces === 'cross' || (p.braces === 'ends' && (k === 0 || k === bays - 1))
        if (!braced) continue
        // the brace's bay: from the sill up to the first rail (or the plate)
        const top = railYs.length ? railYs[0] : yt
        const height = top - yb, width = xr - xl
        if (height <= 0) continue
        // its horizontal width for the perpendicular width `brace`, at most the bay's
        const wb = Math.min(width * 0.5, p.brace * Math.hypot(width, height) / height)
        // leaning toward the nearer end of the wall: low at the bay's inner side, high at its outer
        const towardLeft = p.lean === 'left' || (p.lean === 'out' && (xl + xr) / 2 <= 0)
        const diagonals = p.braces === 'cross' ? [towardLeft, !towardLeft] : [towardLeft]
        diagonals.forEach((left, d) => {
            // x at the bottom and at the top of the brace's left edge
            const xBottom = left ? xr - wb : xl, xTop = left ? xl : xr - wb
            // a box [0, wb] × [yb, top] sheared: x′ = x + xBottom + (y − yb) · k
            const k2 = (xTop - xBottom) / height
            const deform = affine([[1, k2, 0], [0, 1, 0], [0, 0, 1]], [xBottom - k2 * yb, 0, 0])
            timbers.push({min: [0, yb, zb], max: [wb, top, zf], grain: 1, deform, back: d === 0 ? 0.006 : 0.012})
        })
    }
    // each timber's set-back (the braces' more), relative to the least: a timber is on the face
    const backs = timbers.map(t => rand() * p.jitter + (t.back ?? 0))
    const least = Math.min(...backs)
    timbers.forEach((t, i) => {
        const back = Math.min(backs[i] - least, sz * 0.4)
        const max: V3 = [t.max[0], t.max[1], t.max[2] - back]
        b.addBox(t.min, max, {radius: p.bevel, segments: p.segments, grain: t.grain, uvOffset: [between(rand, 0, 3), between(rand, 0, 3)], deform: t.deform})
    })
    return b.finish()
}
