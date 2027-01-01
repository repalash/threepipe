/**
 * mansion: a Georgian five-bay house (town-set.spec.md 1.7) after Benjamin's town house (American Builder's Companion,
 * 1827, Plate LIII: 54 x 35 ft) and his rules (Practice of Architecture, 1833): three storeys on a 0.9 m stone plinth,
 * rooms of 12, 10 and 9 ft; five bays of sashes glazed with his panes (6-over-6 of 12½ x 21 and 12½ x 20 in, 3-over-6 of
 * 12½ x 19 in), piers equal; brick walls two bricks thick with stone quoins and string courses; a modillion cornice of
 * 1/30 of the wall; a hipped slate roof with two end stacks; a pedimented Doric doorcase with a fanlight up five steps.
 *
 * Origin: the centre of the walls' footprint, front +z.
 */
import {MM, IN, FT, BRICK, GROOVE_MEAN, Parts, WallFrame, brickWall, corniceProfile, onFace, bandProfile} from '../town/common.mjs'
import {sashWindow, sashLayout, trimShare0, SASH} from '../town/sash.mjs'
import {hipRoof, aboveRoof, roll, eavePlanes, underAt, halfSpace} from '../town/plan.mjs'
import {finishTerrace} from '../town/terrace-checks.mjs'

export const meta = {id: 'mansion', label: 'Georgian five-bay house', colors: {brick: '#86452f', stone: '#cfc6b4', 'door-paint': '#1e2a24', trim: '#f2efe7'},
    poses: [{label: 'front door open', params: {door: 80}}]}

const W = 54 * FT, D = 35 * FT // the walls (Benjamin, Plate LIII)
const PLINTH = 0.9, ST = [3.96, 3.35, 3.04] // the plinth (chosen); storeys: 12, 10 ft rooms (Benjamin) and 9 ft (chosen), each + 0.3 floor
const TW = BRICK.two, PITCH = 30 * Math.PI / 180 // walls two bricks (chosen); the hipped roof (chosen)
const PANES = [{cols: 3, up: 2, down: 2, ph: 21 * IN}, {cols: 3, up: 2, down: 2, ph: 20 * IN}, {cols: 3, up: 1, down: 2, ph: 19 * IN}] // Benjamin's glass
const SILLS = [0.75, 0.55, 0.60] // each storey's sill over its floor (chosen)
const SW = 3 * 12.5 * IN + 2 * SASH.bar + 2 * SASH.stile // the sash's width: three panes, two bars, two stiles = 1.087

