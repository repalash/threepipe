/**
 * stairs: a straight flight for one 3.0 m storey (kit-set.spec.md 1.8), to IRC R311.7: 17 equal risers, 10 in treads
 * with a 1 in nosing, 36 in clear between closed stringers; a handrail on brackets on the wall side (-x) and a guard of
 * balusters on the open side (+x). It climbs towards -z; the footprint is centred.
 */
import {MM, IN} from '../lib.mjs'
import {STOREY} from '../kit/kit.mjs'

const N = 17, R = STOREY / N, G = 10 * IN, NOSE = 1 * IN, CLEAR = 36 * IN // IRC R311.7: riser <= 7 3/4 in, tread >= 10 in
// (chosen) below
const TREAD_T = 32 * MM, RISER_T = 19 * MM, STRINGER = [38 * MM, 0.32], RAIL_H = 0.9 // handrail 34-38 in: 0.9 m = 35.4 in
const RAIL_R = 19 * MM, WALL_GAP = 38 * MM, BAL = 20 * MM, NEWEL = 80 * MM, GUARD_RAIL = [60 * MM, 40 * MM]

/** the flight's layout in its own frame (for the kit house: the floor opening and the headroom probes) */
export function stairsGeometry() {
    const run = (N - 1) * G, zA = (run + RISER_T - NOSE - NEWEL) / 2
    return {N, R, G, NOSE, CLEAR, RISER_T, zA, zT: zA - run, nosing: k => ({y: k * R, z: zA - (k - 1) * G + NOSE})}
}

export const meta = {id: 'stairs', label: 'Stairs (straight flight, one storey)', colors: {'wood-raw': '#b98a5a'}}

