/**
 * Flying surfaces: NACA 4-digit sections, a wing (also a tailplane or a fin) on a root plate that snaps to the grid,
 * and a propeller with twisted, cambered blades.
 */

import type {Connector, KitPartDefinition} from '../connect'
import type {Vec3} from '../../types'
import {loft, pick, Pt, revolved, rotateY, Shell, transformShell} from '../../std/geom'
import {anchor, int, num, result, schema, str} from '../../std/schema'
import {cellConnector, cells, PROP_SHAFT, roundedBox, U} from './grid'

/**
 * A NACA 4-digit section (`2412`: 2 % camber at 40 % chord, 12 % thick) of unit chord, x from the leading edge (0) to
 * the trailing edge (1), as a closed counter-clockwise outline: trailing edge, upper surface to the leading edge,
 * lower surface back. `n` cosine-spaced stations per surface (2n points). Thickness
 * yt = 5t (0.2969 sqrt(x) - 0.1260 x - 0.3516 x^2 + 0.2843 x^3 - 0.1036 x^4) (the closed trailing edge form of the
 * last coefficient), laid perpendicular to the camber line yc = m/p^2 (2px - x^2) ahead of p and
 * m/(1-p)^2 ((1 - 2p) + 2px - x^2) behind it (Jacobs, Ward and Pinkerton, NACA Report 460, 1933; SOURCES.md).
 * `thickness` overrides the last two digits (a fraction of chord).
 */
export function naca4(code: string, n: number, thickness?: number): Pt[] {
    if (!/^\d{4}$/.test(code)) throw new Error(`airfoil must be a NACA 4-digit code like 2412, got "${code}"`)
    const m = Number(code[0]) / 100, p = Number(code[1]) / 10, t = thickness ?? Number(code.slice(2)) / 100
    if (t <= 0) throw new Error('airfoil thickness must be positive')
    const yt = (x: number) => 5 * t * (0.2969 * Math.sqrt(x) - 0.1260 * x - 0.3516 * x ** 2 + 0.2843 * x ** 3 - 0.1036 * x ** 4)
    const camber = (x: number): [number, number] => {
        if (m === 0 || p === 0) return [0, 0]
        return x < p ? [m / p ** 2 * (2 * p * x - x * x), 2 * m / p ** 2 * (p - x)] : [m / (1 - p) ** 2 * (1 - 2 * p + 2 * p * x - x * x), 2 * m / (1 - p) ** 2 * (p - x)]
    }
    const surf = (x: number, side: 1 | -1): Pt => {
        const [yc, dy] = camber(x), th = Math.atan(dy), h = yt(x)
        return [x - side * h * Math.sin(th), yc + side * h * Math.cos(th)]
    }
    const xs = Array.from({length: n + 1}, (_, i) => (1 - Math.cos(Math.PI * i / n)) / 2)
    const out: Pt[] = []
    for (let i = n; i >= 0; i--) out.push(surf(xs[i], 1)) // trailing edge -> leading edge, upper
    for (let i = 1; i < n; i++) out.push(surf(xs[i], -1)) // leading edge -> trailing edge, lower (the TE point is shared)
    return out
}

// ---- wing

export interface WingParams {
    chord?: number, rootCells?: number, span?: number, taper?: number, sweep?: number, dihedral?: number,
    airfoil?: string, side?: 'right' | 'left', lod?: number
}

const PLATE = 0.02

/**
 * A wing panel (or a tailplane, or a fin) on a root plate: the plate is `chord` cells along z by `rootCells` cells
 * across (y; one cell is drawn as a fairing just deeper than the section), its inboard face at x = 0 with a connector
 * per cell, `root-<a>-<b>` (a across, b along the chord from the
 * trailing edge). The panel runs out along +x (`side` right) or -x (left, mirrored), leading edge forward (+z), chord
 * plane at y = 0, NACA 4-digit section, tapered, swept at the leading edge and with dihedral. For a fin, attach a right
 * panel to a top face with roll 270.
 */
