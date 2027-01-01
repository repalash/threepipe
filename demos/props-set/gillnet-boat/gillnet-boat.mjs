/**
 * gillnet-boat: a Columbia River gillnet bowpicker, 27'8" (boats-set.spec.md 1.6).
 *
 * Truth: HAER OR-168, Gillnet Fishing Vessel ENDEAVOR (1948): sheet 2 "Lines" and its table of offsets (hull-kit/
 * offsets.mjs ENDEAVOR; the stem and the bow's sheer digitised from the same sheet), sheet 1 (profile and plan), sheet 3
 * and the data pages: LOA 27'8", beam 7'9"; cedar planking 3/4"; oak ribs 1½ x 1½ on 10 in centres; sheer clamp oak
 * 1¼ x 3; keel oak 5" wide amidships tapering to 3¼" at the ends; a protective cage round the propeller; a net roller at
 * the bow; the fish locker; the lifting strake; the rub rail; a cabin with the helm.
 *
 * Frame: metres, y up, bow +z, port +x; y = 0 the painted waterline (WL 2'9"); z = 0 the middle of the planking's length.
 */
import {MM, IN} from '../lib.mjs'
import {FT, fi, fairRow, middleBody, densify, haerSections, endColumns, loftRows, halfShell, outerSolid, volumeBelow, waterplane, inflections, pchip, lin, clean, probe, sectionAt, atHeight, skinStrip, ribAt, innerSolid} from '../hull-kit/hull-kit.mjs'
import {Mesh, grid, outward, prism, revolve, tube, importMesh, importCmd, boxMesh, add, sub, mul, norm as norm3, cross as cross3} from '../hull-kit/mesh.mjs'
import {ENDEAVOR as T} from '../hull-kit/offsets.mjs'

export const meta = {id: 'gillnet-boat', label: 'Gillnet boat (Columbia River bowpicker, 27 ft)', ground: false, originPart: 'hull', colors: {'wood-raw': '#a88a62'},
    variants: {net: {params: {net: true}}}, poses: [{label: 'rudder hard over (35°)', params: {rudder: 35}}]}

const PLANK = 0.75 * IN // cedar 3/4" (sheet 3)
const TRANSOM_T = 1.75 * IN // (chosen)

/** the parsed table, feet */
export function table() {
    const z = T.stations.map(fi), n = z.length
    const B = Object.entries(T.buttocks).map(([b, hs]) => [fi(b), hs.map(fi)])
    // the transom's second crossing of buttock 2-8-1+ (its topside tumbles home: the cell reads 2-2-0/4-1-4+)
    const b4 = B.find(([b]) => Math.abs(b - fi('2-8-1+')) < 1e-9); b4[1][n - 1] = [fi('2-2-0'), fi('4-1-4+')]
    return {
        z, rabbet: z.map((_, s) => ({x: fi(T.rabbetHB[s]), y: fi(T.rabbet[s])})),
        keel: z.map((_, s) => ({x: fi(T.keelHB[s]), y: fi(T.keel[s])})),
        buttocks: B, waterlines: Object.entries(T.waterlines).map(([w, hb]) => [fi(w), hb.map(fi)]),
        sheer: z.map((_, s) => ({x: fi(T.sheerHB[s]), y: fi(T.sheer[s])})), dwl: fi(T.dwl),
    }
}
/** the table faired (spec 0.2 step 5): each waterline's and buttock's inflections in the middle body nudged out, every
 *  point by at most 3 mm (inside the offsets' 4 mm); returns the table and the changes */
export function fairedTable() {
    const t = table(), changes = []
    const tolF = 3 * MM / FT, [lo, hi] = middleBody(t.z, t.rabbet.map(r => r.y))
    t.middle = [lo, hi]
    for (const [w, hbs] of t.waterlines) { const r = fairRow(t.z, hbs, tolF, lo, hi); r.changes.forEach(c => changes.push({row: `WL ${w.toFixed(3)}`, ...c})); hbs.splice(0, hbs.length, ...r.v) }
    for (const row of t.buttocks) { const hs = row[1], plain = hs.map(h => Array.isArray(h) ? null : h); const r = fairRow(t.z, plain, tolF, lo, hi); r.changes.forEach(c => changes.push({row: `B ${row[0].toFixed(3)}`, ...c})); r.v.forEach((v, i) => { if (!Array.isArray(hs[i])) hs[i] = v }) }
    return {t, changes}
}

/** The loft (feet): the table columns, the bow's columns ahead of station 1 (digitised stem and sheer), the transom */
export function loft(lod, fine = false) {
    const {t, changes} = fairedTable()
    const N = fine ? 160 : [28, 14, 8][lod], per = fine ? 8 : [3, 2, 1][lod]
    // the table densified along its rows' battens; the table's own stations are every per-th column
    const secs = haerSections(densify(t, per), [N - 1])
    // the transom's forward face: a column TRANSOM_T ahead of T, between station 12 and T
    const zT = t.z.at(-1), zTf = zT - TRANSOM_T / FT, s12 = secs.at(-2), sT = secs.at(-1), f = (zTf - s12.z) / (sT.z - s12.z) // s12: the column just ahead of T
    const tf = {z: zTf, table: false, sec: s12.sec.map((p, i) => [p[0] + (sT.sec[i][0] - p[0]) * f, p[1] + (sT.sec[i][1] - p[1]) * f])}
    // the bow: the stem's rabbet and the sheer, digitised; the sheer's half-breadth through the table and the stem
    const rab = clean(T.stemRabbet.map(([z, y]) => [z, y]).sort((a, c) => a[0] - c[0]))
    const shr = clean(T.sheerBow)
    const zHead = rab[0][0], xR = t.rabbet[0].x
    const hbS = pchip([zHead, ...t.z.slice(0, 4)], [xR, ...t.sheer.slice(0, 4).map(p => p.x)])
    const nb = [7, 4, 2][lod]
    const zs = Array.from({length: nb}, (_, i) => zHead + 0.01 + (t.z[0] - 0.25 - zHead - 0.01) * (i / (nb - 1)) ** 1.6)
    const bow = endColumns(zs, secs[0].sec, xR, z => lin(rab, z), z => lin(shr, z), hbS)
    const cols = [...bow, ...secs.slice(0, -1), tf, sT].sort((a, c) => a.z - c.z)
    const rows = loftRows(cols.map(c => ({z: c.z, sec: c.sec})), 1)
    return {t, cols, rows, secs, zT, zTf, zHead, xR, rab, shr, N, changes}
}

