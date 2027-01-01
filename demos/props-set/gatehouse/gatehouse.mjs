/**
 * gatehouse: a simple gatehouse of the castle kit (medieval-set.spec.md 1.4). A tower-sized block (7.0 m square over a
 * battered base 8.0 m at the ground, the tower's heights and parapet) with a gate passage through it along z: an outer
 * part under a two-centred (drop) arch 3.0 m wide and 4.0 m to the crown, the portcullis in grooves 1.0 m inside the
 * outer face, two oak door leaves closing against the rebate where the passage widens, and an inner part 3.5 m wide.
 * The portcullis rises through a slot into the walk-level chamber, where its windlass is. Stubs take the walls.
 * Params (poses): `portcullis` (m raised), `doors` (degrees open).
 */
import {MM} from '../lib.mjs'
import {WALK, PARAPET, SILL, MERLON_H, CRENEL, BATTER_H, TOWER_UP, SHAFT, FOOT, DOOR, LOOP, WALK_Z, stub, restsOn, probe, finishProbes} from '../castle/kit.mjs'
// the gatehouse stands in a straight run: its walls come in on -x and +x, both with their outside +z (the passage's outer end)

const TOP = WALK + TOWER_UP
const PW = 3.0, SPRING = 3.0, CROWN = 4.0 // the passage (chosen: a cart's way)
const IW = 3.5, IH = 4.3 // the inner passage behind the doors: wider (the leaves open flat into it) and higher
const ZP = SHAFT - 1.0 // the portcullis plane, 1.0 m inside the outer face
const ZD = 1.5 // the doors' plane: the back of the outer passage (the rebate)
const GROOVE = 0.15, GZ = 0.2 // groove depth and width
const PH = 4.4, RISE = 4.2 // the portcullis' height and its rise (its points then at 4.2, over the crown)
const LT = 0.1 // door leaf thickness

/**
 * The outer passage's section [x, y]: posts to the springing, then a segmental arch (one arc through the springing
 * points and the crown). With a rise of 1.0 m over a half span of 1.5 m a pointed two-centred arch cannot be drawn
 * (its centres would fall outside the opening); low gate passages use a segmental or a four-centred arch.
 */
export function archSection(n = 8, grow = 0) {
    const a = PW / 2 + grow, h = CROWN + grow - SPRING
    const R = (a * a + h * h) / (2 * h), yc = CROWN + grow - R, t0 = Math.atan2(SPRING - yc, a)
    const arc = []
    for (let i = 0; i <= 2 * n; i++) { const t = t0 + (Math.PI - 2 * t0) * i / (2 * n); arc.push([R * Math.cos(t), yc + R * Math.sin(t)]) }
    return [[-a, -0.01], [a, -0.01], ...arc]
}

export const meta = {id: 'gatehouse', label: 'Gatehouse (simple, with a portcullis)', originPart: 'parapet', colors: {'wood-raw': '#6f5d48'},
    poses: [{label: 'gate open (portcullis up, doors open)', params: {portcullis: RISE, doors: 90}}]}

