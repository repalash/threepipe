/**
 * mailbox: a curbside mailbox on a wooden post (street-set.spec.md 1.9): an arched sheet-metal box on a 2x6 arm on a
 * 4x4 post, with a brace; the door hinged at its bottom (opens towards +z, the road) with a latch tab; the flag on a
 * pivot on the +x side. The origin is on the post's axis.
 */
import {MM, IN} from '../lib.mjs'

const BOTTOM = 43 * IN // USPS: the box's bottom 41 to 45 in above the road
const BOX = [6.5 * IN, 8.75 * IN, 19 * IN] // width, height, length (chosen)
const POST = 3.5 * IN, ARM = [5.5 * IN, 1.5 * IN] // a 4x4's and a 2x6's actual sizes
// (chosen) below
const SHEET = 1.5 * MM, DOOR_T = 2 * MM, Z0 = -0.12, FLAG = {pivot: [0.06, -0.33], arm: [0.22, 22 * MM], plate: [70 * MM, 60 * MM], t: 2 * MM}

export const meta = {id: 'mailbox', label: 'Curbside mailbox on a post', colors: {'steel-paint': '#2b2d30', 'wood-raw': '#8a6a4a', 'paint-red': '#c62a22'}, originPart: 'post', lods: [0, 1]}

/** The arched section [x, y] of the box, its bottom at y0, inset by `d`. */
function arch(w, h, y0, d, n) {
    const r = w / 2 - d, yc = y0 + h - w / 2
    const pts = [[-r, y0 + d], [r, y0 + d]]
    for (let i = 0; i <= n; i++) { const a = Math.PI * i / n; pts.push([r * Math.cos(a), yc + r * Math.sin(a)]) }
    return pts
}

export function build(b) {
    const lod = b.lod, n = [16, 6][lod]
    const z1 = Z0 + BOX[2], yA = BOTTOM - ARM[1]
    b.box('post', 'wood-raw', [-POST / 2, 0, -POST / 2], [POST / 2, yA, POST / 2])
    // the arm: a 2x6 flat on the post, under the box, stopping short of the door so the open door clears it
    b.box('arm', 'wood-raw', [-ARM[0] / 2, yA, Z0], [ARM[0] / 2, BOTTOM, z1 - 40 * MM])
    b.contact('arm', 'post')
    // a 2x4 brace from the post's front face up to the arm's underside
    const zp = POST / 2, zt = 0.27, yb = yA - 0.27, k = (yA - yb) / (zt - zp), yb2 = yb + 0.1
    b.prismX('brace', 'wood-raw', [[zp, yb], [zt, yA], [zp + (yA - yb2) / k, yA], [zp, yb2]], -0.75 * IN, 0.75 * IN)
    b.touches('brace', 'post', 'nailed to the post'); b.touches('brace', 'arm', 'nailed under the arm')
    // the box: an arched shell, open at the front (LOD 0); a solid at LOD 1, where the inside is never seen
    b.prismZ('body', 'steel-paint', arch(BOX[0], BOX[1], BOTTOM, 0, n), Z0, z1)
    if (lod === 0) {
        b.prismZ('body-in', null, arch(BOX[0], BOX[1], BOTTOM, SHEET, n), Z0 + SHEET, z1 + 1 * MM)
        b.cut('body', ['body-in'])
    }
    b.contact('body', 'arm')
    // the door: an arched plate a little bigger than the box, on a hinge at its bottom front edge
    b.prismZ('door', 'steel-paint', arch(BOX[0] + 4 * MM, BOX[1] + 2 * MM, BOTTOM, 0, n), z1, z1 + DOOR_T)
    b.contact('door', 'body', 'z')
    b.box('latch', 'steel-paint', [-12 * MM, BOTTOM + BOX[1] - 30 * MM, z1 + DOOR_T], [12 * MM, BOTTOM + BOX[1] - 12 * MM, z1 + DOOR_T + 15 * MM])
    b.contact('latch', 'door', 'z')
    b.moves('door', [0, BOTTOM, z1], 'x', [30, 60, 90])
    b.attach('latch', 'door')
    // the flag: a pivot boss on the +x side, the arm and plate pointing forward when down; raised it stands up
    const xs = BOX[0] / 2, [py, pz] = [BOTTOM + FLAG.pivot[0], z1 + FLAG.pivot[1]]
    b.cyl('flag-pivot', 'steel-paint', [xs, py, pz], 8 * MM, 4 * MM, {axis: 'x', segments: [12, 6][lod]})
    b.contact('flag-pivot', 'body', 'x')
    const xf = xs + 4 * MM
    b.box('flag-arm', 'paint-red', [xf, py - FLAG.arm[1] / 2, pz - 15 * MM], [xf + FLAG.t, py + FLAG.arm[1] / 2, pz + FLAG.arm[0]])
    b.box('flag', 'paint-red', [xf, py - FLAG.arm[1] / 2, pz + FLAG.arm[0] - FLAG.plate[0]], [xf + FLAG.t, py + FLAG.plate[1] - FLAG.arm[1] / 2, pz + FLAG.arm[0]])
    b.allowOverlap('flag', 'flag-arm', 'one red pressing')
    b.contact('flag-arm', 'flag-pivot', 'x')
    b.moves('flag-arm', [xf, py, pz], 'x', [-45, -90])
    b.attach('flag', 'flag-arm')
    b.envelope([BOX[0] / 2 + 4 * MM + FLAG.t + BOX[0] / 2 + 2 * MM, BOTTOM + BOX[1] + 2 * MM, z1 + DOOR_T + 15 * MM - Math.min(Z0, -POST / 2)], 1 * MM)
    b.landmark('box bottom at 43 in (USPS: 41 to 45)', 'body', 'min', 'y', BOTTOM)
    b.landmark('box 19 in long', 'body', 'size', 'z', BOX[2])
    b.landmark('box 6.5 in wide', 'body', 'size', 'x', BOX[0])
    b.budget([1000, 300][lod])
    return b
}
