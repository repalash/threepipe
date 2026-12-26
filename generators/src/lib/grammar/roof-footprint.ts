// Roofs on polygon footprints (threepipe's own, not in symbios-shape, whose `Roof` is for boxes: roof.ts): the
// slopes from the straight skeleton of the footprint (skeleton.ts, a port of kendzi-straight-skeleton by way of
// StraightSkeletonNet and straight-skeleton 1.x; footprint.ts), each edge's skeleton face lifted at the pitch. Panels
// are as roof.ts's: flat scopes (`size.z` 0) with local X along the eave (left to right seen from outside), Y up the
// slope, Z the outward normal, the outline a `Polygon` profile in normalized [0, 1]² (X along the eave, Y the eave
// up). With an overhang the footprint is first moved out by it (the miter offset) and the eaves drop by
// `overhang · tan(pitch)`, so the slopes pass over the walls' tops at the footprint, as roof.ts's.
//
// The types on a polygon (a rectangle footprint takes roof.ts's own, but `Flat`):
// - `Hip` (and `Pyramid`, `PyramidHip`, `DutchGable`): a slope per edge, the skeleton's hipped roof (a pyramid on a
//   regular polygon, the hips and valleys of an L or a T);
// - `Gable` (and `OpenGable`, `BoxGable`, `Saltbox`, `Jerkinhead`): the hipped roof with its triangular hip ends made
//   vertical gables where that keeps the two slopes beside them planar: the end's apex moves out onto its eave and
//   the end becomes a `GableEnd` panel standing on the footprint's edge (a `Triangle`; `BoxGable` a `Rectangle`;
//   none for `OpenGable`). A wing end square to its sides gables (the two ends of a rectangle's ridge, an L's wings);
//   an end between skewed sides stays hipped;
// - `Mansard` (and `Gambrel`): two pitches, the primary from the eaves up to the tier (`tier_height` of the longest
//   run, default 0.5) as `LowerSlope`, then the hipped roof of what is left there at the secondary pitch as
//   `UpperSlope`;
// - `Shed`: one plane rising from the front edge (the edge whose normal is nearest local −Z) at the pitch, the walls
//   under it from the other edges (`Back` for the ones facing away, `GableEnd` the others; `Polygon` outlines);
// - `Flat`: the footprint itself at the scope's base (`Slope`): a footprint scope, as `Comp(Faces)`'s `Top`.
// `Butterfly` and `MShaped` have no polygon form here (an `Internal` error says so); `ridge=` is the box's alone.
// Fascia bands (`Fascia`, when the fascia depth is above 0) hang under every eave a slope starts from.

import {ShapeError} from './error.js'
import {
    cleanPolygon, edgeFrame, type FootprintFace, footprintSkeleton, insetBySkeleton, inwardDistance, offsetOutward, type P2,
    yawToward,
} from './footprint.js'
import {libm, type Quat, quatFromAxisAngle, quatMul, quatMulVec3, quatNormalize, type Vec3, VEC3_X, vec3Add} from './math.js'
import type {FaceProfile, Material} from './model.js'
import {type RoofConfig, roofConfigSecondaryPitchOrDefault, roofConfigTierHeightOr, type RoofFaceSelector, type RoofType} from './ops.js'
import {forkState} from './rng.js'
import type {ResolvedRoofCase, RoofTarget} from './roof.js'
import {type Scope, scopeFootprintLocal, scopeNew, scopeValidate} from './scope.js'
import {clampF64, MAX_QUEUE, toRadians} from './work.js'

/** A roof panel: local offset, face size, rotation delta (in the scope's frame), selector, face profile */
type Panel = [Vec3, Vec3, Quat, RoofFaceSelector, FaceProfile]

/** The family a roof type takes on a polygon */
type Family = 'Hip' | 'Gable' | 'Mansard' | 'Shed' | 'Flat'

function familyOf(t: RoofType): Family {
    switch (t) {
    case 'Hip': case 'Pyramid': case 'PyramidHip': case 'DutchGable': return 'Hip'
    case 'Gable': case 'OpenGable': case 'BoxGable': case 'Saltbox': case 'Jerkinhead': return 'Gable'
    case 'Mansard': case 'Gambrel': return 'Mansard'
    case 'Shed': return 'Shed'
    case 'Flat': return 'Flat'
    default: throw new ShapeError('Internal', `Roof(${t}) has no form on a polygon footprint: use Hip, Gable, Mansard, Shed or Flat`)
    }
}

