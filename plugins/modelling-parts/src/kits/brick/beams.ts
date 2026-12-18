/**
 * The beam family: a studded beam (a brick one stud wide with holes across it), a studless beam with rounded ends,
 * the cross axle, the pin, and a wheel with its tyre. Metres. Holes are real geometry.
 *
 * Connectors (size `std`):
 * - a round hole k offers `pin-k-f` / `pin-k-b` (kind `pin-hole`) and `axle-k-f` / `axle-k-b` (kind `axle-hole`, a
 *   bearing: any roll); a cross hole only `axle-k-f` / `axle-k-b`, roll in 90 degree steps. `f` faces along the
 *   hole's axis (+z on a studded beam, +y on a studless one), `b` against it. All sit at the hole's middle.
 * - an axle has `station-k` every pitch along it (kind `axle`), facing -y: whatever slides on puts its hole's middle
 *   there. A pin has `end-0` and `end-1` (kind `pin`), the middles of the two holes it joins.
 * - a wheel takes an axle through its cross hole (`axle-f`, `axle-b`) and carries its tyre (`tyre`, kind
 *   `tyre-seat`, a kind that mates with itself; size the wheel size).
 */

import type {Vec3} from '../../types'
import type {Connector, KitPartDefinition} from '../connect'
import {Frame, loft, place, PLAN_Y, Pt, revolved, rotateX, SECTION_Z, Shell, fromMesh} from '../../std/geom'
import {pick} from '../../std/geom'
import {anchor, int, result, schema, sized, str} from '../../std/schema'
import {revolve} from '../../revolve'
import {AXLE_HOLE_CLEAR, AXLE_SIZE, BEAM_T, BEAM_W, BRICK_H, COUNTERBORE_D, COUNTERBORE_DEPTH, GAP, HOLE_D, HOLE_Y, PIN_COLLAR_D, PIN_COLLAR_W, PIN_D, PITCH, PLATE_H, WHEEL_SIZES} from './dims'
import {body, boxProfile, cells, count, gridConnectors} from './body'
import {annulusCell, axleSection, consistent, cornerAngles, extrudeRegion, gridAt, rayPolygon, rectRay, stud, symmetricAngles} from './shapes'

const uniform = (n: number) => Array.from({length: n}, (_, i) => i / n * Math.PI * 2)
const circleRay = (r: number) => (a: number): Pt => [r * Math.cos(a), r * Math.sin(a)]

/** Connectors of a hole: pin and axle on a round hole, axle (keyed) on a cross hole. */
function holeConnectors(k: number, position: Vec3, axis: Vec3, up: Vec3, cross: boolean): Connector[] {
    const out: Connector[] = []
    for (const [s, n] of [['f', axis], ['b', axis.map(v => -v) as Vec3]] as [string, Vec3][]) {
        if (!cross) out.push({name: `pin-${k}-${s}`, position, normal: n, up, kind: 'pin-hole', size: AXLE_SIZE})
        out.push({name: `axle-${k}-${s}`, position, normal: n, up, kind: 'axle-hole', size: AXLE_SIZE, ...(cross ? {rollStep: 90} : {})})
    }
    return out
}

// ---- studded beam

export interface BeamBrickParams {length: number, lod?: number}

const beamBrickHoles = (N: number) => Array.from({length: N - 1}, (_, k) => gridAt(k, N - 1))

/**
 * A studded beam: a brick one stud wide and `length` studs long (along x) with a round hole across it (along z)
 * between every two studs, 5.8 mm above its base. A plate-high cup at the bottom (with its posts) takes the studs
 * below; the holed part sits on it.
 */
