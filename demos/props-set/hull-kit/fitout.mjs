/**
 * hull-kit/fitout.mjs: decks, soles and coamings fitted inside a lofted hull (metres, the model frame of haer.mjs's
 * context). Each is made the way it fits a real hull: a slab larger than the boat, cut by the kernel to the inside of the
 * planking (so its edge is the planking's own inner skin), then its openings cut out.
 */
import {MM, IN} from '../lib.mjs'
import {sectionAt, atHeight, innerSolid} from './hull-kit.mjs'
import {grid, outward, prism, importMesh} from './mesh.mjs'

/** the sheer's height and the inner skin's half-breadth along the shell (z in metres) */
export function hullFns(ctx) {
    const top = ctx.shellRows.at(-1), colZ = ctx.colZ
    const sheerY = z => { let k = colZ.findIndex(v => v <= z); if (k <= 0) k = 1; if (k < 0) k = colZ.length - 1; const a = top[k - 1], c = top[k]; const f = (z - a[2]) / ((c[2] - a[2]) || 1e-9); return a[1] + (c[1] - a[1]) * Math.max(0, Math.min(1, f)) }
    const innerHB = (z, y) => { const p = atHeight(sectionAt(ctx.port.inner, z), y); return p ? p.x : 0 }
    return {sheerY, innerHB}
}

/** a slab over the shell's columns `zs` (m), across `xs` (m), its top at topF(z, x), `thick` deep: a closed mesh */
export function slabMesh(zs, xs, topF, thick) {
    return outward(grid(zs.map(z => [...xs.map(x => [x, topF(z, x), z]), ...[...xs].reverse().map(x => [x, topF(z, x) - thick, z])]), {closed: true, capStart: true, capEnd: true}))
}

/** the opening of a cockpit in plan from half-widths: [[z (m), half-width (m)]] (z either way) -> a vertical prism cutter */
export function openingCutter(pts, y0 = -3, y1 = 3) {
    const poly = [...pts.map(([z, x]) => [x, z]), ...[...pts].reverse().map(([z, x]) => [-x, z])]
    return prism(poly, [0, y0, 0], [1, 0, 0], [0, 0, 1], [0, y1 - y0, 0])
}

/** the inner skin taken in by d (both sides; its top raised by `raise` so a difference leaves only a rim) */
export function insetInner(ctx, d, raise = 0) {
    const I = ctx.port.inner
    const r = I.map((row, i) => row.map((p, k) => { const a = I[Math.max(0, i - 1)][k], c = I[Math.min(I.length - 1, i + 1)][k], tx = c[0] - a[0], ty = c[1] - a[1], l = Math.hypot(tx, ty) || 1; return [Math.max(0.005, p[0] - ty / l * d), p[1] + tx / l * d, p[2]] }))
    if (raise) r.at(-1).forEach(p => { p[1] += raise })
    return innerSolid(r)
}

/** a coaming along one side of an opening: from z0 to z1 (feet, via zf -> metres), on topF, 1 in thick, h high */
export function coamingSide(zfs, zm, hwOf, topF, side, h = 5 * IN, t = 1 * IN) {
    const rings = zfs.map(zf => { const z = zm(zf), x = hwOf(zf), yb = topF(z, x + t / 2); return [[side * x, yb, z], [side * (x + t), yb, z], [side * (x + t), yb + h, z], [side * x, yb + h, z]] })
    return outward(grid(rings, {closed: true, capStart: true, capEnd: true}))
}

/** the deck: the slab cut to the inside of the planking, less the openings (cutter meshes) */
export function makeDeck(b, ctx, {name = 'deck', slot, zs, xs, topF, thick, cutters = []}) {
    importMesh(b, '__inner-deck', null, innerSolid(ctx.port.inner))
    importMesh(b, name, slot, slabMesh(zs, xs, topF, thick), {smooth: 30})
    b.run({op: 'boolean', object: name, with: '__inner-deck', operation: 'INTERSECT'})
    cutters.forEach((m, i) => importMesh(b, `__cut-${name}-${i}`, null, m))
    if (cutters.length) b.cut(name, cutters.map((_, i) => `__cut-${name}-${i}`))
}
export {MM, IN}