export const wing: KitPartDefinition<WingParams> = {
    id: 'kit/vehicle/wing',
    title: 'Wing, tailplane or fin (NACA 4-digit section)',
    tags: ['vehicle', 'kit', 'wing', 'tailplane', 'stabiliser', 'fin', 'airfoil', 'aircraft'],
    params: schema({
        chord: int('Root chord in cells (0.25 m). Default 4.', {minimum: 1, default: 4}),
        rootCells: int('Root plate height in cells (2 centres a fin on a 2-cell wide top). Default 1.', {minimum: 1, maximum: 4, default: 1}),
        span: num('Panel length out from the root plate, metres. Default 2.5.', {default: 2.5}),
        taper: num('Tip chord over root chord, 0.2 to 1. Default 0.6.', {default: 0.6}),
        sweep: num('Leading edge sweep back, degrees. Default 3.', {default: 3}),
        dihedral: num('Dihedral, degrees. Default 3.', {default: 3}),
        airfoil: str('NACA 4-digit section. Default 2412.', undefined, {default: '2412'}),
        side: str('right (out along +x) or left (along -x, mirrored). Default right.', ['right', 'left'], {default: 'right'}),
    }),
    build(p) {
        const nc = cells('chord', p.chord, 4), nr = cells('rootCells', p.rootCells, 1, 4)
        const C = nc * U, span = p.span ?? 2.5, taper = p.taper ?? 0.6
        if (!(span > 0)) throw new Error('span must be positive')
        if (!(taper >= 0.2 && taper <= 1)) throw new Error('taper must be 0.2 to 1')
        const sweep = (p.sweep ?? 3) * Math.PI / 180, dih = (p.dihedral ?? 3) * Math.PI / 180
        const sec = naca4(p.airfoil ?? '2412', pick(p.lod, [24, 12, 6]))
        const tc = Number((p.airfoil ?? '2412').slice(2)) / 100
        // a section of chord c with its leading edge at (x, y, zLE), thickness scaled by k
        const ring = (x: number, y: number, zLE: number, c: number, k = 1): Vec3[] => sec.map(([u, v]) => [x, y + v * c * k, zLE - u * c])
        const at = (s: number) => ({x: PLATE - 0.005 + s * span, y: s * span * Math.tan(dih), zLE: C / 2 - s * span * Math.tan(sweep), c: C * (1 - (1 - taper) * s)})
        const rings: Vec3[][] = []
        const stations = pick(p.lod, [4, 2, 1])
        for (let i = 0; i <= stations; i++) { const q = at(i / stations); rings.push(ring(q.x, q.y, q.zLE, q.c)) }
        // a rounded tip: the last section shrinks in thickness over half its thickness
        const tip = at(1), tipN = pick(p.lod, [3, 2, 0])
        for (let i = 1; i <= tipN; i++) {
            const a = i / (tipN + 0.5) * Math.PI / 2, r = tc * tip.c / 2
            rings.push(ring(tip.x + r * Math.sin(a), tip.y, tip.zLE - tip.c * 0.03 * (1 - Math.cos(a)), tip.c * (1 - 0.06 * (1 - Math.cos(a))), Math.cos(a)))
        }
        const panel = loft(rings, {group: 'wing'})
        // root plate: thickness along x, swapped from a box lying in the ground plane. One cell high it is a fairing a
        // little deeper than the root section (its connector is at the chord plane); over more cells it spans them all
        const ph = nr === 1 ? Math.min(U, Math.max(0.05, 1.6 * tc * C)) : nr * U
        const plate = transformShell(roundedBox(ph, PLATE, C + 0.02, 0.006, p.lod, 0, 'root'), q => [q[1], q[0], q[2]])
        const mirror = p.side === 'left'
        const shells: Shell[] = [{...plate, group: 'root'}, panel].map(s => mirror ? {...transformShell(s, q => [-q[0], q[1], q[2]]), group: s.group} : s)
        const sx = mirror ? -1 : 1
        return result(shells, {
            root: anchor([0, 0, 0], [-sx, 0, 0]), tip: anchor([sx * (tip.x + tc * tip.c / 2), tip.y, tip.zLE - tip.c / 2], [sx, 0, 0]),
            leadingEdge: anchor([sx * PLATE, 0, C / 2], [0, 0, 1]),
        }, 35)
    },
    connectors(p) {
        const nc = cells('chord', p.chord, 4), nr = cells('rootCells', p.rootCells, 1, 4)
        const sx = p.side === 'left' ? -1 : 1
        const out: Connector[] = []
        for (let a = 0; a < nr; a++) for (let b = 0; b < nc; b++)
            out.push(cellConnector(`root-${a}-${b}`, [0, -nr * U / 2 + (a + 0.5) * U, -nc * U / 2 + (b + 0.5) * U], [-sx, 0, 0], [0, 1, 0]))
        return out
    },
}

