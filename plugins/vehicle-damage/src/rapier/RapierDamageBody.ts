import type {BodyOptions, RAPIER, RapierPhysics} from '@threepipe/rapier'
import {buildShellLattice, DamageLattice, DamageSolverOptions, DamageState, ShellLattice, ShellLatticeOptions} from '../lattice'
import type {PartSpec} from '../body'
import {CONTACT, damageReadouts, END_FACE} from '../contract'
import {DamageCrush} from '../crush'
import type {DamageContacts} from '../crush'
import {pointVelocity, RigidImpacts} from '../impacts'
import type {FedImpact, ImpactPoint} from '../impacts'
import {conj, Q4, qmul, rotate, V3} from '../math'
import {DEFAULT_HULL_GROUPS, RapierDamageParts} from './RapierDamageParts'
import type {PartState} from './RapierDamageParts'
import {erodedHull, hullCells} from '../hull'
import {RapierDamageEngine} from './RapierDamageEngine'

export type {FedImpact} from '../impacts'

/** The impact {@link RapierDamageBody.handleImpact} reads: `@threepipe/rapier`'s `Impact` fits it. In the world's units
 * (kg times its lengths per second: N s in a scene in metres). */
export interface DamageImpact {
    collider1: RAPIER.Collider
    collider2: RAPIER.Collider
    /** The pair's impulse in this step. */
    impulse: number
    /** The sum of the pair's contact forces, the force on collider2. */
    totalForceVector: V3
}

/** An impact on the hull as the damage measures it (the damage body's `impact` event). */
export interface HullImpact {
    other: RAPIER.Collider
    /** The impulse on the body in this event (N s, whatever the world's units): a rigid contact's (after the cap for light
     * dynamic objects), or a crush's in this step (the lattice's reaction). */
    impulse: number
    /** The closing speed along the impulse (m/s; at most `CONTACT.minClosing` is a push, not a hit). */
    closing: number
    /** The impulse-weighted contact centre (world, in the world's units). */
    point: V3
}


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
    /**
     * Report hull impacts that change the body's speed by more than this (m/s, default {@link
     * RapierDamageBody.IMPACT_SPEED_CHANGE}): an impulse per step over this times the hull's `mass`, a rigid impact's (an
     * obstacle's contacts with all the hull's cells in the step together) or a crush's per step. A speed change, so a
     * truck's parking bumps are not reported where a car's hits are. The cells raise contact events at any force, so an
     * obstacle's share on each cell is not lost before they are added up.
     */
    impactSpeedChange?: number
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
    /**
     * The rotation of the lattice's frame in the body's frame (default none: the lattice's +z forward, +y up are the
     * body's), for a body whose forward is not +z (a model facing +x: the rotation taking +z to +x). The lattice, its
     * descriptions, parts and read-outs keep their frame; the hull, the loose parts and the contacts are turned with it.
     */
    latticeRotation?: Q4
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
export type RapierDamageContacts = DamageContacts<RAPIER.Collider>


/** The events of a {@link RapierDamageBody} ({@link RapierDamageBody.addEventListener}). */
export interface RapierDamageBodyEventMap {
    /** An impact on the hull over `impactSpeedChange` (in the body's speed), whether it dents or not (hit feedback, sounds): a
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
type P = ImpactPoint


/** A manifold point's weight in a clustered contact pair (see handleImpact): how far it is inside this (m). */
const CLUSTER_TOUCH = 0.01
/** Vertices of an eroded hull cell closer than this (m) are merged (see `_cellDesc`). */
const CORE_MERGE = 0.001

/**
 * A Rapier body with soft-body damage: the damage lattice in its local frame, stepped with the world, its collider rebuilt
 * from the dented lattice, and its crashes run through its crush. Built on `@threepipe/rapier`'s {@link RapierPhysics}
 * (any Rapier build: pass the deterministic one for repeatable results across machines).
 *
 * - Collider: convex hulls of the outer lattice nodes in a grid of cells along and across the body (a compound, so a
 *   crushed front is not filled in as one convex hull would). Rebuilt from the dented nodes when a crush ends and when
 *   the lattice falls asleep, not while it crushes.
 * - Crushes (the core's contract, run by the core's `DamageCrush` on a {@link RapierDamageEngine}): before each step, the obstacles the hull would first touch in it are found (the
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
 * Frame and units: the lattice's frame is +z forward, +y up, the origin on the ground under the middle of the car, in
 * metres; it is the body's local frame, turned by `latticeRotation` if given, and scaled by the world's length unit
 * (Rapier's `lengthUnit`, scene units in a metre: the RapierPhysicsPlugin's `lengthUnitsPerMeter`). The lattice, the
 * crush and the read-outs work in metres; the hull, the loose parts and the events' points are in the world's units.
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
    /** Where the contact parameters come from (the core's defaults, with the options' overrides). */
    readonly contact: typeof CONTACT
    /** Scene units in a metre: the world's `lengthUnit` when the body was made (the lattice is in metres). */
    readonly lengthUnit: number
    /** The lattice's rotation in the body's frame and its inverse (null: none). */
    private readonly _turn: {q: Q4, qi: Q4} | null


