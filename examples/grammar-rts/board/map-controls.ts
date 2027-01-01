import type {ICamera, ThreeViewer} from 'threepipe'
import {RtsCamera} from '../view/camera.js'
import {clearOf, type Solid} from './clear.js'

// A map's controls for a camera over a plane: the ground under your finger stays under it.
//   touch: one finger moves, two pinch to zoom, twist to turn and move together; a double tap goes closer
//   mouse: drag moves, the wheel zooms to the cursor, a right-drag turns and tilts
//   trackpad: two fingers move, a pinch zooms; keys: arrows or WASD move, + and - zoom, Q and E turn
// A move glides on a little when let go. flyTo() goes somewhere smoothly.

interface View {x: number, z: number, dist: number, yaw: number, pitch: number}
interface Finger {x: number, y: number}
const {sin, cos, tan, exp, hypot, atan2, min, max, abs, PI} = Math
const clamp = (v: number, a: number, b: number) => min(b, max(a, v))

export class MapControls {
    /** where the camera is going, and where it is */
    readonly goal: View = {x: 0, z: 0, dist: 60, yaw: 0.18, pitch: 0.66}
    private _at: View = {...this.goal}
    private _fingers = new Map<number, Finger>()
    private _grab: [number, number] | null = null
    private _pinch: {span: number, angle: number, dist: number, yaw: number} | null = null
    private _turn: {x: number, y: number, yaw: number, pitch: number} | null = null
    private _speed = {x: 0, z: 0}
    private _last = {x: 0, z: 0, t: 0}
    private _tap = {t: 0, x: 0, y: 0}
    private _press = {x: 0, y: 0, moved: false}
    private _keys = new Set<string>()
    private _ease = 16
    /** someone has moved the camera: it should not be taken elsewhere on its own */
    touched = false
    /** in the game (view/camera.ts has the older one's): the left button is for picking; the right or the middle one, or the left with Space, moves the land, Alt turns it; so does the picture's edge */
    game?: () => boolean
    edge = true
    /** what the wheel does: told by the device ('auto'), or always one */
    wheels: 'auto' | 'zoom' | 'pan' = 'auto'
    private _over = {x: 0, y: 0, on: false}
    /** a press that is someone else's (a wall is drawn, a box): the camera leaves it alone */
    yields?: (e: PointerEvent) => boolean
    /** off: the camera is someone else's for now */
    on = true
    private _time = 0
    /** the ground's height where it looks (the plane's when not given): the camera goes up and down with it */
    ground?: (x: number, z: number) => number
    private _y = 0
    /** where mountains stand between it and what it looks at: how high it has to be there at least */
    over?: (x: number, z: number) => number
    /** what stands about a place, so far round it: the eye stays out of it (clear.ts) */
    solids?: (x: number, z: number, round: number) => readonly Solid[]
    /** so much farther off than asked for, to be out of it */
    private _out = 0

    constructor(private _viewer: ThreeViewer, private _camera: ICamera, private _canvas: HTMLCanvasElement,
        public bounds = {x0: -100, x1: 100, z0: -20, z1: 200}, public minDist = 7, public maxDist = 420) {
        _camera.setInteractions(false, 'MapControls')
        _canvas.style.touchAction = 'none'
        _canvas.addEventListener('pointerdown', this._down)
        addEventListener('pointermove', this._move)
        addEventListener('pointerup', this._up)
        addEventListener('pointercancel', this._up)
        _canvas.addEventListener('contextmenu', e => e.preventDefault())
        _canvas.addEventListener('wheel', this._wheel, {passive: false})
        addEventListener('keydown', e => { if (!(e.target as HTMLElement).closest?.('input, textarea, select') && !e.metaKey && !e.ctrlKey) this._keys.add(e.key.toLowerCase()) })
        addEventListener('keyup', e => this._keys.delete(e.key.toLowerCase()))
        addEventListener('blur', () => this._keys.clear())
        _canvas.addEventListener('pointermove', e => { this._over = {x: e.clientX, y: e.clientY, on: e.pointerType === 'mouse'} })
        _canvas.addEventListener('pointerleave', () => { this._over.on = false })
        _viewer.addEventListener('preFrame', this._frame)
    }

    /** a key is held down */
    holds(key: string) { return this._keys.has(key) }
    get distance() { return this._at.dist }