export function build(b) {
    const lod = b.lod
    const run = (N - 1) * G
    const zA = (run + RISER_T - NOSE - NEWEL) / 2 // the first riser's face; the footprint runs from the top end to the newel in front of the first nosing
    const zT = zA - run // the top end (the upper floor's edge)
    const xs = CLEAR / 2
    const nosingY = z => R + (zA + NOSE - z) * (R / G) // the line through the nosings
    const step = k => ({front: zA - (k - 1) * G + NOSE, back: zA - k * G, top: k * R})

    // treads and risers (LOD 0, 1); LOD 2: one stepped solid
    if (lod < 2) {
        for (let k = 1; k <= N; k++) {
            const zf = zA - (k - 1) * G
            b.box(`riser-${k}`, 'wood-raw', [-xs, (k - 1) * R, zf - RISER_T], [xs, k === N ? k * R : k * R - TREAD_T, zf])
            if (k < N) {
                const s = step(k)
                b.box(`tread-${k}`, 'wood-raw', [-xs, s.top - TREAD_T, s.back], [xs, s.top, s.front], {round: lod === 0 ? 3 * MM : 0})
                b.contact(`tread-${k}`, `riser-${k}`)
                b.touches(`riser-${k + 1}`, `tread-${k}`, 'the riser stands on the tread behind')
                b.landmark(`tread ${k} top at ${k} x 176.5`, `tread-${k}`, 'max', 'y', s.top)
                b.landmark(`tread ${k} back at ${k} x 254`, `tread-${k}`, 'min', 'z', s.back)
            }
        }
    } else {
        // the flight as one stepped solid: riser faces, treads, the top riser and its board
        const sec = [[zA, 0]]
        for (let k = 1; k < N; k++) {
            const zf = zA - (k - 1) * G
            sec.push([zf, k * R], [zf - G, k * R]) // (no nosing at LOD 2: 25 mm is a pixel there)
        }
        sec.push([zT, STOREY], [zT - RISER_T, STOREY], [zT - RISER_T, 0])
        b.prismX('flight', 'wood-raw', sec, -xs, xs)
        for (const n of ['handrail', 'guard-rail', 'guard-infill', 'newel-*', 'stringer-*']) b.touches(n, 'flight', 'box overlap only')
        b.dropSlot('steel-galv', 'the handrail brackets are a few pixels at the LOD 2 distance')
    }

    // closed stringers: a band along the slope, cut level at the floor and at the upper floor's edge
    const top = z => Math.min(STOREY, nosingY(z) + 0.06)
    const zFloor = zA + NOSE - (STRINGER[1] - R - 0.06) / (R / G)
    const zLevel = zA + NOSE - (STOREY - R - 0.06) / (R / G)
    const sec = [[zA + NOSE, 0], [zA + NOSE, top(zA + NOSE)], [zLevel, STOREY], [zT, STOREY], [zT, top(zT) - STRINGER[1]], [zFloor, 0]]
    for (const [k, s] of [[0, -1], [1, 1]]) {
        b.prismX(`stringer-${k}`, 'wood-raw', sec, s < 0 ? -xs - STRINGER[0] : xs, s < 0 ? -xs : xs + STRINGER[0])
        if (lod < 2) for (let i = 1; i < N; i++) b.touches(`tread-${i}`, `stringer-${k}`, 'the tread is housed against the stringer')
    }

    // wall-side handrail: a round rail RAIL_H above the nosings, on three brackets from the wall (the stringer's face)
    const hx = -xs - STRINGER[0] + WALL_GAP + RAIL_R
    const h0 = step(1).front, h1 = step(N - 1).front
    b.run({op: 'sweep', name: 'handrail', path: [[hx, nosingY(h0) + RAIL_H, h0], [hx, nosingY(h1) + RAIL_H, h1]], radius: RAIL_R, steps: [16, 8, 6][lod], capEnds: true})
    b.add('handrail', 'trim')
    if (lod < 2) for (const f of [0.1, 0.5, 0.9]) {
        // the rail slopes: its underside is RAIL_R / cos(slope) below its axis, and it rises over the bracket's 30 mm
        const z = h0 + (h1 - h0) * f, y = nosingY(z) + RAIL_H - RAIL_R / Math.cos(Math.atan(R / G)) - 15 * MM * (R / G) - 0.5 * MM
        const n = `bracket-${f}`
        b.box(n, 'steel-galv', [-xs - STRINGER[0], y - 50 * MM, z - 15 * MM], [hx, y, z + 15 * MM])
        b.touches(n, 'handrail', 'the bracket holds the rail'); b.touches(n, 'stringer-0', 'box overlap only: the bracket is above the stringer')
    }

    // open-side guard: newels at the ends, a sloped rail, three balusters a tread (a 4 in sphere does not pass)
    const gx = xs - NEWEL / 2 // the guard's line: the newels stand inside the stringer
    b.box('newel-0', 'trim', [gx - NEWEL / 2, 0, zA + NOSE], [gx + NEWEL / 2, R + RAIL_H + 0.1, zA + NOSE + NEWEL])
    const sN = step(N - 1)
    b.box('newel-1', 'trim', [gx - NEWEL / 2, sN.top, sN.back], [gx + NEWEL / 2, sN.top + RAIL_H + 0.1, sN.back + NEWEL])
    b.touches('newel-0', 'tread-1', 'the newel stands in front of the first nosing'); b.touches('newel-1', 'tread-16', 'on the top tread')
    const ga = zA + NOSE, gb = sN.back + NEWEL // between the newels
    const railBand = (dy0, dy1) => [[gb, nosingY(gb) + RAIL_H + dy0], [ga, nosingY(ga) + RAIL_H + dy0], [ga, nosingY(ga) + RAIL_H + dy1], [gb, nosingY(gb) + RAIL_H + dy1]]
    b.prismX('guard-rail', 'trim', railBand(-GUARD_RAIL[1], 0), gx - GUARD_RAIL[0] / 2, gx + GUARD_RAIL[0] / 2)
    b.touches('guard-rail', 'newel-*', 'the rail runs into the newels')
    const balusters = []
    if (lod === 0) {
        for (let k = 1; k < N; k++) for (let i = 0; i < 3; i++) {
            const s = step(k), z = s.front - NOSE - G * (i + 0.5) / 3
            if (z < gb + 1e-3 || z > ga - 1e-3) continue
            const n = `baluster-${k}-${i}`
            b.box(n, 'trim', [gx - BAL / 2, s.top, z - BAL / 2], [gx + BAL / 2, nosingY(z + BAL / 2) + RAIL_H - GUARD_RAIL[1] + 5 * MM, z + BAL / 2])
            b.contact(n, `tread-${k}`)
            b.allowOverlap(n, 'guard-rail', 'housed 5 mm into the rail')
            balusters.push(n)
        }
        b.gapsUnder('guard: no gap passes a 4 in sphere', balusters, 'z', 4 * IN)
    } else {
        const infill = [[gb, nosingY(gb)], [ga, nosingY(ga)], ...railBand(-GUARD_RAIL[1], -GUARD_RAIL[1]).slice(2).reverse().map(p => p)]
        b.prismX('guard-infill', 'trim', [[gb, nosingY(gb) + 0.02], [ga - NOSE, nosingY(ga - NOSE) + 0.02], [ga - NOSE, nosingY(ga - NOSE) + RAIL_H - GUARD_RAIL[1]], [gb, nosingY(gb) + RAIL_H - GUARD_RAIL[1]]], gx - 4 * MM, gx + 4 * MM)
        void infill
        b.touches('guard-infill', 'guard-rail', 'under the rail')
        b.touches('guard-infill', 'tread-*', 'clear of the nosings (box overlap only)'); b.touches('guard-infill', 'riser-*', 'box overlap only')
    }

    // the sloped rails pass over the treads and risers: their boxes overlap, the parts must not (real intersections)
    for (const r of ['handrail', 'guard-rail']) for (const t of ['tread-*', 'riser-*', 'stringer-*']) b.touches(r, t, 'box overlap only: the rail runs above')
    const yMax = Math.max(sN.top + RAIL_H + 0.1, nosingY(h1) + RAIL_H + RAIL_R, nosingY(gb) + RAIL_H)
    b.envelope([CLEAR + 2 * STRINGER[0], yMax, run + RISER_T + NOSE + NEWEL], 1 * MM)
    b.landmark(`riser ${(R * 1000).toFixed(1)} mm (max 196.9)`, lod < 2 ? 'riser-1' : 'flight', lod < 2 ? 'size' : 'min', 'y', lod < 2 ? R - TREAD_T : 0, 0.5 * MM)
    b.landmark('clear width 36 in between the stringers', 'stringer-1', 'min', 'x', CLEAR / 2)
    b.landmark('the top tread at 16 risers', lod < 2 ? 'tread-16' : 'flight', 'max', 'y', lod < 2 ? 16 * R : STOREY)
    b.budget([4000, 1000, 300][lod])
    return b
}
