/**
 * fortifications: shared builder and the stone wall kit's numbers (README.md spec). Every asset script builds through
 * a `Kit`: it names objects, records their palette material, and paints once at the end (lib.mjs `paint`, equal looks
 * share). Coordinates are metres, +Y up, +Z out of the fortification (the enemy side), origin on the ground at the
 * centre of the footprint.
 */
import {paint, must} from '../lib.mjs'

// The stone wall's cross-section (wall-straight, -corner, -end, -gate and the stone tower all use it, so they meet).
export const W = {
    half: 0.85, // wall body: z -0.85 .. 0.85 (1.7 m thick)
    foot: 1.0, // battered plinth reaches the footprint edge, z -1 .. 1 (one 2 m tile)
    batter: 1.1, // top of the battered plinth
    walk: 4.5, // walkway deck
    parIn: 0.35, // parapet inner face; the walkway is -0.85 .. 0.35 = 1.2 m
    parOut: 1.0, // parapet outer face: it overhangs the body by 0.15 on corbels
    parTop: 5.4, // breastwork top (0.9 m above the walk: a crenel)
    merTop: 6.1, // merlon top
    pitch: 1.0, // merlon pitch along the wall: a merlon centred on every x = k + 0.5
    merW: 0.62,
}

/** Small deterministic random (mulberry32), so a rebuild gives the same model. */
export function rng(seed) {
    let a = seed >>> 0
    return () => {
        a |= 0; a = a + 0x6D2B79F5 | 0
        let t = Math.imul(a ^ a >>> 15, 1 | a)
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
        return ((t ^ t >>> 14) >>> 0) / 4294967296
    }
}

const area = pts => pts.reduce((s, [ax, ay], i) => { const [bx, by] = pts[(i + 1) % pts.length]; return s + ax * by - bx * ay }, 0) / 2
const ccw = pts => area(pts) < 0 ? [...pts].reverse() : pts

export class Kit {
    constructor(s, prefix = '') {
        this.s = s; this.p = prefix; this.byMat = new Map(); this.count = 0
    }

    run(cmd) { return must(this.s, cmd) }

    nm(n) { return n ?? `${this.p}o${++this.count}` }

    rec(name, mat) {
        mat = this.remap?.[mat] ?? mat
        this.tags ??= {}; (this.tags[this.tag ?? '-'] ??= []).push(name)
        if (mat) { if (!this.byMat.has(mat)) this.byMat.set(mat, []); this.byMat.get(mat).push(name) }
        return name
    }

    /** Axis-aligned box from corner `a` to corner `b`. `bevel`: offset (all edges, or `edges: fn(p, q)` picks them). */
    async box(name, mat, a, b, {bevel = 0, seg = 1, keepEnds, noBottom, top} = {}) {
        name = this.nm(name)
        const size = [0, 1, 2].map(i => Math.abs(b[i] - a[i])), c = [0, 1, 2].map(i => (a[i] + b[i]) / 2)
        await this.run({op: 'primitive', type: 'cube', name, width: size[0], height: size[1], depth: size[2], position: c})
        if (bevel) await this.bevel(name, bevel, {seg, keepEnds, noBottom, top})
        return this.rec(name, mat)
    }

    /**
     * Bevel an object's edges; `keepEnds: 'x'` leaves the edges that lie in the object's min/max x planes (a wall's
     * joint faces) square, so neighbouring pieces meet without a groove.
     */
    async bevel(name, offset, {seg = 1, keepEnds, edges, noBottom, top} = {}) {
        let list
        if (keepEnds || edges || noBottom || top) {
            const d = (await this.run({op: 'inspect', object: name, detail: true, limit: 100000})).data
            const V = d.vertices, E = d.edgeVerts
            const lo = Math.min(...V.map(v => v[1])), hi = Math.max(...V.map(v => v[1]))
            const axes = keepEnds ? [...keepEnds].map(ch => 'xyz'.indexOf(ch)) : []
            const elo = axes.map(ax => Math.min(...V.map(v => v[ax]))), ehi = axes.map(ax => Math.max(...V.map(v => v[ax])))
            const at = (p, q, ax, e) => Math.abs(p[ax] - e) < 1e-4 && Math.abs(q[ax] - e) < 1e-4
            const ok = (p, q) => (!edges || edges(p, q))
                && (!noBottom || !at(p, q, 1, lo)) && (!top || at(p, q, 1, hi))
                && !axes.some((ax, k) => at(p, q, ax, elo[k]) || at(p, q, ax, ehi[k]))
            list = E.map((e, i) => ok(V[e[0]], V[e[1]]) ? i : -1).filter(i => i >= 0)
            if (!list.length) return name
        }
        await this.run({op: 'bevel', object: name, offset, segments: seg, ...(list ? {edges: list} : {})})
        return name
    }

