import type {DamageLattice, IntruderShape, ObstacleReaction} from './lattice'
import type {CONTACT} from './contract'
import {hullPlanes} from './hull'
import {add3, conj, cross3, dot3, len3, norm, Q4, rotate, scale3, sub3, V3, v3} from './math'

/**
 * The crush, engine-neutral: a damage body moving on through its crush into an obstacle that stops it (the contract's
 * crush, see contract.ts). It runs on any physics engine that gives it what {@link DamageEngine} lists: the bodies'
 * poses, velocities and mass properties, impulses at points, shape queries against a collider (a cast, closest points,
 * the contact manifold's normal, the colliders in a box), and a contact filter the engine asks before its solver.
 *
 * The adapter builds the body's hull (a compound of convex cells, see {@link DamageCrush.setHull}) and calls, every
 * fixed step:
 * - before the step: {@link DamageCrush.detect} (the obstacles the hull would first touch in it start a crush; the pair
 *   filter drops their contacts from this step), then {@link DamageCrush.reportContacts};
 * - after the step, around the lattice's step: {@link DamageCrush.press} before it, {@link DamageCrush.react} after it
 *   (true: a crush ended, the hull is rebuilt from the dented nodes), then {@link DamageCrush.rest} after a rebuild.
 *
 * `C` is the engine's collider, `B` its rigid body.
 */

/** A body's motion: linear and angular velocity, and its centre of mass (world). */
export interface Motion {v: V3, w: V3, com: V3}

/** A symmetric 3x3 matrix (a body's world inverse inertia). */
export interface SymMat3 {m11: number, m12: number, m13: number, m22: number, m23: number, m33: number}

/** A collider's shape when it has a closed form, in its own frame: a box (half extents), a cylinder along its local y,
 * or a ball. */
export type DamagePrimitive =
    | {kind: 'box', half: V3}
    | {kind: 'cylinder', halfHeight: number, radius: number}
    | {kind: 'ball', radius: number}

/** A swept collider's first contact (see {@link DamageEngine.castCollider}): its time, and the other collider's outward
 * normal and its point there (world, the other collider at its pose before the sweep). */
export interface DamageCastHit {time: number, normal: V3, witness: V3}

/** The closest points of two colliders (world), the normal out of the first, and their distance (negative inside). */
export interface DamageClosestPoints {point1: V3, point2: V3, normal1: V3, distance: number}

/**
 * The contact filter of a crush (see {@link DamageEngine.setContactFilter}): false drops the pair's contact from the
 * coming step. Collider and body ids as {@link DamageEngine.colliderId} and {@link DamageEngine.bodyId} give them
 * (null: a collider without a body).
 */
export type DamagePairFilter = (collider1: number, collider2: number, body1: number | null, body2: number | null) => boolean

/**
 * What the crush needs from a physics engine, for one damage body. `C` is the engine's collider, `B` its rigid body.
 * Vectors and quaternions are plain objects, new on each call; the world frame is the engine's.
 */
export interface DamageEngine<C, B> {
    /** The fixed step (s). */
    readonly dt: number
    /** The fixed steps done so far. */
    readonly steps: number

    /** A collider's id: unique among the world's colliders now (the contact filter's ids). */
    colliderId(c: C): number
    /** A body's id: unique among the world's bodies now. */
    bodyId(b: B): number

    /** Whether a body is still in the world. */
    bodyValid(b: B): boolean
    /** Whether a body moves under impulses (not fixed, not kinematic). */
    isDynamic(b: B): boolean
    translation(b: B): V3
    rotation(b: B): Q4
    /** The body's velocities and centre of mass now. */
    motion(b: B): Motion
    /** The body's motion in the coming step: its velocities, or a kinematic body's motion to the pose it was told to
     * reach in the step (an engine that gives it that velocity only during the step). */
    stepMotion(b: B): Motion
    /** The centre of mass in the body's frame, and in the world. */
    localCom(b: B): V3
    worldCom(b: B): V3
    /** The velocity of the body's point at `p` (world). */
    velocityAtPoint(b: B, p: V3): V3
    mass(b: B): number
    invMass(b: B): number
    /** The world inverse inertia (zero where the body can't turn). */
    invInertia(b: B): SymMat3
    /** Impulses that act now (the body woken): at the centre of mass, an angular one, and one at a world point. */
    applyImpulse(b: B, impulse: V3): void
    applyTorqueImpulse(b: B, impulse: V3): void
    applyImpulseAtPoint(b: B, impulse: V3, point: V3): void

    /** Whether a collider is still in the world. */
    colliderValid(c: C): boolean
    /** The collider's body (null: a collider without one, part of the fixed world). */
    parent(c: C): B | null
    colliderTranslation(c: C): V3
    colliderRotation(c: C): Q4
    friction(c: C): number
    /** Its shape in its own frame, null when it has no closed form (a triangle mesh, a convex hull). */
    primitive(c: C): DamagePrimitive | null

    /** The colliders (not sensors) that overlap a box (centre, rotation, half extents), in the hull's query groups,
     * without `exclude`'s. In the engine's order (the same each run). */
    collidersInBox(center: V3, rotation: Q4, half: V3, exclude: B): C[]
    /** `a` moving at `va` and `b` at `vb` (m/s, without turning): the first time within `maxTime` they come within
     * `margin`, or null. */
    castCollider(a: C, va: V3, b: C, vb: V3, margin: number, maxTime: number): DamageCastHit | null
    /** The closest points of two colliders when they are within `maxDistance`, else null. */
    closestPoints(a: C, b: C, maxDistance: number): DamageClosestPoints | null
    /** The normal (world, out of `a`) of the pair's contact manifold from the last step, if it has one with contacts. */
    contactNormal(a: C, b: C): V3 | null
    /** Whether the convex hulls of two vertex sets (each in its own frame, posed) intersect. */
    convexHullsIntersect(a: Float32Array, ta: V3, qa: Q4, b: Float32Array, tb: V3, qb: Q4): boolean
    /** Installs the crush's contact filter (null: removes it): the engine asks it for the hull cells' contact pairs before
     * its solver, and drops the pairs it refuses from that step. */
    setContactFilter(filter: DamagePairFilter | null): void
}

/**
 * Where a crush reports the contact it turns off ({@link DamageCrushOwner.contacts}): the hull's contact with the
 * obstacle is off while the lattice carries it, so the physics engine sees no touch there. One collider pair per crush
 * stands for it: a hull cell whose contact is off (the one nearest the crush's point when it is picked) and the obstacle's
 * collider (another damage body: its cell nearest that point). `hold` when the crush starts (with the hit: the contact's
 * point, the normal out of the hull towards the obstacle, the closing speed) or its pair changes (a hull rebuilt on
 * either side), before the step; `release` the pair it replaced, and when the crush ends.
 */
export interface DamageContacts<C> {
    hold(cell: C, other: C, hit?: {point: V3, normal: V3, speed: number}): void
    release(cell: C, other: C): void
}

/** Contact data per impact event or crush step fed to the lattice (a debug read-out, see RapierDamageBody.fed). */
export interface FedImpact {step: number, points: number, impulse: number, accepted: number}

/** The events a crush sends (see RapierDamageBody's events). */
export type DamageCrushEvent<C> =
    | {type: 'impact', kind: 'crush', other: C, impulse: number, closing: number, point: V3}
    | {type: 'crushStart', other: C, point: V3}
    | {type: 'crushEnd', other: C, reason: 'stopped' | 'limit' | 'removed'}

/** The damage body a crush belongs to: its lattice (replaced by a reset), its rigid body, and its settings. */
export interface DamageCrushOwner<C, B> {
    readonly damage: DamageLattice
    readonly body: B
    /** A dynamic collider's body held by load-limited joints, as the key of the obstacle it is part of (null: not held):
     * a rigid contact, never a crush (see RapierDamageBody.heldBy). */
    readonly heldBy: ((collider: C) => number | null) | null
    /** Where the crushes report the contacts they turn off (null: not reported). */
    readonly contacts: DamageContacts<C> | null
}

/** The crush's settings and outputs (read when used, so a change applies from then on). */
export interface DamageCrushOptions<C, B> {
    /** The contact parameters. */
    readonly contact: typeof CONTACT
    /** The hull's friction (a crush's is the mean of it and the obstacle's). */
    readonly friction: number
    /** A crush's impulse in a step is reported (`impact`) from this (N s). */
    readonly impactThreshold: number
    /** The crush of the other damage body a rigid body is, if any (two damage bodies crush each other). */
    readonly crushOf: (body: B) => DamageCrush<C, B> | null
    emit(e: DamageCrushEvent<C>): void
    log(f: FedImpact): void
}

