/**
 * rail-turnout: an EW 60-300-1:9 turnout of the roads and rail kit (roads-set.spec.md 1.9; DB standard turnout: R 300,
 * alpha 6.3402°, a = b = 16.6155 m). Variants: free (the turnout alone, 36 m: its diverging end leaves 6.34° off the
 * grid), siding (the diverging track closed back to parallel at 4.00 m by a second R 300, 72 m), crossover (two
 * turnouts back to back between tracks 4.00 m apart, 72 m). `hand`: 'left' (diverging to +z) or 'right'. The points are
 * moving parts: pose `points: reverse` sets the diverging route.
 *
 *     node demos/props-set/run.mjs rail-turnout [--variant siding|crossover|right]
 *
 * Origin at the start of the through route (meta.origin 'route'): the piece runs x 0 to 36 (72) on the 4 m grid.
 */
import {MM} from '../lib.mjs'
import {line, arc, chain, stations, importMesh, Mesh, loft, at} from '../roads/mesh.mjs'
import {along, touchAll, probe, finishProbes, measureAt, near, vertsOf} from '../roads/kit.mjs'
import {railOffset, railMeshes, ballastMesh, FACETS, BED, CRIB, SLEEPER, BALLAST, TRACKS, GAUGE, restsOn} from '../roads/rail.mjs'
import {TO, G2, BEARER_TOP, geometry, turnout, sAtX} from '../roads/turnout.mjs'

export const meta = {id: 'rail-turnout', label: 'Rail turnout (EW 60-300-1:9)', origin: 'route',
    variants: {siding: {params: {variant: 'siding'}}, crossover: {params: {variant: 'crossover'}}, right: {params: {hand: 'right'}},
        'siding-right': {params: {variant: 'siding', hand: 'right'}}, 'crossover-right': {params: {variant: 'crossover', hand: 'right'}}},
    poses: [{label: 'points reverse', params: {points: 'reverse'}}]}

