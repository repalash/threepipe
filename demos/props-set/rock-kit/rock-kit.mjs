/**
 * rock-kit: the shared core of the rocks and minerals set (rocks-set.spec.md section 2.2).
 *
 * A rock is a radial function on a base mesh, made in JS and handed to the modelling CLI as an OBJ (`import`):
 * 1. base mesh: an icosphere by midpoint subdivision (compact rocks; level n's vertices are a subset of level n + 1's,
 *    so a coarser LOD samples the same surface) or a column mesh (rings x segments with two poles: tall rocks);
 * 2. every vertex moves along its ray from the core centre (or the column axis), so the body is star-shaped and cannot
 *    fold through itself;
 * 3. scrapes: gl-rock's `scrape` (Erkaman, MIT; .repos/gl-rock/example/scrape.js): a plane `strength` below the surface
 *    at a seeded spot, the points within `radius` of it brought onto the plane. Here a spot is a seeded direction (not a
 *    vertex index, so every LOD scrapes the same place), the base ellipsoid gives the spot and its normal, and a point
 *    moves along its ray to the plane, and only inwards (gl-rock projects along the plane normal, which can push points
 *    near the patch edge outwards and break step 2);
 * 4. noise: Blender's Perlin fBm along the ray (the method of Blender's Rock Generator's Displace stack), as a function
 *    of the direction only, so every LOD has the same surface; optional strata (ridged multifractal sampled with x and z
 *    scaled by 0.05, proc-rock's sedimentary setting) and Voronoi cups (regmaglypts);
 * 5. fit: an affine scale per axis and a move so that the body, after the kernel's plane cuts (joints, bedding, the
 *    ground cut: `bisect` with fill), fills the drawn box exactly; the cuts are simulated here by clipping every triangle
 *    against every plane, which gives the cut body's box.
 */
import {MM} from '../lib.mjs'
import {perlinFbm, perlinRidged, voronoiF1} from './noise.mjs'

// ---------------------------------------------------------------- seeded random numbers
/** mulberry32 (chosen): a small, fast 32-bit generator. Returns a function giving [0, 1). */
export function rng(seed) {
    let a = (seed >>> 0) || 0x9e3779b9
    return () => {
        a = (a + 0x6d2b79f5) | 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}
/** A seed for part `k` of a model seeded `seed` (so parts draw independently and adding one does not shift others). */
export const subSeed = (seed, k) => (Math.imul((seed | 0) + 0x9e3779b9, 0x85ebca6b) ^ Math.imul((k | 0) + 1, 0xc2b2ae35)) >>> 0
export const lerp = (a, b, t) => a + (b - a) * t
export const range = (r, a, b) => a + (b - a) * r()
/** A unit vector uniform on the sphere. */
export function randomDir(r) {
    const z = 2 * r() - 1, t = 2 * Math.PI * r(), s = Math.sqrt(1 - z * z)
    return [s * Math.cos(t), z, s * Math.sin(t)]
}

// ---------------------------------------------------------------- vectors
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const len = a => Math.hypot(a[0], a[1], a[2])
export const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
/** Rotate v about a unit axis by angle (Rodrigues). */
export function rotate(v, axis, angle) {
    const c = Math.cos(angle), s = Math.sin(angle), k = axis
    return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)))
}

// ---------------------------------------------------------------- base meshes
const icoCache = new Map()
/** An icosphere of unit radius: icosahedron + `level` midpoint subdivisions. 20 x 4^level triangles. */
export function icosphere(level) {
    if (icoCache.has(level)) return icoCache.get(level)
    const t = (1 + Math.sqrt(5)) / 2
    const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm)
    let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
        [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
    for (let k = 0; k < level; k++) {
        const m = new Map()
        const mid = (a, b) => {
            const key = a < b ? a * 1e6 + b : b * 1e6 + a
            if (m.has(key)) return m.get(key)
            V.push(norm(add(V[a], V[b])))
            m.set(key, V.length - 1)
            return V.length - 1
        }
        const G = []
        for (const [a, b, c] of F) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); G.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]) }
        F = G
    }
    const out = {V, F}
    icoCache.set(level, out)
    return out
}

