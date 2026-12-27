import {type ICamera, Vector3} from 'threepipe'

// The strategy camera: it looks at a point on the ground from a distance (zoom), a turn (yaw) and a pitch that
// steepens as it zooms out. It pans by the keys (WASD, arrows), the screen's edges, a right-, middle- or space-drag, a
// trackpad's two-finger scroll and touch,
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
        _canvas.addEventListener('wheel', e => this.wheel(e), {passive: false})
    }

    /** What the scroll wheel does: 'auto' (a trackpad's two-finger scroll pans, a mouse wheel zooms), or always one */
    wheelMode: 'auto' | 'zoom' | 'pan' = 'auto'
    /** the device the wheel events came from, as last told apart for sure (kept in the page's storage) */
    wheelDevice: 'mouse' | 'trackpad' | null = (() => { try { const v = localStorage.getItem('gablecrown.wheelDevice'); return v === 'mouse' || v === 'trackpad' ? v : null } catch { return null } })()

    /**
     * Which device a wheel event came from. Sure signs: lines or pages (deltaMode 1, 2) are a mouse wheel; a sideways
     * part (deltaX) or a fraction of a pixel is a trackpad. Else a large whole step (≥ 50 px, as Chrome's and Firefox's
     * wheel notches) is a mouse, a small one the device last known for sure (a trackpad if none)
     */
    wheelSource(e: {deltaMode: number, deltaX: number, deltaY: number}): 'mouse' | 'trackpad' {
        let sure: 'mouse' | 'trackpad' | null = null
        if (e.deltaMode !== 0) sure = 'mouse'
        else if (e.deltaX !== 0 || !Number.isInteger(e.deltaY)) sure = 'trackpad'
        if (sure) {
            if (sure !== this.wheelDevice) { this.wheelDevice = sure; try { localStorage.setItem('gablecrown.wheelDevice', sure) } catch { /* no storage (sandboxed) */ } }
            return sure
        }
        return Math.abs(e.deltaY) >= 50 ? 'mouse' : this.wheelDevice ?? 'trackpad'
    }

    /**
     * A wheel event: a pinch (ctrlKey, as macOS sends it) zooms by its amount; a trackpad's two-finger scroll pans (the
     * ground follows the fingers); a mouse wheel zooms by notches. Settings' "Scroll wheel" can make it always zoom or pan
     */
    wheel(e: WheelEvent | {deltaMode: number, deltaX: number, deltaY: number, ctrlKey: boolean, preventDefault?: () => void}) {
        e.preventDefault?.()
        if (e.ctrlKey) {
            this.zoomBy(Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * 0.01))))
            return
        }
        const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
        const mode = this.wheelMode !== 'auto' ? this.wheelMode : this.wheelSource(e) === 'trackpad' ? 'pan' : 'zoom'
        if (mode === 'pan') { this.panPixels(-e.deltaX * px, -e.deltaY * px); return }
        const d = e.deltaY * px
        const k = Math.exp(Math.sign(d) * Math.min(Math.abs(d) / 100, 3) * 0.13)
        this.goal.distance = Math.min(this.maxDistance, Math.max(this.minDistance, this.goal.distance * k))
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

    // ── Touch: the view follows the fingers at once (no easing), and glides on after a flick

    /** the glide after a flick (m/s on the ground), slowing */
    private _fling = {x: 0, z: 0}

    /** Moves the view by a ground offset at once (a finger's drag: the ground under it follows it) */
    panWorld(dx: number, dz: number) {
        this.goal.x += dx
        this.goal.z += dz
        this.x = this.goal.x
        this.z = this.goal.z
        this._clamp()
    }

    /** Zooms by `k` at once round a ground point (a pinch: the point between the fingers stays under them) */
    zoomAt(k: number, gx: number, gz: number) {
        const d0 = this.goal.distance, d1 = Math.min(this.maxDistance, Math.max(this.minDistance, d0 * k)), f = d1 / d0
        this.goal.distance = this.distance = d1
        this.goal.x = this.x = gx + (this.x - gx) * f
        this.goal.z = this.z = gz + (this.z - gz) * f
        this._clamp()
    }

    /** Turns by `d` radians at once round a ground point (a twist: the point between the fingers stays put) */
    rotateAt(d: number, gx: number, gz: number) {
        this.goal.yaw = this.yaw = this.yaw + d
        // the view's centre turned round the point the other way (the ground turns with the fingers)
        const c = Math.cos(-d), s = Math.sin(-d), ox = this.x - gx, oz = this.z - gz
        this.goal.x = this.x = gx + ox * c - oz * s
        this.goal.z = this.z = gz + ox * s + oz * c
        this._clamp()
    }

    /** A flick's glide: the ground's velocity at the finger's lift (m/s) */
    fling(vx: number, vz: number) {
        const v = Math.hypot(vx, vz), max = 60 + this.distance * 2
        const k = v > max ? max / v : 1
        this._fling.x = vx * k
        this._fling.z = vz * k
    }

    /** Stops a glide (a finger down) */
    hold() {
        this._fling.x = this._fling.z = 0
    }

    /** The default turn and zoom (the reset-view button), where it looks now */
    reset() {
        this.hold()
        this.goal.yaw = Math.round((this.goal.yaw - Math.PI * 0.25) / (Math.PI * 2)) * Math.PI * 2 + Math.PI * 0.25
        this.goal.distance = 58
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

    /** At rest: where it was sent, no key held, no glide, no shake (a still view need not be drawn again) */
    get settled() {
        const g = this.goal, e = 1e-3
        return !this.keys.size && !this._fling.x && !this._fling.z && this._shake <= 0 &&
            Math.abs(g.x - this.x) < e && Math.abs(g.z - this.z) < e && Math.abs(g.distance - this.distance) < e && Math.abs(g.yaw - this.yaw) < 1e-4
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
        // (the edge only while the pointer is on the game itself: not over the top bar, the panels or a menu)
        if (this.edgePan && this._pointer.inside && document.pointerLockElement === null && document.elementFromPoint?.(this._pointer.x, this._pointer.y) === this._canvas) {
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
            // (the edge alone a little slower than the keys: about a screen's width in a second and a half)
            const edge = !(keys.has('w') || keys.has('a') || keys.has('s') || keys.has('d') || keys.has('arrowup') || keys.has('arrowdown') || keys.has('arrowleft') || keys.has('arrowright'))
            const speed = (this.distance * (edge ? 0.6 : 0.9) + (edge ? 12 : 18)) * dt * (keys.has('shift') ? 2 : 1)
            this.goal.x += mx / l * speed
            this.goal.z += mz / l * speed
        }
        if (this._fling.x || this._fling.z) {
            this.goal.x += this._fling.x * dt
            this.goal.z += this._fling.z * dt
            this.x += this._fling.x * dt
            this.z += this._fling.z * dt
            const decay = Math.exp(-dt * 3.2)
            this._fling.x *= decay
            this._fling.z *= decay
            if (Math.hypot(this._fling.x, this._fling.z) < 0.3) this.hold()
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
