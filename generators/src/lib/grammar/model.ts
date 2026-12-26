// Ported from symbios-shape 0.5.0 src/model.rs (MIT, TheJanusStream)
//
// The output of a derivation: terminals (oriented mesh instances) and snap planes, with materials, face profiles and
// mass properties. Plain JSON data in the serde form of the Rust types.

import {
    type DMat3, type DVec2, mat3FromColsArray, mat3FromDiagonal, mat3FromQuat, mat3Mul, mat3Transpose, type Quat,
    quatMulVec3, type Vec3, vec3, vec3Add, vec3IsFinite,
} from './math.js'
import {type Scope, scopeFootprintLocal} from './scope.js'

/**
 * The material a `Mat("...")` op stamps on terminals: an id renderers resolve to textures or shaders, and an
 * optional density in kg/m³; with one, the interpreter computes the terminal's `MassProperties`.
 */
export interface Material {
    id: string
    density: number | null
}

/** A material with no density (only an id for the renderer). */
export function materialNew(id: string): Material {
    return {id, density: null}
}

/** A material with a density in kg/m³. */
export function materialWithDensity(id: string, density: number): Material {
    return {id, density}
}

/**
 * A snap-plane recorded in a derivation: `RegSnap("label")` records the six face planes of the scope, and
 * `Split(axis, snap="label")` aligns to them (ground-floor bay edges become planes the upper bays line up with).
 * In world space: `point` is on the plane, `normal` is its unit normal, `label` groups planes.
 */
export interface SnapPlane {
    point: Vec3
    normal: Vec3
    label: string
}

/**
 * The mass properties of a terminal, in the world frame and SI units: `mass` (kg), `centroid` (m), `inertia` (the
 * inertia tensor about the centroid, kg·m²; `null` for a `Taper` profile, which has no closed form here).
 */
export interface MassProperties {
    mass: number
    centroid: Vec3
    inertia: DMat3 | null
}

/**
 * The 2-D outline of a terminal's face, in the scope's local XY plane (X: 0 to `size.x`, Y: 0 to `size.y`),
 * extruded along local Z by `size.z` (0 for flat faces from `Roof` and `Comp(Faces)`):
 * - `"Rectangle"`: the whole face, for walls, floors and volumes;
 * - `{Taper: t}`: a tapered prism, t in [0, 1] (0 a box, 1 a pyramid);
 * - `{Triangle: {peak_offset}}`: base at Y = 0, apex at the top, at `peak_offset` (normalized) from the left;
 * - `{Trapezoid: {top_width, offset_x}}`: base at Y = 0, a narrower top edge; both normalized to the width;
 * - `{Polygon: points}`: any polygon. (Upstream's note says local XZ world units, from a straight skeleton; the
 *   `Polygon` op stamps normalized [0, 1]² points.)
 */
export type FaceProfile =
    | 'Rectangle'
    | {Taper: number}
    | {Triangle: {peak_offset: number}}
    | {Trapezoid: {top_width: number, offset_x: number}}
    | {Polygon: DVec2[]}

/** Whether the profile is the default rectangle. */
export function faceProfileIsRectangle(p: FaceProfile): boolean {
    return p === 'Rectangle'
}

/** The legacy taper coefficient of a `Taper` (or 0 for a rectangle), else `undefined`. */
export function faceProfileTaperCoeff(p: FaceProfile): number | undefined {
    if (p === 'Rectangle') return 0
    return 'Taper' in p ? p.Taper : undefined
}

/**
 * A resolved terminal: the mesh `mesh_id` placed at `scope`, with its face profile, its material (set by `Mat(...)`),
 * its mass properties (when the material has a density) and its occlusion label (set by `Label(...)`; left out when
 * there is none, so pre-0.3 terminals read the same). What a renderer reads to spawn entities.
 */
export interface Terminal {
    scope: Scope
    mesh_id: string
    face_profile: FaceProfile
    material: Material | null
    mass_properties: MassProperties | null
    label?: string
}

/** A terminal with a rectangle profile and no material. */
export function terminalNew(scope: Scope, meshId: string): Terminal {
    return {scope, mesh_id: meshId, face_profile: 'Rectangle', material: null, mass_properties: null}
}

