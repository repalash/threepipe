/**
 * Stack parts of the rocket kit: the fuel tank (with an optional taper to another class, an adapter), the decoupler
 * ring, the nose cone, the interstage, the payload fairing and the crew capsule. Each stands on +y from y = 0; its
 * `stack-bottom` node is at the bottom and its `stack-top` node, if it has one, at the top, both on the axis.
 *
 * Joint bands: the outer skin of tanks and interstages sits a hair (0.4 % of the diameter) inside the class
 * diameter, with full-diameter bands at the ends, so stacked parts meet on a clean joint at exactly the class size.
 */

import type {Vec3} from '../../types'
import {circle, hollowLoft, pick, place, PLAN_Y, Pt, rect, rotateZ, Shell, translate} from '../../std/geom'
import {anchor, bool, int, num, result, schema, str} from '../../std/schema'
import type {Connector, KitPartDefinition} from '../connect'
import {NOSE_SHAPES, NoseShape, noseProfile} from './profiles'
import {engineLayout} from './engine'
import {around, box, classDiameter, lathe, plateOn, radialRing, SIZE_NAMES, stackBottom, stackTop, turnTo} from './shared'

const D20 = 20 * Math.PI / 180

// ---- tank

export interface TankParams {
    size?: string
    length?: number
    /** Class at the top: a different class makes the top a taper (an adapter). */
    topSize?: string
    taperLength?: number
    /** Radial nodes round the tank (0 for none). */
    radial?: number
    /** Height of the radial ring, 0 (bottom) to 1 (top of the straight wall). */
    radialAt?: number
    /** Angle of the first radial node from +x, degrees. */
    radialPhase?: number
    raceway?: boolean
    lod?: number
}

export interface TankLayout {D0: number, D1: number, L: number, inset: number, band: number, taper: number, yWallTop: number, yRadial: number, rRadial: number}

export function tankLayout(p: TankParams): TankLayout {
    const D0 = classDiameter(p.size), D1 = classDiameter(p.topSize ?? p.size ?? '1.6m')
    const L = p.length ?? 3 * D0
    if (!(L > 0)) throw new Error('length must be a positive number (metres)')
    const inset = 0.004 * D0, band = Math.min(0.05 * D0, L / 8)
    const taper = D0 === D1 ? 0 : Math.min(p.taperLength ?? Math.abs(D0 - D1) / 2 / Math.tan(D20), 0.8 * (L - 2 * band))
    const yWallTop = L - band - taper
    const lo = band + inset, hi = Math.max(lo, yWallTop - inset)
    const yRadial = lo + Math.max(0, Math.min(1, p.radialAt ?? 0.5)) * (hi - lo)
    return {D0, D1, L, inset, band, taper, yWallTop, yRadial, rRadial: D0 / 2 - inset}
}

export const tank: KitPartDefinition<TankParams> = {
    id: 'kit/rocket/tank',
    title: 'Fuel tank (optional taper adapter, radial ring)',
    tags: ['rocket', 'tank', 'fuel tank', 'stage', 'adapter', 'kit'],
    params: schema({
        size: str('Diameter class at the bottom. Default 1.6m.', SIZE_NAMES),
        length: num('Length up +y, metres. Default 3 x the diameter.'),
        topSize: str('Diameter class at the top; a different class tapers the top into an adapter. Default the same as size.', SIZE_NAMES),
        taperLength: num('Length of the taper, metres. Default a 20 degree half-angle cone.'),
        radial: int('Radial nodes round the straight wall (radial-0 .. radial-(n-1)), for boosters, fins and legs. Default 0.', {minimum: 0, maximum: 12}),
        radialAt: num('Height of the radial ring: 0 at the bottom of the straight wall, 1 at its top. Default 0.5.', {minimum: 0, maximum: 1}),
        radialPhase: num('Angle of radial-0 from +x round the axis (counter-clockwise from above), degrees. Default 0.'),
        raceway: bool('A cable raceway down the side. Default true (left out at lod 2).'),
    }),
    build(p) {
        const T = tankLayout(p)
        const {L, inset: i, band: b, yWallTop} = T
        const R0 = T.D0 / 2, R1 = T.D1 / 2, e = 0.006 * T.D0
        const seg = pick(p.lod, [48, 32, 16])
        const prof: Pt[] = [[0, 0], [R0 - e, 0], [R0, e], [R0, b], [R0 - i, b + i], [R0 - i, yWallTop - (T.taper ? 0 : i)]]
        if (!T.taper) prof.push([R0, yWallTop])
        else prof.push([R1 - i, L - b - i], [R1, L - b])
        prof.push([R1, L - e], [R1 - e, L], [0, L])
        const shells: Shell[] = [lathe(prof, seg, 'tank')]
        if ((p.raceway ?? true) && (p.lod ?? 0) < 2) {
            const n = p.radial ?? 0
            const a = ((p.radialPhase ?? 0) + (n ? 180 / n : 90)) * Math.PI / 180
            const r = R0 - i, w = 0.035 * T.D0, d = 0.018 * T.D0
            shells.push(turnTo(box([r - d, b + 2 * i, -w / 2], [r + d, yWallTop - 2 * i, w / 2], 'raceway'), a))
        }
        return result(shells, {bottom: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, L, 0], [0, 1, 0])}, 35)
    },
    connectors(p) {
        const T = tankLayout(p)
        return [
            stackBottom(0, p.size ?? '1.6m'),
            stackTop(T.L, p.topSize ?? p.size ?? '1.6m'),
            ...radialRing('radial', p.radial ?? 0, T.rRadial, T.yRadial, p.radialPhase ?? 0),
        ]
    },
}