/** An obstacle's shape in its collider's frame (a box: a cuboid, or a slab for shapes without a closed form), or
 * another damage body's hull box ('car', posed with that body each step). */
type ColliderShape =
    | {kind: 'box', center: V3, axes: [V3, V3, V3], half: V3, slab?: boolean}
    | {kind: 'cylinder', halfHeight: number, radius: number}
    | {kind: 'ball', radius: number}
type LocalShape = ColliderShape | {kind: 'car'}

/** What stops the body in a crush: see {@link DamageCrush.classify}. */
export interface ObstacleClass<C, B> {
    /** Its body (null: a collider without one, part of the fixed world). */
    body: B | null
    car: DamageCrush<C, B> | null
    /** It moves under the reaction (a dynamic body): it takes the opposite impulse. */
    dynamic: boolean
}

/** A crush's impulse on the hull in a step (world), the impulse-weighted point of its pushes (or the stop's) and
 * the closing speed before it. */
interface CrushHit {impulse: V3, point: V3 | null, closing: number, pushes?: number}

/**
 * An obstacle the body crushes against (see the core's contract): the lattice carries the contact, the hull's contact
 * with it is off for the cells in `off`.
 */
interface Crush<C, B> extends ObstacleClass<C, B> {
    /** The lattice's obstacle key. */
    key: number
    /** The collider that started it (another car: its body's colliders all count). */
    collider: C
    /** 'crush' while it closes; 'rest' once it has stopped (the lattice still keeps the nodes out of it). */
    phase: 'crush' | 'rest'
    local: LocalShape
    /** Its shape in the body's frame at the start of the step (where the lattice sweeps it from). */
    shape: IntruderShape
    /** The hull cells (collider ids) whose contact with it is off. */
    off: Set<number>
    /** The contact's normal (body frame, into the body): the direction of the reactions' pushes (without their
     * friction), summed with a decay of NORMAL_DECAY per step (one step's pushes on a pole are mostly sideways and pointed
     * anywhere), starting from the contact that started it. The point (body frame): the last step's pushes', else the
     * contact's. */
    normal: V3
    reactions: V3
    point: V3
    /** Coulomb friction between the lattice and the obstacle: the mean of the hull's and the obstacle's (Rapier's default
     * rule). */
    friction: number
    /** Whether it has pushed the lattice yet (a crush starts the step before the hull would touch the obstacle). */
    pushed: boolean
    /** Against another damage body: the split of the crush between the two, shared with its side (see CrushPair). */
    pair?: CrushPair<C, B>
    /** Against another damage body: the plane across the crush's direction where this side's share ends (in the other's
     * frame: nx, ny, nz, d), as the last step of the crush left it, and at rest the same plane through this side's dented
     * surface (see _shapeNow). */
    cut?: number[]
    restCut?: number[] | null
    /** The collider pair that stands for its contact (see DamageContacts), null: none reported. */
    held: {cell: C, other: C} | null
    /** The hit reported with its first pair (null once reported, or when it started again after a rest). */
    hit: {point: V3, normal: V3, speed: number} | null
}

/**
 * Two damage bodies crushing each other: how the overlap of their bounding boxes is split between them, shared by the two
 * sides' crushes. The force between them is one (equal and opposite), and each crushes by its own stiffness: each step's
 * new overlap goes to the two in inverse proportion to their reactions in the last step, so the side that pushes back
 * less takes more until the two match (a softer structure, or one the other's box has not reached yet). Pressed faster,
 * or deeper (more of it engaged), a side pushes back more and takes less: the split settles. Split by the reaction per
 * metre taken instead, a crumpling side (its force about the same however far it went in a step) read as softer the
 * more it took, and took more: two identical cars drifted to 38 and 51 cm. A side that has reached its rigid frame
 * (a hardpoint or the lattice's backstop), or whose crush has ended, takes no more, and the other takes all of it: a
 * nose into a door crumples on once the door is against the cabin. Only when neither can crush do the two stop as a
 * rigid contact. The total is always the boxes' overlap, so the two lattices can't feed each other into a runaway crush
 * (each moved back by the other's measured crush, the crush went on growing after the hit). The two boxes are the
 * ones the contact started with, for as long as it lasts: a hull rebuilt from its dented lattice when its side's crush
 * ended is shorter by its dent, and the overlap of the new box read as the two coming apart (each other's box moved back
 * to the middle of the smaller overlap: the lattices relaxed onto it and drifted to 38 and 51 cm).
 *
 * While either side crushes, the overlap is measured along the crush's direction (its pushes', `normal`) between the
 * two sides' bounding boxes, and each is pressed by the other's box moved back by its share: a flat face over the other's
 * whole section, as the surface two crushing cars meet on is (two identical cars head-on crush as each would into a wall
 * at the same speed). Once neither crushes, they rest on each other: the other's hull (the convex hull of its outer
 * nodes, PairHull) is pressed, cut flat through this side's dented surface and kept in the other's frame, so the dented
 * face moves with it whatever it does; nothing is measured again until the two hulls are clear of each other. Measured
 * on along the crush's normal while they rested, the overlap grew to metres when the other car turned away under a push
 * after the hit (the boxes' extents along the kept normal growing to their length) while the two came apart, and its
 * share, pressed into the other's lattice, dented its side 53 cm in one step. Measured as the boxes' penetration depth
 * instead, a
 * turning car met the box's corner (a false 20 cm dent); as the hulls' penetration depth, the direction tilted once two
 * rounded noses were deep in each other; pressed by the hull while crushing, a side crushed 17 % more than into a wall.
 */
interface PairHull {
    /** The hull's vertices (body frame: whether the two are clear of each other, see DamageEngine.convexHullsIntersect). */
    vertices: Float32Array
    /** Its face planes (body frame): nx, ny, nz, d per face (see IntruderShape's hull), and its bounds (the box the
     * overlap is measured with while crushing). */
    planes: Float64Array
    lo: V3
    hi: V3
}

interface CrushPair<C, B> {
    /** The two bodies' crushes; index 0 started it. */
    sides: [DamageCrush<C, B>, DamageCrush<C, B>]
    /** Their hulls (body frames) when the contact started (null: take them at the next press). */
    hulls: [PairHull, PairHull] | null
    /** The step the split was last updated (-1: not yet). */
    step: number
    /** The boxes' overlap along the crush's direction then (m). */
    overlap: number
    /** Each side's share of the overlap: how far the other's box is in its lattice (m). */
    depth: [number, number]
    /** Each side's share of this step's new overlap, and so of the contact's reaction. */
    w: [number, number]
    /** Each side's reaction along the contact's normal in the last step it was measured (N s; -1: not yet). */
    reaction: [number, number]
    /** Each side has reached its rigid frame in this contact. */
    limited: [boolean, boolean]
}

/** After an impact, the velocity from before it is kept this long (s): the crush runs on after the body stopped. */
const PRE_IMPACT_WINDOW = 0.3
/** The fastest other body the contact search looks out for (m/s, relative): a crush starts the step the hull would
 * first touch the obstacle, so the search covers what the two can close in a step. */
const DETECT_SPEED = 40
/** Slack of the contact search (m): a contact this far beyond what the step closes still starts the crush. */
const DETECT_MARGIN = 0.005
/** Closer than this (m), a cell touches the obstacle: its closest points' normal is not reliable. */
const DETECT_TOUCH = 0.001
/** The share of a crush's summed reactions kept per step, for its normal: the last few steps count. */
const NORMAL_DECAY = 0.8
/** The summed reactions a crush starts with, along the contact's normal (N s): the first pushes don't turn it alone. */
const NORMAL_PRIOR = 100
/** A resting crush contact whose cells are all clear of its obstacle ends once the lattice sleeps or the hull is this
 * far from it (m). */
const CLEAR_DISTANCE = 0.25

/** The velocity of the point at `p` (world) moving with the body: v + w x (p - com). */
export const pointVelocity = (m: Motion, p: V3): V3 => add3(m.v, cross3(m.w, sub3(p, m.com)))

/**
 * The crush of one damage body (see the module notes): the obstacles the lattice carries the contact with, found before
 * each step, pressed into the lattice, their reactions applied to the bodies, ended when they stop or reach the crush's
 * limit. Two damage bodies crush each other through a shared {@link CrushPair}.
 */
