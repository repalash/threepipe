/**
 * rail-track: ballasted plain track of the roads and rail kit (roads-set.spec.md 1.7): 12 m (or `length` in 12 m steps)
 * along x, 60E1 rails inclined 1:40 at 1435 mm gauge on 10 mm pads on 20 B70-class sleepers at 600 mm, in a ballast bed
 * 4.825 m wide at the formation (y = 0), its top faceted at LOD 0 and 1. Variant `double`: two tracks at 4.0 m on one
 * bed (8.825 m).
 *
 *     node demos/props-set/run.mjs rail-track [--variant double]
 */
import {MM} from '../lib.mjs'
import {line, stations} from '../roads/mesh.mjs'
import {touchAll, probe, finishProbes, measureAt, near, vertsOf} from '../roads/kit.mjs'
import {track, trackOverlaps, restsOn, railOffset, rail60E1, toTrack, GAUGE, GAUGE_DEPTH, INCL, BED, CRIB, SLEEPER, BALLAST, FOOT_Y, TRACKS, RAIL_AREA} from '../roads/rail.mjs'

export const meta = {id: 'rail-track', label: 'Rail track (12 m, ballasted)', variants: {double: {params: {double: true}},
    'fault-sleeper': {params: {fault: 'sleeper'}}, 'fault-gauge': {params: {fault: 'gauge'}}}} // fault-*: planted faults, must fail

/** the sleepers' centres on a 12 m module: the first 0.3 m from the start, 0.6 m apart (20 per 12 m) */
export const sleeperStations = (L, s0 = 0) => Array.from({length: Math.round(L / SLEEPER.pitch)}, (_, k) => s0 + SLEEPER.pitch / 2 + k * SLEEPER.pitch)

export function build(b) {
    const P = b.params, L = P.length ?? 12, tracks = P.double ? [TRACKS / 2, -TRACKS / 2] : [0]
    const route = line([-L / 2, 0], [1, 0], L)
    const ss = sleeperStations(L)
    if (P.fault === 'sleeper') ss[5] += 0.010 // a planted fault: one sleeper 10 mm out of its pitch
    const T = track(b, '', route, 0, L, {ss, tracks, seed: P.seed ?? 1})
    if (P.fault === 'gauge') for (const n of ['rail-r', 'head-r', 'pad-r', 'clips-r', 'shoulders-r']) b.run({op: 'transform', object: n, move: [0, 0, -0.001]}) // a planted fault: 1 mm wide to gauge
    trackChecks(b, T, {L, tracks, n: ss.length})
    b.tile = {step: [L, 0, 0]}
    finishProbes(b)
    const w = 2 * BED.ub + (tracks.length - 1) * TRACKS
    b.envelope([L, T.top, w], 1 * MM)
    b.budget([24000, 9000, 1500][b.lod] * (L / 12) * tracks.length)
    return b
}

