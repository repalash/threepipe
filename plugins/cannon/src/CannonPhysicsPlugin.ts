import {
    type EventListener,
    physicsEventTypes,
    APhysicsComponent,
    AViewerPluginSync,
    BufferGeometry,
    CharacterControllerComponent,
    characterBodySpec,
    createCoreCharacter,
    dispatchPhysicsEvent,
    PhysicsBodyPairs,
    PhysicsWorldComponent,
    PhysicsWorldSettings,
    uiConfig,
    effectiveMass,
    EntityComponentPlugin,
    FixedStepClock,
    ICharacterMover,
    IObject3D,
    IPhysicsPlugin,
    getPhysicsPlugin,
    IPhysicsComponentHost,
    ISerializedConfig,
    Matrix4,
    Object3D,
    onChange,
    PhysicsBodyComponent,
    PhysicsCapabilities,
    PhysicsColliderComponent,
    PhysicsContactPlane,
    PhysicsEvent,
    PhysicsHitEvent,
    PhysicsJointComponent,
    PhysicsOverlapOptions,
    PhysicsPluginEventMap,
    PhysicsQueryOptions,
    PhysicsRayHit,
    PhysicsSensorEvent,
    PhysicsShape,
    PhysicsShapeCache,
    PhysicsShapeDesc,
    PhysicsShapeHit,
    PhysicsTouchEvent,
    PoseSnapshot,
    ProgressivePlugin,
    Q4Like,
    Quaternion,
    SerializationMetaType,
    serialize,
    setObjectWorldPose,
    shapeFromCollider,
    shapeFromObject,
    shapeVolume,
    startedPhysicsComponents,
    ThreeViewer,
    uiButton,
    uiFolderContainer,
    uiMonitor,
    uiNumber,
    uiToggle,
    UnlitLineMaterial,
    V3Like,
    Vector3,
    worldPose,
} from 'threepipe'
import type {CANNON, CannonModule} from './types'
import {cannonShapes, CannonShapePart, inflateShape} from './cannonShapes'
import {CannonConstraintClasses, CannonJoint, createCannonJoint, createConstraintClasses, JointFrame} from './cannonJoints'
import {CannonDebugView} from './CannonDebugView'
import {legacyCannonComponents} from './legacyComponents'

type BodyType = 'dynamic' | 'static' | 'kinematic'

/** An object following a body, drawn between the last two steps (as `@threepipe/rapier`'s bindings). */
interface Binding {
    prevPos: Vector3
    prevRot: Quaternion
    awake: boolean
    rest: boolean
    parentInv: Matrix4 | null
    parentRotInv: Quaternion | null
    /** Ancestors up to the root, for writing parents before children (see _orderBound). */
    depth: number
    /** An ancestor is bound or driven (a body on a body): the parent's matrix is read again at every write. */
    follow: boolean
    /** The parent's world matrix as last read, for a resting follower. */
    parentMatrix: Matrix4 | null
    /** A static body: never moves, its object is written when bound, snapped, or under a parent that moved. */
    fixed: boolean
}

/** A body of a body component, a character or a fixed collider component. */
interface BodyRecord {
    owner: PhysicsBodyComponent | CharacterControllerComponent | PhysicsColliderComponent
    object: IObject3D
    body: CANNON.Body
    type: BodyType
    /** The total mass to give the body (kg); 0: from the colliders' density and volume. */
    mass: number
    gravityScale: number
    /** The shapes of each collider (null: the fallback, or a character's). */
    colliders: Map<PhysicsColliderComponent | null, CANNON.Shape[]>
    seq: number
    fallback: boolean
    /** The object moves the body (a kinematic body component); else the body moves the object (binding). */
    drive: {from: Vector3, fromRot: Quaternion, to: Vector3, toRot: Quaternion, moving: boolean} | null
    binding: Binding | null
    /** A kinematic target for the next step (characters, setKinematicTarget). */
    target: {position: Vector3, quaternion: Quaternion | null} | null
    preLin: Vector3 | null
    preAng: Vector3 | null
    /** The colliders' volumes x densities (the mass when none is given). */
    volumeMass: number
    /** The fallback's or character's collider info, kept over rebuilds (its pairs carry on). */
    ownInfo: ColliderInfo | null
    /**
     * More static bodies at the body's pose, holding a static triangle mesh's prisms in spatial groups (see
     * {@link CannonPhysicsPlugin._addShapes}); null: none.
     */
    chunks: CANNON.Body[] | null
}

/**
 * What a collider is, by its cannon shapes: for events and queries. One per collider component (or fallback / character
 * collider), kept while its shapes are rebuilt, so the pairs it is in carry on over a rebuild.
 */
interface ColliderInfo {
    /** Its cannon shapes now (several for a capsule; 0: gone or being rebuilt). */
    shapes: number
    /** Its shape's volume (for the mass from density). */
    volume: number
    object: IObject3D
    bodyObject: IObject3D
    record: BodyRecord | null
    comp: PhysicsColliderComponent | null
    contactEvents: boolean
    hitEvents: boolean
    hitThreshold: number
    sensor: boolean
    materialId: number
    layer: number
    mask: number
    id: number
    /** The collider's shape in its body's frame (for the CCD sweep of the actual shapes). */
    desc: PhysicsShapeDesc
}

interface CharacterRecord {
    comp: CharacterControllerComponent
    record: BodyRecord
    mover: ICharacterMover | null
}

interface JointRecord {
    joint: CannonJoint | null
    bodyA: CANNON.Body | null
    bodyB: CANNON.Body | null
    frameB: JointFrame | null
    /** Its target was found once (a name that never matched is warned about). */
    resolved: boolean
}

interface ActivePair {
    id: string
    a: ColliderInfo
    b: ColliderInfo
    /** Shape pairs touching (a capsule is three shapes): the colliders touch while it is above 0. */
    count: number
    sensor: boolean
    touch: boolean
}

const _v1 = new Vector3(), _v2 = new Vector3(), _v3 = new Vector3(), _q1 = new Quaternion(), _q2 = new Quaternion(), _q3 = new Quaternion(), _s = new Vector3()
const _vTeleport = new Vector3()
/** The collider component properties live shapes take in place (no rebuild: their contacts carry on). */
const inPlaceColliderKeys = ['friction', 'restitution', 'density', 'materialId', 'filterLayer', 'filterMask', 'contactEvents', 'hitEvents', 'hitThreshold']
const identity = new Matrix4()
const isIdentity = (m: Matrix4) => {
    const a = m.elements, b = identity.elements
    for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return false
    return true
}
/** Rapier's damping `v / (1 + d dt)` (the core's convention) as cannon-es's `v (1 - c)^dt`: `c = 1 - e^-d`. */
const cannonDamping = (d: number) => 1 - Math.exp(-Math.max(0, d))

/**
 * cannon-es physics for threepipe: a cannon-es world, stepped at a fixed rate on the viewer's `preFrame`, built from
 * threepipe's core physics components (PhysicsBodyComponent, PhysicsColliderComponent, PhysicsJointComponent,
 * CharacterControllerComponent). Implements `IPhysicsPlugin`: switching to another engine (`@threepipe/rapier`) is
 * removing this plugin and adding the other; the scene's components stay the same data.
 *
 * - The same loop as `@threepipe/rapier`'s: a fixed step (core FixedStepClock), objects of awake bodies drawn between the
 *   last two steps, nothing allocated per frame, the viewer marked dirty and the shadows reset once, only when
 *   something moved; the converge-mode recording clock.
 * - What cannon-es lacks is done another way and reported in {@link capabilities}: capsules from spheres and a
 *   cylinder, cones and hulls as convex polyhedra, a dynamic triangle mesh as its hull and a static one as thin prisms
 *   (cannon-es's Trimesh collides only with spheres and planes), gravity scale as a force, shape casts and overlaps
 *   through cannon-es's own narrowphase (casts by stepping and bisection), prismatic and rope joints from cannon-es
 *   equations, a revolute position motor as a velocity motor, CCD as a swept bounding sphere (see `_sweep`). Not at all:
 *   revolute limits, prismatic and spherical motors.
 * - Mass from density: cannon-es takes a body's mass; the plugin sums its colliders' volumes x densities. cannon-es puts
 *   a body's centre of mass at its origin and its inertia from its bounding box.
 *
 * ```ts
 * import * as CANNON from 'cannon-es'
 * const physics = viewer.addPluginSync(new CannonPhysicsPlugin(CANNON))
 * ecp.addComponent(mesh, PhysicsBodyComponent)
 * ```
 */
@uiFolderContainer('Cannon Physics')
export class CannonPhysicsPlugin extends AViewerPluginSync<PhysicsPluginEventMap> implements IPhysicsPlugin, IPhysicsComponentHost {
    public static readonly PluginType = 'CannonPhysicsPlugin'
    readonly isPhysicsPlugin = true
    /** The physics contract this plugin implements (a literal: not threepipe's PHYSICS_CONTRACT_VERSION, which may be newer). */
    readonly contractVersion = 1
    dependencies = [EntityComponentPlugin]

    @serialize()
    @uiToggle('Enabled')
        enabled = true

    @serialize()
    @onChange(CannonPhysicsPlugin.prototype._applySettings)
    @uiToggle('Running')
        running = true

    /**
     * The scene's physics world settings ({@link PhysicsWorldComponent}, saved with the scene, read by any engine):
     * `gravity`, `stepRate`, `maxStepsPerFrame`, `budget` and `lengthUnitsPerMeter` below read and write it.
     */
    @uiConfig()
    readonly worldSettings = new PhysicsWorldSettings(() => this._viewer, () => this._applySettings())

    /** World units per second squared (the scene's world). A frozen vector: assign a new one to change it. */
    get gravity(): Vector3 { return this.worldSettings.gravity }
    set gravity(v: V3Like) { this.worldSettings.gravity = v }
    /** Fixed steps per second (the scene's world). */
    get stepRate() { return this.worldSettings.stepRate }
    set stepRate(v: number) { this.worldSettings.stepRate = v }
    /** The most steps in a frame (the scene's world). */
    get maxStepsPerFrame() { return this.worldSettings.maxStepsPerFrame }
    set maxStepsPerFrame(v: number) { this.worldSettings.maxStepsPerFrame = v }
    /** Stop a frame's steps when they took longer than the frame (the scene's world). */
    get budget() { return this.worldSettings.budget }
    set budget(v: boolean) { this.worldSettings.budget = v }

    /** Solver iterations (cannon-es's default 10): more for stacks and chains. */
    @serialize()
    @onChange(CannonPhysicsPlugin.prototype._applySettings)
    @uiNumber('Solver iterations')
        solverIterations = 10

    /** Scene units in a metre (the scene's world; scales the sleep speed and the thickness of static triangle meshes). */
    get lengthUnitsPerMeter() { return this.worldSettings.lengthUnitsPerMeter }
    set lengthUnitsPerMeter(v: number) { this.worldSettings.lengthUnitsPerMeter = v }

    @serialize()
    @onChange(CannonPhysicsPlugin.prototype._applySettings)
    @uiToggle('Debug view')
        debug = false

    @uiButton('Step once (while paused)')
        stepOnce = () => this.clock.stepOnce()

    @uiButton('Reset')
        resetButton = () => this.reset()

    @uiMonitor('Awake bodies')
        awake = 0

    /** The frame's time step (s) from the viewer's delta time (s); null: the delta time or the recording's. */
    timeSource: ((deltaTime: number) => number) | null = null

    readonly capabilities: PhysicsCapabilities = {
        engine: 'cannon-es',
        // the plugin sweeps fast CCD bodies before each step, see _sweep
        ccd: 'emulated',
        shapeCast: 'emulated',
        overlap: 'emulated',
        dynamicTrimesh: 'emulated',
        // heightfield: cannon-es's needs square cells (others are prisms) and a dynamic one is its hull
        shapes: {box: 'native', sphere: 'native', capsule: 'emulated', cylinder: 'native', cone: 'emulated', hull: 'emulated', trimesh: 'emulated', heightfield: 'emulated'},
        gravityScale: 'emulated',
        lockRotation: 'native',
        joints: {fixed: 'native', revolute: 'native', prismatic: 'emulated', spherical: 'native', distance: 'emulated'},
        // spherical: the twist limit is symmetric (the larger of lower and upper)
        jointLimits: {fixed: false, revolute: false, prismatic: 'emulated', spherical: 'emulated', distance: 'emulated'},
        // revolute: a velocity motor; the position mode is a velocity towards the target angle
        jointMotors: {fixed: false, revolute: 'emulated', prismatic: false, spherical: false, distance: false},
        jointSprings: {fixed: false, revolute: false, prismatic: false, spherical: false, distance: 'native'},
        // cannon-es can't break joints: the plugin reads the equations' forces after each step
        breakableJoints: 'emulated',
        // the same JS engine gives the same results; cannon-es and the plugin use Math.pow, exp and atan2, which JS
        // engines may round differently, so not across browsers
        determinism: 'same-build',
        characterController: 'core',
    }

    readonly C: CannonModule | null = null
    /** The cannon-es world (null until a module is given). */
    world: CANNON.World | null = null
    readonly clock = new FixedStepClock()
    private _classes: CannonConstraintClasses | null = null
    private _debugView: CannonDebugView | null = null

    /**
     * @param cannon - the cannon-es module (`import * as CANNON from 'cannon-es'`), or nothing and {@link init} later.
     */
    constructor(cannon?: CannonModule) {
        super()
        if (cannon) this.init(cannon)
    }

    /** Creates the world with the cannon-es module. */
    init(cannon: CannonModule) {
        if (this.world) return this.world
        ;(this as {C: CannonModule | null}).C = cannon
        const world = this.world = new cannon.World({gravity: new cannon.Vec3(this.gravity.x, this.gravity.y, this.gravity.z)})
        world.allowSleep = true
        // sweep and prune instead of the naive O(n^2) pairs: piles of hundreds of bodies
        world.broadphase = new cannon.SAPBroadphase(world)
        // friction and restitution come from the per-pair contact materials (the colliders' values averaged)
        world.defaultContactMaterial.friction = 0.5
        world.defaultContactMaterial.restitution = 0
        world.addEventListener('beginShapeContact', this._onBeginShapeContact)
        world.addEventListener('endShapeContact', this._onEndShapeContact)
        this._classes = createConstraintClasses(cannon)
        this._query = new cannon.Body({mass: 1, type: cannon.Body.DYNAMIC})
        this.clock.clock = this._clock
        this._applySettings()
        for (const c of this._bodyComps) this._createBody(c)
        for (const c of this._colliderComps) if (!this._colliderRecord(c) && !this._bodyOf(c)) this._createFixedCollider(c)
        for (const c of this._charComps) this._addCharacter(c)
        this._jointsDirty = true
        return world
    }

    private _clock = (dt: number) => {
        if (this.timeSource) return this.timeSource(dt)
        const d = this._viewer?.getPlugin(ProgressivePlugin)?.postFrameConvergedRecordingDelta()
        return d === undefined || d < 0 ? dt : d
    }

