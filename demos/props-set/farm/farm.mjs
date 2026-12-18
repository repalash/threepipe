/**
 * The farm set's shared rules and parts (farm-set.spec.md section 0): units, the ribbed and corrugated steel sheet
 * sections, and the LOD rule for relief (spec 0.6).
 */
import {MM, IN} from '../lib.mjs'

export const FT = 12 * IN

/**
 * Steel sheet profiles (spec 1.1, 1.2, 1.4, 1.9): pitch, rib height, and the rib's shape as fractions of the pitch
 * (u from the start of a pitch, v the height above the flat).
 *   ag: an ag panel, 36 in coverage, 3/4 in bell-top ribs on 9 in centres (Metal Sales Classic Rib brochure; NRCS spec)
 *   pbr: PBR panel, 1 1/4 in ribs on 12 in centres (MBCI PBR page)
 *   corrugated: 2 2/3 in round corrugation, 1/2 in deep (chosen)
 */
export const PROFILES = {
    ag: {pitch: 9 * IN, depth: 0.75 * IN, rib: [[0, 0], [0.30, 0], [0.38, 1], [0.62, 1], [0.70, 0], [1, 0]]},
    pbr: {pitch: 12 * IN, depth: 1.25 * IN, rib: [[0, 0], [0.32, 0], [0.42, 1], [0.58, 1], [0.68, 0], [1, 0]]},
    corrugated: {pitch: 8 / 3 * IN, depth: 0.5 * IN, rib: [[0, 0.5], [0.25, 1], [0.5, 0.5], [0.75, 0], [1, 0.5]]},
}
export const SHEET = 0.5 * MM // 29 ga is 0.36 mm; drawn at 0.5 mm so the solid stays well formed

/**
 * How a profile is drawn at a level (spec 0.6): its pitch on screen at the level's switch distance decides.
 * `pitchPx` is the pitch in pixels at that distance. >= 3 px: full; 2 to 3 px: a coarse wave (two points a pitch, the
 * same depth); under 2 px: flat at the profile's mean plane.
 */
export function reliefMode(pitchPx) { return pitchPx >= 3 ? 'full' : pitchPx >= 2 ? 'coarse' : 'flat' }
/** one pixel at distance d (fov 50°, 1080 px) */
export const px = d => 0.000863 * d
/** the default switch distance of a level for a model of diagonal `diag` (lod.md) */
export const switchAt = (lod, diag) => lod === 0 ? 0 : lod === 1 ? Math.max(6, 3 * diag) : Math.max(18, 9 * diag)

/** the mean height of a profile's rib, as a fraction of its depth (where the flat sheet of a far level lies) */
export function meanLevel(p) {
    let a = 0
    for (let i = 1; i < p.rib.length; i++) a += (p.rib[i][0] - p.rib[i - 1][0]) * (p.rib[i][1] + p.rib[i - 1][1]) / 2
    return a
}

/**
 * The outer surface of a sheet from u0 to u1 as [u, v] points: v = 0 is the sheet's back (on the framing), ribs
 * stand out to +v (dir = 1) or -v (dir = -1). `mode` full | coarse | flat. Ribs start at u0 (a panel starts on a rib's
 * flat); a part pitch at the end is cut where it falls.
 */
export function profileLine(p, u0, u1, mode = 'full', dir = 1) {
    const out = []
    const push = (u, v) => { const q = [u, dir * v]; const l = out.at(-1); if (!l || Math.abs(l[0] - q[0]) > 1e-7 || Math.abs(l[1] - q[1]) > 1e-7) out.push(q) }
    if (mode === 'flat') { const v = meanLevel(p) * p.depth; return [[u0, dir * v], [u1, dir * v]] }
    const rib = mode === 'coarse' ? [[0, p.rib[0][1]], [0.5, p.rib.reduce((m, r) => Math.max(m, r[1]), 0)], [1, p.rib.at(-1)[1]]] : p.rib
    const at = (f) => { // the profile height at a fraction of the pitch
        for (let i = 1; i < rib.length; i++) if (f <= rib[i][0] + 1e-9) { const [a, va] = rib[i - 1], [c, vc] = rib[i]; return va + (vc - va) * (f - a) / Math.max(1e-9, c - a) }
        return rib.at(-1)[1]
    }
    for (let u = u0; u < u1 - 1e-9; u += p.pitch) {
        for (const [f, v] of rib) { const x = u + f * p.pitch; if (x <= u1 + 1e-9) push(x, v * p.depth); else { push(u1, at((u1 - u) / p.pitch) * p.depth); break } }
    }
    if (out.at(-1)[0] < u1 - 1e-7) push(u1, at(((u1 - u0) % p.pitch) / p.pitch) * p.depth)
    return out
}

/**
 * A sheet as a closed [u, v] section: the outer line and the same line `t` behind it (towards -v for dir 1), so the
 * ribs show from inside too (the post-frame buildings are unlined). The line is a function of u, so an offset in v
 * never folds. The caller places v (the line's flats at v = 0 lie t in front of the back).
 */
export function sheetSection(line, t, dir = 1) {
    return [...line, ...line.slice().reverse().map(([u, v]) => [u, v - dir * t])]
}

/** a turned copy of a point list about the origin in (a, b) by angle (radians) */
export const rot2 = ([a, c], ang) => [a * Math.cos(ang) - c * Math.sin(ang), a * Math.sin(ang) + c * Math.cos(ang)]

export {MM, IN}

