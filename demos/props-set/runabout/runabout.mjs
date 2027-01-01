/**
 * runabout: a 1920s mahogany runabout, 33 ft (boats-set.spec.md 1.7).
 *
 * Truth: HAER NY-549 (Baby Gar runabout, 1927): sheet 4 "Lines" and its table of offsets (hull-kit/offsets.mjs BABYGAR:
 * a hard chine, a vee bottom to the centreline; the stem digitised from the same sheet), sheet 1 (outboard and inboard
 * profiles: the windscreen, the wheel, the engine's raised hatch with three ports a side, the cockpits, the flagstaff) and
 * the data pages: 33 ft, beam 6'11"; mahogany planking over oak frames; a V-12 engine, one three-bladed propeller. Only
 * this boat's lines were found: the model takes its hull lines and nothing else (no name, badge or plate; spec 9).
 *
 * Frame: metres, y up, bow +z, port +x; y = 0 the waterline solved for 2,700 kg in fresh water (no weight read: chosen);
 * z = 0 the middle of the planking's length.
 */
import {MM, IN} from '../lib.mjs'
import {FT, fi, outerSolid, skinStrip} from '../hull-kit/hull-kit.mjs'
import {haerHull} from '../hull-kit/haer.mjs'
import {hullFns, slabMesh, openingCutter, insetInner, coamingSide, makeDeck} from '../hull-kit/fitout.mjs'
import {Mesh, grid, outward, prism, revolve, tube, importMesh, boxMesh} from '../hull-kit/mesh.mjs'
import {BABYGAR as G} from '../hull-kit/offsets.mjs'

export const meta = {id: 'runabout', label: 'Mahogany runabout (1920s, 33 ft)', ground: false, originPart: 'hull', colors: {'door-paint': '#7d2a22'},
    poses: [{label: 'engine hatch open (80°)', params: {hatch: 80}}]}

const SEAM_STRAKE_W = 4 * IN // sheet 1's outboard profile: the topside strakes 0.33 ft wide amidships (eight, chine to sheer)
const PLANK = 16 * MM, TRANSOM_T = 1.25 * IN, KEEL_HW = 1 * IN // (chosen) double-planked mahogany; the keel's half-siding

export function table() {
    const z = G.stations.map(fi), keel = G.keel.map(fi), b1 = G.buttocks['0-6-0'].map(fi)
    // the vee meets the keel's side at 1 in off the centreline: the rabbet there, on the bottom between the keel and B1
    const rx = KEEL_HW / FT
    return {
        z, rabbet: z.map((_, s) => ({x: rx, y: keel[s] + (b1[s] - keel[s]) * rx / 0.5})), keel: z.map((_, s) => ({x: 0, y: keel[s]})),
        buttocks: Object.entries(G.buttocks).map(([b, hs]) => [fi(b), hs.map(fi)]), waterlines: Object.entries(G.waterlines).map(([w, hb]) => [fi(w), hb.map(fi)]),
        sheer: z.map((_, s) => ({x: fi(G.sheerHB[s]), y: fi(G.sheer[s])})), chine: z.map((_, s) => ({x: fi(G.chineHB[s]), y: fi(G.chine[s])})),
    }
}

export function opts() {
    const t = table()
    // the stem: its face as digitised (the head fitting's outline above 3.0 ft left out, the face continued straight up)
    const front = [[0.0, 3.62], [0.024, 3.33], ...G.stemFront.filter(([z, y]) => !(y > 3.0 && z > 0.2))]
    // its rabbet: the face set aft by the stem's moulding, 0.30 ft (the drawn inner line at 3.4 and 1.8 ft), into the
    // forefoot's knee onto the keel at station 1 (chosen: the inner line is drawn thin among its fastenings)
    const rab = front.filter(([, y]) => y >= 0.9).map(([z, y]) => [z + 0.30, y])
    rab.push([1.30, 0.55], [2.10, 0.25], [2.85, t.rabbet[0].y + 0.01])
    // the transom: its foot on the centreline, the bottom to the chine (2'10 1/8", 0'3 2/8"), the barrel's tumblehome to
    // the sheer (2'1"); the printed sheer height 3-7-1 is read 2-7-1: the drawn transom's top is 2.78 ft at the crown and
    // station 10's sheer 2-8-5+ (the drawing and the next station agree)
    const ch = [fi(G.transomChine[1]), fi(G.transomChine[0])], sh = [fi(G.transomSheer[1]), fi('2-7-1')]
    const tr = [[KEEL_HW / FT, 0.205], [1.0, 0.225], [2.0, 0.250], ch]
    for (let i = 1; i <= 8; i++) { const f = i / 8; tr.push([ch[0] - (ch[0] - sh[0]) * f ** 1.6, ch[1] + (sh[1] - ch[1]) * f]) }
    return {
        t, front, chineAt: tr.indexOf(ch),
        bow: {rabbet: rab, sheer: [[0.0, 3.62], ...t.z.slice(0, 3).map((z, s) => [z, t.sheer[s].y])], sheerHBHead: KEEL_HW / FT, zHead: rab[0][0]},
        stern: {transom: {z: G.transomZ, pts: tr, thick: TRANSOM_T}},
        counts: [36, 16, 8], per: [3, 2, 1], nEnd: [6, 4, 2], breaks: ['chine'], split: N => { const nb = Math.round((N - 1) * 0.5); return [nb, N - 1 - nb] },
        plank: PLANK, grooves: {lods: [0], from: 18, strakes: 8, width: 3 * MM, depth: 2 * MM}, slot: 'wood-varnish', bottomSlot: 'paint-red', boot: 0, bootTop: {y: 3 * IN, slot: 'paint-white'}, transomSlot: 'wood-varnish',
        load: 2.700, loadNote: '2,700 kg in fresh water (chosen)', lodDist: [31.2, 93.6], fairWLs: [2.5, 2.0, 1.5],
    }
}

