/**
 * The junctions' shared build (roads-set.spec.md 1.3, 1.4): a main road along x and a minor road along z meeting at
 * the origin, kerb returns of radius 6.0 at every corner (Manual for Streets 6.3), dropped kerbs at each arm's crossing
 * point just back from the returns (MfS 6.3.12, Inclusive Mobility 4.11), a give-way line across the minor road's entry
 * half, the main road's centre line a warning line through the junction (TSM 2.4.9).
 *
 * The kerb lines are chains (straight, return arc, straight) swept with the kit's edge sections. The carriageway layers
 * are heightfield slabs over the junction's box, cut to the carriageway (inside the channels) by a boolean INTERSECT:
 * the main road's crown runs through, the minor road's crown fades to nothing over the returns (6 m) to meet the main
 * road's channel line at the mouth, and near every kerb the surface falls 1:40 to the channel (spec 1.3, "a Coons patch
 * of the arms' crowned edge profiles", built as the lowest of the two).
 */
import {MM} from '../lib.mjs'
import {line, arc, chain, stations, slab, prismMesh, importMesh, Mesh, at, grid as gridLines} from './mesh.mjs'
import {LANE, CH, FALL, KERB, FW, FORMATION, LAYERS, MARK, roadType, fwEnd, edgeSections, edgeAlong, alongUnit, units, sub,
    tactile, dashes, dashRuns, touchAll, endSection, finishProbes, roadSectionArea, measureAt, near} from './kit.mjs'
import {dropPlan, rampTop, rampNodes} from '../sidewalk/sidewalk.mjs'

export const RR = 6.0 // kerb return radius (chosen within MfS's 1 to 7 m)
export const HALF = 20.0 // arm ends at +-20 from the crossing: on the 4 m grid (the spec's 18 is 2 m off it; as-built)

/**
 * A corner's kerb chain: main arm end A -> B (the return's start) -> return arc -> D -> minor arm end E, run so that the
 * footway is on its left. sx, sz: the quadrant.
 */
export function cornerChain(sx, sz, Wm, Ws, Lm, Zs) {
    const A = [sx * Lm, sz * Wm], B = [sx * (Ws + RR), sz * Wm], C = [sx * (Ws + RR), sz * (Wm + RR)], D = [sx * Ws, sz * (Wm + RR)], E = [sx * Ws, sz * Zs]
    const aB = Math.atan2(B[1] - C[1], B[0] - C[0]), aD = Math.atan2(D[1] - C[1], D[0] - C[0])
    const fwd = sx * sz < 0
    const seg = (p, q) => line(p, [q[0] - p[0], q[1] - p[1]], Math.hypot(q[0] - p[0], q[1] - p[1]))
    const r = fwd ? chain(seg(A, B), arc(C, RR, aB, Math.PI / 2), seg(D, E)) : chain(seg(E, D), arc(C, RR, aD, Math.PI / 2), seg(B, A))
    r.C = C; r.fwd = fwd; r.L1 = Math.abs(Lm - (Ws + RR)); r.L3 = Math.abs(Zs - (Wm + RR))
    return r
}

/**
 * The surface height of a junction: main road crowned along z = 0 (kerb faces at |z| = Wm); in a mouth (|z| > Wm) the
 * lowest of the fall from the nearest kerb face (1:40) and the minor road's crown faded in over the returns.
 */
export function surfaceH(Wm, Ws, both) {
    const crown = Ws * FALL
    return (x, z) => {
        if (!both && z < 0 || Math.abs(z) <= Wm) return (Wm - Math.abs(z)) * FALL
        const az = Math.abs(z), ax = Math.abs(x)
        const d = az >= Wm + RR ? Ws - ax : Math.hypot(ax - (Ws + RR), az - (Wm + RR)) - RR
        const cap = crown * Math.min(1, (az - Wm) / RR)
        return Math.min(Math.max(d, 0) * FALL, cap)
    }
}

