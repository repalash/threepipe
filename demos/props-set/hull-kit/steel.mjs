/**
 * hull-kit/steel.mjs: a whole-moulded hull from Steel's "Tables for forming the bodies" (The Shipwright's Vade-Mecum,
 * 1805), its planking and the hull's checks (boats-set.spec.md 0.2 step 6, section 3).
 *
 * Each timber's moulded section (the frames' outside, the planking's inside) is, keel to rail: the keel's rabbet; the
 * deadwood's side up to the rising (the fin: where the floor's sweep leaves the deadwood); the diagonals' points (a
 * length along the line from a height on the middle line to a point on the base line or up the side line); the main
 * half-breadth, held vertical from the lower to the upper height of breadth; the top-timber's half-breadth and height
 * (the tumblehome); the rail (the topside line) above it. The sections are fitted in pieces at those features and
 * lofted as the HAER hulls are; the bow closes on the stem's rabbet, the stern on a square tuck (the planking onto the
 * sternpost up to the wing transom, a flat transom above it). Feet in the tables and the loft; the model frame is metres,
 * bow +z, port +x, y = 0 the load waterline, z = 0 the middle of the length between perpendiculars.
 */
import {MM} from '../lib.mjs'
import {FT, steel, orderSection, fitSection, mapSection, loftRows, halfShell, outerSolid, volumeBelow, waterplane, pchip, lin, probe, inflections} from './hull-kit.mjs'
import {Mesh, importMesh, importCmd} from './mesh.mjs'

const v = s => (s === null || s === undefined) ? null : steel(s)

/**
 * A body's timbers (feet, z from the fore perpendicular, aft positive). o: {lbp, keelHW(z), rabbetY(z) (the rabbet's
 * height: 0 along the keel, rising up the stem), railOver (the rail over the top timber where the table gives no
 * topside)}. The fin's top is the table's rising line, or else the cutting-down less its least (the floors' rising,
 * chosen where the table gives no rising line), carried on past the last given.
 */
export function steelTimbers(T, o) {
    const hb = steel(T.halfBreadth), D = T.diagonals.map(d => ({mid: steel(d.mid), end: d.base ? [steel(d.base), 0] : [hb, steel(d.side)]}))
    const out = []
    const cd0 = Math.min(...[...T.fore.cuttingDown, ...T.aft.cuttingDown].filter(Boolean).map(steel))
    for (const [body, fore] of [[T.fore, true], [T.aft, false]]) body.station.forEach((st, s) => {
        const z = fore ? steel(st) : o.lbp - steel(st)
        const diag = D.map((d, j) => { const L = v(body.diag[j]?.[s]); if (L === null) return null
            const dir = [d.end[0], d.end[1] - d.mid], l = Math.hypot(...dir); return {x: L * dir[0] / l, y: d.mid + L * dir[1] / l, j, L} }).filter(Boolean)
        out.push({z, name: body.names[s], cd: v(body.cuttingDown[s]), rise: v(body.rising?.[s]), H: v(body.halfBreadth[s]), lo: v(body.lowerBreadth[s]), up: v(body.upperBreadth[s]),
            tt: v(body.topTimber[s]), th: v(body.topTimberHB[s]), topside: v(body.topside?.[s]), tsh: v(body.topsideHB?.[s]), diag, fore})
    })
    out.sort((a, c) => a.z - c.z)
    // fairing (spec question 2 (a)): a table entry moved by at most its tolerance where the battens would reverse there,
    // each listed in the ship's "As built" (o.fair: [{name, H} | {name, diag, L}], feet added to a timber's main
    // half-breadth or to the length along its diagonal `diag` (0-based))
    for (const f of o.fair ?? []) { const t = out.find(q => q.name === f.name), dv = f.H ?? f.L; if (!t || Math.abs(dv) > 3 / 304.8 + 1e-12) throw new Error(`fair ${f.name}: over 3 mm`)
        if (f.H !== undefined) t.H += f.H
        else { const d = t.diag.find(q => q.j === f.diag), D0 = D[f.diag], dir = [D0.end[0], D0.end[1] - D0.mid], l = Math.hypot(...dir); d.L += f.L; d.x = d.L * dir[0] / l; d.y = D0.mid + d.L * dir[1] / l } }
    const withCd = out.filter(t => t.cd !== null)
    for (const t of out) {
        t.y0 = o.rabbetY(t.z); t.keelHW = o.keelHW(t.z)
        let yR = t.rise
        if (yR === null) {
            let cd = t.cd
            if (cd === null) { const e = t.z < withCd[0].z ? [withCd[0], withCd[1]] : [withCd.at(-2), withCd.at(-1)]; cd = e[0].cd + (e[1].cd - e[0].cd) / (e[1].z - e[0].z) * (t.z - e[0].z) }
            yR = cd - cd0
        }
        t.yR = yR
        const dMin = Math.min(...t.diag.map(d => d.y), t.lo)
        t.yF = Math.min(Math.max(t.y0 + 0.15, yR), dMin - 0.3)
        t.rail = t.topside ?? (t.tt + o.railOver)
        t.rx = t.tsh ?? (t.th - 0.05) // the rail's half-breadth: the topside's where the table gives it, else just inside the top timber
    }
    return out
}

