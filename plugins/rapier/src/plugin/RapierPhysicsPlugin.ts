import {
    type EventListener,
    physicsEventTypes,
    APhysicsComponent,
    AViewerPluginSync,
    BufferGeometry,
    CharacterControllerComponent,
    characterBodySpec,
    createCoreCharacter,
    EntityComponentPlugin,
    ICharacterMover,
    IObject3D,
    IPhysicsPlugin,
    getPhysicsPlugin,
    IPhysicsComponentHost,
    ISerializedConfig,
    Object3D,
    onChange,
    PhysicsBodyComponent,
    PhysicsCapabilities,
    PhysicsColliderComponent,
    PhysicsContactPlane,
    PhysicsEvent,
    dispatchPhysicsEvent,
    PhysicsBodyPairs,
    PhysicsWorldComponent,
    PhysicsWorldSettings,
    uiConfig,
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
    springCoefficients,
    startedPhysicsComponents,
    ThreeViewer,
    uiButton,
    uiFolderContainer,
    uiMonitor,
    uiToggle,
    UnlitLineMaterial,
    V3Like,
    Vector3,
    worldPose,
    effectiveMass,
} from 'threepipe'
import type {RAPIER, RapierModule, BodyType, BodyOptions, ColliderOptions, CollisionEvent} from '../types'
import {ALL_GROUPS, collisionGroups} from '../types'
import {Bindable, RapierPhysics, RapierPhysicsOptions} from '../RapierPhysics'
import {RapierDebugView} from '../RapierDebugView'
import {rapierColliderDesc, rapierShape} from './rapierShapes'
import {RapierCharacterMover} from './RapierCharacter'

/** A playing body's state, carried over when it is rebuilt (see RapierPhysicsPlugin._createBody). */
interface LiveState {position: V3Like, quaternion: Q4Like, linvel: V3Like, angvel: V3Like, sleeping: boolean}
const v3of = (v: V3Like): V3Like => ({x: v.x, y: v.y, z: v.z})
const q4of = (q: Q4Like): Q4Like => ({x: q.x, y: q.y, z: q.z, w: q.w})

/** A body of a body component or a character. */
interface BodyRecord {
    owner: PhysicsBodyComponent | CharacterControllerComponent
    object: IObject3D
    body: RAPIER.RigidBody
    type: BodyType
    /** Total mass to give the colliders (kg); 0: from their density. */
    mass: number
    colliders: RAPIER.Collider[]
    /** The collider component of each collider (null: the fallback, or a character's). */
    comps: (PhysicsColliderComponent | null)[]
    /** The fallback's or character's collider info, kept over rebuilds of the body (its pairs carry on). */
    ownInfo: ColliderInfo | null
    /** Creation order, see {@link RapierPhysicsPlugin._flushRemovals}. */
    seq: number
    /** Its collider is the fallback from its object's meshes (it has no collider components), see `_buildColliders`. */
    fallback: boolean
    /** A kinematic body that follows its object (RapierPhysics.drive); else the object follows the body. */
    driven: boolean
    /** The velocities before the step (for hit events' approach speed). */
    preLin: Vector3 | null
    preAng: Vector3 | null
}

/**
 * What a collider is, by its handle: for events and queries. One per collider component (or fallback / character
 * collider), kept while its Rapier collider is rebuilt, so the pairs it is in carry on over a rebuild.
 */
interface ColliderInfo {
    /** Stable id, for the pair ids. */
    id: number
    /** Its live Rapier colliders (one; two while it moves from a body to another). */
    live: number
    /** The collider's object. */
    object: IObject3D
    /** Its body's object (the collider's own for a collider without a body). */
    bodyObject: IObject3D
    record: BodyRecord | null
    comp: PhysicsColliderComponent | null
    contactEvents: boolean
    hitEvents: boolean
    hitThreshold: number
    sensor: boolean
    materialId: number
}

interface CharacterRecord {
    comp: CharacterControllerComponent
    record: BodyRecord
    mover: ICharacterMover | null
}

interface JointRecord {
    joint: RAPIER.ImpulseJoint | null
    bodyA: RAPIER.RigidBody | null
    bodyB: RAPIER.RigidBody | null
    /** Frame B as computed at the first build of the play (autoFrameB), kept for rebuilds. */
    frameB: {position: Vector3, quaternion: Quaternion} | null
    /** Its target was found once (a name that never matched is warned about). */
    resolved: boolean
}

/** An active touch or overlap (or a contact of a hit collider), kept so its end can be reported when a collider is removed. */
interface ActivePair {
    id: string
    a: ColliderInfo
    b: ColliderInfo
    sensor: boolean
    touch: boolean
}

/** The collider component properties a live collider takes in place (no rebuild: its contacts carry on). */
const inPlaceColliderKeys = ['friction', 'restitution', 'density', 'materialId', 'filterLayer', 'filterMask', 'contactEvents', 'hitEvents', 'hitThreshold']

const _v1 = new Vector3(), _v2 = new Vector3(), _v3 = new Vector3(), _v4 = new Vector3(), _q1 = new Quaternion()
const _vTeleport = new Vector3()

/** Options of {@link RapierPhysicsPlugin}: those of the world ({@link RapierPhysicsOptions}), and the build passed. */
export interface RapierPhysicsPluginOptions extends Omit<RapierPhysicsOptions, 'gravity' | 'stepRate' | 'maxStepsPerFrame' | 'budget'> {
    /**
     * The module is Rapier's deterministic build (`@dimforge/rapier3d-deterministic-compat`): the capabilities report
     * cross-platform determinism. Both builds report the same `version()`, so this is said here.
     */
    deterministic?: boolean
}

/**
 * Rapier physics for threepipe: owns a {@link RapierPhysics} world and runs its one loop on the viewer's `preFrame`.
 * Implements threepipe's `IPhysicsPlugin`: switching to another engine (`@threepipe/cannon`) is removing this plugin and
 * adding the other; the scene's components stay the same data.
 *
 * - Bodies, colliders, joints and characters come from threepipe's core physics components ({@link PhysicsBodyComponent},
 *   {@link PhysicsColliderComponent}, {@link PhysicsJointComponent}, {@link CharacterControllerComponent}) through the
 *   EntityComponentPlugin, or from code: {@link bind} an object to a body made with {@link physics}. Both feed the same
 *   binding list.
 * - The components are data: they are built when the EntityComponentPlugin starts (plays) and removed when it stops,
 *   which restores the objects' poses from before the start. No component runs per frame.
 * - The loop steps a fixed-rate world on the viewer's frame time, moves only the objects of awake bodies
 *   (interpolated, `matrix` written directly, no per-object `setDirty`), and marks the viewer dirty and resets the
 *   shadows once, only when something moved: a resting scene stops redrawing and converges.
 * - Events (touchBegin/touchEnd, hit, sensorEnter/sensorExit) are collected each fixed step and dispatched after it on
 *   the plugin and to the objects' components (`onTouchBegin`, ...). `physics.onImpact` (contact forces) stays.
 * - Queries: raycast, raycastAll, shapeCast, overlap. Characters run on Rapier's KinematicCharacterController
 *   ({@link createCharacter}) in 'kinematic' mode, on the core dynamic character in 'dynamic' mode.
 * - The clock follows threepipe's converge-mode recording (CanvasRecorderPlugin): one video frame of time per recorded
 *   frame and none while a frame converges, so recordings are smooth and repeatable. Override with {@link clock}.
 *
 * ```ts
 * import RAPIER from '@dimforge/rapier3d-compat'
 * await RAPIER.init()
 * const physics = viewer.addPluginSync(new RapierPhysicsPlugin(RAPIER))
 * ecp.addComponent(mesh, PhysicsBodyComponent)
 * ```
 */
@uiFolderContainer('Rapier Physics')
export class RapierPhysicsPlugin extends AViewerPluginSync<PhysicsPluginEventMap> implements IPhysicsPlugin, IPhysicsComponentHost {
    public static readonly PluginType = 'RapierPhysicsPlugin'
    readonly isPhysicsPlugin = true
    /** The physics contract this plugin implements (a literal: not threepipe's PHYSICS_CONTRACT_VERSION, which may be newer). */
    readonly contractVersion = 1
    dependencies = [EntityComponentPlugin]

    @serialize()
    @uiToggle('Enabled')
        enabled = true

    /** Steps the world (paused while false; the components still build). */
    @serialize()
    @onChange(RapierPhysicsPlugin.prototype._applySettings)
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
    /** Scene units in a metre (the scene's world; Rapier's `lengthUnit`: its sleep thresholds and contact tolerances scale with it). */
    get lengthUnitsPerMeter() { return this.worldSettings.lengthUnitsPerMeter }
    set lengthUnitsPerMeter(v: number) { this.worldSettings.lengthUnitsPerMeter = v }

    /** Characters in 'kinematic' mode run on Rapier's KinematicCharacterController (else on the core mover). */
    @serialize()
    @uiToggle('Rapier character controller')
        engineCharacters = true

    /** Lines along every collider. */
    @serialize()
    @onChange(RapierPhysicsPlugin.prototype._applySettings)
    @uiToggle('Debug view')
        debug = false

    @uiButton('Step once (while paused)')
        stepOnce = () => {
            this.physics?.stepOnce()
        }

    @uiButton('Reset')
        resetButton = () => this.reset()

    /** Awake bound bodies in the last frame. */
    @uiMonitor('Awake bodies')
        awake = 0

    /**
     * The frame's time step (s) from the viewer's delta time (s). Null (default): the delta time, or in a converge-mode
     * recording the recorder's frame time once a frame converged and 0 before.
     */
    timeSource: ((deltaTime: number) => number) | null = null

    /** Rapier-only options added to each component body (dominance, soft CCD...), from code. */
    bodyOptions: ((component: PhysicsBodyComponent) => BodyOptions | undefined) | null = null
    /**
     * Rapier-only options added to each component collider, from code: `impactThreshold` (contact force events for
     * {@link RapierPhysics.onImpact}), `frictionMin`, `mass`...
     */
    colliderOptions: ((component: PhysicsColliderComponent) => ColliderOptions | undefined) | null = null