/**
 * A column mesh: `rings` rings (t from 0 at the bottom to 1 at the top, exclusive) of `segs` vertices, and a pole at
 * each end. Returns params per vertex: {t, a} (a the angle about y; poles have a = null), and outward triangles.
 */
export function columnMesh(rings, segs) {
    const P = [{t: 0, a: null}]
    for (let j = 1; j <= rings; j++) for (let i = 0; i < segs; i++) P.push({t: j / (rings + 1), a: 2 * Math.PI * i / segs})
    P.push({t: 1, a: null})
    const top = P.length - 1, at = (j, i) => 1 + (j - 1) * segs + ((i % segs) + segs) % segs
    const F = []
    // winding: with a measured counter-clockwise about +y seen from above (x = cos a, z = sin a), outward faces are
    // [lower i, upper i, upper i+1] reversed: checked by the closed-and-outward check in run.mjs
    for (let i = 0; i < segs; i++) F.push([0, at(1, i), at(1, i + 1)])
    for (let j = 1; j < rings; j++) for (let i = 0; i < segs; i++) {
        F.push([at(j, i), at(j + 1, i), at(j + 1, i + 1)], [at(j, i), at(j + 1, i + 1), at(j, i + 1)])
    }
    for (let i = 0; i < segs; i++) F.push([top, at(rings, i + 1), at(rings, i)])
    return {P, F}
}

// ---------------------------------------------------------------- the radial body
/** The radius of an ellipsoid with semi-axes e = [ex, ey, ez] along unit direction u. */
const ellipsoidR = (e, u, p = 2) => 1 / Math.pow(Math.abs(u[0] / e[0]) ** p + Math.abs(u[1] / e[1]) ** p + Math.abs(u[2] / e[2]) ** p, 1 / p)
const ellipsoidN = (e, p) => norm([p[0] / e[0] ** 2, p[1] / e[1] ** 2, p[2] / e[2] ** 2])

/**
 * A compact rock: an icosphere at `level`, shaped as the ellipsoid `axes` (semi-axes, before the fit), scraped and
 * displaced. Options (all lengths relative to the largest semi-axis = 1):
 * - scrapes: {count, minDist, strength, radius} (gl-rock defaults 7, 0.8, 0.2, sqrt(0.3) = 0.55)
 * - noise: {scale, amp, detail, roughness} Perlin fBm along the ray
 * - strata: {scale, amp} ridged multifractal of height (x, z x 0.05)
 * - cups: {scale, depth, radius} Voronoi basins (regmaglypts)
 * - power: the base shape's exponent: 2 an ellipsoid, 3 to 4 a superellipsoid (a slab with rounded edges)
 * Returns {pos, faces, centre, unit}: positions in the units of `axes` (unit = the largest semi-axis). Every choice is drawn from `seed`, never from the level.
 */
