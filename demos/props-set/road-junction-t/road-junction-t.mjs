/**
 * road-junction-t: a T junction of the roads kit (roads-set.spec.md 1.3): the main road along x (40 m, arms to +-20),
 * the minor road (the stem) on +z to z = 20, kerb returns of R 6.0, dropped kerbs at each arm's crossing point, a
 * give-way line across the stem's entry half, the main road's centre line a warning line through the junction. Origin
 * where the route lines cross (meta.origin 'route'). Variant `4-lane`: a 4-lane main road (20 m corridor), 2-lane stem.
 *
 *     node demos/props-set/run.mjs road-junction-t [--variant 4-lane]
 */
import {MM} from '../lib.mjs'
import {junction, junctionChecks, HALF} from '../roads/junction.mjs'
import {KERB, FW, FORMATION, MARK, fwEnd} from '../roads/kit.mjs'

export const meta = {id: 'road-junction-t', label: 'T junction (2-lane)', ground: false, origin: 'route',
    variants: {'4-lane': {params: {main: 4}}, us: {params: {markings: 'us'}}}}

export function build(b) {
    const P = b.params, mainLanes = P.main ?? 2
    const J = junction(b, {arms: 'T', mainLanes, std: P.markings ?? 'uk', drive: P.drive ?? 'right'})
    junctionChecks(b, J, {arms: 'T'})
    const Cm = J.Tm.C, yTop = KERB.up + (fwEnd(J.Tm) - KERB.w) * FW.fall
    b.envelope([2 * HALF, Math.max(yTop, J.Tm.W / 40 + MARK.up) + FORMATION, HALF + Cm], 2 * MM)
    b.budget([34000 + 6 * 14000, 17000, 6000][b.lod] * (mainLanes === 4 ? 1.1 : 1)) // + six tactile crossings (648 blisters each) // measured: the spec's 9k estimate left out the four layered slabs
    return b
}