export function build(b) {
    const lod = b.lod, R = new Parts(b)
    const hx = W / 2, hz = D / 2
    const yF = [PLINTH, PLINTH + ST[0], PLINTH + ST[0] + ST[1]], EAVES = PLINTH + ST[0] + ST[1] + ST[2]
    const CH = (EAVES - PLINTH) / 30 // the cornice: 1/30 of the wall over the plinth
    const yCor = EAVES - CH
    const pier = (W - 5 * SW) / 6, bays = Array.from({length: 5}, (_, i) => -hx + pier + SW / 2 + i * (SW + pier))
    const STR = [[yF[1] - 0.2, yF[1]], [yF[2] - 0.2, yF[2]]] // string courses at the first and second floor lines (200, 40 proud)
    const rec = [...STR.map(([a, c]) => [a, c, BRICK.one / 2]), [yCor, EAVES, BRICK.one / 2]]
    // ---- the plinth: stone, rusticated (V joints at 0.3 m, LOD 0), its top weathered back to the wall (the water table) ----
    const pl = (face, dir) => {
        const out = face + dir * 0.05, pts = [[face - dir * TW, 0], [out, 0]]
        if (lod === 0) for (const y of [0.3, 0.6]) pts.push([out, y - 0.012], [out - dir * 0.012, y], [out, y + 0.012])
        pts.push([out, PLINTH - 0.08], [face, PLINTH], [face - dir * TW, PLINTH])
        return pts
    }
    const FX = new WallFrame(R, 'x'), FZ = new WallFrame(R, 'z')
    FX.along('plinth-f', 'stone', pl(hz, 1), -hx - 0.05, hx + 0.05); FX.along('plinth-b', 'stone', pl(-hz, -1), -hx - 0.05, hx + 0.05)
    FZ.along('plinth-l', 'stone', pl(-hx, -1), -hz + TW, hz - TW); FZ.along('plinth-r', 'stone', pl(hx, 1), -hz + TW, hz - TW)
    // (the plinth's corners: the front and back runs carry the corner; their ends are mitred to the sides' weathering)
    for (const [n, x] of [['plinth-f', -1], ['plinth-f', 1], ['plinth-b', -1], ['plinth-b', 1]]) {
        const zs = n === 'plinth-f' ? 1 : -1, c = [x * hx, zs * hz], m = [x * Math.SQRT1_2, -zs * Math.SQRT1_2]
        b.cut(n, [halfSpace(b, `${n}-m${x}`, [c[0] + x * 0.05, c[1] + zs * 0.05], [x * Math.SQRT1_2, -zs * Math.SQRT1_2], {reach: 0.6, y0: -0.1, y1: 1.5})])
        void m
    }
    // the side runs: their ends cut on the same 45° planes (keep the inside)
    for (const [n, x] of [['plinth-l', -1], ['plinth-r', 1]]) for (const zs of [-1, 1]) b.cut(n, [halfSpace(b, `${n}-m${zs}`, [x * (hx + 0.05), zs * (hz + 0.05)], [-x * Math.SQRT1_2, zs * Math.SQRT1_2], {reach: 0.6, y0: -0.1, y1: 1.5})])
    // ---- the roof planes (the walls are cut to their underside) ----
    const outer = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]]
    const edges = outer.map((p, i) => [p, outer[(i + 1) % 4]])
    const planes = eavePlanes(edges, [0, 0], EAVES, PITCH)
    const yRidge = underAt(planes, [0, 0])
    // ---- windows: 5 bays, front and back, three storeys; the front door in the middle bay of the principal floor ----
    const sOpts = k => ({w: SW, ph: PANES[k].ph, panes: PANES[k], lod})
    const wins = {f: [], b: []}, cuts = {f: [], b: []}
    for (const [side, face, dir] of [['f', hz, 1], ['b', -hz, -1]]) for (let st = 0; st < 3; st++) for (const [k, cx] of bays.entries()) {
        if (st === 0 && k === 2) continue // the doors
        const w = sashWindow(R, `${side}${st}${k}-`, {axis: 'x', cx, y0: yF[st] + SILLS[st], face, dir, keepPane: k === 0, slide: st === 2 ? [0.3, 0.5] : [0.3, 0.6, 0.7], ...sOpts(st)})
        cuts[side].push(...w.cuts); wins[side].push(w)
    }
    // the doorcase's openings: the front door with its fanlight; the garden door at the back (plain, a rectangular light over)
    const DOOR = {w: 4 * FT, h: 8 * FT}, fr = 0.06, fanR = DOOR.w / 2 + fr, FANSEG = lod === 0 ? 16 : lod === 1 ? 8 : 6
    const yD = PLINTH, ydT = yD + DOOR.h + fr // the frame head's top (the fanlight springs here)
    cuts.f.push(R.cutter('door-f-ro', [-DOOR.w / 2 - fr, yD, hz - TW - 0.002], [DOOR.w / 2 + fr, ydT, hz + 0.002]))
    b.prismZ('door-f-fan-ro', null, (() => { const p = [[-fanR, ydT - 0.001], [fanR, ydT - 0.001]]; for (let k = 0; k <= FANSEG; k++) { const a = Math.PI * k / FANSEG; p.push([fanR * Math.cos(a), ydT + fanR * Math.sin(a)]) } return p.slice(0, 2).concat(p.slice(2)) })(), hz - TW - 0.002, hz + 0.002)
    cuts.f.push('door-f-fan-ro')
    cuts.b.push(R.cutter('door-b-ro', [-DOOR.w / 2 - fr, yD, -hz - 0.002], [DOOR.w / 2 + fr, ydT + 0.6, -hz + TW + 0.002]))
    // ---- quoins: stone strips at each corner on each face, 450 / 300 long by turns, 300 high, 15 mm proud ----
    const QP = lod < 2 ? 0.015 : 0, QD = 0.1 // proud (flush at LOD 2: their colour stays); depth into the wall
    // the quoins stop at the string courses (which run through) and under the cornice: three runs a corner
    const qRuns = [[PLINTH, STR[0][0]], [STR[0][1], STR[1][0]], [STR[1][1], yCor]]
    const qPoly = (corner, sgn, ya, yb) => { // an elevation outline (a, y) from the corner along -sgn (castellated)
        if (lod === 2) return [[corner, ya], [corner - sgn * 0.375, ya], [corner - sgn * 0.375, yb], [corner, yb]] // LOD 2: a flush strip of the blocks' mean length (their colour's share kept)
        const p = [[corner, ya]]
        for (let i = 0, y0 = ya; y0 < yb - 0.05; i++, y0 += 0.3) { const L = i % 2 ? 0.3 : 0.45, y1 = Math.min(yb, y0 + 0.3); p.push([corner - sgn * L, y0], [corner - sgn * L, y1]) }
        p.push([corner, p.at(-1)[1]])
        return p
    }
    const quoin = (n, axis, face, dir, corner, sgn, also) => qRuns.map(([ya, yb], j) => {
        const F = axis === 'x' ? FX : FZ, poly = qPoly(corner, sgn, ya, yb)
        F.thru(`${n}${j}`, 'stone', poly, face - dir * QD, face + dir * QP)
        if (also) also.push(F.thru(`${n}${j}-pocket2`, null, poly, face - dir * QD, face + dir * 0.002)) // its pocket reaches into the front or back wall's end
        return F.thru(`${n}${j}-pocket`, null, poly, face - dir * QD, face + dir * 0.002)
    })
    // front and back strips carry the corner itself; the side strips stop at the front strips' backs
    const qcuts = {f: [], b: [], l: [], r: []}
    // the side faces' courses (strings, the cornice's tail) run through the front and back walls' ends: notch them
    for (const [side, zs] of [['f', 1], ['b', -1]]) for (const s of [-1, 1]) rec.forEach(([ya, yb, d], j) => qcuts[side].push(R.cutter(`notch-${side}${s}${j}`, [s > 0 ? hx - d : -hx - 0.002, ya, zs > 0 ? hz - TW - 0.002 : -hz - 0.002], [s > 0 ? hx + 0.002 : -hx + d, yb >= EAVES ? EAVES + 3 : yb, zs > 0 ? hz + 0.002 : -hz + TW + 0.002])))
    for (const [side, face, dir] of [['f', hz, 1], ['b', -hz, -1]]) for (const s of [-1, 1]) qcuts[side].push(...quoin(`quoin-${side}${s > 0 ? 'r' : 'l'}`, 'x', face, dir, s * hx, s))
    for (const [side, face, dir] of [['l', -hx, -1], ['r', hx, 1]]) for (const zs of [-1, 1]) qcuts[side].push(...quoin(`quoin-${side}${zs > 0 ? 'f' : 'b'}`, 'z', face, dir, zs * (hz - QD), zs, qcuts[zs > 0 ? 'f' : 'b']))
    // ---- walls: front and back run the full length, the sides between them; each cut to the roof ----
    const top = yRidge + 1
    brickWall(R, 'wall-f', {axis: 'x', a0: -hx, a1: hx, uIn: hz - TW, uOut: hz, y0: PLINTH, y1: top, lod, recesses: rec}); cut1('wall-f', [...cuts.f, ...qcuts.f])
    brickWall(R, 'wall-b', {axis: 'x', a0: -hx, a1: hx, uIn: -hz + TW, uOut: -hz, y0: PLINTH, y1: top, lod, recesses: rec}); cut1('wall-b', [...cuts.b, ...qcuts.b])
    brickWall(R, 'wall-l', {axis: 'z', a0: -hz + TW, a1: hz - TW, uIn: -hx + TW, uOut: -hx, y0: PLINTH, y1: top, lod, recesses: rec}); cut1('wall-l', qcuts.l)
    brickWall(R, 'wall-r', {axis: 'z', a0: -hz + TW, a1: hz - TW, uIn: hx - TW, uOut: hx, y0: PLINTH, y1: top, lod, recesses: rec}); cut1('wall-r', qcuts.r)
    for (const n of ['wall-f', 'wall-b', 'wall-l', 'wall-r']) cut1(n, aboveRoof(b, n, planes))
    // the side quoins' pockets reach into the front and back walls' ends too (the side strips stop QD short of the corner)
    function cut1(n, cs) { for (const c of cs) b.cut(n, [c]) } // one cutter a boolean (the kernel's multi-cutter bug)
    // ---- string courses and the modillion cornice round all four faces, mitred at the corners ----
    const run4 = (n, slot, sec, ext) => {
        const out = []
        for (const [k, face, dir] of [['f', hz, 1], ['b', -hz, -1]]) { const nm = `${n}-${k}`; FX.along(nm, slot, sec(face, dir), -hx - ext, hx + ext); out.push([nm, 'x', dir]) }
        for (const [k, face, dir] of [['l', -hx, -1], ['r', hx, 1]]) { const nm = `${n}-${k}`; FZ.along(nm, slot, sec(face, dir), -hz - ext, hz + ext); out.push([nm, 'z', dir]) }
        // each corner: the four runs cut on the corner's 45° plane through the walls' outer corner
        for (const [nm, axis, dir] of out) for (const s of [-1, 1]) {
            const c = axis === 'x' ? [s * hx, dir * hz] : [dir * hx, s * hz]
            const m = axis === 'x' ? [s * Math.SQRT1_2, -dir * Math.SQRT1_2] : [-dir * Math.SQRT1_2, s * Math.SQRT1_2]
            b.cut(nm, [halfSpace(b, `${nm}-m${s}`, c, m, {reach: 1.2, y0: -1, y1: 20})])
        }
        for (const [nm] of out) b.smooth.set(nm, 5)
    }
    STR.forEach(([a, c], i) => run4(`string-${i + 1}`, 'stone', (f, d) => [[f - d * BRICK.one / 2, a], ...onFace(bandProfile(c - a, 0.04, lod), f, d, a), [f - d * BRICK.one / 2, c]], 0.1))
    const prof = corniceProfile(CH, 0.4, lod)
    run4('cornice', 'trim', (f, d) => [[f - d * BRICK.one / 2, yCor], ...onFace(prof, f, d, yCor).slice(1, -1), [f - d * BRICK.one / 2, EAVES]], 0.5)
    if (lod === 0) { // modillions under the corona, 0.3 m apart along each face
        const ms = []
        for (const [k, face, dir] of [['f', hz, 1], ['b', -hz, -1]]) for (let x = -hx + 0.25, i = 0; x < hx - 0.2; x += 0.3, i++) ms.push(FX.box(`mod-${k}${i}`, 'trim', x - 0.035, x + 0.035, yCor + 0.30 * CH, yCor + 0.45 * CH, face + dir * 0.24 * 0.4, face + dir * 0.74 * 0.4))
        for (const [k, face, dir] of [['l', -hx, -1], ['r', hx, 1]]) for (let z = -hz + 0.25, i = 0; z < hz - 0.2; z += 0.3, i++) ms.push(FZ.box(`mod-${k}${i}`, 'trim', z - 0.035, z + 0.035, yCor + 0.30 * CH, yCor + 0.45 * CH, face + dir * 0.24 * 0.4, face + dir * 0.74 * 0.4))
        R.join('modillions', ms)
    }
    // ---- the roof: hipped, slate, with lead rolls on the hips and ridge; two end stacks through it ----
    const mode = lod < 2 ? 'full' : 'mean'
    const rf = hipRoof(R, 'roof-', {poly: outer, edges, inside: [0, 0], y0: EAVES, pitch: PITCH, t: 0.05, gauge: 0.2, step: 0.01, mode, slot: 'slate'})
    const trim = ([p, q]) => { const [l3, h3] = p[1] < q[1] ? [p, q] : [q, p], d = Math.hypot(h3[0] - l3[0], h3[2] - l3[2]), f = Math.min(0.5, 0.45 / d); return [l3.map((v, i) => v + (h3[i] - v) * f), h3] }
    const rolls = [...rf.ridges, ...rf.hips.map(trim)].map((seg, k) => roll(R, `roll-${k}`, 'steel-dark', seg.map(p => [p[0], p[1] + rf.dy + (mode === 'full' ? 0 : 0.005), p[2]]), {r: 0.06, rise: 0.06, sink: 0.02, seg: [6, 4, 2][lod]}))
    for (const r of rolls) { R.overlap(r, 'roof-*', 'the lead rolls are dressed over the hips and ridge'); for (const q of rolls) if (r < q) R.overlap(r, q, 'the rolls meet at the hips\' heads') }
    const STK = {x: 0.7, z: 1.4}, yST = yRidge + 0.9 + 0.1 // top 0.9 m over the ridge (chosen; ≥ 2 ft, IRC R1003.9), then the cap
    for (const [k, s] of [['l', -1], ['r', 1]]) {
        const x0 = s * (hx - TW - 0.35 - STK.x), x1 = s * (hx - TW - 0.35), mn = [Math.min(x0, x1), EAVES, -STK.z / 2], mx = [Math.max(x0, x1), yST - 0.1, STK.z / 2]
        for (const f of rf.facets) b.cut(f.name, [R.cutter(`${f.name}-st${k}`, [mn[0], EAVES - 0.1, mn[2]], [mx[0], yST + 1, mx[2]])])
        for (const r of rolls) b.cut(r, [R.cutter(`${r}-st${k}`, [mn[0], EAVES - 0.1, mn[2]], [mx[0], yST + 1, mx[2]])])
        R.box(`stack-${k}`, 'brick', mn, mx)
        R.box(`cap-${k}`, 'stone', [mn[0] - 0.06, yST - 0.1, mn[2] - 0.06], [mx[0] + 0.06, yST, mx[2] + 0.06])
        for (let i = 0; i < 4; i++) R.cyl(`pot-${k}${i}`, 'clay-tile', [(mn[0] + mx[0]) / 2, yST, -0.525 + i * 0.35], 0.1, 0.55, {segments: [14, 8, 6][lod], radiusTop: 0.08})
        b.contact(`cap-${k}`, `stack-${k}`)
    }
    // the gutter on the cornice (an ogee, chosen), all round, mitred
    const gs = (f, d) => (lod === 2 ? [[0, 0], [0.2, 0], [0.2, 0.11], [0, 0.11]] : [[0, 0], [0.15, 0], [0.18, 0.03], [0.19, 0.07], [0.2, 0.11], [0.19, 0.11], [0.17, 0.06], [0.15, 0.025], [0.02, 0.015], [0.02, 0.11], [0, 0.11]]).map(([u, y]) => [f + d * u, EAVES + y])
    run4('gutter', 'steel-dark', gs, 0.3)
    // ---- floors, ceilings, plaster on the side walls ----
    const ix = hx - TW, iz = hz - TW
    R.box('floor-0', 'wood-raw', [-ix, PLINTH - 0.3, -iz], [ix, PLINTH, iz])
    for (let st = 1; st < 3; st++) { R.box(`ceiling-${st - 1}`, 'plaster', [-ix, yF[st] - 0.32, -iz], [ix, yF[st] - 0.3, iz]); R.box(`floor-${st}`, 'wood-raw', [-ix, yF[st] - 0.3, -iz], [ix, yF[st], iz]) }
    R.box('ceiling-2', 'plaster', [-ix, EAVES - 0.32, -iz], [ix, EAVES - 0.3, iz]); R.box('loft', 'wood-raw', [-ix, EAVES - 0.3, -iz], [ix, EAVES, iz])
    for (const [k, s] of [['l', -1], ['r', 1]]) for (let st = 0; st < 3; st++) {
        const y0 = yF[st], y1 = (st < 2 ? yF[st + 1] : EAVES) - 0.32
        R.box(`lin-${k}${st}`, 'plaster', [s < 0 ? -ix : ix - 0.0125, y0, -iz], [s < 0 ? -ix + 0.0125 : ix, y1, iz])
    }
    // ---- the front doorcase: Doric pilasters, an entablature, a pediment; the fanlight; the six-panel door; steps ----
    const dcW = 0.26, dcOut = 0.10, F0 = hz, zo = F0 + dcOut // the pilasters' width and projection (chosen, Vignola proportions)
    const xP = DOOR.w / 2 + fr + 0.04 // the pilasters' inner faces
    const yE0 = ydT + fanR + 0.02, yE1 = yE0 + 0.22, pedH = 0.32 // the entablature and the pediment (chosen to clear the string course)
    for (const [k, s] of [['l', -1], ['r', 1]]) {
        const a = s * xP, c = s * (xP + dcW)
        FX.box(`dc-base-${k}`, 'stone', Math.min(a, c) - 0.02, Math.max(a, c) + 0.02, yD, yD + 0.18, F0, zo + 0.02)
        FX.box(`dc-pil-${k}`, 'trim', Math.min(a, c), Math.max(a, c), yD + 0.18, yE0 - 0.12, F0, zo)
        FX.box(`dc-cap-${k}`, 'trim', Math.min(a, c) - 0.02, Math.max(a, c) + 0.02, yE0 - 0.12, yE0, F0, zo + 0.02)
    }
    const eW = xP + dcW + 0.06
    FX.along('dc-entab', 'trim', [[F0, yE0], [zo + 0.03, yE0], [zo + 0.03, yE0 + 0.1], [zo + 0.07, yE0 + 0.15], [zo + 0.07, yE1], [F0, yE1]], -eW, eW)
    FX.thru('dc-pediment', 'trim', [[-eW, yE1], [eW, yE1], [0, yE1 + pedH]], F0, zo + 0.07)
    // the frame in the opening, the fanlight's frame and radial bars (LOD 0), the leaf, its brass knob and knocker
    const uz = [hz - TW, hz - 0.102]
    FX.box('df-l', 'trim', -DOOR.w / 2 - fr, -DOOR.w / 2, yD, ydT, uz[0], uz[1]); FX.box('df-r', 'trim', DOOR.w / 2, DOOR.w / 2 + fr, yD, ydT, uz[0], uz[1])
    FX.box('df-h', 'trim', -DOOR.w / 2, DOOR.w / 2, ydT - fr, ydT, uz[0], uz[1])
    const arc = n => Array.from({length: n + 1}, (_, k) => Math.PI * k / n)
    const fanSeg = FANSEG
    const ring = [...arc(fanSeg).map(a => [fanR * Math.cos(a), ydT + fanR * Math.sin(a)]), ...arc(fanSeg).reverse().map(a => [(fanR - fr) * Math.cos(a), ydT + (fanR - fr) * Math.sin(a)])]
    FX.thru('fan-frame', 'trim', ring, uz[0], uz[1])
    FX.thru('fan-glass', 'glass', [[-(fanR - fr), ydT], [fanR - fr, ydT], ...arc(fanSeg).slice(1, -1).map(a => [(fanR - fr) * Math.cos(Math.PI - a), ydT + (fanR - fr) * Math.sin(Math.PI - a)]).reverse()].reverse(), (uz[0] + uz[1]) / 2 - 0.003, (uz[0] + uz[1]) / 2 + 0.003)
    if (lod === 0) { const bars = []; for (let k = 1; k < 6; k++) { const a = Math.PI * k / 6, r0 = 0.08, r1 = fanR - fr; const p0 = [r0 * Math.cos(a), ydT + r0 * Math.sin(a)], p1 = [r1 * Math.cos(a), ydT + r1 * Math.sin(a)], nn = [-Math.sin(a) * 0.009, Math.cos(a) * 0.009]; bars.push(FX.thru(`fan-bar-${k}`, 'trim', [[p0[0] + nn[0], p0[1] + nn[1]], [p1[0] + nn[0], p1[1] + nn[1]], [p1[0] - nn[0], p1[1] - nn[1]], [p0[0] - nn[0], p0[1] - nn[1]]], (uz[0] + uz[1]) / 2 + 0.003, (uz[0] + uz[1]) / 2 + 0.02)) } R.join('fan-bars', bars); R.overlap('fan-bars', 'fan-frame', 'the bars are tenoned into the fanlight\'s frame') }
    const lx = [-DOOR.w / 2 + 0.003, DOOR.w / 2 - 0.003], ly = [yD + 0.003, ydT - fr - 0.003], lz = [uz[0] + 0.03, uz[0] + 0.03 + 0.057]
    FX.box('door', 'door-paint', lx[0], lx[1], ly[0], ly[1], lz[0], lz[1])
    if (lod < 2) { // six raised panels on the outside face (recessed fields, 8 mm)
        const pc = [], cw = (lx[1] - lx[0] - 3 * 0.13) / 2
        for (const [r, [ya, yb]] of [[0.25, 0.85], [1.05, 1.75], [1.9, 2.3]].entries()) for (const j of [0, 1]) { const xa = lx[0] + 0.13 + j * (cw + 0.13); pc.push(FX.box(`door-p${r}${j}`, null, xa, xa + cw, yD + ya, yD + yb, lz[1] - 0.008, lz[1] + 0.002)) }
        b.cut('door', pc)
        FX.box('door-knob', 'brass', lx[1] - 0.12, lx[1] - 0.06, yD + 1.0, yD + 1.06, lz[1], lz[1] + 0.06); FX.box('door-knocker', 'brass', -0.06, 0.06, yD + 1.5, yD + 1.62, lz[1], lz[1] + 0.03)
        b.attach('door-knob', 'door'); b.attach('door-knocker', 'door'); b.touches('door-knob', 'door', 'on the leaf\'s face'); b.touches('door-knocker', 'door', 'on the leaf\'s face')
    } else b.dropSlot('brass', 'the knob and the knocker are under 2 px at the LOD 2 distance (spec 0.8)')
    const ang = b.params.door ?? 0
    // the leaf hangs on its -x edge and swings in (-z): a positive turn of +x goes to -z
    const piv = [lx[0] - 0.003, 0, lz[0]]
    if (ang) b.run({op: 'transform', object: ['door', ...(lod < 2 ? ['door-knob', 'door-knocker'] : [])], angle: ang * Math.PI / 180, axis: 'y', pivot: piv})
    b.moves('door', piv, 'y', [30, 60, 90].map(a => a - ang).filter(a => a > 0))
    // the steps: five risers of 180 to the principal floor, treads 280, stone cheeks either side
    const R5 = PLINTH / 5, TR = 0.28, SWD = 2.6, zs0 = hz + 0.05 // from the plinth's face
    for (let i = 0; i < 5; i++) { const zA = zs0 + (i === 0 ? 0 : 0), d = i === 0 ? 1.0 : 1.0 + i * TR; R.box(`step-${i}`, 'stone', [-SWD / 2, 0, zs0 + (i === 0 ? 0 : 1.0 + (i - 1) * TR)], [SWD / 2, PLINTH - i * R5, zs0 + d]); void zA }
    R.join('steps', Array.from({length: 5}, (_, i) => `step-${i}`))
    const runEnd = zs0 + 1.0 + 4 * TR
    // the cheeks: low stone walls either side of the flight, their tops following it down
    for (const [k, s] of [['l', -1], ['r', 1]]) FZ.thru(`cheek-${k}`, 'stone', [[zs0, 0], [runEnd, 0], [runEnd, 0.3], [zs0 + 1.0, PLINTH + 0.15], [zs0, PLINTH + 0.15]], s * SWD / 2, s * (SWD / 2 + 0.3))
    // the garden door at the back: a plain leaf, a light over it, three steps down to the garden... five, like the front
    FX.box('gdf-l', 'trim', -DOOR.w / 2 - fr, -DOOR.w / 2, yD, ydT + 0.6, -hz + 0.102, -hz + TW); FX.box('gdf-r', 'trim', DOOR.w / 2, DOOR.w / 2 + fr, yD, ydT + 0.6, -hz + 0.102, -hz + TW)
    FX.box('gdf-h', 'trim', -DOOR.w / 2, DOOR.w / 2, ydT - fr, ydT, -hz + 0.102, -hz + TW); FX.box('gdf-t', 'trim', -DOOR.w / 2, DOOR.w / 2, ydT + 0.6 - fr, ydT + 0.6, -hz + 0.102, -hz + TW)
    FX.box('gd-light', 'glass', -DOOR.w / 2, DOOR.w / 2, ydT, ydT + 0.6 - fr, -hz + 0.15, -hz + 0.156)
    FX.box('garden-door', 'door-paint', lx[0], lx[1], ly[0], ly[1], -hz + TW - 0.03 - 0.057, -hz + TW - 0.03)
    b.moves('garden-door', [lx[0] - 0.003, 0, -hz + TW - 0.03], 'y', [-30, -60, -90]) // inward (+z)
    for (let i = 0; i < 5; i++) R.box(`gstep-${i}`, 'stone', [-SWD / 2, 0, -zs0 - (i === 0 ? 1.0 : 1.0 + i * TR)], [SWD / 2, PLINTH - i * R5, -zs0 - (i === 0 ? 0 : 1.0 + (i - 1) * TR)])
    R.join('garden-steps', Array.from({length: 5}, (_, i) => `gstep-${i}`))
    // ---- checks (spec 3) ----
    if (lod < 2) b.landmark('walls 16459 wide (54 ft)', 'wall-f', 'size', 'x', W, 2 * MM)
    else b.landmark('walls 16459 wide (54 ft): the corner quoins\' faces (at LOD 2 the strips take the walls\' ends)', 'quoin-fr0', 'max', 'x', hx, 2 * MM)
    b.landmark('walls 10668 deep (35 ft)', 'wall-l', 'max', 'x', -hx + TW, 2 * MM)
    b.landmark('the front wall\'s face at half the depth (35 ft)', 'wall-f', 'max', 'z', hz - (lod > 0 ? GROOVE_MEAN : 0), 1 * MM)
    b.landmark(`cornice 1/30 of the wall (${(CH * 1000).toFixed(0)})`, 'cornice-f', 'size', 'y', CH, 2 * MM)
    if (!ang) { // (the leaf less its 3 mm gaps: the opening is 4 x 8 ft)
        b.landmark('front door 1219 wide (its opening; the leaf 6 mm less)', 'door', 'size', 'x', DOOR.w - 0.006, 1 * MM)
        b.landmark('front door 2438 tall (its opening; the leaf 6 mm less)', 'door', 'size', 'y', DOOR.h - 0.006, 1 * MM)
        b.landmark('door on the centre axis', 'door', 'centre', 'x', 0, 0.5 * MM)
    }
    b.landmark('sashes 102 behind the face', lod < 2 ? 'f00-upper' : 'f00-ring', 'max', 'z', hz - 0.112, 1 * MM)
    if (lod === 0) for (const [st, inch] of [[0, 21], [1, 20], [2, 19]]) {
        b.landmark(`pane ${st === 0 ? 'principal' : st === 1 ? 'chamber' : 'upper'}: 12½ in wide`, `f${st}0-upper-pane-0`, 'size', 'x', 12.5 * IN, 1 * MM)
        b.landmark(`pane ${st === 0 ? 'principal' : st === 1 ? 'chamber' : 'upper'}: ${inch} in tall`, `f${st}0-upper-pane-0`, 'size', 'y', inch * IN, 1 * MM)
    }
    b.verify('five bays; panes a window 12 / 12 / 9 (Benjamin)', [], () => PANES.map((p, i) => { const L = sashLayout({w: SW, ph: p.ph, panes: p}); return {label: ['principal', 'chamber', 'upper'][i], got: `${bays.length} bays, ${L.cols * (L.up + L.down)} panes`, want: `5, ${[12, 12, 9][i]}`, ok: bays.length === 5 && L.cols * (L.up + L.down) === [12, 12, 9][i]} }))
    b.verify('principal window height / width', [], () => { const L = sashLayout({w: SW, ph: PANES[0].ph, panes: PANES[0]}); return {got: (L.h / SW).toFixed(3), want: '2.16 ±0.02', ok: Math.abs(L.h / SW - 2.16) <= 0.02} })
    b.verify('piers equal', [], () => { const g = bays.slice(1).map((c, i) => c - bays[i] - SW), ends = [bays[0] - SW / 2 + hx, hx - bays[4] - SW / 2]; const all = [...g, ...ends]; return {got: `${(Math.min(...all) / MM).toFixed(1)}..${(Math.max(...all) / MM).toFixed(1)} mm`, want: 'equal ±1 mm', ok: Math.max(...all) - Math.min(...all) <= 1 * MM} })
    b.verify('steps: risers equal (≤ 196.9)', [], () => ({got: `5 x ${(R5 / MM).toFixed(1)} mm`, want: '≤ 196.9', ok: R5 <= 0.1969}))
    const s0 = trimShare0({w: SW, ph: PANES[0].ph, panes: PANES[0]})
    b.verify('trim share of a principal window = LOD 0\'s (± 20%)', [], () => ({got: `${(wins.f[0].trim * 100).toFixed(1)}%`, want: `${(s0 * 100).toFixed(1)}% ± 20%`, ok: Math.abs(wins.f[0].trim - s0) <= 0.2 * s0}))
    const t = {R, env: [W + 2 * 0.4, yST + 0.55, D + 2 * (0.05 + 1.0 + 4 * TR)]} // the cornice's projection; the pots; the two flights
    finishTerrace(b, t, {budget: [80000, 30000, 13000]})
    return b
}