export function rockBody({level, axes, seed, scrapes = null, noise = null, strata = null, cups = null, power = 2, joints = []}) {
    const {V, F} = icosphere(level)
    const r = rng(seed)
    const m = Math.max(...axes), e = axes.map(v => v / m)
    // the seeded draws, before anything depends on the mesh (lod.md)
    const spots = []
    if (scrapes) {
        for (let k = 0; k < scrapes.count; k++) {
            let d = randomDir(r), tries = 0
            // gl-rock: a spot not too close to the others (100 tries, then let it pass)
            while (spots.some(s => len(sub(s.c, mul(d, ellipsoidR(e, d)))) < scrapes.minDist) && tries++ < 100) d = randomDir(r)
            const c = mul(d, ellipsoidR(e, d)), n = ellipsoidN(e, c)
            spots.push({c, n, r0: sub(c, mul(n, scrapes.strength * range(r, 0.6, 1.4)))})
        }
    }
    // joints: whole planes through the body (a fresh fracture face), {no, depth} with depth the fraction of the
    // ellipsoid's radius along `no` where the plane lies; made like a scrape (radially, a small smooth-min crease) and
    // not by a kernel bisect, whose cut edge across a noisy surface shows as a saw-tooth (seen on the GPU sheets)
    for (const j of joints) {
        const n = norm(j.no), c = mul(n, ellipsoidR(e, n, power) * j.depth)
        spots.push({c, n, r0: c, joint: true})
    }
    const off = [range(r, -100, 100), range(r, -100, 100), range(r, -100, 100)]
    const pos = V.map(u => {
        const base = ellipsoidR(e, u, power)
        let rad = base
        for (const s of spots) {
            // the point where the ray meets the plane through r0 with normal n
            const nu = dot(s.n, u)
            if (nu <= 1e-6) continue
            const t = dot(s.n, s.r0) / nu
            // a polynomial smooth min (Quilez, "smooth minimum") of the surface and the plane, `blend` wide: the facet's
            // edge is a rounded crease that does not depend on where the mesh's vertices fall. gl-rock's hard edge at
            // `radius` left a saw-tooth step at the mesh's resolution (seen on the GPU sheet); the facet now ends where
            // the plane leaves the rock, and `radius` only limits how far from the spot the plane reaches. The blend is
            // about two edges of the finest mesh (0.12 of the radius, joints 0.06): a narrower one aliased into a
            // saw-tooth along creases running at a shallow angle to the mesh's edges (seen on a pile's sheet).
            if (!s.joint && len(sub(mul(u, t), s.r0)) > scrapes.radius) continue
            const k = s.joint ? 0.06 : scrapes.blend ?? 0.12, h = Math.max(k - Math.abs(rad - t), 0) / k
            rad = Math.min(rad, t) - h * h * k / 4
        }
        // a scrape deeper than the core (a strong one on a thin pebble) would put the point through the centre and
        // turn the body inside out (seen on gravel): no scrape takes a point below a quarter of its base radius
        rad = Math.max(rad, 0.25 * base)
        // the noises are sampled on the base shape (a function of the direction only, so every LOD agrees), not on the
        // unit sphere: on a flat slab, sphere directions crowd at the face's centre and the noise pinched there
        const q = mul(u, ellipsoidR(e, u, power))
        let f = 1
        if (noise) f += noise.amp * perlinFbm(add(mul(q, noise.scale), off), noise.detail ?? 3, noise.roughness ?? 0.5, 2, false)
        if (strata) f += strata.amp * (perlinRidged([q[0] * strata.scale * 0.05 + off[0], q[1] * strata.scale + off[1], q[2] * strata.scale * 0.05 + off[2]], 3, 0.5, 2.5, 1, 2) - 1)
        if (cups) {
            const v = voronoiF1(add(mul(q, cups.scale), off), 1)
            const k = Math.max(0, 1 - v.distance / cups.radius)
            f -= cups.depth * k * k
        }
        // back to the units of `axes` (the scrapes and noise above work on the body scaled to a largest semi-axis of 1)
        return mul(u, rad * Math.max(f, 0.3) * m)
    })
    return {pos, faces: F, centre: [0, 0, 0], unit: m}
}

/**
 * A column body: `radius(t, a)` (m, before the fit) at height `y(t)` for t in [0, 1], on a columnMesh. Poles sit on
 * the axis at y(0) and y(1). Returns {pos, faces, axis: true}.
 */
export function columnBody({rings, segs, radius, y}) {
    const {P, F} = columnMesh(rings, segs)
    const pos = P.map(({t, a}) => {
        if (a === null) return [0, y(t), 0]
        const rr = radius(t, a)
        return [rr * Math.cos(a), y(t), rr * Math.sin(a)]
    })
    return {pos, faces: F, axis: true}
}

// ---------------------------------------------------------------- plane cuts and the fit
/**
 * Clip a polygon by a plane's inner side ((p - co) . no <= 0). Sutherland-Hodgman.
 */
