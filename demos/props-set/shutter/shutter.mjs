/**
 * shutter: a louvred shutter pair for the window (kit-set.spec.md 1.4), open flat on the siding beside the window's
 * casing; each leaf is half the window's width and stands from the sill to the head. Same origin as wall-panel-window.
 */
import {MM} from '../lib.mjs'
import {T, WINDOW} from '../kit/kit.mjs'

// (chosen) below; the window's casing (76) and sill (40) are window.mjs's
const CASING = 76 * MM, SILL = 40 * MM, LEAF_T = 28 * MM, STILE = 57 * MM, RAIL = 57 * MM, PITCH = 40 * MM, SLAT = [34 * MM, 6 * MM]

export const meta = {id: 'shutter', label: 'Louvred shutter pair', colors: {trim: '#2f4a3a'}, origin: 'wall', lods: [0]} // one level: the louvres read where a LOD 1 would take over

export function build(b) {
    const lod = b.lod
    const y0 = WINDOW.sill + (WINDOW.ro[1] - WINDOW.h) / 2 + SILL, y1 = y0 - SILL + WINDOW.h
    const w = WINDOW.w / 2, zf = T / 2, zt = zf + LEAF_T
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const leaf = `leaf-${k}`
        const xa = s * (WINDOW.w / 2 + CASING), xb = xa + s * w
        const [x0, x1] = [Math.min(xa, xb), Math.max(xa, xb)]
        // the frame: stiles and three rails, as one piece with two louvre openings
        b.box(leaf, 'trim', [x0, y0, zf], [x1, y1, zt])
        const ym = (y0 + y1) / 2
        const openings = [[y0 + RAIL, ym - RAIL / 2], [ym + RAIL / 2, y1 - RAIL]]
        const cuts = openings.map(([oa, ob], i) => {
            const n = `${leaf}-open${i}`
            b.run({op: 'primitive', type: 'cube', name: n, width: w - 2 * STILE, height: ob - oa, depth: LEAF_T + 0.02, position: [(x0 + x1) / 2, (oa + ob) / 2, (zf + zt) / 2]})
            return n
        })
        b.cut(leaf, cuts)
        // louvres: slats at 45° across each opening (LOD 0); LOD 1: a recessed panel (two levels: under 1k triangles)
        const slats = []
        for (const [i, [oa, ob]] of openings.entries()) {
            if (lod === 0) {
                const n = Math.floor((ob - oa) / PITCH)
                const off = ((ob - oa) - n * PITCH) / 2 + PITCH / 2
                for (let j = 0; j < n; j++) {
                    const name = `${leaf}-slat${i}-${j}`
                    // a slat 1 mm into each stile, fused into the leaf: one mesh per leaf, not 32
                    b.run({op: 'primitive', type: 'cube', name, width: w - 2 * STILE + 2 * MM, height: SLAT[1], depth: SLAT[0], position: [(x0 + x1) / 2, oa + off + j * PITCH, (zf + zt) / 2], rotation: [Math.PI / 4, 0, 0]})
                    slats.push(name)
                }
            } else {
                const name = `${leaf}-panel${i}`
                b.box(name, 'trim', [x0 + STILE, oa, zf + 4 * MM], [x1 - STILE, ob, zt - 4 * MM])
                b.attach(name, leaf); b.touches(name, leaf, 'in the frame')
            }
        }
        // joined, not fused: one mesh a leaf at a quarter of a boolean union's triangles
        if (slats.length) b.run({op: 'join', object: [leaf, ...slats], name: leaf})
        // the leaf closes over the window, turning outward about its hinge at the casing's edge
        b.moves(leaf, [xa, 0, zt], 'y', s < 0 ? [45, 90, 135] : [-45, -90, -135])
    }
    b.envelope([2 * (WINDOW.w / 2 + CASING + w), y1 - y0, LEAF_T], 1 * MM)
    b.landmark('leaf half the window wide', 'leaf-0', 'size', 'x', w)
    b.landmark('leaf from the sill to the head', 'leaf-1', 'size', 'y', y1 - y0)
    b.budget(4000)
    return b
}
