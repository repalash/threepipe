import {type ICamera, type PerspectiveCamera, Ray, Vector3} from 'threepipe'
import type {Field} from '../field/field.js'
import {pace, type Shaping} from '../field/sculpt.js'
import {Pen} from './pen.js'

// The hand that shapes the land. It works for as long as it is held, so much a second, each frame; how wide it is goes by the view, so it
// feels the same near and far. While the ground rises under it, it stays where it is instead of creeping up the new slope. (After the
// editor of Shadeland, MIT, https://github.com/xikhar/shadeland.)

/** what each does, what Shift makes of it, and which way its arrow points */
export const SHAPINGS: Record<Shaping, {name: string, key: string, does: string, other: Shaping, arrow: 'up' | 'down' | 'along' | 'level' | 'wave'}> = {
    raise: {name: 'Raise', key: '1', does: 'Hold to pull the land up', other: 'lower', arrow: 'up'}, lower: {name: 'Dig', key: '2', does: 'Hold to dig down', other: 'raise', arrow: 'down'},
    push: {name: 'Push', key: '3', does: 'Drag to move the land', other: 'smooth', arrow: 'along'}, smooth: {name: 'Smooth', key: '4', does: 'Rub to soften it', other: 'smooth', arrow: 'wave'},
    flatten: {name: 'Flatten', key: '5', does: 'Levels to where you start', other: 'smooth', arrow: 'level'}, cliff: {name: 'Cliff', key: '6', does: 'Lifts a steep plateau', other: 'smooth', arrow: 'up'}, roughen: {name: 'Roughen', key: '7', does: 'Adds bumps and hollows', other: 'smooth', arrow: 'wave'},
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), lerp = (a: number, b: number, t: number) => a + (b - a) * t

export interface ShaperDesk {canvas: HTMLCanvasElement, camera: ICamera, field: Field, /** how far off the camera is from what it looks at */ far(): number, over: HTMLElement, stir(): void}

export class Shaper {
    readonly pen: Pen
    how: Shaping | null = null
    /** 0 to 1: a share of the view; how strongly; how high a cliff */
    size = 0.6
    strength = 0.5
    high = 6
    private _at = {x: 0, y: 0, inside: false, shift: false, touch: false}
    private _b = {x: 0, y: 0, z: 0, on: false}
    private _stroke: {x: number, z: number, level: number, time: number, at: number} | null = null
    private _last: Ray | null = null
    /** where one let go: the next press goes on there, until the hand has moved on */
    private _rest: {x: number, y: number} | null = null
    private _r = 0
    private _press = 0
    private _tag = document.createElement('div')

    constructor(private _d: ShaperDesk) {
        this.pen = new Pen((x, z) => _d.field.land.height(x, z))
        this._tag.className = 's-hand'
        this._tag.innerHTML = '<i></i><b></b>'
        this._tag.hidden = true
        _d.over.append(this._tag)
    }
    get busy() { return !!this._stroke }
    private get _view() { return this._d.canvas.getBoundingClientRect() }
    private get _tan() { return Math.tan((this._d.camera as unknown as PerspectiveCamera).fov * Math.PI / 360) }
    /** how far round it reaches, metres */
    get radius() { return clamp(0.04 * 15 ** this.size * Math.max(this._d.far() * this._tan, 1.5) * 1.5, 0.7, 34) }
    /** the one that works now: with Shift another */
    get now(): Shaping | null { return this.how && (this._at.shift ? SHAPINGS[this.how].other : this.how) }

    private _ray(): Ray { const r = this._view, from = this._d.camera.getWorldPosition(new Vector3()); return new Ray(from, new Vector3((this._at.x - r.left) / r.width * 2 - 1, 1 - (this._at.y - r.top) / r.height * 2, 0.5).unproject(this._d.camera as any).sub(from).normalize()) }
    private _plane(ray: Ray, y: number): {x: number, z: number, t: number} | null { const t = (y - ray.origin.y) / ray.direction.y; return t > 0 && t < 900 ? {x: ray.origin.x + ray.direction.x * t, z: ray.origin.z + ray.direction.z * t, t} : null }

