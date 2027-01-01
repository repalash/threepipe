/**
 * props-set: shared helpers for the 12 shared props (props-set.spec.md, approved 2026-12-16).
 *
 * A prop module exports `build(b)`; `b.lod` is 0, 1 or 2. The builder collects modelling commands
 * (metres, y up, origin on the ground at the centre of the footprint, front +z) and the checks the
 * spec asks for, which run.mjs scores against the CLI's measure / validate results.
 */

export const MM = 0.001

// The set's shared material slots (spec section 0). Colours are base colours; `color` params override.
export const SLOTS = {
    'wood-raw': {color: '#c8a676', roughness: 0.85, metalness: 0},
    'wood-end': {color: '#b48f5e', roughness: 0.9, metalness: 0},
    card: {color: '#b88a57', roughness: 0.9, metalness: 0},
    tape: {color: '#c9a66b', roughness: 0.35, metalness: 0},
    'plastic-hdpe': {color: '#3a3d40', roughness: 0.55, metalness: 0},
    rubber: {color: '#1d1d1d', roughness: 0.9, metalness: 0},
    'rubber-yellow': {color: '#e2b007', roughness: 0.85, metalness: 0},
    reflective: {color: '#f2f2ee', roughness: 0.3, metalness: 0.1},
    'reflective-yellow': {color: '#f2c300', roughness: 0.3, metalness: 0.1},
    'steel-paint': {color: '#7b2f25', roughness: 0.5, metalness: 0.2},
    'steel-galv': {color: '#a7abad', roughness: 0.45, metalness: 0.85},
    'steel-dark': {color: '#2a2b2d', roughness: 0.6, metalness: 0.6},
    concrete: {color: '#b9b6ae', roughness: 0.95, metalness: 0},
    brass: {color: '#b8964a', roughness: 0.35, metalness: 1},
    'plastic-abs': {color: '#2f4f6f', roughness: 0.35, metalness: 0},
    'plastic-orange': {color: '#e8541c', roughness: 0.55, metalness: 0},
    // building kit (set 2)
    siding: {color: '#c9d3d6', roughness: 0.7, metalness: 0},
    plaster: {color: '#eeebe4', roughness: 0.9, metalness: 0},
    trim: {color: '#f3f2ee', roughness: 0.5, metalness: 0},
    'door-paint': {color: '#6e2620', roughness: 0.45, metalness: 0},
    glass: {color: '#b9c7cc', roughness: 0.05, metalness: 0, opacity: 0.35},
    shingle: {color: '#4b4c4f', roughness: 0.95, metalness: 0},
    brick: {color: '#8f4c37', roughness: 0.9, metalness: 0},
    mortar: {color: '#b7b0a4', roughness: 0.95, metalness: 0},
    'fabric-a': {color: '#2c6a4e', roughness: 0.8, metalness: 0},
    'fabric-b': {color: '#efe9dc', roughness: 0.8, metalness: 0},
    aluminium: {color: '#e9e8e4', roughness: 0.4, metalness: 0.3},
    // street furniture (set 3)
    led: {color: '#fff7e6', roughness: 0.2, metalness: 0, emissive: '#fff1d6', emissiveIntensity: 2},
    'sign-green': {color: '#0b6b3a', roughness: 0.35, metalness: 0.1},
    cloth: {color: '#2a4d8f', roughness: 0.85, metalness: 0},
    'paint-white': {color: '#ecebe7', roughness: 0.45, metalness: 0.1},
    'paint-red': {color: '#c62a22', roughness: 0.45, metalness: 0.1},
    // rocks and minerals (set 4): add this set's slots here only
    rock: {color: '#8e8a83', roughness: 0.92, metalness: 0},
    'rock-fines': {color: '#77726b', roughness: 0.97, metalness: 0},
    'quartz-vein': {color: '#d9dbdc', roughness: 0.4, metalness: 0},
    crystal: {color: '#eef2f5', roughness: 0.06, metalness: 0, opacity: 0.55},
    amethyst: {color: '#7a4c9e', roughness: 0.06, metalness: 0, opacity: 0.7},
    'crystal-glow': {color: '#74d8ff', roughness: 0.2, metalness: 0, emissive: '#3fc8ff', emissiveIntensity: 2.5},
    ice: {color: '#d4eaf4', roughness: 0.08, metalness: 0, opacity: 0.6},
    gold: {color: '#d4af37', roughness: 0.3, metalness: 1},
    pyrite: {color: '#c8b25a', roughness: 0.35, metalness: 0.9},
    chalcopyrite: {color: '#b8973a', roughness: 0.4, metalness: 0.8},
    malachite: {color: '#2f8a5a', roughness: 0.6, metalness: 0},
    galena: {color: '#7d8087', roughness: 0.35, metalness: 0.8},
    hematite: {color: '#3d3536', roughness: 0.5, metalness: 0.5},
    jasper: {color: '#8b2e2a', roughness: 0.6, metalness: 0},
    coal: {color: '#1b1b1d', roughness: 0.45, metalness: 0},
    emerald: {color: '#1f8a5a', roughness: 0.06, metalness: 0, opacity: 0.7},
    gossan: {color: '#8a4b22', roughness: 0.95, metalness: 0},
    'fusion-crust': {color: '#1f1b18', roughness: 0.55, metalness: 0.1},
    'lava-glow': {color: '#ff7a2a', roughness: 0.5, metalness: 0, emissive: '#ff4a00', emissiveIntensity: 3},
    calcite: {color: '#e7dcc6', roughness: 0.6, metalness: 0},
    snow: {color: '#f4f6f8', roughness: 0.8, metalness: 0},
    // medieval and fantasy (set 5): add this set's slots here only
    stone: {color: '#9b968c', roughness: 0.9, metalness: 0},
    thatch: {color: '#9c8455', roughness: 0.95, metalness: 0},
    rope: {color: '#8b7752', roughness: 0.9, metalness: 0},
    // farm and industrial (set 6): add this set's slots here only
    'barn-paint': {color: '#8b2a1e', roughness: 0.8, metalness: 0}, // matte paint on rough-sawn boards (farm-set.spec.md 0.5)
    // roads and rail (set 7): add this set's slots here only
    asphalt: {color: '#3a3a3c', roughness: 0.9, metalness: 0}, // road surface and binder courses (roads-set.spec.md 0.5)
    ballast: {color: '#8b8782', roughness: 0.95, metalness: 0}, // crushed grey track ballast; rock-fines is a farm track's brown gravel
    rust: {color: '#6a3d26', roughness: 0.85, metalness: 0}, // rail web and foot (oxide: a rough dielectric); the running band is steel-galv
    'led-red': {color: '#d81e10', roughness: 0.2, metalness: 0, emissive: '#ff2410', emissiveIntensity: 2}, // red signal lamps (level-crossing lights, boom lamps, the buffer stop's lamp)
    'paving-buff': {color: '#c4ad7f', roughness: 0.85, metalness: 0}, // buff tactile blister paving at uncontrolled crossings (DfT 2021, 2.3)
    // home interior (set 8): add this set's slots here only
    melamine: {color: '#f1f0eb', roughness: 0.55, metalness: 0}, // white melamine carcass board (interior-set.spec.md 0.6)
    'wood-finish': {color: '#a87b4f', roughness: 0.45, metalness: 0}, // lacquered solid wood and veneer: tables, chairs, beds, legs
    worktop: {color: '#d8d3ca', roughness: 0.35, metalness: 0}, // satin laminate or quartz worktop, a light stone colour
    stainless: {color: '#c8cbcd', roughness: 0.25, metalness: 1}, // brushed stainless: sink, tap, appliance trim, handles
    'glass-dark': {color: '#141618', roughness: 0.04, metalness: 0, opacity: 0.9}, // black ceramic hob and oven door glass
    // gameplay objects and weapons (set 9): add this set's slots here only
    'steel-polished': {color: '#c9ced3', roughness: 0.18, metalness: 1}, // polished blades, guards, pommels (gameplay-set.spec.md 3)
    leather: {color: '#5a3a22', roughness: 0.6, metalness: 0}, // grip covers, shield rim and grip wrap
    silver: {color: '#d6d6d3', roughness: 0.25, metalness: 1}, // the silver coin
    liquid: {color: '#a3122a', roughness: 0.08, metalness: 0, opacity: 0.85}, // potion fill (colour per variant)
    ivory: {color: '#e9e2cf', roughness: 0.5, metalness: 0}, // ray skin (same), horn nocks (colour override)
    iron: {color: '#77736c', roughness: 0.62, metalness: 0.75}, // hand-forged and cast iron, oiled (keys, locks, levers, bosses, tsuba)
    'steel-blued': {color: '#414a56', roughness: 0.32, metalness: 0.85}, // blued and black-oxide gun steel (slides, frames, barrels)
    // town buildings (set 10): add this set's slots here only
    slate: {color: '#4a4f57', roughness: 0.7, metalness: 0}, // natural slate: smoother and bluer than shingle (town-set.spec.md 0.7)
    'clay-tile': {color: '#9a4a32', roughness: 0.85, metalness: 0}, // clay plain tiles, ridge tiles, chimney pots
    'glass-tint': {color: '#3f5560', roughness: 0.05, metalness: 0.1, opacity: 0.6}, // tinted curtain-wall glass
    'glass-etched': {color: '#dfe4e4', roughness: 0.5, metalness: 0, opacity: 0.8}, // obscured pub glass, back-office glass
    // rustic dwellings (set 11): add this set's slots here only
    felt: {color: '#d9d0c0', roughness: 0.95, metalness: 0}, // the ger's wool felt (dwellings-set.spec.md 0.5)
    hide: {color: '#b08d64', roughness: 0.8, metalness: 0}, // smoked buffalo hide (the tipi's `hide` variant)
    earth: {color: '#8c6a4a', roughness: 0.95, metalness: 0}, // earth walls and floors: daga, cob, mud plaster
    bark: {color: '#5a4a3c', roughness: 0.95, metalness: 0}, // tree bark, unpeeled poles
    charred: {color: '#1f1b18', roughness: 0.85, metalness: 0}, // burnt timber
    foliage: {color: '#3f5a2c', roughness: 0.9, metalness: 0}, // conifer boughs, matte vegetation
    // boats and ships (set 12): add this set's slots here only
    tar: {color: '#1d1b18', roughness: 0.6, metalness: 0}, // tarred wales, black topsides and bottoms, a painted canvas skin (boats-set.spec.md 0.5)
    'rope-tarred': {color: '#2f2721', roughness: 0.85, metalness: 0}, // standing rigging (tarred hemp); `rope` is running rigging
    'paint-ochre': {color: '#b8862f', roughness: 0.6, metalness: 0}, // the yellow-ochre topside strake of the age of sail
    'wood-varnish': {color: '#6e3a1e', roughness: 0.2, metalness: 0}, // high-gloss spar varnish on mahogany (satin furniture lacquer is another finish)
    copper: {color: '#b06a3a', roughness: 0.4, metalness: 1}, // copper sheathing, oar tips, fastenings
    chrome: {color: '#d8dbde', roughness: 0.12, metalness: 1}, // chrome-plated boat fittings (mirror, not brushed stainless)
}

