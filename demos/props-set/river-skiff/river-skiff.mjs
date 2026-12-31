/**
 * river-skiff: a St. Lawrence River skiff, 15 ft, lapstrake (boats-set.spec.md 1.4).
 *
 * Truth: HAER NY-561, St. Lawrence River Skiff 1980.004 (Antique Boat Museum): sheet 1 "Lines" and its table of offsets
 * (hull-kit/offsets.mjs SKIFF; the keel, both stems and the sheer digitised from the same sheet's sheer plan) and the
 * data pages: 14'11 7/8" by 3'3 1/4"; "clinker-style with cedar planking over oak ribs and sawn, one-piece stems"; "a
 * double-ended, lap strake rowboat with a flat plank serving as its keel ... normally six or seven planking strakes";
 * 5/16" white cedar; two rowing stations with tholepins; 7 1/2 ft oars.
 *
 * Built as it is: seven strakes a side lined off equally in girth at every station (the lining-off, chosen), each lapping
 * outside the one below over a 19 mm land with a step of its thickness (the table is the lands' envelope); the flat keel
 * plank; the two sawn stems; steamed ribs inside every 0.15 m; the outwale along the sheer; short varnished decks at both
 * ends; two thwarts on their risers; floorboards; tholepins; a pair of oars shipped on the thwarts.
 * Frame: metres, y up, bow +z, port +x; y = 0 the waterline solved for 225 kg (the boat 65 kg and two of 80 kg, chosen) in
 * fresh water; z = 0 the middle of the planking's length.
 */
import {MM, IN} from '../lib.mjs'
import {FT, fi, pchip, lin, ribAt, sectionAt, atHeight} from '../hull-kit/hull-kit.mjs'
import {haerHull} from '../hull-kit/haer.mjs'
import {hullFns, slabMesh, insetInner, makeDeck} from '../hull-kit/fitout.mjs'
import {Mesh, grid, outward, prism, revolve, importMesh, boxMesh, rotMat, transform} from '../hull-kit/mesh.mjs'
import {SKIFF as K} from '../hull-kit/offsets.mjs'
import {oarParts, PIVOT, L as OAR_L} from '../oar/oar.mjs'

export const meta = {id: 'river-skiff', label: 'St. Lawrence River skiff (15 ft, lapstrake)', ground: false, originPart: 'strake-7', colors: {'wood-raw': '#c79a68'}}

const T = 5 / 16 * IN, NS = 7, KEEL_T = 0.75 * IN // strakes 5/16" (data pages); seven; the keel plank's thickness (chosen)
// the keel plank 3 1/4 in wide amidships, narrowing to 1 1/2 in at the end stations (where the table's 3 in waterline is
// 1 3/8 in from the centre line); the stems sided 1 1/2 in (chosen)
const keelHW = zf => (0.75 + (1.625 - 0.75) * Math.sin(Math.PI * Math.max(0, Math.min(1, (zf - 1.25) / 12.5))) ** 0.5) * IN, STEM_HW = 0.75 * IN

export function table() {
    const z = K.stations.map(fi), kb = pchip(K.keelBottom.map(p => p[0]), K.keelBottom.map(p => p[1])), sp = pchip(K.sheerProfile.map(p => p[0]), K.sheerProfile.map(p => p[1]))
    return {
        z, rabbet: z.map(zz => ({x: keelHW(zz) / FT, y: kb(zz) + KEEL_T / FT})),
        buttocks: Object.entries(K.buttocks).map(([b, hs]) => [fi(b), hs.map(fi)]), waterlines: Object.entries(K.waterlines).map(([w, hb]) => [fi(w), hb.map(fi)]),
        sheer: z.map((zz, s) => K.sheer[s] ? {x: fi(K.sheerHB[s]), y: fi(K.sheer[s])} : {x: fi(K.sheerHB[s]), y: sp(zz), fromProfile: true}),
        keelBottom: kb, sheerProfile: sp,
    }
}