    /** Cylinder (or frustum with `rTop`) standing on `base` along +y, or lying from `base` along +x / +z. */
    async cyl(name, mat, base, r, h, {seg = 8, rTop, axis = 'y', bevel = 0, rot = 0} = {}) {
        name = this.nm(name)
        const ax = 'xyz'.indexOf(axis), c = [...base]; c[ax] += h / 2
        const cmd = {op: 'primitive', type: 'cylinder', name, radius: r, height: h, segments: seg, axis, position: c}
        if (rTop !== undefined) { cmd.radiusTop = rTop; cmd.radiusBottom = r }
        await this.run(cmd)
        if (rot) await this.run({op: 'transform', object: name, angle: rot, axis})
        if (bevel) await this.bevel(name, bevel)
        return this.rec(name, mat)
    }

    /** Prism: a section `pts` of [z, y] extruded along x from x0 to x1. */
    async prismX(name, mat, pts, x0, x1, {bevel = 0, position} = {}) {
        name = this.nm(name)
        await this.run({op: 'sweep', name, path: [[x0, 0, 0], [x1, 0, 0]], profile: ccw(pts.map(([z, y]) => [z, -y])), capEnds: true, ...(position ? {position} : {})})
        if (bevel) await this.bevel(name, bevel)
        return this.rec(name, mat)
    }

    /** Prism: a section `pts` of [x, y] extruded along z from z0 to z1. */
    async prismZ(name, mat, pts, z0, z1, {bevel = 0, position} = {}) {
        name = this.nm(name)
        await this.run({op: 'sweep', name, path: [[0, 0, z0], [0, 0, z1]], profile: ccw(pts.map(([x, y]) => [-x, -y])), capEnds: true, ...(position ? {position} : {})})
        if (bevel) await this.bevel(name, bevel)
        return this.rec(name, mat)
    }

    /** Prism: a footprint `pts` of [x, z] extruded up from y0 to y1. */
    async prismY(name, mat, pts, y0, y1, {bevel = 0, position} = {}) {
        name = this.nm(name)
        await this.run({op: 'sweep', name, path: [[0, y0, 0], [0, y1, 0]], profile: ccw(pts.map(([x, z]) => [x, -z])), capEnds: true, ...(position ? {position} : {})})
        if (bevel) await this.bevel(name, bevel)
        return this.rec(name, mat)
    }

    /** A straight log or beam between two points (a swept polygon), `r` its radius. */
    async beam(name, mat, a, b, r, {seg = 6, radii} = {}) {
        name = this.nm(name)
        await this.run({op: 'sweep', name, path: [a, b], radius: r, steps: seg, capEnds: true, ...(radii ? {radii} : {})})
        return this.rec(name, mat)
    }

    async lathe(name, mat, cmd) {
        name = this.nm(name)
        await this.run({op: 'lathe', name, ...cmd})
        return this.rec(name, mat)
    }

    /** Boolean difference; cutters are deleted. */
    async cut(target, cutters) {
        await this.run({op: 'boolean', object: target, with: cutters, operation: 'DIFFERENCE'})
        return target
    }

    async union(target, others) {
        await this.run({op: 'boolean', object: target, with: others, operation: 'UNION'})
        for (const o of [others].flat()) for (const l of this.byMat.values()) { const i = l.indexOf(o); if (i >= 0) l.splice(i, 1) }
        return target
    }

