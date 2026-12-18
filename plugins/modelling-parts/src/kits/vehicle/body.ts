/**
 * Body shell of the vehicle kit: bonnet, roof and door as curved panels with flat grid-side faces, a raked
 * windscreen, and lamps. Metres; grid connectors as in `grid.ts`.
 */

import type {Connector, KitPartDefinition} from '../connect'
import type {Vec3} from '../../types'
import {loft, pick, place, Pt, rect, revolved, rotateX, Shell, swept, translate} from '../../std/geom'
import {anchor, int, num, result, schema, str} from '../../std/schema'
import {boxConnectors, cellConnector, cells, roundedBox, U} from './grid'

/**
 * A section across a panel, in (v, h): a flat base on h = 0 from v0 to v1, sides up to the top surface h(v), the two
 * top corners rounded by `re`. Counter-clockwise; `n` samples across the top.
 */
function panelSection(v0: number, v1: number, h: (v: number) => number, re: number, n: number, ne: number): Pt[] {
    const out: Pt[] = [[v0, 0], [v1, 0]]
    const arc = (cv: number, dir: 1 | -1, start: boolean) => {
        const ch = h(cv) - re
        const pts: Pt[] = []
        for (let k = 0; k < ne; k++) { const a = k / ne * Math.PI / 2; pts.push([cv + dir * re * Math.cos(a), ch + re * Math.sin(a)]) }
        return start ? pts : pts.reverse()
    }
    out.push(...arc(v1 - re, 1, true))
    for (let i = 0; i <= n; i++) { const v = v1 - re - (v1 - v0 - 2 * re) * i / n; out.push([v, h(v)]) }
    out.push(...arc(v0 + re, -1, false))
    return out
}

/** Ring stations along a panel of length D with rounded ends: [position from -D/2, height scale]. */
function stations(D: number, noseBack: number, noseFront: number, inner: number, nn: number, kmin = 0.3): [number, number][] {
    const out: [number, number][] = []
    const nose = (len: number, edge: number, dir: 1 | -1, rev: boolean) => {
        const pts: [number, number][] = []
        for (let i = 0; i < nn; i++) { const s = i / nn * Math.PI / 2; pts.push([edge + dir * len * (1 - Math.cos(s)), kmin + (1 - kmin) * Math.sin(s)]) }
        return rev ? pts.reverse() : pts
    }
    if (noseBack > 0 && nn > 0) out.push(...nose(noseBack, -D / 2, 1, false))
    const z0 = -D / 2 + (nn > 0 ? noseBack : 0), z1 = D / 2 - (nn > 0 ? noseFront : 0)
    for (let i = 0; i <= inner; i++) out.push([z0 + (z1 - z0) * i / inner, 1])
    if (noseFront > 0 && nn > 0) out.push(...nose(noseFront, D / 2, -1, true))
    return out
}

interface PanelShape {W: number, D: number, t: number, crownX: number, crownZ: number, rise: number, noseBack: number, noseFront: number, lod?: number}

/** A panel on the ground plane: flat underside, crowned top, rounded side edges and noses. */
function curvedPanel(s: PanelShape, group: string): Shell {
    const re = Math.min(0.012, s.t * 0.4)
    const top = (x: number, z: number) => s.t + s.crownX * (1 - (2 * x / s.W) ** 2) + s.crownZ * (1 - (2 * z / s.D) ** 2) + s.rise * (0.5 - z / s.D)
    const rings = stations(s.D, s.noseBack, s.noseFront, pick(s.lod, [8, 4, 2]), pick(s.lod, [4, 2, 1])).map(([z, k]) =>
        panelSection(-s.W / 2, s.W / 2, x => top(x, z), re, pick(s.lod, [12, 6, 3]), pick(s.lod, [3, 2, 1])).map(([x, y]) => [x, y * k, z] as Vec3))
    return loft(rings, {group})
}

export interface CurvedPanelParams {w?: number, d?: number, t?: number, crown?: number, rise?: number, lod?: number}

const panelParams = (w: number, d: number, crown: number, rise: number) => schema({
    w: int(`Cells across (x). Default ${w}.`, {minimum: 1, default: w}),
    d: int(`Cells long (z). Default ${d}.`, {minimum: 1, default: d}),
    t: num('Thickness at the edges, metres. Default 0.03.', {default: 0.03}),
    crown: num(`Crown: rise across the middle, metres. Default ${crown}.`, {default: crown}),
    rise: num(`Rise from front to back, metres. Default ${rise}.`, {default: rise}),
})

