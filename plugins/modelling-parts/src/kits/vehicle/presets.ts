/**
 * Preset builds of the vehicle kit: a dune buggy, a small pickup truck and a high-wing light plane, each built only
 * from kit parts and every part snapped on through a connector (`assemble`). Forward is +z, up +y. The root part is
 * posed so the tyres stand on y = 0.
 */

import type {Placement} from '../connect'
import {U} from './grid'
import {parseTyre} from './wheel'

const K = 'kit/vehicle/'

interface WheelOpts {size: string, tread: 'road' | 'block' | 'smooth', style: 'spoke' | 'disc', spokes?: number, reach?: number, drop?: number, suspension?: 'coil' | 'rigid'}

/** A hub mount on a side face cell, its rim and tyre. */
function wheel(id: string, parent: string, face: string, o: WheelOpts): Placement[] {
    return [
        {id: `hub-${id}`, type: K + 'hub-mount', params: {reach: o.reach ?? 0.12, drop: o.drop ?? 0, suspension: o.suspension ?? 'coil'}, attach: {parent, to: face, via: 'mount'}},
        {id: `rim-${id}`, type: K + 'rim', params: {size: o.size, style: o.style, ...(o.spokes ? {spokes: o.spokes} : {})}, attach: {parent: `hub-${id}`, to: 'axle', via: 'hub'}},
        {id: `tyre-${id}`, type: K + 'tyre', params: {size: o.size, tread: o.tread}, attach: {parent: `rim-${id}`, to: 'tyre', via: 'rim'}},
    ]
}

/** Four wheels on the side faces of `parent`, bottom row, at z cells `rear` and `front`. */
const fourWheels = (parent: string, rear: number, front: number, o: WheelOpts, rearOpts: Partial<WheelOpts> = {}) => [
    ...wheel('fl', parent, `nx-0-${front}`, o), ...wheel('fr', parent, `px-0-${front}`, o),
    ...wheel('rl', parent, `nx-0-${rear}`, {...o, ...rearOpts}), ...wheel('rr', parent, `px-0-${rear}`, {...o, ...rearOpts}),
]

const on = (parent: string, to: string, via = 'ny-0-0', roll?: number) => ({parent, to, via, ...(roll === undefined ? {} : {roll})})

// ---- dune buggy: an open frame, rear engine, roll hoop, off-road tyres on coil-overs

const BUGGY_TYRE = '31x10.50R15'
const buggyRoot = parseTyre(BUGGY_TYRE).diameter / 2 - U / 2 // hub drop 0: the wheel centre is the side cell's centre

export const buggy: Placement[] = [
    {id: 'frame', type: K + 'block', params: {w: 4, h: 1, d: 11}, position: [0, buggyRoot, 0]},
    ...fourWheels('frame', 1, 9, {size: BUGGY_TYRE, tread: 'block', style: 'spoke', spokes: 6}),
    {id: 'skid', type: K + 'plate', params: {w: 4, d: 3}, attach: on('frame', 'ny-0-8', 'py-0-0')},
    {id: 'nose', type: K + 'wedge', params: {w: 4, h: 1, d: 2}, attach: on('frame', 'py-0-9')},
    {id: 'engine', type: K + 'engine', params: {cylinders: 4, d: 3}, attach: on('frame', 'py-1-0')},
    {id: 'roll-bar', type: K + 'roll-bar', params: {w: 4, height: 1.0}, attach: on('frame', 'py-0-3')},
    {id: 'seat', type: K + 'seat', attach: on('frame', 'py-1-4')},
    {id: 'sill-l', type: K + 'beam', params: {length: 4}, attach: on('frame', 'py-0-4')},
    {id: 'sill-r', type: K + 'beam', params: {length: 4}, attach: on('frame', 'py-3-4')},
    {id: 'steering', type: K + 'steering-wheel', params: {cells: 2}, attach: on('frame', 'py-1-8')},
    {id: 'head-l', type: K + 'light', params: {shape: 'round', size: 0.16}, attach: on('frame', 'pz-0-0', 'nz-0-0')},
    {id: 'head-r', type: K + 'light', params: {shape: 'round', size: 0.16}, attach: on('frame', 'pz-3-0', 'nz-0-0')},
    {id: 'tail-l', type: K + 'light', params: {shape: 'rect', size: 0.14}, attach: on('frame', 'nz-0-0', 'nz-0-0')},
    {id: 'tail-r', type: K + 'light', params: {shape: 'rect', size: 0.14}, attach: on('frame', 'nz-3-0', 'nz-0-0')},
]

// ---- pickup truck: engine bay under a bonnet, a cab with doors, windscreen and roof, a load bed

const TRUCK_TYRE = 'LT235/75R15'
const truckRoot = parseTyre(TRUCK_TYRE).diameter / 2 - U / 2