export const IN = 0.0254

export function signedArea(pts) {
    let a = 0
    for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length]
        a += ax * by - bx * ay
    }
    return a / 2
}

/**
 * A smooth path through `pts` (3D): a centripetal Catmull-Rom spline (Barry-Goldman form, alpha 0.5), `n` samples per
 * span, the ends extended by reflecting their neighbours. It passes through every point, so hoses and cables keep their
 * ends where they are attached.
 */
export function spline(pts, n) {
    if (pts.length < 3 || n < 2) return pts
    const P = [pts[0].map((v, i) => 2 * v - pts[1][i]), ...pts, pts.at(-1).map((v, i) => 2 * v - pts.at(-2)[i])]
    const lerp = (a, b, ta, tb, t) => a.map((v, i) => ((tb - t) * v + (t - ta) * b[i]) / (tb - ta))
    const out = [pts[0]]
    for (let k = 1; k < P.length - 2; k++) {
        const [p0, p1, p2, p3] = [P[k - 1], P[k], P[k + 1], P[k + 2]]
        const d = (a, b) => Math.max(Math.sqrt(Math.hypot(...a.map((v, i) => v - b[i]))), 1e-6)
        const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3)
        for (let j = 1; j <= n; j++) {
            const t = t1 + (t2 - t1) * j / n
            const a1 = lerp(p0, p1, t0, t1, t), a2 = lerp(p1, p2, t1, t2, t), a3 = lerp(p2, p3, t2, t3, t)
            const b1 = lerp(a1, a2, t0, t2, t), b2 = lerp(a2, a3, t1, t3, t)
            out.push(lerp(b1, b2, t1, t2, t))
        }
    }
    return out
}