export class DamageCrush<C, B> {
    /** The hull's cells (set by {@link setHull}). */
    cells: C[] = []
    /** The body's velocity before the latest impact (what a torn-off panel carries on with). */
    preImpactVelocity: V3 = {x: 0, y: 0, z: 0}
    /** The physics step count when the body last took an impact (a crush's, or the adapter's rigid impact; -100: none). */
    lastImpactStep = -100
    /** Driven bodies (a sled, a ram) that crush whatever their mass. */
    readonly tracked: B[] = []
    /** The motion before the step of each dynamic body near the hull (recorded by the contact search before the step,
     * by body id): a rigid impact's closing speed and momentum cap use it, the obstacle's motion after the step being
     * its bounce. */
    readonly motionsBefore = new Map<number, Motion>()

    /** The body's velocity before the current step (recorded by the contact search, before the step). */
    private _vCar: V3 = {x: 0, y: 0, z: 0}
    /** The body's motion before the current step: linear and angular velocity, centre of mass (world). */
    private _mCar: Motion = {v: {x: 0, y: 0, z: 0}, w: {x: 0, y: 0, z: 0}, com: {x: 0, y: 0, z: 0}}
    private readonly _preImpactSteps: number
    /** The crush contacts in the order they started, and their lookup by the obstacle's collider (another damage body:
     * by its rigid body), by ids. */
    private readonly _crushes: Crush<C, B>[] = []
    private readonly _byCollider = new Map<number, Crush<C, B>>()
    private readonly _byBody = new Map<number, Crush<C, B>>()
    private _crushKey = 0
    /** The other damage bodies' crushes that hold a crush against this one (see {@link endPeers}). */
    private readonly _against = new Set<DamageCrush<C, B>>()
    /** The hull's collider ids, the centre of each cell's points (body frame) and the points, by `cells`' order, and
     * the hull's bounds (body frame). */
    private _cellIds = new Set<number>()
    private _centers: V3[] = []
    private _points: number[][] = []
    private _box: {center: V3, half: V3} = {center: {x: 0, y: 0, z: 0}, half: {x: 0, y: 0, z: 0}}

    /** The contact filter: drops the pairs of a hull cell and an obstacle it crushes (decided before the step). */
    readonly filter: DamagePairFilter = (c1, c2, b1, b2) => {
        if (!this._crushes.length) return true
        let cell: number, oc: number, ob: number | null
        if (this._cellIds.has(c1)) { cell = c1; oc = c2; ob = b2 } else if (this._cellIds.has(c2)) { cell = c2; oc = c1; ob = b1 } else return true
        const cr = this._byCollider.get(oc) ?? (ob !== null ? this._byBody.get(ob) : undefined)
        return !cr || !cr.off.has(cell)
    }

    constructor(readonly engine: DamageEngine<C, B>, readonly owner: DamageCrushOwner<C, B>, private readonly _s: DamageCrushOptions<C, B>) {
        this._preImpactSteps = Math.round(PRE_IMPACT_WINDOW / engine.dt)
    }

    /** The contact parameters. */
    get contact() { return this._s.contact }
    /** The body's velocity before the current step. */
    get velocityBefore(): Readonly<V3> { return this._vCar }
    /** The body's motion before the current step. */
    get motionBefore(): Readonly<Motion> { return this._mCar }
    /** The velocity before the current step of the body's point at `p` (world): its spin included. */
    velocityBeforeAt(p: V3): V3 { return pointVelocity(this._mCar, p) }
    /** Obstacles the lattice carries the contact with: crushing, or resting against the dented body. */
    get numCrushes() { return this._crushes.length }
    /** Whether a crush is in progress (an obstacle is still closing). */
    get crushing() { return this._crushes.some(c => c.phase === 'crush') }

    /** Installs the contact filter in the engine. */
    attach() { this.engine.setContactFilter(this.filter) }
    /** Removes the contact filter from the engine. */
    detach() { this.engine.setContactFilter(null) }

    track(body: B) {
        if (!this.tracked.includes(body)) this.tracked.push(body)
    }

    untrack(body: B) {
        const i = this.tracked.indexOf(body)
        if (i >= 0) this.tracked.splice(i, 1)
    }

    /**
     * The hull after a (re)build: its cells, the centre of each cell's points and the points (body frame), and its
     * bounds. The crush contacts' cells are set again (see {@link _setOff}).
     */
    setHull(cells: C[], centers: V3[], points: number[][], box: {center: V3, half: V3}) {
        this._box = box
        this.cells = cells
        this._cellIds = new Set(cells.map(c => this.engine.colliderId(c)))
        this._centers = centers
        this._points = points
        for (const c of this._crushes) this._setOff(c)
    }

    /** No hull (its colliders removed). */
    clearHull() {
        this.cells = []
        this._points = []
        this._cellIds.clear()
    }

    /** Whether a collider id is one of the hull's. */
    isCell(id: number) { return this._cellIds.has(id) }

    /**
     * What a collider is to a crush: an obstacle that stops the body (the static world: a collider without a body, a
     * fixed or kinematic body; another damage body; a tracked body; a dynamic body of at least `heavyShare` of this body's
     * mass), or null (this body; a light dynamic body: the rigid contact knocks it away; a body held by joints, see
     * RapierDamageBody.heldBy: the rigid contact, which the solver couples with its joints).
     */
    classify(co: C): ObstacleClass<C, B> | null {
        const E = this.engine, b = E.parent(co)
        if (!b) return {body: null, car: null, dynamic: false}
        if (E.bodyId(b) === E.bodyId(this.owner.body)) return null
        if (!E.isDynamic(b)) return {body: b, car: null, dynamic: false}
        const car = this._s.crushOf(b)
        if (car) return {body: b, car, dynamic: true}
        if ((this.owner.heldBy?.(co) ?? null) !== null) return null
        if (this.tracked.some(t => E.bodyId(t) === E.bodyId(b))) return {body: b, car: null, dynamic: true}
        if (E.mass(b) >= this.contact.heavyShare * E.mass(this.owner.body)) return {body: b, car: null, dynamic: true}
        return null
    }

    /** Whether a contact with this normal (body frame, out of the body towards the obstacle) is on the body's underside:
     * within CONTACT.floorCone of straight down. */
    private _onFloor(n: V3) {
        const l = len3(n)
        return l > 0 && -n.y / l >= Math.cos(this.contact.floorCone * Math.PI / 180)
    }

    /** The crush contact with an obstacle's collider (another damage body: with its body), if any. */
    private _crushOf(co: C, car: DamageCrush<C, B> | null) {
        const E = this.engine
        return car ? this._byBody.get(E.bodyId(car.owner.body)) : this._byCollider.get(E.colliderId(co))
    }

    /** The hull's bounding radius about the centre of mass (m). */
    private _radius() {
        const hb = this._box, c = this.engine.localCom(this.owner.body)
        return len3(hb.half) + len3(sub3(hb.center, c))
    }