export const truck: Placement[] = [
    {id: 'frame', type: K + 'block', params: {w: 6, h: 1, d: 16}, position: [0, truckRoot, 0]},
    ...fourWheels('frame', 2, 13, {size: TRUCK_TYRE, tread: 'road', style: 'disc'}, {suspension: 'rigid'}),
    // engine bay: two fender blocks, a grille block, the engine between them, the bonnet across
    {id: 'engine', type: K + 'engine', params: {cylinders: 6, d: 3}, attach: on('frame', 'py-2-12')},
    {id: 'fender-l', type: K + 'block', params: {w: 1, h: 2, d: 4}, attach: on('frame', 'py-0-12')},
    {id: 'fender-r', type: K + 'block', params: {w: 1, h: 2, d: 4}, attach: on('frame', 'py-5-12')},
    {id: 'grille', type: K + 'block', params: {w: 4, h: 2, d: 1}, attach: on('frame', 'py-1-15')},
    {id: 'bonnet', type: K + 'bonnet', params: {w: 6, d: 4, rise: 0.05}, attach: on('fender-l', 'py-0-0')},
    {id: 'head-l', type: K + 'light', params: {shape: 'rect', size: 0.2}, attach: on('fender-l', 'pz-0-1', 'nz-0-0')},
    {id: 'head-r', type: K + 'light', params: {shape: 'rect', size: 0.2}, attach: on('fender-r', 'pz-0-1', 'nz-0-0')},
    // cab: back wall, two seats, steering, windscreen, doors, roof
    {id: 'cab-back', type: K + 'block', params: {w: 6, h: 4, d: 1}, attach: on('frame', 'py-0-6')},
    {id: 'seat-l', type: K + 'seat', attach: on('frame', 'py-0-7')},
    {id: 'seat-r', type: K + 'seat', attach: on('frame', 'py-4-7')},
    {id: 'steering', type: K + 'steering-wheel', params: {cells: 2, tilt: 30, column: 0.6}, attach: on('frame', 'py-0-10')},
    // the firewall closes the engine bay at bonnet height; the windscreen stands on it up to the roof (2 cells, raked 30)
    {id: 'firewall', type: K + 'block', params: {w: 6, h: 2, d: 1}, attach: on('frame', 'py-0-11')},
    {id: 'windscreen', type: K + 'windscreen', params: {w: 6, height: 2 * U / Math.cos(Math.PI / 6), rake: 30, wrap: 0.05}, attach: on('firewall', 'py-0-0')},
    {id: 'door-l', type: K + 'door', params: {d: 3, h: 2, window: 3}, attach: on('frame', 'nx-0-7', 'nx-0-2')},
    {id: 'door-r', type: K + 'door', params: {d: 3, h: 2, window: 3}, attach: on('frame', 'px-0-7', 'nx-0-0')},
    {id: 'roof', type: K + 'roof', params: {w: 6, d: 6}, attach: on('cab-back', 'py-0-0')},
    // load bed: two rows of side beams, a two-cell tailgate
    {id: 'bed-l', type: K + 'beam', params: {length: 6}, attach: on('frame', 'py-0-0')},
    {id: 'bed-r', type: K + 'beam', params: {length: 6}, attach: on('frame', 'py-5-0')},
    {id: 'bed-l2', type: K + 'beam', params: {length: 6}, attach: on('bed-l', 'py-0-0')},
    {id: 'bed-r2', type: K + 'beam', params: {length: 6}, attach: on('bed-r', 'py-0-0')},
    {id: 'tailgate', type: K + 'block', params: {w: 4, h: 2, d: 1}, attach: on('frame', 'py-1-0')},
    {id: 'tail-l', type: K + 'light', params: {shape: 'rect', size: 0.16}, attach: on('frame', 'nz-0-0', 'nz-0-0')},
    {id: 'tail-r', type: K + 'light', params: {shape: 'rect', size: 0.16}, attach: on('frame', 'nz-5-0', 'nz-0-0')},
]

// ---- light plane: high wing, cowled nose engine and propeller, tail boom, tail-dragger gear

const MAIN_TYRE = '145/80R10', TAIL_TYRE = '100/80R8'
const planeRoot = 0.6 // fuselage underside: high enough for the propeller tips
const mainDrop = planeRoot + U / 2 - parseTyre(MAIN_TYRE).diameter / 2
const tailDrop = planeRoot + U - parseTyre(TAIL_TYRE).diameter / 2

