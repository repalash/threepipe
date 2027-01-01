// Ported from symbios-shape 0.5.0 src/query.rs (MIT, TheJanusStream)
//
// Spatial queries over a model in progress or done: oriented-bounding-box overlap of terminals, for the `IfClear`,
// `IfOccluded`, `IfInside` and `IfTouches` ops and for hosts (`terminalQuery`). The overlap test is a true OBB-vs-OBB
// separating-axis test with each scope a non-empty box: zero-size axes (face and footprint scopes) get a tiny
// thickness, so their projections stay finite.

import {
    quatInverse, quatMulVec3, type Vec3, VEC3_X, VEC3_Y, VEC3_Z, VEC3_ZERO, vec3Add, vec3Dot, vec3Max, vec3Neg,
    vec3Normalize, vec3Scale, vec3Sub,
} from './math.js'
import type {ShapeModel, SnapPlane, Terminal} from './model.js'
import type {Axis} from './ops.js'
import {type Scope, scopeNew} from './scope.js'
import {maxF64} from './work.js'

/** A read-only spatial query view over a model's terminals (Rust's `TerminalQuery`). */
export interface TerminalQuery {
    /** Whether any terminal's OBB overlaps `scope` */
    overlaps(scope: Scope): boolean
    /** Every terminal whose OBB overlaps `scope` */
    overlapping(scope: Scope): Terminal[]
    /** The terminals */
    terminals(): Terminal[]
}

/** A query view over a model's terminals (Rust's `ShapeModel::query`). */
export function terminalQuery(model: ShapeModel): TerminalQuery {
    const terminals = model.terminals
    return {
        overlaps: scope => terminals.some(t => scopeObbOverlapsTerminal(scope, t)),
        overlapping: scope => terminals.filter(t => scopeObbOverlapsTerminal(scope, t)),
        terminals: () => terminals,
    }
}

// ── OBB overlap (separating axis theorem) ────────────────────────────────────

/**
 * The least half-extent of an axis whose size is zero (face and footprint scopes): infinitely thin scopes are 1 µm
 * thick for overlap tests, so the projections stay stable.
 */
const THIN_HALF_EXTENT = 0.5e-6

interface Obb {
    centre: Vec3
    half: Vec3
    axes: [Vec3, Vec3, Vec3]
}

function obbFromScope(scope: Scope): Obb {
    const [sx, sy, sz] = scope.size
    const hx = maxF64(sx * 0.5, THIN_HALF_EXTENT)
    const hy = maxF64(sy * 0.5, THIN_HALF_EXTENT)
    const hz = maxF64(sz * 0.5, THIN_HALF_EXTENT)
    const centre = vec3Add(scope.position, quatMulVec3(scope.rotation, [sx * 0.5, sy * 0.5, sz * 0.5]))
    const axes: [Vec3, Vec3, Vec3] = [
        quatMulVec3(scope.rotation, VEC3_X), quatMulVec3(scope.rotation, VEC3_Y), quatMulVec3(scope.rotation, VEC3_Z),
    ]
    return {centre, half: [hx, hy, hz], axes}
}

/**
 * Whether two scopes' OBBs overlap, by the separating axis theorem: the 3 axes of each box and their 9 cross
 * products (Christer Ericson, Real-Time Collision Detection, §4.4.1).
 */
export function obbOverlap(a: Scope, b: Scope): boolean {
    return obbOverlapImpl(obbFromScope(a), obbFromScope(b))
}