/** A terminal with a legacy taper (0 a box, 1 a pyramid), made into a face profile. */
export function terminalNewWithTaper(scope: Scope, meshId: string, taper: number): Terminal {
    return {scope, mesh_id: meshId, face_profile: taperToProfile(taper), material: null, mass_properties: null}
}

/** A terminal with a face profile and a material; the mass properties are computed when it has a density. */
export function terminalNewProfiled(scope: Scope, meshId: string, faceProfile: FaceProfile, material: Material | null): Terminal {
    const massProperties = material && material.density !== null ? computeMassProperties(scope, faceProfile, material.density) : null
    return {scope, mesh_id: meshId, face_profile: faceProfile, material, mass_properties: massProperties}
}

/** The face profile closest to a legacy taper coefficient. */
export function taperToProfile(taper: number): FaceProfile {
    if (taper <= 0) return 'Rectangle'
    if (Math.abs(taper - 1) < 1e-9) return {Triangle: {peak_offset: 0.5}}
    return {Taper: clampF64(taper, 0, 1)}
}

/** The result of a derivation: the terminals, and the snap planes `RegSnap` recorded. */
export interface ShapeModel {
    terminals: Terminal[]
    snap_planes: SnapPlane[]
}

/** An empty model. */
export function shapeModelNew(): ShapeModel {
    return {terminals: [], snap_planes: []}
}

/** Adds a terminal. */
export function shapeModelPush(model: ShapeModel, terminal: Terminal): void {
    model.terminals.push(terminal)
}

/** The number of terminals. */
export function shapeModelLen(model: ShapeModel): number {
    return model.terminals.length
}

/** Whether there are no terminals. */
export function shapeModelIsEmpty(model: ShapeModel): boolean {
    return model.terminals.length === 0
}

// ── Mass properties ──────────────────────────────────────────────────────────
//
// Closed-form mass, centroid and inertia for each face profile, in the world frame (after the scope's transform):
//   Rectangle  a solid box of size (sx, sy, sz);
//   Taper(t)   a frustum along local Y, its top scaled by (1 − t): mass and centroid, no inertia;
//   Triangle   a vertical XY face extruded along Z;  Trapezoid  the same;
//   Polygon    a horizontal XZ footprint extruded along Y.
//   a scope's footprint (Scope.footprint, with a Rectangle profile): the same prism, of its polygon in metres.
// Degenerate geometry (no volume, collinear points, non-finite values) gives `null`, not NaN-laden tensors.

/** Rust's `f64::clamp`. */
function clampF64(v: number, lo: number, hi: number): number {
    let x = v
    if (x < lo) x = lo
    if (x > hi) x = hi
    return x
}

/** The mass properties of a terminal from its scope, face profile and density; `null` when degenerate. */
export function computeMassProperties(scope: Scope, profile: FaceProfile, density: number): MassProperties | null {
    if (!Number.isFinite(density) || density <= 0) return null
    if (!vec3IsFinite(scope.size)) return null
    // a scope with a footprint (threepipe's): the prism of its polygon (a taper has no closed form here)
    if (scope.footprint && profile === 'Rectangle') return prismMassPropertiesXZ(scopeFootprintLocal(scope)!, scope, density)
    if (scope.footprint && typeof profile !== 'string' && 'Taper' in profile) return null
    if (profile === 'Rectangle') return boxMassProperties(scope, density)
    if ('Taper' in profile) return taperMassProperties(scope, profile.Taper, density)
    if ('Triangle' in profile) {
        const [sx, sy] = scope.size
        const verts: DVec2[] = [[0, 0], [sx, 0], [clampF64(profile.Triangle.peak_offset, 0, 1) * sx, sy]]
        return prismMassPropertiesXY(verts, scope, density)
    }
    if ('Trapezoid' in profile) {
        const [sx, sy] = scope.size
        const tw = clampF64(profile.Trapezoid.top_width, 0, 1)
        const ox = clampF64(profile.Trapezoid.offset_x, 0, 1)
        const verts: DVec2[] = [[0, 0], [sx, 0], [(ox + tw) * sx, sy], [ox * sx, sy]]
        return prismMassPropertiesXY(verts, scope, density)
    }
    return prismMassPropertiesXZ(profile.Polygon, scope, density)
}

