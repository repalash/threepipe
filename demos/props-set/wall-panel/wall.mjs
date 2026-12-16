/**
 * wall-panel: a 2 m exterior wall panel of the building kit (kit-set.spec.md 1.1), in three variants: plain, door,
 * window. Layers from outside: lap siding (a sawtooth of courses), the stud wall with sheathing, drywall inside.
 * The opening of a variant is cut through every layer at the rough opening of its product.
 */
import {MM} from '../lib.mjs'
import {PANEL, STOREY, T, SIDING_T, DRYWALL, sidingSection, openingOf} from '../kit/kit.mjs'

export function buildWall(b, variant) {
    const lod = b.lod
    const x0 = -PANEL / 2, x1 = PANEL / 2
    const face = T / 2 - SIDING_T // the sheathing face the siding is nailed to
    b.box('core', 'siding', [x0, 0, -T / 2 + DRYWALL], [x1, STOREY, face])
    b.box('drywall', 'plaster', [x0, 0, -T / 2], [x1, STOREY, -T / 2 + DRYWALL])
    b.prismX('siding', 'siding', sidingSection(face, STOREY, lod), x0, x1)
    b.contact('core', 'drywall', 'z'); b.contact('siding', 'core', 'z')
    const ro = openingOf(variant)
    if (ro) {
        for (const part of ['core', 'drywall', 'siding']) {
            const n = `cut-${part}`
            b.run({op: 'primitive', type: 'cube', name: n, width: ro[2] - ro[0], height: ro[3] - ro[1] + (ro[1] === 0 ? 2 * MM : 0), depth: T + 0.1,
                position: [(ro[0] + ro[2]) / 2, (ro[1] + ro[3]) / 2 - (ro[1] === 0 ? 1 * MM : 0), 0]})
            b.cut(part, [n])
            b.opening(`${variant} rough opening in the ${part}`, part, [ro[0], ro[1], -T / 2], [ro[2], ro[3], T / 2], 'z')
        }
    }
    b.envelope([PANEL, STOREY, T])
    b.landmark('storey 3.0 m', 'core', 'size', 'y', STOREY)
    b.landmark('wall 0.2 m: siding face at +0.1', 'siding', 'max', 'z', T / 2)
    b.landmark('drywall face at -0.1', 'drywall', 'min', 'z', -T / 2)
    b.budget([2500, 400][lod]) // two levels: under 1k triangles at LOD 0 (lod.md)
    b.tile = {step: [PANEL, 0, 0]}
    return b
}