/**
 * Stations of a kerb chain: the ends and drops' knees on its straights, `n` steps on its arc, and (LOD 0) the units'
 * joints on the arc, so the units' faces follow the same chords as the parts beside them. Returns {st, joints}.
 */
function chainStations(r, lod, drops) {
    const [l1, a, l3] = r.parts, s1 = l1.len, s2 = s1 + a.len, L = r.len
    const n = [24, 12, 6][lod]
    let st = [0, s1, s2, L, ...stations(s1, s2, a.len / n)]
    for (const p of drops) st.push(...p.knees) // the section is linear in s between the knees (rampNodes)
    let joints = null, kerbJoints = null
    if (lod === 0) {
        joints = units(0, L)
        kerbJoints = dropJoints(joints, drops) // the kerb's units through the drops; channel and edging keep the rhythm
        // the joints on the arc are stations
        for (const [u0, u1] of joints) for (const s of [u0, u1]) if (s > s1 + 1e-9 && s < s2 - 1e-9) st.push(s)
    }
    st = [...new Set(st.map(s => +Math.min(L, Math.max(0, s)).toFixed(7)))].sort((x, y) => x - y)
    st[st.length - 1] = L; st[0] = 0
    return {st, joints, kerbJoints}
}

/**
 * Build a junction. `arms`: 'T' (the minor road on +z only, the main's far side a straight kerb) or 'X' (four arms).
 * Returns the builder (checks declared).
 */