    /**
     * Before the step: the obstacles the hull would first touch in it, closing faster than `crushSpeed`, start a crush
     * (or an obstacle resting against the body starts one again). The search: the colliders in the hull's box grown by
     * what the step can close, then each hull cell's contact with them (its normal and the velocities at its point).
     */
    detect() {
        const E = this.engine, body = this.owner.body
        // the velocities this step integrates (set by anything since the last step: a respawn, a scripted throw)
        this._mCar = E.motion(body)
        this._vCar = this._mCar.v
        // the speed before an impact, remembered for a while after it (the crush runs on after the car has stopped): taken
        // before each step with no impact lately, before this one can start a crush (a car launched just before the step
        // it hits in has this speed, not the last step's)
        if (E.steps - this.lastImpactStep > this._preImpactSteps) this.preImpactVelocity = this._vCar
        this.motionsBefore.clear()
        if (!this.cells.length) return
        const dt = E.dt
        const t = E.translation(body), q = E.rotation(body), m = E.motion(body), v = m.v, w = m.w, hb = this._box
        const rad = this._radius()
        const reach = (len3(v) + len3(w) * rad + DETECT_SPEED) * dt + DETECT_MARGIN
        const center = add3(v3(t), rotate(q, hb.center))
        const found = E.collidersInBox(center, q, {x: hb.half.x + reach, y: hb.half.y + reach, z: hb.half.z + reach}, body)
        for (const co of found) {
            if (!E.colliderValid(co)) continue
            // every dynamic body in reach (DETECT_SPEED covers one closing at up to 40 m/s), light ones too
            const parent = E.parent(co)
            if (parent && E.isDynamic(parent) && !this.motionsBefore.has(E.bodyId(parent))) this.motionsBefore.set(E.bodyId(parent), E.motion(parent))
            const cls = this.classify(co)
            if (!cls) continue
            if (this._crushOf(co, cls.car)?.phase === 'crush') continue
            // the obstacle's motion in the step (a position-driven kinematic one's to its next pose)
            const ob = cls.body, om = ob ? E.stepMotion(ob) : null
            const ov = om ? om.v : {x: 0, y: 0, z: 0}, ow = om ? om.w : {x: 0, y: 0, z: 0}
            // the most the two can close at any point of the hull: can't crush, skip the cells
            const oc = om ? om.com : center
            const most = len3(sub3(v3(v), v3(ov))) + len3(w) * rad + len3(ow) * (len3(sub3(v3(oc), center)) + rad)
            if (most <= this.contact.crushSpeed) continue
            let best: {point: V3, normal: V3, closing: number} | null = null
            for (let k = 0; k < this.cells.length; k++) {
                const cell = this.cells[k], cc = add3(v3(t), rotate(q, this._centers[k]))
                const vc = pointVelocity(this._mCar, cc), vo = om ? pointVelocity(om, cc) : {x: 0, y: 0, z: 0}
                // does the cell come within DETECT_MARGIN of the obstacle in the step, moving as it does at its centre? (a
                // shape cast: its normal at the hit is exact, where the closest points' of two shapes a millimetre apart
                // were off by degrees against a large ground box, and a sliding car's speed along it read as closing). To
                // the margin, not to contact: a cell that ended the step just short of the obstacle (a body's CCD stops it
                // there, a millimetre off) was missed by the cast to contact in that step, and found touching it in the
                // next, with no normal to trust and no contact manifold yet: the GT3 RS met a 50 km/h wall as a rigid
                // contact (21 kN s in one step), no crush
                const hit = E.castCollider(cell, vc, co, vo, DETECT_MARGIN, dt)
                if (!hit) continue
                let point: V3, n: V3 | null
                // apart by more than the margin at the start: the normal at the hit; within it already (a cast that hits
                // at once), the closest points', or touching, the contact manifold's (see _contactNormal: a hit 0.1 mm
                // away gave one 50 degrees off the ground's)
                if (hit.time > 0) {
                    // the obstacle's outward normal at the hit, reversed: a hull cell's rounded edge on a flat face (the
                    // nose settling on the ground) gave its own facet's normal, tilted forward, and the car's speed along
                    // the ground read as closing
                    n = scale3(hit.normal, -1)
                    point = add3(hit.witness, scale3(vo, hit.time))
                    // a box: from its own geometry (see _boxContact)
                    const prim = E.primitive(co)
                    if (prim?.kind === 'box') {
                        const bc = this._boxContact(k, co, prim.half, vc, vo, hit.time)
                        if (bc) { n = bc.normal; point = bc.point }
                    }
                } else {
                    // touching or overlapping already: the contact's normal (see _contactNormal)
                    const sc = E.closestPoints(cell, co, DETECT_MARGIN)
                    if (!sc) continue
                    point = scale3(add3(v3(sc.point1), v3(sc.point2)), 0.5)
                    n = this._contactNormal(cell, co, sc)
                    if (!n) continue
                }
                // the normal points out of the cell, towards the obstacle
                const vp = sub3(pointVelocity(this._mCar, point), om ? pointVelocity(om, point) : {x: 0, y: 0, z: 0})
                const closing = dot3(vp, n)
                if (closing <= this.contact.crushSpeed) continue
                // the floor landing or resting on it: no crush (CONTACT.floorCone)
                if (this._onFloor(rotate(conj(q), n))) continue
                if (!best || closing > best.closing) best = {point, normal: n, closing}
            }
            if (best) this._startCrush(co, cls, best.point, best.normal, best.closing)
        }
    }

    /**
     * A hull cell's contact with a box collider (half extents `h`) at a cast's time of impact `toi` (each moving at its
     * velocity, `vc` and `vo`), from the two shapes' geometry: the cell's point nearest the box (its points' hull is the
     * cell's surface) and the box's outward normal there, reversed (world, out of the cell towards the box). A cast against
     * a large box goes through GJK, whose result there is rounding noise (the box's corners 100 m out): a nose pressed onto
     * a 100 m ground box met it along a normal 44 degrees off its face, at the box's centre 3 m from the car, and the crush
     * into the ground that started then stopped the car.
     */
    private _boxContact(k: number, co: C, h: V3, vc: V3, vo: V3, toi: number): {normal: V3, point: V3} | null {
        const E = this.engine, body = this.owner.body, pts = this._points[k]
        if (!h || !pts?.length) return null
        const t = v3(E.translation(body)), q = E.rotation(body), oq = E.colliderRotation(co), oqi = conj(oq)
        const oc = add3(v3(E.colliderTranslation(co)), scale3(vo, toi)), shift = scale3(vc, toi)
        let best = Infinity, bn: V3 | null = null, bp: V3 | null = null
        for (let i = 0; i < pts.length; i += 3) {
            const pw = add3(add3(t, rotate(q, {x: pts[i], y: pts[i + 1], z: pts[i + 2]})), shift)
            const l = rotate(oqi, sub3(pw, oc))
            const qx = Math.abs(l.x) - h.x, qy = Math.abs(l.y) - h.y, qz = Math.abs(l.z) - h.z
            let d: number, nl: V3
            if (qx > 0 || qy > 0 || qz > 0) {
                const mx = Math.max(qx, 0), my = Math.max(qy, 0), mz = Math.max(qz, 0)
                d = Math.hypot(mx, my, mz)
                nl = {x: mx * Math.sign(l.x) / d, y: my * Math.sign(l.y) / d, z: mz * Math.sign(l.z) / d}
            } else if (qx >= qy && qx >= qz) { d = qx; nl = {x: Math.sign(l.x) || 1, y: 0, z: 0} } else if (qy >= qz) { d = qy; nl = {x: 0, y: Math.sign(l.y) || 1, z: 0} } else { d = qz; nl = {x: 0, y: 0, z: Math.sign(l.z) || 1} }
            if (d < best) { best = d; bn = rotate(oq, nl); bp = sub3(pw, scale3(bn, d)) }
        }
        return bn && bp ? {normal: scale3(bn, -1), point: bp} : null
    }

    /**
     * The normal of a hull cell's contact with a collider (world, out of the cell): the contact manifold's from the last
     * step, if the pair has one with contacts (a round cell's comes from its core, apart from the collider: see
     * RapierDamageBody.HULL_ROUNDING); else the closest points' while they are apart. The closest points of a cell
     * touching a large collider have no reliable normal, nor distance: a cell 0.5 mm over a 100 m ground box read 4.6 mm
     * away along a normal 84 degrees off vertical, which started a crush into the ground in a light prop's hit.
     */
    private _contactNormal(cell: C, co: C, sc: DamageClosestPoints): V3 | null {
        const n = this.engine.contactNormal(cell, co)
        if (n) return n
        return sc.distance > DETECT_TOUCH ? v3(sc.normal1) : null
    }

    /**
     * Starts a crush against an obstacle (or starts one again for an obstacle resting against the body): its contact
     * with every hull cell is off from this step. `point` and `normal` (world, out of the body towards the obstacle) are
     * the contact's. Another damage body starts its side of it too.
     */
    private _startCrush(co: C, cls: ObstacleClass<C, B>, point: V3, normal: V3, closing: number) {
        const E = this.engine, body = this.owner.body
        const t = E.translation(body), qi = conj(E.rotation(body))
        let c = this._crushOf(co, cls.car)
        const isNew = !c
        if (!c) {
            c = {...cls, key: ++this._crushKey, collider: co, phase: 'crush', local: cls.car ? {kind: 'car'} : this.localShape(co, point, normal),
                shape: null as unknown as IntruderShape, off: new Set(), normal: rotate(qi, scale3(normal, -1)), reactions: rotate(qi, scale3(normal, -NORMAL_PRIOR)),
                point: rotate(qi, sub3(point, v3(t))), friction: (this._s.friction + E.friction(co)) / 2, pushed: false,
                held: null, hit: {point, normal, speed: closing}}
            // the other body's side of the contact holds the split already, if it has started its crush
            if (cls.car) c.pair = cls.car._byBody.get(E.bodyId(body))?.pair ?? {sides: [this, cls.car], hulls: null, step: -1, overlap: 0,
                depth: [0, 0], w: [0.5, 0.5], reaction: [-1, -1], limited: [false, false]}
            this._crushes.push(c)
            if (cls.car) {
                this._byBody.set(E.bodyId(cls.car.owner.body), c)
                cls.car._against.add(this)
            } else this._byCollider.set(E.colliderId(co), c)
            c.shape = this._shapeNow(c)
        }
        if (c.phase !== 'crush' || isNew) this._s.emit({type: 'crushStart', other: cls.car?.cells[0] ?? co, point})
        c.phase = 'crush'
        this._setOff(c)
        this.lastImpactStep = E.steps
        // the other damage body crushes too (it may not have found the contact itself: its search is its own)
        const other = cls.car
        if (other && other._crushOf(this.cells[0], this)?.phase !== 'crush' && this.cells.length)
            other._startCrush(this.cells[0], {body, car: this, dynamic: true}, point, scale3(normal, -1), closing)
    }