    protected _applySettings() {
        const w = this.world
        // the decorated settings call this while the fields are made, before the clock exists
        if (!this.clock) return
        this.clock.running = this.running
        if (this.stepRate > 0) this.clock.stepRate = this.stepRate
        this.clock.maxStepsPerFrame = Math.max(1, Math.floor(this.maxStepsPerFrame) || 1)
        this.clock.budget = this.budget
        if (!w || !this.C) return
        const wg = w.gravity
        if (wg.x !== this.gravity.x || wg.y !== this.gravity.y || wg.z !== this.gravity.z) {
            wg.set(this.gravity.x, this.gravity.y, this.gravity.z)
            // sleeping bodies don't feel a new gravity (as Rapier's setter, every dynamic body wakes)
            this._wakeAll()
        }
        ;(w.solver as CANNON.GSSolver).iterations = Math.max(1, Math.floor(this.solverIterations) || 10)
        if (this.debug && !this._debugView) {
            this._debugView = new CannonDebugView(this.C, w, new UnlitLineMaterial({color: '#ff6a1f', transparent: true, opacity: 0.9, depthTest: false, depthWrite: false}))
            const g = this._debugView.group
            g.userData.excludeFromExport = true
            g.userData.userSelectable = false
        }
        if (this._debugView) {
            const g = this._debugView.group
            if (this.debug && this._viewer && g.parent !== this._viewer.scene) this._viewer.scene.addObject(g, {addToRoot: true})
            this._debugView.visible = this.debug
        }
        this._needsRedraw = true
        this.uiConfig?.uiRefresh?.(true)
    }

    fromJSON(data: ISerializedConfig, meta?: SerializationMetaType): this | null | Promise<this | null> {
        const r = super.fromJSON(data, meta)
        this._applySettings()
        return r
    }

    // ---------- the frame ----------

    private _needsRedraw = false
    private readonly _errorsReported = new Set<string>()
    private _offPreFrame?: () => void
    frameTimeMs = 0
    /** Steps done since the world was made. */
    get steps() { return this.clock.steps }
    get bodyCount() { return this.world?.bodies.length ?? 0 }

    private _preFrame = (e: {deltaTime: number}) => {
        const viewer = this._viewer, w = this.world
        if (!viewer || !w || this.isDisabled()) return
        try {
            const t0 = performance.now()
            if (this._jointsDirty) this._buildJoints()
            const g = w.gravity
            if (g.x !== this.gravity.x || g.y !== this.gravity.y || g.z !== this.gravity.z) {
                g.set(this.gravity.x, this.gravity.y, this.gravity.z)
                this._wakeAll()
            }
            const moved = this._update((e.deltaTime || 0) / 1000)
            this.frameTimeMs = performance.now() - t0
            if (moved || this._needsRedraw) {
                this._needsRedraw = false
                viewer.renderManager.resetShadows()
                viewer.setDirty(this)
            }
        } catch (err) {
            this._failed(err)
        }
    }

    private _moved = false
    private _drivenMoved = false

    /**
     * Runs the physics for `seconds` in frames of `frameTime` now, without rendering (the same steps as live): a scene
     * settled before its first frame, a test. Returns whether anything moved.
     */
    simulate(seconds: number, frameTime = 1 / 60) {
        if (!this.world) return false
        let moved = false
        for (let t = 0; t < seconds - 1e-9; t += frameTime) {
            if (this._jointsDirty) this._buildJoints()
            if (this._update(frameTime)) moved = true
        }
        if (moved) this._needsRedraw = true
        return moved
    }

    /** Steps the world for the frame and moves the objects; returns whether anything moved. */
    private _update(deltaTime: number) {
        if (this._driven.length) this._readDriven()
        this.clock.frame(deltaTime, this._step)
        this._drivenMoved = false
        if (this.clock.lastSteps > 0) for (const r of this._driven) {
            const d = r.drive!
            if (d.moving) this._drivenMoved = true
            d.from.copy(d.to)
            d.fromRot.copy(d.toRot)
        }
        this._moved = this._drivenMoved
        if (!this.clock.still) this._sync(this.clock.alpha)
        if (this._debugView?.visible && (this._moved || this._debugDirty)) {
            this._debugView.update()
            this._debugDirty = false
        }
        return this._moved
    }

    private readonly _step = (dt: number, index: number, count: number) => {
        const w = this.world!
        // a change between the frames left colliders without their touches: those end before the step
        this._settle()
        if (this._reclaimDue) this._reclaimMaterials()
        // forces, targets and inputs for this step, before the characters and kinematic targets read theirs
        this._beforeStepEvent.dt = dt
        this._inStepHooks = true
        try {
            this.dispatchEvent(this._beforeStepEvent)
            this._viewer?.getPlugin(EntityComponentPlugin)?.fixedUpdate(dt)
        } finally {
            this._inStepHooks = false
        }
        for (const cr of this._characters.values()) cr.mover?.step(dt)
        // objects driving kinematic bodies: the velocity to the object's pose spread over the frame's steps
        if (this._driven.length) {
            const t = (index + 1) / Math.max(count, index + 1)
            for (const r of this._driven) {
                const d = r.drive!
                if (!d.moving) { r.body.velocity.setZero(); r.body.angularVelocity.setZero(); continue }
                this._velocityTo(r.body, _v1.lerpVectors(d.from, d.to, t), _q1.slerpQuaternions(d.fromRot, d.toRot, t), dt)
            }
        }
        for (const r of this._targeted) {
            if (r.target) this._velocityTo(r.body, r.target.position, r.target.quaternion, dt)
        }
        // gravity scale: the difference as a force
        for (const r of this._scaled) {
            if (r.body.sleepState === this.C!.Body.SLEEPING) continue
            const k = (r.gravityScale - 1) * r.body.mass
            r.body.force.x += w.gravity.x * k
            r.body.force.y += w.gravity.y * k
            r.body.force.z += w.gravity.z * k
        }
        for (const jr of this._joints.values()) jr.joint?.update?.(dt)
        if (this._hitInfos.size > 0) {
            for (const r of this._records.values()) {
                if (r.type === 'static') continue
                if (!r.preLin) { r.preLin = new Vector3(); r.preAng = new Vector3() }
                r.preLin.copy(r.body.velocity as unknown as Vector3)
                r.preAng!.copy(r.body.angularVelocity as unknown as Vector3)
            }
        }
        if (index === count - 1) this._storePoses()
        if (this._ccd.size) for (const r of this._ccd) this._sweep(r, dt)
        if (this._held.size) this._collectHeld()
        w.step(dt)
        if (this._swept.size) this._unsweep(dt)
        // a kinematic target is for one step
        if (this._targeted.size) {
            for (const r of this._targeted) {
                r.target = null
                r.body.velocity.setZero()
                r.body.angularVelocity.setZero()
            }
            this._targeted.clear()
        }
        if (this._contactQueue.length || this._heldCheck.length || this._suspects.size) this._processContacts()
        if (this._breakable.size) this._checkBreaks()
        const events = this._events
        if (events.length) {
            // dispatched after the step, in order; a listener's changes can drop events still queued (see _endPairsOf)
            for (let i = 0; i < events.length; i++) {
                this._dispatching = i
                this._dispatch(events[i])
            }
            this._dispatching = -1
            events.length = 0
            this._eventPairs.length = 0
        }
        this._stepEvent.dt = dt
        this.dispatchEvent(this._stepEvent)
    }

    private readonly _stepEvent: {type: 'step', dt: number} = {type: 'step', dt: 0}
    private readonly _beforeStepEvent: {type: 'beforeStep', dt: number} = {type: 'beforeStep', dt: 0}
    /** In the `beforeStep` listeners and the components' `fixedUpdate` (see setKinematicTarget). */
    private _inStepHooks = false