export function junction(b, {arms = 'T', mainLanes = 2, std = 'uk', drive = 'right'}) {
    const Tm = roadType(mainLanes), Ts = roadType(2), Wm = Tm.W, Ws = Ts.W, Lm = HALF, Zs = HALF
    const both = arms === 'X'
    const H = surfaceH(Wm, Ws, both)
    const feM = fwEnd(Tm), feS = fwEnd(Ts)
    const lod = b.lod
    // the dropped kerbs: on every arm, just back from the returns (the nearest knee 0.3 m past the return's end)
    const parts = [], chains = []
    const corners = both ? [[-1, 1], [1, 1], [1, -1], [-1, -1]] : [[-1, 1], [1, 1]]
    for (const [sx, sz] of corners) {
        const r = cornerChain(sx, sz, Wm, Ws, Lm, Zs)
        // drops on the main arm (fe of the main) and the minor arm, at chain positions
        const half = 1.2 + 2 * (KERB.unit + KERB.joint) + 0.3
        const sMain = r.fwd ? r.L1 - half : r.len - r.L1 + half
        const sMinor = r.fwd ? r.len - r.L3 + half : r.L3 - half
        const drops = [dropPlan('dropped', sMain), dropPlan('dropped', sMinor)]
        const {st, joints, kerbJoints} = chainStations(r, lod, drops)
        const s1 = r.parts[0].len, s2 = s1 + r.parts[1].len
        // the footway width: the main's on the main arm, the minor's on the minor arm; the return carries the minor's
        // (both are 2.175 for a 2-lane main; a 4-lane main's 2.525 narrows round the return: chosen)
        // a 4-lane main's wider footway (2.525) narrows to the minor's (2.175) round the return, linearly (chosen)
        const tm = s => r.fwd ? 1 - Math.min(1, Math.max(0, (s - s1) / (s2 - s1))) : Math.min(1, Math.max(0, (s - s1) / (s2 - s1)))
        const fe = s => feS + (feM - feS) * tm(s)
        const kt = s => Math.min(...drops.map(p => p.kt(s)))
        const edgeAt = fr => {
            const k = kt(fr.s), f = fe(fr.s)
            const p = at(fr, -CH, 0)
            return {kt: k, top: rampTop(k), nodes: rampNodes(k, f), fe: f, chIn: Math.min(CH * FALL, H(p[0], p[2]))}
        }
        const name = `k${sx > 0 ? 'e' : 'w'}${sz > 0 ? 'n' : 's'}-`
        parts.push(...edgeAlong(b, name, r, st, {sgn: 1, off: 0, edgeAt, joints, jointsAt: k => k === 'kerb' ? kerbJoints : null}))
        chains.push({r, st, sx, sz, name, drops})
        for (const [i, p] of drops.entries()) parts.push(...tactile(b, `${name}d${i}-`, r, p.a, p.c, rampTop(p.flush.kt), {fw: lod < 2 ? [`${name}fw-surf`, `${name}fw-bin`] : [`${name}fw-surf`], merged: lod >= 2}))
    }
    // the T's far side: one straight kerb along z = -Wm, footway to -z, with the two main-arm drops opposite
    let far = null
    if (!both) {
        const r = line([Lm, -Wm], [-1, 0], 2 * Lm)
        const half = 1.2 + 2 * (KERB.unit + KERB.joint) + 0.3
        const drops = [dropPlan('dropped', Lm - (Ws + RR) - half), dropPlan('dropped', Lm + (Ws + RR) + half)]
        let st = [0, 2 * Lm]
        for (const p of drops) st.push(...p.knees) // the section is linear in s between the knees (rampNodes)
        st = [...new Set(st.map(s => +s.toFixed(7)))].sort((x, y) => x - y)
        st[st.length - 1] = 2 * Lm
        let joints = null, kerbJoints = null
        if (lod === 0) { joints = units(0, 2 * Lm); kerbJoints = dropJoints(joints, drops) }
        const kt = s => Math.min(...drops.map(p => p.kt(s)))
        const edgeAt = fr => ({kt: kt(fr.s), top: rampTop(kt(fr.s)), nodes: rampNodes(kt(fr.s), feM), fe: feM})
        parts.push(...edgeAlong(b, 'kfar-', r, st, {sgn: 1, off: 0, edgeAt, joints, jointsAt: k => k === 'kerb' ? kerbJoints : null}))
        far = {r, st, drops}
        for (const [i, p] of drops.entries()) parts.push(...tactile(b, `kfar-d${i}-`, r, p.a, p.c, rampTop(p.flush.kt), {fw: lod < 2 ? ['kfar-fw-surf', 'kfar-fw-bin'] : ['kfar-fw-surf'], merged: lod >= 2}))
    }
    // the carriageway region: inside the channels (CH from every kerb face), closed across the arm ends
    const off = (c, s) => { const fr = c.r.at(s); const p = at(fr, -CH, 0); return [p[0], p[2]] }
    const poly = []
    for (const c of chains) for (const s of c.st) poly.push(off(c, s))
    if (far) for (const s of far.st) poly.push(off(far, s))
    // the slabs: grid lines through every crease, dense over the mouths
    const step = [0.5, 1.0, 2.0][lod], m = Ws + RR + 0.5
    const xs = gridLines(-Lm - 0.01, Lm + 0.01, 100, [...gridLines(-m, m, step, [0, -Ws, Ws, -(Ws - CH), Ws - CH])])
    const zLo = both ? -Zs - 0.01 : -Wm - 0.01, zm = Wm + RR + 0.5
    const zs = gridLines(zLo, Zs + 0.01, 100, [0, ...gridLines(Wm - 0.5, zm, step, [Wm]), ...(both ? gridLines(-zm, -(Wm - 0.5), step, [-Wm]) : [-(Wm - CH)])])
    const layerNames = []
    let d0 = 0
    for (const [n, d] of lod >= 2 ? [['surface', FORMATION]] : LAYERS) { // LOD 2: one pavement section (as the road pieces)
        const a0 = d0, a1 = d0 + d
        const m = slab(xs, zs, (x, z) => H(x, z) - a0, (x, z) => H(x, z) - a1)
        importMesh(b, n, n === 'sub-base' ? 'rock-fines' : 'asphalt', m)
        const cut = prismMesh(poly, -1, 1)
        b.run({op: 'import', data: Buffer.from(cut.obj()).toString('base64'), format: 'obj', name: `__cut-${n}`, weld: 1e-5})
        b.run({op: 'boolean', object: n, with: `__cut-${n}`, operation: 'INTERSECT'})
        const B = cut.bounds(), S = m.bounds()
        ;(b._bx ??= new Map()).set(n, {min: S.min.map((v, i) => i === 1 ? v : Math.max(v, B.min[i])), max: S.max.map((v, i) => i === 1 ? v : Math.min(v, B.max[i]))})
        layerNames.push(n)
        d0 = a1
    }
    parts.push(...layerNames)
    // markings
    const marks = junctionMarks(b, {Tm, Ts, H, both, std, drive, Lm, Zs})
    return {parts, marks, chains, far, H, Tm, Ts, poly}
}

