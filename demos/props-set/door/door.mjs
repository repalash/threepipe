/**
 * door: an exterior six-panel door, 36 x 80 in, in its frame (kit-set.spec.md 1.2). Same origin as the wall panel it
 * goes in (wall-panel-door): the rough opening is centred on x, on the floor. Inswing, hinged on the left (-x) jamb.
 */
import {MM, IN} from '../lib.mjs'
import {T, DOOR} from '../kit/kit.mjs'

// (chosen) below; the slab and the rough opening are the spec's
const SHIM = 3 * MM, JAMB = 19 * MM, SILL_H = 25 * MM, STOP = [12 * MM, 32 * MM], BRICKMOULD = [51 * MM, 32 * MM]
const SLAB_FACE = 0.06 // the slab's outside face (z)
const STILE = 4.5 * IN, BOTTOM_RAIL = 241 * MM, LOCK_RAIL = 203 * MM, FRIEZE = 114 * MM
const PANEL_DEPTH = 8 * MM
const KNOB_Y = 36 * IN, BACKSET = 2.375 * IN, DEADBOLT_Y = 36 * IN + 5.5 * IN

// origin: the wall panel's (a product in a wall is placed with its panel's transform)
export const meta = {id: 'door', label: 'Exterior door (six-panel, 36 x 80 in)', colors: {}, origin: 'wall'}

