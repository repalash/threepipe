/**
 * road-segment: a straight road of the roads and rail kit (roads-set.spec.md 1.1), 12 m (or `length` in 12 m steps)
 * along x, centred on its route line. The 2-lane section (CD 127 lanes 3.65, crossfall 1:40, N. Yorks A1 layers), kerbs,
 * footways and edging; UK (TSM ch 5) markings by default. Variants: 4-lane, one-way, cobble (setts), dirt (gravel).
 *
 *     node demos/props-set/run.mjs road-segment [--variant 4-lane|one-way|cobble|dirt|us]
 *
 * Road datum: y = 0 is the road surface at the kerb face; the layers go down to the formation at -0.420, so the piece
 * does not stand on y = 0 (meta.ground false): its datums are checked by landmarks.
 */
import {MM} from '../lib.mjs'
import {line, stations} from '../roads/mesh.mjs'
import {roadType, road, fwEnd, LANE, CH, FALL, KERB, FW, FORMATION, MARK, LAYERS, touchAll, endSection, finishProbes, roadSectionArea,
    measureAt, near, gravelSections, GRAVEL, sectionArea} from '../roads/kit.mjs'

export const meta = {id: 'road-segment', label: 'Road segment (12 m, 2-lane)', ground: false,
    variants: {'4-lane': {params: {lanes: 4}}, 'one-way': {params: {oneway: true}}, cobble: {params: {surface: 'setts'}},
        dirt: {params: {surface: 'gravel'}, lods: [0]}, us: {params: {markings: 'us'}}, 'fault-kerb': {params: {fault: 'kerb'}}}} // dirt: one level (80 triangles: under 1k)

