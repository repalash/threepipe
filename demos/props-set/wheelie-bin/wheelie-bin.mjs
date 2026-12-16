/**
 * wheelie-bin: 240 litre two-wheeled bin (EN 840), props-set.spec.md section 1.9. Generic: no maker's mouldings or marks.
 * The front (+z) has the lifting comb; the handle, hinge and wheels are at the back (-z).
 */
import {MM, roundedRect} from '../lib.mjs'

// ---- truth (spec 1.9): IPL 240 L data sheet ----
const H = 1066 * MM, HANDLE_Y = 1024 * MM, BASE_W = 575 * MM, RIM_W = 582 * MM, DEPTH = 724 * MM
const WHEEL_D = 200 * MM, HANDLE_D = 25 * MM
// (chosen) below
const RIM_TOP = 1020 * MM, RIM_H = 18 * MM, RIM_OUT = 10 * MM
const BODY_D = 600 * MM // body depth at the rim (z)
const TAPER = 0.82 // the bottom outline is the top outline scaled
const WALL = 3 * MM, BOTTOM_Y = 40 * MM, CORNER = 60 * MM
const COMB = [400 * MM, 30 * MM, 30 * MM] // width, height, reach
const WHEEL_W = 50 * MM
const LID_RECESS = 36 * MM

export const meta = {id: 'wheelie-bin', label: 'Wheelie bin (240 L)', colors: {'plastic-hdpe': '#3d4a3f'}}

