/**
 * bookshelf: a bookcase, 800 x 2020 x 280 (interior-set.spec.md 1.12; maker size only). An 18 mm case: full-height
 * sides, a top between them, a bottom over a 60 mm kick set back 20, an HDF back nailed into a 3 mm rebate, a fixed
 * shelf at 1010 and four adjustable shelves on pins (two in each half), the system holes on the 32 mm grid (LOD 0).
 * Empty: books are a later prop. Origin: the floor at the centre of the footprint; front +z.
 * Params: `width` (0.4, 0.8), `height` (1.06, 2.02).
 */
import {MM} from '../lib.mjs'
import {T} from '../interior/kitchen.mjs'
import {carcass, shelf, fixedShelf} from '../interior/case.mjs'

export const meta = {id: 'bookshelf', label: 'Bookcase', colors: {}}

export function build(b) {
    const lod = b.lod, p = b.params
    const W = p.width ?? 0.8, H = p.height ?? 2.02, D = 0.28, KICK = 0.06
    const c = carcass(b, {W, D, ys0: 0, ys1: H, yBottom: KICK, top: 'panel', lod, holes: true, back: {t: 3 * MM, groove: 9 * MM, set: 0}})
    b.box('kick', 'melamine', [c.xi0, 0, D - 0.02 - T], [c.xi1, KICK, D - 0.02])
    b.contact('kick', 'side-l', 'x'); b.contact('side-r', 'kick', 'x'); b.contact('bottom', 'kick')
    const near = y => c.holeK.reduce((a, k) => Math.abs(c.holeY(k) - y) < Math.abs(c.holeY(a) - y) ? k : a)
    const halves = H > 1.5
    const fy = H / 2 - T / 2
    if (halves) {
        fixedShelf(b, c, 'shelf-fixed', fy)
        c.skipHole = (side, y) => y > fy - 4 * MM && y < fy + T + 4 * MM
        b.landmark('fixed shelf at 1010', 'shelf-fixed', 'centre', 'y', H / 2)
    }
    const spans = halves ? [[c.yb, fy], [fy + T, c.yt]] : [[c.yb, c.yt]]
    let k = 0
    for (const [a, z] of spans) for (const f of [1 / 3, 2 / 3]) shelf(b, c, `shelf-${k++}`, near(a + (z - a) * f))
    c.finish()
    if (lod > 0) b.dropSlot('steel-galv', 'the shelf pins (5 mm) under the shelves: under a pixel at 6.6 m')
    b.shift([0, 0, -D / 2])
    b.envelope([W, H, D])
    b.landmark('kick set back 20', 'kick', 'max', 'z', D / 2 - 0.02)
    b.budget([14000, 1500, 500][lod])
    return b
}
