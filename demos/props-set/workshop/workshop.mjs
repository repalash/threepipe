/**
 * workshop: a post-frame shop building, 40 x 40 ft, 12 ft eave, 4:12 (farm-set.spec.md 1.2; NRCS PA post-frame spec;
 * farm/postframe.mjs): a 12 x 10 ft sectional door and the kit's walk door in the front gable, two sliding windows in
 * each sidewall. The frame is built with the ridge along x and turned a quarter so the door gable faces +z.
 */
import {MM, IN} from '../lib.mjs'
import {FT} from '../farm/farm.mjs'
import {buildPostFrame, slidingWindow} from '../farm/postframe.mjs'
import * as kitDoor from '../door/door.mjs'
import * as garageDoor from '../garage-door/garage-door.mjs'
import {DOOR} from '../kit/kit.mjs'

const L = 40 * FT, B = 40 * FT, EAVE = 12 * FT, DIAG = 19.4
const OH = {w: 12 * FT, h: 10 * FT} // (chosen) the overhead door
export const meta = {id: 'workshop', label: 'Workshop (post-frame, 40 x 40 ft)', colors: {'steel-paint': '#7d2a22'}, originPart: 'shop/slab',
    poses: [0.3, 0.6, 1].map(o => ({label: `door open ${o}`, params: {open: o}}))}

function shop(b) {
    const y0 = 0.1
    const windows = [-8, 8].flatMap(x => [1, -1].map(sz => ({wall: sz > 0 ? 'side+' : 'side-', kind: 'window', c: x * FT, w: 4 * FT, h: 3 * FT, sill: y0 + 4 * FT, sz})))
    const openings = [{wall: 'end+', kind: 'door', c: 0, w: OH.w, h: OH.h}, {wall: 'end+', kind: 'walk', c: 9 * FT, w: DOOR.ro[0], h: DOOR.ro[1]}, ...windows]
    const g = buildPostFrame(b, {L, B, eave: EAVE, open: false, slab: true, diag: DIAG, openings})
    const T2 = 1.5 * IN
    // the overhead door behind the gable's jamb columns (its z = 0 is the inside face), running back along -x
    b.place(garageDoor, 'door', {rotY: 1, move: [g.xe - g.colEnd[0], g.y0, 0], params: {width: OH.w, height: OH.h, open: b.params.open ?? 0, ceiling: g.Eh - g.y0, place: true}})
    // the kit's walk door: its brickmould on the steel's crest
    b.place(kitDoor, 'walk', {rotY: 1, move: [g.xe + T2 + g.dpt - 0.1, g.y0, 9 * FT]})
    const R = g.R
    R.group('door/*', [g.xe - g.colEnd[0] - OH.h - 0.6, g.y0, -OH.w / 2 - 0.1], [g.xe - g.colEnd[0] + 0.01, g.Eh + 0.01, OH.w / 2 + 0.1])
    R.group('walk/*', [g.xe + T2 + g.dpt - 0.2 - 0.6, g.y0 - 0.01, 9 * FT - DOOR.ro[0] / 2 - 0.06], [g.xe + T2 + g.dpt + 0.04, g.y0 + DOOR.ro[1] + 0.06, 9 * FT + DOOR.ro[0] / 2 + 0.06])
    windows.forEach((o, k) => slidingWindow(b, `win${k}`, o, o.sz, g, R))
    R.t('door/*', 'ecol-*', 'behind the jamb columns'); R.t('door/*', 'open*', 'under the header'); R.t('door/*', 'wall-*', 'behind the steel')
    R.t('door/*', 'girt*', 'behind the girts'); R.t('door/*', 'truss-*', 'hung from the trusses'); R.t('door/*', 'slab', 'on the slab')
    R.t('walk/*', 'open*', 'in its framed opening'); R.t('walk/*', 'wall-*', 'through the steel'); R.t('walk/*', 'girt*', 'through the girts')
    R.t('walk/*', 'skirt-*', 'over the skirt'); R.t('walk/*', 'slab', 'on the slab'); R.t('walk/*', 'ecol-*', 'beside the column')
    R.t('door/*', 'walk/*', 'side by side'); R.t('door/*', 'col-*', 'clear of the corner columns'); R.t('door/*', 'girder-*', 'clear of the girders')
    return g
}

export function build(b) {
    let g
    b.place({meta: {lods: [0, 1, 2]}, build: c => { g = shop(c); return c }}, 'shop', {rotY: -1, params: b.params})
    if (!b.params.open) {
        b.landmark('sidewall columns 8 ft o.c.', 'shop/col-b1', 'centre', 'z', -L / 2 + 8 * FT)
        b.landmark('trusses 4 ft o.c. (the second truss)', 'shop/truss-1-bc', 'centre', 'z', -L / 2 + 1.5 * IN / 2 + (L - 1.5 * IN) / 10)
        b.landmark('eave (bottom chord) 12 ft', 'shop/truss-0-bc', 'min', 'y', EAVE)
        b.landmark('4:12: the top chord at the peak', 'shop/truss-0-tca', 'max', 'y', g.ytc(0) + 5.5 * IN * Math.hypot(1, 1 / 3))
        b.landmark('2 ft overhang: the fascia', 'shop/fascia-a', 'min', 'x', -(B / 2 + 2 * FT + 25 * MM))
        if (b.lod < 2) b.landmark('girts 20 in o.c. over the skirt (the first)', 'shop/girt0-b-0', 'min', 'y', 7.25 * IN + 20 * IN)
        if (b.lod < 2) b.landmark('ag panel: 3/4 in ribs + sheet', 'shop/wall-b', 'size', 'x', g.dpt)
        b.landmark('overhead door 12 ft wide', 'shop/door/section-0', 'size', 'x', OH.w)
    }
    b.budget([30000, 12000, 3000][b.lod])
    return b
}
