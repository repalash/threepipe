/**
 * road-junction-cross: a crossroads of the roads kit (roads-set.spec.md 1.4): the main road along x and the minor road
 * along z, both 2-lane, 40 x 40 m (arms to +-20), kerb returns of R 6.0 at the four corners, dropped kerbs on all four
 * arms, give-way lines on both minor arms, the main road's centre line a warning line through. Origin where the route
 * lines cross.
 *
 *     node demos/props-set/run.mjs road-junction-cross
 */
import {MM} from '../lib.mjs'
import {junction, junctionChecks, HALF} from '../roads/junction.mjs'
import {KERB, FW, FORMATION, fwEnd} from '../roads/kit.mjs'

export const meta = {id: 'road-junction-cross', label: 'Crossroads (2-lane)', ground: false, origin: 'route', variants: {us: {params: {markings: 'us'}}}}

export function build(b) {
    const P = b.params
    const J = junction(b, {arms: 'X', mainLanes: 2, std: P.markings ?? 'uk', drive: P.drive ?? 'right'})
    junctionChecks(b, J, {arms: 'X'})
    b.envelope([2 * HALF, KERB.up + (fwEnd(J.Tm) - KERB.w) * FW.fall + FORMATION, 2 * HALF], 2 * MM)
    b.budget([56000 + 8 * 14000, 27000, 9000][b.lod]) // + eight tactile crossings (648 blisters each) // measured: the spec's 12k estimate left out the four layered slabs
    return b
}