/** a diagonal's point is on the planked skin: over the fin, under the lower height of breadth, inside the breadth and
 * outside the keel's or stem's side (a point within the siding lies on the deadwood: the frigate's first diagonal at X
 * and 30, 0'8" long) */
export const onSkin = (t, d) => d.y > t.yF + 0.1 && d.y < t.lo - 0.1 && d.x < t.H - 0.03 && d.x > t.keelHW + 0.05
/** a timber's section points (feet) with the feature tags, ordered keel to rail */
export function timberPoints(t) {
    const pts = [{x: t.keelHW, y: t.y0, tag: 'rabbet'}, {x: t.keelHW, y: t.yF, tag: 'fin'}]
    for (const d of t.diag) if (onSkin(t, d)) pts.push({x: d.x, y: d.y})
    pts.push({x: t.H, y: t.lo, tag: 'lo'}, {x: t.H, y: t.up, tag: 'up'}, {x: t.th, y: t.tt, tag: 'tt'}, {x: t.rx, y: t.rail, tag: 'sheer'})
    return orderSection(pts)
}
const BREAKS = ['fin', 'lo', 'up', 'tt']

/**
 * The loft (feet): the timbers; the bow's columns from the stem's face to the foremost timber (its shape mapped onto the
 * stem's rabbet and the rail); the stern's section at the after perpendicular (o.stern.pts [[x, y, tag]], tagged as a
 * timber's: rabbet, fin = the wing transom's underside at the post, lo = its end at the side, up, tt, sheer).
 * counts[lod]: the five pieces' point counts.
 */
export function steelLoft(timbers, o, lod) {
    const cnt = o.counts[lod], per = o.per[lod]
    const cols = timbers.map(t => ({z: t.z, sec: fitSection(timberPoints(t), cnt, BREAKS, o.insertLods ? {insert: o.insertLods.includes(lod), nearEnd: o.nearEnd ?? 1.0} : {snapAll: (o.snapLods ?? [0]).includes(lod)}), t})) // (LOD 1, 2: a pixel's tolerance, the chords' sag within it)
    const first = cols[0], nb = o.nEnd[lod], zS = o.stemFace
    const zsT = timbers.slice(0, 3).map(t => t.z)
    const railY = pchip([zS, ...zsT], [o.stemRail, ...timbers.slice(0, 3).map(t => t.rail)])
    const hbS = pchip([zS, ...zsT], [o.stemHW(zS), ...timbers.slice(0, 3).map(t => t.rx)])
    const bow = []
    for (let i = 0; i < nb; i++) { const z = zS + (first.z - 0.5 - zS) * (i / Math.max(1, nb - 1)) ** 1.5
        bow.push({z, sec: mapSection(first.sec, [o.stemHW(z), o.rabbetY(z)], [hbS(z), railY(z)])}) }
    const sT = {z: o.stern.z, sec: fitSection(orderSection(o.stern.pts.map(([x, y, tag]) => ({x, y, tag}))), cnt, BREAKS)}
    const all = [...bow, ...cols, sT].sort((a, c) => a.z - c.z)
    const c = cnt, rows = loftRows(all, per), iLo = c[0] + c[1]
    // the counter: above the wing transom the stern rakes aft, o.stern.over at the rail, nothing at the wing transom; the
    // rows from the wing transom's end up are drawn aft between the aftmost timber and the after perpendicular
    if (o.stern.over) {
        const zA = timbers.at(-1).z, K = rows[0].length, yW = o.stern.pts.find(p => p[2] === 'lo')[1], yR = rows.at(-1)[K - 1][1]
        for (let i = iLo; i < rows.length; i++) for (let k = 0; k < K; k++) { const p = rows[i][k]; if (p[2] <= zA) continue
            const sk = (p[2] - zA) / (o.stern.z - zA), f = Math.max(0, (rows[i][K - 1][1] - yW) / (yR - yW)); p[2] += o.stern.over * f * sk * sk }
    }
    return {rows, cols, bow, stern: sT, N: c.reduce((a, q) => a + q, 0) + 1, iFin: c[0], iLo, iUp: c[0] + c[1] + c[2], iTT: c[0] + c[1] + c[2] + c[3]}
}