function worldCentroid(scope: Scope, local: Vec3): Vec3 {
    return vec3Add(scope.position, quatMulVec3(scope.rotation, local))
}

/** A solid box of uniform density; the cuboid inertia tensor, rotated into the world as R · I · Rᵀ. */
function boxMassProperties(scope: Scope, density: number): MassProperties | null {
    const [sx, sy, sz] = scope.size
    if (sx <= 0 || sy <= 0 || sz <= 0) return null
    const volume = sx * sy * sz
    if (!Number.isFinite(volume)) return null
    const mass = density * volume
    if (!Number.isFinite(mass)) return null
    const centroid = worldCentroid(scope, vec3(sx * 0.5, sy * 0.5, sz * 0.5))
    if (!vec3IsFinite(centroid)) return null
    const ixx = mass * (sy * sy + sz * sz) / 12
    const iyy = mass * (sx * sx + sz * sz) / 12
    const izz = mass * (sx * sx + sy * sy) / 12
    const inertia = rotateInertia(mat3FromDiagonal([ixx, iyy, izz]), scope.rotation)
    return {mass, centroid, inertia}
}

/** A frustum along local Y with its top scaled by (1 − t): mass and centroid, no inertia tensor. */
function taperMassProperties(scope: Scope, t: number, density: number): MassProperties | null {
    const [sx, sy, sz] = scope.size
    if (sx <= 0 || sy <= 0 || sz <= 0) return null
    const r = Math.max(1 - clampF64(t, 0, 1), 0)
    // V = sy/3 · (A_bottom + A_top + √(A_bottom·A_top)) = sx·sy·sz/3 · (1 + r² + r)
    const volume = sx * sy * sz * (1 + r * r + r) / 3
    if (!Number.isFinite(volume) || volume <= 0) return null
    const mass = density * volume
    if (!Number.isFinite(mass)) return null
    // The centroid's height above the base: h/4 · (1 + 2r + 3r²) / (1 + r + r²); sy/2 for a box, sy/4 for a pyramid
    const denom = 1 + r + r * r
    const cy = denom > 1e-12 ? sy * 0.25 * (1 + 2 * r + 3 * r * r) / denom : sy * 0.25
    const centroid = worldCentroid(scope, vec3(sx * 0.5, cy, sz * 0.5))
    if (!vec3IsFinite(centroid)) return null
    return {mass, centroid, inertia: null}
}

/** A prism whose cross-section `verts` is in the local XY plane, extruded along local Z by `size.z`. */
function prismMassPropertiesXY(verts: DVec2[], scope: Scope, density: number): MassProperties | null {
    const depth = scope.size[2]
    if (depth <= 0) return null
    const m = polygonMoments(verts)
    if (!m) return null
    const volume = m.area * depth
    if (!Number.isFinite(volume) || volume <= 0) return null
    const mass = density * volume
    if (!Number.isFinite(mass)) return null
    // The centred second moments per unit area: j = ⟨(x − Cx)²⟩, k = ⟨(y − Cy)²⟩, p = ⟨(x − Cx)(y − Cy)⟩
    const j = (m.ixxOrigin - m.area * m.cx * m.cx) / m.area
    const k = (m.iyyOrigin - m.area * m.cy * m.cy) / m.area
    const p = (m.ixyOrigin - m.area * m.cx * m.cy) / m.area
    const centroid = worldCentroid(scope, vec3(m.cx, m.cy, depth * 0.5))
    if (!vec3IsFinite(centroid)) return null
    // About the centroid, in the scope's axes: I_xx = m·d²/12 + m·k, I_yy = m·d²/12 + m·j, I_zz = m·(j + k),
    // I_xy = −m·p, I_xz = I_yz = 0 (z is the extrusion axis through the centroid)
    const d212 = depth * depth / 12
    const ixx = mass * (d212 + k)
    const iyy = mass * (d212 + j)
    const izz = mass * (j + k)
    const ixy = -mass * p
    const local = mat3FromColsArray([ixx, ixy, 0, ixy, iyy, 0, 0, 0, izz])
    return {mass, centroid, inertia: rotateInertia(local, scope.rotation)}
}

