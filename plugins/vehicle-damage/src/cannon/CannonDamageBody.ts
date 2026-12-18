import type * as CANNON from '@threepipe/cannon-es'
import {buildShellLattice, DamageLattice, DamageSolverOptions, DamageState, ShellLattice, ShellLatticeOptions} from '../lattice'
import {CONTACT, damageReadouts, END_FACE} from '../contract'
import {pointVelocity, RigidImpacts} from '../impacts'
import type {FedImpact, ImpactPoint, Motion, RigidImpactEvent} from '../impacts'
import {hullCells, hullPolyhedron} from '../hull'
import {add3, conj, len3, Q4, rotate, scale3, sub3, V3, v3} from '../math'
import {CannonDamageEngine, CannonModule, q4} from './CannonDamageEngine'

export interface CannonDamageBodyOptions {
    /** The lattice: its build options (`standInBody().lattice`, `bodyLattice(...).lattice`) or a built ShellLattice
     * (one build can be shared by many bodies of the same kind). */
    lattice: ShellLattice | ShellLatticeOptions
    /** Solver options of the damage lattice. */
    solver?: Partial<DamageSolverOptions>
    /**
     * A dynamic body (in the world) to use: the hull's shapes are added to it, and it stays the caller's, with its mass
     * ({@link CannonDamageBody.dispose} takes only the hull's shapes off it). Without it, a body is made with
     * `bodyOptions` and `mass`, added to the world and removed by dispose.
     */
    body?: CANNON.Body
    /** cannon-es's options of the body made (its position is the body's origin: see `offset`). */
    bodyOptions?: ConstructorParameters<CannonModule['Body']>[0]
    /** The mass of the body made (kg, default 1200). */
    mass?: number
    /**
     * Where the lattice's origin is in the body's frame (m), as its shapes are given: before `Body.alignCenterOfMass`
     * (which CannonPhysicsPlugin calls on its dynamic bodies), at `offset - body.centerOfMassOffset` after it. cannon-es
     * turns a body about its origin: the default for a body made is minus the middle of the lattice's outer nodes at rest
     * (the origin, about the centre of mass, in the middle of the hull), for a given body 0 (the lattice's frame is the
     * object's, for a CannonPhysicsPlugin body).
     */
    offset?: V3
    /** The hull's shapes' collision filter group and mask (cannon-es's defaults: 1 and -1), and their material. */
    collisionFilterGroup?: number
    collisionFilterMask?: number
    material?: CANNON.Material
    /** Report hull impacts that change the body's speed by more than this (m/s, default
     * {@link CannonDamageBody.IMPACT_SPEED_CHANGE}): an impulse per step over this times the body's mass, an obstacle's
     * contacts with the hull in the step together. */
    impactSpeedChange?: number
    /** The hull's grid: cells along the body (default 5) and across it (default 3), overlapping by `overlap` (m). Each
     * cell is the convex hull of its outer nodes (a ConvexPolyhedron). */
    hull?: {slices?: number, across?: number, overlap?: number}
    /** Keep the lattice above the ground under the body (a ray down from the centre of mass each awake step; default
     * true), and the collision filter mask the ray hits (default all). */
    floor?: boolean
    floorMask?: number
    /** Contact parameters, see `CONTACT` of the core. */
    contact?: Partial<typeof CONTACT>
    /** {@link CannonDamageBody.heldBy} from the start. */
    heldBy?: (shape: CANNON.Shape) => number | null
}

/** The events of a {@link CannonDamageBody} ({@link CannonDamageBody.addEventListener}). */
export interface CannonDamageBodyEventMap {
    /** A rigid impact on the hull over `impactSpeedChange` (in the body's speed), whether it dents or not (hit feedback,
     * sounds): once per obstacle and step (its contacts with the hull's shapes together). */
    impact: RigidImpactEvent<CANNON.Shape>
    /** The lattice settled (asleep) after moving: the damage is final until the next hit. */
    settled: {type: 'settled'}
    /** The damage was repaired ({@link CannonDamageBody.reset}, {@link CannonDamageBody.repairRegion}). */
    repaired: {type: 'repaired'}
}

