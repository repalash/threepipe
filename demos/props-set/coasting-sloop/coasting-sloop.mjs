/**
 * coasting-sloop: a coasting sloop of 60 tons (boats-set.spec.md 1.3).
 *
 * Truth: Steel, The Shipwright's Vade-Mecum (1805), "Bodies of a coasting sloop of 60 tons" (hull-kit/offsets.mjs
 * SLOOP, spec appendix A.3) and its table of dimensions and scantlings; the mast and spars by Steel's rules for
 * "sloops, smacks and hoys" (1797); spec 1.3 lists each value and which are chosen.
 *
 * Built square to the keel (the tables' frame: heights from the upper edge of the rabbet, timbers square to the keel)
 * and turned by the keel's drag (2 ft in the length: 7'0" afore, 9'0" abaft) so the load line lies level: every mesh
 * goes through the hull's W (hull-kit/steel.mjs). Frame: metres, y up, bow +z, port +x; y = 0 the load waterline; z = 0
 * the middle of the hull's length.
 */
import {MM, IN} from '../lib.mjs'
import {FT, steel, pchip, sectionAt, atHeight, skinStrip, innerSolid, outerSolid} from '../hull-kit/hull-kit.mjs'
import {steelTimbers, steelHull} from '../hull-kit/steel.mjs'
import {Mesh, grid, outward, importMesh, boxMesh, prism, add, sub, mul, norm, cross, dot} from '../hull-kit/mesh.mjs'
import {spar, sparR, lathe, rope, sail, camberOf, rakeMesh, rakeX, lerp, frame} from '../hull-kit/rig.mjs'
import {slabMesh} from '../hull-kit/fitout.mjs'
import {SLOOP} from '../hull-kit/offsets.mjs'
import * as windlassMod from '../windlass/windlass.mjs'

export const meta = {id: 'coasting-sloop', label: 'Coasting sloop (60 tons, 1805)', ground: false, originPart: 'hull', colors: {'wood-raw': '#8a7356', 'fabric-b': '#e2d6bb'},
    poses: [{label: 'sails furled', params: {sails: 'furled'}}]}

const F = ft => ft * FT
const LBP = steel(SLOOP.lbp), PLANK = 2 * IN // the plank: (16'8" extreme less 16'4" moulded) / 2
const KEEL_D = 10 / 12, TRIM = Math.atan2(2.0, LBP) // the keel deep 0'10" (no false keel); 2 ft of drag in the length
const DWL_F = 7.0 - KEEL_D // the load line over the rabbet at the fore perpendicular (7'0" draught to the keel's underside)
// the stem: the fore perpendicular on its fore side at the wing transom's height (9 ft, chosen); its rabbet (the lower
// edge, the table's forefoot: E 0'2½", F 1'2", G 3'4" over the keel) down to the keel, which it meets 8.85 ft abaft the
// perpendicular (a parabola through E and F, derived), up to the wing transom 1 ft (the moulding) abaft the perpendicular,
// then raking forward 1 ft (chosen) to the head, 13'3" over the rabbet of the keel (Steel)
const SM = 1.0, YW = 9.0, HEAD = steel('13-3'), HEAD_RAKE = 1.0
const fz = SLOOP.fore.station.map(steel), fy = SLOOP.fore.stemRabbet.map(s => s && steel(s))
const ZF = (() => { const [zE, yE, zF, yF_] = [fz[3], fy[3], fz[4], fy[4]], q = Math.sqrt(yE / yF_); return (zE - q * zF) / (1 - q) })()
const cPar = fy[3] / (ZF - fz[3]) ** 2
const zLow = pchip([0, 0.05, fy[3], fy[4], fy[5], YW], [ZF, ZF - Math.sqrt(0.05 / cPar), fz[3], fz[4], fz[5], SM])
const rabbetZ = y => y <= 0 ? ZF : y <= YW ? zLow(y) : SM - HEAD_RAKE * Math.min(1, (y - YW) / (HEAD - YW)) ** 1.5
const RB = Array.from({length: 801}, (_, i) => { const y = HEAD * i / 800; return [rabbetZ(y), y] }) // z falling as y rises
const rabbetY = z => { if (z >= RB[0][0]) return 0; if (z <= RB.at(-1)[0]) return HEAD
    for (let i = 0; i + 1 < RB.length; i++) if (RB[i + 1][0] <= z) { const [za, ya] = RB[i], [zb, yb] = RB[i + 1]; return ya + (yb - ya) * (z - za) / ((zb - za) || 1e-12) } return HEAD }
const stemSide = y => 0.2917 + (0.4167 - 0.2917) * Math.min(1, Math.max(0, y) / HEAD) // sided 0'7" at the keel to 0'10" at the head
const keelBase = z => 0.2917 + (0.4167 - 0.2917) * Math.sin(Math.PI * Math.max(0, Math.min(1, (z - ZF) / (LBP - ZF - 3)))) ** 0.5 // 0'10" amidships, 0'7" at the ends
const keelHW = z => z < ZF ? stemSide(rabbetY(z)) : keelBase(z)
const STEM_RAIL = 12.75 // the rail at the stem (chosen: the sheer's rise from G carried on)
const OVER = steel('56-1') - LBP - HEAD_RAKE // the counter's overhang: the extreme length less the perpendiculars and the head's rake
// the square tuck at the after perpendicular (chosen, the table's after timbers carried on to it): the post's side up to
// the wing transom, its underside out to the main half-breadth carried aft (5.6 ft), the quarters up to the rail
const STERN = {z: LBP, over: OVER, pts: [[0.2917, 0, 'rabbet'], [0.2917, YW, 'fin'], [3.0, YW + 0.02], [5.6, YW + 0.1, 'lo'], [5.5, 10.3, 'up'], [5.15, 13.1, 'tt'], [5.05, 13.5, 'sheer']]}
const POST_M = 0.75 // the sternpost moulded (chosen)

export function opts() {
    return {
        lbp: LBP, dwl: DWL_F, trim: TRIM, plank: PLANK, draught: F(8.0), // the mean of 7'0" and 9'0"
        diagonals: SLOOP.diagonals.map(d => ({mid: steel(d.mid), end: d.base ? [steel(d.base), 0] : [steel(SLOOP.halfBreadth), steel(d.side)]})),
        // LOD 1 keeps LOD 0's floor-to-breadth vertices and the table points on vertices: with fewer, the waterlines' chords
        // reverse by 2 mm at timber 2 (under a pixel, over the fairness check's 1/16 in)
        counts: [[2, 12, 3, 6, 2], [1, 12, 1, 2, 1], [1, 4, 1, 2, 1]], per: [3, 3, 1], nEnd: [6, 4, 2], snapLods: [0, 1],
        stemFace: rabbetZ(STEM_RAIL), stemRail: STEM_RAIL, stemHW: z => stemSide(rabbetY(z)), rabbetY, keelHW, stern: STERN, railOver: 4 / 12, // the table's topside is 4 in over the top timber at every after timber
        slot: 'tar', lodDist: [108, 324], cb: [0.45, 0.75], fairWLs: [2, 4, 5.5],
        // faired: timber 2's main half-breadth out 1.5 mm (the battens from the dead-flat's maximum, 8'3", to 2's 8'1" and 4's
        // 7'11½" reverse by 0.073 in at 2 between the heights of breadth: the table's ¼ in printing)
        fair: [{name: '2', H: 0.005}],
    }
}

// ---- Steel's sloop spars (1797, "sloops, smacks and hoys"; spec 1.3): the mast and topmast in one, 3¾ the extreme
// breadth, to the hounds 3/4, to the topmast's stop 40/41; the topgallant mast 4/7 of the part above the hounds to its
// stop (the chosen reading) and a pole a third of that over it (chosen)
const B_EXT = steel('16-8') * FT
const MAST = {z: LBP / 3, rake: 2, L: 3.75 * B_EXT, D: 0.397}
MAST.hounds = 0.75 * MAST.L; MAST.stop = 40 / 41 * MAST.L
const TG = {toStop: 4 / 7 * (MAST.L - MAST.hounds), D: 0.10}; TG.L = TG.toStop * 4 / 3 // (Ø: 1 in a yard of it, as the brig's, chosen)
const YARDS = [{n: 'yard-spread', L: 0.625 * MAST.L, D: 0.142}, {n: 'yard-crossjack', L: 0.4 * MAST.L, D: 0.127}, {n: 'yard-topsail', L: 0.32 * MAST.L, D: 0.102}, {n: 'yard-topgallant', L: 0.32 * MAST.L * 5 / 6, D: 0.053}]
const BOOM = {L: 2 / 3 * MAST.L, D: 0.198}, GAFF = {L: 0.4 * MAST.L, D: 0.159}, BOWSPRIT = {L: 5 / 9 * MAST.L, D: 0.331}
const ROPE = {shroud: 0.036, stay: 0.050, tmStay: 0.036, tgStay: 0.024, tmShroud: 0.026, tgShroud: 0.018, backstay: 0.026, bobstay: 0.036, bsShroud: 0.032, ratline: 0.008}
const DEADEYE = 0.178 // 7 in (chosen, the brig's 8 in scaled to the shrouds)