export function build(b) {
    const lod = b.lod, walls = b.params.walls ?? ['-x', '+x']
    const up = b.params.portcullis ?? 0, open = b.params.doors ?? 0, posed = up || open
    // the block: the battered section along x, intersected with the same along z
    const sec = [[-FOOT, 0], [FOOT, 0], [SHAFT, BATTER_H], [SHAFT, TOP], [-SHAFT, TOP], [-SHAFT, BATTER_H]]
    b.prismX('block', 'stone', sec, -FOOT, FOOT)
    b.smooth.set('block', 5) // flat masonry: the batter's break stays crisp
    b.prismZ('block-z', null, sec, -FOOT, FOOT)
    b.run({op: 'boolean', object: 'block', with: 'block-z', operation: 'INTERSECT'})
    const cuts = []
    const cut = (n, mn, mx) => { b.box(n, null, mn, mx); cuts.push(n) }
    // the passage: the arched outer part to the doors' plane, the inner part wider and higher
    b.prismZ('pass-out', null, archSection(lod === 0 ? 8 : lod === 1 ? 5 : 3), ZD, FOOT + 0.1); cuts.push('pass-out')
    cut('pass-in', [-IW / 2, -0.01, -FOOT - 0.1], [IW / 2, IH, ZD])
    // the portcullis' grooves in the passage walls, up through the slot over the crown into the chamber
    cut('groove', [-PW / 2 - GROOVE, -0.01, ZP - GZ / 2], [PW / 2 + GROOVE, WALK + 0.01, ZP + GZ / 2])
    // the walk-level chamber (floor 7.0), the slot opening into it; a ledge for the platform deck at its top
    const CZ = [-2.0, 2.8]
    cut('chamber', [-2.0, WALK, CZ[0]], [2.0, TOP - 0.2, CZ[1]])
    cut('ledge', [-2.15, TOP - 0.2, CZ[0] - 0.15], [2.15, TOP + 0.01, CZ[1] + 0.15])
    // walk doors from the stubs into the chamber
    for (const side of walls) {
        const s = side[0] === '+' ? 1 : -1
        cut(`walkdoor${side}`, [s > 0 ? 1.9 : -SHAFT - 0.3, WALK, WALK_Z - DOOR.w / 2], [s > 0 ? SHAFT + 0.3 : -1.9, WALK + DOOR.h, WALK_Z + DOOR.w / 2])
    }
    b.cut('block', cuts)
    // the platform deck on its ledge, and the parapet
    b.box('platform', 'wood-raw', [-2.15 + 5 * MM, TOP - 0.2, CZ[0] - 0.15 + 5 * MM], [2.15 - 5 * MM, TOP, CZ[1] + 0.15 - 5 * MM])
    b.touches('platform', 'block', 'on its ledge'); restsOn(b, 'platform', 'block')
    b.box('parapet', 'stone', [-SHAFT, TOP, -SHAFT], [SHAFT, TOP + MERLON_H, SHAFT])
    b.box('parapet-in', null, [-SHAFT + PARAPET, TOP - 0.1, -SHAFT + PARAPET], [SHAFT - PARAPET, TOP + MERLON_H + 0.1, SHAFT - PARAPET])
    const pc = ['parapet-in']
    // each side: a corner merlon 1.3, a crenel 0.9, a merlon 2.6 with a loop, a crenel 0.9, a corner merlon 1.3
    for (let k = 0; k < 4; k++) {
        const q = k * Math.PI / 2, ux = Math.cos(q), uz = Math.sin(q) // the side's outward normal
        const along = (d, r) => [ux * r - uz * d, uz * r + ux * d]
        for (const d of [-1.75, 1.75]) {
            const n = `cren-${k}-${d}`
            b.prismY(n, null, [along(d - CRENEL / 2, SHAFT - PARAPET - 0.1), along(d + CRENEL / 2, SHAFT - PARAPET - 0.1), along(d + CRENEL / 2, SHAFT + 0.1), along(d - CRENEL / 2, SHAFT + 0.1)], TOP + SILL, TOP + MERLON_H + 0.1)
            pc.push(n)
        }
        if (lod === 0) {
            const s = LOOP.slit / 2, w = LOOP.splay / 2, y0 = TOP + (k % 2 ? LOOP.high : LOOP.low), n = `ploop-${k}`
            b.prismY(n, null, [along(-s, SHAFT + 0.05), along(s, SHAFT + 0.05), along(s, SHAFT - 0.15), along(w, SHAFT - PARAPET - 0.05), along(-w, SHAFT - PARAPET - 0.05), along(-s, SHAFT - 0.15)], y0, y0 + LOOP.len)
            pc.push(n)
        }
    }
    b.cut('parapet', pc)
    b.contact('parapet', 'block'); b.touches('platform', 'parapet', 'inside the ring')
    // the windlass in the chamber: a drum on two cheeks, behind the slot
    if (lod < 2) {
        b.box('cheek-l', 'wood-raw', [-1.75, WALK, 1.5], [-1.6, WALK + 1.2, 1.9])
        b.box('cheek-r', 'wood-raw', [1.6, WALK, 1.5], [1.75, WALK + 1.2, 1.9])
        b.cyl('drum', 'wood-raw', [-1.6, WALK + 1.0, 1.7], 0.18, 3.2, {axis: 'x', segments: [16, 10][lod]})
        restsOn(b, 'cheek-l', 'block'); restsOn(b, 'cheek-r', 'block')
        b.contact('drum', 'cheek-l', 'x'); b.contact('cheek-r', 'drum', 'x')
        for (const n of ['cheek-l', 'cheek-r', 'drum']) b.allowOverlap(n, 'block', 'inside the chamber (the block\'s box holds it)'), b.touches(n, 'block', 'on the chamber floor')
    }
    // the portcullis: an oak lattice of two layers (verticals outside, horizontals behind) pinned where they cross, the
    // verticals tenoned into a head beam that spans both layers; the points iron-shod, in the grooves. Each timber is its
    // own part (as built), touching the others face to face, all attached to the head beam ('portcullis')
    const NV = [11, 11, 6][lod], NH = [8, 8, 4][lod], BAR = 0.12, PX = PW / 2 + BAR // into the grooves, 30 mm clear
    const HEAD = 0.12, bars = []
    b.box('portcullis', 'wood-raw', [-PX, PH - HEAD, ZP - 0.08], [PX, PH, ZP + 0.08]) // the head beam, both layers
    for (let i = 0; i < NV; i++) {
        const x = -PX + BAR / 2 + i * (2 * PX - BAR) / (NV - 1), n = `pv-${i}`
        b.box(n, 'wood-raw', [x - BAR / 2, 0.25, ZP], [x + BAR / 2, PH - HEAD, ZP + 0.08])
        b.attach(n, 'portcullis'); b.touches(n, 'portcullis', 'tenoned into the head beam')
        bars.push(n)
    }
    for (let j = 0; j < NH; j++) { // the top rail stays a bar's width under the head beam
        const y = 0.45 + j * (PH - HEAD - 1.5 * BAR - 0.45) / (NH - 1), n = `ph-${j}`
        b.box(n, 'wood-raw', [-PX, y - BAR / 2, ZP - 0.08], [PX, y + BAR / 2, ZP])
        b.attach(n, 'portcullis'); b.touches(n, 'pv-*', 'pinned to the verticals where they cross (face to face)')
        bars.push(n)
    }
    const shoes = []
    for (let i = 0; i < NV; i++) {
        const x = -PX + BAR / 2 + i * (2 * PX - BAR) / (NV - 1), n = `shoe-${i}`
        b.prismZ(n, 'steel-dark', [[x - BAR / 2, 0.25], [x + BAR / 2, 0.25], [x, 0]], ZP, ZP + 0.08)
        b.attach(n, 'portcullis'); b.touches(n, `pv-${i}`, 'the iron shoe on the bar\'s point')
        shoes.push(n)
    }
    const PC = ['portcullis', 'pv-*', 'ph-*'] // the portcullis' timbers, for the overlap declarations
    for (const n of PC) b.touches(n, 'block', 'in its grooves'); for (const n of shoes) b.touches(n, 'block', 'in the passage')
    // the door leaves: two layers of boards, iron straps outside, on pintles at the inner passage's sides
    const leafOutline = s => { // the leaf: the arched opening grown 0.1 m (it closes against the rebate), one half
        const full = archSection(lod === 0 ? 8 : lod === 1 ? 5 : 3, 0.1)
        const half = full.filter(([x]) => s < 0 ? x <= 1e-9 : x >= -1e-9).map(([x, y]) => [x, Math.max(0.02, y)])
        return half.map(([x, y]) => [s < 0 ? Math.min(x, -2.5 * MM) : Math.max(x, 2.5 * MM), y])
    }
    const leaves = [], G = 2 * MM // the leaves hang 2 mm clear of the rebate (a door's gap)
    const z1 = ZD - G, z0 = z1 - LT // the leaf's faces
    for (const [s, n] of [[-1, 'door-l'], [1, 'door-r']]) {
        let out = leafOutline(s)
        // keep the polygon simple: the centre edge as a vertical line
        const cx = s * 2.5 * MM
        out = s < 0 ? [[-PW / 2 - 0.1, 0.02], [cx, 0.02], [cx, CROWN + 0.08], ...out.filter(([x, y]) => y > SPRING - 1e-6 && x < cx - 1e-6).sort((a, c) => c[0] - a[0])]
            : [[cx, 0.02], [PW / 2 + 0.1, 0.02], ...out.filter(([x, y]) => y > SPRING - 1e-6 && x > cx + 1e-6).sort((a, c) => c[0] - a[0]), [cx, CROWN + 0.08]]
        b.prismZ(n, 'wood-raw', out, z0, z1)
        if (lod === 0) { // the outer boards' joints: 6 mm grooves, 4 mm deep, every 0.25 m
            const j = []
            for (let x = 0.25; x < PW / 2; x += 0.25) { const g = `${n}-joint-${j.length}`; b.box(g, null, [s * x - 3 * MM, 0, z1 - 4 * MM], [s * x + 3 * MM, CROWN + 0.2, z1 + 0.01]); j.push(g) }
            b.cut(n, j)
        }
        leaves.push(n)
        const parts = [n], xe = s * (PW / 2 + 0.1) // the leaf's hanging edge: the pintle line
        if (lod < 2) for (const [k, y] of [[0, 0.5], [1, 1.6], [2, 2.7]]) {
            // a strap hinge on the inner face, its eye on a pintle driven into the passage wall
            const st = `${n}-strap-${k}`
            b.box(st, 'steel-dark', [s < 0 ? xe : 0.05, y, z0 - 6 * MM], [s < 0 ? -0.05 : xe, y + 0.07, z0])
            b.attach(st, n); b.touches(st, n, 'nailed on'); parts.push(st)
            const pn = `${n}-pintle-${k}`
            b.box(pn, 'steel-dark', [s < 0 ? -IW / 2 : xe, y, z0], [s < 0 ? xe : IW / 2, y + 0.07, z0 + 0.03]) // beside the leaf's edge, clear of the strap's swing
            b.touches(pn, 'block', 'driven into the passage wall'); restsOn(b, pn, 'block', [s, 0, 0])
            b.touches(pn, st, 'the strap\'s eye on the pintle'); b.touches(pn, n, 'beside the leaf\'s edge')
            // nails through the boards and the strap, heads on the outer face (LOD 0: 28 mm heads)
            if (lod === 0) for (let i = 0; i < 6; i++) {
                const x = s * (0.15 + i * (PW / 2 - 0.15) / 6), nn = `${n}-nail-${k}-${i}`
                b.part(nn, 'steel-dark', 'fastener/rivet', {d: 0.016, length: 0.03}, {position: [x, y + 0.035, z1], rotation: [Math.PI / 2, 0, 0]})
                b.attach(nn, n); b.allowOverlap(nn, n, 'driven through the boards'); b.allowOverlap(nn, st, 'clinched over the strap')
                parts.push(nn)
            }
        }
        const pivot = [xe, 0, z0]
        if (!posed) b.moves(n, pivot, 'y', s < 0 ? [30, 60, 90] : [-30, -60, -90])
        else if (open) b.run({op: 'transform', object: parts, angle: (s < 0 ? 1 : -1) * open * Math.PI / 180, axis: 'y', pivot})
        b.allowOverlap(n, 'block', 'in the passage (its box)'); b.allowOverlap(`${n}-*`, 'block', 'in the passage (its box)')
    }
    b.allowOverlap('door-l', 'door-r', 'the leaves meet at the centre (5 mm apart): boxes only')
    for (const n of leaves) for (const p of PC) { b.allowOverlap(n, p, 'boxes only'); b.allowOverlap(`${n}-strap-*`, p, 'boxes only') }
    if (lod < 2) for (const p of PC) b.allowOverlap(p, 'drum', 'boxes only'), b.allowOverlap(p, 'cheek-*', 'boxes only')
    // the portcullis slides up into the chamber
    if (!posed) b.slides('portcullis', [0, 1, 0], [1.0, 2.5, RISE])
    else if (up) b.run({op: 'transform', object: ['portcullis', ...bars, ...shoes], move: [0, up, 0]})
        // the stubs
    for (const side of walls) {
        const p = `stub${side}/`
        stub(b, p, side, '+z')
        for (const part of ['body', 'slab', 'merlon']) b.allowOverlap(`${p}${part}`, 'block', 'the stub is bonded into the block')
        b.allowOverlap(`${p}*`, 'parapet', 'boxes only: the stub merlon is below the gatehouse parapet')
    }
    // checks
    b.opening('passage 3.0 m wide below the springing', 'block', [-PW / 2, 0, SHAFT - 0.75], [PW / 2, SPRING, SHAFT - 0.05], 'z')
    probe(b, 'the crown at 4.0 m: clear below', [-0.02, CROWN - 0.06, SHAFT - 0.6], [0.02, CROWN - 0.005, SHAFT - 0.1], {names: ['block']})
    probe(b, 'the crown at 4.0 m: stone above', [-0.02, CROWN + 0.005, SHAFT - 0.6], [0.02, CROWN + 0.06, SHAFT - 0.1], {clear: false, names: ['block']})
    probe(b, posed ? 'a cart (2.5 x 3.0 m) passes through the open gate' : 'the shut gate stops a cart (2.5 x 3.0 m)', [-1.25, 0.01, -FOOT - 0.5], [1.25, 3.0, FOOT + 0.5], {clear: !!(up && open)})
    if (!posed) probe(b, 'portcullis down: its points on the ground', [-PX, -0.05, ZP - 0.1], [PX, 0.002, ZP + 0.1], {clear: false, names: shoes})
    finishProbes(b)
    b.envelope([2 * FOOT, TOP + MERLON_H, 2 * FOOT], 1 * MM)
    b.landmark('passage width 3.0 m (the rect part)', 'portcullis', 'size', 'x', 2 * PX)
    b.landmark('fighting platform at 11.0 m', 'platform', 'max', 'y', TOP)
    b.landmark('merlon tops at 13.0 m', 'parapet', 'max', 'y', TOP + MERLON_H)
    b.landmark('portcullis 1.0 m inside the outer face', 'portcullis', 'centre', 'z', ZP)
    b.budget([10000, 4000, 1500][lod])
    return b
}