    /** The crush (engine-neutral, see crush.ts) on this body's Rapier engine. */
    private readonly _crush: DamageCrush<RAPIER.Collider, RAPIER.RigidBody>
    private readonly _stepHook: () => void
    private readonly _detectHook = () => {
        this._crush.detect()
        this._crush.reportContacts()
    }
    private readonly _ownsBody: boolean
    private readonly _o: RapierDamageBodyOptions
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
    /** The step's rigid impacts (see handleImpact), applied after the step (engine-neutral, see impacts.ts). */
    private readonly _impacts: RigidImpacts<RAPIER.Collider, RAPIER.RigidBody>

    constructor(readonly physics: RapierPhysics, readonly options: RapierDamageBodyOptions) {
        this._o = options
        const L = options.lattice
        this.lattice = (L as ShellLattice).restPos ? L as ShellLattice : buildShellLattice(L as ShellLatticeOptions)
        this.damage = new DamageLattice(this.lattice, options.solver)
        this.contact = {...CONTACT, ...options.contact}
        this.lengthUnit = physics.world.lengthUnit > 0 ? physics.world.lengthUnit : 1
        const r = options.latticeRotation
        this._turn = r ? {q: {x: r.x, y: r.y, z: r.z, w: r.w}, qi: conj(r)} : null
        const o = options, contact = this.contact, engine = new RapierDamageEngine(physics, options, this.lengthUnit)
        // the crush works in metres: the contacts it reports go to the physics plugin in the world's units
        const me = () => this, u = this.lengthUnit
        const contacts: RapierDamageContacts = {
            hold: (cell, other, hit) => this.contacts?.hold(cell, other, hit && {point: scaled(hit.point, u), normal: hit.normal, speed: hit.speed * u}),
            release: (cell, other) => this.contacts?.release(cell, other),
        }
        this._crush = new DamageCrush(engine, {
            get damage() { return me().damage },
            get body() { return me().body },
            get heldBy() { return me().heldBy },
            get contacts() { return u === 1 || !me().contacts ? me().contacts : contacts },
        }, {
            contact,
            get friction() { return o.friction ?? 0.5 },
            // the body's speed change (its whole mass: a ballast, or the other colliders of a body it was given, count)
            get impactThreshold() { return (o.impactSpeedChange ?? RapierDamageBody.IMPACT_SPEED_CHANGE) * me().body.mass() },
            crushOf: b => this.carOf?.(b)?._crush ?? null,
            emit: e => this._emit(this._inWorld(e)),
            log: f => this._logFed(f),
        })
        this._impacts = new RigidImpacts(engine, this, {
            contact,
            // the body's speed change (its whole mass: a ballast, or the other colliders of a body it was given, count)
            get impactThreshold() { return (o.impactSpeedChange ?? RapierDamageBody.IMPACT_SPEED_CHANGE) * me().body.mass() },
            frame: () => ({t: engine.translation(this.body), q: engine.rotation(this.body)}),
            motionBefore: () => this._crush.motionBefore,
            velocityBefore: (b, p) => {
                const rec = this._crush.motionsBefore.get(b.handle)
                return this.carOf?.(b)?.velocityBeforeAt(p) ?? (rec ? pointVelocity(rec, p) : null)
            },
            reportOnly: co => this._crush.classify(co) !== null,
            emit: e => this._emit(this._inWorld(e)),
            log: f => this._logFed(f),
            impacted: step => { this._crush.lastImpactStep = step },
        })
        this._ownsBody = !options.body
        // the adapter's defaults under the caller's options (a position alone keeps CCD on: a fast light prop is a rigid
        // contact, which tunnels without it)
        this.body = options.body ?? physics.createBody({ccd: true, angularDamping: 0.05, ...options.bodyOptions})
        // the body posed as the lattice's frame in the crush's engine
        engine.setLatticeFrame(this.body, this._turn?.q ?? null)
        this._rebuildHull(this.lattice.restPos)
        this.parts = new RapierDamageParts(this, options.parts ?? [], (id, state, body) => this._emit({type: 'partChanged', id, state, body}))
        if (options.heldBy) this.heldBy = options.heldBy
        if (options.contacts) this.contacts = options.contacts
        // after each fixed step, after its impact events (the rigid impacts were fed then): the lattice follows the step
        // just done, so its nodes match the body's pose as it is drawn, and the reactions act in the next step
        this._stepHook = () => {
            const wasAwake = !this.damage.asleep
            this._impacts.apply()
            this._crush.press()
            if (!this.damage.asleep) this._updateFloor()
            if (this.damage.step(this.physics.dt)) { this.version++; this.parts.update() }
            const ended = this._crush.react()
            // the panels come loose once the crush is over (parts.update waits for it)
            if (ended) this.parts.update()
            // a crush ended, or the lattice settled: the collider takes the dented shape (else loose panels rest on, and
            // later hits meet, the undamaged hull: a torn-off hood floated over a crushed front)
            if (ended || wasAwake && this.damage.asleep) this._rebuildHull(this.damage.positions)
            if (wasAwake && this.damage.asleep) this._emit({type: 'settled'})
            this._crush.rest()
            this.parts.tick()
        }
        physics.afterStep.push(this._stepHook)
        // before each step, with the velocities it will integrate (set by anything since the last one): the obstacles the
        // hull would first touch in it start a crush
        physics.beforeStep.push(this._detectHook)
        this._crush.attach()
    }

