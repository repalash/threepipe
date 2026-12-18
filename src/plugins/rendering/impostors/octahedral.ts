import {Vector2, Vector3} from 'three'

/*
 * Octahedral mapping of directions for impostors, after Ryan Brucks, "Octahedral Impostors" (2018,
 * https://shaderbits.com/blog/octahedral-impostors). The full and hemi-octahedral mappings follow
 * wojtekpil/Godot-Octahedral-Impostors (MIT, Copyright (c) 2020 wojtekpil, K. S. Ernest (iFire) Lee) and
 * agargaro/octahedral-impostor (MIT, Copyright (c) 2025 Andrea Gargaro). `impostorOctahedralGlsl` is the same code
 * for the shaders: the baker places its cameras with these functions, and the impostor's shader finds the frames
 * with the GLSL ones, so the two must match.
 */

const sign = (v: number) => v >= 0 ? 1 : -1

/**
 * The point of the grid, both coordinates in 0..1, of a direction (normalized or not). Full octahedron: the whole
 * sphere; hemi: the upper half (y up), a direction below the horizon is put on it.
 */
export function octDirToGrid(dir: Vector3, hemi: boolean, target = new Vector2()) {
    let x = dir.x, y = dir.y, z = dir.z
    if (hemi) y = Math.max(y, 0)
    const sum = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1
    x /= sum; y /= sum; z /= sum
    if (hemi) return target.set((x + z) * 0.5 + 0.5, (z - x) * 0.5 + 0.5)
    if (y < 0) {
        const ox = x, oz = z
        x = sign(ox) * (1 - Math.abs(oz))
        z = sign(oz) * (1 - Math.abs(ox))
    }
    return target.set(x * 0.5 + 0.5, z * 0.5 + 0.5)
}

/** The direction (normalized) of a point of the grid, both coordinates in 0..1; the inverse of {@link octDirToGrid} */
export function octGridToDir(grid: Vector2, hemi: boolean, target = new Vector3()) {
    if (hemi) {
        const x = grid.x - grid.y, z = grid.x + grid.y - 1
        return target.set(x, 1 - Math.abs(x) - Math.abs(z), z).normalize()
    }
    const cx = grid.x * 2 - 1, cz = grid.y * 2 - 1
    const y = 1 - Math.abs(cx) - Math.abs(cz)
    if (y >= 0) return target.set(cx, y, cz).normalize()
    return target.set(sign(cx) * (1 - Math.abs(cz)), y, sign(cz) * (1 - Math.abs(cx))).normalize()
}

/**
 * The right and up axes of a frame seen from a direction (from the object to the camera): a camera looking along
 * `-dir` with these axes, as `Matrix4.lookAt` with the world up, and `-z` as up when the view is straight up or down.
 */
export function octFrameBasis(dir: Vector3, right: Vector3, up: Vector3) {
    const worldUp = Math.abs(dir.y) > 0.999 ? tempUpPole : tempUp
    right.crossVectors(worldUp, dir).normalize()
    up.crossVectors(dir, right)
}
const tempUp = new Vector3(0, 1, 0)
const tempUpPole = new Vector3(0, 0, -1)

/** {@link octDirToGrid}, {@link octGridToDir} and {@link octFrameBasis} in GLSL, with `IMPOSTOR_HEMI` 0 or 1 */
export const impostorOctahedralGlsl = /* glsl */`
vec2 impSignNZ(vec2 v) { return vec2(v.x >= 0.0 ? 1.0 : -1.0, v.y >= 0.0 ? 1.0 : -1.0); }
vec2 impDirToGrid(vec3 d) {
#if IMPOSTOR_HEMI > 0
    d.y = max(d.y, 0.0);
    vec3 o = d / max(abs(d.x) + abs(d.y) + abs(d.z), 1e-6);
    return vec2(o.x + o.z, o.z - o.x) * 0.5 + 0.5;
#else
    vec3 o = d / max(abs(d.x) + abs(d.y) + abs(d.z), 1e-6);
    if (o.y < 0.0) o.xz = impSignNZ(o.xz) * (1.0 - abs(o.zx));
    return o.xz * 0.5 + 0.5;
#endif
}
vec3 impGridToDir(vec2 g) {
#if IMPOSTOR_HEMI > 0
    vec3 p = vec3(g.x - g.y, 0.0, g.x + g.y - 1.0);
    p.y = 1.0 - abs(p.x) - abs(p.z);
#else
    vec2 c = g * 2.0 - 1.0;
    vec3 p = vec3(c.x, 1.0 - abs(c.x) - abs(c.y), c.y);
    if (p.y < 0.0) p.xz = impSignNZ(c) * (1.0 - abs(c.yx));
#endif
    return normalize(p);
}
void impFrameBasis(vec3 d, out vec3 right, out vec3 up) {
    vec3 worldUp = abs(d.y) > 0.999 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0);
    right = normalize(cross(worldUp, d));
    up = cross(d, right);
}
`
