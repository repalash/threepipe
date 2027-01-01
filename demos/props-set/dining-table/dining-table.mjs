/**
 * dining-table: a four-seat table, 1200 x 800, 750 high (interior-set.spec.md 1.8; LHDG schedule), variant
 * `six-seat` (1500). A 28 mm top glued from three boards (0.5 mm glue lines, LOD 0) with 3 mm rounded edges, fixed to
 * the aprons with wooden buttons; four 70 mm legs tapering to 45 on their inner faces below the aprons, 40 in from the
 * top's edges; aprons 22 x 75 tenoned into the legs, set 15 back from the legs' outer faces; steel corner brackets;
 * plastic glides. Knee room checked by probes. Origin: the floor at the centre; front +z.
 */
import {MM} from '../lib.mjs'
import {hexa, cornerLeg} from '../interior/wood.mjs'
import {probe, finishProbes} from '../castle/kit.mjs'

export const meta = {id: 'dining-table', label: 'Dining table (four seats)', colors: {}, variants: {'six-seat': {params: {length: 1.5}}}}

export function build(b) {
    const lod = b.lod, p = b.params
    const L = p.length ?? 1.2, Wd = p.width ?? 0.8, H = p.height ?? 0.75
    const TT = 28 * MM, AH = 75 * MM, AT = 22 * MM, AS = 15 * MM, LW = 70 * MM, LF = 45 * MM, IN = 40 * MM
    const yTop = H - TT, yA = yTop - AH, GL = 12 * MM // glide height (d 40)
    const X = L / 2 - IN, Z = Wd / 2 - IN
    b.box('top', 'wood-finish', [-L / 2, yTop, -Wd / 2], [L / 2, H, Wd / 2], {round: 3 * MM, roundSegments: 2})
    if (lod === 0) { // glue lines between three boards
        const g = []
        for (const z of [-Wd / 6, Wd / 6]) { const n = `glue-${g.length}`; b.box(n, null, [-L / 2 - 2 * MM, H - 0.5 * MM, z - 0.25 * MM], [L / 2 + 2 * MM, H + 2 * MM, z + 0.25 * MM]); g.push(n) }
        b.cut('top', g)
    }
    const legs = []
    for (const [i, [sx, sz]] of [[-1, -1], [1, -1], [-1, 1], [1, 1]].entries()) {
        const n = `leg-${i}`
        cornerLeg(b, n, 'wood-finish', {X, Z, sx, sz, y0: GL, yb: yA, y1: yTop, w0: LW, w1: LF})
        b.contact('top', n)
        const c = [sx * (X - LF / 2), 0, sz * (Z - LF / 2)]
        if (lod < 2) b.part(`glide-${i}`, 'plastic-hdpe', 'furniture/foot', {type: 'glide', d: 40 * MM}, {position: c})
        else b.cyl(`glide-${i}`, 'plastic-hdpe', c, 20 * MM, GL, {segments: 6})
        b.contact(n, `glide-${i}`)
        legs.push(n)
    }
    // aprons: long ones along x between the legs, short ones along z; outer faces 15 behind the legs' outer faces
    const az = Z - AS, ax = X - AS
    for (const s of [-1, 1]) {
        const n = `apron-x${s > 0 ? 'f' : 'b'}`, z0 = Math.min(s * az, s * (az - AT)), z1 = Math.max(s * az, s * (az - AT))
        b.box(n, 'wood-finish', [-(X - LW), yA, z0], [X - LW, yTop, z1], {round: lod === 0 ? 1 * MM : 0})
        b.contact('top', n); b.contact(n, legs[s > 0 ? 2 : 0], 'x'); b.contact(legs[s > 0 ? 3 : 1], n, 'x')
        const m = `apron-z${s > 0 ? 'r' : 'l'}`, x0 = Math.min(s * ax, s * (ax - AT)), x1 = Math.max(s * ax, s * (ax - AT))
        b.box(m, 'wood-finish', [x0, yA, -(Z - LW)], [x1, yTop, Z - LW], {round: lod === 0 ? 1 * MM : 0})
        b.contact('top', m); b.contact(m, legs[s > 0 ? 1 : 0], 'z'); b.contact(legs[s > 0 ? 3 : 2], m, 'z')
    }
    if (lod === 0) {
        // corner brackets: a 4 mm steel plate across each inside corner, its ends on the aprons' inner faces
        const zi = az - AT, xi = ax - AT, e = 0.08, t = 4 * MM * Math.SQRT2
        for (const [i, [sx, sz]] of [[-1, -1], [1, -1], [-1, 1], [1, 1]].entries()) {
            const n = `bracket-${i}`, P = [[sx * (xi - e), sz * zi], [sx * (xi - e + t), sz * zi], [sx * xi, sz * (zi - e + t)], [sx * xi, sz * (zi - e)]]
            b.prismY(n, 'steel-dark', P, yA + 0.015, yTop - 0.02)
            b.touches(n, `apron-x${sz > 0 ? 'f' : 'b'}`, 'screwed to the apron\'s inner face')
            b.touches(n, `apron-z${sx > 0 ? 'r' : 'l'}`, 'screwed to the apron\'s inner face')
            b.touches(n, `leg-${i}`, 'across the corner, clear of the leg inside it')
        }
        // wooden buttons: two on each long apron, one on each short, under the top
        const btn = []
        for (const s of [-1, 1]) {
            for (const x of [-L / 5, L / 5]) btn.push([`button-x${s}-${x > 0 ? 'r' : 'l'}`, [x - 20 * MM, yTop - 20 * MM, s > 0 ? zi - 25 * MM : -zi], [x + 20 * MM, yTop, s > 0 ? zi : -zi + 25 * MM], `apron-x${s > 0 ? 'f' : 'b'}`, 'z', s])
            btn.push([`button-z${s}`, [s > 0 ? xi - 25 * MM : -xi, yTop - 20 * MM, -20 * MM], [s > 0 ? xi : -xi + 25 * MM, yTop, 20 * MM], `apron-z${s > 0 ? 'r' : 'l'}`, 'x', s])
        }
        for (const [n, mn, mx, ap, ax2, s] of btn) {
            b.box(n, 'wood-finish', mn, mx)
            b.contact('top', n)
            if (s > 0) b.contact(ap, n, ax2); else b.contact(n, ap, ax2)
        }
    } else b.dropSlot('steel-dark', 'the corner brackets are under the top, inside the aprons')
    // knee room: two diners on each long side, 610 wide, 457 deep, floor to the apron underside, inside the legs
    for (const s of [-1, 1]) for (const [x0, x1] of [[-(X - LW), -(X - LW) + 0.61], [X - LW - 0.61, X - LW]])
        probe(b, `knee room ${s > 0 ? 'front' : 'back'} ${x0 < 0 ? 'left' : 'right'}: 610 x 457 clear to the apron`, [x0, 0.001, s > 0 ? Wd / 2 - 0.457 : -Wd / 2], [x1, yA - 0.001, s > 0 ? Wd / 2 : -Wd / 2 + 0.457], {names: b.checks.closed.filter(n => !n.startsWith('glide'))})
    finishProbes(b)
    b.envelope([L, H, Wd])
    b.landmark('top at 750', 'top', 'max', 'y', H)
    b.landmark('apron underside at 647 (>= 641 thigh clearance)', 'apron-xf', 'min', 'y', H - TT - AH)
    b.budget([3000, 800, 300][lod])
    return b
}