/** The skeleton of a polygon, its failures (the algorithm's own errors) as `Internal` errors */
function skeletonOf(poly: P2[]): FootprintFace[] {
    try {
        return footprintSkeleton(poly)
    } catch (e) {
        throw new ShapeError('Internal', `straight skeleton: ${(e as Error).message}`)
    }
}

/** The index of a skeleton face's front edge: the one whose outward normal is nearest local −Z (the first of ties) */
function frontEdge(poly: P2[]): number {
    let best = 0, bestDot = -Infinity
    for (let i = 0; i < poly.length; i++) {
        const {dx, len} = edgeFrame(poly[i], poly[(i + 1) % poly.length])
        if (len <= 1e-9) continue
        // the outward normal (−dz, dx): its −Z part is −dx
        if (-dx > bestDot + 1e-9) {
            bestDot = -dx
            best = i
        }
    }
    return best
}

/**
 * The run a roof's `height=` divides by on a polygon footprint (the pitch is `atan(height / run)`): the longest
 * distance in from the eaves, the skeleton's deepest node (a `Shed`: the depth behind its front edge).
 */
export function footprintRoofRun(scope: Scope, type: RoofType): number {
    const poly = cleanPolygon(scopeFootprintLocal(scope)!)
    if (type === 'Shed') {
        const f = frontEdge(poly)
        return Math.max(...poly.map(p => inwardDistance(p, poly[f], poly[(f + 1) % poly.length])))
    }
    let run = 0
    for (const face of skeletonOf(poly)) {
        const a = poly[face.edge], b = poly[(face.edge + 1) % poly.length]
        for (const p of face.points) run = Math.max(run, inwardDistance(p, a, b))
    }
    return run
}

/**
 * A slope panel over `pts` (a region of the plane, `[x, z]`), rising from the eave line through `a` → `b` at
 * `alpha` (radians) from local height `baseY`: its frame (yawToward the edge, tilted up by α), its box the region's
 * bounds in that frame, the region its `Polygon` profile. `undefined` when it has no area.
 */
function slopePanel(pts: P2[], a: P2, b: P2, baseY: number, alpha: number, selector: RoofFaceSelector): Panel | undefined {
    const {dx, dz, mx, mz} = edgeFrame(a, b)
    const cosA = libm.cos(alpha)
    const uv = pts.map(p => {
        const ex = p[0] - a[0], ez = p[1] - a[1]
        return [ex * dx + ez * dz, (ex * mx + ez * mz) / cosA] as const
    })
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity
    for (const [u, v] of uv) {
        u0 = Math.min(u0, u)
        u1 = Math.max(u1, u)
        v0 = Math.min(v0, v)
        v1 = Math.max(v1, v)
    }
    const w = u1 - u0, h = v1 - v0
    if (!(w > 1e-9) || !(h > 1e-9)) return undefined
    // the panel's origin: its lowest point's line along the eave, at its left end
    const tanA = libm.tan(alpha)
    const r0 = v0 * cosA
    const offset: Vec3 = [a[0] + dx * u0 + mx * r0, baseY + r0 * tanA, a[1] + dz * u0 + mz * r0]
    const rot = quatMul(yawToward(dx, dz), quatFromAxisAngle(VEC3_X, alpha - Math.PI / 2))
    return [offset, [w, h, 0], rot, selector, {Polygon: uv.map(([u, v]) => [(u - u0) / w, (v - v0) / h] as const)}]
}

/** The hipped roof of `poly` from `baseY` at `alpha`: a slope per skeleton face */
function hipPanels(poly: P2[], faces: FootprintFace[], baseY: number, alpha: number, selector: RoofFaceSelector): Panel[] {
    const n = poly.length
    // (a panel is a tuple: map and filter, not flatMap)
    return faces.map(f => slopePanel(f.points, poly[f.edge], poly[(f.edge + 1) % n], baseY, alpha, selector)).filter((p): p is Panel => p !== undefined)
}

/** The same point (to 1e-7 m) */
function near(p: readonly [number, number], q: readonly [number, number]): boolean {
    return Math.abs(p[0] - q[0]) <= 1e-7 && Math.abs(p[1] - q[1]) <= 1e-7
}

/**
 * The gable ends of a skeleton: each triangular face (its edge and one apex) whose apex can move straight out onto
 * its edge keeping the two neighbouring slopes planar (the apex as far from their eave lines there as before) and
 * belongs to no other face. The neighbours' apex moves there (in `faces`); the result is the ends: edge → apex (its
 * place on the edge's line, and its distance in from the eaves).
 */
