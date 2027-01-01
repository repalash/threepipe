/**
 * Office towers (town-set.spec.md 1.10-1.12; question 6: three folders sharing this builder): concrete slabs on a
 * perimeter column ring round a concrete core, a ceiling a floor, and the skin by type:
 *   glass: a curtain wall on the BCO's 1.5 m grid (Kawneer 1600: 63.5 mm sightline, 190.5 deep), vision glass from the
 *          raised floor to the ceiling and a spandrel band over it; a taller lobby; a louvred plant screen;
 *   deco:  NYC 1916 setbacks: a street wall, two setbacks of 3 m, a tower of a quarter of the lot, a stepped crown;
 *          stone piers on every module, recessed windows and dark spandrels between them;
 *   brut:  precast window units, one a module a floor, with splayed reveals; the ground floor set back behind pilotis;
 *          a solid concrete crown floor.
 * Repeated parts are joined per face per floor (or per face), as the spec plans, to keep the run short.
 *
 * Frame: the origin is the centre of the footprint, front +z (the entrance).
 */
import {MM, IN, Parts, WallFrame} from './common.mjs'
import {finishTerrace} from './terrace-checks.mjs'

export const MOD = 1.5, FLOOR = 3.9, LOBBY = 6.0, SLAB = 0.30, RAISED = 0.15, CLEAR = 2.70 // BCO; CTBUH (snippet); chosen
export const MULL = [63.5 * MM, 190.5 * MM] // Kawneer 1600: 2½ in sightline, 7½ in deep

