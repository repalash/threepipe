/**
 * world set: shared helpers for organic shapes (trees, rocks, bushes, nodes) and small camp parts.
 * Everything is built in world space (objects at the origin, vertices placed directly), so `deliver` joins them as is.
 *
 *   rng(seed)                 a seeded random source: r() in [0,1), r.range(a,b), r.pick(list)
 *   blob(s, name, opts)       a lumpy icosphere: canopies, bushes, rocks, nuggets (value noise on the radius)
 *   tube(s, name, pts, r, radii, steps)   a tapering swept tube: trunks, branches, roots, logs, poles, rope
 *   box(s, name, size, at, opts)          a bevelled box (cut stone, crates, planks)
 *   moveVerts(s, name, fn)    rewrite every vertex of an object with fn([x,y,z], i) -> [x,y,z]
 */
import {must} from '../lib.mjs'

/** mulberry32: a small seeded generator, so each variant is the same on every build. */
export function rng(seed) {
    let a = (seed >>> 0) || 1
    const r = () => {
        a |= 0; a = a + 0x6D2B79F5 | 0
        let t = Math.imul(a ^ a >>> 15, 1 | a)
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
        return ((t ^ t >>> 14) >>> 0) / 4294967296
    }
    r.range = (lo, hi) => lo + (hi - lo) * r()
    r.pick = list => list[Math.floor(r() * list.length)]
    r.sign = () => r() < 0.5 ? -1 : 1
    return r
}

/** 3D value noise in [-1, 1]: a hashed lattice with smoothstep interpolation. */
export function noise3(seed = 1) {
    const h = (x, y, z) => {
        let n = (x * 374761393 + y * 668265263 + z * 1274126177 + seed * 974711) | 0
        n = Math.imul(n ^ (n >>> 13), 1274126177)
        return (((n ^ (n >>> 16)) >>> 0) / 4294967295) * 2 - 1
    }
    const sm = t => t * t * (3 - 2 * t)
    const lerp = (a, b, t) => a + (b - a) * t
    return (x, y, z) => {
        const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
        const u = sm(x - xi), v = sm(y - yi), w = sm(z - zi)
        const c = (dx, dy, dz) => h(xi + dx, yi + dy, zi + dz)
        return lerp(
            lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v),
            lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v), w)
    }
}

/** Rewrite every vertex of `name` (object space) with fn. */
export async function moveVerts(s, name, fn) {
    const d = await s.inspect(name, true)
    if (!d) throw new Error(`inspect ${name} failed`)
    const verts = d.vertices.map((p, i) => [i, ...fn(p, i)])
    await must(s, {op: 'vertices', object: name, verts})
    return d
}

/**
 * A lumpy blob: an icosphere whose radius follows value noise, scaled, optionally rotated about y, with its underside
 * pressed flat below `floor` (world y) so it sits on the ground or reads as a flat-bottomed canopy.
 * opts: at [x,y,z], r, scale [sx,sy,sz], sub (1 faceted rock, 2 canopy), amp, freq, seed, floor, floorSquash, yaw.
 * Returns {surface(dir) -> world point}: the blob's surface along a direction (for veins and berries).
 */
export async function blob(s, name, {at = [0, 0, 0], r = 1, scale = [1, 1, 1], sub = 2, amp = 0.2, freq = 1.4, seed = 1,
    floor = null, floorSquash = 0.15, yaw = 0, jitter = 0} = {}) {
    await must(s, {op: 'primitive', type: 'icosphere', name, radius: 1, subdivisions: sub})
    const n = noise3(seed), j = rng(seed * 7 + 3)
    const cy = Math.cos(yaw), sy = Math.sin(yaw)
    const radius = d => 1 + amp * n(d[0] * freq + 11.3, d[1] * freq + 5.1, d[2] * freq + 2.7)
    const place = (d, k = 1) => {
        const l = Math.hypot(...d) || 1
        const u = d.map(c => c / l)
        let x = u[0] * k * r * scale[0], y = u[1] * k * r * scale[1], z = u[2] * k * r * scale[2]
        ;[x, z] = [x * cy - z * sy, x * sy + z * cy]
        x += at[0]; y += at[1]; z += at[2]
        if (floor !== null && y < floor) y = floor - (floor - y) * floorSquash
        return [x, y, z]
    }
    await moveVerts(s, name, p => {
        const k = radius(p.map(c => c / (Math.hypot(...p) || 1))) * (1 + (jitter ? j.range(-jitter, jitter) : 0))
        return place(p, k)
    })
    return {surface: (d, out = 0) => place(d, radius(d.map(c => c / (Math.hypot(...d) || 1))) + out)}
}

