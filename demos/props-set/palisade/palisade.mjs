/**
 * palisade: one 6 m unit of a timber palisade (medieval-set.spec.md 1.5). Oak logs split in two, the flat face outward
 * (+z), set upright in a slot trench (the buried part is not modelled: the logs stand on y = 0), their tops cut to an
 * axe point; small round fillers behind the larger cracks; a cross-rail on the inside at two thirds of the height,
 * pegged to each log; a larger buttress post at each end of the unit; one loophole: two logs set apart with a short
 * filler behind, its top at 4 ft. Units tile along x every 6 m, the next unit's first post being this unit's last.
 * Variant `walkway`: a fighting platform behind the logs, 1.3 m under their tops.
 */
import {MM} from '../lib.mjs'
import {restsOn, probe, finishProbes} from '../castle/kit.mjs'

const UNIT = 6.0 // Jamestown: a buttress post every 20 ft (6.1 m) -> 6.0 on the grid
const POST_R = 0.18 // the buttress post, 0.36 m (chosen: "larger")
const D = [0.18, 0.33], D0 = 0.24 // Fort Necessity: 7 to 13 in, most 9 or 10 in
const POINT = 0.25 // the axe point's length (chosen)
const FILL_R = 0.065 // fillers about 5 in
const LOOP_TOP = 4 * 12 * 0.0254 // Fort Necessity: the short filler's top about 4 ft above the ground
const LOOP_GAP = 0.10, LOOP_H = 0.30 // the loophole: 0.10 m between the logs, 0.30 m high above the short filler (chosen)

/** a small seeded generator (mulberry32): the same seed gives the same palisade at every level */
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }

export const meta = {id: 'palisade', label: 'Palisade (6 m unit)', origin: 'wall', colors: {'wood-raw': '#6f5d48', 'wood-end': '#a88c68'}, // origin: the posts' line at z = 0, centred on x
    variants: {walkway: {params: {walkway: true}}, low: {params: {height: 2.2}}}}

