/**
 * The town kit: a grid town builder. Toggle cells of a 3D grid and the houses assemble themselves: `solveTown` picks
 * every module from a cell's neighbours (wall bays with windows and doors, outer and inner corners, hip, gable and
 * flat roofs, arcades under cells that sit over empty ones, stairs, plinths, balconies, chimneys). Parts: kit/town/*.
 */
import type {PartDefinition} from '../../types'
import type {Placement} from '../connect'
import {TOWN_PART_LIST} from './parts'
import {TOWN_SOLUTIONS} from './presets'

export * from './dims'
export * from './parts'
export * from './solver'
export {TOWN_GRIDS, TOWN_SOLUTIONS} from './presets'

export const TOWN_PARTS: PartDefinition<any>[] = TOWN_PART_LIST

/** Named example builds of this kit (each a list of placements for `assemble`). */
export const TOWN_PRESETS: Record<string, Placement[]> = Object.fromEntries(Object.entries(TOWN_SOLUTIONS).map(([k, s]) => [k, s.placements]))