/** A swept tube along world points with per-point radius scale (sweep's `radii`). */
export async function tube(s, name, pts, r, radii, steps = 7, extra = {}) {
    return must(s, {op: 'sweep', name, path: pts, radius: r, ...(radii ? {radii} : {}), steps, ...extra})
}

/** A box `size` [w,h,d] centred at `at`, edges bevelled by `bevel` (0 for none), rotated by `rot` (radians, xyz). */
export async function box(s, name, size, at, {bevel = 0.03, segs = 1, rot = null} = {}) {
    await must(s, {op: 'primitive', type: 'cube', name, width: size[0], height: size[1], depth: size[2]})
    if (bevel > 0) await must(s, {op: 'bevel', object: name, offset: bevel, segments: segs})
    if (rot) await must(s, {op: 'transform', object: name, rotate: rot})
    await must(s, {op: 'transform', object: name, move: at})
    await must(s, {op: 'applyTransform', object: name})
}

/** Bake the transform of every named object (so joins and exports keep world positions). */
export async function bake(s, objects) {
    return must(s, {op: 'applyTransform', object: objects})
}

/** Points along a quadratic Bezier from a through control c to b, n+1 samples. */
export function bez(a, c, b, n = 4) {
    const out = []
    for (let i = 0; i <= n; i++) {
        const t = i / n, u = 1 - t
        out.push([0, 1, 2].map(k => u * u * a[k] + 2 * u * t * c[k] + t * t * b[k]))
    }
    return out
}

/** Rope sagging between two points: a catenary-ish parabola, `sag` metres at the middle. */
export function sagPath(a, b, sag = 0.1, n = 6) {
    const out = []
    for (let i = 0; i <= n; i++) {
        const t = i / n
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t])
    }
    return out
}

export const TAU = Math.PI * 2

/**
 * Build several seeded variants in one session: for each [suffix, opts], clear the document, `build(s, opts)`, then
 * deliver (moving parts in `keep`) and export to <dir of $OUT>/<asset>-<suffix>.glb. The first variant is also written
 * to $OUT itself, so run.sh's message points at a real file.
 */
export async function variants(s, asset, list, build, {keep = [], angle = 35} = {}) {
    const {deliver, finish} = await import('../lib.mjs')
    const base = process.env.OUT
    const dir = base.slice(0, base.lastIndexOf('/'))
    const out = []
    for (let i = 0; i < list.length; i++) {
        const [suffix, opts] = list[i]
        const all = (await s.inspect())?.names ?? []
        if (all.length) await must(s, {op: 'delete', object: all})
        const name = suffix ? `${asset}-${suffix}` : asset
        await build(s, opts, name)
        await deliver(s, name, {keep: keep.map(k => k.replace('<asset>', name))})
        const files = [`${dir}/${name}.glb`, ...(i === 0 && `${dir}/${name}.glb` !== base ? [base] : [])]
        for (const f of files) {
            process.env.OUT = f
            out.push(await finish(s, {angle}))
        }
        process.env.OUT = base
    }
    return out
}

/**
 * Chisel a blob into a rock: cut it with `cuts` planes (bisect, outer side cleared, the cut filled), each at a fraction
 * `depth` of the radius from the centre, normals spread over the upper hemisphere and sides, so the rock gets broad
 * flat facets like split stone. A plane that would miss changes nothing.
 */
export async function chisel(s, name, center, r, {cuts = 6, depth = [0.7, 0.88], seed = 1, scale = [1, 1, 1]} = {}) {
    const g = rng(seed * 101 + 7)
    for (let i = 0; i < cuts; i++) {
        const a = i / cuts * TAU + g.range(-0.4, 0.4), el = g.range(-0.15, 1.0)
        const n = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)]
        const k = g.range(depth[0], depth[1]) * r
        const co = [center[0] + n[0] * k * scale[0], center[1] + n[1] * k * scale[1], center[2] + n[2] * k * scale[2]]
        await s.run({op: 'bisect', object: name, planeCo: co, planeNo: n, fill: true, clearOuter: true})
    }
}

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add3 = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const norm3 = a => { const l = Math.hypot(...a) || 1; return a.map(c => c / l) }
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const v3 = {sub: sub3, add: add3, norm: norm3, cross: cross3}

/** Turn and move a group of objects about a pivot (default the origin), then bake their transforms. */
export async function place(s, objects, {rot = null, move = null, pivot = [0, 0, 0]} = {}) {
    if (rot) await must(s, {op: 'transform', object: objects, rotate: rot, pivot})
    if (move) await must(s, {op: 'transform', object: objects, move})
    await must(s, {op: 'applyTransform', object: objects})
}

/** A pointed six-sided crystal from `base` along `dir`, `len` long: gold veins, ore. */
export async function crystal(s, name, base, dir, len, r, sides = 6) {
    const d = norm3(dir)
    return tube(s, name, [base, add3(base, d, len * 0.62), add3(base, d, len)], r, [1, 0.95, 0.08], sides)
}

