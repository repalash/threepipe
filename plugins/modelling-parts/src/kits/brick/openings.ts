/**
 * Openings: a window frame and its pane, a door frame and its door. One stud deep (z), `width` studs along x,
 * `height` bricks tall; frames stand on a plate-high cup (the sill or threshold) with studs on top. Sizes are in the
 * system's own module, not tied to any figure's scale: a door is as tall as you make its frame.
 *
 * Connectors: studs and sockets as every brick; `glazing` (a kind that mates with itself) holds a pane in a window,
 * `hinge` (mates with itself) holds a door on its frame's left jamb: the hinge axis is the connector's normal (+y),
 * so the roll is the door's swing in degrees (positive swings it towards -z).
 */

import type {KitPartDefinition} from '../connect'
import {loft, pick, place, Pt, rect, SECTION_X, SECTION_Z, Shell, translate} from '../../std/geom'
import {anchor, int, result, schema} from '../../std/schema'
import {BRICK_H, GAP, PITCH, PLATE_H} from './dims'
import {body, boxProfile, cells, count, gridConnectors} from './body'
import {extrudeRegion, gridAt, stud} from './shapes'

/** Side jambs, the head over the opening, the sill under a window's opening; metres. */
const JAMB = 1.6e-3, HEAD = PLATE_H, SILL = 1.6e-3
const DEPTH = PITCH - 2 * GAP

export interface OpeningParams {width: number, height: number, lod?: number}

/** The opening of a frame: x from x0 to x1, y from y0 to y1. */
function opening(p: OpeningParams, door: boolean) {
    const W = count('width', p.width), h = count('height', p.height, 1, 20)
    const hx = W * PITCH / 2 - GAP, H = h * BRICK_H
    const x0 = -hx + JAMB, x1 = hx - JAMB, y0 = PLATE_H + (door ? 0 : SILL), y1 = H - HEAD
    if (y1 - y0 < 1e-3) throw new Error(`${door ? 'door' : 'window'}: too low for an opening; make it taller`)
    return {W, h, hx, H, x0, x1, y0, y1}
}

function frame(p: OpeningParams, door: boolean): Shell[] {
    const o = opening(p, door)
    const {hx, H, x0, x1, y0, y1} = o
    const shells = body(o.W, 1, boxProfile(1, PLATE_H), PLATE_H, [], p.lod)
    const polys: Pt[][] = [
        [[-hx, y0], [x0, y0], [x0, y1], [-hx, y1]],
        [[x1, y0], [hx, y0], [hx, y1], [x1, y1]],
        [[-hx, y1], [hx, y1], [hx, H], [-hx, H]],
    ]
    if (!door) polys.push([[-hx, PLATE_H], [hx, PLATE_H], [hx, y0], [-hx, y0]])
    shells.push(extrudeRegion(polys, SECTION_Z, -DEPTH / 2, DEPTH / 2, 'frame'))
    if (Math.round(p.lod ?? 0) < 2) for (const [i] of cells(o.W, 1)) shells.push(stud(gridAt(i, o.W), H, 0, p.lod))
    return shells
}

const FRAME_PARAMS = schema({
    width: int('Studs along x.', {minimum: 1}),
    height: int('Height in bricks.', {minimum: 1}),
}, ['width', 'height'])

export const window: KitPartDefinition<OpeningParams> = {
    id: 'kit/brick/window',
    title: 'Window frame, one stud deep',
    tags: ['window', 'window frame', 'opening', 'kit'],
    params: FRAME_PARAMS,
    build(p) {
        const o = opening(p, false)
        return result(frame(p, false), {base: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, o.H, 0], [0, 1, 0]), front: anchor([0, (o.y0 + o.y1) / 2, DEPTH / 2], [0, 0, 1])}, 30)
    },
    connectors(p) {
        const o = opening(p, false)
        return [...gridConnectors(o.W, 1, o.H, cells(o.W, 1), cells(o.W, 1)),
            {name: 'glazing', position: [0, (o.y0 + o.y1) / 2, 0], normal: [0, 0, 1], up: [0, 1, 0], kind: 'glazing', size: `${o.W}x${o.h}`}]
    },
}

const PANE_T = 1e-3

