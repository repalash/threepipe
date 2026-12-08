import type {BodyOptions, RAPIER, RapierPhysics} from '@threepipe/rapier'
import {buildShellLattice, DamageLattice, DamageSolverOptions, DamageState, IntruderShape, ObstacleReaction, ShellLattice, ShellLatticeOptions} from '../lattice'
import type {PartSpec} from '../body'
import {applyContact, CONTACT, damageReadouts, END_FACE, lightObstacleCap} from '../contract'
import {cross3, norm, Q4, qmul, rotate, V3} from './math'
import {DEFAULT_HULL_GROUPS, RapierDamageParts} from './RapierDamageParts'
import type {PartState} from './RapierDamageParts'
import {erodedHull, hullPlanes} from './hull'

/** The impact {@link RapierDamageBody.handleImpact} reads: `@threepipe/rapier`'s `Impact` fits it. */
export interface DamageImpact {
    collider1: RAPIER.Collider
    collider2: RAPIER.Collider
    /** The pair's impulse in this step (N s). */
    impulse: number
    /** The sum of the pair's contact forces (N), the force on collider2. */
    totalForceVector: V3
}

/** An impact on the hull as the damage measures it (the damage body's `impact` event). */
export interface HullImpact {
    other: RAPIER.Collider
    /** The impulse on the body in this event (N s): a rigid contact's (after the cap for light dynamic objects), or a
     * crush's in this step (the lattice's reaction). */
    impulse: number
    /** The closing speed along the impulse (m/s; at most `CONTACT.minClosing` is a push, not a hit). */
    closing: number
    /** The impulse-weighted contact centre (world). */
    point: V3
}

/** Contact data per impact event or crush step fed to the lattice (a debug read-out, see RapierDamageBody.fed). */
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
    /** Report hull impacts above this impulse per step (N s, default 200): a rigid impact's (an obstacle's contacts with
     * all the hull's cells in the step together), or a crush's per step. The cells raise contact events at any force, so
     * an obstacle's share on each cell is not lost before they are added up. */
    impactThreshold?: number
    friction?: number
    restitution?: number
    /** The hull's grid: cells along the body (default 5) and across it (default 3), overlapping by `overlap` (m); the
     * cells' edges and corners rounded by `rounding` (m, default {@link RapierDamageBody.HULL_ROUNDING}; 0: plain convex
     * hulls). */
    hull?: {slices?: number, across?: number, overlap?: number, rounding?: number}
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
    /** {@link RapierDamageBody.heldBy} from the start. */
    heldBy?: (collider: RAPIER.Collider) => number | null
    /** {@link RapierDamageBody.contacts} from the start. */
    contacts?: RapierDamageContacts | null
}

/**
 * Where a crush reports the contact it turns off ({@link RapierDamageBody.contacts}): the hull's contact with the
 * obstacle is off while the lattice carries it, so the physics engine sees no touch there. One collider pair per crush
 * stands for it: a hull cell whose contact is off (the one nearest the crush's point when it is picked) and the obstacle's
 * collider (another damage body: its cell nearest that point). `hold` when the crush starts (with the hit: the contact's
 * point, the normal out of the hull towards the obstacle, the closing speed) or its pair changes (a hull rebuilt on
 * either side), before the step; `release` the pair it replaced, and when the crush ends. The RapierPhysicsPlugin's
 * `holdContact` / `releaseHeldContact` take these (VehicleDamagePlugin sets them), so the car's touch and hit events go on
 * through a crush.
 */
export interface RapierDamageContacts {
    hold(cell: RAPIER.Collider, other: RAPIER.Collider, hit?: {point: V3, normal: V3, speed: number}): void
    release(cell: RAPIER.Collider, other: RAPIER.Collider): void
}

/** The events of a {@link RapierDamageBody} ({@link RapierDamageBody.addEventListener}). */
export interface RapierDamageBodyEventMap {
    /** An impact on the hull with an impulse over `impactThreshold`, whether it dents or not (hit feedback, sounds): a
     * rigid impact once per obstacle and step (its contacts with the hull's cells together), a crush each step. */
    impact: HullImpact & {type: 'impact', kind: 'rigid' | 'crush'}
    /** A crush starts against `other` (or starts again against an obstacle resting on the dented body). */
    crushStart: {type: 'crushStart', other: RAPIER.Collider, point: V3}
    /** A crush ends: the obstacle stopped closing, the crush reached its limit (a rigid block, the backstop), or the
     * obstacle went (removed, a reset). */
    crushEnd: {type: 'crushEnd', other: RAPIER.Collider, reason: 'stopped' | 'limit' | 'removed'}
    /** A loose panel changed state (its body: null once it is back on). */
    partChanged: {type: 'partChanged', id: string, state: PartState, body: RAPIER.RigidBody | null}
    /** The lattice settled (asleep) after moving: the damage is final until the next hit. */
    settled: {type: 'settled'}
    /** The damage was repaired ({@link RapierDamageBody.reset}, {@link RapierDamageBody.repairRegion}; not a
     * `restore`, which may as well bring damage back). */
    repaired: {type: 'repaired'}
}

/** A contact point (body frame) and its impulse (N s). */
interface P {p: V3, j: number}

/** An obstacle's shape in its collider's frame (a box: a cuboid, or a slab for shapes without a closed form), or
 * another damage body's hull box ('car', posed with that body each step). */
type ColliderShape =
    | {kind: 'box', center: V3, axes: [V3, V3, V3], half: V3, slab?: boolean}
    | {kind: 'cylinder', halfHeight: number, radius: number}
    | {kind: 'ball', radius: number}
type LocalShape = ColliderShape | {kind: 'car'}

/** What stops the body in a crush: see {@link RapierDamageBody._classify}. */
interface ObstacleClass {
    /** Its body (null: a collider without one, part of the fixed world). */
    body: RAPIER.RigidBody | null
    car: RapierDamageBody | null
    /** It moves under the reaction (a dynamic body): it takes the opposite impulse. */
    dynamic: boolean
}

/**
 * An obstacle the body crushes against (see the core's contract): the lattice carries the contact, the hull's contact
 * with it is off for the cells in `off`.
 */
/** A crush's impulse on the hull in a step (world), the impulse-weighted point of its pushes (or the stop's) and
 * the closing speed before it. */
interface CrushHit {impulse: V3, point: V3 | null, closing: number, pushes?: number}

interface Crush extends ObstacleClass {
    /** The lattice's obstacle key. */
    key: number
    /** The collider that started it (another car: its body's colliders all count). */
    collider: RAPIER.Collider
    /** 'crush' while it closes; 'rest' once it has stopped (the lattice still keeps the nodes out of it). */
    phase: 'crush' | 'rest'
    local: LocalShape
    /** Its shape in the body's frame at the start of the step (where the lattice sweeps it from). */
    shape: IntruderShape
    /** The hull cells (collider handles) whose contact with it is off. */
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
    pair?: CrushPair
    /** Against another damage body: the plane across the crush's direction where this side's share ends (in the other's
     * frame: nx, ny, nz, d), as the last step of the crush left it, and at rest the same plane through this side's dented
     * surface (see _shapeNow). */
    cut?: number[]
    restCut?: number[] | null
    /** The collider pair that stands for its contact (see RapierDamageContacts), null: none reported. */
    held: {cell: RAPIER.Collider, other: RAPIER.Collider} | null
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
    /** The hull's vertices (body frame) and Rapier's shape of them (whether the two are clear of each other). */
    vertices: Float32Array
    shape: RAPIER.ConvexPolyhedron
    /** Its face planes (body frame): nx, ny, nz, d per face (see IntruderShape's hull), and its bounds (the box the
     * overlap is measured with while crushing). */
    planes: Float64Array
    lo: V3
    hi: V3
}

