/**
 * Plan geometry for the town set: polygons in plan (x, z), turned local frames, mitres where walls and mouldings meet
 * at an angle, and roofs of equal pitch over any eave polygon (gables, hips, a splayed corner's facet): each eave plane
 * rises inward from its eave line; the roof is their lower envelope, so each facet covers the plan region where its
 * plane is the lowest (the hips and the ridge fall out as the region borders), and the walls are cut by the region
 * above every plane's underside.
 */
import {MM} from './common.mjs'

// ---- 2D (plan) helpers: points [x, z] ----
export const sub = (a, c) => [a[0] - c[0], a[1] - c[1]], add = (a, c) => [a[0] + c[0], a[1] + c[1]], mul = (a, k) => [a[0] * k, a[1] * k]
export const dot = (a, c) => a[0] * c[0] + a[1] * c[1], len = a => Math.hypot(a[0], a[1]), unit = a => mul(a, 1 / len(a))
/** a line by a point and its unit normal: the side the normal points to is "in" */
export function clip(poly, n, c) { // keep n·p + c >= 0 (Sutherland-Hodgman)
    const out = [], f = p => dot(n, p) + c
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b)
        if (fa >= 0) out.push(a)
        if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) }
    }
    return out.filter((p, i) => len(sub(p, out[(i + 1) % out.length])) > 1e-9)
}
export const area = poly => poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0) / 2
export const centroid = poly => { const n = poly.length; return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n] }
/** offset a convex polygon's edges inward by d (each edge's own d: a number or an array) */
export function inset(poly, d) {
    const n = poly.length, ds = Array.isArray(d) ? d : poly.map(() => d), c = centroid(poly)
    let out = [[-1e3, -1e3], [1e3, -1e3], [1e3, 1e3], [-1e3, 1e3]]
    for (let i = 0; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n], t = unit(sub(b, a)); let nn = [-t[1], t[0]]
        if (dot(nn, sub(c, a)) < 0) nn = mul(nn, -1)
        out = clip(out, nn, -dot(nn, a) - ds[i])
    }
    return out
}

/** turn (x, z) about +y by angle φ (radians), as the transform command turns: (x, z) -> (x cos + z sin, -x sin + z cos) */
export const turn2 = ([x, z], f) => [x * Math.cos(f) + z * Math.sin(f), -x * Math.sin(f) + z * Math.cos(f)]
/** the angle that turns local +z (a wall's outside) onto the unit direction `out` */
export const angleFor = out => Math.atan2(out[0], out[1])

/**
 * Turn parts built in a local frame (made at the origin: x along, z out) by φ about +y and move them; bake the
 * transforms (join and measure need it) and update the registry's boxes.
 */
export function turnParts(R, names, f, move, {all = false} = {}) {
    const b = R.b, list = all ? names : names.filter(n => R.boxes.has(n) || b.objects.includes(n))
    if (!list.length) return
    b.run({op: 'transform', object: list, angle: f, axis: 'y', pivot: [0, 0, 0]})
    b.run({op: 'transform', object: list, move})
    for (const n of list) b.run({op: 'applyTransform', object: n})
    for (const n of list) {
        const bx = R.boxes.get(n); if (!bx) continue
        const cs = []
        for (const x of [bx[0][0], bx[1][0]]) for (const z of [bx[0][2], bx[1][2]]) cs.push(add(turn2([x, z], f), [move[0], move[2]]))
        R.boxes.set(n, [[Math.min(...cs.map(p => p[0])), bx[0][1] + move[1], Math.min(...cs.map(p => p[1]))], [Math.max(...cs.map(p => p[0])), bx[1][1] + move[1], Math.max(...cs.map(p => p[1]))]])
    }
}

/** a half-space cutter: a big box whose face lies on the vertical plane through `c` with outward unit normal `m`
 *  (everything on the +m side within `reach` is cut), from y0 to y1 */
export function halfSpace(b, name, c, m, {reach = 3, y0 = -1, y1 = 40} = {}) {
    const f = Math.atan2(-m[1], m[0]) // turns local +x onto m
    const ctr = add(c, mul(m, reach / 2))
    b.run({op: 'primitive', type: 'cube', name, width: reach, height: y1 - y0, depth: 2 * reach, position: [0, (y0 + y1) / 2, 0]})
    b.run({op: 'transform', object: name, angle: f, axis: 'y', pivot: [0, 0, 0]})
    b.run({op: 'transform', object: name, move: [ctr[0], 0, ctr[1]]})
    return name
}

