import {type ICamera, Vector3} from 'threepipe'

// Turning a thing round to look at it: a drag turns and tilts, a wheel or two fingers bring it nearer. (The field has a
// map's controls: ../board/map-controls.ts.)
export class Orbit {
    on = false
    middle = new Vector3()
    turn = 0.6
    tilt = 0.42
    far = 5
    /** as near and as far as one can go, times where it began */
    private _start = 5
    private _fingers = new Map<number, {x: number, y: number}>()
    private _span = 0

    constructor(private _camera: ICamera, canvas: HTMLElement, private _changed: () => void) {
        canvas.addEventListener('pointerdown', e => {
            if (!this.on) return
            canvas.setPointerCapture(e.pointerId)
            this._fingers.set(e.pointerId, {x: e.clientX, y: e.clientY})
            this._span = this._apart()
        })
        canvas.addEventListener('pointermove', e => {
            const f = this._fingers.get(e.pointerId)
            if (!this.on || !f) return
            const dx = e.clientX - f.x, dy = e.clientY - f.y
            Object.assign(f, {x: e.clientX, y: e.clientY})
            if (this._fingers.size === 1) {
                this.turn += dx * 0.009
                this.tilt = Math.min(1.5, Math.max(-0.5, this.tilt + dy * 0.007))
            } else {
                const s = this._apart()
                if (this._span > 0 && s > 0) this._nearer(this._span / s)
                this._span = s
            }
            this._changed()
        })
        const off = (e: PointerEvent) => { this._fingers.delete(e.pointerId); this._span = this._apart() }
        canvas.addEventListener('pointerup', off)
        canvas.addEventListener('pointercancel', off)
        canvas.addEventListener('wheel', e => { if (!this.on) return; e.preventDefault(); this._nearer(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.012 : 0.004))); this._changed() }, {passive: false})
    }

    private _apart() { const [a, b] = [...this._fingers.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0 }
    private _nearer(k: number) { this.far = Math.min(this._start * 3, Math.max(this._start * 0.25, this.far * k)) }

    frame(middle: Vector3, far: number, turn?: number, tilt?: number) {
        this.middle.copy(middle)
        this.far *= far / this._start
        this._start = far
        if (turn !== undefined) { this.turn = turn; this.far = far }
        if (tilt !== undefined) this.tilt = tilt
    }

    apply() {
        const c = this._camera, m = this.middle, p = this.tilt
        c.target.copy(m)
        c.position.set(m.x + Math.sin(this.turn) * Math.cos(p) * this.far, m.y + Math.sin(p) * this.far, m.z - Math.cos(this.turn) * Math.cos(p) * this.far)
        c.setDirty()
    }
}
