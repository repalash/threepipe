/** Steps of the resolution, as shares of the full one */
export const SCALE_STEPS = [1, 0.8, 0.65, 0.5, 0.4]
/** ms until it tries again what did not work, and the longest that this grows to */
const LOWER_WAIT = 10000, HIGHER_WAIT = 2500, LONGEST = 160000

/** Mean without the shortest and the longest: frames can come in pairs, and single ones can be late */
const usual = (list: number[]) => {
    const l = list.slice().sort((a, b) => a - b).slice(1, -1)
    return l.reduce((a, b) => a + b, 0) / l.length
}

/** What it tries at the moment. `from` is the step and `time` the time of a frame before */
interface Trial {
    /** down: does a lower resolution help? again: it did not seem to, so what is the time at the one before now? up: does a higher one fit? */
    kind: 'down' | 'again' | 'up'
    from: number
    time: number
}

/**
 * The deciding part of {@link AdaptiveResolutionPlugin}, without a viewer: from the times of frames to the share of the resolution
 * that fits into the time for one.
 *
 * Two times can only be compared when the scene did not get heavier between them. So when a lower resolution seems not to help, the one
 * before is measured again, before it gives up.
 */
export class FrameBudget {
    /** The place in {@link SCALE_STEPS} */
    step = 0
    private _times: number[] = []
    private _trial?: Trial
    /** Fewer pixels do not help: until when, and what a frame took then */
    private _useless?: {until: number, time: number}
    private _uselessWait = LOWER_WAIT
    private _higherAfter = 0
    private _higherWait = HIGHER_WAIT
    private _fastest = Infinity

    get scale() { return SCALE_STEPS[this.step] }

    /**
     * Takes the time of a frame while something moves.
     * @param time ms since the frame before
     * @param now the clock, ms
     * @param budget ms that a frame may take
     * @param lowest the lowest share of the resolution to go to
     * @returns true when the step changed
     */
    add(time: number, now: number, budget: number, lowest = 0): boolean {
        this._times.push(time)
        if (this._times.length > 20) this._times.shift()
        const n = this._times.length
        if (n < 5) return false
        const at = usual(this._times), slow = at > 1.12 * budget
        // what is clearly too slow is seen at once
        if (n < (at > 1.8 * budget ? 5 : 10)) return false
        // Frames wait for the screen: a mean is off by up to one of its steps (16.7 ms at 60) over all of them. That matters where two times are close
        if (this._trial && n < Math.min(20, 2 + 420 / at) && at > 0.8 * this._trial.time && at < 1.25 * this._trial.time) return false
        this._fastest = Math.min(this._fastest, at)

        const trial = this._trial
        this._trial = undefined
        if (trial?.kind === 'down' && slow && at > 0.92 * trial.time) {
            // clearly slower than before, with fewer pixels: the scene got heavier. Then lower still, and whether that helps is open as before
            const step = at > 1.08 * trial.time ? this._fitting(at, budget, lowest) : this.step
            if (step > this.step) {
                this._trial = {kind: 'down', from: trial.from, time: at}
                return this._go(step)
            }
            this._trial = {kind: 'again', from: this.step, time: at}
            return this._go(trial.from)
        }
        if (trial?.kind === 'again') {
            // the scene got heavier meanwhile, and fewer pixels do help
            if (at > 1.08 * trial.time) return this._go(trial.from)
            if (slow) {
                this._useless = {until: now + this._uselessWait, time: at}
                this._uselessWait = Math.min(2 * this._uselessWait, LONGEST)
                return false
            }
        }
        if (trial?.kind === 'up') {
            if (slow) {
                this._higherWait = Math.min(2 * this._higherWait, LONGEST)
                this._higherAfter = now + this._higherWait
                return this._go(trial.from)
            }
            this._higherWait = HIGHER_WAIT
        }

        if (slow) {
            const useless = this._useless
            // another load than then: it may help now
            if (useless && now < useless.until && at < 1.25 * useless.time && at > 0.8 * useless.time) return false
            const step = this._fitting(at, budget, lowest)
            if (step === this.step) return false
            this._trial = {kind: 'down', from: this.step, time: at}
            this._higherAfter = Math.max(this._higherAfter, now + this._higherWait)
            return this._go(step)
        }
        // screens hold fast frames back to their own rate, so how much time is left does not show: try, and keep it if it fits
        if (this.step > 0 && n >= 15 && now > this._higherAfter && (at < 0.72 * budget || at < 1.1 * this._fastest)) {
            this._trial = {kind: 'up', from: this.step, time: at}
            return this._go(this.step - 1)
        }
        return false
    }

    /** The step that should fit, when a frame takes `at` ms now: the time goes about with the number of pixels */
    private _fitting(at: number, budget: number, lowest: number) {
        const wanted = Math.max(lowest, this.scale * Math.sqrt(budget / at))
        let step = this.step
        while (step < SCALE_STEPS.length - 1 && SCALE_STEPS[step] > wanted + 1e-3) step++
        return step
    }

    private _go(step: number) {
        this._times = []
        if (step === this.step) return false
        this.step = step
        return true
    }

    /** The next frames are not from the same motion: the times begin again */
    pause() {
        this._times = []
        this._trial = undefined
    }
}