export function build(b) {
    const lod = b.lod
    const L = loft(lod), t = L.t, t0 = table() // t0: the table as transcribed (the offsets are checked against it)
    // model frame: z' = (zMid - z) FT with zMid the middle of the planking's length; y' = (y - DWL) FT
    const zs = L.rows[0].map(p => p[2])
    const kT = zs.findIndex(z => z >= L.zTf - 1e-9) // the shell ends at the transom's forward face
    const zMid = (L.zHead + 0.01 + L.zTf) / 2 // the planking runs from the first bow column to the transom's face
    const M = r => r.map(([x, y, z]) => [x * FT, (y - t.dwl) * FT, (zMid - z) * FT])
    const rowsM = L.rows.map(r => M(r))
    const shellRows = rowsM.map(r => r.slice(0, kT + 1))
    const xR = L.xR * FT
    const port = halfShell(shellRows, PLANK, null, 1), stbd = halfShell(shellRows, PLANK, null, -1)
    const hull = new Mesh().append(port.mesh).append(stbd.mesh)
    // the planking, painted: white topsides, red bottom below a boot line 2 in over the painted waterline (chosen)
    const BOOT = 2 * IN
    importMesh(b, 'hull', 'paint-white', hull, {smooth: 50})
    b.run({op: 'duplicate', object: 'hull', name: 'hull-bottom'}); b.add('hull-bottom', 'paint-red'); b.smooth.set('hull-bottom', 50)
    b.run({op: 'primitive', type: 'cube', name: '__boot-up', width: 10, height: 5, depth: 14, position: [0, BOOT + 2.5, 0]})
    b.run({op: 'primitive', type: 'cube', name: '__boot-dn', width: 10, height: 5, depth: 14, position: [0, BOOT + 2.5, 0]})
    b.run({op: 'boolean', object: 'hull', with: '__boot-up', operation: 'INTERSECT'})
    b.run({op: 'boolean', object: 'hull-bottom', with: '__boot-dn', operation: 'DIFFERENCE'})
    b.touches('hull', 'hull-bottom', 'one planking: the boot line'); b.allowOverlap('hull', 'hull-bottom', 'one planking, two paints')
    // ---- the transom: the outer skin's sections at its forward face and at T, closed across the centreline at the rabbet
    const ring = k => { const out = []; for (let i = 0; i < L.N; i++) out.push(rowsM[i][k]); for (let i = L.N - 1; i >= 0; i--) out.push([-rowsM[i][k][0], rowsM[i][k][1], rowsM[i][k][2]]); return out }
    const kLast = rowsM[0].length - 1
    importMesh(b, 'transom', 'paint-white', outward(grid([ring(kT), ring(kLast)], {closed: true, capStart: true, capEnd: true})), {smooth: 30})
    b.touches('hull', 'transom', 'the planks\' ends on the transom\'s face'); b.allowOverlap('hull', 'transom', 'fastened to its edge')

    b.touches('hull-bottom', 'transom', 'the planks\' ends on the transom\'s face'); b.allowOverlap('hull-bottom', 'transom', 'fastened to its edge')
    const zm = z => (zMid - z) * FT, ym = y => (y - t.dwl) * FT
    // the keel and stem take the planks' edges on their sides: at every column of the shell, their half-breadth is the
    // rabbet's (the outer skin's first point) and their top is over the plank edge's top (port.edgeTop) by 1 in
    const colZ = shellRows[0].map(p => p[2]), colX = shellRows[0].map(p => p[0]), colTop = port.edgeTop.map(y => y + 1 * IN)
    const colRab = shellRows[0].map(p => p[1])
    const zDW = 22.53 // the deadwood's after end: the propeller cage's front frame (sheet 2)
    const keelPts = t0.z.map((z, s) => [z, t0.keel[s].y]).filter(([z]) => z <= 22.0)
    const kbot = z => z <= 22.0 ? pchip(keelPts.map(p => p[0]), keelPts.map(p => p[1]))(z) : t0.keel[9].y - (z - 22.0) * 0.14 // the foot slopes on to the cage (sheet 2)
    const zK0 = t0.z[0]
    // a lofted box per column: [x half-breadth, bottom, top] at z (feet) for each shell column in the range
    const loftBox = (ks, bot) => outward(grid(ks.map(k => { const hw = colX[k], z = colZ[k], b0 = bot(k), tp = colTop[k]
        return [[hw, b0, z], [hw, tp, z], [-hw, tp, z], [-hw, b0, z]] }), {closed: true, capStart: true, capEnd: true}))
    const zOf = k => zMid - colZ[k] / FT // feet from the stem
    const ksKeel = colZ.map((_, k) => k).filter(k => zOf(k) >= zK0 - 1e-6 && zOf(k) <= zDW + 1e-6)
    const ksAft = colZ.map((_, k) => k).filter(k => zOf(k) >= zOf(ksKeel.at(-1)) - 1e-6)
    importMesh(b, 'keel', 'wood-raw', loftBox(ksKeel, k => ym(kbot(zOf(k)))), {smooth: 20})
    // aft of the deadwood the keel is a plank between the garboards, its bottom 0.5 mm under the rabbet, to the transom
    importMesh(b, 'keel-aft', 'wood-raw', loftBox(ksAft, k => colRab[k] - 0.5 * MM), {smooth: 20})
    // ---- the stem: its forward face (digitised) down to the keel at station 1, then up the columns' plank-edge tops
    const front = clean(T.stemFront).map(([z, y]) => [zm(z), ym(y)])
    const ksBow = colZ.map((_, k) => k).filter(k => zOf(k) <= zK0 + 1e-6).sort((a, c) => colZ[c] - colZ[a]) // from station 1 forward
    const KEEL_W = xR
    const stemPoly = [...front, [colZ[ksKeel[0]], ym(t0.keel[0].y)], ...ksBow.map(k => [colZ[k], colTop[k]]), [colZ[ksBow.at(-1)] - 0.0, front[0][1]]]
    importMesh(b, 'stem', 'wood-raw', prism(stemPoly, [-KEEL_W, 0, 0], [0, 0, 1], [0, 1, 0], [2 * KEEL_W, 0, 0]), {smooth: 20})
    b.touches('stem', 'keel', 'scarfed to the keel at station 1'); b.allowOverlap('stem', 'keel', 'the scarf')
    for (const h of ['hull', 'hull-bottom']) for (const k of ['keel', 'keel-aft', 'stem']) { b.allowOverlap(h, k, 'the planks\' edges in the rabbet'); b.touches(h, k, 'the plank edges on its sides') }
    b.touches('keel', 'keel-aft', 'one keel'); b.allowOverlap('keel', 'keel-aft', 'one keel'); b.allowOverlap('keel-aft', 'transom', 'on the transom'); b.touches('keel-aft', 'transom', 'its end on the transom')

    // ======== the deck, the cockpits, the cabin (sheet 1, profile and plan, measured at its scale: 1 in = 1 ft) ========
    const sheerY = z => { const k = colZ.findIndex(v => v <= z); const kk = Math.max(1, k < 0 ? colZ.length - 1 : k); const a = shellRows.at(-1)[kk - 1], c = shellRows.at(-1)[kk]; const f = (z - a[2]) / ((c[2] - a[2]) || 1e-9); return a[1] + (c[1] - a[1]) * f }
    const innerHB = (z, y) => { const p = atHeight(sectionAt(port.inner, z), y); return p ? p.x : 0 }
    const CAMBER = 3 * IN, DECK_T = 1 * IN // (chosen) a 3 in crown over the beam
    const deckTop = (z, x) => sheerY(z) + CAMBER * (1 - (x / Math.max(0.3, innerHB(z, sheerY(z) - 0.01))) ** 2)
    const xs = lod < 2 ? [-1.4, -1.0, -0.6, -0.3, 0, 0.3, 0.6, 1.0, 1.4] : [-1.4, -0.7, 0, 0.7, 1.4]
    const slab = (zsS, topF, thick) => outward(grid(zsS.map(z => [...xs.map(x => [x, topF(z, x), z]), ...[...xs].reverse().map(x => [x, topF(z, x) - thick, z])]), {closed: true, capStart: true, capEnd: true}))
    importMesh(b, '__inner', null, innerSolid(port.inner))
    // the opening of the cockpits in plan: [z (m), half-width (m)]; the foredeck ahead of 2.94 ft, side decks 4 in
    const SIDE = 4 * IN, zC0 = 2.94, zCab0 = 14.3, zCab1 = 21.6, CAB_HW = 2.52 * FT
    const openHW = zf => { const z = zm(zf), side = innerHB(z, sheerY(z) - 0.01) - SIDE
        if (zf < zC0) return 0
        if (zf < zC0 + 1.5) return side * Math.sqrt(Math.max(0, 1 - ((zC0 + 1.5 - zf) / 1.5) ** 2))
        if (zf > zCab0 && zf < zCab1) return CAB_HW - 1.8 * IN
        return side }
    const openZs = []; for (let zf = zC0; zf <= L.zTf + 0.01; zf += [0.25, 0.5, 1.0][lod]) openZs.push(Math.min(zf, L.zTf + 0.5)); openZs.push(L.zTf + 0.5)
    const openPoly = [...openZs.map(zf => [zm(zf), openHW(Math.min(zf, L.zTf))]), ...[...openZs].reverse().map(zf => [zm(zf), -openHW(Math.min(zf, L.zTf))])]
    importMesh(b, '__open', null, prism(openPoly.map(([z, x]) => [x, z]), [0, -2, 0], [1, 0, 0], [0, 0, 1], [0, 4, 0]))
    importMesh(b, 'deck', 'wood-raw', slab(colZ, (z, x) => deckTop(z, x), DECK_T), {smooth: 30})
    b.run({op: 'boolean', object: 'deck', with: '__inner', operation: 'INTERSECT', cutters: 'keep'})
    b.cut('deck', ['__open'])
    for (const h of ['hull', 'stem', 'transom']) { b.allowOverlap('deck', h, 'laid on the clamp inside the planking'); b.touches('deck', h, 'its edge on the planking\'s inside') }
    b.allowOverlap('deck', 'keel*', 'boxes only'); b.allowOverlap('deck', 'hull-bottom', 'boxes only')
    // the cockpit sole: 0.55 ft under the waterline (chosen), from the foredeck's bulkhead to the transom
    const SOLE_Y = -0.55 * FT
    const soleZs = colZ.filter(z => z <= zm(zC0))
    importMesh(b, 'sole', 'wood-raw', slab(soleZs, () => SOLE_Y, DECK_T), {smooth: 30})
    // it lies on the ribs: inside an inner skin taken in by the ribs' 1 1/2 in (and 0.5 mm)
    const inR = port.inner.map((r, i) => r.map((p, k) => { const a = port.inner[Math.max(0, i - 1)][k], c = port.inner[Math.min(port.inner.length - 1, i + 1)][k], tx = c[0] - a[0], ty = c[1] - a[1], l = Math.hypot(tx, ty) || 1, d = 1.5 * IN + 25 * MM; return [Math.max(0.01, p[0] - ty / l * d), p[1] + tx / l * d, p[2]] }))
    importMesh(b, '__innerRib', null, innerSolid(inR))
    b.run({op: 'boolean', object: 'sole', with: lod < 2 ? '__innerRib' : '__inner', operation: 'INTERSECT', cutters: 'keep'})
    // LOD 2: no ribs or bearers (inside, under the sole): the sole reaches the planking
    if (lod === 2) { for (const h of ['hull', 'hull-bottom']) b.touches('sole', h, 'its edge on the planking') }
    // the sole's bearers: athwartship beams 2 in deep under it every 30 in, across the same inside (chosen)
    if (lod < 2) { const bz = []; for (let zf = zC0 + 1.0; zf < L.zTf - 0.5; zf += 2.5) bz.push(zm(zf))
      const bm = new Mesh(); for (const z of bz) bm.append(boxMesh([-1.5, SOLE_Y - DECK_T - 2 * IN, z - 0.75 * IN], [1.5, SOLE_Y - DECK_T, z + 0.75 * IN]))
      importMesh(b, 'sole-bearers', 'wood-raw', bm, {smooth: 20}); b.run({op: 'boolean', object: 'sole-bearers', with: '__innerRib', operation: 'INTERSECT', cutters: 'keep'})
      b.contact('sole', 'sole-bearers'); b.touches('sole', 'sole-bearers', 'laid on its bearers'); b.allowOverlap('sole', 'sole-bearers', 'on them')
      for (const o of ['hull', 'hull-bottom', 'keel', 'keel-aft', 'ribs-*', 'clamp', 'fish-locker', 'cabin', 'deck', 'coaming-*', 'transom', 'shaft', 'rudder*', 'propeller', 'prop-cage*', 'pilothouse', 'windows', 'net-roller*', 'lifting-strake*', 'rub-rail', 'exhausts', 'belaying*', 'tiller']) b.allowOverlap('sole-bearers', o, 'boxes only')
      for (const o of ['hull', 'hull-bottom', 'keel', 'keel-aft']) b.touches('sole-bearers', o, 'clear of the planking') }
    b.run({op: 'delete', object: ['__innerRib', '__inner']})
    for (const h of ['hull', 'hull-bottom', 'transom', 'keel', 'keel-aft']) { b.allowOverlap('sole', h, 'on the frames inside the planking'); b.touches('sole', h, 'its edge on the planking\'s inside') }
    // the coaming round the forward cockpit (to the cabin's front) and along the after cockpit: 1 in thick, 5 in high
    const coamSide = (zf0, zf1, side) => {
        const zfs = []; for (let zf = zf0; zf <= zf1 + 1e-6; zf += [0.25, 0.5, 1.0][lod]) zfs.push(Math.min(zf, zf1)); if (zfs.at(-1) < zf1) zfs.push(zf1)
        const rings = zfs.map(zf => { const z = zm(zf), x = openHW(zf), yb = deckTop(z, x + 0.5 * IN); return [[side * x, yb, z], [side * (x + 1 * IN), yb, z], [side * (x + 1 * IN), yb + 5 * IN, z], [side * x, yb + 5 * IN, z]] })
        return outward(grid(rings, {closed: true, capStart: true, capEnd: true}))
    }
    for (const sd of [1, -1]) {
        importMesh(b, `coaming-fore-${sd > 0 ? 'port' : 'stbd'}`, 'wood-raw', coamSide(zC0 + 0.15, zCab0, sd), {smooth: 30})
        importMesh(b, `coaming-aft-${sd > 0 ? 'port' : 'stbd'}`, 'wood-raw', coamSide(zCab1, L.zTf - 0.05, sd), {smooth: 30})
    }
    b.allowOverlap('coaming-*', 'deck', 'on the deck at the opening\'s edge'); b.touches('coaming-*', 'deck', 'on the deck'); b.allowOverlap('coaming-*', 'hull', 'boxes only'); b.allowOverlap('coaming-*', 'coaming-*', 'boxes only')
    b.allowOverlap('coaming-*', 'sole', 'boxes only'); b.allowOverlap('coaming-*', 'transom', 'boxes only'); b.allowOverlap('coaming-*', 'keel*', 'boxes only'); b.allowOverlap('coaming-*', 'hull-bottom', 'boxes only')
    // ---- the fish locker (A): on the sole amidships, 2.4 x 4.0 ft, 1.6 ft high (sheet 1 plan; its height chosen)
    importMesh(b, 'fish-locker', 'wood-raw', boxMesh([-2.0 * FT, SOLE_Y, zm(13.9)], [2.0 * FT, SOLE_Y + 1.6 * FT, zm(11.5)]))
    b.contact('fish-locker', 'sole'); b.allowOverlap('fish-locker', 'sole', 'on the sole'); b.touches('fish-locker', 'sole', 'on the sole')
    for (const h of ['hull', 'hull-bottom', 'keel', 'deck']) { b.allowOverlap('fish-locker', h, 'boxes only'); b.touches('fish-locker', h, 'clear of the planking') }
    // ---- the cabin: its lower house on the side decks (14.3 to 21.6 ft, 5.04 ft wide, roof 3.24 ft over the WL, a
    // rounded front), the raised pilothouse on it (from 15.94 ft, roof 4.56 ft over the WL, its windscreen a V raked aft)
    const ROOF1 = 3.24 * FT, ROOF2 = 4.56 * FT
    const cabZs = []; for (let i = 0; i <= 10; i++) cabZs.push(zCab0 + 0.9 * (1 - Math.cos(Math.PI / 2 * i / 10))) ; for (let zf = zCab0 + 1.2; zf <= zCab1 + 1e-6; zf += 0.6) cabZs.push(Math.min(zf, zCab1)); if (cabZs.at(-1) < zCab1) cabZs.push(zCab1)
    const cabRings = cabZs.map(zf => { const z = zm(zf), e = Math.min(1, (zf - zCab0) / 0.9), hw = Math.max(0.15 * FT, CAB_HW * Math.sqrt(1 - (1 - e) ** 2)), yb = deckTop(z, openHW(zf) + 0.2 * IN)
        return [[hw, yb, z], [hw, ROOF1, z], [-hw, ROOF1, z], [-hw, yb, z]] })
    importMesh(b, 'cabin', 'paint-white', outward(grid(cabRings, {closed: true, capStart: true, capEnd: true})), {smooth: 35})
    b.allowOverlap('cabin', 'deck', 'on the deck round its opening'); b.touches('cabin', 'deck', 'its walls on the side decks')
    for (const h of ['hull', 'sole', 'fish-locker', 'coaming-*', 'keel', 'keel-aft', 'hull-bottom']) { b.allowOverlap('cabin', h, 'boxes only'); b.touches('cabin', h, 'clear') }
    const PH_HW = 2.40 * FT, zPH = 15.94, RAKE = 0.9, VEE = 0.55
    const phRing = y => { const f = (y - ROOF1) / (ROOF2 - ROOF1), zc = zm(zPH + RAKE * f), zk = zm(zPH + RAKE * f + VEE)
        return [[0, y, zc], [PH_HW, y, zk], [PH_HW, y, zm(zCab1)], [-PH_HW, y, zm(zCab1)], [-PH_HW, y, zk]] }
    importMesh(b, 'pilothouse', 'paint-white', outward(grid([phRing(ROOF1), phRing(ROOF2)], {closed: true, capStart: true, capEnd: true})), {smooth: 20})
    for (const h of ['hull', 'deck', 'hull-bottom', 'sole', 'fish-locker', 'coaming-*', 'keel*']) { b.allowOverlap('pilothouse', h, 'boxes only'); b.allowOverlap('windows', h, 'boxes only') }
    b.allowOverlap('windows', 'cabin', 'boxes only'); b.touches('windows', 'cabin', 'clear')
    b.contact('pilothouse', 'cabin'); b.allowOverlap('pilothouse', 'cabin', 'on the cabin\'s roof'); b.touches('pilothouse', 'cabin', 'on the cabin\'s roof')
    // windows: panes 6 mm thick in recesses 15 mm deep: the pilothouse's side windows (17.1 to 20.7 ft, 3.45 to 4.26 ft)
    const panes = new Mesh(), cuts = []
    for (const sd of [1, -1]) {
        const x0 = sd * (PH_HW - 15 * MM), x1 = sd * (PH_HW + 2 * MM)
        const r = [[zm(20.7), 3.45 * FT], [zm(17.1), 3.45 * FT], [zm(17.1), 4.26 * FT], [zm(20.7), 4.26 * FT]]
        const rr = r.map(([z, y]) => [z, y]) // in [z, y]
        importMesh(b, `__win-${sd}`, null, prism(rr, [x0, 0, 0], [0, 0, 1], [0, 1, 0], [x1 - x0, 0, 0])); cuts.push(`__win-${sd}`)
        panes.append(prism(rr.map(([z, y], i) => [z + (i < 1 || i > 2 ? -1 : 1) * 0 , y]), [x0, 0, 0], [0, 0, 1], [0, 1, 0], [sd * 6 * MM, 0, 0]))
    }
    // the windscreen: a pane in each face of the V, inset 15 mm
    for (const sd of [1, -1]) {
        const yA = ROOF1 + 0.12 * FT, yB = ROOF2 - 0.10 * FT
        const P = (y, u) => { const f = (y - ROOF1) / (ROOF2 - ROOF1), zc = zm(zPH + RAKE * f), zk = zm(zPH + RAKE * f + VEE); return [sd * PH_HW * u, y, zc + (zk - zc) * u] }
        const quad = [P(yA, 0.12), P(yA, 0.88), P(yB, 0.88), P(yB, 0.12)]
        const nrm = norm3(cross3(sub(quad[1], quad[0]), sub(quad[3], quad[0])))
        const out = nrm[2] > 0 ? nrm : mul(nrm, -1) // the face's outward normal points forward
        const cutM = outward(grid([quad.map(p => add(p, mul(out, 2 * MM))), quad.map(p => add(p, mul(out, -15 * MM)))], {closed: true, capStart: true, capEnd: true}))
        importMesh(b, `__ws-${sd}`, null, cutM); cuts.push(`__ws-${sd}`)
        panes.append(outward(grid([quad.map(p => add(p, mul(out, -15 * MM))), quad.map(p => add(p, mul(out, -9 * MM)))], {closed: true, capStart: true, capEnd: true})))
    }
    b.cut('pilothouse', cuts)
    importMesh(b, 'windows', 'glass', panes, {smooth: 10})
    b.allowOverlap('windows', 'pilothouse', 'set in the recesses'); b.touches('windows', 'pilothouse', 'on the recesses\' backs')

    // ======== on deck: the net roller (D, the starboard bow), the belaying pin (B, port), the exhausts ========
    {   // the roller (D, sheet 1 plan, measured at 400 px/ft): Ø 0.535 ft, 2.0 ft long, its middle 1.40 ft to starboard
        // at 5.03 ft, its axis 25.5° off the keel in plan (forward end inboard), inside the forward cockpit's coaming. Two
        // iron cheek plates (the plan's round-ended bars) carry its spindle, tied by a flat bar along their outboard
        // edge (the plan's double line 0.475 ft outboard of the axis). The stand on the sole, and the roller's top 1 in
        // over the coaming (so the net runs over it), are chosen: the profile does not show it.
        const ang = 25.5 * Math.PI / 180, zc = zm(5.03), xc = -1.40 * FT, len = 2.0 * FT, R = 0.535 / 2 * FT, half = len / 2
        const coamTop = deckTop(zc, openHW(5.03) + 0.5 * IN) + 5 * IN, axisY = coamTop + 1 * IN - R
        const ax = [Math.sin(ang), 0, Math.cos(ang)], wv = [Math.cos(ang), 0, -Math.sin(ang)], cen = [xc, axisY, zc] // u: forward and inboard; w: across, inboard
        const at = (u, w, y) => [cen[0] + ax[0] * u + wv[0] * w, y, cen[2] + ax[2] * u + wv[2] * w]
        const seg = [16, 10, 6][lod], sseg = [8, 6, 4][lod]
        const place = ([u, r, a]) => at(u, r * Math.sin(a), cen[1] + r * Math.cos(a)) // a lathe along the axis
        const lathe = (prof, n) => { const m = new Mesh(); const id = prof.map(([r, u]) => r < 1e-9 ? [m.v(place([u, 0, 0]))] : Array.from({length: n}, (_, k) => m.v(place([u, r, 2 * Math.PI * k / n]))))
            for (let i = 0; i + 1 < id.length; i++) for (let k = 0; k < n; k++) { const A = id[i], B = id[i + 1], a0 = A[k % A.length], a1 = A[(k + 1) % A.length], b0 = B[k % B.length], b1 = B[(k + 1) % B.length]; const f = [a0, a1, b1, b0].filter((v, j, arr) => arr.indexOf(v) === j); if (f.length >= 3) m.f(...f) }
            return outward(m) }
        const RB = (0.012 + 1 * MM) / Math.cos(Math.PI / sseg) / Math.cos(Math.PI / seg) // the bore: clear of the spindle's corners
        // the profile closed back along the bore (a tube), lofted as a loop
        importMesh(b, 'net-roller', 'rubber', latheLoop([[RB, -half], [R * 0.9, -half], [R, -half + 0.02], [R, half - 0.02], [R * 0.9, half], [RB, half]], seg, place), {smooth: 40})
        b.moves('net-roller', cen, ax, [45, 90, 180, 270]) // it turns on its spindle, about its own oblique axis
        const SP = half + 2 * MM + 12 * MM + 30 * MM
        importMesh(b, 'net-roller-spindle', 'steel-dark', lathe([[0, -SP], [0.012, -SP], [0.012, SP], [0, SP]], sseg), {smooth: 40})
        // the cheeks: 12 mm plates 2 mm clear of the roller's ends, on the sole, up to 0.6 R over the axis;
        // their outboard feet kept 40 mm inside the sole's edge (the ribs' inside)
        const wOut = -0.525 * FT, wIn = 0.475 * FT, yT = axisY + 0.6 * R, y0 = SOLE_Y
        const inside = p => Math.abs(p[0]) <= innerHB(p[2], SOLE_Y) - 1.5 * IN - 40 * MM
        for (const e of [-1, 1]) {
            const u0 = e * (half + 2 * MM), u1 = e * (half + 2 * MM + 12 * MM)
            let wb = -0.35 * FT; while (![u0, u1].every(u => inside(at(u, wb, y0)))) wb += 5 * MM
            const ring = u => [at(u, wb, y0), at(u, 0.35 * FT, y0), at(u, wIn, yT), at(u, wOut, yT)]
            importMesh(b, `net-roller-cheek-${e > 0 ? 'a' : 'b'}`, 'steel-dark', outward(grid([ring(u0), ring(u1)], {closed: true, capStart: true, capEnd: true})), {smooth: 20})
        }
        // the tie bar: 1.2 x 2 in flat bar between the cheeks' inner faces, at their outboard top corners
        const uT = half + 2 * MM, ringT = u => [at(u, wOut, yT - 2 * IN), at(u, wOut + 1.2 * IN, yT - 2 * IN), at(u, wOut + 1.2 * IN, yT), at(u, wOut, yT)]
        importMesh(b, 'net-roller-tie', 'steel-dark', outward(grid([ringT(-uT), ringT(uT)], {closed: true, capStart: true, capEnd: true})), {smooth: 20})
        b.allowOverlap('net-roller-tie', 'net-roller-cheek-*', 'welded between them'); b.touches('net-roller-tie', 'net-roller-cheek-a', 'welded'); b.touches('net-roller-tie', 'net-roller-cheek-b', 'welded')
        b.allowOverlap('net-roller-spindle', 'net-roller', 'through the roller'); b.touches('net-roller-spindle', 'net-roller', 'clear in the roller\'s bore')
        b.allowOverlap('net-roller-spindle', 'net-roller-cheek-*', 'through the cheeks'); b.allowOverlap('net-roller', 'net-roller-cheek-*', 'boxes only'); b.touches('net-roller', 'net-roller-cheek-*', '2 mm clear')
        b.allowOverlap('net-roller-cheek-*', 'sole', 'bolted on the sole'); b.contact('net-roller-cheek-a', 'sole'); b.contact('net-roller-cheek-b', 'sole')
        for (const o of ['hull', 'hull-bottom', 'coaming-*', 'deck', 'keel*', 'ribs-*', 'clamp', 'sole-bearers']) b.allowOverlap('net-roller*', o, 'boxes only')
        b.allowOverlap('net-roller*', 'sole', 'boxes only'); b.allowOverlap('net-roller*', 'net-roller*', 'boxes only')
        for (const n of ['net-roller', 'net-roller-spindle', 'net-roller-tie', 'net-roller-cheek-a', 'net-roller-cheek-b']) for (const o of ['hull', 'coaming-fore-stbd', 'deck', ...(lod < 2 ? ['ribs-stbd', 'clamp'] : [])]) b.touches(n, o, 'clear')
        for (const n of ['net-roller', 'net-roller-spindle', 'net-roller-tie']) b.touches(n, 'sole', 'clear of the sole')
        b.touches('net-roller-cheek-a', 'sole', 'on the sole'); b.touches('net-roller-cheek-b', 'sole', 'on the sole')
    }

    // ---- the belaying pin (B): an iron socket on the port side deck at 3.3 ft, a wooden pin in it
    if (lod < 2) { // LOD 2: the 2 in pin and socket are under a pixel at 84 m (72 mm): left out
        const z = zm(3.3), x = innerHB(z, sheerY(z) - 0.01) - 2.2 * IN, y0 = deckTop(z, x) + 1 * MM
        importMesh(b, 'belaying-socket', 'steel-dark', revolve([[0, y0], [1.1 * IN, y0], [1.1 * IN, y0 + 1.5 * IN], [0.55 * IN, y0 + 1.5 * IN], [0.55 * IN, y0 + 0.5 * IN], [0, y0 + 0.5 * IN]], [12, 8, 6][lod], {axis: 'y', center: [x, 0, z]}), {smooth: 40})
        importMesh(b, 'belaying-pin', 'wood-raw', revolve([[0, y0 + 0.5 * IN], [0.5 * IN, y0 + 0.5 * IN], [0.5 * IN, y0 + 3 * IN], [0.75 * IN, y0 + 3.6 * IN], [0.7 * IN, y0 + 6 * IN], [0, y0 + 6.3 * IN]], [12, 8, 6][lod], {axis: 'y', center: [x, 0, z]}), {smooth: 40})
        b.allowOverlap('belaying-socket', 'deck', 'on the side deck'); b.touches('belaying-socket', 'deck', 'on the deck'); b.allowOverlap('belaying-pin', 'belaying-socket', 'in its socket'); b.touches('belaying-pin', 'belaying-socket', 'on the socket\'s floor')
        for (const n of ['belaying-socket', 'belaying-pin']) { b.allowOverlap(n, 'hull', 'boxes only'); b.allowOverlap(n, 'coaming-*', 'boxes only'); b.allowOverlap(n, 'sole', 'boxes only'); b.allowOverlap(n, 'keel*', 'boxes only'); b.allowOverlap(n, 'hull-bottom', 'boxes only'); b.allowOverlap(n, 'stem', 'boxes only') }
        b.allowOverlap('belaying-pin', 'deck', 'boxes only')
    }
    // ---- the exhausts: twin wet exhausts through the transom (sheet 3), Ø 3 in, 4 in out, 0.9 ft over the WL (chosen)
    {   const zt = rowsM[0].at(-1)[2]
        const ex = new Mesh(); for (const sd of [-1, 1]) ex.append(revolve([[0, zt], [1.5 * IN, zt], [1.5 * IN, zt - 4 * IN], [1.2 * IN, zt - 4 * IN], [1.2 * IN, zt - 1 * IN], [0, zt - 1 * IN]], [12, 8, 6][lod], {axis: 'z', center: [sd * 1.0 * FT, 0.9 * FT, 0]}))
        importMesh(b, 'exhausts', 'steel-dark', ex, {smooth: 40})
        b.allowOverlap('exhausts', 'transom', 'through the transom'); b.touches('exhausts', 'transom', 'their flanges on the transom\'s face'); b.allowOverlap('exhausts', 'hull', 'boxes only'); b.allowOverlap('exhausts', 'deck', 'boxes only'); b.allowOverlap('exhausts', 'coaming-*', 'boxes only'); b.allowOverlap('exhausts', 'hull-bottom', 'boxes only'); b.allowOverlap('exhausts', 'sole', 'boxes only')
    }
    // ---- strakes on the outside: the lifting strake (E: from 1.44 ft, 0.74 ft over the WL, to 18.7 ft, 0.40 under it)
    // and the rub rail aft (F: 19.8 ft to the transom, 0.16 ft over the WL), both from sheet 1's profile
    if (lod < 2) { // LOD 2: the 1 in strakes are a third of a pixel at 84 m (their paints stay on the planking)
        const E = pchip([1.44, 8.24, 14.24, 18.74], [0.74, 0.0, -0.30, -0.40].map(v => v * FT))
        const zsE = []; for (let zf = 1.6; zf <= 18.7; zf += [0.5, 1.0, 2.0][lod]) zsE.push(zf)
        const crossF = (() => { for (let zf = 1.6; zf < 18.7; zf += 0.01) if (E(zf) < BOOT) return zf; return 18.7 })()
        const pieces = [['lifting-strake', 'paint-white', zsE.filter(z => z <= crossF).concat([crossF])], ['lifting-strake-low', 'paint-red', [crossF, ...zsE.filter(z => z > crossF)]]]
        // each strip is made 6 mm into the planking, then the hull's outer volume is taken out of it: its inner face is
        // the planking's own surface (the same triangles), so it lies on the hull exactly
        importMesh(b, '__outer', null, outerSolid(rowsM))
        const onSkin = n => b.run({op: 'boolean', object: n, with: '__outer', operation: 'DIFFERENCE', cutters: 'keep'})
        for (const [n, slot, zz] of pieces) { const m = new Mesh(); for (const sd of [1, -1]) m.append(skinStrip(rowsM, zz.map(zm), z => E(zMid - z / FT), 2.5 * IN, 1.0 * IN + 6 * MM, -6 * MM, sd, lod < 2)); importMesh(b, n, slot, m, {smooth: 40}); onSkin(n) }
        b.allowOverlap('lifting-strake', 'lifting-strake-low', 'one strake: the boot line'); b.touches('lifting-strake', 'lifting-strake-low', 'one strake')
        const zsF = []; for (let zf = 19.84; zf <= L.zT - 0.02; zf += [0.5, 1.5, 3.7][lod]) zsF.push(zf); zsF.push(L.zT - 0.02)
        const rr = new Mesh(); for (const sd of [1, -1]) rr.append(skinStrip(rowsM, zsF.map(zm), () => 0.12 * FT + BOOT, 1.5 * IN, 0.9 * IN + 6 * MM, -6 * MM, sd, lod < 2))
        importMesh(b, 'rub-rail', 'paint-white', rr, {smooth: 40}); onSkin('rub-rail')
        b.run({op: 'delete', object: '__outer'})
        for (const n of ['lifting-strake', 'lifting-strake-low', 'rub-rail']) { b.allowOverlap(n, 'hull*', 'fastened on the planking'); b.touches(n, 'hull', 'on the planking'); b.touches(n, 'hull-bottom', 'on the planking'); for (const o of ['deck', 'sole', 'keel*', 'coaming-*', 'fish-locker', 'cabin', 'stem', 'transom', 'exhausts', 'net-roller*']) b.allowOverlap(n, o, 'boxes only') }
        b.touches('rub-rail', 'transom', 'clear of the transom')
    }

    // ======== under the counter (sheet 2's profile, measured at its scale): propeller, shaft, cage, shoe, rudder ========
    const Y = y => ym(y) // feet above the baseline -> metres over the WL
    {   // the shaft: from the deadwood's after face (22.53 ft) to the hub, horizontal at 0.90 ft (the hub's centre, sheet 2)
        const yS = Y(0.90), zH = zm(24.50), RS = 0.625 * IN
        importMesh(b, 'shaft', 'steel-dark', revolve([[0, zm(zDW)], [RS, zm(zDW)], [RS, zH + 2.5 * IN], [0, zH + 2.5 * IN]], [12, 8, 6][lod], {axis: 'z', center: [0, yS, 0]}), {smooth: 40})
        b.allowOverlap('shaft', 'keel', 'out of the stern tube'); b.touches('shaft', 'keel', 'at the deadwood\'s face')
        // the propeller: three blades, Ø 1.43 ft, pitch = diameter (chosen), on a hub; cast in one (blades unioned)
        const R = 1.43 / 2 * FT, rh = 2.2 * IN, nr = [6, 4, 2][lod]
        const hub = revolve([[0, zH + 2.5 * IN], [rh * 0.8, zH + 2.5 * IN], [rh, zH + 1.5 * IN], [rh, zH - 2.0 * IN], [rh * 0.6, zH - 3.5 * IN], [0, zH - 4.2 * IN]], [16, 10, 6][lod], {axis: 'z', center: [0, yS, 0]})
        importMesh(b, 'propeller', 'brass', hub, {smooth: 40})
        const blades = []
        for (let k = 0; k < 3; k++) {
            const th0 = 2 * Math.PI * k / 3, rings = []
            for (let i = 0; i <= nr; i++) {
                const r = rh * 0.7 + (R - rh * 0.7) * i / nr, f = (r - rh * 0.7) / (R - rh * 0.7)
                const c = 0.45 * R * Math.sqrt(Math.max(0.04, 1 - f * f)) * (1 + 0.3 * f), tt = (0.35 * IN) * (1 - 0.7 * f) + 1 * MM
                const phi = Math.atan2(1.43 * FT, 2 * Math.PI * r) // the pitch angle at r (pitch = diameter)
                const sec = [[-c / 2, -tt / 2], [c / 2, -tt / 2], [c / 2, tt / 2], [-c / 2, tt / 2]].map(([u, v]) => {
                    // u along the chord (tangential + axial by the pitch angle), v across; then turned to the blade's angle
                    const tang = u * Math.cos(phi) - v * Math.sin(phi), ax = u * Math.sin(phi) + v * Math.cos(phi)
                    const a = th0 + tang / r
                    return [r * Math.cos(a), yS + r * Math.sin(a), zH + ax]
                })
                rings.push(sec)
            }
            const n = `__blade${k}`; importMesh(b, n, null, outward(grid(rings, {closed: true, capStart: true, capEnd: true}))); blades.push(n)
        }
        b.run({op: 'boolean', object: 'propeller', with: blades, operation: 'UNION'})
        b.allowOverlap('propeller', 'shaft', 'keyed on the shaft\'s end'); b.touches('propeller', 'shaft', 'the hub on the shaft')
        // the cage: the post (24.86-25.01 ft) from the hull's bottom to the shoe, a bottom bar from the deadwood's foot, and
        // side bars from the deadwood's after face, bowed out round the propeller's disc (Ø 3/4 in rods, chosen)
        const yHullAt = z => colRab[Math.max(0, colZ.findIndex(v => v <= z))] // the rabbet (the hull's bottom on the centreline)
        const zP = zm(24.93), yPb = Y(-0.02), RB = 0.375 * IN
        importMesh(b, 'prop-cage-post', 'steel-dark', boxMesh([-0.75 * IN, yPb, zP - 0.9 * IN], [0.75 * IN, yHullAt(zP) - 0.5 * MM, zP + 0.9 * IN]))
        const bars = new Mesh(), bs = [6, 3, 0][lod]
        const zF = zm(zDW), bottomF = Y(kbot(zDW))
        for (let i = 0; i < bs; i++) for (const sd of [-1, 1]) {
            const yb = Y(1.40) - (Y(1.40) - Y(0.45)) * i / Math.max(1, bs - 1)
            // out from the deadwood's face to 0.85 ft (clear of the 0.715 ft blades), straight past the propeller, in to the post
            const out = 0.85 * FT, zAftProp = zm(24.72), ctrl = [[zF, 0.10 * FT], [zF + (zAftProp - zF) * 0.25, out * 0.85], [zF + (zAftProp - zF) * 0.45, out], [zAftProp, out], [zP + 1.2 * IN, 0.35 * FT], [zP, 0.75 * IN]]
            const path = ctrl.map(([z, x]) => [sd * x, yb, z])
            bars.append(tube(path, RB, [6, 4, 3][lod]))
        }
        bars.append(tube([[0, bottomF + RB, zF - 1 * MM], [0, (bottomF + yPb) / 2, (zF + zP) / 2], [0, yPb + RB, zP + 0.0]], RB * 1.4, [6, 4, 3][lod]))
        importMesh(b, 'prop-cage', 'steel-dark', bars, {smooth: 40})
        for (const n of ['propeller', 'prop-cage', 'prop-cage-post', 'shoe', 'shaft']) for (const o of ['hull-bottom', 'keel-aft', 'ribs-*', 'clamp', 'sole', 'sole-bearers', 'hull', 'transom', 'deck', 'coaming-*', 'rub-rail', 'exhausts']) b.allowOverlap(n, o, 'boxes only')
        b.touches('propeller', 'hull-bottom', 'clear of the counter'); b.touches('propeller', 'keel-aft', 'clear of the keel')
        b.allowOverlap('prop-cage', 'prop-cage-post', 'welded to the post'); b.allowOverlap('prop-cage', 'keel', 'bolted to the deadwood'); b.touches('prop-cage', 'propeller', 'the bars clear the blades')
        b.allowOverlap('prop-cage', 'propeller', 'boxes only'); b.allowOverlap('prop-cage', 'shaft', 'boxes only'); b.touches('prop-cage', 'shaft', 'clear'); b.allowOverlap('prop-cage*', 'hull-bottom', 'boxes only'); b.allowOverlap('prop-cage*', 'keel-aft', 'boxes only')
        b.touches('prop-cage-post', 'keel-aft', 'bolted under the keel'); b.allowOverlap('prop-cage-post', 'keel-aft', 'under the keel'); b.allowOverlap('prop-cage-post', 'propeller', 'boxes only'); b.touches('prop-cage-post', 'propeller', 'clear')
        // the shoe: a flat iron bar from the post's foot aft under the rudder (sheet 2: to 25.85 ft, dropping 0.11 ft)
        importMesh(b, 'shoe', 'steel-dark', prism([[zP - 0.9 * IN, yPb], [zm(25.85), Y(-0.13)], [zm(25.85), Y(-0.13) + 0.75 * IN], [zP - 0.9 * IN, yPb + 0.75 * IN]], [-1.0 * IN, 0, 0], [0, 0, 1], [0, 1, 0], [2.0 * IN, 0, 0]))
        b.touches('shoe', 'prop-cage-post', 'forged on the post\'s foot'); b.allowOverlap('shoe', 'prop-cage*', 'boxes only')
        // the rudder: a D-shaped plate 1 1/4 in thick (sheet 2: leading edge at 25.42 ft from 0.12 to 1.63 ft, its after edge
        // round to 27.0 ft), its stock up through the keel and the sole to a tiller over the after deck; it turns ±35°
        const zR = zm(25.42), RTH = 1.25 * IN, angle = (b.params.rudder ?? 0) * Math.PI / 180
        const outline = [[zR, Y(1.63)], [zm(27.0), Y(1.60)]]
        for (let i = 1; i <= 8; i++) { const a = -Math.PI / 2 * i / 8; outline.push([zR + (zm(27.0) - zR) * Math.cos(a), Y(0.12) + (Y(1.60) - Y(0.12)) * (1 + Math.sin(a))]) }
        outline.push([zR, Y(0.12)])
        const rud = prism(outline, [-RTH / 2, 0, 0], [0, 0, 1], [0, 1, 0], [RTH, 0, 0])
        const yTop = 2.15 * FT // the stock's head over the after deck (sheet 1: the post at 24.6 ft, 0.5 ft over the sheer)
        const stock = revolve([[0, Y(1.40)], [0.75 * IN, Y(1.40)], [0.75 * IN, yTop], [0, yTop]], [12, 8, 6][lod], {axis: 'y', center: [0, 0, zR + 0.75 * IN]})
        const tiller = revolve([[0, zR + 0.75 * IN], [0.6 * IN, zR + 0.75 * IN], [0.6 * IN, zR + 1.2 * FT], [0.8 * IN, zR + 1.3 * FT], [0, zR + 1.35 * FT]], [10, 6, 4][lod], {axis: 'z', center: [0, yTop - 1.0 * IN, 0]})
        const turn = m => { const c = Math.cos(angle), sn = Math.sin(angle), z0 = zR + 0.75 * IN; m.V = m.V.map(([x, y, z]) => [x * c + (z - z0) * sn, y, -x * sn + (z - z0) * c + z0]); return m }
        importMesh(b, 'rudder', 'paint-red', turn(rud), {smooth: 20}); importMesh(b, 'rudder-stock', 'steel-dark', turn(stock), {smooth: 40}); importMesh(b, 'tiller', 'wood-raw', turn(tiller), {smooth: 40})
        b.moves('rudder', [0, 0, zR + 0.75 * IN], 'y', [-35, 35].map(a => a - (b.params.rudder ?? 0)))
        b.attach('rudder-stock', 'rudder'); b.attach('tiller', 'rudder')
        b.allowOverlap('rudder-stock', 'rudder', 'the blade on its stock'); b.touches('rudder-stock', 'rudder', 'on the blade\'s leading edge')
        b.allowOverlap('tiller', 'rudder-stock', 'through a mortise in the stock\'s head')
        // the stock's way up through the keel and the sole: holes 3 mm clear of it as it turns
        const hole = n => { importMesh(b, n, null, revolve([[0, -3], [0.75 * IN / Math.cos(Math.PI / [12, 8, 6][lod]) + 3 * MM, -3], [0.75 * IN / Math.cos(Math.PI / [12, 8, 6][lod]) + 3 * MM, 3], [0, 3]], 16, {axis: 'y', center: [0, 0, zR + 0.75 * IN]})); return n }
        b.cut('keel-aft', [hole('__sth1')]); b.cut('sole', [hole('__sth2')])
        for (const n of ['rudder', 'rudder-stock', 'tiller']) for (const o of ['keel-aft', 'sole', 'hull', 'hull-bottom', 'transom', 'deck', 'coaming-*', 'shoe', 'prop-cage*', 'propeller', 'exhausts', 'rub-rail', 'keel', 'shaft', 'pilothouse', 'cabin']) b.allowOverlap(n, o, 'boxes only (the motion check clears the rudder)')
        b.allowOverlap('rudder', 'tiller', 'boxes only')
    }
    // ======== inside, LOD 0: oak ribs 1 1/2 x 1 1/2 on 10 in centres and the sheer clamp 1 1/4 x 3 (sheet 3) ========
    if (lod === 0) {
        const innerSub = port.inner
        const ribs = [new Mesh(), new Mesh()]
        for (let zf = 2.0; zf < L.zTf - 0.2; zf += 10 / 12) {
            const z = zm(zf)
            // each rib stops under the clamp
            const sec = sectionAt(innerSub, z); let top = sec.findIndex(p => p[1] > sheerY(z) - DECK_T - 3 * IN - 0.5 * IN); if (top < 0) top = sec.length - 1
            ribs[0].append(ribAt(innerSub, z, Math.max(2, top - 1), 1.5 * IN, 1.5 * IN, 1.5 * MM, 1, 3)); ribs[1].append(ribAt(innerSub, z, Math.max(2, top - 1), 1.5 * IN, 1.5 * IN, 1.5 * MM, -1, 3))
        }
        importMesh(b, 'ribs-port', 'wood-raw', ribs[0], {smooth: 30}); importMesh(b, 'ribs-stbd', 'wood-raw', ribs[1], {smooth: 30})
        // the clamp: a band 3 in deep under the deck (its top the deck slab's own underside), cut to the inside of the
        // planking and less a skin taken in by 1 1/4 in: a rim round the inside, both sides, from 2 ft to the transom
        const czs = colZ.filter(z => z <= zm(2.0))
        importMesh(b, 'clamp', 'wood-raw', slab(czs, (z, x) => deckTop(z, x) - DECK_T, 3 * IN), {smooth: 30})
        const inC = port.inner.map((r, i) => r.map((p, k) => { const a = port.inner[Math.max(0, i - 1)][k], c = port.inner[Math.min(port.inner.length - 1, i + 1)][k], tx = c[0] - a[0], ty = c[1] - a[1], l = Math.hypot(tx, ty) || 1, d = 1.25 * IN; return [Math.max(0.005, p[0] - ty / l * d), p[1] + tx / l * d, p[2]] }))
        inC.at(-1).forEach(p => { p[1] += 0.3 }) // its top raised clear over the deck, so nothing but the rim is left
        importMesh(b, '__inner2', null, innerSolid(port.inner)); importMesh(b, '__innerC', null, innerSolid(inC))
        b.run({op: 'boolean', object: 'clamp', with: '__inner2', operation: 'INTERSECT'}); b.run({op: 'boolean', object: 'clamp', with: '__innerC', operation: 'DIFFERENCE'})
        b.touches('deck', 'clamp', 'the deck laid on the clamp'); b.allowOverlap('deck', 'clamp', 'on it')
        for (const n of ['ribs-port', 'ribs-stbd', 'clamp']) for (const o of ['hull', 'hull-bottom', 'keel', 'keel-aft', 'stem', 'deck', 'sole', 'transom', 'coaming-*', 'fish-locker', 'cabin', 'pilothouse', 'windows', 'net-roller*', 'belaying*', 'exhausts', 'lifting-strake*', 'rub-rail', 'rudder*', 'tiller', 'shaft', 'ribs-*', 'clamp', 'sole-bearers']) b.allowOverlap(n, o, 'boxes only (inside the planking, 1.5 mm clear of it)')
        b.touches('clamp', 'hull', 'on the planking\'s inside'); b.touches('clamp', 'ribs-port', 'the ribs end under it'); b.touches('clamp', 'ribs-stbd', 'the ribs end under it')
        for (const n of ['ribs-port', 'ribs-stbd']) { b.touches(n, 'hull', 'on the planking\'s inside'); b.touches(n, 'hull-bottom', 'on the planking\'s inside'); b.touches(n, 'deck', 'under the deck'); b.touches(n, 'sole', 'the sole on the ribs') }
    }

    // ---- variant `net`: a heap of gillnet on the forward cockpit's sole (chosen: no drum is on the 2010 drawings)
    if (b.params.net) {
        const c = [0.0, SOLE_Y, zm(6.6)], rx = 1.1 * FT, rz = 1.9 * FT, h = 0.75 * FT, nu = [24, 12, 8][lod], nv = [8, 5, 3][lod]
        const rings = []
        for (let j = 0; j <= nv; j++) { const v = j / nv * Math.PI / 2, ring = []
            for (let i = 0; i < nu; i++) { const u = 2 * Math.PI * i / nu, wob = 1 + 0.10 * Math.sin(3 * u + 1.3) * Math.sin(2 * v + 0.4) + 0.06 * Math.sin(5 * u)
                ring.push([c[0] + rx * Math.cos(v) * Math.cos(u) * wob, c[1] + h * Math.sin(v) * (0.85 + 0.15 * Math.cos(2 * u)), c[2] + rz * Math.cos(v) * Math.sin(u) * wob]) }
            rings.push(ring) }
        const top = rings.at(-1); rings[rings.length - 1] = top.map(() => [c[0], c[1] + h, c[2]]) // the crown closes to a point
        const m = new Mesh(); const id = rings.map((r, j) => j === rings.length - 1 ? [m.v(r[0])] : r.map(p => m.v(p)))
        for (let j = 0; j + 1 < id.length; j++) for (let i = 0; i < nu; i++) { const A = id[j], B = id[j + 1]; const f = [A[i], A[(i + 1) % nu], B[(i + 1) % B.length], B[i % B.length]].filter((v, k, arr) => arr.indexOf(v) === k); m.f(...f) }
        m.f(...[...id[0]].reverse())
        importMesh(b, 'net', 'rope', outward(m), {smooth: 60})
        b.contact('net', 'sole'); b.touches('net', 'sole', 'heaped on the sole'); b.allowOverlap('net', 'sole', 'on it')
        for (const o of ['hull', 'hull-bottom', 'keel', 'deck', 'coaming-*', 'ribs-*', 'clamp', 'sole-bearers', 'fish-locker', 'net-roller*', 'lifting-strake*', 'belaying*']) b.allowOverlap('net', o, 'boxes only')
        b.touches('net', 'fish-locker', 'clear of the locker'); b.touches('net', 'hull-bottom', 'clear'); b.touches('net', 'hull', 'clear')
    }
    // ---- checks: the offsets (every table entry: a probe through the hull, its extent is the offset)
    const tol = [4 * MM, 0.000863 * 28, 0.000863 * 84][lod] // HAER ±4 mm; LOD 1, 2: a pixel at their switch distances
    const probes = [], meta = []
    t0.z.forEach((z, s) => {
        const t = t0
        if (s === t.z.length - 1) return // the transom: its own part
        for (const [w, hbs] of t.waterlines) { const hb = hbs[s]; if (hb === null || w >= t.sheer[s].y) continue
            const n = `__pw${s}-${probes.length}`; probes.push(...probe(n, ym(w) > BOOT ? 'hull' : 'hull-bottom', 'x', [ym(w), zm(z)], 0.001, (hb + 1) * FT)); meta.push({kind: 'WL', s, at: w, want: hb * FT, axis: 0, end: 'max'}) }
        for (const [bx, hs] of t.buttocks) { const h = hs[s]; if (h === null || Array.isArray(h) || bx <= t.rabbet[s].x) continue
            const n = `__pb${s}-${probes.length}`; probes.push(...probe(n, ym(h) > BOOT + 0.01 ? 'hull' : ym(h) < BOOT - 0.01 ? 'hull-bottom' : 'hull', 'y', [bx * FT, zm(z)], ym(h) - 0.5, ym(h) + 0.3)); meta.push({kind: 'B', s, at: bx, want: ym(h), axis: 1, end: 'min'}) }
        { const n = `__ps${s}`; probes.push(...probe(n, 'hull', 'y', [t.sheer[s].x * FT - 2 * MM, zm(z)], ym(t.sheer[s].y) - 0.3, ym(t.sheer[s].y) + 0.3)); meta.push({kind: 'sheer ht', s, want: ym(t.sheer[s].y), axis: 1, end: 'max'}) }
        { const n = `__ph${s}`; probes.push(...probe(n, 'hull', 'x', [ym(t.sheer[s].y) - 2 * MM, zm(z)], 0.001, (t.sheer[s].x + 1) * FT)); meta.push({kind: 'sheer hb', s, want: t.sheer[s].x * FT, axis: 0, end: 'max', slope: true}) }
    })
    b.verify(`offsets: ${meta.length} table entries, probed through the planking (±${(tol / MM).toFixed(1)} mm)`, probes, r => {
        const out = [], bad = []
        meta.forEach((m, k) => {
            const d = r[4 * k + 2]?.data?.[0]
            const got = d ? (m.end === 'max' ? d.max[m.axis] : d.min[m.axis]) : NaN
            // the sheer's half-breadth is read 2 mm under the sheer: the planking's top edge slopes, allow its run there
            const err = Math.abs(got - m.want) - (m.slope ? 2 * MM : 0)
            if (!(err <= tol)) bad.push(`${m.kind} st${m.s + 1}${m.at !== undefined ? ` @${m.at.toFixed(3)} ft` : ''}: ${(got * 1000).toFixed(1)} vs ${(m.want * 1000).toFixed(1)}`)
            out.push(err)
        })
        return {got: `worst ${(Math.max(...out) / MM).toFixed(2)} mm${bad.length ? '; ' + bad.slice(0, 4).join('; ') : ''}`, want: `<= ${(tol / MM).toFixed(1)} mm`, ok: bad.length === 0}
    })
    // fairness: the waterlines' half-breadths along the length (on the loft), curvature sign changes in the middle body
    if (lod === 0) {
        // on a fine loft of the same columns (160 girth points, 8 a span), so the reading is the surface's, not the mesh's
        const F = loft(0, true), wls = [1.75, 2.75, 3.75], bad = []
        for (const w of wls) {
            const ts = [], vs = []
            for (let k = 0; k < F.rows[0].length; k++) { for (let i = 0; i + 1 < F.N; i++) { const a = F.rows[i][k], c = F.rows[i + 1][k]; if ((a[1] - w) * (c[1] - w) <= 0 && a[1] !== c[1]) { ts.push(a[2]); vs.push(a[0] + (c[0] - a[0]) * (w - a[1]) / (c[1] - a[1])); break } } }
            const n = inflections(ts, vs, ...L.t.middle); if (n) bad.push(`WL ${w}: ${n} at ${inflections.last.map(r => `${r[0].toFixed(1)}-${r[1].toFixed(1)} ft (${(r[2] * FT / MM).toFixed(1)} mm)`).join(', ')}`)
        }
        b.verify(`fairness: waterlines 1-9, 2-9, 3-9 without inflections in the middle body (the flat of the keel, ${L.t.middle.map(v => v.toFixed(2)).join(' to ')} ft; on a fine loft; reversals over 1/16 in)`, [], () => ({got: bad.length ? bad.join(', ') : '0', want: '0', ok: !bad.length}))
        b.verify('faired points (each within 3 mm of the table)', [], () => ({got: L.changes.length ? L.changes.map(c => `${c.row} st${c.s + 1} ${((c.to - c.from) * FT / MM).toFixed(1)} mm`).join('; ') : 'none', want: 'listed, each <= 3 mm', ok: L.changes.every(c => Math.abs(c.to - c.from) * FT <= 3 * MM + 1e-9)}))
    }
    // the waterline and the displacement
    const outer = outerSolid(rowsM)
    const wp = waterplane(rowsM, 0)
    b.verify(`waterline beam: the painted WL's row, 2 x 3-9-5+ = 2.321 m ±${(tol / MM).toFixed(1)} mm`, [], () => ({got: `${wp.B.toFixed(4)} m (L_WL ${wp.L.toFixed(3)} m)`, want: '2.3210', ok: Math.abs(wp.B - 2 * fi('3-9-5+') * FT) <= tol}))
    const vJS = volumeBelow(outer)
    b.verify('displacement: the kernel (outer skin solid below the WL) = JS within 0.5%', [importCmd('__disp', outer),
        {op: 'primitive', type: 'cube', name: '__below', width: 10, height: 3, depth: 14, position: [0, -1.5, 0]},
        {op: 'boolean', object: '__disp', with: '__below', operation: 'INTERSECT'},
        {op: 'measure', mode: 'topology', object: '__disp'}, {op: 'delete', object: '__disp'}], r => {
        const v = r[3].data[0].volume
        return {got: `kernel ${v.toFixed(4)} m³, JS ${vJS.toFixed(4)} m³ (the planking's outside, the keel aside)`, want: 'within 0.5%', ok: Math.abs(v / vJS - 1) <= 0.005}
    })
    void boxMesh; void add; void sub; void mul; void revolve; void tube; void sectionAt; void atHeight; void skinStrip; void ribAt; void innerSolid
    b.budget([35000, 14000, 5000][lod])
    return b
}

/** a closed lathe (a loop profile [r, u]) placed by `place([u, r, angle])` */
function latheLoop(prof, n, place) {
    const m = new Mesh(), id = prof.map(([r, u]) => Array.from({length: n}, (_, k) => m.v(place([u, r, 2 * Math.PI * k / n]))))
    for (let i = 0; i < id.length; i++) { const A = id[i], B = id[(i + 1) % id.length]; for (let k = 0; k < n; k++) m.f(A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]) }
    return outward(m)
}