/** A bonnet (hood): crowned across, rising towards the back, its front edge rolled down. Connectors under every cell. */
export const bonnet: KitPartDefinition<CurvedPanelParams> = {
    id: 'kit/vehicle/bonnet',
    title: 'Bonnet (curved panel)',
    tags: ['vehicle', 'kit', 'bonnet', 'hood', 'body panel', 'cowling'],
    params: panelParams(4, 3, 0.04, 0.06),
    build(p) {
        const w = cells('w', p.w, 4), d = cells('d', p.d, 3), t = Math.max(0.02, p.t ?? 0.03)
        const shell = curvedPanel({W: w * U, D: d * U, t, crownX: p.crown ?? 0.04, crownZ: 0, rise: p.rise ?? 0.06, noseBack: 0, noseFront: Math.min(0.12, d * U / 3), lod: p.lod}, 'bonnet')
        return result([shell], {bottom: anchor([0, 0, 0], [0, -1, 0])}, 35)
    },
    connectors: p => boxConnectors(cells('w', p.w, 4), 1, cells('d', p.d, 3), {faces: ['ny']}),
}

/** A roof: crowned both ways, rounded front and back. Connectors under every cell. */
export const roof: KitPartDefinition<CurvedPanelParams> = {
    id: 'kit/vehicle/roof',
    title: 'Roof (curved panel)',
    tags: ['vehicle', 'kit', 'roof', 'top', 'body panel', 'canopy'],
    params: panelParams(4, 4, 0.05, 0),
    build(p) {
        const w = cells('w', p.w, 4), d = cells('d', p.d, 4), t = Math.max(0.02, p.t ?? 0.03)
        const shell = curvedPanel({W: w * U, D: d * U, t, crownX: p.crown ?? 0.05, crownZ: (p.crown ?? 0.05) * 0.6, rise: p.rise ?? 0, noseBack: 0.08, noseFront: 0.1, lod: p.lod}, 'roof')
        return result([shell], {bottom: anchor([0, 0, 0], [0, -1, 0])}, 35)
    },
    connectors: p => boxConnectors(cells('w', p.w, 4), 1, cells('d', p.d, 4), {faces: ['ny']}),
}

// ---- door

export interface DoorParams {d?: number, h?: number, window?: number, bulge?: number, lod?: number}

/**
 * A door: d cells long (z) and h cells tall, its inner face flat on x = 0 with a connector per cell (`nx-<a>-<b>`,
 * a up, b along), its outer face bowed out by `bulge`, the ends rounded. `window` cells of window frame stand on top,
 * the front post raked back; a pull handle near the back. Symmetric front to back, so it fits either side.
 */
export const door: KitPartDefinition<DoorParams> = {
    id: 'kit/vehicle/door',
    title: 'Door (curved panel, window frame)',
    tags: ['vehicle', 'kit', 'door', 'body panel', 'side panel', 'window frame'],
    params: schema({
        d: int('Cells long (z). Default 3.', {minimum: 1, default: 3}),
        h: int('Cells tall. Default 2.', {minimum: 1, default: 2}),
        window: int('Cells of window frame on top; 0 for none. Default 2.', {minimum: 0, maximum: 6, default: 2}),
        bulge: num('How far the middle bows out past the edges, metres. Default 0.03.', {default: 0.03}),
    }),
    build(p) {
        const d = cells('d', p.d, 3), h = cells('h', p.h, 2), lod = p.lod, win = Math.max(0, Math.round(p.window ?? 2))
        const L = d * U, H = h * U, t = 0.035, bulge = p.bulge ?? 0.03
        const re = 0.012
        const out = (y: number) => t + bulge * Math.sin(Math.PI * Math.min(1, Math.max(0, y / H)))
        const rings = stations(L, 0.04, 0.04, pick(lod, [6, 3, 2]), pick(lod, [3, 2, 1]), 0.45).map(([z, k]) =>
            panelSection(0, H, out, re, pick(lod, [10, 5, 3]), pick(lod, [3, 2, 1])).map(([v, w]) => [w * k, v, z] as Vec3))
        // the section runs (y, x); mapped to (x, y) it is mirrored, which loft's orientation check undoes
        const shells: Shell[] = [loft(rings, {group: 'door'})]
        if (pick(lod, [true, true, false])) {
            const hz = -L / 2 + 0.16, hy = H * 0.72, ho = out(hy)
            shells.push({...translate(roundedBox(0.03, 0.022, 0.13, 0.008, lod), [ho, hy - 0.011, hz]), group: 'handle'})
        }
        if (win > 0) {
            const Ht = H + win * U - 0.02, rake = 0.35 * win * U, z0 = -L / 2 + 0.03, z1 = L / 2 - 0.03, x = 0.022
            const bar = (a: Vec3, b: Vec3) => swept([a, b], rect(0.035, 0.03), {group: 'frame'})
            shells.push(bar([x, H - 0.01, z0], [x, Ht, z0]), bar([x, Ht, z0 - 0.015], [x, Ht, z1 - rake + 0.015]), bar([x, Ht + 0.015, z1 - rake], [x, H - 0.01, z1]))
        }
        return result(shells, {inner: anchor([0, H / 2, 0], [-1, 0, 0]), outer: anchor([out(H / 2), H / 2, 0], [1, 0, 0])}, 35)
    },
    connectors: p => boxConnectors(1, cells('h', p.h, 2), cells('d', p.d, 3), {faces: ['nx']}).map(c => ({...c, position: [0, c.position[1], c.position[2]] as Vec3})),
}

