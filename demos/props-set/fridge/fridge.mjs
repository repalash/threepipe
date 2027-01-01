/**
 * fridge: a freestanding fridge-freezer, 600 x 1860 x 660 (interior-set.spec.md 1.6; maker sheet sizes only), freezer
 * at the bottom. An enamel cabinet with two real cavities (40 mm walls): glass shelves on liner ribs above, three clear
 * freezer drawers below; a toe grille (slats in a 40 mm deep opening) under the freezer door; two 60 mm doors with
 * 12 mm edge radii, a rubber gasket round each door's back, door bins on the fridge door, vertical bar handles on the
 * free edge; plastic hinge covers on top. Doors turn 0..120° about the hinge-side front edge. Centred on its footprint
 * (handles included); front +z. Params: `hinge` ('right' default, 'left').
 */
import {MM} from '../lib.mjs'
import {handle} from '../interior/hardware.mjs'
import {restsOn} from '../castle/kit.mjs'

export const meta = {id: 'fridge', label: 'Fridge-freezer (freestanding)', colors: {}}

export const W = 0.6, H = 1.86, D = 0.66
const HANDLE = 35 * MM, DT = 60 * MM, GT = 8 * MM
const ZB = -D / 2, ZDF = D / 2 - HANDLE, ZDB = ZDF - DT, ZC = ZDB - GT // door front, door back, cabinet front
const TOP = 1.85, FEET = 10 * MM, GRILLE = 0.08, SPLIT = 0.88, GAP = 4 * MM