// ---- decoupler

export interface DecouplerParams {size?: string, height?: number, lod?: number}

const decouplerHeight = (p: DecouplerParams) => p.height ?? 0.1 * classDiameter(p.size)

/** A short ring with a separation groove round its middle and a row of bolt heads under it. */
export const decoupler: KitPartDefinition<DecouplerParams> = {
    id: 'kit/rocket/decoupler',
    title: 'Decoupler (separation ring)',
    tags: ['rocket', 'decoupler', 'separator', 'stage separation', 'kit'],
    params: schema({size: str('Diameter class. Default 1.6m.', SIZE_NAMES), height: num('Height, metres. Default 0.1 x the diameter.')}),
    build(p) {
        const D = classDiameter(p.size), R = D / 2, h = decouplerHeight(p)
        const g = Math.min(0.012 * D, h / 5), e = 0.004 * D
        const shells: Shell[] = [lathe([[0, 0], [R - e, 0], [R, e], [R, h / 2 - g], [R - g, h / 2], [R, h / 2 + g], [R, h - e], [R - e, h], [0, h]], pick(p.lod, [48, 32, 16]), 'ring')]
        const n = pick(p.lod, [16, 8, 0]), rb = Math.min(0.012 * D, h / 8), lb = 0.012 * D
        for (let k = 0; k < n; k++) {
            const bolt = rotateZ(lathe([[0, 0], [rb, 0], [rb, lb], [0, lb]], 6, 'bolts'), -Math.PI / 2)
            shells.push(turnTo(translate(bolt, [R - lb / 2, h / 4, 0]), (k + 0.5) / n * Math.PI * 2))
        }
        return result(shells, {bottom: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, h, 0], [0, 1, 0])}, 35)
    },
    connectors: p => [stackBottom(0, p.size ?? '1.6m'), stackTop(decouplerHeight(p), p.size ?? '1.6m')],
}

// ---- nose cone

export interface NoseParams {size?: string, shape?: NoseShape, fineness?: number, lod?: number}

const noseLength = (p: NoseParams) => (p.fineness ?? 2.5) * classDiameter(p.size)

/** A nose cone: a short shoulder ring, then a von Karman, LV-Haack or tangent ogive nose of `fineness` x the diameter. */
export const noseCone: KitPartDefinition<NoseParams> = {
    id: 'kit/rocket/nose-cone',
    title: 'Nose cone (von Karman, LV-Haack or tangent ogive)',
    tags: ['rocket', 'nose cone', 'nose', 'ogive', 'von karman', 'kit'],
    params: schema({
        size: str('Diameter class at the base. Default 1.6m.', SIZE_NAMES),
        shape: str('von-karman, lv-haack or ogive (tangent ogive). Default von-karman.', NOSE_SHAPES),
        fineness: num('Nose length over base diameter (not counting the shoulder). Default 2.5.', {minimum: 0.5}),
    }),
    build(p) {
        const D = classDiameter(p.size), R = D / 2, Ln = noseLength(p), hs = 0.06 * D, e = 0.004 * D
        const nose = noseProfile(p.shape ?? 'von-karman', Ln, R, hs, pick(p.lod, [28, 16, 8]))
        const prof: Pt[] = [[0, 0], [R - e, 0], [R, e], ...nose]
        return result([lathe(prof, pick(p.lod, [48, 32, 16]), 'nose')], {bottom: anchor([0, 0, 0], [0, -1, 0]), tip: anchor([0, hs + Ln, 0], [0, 1, 0])}, 35)
    },
    connectors: p => [stackBottom(0, p.size ?? '1.6m')],
}

