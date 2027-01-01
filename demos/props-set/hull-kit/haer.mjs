/**
 * hull-kit/haer.mjs: a hull lofted from a HAER table of offsets, its planking shell, and the hull's checks (offsets probed
 * through the planking, fairness, the waterline, the displacement). Shared by the HAER craft (boats-set.spec.md 0.2,
 * section 3); the gillnet boat was built first with this method inline.
 *
 * `haerLoft(t, o, lod, fine)`: t is a parsed table in feet {z[], rabbet[{x, y}], buttocks [[b, hs]], waterlines [[w, hbs]],
 * sheer[{x, y}], chine?[{x, y}]}, the stations from the bow; o: {bow: {rabbet: [[z, y]], sheer: [[z, y]], sheerHBHead?},
 * stern: {transom: {z, pts: [[x, y]] (rabbet first, sheer last), thick}} or {rabbet, sheer} (a double-ender), counts,
 * per, breaks, tolFair}.
 */
import {MM} from '../lib.mjs'
import {FT, fairRow, middleBody, densify, haerSections, endColumns, loftRows, halfShell, outerSolid, volumeBelow, waterplane, inflections, pchip, lin, clean, probe, orderSection, fitSection, grooveRows} from './hull-kit.mjs'
import {Mesh, grid, outward, importMesh, importCmd} from './mesh.mjs'

/** the table faired: each waterline's and buttock's inflections in the middle body nudged out, each point by at most tol (ft) */
export function fairTable(t, tolF) {
    const changes = [], [lo, hi] = middleBody(t.z, t.rabbet.map(r => r.y))
    const tt = {...t, middle: [lo, hi], buttocks: t.buttocks.map(([b, hs]) => [b, [...hs]]), waterlines: t.waterlines.map(([w, hbs]) => [w, [...hbs]])}
    for (const [w, hbs] of tt.waterlines) { const r = fairRow(tt.z, hbs, tolF, lo, hi); r.changes.forEach(c => changes.push({row: `WL ${w.toFixed(3)}`, ...c})); hbs.splice(0, hbs.length, ...r.v) }
    for (const row of tt.buttocks) { const hs = row[1], plain = hs.map(h => Array.isArray(h) ? null : h); const r = fairRow(tt.z, plain, tolF, lo, hi); r.changes.forEach(c => changes.push({row: `B ${row[0].toFixed(3)}`, ...c})); r.v.forEach((v, i) => { if (!Array.isArray(hs[i])) hs[i] = v }) }
    return {t: tt, changes}
}

/** the end columns at one end: z from the stem head (or stern post head) to near the end station */
function endCols(n, zHead, zSt, shape, xR, rab, shr, hbS) {
    if (n === 1) return endColumns([zHead + (zSt > zHead ? 0.01 : -0.01)], shape, xR, z => lin(rab, z), z => lin(shr, z), hbS)
    const zs = Array.from({length: n}, (_, i) => zHead + (zSt - zHead) * 0.97 * (i / (n - 1)) ** 1.6 + (zSt > zHead ? 0.01 : -0.01) * (1 - i / (n - 1)))
    return endColumns(zs, shape, xR, z => lin(rab, z), z => lin(shr, z), hbS)
}

