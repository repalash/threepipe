/**
 * Example rockets built from the kit: a finned sounding rocket, a two-stage orbital rocket with a hammerhead fairing,
 * a heavy rocket with four radial boosters and a crew capsule, and a small lander on four legs. Proportions follow
 * real launch vehicles in kind (a sounding rocket about 15 diameters long, an orbital rocket about 20) without
 * copying any one of them (SOURCES.md).
 */

import type {Placement} from '../connect'
import {radial} from '../connect'
import {engineLayout} from './engine'
import {legLayout} from './radial'
import {tankLayout, TankParams} from './stack'

const ENGINE = 'kit/rocket/engine', TANK = 'kit/rocket/tank', DECOUPLER = 'kit/rocket/decoupler', NOSE = 'kit/rocket/nose-cone'
const INTERSTAGE = 'kit/rocket/interstage', FAIRING = 'kit/rocket/fairing', CAPSULE = 'kit/rocket/capsule'
const FIN = 'kit/rocket/fin', LEG = 'kit/rocket/landing-leg', BOOSTER = 'kit/rocket/booster'

const on = (parent: string, to = 'stack-top', via = 'stack-bottom') => ({parent, to, via})

/** The `radialAt` that puts a tank's radial ring `y` metres above the tank's bottom (clamped to the straight wall). */
export function radialAtFor(tank: TankParams, y: number): number {
    const lo = tankLayout({...tank, radialAt: 0}).yRadial, hi = tankLayout({...tank, radialAt: 1}).yRadial
    return Math.max(0, Math.min(1, (y - lo) / (hi - lo)))
}

// ---- sounding rocket: one 0.8 m stage, four fins, a payload section and a von Karman nose

const soundingTank: TankParams = {size: '0.8m', length: 7, radial: 4, radialPhase: 45}
const soundingFin = {rootChord: 1.3, tipChord: 0.5, span: 0.65, thickness: 0.05}

export const SOUNDING_ROCKET: Placement[] = [
    {id: 'engine', type: ENGINE, params: {size: '0.8m', expansion: 10}},
    // the fins' trailing edges level with the bottom of the tank
    {id: 'tank', type: TANK, params: {...soundingTank, radialAt: radialAtFor(soundingTank, soundingFin.rootChord / 2)}, attach: on('engine')},
    ...radial({id: 'fin', type: FIN, params: soundingFin, attach: {parent: 'tank', to: 'radial', via: 'root'}}, 4),
    {id: 'decoupler', type: DECOUPLER, params: {size: '0.8m'}, attach: on('tank')},
    {id: 'payload', type: TANK, params: {size: '0.8m', length: 1.4, raceway: false}, attach: on('decoupler')},
    {id: 'nose', type: NOSE, params: {size: '0.8m', shape: 'von-karman', fineness: 3}, attach: on('payload')},
]

// ---- two-stage orbital rocket: 2.4 m stages, an interstage round the vacuum engine, a 3.2 m hammerhead fairing

/** An aft skirt: an interstage hung on an engine's stack-top that covers its mount and chamber, the bell below it. */
export function aftSkirt(id: string, engineId: string, size: string, expansion: number): Placement {
    const E = engineLayout(size, expansion)
    return {id, type: INTERSTAGE, params: {size, height: E.H - 0.7 * E.bellLength}, attach: {parent: engineId, to: 'stack-top', via: 'engine'}}
}

export const TWO_STAGE_ROCKET: Placement[] = [
    {id: 'engine-1', type: ENGINE, params: {size: '2.4m', expansion: 14}},
    aftSkirt('skirt', 'engine-1', '2.4m', 14),
    {id: 'tank-1', type: TANK, params: {size: '2.4m', length: 24}, attach: on('skirt')},
    {id: 'decoupler', type: DECOUPLER, params: {size: '2.4m'}, attach: on('tank-1')},
    {id: 'interstage', type: INTERSTAGE, params: {size: '2.4m'}, attach: on('decoupler')},
    {id: 'engine-2', type: ENGINE, params: {size: '2.4m', expansion: 40}, attach: {parent: 'interstage', to: 'engine', via: 'stack-top'}},
    {id: 'tank-2', type: TANK, params: {size: '2.4m', length: 7}, attach: on('interstage')},
    {id: 'fairing', type: FAIRING, params: {size: '2.4m', bodySize: '3.2m', length: 4, shape: 'von-karman', fineness: 1.4}, attach: on('tank-2')},
]

