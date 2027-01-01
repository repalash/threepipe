/**
 * sidewalk: the road's kerb edge as a piece of its own (roads-set.spec.md 1.6): channel row, half-battered kerb on its
 * bed, footway layers falling 1:50 to the kerb, edging. 12 m along x; origin on the kerb face line (z = 0, the road on
 * +z, the footway on -z), the road datum y = 0 at the kerb face. Variants: corner (a 90° return of radius 6.0, the
 * junctions' kerb return, origin at its centre), dropped (a pedestrian dropped kerb, Inclusive Mobility 4.11), driveway
 * (a vehicle crossover).
 *
 *     node demos/props-set/run.mjs sidewalk [--variant corner|dropped|driveway]
 */
import {MM} from '../lib.mjs'
import {line, arc, stations} from '../roads/mesh.mjs'
import {tactile, arcStations, edgeSections, edgeAlong, KERB, FW, CH, FALL, FORMATION, roadType, fwEnd, sectionArea, touchAll, endSection, finishProbes, measureAt, near} from '../roads/kit.mjs'

export const meta = {id: 'sidewalk', label: 'Sidewalk and kerb (12 m)', ground: false, origin: 'route', lods: [0, 1],
    variants: {corner: {params: {variant: 'corner'}}, dropped: {params: {variant: 'dropped'}}, driveway: {params: {variant: 'driveway'}}}}

export const R_RETURN = 6.0 // kerb returns (Manual for Streets 6.3: 1 to 7 m; 6.0 chosen)
/** a dropped kerb's plan along the kerb (s from the piece's start): flush (or low) units, two transition kerbs each side */
export function dropPlan(kind, mid, unit = KERB.unit + KERB.joint) {
    const flush = kind === 'driveway' ? {w: 3.6, kt: 0.025} : {w: 2.4, kt: 0.006} // IM 4.11: flush ±6 mm, 2.4 m (chosen); driveway 25 mm (chosen)
    const a = mid - flush.w / 2, c = mid + flush.w / 2, t = 2 * unit
    const kt = s => s <= a - t || s >= c + t ? KERB.up : s >= a && s <= c ? flush.kt : s < a ? KERB.up + (flush.kt - KERB.up) * (s - (a - t)) / t : flush.kt + (KERB.up - flush.kt) * (s - c) / t
    return {a, c, t, kt, flush, knees: [a - t, a - unit, a, c, c + unit, c + t]}
}
/** the footway surface beside a dropped kerb: the normal 1:50 fall, or a 1:12 ramp up from the kerb top where lower */
export const rampTop = kt => w => Math.min(KERB.up + (w - KERB.w) * FW.fall, kt + (w - KERB.w) / 12)
/** the footway's nodes across: the kerb back, the haunch's back, the ramp's knee (where it meets the 1:50 fall; held at
 *  0.3 m or more where there is no drop), the footway's end. Both pieces of the surface are planes between them. */
export const rampNodes = (kt, fe) => [KERB.w, KERB.w + 0.1, Math.min(fe - 0.1, Math.max(0.3, KERB.w + (KERB.up - kt) / (1 / 12 - FW.fall))), fe]