/** A rounded rectangle outline centred on the origin: w x d, corner radius r, n segments per corner. */
export function roundedRect(w, d, r, n) {
    if (r <= 0 || n < 1) return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]
    const pts = []
    const corners = [[w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, 1], [-w / 2 + r, -d / 2 + r, 2], [w / 2 - r, -d / 2 + r, 3]]
    for (const [cx, cy, q] of corners) for (let i = 0; i <= n; i++) {
        const a = (q + i / n) * Math.PI / 2
        pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
    }
    return pts
}

export class Builder {
    constructor(lod = 0, params = {}) {
        this.lod = lod
        this.params = params
        this.cmds = []
        this.slots = new Map() // slot -> [object names]
        this.objects = []
        this.smooth = new Map() // object -> byAngle threshold (degrees)
        this.separate = new Set() // moving parts: exported as their own meshes, with their pivots
        this.checks = {envelope: null, landmarks: [], contacts: [], allowOverlap: [], tiles: null, budget: null, closed: []}
        this.sockets = [] // b.socket: named attachment points (a grip, a scabbard hook), exported as empty nodes
    }

    run(c) { this.cmds.push(c); return c }
    add(name, slot, closed = true) {
        if (slot === null) return name // a cutter or helper: not a part, never exported
        if (slot && !SLOTS[slot]) throw new Error(`${name}: slot '${slot}' is not in the palette (SLOTS)`)
        this.objects.push(name)
        if (slot) { if (!this.slots.has(slot)) this.slots.set(slot, []); this.slots.get(slot).push(name) }
        if (closed) this.checks.closed.push(name)
        return name
    }

