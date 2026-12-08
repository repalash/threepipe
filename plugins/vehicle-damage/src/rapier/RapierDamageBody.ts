import type {BodyOptions, RAPIER, RapierPhysics} from '@threepipe/rapier'
import {buildShellLattice, DamageLattice, DamageSolverOptions, DamageState, IntruderShape, ShellLattice, ShellLatticeOptions} from '../lattice'
import type {PartSpec} from '../body'
import {applyContact, CONTACT, damageReadouts, END_FACE, lightObstacleCap} from '../contract'
import {DamageCrush, pointVelocity} from '../crush'
import type {DamageContacts, FedImpact} from '../crush'
import {add3, conj, len3, Q4, rotate, scale3, sub3, V3, v3} from '../math'
import {DEFAULT_HULL_GROUPS, RapierDamageParts} from './RapierDamageParts'
import type {PartState} from './RapierDamageParts'
import {erodedHull} from '../hull'
import {RapierDamageEngine} from './RapierDamageEngine'

export type {FedImpact} from '../crush'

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
export type RapierDamageContacts = DamageContacts<RAPIER.Collider>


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
    /** Where the contact parameters come from (the core's defaults, with the options' overrides). */
    readonly contact: typeof CONTACT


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
    /** The step's rigid impacts by obstacle: its rigid body (`b<handle>`: a compound's colliders together), or a collider
     * without one (`c<handle>`); with the impulse each of its colliders delivered (see handleImpact). */
    private readonly _impacts = new Map<string, {colliders: Map<number, {co: RAPIER.Collider, j: number}>, points: P[], n: V3}>()

    constructor(readonly physics: RapierPhysics, readonly options: RapierDamageBodyOptions) {
        this._o = options
        const L = options.lattice
        this.lattice = (L as ShellLattice).restPos ? L as ShellLattice : buildShellLattice(L as ShellLatticeOptions)
        this.damage = new DamageLattice(this.lattice, options.solver)
        this.contact = {...CONTACT, ...options.contact}
        const o = options, contact = this.contact
        this._crush = new DamageCrush(new RapierDamageEngine(physics, options), this, {
            contact,
            get friction() { return o.friction ?? 0.5 },
            get impactThreshold() { return o.impactThreshold ?? 200 },
            crushOf: b => this.carOf?.(b)?._crush ?? null,
            emit: e => this._emit(e),
            log: f => this._logFed(f),
        })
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

    /** The body's velocity before the latest impact (what a torn-off panel carries on with). */
    get preImpactVelocity(): V3 { return this._crush.preImpactVelocity }
    set preImpactVelocity(v: V3) { this._crush.preImpactVelocity = v }
    /** The body's velocity before the current step (another body's closing speed against this one). */
    get velocityBefore(): Readonly<V3> { return this._crush.velocityBefore }
    /** The velocity before the current step of the body's point at `p` (world): its spin included. */
    velocityBeforeAt(p: V3): V3 { return this._crush.velocityBeforeAt(p) }
    /** The hull's bounds in the body's frame (as the hull was last built: dented once a crush settles). */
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
            const desc = R.ColliderDesc.roundConvexHull(Float32Array.from(core), rounding)
            // the shape Rapier builds for the collider (ColliderDesc doesn't check its points: one it can't build throws
            // in createCollider), built once here to see that it can
            const raw = desc?.shape.intoRaw()
            if (desc && raw) { raw.free(); return desc }
        }
        return R.ColliderDesc.convexHull(Float32Array.from(points))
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
        this._crush.detach()
        this.parts.dispose()
        // the other damage bodies' crushes against this one end too: its rigid body may stay (given in the options), and a
        // new damage body on it starts a new contact
        this._crush.endPeers()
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
            const crushes = this._crush.classify(other) !== null
            // impulse-weighted contact centre (body frame) and in the world
            const c = points.reduce((a, p) => ({x: a.x + p.p.x * p.j / total, y: a.y + p.p.y * p.j / total, z: a.z + p.p.z * p.j / total}), {x: 0, y: 0, z: 0})
            const pw = add3(v3(this.body.translation()), rotate(q, c))
            // the relative velocity at the contact, from the motions before the step (spins included): a prop falling
            // onto a parked car closes at its own speed, a bar swung about its middle at its end's (a fixed body has no
            // motion, a kinematic one its own)
            // a body held by joints (see heldBy): against the world it is held to
            const heldKey = ob && !crushes ? this.heldBy?.(other) ?? null : null
            const rec = ob ? this._crush.motionsBefore.get(ob.handle) : undefined
            const vOther = !ob || heldKey !== null ? {x: 0, y: 0, z: 0} : this.carOf?.(ob)?.velocityBeforeAt(pw) ?? (rec ? pointVelocity(rec, pw) : v3(ob.velocityAtPoint(pw)))
            const vRelW = sub3(pointVelocity(this._crush.motionBefore, pw), vOther)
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
                this._crush.lastImpactStep = this.physics.steps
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
        return this._crush.inBodyFrame(this._crush.localShape(other, add3(t, rotate(q, contact)), rotate(q, scale3(dir, -1))), other)
    }

    private _logFed(f: FedImpact) {
        this.fed.push(f)
        const over = this.fed.length - RapierDamageBody.FED_LOG
        if (over > 0) this.fed.splice(0, over)
    }
}
