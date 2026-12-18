/**
 * The stud-brick bodies: brick, plate, tile, slope and round brick. Metres; footprints in studs (width along x,
 * length along z) centred on the origin, base on y = 0, heights in plates (3 plates = 1 brick).
 *
 * LOD 0: studs, the cavity underneath and its tubes (or posts) as real geometry; LOD 1: studs and the cavity, no
 * tubes; LOD 2: a solid body without studs.
 *
 * Connectors: `stud-i-j` on top (kind `stud`) and `socket-i-j` underneath (kind `socket`), size `stud`, roll in
 * 90 degree steps; i counts studs along x, j along z.
 */

import type {Vec3} from '../../types'
import type {Connector, KitPartDefinition} from '../connect'
import {Pt, revolved, Shell} from '../../std/geom'
import {pick} from '../../std/geom'
import {anchor, int, result, schema} from '../../std/schema'
import {BRICK_H, GAP, PITCH, PLATE_H, SLOPE_ANGLES, STUD_SIZE, TOP, TUBE_OD, WALL} from './dims'
import {cavityProfile, ceilingAt, cup, gridAt, prism, stud, supports, tube} from './shapes'

// ---- connectors

export const studConnector = (name: string, position: Vec3): Connector =>
    ({name, position, normal: [0, 1, 0], up: [1, 0, 0], kind: 'stud', size: STUD_SIZE, rollStep: 90})
export const socketConnector = (name: string, position: Vec3): Connector =>
    ({name, position, normal: [0, -1, 0], up: [1, 0, 0], kind: 'socket', size: STUD_SIZE, rollStep: 90})

/** Stud cells [i, j] of a W x L footprint, optionally only rows j < rows (the flat back of a slope). */
export function cells(W: number, L: number, keep: (i: number, j: number) => boolean = () => true): [number, number][] {
    const out: [number, number][] = []
    for (let j = 0; j < L; j++) for (let i = 0; i < W; i++) if (keep(i, j)) out.push([i, j])
    return out
}

export function gridConnectors(W: number, L: number, top: number, studCells: [number, number][], socketCells: [number, number][]): Connector[] {
    return [
        ...studCells.map(([i, j]) => studConnector(`stud-${i}-${j}`, [gridAt(i, W), top, gridAt(j, L)])),
        ...socketCells.map(([i, j]) => socketConnector(`socket-${i}-${j}`, [gridAt(i, W), 0, gridAt(j, L)])),
    ]
}

export function count(name: string, v: unknown, min = 1, max = 64): number {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new Error(`${name} must be a whole number from ${min} to ${max}`)
    return v
}

// ---- a rectangular-footprint body of any convex side profile

/**
 * A body of footprint W x L studs whose side profile (the (z, y) plane, the same along x) is `P`, starting with its
 * bottom edge: a cup with supports underneath at LOD 0 and 1, a solid prism at LOD 2; studs on `studCells` at height
 * `top`.
 */
export function body(W: number, L: number, P: Pt[], top: number, studCells: [number, number][], lod: number | undefined): Shell[] {
    const hx = W * PITCH / 2 - GAP
    const level = Math.round(lod ?? 0)
    const shells: Shell[] = []
    if (level >= 2) {
        shells.push(prism(P, [-hx, hx], 'body'))
    } else {
        const Q = cavityProfile(P)
        shells.push(cup(P, Q, [-hx, hx], [-hx + WALL, hx - WALL], 'body'))
        if (level === 0) shells.push(...supports(W, L, (_x, z, r) => Math.min(ceilingAt(Q, z - r), ceilingAt(Q, z + r)), lod))
        for (const [i, j] of studCells) shells.push(stud(gridAt(i, W), top, gridAt(j, L), lod))
    }
    return shells
}

export const boxProfile = (L: number, H: number): Pt[] => {
    const hz = L * PITCH / 2 - GAP
    return [[-hz, 0], [hz, 0], [hz, H], [-hz, H]]
}

// ---- brick, plate, tile

export interface BrickParams {width: number, length: number, plates?: number, lod?: number}

function boxPart(id: string, title: string, tags: string[], defaultPlates: number, studs: boolean): KitPartDefinition<BrickParams> {
    const height = (p: BrickParams) => count('plates', p.plates ?? defaultPlates, 1, 30) * PLATE_H
    return {
        id, title, tags,
        params: schema({
            width: int('Studs along x.', {minimum: 1}),
            length: int('Studs along z.', {minimum: 1}),
            plates: int(`Height in plates (3 plates = 1 brick, ${BRICK_H * 1000} mm). Default ${defaultPlates}.`, {minimum: 1, default: defaultPlates}),
        }, ['width', 'length']),
        build(p) {
            const W = count('width', p.width), L = count('length', p.length), H = height(p)
            const shells = body(W, L, boxProfile(L, H), H, studs ? cells(W, L) : [], p.lod)
            return result(shells, {base: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, H, 0], [0, 1, 0])}, 30)
        },
        connectors(p) {
            const W = count('width', p.width), L = count('length', p.length)
            return gridConnectors(W, L, height(p), studs ? cells(W, L) : [], cells(W, L))
        },
    }
}

export const brick = boxPart('kit/brick/brick', 'Stud brick, W x L studs', ['brick', 'stud brick', 'building brick', 'kit'], 3, true)
export const plate = boxPart('kit/brick/plate', 'Stud plate, W x L studs, one plate high', ['plate', 'stud plate', 'kit'], 1, true)
export const tile = boxPart('kit/brick/tile', 'Tile: a plate with a smooth top', ['tile', 'smooth plate', 'kit'], 1, false)

