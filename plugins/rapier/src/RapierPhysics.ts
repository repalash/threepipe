import {Matrix4, Object3D, Quaternion, Vector3} from 'three'
import type {RAPIER, RapierModule} from './types'
import {ALL_GROUPS, BodyOptions, BodyType, CollisionEvent, ColliderOptions, collisionGroups, Impact, Q4, ROLLING_DAMPING, V3} from './types'
import type {RapierDebugView} from './RapierDebugView'
import {boundsColliderDesc, ColliderShape, objectColliderDesc, worldPose} from './colliders'

/**
 * What a body can drive: a three.js `Object3D`, or anything posed like one (an instance slot of a pool).
 */
export interface Bindable {
    position: Vector3
    quaternion: Quaternion
    updateMatrix(): void
    /**
     * The three.js parent. Bodies live in world space; an object under a transformed parent gets its local pose through
     * the parent's inverse world matrix, taken when it is bound (call {@link RapierPhysics.refreshParent} if the parent
     * moves). An object under another bound or driven object (a body on a body) follows its parent by itself: its
     * parent's matrix is read again each time it is written, after the parent's. Rotation, translation and uniform scale
     * are supported in the parent.
     */
    parent?: {matrixWorld: Matrix4, updateWorldMatrix?: (updateParents: boolean, updateChildren: boolean) => void} | null
}

/** An object following a body. */
export interface PhysicsBinding {
    readonly object: Bindable
    readonly body: RAPIER.RigidBody
    /**
     * The body's world pose before the last fixed step of the frame (the start of the interpolation), or the pose it
     * sleeps in. The current pose is the body's. With {@link RapierPhysics.storePosesEveryStep}: before every step, so
     * in a `beforeStep` hook it is the state the last step left (a recorder reads it without a call into Rapier).
     */
    readonly prevPos: Vector3
    readonly prevRot: Quaternion
    /** Interpolate between the last two steps (default true); off: the object jumps to each step's pose. */
    interpolate: boolean
    /** @internal drawn as awake in the last sync (a body that just fell asleep still needs its final pose once) */
    _awake: boolean
    /** @internal a fixed body never moves: written when bound or snapped only */
    _fixed: boolean
    /** @internal prevPos/prevRot hold the pose the body sleeps in: not read again until it wakes or is snapped */
    _rest: boolean
    /** @internal the parent's inverse world matrix, null when the parent is the identity */
    _parentInv: Matrix4 | null
    /** @internal */
    _parentRotInv: Quaternion | null
    /** @internal ancestors up to the root, for writing parents before children */
    _depth: number
    /** @internal an ancestor is bound or driven: the parent's matrix is read again at every write */
    _follow: boolean
    /** @internal the parent's world matrix as last read, for a resting follower (see RapierPhysics._parentMoved) */
    _parentMatrix?: Matrix4
}

export interface RapierPhysicsOptions {
    /** Default (0, -9.81, 0). */
    gravity?: V3
    /** Fixed steps per second (default 120). */
    stepRate?: number
    /** Most fixed steps in one frame (default 12), see {@link RapierPhysics.maxStepsPerFrame}. */
    maxStepsPerFrame?: number
    /** Limit the steps of a frame by their measured cost (default false), see {@link RapierPhysics.budget}. */
    budget?: boolean
    /** Rapier's solver iterations (Rapier's default 4). */
    solverIterations?: number
    /** Most CCD substeps per step (Rapier's default 1). */
    maxCcdSubsteps?: number
    /** Store the bound bodies' poses before every step (default false), see {@link RapierPhysics.storePosesEveryStep}. */
    storePosesEveryStep?: boolean
    /** Compute each impact's contact point and normal (default true), see {@link RapierPhysics.impactContacts}. */
    impactContacts?: boolean
}

/** The result of {@link RapierPhysics.advance}: the same object every call (no allocation per frame). */
export interface AdvanceResult {
    /** Fixed steps done. */
    steps: number
    /** The fraction of a step left over (0..1), to interpolate the drawn poses between the last two steps. */
    alpha: number
}

const identity = new Matrix4()
const isIdentity = (m: Matrix4) => {
    const a = m.elements, b = identity.elements
    for (let i = 0; i < 16; i++) if (a[i] !== b[i]) return false
    return true
}

/**
 * A Rapier world stepped at a fixed rate, with three.js objects following its bodies.
 *
 * - The world steps at a fixed rate (120 Hz by default) from the frame time: {@link update} once a frame, or
 *   {@link advance} / {@link step} to drive it yourself. The same steps from the same state give the same result;
 *   across machines only with Rapier's deterministic build.
 * - Bound objects ({@link bind}) are drawn between the last two steps (interpolated), so motion is smooth at any frame
 *   rate. A sleeping body is skipped (one `isSleeping()` wasm call), a body that falls asleep gets its final pose once,
 *   and a fixed one is never visited. The loop writes `position`, `quaternion` and `matrix` (`updateMatrix()`),
 *   allocates nothing, and reports through {@link moved} whether anything moved: redraw only then, so a resting scene
 *   stops redrawing.
 * - {@link clock}: the frame's time step can come from a recording (a zero-time frame changes nothing).
 * - Impacts ({@link onImpact}) with point, normal and impulse, and contact start/stop ({@link onCollision}).
 *
 * No threepipe import: it works with any three.js scene. `@threepipe/rapier/plugin` wraps it for threepipe.
 *
 * ```ts
 * import RAPIER from '@dimforge/rapier3d-compat'
 * const physics = await RapierPhysics.create(RAPIER)
 * physics.addFixedBox({x: 10, y: 0.5, z: 10}, {x: 0, y: -0.5, z: 0})
 * const {body} = physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {position: {x: 0, y: 4, z: 0}})
 * physics.bind(mesh, body)
 * renderer.setAnimationLoop(() => {
 *     if (physics.update(clock.getDelta())) renderer.render(scene, camera)
 * })
 * ```
 */
