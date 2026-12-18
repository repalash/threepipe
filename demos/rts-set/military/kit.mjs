/**
 * military set: a small builder over the modelling command API for chunky, stylised medieval buildings (ART.md).
 *
 * Every helper adds one named object and remembers its palette material; `k.paintAll()` paints them by library name
 * (lib.mjs `paint`), so equal looks share one material. Metres, +Y up, front +Z.
 *
 *     const k = new Kit(s)
 *     await k.box('stone', [4, 0.4, 4], [0, 0.2, 0])           // size, centre
 *     await k.beam('timber', [0, 0, 0], [0, 3, 0], 0.25)         // a square beam between two points
 *     await k.post('timber', 0.12, 2, [1, 0, 1])                 // a chamfered round post standing on a point
 *     await k.prism('roof-tile', [[-2, 3], [0, 4.5], [2, 3]], -3, 3) // a profile (z, y) run along x
 */

import {paint, must, deliver} from '../lib.mjs'

const D2R = Math.PI / 180

export class Kit {
    constructor(s, prefix = 'p') {
        this.s = s
        this.prefix = prefix
        this.n = 0
        this.mats = new Map() // material -> [names]
        this.owner = new Map() // name -> material
        this.section = new Map() // name -> section label (for the triangle report)
        this.label = 'main'
    }

    /** Start the asset: a tiny anchor at the world origin that becomes the delivered object's origin. */
    async begin() {
        await this.run({op: 'primitive', type: 'cube', name: '--root', size: 0.01, position: [0, 0, 0]})
    }

    /** Join everything but the moving parts into `asset` (origin at the world origin), then drop the root anchor. */
    async deliver(asset, keep = []) {
        await deliver(this.s, asset, {keep})
        await this.run({op: 'deleteElements', object: asset, verts: [0, 1, 2, 3, 4, 5, 6, 7]})
        const r = await this.run({op: 'inspect', object: asset})
        if (r.data.position.some(v => Math.abs(v) > 1e-9)) throw new Error(`${asset} origin is not the world origin`)
    }

    id(tag = this.prefix) {
        return `${tag}-${++this.n}`
    }

    tag(name, mat) {
        if (!this.mats.has(mat)) this.mats.set(mat, [])
        this.mats.get(mat).push(name)
        this.owner.set(name, mat)
        this.section.set(name, this.label)
        return name
    }

    async run(cmd) {
        return must(this.s, cmd)
    }

    /** A box of `size` [w, h, d] centred on `pos`, bevelled on every edge (chunky stylised edges). */
    async box(mat, size, pos, {bevel = 0.04, segments = 1, rot, name} = {}) {
        name = name ?? this.id()
        await this.run({op: 'primitive', type: 'cube', name, width: size[0], height: size[1], depth: size[2],
            position: pos, ...(rot ? {rotation: rot} : {})})
        if (bevel > 0) await this.run({op: 'bevel', object: name, offset: Math.min(bevel, Math.min(...size) * 0.45), segments})
        return this.tag(name, mat)
    }

    /** A rectangular beam from `a` to `b`: width `w` (horizontal across), height `h` (default w). */
    async beam(mat, a, b, w, {h = w, bevel = 0.03, extend = 0, name, roll = 0} = {}) {
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
        const L = Math.hypot(...d)
        const u = d.map(v => v / L)
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
        const yaw = Math.atan2(-u[2], u[0])
        const pitch = Math.asin(Math.max(-1, Math.min(1, u[1])))
        // vertical beams: keep them square to the world (yaw 0, pitch 90)
        return this.box(mat, [L + 2 * extend, h, w], mid, {bevel, name, rot: [roll, yaw, pitch]})
    }

    /**
     * A round post standing on `base` (or lying along `axis`), chamfered at both ends: a lathe of
     * [radius, height] points. `r2` tapers the top.
     */
    async post(mat, r, h, base, {segments = 10, chamfer = Math.min(r * 0.3, 0.04), r2 = r, rot, name} = {}) {
        name = name ?? this.id()
        const c = chamfer
        const profile = c > 0
            ? [[0, 0], [r - c, 0], [r, c], [r2, h - c], [r2 - c, h], [0, h]]
            : [[0, 0], [r, 0], [r2, h], [0, h]]
        await this.run({op: 'lathe', name, profile, segments, position: base, ...(rot ? {rotation: rot} : {})})
        return this.tag(name, mat)
    }

    /** A lathe of a [radius, height] profile (barrels, bells, finials) standing on `base`. */
    async lathe(mat, profile, base, {segments = 12, rot, name} = {}) {
        name = name ?? this.id()
        await this.run({op: 'lathe', name, profile, segments, position: base, ...(rot ? {rotation: rot} : {})})
        return this.tag(name, mat)
    }