// ---- slope

export interface SlopeParams {width: number, length: number, angle?: number, studRows?: number, plates?: number, lod?: number}

function slopeShape(p: SlopeParams) {
    const W = count('width', p.width), L = count('length', p.length)
    const H = count('plates', p.plates ?? 3, 1, 30) * PLATE_H
    const rows = count('studRows', p.studRows ?? Math.min(1, L - 1), 0, L - 1)
    const angle = p.angle ?? 45
    if (!SLOPE_ANGLES.includes(angle)) throw new Error(`slope angle must be one of ${SLOPE_ANGLES.join(', ')} degrees`)
    const hz = L * PITCH / 2 - GAP
    const zs = rows === 0 ? -hz : -L * PITCH / 2 + rows * PITCH
    const lip = H - (hz - zs) * Math.tan(angle * Math.PI / 180)
    if (lip < TOP) {
        const max = Math.floor(Math.atan((H - TOP) / (hz - zs)) * 180 / Math.PI)
        throw new Error(`a ${angle} degree slope over ${L - rows} stud(s) drops below its front edge; at this length and height use ${max} degrees or less`)
    }
    const P: Pt[] = [[-hz, 0], [hz, 0], [hz, lip], ...(rows > 0 ? [[zs, H] as Pt] : []), [-hz, H]]
    return {W, L, H, rows, P, lip}
}

/**
 * A slope: a brick whose top falls at `angle` towards +z from its flat back (`studRows` rows of studs, at -z) to a
 * short vertical front edge. The fall must leave a front edge at least the top's thickness high.
 */
export const slope: KitPartDefinition<SlopeParams> = {
    id: 'kit/brick/slope',
    title: 'Slope brick: top falling towards +z at a common angle',
    tags: ['slope', 'roof', 'roof tile', 'wedge', 'kit'],
    params: schema({
        width: int('Studs along x.', {minimum: 1}),
        length: int('Studs along z (the slope falls along this).', {minimum: 1}),
        angle: int(`Angle of the slope, degrees: ${SLOPE_ANGLES.join(', ')}. Default 45.`, {enum: SLOPE_ANGLES, default: 45}),
        studRows: int('Rows of studs on the flat back (at -z). Default 1, or 0 for a part one stud long.', {minimum: 0}),
        plates: int('Height in plates. Default 3 (one brick).', {minimum: 1, default: 3}),
    }, ['width', 'length']),
    build(p) {
        const s = slopeShape(p)
        const shells = body(s.W, s.L, s.P, s.H, cells(s.W, s.L, (_i, j) => j < s.rows), p.lod)
        return result(shells, {base: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, s.H, -s.L * PITCH / 2], [0, 1, 0]),
            front: anchor([0, s.lip, s.L * PITCH / 2 - GAP], [0, 0, 1])}, 30)
    },
    connectors(p) {
        const s = slopeShape(p)
        return gridConnectors(s.W, s.L, s.H, cells(s.W, s.L, (_i, j) => j < s.rows), cells(s.W, s.L))
    },
}

// ---- round brick

export interface RoundParams {diameter: number, plates?: number, lod?: number}

function roundShape(p: RoundParams) {
    const D = count('diameter', p.diameter, 1, 16), H = count('plates', p.plates ?? 3, 1, 30) * PLATE_H
    const R = D * PITCH / 2 - GAP
    const studs = cells(D, D, (i, j) => Math.hypot(gridAt(i, D), gridAt(j, D)) <= R + 1e-9)
    return {D, H, R, studs}
}

/** A round brick (or plate, plates 1): a cylinder D studs across, studs on the grid points inside its circle. */
export const round: KitPartDefinition<RoundParams> = {
    id: 'kit/brick/round',
    title: 'Round brick, D studs across',
    tags: ['round brick', 'cylinder', 'column', 'round plate', 'kit'],
    params: schema({
        diameter: int('Studs across.', {minimum: 1}),
        plates: int('Height in plates. Default 3 (one brick).', {minimum: 1, default: 3}),
    }, ['diameter']),
    build(p) {
        const {D, H, R, studs} = roundShape(p)
        const seg = pick(p.lod, [Math.max(32, 12 * D), Math.max(20, 6 * D), 12])
        const level = Math.round(p.lod ?? 0)
        const shells: Shell[] = []
        if (level >= 2) shells.push(revolved([[0, 0], [R, 0], [R, H], [0, H]], seg, 'body'))
        else {
            if (H - TOP < 0.5e-3) throw new Error('round: too low for its top')
            shells.push(revolved([[0, H], [R, H], [R, 0], [R - WALL, 0], [R - WALL, H - TOP], [0, H - TOP]], seg, 'body'))
            for (const [i, j] of studs) shells.push(stud(gridAt(i, D), H, gridAt(j, D), p.lod))
            if (level === 0) {
                for (let i = 1; i < D; i++) for (let j = 1; j < D; j++) {
                    const x = (i - D / 2) * PITCH, z = (j - D / 2) * PITCH
                    if (Math.hypot(x, z) + TUBE_OD / 2 <= R - WALL + 1e-9) shells.push(tube(x, z, H - TOP, p.lod))
                }
            }
        }
        return result(shells, {base: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, H, 0], [0, 1, 0])}, 30)
    },
    connectors(p) {
        const {D, H, studs} = roundShape(p)
        return gridConnectors(D, D, H, studs, studs)
    },
}