function clipPoly(poly, pl) {
    const out = []
    const d = p => dot(sub(p, pl.co), pl.no)
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length], da = d(a), db = d(b)
        if (da <= 0) out.push(a)
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) out.push(add(a, mul(sub(b, a), da / (da - db))))
    }
    return out
}

/** Is p inside the closed triangle mesh? (parity of crossings of a ray in a fixed, skew direction) */
export function insideMesh(p, pos, faces) {
    const d = norm([0.5773, 0.5779, 0.5767])
    let n = 0
    for (const f of faces) for (let k = 1; k + 1 < f.length; k++) {
        const a = pos[f[0]], e1 = sub(pos[f[k]], a), e2 = sub(pos[f[k + 1]], a)
        const h = cross(d, e2), det = dot(e1, h)
        if (Math.abs(det) < 1e-14) continue
        const s = sub(p, a), u = dot(s, h) / det
        if (u < 0 || u > 1) continue
        const q = cross(s, e1), v = dot(d, q) / det
        if (v < 0 || u + v > 1) continue
        if (dot(e2, q) / det > 0) n++
    }
    return n % 2 === 1
}

/** The point where three planes meet, or null when they do not meet in one point. */
function meet3(a, b, c) {
    const n1 = a.no, n2 = b.no, n3 = c.no, det = dot(n1, cross(n2, n3))
    if (Math.abs(det) < 1e-9) return null
    const d1 = dot(n1, a.co), d2 = dot(n2, b.co), d3 = dot(n3, c.co)
    return mul(add(add(mul(cross(n2, n3), d1), mul(cross(n3, n1), d2)), mul(cross(n1, n2), d3)), 1 / det)
}

/**
 * The box of a body after cutting off the outer side of every plane (what the kernel's bisects with fill leave): the
 * clipped triangles' points, plus every corner where three cut planes meet inside the body (a corner of three fill
 * faces lies on no triangle of the original surface: missing it once put a slab's box 4 mm out).
 */
export function cutBounds(pos, faces, planes) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    const take = p => { for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]) } }
    for (const f of faces) {
        let poly = f.map(i => pos[i])
        for (const pl of planes) { poly = clipPoly(poly, pl); if (!poly.length) break }
        poly.forEach(take)
    }
    for (let i = 0; i < planes.length; i++) for (let j = i + 1; j < planes.length; j++) for (let k = j + 1; k < planes.length; k++) {
        const p = meet3(planes[i], planes[j], planes[k])
        if (!p || planes.some(pl => dot(sub(p, pl.co), pl.no) > 1e-9)) continue
        if (insideMesh(p, pos, faces)) take(p)
    }
    return {min, max}
}

/**
 * Fit a body and its cut planes into the box [min, max] (world, metres): the planes are given in the body's own space;
 * an affine map (scale per axis, then a move) takes body and planes to the box such that the cut body fills it.
 * `planesWorld` are planes already in world space that must stay put (the ground cut at y = -embed): they are mapped
 * back through the same transform by iterating (2 passes are exact for axis-aligned world planes).
 */
export function fit(body, planes, min, max) {
    const b = cutBounds(body.pos, body.faces, planes)
    const s = [0, 1, 2].map(k => (max[k] - min[k]) / (b.max[k] - b.min[k]))
    const t = [0, 1, 2].map(k => min[k] - b.min[k] * s[k])
    const map = p => [p[0] * s[0] + t[0], p[1] * s[1] + t[1], p[2] * s[2] + t[2]]
    const pos = body.pos.map(map)
    const outPlanes = planes.map(pl => ({co: map(pl.co), no: norm([pl.no[0] / s[0], pl.no[1] / s[1], pl.no[2] / s[2]])}))
    return {...body, pos, planes: outPlanes, centre: body.centre ? map(body.centre) : null, scale: s, move: t, map}
}

/**
 * The ground cut in the body's own space: a horizontal plane `frac` of the body's height above its lowest point,
 * removing what is below. fit() scales y linearly and keeps it horizontal, so after the fit it lies exactly at the
 * box's min y (= -embed): the flat buried base.
 */
