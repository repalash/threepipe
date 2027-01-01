/**
 * rail-curve: 15° of a 300 m curve (roads-set.spec.md 1.8; TSI 4.2.3.4: R >= 150 m; the turnout's own radius), the plain
 * track swept along the arc: 131 radial sleepers at 0.5995 m on the centreline, the bed uniform with the straight
 * track's, no cant (answer 7). Origin at the arc centre (meta.origin 'route'); `from` (0, 15, ... 75°) builds the k-th
 * segment in place, so six placements with the same transform make a 90° bend whose ends lie on z = 0 and x = 0, the
 * centreline at radius 300 from the grid node. Variant `double`: tracks on R 300 and 304.
 *
 *     node demos/props-set/run.mjs rail-curve [--variant double|from75]
 */
import {MM} from '../lib.mjs'
import {arc, stations} from '../roads/mesh.mjs'
import {touchAll, probe, finishProbes, measureAt, near, vertsOf} from '../roads/kit.mjs'
import {track, trackOverlaps, restsOn, railOffset, GAUGE, GAUGE_DEPTH, INCL, BED, CRIB, SLEEPER, BALLAST, FOOT_Y, TRACKS, RAIL_AREA} from '../roads/rail.mjs'

export const R = 300, SEG = 15, N_SLEEPERS = 131
export const meta = {id: 'rail-curve', label: 'Rail curve (15° of R 300 m)', origin: 'route',
    variants: {double: {params: {double: true}}, from75: {params: {from: 75}}}}

