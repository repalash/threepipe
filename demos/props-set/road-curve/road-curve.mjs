/**
 * road-curve: a 90° bend of the roads kit (roads-set.spec.md 1.2), centreline radius 36 m (TxDOT RDM Table 4-4: above
 * the 20 mph minimum of 107 ft; `radius` 24 to 60 in 4 m steps), the road-segment's section swept along the arc: layers,
 * kerbs with radial joints, footways, markings in whole modules round the bend. Origin at the arc centre
 * (meta.origin 'route'); the ends lie on the planes x = 0 and z = 0, the route line at x = R and z = R.
 *
 *     node demos/props-set/run.mjs road-curve [--variant 4-lane]
 */
import {MM} from '../lib.mjs'
import {arc, stations} from '../roads/mesh.mjs'
import {arcStations, roadType, road, fwEnd, CH, FALL, KERB, FW, FORMATION, MARK, touchAll, endSection, finishProbes, roadSectionArea, measureAt, near} from '../roads/kit.mjs'

export const meta = {id: 'road-curve', label: 'Road curve (90°, R 36 m)', ground: false, origin: 'route',
    variants: {'4-lane': {params: {lanes: 4}}}}

export function build(b) {
    const P = b.params, T = roadType(P.lanes ?? 2), R = P.radius ?? 36
    if (R < 24 || R > 60 || (R - 24) % 4) throw new Error('road-curve: radius 24 to 60 in 4 m steps (on the grid)')
    const route = arc([0, 0], R, 0, Math.PI / 2) // (R, 0) to (0, R); its left (toward the centre) is the inner kerb
    // arc steps: two per kerb unit at LOD 0 (122 for R 36: finer than the sag rule's 96), 48, 24; radial joints on stations
    const {st, joints} = arcStations(route.len, b.lod)
    const scaleAt = u => (R - u) / R
    const {parts, marks} = road(b, '', route, st, T, {std: P.markings ?? 'uk', scaleAt, joints})
    const isMark = x => x.startsWith('mark')
    touchAll(b, 'pavement layers, kerbs and units laid against each other', [...parts, ...marks], (a, c) => (isMark(a) || isMark(c)) && [a, c].includes('surface'))
    for (const m of marks) b.allowOverlap(m, 'surface', 'markings are laid 1.5 mm into the surface course (chosen)')
    const fe = fwEnd(T)
    b.landmark('kerb top +0.125', 'l-kerb', 'max', 'y', KERB.up)
    b.landmark('formation -0.420', 'l-sub-e', 'min', 'y', -FORMATION)
    b.landmark(`crown at +${(T.W * FALL).toFixed(4)}`, 'surface', 'max', 'y', T.W * FALL)
    for (const p of parts) { b.landmark(`${p}: ends on x = 0`, p, 'min', 'x', 0); b.landmark(`${p}: ends on z = 0`, p, 'min', 'z', 0) }
    // the centre line in whole modules round the bend, each mark centred in its module (half a gap from each end)
    if (marks.includes('mark-centre')) { const n = Math.round(route.len / 6), m = route.len / n, s0 = (m - 2) / 2, w = T.lanes === 4 ? 0.150 : 0.100
        b.landmark(`mark-centre: ${n} modules of ${m.toFixed(3)} m, its first mark ${s0.toFixed(3)} m from the start`, 'mark-centre', 'min', 'z', (R - w / 2) * Math.sin(s0 / R), 1 * MM) }
    // the kerb faces at the middle of the arc: true concentric arcs at R -+ W
    const r = v => Math.hypot(v[0], v[2]), mid = v => Math.abs(Math.atan2(v[2], v[0]) - Math.PI / 4) < 1.2 * Math.PI / 180
    if (b.lod < 2) measureAt(b, 'kerb faces at the middle of the arc (45°)', [
        {label: `inner kerb face R ${(R - T.W).toFixed(2)}`, object: 'l-kerb', where: v => mid(v) && near(v[1], 0, 0.1 * MM), val: r, what: 'max', want: R - T.W, tol: 2 * MM},
        {label: `outer kerb face R ${(R + T.W).toFixed(2)}`, object: 'r-kerb', where: v => mid(v) && near(v[1], 0, 0.1 * MM), val: r, what: 'min', want: R + T.W, tol: 2 * MM}])
    const ref = roadSectionArea(T)
    endSection(b, 'end section on z = 0', 'z', 0, 1, [-0.5, R - T.C - 0.01], [0.5, R + T.C + 0.01], ref, parts)
    endSection(b, 'end section on x = 0', 'x', 0, 1, [-0.5, R - T.C - 0.01], [0.5, R + T.C + 0.01], ref, parts)
    finishProbes(b)
    const yTop = Math.max(KERB.up + (fe - KERB.w) * FW.fall, T.W * FALL + MARK.up)
    b.envelope([R + T.C, yTop + FORMATION, R + T.C], 5 * MM)
    b.budget([34000, 12500, 4000][b.lod] * (T.lanes === 4 ? 1.3 : 1) * R / 36)
    return b
}