export function groundPlane(body, frac = 0.12) {
    const ys = body.pos.map(p => p[1]), lo = Math.min(...ys), hi = Math.max(...ys)
    return {co: [0, lo + frac * (hi - lo), 0], no: [0, -1, 0]}
}

// ---------------------------------------------------------------- hand-off to the CLI
/** Faces wound outward: reversed when the closed mesh's signed volume is negative (a cutter that is inside out is
 *  added by a DIFFERENCE instead of taken away: seen on the meteorite's first cracks). */
export function outward(pos, faces) {
    return volumeCentroid(pos, faces).volume < 0 ? faces.map(f => [...f].reverse()) : faces
}

/** Import a closed helper mesh (a cutter: no slot, not a part), wound outward. */
export function importCutter(b, name, pos, faces) {
    b.run({op: 'import', format: 'obj', data: Buffer.from(toOBJ(pos, outward(pos, faces))).toString('base64'), name, weld: 1e-7})
    return name
}

/** An OBJ string of positions and faces (1-based), for the `import` command. */
export function toOBJ(pos, faces) {
    const v = pos.map(p => `v ${p[0].toFixed(6)} ${p[1].toFixed(6)} ${p[2].toFixed(6)}`)
    const f = faces.map(t => 'f ' + t.map(i => i + 1).join(' '))
    return v.join('\n') + '\n' + f.join('\n') + '\n'
}

/**
 * Add a body to the builder: import it, cut it by its planes (kernel `bisect`, clearOuter, fill), register its slot
 * and shading angle, and (if `star`) a check that it is star-shaped about its centre or axis.
 */
export function addBody(b, name, slot, body, {smooth, star = true} = {}) {
    b.run({op: 'import', format: 'obj', data: Buffer.from(toOBJ(body.pos, body.faces)).toString('base64'), name, weld: 1e-7})
    for (const pl of body.planes ?? []) b.run({op: 'bisect', object: name, planeCo: pl.co, planeNo: pl.no, clearOuter: true, fill: true})
    b.add(name, slot)
    b.smooth.set(name, smooth ?? [30, 35, 45][b.lod])
    if (star) starCheck(b, name, body)
    return name
}

// ---------------------------------------------------------------- measured checks (b.verify)
/** One inspect of an object with every vertex and face, for a verify. */
export const inspectAll = name => ({op: 'inspect', object: name, detail: true, limit: 10000000})
/** The detail an inspect result carries for one object. */
export function detailOf(res, name) {
    const d = res?.data
    const list = Array.isArray(d) ? d : d?.objects ?? [d]
    const o = list.find(x => x && (x.name === name || x.object === name)) ?? list[0]
    const p = o?.transform?.position ?? o?.position ?? [0, 0, 0]
    return {V: (o?.vertices ?? []).map(v => [v[0] + p[0], v[1] + p[1], v[2] + p[2]]), F: o?.faceVerts ?? []}
}

/** Newell's normal of a polygon (not normalised: its length is twice the area). */
export function newell(V, f) {
    const n = [0, 0, 0]
    for (let i = 0; i < f.length; i++) {
        const a = V[f[i]], c = V[f[(i + 1) % f.length]]
        n[0] += (a[1] - c[1]) * (a[2] + c[2]); n[1] += (a[2] - c[2]) * (a[0] + c[0]); n[2] += (a[0] - c[0]) * (a[1] + c[1])
    }
    return n
}

/**
 * Star-shaped: every face's fan of tetrahedra with the core centre (or, for a column, the axis point at the face's
 * centroid height) has positive volume. With the radial construction this shows the surface does not fold through
 * itself. Faces in a cut plane (bisect fill) are planar polygons: their fan is checked as a whole.
 */
