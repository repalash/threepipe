// Ported from symbios-shape 0.5.0 src/model.rs (MIT, TheJanusStream)
//
// The output of a derivation: terminals (oriented mesh instances) and snap planes, with materials, face profiles and
// mass properties. Plain JSON data in the serde form of the Rust types.
import { mat3FromColsArray, mat3FromDiagonal, mat3FromQuat, mat3Mul, mat3Transpose, quatMulVec3, vec3, vec3Add, vec3IsFinite, } from './math.js';
import { scopeFootprintLocal } from './scope.js';
/** A material with no density (only an id for the renderer). */
export function materialNew(id) {
    return { id, density: null };
}
/** A material with a density in kg/m³. */
export function materialWithDensity(id, density) {
    return { id, density };
}
/** Whether the profile is the default rectangle. */
export function faceProfileIsRectangle(p) {
    return p === 'Rectangle';
}
/** The legacy taper coefficient of a `Taper` (or 0 for a rectangle), else `undefined`. */
export function faceProfileTaperCoeff(p) {
    if (p === 'Rectangle')
        return 0;
    return 'Taper' in p ? p.Taper : undefined;
}
/** A terminal with a rectangle profile and no material. */
export function terminalNew(scope, meshId) {
    return { scope, mesh_id: meshId, face_profile: 'Rectangle', material: null, mass_properties: null };
}
/** A terminal with a legacy taper (0 a box, 1 a pyramid), made into a face profile. */
export function terminalNewWithTaper(scope, meshId, taper) {
    return { scope, mesh_id: meshId, face_profile: taperToProfile(taper), material: null, mass_properties: null };
}
/** A terminal with a face profile and a material; the mass properties are computed when it has a density. */
export function terminalNewProfiled(scope, meshId, faceProfile, material) {
    const massProperties = material && material.density !== null ? computeMassProperties(scope, faceProfile, material.density) : null;
    return { scope, mesh_id: meshId, face_profile: faceProfile, material, mass_properties: massProperties };
}
/** The face profile closest to a legacy taper coefficient. */
export function taperToProfile(taper) {
    if (taper <= 0)
        return 'Rectangle';
    if (Math.abs(taper - 1) < 1e-9)
        return { Triangle: { peak_offset: 0.5 } };
    return { Taper: clampF64(taper, 0, 1) };
}
/** An empty model. */
export function shapeModelNew() {
    return { terminals: [], snap_planes: [] };
}
/** Adds a terminal. */
export function shapeModelPush(model, terminal) {
    model.terminals.push(terminal);
}
/** The number of terminals. */
export function shapeModelLen(model) {
    return model.terminals.length;
}
/** Whether there are no terminals. */
export function shapeModelIsEmpty(model) {
    return model.terminals.length === 0;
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
function clampF64(v, lo, hi) {
    let x = v;
    if (x < lo)
        x = lo;
    if (x > hi)
        x = hi;
    return x;
}
/** The mass properties of a terminal from its scope, face profile and density; `null` when degenerate. */
export function computeMassProperties(scope, profile, density) {
    if (!Number.isFinite(density) || density <= 0)
        return null;
    if (!vec3IsFinite(scope.size))
        return null;
    // a scope with a footprint (threepipe's): the prism of its polygon (a taper has no closed form here)
    if (scope.footprint && profile === 'Rectangle')
        return prismMassPropertiesXZ(scopeFootprintLocal(scope), scope, density);
    if (scope.footprint && typeof profile !== 'string' && 'Taper' in profile)
        return null;
    if (profile === 'Rectangle')
        return boxMassProperties(scope, density);
    if ('Taper' in profile)
        return taperMassProperties(scope, profile.Taper, density);
    if ('Triangle' in profile) {
        const [sx, sy] = scope.size;
        const verts = [[0, 0], [sx, 0], [clampF64(profile.Triangle.peak_offset, 0, 1) * sx, sy]];
        return prismMassPropertiesXY(verts, scope, density);
    }
    if ('Trapezoid' in profile) {
        const [sx, sy] = scope.size;
        const tw = clampF64(profile.Trapezoid.top_width, 0, 1);
        const ox = clampF64(profile.Trapezoid.offset_x, 0, 1);
        const verts = [[0, 0], [sx, 0], [(ox + tw) * sx, sy], [ox * sx, sy]];
        return prismMassPropertiesXY(verts, scope, density);
    }
    return prismMassPropertiesXZ(profile.Polygon, scope, density);
}
function worldCentroid(scope, local) {
    return vec3Add(scope.position, quatMulVec3(scope.rotation, local));
}
/** A solid box of uniform density; the cuboid inertia tensor, rotated into the world as R · I · Rᵀ. */
function boxMassProperties(scope, density) {
    const [sx, sy, sz] = scope.size;
    if (sx <= 0 || sy <= 0 || sz <= 0)
        return null;
    const volume = sx * sy * sz;
    if (!Number.isFinite(volume))
        return null;
    const mass = density * volume;
    if (!Number.isFinite(mass))
        return null;
    const centroid = worldCentroid(scope, vec3(sx * 0.5, sy * 0.5, sz * 0.5));
    if (!vec3IsFinite(centroid))
        return null;
    const ixx = mass * (sy * sy + sz * sz) / 12;
    const iyy = mass * (sx * sx + sz * sz) / 12;
    const izz = mass * (sx * sx + sy * sy) / 12;
    const inertia = rotateInertia(mat3FromDiagonal([ixx, iyy, izz]), scope.rotation);
    return { mass, centroid, inertia };
}
/** A frustum along local Y with its top scaled by (1 − t): mass and centroid, no inertia tensor. */
function taperMassProperties(scope, t, density) {
    const [sx, sy, sz] = scope.size;
    if (sx <= 0 || sy <= 0 || sz <= 0)
        return null;
    const r = Math.max(1 - clampF64(t, 0, 1), 0);
    // V = sy/3 · (A_bottom + A_top + √(A_bottom·A_top)) = sx·sy·sz/3 · (1 + r² + r)
    const volume = sx * sy * sz * (1 + r * r + r) / 3;
    if (!Number.isFinite(volume) || volume <= 0)
        return null;
    const mass = density * volume;
    if (!Number.isFinite(mass))
        return null;
    // The centroid's height above the base: h/4 · (1 + 2r + 3r²) / (1 + r + r²); sy/2 for a box, sy/4 for a pyramid
    const denom = 1 + r + r * r;
    const cy = denom > 1e-12 ? sy * 0.25 * (1 + 2 * r + 3 * r * r) / denom : sy * 0.25;
    const centroid = worldCentroid(scope, vec3(sx * 0.5, cy, sz * 0.5));
    if (!vec3IsFinite(centroid))
        return null;
    return { mass, centroid, inertia: null };
}
/** A prism whose cross-section `verts` is in the local XY plane, extruded along local Z by `size.z`. */
function prismMassPropertiesXY(verts, scope, density) {
    const depth = scope.size[2];
    if (depth <= 0)
        return null;
    const m = polygonMoments(verts);
    if (!m)
        return null;
    const volume = m.area * depth;
    if (!Number.isFinite(volume) || volume <= 0)
        return null;
    const mass = density * volume;
    if (!Number.isFinite(mass))
        return null;
    // The centred second moments per unit area: j = ⟨(x − Cx)²⟩, k = ⟨(y − Cy)²⟩, p = ⟨(x − Cx)(y − Cy)⟩
    const j = (m.ixxOrigin - m.area * m.cx * m.cx) / m.area;
    const k = (m.iyyOrigin - m.area * m.cy * m.cy) / m.area;
    const p = (m.ixyOrigin - m.area * m.cx * m.cy) / m.area;
    const centroid = worldCentroid(scope, vec3(m.cx, m.cy, depth * 0.5));
    if (!vec3IsFinite(centroid))
        return null;
    // About the centroid, in the scope's axes: I_xx = m·d²/12 + m·k, I_yy = m·d²/12 + m·j, I_zz = m·(j + k),
    // I_xy = −m·p, I_xz = I_yz = 0 (z is the extrusion axis through the centroid)
    const d212 = depth * depth / 12;
    const ixx = mass * (d212 + k);
    const iyy = mass * (d212 + j);
    const izz = mass * (j + k);
    const ixy = -mass * p;
    const local = mat3FromColsArray([ixx, ixy, 0, ixy, iyy, 0, 0, 0, izz]);
    return { mass, centroid, inertia: rotateInertia(local, scope.rotation) };
}
/** A prism whose cross-section `verts` is in the local XZ floor plane, extruded along local Y by `size.y`. */
function prismMassPropertiesXZ(verts, scope, density) {
    const height = scope.size[1];
    if (height <= 0)
        return null;
    // The points are (X, Z): the XY moments, with the second coordinate read as z
    const m = polygonMoments(verts);
    if (!m)
        return null;
    const volume = m.area * height;
    if (!Number.isFinite(volume) || volume <= 0)
        return null;
    const mass = density * volume;
    if (!Number.isFinite(mass))
        return null;
    // ⟨(x − Cx)²⟩, ⟨(z − Cz)²⟩, ⟨(x − Cx)(z − Cz)⟩
    const j = (m.ixxOrigin - m.area * m.cx * m.cx) / m.area;
    const k = (m.iyyOrigin - m.area * m.cy * m.cy) / m.area;
    const p = (m.ixyOrigin - m.area * m.cx * m.cy) / m.area;
    const centroid = worldCentroid(scope, vec3(m.cx, height * 0.5, m.cy));
    if (!vec3IsFinite(centroid))
        return null;
    // Along Y through the centroid: I_xx = m·(h²/12 + ⟨(z−Cz)²⟩), I_yy = m·(⟨(x−Cx)²⟩ + ⟨(z−Cz)²⟩),
    // I_zz = m·(h²/12 + ⟨(x−Cx)²⟩), I_xz = −m·p, I_xy = I_yz = 0
    const h212 = height * height / 12;
    const ixx = mass * (h212 + k);
    const iyy = mass * (j + k);
    const izz = mass * (h212 + j);
    const ixz = -mass * p;
    const local = mat3FromColsArray([ixx, 0, ixz, 0, iyy, 0, ixz, 0, izz]);
    return { mass, centroid, inertia: rotateInertia(local, scope.rotation) };
}
function polygonMoments(verts) {
    if (verts.length < 3)
        return undefined;
    const n = verts.length;
    let a2 = 0; // twice the signed area
    let cx6 = 0;
    let cy6 = 0;
    let ixx12 = 0;
    let iyy12 = 0;
    let ixy24 = 0;
    for (let i = 0; i < n; i++) {
        const [px, py] = verts[i];
        const [qx, qy] = verts[(i + 1) % n];
        const cross = px * qy - qx * py;
        a2 += cross;
        // The centroid sums (× 6)
        cx6 += (px + qx) * cross;
        cy6 += (py + qy) * cross;
        // The standard polygon-moment formulas give ∫y² dA and ∫x² dA: the names follow the integrand, not the axis
        ixx12 += (py * py + py * qy + qy * qy) * cross;
        iyy12 += (px * px + px * qx + qx * qx) * cross;
        ixy24 += (px * qy + 2 * px * py + 2 * qx * qy + qx * py) * cross;
    }
    const area = a2 * 0.5;
    if (!Number.isFinite(area) || Math.abs(area) < 1e-15)
        return undefined;
    const cx = cx6 / (6 * area);
    const cy = cy6 / (6 * area);
    // |area| for clockwise and counter-clockwise input alike: the moments must be positive
    const absArea = Math.abs(area);
    const areaSign = area >= 0 ? 1 : -1;
    return {
        area: absArea, cx, cy,
        ixxOrigin: ixx12 / 12 * areaSign,
        iyyOrigin: iyy12 / 12 * areaSign,
        ixyOrigin: ixy24 / 24 * areaSign,
    };
}
/** A body-frame inertia tensor in the world frame: R · I · Rᵀ. */
function rotateInertia(local, rotation) {
    const r = mat3FromQuat(rotation);
    return mat3Mul(mat3Mul(r, local), mat3Transpose(r));
}
