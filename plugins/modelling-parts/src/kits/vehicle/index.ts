/** The vehicle kit: block-and-snap vehicle parts (kit/vehicle/*) on a 0.25 m grid, and preset builds. See README.md. */
import type {PartDefinition} from '../../types'
import type {Placement} from '../connect'
import {beam, block, plate, wedge} from './blocks'
import {rim, tyre} from './wheel'
import {fork, hubMount, engine, rollBar, seat, steering} from './mech'
import {bonnet, door, light, roof, windscreen} from './body'
import {propeller, wing} from './aero'
import {PRESETS} from './presets'

export {U as VEHICLE_GRID, BLOCK_FACE} from './grid'
export {parseTyre, wheelLayout, measuringRimWidthIn} from './wheel'
export type {TyreSize} from './wheel'
export {naca4} from './aero'

export const VEHICLE_PARTS: PartDefinition<any>[] = [
    block, beam, wedge, plate, tyre, rim, hubMount, fork, seat, steering, engine, rollBar, bonnet, roof, door, windscreen, light, wing, propeller,
]

/** Named example builds of this kit (each a list of placements for `assemble`). */
export const VEHICLE_PRESETS: Record<string, Placement[]> = PRESETS