    /** Sets a kinematic body's velocities so it reaches the pose at the end of the step. */
    private _velocityTo(body: CANNON.Body, position: V3Like, quaternion: Q4Like | null, dt: number) {
        body.velocity.set((position.x - body.position.x) / dt, (position.y - body.position.y) / dt, (position.z - body.position.z) / dt)
        if (!quaternion) { body.angularVelocity.setZero(); return }
        // q_delta = q_target q^-1, the shortest way: axis x angle / dt
        const qd = _q2.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w).multiply(_q1.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w).invert())
        if (qd.w < 0) qd.set(-qd.x, -qd.y, -qd.z, -qd.w)
        const s = Math.sqrt(qd.x * qd.x + qd.y * qd.y + qd.z * qd.z)
        if (s < 1e-9) { body.angularVelocity.setZero(); return }
        const angle = 2 * Math.atan2(s, qd.w)
        const k = angle / s / dt
        body.angularVelocity.set(qd.x * k, qd.y * k, qd.z * k)
    }

    private _readDriven() {
        for (const r of this._driven) {
            const d = r.drive!
            worldPose(r.object, d.to, d.toRot, _s)
            d.moving = !d.to.equals(d.from) || !d.toRot.equals(d.fromRot)
        }
    }

    private _storePoses() {
        const SLEEPING = this.C!.Body.SLEEPING
        for (const r of this._bound) {
            const b = r.binding!, body = r.body
            if (b.fixed) continue
            const asleep = body.sleepState === SLEEPING
            if (asleep && b.rest) continue
            b.rest = asleep
            b.prevPos.set(body.position.x, body.position.y, body.position.z)
            b.prevRot.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w)
        }
    }

    /** The parent's inverse world transform, read now (null when it is the identity). */
    private _readParent(r: BodyRecord, b: Binding) {
        const p = r.object.parent
        if (p) {
            p.updateWorldMatrix(true, false)
            if (!isIdentity(p.matrixWorld)) {
                b.parentInv = (b.parentInv ?? new Matrix4()).copy(p.matrixWorld).invert()
                b.parentRotInv = b.parentRotInv ?? new Quaternion()
                p.matrixWorld.decompose(_v3, b.parentRotInv, _s)
                b.parentRotInv.invert()
                return
            }
        }
        b.parentInv = null
        b.parentRotInv = null
    }

    /** Whether the parent's world matrix changed since the binding last read it. */
    private _parentMoved(r: BodyRecord, b: Binding) {
        const p = r.object.parent
        if (!p) return false
        p.updateWorldMatrix(true, false)
        if (!b.parentMatrix) { b.parentMatrix = p.matrixWorld.clone(); return true }
        if (b.parentMatrix.equals(p.matrixWorld)) return false
        b.parentMatrix.copy(p.matrixWorld)
        return true
    }

    /**
     * Orders the bound records parents first and marks those under a bound or driven ancestor, after bindings or drives
     * changed: a body on a body is written after its parent's object moved, through the parent's current matrix.
     */
    private _orderBound() {
        this._boundDirty = false
        const moving = new Set<Object3D>()
        for (const r of this._bound) if (!r.binding!.fixed) moving.add(r.object)
        for (const r of this._driven) moving.add(r.object)
        for (const r of this._bound) {
            const b = r.binding!
            let depth = 0, follow = false
            for (let p = r.object.parent; p; p = p.parent) {
                depth++
                if (moving.has(p)) follow = true
            }
            b.depth = depth
            b.follow = follow
        }
        this._bound.sort((x, y) => x.binding!.depth - y.binding!.depth)
    }

    private _write(r: BodyRecord, pos: Vector3, rot: Quaternion) {
        const o = r.object, b = r.binding!
        if (b.follow) this._readParent(r, b)
        if (b.parentInv) {
            o.position.copy(pos).applyMatrix4(b.parentInv)
            o.quaternion.copy(_q2.copy(b.parentRotInv!).multiply(rot))
        } else {
            o.position.copy(pos)
            o.quaternion.copy(rot)
        }
        o.updateMatrix()
        this._moved = true
    }

    private _sync(alpha: number) {
        const SLEEPING = this.C!.Body.SLEEPING
        let awake = 0
        if (this._boundDirty) this._orderBound()
        for (const r of this._bound) {
            const b = r.binding!, body = r.body
            if (b.fixed) {
                // a static body under a moving parent: its local pose changes when the parent moved
                if (b.follow && this._parentMoved(r, b)) this._write(r, b.prevPos, b.prevRot)
                continue
            }
            if (body.sleepState === SLEEPING) {
                // asleep under a moving parent: its local pose changes, written when the parent moved (a resting scene
                // stops redrawing)
                if (b.follow && !b.awake) {
                    if (this._parentMoved(r, b)) this._write(r, b.prevPos, b.prevRot)
                    continue
                }
                if (!b.awake) continue
                b.awake = false
                b.rest = true
                b.prevPos.set(body.position.x, body.position.y, body.position.z)
                b.prevRot.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w)
                this._write(r, b.prevPos, b.prevRot)
                continue
            }
            b.awake = true
            awake++
            const pos = _v1.set(body.position.x, body.position.y, body.position.z)
            const rot = _q1.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w)
            if (alpha < 1) this._write(r, pos.lerpVectors(b.prevPos, pos, alpha), rot.slerpQuaternions(b.prevRot, rot, alpha))
            else this._write(r, pos, rot)
        }
        this.awake = awake
    }

    private _bindRecord(r: BodyRecord) {
        const b: Binding = {prevPos: new Vector3(), prevRot: new Quaternion(), awake: true, rest: false, parentInv: null, parentRotInv: null, depth: 0, follow: false, parentMatrix: null, fixed: r.type === 'static'}
        this._readParent(r, b)
        b.prevPos.set(r.body.position.x, r.body.position.y, r.body.position.z)
        b.prevRot.set(r.body.quaternion.x, r.body.quaternion.y, r.body.quaternion.z, r.body.quaternion.w)
        r.binding = b
        this._bound.push(r)
        this._boundDirty = true
        this._write(r, b.prevPos, b.prevRot)
        this._needsRedraw = true
    }

    private _snap(r: BodyRecord) {
        const b = r.binding
        if (!b) return
        b.awake = true
        b.rest = false
        b.prevPos.set(r.body.position.x, r.body.position.y, r.body.position.z)
        b.prevRot.set(r.body.quaternion.x, r.body.quaternion.y, r.body.quaternion.z, r.body.quaternion.w)
        this._write(r, b.prevPos, b.prevRot)
        this._needsRedraw = true
    }

    private _wakeAll() {
        for (const b of this.world?.bodies ?? []) if (b.type === this.C!.Body.DYNAMIC) b.wakeUp()
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        // one physics plugin a viewer: the components talk to the first (getPhysicsComponentHost); a second would build
        // the same bodies in its own world, out of sync. It stays idle until added again without the other
        const other = getPhysicsPlugin(viewer)
        if (other && other !== this) {
            console.error(`CannonPhysicsPlugin: the viewer already has a physics plugin (${other.capabilities.engine}): remove it before adding this one; this one does nothing`)
            return
        }
        this._offPreFrame = viewer.on('preFrame', {order: -1, callback: this._preFrame})
        const ecp = viewer.getPlugin(EntityComponentPlugin)
        if (!ecp) console.error('CannonPhysicsPlugin: EntityComponentPlugin is required')
        // the core components, and the threepipe editor's old cannon components loaded as them (kept when removed: data)
        for (const t of [PhysicsBodyComponent, PhysicsColliderComponent, PhysicsJointComponent, CharacterControllerComponent, ...legacyCannonComponents]) if (ecp && !ecp.hasComponentType(t)) ecp.addComponentType(t)
        ecp?.addEventListener('unregisterComponent', this._onUnregister)
        // world settings set before the plugin had a viewer go into the scene's world
        this.worldSettings.flush()
        this._applySettings()
        for (const c of startedPhysicsComponents(viewer)) this.physicsComponentStarted(c)
    }

    private _onUnregister = (e: {component: unknown, object?: Object3D}) => {
        if (!(e.component instanceof PhysicsBodyComponent) || !this.world) return
        // its collider components go on the next body above, or become fixed colliders
        const rebuild = new Set<BodyRecord>()
        // (on its object and below: the only ones it can have held)
        for (const c of e.object ? this._collidersAround(e.object) : this._colliderComps) {
            if (this._colliderRecord(c)) continue
            const body = this._bodyOf(c)
            const r = body && this._records.get(body)
            if (r) rebuild.add(r)
            else if (!body) this._createFixedCollider(c)
        }
        for (const r of this._boundsUsersFrom(e.object ?? null)) rebuild.add(r)
        for (const r of rebuild) this._buildColliders(r)
        this._settle()
    }

    onRemove(viewer: ThreeViewer) {
        this._offPreFrame?.()
        this._offPreFrame = undefined
        viewer.getPlugin(EntityComponentPlugin)?.removeEventListener('unregisterComponent', this._onUnregister)
        this._teardown(false)
        this._bodyComps.clear()
        this._colliderComps.clear()
        this._jointComps.clear()
        this._charComps.clear()
        this._debugView?.group.removeFromParent()
        super.onRemove(viewer)
    }

    dispose() {
        this._debugView?.dispose()
        this._debugView = null
        this.world = null
        super.dispose()
    }

    // ---------- components ----------

    private readonly _bodyComps = new Set<PhysicsBodyComponent>()
    private readonly _colliderComps = new Set<PhysicsColliderComponent>()
    private readonly _jointComps = new Set<PhysicsJointComponent>()
    private readonly _charComps = new Set<CharacterControllerComponent>()
    private readonly _records = new Map<BodyRecord['owner'], BodyRecord>()
    private readonly _byObject = new Map<Object3D, BodyRecord>()
    private readonly _characters = new Map<CharacterControllerComponent, CharacterRecord>()
    private readonly _joints = new Map<PhysicsJointComponent, JointRecord>()
    private readonly _breakable = new Map<PhysicsJointComponent, JointRecord>()
    private _jointsDirty = false
    private readonly _poses = new PoseSnapshot()
    private readonly _shapeInfo = new Map<CANNON.Shape, ColliderInfo>()
    /** Bodies whose objects follow them, in a dense array (the sync loop). */
    private readonly _bound: BodyRecord[] = []
    /** Bound or driven records changed: order them again before the next sync (see _orderBound). */
    private _boundDirty = false
    /** Kinematic bodies following their objects. */
    private readonly _driven: BodyRecord[] = []
    private readonly _targeted = new Set<BodyRecord>()
    private readonly _scaled = new Set<BodyRecord>()
    private _seq = 0
    private _debugDirty = false

    /** The cannon-es body of an object's body component or character, or null. */
    bodyOf(object: Object3D): CANNON.Body | null { return this._byObject.get(object)?.body ?? null }

    /** The cannon-es shapes of a collider component (several for a capsule), or an empty array. */
    shapesOf(component: PhysicsColliderComponent): readonly CANNON.Shape[] {
        const r = this._colliderRecord(component)
        return r?.colliders.get(component) ?? []
    }

    /** The cannon-es constraint of a joint component, or null (built before the next step). */
    constraintOf(component: PhysicsJointComponent): CANNON.Constraint | null {
        if (this._jointsDirty) this._buildJoints()
        return this._joints.get(component)?.joint?.constraint ?? null
    }

    physicsComponentStarted(c: APhysicsComponent) {
        // the scene's world settings (read through worldSettings): applied again
        if (c instanceof PhysicsWorldComponent) return this._applySettings()
        if (c instanceof PhysicsBodyComponent) this._addBodyComponent(c)
        else if (c instanceof PhysicsColliderComponent) this._addColliderComponent(c)
        else if (c instanceof PhysicsJointComponent) {
            this._playStarts()
            this._jointComps.add(c)
            this._jointsDirty = true
        } else if (c instanceof CharacterControllerComponent) this._addCharacter(c)
        this._settle()
    }

    physicsComponentStopped(c: APhysicsComponent) {
        // the scene's world settings (read through worldSettings): applied again
        if (c instanceof PhysicsWorldComponent) return this._applySettings()
        if (c instanceof PhysicsBodyComponent) this._removeBodyComponent(c)
        else if (c instanceof PhysicsColliderComponent) this._removeColliderComponent(c)
        else if (c instanceof PhysicsJointComponent) {
            this._jointComps.delete(c)
            this._removeJoint(c)
        } else if (c instanceof CharacterControllerComponent) this._removeCharacter(c)
        this._settle()
    }

    physicsComponentChanged(c: APhysicsComponent, key: string) {
        // the scene's world settings (read through worldSettings): applied again
        if (c instanceof PhysicsWorldComponent) return this._applySettings()
        if (c instanceof PhysicsBodyComponent) this._refreshBody(c, key)
        else if (c instanceof PhysicsColliderComponent) {
            // a material, filter or event setting goes on the live shapes; a shape change rebuilds them (its touches carry
            // on when it still touches)
            if (!inPlaceColliderKeys.includes(key) || !this._updateCollider(c, key)) this._refreshCollider(c)
        } else if (c instanceof PhysicsJointComponent) {
            if (!this._jointComps.has(c)) return
            // a motor or a limit keeps the joint's frames; a new target, type or frame A recomputes an automatic frame B
            this._removeJoint(c, !PhysicsJointComponent.FrameKeys.includes(key))
            this._jointsDirty = true
        } else if (c instanceof CharacterControllerComponent) this._refreshCharacter(c, key)
        this._settle()
        this._needsRedraw = true
    }

    reset() {
        if (!this._viewer) return
        this._teardown(true)
        this._bodyComps.clear()
        this._colliderComps.clear()
        this._jointComps.clear()
        this._charComps.clear()
        this.clock.reset()
        for (const c of startedPhysicsComponents(this._viewer)) {
            if (c instanceof PhysicsJointComponent) c.broken = false // a reset replays the scene as it started
            this.physicsComponentStarted(c)
        }
        this._settle()
        this._needsRedraw = true
    }

    private _teardown(keepPoses: boolean) {
        for (const c of [...this._joints.keys()]) this._removeJoint(c)
        for (const c of [...this._characters.keys()]) this._dropCharacter(c)
        // newest first, so a rebuild adds them in the same order
        for (const r of [...this._records.values()].sort((a, b) => b.seq - a.seq)) this._removeRecord(r)
        this._poses.restoreAll(keepPoses, CannonPhysicsPlugin.PluginType)
        // the touches end with the scene (reported, as for any removed collider)
        this._settle()
        this._activePairs.clear()
        this._bodyPairs.clear()
        this._suspects.clear()
        this._shapePairs.clear()
        this._shapeKeys.clear()
        this._held.clear()
        this._masklessShapes.clear()
        this._contactQueue.length = 0
        this._infos.clear()
        this._compsByObject.clear()
        this._compOrder.clear()
        this._reclaimMaterials()
        this._needsRedraw = true
    }

    private _playStarts() {
        if (!this._bodyComps.size && !this._colliderComps.size && !this._charComps.size && !this._jointComps.size) this.clock.reset()
    }

    private _bodyOf(c: PhysicsColliderComponent) {
        return EntityComponentPlugin.GetComponentInParent(c.object, PhysicsBodyComponent) as PhysicsBodyComponent | null
    }

    /** Started collider components by object (a body finds its own in its subtree, see {@link _ownColliders}). */
    private readonly _compsByObject = new Map<Object3D, PhysicsColliderComponent[]>()
    /** Start order of the collider components (shapes are made in it). */
    private readonly _compOrder = new Map<PhysicsColliderComponent, number>()
    private _compSeq = 0

    /**
     * The started collider components a body owns: on its object and below, down to the objects with a body of their
     * own, in start order. Linear in the subtree (a scan of every collider component per body made a play's start
     * quadratic in the bodies).
     */
    private _ownColliders(owner: PhysicsBodyComponent, out: PhysicsColliderComponent[] = []) {
        const visit = (o: Object3D) => {
            const comps = this._compsByObject.get(o)
            if (comps) for (const c of comps) out.push(c)
            for (const ch of o.children) if (!this._nestedBody(ch)) visit(ch)
        }
        visit(owner.object)
        if (out.length > 1) out.sort((a, b) => (this._compOrder.get(a) ?? 0) - (this._compOrder.get(b) ?? 0))
        return out
    }

    /**
     * The started collider components a body on `object` can have held or kept from the meshes around it: on and below
     * `object` (bodies below included), and above it up to the nearest body (bounds colliders that left its meshes out).
     */
    private _collidersAround(object: Object3D, out: PhysicsColliderComponent[] = []) {
        object.traverse(o => {
            const comps = this._compsByObject.get(o)
            if (comps) for (const c of comps) out.push(c)
        })
        for (let a = object.parent; a; a = a.parent) {
            const comps = this._compsByObject.get(a)
            if (comps) for (const c of comps) out.push(c)
            if (this._nestedBody(a)) break
        }
        return out
    }

    /** The record holding a collider component's shapes: its body's, or its own fixed one. */
    private _colliderRecord(c: PhysicsColliderComponent): BodyRecord | null {
        const own = this._records.get(c)
        if (own) return own
        const body = this._bodyOf(c)
        const r = body ? this._records.get(body) : undefined
        return r && r.colliders.has(c) ? r : null
    }

    private _addBodyComponent(c: PhysicsBodyComponent) {
        if (this._bodyComps.has(c)) return
        this._playStarts()
        this._bodyComps.add(c)
        this._poses.save(c.object)
        if (this.world) this._createBody(c)
    }

    private _removeBodyComponent(c: PhysicsBodyComponent) {
        if (!this._bodyComps.delete(c)) return
        const r = this._records.get(c)
        if (r) this._removeRecord(r)
        this._poses.restore(c.object, false, CannonPhysicsPlugin.PluginType)
        this._needsRedraw = true
    }

    private _refreshBody(c: PhysicsBodyComponent, key: string) {
        if (!this._bodyComps.has(c) || !this.C) return
        const r = this._records.get(c)
        if (key === 'enabled') {
            if (c.enabled && !r) this._createBody(c)
            else if (!c.enabled && r) this._removeRecord(r)
            return
        }
        if (!r) return
        const b = r.body
        if (key === 'startAsleep' || key === 'linearVelocity' || key === 'angularVelocity') return
        if (key === 'linearDamping') b.linearDamping = cannonDamping(c.linearDamping)
        else if (key === 'angularDamping') b.angularDamping = cannonDamping(c.angularDamping)
        else if (key === 'canSleep') {
            b.allowSleep = c.canSleep
            if (!c.canSleep) b.wakeUp()
        } else if (key === 'gravityScale') this._setGravityScale(r, c.gravityScale)
        else if (key === 'lockRotation') b.angularFactor.set(c.lockRotation[0] ? 0 : 1, c.lockRotation[1] ? 0 : 1, c.lockRotation[2] ? 0 : 1)
        else if (key === 'ccd') this._setCcd(r, c.ccd)
        else if (key === 'mass' && this._bodyType(c) === r.type) {
            r.mass = this._bodyMass(c)
            this._applyMass(r)
            if (r.type === 'dynamic') b.wakeUp()
        } else {
            // the type changed: rebuilt where it is, moving on as it was
            const lin = b.velocity.clone(), ang = b.angularVelocity.clone()
            const pos = b.position.clone(), rot = b.quaternion.clone()
            this._removeRecord(r)
            this._createBody(c, {pos, rot, lin, ang}, r.ownInfo)
        }
        this._needsRedraw = true
    }

    private _setCcd(r: BodyRecord, on: boolean) {
        if (on && r.type === 'dynamic') this._ccd.add(r)
        else this._ccd.delete(r)
    }

    /** CCD bodies (swept before each step). */
    private readonly _ccd = new Set<BodyRecord>()
    /** Each CCD body's bounding sphere as a query shape (its own object: the query shape cache keeps one per body). */
    private readonly _sweepShapes = new WeakMap<BodyRecord, {type: 'sphere', radius: number}>()
    private readonly _sweepOptions: PhysicsQueryOptions = {exclude: []}
    private readonly _sweepSeen = new Set<ColliderInfo>()
    private readonly _sweepPos = new Vector3()
    private readonly _sweepRot = new Quaternion()
    private readonly _sweepDir = new Vector3()

    /**
     * Continuous collision for a fast body (cannon-es has none): its bounding sphere is swept along its motion of the
     * coming step, and when it would hit something on the way it is moved to the hit (a little into the collider), so the
     * step's narrowphase finds a shallow contact there and the solver stops it, instead of finding it deep inside (a cannonball
     * at 38 m/s moves 0.3 m in a 120 Hz step: it ended embedded in a block, which did not move) or past a thin collider.
     * Motion clamping as in Bullet's CCD; only for a body that moves more than a quarter of its thinnest shape's width
     * along the motion in the step (a disc swept along its axis is as thick as the disc, not as wide as its radius).
     */
    private _sweep(r: BodyRecord, dt: number) {
        const b = r.body
        if (b.sleepState === this.C!.Body.SLEEPING) return
        const radius = b.boundingRadius
        const dx = b.velocity.x * dt, dy = b.velocity.y * dt, dz = b.velocity.z * dt
        const len = Math.hypot(dx, dy, dz)
        if (!(radius > 0) || !(len > 0)) return
        // the thinnest shape's half width along the motion: one moving less than half of it can't pass anything in the
        // step (its start and end overlap), and the push into a hit below stays under it
        const dir = this._sweepDir.set(dx / len, dy / len, dz / len)
        let half = Infinity
        for (const s of b.shapes) {
            const info = this._shapeInfo.get(s)
            if (!info || info.sensor) continue
            const rot = this._sweepRot.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).multiply(info.desc.quaternion)
            half = Math.min(half, widthAlong(info.desc.shape, rot, dir) / 2)
        }
        if (len < half * 0.5) return
        let shape = this._sweepShapes.get(r)
        if (!shape) this._sweepShapes.set(r, shape = {type: 'sphere', radius})
        shape.radius = radius
        ;(this._sweepOptions.exclude as Object3D[])[0] = r.object
        // only what the body collides with: its shapes' layers and masks against the other colliders', both ways (the
        // solver ignores the others, and a sweep stopped at one would move the body for nothing)
        let layer = 0, mask = 0
        for (const s of b.shapes) { layer |= s.collisionFilterGroup; mask |= s.collisionFilterMask }
        this._sweepOptions.layer = layer & 0xffff
        this._sweepOptions.mask = mask & 0xffff
        const delta = {x: dx, y: dy, z: dz}
        // the bounding sphere first (one cast, most fast bodies hit nothing), then the body's own shapes: the sphere
        // touching something doesn't mean they do (a cube face on reaches 0.5, its sphere 0.87), and moved only to the
        // sphere's hit the body stayed apart, got no contact, and integrated the whole step through a thin wall. A sphere
        // that starts in a collider is no answer either: the body may still be apart from it (a cube face on, 0.3 from a
        // wall its sphere reaches into), so its shapes decide then too
        const hit = this.shapeCast(shape, b.position, _q1.identity(), delta, this._sweepOptions)
        if (!hit || !hit.startedInside && hit.fraction >= 1) return
        let fraction = Infinity
        const seen = this._sweepSeen
        seen.clear()
        for (const s of b.shapes) {
            const info = this._shapeInfo.get(s)
            if (!info || info.sensor || seen.has(info)) continue
            seen.add(info)
            const d = info.desc
            const rot = this._sweepRot.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w)
            const pos = this._sweepPos.copy(d.position).applyQuaternion(rot)
            pos.x += b.position.x; pos.y += b.position.y; pos.z += b.position.z
            rot.multiply(d.quaternion)
            const h = this.shapeCast(d.shape, pos, rot, delta, this._sweepOptions)
            if (h && !h.startedInside && h.fraction < fraction) fraction = h.fraction
        }
        if (!(fraction < 1)) return
        // a little into it: cannon-es makes contacts only for overlapping shapes, and one just short of the collider would
        // get none and integrate through it. Less than half the thinnest shape's half width: still overlapping what it hit
        // (moved past a wall thinner than the push, a thin disc would be through it before the step)
        const k = Math.min(1, (fraction * len + Math.min(0.02 * radius, 0.5 * half)) / len)
        b.position.x += dx * k
        b.position.y += dy * k
        b.position.z += dz * k
        b.aabbNeedsUpdate = true
        // the step integrates the whole step's velocity on top: what it moves the body for the part of the step it took to
        // get here is taken back after it (see _unsweep), so the step moves it k of the way and then 1 - k at the velocity
        // the contact leaves (a fast body grazing a wall moved 1.8 times its speed along it)
        this._swept.set(r, k)
    }

    /** CCD bodies moved to their hit before this step, with the fraction of the step that took. */
    private readonly _swept = new Map<BodyRecord, number>()

    /** After the step: the part of its motion that repeats the CCD advance, taken back (motion clamping, as Bullet's CCD). */
    private _unsweep(dt: number) {
        for (const [r, k] of this._swept) {
            const b = r.body
            b.position.x -= b.velocity.x * dt * k
            b.position.y -= b.velocity.y * dt * k
            b.position.z -= b.velocity.z * dt * k
            b.aabbNeedsUpdate = true
        }
        this._swept.clear()
    }

    private _setGravityScale(r: BodyRecord, scale: number) {
        r.gravityScale = scale
        if (scale !== 1 && r.type === 'dynamic') this._scaled.add(r)
        else this._scaled.delete(r)
    }

    private _bodyType(c: PhysicsBodyComponent): BodyType {
        if (c.type === 'dynamic' && c.object.userData?.physicsMass === 0 && c.mass <= 0) return 'static'
        return c.type
    }

    private _bodyMass(c: PhysicsBodyComponent) {
        const userMass = c.object.userData?.physicsMass
        return c.mass > 0 ? c.mass : typeof userMass === 'number' && userMass > 0 ? userMass : 0
    }

    private _newBody(type: BodyType, pos: V3Like, rot: Q4Like) {
        const C = this.C!
        const body = new C.Body({type: type === 'dynamic' ? C.Body.DYNAMIC : type === 'kinematic' ? C.Body.KINEMATIC : C.Body.STATIC, mass: type === 'dynamic' ? 1 : 0})
        body.position.set(pos.x, pos.y, pos.z)
        body.quaternion.set(rot.x, rot.y, rot.z, rot.w)
        body.previousPosition.copy(body.position)
        body.interpolatedPosition.copy(body.position)
        body.previousQuaternion.copy(body.quaternion)
        body.interpolatedQuaternion.copy(body.quaternion)
        // the colliders' filters decide (cannon checks the bodies' too)
        body.collisionFilterGroup = -1
        body.collisionFilterMask = -1
        const u = this.lengthUnitsPerMeter || 1
        body.sleepSpeedLimit = 0.1 * u
        return body
    }

    private _createBody(c: PhysicsBodyComponent, live?: {pos: V3Like, rot: Q4Like, lin: V3Like, ang: V3Like}, ownInfo?: ColliderInfo | null) {
        const w = this.world
        if (!w || this._records.has(c) || !c.enabled) return
        const o = c.object
        const type = this._bodyType(c)
        const pose = worldPose(o)
        const body = this._newBody(type, live?.pos ?? pose.position, live?.rot ?? pose.quaternion)
        body.linearDamping = cannonDamping(c.linearDamping)
        body.angularDamping = cannonDamping(c.angularDamping)
        body.allowSleep = c.canSleep && type === 'dynamic'
        if (c.lockRotation.some(Boolean)) body.angularFactor.set(c.lockRotation[0] ? 0 : 1, c.lockRotation[1] ? 0 : 1, c.lockRotation[2] ? 0 : 1)
        const r: BodyRecord = {
            owner: c, object: o, body, type, mass: this._bodyMass(c), gravityScale: 1, colliders: new Map(), seq: ++this._seq,
            fallback: false, drive: null, binding: null, target: null, preLin: null, preAng: null, volumeMass: 0, ownInfo: ownInfo ?? null, chunks: null,
        }
        this._records.set(c, r)
        this._byObject.set(o, r)
        this._setGravityScale(r, c.gravityScale)
        this._setCcd(r, c.ccd)
        this._buildColliders(r)
        w.addBody(body)
        if (type === 'dynamic') {
            const lv = live?.lin ?? {x: c.linearVelocity[0] ?? 0, y: c.linearVelocity[1] ?? 0, z: c.linearVelocity[2] ?? 0}
            const av = live?.ang ?? {x: c.angularVelocity[0] ?? 0, y: c.angularVelocity[1] ?? 0, z: c.angularVelocity[2] ?? 0}
            body.velocity.set(lv.x, lv.y, lv.z)
            body.angularVelocity.set(av.x, av.y, av.z)
            if (!live && c.startAsleep && c.canSleep) body.sleep()
        }
        if (type === 'kinematic') {
            r.drive = {from: pose.position.clone(), fromRot: pose.quaternion.clone(), to: pose.position.clone(), toRot: pose.quaternion.clone(), moving: false}
            this._driven.push(r)
            this._boundDirty = true
        } else this._bindRecord(r) // dynamic, and static (written again only under a moving parent)
        for (const above of this._boundsUsersFrom(o.parent)) this._buildColliders(above)
        this._jointsDirty = true
        this._debugDirty = true
        if (this._debugView) this._debugView.needsRebuild = true
        this._needsRedraw = true
    }

    private readonly _nestedBody = (x: Object3D) => !!EntityComponentPlugin.GetComponent(x as IObject3D, PhysicsBodyComponent)

    /** The bodies whose fallback (a box around their meshes) changes when a body is added or removed below `object`. */
    private _boundsUsersFrom(object: Object3D | null) {
        const rebuild = new Set<BodyRecord>()
        for (let a = object; a; a = a.parent) {
            const comps = this._compsByObject.get(a)
            if (comps && !(a as Object3D & {geometry?: BufferGeometry}).geometry?.isBufferGeometry) {
                for (const c of comps) {
                    const r = this._colliderRecord(c)
                    if (!r) continue
                    if (r.owner === c) { this._removeRecord(r); this._createFixedCollider(c) } else rebuild.add(r)
                }
            }
            const bc = EntityComponentPlugin.GetComponent(a as IObject3D, PhysicsBodyComponent) as PhysicsBodyComponent | null
            if (bc) {
                const r = this._records.get(bc)
                if (r?.fallback) rebuild.add(r)
                break
            }
        }
        return rebuild
    }

    /** Removes a record's body, its shapes' infos and its binding (the pose is left to the caller). */
    private _removeRecord(r: BodyRecord) {
        if (this._records.get(r.owner) !== r) return
        this._records.delete(r.owner)
        if (this._byObject.get(r.object) === r) this._byObject.delete(r.object)
        for (const shapes of r.colliders.values()) for (const s of shapes) this._unregisterShape(s)
        r.colliders.clear()
        const bi = this._bound.indexOf(r)
        if (bi >= 0) { this._bound[bi] = this._bound[this._bound.length - 1]; this._bound.pop(); this._boundDirty = true }
        const di = this._driven.indexOf(r)
        if (di >= 0) { this._driven.splice(di, 1); this._boundDirty = true }
        this._targeted.delete(r)
        this._scaled.delete(r)
        this._ccd.delete(r)
        r.binding = null
        // its joints go with it (rebuilt when it comes back)
        for (const [jc, jr] of this._joints) if (jr.bodyA === r.body || jr.bodyB === r.body) this._removeJoint(jc, true)
        this._removeChunks(r)
        this.world?.removeBody(r.body)
        this._jointsDirty = true
        this._debugDirty = true
        if (this._debugView) this._debugView.needsRebuild = true
        this._needsRedraw = true
    }

    private _addColliderComponent(c: PhysicsColliderComponent) {
        if (this._colliderComps.has(c)) return
        this._playStarts()
        this._colliderComps.add(c)
        this._compOrder.set(c, ++this._compSeq)
        const list = this._compsByObject.get(c.object)
        if (list) list.push(c)
        else this._compsByObject.set(c.object, [c])
        if (!this.world) return
        const body = this._bodyOf(c)
        if (!body) this._createFixedCollider(c)
        else {
            const r = this._records.get(body)
            if (r) this._buildColliders(r)
        }
    }

    private _removeColliderComponent(c: PhysicsColliderComponent) {
        if (!this._colliderComps.delete(c)) return
        this._compOrder.delete(c)
        const list = this._compsByObject.get(c.object)
        if (list) {
            const i = list.indexOf(c)
            if (i >= 0) list.splice(i, 1)
            if (!list.length) this._compsByObject.delete(c.object)
        }
        const r = this._colliderRecord(c)
        if (r) {
            if (r.owner === c) this._removeRecord(r)
            else this._buildColliders(r)
        }
        // its touches end now (not carried on: the collider is gone)
        const info = this._infos.get(c)
        if (info) {
            this._infos.delete(c)
            if (!info.shapes) this._endInfo(info)
        }
    }

    /**
     * Puts a material, filter or event setting on the live shapes (no rebuild: what it touches goes on touching). False
     * when it has no shapes now.
     */
    private _updateCollider(c: PhysicsColliderComponent, key: string) {
        const r = this._colliderRecord(c)
        const shapes = r?.colliders.get(c)
        const info = this._infos.get(c)
        if (!r || !shapes?.length || !info) return false
        if (key === 'friction' || key === 'restitution') {
            const m = this._material(c.friction, c.restitution)
            for (const s of shapes) s.material = m
        } else if (key === 'filterLayer' || key === 'filterMask') {
            for (const s of shapes) {
                s.collisionFilterGroup = c.filterLayer
                s.collisionFilterMask = c.filterMask
                if (c.filterMask & 0xffff) this._masklessShapes.delete(s)
                else this._masklessShapes.add(s)
            }
        }
        this._readInfo(info, c)
        if (key === 'density' && r.owner instanceof PhysicsBodyComponent) {
            let volumeMass = 0
            for (const [cc, ss] of r.colliders) {
                const i = ss[0] && this._shapeInfo.get(ss[0])
                if (i) volumeMass += i.volume * (cc ? cc.density : 1)
            }
            r.volumeMass = volumeMass
            this._applyMass(r)
            // a new mass wakes it, as on Rapier (what rests on it or under it is solved again)
            if (r.type === 'dynamic') r.body.wakeUp()
        }
        this._needsRedraw = true
        return true
    }

    private _refreshCollider(c: PhysicsColliderComponent) {
        if (!this._colliderComps.has(c) || !this.world) return
        const r = this._colliderRecord(c)
        if (r && r.owner !== c) this._buildColliders(r)
        else {
            if (r) this._removeRecord(r)
            if (!this._bodyOf(c)) this._createFixedCollider(c)
        }
    }

    /** A collider without a body above it: a static body of its own at its object's pose. */
    private _createFixedCollider(c: PhysicsColliderComponent) {
        const w = this.world
        if (!w || this._records.has(c)) return
        const pose = worldPose(c.object)
        const body = this._newBody('static', pose.position, pose.quaternion)
        const r: BodyRecord = {
            owner: c, object: c.object, body, type: 'static', mass: 0, gravityScale: 1, colliders: new Map(), seq: ++this._seq,
            fallback: false, drive: null, binding: null, target: null, preLin: null, preAng: null, volumeMass: 0, ownInfo: null, chunks: null,
        }
        const desc = shapeFromCollider(c, c.object, pose, false, this._nestedBody)
        const shapes = desc ? this._addShapes(r, desc, c, c.object) : []
        if (!shapes.length) {
            console.warn('PhysicsColliderComponent: no geometry to make a collider from', c.object)
            return
        }
        r.colliders.set(c, shapes)
        this._applyMass(r)
        this._records.set(c, r)
        w.addBody(body)
        this._debugDirty = true
        if (this._debugView) this._debugView.needsRebuild = true
        this._needsRedraw = true
    }

    private _materials = new Map<string, CANNON.Material>()
    /** The cache size past which the unused materials are reclaimed before the next step (see {@link _reclaimMaterials}). */
    private _materialsLimit = 16
    private _reclaimDue = false
    /**
     * A material per friction and restitution, with a contact material for every pair (their values averaged). The
     * pairs grow with the square of the materials, so values no shape uses any more (a friction animated or dragged in
     * the editor) are reclaimed once the cache doubles.
     */
    private _material(friction: number, restitution: number) {
        const key = friction + ',' + restitution
        let m = this._materials.get(key)
        if (m) return m
        const C = this.C!, w = this.world!
        // not here: the shapes of a body being built are not in the world yet, and would lose their material
        if (this._materials.size >= this._materialsLimit) this._reclaimDue = true
        // -1: the contact materials decide (cannon multiplies the materials' own values otherwise)
        m = new C.Material({friction: -1, restitution: -1})
        ;(m as CANNON.Material & {_f: number, _r: number})._f = friction
        ;(m as CANNON.Material & {_f: number, _r: number})._r = restitution
        this._materials.set(key, m)
        for (const other of this._materials.values()) {
            const o = other as CANNON.Material & {_f: number, _r: number}
            w.addContactMaterial(new C.ContactMaterial(m, other, {friction: (friction + o._f) / 2, restitution: (restitution + o._r) / 2}))
        }
        return m
    }

    /** Removes the materials no shape in the world uses, and their contact materials. Between steps (all shapes in the world). */
    private _reclaimMaterials() {
        this._reclaimDue = false
        const w = this.world
        if (!w) return
        const used = new Set<CANNON.Material>()
        for (const b of w.bodies) for (const sh of b.shapes) if (sh.material) used.add(sh.material)
        const gone = new Set<CANNON.Material>()
        for (const [key, m] of this._materials) if (!used.has(m)) { this._materials.delete(key); gone.add(m) }
        if (gone.size) {
            for (const cm of [...w.contactmaterials]) {
                if (gone.has(cm.materials[0]) || gone.has(cm.materials[1])) w.removeContactMaterial(cm)
            }
        }
        this._materialsLimit = Math.max(16, this._materials.size * 2)
    }

    private _infoId = 0
    /** The info of each collider component, kept while it plays (over rebuilds of its shapes). */
    private readonly _infos = new Map<PhysicsColliderComponent, ColliderInfo>()
    /** Colliders with hit events and shapes (the step reads the velocities before it while there are any). */
    private readonly _hitInfos = new Set<ColliderInfo>()
    /** Infos left without shapes by the last change: their touches end in {@link _settle}, unless rebuilt by then. */
    private readonly _pendingEnd = new Set<ColliderInfo>()

    private _readInfo(info: ColliderInfo, c: PhysicsColliderComponent | null) {
        info.contactEvents = !!c?.contactEvents
        info.hitEvents = !!c?.hitEvents
        info.hitThreshold = c?.hitThreshold ?? 0
        info.sensor = !!c?.sensor
        info.materialId = c?.materialId ?? 0
        info.layer = c?.filterLayer ?? 1
        info.mask = c?.filterMask ?? 0xffff
        if (info.hitEvents && info.shapes > 0) this._hitInfos.add(info)
        else this._hitInfos.delete(info)
    }

    /**
     * Adds the cannon shapes of a core shape to the record's body, with the collider's material, filter and sensor, under
     * its component's info (the same over rebuilds; a fallback's or character's on its record). The body's mass and
     * bounds are left to the caller ({@link _applyMass}, once for all its shapes: cannon-es's addShape updates them per
     * shape, which made a static triangle mesh of thousands of prisms quadratic to build).
     */
    private _addShapes(r: BodyRecord, desc: PhysicsShapeDesc, c: PhysicsColliderComponent | null, object: IObject3D): CANNON.Shape[] {
        const C = this.C!
        const u = this.lengthUnitsPerMeter || 1
        if (desc.shape.type === 'trimesh' && r.type === 'dynamic') this._warnOnce('dynamicTrimesh', 'CannonPhysicsPlugin: a triangle mesh on a dynamic body is its convex hull on cannon-es')
        const parts = cannonShapes(C, desc, {dynamic: r.type === 'dynamic', trimeshThickness: 0.1 * u})
        if (!parts.length) return []
        let info = c ? this._infos.get(c) : r.ownInfo
        if (!info) {
            info = {
                shapes: 0, volume: 0, object, bodyObject: object, record: null, comp: c, contactEvents: false, hitEvents: false,
                hitThreshold: 0, sensor: false, materialId: 0, layer: 1, mask: 0xffff, id: ++this._infoId, desc,
            }
            if (c) this._infos.set(c, info)
            else r.ownInfo = info
        }
        info.object = object
        info.bodyObject = r.owner instanceof PhysicsColliderComponent ? object : r.object
        info.record = r.owner instanceof PhysicsColliderComponent ? null : r
        info.desc = desc
        info.volume = shapeVolume(desc.shape)
        info.shapes += parts.length
        this._readInfo(info, c)
        this._pendingEnd.delete(info)
        const material = this._material(c?.friction ?? 0.5, c?.restitution ?? 0)
        const shapes: CANNON.Shape[] = []
        // a static triangle mesh's prisms on bodies of their own, in groups near each other: cannon-es tests every shape
        // pair of two bodies whose bounds meet, so thousands of prisms on one body cost each body near the mesh thousands
        // of tests a step (30 balls on 9,800 triangles: 28 ms a frame, 1.7 on 200); in groups, the broad phase keeps only
        // the groups under them
        const groups = r.type === 'static' && parts.length > CannonPhysicsPlugin.CHUNK_SHAPES ? chunkParts(parts, CannonPhysicsPlugin.CHUNK_SHAPES) : [parts]
        for (const group of groups) {
            if (groups.length > 1) this._pushShapes(this._newChunk(r), group, c, info, material, shapes, true)
            else this._pushShapes(r.body, group, c, info, material, shapes, false)
        }
        return shapes
    }

    /** Static triangle meshes are split into bodies of at most this many prisms (see _addShapes). */
    static CHUNK_SHAPES = 64

    /** A static body at the record's pose, in the world, for a group of its prisms. */
    private _newChunk(r: BodyRecord) {
        const b = this._newBody('static', r.body.position, r.body.quaternion)
        ;(r.chunks ??= []).push(b)
        this.world!.addBody(b)
        return b
    }

    private _pushShapes(body: CANNON.Body, parts: CannonShapePart[], c: PhysicsColliderComponent | null, info: ColliderInfo, material: CANNON.Material, shapes: CANNON.Shape[], chunk: boolean) {
        const C = this.C!
        for (const p of parts) {
            const s = p.shape
            s.material = material
            s.collisionFilterGroup = c?.filterLayer ?? 1
            s.collisionFilterMask = c?.filterMask ?? 0xffff
            // the constructor's option is ignored for false (cannon-es 0.20)
            s.collisionResponse = !c?.sensor
            // cannon-es's Body.addShape without its per-shape mass and bounds update
            body.shapes.push(s)
            body.shapeOffsets.push(new C.Vec3(p.offset.x, p.offset.y, p.offset.z))
            body.shapeOrientations.push(new C.Quaternion(p.orientation.x, p.orientation.y, p.orientation.z, p.orientation.w))
            s.body = body
            this._shapeInfo.set(s, info)
            if (!(s.collisionFilterMask & 0xffff)) this._masklessShapes.add(s)
            shapes.push(s)
        }
        if (chunk) {
            // its bounds now (a record's own body gets them in _applyMass)
            body.updateMassProperties()
            body.updateBoundingRadius()
        }
        body.aabbNeedsUpdate = true
    }

    /** Removes every shape of a body (cannon-es's removeShape, without its per-shape updates; the caller updates). */
    private _clearShapes(r: BodyRecord) {
        for (const shapes of r.colliders.values()) for (const s of shapes) this._unregisterShape(s)
        r.colliders.clear()
        const b = r.body
        for (const s of b.shapes) s.body = null
        b.shapes.length = 0
        b.shapeOffsets.length = 0
        b.shapeOrientations.length = 0
        b.aabbNeedsUpdate = true
        this._removeChunks(r)
    }

    private _removeChunks(r: BodyRecord) {
        if (!r.chunks) return
        for (const chunk of r.chunks) {
            for (const s of chunk.shapes) s.body = null
            this.world?.removeBody(chunk)
        }
        r.chunks = null
    }

    /**
     * A shape goes (removed or rebuilt): its shape pairs are let go without an end. When it was its collider's last, the
     * collider's touches wait: rebuilt, the next step carries on those it still has (and ends the others); removed,
     * they end in {@link _settle}. The bodies it touched wake, so the next step makes their contacts again.
     */
    private _unregisterShape(s: CANNON.Shape) {
        const info = this._shapeInfo.get(s)
        if (!info) return
        this._shapeInfo.delete(s)
        this._masklessShapes.delete(s)
        const keys = this._shapeKeys.get(s)
        if (keys) {
            this._shapeKeys.delete(s)
            for (const k of keys) {
                const sp = this._shapePairs.get(k)
                if (!sp) continue
                this._shapePairs.delete(k)
                this._held.delete(k)
                const other = sp.a === s ? sp.b : sp.a
                this._shapeKeys.get(other)?.delete(k)
                const pair = this._activePairs.get(sp.pairId)
                if (pair && --pair.count <= 0) {
                    pair.count = 0
                    this._suspects.add(pair)
                    for (const rr of [pair.a.record, pair.b.record]) if (rr && rr.type !== 'static') rr.body.wakeUp()
                }
            }
        }
        if (--info.shapes > 0) return
        info.shapes = 0
        this._hitInfos.delete(info)
        this._pendingEnd.add(info)
    }

    /** Ends the touches of the colliders that went and were not made again (after a change, a removal, a reset). */
    private _settle() {
        if (!this._pendingEnd.size) return
        for (const info of [...this._pendingEnd]) if (!info.shapes) this._endInfo(info)
        this._pendingEnd.clear()
    }

    private _endInfo(info: ColliderInfo) {
        this._pendingEnd.delete(info)
        this._hitInfos.delete(info)
        this._endPairsOf(info)
    }

    /** (Re)creates a body's shapes: its collider components (on its object and below, down to another body) or a fallback. */
    private _buildColliders(r: BodyRecord) {
        if (!(r.owner instanceof PhysicsBodyComponent)) return
        const owner = r.owner
        const own = this._ownColliders(owner)
        const previous = new Set<BodyRecord>()
        for (const c of own) {
            // collider components that were fixed colliders until this body came above them
            const fixed = this._records.get(c)
            if (fixed) { this._removeRecord(fixed); continue }
            // or on a body above until this body came between: that body is rebuilt without them
            if (r.colliders.has(c)) continue
            const info = this._infos.get(c)
            if (info?.record && info.record !== r && info.record.colliders.has(c)) previous.add(info.record)
        }
        this._clearShapes(r)
        // the colliders' local transforms from the body's object, not from the body: while it moves, the objects are drawn
        // at the interpolated pose, up to a step behind the body, and that gap would be built into the shapes for good
        const frame = worldPose(r.object)
        const dynamic = r.type === 'dynamic'
        let volumeMass = 0
        for (const c of own) {
            const desc = shapeFromCollider(c, c.object, frame, dynamic, this._nestedBody)
            const shapes = desc ? this._addShapes(r, desc, c, c.object) : []
            if (!shapes.length) {
                console.warn('PhysicsColliderComponent: no geometry to make a collider from', c.object)
                continue
            }
            r.colliders.set(c, shapes)
            volumeMass += shapeVolume(desc!.shape) * c.density
        }
        r.fallback = !r.colliders.size
        if (r.fallback) {
            const desc = shapeFromObject(r.object, {frame, dynamic, skip: this._nestedBody})
            const shapes = desc ? this._addShapes(r, desc, null, r.object) : []
            if (shapes.length) {
                r.colliders.set(null, shapes)
                volumeMass += shapeVolume(desc!.shape)
            } else console.warn('PhysicsBodyComponent: no geometry to make a collider from', r.object)
        }
        r.volumeMass = volumeMass
        this._applyMass(r)
        this._debugDirty = true
        if (this._debugView) this._debugView.needsRebuild = true
        this._needsRedraw = true
        for (const other of previous) this._buildColliders(other)
    }

    /** The body's mass (given, or from its colliders' density and volume), inertia and bounds, after its shapes changed. */
    private _applyMass(r: BodyRecord) {
        const b = r.body
        if (r.type === 'dynamic') {
            const fromVolume = r.volumeMass
            b.mass = r.mass > 0 ? r.mass : fromVolume > 0 ? fromVolume : 1
        } else b.mass = 0
        b.updateMassProperties()
        b.updateBoundingRadius()
        b.aabbNeedsUpdate = true
    }

    // ---------- characters ----------

    /**
     * Makes a character's body and mover: at its object's pose (a play starts), or moving on from the body it replaces
     * (`live`, after a change of its shape or mode).
     */
    private _addCharacter(c: CharacterControllerComponent, live?: {position: V3Like, quaternion: Q4Like, velocity: V3Like, ownInfo: ColliderInfo | null, mover: ICharacterMover | null}) {
        if (this._characters.has(c)) return
        this._playStarts()
        this._charComps.add(c)
        if (!live) this._poses.save(c.object)
        const w = this.world
        if (!w) return
        const spec = characterBodySpec(c)
        const o = c.object
        const pose = live ?? worldPose(o)
        const body = this._newBody(spec.type, pose.position, pose.quaternion)
        body.allowSleep = false
        body.linearDamping = 0
        body.angularDamping = 0
        if (spec.type === 'dynamic') body.angularFactor.set(0, 0, 0)
        const r: BodyRecord = {
            owner: c, object: o, body, type: spec.type, mass: spec.mass, gravityScale: 1, colliders: new Map(), seq: ++this._seq,
            fallback: false, drive: null, binding: null, target: null, preLin: null, preAng: null, volumeMass: 0, ownInfo: live?.ownInfo ?? null, chunks: null,
        }
        this._records.set(c, r)
        this._byObject.set(o, r)
        const shapes = this._addShapes(r, spec.collider, null, o)
        // slides along walls (the movers own the friction)
        const slick = this._material(0, 0)
        for (const s of shapes) s.material = slick
        r.colliders.set(null, shapes)
        this._applyMass(r)
        this._setGravityScale(r, spec.gravityScale)
        w.addBody(body)
        if (live && spec.type === 'dynamic') body.velocity.set(live.velocity.x, live.velocity.y, live.velocity.z)
        this._bindRecord(r)
        const cr: CharacterRecord = {comp: c, record: r, mover: null}
        this._characters.set(c, cr)
        // cannon-es has no character controller: the core one, on this plugin's queries
        const mover = cr.mover = createCoreCharacter(this, c)
        if (live) {
            if (live.mover) mover.carryOver?.(live.mover)
            mover.teleported(_vTeleport.set(live.position.x, live.position.y, live.position.z))
        }
        if (this._debugView) this._debugView.needsRebuild = true
        this._needsRedraw = true
    }

    /**
     * A character setting changed: its shape or mode makes the body and mover again, moving on from where the body is
     * at its velocity; the mass and gravity scale go on the live body; the movers read the others each step.
     */
    private _refreshCharacter(c: CharacterControllerComponent, key: string) {
        if (!this._charComps.has(c)) return
        const cr = this._characters.get(c)
        if (!cr) return
        const r = cr.record, b = r.body
        if (CharacterControllerComponent.BodyKeys.includes(key)) {
            // a kinematic body's velocity is cleared after each step (it is moved to its targets): its world velocity is
            // the mover's read-out (its own and the ground's)
            const v = r.type === 'kinematic' ? c.velocity : b.velocity
            const live = {
                position: {x: b.position.x, y: b.position.y, z: b.position.z}, quaternion: {x: b.quaternion.x, y: b.quaternion.y, z: b.quaternion.z, w: b.quaternion.w},
                velocity: {x: v.x, y: v.y, z: v.z}, ownInfo: r.ownInfo, mover: cr.mover,
            }
            this._dropCharacter(c)
            this._addCharacter(c, live)
            return
        }
        if (r.type !== 'dynamic') return
        if (key === 'mass') {
            r.mass = Math.max(c.mass, 1e-3)
            this._applyMass(r)
        } else if (key === 'gravityScale') this._setGravityScale(r, c.gravityScale)
    }

    private _dropCharacter(c: CharacterControllerComponent) {
        const cr = this._characters.get(c)
        if (!cr) return
        cr.mover?.dispose()
        this._characters.delete(c)
        this._removeRecord(cr.record)
    }

    private _removeCharacter(c: CharacterControllerComponent) {
        this._dropCharacter(c)
        this._charComps.delete(c)
        this._poses.restore(c.object, false, CannonPhysicsPlugin.PluginType)
        this._needsRedraw = true
    }

    // ---------- joints ----------

    private _worldBody: CANNON.Body | null = null

    /**
     * The joint's target object in the scene: `targetObject`, else `target` (a uuid or a name). Null when it names none
     * or one that is not in the scene (removed, or a name that never matched): see {@link _buildJoints}.
     */
    private _targetObject(c: PhysicsJointComponent): Object3D | null {
        const scene = this._viewer?.scene
        if (!scene) return null
        if (c.targetObject) {
            let o: Object3D | null = c.targetObject
            while (o && o !== scene) o = o.parent
            return o ? c.targetObject : null
        }
        const t = c.target
        if (!t) return null
        return scene.getObjectByProperty('uuid', t) ?? scene.getObjectByName(t) ?? null
    }

    /**
     * Whether a joint names a target that is not there now: it is then no joint at all (not a joint to the world, whose
     * frame B would be the old target's), until the target is back. A name that never matched is warned about once.
     */
    private _targetMissing(c: PhysicsJointComponent, jr: JointRecord, target: Object3D | null) {
        if (!c.targetObject && !c.target) return false
        if (target) {
            jr.resolved = true
            return false
        }
        if (!jr.resolved) this._warnOnce('jointTarget:' + c.uuid + ':' + c.target, `CannonPhysicsPlugin: the joint's target "${c.target || c.targetObject?.name || ''}" is not in the scene; the joint waits for it`, c.object)
        return true
    }

    private _jointRecordOf(object: Object3D | null): BodyRecord | null {
        for (let o = object; o; o = o.parent) {
            const r = this._byObject.get(o)
            if (r) return r
        }
        return null
    }

    private _removeJoint(c: PhysicsJointComponent, keepFrame = false) {
        const jr = this._joints.get(c)
        if (!jr) return
        if (jr.joint?.constraint) this.world?.removeConstraint(jr.joint.constraint)
        jr.joint = null
        jr.bodyA = jr.bodyB = null
        this._breakable.delete(c)
        if (!keepFrame) this._joints.delete(c)
    }

    private _anchor() {
        const w = this.world!
        if (!this._worldBody || !w.bodies.includes(this._worldBody)) {
            this._worldBody = this._newBody('static', {x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0, w: 1})
            w.addBody(this._worldBody)
        }
        return this._worldBody
    }

    private _buildJoints() {
        this._jointsDirty = false
        const w = this.world, C = this.C
        if (!w || !C || !this._classes) return
        for (const c of this._jointComps) {
            let jr = this._joints.get(c)
            if (!jr) this._joints.set(c, jr = {joint: null, bodyA: null, bodyB: null, frameB: null, resolved: false})
            if (c.broken) continue
            const ra = this._jointRecordOf(c.object)
            const target = this._targetObject(c)
            if (this._targetMissing(c, jr, target)) {
                if (jr.joint) this._removeJoint(c, true)
                continue
            }
            const rb = target ? this._jointRecordOf(target) : null
            if (!ra || target && !rb) continue
            const bodyB = rb?.body ?? this._anchor()
            if (jr.joint && jr.bodyA === ra.body && jr.bodyB === bodyB) continue
            if (jr.joint?.constraint) w.removeConstraint(jr.joint.constraint)
            const fa = c.frameAPosition, fr = c.frameARotation
            const frameA: JointFrame = {position: new Vector3(fa[0] ?? 0, fa[1] ?? 0, fa[2] ?? 0), quaternion: new Quaternion(fr[0] ?? 0, fr[1] ?? 0, fr[2] ?? 0, fr[3] ?? 1).normalize()}
            let frameB: JointFrame
            if (c.autoFrameB) {
                if (!jr.frameB) {
                    // from the bodies' simulated poses (their objects are drawn between the last two steps: from those,
                    // a moving body was held behind where it is)
                    const simPose = (b: CANNON.Body) => ({position: new Vector3(b.position.x, b.position.y, b.position.z), quaternion: new Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w)})
                    const pa = simPose(ra.body)
                    const wp = frameA.position.clone().applyQuaternion(pa.quaternion).add(pa.position)
                    const wq = pa.quaternion.clone().multiply(frameA.quaternion)
                    const pb = rb ? simPose(rb.body) : {position: new Vector3(), quaternion: new Quaternion()}
                    const inv = pb.quaternion.clone().invert()
                    jr.frameB = {position: wp.sub(pb.position).applyQuaternion(inv), quaternion: inv.multiply(wq)}
                }
                frameB = jr.frameB
            } else {
                const fb = c.frameBPosition, fbr = c.frameBRotation
                frameB = {position: new Vector3(fb[0] ?? 0, fb[1] ?? 0, fb[2] ?? 0), quaternion: new Quaternion(fbr[0] ?? 0, fbr[1] ?? 0, fbr[2] ?? 0, fbr[3] ?? 1).normalize()}
            }
            const mass = effectiveMass(ra.type === 'dynamic' ? ra.body.mass : 0, rb?.type === 'dynamic' ? rb.body.mass : 0)
            const joint = createCannonJoint(C, this._classes, c, ra.body, bodyB, frameA, frameB, mass, (k, m) => this._warnOnce(k, m))
            jr.joint = joint
            jr.bodyA = ra.body
            jr.bodyB = bodyB
            if (joint?.constraint) w.addConstraint(joint.constraint)
            if (joint?.constraint || joint?.spring) {
                ra.body.wakeUp()
                bodyB.wakeUp()
                if (c.breakForce > 0) this._breakable.set(c, jr)
            }
        }
    }

    /**
     * Joints whose equations (a spring: its force) pushed harder than their break force in the step are removed (until
     * the next play).
     */
    private _checkBreaks() {
        for (const [c, jr] of this._breakable) {
            const joint = jr.joint
            if (!joint) continue
            let max = joint.spring ? joint.springForce ?? 0 : 0
            if (!joint.spring && joint.constraint) for (const eq of joint.constraint.equations) max = Math.max(max, Math.abs(eq.multiplier))
            if (max > c.breakForce) {
                if (joint.constraint) this.world?.removeConstraint(joint.constraint)
                jr.joint = null
                c.broken = true
                this._breakable.delete(c)
                // with the step's other events, after them
                this._queue({type: 'jointBreak', object: c.object as IObject3D, target: this._targetObject(c) as IObject3D | null, force: max}, '')
            }
        }
    }

    private readonly _warned = new Set<string>()
    private _warnOnce(key: string, msg: string, ...args: unknown[]) {
        if (this._warned.has(key)) return
        this._warned.add(key)
        console.warn(msg, ...args)
    }

    // ---------- events ----------

    private readonly _contactQueue: {a: CANNON.Shape | null, b: CANNON.Shape | null, begin: boolean}[] = []
    private readonly _onBeginShapeContact = (e: {shapeA: CANNON.Shape | null, shapeB: CANNON.Shape | null}) => {
        this._contactQueue.push({a: e.shapeA, b: e.shapeB, begin: true})
    }
    private readonly _onEndShapeContact = (e: {shapeA: CANNON.Shape | null, shapeB: CANNON.Shape | null}) => {
        this._contactQueue.push({a: e.shapeA, b: e.shapeB, begin: false})
    }
    /** The events of the step, dispatched after it, and each one's pair id (see {@link _endPairsOf}). */
    private readonly _events: PhysicsEvent[] = []
    private readonly _eventPairs: string[] = []
    /** The index of the event being dispatched (-1: none). */
    private _dispatching = -1
    private readonly _activePairs = new Map<string, ActivePair>()
    /** Pairs of a collider that was rebuilt: carried on by a begin in the next step, else they end after it. */
    private readonly _suspects = new Set<ActivePair>()
    /** Shape pairs in contact (by cannon shape ids), with their collider pair, see _processContacts. */
    private readonly _shapePairs = new Map<string, {a: CANNON.Shape, b: CANNON.Shape, pairId: string}>()
    /** The shape pair keys of each shape (a removed shape lets go of its pairs). */
    private readonly _shapeKeys = new Map<CANNON.Shape, Set<string>>()
    /**
     * Shape pairs whose contact cannon-es dropped when both bodies came to rest (a body asleep on a static one or on
     * another sleeping one): the touch goes on. Once a body of the pair is awake at the start of a step, that step either
     * makes the contact again (a begin, which carries the touch on) or not: then the touch ended (a sleeping box
     * teleported into the air, see {@link _checkHeld}).
     */
    private readonly _held = new Map<string, {a: CANNON.Shape, b: CANNON.Shape}>()
    /** Held pairs with an awake body at the start of the step (see _held). */
    private readonly _heldCheck: string[] = []

    private _queue(e: PhysicsEvent, pairId: string) {
        this._events.push(e)
        this._eventPairs.push(pairId)
    }

    private _resting(b: CANNON.Body | null | undefined) {
        return !b || b.sleepState === this.C!.Body.SLEEPING || b.type === this.C!.Body.STATIC
    }

    /** Before the step: the held pairs it decides (a body awake now, so its narrowphase sees the pair). */
    private _collectHeld() {
        const check = this._heldCheck
        check.length = 0
        for (const [k, h] of this._held) if (!this._resting(h.a.body) || !this._resting(h.b.body)) check.push(k)
    }

    /** After the step's contacts: the held pairs it checked and found no contact for ended. */
    private _checkHeld() {
        for (const k of this._heldCheck) {
            const h = this._held.get(k)
            if (!h) continue
            this._held.delete(k)
            this._shapeEnd(k)
        }
        this._heldCheck.length = 0
    }

    /** A shape pair stopped touching: its collider pair ends with its last shape pair. */
    private _shapeEnd(shapeKey: string) {
        const sp = this._shapePairs.get(shapeKey)
        if (!sp) return
        this._shapePairs.delete(shapeKey)
        this._shapeKeys.get(sp.a)?.delete(shapeKey)
        this._shapeKeys.get(sp.b)?.delete(shapeKey)
        const pair = this._activePairs.get(sp.pairId)
        if (!pair || --pair.count > 0) return
        this._activePairs.delete(sp.pairId)
        this._suspects.delete(pair)
        const end = this._endEvent(pair)
        if (end) this._queue(end, pair.id)
    }

    private _keyOf(s: CANNON.Shape, key: string) {
        let keys = this._shapeKeys.get(s)
        if (!keys) this._shapeKeys.set(s, keys = new Set())
        keys.add(key)
    }

    /** The end event of a pair (null for a pair of a hit collider without contact events). */
    private _endEvent(pair: ActivePair) {
        if (pair.sensor) {
            const sn = pair.a.sensor ? pair.a : pair.b, o = pair.a.sensor ? pair.b : pair.a
            return this._sensorEvent('colliderSensorExit', sn, o, pair.id)
        }
        return pair.touch ? this._touchEvent('colliderTouchEnd', pair.a, pair.b, pair.id) : null
    }

    private _processContacts() {
        const q = this._contactQueue
        for (const {a: sa, b: sb, begin} of q) {
            const a = sa && this._shapeInfo.get(sa), b = sb && this._shapeInfo.get(sb)
            if (!a || !b || a === b) continue
            const shapeKey = sa!.id < sb!.id ? sa!.id + ':' + sb!.id : sb!.id + ':' + sa!.id
            if (!begin) {
                // cannon-es drops the contacts of a body that fell asleep on a static one or another sleeping one: the
                // touch goes on (as in Rapier), held until a body of the pair wakes (see _held)
                if (this._resting(sa!.body) && this._resting(sb!.body)) {
                    if (this._shapePairs.has(shapeKey)) this._held.set(shapeKey, {a: sa!, b: sb!})
                    continue
                }
                this._held.delete(shapeKey)
                this._shapeEnd(shapeKey)
                continue
            }
            // a held pair touching again (a woken body): it never stopped
            if (this._shapePairs.has(shapeKey)) {
                this._held.delete(shapeKey)
                continue
            }
            const id = a.id < b.id ? a.id + ':' + b.id : b.id + ':' + a.id
            const sensor = a.sensor || b.sensor
            let pair = this._activePairs.get(id)
            if (pair && pair.sensor !== sensor) {
                // it became a sensor or stopped being one (rebuilt): the old pair ends, the new one begins
                this._activePairs.delete(id)
                this._suspects.delete(pair)
                const end = this._endEvent(pair)
                if (end) this._queue(end, id)
                pair = undefined
            }
            if (pair) {
                // another shape pair of colliders already touching, or a rebuilt collider still touching: it goes on
                this._shapePairs.set(shapeKey, {a: sa!, b: sb!, pairId: id})
                this._keyOf(sa!, shapeKey)
                this._keyOf(sb!, shapeKey)
                pair.count++
                this._suspects.delete(pair)
                continue
            }
            const touch = a.contactEvents || b.contactEvents
            if (!sensor && !touch && !a.hitEvents && !b.hitEvents) continue
            this._shapePairs.set(shapeKey, {a: sa!, b: sb!, pairId: id})
            this._keyOf(sa!, shapeKey)
            this._keyOf(sb!, shapeKey)
            pair = {id, a, b, count: 1, sensor, touch}
            this._activePairs.set(id, pair)
            if (sensor) {
                const sn = a.sensor ? a : b, o = a.sensor ? b : a
                this._queue(this._sensorEvent('colliderSensorEnter', sn, o, id), id)
                continue
            }
            if (touch) this._queue(this._touchEvent('colliderTouchBegin', a, b, id), id)
            if (a.hitEvents || b.hitEvents) {
                const hit = this._hitEvent(sa!, sb!, a, b)
                if (hit) this._queue(hit, id)
            }
        }
        q.length = 0
        if (this._heldCheck.length) this._checkHeld()
        // pairs of rebuilt colliders that did not begin again in this step: they stopped touching
        if (this._suspects.size) {
            for (const pair of this._suspects) {
                if (pair.count > 0) continue
                this._activePairs.delete(pair.id)
                const end = this._endEvent(pair)
                if (end) this._queue(end, pair.id)
            }
            this._suspects.clear()
        }
    }

    private _touchEvent(type: 'colliderTouchBegin' | 'colliderTouchEnd', a: ColliderInfo, b: ColliderInfo, pairId: string): PhysicsTouchEvent {
        return {type, objectA: a.bodyObject, objectB: b.bodyObject, colliderA: a.object, colliderB: b.object, pairId}
    }

    private _sensorEvent(type: 'colliderSensorEnter' | 'colliderSensorExit', s: ColliderInfo, o: ColliderInfo, pairId: string): PhysicsSensorEvent {
        return {type, sensor: s.object, sensorBody: s.bodyObject, other: o.bodyObject, otherCollider: o.object, pairId}
    }

    /** A hit: the mean point and normal of the pair's contacts in this step, the speed from before the step. */
    private _hitEvent(sa: CANNON.Shape, sb: CANNON.Shape, a: ColliderInfo, b: ColliderInfo): PhysicsHitEvent | null {
        const ba = sa.body, bb = sb.body
        if (!ba || !bb) return null
        const point = new Vector3(), normal = new Vector3()
        let n = 0
        for (const c of this.world!.contacts) {
            const flip = c.bi === bb && c.bj === ba
            if (!flip && !(c.bi === ba && c.bj === bb)) continue
            const ss = c.si.body === ba ? c.si : c.sj.body === ba ? c.sj : null
            const so = c.si.body === bb ? c.si : c.sj.body === bb ? c.sj : null
            if (ss !== sa || so !== sb) continue
            point.x += c.bi.position.x + c.ri.x; point.y += c.bi.position.y + c.ri.y; point.z += c.bi.position.z + c.ri.z
            // ni points from bi to bj: from A to B unless flipped
            if (flip) normal.x -= c.ni.x, normal.y -= c.ni.y, normal.z -= c.ni.z
            else normal.x += c.ni.x, normal.y += c.ni.y, normal.z += c.ni.z
            n++
        }
        if (!n) return null
        point.divideScalar(n)
        normal.normalize()
        const va = this._preVelocityAt(a.record, point, _v1)
        const vb = this._preVelocityAt(b.record, point, _v2)
        const speed = -vb.sub(va).dot(normal)
        if (!(a.hitEvents && speed >= a.hitThreshold || b.hitEvents && speed >= b.hitThreshold)) return null
        return {type: 'hit', objectA: a.bodyObject, objectB: b.bodyObject, colliderA: a.object, colliderB: b.object, point, normal, speed}
    }

    private _preVelocityAt(r: BodyRecord | null, point: Vector3, target: Vector3) {
        target.set(0, 0, 0)
        if (!r || !r.preLin) return target
        const arm = _v3.set(point.x - r.body.position.x, point.y - r.body.position.y, point.z - r.body.position.z)
        return target.crossVectors(r.preAng!, arm).add(r.preLin)
    }

    private _dispatch(e: PhysicsEvent) {
        // the listeners are guarded (see addEventListener) and so are the components' handlers: a throw can't leave the
        // queue uncleared (it was sent again every step)
        this._bodyPairs.dispatch(e, this._emit)
    }

    /** Body-level touch and sensor events around the collider pairs' (see PhysicsBodyPairs). */
    private readonly _bodyPairs = new PhysicsBodyPairs()
    private readonly _emit = (e: PhysicsEvent) => {
        this.dispatchEvent(e)
        dispatchPhysicsEvent(e)
    }

    /** Logs an error once per distinct message (a later, different error is still seen). */
    private _report(what: string, err: unknown) {
        const key = what + ':' + (err instanceof Error ? err.message : String(err))
        if (this._errorsReported.has(key)) return
        this._errorsReported.add(key)
        console.error(`CannonPhysicsPlugin: ${what}`, err)
    }

    /**
     * The frame failed outside any listener (the engine or this plugin): the simulation stops (`running` false: a broken
     * world doesn't go on as if running) and an `error` event says why. Set `running` to try again.
     */
    private _failed(err: unknown) {
        this._report('the physics frame failed; stopped (set running to go on)', err)
        this.running = false
        this.dispatchEvent({type: 'error', error: err})
    }

    // ---------- guarded listeners ----------

    private readonly _guardedListeners = new WeakMap<object, (event: any) => void>()

    /** Listeners of the physics events ({@link physicsEventTypes}) are called guarded: one that throws is reported once
     * per distinct error and doesn't stop the others, the events or the simulation (as DOM events). */
    addEventListener<T extends Extract<keyof PhysicsPluginEventMap, string>>(type: T, listener: EventListener<PhysicsPluginEventMap[T], T, this>): void {
        super.addEventListener(type, (physicsEventTypes as readonly string[]).includes(type) ? this._guarded(listener) as typeof listener : listener)
    }

    removeEventListener<T extends Extract<keyof PhysicsPluginEventMap, string>>(type: T, listener: EventListener<PhysicsPluginEventMap[T], T, this>): void {
        super.removeEventListener(type, (this._guardedListeners.get(listener) ?? listener) as typeof listener)
    }

    hasEventListener<T extends Extract<keyof PhysicsPluginEventMap, string>>(type: T, listener: EventListener<PhysicsPluginEventMap[T], T, this>): boolean {
        return super.hasEventListener(type, (this._guardedListeners.get(listener) ?? listener) as typeof listener)
    }

    private _guarded(listener: object) {
        let g = this._guardedListeners.get(listener)
        if (!g) {
            // three calls a listener with the dispatcher, this plugin, as `this`: the same here
            g = (event: {type: string}) => {
                try {
                    (listener as (e: unknown) => void).call(this, event)
                } catch (err) {
                    this._report(`a ${event.type} listener threw`, err)
                }
            }
            this._guardedListeners.set(listener, g)
        }
        return g
    }


    /**
     * Reports the end of a removed collider's touches and overlaps at once (no step will). A pair whose begin is still
     * queued (a listener removed the collider while the step's events were dispatched) did not begin for anyone: its
     * queued events are dropped and no end is sent.
     */
    private _endPairsOf(info: ColliderInfo) {
        if (!this._activePairs.size) return
        for (const [id, pair] of this._activePairs) {
            if (pair.a !== info && pair.b !== info) continue
            this._activePairs.delete(id)
            this._suspects.delete(pair)
            let begunUnseen = false
            if (this._dispatching >= 0) {
                const events = this._events, pairs = this._eventPairs
                for (let i = events.length - 1; i > this._dispatching; i--) {
                    if (pairs[i] !== id) continue
                    const t = events[i].type
                    if (t === 'colliderTouchBegin' || t === 'colliderSensorEnter' || t === 'hit') begunUnseen = true
                    events.splice(i, 1)
                    pairs.splice(i, 1)
                }
            }
            if (begunUnseen) continue
            const end = this._endEvent(pair)
            if (end) this._dispatch(end)
        }
    }

    // ---------- bodies (IPhysicsPlugin) ----------

    hasBody(object: Object3D) { return this._byObject.has(object) }

    getVelocity(object: Object3D, linear?: Vector3, angular?: Vector3) {
        const r = this._byObject.get(object)
        if (!r) return false
        linear?.set(r.body.velocity.x, r.body.velocity.y, r.body.velocity.z)
        angular?.set(r.body.angularVelocity.x, r.body.angularVelocity.y, r.body.angularVelocity.z)
        return true
    }

    getPose(object: Object3D, position?: Vector3, quaternion?: Quaternion) {
        const r = this._byObject.get(object)
        if (!r) return false
        const b = r.body
        position?.set(b.position.x, b.position.y, b.position.z)
        quaternion?.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w)
        return true
    }

    setVelocity(object: Object3D, linear?: V3Like | null, angular?: V3Like | null) {
        const r = this._byObject.get(object)
        if (!r || r.type === 'static') return
        if (linear) r.body.velocity.set(linear.x, linear.y, linear.z)
        if (angular) r.body.angularVelocity.set(angular.x, angular.y, angular.z)
        r.body.wakeUp()
    }

    private readonly _rel = (r: BodyRecord, atPoint?: V3Like) => {
        const C = this.C!
        return atPoint ? new C.Vec3(atPoint.x - r.body.position.x, atPoint.y - r.body.position.y, atPoint.z - r.body.position.z) : undefined
    }

    applyImpulse(object: Object3D, impulse: V3Like, atPoint?: V3Like) {
        const r = this._byObject.get(object)
        if (!r || r.type !== 'dynamic') return
        r.body.applyImpulse(new this.C!.Vec3(impulse.x, impulse.y, impulse.z), this._rel(r, atPoint))
    }

    applyForce(object: Object3D, force: V3Like, atPoint?: V3Like) {
        const r = this._byObject.get(object)
        if (!r || r.type !== 'dynamic') return
        // cannon-es clears the forces after each step: for the next step only
        r.body.applyForce(new this.C!.Vec3(force.x, force.y, force.z), this._rel(r, atPoint))
    }

    setKinematicTarget(object: Object3D, position: V3Like, quaternion?: Q4Like) {
        const r = this._byObject.get(object)
        if (!r || r.type !== 'kinematic') return
        if (r.drive) {
            setObjectWorldPose(object, position, quaternion)
            // from a step's hooks: the body goes there in this step. The frame's drive was read from the object before
            // its steps: it would take the body to where the object was, a frame behind
            if (this._inStepHooks) {
                const d = r.drive
                worldPose(object, d.to, d.toRot, _s)
                d.from.copy(d.to)
                d.fromRot.copy(d.toRot)
                d.moving = true
            }
            return
        }
        if (!r.target) r.target = {position: new Vector3(), quaternion: null}
        r.target.position.set(position.x, position.y, position.z)
        r.target.quaternion = quaternion ? (r.target.quaternion ?? new Quaternion()).set(quaternion.x, quaternion.y, quaternion.z, quaternion.w) : null
        this._targeted.add(r)
    }

    setPose(object: Object3D, position: V3Like, quaternion?: Q4Like) {
        const r = this._byObject.get(object)
        if (!r) return
        if (r.drive) {
            setObjectWorldPose(object, position, quaternion)
            r.drive.from.set(position.x, position.y, position.z)
            r.drive.to.copy(r.drive.from)
            if (quaternion) { r.drive.fromRot.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w); r.drive.toRot.copy(r.drive.fromRot) }
        }
        r.body.position.set(position.x, position.y, position.z)
        r.body.previousPosition.copy(r.body.position)
        if (quaternion) r.body.quaternion.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w)
        r.body.aabbNeedsUpdate = true
        r.body.wakeUp()
        if (r.chunks) for (const chunk of r.chunks) {
            chunk.position.copy(r.body.position)
            chunk.previousPosition.copy(r.body.position)
            chunk.quaternion.copy(r.body.quaternion)
            chunk.aabbNeedsUpdate = true
        }
        // a fixed collider's own static body has neither a drive nor a binding: its object goes there too
        if (!r.drive && !r.binding) {
            setObjectWorldPose(r.object, position, quaternion)
            this._needsRedraw = true
        }
        // a character's mover keeps its own position: it carries on from here, else its next step moves the body back
        for (const cr of this._characters.values()) if (cr.record === r) cr.mover?.teleported(_vTeleport.set(position.x, position.y, position.z))
        this._snap(r)
    }

    wake(object: Object3D) { this._byObject.get(object)?.body.wakeUp() }
    sleep(object: Object3D) {
        const r = this._byObject.get(object)
        if (r?.type === 'dynamic') r.body.sleep()
    }
    isSleeping(object: Object3D) {
        const r = this._byObject.get(object)
        return !!r && r.body.sleepState === this.C!.Body.SLEEPING
    }
    getMass(object: Object3D) {
        const r = this._byObject.get(object)
        return r && r.type === 'dynamic' ? r.body.mass : 0
    }

    // ---------- queries (IPhysicsPlugin) ----------

    private _passes(info: ColliderInfo | undefined, options?: PhysicsQueryOptions) {
        if (!info) return false
        if (!options) return !info.sensor
        if (info.sensor && !options.includeSensors) return false
        if (!(info.layer & (options.mask ?? 0xffff))) return false
        if (options.layer !== undefined && !(info.mask & options.layer)) return false
        if (options.exclude?.length && (options.exclude.includes(info.object) || options.exclude.includes(info.bodyObject))) return false
        if (options.predicate && !options.predicate(info.object)) return false
        return true
    }

    private _hitOf(info: ColliderInfo, point: V3Like, normal: V3Like, distance: number): PhysicsRayHit {
        const velocity = new Vector3()
        const r = info.record
        if (r && r.type !== 'static') {
            const v = r.body.getVelocityAtWorldPoint(new this.C!.Vec3(point.x, point.y, point.z), new this.C!.Vec3())
            velocity.set(v.x, v.y, v.z)
        }
        return {
            object: info.bodyObject, collider: info.object, point: new Vector3(point.x, point.y, point.z),
            normal: new Vector3(normal.x, normal.y, normal.z).normalize(), distance, materialId: info.materialId, velocity,
        }
    }

    private readonly _rayFirst = new Map<CANNON.Shape, {distance: number, back: boolean, info: ColliderInfo, point: V3Like, normal: V3Like}>()

    private _rayBox: CANNON.AABB | null = null
    private readonly _rayCands: CANNON.Body[] = []
    /** The shapes whose bounds hold the ray's origin (only these can be exited past `maxDistance`). */
    private readonly _rayInside = new Set<CANNON.Shape>()
    private readonly _rayShapeBox = {lo: null as CANNON.Vec3 | null, hi: null as CANNON.Vec3 | null, pos: null as CANNON.Vec3 | null, rot: null as CANNON.Quaternion | null}

    /** How far a ray goes: `maxDistance`, or through the far side of each collider shape whose bounds hold the origin. */
    private _rayLength(origin: CANNON.Vec3, maxDistance: number) {
        const w = this.world!, C = this.C!
        const box = this._rayBox ??= new C.AABB()
        box.lowerBound.copy(origin)
        box.upperBound.copy(origin)
        const cands = this._rayCands
        cands.length = 0
        this._rayInside.clear()
        w.broadphase.aabbQuery(w, box, cands)
        if (!cands.length) return maxDistance
        const t = this._rayShapeBox
        const lo = t.lo ??= new C.Vec3(), hi = t.hi ??= new C.Vec3(), pos = t.pos ??= new C.Vec3(), rot = t.rot ??= new C.Quaternion()
        let length = maxDistance
        for (const b of cands) {
            for (let i = 0; i < b.shapes.length; i++) {
                const s = b.shapes[i]
                if (!this._shapeInfo.has(s) || !Number.isFinite(s.boundingSphereRadius)) continue
                b.quaternion.vmult(b.shapeOffsets[i], pos)
                pos.vadd(b.position, pos)
                b.quaternion.mult(b.shapeOrientations[i], rot)
                s.calculateWorldAABB(pos, rot, lo, hi)
                if (origin.x < lo.x || origin.y < lo.y || origin.z < lo.z || origin.x > hi.x || origin.y > hi.y || origin.z > hi.z) continue
                this._rayInside.add(s)
                // past the shape's far side from anywhere inside it (and a little)
                length = Math.max(length, origin.distanceTo(pos) + s.boundingSphereRadius * 1.01 + 1e-3)
            }
        }
        cands.length = 0
        return length
    }

    /**
     * The hits along a ray, one per collider (the nearest). A ray from inside a collider hits it at distance 0 (the
     * contract's, as Rapier's solid rays): cannon-es reports the faces it crosses, and a shape whose first face crossed
     * faces away from the ray (its exit) has the origin inside. cannon-es reports only the faces within the segment (a
     * short ray from a sphere's centre crosses none), so the ray goes on through every shape whose bounds hold the origin,
     * and the crossings past `maxDistance` count only as such exits.
     */
    private _rayHits(origin: V3Like, direction: V3Like, maxDistance: number, options: PhysicsQueryOptions | undefined, all: boolean): PhysicsRayHit[] {
        const w = this.world, C = this.C
        const out: PhysicsRayHit[] = []
        if (!w || !C) return out
        const dir = _v1.set(direction.x, direction.y, direction.z).normalize()
        const from = new C.Vec3(origin.x, origin.y, origin.z)
        const length = this._rayLength(from, maxDistance)
        const to = new C.Vec3(origin.x + dir.x * length, origin.y + dir.y * length, origin.z + dir.z * length)
        const first = this._rayFirst
        first.clear()
        w.raycastAll(from, to, {skipBackfaces: false, checkCollisionResponse: !options?.includeSensors, collisionFilterMask: -1, collisionFilterGroup: -1}, res => {
            const info = res.shape ? this._shapeInfo.get(res.shape) : undefined
            if (!info || !this._passes(info, options)) return
            const f = first.get(res.shape!)
            if (f && f.distance <= res.distance) return
            const n = res.hitNormalWorld
            first.set(res.shape!, {
                distance: res.distance, back: n.x * dir.x + n.y * dir.y + n.z * dir.z > 0, info,
                point: {x: res.hitPointWorld.x, y: res.hitPointWorld.y, z: res.hitPointWorld.z}, normal: {x: n.x, y: n.y, z: n.z},
            })
        })
        const inside = _v2.set(-dir.x, -dir.y, -dir.z)
        for (const [shape, f] of first) {
            if (f.distance > maxDistance && !(f.back && this._rayInside.has(shape))) continue
            if (f.back) out.push(this._hitOf(f.info, origin, inside, 0))
            else out.push(this._hitOf(f.info, f.point, f.normal, f.distance))
        }
        first.clear()
        this._rayInside.clear()
        out.sort((a, b) => a.distance - b.distance)
        // one hit per collider (a capsule is several shapes), the nearest
        for (let i = out.length - 1; i > 0; i--) for (let k = 0; k < i; k++) if (out[k].collider === out[i].collider) { out.splice(i, 1); break }
        if (!all && out.length > 1) out.length = 1
        return out
    }

    raycast(origin: V3Like, direction: V3Like, maxDistance: number, options?: PhysicsQueryOptions): PhysicsRayHit | null {
        return this._rayHits(origin, direction, maxDistance, options, false)[0] ?? null
    }

    raycastAll(origin: V3Like, direction: V3Like, maxDistance: number, options?: PhysicsQueryOptions): PhysicsRayHit[] {
        return this._rayHits(origin, direction, maxDistance, options, true)
    }

    /** The query body: the query shape's parts on a body outside the world, for cannon-es's narrowphase. */
    private _query: CANNON.Body | null = null
    /**
     * The cannon parts of each query description, by its sizes and the margin it was grown by (a character's capsule
     * is cast with none and overlapped with its skin: both stay cached), and the margin each could apply.
     */
    private readonly _queryParts = new PhysicsShapeCache<{parts: CannonShapePart[], margin: number}>(4)
    private _partsMargin = 0
    private readonly _makeParts = (shape: PhysicsShape) => {
        const C = this.C!
        const grown = inflateShape(shape, this._partsMargin)
        const s = grown.shape
        const parts = s.type === 'capsule' ? capsuleSpheres(C, s.radius, s.halfHeight) : cannonShapes(C, {shape: s, position: new Vector3(), quaternion: new Quaternion()}, {dynamic: true})
        return parts.length ? {parts, margin: grown.margin} : null
    }
    private readonly _qCandidates: CANNON.Body[] = []
    private readonly _qP1: CANNON.Body[] = []
    private readonly _qP2: CANNON.Body[] = []
    private readonly _qResult: CANNON.ContactEquation[] = []
    private readonly _qPool: CANNON.ContactEquation[] = []
    private readonly _qFriction: CANNON.FrictionEquation[] = []
    private readonly _qFrictionPool: CANNON.FrictionEquation[] = []

    /** Puts the query shape (grown by `margin`) on the query body at the pose; returns the margin applied (see inflateShape). */
    private _setQuery(shape: PhysicsShape, position: V3Like, quaternion: Q4Like, mask: number, margin = 0) {
        const C = this.C!, q = this._query!
        this._partsMargin = margin
        const entry = this._queryParts.get(shape, this._makeParts, margin)
        if (!entry) return -1
        const parts = entry.parts
        if (q.shapes.length !== parts.length || q.shapes[0] !== parts[0].shape) {
            q.shapes.length = 0
            q.shapeOffsets.length = 0
            q.shapeOrientations.length = 0
            for (const p of parts) {
                q.shapes.push(p.shape)
                q.shapeOffsets.push(new C.Vec3(p.offset.x, p.offset.y, p.offset.z))
                q.shapeOrientations.push(new C.Quaternion(p.orientation.x, p.orientation.y, p.orientation.z, p.orientation.w))
            }
            q.updateBoundingRadius()
        }
        for (const p of parts) {
            p.shape.collisionFilterGroup = 0xffff
            p.shape.collisionFilterMask = mask
        }
        q.position.set(position.x, position.y, position.z)
        q.quaternion.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w)
        q.aabbNeedsUpdate = true
        q.updateAABB()
        return entry.margin
    }

    /**
     * Shapes whose mask has no layer (they collide with nothing): cannon-es's narrowphase checks both shapes' filters,
     * so a query would never touch them, while without a query `layer` the contract leaves the colliders' masks
     * unchecked (_passes filters the rest). Their masks open for the query's narrowphase (see _contacts).
     */
    private readonly _masklessShapes = new Set<CANNON.Shape>()

    /** The contacts of the query body with the candidates (cannon-es's narrowphase), as planes. */
    private _contacts(candidates: readonly CANNON.Body[], options: PhysicsOverlapOptions | undefined, margin: number, out: PhysicsContactPlane[]) {
        const w = this.world!, q = this._query!
        const p1 = this._qP1, p2 = this._qP2
        p1.length = p2.length = 0
        for (const b of candidates) { p1.push(q); p2.push(b) }
        const result = this._qResult
        const open = this._masklessShapes.size > 0 && options?.layer === undefined
        if (open) for (const s of this._masklessShapes) s.collisionFilterMask = 0xffff
        try {
            w.narrowphase.getContacts(p1, p2, w, result, this._qPool, this._qFriction, this._qFrictionPool)
        } finally {
            if (open) for (const s of this._masklessShapes) s.collisionFilterMask = this._shapeInfo.get(s)?.mask ?? 0
        }
        for (const c of result) {
            const queryIsI = c.bi === q
            const other = queryIsI ? c.bj : c.bi
            const shape = c.si.body === other ? c.si : c.sj.body === other ? c.sj : null
            const info = shape ? this._shapeInfo.get(shape) : undefined
            if (!info || !this._passes(info, options)) continue
            // g = ni . (xj + rj - xi - ri), below 0 when overlapping
            const g = c.ni.x * (c.bj.position.x + c.rj.x - c.bi.position.x - c.ri.x) +
                c.ni.y * (c.bj.position.y + c.rj.y - c.bi.position.y - c.ri.y) +
                c.ni.z * (c.bj.position.z + c.rj.z - c.bi.position.z - c.ri.z)
            const s = queryIsI ? -1 : 1
            const pt = queryIsI ? {x: c.bj.position.x + c.rj.x, y: c.bj.position.y + c.rj.y, z: c.bj.position.z + c.rj.z} : {x: c.bi.position.x + c.ri.x, y: c.bi.position.y + c.ri.y, z: c.bi.position.z + c.ri.z}
            const plane: PhysicsContactPlane = {
                object: info.bodyObject, collider: info.object, normal: new Vector3(c.ni.x * s, c.ni.y * s, c.ni.z * s),
                depth: -g - margin, point: new Vector3(pt.x, pt.y, pt.z),
            }
            this._planeInfo.set(plane, info)
            out.push(plane)
        }
        // the equations back to the pool (no allocation in the next query)
        for (const c of result) this._qPool.push(c)
        result.length = 0
        for (const f of this._qFriction) this._qFrictionPool.push(f)
        this._qFriction.length = 0
        return out
    }

    overlap(shape: PhysicsShape, position: V3Like, quaternion: Q4Like, options?: PhysicsOverlapOptions): PhysicsContactPlane[] {
        const out: PhysicsContactPlane[] = []
        const w = this.world
        if (!w || !this._query) return out
        // the shape grown by the margin, its contacts' depths less the margin (a heightfield query can't grow: no margin)
        const margin = this._setQuery(shape, position, quaternion, options?.mask ?? 0xffff, Math.max(options?.margin ?? 0, 0))
        if (margin < 0) return out
        const candidates = this._qCandidates
        candidates.length = 0
        w.broadphase.aabbQuery(w, this._query.aabb, candidates)
        this._contacts(candidates, options, margin, out)
        // one plane per collider and direction (the deepest): a capsule's spheres touch a wall at several points
        for (let i = out.length - 1; i >= 0; i--) {
            const p = out[i]
            for (let k = 0; k < i; k++) {
                const o = out[k]
                if (o.collider !== p.collider || o.normal.dot(p.normal) < 0.999) continue
                if (p.depth > o.depth) out[k] = p
                out.splice(i, 1)
                break
            }
        }
        return out
    }

    /**
     * Sweeps the shape (cannon-es has no shape cast): overlaps along the translation in steps of a quarter of the shape's
     * width along it, where its bounds meet a candidate's, then bisection to the first contact (12 halvings). A collider the shape starts in and moves
     * out of is let go (as Rapier's cast with stopAtPenetration off).
     */
    shapeCast(shape: PhysicsShape, position: V3Like, quaternion: Q4Like, translation: V3Like, options?: PhysicsQueryOptions): PhysicsShapeHit | null {
        const w = this.world, q = this._query, C = this.C
        if (!w || !q || !C) return null
        const len = Math.hypot(translation.x, translation.y, translation.z)
        const mask = options?.mask ?? 0xffff
        // the candidates along the whole sweep
        if (this._setQuery(shape, position, quaternion, mask) < 0) return null
        const aabb = new C.AABB()
        aabb.copy(q.aabb)
        const aabb0Lo = aabb.lowerBound.clone(), aabb0Hi = aabb.upperBound.clone()
        q.position.set(position.x + translation.x, position.y + translation.y, position.z + translation.z)
        q.aabbNeedsUpdate = true
        q.updateAABB()
        aabb.extend(q.aabb)
        const candidates = this._qCandidates
        candidates.length = 0
        w.broadphase.aabbQuery(w, aabb, candidates)
        // only what the query can hit (the excluded, masked and sensor ones would only add samples)
        const cands = candidates.filter(b => b.shapes.some(sh => this._passes(this._shapeInfo.get(sh), options)))
        if (!cands.length) return null
        const dir = _v2.set(translation.x, translation.y, translation.z)
        const planes: PhysicsContactPlane[] = []
        /** Planes blocking the move at fraction t: overlapping and moving into them. */
        const blocking = (t: number) => {
            planes.length = 0
            this._setQuery(shape, {x: position.x + translation.x * t, y: position.y + translation.y * t, z: position.z + translation.z * t}, quaternion, mask)
            this._contacts(cands, options, 0, planes)
            let best: PhysicsContactPlane | null = null
            for (const p of planes) if (p.depth > 0 && p.normal.dot(dir) < 0 && (!best || p.depth > best.depth)) best = p
            return best
        }
        const start = blocking(0)
        if (start) return {...this._shapeHit(start, 0, 0), startedInside: true}
        if (!(len > 0)) return null
        // sampled in steps of a quarter of the shape's width along the sweep (see widthAlong), only where its bounds meet a
        // candidate's: the shapes can't touch elsewhere, and a thin shape's fine steps cost nothing in the open (a 2 mm
        // disc swept 3 m: 6,000 overlaps, 13 ms a cast; a few now)
        const dt = Math.max(widthAlong(shape, quaternion, {x: translation.x / len, y: translation.y / len, z: translation.z / len}) * 0.25, 1e-4) / len
        const spans = sweptSpans(aabb0Lo, aabb0Hi, translation, cands, this._sweepSpans)
        let lo = 0, hi = -1, hit: PhysicsContactPlane | null = null
        outer: for (let s = 0; s < spans.length; s += 2) {
            const a = spans[s], b = spans[s + 1]
            // at a the bounds just touch: nothing overlaps yet
            if (a > lo) lo = a
            for (let t = lo + dt; ; t += dt) {
                const tt = Math.min(t, b)
                const bl = blocking(tt)
                if (bl) { hi = tt; hit = bl; break outer }
                lo = tt
                if (tt >= b) break
            }
        }
        if (hi < 0) return null
        for (let k = 0; k < 12; k++) {
            const mid = (lo + hi) / 2
            const b = blocking(mid)
            if (b) { hi = mid; hit = b } else lo = mid
        }
        return {...this._shapeHit(hit!, lo, lo * len), startedInside: false}
    }

    private readonly _sweepSpans: number[] = []

    private _shapeHit(p: PhysicsContactPlane, fraction: number, distance: number): PhysicsShapeHit {
        const info = this._planeInfo.get(p)!
        return {...this._hitOf(info, p.point, p.normal, distance), fraction, startedInside: false}
    }

    /** The collider of each plane the queries made (weak: the planes are the caller's). */
    private readonly _planeInfo = new WeakMap<PhysicsContactPlane, ColliderInfo>()
}

