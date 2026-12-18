/**
 * The detached garage (farm-set.spec.md 1.3): the building kit's pieces placed as the kit house places them (kit/house.mjs:
 * the front and back walls run between the side walls, so no corner piece is needed), one storey, a 6:12 gable roof over
 * the kit roof's 6 m depth, the ridge along x, the door in the front (+z) eave wall. This set adds the front wall with
 * the door opening (the kit's wall layers and siding), the slab and apron, the ceiling, and the sectional door.
 *
 * Single: 4.4 x 6.0 m outside, a 9 x 7 ft door. Double: 6.4 x 6.0 m, a 16 x 7 ft door.
 */
import {MM, IN} from '../lib.mjs'
import {T, STOREY, SIDING_T, DRYWALL, sidingSection, openingOf} from '../kit/kit.mjs'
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
import * as garageDoor from '../garage-door/garage-door.mjs'
import {FT} from './farm.mjs'

export const SLAB = 0.1 // (chosen) a 4 in slab the walls stand on
const CEIL = 0.15 // (chosen) ceiling joists and drywall drawn as one layer under the wall plates
const TRIM = [89 * MM, 19 * MM] // (chosen) 1x4 casing round the door opening

export function buildGarage(b, {double = false} = {}) {
    const lod = b.lod
    const n = double ? 3 : 2, W2 = n, SX = W2 + T / 2, FZ = HOUSE_D / 2 - T / 2 // front/back walls x -W2..W2; side walls at ±SX
    const DW = double ? 16 * FT : 9 * FT, DH = 7 * FT
    const y0 = SLAB
    const front = (x, y) => ({rotY: 0, move: [x, y0 + y, FZ]}), back = (x, y) => ({rotY: 2, move: [x, y0 + y, -FZ]})
    const left = (z, y) => ({rotY: -1, move: [-SX, y0 + y, z]}), right = (z, y) => ({rotY: 1, move: [SX, y0 + y, z]})

    // ---- slab and apron ----
    b.box('slab', 'concrete', [-SX - T / 2, 0, -FZ - T / 2], [SX + T / 2, y0, FZ + T / 2])
    const zA = FZ + T / 2, fall = 1 / 48 // (chosen) a 1 m apron falling 1:48 away from the door
    b.prismX('apron', 'concrete', [[zA, 0], [zA + 1.0, 0], [zA + 1.0, y0 - fall * 1.0], [zA, y0]], -SX - T / 2, SX + T / 2)
    b.contact('apron', 'slab', 'z')

    // ---- walls: the kit's panels on the sides and back; the front wall with the door opening (this set's) ----
    const sides = [-2, 0, 2]
    for (const [k, z] of sides.entries()) {
        if (k === 2) { b.place(wallDoor, `left-${k}`, left(z, 0)); b.place(kitDoor, `left-door`, left(z, 0)) }
        else b.place(wallPanel, `left-${k}`, left(z, 0))
        b.place(wallPanel, `right-${k}`, right(z, 0))
    }
    const backs = double ? [-2, 0, 2] : [-1, 1]
    for (const [k, x] of backs.entries()) {
        if (k === backs.length - 1) {
            b.place(wallWindow, `back-${k}`, back(x, 0))
            if (lod < 2) b.place(kitWindow, 'back-window', back(x, 0))
            else { // the kit window ships one level (300 triangles): at LOD 2 (90 m) a flat stand-in in its slots fills the opening
                const [rx0, ry0, rx1, ry1] = openingOf('window'), zo = -FZ - T / 2 // the wall's outside face (it faces -z here)
                b.box('back-window/frame', 'trim', [x - rx1, y0 + ry0, zo + 40 * MM], [x - rx0, y0 + ry1, -FZ + T / 2])
                b.box('back-window/glass', 'glass', [x - rx1 + 60 * MM, y0 + ry0 + 60 * MM, zo + 34 * MM], [x - rx0 - 60 * MM, y0 + ry1 - 60 * MM, zo + 40 * MM])
                b.contact('back-window/frame', 'back-window/glass', 'z')
            }
        }
        else b.place(wallPanel, `back-${k}`, back(x, 0))
    }
    // the front wall: the kit's layers (drywall, core, lap siding), the door's opening cut through them
    const face = FZ + T / 2 - SIDING_T
    b.box('front-core', 'siding', [-W2, y0, FZ - T / 2 + DRYWALL], [W2, y0 + STOREY, face])
    b.box('front-drywall', 'plaster', [-W2, y0, FZ - T / 2], [W2, y0 + STOREY, FZ - T / 2 + DRYWALL])
    b.prismX('front-siding', 'siding', sidingSection(face, STOREY, lod).map(([z, y]) => [z, y + y0]), -W2, W2)
    b.contact('front-core', 'front-drywall', 'z'); b.contact('front-siding', 'front-core', 'z')
    for (const p of ['front-core', 'front-drywall', 'front-siding']) {
        const c = `${p}-opening`
        b.run({op: 'primitive', type: 'cube', name: c, width: DW, height: DH + 2 * MM, depth: T + 0.1, position: [0, y0 + DH / 2 - 1 * MM, FZ]})
        b.cut(p, [c])
        b.opening(`the door opening = the door, ${(DW / FT).toFixed(0)} x 7 ft (${p})`, p, [-DW / 2, y0, FZ - T / 2], [DW / 2, y0 + DH, FZ + T / 2], 'z')
        b.contact(p, 'slab')
    }
    // casing round the opening on the siding
    const zt = FZ + T / 2
    b.box('trim-l', 'trim', [-DW / 2 - TRIM[0], y0, zt], [-DW / 2, y0 + DH + TRIM[0], zt + TRIM[1]])
    b.box('trim-r', 'trim', [DW / 2, y0, zt], [DW / 2 + TRIM[0], y0 + DH + TRIM[0], zt + TRIM[1]])
    b.box('trim-h', 'trim', [-DW / 2, y0 + DH, zt], [DW / 2, y0 + DH + TRIM[0], zt + TRIM[1]])
    for (const t of ['trim-l', 'trim-r', 'trim-h']) b.touches(t, 'front-siding', 'nailed over the siding')
    b.contact('trim-h', 'trim-l', 'x')

    // ---- gable walls, roof, roof ends, gutters, downspout ----
    b.place(gable, 'gable-l', left(0, STOREY)); b.place(gable, 'gable-r', right(0, STOREY))
    const xs = double ? [-2, 0, 2] : [-1, 1]
    for (const x of xs) b.place(roof, `roof-${x}`, {move: [x, y0 + STOREY, 0]})
    const xe = W2 + T / 2 + END_LEN / 2 + 12.5 * MM // the kit house's roof-end offset (house.mjs), for this width
    b.place(roofEnd, 'roof-end-r', {move: [xe, y0 + STOREY, 0]}); b.place(roofEnd, 'roof-end-l', {rotY: 2, move: [-xe, y0 + STOREY, 0]})
    const yG = STOREY + underside(HOUSE_D / 2 + EAVES) + 30 * MM * Math.hypot(1, PITCH) * 0.5 - 5 * MM - 89 * MM // as house.mjs
    const zF = HOUSE_D / 2 + EAVES + 25 * MM
    for (const x of xs) { b.place(gutter, `gutter-f${x}`, {move: [x, y0 + yG, zF]}); b.place(gutter, `gutter-b${x}`, {rotY: 2, move: [x, y0 + yG, -zF]}) }
    if (lod < 2) b.place(downspout, 'downspout', {...back(W2 - 0.2, 0), params: {top: yG, out: zF + 63.5 * MM - HOUSE_D / 2}}) // 3 in wide: under a pixel at the LOD 2 distance (78 mm at 90 m)

    // ---- the ceiling and the sectional door ----
    const yc = y0 + STOREY - CEIL
    b.box('ceiling', 'plaster', [-W2, yc, -FZ + T / 2], [W2, y0 + STOREY, FZ - T / 2])
    b.place(garageDoor, 'garage-door', {move: [0, y0, FZ - T / 2], params: {width: DW, height: DH, open: b.params.open ?? 0, ceiling: yc - y0, place: true}})

    // ---- how the pieces meet (the kit house's fit check: real intersections where boxes overlap) ----
    // how the pieces meet (the kit house's fit check): where their boxes overlap, real intersections must have no volume
    const last = backs.length - 1
    b.touches(`back-${last}/*`, 'back-window/*', 'the window in its panel\'s opening'); b.touches('left-2/*', 'left-door/*', 'the door in its panel\'s opening')
    for (const w of ['left-*', 'right-*', 'back-*', 'front-*', 'gable-*', 'ceiling']) b.touches(w, 'roof-*', 'the roof on the walls')
    b.touches('front-*', 'garage-door/*', 'the door behind its opening'); b.touches('downspout/*', 'roof-*', 'under the eaves')
    b.contact('trim-l', 'apron'); b.contact('trim-r', 'apron')
    return {DW, DH, W2, SX, FZ, yc}
}
