/**
 * curtain-wall: a straight curtain wall of the castle kit, 6 m (medieval-set.spec.md 1.1; variants 3, 9 and 12 m).
 * The wall body (battered outside), stone corbels on the inner face carrying the walk's slab, and the parapet: breasts
 * under the crenels and merlons with arrow loops, alternating low and high. Putlog holes on both faces. Pieces tile
 * along x every `length`; joins fall in the middle of a crenel.
 */
import {MM} from '../lib.mjs'
import {T, WALK, MERLON_H, PITCH, MERLON, CRENEL, PARAPET, BATTER, CORBEL, straightWall} from '../castle/kit.mjs'

export const meta = {id: 'curtain-wall', label: 'Curtain wall (6 m)', origin: 'wall', lods: [0, 1], // under 1k triangles: two levels
    variants: {'3m': {params: {length: 3}}, '9m': {params: {length: 9}}, '12m': {params: {length: 12}}}}

export function build(b) {
    const L = b.params.length ?? 6
    if (L % PITCH) throw new Error(`curtain-wall: length ${L} is not a multiple of the ${PITCH} m crenel pitch`)
    const {body, slab} = straightWall(b, '', -L / 2, L / 2)
    b.tile = {step: [L, 0, 0]}
    b.envelope([L, WALK + MERLON_H, T + BATTER + CORBEL], 1 * MM)
    b.landmark('wall-walk at 7.0 m', slab, 'max', 'y', WALK)
    b.landmark('wall 2.0 m thick above the batter', body, 'min', 'z', -T / 2)
    b.landmark('merlon tops at 9.0 m', 'merlon-0', 'max', 'y', WALK + MERLON_H)
    b.landmark('merlon 2.1 m wide', 'merlon-0', 'size', 'x', MERLON)
    b.landmark('parapet 0.45 m thick', 'merlon-0', 'size', 'z', PARAPET)
    if (L > PITCH) b.landmark('crenel 0.9 m (a full one between pitches)', 'breast-1', 'size', 'x', CRENEL)
    b.landmark('crenel sill 1.0 m over the walk', 'breast-1', 'max', 'y', WALK + 1.0)
    b.landmark('half a crenel at each end (two make 0.9 m at a join)', 'breast-0', 'size', 'x', CRENEL / 2)
    b.landmark('walk 1.85 m wide with the corbels (1.55 on the wall)', slab, 'min', 'z', -T / 2 - CORBEL)
    b.budget([1000, 500][b.lod] * L / 6)
    return b
}