function obbOverlapImpl(a: Obb, b: Obb): boolean {
    // b's axes in a's frame, and its absolute value for the cross-axis tests; EPS guards parallel edges (Ericson)
    const EPS = 1e-9
    const r = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
    const absR = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
    for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
            r[i][j] = vec3Dot(a.axes[i], b.axes[j])
            absR[i][j] = Math.abs(r[i][j]) + EPS
        }
    }
    // The translation, in a's frame
    const tWorld = vec3Sub(b.centre, a.centre)
    const t = [vec3Dot(tWorld, a.axes[0]), vec3Dot(tWorld, a.axes[1]), vec3Dot(tWorld, a.axes[2])]
    const ah = a.half, bh = b.half
    // The 3 axes of A
    for (let i = 0; i < 3; i++) {
        const ra = ah[i]
        const rb = bh[0] * absR[i][0] + bh[1] * absR[i][1] + bh[2] * absR[i][2]
        if (Math.abs(t[i]) > ra + rb) return false
    }
    // The 3 axes of B
    for (let j = 0; j < 3; j++) {
        const ra = ah[0] * absR[0][j] + ah[1] * absR[1][j] + ah[2] * absR[2][j]
        const rb = bh[j]
        const proj = t[0] * r[0][j] + t[1] * r[1][j] + t[2] * r[2][j]
        if (Math.abs(proj) > ra + rb) return false
    }
    // The 9 cross-product axes A_i × B_j
    const cross = (ra: number, rb: number, tt: number) => Math.abs(tt) > ra + rb
    if (cross(ah[1] * absR[2][0] + ah[2] * absR[1][0], bh[1] * absR[0][2] + bh[2] * absR[0][1], t[2] * r[1][0] - t[1] * r[2][0])) return false
    if (cross(ah[1] * absR[2][1] + ah[2] * absR[1][1], bh[0] * absR[0][2] + bh[2] * absR[0][0], t[2] * r[1][1] - t[1] * r[2][1])) return false
    if (cross(ah[1] * absR[2][2] + ah[2] * absR[1][2], bh[0] * absR[0][1] + bh[1] * absR[0][0], t[2] * r[1][2] - t[1] * r[2][2])) return false
    if (cross(ah[0] * absR[2][0] + ah[2] * absR[0][0], bh[1] * absR[1][2] + bh[2] * absR[1][1], t[0] * r[2][0] - t[2] * r[0][0])) return false
    if (cross(ah[0] * absR[2][1] + ah[2] * absR[0][1], bh[0] * absR[1][2] + bh[2] * absR[1][0], t[0] * r[2][1] - t[2] * r[0][1])) return false
    if (cross(ah[0] * absR[2][2] + ah[2] * absR[0][2], bh[0] * absR[1][1] + bh[1] * absR[1][0], t[0] * r[2][2] - t[2] * r[0][2])) return false
    if (cross(ah[0] * absR[1][0] + ah[1] * absR[0][0], bh[1] * absR[2][2] + bh[2] * absR[2][1], t[1] * r[0][0] - t[0] * r[1][0])) return false
    if (cross(ah[0] * absR[1][1] + ah[1] * absR[0][1], bh[0] * absR[2][2] + bh[2] * absR[2][0], t[1] * r[0][1] - t[0] * r[1][1])) return false
    if (cross(ah[0] * absR[1][2] + ah[1] * absR[0][2], bh[0] * absR[2][1] + bh[1] * absR[2][0], t[1] * r[0][2] - t[0] * r[1][2])) return false
    return true
}

/** Whether every corner of `scope` is inside `terminal`'s OBB (surfaces included, with a tiny tolerance). */
export function scopeInsideTerminal(scope: Scope, terminal: Terminal): boolean {
    const EPS = 1e-9
    const t = terminal.scope
    const inv = quatInverse(t.rotation)
    const half: Vec3 = [t.size[0] / 2, t.size[1] / 2, t.size[2] / 2]
    const tCenter = vec3Add(t.position, quatMulVec3(t.rotation, half))
    for (let ix = 0; ix < 2; ix++) {
        for (let iy = 0; iy < 2; iy++) {
            for (let iz = 0; iz < 2; iz++) {
                const cornerLocal: Vec3 = [ix * scope.size[0], iy * scope.size[1], iz * scope.size[2]]
                const world = vec3Add(scope.position, quatMulVec3(scope.rotation, cornerLocal))
                const inT = quatMulVec3(inv, vec3Sub(world, tCenter))
                if (Math.abs(inT[0]) > half[0] + EPS || Math.abs(inT[1]) > half[1] + EPS || Math.abs(inT[2]) > half[2] + EPS) {
                    return false
                }
            }
        }
    }
    return true
}

/** Whether `scope` is in surface contact with `terminal`: overlapping when grown by a hair, not when shrunk by one. */
export function scopeTouchesTerminal(scope: Scope, terminal: Terminal): boolean {
    const HAIR = 1e-6
    const grown = inflateScope(scope, HAIR)
    const shrunk = inflateScope(scope, -HAIR)
    return scopeObbOverlapsTerminal(grown, terminal) && !scopeObbOverlapsTerminal(shrunk, terminal)
}