export function starCheck(b, name, body) {
    const centre = body.centre
    b.verify(`${name}: star-shaped about its ${body.axis ? 'axis' : 'centre'} (no self-intersection)`, [inspectAll(name)], ([res]) => {
        const {V, F} = detailOf(res, name)
        let worst = Infinity
        for (const f of F) {
            const c = f.reduce((s, i) => add(s, V[i]), [0, 0, 0]).map(v => v / f.length)
            // a column's axis is the pre-fit y axis moved by the fit (or a leaning axis the builder gives as axisAt)
            const n = newell(V, f)
            // seen from the axis at the face's height, moved 1 cm into the body along y (against the face's normal): a cap
            // face (the ground cut, a dome's top, a hoodoo cap's underside) then looks away from it as a side face does
            const yc = c[1] - norm(n)[1] * 0.01
            const o = body.axisAt ? body.axisAt(yc) : body.axis ? [body.move?.[0] ?? 0, yc, body.move?.[2] ?? 0] : centre
            const area = len(n) / 2
            if (area < 1e-12) continue
            // signed height of the centre below the face plane (positive: the face looks away from the centre)
            worst = Math.min(worst, dot(norm(n), sub(c, o)))
        }
        return {got: `min face distance ${(worst / MM).toFixed(2)} mm over ${F.length} faces`, want: '> 0', ok: worst > 0 && F.length > 0}
    })
}

/** The area of the section of a closed mesh at height y (shoelace of the cut segments, oriented by the faces). */
export function sectionArea(V, F, y) {
    let a = 0
    for (const f of F) {
        for (let k = 1; k + 1 < f.length; k++) {
            const tri = [V[f[0]], V[f[k]], V[f[k + 1]]]
            const pts = []
            for (let i = 0; i < 3; i++) {
                const p = tri[i], q = tri[(i + 1) % 3], dp = p[1] - y, dq = q[1] - y
                if ((dp < 0 && dq >= 0) || (dp >= 0 && dq < 0)) {
                    const t = dp / (dp - dq)
                    pts.push({p: [p[0] + (q[0] - p[0]) * t, p[2] + (q[2] - p[2]) * t], up: dq >= 0})
                }
            }
            if (pts.length !== 2) continue
            // the segment's direction from the triangle's outward normal: going round with the inside on the left
            const n = cross(sub(tri[1], tri[0]), sub(tri[2], tri[0]))
            let [s, e] = [pts[0].p, pts[1].p]
            // the tangent along the loop is up x n projected: choose the order whose direction matches n x up
            const dir = [e[0] - s[0], e[1] - s[1]], want = [-n[2], n[0]] // (n x [0,1,0]) in (x, z): [-nz, nx]
            if (dir[0] * want[0] + dir[1] * want[1] < 0) [s, e] = [e, s]
            a += s[0] * e[1] - e[0] * s[1]
        }
    }
    return Math.abs(a) / 2
}

/** Embedded: min y = -embed (a landmark), and the section at y = 0 covers at least `frac` of the plan box. */
export function embedCheck(b, name, embed, frac = 0.25) {
    b.landmark(`${name}: buried ${(embed / MM).toFixed(0)} mm (min y)`, name, 'min', 'y', -embed)
    b.verify(`${name}: ground section at y = 0 (no rock on a point)`, [inspectAll(name)], ([res]) => {
        const {V, F} = detailOf(res, name)
        const xs = V.map(v => v[0]), zs = V.map(v => v[2])
        const box = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs))
        const a = sectionArea(V, F, 0)
        return {got: `${(a / box * 100).toFixed(1)}% of the plan box (${a.toFixed(4)} m²)`, want: `>= ${(frac * 100).toFixed(0)}%`, ok: a >= frac * box}
    })
}

/** The volume and volume centroid of a closed triangle mesh (tetra fan from the origin). */
export function volumeCentroid(V, F) {
    let vol = 0, c = [0, 0, 0]
    for (const f of F) for (let k = 1; k + 1 < f.length; k++) {
        const a = V[f[0]], p = V[f[k]], q = V[f[k + 1]]
        const v = dot(a, cross(p, q)) / 6
        vol += v
        c = add(c, mul(add(add(a, p), q), v / 4))
    }
    return {volume: vol, centroid: mul(c, 1 / vol)}
}