export function build(b) {
    const lod = b.lod
    const [roW, roH] = DOOR.ro
    const fx = roW / 2 - SHIM, fh = roH - SHIM // frame outside: in the opening with a shim gap at the sides and top
    const ix = fx - JAMB, headY = fh - JAMB // the frame's inside
    const zb = -T / 2, zf = T / 2

    // frame: two jambs, the head, the threshold (sloped, standing out over the siding), stops on the outside of the slab
    b.box('jamb-l', 'trim', [-fx, SILL_H, zb], [-ix, fh, zf])
    b.box('jamb-r', 'trim', [ix, SILL_H, zb], [fx, fh, zf])
    b.box('head', 'trim', [-ix, headY, zb], [ix, fh, zf])
    b.prismX('threshold', 'aluminium', [[zb, 0], [zf + 20 * MM, 0], [zf + 20 * MM, 6 * MM], [SLAB_FACE + 4 * MM, SILL_H], [zb, SILL_H]], -fx, fx)
    b.contact('jamb-l', 'threshold'); b.contact('jamb-r', 'threshold'); b.contact('head', 'jamb-l', 'x')
    b.box('stop-l', 'trim', [-ix, SILL_H, SLAB_FACE], [-ix + STOP[0], headY, SLAB_FACE + STOP[1]])
    b.box('stop-r', 'trim', [ix - STOP[0], SILL_H, SLAB_FACE], [ix, headY, SLAB_FACE + STOP[1]])
    b.box('stop-h', 'trim', [-ix + STOP[0], headY - STOP[0], SLAB_FACE], [ix - STOP[0], headY, SLAB_FACE + STOP[1]])
    b.contact('stop-l', 'jamb-l', 'x'); b.contact('jamb-r', 'stop-r', 'x'); b.contact('head', 'stop-h')
    // brickmould: the outside casing round the frame, on the siding face
    {
        b.box('brickmould-l', 'trim', [-fx - BRICKMOULD[0], 0, zf], [-fx, fh, zf + BRICKMOULD[1]])
        b.box('brickmould-r', 'trim', [fx, 0, zf], [fx + BRICKMOULD[0], fh, zf + BRICKMOULD[1]])
        b.box('brickmould-h', 'trim', [-fx - BRICKMOULD[0], fh, zf], [fx + BRICKMOULD[0], fh + BRICKMOULD[0], zf + BRICKMOULD[1]])
        b.contact('brickmould-h', 'brickmould-l')
        for (const n of ['brickmould-l', 'brickmould-r', 'brickmould-h']) b.allowOverlap(n, 'threshold', 'box overlap only'), b.touches(n, 'threshold', 'the casing stands on the threshold nose')
    }

    // slab: 36 x 80 x 1 3/4 in, with six raised panels pressed into both faces
    const sx = DOOR.w / 2, sy0 = headY - 3 * MM - DOOR.h, sz0 = SLAB_FACE - DOOR.t
    b.box('slab', 'door-paint', [-sx, sy0, sz0], [sx, sy0 + DOOR.h, SLAB_FACE])
    if (lod < 2) {
        const pw = (DOOR.w - 3 * STILE) / 2
        const rows = [[BOTTOM_RAIL, BOTTOM_RAIL + 331 * MM], [BOTTOM_RAIL + 331 * MM + LOCK_RAIL, DOOR.h - STILE - 305 * MM - FRIEZE], [DOOR.h - STILE - 305 * MM, DOOR.h - STILE]]
        const cuts = []
        rows.forEach(([r0, r1], ri) => [-1, 1].forEach(side => {
            const cx = side * (STILE / 2 + pw / 2), cy = sy0 + (r0 + r1) / 2, w = pw, h = r1 - r0
            const rect = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
            // a tapered cutter: the panel's bevel slopes from the face down to the field
            // (LOD 1: the outside face only; the inside panels are under a few pixels where it takes over)
            for (const [face, dir] of lod === 0 ? [[SLAB_FACE, -1], [sz0, 1]] : [[SLAB_FACE, -1]]) {
                const n = `panel-${ri}-${side}-${dir}`
                const z0 = dir < 0 ? face - PANEL_DEPTH : face - 2 * MM, z1 = dir < 0 ? face + 2 * MM : face + PANEL_DEPTH
                const k = 1 - 2 * 18 * MM / Math.min(w, h) // the field is the panel less an 18 mm bevel each side
                b.run({op: 'sweep', name: n, path: [[cx, cy, z0], [cx, cy, z1]], profile: rect, radii: dir < 0 ? [k, 1.02] : [1.02, k], capEnds: true})
                cuts.push(n)
            }
        }))
        b.cut('slab', cuts)
    }
    b.touches('slab', 'stop-*', 'the slab closes against the stops')

    // hinges on the left jamb (7 in from the top, 11 in from the bottom, one between); knob and deadbolt at the latch
    const hingeX = -ix + 1.6 * MM, hingeZ = sz0 - 6.5 * MM
    if (lod === 0) for (const [i, y] of [[0, sy0 + 11 * IN], [1, sy0 + DOOR.h / 2], [2, sy0 + DOOR.h - 7 * IN]].map(([i, y]) => [i, y])) {
        b.cyl(`hinge-${i}`, 'brass', [hingeX, y - 1.75 * IN, hingeZ], 6.5 * MM, 3.5 * IN, {segments: [12, 8][lod]})
        b.allowOverlap(`hinge-${i}`, 'jamb-l', 'the hinge is mortised into the jamb'); b.allowOverlap(`hinge-${i}`, 'slab', 'and into the slab edge')
    }
    if (lod < 2) {
        const kx = sx - BACKSET, seg = [24, 8][lod]
        const knob = [[0, 0], [32 * MM, 0], [32 * MM, 6 * MM], [10 * MM, 9 * MM], [10 * MM, 40 * MM], [24 * MM, 46 * MM], [28 * MM, 58 * MM], [22 * MM, 68 * MM], [0, 70 * MM]]
        b.lathe('knob-out', 'brass', knob, {axis: 'z', center: [kx, KNOB_Y + sy0 - 0 * MM, SLAB_FACE], segments: seg})
        b.lathe('knob-in', 'brass', knob.map(([r, a]) => [r, -a]), {axis: 'z', center: [kx, KNOB_Y + sy0, sz0], segments: seg})
        b.lathe('deadbolt-out', 'brass', [[0, 0], [16 * MM, 0], [16 * MM, 12 * MM], [12 * MM, 16 * MM], [0, 16 * MM]], {axis: 'z', center: [kx, DEADBOLT_Y + sy0, SLAB_FACE], segments: seg})
        b.lathe('deadbolt-in', 'brass', [[0, 0], [16 * MM, 0], [16 * MM, -10 * MM], [4 * MM, -12 * MM], [4 * MM, -30 * MM], [0, -30 * MM]], {axis: 'z', center: [kx, DEADBOLT_Y + sy0, sz0], segments: seg})
        for (const n of ['knob-out', 'knob-in', 'deadbolt-out', 'deadbolt-in']) { b.attach(n, 'slab'); b.touches(n, 'slab', 'mounted on the slab face') }
    } else b.dropSlot('brass', 'a 57 mm knob is about 3 px at the LOD 2 distance (20 m)')

    // the slab swings inward (-z) on the hinge pins
    b.moves('slab', [hingeX, 0, hingeZ], 'y', [30, 60, 90])

    b.envelope([2 * (fx + BRICKMOULD[0]), fh + BRICKMOULD[0], T + BRICKMOULD[1]], 2 * MM)
    b.landmark('slab 36 in wide', 'slab', 'size', 'x', DOOR.w)
    b.landmark('slab 80 in tall', 'slab', 'size', 'y', DOOR.h)
    b.landmark('slab 1 3/4 in thick', 'slab', 'size', 'z', DOOR.t)
    b.landmark('frame fills the 38 in rough opening less a 3 mm shim', 'jamb-r', 'max', 'x', roW / 2 - SHIM)
    if (lod < 2) b.landmark('knob at 36 in', 'knob-out', 'centre', 'y', sy0 + KNOB_Y, 1 * MM)
    b.budget([4000, 1200, 150][lod])
    return b
}
