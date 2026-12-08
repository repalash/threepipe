import {
    AViewerPluginSync,
    BufferGeometry,
    EntityComponentPlugin,
    IObject3D,
    ISerializedConfig,
    Object3D,
    onChange,
    ProgressivePlugin,
    Quaternion,
    SerializationMetaType,
    serialize,
    ThreeViewer,
    uiButton,
    uiFolderContainer,
    uiMonitor,
    uiNumber,
    uiSlider,
    uiToggle,
    uiVector,
    UnlitLineMaterial,
    Vector3,
} from 'threepipe'
import type {RAPIER, RapierModule, BodyType, ColliderOptions, V3, Q4} from '../types'
import {Bindable, RapierPhysics, RapierPhysicsOptions} from '../RapierPhysics'
import {RapierDebugView} from '../RapierDebugView'
import {boundsColliderDesc, Frame, objectColliderDesc, placeColliderDesc, worldPose} from '../colliders'
import {RapierBodyComponent} from './RapierBodyComponent'
import {RapierColliderComponent} from './RapierColliderComponent'

/** A playing body's state, carried over when it is rebuilt (see RapierPhysicsPlugin._createBody). */
interface LiveState {position: V3, quaternion: Q4, linvel: V3, angvel: V3, sleeping: boolean}
const v3of = (v: V3): V3 => ({x: v.x, y: v.y, z: v.z})
const q4of = (q: Q4): Q4 => ({x: q.x, y: q.y, z: q.z, w: q.w})

interface BodyRecord {
    comp: RapierBodyComponent
    body: RAPIER.RigidBody
    type: BodyType
    /** Total mass to give the colliders (kg); 0: from their density. */
    mass: number
    colliders: RAPIER.Collider[]
    /** Creation order, see {@link RapierPhysicsPlugin._flushRemovals}. */
    seq: number
    /** Its collider is the fallback from its object's meshes (it has no collider components), see `_buildColliders`. */
    fallback: boolean
}

interface SavedPose {
    position: Vector3
    quaternion: Quaternion
    scale: Vector3
}

/**
 * Rapier physics for threepipe: owns a {@link RapierPhysics} world and runs its one loop on the viewer's `preFrame`.
 *
 * - Bodies and colliders come from {@link RapierBodyComponent} and {@link RapierColliderComponent} (through the
 *   EntityComponentPlugin, saved in the scene with their objects), or from code: {@link bind} an object to a body made
 *   with {@link physics}. Both feed the same binding list.
 * - The components are data: they register when the EntityComponentPlugin starts (plays) and unregister when it stops,
 *   which restores the objects' poses from before the start. No component runs per frame.
 * - The loop steps a fixed-rate world on the viewer's frame time, moves only the objects of awake bodies
 *   (interpolated, `matrix` written directly, no per-object `setDirty`), and marks the viewer dirty and resets the
 *   shadows once, only when something moved: a resting scene stops redrawing and converges.
 * - The clock follows threepipe's converge-mode recording (CanvasRecorderPlugin): one video frame of time per recorded
 *   frame and none while a frame converges, so recordings are smooth and repeatable. Override with {@link clock}.
 *
 * ```ts
 * import RAPIER from '@dimforge/rapier3d-compat'
 * await RAPIER.init()
 * const physics = viewer.addPluginSync(new RapierPhysicsPlugin(RAPIER))
 * ecp.addComponent(mesh, RapierBodyComponent)
 * ```
 */
@uiFolderContainer('Rapier Physics')
export class RapierPhysicsPlugin extends AViewerPluginSync {
    public static readonly PluginType = 'RapierPhysicsPlugin'
    dependencies = [EntityComponentPlugin]

    @serialize()
    @uiToggle('Enabled')
        enabled = true

    /** Steps the world (paused while false; the components still register). */
    @serialize()
    @onChange(RapierPhysicsPlugin.prototype._applySettings)
    @uiToggle('Running')
        running = true