export class RapierPhysics {
    static readonly DEFAULT_STEP_RATE = 120
    /**
     * Default most fixed steps per frame, so a slow frame can't start a death spiral: 100 ms at 120 Hz (10 fps). It has to
     * stay well above one frame at 30 fps (4 steps): at exactly 4, a 30 fps frame (33.3 ms plus timer noise) sat on the
     * cap, which dropped the remainder carried from the frame before, so frames drew 3 then 4 or 5 steps of motion (a
     * car jumped ~10 cm forward and back on alternate frames). At 8 (66.7 ms) a frame below 15 fps lost its excess time
     * and the world hitched at speed. A step costs 0.3-1 ms for a typical scene, so 12 still fit when the GPU is what
     * makes the frame slow. (Measured in the wreck-arena game this was ported from.)
     */
    static readonly MAX_STEPS_PER_FRAME = 12
    /** The frame budget's floor (ms), see {@link budget}. */
    static readonly FRAME_BUDGET_MS = 8
    /** The frame budget's share of the frame time, see {@link budget}. */
    static readonly FRAME_BUDGET_SHARE = 0.5
    /**
     * rapier.js 0.21's `World.step` wraps the pieces torn soft bodies split off after every step
     * (`World.mapNewSoftBodies`): a wasm-to-JS callback per body and per collider of the world, then a wasm `contains`
     * per wrapper. That is O(every body and collider) per step and allocates, even in a world with no soft bodies (in
     * the wreck-arena game, 170 of 307 MB allocated in 3 s after a wall of boxes broke, the garbage behind its GC
     * pauses). While the world has no soft bodies, nothing needs mapping: everything created through the API is wrapped
     * at creation and removals unmap themselves. So {@link step} runs the pipeline with World.step's arguments and maps
     * only when a soft body exists. Set false to always call `World.step` (a Rapier version whose World.step differs).
     */
    static SKIP_SOFT_BODY_MAPPING = true

    /**
     * Initialises the Rapier module (the `-compat` builds load their WebAssembly in `init()`) and creates the world.
     * @param R - the Rapier module: `@dimforge/rapier3d-compat`, or the deterministic build.
     */
    static async create(R: RapierModule, options?: RapierPhysicsOptions): Promise<RapierPhysics> {
        await (R as {init?: () => Promise<void>}).init?.()
        return new RapierPhysics(R, options)
    }

    readonly world: RAPIER.World
    private readonly _events: RAPIER.EventQueue
    private readonly _directStep: boolean
    private _dt: number
    private _accumulator = 0
    /** Placed bodies to put back to sleep after the step that creates their first contacts (which wakes them). */
    private _resleep: RAPIER.RigidBody[] = []

    /** Fixed steps done since the world was created. */
    steps = 0
    /** Steps the world while true; {@link update} does nothing while false (see {@link stepOnce}). */
    running = true
    /**
     * Most fixed steps per frame: a frame slower than this many steps drops the extra time once (the world goes slow
     * motion for that frame), see {@link MAX_STEPS_PER_FRAME}.
     */
    maxStepsPerFrame: number
    /**
     * Limit a frame's steps by their measured cost, so expensive steps (a pile of debris awake) make the world run slower
     * than real time for a moment instead of the spiral where a slow frame makes the next one take more steps, which
     * makes it slower still. The budget is FRAME_BUDGET_SHARE of the frame's own time, at least FRAME_BUDGET_MS: a fixed
     * budget was wrong where the GPU makes frames slow (60 ms frames, 4 ms steps: a fixed 8 ms allowed 2 steps a frame,
     * and the world ran at 0.28x). With the share, while a step costs under half its world time the world keeps real
     * time at any frame rate; above it the physics takes half of each frame and the frame time stays under twice the
     * render time. A frame may always take a 60 fps frame's worth of steps. The step sequence is unchanged (the same
     * steps, later), but a recording that must keep real time should leave it off.
     */
    budget: boolean
    /** Smoothed cost of one fixed step (ms), from the frames' measured stepping time (for the budget and stats). */
    stepCost = 0.5
    /**
     * Store the bound bodies' poses ({@link PhysicsBinding.prevPos}) before every fixed step, not only before a frame's
     * last one (the only one the drawn pose is between). On, a `beforeStep` hook reads each binding's pose after the
     * step just done from `prevPos`/`prevRot` without a call into Rapier: a replay recorder sampling the bodies every
     * few steps. It costs a pose read per awake bound body per step instead of per frame.
     */
    storePosesEveryStep: boolean
    /**
     * Compute each impact's {@link Impact.point} and {@link Impact.normal} (default true): one `world.contactPair` query
     * per event, a wasm-to-JS callback per contact manifold of the pair (a triangle mesh pair has one per triangle). Off,
     * both are left at zero: for listeners that read only the forces and colliders, or query the pair themselves.
     */
    impactContacts: boolean

    /** Wall time of the last fixed step (ms). */
    lastStepMs = 0
    /** Wall time of all fixed steps so far (ms). */
    stepTime = 0
    /** Steps the last {@link update} did, and their wall time with the hooks and events (ms). */
    lastSteps = 0
    lastFrameStepMs = 0
    /**
     * The most steps the last stepping {@link update} allowed ({@link maxStepsPerFrame}, or fewer under the
     * {@link budget}), and its budget (ms; Infinity without one): for a frame-time graph.
     */
    lastCap = RapierPhysics.MAX_STEPS_PER_FRAME
    lastBudgetMs = Infinity

    /**
     * The frame's clock: this frame's time step (s) from the given delta time (s). Null: the delta time as given. A
     * recording sets it (in threepipe's converge mode: one video frame per captured frame, and 0 while a frame
     * converges), so a frame with no time in it changes nothing (a redraw would restart the accumulation).
     */
    clock: ((deltaTime: number) => number) | null = null
    /** This frame's time step (s), from the clock. */
    frameDelta = 0
    /**
     * The time the drawn world advanced in the last frame (s): the frame time, except a frame slower than the step cap
     * or the budget, where the world goes slow motion. Whatever moves with the physics (a chase camera, particles)
     * should advance by this, not by the frame time.
     */
    frameTime = 0
    /** The interpolation fraction of the last frame (0..1). */
    alpha = 0
    /** Whether the last {@link update} moved any bound object: redraw when true. */
    moved = false

    /** Called before each fixed step, after the bindings stored their previous poses. */
    readonly beforeStep: (() => void)[] = []
    /** Called after each fixed step, after the impact and collision listeners. */
    readonly afterStep: (() => void)[] = []
    /**
     * Contact filters: Rapier's `filterContactPair` physics hook. During each step Rapier asks about every pair of
     * colliders whose bounds overlap where at least one collider has `ActiveHooks.FILTER_CONTACT_PAIRS` in its active
     * hooks (`collider.setActiveHooks`); a pair is solved only if every filter returns true, else it has no contacts this
     * step (no impulse, no events; Rapier's CCD skips it too). The handles are the colliders' and their bodies' (null
     * for a collider without a body). The filters run inside the world step: they must not call into the world or any of
     * its bodies and colliders (rapier.js throws on the re-entrant borrow), so decide from state prepared before the
     * step (a `beforeStep` hook). The hooks are passed to every step (rapier.js fails on a collider with active hooks
     * in a step without them), and with no filter every pair is kept.
     */
    readonly contactFilters: ((collider1: number, collider2: number, body1: number | null, body2: number | null) => boolean)[] = []
    private readonly _hooks: RAPIER.PhysicsHooks = {
        filterContactPair: (c1, c2, b1, b2) => {
            for (const f of this.contactFilters) if (!f(c1, c2, b1, b2)) return null
            return this.R.SolverFlags.COMPUTE_IMPULSE
        },
        filterIntersectionPair: () => true,
    }
    private readonly _impactListeners: ((impact: Impact) => void)[] = []
    private readonly _collisionListeners: ((e: CollisionEvent) => void)[] = []