    /**
     * A part of @threepipe/modelling-parts (the `part` command): `type` like 'fastener/bolt' or 'structure/rail',
     * placed by `opts.position` and `opts.rotation` (Euler XYZ, radians). Standard parts (metres) get this build's LOD
     * unless `params.lod` is given; product parts (`product/*`) take no LOD.
     */
    part(name, slot, type, params = {}, opts = {}) {
        const withLod = type.startsWith('product/') ? params : {lod: this.lod, ...params}
        this.run({op: 'part', type, name, params: withLod, ...(opts.position ? {position: opts.position} : {}), ...(opts.rotation ? {rotation: opts.rotation} : {})})
        return this.add(name, slot, opts.closed ?? true)
    }

    /**
     * A board (`timber/board`) filling the box from `min` to `max` (metres): its length on the box's longest axis,
     * its thickness on the shortest, edges eased (`opts.round`, default 3 mm at LOD 0, sharp beyond). The same box
     * as `box`, made as lumber.
     */
    board(name, slot, min, max, opts = {}) {
        const size = [0, 1, 2].map(i => max[i] - min[i])
        const order = [0, 1, 2].sort((a, c) => size[a] - size[c]) // thickness, width, length axes
        const [ti, wi, li] = order
        // the part's local axes: x width, y length, z thickness; a rotation sends them to the box's axes
        const col = i => [0, 1, 2].map(k => (k === i ? 1 : 0))
        const M = [col(wi), col(li), col(ti)] // columns
        const det = M[0][0] * (M[1][1] * M[2][2] - M[2][1] * M[1][2]) - M[1][0] * (M[0][1] * M[2][2] - M[2][1] * M[0][2]) + M[2][0] * (M[0][1] * M[1][2] - M[1][1] * M[0][2])
        if (det < 0) M[2] = M[2].map(v => -v) // keep it a rotation: flip the (symmetric) thickness axis
        const m = (r, c) => M[c][r] // row r, column c
        // three.js Euler XYZ from a rotation matrix (Euler.setFromRotationMatrix)
        const ry = Math.asin(Math.max(-1, Math.min(1, m(0, 2))))
        const rx = Math.abs(m(0, 2)) < 0.9999999 ? Math.atan2(-m(1, 2), m(2, 2)) : Math.atan2(m(2, 1), m(1, 1))
        const rz = Math.abs(m(0, 2)) < 0.9999999 ? Math.atan2(-m(0, 1), m(0, 0)) : 0
        const position = [0, 1, 2].map(i => i === li ? min[i] : (min[i] + max[i]) / 2) // the part's origin: one end, centred
        const round = opts.round ?? (this.lod === 0 ? 3 * MM : 0)
        return this.part(name, slot, 'timber/board', {thickness: size[ti], width: size[wi], length: size[li], edgeRadius: round},
            {position, rotation: [rx, ry, rz], closed: opts.closed})
    }

