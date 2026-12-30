/** Steps of the resolution, as shares of the full one */
export const SCALE_STEPS = [1, 0.8, 0.65, 0.5, 0.4]
/** ms until it tries again what did not work, and the longest that this grows to */
const WAIT = 10000, LONGEST = 160000

const median = (list: number[]) => list.slice().sort((a, b) => a - b)[list.length >> 1]

/**
 * The deciding part of {@link AdaptiveResolutionPlugin}, without a viewer: from the times of frames to the share of the resolution
 * that fits into the time for one.
 */
export class FrameBudget {
    /** The place in {@link SCALE_STEPS} */
    step = 0
    private _times: number[] = []
    /** The step before the last one down, and the time of a frame there */
    private _before?: {step: number, time: number}
    private _lowerAfter = -Infinity
    private _higherAfter = -Infinity
    private _wait = WAIT
    private _tried = false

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
        if (this._times.length > 30) this._times.shift()
        const n = this._times.length
        if (n < 4) return false
        const at = median(this._times)
        // what is clearly too slow is seen at once
        if (n < (at > 1.8 * budget ? 4 : 10)) return false

        const before = this._before
        if (before) {
            this._before = undefined
            if (at > 0.92 * before.time) {
                // not the pixels are what takes long
                this._lowerAfter = now + this._longer()
                return this._go(before.step)
            }
        }
        if (at > 1.12 * budget) {
            if (now < this._lowerAfter) return false
            // the time goes about with the number of pixels
            const wanted = Math.max(lowest, this.scale * Math.sqrt(budget / at))
            let step = this.step
            while (step < SCALE_STEPS.length - 1 && SCALE_STEPS[step] > wanted + 1e-3) step++
            if (step === this.step) return false
            // it was here before, and the way up was too much
            if (this._tried) this._higherAfter = now + this._longer()
            else this._higherAfter = now + this._wait
            this._tried = false
            this._before = {step: this.step, time: at}
            return this._go(step)
        }
        // screens hold fast frames back to their own rate, so how much time is left does not show: try, and keep it if it fits
        if (this.step > 0 && n >= 30 && at < 0.72 * budget && now > this._higherAfter) {
            this._tried = true
            return this._go(this.step - 1)
        }
        return false
    }

    private _longer() { return this._wait = Math.min(this._wait * 2, LONGEST) }

    private _go(step: number) {
        this._times = []
        if (step === this.step) return false
        this.step = step
        return true
    }

    /** Frames that came in are not from the same motion: the times begin again */
    pause() { this._times = [] }
}