export function build(b) {
    const P = b.params, from = P.from ?? 0, dbl = !!P.double
    if (from % SEG || from < 0 || from > 75) throw new Error('rail-curve: from is 0, 15, ... 75')
    const Rr = dbl ? R + TRACKS / 2 : R, tracks = dbl ? [TRACKS / 2, -TRACKS / 2] : [0] // the route between the two tracks
    const a0 = from * Math.PI / 180, sw = SEG * Math.PI / 180
    const route = arc([0, 0], Rr, a0, sw) // counter-clockwise: its left (u > 0) toward the centre
    const L = route.len, pitch = L / N_SLEEPERS
    const ss = Array.from({length: N_SLEEPERS}, (_, k) => (k + 0.5) * pitch)
    // the rails' stations: at every sleeper while there are pads (the chords then pass over each pad's centre), every
    // 10th at LOD 2 (6 m chords: 15 mm sag at 707 m, under a pixel)
    const every = [1, 1, 10][b.lod]
    const railSt = [0, ...ss.filter((_, k) => k % every === 0), L]
    const T = track(b, '', route, 0, L, {ss, tracks, seed: (P.seed ?? 1) + from, railSt})
    trackOverlaps(b, '', T)
    touchAll(b, 'pads on sleepers, rails on pads, the head band on its rail', T.parts.filter(x => !x.endsWith('ballast')),
        (a, c) => { const has = k => [a, c].some(x => x.includes(k)); return has('clips') && (has('shoulders') || has('rail')) || has('shoulders') && has('sleepers') })
    for (const r of T.rails) {
        b.landmark(`${r.head}: top of rail +0.696`, r.head, 'max', 'y', 0.696)
        if (b.lod < 2) { restsOn(b, r.pad, 'sleepers'); restsOn(b, r.name, r.pad) } else restsOn(b, r.name, 'sleepers')
    }
    // the ends: the start on its radial plane (z = 0 for the first segment), the 6th segment's end on x = 0
    const ends = T.parts.filter(p => /ballast|rail|head/.test(p))
    if (from === 0) for (const p of ends) b.landmark(`${p}: starts on z = 0`, p, 'min', 'z', 0)
    if (from === 75) for (const p of ends) b.landmark(`${p}: the 90° bend ends on x = 0`, p, 'min', 'x', 0)
    const {uc} = railOffset(b.lod)
    // the centreline radius at the start, middle and end: the mean radius of each track's two rail feet (their
    // lowest vertices), and the gauge 14 mm under the running surface across the radius at the start (axis-aligned
    // there for the first and the last segment)
    const ang = v => Math.atan2(v[2], v[0]), rad = v => Math.hypot(v[0], v[2])
    const atAng = (v, a) => Math.abs(ang(v) - a) < 1e-6 * 50
    b.verify('track centreline radius 300.000 (start, middle, end)', T.rails.map(r => ({op: 'inspect', object: r.name, detail: true, limit: 1e7})), res => {
        const out = []
        for (const tc of tracks) {
            const idx = T.rails.map((r, i) => r.tc === tc ? i : -1).filter(i => i >= 0)
            const radii = (i, a) => { const V = vertsOf(res[i]).filter(v => v[1] < FOOT_Y + 0.003); let best = null, bd = Infinity; for (const v of V) { const d = Math.abs(ang(v) - a); if (d < bd - 1e-6) { bd = d; best = [] } if (Math.abs(d - bd) < 1e-6) best.push(rad(v)) } return (Math.min(...best) + Math.max(...best)) / 2 }
            for (const [lbl, a] of [['start', a0], ['middle', a0 + (railSt[Math.floor(railSt.length / 2)] / L) * sw], ['end', a0 + sw]]) {
                const rc = (radii(idx[0], a) + radii(idx[1], a)) / 2, want = Rr - tc
                out.push({label: `track on R ${want}: ${lbl}`, got: `${rc.toFixed(4)} m`, want: `${want.toFixed(3)} ±1 mm`, ok: Math.abs(rc - want) <= 1 * MM})
            }
        }
        return out
    })
    if (from === 0) for (const tc of tracks) {
        const y = 0.696 - GAUGE_DEPTH, z = 0.0005, dz = 0.1, rr = Rr - tc, g = GAUGE / 2, e = 0.25 * MM, rs = T.rails.filter(r => r.tc === tc).map(r => r.name)
        probe(b, `gauge on R ${rr}: 1434.5 mm between the gauge faces is clear (no widening)`, [rr - g + e, y - 0.0005, z], [rr + g - e, y + 0.0005, z + dz], {names: rs})
        probe(b, `gauge on R ${rr}: 1435.5 mm meets the inner rail`, [rr - g - e, y - 0.0005, z], [rr, y + 0.0005, z + dz], {clear: false, names: rs})
        probe(b, `gauge on R ${rr}: 1435.5 mm meets the outer rail`, [rr, y - 0.0005, z], [rr + g + e, y + 0.0005, z + dz], {clear: false, names: rs})
    }
    // 131 sleepers, each radial within 0.1°: the long axis of each sleeper's base (its four lowest corners' two ends)
    b.verify(`${N_SLEEPERS} sleepers, radial within 0.1°, at ${(pitch * 1000).toFixed(1)} mm on the centreline`, [{op: 'inspect', object: 'sleepers', detail: true, limit: 1e7}], ([r]) => {
        const V = vertsOf(r).filter(v => near(v[1], BALLAST))
        const groups = new Map()
        for (const v of V) { const k = Math.round((ang(v) - a0) / sw * N_SLEEPERS - 0.5); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(v) }
        let worst = 0, worstP = 0
        const cs = []
        for (const [, g] of groups) {
            // the base's centre and its long axis: the inner end and the outer end (by radius)
            g.sort((p, q) => rad(p) - rad(q))
            const inner = g.slice(0, g.length / 2 >= 2 ? 2 : 1), outer = g.slice(-2)
            const mid = q => [q.reduce((s, v) => s + v[0], 0) / q.length, q.reduce((s, v) => s + v[2], 0) / q.length]
            const pi = mid(inner), po = mid(outer), c = [(pi[0] + po[0]) / 2, (pi[1] + po[1]) / 2]
            const axis = Math.atan2(po[1] - pi[1], po[0] - pi[0]), radial = Math.atan2(c[1], c[0])
            worst = Math.max(worst, Math.abs(((axis - radial + 3 * Math.PI) % (2 * Math.PI)) - Math.PI))
            cs.push(Math.atan2(c[1], c[0]))
        }
        cs.sort((x, y) => x - y)
        for (let i = 1; i < cs.length; i++) worstP = Math.max(worstP, Math.abs((cs[i] - cs[i - 1]) * Rr - pitch))
        const deg = worst * 180 / Math.PI
        return {got: `${groups.size} sleepers, ${deg.toFixed(3)}° off radial at most, pitch off ${(worstP / MM).toFixed(2)} mm`, want: `${N_SLEEPERS}, <= 0.1°, ±0.5 mm`, ok: groups.size === N_SLEEPERS && deg <= 0.1 && worstP <= 0.5 * MM}
    })
    b.landmark('sleepers: bases 300 above the formation', 'sleepers', 'min', 'y', BALLAST)
    b.landmark('ballast on the formation', 'ballast', 'min', 'y', 0)
    if (from === 0) measureAt(b, 'ballast section at the start (z = 0)', [
        {label: `bed ${(2 * BED.ub + (tracks.length - 1) * TRACKS).toFixed(3)} at the formation`, object: 'ballast', where: v => near(v[2], 0) && near(v[1], 0), axis: 0, what: 'span', want: 2 * BED.ub + (tracks.length - 1) * TRACKS},
        {label: 'top at 0.475, 400 past the sleeper ends', object: 'ballast', where: v => near(v[2], 0) && near(v[1], CRIB), axis: 0, what: 'span', want: 2 * BED.ut + (tracks.length - 1) * TRACKS},
    ])
    finishProbes(b)
    b.budget([150000, 55000, 5000][b.lod] * tracks.length)
    return b
}