    readonly capabilities: PhysicsCapabilities = {
        engine: 'rapier',
        ccd: 'native',
        shapeCast: 'native',
        overlap: 'native',
        dynamicTrimesh: 'native',
        shapes: {box: 'native', sphere: 'native', capsule: 'native', cylinder: 'native', cone: 'native', hull: 'native', trimesh: 'native', heightfield: 'native'},
        gravityScale: 'native',
        lockRotation: 'native',
        joints: {fixed: 'native', revolute: 'native', prismatic: 'native', spherical: 'native', distance: 'native'},
        // spherical: the swing is limited about the frame's y and z axes each (a square cone), the twist about x
        jointLimits: {fixed: false, revolute: 'native', prismatic: 'native', spherical: 'emulated', distance: 'native'},
        jointMotors: {fixed: false, revolute: 'native', prismatic: 'native', spherical: false, distance: false},
        jointSprings: {fixed: false, revolute: false, prismatic: false, spherical: false, distance: 'native'},
        // rapier.js 0.21 does not expose a joint's impulse
        breakableJoints: false,
        determinism: 'same-build',
        characterController: 'engine',
    }

    /** The world. Null until a Rapier module is given (constructor or {@link init}). */
    physics: RapierPhysics | null = null
    private _debugView: RapierDebugView | null = null
    private readonly _options: RapierPhysicsPluginOptions

    /**
     * @param rapier - the Rapier module, already initialised (`await RAPIER.init()` for the `-compat` builds), or
     * nothing and {@link init} later. Any build works (standard or deterministic); there is no second copy. With the
     * deterministic build pass `deterministic: true`, so the capabilities report cross-platform determinism (both builds
     * report the same version: the module can't tell).
     * @param options - for the world; gravity, the step rate, the step cap and the budget are the scene's
     * ({@link PhysicsWorldComponent}).
     */
    constructor(rapier?: RapierModule, options: RapierPhysicsPluginOptions = {}) {
        super()
        this._options = options
        if (rapier) this._create(rapier)
    }

    /** Initialises the Rapier module (`init()` of the `-compat` builds) and creates the world. */
    async init(rapier: RapierModule) {
        if (this.physics) return this.physics
        await (rapier as {init?: () => Promise<void>}).init?.()
        return this._create(rapier)
    }

    private _create(rapier: RapierModule) {
        this.physics = new RapierPhysics(rapier, {...this._options, gravity: this.gravity, stepRate: this.stepRate, maxStepsPerFrame: this.maxStepsPerFrame, budget: this.budget})
        this.physics.clock = this._clock
        this.physics.beforeStep.push(this._beforeStep)
        this.physics.afterStep.push(this._afterStep)
        this.physics.onCollision(this._onCollision)
        this._ray = new rapier.Ray({x: 0, y: 0, z: 0}, {x: 0, y: -1, z: 0})
        if (this._options.deterministic) this.capabilities.determinism = 'cross-platform'
        this._applySettings()
        // components that started before the world existed
        for (const c of this._bodyComps) this._createBody(c)
        for (const c of this._colliderComps) if (!this._colliders.get(c) && !this._bodyOf(c)) this._createFixedCollider(c)
        for (const c of this._charComps) this._addCharacter(c)
        this._jointsDirty = true
        return this.physics
    }

    private _clock = (dt: number) => {
        if (this.timeSource) return this.timeSource(dt)
        const d = this._viewer?.getPlugin(ProgressivePlugin)?.postFrameConvergedRecordingDelta()
        return d === undefined || d < 0 ? dt : d
    }

    protected _applySettings() {
        const p = this.physics
        if (!p) return
        p.running = this.running
        const g = p.world.gravity
        if (g.x !== this.gravity.x || g.y !== this.gravity.y || g.z !== this.gravity.z) p.gravity = this.gravity
        if (this.stepRate > 0) p.stepRate = this.stepRate
        p.maxStepsPerFrame = Math.max(1, Math.floor(this.maxStepsPerFrame) || 1)
        p.budget = this.budget
        if (this.lengthUnitsPerMeter > 0 && p.world.lengthUnit !== this.lengthUnitsPerMeter) p.world.lengthUnit = this.lengthUnitsPerMeter
        if (this.debug && !this._debugView) {
            // threepipe's line material: its pipeline does not draw a plain LineBasicMaterial
            this._debugView = new RapierDebugView(p, new UnlitLineMaterial({color: '#1f5cff', transparent: true, opacity: 0.9, depthTest: false, depthWrite: false}))
            const lines = this._debugView.lines
            lines.userData.excludeFromExport = true
            lines.userData.userSelectable = false
        }
        if (this._debugView) {
            const lines = this._debugView.lines
            if (this.debug && this._viewer && lines.parent !== this._viewer.scene) this._viewer.scene.addObject(lines, {addToRoot: true})
            this._debugView.visible = this.debug
        }
        this._needsRedraw = true
        // a setting changed from code shows in the panel
        this.uiConfig?.uiRefresh?.(true)
    }

    fromJSON(data: ISerializedConfig, meta?: SerializationMetaType): this | null | Promise<this | null> {
        const r = super.fromJSON(data, meta)
        // the gravity vector is deserialized in place, which no setter sees
        this._applySettings()
        return r
    }

    // ---------- the frame ----------

    private _needsRedraw = false
    private readonly _errorsReported = new Set<string>()
    private _offPreFrame?: () => void
    /** Wall time of the physics in the last frame (ms): flushing, steps, events and the sync. */
    frameTimeMs = 0

    get bodyCount() { return this.physics?.world.bodies.len() ?? 0 }

    private _preFrame = (e: {deltaTime: number}) => {
        const viewer = this._viewer, p = this.physics
        if (!viewer || !p || this.isDisabled()) return
        // an exception in a preFrame listener stops the viewer's frames for good (threepipe has no try/finally around
        // the dispatch): report it once and go on
        try {
            const t0 = performance.now()
            this._flushRemovals()
            if (this._jointsDirty) this._buildJoints()
            const g = p.world.gravity
            if (g.x !== this.gravity.x || g.y !== this.gravity.y || g.z !== this.gravity.z) p.gravity = this.gravity
            const moved = p.update((e.deltaTime || 0) / 1000)
            this.awake = p.awakeBound
            this.frameTimeMs = performance.now() - t0
            if (moved || this._needsRedraw) {
                this._needsRedraw = false
                // threepipe renders shadow maps on demand: moved bodies need a shadow refresh
                viewer.renderManager.resetShadows()
                viewer.setDirty(this)
            }
        } catch (err) {
            this._failed(err)
        }
    }

    /**
     * Runs the physics for `seconds` in frames of `frameTime` now, without rendering (the same steps as live): a scene
     * settled before its first frame, a test. Returns whether anything moved.
     */
    simulate(seconds: number, frameTime = 1 / 60) {
        const p = this.physics
        if (!p) return false
        let moved = false
        for (let t = 0; t < seconds - 1e-9; t += frameTime) {
            this._flushRemovals()
            if (this._jointsDirty) this._buildJoints()
            if (p.update(frameTime)) moved = true
        }
        if (moved) this._needsRedraw = true
        return moved
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        // one physics plugin a viewer: the components talk to the first (getPhysicsComponentHost); a second would build
        // the same bodies in its own world, out of sync. It stays idle until added again without the other
        const other = getPhysicsPlugin(viewer)
        if (other && other !== this) {
            console.error(`RapierPhysicsPlugin: the viewer already has a physics plugin (${other.capabilities.engine}): remove it before adding this one; this one does nothing`)
            return
        }
        // before the components' update (EntityComponentPlugin runs at order 1): they see this frame's poses
        this._offPreFrame = viewer.on('preFrame', {order: -1, callback: this._preFrame})
        const ecp = viewer.getPlugin(EntityComponentPlugin)
        if (!ecp) console.error('RapierPhysicsPlugin: EntityComponentPlugin is required')
        for (const t of [PhysicsBodyComponent, PhysicsColliderComponent, PhysicsJointComponent, CharacterControllerComponent]) if (ecp && !ecp.hasComponentType(t)) ecp.addComponentType(t)
        ecp?.addEventListener('unregisterComponent', this._onUnregister)
        // world settings set before the plugin had a viewer go into the scene's world
        this.worldSettings.flush()
        this._applySettings()
        // components that play already (an engine switch: another physics plugin was removed, this one added)
        for (const c of startedPhysicsComponents(viewer)) this.physicsComponentStarted(c)
    }

    /**
     * A body component removed while its collider components play on: they go on the next body above, or become fixed
     * colliders. (At a stop the colliders stop too, and nothing is left to do.)
     */
    private _onUnregister = (e: {component: unknown, object?: Object3D}) => {
        if (!(e.component instanceof PhysicsBodyComponent) || !this.physics) return
        // the bounds colliders and fallback at or above the object, up to the nearest body: the removed body's meshes are
        // theirs again
        const rebuild = this._boundsUsersFrom(e.object ?? null)
        // its collider components (on its object and below: the only ones it can have held)
        for (const c of e.object ? this._collidersAround(e.object) : this._colliderComps) {
            if (this._colliders.get(c)) continue
            const body = this._bodyOf(c)
            const r = body && this._records.get(body)
            if (r) rebuild.add(r)
            else if (!body) this._createFixedCollider(c)
        }
        for (const r of rebuild) this._buildColliders(r)
        this._settle()
    }

    onRemove(viewer: ThreeViewer) {
        this._offPreFrame?.()
        this._offPreFrame = undefined
        const ecp = viewer.getPlugin(EntityComponentPlugin)
        ecp?.removeEventListener('unregisterComponent', this._onUnregister)
        // the bodies go, the objects get their poses back; the components stay (they are the scene's data)
        this._teardown(false)
        this._bodyComps.clear()
        this._colliderComps.clear()
        this._jointComps.clear()
        this._charComps.clear()
        this._debugView?.lines.removeFromParent()
        super.onRemove(viewer)
    }

    dispose() {
        this._debugView?.dispose()
        this._debugView = null
        this.physics?.free()
        this.physics = null
        super.dispose()
    }

    // ---------- the code API ----------

    /** Makes `object` follow `body` (a body made with {@link physics}): the same loop as the components'. */
    bind(object: Bindable, body: RAPIER.RigidBody, options?: {interpolate?: boolean}) {
        if (!this.physics) throw new Error('RapierPhysicsPlugin: no Rapier module yet (pass it to the constructor or call init)')
        const b = this.physics.bind(object, body, options)
        this._needsRedraw = true
        return b
    }

    unbind(object: Bindable, removeBody = false) {
        this.physics?.unbind(object, removeBody)
        this._needsRedraw = true
    }

    /** The Rapier body of an object's body component or character, or null. */
    bodyOf(object: Object3D): RAPIER.RigidBody | null {
        return this._byObject.get(object)?.body ?? null
    }