    forget(names) { for (const o of [names].flat()) for (const l of this.byMat.values()) { const i = l.indexOf(o); if (i >= 0) l.splice(i, 1) } }

    /** Turn objects about the y axis through `pivot`. */
    async rotY(objects, angle, pivot = [0, 0, 0]) {
        await this.run({op: 'transform', object: objects, angle, axis: 'y', pivot})
    }

    async move(objects, v) { await this.run({op: 'transform', object: objects, move: v}) }

    /** Paint every recorded object with its palette material (one material command per palette name). */
    async paintAll() {
        const all = new Set((await this.run({op: 'inspect'})).data.names)
        for (const [mat, list] of this.byMat) {
            const live = list.filter(n => all.has(n))
            if (live.length) await paint(this.s, live, mat)
        }
    }
}

/** Triangle count of the whole document (each n-gon is n - 2 triangles), and per object. */
export async function tris(s) {
    const names = (await must(s, {op: 'inspect'})).data.names
    const per = {}
    for (const n of names) {
        const d = (await must(s, {op: 'inspect', object: n, detail: true, limit: 1000000})).data
        per[n] = d.faceVerts.reduce((t, f) => t + f.length - 2, 0)
    }
    return {total: Object.values(per).reduce((a, b) => a + b, 0), per}
}

/** The battlement crown along x from x0 to x1: breastwork on corbels and a merlon on each pitch (outer side +z). */
export async function battlement(k, x0, x1, {walk = W.walk, zin = W.parIn, zout = W.parOut, body = W.half, keepEnds = 'x', corbels = true, merlons = true, at} = {}) {
    const top = walk + (W.parTop - W.walk), mtop = walk + (W.merTop - W.walk)
    const xs = at ?? [...Array(Math.round((x1 - x0) / W.pitch)).keys()].map(i => x0 + W.pitch * (i + 0.5))
    await k.box(null, 'stone', [x0, walk, zin], [x1, top, zout], {bevel: 0.05, keepEnds, top: true})
    if (merlons) for (const x of xs) {
        await k.box(null, 'stone', [x - W.merW / 2, top, zin], [x + W.merW / 2, mtop, zout], {bevel: 0.06, top: true})
    }
    if (corbels && zout > body + 0.01) for (const x of xs) {
        // a stepped corbel under each merlon: the overhang reads as a dark shadow line from the RTS camera
        await k.prismX(null, 'stone-dark', [[body - 0.01, walk - 0.55], [body - 0.01, walk], [zout, walk], [zout, walk - 0.24]], x - 0.17, x + 0.17)
    }
}

/**
 * One straight wall run along x from x0 to x1 (integers, so merlons keep the 1 m pitch across joints), outer face +z.
 * Ends stay square (no bevel on the joint faces). `stones`: seed for the proud accent stones, `skip`: x ranges to keep
 * clear of them.
 */
export async function wallRun(k, x0, x1, {stones = 1, skip = [], inner = true, course = true} = {}) {
    // battered plinth: a ground course and a sloped talus up to the body
    await k.prismX(null, 'stone-dark', [[-W.foot, 0], [W.foot, 0], [W.foot, 0.35], [W.half, W.batter], [-W.half, W.batter], [-W.foot, 0.35]], x0, x1)
    await k.box(null, 'stone', [x0, W.batter, -W.half], [x1, W.walk, W.half], {bevel: 0.03, keepEnds: 'x'})
    await battlement(k, x0, x1)
    if (inner) await k.box(null, 'stone-dark', [x0, W.walk, -W.half], [x1, W.walk + 0.22, -W.half + 0.22], {bevel: 0.03, keepEnds: 'x'}) // inner kerb
    // a string course across the outer face: a horizontal shadow line that runs on across the joints
    if (course) await k.box(null, 'stone-dark', [x0, 2.5, W.half - 0.02], [x1, 2.68, W.half + 0.07], {bevel: 0.03, top: true, keepEnds: 'x'})
    if (stones) await accentStones(k, x0, x1, stones, skip, {nOut: Math.round((x1 - x0) * 2.2), bands: course ? [[2.5, 2.68]] : []})
}

