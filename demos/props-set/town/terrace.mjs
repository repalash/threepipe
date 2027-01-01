/**
 * The terrace unit (town-set.spec.md 1.1 shop, 1.2 shop-corner): a plot W wide and D deep, half party walls on its
 * side lines (or a full gable at a terrace end), a shopfront on the ground storey, two flats over in brick with box
 * sashes, an eaves cornice, a slate roof with its ridge along x, half chimney stacks on the party walls.
 *
 * Frame: the origin is the centre of the plot; its side lines x = ±W/2 are the party walls' centre lines, its front line
 * z = +D/2 is the building line (the upper wall's face). Shopfront projections stand in front of it.
 */
import {MM, IN, STEP, GROUND, UPPER, EAVES, BRICK, HALF, GROOVE_MEAN, Parts, WallFrame, brickWall, roofPlane, corniceProfile, onFace, bandProfile, planeCutter} from './common.mjs'
import {sashWindow, trimShare0, sashLayout} from './sash.mjs'
import {Shopfront, SF} from './shopfront.mjs'
import * as kitDoor from '../door/door.mjs'
import {DOOR as KIT_DOOR, T as KIT_T} from '../kit/kit.mjs'

export const PITCH = 35 * Math.PI / 180 // the slate roof (chosen)
export const ROOF_T = 0.05, SLATE_GAUGE = 0.2, SLATE_STEP = 0.010 // battens and slates, perpendicular; course gauge; tail step
export const CORNICE_H = EAVES / 30, CORNICE_P = 0.34 // Benjamin: 1/30 of the wall
export const RECESS = BRICK.one / 2 // built-in courses (string, cornice tails) go half a brick into the wall
export const F1 = STEP + GROUND, F2 = F1 + UPPER // first and second floor lines: 4.15, 7.15
export const WIN1 = {w: 0.95, h: 1.85, sill: F1 + 0.75}, WIN2 = {w: 0.95, h: 1.55, sill: F2 + 0.70} // upper sashes (chosen sizes)
export const BACKWIN = {w: 0.80, h: 1.40} // back windows (chosen)
export const STACK = {w: 0.9, d: 0.6, cap: 0.1, over: 0.05, pot: [0.11, 0.6]} // a whole stack (chosen); IRC R1003.9: 2 ft over the ridge
export const STRING = {y0: F1, h: 0.15, out: 0.03} // the first-floor string course (chosen)
export const DOOR = {w: 0.914, h: 2.134, t: 0.045} // the shop door leaf (Bradford, Richmond; ADA 404.2.3)

const SLOT_J = 'door-paint'

/**
 * Build a terrace unit. opts: W, D, ends {left, right} ('party' | 'end'), bars (lights a sash across), blind (0-1),
 * door (deg, the shop door's pose), stallriser ('panel' | 'tile'), stripes (a striped blind), sign ('board' | 'box'),
 * arched (pharmacy: arched heads to the display lights).
 */