// ---- heavy rocket: a 3.2 m core with four radial boosters, an adapter to a 2.4 m upper stage, a crew capsule

const heavyCore: TankParams = {size: '3.2m', length: 26, radial: 4, radialPhase: 45}
const heavyBooster = {diameter: 1.4, length: 20, attachAt: 0.45}
const heavyEngine = {size: '3.2m', expansion: 12}
// the boosters' nozzle exits level with the core engine's: the ring at the booster's attach height above the ground
const heavyRing = heavyBooster.attachAt * heavyBooster.length - engineLayout(heavyEngine.size, heavyEngine.expansion).H

export const HEAVY_ROCKET: Placement[] = [
    {id: 'engine-1', type: ENGINE, params: heavyEngine},
    aftSkirt('skirt', 'engine-1', heavyEngine.size, heavyEngine.expansion),
    {id: 'core', type: TANK, params: {...heavyCore, radialAt: radialAtFor(heavyCore, heavyRing)}, attach: on('skirt')},
    ...radial({id: 'booster', type: BOOSTER, params: heavyBooster, attach: {parent: 'core', to: 'radial', via: 'radial-in'}}, 4),
    {id: 'adapter', type: TANK, params: {size: '3.2m', topSize: '2.4m', length: 4.5}, attach: on('core')},
    {id: 'decoupler-1', type: DECOUPLER, params: {size: '2.4m'}, attach: on('adapter')},
    {id: 'interstage', type: INTERSTAGE, params: {size: '2.4m'}, attach: on('decoupler-1')},
    {id: 'engine-2', type: ENGINE, params: {size: '2.4m', expansion: 40}, attach: {parent: 'interstage', to: 'engine', via: 'stack-top'}},
    {id: 'tank-2', type: TANK, params: {size: '2.4m', length: 8}, attach: on('interstage')},
    {id: 'decoupler-2', type: DECOUPLER, params: {size: '2.4m'}, attach: on('tank-2')},
    {id: 'capsule', type: CAPSULE, params: {size: '2.4m', coneAngle: 30}, attach: on('decoupler-2')},
    {id: 'tunnel-cover', type: NOSE, params: {size: '0.8m', shape: 'ogive', fineness: 1.2}, attach: on('capsule')},
]

// ---- lander: a 1.6 m stage on four deployed legs with a capsule on top

const landerTank: TankParams = {size: '1.6m', length: 4, radial: 4, radialPhase: 45}
const landerEngine = {size: '1.6m', expansion: 12}
const landerHinge = 0.95 // above the tank's bottom: room for the legs' damper brackets under the hinges
const hingeY = engineLayout(landerEngine.size, landerEngine.expansion).H + landerHinge
// the legs long enough that the pads stand 0.15 m below the nozzle exit
const legLength = (() => {
    const g = legLayout({length: 1})
    return (hingeY + 0.15) / (Math.cos(g.theta) + g.pad.h)
})()

export const LANDER: Placement[] = [
    {id: 'engine', type: ENGINE, params: landerEngine},
    {id: 'tank', type: TANK, params: {...landerTank, radialAt: radialAtFor(landerTank, landerHinge)}, attach: on('engine')},
    ...radial({id: 'leg', type: LEG, params: {length: legLength, deployed: true}, attach: {parent: 'tank', to: 'radial', via: 'mount'}}, 4),
    {id: 'capsule', type: CAPSULE, params: {size: '1.6m'}, attach: on('tank')},
]
