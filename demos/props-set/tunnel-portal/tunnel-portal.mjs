/**
 * tunnel-portal: a tunnel's portal of the roads and rail kit (roads-set.spec.md 1.12): a concrete headwall 1.0 m thick
 * with a coping 1.5 m over the opening's crown, a 0.5 m arch ring standing 150 mm proud of its face, wing walls splayed
 * 45° with stepped tops, 12 m of 0.5 m lining into the hill, and the roadway or track inside and in front (12 m each),
 * so the piece joins the kit at its outer end (x = +12). The hill is the game's terrain: the piece stops at the
 * headwall's back and the lining's outside.
 *
 * Variants: road (default: 7.30 m and 1.0 m verges raised 125 mm, CD 352 Table 4.12; walls to a springing at 3.5 m,
 * a semicircle of r 4.65), rail (one track; walkways 0.8 m; r 3.2 springing 3.5 m over the rail), rail-double (two
 * tracks at 4.0 m; r 5.2, springing 3.0 m), lining (12 m of the road tunnel's tube alone, tiling along x).
 *
 *     node demos/props-set/run.mjs tunnel-portal [--variant rail|rail-double|lining]
 */
import {MM} from '../lib.mjs'
import {line, stations, importMesh, prismMesh, boxMesh, Mesh, loft} from '../roads/mesh.mjs'
import {roadType, layersAlong, edgeAlong, markings, touchAll, probe, finishProbes, endSection, roadSectionArea, measureAt, near, KERB, FALL, CH, FORMATION, LANE, sectionArea, edgeSections, carriageway} from '../roads/kit.mjs'
import {railOffset, BED, TRACKS, FOOT_Y} from '../roads/rail.mjs'
import * as roadSegment from '../road-segment/road-segment.mjs'
import * as railTrack from '../rail-track/rail-track.mjs'

export const meta = {id: 'tunnel-portal', label: 'Tunnel portal (road)', ground: false,
    variants: {rail: {params: {variant: 'rail'}}, 'rail-double': {params: {variant: 'rail-double'}}, lining: {params: {variant: 'lining'}}, 'fault-low': {params: {fault: 'low'}}}} // fault-low: a planted fault, must fail

export const LINING = 0.5, HEAD_T = 1.0, COPING = 1.5, RING = 0.5, RING_OUT = 0.150
export const VERGE = 1.0