export function buildTerrace(b, o = {}) {
    const lod = b.lod, R = new Parts(b)
    const W = o.W ?? 6.0, D = o.D ?? 10.0
    const ends = {left: 'party', right: 'party', ...(o.ends ?? {})}
    const xL = -W / 2, xR = W / 2, zF = D / 2, zB = -D / 2
    const tL = ends.left === 'end' ? BRICK.one : HALF, tR = ends.right === 'end' ? BRICK.one : HALF
    const xi0 = xL + tL, xi1 = xR - tR // the inside faces of the side walls
    const tF = BRICK.oneHalf, tB = BRICK.one
    const zFi = zF - tF, zBi = zB + tB // the front and back walls' inside faces
    const tan = Math.tan(PITCH)
    const under = z => EAVES + (zF - Math.abs(z)) * tan // the roof's underside (rafter tops): 10.15 at the wall faces
    const yRidge = under(0)
    const names = {}

    // ---- ground slab and floor finish (the origin part) ----
    R.box('slab', 'concrete', [xi0, 0, zBi], [xi1, STEP - 0.02, -zBi])
    // the lobby's tiles replace the floor finish there: the floor is cut round the lobby (below)
    const yC = [F1 - 0.27, F1 - 0.25] // ground ceiling: plaster under the first floor's joists

    // ---- side walls: half party walls (to the plot line) or a full gable at a terrace end ----
    const stackX = s => s < 0 ? [xL, xL + STACK.w / 2] : [xR - STACK.w / 2, xR] // the half stacks on the side lines
    const yStackTop = yRidge + ROOF_T / Math.cos(PITCH) + 0.12 + 0.61 + 0.1 // over the ridge tile by 2 ft, then the cap
    const stackCut = (n, s, grow = 0.002) => { const [a, c] = stackX(s); return R.cutter(n, [s < 0 ? a - grow : a, EAVES, -STACK.d / 2], [s < 0 ? c : c + grow, yStackTop + 1, STACK.d / 2]) }
    // the courses built into the front and back walls (string, cornice tails) run through the side walls' ends too
    const yCor = EAVES - CORNICE_H, yBC = EAVES - 0.2
    const frontRec = [[SF.fascia1, SF.top + 5 * MM], [STRING.y0, STRING.y0 + STRING.h], [yCor, EAVES]], backRec = [[yBC, EAVES]]
    const gableSec = () => { // the side wall's outline in (z, y) under the roof, notched for the courses' tails
        const pts = [[zB, 0], [zF, 0]]
        for (const [ya, yb] of frontRec) pts.push([zF, ya], [zF - RECESS, ya], [zF - RECESS, yb], ...(yb < EAVES ? [[zF, yb]] : []))
        pts.push([zF - RECESS, under(zF - RECESS)], [0, yRidge], [zB + RECESS, under(zB + RECESS)])
        for (const [ya, yb] of [...backRec].reverse()) pts.push(...(yb < EAVES ? [[zB, yb]] : []), [zB + RECESS, yb], [zB + RECESS, ya], [zB, ya])
        return pts
    }
    const recessCuts = (n, x0, x1) => [...frontRec.map(([ya, yb], i) => R.cutter(`${n}-rf${i}`, [x0 - 0.002, ya, zF - RECESS], [x1 + 0.002, yb + (yb >= EAVES ? 0.5 : 0), zF + 0.002])),
        ...backRec.map(([ya, yb], i) => R.cutter(`${n}-rb${i}`, [x0 - 0.002, ya, zB - 0.002], [x1 + 0.002, yb + 0.5, zB + RECESS]))]
    for (const [side, s] of [['l', -1], ['r', 1]]) {
        const end = ends[side === 'l' ? 'left' : 'right'] === 'end'
        const n = end ? `gable-${side}` : `party-${side}`
        const x0 = s < 0 ? xL : xR - (end ? BRICK.one : HALF), x1 = s < 0 ? xL + (end ? BRICK.one : HALF) : xR
        if (end) {
            // a full one-brick gable, its outer face on the plot line, bed joints on it; cut to the roof's underside
            const cut = planeCutter(b, `${n}-rake`, 'z', [[zB - 0.01, EAVES], [0, yRidge], [zF + 0.01, EAVES], [zF + 0.01, yRidge + 2], [zB - 0.01, yRidge + 2]], (s < 0 ? x0 : x0) - 0.002, x1 + 0.002)
            brickWall(R, n, {axis: 'z', a0: zB, a1: zF, uIn: s < 0 ? x1 : x0, uOut: s < 0 ? x0 : x1, y0: 0, y1: yRidge, lod, cuts: [cut, stackCut(`${n}-stack`, s), ...recessCuts(n, x0, x1)]})
        } else {
            b.prismX(n, 'brick', gableSec(), x0, x1); R.add(n, [x0, 0, zB], [x1, yRidge, zF]); b.smooth.set(n, 5)
            b.cut(n, [stackCut(`${n}-stack`, s)])
        }
        names[side] = n
    }

    // ---- floors and ceilings (spec 0.6: what the glass shows) ----
    R.box('ceiling-0', 'plaster', [xi0, yC[0], zBi], [xi1, yC[1], zFi])
    R.box('floor-1', 'wood-raw', [xi0, yC[1], zBi], [xi1, F1, zFi])
    R.box('ceiling-1', 'plaster', [xi0, F2 - 0.27, zBi], [xi1, F2 - 0.25, zFi])
    R.box('floor-2', 'wood-raw', [xi0, F2 - 0.25, zBi], [xi1, F2, zFi])
    R.box('ceiling-2', 'plaster', [xi0, EAVES - 0.22, zBi], [xi1, EAVES - 0.20, zFi])
    R.box('loft', 'wood-raw', [xi0, EAVES - 0.20, zBi], [xi1, EAVES, zFi]) // ceiling joists and boards under the roof void

    // ---- the front: bressumer over the shopfront, the upper wall with its built-in courses ----
    const yBr = [SF.fascia0 + 0.15, SF.fascia1]
    R.box('bressumer', 'steel-dark', [xi0, yBr[0], zFi], [xi1, yBr[1], zF])
    R.box('head-board', SLOT_J, [xi0, SF.fascia0, zFi], [xi1, yBr[0], zF]) // the timber behind the fascia, under the beam
    const frontWins = [], backWins = []
    const bays = o.bays ?? [xL + W / 4, xR - W / 4] // upper bays over the shopfront's quarter points
    const sashOpts = {panes: {cols: o.bars ?? 1, up: 1, down: 1}}
    const fcuts = []
    for (const [st, win] of [[1, WIN1], [2, WIN2]]) for (const [k, cx] of bays.entries()) {
        const w = sashWindow(R, `fw${st}${k}-`, {axis: 'x', cx, y0: win.sill, w: win.w, h: win.h, face: zF, dir: 1, lod, ...sashOpts})
        fcuts.push(...w.cuts); frontWins.push(w)
    }
    brickWall(R, 'front-wall', {axis: 'x', a0: xi0, a1: xi1, uIn: zFi, uOut: zF, y0: SF.fascia1, top: [[zF, EAVES], [zF - RECESS, under(zF - RECESS)], [zFi, under(zFi)]], lod, cuts: fcuts,
        recesses: [[SF.fascia1, SF.top + 5 * MM, RECESS], [STRING.y0, STRING.y0 + STRING.h, RECESS], [yCor, EAVES, RECESS]]})
    b.contact('front-wall', 'bressumer')
    // the string course: a stone band at the first-floor line, its tail built in
    const FX = new WallFrame(R, 'x')
    FX.along('string', 'stone', [[zF - RECESS, STRING.y0], ...onFace(bandProfile(STRING.h, STRING.out, lod), zF, 1, STRING.y0), [zF - RECESS, STRING.y0 + STRING.h]], xL, xR)
    // the eaves cornice (1/30), its tail in the wall; modillions under the corona at LOD 0
    const prof = corniceProfile(CORNICE_H, CORNICE_P, lod)
    FX.along('cornice', 'stone', [[zF - RECESS, yCor], ...onFace(prof, zF, 1, yCor).slice(1, -1), [zF - RECESS, EAVES]], xL, xR)
    if (lod === 0) {
        const mods = []
        for (let x = xL + 0.15, i = 0; x < xR - 0.1; x += 0.3, i++) mods.push(R.box(`mod-${i}`, 'stone', [x - 0.035, yCor + 0.30 * CORNICE_H, zF + 0.24 * CORNICE_P], [x + 0.035, yCor + 0.45 * CORNICE_H, zF + 0.74 * CORNICE_P]))
        R.join('modillions', mods)
    }
    // the ogee gutter on the cornice (cast iron, chosen 0.25 x 0.12)
    const gutterSec = (zw, sgn) => { const g = lod === 2 ? [[0, 0], [0.25, 0], [0.25, 0.12], [0, 0.12]] : [[0, 0], [0.18, 0], [0.22, 0.03], [0.23, 0.07], [0.25, 0.12], [0.24, 0.12], [0.215, 0.07], [0.20, 0.03], [0.17, 0.015], [0.02, 0.015], [0.02, 0.12], [0, 0.12]]; return g.map(([u, y]) => [zw + sgn * u, EAVES + y]) }
    R.prismX('gutter-f', 'steel-dark', gutterSec(zF, 1), xL, xR)

    // ---- roof: two slate planes from the eaves to the ridge, a clay ridge, the stacks through them ----
    const mode = lod < 2 ? 'full' : 'mean'
    const rp = {x0: xL, x1: xR, yE: EAVES, zR: 0, pitch: PITCH, t: ROOF_T, gauge: SLATE_GAUGE, step: SLATE_STEP, mode}
    const roofF = roofPlane(R, 'roof-f', 'slate', {...rp, zE: zF})
    roofPlane(R, 'roof-b', 'slate', {...rp, zE: zB})
    const yRt = roofF.surf(0) // the slates' top at the ridge line
    const rw = 0.15, rh = 0.12 // the ridge tile's half width and its height over the ridge (chosen)
    // a roll over the ridge, its feet on both slopes' real (coursed) surface
    const yF = roofF.surf(rw), ridge = [[rw, yF], [0, yRt], [-rw, yF]]
    for (let k = 1; k < 6; k++) { const a = Math.PI * k / 6; ridge.push([-rw * Math.cos(a), yF + (yRt + rh - yF) * Math.sin(a)]) }
    R.prismX('ridge', 'clay-tile', ridge, xL, xR)
    for (const [side, s] of [['l', -1], ['r', 1]]) for (const n of ['roof-f', 'roof-b', 'ridge']) b.cut(n, [stackCut(`${n}-st${side}`, s)])
    // half stacks of brick with a stone cap and two clay pots each
    for (const [side, s] of [['l', -1], ['r', 1]]) {
        const [a, c] = stackX(s), capY = yStackTop - STACK.cap
        R.box(`stack-${side}`, 'brick', [a, EAVES, -STACK.d / 2], [c, capY, STACK.d / 2])
        R.box(`cap-${side}`, 'stone', [s < 0 ? a : a - STACK.over, capY, -STACK.d / 2 - STACK.over], [s < 0 ? c + STACK.over : c, yStackTop, STACK.d / 2 + STACK.over])
        for (const [k, z] of [[0, -0.15], [1, 0.15]]) R.cyl(`pot-${side}${k}`, 'clay-tile', [(a + c) / 2, yStackTop, z], STACK.pot[0], STACK.pot[1], {segments: [16, 10, 6][lod], radiusTop: STACK.pot[0] * 0.8})
        b.contact(`cap-${side}`, `stack-${side}`)
    }

    // ---- the back wall: kit door and a window on the ground floor, two windows a storey over ----
    const bcuts = []
    const doorX = xL + W / 4
    const ro = KIT_DOOR.ro
    bcuts.push(R.cutter('bw-door-ro', [doorX - ro[0] / 2, STEP, zB - 0.002], [doorX + ro[0] / 2, STEP + ro[1], zBi + 0.002]))
    for (const [st, y0] of [[0, 1.05], [1, F1 + 0.85], [2, F2 + 0.85]]) for (const [k, cx] of bays.entries()) {
        if (st === 0 && k === 0) continue
        const w = sashWindow(R, `bw${st}${k}-`, {axis: 'x', cx, y0, w: BACKWIN.w, h: BACKWIN.h, face: zB, dir: -1, lod, ...sashOpts})
        bcuts.push(...w.cuts); backWins.push(w)
    }
    brickWall(R, 'back-wall', {axis: 'x', a0: xi0, a1: xi1, uIn: zBi, uOut: zB, y0: 0, top: [[zB, EAVES], [zB + RECESS, under(zB + RECESS)], [zBi, under(zBi)]], lod, cuts: bcuts, recesses: [[yBC, EAVES, RECESS]]})
    // the back eaves: a corbelled brick course (two courses out 80 mm) and a gutter on it
    FX.along('corbel-b', 'brick', [[zB + RECESS, yBC], [zB - 0.04, yBC], [zB - 0.04, yBC + 0.075], [zB - 0.08, yBC + 0.075], [zB - 0.08, EAVES], [zB + RECESS, EAVES]], xL, xR)
    R.prismX('gutter-b', 'steel-dark', gutterSec(zB, -1), xL, xR)
    b.place(kitDoor, 'back-door', {rotY: 2, move: [doorX, STEP, zB + KIT_T / 2]})
    R.group('back-door/*', [doorX - ro[0] / 2 - 0.06, 0, zB - 0.05], [doorX + ro[0] / 2 + 0.06, STEP + ro[1] + 0.06, zB + KIT_T + 0.01])

    // ---- the shopfront ----
    const sf = new Shopfront(R, {axis: 'x', face: zF, dir: 1, lod, riserKind: o.stallriser ?? 'panel', riserSlot: o.stallriser === 'tile' ? 'brick' : SLOT_J})
    const half = s => (ends[s < 0 ? 'left' : 'right'] === 'end' ? SF.pilaster : SF.pilaster / 2)
    const pa0 = xL + half(-1), pa1 = xR - half(1) // the pilasters' inner faces: the fascia's ends
    sf.pilaster('pil-l-', xL, pa0, {plinth: [xL, pa0 + SF.plinthW]})
    sf.pilaster('pil-r-', pa1, xR, {plinth: [pa1 - SF.plinthW, xR]})
    sf.fascia('fascia', pa0, pa1)
    sf.cornice('sf-cornice', xL, xR, RECESS)
    const front = buildShopfront(R, sf, {xi0, xi1, zF, lod, o, names})
    blindAndSign(R, sf, {pa0, pa1, xR, zF, lod, o})

    // ---- interior shells ----
    const lin = (n, mn, mx) => R.box(n, 'plaster', mn, mx)
    for (const [k, y0, y1] of [[0, STEP, yC[0]], [1, F1, F2 - 0.27], [2, F2, EAVES - 0.22]]) {
        lin(`lin-l${k}`, [xi0, y0, zBi], [xi0 + 0.0125, y1, zFi])
        lin(`lin-r${k}`, [xi1 - 0.0125, y0, zBi], [xi1, y1, zFi])
    }
    // plaster on the inside faces of the front and back walls, round the windows' inner openings (LOD 0-1)
    if (lod < 2) {
        const hole = (n, ws, u0, u1) => ws.map((w, i) => R.cutter(`${n}-h${i}`, [w.a0 - 0.06, w.y0 - 0.06, u0 - 0.002], [w.a1 + 0.06, w.yT + 0.06, u1 + 0.002]))
        const wsAt = (ws, y0, y1) => ws.filter(w => w.yT > y0 && w.y0 < y1)
        for (const [k, y0, y1] of [[1, F1, F2 - 0.27], [2, F2, EAVES - 0.22]]) {
            const n = `lin-f${k}`; R.box(n, 'plaster', [xi0 + 0.0125, y0, zFi - 0.0125], [xi1 - 0.0125, y1, zFi]); b.cut(n, hole(n, wsAt(frontWins, y0, y1), zFi - 0.0125, zFi))
        }
        for (const [k, y0, y1] of [[0, STEP, yC[0]], [1, F1, F2 - 0.27], [2, F2, EAVES - 0.22]]) {
            const n = `lin-b${k}`; R.box(n, 'plaster', [xi0 + 0.0125, y0, zBi], [xi1 - 0.0125, y1, zBi + 0.0125])
            const hs = hole(n, wsAt(backWins, y0, y1), zBi, zBi + 0.0125)
            if (k === 0) hs.push(R.cutter(`${n}-door`, [doorX - ro[0] / 2, STEP - 0.002, zBi - 0.002], [doorX + ro[0] / 2, STEP + ro[1], zBi + 0.0145]))
            b.cut(n, hs)
        }
        R.box('counter', 'wood-raw', [-1.6, STEP, 1.0], [0.6, STEP + 0.86, 1.55])
        R.box('counter-top', SLOT_J, [-1.65, STEP + 0.86, 0.95], [0.65, STEP + 0.90, 1.6])
        b.contact('counter-top', 'counter')
    }

    // ---- checks (spec 3) ----
    b.landmark('plot width: the side walls\' outer faces (left)', names.l, 'min', 'x', xL)
    b.landmark('plot width: the side walls\' outer faces (right)', names.r, 'max', 'x', xR)
    if (ends.left !== 'end') b.landmark('half party wall 107.5', names.l, 'size', 'x', HALF)
    b.landmark('ground floor at 150', 'floor-0', 'max', 'y', STEP, 1 * MM)
    b.landmark('first floor at 4150', 'floor-1', 'max', 'y', F1, 1 * MM)
    b.landmark('second floor at 7150', 'floor-2', 'max', 'y', F2, 1 * MM)
    b.landmark('eaves at 10150 (the cornice top)', 'cornice', 'max', 'y', EAVES, 1 * MM)
    b.landmark('eaves cornice 1/30 of the eaves height (338)', 'cornice', 'size', 'y', CORNICE_H, 2 * MM)
    b.landmark('stallriser 600', 'riser-0', 'size', 'y', SF.riser, 1 * MM)
    b.landmark('fascia 600 (3250 to 3850)', 'fascia', 'size', 'y', SF.fascia1 - SF.fascia0, 1 * MM)
    b.landmark('pilaster 200 wide (a party pilaster is half of one: 100)', 'pil-l-shaft', 'size', 'x', half(-1), 1 * MM)
    b.landmark('display glass set back 114 (≥ 102) behind the building line', 'glass-d0', 'max', 'z', zF - SF.glassU[0], 1 * MM)
    b.landmark('shop door leaf 914 wide', 'door', 'size', 'x', DOOR.w, 1 * MM)
    b.landmark('shop door leaf 2134 tall', 'door', 'size', 'y', DOOR.h, 1 * MM)
    b.landmark('door\'s bottom panel top level with the cill (660)', 'door-glass', 'min', 'y', SF.cill, 1 * MM)
    b.landmark('threshold ≤ 13 (10 mm over the lobby floor)', 'threshold', 'size', 'y', 10 * MM, 1 * MM)
    b.landmark('first-floor sill top (above the fascia top, 3850)', `fw10-sill`, 'max', 'y', WIN1.sill - (lod < 2 ? 0 : 0.0125), 1 * MM)
    b.landmark('sashes 102 behind the brick face (the outer sash\'s face, 10 mm in the box)', lod < 2 ? 'fw10-upper' : 'fw10-ring', 'max', 'z', zF - 0.112, 1 * MM)
    if (lod < 2) b.landmark('the box frame behind the face by 102 (≥ 50)', 'fw10-frame', 'max', 'z', zF - 0.102, 1 * MM)
    b.landmark('chimney top ≥ ridge + 610 (cap top)', 'cap-l', 'max', 'y', yStackTop, 1 * MM)
    if (WIN1.h <= WIN2.h) throw new Error('window heights must fall each storey up')
    b.verify('window heights fall each storey up (h1 > h2)', [], () => ({got: `${WIN1.h} > ${WIN2.h}`, want: 'h1 > h2', ok: WIN1.h > WIN2.h}))
    b.verify('stallriser and fascia each ≤ 20% of the shopfront (4000)', [], () => ({got: `${(SF.riser / SF.top * 100).toFixed(0)}%, ${((SF.fascia1 - SF.fascia0) / SF.top * 100).toFixed(0)}%`, want: '≤ 20%', ok: SF.riser / SF.top <= 0.2 && (SF.fascia1 - SF.fascia0) / SF.top <= 0.2}))
    b.verify('chimney top over the ridge (2 ft = 610)', [], () => { const d = yStackTop - (yRt + rh); return {got: `${(d / MM).toFixed(0)} mm`, want: '≥ 610', ok: d >= 0.61} })
    // the trim's share of a window face across levels (spec 0.8: within 20% of LOD 0)
    for (const [label, w, opts] of [['first floor', frontWins[0], {w: WIN1.w, h: WIN1.h, ...sashOpts}], ['back', backWins[0], {w: BACKWIN.w, h: BACKWIN.h, ...sashOpts}]]) {
        const s0 = trimShare0(opts)
        b.verify(`trim share of a ${label} window's face = LOD 0's (± 20%)`, [], () => ({got: `${(w.trim * 100).toFixed(1)}%`, want: `${(s0 * 100).toFixed(1)}% ± 20%`, ok: Math.abs(w.trim - s0) <= 0.2 * s0}))
    }
    // a copy one plot along only touches: the party halves, roofs, cornices and half stacks meet on the plot line
    if (ends.left !== 'end' && ends.right !== 'end' && !o.corner) b.tile = {step: [W, 0, 0]}
    return {R, xL, xR, zF, zB, xi0, xi1, yRidge, yStackTop, under, names, frontWins, backWins, ends, W, D}
}