/** the mitre between two faces meeting at a vertical corner line through c: the plane equidistant from both faces
 *  (their outward normals na, nb); returns the unit normal pointing to a's side */
export function mitreNormal(na, nb) { return unit(sub(nb, na)) } // n·(p - c) > 0 on b's side ... see cutMitre

/** cut a part on the far side of the mitre at corner c: `keep` is a point on the side to keep */
export function cutMitre(b, name, c, na, nb, keep, opts = {}) {
    let m = unit(sub(na, nb))
    if (dot(m, sub(keep, c)) > 0) m = mul(m, -1) // m points away from the kept side
    b.cut(name, [halfSpace(b, `${name}-mitre${opts.tag ?? ''}`, c, m, opts)])
}

// ---- roofs of equal pitch over an eave polygon ----

/**
 * The eave planes: for each eave edge [a, b] (plan points) its inward unit normal n and offset, so its underside is
 * y = y0 + tan(pitch) * (n·p + c). `inside` is a point inside the roof.
 */
export function eavePlanes(edges, inside, y0, pitch) {
    const t = Math.tan(pitch)
    return edges.map(([a, b]) => {
        const d = unit(sub(b, a)); let n = [-d[1], d[0]]
        if (dot(n, sub(inside, a)) < 0) n = mul(n, -1)
        return {a, b, n, c: -dot(n, a), y0, t, at: p => y0 + t * (dot(n, p) - dot(n, a))}
    })
}
/** the roof's underside at a plan point: the lowest of the planes */
export const underAt = (planes, p) => Math.min(...planes.map(q => q.at(p)))

/**
 * Build the roof: one facet per eave plane, its covering `t` thick (perpendicular) in courses of `gauge` with a `step`
 * at each tail (mode 'full'), or flat at the courses' mean plane ('mean'); each facet clipped to its plan region within
 * `poly` (the roof's outline in plan: the eave lines and any open ends, a party line or a gable's face).
 * Returns {facets: [{name, region, plane}], planes, hips: [[p0, p1] 3D], ridges: [[p0, p1] 3D], top(p)}.
 */
export function hipRoof(R, prefix, {poly, edges, inside, y0, pitch, t, gauge, step, mode, slot, extend = []}) {
    const b = R.b, planes = eavePlanes(edges, inside, y0, pitch), cos = Math.cos(pitch), tan = Math.tan(pitch)
    const facets = []
    const L = 40 // half length of a facet's raw prism (m)
    planes.forEach((pl, i) => {
        // its region: inside the outline, where this plane is the lowest
        let reg = poly.slice()
        planes.forEach((q, j) => { if (j !== i) { const nn = sub(q.n, pl.n), cc = q.c - pl.c; const k = len(nn); if (k > 1e-9) reg = clip(reg, mul(nn, 1 / k), cc / k) } })
        if (reg.length < 3 || Math.abs(area(reg)) < 1e-6) return
        // the facet's raw covering: along local x, the eave at local z = 0 rising towards -z, turned onto the plane
        const name = `${prefix}${i}`
        const run = Math.max(...reg.map(p => dot(pl.n, p) + pl.c)) + 0.5
        const dy = t / cos
        const under = z => -z * tan // local: rises towards -z
        const top = z => under(z) + dy
        const sec = [[0, under(0)], [-run, under(-run)], [-run, top(-run) + (mode === 'full' ? 0 : step / 2)]]
        if (mode === 'full') {
            const n = Math.max(1, Math.ceil(run / cos / gauge)), dz = gauge * cos
            for (let k = n - 1; k >= 0; k--) { const za = -(k + 1) * dz, zb = -k * dz; sec.push([Math.max(za, -run), top(Math.max(za, -run))], [zb, top(zb) + step]) }
            sec.push([0, top(0)])
        } else sec.push([0, top(0) + step / 2])
        b.prismX(name, slot, sec.map(([z, y]) => [z, y + y0]), -L, L)
        const f = angleFor(mul(pl.n, -1)) // local +z (outward, away from the roof) onto -n
        b.run({op: 'transform', object: name, angle: f, axis: 'y', pivot: [0, 0, 0]})
        b.run({op: 'transform', object: name, move: [pl.a[0], 0, pl.a[1]]})
        b.run({op: 'applyTransform', object: name})
        // clip it to its region (a vertical prism of the region, grown nowhere: its sides are the hip and ridge planes)
        const cut = `${name}-region`
        b.prismY(cut, null, reg, y0 - 1, y0 + 30)
        b.run({op: 'boolean', object: name, with: cut, operation: 'INTERSECT'})
        b.smooth.set(name, 5)
        const ys = reg.map(p => pl.at(p))
        R.add(name, [Math.min(...reg.map(p => p[0])), Math.min(...ys), Math.min(...reg.map(p => p[1]))], [Math.max(...reg.map(p => p[0])), Math.max(...ys) + dy + step, Math.max(...reg.map(p => p[1]))])
        facets.push({name, region: reg, plane: pl, i})
    })
    // hips and ridges: region edges shared by two facets (not on the outline)
    const hips = [], ridges = []
    const onOutline = (p, q) => poly.some((a, i) => { const c = poly[(i + 1) % poly.length], d = unit(sub(c, a)), nn = [-d[1], d[0]]; return Math.abs(dot(nn, sub(p, a))) < 1e-6 && Math.abs(dot(nn, sub(q, a))) < 1e-6 })
    const seen = new Set()
    for (const fa of facets) for (let k = 0; k < fa.region.length; k++) {
        const p = fa.region[k], q = fa.region[(k + 1) % fa.region.length]
        if (len(sub(p, q)) < 1e-4 || onOutline(p, q)) continue
        const key = [p, q].map(v => v.map(x => x.toFixed(4)).join(',')).sort().join('|')
        if (seen.has(key)) continue; seen.add(key)
        const y = v => underAt(planes, v)
        const seg = [[p[0], y(p), p[1]], [q[0], y(q), q[1]]]
        if (Math.abs(seg[0][1] - seg[1][1]) < 1e-4) ridges.push(seg); else hips.push(seg)
    }
    return {facets, planes, hips, ridges, dy: t / cos, top: p => underAt(planes, p) + t / cos}
}

