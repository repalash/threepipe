import type {DamageLattice, IntruderShape} from './lattice'
import {applyContact, CONTACT, lightObstacleCap} from './contract'
import {add3, conj, cross3, len3, norm, Q4, rotate, scale3, sub3, V3, v3} from './math'

/**
 * A damage body's rigid impacts, engine-neutral: the contacts of a step with each obstacle added up (the hull's cells
 * and a compound obstacle's colliders each report their own share), then fed to the lattice once per obstacle through
 * the contract's {@link applyContact}: capped by the momentum a light dynamic body can deliver, the closing speed from
 * the motions before the step, the obstacle's shape as the intruder, its footprint on the body when the shape reaches no
 * node. An adapter adds each contact of the step ({@link RigidImpacts.add}) and applies them after the step
 * ({@link RigidImpacts.apply}), before the lattice's step.
 *
 * `C` is the engine's collider, `B` its rigid body.
 */

/** A body's motion: linear and angular velocity, and its centre of mass (world). */
export interface Motion {v: V3, w: V3, com: V3}

/** The velocity of the point at `p` (world) moving with the body: v + w x (p - com). */
export const pointVelocity = (m: Motion, p: V3): V3 => add3(m.v, cross3(m.w, sub3(p, m.com)))

/** A collider's shape when it has a closed form, in its own frame: a box (half extents), a cylinder along its local y,
 * or a ball. */
export type DamagePrimitive =
    | {kind: 'box', half: V3}
    | {kind: 'cylinder', halfHeight: number, radius: number}
    | {kind: 'ball', radius: number}

/**
 * What a damage body needs from a physics engine for its rigid impacts (and what the crush's {@link DamageEngine}
 * builds on). `C` is the engine's collider, `B` its rigid body. Vectors and quaternions are plain objects, new on each
 * call; the world frame is the engine's.
 */
export interface DamageBodyEngine<C, B> {
    /** The fixed steps done so far. */
    readonly steps: number
    /** A collider's id: unique among the world's colliders now. */
    colliderId(c: C): number
    /** A body's id: unique among the world's bodies now. */
    bodyId(b: B): number
    /** Whether a body moves under impulses (not fixed, not kinematic). */
    isDynamic(b: B): boolean
    mass(b: B): number
    /** The velocity of the body's point at `p` (world). */
    velocityAtPoint(b: B, p: V3): V3
    /** Whether a collider is still in the world. */
    colliderValid(c: C): boolean
    /** The collider's body (null: a collider without one, part of the fixed world). */
    parent(c: C): B | null
    colliderTranslation(c: C): V3
    colliderRotation(c: C): Q4
    /** Its shape in its own frame, null when it has no closed form (a triangle mesh, a convex hull). */
    primitive(c: C): DamagePrimitive | null
    /** The distance (m) from a world point to the collider's surface, 0 inside; null when it can't be measured. */
    pointDistance(c: C, p: V3): number | null
}

/** Contact data per impact event or crush step fed to the lattice (a debug read-out, see RapierDamageBody.fed). */
export interface FedImpact {step: number, points: number, impulse: number, accepted: number}

/** An obstacle's shape in its collider's frame (a box: a cuboid, or a slab for shapes without a closed form). */
export type ColliderShape =
    | {kind: 'box', center: V3, axes: [V3, V3, V3], half: V3, slab?: boolean}
    | {kind: 'cylinder', halfHeight: number, radius: number}
    | {kind: 'ball', radius: number}

/** The obstacle's shape in its collider's frame. A shape without a closed form (a triangle mesh, a convex hull) is a
 * slab 3 m wide and 1 m deep with its face at the contact `point`, across `normal` (world, towards it). */
export function localShape<C, B>(E: DamageBodyEngine<C, B>, co: C, point: V3, normal: V3): ColliderShape {
    const s = E.primitive(co)
    if (s) switch (s.kind) {
    case 'box': return {kind: 'box', center: {x: 0, y: 0, z: 0}, axes: [{x: 1, y: 0, z: 0}, {x: 0, y: 1, z: 0}, {x: 0, y: 0, z: 1}], half: v3(s.half)}
    case 'cylinder': return {kind: 'cylinder', halfHeight: s.halfHeight, radius: s.radius}
    case 'ball': return {kind: 'ball', radius: s.radius}
    default: break
    }
    // an infinite plane is right for a flat floor but cut the full width of the car at a wall's corner
    const nn = norm(normal), t1 = Math.abs(nn.y) < 0.9 ? norm(cross3(nn, {x: 0, y: 1, z: 0})) : norm(cross3(nn, {x: 1, y: 0, z: 0}))
    const t2 = cross3(nn, t1), ot = E.colliderTranslation(co), oqi = conj(E.colliderRotation(co))
    return {kind: 'box', center: rotate(oqi, sub3(add3(point, nn), v3(ot))), axes: [rotate(oqi, t1), rotate(oqi, t2), rotate(oqi, nn)], half: {x: 1.5, y: 1.5, z: 1}, slab: true}
}