    /** An axis-aligned box from its min and max corners (metres). */
    box(name, slot, min, max, opts = {}) {
        const size = [0, 1, 2].map(i => max[i] - min[i])
        const c = [0, 1, 2].map(i => (min[i] + max[i]) / 2)
        this.run({op: 'primitive', type: 'cube', name, width: size[0], height: size[1], depth: size[2], position: c})
        if (opts.round && this.lod === 0) this.run({op: 'bevel', object: name, offset: opts.round, segments: opts.roundSegments ?? 1})
        return this.add(name, slot, opts.closed ?? true)
    }

    /** A cylinder standing on its base centre (axis y unless given). */
    cyl(name, slot, base, r, h, opts = {}) {
        const axis = opts.axis ?? 'y'
        const ai = {x: 0, y: 1, z: 2}[axis]
        const c = [...base]; c[ai] += h / 2
        this.smooth.set(name, 360 / (opts.segments ?? 32) + 5)
        this.run({op: 'primitive', type: 'cylinder', name, radius: r, height: h, axis, segments: opts.segments ?? 32, position: c,
            ...(opts.radiusTop !== undefined ? {radiusTop: opts.radiusTop, radiusBottom: opts.radiusBottom ?? r} : {})})
        return this.add(name, slot, opts.closed ?? true)
    }

    /** Lathe a [radial, axial] profile. A profile that runs up the axis winds outward (eurorack finding). */
    lathe(name, slot, profile, opts = {}) {
        // Measured (tmp/props-set/lathetest.json): a profile counter-clockwise in (radial, axial), read as a closed
        // polygon, gives positive volume. Fix the winding here so no builder has to.
        if (signedArea(profile) < 0) profile = [...profile].reverse()
        this.smooth.set(name, Math.max(opts.smooth ?? 30, 360 / (opts.segments ?? 32) + 5))
        this.run({op: 'lathe', name, profile, axis: opts.axis ?? 'y', center: opts.center ?? [0, 0, 0], segments: opts.segments ?? 32,
            ...(opts.capEnds !== undefined ? {capEnds: opts.capEnds} : {}), ...(opts.closed ? {closed: true} : {})})
        return this.add(name, slot, opts.closedMesh ?? true)
    }

    /**
     * A prism: a closed 2D section extruded along world x from x0 to x1. The section is given as [z, y]
     * points in world units, in either winding, so the caller never has to think about sweep frames.
     */
    prismX(name, slot, section, x0, x1, opts = {}) {
        // Measured with a sweep along +x (tmp/props-set/sweeptest.json): profile x -> world +z, profile y -> world -y,
        // and a counter-clockwise profile gives positive volume (outward winding).
        let profile = section.map(([z, y]) => [z, -y])
        if (signedArea(profile) < 0) profile = profile.reverse()
        this.run({op: 'sweep', name, path: [[x0, 0, 0], [x1, 0, 0]], profile, capEnds: true})
        return this.add(name, slot, opts.closed ?? true)
    }

