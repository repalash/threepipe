/** The brick kit: its parts (kit/brick/*) and preset assemblies. Filled in by the brick kit work. */
import type {PartDefinition} from '../../types'
import type {Placement} from '../connect'

export const BRICK_PARTS: PartDefinition<any>[] = []

/** Named example builds of this kit (each a list of placements for `assemble`). */
export const BRICK_PRESETS: Record<string, Placement[]> = {}
