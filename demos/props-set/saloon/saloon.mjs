/**
 * saloon: a Western false-front saloon (town-set.spec.md 1.4) of the building kit's pieces: two kit storeys on a timber
 * floor at 0.45 m (the boardwalk's height) on stone piers; side walls of 6 kit panels a storey between the gable walls'
 * inner faces, a back wall of 3 panels a storey with the kit gable wall over; the kit's 6:12 roof with its ridge along
 * z (6 sections, a roof end at the back); in front a false front of the kit's own wall layers rising above the roof with
 * a bracketed cornice; a porch whose roof is the balcony, on 6x6 posts, with the kit's guard; batwing doors inside a
 * pair of full doors folded back; a blank sign board on the false front.
 *
 * Origin: the centre of the floor's footprint (the walls), front +z = the false front. 6.0 x 12.4 m, porch 2.4 m.
 */
import {MM, IN} from '../lib.mjs'
import {T, STOREY, SIDING_T, DRYWALL, sidingSection, openingOf, railing, DOOR as KDOOR, WINDOW as KWIN} from '../kit/kit.mjs'
import {HOUSE_D, PITCH, EAVES, underside} from '../roof/roof.mjs'
import {LEN as END_LEN} from '../roof-end/roof-end.mjs'
import * as wallPanel from '../wall-panel/wall-panel.mjs'
import * as wallDoor from '../wall-panel-door/wall-panel-door.mjs'
import * as wallWindow from '../wall-panel-window/wall-panel-window.mjs'
import * as kitDoor from '../door/door.mjs'
import * as kitWindow from '../window/window.mjs'
import * as roof from '../roof/roof.mjs'
import * as roofEnd from '../roof-end/roof-end.mjs'
import * as gable from '../gable-wall/gable-wall.mjs'
import * as gutter from '../gutter/gutter.mjs'
import * as downspout from '../downspout/downspout.mjs'
import {Parts, corniceProfile, onFace} from '../town/common.mjs'
import {finishTerrace} from '../town/terrace-checks.mjs'

export const meta = {id: 'saloon', label: 'Western false-front saloon', originPart: 'floor', colors: {siding: '#b59a76', trim: '#e7dcc4', 'door-paint': '#5b3a24', stone: '#8d8577', 'wood-raw': '#9c7a52', shingle: '#5a5450'},
    poses: [{label: 'batwings open 60°', params: {batwing: 60}}]}

const Y0 = 0.45 // the floor (the boardwalk's height, chosen)
const L = 12.0, HW = 3.0 // the side walls' length between the gable walls' inner faces; half the width (the kit roof's span)
const PORCH = 2.4, POST = 0.14, BEAM = 0.2, DECK = 0.2, YTOP = 8.6, CORN = 0.3 // the porch (chosen); the false front's top (chosen)
const DOOR = {w: 1.8, h: 2.4}, DISPLAY = {w: 1.5, h: 2.0, sill: 0.6, x: 1.8}, BATWING = {w: 0.6, h: 1.2, lift: 0.35} // (chosen)