/** A log along `axis` (x or z) at `at`: bark cylinder with light end-grain discs standing 3 cm proud at both ends. */
export async function log(s, name, at, len, r, {axis = 'x', segs = 8, yaw = 0} = {}) {
    const rot = [0, yaw, 0]
    await must(s, {op: 'primitive', type: 'cylinder', name: `${name}-bark`, radius: r, height: len, segments: segs, axis, position: at, rotation: rot})
    const off = len / 2 + 0.005, e = axis === 'x' ? [1, 0, 0] : [0, 0, 1]
    const ex = [e[0] * Math.cos(yaw) + e[2] * Math.sin(yaw), 0, -e[0] * Math.sin(yaw) + e[2] * Math.cos(yaw)]
    for (const k of [-1, 1]) {
        await must(s, {op: 'primitive', type: 'cylinder', name: `${name}-end${k > 0 ? 'b' : 'a'}`, radius: r * 0.82, height: 0.05, segments: segs, axis,
            position: add3(at, ex, k * off), rotation: rot})
    }
    await must(s, {op: 'applyTransform', object: [`${name}-bark`, `${name}-enda`, `${name}-endb`]})
}

/** A woven basket (lathe, rope colour) at `at`, radius r, height h, with a heap of `fill` blobs on top named <name>-fill. */
export async function basket(s, name, at, r, h, seed = 1) {
    await must(s, {op: 'lathe', name, segments: 10, profile: [[0, 0], [r * 0.8, 0], [r, h * 0.85], [r * 1.06, h], [r * 0.92, h], [r * 0.85, h * 0.9], [0, h * 0.9]], position: at})
    await must(s, {op: 'applyTransform', object: name})
    await blob(s, `${name}-fill`, {at: [at[0], at[1] + h * 0.9, at[2]], r: r * 0.86, scale: [1, 0.5, 1], sub: 1, amp: 0.25, seed, floor: at[1] + h * 0.85, floorSquash: 0.1})
}

/**
 * A pickaxe lying against something: handle from `foot` to `top`, the curved iron head across the handle at the top.
 * Names: <name>-handle (timber-light), <name>-head (iron).
 */
export async function pickaxe(s, name, foot, top) {
    const d = norm3(sub3(top, foot))
    let side = norm3(cross3(d, [0, 1, 0]))
    if (!isFinite(side[0])) side = [1, 0, 0]
    const back = norm3(cross3(side, d)) // perpendicular to both
    await tube(s, `${name}-handle`, [foot, top], 0.035, null, 6)
    const h0 = add3(top, d, -0.06)
    await tube(s, `${name}-head`, [add3(add3(h0, side, 0.38), d, -0.12), add3(add3(h0, side, 0.18), d, 0.0), add3(h0, back, 0.0),
        add3(add3(h0, side, -0.18), d, 0.0), add3(add3(h0, side, -0.38), d, -0.12)], 0.05, [0.2, 0.8, 1.2, 0.8, 0.2], 6)
}

/**
 * A prism along z from z0 to z1 with a polygon section given in world x,y (any winding): the sweep maps profile (x, y)
 * to world (-x, -y) on a +z path, and faces point out when the world polygon runs counter-clockwise seen from +z.
 */
export async function prism(s, name, poly, z0, z1, {x = 0} = {}) {
    let area = 0
    for (let i = 0; i < poly.length; i++) { const [a, b] = [poly[i], poly[(i + 1) % poly.length]]; area += a[0] * b[1] - b[0] * a[1] }
    const ccw = area > 0 ? poly : [...poly].reverse()
    return must(s, {op: 'sweep', name, path: [[x, 0, z0], [x, 0, z1]], profile: ccw.map(([px, py]) => [-px, -py]), normalMode: 'zUp', steps: poly.length})
}

/**
 * A cloth sheet (flags, banners): a grid of nx by ny quads whose vertices go to fn(u, v) -> [x, y, z] (u, v in 0..1),
 * then solidified to `thick` so it is never paper-thin.
 */
export async function cloth(s, name, fn, nx, ny, thick = 0.04) {
    await must(s, {op: 'primitive', type: 'grid', name, size: 1, xSegments: nx, ySegments: ny})
    const d = await s.inspect(name, true)
    const ax = [0, 1, 2].filter(k => d.bounds.size[k] > 1e-6)
    const [a, b] = ax
    await must(s, {op: 'vertices', object: name, verts: d.vertices.map((p, i) => [i, ...fn(p[a] - d.bounds.min[a], p[b] - d.bounds.min[b])])})
    await must(s, {op: 'solidify', object: name, thickness: thick, offset: 0})
}
