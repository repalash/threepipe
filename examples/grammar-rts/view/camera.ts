import {type ICamera, Vector3} from 'threepipe'

// The strategy camera: it looks at a point on the ground from a distance (zoom), a turn (yaw) and a pitch that
// steepens as it zooms out. It pans by the keys (WASD, arrows), the screen's edges, a middle- or space-drag and touch,
// turns by Q/E, Alt-drag or two fingers, zooms by the wheel or a pinch, stays within the map, and eases to where it is
// sent (a minimap click, a notification). It moves the camera itself (the viewer's orbit controls are off).

export interface CameraState {x: number, z: number, distance: number, yaw: number}

export class RtsCamera {
    x: number
    z: number
    distance = 58
    yaw = Math.PI * 0.25
    /** where it eases to */
    goal: CameraState
    minDistance = 16
    maxDistance = 150
    edgePan = true
    keys = new Set<string>()
    private _pointer = {x: -1, y: -1, inside: false}
    groundAt: (x: number, z: number) => number = () => 0
    /** a shake (a collapse near, a stone's blow), decaying */
    private _shake = 0

    constructor(private _camera: ICamera, private _canvas: HTMLCanvasElement, private _size: number, x: number, z: number) {
        this.x = x
        this.z = z
        this.goal = {x, z, distance: this.distance, yaw: this.yaw}
        _canvas.addEventListener('pointermove', e => { this._pointer.x = e.clientX; this._pointer.y = e.clientY; this._pointer.inside = true })
        _canvas.addEventListener('pointerleave', () => { this._pointer.inside = false })
        _canvas.addEventListener('wheel', e => {
            e.preventDefault()
            const k = Math.exp(Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY) / 100, 3) * 0.13)
            this.goal.distance = Math.min(this.maxDistance, Math.max(this.minDistance, this.goal.distance * k))
        }, {passive: false})
    }

    /**
     * The pitch near (at the least distance) and far (at the most), and how it goes between (t^curve). At the default
     * distance (58 m) it is 0.74 rad (42° down): the walls and windows under the eaves show (at 55° they hid)
     */
    pitchNear = 0.55
    pitchFar = 1.14
    pitchCurve = 1

    /** The pitch (radians down from the horizon): lower when close, steeper far out */
    get pitch() {
        const t = (this.distance - this.minDistance) / (this.maxDistance - this.minDistance)
        return this.pitchNear + (this.pitchFar - this.pitchNear) * Math.pow(Math.max(0, t), this.pitchCurve)
    }

    /** The camera's forward and right on the ground */
    axes(): [Vector3, Vector3] {
        const f = new Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
        const r = new Vector3(-f.z, 0, f.x)
        return [f, r]
    }

    /** Pans by screen pixels (a drag): the ground under the pointer follows it */
    panPixels(dx: number, dy: number) {
        const k = this.distance * 0.0016
        const [f, r] = this.axes()
        this.goal.x -= (r.x * dx - f.x * dy) * k
        this.goal.z -= (r.z * dx - f.z * dy) * k
        this.x = this.goal.x
        this.z = this.goal.z
        this._clamp()
    }

    rotate(d: number) {
        this.goal.yaw += d
    }

    zoomBy(k: number) {
        this.goal.distance = Math.min(this.maxDistance, Math.max(this.minDistance, this.goal.distance * k))
    }

    /** Shakes the view a little (strength 0..1), less the further the cause is from the view's centre */
    shake(strength: number, x?: number, z?: number) {
        const d = x === undefined ? 0 : Math.hypot(x - this.x, z! - this.z)
        const k = Math.max(0, 1 - d / (this.distance * 1.2))
        this._shake = Math.min(1, this._shake + strength * k)
    }

    /** Eases to look at (x, z) */
    lookAt(x: number, z: number, distance?: number) {
        this.goal.x = x
        this.goal.z = z
        if (distance) this.goal.distance = distance
    }

    /** Jumps there (a new game) */
    jump(x: number, z: number) {
        this.x = this.goal.x = x
        this.z = this.goal.z = z
        this.distance = this.goal.distance
        this.yaw = this.goal.yaw
    }

    private _clamp() {
        const m = 6
        this.goal.x = Math.min(this._size - m, Math.max(m, this.goal.x))
        this.goal.z = Math.min(this._size - m, Math.max(m, this.goal.z))
        this.x = Math.min(this._size - m, Math.max(m, this.x))
        this.z = Math.min(this._size - m, Math.max(m, this.z))
    }

    /** Moves the camera for a frame of `dt` seconds */
    update(dt: number) {
        const keys = this.keys
        const [f, r] = this.axes()
        let mx = 0, mz = 0
        if (keys.has('w') || keys.has('arrowup')) { mx += f.x; mz += f.z }
        if (keys.has('s') || keys.has('arrowdown')) { mx -= f.x; mz -= f.z }
        if (keys.has('d') || keys.has('arrowright')) { mx += r.x; mz += r.z }
        if (keys.has('a') || keys.has('arrowleft')) { mx -= r.x; mz -= r.z }
        if (this.edgePan && this._pointer.inside && document.pointerLockElement === null) {
            const rect = this._canvas.getBoundingClientRect(), e = 6
            if (this._pointer.x <= rect.left + e) { mx -= r.x; mz -= r.z }
            if (this._pointer.x >= rect.right - e) { mx += r.x; mz += r.z }
            if (this._pointer.y <= rect.top + e) { mx += f.x; mz += f.z }
            if (this._pointer.y >= rect.bottom - e) { mx -= f.x; mz -= f.z }
        }
        if (keys.has('q')) this.goal.yaw += dt * 1.6
        if (keys.has('e')) this.goal.yaw -= dt * 1.6
        if (keys.has('=') || keys.has('+')) this.zoomBy(1 - dt * 1.2)
        if (keys.has('-')) this.zoomBy(1 + dt * 1.2)
        if (mx || mz) {
            const l = Math.hypot(mx, mz)
            const speed = (this.distance * 0.9 + 18) * dt * (keys.has('shift') ? 2 : 1)
            this.goal.x += mx / l * speed
            this.goal.z += mz / l * speed
        }
        this._clamp()
        const k = 1 - Math.exp(-dt * 9)
        this.x += (this.goal.x - this.x) * k
        this.z += (this.goal.z - this.z) * k
        this.distance += (this.goal.distance - this.distance) * k
        this.yaw += (this.goal.yaw - this.yaw) * k
        this._shake = Math.max(0, this._shake - dt * 2.2)
        this.apply()
    }

    apply() {
        const p = this.pitch, d = this.distance
        const y0 = this.groundAt(this.x, this.z)
        const cam = this._camera
        cam.position.set(this.x + Math.sin(this.yaw) * Math.cos(p) * d, y0 + Math.sin(p) * d, this.z + Math.cos(this.yaw) * Math.cos(p) * d)
        cam.target.set(this.x, y0, this.z)
        if (this._shake > 0) {
            const a = this._shake * this._shake * d * 0.006, t = performance.now() / 1000
            cam.position.x += Math.sin(t * 61) * a
            cam.position.y += Math.sin(t * 47 + 1) * a
            cam.position.z += Math.cos(t * 53) * a
        }
        cam.lookAt(cam.target)
        cam.setDirty()
    }

    get state(): CameraState {
        return {x: this.x, z: this.z, distance: this.distance, yaw: this.yaw}
    }
}