export function build(b) {
    const P = b.params, v = P.variant ?? 'free', M = P.hand === 'right' ? -1 : 1, points = P.points ?? 'normal', lod = b.lod
    const L = v === 'free' ? 36 : 72
    const WA = v === 'free' ? (36 - 2 * TO.a) / 2 : (72 - (2 * TO.a + TRACKS / Math.tan(TO.alpha))) / 2
    const {uc, top} = railOffset(lod)
    const g = geometry(WA, uc)
    const {alpha, R, divEnd} = g
    // the routes (left-hand frame): the through track, the diverging track and what follows it
    const Ls = (TRACKS - 2 * R * (1 - Math.cos(alpha))) / Math.sin(alpha) // the siding's straight: 2.99 m
    const dirA = [Math.cos(alpha), Math.sin(alpha)]
    let after = null // the route after the diverging end
    if (v === 'siding') {
        const p1 = [divEnd[0] + Ls * dirA[0], divEnd[1] + Ls * dirA[1]]
        const C2 = [p1[0] + R * Math.sin(alpha), p1[1] - R * Math.cos(alpha)] // the closing curve's centre (to the right)
        const c2 = arc(C2, R, Math.PI / 2 + alpha, -alpha) // turning right, back to +x
        const pe = c2.at(c2.len).p
        after = chain(line(divEnd, dirA, Ls), c2, line(pe, [1, 0], L - pe[0]))
    } else if (v === 'crossover') after = line(divEnd, dirA, TRACKS / Math.sin(alpha) - 2 * TO.a)
    // the track centres at x (left-hand frame), for the bearers and the bed
    const zDiv = x => x < WA ? null : x <= divEnd[0] + 1e-6 ? R - Math.sqrt(Math.max(0, R * R - (x - WA) ** 2)) : null
    const zAfter = x => { if (!after) return null; const x0 = divEnd[0], x1 = after.at(after.len).p[0]; if (x < x0 || x > x1) return null; let lo = 0, hi = after.len; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (after.at(m).p[0] < x) lo = m; else hi = m } return after.at(lo).p[1] }
    const centres = x => {
        const c = [0]
        const zd = zDiv(x) ?? zAfter(x)
        if (v === 'crossover') { c.push(TRACKS); if (zd !== null) c.push(zd); const zb = zDiv(L - x) ?? null; if (zb !== null) c.push(TRACKS - zb) }
        else if (zd !== null) c.push(zd)
        return c
    }
    const xf = m => (M < 0 ? m.transform(p => [p[0], p[1], -p[2]]) : m)
    // the bearers: square to the through track at 0.6 m, each across every track it meets (spans of 2.6 m merged
    // where they would overlap); the two under the point machine run on to carry it
    const bearers = Array.from({length: Math.round(L / SLEEPER.pitch)}, (_, k) => SLEEPER.pitch / 2 + k * SLEEPER.pitch)
    const bm = new Mesh()
    const machineX = x => (x > WA - 0.9 && x < WA + 0.3) || (v === 'crossover' && x > L - WA - 0.3 && x < L - WA + 0.9)
    for (const x of bearers) {
        const cs = centres(x).sort((a, c) => a - c), spans = []
        for (const c of cs) { const s = [c - SLEEPER.L / 2, c + SLEEPER.L / 2]; const l = spans.at(-1); if (l && s[0] < l[1] + 0.1) l[1] = Math.max(l[1], s[1]); else spans.push(s) }
        if (machineX(x)) { if (x < L / 2) spans[0][0] = Math.min(spans[0][0], -2.05); else spans.at(-1)[1] = Math.max(spans.at(-1)[1], TRACKS + 2.05) }
        for (const [z0, z1] of spans) bm.merge(bearer(x, z0, z1))
    }
    importMesh(b, 'bearers', 'concrete', xf(bm).orient())
    // the bed: one bed under all the tracks, its top 1.7 past the outer track centres (0.4 past the bearer ends)
    const f = FACETS[lod], bedRoute = line([0, 0], [1, 0], L)
    const edgesAt = x => { const cs = centres(Math.min(Math.max(x, 0.01), L - 0.01)); return [Math.min(...cs) - BED.ut, Math.max(...cs) + BED.ut] }
    if (v === 'free') {
        importMesh(b, 'ballast', 'ballast', xf(ballastMesh(bedRoute, 0, divEnd[0], {...f, seed: 3, edges: s => edgesAt(s), stationsAt: f.cell ? undefined : stations(0, divEnd[0], 3)})).orient(), {smooth: f.cell ? 1 : 30})
        importMesh(b, 'ballast-2', 'ballast', xf(ballastMesh(line([divEnd[0], 0], [1, 0], L - divEnd[0]), 0, L - divEnd[0], {...f, seed: 4, ut: BED.ut, ub: BED.ub})).orient(), {smooth: f.cell ? 1 : 30})
    } else importMesh(b, 'ballast', 'ballast', xf(ballastMesh(bedRoute, 0, L, {...f, seed: 3, edges: s => edgesAt(s), stationsAt: f.cell ? undefined : stations(0, L, 3)})).orient(), {smooth: f.cell ? 1 : 30})
    // the plain rails: before the switch, after the turnout on the through track, the diverging track's continuation
    const plain = (name, route, s0, s1, sts) => {
        for (const [sg, sd] of [[1, 'l'], [-1, 'r']]) {
            const {body, head} = railMeshes(route, sts ?? [s0, s1], uc, sg, lod)
            importMesh(b, `${name}-${sd}`, 'rust', xf(body).orient()); importMesh(b, `${name}-${sd}-head`, 'steel-galv', xf(head).orient())
        }
    }
    plain('in', line([0, 0], [1, 0], WA), 0, WA)
    plain('out', line([g.end, 0], [1, 0], L - g.end), 0, L - g.end)
    // the turnout(s)
    const A = turnout(b, 'A/', g, {bearers, points, xf})
    let B = null
    if (v === 'crossover') {
        // the second turnout: the first turned half round about the crossover's centre (36, 2)
        const half = m => xf(m.transform(p => [L - p[0], p[1], TRACKS - p[2]]))
        B = turnout(b, 'B/', g, {bearers: bearers.map(x => L - x).reverse(), points, xf: half})
        // track 4's plain rails (the first turnout's turned: its 'in' and 'out')
        const halfPlain = (name, route, s0, s1) => { for (const [sg, sd] of [[1, 'l'], [-1, 'r']]) { const {body, head} = railMeshes(route, [s0, s1], uc, sg, lod); importMesh(b, `${name}-${sd}`, 'rust', half(body).orient()); importMesh(b, `${name}-${sd}-head`, 'steel-galv', half(head).orient()) } }
        halfPlain('in4', line([0, 0], [1, 0], WA), 0, WA); halfPlain('out4', line([g.end, 0], [1, 0], L - g.end), 0, L - g.end)
    }
    if (after) plain('after', after, 0, after.len, [0, ...stations(0, after.len, 0.6), after.len])
    // the pads under the plain rails (wedges on the bearers, as the turnout's)
    plainPads(b, bearers, uc, xf, [[line([0, 0], [1, 0], L), 0, WA], [line([0, 0], [1, 0], L), g.end, L]], 'pads-track')
    if (v === 'crossover') plainPads(b, bearers.map(x => L - x), uc, m => xf(m.transform(p => [L - p[0], p[1], TRACKS - p[2]])), [[line([0, 0], [1, 0], L), 0, WA], [line([0, 0], [1, 0], L), g.end, L]], 'pads-track4')
    if (after) plainPadsRoute(b, bearers, uc, xf, after, 'pads-after')
    if (lod === 2) b.dropSlot('rubber', 'the pads (10 mm): under a pixel at 653 m') // pads only at LOD 0 and 1
    checks(b, {v, M, L, g, A, B, points, top, uc, after, WA})
    return b
}