/**
 * A query capsule as a chain of spheres along its segment, at most half a radius apart (the surface dips by 3 % of the
 * radius between them): cannon-es's convex-convex contacts give wrong normals for a cylinder against a box face (seen
 * as +y planes on a wall beside a character), its sphere contacts are exact.
 */
function capsuleSpheres(C: CannonModule, radius: number, halfHeight: number): CannonShapePart[] {
    const n = Math.max(1, Math.ceil(2 * halfHeight / (radius / 2)))
    const parts: CannonShapePart[] = []
    for (let i = 0; i <= n; i++) parts.push({shape: new C.Sphere(radius), offset: new Vector3(0, -halfHeight + 2 * halfHeight * i / n, 0), orientation: new Quaternion()})
    return parts
}

/**
 * The shape's width along a unit direction `d` (world space; the shape turned by `q`, its axis local y): a sweep along
 * `d` sampled at a quarter of it has a sample while the shape enters anything lying across its path (a thin disc swept
 * along its axis is as wide as it is thick, not as its radius).
 */
function widthAlong(shape: PhysicsShape, q: Q4Like, d: V3Like): number {
    const l = _v3.set(d.x, d.y, d.z).applyQuaternion(_q3.set(-q.x, -q.y, -q.z, q.w))
    const ax = Math.abs(l.x), ay = Math.abs(l.y), az = Math.abs(l.z)
    const across = Math.sqrt(Math.max(0, 1 - ay * ay))
    switch (shape.type) {
    case 'box': return 2 * (shape.halfExtents.x * ax + shape.halfExtents.y * ay + shape.halfExtents.z * az)
    case 'sphere': return 2 * shape.radius
    case 'capsule': return 2 * (shape.radius + shape.halfHeight * ay)
    case 'cylinder': return 2 * (shape.halfHeight * ay + shape.radius * across)
    case 'cone': {
        // the tip at +halfHeight, the base circle at -halfHeight
        const tip = shape.halfHeight * l.y, base = -shape.halfHeight * l.y, r = shape.radius * across
        return Math.max(tip, base + r) - Math.min(tip, base - r)
    }
    case 'hull': return projectedWidth(shape.points, l)
    case 'trimesh': return projectedWidth(shape.vertices, l)
    // a heightfield query: steps of 0.025, as before
    default: return 0.1
    }
}