    /** A prism along world y from y0 to y1, from a closed [x, z] section in either winding. */
    prismY(name, slot, section, y0, y1, opts = {}) {
        // Measured (tmp/props-set/sweeptest2.json): along +y, profile x -> world +x, profile y -> world -z.
        let profile = section.map(([x, z]) => [x, -z])
        if (signedArea(profile) < 0) profile = profile.reverse()
        this.run({op: 'sweep', name, path: [[0, y0, 0], [0, y1, 0]], profile, capEnds: true})
        return this.add(name, slot, opts.closed ?? true)
    }

    /** `child` moves with the moving part `parent` (a knob on a door): exported under it, turned with it in the checks. */
    attach(child, parent) {
        this.separate.add(child)
        ;(this.attached ??= new Map()).set(child, parent)
    }

    /**
     * A part that slides along `dir` (a unit vector) by each of `distances` (m); checked like a turning part.
     * `opts.ignore`: parts the motion check leaves out because they deform with the motion (a spring under a plate).
     */
    slides(name, dir, distances, opts = {}) {
        this.separate.add(name)
        ;(this.checks.motion ??= []).push({name, pivot: [0, 0, 0], dir, distances, angles: distances, ignore: opts.ignore ?? []})
    }

    /** Consecutive parts along an axis leave gaps under `limit` (a guard's 4 in sphere rule). */
    gapsUnder(label, names, axis, limit) { (this.checks.gaps ??= []).push({label, names, axis, limit}) }
    /** Consecutive parts along an axis leave gaps over `min` (they do not touch). */
    gapsOver(label, names, axis, min) { (this.checks.gaps ??= []).push({label, names, axis, min}) }

    /**
     * An opening of `object` is exactly [min, max]: a box 0.25 mm inside it must not touch the object, one 0.5 mm
     * bigger on the two open axes must (run.mjs checks both with a real intersection). `through` is the open axis.
     */
    opening(label, object, min, max, through) { (this.checks.openings ??= []).push({label, object, min, max, through}) }

    /**
     * A moving part: its origin is moved onto the pivot (geometry stays put), it is exported as its own mesh, and
     * run.mjs turns a copy through `angles` and checks it hits nothing. `axis` is 'x', 'y', 'z' or any
     * direction [x, y, z] (a net roller 20° off the keel); `angles` are degrees about `pivot`. `opts.ignore`: parts
     * the motion check leaves out because they deform with the motion.
     */
    moves(name, pivot, axis, angles, opts = {}) {
        this.run({op: 'transform', object: name, move: pivot.map(v => -v)})
        this.run({op: 'applyTransform', object: name})
        this.run({op: 'transform', object: name, move: pivot})
        this.separate.add(name)
        ;(this.checks.motion ??= []).push({name, pivot, axis, angles, ignore: opts.ignore ?? []})
    }

    /** A prism along world z from z0 to z1, from a closed [x, y] section in either winding. */
    prismZ(name, slot, section, z0, z1, opts = {}) {
        // Measured (tmp/props-set/sweeptest3.json): along +z, profile x -> world -x, profile y -> world -y.
        let profile = section.map(([x, y]) => [-x, -y])
        if (signedArea(profile) < 0) profile = profile.reverse()
        this.run({op: 'sweep', name, path: [[0, 0, z0], [0, 0, z1]], profile, capEnds: true})
        return this.add(name, slot, opts.closed ?? true)
    }

    /** Move every part (and the moving parts' pivots) by v: for centring a footprint at the end of a build. */
    shift(v) {
        this.run({op: 'transform', object: [...this.objects], move: v})
        for (const m of this.checks.motion ?? []) m.pivot = m.pivot.map((p, i) => p + v[i])
    }

    /** Boolean difference of every listed cutter from `object`; cutters are removed by the boolean. */
    cut(object, cutters) {
        if (!cutters.length) return
        this.run({op: 'boolean', object, with: cutters, operation: 'DIFFERENCE'})
    }

