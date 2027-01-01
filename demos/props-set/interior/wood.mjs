/**
 * Solid-wood furniture parts (interior-set.spec.md 1.8, 1.9, 1.11): a hexahedron from eight corners (a tapered leg, a
 * rail whose end faces lie on a tapered or slanted neighbour, a stretcher), made as a cube whose vertices are moved
 * (`vertices`), so neighbouring faces meet exactly; a leg tapered on its inner faces below a straight block.
 */
import {MM} from '../lib.mjs'

/**
 * A hexahedron: `P(bx, by, bz)` gives the corner for the cube corner with bits bx, by, bz (0 low, 1 high on each
 * axis); keep the low and high corners on their sides so it does not turn inside out. The kernel's cube numbers its
 * corners 4 bx + 2 by + bz (measured: primitive cube, inspect).
 */
export function hexa(b, name, slot, P) {
    b.run({op: 'primitive', type: 'cube', name, size: 1, position: [0, 0, 0]})
    const verts = []
    for (const bx of [0, 1]) for (const by of [0, 1]) for (const bz of [0, 1]) verts.push([4 * bx + 2 * by + bz, ...P(bx, by, bz)])
    b.run({op: 'vertices', object: name, verts})
    return b.add(name, slot)
}

/** a box as a hexahedron from min and max, x of its low and high faces given per height by fx(y) (for slanted ends) */
export const lerp = (a, c, t) => a + (c - a) * t

/**
 * A leg at the corner (sx, sz) = (+-1, +-1) whose outer faces are the planes x = sx X and z = sz Z: `w0` square from
 * y = yb up to the block, tapering on its two inner faces to `w1` at the foot (y = y0); a straight `w0` block from yb
 * to y1. Returns the name; `innerAt(y)` gives the inner faces' distance in from the outer ones at a height.
 */
export function cornerLeg(b, name, slot, {X, Z, sx, sz, y0, yb, y1, w0, w1}) {
    const w = y => y >= yb ? w0 : lerp(w1, w0, (y - y0) / (yb - y0))
    const side = (bit, s, O, ww) => { const o = s * O, i = s * (O - ww); return bit ? Math.max(o, i) : Math.min(o, i) }
    hexa(b, name, slot, (bx, by, bz) => { const y = by ? yb : y0; return [side(bx, sx, X, w(y)), y, side(bz, sz, Z, w(y))] })
    const blk = `${name}-block`
    b.box(blk, null, [Math.min(sx * X, sx * (X - w0)), yb, Math.min(sz * Z, sz * (Z - w0))], [Math.max(sx * X, sx * (X - w0)), y1, Math.max(sz * Z, sz * (Z - w0))])
    b.run({op: 'boolean', object: name, with: blk, operation: 'UNION'})
    return {name, inner: w}
}
