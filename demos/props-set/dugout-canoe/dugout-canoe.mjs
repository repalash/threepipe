/**
 * dugout-canoe: a Northwest Coast dugout canoe, 15'7" (boats-set.spec.md 1.5).
 *
 * Truth: HAER (LoC wa0865), Salish Canoe, The Center for Wooden Boats: sheet 1 "Lines" and its table of offsets
 * (hull-kit/offsets.mjs SALISH; the ends' profiles digitised from the same sheet) and the data pages: 15'-7 1/16" long,
 * beam 2'-9 5/8"; "carved from a single cedar log that was later covered with canvas"; "seventeen steam bent cedar ribs
 * were added using clinch nails"; "thwart risers and thwarts amidships were screwed".
 *
 * Built as it is: the log's shell (25 mm, chosen) with the painted canvas (2 mm, the table's outside) over it, the centre
 * line of the log along the bottom and up both ends, the gunwale rail standing proud on the shell's rim (its own rows in
 * the table), 17 ribs inside, two thwarts on their risers. Variant `paddles`: two paddles lying across the thwarts.
 * Frame: metres, y up, bow +z, port +x; y = 0 the waterline solved for 60 kg of canoe and two of 80 kg in fresh water
 * (chosen); z = 0 the middle of the shell's length.
 */
import {MM, IN} from '../lib.mjs'
import {FT, fi, halfShell, ribAt, sectionAt, atHeight, innerSolid, pchip} from '../hull-kit/hull-kit.mjs'
import {haerHull} from '../hull-kit/haer.mjs'
import {Mesh, grid, outward, prism, revolve, importMesh, boxMesh} from '../hull-kit/mesh.mjs'
import {SALISH as S} from '../hull-kit/offsets.mjs'

export const meta = {id: 'dugout-canoe', label: 'Dugout canoe (Northwest Coast, 15 ft 7 in)', ground: false, originPart: 'hull', colors: {'wood-raw': '#b98f62'},
    variants: {paddles: {params: {paddles: true}}}}

const CANVAS = 2 * MM, WALL = 23 * MM // the canvas; the log's wall under it (25 mm in all, chosen)

export function table() {
    const z = S.stations.map(fi)
    return {
        z, rabbet: z.map((_, s) => ({x: fi(S.rabbetHB[s]), y: fi(S.rabbet[s])})),
        buttocks: Object.entries(S.buttocks).map(([b, hs]) => [fi(b), hs.map(fi)]), waterlines: Object.entries(S.waterlines).map(([w, hb]) => [fi(w), hb.map(fi)]),
        sheer: z.map((_, s) => ({x: fi(S.sheerHB[s]), y: fi(S.sheer[s])})),
        gunwale: z.map((_, s) => ({top: fi(S.gunwaleTop[s]), bot: fi(S.gunwaleBottom[s]), hb: fi(S.gunwaleHB[s]), hbBot: fi(S.gunwaleBottomHB[s])})),
    }
}