    /** The debug line view to update after frames that moved something ({@link RapierDebugView}). */
    debugView: RapierDebugView | null = null

    /**
     * Use {@link RapierPhysics.create}, or initialise the module first (`await RAPIER.init()` for the `-compat` builds).
     */
    constructor(readonly R: RapierModule, options: RapierPhysicsOptions = {}) {
        const g = options.gravity ?? {x: 0, y: -9.81, z: 0}
        this.world = new R.World({x: g.x, y: g.y, z: g.z})
        this._dt = 1 / (options.stepRate ?? RapierPhysics.DEFAULT_STEP_RATE)
        this.world.timestep = this._dt
        if (options.solverIterations !== undefined) this.world.numSolverIterations = options.solverIterations
        if (options.maxCcdSubsteps !== undefined) this.world.maxCcdSubsteps = options.maxCcdSubsteps
        this.maxStepsPerFrame = options.maxStepsPerFrame ?? RapierPhysics.MAX_STEPS_PER_FRAME
        this.budget = options.budget ?? false
        this.storePosesEveryStep = options.storePosesEveryStep ?? false
        this.impactContacts = options.impactContacts ?? true
        // autoDrain: the queue is cleared at the start of each step, so events nobody reads don't pile up
        this._events = new R.EventQueue(true)
        const w = this.world as any
        // the direct step (see SKIP_SOFT_BODY_MAPPING) calls rapier.js internals: only on the minor it was written
        // against; another version gets the public World.step, and a warning
        const version = typeof (R as {version?: () => string}).version === 'function' ? R.version() : ''
        const tested = version.startsWith(RapierPhysics.TESTED_RAPIER)
        if (version && !tested) console.warn(`RapierPhysics: Rapier ${version} is untested (written for ${RapierPhysics.TESTED_RAPIER}x); using its public World.step`)
        // the step's 13 arguments as 0.21.0 has them: a patch release that changes them takes the public World.step
        this._directStep = tested && w.physicsPipeline?.step?.length === 13 && !!(w.softBodies && typeof w.mapNewSoftBodies === 'function')
    }

    /** The rapier.js minor this package is written and tested against (its internals are used on it only). */
    static readonly TESTED_RAPIER = '0.21.'

    // ---------- clock and stepping ----------

    /** Fixed steps per second. */
    get stepRate() { return 1 / this._dt }
    set stepRate(v: number) {
        if (!(v > 0)) return
        this._dt = 1 / v
        this.world.timestep = this._dt
    }
    /** The fixed step (s). */
    get dt() { return this._dt }
    /** Steps in a 60 fps frame: what a frame may always take under the budget. */
    get minSteps() { return Math.ceil(1 / 60 / this._dt - 1e-9) }

    get gravity(): V3 { return this.world.gravity }
    set gravity(g: V3) {
        this.world.gravity = {x: g.x, y: g.y, z: g.z}
        this.wakeAll()
    }

    private _worldStep() {
        const hooks = this._hooks
        if (this._directStep && RapierPhysics.SKIP_SOFT_BODY_MAPPING) {
            const w = this.world as any
            w.physicsPipeline.step(w.gravity, w.integrationParameters, w.islands, w.broadPhase, w.narrowPhase, w.bodies,
                w.colliders, w.softBodies, w.impulseJoints, w.multibodyJoints, w.ccdSolver, this._events, hooks)
            if (w.softBodies.len() > 0) w.mapNewSoftBodies()
        } else this.world.step(this._events, hooks)
    }

    /**
     * One fixed step: the bindings' previous poses, the beforeStep hooks, the step, the events, the afterStep hooks.
     * @param storePoses - store the bound bodies' poses before the step, the start of the interpolation (default true;
     * {@link advance} stores them only before the frame's last step, the only one the drawn pose is between, unless
     * {@link storePosesEveryStep})
     */
    step(storePoses = true) {
        if (storePoses || this.storePosesEveryStep) this._storePoses()
        for (const f of this.beforeStep) this._guard('beforeStep', f)
        const t0 = performance.now()
        this._worldStep()
        this.lastStepMs = performance.now() - t0
        this.stepTime += this.lastStepMs
        this.steps++
        if (this._resleep.length) {
            for (const b of this._resleep) if (b.isValid()) this._sleep(b)
            this._resleep.length = 0
        }
        if (this._impactListeners.length) this._events.drainContactForceEvents(this._onForceEvent)
        if (this._collisionListeners.length) this._events.drainCollisionEvents(this._onCollisionEvent)
        for (const f of this.afterStep) this._guard('afterStep', f)
    }

    /**
     * Calls a hook or listener: one that throws is reported (each distinct error once) and the step goes on, so it can't
     * stop the world or the other listeners. An error inside Rapier's own step is not caught: it reaches the caller.
     */
    private _guard<A>(where: string, f: (arg: A) => void, arg?: A) {
        try {
            f(arg as A)
        } catch (e) {
            const key = where + ':' + (e instanceof Error ? e.message : String(e))
            if (this._reported.has(key)) return
            this._reported.add(key)
            console.error(`RapierPhysics: a ${where} listener threw (reported once per error)`, e)
        }
    }
    private readonly _reported = new Set<string>()

    private readonly _advance: AdvanceResult = {steps: 0, alpha: 0}

    /**
     * Starts the fixed-step clock over: the time carried over to the next {@link advance} (less than a step) is dropped,
     * so a scene played again from the same state steps on the same frames for the same frame times. The bodies keep
     * their state; only when the next step lands moves (by less than a step).
     */
    resetStepClock() {
        this._accumulator = 0
    }

