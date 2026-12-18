/**
 * Example builds of the brick kit, made only of its parts and resolved by `assemble`: a small house, a car and a
 * lighthouse tower on stud grids, and a linkage of studless beams, pins, an axle and a wheel.
 *
 * Stud-grid builds are written as poses on the grid (a part's lowest stud cell, its level in plates, a quarter-turn
 * yaw); {@link GridBuild} turns each pose into an attachment: one of the new part's sockets onto a free stud under it
 * (or one of its studs into a free socket over it), with the roll that gives the yaw. `assemble` then places every
 * part from those attachments alone, so a preset is valid only if the snaps are.
 */

import type {Vec3} from '../../types'
import {applyPoint, Connector, fromPose, KitPartDefinition, Placement} from '../connect'
import {PITCH, PLATE_H} from './dims'
import {brick, plate, round, slope, tile} from './body'
import {beamBrick} from './beams'
import {doorFrame, window} from './openings'

const GRID_PARTS = new Map<string, KitPartDefinition<any>>([brick, plate, tile, slope, round, beamBrick, window, doorFrame].map(p => [p.id, p]))

/** A part's footprint in studs (x, z) before its yaw. */
function footprint(type: string, params: Record<string, any>): [number, number] {
    if (type === 'kit/brick/round') return [params.diameter, params.diameter]
    if (type === 'kit/brick/beam-brick') return [params.length, 1]
    if (type === 'kit/brick/window' || type === 'kit/brick/door-frame') return [params.width, 1]
    return [params.width, params.length]
}

const key = (p: Vec3) => p.map(v => Math.round(v * 1e6)).join(',')

/** Builds a list of placements from poses on a stud grid (cell (0, 0) at the world origin, level 0 at y = 0). */
export class GridBuild {
    readonly placements: Placement[] = []
    private studs = new Map<string, {id: string, name: string, yaw: number}>()
    private sockets = new Map<string, {id: string, name: string, yaw: number}>()

    /**
     * Put a part with its lowest stud cell at (cx, cz), its base `level` plates up, turned `yaw` degrees (0, 90, 180,
     * 270) about +y. The first part is placed at its pose; every later one must snap onto a free stud or socket.
     */
    add(id: string, type: string, params: Record<string, unknown>, cx: number, cz: number, level: number, yaw = 0): this {
        const def = GRID_PARTS.get(type)
        if (!def) throw new Error(`GridBuild: ${type} is not a stud-grid part`)
        let [w, l] = footprint(type, params as Record<string, any>)
        if (yaw % 180 !== 0) [w, l] = [l, w]
        const position: Vec3 = [(cx + (w - 1) / 2) * PITCH, level * PLATE_H, (cz + (l - 1) / 2) * PITCH]
        const world = fromPose(position, [0, yaw * Math.PI / 180, 0])
        const conns: Connector[] = def.connectors(params)
        const at = (c: Connector) => key(applyPoint(world, c.position))
        let placement: Placement | undefined
        if (this.placements.length === 0) placement = {id, type, params, position, rotation: [0, yaw * Math.PI / 180, 0]}
        else {
            for (const c of conns) {
                const below = c.kind === 'socket' ? this.studs.get(at(c)) : c.kind === 'stud' ? this.sockets.get(at(c)) : undefined
                if (!below) continue
                // socket onto a stud: roll = child yaw - parent yaw; stud into a socket (normal -y): parent yaw - child yaw
                const roll = c.kind === 'socket' ? yaw - below.yaw : below.yaw - yaw
                placement = {id, type, params, attach: {parent: below.id, to: below.name, via: c.name, roll: ((roll % 360) + 360) % 360}}
                ;(c.kind === 'socket' ? this.studs : this.sockets).delete(at(c))
                break
            }
        }
        if (!placement) throw new Error(`GridBuild: ${id} has nothing to snap onto at (${cx}, ${cz}) level ${level}`)
        this.placements.push(placement)
        for (const c of conns) {
            const k = at(c)
            if (placement.attach && c.name === placement.attach.via) continue
            if (c.kind === 'stud') this.studs.set(k, {id, name: c.name, yaw})
            if (c.kind === 'socket' && !this.studs.has(k)) this.sockets.set(k, {id, name: c.name, yaw})
        }
        return this
    }