/** The fastest other body the record of motions before the step looks out for (m/s, relative). */
const RECORD_SPEED = 40

/**
 * A cannon-es body with soft-body damage from rigid impacts: the damage lattice in its frame (moved by `offset`), stepped
 * with the world, its hull convex shapes rebuilt from the dented lattice when it settles.
 *
 * cannon-es has no crush: it gives no contact filter per pair before its solver, no closest points and no swept shape
 * test, which the crush needs (see the core's `DamageEngine`). So every contact is a rigid impact: the solver stops the
 * body against an obstacle as a rigid contact, and the contact's impulse dents the lattice (the core's `RigidImpacts`
 * and `applyContact`: capped by the momentum a light dynamic body can deliver, the obstacle's shape as the intruder).
 * A heavy obstacle (a wall, a pole) doesn't crush the car deep through many steps: it stops it in a step or two, and the
 * nose dents by that impulse.
 *
 * - Before each step (a world subsystem, which cannon-es updates first in its step): the body's motion and the motions of
 *   the dynamic bodies near the hull, for the closing speeds.
 * - After it (the world's `postStep`): the step's contact equations with the hull's shapes (their impulse: the solver's
 *   multiplier times the step) are fed to the lattice, the lattice steps, and when it settles the hull is rebuilt.
 *
 * Frame: the lattice's (+z forward, +y up, the origin on the ground under the middle of the car), at `offset` in the
 * body's frame.
 */
export class CannonDamageBody {
    readonly lattice: ShellLattice
    damage: DamageLattice
    readonly body: CANNON.Body
    /** The hull's shapes (rebuilt when the lattice settles). */
    shapes: CANNON.Shape[] = []
    /** Where the lattice's origin is in the body's frame as its shapes are given (see {@link CannonDamageBodyOptions.offset}). */
    readonly offset: V3
    /** Bumped each time the lattice moved (re-skin the meshes when it changes). */
    version = 0
    /** The last {@link CannonDamageBody.FED_LOG} impacts fed to the lattice, oldest first (a debug read-out; cleared by
     * reset). */
    readonly fed: FedImpact[] = []
    static FED_LOG = 256
    /** A rigid impact uses the obstacle's shape as an intruder (else only the footprint splat). */
    intruders = true
    /** Whether a dynamic shape's body is held by load-limited joints (a guard rail piece), as the key of the obstacle it
     * is part of; null: not held. Its hit is not capped by its momentum and adds up over its pieces and steps (see
     * RapierDamageBody.heldBy). */
    heldBy: ((shape: CANNON.Shape) => number | null) | null = null
    /** Where the contact parameters come from (the core's defaults, with the options' overrides). */
    readonly contact: typeof CONTACT
    /** Default `impactSpeedChange` (m/s): 200 N s on the stand-in's 1200 kg. */
    static readonly IMPACT_SPEED_CHANGE = 200 / 1200
    /** The hull's grid. */
    static readonly SLICES = 5
    static readonly ACROSS = 3
    static readonly SLICE_OVERLAP = 0.12

    private readonly _engine: CannonDamageEngine
    private readonly _impacts: RigidImpacts<CANNON.Shape, CANNON.Body>
    private readonly _ownsBody: boolean
    private readonly _o: CannonDamageBodyOptions
    private _hullBox: {center: V3, half: V3} = {center: {x: 0, y: 0, z: 0}, half: {x: 0, y: 0, z: 0}}
    private _shapeSet = new Set<CANNON.Shape>()
    /** Each hull cell's shape (null: too few points or no volume), its centre (lattice frame) and the points it was built
     * from. */
    private _cellShapes: (CANNON.Shape | null)[] = []
    private _cellCenters: (V3 | null)[] = []
    private _cellPoints: (number[] | null)[] = []
    /** The body's motion before the step, and the dynamic bodies' near it (by body id). */
    private _mCar: Motion = {v: {x: 0, y: 0, z: 0}, w: {x: 0, y: 0, z: 0}, com: {x: 0, y: 0, z: 0}}
    private readonly _motions = new Map<number, Motion>()
    private _lastImpactStep = -100
    private readonly _listeners = new Map<string, Set<(e: never) => void>>()
    private readonly _subsystem = {update: () => this._beforeStep()}
    private readonly _postStep = () => this._afterStep()