/** A shape in a collider's frame, posed with the collider, in a frame at `t`, `q` (world: the lattice's frame now). */
export function shapeInFrame<C, B>(E: DamageBodyEngine<C, B>, t: V3, q: Q4, L: ColliderShape, co: C): IntruderShape {
    const qi = conj(q), ot = v3(E.colliderTranslation(co)), oq = E.colliderRotation(co)
    const ax = (a: V3) => rotate(qi, rotate(oq, a))
    switch (L.kind) {
    case 'box': return {kind: 'box', center: rotate(qi, sub3(add3(ot, rotate(oq, L.center)), t)), axes: [ax(L.axes[0]), ax(L.axes[1]), ax(L.axes[2])], half: {...L.half}}
    case 'cylinder': return {kind: 'cylinder', center: rotate(qi, sub3(ot, t)), axis: ax({x: 0, y: 1, z: 0}), halfHeight: L.halfHeight, radius: L.radius}
    case 'ball': return {kind: 'ball', center: rotate(qi, sub3(ot, t)), radius: L.radius}
    }
}

/** A contact point (lattice frame) and its impulse (N s). */
export interface ImpactPoint {p: V3, j: number}

/** The impact event a damage body sends for a rigid impact (see RapierDamageBody's `impact`). */
export interface RigidImpactEvent<C> {type: 'impact', kind: 'rigid', other: C, impulse: number, closing: number, point: V3}

/** The damage body the rigid impacts belong to. */
export interface RigidImpactsOwner<C> {
    readonly damage: DamageLattice
    /** A rigid impact uses the obstacle's shape as an intruder (else only the footprint splat). */
    readonly intruders: boolean
    /** A dynamic collider's body held by load-limited joints, as the key of the obstacle it is part of (null: not
     * held): its hit is not capped by its momentum, closes against the world it is held to, and adds up over its pieces
     * and steps (see RapierDamageBody.heldBy). */
    readonly heldBy: ((collider: C) => number | null) | null
}

/** The rigid impacts' settings and the body's state they read (read when used, so a change applies from then on). */
export interface RigidImpactsOptions<C, B> {
    readonly contact: typeof CONTACT
    /** A rigid impact is reported (`impact`) from this impulse (N s; the adapter's from its setting relative to the
     * body's mass). */
    readonly impactThreshold: number
    /** The lattice's frame now (world): where its origin is and how it is turned. */
    frame(): {t: V3, q: Q4}
    /** The body's motion before the step. */
    motionBefore(): Motion
    /** Another body's velocity at `p` (world) before the step; null: not recorded (its velocity now is taken). */
    velocityBefore(body: B, p: V3): V3 | null
    /**
     * An impact only reported (`impact`), not fed to the lattice: an obstacle the body's crush takes (its crush starts
     * before the step), or on an engine without a crush the ground under the body (a non-dynamic obstacle within
     * CONTACT.floorCone of straight down: a landing, as the crush skips the floor). `dir`: the impulse's direction into
     * the body, in the lattice's frame.
     */
    reportOnly(collider: C, dir: V3): boolean
    emit(e: RigidImpactEvent<C>): void
    log(f: FedImpact): void
    /** The body took an impact in this step (over the threshold). */
    impacted(step: number): void
}

/** The rigid impacts of one damage body (see the module notes). */
export class RigidImpacts<C, B> {
    /** The step's contacts by obstacle: its rigid body (`b<id>`: a compound's colliders together), or a collider without
     * one (`c<id>`); with the impulse each of its colliders delivered. */
    private readonly _impacts = new Map<string, {colliders: Map<number, {co: C, j: number}>, points: ImpactPoint[], n: V3}>()

    constructor(readonly engine: DamageBodyEngine<C, B>, readonly owner: RigidImpactsOwner<C>, private readonly _s: RigidImpactsOptions<C, B>) {}

    /** The obstacles with contacts in this step. */
    get size() { return this._impacts.size }

    /**
     * Adds a contact of the step with `other`: its points (lattice frame) with their impulses, and the normal (world, out
     * of the body) summed weighted by them. The step's contacts with one obstacle add up (each cell of the hull touching
     * it raises its own, and each collider of a compound obstacle, each under the deadband on its own): the momentum cap
     * and the deadband apply to their sum, in {@link apply}.
     */
    add(other: C, points: ImpactPoint[], n: V3) {
        const E = this.engine, ob = E.parent(other), key = ob ? 'b' + E.bodyId(ob) : 'c' + E.colliderId(other)
        let acc = this._impacts.get(key)
        if (!acc) this._impacts.set(key, acc = {colliders: new Map(), points: [], n: {x: 0, y: 0, z: 0}})
        const share = points.reduce((s, p) => s + p.j, 0)
        const col = acc.colliders.get(E.colliderId(other))
        if (col) col.j += share; else acc.colliders.set(E.colliderId(other), {co: other, j: share})
        for (const pt of points) acc.points.push(pt)
        acc.n = add3(acc.n, n)
    }

    clear() { this._impacts.clear() }

