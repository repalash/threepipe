/**
 * coffee-table: a coffee table, 1050 x 500, 420 high (interior-set.spec.md 1.11; LHDG living schedule), variant
 * `glass`. A 25 mm top (or a 10 mm glass top) on four 50 mm square legs and 20 x 60 aprons; an 18 mm lower shelf
 * at 150 between the legs on four cleats. Under 1k triangles: two levels. Origin: the floor at the centre; front +z.
 */
import {MM} from '../lib.mjs'

export const meta = {id: 'coffee-table', label: 'Coffee table', lods: [0, 1], colors: {}, variants: {glass: {params: {glass: true}}}}

export function build(b) {
    const lod = b.lod, glass = !!b.params.glass
    const L = 1.05, Wd = 0.5, H = 0.42, TT = glass ? 10 * MM : 25 * MM, LW = 50 * MM, IN = 20 * MM, AT = 20 * MM, AH = 60 * MM
    const yT = H - TT, yA = yT - AH, X = L / 2 - IN, Z = Wd / 2 - IN, SY = 0.15, ST = 18 * MM
    const r = lod === 0 ? 2 * MM : 0
    if (glass) {
        b.part('top', 'glass', 'glazing/pane', {width: L, height: Wd, thickness: 10}, {position: [0, yT + TT / 2, Wd / 2], rotation: [-Math.PI / 2, 0, 0]})
        b.landmark('glass top 10 mm', 'top', 'size', 'y', TT, 0.05 * MM)
    } else b.box('top', 'wood-finish', [-L / 2, yT, -Wd / 2], [L / 2, H, Wd / 2], {round: 3 * MM, roundSegments: 2})
    const legs = []
    for (const [i, [sx, sz]] of [[-1, -1], [1, -1], [-1, 1], [1, 1]].entries()) {
        const n = `leg-${i}`, x0 = Math.min(sx * X, sx * (X - LW)), z0 = Math.min(sz * Z, sz * (Z - LW))
        b.box(n, 'wood-finish', [x0, 0, z0], [x0 + LW, yT, z0 + LW], {round: r})
        b.contact('top', n)
        legs.push(n)
        // a cleat on the leg's inner face (x) under the shelf's corner
        const c = `cleat-${i}`, cx = sx > 0 ? X - LW : -(X - LW)
        b.box(c, 'wood-finish', [Math.min(cx, cx - sx * 30 * MM), SY - 20 * MM, z0], [Math.max(cx, cx - sx * 30 * MM), SY, z0 + LW])
        if (sx > 0) b.contact(n, c, 'x'); else b.contact(c, n, 'x')
    }
    for (const s of [-1, 1]) { // aprons, flush with the legs' outer faces
        const ax = `apron-x${s > 0 ? 'f' : 'b'}`, az = `apron-z${s > 0 ? 'r' : 'l'}`
        b.box(ax, 'wood-finish', [-(X - LW), yA, Math.min(s * Z, s * (Z - AT))], [X - LW, yT, Math.max(s * Z, s * (Z - AT))], {round: r})
        b.box(az, 'wood-finish', [Math.min(s * X, s * (X - AT)), yA, -(Z - LW)], [Math.max(s * X, s * (X - AT)), yT, Z - LW], {round: r})
        b.contact('top', ax); b.contact('top', az)
        b.contact(ax, legs[s > 0 ? 2 : 0], 'x'); b.contact(legs[s > 0 ? 3 : 1], ax, 'x')
        b.contact(az, legs[s > 0 ? 1 : 0], 'z'); b.contact(legs[s > 0 ? 3 : 2], az, 'z')
    }
    // the lower shelf between the legs' inner faces, on the cleats
    b.box('shelf', 'wood-finish', [-(X - LW), SY, -Z], [X - LW, SY + ST, Z], {round: r})
    for (let i = 0; i < 4; i++) b.contact('shelf', `cleat-${i}`)
    b.contact('shelf', 'leg-0', 'x'); b.contact('leg-1', 'shelf', 'x')
    b.envelope([L, H, Wd])
    b.landmark('top at 420', 'top', 'max', 'y', H)
    b.landmark('shelf top at 168', 'shelf', 'max', 'y', SY + ST)
    b.budget([1000, 400][lod])
    return b
}
