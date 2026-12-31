// Ported from symbios-shape 0.5.0 src/interpreter.rs (MIT, TheJanusStream), lines 131–476: split size resolution,
// scope slicing, the face and edge decompositions of `Comp`, the case look-ups of `Comp`, `Offset`, `ShapeL`/`ShapeU`
// and `Attach`, and the profile mirror of `Mirror`.

import {ShapeError} from './error.js'
import {
    type Quat, QUAT_IDENTITY, quatFromAxisAngle, quatMulVec3, type Vec3, VEC3_X, VEC3_Y, VEC3_Z, vec3Add,
} from './math.js'
import type {FaceProfile} from './model.js'
import type {
    AttachCase, AttachSelector, Axis, CarveCase, CarveSelector, CompEdgeCase, CompFaceCase, EdgeSelector,
    FaceSelector, OffsetCase, OffsetSelector, RuleCall,
} from './ops.js'
import {type Scope, scopeNew} from './scope.js'
import {maxF64} from './work.js'

/** A split slot size whose expression is evaluated. */
export type ResolvedSize = {Absolute: number} | {Relative: number} | {Floating: number}

function resolvedValue(s: ResolvedSize): number {
    return 'Absolute' in s ? s.Absolute : 'Relative' in s ? s.Relative : s.Floating
}

/** Resolves evaluated slot sizes against `totalDim` into absolute sizes. */
export function resolveSplitSizes(slots: ResolvedSize[], totalDim: number): number[] {
    if (slots.length === 0) throw new ShapeError('EmptySplit')
    for (const slot of slots) {
        const v = resolvedValue(slot)
        if (!Number.isFinite(v) || v <= 0) {
            if ('Floating' in slot) throw new ShapeError('InvalidFloatingSize', slot.Floating)
            throw new ShapeError('InvalidNumericValue')
        }
    }
    const fixed: (number | undefined)[] = []
    let used = 0
    let floatWeightTotal = 0
    for (const slot of slots) {
        if ('Absolute' in slot) {
            fixed.push(slot.Absolute)
            used += slot.Absolute
        } else if ('Relative' in slot) {
            const s = totalDim * slot.Relative
            fixed.push(s)
            used += s
        } else {
            fixed.push(undefined)
            floatWeightTotal += slot.Floating
        }
    }
    // An absolute-size sum that overflows (256 slots of 1e307)
    if (!Number.isFinite(used)) throw new ShapeError('InvalidNumericValue')
    if (used > totalDim + 1e-9) throw new ShapeError('SplitOverflow', totalDim)
    const remaining = maxF64(totalDim - used, 0)
    // A weight sum that overflows
    if (!Number.isFinite(floatWeightTotal)) throw new ShapeError('InvalidNumericValue')
    const result: number[] = []
    for (let i = 0; i < slots.length; i++) {
        const f = fixed[i]
        if (f !== undefined) result.push(f)
        else {
            const w = (slots[i] as {Floating: number}).Floating
            if (floatWeightTotal <= 0) throw new ShapeError('NoFloatingSlots')
            // The ratio first (≤ 1), so a large `remaining` and `w` do not overflow
            result.push(remaining * (w / floatWeightTotal))
        }
    }
    return result
}

/** The sub-interval `[offset, offset + size]` of a scope along `axis`, in local units. */
export function sliceScope(parent: Scope, axis: Axis, offset: number, size: number): Scope {
    const offsetVec: Vec3 = axis === 'X' ? [offset, 0, 0] : axis === 'Y' ? [0, offset, 0] : [0, 0, offset]
    const childPosition = vec3Add(parent.position, quatMulVec3(parent.rotation, offsetVec))
    const [px, py, pz] = parent.size
    const childSize: Vec3 = axis === 'X' ? [size, py, pz] : axis === 'Y' ? [px, size, pz] : [px, py, size]
    return scopeNew(childPosition, parent.rotation, childSize)
}

/**
 * The six faces of a box, each oriented with local Z along the outward normal, local X horizontal along the face and
 * local Y up on vertical faces (so `Split(X)` tiles a wall and `Split(Y)` divides it into floors, on any side).
 * Each is `[selector, local offset, face size (Z = 0), rotation delta]`.
 */
export function faceDescs(scopeSize: Vec3): [FaceSelector, Vec3, Vec3, Quat][] {
    const [sx, sy, sz] = scopeSize
    const half = Math.PI / 2
    return [
        // Bottom: outward −Y. Local X = +X, Y = +Z, Z = −Y
        ['Bottom', [0, 0, 0], [sx, sz, 0], quatFromAxisAngle(VEC3_X, half)],
        // Top: outward +Y. Local X = +X, Y = −Z, Z = +Y; origin (0, sy, sz), so local Y runs back to front
        ['Top', [0, sy, sz], [sx, sz, 0], quatFromAxisAngle(VEC3_X, -half)],
        // Front: outward −Z. Local X = −X, Y = +Y, Z = −Z; origin (sx, 0, 0)
        ['Front', [sx, 0, 0], [sx, sy, 0], quatFromAxisAngle(VEC3_Y, Math.PI)],
        // Back: outward +Z, identity; origin (0, 0, sz)
        ['Back', [0, 0, sz], [sx, sy, 0], QUAT_IDENTITY],
        // Left: outward −X. Local X = +Z, Y = +Y, Z = −X
        ['Left', [0, 0, 0], [sz, sy, 0], quatFromAxisAngle(VEC3_Y, -half)],
        // Right: outward +X. Local X = −Z, Y = +Y, Z = +X; origin (sx, 0, sz)
        ['Right', [sx, 0, sz], [sz, sy, 0], quatFromAxisAngle(VEC3_Y, half)],
    ]
}