function dropJoints(us, drops) {
    const J = KERB.joint / 2
    let joints = us.map(u => [...u])
    for (const p of drops) {
        const k0 = p.knees[0], k5 = p.knees[5]
        const nF = Math.round(p.flush.w / 0.9)
        const cuts = [k0, p.knees[1], ...Array.from({length: nF + 1}, (_, k) => p.a + k * p.flush.w / nF), p.knees[4], k5]
        const out = []
        for (const [u0, u1] of joints) {
            if (u1 <= k0 - J || u0 >= k5 + J) { out.push([u0, u1]); continue }
            // a unit across the drop's start or end is cut back to it; a stub under 0.1 m joins the drop's end unit
            if (u0 < k0 - J) { if (k0 - J - u0 >= 0.1) out.push([u0, k0 - J]); else cuts[0] = u0 + J }
            if (u1 > k5 + J) { if (u1 - k5 - J >= 0.1) out.push([k5 + J, u1]); else cuts[cuts.length - 1] = u1 - J }
        }
        for (let k = 0; k + 1 < cuts.length; k++) out.push([k === 0 && cuts[0] < k0 ? cuts[0] - J : cuts[k] + J, k === cuts.length - 2 && cuts.at(-1) > k5 ? cuts.at(-1) + J : cuts[k + 1] - J])
        joints = out.sort((x, y) => x[0] - y[0])
    }
    return joints
}

