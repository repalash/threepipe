/** The town kit: its parts (kit/town/*) and preset assemblies. Filled in by the town kit work. */
import type {PartDefinition} from '../../types'
import type {Placement} from '../connect'

export const TOWN_PARTS: PartDefinition<any>[] = []

/** Named example builds of this kit (each a list of placements for `assemble`). */
export const TOWN_PRESETS: Record<string, Placement[]> = {}