/**
 * The hull: the planking `plank` thick outside the moulded surface (the table is the planking's inside), one part
 * `hull` (split at y = o.boot into `hull-bottom` when o.bottomSlot is given), and the checks: every table entry of every
 * timber probed on the planking's inside, the displacement (kernel and JS), the block coefficient, the fairness of the
 * moulded waterlines between the end timbers. Returns the context for the ship's own parts.
 */
export function steelHull(b, timbers, o) {
    const lod = b.lod, L = steelLoft(timbers, o, lod)
    // z = 0 the middle of the hull's length (its bounds, stem to taffrail: the origin's centring)
    const zAll = L.rows.flat().map(p => p[2]), zMid = (Math.min(...zAll) + Math.max(...zAll)) / 2
    // the keel's drag (o.trim, radians; o.dwl is then the load line's height over the rabbet at the fore perpendicular, the
    // load line rising aft by tan(trim) a foot): the hull is lofted square to the keel, as the tables give it (the keel
    // frame: y = 0 the load line's height at zMid), and every mesh brought into the model is turned about x by the drag,
    // bow up, so the load line lies level at y = 0 (W), then moved along z to centre the hull's length. No drag: W is the
    // identity and the keel frame is the model frame.
    const th = o.trim ?? 0, dwl = th ? o.dwl + zMid * Math.tan(th) : o.dwl
    const toM = rows => rows.map(r => r.map(([x, y, z]) => [x * FT, (y - dwl) * FT, (zMid - z) * FT]))
    const mould = toM(L.rows), N = mould.length, K = mould[0].length
    // the planking's outside: the moulded surface taken out by the plank along each section's normal (the rabbet's
    // point stays on the keel's side: the plank's edge in the rabbet)
    const outer = mould.map((r, i) => r.map((p, k) => { if (i === 0) return p
        const a = mould[Math.max(0, i - 1)][k], c = mould[Math.min(N - 1, i + 1)][k], tx = c[0] - a[0], ty = c[1] - a[1], l = Math.hypot(tx, ty) || 1
        return [p[0] + ty / l * o.plank, p[1] - tx / l * o.plank, p[2]] }))
    const port = halfShell(outer, o.plank, null, 1), stbd = halfShell(outer, o.plank, null, -1)
    const cs = Math.cos(th), sn = Math.sin(th), turn = p => [p[0], p[1] * cs + p[2] * sn, -p[1] * sn + p[2] * cs]
    let W = p => p, dzW = 0
    if (th) { const zs = port.mesh.V.map(p => turn(p)[2]); dzW = -(Math.min(...zs) + Math.max(...zs)) / 2; W = p => { const q = turn(p); return [q[0], q[1], q[2] + dzW] } }
    const Wm = m => { if (th) m.V = m.V.map(W); return m } // a mesh (keel frame) into the model frame, in place
    importMesh(b, 'hull', o.slot, Wm(new Mesh().append(port.mesh).append(stbd.mesh)), {smooth: 45})
    if (o.bottomSlot) {
        b.run({op: 'duplicate', object: 'hull', name: 'hull-bottom'}); b.add('hull-bottom', o.bottomSlot); b.smooth.set('hull-bottom', 45)
        for (const n of ['__bt-up', '__bt-dn']) b.run({op: 'primitive', type: 'cube', name: n, width: 40, height: 20, depth: 120, position: [0, o.boot + 10, 0]})
        b.run({op: 'boolean', object: 'hull', with: '__bt-up', operation: 'INTERSECT'})
        b.run({op: 'boolean', object: 'hull-bottom', with: '__bt-dn', operation: 'DIFFERENCE'})
        b.touches('hull', 'hull-bottom', 'one planking: the boot line'); b.allowOverlap('hull', 'hull-bottom', 'one planking, two finishes')
    }
    const zm = z => (zMid - z) * FT, ym = y => (y - dwl) * FT
    const ctx = {L, mould, outer, port, stbd, zMid, zm, ym, N, K, W, Wm, turn: th ? turn : (p => p), trim: th, dwlRef: dwl, colZ: outer[0].map(p => p[2]), hulls: o.bottomSlot ? ['hull', 'hull-bottom'] : ['hull']}
    // ---- the offsets: every entry of every timber on the planking's inside (the moulded surface)
    const tol = [10 * MM, 0.000863 * o.lodDist[0], 0.000863 * o.lodDist[1]][lod] // LOD 0: ±10 mm (Steel's ¼ in printing, his sweeps); 1, 2: a pixel
    const probes = [], meta = [], target = ctx.hulls.length > 1 ? '__hs' : 'hull'
    if (ctx.hulls.length > 1) probes.push({op: 'duplicate', object: 'hull', name: '__hs'}, {op: 'boolean', object: '__hs', with: ctx.hulls.slice(1), operation: 'UNION', cutters: 'keep'})
    const p0 = probes.length
    for (const t of timbers) {
        const z = zm(t.z)
        for (const [tag, y, x] of [['lower height of breadth', t.lo, t.H], ['upper height of breadth', t.up, t.H], ['top-timber', t.tt, t.th]]) {
            const pw = W([0, ym(y), z]); probes.push(...probe(`__s${probes.length}`, target, 'x', [pw[1], pw[2]], 0.001, (x + 2) * FT)); meta.push({kind: `${t.name} half-breadth at the ${tag}`, want: x * FT}) }
        for (const d of t.diag) {
            if (!(onSkin(t, d))) continue
            // a thin bar along the diagonal from its middle-line point: the moulded surface's distance along it is the length
            const D0 = o.diagonals[d.j], a = [0, ym(D0.mid)], e = [D0.end[0] * FT, ym(D0.end[1])], dir = [e[0] - a[0], e[1] - a[1]], l = Math.hypot(...dir), u = [dir[0] / l, dir[1] / l]
            const s0 = 0.005, s1 = (d.L + 2) * FT, c = W([a[0] + u[0] * (s0 + s1) / 2, a[1] + u[1] * (s0 + s1) / 2, z]), n = `__d${probes.length}`
            // (the bar in the timber's plane, turned by the drag with it: XYZ Euler angles, Rx(-drag) after Rz)
            probes.push({op: 'primitive', type: 'cube', name: n, width: s1 - s0, height: 0.001, depth: 0.001, position: c, rotation: [th ? -th : 0, 0, Math.atan2(u[1], u[0])]},
                {op: 'applyTransform', object: n}, {op: 'boolean', object: n, with: target, operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'bounds', object: n}, {op: 'delete', object: n})
            meta.push({kind: `${t.name} diagonal ${d.j + 1}`, want: d.L * FT, diag: {a: W([a[0], a[1], z]), u: turn([u[0], u[1], 0])}})
        }
    }
    if (ctx.hulls.length > 1) probes.push({op: 'delete', object: '__hs'})
    b.verify(`offsets: ${meta.length} table entries of ${timbers.length} timbers, on the planking's inside (±${(tol / MM).toFixed(1)} mm)`, probes, r => {
        const bad = [], errs = []; let i = p0
        for (const m of meta) {
            const n = m.diag ? 5 : 4, d = r[i + n - 2]?.data?.[0]; i += n
            let got = NaN
            if (d && m.diag) { // the bar's nearest point to the middle line along the diagonal (its box's corners; the bar 1 mm thick)
                const cn = []; for (const X of [d.min[0], d.max[0]]) for (const Y of [d.min[1], d.max[1]]) for (const Z of [d.min[2], d.max[2]]) cn.push([X, Y, Z])
                got = Math.min(...cn.map(q => (q[0] - m.diag.a[0]) * m.diag.u[0] + (q[1] - m.diag.a[1]) * m.diag.u[1] + (q[2] - m.diag.a[2]) * m.diag.u[2]))
            } else if (d) got = d.min[0]
            const err = Math.abs(got - m.want); errs.push(err)
            if (!(err <= tol)) bad.push(`${m.kind}: ${(got * 1000).toFixed(0)} vs ${(m.want * 1000).toFixed(0)}`)
        }
        return {got: `worst ${(Math.max(...errs) / MM).toFixed(1)} mm${bad.length ? `; ${bad.length} off: ` + bad.slice(0, 6).join('; ') : ''}`, want: `<= ${(tol / MM).toFixed(1)} mm`, ok: !bad.length}
    })
    // ---- the displacement: the planking's outside below the load line, kernel and JS
    const solid = Wm(outerSolid(outer)), vJS = volumeBelow(solid), wp = waterplane(th ? outer.map(r => r.map(W)) : outer, 0)
    ctx.volume = vJS; ctx.waterplane = wp
    b.verify('displacement: the kernel (the planking\'s outside below the load line) = JS within 0.5%', [importCmd('__disp', solid),
        {op: 'primitive', type: 'cube', name: '__below', width: 40, height: 20, depth: 120, position: [0, -10, 0]},
        {op: 'boolean', object: '__disp', with: '__below', operation: 'INTERSECT'}, {op: 'measure', mode: 'topology', object: '__disp'}, {op: 'delete', object: '__disp'}],
        r => { const vk = r[3].data[0].volume; return {got: `kernel ${vk.toFixed(2)} m³, JS ${vJS.toFixed(2)} m³ (${(vJS * 1.025).toFixed(0)} t of sea water, the keel aside)`, want: 'within 0.5%', ok: Math.abs(vk / vJS - 1) <= 0.005} })
    const T = o.draught ?? (o.dwl * FT + o.keelBelow), cb = vJS / (wp.L * wp.B * T)
    b.verify(`block coefficient V / (L_WL B_WL T) within ${o.cb[0]} to ${o.cb[1]} (chosen band for the type)`, [], () => ({got: `${cb.toFixed(3)} (L_WL ${wp.L.toFixed(2)}, B_WL ${wp.B.toFixed(3)}, T ${T.toFixed(3)} m to the keel's underside)`, want: o.cb.join(' to '), ok: cb >= o.cb[0] && cb <= o.cb[1]}))
    // ---- fairness: the moulded waterlines (half-breadth along the length) without a reversal over 1/16 in between the
    // quarter points (the middle body; the ends free), on the loft's own rows, so the check sees what is built
    // (and above the floor's rising: below it a waterline runs into the hollow of the floor against the deadwood, the run's
    // and the entrance's, as the table draws it)
    const lo = o.lbp / 4, hi = 3 * o.lbp / 4, bad = [], riseAt = pchip(timbers.map(t => t.z), timbers.map(t => t.yR))
    for (const y of o.fairWLs) {
        const zs = [], xs = []
        for (let k = 0; k < K; k++) { const zf = L.rows[0][k][2]; if (zf < lo || zf > hi || y <= riseAt(zf)) continue
            for (let i = 0; i + 1 < N; i++) { const a = L.rows[i][k], c = L.rows[i + 1][k]; if ((a[1] - y) * (c[1] - y) <= 0 && a[1] !== c[1]) { zs.push(zf); xs.push(a[0] + (c[0] - a[0]) * (y - a[1]) / (c[1] - a[1])); break } } }
        const n = inflections(zs, xs, lo, hi); if (n) bad.push(`${y} ft: ${n} (${inflections.last.map(([a, c, s]) => `${a.toFixed(1)}-${c.toFixed(1)} ft, ${(s * 12).toFixed(2)} in`).join('; ')})`)
    }
    b.verify(`fairness: the moulded waterlines at ${o.fairWLs.join(', ')} ft without reversals over 1/16 in between the quarter points, above the rising line`, [], () => ({got: bad.length ? bad.join('; ') : 'none', want: 'none', ok: !bad.length}))
    ctx.tol = tol
    return ctx
}
export {volumeBelow, outerSolid, lin, pchip, FT, steel}