    /**
     * Advances the world by `dt` (s) in fixed steps. Returns the steps done and the fraction of a step left over, for
     * interpolating the drawn poses between the last two steps (the same object every call). `maxSteps` caps this call's
     * steps (at most {@link maxStepsPerFrame}). Does not move the bound objects: {@link update} does.
     */
    advance(dt: number, maxSteps = this.maxStepsPerFrame): AdvanceResult {
        const cap = Math.max(1, Math.floor(this.maxStepsPerFrame))
        maxSteps = Math.max(1, Math.min(cap, Math.floor(maxSteps)))
        const h = this._dt
        // the cap is on the frame time and the step count, never on the carried remainder (dropping it skips a step of
        // motion in the next frame)
        this._accumulator += Math.min(Math.max(0, dt), h * cap)
        const total = Math.min(maxSteps, Math.floor(this._accumulator / h))
        if (this._driven.length) this._readDriven()
        let n = 0
        while (this._accumulator >= h && n < maxSteps) {
            if (this._driven.length) this._driveTargets((n + 1) / Math.max(total, n + 1))
            // the drawn pose is between the last two steps: only the last step's start pose is needed
            this.step(n === maxSteps - 1 || this._accumulator - h < h)
            this._accumulator -= h
            n++
        }
        this._drivenMoved = false
        if (n > 0) for (const d of this._driven) {
            if (d.moving) this._drivenMoved = true
            d.from.copy(d.to); d.fromRot.copy(d.toRot)
        }
        // a frame slower than the cap: the time beyond it is dropped once, keeping less than a step for interpolation
        if (this._accumulator >= h) this._accumulator = h * 0.999
        this._advance.steps = n
        this._advance.alpha = this._accumulator / h
        return this._advance
    }

    private _single = false
    /** While paused: the next {@link update} advances one 60 fps frame, then it is paused again. */
    stepOnce() { if (!this.running) this._single = true }

    /** The drawn time of the last frame, in steps (last step minus one plus alpha); -1 after a pause. */
    private _drawn = -1
    /** Something changed outside the frame loop (bind, snap): the next update reports {@link moved}. */
    private _needsRedraw = false
    private _debugDirty = false
    /** A driven kinematic body moved in the last {@link advance}. */
    private _drivenMoved = false

    /**
     * The frame: advances the world by the frame's time step ({@link clock}, else `deltaTime`) and moves the bound
     * objects. Returns {@link moved}: whether to redraw. A frame with no time in it changes nothing.
     * @param deltaTime - the frame time (s)
     */
    update(deltaTime: number): boolean {
        const raw = Math.max(0, deltaTime || 0)
        const dt = this.clock ? Math.max(0, this.clock(raw) || 0) : raw
        this.frameDelta = dt
        const redraw = this._needsRedraw
        this._needsRedraw = false
        const single = this._single && !this.running
        this._single = false
        if (!this.running && !single) {
            this.frameTime = dt
            this._drawn = -1
            this.lastSteps = 0
            this.lastFrameStepMs = 0
            this.moved = redraw
            this._refreshDebug(redraw)
            return redraw
        }
        const fdt = single ? this.minSteps * this._dt : dt
        const t0 = performance.now()
        const budgetMs = this.budget ? Math.max(RapierPhysics.FRAME_BUDGET_MS, RapierPhysics.FRAME_BUDGET_SHARE * fdt * 1000) : Infinity
        const cap = single ? this.minSteps : this.budget ? Math.max(this.minSteps, budgetMs / Math.max(this.stepCost, 1e-3)) : this.maxStepsPerFrame
        this.lastBudgetMs = budgetMs
        this.lastCap = Math.min(this.maxStepsPerFrame, Math.floor(cap))
        const {steps, alpha} = this.advance(fdt, cap)
        this.lastSteps = steps
        this.lastFrameStepMs = performance.now() - t0
        if (steps > 0) {
            const per = this.lastFrameStepMs / steps
            // up fast (a burst of contacts), down slower (it settles)
            this.stepCost += (per - this.stepCost) * (per > this.stepCost ? 0.5 : 0.2)
        }
        const drawn = this.steps - 1 + alpha
        // no time in this frame (a recording converging): the bodies are where they were drawn
        const still = drawn === this._drawn
        this.frameTime = this._drawn < 0 ? Math.min(fdt, this._dt * this.maxStepsPerFrame) : Math.max(0, drawn - this._drawn) * this._dt
        this._drawn = drawn
        this.alpha = alpha
        // a driven kinematic body that moved is motion too (its object was moved, but the shadows and the debug lines
        // follow the frame's report), even with every bound body asleep
        this.moved = redraw || this._drivenMoved
        if (!still) this._sync(alpha)
        this._refreshDebug(this.moved)
        return this.moved
    }

    private _refreshDebug(changed: boolean) {
        const v = this.debugView
        if (!v || !v.visible) return
        if (changed || this._debugDirty || v.needsUpdate) v.update()
        this._debugDirty = false
    }

    // ---------- bindings ----------

    private readonly _bindings: PhysicsBinding[] = []
    /** The bindings or drives changed: order them again before the next sync (see _orderBindings). */
    private _bindingsDirty = false
    private readonly _byObject = new Map<Bindable, PhysicsBinding>()
    /** Rapier handles are opaque floats: used only as Map keys. */
    private readonly _byHandle = new Map<number, PhysicsBinding>()
    private _awakeBound = 0
    private readonly _tmpPos = new Vector3()
    private readonly _tmpRot = new Quaternion()
    private readonly _tmpRot2 = new Quaternion()
    private readonly _tmpRot3 = new Quaternion()
    private readonly _tmpScale = new Vector3()
    /** The parent's translation from _refreshParent's decompose: not _tmpPos, the pose _sync hands to _write. */
    private readonly _tmpParentPos = new Vector3()

    /**
     * The start poses of the interpolation, before the frame's last step (or every step). A sleeping body's pose is
     * stored once, the first time it is seen asleep, then skipped until it wakes: it does not move while it sleeps, and
     * the pose it rests in is where it is when it wakes. Rapier puts a body to sleep at the start of a step, before it
     * integrates, so a body that falls asleep on its own rests where it was last stored awake; a body put to sleep
     * after a step moved it ({@link placeAsleep}: its first contact woke it) is read again (_sleep).
     *
     * The bindings are visited in a dense array with one `isSleeping()` call (a wasm call that returns a boolean, no
     * garbage) for a sleeping body. Visiting Rapier's active set instead (`islands.forEachActiveRigidBodyHandle`) skips
     * the sleeping bodies, but its wasm-to-JS callbacks made about 250 bytes of garbage per awake body (the sampling heap
     * profiler: 246 KB a frame with 1000 awake bodies, against 84 KB now). What is left is inside rapier.js 0.21:
     * `translation(target)` and `rotation(target)` write the target through one wasm-to-JS call per float, and each call
     * boxes its float (about 12 bytes each, 84 bytes per awake body per read of its pose). This code allocates nothing.
     */
    private _storePoses() {
        for (const b of this._bindings) {
            if (b._fixed) continue
            const asleep = b.body.isSleeping()
            if (asleep && b._rest) continue
            b._rest = asleep
            b.body.translation(b.prevPos)
            b.body.rotation(b.prevRot)
        }
    }