/**
 * Cutters for the region above the roof's underside: one big turned box over each plane (their union is the region
 * above the lowest plane). `tag` keeps the names unique (each wall needs its own copies: cutters are used up).
 */
export function aboveRoof(b, tag, planes, {lift = 0} = {}) {
    return planes.map((pl, i) => {
        const n = `${tag}-roof${i}`, cos = Math.cos(Math.atan(pl.t)), H = 30
        // a box lying on the plane: local x along the eave, its underside on the plane (local z inward = up the slope)
        b.run({op: 'primitive', type: 'cube', name: n, width: 80, height: H, depth: 80, position: [0, H / 2, -40]})
        b.run({op: 'transform', object: n, angle: Math.atan(pl.t), axis: 'x', pivot: [0, 0, 0]})
        b.run({op: 'transform', object: n, angle: angleFor(mul(pl.n, -1)), axis: 'y', pivot: [0, 0, 0]})
        b.run({op: 'transform', object: n, move: [pl.a[0], pl.y0 + lift, pl.a[1]]})
        void cos
        return n
    })
}

/** a roll (ridge or hip tile) along a 3D segment: a half round of radius r over the line, its foot `sink` below it */
export function roll(R, name, slot, [p0, p1], {r = 0.13, rise = 0.12, sink = 0.04, seg = 6} = {}) {
    // the sweep's profile: x across (horizontal, right of travel), y down (tangent x normal)
    const prof = [[r, sink]]
    for (let k = 0; k <= seg; k++) { const a = Math.PI * k / seg; prof.push([r * Math.cos(a), -rise * Math.sin(a)]) }
    prof.push([-r, sink])
    prof.reverse() // outward winding (measured: the other order gives a negative volume)
    R.b.run({op: 'sweep', name, path: [p0, p1], profile: prof, capEnds: true})
    R.b.add(name, slot)
    // its box: the segment, widened by the section only across the direction of travel
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]), d = [0, 1, 2].map(i => (p1[i] - p0[i]) / L), m = [0, 1, 2].map(i => Math.max(r, rise) * Math.sqrt(Math.max(0, 1 - d[i] * d[i])))
    R.add(name, [0, 1, 2].map(i => Math.min(p0[i], p1[i]) - m[i]), [0, 1, 2].map(i => Math.max(p0[i], p1[i]) + m[i]))
    return name
}
export {MM}
