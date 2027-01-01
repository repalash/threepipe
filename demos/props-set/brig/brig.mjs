/**
 * brig: a collier brig of 170½ tons (boats-set.spec.md 1.1).
 *
 * Truth: Steel, The Shipwright's Vade-Mecum (1805), "Bodies of a brig collier of 170½ tons" (hull-kit/offsets.mjs BRIG,
 * spec appendix A.1) and its table of dimensions and scantlings; the masts and spars by Steel's rules (1797), the rig
 * by his Art of Rigging (1806); spec 1.1 lists each value and which are chosen.
 *
 * Frame: metres, y up, bow +z, port +x; y = 0 the load waterline (9'6½" over the rabbet of the keel, even keel); z = 0
 * the middle of the hull's length, stem to taffrail.
 */
import {MM, IN} from '../lib.mjs'
import {FT, steel, pchip, sectionAt, atHeight, skinStrip, innerSolid, outerSolid} from '../hull-kit/hull-kit.mjs'
import {steelTimbers, steelHull} from '../hull-kit/steel.mjs'
import {Mesh, grid, outward, importMesh, boxMesh, prism, add, sub, mul, norm, cross, dot} from '../hull-kit/mesh.mjs'
import {spar, sparR, lathe, rope, sail, camberOf, rakeMesh, rakeX, lerp, frame} from '../hull-kit/rig.mjs'
import {slabMesh} from '../hull-kit/fitout.mjs'
import {BRIG} from '../hull-kit/offsets.mjs'
import * as windlassMod from '../windlass/windlass.mjs'

export const meta = {id: 'brig', label: 'Brig (collier, 170 tons, 1805)', ground: false, originPart: 'hull', colors: {'wood-raw': '#8a7356', 'fabric-b': '#e2d6bb'},
    variants: {copper: {params: {copper: true}}}, poses: [{label: 'sails furled', params: {sails: 'furled'}}]}

const F = ft => ft * FT
const LBP = steel(BRIG.lbp), DWL = steel('9-6½'), PLANK = 2.5 * IN
const keelHW = z => 0.396 + (0.5 - 0.396) * Math.sin(Math.PI * Math.max(0, Math.min(1, (z - 4) / (LBP - 8)))) ** 0.5 // sided 1-0 amidships, 0-9½ at the ends
// the stem (chosen: the sheer draught is a plate not read): the fore perpendicular on its fore side at the wing transom's
// height (14 ft); its rabbet (the after face, 11 in moulded) a quarter ellipse from the keel 7 ft abaft the perpendicular
// up to 14 ft, then raking forward 2 ft to the head (20-1 over the rabbet of the keel)
const SM = 11 / 12, ZF = 7.0, YW = 14.0, HEAD = steel('20-1'), HEAD_RAKE = 2.0
const rabbetY = z => z >= ZF ? 0 : z >= SM ? YW * (1 - Math.sqrt(Math.max(0, 1 - (1 - (z - SM) / (ZF - SM)) ** 2))) : YW + (HEAD - YW) * Math.min(1, (SM - z) / HEAD_RAKE) ** (2 / 3)
const rabbetZ = y => y <= YW ? SM + (ZF - SM) * (1 - Math.sqrt(Math.max(0, 1 - (1 - y / YW) ** 2))) : SM - HEAD_RAKE * Math.min(1, (y - YW) / (HEAD - YW)) ** 1.5
const STEM_RAIL = 18.9 // the rail at the stem (chosen: the sheer's rise carried on)
// the counter: Steel's extreme length (83-0, the taffrail to the stem's head) less the length between perpendiculars and
// the head's rake forward of the perpendicular: the taffrail's overhang abaft the after perpendicular (derived)
const OVER = steel('83-0') - LBP - HEAD_RAKE
// the square tuck at the after perpendicular: the post's side up to the wing transom (14 ft, chosen), the wing
// transom's underside out to its end (8.3 ft half-breadth, chosen), the quarters up to the rail
const WT_HB = 8.3
const STERN = {z: LBP, over: OVER, pts: [[0.396, 0, 'rabbet'], [0.396, YW, 'fin'], [4.0, YW + 0.02], [WT_HB, YW + 0.1, 'lo'], [8.25, 15.7, 'up'], [8.0, 19.1, 'tt'], [7.9, 19.9, 'sheer']]}
const KEEL_D = steel('0-11½'), FALSE_KEEL = 3 / 12, POST_M = 1.0 // the keel's depth and the false keel (Steel); the post moulded (chosen)

export function opts() {
    return {
        lbp: LBP, dwl: DWL, plank: PLANK, keelBelow: F(KEEL_D + FALSE_KEEL), diagonals: BRIG.diagonals.map(d => ({mid: steel(d.mid), end: d.base ? [steel(d.base), 0] : [steel(BRIG.halfBreadth), steel(d.side)]})),
        counts: [[2, 12, 3, 6, 2], [1, 7, 2, 3, 1], [1, 4, 1, 2, 1]], per: [3, 2, 1], nEnd: [6, 4, 2],
        stemFace: rabbetZ(STEM_RAIL), stemRail: STEM_RAIL, stemHW: () => 0.405, rabbetY, keelHW, stern: STERN, railOver: 0.78,
        slot: 'tar', lodDist: [148, 445], cb: [0.45, 0.75], fairWLs: [4, 8, 11],
    }
}

// ---- Steel's masts and spars (1797 rules; spec 1.1): length, diameter (m); mastheads 6 in a yard of the mast (head 8/15
// of it); the topmasts' heads 4 in a yard (chosen, the same 8/15)
const SP = {
    main: {z: 0.6 * LBP, rake: 3, L: 16.637, D: 0.462, mh: 2.773, top: [3.327, 2.496], tm: {L: 9.982, D: 0.246}, tg: {L: 4.991, D: 0.139}},
    fore: {z: LBP / 7, rake: 1, L: 14.788, D: 0.416, mh: 2.465, top: [2.958, 2.218], tm: {L: 8.873, D: 0.246}, tg: {L: 4.437, D: 0.123}},
}
const YARDS = {fore: [{n: 'yard-fore', L: 12.940, D: 0.252}, {n: 'yard-fore-topsail', L: 9.243, D: 0.160}, {n: 'yard-fore-topgallant', L: 5.546, D: 0.092}],
    main: [{n: 'yard-crossjack', L: 9.243, D: 0.160}, {n: 'yard-main-topsail', L: 10.563, D: 0.183}, {n: 'yard-main-topgallant', L: 6.338, D: 0.106}]}
const BOWSPRIT = {L: 9.982, D: 0.462, steeve: 30}, JIBBOOM = {L: 7.130, D: 0.173}, BOOM = {L: 10.563, D: 0.160}, GAFF = {L: 6.602, D: 0.160}
const ROPE = {shroud: 0.040, stay: 0.061, tmStay: 0.045, tgStay: 0.030, tmShroud: 0.030, tgShroud: 0.020, backstay: 0.030, futtock: 0.030, bobstay: 0.045, bsShroud: 0.040, ratline: 0.008}
const DEADEYE = 0.203