export function build(b) {
    const lod = b.lod
    const cs = [6, 3, 1][lod]
    const topW = RIM_W - 2 * RIM_OUT, topD = BODY_D - 2 * RIM_OUT
    // z layout: rim from zb to zf; the comb reaches forward, the handle back; centre the whole depth on z = 0
    const handleOff = DEPTH - BODY_D - COMB[2] - HANDLE_D / 2 // the handle's centre behind the rim's back edge
    const zf = DEPTH / 2 - COMB[2], zb = zf - BODY_D, zc = (zf + zb) / 2
    const outline = (w, d, r) => roundedRect(w, d, r, cs).map(([x, z]) => [x, z + zc])

    // body: a tapered tub, hollowed from above (sweep scales the section about the axis, so centre it first)
    const sec = roundedRect(topW, topD, CORNER, cs)
    b.run({op: 'sweep', name: 'body', path: [[0, BOTTOM_Y, 0], [0, RIM_TOP - RIM_H / 2, 0]], radii: [TAPER, 1], profile: sec.map(([x, z]) => [x, -z]).reverse(), capEnds: true})
    b.run({op: 'sweep', name: 'body-in', path: [[0, BOTTOM_Y + WALL, 0], [0, RIM_TOP + 10 * MM, 0]], radii: [TAPER, 1 + 10 * MM / (RIM_TOP - BOTTOM_Y)], profile: roundedRect(topW - 2 * WALL, topD - 2 * WALL, CORNER - WALL, cs).map(([x, z]) => [x, -z]).reverse(), capEnds: true})
    b.cut('body', ['body-in'])
    b.run({op: 'transform', object: 'body', move: [0, 0, zc]})
    b.add('body', 'plastic-hdpe')

    // rim: a thick lip round the opening
    b.prismY('rim', 'plastic-hdpe', outline(RIM_W, BODY_D, CORNER + RIM_OUT), RIM_TOP - RIM_H, RIM_TOP)
    b.prismY('rim-in', null, outline(topW - 2 * WALL, topD - 2 * WALL, CORNER - WALL), RIM_TOP - RIM_H - 1 * MM, RIM_TOP + 1 * MM)
    b.cut('rim', ['rim-in'])
    b.allowOverlap('rim', 'body', 'the rim is moulded with the body')

    // front comb (EN 840 lifting lip) under the rim
    b.box('comb', 'plastic-hdpe', [-COMB[0] / 2, RIM_TOP - RIM_H - 80 * MM, zf - 15 * MM], [COMB[0] / 2, RIM_TOP - RIM_H - 80 * MM + COMB[1], zf + COMB[2]], {round: 3 * MM})
    b.allowOverlap('comb', 'body', 'the comb is moulded on the front wall')

    // lid: a moulded panel over the rim, its underside band resting on the rim, hinged at the back
    const lidOut = outline(RIM_W, BODY_D, CORNER + RIM_OUT)
    b.prismY('lid', 'plastic-hdpe', lidOut, RIM_TOP, H)
    if (lod < 2) {
        b.prismY('lid-recess', null, outline(topW - 2 * WALL - 4 * MM, topD - 2 * WALL - 4 * MM, CORNER - WALL - 2 * MM), RIM_TOP - 1 * MM, RIM_TOP + LID_RECESS)
        b.cut('lid', ['lid-recess'])
    }
    if (lod === 0) b.run({op: 'bevel', object: 'lid', offset: 2 * MM, segments: 2})
    b.contact('lid', 'rim')
    const hinge = [0, RIM_TOP + 10 * MM, zb - 10 * MM]

    // handle: a bar across the back on two arms from the body
    b.cyl('handle', 'plastic-hdpe', [-(RIM_W / 2 - 60 * MM), HANDLE_Y, zb - handleOff], HANDLE_D / 2, RIM_W - 120 * MM, {axis: 'x', segments: [16, 8, 4][lod]})
    for (const s of [-1, 1]) {
        const n = `handle-arm-${s > 0 ? 'r' : 'l'}`
        b.box(n, 'plastic-hdpe', [s * (RIM_W / 2 - 60 * MM) - (s > 0 ? 0 : 30 * MM), HANDLE_Y - 40 * MM, zb - handleOff], [s * (RIM_W / 2 - 60 * MM) + (s > 0 ? 30 * MM : 0), RIM_TOP - RIM_H, zb + 20 * MM])
        b.allowOverlap(n, 'body', 'the arm is moulded on the back wall'); b.allowOverlap(n, 'rim', 'moulded'); b.allowOverlap(n, 'handle', 'moulded')
    }
    b.allowOverlap('handle', 'body', 'box overlap only: the bar is behind the wall')

    // axle housing, axle and wheels at the back; two feet at the front
    const axleY = WHEEL_D / 2, axleZ = zb + 40 * MM
    b.box('axle-housing', 'plastic-hdpe', [-(BASE_W / 2 - WHEEL_W - 4 * MM), BOTTOM_Y - 10 * MM, axleZ - 45 * MM], [BASE_W / 2 - WHEEL_W - 4 * MM, axleY + 45 * MM, axleZ + 45 * MM], {round: 4 * MM})
    b.allowOverlap('axle-housing', 'body', 'moulded under the back of the body')
    b.cyl('axle', 'steel-galv', [-(BASE_W / 2 - 2 * MM), axleY, axleZ], 10 * MM, BASE_W - 4 * MM, {axis: 'x', segments: [12, 8, 6][lod]})
    b.allowOverlap('axle', 'axle-housing', 'the axle runs through the housing')
    b.touches('axle', 'body', 'box overlap only: the axle runs behind the sloping back wall')
    for (const s of [-1, 1]) {
        const n = `wheel-${s > 0 ? 'r' : 'l'}`
        const x = s * (BASE_W / 2 - WHEEL_W / 2)
        b.run({op: 'lathe', name: n, axis: 'x', segments: [32, 16, 8][lod], profile: [[12 * MM, -WHEEL_W / 2], [WHEEL_D / 2 - 8 * MM, -WHEEL_W / 2], [WHEEL_D / 2, -WHEEL_W / 2 + 8 * MM], [WHEEL_D / 2, WHEEL_W / 2 - 8 * MM], [WHEEL_D / 2 - 8 * MM, WHEEL_W / 2], [12 * MM, WHEEL_W / 2]], closed: true, position: [x, axleY, axleZ]})
        b.add(n, 'rubber')
        b.smooth.set(n, 40)
        b.separate.add(n)
        b.allowOverlap(n, 'axle', 'the wheel turns on the axle'); b.allowOverlap(n, 'axle-housing', 'box overlap only'); b.allowOverlap(n, 'body', 'box overlap only')
        b.landmark(`wheel ${s > 0 ? 'r' : 'l'} on the ground`, n, 'min', 'y', 0)
    }
    for (const s of [-1, 1]) {
        const n = `foot-${s > 0 ? 'r' : 'l'}`
        const x = s * (topW * TAPER / 2 - 70 * MM)
        b.box(n, 'plastic-hdpe', [x - 40 * MM, 0, zf - 170 * MM], [x + 40 * MM, BOTTOM_Y, zf - 90 * MM], {round: 3 * MM})
        b.contact('body', n)
    }
    b.moves('lid', hinge, 'x', [-30, -60, -90, -120])

    b.envelope([RIM_W, H, DEPTH], 2 * MM)
    b.landmark('height with the lid closed 1066', 'lid', 'max', 'y', H)
    b.landmark('handle height 1024', 'handle', 'centre', 'y', HANDLE_Y)
    b.landmark('width at the top rim 582', 'rim', 'size', 'x', RIM_W)
    b.landmark('wheel Ø200', 'wheel-l', 'size', 'y', WHEEL_D, 1 * MM)
    b.landmark('base width with wheels 575', 'axle', 'size', 'x', BASE_W - 4 * MM)
    b.budget([6000, 2000, 500][lod]) // spec said 400 at LOD 2; 464 measured (spec updated)
    return b
}
