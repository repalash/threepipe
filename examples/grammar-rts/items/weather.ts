import {type Object3D, Vector3} from 'threepipe'
import type {Field} from '../field/field.js'
import {Falling} from '../motion/falling.js'
import {HAND} from '../motion/hand.js'
import {COMING} from '../motion/pieces.js'
import {dayAt, fallsAt, YEAR, yearAt} from '../motion/year.js'
import type {Table} from './table.js'

// The movements of the land and of what is built, as the table has them: the day, the year, the wind, and how pieces come and a
// thing hangs from the hand. Each is there once its item is out of scratch, or on its own page.

/** who asked the system for less movement gets the same without swinging and dropping, and no wind */
const CALM = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
/** the player's own word on it, over the system's (null: as the system has it) */
export const MOTION: {less: boolean | null} = {less: null}
const calm = () => MOTION.less ?? CALM
/** nights go by quicker than days */
const NIGHT = 2.5

export class Weather {
    private _falling = new Falling()
    private _begun = ''
    private _last = ''
    private _at = new Vector3()
    private _lampsAt = 0
    /** the hour and the season to the moment; the land follows in small steps (each one sets the light anew) */
    private _hour = 11
    private _season = 1.6

    constructor(private _field: Field, private _table: Table, scene: {addObject: (o: any, opt: any) => unknown}) { scene.addObject(this._falling.mesh, {addToRoot: true}) }
    /** the hour and the season as they are now, to be kept with a game; and as they were when it was kept */
    get now(): [hour: number, season: number] { return [this._hour, this._season] }
    set now([hour, season]) { this._hour = hour; this._season = season; this._last = '' }
    /** how much it rains (0 … 1, the player says), and how wet the land is for it: bare earth turns dark, prints are deep, water stands in ruts */
    rain = 0
    wet = 0
    /** as it was when the game was kept (none: dry) */
    fell(was?: [falls: number, wet: number]) { [this.rain, this.wet] = was ?? [0, 0] }
    get mesh(): Object3D { return this._falling.mesh }

    /** how pieces come and a thing hangs, as the table says */
    hands() {
        const t = this._table
        Object.assign(COMING, {span: t.number('piece-movement', 'span') / 100, high: calm() ? 0.2 : t.number('piece-movement', 'high'), spring: calm() ? 0 : t.number('piece-movement', 'spring')})
        Object.assign(HAND, {lift: t.number('holding-movement', 'lift'), pull: t.number('holding-movement', 'pull'), calm: 1.6 * Math.sqrt(t.number('holding-movement', 'pull')), swing: calm() ? 0 : t.number('holding-movement', 'swing') / 100})
    }

    /** A moment on (`on`: which of the movements there are; `goes`: time passes). Whether anything of it is to be seen moving */
    step(dt: number, on: (id: string) => boolean, goes: number, goal: {x: number, z: number, dist: number}, lamps: () => [number, number, number, number][]): boolean {
        const t = this._table, f = this._field, day = on('day-movement'), year = on('year-movement'), wind = on('wind-movement') && !calm()
        this.hands()
        const begins = [day ? t.number('day-movement', 'hour') : 11, year ? t.number('year-movement', 'season') : 1.6], by = begins.join()
        let hour = this._hour, season = this._season
        if (by !== this._begun) { this._begun = by; [hour, season] = begins; this._lampsAt = 0 } else if (goes) {
            const long = day ? t.number('day-movement', 'length') : 0, whole = year ? t.number('year-movement', 'length') : 0
            if (long) hour += goes * 24 / 60 / long * (hour > 20 || hour < 4.5 ? NIGHT : 1)
            if (whole) season += goes * 4 / 60 / whole
        }
        const now = by !== this._last, near = Math.abs(hour - f.time.hour) < 0.012 && Math.abs(season - f.time.season) < 0.0005
        this._last = by
        this._hour = hour % 24
        this._season = season % 4
        if (now || !near) f.set(this._hour, this._season)
        Object.assign(f.air, {wind: wind ? t.number('wind-movement', 'wind') : 0, clouds: Math.max(wind ? t.number('wind-movement', 'clouds') : 0, 0.55 * this.rain)})
        // (rain soaks in quickly, and what snow leaves as it goes; the sun dries it in a minute or two, a night hardly. While time stands it is as wet as one has it rain)
        const sky = dayAt(f.time.hour, {height: 42, side: 0}), y = yearAt(f.time.season), melts = f.time.season % 4 > 3.6 || f.time.season % 4 < 0.45 ? 0.75 * Math.min(1, 4 * y.snow * (1 - y.snow)) : 0, want = Math.max(this.rain, melts)
        this.wet += want > this.wet ? (want - this.wet) * Math.min(1, dt / 1.6) : goes ? Math.max(want - this.wet, -goes * (sky.day ? 0.004 + 0.009 * sky.strength : 0.002)) : (want - this.wet) * Math.min(1, dt / 0.6)
        f.wet(this.wet)
        // washing hangs out on a dry day; from rain, snow and the night it is taken in
        const air = YEAR.labGarden.value, dry = this.rain < 0.08 && y.snow < 0.25 && f.time.hour > 6.5 && f.time.hour < 19.3 ? 1 : 0, out = now ? dry : air.w + Math.max(-dt / 2.2, Math.min(dt / 3, dry - air.w)), hangs = Math.abs(out - air.w) > 1e-4
        air.w = out
        if (hangs && out === dry) f.shades()
        if ((this._lampsAt -= dt) < 0 && (f.time.hour > 17 || f.time.hour < 7)) { this._lampsAt = 0.6; f.lamps(lamps()) }
        const much = fallsAt(f.time.season), share = wind ? t.number('wind-movement', 'falls') : 0, h = f.time.hour
        const falls = this._falling.step(dt, this._at.set(goal.x, 0, goal.z), goal.dist, (x, z) => f.land.height(x, z), {petals: much.petals * share, leaves: much.leaves * share, snow: much.snow * share, rain: y.snow > 0.3 ? 0 : this.rain}, h > 6 && h < 18 ? 1 : 0.3)
        return falls || wind || hangs
    }
}