/** the junction's markings: main centre (warning line), lane lines (4-lane), minor centre lines, give-way lines */
function junctionMarks(b, {Tm, Ts, H, both, std, drive, Lm, Zs}) {
    const out = []
    if (std === 'none') return out
    const Wm = Tm.W, Ws = Ts.W
    const hOn = r => (u, fr) => { const p = at(fr, u, 0); return H(p[0], p[2]) }
    const main = line([-Lm, 0], [1, 0], 2 * Lm)
    if (std === 'uk') {
        // the main road: a warning line (TSM 1004: 4 m mark, 2 m gap) in whole modules across the 40 m, centred marks
        out.push(dashes(b, 'mark-centre', main, 0, Tm.lanes === 4 ? 0.150 : 0.100, dashRuns(0, 2 * Lm, 6.0, 4.0), hOn(main)))
        if (Tm.lanes === 4) for (const s of [1, -1]) out.push(dashes(b, `mark-lane-${s > 0 ? 'l' : 'r'}`, main, s * LANE, 0.100, dashRuns(0, 2 * Lm, 6.0, 1.0), hOn(main), {breaks: []}))
    } else {
        for (const s of [1, -1]) out.push(dashes(b, `mark-centre-${s > 0 ? 'l' : 'r'}`, main, s * 0.125, 0.150, [[0, 2 * Lm]], hOn(main), {slot: 'reflective-yellow', breaks: []}))
        if (Tm.lanes === 4) for (const s of [1, -1]) out.push(dashes(b, `mark-lane-${s > 0 ? 'l' : 'r'}`, main, s * LANE, 0.150, dashRuns(0, 2 * Lm, 12.0, 3.0), hOn(main), {breaks: []}))
    }
    // each minor arm: its centre line from behind the give-way line to the arm's end, and the give-way line
    for (const sz of both ? [1, -1] : [1]) {
        const z0 = sz * (Wm + 1.2), len = Zs - (Wm + 1.2)
        const r = line([0, z0], [0, sz], len) // heading away from the main road
        const tag = sz > 0 ? 'n' : 's'
        const st = [0.5, 1.0, 2.0][b.lod] // the minor's crown fades in along it: steps to follow the surface
        if (std === 'uk') out.push(dashes(b, `mark-minor-${tag}`, r, 0, 0.100, dashRuns(0, len, 6.0, 4.0), hOn(r), {step: st}))
        else for (const s of [1, -1]) out.push(dashes(b, `mark-minor-${tag}-${s > 0 ? 'l' : 'r'}`, r, s * 0.125, 0.150, [[0, len]], hOn(r), {slot: 'reflective-yellow', breaks: [], step: st}))
        // the entry half: traffic toward the main road keeps to the right (drive 'right') or left. Heading -sz * z (for
        // sz > 0: north, as +z is south with y up and x east), its right hand is +x
        const xr = (drive === 'left' ? -1 : 1) * sz
        const e0 = 0.15, e1 = Ws - CH - 0.1 // from just off the centre line to just inside the channel (chosen)
        const across = line([xr > 0 ? e0 : -e1, 0], [1, 0], e1 - e0)
        if (std === 'uk') {
            // TSM 1003: a double broken line, each 200 wide; 600 marks, 300 gaps, the lines 300 apart (chosen)
            for (const [k, zz] of [[0, 0.30], [1, 0.80]]) {
                const zc = sz * (Wm + zz)
                const rr = line([xr > 0 ? e0 : -e1, zc], [1, 0], e1 - e0)
                out.push(dashes(b, `mark-giveway-${tag}${k}`, rr, 0, 0.200, dashRuns(0, e1 - e0, 0.9, 0.6), hOn(rr), {breaks: []}))
            }
        } else {
            // MUTCD 3B.19 yield line: triangles, base 450 (chosen within 12 to 24 in), height 1.5 x base, pointing at the
            // approaching traffic, 150 apart (chosen)
            const n = Math.floor((e1 - e0) / 0.6), m = new Mesh()
            for (let k = 0; k < n; k++) {
                const xc = (xr > 0 ? e0 : -e1) + 0.3 + k * 0.6, z1 = sz * (Wm + 0.3), z2 = z1 + sz * 0.675
                const tri = [[xc - 0.225, z1], [xc + 0.225, z1], [xc, z2]]
                m.merge(prismMesh(tri, (x, z) => H(x, z) - MARK.down, (x, z) => H(x, z) + MARK.up))
            }
            out.push(importMesh(b, `mark-yield-${tag}`, 'paint-white', m))
        }
    }
    return out
}

/**
 * The junction's checks: datums, return radii, dropped kerbs, the surface's slopes, end sections on every arm. Call
 * at the end of the build.
 */