    /** clicked twice there, the view goes down to it (and from there back), instead of only closer */
    dives?: (e: PointerEvent) => [number, number] | null
    /** where one was before going down to look at something */
    private _above: View | null = null
    private _flight: {from: View, to: View, t: number, long: number} | null = null
    /** down to a place, close and low; and from there back to where one was (after `x, z` is left behind, down again) */
    dive(x: number, z: number, dist = 13) {
        const up = this._above, near = up && this._at.dist < dist * 2.2 && hypot(x - this._at.x, z - this._at.z) < dist * 1.6
        if (near) { this._above = null; this.soar(up); return }
        this._above = {...this._at}
        this.soar({x, z, dist: max(this.minDist, dist), pitch: 0.36})
    }
    /** a flight: it leaves softly and arrives softly, near and far by a factor, not by metres */
    soar(to: Partial<View>, long = 0) {
        Object.assign(this.goal, this._at, to)
        this._limit()
        this._speed.x = this._speed.z = 0
        const from = {...this._at}, t = {...this.goal}, near = min(from.dist, t.dist)
        this._flight = {from, to: t, t: 0, long: long || clamp(0.55 + abs(Math.log(t.dist / from.dist)) * 0.3 + hypot(t.x - from.x, t.z - from.z) / near * 0.03, 0.6, 1.7)}
        this._viewer.setDirty()
    }

    /** goes there smoothly (or at once) */
    flyTo(to: Partial<View>, now = false, ease = 5.5) {
        this._flight = null
        Object.assign(this.goal, to)
        this._speed.x = this._speed.z = 0
        this._limit()
        this._ease = ease
        if (now) { Object.assign(this._at, this.goal); this._y = this.ground?.(this._at.x, this._at.z) ?? 0 }
        this._apply()
    }

    /** the ground under a point of the screen, for a view */
    private _ground(px: number, py: number, v: View): [number, number] {
        const r = this._canvas.getBoundingClientRect(), t = tan((this._camera.fov ?? 26) * PI / 360)
        const nx = ((px - r.left) / r.width * 2 - 1) * t * r.width / r.height, ny = (1 - (py - r.top) / r.height * 2) * t
        const cp = cos(v.pitch), sp = sin(v.pitch), sy = sin(v.yaw), cy = cos(v.yaw)
        // the camera's forward, right and up (it looks at (x, 0, z) from (sin yaw, -cos yaw) behind and above)
        const f = [-sy * cp, -sp, cy * cp], right = [-cy, 0, -sy], up = [-sy * sp, cp, cy * sp]
        const d = f.map((c, i) => c + right[i] * nx + up[i] * ny)
        const o = [v.x + sy * cp * v.dist, sp * v.dist, v.z - cy * cp * v.dist]
        // (toward the horizon the ground runs away: at most a few times the distance)
        const k = o[1] / max(0.12, -d[1])
        return [o[0] + d[0] * k, o[2] + d[2] * k]
    }

    private _hold(px: number, py: number) {
        if (!this._grab) return
        const [x, z] = this._ground(px, py, this.goal)
        this.goal.x += this._grab[0] - x
        this.goal.z += this._grab[1] - z
    }

    /** how flat one may look over the land (radians) */
    minPitch = 0.3
    private _limit() {
        const g = this.goal, b = this.bounds
        g.x = clamp(g.x, b.x0, b.x1)
        g.z = clamp(g.z, b.z0, b.z1)
        g.dist = clamp(g.dist, this.minDist, this.maxDist)
        g.pitch = clamp(g.pitch, this.minPitch, 1.45)
    }

    /** a finger that was at something else belongs to the view now (another one has come down) */
    adopt(id: number, x: number, y: number) { this.on = true; this._fingers.set(id, {x, y}); this._start() }
    private _start() {
        this._flight = null
        const f = [...this._fingers.values()]
        this._pinch = null
        if (!f.length) { this._grab = null; return }
        const [a, b] = f, mx = b ? (a.x + b.x) / 2 : a.x, my = b ? (a.y + b.y) / 2 : a.y
        // stop where it is, not where it was going
        Object.assign(this.goal, this._at)
        this._speed.x = this._speed.z = 0
        this._grab = this._ground(mx, my, this.goal)
        if (b) this._pinch = {span: max(20, hypot(a.x - b.x, a.y - b.y)), angle: atan2(b.y - a.y, b.x - a.x), dist: this.goal.dist, yaw: this.goal.yaw}
    }

    private _down = (e: PointerEvent) => {
        if (!this.on || this.yields?.(e)) return
        this.touched = true
        ;(document.activeElement as HTMLElement | null)?.blur?.()
        this._press = {x: e.clientX, y: e.clientY, moved: this._fingers.size > 0}
        const game = this.game?.()
        if (e.pointerType === 'mouse' && game && e.button === 0 && !e.altKey && !this._keys.has(' ')) return
        if (e.pointerType === 'mouse' && (game ? e.button === 0 && e.altKey : e.button === 2 || e.ctrlKey)) {
            Object.assign(this.goal, this._at)
            this._turn = {x: e.clientX, y: e.clientY, yaw: this.goal.yaw, pitch: this.goal.pitch}
            return
        }
        if (this._fingers.size >= 2) return
        this._fingers.set(e.pointerId, {x: e.clientX, y: e.clientY})
        this._last = {x: this._at.x, z: this._at.z, t: performance.now()}
        this._start()
    }