export const beamBrick: KitPartDefinition<BeamBrickParams> = {
    id: 'kit/brick/beam-brick',
    title: 'Studded beam: a 1 x N brick with holes across it',
    tags: ['beam', 'studded beam', 'brick with holes', 'technical', 'kit'],
    params: schema({length: int('Studs along x (2 or more); holes between them.', {minimum: 2})}, ['length']),
    build(p) {
        const N = count('length', p.length, 2), lod = Math.round(p.lod ?? 0)
        const hx = N * PITCH / 2 - GAP, hz = PITCH / 2 - GAP
        // the bottom: a plate-high cup without studs; the top: the holed region, extruded across z
        const shells: Shell[] = body(N, 1, boxProfile(1, PLATE_H), PLATE_H, [], p.lod)
        const xs = beamBrickHoles(N)
        const polys: Pt[][] = [
            [[-hx, PLATE_H], [xs[0] - PITCH / 2, PLATE_H], [xs[0] - PITCH / 2, BRICK_H], [-hx, BRICK_H]],
            [[xs[xs.length - 1] + PITCH / 2, PLATE_H], [hx, PLATE_H], [hx, BRICK_H], [xs[xs.length - 1] + PITCH / 2, BRICK_H]],
        ]
        const cell = rectRay(-PITCH / 2, PITCH / 2, PLATE_H - HOLE_Y, BRICK_H - HOLE_Y)
        if (lod >= 2) {
            polys.push([[xs[0] - PITCH / 2, PLATE_H], [xs[xs.length - 1] + PITCH / 2, PLATE_H], [xs[xs.length - 1] + PITCH / 2, BRICK_H], [xs[0] - PITCH / 2, BRICK_H]])
        } else {
            const corners: Pt[] = [[PITCH / 2, PLATE_H - HOLE_Y], [PITCH / 2, BRICK_H - HOLE_Y]]
            const angles = symmetricAngles([...uniform(pick(p.lod, [24, 16, 8])), ...cornerAngles(corners)])
            for (const x of xs) polys.push(...annulusCell([x, HOLE_Y], angles, cell, circleRay(HOLE_D / 2)))
        }
        shells.push(extrudeRegion(polys, SECTION_Z, -hz, hz, 'beam'))
        if (lod < 2) for (const [i] of cells(N, 1)) shells.push(studAt(gridAt(i, N), p.lod))
        return result(shells, {base: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, BRICK_H, 0], [0, 1, 0])}, 30)
    },
    connectors(p) {
        const N = count('length', p.length, 2)
        return [
            ...gridConnectors(N, 1, BRICK_H, cells(N, 1), cells(N, 1)),
            ...beamBrickHoles(N).flatMap((x, k) => holeConnectors(k, [x, HOLE_Y, 0], [0, 0, 1], [1, 0, 0], false)),
        ]
    },
}

const studAt = (x: number, lod: number | undefined) => stud(x, BRICK_H, 0, lod)

// ---- studless beam

export interface BeamParams {holes: number, holeShape?: 'round' | 'cross' | 'cross-ends', lod?: number}

const isCross = (p: BeamParams, k: number, N: number) => {
    const s = p.holeShape ?? 'round'
    return s === 'cross' || (s === 'cross-ends' && (k === 0 || k === N - 1))
}

/**
 * A studless beam lying flat: `holes` holes one pitch apart along x, through its thickness (y, 7.4 mm), rounded
 * ends. Round holes have a counterbore at both faces at LOD 0; `holeShape` makes all holes, or the end ones,
 * cross holes for an axle.
 */
