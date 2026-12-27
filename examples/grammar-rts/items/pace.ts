import type {ThreeViewer} from 'threepipe'

// Keeps the picture flowing: as sharp as the screen, but no more dots than a good laptop can fill, and a step less sharp
// whenever the frames come too slowly for a while; when they have come in time for long enough, a step sharper again. It
// never goes below a dot for each of the page's own.

/** the most dots drawn at once: a little under a 2560 × 1440 screen's */
const MOST = 3.4e6
/** a frame later than this many milliseconds is a slow one (60 a second would be 16.7) */
const SLOW = 18.3
/** a step of sharpness */
const STEP = 0.86

export class Pace {
    private _last = 0
    private _times: number[] = []
    private _rest = 0
    /** looks at the frames that found them in time, one after another; when it last went sharper, and how long it waits to try again */
    private _good = 0
    private _tried = -1e9
    private _wait = 8
    constructor(private _viewer: ThreeViewer, private _best = Math.min(2, devicePixelRatio), private _sharp = _best) {
        this.fit()
        addEventListener('resize', () => this.fit())
    }

    /** how sharp for a page so large */
    fit() {
        this._set(Math.min(this._sharp, this._most()))
    }
    private _most() { const c = this._viewer.canvas; return Math.min(this._best, Math.max(1, Math.sqrt(MOST / Math.max(1, c.clientWidth * c.clientHeight)))) }

    private _set(scale: number) {
        const m = this._viewer.renderManager
        if (Math.abs(m.renderScale - scale) < 0.02) return
        m.renderScale = scale
        // (the first frames at another size are slow by themselves)
        this._rest = performance.now() + 900
        this._times.length = 0
    }

    /** a frame in which something moved, at this time */
    moved(now: number) {
        const took = now - this._last
        this._last = now
        // (after a pause, or in a tab that was hidden, the first says nothing)
        if (took > 400 || now < this._rest) { this._times.length = 0; return }
        this._times.push(took)
        if (this._times.length < 45) return
        const half = this._times.sort((a, b) => a - b)[22], m = this._viewer.renderManager
        this._times = []
        if (half > SLOW) {
            this._good = 0
            // (it was sharper than this machine can: longer until the next try)
            if (now - this._tried < 6000) this._wait = Math.min(120, this._wait * 3)
            if (m.renderScale > 1.01) { this._sharp = Math.max(1, m.renderScale * (half > SLOW * 1.6 ? STEP * STEP : STEP)); this._set(this._sharp) }
        } else if (half < SLOW * 0.945 && ++this._good >= this._wait && m.renderScale < this._most() - 0.02) {
            this._good = 0
            this._tried = now
            this._sharp = Math.min(this._most(), m.renderScale / STEP)
            this._set(this._sharp)
        }
    }
}