interface CrushPair {
    /** The two bodies; index 0 started it. */
    sides: [RapierDamageBody, RapierDamageBody]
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

/** A manifold point's weight in a clustered contact pair (see handleImpact): how far it is inside this (m). */
const CLUSTER_TOUCH = 0.01
/** After an impact, the velocity from before it is kept this long (s): the crush runs on after the body stopped. */
const PRE_IMPACT_WINDOW = 0.3
/** The fastest other body the contact search looks out for (m/s, relative): a crush starts the step the hull would
 * first touch the obstacle, so the search covers what the two can close in a step. */
const DETECT_SPEED = 40
/** Slack of the contact search (m): a contact this far beyond what the step closes still starts the crush. */
const DETECT_MARGIN = 0.005
/** Vertices of an eroded hull cell closer than this (m) are merged (see `_cellDesc`). */
const CORE_MERGE = 0.001
/** Closer than this (m), a cell touches the obstacle: its closest points' normal is not reliable. */
const DETECT_TOUCH = 0.001
/** The share of a crush's summed reactions kept per step, for its normal: the last few steps count. */
const NORMAL_DECAY = 0.8
/** The summed reactions a crush starts with, along the contact's normal (N s): the first pushes don't turn it alone. */
const NORMAL_PRIOR = 100
/** A resting crush contact whose cells are all clear of its obstacle ends once the lattice sleeps or the hull is this
 * far from it (m). */
const CLEAR_DISTANCE = 0.25

const add3 = (a: V3, b: V3): V3 => ({x: a.x + b.x, y: a.y + b.y, z: a.z + b.z})
const sub3 = (a: V3, b: V3): V3 => ({x: a.x - b.x, y: a.y - b.y, z: a.z - b.z})
const scale3 = (a: V3, k: number): V3 => ({x: a.x * k, y: a.y * k, z: a.z * k})
const dot3 = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z
const len3 = (a: V3) => Math.hypot(a.x, a.y, a.z)
const conj = (q: Q4): Q4 => ({x: -q.x, y: -q.y, z: -q.z, w: q.w})
const v3 = (v: V3): V3 => ({x: v.x, y: v.y, z: v.z})

/** A body's motion: linear and angular velocity, and its centre of mass (world). */
interface Motion {v: V3, w: V3, com: V3}
const motionOf = (b: RAPIER.RigidBody): Motion => ({v: v3(b.linvel()), w: v3(b.angvel()), com: v3(b.worldCom())})
/** The velocity of the point at `p` (world) moving with the body: v + w x (p - com). */
const pointVelocity = (m: Motion, p: V3): V3 => add3(m.v, cross3(m.w, sub3(p, m.com)))

/**
 * A Rapier body with soft-body damage: the damage lattice in its local frame, stepped with the world, its collider rebuilt
 * from the dented lattice, and its crashes run through its crush. Built on `@threepipe/rapier`'s {@link RapierPhysics}
 * (any Rapier build: pass the deterministic one for repeatable results across machines).
 *
 * - Collider: convex hulls of the outer lattice nodes in a grid of cells along and across the body (a compound, so a
 *   crushed front is not filled in as one convex hull would). Rebuilt from the dented nodes when a crush ends and when
 *   the lattice falls asleep, not while it crushes.
 * - Crushes (the core's contract): before each step, the obstacles the hull would first touch in it are found (the
 *   static world, another damage body, a tracked or heavy body; closing faster than `crushSpeed`). From
 *   then on the hull does not collide with that obstacle (`RapierPhysics.contactFilters`); the obstacle, where it
 *   really is, is pressed into the lattice each step, and the reaction of the nodes it pushes is applied to the body
 *   (and its opposite to a moving obstacle) at their positions, so the car moves on through its crush, decelerated by
 *   its structure, and an off-centre hit turns it. When it has stopped (or the crush is at its limit, then stopped as
 *   by a rigid contact), the hull is rebuilt from the dented nodes and its contact turned on again where it is clear
 *   of the obstacle: the dented nose rests against it.
 * - Rigid impacts (light dynamic bodies: a cone, a crate): call {@link handleImpact} for every impact event
 *   (`physics.onImpact(e => body.handleImpact(e))`, or a {@link DamageRoster} for several bodies). The contact
 *   manifolds of the pair give the impulse (capped by what the light body can deliver), its direction and the points;
 *   the obstacle's shape intrudes into the lattice at the closing speed; the footprint splat is the fallback (the
 *   core's `applyContact`). Impacts with obstacles that crush are only reported (the `impact` event).
 * - Before each fixed step (a `beforeStep` hook): the contacts that start a crush in it are searched. After it (an
 *   `afterStep` hook, after the impact events): the crush contacts are pressed, the lattice steps, their reactions are
 *   applied (they act in the next step), loose parts update, and the hull is rebuilt when a crush ended or the lattice
 *   settled.
 *
 * Frame: the lattice's (+z forward, +y up, the origin on the ground under the middle of the car), the body's local
 * frame.
 */
export class RapierDamageBody {
    readonly lattice: ShellLattice
    damage: DamageLattice
    readonly body: RAPIER.RigidBody
    /** The hull's colliders (rebuilt when a crush ends and when the lattice settles). */
    colliders: RAPIER.Collider[] = []
    /** Bumped each time the lattice moved (re-skin the meshes when it changes). */
    version = 0
    /** The last {@link RapierDamageBody.FED_LOG} impacts and crush steps fed to the lattice, oldest first (a debug
     * read-out; cleared by reset). */
    readonly fed: FedImpact[] = []
    /** How many entries {@link fed} keeps. */
    static FED_LOG = 256
    /** Loose panels (hinges, mounts), if any. */
    readonly parts: RapierDamageParts
    /** A rigid impact uses the obstacle's shape as an intruder (else only the footprint splat). */
    intruders = true
    /**
     * Whether a dynamic collider's body is held by load-limited joints that give no momentum back (a guard rail piece
     * on its posts), as the key of the obstacle it is part of (a rail run: its pieces are one obstacle; negative, apart
     * from the collider handles other obstacles are keyed by); null: not held.
     * Such a body stays a rigid contact, never a crush: what stops the car is its joints, and only the solver loads them
     * in the step (a crush's reaction, applied after the step, threw a 10 kg rail piece off at 75 m/s, its yielding
     * joints could not hold it, the crush read the piece as moving away and ended, and the car went on into the rail,
     * onto a post: at 25 deg stopped instead of turned along it). The impulse the solver applied is its real load, so its
     * own mass does not cap it; it closes at the car's speed against the world its joints hold it to (its own motion is
     * its giving way); and its hit adds up over its pieces and steps as one obstacle (`spread`).
     */
    heldBy: ((collider: RAPIER.Collider) => number | null) | null = null
    /**
     * Where the crushes report the contacts they turn off (see {@link RapierDamageContacts}); null: not reported (the
     * physics engine sees no touch between the hull and an obstacle it crushes). Set it before the first crush.
     */
    contacts: RapierDamageContacts | null = null
    /**
     * The other damage body a rigid body is, if any (a {@link DamageRoster} sets it). Two damage bodies crush each other:
     * each presses the other's hull box into its lattice (each to the middle of their overlap), and they share the
     * reactions so that momentum is conserved.
     */
    carOf: ((body: RAPIER.RigidBody) => RapierDamageBody | null) | null = null
    /** The body's velocity before the latest impact (what a torn-off panel carries on with). */
    preImpactVelocity: V3 = {x: 0, y: 0, z: 0}
    /** Where the contact parameters come from (the core's defaults, with the options' overrides). */
    readonly contact: typeof CONTACT

    private readonly _stepHook: () => void
    private readonly _detectHook = () => {
        this._detect()
        this._reportCrushes()
    }
    private readonly _ownsBody: boolean
    private readonly _o: RapierDamageBodyOptions
    /** The body's velocity before the current step (recorded by the contact search, before the step). */
    private _vCar: V3 = {x: 0, y: 0, z: 0}
    /** The body's motion before the current step: linear and angular velocity, centre of mass (world). */
    private _mCar: Motion = {v: {x: 0, y: 0, z: 0}, w: {x: 0, y: 0, z: 0}, com: {x: 0, y: 0, z: 0}}
    private _hullBox: {center: V3, half: V3} = {center: {x: 0, y: 0, z: 0}, half: {x: 0, y: 0, z: 0}}
    /** Each hull cell's collider (null: too few points or no volume) and the points it was built from (see _rebuildHull). */
    private _cellColliders: (RAPIER.Collider | null)[] = []
    private readonly _hullListeners = new Set<(body: RapierDamageBody) => void>()
    private readonly _listeners = new Map<string, Set<(e: never) => void>>()

    /** Listens to an event ({@link RapierDamageBodyEventMap}). A listener that throws is reported, the others still run. */
    addEventListener<K extends keyof RapierDamageBodyEventMap>(type: K, listener: (e: RapierDamageBodyEventMap[K]) => void) {
        let set = this._listeners.get(type)
        if (!set) this._listeners.set(type, set = new Set())
        set.add(listener)
    }

    removeEventListener<K extends keyof RapierDamageBodyEventMap>(type: K, listener: (e: RapierDamageBodyEventMap[K]) => void) {
        this._listeners.get(type)?.delete(listener)
    }

    private _emit<K extends keyof RapierDamageBodyEventMap>(e: RapierDamageBodyEventMap[K] & {type: K}) {
        const set = this._listeners.get(e.type)
        if (!set?.size) return
        for (const l of [...set]) {
            try {
                (l as (e: RapierDamageBodyEventMap[K]) => void)(e)
            } catch (err) {
                console.error(`RapierDamageBody: a ${e.type} listener threw`, err)
            }
        }
    }

    /**
     * Calls `listener` after each hull rebuild (after `onHull`), until the returned function is called. The hull's
     * colliders are new then: code that registered them (the physics plugin's `adoptBody`) registers them again here.
     */
    addHullListener(listener: (body: RapierDamageBody) => void): () => void {
        this._hullListeners.add(listener)
        return () => { this._hullListeners.delete(listener) }
    }
    private _cellPoints: (number[] | null)[] = []
    private _lastImpactStep = -100
    private readonly _tracked: RAPIER.RigidBody[] = []
    private readonly _preImpactSteps: number
    /** The crush contacts in the order they started, and their lookup by the obstacle's collider (another damage body:
     * by its rigid body). */
    private readonly _crushes: Crush[] = []
    private readonly _byCollider = new Map<number, Crush>()
    private readonly _byBody = new Map<number, Crush>()
    /** The motion before the step of each dynamic body near the hull (recorded by the contact search before the step): a
     * rigid impact's closing speed and momentum cap use it, the obstacle's motion after the step being its bounce. */
    private readonly _vBefore = new Map<number, Motion>()
    /** The step's rigid impacts by obstacle: its rigid body (`b<handle>`: a compound's colliders together), or a collider
     * without one (`c<handle>`); with the impulse each of its colliders delivered (see handleImpact). */
    private readonly _impacts = new Map<string, {colliders: Map<number, {co: RAPIER.Collider, j: number}>, points: P[], n: V3}>()
    private _crushKey = 0
    /** The hull's collider handles. */
    private _cells = new Set<number>()
    /** The centre of each hull cell's points (body frame), and the points, by `colliders`' order. */
    private _cellCenters: V3[] = []
    private _cellPointsOf: number[][] = []
    /** The contact filter: drops the pairs of a hull cell and an obstacle it crushes (decided before the step). */
    private readonly _filter = (c1: number, c2: number, b1: number | null, b2: number | null) => {
        if (!this._crushes.length) return true
        let cell: number, oc: number, ob: number | null
        if (this._cells.has(c1)) { cell = c1; oc = c2; ob = b2 } else if (this._cells.has(c2)) { cell = c2; oc = c1; ob = b1 } else return true
        const cr = this._byCollider.get(oc) ?? (ob !== null ? this._byBody.get(ob) : undefined)
        return !cr || !cr.off.has(cell)
    }