// ---- interstage

export interface InterstageParams {size?: string, height?: number, lod?: number}

/** Default interstage height: room for a 1.6 m vacuum engine (area ratio 40) of the class, plus 5 % of the diameter. */
export const interstageHeight = (p: InterstageParams) => p.height ?? engineLayout(p.size, 40).H + 0.05 * classDiameter(p.size)

/**
 * An interstage: an open tube with stringers, carrying the stage above it. The upper tank stacks on its `stack-top`;
 * the upper stage's engine hangs inside from its `engine` node, on the same plane facing down (kind stack-bottom).
 */
export const interstage: KitPartDefinition<InterstageParams> = {
    id: 'kit/rocket/interstage',
    title: 'Interstage (open tube round the upper engine)',
    tags: ['rocket', 'interstage', 'skirt', 'adapter', 'kit'],
    params: schema({size: str('Diameter class. Default 1.6m.', SIZE_NAMES), height: num('Height, metres. Default fits a vacuum engine of the class.')}),
    build(p) {
        const D = classDiameter(p.size), R = D / 2, H = interstageHeight(p)
        const i = 0.004 * D, tw = 0.012 * D, b = Math.min(0.05 * D, H / 6), seg = pick(p.lod, [48, 32, 16])
        const ring = (r: number, y: number) => place(circle(r, seg), PLAN_Y, y)
        const tube = (r0: number, r1: number, y0: number, y1: number, g: string) => hollowLoft([ring(r1, y0), ring(r1, y1)], [ring(r0, y0), ring(r0, y1)], g)
        const shells: Shell[] = [tube(R - i - tw, R - i, 0, H, 'skin'), tube(R - i - tw * 1.5, R, 0, b, 'bands'), tube(R - i - tw * 1.5, R, H - b, H, 'bands')]
        const n = pick(p.lod, [24, 12, 0]), w = 0.012 * D
        for (let k = 0; k < n; k++) shells.push(turnTo(box([R - i - tw / 2, b, -w / 2], [R, H - b, w / 2], 'stringers'), (k + 0.5) / n * Math.PI * 2))
        return result(shells, {bottom: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, H, 0], [0, 1, 0])}, 35)
    },
    connectors(p) {
        const H = interstageHeight(p), size = p.size ?? '1.6m'
        return [stackBottom(0, size), stackTop(H, size), {name: 'engine', position: [0, H, 0], normal: [0, -1, 0], up: [1, 0, 0], kind: 'stack-bottom', size}]
    },
}

// ---- fairing

export interface FairingParams {size?: string, bodySize?: string, length?: number, shape?: NoseShape, fineness?: number, lod?: number}

export function fairingLayout(p: FairingParams) {
    const D0 = classDiameter(p.size), D1 = Math.max(D0, classDiameter(p.bodySize ?? p.size ?? '1.6m'))
    const base = 0.05 * D0, flare = D1 > D0 ? (D1 - D0) / 2 / Math.tan(D20) : 0
    const cyl = p.length ?? 1.2 * D1, nose = (p.fineness ?? 1.5) * D1
    return {D0, D1, base, flare, yCyl: base + flare, yNose: base + flare + cyl, H: base + flare + cyl + nose, nose}
}

/**
 * A payload fairing: a base ring of the stack class, a 20 degree flare when the body is a bigger class (a hammerhead),
 * a cylinder and a nose. Closed; the payload stacks on its `payload` node inside, at the base.
 */
