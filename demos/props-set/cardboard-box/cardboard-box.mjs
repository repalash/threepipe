/**
 * cardboard-box: regular slotted carton (FEFCO 0201), closed and taped. props-set.spec.md section 1.6.
 * Long side along x, short side along z. Four walls; on top and bottom the minor flaps (on the short walls) fold
 * in first and the major flaps (on the long walls) fold over them and meet on the centre line.
 */
import {MM} from '../lib.mjs'

// ---- truth (spec 1.6) ----
// (chosen) size, board, tape run; FEFCO 0201 style: all flaps are half the width
const T = 3 * MM // B flute single wall
const TAPE_W = 48 * MM, TAPE_T = 0.2 * MM, TAPE_DOWN = 60 * MM
const SEAM = 1.5 * MM // the gap between the two major flaps
const JOINT = 30 * MM // the glued manufacturer's joint
const CREASE = 1.5 * MM

// two levels: under 1k triangles at LOD 0 a third level gains nothing (lod.md; spec 1.6)
export const meta = {id: 'cardboard-box', label: 'Cardboard box (FEFCO 0201)', colors: {}, lods: [0, 1]}

export function build(b) {
    const lod = b.lod
    const L = (b.params.length ?? 400) * MM, W = (b.params.width ?? 300) * MM, H = (b.params.height ?? 300) * MM
    const round = lod === 0 ? {round: CREASE / 2, roundSegments: 2} : {}
    // the box stands on its bottom tape: everything is lifted by the tape's thickness
    const box = (n, slot, mn, mx, o) => b.box(n, slot, [mn[0], mn[1] + TAPE_T, mn[2]], [mx[0], mx[1] + TAPE_T, mx[2]], o)

    // walls, from the bottom major flaps' top to the top major flaps' underside
    const y0 = T, y1 = H - T
    box('wall-front', 'card', [-L / 2, y0, W / 2 - T], [L / 2, y1, W / 2])
    box('wall-back', 'card', [-L / 2, y0, -W / 2], [L / 2, y1, -W / 2 + T])
    box('wall-left', 'card', [-L / 2, y0, -W / 2 + T], [-L / 2 + T, y1, W / 2 - T])
    box('wall-right', 'card', [L / 2 - T, y0, -W / 2 + T], [L / 2, y1, W / 2 - T])
    // the manufacturer's joint: a glued strip inside the back-left corner
    // (between the minor flaps, which fold over it)
    if (lod < 2) box('joint', 'card', [-L / 2 + T, 2 * T, -W / 2 + T], [-L / 2 + T + JOINT, H - 2 * T, -W / 2 + 2 * T])

    for (const [side, yMajor, yMinor] of [['top', H - T, H - 2 * T], ['bottom', 0, T]]) {
        // major flaps over the whole top, split on the centre line
        box(`${side}-major-front`, 'card', [-L / 2, yMajor, SEAM / 2], [L / 2, yMajor + T, W / 2], round)
        box(`${side}-major-back`, 'card', [-L / 2, yMajor, -W / 2], [L / 2, yMajor + T, -SEAM / 2], round)
        // minor flaps inside the walls, W/2 deep from each short wall (they do not meet on a long box)
        if (lod < 2) {
            const d = Math.min(W / 2, (L - 2 * T) / 2)
            box(`${side}-minor-left`, 'card', [-L / 2 + T, yMinor, -W / 2 + T], [-L / 2 + T + d, yMinor + T, W / 2 - T])
            box(`${side}-minor-right`, 'card', [L / 2 - T - d, yMinor, -W / 2 + T], [L / 2 - T, yMinor + T, W / 2 - T])
        }
    }
    b.contact('top-major-front', 'wall-front'); b.contact('top-major-back', 'wall-back')
    b.contact('wall-front', 'bottom-major-front'); b.contact('wall-back', 'bottom-major-back')
    if (lod < 2) { b.contact('top-major-front', 'top-minor-left'); b.contact('bottom-minor-left', 'bottom-major-front') }

    // tape over the top seam and down both ends (and the same underneath)
    for (const [side, y] of [['top', H], ['bottom', 0]]) {
        const up = side === 'top'
        box(`tape-${side}`, 'tape', [-L / 2, up ? y : y - TAPE_T, -TAPE_W / 2], [L / 2, up ? y + TAPE_T : y, TAPE_W / 2], {closed: true})
        for (const s of [-1, 1]) {
            const x = s * L / 2
            box(`tape-${side}-${s > 0 ? 'r' : 'l'}`, 'tape', [s > 0 ? x : x - TAPE_T, up ? y - TAPE_DOWN : y, -TAPE_W / 2], [s > 0 ? x + TAPE_T : x, up ? y : y + TAPE_DOWN, TAPE_W / 2])
        }
    }
    b.contact('tape-top', 'top-major-front')
    b.contact('bottom-major-front', 'tape-bottom')

    b.envelope([L + 2 * TAPE_T, H + 2 * TAPE_T, W], 0.5 * MM)
    b.landmark('length 400', 'top-major-front', 'size', 'x', L)
    b.landmark('width 300 (two flaps + seam)', 'wall-left', 'size', 'z', W - 2 * T)
    b.landmark('tape 48 wide', 'tape-top', 'size', 'z', TAPE_W)
    b.landmark('board 3 thick', 'top-major-front', 'size', 'y', T)
    b.budget([1500, 400][lod])
    return b
}