// ---------------------------------------------------------------- dropping a rock onto others (piles)
/** A grid of a mesh's triangles by their plan (x, z) box, for vertical ray casts. */
export function planGrid(pos, faces, cell = 0.05) {
    const g = new Map(), tris = []
    for (const f of faces) for (let k = 1; k + 1 < f.length; k++) tris.push([pos[f[0]], pos[f[k]], pos[f[k + 1]]])
    tris.forEach((t, i) => {
        const x0 = Math.floor(Math.min(t[0][0], t[1][0], t[2][0]) / cell), x1 = Math.floor(Math.max(t[0][0], t[1][0], t[2][0]) / cell)
        const z0 = Math.floor(Math.min(t[0][2], t[1][2], t[2][2]) / cell), z1 = Math.floor(Math.max(t[0][2], t[1][2], t[2][2]) / cell)
        for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const k = x + ',' + z; if (!g.has(k)) g.set(k, []); g.get(k).push(i) }
    })
    return {g, tris, cell}
}
/** The heights where a vertical line at (x, z) crosses a mesh (sorted). */
export function heightsAt(grid, x, z) {
    const ids = grid.g.get(Math.floor(x / grid.cell) + ',' + Math.floor(z / grid.cell)) ?? []
    const out = []
    for (const i of ids) {
        const [a, b, c] = grid.tris[i]
        const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])
        if (Math.abs(d) < 1e-14) continue
        const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / d
        const v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / d
        if (u < 0 || v < 0 || u + v > 1) continue
        out.push(a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]))
    }
    return out.sort((p, q) => p - q)
}
/**
 * How far a body can fall straight down before it meets a support (another mesh, or the plane y = floor): the least,
 * over the body's vertices, of the gap to the support's top below them, and over the supports' vertices, of the gap to
 * the body's underside above them (vertex-face contacts; an edge-edge contact can sink it by up to an edge's sag, which
 * the contact check measures). Returns {drop, by} (by: the support index, or -1 for the floor).
 */
/** A mesh's vertices and its edges' midpoints and quarter points (test points for contacts: vertex-face contacts alone
 *  missed edge-edge ones by up to a few mm, seen as 3.4 mm deep contacts in a pile). */
