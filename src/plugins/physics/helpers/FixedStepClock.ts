export interface FixedStepClockOptions {
    /** Fixed steps per second (default 120). */
    stepRate?: number
    /** Most fixed steps in one frame (default 12), see {@link FixedStepClock.MAX_STEPS_PER_FRAME}. */
    maxStepsPerFrame?: number
    /** Limit the steps of a frame by their measured cost (default false), see {@link FixedStepClock.budget}. */
    budget?: boolean
}

/**
 * A fixed-step clock for a physics world: an accumulator of the frame time, a step cap per frame, an optional frame
 * budget, the interpolation fraction, single steps while paused, and a clock hook for recordings. The same logic as
 * `@threepipe/rapier`'s `RapierPhysics` (which keeps its own copy: its entry point does not import threepipe), for any
 * physics plugin.
 *
 * ```ts
 * const clock = new FixedStepClock({stepRate: 120})
 * viewer.on('preFrame', ({deltaTime}) => {
 *     const frame = clock.frame(deltaTime / 1000, (dt, index, count) => world.step(dt))
 *     if (!frame.still) syncObjects(frame.alpha)
 * })
 * ```
 */
export class FixedStepClock {
    static readonly DEFAULT_STEP_RATE = 120
    /**
     * Default most fixed steps per frame, so a slow frame can't start a death spiral: 100 ms at 120 Hz (10 fps). It has to
     * stay well above one frame at 30 fps (4 steps): at exactly 4, a 30 fps frame (33.3 ms plus timer noise) sat on the
     * cap, which dropped the remainder carried from the frame before, so frames drew 3 then 4 or 5 steps of motion. See
     * `RapierPhysics.MAX_STEPS_PER_FRAME`.
     */
    static readonly MAX_STEPS_PER_FRAME = 12
    /** The frame budget's floor (ms), see {@link budget}. */
    static readonly FRAME_BUDGET_MS = 8
    /** The frame budget's share of the frame time, see {@link budget}. */
    static readonly FRAME_BUDGET_SHARE = 0.5

    private _dt: number
    private _accumulator = 0
    /** Fixed steps done since the clock was made. */
    steps = 0
    /** Steps while true; {@link frame} steps nothing while false (see {@link stepOnce}). */
    running = true
    /** Most fixed steps per frame: a frame slower than this drops the extra time once (slow motion for that frame). */
    maxStepsPerFrame: number
    /**
     * Limit a frame's steps by their measured cost, so expensive steps make the world run slower than real time for a
     * moment instead of the spiral where a slow frame makes the next one take more steps. The budget is
     * FRAME_BUDGET_SHARE of the frame's own time, at least FRAME_BUDGET_MS; a frame may always take a 60 fps frame's worth
     * of steps. The step sequence is unchanged (the same steps, later).
     */
    budget: boolean
    /** Smoothed cost of one fixed step (ms), measured over the frames. */
    stepCost = 0.5
    /**
     * The frame's time step (s) from the given delta time (s). Null: the delta time as given. A recording sets it (one
     * video frame per captured frame, and 0 while a frame converges), so a frame with no time in it changes nothing.
     */
    clock: ((deltaTime: number) => number) | null = null

    /** This frame's time step (s), from the clock. */
    frameDelta = 0
    /** The time the drawn world advanced in the last frame (s): the frame time, except a frame slower than the cap. */
    frameTime = 0
    /** The interpolation fraction of the last frame (0..1): draw between the last two steps. */
    alpha = 0
    /** Steps the last frame did, and their wall time (ms). */
    lastSteps = 0
    lastFrameStepMs = 0
    /** The most steps the last frame allowed, and its budget (ms; Infinity without one). */
    lastCap = FixedStepClock.MAX_STEPS_PER_FRAME
    lastBudgetMs = Infinity
    /** The last frame had no time in it (paused, or a converging recording frame): the drawn poses are as they were. */
    still = true

    constructor(options: FixedStepClockOptions = {}) {
        this._dt = 1 / (options.stepRate ?? FixedStepClock.DEFAULT_STEP_RATE)
        this.maxStepsPerFrame = options.maxStepsPerFrame ?? FixedStepClock.MAX_STEPS_PER_FRAME
        this.budget = options.budget ?? false
    }