export function build(b) {
    const lod = b.lod, o = opts(), P = b.params
    const timbers = steelTimbers(BRIG, {lbp: LBP, keelHW, rabbetY, railOver: o.railOver})
    const ctx = steelHull(b, timbers, {...o, ...(P.copper ? {bottomSlot: 'copper', boot: 0} : {})})
    const {zm, ym, L} = ctx
    const zf = z => ctx.zMid - z / FT // model z -> feet from the fore perpendicular
    // the JS bounds of every part, so the pairs whose boxes meet can be listed and checked (a real intersection each)
    const BB = new Map(), meshOf = new Map()
    const put = (name, slot, m, smooth = 40) => { importMesh(b, name, slot, m, {smooth}); const bb = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]
        for (const p of m.V) for (let i = 0; i < 3; i++) { bb[0][i] = Math.min(bb[0][i], p[i]); bb[1][i] = Math.max(bb[1][i], p[i]) }
        BB.set(name, bb); meshOf.set(name, m); return name }
    { const bb = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]; for (const r of ctx.outer) for (const p of r) for (let i = 0; i < 3; i++) { const v = i === 0 ? Math.abs(p[0]) : p[i]; bb[0][i] = Math.min(bb[0][i], i === 0 ? -v : v); bb[1][i] = Math.max(bb[1][i], v) }
      for (const h of ctx.hulls) BB.set(h, bb) }
    const intended = [] // pairs that overlap by design: [a, b]
    const rests = [] // [top, bottom, dir]: the top part rests on the bottom (a copy moved 0.5 mm along dir meets it)
    const restsOn = (a, c, dir = [0, -1, 0]) => rests.push([a, c, dir])
    const axes = new Map() // a spar's axis (its construction ends), for the length check
    const allow = (a, c, why) => { intended.push([a, c]); b.allowOverlap(a, c, why) }

    // ---- lines along the length (feet): a row's height at zf, the top-timber line, the rail, the cutting-down
    const rowY = (i, z) => { const r = L.rows[i]; let k = 0; while (k + 2 < r.length && r[k + 1][2] < z) k++; const a = r[k], c = r[k + 1]; return a[1] + (c[1] - a[1]) * Math.max(0, Math.min(1, (z - a[2]) / ((c[2] - a[2]) || 1e-9))) }
    const ttY = z => rowY(L.iTT, z), railY = z => rowY(L.N - 1, z), upY = z => rowY(L.iUp, z)
    const cdT = timbers.filter(t => t.cd !== null), cdLine = pchip(cdT.map(t => t.z), cdT.map(t => t.cd))
    const zBow = zm(o.stemFace), zAP = zm(LBP), zTaff = zm(LBP + OVER)

    let stemFore = null
    const foreFaceZ = y => { const f = stemFore; for (let i = 0; i + 1 < f.length; i++) if ((f[i][1] - y) * (f[i + 1][1] - y) <= 0) return f[i][0] + (f[i + 1][0] - f[i][0]) * (y - f[i][1]) / ((f[i + 1][1] - f[i][1]) || 1e-9); return f.at(-1)[0] }
    // ======== keel, false keel, stem, sternpost ========
    {   // the keel's sides at the planking's own edge (its rabbet) at each of the hull's columns, so the two meet along it
        const hullEdge = ctx.outer[0].map(p => [zf(p[2]), p[0] / FT]).filter(([z]) => z >= ZF - 0.5 && z <= LBP)
        const ks = [...hullEdge.map(([z]) => z), LBP + POST_M], kw = z => { const e = hullEdge.find(([q]) => Math.abs(q - z) < 1e-9); return e ? e[1] : keelHW(Math.min(z, LBP)) }
        const ring = (z, y0, y1) => { const w = F(kw(z)); return [[w, y0, zm(z)], [-w, y0, zm(z)], [-w, y1, zm(z)], [w, y1, zm(z)]] }
        put('keel', 'wood-raw', outward(grid(ks.map(z => ring(z, ym(-KEEL_D), ym(0))), {closed: true, capStart: true, capEnd: true})), 20)
        put('false-keel', 'wood-raw', outward(grid(ks.map(z => ring(z, ym(-KEEL_D - FALSE_KEEL), ym(-KEEL_D))), {closed: true, capStart: true, capEnd: true})), 20)
        b.contact('keel', 'false-keel'); b.touches('keel', 'false-keel', 'fastened under it'); allow('keel', 'false-keel', 'on it')
        for (const h of ctx.hulls) { allow(h, 'keel', 'the garboards in the rabbet'); b.touches(h, 'keel', 'the planks\' edges on its sides') }
        // the stem: its after face the rabbet, 11 in moulded forward of it (along the curve's normal), sided 10 in, from the
        // keel's scarf up to the head; its head cut to the bowsprit's bed (below)
        const n = [24, 12, 6][lod], st = []
        for (let i = 0; i <= n; i++) { const y = HEAD * i / n, z = rabbetZ(y), ya = Math.min(HEAD, y + 0.05), yb = Math.max(0, y - 0.05), tz = rabbetZ(ya) - rabbetZ(yb), ty = ya - yb, l = Math.hypot(tz, ty)
            const nz = -ty / l, ny = tz / l // the normal forward (toward -z in feet)
            st.push([[z, y], [z + nz * SM, y + ny * SM]]) }
        stemFore = st.map(([, c]) => c) // the fore face (feet): [z, y] up the stem
        const w = F(0.405), rings = st.map(([a, c]) => [[w, ym(a[1]), zm(a[0])], [w, ym(c[1]), zm(c[0])], [-w, ym(c[1]), zm(c[0])], [-w, ym(a[1]), zm(a[0])]])
        rings.unshift(rings[0].map(p => [p[0], ym(-KEEL_D), p[2]])) // its foot down the keel's fore end to the keel's underside
        put('stem', 'wood-raw', outward(grid(rings, {closed: true, capStart: true, capEnd: true})), 30)
        for (const h of ctx.hulls) { allow(h, 'stem', 'the hood ends in its rabbet'); b.touches(h, 'stem', 'the planks\' ends on its sides') }
        allow('stem', 'keel', 'scarfed onto the keel'); allow('stem', 'false-keel', 'boxes only'); b.touches('stem', 'false-keel', 'clear')
        // the sternpost: moulded 1 ft abaft the planking's end, sided as the keel's end, from the keel to the counter
        put('sternpost', 'wood-raw', boxMesh([-F(0.396), ym(0), zm(LBP + POST_M)], [F(0.396), ym(YW - 0.02), zm(LBP)]), 20)
        restsOn('sternpost', 'keel'); allow('sternpost', 'keel', 'tenoned into the keel'); b.touches('sternpost', 'keel', 'on the keel')
        for (const h of ctx.hulls) { allow(h, 'sternpost', 'the planks\' ends on its fore face'); b.touches(h, 'sternpost', 'on its fore face') }
    }

    let transomPending = false
    // ======== the transom (the counter's face): the inner skin's after end from the wing transom up, 0.4 ft thick ========
    {   const Kk = ctx.K, I = ctx.port.inner, ring = []
        for (let i = L.iFin; i < ctx.N; i++) ring.push([...I[i][Kk - 1]])
        const face = [...[...ring].reverse().map(p => [-p[0], p[1], p[2]]), ...ring]
        put('transom', 'wood-raw', outward(grid([face, face.map(p => [p[0], p[1], p[2] + 0.4 * FT])], {closed: true, capStart: true, capEnd: true})), 20)
        transomPending = true
        for (const h of ctx.hulls) { allow(h, 'transom', 'the quarters\' planking round its edge'); b.touches(h, 'transom', 'its edge on the planking\'s inside') }
        allow('transom', 'sternpost', 'the wing transom on the post\'s head'); b.touches('transom', 'sternpost', 'on its head')
    }

    // ======== the floors, keelson and deck ========
    importMesh(b, '__inner', null, innerSolid(ctx.port.inner))
    if (transomPending) b.run({op: 'boolean', object: 'transom', with: '__inner', operation: 'INTERSECT', cutters: 'keep'}) // fitted inside the planking
    const zsAll = []; { const z0 = zBow - 0.05, z1 = zTaff + 0.05, n = [60, 30, 12][lod]; for (let i = 0; i <= n; i++) zsAll.push(z0 + (z1 - z0) * i / n) } // (LOD 2: 2.2 m apart, the deck's sheer chord under a pixel at 445 m)
    const xs = lod < 2 ? [-4, -2, -1, 0, 1, 2, 4] : [-4, -1.5, 0, 1.5, 4]
    // floors (the floor timbers and the ceiling over them, as one fill) up to the cutting-down line
    const zsF = zsAll.filter(z => zf(z) >= timbers[0].z - 1 && zf(z) <= timbers.at(-1).z + 1)
    put('floors', 'wood-raw', slabMesh(zsF, xs, z => ym(cdLine(zf(z))), 3), 20)
    b.run({op: 'boolean', object: 'floors', with: '__inner', operation: 'INTERSECT', cutters: 'keep'})
    b.run({op: 'boolean', object: 'floors', with: 'stem', operation: 'DIFFERENCE', cutters: 'keep'}) // the floors end at the stem's apron
    for (const h of ctx.hulls) { allow('floors', h, 'on the frames inside the planking'); b.touches('floors', h, 'on the planking\'s inside') }
    // the keelson on the floors, 10 in sided (chosen), 1 ft deep, from forward of the foremast to abaft the mainmast
    const kz = zsF.map(zf).filter(z => z >= SP.fore.z - 6 && z <= SP.main.z + 8) // on the floors' own stations, so its underside is their top
    const KS = F(0.4)
    put('keelson', 'wood-raw', outward(grid(kz.map(z => [[KS, ym(cdLine(z)), zm(z)], [-KS, ym(cdLine(z)), zm(z)], [-KS, ym(cdLine(z) + 1), zm(z)], [KS, ym(cdLine(z) + 1), zm(z)]]), {closed: true, capStart: true, capEnd: true})), 20)
    restsOn('keelson', 'floors'); allow('keelson', 'floors', 'on the floors'); b.touches('keelson', 'floors', 'on them')
    // the deck: 4'4" under the top-timber line at the side (the hold's 10 ft depth over the floors, chosen), a 6 in round-up
    const DECK_DROP = 4.33, CAMBER = 0.5, DECK_T = 3 * IN
    const deckSide = z => ttY(z) - DECK_DROP
    const deckTop = (z, x) => ym(deckSide(zf(z))) + F(CAMBER) * (1 - (x / F(11.3)) ** 2)
    put('deck', 'wood-raw', slabMesh(zsAll, xs, deckTop, DECK_T), 30)
    b.run({op: 'boolean', object: 'deck', with: '__inner', operation: 'INTERSECT', cutters: 'keep'})
    for (const h of ctx.hulls) { allow('deck', h, 'laid on the beams inside the planking'); b.touches('deck', h, 'its edge on the planking\'s inside') }
    for (const q of ['stem', 'transom']) b.run({op: 'boolean', object: 'deck', with: q, operation: 'DIFFERENCE', cutters: 'keep'}) // its ends against the stem and the transom
    allow('deck', 'transom', 'boxes only'); b.touches('deck', 'transom', 'against it'); allow('deck', 'stem', 'boxes only'); b.touches('deck', 'stem', 'its end against the stem')

    // ======== masts ========
    const mastAt = {}, mseg = [16, 10, 8][lod]
    for (const side of ['fore', 'main']) {
        const S = SP[side], z = zm(S.z), yDeck = deckTop(z, 0), a = S.rake * Math.PI / 180, piv = [0, yDeck, z]
        // the step: a chock on the keelson, its top level 2 in over the keelson's highest point under the heel (chosen)
        const near = [...kz].sort((p, q) => Math.abs(p - S.z) - Math.abs(q - S.z)), foot = kz.filter(q => Math.abs(q - S.z) <= 2.5 || near.slice(0, 2).includes(q)), yHeel = ym(Math.max(...foot.map(q => cdLine(q) + 1))) + 2 * IN
        put(`${side}-step`, 'wood-raw', outward(grid(foot.map(q => [[KS, ym(cdLine(q) + 1), zm(q)], [-KS, ym(cdLine(q) + 1), zm(q)], [-KS, yHeel, zm(q)], [KS, yHeel, zm(q)]]), {closed: true, capStart: true, capEnd: true})), 20)
        restsOn(`${side}-step`, 'keelson'); allow(`${side}-step`, 'keelson', 'on it'); b.touches(`${side}-step`, 'keelson', 'on it')
        const yHounds = yHeel + S.L - S.mh, yTT = yHeel + S.L - S.mh * 8 / 15, yTop = yHeel + S.L, s = 0.75 * S.D // the masthead's square side (chosen: 3/4 of the diameter)
        const at = (yDeck - yHeel) / (yHounds - yHeel)
        const m = new Mesh().append(spar([0, yHeel, z], [0, yHounds, z], S.D, mseg, {at, ends: 0.75})).append(boxMesh([-s / 2, yHounds, z - s / 2], [s / 2, yTop, z + s / 2]))
        rakeMesh(m, piv, a)
        const dy = yHeel - Math.min(...m.V.map(p => p[1])); m.V.forEach(p => { p[1] += dy }) // the turned heel's lowest point on the keelson
        put(`${side}-mast`, 'wood-raw', m, 30)
        restsOn(`${side}-mast`, `${side}-step`); allow(`${side}-mast`, `${side}-step`, 'its heel in the step'); b.touches(`${side}-mast`, `${side}-step`, 'its heel on it')
        mastAt[side] = {S, z, yDeck, yHeel, yHounds, yTT, yTop, s, a, piv, dy, R: S.D / 2}
        axes.set(`${side}-mast`, [[0, yHeel, z], [0, yTop, z], side])
        // the partners: a hole in the deck 10 mm round the mast
        const cut = spar([0, yHeel, z], [0, yHounds, z], S.D + 0.02, mseg, {at, ends: 0.75}); rakeMesh(cut, piv, a); cut.V.forEach(p => { p[1] += dy })
        importMesh(b, `__partners-${side}`, null, cut); b.cut('deck', [`__partners-${side}`])
        b.touches(`${side}-mast`, 'deck', 'through the partners, 10 mm clear')
    }
    // the rig in each mast's upright frame (y up, its axis at z), turned by its rake about the partners
    const R = (side, m) => { const M = mastAt[side]; rakeMesh(m, M.piv, M.a); m.V.forEach(p => { p[1] += M.dy }); return m }
    const Rp = (side, p) => { const M = mastAt[side], q = rakeX(p, M.piv, M.a); return [q[0], q[1] + M.dy, q[2]] }
    const top = {}
    for (const side of ['fore', 'main']) {
        const M = mastAt[side], S = M.S, z = M.z, s = M.s, yTT = M.yTT, yTop = M.yTop
        const Rtm = S.tm.D / 2, zTm = z + s / 2 + Rtm + 0.02 // the topmast forward of the masthead, 20 mm clear
        const [TB, TF] = S.top
        // trestle trees (fore and aft, either side of the masthead) and crosstrees (athwart, on them)
        const th = 0.25, tw = 0.15, ct = 0.12, zF = zTm + Rtm + 0.16, zA = zF - TF, zTc = (zF + zA) / 2, tl = TF - 0.1 // under the top, within it
        const trees = new Mesh().append(boxMesh([s / 2, yTT - th, zTc - tl / 2], [s / 2 + tw, yTT, zTc + tl / 2])).append(boxMesh([-s / 2 - tw, yTT - th, zTc - tl / 2], [-s / 2, yTT, zTc + tl / 2]))
        put(`${side}-trestle-trees`, 'wood-raw', R(side, trees), 20)
        allow(`${side}-trestle-trees`, `${side}-mast`, 'bolted to the hounds'); b.touches(`${side}-trestle-trees`, `${side}-mast`, 'against the masthead')
        const zFwd = zTm + Rtm + 0.02, zAft = z - s / 2 - 0.06 - ct // forward of the topmast, abaft the masthead
        const cross_ = new Mesh().append(boxMesh([-0.45 * TB, yTT, zFwd], [0.45 * TB, yTT + ct, zFwd + ct])).append(boxMesh([-0.45 * TB, yTT, zAft], [0.45 * TB, yTT + ct, zAft + ct]))
        put(`${side}-crosstrees`, 'wood-raw', R(side, cross_), 20)
        const down = Rp(side, [0, -1, 0]).map((v, i) => v - Rp(side, [0, 0, 0])[i]) // down the raked mast
        restsOn(`${side}-crosstrees`, `${side}-trestle-trees`, down); allow(`${side}-crosstrees`, `${side}-trestle-trees`, 'let into them'); b.touches(`${side}-crosstrees`, `${side}-trestle-trees`, 'on them')
        // the top: a platform on the crosstrees, its fore edge just forward of the topmast (mostly abaft the mast), the
        // lubber's hole round the masthead and topmast (four boards round the hole)
        const yT0 = yTT + ct, T_T = 0.08, hx = 0.2 * TB, hz0 = z - s / 2 - 0.05, hz1 = zTm + Rtm + 0.04
        const plate = frame(0, (zF + zA) / 2, TB / 2, TF / 2, hx, (hz1 - hz0) / 2, yT0, yT0 + T_T)
        plate.V.forEach(p => { if (Math.abs(Math.abs(p[2] - (zF + zA) / 2) - (hz1 - hz0) / 2) < 1e-9) p[2] += (hz0 + hz1) / 2 - (zF + zA) / 2 }) // the hole round the mast, not the platform's middle
        put(`${side}-top`, 'wood-raw', R(side, plate), 20)
        restsOn(`${side}-top`, `${side}-crosstrees`, down); allow(`${side}-top`, `${side}-crosstrees`, 'on them'); b.touches(`${side}-top`, `${side}-crosstrees`, 'on them')
        // the cap on the masthead, the topmast through its forward hole
        put(`${side}-cap`, 'wood-raw', R(side, boxMesh([-s / 2 - 0.05, yTop, z - s / 2 - 0.05], [s / 2 + 0.05, yTop + 0.3, zTm + Rtm + 0.12])), 20)
        restsOn(`${side}-cap`, `${side}-mast`, down); allow(`${side}-cap`, `${side}-mast`, 'on the masthead'); b.touches(`${side}-cap`, `${side}-mast`, 'on its head')
        // the topmast: its heel at the trestle trees' underside (on the fid), up through the cap
        const yTmHeel = yTT - th, yTmTop = yTmHeel + S.tm.L, tmh = S.tm.L / 0.9144 * 4 * IN, yTmHounds = yTmTop - tmh, yTmTT = yTmTop - tmh * 8 / 15, sTm = 0.75 * S.tm.D
        const atTm = (yTop + 0.15 - yTmHeel) / (yTmHounds - yTmHeel)
        axes.set(`${side}-topmast`, [[0, yTmHeel, zTm], [0, yTmTop, zTm], side])
        put(`${side}-topmast`, 'wood-raw', R(side, new Mesh().append(spar([0, yTmHeel, zTm], [0, yTmHounds, zTm], S.tm.D, [12, 8, 6][lod], {at: atTm})).append(boxMesh([-sTm / 2, yTmHounds, zTm - sTm / 2], [sTm / 2, yTmTop, zTm + sTm / 2]))), 30)
        importMesh(b, `__cap-${side}`, null, R(side, spar([0, yTmHeel, zTm], [0, yTmHounds, zTm], S.tm.D + 0.02, [12, 8, 6][lod], {at: atTm}))); b.cut(`${side}-cap`, [`__cap-${side}`])
        for (const q of [`${side}-cap`, `${side}-top`, `${side}-crosstrees`, `${side}-trestle-trees`, `${side}-mast`]) { allow(`${side}-topmast`, q, 'boxes only (through the cap and the top)'); b.touches(`${side}-topmast`, q, 'clear') }
        // the topmast's trestle and crosstrees (spreading the topgallant shrouds) and its cap; the topgallant forward of its head
        const Rtg = S.tg.D / 2, zTg = zTm + sTm / 2 + Rtg + 0.015, tcw = 0.45 * TB
        // (one crosstree, abaft the head: the topgallant sail hangs before it; chosen)
        const tct = new Mesh().append(boxMesh([-tcw, yTmTT - 0.1, zTm - sTm / 2 - 0.1], [tcw, yTmTT, zTm - sTm / 2]))
            .append(boxMesh([sTm / 2, yTmTT - 0.22, zTm - sTm / 2 - 0.1], [sTm / 2 + 0.08, yTmTT - 0.1, zTg + Rtg + 0.14])).append(boxMesh([-sTm / 2 - 0.08, yTmTT - 0.22, zTm - sTm / 2 - 0.1], [-sTm / 2, yTmTT - 0.1, zTg + Rtg + 0.14]))
        put(`${side}-topmast-trees`, 'wood-raw', R(side, tct), 20)
        allow(`${side}-topmast-trees`, `${side}-topmast`, 'bolted to its hounds'); b.touches(`${side}-topmast-trees`, `${side}-topmast`, 'against its head')
        put(`${side}-topmast-cap`, 'wood-raw', R(side, boxMesh([-sTm / 2 - 0.04, yTmTop, zTm - sTm / 2 - 0.04], [sTm / 2 + 0.04, yTmTop + 0.18, zTg + Rtg + 0.08])), 20)
        restsOn(`${side}-topmast-cap`, `${side}-topmast`, down); allow(`${side}-topmast-cap`, `${side}-topmast`, 'on its head'); b.touches(`${side}-topmast-cap`, `${side}-topmast`, 'on its head')
        const yTgHeel = yTmTT - 0.22, yTgTop = yTgHeel + S.tg.L, atTg = (yTmTop + 0.09 - yTgHeel) / (yTgTop - yTgHeel)
        axes.set(`${side}-topgallant`, [[0, yTgHeel, zTg], [0, yTgTop, zTg], side])
        put(`${side}-topgallant`, 'wood-raw', R(side, spar([0, yTgHeel, zTg], [0, yTgTop, zTg], S.tg.D, [10, 8, 6][lod], {at: atTg, endsTop: 0.6})), 30)
        importMesh(b, `__tcap-${side}`, null, R(side, spar([0, yTgHeel, zTg], [0, yTgTop, zTg], S.tg.D + 0.02, [10, 8, 6][lod], {at: atTg, endsTop: 0.6}))); b.cut(`${side}-topmast-cap`, [`__tcap-${side}`])
        for (const q of [`${side}-topmast-cap`, `${side}-topmast-trees`, `${side}-topmast`]) { allow(`${side}-topgallant`, q, 'boxes only (through the cap)'); b.touches(`${side}-topgallant`, q, 'clear') }
        top[side] = {zTm, Rtm, sTm, yTmHeel, yTmHounds, yTmTT, yTmTop, zTg, Rtg, yTgTop, yTgHeel, TB, TF, zF, zA, yT0: yT0 + T_T, yTT, yTop, tcw, atTm, atTg}
    }

    // ======== yards, boom, gaff ========
    const ysg = [12, 8, 6][lod], yardAt = {}, furledPose = P.sails === 'furled'
    for (const side of ['fore', 'main']) {
        const M = mastAt[side], t = top[side], z = M.z
        // at the slings (set): the lower yard 2 m under the trestle trees, the topsail yard 0.5 m under the topmast's
        // hounds, the topgallant yard 0.9 m under its truck (chosen); each just forward of its mast
        // (furled: the topsail and topgallant yards lowered onto the caps below them, as they were to furl)
        const yy = [M.yTT - 2.0, furledPose ? t.yTop + 0.3 + 0.05 + YARDS[side][1].D / 2 : t.yTmHounds - 0.5, furledPose ? t.yTmTop + 0.18 + 0.05 + YARDS[side][2].D / 2 : t.yTgTop - 0.9]
        const rTm = sparR(SP[side].tm.D, {at: t.atTm}), rTg = sparR(SP[side].tg.D, {at: t.atTg, endsTop: 0.6}) // the topmast's and topgallant's radius at a height
        const zFront = [z + M.R * 0.92 + 0.002, t.zTm + rTm((yy[1] - t.yTmHeel) / (t.yTmHounds - t.yTmHeel)) + 0.002, t.zTg + rTg((yy[2] - t.yTgHeel) / (t.yTgTop - t.yTgHeel)) + 0.002]
        YARDS[side].forEach((y, i) => { const zc = zFront[i] + y.D / 2
            axes.set(y.n, [[-y.L / 2, yy[i], zc], [y.L / 2, yy[i], zc], side])
            put(y.n, 'wood-raw', R(side, spar([-y.L / 2, yy[i], zc], [y.L / 2, yy[i], zc], y.D, ysg, {at: 0.5, ends: 0.6})), 30); yardAt[y.n] = {y: yy[i], z: zc, L: y.L, D: y.D, side}
            const host = [`${side}-mast`, `${side}-topmast`, `${side}-topgallant`][i]
            allow(y.n, host, 'slung at the slings (its parrel round the mast)'); b.touches(y.n, host, 'against the mast') })
    }
    // the boom: its jaws on the mainmast's after side 1.8 m over the deck, rising 5° aft (chosen); the gaff's jaws 1.2 m
    // under the main trestle trees, peaked 40° (chosen)
    {   const M = mastAt.main, jb = Rp('main', [0, M.yDeck + 1.8, M.z - M.R - BOOM.D / 2 - 0.01]), jg = Rp('main', [0, M.yTT - 2.5, M.z - M.R - GAFF.D / 2 - 0.01])
        // (the jaws' points on the raked mast; the angles over the horizontal)
        const bEnd = add(jb, [0, BOOM.L * Math.sin(5 * Math.PI / 180), -BOOM.L * Math.cos(5 * Math.PI / 180)]), gEnd = add(jg, [0, GAFF.L * Math.sin(40 * Math.PI / 180), -GAFF.L * Math.cos(40 * Math.PI / 180)])
        put('boom', 'wood-raw', spar(jb, bEnd, BOOM.D, ysg, {at: 0.6, ends: 0.75}), 30); put('gaff', 'wood-raw', spar(jg, gEnd, GAFF.D, ysg, {at: 0.2, ends: 0.7}), 30)
        axes.set('boom', [jb, bEnd]); axes.set('gaff', [jg, gEnd])
        for (const n of ['boom', 'gaff']) { allow(n, 'main-mast', 'its jaws round the mast'); b.touches(n, 'main-mast', 'its jaws against the mast') }
        yardAt.boom = {a: jb, b: bEnd}; yardAt.gaff = {a: jg, b: gEnd}
    }
    // the bowsprit: its heel on a step 0.35 m forward of the foremast, steeved 30° (chosen), bedded on the stem's head;
    // the jib boom along its top from 0.55 of its length
    const bs = {}
    {   const M = mastAt.fore, zH = M.z + M.R + 0.35, yH = deckTop(zH, 0) + 0.25, a = BOWSPRIT.steeve * Math.PI / 180, d = [0, Math.sin(a), Math.cos(a)]
        const p0 = [0, yH + BOWSPRIT.D / 2 * Math.cos(a), zH], p1 = add(p0, mul(d, BOWSPRIT.L))
        put('bowsprit', 'wood-raw', spar(p0, p1, BOWSPRIT.D, mseg, {at: 0.35, ends: 0.8, endsTop: 0.6}), 30)
        put('bowsprit-step', 'wood-raw', boxMesh([-0.3, deckTop(zH, 0.3) - 0.08, zH - 0.35], [0.3, yH, zH + 0.45]), 20)
        b.run({op: 'boolean', object: 'bowsprit-step', with: 'deck', operation: 'DIFFERENCE', cutters: 'keep'}) // its underside fitted to the deck
        axes.set('bowsprit', [p0, p1])
        allow('bowsprit-step', 'deck', 'bolted on the deck'); b.touches('bowsprit-step', 'deck', 'on the deck'); allow('bowsprit', 'bowsprit-step', 'its heel in the step'); b.touches('bowsprit', 'bowsprit-step', 'on it')
        importMesh(b, '__bed', null, spar(add(p0, mul(d, -0.5)), add(p1, mul(d, 0.5)), BOWSPRIT.D + 0.004, mseg, {at: 0.35 + 0.5 / BOWSPRIT.L, ends: 0.8, endsTop: 0.6}))
        b.cut('stem', ['__bed']); allow('bowsprit', 'stem', 'bedded on the stem\'s head'); b.touches('bowsprit', 'stem', 'on its bed')
        const up = norm(cross(d, [1, 0, 0])), rJ = JIBBOOM.D / 2 // up from the bowsprit, square to it
        const j0 = add(add(p0, mul(d, 0.55 * BOWSPRIT.L)), mul(up, BOWSPRIT.D / 2 * 0.95 + rJ + 0.003)), j1 = add(j0, mul(d, JIBBOOM.L))
        put('jib-boom', 'wood-raw', spar(j0, j1, JIBBOOM.D, ysg, {at: 0.3, ends: 0.8, endsTop: 0.6}), 30); axes.set('jib-boom', [j0, j1])
        allow('jib-boom', 'bowsprit', 'lashed along its top'); b.touches('jib-boom', 'bowsprit', 'on its top')
        Object.assign(bs, {p0, p1, d, up, j0, j1})
    }

    // ======== the finish of the hull: rail, wales, the ochre strake, channels, chain plates, deadeyes ========
    const outerRows = ctx.outer, I = ctx.port.inner, K = ctx.K
    {   // the rail cap on the shell's rim, 2 in over it each side, 4 in deep (chosen)
        const rim = []; for (let k = 0; k < K; k++) rim.push([outerRows.at(-1)[k], I.at(-1)[k]])
        for (const sd of [1, -1]) { const rings = rim.map(([po, pi]) => [[po[0] + 2 * IN, po[1], po[2]], [Math.max(0.02, pi[0] - 2 * IN), po[1], pi[2]], [Math.max(0.02, pi[0] - 2 * IN), po[1] + 4 * IN, pi[2]], [po[0] + 2 * IN, po[1] + 4 * IN, po[2]]].map(p => [sd * p[0], p[1], p[2]]))
            put(`rail-${sd > 0 ? 'port' : 'stbd'}`, 'wood-raw', outward(grid(rings, {closed: true, capStart: true, capEnd: true})), 30) }
        const a = rim.at(-1)[1] // the taffrail across the transom's head
        put('taffrail', 'wood-raw', boxMesh([-a[0] + 2 * IN, a[1], a[2]], [a[0] - 2 * IN, a[1] + 4 * IN, a[2] + 0.4 * FT]), 20)
        for (const n of ['rail-port', 'rail-stbd']) { for (const h of ctx.hulls) { allow(n, h, 'on the rim of the planking'); b.touches(n, h, 'on the rim') } restsOn(n, 'hull') }
        allow('taffrail', 'transom', 'on its head'); b.touches('taffrail', 'transom', 'on its head'); allow('taffrail', 'rail-*', 'scarfed to the rails\' ends'); b.touches('taffrail', 'rail-port', 'at its end'); b.touches('taffrail', 'rail-stbd', 'at its end')
        allow('rail-port', 'rail-stbd', 'meeting at the stem'); allow('rail-*', 'stem', 'round the stem\'s head'); b.touches('rail-port', 'stem', 'clear'); b.touches('rail-stbd', 'stem', 'clear'); b.touches('rail-port', 'rail-stbd', 'their ends meet at the stem')
    }
    importMesh(b, '__outer', null, outerSolid(outerRows))
    // the bands run where the main wale's top and the channel wale's foot are 1 in apart or more (they close at the stem)
    const stripZs = ctx.colZ.filter(z => z <= zm(1.0) && z >= zAP + 0.05 && (ttY(zf(z)) - 1.67 - 0.33) - upY(zf(z)) >= 1 / 12).filter((_, i, a) => lod < 2 || i % 2 === 0 || i === a.length - 1) // LOD 2: every other column
    const band = (name, slot, yOf, w, h) => { const m = new Mesh(); for (const sd of [1, -1]) m.append(skinStrip(outerRows, stripZs, yOf, w, h + 10 * MM, -10 * MM, sd)); put(name, slot, m, 30)
        b.run({op: 'boolean', object: name, with: '__outer', operation: 'DIFFERENCE', cutters: 'keep'}); for (const hh of ctx.hulls) { allow(name, hh, 'made into the planking'); b.touches(name, hh, 'on the planking') } }
    // the main wale: two strakes, 1 ft 2 in deep, from the upper height of breadth down, 4 in proud; the channel wale 8 in
    // deep, 3 in proud, its middle 1'8" under the top-timber line; the ochre strake over it to 4 in under the rail, 1/4 in
    // proud (chosen: the scantlings' leaves were not read)
    const wMain = F(14 / 12), wCh = F(8 / 12), yChC = z => ym(ttY(zf(z)) - 1.67)
    band('wale-main', 'tar', z => ym(upY(zf(z))) - wMain / 2, wMain, 4 * IN)
    band('wale-channel', 'tar', yChC, wCh, 3 * IN)
    const yOch0 = z => yChC(z) + wCh / 2, yOch1 = z => ym(railY(zf(z)) - 0.33)
    band('topside-strake', 'paint-ochre', z => (yOch0(z) + yOch1(z)) / 2, F(1.67 - 0.33) - wCh / 2 - 0.01, 0.25 * IN)
    allow('wale-channel', 'topside-strake', 'edge to edge'); b.touches('wale-channel', 'topside-strake', 'edge to edge')
    // channels: boards on the channel wale's top abreast each mast, 1'6" out from the planking (chosen), the deadeyes on
    // their outer edge and the chain plates down over the wales
    const chan = {}
    for (const side of ['fore', 'main']) {
        const zs0 = SP[side].z - 1.0, zs1 = SP[side].z + 9.0, yB = z => yChC(z) + wCh / 2, CT = 0.1, CW = F(1.5)
        const xAt = z => atHeight(sectionAt(outerRows, z), yB(z)).x
        const nC = [6, 6, 3][lod], rings = []; for (let i = 0; i <= nC; i++) { const z = zm(zs0 + (zs1 - zs0) * i / nC); rings.push({z, x: xAt(z), y: yB(z)}) }
        for (const sd of [1, -1]) {
            const nm = `channel-${side}-${sd > 0 ? 'port' : 'stbd'}`
            put(nm, 'wood-raw', outward(grid(rings.map(({z, x, y}) => [[sd * (x - 0.05), y, z], [sd * (x + CW), y, z], [sd * (x + CW), y + CT, z], [sd * (x - 0.05), y + CT, z]]), {closed: true, capStart: true, capEnd: true})), 20)
            b.run({op: 'boolean', object: nm, with: '__outer', operation: 'DIFFERENCE', cutters: 'keep'}); b.run({op: 'boolean', object: nm, with: 'wale-channel', operation: 'DIFFERENCE', cutters: 'keep'})
            for (const hh of ctx.hulls) { allow(nm, hh, 'bolted through the side'); b.touches(nm, hh, 'its inner edge on the side') }
            allow(nm, 'wale-channel', 'on its top edge'); b.touches(nm, 'wale-channel', 'on it'); allow(nm, 'topside-strake', 'boxes only'); b.touches(nm, 'topside-strake', 'its edge on the strake')
        }
        chan[side] = {zs0, zs1, yB, CT, CW, xAt}
        // the backstay stool: a board 7 ft long on the channel wale 15 to 22 ft abaft the mast, as the channels
        const nS = [3, 3, 1][lod], rs = []; for (let i = 0; i <= nS; i++) { const z = zm(SP[side].z + 15.0 + 7.0 * i / nS); rs.push({z, x: xAt(z), y: yB(z)}) }
        for (const sd of [1, -1]) { const nm = `stool-${side}-${sd > 0 ? 'port' : 'stbd'}`
            put(nm, 'wood-raw', outward(grid(rs.map(({z, x, y}) => [[sd * (x - 0.05), y, z], [sd * (x + CW), y, z], [sd * (x + CW), y + CT, z], [sd * (x - 0.05), y + CT, z]]), {closed: true, capStart: true, capEnd: true})), 20)
            b.run({op: 'boolean', object: nm, with: '__outer', operation: 'DIFFERENCE', cutters: 'keep'}); b.run({op: 'boolean', object: nm, with: 'wale-channel', operation: 'DIFFERENCE', cutters: 'keep'})
            for (const hh of ctx.hulls) { allow(nm, hh, 'bolted through the side'); b.touches(nm, hh, 'its inner edge on the side') }
            allow(nm, 'wale-channel', 'on its top edge'); b.touches(nm, 'wale-channel', 'on it'); allow(nm, 'topside-strake', 'boxes only'); b.touches(nm, 'topside-strake', 'its edge on the strake') }
    }
    const deadeye = c => lathe(sub(c, [0.055, 0, 0]), add(c, [0.055, 0, 0]), lod < 2 ? [[0, DEADEYE / 2 * 0.85], [0.25, DEADEYE / 2], [0.75, DEADEYE / 2], [1, DEADEYE / 2 * 0.85]] : [[0, DEADEYE / 2], [1, DEADEYE / 2]], [12, 8, 5][lod]) // its faces athwartships (LOD 2: a plain disc)
    const rig = {}
    const ropeGroup = (name, slot, paths, d, sides) => { const m = new Mesh(); for (const p of paths) m.append(rope(p, d, sides)); return put(name, slot, m, 60) }
    const fan = [6, 4, 3][lod]
    for (const side of ['fore', 'main']) {
        const M = mastAt[side], t = top[side], C = chan[side]
        for (const sd of [1, -1]) {
            // the lower shrouds (4 a side), the topmast backstays (2) and the topgallant backstay (1), set up on the channel
            // the backstays on a stool (a short channel) 15 to 21 ft abaft the mast, so they lead abaft the top (chosen)
            const S = sd > 0 ? 'port' : 'stbd', dl = new Mesh(), de = new Mesh(), cp = new Mesh(), shrouds = [], back = [], nSh = 4, nBk = 3
            for (let k = 0; k < nSh + nBk; k++) {
                const zfk = k < nSh ? C.zs0 + 0.8 + (C.zs1 - C.zs0 - 1.6) * k / (nSh - 1) : SP[side].z + 15.8 + 2.2 * (k - nSh), z = zm(zfk), x = C.xAt(z) + C.CW - 0.13, yC = C.yB(z) + C.CT
                const lower = [sd * x, yC + DEADEYE / 2 + 0.005, z], upper = [sd * x, yC + DEADEYE / 2 + 0.005 + 0.42, z]
                de.append(deadeye(lower)).append(deadeye(upper))
                dl.append(rope([add(lower, [0, DEADEYE / 2, 0]), add(upper, [0, -DEADEYE / 2, 0])], 0.02, 4, 1e-3)) // the lanyard (one rope for its reeving)
                const yLow = ym(upY(zf(z))) - wMain - 0.05, pL = atHeight(sectionAt(outerRows, z), yLow)
                cp.append(prism([[-0.035, 0], [0.035, 0], [0.035, 0.018], [-0.035, 0.018]], [sd * x, yC - 0.001, z], [0, 0, 1], [sd, 0, 0], [sd * (pL.x + 0.02 - x), yLow - yC, 0]))
                const dR = k < nSh ? ROPE.shroud : ROPE.backstay, foot = add(upper, [0, DEADEYE / 2 + dR / 2 + 0.004, 0]) // each rope's end clear of what it is made fast to by its own radius
                if (k < nSh) shrouds.push([Rp(side, [sd * (M.s / 2 + dR / 2 + 0.004), M.yTT - 0.45 - 0.06 * k, M.z - 0.07 * (k - 1.5)]), foot]) // round the masthead, staggered
                else { const tk = k - nSh; back.push([tk < 2 ? Rp(side, [sd * (t.sTm / 2 + dR / 2 + 0.004), t.yTmTT - 0.80 - 0.07 * tk, t.zTm - 0.12]) : Rp(side, [sd * (t.Rtg + dR / 2 + 0.004), t.yTgTop - 0.85, t.zTg - 0.03]), foot]) }
            }
            // (the lanyards, 20 mm, drop at LOD 1 (0.13 px at 148 m); the chain plates, 70 mm, at LOD 2 (0.18 px at 445 m); spec section 4)
            put(`deadeyes-${side}-${S}`, 'wood-raw', de, 30); if (lod < 2) put(`chain-plates-${side}-${S}`, 'steel-dark', cp, 20); if (lod === 0) put(`lanyards-${side}-${S}`, 'rope-tarred', dl, 60)
            ropeGroup(`shrouds-${side}-${S}`, 'rope-tarred', shrouds, ROPE.shroud, fan)
            ropeGroup(`backstays-${side}-${S}`, 'rope-tarred', back, ROPE.backstay, fan)
            rig[`${side}-${S}`] = {shrouds}
            if (lod === 0) allow(`deadeyes-${side}-${S}`, `lanyards-${side}-${S}`, 'the lanyards rove through them')
            if (lod < 2) {
            for (const ch of [`channel-${side}-${S}`, `stool-${side}-${S}`]) { b.run({op: 'boolean', object: ch, with: `chain-plates-${side}-${S}`, operation: 'DIFFERENCE', cutters: 'keep'}); allow(`chain-plates-${side}-${S}`, ch, 'through its edge'); b.touches(`chain-plates-${side}-${S}`, ch, 'in its notches') } // the channels notched for them
            allow(`chain-plates-${side}-${S}`, `channel-${side}-${S}`, 'through its edge'); b.touches(`chain-plates-${side}-${S}`, `channel-${side}-${S}`, 'in the channel\'s notches')
            allow(`chain-plates-${side}-${S}`, `deadeyes-${side}-${S}`, 'strapped round the lower deadeye')
            for (const hh of ctx.hulls) { allow(`chain-plates-${side}-${S}`, hh, 'bolted to the side'); b.touches(`chain-plates-${side}-${S}`, hh, 'on the side') }
            allow(`chain-plates-${side}-${S}`, 'wale-*', 'over the wales'); allow(`chain-plates-${side}-${S}`, 'topside-strake', 'over the strake') }
            allow(`shrouds-${side}-${S}`, `${side}-trestle-trees`, 'over the trestle trees'); allow(`shrouds-${side}-${S}`, `${side}-mast`, 'their eyes round the masthead')
            b.touches(`deadeyes-${side}-${S}`, `channel-${side}-${S}`, 'the lower deadeyes over the channel\'s edge'); b.touches(`deadeyes-${side}-${S}`, `stool-${side}-${S}`, 'over the stool\'s edge')
            if (lod === 0) { // ratlines: every 15 in from 0.6 m over the upper deadeyes to 1 m under the eyes
                const lines = [], y0 = shrouds[0][1][1] + 0.6, y1 = shrouds[0][0][1] - 1.0
                for (let y = y0; y <= y1; y += 15 * IN) lines.push(shrouds.map(([h, f]) => add(lerp(f, h, (y - f[1]) / (h[1] - f[1])), [sd * (ROPE.shroud / 2 + ROPE.ratline / 2 - 0.004), 0, 0])))
                ropeGroup(`ratlines-${side}-${S}`, 'rope-tarred', lines, ROPE.ratline, 3)
                allow(`ratlines-${side}-${S}`, `shrouds-${side}-${S}`, 'seized to the shrouds (clove hitches)')
            }
        }
        // the topmast shrouds (3 a side) from the topmast's hounds to the top's rim; the futtock shrouds from the rim to the
        // lower mast under the top; the topgallant shrouds (2 a side) to the topmast crosstrees' ends
        const tms = [], fut = [], tgs = []
        for (const sd of [1, -1]) for (let k = 0; k < 3; k++) {
            tms.push([Rp(side, [sd * (t.sTm / 2 + ROPE.tmShroud / 2 + 0.004), t.yTmTT - 0.30 - 0.06 * k, t.zTm - 0.05 * k]), Rp(side, [sd * (t.TB / 2 - 0.06), t.yT0 + ROPE.tmShroud / 2 + 0.004, t.zF - 0.6 - 0.45 * k])])
            fut.push([Rp(side, [sd * (t.TB / 2 - 0.06), t.yT0 - 0.08 - ROPE.futtock / 2 - 0.004, t.zF - 0.6 - 0.45 * k]), Rp(side, [sd * (M.R + ROPE.futtock / 2 + 0.01), M.yTT - 1.6 - 0.06 * k, M.z - 0.06 * k])])
        }
        for (const sd of [1, -1]) for (let k = 0; k < 2; k++) tgs.push([Rp(side, [sd * (t.Rtg + ROPE.tgShroud / 2 + 0.004), t.yTgTop - 0.5 - 0.05 * k, t.zTg - 0.03 * k]), Rp(side, [sd * (t.tcw - 0.03), t.yTmTT + ROPE.tgShroud / 2 + 0.004, t.zTm - 0.06 * k])])
        ropeGroup(`topmast-shrouds-${side}`, 'rope-tarred', tms, ROPE.tmShroud, fan); ropeGroup(`futtocks-${side}`, 'rope-tarred', fut, ROPE.futtock, fan)
        ropeGroup(`topgallant-shrouds-${side}`, 'rope-tarred', tgs, ROPE.tgShroud, fan)
        allow(`topmast-shrouds-${side}`, `${side}-topmast-trees`, 'over the topmast\'s trestle trees'); allow(`topmast-shrouds-${side}`, `${side}-topmast`, 'their eyes round its head')
        allow(`futtocks-${side}`, `shrouds-${side}-port`, 'seized to the lower shrouds at the futtock stave'); allow(`futtocks-${side}`, `shrouds-${side}-stbd`, 'seized to the lower shrouds')
        allow(`topgallant-shrouds-${side}`, `${side}-topgallant`, 'their eyes round its head')
    }
    // ---- stays: fore (to the bowsprit's collar), fore topmast (the bowsprit's end), fore topgallant (the jib boom's end);
    // main (the foremast's foot), main topmast (the fore masthead), main topgallant (the fore topmast's head)
    {   const Mf = mastAt.fore, Mm = mastAt.main, tf = top.fore, tmn = top.main
        const bsR = sparR(BOWSPRIT.D, {at: 0.35, ends: 0.8, endsTop: 0.6}), jbR = sparR(JIBBOOM.D, {at: 0.3, ends: 0.8, endsTop: 0.6})
        // a rope's end on a spar's top (or bottom, sign -1) at s along it: clear of it by the rope's radius and 4 mm
        const onSpar = (p0, L_, rf, s_, d, sign = 1) => add(add(p0, mul(bs.d, s_ * L_)), mul(bs.up, sign * (rf(s_) + d / 2 + 0.004)))
        // the lower stays from the masthead's fore side under the topmast's heel; the topmast stays under the topgallant's
        const foreStays = [
            [Rp('fore', [0, Mf.yTT - 0.40, Mf.z + Mf.s / 2 + ROPE.stay / 2 + 0.004]), onSpar(bs.p0, BOWSPRIT.L, bsR, 0.32, ROPE.stay), ROPE.stay],
            [Rp('fore', [0, tf.yTmTT - 0.32, tf.zTm + tf.sTm / 2 + ROPE.tmStay / 2 + 0.004]), add(add(bs.p0, mul(bs.d, 0.97 * BOWSPRIT.L)), [bsR(0.97) + ROPE.tmStay / 2 + 0.004, 0, 0]), ROPE.tmStay], // to the bowsprit's end, beside it (the jib boom on its top)
            [Rp('fore', [0, tf.yTgTop - 0.45, tf.zTg + tf.Rtg * 0.8 + ROPE.tgStay / 2 + 0.004]), onSpar(bs.j0, JIBBOOM.L, jbR, 0.97, ROPE.tgStay), ROPE.tgStay]]
        // the main stays forward: the main stay to the foremast's after side 1.5 m over the deck, the main topmast stay to the
        // fore masthead's after side over the top, the main topgallant stay to the fore topmast's head
        const mainStays = [
            [Rp('main', [0, Mm.yTT - 0.40, Mm.z + Mm.s / 2 + ROPE.stay / 2 + 0.004]), Rp('fore', [0, Mf.yDeck + 1.5, Mf.z - Mf.R * 0.95 - ROPE.stay / 2 - 0.004]), ROPE.stay],
            [Rp('main', [0, tmn.yTmTT - 0.32, tmn.zTm + tmn.sTm / 2 + ROPE.tmStay / 2 + 0.004]), Rp('fore', [0, Mf.yTT + 0.40, Mf.z - Mf.s / 2 - ROPE.tmStay / 2 - 0.004]), ROPE.tmStay],
            [Rp('main', [0, tmn.yTgTop - 0.45, tmn.zTg + tmn.Rtg * 0.8 + ROPE.tgStay / 2 + 0.004]), Rp('fore', [0, tf.yTmTT - 0.35, tf.zTm - tf.sTm / 2 - ROPE.tgStay / 2 - 0.004]), ROPE.tgStay]]
        const sm = new Mesh(); for (const [a, c, d] of foreStays) sm.append(rope([a, c], d, fan)); put('stays-fore', 'rope-tarred', sm, 60)
        const mm = new Mesh(); for (const [a, c, d] of mainStays) mm.append(rope([a, c], d, fan)); put('stays-main', 'rope-tarred', mm, 60)
        rig.staysFore = foreStays
        // the bobstay from the bowsprit's underside (0.55 along) to the stem's fore face 0.5 m over the load line; a bowsprit
        // shroud a side from its side (0.5 along) to the channel wale at the bows
        const yBob = 0.5, zBob = zm(foreFaceZ(yBob / FT + DWL)) + ROPE.bobstay / 2 + 0.004
        const br = new Mesh().append(rope([onSpar(bs.p0, BOWSPRIT.L, bsR, 0.55, ROPE.bobstay, -1), [0, yBob, zBob]], ROPE.bobstay, fan))
        for (const sd of [1, -1]) { const zq = zm(2.5), yq = yChC(zq), pq = atHeight(sectionAt(outerRows, zq), yq), c = add(bs.p0, mul(bs.d, 0.5 * BOWSPRIT.L)), off = 3 * IN + ROPE.bsShroud / 2 + 0.02 // on the channel wale's face (20 mm: the 2D normal leaves out the bow's turn in plan)
            br.append(rope([add(c, [sd * (bsR(0.5) + ROPE.bsShroud / 2 + 0.004), 0, 0]), [sd * (pq.x + pq.nx * off), yq + pq.ny * off, zq]], ROPE.bsShroud, fan)) }
        put('bowsprit-rigging', 'rope-tarred', br, 60)
    }

    // ======== sails (set) or furled bundles ========
    const furled = P.sails === 'furled', nu = [24, 12, 6][lod], nv = [16, 8, 4][lod], ST = 4 * MM
    const sails = []
    const squareSail = (name, head, foot, mastSide) => { // head/foot: yard names (foot null: the course, its clews 2.2 m over the deck)
        const H = yardAt[head], hw = H.L / 2 * 0.86
        const A = Rp(mastSide, [hw, H.y - H.D / 2 - 0.002, H.z]), B = Rp(mastSide, [-hw, H.y - H.D / 2 - 0.002, H.z])
        let C, D
        if (foot) { const Fy = yardAt[foot], fw = Fy.L / 2 * 0.9; D = Rp(Fy.side, [fw, Fy.y + Fy.D / 2 + 0.002, Fy.z]); C = Rp(Fy.side, [-fw, Fy.y + Fy.D / 2 + 0.002, Fy.z]) }
        else { const yF = mastAt[mastSide].yDeck + 2.2, fw = H.L / 2 * 0.95; D = [fw, yF, A[2] + 0.5]; C = [-fw, yF, A[2] + 0.5] }
        // a topsail's and topgallant's foot roached up in its middle to 0.4 m over the top (or the topmast's trestle trees)
        // under it, clear of the top and of the stays led from under it (chosen, as the sailmakers cut the foot's gore);
        // the camber 10% of each column's chord, its draft at the middle
        const Hh = A[1] - D[1], above = foot ? (foot === 'yard-fore' || foot === 'yard-crossjack' ? mastAt[mastSide].yTT + mastAt[mastSide].dy + 0.2 : top[mastSide].yTmTT + mastAt[mastSide].dy) + 0.4 : null
        const roach = foot ? above - D[1] : 0, Hc = u => Hh - roach * Math.sin(Math.PI * u)
        // the free middle of a roached foot stands forward of the top's fore edge (0.45 m at its middle; chosen): the sail's
        // columns leaned forward there (a straight lean, so each column's camber stays 10% of its own chord)
        const fwd = foot ? 0.45 : 0
        const s = sail([A, B, C, D], nu, nv, [0, 0, 1], (u, v) => 0.10 * Hc(u) * 4 * v * (1 - v) * (0.75 + u * (1 - u)), ST, (u, v) => [0, roach * v * Math.sin(Math.PI * u), fwd * v * Math.sin(Math.PI * u)])
        put(name, 'fabric-b', s.mesh, 50); sails.push({name, front: s.front, kind: 'square'})
        allow(name, head, 'bent to the yard'); b.touches(name, head, 'its head under the yard'); if (foot) { allow(name, foot, 'its foot on the yard below'); b.touches(name, foot, 'its foot over the yard') }
    }
    const foreAft = (name, corners, side, draftAt) => { // a fore-and-aft sail: camber 10% of the foot's chord, its draft at 45%, square to its plane (to leeward)
        const chord = Math.hypot(...sub(corners[2], corners[3])), f = u => u <= draftAt ? Math.sin(Math.PI / 2 * u / draftAt) : Math.cos(Math.PI / 2 * (u - draftAt) / (1 - draftAt))
        let nrm = norm(cross(sub(corners[2], corners[3]), sub(corners[0], corners[3]))); if (dot(nrm, side) < 0) nrm = mul(nrm, -1)
        const s = sail(corners, nu, nv, nrm, (u, v) => 0.10 * chord * f(u) * (0.6 + 0.4 * v), ST)
        put(name, 'fabric-b', s.mesh, 50); sails.push({name, front: s.front, kind: 'fore-and-aft'}) }
    if (!furled) {
        squareSail('sail-fore-course', 'yard-fore', null, 'fore'); squareSail('sail-fore-topsail', 'yard-fore-topsail', 'yard-fore', 'fore'); squareSail('sail-fore-topgallant', 'yard-fore-topgallant', 'yard-fore-topsail', 'fore')
        squareSail('sail-main-topsail', 'yard-main-topsail', 'yard-crossjack', 'main'); squareSail('sail-main-topgallant', 'yard-main-topgallant', 'yard-main-topsail', 'main')
        {   // the boom mainsail: luff at the mast, head on the gaff, foot on the boom; its belly to starboard
            const g = yardAt.gaff, bm = yardAt.boom, off = (p, q, s) => add(p, mul(norm(sub(q, p)), s))
            const A = add(off(g.a, g.b, 0.25), [0, -GAFF.D / 2 - 0.004, 0]), B = add(off(g.b, g.a, 0.2), [0, -GAFF.D / 2 - 0.004, 0]), C = add(off(bm.b, bm.a, 0.3), [0, BOOM.D / 2 + 0.004, 0]), D = add(off(bm.a, bm.b, 0.25), [0, BOOM.D / 2 + 0.004, 0])
            foreAft('sail-main', [A, B, C, D], [-1, 0, 0], 0.45)
            allow('sail-main', 'gaff', 'laced to the gaff'); b.touches('sail-main', 'gaff', 'under it'); allow('sail-main', 'boom', 'laced to the boom'); b.touches('sail-main', 'boom', 'over it') }
        // the fore topmast staysail and the jib: luff along the stay (just under it), the clew sheeted aft clear of the course
        for (const [name, st, s0, s1] of [['sail-fore-staysail', rig.staysFore[1], 0.05, 0.42], ['sail-jib', rig.staysFore[2], 0.05, 0.40]]) {
            const [top_, low, dStay] = st, tack = lerp(low, top_, s0), head = lerp(low, top_, s1), perp = norm(cross([1, 0, 0], norm(sub(top_, low))))
            const off = p => add(p, mul(perp, -(dStay / 2 + 0.006)))
            // the clew sheeted aft and to leeward (starboard: the jib further out, so it lies outside the staysail's stay)
            const clew = add(lerp(tack, [0, mastAt.fore.yDeck + 1.5, mastAt.fore.z + 4.2], 0.55), [name === 'sail-jib' ? -1.4 : -0.5, 0.8, 0])
            const headB = add(off(head), mul(norm(sub(clew, off(head))), 0.25)) // a 0.25 m head (its headboard)
            foreAft(name, [off(head), headB, clew, off(tack)], [-1, 0, 0], 0.45)
            allow(name, 'stays-fore', 'hanked to its stay'); b.touches(name, 'stays-fore', 'its luff along the stay') }
    } else {
        // furled: each square sail a bundle on top of its yard, the mainsail on the boom, the headsails on the jib boom
        const bundle = (name, a, c, r) => { put(name, 'fabric-b', lathe(a, c, [[0, r * 0.5], [0.08, r], [0.92, r], [1, r * 0.5]], [12, 8, 6][lod]), 50); sails.push({name, kind: 'furled'}) }
        for (const [name, y] of [['sail-fore-course', 'yard-fore'], ['sail-fore-topsail', 'yard-fore-topsail'], ['sail-fore-topgallant', 'yard-fore-topgallant'], ['sail-main-topsail', 'yard-main-topsail'], ['sail-main-topgallant', 'yard-main-topgallant']]) {
            // the bundle on the yard's top and fore side, its back clear of the mast (the yard's back is against the mast)
            const Y = yardAt[y], r = Math.min(0.18, Y.D * 0.9), hw = Y.L / 2 * 0.8, dz = r - Y.D / 2 + 0.003, dyy = Math.sqrt(Math.max(0, (Y.D / 2 + r + 0.003) ** 2 - dz * dz))
            bundle(name, Rp(Y.side, [-hw, Y.y + dyy, Y.z + dz]), Rp(Y.side, [hw, Y.y + dyy, Y.z + dz]), r); allow(name, y, 'furled on the yard'); b.touches(name, y, 'on its top') }
        const bm = yardAt.boom, n0 = norm(sub(bm.b, bm.a))
        bundle('sail-main', add(add(bm.a, mul(n0, 0.4)), [0, BOOM.D / 2 + 0.2 + 0.003, 0]), add(add(bm.b, mul(n0, -0.5)), [0, BOOM.D / 2 + 0.2 + 0.003, 0]), 0.2); allow('sail-main', 'boom', 'furled on it'); b.touches('sail-main', 'boom', 'on its top')
        const jbR2 = sparR(JIBBOOM.D, {at: 0.3, ends: 0.8, endsTop: 0.6}), rH = 0.12
        bundle('sail-headsails', add(add(bs.j0, mul(bs.d, 0.3)), mul(bs.up, Math.max(jbR2(0), jbR2(0.3 / JIBBOOM.L), jbR2(3.5 / JIBBOOM.L), JIBBOOM.D / 2) + rH + 0.003)), add(add(bs.j0, mul(bs.d, 3.5)), mul(bs.up, JIBBOOM.D / 2 + rH + 0.003)), rH); allow('sail-headsails', 'jib-boom', 'stowed on it'); b.touches('sail-headsails', 'jib-boom', 'on its top')
    }

    // ======== deck gear ========
    {   // the windlass (sub-model 1.12, Steel's brig sizes) 2 ft abaft the foremast's centre; its end bitts' feet on the
        // cambered deck (the middle bitt stepped through it)
        const zW = zm(SP.fore.z + 2.0), yW = deckTop(zW, 2.26) - 0.005
        b.place(windlassMod, 'windlass', {move: [0, yW, zW]})
        for (const n of ['barrel-stbd', 'whelps-stbd', 'barrel-port', 'whelps-port', 'pall-hoop-0', 'pall-hoop-1', 'spindle-port', 'spindle-stbd', 'spindle-middle', 'bitt-stbd', 'bitt-port', 'bitt-middle', 'pawl-bracket', 'pawl', 'bitt-stbd-bolts', 'bitt-port-bolts', 'bitt-middle-bolts'])
            BB.set(`windlass/${n}`, [[-2.5, yW - 0.1, zW - 0.45], [2.5, yW + 1.3, zW + 0.45]]) // the whole windlass's box for each (a superset)
        allow('windlass/*', 'deck', 'the bitts stepped through the deck to the beams')
        for (const n of ['barrel-port', 'barrel-stbd', 'whelps-port', 'whelps-stbd', 'pall-hoop-0', 'pall-hoop-1']) b.touches(`windlass/${n}`, 'deck', 'clear of the deck')
        // hatches: the main hatch between the masts, the fore hatch abaft the windlass, the after hatch (companion) forward
        // of the tiller's sweep (sizes chosen); coamings 1 ft over the crown, 3 in thick, gratings on them
        const hatch = (name, zf0, zf1, hw) => { const z0 = zm(zf1), z1 = zm(zf0), y0 = deckTop((z0 + z1) / 2, hw) - 0.03, y1 = deckTop((z0 + z1) / 2, 0) + 0.3, t = 3 * IN
            put(`${name}-coaming`, 'wood-raw', frame(0, (z0 + z1) / 2, hw, (z1 - z0) / 2, hw - t, (z1 - z0) / 2 - t, y0 - 0.05, y1), 20)
            b.run({op: 'boolean', object: `${name}-coaming`, with: 'deck', operation: 'DIFFERENCE', cutters: 'keep'}) // its foot fitted to the deck
            restsOn(`${name}-coaming`, 'deck'); put(`${name}-grating`, 'wood-raw', boxMesh([-hw + 0.01, y1, z0 + 0.01], [hw - 0.01, y1 + 0.05, z1 - 0.01]), 20)
            allow(`${name}-coaming`, 'deck', 'on the deck (its feet in the camber)'); b.touches(`${name}-coaming`, 'deck', 'on the deck'); restsOn(`${name}-grating`, `${name}-coaming`); allow(`${name}-grating`, `${name}-coaming`, 'on it'); b.touches(`${name}-grating`, `${name}-coaming`, 'on it') }
        hatch('hatch-main', 24, 31, 1.0); hatch('hatch-fore', 16.5, 19.5, 0.6); hatch('hatch-after', 56, 59.5, 0.55)
        for (const sd of [1, -1]) { // pumps: two pump cases either side abaft the mainmast (chosen)
            const zP = zm(SP.main.z + 2.5), yP = deckTop(zP, 0.7), nm = `pump-${sd > 0 ? 'port' : 'stbd'}`
            put(nm, 'wood-raw', lathe([sd * 0.7, yP - 0.3, zP], [sd * 0.7, yP + 1.0, zP], [[0, 0.15], [1, 0.13]], [12, 8, 6][lod]), 30)
            importMesh(b, `__hole-${nm}`, null, lathe([sd * 0.7, yP - 0.5, zP], [sd * 0.7, yP + 0.5, zP], [[0, 0.16], [1, 0.16]], [12, 8, 6][lod])); b.cut('deck', [`__hole-${nm}`])
            allow(nm, 'deck', 'through the deck to the well (its hole 10 mm round)'); b.touches(nm, 'deck', 'clear in its hole') }
        {   // the galley stack, abaft the fore hatch to port (chosen)
            const zG = zm(21), yG = deckTop(zG, 1.0)
            put('galley-stack', 'steel-dark', lathe([1.0, yG - 0.3, zG], [1.0, yG + 1.0, zG], [[0, 0.11], [0.92, 0.11], [0.93, 0.16], [1, 0.16]], [12, 8, 6][lod]), 30)
            importMesh(b, '__hole-stack', null, lathe([1.0, yG - 0.5, zG], [1.0, yG + 0.5, zG], [[0, 0.12], [1, 0.12]], [12, 8, 6][lod])); b.cut('deck', ['__hole-stack'])
            allow('galley-stack', 'deck', 'through the deck (its hole 10 mm round)'); b.touches('galley-stack', 'deck', 'clear in its hole') }
        for (const sd of [1, -1]) { // catheads: oak beams over the bow rails 30° forward of abeam, 1 ft square, 8.5 ft long (chosen)
            const zc = zm(4.0), yc = ym(railY(4.0)) + 4 * IN, xc = atHeight(sectionAt(outerRows, zc), ym(railY(4.0)) - 0.05).x
            const d = [sd * Math.cos(Math.PI / 6), 0, Math.sin(Math.PI / 6)], p0 = [sd * (xc - 1.0), yc, zc], p1 = add(p0, mul(d, 2.6)), u = norm(cross(d, [0, 1, 0])), w = 0.15
            const m = outward(grid([p0, p1].map(p => [add(p, mul(u, w)), add(p, mul(u, -w)), add(add(p, mul(u, -w)), [0, 0.3, 0]), add(add(p, mul(u, w)), [0, 0.3, 0])]), {closed: true, capStart: true, capEnd: true}))
            const nm = `cathead-${sd > 0 ? 'port' : 'stbd'}`, rl = `rail-${sd > 0 ? 'port' : 'stbd'}`; put(nm, 'wood-raw', m, 20)
            b.run({op: 'boolean', object: nm, with: rl, operation: 'DIFFERENCE', cutters: 'keep'}) // let down over the rail
            allow(nm, rl, 'let over the rail'); b.touches(nm, rl, 'on it') }
    }
    // ======== the rudder, its stock and the tiller ========
    {   const zAx = zm(LBP + POST_M) - 0.002 - F(0.4) // the stock's axis 0.4 ft abaft the post, 2 mm clear of it
        const yb = ym(-KEEL_D - FALSE_KEEL) + 0.02, yt = ym(YW - 0.2), wB = F(3.0), wT = F(1.6)
        const half = y => F(0.25 + 0.15 * (y - yb) / (yt - yb)) // half-thickness: 3 in at the heel to 4.8 in at the head (chosen)
        const rings = []; for (let i = 0; i <= 6; i++) { const y = yb + (yt - yb) * i / 6, w = wB + (wT - wB) * i / 6, h = half(y); rings.push([[h, y, zAx], [h, y, zAx - w], [-h, y, zAx - w], [-h, y, zAx]]) }
        const blade = outward(grid(rings, {closed: true, capStart: true, capEnd: true}))
        const fore = lathe([0, yb, zAx], [0, yt, zAx], [[0, F(0.25)], [1, F(0.4)]], [12, 8, 6][lod]) // its fore edge round the axis (it turns clear of the post)
        const yTill = ym(deckSide(LBP)) + 1.2
        put('rudder', 'wood-raw', new Mesh().append(blade).append(fore), 20)
        put('rudder-stock', 'wood-raw', lathe([0, yt - 0.3, zAx], [0, yTill + 0.15, zAx], [[0, F(0.35)], [1, F(0.3)]], [12, 8, 6][lod]), 30)
        put('tiller', 'wood-raw', spar([0, yTill, zAx + F(0.3)], [0, yTill + 0.35, zAx + F(8.0)], 0.16, [10, 8, 6][lod], {at: 0.05, ends: 0.55}), 30)
        allow('rudder-stock', 'rudder', 'the stock is the rudder\'s main piece'); allow('tiller', 'rudder-stock', 'its end mortised through the rudder head')
        importMesh(b, '__helm', null, lathe([0, yt - 0.5, zAx], [0, yTill, zAx], [[0, F(0.45)], [1, F(0.45)]], [12, 8, 6][lod])) // the helm port
        for (const h of [...ctx.hulls, 'transom', 'deck']) b.run({op: 'boolean', object: h, with: '__helm', operation: 'DIFFERENCE', cutters: 'keep'})
        b.run({op: 'delete', object: '__helm'})
        for (const q of [...ctx.hulls, 'transom', 'deck', 'sternpost', 'keel', 'false-keel', 'taffrail']) for (const n of ['rudder', 'rudder-stock', 'tiller']) { allow(n, q, 'boxes only'); b.touches(n, q, 'clear (through the helm port, 0.1 ft round)') }
        b.attach('rudder-stock', 'rudder'); b.attach('tiller', 'rudder')
        b.moves('rudder', [0, 0, zAx], 'y', [-35, -20, 20, 35])
    }

    // ======== the pairs whose boxes meet: each checked for a real intersection (touches) unless it overlaps by design ========
    {   const names = [...BB.keys()], meets = (a, c) => [0, 1, 2].every(i => a[0][i] <= c[1][i] && c[0][i] <= a[1][i])
        const m = (n, pat) => pat.endsWith('*') ? n.startsWith(pat.slice(0, -1)) : n === pat
        const isIntended = (a, c) => intended.some(([p, q]) => (m(a, p) && m(c, q)) || (m(a, q) && m(c, p)))
        for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) { const a = names[i], c = names[j]
            if (a.startsWith('windlass/') && c.startsWith('windlass/')) continue // its own checks come with it
            if (meets(BB.get(a), BB.get(c)) && !isIntended(a, c)) { b.allowOverlap(a, c, 'boxes only'); b.touches(a, c, 'clear') } }
    }
    // ======== checks: spars, positions, rake, camber, envelope ========
    const spars = [['main-mast', SP.main.L], ['fore-mast', SP.fore.L], ['main-topmast', SP.main.tm.L], ['fore-topmast', SP.fore.tm.L], ['main-topgallant', SP.main.tg.L], ['fore-topgallant', SP.fore.tg.L],
        ...Object.values(YARDS).flat().map(y => [y.n, y.L]), ['boom', BOOM.L], ['gaff', GAFF.L], ['bowsprit', BOWSPRIT.L], ['jib-boom', JIBBOOM.L]]
    b.verify(`spars: ${spars.length} lengths by Steel's rules (each mesh's extent along its own axis, JS), ±5 mm`, [], () => {
        const bad = [], got = spars.map(([n, want]) => { const V = meshOf.get(n).V, [a0, a1, side] = axes.get(n), p0 = side ? Rp(side, a0) : a0, p1 = side ? Rp(side, a1) : a1, d = norm(sub(p1, p0))
            const ts = V.map(p => dot(sub(p, p0), d)), l = Math.max(...ts) - Math.min(...ts)
            if (Math.abs(l - want) > 5 * MM) bad.push(`${n} ${l.toFixed(3)} vs ${want}`); return l })
        return {got: bad.length ? bad.join('; ') : `all within 5 mm (main mast ${got[0].toFixed(3)} m)`, want: '±5 mm', ok: !bad.length} })
    b.verify('mast positions abaft the fore perpendicular at the deck (Steel: fore 1/7, main 3/5 of the length) ±10 mm; rakes fore 1°, main 3° ±0.2°', [], () => {
        const rows = ['fore', 'main'].map(side => { const M = mastAt[side], p0 = Rp(side, [0, M.yHeel - M.dy, M.z]), p1 = Rp(side, [0, M.yTop - M.dy, M.z]), pd = Rp(side, [0, M.yDeck - M.dy, M.z])
            return {side, at: zf(pd[2]) * FT, want: SP[side].z * FT, rake: Math.atan2(p0[2] - p1[2], p1[1] - p0[1]) * 180 / Math.PI} })
        return {got: rows.map(q => `${q.side} ${q.at.toFixed(3)} m, ${q.rake.toFixed(2)}°`).join('; '), want: `fore ${(SP.fore.z * FT).toFixed(3)}, main ${(SP.main.z * FT).toFixed(3)}`,
            ok: rows.every(q => Math.abs(q.at - q.want) <= 0.01 && Math.abs(q.rake - SP[q.side].rake) <= 0.2)} })
    if (sails.some(s => s.front)) b.verify('sails: camber 10 ± 0.5% of the chord, the draft at the middle (square, ±5%) or 45 ± 3% (fore-and-aft)', [], () => {
        const bad = [], got = []
        for (const s of sails.filter(q => q.front)) { const c = s.kind === 'square' ? camberOf(s.front, 'v', Math.floor(s.front[0].length / 2)) : camberOf(s.front, 'u', s.front.length - 1)
            const ok = Math.abs(c.ratio - 0.10) <= 0.005 && (s.kind === 'square' ? Math.abs(c.pos - 0.5) <= 0.05 : Math.abs(c.pos - 0.45) <= 0.03); got.push(`${s.name.replace('sail-', '')} ${(c.ratio * 100).toFixed(1)}% at ${(c.pos * 100).toFixed(0)}%`); if (!ok) bad.push(s.name) }
        return {got: got.join(', '), want: '10 ± 0.5%', ok: !bad.length} })
    b.verify('envelope: the extreme length, the stem\'s head to the taffrail, 83-0 (25.298 m) ±0.03 m; the moulded B_WL 22-6 (6.858 m) ±0.02 m', [{op: 'measure', mode: 'bounds', object: ['stem', 'taffrail']}], r => {
        const d = r[0].data, Lx = Math.max(...d.map(q => q.max[2])) - Math.min(...d.map(q => q.min[2]))
        let bw = 0; for (let k = 0; k < K; k++) for (let i = 0; i + 1 < ctx.N; i++) { const a = ctx.mould[i][k], c = ctx.mould[i + 1][k]; if (a[1] * c[1] <= 0 && a[1] !== c[1]) bw = Math.max(bw, 2 * (a[0] + (c[0] - a[0]) * (0 - a[1]) / (c[1] - a[1]))) }
        return {got: `${Lx.toFixed(3)} m; B_WL ${bw.toFixed(3)} m`, want: '25.298 ±0.03; 6.858 ±0.02', ok: Math.abs(Lx - 25.298) <= 0.03 && Math.abs(bw - 6.858) <= 0.02} })
    // each part resting on another: a copy moved 0.5 mm toward its support meets it (and the touches rows show it does
    // not pass into it)
    {   const cmds = []; rests.forEach(([a, c, d], i) => cmds.push({op: 'duplicate', object: a, name: `__r${i}`}, {op: 'transform', object: `__r${i}`, move: mul(norm(d), 0.5 * MM)},
            {op: 'boolean', object: `__r${i}`, with: c, operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'topology', object: `__r${i}`}, {op: 'delete', object: `__r${i}`}))
        b.verify(`resting: ${rests.length} parts each on its support (a copy moved 0.5 mm toward it meets it)`, cmds, r => {
            const bad = rests.filter((_, i) => !((r[i * 5 + 3]?.data?.[0]?.volume ?? 0) > 1e-15)).map(([a, c]) => `${a} on ${c}`)
            return {got: bad.length ? `apart: ${bad.join(', ')}` : 'all', want: 'all', ok: !bad.length} }) }
    b.run({op: 'delete', object: ['__inner', '__outer']})
    b.budget([110000, 45000, 15000][lod])
    return b
}
