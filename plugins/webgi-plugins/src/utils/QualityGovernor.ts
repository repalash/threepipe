/**
 * Picks the quality that a machine can hold, from the time its frames take. It only counts and decides: what a rung of
 * its ladder means is up to who uses it (`RenderQualityPlugin`).
 */
export class QualityGovernor {
    /** frames that are looked at together */
    static readonly Window = 45
    /** frames left out after a change: shaders are compiled, targets made */
    static readonly Settle = 20
    /** windows without a late frame before a step up, where the graphics card's own time is not known */
    static readonly Calm = 5
    /** how long a rung that was too much is left alone (ms), twice as long each time */
    static readonly Rest = 30000

    /** The frames are late, but not for the graphics card: less quality would not help */
    limitedElsewhere = false

    private _frames: number[] = []
    private _gpu: number[] = []
    private _skip = QualityGovernor.Settle
    private _calm = 0
    private _time = 0
    private _tooMuch = new Map<number, {until: number, rest: number}>()

    /**
     * @param rungs - how many there are, the cheapest first
     * @param rung - where to start
     * @param targetFps
     */
    constructor(public rungs: number, public rung: number, public targetFps = 60) {}

    /**
     * One frame.
     * @param interval - since the last frame (ms). Only of frames drawn right after each other
     * @param gpu - what the graphics card took for a frame (ms), if known. Can come later than its frame
     * @returns the new rung, or undefined for no change
     */
    frame(interval: number, gpu?: number): number | undefined {
        this._time += interval
        if (this._skip > 0) { this._skip--; return undefined }
        this._frames.push(interval)
        if (gpu !== undefined) this._gpu.push(gpu)
        if (this._frames.length < QualityGovernor.Window) return undefined

        const budget = 1000 / this.targetFps, time = median(this._frames), card = this._gpu.length > 4 ? median(this._gpu) : undefined
        this._frames.length = this._gpu.length = 0

        const late = time > budget * 1.25
        this.limitedElsewhere = late && card !== undefined && card < budget * 0.6
        if (late) {
            this._calm = 0
            if (this.limitedElsewhere || this.rung === 0) return undefined
            this._rest(this.rung)
            // far too late: two at once
            return this._go(this.rung - ((card ?? time) > budget * 2.2 ? 2 : 1))
        }
        this._calm++
        // (without the card's time all one knows is that the frames are not late: the display holds them back)
        const room = card !== undefined ? card < budget * 0.5 : this._calm >= QualityGovernor.Calm
        const next = this.rung + 1, rest = this._tooMuch.get(next)
        if (room && next < this.rungs && !(rest && rest.until > this._time)) return this._go(next)
        return undefined
    }

    /** Frames that say nothing about the quality are coming: a load, a resize, a tab that comes back */
    settle(): void {
        this._skip = QualityGovernor.Settle
        this._frames.length = this._gpu.length = 0
    }

    private _go(rung: number) {
        this.rung = Math.max(0, Math.min(this.rungs - 1, rung))
        this._calm = 0
        this.settle()
        return this.rung
    }

    private _rest(rung: number) {
        const rest = (this._tooMuch.get(rung)?.rest ?? QualityGovernor.Rest / 2) * 2
        this._tooMuch.set(rung, {until: this._time + rest, rest})
    }
}

const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]