    /** A round rod from `a` to `b` (spear shafts, poles, ropes): a lathe laid along the segment. */
    async rod(mat, a, b, r, {segments = 6, r2 = r, name} = {}) {
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
        const L = Math.hypot(...d)
        const u = d.map(v => v / L)
        // a lathe stands along +y; turn +y onto u: rotate about z by -(90 - pitch) after yawing
        const yaw = Math.atan2(-u[2], u[0])
        const pitch = Math.asin(Math.max(-1, Math.min(1, u[1])))
        name = name ?? this.id()
        await this.run({op: 'lathe', name, profile: [[0, 0], [r, 0], [r2, L], [0, L]], segments, position: a,
            rotation: [0, yaw, pitch - Math.PI / 2]})
        return this.tag(name, mat)
    }

    /**
     * A prism: the closed profile [[z, y], ...] (counter-clockwise seen from +x) run along x from x0 to x1.
     * `rotY` turns it about the vertical through the origin afterwards (90 degrees: runs along z).
     */
    async prism(mat, profile, x0, x1, {bevel = 0.03, rotY = 0, name, pos} = {}) {
        name = name ?? this.id()
        // the sweep along +x maps a profile point (u, v) to (z = u, y = -v); it makes outward faces when the (z, y)
        // profile runs clockwise (negative area) with x1 > x0, so orient it here
        let area = 0
        for (let i = 0; i < profile.length; i++) {
            const [az, ay] = profile[i], [bz, by] = profile[(i + 1) % profile.length]
            area += az * by - bz * ay
        }
        const pr = (area > 0) === (x1 > x0) ? profile.slice().reverse() : profile
        await this.run({op: 'sweep', name, path: [[x0, 0, 0], [x1, 0, 0]], profile: pr.map(([z, y]) => [z, -y]), capEnds: true})
        if (bevel > 0) await this.run({op: 'bevel', object: name, offset: bevel, segments: 1})
        if (rotY) await this.run({op: 'transform', object: name, rotate: [0, rotY, 0], pivot: [0, 0, 0]})
        if (pos) await this.run({op: 'transform', object: name, move: pos})
        return this.tag(name, mat)
    }

    /**
     * A flat shape: the outline [[x, y], ...] extruded `t` thick along z (centred on z = 0), then turned `rotY` about
     * the vertical and moved to `pos`. Banners, shields, signs, gable infills.
     */
    async plate(mat, outline, t, pos, {rotY = 0, bevel = 0.015, name} = {}) {
        return this.prism(mat, outline, -t / 2, t / 2, {rotY: Math.PI / 2 + rotY, pos, bevel, name})
    }

    /** Check every object this kit made is closed with outward faces (positive volume); returns the bad ones. */
    async checkSolids() {
        const names = [...this.owner.keys()]
        const r = await this.run({op: 'validate', object: names})
        const bad = r.data.objects.filter(o => o.verdict !== 'PASS' || !(o.measure.volume > 0))
            .map(o => `${o.name} (${this.owner.get(o.name)}): ${o.verdict} volume ${o.measure.volume}`)
        if (bad.length) this.s.log?.(`checkSolids: ${bad.length} bad\n  ${bad.join('\n  ')}`)
        const tris = new Map()
        for (const o of r.data.objects) {
            const l = this.section.get(o.name) ?? '?'
            tris.set(l, (tris.get(l) ?? 0) + o.measure.tris)
        }
        this.s.log?.(`tris by section: ${[...tris].map(([l, t]) => `${l} ${t}`).join(', ')} = ${[...tris.values()].reduce((a, b) => a + b, 0)}`)
        return bad
    }

    /** Duplicate an object (and its material) moved by `move`; `count` copies in a row. Returns the new names. */
    async copy(name, move, {count = 1, rotate} = {}) {
        const out = []
        let src = name
        for (let i = 0; i < count; i++) {
            const n = this.id()
            await this.run({op: 'duplicate', object: src, move, name: n, ...(rotate ? {rotate} : {})})
            this.tag(n, this.owner.get(name))
            out.push(n)
            src = n
        }
        return out
    }

    /** Paint every object with its palette material. Call before `deliver`. */
    async paintAll() {
        for (const [mat, names] of this.mats) await paint(this.s, names, mat)
    }

    /**
     * Join the named objects into one object `name` whose origin is `pivot` (a moving part): the first object is a
     * tiny anchor created at the pivot, removed again after the join.
     */
    async group(name, objects, pivot) {
        // paint the parts now (a joined object keeps one material slot per look), then forget them
        const byMat = new Map()
        for (const o of objects) {
            const m = this.owner.get(o)
            if (!m) continue
            if (!byMat.has(m)) byMat.set(m, [])
            byMat.get(m).push(o)
            this.owner.delete(o)
            const list = this.mats.get(m)
            list.splice(list.indexOf(o), 1)
        }
        for (const [m, list] of byMat) await paint(this.s, list, m)
        const anchor = `${name}--anchor`
        await this.run({op: 'primitive', type: 'cube', name: anchor, size: 0.01, position: pivot})
        await this.run({op: 'join', object: [anchor, ...objects]})
        // remove the anchor's 6 faces (the first 8 vertices of the joined mesh)
        await this.run({op: 'deleteElements', object: anchor, verts: [0, 1, 2, 3, 4, 5, 6, 7]})
        await this.run({op: 'rename', object: anchor, name})
        return name
    }
}