    /** The obstacle's shape in its collider's frame. A shape without a closed form (a triangle mesh, a convex hull) is a
     * slab 3 m wide and 1 m deep with its face at the contact `point`, across `normal` (world, towards it). */
    localShape(co: C, point: V3, normal: V3): ColliderShape {
        const E = this.engine, s = E.primitive(co)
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

    /**
     * A crush obstacle's shape in the body's frame now. Another damage body (see CrushPair): while either side crushes,
     * its box moved back along the crush's direction so that it is in by this body's share of the boxes' overlap; at
     * rest, its hull cut through this body's dented surface.
     */
    private _shapeNow(c: Crush<C, B>): IntruderShape {
        if (c.local.kind !== 'car') return this.inBodyFrame(c.local, c.collider)
        const E = this.engine, body = this.owner.body
        const t = v3(E.translation(body)), q = E.rotation(body), qi = conj(q)
        // the hulls the contact started with (see CrushPair)
        const p = c.pair!, i = p.sides[0] === this ? 0 : 1
        const hulls = p.hulls ??= [p.sides[0]._pairHull(), p.sides[1]._pairHull()]
        const car = c.car!, ot = v3(E.translation(car.owner.body)), oq = E.rotation(car.owner.body), other = hulls[1 - i], mine = hulls[i]
        const ax = (a: V3) => rotate(qi, rotate(oq, a))
        const axes: [V3, V3, V3] = [ax({x: 1, y: 0, z: 0}), ax({x: 0, y: 1, z: 0}), ax({x: 0, y: 0, z: 1})]
        const center = rotate(qi, sub3(ot, t))
        const other2 = p.sides[1 - i]._byBody.get(E.bodyId(body))
        const n = other.planes.length
        const cutHull = (cut: ArrayLike<number>): IntruderShape => {
            const planes = new Float64Array(n + 4)
            planes.set(other.planes); planes.set(cut, n)
            return {kind: 'hull', center, axes, planes, lo: other.lo, hi: other.hi}
        }
        if (c.phase !== 'crush' && other2?.phase !== 'crush') {
            // resting on each other: the other's dented shape moves with it, its hull cut where the crush left the cut (in
            // its own frame), whatever it does now; nothing is measured again but whether they are apart (the hulls clear
            // of each other: a later contact is a new one). Measured again along the direction of least penetration, the
            // overlap jumped where the noses were deep in each other, the cut tilted with it, and the nodes were thrown
            // along the tilt (two identical cars at rest after a head-on: 10 kN s in a step, 18 cm more crush)
            if (p.step !== E.steps) {
                p.step = E.steps
                if (!E.convexHullsIntersect(mine.vertices, t, q, other.vertices, ot, oq)) {
                    p.overlap = 0; p.depth = [0, 0]; p.w = [0.5, 0.5]; p.reaction = [-1, -1]; p.limited = [false, false]; p.hulls = null
                }
            }
            // the plane through this side's dented surface where the other meets it: its nodes inside the other's hull,
            // the frontmost of them along the crush's direction. Put where the crush's share ended, it was deeper than the
            // nodes (a box lets them out at its sides too): at rest it pushed them in, 16 cm more dent in a step
            if (c.cut && !c.restCut) {
                const dn = add3(add3(scale3(axes[0], -c.cut[0]), scale3(axes[1], -c.cut[1])), scale3(axes[2], -c.cut[2]))
                const P = other.planes, pos = this.owner.damage.positions
                let top = -Infinity
                for (let k = 0; k < this.owner.damage.lattice.numOuter; k++) {
                    const x = pos[3 * k] - center.x, y = pos[3 * k + 1] - center.y, z = pos[3 * k + 2] - center.z
                    const l0 = x * axes[0].x + y * axes[0].y + z * axes[0].z, l1 = x * axes[1].x + y * axes[1].y + z * axes[1].z, l2 = x * axes[2].x + y * axes[2].y + z * axes[2].z
                    let inside = true
                    for (let f = 0; f < P.length && inside; f += 4) inside = P[f] * l0 + P[f + 1] * l1 + P[f + 2] * l2 <= P[f + 3]
                    if (inside) top = Math.max(top, dn.x * pos[3 * k] + dn.y * pos[3 * k + 1] + dn.z * pos[3 * k + 2])
                }
                c.restCut = top > -Infinity ? [c.cut[0], c.cut[1], c.cut[2], -top + dot3(dn, center)] : c.cut
            }
            return c.restCut ? cutHull(c.restCut) : {kind: 'hull', center, axes, planes: other.planes, lo: other.lo, hi: other.hi}
        }
        // crushing (either side): the two hulls' bounding boxes as the contact started, the overlap along the crush's own
        // direction (its pushes', c.normal), and the other pressed as its box moved back by its share: a flat face over the
        // other's whole section, as the surface two crushing cars meet on is (two identical cars head-on crush as each into
        // a wall at the same speed: 37.6 / 37.4 cm, the wall 36.5). Pressed by the other's hull instead, cut flat at the
        // same share, each crushed 43 cm: the hull's face pushed back less than a wall on the same nodes. Along the
        // direction of least penetration, the overlap tilted once the rounded noses were deep in each other (43.5 / 46.6)
        const d = scale3(c.normal, -1)
        const box = (h: PairHull) => ({mid: scale3(add3(h.lo, h.hi), 0.5), half: scale3(sub3(h.hi, h.lo), 0.5)})
        const mb = box(mine), ob = box(other)
        const a0 = dot3(d, axes[0]), a1 = dot3(d, axes[1]), a2 = dot3(d, axes[2]), dc = dot3(d, center)
        const ra = Math.abs(mb.half.x * d.x) + Math.abs(mb.half.y * d.y) + Math.abs(mb.half.z * d.z)
        const rb = Math.abs(ob.half.x * a0) + Math.abs(ob.half.y * a1) + Math.abs(ob.half.z * a2)
        const cb = add3(center, add3(add3(scale3(axes[0], ob.mid.x), scale3(axes[1], ob.mid.y)), scale3(axes[2], ob.mid.z)))
        const front = dot3(d, mb.mid) + ra
        const overlap = Math.max(0, front + rb - dot3(cb, d))
        if (p.step !== E.steps) this._splitPair(p, overlap)
        const depth = Math.min(overlap, p.depth[i])
        // where the crush leaves the surface they meet on, in the other's frame, for the rest after (see above): a plane
        // across d, this body's share in (x = center + axes . l: -d . (axes . l) <= -(front - depth) + d . center)
        c.cut = [-a0, -a1, -a2, depth - front + dc]
        c.restCut = null
        return {kind: 'box', center: add3(cb, scale3(d, overlap - depth)), axes, half: ob.half}
    }

    /** This body's hull for a crush pair (see PairHull): the convex hull of its outer lattice nodes as they are now. */
    private _pairHull(): PairHull {
        const pos = this.owner.damage.positions, n = this.owner.damage.lattice.numOuter
        const pts = new Float64Array(3 * n)
        for (let k = 0; k < 3 * n; k++) pts[k] = pos[k]
        const pl = hullPlanes(pts)
        if (!pl) throw new Error('DamageCrush: the lattice\'s outer nodes span no volume')
        // the hull's vertices: the nodes on a face plane (the rest are inside; an engine builds its hull of what it is given)
        let lo = Infinity, hi = -Infinity
        for (let k = 0; k < 3 * n; k++) { lo = Math.min(lo, pts[k]); hi = Math.max(hi, pts[k]) }
        const eps = 1e-6 * Math.max(1, hi - lo), verts: number[] = []
        const b = {lo: {x: Infinity, y: Infinity, z: Infinity}, hi: {x: -Infinity, y: -Infinity, z: -Infinity}}
        for (let k = 0; k < n; k++) {
            const x = pts[3 * k], y = pts[3 * k + 1], z = pts[3 * k + 2]
            if (!pl.some(f => f.nx * x + f.ny * y + f.nz * z >= f.d - eps)) continue
            verts.push(x, y, z)
            b.lo = {x: Math.min(b.lo.x, x), y: Math.min(b.lo.y, y), z: Math.min(b.lo.z, z)}
            b.hi = {x: Math.max(b.hi.x, x), y: Math.max(b.hi.y, y), z: Math.max(b.hi.z, z)}
        }
        const planes = new Float64Array(4 * pl.length)
        pl.forEach((f, k) => { planes[4 * k] = f.nx; planes[4 * k + 1] = f.ny; planes[4 * k + 2] = f.nz; planes[4 * k + 3] = f.d })
        return {vertices: Float32Array.from(verts), planes, lo: b.lo, hi: b.hi}
    }

    /** A side of a crush pair can crush on: its crush is on (closing) and not at its rigid frame. */
    private static _pairAble<C, B>(p: CrushPair<C, B>, i: 0 | 1) {
        const s = p.sides[i], c = s._byBody.get(s.engine.bodyId(p.sides[1 - i].owner.body))
        return !!c && c.pair === p && c.phase === 'crush' && !p.limited[i]
    }

    /** A crush pair's split for this step, from the hulls' overlap now (see CrushPair); once per step, by the first side
     * to press. */
    private _splitPair(p: CrushPair<C, B>, overlap: number) {
        const first = p.step < 0
        p.step = this.engine.steps
        if (first) {
            // nothing measured yet: the overlap the contact starts with is split evenly
            p.depth = [overlap / 2, overlap / 2]; p.overlap = overlap
            return
        }
        const a0 = DamageCrush._pairAble(p, 0), a1 = DamageCrush._pairAble(p, 1)
        const [r0, r1] = p.reaction
        p.w = a0 !== a1 ? a0 ? [1, 0] : [0, 1] : r0 >= 0 && r1 >= 0 && r0 + r1 > 0 ? [r1 / (r0 + r1), r0 / (r0 + r1)] : [0.5, 0.5]
        const dO = overlap - p.overlap, was = p.overlap
        if (dO >= 0) p.depth = [p.depth[0] + p.w[0] * dO, p.depth[1] + p.w[1] * dO]
        else {
            // coming apart: both shares shrink alike
            const f = p.overlap > 0 ? overlap / p.overlap : 0
            p.depth = [p.depth[0] * f, p.depth[1] * f]
        }
        p.overlap = overlap
        // apart: a later contact is a new one (with the hulls as they are then; not taken again each step of an approach)
        if (!(overlap > 0)) { p.limited = [false, false]; p.reaction = [-1, -1]; if (was > 0) p.hulls = null }
    }

    /** A shape in a collider's frame, posed with the collider, in the body's frame now. */
    inBodyFrame(L: ColliderShape, co: C): IntruderShape {
        const E = this.engine, body = this.owner.body
        const t = v3(E.translation(body)), qi = conj(E.rotation(body)), ot = v3(E.colliderTranslation(co)), oq = E.colliderRotation(co)
        const ax = (a: V3) => rotate(qi, rotate(oq, a))
        switch (L.kind) {
        case 'box': return {kind: 'box', center: rotate(qi, sub3(add3(ot, rotate(oq, L.center)), t)), axes: [ax(L.axes[0]), ax(L.axes[1]), ax(L.axes[2])], half: {...L.half}}
        case 'cylinder': return {kind: 'cylinder', center: rotate(qi, sub3(ot, t)), axis: ax({x: 0, y: 1, z: 0}), halfHeight: L.halfHeight, radius: L.radius}
        case 'ball': return {kind: 'ball', center: rotate(qi, sub3(ot, t)), radius: L.radius}
        }
    }

    /** Each step, before the lattice's: every crush obstacle pressed where it is now, swept from where it was. */
    press() {
        const E = this.engine
        for (const c of [...this._crushes]) {
            if (!E.colliderValid(c.collider) && !c.car || c.car && !E.bodyValid(c.car.owner.body) || c.body && !E.bodyValid(c.body)) { this._endCrush(c); continue }
            if (c.local.kind === 'box' && c.local.slab) this._followSlab(c, c.local)
            const now = this._shapeNow(c)
            this.owner.damage.pressObstacle(c.key, now, {from: c.shape, crushing: c.phase === 'crush', friction: c.friction})
            c.shape = now
        }
    }

    /**
     * A slab (a collider without a closed form, a triangle mesh: see localShape) moved along its face to where the hull
     * touches the collider now, with its pose before the step moved alike (the collider itself has not moved: no slide).
     * Placed once where the crush started, the car slid off it (a rollover on the page's triangle-mesh ground, 4 m along
     * in a quarter of a second): the lattice was pressed by nothing while the hull cells it kept off the ground sank
     * 0.5 m into it, and the next rigid contact's intruder, that deep in the nodes, threw them out at hundreds of m/s.
     */
    private _followSlab(c: Crush<C, B>, L: Extract<ColliderShape, {kind: 'box'}>) {
        const E = this.engine, co = c.collider
        let best: DamageClosestPoints | null = null
        for (const cell of this.cells) {
            const sc = E.closestPoints(cell, co, CLEAR_DISTANCE)
            if (sc && (!best || sc.distance < best.distance)) best = sc
        }
        if (!best) return
        // the contact in the collider's frame, and the slab's shift to it across its face (along its two face axes)
        const oqi = conj(E.colliderRotation(co)), ot = v3(E.colliderTranslation(co))
        const lp = rotate(oqi, sub3(scale3(add3(v3(best.point1), v3(best.point2)), 0.5), ot)), d = sub3(lp, L.center)
        const shift = add3(scale3(L.axes[0], dot3(d, L.axes[0])), scale3(L.axes[1], dot3(d, L.axes[1])))
        if (!(len3(shift) > 0)) return
        L.center = add3(L.center, shift)
        // the pose before the step, in the body's frame: the same shift
        if (c.shape.kind === 'box') {
            const sb = rotate(conj(E.rotation(this.owner.body)), rotate(E.colliderRotation(co), shift))
            c.shape = {...c.shape, center: add3(c.shape.center, sb)}
        }
    }

    /**
     * After the lattice's step: each crush's reaction on the body (and the opposite on a moving obstacle), then its
     * closing speed: stopped, or at the crush's limit (then stopped as by a rigid contact), it ends. Returns true when a
     * crush ended (the hull is rebuilt).
     */
    react() {
        let ended = false
        const dt = this.engine.dt, damage = this.owner.damage, max = damage.options.maxDisplacement
        for (const c of this._crushes) {
            const r = damage.obstacleReaction(c.key)
            if (!r) continue
            const closing0 = this._closing(c)
            // the closing after the reaction: the pushes' (see _applyReaction); none, the contact's before it has pushed
            // (it is still coming), and nothing once it has (it has left the lattice: judged at the last pushes' centre
            // with the body turning away, a glancing car's crush ran on, and its pushes ended)
            let closing: number
            // the step's impulse on the hull from this crush, reported once (the impact event): its reaction and
            // a stop's
            const hit: CrushHit = {impulse: {x: 0, y: 0, z: 0}, point: null, closing: closing0}
            if (r.pushes > 0) { c.pushed = true; closing = this._applyReaction(c, r, hit) } else closing = c.pushed ? 0 : this._closing(c)
            const p = c.pair, i = p?.sides[0] === this ? 0 : 1
            if (p) {
                // this side's reaction, for the next step's split (see CrushPair)
                p.reaction[i] = len3(r.normalImpulse)
                // given none of this step's crush, its pushes say nothing of the closing: the contact's
                if (!(p.w[i] > 0)) closing = this._closing(c)
            }
            // the crush would reach the rigid frame (a hardpoint) or the lattice's backstop in the next step
            const reach = Math.max(0, closing) * dt + this.contact.limitMargin
            let limit = r.hardpoint || r.hardpointDistance <= this.contact.limitMargin || r.maxDisplacement + reach >= max
            if (p && limit) {
                p.limited[i] = true
                // the other side crushes on (this one takes no more): no stop
                if (DamageCrush._pairAble(p, i === 0 ? 1 : 0)) limit = false
            }
            if (limit) {
                const cp = this._closing(c), j = cp > 0 ? this._stop(c, cp) : null
                if (j) { hit.impulse = add3(hit.impulse, j.impulse); hit.point ??= j.point }
            }
            // a hit while it crushes (resting against the dented body after, it is a push): the stop that ends it is
            // part of it (the crush reaching an engine block stops a car in a step)
            if (c.phase === 'crush' && hit.point) this._reportCrush(c, hit)
            if (c.phase === 'crush' && (closing <= this.contact.crushEnd || limit)) {
                c.phase = 'rest'
                ended = true
                this._s.emit({type: 'crushEnd', other: c.car?.cells[0] ?? c.collider, reason: limit ? 'limit' : 'stopped'})
            }
        }
        return ended
    }

    /**
     * The reaction of a crush's pushes on the body: the impulse the obstacle gave the lattice, at the pushes' positions
     * (its moment), and its opposite on a moving obstacle. Against another damage body each side applies its share of
     * the step's crush (CrushPair) of its own reaction to both bodies: the two sum to equal and opposite impulses
     * (momentum conserved), the reaction of the side that crushes.
     *
     * Inelastic: the reaction can stop the closing but not push the bodies apart. Its two parts, the pushes (along the
     * obstacle's surface) and their friction, are each scaled down, as a contact's normal and friction impulses are
     * solved (two passes of projected Gauss-Seidel): the pushes to leave the bodies' motion into them at zero, the
     * friction to no more than stops the slide along it and to at most the pushes' share (Coulomb's limit on what is
     * applied: the lattice limits each node's friction by its push). A part's motion is the rate its pushes would do work:
     * the sum over its pushes of each impulse times the relative velocity at its node, which is the impulse with the
     * linear velocity plus the moment with the angular velocity, J.v + L.w. So every push counts where it is, as the
     * body turns: judged at one point (the pushes' centre) with one normal, a car rolling onto the ground was closing
     * there at nothing while its other side sank, unheld, half a metre into the ground (the cells kept off it). And the
     * friction's turn counts in what the pushes must stop (a nose scraping a wall is swung into it). Scaled as one along
     * the reaction's direction, friction included, a car sliding along a wall read as closing along the friction's lean:
     * the pushes were let through, and its crush never ended.
     *
     * The lattice's elastic energy is not given back as a rebound: its yield strain (1 % and more, a yield force through
     * its compliance) is five times and more steel's 0.2 %, so for the same force it stores that much more, and returning
     * it threw the stand-in back off a 50 km/h wall at 4 m/s (e = 0.3, a metre of gap; barrier tests rebound at
     * e = 0.1-0.2).
     */
    private _applyReaction(c: Crush<C, B>, r: ObstacleReaction, hit: CrushHit): number {
        const E = this.engine, body = this.owner.body, t = v3(E.translation(body)), q = E.rotation(body)
        const J = r.impulse, jm = len3(J)
        if (!(jm > 0)) return this._closing(c)
        // the normal from the pushes alone: their friction leans the impulse towards the slide (by up to atan(friction)),
        // and along that lean a car sliding on along a wall read as still closing, so its crush never ended
        c.reactions = add3(scale3(c.reactions, NORMAL_DECAY), r.normalImpulse)
        c.normal = norm(c.reactions)
        c.point = r.point
        const pw = add3(t, rotate(q, c.point))
        const moving = c.dynamic && c.body ? c.body : null
        // against another damage body, this side's share of the step's crush (see CrushPair): the two sides' reactions,
        // each applied to both bodies by its share, sum to equal and opposite impulses
        const share = c.pair ? c.pair.w[c.pair.sides[0] === this ? 0 : 1] : 1
        // the two parts in the world: the pushes and their friction, each an impulse and its moment about the origin
        const JNw = rotate(q, scale3(r.normalImpulse, share)), LNw = rotate(q, scale3(r.normalMoment, share))
        const JTw = sub3(rotate(q, scale3(J, share)), JNw), LTw = sub3(rotate(q, scale3(r.moment, share)), LNw)
        // each part as it acts on the body (its moment about the body's centre of mass) and on a moving obstacle (the
        // opposite, about its own)
        const bc = v3(E.worldCom(body)), oc = moving ? v3(E.worldCom(moving)) : null
        const part = (Jw: V3, Lw: V3) => ({J: Jw, Lb: add3(Lw, cross3(sub3(t, bc), Jw)), Lo: oc ? add3(Lw, cross3(sub3(t, oc), Jw)) : null})
        const N = part(JNw, LNw), T = part(JTw, LTw)
        // a part's rate of work on the bodies' relative motion (negative: it opposes it)
        const mb = E.motion(body), vb = v3(mb.v), wb = v3(mb.w)
        const mo = c.body ? E.motion(c.body) : null
        const vo = mo ? v3(mo.v) : {x: 0, y: 0, z: 0}, wo = mo ? v3(mo.w) : {x: 0, y: 0, z: 0}
        const oL = c.body ? v3(E.worldCom(c.body)) : null
        const rate = (P: typeof N) => {
            let g = dot3(P.J, vb) + dot3(P.Lb, wb)
            // the obstacle's motion at the pushes (the moment about its centre of mass when it has a body)
            if (c.body) g -= dot3(P.J, vo) + dot3(add3(P.Lb, cross3(sub3(bc, oL!), P.J)), wo)
            return g
        }
        // how much a part changes another's rate when applied in full: the bodies' inverse mass and inertia between them
        const Ib = E.invInertia(body), Io = moving ? E.invInertia(moving) : null
        const im = E.invMass(body) + (moving ? E.invMass(moving) : 0)
        const resp = (A: typeof N, B: typeof N) => dot3(A.J, B.J) * im + dot3(A.Lb, mulSym(Ib, B.Lb)) + (Io && A.Lo && B.Lo ? dot3(A.Lo, mulSym(Io, B.Lo)) : 0)
        const gN = rate(N), gT = rate(T), KNN = resp(N, N), KNT = resp(N, T), KTT = resp(T, T)
        // two passes of projected Gauss-Seidel: the pushes' share a in [0, 1], the friction's b in [0, a]
        let a = 0, b = 0
        if (gN < 0) for (let k = 0; k < 2; k++) {
            a = KNN > 0 ? Math.max(0, Math.min(1, -(gN + b * KNT) / KNN)) : 1
            b = KTT > 0 ? Math.max(0, Math.min(a, -(gT + a * KNT) / KTT)) : 0
        }
        // the lattice's reaction (in full: what the obstacle pushed on it), for the step's report
        hit.impulse = rotate(q, J); hit.point = pw; hit.pushes = r.pushes
        // the closing left at the pushes (m/s): their impulse-weighted mean, from the rate after the reaction
        const jn = len3(JNw), after = jn > 0 ? -(gN + a * KNN + b * KNT) / jn : 0
        if (!(a > 0)) return after
        const Jw = add3(scale3(JNw, a), scale3(JTw, b)), Lw = add3(scale3(LNw, a), scale3(LTw, b))
        // the moment about the frame's origin (the body's translation), moved to the centre of mass
        E.applyImpulse(body, Jw)
        E.applyTorqueImpulse(body, add3(Lw, cross3(sub3(t, bc), Jw)))
        if (moving) {
            E.applyImpulse(moving, scale3(Jw, -1))
            E.applyTorqueImpulse(moving, scale3(add3(Lw, cross3(sub3(t, oc!), Jw)), -1))
        }
        return after
    }

    /** The closing speed at a crush's contact (m/s, positive: the body moves into the obstacle). */
    private _closing(c: Crush<C, B>) {
        const E = this.engine, body = this.owner.body, t = v3(E.translation(body)), q = E.rotation(body)
        const pw = add3(t, rotate(q, c.point)), nw = rotate(q, c.normal)
        const vb = v3(E.velocityAtPoint(body, pw)), vo = c.body ? v3(E.velocityAtPoint(c.body, pw)) : {x: 0, y: 0, z: 0}
        return -dot3(sub3(vb, vo), nw)
    }

    /** A crush's impulse on the hull in a step (world), for its report: the lattice's reaction and a stop's. */
    private _reportCrush(c: Crush<C, B>, hit: CrushHit) {
        const jm = len3(hit.impulse)
        this.lastImpactStep = this.engine.steps
        this._s.log({step: this.engine.steps, points: hit.pushes ?? 0, impulse: jm, accepted: 1})
        // another damage body's colliders are replaced when its hull is rebuilt: its current one
        if (jm >= this._s.impactThreshold)
            this._s.emit({type: 'impact', kind: 'crush', other: c.car?.cells[0] ?? c.collider, impulse: jm, closing: hit.closing, point: hit.point!})
    }

    /**
     * The crush is at its limit: the closing speed at the contact is removed by one impulse along its normal, with
     * Coulomb friction against the slide at the point (at most the crush's friction times that impulse), as a rigid
     * contact would (the effective masses of both bodies at the point). Without the friction, a normal a few degrees off
     * the motion (a pole's pushes on its two flanks are never quite equal) turned the stop into a sideways kick: the car
     * slid on across the pole, into its notch.
     */
    private _stop(c: Crush<C, B>, closing: number): {impulse: V3, point: V3} | null {
        const E = this.engine, body = this.owner.body, t = v3(E.translation(body)), q = E.rotation(body)
        const pw = add3(t, rotate(q, c.point)), nw = rotate(q, c.normal)
        const moving = c.dynamic && c.body ? c.body : null
        const k = invEffectiveMass(E, body, pw, nw) + (moving ? invEffectiveMass(E, moving, pw, nw) : 0)
        if (!(k > 0)) return null
        const jn = closing / k
        let j = scale3(nw, jn)
        // the slide at the point (the relative velocity across the normal)
        const vb = v3(E.velocityAtPoint(body, pw)), vo = c.body ? v3(E.velocityAtPoint(c.body, pw)) : {x: 0, y: 0, z: 0}
        const vr = sub3(vb, vo), vt = sub3(vr, scale3(nw, dot3(vr, nw))), st = len3(vt)
        if (st > 1e-9) {
            const tw = scale3(vt, 1 / st)
            const kt = invEffectiveMass(E, body, pw, tw) + (moving ? invEffectiveMass(E, moving, pw, tw) : 0)
            if (kt > 0) j = sub3(j, scale3(tw, Math.min(st / kt, c.friction * jn)))
        }
        E.applyImpulseAtPoint(body, j, pw)
        if (moving) E.applyImpulseAtPoint(moving, scale3(j, -1), pw)
        return {impulse: j, point: pw}
    }

    /**
     * After the reactions (and a hull rebuild): resting crush contacts give each cell its contact back once it is clear
     * of the obstacle, and end when all are and the lattice sleeps (or the body has left the obstacle).
     */
    rest() {
        const E = this.engine
        for (const c of [...this._crushes]) {
            if (c.phase !== 'rest') continue
            for (const cell of this.cells) if (c.off.has(E.colliderId(cell)) && !this._overlaps(cell, c)) c.off.delete(E.colliderId(cell))
            if (!c.off.size && (this.owner.damage.asleep || !this._near(c, CLEAR_DISTANCE))) this._endCrush(c)
        }
    }

    /** The cells whose contact with a crush's obstacle is off: all while it crushes, those still inside it after. */
    private _setOff(c: Crush<C, B>) {
        const E = this.engine
        c.off = new Set(this.cells.filter(cell => c.phase === 'crush' || this._overlaps(cell, c)).map(cell => E.colliderId(cell)))
    }

    /** The obstacle's colliders (another damage body: its hull's). */
    private _obstacleColliders(c: Crush<C, B>) {
        return c.car ? c.car.cells : this.engine.colliderValid(c.collider) ? [c.collider] : []
    }

    /**
     * Before each step (after the search, which may start crushes): each crush's contact reported by one collider pair
     * (see DamageContacts) while any hull cell's contact with it is off. A pair is kept while its two colliders
     * are there and the cell's contact is still off (a crush's point moves each step: picked again each step, the pair
     * would end and begin as it moves), else picked again: the hull rebuilt on either side (the old cells are gone).
     */
    reportContacts() {
        if (!this.owner.contacts) return
        const E = this.engine
        for (const c of this._crushes) {
            const h = c.held
            const keep = h && this._cellIds.has(E.colliderId(h.cell)) && c.off.has(E.colliderId(h.cell)) && E.colliderValid(h.cell) && E.colliderValid(h.other) &&
                (c.car ? c.car._cellIds.has(E.colliderId(h.other)) : h.other === c.collider)
            if (!keep) this._report(c, this._crushPair(c))
        }
    }

    /** Reports a crush's pair (null: none): the new one held, then the old one released. */
    private _report(c: Crush<C, B>, pair: Crush<C, B>['held']) {
        const h = c.held, r = this.owner.contacts
        if (h === pair) return
        c.held = pair
        if (!r) return
        if (pair) {
            try { r.hold(pair.cell, pair.other, c.hit ?? undefined) } catch (e) { console.error('DamageCrush: contacts.hold failed', e) }
            c.hit = null
        }
        if (h) try { r.release(h.cell, h.other) } catch (e) { console.error('DamageCrush: contacts.release failed', e) }
    }

    /** The pair that stands for a crush's contact: the cell (contact off) nearest its point and the obstacle's collider. */
    private _crushPair(c: Crush<C, B>): Crush<C, B>['held'] {
        const E = this.engine
        let cell: C | null = null, best = Infinity
        this.cells.forEach((co, k) => {
            if (!c.off.has(E.colliderId(co))) return
            const d = len3(sub3(this._centers[k], c.point))
            if (d < best) { best = d; cell = co }
        })
        if (!cell) return null
        if (!c.car) return E.colliderValid(c.collider) ? {cell, other: c.collider} : null
        // the other's cell nearest the point (in its body's frame)
        const body = this.owner.body, t = E.translation(body), q = E.rotation(body), ob = c.car.owner.body
        const pw = add3(v3(t), rotate(q, c.point)), po = rotate(conj(E.rotation(ob)), sub3(pw, v3(E.translation(ob))))
        let other: C | null = null
        best = Infinity
        c.car.cells.forEach((co, k) => {
            const d = len3(sub3(c.car!._centers[k], po))
            if (d < best) { best = d; other = co }
        })
        return other ? {cell, other} : null
    }

    /** Whether a hull cell is inside a crush's obstacle deeper than `restSlop`. */
    private _overlaps(cell: C, c: Crush<C, B>) {
        for (const oc of this._obstacleColliders(c)) {
            const sc = this.engine.closestPoints(cell, oc, 0)
            if (sc && sc.distance < -this.contact.restSlop) return true
        }
        return false
    }

    /** Whether any hull cell is within `distance` of a crush's obstacle. */
    private _near(c: Crush<C, B>, distance: number) {
        for (const oc of this._obstacleColliders(c)) for (const cell of this.cells) if (this.engine.closestPoints(cell, oc, distance)) return true
        return false
    }

    private _endCrush(c: Crush<C, B>) {
        const E = this.engine
        if (c.phase === 'crush') this._s.emit({type: 'crushEnd', other: c.car?.cells[0] ?? c.collider, reason: 'removed'})
        this._report(c, null)
        this.owner.damage.releaseObstacle(c.key)
        this._crushes.splice(this._crushes.indexOf(c), 1)
        if (this._byCollider.get(E.colliderId(c.collider)) === c) this._byCollider.delete(E.colliderId(c.collider))
        if (c.car && this._byBody.get(E.bodyId(c.car.owner.body)) === c) { this._byBody.delete(E.bodyId(c.car.owner.body)); c.car._against.delete(this) }
    }

    /**
     * Ends the other damage bodies' crushes against this one (their crushEnd 'removed', their contacts released): this
     * crush goes (its adapter disposed) while its rigid body may stay (an adapter rebuilt on the same body). Left on,
     * their crush kept this one, and a new crush on that body took up their pair with it.
     */
    endPeers() {
        const id = this.engine.bodyId(this.owner.body)
        for (const peer of [...this._against]) {
            const c = peer._byBody.get(id)
            if (c && c.car === this) peer._endCrush(c)
            else this._against.delete(peer)
        }
    }

    /** Ends every crush contact (a reset, a restore, a dispose). */
    endAll() {
        while (this._crushes.length) this._endCrush(this._crushes[this._crushes.length - 1])
    }
}

/** A symmetric 3x3 matrix (a body's world inverse inertia) times a vector. */
function mulSym(I: SymMat3, v: V3): V3 {
    return {x: I.m11 * v.x + I.m12 * v.y + I.m13 * v.z, y: I.m12 * v.x + I.m22 * v.y + I.m23 * v.z, z: I.m13 * v.x + I.m23 * v.y + I.m33 * v.z}
}

/** The inverse effective mass of a body at a world point along a unit direction: 1/m + (r x n) . I^-1 (r x n). */
function invEffectiveMass<C, B>(E: DamageEngine<C, B>, b: B, p: V3, n: V3) {
    const c = E.worldCom(b), r = {x: p.x - c.x, y: p.y - c.y, z: p.z - c.z}, rn = cross3(r, n)
    const I = E.invInertia(b)
    const ix = I.m11 * rn.x + I.m12 * rn.y + I.m13 * rn.z
    const iy = I.m12 * rn.x + I.m22 * rn.y + I.m23 * rn.z
    const iz = I.m13 * rn.x + I.m23 * rn.y + I.m33 * rn.z
    return E.invMass(b) + rn.x * ix + rn.y * iy + rn.z * iz
}