    /** An attachment that is not a stud snap (an axle in a hole, a pane in a window). */
    attach(p: Placement): this {
        this.placements.push(p)
        return this
    }
}

// ---- house

/** Runs of free cells split into pieces of at most 4 (no piece of 1 when it can be avoided). */
function pieces(cellsFree: number[]): number[][] {
    const runs: number[][] = []
    for (const c of cellsFree) {
        const r = runs[runs.length - 1]
        if (r && c === r[r.length - 1] + 1) r.push(c); else runs.push([c])
    }
    const out: number[][] = []
    for (const r of runs) {
        let i = 0
        while (i < r.length) {
            const left = r.length - i
            const n = left <= 4 ? left : left === 5 ? 3 : left === 6 ? 4 : 4
            out.push(r.slice(i, i + n)); i += n
        }
    }
    return out
}

const range = (a: number, b: number) => Array.from({length: b - a + 1}, (_, i) => a + i)

/**
 * A small house on a 10 x 8 base plate: walls four bricks high in running bond round an 8 x 6 footprint, a door
 * (open) in the front (+z), a glazed window in each side, a stepped 45 degree gable roof, a path tile and a round tree.
 */
function house(): Placement[] {
    const b = new GridBuild()
    b.add('base', 'kit/brick/plate', {width: 10, length: 8}, 0, 0, 0)
    // openings: door in the front wall (z = 6, facing +z) at x 4-5, courses 0-3; windows in the side walls at z 3-4, courses 1-2
    b.add('door-frame', 'kit/brick/door-frame', {width: 2, height: 4}, 4, 6, 1)
    const isDoor = (x: number, z: number) => z === 6 && (x === 4 || x === 5)
    const isWindow = (x: number, z: number, c: number) => (x === 1 || x === 8) && (z === 3 || z === 4) && (c === 1 || c === 2)
    for (let c = 0; c < 4; c++) {
        const level = 1 + 3 * c
        if (c === 1) {
            b.add('window-l', 'kit/brick/window', {width: 2, height: 2}, 1, 3, level, 90)
            b.add('window-r', 'kit/brick/window', {width: 2, height: 2}, 8, 3, level, 270)
        }
        const even = c % 2 === 0
        for (const z of [1, 6]) {
            const xs = (even ? range(1, 8) : range(2, 7)).filter(x => !isDoor(x, z))
            pieces(xs).forEach((run, k) => b.add(`c${c}-z${z}-${k}`, 'kit/brick/brick', {width: run.length, length: 1}, run[0], z, level))
        }
        for (const x of [1, 8]) {
            const zs = (even ? range(2, 5) : range(1, 6)).filter(z => !isWindow(x, z, c))
            pieces(zs).forEach((run, k) => b.add(`c${c}-x${x}-${k}`, 'kit/brick/brick', {width: 1, length: run.length}, x, run[0], level))
        }
    }
    // the roof: three layers of 45 degree slopes stepping in by a stud a layer, a brick filling the middle of the first
    b.add('roof-1f', 'kit/brick/slope', {width: 8, length: 2, angle: 45}, 1, 1, 13, 180)
    b.add('roof-1m', 'kit/brick/brick', {width: 8, length: 2}, 1, 3, 13)
    b.add('roof-1b', 'kit/brick/slope', {width: 8, length: 2, angle: 45}, 1, 5, 13)
    b.add('roof-2f', 'kit/brick/slope', {width: 8, length: 2, angle: 45}, 1, 2, 16, 180)
    b.add('roof-2b', 'kit/brick/slope', {width: 8, length: 2, angle: 45}, 1, 4, 16)
    b.add('roof-3f', 'kit/brick/slope', {width: 8, length: 1, angle: 45, studRows: 0}, 1, 3, 19, 180)
    b.add('roof-3b', 'kit/brick/slope', {width: 8, length: 1, angle: 45, studRows: 0}, 1, 4, 19)
    // the door hangs open, the windows are glazed
    b.attach({id: 'door', type: 'kit/brick/door', params: {width: 2, height: 4}, attach: {parent: 'door-frame', to: 'hinge', via: 'hinge', roll: -70}})
    b.attach({id: 'pane-l', type: 'kit/brick/pane', params: {width: 2, height: 2}, attach: {parent: 'window-l', to: 'glazing', via: 'glazing'}})
    b.attach({id: 'pane-r', type: 'kit/brick/pane', params: {width: 2, height: 2}, attach: {parent: 'window-r', to: 'glazing', via: 'glazing'}})
    // a path to the door and a tree in the corner
    b.add('path', 'kit/brick/tile', {width: 2, length: 1}, 4, 7, 1)
    b.add('trunk-0', 'kit/brick/round', {diameter: 1}, 0, 7, 1)
    b.add('trunk-1', 'kit/brick/round', {diameter: 1}, 0, 7, 4)
    b.add('crown-0', 'kit/brick/round', {diameter: 2}, -1, 7, 7)
    b.add('crown-1', 'kit/brick/round', {diameter: 2}, -1, 7, 10)
    b.add('crown-2', 'kit/brick/round', {diameter: 1}, 0, 7, 13)
    return b.placements
}

