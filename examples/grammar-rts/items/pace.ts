import type {ThreeViewer} from 'threepipe'
import {type Strength, TOUCHED} from './strength.js'

// Keeps the picture flowing: as sharp as the screen, but no more dots than a good laptop can fill, and a step less sharp
// whenever the frames come too slowly for a while; when they have come in time for long enough, a step sharper again. It
// never goes below a dot for each of the page's own. Another sharpness is a picture of another size: all it is drawn on is made anew, which
// takes a few frames' time. So that is done when the view rests, not while one zooms or flies over the land.

/** the most dots drawn at once: a little under a 2560 × 1440 screen's */
const MOST = 3.4e6
/** a frame later than this many milliseconds is a slow one (60 a second would be 16.7); a tablet is asked for 30 a second, and sharper */
const SLOW = TOUCHED ? 34.5 : 18.3
/** the least sharp it gets, once all else is as light as can be */
const LEAST = 0.8
/** a step of sharpness */
const STEP = 0.86
/** on a phone or a tablet, looking from near: of its sharpness so much */
const NEAR = 0.72
/** the view rests when it has not moved for so long; and if it never does, it is done all the same after so long (milliseconds) */
const STILL = 240, LONGEST = 5000

/** How some frames came, by what each took: `slow`, most of them too late; `uneven`, most in time and more than one in eight late, which one sees as
 * a stutter although the middle one is fine; `good`, hardly any late; `fair`, between the two */
export function judged(times: number[], slow = SLOW): 'slow' | 'uneven' | 'fair' | 'good' {
    const half = [...times].sort((a, b) => a - b)[times.length >> 1], late = times.filter(t => t > slow * 1.36).length / times.length
    return half > slow ? 'slow' : late > 0.13 ? 'uneven' : half < slow * 0.945 && late < 0.03 ? 'good' : 'fair'
}

export class Pace {
    private _last = 0
    private _times: number[] = []
    private _rest = 0
    /** looks at the frames that found them in time, one after another; when it last went sharper, and how long it waits to try again */
    private _good = 0
    private _tried = -1e9
    private _wait = 8
    /** how often in a row it came too late; not judged before (a page that opens, a town that is built up again, is slow for a while) */
    private _late = 0
    private _uneven = 0
    private _from = performance.now() + 25000
    constructor(private _viewer: ThreeViewer, private _strength: Strength, private _best = Math.min(2, devicePixelRatio), private _sharp = _best) {
        this.fit()
        addEventListener('resize', () => this.fit())
    }

    /** how sharp for a page so large */
    fit() {
        this._set(Math.min(this._sharp, this._most()))
    }
    private _most() { const c = this._viewer.canvas; return Math.min(this._best, Math.max(1, Math.sqrt(MOST / Math.max(1, c.clientWidth * c.clientHeight)))) * (TOUCHED && this._near ? NEAR : 1) }
    private _near = false
    /** one looks from so near (metres): on a phone every dot is then grass, leaves and boards one behind another, and large enough to do with fewer */
    near(far: number) {
        if (!TOUCHED) return
        const near = far < (this._near ? 26 : 20)
        if (near === this._near) return
        this._near = near
        const m = this._viewer.renderManager.renderScale
        if (near ? m > this._most() : this._sharp > m) this._soon(Math.min(this._sharp, this._most()), performance.now())
    }

    private _set(scale: number) {
        const m = this._viewer.renderManager
        this._due = null
        if (Math.abs(m.renderScale - scale) < 0.02) return
        m.renderScale = scale
        // (the first frames at another size are slow by themselves)
        this._rest = performance.now() + 900
        this._times.length = 0
    }

    /** how sharp it is to be, once the view rests; since when that is known */
    private _due: {scale: number, at: number} | null = null
    private _looked = -1e9
    /** the view moved */
    looks(now: number) { this._looked = now }
    get rests() { return performance.now() - this._looked > STILL }
    private _soon(scale: number, now: number) { this._due = {scale, at: this._due?.at ?? now} }

    /** a frame in which something moved, at this time */
    moved(now: number) {
        const took = now - this._last
        this._last = now
        if (this._due && (now - this._looked > STILL || now - this._due.at > LONGEST)) this._set(this._due.scale)
        // (after a pause, or in a tab that was hidden, the first says nothing)
        if (took > 400 || now < this._rest) { this._times.length = 0; return }
        this._times.push(took)
        if (this._times.length < 45) return
        const half = [...this._times].sort((a, b) => a - b)[22], how = judged(this._times), m = this._viewer.renderManager
        this._times = []
        // (one hitch is no stutter: twice in a row)
        this._uneven = how === 'uneven' ? this._uneven + 1 : 0
        if (this._uneven >= 2 && m.renderScale > 1.01) {
            this._uneven = this._good = 0
            if (now - this._tried < 12000) this._wait = Math.min(120, this._wait * 3)
            this._sharp = Math.max(1, m.renderScale * STEP)
            this._soon(this._sharp, now)
        } else if (how === 'slow') {
            this._good = 0
            // (it was sharper than this machine can: longer until the next try)
            if (now - this._tried < 6000) this._wait = Math.min(120, this._wait * 3)
            // (as sharp as a dot of the page: then a lighter picture, and only then less sharp than that)
            const least = this._strength.level === 2 ? LEAST : 1
            this._late++
            if (m.renderScale <= 1.01 && this._late >= 4 && now > this._from && (now - this._looked > STILL || this._late > 12) && this._strength.less()) { this._late = 0; this._rest = now + 1500; return }
            if (m.renderScale > least + 0.01) { this._sharp = Math.max(least, m.renderScale * (half > SLOW * 1.6 ? STEP * STEP : STEP)); this._soon(this._sharp, now) }
        } else if (this._late = 0, how === 'good' && ++this._good >= this._wait && m.renderScale < this._most() - 0.02) {
            this._good = 0
            this._tried = now
            this._sharp = Math.min(this._most(), m.renderScale / STEP)
            this._soon(this._sharp, now)
        }
    }
}