    /**
     * Orders the bindings parents first and marks those under a bound or driven ancestor, after bindings or drives
     * changed: a body on a body is written after its parent's object moved, through the parent's current matrix.
     */
    private _orderBindings() {
        this._bindingsDirty = false
        const moving = new Set<unknown>(this._byObject.keys())
        for (const d of this._driven) moving.add(d.object)
        for (const b of this._bindings) {
            let depth = 0, follow = false
            for (let p = (b.object as unknown as Object3D).parent; p; p = p.parent) {
                depth++
                if (moving.has(p)) follow = true
            }
            b._depth = depth
            b._follow = follow
        }
        this._bindings.sort((x, y) => x._depth - y._depth)
    }

    /** Whether the binding's parent's world matrix changed since the binding last read it (it is read again then). */
    private _parentMoved(b: PhysicsBinding) {
        const p = (b.object as unknown as Object3D).parent
        if (!p) return false
        p.updateWorldMatrix(true, false)
        // not read before: moved, as far as anyone knows (a parent that moved before its first read was never seen)
        if (!b._parentMatrix) {
            b._parentMatrix = new Matrix4().copy(p.matrixWorld)
            return true
        }
        if (b._parentMatrix.equals(p.matrixWorld)) return false
        b._parentMatrix.copy(p.matrixWorld)
        return true
    }

    private _write(b: PhysicsBinding, pos: Vector3, rot: Quaternion) {
        const o = b.object
        if (b._follow) this._refreshParent(b)
        if (b._parentInv) {
            o.position.copy(pos).applyMatrix4(b._parentInv)
            // one quaternion write: each fires the Object3D's rotation (Euler) update
            o.quaternion.copy(this._tmpRot3.copy(b._parentRotInv!).multiply(rot))
        } else {
            o.position.copy(pos)
            o.quaternion.copy(rot)
        }
        o.updateMatrix()
        this.moved = true
    }

    /**
     * Moves the objects of the awake bodies (interpolated) and gives the bodies that fell asleep their final pose. A
     * sleeping body costs one `isSleeping()` call (see _storePoses), a fixed one nothing.
     */
    private _sync(alpha: number) {
        this.alpha = alpha
        const pos = this._tmpPos, rot = this._tmpRot
        let awake = 0
        if (this._bindingsDirty) this._orderBindings()
        for (const b of this._bindings) {
            if (b._fixed && !b._follow) continue
            const body = b.body
            if (body.isSleeping() || b._fixed) {
                // asleep or fixed: its pose doesn't change, but under a moving parent its local pose does
                if (b._follow) {
                    const settling = b._awake
                    if (settling) { body.translation(b.prevPos); body.rotation(b.prevRot) }
                    b._awake = false
                    b._rest = !b._fixed
                    // written again only when it just fell asleep or its parent moved: a resting scene stops redrawing
                    // the parent read each time (also when settling: the cache would else start a frame late, and a
                    // parent that moved once right after went unseen)
                    const parentMoved = this._parentMoved(b)
                    if (settling || parentMoved) this._write(b, b.prevPos, b.prevRot)
                    continue
                }
                if (!b._awake) continue
                // fell asleep since the last frame: its final pose, kept as the start of the interpolation when it wakes
                b._awake = false
                b._rest = true
                body.translation(b.prevPos)
                body.rotation(b.prevRot)
                this._write(b, b.prevPos, b.prevRot)
                continue
            }
            b._awake = true
            awake++
            body.translation(pos)
            body.rotation(rot)
            if (b.interpolate && alpha < 1) {
                pos.lerpVectors(b.prevPos, pos, alpha)
                this._write(b, pos, this._tmpRot2.slerpQuaternions(b.prevRot, rot, alpha))
            } else this._write(b, pos, rot)
        }
        this._awakeBound = awake
    }

    /** Awake bound bodies in the last frame. */
    get awakeBound() { return this._awakeBound }

    /**
     * Makes `object` follow `body`: the object is placed at the body's pose now, and moved by {@link update} while the
     * body is awake. A body drives one object; binding an object again replaces its binding.
     */
    bind(object: Bindable, body: RAPIER.RigidBody, options: {interpolate?: boolean} = {}): PhysicsBinding {
        // a binding or a drive registration (drive) of the object goes first
        this.unbind(object)
        const other = this._byHandle.get(body.handle)
        if (other) {
            console.warn('RapierPhysics: the body already drives another object, unbinding that one', other.object)
            this.unbind(other.object)
        }
        const b: PhysicsBinding = {
            object, body, prevPos: new Vector3(), prevRot: new Quaternion(), interpolate: options.interpolate ?? true,
            _awake: true, _fixed: body.isFixed(), _rest: false, _parentInv: null, _parentRotInv: null, _depth: 0, _follow: false,
        }
        this._refreshParent(b)
        body.translation(b.prevPos)
        body.rotation(b.prevRot)
        this._write(b, b.prevPos, b.prevRot)
        this._needsRedraw = true
        this._bindings.push(b)
        this._bindingsDirty = true
        this._byObject.set(object, b)
        this._byHandle.set(body.handle, b)
        return b
    }

    /**
     * Stops `object` following its body. The object keeps its last drawn pose.
     * @param removeBody - also remove the body (and its colliders) from the world
     */
    unbind(object: Bindable, removeBody = false) {
        const di = this._driven.findIndex(d => d.object === object)
        if (di >= 0) {
            const d = this._driven.splice(di, 1)[0]
            this._bindingsDirty = true
            if (removeBody && d.body.isValid()) this.world.removeRigidBody(d.body)
        }
        const b = this._byObject.get(object)
        if (!b) return
        this._byObject.delete(object)
        if (this._byHandle.get(b.body.handle) === b) this._byHandle.delete(b.body.handle)
        const i = this._bindings.indexOf(b)
        if (i >= 0) {
            this._bindings[i] = this._bindings[this._bindings.length - 1]
            this._bindings.pop()
            this._bindingsDirty = true
        }
        if (removeBody && b.body.isValid()) this.world.removeRigidBody(b.body)
        this._debugDirty = true
    }

