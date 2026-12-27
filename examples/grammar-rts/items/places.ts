import {POND_AT} from '../field/land.js'

// Where in the game each thing stands (game.ts): the approved cottage scene's places (looklab/scene.ts: its x + 1, its z - 3)

export type Place = [x: number, z: number, turn?: number]
/** the first ones; Palash moves them on an item's page (kept with his settings, game.ts) */
export const PLACES: Record<string, Place[]> = {
    'cottage': [[26, 22]], 'garden-fence': [[26, 22]], 'garden-path': [[26, 17.2]], 'paved-lane': [[26, 13.8]],
    'washing-line': [[29.6, 18.25]], 'cabbage-bed': [[22.11, 17.46]], 'flower-pot': [[25.05, 19.2], [27.1, 19.15]], 'garden-bench': [[28.5, 19.05]], 'water-barrel': [[22.02, 20.8]], 'wood-pile': [[30.55, 22.8]],
    'round-bush': [[31.6, 17], [30.9, 21.2], [31.2, 24.4], [20.4, 23.4], [36.4, 26, 1], [13.6, 17.4, 2]], 'tall-bush': [[29, 19.85], [23, 19.85, 1], [30.2, 19.7, 2]], 'flowering-bush': [[27.5, 16.2], [20.3, 20.3, 1], [34.4, 19.6, 2]],
    'small-tree': [[16.9, 20.4], [37, 29, 1], [14, 31, 2]], 'wild-flower': [[24, 16.1], [21.2, 16.2, 1], [30.6, 16.1, 2], [34, 23, 3], [18, 26, 1], [24, 30, 2], [16, 16.4, 3], [38, 17, 1]],
    'grass-tuft': [[19.6, 17, 0], [19.7, 21.6, 1], [32.4, 19.6, 2], [32.3, 26.6, 0], [23, 28.8, 1], [28.6, 28.7, 2], [40, 16, 1], [12, 16, 2]],
    'villager': [[26, 8]], 'scout': [[11, 9]], 'pond': [POND_AT],
}
/** those of the field and the light, that are there or not without a thing at a place; and a group, there with its parts */
export const THERE = new Set(['ground', 'map-shape', 'grass-blades', 'sand-soil', 'sand-grains', 'sun-light', 'sky-light', 'camera-view', 'field', 'world', 'gablecrown', 'cottage-with-garden'])
/** parts of the game itself, not of its world: the world's own page is without them */
export const OF_GAME = ['cottage', 'villager', 'scout']
/** where to look for one that is not at its own middle: so far from it */
export const LOOK: Record<string, [x: number, z: number]> = {'garden-fence': [-4, -6.4], 'paved-lane': [-2, 0]}
/** they walk about: no places to give them */
export const WALKERS = ['villager', 'scout']
/** one only: the house is one piece, the land holds one pond */
export const ONE = ['cottage', 'pond']
/** nowhere yet, though it is a thing or a place: a stream has to cross the map, and to lower it */
export const NOWHERE = ['stream', 'ground-cell']