export function build(b) {
    const lod = b.lod, t0 = table()
    const m = [4, 3, 1][lod], N = NS * m + 1 // girth rows: m a strake, so the strakes' edges are rows (a land is one row)
    // the stems' rabbets: each face set in by the stem's moulding, 0.15 ft (chosen), onto the keel at the end stations
    const rabB = K.bowFront.filter(([, y]) => y > 0.30).map(([z, y]) => [z + 0.15, y]).concat([[0.90, 0.30], [t0.z[0], t0.rabbet[0].y]])
    const rabS = K.sternFront.filter(([, y]) => y > 0.30).map(([z, y]) => [z - 0.15, y]).concat([[14.10, 0.30], [t0.z.at(-1), t0.rabbet.at(-1).y]])
    // hand-faired: buttock 0-6-0 at station 9 down 2.5 mm; it (0-3-1 at 6 in) and waterline 0-3-0's 0-6-2 (at 3 in) cannot both
    // lie on a bottom that rises outward from the keel (the scan's 1/8 in)
    const tL = {...t0, buttocks: t0.buttocks.map(([bx, hs]) => [bx, [...hs]])}, dB = -2.5 * MM / FT
    tL.buttocks[0][1][8] += dB
    const ctx = haerHull(b, t0, {loftTable: tL, handFaired: [{row: 'B 0.500', s: 8, from: t0.buttocks[0][1][8], to: t0.buttocks[0][1][8] + dB, why: 'against WL 0-3-0 there'}],
        bow: {rabbet: rabB, sheer: K.sheerProfile.filter(([z]) => z < t0.z[0] + 0.01), zHead: 0.17, sheerHBHead: STEM_HW / FT},
        stern: {rabbet: rabS, sheer: K.sheerProfile.filter(([z]) => z > t0.z.at(-1) - 0.01), zHead: 14.82, sheerHBHead: STEM_HW / FT},
        counts: [N, N, N], per: [2, 1, 1], nEnd: [6, 3, 2], plank: T, envelopeOnly: true,
        load: 0.225, loadNote: 'the boat 65 kg and two of 80 kg in fresh water (chosen)', lodDist: [14.4, 43.2], fairWLs: [0.75, 0.5],
    })
    const {zm, ym, colZ, colX, shellRows} = ctx, R = shellRows, K0 = colZ.length
    // ---- the strakes: per column, each girth row's inward normal; a strake's outer face is the envelope at its land and
    // steps in to the plank's thickness where the next strake laps it (LOD 2: flush, the lands a crease)
    const nrm = R.map((row, i) => row.map((p, k) => { const a = R[Math.max(0, i - 1)][k], c = R[Math.min(N - 1, i + 1)][k], tx = c[0] - a[0], ty = c[1] - a[1], l = Math.hypot(tx, ty) || 1; return [-ty / l, tx / l] }))
    const at = (i, k, d) => [R[i][k][0] + nrm[i][k][0] * d, R[i][k][1] + nrm[i][k][1] * d, R[i][k][2]]
    const stepOut = (k, i) => { // the outer face's inset of strake k (1..7) at row i
        if (lod === 2 || k === NS) return 0
        const i0 = m * (k - 1), i1 = m * k - 1
        return i <= i0 ? 0 : i >= i1 ? T : T * (i - i0) / (i1 - i0)
    }
    const strakeTop = []
    for (let k = 1; k <= NS; k++) {
        const a = k === 1 ? 0 : (lod === 2 ? m * (k - 1) : m * (k - 1) - 1), bRow = m * k
        const mesh = new Mesh()
        for (const sd of [1, -1]) {
            const rings = []
            for (let c = 0; c < K0; c++) {
                const out = [], inn = []
                for (let i = a; i <= bRow; i++) { const so = stepOut(k, i); out.push(at(i, c, so)); inn.push(at(i, c, so + T)) }
                if (k === 1) { const p0 = inn[0], p1 = inn[1], xe = colX[c]; if (p0[0] > xe + 1e-9 && Math.abs(p1[0] - p0[0]) > 1e-9) { const f = (xe - p0[0]) / (p1[0] - p0[0]); inn[0] = [xe, p0[1] + (p1[1] - p0[1]) * f, p0[2]] } else inn[0] = [xe, p0[1], p0[2]] }
                for (const q of inn) q[0] = Math.max(q[0], colX[c]) // never inside the keel's or stem's side
                if (k === 1) strakeTop[c] = inn[0][1]
                rings.push([...out, ...inn.reverse()].map(([x, y, z]) => [sd * x, y, z]))
            }
            mesh.append(outward(grid(rings, {closed: true, capStart: true, capEnd: true})))
        }
        importMesh(b, `strake-${k}`, 'wood-raw', mesh, {smooth: 50})
        if (k > 1) { b.allowOverlap(`strake-${k}`, `strake-${k - 1}`, lod === 2 ? 'edge to edge' : 'the land: it laps outside the strake below'); b.touches(`strake-${k}`, `strake-${k - 1}`, 'on the land') }
        for (let j = 1; j < k - 1; j++) b.allowOverlap(`strake-${k}`, `strake-${j}`, 'boxes only')
    }
    // ---- the keel plank: flat, under the garboards from station 1 to station 11, its sides taking the garboards' edges
    const colTop = strakeTop.map(y => y + 0.5 * IN)
    const zOf = c => ctx.zMid - colZ[c] / FT
    const ksK = colZ.map((_, c) => c).filter(c => zOf(c) >= t0.z[0] - 1e-6 && zOf(c) <= t0.z.at(-1) + 1e-6)
    importMesh(b, 'keel-plank', 'wood-raw', outward(grid(ksK.map(c => { const hw = colX[c], bt = ym(t0.keelBottom(zOf(c))), z = colZ[c]; return [[hw, bt, z], [hw, colTop[c], z], [-hw, colTop[c], z], [-hw, bt, z]] }), {closed: true, capStart: true, capEnd: true})), {smooth: 20})
    // ---- the stems: sawn one piece each, from the face (digitised) down to the keel plank at the end station, up the
    // columns' plank-edge tops
    const stem = (front, ks, kEnd) => {
        const poly = [...front.map(([z, y]) => [zm(z), ym(y)]), [colZ[kEnd], ym(t0.keelBottom(zOf(kEnd)))], ...ks.map(c => [colZ[c], colTop[c]]), [colZ[ks.at(-1)], ym(front[0][1])]]
        const hw = colX[ks.at(-1)] // the stem's siding: the rabbet's half-breadth at its head (the end columns')
        return prism(poly, [-hw, 0, 0], [0, 0, 1], [0, 1, 0], [2 * hw, 0, 0])
    }
    const ksBow = colZ.map((_, c) => c).filter(c => zOf(c) <= t0.z[0] + 1e-6).sort((a, c) => colZ[c] - colZ[a])
    const ksStern = colZ.map((_, c) => c).filter(c => zOf(c) >= t0.z.at(-1) - 1e-6).sort((a, c) => colZ[a] - colZ[c])
    importMesh(b, 'stem', 'wood-raw', stem(K.bowFront, ksBow, ksK[0]), {smooth: 20})
    importMesh(b, 'sternpost', 'wood-raw', stem(K.sternFront, ksStern, ksK.at(-1)), {smooth: 20})
    for (const s of ['stem', 'sternpost']) { b.touches(s, 'keel-plank', 'scarfed to the keel plank'); b.allowOverlap(s, 'keel-plank', 'the scarf') }
    for (let k = 1; k <= NS; k++) for (const s of ['keel-plank', 'stem', 'sternpost']) { b.allowOverlap(`strake-${k}`, s, 'the hood ends and the garboard in the rabbet'); b.touches(`strake-${k}`, s, 'on its sides') }
    // the lands' envelope: the strakes' outer lands lie on it (the table's surface), the faces between step in
    void lin; void sectionAt; void atHeight
    // ---- the outwale: a varnished rubbing strip 1 x 3/4 in along the sheer, outside the sheer strake, stem to stem
    {   const ow = new Mesh()
        // its inner face on the sheer strake's outer face (0.2 mm off) from the sheer down 1 in, its outer face 3/4 in out
        for (const sd of [1, -1]) ow.append(outward(grid(colZ.map((z, c) => {
            const rows = []; for (let i = N - 1; i >= N - 1 - [2, 1, 1][lod]; i--) rows.push(i) // about an inch of the strake's top
            const inner = rows.map(i => at(i, c, -0.2 * MM)), outer = rows.map(i => at(i, c, -0.2 * MM - 0.75 * IN))
            const ring = [...inner, ...outer.reverse()]
            return ring.map(([x, y]) => [sd * Math.max(x, colX[c] + 0.5 * MM), y, z])
        }).slice(1, -1), {closed: true, capStart: true, capEnd: true})))
        importMesh(b, 'gunwale', 'wood-varnish', ow, {smooth: 40})
        b.allowOverlap('gunwale', 'strake-7', 'fastened on the sheer strake'); b.touches('gunwale', 'strake-7', 'on the sheer strake, 0.2 mm off'); for (const q of ['strake-*', 'stem', 'sternpost', 'keel-plank']) b.allowOverlap('gunwale', q, 'boxes only')
    }
    // ---- ribs (LOD 0; inside, 16 mm is a pixel at 14 m): steamed oak 16 x 10 mm every 0.15 m (chosen) inside the strakes
    if (lod === 0) {
        const inner = R.map((row, i) => row.map((_, c) => { let best = null; for (let k = 1; k <= NS; k++) { const a = k === 1 ? 0 : m * (k - 1) - 1; if (i < a || i > m * k) continue; const q = at(i, c, stepOut(k, i) + T); if (!best || q[0] < best[0]) best = q } return best }))
        const ribs = [new Mesh(), new Mesh()]
        for (let z = zm(t0.z[0] + 0.3); z > zm(t0.z.at(-1) - 0.3); z -= 0.15) for (const [j, sd] of [[0, 1], [1, -1]]) ribs[j].append(ribAt(inner.slice(1), z, N - 4, 16 * MM, 10 * MM, [1.5, 3][lod] * MM, sd, lod === 0 ? 2 : 1))
        importMesh(b, 'ribs-port', 'wood-raw', ribs[0], {smooth: 30}); importMesh(b, 'ribs-stbd', 'wood-raw', ribs[1], {smooth: 30})
        b.allowOverlap('ribs-port', 'ribs-stbd', 'boxes only')
        for (const r of ['ribs-port', 'ribs-stbd']) for (let k = 1; k <= NS; k++) { b.allowOverlap(r, `strake-${k}`, 'boxes only: bent inside the strakes (clench nailed), 1.5 mm off'); b.touches(r, `strake-${k}`, 'inside the strake') }
        for (const r of ['ribs-port', 'ribs-stbd']) { for (const q of ['keel-plank', 'gunwale', 'stem', 'sternpost']) b.allowOverlap(r, q, 'boxes only'); b.touches(r, 'keel-plank', 'clear') }
    }

    // ======== fit-out (chosen sizes; the data pages name them): decks at both ends, two thwarts, floorboards, tholepins,
    // a pair of oars shipped on the thwarts ========
    const {sheerY, innerHB} = hullFns(ctx)
    const xs = lod < 2 ? [-0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6] : [-0.6, 0, 0.6]
    const deckTop = (z, x) => sheerY(z) - 0.25 * IN + 1.0 * IN * (1 - (x / Math.max(0.1, innerHB(z, sheerY(z) - 0.02))) ** 2)
    // the decks: from each stem to 2.4 ft in (their after edges cut straight), varnished cedar 3/8 in
    for (const [n, za, zb] of [['deck-fore', 0.0, 2.4], ['deck-aft', 12.6, 15.0]]) {
        const zs = colZ.filter(z => z <= zm(za) && z >= zm(zb)); if (zs.length < 2) continue
        makeDeck(b, ctx, {name: n, slot: 'wood-varnish', zs: [Math.min(zm(za), zs[0]), ...zs.slice(1, -1), Math.max(zm(zb), zs.at(-1))], xs, topF: deckTop, thick: 0.375 * IN})
        b.run({op: 'boolean', object: n, with: n === 'deck-fore' ? 'stem' : 'sternpost', operation: 'DIFFERENCE', cutters: 'keep'}) // notched round the stem's head
        for (let k = 1; k <= NS; k++) b.allowOverlap(n, `strake-${k}`, 'laid inside the sheer strake'); b.touches(n, 'strake-7', 'its edge on the sheer strake\'s inside')
        for (const q of ['stem', 'sternpost', 'keel-plank', 'gunwale', 'ribs-*']) b.allowOverlap(n, q, 'boxes only'); b.touches(n, lod === 0 ? 'ribs-port' : 'strake-6', 'clear')
        b.touches(n, 'stem', 'clear of the stem'); b.touches(n, 'sternpost', 'clear of the post')
    }
    // floorboards: a slab 3/8 in thick 0.20 ft over the keel's underside, inside the ribs (chosen), from 3 to 12 ft
    const FLOOR = ym(0.20) + 0.375 * IN
    if (lod < 2) { // LOD 2: the floorboards are the strakes' own wood under the thwarts at 43 m: left out
    importMesh(b, '__in-floor', null, insetInner(ctx, T + 10 * MM + 6 * MM))
    importMesh(b, 'floorboards', 'wood-raw', slabMesh([zm(3.0), ...colZ.filter(z => z < zm(3.0) && z > zm(12.0)), zm(12.0)], xs, () => FLOOR, 0.375 * IN), {smooth: 20})
    b.run({op: 'boolean', object: 'floorboards', with: '__in-floor', operation: 'INTERSECT'})
    b.allowOverlap('floorboards', 'keel-plank', 'laid on the keel plank'); b.touches('floorboards', 'keel-plank', 'on the keel plank')
    for (const q of ['strake-*', 'ribs-*']) b.allowOverlap('floorboards', q, 'boxes only'); b.touches('floorboards', 'strake-1', 'clear of the garboard'); b.touches('floorboards', 'strake-2', 'clear') }
    // the thwarts: cypress 7/8 x 8 in at 4.6 and 8.6 ft (the rowing stations), on risers along the strakes' inside 7 in
    // under the sheer (chosen)
    const thw = [4.6, 8.6], RIS = 7 * IN
    const inAt = (z, y) => { const p = atHeight(sectionAt(R, z), y); return p ? p.x : 0 }
    {   const ris = new Mesh(), ry = z => sheerY(z) - RIS
        const zz = [zm(3.6), ...colZ.filter(z => z < zm(3.6) && z > zm(9.6)), zm(9.6)]
        for (const sd of [1, -1]) ris.append(outward(grid(zz.map(z => { const y = ry(z), x0 = inAt(z, y) - 2 * T - (lod === 0 ? 10 * MM : 0) - 3 * MM, x1 = inAt(z, y - 1.25 * IN) - 2 * T - (lod === 0 ? 10 * MM : 0) - 3 * MM
            return [[sd * x1, y - 1.25 * IN, z], [sd * x0, y, z], [sd * (x0 - 0.75 * IN), y, z], [sd * (x1 - 0.75 * IN), y - 1.25 * IN, z]] }), {closed: true, capStart: true, capEnd: true})))
        importMesh(b, 'risers', 'wood-raw', ris, {smooth: 30})
        for (const q of ['strake-*', 'ribs-*', 'keel-plank', 'gunwale', 'floorboards']) b.allowOverlap('risers', q, 'boxes only (screwed through the ribs)'); b.touches('risers', 'strake-5', 'clear'); b.touches('risers', 'strake-6', 'clear')
        const thwTop = []
        for (const [i, zf] of thw.entries()) {
            const z = zm(zf), w = 4 * IN, y = Math.max(ry(z - w), ry(z + w)), xr = Math.min(inAt(z - w, y), inAt(z + w, y)) - 2 * T - (lod === 0 ? 10 * MM : 0) - 3 * MM - 0.75 * IN - 2 * MM
            importMesh(b, `thwart-${i + 1}`, 'wood-raw', boxMesh([-xr, y, z - w], [xr, y + 0.875 * IN, z + w])); thwTop.push(y + 0.875 * IN)
            b.allowOverlap(`thwart-${i + 1}`, 'risers', 'on its risers'); b.touches(`thwart-${i + 1}`, 'risers', 'on the risers')
            for (const q of ['strake-*', 'ribs-*', 'keel-plank', 'gunwale', 'floorboards']) b.allowOverlap(`thwart-${i + 1}`, q, 'boxes only'); b.touches(`thwart-${i + 1}`, 'strake-6', 'clear'); b.touches(`thwart-${i + 1}`, 'strake-7', 'clear')
        }
        // tholepins: a pair each side at each station (1.0 ft abaft the thwart, 2 1/2 in apart), in the gunwale's top
        // (LOD 2: their 0.6 in is under half a pixel at 43 m: left out)
        const pins = new Mesh()
        if (lod < 2) {
        for (const zf of thw) for (const sd of [1, -1]) for (const dz of [-1.25 * IN, 1.25 * IN]) {
            const z = zm(zf + 1.0) + dz, c = nearC(colZ, z), p = R[N - 1][c], xg = p[0] + 0.375 * IN, yg = p[1]
            pins.append(revolve([[0, yg], [0.3 * IN, yg], [0.3 * IN, yg + 5 * IN], [0.25 * IN, yg + 5.3 * IN], [0, yg + 5.3 * IN]], [8, 6, 4][lod], {center: [sd * xg, 0, z]}))
        }
        importMesh(b, 'tholepins', 'wood-raw', pins, {smooth: 40})
        b.allowOverlap('tholepins', 'gunwale', 'driven into the gunwale'); b.allowOverlap('tholepins', 'strake-*', 'boxes only'); b.allowOverlap('tholepins', 'ribs-*', 'boxes only') }
        // the oars, shipped: lying fore and aft on the thwarts, a little either side of the middle (the oar model's parts)
        // (on the higher thwart, the forward one; its loom's leather 24.5 mm in radius lies on it)
        const yO = Math.max(...thwTop) + 0.0225 + 2 * MM + 0.2 * MM
        for (const [n, sd] of [['oar-l', 1], ['oar-r', -1]]) {
            for (const p of oarParts(lod)) { // the oar along +x turned to lie along z (blade aft), placed on the thwarts
                const q = new Mesh().append(p.mesh); q.V = q.V.map(([x, y, z]) => [sd * 0.30 * FT + z, yO + y, zm(6.6) - (x + PIVOT - OAR_L / 2)])
                const nm = `${n}-${p.name}`; importMesh(b, nm, p.slot, q, {smooth: 50})
                for (const qq of ['thwart-*', 'risers', 'strake-*', 'ribs-*', 'floorboards', 'keel-plank', 'gunwale', 'tholepins', 'oar-*', 'deck-*']) b.allowOverlap(nm, qq, 'boxes only (shipped on the thwarts)')
                for (const t of ['thwart-1', 'thwart-2']) b.touches(nm, t, 'on (or over) the thwart')
            }
            for (const [a, c] of [['handle', 'loom'], ['loom', 'blade'], ['blade', 'tip'], ['leather', 'loom']]) b.touches(`${n}-${a}`, `${n}-${c}`, 'one oar')
        }
    }
    void Mesh; void rotMat; void transform; void oarParts; void PIVOT; void OAR_L; void revolve; void boxMesh
    b.budget([25000, 10000, 3000][lod])
    return b
}

const nearC = (colZ, z) => { let best = 0; colZ.forEach((v, k) => { if (Math.abs(v - z) < Math.abs(colZ[best] - z)) best = k }); return best }
