/**
 * window: a double-hung window, 36 x 60 in (kit-set.spec.md 1.3), in the wall panel's window opening (same origin as
 * wall-panel-window). The upper sash is in the outer plane, the lower in the inner plane; the lower one slides up.
 */
import {MM} from '../lib.mjs'
import {T, WINDOW} from '../kit/kit.mjs'

// (chosen) below
const FRAME = 30 * MM, SILL = [40 * MM, 40 * MM] // the frame's members; the sill's height and how far it stands out
const SASH_T = 35 * MM, STILE = 50 * MM, TOP_RAIL = 50 * MM, BOTTOM_RAIL = 70 * MM, MEET = 30 * MM, GLASS = 3 * MM
const CASING = [76 * MM, 19 * MM], STOOL = [40 * MM, 25 * MM], HORN = 10 * MM

// one level: about 300 triangles, where more levels gain nothing (lod.md)
export const meta = {id: 'window', label: 'Double-hung window (36 x 60 in)', colors: {}, origin: 'wall', lods: [0]}

export function build(b) {
    const lod = b.lod
    const ux = WINDOW.w / 2, y0 = WINDOW.sill + (WINDOW.ro[1] - WINDOW.h) / 2, y1 = y0 + WINDOW.h
    const zb = -T / 2, zf = T / 2

    // frame: jambs and head through the wall's depth, a sloped sill that stands out over the siding
    b.box('jamb-l', 'trim', [-ux, y0 + SILL[0], zb], [-ux + FRAME, y1, zf])
    b.box('jamb-r', 'trim', [ux - FRAME, y0 + SILL[0], zb], [ux, y1, zf])
    b.box('head', 'trim', [-ux + FRAME, y1 - FRAME, zb], [ux - FRAME, y1, zf])
    // the sill: in the opening it is the unit's width; outside the wall's face it runs on as horns under the casing
    // (the kit house found horns cut into the wall when they ran through it)
    b.prismX('sill', 'trim', [[zb, y0], [zf, y0], [zf, y0 + SILL[0] - 4 * MM], [zb + 20 * MM, y0 + SILL[0]], [zb, y0 + SILL[0]]], -ux, ux)
    b.prismX('sill-nose', 'trim', [[zf, y0], [zf + SILL[1], y0], [zf + SILL[1], y0 + 12 * MM], [zf, y0 + SILL[0] - 4 * MM]], -ux - CASING[0] - HORN, ux + CASING[0] + HORN)
    b.touches('sill-nose', 'sill', 'one piece with the sill')
    b.contact('jamb-l', 'sill'); b.contact('jamb-r', 'sill'); b.contact('head', 'jamb-l', 'x')
    b.touches('jamb-l', 'sill', 'on the sill'); b.touches('jamb-r', 'sill', 'on the sill')

    // outside casing on the siding face, standing on the sill's horns
    const cy0 = y0 + SILL[0] - 4 * MM
    b.box('casing-l', 'trim', [-ux - CASING[0], cy0, zf], [-ux, y1, zf + CASING[1]])
    b.box('casing-r', 'trim', [ux, cy0, zf], [ux + CASING[0], y1, zf + CASING[1]])
    b.box('casing-h', 'trim', [-ux - CASING[0], y1, zf], [ux + CASING[0], y1 + CASING[0], zf + CASING[1]], {round: lod === 0 ? 2 * MM : 0})
    for (const n of ['casing-l', 'casing-r']) b.touches(n, 'sill-nose', 'the casing stands on the sill\'s horn')
    b.contact('casing-h', 'casing-l')
    // inside: a stool on the sill and casing round the opening on the drywall
    {
        b.box('stool', 'trim', [-ux - CASING[0] + 10 * MM, y0 + SILL[0], zb - STOOL[0]], [ux + CASING[0] - 10 * MM, y0 + SILL[0] + STOOL[1], zb])
        b.touches('stool', 'sill', 'against the sill'); b.touches('stool', 'jamb-*', 'against the jambs')
        b.box('in-casing-l', 'trim', [-ux - 64 * MM, y0 + SILL[0] + STOOL[1], zb - 12 * MM], [-ux, y1, zb])
        b.box('in-casing-r', 'trim', [ux, y0 + SILL[0] + STOOL[1], zb - 12 * MM], [ux + 64 * MM, y1, zb])
        b.box('in-casing-h', 'trim', [-ux - 64 * MM, y1, zb - 12 * MM], [ux + 64 * MM, y1 + 64 * MM, zb])
        b.contact('in-casing-l', 'stool'); b.contact('in-casing-h', 'in-casing-l')
    }

    // two sashes: frame members round a pane of glass; the meeting rails overlap by MEET in height
    const ix = ux - FRAME - 2 * MM, iy0 = y0 + SILL[0], iy1 = y1 - FRAME
    const h = (iy1 - iy0 + MEET) / 2
    const sash = (name, ya, yb, za, zb2, bottom, top) => {
        b.box(name, 'trim', [-ix, ya, za], [ix, yb, zb2])
        const n = `${name}-in`
        b.run({op: 'primitive', type: 'cube', name: n, width: 2 * (ix - STILE), height: yb - ya - bottom - top, depth: (zb2 - za) + 0.02, position: [0, (ya + bottom + yb - top) / 2, (za + zb2) / 2]})
        b.cut(name, [n])
        const g = `${name}-glass`
        b.box(g, 'glass', [-(ix - STILE), ya + bottom, (za + zb2 - GLASS) / 2], [ix - STILE, yb - top, (za + zb2 + GLASS) / 2])
        b.touches(g, name, 'the pane sits in the sash')
        return g
    }
    const zo = zf - 20 * MM - SASH_T, zi = zo - 5 * MM - SASH_T // the outer and inner planes
    sash('sash-upper', iy1 - h, iy1, zo, zo + SASH_T, MEET, TOP_RAIL)
    const gl = sash('sash-lower', iy0, iy0 + h, zi, zi + SASH_T, BOTTOM_RAIL, MEET)
    b.touches('sash-upper', 'head', 'up against the head'); b.touches('sash-upper', 'jamb-*', 'between the jambs')
    b.touches('sash-lower', 'sill', 'down on the sill'); b.touches('sash-lower', 'jamb-*', 'between the jambs')
    // the sash lock on the lower sash's meeting rail
    if (lod < 2) {
        b.box('lock', 'brass', [-30 * MM, iy0 + h, zi + 6 * MM], [30 * MM, iy0 + h + 10 * MM, zi + SASH_T - 6 * MM], {round: lod === 0 ? 2 * MM : 0})
        b.contact('lock', 'sash-lower'); b.attach('lock', 'sash-lower')
    } else b.dropSlot('brass', 'the 60 mm lock is about 3 px at the LOD 2 distance')
    b.attach(gl, 'sash-lower')
    // the lower sash slides up in its plane, to under the head
    b.slides('sash-lower', [0, 1, 0], [0.3, 0.6, 0.7])

    const xs = ux + CASING[0] + HORN
    b.envelope([2 * xs, y1 + CASING[0] - y0, T + SILL[1] + STOOL[0]], 2 * MM)
    b.landmark('unit 36 in wide (frame)', 'jamb-r', 'max', 'x', ux)
    b.landmark('unit 60 in tall (sill to head)', 'head', 'max', 'y', y1)
    b.landmark('sill at 0.9 m (rough opening) + shim', 'sill', 'min', 'y', y0)
    b.landmark('sash 35 mm', 'sash-lower', 'size', 'z', SASH_T)
    b.budget(3000)
    return b
}