    track(e: PointerEvent) { Object.assign(this._at, {x: e.clientX, y: e.clientY, inside: true, shift: e.shiftKey, touch: e.pointerType === 'touch'}) }
    shift(on: boolean) { this._at.shift = on }
    leave() { this._at.inside = false }
    down(e: PointerEvent): boolean {
        this.track(e)
        this._aim()
        if (!this._b.on) return false
        this._rest = null
        this._last = this._ray()
        this._d.field.shapeBegin()
        this._stroke = {x: this._b.x, z: this._b.z, level: this._b.y, time: 0, at: performance.now()}
        return true
    }
    /** let go; `done` once the ground lies: whether anything is other than before */
    up(done: (some: boolean) => void, /** it was not meant: a second finger came */ no = false) {
        const s = this._stroke
        if (!s) return
        // (a press shorter than a frame still does a tap's worth)
        if (s.time < 0.08 && !no) this._work(0.08 - s.time)
        this._stroke = null
        this._rest = this._at.touch ? null : {x: this._at.x, y: this._at.y}
        if (this._at.touch) this._at.inside = false
        this._d.field.shapeEnd(done)
    }
    stop() { if (this._stroke) this.up(() => { /* as it is */ }); this.how = null; this.pen.hide(); this._tag.hidden = true; this._d.field.cool() }

    private _aim() {
        const ray = this._ray(), b = this._b, r = this._view, land = this._d.field.land, hit = this._d.field.under((this._at.x - r.left) / r.width * 2 - 1, 1 - (this._at.y - r.top) / r.height * 2)
        b.on = !!this.how && (this._at.inside || !!this._stroke)
        if (this._rest && Math.hypot(this._at.x - this._rest.x, this._at.y - this._rest.y) > 6) this._rest = null
        if (this._rest) { b.y = land.height(b.x, b.z); this._last = ray; return }
        const was = this._stroke && this._last && this._plane(this._last, b.y), is = was && this._plane(ray, b.y)
        if (was && is) {
            // (it goes as far as the hand goes, and finds its way back under it as the hand travels)
            const dx = is.x - was.x, dz = is.z - was.z, travel = Math.hypot(dx, dz) * r.height / (2 * is.t * this._tan), pull = hit ? 1 - Math.exp(-travel / 130) : 0
            b.x = lerp(b.x + dx, hit?.x ?? b.x, pull)
            b.z = lerp(b.z + dz, hit?.z ?? b.z, pull)
        } else if (hit) { b.x = hit.x; b.z = hit.z } else if (!this._stroke) b.on = false
        const half = land.like.size / 2 - 1
        b.x = clamp(b.x, -half, half)
        b.z = clamp(b.z, -half, half)
        b.y = land.height(b.x, b.z)
        this._last = ray
    }
    private _work(dt: number) {
        const s = this._stroke!, now = this.now!, r = this.radius, dx = this._b.x - s.x, dz = this._b.z - s.z, moved = Math.hypot(dx, dz), n = Math.min(3, Math.ceil(moved / (r * 0.6)) || 1)
        for (let k = 1; k <= n; k++) this._d.field.shape({tool: now, x: s.x + dx * k / n, z: s.z + dz * k / n, radius: r, strength: pace(now, r, this.strength), dt: dt / n, level: now === 'cliff' ? s.level + this.high : s.level, dx: dx / n, dz: dz / n})
        s.x = this._b.x
        s.z = this._b.z
        s.time += dt
    }
    /** each frame */
    step(dt: number) {
        if (!this.how) return
        this._aim()
        const b = this._b, s = this._stroke
        // (a finger waits a moment: with a second one it moves the view)
        if (s && b.on) { if (!this._at.touch || performance.now() - s.at > 90) this._work(Math.min(dt, 0.05)) } else if (b.on) this._d.field.warm(b.x, b.z, this.radius * 1.3)
        this._tag.hidden = !b.on
        if (!b.on) { this.pen.hide(); return }
        // (it goes to another size softly, and gives a little as one presses)
        this._r = this._r ? lerp(this._r, this.radius, 1 - Math.exp(-dt * 18)) : this.radius
        this._press = lerp(this._press, s ? 1 : 0, 1 - Math.exp(-dt * 16))
        const eye = this._d.camera.getWorldPosition(new Vector3()), view = this._view, away = eye.distanceTo(new Vector3(b.x, b.y, b.z))
        this.pen.draw(b.x, b.z, this._r * (1 - 0.035 * this._press), 2 * away * this._tan / view.height)
        const v = new Vector3(b.x, this._d.field.land.height(b.x, b.z), b.z).project(this._d.camera as any), o = this._d.over.getBoundingClientRect(), now = this.now!
        this._tag.style.transform = `translate(${view.left - o.left + (v.x + 1) / 2 * view.width}px, ${view.top - o.top + (1 - v.y) / 2 * view.height}px)`
        this._tag.dataset.arrow = SHAPINGS[now].arrow
        this._tag.classList.toggle('works', !!s)
        const by = s ? this._d.field.land.height(b.x, b.z) - s.level : 0, text = s && Math.abs(by) > 0.05 ? `${by > 0 ? '+' : '−'}${Math.abs(by).toFixed(1)} m` : ''
        const label = this._tag.lastElementChild as HTMLElement
        if (label.textContent !== text) label.textContent = text
        this._d.stir()
    }
}
