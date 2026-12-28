import {POND_AT} from '../field/land.js'
import type {Gives} from '../play/made.js'

// Where in the game each thing stands (game.ts): the approved cottage scene's places (looklab/scene.ts: its x + 1, its z - 3)

export type Place = [x: number, z: number, turn?: number]
/** the first ones; Palash moves them on an item's page (kept with his settings, game.ts) */
export const PLACES: Record<string, Place[]> = {
    // the start: the town centre on the flat of the land, what there is to gather round it
    'town-centre': [[26, 24]], 'tree-grove': [[40, 37]], 'berry-bush': [[7.4, 13.5], [10, 12.1, 1], [9.1, 15.6, 2], [5.7, 11.6, 3], [11.4, 14.4, 4]], 'stone-outcrop': [[41.5, 21.5]],
    'round-bush': [[34.9, 17], [35.4, 23], [35, 31], [16.6, 28.4], [36.8, 26.4, 1], [17, 19, 2]], 'small-tree': [[14, 21.5], [37, 29.4, 1], [15, 33, 2]],
    'villager': [[26, 11]], 'scout': [[11, 9]], 'pond': [POND_AT],
    // the cottage and its garden, as in the approved scene, beside it
    'cottage-plot': [[-7, 29]],
    'cottage': [[8.5, 31]], 'garden-fence': [[8.5, 31]], 'garden-path': [[8.5, 26.2]], 'paved-lane': [[26, 13.8, Math.PI / 2]],
    'washing-line': [[12.1, 27.25]], 'cabbage-bed': [[4.61, 26.46]], 'flower-pot': [[7.55, 28.2], [9.6, 28.15]], 'garden-bench': [[11, 28.05]], 'water-barrel': [[4.52, 29.8]], 'wood-pile': [[13.05, 31.8]],
    'tall-bush': [[11.5, 28.85], [5.5, 28.85, 1], [12.7, 28.7, 2]], 'flowering-bush': [[10, 25.2], [2.8, 29.3, 1], [16.9, 28.6, 2]],
    'wild-flower': [[24, 16.1], [21.2, 16.2, 1], [30.6, 16.1, 2], [35.6, 20, 3], [0.5, 35, 1], [6.5, 39, 2], [16, 16.4, 3], [38, 17, 1]],
    'grass-tuft': [[17.6, 17, 0], [17.7, 21.6, 1], [34.4, 19.6, 2], [34.3, 26.6, 0], [23, 33, 1], [28.6, 33.2, 2], [40, 16, 1], [12, 16, 2]],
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
export const ONE = ['town-centre', 'cottage', 'pond', 'town-hall', 'cottage-plot']
/** nowhere yet by itself, though it is a thing or a place: a stream has to cross the map, and to lower it; the flag and the town hall are parts of the town centre; and the sixteen homes of the library */
export const NOWHERE = [
    // the older game's: they come with building, and with a map that has them
    'family-house', 'farm-field', 'granary', 'sawmill', 'quarry', 'training-yard', 'watchtower', 'town-wall', 'town-gate', 'archery-range', 'forge', 'market', 'stable', 'siege-workshop', 'lantern-spire', 'axe-fighter', 'spear-fighter', 'archer', 'rider', 'battering-ram', 'stone-thrower',
    'stream', 'dune-sand', 'beach-sand', 'rocky-coast', 'ground-cell', 'player-flag', 'town-hall',
    'timber-cottage', 'reed-roundhouse', 'octagonal-watch-lodge', 'clay-hall', 'victorian-villa', 'copper-conservatory', 'mansard-residence', 'queen-anne-turret', 'suburban-house', 'zinc-barrel-house', 'terrace-bungalow', 'terracotta-pavilion', 'solar-house', 'glass-rotunda', 'wave-house', 'sky-garden']
/** the scout's round */
export const ROUND: [x: number, z: number][] = [[11, 8], [6, 21], [17, 38], [29, 40], [46, 29], [44, 15], [31, 9]]
/** what stands round one's own town centre, as it stands round those of the others: turned as their town is */
export const roundEach = (own: Place[], [cx, cz]: Place, others: Place[]): Place[] => others.flatMap(([x, z, turn = 0]) => {
    const c = Math.cos(turn), s = Math.sin(turn)
    return own.map(([a, b, t = 0]) => [x + c * (a - cx) + s * (b - cz), z - s * (a - cx) + c * (b - cz), t + turn] as Place)
})
/** where villagers stroll: before the town centre */
export const YARD = {x: 26, z: 11.5}