/** The glass of a window of the same size: a pane filling the opening, 1 mm thick, centred on its connector. */
export const pane: KitPartDefinition<OpeningParams> = {
    id: 'kit/brick/pane',
    title: 'Window pane for a window frame of the same size',
    tags: ['pane', 'glass', 'glazing', 'window', 'kit'],
    params: FRAME_PARAMS,
    build(p) {
        const o = opening(p, false), w = o.x1 - o.x0, h = o.y1 - o.y0
        const r = rect(PANE_T, h, 0, 0) // (z, y) section, extruded along x
        return result([loft([place(r, SECTION_X, -w / 2), place(r, SECTION_X, w / 2)], {group: 'pane'})], {centre: anchor([0, 0, 0], [0, 0, 1])}, 30)
    },
    connectors(p) {
        const o = opening(p, false)
        return [{name: 'glazing', position: [0, 0, 0], normal: [0, 0, -1], up: [0, 1, 0], kind: 'glazing', size: `${o.W}x${o.h}`}]
    },
}

/** Where the hinge sits on a door frame: on the threshold, 0.2 mm in from the left jamb, 0.1 mm up. */
const HINGE_IN = 0.2e-3, HINGE_UP = 0.1e-3

export const doorFrame: KitPartDefinition<OpeningParams> = {
    id: 'kit/brick/door-frame',
    title: 'Door frame, one stud deep, on a threshold',
    tags: ['door frame', 'doorway', 'opening', 'kit'],
    params: FRAME_PARAMS,
    build(p) {
        const o = opening(p, true)
        return result(frame(p, true), {base: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, o.H, 0], [0, 1, 0]), threshold: anchor([0, o.y0, 0], [0, 1, 0])}, 30)
    },
    connectors(p) {
        const o = opening(p, true)
        return [...gridConnectors(o.W, 1, o.H, cells(o.W, 1), cells(o.W, 1)),
            {name: 'hinge', position: [o.x0 + HINGE_IN, o.y0 + HINGE_UP, 0], normal: [0, 1, 0], up: [1, 0, 0], kind: 'hinge', size: `${o.W}x${o.h}`}]
    },
}

const DOOR_T = 1.6e-3

/**
 * The door of a door frame of the same size: a leaf from its hinge edge at x = 0 along +x, filling the opening less
 * clearances, a raised panel on both faces at LOD 0, and a knob through it.
 */
export const door: KitPartDefinition<OpeningParams> = {
    id: 'kit/brick/door',
    title: 'Door leaf for a door frame of the same size',
    tags: ['door', 'door leaf', 'kit'],
    params: FRAME_PARAMS,
    build(p) {
        const o = opening(p, true)
        const w = o.x1 - o.x0 - 2 * HINGE_IN, h = o.y1 - o.y0 - 2 * HINGE_UP
        const leaf = (x0: number, x1: number, y0: number, y1: number, t: number, z = 0) => {
            const r: Pt[] = [[z - t / 2, y0], [z + t / 2, y0], [z + t / 2, y1], [z - t / 2, y1]]
            return loft([place(r, SECTION_X, x0), place(r, SECTION_X, x1)], {group: 'door'})
        }
        const shells: Shell[] = [leaf(0, w, 0, h, DOOR_T)]
        const lod = Math.round(p.lod ?? 0)
        if (lod === 0) {
            // a raised panel on each face, a frame-width in from the edges
            const m = Math.min(w, h) * 0.18, rt = 0.3e-3
            if (w - 2 * m > 1e-3 && h - 2 * m > 1e-3) {
                for (const s of [1, -1]) shells.push(leaf(m, w - m, m, h - m, rt, s * (DOOR_T / 2 + rt / 2)))
            }
        }
        if (lod < 2) {
            const kr = Math.min(1e-3, w * 0.08), kz = DOOR_T / 2 + 1.2e-3
            shells.push(translate(knobZ(kr, kz, pick(p.lod, [16, 10, 6])), [w - Math.max(2 * kr, 1.5e-3), h * 0.45, 0]))
        }
        return result(shells, {hinge: anchor([0, 0, 0], [0, -1, 0]), face: anchor([w / 2, h / 2, DOOR_T / 2], [0, 0, 1])}, 30)
    },
    connectors(p) {
        const o = opening(p, true)
        return [{name: 'hinge', position: [0, 0, 0], normal: [0, -1, 0], up: [1, 0, 0], kind: 'hinge', size: `${o.W}x${o.h}`}]
    },
}

/** A short round bar along z from -kz to kz. */
function knobZ(r: number, kz: number, n: number): Shell {
    const ring = (z: number) => Array.from({length: n}, (_, i) => [r * Math.cos(i / n * 2 * Math.PI), r * Math.sin(i / n * 2 * Math.PI), z] as [number, number, number])
    return loft([ring(-kz), ring(kz)], {group: 'knob'})
}