    /** The hull's friction. */
    private get _friction() { return this._o.friction ?? 0.5 }

    /** A point (or with `direction`, a vector) of the lattice's frame (metres) in the body's frame (the world's units). */
    latticeToBody(p: V3, direction = false): V3 {
        const t = this._turn, q = t ? rotate(t.q, p) : p, u = direction ? 1 : this.lengthUnit
        return {x: q.x * u, y: q.y * u, z: q.z * u}
    }

    /** A point (or with `direction`, a vector) of the body's frame (the world's units) in the lattice's frame (metres). */
    bodyToLattice(p: V3, direction = false): V3 {
        const u = direction ? 1 : this.lengthUnit, m = {x: p.x / u, y: p.y / u, z: p.z / u}, t = this._turn
        return t ? rotate(t.qi, m) : m
    }

    /** The body's rotation turned to the lattice's frame (world): the rotation of the lattice's axes. */
    latticeRotationNow(): Q4 {
        const q = this.body.rotation(), t = this._turn
        return t ? qmul(q, t.q) : {x: q.x, y: q.y, z: q.z, w: q.w}
    }

    /** A crush's or rigid impact's event from the crush's metres to the world's units (its point). */
    private _inWorld<E extends {type: string}>(e: E): E {
        const p = (e as {point?: V3}).point
        return p && this.lengthUnit !== 1 ? {...e, point: scaled(p, this.lengthUnit)} : e
    }

