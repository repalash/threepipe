/**
 * motor-launch: a 1920s cedar motor launch with a sedan top, 20 ft (boats-set.spec.md 1.8).
 *
 * Truth: HAER WA-180, Willits Launch (1929, Earl and Floyd Willits, Tacoma): sheet 1 "Lines" and its table of offsets
 * (hull-kit/offsets.mjs WILLITS; the stem, its rabbet and the transom's outline digitised from the same sheet), sheet 2
 * (profile and plan: the floating WL 0.175 ft under the scribed WL, the sedan top, the rub strips, the decks) and the data
 * pages: "semi-displacement motor launch with sedan top", 20'-1½" overall, beam 63"; strip-planked cedar; rub strips
 * "along the sheer full length and at the waterline in the stern"; a deck forward, two seats in a forward cockpit under
 * a hard top, the engine amidships under a cover, a bench seat aft; engine removed.
 *
 * Frame: metres, y up, bow +z, port +x; y = 0 the floating WL; z = 0 the middle of the planking's length.
 */
import {MM, IN} from '../lib.mjs'
import {FT, fi} from '../hull-kit/hull-kit.mjs'
import {haerHull} from '../hull-kit/haer.mjs'
import {hullFns, slabMesh, openingCutter, insetInner, coamingSide, makeDeck} from '../hull-kit/fitout.mjs'
import {Mesh, grid, outward, prism, revolve, importMesh, boxMesh} from '../hull-kit/mesh.mjs'
import {WILLITS as W} from '../hull-kit/offsets.mjs'

export const meta = {id: 'motor-launch', label: 'Motor launch (1920s, sedan top, 20 ft)', ground: false, originPart: 'hull', colors: {'wood-varnish': '#7a4424'}}

const PLANK = 16 * MM, TRANSOM_T = 1.25 * IN // (chosen) two layers of cedar; the transom

export function table() {
    const z = W.stations.map(fi)
    return {
        z, rabbet: z.map((_, s) => ({x: fi(W.rabbetHB[s]), y: fi(W.rabbet[s])})), keel: z.map((_, s) => ({x: fi(W.keelHB[s]), y: fi(W.keel[s])})),
        buttocks: Object.entries(W.buttocks).map(([b, hs]) => [fi(b), hs.map(fi)]), waterlines: Object.entries(W.waterlines).map(([w, hb]) => [fi(w), hb.map(fi)]),
        sheer: z.map((_, s) => ({x: fi(W.sheerHB[s]), y: fi(W.sheer[s])})),
    }
}

export function opts() {
    const t = table(), head = [W.stemFront[0][0], fi(W.sheerAtStem[0])]
    return {
        bow: {rabbet: W.stemRabbet, sheer: [head, ...t.z.slice(0, 3).map((z, s) => [z, t.sheer[s].y])], sheerHBHead: fi(W.sheerAtStem[1]), zHead: W.stemRabbet[0][0]},
        stern: {transom: {z: W.transomZ, pts: W.transom, thick: TRANSOM_T}},
        counts: [24, 12, 8], per: [3, 2, 1], nEnd: [6, 4, 2], plank: PLANK, slot: 'paint-white', transomSlot: 'wood-varnish',
        dwl: W.floatingWL, lodDist: [20.1, 60.3], fairWLs: [1.0, 0.5, 0.0, -0.5],
    }
}