/** the plain track's checks (spec 2): gauge, rail section and inclination, sleepers, pads, rails on pads, ballast bed */
export function trackChecks(b, T, {L, tracks, n, x0 = -L / 2, p = ''}) {
    trackOverlaps(b, p, T)
    touchAll(b, 'pads on sleepers, rails on pads, the head band on its rail', T.parts.filter(x => !x.endsWith('ballast')),
        (a, c) => { const has = k => [a, c].some(x => x.includes(k)); return has('clips') && (has('shoulders') || has('rail')) || has('shoulders') && has('sleepers') })
    const lod = b.lod, {uc} = railOffset(lod)
    for (const r of T.rails) {
        b.landmark(`${r.head}: top of rail +0.696`, r.head, 'max', 'y', 0.696)
        b.landmark(`${r.name}: rail ends on the piece ends (x)`, r.name, 'size', 'x', L)
        if (lod < 2) { restsOn(b, r.pad, `${p}sleepers`); restsOn(b, r.name, r.pad) } else restsOn(b, r.name, `${p}sleepers`)
    }
    // gauge: 14 mm under the running surface, a 1 mm slab between the gauge faces is clear when 0.25 mm narrower than
    // 1435 and meets both rails when 0.25 mm wider (each half)
    for (const tc of tracks) {
        const y = 0.696 - GAUGE_DEPTH, x = x0 + L / 2
        const g = GAUGE / 2, e = 0.25 * MM, rs = T.rails.filter(r => r.tc === tc).map(r => r.name)
        probe(b, `gauge (track at ${tc}): 1434.5 mm between the gauge faces is clear`, [x - 0.5, y - 0.0005, tc - g + e], [x + 0.5, y + 0.0005, tc + g - e], {names: rs})
        probe(b, `gauge (track at ${tc}): 1435.5 mm meets the left rail`, [x - 0.5, y - 0.0005, tc], [x + 0.5, y + 0.0005, tc + g + e], {clear: false, names: rs})
        probe(b, `gauge (track at ${tc}): 1435.5 mm meets the right rail`, [x - 0.5, y - 0.0005, tc - g - e], [x + 0.5, y + 0.0005, tc], {clear: false, names: rs})
    }
    // the rail's section, measured in its own leaning frame at the start of the piece: height, foot, head, web
    const r0 = T.rails[0], back = ([u, v]) => { // world (u, v) -> rail local (w, h)
        const du = u - (r0.tc + r0.sg * uc), dv = v - FOOT_Y, c = Math.cos(INCL), s = Math.sin(INCL)
        return [du * c + r0.sg * dv * s, -r0.sg * du * s + dv * c].map((x, i) => i === 0 ? r0.sg * x : x)
    }
    if (lod < 2) {
        const end = v => near(v[0], x0)
        const loc = v => back([v[2], v[1]])
        measureAt(b, `60E1 section (${r0.name}, at the start, in its leaning frame)`, [
            {label: 'height 172 (with the head band)', object: r0.head, where: end, val: v => loc(v)[1], what: 'max', want: 0.172},
            {label: 'foot 150', object: r0.name, where: v => end(v) && loc(v)[1] < 0.001, val: v => loc(v)[0], what: 'span', want: 0.150},
            {label: 'head 72', object: r0.name, where: v => end(v) && loc(v)[1] > 0.140 && loc(v)[1] < 0.160, val: v => loc(v)[0], what: 'span', want: 0.072},
            {label: 'web 16.5', object: r0.name, where: v => end(v) && loc(v)[1] > 0.035 && loc(v)[1] < 0.117 && Math.abs(loc(v)[0]) < 0.01, val: v => loc(v)[0], what: 'span', want: 0.0165},
        ])
        // inclination 1:40 from the foot's two bottom corners; the section's area against 60E1's mass
        b.verify(`${r0.name}: inclination 1:40 (the foot's bottom), section area = 60.21 kg/m of steel`, [{op: 'inspect', object: r0.name, detail: true, limit: 1e7}, {op: 'measure', mode: 'topology', object: r0.name}, {op: 'measure', mode: 'topology', object: r0.head}], ([ri, rb, rh]) => {
            const V = vertsOf(ri).filter(v => near(v[0], x0))
            const foot = V.filter(v => v[1] < FOOT_Y + 0.004 && v[1] > FOOT_Y - 0.004).sort((a, c) => a[2] - c[2])
            const a = foot[0], c = foot.at(-1), ang = Math.atan2(c[1] - a[1], c[2] - a[2]) * 180 / Math.PI * Math.sign(r0.tc + r0.sg * uc)
            const A = ((rb?.data?.[0]?.volume ?? 0) + (rh?.data?.[0]?.volume ?? 0)) / L
            const want = Math.atan(1 / 40) * 180 / Math.PI
            return [{label: 'inclination', got: `${ang.toFixed(3)}°`, want: `${want.toFixed(3)}° ±0.1`, ok: Math.abs(Math.abs(ang) - want) <= 0.1},
                {label: 'area', got: `${(A * 1e6).toFixed(0)} mm²`, want: `${(RAIL_AREA * 1e6).toFixed(0)} mm² ±1 %`, ok: Math.abs(A - RAIL_AREA) <= 0.01 * RAIL_AREA}]
        })
    }
    // sleepers: count and pitch (their centres from the vertices), seated at 0.300 on the ballast's depth
    b.landmark('sleepers: bases 300 above the formation (the ballast under them)', `${p}sleepers`, 'min', 'y', BALLAST)
    b.verify(`${n} sleepers at 600 mm`, [{op: 'inspect', object: `${p}sleepers`, detail: true, limit: 1e7}], ([r]) => {
        const xs = [...new Set(vertsOf(r).filter(v => near(v[1], BALLAST)).map(v => Math.round(v[0] * 1e4) / 1e4))].sort((a, c) => a - c)
        const c = []; for (let i = 0; i + 1 < xs.length; i += 2) c.push((xs[i] + xs[i + 1]) / 2)
        const d = c.slice(1).map((v, i) => v - c[i]), worst = Math.max(...d.map(x => Math.abs(x - SLEEPER.pitch)))
        return {got: `${c.length} sleepers, pitch off by ${(worst / MM).toFixed(2)} mm at most`, want: `${n}, 600 ±0.1`, ok: c.length === n && worst <= 0.1 * MM}
    })
    // the bed: 4.825 (8.825) at the formation, its top 3.4 (7.4) wide at the crib (0.400 past the sleeper ends), 1 in 1.5
    const w = 2 * BED.ub + (tracks.length - 1) * TRACKS
    b.landmark(`ballast: ${w.toFixed(3)} m at the formation`, `${p}ballast`, 'size', 'z', w, 2 * MM)
    b.landmark('ballast on the formation (y = 0)', `${p}ballast`, 'min', 'y', 0)
    measureAt(b, 'ballast section at the start (exact there: its facets are inside)', [
        {label: 'crib and shoulder top 0.475 (the sleeper centre top)', object: `${p}ballast`, where: v => near(v[0], x0), what: 'max', want: CRIB},
        {label: `top ${(2 * BED.ut + (tracks.length - 1) * TRACKS).toFixed(3)} wide: shoulders 400 past the sleeper ends`, object: `${p}ballast`, where: v => near(v[0], x0) && near(v[1], CRIB), axis: 2, what: 'span', want: 2 * BED.ut + (tracks.length - 1) * TRACKS},
    ])
}