export function build(b) {
    const v = b.params.variant ?? 'straight', T = roadType(2), fe = fwEnd(T), L = 12
    const ref = sectionArea(Object.values(edgeSections({fe, lod: v === 'corner' ? b.lod : Math.min(b.lod, 0)})))
    let parts, route
    if (v === 'corner') {
        route = arc([0, 0], R_RETURN, Math.PI, Math.PI / 2) // (-6, 0) to (0, -6), the footway toward the centre
        const {st, joints} = arcStations(route.len, b.lod, {m: 4, coarse: [12, 6]}) // 40 steps at LOD 0 (sag 1.2 mm), 12
        parts = edgeAlong(b, '', route, st, {sgn: 1, off: 0, edge: {fe}, joints})
        touchAll(b, 'kerb, bed and footway layers laid against each other', parts)
        b.landmark('kerb top +0.125', 'kerb', 'max', 'y', KERB.up)
        b.landmark('formation -0.420', 'sub-e', 'min', 'y', -FORMATION)
        // the return's kerb face on R 6.000 (at the arc's middle, the 45° radial), ends on x = 0 and z = 0
        measureAt(b, 'return radius', [{label: 'kerb face radius at 45° (6.000)', object: 'kerb', where: v => near(Math.abs(v[0]), Math.abs(v[2]), 2 * MM) && near(v[1], 0, 0.1 * MM), axis: 0, what: 'min',
            want: -R_RETURN * Math.SQRT1_2, tol: 2 * MM}])
        for (const p of parts) { b.landmark(`${p}: ends on x = 0`, p, 'max', 'x', 0); b.landmark(`${p}: ends on z = 0`, p, 'max', 'z', 0) }
        endSection(b, 'end section on x = 0', 'x', 0, -1, [-0.5, -R_RETURN - 0.2], [0.5, -R_RETURN + 2.6], ref, parts)
        endSection(b, 'end section on z = 0', 'z', 0, -1, [-0.5, -R_RETURN - 0.2], [0.5, -R_RETURN + 2.6], ref, parts)
        finishProbes(b)
        b.envelope([R_RETURN + CH, KERB.up + (fe - KERB.w) * FW.fall + FORMATION, R_RETURN + CH], 1 * MM)
        b.budget(b.lod === 0 ? 4500 : 1300) // measured (the spec's 900 / 300 is the straight piece): 24 arc steps and the joints' stations
        return b
    }
    route = line([-L / 2, 0], [1, 0], L)
    const unit = KERB.unit + KERB.joint
    let st = [0, L], edgeAt, jointsAt, plan
    if (v === 'dropped' || v === 'driveway') {
        plan = dropPlan(v, L / 2)
        const breaks = plan.knees
        // stations at the knees only: between them the kerb top, the ramp's knee and so the whole section move linearly
        st = [0, L, ...plan.knees]
        st = [...new Set(st.map(x => +x.toFixed(6)))].sort((x, y) => x - y)
        edgeAt = fr => { const kt = plan.kt(fr.s); return {kt, top: rampTop(kt), nodes: rampNodes(kt, fe)} }
        // joints: regular units up to the transitions, then the two transition units, the flush units, and back
        const reg = (x0, x1) => { const n = Math.max(1, Math.round((x1 - x0) / unit)); return Array.from({length: n + 1}, (_, k) => x0 + k * (x1 - x0) / n) }
        const nF = Math.round(plan.flush.w / 0.9)
        const cutsK = [...reg(0, plan.knees[0]), plan.knees[1], ...Array.from({length: nF + 1}, (_, k) => plan.a + k * plan.flush.w / nF), plan.knees[4], ...reg(plan.knees[5], L)]
        const cuts = [...new Set(cutsK.map(x => +x.toFixed(6)))].sort((x, y) => x - y)
        const toUnits = cs => cs.slice(0, -1).map((x, k) => [k === 0 ? x : x + KERB.joint / 2, k === cs.length - 2 ? cs[k + 1] : cs[k + 1] - KERB.joint / 2])
        jointsAt = key => key === 'kerb' ? toUnits(cuts) : null
    }
    // LOD 1 is the sidewalk's last level (37 m: the 20 mm surface course is under a pixel): its sections merged (as LOD 2
    // of the road pieces)
    const opts = {sgn: -1, off: 0, edge: {fe, ...(b.lod >= 1 ? {lod: 2} : {})}, edgeAt}
    if (jointsAt) opts.jointsAt = k => k === 'kerb' ? jointsAt(k) : unitsReg(st, L)
    parts = edgeAlong(b, '', route, st, opts)
    // tactile blister paving over the pedestrian drop's flush width, 1200 deep (DfT 2021, 2.4.2); none at a driveway
    if (v === 'dropped') parts.push(...tactile(b, '', route, plan.a, plan.c, rampTop(plan.flush.kt), {sgn: -1, fw: b.lod === 0 ? ['fw-surf', 'fw-bin'] : ['fw-surf'], merged: b.lod > 0}))
    touchAll(b, 'kerb, bed, footway layers and tactile slabs laid against each other', parts, (a, c) => [a, c].includes('blisters') && [a, c].includes('tactile'))
    b.tile = {step: [L, 0, 0]}
    if (b.lod === 0) b.landmark('kerb face at z = 0 (the origin line)', 'kerb', 'max', 'z', 0)
    else b.landmark('channel edge at z = 0.150 (the channel is part of the kerb\'s section at LOD 1)', 'kerb', 'max', 'z', CH)
    b.landmark('formation -0.420', 'sub-e', 'min', 'y', -FORMATION)
    b.landmark('kerb top +0.125', 'kerb', 'max', 'y', KERB.up)
    b.landmark(`footway ${(fe - KERB.w).toFixed(3)} m clear (>= 2.000)`, 'fw-surf', 'size', 'z', fe - KERB.w)
    b.landmark('footway top at the edging (fall 1:50)', 'fw-surf', 'max', 'y', KERB.up + (fe - KERB.w) * FW.fall)
    const rows = [{label: 'channel line: the channel at the kerb face at y = 0', object: b.lod === 0 ? 'ch' : 'kerb', where: p => near(p[0], -L / 2) && near(p[2], 0) && p[1] > -0.01, what: 'max', want: 0}]
    if (plan) {
        const kind = v === 'dropped' ? 'flush (Inclusive Mobility: flush ±6 mm)' : 'driveway upstand 25 mm'
        rows.push({label: `kerb top in the ${plan.flush.w} m drop: ${kind}`, object: 'kerb', where: p => p[0] >= plan.a - L / 2 - 1e-6 && p[0] <= plan.c - L / 2 + 1e-6 && p[2] < -0.05, what: 'max', want: plan.flush.kt},
            {label: `the drop is ${plan.flush.w} m long at its low height${b.lod === 0 ? ' (less the 8 mm joints at its ends)' : ''}`, object: 'kerb', where: p => near(p[1], plan.flush.kt, 0.05 * MM) && p[2] < -0.1, axis: 0, what: 'span', want: plan.flush.w - (b.lod === 0 ? KERB.joint : 0)})
        // the ramps: the footway's slope across (down to the kerb) <= 1:12, and along the kerb (the side transitions) <= 1:11
        b.verify('dropped kerb ramps', [{op: 'inspect', object: 'fw-surf', detail: true, limit: 1e7}, {op: 'inspect', object: 'kerb', detail: true, limit: 1e7}, ...(v === 'dropped' ? [{op: 'inspect', object: 'tactile', detail: true, limit: 1e7}] : [])], ([rf, rk, rt]) => {
            // the footway outside the tactile slabs (the hole's edges are not the walking surface; the slabs' own fall is
            // the ramp's, checked with them)
            const V = vertsOfAny(rf).filter(p => p[1] > 0 && !(p[0] > plan.a - L / 2 - 0.01 && p[0] < plan.c - L / 2 + 0.01 && -p[2] < KERB.w + 1.2 + 0.01))
            const across = Math.max(slopes(V, 0, 2), rt ? slopes(vertsOfAny(rt).filter(p => p[1] > -0.01), 0, 2) : 0), along = slopes(vertsOfAny(rk).filter(p => p[2] < -0.1 && p[1] > 0.002), 2, 0)
            // heights are rounded to 0.01 mm by inspect: a slope between vertices 0.1 m apart is good to ±2e-4
            return [{label: 'steepest fall across the footway', got: `1:${(1 / across).toFixed(2)}`, want: '<= 1:12 (±2e-4: inspect rounds heights to 0.01 mm)', ok: across <= 1 / 12 + 2e-4},
                {label: 'steepest side transition along the kerb', got: `1:${(1 / along).toFixed(2)}`, want: '<= 1:11', ok: along <= 1 / 11}]
        })
    }
    measureAt(b, 'section at the -x end', rows)
    for (const [x, dir] of [[-L / 2, 1], [L / 2, -1]]) endSection(b, `end section at x = ${x}`, 'x', x, dir, [-0.5, -T.C], [0.5, 1], ref, parts)
    finishProbes(b)
    b.envelope([L, KERB.up + (fe - KERB.w) * FW.fall + FORMATION, fe + 0.05 + CH], 1 * MM)
    b.budget(plan ? (b.lod === 0 ? (v === 'dropped' ? 16000 : 6000) : 3000) : (b.lod === 0 ? 900 : 450)) // dropped: 18 tactile slabs, 648 blisters
    return b
}

