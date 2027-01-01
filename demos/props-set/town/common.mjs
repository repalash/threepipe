/**
 * The town set's shared rules and parts (town-set.spec.md section 0): storeys, bricks, the part registry that declares
 * real-intersection checks only where parts' boxes overlap, brick walls with bed-joint relief by level, slate and tile
 * roofs, and moulded profiles (cornices, string courses) by level.
 *
 * Frame: metres, y up, front +z = the street. A wall "along x" is a prismX of a [z, y] section; "along z" a prismZ of an
 * [x, y] section. `u` below is the wall's thickness coordinate (z for a wall along x, x for a wall along z).
 */
import {MM, IN} from '../lib.mjs'
import {Near} from '../farm/farm.mjs'

export {MM, IN}
export const FT = 12 * IN

// ---- storeys and bricks (spec 0.3) ----
export const STEP = 0.15 // the historic shop step: ground floors 150 mm over the pavement (question 7)
export const GROUND = 4.0, UPPER = 3.0 // shop ground storey (chosen), upper storeys (the kit's)
export const EAVES = STEP + GROUND + 2 * UPPER // 10.15: a terrace's eaves line
export const COURSE = 0.075, JOINT = 0.010, GROOVE = 5 * MM // co-ordinating brick height, bed joint, groove depth (question 3)
export const BRICK = {one: 0.215, oneHalf: 0.3275, two: 0.44}
export const HALF = BRICK.one / 2 // a half party wall (spec 0.4)
/** the mean plane of a grooved face behind its brick faces (spec 0.8: flat from LOD 1 at the profile's mean plane) */
export const GROOVE_MEAN = GROOVE * JOINT / COURSE

// ---- LOD rule (spec 0.8; farm/farm.mjs's rule) ----
export const px = d => 0.000863 * d
export const switchAt = (lod, diag) => lod === 0 ? 0 : lod === 1 ? Math.max(6, 3 * diag) : Math.max(18, 9 * diag)
export function reliefMode(pitchPx) { return pitchPx >= 3 ? 'full' : pitchPx >= 2 ? 'coarse' : 'flat' }

/**
 * The part registry: Near (farm/farm.mjs) records each part's box from its own numbers; `exclude(a, c)` keeps pairs
 * that overlap by design (declared with allowOverlap) out of the touch list, so every other overlapping pair is
 * intersected for real and must only touch.
 */
export class Parts extends Near {
    constructor(b) { super(b); this.design = [] }
    /** a by-design overlap: allowOverlap with the reason, and never a touch pair */
    overlap(a, c, why) { this.b.allowOverlap(a, c, why); this.design.push([a, c]) }
    isDesign(a, c) {
        const m = (p, n) => p.endsWith('*') ? n.startsWith(p.slice(0, -1)) : p === n
        return this.design.some(([p, q]) => (m(p, a) && m(q, c)) || (m(p, c) && m(q, a)))
    }
    pairs(why) {
        const names = [...this.boxes.keys()]
        for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
            const a = names[i], c = names[j]
            if (Near.over(this.boxes.get(a), this.boxes.get(c)) && !this.isDesign(a, c)) this.b.touches(a, c, why)
        }
        for (const [pat, g] of this.groups) for (const n of names) if (!n.startsWith(pat.slice(0, -1)) && Near.over(g, this.boxes.get(n)) && !this.isDesign(n, pat)) this.b.touches(n, pat, why)
        const gs = [...this.groups]
        for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) if (Near.over(gs[i][1], gs[j][1]) && !this.isDesign(gs[i][0], gs[j][0])) this.b.touches(gs[i][0], gs[j][0], why)
    }
    /** a placed module's region (its local box turned by rotY quarter turns and moved), for the touch declarations */
    groupTurned(pat, mn, mx, rotY, move) {
        const q = ((rotY % 4) + 4) % 4, turn = ([x, y, z]) => { for (let i = 0; i < q; i++) [x, z] = [z, -x]; return [x, y, z] }
        const cs = [turn(mn), turn(mx), turn([mn[0], mn[1], mx[2]]), turn([mx[0], mx[1], mn[2]])].map(p => p.map((v, i) => v + move[i]))
        this.group(pat, [0, 1, 2].map(i => Math.min(...cs.map(p => p[i]))), [0, 1, 2].map(i => Math.max(...cs.map(p => p[i]))))
    }
    cyl(n, slot, base, r, h, o = {}) {
        this.b.cyl(n, slot, base, r, h, o)
        const ax = {x: 0, y: 1, z: 2}[o.axis ?? 'y'], mn = base.map((v, i) => i === ax ? v : v - r), mx = base.map((v, i) => i === ax ? v + h : v + r)
        return this.add(n, mn, mx)
    }
    /** a cutter box (slot null): not a part */
    cutter(n, mn, mx) { const s = [0, 1, 2].map(i => mx[i] - mn[i]); this.b.run({op: 'primitive', type: 'cube', name: n, width: s[0], height: s[1], depth: s[2], position: mn.map((v, i) => (v + mx[i]) / 2)}); return n }
}