export function build(b) {
    const lod = b.lod, R = new Parts(b)
    const ZW = L / 2 + T / 2 // the gable walls' centre lines (z = ±6.1)
    const SX = HW - T / 2 // the side walls' centre lines (x = ±2.9)
    const yS = [Y0, Y0 + STOREY], yEaves = Y0 + 2 * STOREY
    // ---- piers, sill beams and the floor ----
    const piers = [], sills = []
    for (const [i, x] of [-2.9, -1.0, 1.0, 2.9].entries()) {
        sills.push(R.box(`sill-${i}`, 'wood-raw', [x - 0.1, 0.25, -ZW - T / 2], [x + 0.1, Y0 - 0.025, ZW + T / 2]))
        for (const [j, z] of (lod < 2 ? [-6.0, -3.0, 0, 3.0, 6.0] : [-6.0, 0, 6.0]).entries()) piers.push( // LOD 2: the beams' ends and middle (0.3 m piers: 2 px)
            R.box(`pier-${i}${j}`, 'stone', [x - 0.15, 0, z - 0.15], [x + 0.15, 0.25, z + 0.15]))
    }
    R.join('piers', piers); R.join('sills', sills)
    R.box('floor', 'wood-raw', [-HW, Y0 - 0.025, -ZW - T / 2], [HW, Y0, ZW + T / 2])
    // ---- the kit's walls (b.place); static parts of turned pieces are baked (the export's join misplaces turned members) ----
    const place = (mod, name, rotY, move, params, region) => {
        const objs = b.place(mod, name, {rotY, move, params})
        if (rotY % 4) for (const n of objs) if (!b.separate.has(n)) b.run({op: 'applyTransform', object: n})
        if (region) R.groupTurned(`${name}/*`, region[0], region[1], rotY, move)
        return objs
    }
    const panelBox = [[-1, 0, -T / 2], [1, STOREY, T / 2 + 0.06]] // a panel with its product's casing and sill
    // the kit window ships one level (300 triangles): at LOD 2 a stand-in in its slots fills the opening (as the farm garage)
    const turnQ = (v, q) => { let [x, y, z] = v; for (let i = 0; i < ((q % 4) + 4) % 4; i++) [x, z] = [z, -x]; return [x, y, z] }
    const standIn = (name, rotY, move) => {
        const [rx0, ry0, rx1, ry1] = openingOf('window'), f = 0.06, zb = -T / 2 + 0.03, zc = T / 2 - 0.04
        const local = [[`${name}/frame-l`, 'trim', [rx0, ry0, zb], [rx0 + f, ry1, zc]], [`${name}/frame-r`, 'trim', [rx1 - f, ry0, zb], [rx1, ry1, zc]], [`${name}/frame-h`, 'trim', [rx0 + f, ry1 - f, zb], [rx1 - f, ry1, zc]], [`${name}/frame-s`, 'trim', [rx0 + f, ry0, zb], [rx1 - f, ry0 + f, zc]], [`${name}/glass`, 'glass', [rx0 + f, ry0 + f, zc - 0.03], [rx1 - f, ry1 - f, zc - 0.024]]]
        for (const [n, slot, mn, mx] of local) { const a = turnQ(mn, rotY).map((v, i) => v + move[i]), c = turnQ(mx, rotY).map((v, i) => v + move[i]); R.box(n, slot, a.map((v, i) => Math.min(v, c[i])), a.map((v, i) => Math.max(v, c[i]))) }
        R.join(`${name}/frame`, local.slice(0, 4).map(l => l[0]))
    }
    const windowIn = (name, rotY, move) => lod < 2 ? place(kitWindow, name, rotY, move, {}, panelBox) : standIn(name, rotY, move)
    const sideWin = {r: [[0, -3, 1], [1, -3, 3]], l: [[1, -3, 3]]} // [storey, z of each window panel...]
    for (const [st, y] of yS.entries()) {
        for (const [side, rot, x] of [['r', 1, SX], ['l', 3, -SX]]) for (const z of [-5, -3, -1, 1, 3, 5]) {
            const name = `${side}${st}${z < 0 ? 'm' : 'p'}${Math.abs(z)}`
            const win = st === 1 ? (z === -3 || z === 3) : (side === 'r' ? (z === -3 || z === 1) : z === 1)
            const door = st === 0 && side === 'l' && z === -3
            if (door) { place(wallDoor, name, rot, [x, y, z], {}, panelBox); place(kitDoor, `${name}-door`, rot, [x, y, z], {}, panelBox) }
            else if (win) { place(wallWindow, name, rot, [x, y, z], {}, panelBox); windowIn(`${name}-win`, rot, [x, y, z]) }
            else place(wallPanel, name, rot, [x, y, z], {}, panelBox)
        }
        for (const x of [-2, 0, 2]) {
            const name = `b${st}${x < 0 ? 'm' : 'p'}${Math.abs(x)}`, win = st === 1 ? x !== 0 : x === 2
            if (win) { place(wallWindow, name, 2, [x, y, -ZW], {}, panelBox); windowIn(`${name}-win`, 2, [x, y, -ZW]) }
            else place(wallPanel, name, 2, [x, y, -ZW], {}, panelBox)
        }
    }
    void sideWin
    place(gable, 'gable', 2, [0, yEaves, -ZW], {}, [[-HW, 0, -T / 2], [HW, HOUSE_D / 2 * PITCH + 0.01, T / 2 + 0.03]])
    R.box('ceiling-1', 'plaster', [-SX + T / 2, yS[1] - 0.2, -L / 2], [SX - T / 2, yS[1], L / 2])
    // ---- the false front: the kit's wall layers, 6.0 m wide, to 8.3 m, the cornice on brackets to 8.6 m ----
    const zf = ZW, face = zf + T / 2 - SIDING_T, yW = YTOP - CORN
    // the kit's layers (LOD 0-1); at LOD 2 (the siding flat, the drywall a fifteenth of a pixel) one layer the wall's depth
    const layers = lod < 2 ? ['ff-core', 'ff-drywall', 'ff-siding'] : ['ff-core']
    if (lod < 2) {
        R.box('ff-core', 'siding', [-HW, Y0, zf - T / 2 + DRYWALL], [HW, yW, face])
        R.box('ff-drywall', 'plaster', [-HW, Y0, zf - T / 2], [HW, yW, zf - T / 2 + DRYWALL])
        b.prismX('ff-siding', 'siding', sidingSection(face, yW - Y0, lod).map(([z, y]) => [z, y + Y0]), -HW, HW); R.add('ff-siding', [-HW, Y0, face], [HW, yW, zf + T / 2])
    } else R.box('ff-core', 'siding', [-HW, Y0, zf - T / 2], [HW, yW, zf + T / 2])
    const winRO = openingOf('window'), doorRO = openingOf('door')
    const holes = [[-DOOR.w / 2, Y0, DOOR.w / 2, Y0 + DOOR.h], ...[-1, 1].map(s => [s * DISPLAY.x - DISPLAY.w / 2, Y0 + DISPLAY.sill, s * DISPLAY.x + DISPLAY.w / 2, Y0 + DISPLAY.sill + DISPLAY.h]),
        ...[-1.6, 1.6].map(x => [x + winRO[0], yS[1] + winRO[1], x + winRO[2], yS[1] + winRO[3]]), [doorRO[0], yS[1], doorRO[2], yS[1] + doorRO[3]]]
    for (const part of layers) b.cut(part, holes.map(([x0, y0, x1, y1], i) => R.cutter(`${part}-h${i}`, [x0, y0 - (y0 <= yS[1] + 1e-6 && (i === 0 || i === 5) ? 0.002 : 0), zf - T / 2 - 0.05], [x1, y1, zf + T / 2 + 0.05])))
    for (const x of [-1.6, 1.6]) windowIn(`ff-win-${x < 0 ? 'l' : 'r'}`, 0, [x, yS[1], zf])
    place(kitDoor, 'ff-door', 0, [0, yS[1], zf], {}, panelBox)
    // the cornice (a moulded profile 0.3 tall, out 0.45) on the wall top, five scroll brackets under it
    const prof = corniceProfile(CORN, 0.45, lod)
    b.prismX('cornice', 'trim', [[zf - T / 2, yW], ...onFace(prof, zf + T / 2, 1, yW).slice(0, -1), [zf - T / 2, YTOP]], -HW - 0.05, HW + 0.05)
    R.add('cornice', [-HW - 0.05, yW, zf - T / 2], [HW + 0.05, YTOP, zf + T / 2 + 0.45])
    const brk = []
    for (const [i, x] of (lod < 2 ? [-2.9, -1.45, 0, 1.45, 2.9] : [-2.9, 2.9]).entries()) { // LOD 2: the end brackets (80 mm: half a pixel)
        const n = lod === 0 ? 6 : 2, sec = [[zf + T / 2, yW], [zf + T / 2, yW - 0.4]]
        for (let k = 0; k <= n; k++) { const f = k / n; sec.push([zf + T / 2 + 0.06 + 0.24 * Math.sin(f * Math.PI / 2), yW - 0.4 + 0.4 * f * f]) }
        sec.push([zf + T / 2 + 0.06 * 0, yW])
        const a = Math.max(-HW, x - 0.04), c = Math.min(HW, x + 0.04)
        b.prismX(`bracket-${i}`, 'trim', sec.slice(0, -1), a, c); R.add(`bracket-${i}`, [a, yW - 0.4, zf + T / 2], [c, yW, zf + T / 2 + 0.3])
        brk.push(`bracket-${i}`)
    }
    // the blank sign board, 5.0 x 0.6 m, on the false front between the upper windows' heads and the cornice
    R.box('sign-board', 'door-paint', [-2.5, 6.6, zf + T / 2], [2.5, 7.2, zf + T / 2 + 0.04])
    // the display windows: a frame in the opening, a mullion and a transom (four lights), a sill outside
    for (const s of [-1, 1]) {
        const p = `disp-${s < 0 ? 'l' : 'r'}-`, x0 = s * DISPLAY.x - DISPLAY.w / 2, x1 = s * DISPLAY.x + DISPLAY.w / 2, y0 = Y0 + DISPLAY.sill, y1 = y0 + DISPLAY.h, f = 0.06, zz = [zf - T / 2, zf + T / 2]
        const fr = [R.box(`${p}fl`, 'trim', [x0, y0, zz[0]], [x0 + f, y1, zz[1]]), R.box(`${p}fr`, 'trim', [x1 - f, y0, zz[0]], [x1, y1, zz[1]]), R.box(`${p}fh`, 'trim', [x0 + f, y1 - f, zz[0]], [x1 - f, y1, zz[1]]), R.box(`${p}fs`, 'trim', [x0 + f, y0, zz[0]], [x1 - f, y0 + f, zz[1]]),
            R.box(`${p}mu`, 'trim', [(x0 + x1) / 2 - 0.025, y0 + f, zf + 0.02], [(x0 + x1) / 2 + 0.025, y1 - f, zf + 0.07]), R.box(`${p}tr`, 'trim', [x0 + f, y0 + 1.4, zf + 0.02], [(x0 + x1) / 2 - 0.025, y0 + 1.45, zf + 0.07]), R.box(`${p}tr2`, 'trim', [(x0 + x1) / 2 + 0.025, y0 + 1.4, zf + 0.02], [x1 - f, y0 + 1.45, zf + 0.07])]
        R.join(`${p}frame`, fr)
        R.box(`${p}glass`, 'glass', [x0 + f, y0 + f, zf + 0.042], [x1 - f, y1 - f, zf + 0.048])
        R.overlap(`${p}glass`, `${p}frame`, 'the panes sit in the mullion\'s and transom\'s rebates')
        R.box(`${p}sill`, 'trim', [x0 - 0.05, y0 - 0.05, zf + T / 2], [x1 + 0.05, y0, zf + T / 2 + 0.06])
    }
    // ---- the door opening: a frame, the full doors folded back (doors°, default 165), batwings on their posts inside ----
    const fj = 0.06, zz = [zf - T / 2, zf + T / 2]
    R.box('dj-l', 'trim', [-DOOR.w / 2, Y0, zz[0]], [-DOOR.w / 2 + fj, Y0 + DOOR.h, zz[1]]); R.box('dj-r', 'trim', [DOOR.w / 2 - fj, Y0, zz[0]], [DOOR.w / 2, Y0 + DOOR.h, zz[1]])
    R.box('dj-h', 'trim', [-DOOR.w / 2 + fj, Y0 + DOOR.h - fj, zz[0]], [DOOR.w / 2 - fj, Y0 + DOOR.h, zz[1]])
    const inW = DOOR.w - 2 * fj, lw = (inW - 3 * 0.003) / 2, ly = [Y0 + 0.003, Y0 + DOOR.h - fj - 0.003], lz = [zf - T / 2, zf - T / 2 + 0.045] // flush with the inside face: they fold back flat
    const open = b.params.doors ?? 165
    for (const [k, s] of [['l', -1], ['r', 1]]) {
        const n = `door-${k}`, hx = s * (inW / 2), x0 = s < 0 ? hx + 0.003 : hx - 0.003 - lw
        R.box(n, 'door-paint', [x0, ly[0], lz[0]], [x0 + lw, ly[1], lz[1]])
        if (lod === 0) b.cut(n, [[0.12, 0.9], [1.05, 2.2]].map(([ya, yb], i) => R.cutter(`${n}-p${i}`, [x0 + 0.1, Y0 + ya, lz[1] - 0.008], [x0 + lw - 0.1, Y0 + yb, lz[1] + 0.002])))
        // the hinge at the jamb's inner face, on the inside face of the leaf; inward is -z
        const sg = s < 0 ? 1 : -1, pivot = [hx, 0, lz[0]]
        b.run({op: 'transform', object: n, angle: sg * open * Math.PI / 180, axis: 'y', pivot})
        b.moves(n, pivot, 'y', [1 / 3, 2 / 3, 1].map(f => -sg * open * f)) // closing back from folded
    }
    const bw = b.params.batwing ?? 0
    for (const [k, s] of [['l', -1], ['r', 1]]) {
        // the leaf: 600 wide, its hinge edge rounded (a half round 20 mm) so it turns on its pins without passing out of a
        // 20 mm circle; its post 3 mm beyond (the doors' gap); the leaves meet 6 mm apart in the middle
        const r = 0.02, zc = zz[0] - 0.03, P = s * (0.003 + BATWING.w - r), pf = P + s * (r + 0.003)
        R.box(`bw-post-${k}`, 'trim', [Math.min(pf, pf + s * 0.05), Y0, zz[0] - 0.06], [Math.max(pf, pf + s * 0.05), Y0 + DOOR.h - fj, zz[0]])
        const n = `batwing-${k}`, x0 = s < 0 ? P : s * 0.003, xi = s * 0.003, arc = []
        for (let q = 0; q <= 8; q++) { const t = -Math.PI / 2 + Math.PI * q / 8; arc.push([P + s * r * Math.cos(t), zc + r * Math.sin(t)]) }
        const poly = [[xi, zc - r], ...arc, [xi, zc + r]]
        b.prismY(n, 'door-paint', poly, Y0 + BATWING.lift, Y0 + BATWING.lift + BATWING.h); R.add(n, [Math.min(xi, P + s * r), Y0 + BATWING.lift, zc - r], [Math.max(xi, P + s * r), Y0 + BATWING.lift + BATWING.h, zc + r])
        void x0
        const sx = [Math.min(xi, P), Math.max(xi, P)]
        if (lod === 0) b.cut(n, [R.cutter(`${n}-slats`, [sx[0] + 0.08, Y0 + BATWING.lift + 0.25, zc - r - 0.002], [sx[1] - 0.06, Y0 + BATWING.lift + BATWING.h - 0.2, zc - r + 0.008])])
        const pivot = [P, 0, zc]
        if (bw) b.run({op: 'transform', object: n, angle: (s < 0 ? 1 : -1) * bw * Math.PI / 180, axis: 'y', pivot})
        const cur = (s < 0 ? 1 : -1) * bw // the pose's turn; the checks go to ±30/60/90° in all
        b.moves(n, pivot, 'y', [30, 60, 90, -30, -60, -90].map(a => a - cur).filter(a => Math.abs(a) > 1e-9))
    }
    // ---- the porch: boardwalk (boards across it on joists on piers), posts, a beam, the balcony on them, its guard ----
    const zP0 = zf + T / 2, zP1 = zP0 + PORCH
    const pp = [], js = []
    for (const [i, z] of [zP0 + 0.2, zP0 + 1.2, zP1 - 0.15].entries()) {
        js.push(R.box(`joist-${i}`, 'wood-raw', [-HW, 0.25, z - 0.1], [HW, Y0 - 0.025, z + 0.1]))
        for (const [j, x] of [-2.85, -0.95, 0.95, 2.85].entries()) pp.push(R.box(`ppier-${i}${j}`, 'stone', [x - 0.15, 0, z - 0.15], [x + 0.15, 0.25, z + 0.15]))
    }
    R.join('porch-piers', pp); R.join('porch-joists', js)
    if (lod < 2) {
        const bd = [], w = 0.14, gap = 0.006, n = Math.floor((2 * HW + gap) / (w + gap)), w2 = (2 * HW - (n - 1) * gap) / n
        for (let i = 0; i < n; i++) bd.push(R.box(`board-${i}`, 'wood-raw', [-HW + i * (w2 + gap), Y0 - 0.025, zP0], [-HW + i * (w2 + gap) + w2, Y0, zP1]))
        R.join('boardwalk', bd)
    } else R.box('boardwalk', 'wood-raw', [-HW, Y0 - 0.025, zP0], [HW, Y0, zP1]) // LOD 2: one plane (the 6 mm gaps are 1 px)
    const yB = yS[1] - DECK
    const posts = [-2.85, -0.95, 0.95, 2.85].map((x, i) => R.box(`post-${i}`, 'wood-raw', [x - POST / 2, Y0 + (lod < 2 ? 0.12 : 0), zP1 - 0.17], [x + POST / 2, yB - BEAM - (lod < 2 ? 0.08 : 0), zP1 - 0.03])) // a shaft between its base and cap blocks (LOD 0-1)
    R.join('posts', posts)
    R.box('beam', 'wood-raw', [-HW, yB - BEAM, zP1 - 0.2], [HW, yB, zP1])
    R.box('ledger', 'wood-raw', [-HW, yB - BEAM, zP0], [HW, yB, zP0 + 0.1])
    if (lod === 0) { // the balcony's boards (along z, like the boardwalk's), on joists the porch shows from below
        const bd = [], w = 0.14, gap = 0.006, n = Math.floor((2 * HW + gap) / (w + gap)), w2 = (2 * HW - (n - 1) * gap) / n
        for (let i = 0; i < n; i++) bd.push(R.box(`deck-board-${i}`, 'wood-raw', [-HW + i * (w2 + gap), yS[1] - 0.025, zP0], [-HW + i * (w2 + gap) + w2, yS[1], zP1]))
        R.join('balcony-deck', bd)
    } else R.box('balcony-deck', 'wood-raw', [-HW, yS[1] - 0.025, zP0], [HW, yS[1], zP1])
    if (lod < 2) { const jj = []; for (let i = 0; i < 11; i++) { const x = -HW + 0.05 + i * (2 * HW - 0.1) / 10; jj.push(R.box(`bal-joist-${i}`, 'wood-raw', [x - 0.025, yB, zP0 + 0.1], [x + 0.025, yS[1] - 0.025, zP1 - 0.2])) } R.join('balcony-joists', jj) }
    else R.box('balcony-joists', 'wood-raw', [-HW + 0.025, yB, zP0 + 0.1], [HW - 0.025, yS[1] - 0.025, zP1 - 0.2]) // LOD 2: the joists' depth as one block (their outline)
    if (lod < 2) for (const [i, x] of [-2.85, -0.95, 0.95, 2.85].entries()) { R.box(`post-base-${i}`, 'wood-raw', [x - 0.09, Y0, zP1 - 0.19], [x + 0.09, Y0 + 0.12, zP1 - 0.01]); R.box(`post-cap-${i}`, 'wood-raw', [x - 0.09, yB - BEAM - 0.08, zP1 - 0.19], [x + 0.09, yB - BEAM, zP1 - 0.01]) }
    // corner boards up the false front's edges
    // (below the porch's ledger, and over the balcony's guard)
    for (const [k, s2] of [['l', -1], ['r', 1]]) for (const [j, ya, yb2] of [[0, Y0, yB - BEAM], [1, yS[1] + 42 * IN, yW - 0.4]]) R.box(`corner-board-${k}${j}`, 'trim', [s2 < 0 ? -HW : HW - 0.12, ya, zf + T / 2], [s2 < 0 ? -HW + 0.12 : HW, yb2, zf + T / 2 + 0.025])
    const g = railing(b, 'guard-f-', {x0: -HW, x1: HW, z: zP1 - 0.025, y0: yS[1], height: 42 * IN, posts: [true, true], slot: 'wood-raw'})
    for (const n of b.objects.filter(o => o.startsWith('guard-f-'))) R.add(n, [-HW, yS[1], zP1 - 0.05], [HW, yS[1] + 42 * IN, zP1])
    void g
    for (const [k, x] of [['l', -HW], ['r', HW - 0.05]]) { // the side guards along z, from the false front to the corner posts
        const z0 = zP0, z1 = zP1 - 0.05, H = 42 * IN, parts = []
        parts.push(R.box(`guard-${k}-top`, 'wood-raw', [x, yS[1] + H - 0.04, z0], [x + 0.05, yS[1] + H, z1]), R.box(`guard-${k}-bot`, 'wood-raw', [x + 0.005, yS[1] + 0.05, z0], [x + 0.045, yS[1] + 0.09, z1]))
        if (lod < 2) { const n = Math.ceil((z1 - z0 - 0.1) / 0.12), gp = (z1 - z0 - n * 0.02) / (n + 1); const bs = []; for (let i = 0; i < n; i++) { const z = z0 + gp + i * (0.02 + gp); bs.push(R.box(`guard-${k}-bal${i}`, 'wood-raw', [x + 0.015, yS[1] + 0.09, z], [x + 0.035, yS[1] + H - 0.04, z + 0.02])) } R.join(`guard-${k}-balusters`, bs) }
        else R.box(`guard-${k}-infill`, 'wood-raw', [x + 0.021, yS[1] + 0.09, z0], [x + 0.029, yS[1] + H - 0.04, z1])
    }
    // two risers of 225 down to the street, a hitch rail at the street's edge (LOD 0-1)
    R.box('step', 'wood-raw', [-1.0, 0, zP1], [1.0, Y0 / 2, zP1 + 0.3])
    for (const [k, s] of [['l', -1], ['r', 1]]) { // kept at every level: it sets the footprint's front edge
        const xs = [s * 2.6, s * 1.4], hp = xs.map((x, i) => R.box(`hitch-${k}-post${i}`, 'wood-raw', [x - 0.05, 0, zP1 + 0.95], [x + 0.05, 1.0, zP1 + 1.05]))
        R.join(`hitch-${k}-posts`, hp)
        R.box(`hitch-${k}-rail`, 'wood-raw', [Math.min(...xs) - 0.05, 1.0, zP1 + 0.96], [Math.max(...xs) + 0.05, 1.08, zP1 + 1.04])
    }
    // ---- the roof: 6 kit sections (ridge along z), the roof end at the back, gutters on both eaves, a downspout ----
    for (const z of [-5, -3, -1, 1, 3, 5]) place(roof, `roof-${z < 0 ? 'm' : 'p'}${Math.abs(z)}`, 1, [0, yEaves, z], {}, [[-1, -0.25, -HOUSE_D / 2 - EAVES - 0.03], [1, HOUSE_D / 2 * PITCH + 0.1, HOUSE_D / 2 + EAVES + 0.03]])
    const ze = L / 2 + END_LEN / 2 + 12.5 * MM
    place(roofEnd, 'roof-end', 1, [0, yEaves, -ze], {}, [[-END_LEN / 2, -0.25, -HOUSE_D / 2 - EAVES - 0.03], [END_LEN / 2 + 0.03, HOUSE_D / 2 * PITCH + 0.12, HOUSE_D / 2 + EAVES + 0.03]])
    const yG = yEaves + underside(HOUSE_D / 2 + EAVES) + 30 * MM * Math.hypot(1, PITCH) * 0.5 - 5 * MM - 89 * MM, xG = HOUSE_D / 2 + EAVES + 25 * MM
    for (const z of [-5, -3, -1, 1, 3, 5]) for (const [k, rot, x] of [['r', 1, xG], ['l', 3, -xG]]) place(gutter, `gutter-${k}${z < 0 ? 'm' : 'p'}${Math.abs(z)}`, rot, [x, yG, z], {}, [[-1, 0, 0], [1, 0.09, 0.13]])
    if (lod < 2) place(downspout, 'downspout', 1, [SX, 0, -L / 2 + 0.2], {top: yG, out: xG + 63.5 * MM - HOUSE_D / 2}, [[-0.1, 0, T / 2], [0.1, yG + 0.1, T / 2 + 0.5]])
    // ---- interior: a bar counter and a back bar on the ground floor ----
    if (lod < 2) {
        R.box('bar-counter', 'wood-raw', [1.2, Y0, -4.5], [1.8, Y0 + 1.07, 2.5]); R.box('bar-top', 'door-paint', [1.15, Y0 + 1.07, -4.55], [1.85, Y0 + 1.11, 2.55])
        R.box('back-bar', 'wood-raw', [2.4, Y0, -2.3], [SX - T / 2, Y0 + 2.2, 0.3]); R.box('back-bar-mirror', 'glass', [2.394, Y0 + 1.1, -2.1], [2.4, Y0 + 2.0, 0.1]) // between the side windows
        b.contact('bar-top', 'bar-counter')
    }
    // ---- checks (spec 3) ----
    b.landmark('floor at 450', 'floor', 'max', 'y', Y0, 1 * MM)
    b.landmark('eaves 6450 (the gable wall stands on the second storey)', 'gable/core', 'min', 'y', yEaves, 1 * MM)
    b.landmark('balcony guard 1067 over the deck', 'guard-f-top', 'max', 'y', yS[1] + 42 * IN, 1 * MM)
    b.landmark('false front 6.0 m wide', 'ff-core', 'size', 'x', 2 * HW, 1 * MM)
    b.landmark('false front top 8600 (the cornice)', 'cornice', 'max', 'y', YTOP, 1 * MM)
    if (!bw) b.landmark('batwing leaf 600 wide', 'batwing-l', 'size', 'x', BATWING.w, 1 * MM)
    if (!bw) b.landmark('batwing bottom at 800 over the ground (0.45 + 0.35)', 'batwing-l', 'min', 'y', Y0 + BATWING.lift, 1 * MM)
    if (!bw) b.landmark('batwing 1200 tall', 'batwing-l', 'size', 'y', BATWING.h, 1 * MM)
    b.verify('the false front stands ≥ 300 over the roof\'s ridge cap', [{op: 'measure', mode: 'bounds'}], r => {
        const top = Math.max(...r[0].data.filter(x => x.name.startsWith('roof-')).map(x => x.max[1]))
        return {got: `${((YTOP - top) / MM).toFixed(0)} mm`, want: '≥ 300', ok: YTOP - top >= 0.3}
    })
    // the envelope: across the gutters' fronts (the kit's 5 in gutter, 127 mm, on the fascias); the cornice's top; from
    // the roof end's barge boards at the back to the hitch rail
    const t = {R, env: [2 * (xG + 127 * MM), YTOP, (zP1 + 1.05) + (L / 2 + END_LEN + 25 * MM)]}
    finishTerrace(b, t, {budget: [60000, 22000, 8000]})
    return b
}
