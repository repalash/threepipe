import type {DamageLattice, IntruderShape, XYZ} from './lattice'

/**
 * The contract between a physics engine and the damage lattice. An adapter (`@threepipe/soft-damage/rapier`, or your
 * own for another engine) does, every fixed physics step:
 *
 * In, for each contact of the body with something else in the step:
 * - the impulse on the body (N s), in the body's frame, pointing into it: the solver's contact impulses of the step,
 *   summed (impulses, not forces: a force event's force times the step);
 * - the contact points (body frame) with their share of the impulse;
 * - the closing speed along the impulse (m/s), from the other body's velocity *before* the step (after the step the
 *   hit has already changed it; the world's static parts are at rest);
 * - the other body's shape in the body's frame ({@link IntruderShape}), and a key for it: one key per obstacle (one
 *   per other car, not one per collider of its compound hull, or one hit is split into several, each below the
 *   deadband);
 * - a light dynamic obstacle's impulse capped by the momentum it can deliver ({@link lightObstacleCap}).
 *
 * Then `damage.step(dt)` with the fixed step, after the contacts of the step were fed.
 *
 * Out: the deformed nodes (`damage.positions`), the read-outs ({@link damageReadouts}), and `damage.asleep`: when it
 * turns true after a hit the crush has settled, and the body's collider should be rebuilt from the dented nodes (not
 * while it crushes: a collider changing every step pushes back on what it hits).
 *
 * {@link applyContact} is the engine-independent part of the "in" side: the push gate, the intruder, and the footprint
 * splat when the shape reaches no node.
 */

/** Defaults of {@link applyContact}. */
export const CONTACT = {
    /** A contact closing at or under this speed (m/s) is a push (a body resting against the car), not a hit. */
    minClosing: 0.2,
    /** Outer nodes within this distance (m) of the obstacle form its footprint on the body (the splat fallback). */
    footprintReach: 0.15,
    /** Gaussian radius (m) of each footprint node's splat. */
    splatRadius: 0.2,
}

/** One contact of a body in a fixed step, in the body's frame (see the module notes). */
export interface DamageContact {
    /** The impulse on the body (N s, body frame), pointing into it. */
    impulse: XYZ
    /** The closing speed along the impulse (m/s), from the other body's velocity before the step. */
    closing: number
    /**
     * The other body's shape in the body's frame, made on demand (it is not needed for a push). Undefined: no
     * intruder, the impulse is splatted over the footprint (and pushes are not gated).
     */
    shape?: () => IntruderShape
    /** The obstacle (one per other body); contacts with the same key within a hit add up. Default 0. */
    key?: number
    /** The obstacle gives way and spreads its hit over many steps (a guard rail on its posts, another car's cells). */
    spread?: boolean
    /** The contact points (body frame) and their impulses: the footprint when no node is near the obstacle. */
    points: XYZ[]
    weights: ArrayLike<number>
    /**
     * The distance (m) from an outer node (body frame, its current position) to the obstacle's surface, 0 inside; null
     * when it can't be measured. Undefined: the footprint is the contact points.
     */
    distance?: (node: XYZ) => number | null
}

/** What {@link applyContact} did: 'push' (ignored), 'intruder' (accepted 1) or 'patch' (accepted: the footprint
 * points, 0 when the impulse was under the deadband). */
export interface ContactResult {
    kind: 'push' | 'intruder' | 'patch'
    accepted: number
}

/**
 * Feeds one contact to the lattice: a push is ignored; else the obstacle's shape intrudes into the lattice at the
 * closing speed (`DamageLattice.addIntruder`), and if it reaches no node (or there is no shape), the impulse is
 * splatted over the obstacle's footprint on the body: the outer nodes within `footprintReach` of it, weighted by
 * closeness, or the contact points when no node is that close (`DamageLattice.applyImpactPatch`).
 */