    constructor(readonly C: CannonModule, readonly world: CANNON.World, readonly options: CannonDamageBodyOptions) {
        this._o = options
        const L = options.lattice
        this.lattice = (L as ShellLattice).restPos ? L as ShellLattice : buildShellLattice(L as ShellLatticeOptions)
        this.damage = new DamageLattice(this.lattice, options.solver)
        this.contact = {...CONTACT, ...options.contact}
        this._ownsBody = !options.body
        if (options.offset) this.offset = v3(options.offset)
        else if (options.body) this.offset = {x: 0, y: 0, z: 0}
        else {
            const rp = this.lattice.restPos, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
            for (let i = 0; i < this.lattice.numOuter; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], rp[3 * i + k]); hi[k] = Math.max(hi[k], rp[3 * i + k]) }
            this.offset = {x: -(lo[0] + hi[0]) / 2, y: -(lo[1] + hi[1]) / 2, z: -(lo[2] + hi[2]) / 2}
        }
        this._engine = new CannonDamageEngine(C, world)
        // the body's mass when read (the body is made below)
        const o = options, contact = this.contact, mass = () => this.body.mass
        this._impacts = new RigidImpacts(this._engine, this, {
            contact,
            get impactThreshold() { return (o.impactSpeedChange ?? CannonDamageBody.IMPACT_SPEED_CHANGE) * mass() },
            frame: () => this.frame(),
            motionBefore: () => this._mCar,
            velocityBefore: (b, p) => {
                const rec = this._motions.get(b.id)
                return rec ? pointVelocity(rec, p) : null
            },
            // no crush on cannon-es: every contact dents, but the ground under the body (a landing, a car resting on it),
            // as the crush skips the floor (CONTACT.floorCone); a dynamic body under it (a crate) dents it
            reportOnly: (s, dir) => {
                const ob = s.body
                return (!ob || ob.type !== C.Body.DYNAMIC) && dir.y >= Math.cos(this.contact.floorCone * Math.PI / 180)
            },
            emit: e => this._emit(e),
            log: f => this._logFed(f),
            impacted: step => { this._lastImpactStep = step },
        })
        this.body = options.body ?? new C.Body({...options.bodyOptions, mass: options.mass ?? options.bodyOptions?.mass ?? 1200})
        if (this._ownsBody) world.addBody(this.body)
        if (options.heldBy) this.heldBy = options.heldBy
        this._rebuildHull(this.lattice.restPos)
        world.subsystems.push(this._subsystem)
        world.addEventListener('postStep', this._postStep)
    }

    /** The lattice's frame now (world): its origin (the body's position moved by `offset`) and the body's rotation. */
    frame(): {t: V3, q: Q4} {
        const q = q4(this.body.quaternion)
        return {t: add3(v3(this.body.position), rotate(q, this._bodyOffset())), q}
    }

    /** The lattice's origin in the body's frame now: `offset` less the body's move to its centre of mass. */
    private _bodyOffset(): V3 {
        const o = this.offset, c = this.body.centerOfMassOffset
        return {x: o.x - c.x, y: o.y - c.y, z: o.z - c.z}
    }

    /** The hull's bounds in the lattice's frame (as the hull was last built: dented once the lattice settles). */
    get hullBox(): Readonly<{center: V3, half: V3}> { return this._hullBox }
    /** The body's velocity before the current step. */
    get velocityBefore(): Readonly<V3> { return this._mCar.v }
    /** The world step count when the body last took an impact over the threshold (-100: none since the reset). */
    get lastImpactStep() { return this._lastImpactStep }
    /** Whether a shape is one of the hull's. */
    isHullShape(shape: CANNON.Shape) { return this._shapeSet.has(shape) }

    /** Listens to an event ({@link CannonDamageBodyEventMap}). A listener that throws is reported, the others still run. */
    addEventListener<K extends keyof CannonDamageBodyEventMap>(type: K, listener: (e: CannonDamageBodyEventMap[K]) => void) {
        let set = this._listeners.get(type)
        if (!set) this._listeners.set(type, set = new Set())
        set.add(listener)
    }

    removeEventListener<K extends keyof CannonDamageBodyEventMap>(type: K, listener: (e: CannonDamageBodyEventMap[K]) => void) {
        this._listeners.get(type)?.delete(listener)
    }

    private _emit<K extends keyof CannonDamageBodyEventMap>(e: CannonDamageBodyEventMap[K] & {type: K}) {
        const set = this._listeners.get(e.type)
        if (!set?.size) return
        for (const l of [...set]) {
            try {
                (l as (e: CannonDamageBodyEventMap[K]) => void)(e)
            } catch (err) {
                console.error(`CannonDamageBody: a ${e.type} listener threw`, err)
            }
        }
    }

    /** Before the step's collision detection, with the velocities it starts from: the motions the closing speeds use. */
    private _beforeStep() {
        const E = this._engine, b = this.body, dt = this.world.dt
        this._mCar = {v: v3(b.velocity), w: v3(b.angularVelocity), com: v3(b.position)}
        this._motions.clear()
        if (!this.shapes.length) return
        // the dynamic bodies whose bounds come within what the step can close of the body's (a body closing at up to
        // RECORD_SPEED)
        if (b.aabbNeedsUpdate) b.updateAABB()
        const reach = (len3(this._mCar.v) + len3(this._mCar.w) * b.boundingRadius + RECORD_SPEED) * dt
        const C = this.C, lo = b.aabb.lowerBound, hi = b.aabb.upperBound
        const box = new C.AABB({lowerBound: new C.Vec3(lo.x - reach, lo.y - reach, lo.z - reach), upperBound: new C.Vec3(hi.x + reach, hi.y + reach, hi.z + reach)})
        for (const o of this.world.broadphase.aabbQuery(this.world, box, [])) {
            if (o === b || !E.isDynamic(o) || this._motions.has(o.id)) continue
            this._motions.set(o.id, {v: v3(o.velocity), w: v3(o.angularVelocity), com: v3(o.position)})
        }
    }

    /** After the step: its contacts with the hull fed to the lattice, the lattice stepped, the hull rebuilt when it settles. */
    private _afterStep() {
        const wasAwake = !this.damage.asleep
        this._feedContacts()
        this._impacts.apply()
        if (!this.damage.asleep) this._updateFloor()
        if (this.damage.step(this.world.dt)) this.version++
        if (wasAwake && this.damage.asleep) {
            this._rebuildHull(this.damage.positions)
            this._emit({type: 'settled'})
        }
    }

    /**
     * The step's contact equations with the hull's shapes as rigid impacts: each one's impulse (the solver's multiplier, a
     * force, times the step) at its point (lattice frame), along its normal out of the body. Equations the solver left out
     * (a sensor's, a trigger's) carry no impulse.
     */
    private _feedContacts() {
        const b = this.body, dt = this.world.dt
        if (!this.shapes.length) return
        const {t, q} = this.frame(), qi = conj(q)
        for (const c of this.world.contacts) {
            if (!c.enabled || c.bi.isTrigger || c.bj.isTrigger) continue
            const first = c.bi === b && this._shapeSet.has(c.si)
            if (!first && !(c.bj === b && this._shapeSet.has(c.sj))) continue
            const j = c.multiplier * dt
            if (!(j > 0)) continue
            // ni points from bi to bj: out of the body when it is bi; the point on the body, relative to its position
            const other = first ? c.sj : c.si, r = first ? c.ri : c.rj, s = first ? 1 : -1
            const pw = add3(v3(b.position), v3(r))
            const point: ImpactPoint = {p: rotate(qi, sub3(pw, t)), j}
            this._impacts.add(other, [point], scale3(v3(c.ni), s * j))
        }
    }

    /** The ground under the body for the lattice (DamageLattice.floor): a ray straight down from the centre of mass, its
     * hit point and normal in the lattice's frame; none if nothing is below. */
    private _updateFloor() {
        if (this._o.floor === false) { this.damage.floor = null; return }
        const C = this.C, c = this.body.position
        let best: {p: V3, n: V3, d: number} | null = null
        this.world.raycastAll(new C.Vec3(c.x, c.y, c.z), new C.Vec3(c.x, c.y - 4, c.z), {skipBackfaces: true, collisionFilterMask: this._o.floorMask ?? -1}, r => {
            // not a trigger (a checkpoint volume): cannon-es's rays skip shapes without collision response, not trigger
            // bodies, and its surface would be the floor the lattice is held above
            if (r.body === this.body || r.body?.isTrigger || best && r.distance >= best.d) return
            best = {p: v3(r.hitPointWorld), n: v3(r.hitNormalWorld), d: r.distance}
        })
        if (!best) { this.damage.floor = null; return }
        const hit = best as {p: V3, n: V3}, {t, q} = this.frame(), qi = conj(q)
        const normal = rotate(qi, hit.n), point = rotate(qi, sub3(hit.p, t))
        this.damage.floor = {normal, offset: normal.x * point.x + normal.y * point.y + normal.z * point.z}
    }

    /**
     * The hull's shapes from the lattice's outer nodes at `positions`: one convex polyhedron per cell of a grid over the
     * body's length and width (`hullCells`: a crushed front is not filled in as one hull of the whole body would), each
     * centred on its vertices' middle (cannon-es takes a convex polyhedron's bounding sphere about its origin). Only the
     * cells whose points moved are built again.
     */
    private _rebuildHull(positions: ArrayLike<number>) {
        const o = this._o, C = this.C, b = this.body, off = this._bodyOffset()
        const cells = hullCells(this.lattice, positions, o.hull?.slices ?? CannonDamageBody.SLICES, o.hull?.across ?? CannonDamageBody.ACROSS,
            o.hull?.overlap ?? CannonDamageBody.SLICE_OVERLAP)
        const lo = {x: Infinity, y: Infinity, z: Infinity}, hi = {x: -Infinity, y: -Infinity, z: -Infinity}
        const shapes: CANNON.Shape[] = []
        for (let j = 0; j < cells.length; j++) {
            const sl = cells[j], was = this._cellShapes[j] ?? null, from = this._cellPoints[j] ?? null
            let shape = was
            if (!(was && was.body === b && from && from.length === sl.length && from.every((v, i) => v === sl[i]))) {
                if (was?.body === b) b.removeShape(was)
                const cell = sl.length >= 12 ? this._cellShape(sl) : null
                shape = cell?.shape ?? null
                this._cellShapes[j] = shape
                this._cellCenters[j] = cell?.center ?? null
                this._cellPoints[j] = sl
            }
            if (!shape) continue
            shapes.push(shape)
            for (let i = 0; i < sl.length; i += 3) {
                lo.x = Math.min(lo.x, sl[i]); lo.y = Math.min(lo.y, sl[i + 1]); lo.z = Math.min(lo.z, sl[i + 2])
                hi.x = Math.max(hi.x, sl[i]); hi.y = Math.max(hi.y, sl[i + 1]); hi.z = Math.max(hi.z, sl[i + 2])
            }
        }
        // the new cells on the body, in the grid's order
        for (let j = 0; j < cells.length; j++) {
            const s = this._cellShapes[j], c = this._cellCenters[j]
            if (s && c && s.body !== b) b.addShape(s, new C.Vec3(c.x + off.x, c.y + off.y, c.z + off.z))
        }
        if (shapes.length) this._hullBox = {center: {x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2, z: (lo.z + hi.z) / 2}, half: {x: (hi.x - lo.x) / 2, y: (hi.y - lo.y) / 2, z: (hi.z - lo.z) / 2}}
        this.shapes = shapes
        this._shapeSet = new Set(shapes)
        b.updateMassProperties()
    }

    /** A hull cell's shape: the convex hull of its points, centred on its vertices' middle (null: no volume). */
    private _cellShape(points: number[]): {shape: CANNON.Shape, center: V3} | null {
        const h = hullPolyhedron(points)
        if (!h) return null
        const C = this.C, n = h.vertices.length / 3, c = {x: 0, y: 0, z: 0}
        for (let i = 0; i < n; i++) { c.x += h.vertices[3 * i] / n; c.y += h.vertices[3 * i + 1] / n; c.z += h.vertices[3 * i + 2] / n }
        const vertices: CANNON.Vec3[] = [], normals: CANNON.Vec3[] = []
        for (let i = 0; i < n; i++) vertices.push(new C.Vec3(h.vertices[3 * i] - c.x, h.vertices[3 * i + 1] - c.y, h.vertices[3 * i + 2] - c.z))
        for (let i = 0; i < h.normals.length; i += 3) normals.push(new C.Vec3(h.normals[i], h.normals[i + 1], h.normals[i + 2]))
        const shape = new C.ConvexPolyhedron({vertices, faces: h.faces, normals})
        const o = this._o
        if (o.collisionFilterGroup !== undefined) shape.collisionFilterGroup = o.collisionFilterGroup
        if (o.collisionFilterMask !== undefined) shape.collisionFilterMask = o.collisionFilterMask
        if (o.material) shape.material = o.material
        return {shape, center: c}
    }

    /** A fresh, undamaged lattice and hull (a repair, a restart). The body is not moved. */
    reset() {
        this._impacts.clear()
        this._lastImpactStep = -100
        this.damage = new DamageLattice(this.lattice, this._o.solver)
        this._rebuildHull(this.lattice.restPos)
        this.version++
        this.fed.length = 0
        this._emit({type: 'repaired'})
    }

    /** The damage now ({@link DamageLattice.snapshot}). Take it with the lattice asleep for the exact state. */
    snapshot(): DamageState {
        return this.damage.snapshot()
    }

    /** Puts the damage of a {@link snapshot} back (the same lattice: throws for another's): the lattice asleep in that
     * state, the hull rebuilt from it. The body is not moved. */
    restore(state: DamageState) {
        this.damage.restore(state)
        this._impacts.clear()
        this._rebuildHull(this.damage.positions)
        this.version++
    }

    /** Repairs the damage within `radius` (m) of `center` (the lattice's frame) by `amount`
     * ({@link DamageLattice.repairRegion}); the hull takes the repaired shape. Returns the number of nodes moved. */
    repairRegion(center: V3, radius: number, amount = 1): number {
        const n = this.damage.repairRegion(center, radius, amount)
        if (n) {
            this._rebuildHull(this.damage.positions)
            this.version++
            this._emit({type: 'repaired'})
        }
        return n
    }

    /** Stops stepping and removes what it made: the hull's shapes (newest first), and the body unless it was given. */
    dispose() {
        const i = this.world.subsystems.indexOf(this._subsystem)
        if (i >= 0) this.world.subsystems.splice(i, 1)
        this.world.removeEventListener('postStep', this._postStep)
        this._impacts.clear()
        for (let k = this.shapes.length - 1; k >= 0; k--) if (this.shapes[k].body === this.body) this.body.removeShape(this.shapes[k])
        this.shapes = []
        this._shapeSet.clear()
        this._cellShapes = []
        this._cellCenters = []
        this._cellPoints = []
        if (this._ownsBody) this.world.removeBody(this.body)
    }

    /** Gameplay read-outs: the deepest dent, the front and rear crush, the key points (see `damageReadouts`). */
    readouts(endFace = END_FACE) { return damageReadouts(this.damage, endFace) }

    private _logFed(f: FedImpact) {
        this.fed.push(f)
        const over = this.fed.length - CannonDamageBody.FED_LOG
        if (over > 0) this.fed.splice(0, over)
    }
}