/**
 * The fractions of a sweep where the moving bounds (`lo`..`hi` at the start, moved by `t * translation`) meet each
 * body's bounds, merged and sorted, as [start, end, start, end, ...] in `out`.
 */
function sweptSpans(lo: V3Like, hi: V3Like, translation: V3Like, bodies: readonly CANNON.Body[], out: number[]) {
    out.length = 0
    const axes = ['x', 'y', 'z'] as const
    for (const b of bodies) {
        let t0 = 0, t1 = 1
        for (const k of axes) {
            const d = translation[k], blo = b.aabb.lowerBound[k], bhi = b.aabb.upperBound[k]
            if (d === 0) {
                if (hi[k] < blo || lo[k] > bhi) { t0 = 1; t1 = 0; break }
                continue
            }
            // lo + t d <= bhi and hi + t d >= blo
            let a = (blo - hi[k]) / d, c = (bhi - lo[k]) / d
            if (a > c) { const x = a; a = c; c = x }
            if (a > t0) t0 = a
            if (c < t1) t1 = c
            if (t0 > t1) break
        }
        if (t0 <= t1) out.push(t0, t1)
    }
    // sorted by start, overlapping spans merged
    const n = out.length / 2
    if (n > 1) {
        const order = Array.from({length: n}, (_, i) => i).sort((i, j) => out[2 * i] - out[2 * j])
        const sorted = order.flatMap(i => [out[2 * i], out[2 * i + 1]])
        out.length = 0
        for (let i = 0; i < sorted.length; i += 2) {
            const last = out.length - 1
            if (last > 0 && sorted[i] <= out[last]) out[last] = Math.max(out[last], sorted[i + 1])
            else out.push(sorted[i], sorted[i + 1])
        }
    }
    return out
}

