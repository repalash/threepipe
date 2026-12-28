import {POND_AT} from '../field/land.js'
import type {Gives} from '../play/made.js'

// Where in the game each thing stands (game.ts): the approved cottage scene's places (looklab/scene.ts: its x + 1, its z - 3)

export type Place = [x: number, z: number, turn?: number]
/** the first ones; Palash moves them on an item's page (kept with his settings, game.ts) */
export const PLACES: Record<string, Place[]> = {
    // the start: a small village by a lane and a stream (village.ts has these): the town centre on the square, a cottage's plot on either side
    'town-centre': [[26, 24]], 'cottage-plot': [[2, 20], [50.5, 19.5]],
    // what there is to gather: berries on the bank, stone across the lane, the wood behind the hall
    'berry-bush': [[18, 2], [20.6, 0.6, 1], [19.7, 4.1, 2], [16.3, 0.1, 3], [22, 2.9, 4]], 'stone-outcrop': [[41, 1.2]], 'tree-grove': [[39, 38.5]],
    'round-bush': [[15.4, 10.3], [36.9, 10.4], [-8.4, 9.8], [60.6, 9.2, 1], [30.2, 1.4, 1], [7.6, -0.8, 2]], 'small-tree': [[-10, 14], [62.4, 14.4, 1], [11.6, 34, 2]],
    'flowering-bush': [[12.9, 9.4], [39.4, 9.3, 1], [33.4, -1.6, 2]], 'tall-bush': [[-6.4, 11.2], [58.9, 10.9, 1], [11.6, 3.4, 2]],
    'wild-flower': [[17.9, 10.8], [34.4, 10.9, 1], [21.6, 5.2, 2], [31.2, 5, 3], [-2, 4.8, 1], [52, 3.6, 2], [9.6, 5, 3], [44, 4.4, 1]],
    'washing-line': [[-2.4, 21.5, 1.57]], 'cabbage-bed': [[42, 28.5]], 'flower-pot': [[0.7, 11.4], [3.3, 11.4]], 'garden-bench': [[21.4, 10.9]], 'water-barrel': [[30.6, 11]], 'wood-pile': [[45.2, 25]],
    'grass-tuft': [[17.6, 17, 0], [17.7, 21.6, 1], [34.4, 19.6, 2], [34.3, 26.6, 0], [23, 33, 1], [28.6, 33.2, 2], [40, 16, 1], [12, 16, 2]],
    'villager': [[26, 11]], 'scout': [[13, 6]], 'pond': [POND_AT],
    // (by themselves they are parts: of the plots, of the lane)
    'cottage': [], 'garden-fence': [], 'garden-path': [], 'paved-lane': [],
}
/** those of the field and the light, that are there or not without a thing at a place; and a group, there with its parts */
/** which stands where, the land says (items/forest.ts) */
export const WILD = ['species-bark', 'species-leaf-picture', 'wild-tree', 'oak-tree', 'beech-tree', 'birch-tree', 'maple-tree', 'lime-tree', 'aspen-tree', 'willow-tree', 'pine-tree', 'spruce-tree', 'fir-tree', 'larch-tree', 'rowan-tree', 'hawthorn-tree', 'apple-tree', 'juniper-tree']
export const THERE = new Set([...WILD, 'made-map', 'dry-sand', 'ground', 'map-shape', 'grass-blades', 'sand-soil', 'sand-grains', 'sun-light', 'sky-light', 'camera-view', 'piece-movement', 'holding-movement', 'day-movement', 'year-movement', 'wind-movement', 'field', 'world', 'gablecrown', 'game-rules', 'game-interface'])
/** parts of the game itself, not of its world: the world's own page is without them */
export const OF_GAME = ['town-centre', 'tree-grove', 'berry-bush', 'stone-outcrop', 'villager', 'scout']
/** where these are, the made map says (play/made.ts) */
export const ON_LAND: Record<string, Gives> = {'ore-outcrop': 'ore', 'deer': 'deer'}
/** where to look for one that is not at its own middle: so far from it */
export const LOOK: Record<string, [x: number, z: number]> = {'garden-fence': [-4, -6.4], 'paved-lane': [-2, 0]}
/** they walk about: no places to give them */
export const WALKERS = ['villager', 'scout']
/** one only: the house is one piece, the land holds one pond */
export const ONE = ['town-centre', 'cottage', 'pond', 'town-hall']
/** nowhere yet by itself, though it is a thing or a place: a stream has to cross the map, and to lower it; the flag and the town hall are parts of the town centre; and the sixteen homes of the library */
export const NOWHERE = [
    // (painted in the sandbox)
    'painted-rock', 'painted-thicket',
    // the older game's: they come with building, and with a map that has them
    'family-house', 'farm-field', 'granary', 'sawmill', 'quarry', 'training-yard', 'watchtower', 'town-wall', 'town-gate', 'archery-range', 'forge', 'market', 'stable', 'siege-workshop', 'lantern-spire', 'axe-fighter', 'spear-fighter', 'archer', 'rider', 'battering-ram', 'stone-thrower',
    'stream', 'dune-sand', 'beach-sand', 'rocky-coast', 'ground-cell', 'player-flag', 'town-hall',
    'timber-cottage', 'reed-roundhouse', 'octagonal-watch-lodge', 'clay-hall', 'victorian-villa', 'copper-conservatory', 'mansard-residence', 'queen-anne-turret', 'suburban-house', 'zinc-barrel-house', 'terrace-bungalow', 'terracotta-pavilion', 'solar-house', 'glass-rotunda', 'wave-house', 'sky-garden']
/** the scout's round */
export const ROUND: [x: number, z: number][] = [[12, 6], [11.8, 22], [13, 38], [27, 40], [33, 38.5], [40.2, 24], [40, 6], [26, 4]]
/** what stands round one's own town centre, as it stands round those of the others: turned as their town is */
export const roundEach = (own: Place[], [cx, cz]: Place, others: Place[]): Place[] => others.flatMap(([x, z, turn = 0]) => {
    const c = Math.cos(turn), s = Math.sin(turn)
    return own.map(([a, b, t = 0]) => [x + c * (a - cx) + s * (b - cz), z - s * (a - cx) + c * (b - cz), t + turn] as Place)
})
/** where villagers stroll: before the town centre */
export const YARD = {x: 26, z: 11.5}
