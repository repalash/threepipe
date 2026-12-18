/**
 * tractor-shed: a post-frame machine shed, 40 x 48 ft, 16 ft eave, 4:12, its front sidewall open (farm-set.spec.md 1.2;
 * NRCS PA post-frame spec, open-sidewall designs: 4-ply 2x8 columns 8 ft o.c. with a roof girder; farm/postframe.mjs).
 * A gravel floor (no slab). The closed variant (sliding steel doors on the front) is not built yet.
 */
import {MM, IN} from '../lib.mjs'
import {FT} from '../farm/farm.mjs'
import {buildPostFrame} from '../farm/postframe.mjs'

const L = 48 * FT, B = 40 * FT, EAVE = 16 * FT, DIAG = 21.4
export const meta = {id: 'tractor-shed', label: 'Machine shed (post-frame, 40 x 48 ft, open front)', colors: {'steel-paint': '#c9ccc4'}}

export function build(b) {
    const g = buildPostFrame(b, {L, B, eave: EAVE, open: true, slab: false, diag: DIAG})
    b.landmark('open sidewall: 4-ply 2x8 columns (6 in)', 'col-f1', 'size', 'x', 6 * IN)
    b.landmark('sidewall columns 8 ft o.c.', 'col-f1', 'centre', 'x', -L / 2 + 8 * FT)
    b.landmark('eave (bottom chord) 16 ft', 'truss-0-bc', 'min', 'y', EAVE)
    b.landmark('4:12: the top chord at the peak', 'truss-0-tca', 'max', 'y', g.ytc(0) + 5.5 * IN * Math.hypot(1, 1 / 3))
    b.landmark('the roof girder on the open side: its top at the eave', 'girder-f', 'max', 'y', EAVE)
    b.landmark('2 ft overhang: the fascia', 'fascia-a', 'max', 'z', B / 2 + 2 * FT + 25 * MM)
    if (b.lod < 2) b.landmark('ag panel: 3/4 in ribs + sheet', 'wall-b', 'size', 'z', g.dpt)
    b.budget([20000, 8000, 2000][b.lod])
    return b
}