    @serialize()
    @onChange(RapierPhysicsPlugin.prototype._applySettings)
    @uiVector('Gravity', undefined, 0.01, (t: RapierPhysicsPlugin) => ({onChange: () => t._applySettings()}))
        gravity = new Vector3(0, -9.81, 0)

    /** Fixed steps per second. */
    @serialize()
    @onChange(RapierPhysicsPlugin.prototype._applySettings)
    @uiSlider('Step rate (Hz)', [30, 480], 1)
        stepRate = RapierPhysics.DEFAULT_STEP_RATE

    @serialize()
    @onChange(RapierPhysicsPlugin.prototype._applySettings)
    @uiNumber('Max steps per frame')
        maxStepsPerFrame = RapierPhysics.MAX_STEPS_PER_FRAME

    /** See {@link RapierPhysics.budget}. */
    @serialize()
    @onChange(RapierPhysicsPlugin.prototype._applySettings)
    @uiToggle('Frame budget')
        budget = false

    /** Lines along every collider. */
    @serialize()
    @onChange(RapierPhysicsPlugin.prototype._applySettings)
    @uiToggle('Debug view')
        debug = false

    @uiButton('Step once (while paused)')
        stepOnce = () => {
            this.physics?.stepOnce()
        }

    /** Awake bound bodies in the last frame. */
    @uiMonitor('Awake bodies')
        awake = 0

    /**
     * The frame's time step (s) from the viewer's delta time (s). Null (default): the delta time, or in a converge-mode
     * recording the recorder's frame time once a frame converged and 0 before.
     */
    clock: ((deltaTime: number) => number) | null = null

    /** The world. Null until a Rapier module is given (constructor or {@link init}). */
    physics: RapierPhysics | null = null
    private _debugView: RapierDebugView | null = null
    private readonly _options: RapierPhysicsOptions

    /**
     * @param rapier - the Rapier module, already initialised (`await RAPIER.init()` for the `-compat` builds), or
     * nothing and {@link init} later. Any build works (standard or deterministic); there is no second copy.
     * @param options - for the world; gravity, step rate, the step cap and the budget are the plugin's (serialized)
     * settings.
     */
    constructor(rapier?: RapierModule, options: RapierPhysicsOptions = {}) {
        super()
        this._options = options
        if (options.gravity) this.gravity.set(options.gravity.x, options.gravity.y, options.gravity.z)
        if (options.stepRate) this.stepRate = options.stepRate
        if (options.maxStepsPerFrame) this.maxStepsPerFrame = options.maxStepsPerFrame
        if (options.budget !== undefined) this.budget = options.budget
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
        this._applySettings()
        // components that started before the world existed
        for (const c of this._bodyComps) this._createBody(c)
        for (const c of this._colliderComps) if (!c.collider && !this._bodyOf(c)) this._createFixedCollider(c)
        return this.physics
    }

