import type {BodyOptions, RAPIER, RapierPhysics} from '@threepipe/rapier'
import {buildShellLattice, DamageLattice, DamageSolverOptions, IntruderShape, ShellLattice, ShellLatticeOptions} from '../lattice'
import type {PartSpec} from '../body'
import {applyContact, CONTACT, damageReadouts, END_FACE, lightObstacleCap} from '../contract'
import {cross3, norm, Q4, rotate, V3} from './math'
import {DEFAULT_HULL_GROUPS, RapierDamageParts} from './RapierDamageParts'

/** The impact {@link RapierDamageBody.handleImpact} reads: `@threepipe/rapier`'s `Impact` fits it. */
export interface DamageImpact {
    collider1: RAPIER.Collider
    collider2: RAPIER.Collider
    /** The pair's impulse in this step (N s). */
    impulse: number
    /** The sum of the pair's contact forces (N), the force on collider2. */
    totalForceVector: V3
}

/** An impact on the hull as the damage measures it ({@link RapierDamageBody.onImpact}). */
export interface HullImpact {
    other: RAPIER.Collider
    /** The impulse on the body in this event (N s), after the cap for light dynamic objects. */
    impulse: number
    /** The closing speed along the impulse (m/s; at most `CONTACT.minClosing` is a push, not a hit). */
    closing: number
    /** The impulse-weighted contact centre (world). */
    point: V3
}

/** Contact data per impact event fed to the lattice (a debug read-out). */
export interface FedImpact {step: number, points: number, impulse: number, accepted: number}

export interface RapierDamageBodyOptions {
    /** The lattice: its build options (`standInBody().lattice`, `bodyLattice(...).lattice`) or a built ShellLattice
     * (one build can be shared by many bodies of the same kind). */
    lattice: ShellLattice | ShellLatticeOptions
    /** Solver options of the damage lattice. */
    solver?: Partial<DamageSolverOptions>
    /**
     * A dynamic body to use: the hull's colliders are added to it, and it stays the caller's
     * ({@link RapierDamageBody.dispose} takes only the hull's colliders off it). Without it, a body is created with
     * `bodyOptions` (default: CCD on, angular damping 0.05) and removed by dispose.
     */
    body?: RAPIER.RigidBody
    bodyOptions?: BodyOptions
    /** The mass of the hull's colliders (kg, default 1200), spread over its cells by their node counts. For a lower
     * centre of mass, give the hull part of the mass and add the rest in {@link onHull} (a ballast). */
    mass?: number
    /** Rapier interaction groups of the hull's colliders (memberships in the high 16 bits, filter in the low 16; default
     * {@link DEFAULT_HULL_GROUPS}: a group of its own, so loose parts can leave it out, colliding with all). */
    groups?: number
    /** Report hull impacts above this impulse per step (N s, default 200). */
    impactThreshold?: number
    friction?: number
    restitution?: number
    /** The hull's grid: cells along the body (default 5) and across it (default 3), overlapping by `overlap` (m). */
    hull?: {slices?: number, across?: number, overlap?: number}
    /** Keep the lattice above the ground under the body (a ray down from the centre of mass each awake step; default
     * true), and the groups the ray hits (default all but the body itself; use the static world's). */
    floor?: boolean
    floorGroups?: number
    /** Panels that can come loose ({@link RapierDamageParts}). */
    parts?: PartSpec[]
    /** Interaction groups of a loose part while it may be inside the hull (default: everything but the hull's groups),
     * and once it is clear of it (default all). */
    partGroups?: number
    partGroupsClear?: number
    /** Called after each hull (re)build, before the next step: set extra mass properties here (a ballast). The first call
     * is from the constructor, before `parts` and the other fields are set: read only `body` and `colliders` there. */
    onHull?: (body: RapierDamageBody) => void
    /** Contact parameters, see `CONTACT` of the core. */
    contact?: Partial<typeof CONTACT>
}

/** A contact point (body frame) and its impulse (N s). */
interface P {p: V3, j: number}

/** A manifold point's weight in a clustered contact pair (see handleImpact): how far it is inside this (m). */
const CLUSTER_TOUCH = 0.01
/** After an impact, the velocity from before it is kept this long (s): the crush runs on after the body stopped. */
const PRE_IMPACT_WINDOW = 0.3