/** a bearer: the sleeper's trapezoid section (300 at its base on the ballast's depth, 220 at its flat top) from z0 to z1 */
function bearer(x, z0, z1) {
    const sec = [[-SLEEPER.base / 2, BALLAST], [SLEEPER.base / 2, BALLAST], [SLEEPER.top / 2, BEARER_TOP], [-SLEEPER.top / 2, BEARER_TOP]]
    const ring = z => sec.map(([a, y]) => [x + a, y, z])
    return loft([ring(z0), ring(z1)], [sec, sec])
}

/** wedge pads under straight plain rails at the bearers in [x0, x1] */
function plainPads(b, bearers, uc, xf, runs, name) {
    if (b.lod === 2) return
    const m = new Mesh()
    for (const [route, x0, x1] of runs) for (const x of bearers.filter(x => x > x0 + 0.12 && x < x1 - 0.12)) for (const sg of [1, -1]) m.merge(wedge(route.at(x), sg * uc, sg))
    if (m.V.length) importMesh(b, name, 'rubber', xf(m).orient())
}
function plainPadsRoute(b, bearers, uc, xf, route, name) {
    if (b.lod === 2) return
    const m = new Mesh()
    const x0 = route.at(0).p[0], x1 = route.at(route.len).p[0]
    for (const sg of [1, -1]) for (const x of bearers.filter(x => x > x0 + 0.3 && x < x1 - 0.12)) {
        // the s where this rail (u = sg * uc) crosses the bearer's line x
        let lo = 0, hi = route.len
        for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2, fr = route.at(mid); if (fr.p[0] - fr.t[1] * sg * uc < x) lo = mid; else hi = mid }
        m.merge(wedge(route.at(lo), sg * uc, sg))
    }
    if (m.V.length) importMesh(b, name, 'rubber', xf(m).orient())
}
import {toTrack, INCL} from '../roads/rail.mjs'
function wedge(fr, u0, sg) {
    const T = toTrack(0, sg), lo = [[-0.075, 0], [0.075, 0]].map(([w, h]) => T([w, h]))
    const sec = [[u0 + lo[0][0], BEARER_TOP], [u0 + lo[1][0], BEARER_TOP], [u0 + lo[1][0], lo[1][1]], [u0 + lo[0][0], lo[0][1]]]
    const ring = a => sec.map(([u, v]) => { const p = at(fr, u, v); return [p[0] + fr.t[0] * a, v, p[2] + fr.t[1] * a] })
    return loft([ring(-SLEEPER.top / 2), ring(SLEEPER.top / 2)], [sec, sec])
}