    constructor(readonly physics: RapierPhysics, readonly options: RapierDamageBodyOptions) {
        this._o = options
        const L = options.lattice
        this.lattice = (L as ShellLattice).restPos ? L as ShellLattice : buildShellLattice(L as ShellLatticeOptions)
        this.damage = new DamageLattice(this.lattice, options.solver)
        this.contact = {...CONTACT, ...options.contact}
        this._preImpactSteps = Math.round(PRE_IMPACT_WINDOW / physics.dt)
        this._ownsBody = !options.body
        // the adapter's defaults under the caller's options (a position alone keeps CCD on: a fast light prop is a rigid
        // contact, which tunnels without it)
        this.body = options.body ?? physics.createBody({ccd: true, angularDamping: 0.05, ...options.bodyOptions})
        this._rebuildHull(this.lattice.restPos)
        this.parts = new RapierDamageParts(this, options.parts ?? [], (id, state, body) => this._emit({type: 'partChanged', id, state, body}))
        if (options.heldBy) this.heldBy = options.heldBy
        if (options.contacts) this.contacts = options.contacts
        // after each fixed step, after its impact events (the rigid impacts were fed then): the lattice follows the step
        // just done, so its nodes match the body's pose as it is drawn, and the reactions act in the next step
        this._stepHook = () => {
            const wasAwake = !this.damage.asleep
            this._applyImpacts()
            this._pressCrushes()
            if (!this.damage.asleep) this._updateFloor()
            if (this.damage.step(this.physics.dt)) { this.version++; this.parts.update() }
            const ended = this._react()
            // the panels come loose once the crush is over (parts.update waits for it)
            if (ended) this.parts.update()
            // a crush ended, or the lattice settled: the collider takes the dented shape (else loose panels rest on, and
            // later hits meet, the undamaged hull: a torn-off hood floated over a crushed front)
            if (ended || wasAwake && this.damage.asleep) this._rebuildHull(this.damage.positions)
            if (wasAwake && this.damage.asleep) this._emit({type: 'settled'})
            this._restCrushes()
            this.parts.tick()
        }
        physics.afterStep.push(this._stepHook)
        // before each step, with the velocities it will integrate (set by anything since the last one): the obstacles the
        // hull would first touch in it start a crush
        physics.beforeStep.push(this._detectHook)
        physics.contactFilters.push(this._filter)
    }

    /** The hull's friction. */
    private get _friction() { return this._o.friction ?? 0.5 }

    /** The body's velocity before the current step (another body's closing speed against this one). */
    get velocityBefore(): Readonly<V3> { return this._vCar }
    /** The velocity before the current step of the body's point at `p` (world): its spin included. */
    velocityBeforeAt(p: V3): V3 { return pointVelocity(this._mCar, p) }
    /** The hull's bounds in the body's frame (as the hull was last built: dented once a crush settles). */
    get hullBox(): Readonly<{center: V3, half: V3}> { return this._hullBox }
    /** The physics step count when the body last took an impact (its hull or a panel; -100: none since the reset). */
    get lastImpactStep() { return this._lastImpactStep }
    /** Obstacles the lattice carries the contact with: crushing, or resting against the dented body. */
    get numCrushes() { return this._crushes.length }
    /** Whether a crush is in progress (an obstacle is still closing). */
    get crushing() { return this._crushes.some(c => c.phase === 'crush') }

    /**
     * A dynamic body driven into this one (a crash-test sled, a ram): an obstacle that crushes whatever its mass (else
     * a body lighter than `CONTACT.heavyShare` of this one is knocked away by the rigid contact).
     */
    trackObstacle(body: RAPIER.RigidBody) {
        if (!this._tracked.includes(body)) this._tracked.push(body)
    }

    untrackObstacle(body: RAPIER.RigidBody) {
        const i = this._tracked.indexOf(body)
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
        const qi = conj(q)
        const normal = rotate(qi, {x: hit.normal.x, y: hit.normal.y, z: hit.normal.z})
        const point = rotate(qi, {x: c.x - t.x, y: c.y - hit.timeOfImpact - t.y, z: c.z - t.z})
        this.damage.floor = {normal, offset: normal.x * point.x + normal.y * point.y + normal.z * point.z}
    }

    /** Default hull grid: cells along the body and across it, and their overlap (m). */
    static readonly SLICES = 5
    static readonly ACROSS = 3
    static readonly SLICE_OVERLAP = 0.12
    /**
     * The hull cells' rounding (m): each is a round convex hull, the hull of its points eroded by this and rounded by it,
     * so its faces stay where the points' hull has them. Rapier takes a convex polyhedron's contact normal with another
     * convex shape from GJK, and against a large one (a 100 m ground box) GJK finds no reliable direction while the two
     * touch: a plain hull cell sliding on the ground got normals up to 90 degrees off the ground's and kicks of kN s.
     * A round shape's contact runs GJK on its core, kept this far from what it touches (2 cm: at 1 cm a few kicks were
     * left at 80 km/h).
     */
    static readonly HULL_ROUNDING = 0.02

    /**
     * Replaces the body's collider with convex hulls of the outer lattice nodes at `positions`, one per cell of a grid
     * over the body's length and width (nodes picked by their rest position, so a cell follows its own nodes as they
     * are crushed), with masses by node count. Across too: a pole's notch is in the middle of the width, and a
     * full-width slice filled it in. The crush contacts' cells are set again (see {@link _setOff}).
     */
    private _rebuildHull(positions: ArrayLike<number>) {
        const o = this._o, p = this.physics, R = p.R, rp = this.lattice.restPos, n = this.lattice.numOuter
        let zMin = Infinity, zMax = -Infinity, xMin = Infinity, xMax = -Infinity
        for (let i = 0; i < n; i++) {
            zMin = Math.min(zMin, rp[3 * i + 2]); zMax = Math.max(zMax, rp[3 * i + 2])
            xMin = Math.min(xMin, rp[3 * i]); xMax = Math.max(xMax, rp[3 * i])
        }
        const kz = o.hull?.slices ?? RapierDamageBody.SLICES, kx = o.hull?.across ?? RapierDamageBody.ACROSS
        const rounding = o.hull?.rounding ?? RapierDamageBody.HULL_ROUNDING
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
        const lo = {x: Infinity, y: Infinity, z: Infinity}, hi = {x: -Infinity, y: -Infinity, z: -Infinity}, cellCenters: V3[] = [], cellPoints: number[][] = []
        const total = cells.reduce((m, sl) => m + sl.length, 0)
        const mass = o.mass ?? 1200, groups = o.groups ?? DEFAULT_HULL_GROUPS
        const colliderOptions = {
            friction: this._friction, restitution: o.restitution ?? 0.05,
            // events at any force: an obstacle's contacts with several cells are added up before the threshold (handleImpact)
            membership: groups >>> 16 & 0xffff, filter: groups & 0xffff, impactThreshold: 0,
        }
        // only the cells whose points moved are built again: a cell of the same points would get the same collider (a
        // frontal crush moves 6-7 of the 15; building a cell's eroded, rounded hull was most of a rebuild's 20 ms)
        this.colliders = []
        for (let j = 0; j < cells.length; j++) {
            const sl = cells[j], was = this._cellColliders[j] ?? null, from = this._cellPoints[j] ?? null
            let cell = was
            if (!(was && was.isValid() && from && from.length === sl.length && from.every((v, i) => v === sl[i]))) {
                if (was?.isValid()) p.removeCollider(was, false)
                const desc = sl.length >= 12 ? this._cellDesc(sl, rounding) : null
                cell = desc ? p.addCollider(desc, {...colliderOptions, mass: mass * sl.length / total}, this.body) : null
                // the contact filter (Rapier asks it only for pairs with a hooked collider) on from the start, not turned
                // on when a crush starts: in the step it came on, a cell sliding on the ground got a contact normal 82
                // degrees off the ground's and 11 kN s, which stopped the plugin test's 50 km/h box car before the wall
                // (vehicle-damage-plugin.test.ts, the rebuilt body's hit); on all along, nothing over 1.5 kN s there. The
                // filter keeps every pair while there is no crush
                cell?.setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS)
                this._cellColliders[j] = cell
                this._cellPoints[j] = sl
            }
            if (!cell) continue
            this.colliders.push(cell)
            let cx = 0, cy = 0, cz = 0
            for (let i = 0; i < sl.length; i += 3) { cx += sl[i]; cy += sl[i + 1]; cz += sl[i + 2] }
            cellCenters.push({x: cx * 3 / sl.length, y: cy * 3 / sl.length, z: cz * 3 / sl.length})
            cellPoints.push(sl)
            // the hull's bounds: its shape when it hits another car (the hull's points are in the body's frame)
            for (let i = 0; i < sl.length; i += 3) {
                lo.x = Math.min(lo.x, sl[i]); lo.y = Math.min(lo.y, sl[i + 1]); lo.z = Math.min(lo.z, sl[i + 2])
                hi.x = Math.max(hi.x, sl[i]); hi.y = Math.max(hi.y, sl[i + 1]); hi.z = Math.max(hi.z, sl[i + 2])
            }
        }
        if (this.colliders.length) this._hullBox = {center: {x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2, z: (lo.z + hi.z) / 2}, half: {x: (hi.x - lo.x) / 2, y: (hi.y - lo.y) / 2, z: (hi.z - lo.z) / 2}}
        this._cells = new Set(this.colliders.map(c => c.handle))
        this._cellCenters = cellCenters
        this._cellPointsOf = cellPoints
        // Rapier updates a body's mass properties at its next step: until then the old cells and the new counted both
        // (2400 kg for a 1200 kg body), for anything that applies an impulse or reads the mass before it
        this.body.recomputeMassPropertiesFromColliders()
        for (const c of this._crushes) this._setOff(c)
        o.onHull?.(this)
        for (const l of this._hullListeners) l(this)
    }

