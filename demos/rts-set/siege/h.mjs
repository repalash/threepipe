/**
 * siege set helpers: chunky timber pieces placed by end points, wooden wheels, ropes, and moving-part groups with
 * their pivot at the joint. Every piece is painted with a palette material when it is made (lib.mjs `paint`).
 *
 *     const k = kit(s)
 *     await k.beam('rail', 'timber', [0.8, 0.6, -2], [0.8, 0.6, 2], [0.24, 0.28])
 *     const w = await k.wheel('w', [1.1, 0.55, 1.3])
 *     await k.group('cart-wheels-f', [0, 0.55, 1.3], [axle, w, w2])   // pivot at the axle
 *     await k.deliver('cart', ['cart-wheels-*'])
 */
import {Vector3, Quaternion, Euler, Matrix4} from 'three'
import {must, paint, deliver, finish, names} from '../lib.mjs'

const V = a => new Vector3(...a)

/** Euler XYZ that turns local +Y along `dir`; local X is horizontal (dir x up), local Z the rest ("up" for a level beam). */
export function align(dir, roll = 0) {
    const d = V(dir).normalize()
    const up = Math.abs(d.y) > 0.98 ? V([0, 0, 1]) : V([0, 1, 0])
    const X = new Vector3().crossVectors(d, up).normalize(), Z = new Vector3().crossVectors(X, d)
    const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(X, d, Z))
    if (roll) q.multiply(new Quaternion().setFromAxisAngle(V([0, 1, 0]), roll))
    const e = new Euler().setFromQuaternion(q, 'XYZ')
    return [e.x, e.y, e.z]
}

export const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
export const add = (a, b) => a.map((v, i) => v + b[i])
export const mx = p => [-p[0], p[1], p[2]] // mirror across x = 0