export function build(b) {
    const lod = b.lod, o = opts(), t0 = o.t
    // the transom's chine is a crease too: tag it in the transom's points (fitSection splits there)
    o.stern.transom.pts = o.stern.transom.pts
    // LOD 2: no boot-top (its 3 in are under a pixel at 94 m)
    const ctx = haerHull(b, t0, {...o, ...(lod === 2 ? {bootTop: undefined} : {}), stern: {transom: {...o.stern.transom, chineIndex: o.chineAt}}})
    if (lod === 2) b.dropSlot('paint-white', 'the 3 in boot-top is under a pixel at 94 m (81 mm)')
    const {zm, ym, colZ, colX, colRab} = ctx
    const {sheerY, innerHB} = hullFns(ctx)
    const zOf = k => ctx.zMid - colZ[k] / FT
    const colTop = ctx.colTop.map(y => y + 1 * IN)
    const hulls = lod < 2 ? ['hull', 'hull-bottom', 'hull-boot'] : ['hull', 'hull-bottom']
    // ---- keel: under the vee from the forefoot (station 1) to the transom, 2 in sided, 1 1/2 in under the bottom (chosen)
    const ks = colZ.map((_, k) => k).filter(k => zOf(k) >= t0.z[0] - 1e-6)
    const kb = k => Math.min(colRab[k] - 1.5 * IN, ym(lerp(t0.z, t0.keel.map(q => q.y), zOf(k))) - 0.5 * IN)
    importMesh(b, 'keel', 'wood-varnish', outward(grid(ks.map(k => { const z = colZ[k], hw = colX[k]; return [[hw, kb(k), z], [hw, colTop[k], z], [-hw, colTop[k], z], [-hw, kb(k), z]] }), {closed: true, capStart: true, capEnd: true})), {smooth: 20})
    b.allowOverlap('keel', 'transom', 'on the transom'); b.touches('keel', 'transom', 'its end on the transom\'s face')
    // ---- the stem: its face to the keel at station 1, up the columns' plank-edge tops
    const front = o.front.map(([z, y]) => [zm(z), ym(y)])
    const ksBow = colZ.map((_, k) => k).filter(k => zOf(k) <= t0.z[0] + 1e-6).sort((a, c) => colZ[c] - colZ[a])
    const stemPoly = [...front, [colZ[ks[0]], kb(ks[0])], ...ksBow.map(k => [colZ[k], colTop[k]]), [colZ[ksBow.at(-1)], front[0][1]]]
    importMesh(b, 'stem', 'wood-varnish', prism(stemPoly, [-KEEL_HW, 0, 0], [0, 0, 1], [0, 1, 0], [2 * KEEL_HW, 0, 0]), {smooth: 20})
    b.touches('stem', 'keel', 'scarfed to the keel'); b.allowOverlap('stem', 'keel', 'the scarf')
    for (const h of hulls) for (const k of ['keel', 'stem']) { b.allowOverlap(h, k, 'the planks\' edges on its sides'); b.touches(h, k, 'the plank edges on its sides') }

    // ======== deck, cockpits, the engine's raised hatch (sheet 1's profiles at 3/4 in = 1 ft) ========
    const CAMBER = 3 * IN, DECK_T = 0.75 * IN
    const deckTop = (z, x) => sheerY(z) + CAMBER * (1 - (x / Math.max(0.2, innerHB(z, sheerY(z) - 0.01))) ** 2)
    const xs = lod < 2 ? [-1.2, -0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9, 1.2] : [-1.2, -0.6, 0, 0.6, 1.2]
    const SIDE = 4 * IN, step = [0.25, 0.5, 1.5][lod]
    const hw = zf => Math.max(0.05, innerHB(zm(zf), sheerY(zm(zf)) - 0.01) - SIDE)
    const range = (a, c) => { const r = []; for (let zf = a; zf < c; zf += step) r.push(zf); r.push(c); return r }
    const cpF = [12.7, 20.4], cpA = [27.3, 31.0], hatch = [20.5, 27.15], HHW = 2.2 * FT // the engine house's half-width (chosen)
    const deckZs = lod < 2 ? colZ : colZ.filter((_, k) => k % 2 === 0 || k === colZ.length - 1)
    makeDeck(b, ctx, {slot: 'wood-varnish', zs: deckZs, xs, topF: deckTop, thick: DECK_T, cutters: [openingCutter(range(...cpF).map(zf => [zm(zf), hw(zf)])), openingCutter(range(...cpA).map(zf => [zm(zf), hw(zf)])), openingCutter([[zm(hatch[0] + 0.15), HHW - 1.25 * IN], [zm(hatch[1] - 0.15), HHW - 1.25 * IN]])]})
    for (const h of ['hull', 'stem', 'transom']) { b.allowOverlap('deck', h, 'laid inside the planking'); b.touches('deck', h, 'its edge on the planking\'s inside') }
    b.allowOverlap('deck', 'keel', 'boxes only'); b.allowOverlap('deck', 'hull-boot', 'boxes only'); b.allowOverlap('deck', 'hull-bottom', 'boxes only')
    const coamings = []
    for (const [tag, [a, c]] of [['fore', cpF], ['aft', cpA]]) for (const sd of [1, -1]) { const n = `coaming-${tag}-${sd > 0 ? 'port' : 'stbd'}`; importMesh(b, n, 'wood-varnish', coamingSide(range(a + 0.1, c - 0.1), zm, hw, deckTop, sd, 2.5 * IN), {smooth: 30}); coamings.push(n) }
    b.allowOverlap('coaming-*', 'deck', 'on the deck at the opening\'s edge'); b.touches('coaming-*', 'deck', 'on the deck'); for (const q of ['hull', 'coaming-*', 'keel', 'hull-boot', 'hull-bottom']) b.allowOverlap('coaming-*', q, 'boxes only')
    // the floor: 0.55 ft over the baseline (chosen), through both cockpits and under the engine, inside the planking
    const FLOOR_Y = ym(0.55)
    importMesh(b, '__inner-floor', null, insetInner(ctx, 0))
    importMesh(b, 'floor', 'wood-varnish', slabMesh([zm(cpF[0]), ...deckZs.filter(z => z < zm(cpF[0]) && z > zm(cpA[1])), zm(cpA[1])], xs, () => FLOOR_Y, DECK_T), {smooth: 30})
    b.run({op: 'boolean', object: 'floor', with: '__inner-floor', operation: 'INTERSECT'})
    for (const h of [...hulls, 'keel']) { b.allowOverlap('floor', h, 'on the frames inside the planking'); b.touches('floor', h, 'its edge on the planking') }
    for (const q of ['coaming-*', 'deck']) b.allowOverlap('floor', q, 'boxes only')
    // seats: upholstered benches across the cockpits (chosen sizes), on the floor
    const fit = (zf0, zf1, y) => Math.min(...[y, y + 1.25 * FT].flatMap(yy => [innerHB(zm(zf0), yy), innerHB(zm(zf1), yy)]).filter(v => v > 0)) - 1 * IN // the narrower of the floor and the seat's top (the topsides tumble home aft)
    const seats = []
    for (const [n, a, c] of [['seat-fore-1', 14.8, 15.9], ['seat-fore-2', 18.8, 19.9], ['seat-aft', 29.6, 30.7]]) {
        const xm = fit(a, c, FLOOR_Y + 1 * MM)
        importMesh(b, n, 'door-paint', outward(grid([a, c].map(zf => { const z = zm(zf); return [[xm, FLOOR_Y, z], [xm, FLOOR_Y + 1.25 * FT, z], [-xm, FLOOR_Y + 1.25 * FT, z], [-xm, FLOOR_Y, z]] }), {closed: true, capStart: true, capEnd: true})), {smooth: 20})
        b.contact(n, 'floor'); b.allowOverlap(n, 'floor', 'on the floor'); b.touches(n, 'floor', 'on the floor'); seats.push(n)
        for (const q of [...hulls, 'keel', 'deck', 'coaming-*']) b.allowOverlap(n, q, 'boxes only'); b.touches(n, 'hull', 'clear of the planking')
    }
    // the engine's house: sides and ends 1 in thick from the deck up 1.47 ft (sheet 1), rounded top edges; its lid (the
    // engine hatch) hinged at its forward edge, opening to 80°
    {   const H = 1.47 * FT, yb = z => deckTop(z, HHW) + 0.5 * MM, z0 = zm(hatch[0]), z1 = zm(hatch[1])
        const yTop = Math.max(yb(z0), yb(z1)) + H
        const ring = (z, inset) => { const w = HHW - inset; return [[w, yb(z), z], [w, yTop - 2 * IN, z], [w - 2 * IN, yTop, z], [-(w - 2 * IN), yTop, z], [-w, yTop - 2 * IN, z], [-w, yb(z), z]] }
        const house = outward(grid([ring(z0, 0), ring(z1, 0)], {closed: true, capStart: true, capEnd: true}))
        importMesh(b, 'engine-house', 'wood-varnish', house, {smooth: 25})
        importMesh(b, '__house-in', null, outward(grid([ring(z0 - 1 * IN, 1 * IN), ring(z1 + 1 * IN, 1 * IN)].map(r => r.map(([x, y, z]) => [x, y < yTop - 0.01 ? y - 0.05 : y + 0.05, z])), {closed: true, capStart: true, capEnd: true})))
        b.cut('engine-house', ['__house-in'])
        // its lid: a panel 1 in thick on the house's top rim, hinged on its forward edge
        const lid = outward(grid([z0 - 1 * IN, z1 + 1 * IN].map(z => [[HHW - 2.2 * IN, yTop, z], [-(HHW - 2.2 * IN), yTop, z], [-(HHW - 2.2 * IN), yTop + 1 * IN, z], [HHW - 2.2 * IN, yTop + 1 * IN, z]]), {closed: true, capStart: true, capEnd: true}))
        const ang = (b.params.hatch ?? 0) * Math.PI / 180, piv = [0, yTop + 1 * IN, z0 - 1 * IN]
        lid.V = lid.V.map(([x, y, z]) => { const dy = y - piv[1], dz = z - piv[2], c = Math.cos(ang), s = Math.sin(ang); return [x, piv[1] + dy * c - dz * s, piv[2] + dy * s + dz * c] })
        importMesh(b, 'engine-hatch', 'wood-varnish', lid, {smooth: 25})
        b.moves('engine-hatch', piv, 'x', [0, 40, 80].map(a => a - (b.params.hatch ?? 0)))
        b.allowOverlap('engine-hatch', 'engine-house', 'on its rim'); b.touches('engine-hatch', 'engine-house', 'shut on the house\'s rim')
        b.allowOverlap('engine-house', 'deck', 'on the deck round its opening'); b.touches('engine-house', 'deck', 'on the deck')
        for (const q of [...hulls, 'keel', 'floor', 'coaming-*', 'seat-*']) { b.allowOverlap('engine-house', q, 'boxes only'); b.allowOverlap('engine-hatch', q, 'boxes only') }
        // three ports a side (sheet 1: at 21.4, 23.8 and 25.4 ft), glass 6 mm in recesses 12 mm deep, Ø 4 in
        if (lod < 2) {
            const ports = new Mesh(), cuts = []
            for (const sd of [1, -1]) for (const zf of [21.4, 23.8, 25.4]) {
                const zc = zm(zf), yc = yb(zc) + 0.75 * FT, x0 = sd * (HHW + 2 * MM), x1 = sd * (HHW - 12 * MM)
                const n = `__port-${sd}-${zf}`; importMesh(b, n, null, revolve([[0, x0], [2 * IN, x0], [2 * IN, x1], [0, x1]], [16, 10][lod], {axis: 'x', center: [0, yc, zc]})); cuts.push(n)
                ports.append(revolve([[0, x1], [2 * IN - 0.5 * MM, x1], [2 * IN - 0.5 * MM, x1 + sd * 6 * MM], [0, x1 + sd * 6 * MM]], [16, 10][lod], {axis: 'x', center: [0, yc, zc]}))
            }
            b.cut('engine-house', cuts); importMesh(b, 'ports', 'glass', ports, {smooth: 40})
            b.allowOverlap('ports', 'engine-house', 'set in the house\'s sides'); b.touches('ports', 'engine-house', 'on the recesses\' backs')
            for (const q of [...hulls, 'deck', 'coaming-*', 'floor', 'keel']) b.allowOverlap('ports', q, 'boxes only')
        }
    }
    // ---- the windscreen: two raked panes in a V (12.35 to 12.70 ft, 1.0 ft over the deck), in a chrome frame
    {   const zA = zm(12.35), zB = zm(12.70), yb = deckTop(zm(12.5), 0) + 0.5 * MM, H = 1.0 * FT, w = hw(12.5) - 2 * IN
        const frame = new Mesh(), glass = new Mesh()
        for (const sd of [1, -1]) {
            const P = (u, v) => [sd * w * u, yb + H * v, zA + (zB - zA) * (v * 0.6 + u * 0.4)] // raked aft, its wings swept aft
            const quad = [P(0.02, 0.06), P(0.98, 0.06), P(0.98, 0.94), P(0.02, 0.94)]
            glass.append(outward(grid([quad, quad.map(([x, y, z]) => [x, y, z - 6 * MM])], {closed: true, capStart: true, capEnd: true})))
            const shrink = (p, q) => { const d = Math.hypot(...p.map((v, i) => q[i] - v)); return p.map((v, i) => v + (q[i] - v) * 0.5 * MM / d) } // the bars stop 0.5 mm short of each other's ends (separate shells)
            for (const [a, c] of [[[0, 0], [1, 0]], [[0, 1], [1, 1]], [[1, 0], [1, 1]]]) { const p = P(...a), q = P(...c); frame.append(tube([shrink(p, q), shrink(q, p)], 0.4 * IN, [6, 4, 4][lod])) }
        }
        frame.append(tube([[0, yb, zA - 2 * MM], [0, yb + H, zA + (zB - zA) * 0.6 - 2 * MM]], 0.45 * IN, [6, 4, 4][lod]))
        importMesh(b, 'windscreen', 'glass', glass, {smooth: 10}); importMesh(b, 'windscreen-frame', 'chrome', frame, {smooth: 50})
        b.allowOverlap('windscreen', 'windscreen-frame', 'held in its frame'); b.allowOverlap('windscreen-frame', 'windscreen-frame', 'one frame')
        b.allowOverlap('windscreen-frame', 'deck', 'its feet on the deck'); for (const q of [...hulls, 'deck', 'coaming-*', 'floor', 'keel', 'stem']) { b.allowOverlap('windscreen', q, 'boxes only'); b.allowOverlap('windscreen-frame', q, 'boxes only') }
    }
    // ---- the steering wheel: Ø 1.3 ft at 13.6 ft, its column from the floor, the rim varnished wood on chrome spokes
    {   const c = [0, deckTop(zm(13.6), 0) - 0.05 * FT, zm(13.6)], R = 0.65 * FT, tilt = 35 * Math.PI / 180
        const P = (u, v) => [c[0] + u, c[1] + v * Math.cos(tilt), c[2] - v * Math.sin(tilt)] // in the wheel's plane
        const rim = []; const n = [24, 12, 8][lod]; for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n; rim.push(P(R * Math.cos(a), R * Math.sin(a))) }
        importMesh(b, 'steering-wheel', 'wood-varnish', tube(rim, 0.55 * IN, [8, 6, 4][lod], {closed: true}), {smooth: 50})
        const sp = new Mesh(); for (let i = 0; i < 3; i++) { const a = 2 * Math.PI * i / 3 + Math.PI / 2; sp.append(tube([P(0, 0), P((R - 0.55 * IN) * Math.cos(a), (R - 0.55 * IN) * Math.sin(a))], 0.3 * IN, [6, 4, 3][lod])) }
        const colEnd = [c[0], FLOOR_Y, c[2] + (c[1] - FLOOR_Y) * Math.tan(tilt)]
        sp.append(tube([colEnd, P(0, 0)], 0.75 * IN, [8, 6, 4][lod]))
        importMesh(b, 'steering-column', 'chrome', sp, {smooth: 50})
        b.allowOverlap('steering-wheel', 'steering-column', 'on its spokes'); b.allowOverlap('steering-column', 'floor', 'its foot on the floor'); b.allowOverlap('steering-column', 'steering-column', 'one casting')
        for (const q of [...hulls, 'deck', 'coaming-*', 'floor', 'keel', 'seat-*', 'windscreen*', 'chine-strips']) { b.allowOverlap('steering-wheel', q, 'boxes only'); b.allowOverlap('steering-column', q, 'boxes only') }
    }
    // ---- the flagstaff on the foredeck (sheet 1: 10.4 ft, 2.1 ft high) and the bow light on the stem head (chosen form)
    {   const z = zm(10.4), y0 = deckTop(z, 0) + 0.5 * MM
        importMesh(b, 'flag-staff', 'wood-varnish', revolve([[0, y0], [0.9 * IN, y0], [0.6 * IN, y0 + 1.95 * FT], [1.0 * IN, y0 + 2.0 * FT], [0.9 * IN, y0 + 2.1 * FT], [0, y0 + 2.12 * FT]], [10, 6, 4][lod], {center: [0, 0, z]}), {smooth: 40})
        const zl = zm(0.9), yl = deckTop(zl, 0) + 0.5 * MM
        importMesh(b, 'bow-light', 'chrome', revolve([[0, yl], [1.4 * IN, yl], [1.4 * IN, yl + 2.2 * IN], [1.0 * IN, yl + 3.0 * IN], [0, yl + 3.2 * IN]], [12, 8, 6][lod], {center: [0, 0, zl]}), {smooth: 40})
        for (const n of ['flag-staff', 'bow-light']) { b.allowOverlap(n, 'deck', 'on the deck'); b.touches(n, 'deck', 'on the deck'); for (const q of [...hulls, 'stem', 'keel']) b.allowOverlap(n, q, 'boxes only') }
    }
    // ---- cleats (chrome) at the bow and the stern
    for (const [n, zf] of [['cleat-bow', 2.2], ['cleat-stern', 32.3]]) {
        const z = zm(zf), y0 = deckTop(z, 0) + 0.5 * MM, Lc = 7 * IN, H = 1.8 * IN
        const prof = [[-Lc / 2, y0 + H], [-Lc / 2, y0 + H - 0.45 * IN], [-0.9 * IN, y0 + H - 0.7 * IN], [-0.7 * IN, y0], [0.7 * IN, y0], [0.9 * IN, y0 + H - 0.7 * IN], [Lc / 2, y0 + H - 0.45 * IN], [Lc / 2, y0 + H]]
        importMesh(b, n, 'chrome', prism(prof.map(([u, y]) => [z + u, y]), [-0.6 * IN, 0, 0], [0, 0, 1], [0, 1, 0], [1.2 * IN, 0, 0]), {smooth: 20})
        b.allowOverlap(n, 'deck', 'screwed to the deck'); b.touches(n, 'deck', 'on the deck'); for (const q of [...hulls, 'stem', 'keel', 'transom']) b.allowOverlap(n, q, 'boxes only')
    }
    // ---- chine strips: a 1 x 3/4 in strip along the chine, both sides (LOD 0, 1), made into the planking and trimmed to it
    if (lod < 2) {
        importMesh(b, '__outer', null, outerSolid(ctx.rowsM))
        const zz = []; for (let zf = 1.2; zf < G.transomZ - 0.1; zf += [0.75, 2.0][lod]) zz.push(zf); zz.push(G.transomZ - 0.05)
        const chineY = z => { const k = colZ.findIndex(v => v <= z); const kk = Math.max(1, k < 0 ? colZ.length - 1 : k); const ib = Math.round((ctx.L.N - 1) * 0.5); const a = ctx.rowsM[ib][kk - 1], c = ctx.rowsM[ib][kk]; return a[1] + (c[1] - a[1]) * (z - a[2]) / ((c[2] - a[2]) || 1e-9) }
        const m = new Mesh(); for (const sd of [1, -1]) m.append(skinStrip(ctx.rowsM, zz.map(zm), chineY, 1.0 * IN, 0.75 * IN + 6 * MM, -6 * MM, sd, true))
        importMesh(b, 'chine-strips', 'wood-varnish', m, {smooth: 40}); b.run({op: 'boolean', object: 'chine-strips', with: '__outer', operation: 'DIFFERENCE'})
        for (const h of hulls) { b.allowOverlap('chine-strips', h, 'on the chine'); b.touches('chine-strips', h, 'on the planking') }
        for (const q of ['keel', 'stem', 'transom', 'deck', 'floor', 'seat-*']) b.allowOverlap('chine-strips', q, 'boxes only')
    }
    // ---- carvel seams on the varnished topsides (LOD 0; 3 mm is under a pixel at 31 m): the grooves are made in the hull's
    // skin (haerHull's grooves: the planking lined off from the chine to the sheer in equal girths at every column); each
    // seam's pale caulk fills its groove to 0.5 mm under the surface (a wedge: its face 2.4 mm wide, 0.3 mm clear of the walls, its edge 0.5 mm over the floor: the twisted quads of the bow's grooves are off their chords by tenths of a mm). The painted bottom's seams are filled and painted
    // over: none drawn there.
    if (ctx.seams) {
        const caulk = new Mesh()
        for (const fr of ctx.seams) for (const sd of [1, -1]) { const rings = fr.slice(1).map(({p, t, n}) => [[0, -1.5], [1.2, -0.5], [-1.2, -0.5]].map(([u, v]) => [sd * (p[0] + (t[0] * u + n[0] * v) * MM), p[1] + (t[1] * u + n[1] * v) * MM, p[2]]))
            caulk.append(outward(grid(rings, {closed: true, capStart: true, capEnd: true}))) } // from the second column: the first is at the stem's rabbet
        importMesh(b, 'seams', 'paint-white', caulk, {smooth: 30})
        for (const h of hulls) { b.allowOverlap('seams', h, 'in the grooves'); b.touches('seams', h, 'clear in the grooves') }
        for (const q of ['keel', 'stem', 'transom', 'deck', 'floor', 'seat-*', 'chine-strips', 'coaming-*', 'engine-house', 'windscreen-frame', 'steering-*', 'flag-staff', 'cleat-*', 'rudder-stock']) b.allowOverlap('seams', q, 'boxes only')
        b.touches('seams', 'stem', 'ends at the rabbet'); b.touches('seams', 'transom', 'ends at its face'); b.touches('seams', 'chine-strips', 'clear')
        // the grooves measured: a bar along each midship seam's normal meets the planking 2 mm inside the skin
        const kMid = colZ.reduce((best, z, k) => Math.abs(z) < Math.abs(colZ[best]) ? k : best, 0), probes = [{op: 'duplicate', object: hulls[0], name: '__hs'}, {op: 'boolean', object: '__hs', with: hulls.slice(1), operation: 'UNION', cutters: 'keep'}], want = []
        ctx.seams.forEach((fr, j) => { const {p, n} = fr[kMid], nm = `__sg${j}`
            probes.push({op: 'primitive', type: 'cube', name: nm, width: 10 * MM, height: 0.5 * MM, depth: 0.5 * MM, position: [p[0] - n[0] * 2 * MM, p[1] - n[1] * 2 * MM, p[2]], rotation: [0, 0, Math.atan2(n[1], n[0])]},
                {op: 'applyTransform', object: nm}, {op: 'boolean', object: nm, with: '__hs', operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'bounds', object: nm}, {op: 'delete', object: nm})
            want.push({p, n}) })
        probes.push({op: 'delete', object: '__hs'})
        const gMid = ctx.seams.length + 1
        b.verify(`carvel seams: ${gMid - 1} a side (${gMid} strakes, ${(Math.hypot(ctx.seams[1][kMid].p[0] - ctx.seams[0][kMid].p[0], ctx.seams[1][kMid].p[1] - ctx.seams[0][kMid].p[1]) / IN).toFixed(1)} in amidships; sheet 1: ${(SEAM_STRAKE_W / IN).toFixed(1)}); each midship groove's floor 2 mm inside the skin`, probes, r => {
            const got = want.map((w, q) => { const d = r[2 + q * 5 + 3]?.data?.[0]; if (!d) return NaN
                return Math.max(...[[d.min[0], d.min[1]], [d.max[0], d.max[1]], [d.min[0], d.max[1]], [d.max[0], d.min[1]]].map(([x, y]) => (x - w.p[0]) * w.n[0] + (y - w.p[1]) * w.n[1])) })
            return {got: got.map(v => `${(-v / MM).toFixed(2)}`).join(', ') + ' mm', want: '2.00 (less the bar\'s box, 0.25 mm)', ok: got.every(v => -v <= 2 * MM + 0.01 * MM && -v >= 2 * MM - 0.25 * MM)}
        })
    }
    // ---- under the stern (sheet 1 and 4): strut, shaft, a three-bladed propeller, the rudder; exhausts on the transom
    {   const zH = zm(31.3), R = 0.60 * FT, RS = 0.75 * IN // a 14.4 in propeller (chosen)
        const kAt = z => { const pts = colZ.map((zz, k) => [zz, colRab[k]]).sort((a, c) => a[0] - c[0]); for (let i = 0; i + 1 < pts.length; i++) if (z >= pts[i][0] && z <= pts[i + 1][0]) return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * (z - pts[i][0]) / (pts[i + 1][0] - pts[i][0]); return pts.at(-1)[1] }
        const keelBot = z => Math.min(kAt(z) - 1.5 * IN, ym(lerp(t0.z, t0.keel.map(q => q.y), ctx.zMid - z / FT)) - 0.5 * IN)
        // the shaft: from inside the hull (24 ft, over the floor's underside) out through the keel down to the propeller,
        // its tips 2 in under the keel there; the propeller turned to the shaft's line
        const yS = keelBot(zH) - R - 2 * IN, zIn = zm(24.0), yIn = FLOOR_Y - 3 * IN
        const th = Math.atan2(yIn - yS, zIn - zH) // the shaft's slope (down aft)
        const dir = [0, -Math.sin(th), -Math.cos(th)] // along the shaft, aft
        const hubF = [0, yS - dir[1] * 2.5 * IN, zH - dir[2] * 2.5 * IN] // the hub's forward face's centre
        importMesh(b, 'shaft', 'steel-dark', tube([[0, yIn, zIn], hubF], RS, [10, 8, 6][lod]), {smooth: 40})
        importMesh(b, '__shaft-hole', null, tube([[0, yIn + 0.2 * Math.sin(th), zIn + 0.2 * Math.cos(th)], hubF], (RS / Math.cos(Math.PI / [10, 8, 6][lod]) + 2 * MM) / Math.cos(Math.PI / [16, 10, 6][lod]), [16, 10, 6][lod]))
        b.cut('keel', ['__shaft-hole'])
        b.allowOverlap('shaft', 'keel', 'through the keel (2 mm clear)'); b.touches('shaft', 'keel', 'clear in its hole')
        // turn the propeller's parts from along z to along the shaft: about x through the hub's centre
        const turnX = m => { const c = Math.cos(-th), s2 = Math.sin(-th); m.V = m.V.map(([x, y, z]) => { const dy = y - yS, dz = z - zH; return [x, yS + dy * c - dz * s2, zH + dy * s2 + dz * c] }); return m }
        const shaftY = z => yS + (yIn - yS) * (z - zH) / (zIn - zH)
        importMesh(b, 'strut', 'brass', boxMesh([-0.4 * IN, shaftY(zH + 6 * IN) + RS + 1 * MM, zH + 3 * IN], [0.4 * IN, Math.min(keelBot(zH + 3 * IN), keelBot(zH + 6 * IN)) - 1 * MM, zH + 6 * IN]))
        b.allowOverlap('strut', 'keel', 'bolted under the keel'); b.touches('strut', 'keel', 'its palm under the keel'); b.allowOverlap('strut', 'shaft', 'boxes only'); b.touches('strut', 'shaft', 'its bearing round the shaft')
        importMesh(b, 'propeller', 'brass', turnX(revolve([[0, zH + 2.5 * IN], [1.6 * IN, zH + 2.5 * IN], [1.8 * IN, zH], [1.2 * IN, zH - 2.5 * IN], [0, zH - 3 * IN]], [12, 8, 6][lod], {axis: 'z', center: [0, yS, 0]})), {smooth: 40})
        const blades = []
        for (let k = 0; k < 3; k++) { const rings = [], nr = [5, 3, 2][lod]
            for (let i = 0; i <= nr; i++) { const r = 1.2 * IN + (R - 1.2 * IN) * i / nr, f = i / nr, c = 0.5 * R * Math.sqrt(Math.max(0.05, 1 - f * f)), tt = 0.35 * IN * (1 - 0.7 * f) + 1 * MM, phi = Math.atan2(1.1 * 2 * R, 2 * Math.PI * r)
                rings.push([[-c / 2, -tt / 2], [c / 2, -tt / 2], [c / 2, tt / 2], [-c / 2, tt / 2]].map(([u, v]) => { const tg = u * Math.cos(phi) - v * Math.sin(phi), ax = u * Math.sin(phi) + v * Math.cos(phi), a = 2 * Math.PI * k / 3 + tg / r; return [r * Math.cos(a), yS + r * Math.sin(a), zH + ax] })) }
            importMesh(b, `__bl${k}`, null, turnX(outward(grid(rings, {closed: true, capStart: true, capEnd: true})))); blades.push(`__bl${k}`) }
        b.run({op: 'boolean', object: 'propeller', with: blades, operation: 'UNION'})
        b.allowOverlap('propeller', 'shaft', 'on the shaft'); b.touches('propeller', 'shaft', 'the hub on the shaft')
        // the rudder: a bronze plate under the counter, abaft the propeller, 1 1/8 in thick; it turns ±35°
        const zR = zm(32.55), RTH = 1.125 * IN, yTopB = keelBot(zR) - 3 * MM
        importMesh(b, 'rudder', 'brass', prism([[zR, yTopB], [zm(33.05), yTopB - 0.05 * FT], [zm(33.0), ym(-0.95)], [zm(32.75), ym(-1.05)], [zR, ym(-0.85)]], [-RTH / 2, 0, 0], [0, 0, 1], [0, 1, 0], [RTH, 0, 0]), {smooth: 20})
        const yTop = deckTop(zR, 0) + 1.0 * IN
        importMesh(b, 'rudder-stock', 'steel-dark', revolve([[0, ym(-0.6)], [0.55 * IN, ym(-0.6)], [0.55 * IN, yTop], [0, yTop]], [10, 8, 6][lod], {center: [0, 0, zR + 0.55 * IN]}), {smooth: 40})
        b.moves('rudder', [0, 0, zR + 0.55 * IN], 'y', [-35, 35]); b.attach('rudder-stock', 'rudder')
        b.allowOverlap('rudder-stock', 'rudder', 'the blade on its stock'); b.touches('rudder-stock', 'rudder', 'on the blade')
        const hole = n => { importMesh(b, n, null, revolve([[0, -3], [0.55 * IN / Math.cos(Math.PI / [10, 8, 6][lod]) + 3 * MM, -3], [0.55 * IN / Math.cos(Math.PI / [10, 8, 6][lod]) + 3 * MM, 3], [0, 3]], 16, {center: [0, 0, zR + 0.55 * IN]})); return n }
        b.cut('keel', [hole('__rh1')]); b.cut('deck', [hole('__rh2')]); b.cut('floor', [hole('__rh3')])
        // the exhausts: two chrome outlets on the transom, 0.9 ft over the baseline, 1.2 ft off the centreline (chosen)
        const zt = ctx.rowsM[0].at(-1)[2]
        const ex = new Mesh(); for (const sd of [-1, 1]) ex.append(revolve([[0, zt], [1.75 * IN, zt], [1.75 * IN, zt - 2.5 * IN], [1.4 * IN, zt - 2.5 * IN], [1.4 * IN, zt - 1 * IN], [0, zt - 1 * IN]], [12, 8, 6][lod], {axis: 'z', center: [sd * 1.2 * FT, ym(0.9), 0]}))
        importMesh(b, 'exhausts', 'chrome', ex, {smooth: 40})
        b.allowOverlap('exhausts', 'transom', 'through the transom'); b.touches('exhausts', 'transom', 'their flanges on its face')
        for (const n of ['propeller', 'shaft', 'strut', 'rudder', 'rudder-stock', 'exhausts']) for (const q of [...hulls, 'keel', 'transom', 'deck', 'floor', 'coaming-*', 'seat-*', 'chine-strips', 'cleat-stern', 'engine-*']) b.allowOverlap(n, q, 'boxes only')
        b.touches('propeller', 'hull-bottom', 'clear of the bottom'); b.touches('propeller', 'keel', 'clear of the keel')
    }
    b.budget([30000, 12000, 4000][lod])
    return b
}

function lerp(xs, ys, x) { if (x <= xs[0]) return ys[0]; for (let i = 0; i + 1 < xs.length; i++) if (x <= xs[i + 1]) return ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i]); return ys.at(-1) }