    /** Applies the step's rigid impacts: one per obstacle, its contacts together. */
    apply() {
        if (!this._impacts.size) return
        const E = this.engine, frame = this._s.frame(), q = frame.q, qi = conj(q)
        for (const {colliders, points, n} of this._impacts.values()) {
            // the obstacle's colliders still there (an earlier listener may have removed some); the one that took most of
            // the impulse stands for it (its class, its shape as the intruder, the lattice's key for the hit)
            const cos = [...colliders.values()].filter(c => E.colliderValid(c.co))
            if (!cos.length) continue
            const other = cos.reduce((a, c) => c.j > a.j ? c : a).co
            let total = points.reduce((s, p) => s + p.j, 0)
            if (!(total > 0)) continue
            const ob = E.parent(other)
            // the impulse on the body pushes into it: minus the outward normal, in the lattice's frame
            const nl = rotate(qi, n), nlen = Math.hypot(nl.x, nl.y, nl.z) || 1
            const dir = {x: -nl.x / nlen, y: -nl.y / nlen, z: -nl.z / nlen}
            // an obstacle that crushes: its crushes start before the step (a contact that reaches the solver closes under
            // crushSpeed, rests against the dented body, or is on the floor: CONTACT.floorCone), so this is only reported;
            // so is the ground under a body on an engine without a crush (see RigidImpactsOptions.reportOnly)
            const crushes = this._s.reportOnly(other, dir)
            // impulse-weighted contact centre (lattice frame) and in the world
            const c = points.reduce((a, p) => ({x: a.x + p.p.x * p.j / total, y: a.y + p.p.y * p.j / total, z: a.z + p.p.z * p.j / total}), {x: 0, y: 0, z: 0})
            const pw = add3(v3(frame.t), rotate(q, c))
            // the relative velocity at the contact, from the motions before the step (spins included): a prop falling
            // onto a parked car closes at its own speed, a bar swung about its middle at its end's (a fixed body has no
            // motion, a kinematic one its own)
            // a body held by joints (see heldBy): against the world it is held to
            const heldKey = ob && !crushes ? this.owner.heldBy?.(other) ?? null : null
            const vOther = !ob || heldKey !== null ? {x: 0, y: 0, z: 0} : this._s.velocityBefore(ob, pw) ?? v3(E.velocityAtPoint(ob, pw))
            const vRelW = sub3(pointVelocity(this._s.motionBefore(), pw), vOther)
            // a light dynamic object can't deliver more than its own momentum (about 2 m v for a bounce), whatever the
            // solver applied in this step (a breakable rigid joint stops the body for a step before it breaks and gives the
            // momentum back): props dent the car little. A body held by joints is not capped: its joints pass the load on
            if (!crushes && ob && E.isDynamic(ob) && heldKey === null) {
                const cap = lightObstacleCap(E.mass(ob), len3(vRelW))
                if (total > cap) { const k = cap / total; for (const p of points) p.j *= k; total = cap }
                // nothing closing at the contact: nothing delivered
                if (!(total > 0)) continue
            }
            const vRel = rotate(qi, vRelW)
            // the obstacle moves into the body at minus the body's relative velocity, along dir
            const closing = -(vRel.x * dir.x + vRel.y * dir.y + vRel.z * dir.z)
            // reported, and remembered as the last impact, above the threshold (the cells report every contact: a hull
            // resting on the ground raises events each step)
            if (total >= this._s.impactThreshold) {
                this._s.impacted(E.steps)
                this._s.emit({type: 'impact', kind: 'rigid', other, impulse: total, closing, point: pw})
            }
            if (crushes) continue
            const result = applyContact(this.owner.damage, {
                impulse: {x: dir.x * total, y: dir.y * total, z: dir.z * total},
                closing,
                // the other collider's shape in the lattice's frame (a slab at the contact for shapes without a closed form)
                shape: this.owner.intruders ? () => shapeInFrame(E, v3(frame.t), q, localShape(E, other, add3(v3(frame.t), rotate(conj(qi), c)), rotate(conj(qi), scale3(dir, -1))), other) : undefined,
                // a held body's hit: its obstacle's (a rail run's pieces as one), adding up over its steps (spread: each
                // under the deadband, the run giving way)
                key: heldKey ?? E.colliderId(other),
                spread: heldKey !== null,
                points: points.map(p => p.p),
                weights: points.map(p => p.j),
                // the obstacle's footprint on the body: the distance from a node to the nearest of its colliders that touched
                distance: local => {
                    const t = frame.t, r = rotate(q, local), world = {x: t.x + r.x, y: t.y + r.y, z: t.z + r.z}
                    let d: number | null = null
                    for (const {co} of cos) {
                        const di = E.pointDistance(co, world)
                        if (di === null) continue
                        if (d === null || di < d) d = di
                    }
                    return d
                },
            }, this._s.contact)
            // a contact that is not closing (a block resting against the car, both sliding) is a push, not a hit
            if (result.kind !== 'push') this._s.log({step: E.steps, points: points.length, impulse: total, accepted: result.accepted})
        }
        this._impacts.clear()
    }
}