function gableEnds(poly: P2[], faces: FootprintFace[]): Map<number, {apex: P2, run: number}> {
    const n = poly.length
    const byEdge = new Map(faces.map(f => [f.edge, f]))
    const ends = new Map<number, {apex: P2, run: number}>()
    for (const f of faces) {
        if (f.points.length !== 3) continue
        const a = poly[f.edge], b = poly[(f.edge + 1) % n]
        const apex = f.points.find(p => !near(p, a) && !near(p, b))
        if (!apex) continue
        const {dx, dz, len} = edgeFrame(a, b)
        const t = ((apex[0] - a[0]) * dx + (apex[1] - a[1]) * dz) / len
        if (!(t > 1e-6 && t < 1 - 1e-6)) continue
        const moved: P2 = [a[0] + dx * t * len, a[1] + dz * t * len]
        const prev = byEdge.get((f.edge + n - 1) % n), next = byEdge.get((f.edge + 1) % n)
        if (!prev || !next || ends.has(prev.edge) || ends.has(next.edge)) continue
        // the apex in no face but these three
        if (faces.some(g => g !== f && g !== prev && g !== next && g.points.some(p => near(p, apex)))) continue
        const run = inwardDistance(apex, a, b)
        const planar = [prev, next].every(g => {
            const ga = poly[g.edge], gb = poly[(g.edge + 1) % n]
            return Math.abs(inwardDistance(moved, ga, gb) - inwardDistance(apex, ga, gb)) <= 1e-6 * Math.max(1, run)
        })
        if (!planar) continue
        for (const g of [prev, next]) g.points = g.points.map(p => near(p, apex) ? moved : p)
        ends.set(f.edge, {apex, run})
    }
    for (const e of ends.keys()) {
        const i = faces.findIndex(f => f.edge === e)
        faces.splice(i, 1)
    }
    return ends
}

/** A vertical panel standing on the edge `a` → `b` from local height `y0`, outward (as `Comp(Faces)`'s sides) */
function wallPanel(a: P2, b: P2, y0: number, height: number, selector: RoofFaceSelector, profile: FaceProfile): Panel | undefined {
    const {dx, dz, len} = edgeFrame(a, b)
    if (!(len > 1e-9) || !(height > 1e-9)) return undefined
    return [[a[0], y0, a[1]], [len, height, 0], yawToward(dx, dz), selector, profile]
}

/**
 * Builds a roof on a footprint scope and queues its panels (as `applyRoof`: each a flat scope with its outline in the
 * child's face profile; `Flat` a footprint scope). The roof stands on the scope's base (local Y 0).
 */