/** The rule of a face: its own selector, then `Side` for the four sides, then `All`. */
export function findFaceRule(selector: FaceSelector, cases: CompFaceCase[]): RuleCall | undefined {
    const own = cases.find(c => c.selector === selector)
    if (own) return own.rule
    const isSide = selector === 'Front' || selector === 'Back' || selector === 'Left' || selector === 'Right'
    if (isSide) {
        const side = cases.find(c => c.selector === 'Side')
        if (side) return side.rule
    }
    return cases.find(c => c.selector === 'All')?.rule
}

/** The local unit vector of an axis. */
export function axisVec(axis: Axis): Vec3 {
    return axis === 'X' ? VEC3_X : axis === 'Y' ? VEC3_Y : VEC3_Z
}

/** The rule of an `Offset` case: its own selector, then `All`. */
export function findOffsetRule(selector: OffsetSelector, cases: OffsetCase[]): RuleCall | undefined {
    return (cases.find(c => c.selector === selector) ?? cases.find(c => c.selector === 'All'))?.rule
}

/**
 * The edges of a box or face scope: `[class, origin, direction, length]` in local coordinates. A volume has 12 (4
 * vertical posts and two rings of 4); a face scope (`size.z == 0`) its 4 boundary edges.
 */
export function edgeDescs(size: Vec3): [EdgeSelector, Vec3, Vec3, number][] {
    const [sx, sy, sz] = size
    if (Math.abs(sz) < 1e-9 && Math.abs(sy) > 1e-9) {
        // A face scope: its 4 boundary edges in the XY plane
        return [
            ['Bottom', [0, 0, 0], VEC3_X, sx],
            ['Top', [0, sy, 0], VEC3_X, sx],
            ['Vertical', [0, 0, 0], VEC3_Y, sy],
            ['Vertical', [sx, 0, 0], VEC3_Y, sy],
        ]
    }
    const v: [EdgeSelector, Vec3, Vec3, number][] = []
    // 4 vertical corner posts
    for (const [cx, cz] of [[0, 0], [sx, 0], [sx, sz], [0, sz]]) v.push(['Vertical', [cx, 0, cz], VEC3_Y, sy])
    // Horizontal rings at y = 0 (Bottom) and y = sy (Top)
    for (const [cls, y] of [['Bottom', 0], ['Top', sy]] as const) {
        v.push([cls, [0, y, 0], VEC3_X, sx])
        v.push([cls, [0, y, sz], VEC3_X, sx])
        v.push([cls, [0, y, 0], VEC3_Z, sz])
        v.push([cls, [sx, y, 0], VEC3_Z, sz])
    }
    return v
}

/** The rule of a `Comp(Edges)` class: its own, then `Horizontal` for the top and bottom rings, then `All`. */
export function findEdgeRule(cls: EdgeSelector, cases: CompEdgeCase[]): RuleCall | undefined {
    const own = cases.find(c => c.selector === cls)
    if (own) return own.rule
    if (cls === 'Top' || cls === 'Bottom') {
        const h = cases.find(c => c.selector === 'Horizontal')
        if (h) return h.rule
    }
    return cases.find(c => c.selector === 'All')?.rule
}

/** The case of a `ShapeL` / `ShapeU` region: its own selector, then `All`. */
export function findCarveRule(selector: CarveSelector, cases: CarveCase[]): CarveCase | undefined {
    return cases.find(c => c.selector === selector) ?? cases.find(c => c.selector === 'All')
}

/** A face profile mirrored across its vertical centre line. */
export function mirrorProfile(p: FaceProfile): FaceProfile {
    if (p === 'Rectangle') return 'Rectangle'
    if ('Taper' in p) return {Taper: p.Taper}
    if ('Triangle' in p) return {Triangle: {peak_offset: 1 - p.Triangle.peak_offset}}
    if ('Trapezoid' in p) {
        const {top_width, offset_x} = p.Trapezoid
        return {Trapezoid: {top_width, offset_x: 1 - top_width - offset_x}}
    }
    return {Polygon: p.Polygon.map(v => [1 - v[0], v[1]] as const)}
}

/** The rule of an `Attach` case: its own selector, then `All`. */
export function findAttachRule(selector: AttachSelector, cases: AttachCase[]): RuleCall | undefined {
    return (cases.find(c => c.selector === selector) ?? cases.find(c => c.selector === 'All'))?.rule
}