/**
 * A Rapier body with soft damage: the damage lattice in its local frame, fed from its contacts and stepped with the
 * world, and its collider rebuilt from the dented lattice when a crush settles. Built on `@threepipe/rapier`'s
 * {@link RapierPhysics} (any Rapier build: pass the deterministic one for repeatable results across machines).
 *
 * - Collider: convex hulls of the outer lattice nodes in a grid of cells along and across the body (a compound, so a
 *   crushed front is not filled in as one convex hull would). Rebuilt from the dented nodes when the lattice falls
 *   asleep after a hit, not while it crushes.
 * - Impacts: call {@link handleImpact} for every impact event (`physics.onImpact(e => body.handleImpact(e))`, or a
 *   {@link DamageRoster} for several bodies). The contact manifolds of the pair give the impulse, its direction and
 *   the points; the obstacle's shape (box, cylinder or ball from its collider, the other body's hull box for another
 *   damage body, a slab at the contact for other shapes) intrudes into the lattice at the closing speed; the footprint
 *   splat is the fallback (the core's `applyContact`).
 * - Each fixed step (a `beforeStep` hook): the lattice steps, loose parts update, the hull is rebuilt when the crush
 *   settled, and the velocities before the step are kept for the next step's closing speeds.
 *
 * Frame: the lattice's (+z forward, +y up, the origin on the ground under the middle of the car), the body's local
 * frame.
 */
export class RapierDamageBody {
    readonly lattice: ShellLattice
    damage: DamageLattice
    readonly body: RAPIER.RigidBody
    /** The hull's colliders (rebuilt when a crush settles). */
    colliders: RAPIER.Collider[] = []
    /** Bumped each time the lattice moved (re-skin the meshes when it changes). */
    version = 0
    readonly fed: FedImpact[] = []
    /** Loose panels (hinges, mounts), if any. */
    readonly parts: RapierDamageParts
    /** Use the obstacle's shape as an intruder (else only the footprint splat). */
    intruders = true
    /** Told of every impact on the hull with an impulse, whether it dents or not (hit feedback, sounds). */
    onImpact: ((e: HullImpact) => void) | null = null
    /**
     * Whether a dynamic collider's body is held by load-limited joints that give no momentum back (a guard rail piece
     * on its posts): the impulse the solver applied is then the body's real momentum change, so its own mass does not
     * cap it, and its hit adds up over its pieces and steps as one obstacle with the returned key. Null: not held.
     */
    heldBy: ((collider: RAPIER.Collider) => number | null) | null = null
    /**
     * The other damage body a rigid body is, if any (a {@link DamageRoster} sets it). Another car is an obstacle that
     * moves: the closing speed needs its velocity before the step, and it intrudes as one obstacle (its hull's box),
     * keyed by the car, not by the hull cell that touched.
     */
    carOf: ((body: RAPIER.RigidBody) => RapierDamageBody | null) | null = null
    /** The body's velocity before the latest impact (what a torn-off panel carries on with). */
    preImpactVelocity: V3 = {x: 0, y: 0, z: 0}
    /** Where the contact parameters come from (the core's defaults, with the options' overrides). */
    readonly contact: typeof CONTACT

    private readonly _stepHook: () => void
    private readonly _ownsBody: boolean
    private readonly _o: RapierDamageBodyOptions
    private _vCar: V3 = {x: 0, y: 0, z: 0}
    private _hullBox: {center: V3, half: V3} = {center: {x: 0, y: 0, z: 0}, half: {x: 0, y: 0, z: 0}}
    private _lastImpactStep = -100
    private readonly _tracked: {body: RAPIER.RigidBody, v: V3}[] = []
    private readonly _preImpactSteps: number

    constructor(readonly physics: RapierPhysics, readonly options: RapierDamageBodyOptions) {
        this._o = options
        const L = options.lattice
        this.lattice = (L as ShellLattice).restPos ? L as ShellLattice : buildShellLattice(L as ShellLatticeOptions)
        this.damage = new DamageLattice(this.lattice, options.solver)
        this.contact = {...CONTACT, ...options.contact}
        this._preImpactSteps = Math.round(PRE_IMPACT_WINDOW / physics.dt)
        this._ownsBody = !options.body
        this.body = options.body ?? physics.createBody(options.bodyOptions ?? {ccd: true, angularDamping: 0.05})
        this._rebuildHull(this.lattice.restPos)
        this.parts = new RapierDamageParts(this, options.parts ?? [])
        // after each fixed step's event drain (the impacts were fed then), before the next step
        this._stepHook = () => {
            const wasAwake = !this.damage.asleep
            if (wasAwake) this._updateFloor()
            if (this.damage.step(this.physics.dt)) { this.version++; this.parts.update() }
            // the crush settled: the collider takes the dented shape (else loose panels rest on, and later hits meet,
            // the undamaged hull: a torn-off hood floated over a crushed front)
            if (wasAwake && this.damage.asleep) this._rebuildHull(this.damage.positions)
            this.parts.tick()
            const v = this.body.linvel(); this._vCar = {x: v.x, y: v.y, z: v.z}
            // remember the speed before an impact for a while after it (the crush runs on after the car has stopped)
            if (this.physics.steps - this._lastImpactStep > this._preImpactSteps) this.preImpactVelocity = this._vCar
            for (const t of this._tracked) { const b = t.body.linvel(); t.v = {x: b.x, y: b.y, z: b.z} }
        }
        physics.beforeStep.push(this._stepHook)
    }