export const fairing: KitPartDefinition<FairingParams> = {
    id: 'kit/rocket/fairing',
    title: 'Payload fairing (optional hammerhead flare)',
    tags: ['rocket', 'fairing', 'payload fairing', 'shroud', 'kit'],
    params: schema({
        size: str('Diameter class at the base (the stack node). Default 1.6m.', SIZE_NAMES),
        bodySize: str('Diameter class of the body; bigger than size makes a flared hammerhead fairing. Default the same as size.', SIZE_NAMES),
        length: num('Length of the cylindrical body, metres. Default 1.2 x the body diameter.'),
        shape: str('Nose shape: von-karman, lv-haack or ogive. Default von-karman.', NOSE_SHAPES),
        fineness: num('Nose length over body diameter. Default 1.5.', {minimum: 0.5}),
    }),
    build(p) {
        const F = fairingLayout(p), R0 = F.D0 / 2, R1 = F.D1 / 2, e = 0.004 * F.D0
        const prof: Pt[] = [[0, 0], [R0 - e, 0], [R0, e], [R0, F.base]]
        if (F.flare) prof.push([R1, F.yCyl])
        prof.push(...noseProfile(p.shape ?? 'von-karman', F.nose, R1, F.yNose, pick(p.lod, [28, 16, 8])))
        const shells: Shell[] = [lathe(prof, pick(p.lod, [48, 32, 16]), 'fairing')]
        if ((p.lod ?? 0) < 2) {
            // the separation seams of the two halves: thin rails down both sides of the cylinder
            const w = 0.012 * F.D1, d = 0.004 * F.D1
            for (const a of [0, Math.PI]) shells.push(turnTo(box([R1 - d, F.yCyl + d, -w / 2], [R1 + d, F.yNose, w / 2], 'seams'), a))
        }
        return result(shells, {bottom: anchor([0, 0, 0], [0, -1, 0]), tip: anchor([0, F.H, 0], [0, 1, 0])}, 35)
    },
    connectors: p => [stackBottom(0, p.size ?? '1.6m'), stackTop(0, p.size ?? '1.6m', 'payload')],
}

// ---- capsule

export interface CapsuleParams {size?: string, coneAngle?: number, lod?: number}

export const CAPSULE_SIZES = ['1.6m', '2.4m', '3.2m']
/** The docking tunnel on top is the smallest class. */
const TUNNEL = '0.8m'

export function capsuleLayout(p: CapsuleParams) {
    const size = p.size ?? '2.4m'
    if (!CAPSULE_SIZES.includes(size)) throw new Error(`capsule size "${size}"; sizes: ${CAPSULE_SIZES.join(', ')}`)
    const D = classDiameter(size), R = D / 2
    const alpha = Math.max(15, Math.min(45, p.coneAngle ?? 30)) * Math.PI / 180
    const Rs = 1.2 * D, rr = 0.06 * D
    const beta = Math.asin((R - rr) / (Rs - rr))
    const shoulder: Pt = [R - rr, Rs - (Rs - rr) * Math.cos(beta)]
    const cone0: Pt = [shoulder[0] + rr * Math.cos(alpha), shoulder[1] + rr * Math.sin(alpha)]
    const Rt = classDiameter(TUNNEL) / 2, Rf = Rt + 0.05 * D
    const yDeck = cone0[1] + (cone0[0] - Rf) / Math.tan(alpha)
    const H = yDeck + 0.15 * D
    return {size, D, R, alpha, Rs, rr, beta, shoulder, cone0, Rt, Rf, yDeck, H}
}

/**
 * A crew capsule: a blunt spherical heat shield (radius 1.2 x the diameter), a rounded shoulder, a conical sidewall
 * at `coneAngle` from the axis, a flat forward deck and a docking tunnel of the smallest class. A hatch with a
 * handle and two windows (frames, with the glass as group `window`) stand on the sidewall as real geometry.
 */