// ---- propeller

export interface PropellerParams {diameter?: number, pitch?: number, blades?: number, lod?: number}

/**
 * A tractor propeller round +y (thrust along +y): a spinner and `blades` blades, each lofted from cambered sections
 * (NACA 44xx, 18 % thick at the root to 6 % at the tip) twisted to the blade angle atan(pitch / (2 pi r)) of a
 * fixed-pitch propeller. The hub (`axle-hole`, size prop-shaft) is the spinner's back face at y = 0.
 */
export const propeller: KitPartDefinition<PropellerParams> = {
    id: 'kit/vehicle/propeller',
    title: 'Propeller (twisted blades, spinner)',
    tags: ['vehicle', 'kit', 'propeller', 'prop', 'aircraft', 'airboat', 'hovercraft'],
    params: schema({
        diameter: num('Tip diameter, metres. Default 1.6.', {default: 1.6}),
        pitch: num('Geometric pitch (advance per turn), metres. Default 1.2.', {default: 1.2}),
        blades: int('Number of blades, 2 to 6. Default 2.', {minimum: 2, maximum: 6, default: 2}),
    }),
    build(p) {
        const D = p.diameter ?? 1.6, pitch = p.pitch ?? 1.2, n = Math.round(p.blades ?? 2)
        if (!(D > 0.2)) throw new Error('diameter must be over 0.2 m')
        if (n < 2 || n > 6) throw new Error('blades must be 2 to 6')
        const R = D / 2, rs = Math.max(0.05, 0.065 * D), Ls = 2.2 * rs
        // spinner: a back plate then an ogive to the nose
        const ns = pick(p.lod, [8, 5, 3])
        const prof: Pt[] = [[0, 0], [rs, 0]]
        for (let i = 0; i <= ns; i++) { const a = i / ns * Math.PI / 2; prof.push([rs * Math.cos(a) ** 0.8 * (i === ns ? 0 : 1), 0.02 + (Ls - 0.02) * Math.sin(a)]) }
        prof.pop(); prof.push([0, Ls])
        const shells: Shell[] = [{...revolved(prof, pick(p.lod, [32, 20, 12])), group: 'spinner'}]
        const yh = 0.42 * Ls, cmax = 0.08 * D
        const sec = (k: number) => naca4('4412', pick(p.lod, [14, 8, 5]), 0.18 - 0.12 * k)
        const stations = pick(p.lod, [10, 6, 3])
        const blade: Vec3[][] = []
        for (let i = 0; i <= stations; i++) {
            const x = 0.06 + 0.94 * i / stations, r = Math.max(0.8 * rs, x * R)
            const c = cmax * (0.75 + 0.9 * x - 1.05 * x * x)
            const beta = Math.atan(pitch / (2 * Math.PI * r))
            // blade along +x; rotation towards -z; chord at beta to the disc, suction side forward (+y)
            const d: Vec3 = [0, Math.sin(beta), -Math.cos(beta)], nrm: Vec3 = [0, Math.cos(beta), Math.sin(beta)]
            blade.push(sec(x).map(([u, v]) => {
                const a = (0.3 - u) * c, b = v * c
                return [r, yh + a * d[1] + b * nrm[1], a * d[2] + b * nrm[2]] as Vec3
            }))
        }
        const one = loft(blade, {group: 'blades'})
        for (let k = 0; k < n; k++) shells.push({...rotateY(one, k / n * Math.PI * 2), group: 'blades'})
        return result(shells, {hub: anchor([0, 0, 0], [0, -1, 0]), nose: anchor([0, Ls, 0], [0, 1, 0])}, 30)
    },
    connectors: () => [{name: 'hub', position: [0, 0, 0], normal: [0, -1, 0], up: [1, 0, 0], kind: 'axle-hole', size: PROP_SHAFT}],
}