    private _clock = (dt: number) => {
        if (this.clock) return this.clock(dt)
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

    private _preFrame = (e: {deltaTime: number}) => {
        const viewer = this._viewer, p = this.physics
        if (!viewer || !p || this.isDisabled()) return
        // an exception in a preFrame listener stops the viewer's frames for good (threepipe has no try/finally around
        // the dispatch): report it once and go on
        try {
            this._flushRemovals()
            const moved = p.update((e.deltaTime || 0) / 1000)
            this.awake = p.awakeBound
            if (moved || this._needsRedraw) {
                this._needsRedraw = false
                // threepipe renders shadow maps on demand: moved bodies need a shadow refresh
                viewer.renderManager.resetShadows()
                viewer.setDirty(this)
            }
        } catch (err) {
            // each distinct error once (only the first one ever was reported: a later, different failure went unseen)
            const key = err instanceof Error ? err.message : String(err)
            if (!this._errorsReported.has(key)) {
                this._errorsReported.add(key)
                console.error('RapierPhysicsPlugin: the physics frame failed', err)
            }
        }
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        // before the components' update (EntityComponentPlugin runs at order 1): they see this frame's poses
        this._offPreFrame = viewer.on('preFrame', {order: -1, callback: this._preFrame})
        const ecp = viewer.getPlugin(EntityComponentPlugin)
        if (!ecp) console.error('RapierPhysicsPlugin: EntityComponentPlugin is required')
        for (const t of [RapierBodyComponent, RapierColliderComponent]) if (ecp && !ecp.hasComponentType(t)) ecp.addComponentType(t)
        ecp?.addEventListener('unregisterComponent', this._onUnregister)
        this._applySettings()
    }

    /**
     * A body component removed while its collider components play on: they go on the next body above, or become fixed
     * colliders. (At a stop the colliders stop too, and nothing is left to do.)
     */
    private _onUnregister = (e: {component: unknown, object?: Object3D}) => {
        if (!(e.component instanceof RapierBodyComponent) || !this.physics) return
        // the bounds colliders and fallback at or above the object, up to the nearest body: the removed body's meshes are
        // theirs again
        const rebuild = this._boundsUsersFrom(e.object ?? null)
        for (const c of this._colliderComps) {
            if (c.collider) continue
            const body = this._bodyOf(c)
            const r = body && this._records.get(body)
            if (r) rebuild.add(r)
            else if (!body) this._createFixedCollider(c)
        }
        for (const r of rebuild) this._buildColliders(r)
    }

    onRemove(viewer: ThreeViewer) {
        this._offPreFrame?.()
        this._offPreFrame = undefined
        const ecp = viewer.getPlugin(EntityComponentPlugin)
        ecp?.removeEventListener('unregisterComponent', this._onUnregister)
        // unregisters the components: their bodies go, the objects get their poses back
        for (const t of [RapierColliderComponent, RapierBodyComponent]) if (ecp?.hasComponentType(t)) ecp.removeComponentType(t)
        this._flushRemovals()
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

    // ---------- components ----------

    private readonly _bodyComps = new Set<RapierBodyComponent>()
    private readonly _colliderComps = new Set<RapierColliderComponent>()
    private readonly _records = new Map<RapierBodyComponent, BodyRecord>()
    private readonly _saved = new Map<Object3D, SavedPose>()
    /** Collider handle -> the object whose component made it, for impacts and collisions. */
    private readonly _colliderObjects = new Map<number, IObject3D>()

    /** The object whose component made the collider (from an impact or collision event), or null. */
    objectOfCollider(collider: RAPIER.Collider) {
        return this._colliderObjects.get(collider.handle) ?? null
    }

    /** The object a component body drives, or null. */
    objectOfBody(body: RAPIER.RigidBody) {
        for (const r of this._records.values()) if (r.body === body) return r.comp.object
        return null
    }

    /** The nearest body component on the collider's object or a parent. */
    private _bodyOf(c: RapierColliderComponent) {
        return EntityComponentPlugin.GetComponentInParent(c.object, RapierBodyComponent) as RapierBodyComponent | null
    }

    /**
     * The first component of a play (none playing before): the fixed-step clock starts over. Carried over from the last
     * play, and grown by the frames while stopped, the time left over made a play after a stop step on other frames than
     * the first, and not replay its poses for the same frame times (5 ms frames at 1/120 s steps). Bodies made through
     * the code API go on as they were; only when their next step lands moves.
     */
    private _playStarts() {
        if (!this._bodyComps.size && !this._colliderComps.size) this.physics?.resetStepClock()
    }

    /** Called by {@link RapierBodyComponent.start}. */
    addBodyComponent(c: RapierBodyComponent) {
        if (this._bodyComps.has(c)) return
        this._playStarts()
        this._bodyComps.add(c)
        const o = c.object
        if (!this._saved.has(o)) this._saved.set(o, {position: o.position.clone(), quaternion: o.quaternion.clone(), scale: o.scale.clone()})
        if (this.physics) this._createBody(c)
    }

    /** Called by {@link RapierBodyComponent.stop}: removes the body and restores the object's pose. */
    removeBodyComponent(c: RapierBodyComponent) {
        if (!this._bodyComps.delete(c)) return
        this._removeBody(c)
        const o = c.object
        const saved = this._saved.get(o)
        if (saved) {
            this._saved.delete(o)
            o.position.copy(saved.position)
            o.quaternion.copy(saved.quaternion)
            o.scale.copy(saved.scale)
            o.updateMatrix()
            o.updateMatrixWorld(true)
            // once per object at stop (not per frame): the transform UI and anything listening see the restored pose
            o.setDirty?.({change: 'transform', source: RapierPhysicsPlugin.PluginType})
        }
        this._needsRedraw = true
    }

    /** Rebuilds the body after a change of its component's state. */
    refreshBody(c: RapierBodyComponent, key?: string) {
        const r = this._records.get(c)
        if (!r) return
        const b = r.body
        // takes effect at the next start: rebuilding a playing body would only put it back to sleep
        if (key === 'startAsleep') return
        if (key === 'linearDamping') b.setLinearDamping(c.linearDamping)
        else if (key === 'angularDamping') b.setAngularDamping(c.angularDamping)
        else if (key === 'ccd') b.enableCcd(c.ccd)
        else if (key === 'mass' && this._bodyType(c) === r.type) {
            // on the same body: its colliders' masses to the new total (or their density's), its motion as it was
            r.mass = this._bodyMass(c)
            this._buildColliders(r)
        } else {
            // rebuilt (Rapier has no setter for canSleep or the type on a live body), moving on as it was: rebuilt as at the
            // start, a moving body stopped and one placed asleep (startAsleep) slept again in mid-flight
            if (key === 'canSleep' && !c.canSleep) b.wakeUp()
            const live: LiveState = {position: v3of(b.translation()), quaternion: q4of(b.rotation()), linvel: v3of(b.linvel()), angvel: v3of(b.angvel()), sleeping: b.isSleeping()}
            this._removeBody(c)
            this._createBody(c, live)
        }
        this._needsRedraw = true
    }

    /** Called by {@link RapierColliderComponent.start}. */
    addColliderComponent(c: RapierColliderComponent) {
        if (this._colliderComps.has(c)) return
        this._playStarts()
        this._colliderComps.add(c)
        if (!this.physics) return
        const body = this._bodyOf(c)
        if (!body) this._createFixedCollider(c)
        else {
            // a body that already plays gets its colliders rebuilt; one not started yet collects this one when it starts
            const r = this._records.get(body)
            if (r) this._buildColliders(r)
        }
    }

    /** Called by {@link RapierColliderComponent.stop}. */
    removeColliderComponent(c: RapierColliderComponent) {
        if (!this._colliderComps.delete(c)) return
        const r = this._recordOfCollider(c)
        if (r) this._buildColliders(r)
        else this._removeCollider(c)
    }

    /** Rebuilds the collider after a change of its component's state. */
    refreshCollider(c: RapierColliderComponent) {
        if (!this._colliderComps.has(c) || !this.physics) return
        const r = this._recordOfCollider(c)
        if (r) this._buildColliders(r)
        else {
            this._removeCollider(c)
            if (!this._bodyOf(c)) this._createFixedCollider(c)
        }
    }

    private _recordOfCollider(c: RapierColliderComponent) {
        const body = this._bodyOf(c)
        return body ? this._records.get(body) ?? null : null
    }

    private _colliderOptions(c: RapierColliderComponent): ColliderOptions {
        return {
            friction: c.friction, restitution: c.restitution, density: c.density, sensor: c.sensor,
            membership: c.collisionMembership, filter: c.collisionFilter,
            impactThreshold: c.impactThreshold >= 0 ? c.impactThreshold : undefined,
        }
    }

    /** A collider component's description: its object's geometry, or a box around its meshes. */
    private _colliderDesc(c: RapierColliderComponent, frame: Frame | null, dynamic: boolean) {
        const R = this.physics!.R
        const o = c.object
        const desc = objectColliderDesc(R, o, c.shape, frame, {dynamic})
        if (desc) return desc
        const pose = worldPose(o)
        const box = boundsColliderDesc(R, o, pose, this._nestedBody)
        return box ? placeColliderDesc(box, pose.position, pose.quaternion, frame) : null
    }

    private _createFixedCollider(c: RapierColliderComponent) {
        const p = this.physics
        if (!p) return
        const desc = this._colliderDesc(c, null, false)
        if (!desc) {
            console.warn('RapierColliderComponent: no geometry to make a collider from', c.object)
            return
        }
        this._flushRemovals()
        c.collider = p.addCollider(desc, this._colliderOptions(c))
        this._fixedSeq.set(c.collider, ++this._seq)
        this._colliderObjects.set(c.collider.handle, c.object)
        this._needsRedraw = true
    }

    private _removeCollider(c: RapierColliderComponent) {
        const col = c.collider
        if (!col) return
        this._colliderObjects.delete(col.handle)
        c.collider = null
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
    private _bodyType(c: RapierBodyComponent): BodyType {
        return c.type === 'dynamic' && c.object.userData?.physicsMass === 0 && c.mass <= 0 ? 'fixed' : c.type
    }

    /** A body component's total mass (0: from the colliders' density and volume). */
    private _bodyMass(c: RapierBodyComponent) {
        const userMass = c.object.userData?.physicsMass
        return c.mass > 0 ? c.mass : typeof userMass === 'number' && userMass > 0 ? userMass : 0
    }

    /**
     * Creates the body of a component: as at the start of a play (from its object's pose, at rest, asleep with
     * `startAsleep`), or rebuilt mid-play from the body it replaces (`live`: its pose, velocities and sleep).
     */
    private _createBody(c: RapierBodyComponent, live?: LiveState) {
        const p = this.physics
        if (!p || this._records.has(c)) return
        const o = c.object
        const type = this._bodyType(c)
        const pose = live ?? worldPose(o)
        const placedAsleep = !live && c.startAsleep && type === 'dynamic' && c.canSleep
        this._flushRemovals()
        const body = p.createBody({
            type, position: pose.position, rotation: pose.quaternion, ccd: c.ccd, linearDamping: c.linearDamping,
            angularDamping: c.angularDamping, canSleep: c.canSleep, sleeping: placedAsleep,
        })
        const r: BodyRecord = {comp: c, body, type, mass: this._bodyMass(c), colliders: [], seq: ++this._seq, fallback: false}
        this._records.set(c, r)
        c.body = body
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
        this._needsRedraw = true
    }

    /** Leaves out of a bounds collider the subtrees of objects with their own body (their meshes are that body's). */
    private readonly _nestedBody = (x: Object3D) => !!EntityComponentPlugin.GetComponent(x as IObject3D, RapierBodyComponent)

    /**
     * After a body was added or removed below `object`: the colliders made from bounds of meshes ({@link _nestedBody})
     * at or above it, up to the nearest body, cover other meshes now. Bodies above the nearest one already leave its
     * subtree out. Returns the bodies to rebuild (a bounds collider component on a body, a body's fallback); fixed
     * bounds collider components are remade here.
     */
    private _boundsUsersFrom(object: Object3D | null) {
        const rebuild = new Set<BodyRecord>()
        for (let a = object; a; a = a.parent) {
            if (!(a as Object3D & {geometry?: BufferGeometry}).geometry?.isBufferGeometry) {
                for (const c of this._colliderComps) {
                    if (c.object !== a || !c.collider) continue
                    const body = this._bodyOf(c), r = body && this._records.get(body)
                    if (r) rebuild.add(r)
                    else if (!body) { this._removeCollider(c); this._createFixedCollider(c) }
                }
            }
            const bc = EntityComponentPlugin.GetComponent(a as IObject3D, RapierBodyComponent) as RapierBodyComponent | null
            if (bc) {
                const r = this._records.get(bc)
                if (r?.fallback) rebuild.add(r)
                break
            }
        }
        return rebuild
    }

    private _removeBody(c: RapierBodyComponent) {
        const r = this._records.get(c)
        if (!r) return
        this._records.delete(c)
        for (const col of r.colliders) this._colliderObjects.delete(col.handle)
        for (const cc of this._colliderComps) if (cc.collider && r.colliders.includes(cc.collider)) cc.collider = null
        c.body = null
        // the object is free now (its pose can be restored); the body goes in _flushRemovals
        this.physics?.unbind(c.object)
        this._pendingRemovals.push({seq: r.seq, body: r.body, colliders: r.colliders.slice()})
        r.colliders.length = 0
        this._needsRedraw = true
    }

    /**
     * (Re)creates a body's colliders: its started collider components (on its object and below, down to another body),
     * or one 'auto' collider from its object when there are none. Then the total mass, when one is set.
     */
    private _buildColliders(r: BodyRecord) {
        const p = this.physics!
        // a collider component that was a fixed collider until this body came above it
        for (const c of this._colliderComps) if (c.collider && this._fixedSeq.has(c.collider) && this._bodyOf(c) === r.comp) this._removeCollider(c)
        // or that was on a body above until this body came between them: that body is rebuilt without it, below
        const previous = new Set<BodyRecord>()
        for (const c of this._colliderComps) {
            if (!c.collider || this._bodyOf(c) !== r.comp || r.colliders.includes(c.collider)) continue
            for (const other of this._records.values()) if (other !== r && other.colliders.includes(c.collider)) previous.add(other)
        }
        this._flushRemovals()
        for (const col of r.colliders) {
            this._colliderObjects.delete(col.handle)
            p.removeCollider(col, true)
        }
        r.colliders.length = 0
        const o = r.comp.object
        const frame = worldPose(o)
        const dynamic = r.type === 'dynamic'
        for (const c of this._colliderComps) {
            if (this._bodyOf(c) !== r.comp) continue
            const desc = this._colliderDesc(c, frame, dynamic)
            c.collider = desc ? p.addCollider(desc, this._colliderOptions(c), r.body) : null
            if (!c.collider) {
                console.warn('RapierColliderComponent: no geometry to make a collider from', c.object)
                continue
            }
            r.colliders.push(c.collider)
            this._colliderObjects.set(c.collider.handle, c.object)
        }
        r.fallback = !r.colliders.length
        if (r.fallback) {
            // the meshes this body owns: a child with a body of its own makes that body's collider
            const desc = objectColliderDesc(p.R, o, 'auto', frame, {dynamic}) ?? boundsColliderDesc(p.R, o, frame, this._nestedBody)
            if (desc) {
                const col = p.addCollider(desc, {}, r.body)
                r.colliders.push(col)
                this._colliderObjects.set(col.handle, o)
            } else console.warn('RapierBodyComponent: no geometry to make a collider from', o)
        }
        if (r.mass > 0 && dynamic) {
            // scale the colliders' masses (from density and volume) to the total
            let total = 0
            for (const col of r.colliders) total += col.mass()
            if (total > 0) for (const col of r.colliders) col.setMass(col.mass() * r.mass / total)
            else if (r.colliders.length) for (const col of r.colliders) col.setMass(r.mass / r.colliders.length)
        }
        // Rapier updates a body's mass from changed colliders in the next step; now, so `body.mass()` is right at once
        r.body.recomputeMassPropertiesFromColliders()
        this._needsRedraw = true
        for (const other of previous) this._buildColliders(other)
    }

    /** Started body components and their Rapier bodies. */
    get bodyComponents(): ReadonlySet<RapierBodyComponent> { return this._bodyComps }
}