export function build(b) {
    const lod = b.lod, t0 = table()
    // the ends: the sheer beyond the end stations is the profile's top less the gunwale's height there
    const g1 = t0.gunwale[0].top - t0.sheer[0].y, gN = t0.gunwale.at(-1).top - t0.sheer.at(-1).y
    const o = {
        bow: {rabbet: S.bowBottom.filter(([z]) => z < t0.z[0] + 0.3), sheer: S.bowTop.filter(([z]) => z < t0.z[0]).map(([z, y]) => [z, y - g1]).concat([[t0.z[0], t0.sheer[0].y]]), zHead: 0.06},
        stern: {rabbet: S.sternBottom.filter(([z]) => z > t0.z.at(-1) - 0.3), sheer: [[t0.z.at(-1), t0.sheer.at(-1).y], ...S.sternTop.filter(([z]) => z > t0.z.at(-1)).map(([z, y]) => [z, y - gN])], zHead: 15.45},
        counts: [18, 9, 5], per: [2, 1, 1], nEnd: [6, 3, 1], plank: CANVAS, slot: 'tar', railPart: 'gunwale', // buttock 5 at stations 4-7 crosses the gunwale rail
        load: 0.220, loadNote: '60 kg of canoe and two of 80 kg in fresh water (chosen)', lodDist: [14.4, 43.2], fairWLs: [0.0, -0.25],
    }
    const ctx = haerHull(b, t0, o)
    const {zm, ym, colZ, colX, colRab, port, shellRows} = ctx
    // ---- the log's wall inside the canvas (the canvas's inner skin is its outside: the same points)
    // (the wall runs where the canoe is wider than 0.25 ft at the sheer; the ends beyond are the log's solid ends)
    const kw = colZ.map((_, k) => k).filter(k => shellRows.at(-1)[k][0] > 0.25 * FT), k0 = kw[0], k1 = kw.at(-1)
    const wood = [1, -1].map(sd => halfShell(port.inner.map(r => r.slice(k0, k1 + 1).map(p => [...p])), WALL, null, sd))
    importMesh(b, 'hull-wood', 'wood-raw', new Mesh().append(wood[0].mesh).append(wood[1].mesh), {smooth: 50})
    b.allowOverlap('hull-wood', 'hull', 'the canvas laid over the log'); b.touches('hull-wood', 'hull', 'the canvas on the wood')
    // the solid ends: the canvas's inside from each tip to the wall's end
    // (a half-solid each side: from the canvas's inner skin to the centre line's side, x = the rabbet's half-breadth)
    const endHalf = (ka, kb, sd) => outward(grid(colZ.slice(ka, kb + 1).map((z, j) => { const k = ka + j, ring = port.inner.map(r => r[k]), xe = colX[k]
        return [...ring, [xe, ring.at(-1)[1], z], [xe, ring[0][1], z]].map(([x, y, zz]) => [sd * x, y, zz]) }), {closed: true, capStart: true, capEnd: true}))
    for (const [n, ka, kb] of [['end-bow', 0, k0], ['end-stern', k1, colZ.length - 1]]) {
        importMesh(b, n, 'wood-raw', new Mesh().append(endHalf(ka, kb, 1)).append(endHalf(ka, kb, -1)), {smooth: 40})
        b.allowOverlap(n, 'hull', 'inside the canvas'); b.touches(n, 'hull', 'the canvas over it'); b.allowOverlap(n, 'hull-wood', 'the wall\'s end on it'); b.touches(n, 'hull-wood', 'the wall\'s end face on it')
    }
    // ---- the log's centre line: along the bottom between the two sides and up both ends, to over the wall's edge
    // (its top over the wall's edge by 1 in, and under the rim; through the ends to their tops)
    const rimY = k => Math.min(shellRows.at(-1)[k][1], port.inner.at(-1)[k][1]) - 1 * MM
    const top = colZ.map((_, k) => Math.min(rimY(k), (k >= k0 && k <= k1 ? wood[0].edgeTop[k - k0] : ctx.colTop[k]) + 1 * IN))
    const keel = outward(grid(colZ.map((z, k) => { const hw = colX[k], bot = colRab[k] - 0.5 * MM; return [[hw, bot, z], [hw, top[k], z], [-hw, top[k], z], [-hw, bot, z]] }), {closed: true, capStart: true, capEnd: true}))
    importMesh(b, 'keel', 'wood-raw', keel, {smooth: 20})
    for (const h of ['hull', 'hull-wood', 'end-bow', 'end-stern']) { b.allowOverlap(h, 'keel', 'one log: its sides meet the centre line'); b.touches(h, 'keel', 'on the centre line\'s sides') }
    // ---- the gunwale: a rail on the rim of the wall, its outer edge overhanging (the table's gunwale rows: top, bottom,
    // their half-breadths), from end to end
    const zsF = t0.z, G = t0.gunwale
    const f = key => pchip(zsF, G.map(g => g[key])), fs = pchip(zsF, t0.sheer.map(s => s.y)), fsx = pchip(zsF, t0.sheer.map(s => s.x))
    const gTop = f('top'), gBot = f('bot'), gHB = f('hb'), gHBb = f('hbBot')
    const wallIn = port.inner.map(r => r.map(p => [...p])); wood[0].inner.forEach((r, i) => r.forEach((p, k) => { wallIn[i][k0 + k] = p })) // the wall's inner skin (the canvas's at the solid ends)
    const railRing = (z, side) => {
        const zf = ctx.zMid - z / FT, zc = Math.max(zsF[0], Math.min(zsF.at(-1), zf))
        const so = sectionAt(shellRows, z).at(-1), si = sectionAt(wallIn, z).at(-1), sc = sectionAt(port.inner, z).at(-1), xe = sectionAt(shellRows, z)[0][0]
        const xo = so[0], xi = si[0], yo = Math.max(so[1], sc[1], si[1]) + 1 * MM // the rim: the canvas's top to the wall's (on its highest point)
        const dTop = (gTop(zc) - fs(zc)) * FT, dBot = Math.max(0, (gBot(zc) - fs(zc)) * FT), dOut = (gHB(zc) - fsx(zc)) * FT, dOutB = (gHBb(zc) - fsx(zc)) * FT
        return [[xi, yo], [xo, yo], [xo + dOutB, yo + dBot], [xo + dOut, yo + dTop], [xi - 0.4 * IN, yo + dTop]].map(([x, y]) => [side * Math.max(x, xe + 0.5 * MM), y, z]) // never inside the centre line's side
    }
    // the rail from 0.25 ft abaft the bow's end to 0.20 ft short of the stern's (where the rim narrows to the stems' heads),
    // through every table station and, at LOD 0 and 1, every column between
    const zBowR = zm(0.25), zSternR = zm(15.25), inner = lod < 2 ? colZ.filter(z => z < zBowR - 0.01 && z > zSternR + 0.01) : []
    const railZs = [...new Set([zBowR, ...inner, ...zsF.map(zm), zSternR])].sort((a, c) => c - a)
    const rail = new Mesh(); for (const sd of [1, -1]) rail.append(outward(grid(railZs.map(z => railRing(z, sd)), {closed: true, capStart: true, capEnd: true})))
    importMesh(b, 'gunwale', 'wood-raw', rail, {smooth: 40})
    for (const h of ['hull', 'hull-wood', 'end-bow', 'end-stern']) { b.allowOverlap('gunwale', h, 'nailed on the rim'); b.touches('gunwale', h, 'its foot on the rim') }
    b.allowOverlap('gunwale', 'keel', 'at the ends\' heads'); b.touches('gunwale', 'keel', 'clear of the centre line')
    // ---- ribs: 17, steamed cedar 1 1/2 x 3/4 in (chosen), every 0.62 ft through the middle 10 ft (chosen spread)
    if (lod < 2) {
        const ribs = [new Mesh(), new Mesh()], n = 17, za = 2.7, zb = 12.6
        for (let i = 0; i < n; i++) { const z = zm(za + (zb - za) * i / (n - 1))
            // each rib from over the centre line's top to under the rail
            const kk = nearK(colZ, z), i0 = Math.max(1, wallIn.findIndex(r => r[kk][1] > top[kk] + 3 * MM))
            for (const [j, sd] of [[0, 1], [1, -1]]) ribs[j].append(ribAt(wallIn.slice(i0), z, wallIn.length - 2 - i0, 1.5 * IN, 0.75 * IN, [2, 7][lod] * MM, sd, lod === 0 ? 2 : 1)) }
        importMesh(b, 'ribs-port', 'wood-raw', ribs[0], {smooth: 30}); importMesh(b, 'ribs-stbd', 'wood-raw', ribs[1], {smooth: 30})
        b.allowOverlap('ribs-port', 'ribs-stbd', 'boxes only')
        for (const r of ['ribs-port', 'ribs-stbd']) { b.allowOverlap(r, 'hull-wood', 'boxes only: bent to the wall, 1.5 mm off it (clench nailed)'); b.touches(r, 'hull-wood', 'inside the wall'); for (const q of ['hull', 'keel', 'gunwale']) b.allowOverlap(r, q, 'boxes only'); b.touches(r, 'keel', 'clear of the centre line'); b.touches(r, 'gunwale', 'under the rail') }
    }
    // ---- thwart risers (along the wall's inside, 0.25 ft under the rim) and two thwarts on them (chosen at 5.5, 9.5 ft)
    const thwZ = [5.5, 9.5], riserY = z => shellRows.at(-1)[nearK(colZ, zm(z))][1] - 0.30 * FT
    const innerAt = (z, y) => { const p = atHeight(sectionAt(wallIn, z), y); return p ? p.x : 0 }
    {   const za = zm(4.2), zb = zm(10.8), ry = (riserY(5.5) + riserY(9.5)) / 2
        const zz = [za, ...colZ.filter(z => z < za && z > zb).filter((_, i) => lod < 2 || i % 2 === 1), zb]
        const ris = new Mesh()
        for (const sd of [1, -1]) ris.append(outward(grid(zz.map(z => { const x0 = innerAt(z, ry), x1 = innerAt(z, ry - 1.5 * IN), g = ([2, 7, 2][lod] * MM + 0.75 * IN + 1.5 * MM) / 0.65; /* over the ribs (measured across, on the flared side) */ return [[sd * (x1 - g), ry - 1.5 * IN, z], [sd * (x0 - g), ry, z], [sd * (x0 - g - 0.75 * IN), ry, z], [sd * (x1 - g - 0.75 * IN), ry - 1.5 * IN, z]] }), {closed: true, capStart: true, capEnd: true})))
        importMesh(b, 'thwart-risers', 'wood-raw', ris, {smooth: 30})
        b.allowOverlap('thwart-risers', 'hull-wood', 'screwed through the ribs to the wall'); b.touches('thwart-risers', 'hull-wood', 'clear of the wall'); for (const q of ['hull', 'keel', 'gunwale', 'ribs-*']) b.allowOverlap('thwart-risers', q, 'boxes only')
        b.touches('thwart-risers', 'ribs-port', 'over the ribs'); b.touches('thwart-risers', 'ribs-stbd', 'over the ribs')
        for (const [i, zf] of thwZ.entries()) {
            const z = zm(zf), w = 2.5 * IN, xr = Math.min(innerAt(z - w / 2, ry), innerAt(z + w / 2, ry)) - 1.5 * MM - 0.75 * IN * 0.0 - 2 * MM
            importMesh(b, `thwart-${i + 1}`, 'wood-raw', boxMesh([-xr, ry, z - w / 2], [xr, ry + 0.75 * IN, z + w / 2]))
            b.allowOverlap(`thwart-${i + 1}`, 'thwart-risers', 'on the risers'); b.touches(`thwart-${i + 1}`, 'thwart-risers', 'on the risers')
            for (const q of ['hull', 'hull-wood', 'keel', 'gunwale', 'ribs-*']) b.allowOverlap(`thwart-${i + 1}`, q, 'boxes only'); b.touches(`thwart-${i + 1}`, 'hull-wood', 'clear of the wall')
        }
        // ---- the paddles (variant): two, lying fore and aft on the thwarts (a 5 ft paddle: blade 22 x 6 in, chosen)
        if (b.params.paddles) {
            const pm = new Mesh(), yP = ry + 0.75 * IN + 0.6 * IN
            for (const sd of [1, -1]) {
                // a 5 ft paddle (chosen): its grip forward at 5.0 ft, the shaft over both thwarts, the blade aft to 10.0 ft
                const x = sd * 0.35 * FT, zG = zm(5.0), zB0 = zm(9.2), zB1 = zm(10.0), bw = 3 * IN
                pm.append(revolve([[0, zB0 - 0.04], [0.6 * IN, zB0 - 0.04], [0.6 * IN, zG], [0, zG]], [10, 6, 4][lod], {axis: 'z', center: [x, yP, 0]}))
                pm.append(outward(grid((lod < 2 ? [zB0, (zB0 + zB1) / 2, zB1] : [zB0, zB1]).map((zz, i, arr) => { const w = arr.length === 3 ? [0.8 * IN, bw, bw * 0.7][i] : [bw * 0.6, bw * 0.8][i]; return [[x - w, yP - 0.25 * IN, zz], [x + w, yP - 0.25 * IN, zz], [x + w, yP + 0.25 * IN, zz], [x - w, yP + 0.25 * IN, zz]] }), {closed: true, capStart: true, capEnd: true})))
            }
            importMesh(b, 'paddles', 'wood-raw', pm, {smooth: 40})
            b.allowOverlap('paddles', 'thwart-*', 'lying on the thwarts'); b.touches('paddles', 'thwart-1', 'on it'); b.touches('paddles', 'thwart-2', 'on it')
            for (const q of ['hull', 'hull-wood', 'keel', 'gunwale', 'ribs-*', 'thwart-risers']) b.allowOverlap('paddles', q, 'boxes only'); b.touches('paddles', 'ribs-port', 'clear'); b.touches('paddles', 'keel', 'clear')
        }
    }
    void innerSolid; void prism
    b.budget([12000, 5000, 1500][lod])
    return b
}
const nearK = (colZ, z) => { let best = 0; colZ.forEach((v, k) => { if (Math.abs(v - z) < Math.abs(colZ[best] - z)) best = k }); return best }