/** Proud ashlar blocks on both faces: KayKit-style surface interest without textures. */
export async function accentStones(k, x0, x1, seed, skip = [], {y0 = W.batter + 0.25, y1 = W.walk - 0.7, out = W.half, inn = -W.half, nOut, nIn, bands = []} = {}) {
    const r = rng(seed * 7919 + 13)
    const len = x1 - x0
    const place = (n, z, s) => {
        const out = []
        for (let i = 0; i < n * 4 && out.length < n; i++) {
            const w = 0.35 + r() * 0.3, h = 0.2 + r() * 0.14
            const x = x0 + 0.25 + w / 2 + r() * (len - 0.5 - w), y = y0 + r() * (y1 - y0 - h)
            if (skip.some(([a, b]) => x + w / 2 > a && x - w / 2 < b)) continue
            if (s > 0 && bands.some(([a, b]) => y + h > a - 0.08 && y < b + 0.08)) continue
            if (out.some(o => Math.abs(o.x - x) < (o.w + w) / 2 + 0.1 && Math.abs(o.y - y) < (o.h + h) / 2 + 0.1)) continue
            out.push({x, y, w, h, z, s})
        }
        return out
    }
    const all = [...place(nOut ?? Math.round(len * 1.6), out, 1), ...place(nIn ?? Math.round(len * 0.9), inn, -1)]
    for (const o of all) {
        const z0 = o.s > 0 ? o.z - 0.02 : o.z - 0.05, z1 = o.s > 0 ? o.z + 0.05 : o.z + 0.02
        await k.box(null, r() < 0.5 ? 'stone-dark' : 'stone', [o.x - o.w / 2, o.y, z0], [o.x + o.w / 2, o.y + o.h, z1])
    }
}

/** A swallow-tailed hanging banner on a wall face at z (facing +z), top centre at (x, yTop), on a timber pole. */
export async function banner(k, x, yTop, z, {w = 0.7, h = 1.8, tail = 0.3, mat = 'team', trim = 'team-dark', dir = 1} = {}) {
    const zz = dir > 0 ? [z + 0.02, z + 0.07] : [z - 0.07, z - 0.02]
    await k.prismZ(null, mat, [[x - w / 2, yTop], [x + w / 2, yTop], [x + w / 2, yTop - h], [x, yTop - h + tail], [x - w / 2, yTop - h]], zz[0], zz[1])
    // a darker band across the top and a stripe down the middle: reads as a heraldic banner, not a sheet
    const zt = dir > 0 ? [zz[1], zz[1] + 0.02] : [zz[0] - 0.02, zz[0]]
    if (trim) await k.box(null, trim, [x - w / 2, yTop - 0.28, zt[0]], [x + w / 2, yTop - 0.12, zt[1]])
    if (trim) await k.prismZ(null, trim, [[x - 0.09, yTop - 0.28], [x + 0.09, yTop - 0.28], [x + 0.09, yTop - h + tail + 0.05], [x, yTop - h + tail - 0.04], [x - 0.09, yTop - h + tail + 0.05]], zt[0], zt[1])
    const zp = dir > 0 ? z + 0.09 : z - 0.09
    await k.cyl(null, 'timber', [x - w / 2 - 0.12, yTop + 0.02, zp], 0.045, w + 0.24, {axis: 'x', seg: 6})
    await k.cyl(null, 'iron', [x - w / 2 - 0.08, yTop + 0.02, Math.min(z, zp)], 0.03, Math.abs(zp - z) + 0.03, {axis: 'z', seg: 4})
    await k.cyl(null, 'iron', [x + w / 2 + 0.08, yTop + 0.02, Math.min(z, zp)], 0.03, Math.abs(zp - z) + 0.03, {axis: 'z', seg: 4})
}

