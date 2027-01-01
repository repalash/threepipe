import {ThreeViewer, Vector3} from 'threepipe'

/** A critically damped spring toward a target (no overshoot), per axis. */
class Spring {
    v = 0
    constructor(public x: number, public omega: number) {}
    step(target: number, dt: number) {
        const w = this.omega
        // exact solution of x'' = w^2 (t - x) - 2 w x' over dt (stable for any dt)
        const e = Math.exp(-w * dt), d = this.x - target
        const c = this.v + w * d
        this.x = target + (d + c * dt) * e
        this.v = (this.v - w * c * dt) * e
        return this.x
    }
}

const DEG = Math.PI / 180

/**
 * A film camera shot (GameCamera mode 'shot'): a view of the car from a fixed direction, at a fixed framing, with
 * critically damped springs. Angles in degrees: yaw swings the camera ahead of the car (positive) or behind it
 * (negative) from the side view; pitch raises it (negative looks up at the car).
 */
export interface Shot {
    yaw: number
    pitch: number
    /** Width of the view at the car, metres (16:9; sets the distance). */
    width: number
    fov: number
    /** Where the camera looks, relative to the chassis (metres). */
    look?: [number, number, number]
    /** Look-ahead per m/s of speed (metres). */
    lead?: number
    /** Spring rates (1/s) of the follow in x and y: higher is tighter. */
    omega?: [number, number]
    /** Slow sway of the yaw, degrees (from the clock: a scripted run films the same every time). */
    sway?: number
    /** Extra width with speed (fraction at top speed). */
    zoom?: number
    /**
     * A fixed camera position (world metres) instead of a following one: the camera stays put and turns to keep
     * the car in view (a tripod at the side of a jump or a bridge). fov then sets the framing. The world is a band
     * built around the car: a tripod that looks along the track sees its cut ends, so keep the car close to side-on.
     */
    tripod?: [number, number, number]
}

/** The film camera presets (peaks.film.start({camera: '<name>', shot: {...overrides}})). */
export const SHOTS: Record<string, Shot> = {
    // close and low, ahead of the car: the cold-open hero shot (a jump, a backflip, the landing squash)
    hero: {yaw: 40, pitch: -3, width: 7.5, fov: 34, look: [0.4, 0.5, 0.2], lead: 0.05, omega: [5, 3.5], sway: 4, zoom: 0.25},
    // a low front three-quarter at speed
    low3q: {yaw: 32, pitch: 2, width: 9, fov: 30, look: [0.6, 0.35, 0.2], lead: 0.08, omega: [4, 3], sway: 3, zoom: 0.3},
    // a long-lens side tracking shot, the camera at the car's height
    side: {yaw: 0, pitch: 3, width: 13, fov: 22, look: [0.8, 0.4, 0], lead: 0.1, omega: [4, 3], zoom: 0.2},
    // high and wide (a plank bridge, a ravine, the landscape around the car)
    high: {yaw: 14, pitch: 16, width: 34, fov: 30, look: [3, 0, 0], lead: 0.2, omega: [2.5, 2], sway: 2},
    // close behind the car, low: through a puddle splash, the dust and the mud
    follow: {yaw: -32, pitch: 6, width: 9, fov: 36, look: [-0.4, 0.5, 0.2], lead: 0, omega: [6, 4], sway: 2},
    // a slow wide beauty shot in the late light
    beauty: {yaw: 24, pitch: 7, width: 24, fov: 24, look: [2, 1.5, 0], lead: 0.15, omega: [2, 1.5], sway: 3},
}

export type CameraStyle = 'side' | 'low' | 'high'

/**
 * The game view's styles (?cam=, the menu's Camera row): 'side' is Prime Peaks' cross-section view; 'low' stands near
 * road height with a wide lens, so the land in front of the track is the foreground (Open Valley shows it best); 'high'
 * looks down on the track from above like a diorama. Width is the track across a 16:9 screen at the car.
 */
export const CAMERA_STYLES: Record<CameraStyle, {label: string, fov: number, pitch: number, width: number, carAt: number, lookUp: number}> = {
    side: {label: 'Side', fov: 30, pitch: 8, width: 22, carAt: 0.35, lookUp: -0.03 * 9 / 16},
    low: {label: 'Low and wide', fov: 55, pitch: 3, width: 17, carAt: 0.38, lookUp: 0.16},
    high: {label: 'High above', fov: 36, pitch: 24, width: 30, carAt: 0.4, lookUp: 0.12},
}

/**
 * Prime Peaks' camera (mechanics spec 3.8): a side view with a narrow lens (30 degrees) pitched down 8 degrees so
 * the top of the track reads as a band; the car about 35 % from the left with look-ahead from its velocity; ~22 m of
 * track across a 16:9 screen at rest, zooming out to 1.8x with speed and air time; springs smooth everything.
 */