// ---- car

/**
 * A small car: two studded beams carry a 6 x 4 plate and two axles through their end holes, four wheels with tyres
 * outside the beams; on the plate a 45 degree bonnet, a cabin of glazed windows and a rear wall, and a tiled roof.
 */
function car(): Placement[] {
    const b = new GridBuild()
    b.add('beam-l', 'kit/brick/beam-brick', {length: 6}, 0, 0, 0)
    b.add('chassis', 'kit/brick/plate', {width: 6, length: 4}, 0, 0, 3)
    b.add('beam-r', 'kit/brick/beam-brick', {length: 6}, 0, 3, 0)
    // axles through the end holes of the left beam (holes 0 and 4), out through the right one, one pitch past each
    for (const [name, hole] of [['rear', 0], ['front', 4]] as const) {
        b.attach({id: `axle-${name}`, type: 'kit/brick/axle', params: {length: 6}, attach: {parent: 'beam-l', to: `axle-${hole}-f`, via: 'station-1'}})
        for (const [side, station] of [['l', 0], ['r', 5]] as const) {
            b.attach({id: `wheel-${name}-${side}`, type: 'kit/brick/wheel', params: {size: '18x6'}, attach: {parent: `axle-${name}`, to: `station-${station}`, via: 'axle-f'}})
            b.attach({id: `tyre-${name}-${side}`, type: 'kit/brick/tyre', params: {size: '18x6'}, attach: {parent: `wheel-${name}-${side}`, to: 'tyre', via: 'rim'}})
        }
    }
    // the body on the chassis plate (studs from level 4): a rear wall at x 0, side windows at x 1-2, the windscreen at
    // x 3, the bonnet at x 4-5
    b.add('rear-0', 'kit/brick/brick', {width: 1, length: 4}, 0, 0, 4)
    b.add('rear-1', 'kit/brick/brick', {width: 1, length: 4}, 0, 0, 7)
    b.add('side-l', 'kit/brick/window', {width: 2, height: 2}, 1, 0, 4)
    b.add('side-r', 'kit/brick/window', {width: 2, height: 2}, 1, 3, 4, 180)
    for (const w of ['side-l', 'side-r']) b.attach({id: `${w}-pane`, type: 'kit/brick/pane', params: {width: 2, height: 2}, attach: {parent: w, to: 'glazing', via: 'glazing'}})
    b.add('windscreen', 'kit/brick/window', {width: 4, height: 2}, 3, 0, 4, 90)
    b.attach({id: 'windscreen-pane', type: 'kit/brick/pane', params: {width: 4, height: 2}, attach: {parent: 'windscreen', to: 'glazing', via: 'glazing'}})
    b.add('bonnet', 'kit/brick/slope', {width: 4, length: 2, angle: 45}, 4, 0, 4, 90)
    b.add('roof', 'kit/brick/tile', {width: 4, length: 4}, 0, 0, 10)
    return b.placements
}

// ---- tower