    /** The body's velocity before the current step (another body's closing speed against this one). */
    get velocityBefore(): Readonly<V3> { return this._vCar }
    /** The hull's bounds in the body's frame (as the hull was last built: dented once a crush settles). */
    get hullBox(): Readonly<{center: V3, half: V3}> { return this._hullBox }
    /** The physics step count when the body last took an impact (its hull or a panel; -100: none since the reset). */
    get lastImpactStep() { return this._lastImpactStep }

    /**
     * A dynamic body driven into this one at a known speed (a crash-test sled, a ram): its velocity before each step
     * gives the closing speed of its contacts, and its impulse is not capped by its own momentum.
     */
    trackObstacle(body: RAPIER.RigidBody) {
        if (this._tracked.some(t => t.body === body)) return
        const v = body.linvel()
        this._tracked.push({body, v: {x: v.x, y: v.y, z: v.z}})
    }

    untrackObstacle(body: RAPIER.RigidBody) {
        const i = this._tracked.findIndex(t => t.body === body)
        if (i >= 0) this._tracked.splice(i, 1)
    }

    /** The ground under the body for the lattice (DamageLattice.floor): a ray straight down from the centre of mass, its
     * hit point and normal in the body's frame; none if nothing is below. */
    private _updateFloor() {
        if (this._o.floor === false) { this.damage.floor = null; return }
        const R = this.physics.R, c = this.body.worldCom(), t = this.body.translation(), q = this.body.rotation()
        const hit = this.physics.world.castRayAndGetNormal(new R.Ray({x: c.x, y: c.y, z: c.z}, {x: 0, y: -1, z: 0}), 4, true,
            R.QueryFilterFlags.EXCLUDE_SENSORS, this._o.floorGroups, undefined, this.body)
        if (!hit) { this.damage.floor = null; return }
        const qi = {x: -q.x, y: -q.y, z: -q.z, w: q.w}
        const normal = rotate(qi, {x: hit.normal.x, y: hit.normal.y, z: hit.normal.z})
        const point = rotate(qi, {x: c.x - t.x, y: c.y - hit.timeOfImpact - t.y, z: c.z - t.z})
        this.damage.floor = {normal, offset: normal.x * point.x + normal.y * point.y + normal.z * point.z}
    }

    /** Default hull grid: cells along the body and across it, and their overlap (m). */
    static readonly SLICES = 5
    static readonly ACROSS = 3
    static readonly SLICE_OVERLAP = 0.12

