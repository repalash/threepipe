/**
 * vending-machine: a glass-front cold drink machine (street-set.spec.md 1.6), 72 x 39 x 33 in. A cabinet shell open at
 * the front, with shelves of cans inside; the full-front door hinged on its left edge: a window with its glass, the
 * payment column on the right (screen, card reader, coin entry, keypad), a flush T-handle, the pickup bin recess with
 * its flap. Blank panels: no brand. The front faces +z.
 */
import {MM, IN} from '../lib.mjs'

const H = 72 * IN, W = 39 * IN, D = 33 * IN, CAN = [66.2 * MM / 2, 122.2 * MM] // a 12 oz can (2.6 x 4.83 in)
// (chosen) below
const FEET = 50 * MM, DOOR_T = 80 * MM, WALL = 30 * MM, SHELVES = 6, PER = 8, PAY = 0.30, HANDLE = 20 * MM
const WIN = [-W / 2 + 0.06, 0.30, W / 2 - PAY, H - 0.08] // the window: x0, y0, x1, y1
const BIN = [-0.30, 0.10, 0.20, 0.25, 60 * MM] // the pickup recess: x0, y0, x1, y1, depth

export const meta = {id: 'vending-machine', label: 'Vending machine (glass front)', colors: {'steel-paint': '#2d3a4a', 'steel-dark': '#1d2228'}}

export function build(b) {
    const lod = b.lod
    const zf = D / 2 - DOOR_T // the cabinet's front face, the door's back
    for (const [i, [sx, sz]] of [[-1, -1], [1, -1], [-1, 1], [1, 1]].entries()) {
        const c = [sx * (W / 2 - 0.06), 0, sz * (D / 2 - 0.12)]
        if (lod < 2) b.cyl(`foot-${i}`, 'rubber', c, 25 * MM, FEET, {segments: [12, 8][lod]})
        else b.box(`foot-${i}`, 'rubber', [c[0] - 22 * MM, 0, c[2] - 22 * MM], [c[0] + 22 * MM, FEET, c[2] + 22 * MM])
    }
    b.box('cabinet', 'steel-paint', [-W / 2, FEET, -D / 2], [W / 2, H, zf])
    const inner = [[-W / 2 + WALL, FEET + 0.10, -D / 2 + WALL], [W / 2 - WALL, H - 0.10, zf + 1 * MM]]
    b.box('cabinet-in', null, ...inner)
    b.cut('cabinet', ['cabinet-in'])
    for (let i = 0; i < 4; i++) b.contact('cabinet', `foot-${i}`)
    // shelves wall to wall, a row of cans on each, behind the window (LOD 0 and 1)
    if (lod < 2) for (let s = 0; s < SHELVES; s++) {
        const y = 0.20 + s * 0.25
        b.box(`shelf-${s}`, 'steel-galv', [inner[0][0], y - 10 * MM, inner[0][2]], [inner[1][0], y, zf - 20 * MM])
        b.touches(`shelf-${s}`, 'cabinet', 'held in the side walls')
        for (let i = 0; i < PER; i++) {
            const x = WIN[0] + 0.07 + i * (WIN[2] - WIN[0] - 0.14) / (PER - 1)
            const n = `can-${s}-${i}`
            b.cyl(n, ['paint-red', 'sign-green', 'aluminium'][(s + i) % 3], [x, y, zf - 0.06], CAN[0], CAN[1], {segments: [16, 6][lod]})
            b.contact(n, `shelf-${s}`)
            b.touches(n, 'cabinet', 'inside the hollow cabinet: the boxes overlap, the parts do not')
        }
    } else { // the handle keeps the aluminium slot
        b.dropSlot('paint-red', 'the cans are behind glass, 66 mm: a few px at the LOD 2 distance')
        b.dropSlot('sign-green', 'the cans')
        b.dropSlot('steel-galv', 'the shelves, behind glass')
    }
    // the door: the window and the bin recess cut through and into it
    b.box('door', 'steel-dark', [-W / 2, FEET, zf], [W / 2, H, D / 2])
    b.box('door-win', null, [WIN[0], WIN[1], zf - 1 * MM], [WIN[2], WIN[3], D / 2 + 1 * MM])
    b.box('door-bin', null, [BIN[0], BIN[1], D / 2 - BIN[4]], [BIN[2], BIN[3], D / 2 + 1 * MM])
    b.cut('door', ['door-win', 'door-bin'])
    b.contact('door', 'cabinet', 'z')
    b.opening('window through the door', 'door', [WIN[0], WIN[1], zf], [WIN[2], WIN[3], D / 2], 'z')
    const kids = []
    const part = (n, slot, min, max, why) => { b.box(n, slot, min, max); kids.push(n); if (why) b.touches(n, 'door', why); else b.contact(n, 'door', 'z') }
    part('glass', 'glass', [WIN[0], WIN[1], D / 2 - 30 * MM], [WIN[2], WIN[3], D / 2 - 22 * MM], 'set in the window\'s edges')
    part('flap', 'glass', [BIN[0], BIN[1] + 0.03, D / 2 - 12 * MM], [BIN[2], BIN[3], D / 2 - 6 * MM], 'hangs from the recess top')
    if (lod < 2) {
        const xp = [W / 2 - PAY + 0.05, W / 2 - 0.05]
        part('screen', 'glass', [xp[0], 1.38, D / 2], [xp[1], 1.52, D / 2 + 4 * MM])
        part('keypad', 'steel-paint', [xp[0] + 0.03, 1.10, D / 2], [xp[1] - 0.03, 1.32, D / 2 + 6 * MM])
        part('card-reader', 'steel-paint', [xp[0] + 0.04, 0.92, D / 2], [xp[1] - 0.04, 1.04, D / 2 + HANDLE])
        part('coin-entry', 'aluminium', [xp[0] + 0.07, 0.80, D / 2], [xp[1] - 0.07, 0.86, D / 2 + 8 * MM])
    }
    part('handle', 'aluminium', [W / 2 - 0.08, 0.95, D / 2], [W / 2 - 0.04, 1.20, D / 2 + HANDLE])
    b.moves('door', [-W / 2, 0, D / 2], 'y', [-30, -60, -100])
    for (const k of kids) b.attach(k, 'door')
    b.shift([0, 0, -HANDLE / 2]) // centre the footprint, the handle and card reader included
    b.envelope([W, H, D + HANDLE], 0.5 * MM)
    b.landmark('72 in high', 'cabinet', 'max', 'y', H)
    b.landmark('39 in wide', 'door', 'size', 'x', W)
    b.budget([6000, 1500, 200][lod])
    return b
}