    // ---- checks (spec section 2) ----
    envelope(size, tol = 1 * MM) { this.checks.envelope = {size, tol} }
    /** A landmark: a named object's world bound (min/max/size/centre on an axis) equals a value. */
    landmark(label, object, what, axis, value, tol = 0.5 * MM) { this.checks.landmarks.push({label, object, what, axis, value, tol}) }
    /** `top` sits on `bottom` along an axis (default y): top.min == bottom.max within tol, and their footprints overlap. */
    contact(top, bottom, axis = 'y', tol = 0.1 * MM) { this.checks.contacts.push({top, bottom, axis, tol}) }
    /** Pairs whose bounds may overlap by design (inset, welded, through a hole). Names or prefix*. */
    allowOverlap(a, b, why) { this.checks.allowOverlap.push({a, b, why}) }
    /** Boxes overlap but the meshes only touch (a part in a pocket, a valve inside a collar): verified by a real
     *  Manifold intersection, whose volume must be under 1 mm³. */
    touches(a, b, why) { this.checks.allowOverlap.push({a, b, why, touch: true}) }
    /** A cross-section width: the spread along `axis` of the object's vertices lying at height y (within 0.5 mm). */
    sectionWidth(label, object, y, axis, value, tol = 0.5 * MM) { (this.checks.sections ??= []).push({label, object, y, axis, value, tol}) }
    budget(maxTris) { this.checks.budget = maxTris }
    /** A slot whose only parts are tertiary and dropped at this level (lod.md); reported as a warning, never hidden. */
    dropSlot(slot, why) { (this.checks.droppedSlots ??= []).push({slot, why}) }

    /**
     * A measured check of your own: run.mjs runs `cmds` (inspect, duplicates, booleans, measures; they must leave the
     * scene as they found it, deleting what they make) after the built-in checks, before the export, then calls
     * `fn(results)` with those commands' results (`{op, ok, data}` each, in order) and reports what it returns:
     * `{got, want, ok}`, or an array of them with a `label` each.
     */
    verify(label, cmds, fn) { (this.checks.verify ??= []).push({label, cmds, fn}) }

    /**
     * A socket: a named point and frame where something attaches (a hand on a grip, a sword on a belt hook). `host` is
     * the part it belongs to (run.mjs checks the point lies in it), or null for a free point; `y` and `z` are the frame's
     * up and forward axes (default +y, +z). A module's sockets are its own: `place` leaves them out.
     */
    socket(name, host, position, {y = [0, 1, 0], z = [0, 0, 1]} = {}) { this.sockets.push({name, host, position, y, z}) }