    /**
     * A hull cell's collider: the convex hull of its points with its edges and corners rounded by `rounding` (see
     * {@link HULL_ROUNDING}); the plain hull when the cell is too thin for it (nothing left of it eroded), or when Rapier
     * can't build the rounded one.
     */
    private _cellDesc(points: number[], rounding: number) {
        const R = this.physics.R
        // the eroded corners' vertices within CORE_MERGE of each other merged: Rapier's hull of a cluster of vertices a
        // fifth of a millimetre apart was not a closed mesh, and it gave no shape
        const core = rounding > 0 ? erodedHull(points, rounding, CORE_MERGE) : null
        if (core) {
            const desc = R.ColliderDesc.roundConvexHull(Float32Array.from(core), rounding)
            // the shape Rapier builds for the collider (ColliderDesc doesn't check its points: one it can't build throws
            // in createCollider), built once here to see that it can
            const raw = desc?.shape.intoRaw()
            if (desc && raw) { raw.free(); return desc }
        }
        return R.ColliderDesc.convexHull(Float32Array.from(points))
    }

    /** Whether a collider handle is one of the hull's. */
    isHullCollider(handle: number) { return this._cells.has(handle) }

    /** A fresh, undamaged lattice and hull (a repair, a restart); loose parts back on, crush contacts ended. The body is
     * not moved. */
    reset() {
        this.parts.reset()
        this._endCrushes()
        this._impacts.clear()
        this.preImpactVelocity = {x: 0, y: 0, z: 0}
        this._lastImpactStep = -100
        this.damage = new DamageLattice(this.lattice, this._o.solver)
        this._rebuildHull(this.lattice.restPos) // the undamaged shape again
        this.version++
        this.fed.length = 0
        this._emit({type: 'repaired'})
    }

    /**
     * The damage now ({@link DamageLattice.snapshot}): the lattice's state. Loose panels are not in it: {@link restore}
     * puts them back on. Take it with the lattice asleep for the exact state.
     */
    snapshot(): DamageState {
        return this.damage.snapshot()
    }

    /**
     * Puts the damage of a {@link snapshot} back (the same lattice: throws for another's): the lattice asleep in that
     * state, the hull rebuilt from it, loose panels back on, crush contacts ended. The body is not moved.
     */
    restore(state: DamageState) {
        this.damage.restore(state)
        this.parts.reset()
        this._endCrushes()
        this._impacts.clear()
        this._rebuildHull(this.damage.positions)
        this.version++
    }

    /**
     * Repairs the damage within `radius` (m) of `center` (the body's frame) by `amount`
     * ({@link DamageLattice.repairRegion}); the hull takes the repaired shape. Returns the number of nodes moved.
     */
    repairRegion(center: V3, radius: number, amount = 1): number {
        const n = this.damage.repairRegion(center, radius, amount)
        if (n) {
            this._rebuildHull(this.damage.positions)
            this.version++
            this._emit({type: 'repaired'})
        }
        return n
    }

    /**
     * Stops stepping and removes what it made: the loose parts' bodies, the hull's colliders, and the body unless it was
     * given in the options. Newest first: Rapier reuses a removed arena index last-in first-out, and its results follow
     * the order of its arenas, so a world that goes on (a new body, a replay) gets the same indices for the same
     * creations and replays the same steps.
     */
    dispose() {
        const i = this.physics.afterStep.indexOf(this._stepHook)
        if (i >= 0) this.physics.afterStep.splice(i, 1)
        const d = this.physics.beforeStep.indexOf(this._detectHook)
        if (d >= 0) this.physics.beforeStep.splice(d, 1)
        const f = this.physics.contactFilters.indexOf(this._filter)
        if (f >= 0) this.physics.contactFilters.splice(f, 1)
        this.parts.dispose()
        this._endCrushes()
        this._impacts.clear()
        this._tracked.length = 0
        for (let k = this.colliders.length - 1; k >= 0; k--) this.physics.removeCollider(this.colliders[k], false)
        this.colliders = []
        this._cellColliders = []
        this._cellPoints = []
        this._cellPointsOf = []
        this._cells.clear()
        if (this._ownsBody) this.physics.removeBody(this.body)
    }

    /** Gameplay read-outs: the deepest dent, the front and rear crush, the key points (see `damageReadouts`). */
    readouts(endFace = END_FACE) { return damageReadouts(this.damage, endFace) }

    // ---------- crushes ----------

    /**
     * What a collider is to a crush: an obstacle that stops the body (the static world: a collider without a body, a
     * fixed or kinematic body; another damage body; a tracked body; a dynamic body of at least `heavyShare` of this body's
     * mass), or null (this body; a light dynamic body: the rigid contact knocks it away; a body held by joints, see
     * {@link heldBy}: the rigid contact, which the solver couples with its joints).
     */
    private _classify(co: RAPIER.Collider): ObstacleClass | null {
        const b = co.parent()
        if (!b) return {body: null, car: null, dynamic: false}
        if (b.handle === this.body.handle) return null
        if (!b.isDynamic()) return {body: b, car: null, dynamic: false}
        const car = this.carOf?.(b) ?? null
        if (car) return {body: b, car, dynamic: true}
        if ((this.heldBy?.(co) ?? null) !== null) return null
        if (this._tracked.some(t => t.handle === b.handle)) return {body: b, car: null, dynamic: true}
        if (b.mass() >= this.contact.heavyShare * this.body.mass()) return {body: b, car: null, dynamic: true}
        return null
    }

    /** Whether a contact with this normal (body frame, out of the body towards the obstacle) is on the body's underside:
     * within CONTACT.floorCone of straight down. */
    private _onFloor(n: V3) {
        const l = len3(n)
        return l > 0 && -n.y / l >= Math.cos(this.contact.floorCone * Math.PI / 180)
    }

    /** The crush contact with an obstacle's collider (another damage body: with its body), if any. */
    private _crushOf(co: RAPIER.Collider, car: RapierDamageBody | null) {
        return car ? this._byBody.get(car.body.handle) : this._byCollider.get(co.handle)
    }

    /** The hull's bounding radius about the centre of mass (m). */
    private _radius() {
        const hb = this._hullBox, c = this.body.localCom()
        return len3(hb.half) + len3(sub3(hb.center, c))
    }

    /**
     * Before the step: the obstacles the hull would first touch in it, closing faster than `crushSpeed`, start a crush
     * (or an obstacle resting against the body starts one again). The search: the colliders in the hull's box grown by
     * what the step can close, then each hull cell's contact with them (its normal and the velocities at its point).
     */
    /**
     * A body's motion in the coming step: its velocities, or for a position-driven kinematic body, the motion to its next
     * pose (`setNextKinematicTranslation` / `Rotation`: Rapier gives it that velocity only during the step, so before it
     * its velocities are the last step's, at rest for one just starting to move).
     */
    private _motion(b: RAPIER.RigidBody): Motion {
        if (b.bodyType() !== this.physics.R.RigidBodyType.KinematicPositionBased) return motionOf(b)
        const dt = this.physics.dt, t = v3(b.translation()), q = b.rotation(), t1 = v3(b.nextTranslation()), q1 = b.nextRotation()
        const com = v3(b.worldCom()), lc = rotate(conj(q), sub3(com, t)), com1 = add3(t1, rotate(q1, lc))
        // the rotation from q to q1 as an axis times its angle, over the step (the short way round)
        let dq = qmul(q1, conj(q))
        if (dq.w < 0) dq = {x: -dq.x, y: -dq.y, z: -dq.z, w: -dq.w}
        const s = Math.hypot(dq.x, dq.y, dq.z), angle = 2 * Math.atan2(s, dq.w), k = s > 1e-12 ? angle / s / dt : 2 / dt
        return {v: scale3(sub3(com1, com), 1 / dt), w: {x: dq.x * k, y: dq.y * k, z: dq.z * k}, com}
    }