/** the face line of a brick wall from y0 to y1 at u = face (outside towards +dir): bed joints as 5 mm grooves at LOD 0 */
export function brickFace(face, dir, y0, y1, lod, {course = COURSE, joint = JOINT, depth = GROOVE, base = 0} = {}) {
    if (lod > 0) { const u = face - dir * depth * joint / course; return [[u, y0], [u, y1]] }
    const pts = [[face, y0]]
    for (let k = Math.ceil((y0 - base + joint) / course + 1e-9); base + k * course + joint / 2 < y1 - 0.004; k++) {
        const yc = base + k * course, a = yc - joint / 2, c = yc + joint / 2
        if (a < y0 + 0.004) continue
        pts.push([face, a], [face - dir * depth, a], [face - dir * depth, c], [face, c])
    }
    pts.push([face, y1])
    return pts
}

/**
 * A brick wall: `axis` 'x' (runs along x, thickness along z) or 'z'. `a0..a1` along it; thickness from `uIn` to `uOut`
 * (the outside, grooved when `grooved`); from y0 up to `y1`, or to a top line `top` ([[u, y], ...] from outside to
 * inside). `cuts`: cutter names (openings, pockets) taken out in one boolean. Returns the name.
 */
export function brickWall(R, name, {axis = 'x', a0, a1, uIn, uOut, y0 = 0, y1, top, grooved = true, slot = 'brick', cuts = [], lod, faceOpts, recesses = []}) {
    const dir = Math.sign(uOut - uIn)
    const topLine = top ?? [[uOut, y1], [uIn, y1]]
    const yFace = topLine[0][1]
    // the face from y0 to the top, stepping back `depth` over each recess [ya, yb, depth] (a course built into the wall:
    // a string course, a cornice's tail); a recess may run to the top (its top point then starts the top line)
    const seg = (ya, yb) => grooved ? brickFace(uOut, dir, ya, yb, lod, faceOpts) : [[uOut, ya], [uOut, yb]]
    let face = [], y = y0
    // the face's plane at this level: the brick faces at LOD 0 (the grooves cut back from them), the mean plane beyond;
    // a recess steps back from it and returns to it (never out to the brick face first: that would fold the outline)
    const fo = {course: COURSE, joint: JOINT, depth: GROOVE, ...(faceOpts ?? {})}, uF = grooved && lod > 0 ? uOut - dir * fo.depth * fo.joint / fo.course : uOut
    for (const [ya, yb, d] of [...recesses].sort((p, q) => p[0] - q[0])) {
        if (ya > y + 1e-6) face.push(...seg(y, ya))
        face.push([uF, ya], [uOut - dir * d, ya], [uOut - dir * d, yb])
        if (yb < yFace - 1e-6) face.push([uF, yb])
        y = yb
    }
    if (y < yFace - 1e-6) face.push(...seg(y, yFace))
    face = face.filter((p, i) => i === 0 || Math.abs(p[0] - face[i - 1][0]) > 1e-9 || Math.abs(p[1] - face[i - 1][1]) > 1e-9)
    const sec = [[uIn, y0], ...face, ...topLine.slice(1)]
    const ymax = Math.max(...sec.map(p => p[1])), umin = Math.min(uIn, uOut), umax = Math.max(uIn, uOut)
    if (axis === 'x') { R.b.prismX(name, slot, sec, a0, a1); R.add(name, [a0, y0, umin], [a1, ymax, umax]) }
    else { R.b.prismZ(name, slot, sec, a0, a1); R.add(name, [umin, y0, a0], [umax, ymax, a1]) }
    R.b.smooth.set(name, 5)
    R.b.cut(name, cuts)
    return name
}