export function build(b) {
    const lod = b.lod, H = b.params.height ?? 14 * 12 * 0.0254 - 3 * 12 * 0.0254 // 14 ft logs, 3 ft in the trench: 3.35 m
    const r = rng(b.params.seed ?? 7), seg = [10, 6, 0][lod] // even: a vertex at the log's back
    // the logs' diameters, drawn every level (same draws), scaled so they fill the unit between the posts with the
    // loophole's gap
    const span = UNIT - 2 * POST_R - LOOP_GAP
    const n = Math.round(span / D0)
    let d = Array.from({length: n}, () => D[0] + (D[1] - D[0]) * (0.25 + 0.5 * r())) // most logs near the middle of the range
    const k = span / d.reduce((s, v) => s + v, 0)
    d = d.map(v => v * k)
    const tops = d.map(() => (r() - 0.5) * 0.2) // ±0.1 m
    const fillAt = d.map(() => r() < 0.35) // which cracks get a filler behind
    const loopAfter = Math.floor(n / 2) // the loophole between logs loopAfter and loopAfter + 1
    // positions
    const xs = [], x0 = -UNIT / 2 + POST_R
    let x = x0
    for (let i = 0; i < n; i++) { xs.push(x + d[i] / 2); x += d[i] + (i === loopAfter ? LOOP_GAP : 0) }
    const logs = []
    if (lod < 2) {
        for (let i = 0; i < n; i++) {
            const rr = d[i] / 2, xc = xs[i], h = H + tops[i], name = `log-${i}`
            // split a little off the middle (Fort Necessity: "split in two"; a split rarely runs through the heart): the
            // flat face 0.5 r in front of the log's centre, so it is narrower than the log and the logs touch behind it,
            // leaving a V between flat faces at the front
            const e = 0.5 * rr, al = Math.asin(e / rr), sec = []
            for (let j = 0; j <= seg; j++) { const t = -al + (Math.PI + 2 * al) * j / seg; sec.push([xc + rr * Math.cos(t), -e - rr * Math.sin(t)]) }
            b.prismY(name, 'wood-raw', sec, 0, h)
            // the axe point: the log's outline seen from the front, intersected
            b.prismZ(`${name}-pt`, null, [[xc - rr - 0.01, -0.01], [xc + rr + 0.01, -0.01], [xc + rr + 0.01, h - POINT], [xc, h], [xc - rr - 0.01, h - POINT]], -1.5 * rr - 0.01, 0.01)
            b.run({op: 'boolean', object: name, with: `${name}-pt`, operation: 'INTERSECT'})
            logs.push(name)
        }
        b.gapsUnder('the split logs stand close, left of the loophole (no gap over 30 mm)', logs.slice(0, loopAfter + 1), 'x', 30 * MM)
        b.gapsUnder('the split logs stand close, right of the loophole (no gap over 30 mm)', logs.slice(loopAfter + 1), 'x', 30 * MM)
    } else {
        // LOD 2: the logs as one slab with their points (split logs touch: no gaps to lose), its back at the mean log
        const pts = [[x0, 0], [UNIT / 2 - POST_R, 0]]
        for (let i = n - 1; i >= 0; i--) { const rr = d[i] / 2; pts.push([xs[i] + rr, H + tops[i] - POINT], [xs[i], H + tops[i]], [xs[i] - rr, H + tops[i] - POINT]) }
        b.prismZ('logs', 'wood-raw', pts, -0.75 * D0, 0)
        logs.push('logs')
    }
    // the posts at the ends (round, with a cone point), shared with the next unit
    const postSeg = [16, 12, 8][lod] // multiples of 4: the post's extremes on the axes
    for (const [name, px] of [['buttress-a', -UNIT / 2], ['buttress-b', UNIT / 2]]) {
        b.lathe(name, 'wood-raw', [[0, 0], [POST_R, 0], [POST_R, H - 0.35], [0, H + 0.05]], {center: [px, 0, -POST_R], segments: postSeg})
        for (const l of logs) b.allowOverlap(name, l, 'boxes only: the post stands beside the end log')
    }
    // fillers behind the chosen cracks, sitting in the V between two half-round logs (the circles touch both logs)
    const railY = Math.max(2 / 3 * H, LOOP_TOP + LOOP_H + 0.35) // the rail at two thirds of the height, above the loophole on a low palisade
    const fillers = [], fillTop = railY - 0.075 - 0.05 // the fillers stop under the rail (chosen)
    const backs = d.map(v => v / 2 * 1.5) // the log's back: its radius behind the centre, 0.5 r behind the face
    // a filler's centre in the V behind two logs: the circle (radius FILL_R) touching both logs' circles (centres
    // (x, -0.5 r)), behind them; 0.5 mm clear of each
    const nest = (i, j) => {
        const ca = [xs[i], -d[i] / 4], cb = [xs[j], -d[j] / 4], R1 = d[i] / 2 + FILL_R + 0.5 * MM, R2 = d[j] / 2 + FILL_R + 0.5 * MM
        const dx = cb[0] - ca[0], dz = cb[1] - ca[1], D = Math.hypot(dx, dz), a = (R1 * R1 - R2 * R2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, R1 * R1 - a * a))
        const mx = ca[0] + a * dx / D, mz = ca[1] + a * dz / D
        const p1 = [mx - h * dz / D, mz + h * dx / D], p2 = [mx + h * dz / D, mz - h * dx / D]
        return p1[1] < p2[1] ? p1 : p2 // the one behind (z < 0)
    }
    if (lod < 2) for (let i = 0; i < n - 1; i++) {
        if (i === loopAfter) continue
        if (!fillAt[i]) continue
        const [px, pz] = nest(i, i + 1), name = `filler-${i}`
        b.cyl(name, 'wood-raw', [px, 0, pz], FILL_R, fillTop, {segments: [10, 6][lod]})
        b.allowOverlap(name, `log-${i}`, 'boxes only: in the crack behind'); b.allowOverlap(name, `log-${i + 1}`, 'boxes only: in the crack behind')
        fillers.push(name)
    }
    // the loophole: the two logs set 0.10 m apart; a short filler behind up to 4 ft, a long one from 0.30 m above it
    // (LOD 2: the logs are one slab, the gap is closed and the fillers behind it hidden)
    const xa = xs[loopAfter] + d[loopAfter] / 2, xb = xs[loopAfter + 1] - d[loopAfter + 1] / 2
    if (lod < 2) {
        const [px, pz] = nest(loopAfter, loopAfter + 1)
        b.cyl('loop-filler', 'wood-raw', [px, 0, pz], FILL_R, LOOP_TOP, {segments: [10, 6][lod]})
        b.cyl('loop-filler-top', 'wood-raw', [px, LOOP_TOP + LOOP_H, pz], FILL_R, fillTop - LOOP_TOP - LOOP_H, {segments: [10, 6][lod]})
        for (const f of ['loop-filler', 'loop-filler-top']) for (const l of logs) b.allowOverlap(f, l, 'boxes only: behind the gap')
        b.landmark('loophole: the short filler\'s top at 4 ft', 'loop-filler', 'max', 'y', LOOP_TOP, 1 * MM)
        fillers.push('loop-filler', 'loop-filler-top')
    }
    // the rail: a squared timber behind the logs and fillers at two thirds of the height, touching the deepest of them
    const zBack = lod < 2 ? -Math.max(...backs) : -0.75 * D0
    const railZ1 = zBack, railZ0 = railZ1 - 0.15
    b.board('rail', 'wood-raw', [-UNIT / 2 + POST_R, railY - 0.075, railZ0], [UNIT / 2 - POST_R, railY + 0.075, railZ1])
    for (const l of logs) b.allowOverlap('rail', l, 'boxes only: the rail is pegged to the logs')
    for (const f of fillers) b.allowOverlap('rail', f, 'boxes only: the fillers stop under the rail')
    if (lod < 2) {
        const big = logs.reduce((m, l, i) => d[i] > d[m] ? i : m, 0)
        b.touches('rail', logs[big], 'the rail bears on the thickest log'); restsOn(b, 'rail', logs[big], [0, 0, 1])
    } else b.touches('rail', 'logs', 'against the slab')
    for (const [p] of [['buttress-a'], ['buttress-b']]) b.allowOverlap('rail', p, 'boxes only: the rail ends at the posts'), b.touches('rail', p, 'the rail\'s end against the post')
    // pegs (trenails): from the rail's back into each log (LOD 0; 30 mm, 1.6 px at the LOD 1 distance)
    if (lod === 0) for (let i = 0; i < n; i++) {
        const name = `peg-${i}`
        b.cyl(name, 'wood-end', [xs[i], railY, railZ0 - 0.005], 0.015, -railZ0 + 0.005 - 0.03, {axis: 'z', segments: 8}) // its head 5 mm proud of the rail
        b.allowOverlap(name, 'rail', 'driven through the rail'); b.allowOverlap(name, `log-${i}`, 'driven into the log')
        for (const f of fillers) b.allowOverlap(name, f, 'boxes only')
        for (const j of [i - 1, i + 1]) if (j >= 0 && j < n) b.allowOverlap(name, `log-${j}`, 'boxes only')
    }
    else b.dropSlot('wood-end', 'the pegs (30 mm) are under 2 px at the LOD 1 distance')
    // the walkway (variant): posts behind, a ledger pegged to the logs, joists, planks; its floor 1.3 m under the tops
    let backZ = railZ0
    if (b.params.walkway) {
        const fy = H - 1.3, W = 1.2, zf = railZ0, zb = zf - W, jt = 0.2
        for (const [k, px] of [[0, -1.5], [1, 1.5]]) {
            b.board(`walk-post-${k}`, 'wood-raw', [px - 0.1, 0, zb - 0.2], [px + 0.1, fy - 0.05 - jt, zb])
            b.board(`walk-joist-${k}`, 'wood-raw', [px - 0.075, fy - 0.05 - jt, zb - 0.2], [px + 0.075, fy - 0.05, zf])
            b.contact(`walk-joist-${k}`, `walk-post-${k}`)
            b.touches(`walk-joist-${k}`, 'rail', 'its end on the rail\'s back face'); b.allowOverlap(`walk-joist-${k}`, 'rail', 'boxes only')
        }
        const np = 6, pw = W / np
        for (let i = 0; i < np; i++) {
            const name = `walk-plank-${i}`
            b.board(name, 'wood-raw', [-UNIT / 2 + POST_R, fy - 0.05, zf - (i + 1) * pw + 5 * MM], [UNIT / 2 - POST_R, fy, zf - i * pw])
            for (const k of [0, 1]) b.contact(name, `walk-joist-${k}`)
        }
        backZ = zb - 0.2
        b.landmark('walkway 1.3 m under the log tops', 'walk-plank-0', 'max', 'y', H - 1.3)
    }
    // the origin on the posts' line: everything moves forward by the post's radius
    b.shift([0, 0, POST_R])
    b.tile = {step: [UNIT, 0, 0], shared: [['buttress-a', 'buttress-b']]}
    b.landmark('on the ground (the posts at y = 0)', 'buttress-a', 'min', 'y', 0)
    if (lod < 2) { // the loophole: open through the logs above the short filler, shut by it below
        const z0 = -0.3 + POST_R, z1 = POST_R + 0.01
        probe(b, 'loophole open: 0.10 x 0.30 m clear through, above the short filler', [xa + 2 * MM, LOOP_TOP + 2 * MM, z0], [xb - 2 * MM, LOOP_TOP + LOOP_H - 2 * MM, z1])
        probe(b, 'loophole shut below 4 ft by the short filler', [xa + 2 * MM, LOOP_TOP - 0.3, z0], [xb - 2 * MM, LOOP_TOP - 0.05, z1], {clear: false})
        finishProbes(b)
    }
    b.landmark('the logs\' flat faces flush with the posts\' fronts', 'rail', 'max', 'x', UNIT / 2 - POST_R)
    b.envelope([UNIT + 2 * POST_R, Math.max(H + 0.05, ...tops.map(t => H + t)), -Math.min(backZ - (lod === 0 && !b.params.walkway ? 0.005 : 0), -2 * POST_R)], 1 * MM)
    b.landmark('buttress posts 6.0 m apart', 'buttress-b', 'centre', 'x', UNIT / 2)
    b.budget([3500, 1500, 500][lod])
    return b
}