export class GameCamera {
    /**
     * 'game': the side view above. 'cinematic' (for videos): a closer, lower three-quarter view from ahead of the
     * car that slowly swings (yaw 14-26 degrees, from the clock, so a scripted run films the same every time), softer
     * springs, the car near the middle.
     */
    mode: 'game' | 'cinematic' | 'shot' = 'game'
    /** The shot of mode 'shot' (see SHOTS). */
    shot: Shot = SHOTS.low3q
    /** Cinematic: seconds of camera time (advanced by update's dt). */
    private _ct = 0
    fov = 30
    pitch = 8
    /** Track width across the screen at rest, metres (16:9). */
    width = 22
    /** Where the car sits across the screen (0 left, 1 right). */
    carAt = 0.35
    /** Where the view centre sits above the car, as a share of the visible height (negative: below). */
    lookUp = -0.03 * 9 / 16
    /** The game view's style (CAMERA_STYLES): the side view, low and wide, or high above. */
    style: CameraStyle = 'side'

    /** Sets the game view's style (fov, pitch, framing); the physics and the film shots do not change. */
    setStyle(s: CameraStyle) {
        const p = CAMERA_STYLES[s] ?? CAMERA_STYLES.side
        this.style = CAMERA_STYLES[s] ? s : 'side'
        this.fov = p.fov
        this.pitch = p.pitch
        this.width = p.width
        this.carAt = p.carAt
        this.lookUp = p.lookUp
    }
    /** Extra width at top speed or in a long jump (0.8: 1.8 times the view). */
    zoomOut = 0.8

    /** A realistic stage's own framing (Biome.real), instead of the picked style. */
    setFraming(p: {fov: number, pitch: number, width: number, carAt: number, lookUp: number, zoomOut?: number} | undefined) {
        this.zoomOut = p?.zoomOut ?? 0.8
        if (!p) return this.setStyle(this.style)
        Object.assign(this, p)
    }
    private _sx = new Spring(0, 4)
    private _sy = new Spring(0, 4)
    private _sz = new Spring(1, 2)
    private _look = new Vector3()

    constructor(readonly viewer: ThreeViewer) {
        const cam = viewer.scene.mainCamera as any
        cam.controlsMode = ''
        cam.autoNearFar = false
        cam.near = 0.5
        cam.far = 3000
        cam.fov = this.fov
        cam.updateProjectionMatrix()
    }

    private _vw = new Spring(1, 1.1)
    private _vp = new Spring(0, 1.1)
    /** A stage that is a picture: the camera moves along it between two x, at one height, no taller than it was made. */
    frame: {x: [number, number], y: number, tallest: number} | undefined
    /** A level's own framing at the car's x: width and pitch (the camera eases to them). */
    view: {width: number, pitch: number} | undefined

    /** 1 eases the view in on the car (after a crash), 0 the normal framing. */
    focus = 0

    /** Jump to the car (no smoothing), and place the camera there now (not on the next frame). */
    reset(x: number, y: number) {
        this._sx.x = x; this._sx.v = 0
        this._sy.x = y; this._sy.v = 0
        this._sz.x = 1; this._sz.v = 0
        this._vw.x = (this.view?.width ?? this.width) / this.width; this._vw.v = 0
        this._vp.x = this.view?.pitch ?? this.pitch; this._vp.v = 0
        this._ct = 0
        this.update(0, x, y, 0, 0, 0, 0)
    }

    /**
     * x, y: the point to follow (the chassis, or the driver's head after a crash); vx, vy: its velocity;
     * speed01: speed / top speed; air: seconds in the air.
     */
    update(dt: number, x: number, y: number, vx: number, vy: number, speed01: number, air: number) {
        const cam = this.viewer.scene.mainCamera as any
        const aspect = cam.aspect || 16 / 9
        if (this.mode === 'cinematic') return this._cinematic(cam, aspect, dt, x, y, vx, vy, speed01, air)
        if (this.mode === 'shot') return this._shotView(cam, aspect, dt, x, y, vx, vy, speed01)
        const ahead = Math.max(-3, Math.min(8, vx * 0.35))
        const up = Math.max(-2, Math.min(3, vy * 0.15))
        const zoomT = Math.min(1, Math.max(speed01, air / 1.2))
        const zoom = (1 + this.zoomOut * zoomT * zoomT * (3 - 2 * zoomT)) * (1 - 0.28 * this.focus)
        const tx = this._sx.step(x + ahead, dt)
        const ty = this._sy.step(y + up, dt)
        const z = this._sz.step(zoom, dt)
        // the visible width scales with the aspect a little (a phone in portrait still sees the road ahead)
        const W = this.width * this._vw.step((this.view?.width ?? this.width) / this.width, dt) * z * Math.max(0.75, Math.min(1.25, aspect / (16 / 9)))
        const halfH = Math.tan(this.fov * DEG / 2)
        if (this.frame) return this._framed(cam, aspect, tx, halfH)
        const d = W / 2 / (halfH * aspect)
        const p = this._vp.step(this.view?.pitch ?? this.pitch, dt) * DEG
        this._look.set(tx + (0.5 - this.carAt) * W, ty + this.lookUp * W / aspect * 16 / 9, 0)
        cam.fov = this.fov
        cam.position.set(this._look.x, this._look.y + d * Math.sin(p), d * Math.cos(p))
        cam.target.copy(this._look)
        cam.lookAt(this._look)
        cam.updateProjectionMatrix()
        cam.setDirty()
        return {x: this._look.x, d, w: W}
    }