export function build(b) {
    const v = b.params.variant ?? 'road', lod = b.lod, rail = v.startsWith('rail'), dbl = v === 'rail-double'
    const T = roadType(2)
    const top = railOffset(lod).top
    // the opening: half width r, the springing at ys, the floor y0 (the road's formation; the rail's formation)
    const r = rail ? (dbl ? BED.ub + TRACKS / 2 + 0.79 : BED.ub + 0.79) : T.W + VERGE
    const y0 = rail ? 0 : -FORMATION
    const ys = (rail ? top + (dbl ? 3.0 : 3.5) : 3.5) - (b.params.fault === 'low' ? 0.5 : 0), crown = ys + r // fault-low: the springing 0.5 m low
    const n = [48, 24, 12][lod]
    const xin = v === 'lining' ? -6 : -12, xhead = v === 'lining' ? 6 : 0 // the lining runs from xin to xhead
    // the opening's outline [z, y] (walls, then the arch over the top), offset by d (0 the inner face, LINING the outer)
    const outline = d => {
        const pts = [[-(r + d), y0 - (d ? 0 : 0)]]
        // the arch's facets circumscribe the circle (their middles on it): no facet cuts into the clearance (chosen)
        const k0 = 1 / Math.cos(Math.PI / (2 * n))
        for (let k = 0; k <= n; k++) { const a = Math.PI - Math.PI * k / n, q = k === 0 || k === n ? 1 : k0; pts.push([(r + d) * q * Math.cos(a), ys + (r + d) * q * Math.sin(a)]) }
        pts.push([r + d, y0])
        return pts
    }
    const inner = outline(0), outer = outline(LINING)
    // the lining: the tube's section (the outer outline back along the inner), swept along x
    const tube = [...outer, ...[...inner].reverse()]
    const sw = (sec, x0, x1) => { const S = sec; return loft([x0, x1].map(x => S.map(([z, y]) => [x, y, z])), [S, S]) }
    const parts = []
    parts.push(importMesh(b, 'lining', 'concrete', sw(tube, xin, xhead).orient()))
    b.landmark('the lining\'s top: the opening\'s crown + 0.5 (its facets circumscribe the arc)', 'lining', 'max', 'y', ys + (r + LINING) / Math.cos(Math.PI / (2 * n)), 1 * MM)
    // the way inside: the road's carriageway with verges (kerb, verge to the wall) or the track(s) with walkways
    const route = line([xin, 0], [1, 0], xhead - xin), st = [0, xhead - xin]
    if (!rail) {
        parts.push(...layersAlong(b, 'in-', route, st, T))
        for (const [sgn, sd] of [[1, 'l'], [-1, 'r']]) parts.push(...edgeAlong(b, `in-${sd}-`, route, st, {sgn, off: T.W, edge: {fe: VERGE - 0.050}}))
        const marks = markings(b, 'in-', route, xhead - xin, T, {std: b.params.markings ?? 'uk'})
        for (const m of marks) b.allowOverlap(m, 'in-surface', 'markings laid 1.5 mm into the surface')
        parts.push(...marks)
    } else {
        b.place(railTrack, 'TI', {move: [(xin + xhead) / 2, 0, 0], params: {double: dbl}})
        // walkways: concrete, from the bed's toe to the wall, their tops at the rail top (chosen)
        for (const s of [1, -1]) parts.push(importMesh(b, `walk-${s > 0 ? 'l' : 'r'}`, 'concrete', boxMesh([xin, 0, s > 0 ? r - 0.79 : -r], [xhead, top, s > 0 ? r : -(r - 0.79)])))
        b.landmark('walkway 0.79 m wide (to the wall)', 'walk-l', 'size', 'z', 0.79, 1 * MM)
    }
    if (v === 'lining') {
        b.tile = {step: [12, 0, 0]}
        finishLining(b, {rail, r, ys, T, parts, xin, xhead, top})
        finishProbes(b)
        return b
    }
    // in front: 12 m of the kit's own road or track, so the piece joins the kit at x = 12
    if (!rail) b.place(roadSegment, 'R', {move: [6, 0, 0]})
    else b.place(railTrack, 'TO', {move: [6, 0, 0], params: {double: dbl}})
    // the headwall (1.0 m behind its face at x = 0), the opening cut through it (the lining's outside), its coping
    const hw = r + LINING + RING + (rail ? 1.5 : 0.35), yTop = crown + COPING
    parts.push(importMesh(b, 'headwall', 'concrete', boxMesh([-HEAD_T, y0, -hw], [0, yTop, hw])))
    const cut = sw(outer.map(([z, y]) => [z, y === y0 ? y0 - 0.002 : y]), -HEAD_T - 0.002, 0.002)
    b.run({op: 'import', data: Buffer.from(cut.orient().obj()).toString('base64'), format: 'obj', name: '__opening', weld: 1e-5})
    b.run({op: 'boolean', object: 'headwall', with: '__opening', operation: 'DIFFERENCE'})
    parts.push(importMesh(b, 'coping', 'concrete', boxMesh([-HEAD_T - 0.05, yTop, -hw - 0.10], [0.10, yTop + 0.15, hw + 0.10])))
    // the arch ring: a 0.5 m band round the arch from springing to springing, standing 150 mm out of the face
    const ringSec = (() => { const o = [], i = []; for (let k = 0; k <= n; k++) { const a = Math.PI - Math.PI * k / n; o.push([(r + LINING + RING) * Math.cos(a), ys + (r + LINING + RING) * Math.sin(a)]); i.push([(r + LINING) * Math.cos(a), ys + (r + LINING) * Math.sin(a)]) } return [...o, ...i.reverse()] })()
    parts.push(importMesh(b, 'ring', 'concrete', sw(ringSec, 0, RING_OUT).orient()))
    // wing walls: 0.6 m thick, splayed 45° outward from the headwall's front corners for 3.5 m, their tops in three steps
    for (const s of [1, -1]) {
        const L = 3.5, steps = [yTop - 1.5, (yTop + 1.0) / 2, 1.5]
        for (let k = 0; k < 3; k++) {
            const a = k * L / 3, c = (k + 1) * L / 3, d = Math.SQRT1_2
            const p = q => [q * d, s * (hw + q * d)], P0 = p(a), P1 = p(c)
            const nrm = [s * d * 0.6, -d * 0.6] // the wall's thickness toward the hill (away from the road, back)
            const foot = [P0, P1, [P1[0] - 0.6 * d, P1[1] + s * 0.6 * d], [P0[0] - 0.6 * d, P0[1] + s * 0.6 * d]]
            parts.push(importMesh(b, `wing-${s > 0 ? 'l' : 'r'}${k}`, 'concrete', prismMesh(foot, y0, steps[k])))
        }
    }
    b.allowOverlap('wing-*', 'headwall', 'the wings are cast with the headwall')
    b.allowOverlap('wing-*', 'coping', 'the coping runs over the wing\'s root')
        b.landmark('headwall 1.0 m thick', 'headwall', 'size', 'x', HEAD_T, 1 * MM)
    b.landmark('coping 1.5 m over the opening\'s crown', 'headwall', 'max', 'y', yTop, 1 * MM)
    finishLining(b, {rail, r, ys, T, parts, xin, xhead, top})
    // the end that joins the kit: the placed road (or track) at x = 12
    if (!rail) endSection(b, 'end section at x = 12: the 2-lane reference', 'x', 12, -1, [-0.6, -T.C - 0.01], [0.5, T.C + 0.01], roadSectionArea(T), b.objects.filter(o => o.startsWith('R/') && !o.includes('mark')))
    finishProbes(b)
    return b
}

