// Procedural pieces (threepipe's own): roof coverings on a slope face. Roof tiles (overlapping rows) and thatch
// (layered bundles with a ragged lower edge). Pure functions of a box size, their parameters and a seed; the box is
// centred on the origin, X along the eave, Y up the slope (from the eave to the ridge), Z out of the roof.
//
// A row lies on the row below: its lower end lifted by its thickness, its upper end on the deck, under the next
// row. Behind the rows, a deck fills the rest of the depth (the roof's body, closing the gaps).

import type {MeshData} from './mesh.js'
import {affine, between, composeDeforms, PieceBuilder, pieceRandom, smoothDeform, type V3, type PieceShape} from './pieces-mesh.js'

/** The rows of a covering on a slope of length `sy`: each row's bottom, and the rows' length */
function rowsOf(sy: number, length: number, exposed: number): {bottoms: number[], length: number} {
    const len = Math.min(length, sy)
    const n = len >= sy ? 1 : Math.max(2, Math.ceil((sy - len) / exposed) + 1)
    const step = n > 1 ? (sy - len) / (n - 1) : 0
    return {bottoms: Array.from({length: n}, (_, r) => -sy / 2 + r * step), length: len}
}

/** A lift that is `lift` at a row's lower end (y = y0) and 0 at its upper end: z′ = z + lift · (1 − (y − y0) / len) */
function lifted(y0: number, len: number, lift: number) {
    const k = -lift / len
    return affine([[1, 0, 0], [0, 1, 0], [0, k, 1]], [0, 0, lift - k * y0])
}

/** The parameters of `tiles` (metres) */
export interface TilesParams {
    /** a tile's width along the eave, and its length up the slope */
    width: number
    length: number
    /** how much of a tile the row above covers (a fraction) */
    overlap: number
    thickness: number
    /** the gap between tiles in a row */
    gap: number
    bevel: number
    segments: number
    /** how much a tile may sit back, and be shorter at its lower end (up to) */
    jitter: number
}

/**
 * Roof tiles: rows up the slope, each `length` long, a row's exposed part `length · (1 − overlap)` (evened so the
 * top row ends at the ridge), the tiles of a row side by side (`width`, evened to fill the eave; every other row
 * shifted half a tile, its end tiles halves), each a thin bevelled slab lying on the row below. Each tile may sit
 * back and be shorter at its lower end, at random, relative to the least.
 */
export function tiles(size: V3, p: TilesParams, seed: number, shape?: PieceShape): MeshData {
    const b = new PieceBuilder(shape)
    const rand = pieceRandom(seed)
    const [sx, sy, sz] = size
    const zb = -sz / 2, zf = sz / 2
    const t = Math.min(p.thickness, sz / 3), lift = t
    const {bottoms, length} = rowsOf(sy, p.length, p.length * (1 - Math.min(Math.max(p.overlap, 0), 0.9)))
    const parts: {min: V3, max: V3, y0: number, back: number, short: number, row: number}[] = []
    bottoms.forEach((y0, r) => {
        // the row's columns by its width on the face (a hip's triangle narrows: fewer tiles up it, each a tile's width)
        const cols = Math.max(1, Math.round((shape ? shape.widthAt(y0 + length / 2) : sx) / p.width))
        const w = sx / cols
        const shift = r % 2 ? w / 2 : 0
        for (let k = -1; k <= cols; k++) {
            let xa = -sx / 2 + k * w + shift, xe = xa + w
            xa = Math.max(xa, -sx / 2)
            xe = Math.min(xe, sx / 2)
            if (xe - xa < w * 0.2 && !(xa === -sx / 2 || xe === sx / 2)) continue
            if (xe <= xa) continue
            const min: V3 = [xa === -sx / 2 ? xa : xa + p.gap / 2, y0, zf - lift - t]
            const max: V3 = [xe === sx / 2 ? xe : xe - p.gap / 2, r === bottoms.length - 1 ? sy / 2 : y0 + length, zf - lift]
            parts.push({min, max, y0, back: rand() * p.jitter, short: rand() * p.jitter * 2, row: r})
        }
    })
    const least = Math.min(...parts.map(q => q.back))
    const leastShort = Math.min(...parts.filter(q => q.row === 0).map(q => q.short))
    for (const q of parts) {
        const back = Math.min(q.back - least, t * 0.5)
        const short = Math.min(q.row === 0 ? q.short - leastShort : q.short, length * 0.2)
        const min: V3 = [q.min[0], q.min[1] + short, q.min[2] - back], max: V3 = [q.max[0], q.max[1], q.max[2] - back]
        if (max[0] - min[0] <= 0) continue
        // its back lies on the deck, its top end under the next row
        b.addBox(min, max, {
            radius: p.bevel, segments: p.segments, grain: 1, uvOffset: [between(rand, 0, 4), between(rand, 0, 4)],
            deform: lifted(min[1], max[1] - min[1], lift), skip: q.row === bottoms.length - 1 ? ['-z'] : ['-z', '+y'],
        })
    }
    // the deck behind the tiles
    b.addBox([-sx / 2, -sy / 2, zb], [sx / 2, sy / 2, zf - lift - t], {grain: 1})
    return b.finish()
}