export const beam: KitPartDefinition<BeamParams> = {
    id: 'kit/brick/beam',
    title: 'Studless beam with round or cross holes',
    tags: ['beam', 'studless beam', 'link', 'arm', 'technical', 'kit'],
    params: schema({
        holes: int('Number of holes along x (1 or more).', {minimum: 1}),
        holeShape: str('round, cross (every hole), or cross-ends (the two end holes). Default round.', ['round', 'cross', 'cross-ends']),
    }, ['holes']),
    build(p) {
        const N = count('holes', p.holes), lod = Math.round(p.lod ?? 0)
        const hw = BEAM_W / 2, half = PITCH / 2
        const cross = axleSection(p.lod, AXLE_HOLE_CLEAR)
        const anyCross = Array.from({length: N}, (_, k) => isCross(p, k, N)).some(Boolean)
        const angles = symmetricAngles([...uniform(pick(p.lod, [24, 16, 8])), ...cornerAngles([[half, hw]]), ...(anyCross ? cornerAngles(cross) : [])])
        const layer = (bore: boolean): Pt[][] => {
            const polys: Pt[][] = []
            for (let k = 0; k < N; k++) {
                const x = gridAt(k, N), left = k === 0, right = k === N - 1
                const rect = rectRay(-half, half, -hw, hw)
                const outer = (a: number): Pt => (left && Math.cos(a) < -1e-12) || (right && Math.cos(a) > 1e-12) ? [hw * Math.cos(a), hw * Math.sin(a)] : rect(a)
                const hole = isCross(p, k, N) ? (a: number) => rayPolygon(cross, a) : circleRay((bore ? COUNTERBORE_D : HOLE_D) / 2)
                polys.push(...annulusCell([x, 0], angles, outer, hole))
            }
            return polys
        }
        const shells: Shell[] = []
        const counterbore = lod === 0 && !Array.from({length: N}, (_, k) => isCross(p, k, N)).every(Boolean)
        if (counterbore) {
            shells.push(extrudeRegion(layer(true), PLAN_Y, 0, COUNTERBORE_DEPTH, 'beam'))
            shells.push(extrudeRegion(layer(false), PLAN_Y, COUNTERBORE_DEPTH, BEAM_T - COUNTERBORE_DEPTH, 'beam'))
            shells.push(extrudeRegion(layer(true), PLAN_Y, BEAM_T - COUNTERBORE_DEPTH, BEAM_T, 'beam'))
        } else shells.push(extrudeRegion(layer(false), PLAN_Y, 0, BEAM_T, 'beam'))
        return result(shells, {base: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, BEAM_T, 0], [0, 1, 0])}, 30)
    },
    connectors(p) {
        const N = count('holes', p.holes)
        return Array.from({length: N}, (_, k) => holeConnectors(k, [gridAt(k, N), BEAM_T / 2, 0], [0, 1, 0], [1, 0, 0], isCross(p, k, N))).flat()
    },
}

// ---- axle

export interface AxleParams {length: number, lod?: number}

const AXLE_END = BEAM_T / 2
const axleLength = (N: number) => N * PITCH - (PITCH - BEAM_T)

/**
 * A cross axle along +y from its end at y = 0, `length` pitches long less the gap of one beam (so it ends flush
 * with the outer faces of `length` studless beams side by side).
 */
export const axle: KitPartDefinition<AxleParams> = {
    id: 'kit/brick/axle',
    title: 'Cross axle, N pitches long',
    tags: ['axle', 'cross axle', 'shaft', 'technical', 'kit'],
    params: schema({length: int('Length in pitches (2 or more).', {minimum: 2})}, ['length']),
    build(p) {
        const N = count('length', p.length, 2), len = axleLength(N)
        const sec = axleSection(p.lod)
        return result([loft([place(sec, PLAN_Y, 0), place(sec, PLAN_Y, len)], {group: 'axle'})],
            {start: anchor([0, 0, 0], [0, -1, 0]), end: anchor([0, len, 0], [0, 1, 0])}, 30)
    },
    connectors(p) {
        const N = count('length', p.length, 2)
        return Array.from({length: N}, (_, k) => ({name: `station-${k}`, position: [0, AXLE_END + k * PITCH, 0] as Vec3, normal: [0, -1, 0] as Vec3,
            up: [1, 0, 0] as Vec3, kind: 'axle', size: AXLE_SIZE, rollStep: 90}))
    },
}

// ---- pin

export interface PinParams {lod?: number}

const PIN_LEN = 2 * BEAM_T + (PITCH - BEAM_T)