    /** The Rapier collider of a collider component, or null. */
    colliderOf(component: PhysicsColliderComponent): RAPIER.Collider | null {
        return this._colliders.get(component) ?? null
    }

    /** The Rapier joint of a joint component, or null (not built yet: built before the next step). */
    jointOf(component: PhysicsJointComponent): RAPIER.ImpulseJoint | null {
        if (this._jointsDirty) this._buildJoints()
        const j = this._joints.get(component)?.joint
        return j && j.isValid() ? j : null
    }

    /** The object whose component made the collider (from an impact or collision event), or null. */
    objectOfCollider(collider: RAPIER.Collider) {
        return this._colliderInfo.get(collider.handle)?.object ?? null
    }

    /** The object a component body drives, or null. */
    objectOfBody(body: RAPIER.RigidBody) {
        for (const r of this._records.values()) if (r.body === body) return r.object
        return null
    }

    // ---------- components ----------

    private readonly _bodyComps = new Set<PhysicsBodyComponent>()
    private readonly _colliderComps = new Set<PhysicsColliderComponent>()
    private readonly _jointComps = new Set<PhysicsJointComponent>()
    private readonly _charComps = new Set<CharacterControllerComponent>()
    private readonly _records = new Map<PhysicsBodyComponent | CharacterControllerComponent, BodyRecord>()
    private readonly _byObject = new Map<Object3D, BodyRecord>()
    private readonly _colliders = new Map<PhysicsColliderComponent, RAPIER.Collider | null>()
    private readonly _characters = new Map<CharacterControllerComponent, CharacterRecord>()
    private readonly _joints = new Map<PhysicsJointComponent, JointRecord>()
    private _jointsDirty = false
    private readonly _poses = new PoseSnapshot()
    /** Collider handle -> what made it, for events and queries. */
    private readonly _colliderInfo = new Map<number, ColliderInfo>()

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
        // the last one stopped (the scene stops): the removed bodies leave the world now, not at the next frame (their
        // order is kept, see _flushRemovals). Until then the world still held them (a ragdoll's 12 after its stop)
        if (!this._bodyComps.size && !this._colliderComps.size && !this._jointComps.size && !this._charComps.size) this._flushRemovals()
        this._settle()
    }

    physicsComponentChanged(c: APhysicsComponent, key: string) {
        // the scene's world settings (read through worldSettings): applied again
        if (c instanceof PhysicsWorldComponent) return this._applySettings()
        if (c instanceof PhysicsBodyComponent) this._refreshBody(c, key)
        else if (c instanceof PhysicsColliderComponent) {
            // a material, filter or event setting goes on the live collider; a shape change rebuilds it (its touches
            // carry on when it still touches)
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

    /** Builds everything the started components describe (a world created after they started, or a reset). */
    private _buildAll() {
        const viewer = this._viewer
        if (!viewer) return
        const started = startedPhysicsComponents(viewer)
        if (!started.length) return
        for (const c of started) this.physicsComponentStarted(c)
    }

    /**
     * Restores the objects' poses from the start of the play and rebuilds every body, collider, joint and character from
     * the started components, in the order they started (so a reset replays what the play did, for bodies with one
     * collider each, see {@link _flushRemovals}). The fixed-step clock starts over.
     */
    reset() {
        if (!this._viewer) return
        this._teardown(true)
        this._bodyComps.clear()
        this._colliderComps.clear()
        this._jointComps.clear()
        this._charComps.clear()
        this._flushRemovals()
        this.physics?.resetStepClock()
        for (const c of startedPhysicsComponents(this._viewer)) if (c instanceof PhysicsJointComponent) c.broken = false // a reset replays the scene as it started
        this._buildAll()
        this._settle()
        this._needsRedraw = true
    }

    /** Removes everything built from components, newest first, and restores the poses (kept for a reset). */
    private _teardown(keepPoses: boolean) {
        for (const c of [...this._joints.keys()]) this._removeJoint(c)
        for (const c of [...this._characters.keys()]) this._dropCharacter(c)
        for (const c of [...this._colliderComps]) {
            const r = this._recordOfCollider(c)
            if (!r) this._removeCollider(c)
        }
        for (const c of [...this._records.keys()]) if (c instanceof PhysicsBodyComponent) this._removeBody(c)
        this._colliders.clear()
        this._flushRemovals()
        this._poses.restoreAll(keepPoses, RapierPhysicsPlugin.PluginType)
        // the touches end with the scene (reported, as for any removed collider)
        this._settle()
        this._activePairs.clear()
        this._bodyPairs.clear()
        this._suspects.clear()
        this._infos.clear()
        this._compsByObject.clear()
        this._compOrder.clear()
        this._needsRedraw = true
    }

    /**
     * The first component of a play (none playing before): the fixed-step clock starts over. Carried over from the last
     * play, and grown by the frames while stopped, the time left over made a play after a stop step on other frames than
     * the first, and not replay its poses for the same frame times (5 ms frames at 1/120 s steps). Bodies made through
     * the code API go on as they were; only when their next step lands moves.
     */
    private _playStarts() {
        if (!this._bodyComps.size && !this._colliderComps.size && !this._charComps.size && !this._jointComps.size) this.physics?.resetStepClock()
    }

    /** The nearest body component on the collider's object or a parent. */
    private _bodyOf(c: PhysicsColliderComponent) {
        return EntityComponentPlugin.GetComponentInParent(c.object, PhysicsBodyComponent) as PhysicsBodyComponent | null
    }

    /** Started collider components by object (a body finds its own in its subtree, see {@link _ownColliders}). */
    private readonly _compsByObject = new Map<Object3D, PhysicsColliderComponent[]>()
    /** Start order of the collider components (colliders are made in it). */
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

    private _addBodyComponent(c: PhysicsBodyComponent) {
        if (this._bodyComps.has(c)) return
        this._playStarts()
        this._bodyComps.add(c)
        this._poses.save(c.object)
        if (this.physics) this._createBody(c)
    }

    /** Removes the body and restores the object's pose. */
    private _removeBodyComponent(c: PhysicsBodyComponent) {
        if (!this._bodyComps.delete(c)) return
        this._removeBody(c)
        this._poses.restore(c.object, false, RapierPhysicsPlugin.PluginType)
        this._needsRedraw = true
    }

    /** Rebuilds the body after a change of its component's state. */
    private _refreshBody(c: PhysicsBodyComponent, key?: string) {
        if (!this._bodyComps.has(c)) return
        const r = this._records.get(c)
        if (key === 'enabled') {
            if (c.enabled && !r) this._createBody(c)
            else if (!c.enabled && r) this._removeBody(c)
            // its collider components: on it, or now on a body above / fixed
            if (!c.enabled) for (const cc of this._ownColliders(c)) this._removeCollider(cc)
            return
        }
        if (!r) return
        const b = r.body
        // takes effect at the next start: rebuilding a playing body would only put it back to sleep or reset it
        if (key === 'startAsleep' || key === 'linearVelocity' || key === 'angularVelocity') return
        if (key === 'linearDamping') b.setLinearDamping(c.linearDamping)
        else if (key === 'angularDamping') b.setAngularDamping(c.angularDamping)
        else if (key === 'ccd') b.enableCcd(c.ccd)
        else if (key === 'gravityScale') b.setGravityScale(c.gravityScale, true)
        else if (key === 'lockRotation') b.setEnabledRotations(!c.lockRotation[0], !c.lockRotation[1], !c.lockRotation[2], true)
        else if (key === 'mass' && this._bodyType(c) === r.type) {
            // on the same colliders: their masses to the new total (or their density's), the body's motion as it was
            r.mass = this._bodyMass(c)
            this._remass(r)
        } else {
            // rebuilt (Rapier has no setter for canSleep or the type on a live body), moving on as it was: rebuilt as at the
            // start, a moving body stopped and one placed asleep (startAsleep) slept again in mid-flight
            if (key === 'canSleep' && !c.canSleep) b.wakeUp()
            const live: LiveState = {position: v3of(b.translation()), quaternion: q4of(b.rotation()), linvel: v3of(b.linvel()), angvel: v3of(b.angvel()), sleeping: b.isSleeping()}
            this._removeBody(c)
            this._createBody(c, live, r.ownInfo)
        }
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
        if (!this.physics) return
        const body = this._bodyOf(c)
        if (!body) this._createFixedCollider(c)
        else {
            // a body that already plays gets its colliders rebuilt; one not started yet collects this one when it starts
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
        const r = this._recordOfCollider(c)
        if (r) this._buildColliders(r)
        else this._removeCollider(c)
        this._colliders.delete(c)
        // its touches end now (not carried on: the collider is gone)
        const info = this._infos.get(c)
        if (info) {
            this._infos.delete(c)
            if (!info.live) this._endInfo(info)
        }
    }

    /** Rebuilds the collider after a change of its component's state. */
    private _refreshCollider(c: PhysicsColliderComponent) {
        if (!this._colliderComps.has(c) || !this.physics) return
        const r = this._recordOfCollider(c)
        if (r) this._buildColliders(r)
        else {
            this._removeCollider(c)
            if (!this._bodyOf(c)) this._createFixedCollider(c)
        }
    }

    /**
     * Puts a material, filter or event setting on a live collider (no rebuild: what it touches goes on touching).
     * False when it has no collider now.
     */
    private _updateCollider(c: PhysicsColliderComponent, key: string) {
        const col = this._colliders.get(c), info = this._infos.get(c)
        const p = this.physics
        if (!p || !col || !info || !col.isValid()) return false
        const o = this._colliderOptions(c)
        if (key === 'friction') col.setFriction(o.friction ?? c.friction)
        else if (key === 'restitution') col.setRestitution(o.restitution ?? c.restitution)
        else if (key === 'filterLayer' || key === 'filterMask') col.setCollisionGroups(collisionGroups(o.membership ?? ALL_GROUPS, o.filter ?? ALL_GROUPS))
        else if (key === 'contactEvents' || key === 'hitEvents') {
            // the same events and collision types a new collider gets (RapierPhysics.applyColliderOptions)
            const R = p.R
            let events = 0
            if (o.impactThreshold !== undefined && o.impactThreshold >= 0) events |= R.ActiveEvents.CONTACT_FORCE_EVENTS
            if (o.collisionEvents || o.sensor) events |= R.ActiveEvents.COLLISION_EVENTS
            col.setActiveEvents(events)
            col.setActiveCollisionTypes(o.sensor || o.collisionEvents ? R.ActiveCollisionTypes.ALL : R.ActiveCollisionTypes.DEFAULT)
        } else if (key === 'density') {
            if (info.record) this._remass(info.record)
            else col.setDensity(c.density)
        }
        this._readInfo(info, c)
        this._needsRedraw = true
        return true
    }

    private _recordOfCollider(c: PhysicsColliderComponent) {
        const body = this._bodyOf(c)
        return body ? this._records.get(body) ?? null : null
    }

    private _colliderOptions(c: PhysicsColliderComponent): ColliderOptions {
        return {
            friction: c.friction, restitution: c.restitution, density: c.density, sensor: c.sensor,
            membership: c.filterLayer, filter: c.filterMask, collisionEvents: c.contactEvents || c.hitEvents,
            ...this.colliderOptions?.(c),
        }
    }

    /** A collider component's description: its object's geometry or its parameters, or a box around its meshes. */
    private _colliderDesc(c: PhysicsColliderComponent, frame: {position: V3Like, quaternion: Q4Like} | null, dynamic: boolean) {
        const desc = shapeFromCollider(c, c.object, frame, dynamic, this._nestedBody)
        return desc ? this._rapierDesc(desc, c.object) : null
    }

    private _rapierDesc(desc: PhysicsShapeDesc, object: Object3D) {
        const d = rapierColliderDesc(this.physics!.R, desc)
        if (!d) console.warn('RapierPhysicsPlugin: the shape is degenerate (a flat hull?)', object)
        return d
    }

    private _infoId = 0
    /** The info of each collider component, kept while it plays (over rebuilds of its collider). */
    private readonly _infos = new Map<PhysicsColliderComponent, ColliderInfo>()
    /** Live colliders with hit events (the step reads the velocities before it while there are any). */
    private readonly _hitInfos = new Set<ColliderInfo>()
    /** Infos left without a collider by the last change: their touches end in {@link _settle}, unless rebuilt by then. */
    private readonly _pendingEnd = new Set<ColliderInfo>()

    private _readInfo(info: ColliderInfo, comp: PhysicsColliderComponent | null) {
        info.contactEvents = !!comp?.contactEvents
        info.hitEvents = !!comp?.hitEvents
        info.hitThreshold = comp?.hitThreshold ?? 0
        info.sensor = !!comp?.sensor
        info.materialId = comp?.materialId ?? 0
        if (info.hitEvents && info.live > 0) this._hitInfos.add(info)
        else this._hitInfos.delete(info)
    }

    /**
     * Maps a new collider to its component's info (the same one over rebuilds; a fallback's or character's on its
     * record) and marks it for the next queries (the broad phase has it after the next step).
     */
    private _registerCollider(col: RAPIER.Collider, object: IObject3D, record: BodyRecord | null, comp: PhysicsColliderComponent | null) {
        let info = comp ? this._infos.get(comp) : record?.ownInfo
        if (!info) {
            info = {id: ++this._infoId, live: 0, object, bodyObject: object, record, comp, contactEvents: false, hitEvents: false, hitThreshold: 0, sensor: false, materialId: 0}
            if (comp) this._infos.set(comp, info)
            else if (record) record.ownInfo = info
        }
        info.object = object
        info.bodyObject = record?.object ?? object
        info.record = record
        info.live++
        this._readInfo(info, comp)
        this._pendingEnd.delete(info)
        this._colliderInfo.set(col.handle, info)
        this._markQueryDirty(col)
        return info
    }

    /**
     * A collider goes (removed or rebuilt). Its touches wait: rebuilt, the next step carries on those it still has (and
     * ends the others); removed, they end in {@link _settle}. The bodies it touched wake, so the step sees the pairs.
     */
    private _unregisterCollider(col: RAPIER.Collider) {
        const info = this._colliderInfo.get(col.handle)
        if (!info) return
        this._colliderInfo.delete(col.handle)
        this._queryDirty.delete(col.handle)
        if (--info.live > 0) return
        this._hitInfos.delete(info)
        this._pendingEnd.add(info)
        if (!this._activePairs.size) return
        for (const pair of this._activePairs.values()) {
            if (pair.a !== info && pair.b !== info) continue
            this._suspects.add(pair)
            for (const r of [pair.a.record, pair.b.record]) if (r && r.type !== 'fixed' && r.body.isValid()) r.body.wakeUp()
        }
    }

    /** Ends the touches of the colliders that went and were not made again (after a change, a removal, a reset). */
    private _settle() {
        if (!this._pendingEnd.size) return
        for (const info of [...this._pendingEnd]) if (!info.live) this._endInfo(info)
        this._pendingEnd.clear()
    }

    private _endInfo(info: ColliderInfo) {
        this._pendingEnd.delete(info)
        this._hitInfos.delete(info)
        this._endPairsOf(info)
    }

    private _createFixedCollider(c: PhysicsColliderComponent) {
        const p = this.physics
        if (!p) return
        const desc = this._colliderDesc(c, null, false)
        if (!desc) {
            console.warn('PhysicsColliderComponent: no geometry to make a collider from', c.object)
            return
        }
        this._flushRemovals()
        const col = p.addCollider(desc, this._colliderOptions(c))
        this._colliders.set(c, col)
        this._fixedSeq.set(col, ++this._seq)
        this._registerCollider(col, c.object, null, c)
        this._needsRedraw = true
    }

    private _removeCollider(c: PhysicsColliderComponent) {
        const col = this._colliders.get(c)
        if (!col) return
        this._unregisterCollider(col)
        this._colliders.set(c, null)
        this._pendingRemovals.push({seq: this._fixedSeq.get(col) ?? 0, colliders: [col]})
        this._fixedSeq.delete(col)
        this._needsRedraw = true
    }

    private _seq = 0
    private readonly _fixedSeq = new Map<RAPIER.Collider, number>()
    private readonly _pendingRemovals: {seq: number, body?: RAPIER.RigidBody, colliders: RAPIER.Collider[]}[] = []

    /**
     * Removes what the stopped components made, newest first. Rapier's results depend on the order of its bodies and
     * colliders, which follows their arena indices, and a removed index is reused last-in first-out. The
     * EntityComponentPlugin stops components in the order they were added, so removing at once would hand the indices
     * back in another order and the next play would differ from the first (a rolling ball ended 1.5 mm apart after
     * 1.5 s in the tests). Removed newest first, the next play gets the same indices and, for bodies with one collider each,
     * replays the same steps. A body with several colliders can still differ from its first play: the broad phase and
     * the contact pair order keep state that removing and re-creating does not reset (the same holds in plain rapier.js
     * 0.21). The objects are unbound at once; the Rapier objects go before the next creation or step.
     */
    private _flushRemovals() {
        const pending = this._pendingRemovals
        if (!pending.length) return
        const p = this.physics
        pending.sort((a, b) => b.seq - a.seq)
        for (const r of pending) {
            if (!p) continue
            // a body's colliders newest first too (removeRigidBody frees them in attach order)
            for (let i = r.colliders.length - 1; i >= 0; i--) p.removeCollider(r.colliders[i], false)
            if (r.body) p.removeBody(r.body)
        }
        // Rapier wakes the bodies that touched what was removed (checked in 0.21): the others stay asleep
        pending.length = 0
    }

    /** A body component's body type: threepipe's convention (the ground plane) makes physicsMass 0 a static object. */
    private _bodyType(c: PhysicsBodyComponent): BodyType {
        if (c.type === 'dynamic' && c.object.userData?.physicsMass === 0 && c.mass <= 0) return 'fixed'
        return c.type === 'static' ? 'fixed' : c.type
    }

    /** A body component's total mass (0: from the colliders' density and volume). */
    private _bodyMass(c: PhysicsBodyComponent) {
        const userMass = c.object.userData?.physicsMass
        return c.mass > 0 ? c.mass : typeof userMass === 'number' && userMass > 0 ? userMass : 0
    }

    /**
     * Creates the body of a component: as at the start of a play (from its object's pose, at rest or at its initial
     * velocity, asleep with `startAsleep`), or rebuilt mid-play from the body it replaces (`live`: its pose, velocities
     * and sleep; `ownInfo`: its fallback collider's info, so its touches carry on).
     */
    private _createBody(c: PhysicsBodyComponent, live?: LiveState, ownInfo?: ColliderInfo | null) {
        const p = this.physics
        if (!p || this._records.has(c) || !c.enabled) return
        const o = c.object
        const type = this._bodyType(c)
        const pose = live ?? worldPose(o)
        const placedAsleep = !live && c.startAsleep && type === 'dynamic' && c.canSleep
        const lv = c.linearVelocity, av = c.angularVelocity
        this._flushRemovals()
        const body = p.createBody({
            type, position: pose.position, rotation: pose.quaternion, ccd: c.ccd, linearDamping: c.linearDamping,
            angularDamping: c.angularDamping, canSleep: c.canSleep, sleeping: placedAsleep, gravityScale: c.gravityScale,
            linearVelocity: !live && type === 'dynamic' ? {x: lv[0] ?? 0, y: lv[1] ?? 0, z: lv[2] ?? 0} : undefined,
            angularVelocity: !live && type === 'dynamic' ? {x: av[0] ?? 0, y: av[1] ?? 0, z: av[2] ?? 0} : undefined,
            ...this.bodyOptions?.(c),
        })
        if (c.lockRotation.some(Boolean)) body.setEnabledRotations(!c.lockRotation[0], !c.lockRotation[1], !c.lockRotation[2], false)
        const r: BodyRecord = {owner: c, object: o, body, type, mass: this._bodyMass(c), colliders: [], comps: [], ownInfo: ownInfo ?? null, seq: ++this._seq, fallback: false, driven: type === 'kinematic', preLin: null, preAng: null}
        this._records.set(c, r)
        this._byObject.set(o, r)
        this._buildColliders(r)
        // after the colliders (adding one wakes the body), and again after the next step (new contacts wake it)
        if (placedAsleep) p.placeAsleep(body)
        if (live && type === 'dynamic') {
            body.setLinvel(live.linvel, true)
            body.setAngvel(live.angvel, true)
            if (live.sleeping && c.canSleep) body.sleep()
        }
        // a kinematic body follows its object (moved by code, an animation or a gizmo); the others move their object
        if (type === 'kinematic') p.drive(o, body)
        else p.bind(o, body)
        // the bounds colliders and fallback above, up to the nearest body: the meshes under this body are its own now
        for (const above of this._boundsUsersFrom(o.parent)) this._buildColliders(above)
        this._jointsDirty = true
        this._needsRedraw = true
    }

    /** Leaves out of a bounds collider the subtrees of objects with their own body (their meshes are that body's). */
    private readonly _nestedBody = (x: Object3D) => !!EntityComponentPlugin.GetComponent(x as IObject3D, PhysicsBodyComponent)

    /**
     * After a body was added or removed below `object`: the colliders made from bounds of meshes ({@link _nestedBody})
     * at or above it, up to the nearest body, cover other meshes now. Bodies above the nearest one already leave its
     * subtree out. Returns the bodies to rebuild (a bounds collider component on a body, a body's fallback); fixed
     * bounds collider components are remade here.
     */
    private _boundsUsersFrom(object: Object3D | null) {
        const rebuild = new Set<BodyRecord>()
        for (let a = object; a; a = a.parent) {
            const comps = this._compsByObject.get(a)
            if (comps && !(a as Object3D & {geometry?: BufferGeometry}).geometry?.isBufferGeometry) {
                for (const c of comps) {
                    if (!this._colliders.get(c)) continue
                    const body = this._bodyOf(c), r = body && this._records.get(body)
                    if (r) rebuild.add(r)
                    else if (!body) { this._removeCollider(c); this._createFixedCollider(c) }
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

    private _removeBody(c: PhysicsBodyComponent | CharacterControllerComponent) {
        const r = this._records.get(c)
        if (!r) return
        this._records.delete(c)
        if (this._byObject.get(r.object) === r) this._byObject.delete(r.object)
        for (const col of r.colliders) this._unregisterCollider(col)
        for (const cc of r.comps) {
            // (a collider component that moved on to another body keeps its new collider)
            const col = cc && this._colliders.get(cc)
            if (col && r.colliders.includes(col)) this._colliders.set(cc!, null)
        }
        // the object is free now (its pose can be restored); the body goes in _flushRemovals
        this.physics?.unbind(r.object)
        this._pendingRemovals.push({seq: r.seq, body: r.body, colliders: r.colliders.slice()})
        r.colliders.length = 0
        r.comps.length = 0
        // its joints go with it (Rapier removes them with the body); rebuilt when the body comes back
        for (const jr of this._joints.values()) if (jr.bodyA === r.body || jr.bodyB === r.body) { jr.joint = null; jr.bodyA = jr.bodyB = null }
        this._jointsDirty = true
        this._needsRedraw = true
    }

    /**
     * (Re)creates a body's colliders: its started collider components (on its object and below, down to another body),
     * or one 'auto' collider from its object when there are none. Then the total mass, when one is set.
     */
    private _buildColliders(r: BodyRecord) {
        const p = this.physics!
        if (r.owner instanceof CharacterControllerComponent) return
        const owner = r.owner
        const own = this._ownColliders(owner)
        const previous = new Set<BodyRecord>()
        for (const c of own) {
            const col = this._colliders.get(c)
            if (!col || r.colliders.includes(col)) continue
            // a collider component that was a fixed collider until this body came above it
            if (this._fixedSeq.has(col)) this._removeCollider(c)
            // or that was on a body above until this body came between them: that body is rebuilt without it, below
            else {
                const other = this._colliderInfo.get(col.handle)?.record
                if (other && other !== r) previous.add(other)
            }
        }
        this._flushRemovals()
        for (const col of r.colliders) {
            this._unregisterCollider(col)
            p.removeCollider(col, true)
        }
        r.colliders.length = 0
        r.comps.length = 0
        const o = r.object
        const frame = worldPose(o)
        const dynamic = r.type === 'dynamic'
        for (const c of own) {
            const desc = this._colliderDesc(c, frame, dynamic)
            const col = desc ? p.addCollider(desc, this._colliderOptions(c), r.body) : null
            this._colliders.set(c, col)
            if (!col) {
                console.warn('PhysicsColliderComponent: no geometry to make a collider from', c.object)
                continue
            }
            r.colliders.push(col)
            r.comps.push(c)
            this._registerCollider(col, c.object, r, c)
        }
        r.fallback = !r.colliders.length
        if (r.fallback) {
            // the meshes this body owns: a child with a body of its own makes that body's collider
            const sd = shapeFromObject(o, {frame, dynamic, skip: this._nestedBody})
            const desc = sd && this._rapierDesc(sd, o)
            if (desc) {
                const col = p.addCollider(desc, {}, r.body)
                r.colliders.push(col)
                r.comps.push(null)
                this._registerCollider(col, o, r, null)
            } else console.warn('PhysicsBodyComponent: no geometry to make a collider from', o)
        }
        this._applyMass(r)
        this._needsRedraw = true
        for (const other of previous) this._buildColliders(other)
    }

    /** The colliders' masses from their densities again, then the body's total (a changed density or mass). */
    private _remass(r: BodyRecord) {
        for (let i = 0; i < r.colliders.length; i++) {
            const comp = r.comps[i]
            const o = comp ? this._colliderOptions(comp) : null
            if (o?.mass !== undefined) r.colliders[i].setMass(o.mass)
            else r.colliders[i].setDensity(o?.density ?? 1)
        }
        this._applyMass(r)
    }

    private _applyMass(r: BodyRecord) {
        if (r.mass > 0 && r.type === 'dynamic') {
            // scale the colliders' masses (from density and volume) to the total
            let total = 0
            for (const col of r.colliders) total += col.mass()
            if (total > 0) for (const col of r.colliders) col.setMass(col.mass() * r.mass / total)
            else if (r.colliders.length) for (const col of r.colliders) col.setMass(r.mass / r.colliders.length)
        }
        // Rapier updates a body's mass from changed colliders in the next step; now, so `body.mass()` is right at once
        r.body.recomputeMassPropertiesFromColliders()
    }

    /** Started body components. */
    get bodyComponents(): ReadonlySet<PhysicsBodyComponent> { return this._bodyComps }

    // ---------- characters ----------

    /**
     * Makes a character's body and mover: at its object's pose (a play starts), or moving on from the body it replaces
     * (`live`, after a change of its shape or mode).
     */
    private _addCharacter(c: CharacterControllerComponent, live?: {position: V3Like, quaternion: Q4Like, linvel: V3Like, ownInfo: ColliderInfo | null, mover: ICharacterMover | null}) {
        if (this._characters.has(c)) return
        this._playStarts()
        this._charComps.add(c)
        if (!live) this._poses.save(c.object)
        const p = this.physics
        if (!p) return
        this._flushRemovals()
        const spec = characterBodySpec(c)
        const engine = spec.type === 'kinematic' && this.engineCharacters
        const o = c.object
        const pose = live ?? worldPose(o)
        const body = p.createBody({type: spec.type, position: pose.position, rotation: pose.quaternion, canSleep: false, linearDamping: 0, angularDamping: 0, gravityScale: spec.gravityScale})
        if (spec.type === 'dynamic') body.lockRotations(true, false)
        // Rapier's controller moves a capsule down to the feet (it climbs steps itself); the core movers float it
        const collider = engine ? RapierCharacterMover.colliderShape(c) : spec.collider
        const desc = rapierColliderDesc(p.R, collider)!
        const col = p.addCollider(desc, {friction: 0, restitution: 0, density: 1}, body)
        if (spec.mass > 0) col.setMass(spec.mass)
        body.recomputeMassPropertiesFromColliders()
        const r: BodyRecord = {owner: c, object: o, body, type: spec.type, mass: spec.mass, colliders: [col], comps: [null], ownInfo: live?.ownInfo ?? null, seq: ++this._seq, fallback: false, driven: false, preLin: null, preAng: null}
        this._records.set(c, r)
        this._byObject.set(o, r)
        this._registerCollider(col, o, r, null)
        p.bind(o, body)
        const cr: CharacterRecord = {comp: c, record: r, mover: null}
        this._characters.set(c, cr)
        const mover = cr.mover = (engine ? this.createCharacter(c) : null) ?? createCoreCharacter(this, c)
        if (live) {
            if (spec.type === 'dynamic') body.setLinvel(live.linvel, true)
            if (live.mover) mover.carryOver?.(live.mover)
            mover.teleported(_vTeleport.set(live.position.x, live.position.y, live.position.z))
        }
        this._needsRedraw = true
    }

    /**
     * A character setting changed: its shape or mode makes the body and mover again, moving on from where the body is
     * at its velocity; the mass and gravity scale go on the live body, Rapier's controller takes its settings again; the
     * speeds, friction and jump are read by the mover each step.
     */
    private _refreshCharacter(c: CharacterControllerComponent, key: string) {
        if (!this._charComps.has(c)) return
        const cr = this._characters.get(c)
        if (!cr) return
        const r = cr.record, b = r.body
        if (CharacterControllerComponent.BodyKeys.includes(key)) {
            const live = {position: v3of(b.translation()), quaternion: q4of(b.rotation()), linvel: v3of(b.linvel()), ownInfo: r.ownInfo, mover: cr.mover}
            this._dropCharacter(c)
            this._addCharacter(c, live)
            return
        }
        if (key === 'mass' && r.type === 'dynamic') {
            r.mass = Math.max(c.mass, 1e-3)
            r.colliders[0]?.setMass(r.mass)
            b.recomputeMassPropertiesFromColliders()
        } else if (key === 'gravityScale' && r.type === 'dynamic') b.setGravityScale(c.gravityScale, true)
        if (cr.mover instanceof RapierCharacterMover) cr.mover.configure()
    }

    /** Removes a character's mover and body (its pose is left as it is). */
    private _dropCharacter(c: CharacterControllerComponent) {
        const cr = this._characters.get(c)
        if (!cr) return
        cr.mover?.dispose()
        this._characters.delete(c)
        this._removeBody(c)
    }

    private _removeCharacter(c: CharacterControllerComponent) {
        this._dropCharacter(c)
        this._charComps.delete(c)
        this._poses.restore(c.object, false, RapierPhysicsPlugin.PluginType)
        this._needsRedraw = true
    }

    /**
     * Runs a 'kinematic' character on Rapier's KinematicCharacterController (collide and slide, autostep, snap to the
     * ground, pushing dynamic bodies), on the body this plugin made for it. Null for a 'dynamic' character (the core one
     * runs) or one that does not play.
     */
    createCharacter(component: CharacterControllerComponent): ICharacterMover | null {
        const r = this._records.get(component)
        if (!r || !this.physics || component.mode !== 'kinematic') return null
        return new RapierCharacterMover(this, component, this.physics, r.body, r.colliders[0])
    }

    // ---------- joints ----------

    /** The world anchor: a fixed body at the origin for joints with no target. */
    private _worldBody: RAPIER.RigidBody | null = null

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
        if (!jr.resolved) this._warnOnce('jointTarget:' + c.uuid + ':' + c.target, `RapierPhysicsPlugin: the joint's target "${c.target || c.targetObject?.name || ''}" is not in the scene; the joint waits for it`, c.object)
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
        if (jr.joint?.isValid()) this.physics?.world.removeImpulseJoint(jr.joint, true)
        jr.joint = null
        jr.bodyA = jr.bodyB = null
        if (!keepFrame) this._joints.delete(c)
    }

    /** Builds the joints whose bodies exist and changed (before the next step). */
    private _buildJoints() {
        this._jointsDirty = false
        const p = this.physics
        if (!p) return
        this._flushRemovals()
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
            if (jr.joint?.isValid() && jr.bodyA === ra.body && jr.bodyB === bodyB) continue
            if (jr.joint?.isValid()) p.world.removeImpulseJoint(jr.joint, true)
            jr.joint = this._createJoint(c, jr, ra, rb, bodyB)
            jr.bodyA = ra.body
            jr.bodyB = bodyB
        }
    }

    private _anchor() {
        if (!this._worldBody || !this._worldBody.isValid()) this._worldBody = this.physics!.createBody({type: 'fixed'})
        return this._worldBody
    }

    private _createJoint(c: PhysicsJointComponent, jr: JointRecord, ra: BodyRecord, rb: BodyRecord | null, bodyB: RAPIER.RigidBody): RAPIER.ImpulseJoint | null {
        const p = this.physics!, R = p.R
        const fa = c.frameAPosition, fr = c.frameARotation
        const aPos = new Vector3(fa[0] ?? 0, fa[1] ?? 0, fa[2] ?? 0)
        const aRot = new Quaternion(fr[0] ?? 0, fr[1] ?? 0, fr[2] ?? 0, fr[3] ?? 1).normalize()
        let bPos: Vector3, bRot: Quaternion
        if (c.autoFrameB) {
            if (!jr.frameB) {
                // where frame A is now, in body B's frame, from the bodies' simulated poses (their objects are drawn
                // between the last two steps: from those, a moving body was held behind where it is)
                const pa = {position: new Vector3().copy(ra.body.translation()), quaternion: new Quaternion().copy(ra.body.rotation() as Quaternion)}
                const worldPos = aPos.clone().applyQuaternion(pa.quaternion).add(pa.position)
                const worldRot = pa.quaternion.clone().multiply(aRot)
                const pb = rb ? {position: new Vector3().copy(rb.body.translation()), quaternion: new Quaternion().copy(rb.body.rotation() as Quaternion)} : {position: new Vector3(), quaternion: new Quaternion()}
                const inv = pb.quaternion.clone().invert()
                jr.frameB = {position: worldPos.sub(pb.position).applyQuaternion(inv), quaternion: inv.multiply(worldRot)}
            }
            bPos = jr.frameB.position
            bRot = jr.frameB.quaternion
        } else {
            const fb = c.frameBPosition, fbr = c.frameBRotation
            bPos = new Vector3(fb[0] ?? 0, fb[1] ?? 0, fb[2] ?? 0)
            bRot = new Quaternion(fbr[0] ?? 0, fbr[1] ?? 0, fbr[2] ?? 0, fbr[3] ?? 1).normalize()
        }
        const a1 = {x: aPos.x, y: aPos.y, z: aPos.z}, a2 = {x: bPos.x, y: bPos.y, z: bPos.z}
        const r1 = {x: aRot.x, y: aRot.y, z: aRot.z, w: aRot.w}, r2 = {x: bRot.x, y: bRot.y, z: bRot.z, w: bRot.w}
        const X = {x: 1, y: 0, z: 0}
        const mass = effectiveMass(ra.type === 'dynamic' ? ra.body.mass() : 0, rb?.type === 'dynamic' ? rb.body.mass() : 0)
        let data: RAPIER.JointData
        switch (c.type) {
        case 'fixed': data = R.JointData.fixed(a2, r2, a1, r1); break
        case 'revolute': data = R.JointData.revolute(a2, a1, X); break
        case 'prismatic': data = R.JointData.prismatic(a2, a1, X); break
        case 'spherical': data = R.JointData.spherical(a2, a1); break
        case 'distance': {
            // a rope of the limit's upper distance (or the distance at the start); with a spring, a spring of that rest length
            const wa = aPos.clone().applyQuaternion(ra.body.rotation() as Quaternion).add(ra.body.translation() as Vector3)
            const wb = bPos.clone().applyQuaternion(bodyB.rotation() as Quaternion).add(bodyB.translation() as Vector3)
            const length = c.limitEnabled ? Math.max(c.limitUpper, 0) : wa.distanceTo(wb)
            if (c.springHertz > 0) {
                const k = springCoefficients(c.springHertz, c.springDampingRatio, mass || 1)
                data = R.JointData.spring(length, k.stiffness, k.damping, a2, a1)
            } else data = R.JointData.rope(length, a2, a1)
            break
        }
        default: return null
        }
        // body B first: Rapier's motors, limits and angles are of its second body relative to its first, the core's of
        // the joint's object (A) relative to its target (B)
        const joint = p.world.createImpulseJoint(data, bodyB, ra.body, true)
        // the frames' x axis is the joint axis (Rapier's convention too): set the whole frames
        if (c.type !== 'distance') {
            joint.setLocalFrame1(a2, r2)
            joint.setLocalFrame2(a1, r1)
        }
        joint.setContactsEnabled(c.collideConnected)
        if (c.type === 'revolute' || c.type === 'prismatic') {
            const unit = joint as RAPIER.UnitImpulseJoint
            if (c.limitEnabled) unit.setLimits(c.limitLower, c.limitUpper)
            if (c.motorMode !== 'off') {
                unit.setMotorMaxForce(c.motorMaxForce)
                if (c.motorMode === 'velocity') unit.configureMotorVelocity(c.motorTarget, p.stepRate)
                else {
                    // the motor's spring, mass independent (Rapier's default acceleration-based motor model)
                    const k = springCoefficients(c.springHertz > 0 ? c.springHertz : 5, c.springDampingRatio, 1)
                    unit.configureMotorPosition(c.motorTarget, k.stiffness, k.damping)
                }
            }
        } else if (c.type === 'spherical' && c.limitEnabled) {
            // rapier.js 0.21 has no limits on its spherical joint class, the wasm joint set has them per axis: the twist about
            // the frame's x axis, the swing about y and z (a square cone, see the capabilities)
            const raw = (joint as unknown as {rawSet: {jointSetLimits: (h: number, axis: number, min: number, max: number) => void}}).rawSet
            raw.jointSetLimits(joint.handle, R.JointAxis.AngX, c.limitLower, c.limitUpper)
            raw.jointSetLimits(joint.handle, R.JointAxis.AngY, -c.swingLimit, c.swingLimit)
            raw.jointSetLimits(joint.handle, R.JointAxis.AngZ, -c.swingLimit, c.swingLimit)
        }
        if (c.breakForce > 0) this._warnOnce('breakForce', 'RapierPhysicsPlugin: breakable joints are not supported (rapier.js does not expose joint impulses); the joint never breaks')
        return joint
    }

    private readonly _warned = new Set<string>()
    private _warnOnce(key: string, msg: string, ...args: unknown[]) {
        if (this._warned.has(key)) return
        this._warned.add(key)
        console.warn(msg, ...args)
    }

    // ---------- steps and events ----------

    private readonly _forced: RAPIER.RigidBody[] = []

    private _beforeStep = () => {
        const p = this.physics!
        const dt = p.dt
        // a change between the frames left colliders without their touches: those end before the step
        this._settle()
        // forces and inputs for this step, before the characters read theirs
        this._beforeStepEvent.dt = dt
        this._inStepHooks = true
        try {
            this.dispatchEvent(this._beforeStepEvent)
            this._viewer?.getPlugin(EntityComponentPlugin)?.fixedUpdate(dt)
        } finally {
            this._inStepHooks = false
        }
        for (const cr of this._characters.values()) cr.mover?.step(dt)
        if (this._hitInfos.size > 0) {
            // the velocities before the step: a hit's approach speed (after the step the contact has stopped it)
            for (const r of this._records.values()) {
                if (r.type === 'fixed') continue
                if (!r.preLin) { r.preLin = new Vector3(); r.preAng = new Vector3() }
                if (r.body.isSleeping()) { r.preLin.set(0, 0, 0); r.preAng!.set(0, 0, 0); continue }
                r.body.linvel(r.preLin)
                r.body.angvel(r.preAng!)
            }
        }
    }

    /** The events of the step, dispatched after it, and each one's pair id (see {@link _endPairsOf}). */
    private readonly _events: PhysicsEvent[] = []
    private readonly _eventPairs: string[] = []
    /** The index of the event being dispatched (-1: none). */
    private _dispatching = -1
    private readonly _activePairs = new Map<string, ActivePair>()
    /** Pairs of a collider that was rebuilt: carried on by a start in the next step, else they end after it. */
    private readonly _suspects = new Set<ActivePair>()

    private _pairId(a: ColliderInfo, b: ColliderInfo) {
        return a.id < b.id ? a.id + ':' + b.id : b.id + ':' + a.id
    }

    private _queue(e: PhysicsEvent, pairId: string) {
        this._events.push(e)
        this._eventPairs.push(pairId)
    }

    /** The end event of a pair (null for a pair of a hit collider without contact events). */
    private _endEvent(pair: ActivePair) {
        return pair.sensor ? this._sensorEvent('colliderSensorExit', pair.a, pair.b, pair.id) : pair.touch ? this._touchEvent('colliderTouchEnd', pair.a, pair.b, pair.id) : null
    }

    private _onCollision = (e: CollisionEvent) => {
        const a = this._colliderInfo.get(e.collider1.handle), b = this._colliderInfo.get(e.collider2.handle)
        if (!a || !b) return
        const id = this._pairId(a, b)
        const pair = this._activePairs.get(id)
        if (!e.started) {
            // only a pair that began ends (a stop for a pair nobody saw start is not an end)
            if (!pair) return
            this._activePairs.delete(id)
            this._suspects.delete(pair)
            const end = this._endEvent(pair)
            if (end) this._queue(end, id)
            return
        }
        if (pair) {
            // a rebuilt collider still touching: the touch goes on (no new begin, no hit)
            if (pair.sensor === e.sensor) {
                this._suspects.delete(pair)
                return
            }
            // it became a sensor or stopped being one: the old pair ends, the new one begins
            this._activePairs.delete(id)
            this._suspects.delete(pair)
            const end = this._endEvent(pair)
            if (end) this._queue(end, id)
        }
        if (e.sensor) {
            const s = a.sensor ? a : b, o = a.sensor ? b : a
            this._activePairs.set(id, {id, a: s, b: o, sensor: true, touch: false})
            this._queue(this._sensorEvent('colliderSensorEnter', s, o, id), id)
            return
        }
        const touch = a.contactEvents || b.contactEvents
        const hits = a.hitEvents || b.hitEvents
        if (!touch && !hits) return
        this._activePairs.set(id, {id, a, b, sensor: false, touch})
        if (touch) this._queue(this._touchEvent('colliderTouchBegin', a, b, id), id)
        if (hits) {
            const hit = this._hitEvent(e.collider1, e.collider2, a, b)
            if (hit) this._queue(hit, id)
        }
    }

    private _touchEvent(type: 'colliderTouchBegin' | 'colliderTouchEnd', a: ColliderInfo, b: ColliderInfo, pairId: string): PhysicsTouchEvent {
        return {type, objectA: a.bodyObject, objectB: b.bodyObject, colliderA: a.object, colliderB: b.object, pairId}
    }

    private _sensorEvent(type: 'colliderSensorEnter' | 'colliderSensorExit', s: ColliderInfo, o: ColliderInfo, pairId: string): PhysicsSensorEvent {
        return {type, sensor: s.object, sensorBody: s.bodyObject, other: o.bodyObject, otherCollider: o.object, pairId}
    }

    private _mp = new Vector3()
    private _mn = new Vector3()
    private _mCount = 0
    private _mNormalSet = false
    private readonly _onManifold = (m: RAPIER.TempContactManifold, flipped: boolean) => {
        const n = m.numSolverContacts()
        for (let i = 0; i < n; i++) {
            const pt = m.solverContactPoint(i, _v3)
            if (!pt) continue
            this._mp.add(pt as Vector3)
            this._mCount++
        }
        if (!this._mNormalSet) {
            m.normal(this._mn)
            // the manifold's normal points from its first collider, which is the event's second when flipped
            if (flipped) this._mn.negate()
            this._mNormalSet = true
        }
    }

    /** A hit at the start of a contact: the point and normal from the pair's manifold, the speed from before the step. */
    private _hitEvent(c1: RAPIER.Collider, c2: RAPIER.Collider, a: ColliderInfo, b: ColliderInfo): PhysicsHitEvent | null {
        this._mp.set(0, 0, 0)
        this._mn.set(0, 0, 0)
        this._mCount = 0
        this._mNormalSet = false
        this.physics!.world.contactPair(c1, c2, this._onManifold)
        if (!this._mCount) return null
        const point = this._mp.clone().divideScalar(this._mCount)
        const normal = this._mn.clone()
        const va = this._preVelocityAt(a.record, point, _v1)
        const vb = this._preVelocityAt(b.record, point, _v2)
        // approaching: B moves against the normal relative to A
        const speed = -vb.sub(va).dot(normal)
        if (!(a.hitEvents && speed >= a.hitThreshold || b.hitEvents && speed >= b.hitThreshold)) return null
        return {type: 'hit', objectA: a.bodyObject, objectB: b.bodyObject, colliderA: a.object, colliderB: b.object, point, normal, speed}
    }

    /** A body's velocity at a world point before the step: v + w x (point - centre of mass); zero for a fixed collider. */
    private _preVelocityAt(r: BodyRecord | null, point: Vector3, target: Vector3) {
        target.set(0, 0, 0)
        if (!r || !r.preLin) return target
        const arm = _v4.subVectors(point, r.body.worldCom(_v3) as Vector3)
        return target.crossVectors(r.preAng!, arm).add(r.preLin)
    }

    private _afterStep = () => {
        // the broad phase has every collider where it is now (see _markQueryDirty)
        if (this._queryDirty.size) this._clearQueryDirty()
        if (this._forced.length) {
            for (const b of this._forced) if (b.isValid()) { b.resetForces(false); b.resetTorques(false) }
            this._forced.length = 0
        }
        // pairs of rebuilt colliders that did not start again in this step: they stopped touching
        if (this._suspects.size) {
            for (const pair of this._suspects) {
                this._activePairs.delete(pair.id)
                const end = this._endEvent(pair)
                if (end) this._queue(end, pair.id)
            }
            this._suspects.clear()
        }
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
        this._stepEvent.dt = this.physics!.dt
        this.dispatchEvent(this._stepEvent)
    }

    /** One event object each for every step (no allocation per step). */
    private readonly _stepEvent: {type: 'step', dt: number} = {type: 'step', dt: 0}
    private readonly _beforeStepEvent: {type: 'beforeStep', dt: number} = {type: 'beforeStep', dt: 0}
    /** In the `beforeStep` listeners and the components' `fixedUpdate` (see setKinematicTarget). */
    private _inStepHooks = false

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
        console.error(`RapierPhysicsPlugin: ${what}`, err)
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
        if (linear) r.body.linvel(linear)
        if (angular) r.body.angvel(angular)
        return true
    }

    getPose(object: Object3D, position?: Vector3, quaternion?: Quaternion) {
        const r = this._byObject.get(object)
        if (!r) return false
        if (position) r.body.translation(position)
        if (quaternion) r.body.rotation(quaternion)
        return true
    }

    setVelocity(object: Object3D, linear?: V3Like | null, angular?: V3Like | null) {
        const r = this._byObject.get(object)
        if (!r || r.type === 'fixed') return
        if (linear) r.body.setLinvel(linear, true)
        if (angular) r.body.setAngvel(angular, true)
    }

    applyImpulse(object: Object3D, impulse: V3Like, atPoint?: V3Like) {
        const r = this._byObject.get(object)
        if (!r || r.type !== 'dynamic') return
        if (atPoint) r.body.applyImpulseAtPoint(impulse, atPoint, true)
        else r.body.applyImpulse(impulse, true)
    }

    applyForce(object: Object3D, force: V3Like, atPoint?: V3Like) {
        const r = this._byObject.get(object)
        if (!r || r.type !== 'dynamic') return
        // Rapier keeps forces until reset: for the next step only (reset after it)
        if (atPoint) r.body.addForceAtPoint(force, atPoint, true)
        else r.body.addForce(force, true)
        this._forced.push(r.body)
    }

    setKinematicTarget(object: Object3D, position: V3Like, quaternion?: Q4Like) {
        const r = this._byObject.get(object)
        if (!r || r.type !== 'kinematic') return
        if (r.driven) {
            // it follows its object: the object goes there, the body follows over the next steps; from a step's hooks it
            // goes there in this step (the frame's drive was read from the object before its steps: a frame behind)
            setObjectWorldPose(object, position, quaternion)
            if (this._inStepHooks) this.physics?.driveNow(object)
            return
        }
        r.body.setNextKinematicTranslation(position)
        if (quaternion) r.body.setNextKinematicRotation(quaternion)
    }

    setPose(object: Object3D, position: V3Like, quaternion?: Q4Like) {
        const r = this._byObject.get(object)
        if (!r) return
        r.body.setTranslation(position, true)
        if (quaternion) r.body.setRotation(quaternion, true)
        // the queries before the next step find it here (see _queryDirty)
        for (const col of r.colliders) this._markQueryDirty(col)
        if (r.driven) {
            // the object goes there and the body starts following it from there (a teleport, not a sweep)
            setObjectWorldPose(object, position, quaternion)
            this.physics?.drive(object, r.body)
            return
        }
        if (r.type === 'kinematic' && !r.driven) {
            r.body.setNextKinematicTranslation(position)
            if (quaternion) r.body.setNextKinematicRotation(quaternion)
        }
        // a character's mover keeps its own position: it carries on from here, else its next step moves the body back
        for (const cr of this._characters.values()) if (cr.record === r) cr.mover?.teleported(_vTeleport.set(position.x, position.y, position.z))
        this.physics?.snap(r.body)
        this._needsRedraw = true
    }

    wake(object: Object3D) { this._byObject.get(object)?.body.wakeUp() }
    sleep(object: Object3D) {
        const r = this._byObject.get(object)
        if (r?.type === 'dynamic') r.body.sleep()
    }
    isSleeping(object: Object3D) { return this._byObject.get(object)?.body.isSleeping() ?? false }
    getMass(object: Object3D) {
        const r = this._byObject.get(object)
        return r && r.type === 'dynamic' ? r.body.mass() : 0
    }

    // ---------- queries (IPhysicsPlugin) ----------

    /**
     * Colliders made or moved since the last step, by handle. rapier.js 0.21 has no query pipeline to update between
     * steps: its queries read the broad phase, which a step updates. A collider added since, or one whose body was
     * teleported (setPose), is missing there or at its old place, so the queries skip it in the broad phase and test it
     * directly, where it is now. Cleared after each step.
     */
    private readonly _queryDirty = new Map<number, RAPIER.Collider>()
    private _propagated = true

    private _markQueryDirty(col: RAPIER.Collider) {
        this._queryDirty.set(col.handle, col)
        this._propagated = false
    }

    private _clearQueryDirty() {
        this._queryDirty.clear()
        this._propagated = true
    }

    /** Before a query: the moved bodies' colliders where their bodies are now (Rapier does it at the next step). */
    private _prepareQuery() {
        if (this._queryDirty.size && !this._propagated) {
            this.physics!.world.propagateModifiedBodyPositionsToColliders()
            this._propagated = true
        }
    }

    private _ray: RAPIER.Ray | null = null
    private _qOptions: PhysicsQueryOptions | undefined
    /** The colliders' filter in the broad phase: the options, and not a collider tested directly (see _queryDirty). */
    private readonly _queryPredicate = (collider: RAPIER.Collider) => {
        if (this._queryDirty.size && this._queryDirty.has(collider.handle)) return false
        return this._passes(collider)
    }

    /**
     * Whether a collider passes the query's options: a collider of a component (or body) of this plugin, the mask
     * against its layer, without `layer` its own mask unchecked (with it Rapier's groups test both, see {@link _groups}),
     * the excluded objects and the predicate.
     */
    private _passes(collider: RAPIER.Collider) {
        const info = this._colliderInfo.get(collider.handle)
        if (!info) return false
        const o = this._qOptions
        if (!o) return true
        if (o.layer === undefined && o.mask !== undefined && !((collider.collisionGroups() >>> 16) & o.mask)) return false
        if (o.exclude?.length && (o.exclude.includes(info.object) || o.exclude.includes(info.bodyObject))) return false
        if (o.predicate && !o.predicate(info.object)) return false
        return true
    }

    /** {@link _passes} for a collider tested directly (no broad-phase filter): the sensors and the two-way groups too. */
    private _passesDirect(collider: RAPIER.Collider) {
        if (!collider.isValid()) return false
        const o = this._qOptions
        if (!o?.includeSensors && collider.isSensor()) return false
        if (o?.layer !== undefined) {
            const g = collider.collisionGroups()
            if (!((g >>> 16) & (o.mask ?? ALL_GROUPS)) || !((g & 0xffff) & o.layer)) return false
        }
        return this._passes(collider)
    }

    private _flags(options?: PhysicsQueryOptions) {
        return options?.includeSensors ? undefined : this.physics!.R.QueryFilterFlags.EXCLUDE_SENSORS
    }

    /**
     * Rapier's groups for a query with a `layer`: its layers against the colliders' masks, its mask against their layers.
     * Without one the colliders' masks are not checked, which no groups can say (a collider with mask 0 fails every groups
     * test): no groups, the mask is checked on the colliders' layers in the predicate ({@link _passes}).
     */
    private _groups(options?: PhysicsQueryOptions) {
        return options?.layer === undefined ? undefined : collisionGroups(options.layer, options.mask ?? ALL_GROUPS)
    }

    /** A hit. A ray from inside a collider hits it at distance 0, the normal against the ray (the contract's). */
    private _hitOf(collider: RAPIER.Collider, point: V3Like, normal: V3Like, distance: number, dir?: V3Like): PhysicsRayHit | null {
        const info = this._colliderInfo.get(collider.handle)
        if (!info) return null
        const velocity = new Vector3()
        const body = collider.parent()
        if (body && !body.isFixed()) body.velocityAtPoint(point, velocity)
        const n = new Vector3(normal.x, normal.y, normal.z)
        if (dir && distance <= 0) n.set(-dir.x, -dir.y, -dir.z)
        return {
            object: info.bodyObject, collider: info.object, point: new Vector3(point.x, point.y, point.z),
            normal: n, distance, materialId: info.materialId, velocity,
        }
    }

    raycast(origin: V3Like, direction: V3Like, maxDistance: number, options?: PhysicsQueryOptions): PhysicsRayHit | null {
        const p = this.physics
        if (!p || !this._ray) return null
        this._prepareQuery()
        const dir = _v1.set(direction.x, direction.y, direction.z).normalize()
        const ray = this._ray
        setV(ray.origin, origin)
        setV(ray.dir, dir)
        this._qOptions = options
        // solid: a ray from inside a collider hits it at once
        const hit = p.world.castRayAndGetNormal(ray, maxDistance, true, this._flags(options), this._groups(options), undefined, undefined, this._queryPredicate)
        let col = hit?.collider ?? null, t = hit ? hit.timeOfImpact : Infinity
        const n = _v2
        if (hit) n.set(hit.normal.x, hit.normal.y, hit.normal.z)
        if (this._queryDirty.size) {
            for (const c of this._queryDirty.values()) {
                if (!this._passesDirect(c)) continue
                const h = c.castRayAndGetNormal(ray, Math.min(maxDistance, t), true)
                if (h && h.timeOfImpact < t) { col = c; t = h.timeOfImpact; n.set(h.normal.x, h.normal.y, h.normal.z) }
            }
        }
        this._qOptions = undefined
        if (!col) return null
        return this._hitOf(col, {x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t}, n, t, dir)
    }

    raycastAll(origin: V3Like, direction: V3Like, maxDistance: number, options?: PhysicsQueryOptions): PhysicsRayHit[] {
        const p = this.physics
        const out: PhysicsRayHit[] = []
        if (!p || !this._ray) return out
        this._prepareQuery()
        const dir = new Vector3(direction.x, direction.y, direction.z).normalize()
        const ray = this._ray
        setV(ray.origin, origin)
        setV(ray.dir, dir)
        this._qOptions = options
        const add = (c: RAPIER.Collider, t: number, normal: V3Like) => {
            const h = this._hitOf(c, {x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t}, normal, t, dir)
            if (h) out.push(h)
        }
        p.world.intersectionsWithRay(ray, maxDistance, true, hit => {
            add(hit.collider, hit.timeOfImpact, hit.normal)
            return true
        }, this._flags(options), this._groups(options), undefined, undefined, this._queryPredicate)
        for (const c of this._queryDirty.values()) {
            if (!this._passesDirect(c)) continue
            const h = c.castRayAndGetNormal(ray, maxDistance, true)
            if (h) add(c, h.timeOfImpact, h.normal)
        }
        this._qOptions = undefined
        return out.sort((a, b) => a.distance - b.distance)
    }

    /** Rapier shapes of the query descriptions, by their sizes (a description changed between calls gets a new one). */
    private readonly _shapes = new PhysicsShapeCache<RAPIER.Shape>(1)
    private readonly _makeShape = (shape: PhysicsShape) => rapierShape(this.physics!.R, shape)
    private _rapierShape(shape: PhysicsShape) {
        return this._shapes.get(shape, this._makeShape)
    }

    private readonly _zero = {x: 0, y: 0, z: 0}

    shapeCast(shape: PhysicsShape, position: V3Like, quaternion: Q4Like, translation: V3Like, options?: PhysicsQueryOptions): PhysicsShapeHit | null {
        const p = this.physics
        const s = p && this._rapierShape(shape)
        if (!p || !s) return null
        this._prepareQuery()
        this._qOptions = options
        // stopAtPenetration false: a shape inside a collider and moving out of it is let go (a mover pushed out)
        const hit = p.world.castShape(position, quaternion, translation, s, 0, 1, false, this._flags(options), this._groups(options), undefined, undefined, this._queryPredicate)
        let col = hit?.collider ?? null, f = hit ? hit.time_of_impact : Infinity
        let witness: V3Like | null = hit ? v3of(hit.witness1) : null, normal: V3Like | null = hit ? v3of(hit.normal1) : null
        for (const c of this._queryDirty.values()) {
            if (!this._passesDirect(c)) continue
            const h = c.castShape(this._zero, s, position, quaternion, translation, 0, Math.min(1, f), false)
            if (h && h.time_of_impact < f) {
                // a collider's own cast gives the point and normal in its local space (the world's cast: in world space)
                const r = _q1.copy(c.rotation() as Quaternion)
                col = c
                f = h.time_of_impact
                witness = new Vector3().copy(h.witness1 as Vector3).applyQuaternion(r).add(c.translation() as Vector3)
                normal = new Vector3().copy(h.normal1 as Vector3).applyQuaternion(r)
            }
        }
        this._qOptions = undefined
        if (!col) return null
        const len = Math.hypot(translation.x, translation.y, translation.z)
        const h = this._hitOf(col, witness!, normal!, f * len)
        if (!h) return null
        return {...h, fraction: f, startedInside: f <= 1e-7}
    }

    overlap(shape: PhysicsShape, position: V3Like, quaternion: Q4Like, options?: PhysicsOverlapOptions): PhysicsContactPlane[] {
        const p = this.physics
        const s = p && this._rapierShape(shape)
        const out: PhysicsContactPlane[] = []
        if (!p || !s) return out
        this._prepareQuery()
        const margin = Math.max(options?.margin ?? 0, 0)
        const ext = boundingRadius(shape) + margin
        const mask = options?.mask ?? ALL_GROUPS
        const sensors = !!options?.includeSensors
        this._qOptions = options
        const test = (collider: RAPIER.Collider) => {
            const ct = collider.contactShape(s, position, quaternion, margin)
            if (!ct || ct.distance > margin) return
            const info = this._colliderInfo.get(collider.handle)!
            out.push({
                object: info.bodyObject, collider: info.object,
                normal: new Vector3(ct.normal1.x, ct.normal1.y, ct.normal1.z), depth: -ct.distance,
                point: new Vector3(ct.point1.x, ct.point1.y, ct.point1.z),
            })
        }
        p.world.collidersWithAabbIntersectingAabb(position, {x: ext, y: ext, z: ext}, collider => {
            if (this._queryDirty.has(collider.handle)) return true
            if (!sensors && collider.isSensor()) return true
            // the collider's filter has to accept the query's mask (its memberships: all) and its layer the mask
            const groups = collider.collisionGroups()
            if (!((groups >>> 16) & mask)) return true
            if (options?.layer !== undefined && !((groups & 0xffff) & options.layer)) return true
            if (!this._passes(collider)) return true
            test(collider)
            return true
        })
        for (const c of this._queryDirty.values()) if (this._passesDirect(c)) test(c)
        this._qOptions = undefined
        return out
    }
}

const setV = (t: V3Like, v: V3Like) => { t.x = v.x; t.y = v.y; t.z = v.z }

/** A sphere around a shape (its origin's distance to its farthest point). */
function boundingRadius(shape: PhysicsShape): number {
    switch (shape.type) {
    case 'box': return Math.hypot(shape.halfExtents.x, shape.halfExtents.y, shape.halfExtents.z)
    case 'sphere': return shape.radius
    case 'capsule': return shape.radius + shape.halfHeight
    case 'cylinder':
    case 'cone': return Math.hypot(shape.radius, shape.halfHeight)
    case 'hull': {
        let r = 0
        const pts = shape.points
        for (let i = 0; i < pts.length; i += 3) r = Math.max(r, pts[i] * pts[i] + pts[i + 1] * pts[i + 1] + pts[i + 2] * pts[i + 2])
        return Math.sqrt(r)
    }
    case 'trimesh': {
        let r = 0
        const v = shape.vertices
        for (let i = 0; i < v.length; i += 3) r = Math.max(r, v[i] * v[i] + v[i + 1] * v[i + 1] + v[i + 2] * v[i + 2])
        return Math.sqrt(r)
    }
    case 'heightfield': {
        let h = 0
        for (const x of shape.heights) h = Math.max(h, Math.abs(x))
        return Math.hypot(shape.size.x / 2, h, shape.size.z / 2)
    }
    default: return 0
    }
}