export function build(b) {
    const P = b.params, L = P.length ?? 12, T = roadType(P.lanes ?? 2), surface = P.surface ?? 'asphalt'
    const route = line([-L / 2, 0], [1, 0], L), st = [0, L]
    const {parts, marks, settsEnd} = road(b, '', route, st, T, {surface, std: P.markings ?? 'uk', oneway: !!P.oneway})
    b.tile = {step: [L, 0, 0]}
    if (P.fault === 'kerb') b.run({op: 'transform', object: 'l-kerb', move: [0, 0, 0.005]}) // a planted fault: the left kerb 5 mm out (must fail)
    if (surface === 'gravel') return gravel(b, L, parts)
    const e = T.W - CH, fe = fwEnd(T)
    const isMark = n => n.startsWith('mark')
    touchAll(b, 'pavement layers, kerbs and units laid against each other', [...parts, ...marks],
        (a, c) => (b.lod === 0 && [a, c].includes('setts') && [a, c].includes('sand')) || ((isMark(a) || isMark(c)) && [a, c].includes('surface')))
    if (surface === 'setts' && b.lod === 0) b.allowOverlap('setts', 'sand', 'setts are bedded into the sand (pressed in, up to 2.5 mm under the crown)')
    for (const m of marks) b.allowOverlap(m, 'surface', 'markings are laid 1.5 mm into the surface course (thermoplastic, chosen)')
    // datums (spec 2): channel line, kerb top, crown, formation; carriageway between the kerb faces
    for (const s of ['l', 'r']) {
        b.landmark(`kerb top ${s} at +0.125`, `${s}-kerb`, 'max', 'y', KERB.up)
        b.landmark(`formation ${s} at -0.420 (under the kerb)`, `${s}-sub-e`, 'min', 'y', -FORMATION)
    }
    if (b.lod < 2) {
        b.landmark('left kerb face at z = +W (carriageway 7.300 / 14.600 between faces)', 'l-kerb', 'min', 'z', T.W)
        b.landmark('right kerb face at z = -W', 'r-kerb', 'max', 'z', -T.W)
    } else { // LOD 2: the channel is part of the kerb's section
        b.landmark('left channel edge at z = W - 0.150', 'l-kerb', 'min', 'z', T.W - CH)
        b.landmark('right channel edge at z = -(W - 0.150)', 'r-kerb', 'max', 'z', -T.W + CH)
    }
    const topName = surface === 'setts' ? (b.lod === 0 ? 'setts' : 'setts') : 'surface'
    if (!(surface === 'setts' && b.lod === 0)) b.landmark(`crown at +${(T.W * FALL).toFixed(4)}`, topName, 'max', 'y', T.W * FALL)
    b.landmark('footway from the kerb back (z)', 'l-fw-surf', 'min', 'z', T.W + KERB.w)
    b.landmark(`footway ${fe - KERB.w} m clear (>= 2.000) to the edging`, 'l-fw-surf', 'max', 'z', T.W + fe)
    b.landmark('footway top at the edging (fall 1:50 to the kerb)', 'l-fw-surf', 'max', 'y', KERB.up + (fe - KERB.w) * FW.fall)
    // layers measured at the channel's inner edge (the vertices at z = W - CH) and at the kerb face
    const x0 = -L / 2
    if (b.lod < 2 && surface === 'asphalt') {
        let d = 0
        const rows = []
        for (const [n, t] of LAYERS) {
            const y0 = CH * FALL - d
            rows.push({label: `${n} top at the channel`, object: n, where: v => near(v[0], x0) && near(v[2], e), what: 'max', want: y0},
                {label: `${n} ${t * 1000} mm deep`, object: n, where: v => near(v[0], x0) && near(v[2], e), what: 'span', want: t})
            d += t
        }
        rows.push({label: 'channel line: the channel at the kerb face at y = 0', object: 'l-ch', where: v => near(v[0], x0) && near(v[2], T.W), what: 'max', want: 0},
            {label: 'footway surface at the kerb back = kerb top', object: 'l-fw-surf', where: v => near(v[0], x0) && near(v[2], T.W + KERB.w), what: 'max', want: KERB.up})
        measureAt(b, 'section at the -x end', rows)
    }
    // markings: 3 mm proud; their dash ends on the module (TSM 1008: 2 m mark 4 m gap; 1005: 1 / 5)
    if (marks.length) {
        const std = P.markings ?? 'uk'
        const mk = n => n.includes('centre') ? (std === 'uk' ? 2 : L) : (std === 'uk' ? 1 : 3)
        for (const m of marks) {
            const u = m.endsWith('-l') && m.includes('lane') ? LANE : m.endsWith('-r') && m.includes('lane') ? -LANE : m.includes('centre-l') ? 0.125 : m.includes('centre-r') ? -0.125 : 0
            const w = std === 'us' || m.includes('lane') && false ? 0.150 : (T.lanes === 4 && m.includes('centre') ? 0.150 : 0.100)
            const wd = std === 'us' ? 0.150 : w
            b.landmark(`${m}: top 3 mm over the surface`, m, 'max', 'y', (T.W - Math.max(0, Math.abs(u) - wd / 2)) * FALL + MARK.up, 0.5 * MM)
            b.landmark(`${m}: width ${wd * 1000} mm`, m, 'size', 'z', wd)
            const mod = std === 'uk' ? 6 : 12, len = m.includes('centre') && std === 'us' ? L : mk(m)
            b.landmark(`${m}: first mark centred in its module (from the -x end)`, m, 'min', 'x', -L / 2 + (len < L ? (mod - len) / 2 : 0))
            b.landmark(`${m}: last mark centred in its module (to the +x end)`, m, 'max', 'x', L / 2 - (len < L ? (mod - len) / 2 : 0))
        }
    }
    // end sections (both ends) equal the type's reference section
    // with setts at LOD 0 the end cuts through half setts: the setts layer's area is the setts' own (joints are open)
    const ref = roadSectionArea(T, surface === 'setts' ? 'setts' : 'asphalt') - (settsEnd !== undefined ? 2 * (T.W - CH) * 0.100 - settsEnd : 0)
    for (const [x, dir] of [[-L / 2, 1], [L / 2, -1]])
        endSection(b, `end section at x = ${x}: area = the ${T.lanes}-lane reference`, 'x', x, dir, [-0.5, -T.C - 0.01], [0.5, T.C + 0.01], ref, parts)
    finishProbes(b)
    const yTop = Math.max(KERB.up + (fe - KERB.w) * FW.fall, T.W * FALL + (marks.length ? MARK.up : 0))
    b.envelope([L, yTop + FORMATION, 2 * T.C], 1 * MM)
    const budget = {asphalt: [3000, 1500, 600], setts: [60000, 1500, 600]}[surface]
    b.budget(budget[b.lod] * (T.lanes === 4 ? 1.4 : 1) * L / 12)
    return b
}

function gravel(b, L, parts) {
    const G = GRAVEL
    touchAll(b, 'gravel courses and shoulders laid against each other', parts)
    b.landmark('running surface crown +0.120 (4 % over 3.0 m)', 'wear', 'max', 'y', G.half * G.crown)
    b.landmark('running surface 6.0 m wide', 'wear', 'size', 'z', 2 * G.half)
    b.landmark('shoulder foot 0.375 below the edge', 'sh-l', 'min', 'y', -G.shDrop - G.shBot)
    const ref = sectionArea(Object.values(gravelSections()))
    for (const [x, dir] of [[-L / 2, 1], [L / 2, -1]]) endSection(b, `end section at x = ${x}`, 'x', x, dir, [-1, -G.C - 0.01], [0.5, G.C + 0.01], ref, parts)
    finishProbes(b)
    b.envelope([L, G.half * G.crown + G.shDrop + G.shBot, 2 * G.C], 1 * MM)
    return b
}