// the regular units (channel and edging) of a straight piece
function unitsReg(st, L) {
    const n = 13, p = L / n, out = []
    let a = 0
    for (let k = 0; k < n; k++) { const c = (k + 0.5) * p; out.push([a, c - KERB.joint / 2]); a = c + KERB.joint / 2 }
    out.push([a, L]); return out
}
const vertsOfAny = r => { const d = r?.data, o = (Array.isArray(d) ? d : d?.objects ?? [d])[0]; return (o?.vertices ?? []).map(v => Array.isArray(v) ? v : v.co) }
/** the steepest slope between vertices that share coordinate `same` (within 1 mm) along axis `run` */
function slopes(V, same, run) {
    const groups = new Map()
    for (const p of V) { const k = Math.round(p[same] / 0.001); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p) }
    let worst = 0
    for (const g of groups.values()) {
        g.sort((a, c) => a[run] - c[run])
        // the top surface only: the highest vertex at each position along the run
        const tops = []
        for (const p of g) { const l = tops.at(-1); if (l && Math.abs(l[run] - p[run]) < 1e-4) { if (p[1] > l[1]) tops[tops.length - 1] = p } else tops.push(p) }
        for (let i = 1; i < tops.length; i++) { const d = Math.abs(tops[i][run] - tops[i - 1][run]); if (d > 0.05) worst = Math.max(worst, Math.abs(tops[i][1] - tops[i - 1][1]) / d) }
    }
    return worst
}