function checks(b, {v, M, L, g, A, B, points, top, uc, after, WA}) {
    const lod = b.lod
    const isRail = n => /(^|\/)(in|out|in4|out4|after|stock|blade|wing|nose|check)/.test(n)
    // what may overlap: the bearers in the ballast; the planed blades only touch; everything else only touches
    b.allowOverlap('bearers', 'ballast*', 'the bearers are bedded in the ballast to their centre (as the sleepers)')
    if (v === 'free') b.touches('ballast', 'ballast-2', 'the bed steps back to a single track at the diverging end')
    const all = [...b._meshes.keys()]
    touchAll(b, 'rails on pads, pads and plates on the bearers, rails end to end', all, (a, c) => [a, c].includes('bearers') && [a, c].some(x => x.startsWith('ballast')) || [a, c].every(x => x.startsWith('ballast')))
    // the points: the open blade turns about its heel; the closed one touches its stock rail
    const o = A.open, mz = p => [p[0], 0, M * p[1]]
    b.moves(o.name, mz(o.heel), 'y', [0, M * o.ang / 2 * 180 / Math.PI, M * o.ang * 180 / Math.PI].map(a => +a.toFixed(4)))
    b.run({op: 'transform', object: o.name, angle: M * o.ang, axis: 'y', pivot: mz(o.heel)})
    b.run({op: 'transform', object: `${o.name}-head`, angle: M * o.ang, axis: 'y', pivot: mz(o.heel)})
    b.attach(`${o.name}-head`, o.name)
    // the second turnout's points move with the first (the crossover's two sets are worked together)
    if (B) {
        const ob = B.open, hb = [L - ob.heel[0], TRACKS - ob.heel[1]]
        b.moves(ob.name, mz(hb), 'y', [0, M * ob.ang * 180 / Math.PI])
        for (const n of [ob.name, `${ob.name}-head`]) b.run({op: 'transform', object: n, angle: M * ob.ang, axis: 'y', pivot: mz(hb)})
        b.attach(`${ob.name}-head`, ob.name)
    }
    for (const bl of ['A/blade-s', 'A/blade-c', ...(B ? ['B/blade-s', 'B/blade-c'] : [])]) for (const x of [bl, `${bl}-head`])
        for (const n of ['wing-t', 'wing-t-head', 'wing-d', 'wing-d-head', 'slide-plates', 'stock-l', 'stock-l-head', 'stock-r', 'stock-r-head']) b.touches(x, `${bl.slice(0, 2)}${n}`, 'the blades lie on their slide plates, against their stock rails and on to their closure rails')
    for (const [p, ins] of [['A/', 'in'], ['B/', 'in4']]) for (const x of ['blade-s', 'blade-s-head', 'blade-c', 'blade-c-head']) for (const n of ['l', 'l-head', 'r', 'r-head']) b.touches(`${p}${x}`, `${ins}-${n}`, 'the blades\' tips at the switch\'s start')
    const closedStock = o.closed.endsWith('blade-s') ? 'A/stock-l' : 'A/stock-r' // the head's side face is in the body (below the band)
    const toward = o.closed.endsWith('blade-s') ? M : -M // the closed blade's stock rail is on its left (+z) or right
    b.verify(`${o.closed}: the closed blade bears on its stock rail's head (a copy 1 mm toward it meets it)`, [
        {op: 'duplicate', object: `${o.closed}`, name: '__closed', move: [0, 0, toward * 0.001]},
        {op: 'boolean', object: '__closed', with: closedStock, operation: 'INTERSECT', cutters: 'keep'},
        {op: 'measure', mode: 'topology', object: '__closed'}, {op: 'delete', object: '__closed'}],
        r => { const vv = r[2]?.data?.[0]?.volume ?? 0; return {got: `${(vv * 1e9).toFixed(0)} mm³`, want: '> 0', ok: vv > 1e-9} })
    // the routes' clearances: the flange's path (35 mm in from each gauge face, from 30 mm under the rail top) clear of
    // every rail along the route that is set, and the train's body (GC kinematic: 3.15 wide, 0.10 to 4.70 over the
    // rail) clear along it; the diverging route in rotated steps along its arc
    const y0 = top - 0.030, y1 = top - 0.002
    const rails = n => isRail(n) || n.includes('plate') || n.includes('machine')
    const zz = z => M * z
    const route = points === 'normal' ? 'through' : 'diverging'
    if (points === 'normal') {
        for (const [s, gf] of [[1, G2], [-1, -G2]]) for (let x = 0; x < L - 0.01; x += 3) {
            const z0 = zz(gf - s * 0.035), z1 = zz(gf - s * 0.0005)
            probe(b, `through route, ${s > 0 ? 'left' : 'right'} flange path x ${x}-${x + 3}`, [x, y0, Math.min(z0, z1)], [x + 3, y1, Math.max(z0, z1)], {names: rails})
        }
        for (let x = 0; x < L - 0.01; x += 6) probe(b, `through route: the train's body x ${x}-${x + 6}`, [x, top + 0.10, -1.575], [x + 6, top + 4.70, 1.575], {names: rails})
        if (v === 'crossover') for (const [s, gf] of [[1, G2], [-1, -G2]]) for (let x = 0; x < L - 0.01; x += 3) { // track 4 through the second turnout
            const z0 = zz(TRACKS + gf - s * 0.035), z1 = zz(TRACKS + gf - s * 0.0005)
            probe(b, `second track's through route, ${s > 0 ? 'left' : 'right'} flange path x ${x}-${x + 3}`, [x, y0, Math.min(z0, z1)], [x + 3, y1, Math.max(z0, z1)], {names: rails})
        }
    } else {
        const div = chain(g.div, ...(after ? [after] : []))
        const sEnd = v === 'free' ? g.div.len : v === 'crossover' ? g.div.len + after.len : div.len
        const step = 0.25
        for (const [s, gf] of [[1, G2], [-1, -G2]]) for (let k = 0; k * step < sEnd - 1e-6; k++) {
            const sm = (k + 0.5) * step, fr = div.at(sm), u0 = gf - s * 0.035, u1 = gf - s * 0.0005
            const c0 = at(fr, (u0 + u1) / 2, 0), ang = Math.atan2(fr.t[1], fr.t[0])
            const c = [c0[0], (y0 + y1) / 2, zz(c0[2])], hw = Math.abs(u1 - u0) / 2
            if (k % 4 && !(sm > g.xt - WA - 2 && sm < g.xn - WA + 4)) continue // every metre, every 0.25 m at the frog
            probe(b, `diverging route, ${s > 0 ? 'left' : 'right'} flange path at s ${sm.toFixed(2)}`, [c[0] - step / 2, y0, c[2] - hw], [c[0] + step / 2, y1, c[2] + hw], {names: rails, rotY: -M * ang})
            // the crossover's second turnout: the same path turned half round about the crossover's centre
            if (v === 'crossover') { const cB = [L - c[0], M * TRACKS - c[2]]; probe(b, `crossover, second turnout's diverging route, flange path at s ${sm.toFixed(2)} (turned)`, [cB[0] - step / 2, y0, cB[1] - hw], [cB[0] + step / 2, y1, cB[1] + hw], {names: rails, rotY: -M * ang}) }
        }
        for (let s0 = 0; s0 < sEnd - 1e-6; s0 += 6) {
            const s1 = Math.min(sEnd, s0 + 6), fr = div.at((s0 + s1) / 2), ang = Math.atan2(fr.t[1], fr.t[0])
            probe(b, `diverging route: the train's body s ${s0.toFixed(0)}-${s1.toFixed(1)}`, [fr.p[0] - (s1 - s0) / 2, top + 0.10, zz(fr.p[1]) - 1.575], [fr.p[0] + (s1 - s0) / 2, top + 4.70, zz(fr.p[1]) + 1.575], {names: rails, rotY: -M * ang})
            if (v === 'crossover') probe(b, `crossover, second turnout's diverging route: the train's body s ${s0.toFixed(0)} (turned)`, [L - fr.p[0] - (s1 - s0) / 2, top + 0.10, M * TRACKS - zz(fr.p[1]) - 1.575], [L - fr.p[0] + (s1 - s0) / 2, top + 4.70, M * TRACKS - zz(fr.p[1]) + 1.575], {names: rails, rotY: -M * ang})
        }
    }
    // the frog: flangeways 41 between each wing and the nose and at the check rails, and the nose's protection
    const xq = g.xn + 1.0, fwy = [top - 0.030, top - 0.010]
    const slab = (label, z0, z1, names, clear) => probe(b, label, [xq - 0.05, fwy[0], Math.min(zz(z0), zz(z1))], [xq + 0.05, fwy[1], Math.max(zz(z0), zz(z1))], {names, clear})
    const e = 0.25 * MM, bu = A.bulge // the heads' widest points: bu past their gauge points
    const nf = G2 - bu, wf = G2 - A.fwG + bu, sf = -G2 - bu + bu * 0, cf = -G2 + TO.fw + bu
    slab('through flangeway at the nose 41 mm (between the heads\' widest points): 40.5 clear', wf + e, nf - e, rails, true)
    slab('... 41.5 meets the wing', wf - e, (wf + nf) / 2, ['A/wing-d', 'A/wing-d-head'], false)
    slab('... 41.5 meets the nose', (wf + nf) / 2, nf + e, ['A/nose-t', 'A/nose-t-head'], false)
    slab('check rail flangeway 41 mm: 40.5 clear', -G2 + bu + e, cf - e, rails, true)
    slab('... 41.5 meets the check rail', (cf - G2) / 2, cf + e, ['A/check-r'], false)
    // the fixed nose protection: from the check rail's face to the nose's face, both located to ±0.25 mm by the probes
    b.verify('fixed nose protection (TSI 4.2.8.6: >= 1392 mm)', [], () => { const rows = b.checks.verify.filter(r => r.label.startsWith('through flangeway') || r.label.startsWith('check rail flangeway') || r.label.startsWith('... 41.5')); const ok = rows.every(r => r._ok); const np = G2 - (-G2 + TO.fw + bu); return {got: `${(np * 1000).toFixed(1)} mm (the check face and the nose's gauge face, located by the probes above${ok ? '' : ': a probe failed'})`, want: '>= 1392', ok: ok && np >= 1.392} })
    b.landmark('check rail 20 mm over the running rail', 'A/check-r', 'max', 'y', top + TO.checkUp, 0.5 * MM)
    // the geometry: the diverging end's offset and angle (from the outer stock rail's last ring), a = b
    b.verify('diverging end: offset, angle, a = b', [{op: 'inspect', object: 'A/stock-l', detail: true, limit: 1e7}, {op: 'inspect', object: 'A/nose-t', detail: true, limit: 1e7}], ([rl]) => {
        const V = vertsOf(rl).map(p => [p[0], p[1], M * p[2]]), xm = Math.max(...V.map(p => p[0])), ring = V.filter(p => p[0] > xm - 0.03)
        const feet = [...ring].sort((p, q) => p[1] - q[1]).slice(0, 2) // the foot's bottom corners: their middle is the rail's centre
        // the end face's ring lies in a plane square to the route: fit its direction from its two extreme points in plan
        ring.sort((p, q) => p[2] - q[2])
        const lo = ring[0], hi = ring.at(-1), ang = Math.atan2(-(hi[0] - lo[0]), hi[2] - lo[2]) // the face's normal angle
        const cz = (feet[0][2] + feet[1][2]) / 2, cx = (feet[0][0] + feet[1][0]) / 2
        // the rail's centre is uc inside the diverging centreline (toward its curve's centre): back out to the centreline;
        // the angle from the chord between the switch's start and the end (an arc's chord turns half its angle: 33 m of
        // base, where the end face's own 150 mm would leave it to the 0.01 mm rounding of inspect)
        const zc0 = cz - uc * Math.cos(ang), xc0 = cx + uc * Math.sin(ang)
        const angC = 2 * Math.atan2(zc0, xc0 - WA)
        const zc = cz - uc * Math.cos(angC), xc = cx + uc * Math.sin(angC)
        const bb = zc / Math.sin(angC), aa = xc - bb * Math.cos(angC) - WA
        const want = TO.alpha * 180 / Math.PI
        return [{label: 'angle between the routes (end face; from the chord)', got: `${(ang * 180 / Math.PI).toFixed(4)}°; ${(angC * 180 / Math.PI).toFixed(4)}°`, want: `${want.toFixed(4)}° ±0.005`, ok: Math.abs(angC * 180 / Math.PI - want) <= 0.005 && Math.abs(ang * 180 / Math.PI - want) <= 0.01},
            {label: 'diverging end offset b sin alpha', got: `${zc.toFixed(4)} m`, want: `${(TO.a * Math.sin(TO.alpha)).toFixed(4)} ±2 mm`, ok: Math.abs(zc - TO.a * Math.sin(TO.alpha)) <= 2 * MM},
            {label: 'a (toe to the tangents\' crossing) and b', got: `${aa.toFixed(4)} / ${bb.toFixed(4)} m`, want: `${TO.a.toFixed(4)} ±2 mm both`, ok: Math.abs(aa - TO.a) <= 2 * MM && Math.abs(bb - TO.a) <= 2 * MM}]
    })
    if (v !== 'free') {
        // the second track 4.000 from the through track at the far end: the rails' centres at x = L
        // the far end: the second track's rail at 4.000 + uc (siding: its left rail at x = 72) or 4.000 - uc (crossover:
        // track 4's right rail at x = 0), measured at its foot's bottom corners
        const nm = v === 'siding' ? 'after-l' : 'out4-l', xe = v === 'siding' ? L : 0, zc = v === 'siding' ? TRACKS + uc : TRACKS - uc
        const half = 0.075 * Math.cos(Math.atan(1 / 40)), sgn = v === 'siding' ? 1 : -1
        measureAt(b, `the second track at the far end, ${TRACKS.toFixed(3)} m from the through track`, [
            {label: `${nm}: foot's corners at the end, centred on ${zc.toFixed(4)}`, object: nm, where: p => near(p[0], xe, 0.5 * MM) && p[1] < 0.5265, val: p => M * p[2], what: 'min', want: zc - half, tol: 1 * MM},
            {label: `${nm}: ... its other corner`, object: nm, where: p => near(p[0], xe, 0.5 * MM) && p[1] < 0.5265, val: p => M * p[2], what: 'max', want: zc + half, tol: 1 * MM}])
        b.landmark(`${nm}: on the far end`, nm, v === 'siding' ? 'max' : 'min', 'x', xe, 0.5 * MM)
    }
    for (const n of ['in-l-head', 'in-r-head', 'out-l-head']) b.landmark(`${n}: top of rail +0.696`, n, 'max', 'y', 0.696)
    b.landmark('bearers on the ballast\'s depth (300 under them)', 'bearers', 'min', 'y', BALLAST)
    finishProbes(b)
    b.budget(([90000, 35000, 13000][lod]) * (v === 'free' ? 1 : 2.2))
}
