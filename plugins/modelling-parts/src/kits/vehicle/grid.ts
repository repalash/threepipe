/**
 * The vehicle kit's grid and its connectors.
 *
 * Grid: a cube module of `U` = 0.25 m (a kit convention, not a standard): a 1.5 m wide truck is 6 cells, a seat 2.
 * Every flat face of a grid part carries one connector per cell, kind `block-face` (mates with itself), size
 * `0.25m`, `rollStep` 90, at the centre of the cell, `normal` out of the face. Names are `<face>-<a>-<b>`: `face` is
 * px, nx, py, ny, pz or nz (the axis the normal points along), `a` and `b` the cell indices along the face's two
 * other axes in x, y, z order, counted from the negative end:
 *
 * | face | a | b | up |
 * | --- | --- | --- | --- |
 * | px, nx | y | z | +y |
 * | py, ny | x | z | +z |
 * | pz, nz | x | y | +y |
 *
 * With these `up`s two grid parts mated at roll 0 keep the same orientation (a block on top of a block, a block on
 * the side of a block), so the grid stays aligned. Grid parts are centred on x and z and stand on y = 0.
 *
 * Other kinds in the kit:
 * - `axle` / `axle-hole` (from `KIND_PAIRS`): size `4x100` is a wheel hub (four studs on a 100 mm circle) and a rim's
 *   centre; size `prop-shaft` is an engine's output shaft and a propeller's hub. Any roll.
 * - `rim-seat` (mates with itself): a rim's bead seat and a tyre's beads, size `<rim diameter>x<rim width>` in inches
 *   (`16x6.5`). The tyre and the rim made for the same tyre designation always match. Any roll.
 */

import type {Connector} from '../connect'
import type {Vec3} from '../../types'
import {panel} from '../../std/profile'
import {fromMesh, Shell, translate} from '../../std/geom'

/** The grid module, metres. */
export const U = 0.25
export const BLOCK_FACE = 'block-face'
export const CELL = '0.25m'
export const HUB = '4x100'
export const PROP_SHAFT = 'prop-shaft'
export const RIM_SEAT = 'rim-seat'

export type FaceName = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz'

const FACES: Record<FaceName, {axis: 0 | 1 | 2, sign: 1 | -1, a: 0 | 1 | 2, b: 0 | 1 | 2, up: Vec3}> = {
    px: {axis: 0, sign: 1, a: 1, b: 2, up: [0, 1, 0]}, nx: {axis: 0, sign: -1, a: 1, b: 2, up: [0, 1, 0]},
    py: {axis: 1, sign: 1, a: 0, b: 2, up: [0, 0, 1]}, ny: {axis: 1, sign: -1, a: 0, b: 2, up: [0, 0, 1]},
    pz: {axis: 2, sign: 1, a: 0, b: 1, up: [0, 1, 0]}, nz: {axis: 2, sign: -1, a: 0, b: 1, up: [0, 1, 0]},
}

/** A block-face connector. */
export function cellConnector(name: string, position: Vec3, normal: Vec3, up: Vec3): Connector {
    return {name, position, normal, up, kind: BLOCK_FACE, size: CELL, rollStep: 90}
}

/**
 * Connectors on the faces of a box of `w` x `h` x `d` cells (x, y, z) centred on x and z, its bottom at `y0`. `keep`
 * drops cells (a wedge's side cells above its slope); `faces` limits which faces get them.
 */
export function boxConnectors(w: number, h: number, d: number, o: {y0?: number, faces?: FaceName[], keep?: (face: FaceName, a: number, b: number) => boolean} = {}): Connector[] {
    const n = [w, h, d], lo: Vec3 = [-w * U / 2, o.y0 ?? 0, -d * U / 2]
    const out: Connector[] = []
    for (const face of o.faces ?? (Object.keys(FACES) as FaceName[])) {
        const f = FACES[face]
        for (let a = 0; a < n[f.a]; a++) for (let b = 0; b < n[f.b]; b++) {
            if (o.keep && !o.keep(face, a, b)) continue
            const p: Vec3 = [0, 0, 0], normal: Vec3 = [0, 0, 0]
            p[f.axis] = lo[f.axis] + (f.sign > 0 ? n[f.axis] * U : 0)
            p[f.a] = lo[f.a] + (a + 0.5) * U
            p[f.b] = lo[f.b] + (b + 0.5) * U
            normal[f.axis] = f.sign
            out.push(cellConnector(`${face}-${a}-${b}`, p, normal, [...f.up] as Vec3))
        }
    }
    return out
}

/** A box `w` x `h` x `d` (metres) with every edge rounded by `r`, centred on x and z, from y0 up (the std panel). */
export function roundedBox(w: number, h: number, d: number, r: number, lod: number | undefined, y0 = 0, group?: string): Shell {
    const e = Math.min(r, h / 2 - 1e-4, w / 2 - 1e-4, d / 2 - 1e-4)
    const s = fromMesh(panel.build({width: w, depth: d, thickness: h, cornerRadius: e, edge: e > 1e-5 ? 'round' : 'none', edgeSize: e, lod}).mesh)
    return translate({...s, group}, [0, y0, 0])
}

/** A whole number of cells, at least 1. */
export function cells(name: string, v: unknown, def: number, max = 64): number {
    const n = v === undefined ? def : Number(v)
    if (!Number.isInteger(n) || n < 1 || n > max) throw new Error(`${name} must be a whole number of cells from 1 to ${max}`)
    return n
}