    private _move = (e: PointerEvent) => {
        const g = this.goal
        if (this._turn) {
            g.yaw = this._turn.yaw + (e.clientX - this._turn.x) * 0.006
            g.pitch = this._turn.pitch + (e.clientY - this._turn.y) * 0.004
            this._limit()
            this._now()
            return
        }
        const p = this._fingers.get(e.pointerId)
        if (!p) return
        if (hypot(e.clientX - this._press.x, e.clientY - this._press.y) > 8) this._press.moved = true
        p.x = e.clientX
        p.y = e.clientY
        const [a, b] = [...this._fingers.values()]
        if (b && this._pinch) {
            const span = max(20, hypot(a.x - b.x, a.y - b.y))
            let turn = atan2(b.y - a.y, b.x - a.x) - this._pinch.angle
            if (turn > PI) turn -= 2 * PI
            if (turn < -PI) turn += 2 * PI
            g.dist = clamp(this._pinch.dist * this._pinch.span / span, this.minDist, this.maxDist)
            // (a small twist is only an unsteady pinch)
            g.yaw = this._pinch.yaw - (abs(turn) > 0.12 ? turn - Math.sign(turn) * 0.12 : 0)
            this._hold((a.x + b.x) / 2, (a.y + b.y) / 2)
        } else this._hold(a.x, a.y)
        this._limit()
        const now = performance.now(), dt = now - this._last.t
        if (dt > 12) {
            const k = min(1, dt / 60)
            this._speed.x += ((g.x - this._last.x) / dt - this._speed.x) * k
            this._speed.z += ((g.z - this._last.z) / dt - this._speed.z) * k
            this._last = {x: g.x, z: g.z, t: now}
        }
        this._now()
    }

    private _up = (e: PointerEvent) => {
        if (e.pointerType === 'mouse') this._turn = null
        if (!this._fingers.delete(e.pointerId)) return
        const {x, z} = this._speed, late = performance.now() - this._last.t > 80
        const now = performance.now()
        if (!this._fingers.size && !this._press.moved && e.type === 'pointerup' && !this.game?.()) {
            // a second tap in the same place: closer
            if (now - this._tap.t < 320 && hypot(e.clientX - this._tap.x, e.clientY - this._tap.y) < 30) {
                const to = this.dives?.(e)
                if (to) this.dive(...to); else { this._zoom(e.clientX, e.clientY, 0.5); this._ease = 8 }
                this._tap.t = 0
            } else this._tap = {t: now, x: e.clientX, y: e.clientY}
        }
        if (this._fingers.size) this._start()
        else {
            this._grab = null
            this._pinch = null
            // the glide
            if (this._press.moved && !late) this._speed = {x, z}
            else this._speed = {x: 0, z: 0}
        }
    }

    /** a finger that was someone else's is the camera's now; and none is any more */
    take(id: number, x: number, y: number) { this._fingers.set(id, {x, y}); this._start() }
    drop() { this._fingers.clear(); this._speed = {x: 0, z: 0}; this._start() }

    /** nearer or farther by a factor, the ground at a point of the screen staying there */
    private _zoom(px: number, py: number, k: number) {
        const g = this.goal, at = this._ground(px, py, g)
        g.dist = clamp(g.dist * k, this.minDist, this.maxDist)
        const [x, z] = this._ground(px, py, g)
        g.x += at[0] - x
        g.z += at[1] - z
        this._speed.x = this._speed.z = 0
        this._limit()
        this._viewer.setDirty()
    }

    private _device = {wheelDevice: null as 'mouse' | 'trackpad' | null}
    private _wheel = (e: WheelEvent) => {
        if (!this.on) return
        e.preventDefault()
        this.touched = true
        this._flight = null
        const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
        this._ease = 16
        if (e.ctrlKey) return this._zoom(e.clientX, e.clientY, exp(clamp(e.deltaY * px, -60, 60) * 0.012))
        // (the game's own way to tell a trackpad from a wheel: view/camera.ts)
        if ((this.wheels === 'auto' ? RtsCamera.prototype.wheelSource.call(this._device as unknown as RtsCamera, e) === 'mouse' : this.wheels === 'zoom')) return this._zoom(e.clientX, e.clientY, exp(clamp(e.deltaY * px, -240, 240) * 0.0016))
        const g = this.goal, r = this._canvas.getBoundingClientRect(), mx = r.left + r.width / 2, my = r.top + r.height / 2
        const a = this._ground(mx, my, g), b = this._ground(mx + e.deltaX * px, my + e.deltaY * px, g)
        g.x += b[0] - a[0]
        g.z += b[1] - a[1]
        this._limit()
        this._viewer.setDirty()
    }