    /**
     * Replaces the body's collider with convex hulls of the outer lattice nodes at `positions`, one per cell of a grid
     * over the body's length and width (nodes picked by their rest position, so a cell follows its own nodes as they
     * are crushed), with masses by node count. Across too: a pole's notch is in the middle of the width, and a
     * full-width slice filled it in.
     */
    private _rebuildHull(positions: ArrayLike<number>) {
        const o = this._o, p = this.physics, R = p.R, rp = this.lattice.restPos, n = this.lattice.numOuter
        let zMin = Infinity, zMax = -Infinity, xMin = Infinity, xMax = -Infinity
        for (let i = 0; i < n; i++) {
            zMin = Math.min(zMin, rp[3 * i + 2]); zMax = Math.max(zMax, rp[3 * i + 2])
            xMin = Math.min(xMin, rp[3 * i]); xMax = Math.max(xMax, rp[3 * i])
        }
        const kz = o.hull?.slices ?? RapierDamageBody.SLICES, kx = o.hull?.across ?? RapierDamageBody.ACROSS
        const wz = (zMax - zMin) / kz, wx = (xMax - xMin) / kx, ov = o.hull?.overlap ?? RapierDamageBody.SLICE_OVERLAP
        const cells: number[][] = Array.from({length: kz * kx}, () => [])
        for (let i = 0; i < n; i++) {
            const z = rp[3 * i + 2], x = rp[3 * i]
            for (let j = 0; j < kz; j++) {
                if (z < zMin + j * wz - ov || z > zMin + (j + 1) * wz + ov) continue
                for (let k = 0; k < kx; k++) {
                    if (x < xMin + k * wx - ov || x > xMin + (k + 1) * wx + ov) continue
                    cells[j * kx + k].push(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2])
                }
            }
        }
        for (const c of this.colliders) p.removeCollider(c, false)
        this.colliders = []
        const lo = {x: Infinity, y: Infinity, z: Infinity}, hi = {x: -Infinity, y: -Infinity, z: -Infinity}
        const total = cells.reduce((m, sl) => m + sl.length, 0)
        const mass = o.mass ?? 1200, groups = o.groups ?? DEFAULT_HULL_GROUPS
        const colliderOptions = {
            friction: o.friction ?? 0.5, restitution: o.restitution ?? 0.05,
            membership: groups >>> 16 & 0xffff, filter: groups & 0xffff, impactThreshold: (o.impactThreshold ?? 200) / p.dt,
        }
        for (const sl of cells) {
            const desc = sl.length >= 12 ? R.ColliderDesc.convexHull(Float32Array.from(sl)) : null
            if (!desc) continue
            this.colliders.push(p.addCollider(desc, {...colliderOptions, mass: mass * sl.length / total}, this.body))
            // the hull's bounds: its shape when it hits another car (the hull's points are in the body's frame)
            for (let i = 0; i < sl.length; i += 3) {
                lo.x = Math.min(lo.x, sl[i]); lo.y = Math.min(lo.y, sl[i + 1]); lo.z = Math.min(lo.z, sl[i + 2])
                hi.x = Math.max(hi.x, sl[i]); hi.y = Math.max(hi.y, sl[i + 1]); hi.z = Math.max(hi.z, sl[i + 2])
            }
        }
        if (this.colliders.length) this._hullBox = {center: {x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2, z: (lo.z + hi.z) / 2}, half: {x: (hi.x - lo.x) / 2, y: (hi.y - lo.y) / 2, z: (hi.z - lo.z) / 2}}
        o.onHull?.(this)
    }

    /** Whether a collider handle is one of the hull's. */
    isHullCollider(handle: number) { return this.colliders.some(c => c.handle === handle) }

    /** A fresh, undamaged lattice and hull (a repair, a restart); loose parts back on. The body is not moved. */
    reset() {
        this.parts.reset()
        this.preImpactVelocity = {x: 0, y: 0, z: 0}
        this._lastImpactStep = -100
        this.damage = new DamageLattice(this.lattice, this._o.solver)
        this._rebuildHull(this.lattice.restPos) // the undamaged shape again
        this.version++
        this.fed.length = 0
    }

    /**
     * Stops stepping and removes what it made: the loose parts' bodies, the hull's colliders, and the body unless it was
     * given in the options. Newest first: Rapier reuses a removed arena index last-in first-out, and its results follow
     * the order of its arenas, so a world that goes on (a new body, a replay) gets the same indices for the same
     * creations and replays the same steps.
     */
    dispose() {
        const i = this.physics.beforeStep.indexOf(this._stepHook)
        if (i >= 0) this.physics.beforeStep.splice(i, 1)
        this.parts.dispose()
        this._tracked.length = 0
        for (let k = this.colliders.length - 1; k >= 0; k--) this.physics.removeCollider(this.colliders[k], false)
        this.colliders = []
        if (this._ownsBody) this.physics.removeBody(this.body)
    }

    /** Gameplay read-outs: the deepest dent, the front and rear crush, the key points (see `damageReadouts`). */
    readouts(endFace = END_FACE) { return damageReadouts(this.damage, endFace) }

    /** Feeds an impact event to the lattice if it involves the hull (or a loose part's joint load). Returns true if it
     * did. */
    handleImpact(e: DamageImpact) {
        if (this.parts.recordImpact(e)) return true
        const mine = this.isHullCollider(e.collider1.handle) ? 1 : this.isHullCollider(e.collider2.handle) ? 2 : 0
        if (!mine) return false
        this._lastImpactStep = this.physics.steps
        const other = mine === 1 ? e.collider2 : e.collider1
        // removed since the event was raised (by an earlier impact listener: a prop shattered into debris)
        if (!other.isValid()) return false
        const q = this.body.rotation()
        const qi = {x: -q.x, y: -q.y, z: -q.z, w: q.w}
        const points: P[] = []
        let n: V3 = {x: 0, y: 0, z: 0}
        // this event's pair only: each cell of the compound touching the obstacle raises its own event (looping over
        // all cells here would count a hit once per cell); same-obstacle events within a hit add up in the intruder
        const mineC = mine === 1 ? e.collider1 : e.collider2
        // Rapier 0.21 clusters the manifolds of a pair that has several (a triangle mesh: one per triangle) before the
        // solver, and the impulses stay in the clusters, which rapier.js doesn't expose: the pair's manifolds keep their
        // points with zero impulse. Then the total comes from the event (the clusters' sum) and is spread over the
        // manifold points by how deep each one is
        const raw: (P & {nw: V3})[] = []
        this.physics.world.contactPair(mineC, other, (m, flipped) => {
            // the normal points from the manifold's collider1 to collider2; we want it pointing out of the body
            const mn = m.normal()
            const s = flipped ? -1 : 1
            const nw = {x: mn.x * s, y: mn.y * s, z: mn.z * s}
            for (let i = 0; i < m.numContacts(); i++) {
                const lp = flipped ? m.localContactPoint2(i) : m.localContactPoint1(i)
                if (!lp) continue
                const p = {x: lp.x, y: lp.y, z: lp.z}
                const j = m.contactImpulse(i)
                if (j > 0) {
                    points.push({p, j})
                    n = {x: n.x + nw.x * j, y: n.y + nw.y * j, z: n.z + nw.z * j}
                } else raw.push({p, j: Math.max(0, CLUSTER_TOUCH - m.contactDist(i)), nw})
            }
        })
        if (!points.length && raw.length && e.impulse > 0) {
            let wsum = raw.reduce((s, p) => s + p.j, 0)
            if (!(wsum > 0)) { for (const p of raw) p.j = 1; wsum = raw.length }
            for (const r of raw) {
                if (!(r.j > 0)) continue
                const j = e.impulse * r.j / wsum
                points.push({p: r.p, j})
                n = {x: n.x + r.nw.x * j, y: n.y + r.nw.y * j, z: n.z + r.nw.z * j}
            }
        }
        let total = points.reduce((s, p) => s + p.j, 0)
        if (!(total > 0)) return true
        // a light dynamic object can't deliver more than its own momentum (about 2 m v for a bounce), whatever the
        // solver applied in this step (a breakable rigid joint stops the body for a step before it breaks and gives the
        // momentum back): props dent the car little, walls and posts fully. A body held by load-limited joints that
        // give nothing back (a guard rail on its posts) delivers what the solver applied: its joints pass the load on,
        // its own mass is no bound; so does a tracked obstacle
        const ob0 = other.parent()
        const held = this.heldBy?.(other) ?? null
        // another damage body: it takes its own side of this contact pair (the roster gives it the same event)
        const otherCar = ob0 && this.carOf ? this.carOf(ob0) : null
        const tracked = ob0 && this._tracked.length ? this._tracked.find(t => t.body.handle === ob0.handle) ?? null : null
        if (ob0 && ob0.isDynamic() && !tracked && held === null) {
            const vc = this._vCar, vo = otherCar ? otherCar.velocityBefore : ob0.linvel()
            const rel = Math.hypot(vc.x - vo.x, vc.y - vo.y, vc.z - vo.z)
            const cap = lightObstacleCap(ob0.mass(), rel)
            if (total > cap) { const k = cap / total; for (const p of points) p.j *= k; total = cap }
        }
        // the impulse on the body pushes into it: minus the outward normal, in the body's frame
        const nl = rotate(qi, n), nlen = Math.hypot(nl.x, nl.y, nl.z) || 1
        const dir = {x: -nl.x / nlen, y: -nl.y / nlen, z: -nl.z / nlen}
        // impulse-weighted contact centre (body frame)
        const c = points.reduce((a, p) => ({x: a.x + p.p.x * p.j / total, y: a.y + p.p.y * p.j / total, z: a.z + p.p.z * p.j / total}), {x: 0, y: 0, z: 0})
        // the closing speed along the impulse, from the other body's velocity before the step (the world is at rest; a
        // dynamic prop counts as at rest: light, and capped above)
        const vOther = tracked ? tracked.v : otherCar ? otherCar.velocityBefore : {x: 0, y: 0, z: 0}
        const vRel = rotate(qi, {x: this._vCar.x - vOther.x, y: this._vCar.y - vOther.y, z: this._vCar.z - vOther.z})
        // the obstacle moves into the body at minus the body's relative velocity, along dir
        const closing = -(vRel.x * dir.x + vRel.y * dir.y + vRel.z * dir.z)
        if (this.onImpact) {
            const t = this.body.translation(), cw = rotate(q, c)
            this.onImpact({other, impulse: total, closing, point: {x: t.x + cw.x, y: t.y + cw.y, z: t.z + cw.z}})
        }
        // the obstacle's key: a rail run, another car (its first collider: one key for all its cells), or the collider.
        // Both of the first come in parts that add up (`spread`): a rail run's hit over its pieces and steps, a car's
        // over its hull cells, each cell pair its own event (a car coming down on a roof touched it with three cells in
        // one step, 400-700 N s each, none past the deadband alone)
        const key = held ?? (otherCar?.colliders.length ? otherCar.colliders[0].handle : other.handle)
        let t: V3 | null = null
        const result = applyContact(this.damage, {
            impulse: {x: dir.x * total, y: dir.y * total, z: dir.z * total},
            closing,
            shape: this.intruders ? () => this._shapeInCarFrame(other, qi, c, dir, otherCar) : undefined,
            key,
            spread: held !== null || otherCar !== null,
            points: points.map(p => p.p),
            weights: points.map(p => p.j),
            // the obstacle's footprint on the body: the distance from a node to the other collider
            distance: local => {
                if (!t) t = this.body.translation()
                const r = rotate(q, local), world = {x: t.x + r.x, y: t.y + r.y, z: t.z + r.z}
                const pr = other.projectPoint(world, true)
                if (!pr) return null
                return pr.isInside ? 0 : Math.hypot(pr.point.x - world.x, pr.point.y - world.y, pr.point.z - world.z)
            },
        }, this.contact)
        // a contact that is not closing (a block resting against the car, both sliding) is a push, not a hit
        if (result.kind !== 'push') this.fed.push({step: this.physics.steps, points: points.length, impulse: total, accepted: result.accepted})
        return true
    }

    /** The other collider's shape in the body's frame, or a slab at the contact for shapes without a closed form. */
    private _shapeInCarFrame(other: RAPIER.Collider, qi: Q4, contact: V3, dir: V3, otherCar: RapierDamageBody | null = null): IntruderShape {
        const t = this.body.translation(), ot = other.translation(), oq = other.rotation()
        const center = rotate(qi, {x: ot.x - t.x, y: ot.y - t.y, z: ot.z - t.z})
        const axis = (v: V3) => rotate(qi, rotate(oq, v))
        // another car (its hull cells are convex hulls, no closed form): the box of its hull, posed with that car (the
        // cells' colliders sit at the body's origin)
        if (otherCar) {
            const hb = otherCar.hullBox, cw = rotate(oq, hb.center)
            return {kind: 'box', center: rotate(qi, {x: ot.x + cw.x - t.x, y: ot.y + cw.y - t.y, z: ot.z + cw.z - t.z}),
                axes: [axis({x: 1, y: 0, z: 0}), axis({x: 0, y: 1, z: 0}), axis({x: 0, y: 0, z: 1})], half: {...hb.half}}
        }
        const T = this.physics.R.ShapeType
        switch (other.shapeType()) {
        case T.Cuboid: {
            const h = other.halfExtents()
            if (!h) break
            return {kind: 'box', center, axes: [axis({x: 1, y: 0, z: 0}), axis({x: 0, y: 1, z: 0}), axis({x: 0, y: 0, z: 1})], half: {x: h.x, y: h.y, z: h.z}}
        }
        case T.Cylinder: return {kind: 'cylinder', center, axis: axis({x: 0, y: 1, z: 0}), halfHeight: other.halfHeight(), radius: other.radius()}
        case T.Ball: return {kind: 'ball', center, radius: other.radius()}
        default: break
        }
        // no closed form (triangle meshes): a slab, 3 m wide and 1 m deep, with its face at the contact. An infinite
        // plane is right for a flat floor but cut the full width of the car at a wall's corner
        const nn = dir, t1 = Math.abs(nn.y) < 0.9 ? norm(cross3(nn, {x: 0, y: 1, z: 0})) : norm(cross3(nn, {x: 1, y: 0, z: 0}))
        const t2 = cross3(nn, t1)
        return {kind: 'box', center: {x: contact.x - nn.x, y: contact.y - nn.y, z: contact.z - nn.z}, axes: [t1, t2, nn], half: {x: 1.5, y: 1.5, z: 1}}
    }
}
