/**
 * construction-fence: a temporary mesh fence panel in its rubber foot (street-set.spec.md 1.8). A 3.5 x 2.0 m frame of
 * 38 mm tube, welded mesh 100 x 290 mm of 3.3 mm wire (vertical wires behind, horizontal in front, touching), the legs
 * standing in the foot's holes. The tiling unit is a panel and the foot at its +x end: the next panel's leg goes in the
 * same foot and a coupler clamps the two legs at the top. A run's first panel needs one more foot at its -x end.
 */
import {MM} from '../lib.mjs'

const L = 3.5, H = 2.0, TUBE = 38 * MM / 2, WIRE = 3.3 * MM / 2, MESH = [0.100, 0.290], FOOT = [0.200, 0.150, 0.750]
// (chosen) below
const SEAT = 20 * MM // the hole's floor above the ground: the legs stand on it
const RAIL_LOW = 0.27, HOLE = TUBE + 2 * MM, COUPLER = [0.05, 0.06], COUPLER_Y = 1.85

export const meta = {id: 'construction-fence', label: 'Construction fence panel (3.5 m)', colors: {'rubber': '#2a2a2a'}}

export function build(b) {
    const lod = b.lod, seg = [12, 8][lod] ?? 4 // a multiple of 4: the tube's outside is on x and z
    const xl = L / 2 - TUBE, top = SEAT + H, yr = top - TUBE
    const xn = L / 2 + TUBE // the next panel's left leg
    // the foot, centred under the two legs that share it
    b.box('foot', 'rubber', [L / 2 - FOOT[0] / 2, 0, -FOOT[2] / 2], [L / 2 + FOOT[0] / 2, FOOT[1], FOOT[2] / 2], {round: 15 * MM, roundSegments: 2})
    const y0 = lod < 2 ? SEAT : FOOT[1] // at LOD 2 the legs stand on the foot's top: the holes are not seen
    if (lod < 2) {
        for (const [k, x] of [[0, xl], [1, xn]]) b.cyl(`hole-${k}`, null, [x, SEAT, 0], HOLE, FOOT[1], {segments: seg})
        b.cut('foot', ['hole-0', 'hole-1'])
    }
    // the frame: two legs full height, two rails between them (welded)
    const tube = (n, axis, base, len) => lod < 2 ? b.cyl(n, 'steel-galv', base, TUBE, len, {axis, segments: seg})
        : b.box(n, 'steel-galv', axis === 'y' ? [base[0] - TUBE, base[1], -TUBE] : [base[0], base[1] - TUBE, -TUBE],
            axis === 'y' ? [base[0] + TUBE, base[1] + len, TUBE] : [base[0] + len, base[1] + TUBE, TUBE])
    for (const [k, s] of [[0, -1], [1, 1]]) tube(`leg-${k}`, 'y', [s * xl, y0, 0], top - y0)
    for (const [n, y] of [['rail-low', RAIL_LOW], ['rail-top', yr]]) {
        tube(n, 'x', [-xl, y, 0], 2 * xl)
        for (const k of [0, 1]) b.allowOverlap(n, `leg-${k}`, 'welded into the leg')
    }
    if (lod < 2) b.touches('leg-1', 'foot', 'stands on the hole\'s floor')
    else b.contact('leg-1', 'foot')
    // the mesh: vertical wires behind the centre plane, horizontal in front, ends welded into the frame; one object
    if (lod < 2) {
        const ws = [], wseg = [6, 3][lod]
        const nv = Math.floor((2 * xl - 2 * TUBE) / MESH[0])
        for (let i = 0; i <= nv; i++) {
            const x = -nv * MESH[0] / 2 + i * MESH[0], n = i ? `wv-${i}` : 'mesh'
            b.cyl(n, i ? null : 'steel-galv', [x, RAIL_LOW, -WIRE], WIRE, yr - RAIL_LOW, {segments: wseg}); if (i) ws.push(n)
        }
        for (let y = RAIL_LOW + MESH[1]; y < yr - TUBE - WIRE; y += MESH[1]) {
            const n = `wh-${ws.length}`
            b.cyl(n, null, [-xl, y, WIRE], WIRE, 2 * xl, {axis: 'x', segments: wseg}); ws.push(n)
        }
        b.run({op: 'join', object: ['mesh', ...ws], name: 'mesh'})
        for (const p of ['leg-0', 'leg-1', 'rail-low', 'rail-top']) b.allowOverlap('mesh', p, 'the wires are welded into the frame')
    } // LOD 2: no mesh, the 3.3 mm wires are under a pixel there (the frame keeps the slot)
    // the coupler: a block round the two legs at the top, its bores the tubes' size
    if (lod < 2) {
        b.box('coupler', 'steel-galv', [xl - COUPLER[0] / 2, COUPLER_Y, -COUPLER[0] / 2], [xn + COUPLER[0] / 2, COUPLER_Y + COUPLER[1], COUPLER[0] / 2])
        for (const [k, x] of [[0, xl], [1, xn]]) b.cyl(`bore-${k}`, null, [x, COUPLER_Y - 1 * MM, 0], TUBE, COUPLER[1] + 2 * MM, {segments: seg})
        b.cut('coupler', ['bore-0', 'bore-1'])
        b.touches('coupler', 'leg-1', 'clamps the leg')
        b.touches('coupler', 'mesh', 'the mesh\'s box covers the coupler; the wires stop short of it')
    }
    b.tile = {step: [L, 0, 0]}
    const dx = -FOOT[0] / 4 // centre the unit: from the left leg's outside (-L/2) to the foot's +x end (L/2 + FOOT/2)
    b.shift([dx, 0, 0])
    b.envelope([L + FOOT[0] / 2, top, FOOT[2]], 1 * MM)
    b.landmark('panel 3.5 m: the right leg\'s outside', 'leg-1', 'max', 'x', L / 2 + dx, 0.5 * MM)
    b.landmark('panel 2.0 m high above the hole\'s floor', 'leg-0', 'max', 'y', SEAT + H)
    b.budget([4000, 1000, 100][lod])
    return b
}
