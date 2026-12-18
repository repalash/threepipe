/**
 * Radial parts of the rocket kit: fins, landing legs and solid boosters. Each has one `radial-in` node facing -x;
 * mated to a tank's `radial-out` node it stands upright (+y up) with its body out along the node's normal.
 */

import type {Vec3} from '../../types'
import {loft, pick, rotateZ, Shell, translate} from '../../std/geom'
import {anchor, bool, num, result, schema} from '../../std/schema'
import type {KitPartDefinition} from '../connect'
import {nacaOutline, noseProfile} from './profiles'
import {box, lathe, radialIn, rod} from './shared'

// ---- fin

export interface FinParams {rootChord?: number, tipChord?: number, span?: number, sweep?: number, thickness?: number, lod?: number}

const finDefaults = (p: FinParams) => {
    const cr = p.rootChord ?? 1, ct = p.tipChord ?? 0.4 * cr
    return {cr, ct, span: p.span ?? 0.6 * cr, sweep: p.sweep ?? cr - ct, t: p.thickness ?? 0.06}
}

/**
 * A trapezoid fin: root chord along +y at x = 0 (trailing edge at y = 0, leading edge up), span out along +x, the
 * leading edge swept back by `sweep` (default: a straight trailing edge, a clipped delta). Sections are NACA 00xx at
 * `thickness` of the local chord. Its `root` node is at the middle of the root chord.
 */
export const fin: KitPartDefinition<FinParams> = {
    id: 'kit/rocket/fin',
    title: 'Fin (trapezoid planform, NACA 00xx section)',
    tags: ['rocket', 'fin', 'stabiliser', 'kit'],
    params: schema({
        rootChord: num('Root chord along +y, metres. Default 1.'),
        tipChord: num('Tip chord, metres. Default 0.4 x the root chord.'),
        span: num('Span out from the body (+x), metres. Default 0.6 x the root chord.'),
        sweep: num('How far the tip leading edge sits below the root leading edge, metres. Default root - tip chord (a straight trailing edge).'),
        thickness: num('Thickness over chord (NACA 00xx). Default 0.06.', {minimum: 0.01, maximum: 0.3}),
    }),
    build(p) {
        const f = finDefaults(p)
        const m = pick(p.lod, [12, 6, 3]), outline = nacaOutline(f.t, m)
        const embed = Math.min(0.03 * f.span, 0.02)
        const section = (x: number, yLE: number, c: number): Vec3[] => outline.map(([u, w]) => [x, yLE - c * u, c * w])
        const shell = loft([section(-embed, f.cr, f.cr), section(f.span, f.cr - f.sweep, f.ct)], {group: 'fin'})
        return result([shell], {root: anchor([0, f.cr / 2, 0], [-1, 0, 0]), tip: anchor([f.span, f.cr - f.sweep - f.ct / 2, 0], [1, 0, 0])}, 30)
    },
    connectors: p => [radialIn([0, finDefaults(p).cr / 2, 0], 'root')],
}

// ---- landing leg

export interface LegParams {length?: number, deployed?: boolean, angle?: number, lod?: number}

export function legLayout(p: LegParams) {
    const L = p.length ?? 2.5, k = L / 2.5
    const theta = (p.deployed ?? true ? Math.max(5, Math.min(60, p.angle ?? 35)) : 3) * Math.PI / 180
    const hinge: Vec3 = [0.08 * k, 0, 0]
    const dir: Vec3 = [Math.sin(theta), -Math.cos(theta), 0]
    const foot: Vec3 = [hinge[0] + L * dir[0], hinge[1] + L * dir[1], 0]
    const pad = {r: 0.16 * k, h: 0.05 * k}
    // the damper's bracket on the body, this far under the hinge: the body must reach down to it
    const bracket = 0.12 * L + 0.06 * k
    return {L, k, theta, hinge, dir, foot, pad, bracket, deployed: p.deployed ?? true}
}

/**
 * A landing leg hinged at the top: a housing on the body (its `mount` node at the origin), an A-frame strut out and
 * down to a foot pad, and a telescopic damper from a bracket on the body under the hinge (`legLayout().bracket` below
 * it: mount the leg at least that high on the tank) to 40 % down the strut. `deployed: false` folds it along
 * the body (the pad turned flat against it).
 */
export const landingLeg: KitPartDefinition<LegParams> = {
    id: 'kit/rocket/landing-leg',
    title: 'Landing leg (folded or deployed)',
    tags: ['rocket', 'landing leg', 'leg', 'lander', 'kit'],
    params: schema({
        length: num('Strut length from the hinge to the foot, metres. Default 2.5.'),
        deployed: bool('Deployed (out and down) or folded along the body. Default true.'),
        angle: num('Deployed angle of the strut from vertical, degrees (5 to 60). Default 35.', {minimum: 5, maximum: 60}),
    }),
    build(p) {
        const G = legLayout(p), {k, hinge: H, dir, foot: F, L} = G
        const seg = pick(p.lod, [12, 8, 6])
        const shells: Shell[] = [box([-0.03 * k, -0.1 * k, -0.13 * k], [0.14 * k, 0.16 * k, 0.13 * k], 'housing')]
        // A-frame: two struts from either end of the hinge to the foot
        for (const z of [-0.09 * k, 0.09 * k]) shells.push(rod([H[0], H[1], z], F, 0.035 * k, seg, 'strut'))
        // damper: a lower bracket on the body, a cylinder and a rod to the strut
        const B: Vec3 = [0.06 * k, -G.bracket, 0]
        const S: Vec3 = [H[0] + 0.4 * L * dir[0], H[1] + 0.4 * L * dir[1], 0]
        shells.push(box([-0.03 * k, B[1] - 0.06 * k, -0.06 * k], [0.1 * k, B[1] + 0.06 * k, 0.06 * k], 'housing'))
        const mid: Vec3 = [(B[0] + S[0]) / 2, (B[1] + S[1]) / 2, 0]
        shells.push(rod(B, mid, 0.045 * k, seg, 'damper'), rod(B, S, 0.024 * k, seg, 'damper'))
        // foot pad on a ball at the strut's end: flat on the ground when deployed, flat on the body when folded
        const padShape = lathe([[0, -G.pad.h], [G.pad.r * 0.85, -G.pad.h], [G.pad.r, -G.pad.h * 0.4], [G.pad.r * 0.5, 0], [0.04 * k, G.pad.h * 0.8], [0, G.pad.h * 0.8]], pick(p.lod, [20, 12, 8]), 'pad')
        shells.push(G.deployed ? translate(padShape, F) : translate(rotateZ(padShape, Math.PI / 2), [F[0] + G.pad.h, F[1], 0]))
        const footY = G.deployed ? F[1] - G.pad.h : F[1] - G.pad.r
        return result(shells, {mount: anchor([0, 0, 0], [-1, 0, 0]), foot: anchor([F[0], footY, 0], [0, -1, 0])}, 35)
    },
    connectors: () => [radialIn([0, 0, 0], 'mount')],
}

