/**
 * The rocket kit: stack-and-radial parts for a spaceflight-builder game (kit/rocket/*) and preset rockets.
 *
 * Stack parts stand on +y and join through `stack-top` / `stack-bottom` nodes sized by diameter class (0.8m, 1.6m,
 * 2.4m, 3.2m); tanks carry a ring of `radial-out` nodes (`radial-0` ..) that boosters, fins and legs mate through
 * their `radial-in` node (size `radial`), so `radial(placement, n)` puts n copies round a tank.
 */
import type {PartDefinition} from '../../types'
import type {Placement} from '../connect'
import {engine} from './engine'
import {capsule, decoupler, fairing, interstage, noseCone, tank} from './stack'
import {booster, fin, landingLeg} from './radial'
import {HEAVY_ROCKET, LANDER, SOUNDING_ROCKET, TWO_STAGE_ROCKET} from './presets'

export {engine, engineLayout} from './engine'
export {capsule, capsuleLayout, decoupler, fairing, fairingLayout, interstage, interstageHeight, noseCone, tank, tankLayout} from './stack'
export {booster, boosterLayout, fin, landingLeg, legLayout} from './radial'
export {bellLength, nacaHalfThickness, noseRadius, raoAngles, raoNozzle} from './profiles'
export {RADIAL, SIZE_CLASSES} from './shared'
export {radialAtFor} from './presets'

export const ROCKET_PARTS: PartDefinition<any>[] = [tank, engine, booster, decoupler, noseCone, fin, landingLeg, capsule, interstage, fairing]

/** Named example builds of this kit (each a list of placements for `assemble`). */
export const ROCKET_PRESETS: Record<string, Placement[]> = {
    'sounding-rocket': SOUNDING_ROCKET,
    'two-stage': TWO_STAGE_ROCKET,
    'heavy': HEAVY_ROCKET,
    'lander': LANDER,
}