export function haerLoft(t0, o, lod, fine = false) {
    const {t, changes} = fairTable(t0, o.tolFair ?? 3 * MM / FT)
    const N = fine ? 160 : o.counts[lod], per = fine ? 8 : o.per[lod]
    const breaks = o.breaks ?? []
    const cnt = breaks.length ? o.split(N) : [N - 1]
    const secs = haerSections(densify(t, per), cnt, breaks)
    const cols = []
    // the bow
    const rabB = clean([...o.bow.rabbet].sort((a, c) => a[0] - c[0])), shrB = clean([...o.bow.sheer].sort((a, c) => a[0] - c[0]))
    const zHead = o.bow.zHead ?? rabB[0][0], xR0 = t.rabbet[0].x
    const hbB = pchip([zHead, ...t.z.slice(0, 4)], [o.bow.sheerHBHead ?? xR0, ...t.sheer.slice(0, 4).map(p => p.x)])
    cols.push(...endCols(o.nEnd[lod], zHead, t.z[0] - (o.bow.gap ?? 0.25), secs[0].sec, xR0, rabB, shrB, hbB))
    cols.push(...secs)
    let zEnd, zEndFace = null
    if (o.stern.transom) {
        // the transom: its own section (aft face) and its forward face TH ahead of it, between it and the last station
        const T = o.stern.transom, ordered = orderSection(T.pts.map(([x, y], i) => ({x, y, tag: i === 0 ? 'rabbet' : i === T.pts.length - 1 ? 'sheer' : i === T.chineIndex ? 'chine' : undefined})))
        const sT = {z: T.z, table: false, sec: fitSection(ordered, cnt, breaks)}
        const last = secs.at(-1), zf = T.z - T.thick / FT, f = (zf - last.z) / (sT.z - last.z)
        cols.push({z: zf, table: false, sec: last.sec.map((p, i) => [p[0] + (sT.sec[i][0] - p[0]) * f, p[1] + (sT.sec[i][1] - p[1]) * f])}, sT)
        zEnd = T.z; zEndFace = zf
    } else {
        const rabS = clean([...o.stern.rabbet].sort((a, c) => a[0] - c[0])), shrS = clean([...o.stern.sheer].sort((a, c) => a[0] - c[0]))
        const zTail = o.stern.zHead ?? rabS.at(-1)[0], xRn = t.rabbet.at(-1).x, n = t.z.length
        const hbS = pchip([...t.z.slice(n - 4), zTail], [...t.sheer.slice(n - 4).map(p => p.x), o.stern.sheerHBHead ?? xRn])
        cols.push(...endCols(o.nEnd[lod], zTail, t.z.at(-1) + (o.stern.gap ?? 0.25), secs.at(-1).sec, xRn, rabS, shrS, hbS))
        zEnd = zTail
    }
    cols.sort((a, c) => a.z - c.z)
    const rows = loftRows(cols, 1)
    return {t, changes, rows, N, zHead, zEnd, zEndFace, rabB, shrB}
}

/**
 * The hull: the planking (both sides, one part `hull`, split at `boot` into `hull` above and `hull-bottom` below when
 * a bottom slot is given), the transom when there is one; and the hull's checks. Returns the context the craft's own
 * parts are made in. `o` as haerLoft's, plus {plank, slot, bottomSlot, boot, dwl (ft) | load (m³), fairWLs (ft)}.
 */