/** A flag on a pole standing at (x, y, z): pole height `h`, flag pointing +x. */
export async function flag(k, x, y, z, {h = 2.2, fw = 1.1, fh = 0.65, mat = 'team'} = {}) {
    await k.cyl(null, 'timber', [x, y, z], 0.06, h, {seg: 6})
    await k.cyl(null, 'gold', [x, y + h, z], 0.1, 0.12, {seg: 6, rTop: 0.02})
    const t = y + h - 0.12
    await k.prismZ(null, mat, [[x + 0.05, t], [x + 0.05 + fw, t - 0.1], [x + 0.05 + fw * 0.78, t - fh / 2 - 0.05], [x + 0.05 + fw, t - fh], [x + 0.05, t - fh]], z - 0.03, z + 0.03)
}

/** An iron wall torch: bracket out of the face at z (facing +z) and a flame. */
export async function torch(k, x, y, z, dir = 1) {
    const o = d => z + dir * d
    await k.box(null, 'iron', [x - 0.06, y - 0.25, Math.min(o(0), o(0.05))], [x + 0.06, y + 0.05, Math.max(o(0), o(0.05))])
    await k.box(null, 'iron', [x - 0.03, y - 0.03, Math.min(o(0), o(0.3))], [x + 0.03, y + 0.03, Math.max(o(0), o(0.3))])
    await k.cyl(null, 'timber', [x, y - 0.15, o(0.3)], 0.05, 0.5, {seg: 6})
    await k.cyl(null, 'iron', [x, y + 0.3, o(0.3)], 0.1, 0.12, {seg: 6, rTop: 0.12})
    await k.cyl(null, 'fire', [x, y + 0.42, o(0.3)], 0.1, 0.32, {seg: 5, rTop: 0})
}

/**
 * A battlement ring round a rectangular tower top: breastwork walls of thickness `t` on the outer rectangle
 * [x0, x1] x [z0, z1] from y to y + 0.9, merlons at the corners and evenly between, stepped corbels under the
 * overhang where the body (`inset` inside the ring) is narrower. `sides` picks which sides get a breastwork.
 */
export async function crownRect(k, {x0, x1, z0, z1, y, t = 0.45, inset = 0.15, sides = 'nesw', mh = W.merTop - W.parTop, ph = W.parTop - W.walk, pitch = 1.05, mw = W.merW, corbels = true}) {
    const top = y + ph, mt = top + mh
    const S = {n: sides.includes('n'), s: sides.includes('s'), e: sides.includes('e'), w: sides.includes('w')} // s: +z front, n: -z back, e: +x, w: -x
    if (S.s) await k.box(null, 'stone', [x0, y, z1 - t], [x1, top, z1], {bevel: 0.05, top: true})
    if (S.n) await k.box(null, 'stone', [x0, y, z0], [x1, top, z0 + t], {bevel: 0.05, top: true})
    if (S.e) await k.box(null, 'stone', [x1 - t, y, S.n ? z0 + t : z0], [x1, top, S.s ? z1 - t : z1], {bevel: 0.05, top: true})
    if (S.w) await k.box(null, 'stone', [x0, y, S.n ? z0 + t : z0], [x0 + t, top, S.s ? z1 - t : z1], {bevel: 0.05, top: true})
    const along = (a, b) => { const L = b - a, m = Math.max(2, Math.round((L - mw) / pitch) + 1); return [...Array(m).keys()].map(i => a + mw / 2 + i * (L - mw) / (m - 1)) }
    const mer = async(cx, cz, alongX) => {
        const hw = mw / 2, ht = t / 2
        await k.box(null, 'stone', alongX ? [cx - hw, top, cz - ht] : [cx - ht, top, cz - hw], alongX ? [cx + hw, mt, cz + ht] : [cx + ht, mt, cz + hw], {bevel: 0.06, top: true})
    }
    const xs = along(x0, x1), zs = along(z0, z1)
    if (S.s) for (const x of xs) await mer(x, z1 - t / 2, true)
    if (S.n) for (const x of xs) await mer(x, z0 + t / 2, true)
    if (S.e) for (const z of zs.slice(S.n ? 1 : 0, S.s ? -1 : undefined)) await mer(x1 - t / 2, z, false)
    if (S.w) for (const z of zs.slice(S.n ? 1 : 0, S.s ? -1 : undefined)) await mer(x0 + t / 2, z, false)
    if (corbels && inset > 0.01) {
        const c = (a, b) => along(a, b)
        const prof = (o) => [[o - inset - 0.01, y - 0.55], [o - inset - 0.01, y], [o, y], [o, y - 0.24]]
        if (S.s) for (const x of c(x0, x1)) await k.prismX(null, 'stone-dark', prof(z1), x - 0.17, x + 0.17)
        if (S.n) for (const x of c(x0, x1)) await k.prismX(null, 'stone-dark', prof(-z0).map(([z, yy]) => [-z, yy]), x - 0.17, x + 0.17)
        if (S.e) for (const z of c(z0, z1)) await k.prismZ(null, 'stone-dark', prof(x1), z - 0.17, z + 0.17)
        if (S.w) for (const z of c(z0, z1)) await k.prismZ(null, 'stone-dark', prof(-x0).map(([x, yy]) => [-x, yy]), z - 0.17, z + 0.17)
    }
    return {top, mt}
}

