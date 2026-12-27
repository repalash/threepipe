import {type ICamera, Vector3} from 'threepipe'

// Turning a thing round to look at it: a drag turns and tilts, a wheel or two fingers bring it nearer, two fingers or the right
// button move it aside. It eases to where it is sent, until it is touched. (The field has a map's controls:
// ../board/map-controls.ts.) The easing is the Meadow house editor's (motion.js, MIT, Palash Bansal).
export class Orbit {
    on = false
    middle = new Vector3()
    turn = 0.6
    tilt = 0.42
    far = 5
    /** the middle of what is free of panels, over the middle of the picture: a share of its height */
    shift = 0
    /** moved by hand since it was last sent somewhere */
    touched = false
    /** as near and as far as one can go, times where it began */
    private _start = 5
    private _fingers = new Map<number, {x: number, y: number}>()
    private _span = 0
    private _mid = {x: 0, y: 0}
    private _aside = false
    private _flight = 0

    constructor(private _camera: ICamera, private _canvas: HTMLElement, private _changed: () => void) {
        const canvas = _canvas
        canvas.addEventListener('contextmenu', e => { if (this.on) e.preventDefault() })
        canvas.addEventListener('pointerdown', e => {
            if (!this.on) return
            this.stop()
            canvas.setPointerCapture(e.pointerId)
            this._fingers.set(e.pointerId, {x: e.clientX, y: e.clientY})
            this._aside = e.button === 2 || e.button === 1 || e.shiftKey
            this._measure()
        })
        canvas.addEventListener('pointermove', e => {
            const f = this._fingers.get(e.pointerId)
            if (!this.on || !f) return
            const dx = e.clientX - f.x, dy = e.clientY - f.y
            if (!dx && !dy) return
            Object.assign(f, {x: e.clientX, y: e.clientY})
            this.touched = true
            if (this._fingers.size === 1 && !this._aside) {
                this.turn += dx * 0.009
                this.tilt = Math.min(1.5, Math.max(-0.5, this.tilt + dy * 0.007))
            } else if (this._fingers.size === 1) this._move(dx, dy)
            else {
                const s = this._span, m = this._mid
                this._measure()
                if (s > 0 && this._span > 0) this._nearer(s / this._span)
                this._move(this._mid.x - m.x, this._mid.y - m.y)
            }
            this._changed()
        })
        const off = (e: PointerEvent) => { this._fingers.delete(e.pointerId); this._measure() }
        canvas.addEventListener('pointerup', off)
        canvas.addEventListener('pointercancel', off)
        canvas.addEventListener('wheel', e => { if (!this.on) return; e.preventDefault(); this.stop(); this.touched = true; this._nearer(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.012 : 0.004))); this._changed() }, {passive: false})
    }

    private _measure() { const [a, b] = [...this._fingers.values()]; this._span = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; if (a) this._mid = b ? {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2} : {x: a.x, y: a.y} }
    private _nearer(k: number) { this.far = Math.min(this._start * 3, Math.max(this._start * 0.25, this.far * k)) }
    /** metres for a dot of the screen, where the middle is */
    private get _dot() { return 2 * this.far * Math.tan((this._camera.fov ?? 20) * Math.PI / 360) / Math.max(1, this._canvas.clientHeight) }
    private _up() { return new Vector3(-Math.sin(this.turn) * Math.sin(this.tilt), Math.cos(this.tilt), Math.cos(this.turn) * Math.sin(this.tilt)) }
    private _move(dx: number, dy: number) { this.middle.addScaledVector(new Vector3(Math.cos(this.turn), 0, Math.sin(this.turn)), dx * this._dot).addScaledVector(this._up(), dy * this._dot) }

    stop() { cancelAnimationFrame(this._flight); this._flight = 0 }
    /** To look at this. `ease`: it goes there; a turn and a tilt only when they are given */
    frame(middle: Vector3, far: number, turn?: number, tilt?: number, ease = false) {
        this.stop()
        this.touched = false
        this._start = far
        const from = {m: this.middle.clone(), f: this.far, t: this.turn, p: this.tilt}, to = {m: middle.clone(), f: far, t: turn ?? this.turn, p: tilt ?? this.tilt}
        // (the short way round)
        from.t = to.t + Math.atan2(Math.sin(from.t - to.t), Math.cos(from.t - to.t))
        const set = (k: number) => { this.middle.lerpVectors(from.m, to.m, k); this.far = from.f + (to.f - from.f) * k; this.turn = from.t + (to.t - from.t) * k; this.tilt = from.p + (to.p - from.p) * k }
        if (!ease || matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) { set(1); return }
        let start = 0
        const step = (now: number) => { start ||= now; const t = Math.min(1, (now - start) / 445); set(t * t * (3 - 2 * t)); this._changed(); this._flight = t < 1 ? requestAnimationFrame(step) : 0 }
        this._flight = requestAnimationFrame(step)
    }

    apply() {
        const c = this._camera, p = this.tilt, m = this.middle.clone().addScaledVector(this._up(), this.shift * 2 * this.far * Math.tan((c.fov ?? 20) * Math.PI / 360))
        c.target.copy(m)
        c.position.set(m.x + Math.sin(this.turn) * Math.cos(p) * this.far, m.y + Math.sin(p) * this.far, m.z - Math.cos(this.turn) * Math.cos(p) * this.far)
        c.setDirty()
    }
}