export const plane: Placement[] = [
    {id: 'body', type: K + 'block', params: {w: 4, h: 3, d: 8}, position: [0, planeRoot, 0]},
    // nose: a floor block, the engine on it, cowl sides and a bonnet as the cowling, the propeller on the shaft
    {id: 'nose', type: K + 'block', params: {w: 4, h: 1, d: 3}, attach: on('body', 'pz-0-0', 'nz-0-0')},
    {id: 'engine', type: K + 'engine', params: {cylinders: 4, d: 3}, attach: on('nose', 'py-1-0')},
    {id: 'cowl-l', type: K + 'block', params: {w: 1, h: 2, d: 3}, attach: on('nose', 'py-0-0')},
    {id: 'cowl-r', type: K + 'block', params: {w: 1, h: 2, d: 3}, attach: on('nose', 'py-3-0')},
    {id: 'cowling', type: K + 'bonnet', params: {w: 4, d: 3, rise: 0.02, crown: 0.05}, attach: on('cowl-l', 'py-0-0')},
    {id: 'prop', type: K + 'propeller', params: {diameter: 1.6, pitch: 1.2, blades: 2}, attach: {parent: 'engine', to: 'shaft', via: 'hub'}},
    {id: 'landing-l', type: K + 'light', params: {shape: 'round', size: 0.12}, attach: on('nose', 'pz-0-0', 'nz-0-0')},
    {id: 'landing-r', type: K + 'light', params: {shape: 'round', size: 0.12}, attach: on('nose', 'pz-3-0', 'nz-0-0')},
    // wings on the top row of the cabin sides, 4 cells of chord
    {id: 'wing-r', type: K + 'wing', params: {chord: 4, span: 3.2, taper: 0.6, sweep: 2, dihedral: 2, airfoil: '2412'}, attach: on('body', 'px-2-3', 'root-0-0')},
    {id: 'wing-l', type: K + 'wing', params: {chord: 4, span: 3.2, taper: 0.6, sweep: 2, dihedral: 2, airfoil: '2412', side: 'left'}, attach: on('body', 'nx-2-3', 'root-0-0')},
    // cockpit on top: seat, yoke, windscreen
    {id: 'seat', type: K + 'seat', attach: on('body', 'py-1-1')},
    {id: 'yoke', type: K + 'steering-wheel', params: {cells: 2, diameter: 0.3, column: 0.3, tilt: 35}, attach: on('body', 'py-1-4')},
    {id: 'windscreen', type: K + 'windscreen', params: {w: 4, height: 0.45, rake: 40, wrap: 0.08}, attach: on('body', 'py-0-6')},
    // tail: a boom off the upper rows, a wedge fairing under it, tailplane and fin
    {id: 'boom', type: K + 'block', params: {w: 2, h: 2, d: 8}, attach: on('body', 'nz-1-1', 'pz-0-0')},
    {id: 'belly', type: K + 'wedge', params: {w: 2, h: 1, d: 3, lip: 0}, attach: on('body', 'nz-1-0', 'nz-0-0', 180)},
    {id: 'stab-r', type: K + 'wing', params: {chord: 2, span: 1.0, taper: 0.7, sweep: 8, dihedral: 0, airfoil: '0012'}, attach: on('boom', 'px-1-0', 'root-0-0')},
    {id: 'stab-l', type: K + 'wing', params: {chord: 2, span: 1.0, taper: 0.7, sweep: 8, dihedral: 0, airfoil: '0012', side: 'left'}, attach: on('boom', 'nx-1-0', 'root-0-0')},
    {id: 'fin', type: K + 'wing', params: {chord: 2, rootCells: 2, span: 0.9, taper: 0.55, sweep: 25, dihedral: 0, airfoil: '0010'}, attach: on('boom', 'py-1-0', 'root-0-0', 270)},
    {id: 'tail-light', type: K + 'light', params: {shape: 'round', size: 0.08}, attach: on('boom', 'nz-0-1', 'nz-0-0')},
    // gear: two main wheels on long rigid legs, a tail wheel in a fork under the boom
    ...wheel('l', 'body', 'nx-0-5', {size: MAIN_TYRE, tread: 'smooth', style: 'disc', reach: 0.25, drop: mainDrop, suspension: 'rigid'}),
    ...wheel('r', 'body', 'px-0-5', {size: MAIN_TYRE, tread: 'smooth', style: 'disc', reach: 0.25, drop: mainDrop, suspension: 'rigid'}),
    {id: 'tail-fork', type: K + 'fork', params: {size: TAIL_TYRE, drop: tailDrop, cells: 2}, attach: on('boom', 'ny-0-1', 'py-0-0')},
    {id: 'rim-t', type: K + 'rim', params: {size: TAIL_TYRE, style: 'disc'}, attach: {parent: 'tail-fork', to: 'axle', via: 'hub'}},
    {id: 'tyre-t', type: K + 'tyre', params: {size: TAIL_TYRE, tread: 'smooth'}, attach: {parent: 'rim-t', to: 'tyre', via: 'rim'}},
]

export const PRESETS: Record<string, Placement[]> = {buggy, truck, plane}