    // ---------- objects driving kinematic bodies ----------

    private readonly _driven: {object: Object3D, body: RAPIER.RigidBody, from: Vector3, fromRot: Quaternion, to: Vector3, toRot: Quaternion, moving: boolean}[] = []
    private readonly _tmpS = new Vector3()

    /**
     * The other way round from {@link bind}: `object` drives a kinematic body (an animated platform, a door, a paddle
     * moved by code or a gizmo). Each {@link advance} reads the object's world pose and moves the body there over the
     * frame's steps (`setNextKinematicTranslation`/`Rotation`, spread evenly), so it pushes dynamic bodies with the
     * object's velocity. Nothing is written to the object. Only for kinematic (position-based) bodies.
     */
    drive(object: Object3D, body: RAPIER.RigidBody) {
        if (!body.isKinematic()) console.warn('RapierPhysics.drive: the body is not kinematic, it will not follow the object')
        this.unbind(object)
        const {position, quaternion} = worldPose(object, new Vector3(), new Quaternion(), this._tmpS)
        body.setTranslation(position, false)
        body.setRotation(quaternion, false)
        this._driven.push({object, body, from: position.clone(), fromRot: quaternion.clone(), to: position, toRot: quaternion, moving: false})
        this._bindingsDirty = true
        this._debugDirty = true
    }

    /**
     * A driven body goes to its object's world pose in the coming step, instead of over the frame's steps (from a
     * `beforeStep` hook: the frame's drive was read from the object before its steps). The rest of the frame holds it
     * there unless the object moves again.
     */
    driveNow(object: Object3D) {
        const d = this._driven.find(e => e.object === object)
        if (!d) return
        worldPose(object, d.to, d.toRot, this._tmpS)
        d.from.copy(d.to)
        d.fromRot.copy(d.toRot)
        d.moving = true
        d.body.setNextKinematicTranslation(d.to)
        d.body.setNextKinematicRotation(d.toRot)
    }

    private _readDriven() {
        for (const d of this._driven) {
            worldPose(d.object, d.to, d.toRot, this._tmpS)
            d.moving = !d.to.equals(d.from) || !d.toRot.equals(d.fromRot)
        }
    }

    private _driveTargets(t: number) {
        for (const d of this._driven) {
            if (!d.moving) continue
            d.body.setNextKinematicTranslation(this._tmpPos.lerpVectors(d.from, d.to, t))
            d.body.setNextKinematicRotation(this._tmpRot.slerpQuaternions(d.fromRot, d.toRot, t))
        }
    }

    private _refreshParent(b: PhysicsBinding) {
        const p = b.object.parent
        if (p?.matrixWorld) {
            p.updateWorldMatrix?.(true, false)
            if (!isIdentity(p.matrixWorld)) {
                b._parentInv = (b._parentInv ?? new Matrix4()).copy(p.matrixWorld).invert()
                b._parentRotInv = b._parentRotInv ?? new Quaternion()
                p.matrixWorld.decompose(this._tmpParentPos, b._parentRotInv, this._tmpScale)
                b._parentRotInv.invert()
                return
            }
        }
        b._parentInv = null
        b._parentRotInv = null
    }

    /** After the parent of a bound object moved (or the object was moved to another parent). */
    refreshParent(object: Bindable) {
        const b = this._byObject.get(object)
        if (!b) return
        this._refreshParent(b)
        this.snap(object)
    }

    /**
     * After teleporting a body (respawn, restart): the object jumps to the body's pose, no interpolation from its old
     * place.
     */
    snap(objectOrBody: Bindable | RAPIER.RigidBody) {
        const b = (objectOrBody as RAPIER.RigidBody).handle !== undefined && (objectOrBody as RAPIER.RigidBody).translation ?
            this._byHandle.get((objectOrBody as RAPIER.RigidBody).handle) : this._byObject.get(objectOrBody as Bindable)
        if (!b) return
        b._fixed = b.body.isFixed() // the body type may have changed
        b._awake = true
        b._rest = false
        b.body.translation(b.prevPos)
        b.body.rotation(b.prevRot)
        this._write(b, b.prevPos, b.prevRot)
        this._needsRedraw = true
        this._debugDirty = true
    }

    /** Moves a body (zeroing its velocities, waking it) and its object there at once. */
    teleport(body: RAPIER.RigidBody, position: V3, rotation?: Q4) {
        body.setTranslation(position, true)
        if (rotation) body.setRotation(rotation, true)
        body.setLinvel({x: 0, y: 0, z: 0}, true)
        body.setAngvel({x: 0, y: 0, z: 0}, true)
        this.snap(body)
    }

    bodyOf(object: Bindable) { return this._byObject.get(object)?.body ?? null }
    bindingOf(object: Bindable) { return this._byObject.get(object) ?? null }
    get bindingCount() { return this._bindings.length }
    /** Every binding (do not modify the array). */
    get bindings(): readonly PhysicsBinding[] { return this._bindings }

    // ---------- events ----------

    /**
     * Listens to impacts above the colliders' `impactThreshold` (only colliders with a threshold report them), during
     * each step. Returns a function that removes the listener.
     */
    onImpact(listener: (impact: Impact) => void) {
        this._impactListeners.push(listener)
        return () => {
            const i = this._impactListeners.indexOf(listener)
            if (i >= 0) this._impactListeners.splice(i, 1)
        }
    }

    /** Listens to contact start and stop of colliders with `collisionEvents` (and sensors). Returns the remover. */
    onCollision(listener: (e: CollisionEvent) => void) {
        this._collisionListeners.push(listener)
        return () => {
            const i = this._collisionListeners.indexOf(listener)
            if (i >= 0) this._collisionListeners.splice(i, 1)
        }
    }

    private _mPoint = {x: 0, y: 0, z: 0, n: 0}
    private _mNormal = new Vector3()
    private _mNormalSet = false
    private readonly _onManifold = (m: RAPIER.TempContactManifold, flipped: boolean) => {
        const n = m.numSolverContacts()
        for (let i = 0; i < n; i++) {
            const p = m.solverContactPoint(i, this._tmpPos)
            if (!p) continue
            this._mPoint.x += p.x; this._mPoint.y += p.y; this._mPoint.z += p.z; this._mPoint.n++
        }
        if (!this._mNormalSet) {
            m.normal(this._mNormal)
            // the manifold's normal points from its first collider, which is the event's second when flipped
            if (flipped) this._mNormal.negate()
            this._mNormalSet = true
        }
    }