export {D2R}

// ---- profiles -----------------------------------------------------------------------------------------------------

/**
 * A gable roof shell in (z, y): eaves at +-half (wall half-depth + overhang) at height `eaveY`, ridge at `ridgeY`,
 * slab `t` thick (measured square to the slope), with `courses` stepped tile rows per side (0 for a plain slab) of
 * step `step`.
 */
export function gableProfile(half, eaveY, ridgeY, t, {courses = 0, step = 0.06} = {}) {
    const rise = ridgeY - eaveY
    const tv = t / Math.cos(Math.atan2(rise, half)) // vertical thickness of the slab
    // one side, eave to ridge: each tile course rises from its butt (proud) to just under the next butt
    const side = []
    if (courses > 0) {
        for (let i = 0; i < courses; i++) {
            const f0 = i / courses, f1 = (i + 1) / courses
            side.push([half * (1 - f0), eaveY + rise * f0], [half * (1 - f1), eaveY + rise * f1 - step])
        }
        side.pop() // the last course ends at the ridge
    } else side.push([half, eaveY])
    const top = [...side, [0, ridgeY], ...side.slice().reverse().map(([z, y]) => [-z, y])]
    const under = [[-half, eaveY - tv], [0, ridgeY - tv], [half, eaveY - tv]]
    return [...top, ...under]
}

/** A hanging banner outline [[x, y]] (top edge at y = 0, hanging down `h`) with a swallowtail notch `notch` deep. */
export function bannerOutline(w, h, notch = 0.3) {
    return [[-w / 2, 0], [w / 2, 0], [w / 2, -h], [0, -h + notch], [-w / 2, -h]]
}

/** A heater shield outline [[x, y]] centred on its top-middle, `w` wide and `h` tall. */
export function heaterOutline(w, h, n = 4) {
    const pts = [[-w / 2, 0], [w / 2, 0]]
    // the sides run straight down a third, then curve in to the point
    const straight = h * 0.35
    pts.push([w / 2, -straight])
    for (let i = 1; i < n; i++) {
        const t = i / n
        const a = t * Math.PI / 2
        pts.push([w / 2 * Math.cos(a), -straight - (h - straight) * Math.sin(a) ** 1.3])
    }
    pts.push([0, -h])
    for (let i = n - 1; i >= 1; i--) {
        const t = i / n
        const a = t * Math.PI / 2
        pts.push([-w / 2 * Math.cos(a), -straight - (h - straight) * Math.sin(a) ** 1.3])
    }
    pts.push([-w / 2, -straight])
    return pts
}

/** A circle outline [[x, y]] (n points), centred. */
export function circleOutline(r, n = 12, cx = 0, cy = 0) {
    return Array.from({length: n}, (_, i) => [cx + r * Math.cos(2 * Math.PI * i / n), cy + r * Math.sin(2 * Math.PI * i / n)])
}

/**
 * Fit a gable roof to walls: its underside passes the wall plate's outer edge (`wallHalf + plateOut` from the ridge
 * line, at `plateTop`). Returns the profile numbers and `under(d)`, the underside height at distance d from the ridge
 * line (for gable infills, king posts and anything that must stay under the roof).
 */
export function roofFit(wallHalf, over, plateTop, {t = 0.24, pitch = 45, plateOut = 0.08} = {}) {
    const tan = Math.tan(pitch * Math.PI / 180)
    const tv = t / Math.cos(pitch * Math.PI / 180)
    const half = wallHalf + over
    const eaveY = plateTop + tv - (over - plateOut) * tan
    return {half, eaveY, ridgeY: eaveY + half * tan, t, tv, tan, under: d => eaveY - tv + (half - d) * tan}
}

/**
 * A mono-pitch (lean-to) roof slab in (z, y): its underside runs from (zLow, yLow) up to (zHigh, yHigh), `tv` thick
 * vertically, with `courses` stepped tile rows whose butts face down-slope.
 */
export function shedProfile(zLow, yLow, zHigh, yHigh, tv, {courses = 0, step = 0.07} = {}) {
    const top = []
    for (let i = 0; i < Math.max(courses, 1); i++) {
        const f0 = i / Math.max(courses, 1), f1 = (i + 1) / Math.max(courses, 1)
        const z0 = zLow + (zHigh - zLow) * f0, y0 = yLow + tv + (yHigh - yLow) * f0
        const z1 = zLow + (zHigh - zLow) * f1, y1 = yLow + tv + (yHigh - yLow) * f1
        top.push([z0, y0], [z1, courses > 0 && i < courses - 1 ? y1 - step : y1])
    }
    return [[zLow, yLow], ...top, [zHigh, yHigh]]
}