function samplePoints(pos, faces) {
    const out = [...pos], seen = new Set()
    for (const f of faces) for (let i = 0; i < f.length; i++) {
        const a = f[i], c = f[(i + 1) % f.length], key = a < c ? a * 1e7 + c : c * 1e7 + a
        if (seen.has(key)) continue
        seen.add(key)
        for (const t of [0.25, 0.5, 0.75]) out.push(add(pos[a], mul(sub(pos[c], pos[a]), t)))
    }
    return out
}
export function fallDistance(body, supports, floor = -Infinity) {
    let drop = Infinity, by = -1
    for (const p of body.pos) { const d = p[1] - floor; if (d < drop) { drop = d; by = -1 } }
    const own = planGrid(body.pos, body.faces), pts = samplePoints(body.pos, body.faces)
    supports.forEach((s, si) => {
        s.grid ??= planGrid(s.pos, s.faces)
        s.samples ??= samplePoints(s.pos, s.faces)
        for (const p of pts) {
            const hs = heightsAt(s.grid, p[0], p[2]).filter(h => h <= p[1] + 1e-9)
            if (hs.length) { const d = p[1] - hs[hs.length - 1]; if (d < drop) { drop = d; by = si } }
        }
        for (const q of s.samples) {
            const hs = heightsAt(own, q[0], q[2]).filter(h => h >= q[1] - 1e-9)
            if (hs.length) { const d = hs[0] - q[1]; if (d < drop) { drop = d; by = si } }
        }
    })
    return {drop, by}
}
/** The convex hull (Andrew's monotone chain) of plan points [x, z]. */
export function hull2(pts) {
    const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    const lo = [], hi = []
    for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q) }
    for (const q of p.reverse()) { while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q) }
    return lo.slice(0, -1).concat(hi.slice(0, -1))
}
/** Is plan point c inside the convex polygon h (counter-clockwise), with a margin (m) inside its edges? */
export function insideHull(h, c, margin = 0) {
    if (h.length < 3) return false
    for (let i = 0; i < h.length; i++) {
        const a = h[i], b = h[(i + 1) % h.length], l = Math.hypot(b[0] - a[0], b[1] - a[1])
        if (((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / l < margin) return false
    }
    return true
}
/**
 * Statically stable on its supports: the plan position of the body's volume centroid lies inside the convex hull of
 * the plan positions of its contact points: its points (vertices and edge samples) within `tol` above a support's top
 * or inside it, and the supports' points within `tol` below its underside or inside it. A rock leaning on nothing but a
 * point is not stable. (Counting only vertices inside a support found too few points at a 0.5 mm deep contact.)
 */
export function stableOn(V, F, supports, tol = 3 * MM) {
    const {centroid} = volumeCentroid(V, F)
    const pts = [], own = planGrid(V, F)
    for (const s of supports) {
        const g = planGrid(s.V, s.F)
        for (const p of samplePoints(V, F)) {
            const hs = heightsAt(g, p[0], p[2])
            // inside (odd crossings above) or just above the top below it
            const above = hs.filter(h => h > p[1]).length, below = hs.filter(h => h <= p[1])
            if (above % 2 === 1 || (below.length && p[1] - below[below.length - 1] <= tol)) pts.push([p[0], p[2]])
        }
        for (const q of samplePoints(s.V, s.F)) {
            const hs = heightsAt(own, q[0], q[2])
            const above = hs.filter(h => h > q[1])
            if (above.length % 2 === 1 || (above.length && above[0] - q[1] <= tol)) pts.push([q[0], q[2]])
        }
    }
    const h = hull2(pts)
    return {ok: insideHull(h, [centroid[0], centroid[2]]), contacts: pts.length, hull: h, centroid}
}

/** The body as the kernel will hold it after its plane cuts, as a triangle soup: every face clipped by every plane,
 *  plus each plane's cap as the convex hull of the cut's points on it (the cap faces were left out at first, and a rock
 *  slid into another through its missing joint face: a 3 mm deep contact). A non-convex cap is covered by its hull: a
 *  little more than the kernel's fill, so a contact found against it is never deeper. */
export function clippedSoup(body) {
    if (!body.planes?.length) return body
    const pos = [], faces = []
    const onPlane = body.planes.map(() => [])
    for (const f of body.faces) {
        let poly = f.map(i => body.pos[i])
        for (const pl of body.planes) { poly = clipPoly(poly, pl); if (!poly.length) break }
        if (poly.length < 3) continue
        const base = pos.length
        pos.push(...poly)
        for (let k = 1; k + 1 < poly.length; k++) faces.push([base, base + k, base + k + 1])
        for (const p of poly) body.planes.forEach((pl, k) => { if (Math.abs(dot(sub(p, pl.co), pl.no)) < 1e-7) onPlane[k].push(p) })
    }
    body.planes.forEach((pl, k) => {
        const pts = onPlane[k]
        if (pts.length < 3) return
        const u = norm(Math.abs(pl.no[1]) < 0.9 ? cross(pl.no, [0, 1, 0]) : cross(pl.no, [1, 0, 0])), v = cross(pl.no, u)
        const h = hull2(pts.map(p => [dot(sub(p, pl.co), u), dot(sub(p, pl.co), v)]))
        if (h.length < 3) return
        const base = pos.length
        for (const [a, c] of h) pos.push(add(pl.co, add(mul(u, a), mul(v, c))))
        for (let k2 = 1; k2 + 1 < h.length; k2++) faces.push([base, base + k2 + 1, base + k2])
    })
    return {...body, pos, faces, planes: []}
}