/**
 * A lighthouse: on an 8 x 8 base plate two four-stud round bricks, a column of two-stud round bricks, a gallery
 * plate, a lantern of four glazed windows with round corner posts round a light, a roof plate and a spire.
 */
function tower(): Placement[] {
    const b = new GridBuild()
    b.add('base', 'kit/brick/plate', {width: 8, length: 8}, 0, 0, 0)
    b.add('foot-0', 'kit/brick/round', {diameter: 4}, 2, 2, 1)
    b.add('foot-1', 'kit/brick/round', {diameter: 4}, 2, 2, 4)
    for (let k = 0; k < 5; k++) b.add(`shaft-${k}`, 'kit/brick/round', {diameter: 2}, 3, 3, 7 + 3 * k)
    const g = 7 + 15
    b.add('gallery', 'kit/brick/plate', {width: 4, length: 4}, 2, 2, g)
    const L = g + 1
    b.add('win-s', 'kit/brick/window', {width: 2, height: 2}, 3, 2, L)
    b.add('win-n', 'kit/brick/window', {width: 2, height: 2}, 3, 5, L, 180)
    b.add('win-w', 'kit/brick/window', {width: 2, height: 2}, 2, 3, L, 90)
    b.add('win-e', 'kit/brick/window', {width: 2, height: 2}, 5, 3, L, 270)
    for (const w of ['s', 'n', 'w', 'e']) b.attach({id: `pane-${w}`, type: 'kit/brick/pane', params: {width: 2, height: 2}, attach: {parent: `win-${w}`, to: 'glazing', via: 'glazing'}})
    for (const [n, x, z] of [['sw', 2, 2], ['se', 5, 2], ['nw', 2, 5], ['ne', 5, 5]] as const) {
        b.add(`post-${n}-0`, 'kit/brick/round', {diameter: 1}, x, z, L)
        b.add(`post-${n}-1`, 'kit/brick/round', {diameter: 1}, x, z, L + 3)
    }
    b.add('light-0', 'kit/brick/round', {diameter: 2}, 3, 3, L)
    b.add('light-1', 'kit/brick/round', {diameter: 2}, 3, 3, L + 3)
    b.add('cap', 'kit/brick/plate', {width: 4, length: 4}, 2, 2, L + 6)
    b.add('dome', 'kit/brick/round', {diameter: 2}, 3, 3, L + 7)
    b.add('spire-0', 'kit/brick/round', {diameter: 1}, 3, 3, L + 10)
    b.add('spire-1', 'kit/brick/round', {diameter: 1, plates: 1}, 3, 3, L + 13)
    return b.placements
}

// ---- linkage

/** A linkage: three studless beams joined by pins at angles, an axle through the last one's cross hole, a wheel on it. */
function linkage(): Placement[] {
    return [
        {id: 'arm-a', type: 'kit/brick/beam', params: {holes: 7}},
        {id: 'pin-ab', type: 'kit/brick/pin', attach: {parent: 'arm-a', to: 'pin-6-f', via: 'end-0'}},
        {id: 'arm-b', type: 'kit/brick/beam', params: {holes: 5}, attach: {parent: 'pin-ab', to: 'end-1', via: 'pin-0-b', roll: 45}},
        {id: 'pin-bc', type: 'kit/brick/pin', attach: {parent: 'arm-b', to: 'pin-4-f', via: 'end-0'}},
        {id: 'arm-c', type: 'kit/brick/beam', params: {holes: 3, holeShape: 'cross-ends'}, attach: {parent: 'pin-bc', to: 'end-1', via: 'pin-1-b', roll: 270}},
        {id: 'shaft', type: 'kit/brick/axle', params: {length: 3}, attach: {parent: 'arm-c', to: 'axle-2-f', via: 'station-0'}},
        {id: 'wheel', type: 'kit/brick/wheel', params: {size: '24x8'}, attach: {parent: 'shaft', to: 'station-2', via: 'axle-f'}},
        {id: 'tyre', type: 'kit/brick/tyre', params: {size: '24x8'}, attach: {parent: 'wheel', to: 'tyre', via: 'rim'}},
    ]
}

export const BRICK_PRESET_BUILDS = {house, car, tower, linkage}