export function applyContact(damage: DamageLattice, c: DamageContact, o: typeof CONTACT = CONTACT): ContactResult {
    const intruders = c.shape !== undefined
    if (intruders && c.closing <= o.minClosing) return {kind: 'push', accepted: 0}
    const shape = c.shape ? c.shape() : null
    if (shape && c.closing > o.minClosing && damage.addIntruder(shape, c.impulse, c.closing, c.key ?? 0, c.spread ?? false)) return {kind: 'intruder', accepted: 1}
    const pos = damage.positions, n = damage.lattice.numOuter, reach = o.footprintReach
    const fp: XYZ[] = [], fw: number[] = []
    if (c.distance) for (let i = 0; i < n; i++) {
        const local = {x: pos[3 * i], y: pos[3 * i + 1], z: pos[3 * i + 2]}
        const d = c.distance(local)
        if (d === null || d >= reach) continue
        fp.push(local); fw.push((1 - d / reach) ** 2)
    }
    // no node near it (a glancing contact at an edge): the contact points themselves
    if (!fp.length) for (let k = 0; k < c.points.length; k++) { fp.push(c.points[k]); fw.push(c.weights[k]) }
    return {kind: 'patch', accepted: damage.applyImpactPatch(fp, fw, c.impulse, o.splatRadius) ? fp.length : 0}
}

/**
 * The most impulse a light dynamic obstacle can deliver: about twice its own momentum at the relative speed (a
 * bounce). The solver can apply more in one step (a breakable joint holding it for a step), which would dent a car
 * on a traffic cone like on a wall.
 */
export function lightObstacleCap(mass: number, relativeSpeed: number) {
    return 2 * mass * relativeSpeed
}

/** Depth of the end faces for the crush read-outs (m): the outer nodes this close to the front or rear end at rest. */
export const END_FACE = 0.15

/** Gameplay read-outs of a lattice, see {@link damageReadouts}. */
export interface DamageReadouts {
    /** The largest node displacement (m): the deepest dent. */
    dent: number
    /** Front and rear shortening (m): the mean movement along the car of the outer nodes on the end faces. */
    frontCrush: number
    rearCrush: number
    /** Each key point's displacement (m), see `DamageLattice.keyDisplacement`. */
    keys: Record<string, number>
    asleep: boolean
}

/**
 * The read-outs: the deepest dent, the front and rear crush (crash-test crush: the outer nodes within `endFace` of
 * each end at rest, so it works for any car length), the key points, and whether it is asleep.
 */
export function damageReadouts(damage: DamageLattice, endFace = END_FACE): DamageReadouts {
    let dent = 0
    for (let i = 0; i < damage.numNodes; i++) dent = Math.max(dent, damage.displacement(i))
    const lat = damage.lattice, rp = lat.restPos, p = damage.positions
    let zf = -Infinity, zr = Infinity
    for (let i = 0; i < lat.numOuter; i++) { zf = Math.max(zf, rp[3 * i + 2]); zr = Math.min(zr, rp[3 * i + 2]) }
    let fs = 0, fn = 0, rs = 0, rn = 0
    for (let i = 0; i < lat.numOuter; i++) {
        if (rp[3 * i + 2] > zf - endFace) { fs += rp[3 * i + 2] - p[3 * i + 2]; fn++ }
        if (rp[3 * i + 2] < zr + endFace) { rs += p[3 * i + 2] - rp[3 * i + 2]; rn++ }
    }
    return {dent, frontCrush: fn ? fs / fn : 0, rearCrush: rn ? rs / rn : 0, keys: damage.keyDisplacements(), asleep: damage.asleep}
}

/** The mean displacement (m) of the outer nodes within `radius` (at rest) of a point: how crushed a region is (a
 * latch, a mount). 0 when no node is that close. */
export function regionDisplacement(damage: DamageLattice, p: XYZ, radius: number) {
    const lat = damage.lattice, rp = lat.restPos, pos = damage.positions, r2 = radius * radius
    let s = 0, n = 0
    for (let i = 0; i < lat.numOuter; i++) {
        const dx = rp[3 * i] - p.x, dy = rp[3 * i + 1] - p.y, dz = rp[3 * i + 2] - p.z
        if (dx * dx + dy * dy + dz * dz > r2) continue
        s += Math.hypot(pos[3 * i] - rp[3 * i], pos[3 * i + 1] - rp[3 * i + 1], pos[3 * i + 2] - rp[3 * i + 2]); n++
    }
    return n ? s / n : 0
}