/** a cutter prism in a wall's plane: a closed [a, y] polygon, through the wall from u0 to u1 (grown 2 mm by the caller) */
export function planeCutter(b, name, axis, poly, u0, u1) {
    if (axis === 'x') b.prismZ(name, null, poly, u0, u1) // a wall along x: its plane is (x, y), through along z
    else b.prismX(name, null, poly.map(([a, y]) => [a, y]), u0, u1) // along z: plane (z, y), through along x
    return name
}

/**
 * A roof plane (slate or tile) as a prism along x: from the eave (zE, yE: the underside's lowest edge) up the slope
 * `pitch` (radians) towards zR (the ridge line), `t` thick (perpendicular), courses of `gauge` as steps at `mode` full,
 * flat at the courses' mean plane otherwise. Its eave end is cut vertical at zE, its ridge end at zR.
 * Returns {sec, top(z), under(z)} for the caller's checks.
 */
export function roofPlane(R, name, slot, {x0, x1, zE, yE, zR, pitch, t, gauge, step, mode}) {
    const s = Math.sign(zR - zE), tan = Math.tan(pitch), cos = Math.cos(pitch)
    const under = z => yE + (z - zE) * s * tan, dy = t / cos
    const top = z => under(z) + dy
    const run = Math.abs(zR - zE), slope = run / cos
    const sec = [[zE, under(zE)], [zR, under(zR)], [zR, top(zR) + (mode === 'full' ? 0 : step / 2)]]
    if (mode === 'full') {
        // each course's tail lies `step` proud of the one above it; courses counted from the eave up
        const n = Math.max(1, Math.round(slope / gauge)), dz = run / n
        for (let i = n - 1; i >= 0; i--) {
            const za = zE + s * (i + 1) * dz, zb = zE + s * i * dz
            sec.push([za, top(za)], [zb, top(zb) + step])
        }
        sec.push([zE, top(zE)]) // the eave course's butt face
    } else sec.push([zE, top(zE) + step / 2]) // flat at the courses' mean plane
    R.b.prismX(name, slot, sec, x0, x1)
    R.b.smooth.set(name, 5)
    const ys = sec.map(p => p[1]), zs = sec.map(p => p[0])
    R.add(name, [x0, Math.min(...ys), Math.min(...zs)], [x1, Math.max(...ys), Math.max(...zs)])
    // the covering's real top at z: within a course it rises from the course line at its head to `step` at its tail
    const nC = Math.max(1, Math.round(slope / gauge)), dzC = run / nC
    const surf = z => { if (mode !== 'full') return top(z) + step / 2; const d = Math.abs(zR - z), i = Math.min(nC - 1, Math.floor(d / dzC + 1e-9)); return top(z) + step * (d - i * dzC) / dzC }
    return {sec, top, under, dy, surf}
}

/**
 * A moulded profile as [out, y] points from the wall face (out = 0) at the bottom (y = 0) round to the face at the top,
 * for a cornice of height H and projection P, at a level: LOD 0 the full profile (fillets, ovolo, corona, cyma), LOD 1
 * three steps, LOD 2 one box (spec 0.8: mouldings lose profile steps, never their outline box).
 */