/** A scope grown (or shrunk, `d < 0`) by `d` on every face, its centre kept; sizes stop at zero. */
function inflateScope(scope: Scope, d: number): Scope {
    const delta: Vec3 = [d, d, d]
    const newSize = vec3Max(vec3Add(scope.size, vec3Scale(delta, 2)), VEC3_ZERO)
    const diff = vec3Sub(scope.size, newSize)
    const shift: Vec3 = [diff[0] / 2, diff[1] / 2, diff[2] / 2]
    return scopeNew(vec3Add(scope.position, quatMulVec3(scope.rotation, shift)), scope.rotation, newSize)
}

/** Whether a scope's OBB overlaps a terminal's. */
export function scopeObbOverlapsTerminal(scope: Scope, terminal: Terminal): boolean {
    return obbOverlap(scope, terminal.scope)
}

// ── Snap planes ──────────────────────────────────────────────────────────────

/** Records the six face planes of `scope` under `label`: a plane at each face centre with its outward normal. */
export function registerScopeSnapPlanes(scope: Scope, label: string, out: SnapPlane[]): void {
    const [sx, sy, sz] = scope.size
    const cx = sx * 0.5, cy = sy * 0.5, cz = sz * 0.5
    const faces: [Vec3, Vec3][] = [
        [[0, cy, cz], vec3Neg(VEC3_X)], // −X face
        [[sx, cy, cz], VEC3_X], // +X face
        [[cx, 0, cz], vec3Neg(VEC3_Y)], // −Y face
        [[cx, sy, cz], VEC3_Y], // +Y face
        [[cx, cy, 0], vec3Neg(VEC3_Z)], // −Z face
        [[cx, cy, sz], VEC3_Z], // +Z face
    ]
    for (const [localPt, localNormal] of faces) {
        out.push({
            point: vec3Add(scope.position, quatMulVec3(scope.rotation, localPt)),
            normal: vec3Normalize(quatMulVec3(scope.rotation, localNormal)),
            label,
        })
    }
}

/**
 * Moves the interior boundaries of a split (`sizes`, the slot lengths, changed in place) to the nearest snap plane
 * of `label` along `axis` within `tolerance`. The total stays: a boundary that moves takes width from one neighbour
 * and gives it to the other, and never passes a neighbouring boundary.
 */
export function snapSplitBoundaries(scope: Scope, axis: Axis, sizes: number[], label: string, tolerance: number,
    snapPlanes: SnapPlane[]): void {
    if (sizes.length < 2 || tolerance <= 0 || snapPlanes.length === 0) return
    const [localAxisVec, total] = axis === 'X' ? [VEC3_X, scope.size[0]] : axis === 'Y' ? [VEC3_Y, scope.size[1]] : [VEC3_Z, scope.size[2]]
    if (total <= 0) return
    const worldAxis = quatMulVec3(scope.rotation, localAxisVec)
    // The planes' positions along the split axis, in scope-local units, for planes whose normal is near the axis
    // (an actual perpendicular cut)
    const planesLocal: number[] = []
    for (const plane of snapPlanes) {
        if (plane.label !== label) continue
        const parallel = Math.abs(vec3Dot(plane.normal, worldAxis))
        if (parallel < 0.9) continue
        const localPos = vec3Dot(vec3Sub(plane.point, scope.position), worldAxis)
        if (localPos < -tolerance || localPos > total + tolerance) continue
        planesLocal.push(localPos)
    }
    if (planesLocal.length === 0) return
    const n = sizes.length
    const cumulative: number[] = []
    let acc = 0
    for (const s of sizes) {
        acc += s
        cumulative.push(acc)
    }
    // The interior boundaries 0..n-1 (the last cumulative is the total, fixed)
    for (let boundary = 0; boundary < n - 1; boundary++) {
        const pos = cumulative[boundary]
        let best: number | undefined
        let bestDist = tolerance
        for (const p of planesLocal) {
            const d = Math.abs(p - pos)
            if (d <= bestDist) {
                best = p
                bestDist = d
            }
        }
        if (best === undefined) continue
        // Not past the neighbouring boundaries
        const lower = boundary === 0 ? 0 : cumulative[boundary - 1]
        const upper = cumulative[boundary + 1]
        if (best <= lower + 1e-9 || best >= upper - 1e-9) continue
        cumulative[boundary] = best
    }
    let prev = 0
    for (let i = 0; i < n; i++) {
        sizes[i] = cumulative[i] - prev
        prev = cumulative[i]
    }
}