export function build(b) {
    const lod = b.lod, o = opts(), P = b.params
    const timbers = steelTimbers(SLOOP, {lbp: LBP, keelHW, rabbetY, railOver: o.railOver, fair: o.fair})
    const ctx = steelHull(b, timbers, o)
    const {zm, ym, L, W} = ctx, TURN = ctx.turn
    const zf = z => ctx.zMid - z / FT // keel-frame z (m) -> feet from the fore perpendicular
    // every part is built in the keel frame (the brig's frame) and brought in through W; the JS bounds (model frame) of
    // every part, so the pairs whose boxes meet can be listed and checked (a real intersection each)
    const mapM = m => ctx.trim ? Object.assign(new Mesh(), {V: m.V.map(W), F: m.F}) : m
    const BB = new Map(), meshOf = new Map()
    const bbOf = V => { const bb = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]; for (const p of V) for (let i = 0; i < 3; i++) { bb[0][i] = Math.min(bb[0][i], p[i]); bb[1][i] = Math.max(bb[1][i], p[i]) } return bb }
    const put = (name, slot, m, smooth = 40) => { const mw = mapM(m); importMesh(b, name, slot, mw, {smooth}); BB.set(name, bbOf(mw.V)); meshOf.set(name, m); return name }
    const imp = (name, m) => importMesh(b, name, null, mapM(m))
    { const V = [...ctx.port.mesh.V, ...ctx.stbd.mesh.V].map(W); for (const h of ctx.hulls) BB.set(h, bbOf(V)) }
    const intended = []
    const rests = [] // [top, bottom, dir (keel frame)]: the top part rests on the bottom (a copy moved 0.5 mm along dir meets it)
    const restsOn = (a, c, dir = [0, -1, 0]) => rests.push([a, c, dir])
    const axes = new Map()
    const allow = (a, c, why) => { intended.push([a, c]); b.allowOverlap(a, c, why) }

    const rowY = (i, z) => { const r = L.rows[i]; let k = 0; while (k + 2 < r.length && r[k + 1][2] < z) k++; const a = r[k], c = r[k + 1]; return a[1] + (c[1] - a[1]) * Math.max(0, Math.min(1, (z - a[2]) / ((c[2] - a[2]) || 1e-9))) }
    const ttY = z => rowY(L.iTT, z), railY = z => rowY(L.N - 1, z)
    const cdT = timbers.filter(t => t.cd !== null), cdLine = pchip(cdT.map(t => t.z), cdT.map(t => t.cd))
    const zBow = zm(o.stemFace), zAP = zm(LBP), zTaff = zm(LBP + OVER)
    const outerRows = ctx.outer, I = ctx.port.inner, K = ctx.K
    const innerHB = (z, y) => atHeight(sectionAt(I, z), y)?.x ?? 0

    let stemFore = null
    const foreFaceZ = y => { const f = stemFore; for (let i = 0; i + 1 < f.length; i++) if ((f[i][1] - y) * (f[i + 1][1] - y) <= 0) return f[i][0] + (f[i + 1][0] - f[i][0]) * (y - f[i][1]) / ((f[i + 1][1] - f[i][1]) || 1e-9); return f.at(-1)[0] }
    // ======== keel, stem, sternpost ========
    {   const hullEdge = ctx.outer[0].map(p => [zf(p[2]), p[0] / FT]).filter(([z]) => z >= ZF - 0.5 && z <= LBP)
        const ks = [...hullEdge.map(([z]) => z), LBP + POST_M], kw = z => { const e = hullEdge.find(([q]) => Math.abs(q - z) < 1e-9); return e ? e[1] : keelHW(Math.min(z, LBP)) }
        const ring = (z, y0, y1) => { const w = F(kw(z)); return [[w, y0, zm(z)], [-w, y0, zm(z)], [-w, y1, zm(z)], [w, y1, zm(z)]] }
        put('keel', 'wood-raw', outward(grid(ks.map(z => ring(z, ym(-KEEL_D), ym(0))), {closed: true, capStart: true, capEnd: true})), 20)
        for (const h of ctx.hulls) { allow(h, 'keel', 'the garboards in the rabbet'); b.touches(h, 'keel', 'the planks\' edges on its sides') }
        // the stem: its after face the rabbet, 1 ft moulded forward of it (along the curve's normal, never below the
        // keel's underside), sided 7 in at the keel to 10 in at the head, from the keel's scarf up to the head
        // (its after face through the planking's own edge at each of the hull's columns on it, so the two meet along it;
        // below and above the planking, the rabbet's curve)
        const edge = ctx.outer[0].map(p => [zf(p[2]), p[1] / FT + ctx.dwlRef, p[0] / FT]).filter(q => q[1] > 1e-6).sort((p, q) => p[1] - q[1])
        const n = [10, 5, 3][lod], y0e = edge[0][1], y1e = edge.at(-1)[1], samp = []
        for (let i = 0; i < n; i++) { const y = y0e * i / n; samp.push([rabbetZ(y), y, stemSide(y)]) }
        samp.push(...edge); for (let i = 1; i <= n; i++) { const y = y1e + (HEAD - y1e) * i / n; samp.push([rabbetZ(y), y, stemSide(y)]) }
        const st = samp.map(([z, y, w]) => { const ya = Math.min(HEAD, y + 0.05), yb = Math.max(0, y - 0.05), tz = rabbetZ(ya) - rabbetZ(yb), ty = ya - yb, l = Math.hypot(tz, ty)
            const nz = -ty / l, ny = tz / l; return [[z, y], [z + nz * SM, Math.max(-KEEL_D, y + ny * SM)], w] })
        stemFore = st.map(([, c]) => c)
        const rings = st.map(([a, c, wf]) => { const w = F(wf); return [[w, ym(a[1]), zm(a[0])], [w, ym(c[1]), zm(c[0])], [-w, ym(c[1]), zm(c[0])], [-w, ym(a[1]), zm(a[0])]] })
        rings.unshift(rings[0].map(p => [p[0], ym(-KEEL_D), p[2]]))
        put('stem', 'wood-raw', outward(grid(rings, {closed: true, capStart: true, capEnd: true})), 30)
        for (const h of ctx.hulls) { allow(h, 'stem', 'the hood ends in its rabbet'); b.touches(h, 'stem', 'the planks\' ends on its sides') }
        allow('stem', 'keel', 'scarfed onto the keel')
        put('sternpost', 'wood-raw', boxMesh([-F(0.2917), ym(0), zm(LBP + POST_M)], [F(0.2917), ym(YW - 0.02), zm(LBP)]), 20)
        restsOn('sternpost', 'keel'); allow('sternpost', 'keel', 'tenoned into the keel'); b.touches('sternpost', 'keel', 'on the keel')
        for (const h of ctx.hulls) { allow(h, 'sternpost', 'the planks\' ends on its fore face'); b.touches(h, 'sternpost', 'on its fore face') }
    }
    // ======== the transom (the counter's face): the inner skin's after end from the wing transom up, 0.3 ft thick ========
    {   const ring = []; for (let i = L.iFin; i < ctx.N; i++) ring.push([...I[i][K - 1]])
        const face = [...[...ring].reverse().map(p => [-p[0], p[1], p[2]]), ...ring]
        put('transom', 'wood-raw', outward(grid([face, face.map(p => [p[0], p[1], p[2] + 0.3 * FT])], {closed: true, capStart: true, capEnd: true})), 20)
        for (const h of ctx.hulls) { allow(h, 'transom', 'the quarters\' planking round its edge'); b.touches(h, 'transom', 'its edge on the planking\'s inside') }
        allow('transom', 'sternpost', 'the wing transom on the post\'s head'); b.touches('transom', 'sternpost', 'on its head')
    }
    // ======== the floors, keelson and deck ========
    imp('__inner', innerSolid(I))
    b.run({op: 'boolean', object: 'transom', with: '__inner', operation: 'INTERSECT', cutters: 'keep'})
    const zsAll = []; { const z0 = zBow - 0.05, z1 = zTaff + 0.05, n = [50, 14, 14][lod]; for (let i = 0; i <= n; i++) zsAll.push(z0 + (z1 - z0) * i / n) }
    const xs = lod < 1 ? [-3, -1.5, -0.75, 0, 0.75, 1.5, 3] : [-3, -1, 0, 1, 3]
    const zsF = zsAll.filter(z => zf(z) >= timbers[0].z - 1 && zf(z) <= timbers.at(-1).z + 1)
    put('floors', 'wood-raw', slabMesh(zsF, xs, z => ym(cdLine(zf(z))), 2), 20)
    b.run({op: 'boolean', object: 'floors', with: '__inner', operation: 'INTERSECT', cutters: 'keep'})
    b.run({op: 'boolean', object: 'floors', with: 'stem', operation: 'DIFFERENCE', cutters: 'keep'})
    for (const h of ctx.hulls) { allow('floors', h, 'on the frames inside the planking'); b.touches('floors', h, 'on the planking\'s inside') }
    // the keelson on the floors, 9 in sided, 9 in deep (chosen), under the mast
    const kz = zsF.map(zf).filter(z => z >= MAST.z - 6 && z <= MAST.z + 6), KS = F(0.375), KD = 0.75
    put('keelson', 'wood-raw', outward(grid(kz.map(z => [[KS, ym(cdLine(z)), zm(z)], [-KS, ym(cdLine(z)), zm(z)], [-KS, ym(cdLine(z) + KD), zm(z)], [KS, ym(cdLine(z) + KD), zm(z)]]), {closed: true, capStart: true, capEnd: true})), 20)
    restsOn('keelson', 'floors'); allow('keelson', 'floors', 'on the floors'); b.touches('keelson', 'floors', 'on them')
    // the deck: 9'8" (Steel's depth in hold) over the ceiling (3 in on the floors) at dead-flat to the deck's underside, 3 in
    // planks, a 4 in round-up (chosen): 2 in under the top-timber line at the side, along its length
    const CAMBER = 4 / 12, DECK_T = 3 * IN, t0 = timbers.find(t => t.name === '⊕')
    const DECK_DROP = ttY(t0.z) - (t0.cd + 0.25 + steel('9-8') + 0.25 - CAMBER)
    const deckSide = z => ttY(z) - DECK_DROP
    const deckTop = (z, x) => ym(deckSide(zf(z))) + F(CAMBER) * (1 - (x / F(8.3)) ** 2)
    put('deck', 'wood-raw', slabMesh(zsAll, xs, deckTop, DECK_T), 30)
    b.run({op: 'boolean', object: 'deck', with: '__inner', operation: 'INTERSECT', cutters: 'keep'})
    for (const h of ctx.hulls) { allow('deck', h, 'laid on the beams inside the planking'); b.touches('deck', h, 'its edge on the planking\'s inside') }
    for (const q of ['stem', 'transom']) b.run({op: 'boolean', object: 'deck', with: q, operation: 'DIFFERENCE', cutters: 'keep'})
    allow('deck', 'transom', 'boxes only'); b.touches('deck', 'transom', 'against it'); allow('deck', 'stem', 'boxes only'); b.touches('deck', 'stem', 'its end against the stem')

    // ======== the mast (the mast and topmast in one), its trees, cap and topgallant mast ========
    // built upright in the keel frame and turned by its rake there: 2° aft of square to the load line is 2° less the
    // drag in the keel frame
    const mseg = [16, 8, 8][lod], aK = (MAST.rake * Math.PI / 180) - TRIM
    const M = {}
    {   const z = zm(MAST.z), yDeck = deckTop(z, 0), piv = [0, yDeck, z]
        const near = [...kz].sort((p, q) => Math.abs(p - MAST.z) - Math.abs(q - MAST.z)), foot = kz.filter(q => Math.abs(q - MAST.z) <= 2.0 || near.slice(0, 2).includes(q))
        const yHeel = ym(Math.max(...foot.map(q => cdLine(q) + KD))) + 2 * IN
        put('mast-step', 'wood-raw', outward(grid(foot.map(q => [[KS, ym(cdLine(q) + KD), zm(q)], [-KS, ym(cdLine(q) + KD), zm(q)], [-KS, yHeel, zm(q)], [KS, yHeel, zm(q)]]), {closed: true, capStart: true, capEnd: true})), 20)
        restsOn('mast-step', 'keelson'); allow('mast-step', 'keelson', 'on it'); b.touches('mast-step', 'keelson', 'on it')
        const R = MAST.D / 2, yH = yHeel + MAST.hounds, yTT = yH + 0.25, yStop = yHeel + MAST.stop, yTop = yHeel + MAST.L, at = (yDeck - yHeel) / (yH - yHeel)
        // the profile: the lower mast tapered from the partners to 3/4 at the hounds (a quarter sine, as spar()), where the
        // trestle trees rest on its shoulder; the topmast part above 0.6 of the diameter to 0.45 at the stop, where the stop
        // trees rest; the pole 0.36 to 0.3 (chosen)
        const prof = [], sT = MAST.hounds / MAST.L, sS = MAST.stop / MAST.L, nL = lod < 2 ? 9 : 5
        for (let i = 0; i < nL; i++) { const s = i / (nL - 1), f = s <= at ? (at - s) / at : (s - at) / (1 - at); prof.push([s * sT, R * (1 - 0.25 * (1 - Math.cos(Math.PI / 2 * f)))]) }
        prof.push([sT, 0.6 * R], [sS, 0.45 * R], [sS, 0.36 * R], [1, 0.3 * R])
        const rAt = y => { const s = (y - yHeel) / MAST.L; for (let i = 0; i + 1 < prof.length; i++) if (prof[i + 1][0] >= s && prof[i + 1][0] > prof[i][0]) return prof[i][1] + (prof[i + 1][1] - prof[i][1]) * (s - prof[i][0]) / (prof[i + 1][0] - prof[i][0]); return prof.at(-1)[1] }
        const m = lathe([0, yHeel, z], [0, yTop, z], prof, mseg)
        rakeMesh(m, piv, aK); const dy = yHeel - Math.min(...m.V.map(p => p[1])); m.V.forEach(p => { p[1] += dy })
        put('mast', 'wood-raw', m, 30)
        restsOn('mast', 'mast-step'); allow('mast', 'mast-step', 'its heel in the step'); b.touches('mast', 'mast-step', 'its heel on it')
        Object.assign(M, {z, yDeck, yHeel, yH, yTT, yStop, yTop, R, piv, dy, rAt, at})
        axes.set('mast', [[0, yHeel, z], [0, yTop, z], true])
        const cut = lathe([0, yHeel, z], [0, yTop, z], prof.map(([s, r]) => [s, r + 0.01]), mseg); rakeMesh(cut, piv, aK); cut.V.forEach(p => { p[1] += dy })
        imp('__partners', cut); b.cut('deck', ['__partners'])
        b.touches('mast', 'deck', 'through the partners, 10 mm clear')
    }
    const Rm = m => { rakeMesh(m, M.piv, aK); m.V.forEach(p => { p[1] += M.dy }); return m }
    const Rp = p => { const q = rakeX(p, M.piv, aK); return [q[0], q[1] + M.dy, q[2]] }
    const down = sub(Rp([0, -1, 0]), Rp([0, 0, 0]))
    const T = {}
    {   const z = M.z, rT = M.rAt(M.yH + 0.001), th = 0.25, tw = 0.14, TB = (MAST.L - MAST.hounds) / 3 // the crosstrees' span: Steel's tops, 1/3 of the topmast part (1.59 m)
        // trestle trees either side of the mast on the hounds, fore and aft; crosstrees athwart on them, fore and aft of the
        // mast (the topmast part passes between)
        const tl = 1.1, zc = z - 0.05
        put('trestle-trees', 'wood-raw', Rm(new Mesh().append(boxMesh([rT, M.yTT - th, zc - tl / 2], [rT + tw, M.yTT, zc + tl / 2])).append(boxMesh([-rT - tw, M.yTT - th, zc - tl / 2], [-rT, M.yTT, zc + tl / 2]))), 20)
        restsOn('trestle-trees', 'mast', down); allow('trestle-trees', 'mast', 'on the hounds, bolted to the mast'); b.touches('trestle-trees', 'mast', 'on the hounds\' shoulder, against the mast')
        const ct = 0.11, rU = M.rAt(M.yTT + 0.05), zF = z + rU + 0.03, zA = z - rU - 0.03 - ct
        put('crosstrees', 'wood-raw', Rm(new Mesh().append(boxMesh([-TB / 2, M.yTT, zF], [TB / 2, M.yTT + ct, zF + ct])).append(boxMesh([-TB / 2, M.yTT, zA], [TB / 2, M.yTT + ct, zA + ct]))), 20)
        restsOn('crosstrees', 'trestle-trees', down); allow('crosstrees', 'trestle-trees', 'let into them'); b.touches('crosstrees', 'trestle-trees', 'on them'); allow('crosstrees', 'mast', 'boxes only'); b.touches('crosstrees', 'mast', 'clear')
        // at the topmast's stop: small trees on the shoulder and a crosstree abaft (the topgallant shrouds' spread, 0.8 m,
        // chosen); the cap on the pole's head; the topgallant mast forward of the pole, its heel on the trees' fid
        const rP = 0.36 * M.R, sT = 0.45 * M.R, Rtg = TG.D / 2, zTg = z + rP + Rtg + 0.02, tcw = 0.4
        const yS = M.yStop
        put('stop-trees', 'wood-raw', Rm(new Mesh().append(boxMesh([rP, yS, z - rP - 0.08], [rP + 0.07, yS + 0.14, zTg + Rtg + 0.1])).append(boxMesh([-rP - 0.07, yS, z - rP - 0.08], [-rP, yS + 0.14, zTg + Rtg + 0.1]))
            .append(boxMesh([-tcw, yS + 0.14, z - rP - 0.08], [tcw, yS + 0.22, z - rP]))), 20)
        restsOn('stop-trees', 'mast', down); allow('stop-trees', 'mast', 'on the stop\'s shoulder, against the pole'); b.touches('stop-trees', 'mast', 'on the shoulder')
        put('cap', 'wood-raw', Rm(boxMesh([-rP - 0.04, M.yTop, z - rP - 0.04], [rP + 0.04, M.yTop + 0.14, zTg + Rtg + 0.06])), 20)
        restsOn('cap', 'mast', down); allow('cap', 'mast', 'on the pole\'s head'); b.touches('cap', 'mast', 'on its head')
        const yTgHeel = yS, yTgStop = yTgHeel + TG.toStop, yTgTop = yTgHeel + TG.L, atTg = (M.yTop + 0.07 - yTgHeel) / TG.L
        put('topgallant', 'wood-raw', Rm(spar([0, yTgHeel, zTg], [0, yTgTop, zTg], TG.D, [10, 8, 6][lod], {at: atTg, endsTop: 0.6})), 30)
        axes.set('topgallant', [[0, yTgHeel, zTg], [0, yTgTop, zTg], true])
        imp('__tcap', Rm(spar([0, yTgHeel, zTg], [0, yTgTop, zTg], TG.D + 0.02, [10, 8, 6][lod], {at: atTg, endsTop: 0.6}))); b.cut('cap', ['__tcap'])
        // (its heel at the trees' underside; the fid through it, on the trees, not modelled)
        for (const q of ['cap', 'stop-trees', 'mast']) { allow('topgallant', q, 'boxes only (through the cap, its heel on the trees)'); b.touches('topgallant', q, 'clear') }
        Object.assign(T, {rT, rU, TB, zF, zA, ct, rP, zTg, Rtg, tcw, yTgHeel, yTgStop, yTgTop, atTg})
    }
    // ======== yards, boom, gaff ========
    const ysg = [12, 8, 6][lod], yardAt = {}
    {   // the slings (chosen): the spread-yard 1.8 m and the cross-jack 1.0 m under the hounds (the forestay's eye clear over
        // them), the topsail yard
        // 0.7 m under the stop, the topgallant yard 0.5 m under its stop; each just forward of its mast
        const yy = [M.yH - 1.8, M.yH - 1.0, M.yStop - 0.7, T.yTgStop - 0.5]
        const rTg = sparR(TG.D, {at: T.atTg, endsTop: 0.6})
        const zFront = [M.z + M.rAt(yy[0]) + 0.002, M.z + M.rAt(yy[1]) + 0.002, M.z + M.rAt(yy[2]) + 0.002, T.zTg + rTg((yy[3] - T.yTgHeel) / TG.L) + 0.002]
        YARDS.forEach((y, i) => { const zc = zFront[i] + y.D / 2
            axes.set(y.n, [[-y.L / 2, yy[i], zc], [y.L / 2, yy[i], zc], true])
            put(y.n, 'wood-raw', Rm(spar([-y.L / 2, yy[i], zc], [y.L / 2, yy[i], zc], y.D, ysg, {at: 0.5, ends: 0.6})), 30); yardAt[y.n] = {y: yy[i], z: zc, L: y.L, D: y.D}
            const host = i < 3 ? 'mast' : 'topgallant'
            allow(y.n, host, 'slung at the slings (its parrel round the mast)'); b.touches(y.n, host, 'against the mast') })
    }
    // the boom: its jaws on the mast's after side 1.5 m over the deck, rising 4° aft (chosen); the gaff's jaws 0.9 m under
    // the hounds, peaked 40° (chosen)
    {   const jb = Rp([0, M.yDeck + 1.5, M.z - M.rAt(M.yDeck + 1.5) - BOOM.D / 2 - 0.01]), jg = Rp([0, M.yH - 0.9, M.z - M.rAt(M.yH - 0.9) - GAFF.D / 2 - 0.01])
        const up = a => [0, Math.sin(a * Math.PI / 180), -Math.cos(a * Math.PI / 180)]
        const bEnd = add(jb, mul(up(4), BOOM.L)), gEnd = add(jg, mul(up(40), GAFF.L))
        put('boom', 'wood-raw', spar(jb, bEnd, BOOM.D, ysg, {at: 0.6, ends: 0.75}), 30); put('gaff', 'wood-raw', spar(jg, gEnd, GAFF.D, ysg, {at: 0.2, ends: 0.7}), 30)
        axes.set('boom', [jb, bEnd]); axes.set('gaff', [jg, gEnd])
        for (const n of ['boom', 'gaff']) { allow(n, 'mast', 'its jaws round the mast'); b.touches(n, 'mast', 'its jaws against the mast') }
        yardAt.boom = {a: jb, b: bEnd}; yardAt.gaff = {a: jg, b: gEnd}
    }

    // ======== deck gear first placed: the windlass (its place fixes the bowsprit's heel) ========
    // Steel's sloop windlass (sub-model 1.12, variant sloop): its end bitts outside the barrel (the 4 ft spindles pass
    // through them) make it 4.57 m wide over the bitts, the deck's whole width forward of the mast, as in the small craft
    // whose windlass bitts stood against the side: it stands where the planking's inside first clears the bitts by 10 mm a
    // side at their fore and aft faces, just forward of the mast (derived; checked clear of it); the rail cap over them is
    // notched round the bitts
    const WL_W = 13 * FT + 2 * (0.30 + 0.002), WL_D = 0.765
    const fits = zq => [zq - 0.6, zq + 0.6].every(z => { const y0 = ym(deckSide(z)), yR = ym(railY(z)) - 0.002
        return Math.min(...[y0, y0 + 0.08, yR - 0.01].map(y => 2 * innerHB(zm(z), y))) >= WL_W + 0.02 })
    let zWf = null
    for (let zq = 8; zq <= MAST.z; zq += 0.1) if (fits(zq)) { zWf = zq; break }
    if (zWf === null || zWf + (WL_D / 2 + 0.05) / FT > MAST.z - MAST.D / 2 / FT) throw new Error(`coasting-sloop: the windlass does not fit forward of the mast (${zWf})`)
    const zW = zm(zWf), yW = deckTop(zW, WL_W / 2) - 0.005, WLS = {}
    {   const pw = W([0, yW, zW])
        const objs = b.place(windlassMod, 'windlass', {move: pw, params: {size: 'sloop'}})
        // squared to the deck: turned about x through its foot by the deck's slope there (the load line's frame), baked, and
        // the barrel's pivot (its origin) turned with it
        const a0 = W([0, deckTop(zW - 0.3, 0), zW - 0.3]), a1 = W([0, deckTop(zW + 0.3, 0), zW + 0.3]), ang = -Math.atan2(a1[1] - a0[1], a1[2] - a0[2])
        const rot = q => { const y = q[1] - pw[1], z = q[2] - pw[2], c = Math.cos(ang), s_ = Math.sin(ang); return [q[0], pw[1] + y * c - z * s_, pw[2] + y * s_ + z * c] }
        b.run({op: 'transform', object: objs, angle: ang, axis: 'x', pivot: pw})
        for (const n of objs) b.run({op: 'applyTransform', object: n})
        for (const mo of b.checks.motion.filter(q => q.name.startsWith('windlass/'))) { mo.pivot = rot(mo.pivot)
            b.run({op: 'transform', object: mo.name, move: mo.pivot.map(v => -v)}); b.run({op: 'applyTransform', object: mo.name}); b.run({op: 'transform', object: mo.name, move: mo.pivot}) }
        WLS.slope = -ang * 180 / Math.PI
        for (const n of ['barrel-one', 'whelps-one', 'pall-hoop-0', 'pall-hoop-1', 'spindle-port', 'spindle-stbd', 'bitt-stbd', 'bitt-port', 'pawl-post', 'pawl-bracket', 'pawl', 'bitt-stbd-bolts', 'bitt-port-bolts', 'pawl-post-bolts'])
            BB.set(`windlass/${n}`, [[-2.4, pw[1] - 0.1, pw[2] - 0.6], [2.4, pw[1] + 1.3, pw[2] + 0.6]])
        allow('windlass/*', 'deck', 'the bitts stepped through the deck to the beams')
        for (const n of ['barrel-one', 'whelps-one', 'pall-hoop-0', 'pall-hoop-1']) b.touches(`windlass/${n}`, 'deck', 'clear of the deck')
    }
    // ======== the bowsprit: its heel on a step 0.3 m forward of the windlass's bitts, bedded on the stem's head (its steeve
    // follows: derived), the stem's head cut to its bed ========
    const bs = {}
    {   const zH = zW + 0.18 + 0.3 + 0.4, yH = deckTop(zH, 0) + 0.2, headA = [zm(rabbetZ(HEAD)), ym(HEAD)] // the head's after top corner
        let a = Math.atan2(headA[1] - yH, headA[0] - zH)
        const d = [0, Math.sin(a), Math.cos(a)], q0 = [0, yH + BOWSPRIT.D / 2 / Math.cos(a), zH], sp0 = spar(q0, add(q0, mul(d, BOWSPRIT.L)), BOWSPRIT.D, mseg, {at: 0.45, ends: 0.8, endsTop: 0.6})
        const heelLow = Math.min(...sp0.V.filter(v => dot(sub(v, q0), d) < 0.01).map(v => v[1])), p0 = add(q0, [0, yH - heelLow, 0]), p1 = add(p0, mul(d, BOWSPRIT.L)) // its heel's underside on the step
        put('bowsprit', 'wood-raw', spar(p0, p1, BOWSPRIT.D, mseg, {at: 0.45, ends: 0.8, endsTop: 0.6}), 30)
        put('bowsprit-step', 'wood-raw', boxMesh([-0.25, deckTop(zH, 0.25) - 0.08, zH - 0.3], [0.25, yH, zH + 0.4]), 20)
        b.run({op: 'boolean', object: 'bowsprit-step', with: 'deck', operation: 'DIFFERENCE', cutters: 'keep'})
        axes.set('bowsprit', [p0, p1])
        allow('bowsprit-step', 'deck', 'bolted on the deck'); b.touches('bowsprit-step', 'deck', 'on the deck'); allow('bowsprit', 'bowsprit-step', 'its heel on the step'); b.touches('bowsprit', 'bowsprit-step', 'on it')
        restsOn('bowsprit', 'bowsprit-step')
        imp('__bed', spar(add(p0, mul(d, -0.5)), add(p1, mul(d, 0.5)), BOWSPRIT.D + 0.004, mseg, {at: 0.45 + 0.5 / BOWSPRIT.L, ends: 0.8, endsTop: 0.6}))
        b.cut('stem', ['__bed']); allow('bowsprit', 'stem', 'bedded on the stem\'s head'); b.touches('bowsprit', 'stem', 'on its bed')
        Object.assign(bs, {p0, p1, d, up: norm(cross(d, [1, 0, 0])), steeve: a * 180 / Math.PI})
    }

    // ======== the finish of the hull: rail, the wale and the ochre sheer strake, channels, chain plates, deadeyes ========
    {   // (from the first column whose planking lies wholly under its rim: at the stem's face the sections are shorter than
        // the plank is thick, and the rail's end stands against the stem's head there)
        let k0 = 0; while (k0 < K - 1 && I.some((r, i) => r[k0][1] > outerRows.at(-1)[k0][1] + 1e-4)) k0++
        const rim = []; for (let k = k0; k < K; k++) rim.push([outerRows.at(-1)[k], I.at(-1)[k]])
        // (its underside through the rim's own edge points, so it lies on the rim's triangles)
        // (LOD 1, 2: no overhang inboard, 38 mm: 0.35 px at 108 m)
        const xin = pi => lod < 1 ? Math.max(0.02, pi[0] - 1.5 * IN) : pi[0]
        for (const sd of [1, -1]) { const rings = rim.map(([po, pi]) => [[po[0] + 1.5 * IN, po[1], po[2]], [...po], [...pi], ...(lod < 1 ? [[xin(pi), pi[1], pi[2]]] : []), [xin(pi), Math.max(po[1], pi[1]) + 3 * IN, pi[2]], [po[0] + 1.5 * IN, Math.max(po[1], pi[1]) + 3 * IN, po[2]]].map(p => [sd * p[0], p[1], p[2]]))
            put(`rail-${sd > 0 ? 'port' : 'stbd'}`, 'wood-raw', outward(grid(rings, {closed: true, capStart: true, capEnd: true})), 30) }
        const a = rim.at(-1)[1]
        put('taffrail', 'wood-raw', boxMesh([-a[0] + 1.5 * IN, a[1], a[2]], [a[0] - 1.5 * IN, a[1] + 3 * IN, a[2] + 0.3 * FT]), 20)
        for (const n of ['rail-port', 'rail-stbd']) { for (const h of ctx.hulls) { allow(n, h, 'on the rim of the planking'); b.touches(n, h, 'on the rim') } restsOn(n, 'hull') }
        allow('taffrail', 'transom', 'on its head'); b.touches('taffrail', 'transom', 'on its head'); allow('taffrail', 'rail-*', 'scarfed to the rails\' ends'); b.touches('taffrail', 'rail-port', 'at its end'); b.touches('taffrail', 'rail-stbd', 'at its end')
        allow('rail-port', 'rail-stbd', 'meeting at the stem'); allow('rail-*', 'stem', 'round the stem\'s head'); b.touches('rail-port', 'stem', 'clear'); b.touches('rail-stbd', 'stem', 'clear'); b.touches('rail-port', 'rail-stbd', 'their ends meet at the stem')
        for (const n of ['rail-port', 'rail-stbd']) { b.run({op: 'boolean', object: n, with: ['windlass/bitt-port', 'windlass/bitt-stbd'], operation: 'DIFFERENCE', cutters: 'keep'}) // notched round the windlass bitts
            allow(n, 'windlass/bitt-*', 'notched round the bitt'); b.touches(n, 'windlass/bitt-port', 'in its notch'); b.touches(n, 'windlass/bitt-stbd', 'in its notch') }
    }
    imp('__outer', outerSolid(outerRows))
    // the wale: 10 in deep, 3 in proud, its top 1 ft under the top-timber line; the ochre sheer strake over it to 3 in
    // under the rail, 1/4 in proud (chosen: the scantlings' leaves were not read; the brig's wales sit where the sloop's
    // load line is, so the sloop carries one wale high, as cutters did)
    const wW = F(10 / 12), yWaleTop = z => ym(ttY(zf(z)) - 1.0), yWaleC = z => yWaleTop(z) - wW / 2
    const stripZs = ctx.colZ.filter(z => z <= zm(0.8) && z >= zAP + 0.05).filter((_, i, a) => lod < 1 || i % 2 === 0 || i === a.length - 1) // (LOD 1, 2: every other column)
    const band = (name, slot, yOf, w, h) => { const m = new Mesh(); for (const sd of [1, -1]) m.append(skinStrip(outerRows, stripZs, yOf, w, h + 10 * MM, -10 * MM, sd)); put(name, slot, m, 30)
        b.run({op: 'boolean', object: name, with: '__outer', operation: 'DIFFERENCE', cutters: 'keep'}); for (const hh of ctx.hulls) { allow(name, hh, 'made into the planking'); b.touches(name, hh, 'on the planking') } }
    band('wale', 'tar', yWaleC, wW, 3 * IN)
    const yOch0 = z => yWaleTop(z), yOch1 = z => ym(railY(zf(z)) - 0.25)
    band('sheer-strake', 'paint-ochre', z => (yOch0(z) + yOch1(z)) / 2, F(0.75) - 0.01, 0.25 * IN)
    allow('wale', 'sheer-strake', 'edge to edge'); b.touches('wale', 'sheer-strake', 'edge to edge')
    // the channels: boards on the wale's top abreast the mast, 1'3" out (chosen); the backstay stools 12-17 ft abaft it
    const xAt = z => atHeight(sectionAt(outerRows, z), yWaleTop(z)).x, CT = 0.09, CW = F(1.25)
    const board = (nm, zs0, zs1, nC) => { const rings = []; for (let i = 0; i <= nC; i++) { const z = zm(zs0 + (zs1 - zs0) * i / nC); rings.push({z, x: xAt(z), y: yWaleTop(z)}) }
        for (const sd of [1, -1]) { const n = `${nm}-${sd > 0 ? 'port' : 'stbd'}`
            put(n, 'wood-raw', outward(grid(rings.map(({z, x, y}) => [[sd * (x - 0.05), y, z], [sd * (x + CW), y, z], [sd * (x + CW), y + CT, z], [sd * (x - 0.05), y + CT, z]]), {closed: true, capStart: true, capEnd: true})), 20)
            b.run({op: 'boolean', object: n, with: '__outer', operation: 'DIFFERENCE', cutters: 'keep'}); b.run({op: 'boolean', object: n, with: 'wale', operation: 'DIFFERENCE', cutters: 'keep'}); b.run({op: 'boolean', object: n, with: 'sheer-strake', operation: 'DIFFERENCE', cutters: 'keep'})
            for (const hh of ctx.hulls) { allow(n, hh, 'bolted through the side'); b.touches(n, hh, 'its inner edge on the side') }
            allow(n, 'wale', 'on its top edge'); b.touches(n, 'wale', 'on it'); allow(n, 'sheer-strake', 'notched over it'); b.touches(n, 'sheer-strake', 'its edge on the strake') } }
    const CH = {zs0: MAST.z - 1.0, zs1: MAST.z + 6.0}
    board('channel', CH.zs0, CH.zs1, [6, 3, 3][lod]); board('stool', MAST.z + 12.0, MAST.z + 17.0, [3, 1, 1][lod])
    const deadeye = c => lathe(sub(c, [0.05, 0, 0]), add(c, [0.05, 0, 0]), lod < 1 ? [[0, DEADEYE / 2 * 0.85], [0.25, DEADEYE / 2], [0.75, DEADEYE / 2], [1, DEADEYE / 2 * 0.85]] : [[0, DEADEYE / 2], [1, DEADEYE / 2]], [12, 6, 5][lod])
    const ropeGroup = (name, slot, paths, d, sides) => { const m = new Mesh(); for (const p of paths) m.append(rope(p, d, sides)); return put(name, slot, m, 60) }
    const fan = [6, 4, 3][lod], rig = {}
    for (const sd of [1, -1]) {
        // four lower shrouds a side (spec 1.3) from the hounds to the channel, the topmast shroud (2) from the stop over the
        // crosstrees' ends to the channel, the topmast and topgallant backstays (1 each) to the stool
        const S = sd > 0 ? 'port' : 'stbd', dl = new Mesh(), de = new Mesh(), cp = new Mesh(), shrouds = [], tms = [], back = [], nSh = 4, nTm = 2, nBk = 2
        const feet = []
        for (let k = 0; k < nSh + nTm + nBk; k++) feet.push(k < nSh + nTm ? CH.zs0 + 0.7 + (CH.zs1 - CH.zs0 - 1.4) * k / (nSh + nTm - 1) : MAST.z + 12.8 + 2.6 * (k - nSh - nTm))
        feet.forEach((zfk, k) => {
            const z = zm(zfk), x = xAt(z) + CW - 0.12, yC = yWaleTop(z) + CT
            const lower = [sd * x, yC + DEADEYE / 2 + 0.005, z], upper = [sd * x, yC + DEADEYE / 2 + 0.005 + 0.36, z]
            de.append(deadeye(lower)).append(deadeye(upper))
            dl.append(rope([add(lower, [0, DEADEYE / 2, 0]), add(upper, [0, -DEADEYE / 2, 0])], 0.018, 4, 1e-3))
            const yLow = yWaleTop(z) - wW - 0.05, pL = atHeight(sectionAt(outerRows, z), yLow)
            cp.append(prism([[-0.03, 0], [0.03, 0], [0.03, 0.016], [-0.03, 0.016]], [sd * x, yC - 0.001, z], [0, 0, 1], [sd, 0, 0], [sd * (pL.x + 0.02 - x), yLow - yC, 0]))
            const dR = k < nSh ? ROPE.shroud : k < nSh + nTm ? ROPE.tmShroud : ROPE.backstay, foot = add(upper, [0, DEADEYE / 2 + dR / 2 + 0.004, 0])
            if (k < nSh) { const yq = M.yH - 0.15 - 0.055 * k; shrouds.push([Rp([sd * (M.rAt(yq) + dR / 2 + 0.004), yq, M.z - 0.06 * (k - 1.5)]), foot]) }
            else if (k < nSh + nTm) { const j = k - nSh, yq = M.yStop - 0.2 - 0.05 * j, end = Rp([sd * (T.TB / 2 - 0.05), M.yTT + T.ct + dR / 2 + 0.004, (j ? T.zA + T.ct / 2 : T.zF + T.ct / 2)])
                tms.push([Rp([sd * (M.rAt(yq) + dR / 2 + 0.004), yq, M.z + 0.03 - 0.06 * j]), end, foot]) } // over the crosstree's end
            else { const j = k - nSh - nTm; back.push([j === 0 ? Rp([sd * (M.rAt(M.yStop - 0.35) + dR / 2 + 0.004), M.yStop - 0.35, M.z - 0.05]) : Rp([sd * (T.Rtg * 0.8 + dR / 2 + 0.004), T.yTgStop - 0.15, T.zTg - 0.02]), foot]) }
        })
        put(`deadeyes-${S}`, 'wood-raw', de, 30); if (lod < 2) put(`chain-plates-${S}`, 'steel-dark', cp, 20); if (lod === 0) put(`lanyards-${S}`, 'rope-tarred', dl, 60)
        ropeGroup(`shrouds-${S}`, 'rope-tarred', shrouds, ROPE.shroud, fan)
        ropeGroup(`topmast-shrouds-${S}`, 'rope-tarred', tms, ROPE.tmShroud, fan)
        ropeGroup(`backstays-${S}`, 'rope-tarred', back, ROPE.backstay, fan)
        rig[S] = {shrouds}
        if (lod === 0) allow(`deadeyes-${S}`, `lanyards-${S}`, 'the lanyards rove through them')
        if (lod < 2) {
            for (const ch of [`channel-${S}`, `stool-${S}`]) { b.run({op: 'boolean', object: ch, with: `chain-plates-${S}`, operation: 'DIFFERENCE', cutters: 'keep'}); allow(`chain-plates-${S}`, ch, 'through its edge'); b.touches(`chain-plates-${S}`, ch, 'in its notches') }
            allow(`chain-plates-${S}`, `deadeyes-${S}`, 'strapped round the lower deadeye')
            for (const hh of ctx.hulls) { allow(`chain-plates-${S}`, hh, 'bolted to the side'); b.touches(`chain-plates-${S}`, hh, 'on the side') }
            allow(`chain-plates-${S}`, 'wale', 'over the wale'); allow(`chain-plates-${S}`, 'sheer-strake', 'over the strake') }
        allow(`shrouds-${S}`, 'trestle-trees', 'over the trestle trees'); allow(`shrouds-${S}`, 'mast', 'their eyes round the masthead')
        allow(`topmast-shrouds-${S}`, 'crosstrees', 'rove through the crosstrees\' ends'); allow(`topmast-shrouds-${S}`, 'mast', 'their eyes round the pole'); allow(`topmast-shrouds-${S}`, 'stop-trees', 'over the trees')
        allow(`backstays-${S}`, 'mast', 'their eyes round the pole'); allow(`backstays-${S}`, `topmast-shrouds-${S}`, 'their eyes together round the topmast'); allow(`backstays-${S}`, 'stop-trees', 'over the trees'); allow(`backstays-${S}`, 'topgallant', 'its eye round the topgallant\'s stop')
        b.touches(`deadeyes-${S}`, `channel-${S}`, 'the lower deadeyes over the channel\'s edge'); b.touches(`deadeyes-${S}`, `stool-${S}`, 'over the stool\'s edge')
        if (lod === 0) { const lines = [], y0 = shrouds[0][1][1] + 0.5, y1 = shrouds[0][0][1] - 1.0
            for (let y = y0; y <= y1; y += 15 * IN) lines.push(shrouds.map(([h, f]) => add(lerp(f, h, (y - f[1]) / (h[1] - f[1])), [sd * (ROPE.shroud / 2 + ROPE.ratline / 2 - 0.004), 0, 0])))
            ropeGroup(`ratlines-${S}`, 'rope-tarred', lines, ROPE.ratline, 3); allow(`ratlines-${S}`, `shrouds-${S}`, 'seized to the shrouds (clove hitches)') }
    }
    // the topgallant shrouds (1 a side) from its stop to the stop crosstree's ends
    { const tgs = []; for (const sd of [1, -1]) tgs.push([Rp([sd * (T.Rtg * 0.8 + ROPE.tgShroud / 2 + 0.004), T.yTgStop - 0.3, T.zTg - 0.01]), Rp([sd * (T.tcw - 0.03), M.yStop + 0.22 + ROPE.tgShroud / 2 + 0.004, M.z - T.rP - 0.04])])
      ropeGroup('topgallant-shrouds', 'rope-tarred', tgs, ROPE.tgShroud, fan); allow('topgallant-shrouds', 'topgallant', 'their eyes round its stop'); allow('topgallant-shrouds', 'cap', 'boxes only') }
    // ---- stays: the forestay from the hounds to the bowsprit's collar just outside the stem; the topmast stay from under
    // the stop and the topgallant stay from its stop to the bowsprit's end (beside it and on its top)
    {   const bsR = sparR(BOWSPRIT.D, {at: 0.45, ends: 0.8, endsTop: 0.6}), onSpar = (s_, d, sign = 1) => add(add(bs.p0, mul(bs.d, s_ * BOWSPRIT.L)), mul(bs.up, sign * (bsR(s_) + d / 2 + 0.004)))
        const sOut = (zm(rabbetZ(HEAD) - SM) - bs.p0[2]) / bs.d[2] / BOWSPRIT.L + 0.04 // just forward of the stem's head
        const stays = [
            [Rp([0, M.yH - 0.2, M.z + M.rAt(M.yH - 0.2) + ROPE.stay / 2 + 0.004]), onSpar(sOut, ROPE.stay), ROPE.stay],
            [Rp([0, M.yStop - 0.28, M.z + M.rAt(M.yStop - 0.28) + ROPE.tmStay / 2 + 0.004]), add(add(bs.p0, mul(bs.d, 0.97 * BOWSPRIT.L)), [bsR(0.97) + ROPE.tmStay / 2 + 0.004, 0, 0]), ROPE.tmStay],
            [Rp([0, T.yTgStop - 0.2, T.zTg + T.Rtg * 0.8 + ROPE.tgStay / 2 + 0.004]), onSpar(0.985, ROPE.tgStay), ROPE.tgStay]]
        const sm = new Mesh(); for (const [a, c, d] of stays) sm.append(rope([a, c], d, fan)); put('stays', 'rope-tarred', sm, 60)
        allow('stays', 'mast', 'their eyes round the mast'); allow('stays', 'topgallant', 'its eye round the topgallant'); allow('stays', 'bowsprit', 'set up on the bowsprit')
        rig.stays = stays
        const yBob = 0.4, zBob = zm(foreFaceZ(DWL_F + 0.4 / FT + 0)) + ROPE.bobstay / 2 + 0.004 // (the keel frame's load line at the stem)
        const br = new Mesh().append(rope([onSpar(0.62, ROPE.bobstay, -1), [0, ym(DWL_F) + yBob, zBob]], ROPE.bobstay, fan))
        for (const sd of [1, -1]) { const zq = zm(2.2), yq = yWaleTop(zq) - wW / 2, pq = atHeight(sectionAt(outerRows, zq), yq), c = add(bs.p0, mul(bs.d, 0.6 * BOWSPRIT.L)), off = 3 * IN + ROPE.bsShroud / 2 + 0.02
            br.append(rope([add(c, [sd * (bsR(0.6) + ROPE.bsShroud / 2 + 0.004), 0, 0]), [sd * (pq.x + pq.nx * off), yq + pq.ny * off, zq]], ROPE.bsShroud, fan)) }
        put('bowsprit-rigging', 'rope-tarred', br, 60)
    }

    // ======== sails (set) or furled bundles ========
    const furled = P.sails === 'furled', nu = [24, 12, 6][lod], nv = [16, 8, 4][lod], ST = 4 * MM
    const sails = []
    const squareSail = (name, head, foot) => { // foot null: the course, its clews 2.2 m over the deck
        const H = yardAt[head], hw = H.L / 2 * 0.86
        const A = Rp([hw, H.y - H.D / 2 - 0.002, H.z]), B = Rp([-hw, H.y - H.D / 2 - 0.002, H.z])
        let C, D
        if (foot) { const Fy = yardAt[foot], fw = Fy.L / 2 * 0.9; D = Rp([fw, Fy.y + Fy.D / 2 + 0.002, Fy.z]); C = Rp([-fw, Fy.y + Fy.D / 2 + 0.002, Fy.z]) }
        else { const yF = M.yDeck + 2.2, fw = H.L / 2 * 0.95; D = [fw, yF, A[2] + 0.6]; C = [-fw, yF, A[2] + 0.6] }
        // (the foot's middle free of its yard, leaned 0.5 m forward (chosen) so the sail stands clear before the trees and the
        // cap: a straight foot, no roach)
        const Hh = A[1] - D[1], roach = 0, Hc = u => Hh, fwd = foot ? 0.5 : 0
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
        // the square course on the spread-yard, the topsail (cross-jack to topsail yard), the topgallant (topsail to
        // topgallant yard)
        squareSail('sail-course', 'yard-spread', null)
        squareSail('sail-topsail', 'yard-topsail', 'yard-crossjack')
        squareSail('sail-topgallant', 'yard-topgallant', 'yard-topsail')
        {   const g = yardAt.gaff, bm = yardAt.boom, off = (p, q, s) => add(p, mul(norm(sub(q, p)), s))
            const A = add(off(g.a, g.b, 0.25), [0, -GAFF.D / 2 - 0.004, 0]), B = add(off(g.b, g.a, 0.2), [0, -GAFF.D / 2 - 0.004, 0]), C = add(off(bm.b, bm.a, 0.3), [0, BOOM.D / 2 + 0.004, 0]), D = add(off(bm.a, bm.b, 0.25), [0, BOOM.D / 2 + 0.004, 0])
            foreAft('sail-main', [A, B, C, D], [-1, 0, 0], 0.45)
            allow('sail-main', 'gaff', 'laced to the gaff'); b.touches('sail-main', 'gaff', 'under it'); allow('sail-main', 'boom', 'laced to the boom'); b.touches('sail-main', 'boom', 'over it') }
        // the fore staysail on the forestay, the jib on the topmast stay: luff along the stay (just under it), the clews
        // sheeted to leeward (starboard), forward of the course
        for (const [name, st, s0, s1, cz, cx] of [['sail-staysail', rig.stays[0], 0.06, 0.55, 2.2, -0.6], ['sail-jib', rig.stays[1], 0.05, 0.45, 3.4, -1.6]]) {
            const [top_, low, dStay] = st, tack = lerp(low, top_, s0), head = lerp(low, top_, s1), perp = norm(cross([1, 0, 0], norm(sub(top_, low))))
            const off = p => add(p, mul(perp, -(dStay / 2 + 0.006)))
            const clew = [cx, M.yDeck + 1.6, M.z + cz]
            const headB = add(off(head), mul(norm(sub(clew, off(head))), 0.25))
            foreAft(name, [off(head), headB, clew, off(tack)], [-1, 0, 0], 0.45)
            allow(name, 'stays', 'hanked to its stay'); b.touches(name, 'stays', 'its luff along the stay') }
    } else {
        const bundle = (name, a, c, r) => { put(name, 'fabric-b', lathe(a, c, [[0, r * 0.5], [0.08, r], [0.92, r], [1, r * 0.5]], [12, 8, 6][lod]), 50); sails.push({name, kind: 'furled'}) }
        for (const [name, y] of [['sail-course', 'yard-spread'], ['sail-topsail', 'yard-topsail'], ['sail-topgallant', 'yard-topgallant']]) {
            const Y = yardAt[y], r = Math.min(0.14, Y.D * 0.9), hw = Y.L / 2 * 0.8, dz = r - Y.D / 2 + 0.003, dyy = Math.sqrt(Math.max(0, (Y.D / 2 + r + 0.003) ** 2 - dz * dz))
            bundle(name, Rp([-hw, Y.y + dyy, Y.z + dz]), Rp([hw, Y.y + dyy, Y.z + dz]), r); allow(name, y, 'furled on the yard'); b.touches(name, y, 'on its top') }
        const bm = yardAt.boom, n0 = norm(sub(bm.b, bm.a))
        bundle('sail-main', add(add(bm.a, mul(n0, 0.4)), [0, BOOM.D / 2 + 0.18 + 0.003, 0]), add(add(bm.b, mul(n0, -0.5)), [0, BOOM.D / 2 + 0.18 + 0.003, 0]), 0.18); allow('sail-main', 'boom', 'furled on it'); b.touches('sail-main', 'boom', 'on its top')
        const bsR2 = sparR(BOWSPRIT.D, {at: 0.45, ends: 0.8, endsTop: 0.6}), rH = 0.11, s0 = 0.62, s1 = 0.9
        bundle('sail-headsails', add(add(bs.p0, mul(bs.d, s0 * BOWSPRIT.L)), mul(bs.up, Math.max(bsR2(s0), bsR2(s1)) + rH + 0.003)), add(add(bs.p0, mul(bs.d, s1 * BOWSPRIT.L)), mul(bs.up, Math.max(bsR2(s0), bsR2(s1)) + rH + 0.003)), rH)
        allow('sail-headsails', 'bowsprit', 'stowed on it'); b.touches('sail-headsails', 'bowsprit', 'on its top')
    }

    // ======== deck gear ========
    {   const hatch = (name, zf0, zf1, hw) => { const z0 = zm(zf1), z1 = zm(zf0), y0 = deckTop((z0 + z1) / 2, hw) - 0.03, y1 = deckTop((z0 + z1) / 2, 0) + 0.25, t = 2.5 * IN
            put(`${name}-coaming`, 'wood-raw', frame(0, (z0 + z1) / 2, hw, (z1 - z0) / 2, hw - t, (z1 - z0) / 2 - t, y0 - 0.05, y1), 20)
            b.run({op: 'boolean', object: `${name}-coaming`, with: 'deck', operation: 'DIFFERENCE', cutters: 'keep'})
            restsOn(`${name}-coaming`, 'deck'); put(`${name}-grating`, 'wood-raw', boxMesh([-hw + 0.01, y1, z0 + 0.01], [hw - 0.01, y1 + 0.04, z1 - 0.01]), 20)
            allow(`${name}-coaming`, 'deck', 'on the deck (its feet in the camber)'); b.touches(`${name}-coaming`, 'deck', 'on the deck'); restsOn(`${name}-grating`, `${name}-coaming`); allow(`${name}-grating`, `${name}-coaming`, 'on it'); b.touches(`${name}-grating`, `${name}-coaming`, 'on it') }
        // (chosen) the main hatch abaft the mast and the after companion (no fore hatch: the windlass stands against the mast)
        hatch('hatch-main', MAST.z + 4.0, MAST.z + 10.0, 0.9); hatch('hatch-after', LBP - 15.0, LBP - 12.0, 0.5)
        for (const sd of [1, -1]) { const zP = zm(MAST.z + 2.2), yP = deckTop(zP, 0.6), nm = `pump-${sd > 0 ? 'port' : 'stbd'}`
            put(nm, 'wood-raw', lathe([sd * 0.6, yP - 0.3, zP], [sd * 0.6, yP + 0.9, zP], [[0, 0.12], [1, 0.1]], [12, 8, 6][lod]), 30)
            imp(`__hole-${nm}`, lathe([sd * 0.6, yP - 0.5, zP], [sd * 0.6, yP + 0.5, zP], [[0, 0.13], [1, 0.13]], [12, 8, 6][lod])); b.cut('deck', [`__hole-${nm}`])
            allow(nm, 'deck', 'through the deck to the well (its hole 10 mm round)'); b.touches(nm, 'deck', 'clear in its hole') }
        {   const zG = zm(MAST.z + 12.0), yG = deckTop(zG, 0.9)
            put('galley-stack', 'steel-dark', lathe([0.9, yG - 0.3, zG], [0.9, yG + 0.9, zG], [[0, 0.09], [0.92, 0.09], [0.93, 0.13], [1, 0.13]], [12, 8, 6][lod]), 30)
            imp('__hole-stack', lathe([0.9, yG - 0.5, zG], [0.9, yG + 0.5, zG], [[0, 0.1], [1, 0.1]], [12, 8, 6][lod])); b.cut('deck', ['__hole-stack'])
            allow('galley-stack', 'deck', 'through the deck (its hole 10 mm round)'); b.touches('galley-stack', 'deck', 'clear in its hole') }
        for (const sd of [1, -1]) { // catheads over the bow rails 30° forward of abeam, 0.22 m square, 2.0 m long (chosen)
            const zq = 3.2, zc = zm(zq), yc = ym(railY(zq)) + 3 * IN, xc = atHeight(sectionAt(outerRows, zc), ym(railY(zq)) - 0.05).x
            const d = [sd * Math.cos(Math.PI / 6), 0, Math.sin(Math.PI / 6)], p0 = [sd * (xc - 0.8), yc, zc], p1 = add(p0, mul(d, 2.0)), u = norm(cross(d, [0, 1, 0])), w = 0.11
            const m = outward(grid([p0, p1].map(p => [add(p, mul(u, w)), add(p, mul(u, -w)), add(add(p, mul(u, -w)), [0, 0.22, 0]), add(add(p, mul(u, w)), [0, 0.22, 0])]), {closed: true, capStart: true, capEnd: true}))
            const nm = `cathead-${sd > 0 ? 'port' : 'stbd'}`, rl = `rail-${sd > 0 ? 'port' : 'stbd'}`; put(nm, 'wood-raw', m, 20)
            b.run({op: 'boolean', object: nm, with: rl, operation: 'DIFFERENCE', cutters: 'keep'}); allow(nm, rl, 'let over the rail'); b.touches(nm, rl, 'on it') }
    }
    // ======== the rudder, its stock and the tiller (turning about the post's line, raked with the keel's drag) ========
    {   const zAx = zm(LBP + POST_M) - 0.002 - F(0.33)
        const yb = ym(-KEEL_D) + 0.02, yt = ym(YW - 0.2), wB = F(2.4), wT = F(1.3)
        const half = y => F(0.18 + 0.1 * (y - yb) / (yt - yb)) // inside its fore edge's round, so it turns clear of the post
        const rings = []; for (let i = 0; i <= 6; i++) { const y = yb + (yt - yb) * i / 6, w = wB + (wT - wB) * i / 6, h = half(y); rings.push([[h, y, zAx], [h, y, zAx - w], [-h, y, zAx - w], [-h, y, zAx]]) }
        const blade = outward(grid(rings, {closed: true, capStart: true, capEnd: true}))
        const fore = lathe([0, yb, zAx], [0, yt, zAx], [[0, F(0.2)], [1, F(0.3)]], [12, 8, 6][lod])
        const yTill = ym(deckSide(LBP)) + 0.9
        put('rudder', 'wood-raw', new Mesh().append(blade).append(fore), 20)
        put('rudder-stock', 'wood-raw', lathe([0, yt - 0.3, zAx], [0, yTill + 0.12, zAx], [[0, F(0.28)], [1, F(0.24)]], [12, 8, 6][lod]), 30)
        put('tiller', 'wood-raw', spar([0, yTill, zAx + F(0.24)], [0, yTill + 0.25, zAx + F(6.5)], 0.13, [10, 8, 6][lod], {at: 0.05, ends: 0.55}), 30)
        allow('rudder-stock', 'rudder', 'the stock is the rudder\'s main piece'); allow('tiller', 'rudder-stock', 'its end mortised through the rudder head')
        imp('__helm', lathe([0, yt - 0.5, zAx], [0, yTill, zAx], [[0, F(0.38)], [1, F(0.38)]], [12, 8, 6][lod]))
        for (const h of [...ctx.hulls, 'transom', 'deck']) b.run({op: 'boolean', object: h, with: '__helm', operation: 'DIFFERENCE', cutters: 'keep'})
        b.run({op: 'delete', object: '__helm'})
        for (const q of [...ctx.hulls, 'transom', 'deck', 'sternpost', 'keel', 'taffrail']) for (const n of ['rudder', 'rudder-stock', 'tiller']) { allow(n, q, 'boxes only'); b.touches(n, q, 'clear (through the helm port, 0.1 ft round)') }
        allow('tiller', 'boom', 'boxes only'); b.touches('tiller', 'boom', 'clear (the boom over it)')
        b.attach('rudder-stock', 'rudder'); b.attach('tiller', 'rudder')
        b.moves('rudder', W([0, 0, zAx]), TURN([0, 1, 0]), [-35, -20, 20, 35])
    }

    // ======== the pairs whose boxes meet: each checked for a real intersection (touches) unless it overlaps by design ========
    {   const names = [...BB.keys()], meets = (a, c) => [0, 1, 2].every(i => a[0][i] <= c[1][i] && c[0][i] <= a[1][i])
        const m = (n, pat) => pat.endsWith('*') ? n.startsWith(pat.slice(0, -1)) : n === pat
        const isIntended = (a, c) => intended.some(([p, q]) => (m(a, p) && m(c, q)) || (m(a, q) && m(c, p)))
        for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) { const a = names[i], c = names[j]
            if (a.startsWith('windlass/') && c.startsWith('windlass/')) continue
            if (meets(BB.get(a), BB.get(c)) && !isIntended(a, c)) { b.allowOverlap(a, c, 'boxes only'); b.touches(a, c, 'clear') } }
    }
    // ======== checks: spars, the mast's place and rake, camber, envelope, resting ========
    const spars = [['mast', MAST.L], ...YARDS.map(y => [y.n, y.L]), ['boom', BOOM.L], ['gaff', GAFF.L], ['bowsprit', BOWSPRIT.L]]
    b.verify(`spars: ${spars.length} lengths by Steel's sloop rules (each mesh's extent along its own axis, JS), ±5 mm; the topgallant mast ${TG.toStop.toFixed(3)} m heel to stop`, [], () => {
        const bad = [], got = spars.map(([n, want]) => { const V = meshOf.get(n).V, [a0, a1, raked] = axes.get(n), p0 = raked ? Rp(a0) : a0, p1 = raked ? Rp(a1) : a1, d = norm(sub(p1, p0))
            const ts = V.map(p => dot(sub(p, p0), d)), l = Math.max(...ts) - Math.min(...ts)
            if (Math.abs(l - want) > 5 * MM) bad.push(`${n} ${l.toFixed(3)} vs ${want.toFixed(3)}`); return l })
        const tgStop = T.yTgStop - T.yTgHeel; if (Math.abs(tgStop - TG.toStop) > 5 * MM) bad.push('topgallant to its stop')
        return {got: bad.length ? bad.join('; ') : `all within 5 mm (mast ${got[0].toFixed(3)} m, boom ${got[5].toFixed(3)} m, bowsprit ${got[7].toFixed(3)} m steeved ${bs.steeve.toFixed(1)}°)`, want: '±5 mm', ok: !bad.length} })
    b.verify('the mast: abaft the fore perpendicular at the deck 1/3 of the length (Steel) ±10 mm; raked 2° ±0.2° from square to the load line', [], () => {
        const p0 = W(Rp([0, M.yHeel - M.dy, M.z])), p1 = W(Rp([0, M.yTop - M.dy, M.z])), pd = Rp([0, M.yDeck - M.dy, M.z]), at = zf(pd[2]) * FT, want = MAST.z * FT
        const rake = Math.atan2(p0[2] - p1[2], p1[1] - p0[1]) * 180 / Math.PI
        return {got: `${at.toFixed(3)} m along the keel, ${rake.toFixed(2)}°`, want: `${want.toFixed(3)}, 2°`, ok: Math.abs(at - want) <= 0.01 && Math.abs(rake - MAST.rake) <= 0.2} })
    if (sails.some(s => s.front)) b.verify('sails: camber 10 ± 0.5% of the chord, the draft at the middle (square, ±5%) or 45 ± 3% (fore-and-aft)', [], () => {
        const bad = [], got = []
        for (const s of sails.filter(q => q.front)) { const c = s.kind === 'square' ? camberOf(s.front, 'v', Math.floor(s.front[0].length / 2)) : camberOf(s.front, 'u', s.front.length - 1)
            const ok = Math.abs(c.ratio - 0.10) <= 0.005 && (s.kind === 'square' ? Math.abs(c.pos - 0.5) <= 0.05 : Math.abs(c.pos - 0.45) <= 0.03); got.push(`${s.name.replace('sail-', '')} ${(c.ratio * 100).toFixed(1)}% at ${(c.pos * 100).toFixed(0)}%`); if (!ok) bad.push(s.name) }
        return {got: got.join(', '), want: '10 ± 0.5%', ok: !bad.length} })
    // (the breadth: the table of bodies gives 8'3" a side at dead-flat, 16'6" moulded, where the table of dimensions says
    // 16'4" moulded and 16'8" extreme; the bodies are the truth of the hull, the plank 2 in (the dimensions' difference))
    const B_OUT = 2 * (steel(SLOOP.halfBreadth) * FT + PLANK)
    b.verify(`envelope: the extreme length along the keel, the stem's head to the taffrail, 56-1 (17.094 m) ±0.03 m; the breadth over the planking, the table's 16'6" moulded and 2 in plank a side, 16'10" (${B_OUT.toFixed(3)} m) ±0.01 m (JS, the meshes)`, [], () => {
        const zs = ['stem', 'taffrail'].flatMap(n => meshOf.get(n).V.map(p => p[2])), Lx = Math.max(...zs) - Math.min(...zs)
        const Bx = 2 * Math.max(...ctx.outer.flat().map(p => p[0]))
        return {got: `${Lx.toFixed(3)} m; ${Bx.toFixed(3)} m (Steel's dimensions: 16'8", 5.080 m)`, want: `17.094 ±0.03; ${B_OUT.toFixed(3)} ±0.01`, ok: Math.abs(Lx - 17.094) <= 0.03 && Math.abs(Bx - B_OUT) <= 0.01} })
    {   const cmds = []; rests.forEach(([a, c, d], i) => cmds.push({op: 'duplicate', object: a, name: `__r${i}`}, {op: 'transform', object: `__r${i}`, move: mul(norm(TURN(d)), 0.5 * MM)},
            {op: 'boolean', object: `__r${i}`, with: c, operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'topology', object: `__r${i}`}, {op: 'delete', object: `__r${i}`}))
        b.verify(`resting: ${rests.length} parts each on its support (a copy moved 0.5 mm toward it meets it)`, cmds, r => {
            const bad = rests.filter((_, i) => !((r[i * 5 + 3]?.data?.[0]?.volume ?? 0) > 1e-15)).map(([a, c]) => `${a} on ${c}`)
            return {got: bad.length ? `apart: ${bad.join(', ')}` : 'all', want: 'all', ok: !bad.length} }) }
    b.verify(`the windlass ${(zWf).toFixed(2)} ft abaft the fore perpendicular (the deck's inside first ${(WL_W + 0.1).toFixed(2)} m wide); the deck's slope there to the load line, fore and aft`, [], () => {
        return {got: `${WLS.slope.toFixed(2)}° (the windlass squared to it; its bitts stepped through the deck)`, want: 'recorded', ok: true} })
    b.run({op: 'delete', object: ['__inner', '__outer']})
    b.budget([60000, 25000, 9000][lod])
    return b
}