function finishLining(b, {rail, r, ys, T, parts, xin, xhead, top}) {
    const own = [...b._meshes.keys()]
    touchAll(b, 'lining, walls, the way inside and its parts laid against each other', own, (a, c) => b.checks.allowOverlap.some(p => !p.touch && [[p.a, a, p.b, c], [p.a, c, p.b, a]].some(([pa, x, pb, y]) => (pa.endsWith('*') ? x.startsWith(pa.slice(0, -1)) : pa === x) && (pb.endsWith('*') ? y.startsWith(pb.slice(0, -1)) : pb === y))) || ([a, c].some(x => x.startsWith('in-mark')) && [a, c].includes('in-surface')))
    for (const o of ['lining', 'headwall', 'ring', 'coping', 'wing-l0', 'wing-r0', 'walk-l', 'walk-r']) if (b._meshes.has(o)) for (const q of ['R/', 'TI/', 'TO/']) b.touches(o, `${q}*`, 'the placed way meets the tunnel\'s walls and face')
    // clearances (spec 2): road CD 127 / CD 352; rail GC kinematic plus 1.30 m for an overhead line
    const x0 = xin + 0.01, x1 = xhead - 0.01
    if (!rail) {
        probe(b, 'headroom 5.30 over the carriageway (7.30 wide)', [x0, T.W * FALL + 0.002, -T.W], [x1, 5.30, T.W])
        for (const s of [1, -1]) {
            probe(b, `headroom 5.30 over the verge's first 0.6 m (${s > 0 ? 'l' : 'r'})`, [x0, KERB.up + 0.02, s > 0 ? T.W : -T.W - 0.6], [x1, 5.30, s > 0 ? T.W + 0.6 : -T.W])
            probe(b, `headroom 2.30 over the whole verge (${s > 0 ? 'l' : 'r'})`, [x0, KERB.up + 0.03, s > 0 ? T.W : -(T.W + VERGE) + 0.001], [x1, 2.30, s > 0 ? T.W + VERGE - 0.001 : -T.W])
        }
    } else {
        const tracks = r > 4 ? [TRACKS / 2, -TRACKS / 2] : [0]
        for (const tc of tracks) probe(b, `GC kinematic (3.15 x 4.70) and 1.30 for the overhead line: clear (track at ${tc})`, [x0, top + 0.10, tc - 1.575], [x1, top + 6.0, tc + 1.575])
    }
    b.budget([30000, 12000, 4000][b.lod] * (rail ? 2.5 : 1.4))
}
