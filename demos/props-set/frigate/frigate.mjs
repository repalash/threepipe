/**
 * frigate: a frigate of 36 guns and 877 tons (boats-set.spec.md 1.2).
 *
 * Truth: Steel, The Shipwright's Vade-Mecum (1805), "Bodies of the frigate of 36 guns and 877 tons" (hull-kit/offsets.mjs
 * FRIGATE, spec appendix A.2) and its table of dimensions and scantlings; the masts and spars by Steel's ship rules
 * (1797); spec 1.2 lists each value and which are chosen.
 *
 * Built square to the keel (the tables' frame) and turned by the trim (17'4" afore, 18'4" abaft) so the load line lies
 * level: every mesh goes through the hull's W (hull-kit/steel.mjs). Frame: metres, y up, bow +z, port +x; y = 0 the load
 * waterline; z = 0 the middle of the hull's length.
 */
import {MM, IN, Builder} from '../lib.mjs'
import {FT, steel, pchip, sectionAt, atHeight, skinStrip, innerSolid, outerSolid} from '../hull-kit/hull-kit.mjs'
import {steelTimbers, steelHull} from '../hull-kit/steel.mjs'
import {Mesh, grid, outward, importMesh, boxMesh, prism, add, sub, mul, norm, cross, dot} from '../hull-kit/mesh.mjs'
import {spar, sparR, lathe, rope, sail, camberOf, rakeMesh, rakeX, lerp, frame} from '../hull-kit/rig.mjs'
import {slabMesh} from '../hull-kit/fitout.mjs'
import {FRIGATE} from '../hull-kit/offsets.mjs'
import * as cannonMod from '../ship-cannon/ship-cannon.mjs'

export const meta = {id: 'frigate', label: 'Frigate (36 guns, 877 tons, 1805)', ground: false, originPart: 'hull', colors: {'wood-raw': '#8a7356', 'fabric-b': '#e2d6bb'},
    poses: [{label: 'sails furled', params: {sails: 'furled'}}]}

const F = ft => ft * FT
const LBP = steel(FRIGATE.lbp), PLANK = 4 * IN // (38'2" extreme less 37'6" moulded) / 2
const KEEL_D = steel('1-6'), FALSE_KEEL = steel('0-5'), TRIM = Math.atan2(1.0, LBP) // 17'4" afore, 18'4" abaft
const DWL_F = steel('17-4') - KEEL_D - FALSE_KEEL // the load line over the rabbet at the fore perpendicular
const dwlAt = z => DWL_F + z * Math.tan(TRIM)
// the stem (chosen: the sheer draught is a plate not read): moulded 1'5", sided 1'2" at the keel to 1'4" at the head;
// its rabbet a quarter ellipse from the keel 8.2 ft abaft the perpendicular up to the wing transom's height (22 ft, chosen)
// at the moulding abaft the perpendicular, then raking forward 2.5 ft to the head, 33 ft over the rabbet of the keel
const SM = 1.4167, ZF = 8.2, YW = 22.0, HEAD = 33.0, HEAD_RAKE = 2.5
const rabbetY = z => z >= ZF ? 0 : z >= SM ? YW * (1 - Math.sqrt(Math.max(0, 1 - (1 - (z - SM) / (ZF - SM)) ** 2))) : YW + (HEAD - YW) * Math.min(1, (SM - z) / HEAD_RAKE) ** (2 / 3)
const rabbetZ = y => y <= 0 ? ZF : y <= YW ? SM + (ZF - SM) * (1 - Math.sqrt(Math.max(0, 1 - (1 - y / YW) ** 2))) : SM - HEAD_RAKE * Math.min(1, (y - YW) / (HEAD - YW)) ** 1.5
const stemSide = y => 0.5833 + (0.6667 - 0.5833) * Math.min(1, Math.max(0, y) / HEAD)
const keelBase = z => { const s = Math.max(0, Math.min(1, (z - ZF) / (LBP - ZF))), e = 0.5833 + (0.5417 - 0.5833) * s; return e + (0.6667 - e) * Math.sin(Math.PI * s) ** 0.5 } // sided 1'2" afore, 1'4" amidships, 1'1" abaft
const keelHW = z => z < ZF ? stemSide(rabbetY(z)) : keelBase(z)
const STEM_RAIL = 30.9 // the rail at the stem (chosen: the topside's rise carried on from X)
const OVER = 6.0 // the counter's overhang abaft the after perpendicular at the taffrail (chosen); the head takes the rest of 161'9"
// the square tuck at the after perpendicular (chosen, the table's after timbers carried on to it)
const STERN = {z: LBP, over: OVER, pts: [[0.5417, 0, 'rabbet'], [0.5417, YW, 'fin'], [6.0, YW + 0.03], [13.0, YW + 0.15, 'lo'], [13.0, 23.6, 'up'], [11.7, 31.15, 'tt'], [11.45, 33.7, 'sheer']]}
const POST_M = 1.5

export function opts() {
    return {
        lbp: LBP, dwl: DWL_F, trim: TRIM, plank: PLANK, draught: F(17.833), // the mean draught
        diagonals: FRIGATE.diagonals.map(d => ({mid: steel(d.mid), end: d.base ? [steel(d.base), 0] : [steel(FRIGATE.halfBreadth), steel(d.side)]})),
        // the floor-to-breadth piece resampled evenly at 24 (the chords' sag under 6 mm; the table points too close at the
        // bow and the run for snapping), LOD 1 and 2 a pixel's tolerance
        counts: [[2, 24, 3, 6, 2], [1, 9, 1, 2, 1], [1, 5, 1, 2, 1]], per: [3, 3, 1], nEnd: [6, 4, 2], insertLods: [], nearEnd: 2.0, // (a table point within 2 spacings of a piece's end takes the nearest vertex: the fin's tight turn)
        // faired: timber 11's fifth diagonal out 3 mm (its 12 ft waterline reverses by 0.08 in there: the table's ¼ in)
        fair: [{name: '11', diag: 4, L: 0.0098}],
        stemFace: rabbetZ(STEM_RAIL), stemRail: STEM_RAIL, stemHW: z => stemSide(rabbetY(z)), rabbetY, keelHW, stern: STERN, railOver: 1.8, // the topside 1'9½" over the top timber at L and 7
        slot: 'tar', lodDist: [240, 720], cb: [0.45, 0.75], fairWLs: [6, 12, 16],
    }
}

// ---- Steel's masts and spars (1797 ship rules; spec 1.2): the main mast (gun deck + extreme breadth) / 2; fore 8/9, mizen
// 5/6 of the main (44 to 20 guns); topmasts 3/5 of the main (the fore 8/9 of it, the mizen 3/5 of its mast, chosen);
// topgallants 1/2 their topmasts; masts 9/10 in a yard (44 to 32 guns); topmasts and topgallants 1 in a yard; mastheads
// 6 in a yard (the mizen's 5), the hounds 7/15 of it; tops 1/3 of the topmast broad, 3/4 of that fore and aft
const yd = m => m / 0.9144, inch = i => i * IN
const MAIN_L = F((137 + steel('38-2')) / 2)
const mast = (L, D, mhPerYd, tmL, tmD, rake, z) => ({L, D, mh: inch(mhPerYd * yd(L)), tm: {L: tmL, D: tmD}, tg: {L: tmL / 2, D: inch(yd(tmL / 2))}, top: [tmL / 3, tmL / 4], rake, z})
const TM_MAIN = 0.6 * MAIN_L, TM_FORE = 8 / 9 * TM_MAIN, TM_MIZ = 0.6 * (5 / 6 * MAIN_L)
const SP = {
    fore: mast(8 / 9 * MAIN_L, inch(0.9 * yd(8 / 9 * MAIN_L)), 6, TM_FORE, inch(yd(TM_FORE)), 1, LBP / 9),
    main: mast(MAIN_L, inch(0.9 * yd(MAIN_L)), 6, TM_MAIN, inch(yd(TM_FORE)), 3, 5 / 9 * LBP),
    mizen: mast(5 / 6 * MAIN_L, inch(0.9 * yd(5 / 6 * MAIN_L)), 5, TM_MIZ, inch(yd(TM_MIZ)), 4, LBP - 4 / 26 * LBP),
}
const MAIN_YARD = 8 / 9 * MAIN_L, MTS = 5 / 7 * MAIN_YARD, FTS = 7 / 8 * MTS, MZTS = 5 / 7 * FTS
const Y = (n, L, dPerYd) => ({n, L, D: inch(dPerYd * yd(L))})
const YARDS = {fore: [Y('yard-fore', 7 / 8 * MAIN_YARD, 0.7), Y('yard-fore-topsail', FTS, 5 / 8), Y('yard-fore-topgallant', 0.6 * FTS, 0.6)],
    main: [Y('yard-main', MAIN_YARD, 0.7), Y('yard-main-topsail', MTS, 5 / 8), Y('yard-main-topgallant', 0.6 * MTS, 0.6)],
    mizen: [Y('yard-crossjack', FTS, 5 / 8), Y('yard-mizen-topsail', MZTS, 5 / 8), Y('yard-mizen-topgallant', 0.6 * MZTS, 0.6)]}
const BOWSPRIT = {L: 0.6 * MAIN_L, D: SP.main.D, steeve: 30}, JIBBOOM = {L: 5 / 7 * 0.6 * MAIN_L, D: inch(7 / 8 * yd(5 / 7 * 0.6 * MAIN_L))}
const BOOM = {L: MTS, D: YARDS.fore[1].D}, GAFF = {L: 5 / 8 * MTS, D: YARDS.fore[1].D}
const ROPE = {shroud: 0.064, stay: 0.095, tmStay: 0.064, tgStay: 0.040, tmShroud: 0.045, tgShroud: 0.028, backstay: 0.045, futtock: 0.045, bobstay: 0.064, bsShroud: 0.056, ratline: 0.010}
const DEADEYE = 0.30 // (chosen, the brig's 8 in scaled to the shrouds)
const NSH = {fore: 6, main: 6, mizen: 5} // lower shrouds a side (chosen)
// the gun deck: its ports' sills 7'8" over the load line amidships (Steel), 2'0" over the deck (chosen, an 18-pounder's);
// the ports 2'9" wide, 2'8" high (chosen); 13 a side, 8'6" apart from 20 ft abaft the fore perpendicular (chosen)
const SILL = 2.0, PORT_W = 2.75, PORT_H = 2.667, PORTS = Array.from({length: 13}, (_, i) => 20 + 8.5 * i)
const FC_END = 32, QD_START = 88, TWEEN = 6.5 // the forecastle to 32 ft, the quarterdeck from 88 ft, 6'6" over the gun deck (chosen)

// the placed cannon (sub-model 1.11: an 18-pounder, 20 calibres, chosen within its range); at the frigate's LOD 0 and 1
// the cannon's LOD 1 and 2 (the guns are 26 of them: the budget), at LOD 2 only the muzzles in the ports (spec 4)
const cannon18 = {meta: {...cannonMod.meta}, build: c => { c.lod = Math.min(2, c.lod + 1); return cannonMod.build(c) }}
function cannonFrame(lod) { // the placed cannon's gun: its axis height, muzzle and the carriage's front (its own commands)
    const c = new Builder(Math.min(2, lod + 1), {pounds: 18, length: 20}); cannonMod.build(c)
    const bb = {}; let dz = 0
    for (const k of c.cmds) { if (k.op === 'import') { const V = Buffer.from(k.data, 'base64').toString().split('\n').filter(l => l.startsWith('v ')).map(l => l.split(/\s+/).slice(1, 4).map(Number)); const b = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]]; for (const p of V) for (let i = 0; i < 3; i++) { b[0][i] = Math.min(b[0][i], p[i]); b[1][i] = Math.max(b[1][i], p[i]) } bb[k.name] = b }
        if (k.op === 'transform' && k.move && Array.isArray(k.object) && k.object.length > 5) dz += k.move[2] }
    const g = bb.gun, front = Math.max(...Object.entries(bb).filter(([n]) => !['gun', 'breeching'].includes(n)).map(([, b]) => b[1][2]))
    for (const k of Object.keys(bb)) { bb[k][0][2] += dz; bb[k][1][2] += dz }
    return {yAxis: (g[0][1] + g[1][1]) / 2, rMuzzle: g[1][0], zMuzzle: g[1][2], zFront: front, zRear: g[0][2], bb}
}