export function junctionChecks(b, J, {arms}) {
    const {parts, marks, chains, far, Tm, Ts} = J
    const isMark = n => n.startsWith('mark')
    touchAll(b, 'pavement layers, kerbs, units and tactile slabs laid against each other', [...parts, ...marks], (a, c) => ((isMark(a) || isMark(c)) && [a, c].includes('surface')) || (a.replace('blisters', 'tactile') === c || c.replace('blisters', 'tactile') === a))
    for (const m of marks) b.allowOverlap(m, 'surface', 'markings are laid 1.5 mm into the surface course (chosen)')
    for (const c of chains) {
        b.landmark(`${c.name}kerb: top +0.125`, `${c.name}kerb`, 'max', 'y', KERB.up)
        b.landmark(`${c.name}sub-e: formation -0.420`, `${c.name}sub-e`, 'min', 'y', -FORMATION)
    }
    // the returns: kerb face on R 6.000 about each return's centre (vertices of the face's foot, y = 0, on the arc)
    if (b.lod < 2) measureAt(b, 'kerb returns', chains.map(c => {
        const [cx, cz] = c.r.C
        const onArc = v => near(v[1], 0, 0.1 * MM) && Math.sign(v[0] - cx) === -c.sx && Math.sign(v[2] - cz) === -c.sz && Math.abs(Math.hypot(v[0] - cx, v[2] - cz) - RR) < 0.05
        return {label: `${c.name}return: kerb face radius 6.000`, object: `${c.name}kerb`, where: onArc, val: v => Math.hypot(v[0] - cx, v[2] - cz), what: 'max', want: RR, tol: 2 * MM}
    }))
    // dropped kerbs: flush (+6 mm) over 2.4 m at each crossing point; ramps <= 1:12 across, transitions <= 1:11 along
    const kerbs = [...chains.map(c => ({name: `${c.name}kerb`, fw: `${c.name}fw-surf`, r: c.r, drops: c.drops})), ...(far ? [{name: 'kfar-kerb', fw: 'kfar-fw-surf', r: far.r, drops: far.drops}] : [])]
    b.verify('dropped kerbs (Inclusive Mobility 4.11)', kerbs.flatMap(k => [{op: 'inspect', object: k.name, detail: true, limit: 1e7}, {op: 'inspect', object: k.fw, detail: true, limit: 1e7}]), res => {
        const out = []
        kerbs.forEach((k, i) => {
            const VK = verts(res[2 * i]), VF = verts(res[2 * i + 1])
            for (const p of k.drops) {
                const fr = k.r.at((p.a + p.c) / 2), t = fr.t
                // the kerb's top over the flush units (within 1 m of the drop's middle) and the flush length along the kerb
                const along = v => (v[0] - fr.p[0]) * t[0] + (v[2] - fr.p[1]) * t[1], acr = v => -(v[0] - fr.p[0]) * t[1] + (v[2] - fr.p[1]) * t[0]
                const top = VK.filter(v => Math.abs(along(v)) < p.flush.w / 2 + 1e-3 && acr(v) > 0.05 && acr(v) < 0.13).map(v => v[1])
                const low = VK.filter(v => near(v[1], p.flush.kt, 0.05 * MM) && acr(v) > 0.05 && Math.abs(along(v)) < 3).map(along)
                const flushLen = low.length ? Math.max(...low) - Math.min(...low) : 0
                // the footway ramp: the steepest fall across within the drop, and the kerb's slope along its transitions
                // the footway's surface outside the tactile slabs (the hole's edges are not the walking surface)
                const fw = VF.filter(v => Math.abs(along(v)) < 1.2 + 3.7 && v[1] > -0.01 && !(Math.abs(along(v)) < p.flush.w / 2 + 0.01 && acr(v) < KERB.w + 1.2 + 0.01))
                const across = steepest(fw, along, acr), alongK = steepest(VK.filter(v => acr(v) > 0.05 && acr(v) < 0.13 && v[1] > 0.004), acr, along)
                out.push({label: `${k.name} drop at s ${((p.a + p.c) / 2).toFixed(2)}: kerb top`, got: (Math.max(...top) / MM).toFixed(2), want: `${(p.flush.kt / MM).toFixed(2)} (flush +6 mm) ±0.5`, ok: Math.abs(Math.max(...top) - p.flush.kt) <= 0.5 * MM},
                    {label: `${k.name} drop: flush length`, got: (flushLen / MM).toFixed(1), want: `${((p.flush.w - (b.lod === 0 ? KERB.joint : 0)) / MM).toFixed(1)} ±1`, ok: Math.abs(flushLen - (p.flush.w - (b.lod === 0 ? KERB.joint : 0))) <= 1 * MM},
                    {label: `${k.name} drop: ramp across / transition along`, got: `1:${(1 / across).toFixed(2)} / 1:${(1 / alongK).toFixed(2)}`, want: '<= 1:12 (±2e-4) / <= 1:11', ok: across <= 1 / 12 + 2e-4 && alongK <= 1 / 11})
            }
        })
        return out
    })
    // the surface: no slope over 5 % anywhere (every top-facing triangle of the surface course)
    b.verify('junction surface: steepest slope (no slope over 5 %)', [{op: 'inspect', object: 'surface', detail: true, limit: 1e7}], ([r]) => {
        const d = r?.data, o = (Array.isArray(d) ? d : d?.objects ?? [d])[0], V = o?.vertices ?? [], F = o?.faceVerts ?? o?.faces ?? []
        let worst = 0
        for (const f of F) {
            const idx = Array.isArray(f) ? f : f.verts ?? f.v
            if (!idx || idx.length < 3) continue
            // Newell's normal (its length is twice the area): n-gons from the boolean are not split
            const n = [0, 0, 0]
            for (let i = 0; i < idx.length; i++) { const a = V[idx[i]], c = V[idx[(i + 1) % idx.length]]; n[0] += (a[1] - c[1]) * (a[2] + c[2]); n[1] += (a[2] - c[2]) * (a[0] + c[0]); n[2] += (a[0] - c[0]) * (a[1] + c[1]) }
            const len = Math.hypot(...n)
            if (len < 2e-3) continue // under 10 cm²: slivers along the cut edge (heights rounded to 0.01 mm)
            if (Math.abs(n[1]) / len < 0.9) continue // a side face
            worst = Math.max(worst, Math.hypot(n[0], n[2]) / Math.abs(n[1]))
        }
        return {got: `${(worst * 100).toFixed(2)} %`, want: '<= 5 %', ok: worst > 0 && worst <= 0.05}
    })
    // end sections on every arm
    const refM = roadSectionArea(Tm), refS = roadSectionArea(Ts)
    const lo = -0.5, hi = 0.5
    endSection(b, 'end section, main arm x = -20', 'x', -HALF, 1, [lo, -Tm.C - 0.01], [hi, Tm.C + 0.01], refM, parts)
    endSection(b, 'end section, main arm x = +20', 'x', HALF, -1, [lo, -Tm.C - 0.01], [hi, Tm.C + 0.01], refM, parts)
    endSection(b, 'end section, minor arm z = +20', 'z', HALF, -1, [lo, -Ts.C - 0.01], [hi, Ts.C + 0.01], refS, parts)
    if (arms === 'X') endSection(b, 'end section, minor arm z = -20', 'z', -HALF, 1, [lo, -Ts.C - 0.01], [hi, Ts.C + 0.01], refS, parts)
    finishProbes(b)
}

const verts = r => { const d = r?.data, o = (Array.isArray(d) ? d : d?.objects ?? [d])[0]; return (o?.vertices ?? []).map(v => Array.isArray(v) ? v : v.co) }
/** the steepest slope along `run` between top vertices grouped by `same` (1 mm bins) */
function steepest(V, same, run) {
    const g = new Map()
    for (const v of V) { const k = Math.round(same(v) / 0.001); if (!g.has(k)) g.set(k, []); g.get(k).push(v) }
    let worst = 0
    for (const list of g.values()) {
        list.sort((a, c) => run(a) - run(c))
        const tops = []
        for (const v of list) { const l = tops.at(-1); if (l && Math.abs(run(l) - run(v)) < 1e-4) { if (v[1] > l[1]) tops[tops.length - 1] = v } else tops.push(v) }
        for (let i = 1; i < tops.length; i++) { const d = Math.abs(run(tops[i]) - run(tops[i - 1])); if (d > 0.05) worst = Math.max(worst, Math.abs(tops[i][1] - tops[i - 1][1]) / d) }
    }
    return worst
}