export function haerHull(b, t0, o) {
    const lod = b.lod
    const L = haerLoft(o.loftTable ?? t0, o, lod) // (a table with hand-faired points to loft from; the checks stay against t0)
    const zsF = L.rows[0].map(p => p[2])
    const kEnd = L.zEndFace !== null ? zsF.findIndex(z => z >= L.zEndFace - 1e-9) : zsF.length - 1
    const zFirst = zsF[0], zLastShell = zsF[kEnd]
    const zMid = (zFirst + zLastShell) / 2
    // the design waterline: given, or solved so the outer skin displaces the load
    let dwl = o.dwl
    const toM = (rows, d) => rows.map(r => r.map(([x, y, z]) => [x * FT, (y - d) * FT, (zMid - z) * FT]))
    if (dwl === undefined) {
        let lo = Math.min(...L.rows[0].map(p => p[1])), hi = Math.max(...L.rows.at(-1).map(p => p[1]))
        for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (volumeBelow(outerSolid(toM(L.rows, m))) < o.load) lo = m; else hi = m }
        dwl = (lo + hi) / 2
    }
    const rowsM = toM(L.rows, dwl)
    const shellRows = rowsM.map(r => r.slice(0, kEnd + 1))
    // carvel seams (o.grooves at its levels): grooves in the outer skin, lined off from row `from` to the sheer
    const gr = o.grooves && o.grooves.lods.includes(lod) ? grooveRows(shellRows, o.grooves.from, shellRows.length - 1, o.grooves.strakes, o.grooves.width, o.grooves.depth) : null
    const port = halfShell(shellRows, o.plank, null, 1, gr?.rows), stbd = halfShell(shellRows, o.plank, null, -1, gr?.rows)
    const hull = new Mesh().append(port.mesh).append(stbd.mesh)
    if (!o.envelopeOnly) importMesh(b, 'hull', o.slot, hull, {smooth: 50}) // envelopeOnly: the craft makes its own planking (a clinker hull's strakes)
    if (o.bottomSlot) {
        b.run({op: 'duplicate', object: 'hull', name: 'hull-bottom'}); b.add('hull-bottom', o.bottomSlot); b.smooth.set('hull-bottom', 50)
        b.run({op: 'primitive', type: 'cube', name: '__boot-up', width: 20, height: 10, depth: 40, position: [0, o.boot + 5, 0]})
        b.run({op: 'primitive', type: 'cube', name: '__boot-dn', width: 20, height: 10, depth: 40, position: [0, o.boot + 5, 0]})
        b.run({op: 'boolean', object: 'hull', with: '__boot-up', operation: 'INTERSECT'})
        b.run({op: 'boolean', object: 'hull-bottom', with: '__boot-dn', operation: 'DIFFERENCE'})
        b.touches('hull', 'hull-bottom', 'one planking: the boot line'); b.allowOverlap('hull', 'hull-bottom', 'one planking, two paints')
        if (o.bootTop) { // a painted band (a boot-top) between the bottom paint and the topsides
            b.run({op: 'duplicate', object: 'hull', name: 'hull-boot'}); b.add('hull-boot', o.bootTop.slot); b.smooth.set('hull-boot', 50)
            b.run({op: 'primitive', type: 'cube', name: '__bt-up', width: 20, height: 10, depth: 40, position: [0, o.bootTop.y + 5, 0]})
            b.run({op: 'primitive', type: 'cube', name: '__bt-dn', width: 20, height: 10, depth: 40, position: [0, o.bootTop.y + 5, 0]})
            b.run({op: 'boolean', object: 'hull', with: '__bt-up', operation: 'INTERSECT'})
            b.run({op: 'boolean', object: 'hull-boot', with: '__bt-dn', operation: 'DIFFERENCE'})
            b.touches('hull', 'hull-boot', 'one planking: the boot-top\'s upper line'); b.allowOverlap('hull', 'hull-boot', 'one planking'); b.touches('hull-boot', 'hull-bottom', 'one planking: the boot line'); b.allowOverlap('hull-boot', 'hull-bottom', 'one planking')
        }
    }
    const zm = z => (zMid - z) * FT, ym = y => (y - dwl) * FT
    const ctx = {L, rowsM, shellRows, port, stbd, kEnd, zMid, dwl, zm, ym, seams: gr?.frames ?? null, colZ: shellRows[0].map(p => p[2]), colX: shellRows[0].map(p => p[0]), colRab: shellRows[0].map(p => p[1]), colTop: port.edgeTop}
    if (L.zEndFace !== null) {
        const ring = k => { const out = []; for (let i = 0; i < L.N; i++) out.push(rowsM[i][k]); for (let i = L.N - 1; i >= 0; i--) out.push([-rowsM[i][k][0], rowsM[i][k][1], rowsM[i][k][2]]); return out }
        importMesh(b, 'transom', o.transomSlot ?? o.slot, outward(grid([ring(kEnd), ring(rowsM[0].length - 1)], {closed: true, capStart: true, capEnd: true})), {smooth: 30})
        for (const h of ['hull', ...(o.bottomSlot ? ['hull-bottom'] : []), ...(o.bootTop ? ['hull-boot'] : [])]) { b.touches(h, 'transom', 'the planks\' ends on the transom\'s face'); b.allowOverlap(h, 'transom', 'fastened to its edge') }
    }
    // ---- checks
    const tol = [4 * MM, 0.000863 * o.lodDist[0], 0.000863 * o.lodDist[1]][lod] // HAER ±4 mm; LOD 1, 2: a pixel at their switch distances
    ctx.tol = tol
    const probes = [], meta = []
    const part = y => o.envelopeOnly ? '__env' : !o.bottomSlot ? 'hull' : y < o.boot - 0.002 ? 'hull-bottom' : (o.bootTop && y < o.bootTop.y - 0.002) ? 'hull-boot' : y < o.boot + 0.002 ? 'hull-bottom' : 'hull'
    t0.z.forEach((z, s) => {
        for (const [w, hbs] of t0.waterlines) { const hb = hbs[s]; if (hb === null || hb === undefined || w >= t0.sheer[s].y || w <= t0.rabbet[s].y) continue
            probes.push(...probe(`__pw${probes.length}`, part(ym(w)), 'x', [ym(w), zm(z)], 0.001, (hb + 1) * FT)); meta.push({kind: 'WL', s, at: w, want: hb * FT, axis: 0, end: 'max'}) }
        for (const [bx, hs] of t0.buttocks) { const h = hs[s]; if (h === null || h === undefined || Array.isArray(h) || bx <= t0.rabbet[s].x) continue
            const maxHB = Math.max(t0.sheer[s].x, ...t0.waterlines.map(([, hbs]) => hbs[s] ?? 0), t0.chine ? t0.chine[s].x : 0)
            if (Math.abs(bx - t0.sheer[s].x) < 1 / 16 / 12 && t0.sheer[s].x >= maxHB - 1e-9 && Math.abs(h - t0.sheer[s].y) < 1 / 12) { // a buttock at the sheer's own half-breadth reads the sheer: the shell's top there
                probes.push(...probe(`__pb${probes.length}`, o.envelopeOnly ? '__env' : 'hull', 'y', [bx * FT - 2 * MM, zm(z)], ym(h) - 0.3, ym(h) + 0.3)); meta.push({kind: 'B (at the sheer)', s, at: bx, want: ym(h), axis: 1, end: 'max'}); continue }
            if (bx >= maxHB && !o.railPart) continue // beyond the widest: on a rail
            probes.push(...probe(`__pb${probes.length}`, bx >= maxHB ? o.railPart : part(ym(h)), 'y', [bx * FT, zm(z)], ym(h) - 0.5, ym(h) + 0.3)); meta.push({kind: 'B', s, at: bx, want: ym(h), axis: 1, end: 'min'}) }
        if (t0.chine) { probes.push(...probe(`__pc${probes.length}`, part(ym(t0.chine[s].y)), 'x', [ym(t0.chine[s].y), zm(z)], 0.001, (t0.chine[s].x + 1) * FT)); meta.push({kind: 'chine hb', s, want: t0.chine[s].x * FT, axis: 0, end: 'max'}) }
        if (!t0.sheer[s].fromProfile) probes.push(...probe(`__ps${s}`, o.envelopeOnly ? '__env' : 'hull', 'y', [t0.sheer[s].x * FT - 2 * MM, zm(z)], ym(t0.sheer[s].y) - 0.3, ym(t0.sheer[s].y) + 0.3)), meta.push({kind: 'sheer ht', s, want: ym(t0.sheer[s].y), axis: 1, end: 'max'}) // (a sheer height read off the drawn profile is no table entry)
        probes.push(...probe(`__ph${s}`, o.envelopeOnly ? '__env' : 'hull', 'x', [ym(t0.sheer[s].y) - 2 * MM, zm(z)], 0.001, (t0.sheer[s].x + 1) * FT)); meta.push({kind: 'sheer hb', s, want: t0.sheer[s].x * FT, axis: 0, end: 'max', slope: true})
    })
    // the section's direction at each probed point, from the loft's own column at that station: an error along the probe
    // counts by its part normal to the skin (a waterline grazing a flat bottom reads far along the probe for a hair off it)
    const colAt = zS => rowsM[0].findIndex(p => Math.abs(p[2] - zS) < 1e-6)
    const slopeAt = (zS, axis, v) => {
        const k = colAt(zS); if (k < 0) return 1
        for (let i = 0; i + 1 < rowsM.length; i++) { const a = rowsM[i][k], c = rowsM[i + 1][k], va = axis === 0 ? a[1] : a[0], vc = axis === 0 ? c[1] : c[0]
            if ((va - v) * (vc - v) <= 0 && va !== vc) { const tx = c[0] - a[0], ty = c[1] - a[1], l = Math.hypot(tx, ty); return axis === 0 ? Math.abs(ty / l) : Math.abs(tx / l) } }
        return 1
    }
    meta.forEach(m => { const zS = zm(t0.z[m.s]); m.k = axisFactor(m, zS) })
    function axisFactor(m, zS) { return m.kind === 'WL' ? slopeAt(zS, 0, ym(m.at)) : m.kind === 'B' ? slopeAt(zS, 1, m.at * FT) : 1 }
    const envCmds = o.envelopeOnly ? [importCmd('__env', outerSolid(rowsM))] : []
    b.verify(`offsets: ${meta.length} table entries, probed through ${o.envelopeOnly ? 'the planking\'s envelope (the strakes\' lands lie on it)' : 'the planking'} (±${(tol / MM).toFixed(1)} mm normal to the skin)`, [...envCmds, ...probes, ...(o.envelopeOnly ? [{op: 'delete', object: '__env'}] : [])], r0 => {
        const r = r0.slice(envCmds.length)
        const out = [], bad = []
        meta.forEach((m, k) => {
            const d = r[4 * k + 2]?.data?.[0]
            const got = d ? (m.end === 'max' ? d.max[m.axis] : d.min[m.axis]) : NaN
            const err = Math.abs(got - m.want) * m.k - (m.slope ? 2 * MM : 0) // the sheer's half-breadth read 2 mm under the sheer
            if (!(err <= tol)) bad.push(`${m.kind} st${m.s + 1}${m.at !== undefined ? ` @${m.at.toFixed(3)} ft` : ''}: ${(got * 1000).toFixed(1)} vs ${(m.want * 1000).toFixed(1)}`)
            out.push(err)
        })
        return {got: `worst ${(Math.max(...out) / MM).toFixed(2)} mm${bad.length ? '; ' + bad.slice(0, 4).join('; ') : ''}`, want: `<= ${(tol / MM).toFixed(1)} mm`, ok: bad.length === 0}
    })
    if (lod === 0) {
        const F = haerLoft(o.loftTable ?? t0, o, 0, true), bad = []
        for (const w of o.fairWLs) {
            const ts = [], vs = [], ns = []
            for (let k = 0; k < F.rows[0].length; k++) for (let i = 0; i + 1 < F.N; i++) { const a = F.rows[i][k], c = F.rows[i + 1][k]; if ((a[1] - w) * (c[1] - w) <= 0 && a[1] !== c[1]) { ts.push(a[2]); vs.push(a[0] + (c[0] - a[0]) * (w - a[1]) / (c[1] - a[1])); ns.push(Math.abs(c[1] - a[1]) / Math.hypot(c[0] - a[0], c[1] - a[1])); break } }
            // the reversal's sag counted normal to the skin (x along a waterline on a shallow bottom is a hair of surface)
            const n = inflections(ts, vs, ...F.t.middle, 1 / 16 / 12, ns); if (n) bad.push(`WL ${w.toFixed(2)}: ${n} at ${inflections.last.map(q => `${q[0].toFixed(1)}-${q[1].toFixed(1)} ft (${(q[2] * FT / MM).toFixed(1)} mm)`).join(', ')}`)
        }
        b.verify(`fairness: waterlines ${o.fairWLs.map(v => v.toFixed(2)).join(', ')} ft without inflections in the middle body (the flat of the keel, ${F.t.middle.map(v => v.toFixed(2)).join(' to ')} ft; on a fine loft; reversals over 1/16 in normal to the skin)`, [], () => ({got: bad.length ? bad.join(', ') : '0', want: '0', ok: !bad.length}))
        const all = [...(o.handFaired ?? []), ...L.changes]
        b.verify('faired points (each within 3 mm of the table)', [], () => ({got: all.length ? all.map(c => `${c.row} st${c.s + 1} ${((c.to - c.from) * FT / MM).toFixed(1)} mm${c.why ? ` (${c.why})` : ''}`).join('; ') : 'none', want: 'listed, each <= 3 mm', ok: all.every(c => Math.abs(c.to - c.from) * FT <= 3 * MM + 1e-9)}))
    }
    const outer = outerSolid(rowsM), wp = waterplane(rowsM, 0), vJS = volumeBelow(outer)
    ctx.waterplane = wp; ctx.volume = vJS
    if (o.load !== undefined) b.verify(`the solved waterline: the outer skin displaces the load ${o.load.toFixed(4)} m³ (${o.loadNote}) within 0.5%`, [], () => ({got: `${vJS.toFixed(4)} m³ at ${dwl.toFixed(4)} ft over the table's datum`, want: `${o.load.toFixed(4)} ±0.5%`, ok: Math.abs(vJS / o.load - 1) <= 0.005}))
    b.verify('displacement: the kernel (the outer skin\'s solid below the waterline) = JS within 0.5%', [importCmd('__disp', outer),
        {op: 'primitive', type: 'cube', name: '__below', width: 20, height: 6, depth: 60, position: [0, -3, 0]},
        {op: 'boolean', object: '__disp', with: '__below', operation: 'INTERSECT'},
        {op: 'measure', mode: 'topology', object: '__disp'}, {op: 'delete', object: '__disp'}], r => {
        const v = r[3].data[0].volume
        return {got: `kernel ${v.toFixed(4)} m³, JS ${vJS.toFixed(4)} m³ (the planking's outside, the keel aside)`, want: 'within 0.5%', ok: Math.abs(v / vJS - 1) <= 0.005}
    })
    return ctx
}