    /** Fixed steps per second. */
    get stepRate() { return 1 / this._dt }
    set stepRate(v: number) {
        if (v > 0) this._dt = 1 / v
    }
    /** The fixed step (s). */
    get dt() { return this._dt }
    /** Steps in a 60 fps frame: what a frame may always take under the budget, and what {@link stepOnce} does. */
    get minSteps() { return Math.ceil(1 / 60 / this._dt - 1e-9) }

    /**
     * Starts the accumulator over: the time carried to the next frame (less than a step) is dropped, so a scene played
     * again from the same state steps on the same frames for the same frame times.
     */
    reset() {
        this._accumulator = 0
        this._drawn = -1
    }

    private _single = false
    /** While paused: the next {@link frame} advances one 60 fps frame, then it is paused again. */
    stepOnce() { if (!this.running) this._single = true }

    /** The drawn time of the last frame, in steps (last step minus one plus alpha); -1 after a pause. */
    private _drawn = -1

    /**
     * Advances by `dt` (s) in fixed steps, calling `step` for each; returns the steps done. `maxSteps` caps this call
     * (at most {@link maxStepsPerFrame}). Sets {@link alpha}.
     * @param step - called with the fixed step (s), the step's index in this call and the number of steps it will do
     */
    advance(dt: number, step: (dt: number, index: number, count: number) => void, maxSteps = this.maxStepsPerFrame): number {
        const cap = Math.max(1, Math.floor(this.maxStepsPerFrame))
        maxSteps = Math.max(1, Math.min(cap, Math.floor(maxSteps)))
        const h = this._dt
        // the cap is on the frame time and the step count, never on the carried remainder (dropping it skips a step of
        // motion in the next frame)
        this._accumulator += Math.min(Math.max(0, dt), h * cap)
        const total = Math.min(maxSteps, Math.floor(this._accumulator / h))
        let n = 0
        while (this._accumulator >= h && n < maxSteps) {
            step(h, n, total)
            this._accumulator -= h
            this.steps++
            n++
        }
        // a frame slower than the cap: the time beyond it is dropped once, keeping less than a step for interpolation
        if (this._accumulator >= h) this._accumulator = h * 0.999
        this.alpha = this._accumulator / h
        return n
    }

    /**
     * The frame: advances by the frame's time step ({@link clock}, else `deltaTime`), calling `step` for each fixed step.
     * Returns this clock: {@link lastSteps}, {@link alpha}, {@link still} (draw nothing new when true).
     * @param deltaTime - the frame time (s)
     */
    frame(deltaTime: number, step: (dt: number, index: number, count: number) => void): this {
        const raw = Math.max(0, deltaTime || 0)
        const dt = this.clock ? Math.max(0, this.clock(raw) || 0) : raw
        this.frameDelta = dt
        const single = this._single && !this.running
        this._single = false
        if (!this.running && !single) {
            this.frameTime = dt
            this._drawn = -1
            this.lastSteps = 0
            this.lastFrameStepMs = 0
            this.still = true
            return this
        }
        const fdt = single ? this.minSteps * this._dt : dt
        const t0 = performance.now()
        const budgetMs = this.budget ? Math.max(FixedStepClock.FRAME_BUDGET_MS, FixedStepClock.FRAME_BUDGET_SHARE * fdt * 1000) : Infinity
        const cap = single ? this.minSteps : this.budget ? Math.max(this.minSteps, budgetMs / Math.max(this.stepCost, 1e-3)) : this.maxStepsPerFrame
        this.lastBudgetMs = budgetMs
        this.lastCap = Math.min(this.maxStepsPerFrame, Math.floor(cap))
        const steps = this.advance(fdt, step, cap)
        this.lastSteps = steps
        this.lastFrameStepMs = performance.now() - t0
        if (steps > 0) {
            const per = this.lastFrameStepMs / steps
            // up fast (a burst of contacts), down slower (it settles)
            this.stepCost += (per - this.stepCost) * (per > this.stepCost ? 0.5 : 0.2)
        }
        const drawn = this.steps - 1 + this.alpha
        // no time in this frame (a recording converging): the bodies are where they were drawn
        this.still = drawn === this._drawn
        this.frameTime = this._drawn < 0 ? Math.min(fdt, this._dt * this.maxStepsPerFrame) : Math.max(0, drawn - this._drawn) * this._dt
        this._drawn = drawn
        return this
    }
}
