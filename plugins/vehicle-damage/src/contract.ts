import type {DamageLattice, IntruderShape, XYZ} from './lattice'

/**
 * The contract between a physics engine and the damage lattice. An adapter (`@threepipe/vehicle-damage/rapier`, or your
 * own for another engine) does, every fixed physics step:
 *
 * A crush (the body hits something that stops it: the static world, a held rail, another damage body, a heavy or
 * driven body), closing faster than `crushSpeed`, anywhere but on the body's underside (`floorCone`):
 * - from the step the body would first touch it, the body's own collider does not collide with it (a contact filter);
 *   instead the obstacle's shape, in the body's frame where it really is, is pressed into the lattice
 *   (`DamageLattice.pressObstacle`, with its pose before the step and now: the body's motion into it is swept through
 *   the lattice's substeps);
 * - after the lattice step, the obstacle's reaction (`DamageLattice.obstacleReaction`: the impulse of the pushes and its
 *   moment) is applied to the body, and its opposite to the obstacle if it moves. The body decelerates through its
 *   crush by the structure's resistance, and an off-centre hit turns it;
 * - when the closing speed at the contact is about zero (`crushEnd`), or the crush is at its limit (a pushed node near
 *   `maxDisplacement`, or a hardpoint reached: then the closing speed is removed as by a rigid contact, so nothing
 *   tunnels), the crush ends: the collider is rebuilt from the dented nodes and its contact with the obstacle turned on
 *   again where it is clear of it (within `restSlop`). The dented nose rests against the obstacle; the lattice keeps
 *   the obstacle pressed (not crushing) for the rebound and where the rebuilt collider still overlaps it (a pole's
 *   notch, which a convex cell fills in).
 *
 * A rigid impact (a light dynamic obstacle, which the collider's contact knocks away): for each contact of the body
 * in the step,
 * - the impulse on the body (N s), in the body's frame, pointing into it: the solver's contact impulses of the step,
 *   summed (impulses, not forces: a force event's force times the step);
 * - the contact points (body frame) with their share of the impulse;
 * - the closing speed along the impulse (m/s), from the other body's velocity *before* the step (after the step the
 *   hit has already changed it);
 * - the other body's shape in the body's frame ({@link IntruderShape}), and a key for it (one per obstacle);
 * - the impulse capped by the momentum the obstacle can deliver ({@link lightObstacleCap}).
 *
 * Then `damage.step(dt)` with the fixed step, after the contacts of the step were fed.
 *
 * Out: the deformed nodes (`damage.positions`), the read-outs ({@link damageReadouts}), and `damage.asleep`: when it
 * turns true after a hit the lattice has settled, and the body's collider should be rebuilt from the dented nodes (not
 * while it crushes: a collider changing every step pushes back on what it hits).
 *
 * {@link applyContact} is the engine-independent part of a rigid impact: the push gate, the intruder, and the
 * footprint splat when the shape reaches no node.
 */

/** Contact parameters: the crush (see the module notes) and the rigid impact ({@link applyContact}). */
export const CONTACT = {
    /**
     * A contact with an obstacle that stops the body, closing faster than this (m/s), is a crush (see the module
     * notes); slower, the collider's rigid contact takes it and nothing dents. 1.1 m/s (4 km/h) is the bumper
     * standards' no-damage impact (ECE R42 4 km/h, US Part 581 2.5 mph), and about the old rigid impact's deadband
     * (600 N s over a 0.45 transfer share stops a 1200 kg body from 1.1 m/s).
     */
    crushSpeed: 1.1,
    /** A crush ends when the closing speed at the contact falls to this (m/s): the body has stopped against it. */
    crushEnd: 0.1,
    /** A crush is at its limit when a pushed node would come within this (m) of the lattice's `maxDisplacement` in the
     * next step. */
    limitMargin: 0.02,
    /** After a crush, a rebuilt collider cell gets its contact with the obstacle back when it is no deeper inside it than
     * this (m); deeper (a convex cell filling in a pole's notch) the lattice keeps carrying that contact. The rigid
     * contact pushes such an overlap out at its own rate, a jolt above a few millimetres. */
    restSlop: 0.005,
    /**
     * A contact on the body's underside is not a crush: its normal (into the body) within this angle (degrees) of the
     * body's up axis. The floor lands or rests on the ground, its bumper scrapes a ramp: the suspension and the stiff floor
     * pan take that, not a crumple zone (a hull touching the ground at 2-4 m/s off a jump crushed the floor 8-10 cm and
     * lost most of its speed as a wall crash would). Such a contact with an obstacle that would crush stays rigid and does
     * not dent (as the rigid impact path, with the ground as its intruder, a Rapier contact kick of 1.5 kN s on a car at
     * rest on its floor dented it 24 cm). A car on its roof or side meets the ground off this cone: a crush.
     */
    floorCone: 45,
    /** A dynamic body is an obstacle that crushes when its mass is at least this share of the damage body's (a quarter
     * of the energy of a wall hit at the same speed, for 0.3: m M / (m + M) = 0.23 M); lighter (a cone, a crate, a
     * barrel), the collider's contact knocks it away and it dents by the rigid impact (`lightObstacleCap`). */
    heavyShare: 0.3,
    /** A contact closing at or under this speed (m/s) is a push (a body resting against the car), not a hit. */
    minClosing: 0.2,
    /** Outer nodes within this distance (m) of the obstacle form its footprint on the body (the splat fallback). */
    footprintReach: 0.15,
    /** Gaussian radius (m) of each footprint node's splat. */
    splatRadius: 0.2,
}

/** One rigid contact of a body in a fixed step, in the body's frame (see the module notes). */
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
    /** The obstacle gives way and spreads its hit over many steps (a guard rail on its posts): see
     * `DamageLattice.addIntruder`. */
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
 * Feeds one rigid contact to the lattice: a push is ignored; else the obstacle's shape intrudes into the lattice at the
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