    private _detect() {
        // the velocities this step integrates (set by anything since the last step: a respawn, a scripted throw)
        this._mCar = motionOf(this.body)
        this._vCar = this._mCar.v
        // the speed before an impact, remembered for a while after it (the crush runs on after the car has stopped): taken
        // before each step with no impact lately, before this one can start a crush (a car launched just before the step
        // it hits in has this speed, not the last step's)
        if (this.physics.steps - this._lastImpactStep > this._preImpactSteps) this.preImpactVelocity = this._vCar
        this._vBefore.clear()
        if (!this.colliders.length) return
        const p = this.physics, R = p.R, dt = p.dt, body = this.body
        const t = body.translation(), q = body.rotation(), v = body.linvel(), w = body.angvel(), hb = this._hullBox
        const rad = this._radius()
        const reach = (len3(v) + len3(w) * rad + DETECT_SPEED) * dt + DETECT_MARGIN
        const center = add3(v3(t), rotate(q, hb.center))
        const found: RAPIER.Collider[] = []
        p.world.intersectionsWithShape(center, q, new R.Cuboid(hb.half.x + reach, hb.half.y + reach, hb.half.z + reach), c => { found.push(c); return true },
            R.QueryFilterFlags.EXCLUDE_SENSORS, this._o.groups ?? DEFAULT_HULL_GROUPS, undefined, body)
        for (const co of found) {
            if (!co.isValid()) continue
            // every dynamic body in reach (DETECT_SPEED covers one closing at up to 40 m/s), light ones too
            const parent = co.parent()
            if (parent && parent.isDynamic() && !this._vBefore.has(parent.handle)) this._vBefore.set(parent.handle, motionOf(parent))
            const cls = this._classify(co)
            if (!cls) continue
            if (this._crushOf(co, cls.car)?.phase === 'crush') continue
            // the obstacle's motion in the step (a position-driven kinematic one's to its next pose)
            const ob = cls.body, om = ob ? this._motion(ob) : null
            const ov = om ? om.v : {x: 0, y: 0, z: 0}, ow = om ? om.w : {x: 0, y: 0, z: 0}
            // the most the two can close at any point of the hull: can't crush, skip the cells
            const oc = om ? om.com : center
            const most = len3(sub3(v3(v), v3(ov))) + len3(w) * rad + len3(ow) * (len3(sub3(v3(oc), center)) + rad)
            if (most <= this.contact.crushSpeed) continue
            let best: {point: V3, normal: V3, closing: number} | null = null
            for (let k = 0; k < this.colliders.length; k++) {
                const cell = this.colliders[k], cc = add3(v3(t), rotate(q, this._cellCenters[k]))
                const vc = pointVelocity(this._mCar, cc), vo = om ? pointVelocity(om, cc) : {x: 0, y: 0, z: 0}
                // does the cell come within DETECT_MARGIN of the obstacle in the step, moving as it does at its centre? (a
                // shape cast: its normal at the hit is exact, where the closest points' of two shapes a millimetre apart
                // were off by degrees against a large ground box, and a sliding car's speed along it read as closing). To
                // the margin, not to contact: a cell that ended the step just short of the obstacle (a body's CCD stops it
                // there, a millimetre off) was missed by the cast to contact in that step, and found touching it in the
                // next, with no normal to trust and no contact manifold yet: the GT3 RS met a 50 km/h wall as a rigid
                // contact (21 kN s in one step), no crush
                const hit = cell.castCollider(vc, co, vo, DETECT_MARGIN, dt, false)
                if (!hit) continue
                let point: V3, n: V3 | null
                // apart by more than the margin at the start: the normal at the hit; within it already (a cast that hits
                // at once), the closest points', or touching, the contact manifold's (see _contactNormal: a hit 0.1 mm
                // away gave one 50 degrees off the ground's)
                if (hit.time_of_impact > 0) {
                    // the obstacle's outward normal at the hit, reversed: a hull cell's rounded edge on a flat face (the
                    // nose settling on the ground) gave its own facet's normal, tilted forward, and the car's speed along
                    // the ground read as closing
                    const oq = co.rotation(), ot = v3(co.translation())
                    n = scale3(rotate(oq, v3(hit.normal2)), -1)
                    point = add3(add3(ot, rotate(oq, v3(hit.witness2))), scale3(vo, hit.time_of_impact))
                    // a box: from its own geometry (see _boxContact)
                    if (co.shapeType() === R.ShapeType.Cuboid) {
                        const bc = this._boxContact(k, co, vc, vo, hit.time_of_impact)
                        if (bc) { n = bc.normal; point = bc.point }
                    }
                } else {
                    // touching or overlapping already: the contact's normal (see _contactNormal)
                    const sc = cell.contactCollider(co, DETECT_MARGIN)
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
     * A hull cell's contact with a box collider at a cast's time of impact `toi` (each moving at its velocity, `vc` and
     * `vo`), from the two shapes' geometry: the cell's point nearest the box (its points' hull is the cell's surface) and
     * the box's outward normal there, reversed (world, out of the cell towards the box). A cast against a large box goes
     * through Parry's GJK, whose result there is rounding noise (the box's corners 100 m out): a nose pressed onto a 100 m
     * ground box met it along a normal 44 degrees off its face, at the box's centre 3 m from the car, and the crush into
     * the ground that started then stopped the car.
     */
    private _boxContact(k: number, co: RAPIER.Collider, vc: V3, vo: V3, toi: number): {normal: V3, point: V3} | null {
        const h = co.halfExtents(), pts = this._cellPointsOf[k]
        if (!h || !pts?.length) return null
        const t = v3(this.body.translation()), q = this.body.rotation(), oq = co.rotation(), oqi = conj(oq)
        const oc = add3(v3(co.translation()), scale3(vo, toi)), shift = scale3(vc, toi)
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
     * {@link HULL_ROUNDING}); else the closest points' while they are apart. The closest points of a cell touching a large
     * collider have no reliable normal, nor distance: a cell 0.5 mm over a 100 m ground box read 4.6 mm away along a
     * normal 84 degrees off vertical, which started a crush into the ground in a light prop's hit.
     */
    private _contactNormal(cell: RAPIER.Collider, co: RAPIER.Collider, sc: RAPIER.ShapeContact): V3 | null {
        let n: V3 | null = null
        this.physics.world.contactPair(cell, co, (m, flipped) => {
            if (n || !m.numContacts()) return
            const mn = m.normal(), s = flipped ? -1 : 1
            n = {x: mn.x * s, y: mn.y * s, z: mn.z * s}
        })
        if (n) return n
        return sc.distance > DETECT_TOUCH ? v3(sc.normal1) : null
    }

    /**
     * Starts a crush against an obstacle (or starts one again for an obstacle resting against the body): its contact
     * with every hull cell is off from this step. `point` and `normal` (world, out of the body towards the obstacle) are
     * the contact's. Another damage body starts its side of it too.
     */
    private _startCrush(co: RAPIER.Collider, cls: ObstacleClass, point: V3, normal: V3, closing: number) {
        const t = this.body.translation(), qi = conj(this.body.rotation())
        let c = this._crushOf(co, cls.car)
        const isNew = !c
        if (!c) {
            c = {...cls, key: ++this._crushKey, collider: co, phase: 'crush', local: cls.car ? {kind: 'car'} : this._localShape(co, point, normal),
                shape: null as unknown as IntruderShape, off: new Set(), normal: rotate(qi, scale3(normal, -1)), reactions: rotate(qi, scale3(normal, -NORMAL_PRIOR)),
                point: rotate(qi, sub3(point, v3(t))), friction: (this._friction + co.friction()) / 2, pushed: false,
                held: null, hit: {point, normal, speed: closing}}
            // the other body's side of the contact holds the split already, if it has started its crush
            if (cls.car) c.pair = cls.car._byBody.get(this.body.handle)?.pair ?? {sides: [this, cls.car], hulls: null, step: -1, overlap: 0,
                depth: [0, 0], w: [0.5, 0.5], reaction: [-1, -1], limited: [false, false]}
            this._crushes.push(c)
            if (cls.car) this._byBody.set(cls.car.body.handle, c)
            else this._byCollider.set(co.handle, c)
            c.shape = this._shapeNow(c)
        }
        if (c.phase !== 'crush' || isNew) this._emit({type: 'crushStart', other: cls.car?.colliders[0] ?? co, point})
        c.phase = 'crush'
        this._setOff(c)
        this._lastImpactStep = this.physics.steps
        // the other damage body crushes too (it may not have found the contact itself: its search is its own)
        const other = cls.car
        if (other && other._crushOf(this.colliders[0], this)?.phase !== 'crush' && this.colliders.length)
            other._startCrush(this.colliders[0], {body: this.body, car: this, dynamic: true}, point, scale3(normal, -1), closing)
    }

    /** The obstacle's shape in its collider's frame. A shape without a closed form (a triangle mesh, a convex hull) is a
     * slab 3 m wide and 1 m deep with its face at the contact `point`, across `normal` (world, towards it). */
    private _localShape(co: RAPIER.Collider, point: V3, normal: V3): ColliderShape {
        const T = this.physics.R.ShapeType
        switch (co.shapeType()) {
        case T.Cuboid: {
            const h = co.halfExtents()
            if (h) return {kind: 'box', center: {x: 0, y: 0, z: 0}, axes: [{x: 1, y: 0, z: 0}, {x: 0, y: 1, z: 0}, {x: 0, y: 0, z: 1}], half: v3(h)}
            break
        }
        case T.Cylinder: return {kind: 'cylinder', halfHeight: co.halfHeight(), radius: co.radius()}
        case T.Ball: return {kind: 'ball', radius: co.radius()}
        default: break
        }
        // an infinite plane is right for a flat floor but cut the full width of the car at a wall's corner
        const nn = norm(normal), t1 = Math.abs(nn.y) < 0.9 ? norm(cross3(nn, {x: 0, y: 1, z: 0})) : norm(cross3(nn, {x: 1, y: 0, z: 0}))
        const t2 = cross3(nn, t1), ot = co.translation(), oqi = conj(co.rotation())
        return {kind: 'box', center: rotate(oqi, sub3(add3(point, nn), v3(ot))), axes: [rotate(oqi, t1), rotate(oqi, t2), rotate(oqi, nn)], half: {x: 1.5, y: 1.5, z: 1}, slab: true}
    }

    /**
     * A crush obstacle's shape in the body's frame now. Another damage body (see CrushPair): while either side crushes,
     * its box moved back along the crush's direction so that it is in by this body's share of the boxes' overlap; at
     * rest, its hull cut through this body's dented surface.
     */
    private _shapeNow(c: Crush): IntruderShape {
        if (c.local.kind !== 'car') return this._inBodyFrame(c.local, c.collider)
        const t = v3(this.body.translation()), q = this.body.rotation(), qi = conj(q)
        // the hulls the contact started with (see CrushPair)
        const p = c.pair!, i = p.sides[0] === this ? 0 : 1
        const hulls = p.hulls ??= [p.sides[0]._pairHull(), p.sides[1]._pairHull()]
        const car = c.car!, ot = v3(car.body.translation()), oq = car.body.rotation(), other = hulls[1 - i], mine = hulls[i]
        const ax = (a: V3) => rotate(qi, rotate(oq, a))
        const axes: [V3, V3, V3] = [ax({x: 1, y: 0, z: 0}), ax({x: 0, y: 1, z: 0}), ax({x: 0, y: 0, z: 1})]
        const center = rotate(qi, sub3(ot, t))
        const other2 = p.sides[1 - i]._byBody.get(this.body.handle)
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
            if (p.step !== this.physics.steps) {
                p.step = this.physics.steps
                if (!mine.shape.intersectsShape(t, q, other.shape, ot, oq)) {
                    p.overlap = 0; p.depth = [0, 0]; p.w = [0.5, 0.5]; p.reaction = [-1, -1]; p.limited = [false, false]; p.hulls = null
                }
            }
            // the plane through this side's dented surface where the other meets it: its nodes inside the other's hull,
            // the frontmost of them along the crush's direction. Put where the crush's share ended, it was deeper than the
            // nodes (a box lets them out at its sides too): at rest it pushed them in, 16 cm more dent in a step
            if (c.cut && !c.restCut) {
                const dn = add3(add3(scale3(axes[0], -c.cut[0]), scale3(axes[1], -c.cut[1])), scale3(axes[2], -c.cut[2]))
                const P = other.planes, pos = this.damage.positions
                let top = -Infinity
                for (let k = 0; k < this.lattice.numOuter; k++) {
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
        if (p.step !== this.physics.steps) this._splitPair(p, overlap)
        const depth = Math.min(overlap, p.depth[i])
        // where the crush leaves the surface they meet on, in the other's frame, for the rest after (see above): a plane
        // across d, this body's share in (x = center + axes . l: -d . (axes . l) <= -(front - depth) + d . center)
        c.cut = [-a0, -a1, -a2, depth - front + dc]
        c.restCut = null
        return {kind: 'box', center: add3(cb, scale3(d, overlap - depth)), axes, half: ob.half}
    }

    /** This body's hull for a crush pair (see PairHull): the convex hull of its outer lattice nodes as they are now. */
    private _pairHull(): PairHull {
        const pos = this.damage.positions, n = this.lattice.numOuter
        const pts = new Float64Array(3 * n)
        for (let k = 0; k < 3 * n; k++) pts[k] = pos[k]
        const pl = hullPlanes(pts)
        if (!pl) throw new Error('RapierDamageBody: the lattice\'s outer nodes span no volume')
        // the hull's vertices: the nodes on a face plane (the rest are inside; Rapier builds its hull of what it is given)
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
        const vertices = Float32Array.from(verts)
        return {vertices, shape: new this.physics.R.ConvexPolyhedron(vertices, null), planes, lo: b.lo, hi: b.hi}
    }

    /** A side of a crush pair can crush on: its crush is on (closing) and not at its rigid frame. */
    private static _pairAble(p: CrushPair, i: 0 | 1) {
        const c = p.sides[i]._byBody.get(p.sides[1 - i].body.handle)
        return !!c && c.pair === p && c.phase === 'crush' && !p.limited[i]
    }

    /** A crush pair's split for this step, from the hulls' overlap now (see CrushPair); once per step, by the first side
     * to press. */
    private _splitPair(p: CrushPair, overlap: number) {
        const first = p.step < 0
        p.step = this.physics.steps
        if (first) {
            // nothing measured yet: the overlap the contact starts with is split evenly
            p.depth = [overlap / 2, overlap / 2]; p.overlap = overlap
            return
        }
        const a0 = RapierDamageBody._pairAble(p, 0), a1 = RapierDamageBody._pairAble(p, 1)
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
    private _inBodyFrame(L: ColliderShape, co: RAPIER.Collider): IntruderShape {
        const t = v3(this.body.translation()), qi = conj(this.body.rotation()), ot = v3(co.translation()), oq = co.rotation()
        const ax = (a: V3) => rotate(qi, rotate(oq, a))
        switch (L.kind) {
        case 'box': return {kind: 'box', center: rotate(qi, sub3(add3(ot, rotate(oq, L.center)), t)), axes: [ax(L.axes[0]), ax(L.axes[1]), ax(L.axes[2])], half: {...L.half}}
        case 'cylinder': return {kind: 'cylinder', center: rotate(qi, sub3(ot, t)), axis: ax({x: 0, y: 1, z: 0}), halfHeight: L.halfHeight, radius: L.radius}
        case 'ball': return {kind: 'ball', center: rotate(qi, sub3(ot, t)), radius: L.radius}
        }
    }

    /** Each step, before the lattice's: every crush obstacle pressed where it is now, swept from where it was. */
    private _pressCrushes() {
        for (const c of [...this._crushes]) {
            if (!c.collider.isValid() && !c.car || c.car && !c.car.body.isValid() || c.body && !c.body.isValid()) { this._endCrush(c); continue }
            if (c.local.kind === 'box' && c.local.slab) this._followSlab(c, c.local)
            const now = this._shapeNow(c)
            this.damage.pressObstacle(c.key, now, {from: c.shape, crushing: c.phase === 'crush', friction: c.friction})
            c.shape = now
        }
    }

    /**
     * A slab (a collider without a closed form, a triangle mesh: see _localShape) moved along its face to where the hull
     * touches the collider now, with its pose before the step moved alike (the collider itself has not moved: no slide).
     * Placed once where the crush started, the car slid off it (a rollover on the page's triangle-mesh ground, 4 m along
     * in a quarter of a second): the lattice was pressed by nothing while the hull cells it kept off the ground sank
     * 0.5 m into it, and the next rigid contact's intruder, that deep in the nodes, threw them out at hundreds of m/s.
     */
    private _followSlab(c: Crush, L: Extract<ColliderShape, {kind: 'box'}>) {
        const co = c.collider
        let best: RAPIER.ShapeContact | null = null
        for (const cell of this.colliders) {
            const sc = cell.contactCollider(co, CLEAR_DISTANCE)
            if (sc && (!best || sc.distance < best.distance)) best = sc
        }
        if (!best) return
        // the contact in the collider's frame, and the slab's shift to it across its face (along its two face axes)
        const oqi = conj(co.rotation()), ot = v3(co.translation())
        const lp = rotate(oqi, sub3(scale3(add3(v3(best.point1), v3(best.point2)), 0.5), ot)), d = sub3(lp, L.center)
        const shift = add3(scale3(L.axes[0], dot3(d, L.axes[0])), scale3(L.axes[1], dot3(d, L.axes[1])))
        if (!(len3(shift) > 0)) return
        L.center = add3(L.center, shift)
        // the pose before the step, in the body's frame: the same shift
        if (c.shape.kind === 'box') {
            const sb = rotate(conj(this.body.rotation()), rotate(co.rotation(), shift))
            c.shape = {...c.shape, center: add3(c.shape.center, sb)}
        }
    }

    /**
     * After the lattice's step: each crush's reaction on the body (and the opposite on a moving obstacle), then its
     * closing speed: stopped, or at the crush's limit (then stopped as by a rigid contact), it ends. Returns true when a
     * crush ended (the hull is rebuilt).
     */
    private _react() {
        let ended = false
        const dt = this.physics.dt, max = this.damage.options.maxDisplacement
        for (const c of this._crushes) {
            const r = this.damage.obstacleReaction(c.key)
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
                if (RapierDamageBody._pairAble(p, i === 0 ? 1 : 0)) limit = false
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
                this._emit({type: 'crushEnd', other: c.car?.colliders[0] ?? c.collider, reason: limit ? 'limit' : 'stopped'})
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
    private _applyReaction(c: Crush, r: ObstacleReaction, hit: CrushHit): number {
        const body = this.body, t = v3(body.translation()), q = body.rotation()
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
        const bc = v3(body.worldCom()), oc = moving ? v3(moving.worldCom()) : null
        const part = (Jw: V3, Lw: V3) => ({J: Jw, Lb: add3(Lw, cross3(sub3(t, bc), Jw)), Lo: oc ? add3(Lw, cross3(sub3(t, oc), Jw)) : null})
        const N = part(JNw, LNw), T = part(JTw, LTw)
        // a part's rate of work on the bodies' relative motion (negative: it opposes it)
        const vb = v3(body.linvel()), wb = v3(body.angvel())
        const vo = c.body ? v3(c.body.linvel()) : {x: 0, y: 0, z: 0}, wo = c.body ? v3(c.body.angvel()) : {x: 0, y: 0, z: 0}
        const oL = c.body ? v3(c.body.worldCom()) : null
        const rate = (P: typeof N) => {
            let g = dot3(P.J, vb) + dot3(P.Lb, wb)
            // the obstacle's motion at the pushes (the moment about its centre of mass when it has a body)
            if (c.body) g -= dot3(P.J, vo) + dot3(add3(P.Lb, cross3(sub3(bc, oL!), P.J)), wo)
            return g
        }
        // how much a part changes another's rate when applied in full: the bodies' inverse mass and inertia between them
        const Ib = body.effectiveWorldInvInertia(), Io = moving ? moving.effectiveWorldInvInertia() : null
        const im = body.invMass() + (moving ? moving.invMass() : 0)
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
        body.applyImpulse(Jw, true)
        body.applyTorqueImpulse(add3(Lw, cross3(sub3(t, bc), Jw)), true)
        if (moving) {
            moving.applyImpulse(scale3(Jw, -1), true)
            moving.applyTorqueImpulse(scale3(add3(Lw, cross3(sub3(t, oc!), Jw)), -1), true)
        }
        return after
    }

    /** The closing speed at a crush's contact (m/s, positive: the body moves into the obstacle). */
    private _closing(c: Crush) {
        const t = v3(this.body.translation()), q = this.body.rotation()
        const pw = add3(t, rotate(q, c.point)), nw = rotate(q, c.normal)
        const vb = v3(this.body.velocityAtPoint(pw)), vo = c.body ? v3(c.body.velocityAtPoint(pw)) : {x: 0, y: 0, z: 0}
        return -dot3(sub3(vb, vo), nw)
    }

    /** A crush's impulse on the hull in a step (world), for its report: the lattice's reaction and a stop's. */
    private _reportCrush(c: Crush, hit: CrushHit) {
        const jm = len3(hit.impulse)
        this._lastImpactStep = this.physics.steps
        this._logFed({step: this.physics.steps, points: hit.pushes ?? 0, impulse: jm, accepted: 1})
        // another damage body's colliders are replaced when its hull is rebuilt: its current one
        if (jm >= (this._o.impactThreshold ?? 200))
            this._emit({type: 'impact', kind: 'crush', other: c.car?.colliders[0] ?? c.collider, impulse: jm, closing: hit.closing, point: hit.point!})
    }

    /**
     * The crush is at its limit: the closing speed at the contact is removed by one impulse along its normal, with
     * Coulomb friction against the slide at the point (at most the crush's friction times that impulse), as a rigid
     * contact would (the effective masses of both bodies at the point). Without the friction, a normal a few degrees off
     * the motion (a pole's pushes on its two flanks are never quite equal) turned the stop into a sideways kick: the car
     * slid on across the pole, into its notch.
     */
    private _stop(c: Crush, closing: number): {impulse: V3, point: V3} | null {
        const t = v3(this.body.translation()), q = this.body.rotation()
        const pw = add3(t, rotate(q, c.point)), nw = rotate(q, c.normal)
        const moving = c.dynamic && c.body ? c.body : null
        const k = invEffectiveMass(this.body, pw, nw) + (moving ? invEffectiveMass(moving, pw, nw) : 0)
        if (!(k > 0)) return null
        const jn = closing / k
        let j = scale3(nw, jn)
        // the slide at the point (the relative velocity across the normal)
        const vb = v3(this.body.velocityAtPoint(pw)), vo = c.body ? v3(c.body.velocityAtPoint(pw)) : {x: 0, y: 0, z: 0}
        const vr = sub3(vb, vo), vt = sub3(vr, scale3(nw, dot3(vr, nw))), st = len3(vt)
        if (st > 1e-9) {
            const tw = scale3(vt, 1 / st)
            const kt = invEffectiveMass(this.body, pw, tw) + (moving ? invEffectiveMass(moving, pw, tw) : 0)
            if (kt > 0) j = sub3(j, scale3(tw, Math.min(st / kt, c.friction * jn)))
        }
        this.body.applyImpulseAtPoint(j, pw, true)
        moving?.applyImpulseAtPoint(scale3(j, -1), pw, true)
        return {impulse: j, point: pw}
    }

    /**
     * After the reactions (and a hull rebuild): resting crush contacts give each cell its contact back once it is clear
     * of the obstacle, and end when all are and the lattice sleeps (or the body has left the obstacle).
     */
    private _restCrushes() {
        for (const c of [...this._crushes]) {
            if (c.phase !== 'rest') continue
            for (const cell of this.colliders) if (c.off.has(cell.handle) && !this._overlaps(cell, c)) c.off.delete(cell.handle)
            if (!c.off.size && (this.damage.asleep || !this._near(c, CLEAR_DISTANCE))) this._endCrush(c)
        }
    }

    /** The cells whose contact with a crush's obstacle is off: all while it crushes, those still inside it after. */
    private _setOff(c: Crush) {
        c.off = new Set(this.colliders.filter(cell => c.phase === 'crush' || this._overlaps(cell, c)).map(cell => cell.handle))
    }

    /** The obstacle's colliders (another damage body: its hull's). */
    private _obstacleColliders(c: Crush) {
        return c.car ? c.car.colliders : c.collider.isValid() ? [c.collider] : []
    }

    /**
     * Before each step (after the search, which may start crushes): each crush's contact reported by one collider pair
     * (see RapierDamageContacts) while any hull cell's contact with it is off. A pair is kept while its two colliders
     * are there and the cell's contact is still off (a crush's point moves each step: picked again each step, the pair
     * would end and begin as it moves), else picked again: the hull rebuilt on either side (the old cells are gone).
     */
    private _reportCrushes() {
        if (!this.contacts) return
        for (const c of this._crushes) {
            const h = c.held
            const keep = h && this._cells.has(h.cell.handle) && c.off.has(h.cell.handle) && h.cell.isValid() && h.other.isValid() &&
                (c.car ? c.car._cells.has(h.other.handle) : h.other === c.collider)
            if (!keep) this._report(c, this._crushPair(c))
        }
    }

    /** Reports a crush's pair (null: none): the new one held, then the old one released. */
    private _report(c: Crush, pair: Crush['held']) {
        const h = c.held, r = this.contacts
        if (h === pair) return
        c.held = pair
        if (!r) return
        if (pair) {
            try { r.hold(pair.cell, pair.other, c.hit ?? undefined) } catch (e) { console.error('RapierDamageBody: contacts.hold failed', e) }
            c.hit = null
        }
        if (h) try { r.release(h.cell, h.other) } catch (e) { console.error('RapierDamageBody: contacts.release failed', e) }
    }

    /** The pair that stands for a crush's contact: the cell (contact off) nearest its point and the obstacle's collider. */
    private _crushPair(c: Crush): Crush['held'] {
        let cell: RAPIER.Collider | null = null, best = Infinity
        this.colliders.forEach((co, k) => {
            if (!c.off.has(co.handle)) return
            const d = len3(sub3(this._cellCenters[k], c.point))
            if (d < best) { best = d; cell = co }
        })
        if (!cell) return null
        if (!c.car) return c.collider.isValid() ? {cell, other: c.collider} : null
        // the other's cell nearest the point (in its body's frame)
        const t = this.body.translation(), q = this.body.rotation(), ob = c.car.body
        const pw = add3(v3(t), rotate(q, c.point)), po = rotate(conj(ob.rotation()), sub3(pw, v3(ob.translation())))
        let other: RAPIER.Collider | null = null
        best = Infinity
        c.car.colliders.forEach((co, k) => {
            const d = len3(sub3(c.car!._cellCenters[k], po))
            if (d < best) { best = d; other = co }
        })
        return other ? {cell, other} : null
    }

    /** Whether a hull cell is inside a crush's obstacle deeper than `restSlop`. */
    private _overlaps(cell: RAPIER.Collider, c: Crush) {
        for (const oc of this._obstacleColliders(c)) {
            const sc = cell.contactCollider(oc, 0)
            if (sc && sc.distance < -this.contact.restSlop) return true
        }
        return false
    }

    /** Whether any hull cell is within `distance` of a crush's obstacle. */
    private _near(c: Crush, distance: number) {
        for (const oc of this._obstacleColliders(c)) for (const cell of this.colliders) if (cell.contactCollider(oc, distance)) return true
        return false
    }

    private _endCrush(c: Crush) {
        if (c.phase === 'crush') this._emit({type: 'crushEnd', other: c.car?.colliders[0] ?? c.collider, reason: 'removed'})
        this._report(c, null)
        this.damage.releaseObstacle(c.key)
        this._crushes.splice(this._crushes.indexOf(c), 1)
        if (this._byCollider.get(c.collider.handle) === c) this._byCollider.delete(c.collider.handle)
        if (c.car && this._byBody.get(c.car.body.handle) === c) this._byBody.delete(c.car.body.handle)
    }

    private _endCrushes() {
        while (this._crushes.length) this._endCrush(this._crushes[this._crushes.length - 1])
    }

    // ---------- rigid impacts ----------

    /** Feeds an impact event to the lattice if it involves the hull (or a loose part's joint load). Returns true if it
     * did. Only a light dynamic body dents (the rigid impact); an obstacle that crushes is reported (its crushes are the
     * step's). */
    handleImpact(e: DamageImpact) {
        if (this.parts.recordImpact(e)) return true
        const mine = this.isHullCollider(e.collider1.handle) ? 1 : this.isHullCollider(e.collider2.handle) ? 2 : 0
        if (!mine) return false
        const other = mine === 1 ? e.collider2 : e.collider1
        // removed since the event was raised (by an earlier impact listener: a prop shattered into debris)
        if (!other.isValid()) return false
        const points: P[] = []
        let n: V3 = {x: 0, y: 0, z: 0}
        // this event's pair only: each cell of the compound touching the obstacle raises its own event (looping over
        // all cells here would count a hit once per cell); the step's events with one obstacle are added up below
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
        if (!points.some(p => p.j > 0)) return true
        // the step's contacts with one obstacle add up (each cell of the hull touching it raises its own event, and each
        // collider of a compound obstacle, each under the deadband on its own): the momentum cap and the deadband apply to
        // their sum, after the step's events (_applyImpacts, in the step hook)
        const ob = other.parent(), key = ob ? 'b' + ob.handle : 'c' + other.handle
        let acc = this._impacts.get(key)
        if (!acc) this._impacts.set(key, acc = {colliders: new Map(), points: [], n: {x: 0, y: 0, z: 0}})
        const share = points.reduce((s, p) => s + p.j, 0)
        const col = acc.colliders.get(other.handle)
        if (col) col.j += share; else acc.colliders.set(other.handle, {co: other, j: share})
        for (const pt of points) acc.points.push(pt)
        acc.n = add3(acc.n, n)
        return true
    }

    /** Applies the step's rigid impacts (see handleImpact): one per obstacle, its events' contacts together. */
    private _applyImpacts() {
        if (!this._impacts.size) return
        const q = this.body.rotation(), qi = conj(q)
        for (const {colliders, points, n} of this._impacts.values()) {
            // the obstacle's colliders still there (an earlier listener may have removed some); the one that took most of
            // the impulse stands for it (its class, its shape as the intruder, the lattice's key for the hit)
            const cos = [...colliders.values()].filter(c => c.co.isValid())
            if (!cos.length) continue
            const other = cos.reduce((a, c) => c.j > a.j ? c : a).co
            let total = points.reduce((s, p) => s + p.j, 0)
            if (!(total > 0)) continue
            const ob = other.parent()
            // an obstacle that crushes: its crushes start before the step (a contact that reaches the solver closes under
            // crushSpeed, rests against the dented body, or is on the floor: CONTACT.floorCone), so this is only reported
            const crushes = this._classify(other) !== null
            // impulse-weighted contact centre (body frame) and in the world
            const c = points.reduce((a, p) => ({x: a.x + p.p.x * p.j / total, y: a.y + p.p.y * p.j / total, z: a.z + p.p.z * p.j / total}), {x: 0, y: 0, z: 0})
            const pw = add3(v3(this.body.translation()), rotate(q, c))
            // the relative velocity at the contact, from the motions before the step (spins included): a prop falling
            // onto a parked car closes at its own speed, a bar swung about its middle at its end's (a fixed body has no
            // motion, a kinematic one its own)
            // a body held by joints (see heldBy): against the world it is held to
            const heldKey = ob && !crushes ? this.heldBy?.(other) ?? null : null
            const rec = ob ? this._vBefore.get(ob.handle) : undefined
            const vOther = !ob || heldKey !== null ? {x: 0, y: 0, z: 0} : this.carOf?.(ob)?.velocityBeforeAt(pw) ?? (rec ? pointVelocity(rec, pw) : v3(ob.velocityAtPoint(pw)))
            const vRelW = sub3(pointVelocity(this._mCar, pw), vOther)
            // a light dynamic object can't deliver more than its own momentum (about 2 m v for a bounce), whatever the
            // solver applied in this step (a breakable rigid joint stops the body for a step before it breaks and gives the
            // momentum back): props dent the car little. A body held by joints is not capped: its joints pass the load on
            if (!crushes && ob && ob.isDynamic() && heldKey === null) {
                const cap = lightObstacleCap(ob.mass(), len3(vRelW))
                if (total > cap) { const k = cap / total; for (const p of points) p.j *= k; total = cap }
                // nothing closing at the contact: nothing delivered
                if (!(total > 0)) continue
            }
            // the impulse on the body pushes into it: minus the outward normal, in the body's frame
            const nl = rotate(qi, n), nlen = Math.hypot(nl.x, nl.y, nl.z) || 1
            const dir = {x: -nl.x / nlen, y: -nl.y / nlen, z: -nl.z / nlen}
            const vRel = rotate(qi, vRelW)
            // the obstacle moves into the body at minus the body's relative velocity, along dir
            const closing = -(vRel.x * dir.x + vRel.y * dir.y + vRel.z * dir.z)
            // reported, and remembered as the last impact, above the threshold (the cells report every contact: a hull
            // resting on the ground raises events each step)
            if (total >= (this._o.impactThreshold ?? 200)) {
                this._lastImpactStep = this.physics.steps
                this._emit({type: 'impact', kind: 'rigid', other, impulse: total, closing, point: pw})
            }
            if (crushes) continue
            let t: V3 | null = null
            const result = applyContact(this.damage, {
                impulse: {x: dir.x * total, y: dir.y * total, z: dir.z * total},
                closing,
                shape: this.intruders ? () => this._intruderShape(other, qi, c, dir) : undefined,
                // a held body's hit: its obstacle's (a rail run's pieces as one), adding up over its steps (spread: each
                // under the deadband, the run giving way)
                key: heldKey ?? other.handle,
                spread: heldKey !== null,
                points: points.map(p => p.p),
                weights: points.map(p => p.j),
                // the obstacle's footprint on the body: the distance from a node to the nearest of its colliders that touched
                distance: local => {
                    if (!t) t = this.body.translation()
                    const r = rotate(q, local), world = {x: t.x + r.x, y: t.y + r.y, z: t.z + r.z}
                    let d: number | null = null
                    for (const {co} of cos) {
                        const pr = co.projectPoint(world, true)
                        if (!pr) continue
                        const di = pr.isInside ? 0 : Math.hypot(pr.point.x - world.x, pr.point.y - world.y, pr.point.z - world.z)
                        if (d === null || di < d) d = di
                    }
                    return d
                },
            }, this.contact)
            // a contact that is not closing (a block resting against the car, both sliding) is a push, not a hit
            if (result.kind !== 'push') this._logFed({step: this.physics.steps, points: points.length, impulse: total, accepted: result.accepted})
        }
        this._impacts.clear()
    }

    /** A rigid impact's intruder: the other collider's shape in the body's frame (a slab at the contact for shapes
     * without a closed form). */
    private _intruderShape(other: RAPIER.Collider, qi: Q4, contact: V3, dir: V3): IntruderShape {
        const t = v3(this.body.translation()), q = conj(qi)
        return this._inBodyFrame(this._localShape(other, add3(t, rotate(q, contact)), rotate(q, scale3(dir, -1))), other)
    }

    private _logFed(f: FedImpact) {
        this.fed.push(f)
        const over = this.fed.length - RapierDamageBody.FED_LOG
        if (over > 0) this.fed.splice(0, over)
    }
}

/** A symmetric 3x3 matrix (a body's world inverse inertia) times a vector. */
function mulSym(I: {m11: number, m12: number, m13: number, m22: number, m23: number, m33: number}, v: V3): V3 {
    return {x: I.m11 * v.x + I.m12 * v.y + I.m13 * v.z, y: I.m12 * v.x + I.m22 * v.y + I.m23 * v.z, z: I.m13 * v.x + I.m23 * v.y + I.m33 * v.z}
}

/** The inverse effective mass of a body at a world point along a unit direction: 1/m + (r x n) . I^-1 (r x n). */
function invEffectiveMass(b: RAPIER.RigidBody, p: V3, n: V3) {
    const c = b.worldCom(), r = {x: p.x - c.x, y: p.y - c.y, z: p.z - c.z}, rn = cross3(r, n)
    const I = b.effectiveWorldInvInertia()
    const ix = I.m11 * rn.x + I.m12 * rn.y + I.m13 * rn.z
    const iy = I.m12 * rn.x + I.m22 * rn.y + I.m23 * rn.z
    const iz = I.m13 * rn.x + I.m23 * rn.y + I.m33 * rn.z
    return b.invMass() + rn.x * ix + rn.y * iy + rn.z * iz
}