/**
 * The blind (Reading SPD: in a box under the cornice, the fascia's width, no side panels, 2.4 m headroom when out): a
 * box, a roller, the fabric out to a front bar on two arms pivoted on the fascia, a valance; `blind` 0 (in) to 1 (out).
 * The hanging sign (Bradford: bottom ≥ 2.6 m): a wall plate, an arm with a stay, a blank board (or a box) on hooks.
 */
function blindAndSign(R, sf, {pa0, pa1, xR, zF, lod, o}) {
    const b = R.b, f = o.blind ?? 0, J = SLOT_J
    const fz = zF + SF.fasciaOut // the fascia's face
    const box = [[fz, SF.fascia1], [fz + 0.14, SF.fascia1], [fz + 0.14, 3.77], [fz + 0.12, 3.77], [fz + 0.12, 3.83], [fz + 0.02, 3.83], [fz + 0.02, 3.70], [fz, 3.70]]
    R.prismX('blind-box', J, box, pa0, pa1)
    R.box('blind-ends', J, [pa0, 3.70, fz + 0.02], [pa0 + 0.02, 3.83, fz + 0.12]); R.box('blind-ends-r', J, [pa1 - 0.02, 3.70, fz + 0.02], [pa1, 3.83, fz + 0.12])
    R.join('blind-end', ['blind-ends', 'blind-ends-r'])
    const C = [fz + 0.07, 3.775], r = 0.035, xa = pa0 + 0.02, xb = pa1 - 0.02
    R.cyl('roller', 'fabric-a', [xa, C[1], C[0]], r, xb - xa, {axis: 'x', segments: [16, 10, 6][lod]})
    // the bar: parked under the box (in) or out 2.0 m, down 1.02 m (out): its bottom at 2.62 with the valance to 2.44
    const OUT = 2.0, DROP = 1.02, zc = C[0] + OUT * f, yb = 3.70 - DROP * f
    R.box('blind-bar', J, [xa, yb - 0.06, zc - 0.05], [xb, yb, zc + 0.05])
    const parts = {a: [], b: []}
    if (f > 0) {
        // the fabric: from its lower tangent on the roller to the bar's top back edge, 4 mm thick
        const B = [zc - 0.05, yb], v = [B[0] - C[0], B[1] - C[1]], d = Math.hypot(...v), al = Math.asin(r / d)
        const u = [-v[0] / d, -v[1] / d], rot = a => [u[0] * Math.cos(a) - u[1] * Math.sin(a), u[0] * Math.sin(a) + u[1] * Math.cos(a)]
        // of the two tangents from B, the lower one (the fabric leaves the roller's underside)
        const cands = [rot(al), rot(-al)].map(w => { const L = Math.sqrt(d * d - r * r); return [B[0] + w[0] * L, B[1] + w[1] * L] })
        const T = cands[0][1] < cands[1][1] ? cands[0] : cands[1]
        const n = [(T[0] - C[0]) / r, (T[1] - C[1]) / r], t = 0.004
        const sheet = [T, B, [B[0] + n[0] * t, B[1] + n[1] * t], [T[0] + n[0] * t, T[1] + n[1] * t]]
        const valance = [[zc + 0.05, yb], [zc + 0.054, yb], [zc + 0.054, yb - 0.24], [zc + 0.05, yb - 0.24]]
        const strips = o.stripes ? Math.round((xb - xa) / (lod < 2 ? 0.25 : 0.5)) : 1 // 250 mm stripes; at LOD 2 (1.6 px) pairs merge into 500 mm, the colours' shares kept
        for (let i = 0; i < strips; i++) {
            const x0 = xa + (xb - xa) * i / strips, x1 = xa + (xb - xa) * (i + 1) / strips, slot = i % 2 ? 'fabric-b' : 'fabric-a'
            R.prismX(`fab-${i}`, slot, sheet, x0, x1); R.prismX(`val-${i}`, slot, valance, x0, x1)
            parts[i % 2 ? 'b' : 'a'].push(`fab-${i}`, `val-${i}`)
        }
        if (parts.a.length) R.join('blind-a', parts.a)
        if (parts.b.length) R.join('blind-b', parts.b)
        // the arms: from pivots on the fascia (3.30) to the bar's underside, under the fabric
        for (const [k, x] of [[0, xa + 0.03], [1, xb - 0.06]]) {
            const P0 = [fz, 3.30], P1 = [zc, yb - 0.06], dz = P1[0] - P0[0], dy = P1[1] - P0[1], L = Math.hypot(dz, dy), m = [-dy / L * 0.015, dz / L * 0.015]
            R.prismX(`arm-${k}`, 'steel-dark', [[P0[0], P0[1] + 0.02], [P1[0] + m[0], P1[1] + m[1]], [P1[0] - m[0], P1[1] - m[1]], [P0[0], P0[1] - 0.02]], x, x + 0.03)
            R.overlap(`arm-${k}`, 'blind-bar', 'the arm is pinned into the bar')
        }
        R.overlap('blind-*', 'roller', 'the fabric leaves the roller on its tangent')
        R.overlap('blind-*', 'blind-bar', 'the fabric is wrapped on the bar')
        b.landmark('blind out: its lowest point (the valance) 2440 (≥ 2400 headroom)', o.stripes ? 'blind-a' : 'blind-a', 'min', 'y', yb - 0.24, 1 * MM)
        b.verify('blind out: lowest point ≥ 2400', [], () => ({got: `${((yb - 0.24) / MM).toFixed(0)} mm`, want: '≥ 2400', ok: yb - 0.24 >= 2.4 - 1e-9}))
    }
    b.landmark('blind box = the fascia\'s width', 'blind-box', 'size', 'x', pa1 - pa0, 1 * MM)
    // the hanging sign at the first floor, between the right bay and the party wall
    const sx = xR - 0.45, t = o.sign === 'box' ? 0.10 : 0.02
    R.box('sign-plate', 'steel-dark', [sx - 0.02, 5.05, zF - 0.01], [sx + 0.02, 5.55, zF + 0.01])
    R.overlap('sign-plate', 'front-wall', 'bolted into the brickwork')
    R.box('sign-arm', 'steel-dark', [sx - 0.02, 5.45, zF + 0.01], [sx + 0.02, 5.49, zF + 1.0])
    R.prismX('sign-stay', 'steel-dark', [[zF + 0.01, 5.10], [zF + 0.30, 5.45], [zF + 0.25, 5.45], [zF + 0.01, 5.15]], sx - 0.015, sx + 0.015)
    R.overlap('sign-stay', 'sign-arm', 'welded'); R.overlap('sign-stay', 'sign-plate', 'welded')
    // the board hangs on two hooks (at LOD 2, 10 mm hooks are a fifteenth of a pixel: the board hangs from the arm)
    const yS = lod < 2 ? 5.30 : 5.45
    if (lod < 2) for (const [k, z] of [[0, zF + 0.40], [1, zF + 0.85]]) R.box(`sign-hook-${k}`, 'steel-dark', [sx - 0.005, 5.30, z - 0.005], [sx + 0.005, 5.45, z + 0.005])
    R.box('sign-board', J, [sx - t, yS - 0.60, zF + 0.35], [sx + t, yS, zF + 0.95])
    b.landmark(`sign board bottom ${((yS - 0.6) * 1000).toFixed(0)} (≥ 2600)`, 'sign-board', 'min', 'y', yS - 0.60, 1 * MM)
}