export function build(b) {
    const lod = b.lod, p = b.params, hs = p.hinge === 'left' ? -1 : 1, x = W / 2
    for (const [i, [fx, fz]] of [[-x + 0.04, ZB + 0.05], [x - 0.04, ZB + 0.05], [-x + 0.04, ZC - 0.05], [x - 0.04, ZC - 0.05]].entries()) {
        b.cyl(`foot-${i}`, 'plastic-hdpe', [fx, 0, fz], 20 * MM, FEET, {segments: [12, 8, 6][lod]})
        b.contact('cabinet', `foot-${i}`)
    }
    b.box('cabinet', 'paint-white', [-x, FEET, ZB], [x, TOP, ZC], {round: lod === 0 ? 3 * MM : 0})
    const wall = 40 * MM, fc = [[-x + wall, SPLIT + wall, ZB + 0.05], [x - wall, TOP - wall, ZC + 2 * MM]], zc = [[-x + wall, GRILLE + wall, ZB + 0.05], [x - wall, SPLIT - wall, ZC + 2 * MM]]
    b.box('fridge-cav', null, ...fc); b.box('freezer-cav', null, ...zc)
    const cuts = ['fridge-cav', 'freezer-cav']
    // the toe grille: an opening 40 deep under the freezer door, slats in it (LOD 2: the opening only)
    b.box('grille-cav', null, [-x + 0.02, FEET + 10 * MM, ZC - 0.04], [x - 0.02, GRILLE - 5 * MM, ZC + 2 * MM]); cuts.push('grille-cav')
    b.cut('cabinet', cuts)
    if (lod < 2) for (let k = 0; k < 4; k++) {
        const n = `grille-slat-${k}`, y = FEET + 0.018 + k * 0.012
        b.box(n, 'plastic-hdpe', [-x + 0.02, y, ZC - 0.03], [x - 0.02, y + 4 * MM, ZC - 5 * MM])
        b.touches(n, 'cabinet', 'spans the grille opening wall to wall')
    }
    // the doors: freezer below, fridge above, 4 mm apart; each with its gasket, handle (and bins)
    const doors = [['door-freezer', GRILLE, SPLIT, 0.3], ['door-fridge', SPLIT + GAP, TOP, 0.4]]
    for (const [n, y0, y1, cen] of doors) {
        b.box(n, 'paint-white', [-x, y0, ZDB], [x, y1, ZDF], {round: 12 * MM, roundSegments: 3})
        const kids = []
        const g = `${n}-gasket`
        b.box(g, 'rubber', [-x + 0.012, y0 + 0.012, ZC], [x - 0.012, y1 - 0.012, ZDB])
        b.box(`${g}-in`, null, [-x + 0.032, y0 + 0.032, ZC - 2 * MM], [x - 0.032, y1 - 0.032, ZDB + 2 * MM])
        b.cut(g, [`${g}-in`])
        b.contact(n, g, 'z'); b.contact(g, 'cabinet', 'z'); kids.push(g)
        const hx = -hs * (x - 0.035), hy = n === 'door-fridge' ? y0 + 0.3 : y1 - 0.25
        if (lod < 2) handle(b, `${n}-handle`, 'stainless', {x: hx, y: hy, zf: ZDF, vertical: true, centres: cen, d: 20 * MM})
        else b.box(`${n}-handle`, 'stainless', [hx - 10 * MM, hy - cen / 2 - 0.04, ZDF], [hx + 10 * MM, hy + cen / 2 + 0.04, ZDF + HANDLE])
        b.contact(`${n}-handle`, n, 'z'); kids.push(`${n}-handle`)
        if (n === 'door-fridge' && lod === 0) for (let k = 0; k < 3; k++) { // door bins inside the gasket ring
            const bn = `bin-${k}`, by = y0 + 0.12 + k * 0.3
            b.box(bn, 'glass', [-x + 0.06, by, ZDB - 0.09], [x - 0.06, by + 0.1, ZDB])
            b.box(`${bn}-in`, null, [-x + 0.064, by + 4 * MM, ZDB - 0.086], [x - 0.064, by + 0.12, ZDB - 4 * MM])
            b.cut(bn, [`${bn}-in`]); b.contact(n, bn, 'z'); kids.push(bn)
            b.touches(bn, 'cabinet', 'inside the cavity when shut'); b.touches(bn, g, 'inside the gasket ring')
        }
        b.moves(n, [hs * x, 0, ZDF], 'y', [45, 90, 120].map(a => hs * a))
        for (const k of kids) b.attach(k, n)
        // the hinge side stays within 2 mm of the fridge's side at 90° (it opens beside a tall cabinet)
        b.verify(`${n} at 90°: the door's hinge side within 2 mm of the side (its handle, on the outer face, may stand past it)`, [
            {op: 'duplicate', object: n, name: `__h-${n}`},
            {op: 'transform', object: `__h-${n}`, angle: hs * Math.PI / 2, axis: 'y', pivot: [hs * x, 0, ZDF]},
            {op: 'measure', mode: 'bounds', object: `__h-${n}`},
            {op: 'delete', object: `__h-${n}`},
        ], r => {
            const o = r.at(-2)?.data?.[0], past = hs > 0 ? o.max[0] - x : -x - o.min[0]
            return {got: `${(past / MM).toFixed(1)} mm past the side`, want: '<= 2', ok: past <= 2 * MM}
        })
    }
    b.gapsOver('doors 4 mm apart (> 3.7)', ['door-freezer', 'door-fridge'], 'y', 3.7 * MM)
    b.gapsUnder('doors 4 mm apart (< 4.3)', ['door-freezer', 'door-fridge'], 'y', 4.3 * MM)
    // hinge covers on top at the hinge side
    b.box('hinge-cover', 'plastic-hdpe', hs > 0 ? [x - 0.06, TOP, ZDB - 0.05] : [-x, TOP, ZDB - 0.05], hs > 0 ? [x, H, ZDF] : [-x + 0.06, H, ZDF])
    b.contact('hinge-cover', 'cabinet')
    // inside (LOD 0): ribs on the liner walls, four glass shelves on them; three freezer drawers
    if (lod === 0) {
        for (let k = 0; k < 4; k++) {
            const y = SPLIT + wall + 0.17 + k * 0.17
            for (const [s, rx] of [['l', fc[0][0]], ['r', fc[1][0] - 8 * MM]]) {
                const r = `rib-${k}-${s}`
                b.box(r, 'paint-white', [rx, y - 6 * MM, ZB + 0.06], [rx + 8 * MM, y, ZC - 0.1])
                restsOn(b, r, 'cabinet', [s === 'l' ? -1 : 1, 0, 0])
                b.touches(r, 'cabinet', 'on the cavity wall')
            }
            const sh = `shelf-${k}`
            b.box(sh, 'glass', [fc[0][0] + 5 * MM, y, ZB + 0.06], [fc[1][0] - 5 * MM, y + 5 * MM, ZC - 0.1])
            b.contact(sh, `rib-${k}-l`); b.contact(sh, `rib-${k}-r`); b.touches(sh, 'cabinet', 'inside the cavity')
        }
        let y = zc[0][1]
        for (const [k, h] of [0.2, 0.2, 0.24].entries()) {
            const dn = `drawer-${k}`
            b.box(dn, 'glass', [zc[0][0] + 5 * MM, y, ZB + 0.06], [zc[1][0] - 5 * MM, y + h, ZC - 5 * MM])
            b.box(`${dn}-in`, null, [zc[0][0] + 8 * MM, y + 3 * MM, ZB + 0.063], [zc[1][0] - 8 * MM, y + h + 0.02, ZC - 8 * MM])
            b.cut(dn, [`${dn}-in`])
            if (k === 0) restsOn(b, dn, 'cabinet'); else b.contact(dn, `drawer-${k - 1}`)
            b.touches(dn, 'cabinet', 'inside the cavity')
            y += h
        }
    } else b.dropSlot('glass', 'the shelves, bins and drawers are inside the closed doors')
    b.envelope([W, H, D])
    b.landmark('1860 high', 'hinge-cover', 'max', 'y', H)
    b.landmark('600 wide', 'cabinet', 'size', 'x', W)
    b.landmark('door front 625 from the back (+35 handle)', 'door-fridge', 'max', 'z', ZDF)
    b.budget([8000, 2500, 800][lod])
    return b
}