    /**
     * Build another prop's module into this one: a door in a barn, kit walls in a garage. Its parts are named
     * `<name>/<part>`, turned about y by `rotY` quarter turns (then moved by `move`), and its checks come along, turned
     * and renamed: contacts, overlaps and touches, openings, sections, gaps, motion and attached parts. Its envelope,
     * landmarks, budget, tile and verify are its own and are dropped. It is built at this builder's level, or the
     * nearest finer one its `meta.lods` has. Colours: this prop's win over the placed module's `meta.colors`.
     */
    place(mod, name, {rotY = 0, move = [0, 0, 0], params = {}} = {}) {
        if (!Number.isInteger(rotY)) throw new Error(`place ${name}: rotY is in quarter turns (an integer)`)
        const q = ((rotY % 4) + 4) % 4
        const lods = mod.meta.lods ?? [0, 1, 2]
        const lod = lods.includes(this.lod) ? this.lod : Math.max(...lods.filter(l => l <= this.lod), Math.min(...lods))
        const c = new Builder(lod, params)
        c.colors = mod.meta.colors ?? {}
        mod.build(c)
        this.colors = {...(mod.meta.colors ?? {}), ...(this.colors ?? {})}
        const pre = n => typeof n === 'string' ? `${name}/${n}` : n
        const preAll = v => Array.isArray(v) ? v.map(pre) : pre(v)
        // the commands, with every object name prefixed
        for (const cmd of c.cmds) {
            const k = {...cmd}
            for (const f of ['name', 'object', 'objects', 'with']) if (k[f] !== undefined) k[f] = preAll(k[f])
            this.cmds.push(k)
        }
        // turning: a quarter turn about +y takes (x, z) to (z, -x), as the transform command turns
        const turn = v => { let [x, y, z] = v; for (let i = 0; i < q; i++) [x, z] = [z, -x]; return [x, y, z] }
        const place = v => turn(v).map((a, i) => a + move[i])
        // an axis after the turn, and whether it now points the other way (x goes to -z on a quarter turn): a contact
        // along it then has its top and bottom swapped, and a turn about it has its angles negated
        const unit = a => turn({x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1]}[a])
        const axis = a => 'xyz'[unit(a).findIndex(v => Math.abs(v) > 0.5)]
        const flips = a => unit(a).some(v => v < -0.5)
        const box = (mn, mx) => { const a = place(mn), b = place(mx); return [a.map((v, i) => Math.min(v, b[i])), a.map((v, i) => Math.max(v, b[i]))] }
        const objs = c.objects.map(pre)
        if (objs.length && q) this.run({op: 'transform', object: objs, angle: q * Math.PI / 2, axis: 'y', pivot: [0, 0, 0]})
        if (objs.length && move.some(v => v)) this.run({op: 'transform', object: objs, move})
        this.objects.push(...objs)
        for (const [slot, names] of c.slots) { if (!this.slots.has(slot)) this.slots.set(slot, []); this.slots.get(slot).push(...names.map(pre)) }
        for (const [n, a] of c.smooth) this.smooth.set(pre(n), a)
        for (const n of c.separate) this.separate.add(pre(n))
        for (const [k, p] of c.attached ?? []) (this.attached ??= new Map()).set(pre(k), pre(p))
        const ch = c.checks, t = this.checks
        t.closed.push(...ch.closed.map(pre))
        t.contacts.push(...ch.contacts.map(x => flips(x.axis) ? {...x, top: pre(x.bottom), bottom: pre(x.top), axis: axis(x.axis)} : {...x, top: pre(x.top), bottom: pre(x.bottom), axis: axis(x.axis)}))
        t.allowOverlap.push(...ch.allowOverlap.map(x => ({...x, a: pre(x.a), b: pre(x.b)})))
        for (const o of ch.openings ?? []) { const [mn, mx] = box(o.min, o.max); (t.openings ??= []).push({...o, object: pre(o.object), min: mn, max: mx, through: axis(o.through)}) }
        for (const x of ch.sections ?? []) (t.sections ??= []).push({...x, object: pre(x.object), y: x.y + move[1], axis: axis(x.axis)})
        for (const g of ch.gaps ?? []) (t.gaps ??= []).push({...g, names: g.names.map(pre), axis: axis(g.axis)})
        for (const m of ch.motion ?? []) (t.motion ??= []).push({...m, name: pre(m.name), pivot: place(m.pivot),
            ...(m.dir ? {dir: turn(m.dir)} : {axis: axis(m.axis), angles: flips(m.axis) ? m.angles.map(a => -a) : m.angles})})
        for (const d of ch.droppedSlots ?? []) if (!(t.droppedSlots ??= []).some(e => e.slot === d.slot)) t.droppedSlots.push(d)
        return objs
    }

    finish() {
        // shade by angle: curved parts smooth across their segments, real corners stay crisp
        const byAngle = new Map()
        for (const n of this.objects) {
            const a = Math.round(this.smooth.get(n) ?? 30)
            if (!byAngle.has(a)) byAngle.set(a, [])
            byAngle.get(a).push(n)
        }
        for (const [angle, names] of byAngle) this.run({op: 'shade', object: names, mode: 'byAngle', angle})
        for (const [slot, names] of this.slots) {
            const m = {...SLOTS[slot], ...(this.colors?.[slot] ? {color: this.colors[slot]} : {}), ...(this.params.slotColors?.[slot] ? {color: this.params.slotColors[slot]} : {})}
            this.run({op: 'material', object: names, ...m})
        }
        return this
    }
}