/** the shopfront's bays: a side door to the flats, the display window, the recessed lobby with the shop door, a light */
function buildShopfront(R, sf, {xi0, xi1, zF, lod, o, names}) {
    const b = R.b, P = SF.post, U = d => zF - d, J = SLOT_J
    const side1 = xi0 + DOOR.w + 2 * 0.003 + 2 * 0.0575 // the side door's bay
    const lobby = o.lobby ?? 1.5, mouth = [lobby - 0.83, lobby + 0.83], dj = [lobby - 0.51, lobby + 0.51] // the lobby mouth; the door frame's outer edges
    // stallrisers and cills
    sf.riser('riser-0', side1, mouth[0]); sf.riser('riser-1', mouth[1], xi1)
    sf.cill('cill-0', side1, mouth[0]); sf.cill('cill-1', mouth[1], xi1)
    // posts (from the cill, the side door's jambs from the step) up to the head; lights under the transom bar between them
    const y0 = SF.cill, yT = SF.transom
    const mid = (side1 + 0.1 + mouth[0] - P) / 2
    sf.post('sd-jamb-l', xi0, xi0 + 0.0575, STEP, SF.head); sf.post('sd-jamb-r', side1 - 0.0575, side1, STEP, SF.head); sf.post('post-0', side1, side1 + 0.1, y0, SF.head)
    sf.post('post-1', mid - P / 2, mid + P / 2, y0, SF.head)
    sf.post('post-2', mouth[0] - P, mouth[0], y0, SF.head); sf.post('post-3', mouth[1], mouth[1] + P, y0, SF.head)
    sf.post('post-4', xi1 - P, xi1, y0, SF.head)
    const lights = [[side1 + 0.1, mid - P / 2], [mid + P / 2, mouth[0] - P], [mouth[1] + P, xi1 - P]]
    // the transom bars and lights: over the side door, the lobby, and (square-headed fronts) the display lights
    const spans = [[xi0 + 0.0575, side1 - 0.0575], [mouth[0], mouth[1]], ...(o.arched ? [] : lights)]
    spans.forEach(([a, c], i) => { sf.post(`transom-${i}`, a, c, yT, SF.tBar); sf.glass(`tlight-${i}`, a, c, SF.tBar, SF.head) })
    if (o.arched) {
        // pharmacy: tall lights with semicircular heads under the head, a spandrel round each arch (chosen)
        lights.forEach(([a, c], i) => {
            const r = (c - a) / 2, cx = (a + c) / 2, yS = SF.head - 0.03 - r, n = lod === 0 ? 12 : lod === 1 ? 6 : 4, arc = []
            for (let k = 0; k <= n; k++) { const t = Math.PI * (1 - k / n); arc.push([cx + r * Math.cos(t), yS + r * Math.sin(t)]) }
            sf.F.thru(`glass-d${i}`, 'glass', [[a, y0], [c, y0], ...arc.slice().reverse()], U(SF.glassU[1]), U(SF.glassU[0]))
            sf.F.thru(`spandrel-${i}`, J, [[a, SF.head], ...arc, [c, SF.head]], U(SF.frameU[1]), U(SF.frameU[0]))
        })
    } else lights.forEach(([a, c], i) => sf.glass(`glass-d${i}`, a, c, y0, yT))
    sf.post('head', xi0, xi1, SF.head, SF.fascia0)
    // ---- the side door to the flats (panelled, inswing) on a stone step ----
    R.box('step-side', 'stone', [xi0, 0, U(SF.riserU[1])], [side1, STEP, zF])
    const sdx = [xi0 + 0.0575 + 0.003, side1 - 0.0575 - 0.003], sdy = [STEP + 0.003, STEP + 0.003 + DOOR.h]
    sf.post('sd-head', xi0 + 0.0575, side1 - 0.0575, sdy[1] + 0.003, sdy[1] + 0.053)
    sf.glass('sd-fan', xi0 + 0.0575, side1 - 0.0575, sdy[1] + 0.053, yT) // the fanlight over the side door
    const sdu = [U(SF.frameU[0] + 0.005), U(SF.frameU[0] + 0.005 + DOOR.t)]
    sf.F.box('side-door', J, sdx[0], sdx[1], sdy[0], sdy[1], sdu[0], sdu[1])
    if (lod === 0) {
        const cuts = []
        for (const [i, [ya, yb]] of [[sdy[0] + 0.2, sdy[0] + 0.95], [sdy[0] + 1.1, sdy[1] - 0.15]].entries()) for (const [j, [xa, xb]] of [[sdx[0] + 0.11, (sdx[0] + sdx[1]) / 2 - 0.05], [(sdx[0] + sdx[1]) / 2 + 0.05, sdx[1] - 0.11]].entries())
            cuts.push(sf.F.box(`sd-panel-${i}${j}`, null, xa, xb, ya, yb, U(SF.frameU[0] + 0.003), U(SF.frameU[0] + 0.013)))
        b.cut('side-door', cuts)
    }
    b.moves('side-door', [sdx[0] - 0.003, 0, sdu[1]], 'y', [30, 60, 90]) // inward (-z) on its left edge
    // ---- the lobby: tiled floor at the step's height, splayed glazed returns, the door at its back ----
    const zD = zF - 1.0 // the door frame's front face: 1.0 m back
    // the lobby's plan (x, z): the mouth at the building line, splayed back to the door frame; clipped at z = zc on its own edges
    const lobAt = zc => { const e = (x0, x1) => x0 + (x1 - x0) * (zF - zc) / (zF - (zD - 0.1)); return [[e(mouth[0] - P, dj[0]), zc], [e(mouth[1] + P, dj[1]), zc], [dj[1], zD - 0.1], [dj[0], zD - 0.1]] }
    const zr = U(SF.riserU[1])
    b.prismY('lobby-tiles', 'stone', lobAt(zr), STEP - 0.02, STEP); R.add('lobby-tiles', [mouth[0] - P, STEP - 0.02, zD - 0.1], [mouth[1] + P, STEP, zr])
    R.box('lobby-step', 'stone', [mouth[0], 0, zr], [mouth[1], STEP, zF])
    // the floor finish, less the lobby
    const fc = `floor-0-lobby`; b.prismY(fc, null, lobAt(zr + 0.002), STEP - 0.022, STEP + 0.002)
    R.box('floor-0', 'wood-raw', [xi0, STEP - 0.02, -zr], [xi1, STEP, zr])
    b.cut('floor-0', [fc])
    // the returns: a riser to the cill height and glass to the transom, from the corner posts to the door frame
    for (const [k, s, pa, pd] of [[0, -1, mouth[0] - P / 2, dj[0] + 0.025], [1, 1, mouth[1] + P / 2, dj[1] - 0.025]]) {
        const z0 = U(SF.frameU[1]), z1 = zD, dx = pd - pa, dz = z1 - z0, L = Math.hypot(dx, dz)
        const nx = -dz / L, nz = dx / L // across the return
        const quad = (t, za, zb) => { const xa = pa + dx * (za - z0) / dz, xb = pa + dx * (zb - z0) / dz; const off = t / Math.abs(nx); return [[xa - off, za], [xa + off, za], [xb + off, zb], [xb - off, zb]] }
        const rq = quad(0.04, U(SF.riserU[1]), z1)
        b.prismY(`ret-riser-${k}`, J, rq, STEP, SF.cill); R.add(`ret-riser-${k}`, [Math.min(...rq.map(p => p[0])), STEP, z1], [Math.max(...rq.map(p => p[0])), SF.cill, U(SF.riserU[1])])
        const gq = quad(0.003, z0, z1)
        b.prismY(`ret-glass-${k}`, 'glass', gq, SF.cill, yT); R.add(`ret-glass-${k}`, [Math.min(...gq.map(p => p[0])), SF.cill, z1], [Math.max(...gq.map(p => p[0])), yT, z0])
        void nz
    }
    b.prismY('lobby-ceiling', J, lobAt(U(SF.frameU[1])), yT, SF.tBar)
    R.add('lobby-ceiling', [mouth[0] - P, yT, zD - 0.1], [mouth[1] + P, SF.tBar, U(SF.frameU[1])])
    // the shop door: frame, threshold, a half-glazed leaf (inswing), the fanlight over it
    const fz = [zD - 0.1, zD]
    R.box('dj-l', J, [dj[0], STEP, fz[0]], [dj[0] + 0.05, yT, fz[1]]); R.box('dj-r', J, [dj[1] - 0.05, STEP, fz[0]], [dj[1], yT, fz[1]])
    R.box('threshold', 'aluminium', [dj[0] + 0.05, STEP, fz[0]], [dj[1] - 0.05, STEP + 0.010, fz[1]])
    const lx = [lobby - DOOR.w / 2, lobby + DOOR.w / 2], ly = [STEP + 0.013, STEP + 0.013 + DOOR.h], lz = [fz[0] + 0.005, fz[0] + 0.005 + DOOR.t]
    R.box('door-head', J, [dj[0] + 0.05, ly[1] + 0.003, fz[0]], [dj[1] - 0.05, ly[1] + 0.053, fz[1]])
    R.box('fanlight', 'glass', [dj[0] + 0.05, ly[1] + 0.053, (fz[0] + fz[1]) / 2 - 0.003], [dj[1] - 0.05, yT, (fz[0] + fz[1]) / 2 + 0.003])
    R.box('door', J, [lx[0], ly[0], lz[0]], [lx[1], ly[1], lz[1]])
    const gl = [lx[0] + 0.11, SF.cill, lx[1] - 0.11, ly[1] - 0.2]
    b.cut('door', [R.cutter('door-light', [gl[0], gl[1], lz[0] - 0.002], [gl[2], gl[3], lz[1] + 0.002])])
    R.box('door-glass', 'glass', [gl[0], gl[1], (lz[0] + lz[1]) / 2 - 0.003], [gl[2], gl[3], (lz[0] + lz[1]) / 2 + 0.003])
    if (lod < 2) {
        // a brass pull on each face at 1.0 m (ADA 404.2.7: 34-48 in)
        R.box('pull-o', 'brass', [lx[1] - 0.09, STEP + 0.85, lz[1]], [lx[1] - 0.07, STEP + 1.15, lz[1] + 0.05])
        R.box('pull-i', 'brass', [lx[1] - 0.09, STEP + 0.85, lz[0] - 0.05], [lx[1] - 0.07, STEP + 1.15, lz[0]])
        for (const n of ['pull-o', 'pull-i']) b.attach(n, 'door')
    } else b.dropSlot('brass', 'handles and knobs are under 2 px at the LOD 2 distance (spec 0.8)')
    b.attach('door-glass', 'door')
    const ang = o.door ?? 0
    // the leaf turns on its left edge, inward (-z)
    b.moves('door', [lx[0] - 0.003, 0, lz[0]], 'y', [30, 60, 90])
    if (ang) b.run({op: 'transform', object: ['door', 'door-glass', ...(lod < 2 ? ['pull-o', 'pull-i'] : [])], angle: ang * Math.PI / 180, axis: 'y', pivot: [lx[0] - 0.003, 0, lz[0]]})
    b.verify('shop door: clear width at 90° (the leaf\'s face to the far jamb) ≥ 815', [], () => { const c = (dj[1] - 0.05) - (lx[0] - 0.003 + DOOR.t); return {got: `${(c / MM).toFixed(0)} mm`, want: '≥ 815', ok: c >= 0.815} })
    return {lobby, mouth, lx, lz}
}