/** The parameters of `thatch` (metres) */
export interface ThatchParams {
    /** a layer's exposed part up the slope, and a layer's length */
    layer: number
    length: number
    thickness: number
    /** how much a layer's lower edge may waver up (up to): the ragged edge */
    ragged: number
    /** how far a layer's lower end stands off the one below (a fraction of its thickness: small, a slight layering) */
    lift: number
    /** the eave's layer, thicker by this factor (its round nose) */
    eave: number
    /** liggers: rods binding the thatch across the slope near the ridge (a bound top, as a thatcher pins it), how many */
    binding?: number
    /** how far down from the ridge the liggers go (a fraction of the slope) */
    bindingZone?: number
    /** the waver's wavelength along the eave */
    wave: number
    bevel: number
    segments: number
}

/** The shortest wavelength of `waver`, as a fraction of `wave` */
const SHORTEST_WAVE = 0.55 * 0.85

/** A smooth waver in [0, 1] along x: two sines of random phases, wavelengths about `wave` and about half of it */
function waver(rand: () => number, wave: number): (x: number) => number {
    const terms = [1, 0.55].map(f => ({k: Math.PI * 2 / (wave * f * between(rand, 0.85, 1.2)), phase: between(rand, 0, Math.PI * 2)}))
    const amp = terms.length
    return x => (amp + terms.reduce((sum, t) => sum + Math.sin(t.k * x + t.phase), 0)) / (2 * amp)
}

/**
 * Thatch: one mass with a soft, slight layering. Layers up the slope (`layer` apart, evened to end at the ridge), each
 * one strip the full width of the eave with round-bevelled edges, its lower end standing off the layer below by only
 * `lift` of its thickness; its lower edge wavers up by up to `ragged` (smooth noise along the eave, a deform of the
 * strip's lower part, its normals exact). The eave's layer is `eave` times thicker, its nose round. The texture runs on
 * across the layers (no offset between them: a mass, not bands). The lowest layer's waver is relative to its least (it
 * reaches the eave). Behind the layers, a deck. On a triangle or trapezoid face the strips follow its outline.
 */
export function thatch(size: V3, p: ThatchParams, seed: number, shape?: PieceShape): MeshData {
    const b = new PieceBuilder(shape)
    const rand = pieceRandom(seed)
    const [sx, sy, sz] = size
    const zb = -sz / 2, zf = sz / 2
    const t = Math.min(p.thickness, sz / 3), lift = t * Math.min(Math.max(p.lift, 0), 1)
    // the eave's layer: thicker, as far as the depth allows
    const t0 = Math.max(t, Math.min(t * Math.max(p.eave, 1), sz - lift - sz * 0.02))
    const {bottoms, length} = rowsOf(sy, p.length, p.layer)
    const wave = Math.max(p.wave, 0.02)
    // the flat middle along the eave in parts of a sixth of the shortest wavelength: the mesh follows the waver's
    // curve closely enough for the curve's own normals (fewer parts would zigzag under them)
    const divisions: V3 = [Math.max(1, Math.ceil(sx / (wave * SHORTEST_WAVE / 6))), 1, 1]
    // the waver's height: at most a tenth of its wavelength (its slopes stay gentle: an edge, not teeth)
    bottoms.forEach((y0, r) => {
        const top = r === bottoms.length - 1 ? sy / 2 : y0 + length
        const len = top - y0
        const w = waver(rand, wave)
        // the lowest layer's waver starts at its least (sampled finely), so it reaches the eave
        let least = 0
        if (r === 0) {
            least = Infinity
            for (let i = 0; i <= 400; i++) least = Math.min(least, w(-sx / 2 + sx * i / 400))
        }
        const rise = (x: number) => Math.min(p.ragged, len * 0.4, wave * 0.1) * Math.max(0, w(x) - least) / (1 - least || 1)
        // the lower edge moves up by rise(x), fading to nothing at the layer's top: y′ = y + rise(x) · (top − y) / len
        const wavy = smoothDeform(q => [q[0], q[1] + rise(q[0]) * (top - q[1]) / len, q[2]])
        const thick = r === 0 ? t0 : t
        b.addBox([-sx / 2, y0, zf - lift - thick], [sx / 2, top, zf - lift], {
            radius: r === 0 ? Math.max(p.bevel, thick * 0.45) : p.bevel, segments: p.segments, grain: 1, divisions,
            deform: composeDeforms(wavy, lifted(y0, len, lift)), skip: r === bottoms.length - 1 ? ['-z'] : ['-z', '+y'],
        })
    })
    b.addBox([-sx / 2, -sy / 2, zb], [sx / 2, sy / 2, zf - lift - t], {grain: 1})
    // the liggers: round rods lying on the top layers across the slope (in the lift's room over the surface, inside
    // the piece's depth), evenly down the bound zone under the ridge, a little short of the ends
    const n = Math.max(0, Math.round(p.binding ?? 0))
    if (n) {
        const zone = Math.min(Math.max(p.bindingZone ?? 0.22, 0.05), 0.9) * sy, r = Math.min(0.026, Math.max(lift * 0.5, 0.012))
        for (let k = 0; k < n; k++) {
            const y = sy / 2 - zone * (k + 0.6) / n
            b.addBox([-sx / 2 + 0.04, y - r, zf - 2 * r], [sx / 2 - 0.04, y + r, zf], {radius: r * 0.95, segments: 2, grain: 1})
        }
    }
    return b.finish()
}