    /** The body's velocity before the latest impact (what a torn-off panel carries on with; m/s, the lattice's units). */
    get preImpactVelocity(): V3 { return this._crush.preImpactVelocity }
    set preImpactVelocity(v: V3) { this._crush.preImpactVelocity = v }
    /** The body's velocity before the current step (another body's closing speed against this one; m/s). */
    get velocityBefore(): Readonly<V3> { return this._crush.velocityBefore }
    /** The velocity before the current step of the body's point at `p` (world, in metres: the world's lengths divided by
     * its `lengthUnit`, as the crush's engine gives them): its spin included (m/s). */
    velocityBeforeAt(p: V3): V3 { return this._crush.velocityBeforeAt(p) }
    /** The hull's bounds in the lattice's frame (metres; as the hull was last built: dented once a crush settles). */
    get hullBox(): Readonly<{center: V3, half: V3}> { return this._hullBox }
    /** The physics step count when the body last took an impact (its hull or a panel; -100: none since the reset). */
    get lastImpactStep() { return this._crush.lastImpactStep }
    /** Obstacles the lattice carries the contact with: crushing, or resting against the dented body. */
    get numCrushes() { return this._crush.numCrushes }
    /** Whether a crush is in progress (an obstacle is still closing). */
    get crushing() { return this._crush.crushing }

    /**
     * A dynamic body driven into this one (a crash-test sled, a ram): an obstacle that crushes whatever its mass (else
     * a body lighter than `CONTACT.heavyShare` of this one is knocked away by the rigid contact).
     */
    trackObstacle(body: RAPIER.RigidBody) {
        this._crush.track(body)
    }

    untrackObstacle(body: RAPIER.RigidBody) {
        this._crush.untrack(body)
    }

    /** The ground under the body for the lattice (DamageLattice.floor): a ray straight down from the centre of mass, its
     * hit point and normal in the body's frame; none if nothing is below. */
    private _updateFloor() {
        if (this._o.floor === false) { this.damage.floor = null; return }
        const R = this.physics.R, c = this.body.worldCom(), t = this.body.translation(), u = this.lengthUnit
        // 4 m down
        const hit = this.physics.world.castRayAndGetNormal(new R.Ray({x: c.x, y: c.y, z: c.z}, {x: 0, y: -1, z: 0}), 4 * u, true,
            R.QueryFilterFlags.EXCLUDE_SENSORS, this._o.floorGroups, undefined, this.body)
        if (!hit) { this.damage.floor = null; return }
        // in the lattice's frame (turned in the body, metres)
        const qi = conj(this.latticeRotationNow())
        const normal = rotate(qi, {x: hit.normal.x, y: hit.normal.y, z: hit.normal.z})
        const point = rotate(qi, {x: c.x / u - t.x / u, y: c.y / u - hit.timeOfImpact / u - t.y / u, z: c.z / u - t.z / u})
        this.damage.floor = {normal, offset: normal.x * point.x + normal.y * point.y + normal.z * point.z}
    }