/**
 * Touch declarations for big buildings, kept to the pairs whose boxes really overlap. run.mjs intersects every pair a
 * `touches` pattern names, overlapping or not; with hundreds of parts a broad pattern ('wall-*' x 'girt*') means tens of
 * thousands of booleans. So the builder records each part's box as it makes it (from its own numbers), and `t(a, c)`
 * declares only the pairs whose boxes overlap by more than 0.04 mm on every axis (the run's overlap check flags 0.05).
 * A placed module (a door) is a group: a pattern with a region box; its parts are declared against the parts that
 * reach into the region.
 */
export class Near {
    constructor(b) { this.b = b; this.boxes = new Map(); this.groups = new Map() }
    add(n, mn, mx) { this.boxes.set(n, [mn.map((v, i) => Math.min(v, mx[i])), mn.map((v, i) => Math.max(v, mx[i]))]); return n }
    group(pat, mn, mx) { this.groups.set(pat, [mn, mx]) }
    box(n, slot, mn, mx, o) { this.b.box(n, slot, mn, mx, o); return this.add(n, mn, mx) }
    board(n, slot, mn, mx, o) { this.b.board(n, slot, mn, mx, o); return this.add(n, mn, mx) }
    prismX(n, slot, sec, x0, x1) { this.b.prismX(n, slot, sec, x0, x1); return this.add(n, [x0, Math.min(...sec.map(p => p[1])), Math.min(...sec.map(p => p[0]))], [x1, Math.max(...sec.map(p => p[1])), Math.max(...sec.map(p => p[0]))]) }
    prismY(n, slot, sec, y0, y1) { this.b.prismY(n, slot, sec, y0, y1); return this.add(n, [Math.min(...sec.map(p => p[0])), y0, Math.min(...sec.map(p => p[1]))], [Math.max(...sec.map(p => p[0])), y1, Math.max(...sec.map(p => p[1]))]) }
    prismZ(n, slot, sec, z0, z1) { this.b.prismZ(n, slot, sec, z0, z1); return this.add(n, [Math.min(...sec.map(p => p[0])), Math.min(...sec.map(p => p[1])), z0], [Math.max(...sec.map(p => p[0])), Math.max(...sec.map(p => p[1])), z1]) }
    names(pat) { return [...this.boxes.keys()].filter(n => pat.endsWith('*') ? n.startsWith(pat.slice(0, -1)) : n === pat) }
    static over(a, c, e = 0.04 * MM) { return [0, 1, 2].every(i => Math.min(a[1][i], c[1][i]) - Math.max(a[0][i], c[0][i]) > e) }
    t(pa, pc, why) {
        const ga = this.groups.get(pa), gc = this.groups.get(pc)
        if (ga && gc) { if (Near.over(ga, gc)) this.b.touches(pa, pc, why); return }
        if (ga || gc) { const [g, pat, other] = ga ? [ga, pa, pc] : [gc, pc, pa]; for (const n of this.names(other)) if (Near.over(g, this.boxes.get(n))) this.b.touches(n, pat, why); return }
        const A = this.names(pa), C = this.names(pc)
        for (const a of A) for (const c of C) if (a !== c && (pa !== pc || a < c) && Near.over(this.boxes.get(a), this.boxes.get(c))) this.b.touches(a, c, why)
    }
}

/**
 * Join repeated members into one object per row (the studs of a wall, the purlins of a plane): one part for the checks
 * and the export instead of dozens, as the spec's "merge repeated framing into one object per row" asks. A join is not
 * a boolean: the members stay separate closed shells in one mesh. Call it before any check names the members.
 */
Near.prototype.join = function (name, names) {
    const b = this.b, list = names.filter(n => b.objects.includes(n))
    if (!list.length) return null
    const slots = [...b.slots].filter(([, ns]) => ns.includes(list[0])).map(([s]) => s)
    // bake each member's object transform first: `join` misplaces members whose objects carry a rotation (found here,
    // tmp t6-join-bug.mjs: the second of two turned prisms lands turned again); a baked mesh joins where it is
    for (const n of list) b.run({op: 'applyTransform', object: n})
    if (list.length === 1) { b.run({op: 'rename', object: list[0], name}) } else b.run({op: 'join', object: list, name})
    const gone = new Set(list)
    b.objects = b.objects.filter(n => !gone.has(n)); b.objects.push(name)
    for (const [s, ns] of b.slots) b.slots.set(s, ns.filter(n => !gone.has(n)))
    b.slots.get(slots[0]).push(name)
    const closed = list.every(n => b.checks.closed.includes(n))
    b.checks.closed = b.checks.closed.filter(n => !gone.has(n)); if (closed) b.checks.closed.push(name)
    b.smooth.set(name, b.smooth.get(list[0]) ?? 30); for (const n of list) b.smooth.delete(n)
    const bx = list.map(n => this.boxes.get(n)).filter(Boolean)
    for (const n of list) this.boxes.delete(n)
    if (bx.length) this.add(name, [0, 1, 2].map(i => Math.min(...bx.map(q => q[0][i]))), [0, 1, 2].map(i => Math.max(...bx.map(q => q[1][i]))))
    return name
}
/** Declare a touch for every pair of recorded parts (and groups) whose boxes overlap: run.mjs then intersects each pair
 *  for real and fails on any shared volume (the kit house's fit check, kit/house.mjs). */
Near.prototype.allPairs = function (why) {
    const names = [...this.boxes.keys()]
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (Near.over(this.boxes.get(names[i]), this.boxes.get(names[j]))) this.b.touches(names[i], names[j], why)
    for (const [pat, g] of this.groups) for (const n of names) if (Near.over(g, this.boxes.get(n))) this.b.touches(n, pat, why)
}

/** Bake an object's transform into its mesh (after a turn): run.mjs's export joins a slot's parts, and `join` misplaces
 *  parts whose objects carry a rotation, so every turned part is baked where it is. */
export function bake(b, names) { for (const n of [names].flat()) b.run({op: 'applyTransform', object: n}) }