/** A friction pin along +y joining two studless beams: a shaft through both holes and a collar in the counterbores. */
export const pin: KitPartDefinition<PinParams> = {
    id: 'kit/brick/pin',
    title: 'Pin joining two holes',
    tags: ['pin', 'peg', 'joint', 'technical', 'kit'],
    params: schema({}),
    build(p) {
        const r = PIN_D / 2, rc = PIN_COLLAR_D / 2, c = 0.3e-3, m = PIN_LEN / 2
        const prof: Pt[] = [[0, 0], [r - c, 0], [r, c], [r, m - PIN_COLLAR_W / 2], [rc, m - PIN_COLLAR_W / 2], [rc, m + PIN_COLLAR_W / 2], [r, m + PIN_COLLAR_W / 2], [r, PIN_LEN - c], [r - c, PIN_LEN], [0, PIN_LEN]]
        return result([revolved(prof, pick(p.lod, [24, 12, 8]), 'pin')], {start: anchor([0, 0, 0], [0, -1, 0]), end: anchor([0, PIN_LEN, 0], [0, 1, 0])}, 30)
    },
    connectors: () => [
        {name: 'end-0', position: [0, AXLE_END, 0], normal: [0, -1, 0], up: [1, 0, 0], kind: 'pin', size: AXLE_SIZE},
        {name: 'end-1', position: [0, PIN_LEN - AXLE_END, 0], normal: [0, 1, 0], up: [1, 0, 0], kind: 'pin', size: AXLE_SIZE},
    ],
}

// ---- wheel and tyre

export interface WheelParams {size?: string, lod?: number}

const wheelSize = (p: WheelParams) => sized('wheel', WHEEL_SIZES, p.size ?? '18x6')
const FLANGE = 0.6e-3, FLANGE_W = 0.8e-3
const HUB_R = 3.6e-3
const AXIS_Z: Frame = SECTION_Z

/** Turn a shell built about +y (revolved) to lie about +z. */
const toZ = (s: Shell) => consistent(rotateX(s, Math.PI / 2))

/**
 * A wheel about the z axis, centred on the origin: a hub with a cross hole for the axle, a web, and a rim whose
 * flanges hold the tyre. Size by name (tyre diameter x width, mm): 18x6, 24x8, 30x14, 43x14.
 */
export const wheel: KitPartDefinition<WheelParams> = {
    id: 'kit/brick/wheel',
    title: 'Wheel (rim and hub) on a cross axle',
    tags: ['wheel', 'rim', 'hub', 'vehicle', 'kit'],
    params: schema({size: str(`Wheel size: ${Object.keys(WHEEL_SIZES).join(', ')} (tyre diameter x width, mm). Default 18x6.`, Object.keys(WHEEL_SIZES))}),
    build(p) {
        const s = wheelSize(p), w = s.width, rimR = s.rim / 2, rimIn = rimR - 1.2e-3
        const n = pick(p.lod, [48, 24, 12])
        const cross = axleSection(p.lod, AXLE_HOLE_CLEAR)
        const angles = symmetricAngles([...uniform(pick(p.lod, [24, 16, 8])), ...cornerAngles(cross)])
        const hub = extrudeRegion(annulusCell([0, 0], angles, circleRay(HUB_R), a => rayPolygon(cross, a)), AXIS_Z, -w / 2, w / 2, 'hub')
        // the web: a disc from inside the hub to inside the rim, a third of the width
        const wt = w * 0.35, ro = rimIn + 0.2e-3, ri = HUB_R - 0.2e-3
        const web = extrudeRegion(annulusCell([0, 0], uniform(n), circleRay(ro), circleRay(ri)), AXIS_Z, -wt / 2, wt / 2, 'web')
        const rimProf: Pt[] = [[rimIn, -w / 2], [rimR + FLANGE, -w / 2], [rimR + FLANGE, -w / 2 + FLANGE_W], [rimR, -w / 2 + FLANGE_W],
            [rimR, w / 2 - FLANGE_W], [rimR + FLANGE, w / 2 - FLANGE_W], [rimR + FLANGE, w / 2], [rimIn, w / 2]]
        const rim = toZ({...fromMesh(revolve({profile: rimProf, segments: n, closed: true}).mesh), group: 'rim'})
        return result([hub, web, rim], {centre: anchor([0, 0, 0], [0, 0, 1])}, 30)
    },
    connectors(p) {
        wheelSize(p)
        const size = p.size ?? '18x6'
        return [
            {name: 'axle-f', position: [0, 0, 0], normal: [0, 0, 1], up: [1, 0, 0], kind: 'axle-hole', size: AXLE_SIZE, rollStep: 90},
            {name: 'axle-b', position: [0, 0, 0], normal: [0, 0, -1], up: [1, 0, 0], kind: 'axle-hole', size: AXLE_SIZE, rollStep: 90},
            {name: 'tyre', position: [0, 0, 0], normal: [0, 0, 1], up: [1, 0, 0], kind: 'tyre-seat', size},
        ]
    },
}

