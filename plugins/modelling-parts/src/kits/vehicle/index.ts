/** The vehicle kit: its parts (kit/vehicle/*) and preset assemblies. Filled in by the vehicle kit work. */
import type {PartDefinition} from '../../types'
import type {Placement} from '../connect'

export const VEHICLE_PARTS: PartDefinition<any>[] = []

/** Named example builds of this kit (each a list of placements for `assemble`). */
export const VEHICLE_PRESETS: Record<string, Placement[]> = {}