export function corniceProfile(H, P, lod, {curve = 5} = {}) {
    if (lod >= 2) return [[0, 0], [P, 0], [P, H], [0, H]]
    if (lod === 1) return [[0, 0], [0.30 * P, 0], [0.30 * P, 0.45 * H], [0.82 * P, 0.45 * H], [0.82 * P, 0.72 * H], [P, 0.72 * H], [P, H], [0, H]]
    const pts = [[0, 0], [0.06 * P, 0], [0.06 * P, 0.10 * H]]
    // ovolo (quarter round) from (0.06P, 0.10H) out to (0.24P, 0.28H)
    for (let k = 1; k <= curve; k++) { const a = k / curve * Math.PI / 2; pts.push([0.06 * P + 0.18 * P * Math.sin(a), 0.10 * H + 0.18 * H * (1 - Math.cos(a))]) }
    pts.push([0.24 * P, 0.45 * H]) // the modillion band (modillions stand under the corona at LOD 0)
    pts.push([0.82 * P, 0.45 * H], [0.82 * P, 0.68 * H], [0.86 * P, 0.68 * H], [0.86 * P, 0.74 * H])
    // cyma recta: convex below, concave above, from (0.86P, 0.74H) to (P, 0.96H)
    for (let k = 1; k <= 2 * curve; k++) {
        const f = k / (2 * curve), out = 0.86 * P + 0.14 * P * (f < 0.5 ? Math.sin(f * Math.PI) / 2 : 1 - Math.sin((1 - f) * Math.PI) / 2)
        pts.push([out, 0.74 * H + 0.22 * H * f])
    }
    pts.push([P, H], [0, H])
    return pts
}

/** a string course / band: a plain box at LOD 1-2, with a chamfered top weathering at LOD 0 */
export function bandProfile(H, P, lod) {
    return lod === 0 ? [[0, 0], [P, 0], [P, 0.75 * H], [0.6 * P, H], [0, H]] : [[0, 0], [P, 0], [P, H], [0, H]]
}

/** place a profile on a face: [out, y] -> [u, y] with u = face + dir * out, lifted by y0 */
export const onFace = (pts, face, dir, y0) => pts.map(([o, y]) => [face + dir * o, y0 + y])

/**
 * A wall's local frame: `a` along the wall, `y` up, `u` through it (world z for a wall along x, world x for one along
 * z). Parts made through it are recorded in the registry with their world boxes.
 */
export class WallFrame {
    constructor(R, axis = 'x') { this.R = R; this.b = R.b; this.axis = axis }
    w(a, y, u) { return this.axis === 'x' ? [a, y, u] : [u, y, a] }
    mm(a0, a1, y0, y1, u0, u1) { const p = this.w(Math.min(a0, a1), Math.min(y0, y1), Math.min(u0, u1)), q = this.w(Math.max(a0, a1), Math.max(y0, y1), Math.max(u0, u1)); return [p, q] }
    box(n, slot, a0, a1, y0, y1, u0, u1, o) { const [p, q] = this.mm(a0, a1, y0, y1, u0, u1); return slot === null ? this.R.cutter(n, p, q) : this.R.box(n, slot, p, q, o) }
    /** a closed [a, y] polygon extruded through the wall from u0 to u1 */
    thru(n, slot, poly, u0, u1) {
        const [lo, hi] = [Math.min(u0, u1), Math.max(u0, u1)]
        if (this.axis === 'x') this.b.prismZ(n, slot, poly, lo, hi); else this.b.prismX(n, slot, poly, lo, hi)
        if (slot === null) return n
        const as = poly.map(p => p[0]), ys = poly.map(p => p[1])
        const [p, q] = this.mm(Math.min(...as), Math.max(...as), Math.min(...ys), Math.max(...ys), lo, hi)
        return this.R.add(n, p, q)
    }
    /** a closed [u, y] section extruded along the wall from a0 to a1 */
    along(n, slot, sec, a0, a1) {
        if (this.axis === 'x') this.b.prismX(n, slot, sec, a0, a1); else this.b.prismZ(n, slot, sec, a0, a1)
        if (slot === null) return n
        const us = sec.map(p => p[0]), ys = sec.map(p => p[1])
        const [p, q] = this.mm(a0, a1, Math.min(...ys), Math.max(...ys), Math.min(...us), Math.max(...us))
        return this.R.add(n, p, q)
    }
}

/** the projected area of axis-aligned rectangles [x0, y0, x1, y1] (no overlaps assumed) */
export const rectArea = rs => rs.reduce((s, [a, b, c, d]) => s + (c - a) * (d - b), 0)
