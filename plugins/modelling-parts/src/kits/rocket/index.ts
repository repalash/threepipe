/** The rocket kit: its parts (kit/rocket/*) and preset assemblies. Filled in by the rocket kit work. */
import type {PartDefinition} from '../../types'
import type {Placement} from '../connect'

export const ROCKET_PARTS: PartDefinition<any>[] = []

/** Named example builds of this kit (each a list of placements for `assemble`). */
export const ROCKET_PRESETS: Record<string, Placement[]> = {}