/** A prism whose cross-section `verts` is in the local XZ floor plane, extruded along local Y by `size.y`. */
function prismMassPropertiesXZ(verts: DVec2[], scope: Scope, density: number): MassProperties | null {
    const height = scope.size[1]
    if (height <= 0) return null
    // The points are (X, Z): the XY moments, with the second coordinate read as z
    const m = polygonMoments(verts)
    if (!m) return null
    const volume = m.area * height
    if (!Number.isFinite(volume) || volume <= 0) return null
    const mass = density * volume
    if (!Number.isFinite(mass)) return null
    // ⟨(x − Cx)²⟩, ⟨(z − Cz)²⟩, ⟨(x − Cx)(z − Cz)⟩
    const j = (m.ixxOrigin - m.area * m.cx * m.cx) / m.area
    const k = (m.iyyOrigin - m.area * m.cy * m.cy) / m.area
    const p = (m.ixyOrigin - m.area * m.cx * m.cy) / m.area
    const centroid = worldCentroid(scope, vec3(m.cx, height * 0.5, m.cy))
    if (!vec3IsFinite(centroid)) return null
    // Along Y through the centroid: I_xx = m·(h²/12 + ⟨(z−Cz)²⟩), I_yy = m·(⟨(x−Cx)²⟩ + ⟨(z−Cz)²⟩),
    // I_zz = m·(h²/12 + ⟨(x−Cx)²⟩), I_xz = −m·p, I_xy = I_yz = 0
    const h212 = height * height / 12
    const ixx = mass * (h212 + k)
    const iyy = mass * (j + k)
    const izz = mass * (h212 + j)
    const ixz = -mass * p
    const local = mat3FromColsArray([ixx, 0, ixz, 0, iyy, 0, ixz, 0, izz])
    return {mass, centroid, inertia: rotateInertia(local, scope.rotation)}
}

/** The moments of a 2-D polygon, from the shoelace formula and its higher-moment forms. */
interface PolygonMoments {
    area: number
    cx: number
    cy: number
    /** ∫∫ x² dA about the original axes (not centroidal) */
    ixxOrigin: number
    /** ∫∫ y² dA about the original axes */
    iyyOrigin: number
    /** ∫∫ x·y dA about the original axes */
    ixyOrigin: number
}

function polygonMoments(verts: DVec2[]): PolygonMoments | undefined {
    if (verts.length < 3) return undefined
    const n = verts.length
    let a2 = 0 // twice the signed area
    let cx6 = 0
    let cy6 = 0
    let ixx12 = 0
    let iyy12 = 0
    let ixy24 = 0
    for (let i = 0; i < n; i++) {
        const [px, py] = verts[i]
        const [qx, qy] = verts[(i + 1) % n]
        const cross = px * qy - qx * py
        a2 += cross
        // The centroid sums (× 6)
        cx6 += (px + qx) * cross
        cy6 += (py + qy) * cross
        // The standard polygon-moment formulas give ∫y² dA and ∫x² dA: the names follow the integrand, not the axis
        ixx12 += (py * py + py * qy + qy * qy) * cross
        iyy12 += (px * px + px * qx + qx * qx) * cross
        ixy24 += (px * qy + 2 * px * py + 2 * qx * qy + qx * py) * cross
    }
    const area = a2 * 0.5
    if (!Number.isFinite(area) || Math.abs(area) < 1e-15) return undefined
    const cx = cx6 / (6 * area)
    const cy = cy6 / (6 * area)
    // |area| for clockwise and counter-clockwise input alike: the moments must be positive
    const absArea = Math.abs(area)
    const areaSign = area >= 0 ? 1 : -1
    return {
        area: absArea, cx, cy,
        ixxOrigin: ixx12 / 12 * areaSign,
        iyyOrigin: iyy12 / 12 * areaSign,
        ixyOrigin: ixy24 / 24 * areaSign,
    }
}

/** A body-frame inertia tensor in the world frame: R · I · Rᵀ. */
function rotateInertia(local: DMat3, rotation: Quat): DMat3 {
    const r = mat3FromQuat(rotation)
    return mat3Mul(mat3Mul(r, local), mat3Transpose(r))
}