/**
 * A tyre about the z axis for a wheel of the same size: from the rim's seat out to the tyre diameter, between the
 * rim's flanges, rounded shoulders; a block tread at LOD 0.
 */
export const tyre: KitPartDefinition<WheelParams> = {
    id: 'kit/brick/tyre',
    title: 'Tyre for a wheel of the same size',
    tags: ['tyre', 'tire', 'wheel', 'vehicle', 'kit'],
    params: schema({size: str(`Wheel size: ${Object.keys(WHEEL_SIZES).join(', ')}. Default 18x6.`, Object.keys(WHEEL_SIZES))}),
    build(p) {
        const s = wheelSize(p), R = s.tyre / 2, ri = s.rim / 2, tw = s.width - 2 * FLANGE_W
        const rr = Math.min(0.35 * (R - ri), 0.3 * tw), steps = pick(p.lod, [4, 2, 1])
        const prof: Pt[] = [[ri, -tw / 2]]
        for (let k = 0; k <= steps; k++) { const a = -Math.PI / 2 + k / steps * Math.PI / 2; prof.push([R - rr + rr * Math.cos(a), -tw / 2 + rr + rr * Math.sin(a)]) }
        for (let k = 0; k <= steps; k++) { const a = k / steps * Math.PI / 2; prof.push([R - rr + rr * Math.cos(a), tw / 2 - rr + rr * Math.sin(a)]) }
        prof.push([ri, tw / 2])
        const lod = Math.round(p.lod ?? 0)
        let angles: number[]
        let modulate: ((j: number, a: number) => number) | undefined
        if (lod === 0) {
            // blocks: per band a land from 0 to 0.5 and a groove from 0.52 to 0.98 of the band
            const B = 24, d = 2 * Math.PI / B, depth = Math.min(0.5e-3, 0.1 * (R - ri))
            angles = []
            for (let b = 0; b < B; b++) angles.push(b * d, (b + 0.5) * d, (b + 0.52) * d, (b + 0.98) * d)
            modulate = (j, a) => {
                if (prof[j][0] < R - 1e-9) return 0
                const f = a / d - Math.floor(a / d + 1e-9)
                return f > 0.51 ? -depth : 0
            }
        } else angles = uniform(pick(p.lod, [48, 32, 16]))
        const mesh = revolve({profile: prof, angles, modulate, closed: true}).mesh
        return result([toZ({...fromMesh(mesh), group: 'tyre'})], {centre: anchor([0, 0, 0], [0, 0, 1])}, 40)
    },
    connectors(p) {
        wheelSize(p)
        const size = p.size ?? '18x6'
        return [{name: 'rim', position: [0, 0, 0], normal: [0, 0, -1], up: [1, 0, 0], kind: 'tyre-seat', size}]
    },
}