// ---- windscreen

export interface WindscreenParams {w?: number, height?: number, rake?: number, wrap?: number, lod?: number}

/**
 * A windscreen: glass `height` long up the slope, raked back (towards -z) by `rake` from vertical, wrapped round at
 * the sides by `wrap`. It stands on a row of w cells (`ny-<a>-0`).
 */
export const windscreen: KitPartDefinition<WindscreenParams> = {
    id: 'kit/vehicle/windscreen',
    title: 'Windscreen (raked, wrapped glass)',
    tags: ['vehicle', 'kit', 'windscreen', 'windshield', 'glass', 'screen'],
    params: schema({
        w: int('Cells across. Default 4.', {minimum: 1, default: 4}),
        height: num('Glass length up the slope, metres. Default 0.6.', {default: 0.6}),
        rake: num('Lean back from vertical, degrees. Default 30.', {default: 30}),
        wrap: num('How far the side edges sweep back, metres. Default 0.06.', {default: 0.06}),
    }),
    build(p) {
        const w = cells('w', p.w, 4), Hs = p.height ?? 0.6, rake = (p.rake ?? 30) * Math.PI / 180, wrap = p.wrap ?? 0.06
        if (!(Hs > 0.05)) throw new Error('height must be over 0.05 m')
        const W = w * U - 0.02, t = 0.008, m = pick(p.lod, [16, 8, 4]), nh = pick(p.lod, [4, 2, 1])
        const rings: Vec3[][] = []
        for (let i = 0; i <= nh; i++) {
            const s = i / nh, y = s * Hs * Math.cos(rake), zs = -s * Hs * Math.sin(rake), half = W / 2 * (1 - 0.05 * s)
            const front: Vec3[] = [], back: Vec3[] = []
            for (let k = 0; k <= m; k++) {
                const xn = -1 + 2 * k / m, z = zs - wrap * xn * xn
                front.push([xn * half, y, z]); back.push([xn * half, y, z - t])
            }
            rings.push([...front, ...back.reverse()])
        }
        return result([loft(rings, {group: 'glass'})], {base: anchor([0, 0, 0], [0, -1, 0])}, 30)
    },
    connectors: p => boxConnectors(cells('w', p.w, 4), 1, 1, {faces: ['ny']}),
}

// ---- lamp

export interface LightParams {shape?: 'round' | 'rect', size?: number, lod?: number}

/**
 * A lamp (head, tail or marker light): a housing, a bezel lip and a domed lens, facing +z from its back on z = 0,
 * centred on its one cell connector (`nz-0-0`). One body; give it a lamp material (white or red, emissive).
 */
export const light: KitPartDefinition<LightParams> = {
    id: 'kit/vehicle/light',
    title: 'Lamp (head, tail or marker light)',
    tags: ['vehicle', 'kit', 'light', 'lamp', 'headlight', 'tail light'],
    params: schema({
        shape: str('round or rect. Default round.', ['round', 'rect'], {default: 'round'}),
        size: num('Diameter or width, metres (at most 0.24). Default 0.16.', {default: 0.16}),
    }),
    build(p) {
        const S = Math.min(0.24, p.size ?? 0.16), lod = p.lod, R = S / 2
        let shell: Shell
        if ((p.shape ?? 'round') === 'round') {
            const nd = pick(lod, [6, 3, 2])
            const prof: Pt[] = [[0, 0], [R * 0.9, 0], [R * 0.9, 0.025], [R, 0.028], [R, 0.04], [R * 0.93, 0.042]]
            for (let i = 1; i < nd; i++) { const a = i / nd * Math.PI / 2; prof.push([R * 0.93 * Math.cos(a), 0.042 + 0.25 * R * Math.sin(a)]) }
            prof.push([0, 0.042 + 0.25 * R])
            shell = rotateX(revolved(prof, pick(lod, [32, 20, 12])), Math.PI / 2)
        } else {
            const hh = S * 0.55, c = pick(lod, [4, 2, 1])
            const ring = (k: number, z: number) => place(rect(S * k, hh * k, Math.min(0.02, hh * k / 2 - 1e-4) , c), {A: [1, 0, 0], B: [0, 1, 0], C: [0, 0, 1]}, z)
            const rings = [ring(0.9, 0), ring(0.9, 0.025), ring(1, 0.028), ring(1, 0.04), ring(0.95, 0.042)]
            const nd = pick(lod, [4, 2, 1])
            for (let i = 1; i <= nd; i++) { const a = i / (nd + 0.5) * Math.PI / 2; rings.push(ring(0.95 * Math.cos(a), 0.042 + 0.1 * hh * Math.sin(a))) }
            shell = loft(rings)
        }
        return result([{...shell, group: 'lamp'}], {back: anchor([0, 0, 0], [0, 0, -1]), lens: anchor([0, 0, 0.05], [0, 0, 1])}, 40)
    },
    connectors: (): Connector[] => [cellConnector('nz-0-0', [0, 0, 0], [0, 0, -1], [0, 1, 0])],
}