export function applyFootprintRoof(config: RoofConfig, cases: ResolvedRoofCase[], scope: Scope, depth: number,
    material: Material | null, target: RoofTarget, splitI: number, splitN: number, rngState: bigint, label: string | null): void {
    if (!Number.isFinite(config.pitch) || config.pitch <= 0 || config.pitch >= 90) throw new ShapeError('InvalidRoofAngle', config.pitch)
    if (!Number.isFinite(config.overhang) || config.overhang < 0) throw new ShapeError('InvalidNumericValue')
    const family = familyOf(config.roof_type)
    const {queue, model, maxTerminals} = target
    let childOrdinal = 0n
    const push = (s: Scope, rule: ResolvedRoofCase, profile: FaceProfile | null) => {
        scopeValidate(s)
        if (model.terminals.length + queue.length >= maxTerminals) throw new ShapeError('CapacityOverflow')
        queue.pushBack({
            scope: s, rule: rule.name, args: rule.args.slice(), depth: depth + 1, taper: 0, face_profile_override: profile,
            material, split_i: splitI, split_n: splitN, rng_state: forkState(rngState, childOrdinal), label,
        })
        childOrdinal++
    }
    const find = (selector: RoofFaceSelector) => cases.find(c => c.selector === selector) ?? cases.find(c => c.selector === 'All')

    if (family === 'Flat') {
        const rule = find('Slope')
        if (rule) push({position: scope.position, rotation: scope.rotation, size: [scope.size[0], 0, scope.size[2]], footprint: scope.footprint}, rule, null)
        return
    }

    const base = cleanPolygon(scopeFootprintLocal(scope)!)
    const o = config.overhang
    const alpha = toRadians(config.pitch)
    const tanA = libm.tan(alpha)
    const yAnchor = -o * tanA
    const poly = o > 0 ? offsetOutward(base, o) : base
    if (!poly) throw new ShapeError('OffsetTooLarge')
    const n = poly.length
    const panels: Panel[] = []
    // the edges whose eave a slope starts from (fascia)
    const eaves: number[] = []

    if (family === 'Shed') {
        const f = frontEdge(poly)
        const slope = slopePanel(poly, poly[f], poly[(f + 1) % n], yAnchor, alpha, 'Slope')
        if (slope) panels.push(slope)
        eaves.push(f)
        // the walls: from the wall tops (0) up to the plane, over the footprint's own edges
        const fa = base[f], fb = base[(f + 1) % base.length]
        const {mx: fmx, mz: fmz} = edgeFrame(fa, fb)
        for (let i = 0; i < base.length; i++) {
            if (i === f) continue
            const a = base[i], b = base[(i + 1) % base.length]
            const ha = inwardDistance(a, fa, fb) * tanA, hb = inwardDistance(b, fa, fb) * tanA
            const top = Math.max(ha, hb)
            if (!(top > 1e-9)) continue
            const {dz, dx} = edgeFrame(a, b)
            // facing away from the front: outward normal (−dz, dx) against the front's inward normal
            const away = -dz * fmx + dx * fmz > Math.SQRT1_2
            const profile: FaceProfile = {Polygon: [[0, 0], [1, 0], [1, Math.max(hb, 0) / top], [0, Math.max(ha, 0) / top]]}
            const wall = wallPanel(a, b, 0, top, away ? 'Back' : 'GableEnd', profile)
            if (wall) panels.push(wall)
        }
    } else if (family === 'Mansard') {
        const faces = skeletonOf(poly)
        let maxRun = 0
        for (const face of faces) for (const p of face.points) maxRun = Math.max(maxRun, inwardDistance(p, poly[face.edge], poly[(face.edge + 1) % n]))
        const alpha2 = toRadians(roofConfigSecondaryPitchOrDefault(config))
        if (!Number.isFinite(alpha2) || alpha2 <= 0 || alpha2 >= Math.PI / 2) throw new ShapeError('InvalidNumericValue')
        const tier = clampF64(roofConfigTierHeightOr(config, 0.5), 0.01, 0.99)
        const breakRun = clampF64(tier * maxRun, Math.min(o, maxRun - 1e-3), maxRun - 1e-3)
        const {inside, border} = insetBySkeleton(poly, breakRun, faces)
        for (const b of border) {
            const p = slopePanel(b.polygon, poly[b.edge], poly[(b.edge + 1) % n], yAnchor, alpha, 'LowerSlope')
            if (p) panels.push(p)
        }
        for (let i = 0; i < n; i++) eaves.push(i)
        const yBreak = yAnchor + breakRun * tanA
        for (const upper of inside) panels.push(...hipPanels(upper, skeletonOf(upper), yBreak, alpha2, 'UpperSlope'))
    } else {
        const faces = skeletonOf(poly)
        const ends = family === 'Gable' ? gableEnds(poly, faces) : new Map<number, {apex: P2, run: number}>()
        panels.push(...hipPanels(poly, faces, yAnchor, alpha, 'Slope'))
        for (const face of faces) eaves.push(face.edge)
        if (config.roof_type !== 'OpenGable') {
            for (const [e, {apex, run}] of ends) {
                // standing on the footprint's own edge, from the wall tops to the ridge
                const a = base[e], b = base[(e + 1) % base.length]
                const {dx, dz, len} = edgeFrame(a, b)
                const peak = ((apex[0] - a[0]) * dx + (apex[1] - a[1]) * dz) / len
                const height = yAnchor + run * tanA
                const profile: FaceProfile = config.roof_type === 'BoxGable' ? 'Rectangle' : {Triangle: {peak_offset: clampF64(peak, 0, 1)}}
                const wall = wallPanel(a, b, 0, height, 'GableEnd', profile)
                if (wall) panels.push(wall)
            }
        }
    }

    // fascia bands under the eaves the slopes start from
    if (Number.isFinite(config.fascia_depth) && config.fascia_depth > 0) {
        for (const e of eaves.sort((x, y) => x - y)) {
            const band = wallPanel(poly[e], poly[(e + 1) % n], yAnchor - config.fascia_depth, config.fascia_depth, 'Fascia', 'Rectangle')
            if (band) panels.push(band)
        }
    }

    if (queue.length + panels.length > MAX_QUEUE) throw new ShapeError('CapacityOverflow')
    for (const [localOff, faceSize, rotDelta, selector, profile] of panels) {
        const rule = find(selector)
        if (!rule) continue
        if (faceSize[0] < 1e-9 || faceSize[1] < 1e-9) continue
        const s = scopeNew(vec3Add(scope.position, quatMulVec3(scope.rotation, localOff)), quatNormalize(quatMul(scope.rotation, rotDelta)), faceSize)
        push(s, rule, profile)
    }
}