export function kit(s) {
    const used = {}
    const uniq = base => { const n = used[base] = (used[base] ?? 0) + 1; return n === 1 ? base : `${base}_${n}` }
    const run = c => must(s, c)
    const k = {
        run, s,
        /** A box: size [w, h, d] centred at `at`, optional Euler `rot`, edges bevelled (`bevel` 0 for none). */
        async box(name, mat, size, at, {rot, bevel = 0.03, seg = 1} = {}) {
            const n = uniq(name)
            await run({op: 'primitive', type: 'cube', name: n, width: size[0], height: size[1], depth: size[2], position: at, ...(rot ? {rotation: rot} : {})})
            if (bevel) await run({op: 'bevel', object: n, offset: bevel, segments: seg})
            await paint(s, n, mat)
            return n
        },
        /** A squared timber from a to b, section [w, t] (w horizontal, t the other way), `ext` past both ends. */
        async beam(name, mat, a, b, [w, t], {bevel = 0.03, ext = 0, roll = 0, seg = 1} = {}) {
            const d = V(b).sub(V(a)), len = d.length() + 2 * ext
            const mid = lerp(a, b, 0.5)
            return k.box(name, mat, [w, len, t], mid, {rot: align(d.toArray(), roll), bevel, seg})
        },
        /** A round piece (log, axle, peg) from a to b, radius r, chamfered ends. */
        async cyl(name, mat, a, b, r, {seg = 10, chamfer, r2, roll = 0} = {}) {
            const n = uniq(name), d = V(b).sub(V(a)), h = d.length() / 2
            const c = chamfer ?? Math.min(0.025, r * 0.3), rb = r2 ?? r
            const profile = c > 0
                ? [[0, -h], [r - c, -h], [r, -h + c], [rb, h - c], [rb - c, h], [0, h]]
                : [[0, -h], [r, -h], [rb, h], [0, h]]
            await run({op: 'lathe', name: n, axis: 'y', segments: seg, profile, position: lerp(a, b, 0.5), rotation: align(d.toArray(), roll)})
            await paint(s, n, mat)
            return n
        },
        /** Lathe a [radius, height] profile about local +Y, then turn +Y along `dir`. */
        async lathe(name, mat, profile, at, {dir = [0, 1, 0], seg = 12, closed = false, roll = 0} = {}) {
            const n = uniq(name)
            await run({op: 'lathe', name: n, axis: 'y', segments: seg, profile, closed, position: at, rotation: align(dir, roll)})
            await paint(s, n, mat)
            return n
        },
        /** A low-poly stone ball / boulder. */
        async ball(name, mat, r, at, {sub = 1, scale} = {}) {
            const n = uniq(name)
            await run({op: 'primitive', type: 'icosphere', name: n, radius: r, subdivisions: sub, position: at, ...(scale ? {scale} : {})})
            await paint(s, n, mat)
            return n
        },
        /** A rope (or any round section) along a path. */
        async rope(name, mat, path, r = 0.035, {steps = 6} = {}) {
            const n = uniq(name)
            await run({op: 'sweep', name: n, path, radius: r, steps})
            await paint(s, n, mat)
            return n
        },
        /**
         * A chunky wooden wheel at `at`, axle along x, its hub sticking out to both sides: timber rim and spokes, an
         * iron tyre and hub cap. Returns the object (origin at the wheel centre).
         */
        async wheel(name, at, {r = 0.55, w = 0.16, spokes = 6, seg = 12, hub = 0.13, hubLen = 0.36, rimDepth = 0.11} = {}) {
            const n = uniq(name), parts = []
            const rIn = r - 0.03 - rimDepth
            parts.push(await k.lathe(n + '-rim', 'timber-light', [[rIn, -w / 2], [r - 0.03, -w / 2], [r - 0.03, w / 2], [rIn, w / 2]], [0, 0, 0], {dir: [1, 0, 0], seg, closed: true}))
            const t = 0.012
            parts.push(await k.lathe(n + '-tyre', 'iron', [[r - 0.036, -w / 2 + t], [r, -w / 2 + t], [r, w / 2 - t], [r - 0.036, w / 2 - t]], [0, 0, 0], {dir: [1, 0, 0], seg, closed: true}))
            parts.push(await k.lathe(n + '-hub', 'timber', [[0, -hubLen / 2], [hub * 0.75, -hubLen / 2], [hub, -hubLen / 2 + 0.05], [hub, hubLen / 2 - 0.05], [hub * 0.75, hubLen / 2], [0, hubLen / 2]], [0, 0, 0], {dir: [1, 0, 0], seg: 10}))
            parts.push(await k.lathe(n + '-cap', 'iron', [[0, -hubLen / 2 - 0.04], [hub * 0.55, -hubLen / 2 - 0.04], [hub * 0.55, hubLen / 2 + 0.04], [0, hubLen / 2 + 0.04]], [0, 0, 0], {dir: [1, 0, 0], seg: 8}))
            // spokes from the hub into the rim
            const sl = rIn + 0.02 - hub * 0.6, sp = await k.box(n + '-spoke', 'timber-light', [0.075, sl, 0.095], [0, hub * 0.6 + sl / 2, 0], {bevel: 0})
            await run({op: 'array', object: sp, count: spokes, axis: 'x', pivot: [0, 0, 0]})
            parts.push(sp)
            await run({op: 'join', object: parts, name: n})
            // stand the wheel on a rim vertex, not on a flat, so it touches the ground at its full radius
            const lo = (await run({op: 'inspect', object: n})).data.bounds.min[1]
            if (-lo < r - 1e-3) await run({op: 'transform', object: n, angle: Math.PI / seg, axis: 'x'})
            await run({op: 'transform', object: n, move: at})
            return n
        },
        /**
         * A six-sided solid from a unit cube whose corners are moved: `corner(sx, sy, sz)` (each -1 or 1) gives each
         * corner's position. Corners that land on each other are welded (a wedge, a pyramid frustum, a triangle prism).
         */
        async hexa(name, mat, corner, {bevel = 0, seg = 1, at = [0, 0, 0]} = {}) {
            const n = uniq(name)
            await run({op: 'primitive', type: 'cube', name: n, size: 1, position: at})
            const vs = (await run({op: 'inspect', object: n, detail: true})).data.vertices
            await run({op: 'vertices', object: n, verts: vs.map((p, i) => [i, ...corner(Math.sign(p[0]), Math.sign(p[1]), Math.sign(p[2]))])})
            await run({op: 'weld', object: n, distance: 0.001})
            if (bevel) await run({op: 'bevel', object: n, offset: bevel, segments: seg})
            await paint(s, n, mat)
            return n
        },
        /** A prism through z0..z1 of the quad [bottom-left, bottom-right, top-right, top-left] in x-y (a triangle: top-right = top-left). */
        async prism(name, mat, q, z0, z1, o = {}) {
            return k.hexa(name, mat, (sx, sy, sz) => [...q[sy < 0 ? (sx < 0 ? 0 : 1) : (sx < 0 ? 3 : 2)], sz < 0 ? z0 : z1], o)
        },
        /**
         * A boat hull: a closed cross-section `profile` ([x, y], y down from the sheer line, x the half-width) swept
         * along the keel line through `st` stations [z, sheerY, scale] (bow at +z). Returns the hull and `at(z, px, py)`,
         * the world point of profile point (px, py) at z (stations interpolated linearly), for rails and decks.
         */
        async hull(name, mat, profile, st) {
            const n = uniq(name)
            await run({op: 'sweep', name: n, path: st.map(([z, y]) => [0, y, z]), profile, radii: st.map(q => q[2]), normalMode: 'zUp', capEnds: true})
            await paint(s, n, mat)
            const at = (z, px, py) => {
                let i = 0; while (i < st.length - 2 && z > st[i + 1][0]) i++
                const [z0, y0, r0] = st[i], [z1, y1, r1] = st[i + 1], t = Math.min(1, Math.max(0, (z - z0) / (z1 - z0)))
                const y = y0 + (y1 - y0) * t, r = r0 + (r1 - r0) * t
                return [px * r, y - py * r, z]
            }
            return {name: n, at}
        },
        /** A swallowtail flag hanging from a pole at `at` (top inner corner), flying towards `dir` (+x or -x), in the x-y plane. */
        async flag(name, mat, at, {w = 0.7, h = 0.42, t = 0.05, dir = 1, notch = 0.2} = {}) {
            const n = await k.box(name, mat, [w, h, t], [at[0] + dir * w / 2, at[1] - h / 2, at[2]], {bevel: 0.015})
            const c = uniq(name + '-cut')
            await run({op: 'primitive', type: 'cube', name: c, width: notch * 1.42, height: notch * 1.42, depth: t * 4, position: [at[0] + dir * w, at[1] - h / 2, at[2]], rotation: [0, 0, Math.PI / 4]})
            await run({op: 'boolean', object: n, with: c})
            await paint(s, n, mat) // the cut faces come from the cutter: give them the flag's material too
            return n
        },
        /** Join parts into a moving part `name` whose origin (pivot) is at `pivot`, identity rotation. */
        async group(name, pivot, parts) {
            parts = parts.flat()
            await run({op: 'applyTransform', object: parts})
            if (parts.length > 1) await run({op: 'join', object: parts})
            await run({op: 'rename', object: parts[0], name})
            await k.pivot(name, pivot)
            return name
        },
        /** Move an object's origin to `pivot` (world), leaving its geometry where it is. Object must be at identity. */
        async pivot(name, pivot) {
            await run({op: 'applyTransform', object: name})
            const nf = (await run({op: 'inspect', object: name})).data.faces
            await run({op: 'transform', object: name, move: pivot})
            await run({op: 'transform', object: name, faces: Array.from({length: nf}, (_, i) => i), move: pivot.map(v => -v)})
        },
        /** Bake every static piece, join it into `asset`, shade and export. `keep`: the moving parts. */
        async deliver(asset, keep = []) {
            const kept = n => keep.some(q => q.endsWith('*') ? n.startsWith(q.slice(0, -1)) : n === q)
            const stat = (await names(s)).filter(n => !kept(n))
            await run({op: 'applyTransform', object: stat})
            await deliver(s, asset, {keep})
            return finish(s)
        },
    }
    return k
}