/** A battered plinth under a rectangle: ground course out to the footprint, sloping in to the body by `yb`. */
export async function plinthRect(k, {x0, x1, z0, z1, inset = 0.15, yb = W.batter, yc = 0.35, mat = 'stone-dark', sides = 'nesw'}) {
    await k.box(null, mat, [x0, 0, z0], [x1, yc, z1], {bevel: 0.04, top: true, keepEnds: sides.includes('w') ? undefined : 'x'})
    const n = await k.box(null, mat, [x0, yc, z0], [x1, yb, z1])
    const d = (await k.run({op: 'inspect', object: n, detail: true})).data
    const top = d.vertices.map((v, i) => [v, i]).filter(([v]) => v[1] > 0)
    const dx = v => v[0] > 0 ? (sides.includes('e') ? -inset : 0) : (sides.includes('w') ? inset : 0)
    const dz = v => v[2] > 0 ? (sides.includes('s') ? -inset : 0) : (sides.includes('n') ? inset : 0)
    await k.run({op: 'vertices', object: n, relative: true, verts: top.map(([v, i]) => [i, dx(v), 0, dz(v)])})
    return n
}

/** Run `fn` and return the names of the objects it made (to move or turn them as a group). */
export async function group(k, fn) {
    const before = new Set((await k.run({op: 'inspect'})).data.names)
    await fn()
    return (await k.run({op: 'inspect'})).data.names.filter(n => !before.has(n))
}

/** A cross-shaped arrow slit cut into a wall face: `face` is 'x+', 'x-', 'z+' or 'z-', at (u along the face, y). */
export async function slitCutters(k, face, at, u, y, {h = 1.0, w = 0.13, cross = 0.42, depth = 0.3} = {}) {
    const ax = face[0], s = face[1] === '+' ? 1 : -1, out = []
    const mk = async(du, dv, hu, hv) => {
        const a = ax === 'x' ? [at - s * depth, y + dv - hv, u + du - hu] : [u + du - hu, y + dv - hv, at - s * depth]
        const b = ax === 'x' ? [at + s * 0.1, y + dv + hv, u + du + hu] : [u + du + hu, y + dv + hv, at + s * 0.1]
        out.push(await k.box(null, null, a.map((v, i) => Math.min(v, b[i])), a.map((v, i) => Math.max(v, b[i]))))
    }
    await mk(0, 0, w / 2, h / 2)
    if (cross) await mk(0, h * 0.12, cross / 2, w / 2)
    return out
}

/**
 * A square pyramid roof centred on (cx, cz): a thick eave slab of half-width `half` at y, rising `h` to the apex, with
 * an iron finial. Chunky: the slab shows its 0.22 m edge like the reference roofs.
 */
