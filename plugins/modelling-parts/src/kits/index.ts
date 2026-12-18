/**
 * Kits: parts that snap together through typed connectors, and the assembler that places them (`connect.ts`).
 * Each kit lives in its own folder and exports its parts and preset assemblies.
 */
import type {PartDefinition} from '../types'
import {ROCKET_PARTS, ROCKET_PRESETS} from './rocket'
import {VEHICLE_PARTS, VEHICLE_PRESETS} from './vehicle'
import {TOWN_PARTS, TOWN_PRESETS} from './town'
import {BRICK_PARTS, BRICK_PRESETS} from './brick'

export * from './connect'
export {ROCKET_PARTS, ROCKET_PRESETS, VEHICLE_PARTS, VEHICLE_PRESETS, TOWN_PARTS, TOWN_PRESETS, BRICK_PARTS, BRICK_PRESETS}

export const KIT_PARTS: PartDefinition<any>[] = [...ROCKET_PARTS, ...VEHICLE_PARTS, ...TOWN_PARTS, ...BRICK_PARTS]