    /** Default `impactSpeedChange` (m/s): 200 N s on the stand-in's 1200 kg. */
    static readonly IMPACT_SPEED_CHANGE = 200 / 1200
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
        const o = this._o, p = this.physics, R = p.R
        // (m: the cells are built in the lattice's frame and put in the body's, see _cellDesc)
        const rounding = o.hull?.rounding ?? RapierDamageBody.HULL_ROUNDING
        const cells = hullCells(this.lattice, positions, o.hull?.slices ?? RapierDamageBody.SLICES, o.hull?.across ?? RapierDamageBody.ACROSS,
            o.hull?.overlap ?? RapierDamageBody.SLICE_OVERLAP)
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
        // Rapier updates a body's mass properties at its next step: until then the old cells and the new counted both
        // (2400 kg for a 1200 kg body), for anything that applies an impulse or reads the mass before it
        this.body.recomputeMassPropertiesFromColliders()
        // the crush's cells (its contacts' cells set again)
        this._crush.setHull(this.colliders, cellCenters, cellPoints, this._hullBox)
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
            const desc = R.ColliderDesc.roundConvexHull(Float32Array.from(this._inBody(core)), rounding * this.lengthUnit)
            // the shape Rapier builds for the collider (ColliderDesc doesn't check its points: one it can't build throws
            // in createCollider), built once here to see that it can
            const raw = desc?.shape.intoRaw()
            if (desc && raw) { raw.free(); return desc }
        }
        return R.ColliderDesc.convexHull(Float32Array.from(this._inBody(points)))
    }

    /** Points (xyz) of the lattice's frame in the body's (the same array when the two are one). */
    private _inBody(points: ArrayLike<number>): ArrayLike<number> {
        if (!this._turn && this.lengthUnit === 1) return points
        const out = new Array<number>(points.length)
        for (let i = 0; i < points.length; i += 3) {
            const b = this.latticeToBody({x: points[i], y: points[i + 1], z: points[i + 2]})
            out[i] = b.x; out[i + 1] = b.y; out[i + 2] = b.z
        }
        return out
    }

    /** Whether a collider handle is one of the hull's. */
    isHullCollider(handle: number) { return this._crush.isCell(handle) }


    /** A fresh, undamaged lattice and hull (a repair, a restart); loose parts back on, crush contacts ended. The body is
     * not moved. */
    reset() {
        this.parts.reset()
        this._crush.endAll()
        this._impacts.clear()
        this.preImpactVelocity = {x: 0, y: 0, z: 0}
        this._crush.lastImpactStep = -100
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
        this._crush.endAll()
        this._impacts.clear()
        this._rebuildHull(this.damage.positions)
        this.version++
    }

    /**
     * Repairs the damage within `radius` (m) of `center` (the lattice's frame) by `amount`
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
        this._crush.detach()
        this.parts.dispose()
        // the other damage bodies' crushes against this one end too: its rigid body may stay (given in the options), and a
        // new damage body on it starts a new contact
        this._crush.endAll()
        this._impacts.clear()
        this._crush.tracked.length = 0
        for (let k = this.colliders.length - 1; k >= 0; k--) this.physics.removeCollider(this.colliders[k], false)
        this.colliders = []
        this._cellColliders = []
        this._cellPoints = []
        this._crush.clearHull()
        if (this._ownsBody) this.physics.removeBody(this.body)
    }

    /** Gameplay read-outs: the deepest dent, the front and rear crush, the key points (see `damageReadouts`). */
    readouts(endFace = END_FACE) { return damageReadouts(this.damage, endFace) }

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
        // the contacts in the lattice's frame and units (the hull's cells sit at the body's origin, so a cell's local
        // point is the body's)
        const u = this.lengthUnit
        this.physics.world.contactPair(mineC, other, (m, flipped) => {
            // the normal points from the manifold's collider1 to collider2; we want it pointing out of the body
            const mn = m.normal()
            const s = flipped ? -1 : 1
            const nw = {x: mn.x * s, y: mn.y * s, z: mn.z * s}
            for (let i = 0; i < m.numContacts(); i++) {
                const lp = flipped ? m.localContactPoint2(i) : m.localContactPoint1(i)
                if (!lp) continue
                const p = this.bodyToLattice({x: lp.x, y: lp.y, z: lp.z})
                const j = m.contactImpulse(i) / u
                if (j > 0) {
                    points.push({p, j})
                    n = {x: n.x + nw.x * j, y: n.y + nw.y * j, z: n.z + nw.z * j}
                } else raw.push({p, j: Math.max(0, CLUSTER_TOUCH - m.contactDist(i) / u), nw})
            }
        })
        const impulse = e.impulse / u
        if (!points.length && raw.length && impulse > 0) {
            let wsum = raw.reduce((s, p) => s + p.j, 0)
            if (!(wsum > 0)) { for (const p of raw) p.j = 1; wsum = raw.length }
            for (const r of raw) {
                if (!(r.j > 0)) continue
                const j = impulse * r.j / wsum
                points.push({p: r.p, j})
                n = {x: n.x + r.nw.x * j, y: n.y + r.nw.y * j, z: n.z + r.nw.z * j}
            }
        }
        if (!points.some(p => p.j > 0)) return true
        // the step's contacts with one obstacle add up (each cell of the hull touching it raises its own event, and each
        // collider of a compound obstacle, each under the deadband on its own): the momentum cap and the deadband apply to
        // their sum, after the step's events (RigidImpacts.apply, in the step hook)
        this._impacts.add(other, points, n)
        return true
    }

    private _logFed(f: FedImpact) {
        this.fed.push(f)
        const over = this.fed.length - RapierDamageBody.FED_LOG
        if (over > 0) this.fed.splice(0, over)
    }
}

const scaled = (v: V3, k: number): V3 => ({x: v.x * k, y: v.y * k, z: v.z * k})