    private readonly _onForceEvent = (e: RAPIER.TempContactForceEvent) => {
        const w = this.world
        const c1 = w.getCollider(e.collider1()), c2 = w.getCollider(e.collider2())
        if (!c1 || !c2) return
        const mp = this._mPoint
        mp.x = mp.y = mp.z = mp.n = 0
        this._mNormal.set(0, 0, 0)
        this._mNormalSet = false
        if (this.impactContacts) w.contactPair(c1, c2, this._onManifold)
        const d = e.maxForceDirection(), f = e.totalForce()
        const total = e.totalForceMagnitude()
        const k = mp.n > 0 ? 1 / mp.n : 0
        const impact: Impact = {
            collider1: c1, collider2: c2, body1: c1.parent(), body2: c2.parent(),
            point: {x: mp.x * k, y: mp.y * k, z: mp.z * k},
            normal: {x: this._mNormal.x, y: this._mNormal.y, z: this._mNormal.z},
            impulse: total * this._dt, maxForce: e.maxForceMagnitude(), maxForceDirection: {x: d.x, y: d.y, z: d.z},
            totalForce: total, totalForceVector: {x: f.x, y: f.y, z: f.z},
        }
        for (const l of this._impactListeners) this._guard('onImpact', l, impact)
    }

    private readonly _onCollisionEvent = (h1: number, h2: number, started: boolean) => {
        const w = this.world
        const c1 = w.getCollider(h1), c2 = w.getCollider(h2)
        // the stop of a removed collider names its handle, and Rapier finds a collider by the handle's index alone: a
        // collider made since in the freed slot (a rebuild) would get the stop of a contact it never had
        if (!c1 || !c2 || c1.handle !== h1 || c2.handle !== h2) return
        const e: CollisionEvent = {collider1: c1, collider2: c2, started, sensor: c1.isSensor() || c2.isSensor()}
        for (const l of this._collisionListeners) this._guard('onCollision', l, e)
    }

    // ---------- bodies and colliders ----------

    /** A rigid body description from the options (not added to the world). */
    bodyDesc(o: BodyOptions = {}): RAPIER.RigidBodyDesc {
        const R = this.R
        const type: BodyType = o.type ?? 'dynamic'
        const desc = type === 'fixed' ? R.RigidBodyDesc.fixed() :
            type === 'kinematic' ? R.RigidBodyDesc.kinematicPositionBased() : R.RigidBodyDesc.dynamic()
        desc.setLinearDamping(o.linearDamping ?? 0.05).setAngularDamping(o.angularDamping ?? 0.2)
            .setCanSleep(o.canSleep ?? true).setCcdEnabled(o.ccd ?? false).setSleeping(o.sleeping ?? false)
        if (o.softCcd) desc.setSoftCcdPrediction(o.softCcd)
        if (o.dominance) desc.setDominanceGroup(o.dominance)
        if (o.gravityScale !== undefined) desc.setGravityScale(o.gravityScale)
        if (o.position) desc.setTranslation(o.position.x, o.position.y, o.position.z)
        if (o.rotation) desc.setRotation({x: o.rotation.x, y: o.rotation.y, z: o.rotation.z, w: o.rotation.w})
        if (o.linearVelocity) desc.setLinvel(o.linearVelocity.x, o.linearVelocity.y, o.linearVelocity.z)
        if (o.angularVelocity) desc.setAngvel({x: o.angularVelocity.x, y: o.angularVelocity.y, z: o.angularVelocity.z})
        return desc
    }

    createBody(o: BodyOptions = {}): RAPIER.RigidBody {
        return this.world.createRigidBody(this.bodyDesc(o))
    }

    /** Applies the collider options to a description (friction 0.7 and restitution 0.05 by default). */
    applyColliderOptions(desc: RAPIER.ColliderDesc, o: ColliderOptions = {}) {
        const R = this.R
        desc.setFriction(o.friction ?? 0.7).setRestitution(o.restitution ?? 0.05)
        if (o.frictionCombineRule !== undefined) desc.setFrictionCombineRule(o.frictionCombineRule)
        else if (o.frictionMin) desc.setFrictionCombineRule(R.CoefficientCombineRule.Min)
        if (o.restitutionCombineRule !== undefined) desc.setRestitutionCombineRule(o.restitutionCombineRule)
        if (o.contactSkin !== undefined) desc.setContactSkin(o.contactSkin)
        // the world passes its physics hooks to every step (see contactFilters), so a collider may ask for them
        if (o.activeHooks !== undefined) desc.setActiveHooks(o.activeHooks)
        if (o.solverGroups !== undefined) desc.setSolverGroups(o.solverGroups)
        if (o.mass !== undefined) desc.setMass(o.mass)
        else if (o.density !== undefined) desc.setDensity(o.density)
        // a sensor sees every body type: Rapier skips pairs of non-dynamic bodies unless one collider asks for them, so a
        // kinematic character (or a sensor on a kinematic platform) would never enter a fixed or kinematic sensor
        if (o.sensor) desc.setSensor(true).setActiveCollisionTypes(R.ActiveCollisionTypes.ALL)
        // the same for a collider that reports its contacts: a kinematic body touching a fixed or kinematic collider is a
        // contact too (as on other engines); the solver has nothing to do for such a pair either way
        else if (o.collisionEvents) desc.setActiveCollisionTypes(R.ActiveCollisionTypes.ALL)
        desc.setCollisionGroups(collisionGroups(o.membership ?? ALL_GROUPS, o.filter ?? ALL_GROUPS))
        let events = 0
        if (o.impactThreshold !== undefined && o.impactThreshold >= 0) {
            events |= R.ActiveEvents.CONTACT_FORCE_EVENTS
            desc.setContactForceEventThreshold(o.impactThreshold)
        }
        if (o.collisionEvents || o.sensor) events |= R.ActiveEvents.COLLISION_EVENTS
        if (events) desc.setActiveEvents(events)
        return desc
    }

    /** Adds a collider with the options, on `body` or fixed in the world (no body). */
    addCollider(desc: RAPIER.ColliderDesc, o: ColliderOptions = {}, body?: RAPIER.RigidBody | null): RAPIER.Collider {
        this._debugDirty = true
        return this.world.createCollider(this.applyColliderOptions(desc, o), body ?? undefined)
    }

    private _bodyWith(desc: RAPIER.ColliderDesc, b: BodyOptions, o: ColliderOptions) {
        const body = this.createBody(b)
        const collider = this.addCollider(desc, o, body)
        if (b.sleeping) this.placeAsleep(body)
        return {body, collider}
    }

