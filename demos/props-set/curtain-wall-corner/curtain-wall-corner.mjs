/**
 * curtain-wall-corner: a 90° turn of the curtain wall without a tower (medieval-set.spec.md 1.2). The wall section
 * turned through a right angle: arms reach x = +4 and z = -4 from the crossing of the centre lines (as a tower's stubs
 * do, so the corner takes a tower's place in any layout); the outer corner is at (-1, +1). The outside is +z on the
 * x-arm and -x on the z-arm (a straight piece turned three quarter turns about y fits the z-arm). Each outer face is
 * 5.0 m from the corner to the arm's end: half a crenel at the end, a merlon, a crenel, and an L-shaped corner merlon
 * whose faces are 1.55 m.
 */
import {MM} from '../lib.mjs'
import {T, WALK, MERLON_H, PITCH, MERLON, CRENEL, PARAPET, BATTER, BATTER_H, CORBEL, SLAB, wallSection, corbelSection, loopCutter, PUTLOG, restsOn} from '../castle/kit.mjs'

const A = 4.0, o = T / 2 // arm ends (a tower's footprint edge); half the wall
export const meta = {id: 'curtain-wall-corner', label: 'Curtain wall corner (90°)', originPart: 'core', lods: [0, 1]}

export function build(b) {
    const lod = b.lod, zIn = o - PARAPET
    // the body: each arm's section run past the corner, then trimmed by the other arm's battered outer face
    const sec = wallSection() // [z, y] for the x-arm (outside +z)
    b.prismX('body', 'stone', sec, -o - BATTER, A)
    b.smooth.set('body', 5) // flat masonry: the batter's break stays crisp
    b.prismZ('arm-z', null, sec.map(([z, y]) => [-z, y]), -A, o + BATTER) // [x, y]: the z-arm's outside is -x
    b.run({op: 'boolean', object: 'body', with: 'arm-z', operation: 'UNION'})
    // trims: the half-spaces inside each outer battered face (big prisms of the face's line)
    const far = A + 1
    b.prismZ('trim-x', null, [[-o - BATTER, 0], [far, 0], [far, WALK + 1], [-o, WALK + 1], [-o, BATTER_H]], -far, far)
    b.prismX('trim-z', null, [[o + BATTER, 0], [-far, 0], [-far, WALK + 1], [o, WALK + 1], [o, BATTER_H]], -far, far)
    b.run({op: 'boolean', object: 'body', with: 'trim-x', operation: 'INTERSECT'})
    b.run({op: 'boolean', object: 'body', with: 'trim-z', operation: 'INTERSECT'})
    b.run({op: 'rename', object: 'body', name: 'body'})
    // putlog holes on the arms' faces (LOD 0)
    if (lod === 0) {
        const cut = [], h = PUTLOG.size / 2
        for (const y of [1.5, 3.0, 4.5, 6.0]) {
            for (const [x, zf, s] of [[2.5, o, 1], [2.5, -o, -1]]) if (!(s > 0 && y < BATTER_H + 0.2)) { const n = `putlog-x${cut.length}`; b.box(n, null, [x - h, y - h, s > 0 ? zf - PUTLOG.depth : zf - 0.01], [x + h, y + h, s > 0 ? zf + 0.01 : zf + PUTLOG.depth]); cut.push(n) }
            for (const [z, xf, s] of [[-2.5, -o, -1], [-2.5, o, 1]]) if (!(s < 0 && y < BATTER_H + 0.2)) { const n = `putlog-z${cut.length}`; b.box(n, null, [s < 0 ? xf - 0.01 : xf - PUTLOG.depth, y - h, z - h], [s < 0 ? xf + PUTLOG.depth : xf + 0.01, y + h, z + h]); cut.push(n) }
        }
        b.cut('body', cut)
    }
    // the core: the 2 x 2 m crossing, a thin marker inside the body that places the piece (its origin part)
    b.box('core', 'stone', [-o + 0.5, WALK - 0.01, -o + 0.5], [o - 0.5, WALK, o - 0.5])
    b.allowOverlap('core', 'body', 'a 10 mm tile set into the walk at the crossing of the centre lines (the setting-out mark)')
    // corbels and slabs on the inner faces (z = -1 on the x-arm, x = +1 on the z-arm), meeting at the inner corner
    const cs = corbelSection()
    b.prismX('corbel-x', 'stone', cs, 3.25 - 0.15, 3.25 + 0.15)
    b.prismX('corbel-x2', 'stone', cs, 1.75 - 0.15, 1.75 + 0.15)
    b.prismZ('corbel-z', 'stone', cs.map(([z, y]) => [-z, y]), -3.25 - 0.15, -3.25 + 0.15)
    b.prismZ('corbel-z2', 'stone', cs.map(([z, y]) => [-z, y]), -1.75 - 0.15, -1.75 + 0.15)
    b.prismX('corbel-c', 'stone', cs, o - 0.15 + CORBEL / 2, o + 0.15 + CORBEL / 2) // under the slabs' meeting
    b.box('slab-x', 'stone', [o, WALK - SLAB, -o - CORBEL], [A, WALK, -o])
    b.box('slab-z', 'stone', [o, WALK - SLAB, -A], [o + CORBEL, WALK, -o - CORBEL])
    // the body is an L: its box holds the corbels and slabs, so they are checked by real intersections and rests
    for (const n of ['corbel-x', 'corbel-x2', 'corbel-z', 'corbel-z2', 'corbel-c', 'slab-x', 'slab-z']) b.touches(n, 'body', 'set against the inner face')
    restsOn(b, 'corbel-x', 'body', [0, 0, 1]); restsOn(b, 'corbel-z', 'body', [-1, 0, 0]); restsOn(b, 'corbel-x2', 'body', [0, 0, 1]); restsOn(b, 'corbel-z2', 'body', [-1, 0, 0]); restsOn(b, 'corbel-c', 'body', [0, 0, 1])
    b.contact('slab-x', 'corbel-x'); b.contact('slab-z', 'corbel-z'); b.contact('slab-x', 'corbel-x2'); b.contact('slab-z', 'corbel-z2'); b.contact('slab-x', 'corbel-c')
    b.touches('corbel-c', 'slab-z', 'the corner corbel stands beside the z-arm slab')
    b.contact('slab-x', 'slab-z', 'z')
    // the parapet: x-arm along +z face from x = -1 to 3, z-arm along -x face from z = +1 to -3
    const r = {round: 7 * MM}
    const MC = A - CRENEL / 2 - MERLON - CRENEL // the merlon's inner end, 0.55: the corner merlon runs from there to the corner
    const ex = [[A - CRENEL / 2, A], [MC, MC + CRENEL]] // breasts on the x-arm
    ex.forEach(([a, c], k) => { b.box(`breast-x${k}`, 'stone', [a, WALK, zIn], [c, WALK + 1, o], r); b.contact(`breast-x${k}`, 'body') })
    ex.forEach(([a, c], k) => { b.box(`breast-z${k}`, 'stone', [-o, WALK, -c], [-zIn, WALK + 1, -a], r); b.contact(`breast-z${k}`, 'body') })
    b.box('merlon-x', 'stone', [MC + CRENEL, WALK, zIn], [MC + CRENEL + MERLON, WALK + MERLON_H, o], r)
    b.box('merlon-z', 'stone', [-o, WALK, -MC - CRENEL - MERLON], [-zIn, WALK + MERLON_H, -MC - CRENEL], r)
    b.contact('merlon-x', 'body'); b.contact('merlon-z', 'body')
    { // loops at both levels (2-3 px at the LOD 1 distance)
        const lx = loopCutter(b, 'merlon-x-loop', MC + CRENEL + MERLON / 2, 'low', o, zIn)
        b.cut('merlon-x', ['merlon-x-loop'])
        b.opening('loop in merlon-x (low)', 'merlon-x', [lx.x0, lx.y0, lx.z0], [lx.x1, lx.y1, lx.z1], 'z')
        // the z-arm's loop: built along x at -c and turned -90° about y, which takes (x, z) to (-z, x): outside -x
        const lz = loopCutter(b, 'merlon-z-loop', -(MC + CRENEL + MERLON / 2), 'high', o, zIn)
        b.run({op: 'transform', object: 'merlon-z-loop', angle: -Math.PI / 2, axis: 'y', pivot: [0, 0, 0]})
        b.cut('merlon-z', ['merlon-z-loop'])
        b.opening('loop in merlon-z (high)', 'merlon-z', [-lz.z1, lz.y0, lz.x0], [-lz.z0, lz.y1, lz.x1], 'x')
    }
    // the corner merlon: an L, 0.55 m along each outer face from the outer corner
    const c0 = MC
    b.prismY('merlon-corner', 'stone', [[-o, o], [c0, o], [c0, zIn], [-zIn, zIn], [-zIn, -c0], [-o, -c0]], WALK, WALK + MERLON_H)
    b.contact('merlon-corner', 'body')
    b.envelope([o + BATTER + A, WALK + MERLON_H, o + BATTER + A], 1 * MM)
    b.landmark('x-arm ends at x = 4.0', 'slab-x', 'max', 'x', A)
    b.landmark('z-arm ends at z = -4.0', 'slab-z', 'min', 'z', -A)
    b.landmark('wall-walk at 7.0 m', 'slab-x', 'max', 'y', WALK)
    b.landmark('merlon tops at 9.0 m', 'merlon-corner', 'max', 'y', WALK + MERLON_H)
    b.landmark('crenel at the corner 0.9 m (x-arm)', 'breast-x1', 'size', 'x', CRENEL)
    b.landmark('crenel at the corner 0.9 m (z-arm)', 'breast-z1', 'size', 'z', CRENEL)
    b.landmark('corner merlon face 1.55 m', 'merlon-corner', 'size', 'x', MC + o)
    b.budget([1200, 600][lod])
    return b
}