    /** the camera where the hand has put it, without easing */
    private _now() {
        this._ease = 16
        Object.assign(this._at, this.goal)
        this._apply()
    }

    private _apply() {
        const v = this._at, c = this._camera, cp = cos(v.pitch), dist = v.dist + this._out
        c.target.set(v.x, this._y, v.z)
        c.position.set(v.x + sin(v.yaw) * cp * dist, this._y + sin(v.pitch) * dist, v.z - cos(v.yaw) * cp * dist)
        if (this.over) c.position.y = max(c.position.y, this.over(c.position.x, c.position.z))
        c.setDirty()
    }

    /** out of what it would stand in, quickly; and back in again slowly. Whether that moved it */
    private _clears(dt: number): boolean {
        const v = this._at, near = this.solids && v.dist < 45, cp = cos(v.pitch), need = near ? clearOf(this.solids!(v.x, v.z, v.dist + 14), v.x, this._y, v.z, [sin(v.yaw) * cp, sin(v.pitch), -cos(v.yaw) * cp], v.dist, min(v.dist, this.minDist)) - v.dist : 0, by = need - this._out
        if (abs(by) < 0.004) return false
        this._out += by * (1 - exp(-dt * (by > 0 ? 14 : 4)))
        return true
    }

    private _frame = () => {
        const now = performance.now(), dt = min(0.05, (now - this._time) / 1000), g = this.goal, v = this._at
        this._time = now
        const moved = this.on && this._clears(dt)
        const go = this._flight
        if (go) {
            go.t = min(1, go.t + dt / go.long)
            // (the place under it moves as fast as it is seen to: far away much, close by little)
            const s = go.t * go.t * go.t * (go.t * (go.t * 6 - 15) + 10), k = go.to.dist / go.from.dist, by = abs(k - 1) < 0.02 ? s : (k ** s - 1) / (k - 1)
            v.dist = go.from.dist * k ** s
            for (const n of ['x', 'z'] as const) v[n] = go.from[n] + (go.to[n] - go.from[n]) * by
            for (const n of ['yaw', 'pitch'] as const) v[n] = go.from[n] + (go.to[n] - go.from[n]) * s
            this._y += ((this.ground?.(v.x, v.z) ?? 0) - this._y) * (1 - exp(-dt * 9))
            if (go.t >= 1) this._flight = null
            this._apply()
            return
        }
        if (!this.on) return
        // (the picture's edge, only where nothing lies over it)
        const o = this._over, r = o.on && this.edge && this.game?.() && !this._fingers.size && !this._turn && document.elementFromPoint(o.x, o.y) === this._canvas ? this._canvas.getBoundingClientRect() : null
        const side = r ? +(o.x >= r.right - 6) - +(o.x <= r.left + 6) : 0, on = r ? +(o.y <= r.top + 6) - +(o.y >= r.bottom - 6) : 0
        if (this._keys.size || side || on) {
            this.touched = true
            const k = this._keys, right = +(k.has('arrowright') || k.has('d')) - +(k.has('arrowleft') || k.has('a')) || side, ahead = +(k.has('arrowup') || k.has('w')) - +(k.has('arrowdown') || k.has('s')) || on
            const step = g.dist * 0.7 * dt * (k.has('shift') ? 2 : 1)
            g.x += (-cos(g.yaw) * right - sin(g.yaw) * ahead) * step
            g.z += (-sin(g.yaw) * right + cos(g.yaw) * ahead) * step
            g.yaw += (+k.has('e') - +k.has('q')) * 1.2 * dt
            g.dist *= exp((+k.has('-') - +(k.has('+') || k.has('='))) * 1.4 * dt)
            this._limit()
        }
        if (!this._fingers.size && (this._speed.x || this._speed.z)) {
            g.x += this._speed.x * dt * 1000
            g.z += this._speed.z * dt * 1000
            const f = exp(-dt * 4.5)
            this._speed.x *= f
            this._speed.z *= f
            if (hypot(this._speed.x, this._speed.z) * 1000 < g.dist * 0.004) this._speed.x = this._speed.z = 0
            this._limit()
        }
        const far = max(abs(g.x - v.x), abs(g.z - v.z)) / g.dist + abs(g.dist - v.dist) / g.dist + abs(g.yaw - v.yaw) + abs(g.pitch - v.pitch)
        const rise = (this.ground?.(v.x, v.z) ?? 0) - this._y
        if (far < 1e-5 && abs(rise) < 1e-3) { if (moved) this._apply(); return }
        this._y += abs(rise) < 1e-3 ? rise : rise * (1 - exp(-dt * 7))
        const k = far < 4e-4 ? 1 : 1 - exp(-dt * this._ease)
        for (const n of ['x', 'z', 'yaw', 'pitch'] as const) v[n] += (g[n] - v[n]) * k
        v.dist *= (g.dist / v.dist) ** k
        this._apply()
    }
}
