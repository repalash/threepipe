/**
 * The kitchen kit's rules (interior-set.spec.md 0.3): the EU 600 module, a 150 plinth, a 720 carcass 560 deep, a
 * 38 mm worktop at 908, wall cabinets 350 deep from 1446 to 2166, tall cabinets to 2166. The run frame: x centred on a
 * piece, z = 0 the wall face (the carcass back), y = 0 the floor.
 */
import {MM} from '../lib.mjs'

export const PLINTH = 150 * MM // Nobilia default plinth
export const CH = 720 * MM // base carcass height
export const CD = 560 * MM // carcass depth (Nobilia 561, rounded)
export const T = 18 * MM // carcass board (chosen)
export const FT = 19 * MM // front (Nobilia 19)
export const OFF = 2 * MM // fronts stand 2 mm proud on bumpers (Nobilia)
export const GAP = 3 * MM // between fronts (Blum Process 32)
export const EDGE = 1.5 * MM // at each outer edge
export const TOP_T = 38 * MM, TOP_D = 600 * MM // worktop
export const CARCASS_TOP = PLINTH + CH // 870
export const TOP_Y = CARCASS_TOP + TOP_T // 908
export const FRONT_Z = CD + OFF + FT // 581: the fronts' front face
export const WALL_D = 350 * MM, WALL_Y0 = 1446 * MM, WALL_Y1 = 2166 * MM, TALL_Y1 = 2166 * MM
export const PLINTH_SET = 50 * MM, PLINTH_T = 13 * MM // plinth board 50 behind the fronts (chosen)
export const RAIL = 100 * MM // base cabinet top rails (chosen)
export const BACK = {t: 3 * MM, groove: 4 * MM, set: 16 * MM} // HDF back in a groove 16 from the rear edge (chosen)

/** the base cabinet's front heights in a 720 carcass: one door, or three drawers from the top (chosen) */
export const DOOR_H = CH - GAP // 717
export const DRAWERS_H = [141 * MM, 285 * MM, 285 * MM]

/** hinges per door by its height (chosen; Blum's chart not read) */
export const hingeCount = h => h <= 0.9 ? 2 : h <= 1.6 ? 3 : h <= 2.0 ? 4 : 5