export function build(b) {
    const lod = b.lod, t0 = table(), o = opts()
    const ctx = haerHull(b, t0, o)
    const {zm, ym, colZ, colX, colRab, port, shellRows, L} = ctx
    const {sheerY, innerHB} = hullFns(ctx)
    const zOf = k => ctx.zMid - colZ[k] / FT // feet from the stem's perpendicular
    // ---- keel and skeg: the table's keel line to the skeg's after edge (16.33 ft, sheet 2), then a plank's depth under
    // the planking to the transom; their sides take the planks' edges (half-breadth = the rabbet's), their top over the
    // plank edges by 1 in
    const colTop = ctx.colTop.map(y => y + 1 * IN)
    const zSkeg = 16.33, kz = t0.z.filter((_, s) => t0.keel[s].y !== null), ky = t0.keel.filter(k => k.y !== null).map(k => k.y)
    const keelY = zf => zf <= kz.at(-1) ? lerpPts(kz, ky, zf) : ky.at(-1) - (zf - kz.at(-1)) * 0.02
    const loftBox = (ks, bot) => outward(grid(ks.map(k => { const hw = colX[k], z = colZ[k]; return [[hw, bot(k), z], [hw, colTop[k], z], [-hw, colTop[k], z], [-hw, bot(k), z]] }), {closed: true, capStart: true, capEnd: true}))
    const zK0 = t0.z[0]
    const ksKeel = colZ.map((_, k) => k).filter(k => zOf(k) >= zK0 - 1e-6 && zOf(k) <= zSkeg + 1e-6)
    const ksAft = colZ.map((_, k) => k).filter(k => zOf(k) >= zOf(ksKeel.at(-1)) - 1e-6)
    importMesh(b, 'keel', 'paint-white', loftBox(ksKeel, k => ym(keelY(zOf(k)))), {smooth: 20})
    importMesh(b, 'keel-aft', 'paint-white', loftBox(ksAft, k => colRab[k] - 0.5 * MM), {smooth: 20})
    b.touches('keel', 'keel-aft', 'one keel'); b.allowOverlap('keel', 'keel-aft', 'one keel'); b.allowOverlap('keel-aft', 'transom', 'on the transom'); b.touches('keel-aft', 'transom', 'its end on the transom')
    // ---- the stem: its forward face (digitised) to the keel at station 1, then up the columns' plank-edge tops
    const front = W.stemFront.map(([z, y]) => [zm(z), ym(y)])
    const ksBow = colZ.map((_, k) => k).filter(k => zOf(k) <= zK0 + 1e-6).sort((a, c) => colZ[c] - colZ[a])
    const stemPoly = [...front, [colZ[ksKeel[0]], ym(t0.keel[0].y)], ...ksBow.map(k => [colZ[k], colTop[k]]), [colZ[ksBow.at(-1)], front[0][1]]]
    importMesh(b, 'stem', 'paint-white', prism(stemPoly, [-colX[ksBow.at(-1)], 0, 0], [0, 0, 1], [0, 1, 0], [2 * colX[ksBow.at(-1)], 0, 0]), {smooth: 20})
    b.touches('stem', 'keel', 'scarfed to the keel'); b.allowOverlap('stem', 'keel', 'the scarf')
    for (const k of ['keel', 'keel-aft', 'stem']) { b.allowOverlap('hull', k, 'the planks\' edges in the rabbet'); b.touches('hull', k, 'the plank edges on its sides') }

    // ======== decks, cockpits, the sedan top (sheet 2, profile and plan at 1 1/2 in = 1 ft) ========
    const CAMBER = 2.5 * IN, DECK_T = 0.75 * IN // (chosen)
    const deckTop = (z, x) => sheerY(z) + CAMBER * (1 - (x / Math.max(0.2, innerHB(z, sheerY(z) - 0.01))) ** 2)
    const xs = lod < 2 ? [-1.0, -0.7, -0.45, -0.2, 0, 0.2, 0.45, 0.7, 1.0] : [-1.0, -0.5, 0, 0.5, 1.0]
    // the cockpit: from the sedan top's front (5.25 ft) to the after deck (18.67 ft), its coaming 3 in inside the sheer
    const zC0 = 5.25, zC1 = 18.67, SIDE = 3 * IN
    const hw = zf => Math.max(0.05, innerHB(zm(zf), sheerY(zm(zf)) - 0.01) - SIDE)
    const step = [0.25, 0.5, 2.0][lod]
    const zfs = []; for (let zf = zC0; zf < zC1; zf += step) zfs.push(zf); zfs.push(zC1)
    const deckZs = lod < 2 ? colZ : colZ.filter((_, k) => k % 2 === 0 || k === colZ.length - 1)
    makeDeck(b, ctx, {slot: 'wood-varnish', zs: deckZs, xs, topF: deckTop, thick: DECK_T, cutters: [openingCutter(zfs.map(zf => [zm(zf), hw(zf)]))]})
    for (const h of ['hull', 'stem', 'transom']) { b.allowOverlap('deck', h, 'laid inside the planking'); b.touches('deck', h, 'its edge on the planking\'s inside') }
    b.allowOverlap('deck', 'keel*', 'boxes only')
    for (const sd of [1, -1]) importMesh(b, `coaming-${sd > 0 ? 'port' : 'stbd'}`, 'wood-varnish', coamingSide(zfs, zm, hw, deckTop, sd, 3 * IN), {smooth: 30})
    b.allowOverlap('coaming-*', 'deck', 'on the deck at the opening\'s edge'); b.touches('coaming-*', 'deck', 'on the deck'); b.allowOverlap('coaming-*', 'hull', 'boxes only'); b.allowOverlap('coaming-*', 'coaming-*', 'boxes only'); b.allowOverlap('coaming-*', 'keel*', 'boxes only')
    // the floor: 0.3 ft under the scribed WL (chosen: clear over the keel aft), across the cockpit, inside the planking
    const FLOOR_Y = ym(-0.30)
    importMesh(b, '__inner-floor', null, insetInner(ctx, 0))
    importMesh(b, 'floor', 'wood-varnish', slabMesh(deckZs.filter(z => z <= zm(zC0) && z >= zm(zC1)), xs, () => FLOOR_Y, DECK_T), {smooth: 30})
    b.run({op: 'boolean', object: 'floor', with: '__inner-floor', operation: 'INTERSECT'})
    for (const h of ['hull', 'keel', 'keel-aft']) { b.allowOverlap('floor', h, 'on the frames, inside the planking'); b.touches('floor', h, 'its edge on the planking') }
    b.allowOverlap('floor', 'coaming-*', 'boxes only'); b.allowOverlap('floor', 'deck', 'boxes only')
    // ---- the sedan top: a roof 1 1/2 in thick from 5.25 to 9.77 ft, its top 3.86 ft over the scribed WL, 4.0 ft wide aft
    // tapering to 3.5 ft forward; a panelled back from the deck to the roof at its after end (9.30 to 9.77 ft, its top
    // corners rounded); two posts forward (5.60 to 5.75 ft); the windscreen between them
    const RT = ym(3.86), RB = RT - 1.5 * IN, z0 = 5.25, z1 = 9.77
    const rhw = zf => (1.75 + (2.0 - 1.75) * (zf - z0) / (z1 - z0)) * FT
    const roofZs = [z0, z0 + 0.4, 7.5, z1 - 0.4, z1]
    importMesh(b, 'hard-top', 'wood-varnish', outward(grid(roofZs.map(zf => { const z = zm(zf), h = rhw(zf), e = Math.min(1, Math.min(zf - z0, z1 - zf) / 0.4); return [[h, RB, z], [h, RB + 1.5 * IN * (0.5 + 0.5 * e), z], [0, RT, z], [-h, RB + 1.5 * IN * (0.5 + 0.5 * e), z], [-h, RB, z]] }), {closed: true, capStart: true, capEnd: true})), {smooth: 30})
    // the back: a panel across the boat at 9.30 to 9.77 ft, from the deck (the side decks and the coaming's top) to the roof
    {   const zb0 = zm(9.30), zb1 = zm(z1 - 0.02), yb = Math.max(deckTop(zb0, rhw(9.3)), deckTop(zb1, rhw(9.77))) + 3 * IN + 0.5 * MM
        const outl = []; const n = [10, 6, 4][lod]
        for (let i = 0; i <= n; i++) { const a = Math.PI / 2 * i / n; outl.push([rhw(9.5) - 0.35 * FT * (1 - Math.cos(a)), RB - 0.35 * FT * (1 - Math.sin(a))]) }
        const half = outl.reverse(), poly = [[rhw(9.5), yb], ...half.reverse(), ...half.map(([x, y]) => [-x, y]).reverse(), [-rhw(9.5), yb]]
        importMesh(b, 'top-back', 'wood-varnish', prism(poly.map(([x, y]) => [x, y]), [0, 0, zb1], [1, 0, 0], [0, 1, 0], [0, 0, zb0 - zb1]), {smooth: 20})
        b.allowOverlap('top-back', 'hard-top', 'under the roof'); b.touches('top-back', 'hard-top', 'the roof on it')
        b.allowOverlap('top-back', 'coaming-*', 'on the coaming'); b.touches('top-back', 'coaming-*', 'stands on the coaming tops')
    }
    // the posts forward: on the coamings' tops, up to the roof's underside
    for (const sd of [1, -1]) {
        const zp0 = zm(5.75), zp1 = zm(5.60), x = rhw(5.67) - 1.5 * IN, yb = Math.max(deckTop(zp0, hw(5.75)), deckTop(zp1, hw(5.6))) + 3 * IN + 0.5 * MM
        importMesh(b, `top-post-${sd > 0 ? 'port' : 'stbd'}`, 'wood-varnish', boxMesh([sd > 0 ? x - 1.5 * IN : -x, yb, zp0], [sd > 0 ? x : -x + 1.5 * IN, RB, zp1]))
        b.allowOverlap(`top-post-${sd > 0 ? 'port' : 'stbd'}`, 'hard-top', 'tenoned into the roof'); b.touches(`top-post-${sd > 0 ? 'port' : 'stbd'}`, 'hard-top', 'under the roof')
        b.allowOverlap(`top-post-${sd > 0 ? 'port' : 'stbd'}`, 'coaming-*', 'boxes only'); b.allowOverlap(`top-post-${sd > 0 ? 'port' : 'stbd'}`, 'deck', 'boxes only')
    }
    // the windscreen: a pane 6 mm thick across between the posts, from the coaming tops' level to the roof
    {   const zw = zm(5.675), x = rhw(5.67) - 3 * IN - 1 * MM, yb = deckTop(zw, hw(5.67)) + 3 * IN + 0.5 * MM + 0.25 * FT
        importMesh(b, 'windscreen', 'glass', boxMesh([-x, yb, zw - 3 * MM], [x, RB - 1 * MM, zw + 3 * MM]))
        for (const sd of ['port', 'stbd']) { b.allowOverlap('windscreen', `top-post-${sd}`, 'boxes only'); b.touches('windscreen', `top-post-${sd}`, 'in the posts\' rebates') }
        b.allowOverlap('windscreen', 'hard-top', 'boxes only'); b.allowOverlap('windscreen', 'coaming-*', 'boxes only'); b.allowOverlap('windscreen', 'deck', 'boxes only'); b.allowOverlap('windscreen', 'hull', 'boxes only')
    }
    for (const n of ['hard-top', 'top-back', 'top-post-*']) for (const o of ['hull', 'deck', 'floor', 'keel*', 'stem']) b.allowOverlap(n, o, 'boxes only')
    b.allowOverlap('top-back', 'deck', 'boxes only'); b.touches('top-back', 'deck', 'clear of the side decks')
    // ---- seats, engine box, bench: on the floor (chosen sizes; positions from sheet 2: seats under the top, the engine
    // amidships abaft it, the bench aft)
    const fit = (zf0, zf1, y) => Math.min(innerHB(zm(zf0), y), innerHB(zm(zf1), y)) - 1 * IN // the hull's inside at that height, less 1 in
    const seat = (n, zf0, zf1, xa, xb, h) => { const xm = fit(zf0, zf1, FLOOR_Y + 1 * MM); xa = Math.max(xa, -xm); xb = Math.min(xb, xm)
        importMesh(b, n, 'wood-varnish', boxMesh([xa, FLOOR_Y, zm(zf1)], [xb, FLOOR_Y + h, zm(zf0)])); b.contact(n, 'floor'); b.allowOverlap(n, 'floor', 'on the floor'); b.touches(n, 'floor', 'on the floor')
        for (const o of ['hull', 'keel*', 'deck', 'coaming-*', 'hard-top', 'top-*', 'windscreen']) b.allowOverlap(n, o, 'boxes only'); b.touches(n, 'hull', 'clear of the planking') }
    seat('seat-fore-port', 6.6, 8.1, 0.15, 1.45 * FT, 1.25 * FT); seat('seat-fore-stbd', 6.6, 8.1, -1.45 * FT, -0.15, 1.25 * FT)
    seat('engine-box', 10.2, 12.8, -0.95 * FT, 0.95 * FT, 1.55 * FT)
    seat('bench-aft', 17.0, 18.3, -1.35 * FT, 1.35 * FT, 1.3 * FT)
    for (const a of ['seat-fore-port', 'seat-fore-stbd', 'engine-box', 'bench-aft']) for (const c of ['seat-fore-port', 'seat-fore-stbd', 'engine-box', 'bench-aft']) if (a < c) b.allowOverlap(a, c, 'boxes only')
    // ---- rub strips: along the sheer (full length, 1 1/4 in) and at the waterline in the stern (11.96 ft to the transom
    // at 0.43 ft over the scribed WL, sheet 2); each made into the planking and the hull's outer volume taken out of it
    if (lod < 2) {
        importMesh(b, '__outer', null, outerFromCtx(ctx))
        const strip = (n, zz, yOf, w, h) => { const m = new Mesh(); for (const sd of [1, -1]) m.append(skin(ctx, zz.map(zm), yOf, w, h + 6 * MM, -6 * MM, sd)); importMesh(b, n, 'wood-varnish', m, {smooth: 40}); b.run({op: 'boolean', object: n, with: '__outer', operation: 'DIFFERENCE', cutters: 'keep'})
            b.allowOverlap(n, 'hull', 'fastened on the planking'); b.touches(n, 'hull', 'on the planking'); for (const q of ['deck', 'floor', 'keel*', 'coaming-*', 'stem', 'transom', 'seat-*', 'engine-box', 'bench-aft', 'hard-top', 'top-*']) b.allowOverlap(n, q, 'boxes only') }
        const zsS = []; for (let zf = 0.6; zf < W.transomZ - 0.05; zf += [0.5, 1.5][lod]) zsS.push(zf); zsS.push(W.transomZ - 0.02)
        strip('rub-strip-sheer', zsS, z => sheerY(z) - 1.2 * IN, 1.25 * IN, 0.75 * IN)
        const zsW = []; for (let zf = 11.96; zf < W.transomZ - 0.05; zf += [0.5, 1.5][lod]) zsW.push(zf); zsW.push(W.transomZ - 0.02)
        strip('rub-strip-stern', zsW, () => ym(0.43), 1.25 * IN, 0.75 * IN)
        b.run({op: 'delete', object: '__outer'})
        b.touches('rub-strip-sheer', 'transom', 'clear of the transom'); b.touches('rub-strip-stern', 'transom', 'clear of the transom')
    }
    // ---- under the stern (sheet 2): the strut and shaft, a three-bladed propeller (chosen), the rudder
    {   const yS = ym(-1.05), zH = zm(18.25), R = 0.42 * FT, RS = 0.5 * IN
        const yHull = (() => { const k = colZ.findIndex(v => v <= zm(18.25)); return colRab[Math.max(0, k)] })()
        // the shaft from the keel's after end (the skeg, 16.33 ft) to the propeller, along a line to its hub
        const zK = zm(zSkeg), yK = ym(-1.05)
        importMesh(b, 'shaft', 'steel-dark', revolve([[0, zK], [RS, zK], [RS, zH + 1.5 * IN], [0, zH + 1.5 * IN]], [10, 8, 6][lod], {axis: 'z', center: [0, yS, 0]}), {smooth: 40})
        b.allowOverlap('shaft', 'keel', 'out of the stern tube'); b.touches('shaft', 'keel', 'at the skeg\'s face')
        // the strut: a bronze bracket from under the hull down to the shaft's bearing just ahead of the propeller
        const kAt = z => { const pts = colZ.map((zz, k) => [zz, colRab[k]]).sort((a, c) => a[0] - c[0]); for (let i = 0; i + 1 < pts.length; i++) if (z >= pts[i][0] && z <= pts[i + 1][0]) return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * (z - pts[i][0]) / (pts[i + 1][0] - pts[i][0]); return yHull }
        const yKb = Math.min(kAt(zH + 2.0 * IN), kAt(zH + 4.5 * IN)) - 1 * MM // under the keel's lowest point there (the keel is straight between columns)
        importMesh(b, 'strut', 'brass', boxMesh([-0.375 * IN, yS + RS + 1 * MM, zH + 2.0 * IN], [0.375 * IN, yKb, zH + 4.5 * IN]))
        b.allowOverlap('strut', 'keel-aft', 'bolted under the keel'); b.touches('strut', 'keel-aft', 'its palm on the keel'); b.allowOverlap('strut', 'shaft', 'boxes only'); b.touches('strut', 'shaft', 'its bearing round the shaft')
        // the propeller: three blades on a hub
        const hub = revolve([[0, zH + 1.5 * IN], [1.4 * IN, zH + 1.5 * IN], [1.5 * IN, zH], [1.0 * IN, zH - 2 * IN], [0, zH - 2.5 * IN]], [12, 8, 6][lod], {axis: 'z', center: [0, yS, 0]})
        importMesh(b, 'propeller', 'brass', hub, {smooth: 40})
        const blades = []
        for (let k = 0; k < 3; k++) { const rings = [], nr = [5, 3, 2][lod]
            for (let i = 0; i <= nr; i++) { const r = 1.0 * IN + (R - 1.0 * IN) * i / nr, f = i / nr, c = 0.5 * R * Math.sqrt(Math.max(0.05, 1 - f * f)), tt = 0.3 * IN * (1 - 0.7 * f) + 1 * MM, phi = Math.atan2(0.9 * 2 * R, 2 * Math.PI * r)
                rings.push([[-c / 2, -tt / 2], [c / 2, -tt / 2], [c / 2, tt / 2], [-c / 2, tt / 2]].map(([u, v]) => { const tg = u * Math.cos(phi) - v * Math.sin(phi), ax = u * Math.sin(phi) + v * Math.cos(phi), a = 2 * Math.PI * k / 3 + tg / r; return [r * Math.cos(a), yS + r * Math.sin(a), zH + ax] })) }
            importMesh(b, `__bl${k}`, null, outward(grid(rings, {closed: true, capStart: true, capEnd: true}))); blades.push(`__bl${k}`) }
        b.run({op: 'boolean', object: 'propeller', with: blades, operation: 'UNION'})
        b.allowOverlap('propeller', 'shaft', 'on the shaft'); b.touches('propeller', 'shaft', 'the hub on the shaft')
        for (const n of ['propeller', 'shaft', 'strut']) for (const q of ['hull', 'keel-aft', 'transom', 'floor', 'deck', 'bench-aft', 'coaming-*', 'rub-strip-*']) b.allowOverlap(n, q, 'boxes only')
        b.touches('propeller', 'hull', 'clear of the bottom'); b.touches('propeller', 'keel-aft', 'clear')
        // the rudder: a plate 1 in thick under the counter (sheet 2: 19.0 to 19.8 ft, 0.51 to 1.51 ft under the scribed
        // WL), its stock up through the keel to the after deck; it turns ±35° about its stock
        const zR = zm(19.10), RTH = 1.0 * IN
        const outl = [[zR, ym(-0.55)], [zm(19.80), ym(-0.62)], [zm(19.85), ym(-1.35)], [zm(19.65), ym(-1.51)], [zm(19.25), ym(-1.45)], [zR, ym(-1.30)]]
        importMesh(b, 'rudder', 'brass', prism(outl, [-RTH / 2, 0, 0], [0, 0, 1], [0, 1, 0], [RTH, 0, 0]), {smooth: 20})
        const yTop = sheerY(zR) + CAMBER + 1.5 * IN
        importMesh(b, 'rudder-stock', 'steel-dark', revolve([[0, ym(-0.95)], [0.5 * IN, ym(-0.95)], [0.5 * IN, yTop], [0, yTop]], [10, 8, 6][lod], {axis: 'y', center: [0, 0, zR + 0.5 * IN]}), {smooth: 40})
        b.moves('rudder', [0, 0, zR + 0.5 * IN], 'y', [-35, 35]); b.attach('rudder-stock', 'rudder')
        b.allowOverlap('rudder-stock', 'rudder', 'the blade on its stock'); b.touches('rudder-stock', 'rudder', 'on the blade\'s edge')
        const hole = n => { importMesh(b, n, null, revolve([[0, -3], [0.5 * IN / Math.cos(Math.PI / [10, 8, 6][lod]) + 3 * MM, -3], [0.5 * IN / Math.cos(Math.PI / [10, 8, 6][lod]) + 3 * MM, 3], [0, 3]], 16, {axis: 'y', center: [0, 0, zR + 0.5 * IN]})); return n }
        b.cut('keel-aft', [hole('__rh1')]); b.cut('deck', [hole('__rh2')])
        for (const n of ['rudder', 'rudder-stock']) for (const q of ['keel-aft', 'hull', 'transom', 'deck', 'floor', 'bench-aft', 'propeller', 'shaft', 'strut', 'rub-strip-*', 'coaming-*', 'keel']) b.allowOverlap(n, q, 'boxes only (the motion check clears the rudder)')
    }
    // ---- cleats: one on the foredeck, one on the after deck (sheet 2's plan), chrome-plated (spec)
    for (const [n, zf] of [['cleat-bow', 1.40], ['cleat-stern', 19.55]]) {
        const z = zm(zf), y0 = deckTop(z, 0) + 0.5 * MM, L = 6 * IN, H = 1.6 * IN
        const prof = [[-L / 2, y0 + H], [-L / 2, y0 + H - 0.4 * IN], [-0.8 * IN, y0 + H - 0.6 * IN], [-0.6 * IN, y0], [0.6 * IN, y0], [0.8 * IN, y0 + H - 0.6 * IN], [L / 2, y0 + H - 0.4 * IN], [L / 2, y0 + H]]
        importMesh(b, n, 'chrome', prism(prof.map(([u, y]) => [z + u, y]), [-0.6 * IN, 0, 0], [0, 0, 1], [0, 1, 0], [1.2 * IN, 0, 0]), {smooth: 20})
        b.allowOverlap(n, 'deck', 'screwed to the deck'); b.touches(n, 'deck', 'on the deck'); for (const q of ['hull', 'stem', 'keel*', 'transom', 'rudder*', 'coaming-*', 'rub-strip-*', 'bench-aft']) b.allowOverlap(n, q, 'boxes only')
    }
    void L; void port; void shellRows; void slabMesh
    b.budget([22000, 9000, 3000][lod])
    return b
}

/** linear interpolation of ys over xs at x (xs increasing; clamped) */
function lerpPts(xs, ys, x) { if (x <= xs[0]) return ys[0]; for (let i = 0; i + 1 < xs.length; i++) if (x <= xs[i + 1]) return ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i]); return ys.at(-1) }
import {outerSolid, skinStrip} from '../hull-kit/hull-kit.mjs'
const outerFromCtx = ctx => outerSolid(ctx.rowsM)
const skin = (ctx, zs, yOf, w, h, gap, side) => skinStrip(ctx.rowsM, zs, yOf, w, h, gap, side, true)