export const capsule: KitPartDefinition<CapsuleParams> = {
    id: 'kit/rocket/capsule',
    title: 'Crew capsule (blunt cone, hatch and windows)',
    tags: ['rocket', 'capsule', 'command module', 'crew', 'payload', 'kit'],
    params: schema({
        size: str('Diameter class at the heat shield. Default 2.4m.', CAPSULE_SIZES),
        coneAngle: num('Sidewall half-angle from the axis, degrees (15 to 45). Default 30.', {minimum: 15, maximum: 45}),
    }),
    build(p) {
        const C = capsuleLayout(p), {D, Rs, rr, beta, alpha} = C
        const seg = pick(p.lod, [64, 32, 16]), nc = pick(p.lod, [10, 5, 3]), ns = pick(p.lod, [5, 3, 2])
        const prof: Pt[] = [[0, 0]]
        for (let k = 1; k <= nc; k++) { const a = beta * k / nc; prof.push([Rs * Math.sin(a), Rs - Rs * Math.cos(a)]) }
        // the shoulder arc from the shield to the sidewall, through its widest point (psi = 0: the class diameter)
        const psi0 = -(Math.PI / 2 - beta), psis: number[] = []
        for (let k = 1; k <= ns; k++) psis.push(psi0 + (alpha - psi0) * k / ns)
        if (!psis.some(a => Math.abs(a) < 1e-9)) psis.push(0)
        psis.sort((a, b) => a - b)
        for (const psi of psis) prof.push([C.shoulder[0] + rr * Math.cos(psi), C.shoulder[1] + rr * Math.sin(psi)])
        const e = 0.01 * D
        prof.push([C.Rf, C.yDeck], [C.Rt + e, C.yDeck], [C.Rt, C.yDeck + e], [C.Rt, C.H - e], [C.Rt - e, C.H], [0, C.H])
        const shells: Shell[] = [lathe(prof, seg, 'hull')]
        if ((p.lod ?? 0) < 2) {
            // a point on the sidewall at fraction f of its slant, round the axis at angle az, with its tangent frame
            const onCone = (f: number, az: number) => {
                const r = C.cone0[0] + (C.Rf - C.cone0[0]) * f, y = C.cone0[1] + (C.yDeck - C.cone0[1]) * f, d = around(az)
                const n: Vec3 = [Math.cos(alpha) * d[0], Math.sin(alpha), Math.cos(alpha) * d[2]]
                const v: Vec3 = [-Math.sin(alpha) * d[0], Math.cos(alpha), -Math.sin(alpha) * d[2]]
                const u: Vec3 = [-Math.sin(az), 0, -Math.cos(az)]
                return {o: [r * d[0], y, r * d[2]] as Vec3, n, u, v, r}
            }
            const slant = Math.hypot(C.cone0[0] - C.Rf, C.yDeck - C.cone0[1])
            const sag = (r: number, w: number) => r - Math.sqrt(Math.max(0, r * r - w * w / 4)) + 0.003 * D
            const cs = pick(p.lod, [4, 2, 1])
            // hatch: a rounded plate with a handle, facing +x
            const hw = 0.24 * D, hh = Math.min(0.5 * slant, 0.3 * D)
            const h = onCone(0.42, 0), rTop = h.r - (hh / 2) * Math.sin(alpha)
            const proud = 0.012 * D
            shells.push(plateOn(rect(hw, hh, 0.03 * D, cs), h.o, h.u, h.v, h.n, sag(rTop, hw), proud, 'hatch'))
            const ho: Vec3 = [h.o[0] + h.v[0] * hh * 0.25, h.o[1] + h.v[1] * hh * 0.25, h.o[2] + h.v[2] * hh * 0.25]
            shells.push(plateOn(rect(0.09 * D, 0.02 * D, 0.006 * D, cs), ho, h.u, h.v, h.n, -proud + 0.001 * D, proud + 0.015 * D, 'hatch'))
            // two windows either side of the hatch: a raised frame and the glass sunk inside it
            for (const az of [Math.PI / 3, -Math.PI / 3]) {
                const wpt = onCone(0.6, az), ww = 0.1 * D, wh = 0.12 * D, fw = 0.025 * D
                const rT = wpt.r - (wh / 2 + fw) * Math.sin(alpha), below = sag(rT, ww + 2 * fw)
                const ringAt = (outline: Pt[], hgt: number): Vec3[] => outline.map(([a, b]) => [
                    wpt.o[0] + a * wpt.u[0] + b * wpt.v[0] + hgt * wpt.n[0], wpt.o[1] + a * wpt.u[1] + b * wpt.v[1] + hgt * wpt.n[1], wpt.o[2] + a * wpt.u[2] + b * wpt.v[2] + hgt * wpt.n[2]])
                const outer = rect(ww + 2 * fw, wh + 2 * fw, 0.035 * D, cs), inner = rect(ww, wh, 0.02 * D, cs)
                shells.push(hollowLoft([ringAt(outer, -below), ringAt(outer, 0.014 * D)], [ringAt(inner, -below), ringAt(inner, 0.014 * D)], 'window-frame'))
                shells.push(plateOn(inner, wpt.o, wpt.u, wpt.v, wpt.n, below, 0.004 * D, 'window'))
            }
        }
        return result(shells, {bottom: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, C.H, 0], [0, 1, 0])}, 35)
    },
    connectors(p) {
        const C = capsuleLayout(p)
        return [stackBottom(0, C.size), stackTop(C.H, TUNNEL)] as Connector[]
    },
}