export function buildTower(b, kind, o = {}) {
    const lod = b.lod, R = new Parts(b)
    const floors = o.floors ?? 19
    const levelY = k => LOBBY + (k - 1) * FLOOR // the top of floor k's structural slab (k = 1 .. floors); the roof is k = floors + 1
    const tiers = kind === 'deco' ? [{h: 18.0, top: 7}, {h: 15.0, top: 10}, {h: 12.0, top: 13}, {h: 9.0, top: 21}] : [{h: 15.0, top: floors}] // half sizes; the last floor of each tier
    const H0 = tiers[0].h, CORE = 6.0, COL = 0.6, CIN = 0.6 // the core's half size; columns 0.6 square, 0.6 m in from the skin
    const yRoof = levelY(tiers.at(-1).top + 1)
    const FX = new WallFrame(R, 'x'), FZ = new WallFrame(R, 'z')
    const glassSlot = kind === 'glass' ? 'glass-tint' : 'glass'
    const join = (n, list) => list.length ? R.join(n, list) : null
    // ---- the ground slab, the core, the lobby's entrance ----
    const base = kind === 'brut' ? H0 - 3.0 : H0 // the brutalist ground floor stands 3 m behind its pilotis
    R.box('slab-0', 'concrete', [-H0, 0, -H0], [H0, RAISED, H0])
    R.box('core', 'concrete', [-CORE, RAISED, -CORE], [CORE, yRoof + (kind === 'deco' ? 0 : 1.5), CORE]) // (a lift overrun over the roof; under the deco crown, the roof)
    if (lod === 0) { // the lift doors' recesses on the core's front face, two a floor
        const cs = []
        for (let k = 0; k <= tiers.at(-1).top; k++) { const y = k === 0 ? RAISED : levelY(k) + RAISED; for (const x of [-1.5, 1.5]) cs.push(R.cutter(`lift-${k}-${x}`, [x - 0.55, y, CORE - 0.1], [x + 0.55, y + 2.2, CORE + 0.002])) }
        b.cut('core', cs)
    }
    // ---- floors: slabs (rings round the core), ceilings, perimeter columns between the slabs ----
    const tierOf = k => tiers.find(t => k <= t.top) ?? tiers.at(-1)
    const ring = (n, slot, h, y0, y1) => { const parts = [R.box(`${n}-a`, slot, [-h, y0, CORE], [h, y1, h]), R.box(`${n}-b`, slot, [-h, y0, -h], [h, y1, -CORE]), R.box(`${n}-c`, slot, [-h, y0, -CORE], [-CORE, y1, CORE]), R.box(`${n}-d`, slot, [CORE, y0, -CORE], [h, y1, CORE])]; return join(n, parts) }
    const SKIN = kind === 'glass' ? 0.15 : kind === 'deco' ? 0.6 : 0.45, edge = t => t.h - SKIN // the slab's edge: behind the skin's depth
    for (let k = 1; k <= tiers.at(-1).top + 1; k++) {
        const t = k <= tiers.at(-1).top ? tierOf(k) : tiers.at(-1), y = levelY(k), h = edge(k === tiers.at(-1).top + 1 ? t : tierOf(k))
        ring(`slab-${k}`, 'concrete', h, y - SLAB, y)
        if (lod < 2 && k > 1) ring(`ceiling-${k - 1}`, 'plaster', edge(tierOf(k - 1)), y - SLAB - 0.75, y - SLAB - 0.73)
        if (lod < 2 && k === 1) ring('ceiling-0', 'plaster', kind === 'brut' ? base - 0.15 : edge(tierOf(1)), y - SLAB - 0.75, y - SLAB - 0.73)
    }
    // columns: a ring 0.6 m in from the skin, on about 7.5 m centres, each storey between its slabs (joined per storey)
    if (lod === 2) b.dropSlot('plaster', 'the ceilings go at LOD 2 (spec 4: unseen through the glass at 850 m)')
    for (let k = 0; k <= tiers.at(-1).top; k++) {
        if (lod === 2 && !(kind === 'brut' && k === 0)) continue // (LOD 2: the inner columns are unseen; the pilotis stay)
        const t = tierOf(Math.max(1, k)), h = t.h - Math.max(CIN, SKIN) - COL / 2
        const y0 = k === 0 ? RAISED : levelY(k), y1 = levelY(k + 1) - SLAB
        const xs = [], n = Math.max(2, Math.round(2 * h / 7.5)); for (let i = 0; i <= n; i++) xs.push(-h + 2 * h * i / n)
        const pts = [...new Set([...xs.flatMap(x => [`${x},${-h}`, `${x},${h}`]), ...xs.flatMap(z => [`${-h},${z}`, `${h},${z}`])])].map(s => s.split(',').map(Number))
        // (each column in two parts, under and over the ceiling, which runs through between them, LOD 0-1)
        const yc0 = y1 - 0.75, yc1 = y1 - 0.73
        join(`columns-${k}`, pts.flatMap(([x, z], i) => lod < 2 ? [R.box(`col-${k}-${i}`, 'concrete', [x - COL / 2, y0, z - COL / 2], [x + COL / 2, yc0, z + COL / 2]), R.box(`col-${k}-${i}u`, 'concrete', [x - COL / 2, yc1, z - COL / 2], [x + COL / 2, y1, z + COL / 2])] : [R.box(`col-${k}-${i}`, 'concrete', [x - COL / 2, y0, z - COL / 2], [x + COL / 2, y1, z + COL / 2])]))
    }
    // ---- the skin ----
    const faces = (h) => [['f', 'x', h, 1], ['b', 'x', -h, -1], ['l', 'z', -h, -1], ['r', 'z', h, 1]]
    if (kind === 'glass') glassSkin()
    else if (kind === 'deco') decoSkin()
    else brutSkin()
    entrance()
    // ---- checks (spec 3) ----
    b.landmark('floor to floor 3900 (floor 2\'s slab top)', 'slab-2', 'max', 'y', levelY(2), 1 * MM)
    b.landmark('floor 1\'s slab top at the lobby\'s 6.0 m', 'slab-1', 'max', 'y', LOBBY, 1 * MM)
    b.verify('clear height (raised floor to ceiling) 2700, within 2600-2800', [], () => { const c = (levelY(2) - SLAB - 0.75) - (levelY(1) + RAISED); return {got: `${(c / MM).toFixed(0)} mm`, want: '2700 ±1, 2600-2800', ok: Math.abs(c - CLEAR) <= 1 * MM} })
    b.verify('window to core 9000 within 6000-13500 (the lowest tier)', [], () => { const d = tiers[0].h - CORE; return {got: `${(d / MM).toFixed(0)} mm`, want: kind === 'deco' ? '6000-13500' : '9000 ±1', ok: kind === 'deco' ? d >= 6 && d <= 13.5 : Math.abs(d - 9.0) <= 1 * MM} })
    b.verify('counts: floors, modules a face (the lowest tier)', [], () => ({got: `${tiers.at(-1).top} floors over the lobby, ${Math.round(2 * tiers[0].h / MOD)} modules`, want: kind === 'deco' ? '21 floors, 24 modules' : `${floors}, 20`, ok: kind === 'deco' ? tiers.at(-1).top === 21 && Math.round(2 * tiers[0].h / MOD) === 24 : tiers.at(-1).top === floors && Math.round(2 * tiers[0].h / MOD) === 20}))
    if (kind === 'deco') b.verify('NYC 1916, a 2x district on a 60 ft street: each tier\'s top ≤ 36.58 + 4 x its setback; the tower ≤ 25% of the lot', [], () => {
        const out = tiers.slice(0, 3).map((t, i) => { const top = levelY(t.top + 1) + 1.1, set = H0 - t.h, lim = 36.576 + 4 * set; return {label: `tier ${i}`, got: `${top.toFixed(2)} m`, want: `≤ ${lim.toFixed(2)}`, ok: top <= lim} })
        out.push({label: 'tower area', got: `${((2 * tiers[3].h) ** 2 / (2 * H0) ** 2 * 100).toFixed(1)}%`, want: '≤ 25%', ok: (2 * tiers[3].h) ** 2 <= 0.25 * (2 * H0) ** 2 + 1e-9})
        return out
    })
    finishTerrace(b, {R, env: o.env}, {budget: o.budget ?? [90000, 30000, 12000]})
    return {R, tiers, yRoof}

    // ======== the glass tower's curtain wall ========
    function glassSkin() {
        // LOD 0: a stick system: continuous mullions 63.5 x 190.5; transoms, vision panes and spandrels between them, a
        // module a floor. LOD 1: the mullions' 50 mm caps over a continuous band a floor (the transoms, 63.5 mm, a quarter
        // of a pixel at 284 m, go). LOD 2: the bands only (spec 4).
        const h = H0, nM = Math.round(2 * h / MOD), yTop = yRoof + 1.1 // the wall runs up 1.1 m as the parapet
        for (const [f, axis, face, dir] of faces(h)) {
            const F = axis === 'x' ? FX : FZ, U = d => face - dir * d, corner = axis === 'x' // front and back carry the corners
            const am = i => -h + i * MOD
            const door = i => f === 'f' && (i === nM / 2 - 1 || i === nM / 2)
            // the modules' spans between mullions (the sides' end modules stop behind the corner mullions' depth)
            const span = i => [i === 0 ? (corner ? am(0) + MULL[0] / 2 : -h + MULL[1] - 0.05) : am(i) + MULL[0] / 2, i === nM - 1 ? (corner ? am(nM) - MULL[0] / 2 : h - MULL[1] + 0.05) : am(i + 1) - MULL[0] / 2]
            if (lod < 2) {
                const ms = []
                for (let i = corner ? 0 : 1; i <= (corner ? nM : nM - 1); i++) {
                    const a = am(i), a0 = a - MULL[0] / 2, a1 = a + MULL[0] / 2
                    ms.push(F.box(`mul-${f}${i}`, 'steel-dark', a0, a1, f === 'f' && i === nM / 2 ? 3.15 : RAISED, yTop, lod === 0 ? U(MULL[1] - 0.05) : U(0), U(-0.05))) // (the door bay's middle mullion starts over its transom)
                }
                join(`mullions-${f}`, ms)
            }
            const glassL = [], spl = [], trs = []
            const ga = corner ? -h : -h + MULL[1] - 0.05, gc = -ga
            const band = (n, slot, y0, y1, u0, u1, skip) => { // a module a piece at LOD 0, one piece beyond
                if (lod === 0) { for (let i = 0; i < nM; i++) if (!(skip && skip(i))) { const [a0, a1] = span(i); (slot === 'tr' ? trs : slot === 'sp' ? spl : glassL).push(F.box(`${n}-${i}`, slot === 'tr' || slot === 'sp' ? 'steel-dark' : slot, a0, a1, y0, y1, u0, u1)) } }
                else (slot === 'tr' ? trs : slot === 'sp' ? spl : glassL).push(F.box(n, slot === 'tr' || slot === 'sp' ? 'steel-dark' : slot, ga, gc, y0, y1, u0, u1))
            }
            const gU = lod === 0 ? [U(0.003), U(-0.003)] : lod === 1 ? [U(0.006), U(0)] : [U(-0.047), U(-0.053)]
            const sU = lod < 2 ? [U(0.02), U(0)] : [U(0.02), U(-0.05)]
            for (let k = 1; k <= tiers[0].top; k++) {
                const y = levelY(k), yv1 = y + RAISED + CLEAR, yn = levelY(k + 1)
                band(`gl-${f}${k}`, glassSlot, y + 0.03, yv1 - 0.03, ...gU)
                band(`sp-${f}${k}`, 'sp', yv1 + 0.03, yn - 0.03, ...sU)
                if (lod === 0) for (const [j, yt] of [[0, y], [1, yv1]]) band(`tr-${f}${k}-${j}`, 'tr', yt - 0.03, yt + 0.03, U(0.12), U(-0.04)) // (each transom covers 30 mm of the glass or spandrel either side)
            }
            if (lod === 0) band(`tr-${f}R`, 'tr', yRoof - 0.03, yRoof + 0.03, U(0.12), U(-0.04))
            // the lobby: full-height glass with a deeper transom at 3.0 m (the door bay's lower glass left out); the parapet
            if (lod < 2 || f !== 'f') { band(`gl-${f}L0`, 'glass', RAISED + (lod === 0 ? 0.03 : 0), 2.95, ...gU, door); band(`gl-${f}L1`, 'glass', 3.15, LOBBY - 0.03, ...gU) }
            else { glassL.push(F.box(`gl-${f}La`, 'glass', ga, -MOD - MULL[0] / 2, RAISED, 2.95, ...gU), F.box(`gl-${f}Lb`, 'glass', MOD + MULL[0] / 2, gc, RAISED, 2.95, ...gU)); band(`gl-${f}L1`, 'glass', 3.15, LOBBY - 0.03, ...gU) }
            if (lod === 1 && f === 'f') { // the continuous lobby band, less the door bay
                glassL.splice(glassL.indexOf(`gl-${f}L0`), 1); b.run({op: 'delete', object: `gl-${f}L0`}); R.boxes.delete(`gl-${f}L0`); b.objects = b.objects.filter(o => o !== `gl-${f}L0`); for (const [s2, ns] of b.slots) b.slots.set(s2, ns.filter(o => o !== `gl-${f}L0`)); b.checks.closed = b.checks.closed.filter(o => o !== `gl-${f}L0`)
                glassL.push(F.box(`gl-${f}La`, 'glass', ga, -MOD - MULL[0] / 2, RAISED, 2.95, ...gU), F.box(`gl-${f}Lb`, 'glass', MOD + MULL[0] / 2, gc, RAISED, 2.95, ...gU))
            }
            band(`tr-${f}L`, 'tr', 2.95, 3.15, lod === 0 ? U(MULL[1] - 0.05) : sU[0], lod === 0 ? U(-0.05) : sU[1])
            band(`sp-${f}P`, 'sp', yRoof + 0.03, yTop, ...sU)
            join(`glass-${f}`, glassL); join(`spandrels-${f}`, spl); join(`transoms-${f}`, trs)
        }
        // the plant screen: aluminium louvres set back 1.5 m, 4.5 m tall from the roof (LOD 0 slats; a box beyond)
        const hs = h - 1.5, y0 = yRoof, y1 = yRoof + 4.5
        for (const [f, axis, face, dir] of faces(hs)) {
            const F = axis === 'x' ? FX : FZ, U = d => face - dir * d, a = axis === 'x' ? hs : hs - 0.1
            if (lod === 0) { const sl = []; for (let y = y0 + 0.1, i = 0; y < y1 - 0.05; y += 0.2, i++) sl.push(F.box(`louvre-${f}${i}`, 'aluminium', -a, a, y, y + 0.1, U(0.1), U(0)), F.box(`louvre-${f}${i}p`, 'aluminium', -a, a, y - 0.1, y, U(0.05), U(0.1)) ); join(`screen-${f}`, sl) }
            else F.box(`screen-${f}`, 'aluminium', -a, a, y0, y1, U(0.1), U(0))
        }
        // posts of the screen at its corners
        for (const [k, x, z] of [['a', -hs, -hs], ['b', hs, -hs], ['c', hs, hs], ['d', -hs, hs]]) R.box(`screen-post-${k}`, 'steel-dark', [x - (x < 0 ? -0.0 : 0.1) - (x < 0 ? 0 : 0), y0, z - (z < 0 ? 0 : 0.1)].map((v, i) => i === 0 ? (x < 0 ? x + 0.1 : x - 0.2) : i === 2 ? (z < 0 ? z + 0.1 : z - 0.2) : v), [x < 0 ? x + 0.2 : x - 0.1, y1, z < 0 ? z + 0.2 : z - 0.1])
    }

    // ======== the art-deco tower's piers, recessed windows and spandrels, copings, crown ========
    function decoSkin() {
        tiers.forEach((t, ti) => {
            const h = t.h, kA = ti === 0 ? 0 : tiers[ti - 1].top + 1, kB = t.top, nM = Math.round(2 * h / MOD)
            const yA = kA === 0 ? RAISED : levelY(kA), yB = levelY(kB + 1) + 1.1 // to the parapet's top
            for (const [f, axis, face, dir] of faces(h)) {
                const F = axis === 'x' ? FX : FZ, U = d => face - dir * d, corner = axis === 'x', RC = 0.15, PW = 0.45
                const ps = [], inf = []
                for (let i = corner ? 0 : 1; i <= (corner ? nM : nM - 1); i++) {
                    const a = -h + i * MOD, a0 = Math.max(-h - (corner ? 0 : 0), a - PW / 2), a1 = Math.min(h, a + PW / 2)
                    if (lod < 2) ps.push(F.box(`pier-${f}${ti}-${i}`, 'stone', i === 0 ? -h : a0, i === nM ? h : a1, yA, yB, U(lod === 0 ? RC + 0.05 : RC), U(0))) // (LOD 1: in front of the floors' continuous bands)
                }
                // (LOD 2: the piers' 1.5 m rhythm is 1.6 px: the face is the backing's, flat; the bands stay)
                if (lod < 2) join(`piers-${f}${ti}`, ps)
                if (ti === 0 && f === 'f' && lod < 2) b.cut(`piers-${f}${ti}`, [R.cutter('portal-o-piers', [-1.6, RAISED - 0.002, U(RC + 0.05) - 0.002], [1.6, LOBBY - 1.2, U(-0.002)])])
                // between the piers, 150 behind their faces: windows (steel casements, glass) and dark spandrels, per floor;
                // LOD 2: one band at the bay's mean plane
                const ga = -h + (corner ? PW / 2 : PW / 2), gc = h - PW / 2
                for (let k = kA; k <= kB; k++) {
                    const y = k === 0 ? RAISED : levelY(k), yv1 = k === 0 ? LOBBY - 1.2 : y + RAISED + CLEAR, yn = levelY(k + 1)
                    const ins = []
                    const lim = corner ? h : h - 0.6 // (the sides' infill stops behind the front's and back's backing)
                    if (lod > 0) { // a band a floor: the window band and the spandrel band behind the piers (LOD 2: at the face's plane)
                        const uA = lod < 2 ? U(RC + 0.05) : U(0.006), uW = lod < 2 ? U(RC + 0.044) : U(0), uS = lod < 2 ? U(RC) : U(0)
                        const parts = k === 0 && f === 'f' ? [[ga, -1.6], [1.6, gc]] : [[Math.max(ga, -lim), Math.min(gc, lim)]]
                        parts.forEach(([a0, a1], q) => { ins.push(F.box(`win-${f}${k}-${q}`, glassSlot, a0, a1, y, yv1, uA, uW)); ins.push(F.box(`spd-${f}${k}-${q}`, 'steel-dark', a0, a1, yv1, yn, uA, uS)) })
                    }
                    else for (let i = 0; i < nM; i++) {
                        const a0 = Math.max(-lim, -h + i * MOD + PW / 2), a1 = Math.min(lim, -h + (i + 1) * MOD - PW / 2)
                        if (k === 0 && f === 'f' && Math.abs((a0 + a1) / 2) < 1.6) continue // the portal
                        ins.push(F.box(`win-${f}${k}-${i}`, glassSlot, a0, a1, y, yv1, U(RC + 0.05), U(RC + 0.044)))
                        ins.push(F.box(`spd-${f}${k}-${i}`, 'steel-dark', a0, a1, yv1, yn, U(RC + 0.05), U(RC)))
                        if (lod === 0 && k > 0) ins.push(...chevron(F, `chev-${f}${k}-${i}`, a0, a1, yv1, yn, U(RC), dir))
                    }
                    join(`infill-${f}${k}`, ins)
                }
                // the backing wall behind the infill (the slab edges and the spandrels' backs): solid, 0.45 deep behind the piers' 0.6
                F.box(`back-${f}${ti}`, lod < 2 ? 'concrete' : 'stone', corner ? -h : -h + 0.6, corner ? h : h - 0.6, yA, yB, U(0.6), U(lod < 2 ? RC + 0.05 : 0.006)) // (LOD 2: the stone face itself)
                if (ti === 0 && f === 'f') b.cut(`back-${f}${ti}`, [R.cutter('portal-o-back', [-1.6, RAISED - 0.002, U(0.6) - 0.002], [1.6, LOBBY - 1.2, U(-0.002)])])
                // the coping at the tier's top: stone, over the piers and the parapet
                F.box(`coping-${f}${ti}`, 'stone', corner ? -h - 0.05 : -h + 0.6, corner ? h + 0.05 : h - 0.6, yB, yB + 0.15, U(0.6), U(-0.05))
            }
            // the roof at the setback: the next tier's slab is this tier's roof (a terrace) out to the parapet
            // (the terrace: from under the next tier's skin out to this tier's parapet)
            if (ti < tiers.length - 1) { const hn = tiers[ti + 1].h - 0.6; R.box(`terrace-${ti}-a`, 'concrete', [-h + 0.6, yB - 1.1 - 0.0 - SLAB, hn], [h - 0.6, yB - 1.1, h - 0.6]); R.box(`terrace-${ti}-b`, 'concrete', [-h + 0.6, yB - 1.1 - SLAB, -h + 0.6], [h - 0.6, yB - 1.1, -hn]); R.box(`terrace-${ti}-c`, 'concrete', [-h + 0.6, yB - 1.1 - SLAB, -hn], [-hn, yB - 1.1, hn]); R.box(`terrace-${ti}-d`, 'concrete', [hn, yB - 1.1 - SLAB, -hn], [h - 0.6, yB - 1.1, hn]) ; R.join(`terrace-${ti}`, [`terrace-${ti}-a`, `terrace-${ti}-b`, `terrace-${ti}-c`, `terrace-${ti}-d`]) }
        })
        // the crown: two stepped tiers of stone and a finial (bronze) over the tower's roof
        const yC = levelY(tiers.at(-1).top + 1) // on the tower's roof slab and the core
        R.box('crown-1', 'stone', [-7.0, yC, -7.0], [7.0, yC + 5.25, 7.0]); R.box('crown-2', 'stone', [-5.0, yC + 5.25, -5.0], [5.0, yC + 8.25, 5.0])
        b.lathe('finial', 'brass', [[0, 0], [0.9, 0], [0.6, 0.6], [0.25, 1.2], [0.15, 3.0], [0, 3.4]], {center: [0, yC + 8.25, 0], segments: [16, 8, 6][lod]}); R.add('finial', [-0.9, yC + 8.25, -0.9], [0.9, yC + 11.65, 0.9])
        // crown faces: tall recessed panels (LOD 0-1) on each face of both tiers
        if (lod < 2) for (const [c, hh, y0, y1] of [['crown-1', 7.0, yC + 1.75, yC + 4.75], ['crown-2', 5.0, yC + 5.75, yC + 7.75]]) {
            const cs = []; for (const [f, axis, face, dir] of faces(hh)) for (let i = 0; i < 4; i++) { const a = -hh + (2 * hh) * (i + 0.5) / 4, F = axis === 'x' ? FX : FZ; cs.push(F.box(`${c}-pn-${f}${i}`, null, a - 0.5, a + 0.5, y0, y1, face - dir * 0.12, face + dir * 0.002)) }
            b.cut(c, cs)
        }
        // the roof of the tower under the crown, inside the parapet
        void IN
    }
    /** a chevron relief on a spandrel (LOD 0): two raised strips meeting at the spandrel's centre */
    function chevron(F, n, a0, a1, y0, y1, u, dir) {
        const ac = (a0 + a1) / 2, ym = (y0 + y1) / 2, w = 0.06, d = 0.015
        const L = F.thru(`${n}-l`, 'steel-dark', [[a0 + 0.08, ym - 0.2], [a0 + 0.08 + w, ym - 0.2], [ac + w / 2, ym + 0.2], [ac - w / 2, ym + 0.2]], u, u + dir * d)
        const Rr = F.thru(`${n}-r`, 'steel-dark', [[a1 - 0.08 - w, ym - 0.2], [a1 - 0.08, ym - 0.2], [ac + w / 2, ym + 0.2 - 0.0001], [ac - w / 2, ym + 0.2 - 0.0001]], u, u + dir * d)
        R.overlap(L, Rr, 'the chevron\'s strips meet at its point')
        return [L, Rr]
    }

    // ======== the brutalist tower: precast units with splayed reveals; pilotis; a solid crown floor ========
    function brutSkin() {
        const h = H0, nM = Math.round(2 * h / MOD), D = 0.45, WW = 1.0, WH = 2.2, SILLH = 0.9
        for (let k = 1; k <= tiers[0].top; k++) {
            const y = levelY(k) - SLAB, yn = levelY(k + 1) - SLAB, crown = k === tiers[0].top
            for (const [f, axis, face, dir] of faces(h)) {
                const F = axis === 'x' ? FX : FZ, U = d => face - dir * d, corner = axis === 'x'
                const parts = []
                if (crown) { parts.push(F.box(`crown-${f}`, 'concrete', corner ? -h : -h + D, corner ? h : h - D, y, yn + 1.1, U(D), U(0))) }
                else if (lod === 2) { // LOD 2 (735 mm a pixel): the sill and head bands and a glass band at the reveals' back (the 0.5 m fins are 0.7 px)
                    const wy0 = y + SILLH, wy1 = wy0 + WH, a0 = corner ? -h : -h + D, a1 = corner ? h : h - D
                    parts.push(F.box(`band-s-${f}${k}`, 'concrete', a0, a1, y, wy0, U(D), U(0)), F.box(`band-h-${f}${k}`, 'concrete', a0, a1, wy1, yn, U(D), U(0)))
                    parts.push(F.box(`bw-${f}${k}`, 'glass', corner ? -h + D : -h + D, corner ? h - D : h - D, wy0, wy1, U(D), U(D - 0.006)))
                }
                else {
                    // the units' members: fins between the windows (splayed in plan at LOD 0-1), a sill band and a head band
                    const wy0 = y + SILLH, wy1 = wy0 + WH
                    parts.push(F.along(`band-s-${f}${k}`, 'concrete', lod < 2 ? [[U(D), y], [U(0), y], [U(0), wy0 - 0.08], [U(0.06), wy0], [U(D), wy0]] : [[U(D), y], [U(0), y], [U(0), wy0], [U(D), wy0]], corner ? -h : -h + D, corner ? h : h - D))
                    parts.push(F.box(`band-h-${f}${k}`, 'concrete', corner ? -h : -h + D, corner ? h : h - D, wy1, yn, U(D), U(0)))
                    for (let i = 0; i <= nM; i++) {
                        const a = -h + i * MOD, half = (MOD - WW) / 2, sp = 0.12
                        if (!corner && (i === 0 || i === nM)) continue
                        const aL = Math.max(corner ? -h : -h + D, a - half), aR = Math.min(corner ? h : h - D, a + half)
                        // plan: the fin's outer face wider than its back by the splay on each window side
                        const pl = [[aL, U(D)], [aR, U(D)], [Math.min(aR + (i < nM ? sp : 0), corner ? h : h - D), U(0)], [Math.max(aL - (i > 0 ? sp : 0), corner ? -h : -h + D), U(0)]]
                        const poly = pl.map(([a2, u]) => axis === 'x' ? [a2, u] : [u, a2])
                        b.prismY(`fin-${f}${k}-${i}`, 'concrete', poly, wy0, wy1); R.add(`fin-${f}${k}-${i}`, [Math.min(...poly.map(p => p[0])), wy0, Math.min(...poly.map(p => p[1]))], [Math.max(...poly.map(p => p[0])), wy1, Math.max(...poly.map(p => p[1]))])
                        parts.push(`fin-${f}${k}-${i}`)
                    }
                    // the window in each unit at the back of the reveal (3 mm clear of the splays), in a steel frame at LOD 0
                    const fr = []
                    for (let i = 0; i < nM; i++) {
                        const a = -h + (i + 0.5) * MOD, lim = corner ? h : h - D, x0 = Math.max(-lim, a - WW / 2 + (lod === 0 ? 0.02 : 0.003)), x1 = Math.min(lim, a + WW / 2 - (lod === 0 ? 0.02 : 0.003)), u0 = U(D - 0.001), u1 = U(D - 0.007)
                        if (lod === 0) { const fw = 0.05; fr.push(F.box(`bf-${f}${k}-${i}a`, 'steel-dark', x0, x0 + fw, wy0, wy1, u0, U(D - 0.06)), F.box(`bf-${f}${k}-${i}b`, 'steel-dark', x1 - fw, x1, wy0, wy1, u0, U(D - 0.06)), F.box(`bf-${f}${k}-${i}c`, 'steel-dark', x0 + fw, x1 - fw, wy0, wy0 + fw, u0, U(D - 0.06)), F.box(`bf-${f}${k}-${i}d`, 'steel-dark', x0 + fw, x1 - fw, wy1 - fw, wy1, u0, U(D - 0.06)), F.box(`bf-${f}${k}-${i}e`, 'steel-dark', x0 + fw, x1 - fw, wy0 + 1.5, wy0 + 1.55, u0, U(D - 0.06))); parts.push(F.box(`bw-${f}${k}-${i}`, 'glass', x0 + fw, x1 - fw, wy0 + fw, wy1 - fw, U(D - 0.027), U(D - 0.033))) }
                        else parts.push(F.box(`bw-${f}${k}-${i}`, 'glass', x0, x1, wy0, wy1, u0, u1))
                    }
                    if (fr.length) { join(`frames-${f}${k}`, fr); R.overlap(`frames-${f}${k}`, `glazing-${f}${k}`, 'the panes sit in the frames\' rebates (the transom crosses the pane)') }
                }
                join(`units-${f}${k}`, parts.filter(n => !n.startsWith('bw-')))
                join(`glazing-${f}${k}`, parts.filter(n => n.startsWith('bw-')))
            }
        }
        // the ground floor: glazed, 3 m behind the pilotis (the perimeter columns of the floor ring above, standing free)
        const g = base
        for (const [f, axis, face, dir] of faces(g)) { const F = axis === 'x' ? FX : FZ, U = d => face - dir * d; if (f === 'f') { F.box('lobby-glass-fa', 'glass', -g, -1.5, RAISED, LOBBY - SLAB - 0.4, U(0.006), U(0)); F.box('lobby-glass-fb', 'glass', 1.5, g, RAISED, LOBBY - SLAB - 0.4, U(0.006), U(0)); F.box('lobby-glass-fc', 'glass', -1.5, 1.5, 2.95, LOBBY - SLAB - 0.4, U(0.006), U(0)) } else F.box(`lobby-glass-${f}`, 'glass', axis === 'x' ? -g : -g + 0.1, axis === 'x' ? g : g - 0.1, RAISED, LOBBY - SLAB - 0.4, U(0.006), U(0)); F.box(`lobby-head-${f}`, 'concrete', axis === 'x' ? -g : -g + 0.1, axis === 'x' ? g : g - 0.1, LOBBY - SLAB - 0.4, LOBBY - SLAB, U(0.1), U(0.006)) }
        R.box('roof-plant', 'steel-dark', [-4, yRoof + 1.5, -4], [4, yRoof + 3.0, 4]) // a plant room on the core
    }

    // ======== the entrance: a door pair on the axis of the front, a canopy (glass) or a portal (deco) ========
    function entrance() {
        // the door pair in a frame filling the door bay (3 m between the bay's mullions or piers), level with the lobby's
        // floor, a 1:20 ramp to the street; a glass canopy (glass tower) or a stone portal (deco)
        const z1 = kind === 'brut' ? base : H0, zf = kind === 'deco' ? z1 - 0.6 : z1, DW = 36 * IN, DH = 2.4
        const bay = kind === 'glass' ? MOD - MULL[0] / 2 : kind === 'deco' ? 1.6 : 1.5, top = kind === 'deco' ? RAISED + DH + 0.15 : 2.95
        R.prismX('ramp', 'concrete', [[H0, 0], [H0 + 3.0, 0], [H0, RAISED]], -2.0, 2.0)
        const zz = [zf - 0.025, zf + 0.02], la = DW + 0.0015
        R.box('door-frame', 'aluminium', [-bay, RAISED, zf - 0.05], [bay, top, zf + 0.04])
        b.cut('door-frame', [R.cutter('door-frame-o', [-la - 0.003, RAISED - 0.002, zf - 0.052], [la + 0.003, RAISED + DH + 0.003, zf + 0.042])])
        for (const [k, s] of [['l', -1], ['r', 1]]) {
            const n = `door-${k}`, x0 = s < 0 ? -la : 0.0015, x1 = s < 0 ? -0.0015 : la
            R.box(n, kind === 'deco' ? 'brass' : 'aluminium', [x0, RAISED + 0.003, zz[0]], [x1, RAISED + DH, zz[1]])
            if (kind !== 'deco') { b.cut(n, [R.cutter(`${n}-lite`, [x0 + 0.08, RAISED + 0.2, zz[0] - 0.002], [x1 - 0.08, RAISED + DH - 0.1, zz[1] + 0.002])]); R.box(`${n}-glass`, 'glass', [x0 + 0.08, RAISED + 0.2, zf - 0.003], [x1 - 0.08, RAISED + DH - 0.1, zf + 0.003]); b.attach(`${n}-glass`, n) }
            // the leaves swing out (an exit) on their outer edges
            b.moves(n, [s * (la + 0.003), 0, zz[1]], 'y', s < 0 ? [-30, -60, -90] : [30, 60, 90])
        }
        if (kind === 'deco') { // the portal: a stone surround standing out in front of the piers, glass over the doors
            R.box('portal-l', 'stone', [-2.4, RAISED, z1], [-1.6, 9.0, z1 + 0.3]); R.box('portal-r', 'stone', [1.6, RAISED, z1], [2.4, 9.0, z1 + 0.3])
            R.box('portal-h', 'stone', [-1.6, LOBBY - 1.2, z1], [1.6, 9.0, z1 + 0.3])
            R.box('portal-glass', 'glass', [-1.6, top, zf - 0.003], [1.6, LOBBY - 1.2, zf + 0.003])
        } else if (kind === 'glass') { // a glass canopy on two steel arms off the lobby's transom
            const cz = z1 + 0.05 + 1.8
            R.box('canopy', 'glass', [-2.0, 3.1, z1 + 0.05], [2.0, 3.12, cz])
            for (const [k, x] of [['l', -1.9], ['r', 1.9]]) R.box(`canopy-arm-${k}`, 'steel-dark', [x - 0.04, 3.0, z1 + 0.05], [x + 0.04, 3.1, cz])
        }
    }
}