// ---- solid booster

export interface BoosterParams {diameter?: number, length?: number, attachAt?: number, standoff?: number, braceAt?: number, lod?: number}

export function boosterLayout(p: BoosterParams) {
    const Db = p.diameter ?? 1, Rb = Db / 2, Lb = p.length ?? 12 * Db
    if (!(Db > 0) || !(Lb > 4 * Db)) throw new Error('booster: diameter must be positive and length more than 4 x the diameter')
    // conical nozzle, 15 degree half-angle, area ratio 8
    const Re = 0.38 * Db, Rt = Re / Math.sqrt(8), Ln = (Re - Rt) / Math.tan(15 * Math.PI / 180)
    const ySkirt = 0.55 * Ln, yCase = ySkirt + 0.45 * Db, noseL = 1.6 * Db, yNose = Lb - noseL
    const s = p.standoff ?? 0.15 * Db
    const yAttach = Math.max(yCase + 0.15 * Db, Math.min(yNose - 0.15 * Db, (p.attachAt ?? 0.5) * Lb))
    return {Db, Rb, Lb, Re, Rt, Ln, ySkirt, yCase, noseL, yNose, s, yAttach}
}

/**
 * A solid booster standing on its nozzle exit (y = 0): a conical nozzle (15 degree half-angle, area ratio 8) out of a
 * flared aft skirt, a segmented casing, a tangent ogive nose, and a pylon out to its `radial-in` node at `attachAt`
 * of its length (plus a forward brace at `braceAt`).
 */
export const booster: KitPartDefinition<BoosterParams> = {
    id: 'kit/rocket/booster',
    title: 'Solid rocket booster (radial)',
    tags: ['rocket', 'booster', 'solid rocket', 'strap-on', 'kit'],
    params: schema({
        diameter: num('Casing diameter, metres. Default 1.'),
        length: num('Length from the nozzle exit to the nose tip, metres. Default 12 x the diameter.'),
        attachAt: num('Height of the radial-in node as a fraction of the length. Default 0.5.', {minimum: 0, maximum: 1}),
        standoff: num('Gap from the casing to the parent, metres. Default 0.15 x the diameter.'),
        braceAt: num('Height of a second (forward) brace as a fraction of the length; 0 for none. Default 0.85.', {minimum: 0, maximum: 1}),
    }),
    build(p) {
        const B = boosterLayout(p), {Db, Rb, Lb} = B
        const seg = pick(p.lod, [40, 24, 14]), tn = 0.02 * Db
        const prof: [number, number][] = [[0, B.ySkirt], [0.58 * Db, B.ySkirt], [Rb, B.yCase]]
        if ((p.lod ?? 0) < 2) {
            // segment joints: shallow V grooves round the casing
            const g = 0.01 * Db
            for (let j = 1; j <= 3; j++) { const y = B.yCase + (B.yNose - B.yCase) * j / 4; prof.push([Rb, y - g], [Rb - g, y], [Rb, y + g]) }
        }
        prof.push(...noseProfile('ogive', B.noseL, Rb, B.yNose, pick(p.lod, [16, 10, 6])))
        const shells: Shell[] = [lathe(prof, seg, 'casing')]
        const yt = B.Ln + 0.25 * Db
        shells.push(lathe([[0, yt], [B.Rt + tn, yt], [B.Rt + tn, B.Ln], [B.Re + tn, 0], [B.Re, 0], [B.Rt, B.Ln], [B.Rt, yt - tn], [0, yt - tn]], seg, 'nozzle'))
        const pylon = (y: number, h: number, w: number) => box([-(Rb + B.s), y - h / 2, -w / 2], [-(Rb - 0.05 * Db), y + h / 2, w / 2], 'pylon')
        shells.push(pylon(B.yAttach, 0.24 * Db, 0.16 * Db))
        const brace = p.braceAt ?? 0.85
        if (brace > 0) {
            const yb = Math.max(B.yCase, Math.min(B.yNose, brace * Lb))
            if (Math.abs(yb - B.yAttach) > 0.3 * Db) shells.push(pylon(yb, 0.1 * Db, 0.1 * Db))
        }
        return result(shells, {exit: anchor([0, 0, 0], [0, -1, 0]), tip: anchor([0, Lb, 0], [0, 1, 0])}, 35)
    },
    connectors(p) {
        const B = boosterLayout(p)
        return [radialIn([-(B.Rb + B.s), B.yAttach, 0])]
    },
}
