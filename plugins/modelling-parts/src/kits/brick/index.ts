/**
 * The brick kit (kit/brick/*): a generic interlocking stud-brick system on an 8 mm stud pitch - bricks, plates,
 * tiles, slopes, round bricks, the beam family (studded and studless beams, axles, pins, wheels and tyres), windows
 * with panes, doors with frames - and example builds made only of them. Metres. Dimensions and their sources:
 * `dims.ts`, `SOURCES.md`.
 */
import type {PartDefinition} from '../../types'
import type {Placement} from '../connect'
import {brick, plate, round, slope, tile} from './body'
import {axle, beam, beamBrick, pin, tyre, wheel} from './beams'
import {door, doorFrame, pane, window} from './openings'
import {BRICK_PRESET_BUILDS} from './presets'

export * as brickDims from './dims'
export {GridBuild} from './presets'

export const BRICK_PARTS: PartDefinition<any>[] = [brick, plate, tile, slope, round, beamBrick, beam, axle, pin, wheel, tyre, window, pane, doorFrame, door]

/** Named example builds of this kit (each a list of placements for `assemble`). */
export const BRICK_PRESETS: Record<string, Placement[]> = Object.fromEntries(Object.entries(BRICK_PRESET_BUILDS).map(([k, f]) => [k, f()]))