export async function roofPyramid(k, cx, cz, half, y, h, {mat = 'roof-tile', eave = 0.22, finial = 'iron'} = {}) {
    const r = half * Math.SQRT2
    await k.cyl(null, mat, [cx, y, cz], r, eave, {seg: 4, rot: Math.PI / 4, bevel: 0.03})
    await k.cyl(null, mat, [cx, y + eave, cz], r * 0.93, h, {seg: 4, rot: Math.PI / 4, rTop: 0.06})
    if (finial) await k.cyl(null, finial, [cx, y + eave + h - 0.05, cz], 0.07, 0.6, {seg: 6, rTop: 0.02})
    return y + eave + h
}

/** Triangles per build tag (set `k.tag = '...'` while building), for budgeting: TRI_DEBUG=1 bash run.sh ... */
export async function tagTris(s, k) {
    const all = new Set((await must(s, {op: 'inspect'})).data.names), out = {}
    for (const [tag, list] of Object.entries(k.tags ?? {})) {
        let t = 0
        for (const n of list) if (all.has(n)) t += (await must(s, {op: 'inspect', object: n, detail: true, limit: 1000000})).data.faceVerts.reduce((a, f) => a + f.length - 2, 0)
        out[tag] = t
    }
    return out
}

/** A square post from (x0, y0, z0) to (x1, y1, z1), `h` its half-width: a box whose top face is shifted (a lean). */
export async function post(k, mat, [x0, y0, z0], [x1, y1, z1], h, {bevel = 0.025} = {}) {
    const n = await k.box(null, mat, [x0 - h, y0, z0 - h], [x0 + h, y1, z0 + h])
    if (x1 !== x0 || z1 !== z0) {
        const d = (await k.run({op: 'inspect', object: n, detail: true})).data
        const top = d.vertices.map((v, i) => [v, i]).filter(([v]) => v[1] > 0)
        await k.run({op: 'vertices', object: n, relative: true, verts: top.map(([, i]) => [i, x1 - x0, 0, z1 - z0])})
    }
    if (bevel) await k.bevel(n, bevel, {edges: (p, q) => Math.abs(p[1] - q[1]) > 0.01})
    return n
}

/** A ladder from a (bottom centre) to b (top centre), rails `w` apart, rungs every `step`. Rails and rungs are boxes. */
export async function ladder(k, a, b, {w = 0.5, step = 0.4, rail = 'timber', rung = 'timber-light', across = 'x'} = {}) {
    const ax = across === 'x' ? 0 : 2
    for (const s of [-1, 1]) {
        const pa = [...a], pb = [...b]; pa[ax] += s * w / 2; pb[ax] += s * w / 2
        await post(k, rail, pa, pb, 0.05, {bevel: 0})
    }
    const n = Math.floor((b[1] - a[1] - 0.2) / step)
    for (let i = 1; i <= n; i++) {
        const t = (i * step) / (b[1] - a[1]), c = a.map((v, j) => v + (b[j] - v) * t)
        const lo = [...c], hi = [...c]; lo[ax] -= w / 2; hi[ax] += w / 2
        const o = across === 'x' ? 2 : 0; lo[o] -= 0.03; hi[o] += 0.03; lo[1] -= 0.03; hi[1] += 0.03
        await k.box(null, rung, lo, hi)
    }
}

/** A barrel standing at (x, y, z): staves as an 8-sided bulged lathe and two iron hoops. */
export async function barrel(k, x, y, z, {r = 0.3, h = 0.8, mat = 'timber-light'} = {}) {
    await k.lathe(null, mat, {axis: 'y', segments: 8, center: [x, y, z], profile: [[0, 0], [r * 0.85, 0], [r, h * 0.5], [r * 0.85, h], [0, h]]})
    for (const yy of [0.18, 0.82]) await k.cyl(null, 'iron', [x, y + h * yy - 0.03, z], r * (0.9 + 0.08 * (1 - Math.abs(yy - 0.5) * 2)) + 0.015, 0.06, {seg: 8})
}