export function build(b) {
    const lod = b.lod, o = opts(), P = b.params
    const timbers = steelTimbers(FRIGATE, {lbp: LBP, keelHW, rabbetY, railOver: o.railOver, fair: o.fair})
    const ctx = steelHull(b, timbers, {...o, keelBelow: F(KEEL_D + FALSE_KEEL)})
    const {zm, ym, L, W} = ctx, TURN = ctx.turn
    const zf = z => ctx.zMid - z / FT
    const mapM = m => ctx.trim ? Object.assign(new Mesh(), {V: m.V.map(W), F: m.F}) : m
    const BB = new Map(), meshOf = new Map()
    const bbOf = V => { const bb = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]; for (const p of V) for (let i = 0; i < 3; i++) { bb[0][i] = Math.min(bb[0][i], p[i]); bb[1][i] = Math.max(bb[1][i], p[i]) } return bb }
    const put = (name, slot, m, smooth = 40) => { const mw = mapM(m); importMesh(b, name, slot, mw, {smooth}); BB.set(name, bbOf(mw.V)); meshOf.set(name, m); return name }
    const imp = (name, m) => importMesh(b, name, null, mapM(m))
    { const V = [...ctx.port.mesh.V, ...ctx.stbd.mesh.V].map(W); for (const h of ctx.hulls) BB.set(h, bbOf(V)) }
    const intended = [], rests = [], axes = new Map()
    const restsOn = (a, c, dir = [0, -1, 0]) => rests.push([a, c, dir])
    const allow = (a, c, why) => { intended.push([a, c]); b.allowOverlap(a, c, why) }
    const rowY = (i, z) => { const r = L.rows[i]; let k = 0; while (k + 2 < r.length && r[k + 1][2] < z) k++; const a = r[k], c = r[k + 1]; return a[1] + (c[1] - a[1]) * Math.max(0, Math.min(1, (z - a[2]) / ((c[2] - a[2]) || 1e-9))) }
    const ttY = z => rowY(L.iTT, z), railY = z => rowY(L.N - 1, z)
    const cdT = timbers.filter(t => t.cd !== null), cdLine = pchip(cdT.map(t => t.z), cdT.map(t => t.cd))
    const zBow = zm(o.stemFace), zAP = zm(LBP), zTaff = zm(LBP + OVER)
    const outerRows = ctx.outer, I = ctx.port.inner, K = ctx.K
    const innerHB = (z, y) => atHeight(sectionAt(I, z), y)?.x ?? 0

    let stemFore = null
    // ======== keel, false keel, stem, sternpost ========
    {   const hullEdge = ctx.outer[0].map(p => [zf(p[2]), p[0] / FT]).filter(([z]) => z >= ZF - 0.5 && z <= LBP)
        const ks = [...hullEdge.map(([z]) => z), LBP + POST_M], kw = z => { const e = hullEdge.find(([q]) => Math.abs(q - z) < 1e-9); return e ? e[1] : keelHW(Math.min(z, LBP)) }
        const ring = (z, y0, y1) => { const w = F(kw(z)); return [[w, y0, zm(z)], [-w, y0, zm(z)], [-w, y1, zm(z)], [w, y1, zm(z)]] }
        put('keel', 'wood-raw', outward(grid(ks.map(z => ring(z, ym(-KEEL_D), ym(0))), {closed: true, capStart: true, capEnd: true})), 20)
        put('false-keel', 'wood-raw', outward(grid(ks.map(z => ring(z, ym(-KEEL_D - FALSE_KEEL), ym(-KEEL_D))), {closed: true, capStart: true, capEnd: true})), 20)
        restsOn('keel', 'false-keel'); b.touches('keel', 'false-keel', 'fastened under it'); allow('keel', 'false-keel', 'on it')
        for (const h of ctx.hulls) { allow(h, 'keel', 'the garboards in the rabbet'); b.touches(h, 'keel', 'the planks\' edges on its sides') }
        // the stem: its after face through the planking's own edge at the hull's columns on it, then the rabbet's curve
        const edge = ctx.outer[0].map(p => [zf(p[2]), p[1] / FT + ctx.dwlRef, p[0] / FT]).filter(q => q[1] > 1e-6).sort((p, q) => p[1] - q[1])
        const n = [10, 5, 3][lod], y0e = edge[0][1], y1e = edge.at(-1)[1], samp = []
        for (let i = 0; i < n; i++) { const y = y0e * i / n; samp.push([rabbetZ(y), y, stemSide(y)]) }
        samp.push(...edge); for (let i = 1; i <= n; i++) { const y = y1e + (HEAD - y1e) * i / n; samp.push([rabbetZ(y), y, stemSide(y)]) }
        const st = samp.map(([z, y, w]) => { const ya = Math.min(HEAD, y + 0.05), yb = Math.max(0, y - 0.05), tz = rabbetZ(ya) - rabbetZ(yb), ty = ya - yb, l = Math.hypot(tz, ty)
            const nz = -ty / l, ny = tz / l; return [[z, y], [z + nz * SM, Math.max(-KEEL_D, y + ny * SM)], w] })
        stemFore = st.map(([, c, w]) => [...c, w])
        const rings = st.map(([a, c, wf]) => { const w = F(wf); return [[w, ym(a[1]), zm(a[0])], [w, ym(c[1]), zm(c[0])], [-w, ym(c[1]), zm(c[0])], [-w, ym(a[1]), zm(a[0])]] })
        rings.unshift(rings[0].map(p => [p[0], ym(-KEEL_D), p[2]]))
        put('stem', 'wood-raw', outward(grid(rings, {closed: true, capStart: true, capEnd: true})), 30)
        for (const h of ctx.hulls) { allow(h, 'stem', 'the hood ends in its rabbet'); b.touches(h, 'stem', 'the planks\' ends on its sides') }
        allow('stem', 'keel', 'scarfed onto the keel'); allow('stem', 'false-keel', 'boxes only'); b.touches('stem', 'false-keel', 'clear')
        put('sternpost', 'wood-raw', boxMesh([-F(0.5417), ym(0), zm(LBP + POST_M)], [F(0.5417), ym(YW - 0.02), zm(LBP)]), 20)
        restsOn('sternpost', 'keel'); allow('sternpost', 'keel', 'tenoned into the keel'); b.touches('sternpost', 'keel', 'on the keel')
        for (const h of ctx.hulls) { allow(h, 'sternpost', 'the planks\' ends on its fore face'); b.touches(h, 'sternpost', 'on its fore face') }
    }
    // ======== the knee of the head on the stem's fore face, with the billet (a plain scroll block, no figure) ========
    const headFront = LBP + OVER - steel('161-9') // feet from the fore perpendicular: the extreme length's fore end (derived)
    {   const f = stemFore.filter(([, y]) => y >= 12 && y <= HEAD - 1.5), yA = f[0][1], yB = f.at(-1)[1], zTop = headFront + 1.15
        // its fore edge a quarter ellipse from the stem's face at 12 ft out to the billet at the top (chosen), the billet's fore
        // side at the extreme length
        const rings = f.map(([z, y, w]) => { const s = (y - yA) / (yB - yA), zq = Math.min(z - 0.4, z + (zTop - z) * (1 - Math.sqrt(1 - s * s))), wq = F(w) * 0.9
            return [[wq, ym(y), zm(z)], [wq, ym(y), zm(zq)], [-wq, ym(y), zm(zq)], [-wq, ym(y), zm(z)]] })
        put('knee-of-head', 'wood-raw', outward(grid(rings, {closed: true, capStart: true, capEnd: true})), 30)
        allow('knee-of-head', 'stem', 'fayed to its fore face'); b.touches('knee-of-head', 'stem', 'on its fore face')
        const yT = yB, w = F(0.55), zq = zTop
        put('billet', 'wood-raw', lathe([-w, ym(yT) + F(0.9), zm(zq - 0.2)], [w, ym(yT) + F(0.9), zm(zq - 0.2)], [[0, F(0.7)], [0.2, F(0.95)], [0.8, F(0.95)], [1, F(0.7)]], [12, 8, 6][lod]), 30)
        allow('billet', 'knee-of-head', 'let into its head'); allow('billet', 'stem', 'boxes only'); b.touches('billet', 'stem', 'clear')
    }
    // ======== the transom ========
    {   const ring = []; for (let i = L.iFin; i < ctx.N; i++) ring.push([...I[i][K - 1]])
        const face = [...[...ring].reverse().map(p => [-p[0], p[1], p[2]]), ...ring]
        put('transom', 'wood-raw', outward(grid([face, face.map(p => [p[0], p[1], p[2] + 0.5 * FT])], {closed: true, capStart: true, capEnd: true})), 20)
        for (const h of ctx.hulls) { allow(h, 'transom', 'the quarters\' planking round its edge'); b.touches(h, 'transom', 'its edge on the planking\'s inside') }
        allow('transom', 'sternpost', 'the wing transom on the post\'s head'); b.touches('transom', 'sternpost', 'on its head')
    }
    // ======== floors, keelson, the gun deck, the forecastle and quarterdeck ========
    imp('__inner', innerSolid(I))
    b.run({op: 'boolean', object: 'transom', with: '__inner', operation: 'INTERSECT', cutters: 'keep'})
    const zsAll = []; { const z0 = zBow - 0.05, z1 = zTaff + 0.05, n = [60, 24, 14][lod]; for (let i = 0; i <= n; i++) zsAll.push(z0 + (z1 - z0) * i / n) }
    const xs = lod < 1 ? [-6, -3, -1.5, 0, 1.5, 3, 6] : [-6, -2, 0, 2, 6]
    const zsF = zsAll.filter(z => zf(z) >= timbers[0].z - 1 && zf(z) <= timbers.at(-1).z + 1)
    put('floors', 'wood-raw', slabMesh(zsF, xs, z => ym(cdLine(zf(z))), 4), 20)
    b.run({op: 'boolean', object: 'floors', with: '__inner', operation: 'INTERSECT', cutters: 'keep'})
    b.run({op: 'boolean', object: 'floors', with: 'stem', operation: 'DIFFERENCE', cutters: 'keep'})
    for (const h of ctx.hulls) { allow('floors', h, 'on the frames inside the planking'); b.touches('floors', h, 'on the planking\'s inside') }
    const kz = zsF.map(zf).filter(z => z >= SP.fore.z - 8 && z <= SP.mizen.z + 8), KS = F(0.6), KD = 1.25
    put('keelson', 'wood-raw', outward(grid(kz.map(z => [[KS, ym(cdLine(z)), zm(z)], [-KS, ym(cdLine(z)), zm(z)], [-KS, ym(cdLine(z) + KD), zm(z)], [KS, ym(cdLine(z) + KD), zm(z)]]), {closed: true, capStart: true, capEnd: true})), 20)
    restsOn('keelson', 'floors'); allow('keelson', 'floors', 'on the floors'); b.touches('keelson', 'floors', 'on them')
    const t0 = timbers.find(t => t.name === '⊕'), CAMBER = 0.5, DECK_T = 4 * IN
    const DECK_DROP = ttY(t0.z) - (dwlAt(t0.z) + steel('7-8') - SILL) // the gun deck at the side: the ports' sills 7'8" over the water at dead-flat
    const deckSide = z => ttY(z) - DECK_DROP
    const deckTop = (z, x) => ym(deckSide(zf(z))) + F(CAMBER) * (1 - (x / F(18.9)) ** 2)
    const upTop = (z, x) => deckTop(z, x) + F(TWEEN)
    const zsD = []; { const z0 = zBow - 0.05, z1 = zTaff + 0.05, n = [60, 24, 14][lod]; for (let i = 0; i <= n; i++) zsD.push(z0 + (z1 - z0) * i / n) }
    const xsD = lod < 1 ? [0, 1.5, 3, 6] : [0, 2, 6]
    const deckLin = (z, x) => { // the deck's top as the slab lays it: linear between its columns and across between its xs
        let i = 0; while (i + 2 < zsD.length && zsD[i + 1] > z) i++; let j = 0; while (j + 2 < xsD.length && xsD[j + 1] < x) j++
        const fz = (z - zsD[i]) / (zsD[i + 1] - zsD[i]), fx = (x - xsD[j]) / (xsD[j + 1] - xsD[j]), h = (zz, xx) => deckTop(zz, xx)
        return (1 - fz) * ((1 - fx) * h(zsD[i], xsD[j]) + fx * h(zsD[i], xsD[j + 1])) + fz * ((1 - fx) * h(zsD[i + 1], xsD[j]) + fx * h(zsD[i + 1], xsD[j + 1])) }
    put('deck', 'wood-raw', slabMesh(zsAll, xs, deckTop, DECK_T), 30)
    b.run({op: 'boolean', object: 'deck', with: '__inner', operation: 'INTERSECT', cutters: 'keep'})
    for (const h of ctx.hulls) { allow('deck', h, 'laid on the beams inside the planking'); b.touches('deck', h, 'its edge on the planking\'s inside') }
    for (const q of ['stem', 'transom']) b.run({op: 'boolean', object: 'deck', with: q, operation: 'DIFFERENCE', cutters: 'keep'})
    allow('deck', 'transom', 'boxes only'); b.touches('deck', 'transom', 'against it'); allow('deck', 'stem', 'boxes only'); b.touches('deck', 'stem', 'its end against the stem')
    for (const [nm, a, c] of [['forecastle', zBow - 0.05, zm(FC_END)], ['quarterdeck', zm(QD_START), zTaff + 0.05]]) {
        const zs = zsAll.filter(z => z <= a && z >= c); if (zs[0] !== a) zs.unshift(a); if (zs.at(-1) !== c) zs.push(c)
        put(nm, 'wood-raw', slabMesh(zs.sort((p, q) => q - p), xs, upTop, DECK_T), 30)
        b.run({op: 'boolean', object: nm, with: '__inner', operation: 'INTERSECT', cutters: 'keep'})
        for (const q of ['stem', 'transom']) b.run({op: 'boolean', object: nm, with: q, operation: 'DIFFERENCE', cutters: 'keep'})
        for (const h of ctx.hulls) { allow(nm, h, 'laid on the beams inside the planking'); b.touches(nm, h, 'its edge on the planking\'s inside') }
        allow(nm, 'transom', 'boxes only'); b.touches(nm, 'transom', 'against it'); allow(nm, 'stem', 'boxes only'); b.touches(nm, 'stem', 'against it') }

    // ======== masts ========
    const mastAt = {}, mseg = [16, 10, 8][lod], SIDES = ['fore', 'main', 'mizen']
    for (const side of SIDES) {
        const S = SP[side], z = zm(S.z), yDeck = deckTop(z, 0), a = S.rake * Math.PI / 180 - TRIM, piv = [0, yDeck, z] // raked aft of square to the load line
        const near = [...kz].sort((p, q) => Math.abs(p - S.z) - Math.abs(q - S.z)), foot = kz.filter(q => Math.abs(q - S.z) <= 3.0 || near.slice(0, 2).includes(q)), yHeel = ym(Math.max(...foot.map(q => cdLine(q) + KD))) + 3 * IN
        put(`${side}-step`, 'wood-raw', outward(grid(foot.map(q => [[KS, ym(cdLine(q) + KD), zm(q)], [-KS, ym(cdLine(q) + KD), zm(q)], [-KS, yHeel, zm(q)], [KS, yHeel, zm(q)]]), {closed: true, capStart: true, capEnd: true})), 20)
        restsOn(`${side}-step`, 'keelson'); allow(`${side}-step`, 'keelson', 'on it'); b.touches(`${side}-step`, 'keelson', 'on it')
        const yHounds = yHeel + S.L - S.mh, yTT = yHeel + S.L - S.mh * 8 / 15, yTop = yHeel + S.L, s = 0.75 * S.D
        const at = (yDeck - yHeel) / (yHounds - yHeel)
        const m = new Mesh().append(spar([0, yHeel, z], [0, yHounds, z], S.D, mseg, {at, ends: 0.75})).append(boxMesh([-s / 2, yHounds, z - s / 2], [s / 2, yTop, z + s / 2]))
        rakeMesh(m, piv, a); const dy = yHeel - Math.min(...m.V.map(p => p[1])); m.V.forEach(p => { p[1] += dy })
        put(`${side}-mast`, 'wood-raw', m, 30)
        restsOn(`${side}-mast`, `${side}-step`); allow(`${side}-mast`, `${side}-step`, 'its heel in the step'); b.touches(`${side}-mast`, `${side}-step`, 'its heel on it')
        mastAt[side] = {S, z, yDeck, yHeel, yHounds, yTT, yTop, s, a, piv, dy, R: S.D / 2}
        axes.set(`${side}-mast`, [[0, yHeel, z], [0, yTop, z], side])
        const cut = spar([0, yHeel, z], [0, yHounds, z], S.D + 0.02, mseg, {at, ends: 0.75}); rakeMesh(cut, piv, a); cut.V.forEach(p => { p[1] += dy })
        imp(`__partners-${side}`, cut); b.run({op: 'boolean', object: 'deck', with: `__partners-${side}`, operation: 'DIFFERENCE', cutters: 'keep'}); b.touches(`${side}-mast`, 'deck', 'through the partners, 10 mm clear')
        for (const up of ['forecastle', 'quarterdeck']) { b.run({op: 'boolean', object: up, with: `__partners-${side}`, operation: 'DIFFERENCE', cutters: 'keep'}); b.touches(`${side}-mast`, up, 'through its partners, 10 mm clear') }
        b.run({op: 'delete', object: `__partners-${side}`})
    }
    const R = (side, m) => { const M = mastAt[side]; rakeMesh(m, M.piv, M.a); m.V.forEach(p => { p[1] += M.dy }); return m }
    const Rp = (side, p) => { const M = mastAt[side], q = rakeX(p, M.piv, M.a); return [q[0], q[1] + M.dy, q[2]] }
    const top = {}
    for (const side of SIDES) {
        const M = mastAt[side], S = M.S, z = M.z, s = M.s, yTT = M.yTT, yTop = M.yTop
        const Rtm = S.tm.D / 2, zTm = z + s / 2 + Rtm + 0.02, [TB, TF] = S.top
        const th = 0.35, tw = 0.2, ct = 0.16, zF = zTm + Rtm + 0.2, zA = zF - TF, zTc = (zF + zA) / 2, tl = TF - 0.1
        put(`${side}-trestle-trees`, 'wood-raw', R(side, new Mesh().append(boxMesh([s / 2, yTT - th, zTc - tl / 2], [s / 2 + tw, yTT, zTc + tl / 2])).append(boxMesh([-s / 2 - tw, yTT - th, zTc - tl / 2], [-s / 2, yTT, zTc + tl / 2]))), 20)
        allow(`${side}-trestle-trees`, `${side}-mast`, 'bolted to the hounds'); b.touches(`${side}-trestle-trees`, `${side}-mast`, 'against the masthead')
        const zFwd = zTm + Rtm + 0.02, zAft = z - s / 2 - 0.08 - ct
        put(`${side}-crosstrees`, 'wood-raw', R(side, new Mesh().append(boxMesh([-0.45 * TB, yTT, zFwd], [0.45 * TB, yTT + ct, zFwd + ct])).append(boxMesh([-0.45 * TB, yTT, zAft], [0.45 * TB, yTT + ct, zAft + ct]))), 20)
        const down = Rp(side, [0, -1, 0]).map((v, i) => v - Rp(side, [0, 0, 0])[i])
        restsOn(`${side}-crosstrees`, `${side}-trestle-trees`, down); allow(`${side}-crosstrees`, `${side}-trestle-trees`, 'let into them'); b.touches(`${side}-crosstrees`, `${side}-trestle-trees`, 'on them')
        const yT0 = yTT + ct, T_T = 0.1, hx = 0.2 * TB, hz0 = z - s / 2 - 0.06, hz1 = zTm + Rtm + 0.05
        const plate = frame(0, (zF + zA) / 2, TB / 2, TF / 2, hx, (hz1 - hz0) / 2, yT0, yT0 + T_T)
        plate.V.forEach(p => { if (Math.abs(Math.abs(p[2] - (zF + zA) / 2) - (hz1 - hz0) / 2) < 1e-9) p[2] += (hz0 + hz1) / 2 - (zF + zA) / 2 })
        put(`${side}-top`, 'wood-raw', R(side, plate), 20)
        restsOn(`${side}-top`, `${side}-crosstrees`, down); allow(`${side}-top`, `${side}-crosstrees`, 'on them'); b.touches(`${side}-top`, `${side}-crosstrees`, 'on them')
        put(`${side}-cap`, 'wood-raw', R(side, boxMesh([-s / 2 - 0.07, yTop, z - s / 2 - 0.07], [s / 2 + 0.07, yTop + 0.4, zTm + Rtm + 0.15])), 20)
        restsOn(`${side}-cap`, `${side}-mast`, down); allow(`${side}-cap`, `${side}-mast`, 'on the masthead'); b.touches(`${side}-cap`, `${side}-mast`, 'on its head')
        const yTmHeel = yTT - th, yTmTop = yTmHeel + S.tm.L, tmh = S.tm.L / 0.9144 * 4 * IN, yTmHounds = yTmTop - tmh, yTmTT = yTmTop - tmh * 8 / 15, sTm = 0.75 * S.tm.D
        const atTm = (yTop + 0.2 - yTmHeel) / (yTmHounds - yTmHeel)
        axes.set(`${side}-topmast`, [[0, yTmHeel, zTm], [0, yTmTop, zTm], side])
        put(`${side}-topmast`, 'wood-raw', R(side, new Mesh().append(spar([0, yTmHeel, zTm], [0, yTmHounds, zTm], S.tm.D, [12, 8, 6][lod], {at: atTm})).append(boxMesh([-sTm / 2, yTmHounds, zTm - sTm / 2], [sTm / 2, yTmTop, zTm + sTm / 2]))), 30)
        imp(`__cap-${side}`, R(side, spar([0, yTmHeel, zTm], [0, yTmHounds, zTm], S.tm.D + 0.02, [12, 8, 6][lod], {at: atTm}))); b.cut(`${side}-cap`, [`__cap-${side}`])
        for (const q of [`${side}-cap`, `${side}-top`, `${side}-crosstrees`, `${side}-trestle-trees`, `${side}-mast`]) { allow(`${side}-topmast`, q, 'boxes only (through the cap and the top)'); b.touches(`${side}-topmast`, q, 'clear') }
        const Rtg = S.tg.D / 2, zTg = zTm + sTm / 2 + Rtg + 0.02, tcw = 0.45 * TB
        const tct = new Mesh().append(boxMesh([-tcw, yTmTT - 0.12, zTm - sTm / 2 - 0.12], [tcw, yTmTT, zTm - sTm / 2]))
            .append(boxMesh([sTm / 2, yTmTT - 0.27, zTm - sTm / 2 - 0.12], [sTm / 2 + 0.1, yTmTT - 0.12, zTg + Rtg + 0.16])).append(boxMesh([-sTm / 2 - 0.1, yTmTT - 0.27, zTm - sTm / 2 - 0.12], [-sTm / 2, yTmTT - 0.12, zTg + Rtg + 0.16]))
        put(`${side}-topmast-trees`, 'wood-raw', R(side, tct), 20)
        allow(`${side}-topmast-trees`, `${side}-topmast`, 'bolted to its hounds'); b.touches(`${side}-topmast-trees`, `${side}-topmast`, 'against its head')
        put(`${side}-topmast-cap`, 'wood-raw', R(side, boxMesh([-sTm / 2 - 0.05, yTmTop, zTm - sTm / 2 - 0.05], [sTm / 2 + 0.05, yTmTop + 0.22, zTg + Rtg + 0.1])), 20)
        restsOn(`${side}-topmast-cap`, `${side}-topmast`, down); allow(`${side}-topmast-cap`, `${side}-topmast`, 'on its head'); b.touches(`${side}-topmast-cap`, `${side}-topmast`, 'on its head')
        const yTgHeel = yTmTT - 0.27, yTgTop = yTgHeel + S.tg.L, atTg = (yTmTop + 0.11 - yTgHeel) / (yTgTop - yTgHeel)
        axes.set(`${side}-topgallant`, [[0, yTgHeel, zTg], [0, yTgTop, zTg], side])
        put(`${side}-topgallant`, 'wood-raw', R(side, spar([0, yTgHeel, zTg], [0, yTgTop, zTg], S.tg.D, [10, 8, 6][lod], {at: atTg, endsTop: 0.6})), 30)
        imp(`__tcap-${side}`, R(side, spar([0, yTgHeel, zTg], [0, yTgTop, zTg], S.tg.D + 0.02, [10, 8, 6][lod], {at: atTg, endsTop: 0.6}))); b.cut(`${side}-topmast-cap`, [`__tcap-${side}`])
        for (const q of [`${side}-topmast-cap`, `${side}-topmast-trees`, `${side}-topmast`]) { allow(`${side}-topgallant`, q, 'boxes only (through the cap)'); b.touches(`${side}-topgallant`, q, 'clear') }
        top[side] = {zTm, Rtm, sTm, yTmHeel, yTmHounds, yTmTT, yTmTop, zTg, Rtg, yTgTop, yTgHeel, TB, TF, zF, zA, yT0: yT0 + T_T, yTT, yTop, tcw, atTm, atTg, down}
    }
    // ======== yards, the mizen's boom and gaff ========
    const ysg = [12, 8, 6][lod], yardAt = {}, furledPose = P.sails === 'furled'

    for (const side of SIDES) {
        const M = mastAt[side], t = top[side], z = M.z
        // the slings (chosen, the brig's spacing scaled); furled: the topsail and topgallant yards lowered onto the caps (the brig's)
        const yy = [M.yTT - 2.6, furledPose ? t.yTop + 0.4 + 0.05 + YARDS[side][1].D / 2 : t.yTmHounds - 0.6, furledPose ? t.yTmTop + 0.22 + 0.05 + YARDS[side][2].D / 2 : t.yTgTop - 1.1]
        const rTm = sparR(SP[side].tm.D, {at: t.atTm}), rTg = sparR(SP[side].tg.D, {at: t.atTg, endsTop: 0.6})
        const zFront = [z + M.R * 0.92 + 0.002, t.zTm + rTm((yy[1] - t.yTmHeel) / (t.yTmHounds - t.yTmHeel)) + 0.002, t.zTg + rTg((yy[2] - t.yTgHeel) / (t.yTgTop - t.yTgHeel)) + 0.002]
        YARDS[side].forEach((y, i) => { const zc = zFront[i] + y.D / 2
            axes.set(y.n, [[-y.L / 2, yy[i], zc], [y.L / 2, yy[i], zc], side])
            put(y.n, 'wood-raw', R(side, spar([-y.L / 2, yy[i], zc], [y.L / 2, yy[i], zc], y.D, ysg, {at: 0.5, ends: 0.6})), 30); yardAt[y.n] = {y: yy[i], z: zc, L: y.L, D: y.D, side}
            const host = [`${side}-mast`, `${side}-topmast`, `${side}-topgallant`][i]
            allow(y.n, host, 'slung at the slings (its parrel round the mast)'); b.touches(y.n, host, 'against the mast') })
    }
    {   const M = mastAt.mizen, yQ = upTop(M.z, 0), jb = Rp('mizen', [0, yQ + 2.0, M.z - M.R - BOOM.D / 2 - 0.01]), jg = Rp('mizen', [0, M.yTT - 3.0, M.z - M.R - GAFF.D / 2 - 0.01])
        const bEnd = add(jb, [0, BOOM.L * Math.sin(4 * Math.PI / 180), -BOOM.L * Math.cos(4 * Math.PI / 180)]), gEnd = add(jg, [0, GAFF.L * Math.sin(35 * Math.PI / 180), -GAFF.L * Math.cos(35 * Math.PI / 180)])
        put('boom', 'wood-raw', spar(jb, bEnd, BOOM.D, ysg, {at: 0.6, ends: 0.75}), 30); put('gaff', 'wood-raw', spar(jg, gEnd, GAFF.D, ysg, {at: 0.2, ends: 0.7}), 30)
        axes.set('boom', [jb, bEnd]); axes.set('gaff', [jg, gEnd])
        for (const n of ['boom', 'gaff']) { allow(n, 'mizen-mast', 'its jaws round the mast'); b.touches(n, 'mizen-mast', 'its jaws against the mast') }
        yardAt.boom = {a: jb, b: bEnd}; yardAt.gaff = {a: jg, b: gEnd}
    }
    // ======== the bowsprit: its heel on a step on the gun deck forward of the foremast, steeved 30° (chosen, the brig's),
    // bedded on the stem's head (the step's height follows); through the forecastle deck; the jib boom on its top ========
    const bs = {}
    {   const M = mastAt.fore, a = BOWSPRIT.steeve * Math.PI / 180, d = [0, Math.sin(a), Math.cos(a)], zH = M.z + M.R + 0.35
        const head = [zm(rabbetZ(HEAD)), ym(HEAD)], yUnder = head[1] - Math.tan(a) * (head[0] - zH) // the underside's line through the head's after top corner
        const q0 = [0, yUnder + BOWSPRIT.D / 2 / Math.cos(a), zH], sp0 = spar(q0, add(q0, mul(d, BOWSPRIT.L)), BOWSPRIT.D, mseg, {at: 0.35, ends: 0.8, endsTop: 0.6})
        const heelLow = Math.min(...sp0.V.filter(v => dot(sub(v, q0), d) < 0.01).map(v => v[1])), yH = yUnder, p0 = add(q0, [0, yH - heelLow, 0]), p1 = add(p0, mul(d, BOWSPRIT.L))
        put('bowsprit', 'wood-raw', spar(p0, p1, BOWSPRIT.D, mseg, {at: 0.35, ends: 0.8, endsTop: 0.6}), 30)
        put('bowsprit-step', 'wood-raw', boxMesh([-0.4, deckTop(zH, 0.4) - 0.1, zH - 0.1], [0.4, yH, zH + 0.9]), 20)
        b.run({op: 'boolean', object: 'bowsprit-step', with: 'deck', operation: 'DIFFERENCE', cutters: 'keep'})
        axes.set('bowsprit', [p0, p1])
        allow('bowsprit-step', 'deck', 'bolted on the deck'); b.touches('bowsprit-step', 'deck', 'on the deck'); allow('bowsprit', 'bowsprit-step', 'its heel on the step'); b.touches('bowsprit', 'bowsprit-step', 'on it'); restsOn('bowsprit', 'bowsprit-step')
        const bed = spar(add(p0, mul(d, -0.5)), add(p1, mul(d, 0.5)), BOWSPRIT.D + 0.004, mseg, {at: 0.35 + 0.5 / BOWSPRIT.L, ends: 0.8, endsTop: 0.6})
        imp('__bed', bed); b.run({op: 'boolean', object: 'stem', with: '__bed', operation: 'DIFFERENCE', cutters: 'keep'}); b.run({op: 'boolean', object: 'forecastle', with: '__bed', operation: 'DIFFERENCE', cutters: 'keep'}); b.run({op: 'delete', object: '__bed'})
        allow('bowsprit', 'stem', 'bedded on the stem\'s head'); b.touches('bowsprit', 'stem', 'on its bed'); allow('bowsprit', 'forecastle', 'through it'); b.touches('bowsprit', 'forecastle', 'through its hole, 2 mm round')
        const up = norm(cross(d, [1, 0, 0])), rJ = JIBBOOM.D / 2
        const j0 = add(add(p0, mul(d, 0.55 * BOWSPRIT.L)), mul(up, BOWSPRIT.D / 2 * 0.95 + rJ + 0.003)), j1 = add(j0, mul(d, JIBBOOM.L))
        put('jib-boom', 'wood-raw', spar(j0, j1, JIBBOOM.D, ysg, {at: 0.3, ends: 0.8, endsTop: 0.6}), 30); axes.set('jib-boom', [j0, j1])
        allow('jib-boom', 'bowsprit', 'lashed along its top'); b.touches('jib-boom', 'bowsprit', 'on its top')
        Object.assign(bs, {p0, p1, d, up, j0, j1})
    }

    // ======== the finish of the hull: rail, wales and the ochre band through the ports, channels, rigging ========
    {   let k0 = 0; while (k0 < K - 1 && (I.some(r => r[k0][1] > outerRows.at(-1)[k0][1] + 1e-4) || I.at(-1)[k0][0] > outerRows.at(-1)[k0][0] - 1e-4)) k0++ // (where the inner skin lies inside the outer at the rim)
        const rim = []; for (let k = k0; k < K; k++) rim.push([outerRows.at(-1)[k], I.at(-1)[k]])
        const xin = pi => lod < 1 ? Math.max(0.02, pi[0] - 2 * IN) : pi[0]
        for (const sd of [1, -1]) { const rings = rim.map(([po, pi]) => [[po[0] + 2 * IN, po[1], po[2]], [...po], [...pi], ...(lod < 1 ? [[xin(pi), pi[1], pi[2]]] : []), [xin(pi), Math.max(po[1], pi[1]) + 5 * IN, pi[2]], [po[0] + 2 * IN, Math.max(po[1], pi[1]) + 5 * IN, po[2]]].map(p => [sd * p[0], p[1], p[2]]))
            put(`rail-${sd > 0 ? 'port' : 'stbd'}`, 'wood-raw', outward(grid(rings, {closed: true, capStart: true, capEnd: true})), 30) }
        const a = rim.at(-1)[1]
        put('taffrail', 'wood-raw', boxMesh([-a[0] + 2 * IN, a[1], a[2]], [a[0] - 2 * IN, a[1] + 5 * IN, a[2] + 0.5 * FT]), 20)
        for (const n of ['rail-port', 'rail-stbd']) { for (const h of ctx.hulls) { allow(n, h, 'on the rim of the planking'); b.touches(n, h, 'on the rim') } restsOn(n, 'hull') }
        allow('taffrail', 'transom', 'on its head'); b.touches('taffrail', 'transom', 'on its head'); allow('taffrail', 'rail-*', 'scarfed to the rails\' ends'); b.touches('taffrail', 'rail-port', 'at its end'); b.touches('taffrail', 'rail-stbd', 'at its end')
        allow('rail-port', 'rail-stbd', 'meeting at the stem'); allow('rail-*', 'stem', 'round the stem\'s head'); b.touches('rail-port', 'stem', 'clear'); b.touches('rail-stbd', 'stem', 'clear'); b.touches('rail-port', 'rail-stbd', 'their ends meet at the stem')
    }
    imp('__outer', outerSolid(outerRows))
    // the main wale 2 ft deep, its top 6 in under the sills, 4 in proud; the ochre band over it to the channel wale, 1/4 in
    // proud, through the ports; the channel wale 8 in deep, 3 in proud, 6 in over the ports' heads (chosen)
    const sillY = z => ym(deckSide(zf(z)) + SILL), headY = z => sillY(z) + F(PORT_H)
    const wMain = F(2.0), wCh = F(8 / 12)
    const yMainTop = z => sillY(z) - F(0.5), yChBot = z => headY(z) + F(0.5)
    const stripZs = ctx.colZ.filter(z => z <= zm(1.5) && z >= zAP + 0.05).filter((_, i, a) => lod < 1 || i % 2 === 0 || i === a.length - 1)
    const band = (name, slot, yOf, w, h) => { const m = new Mesh(); for (const sd of [1, -1]) m.append(skinStrip(outerRows, stripZs, yOf, w, h + 10 * MM, -10 * MM, sd)); put(name, slot, m, 30)
        b.run({op: 'boolean', object: name, with: '__outer', operation: 'DIFFERENCE', cutters: 'keep'}); for (const hh of ctx.hulls) { allow(name, hh, 'made into the planking'); b.touches(name, hh, 'on the planking') } }
    band('wale-main', 'tar', z => yMainTop(z) - wMain / 2, wMain, 4 * IN)
    band('wale-channel', 'tar', z => yChBot(z) + wCh / 2, wCh, 3 * IN)
    band('port-band', 'paint-ochre', z => (yMainTop(z) + yChBot(z)) / 2, F(0.5 + PORT_H + 0.5) - 0.01, 0.25 * IN)
    allow('wale-channel', 'port-band', 'edge to edge'); b.touches('wale-channel', 'port-band', 'edge to edge'); allow('wale-main', 'port-band', 'edge to edge'); b.touches('wale-main', 'port-band', 'edge to edge')
    // ---- the gun ports: cut through the planking and the band, square to the load line (chosen); the lids raised
    {   const cuts = [], lids = {port: new Mesh(), stbd: new Mesh()}
        for (const zq of PORTS) { const z = zm(zq), y0 = sillY(z), y1 = headY(z), hw = F(PORT_W) / 2
            cuts.push(boxMesh([-F(25), y0, z - hw], [F(25), y1, z + hw]))
            // the lid: 3 in thick, 1 in over the port all round, hinged at its head, raised 100° from shut (chosen)
            // (each end of the hinge on the side's own section there: the side curves in plan toward the ends)
            const Lh = F(PORT_H + 2 / 12), T3 = F(3 / 12), wz = hw + F(1 / 12), ph = 100 * Math.PI / 180, off = 0.25 * IN + 0.006 // (6 mm off the band)
            const lidRing = zz => { const yh = headY(zz) + F(1 / 12), p = atHeight(sectionAt(outerRows, zz), yh), tU = [-p.ny, p.nx], n2 = [p.nx, p.ny]
                const dn = [-tU[0] * Math.cos(ph) + n2[0] * Math.sin(ph), -tU[1] * Math.cos(ph) + n2[1] * Math.sin(ph)], th3 = [-n2[0] * Math.cos(ph) - tU[0] * Math.sin(ph), -n2[1] * Math.cos(ph) - tU[1] * Math.sin(ph)] // along the lid from the hinge; its thickness (the shut lid's inward thickness turned outward-down)
                const h0 = [p.x + p.nx * off, yh + p.ny * off]; return [[0, 0], [Lh, 0], [Lh, T3], [0, T3]].map(([u, v]) => [h0[0] + dn[0] * u + th3[0] * v, h0[1] + dn[1] * u + th3[1] * v, zz]) }
            const rs = [lidRing(z - wz), lidRing(z), lidRing(z + wz)]
            for (const sd of [1, -1]) lids[sd > 0 ? 'port' : 'stbd'].append(outward(grid(rs.map(r => r.map(([x, y, zz]) => [sd * x, y, zz])), {closed: true, capStart: true, capEnd: true}))) }
        const cm = new Mesh(); cuts.forEach(c => cm.append(c)); imp('__ports', cm)
        for (const n of [...ctx.hulls, 'port-band']) b.run({op: 'boolean', object: n, with: '__ports', operation: 'DIFFERENCE', cutters: 'keep'})
        b.run({op: 'delete', object: '__ports'})
        if (lod < 2) for (const S of ['port', 'stbd']) { put(`port-lids-${S}`, 'tar', lids[S], 20); for (const hh of ctx.hulls) { allow(`port-lids-${S}`, hh, 'hung at the port\'s head'); b.touches(`port-lids-${S}`, hh, 'clear of the side') } allow(`port-lids-${S}`, 'port-band', 'boxes only'); b.touches(`port-lids-${S}`, 'port-band', 'clear'); allow(`port-lids-${S}`, 'wale-channel', 'boxes only'); b.touches(`port-lids-${S}`, 'wale-channel', 'clear') }
        const p0 = PORTS.map(zq => ({z: zm(zq), y0: sillY(zm(zq)), y1: headY(zm(zq))}))
        b.verify(`gun ports: ${PORTS.length} a side, sills 7'8" over the load line at dead-flat (Steel), 2'9" x 2'8" (chosen)`, [], () => { const y = W([0, ym(deckSide(t0.z) + SILL), zm(t0.z)])[1]; return {got: `sill at dead-flat ${(y / FT).toFixed(3)} ft over the water; ${p0.length} ports`, want: '7.667 ft ±0.01', ok: Math.abs(y / FT - 7.667) <= 0.01} })
    }
    // ---- channels on the channel wale abreast each mast (the fore and main 2 ft out, the mizen 1'6"), the backstays on their
    // after ends (chosen)
    const yChTop = z => yChBot(z) + wCh, CT = 0.14, chan = {}
    const xAt = z => atHeight(sectionAt(outerRows, z), yChTop(z)).x
    for (const side of SIDES) {
        const zs0 = SP[side].z - 1.5, zs1 = SP[side].z + (side === 'mizen' ? 8 : 10), CW = F(side === 'mizen' ? 1.5 : 2.0), nC = [8, 4, 3][lod], rings = []
        for (let i = 0; i <= nC; i++) { const z = zm(zs0 + (zs1 - zs0) * i / nC); rings.push({z, x: xAt(z), y: yChTop(z)}) }
        for (const sd of [1, -1]) { const nm = `channel-${side}-${sd > 0 ? 'port' : 'stbd'}`
            put(nm, 'wood-raw', outward(grid(rings.map(({z, x, y}) => [[sd * (x - 0.06), y, z], [sd * (x + CW), y, z], [sd * (x + CW), y + CT, z], [sd * (x - 0.06), y + CT, z]]), {closed: true, capStart: true, capEnd: true})), 20)
            for (const c of ['__outer', 'wale-channel']) b.run({op: 'boolean', object: nm, with: c, operation: 'DIFFERENCE', cutters: 'keep'})
            for (const hh of ctx.hulls) { allow(nm, hh, 'bolted through the side'); b.touches(nm, hh, 'its inner edge on the side') }
            allow(nm, 'wale-channel', 'on its top edge'); b.touches(nm, 'wale-channel', 'on it') }
        // the backstay stool: a board 7 ft long on the channel wale abaft the channel (chosen), so the backstays lead clear of the top
        const st0 = SP[side].z + {fore: 18, main: 30, mizen: 14}[side], nS = [3, 1, 1][lod], rs = []; for (let i = 0; i <= nS; i++) { const z = zm(st0 + 7 * i / nS); rs.push({z, x: xAt(z), y: yChTop(z)}) }
        for (const sd of [1, -1]) { const nm = `stool-${side}-${sd > 0 ? 'port' : 'stbd'}`
            put(nm, 'wood-raw', outward(grid(rs.map(({z, x, y}) => [[sd * (x - 0.06), y, z], [sd * (x + CW), y, z], [sd * (x + CW), y + CT, z], [sd * (x - 0.06), y + CT, z]]), {closed: true, capStart: true, capEnd: true})), 20)
            for (const c of ['__outer', 'wale-channel']) b.run({op: 'boolean', object: nm, with: c, operation: 'DIFFERENCE', cutters: 'keep'})
            for (const hh of ctx.hulls) { allow(nm, hh, 'bolted through the side'); b.touches(nm, hh, 'its inner edge on the side') }
            allow(nm, 'wale-channel', 'on its top edge'); b.touches(nm, 'wale-channel', 'on it') }
        chan[side] = {zs0, zs1, CW, st0}
    }
    const deadeye = c => lathe(sub(c, [0.08, 0, 0]), add(c, [0.08, 0, 0]), lod < 1 ? [[0, DEADEYE / 2 * 0.85], [0.25, DEADEYE / 2], [0.75, DEADEYE / 2], [1, DEADEYE / 2 * 0.85]] : [[0, DEADEYE / 2], [1, DEADEYE / 2]], [12, 6, 5][lod])
    const ropeGroup = (name, slot, paths, d, sides) => { const m = new Mesh(); for (const p of paths) m.append(rope(p, d, sides)); return put(name, slot, m, 60) }
    const fan = [6, 4, 3][lod], rig = {}
    for (const side of SIDES) {
        const M = mastAt[side], t = top[side], C = chan[side], nSh = NSH[side], nBk = 3, sc = side === 'mizen' ? 0.8 : 1
        for (const sd of [1, -1]) {
            const S = sd > 0 ? 'port' : 'stbd', dl = new Mesh(), de = new Mesh(), cp = new Mesh(), shrouds = [], back = []
            for (let k = 0; k < nSh + nBk; k++) {
                const zfk = k < nSh ? C.zs0 + 0.8 + (C.zs1 - C.zs0 - 1.6) * k / (nSh - 1) : C.st0 + 0.8 + 2.7 * (k - nSh), z = zm(zfk), x = xAt(z) + F(side === 'mizen' ? 1.5 : 2.0) - 0.18, yC = yChTop(z) + CT
                const lower = [sd * x, yC + DEADEYE / 2 + 0.005, z], upper = [sd * x, yC + DEADEYE / 2 + 0.005 + 0.6, z]
                de.append(deadeye(lower)).append(deadeye(upper))
                dl.append(rope([add(lower, [0, DEADEYE / 2, 0]), add(upper, [0, -DEADEYE / 2, 0])], 0.03, 4, 1e-3))
                const yLow = yChBot(z) - 0.05, pL = atHeight(sectionAt(outerRows, z), yLow)
                cp.append(prism([[-0.05, 0], [0.05, 0], [0.05, 0.025], [-0.05, 0.025]], [sd * x, yC - 0.001, z], [0, 0, 1], [sd, 0, 0], [sd * (pL.x + 0.03 - x), yLow - yC, 0]))
                const dR = (k < nSh ? ROPE.shroud : ROPE.backstay) * sc, foot = add(upper, [0, DEADEYE / 2 + dR / 2 + 0.005, 0])
                if (k < nSh) shrouds.push([Rp(side, [sd * (M.s / 2 + dR / 2 + 0.005), M.yTT - 0.6 - 0.07 * k, M.z - 0.07 * (k - (nSh - 1) / 2)]), foot])
                else { const tk = k - nSh; back.push([tk < 2 ? Rp(side, [sd * (t.sTm / 2 + ROPE.tmShroud * sc + dR / 2 + 0.01), t.yTmTT - 1.0 - 0.08 * tk, t.zTm - 0.15]) /* outside the topmast shrouds' eyes */ : Rp(side, [sd * (t.Rtg + dR / 2 + 0.005), t.yTgTop - 1.1, t.zTg - 0.04]), foot]) }
            }
            put(`deadeyes-${side}-${S}`, 'wood-raw', de, 30); if (lod < 2) put(`chain-plates-${side}-${S}`, 'steel-dark', cp, 20); if (lod === 0) put(`lanyards-${side}-${S}`, 'rope-tarred', dl, 60)
            ropeGroup(`shrouds-${side}-${S}`, 'rope-tarred', shrouds, ROPE.shroud * sc, fan)
            ropeGroup(`backstays-${side}-${S}`, 'rope-tarred', back, ROPE.backstay * sc, fan)
            rig[`${side}-${S}`] = {shrouds}
            if (lod === 0) allow(`deadeyes-${side}-${S}`, `lanyards-${side}-${S}`, 'the lanyards rove through them')
            if (lod < 2) { for (const ch of [`channel-${side}-${S}`, `stool-${side}-${S}`]) {
                b.run({op: 'boolean', object: ch, with: `chain-plates-${side}-${S}`, operation: 'DIFFERENCE', cutters: 'keep'}); allow(`chain-plates-${side}-${S}`, ch, 'through its edge'); b.touches(`chain-plates-${side}-${S}`, ch, 'in its notches') }
                allow(`chain-plates-${side}-${S}`, `deadeyes-${side}-${S}`, 'strapped round the lower deadeye')
                for (const hh of ctx.hulls) { allow(`chain-plates-${side}-${S}`, hh, 'bolted to the side'); b.touches(`chain-plates-${side}-${S}`, hh, 'on the side') }
                allow(`chain-plates-${side}-${S}`, 'wale-channel', 'over the wale') }
            allow(`shrouds-${side}-${S}`, `${side}-trestle-trees`, 'over the trestle trees'); allow(`shrouds-${side}-${S}`, `${side}-mast`, 'their eyes round the masthead')
            allow(`backstays-${side}-${S}`, `${side}-topmast`, 'their eyes round the topmast head'); allow(`backstays-${side}-${S}`, `${side}-topmast-trees`, 'over the trees'); allow(`backstays-${side}-${S}`, `${side}-topgallant`, 'its eye round the topgallant')
            b.touches(`deadeyes-${side}-${S}`, `channel-${side}-${S}`, 'the lower deadeyes over the channel\'s edge'); b.touches(`deadeyes-${side}-${S}`, `stool-${side}-${S}`, 'over the stool\'s edge')
            allow(`backstays-${side}-${S}`, `topmast-shrouds-${side}`, 'their eyes over the shrouds\' eyes at the topmast head')
            // (the mizen's stool can go no further aft than the after perpendicular: its topmast backstays bear on the top's after rim)
            if (side === 'mizen') { allow(`backstays-${side}-${S}`, `${side}-top`, 'bearing on the top\'s after rim'); allow(`backstays-${side}-${S}`, `futtocks-${side}`, 'crossing at the top\'s rim') }
            if (lod === 0) { const lines = [], y0 = shrouds[0][1][1] + 0.8, y1 = shrouds[0][0][1] - 1.4
                for (let y = y0; y <= y1; y += 15 * IN) lines.push(shrouds.map(([h, f]) => add(lerp(f, h, (y - f[1]) / (h[1] - f[1])), [sd * (ROPE.shroud * sc / 2 + ROPE.ratline / 2 - 0.005), 0, 0])))
                ropeGroup(`ratlines-${side}-${S}`, 'rope-tarred', lines, ROPE.ratline, 3); allow(`ratlines-${side}-${S}`, `shrouds-${side}-${S}`, 'seized to the shrouds (clove hitches)') }
        }
        const tms = [], fut = [], tgs = []
        for (const sd of [1, -1]) for (let k = 0; k < 4; k++) {
            tms.push([Rp(side, [sd * (t.sTm / 2 + ROPE.tmShroud * sc / 2 + 0.005), t.yTmTT - 0.4 - 0.07 * k, t.zTm - 0.06 * k]), Rp(side, [sd * (t.TB / 2 - 0.08), t.yT0 + ROPE.tmShroud * sc / 2 + 0.005, t.zF - 0.6 - (t.TF - 1.2) / 3 * k])])
            fut.push([Rp(side, [sd * (t.TB / 2 - 0.08), t.yT0 - 0.1 - ROPE.futtock * sc / 2 - 0.005, t.zF - 0.6 - (t.TF - 1.2) / 3 * k]), Rp(side, [sd * (M.R + ROPE.futtock * sc / 2 + 0.015), M.yTT - 2.2 - 0.07 * k, M.z - 0.08 * k])])
        }
        for (const sd of [1, -1]) for (let k = 0; k < 2; k++) tgs.push([Rp(side, [sd * (t.Rtg + ROPE.tgShroud / 2 + 0.005), t.yTgTop - 0.6 - 0.06 * k, t.zTg - 0.03 * k]), Rp(side, [sd * (t.tcw - 0.04), t.yTmTT + ROPE.tgShroud / 2 + 0.005, t.zTm - 0.08 * k])])
        ropeGroup(`topmast-shrouds-${side}`, 'rope-tarred', tms, ROPE.tmShroud * sc, fan); ropeGroup(`futtocks-${side}`, 'rope-tarred', fut, ROPE.futtock * sc, fan)
        ropeGroup(`topgallant-shrouds-${side}`, 'rope-tarred', tgs, ROPE.tgShroud, fan)
        allow(`topmast-shrouds-${side}`, `${side}-topmast-trees`, 'over the topmast\'s trestle trees'); allow(`topmast-shrouds-${side}`, `${side}-topmast`, 'their eyes round its head')
        allow(`futtocks-${side}`, `shrouds-${side}-port`, 'seized to the lower shrouds at the futtock stave'); allow(`futtocks-${side}`, `shrouds-${side}-stbd`, 'seized to the lower shrouds')
        allow(`topgallant-shrouds-${side}`, `${side}-topgallant`, 'their eyes round its head')
    }
    // ---- stays: the fore stays to the bowsprit and jib boom; the main's to the foremast, its top and topmast head; the
    // mizen's to the mainmast over the quarterdeck, the main top and the main topmast head
    {   const Mf = mastAt.fore, Mm = mastAt.main, Mz = mastAt.mizen, tf = top.fore, tmn = top.main, tz = top.mizen
        const bsR = sparR(BOWSPRIT.D, {at: 0.35, ends: 0.8, endsTop: 0.6}), jbR = sparR(JIBBOOM.D, {at: 0.3, ends: 0.8, endsTop: 0.6})
        const onSpar = (p0, L_, rf, s_, d, sign = 1) => add(add(p0, mul(bs.d, s_ * L_)), mul(bs.up, sign * (rf(s_) + d / 2 + 0.005)))
        const foreStays = [
            [Rp('fore', [0, Mf.yTT - 0.55, Mf.z + Mf.s / 2 + ROPE.stay / 2 + 0.005]), onSpar(bs.p0, BOWSPRIT.L, bsR, 0.4, ROPE.stay), ROPE.stay],
            [Rp('fore', [0, tf.yTmTT - 0.42, tf.zTm + tf.sTm / 2 + ROPE.tmStay / 2 + 0.005]), add(add(bs.p0, mul(bs.d, 0.97 * BOWSPRIT.L)), [bsR(0.97) + ROPE.tmStay / 2 + 0.005, 0, 0]), ROPE.tmStay],
            [Rp('fore', [0, tf.yTgTop - 0.55, tf.zTg + tf.Rtg * 0.8 + ROPE.tgStay / 2 + 0.005]), onSpar(bs.j0, JIBBOOM.L, jbR, 0.97, ROPE.tgStay), ROPE.tgStay]]
        const aftStays = (ms, M, t, fs, Mf_, tf_, yLow) => [
            [Rp(ms, [0, M.yTT - 0.55, M.z + M.s / 2 + ROPE.stay / 2 + 0.005]), Rp(fs, [0, yLow, Mf_.z - Mf_.R * 0.95 - ROPE.stay / 2 - 0.005]), ROPE.stay],
            [Rp(ms, [0, t.yTmTT - 0.42, t.zTm + t.sTm / 2 + ROPE.tmStay / 2 + 0.005]), Rp(fs, [0, Mf_.yTT + 0.5, Mf_.z - Mf_.s / 2 - ROPE.tmStay / 2 - 0.005]), ROPE.tmStay],
            [Rp(ms, [0, t.yTgTop - 0.55, t.zTg + t.Rtg * 0.8 + ROPE.tgStay / 2 + 0.005]), Rp(fs, [0, tf_.yTmTT - 0.45, tf_.zTm - tf_.sTm / 2 - ROPE.tgStay / 2 - 0.005]), ROPE.tgStay]]
        const mainStays = aftStays('main', Mm, tmn, 'fore', Mf, tf, upTop(Mf.z, 0) + 1.8), mizStays = aftStays('mizen', Mz, tz, 'main', Mm, tmn, upTop(Mm.z, 0) + 2.5).map(([a, c, d]) => [a, c, d * 0.8])
        for (const [n, st] of [['stays-fore', foreStays], ['stays-main', mainStays], ['stays-mizen', mizStays]]) { const m = new Mesh(); for (const [a, c, d] of st) m.append(rope([a, c], d, fan)); put(n, 'rope-tarred', m, 60) }
        rig.staysFore = foreStays
        const yBob = 0.6, zq0 = stemFore.find(([, y]) => y > dwlAt(0) + yBob / FT), zBob = zm(zq0[0]) + ROPE.bobstay / 2 + 0.005
        const br = new Mesh().append(rope([onSpar(bs.p0, BOWSPRIT.L, bsR, 0.55, ROPE.bobstay, -1), [0, ym(zq0[1]), zBob]], ROPE.bobstay, fan))
        for (const sd of [1, -1]) { const zq = zm(4.0), yq = yChBot(zq) + wCh / 2, pq = atHeight(sectionAt(outerRows, zq), yq), c = add(bs.p0, mul(bs.d, 0.5 * BOWSPRIT.L)), off = 3 * IN + ROPE.bsShroud / 2 + 0.03
            br.append(rope([add(c, [sd * (bsR(0.5) + ROPE.bsShroud / 2 + 0.005), 0, 0]), [sd * (pq.x + pq.nx * off), yq + pq.ny * off, zq]], ROPE.bsShroud, fan)) }
        put('bowsprit-rigging', 'rope-tarred', br, 60)
        allow('bowsprit-rigging', 'knee-of-head', 'the bobstay through the knee'); allow('bowsprit-rigging', 'stem', 'boxes only'); b.touches('bowsprit-rigging', 'stem', 'clear')
    }

    // ======== guns: 13 a side at the ports, run out (the carriage's front 0.5 m inside the planking, chosen: the frames'
    // thickness the shell leaves out), squared to the deck under them; LOD 2: the muzzles only ========
    const CF = cannonFrame(lod), guns = []
    PORTS.forEach((zq, i) => { for (const sd of [1, -1]) {
        const z = zm(zq), yAx = (sillY(z) + headY(z)) / 2, xIn = innerHB(z, ym(deckSide(zq)) + 0.5), xo = xIn - 0.5 - CF.zFront, gn = `gun-${sd > 0 ? 'p' : 's'}${i}`
        if (lod < 2) {
            // squared to the deck under its trucks: the plane through three of their feet on the deck as laid (the slab's grid),
            // the fourth clear over it; about z by its athwart slope, about x by its fore-and-aft slope and the trim
            const feet = ['truck-fore-l', 'truck-fore-r', 'truck-rear-l', 'truck-rear-r'].map(n => { const lb = CF.bb[n], lx = (lb[0][0] + lb[1][0]) / 2, lz = (lb[0][2] + lb[1][2]) / 2
                const X = sd * (xo + lz), Z = z - sd * lx; return {n, X, Z, Y: deckLin(Z, Math.abs(X))} })
            const plane = q => { const [A, B_, C] = q, u = [B_.X - A.X, B_.Y - A.Y, B_.Z - A.Z], v = [C.X - A.X, C.Y - A.Y, C.Z - A.Z], nrm = cross(u, v); return {bx: -nrm[0] / nrm[1], bz: -nrm[2] / nrm[1], y0: A.Y + (-nrm[0] / nrm[1]) * (sd * xo - A.X) + (-nrm[2] / nrm[1]) * (z - A.Z)} }
            const cand = [0, 1, 2, 3].map(k => { const q = feet.filter((_, j) => j !== k), pl = plane(q), o4 = feet[k]; return {k, pl, gap: pl.y0 + pl.bx * (o4.X - sd * xo) + pl.bz * (o4.Z - z) - o4.Y} }).filter(c => c.gap >= 0).sort((p_, q_) => p_.gap - q_.gap)[0]
            const pivot = W([sd * xo, cand.pl.y0 + 0.0003, z]), ca = Math.atan(cand.pl.bx), fa = Math.atan(cand.pl.bz) // (0.3 mm over the plane: the turns' rounding)
            const objs = b.place(cannon18, gn, {rotY: sd > 0 ? 1 : -1, move: pivot, params: {pounds: 18, length: 20}})
            b.run({op: 'transform', object: objs, angle: ca, axis: 'z', pivot})
            b.run({op: 'transform', object: objs, angle: -(fa + TRIM), axis: 'x', pivot})
            for (const n of objs) b.run({op: 'applyTransform', object: n})
            guns.push({gn, sd, objs, z, xo, rest: feet.filter((_, j) => j !== cand.k).map(f => f.n)})
            allow(`${gn}/*`, 'deck', 'on the deck'); for (const tr of ['truck-fore-l', 'truck-fore-r', 'truck-rear-l', 'truck-rear-r']) b.touches(`${gn}/${tr}`, 'deck', 'on the deck')
            for (const q of [...ctx.hulls, 'port-band']) { allow(`${gn}/gun`, q, 'through its port'); b.touches(`${gn}/gun`, q, 'clear in the port') }
            for (const n of objs) { const lb = CF.bb[n.slice(gn.length + 1)]; if (!lb) continue // its own box, turned as placed (the tilts' few cm padded)
                const cs = []; for (const X of [lb[0][0], lb[1][0]]) for (const Yv of [lb[0][1], lb[1][1]]) for (const Z of [lb[0][2], lb[1][2]]) cs.push(add(pivot, sd > 0 ? [Z, Yv, -X] : [-Z, Yv, X]))
                const bb = bbOf(cs); BB.set(n, [bb[0].map(v => v - 0.08), bb[1].map(v => v + 0.08)]) }
        } else {
            const m = lathe([sd * (xo + CF.zMuzzle - 1.2), yAx, z], [sd * (xo + CF.zMuzzle), yAx, z], [[0, CF.rMuzzle * 0.8], [0.9, CF.rMuzzle * 0.8], [0.9, CF.rMuzzle], [1, CF.rMuzzle]], 6)
            put(`muzzle-${gn}`, 'steel-dark', m, 40); guns.push({gn: `muzzle-${gn}`, sd, z, xo})
            for (const q of [...ctx.hulls, 'port-band']) { allow(`muzzle-${gn}`, q, 'through its port'); b.touches(`muzzle-${gn}`, q, 'clear in the port') }
            allow(`muzzle-${gn}`, 'deck', 'boxes only'); b.touches(`muzzle-${gn}`, 'deck', 'clear')
        }
    } })
    if (lod < 2) for (const g of guns) for (const tr of g.rest) restsOn(`${g.gn}/${tr}`, 'deck')

    // ======== sails (set) or furled bundles ========
    const furled = P.sails === 'furled', nu = [24, 12, 6][lod], nv = [16, 8, 4][lod], ST = 4 * MM, sails = []
    const squareSail = (name, head, foot, mastSide) => {
        const H = yardAt[head], hw = H.L / 2 * 0.86
        const A = Rp(mastSide, [hw, H.y - H.D / 2 - 0.002, H.z]), B = Rp(mastSide, [-hw, H.y - H.D / 2 - 0.002, H.z])
        let C, D
        if (foot) { const Fy = yardAt[foot], fw = Fy.L / 2 * 0.9; D = Rp(Fy.side, [fw, Fy.y + Fy.D / 2 + 0.002, Fy.z]); C = Rp(Fy.side, [-fw, Fy.y + Fy.D / 2 + 0.002, Fy.z]) }
        else { const M = mastAt[mastSide], yF = Math.max(M.yDeck + F(TWEEN) + 2.2, ym(railY(zf(M.z))) + 1.0), fw = H.L / 2 * 0.95; D = [fw, yF, A[2] + 0.7]; C = [-fw, yF, A[2] + 0.7] }
        const Hh = A[1] - D[1], above = foot ? (foot === YARDS[mastSide][0].n ? mastAt[mastSide].yTT + mastAt[mastSide].dy + 0.25 : top[mastSide].yTmTT + mastAt[mastSide].dy) + 0.5 : null
        const roach = foot ? above - D[1] : 0, Hc = u => Hh - roach * Math.sin(Math.PI * u), fwd = foot ? 0.6 : 0
        const s = sail([A, B, C, D], nu, nv, [0, 0, 1], (u, v) => 0.10 * Hc(u) * 4 * v * (1 - v) * (0.75 + u * (1 - u)), ST, (u, v) => [0, roach * v * Math.sin(Math.PI * u), fwd * v * Math.sin(Math.PI * u)])
        put(name, 'fabric-b', s.mesh, 50); sails.push({name, front: s.front, kind: 'square'})
        allow(name, head, 'bent to the yard'); b.touches(name, head, 'its head under the yard'); if (foot) { allow(name, foot, 'its foot on the yard below'); b.touches(name, foot, 'its foot over the yard') }
    }
    const foreAft = (name, corners, side, draftAt) => {
        const chord = Math.hypot(...sub(corners[2], corners[3])), f = u => u <= draftAt ? Math.sin(Math.PI / 2 * u / draftAt) : Math.cos(Math.PI / 2 * (u - draftAt) / (1 - draftAt))
        let nrm = norm(cross(sub(corners[2], corners[3]), sub(corners[0], corners[3]))); if (dot(nrm, side) < 0) nrm = mul(nrm, -1)
        const s = sail(corners, nu, nv, nrm, (u, v) => 0.10 * chord * f(u) * (0.6 + 0.4 * v), ST)
        put(name, 'fabric-b', s.mesh, 50); sails.push({name, front: s.front, kind: 'fore-and-aft'}) }
    if (!furled) {
        for (const side of ['fore', 'main']) { const [c, t, g] = YARDS[side].map(y => y.n); squareSail(`sail-${side}-course`, c, null, side); squareSail(`sail-${side}-topsail`, t, c, side); squareSail(`sail-${side}-topgallant`, g, t, side) }
        { const [c, t, g] = YARDS.mizen.map(y => y.n); squareSail('sail-mizen-topsail', t, c, 'mizen'); squareSail('sail-mizen-topgallant', g, t, 'mizen') }
        {   const g = yardAt.gaff, bm = yardAt.boom, off = (p, q, s) => add(p, mul(norm(sub(q, p)), s))
            const A = add(off(g.a, g.b, 0.3), [0, -GAFF.D / 2 - 0.005, 0]), B = add(off(g.b, g.a, 0.25), [0, -GAFF.D / 2 - 0.005, 0]), C = add(off(bm.b, bm.a, 0.4), [0, BOOM.D / 2 + 0.005, 0]), D = add(off(bm.a, bm.b, 0.3), [0, BOOM.D / 2 + 0.005, 0])
            foreAft('sail-driver', [A, B, C, D], [-1, 0, 0], 0.45)
            allow('sail-driver', 'gaff', 'laced to the gaff'); b.touches('sail-driver', 'gaff', 'under it'); allow('sail-driver', 'boom', 'laced to the boom'); b.touches('sail-driver', 'boom', 'over it') }
        for (const [name, st, s0, s1] of [['sail-fore-staysail', rig.staysFore[1], 0.05, 0.42], ['sail-jib', rig.staysFore[2], 0.05, 0.40]]) {
            const [top_, low, dStay] = st, tack = lerp(low, top_, s0), head = lerp(low, top_, s1), perp = norm(cross([1, 0, 0], norm(sub(top_, low))))
            const off = p => add(p, mul(perp, -(dStay / 2 + 0.008)))
            const clew = add(lerp(tack, [0, upTop(mastAt.fore.z, 0) + 2.0, mastAt.fore.z + 6.0], 0.55), [name === 'sail-jib' ? -2.0 : -0.7, 1.0, 0])
            const headB = add(off(head), mul(norm(sub(clew, off(head))), 0.35))
            foreAft(name, [off(head), headB, clew, off(tack)], [-1, 0, 0], 0.45)
            allow(name, 'stays-fore', 'hanked to its stay'); b.touches(name, 'stays-fore', 'its luff along the stay') }
    } else {
        const bundle = (name, a, c, r) => { put(name, 'fabric-b', lathe(a, c, [[0, r * 0.5], [0.08, r], [0.92, r], [1, r * 0.5]], [12, 8, 6][lod]), 50); sails.push({name, kind: 'furled'}) }
        const fy = [['sail-fore-course', 'yard-fore'], ['sail-fore-topsail', 'yard-fore-topsail'], ['sail-fore-topgallant', 'yard-fore-topgallant'], ['sail-main-course', 'yard-main'], ['sail-main-topsail', 'yard-main-topsail'], ['sail-main-topgallant', 'yard-main-topgallant'], ['sail-mizen-topsail', 'yard-mizen-topsail'], ['sail-mizen-topgallant', 'yard-mizen-topgallant']]
        for (const [name, y] of fy) { const Yd = yardAt[y], r = Math.min(0.28, Yd.D * 0.9), hw = Yd.L / 2 * 0.8, dz = r - Yd.D / 2 + 0.004, dyy = Math.sqrt(Math.max(0, (Yd.D / 2 + r + 0.004) ** 2 - dz * dz))
            bundle(name, Rp(Yd.side, [-hw, Yd.y + dyy, Yd.z + dz]), Rp(Yd.side, [hw, Yd.y + dyy, Yd.z + dz]), r); allow(name, y, 'furled on the yard'); b.touches(name, y, 'on its top') }
        const bm = yardAt.boom, n0 = norm(sub(bm.b, bm.a))
        bundle('sail-driver', add(add(bm.a, mul(n0, 0.5)), [0, BOOM.D / 2 + 0.25 + 0.004, 0]), add(add(bm.b, mul(n0, -0.6)), [0, BOOM.D / 2 + 0.25 + 0.004, 0]), 0.25); allow('sail-driver', 'boom', 'furled on it'); b.touches('sail-driver', 'boom', 'on its top')
        const jbR2 = sparR(JIBBOOM.D, {at: 0.3, ends: 0.8, endsTop: 0.6}), rH = 0.16
        bundle('sail-headsails', add(add(bs.j0, mul(bs.d, 0.4)), mul(bs.up, Math.max(jbR2(0), jbR2(0.4 / JIBBOOM.L), jbR2(5 / JIBBOOM.L), JIBBOOM.D / 2) + rH + 0.004)), add(add(bs.j0, mul(bs.d, 5)), mul(bs.up, JIBBOOM.D / 2 + rH + 0.004)), rH); allow('sail-headsails', 'jib-boom', 'stowed on it'); b.touches('sail-headsails', 'jib-boom', 'on its top')
    }

    // ======== deck gear: the capstan, main hatch, pumps, galley stack ========
    {   const zC = zm(SP.main.z + 21), yC = deckTop(zC, 0) // the main jeer capstan 21 ft abaft the mainmast (Steel), its barrel 1'10¼" (Steel), the drumhead chosen
        put('capstan', 'wood-raw', lathe([0, yC - 0.3, zC], [0, yC + 1.05, zC], [[0, 0.33], [0.22, 0.33], [0.24, F(1.0104) / 2], [0.8, F(1.0104) / 2 * 0.85], [0.82, 0.55], [1, 0.55]], [16, 10, 8][lod]), 30)
        imp('__hole-cap', lathe([0, yC - 0.5, zC], [0, yC + 0.5, zC], [[0, 0.34], [1, 0.34]], [16, 10, 8][lod])); b.cut('deck', ['__hole-cap'])
        allow('capstan', 'deck', 'its spindle through the deck (its hole 10 mm round)'); b.touches('capstan', 'deck', 'clear in its hole')
        const hz0 = zm(52), hz1 = zm(44), hw = 1.5, hy0 = deckTop((hz0 + hz1) / 2, hw) - 0.04, hy1 = deckTop((hz0 + hz1) / 2, 0) + 0.35, tt = 4 * IN
        put('hatch-main-coaming', 'wood-raw', frame(0, (hz0 + hz1) / 2, hw, (hz1 - hz0) / 2, hw - tt, (hz1 - hz0) / 2 - tt, hy0 - 0.06, hy1), 20)
        b.run({op: 'boolean', object: 'hatch-main-coaming', with: 'deck', operation: 'DIFFERENCE', cutters: 'keep'}); restsOn('hatch-main-coaming', 'deck')
        put('hatch-main-grating', 'wood-raw', boxMesh([-hw + 0.01, hy1, hz0 + 0.01], [hw - 0.01, hy1 + 0.06, hz1 - 0.01]), 20)
        allow('hatch-main-coaming', 'deck', 'on the deck (its feet in the camber)'); b.touches('hatch-main-coaming', 'deck', 'on the deck'); restsOn('hatch-main-grating', 'hatch-main-coaming'); allow('hatch-main-grating', 'hatch-main-coaming', 'on it'); b.touches('hatch-main-grating', 'hatch-main-coaming', 'on it')
        for (const sd of [1, -1]) { const zP = zm(SP.main.z + 3.5), yP = deckTop(zP, 0.9), nm = `pump-${sd > 0 ? 'port' : 'stbd'}`
            put(nm, 'wood-raw', lathe([sd * 0.9, yP - 0.3, zP], [sd * 0.9, yP + 1.0, zP], [[0, 0.17], [1, 0.15]], [12, 8, 6][lod]), 30)
            imp(`__hole-${nm}`, lathe([sd * 0.9, yP - 0.5, zP], [sd * 0.9, yP + 0.5, zP], [[0, 0.18], [1, 0.18]], [12, 8, 6][lod])); b.cut('deck', [`__hole-${nm}`])
            allow(nm, 'deck', 'through the deck to the well (its hole 10 mm round)'); b.touches(nm, 'deck', 'clear in its hole') }
        {   const zG = zm(24), yG = upTop(zG, 1.2)
            put('galley-stack', 'steel-dark', lathe([1.2, yG - 0.3, zG], [1.2, yG + 1.2, zG], [[0, 0.15], [0.92, 0.15], [0.93, 0.21], [1, 0.21]], [12, 8, 6][lod]), 30)
            imp('__hole-stack', lathe([1.2, yG - 0.5, zG], [1.2, yG + 0.5, zG], [[0, 0.16], [1, 0.16]], [12, 8, 6][lod])); b.cut('forecastle', ['__hole-stack'])
            allow('galley-stack', 'forecastle', 'through the forecastle deck (its hole 10 mm round)'); b.touches('galley-stack', 'forecastle', 'clear in its hole') }
    }
    // ======== the rudder, its stock and the tiller (under the quarterdeck) ========
    {   const zAx = zm(LBP + POST_M) - 0.002 - F(0.6)
        const yb = ym(-KEEL_D - FALSE_KEEL) + 0.03, yt = ym(YW - 0.3), wB = F(5.0), wT = F(2.6)
        const half = y => F(0.32 + 0.18 * (y - yb) / (yt - yb))
        const rings = []; for (let i = 0; i <= 6; i++) { const y = yb + (yt - yb) * i / 6, w = wB + (wT - wB) * i / 6, h = half(y); rings.push([[h, y, zAx], [h, y, zAx - w], [-h, y, zAx - w], [-h, y, zAx]]) }
        const yTill = ym(deckSide(LBP)) + 1.1
        put('rudder', 'wood-raw', new Mesh().append(outward(grid(rings, {closed: true, capStart: true, capEnd: true}))).append(lathe([0, yb, zAx], [0, yt, zAx], [[0, F(0.35)], [1, F(0.55)]], [12, 8, 6][lod])), 20)
        put('rudder-stock', 'wood-raw', lathe([0, yt - 0.4, zAx], [0, yTill + 0.2, zAx], [[0, F(0.5)], [1, F(0.45)]], [12, 8, 6][lod]), 30)
        put('tiller', 'wood-raw', spar([0, yTill, zAx + F(0.45)], [0, yTill + 0.2, zAx + F(14)], 0.26, [10, 8, 6][lod], {at: 0.05, ends: 0.55}), 30)
        allow('rudder-stock', 'rudder', 'the stock is the rudder\'s main piece'); allow('tiller', 'rudder-stock', 'its end mortised through the rudder head')
        imp('__helm', lathe([0, yt - 0.6, zAx], [0, yTill, zAx], [[0, F(0.65)], [1, F(0.65)]], [12, 8, 6][lod]))
        for (const h of [...ctx.hulls, 'transom', 'deck']) b.run({op: 'boolean', object: h, with: '__helm', operation: 'DIFFERENCE', cutters: 'keep'})
        b.run({op: 'delete', object: '__helm'})
        for (const q of [...ctx.hulls, 'transom', 'deck', 'quarterdeck', 'sternpost', 'keel', 'false-keel', 'taffrail']) for (const n of ['rudder', 'rudder-stock', 'tiller']) { allow(n, q, 'boxes only'); b.touches(n, q, 'clear (through the helm port, 0.1 ft round)') }
        b.attach('rudder-stock', 'rudder'); b.attach('tiller', 'rudder')
        b.moves('rudder', W([0, 0, zAx]), TURN([0, 1, 0]), [-35, -20, 20, 35])
    }
    // ======== the pairs whose boxes meet: each checked for a real intersection unless it overlaps by design ========
    {   const names = [...BB.keys()], meets = (a, c) => [0, 1, 2].every(i => a[0][i] <= c[1][i] && c[0][i] <= a[1][i])
        const m = (n, pat) => pat.endsWith('*') ? n.startsWith(pat.slice(0, -1)) : n === pat
        const isIntended = (a, c) => intended.some(([p, q]) => (m(a, p) && m(c, q)) || (m(a, q) && m(c, p)))
        const grp = n => n.startsWith('gun-') ? n.split('/')[0] : null
        for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) { const a = names[i], c = names[j]
            if (grp(a) && grp(a) === grp(c)) continue // a gun's own checks come with it
            if (meets(BB.get(a), BB.get(c)) && !isIntended(a, c)) { b.allowOverlap(a, c, 'boxes only'); b.touches(a, c, 'clear') } }
    }
    // ======== checks ========
    const spars = [...SIDES.flatMap(s => [[`${s}-mast`, SP[s].L], [`${s}-topmast`, SP[s].tm.L], [`${s}-topgallant`, SP[s].tg.L]]), ...Object.values(YARDS).flat().map(y => [y.n, y.L]), ['boom', BOOM.L], ['gaff', GAFF.L], ['bowsprit', BOWSPRIT.L], ['jib-boom', JIBBOOM.L]]
    b.verify(`spars: ${spars.length} lengths by Steel's rules (each mesh's extent along its own axis, JS), ±5 mm`, [], () => {
        const bad = [], got = spars.map(([n, want]) => { const V = meshOf.get(n).V, [a0, a1, side] = axes.get(n), p0 = side ? Rp(side, a0) : a0, p1 = side ? Rp(side, a1) : a1, d = norm(sub(p1, p0))
            const ts = V.map(p => dot(sub(p, p0), d)), l = Math.max(...ts) - Math.min(...ts); if (Math.abs(l - want) > 5 * MM) bad.push(`${n} ${l.toFixed(3)} vs ${want.toFixed(3)}`); return l })
        return {got: bad.length ? bad.join('; ') : `all within 5 mm (main mast ${got[3].toFixed(3)} m)`, want: '±5 mm', ok: !bad.length} })
    b.verify('mast positions along the keel at the gun deck (Steel: fore 1/9, main 5/9 abaft the fore perpendicular, mizen 4/26 afore the after) ±10 mm; rakes fore 1°, main 3°, mizen 4° to the load line ±0.2°', [], () => {
        const rows = SIDES.map(side => { const M = mastAt[side], p0 = W(Rp(side, [0, M.yHeel - M.dy, M.z])), p1 = W(Rp(side, [0, M.yTop - M.dy, M.z])), pd = Rp(side, [0, M.yDeck - M.dy, M.z])
            return {side, at: zf(pd[2]) * FT, want: SP[side].z * FT, rake: Math.atan2(p0[2] - p1[2], p1[1] - p0[1]) * 180 / Math.PI} })
        return {got: rows.map(q => `${q.side} ${q.at.toFixed(3)} m, ${q.rake.toFixed(2)}°`).join('; '), want: rows.map(q => q.want.toFixed(3)).join(', '), ok: rows.every(q => Math.abs(q.at - q.want) <= 0.01 && Math.abs(q.rake - SP[q.side].rake) <= 0.2)} })
    if (sails.some(s => s.front)) b.verify('sails: camber 10 ± 0.5% of the chord, the draft at the middle (square, ±5%) or 45 ± 3% (fore-and-aft)', [], () => {
        const bad = [], got = []
        for (const s of sails.filter(q => q.front)) { const c = s.kind === 'square' ? camberOf(s.front, 'v', Math.floor(s.front[0].length / 2)) : camberOf(s.front, 'u', s.front.length - 1)
            const ok = Math.abs(c.ratio - 0.10) <= 0.005 && (s.kind === 'square' ? Math.abs(c.pos - 0.5) <= 0.05 : Math.abs(c.pos - 0.45) <= 0.03); got.push(`${s.name.replace('sail-', '')} ${(c.ratio * 100).toFixed(1)}%`); if (!ok) bad.push(s.name) }
        return {got: got.join(', '), want: '10 ± 0.5%', ok: !bad.length} })
    const B_OUT = 2 * (steel(FRIGATE.halfBreadth) * FT + PLANK)
    b.verify(`envelope: the extreme length along the keel, the billet's fore side to the taffrail, 161-9 (49.301 m) ±0.03 m; the breadth over the planking, the table's 37'8" moulded and 4 in plank a side (${B_OUT.toFixed(3)} m) ±0.01 m (JS, the meshes)`, [], () => {
        const zs = ['billet', 'taffrail', 'knee-of-head', 'stem'].flatMap(n => meshOf.get(n).V.map(p => p[2])), Lx = Math.max(...zs) - Math.min(...zs)
        const Bx = 2 * Math.max(...ctx.outer.flat().map(p => p[0]))
        return {got: `${Lx.toFixed(3)} m; ${Bx.toFixed(3)} m (Steel's dimensions: 38'2", 11.633 m)`, want: `49.301 ±0.03; ${B_OUT.toFixed(3)} ±0.01`, ok: Math.abs(Lx - 49.301) <= 0.03 && Math.abs(Bx - B_OUT) <= 0.01} })
    {   const cmds = []; rests.forEach(([a, c, d], i) => cmds.push({op: 'duplicate', object: a, name: `__r${i}`}, {op: 'transform', object: `__r${i}`, move: mul(norm(TURN(d)), 0.5 * MM)},
            {op: 'boolean', object: `__r${i}`, with: c, operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'topology', object: `__r${i}`}, {op: 'delete', object: `__r${i}`}))
        b.verify(`resting: ${rests.length} parts each on its support (a copy moved 0.5 mm toward it meets it)`, cmds, r => {
            const bad = rests.filter((_, i) => !((r[i * 5 + 3]?.data?.[0]?.volume ?? 0) > 1e-15)).map(([a, c]) => `${a} on ${c}`)
            return {got: bad.length ? `apart: ${bad.slice(0, 8).join(', ')}${bad.length > 8 ? ` (+${bad.length - 8})` : ''}` : 'all', want: 'all', ok: !bad.length} }) }
    b.run({op: 'delete', object: ['__inner', '__outer']})
    if (lod === 2) b.dropSlot('rope', 'the guns\' breechings went with the guns at LOD 1; LOD 2 keeps only the muzzles in the ports (spec 4)')
    b.budget([160000, 64000, 22000][lod])
    return b
}