function projectedWidth(points: ArrayLike<number>, l: V3Like) {
    let lo = Infinity, hi = -Infinity
    for (let i = 0; i + 2 < points.length; i += 3) {
        const t = points[i] * l.x + points[i + 1] * l.y + points[i + 2] * l.z
        if (t < lo) lo = t
        if (t > hi) hi = t
    }
    return hi > lo ? hi - lo : 0
}

/**
 * Splits shape parts into groups of at most `size` near each other: halved at the median of their offsets along the
 * axis they spread most on, until small enough (a kd-tree's leaves).
 */
function chunkParts(parts: CannonShapePart[], size: number): CannonShapePart[][] {
    const out: CannonShapePart[][] = []
    const split = (list: CannonShapePart[]) => {
        if (list.length <= size) { out.push(list); return }
        let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
        for (const p of list) {
            const o = p.offset
            if (o.x < minX) minX = o.x; if (o.x > maxX) maxX = o.x
            if (o.y < minY) minY = o.y; if (o.y > maxY) maxY = o.y
            if (o.z < minZ) minZ = o.z; if (o.z > maxZ) maxZ = o.z
        }
        const dx = maxX - minX, dy = maxY - minY, dz = maxZ - minZ
        const axis = dx >= dy && dx >= dz ? 'x' : dy >= dz ? 'y' : 'z'
        list.sort((a, b) => a.offset[axis] - b.offset[axis])
        const mid = list.length >> 1
        split(list.slice(0, mid))
        split(list.slice(mid))
    }
    split(parts.slice())
    return out
}