    private _framed(cam: any, aspect: number, tx: number, halfH: number) {
        const f = this.frame!, W = Math.min(this.width * 1.25, f.tallest * aspect), d = W / 2 / (halfH * aspect), p = this.pitch * DEG, H = W / aspect, [a, b] = f.x
        this._look.set(Math.min(b, Math.max(a, tx + (0.5 - this.carAt) * W)), f.y + 0.2 * (H - 18.6), 0)
        cam.fov = this.fov
        cam.position.set(this._look.x, this._look.y + d * Math.sin(p), d * Math.cos(p))
        cam.target.copy(this._look)
        cam.lookAt(this._look)
        cam.updateProjectionMatrix()
        cam.setDirty()
        return {x: this._look.x, d, w: W}
    }

    private _shotView(cam: any, aspect: number, dt: number, x: number, y: number, vx: number, vy: number, speed01: number) {
        this._ct += dt
        const s = this.shot, [ox, oy] = s.omega ?? [4, 3], look = s.look ?? [0.5, 0.4, 0]
        // lead the spring by its lag (2 v / omega), as the cinematic view does
        const tx = this._sx.step(x + look[0] + vx * (s.lead ?? 0.08) + vx * 2 / ox, dt * ox / 4)
        const ty = this._sy.step(y + look[1] + vy * 2 / oy, dt * oy / 4)
        this._look.set(tx, ty, look[2])
        cam.fov = s.fov
        if (s.tripod) {
            cam.position.set(...s.tripod)
        } else {
            const z = this._sz.step(1 + (s.zoom ?? 0) * speed01, dt * 0.6)
            const W = s.width * z * Math.max(0.75, Math.min(1.25, aspect / (16 / 9)))
            const d = W / 2 / (Math.tan(s.fov * DEG / 2) * aspect)
            const yaw = (s.yaw + (s.sway ?? 0) * Math.sin(this._ct * 0.25)) * DEG, p = s.pitch * DEG
            cam.position.set(tx + d * Math.sin(yaw) * Math.cos(p), ty + d * Math.sin(p), look[2] + d * Math.cos(yaw) * Math.cos(p))
        }
        cam.target.copy(this._look)
        cam.lookAt(this._look)
        cam.updateProjectionMatrix()
        cam.setDirty()
        // (a film shot can look along the track: keep all that is built)
        return {x: tx, d: cam.position.distanceTo(this._look), w: 90}
    }

    private _cinematic(cam: any, aspect: number, dt: number, x: number, y: number, vx: number, vy: number, speed01: number, air: number) {
        this._ct += dt
        // a critically damped spring trails a target moving at v by 2 v / omega: lead the target by that much, so
        // the soft springs smooth the shake without leaving the car behind
        const ahead = Math.max(-1, Math.min(2, vx * 0.08))
        const tx = this._sx.step(x + ahead + vx * 2 / (4 * 0.7), dt * 0.7)
        const ty = this._sy.step(y + 0.8 * vy * 2 / (4 * 0.6), dt * 0.6)
        const zoomT = Math.min(1, Math.max(speed01 * 0.7, air / 1.5))
        const z = this._sz.step(1 + 0.45 * zoomT * zoomT * (3 - 2 * zoomT), dt * 0.6)
        const fov = 26
        const W = 12 * z * Math.max(0.75, Math.min(1.25, aspect / (16 / 9)))
        const d = W / 2 / (Math.tan(fov * DEG / 2) * aspect)
        const yaw = (20 + 6 * Math.sin(this._ct * 0.22)) * DEG, p = (5 + 2 * Math.sin(this._ct * 0.13 + 1)) * DEG
        this._look.set(tx + 0.6, ty + 0.25, 0.2)
        cam.fov = fov
        cam.position.set(this._look.x + d * Math.sin(yaw) * Math.cos(p), this._look.y + d * Math.sin(p), this._look.z + d * Math.cos(yaw) * Math.cos(p))
        cam.target.copy(this._look)
        cam.lookAt(this._look)
        cam.updateProjectionMatrix()
        cam.setDirty()
        return {x: this._look.x, d, w: 90}
    }
}