/** A plank crate centred at (x, z) on y, size `s`, with a darker frame. */
export async function crate(k, x, y, z, s = 0.6, {mat = 'timber-light', frame = 'timber', rot = 0} = {}) {
    const g = await group(k, async() => {
        await k.box(null, mat, [x - s / 2, y, z - s / 2], [x + s / 2, y + s, z + s / 2], {bevel: 0.02})
        await k.box(null, frame, [x - s / 2 - 0.02, y + s * 0.42, z - s / 2 - 0.02], [x + s / 2 + 0.02, y + s * 0.58, z + s / 2 + 0.02])
    })
    if (rot) await k.rotY(g, rot, [x, y, z])
    return g
}

// The palisade's numbers: sharpened logs on the line z = P.line, a walkway on posts behind them (-z).
export const P = {line: 0.2, r: 0.165, pitch: 1 / 3, h: 3.5, tip: 0.55, deck: 1.95, seg: 6}

/** One sharpened log standing at (x, z): a bark shaft and a pale cut tip, leaning a little. */
export async function log(k, x, z, h, {r = P.r, tip = P.tip, lean = [0, 0], seg = P.seg} = {}) {
    const g = await group(k, async() => {
        // open shells: the foot is in the berm and the shaft's top is under the tip, so no caps are drawn
        const a = await k.cyl(null, 'bark', [x, -0.1, z], r, h + 0.1, {seg})
        await k.run({op: 'deleteElements', object: a, faces: [seg, seg + 1], type: 'ONLY_FACE'})
        const b = k.nm()
        await k.run({op: 'primitive', type: 'cone', name: b, radius: r, height: tip, segments: seg, position: [x, h + tip / 2, z]})
        await k.run({op: 'deleteElements', object: b, faces: [seg], type: 'ONLY_FACE'})
        k.rec(b, 'timber-light')
    })
    if (lean[0] || lean[1]) {
        await k.run({op: 'transform', object: g, angle: lean[0], axis: 'z', pivot: [x, 0, z]})
        await k.run({op: 'transform', object: g, angle: lean[1], axis: 'x', pivot: [x, 0, z]})
    }
    return g
}

/** A row of logs along x from x0 to x1 on z, one per pitch cell (so rows tile), heights from `seed`. */
export async function logRow(k, x0, x1, z, seed, {h = P.h, vary = 0.35} = {}) {
    const r = rng(seed * 104729 + 7), n = Math.round((x1 - x0) / P.pitch)
    for (let i = 0; i < n; i++) await log(k, x0 + (i + 0.5) * P.pitch, z, h + (r() - 0.5) * vary, {lean: [(r() - 0.5) * 0.04, (r() - 0.5) * 0.03]})
}

/** An earth berm under a palisade line along x: grounds it and tiles. */
export async function berm(k, x0, x1, {z0 = -0.55, z1 = 0.85, h = 0.3} = {}) {
    return k.prismX(null, 'dirt', [[z0, 0], [z1, 0], [z1 - 0.35, h], [z0 + 0.3, h]], x0, x1)
}

/** A round team shield with an iron boss, hung on a face at z facing +z (or -z with dir -1). */
export async function shield(k, x, y, z, {r = 0.34, dir = 1} = {}) {
    const z0 = dir > 0 ? z : z - 0.06, z1 = dir > 0 ? z + 0.06 : z
    await k.cyl(null, 'team', [x, y, z0], r, 0.06, {axis: 'z', seg: 10})
    await k.cyl(null, 'iron', [x, y, dir > 0 ? z1 : z0 - 0.06], r * 0.28, 0.06, {axis: 'z', seg: 6})
}

/** A box from a to b whose top face is pulled in by `ins` = {xn, xp, zn, zp} (a frustum: plinths, berms). */
export async function frustum(k, mat, a, b, ins) {
    const n = await k.box(null, mat, a, b)
    const d = (await k.run({op: 'inspect', object: n, detail: true})).data
    const top = d.vertices.map((v, i) => [v, i]).filter(([v]) => v[1] > 0)
    await k.run({op: 'vertices', object: n, relative: true, verts: top.map(([v, i]) => [i, v[0] > 0 ? -(ins.xp ?? 0) : (ins.xn ?? 0), 0, v[2] > 0 ? -(ins.zp ?? 0) : (ins.zn ?? 0)])})
    return n
}