    /** A body (dynamic by default) with a box collider. */
    addBox(halfExtents: V3, b: BodyOptions = {}, o: ColliderOptions = {}) {
        return this._bodyWith(this.R.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z), b, o)
    }

    /** A body with a ball collider; angular damping {@link ROLLING_DAMPING} unless given. */
    addBall(radius: number, b: BodyOptions = {}, o: ColliderOptions = {}) {
        return this._bodyWith(this.R.ColliderDesc.ball(radius), {angularDamping: ROLLING_DAMPING, ...b}, o)
    }

    /** A body with a capsule collider along its +y; angular damping {@link ROLLING_DAMPING} unless given. */
    addCapsule(halfHeight: number, radius: number, b: BodyOptions = {}, o: ColliderOptions = {}) {
        return this._bodyWith(this.R.ColliderDesc.capsule(halfHeight, radius), {angularDamping: ROLLING_DAMPING, ...b}, o)
    }

    /** A body with a convex hull collider from points (body-local, xyz); null when the points are degenerate. */
    addHull(points: Float32Array, b: BodyOptions = {}, o: ColliderOptions = {}) {
        const desc = this.R.ColliderDesc.convexHull(points)
        return desc ? this._bodyWith(desc, b, o) : null
    }

    /** A fixed box collider in the world (no body), e.g. a ground. */
    addFixedBox(halfExtents: V3, position: V3, rotation?: Q4, o: ColliderOptions = {}) {
        const desc = this.R.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z).setTranslation(position.x, position.y, position.z)
        if (rotation) desc.setRotation({x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w})
        return this.addCollider(desc, o)
    }

    /**
     * A fixed triangle mesh in the world (world-space vertices), e.g. a level's floor, walls and ramps.
     * FIX_INTERNAL_EDGES stops bodies from catching on the edges between adjacent triangles (a pile on a ramp settled in
     * 10 s with it, 15 s without). Closed meshes must face outward ({@link signedVolume}): an inside-out mesh pushes
     * resting bodies the wrong way.
     */
    addFixedTrimesh(vertices: Float32Array, indices: Uint32Array, o: ColliderOptions = {}) {
        const R = this.R
        const flags = R.TriMeshFlags?.FIX_INTERNAL_EDGES
        return this.addCollider(flags !== undefined ? R.ColliderDesc.trimesh(vertices, indices, flags) : R.ColliderDesc.trimesh(vertices, indices), o)
    }

    /**
     * A body at `object`'s world pose with a collider from its geometry (world scale baked in; a box around its meshes
     * for an object without geometry), and the object bound to it. Null when there is no geometry to make a shape of.
     * @param options.shape - default 'auto': the geometry's primitive (box, sphere, capsule, cylinder), else a convex
     * hull for a dynamic body and a triangle mesh for a fixed or kinematic one.
     * @param options.bind - bind the object (default true)
     */
    addObject(object: Object3D, options: {body?: BodyOptions, collider?: ColliderOptions, shape?: ColliderShape, bind?: boolean} = {}) {
        const {position, quaternion} = worldPose(object)
        const b = options.body ?? {}
        const body = this.createBody({...b, position, rotation: quaternion})
        const frame = {position, quaternion}
        const desc = objectColliderDesc(this.R, object, options.shape ?? 'auto', frame, {dynamic: (b.type ?? 'dynamic') === 'dynamic'}) ??
            boundsColliderDesc(this.R, object, frame)
        if (!desc) {
            this.world.removeRigidBody(body)
            return null
        }
        const collider = this.addCollider(desc, options.collider, body)
        if (b.sleeping) this.placeAsleep(body)
        if (options.bind !== false) this.bind(object, body)
        return {body, collider}
    }

    /**
     * A body placed at rest: asleep now, and again after the next step, because Rapier wakes both bodies of a contact
     * pair when they start touching (a box on the ground, a stack).
     */
    placeAsleep(body: RAPIER.RigidBody) {
        this._sleep(body)
        this._resleep.push(body)
    }

    /**
     * Puts a body to sleep. Its pose may have changed since its binding stored one (its first contact woke it and moved
     * it within the step, before the re-sleep): the next store reads it again.
     */
    private _sleep(body: RAPIER.RigidBody) {
        body.sleep()
        const b = this._byHandle.get(body.handle)
        if (b) b._rest = false
    }

    /** Removes a body and its colliders, and unbinds its object. */
    removeBody(body: RAPIER.RigidBody) {
        const b = this._byHandle.get(body.handle)
        if (b) this.unbind(b.object)
        const d = this._driven.find(x => x.body === body)
        if (d) this.unbind(d.object)
        if (body.isValid()) this.world.removeRigidBody(body)
        this._debugDirty = true
    }

    removeCollider(collider: RAPIER.Collider, wakeUp = true) {
        if (collider.isValid()) this.world.removeCollider(collider, wakeUp)
        this._debugDirty = true
    }

    /** Wakes every dynamic body (after removing what they rest on, or changing gravity). */
    wakeAll() {
        this.world.forEachRigidBody(b => { if (b.isDynamic()) b.wakeUp() })
    }

    /** Dynamic bodies that are awake (visits every body: for stats and tests). */
    awakeCount() {
        let n = 0
        this.world.forEachRigidBody(b => { if (b.isDynamic() && !b.isSleeping()) n++ })
        return n
    }

    dynamicCount() {
        let n = 0
        this.world.forEachRigidBody(b => { if (b.isDynamic()) n++ })
        return n
    }

    private static _hf = new Float32Array(1)
    private static _hu = new Uint32Array(RapierPhysics._hf.buffer)
    /** An FNV-1a hash of every dynamic body's pose (float32 bits), to compare runs (determinism). */
    stateHash(): string {
        let h = 2166136261 >>> 0
        const f = RapierPhysics._hf, u = RapierPhysics._hu
        const mix = (v: number) => {
            f[0] = v
            h = Math.imul(h ^ u[0], 16777619) >>> 0
        }
        this.world.forEachRigidBody(b => {
            if (!b.isDynamic()) return
            const t = b.translation(), r = b.rotation()
            mix(t.x); mix(t.y); mix(t.z); mix(r.x); mix(r.y); mix(r.z); mix(r.w)
        })
        return h.toString(16)
    }

    /** Line segments of every collider: xyz pairs and rgba colours (Rapier's debug render). */
    debugLines() {
        return this.world.debugRender()
    }

    /** Frees the world and the event queue (the bindings are dropped). */
    free() {
        this._bindings.length = 0
        this._byObject.clear()
        this._byHandle.clear()
        this._driven.length = 0
        this.debugView = null
        this._events.free()
        this.world.free()
    }
}
