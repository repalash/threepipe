/** Grid parts of the vehicle kit: block, beam, wedge and plate. Metres; cells of U = 0.25 m. */

import type {KitPartDefinition} from '../connect'
import {loft, pick, place, Pt, rect, SECTION_X, SECTION_Z} from '../../std/geom'
import {anchor, int, num, result, schema} from '../../std/schema'
import {boxConnectors, cells, roundedBox, U} from './grid'

/** Edge round of grid parts: small enough that faces stay flat across most of a cell. */
const EDGE = 0.012

export interface BlockParams {w?: number, h?: number, d?: number, lod?: number}

const W = int('Cells along x (0.25 m each). Default 1.', {minimum: 1, default: 1})
const H = int('Cells up y. Default 1.', {minimum: 1, default: 1})
const D = int('Cells along z (forward). Default 1.', {minimum: 1, default: 1})

const boxAnchors = (w: number, h: number, d: number) => ({
    bottom: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, h, 0], [0, 1, 0]),
    front: anchor([0, h / 2, d / 2], [0, 0, 1]), back: anchor([0, h / 2, -d / 2], [0, 0, -1]),
    right: anchor([w / 2, h / 2, 0], [1, 0, 0]), left: anchor([-w / 2, h / 2, 0], [-1, 0, 0]),
})

/** A chassis or body block of w x h x d cells, edges rounded, a connector on every cell of every face. */
export const block: KitPartDefinition<BlockParams> = {
    id: 'kit/vehicle/block',
    title: 'Vehicle block (w x h x d cells)',
    tags: ['vehicle', 'kit', 'block', 'chassis', 'grid'],
    params: schema({w: W, h: H, d: D}),
    build(p) {
        const w = cells('w', p.w, 1), h = cells('h', p.h, 1), d = cells('d', p.d, 1)
        return result([roundedBox(w * U, h * U, d * U, EDGE, p.lod, 0, 'block')], boxAnchors(w * U, h * U, d * U), 30)
    },
    connectors: p => boxConnectors(cells('w', p.w, 1), cells('h', p.h, 1), cells('d', p.d, 1)),
}

export interface BeamParams {length?: number, lod?: number}

/** A 1 x 1 x length beam along z with wide chamfers on its long edges (a chassis rail, a bed side). */
export const beam: KitPartDefinition<BeamParams> = {
    id: 'kit/vehicle/beam',
    title: 'Vehicle beam (1 x 1 x N cells, along z)',
    tags: ['vehicle', 'kit', 'beam', 'rail', 'chassis', 'grid'],
    params: schema({length: int('Cells along z. Default 4.', {minimum: 1, default: 4})}),
    build(p) {
        const n = cells('length', p.length, 4), L = n * U
        const ch = 0.03, e = pick(p.lod, [0.006, 0.006, 0])
        // the chamfered square section, its ends eased by e (an inset ring each end)
        const sec = (inset: number): Pt[] => rect(U - 2 * inset, U - 2 * inset, ch - inset * 0.6, 1).map(([u, v]) => [u, v + U / 2] as Pt)
        const rings = e > 0
            ? [place(sec(e), SECTION_Z, -L / 2), place(sec(0), SECTION_Z, -L / 2 + e), place(sec(0), SECTION_Z, L / 2 - e), place(sec(e), SECTION_Z, L / 2)]
            : [place(sec(0), SECTION_Z, -L / 2), place(sec(0), SECTION_Z, L / 2)]
        return result([loft(rings, {group: 'beam'})], boxAnchors(U, U, L), 30)
    },
    connectors: p => boxConnectors(1, 1, cells('length', p.length, 4)),
}

export interface WedgeParams extends BlockParams {lip?: number}

/**
 * A slope block: full height at the back (-z), falling to `lip` at the front (+z). Connectors on the bottom, the back
 * face and the side cells that lie wholly under the slope.
 */
export const wedge: KitPartDefinition<WedgeParams> = {
    id: 'kit/vehicle/wedge',
    title: 'Vehicle wedge (slope block)',
    tags: ['vehicle', 'kit', 'wedge', 'slope', 'nose', 'grid'],
    params: schema({w: W, h: H, d: int('Cells along z: the run of the slope. Default 2.', {minimum: 1, default: 2}), lip: num('Height left at the front edge, metres (0 for a sharp edge). Default 0.03.', {default: 0.03})}),
    build(p) {
        const w = cells('w', p.w, 1), h = cells('h', p.h, 1), d = cells('d', p.d, 2)
        const lip = Math.max(0, Math.min(p.lip ?? 0.03, h * U - 0.01))
        // section in the z-y plane (u = z, v = y), extruded along x
        const sec: Pt[] = lip > 0 ? [[-d * U / 2, 0], [d * U / 2, 0], [d * U / 2, lip], [-d * U / 2, h * U]] : [[-d * U / 2, 0], [d * U / 2, 0], [-d * U / 2, h * U]]
        const shell = loft([place(sec, SECTION_X, -w * U / 2), place(sec, SECTION_X, w * U / 2)], {group: 'wedge'})
        return result([shell], {
            bottom: anchor([0, 0, 0], [0, -1, 0]), back: anchor([0, h * U / 2, -d * U / 2], [0, 0, -1]),
            slope: anchor([0, (h * U + lip) / 2, 0], norm([0, d * U, h * U - lip])),
        }, 30)
    },
    connectors(p) {
        const w = cells('w', p.w, 1), h = cells('h', p.h, 1), d = cells('d', p.d, 2)
        const lip = Math.max(0, Math.min(p.lip ?? 0.03, h * U - 0.01))
        const height = (z: number) => lip + (h * U - lip) * (d * U / 2 - z) / (d * U)
        return boxConnectors(w, h, d, {
            faces: ['ny', 'nz', 'px', 'nx'],
            keep: (face, a, b) => face === 'ny' || face === 'nz' || (a + 1) * U <= height(-d * U / 2 + (b + 1) * U) + 1e-9,
        })
    },
}

function norm(v: [number, number, number]): [number, number, number] {
    const l = Math.hypot(...v)
    return [v[0] / l, v[1] / l, v[2] / l]
}

export interface PlateParams {w?: number, d?: number, lod?: number}

/** Plate thickness: a fifth of a cell. */
export const PLATE_T = U / 5

/** A thin plate of w x d cells, 0.05 m thick: floors, skid plates, decks. Connectors on top and bottom. */
export const plate: KitPartDefinition<PlateParams> = {
    id: 'kit/vehicle/plate',
    title: 'Vehicle plate (w x d cells, 0.05 m)',
    tags: ['vehicle', 'kit', 'plate', 'floor', 'deck', 'skid plate', 'grid'],
    params: schema({w: int('Cells along x. Default 2.', {minimum: 1, default: 2}), d: int('Cells along z. Default 2.', {minimum: 1, default: 2})}),
    build(p) {
        const w = cells('w', p.w, 2), d = cells('d', p.d, 2)
        return result([roundedBox(w * U, PLATE_T, d * U, 0.008, p.lod, 0, 'plate')], boxAnchors(w * U, PLATE_T, d * U), 30)
    },
    connectors(p) {
        const w = cells('w', p.w, 2), d = cells('d', p.d, 2)
        return boxConnectors(w, 1, d, {faces: ['ny']}).concat(boxConnectors(w, 1, d, {faces: ['py'], y0: PLATE_T - U}))
    },
}
