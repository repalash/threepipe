import {CanvasTexture, Color, IcosahedronGeometry, InstancedMesh, Matrix4, PhysicalMaterial, PlaneGeometry, Quaternion, ThreeViewer, Vector3} from 'threepipe'
import type {Sim} from '../physics/sim.js'

const N = 260
const Z = new Vector3(0, 0, 1)

/**
 * Dirt kicked up by the driven wheels (Prime Peaks' dust clods): small opaque clods, so they sit in the G-buffer and
 * take GI and shadows like everything else; thrown back from the contact patch with the wheel's surface speed, more
 * when the wheel spins faster than the car moves, and a puff of them on hard landings.
 */
export class Dirt {
    private _im: InstancedMesh
    private _p = new Float32Array(N * 3)
    private _v = new Float32Array(N * 3)
    private _life = new Float32Array(N)
    private _size = new Float32Array(N)
    private _spin = new Float32Array(N)
    private _next = 0
    private _acc = 0
    private _m = new Matrix4()
    private _q = new Quaternion()
    private _ax = new Vector3(0.3, 1, 0.5).normalize()
    private _s = new Vector3()
    private _pos = new Vector3()
    private _seed = 1

    constructor(readonly viewer: ThreeViewer, color = '#35261a', readonly water = false) {
        const mat = new PhysicalMaterial((water ? {color: new Color(color), roughness: 0.04, transparent: false} : {color: new Color(color), roughness: 0.8, flatShading: true}) as any)
        mat.name = water ? 'Drops' : 'Dirt'
        this._im = new InstancedMesh(new IcosahedronGeometry(1, water ? 2 : 0), mat, N)
        this._im.count = 0
        this._im.castShadow = false
        this._im.userData.__keepShadowDef = true // threepipe sets castShadow on add otherwise
        this._im.receiveShadow = true
        this._im.frustumCulled = false
        this._im.name = water ? 'Water drops' : 'Dirt clods'
        viewer.scene.addObject(this._im as any)
    }

    private _rand() {
        this._seed = (this._seed * 16807) % 2147483647
        return this._seed / 2147483647
    }

    private _emit(x: number, y: number, vx: number, vy: number) {
        const i = this._next
        this._next = (this._next + 1) % N
        this._p.set([x, y, (this._rand() - 0.5) * 1.8], i * 3)
        this._v.set([vx, vy, (this._rand() - 0.5) * 1.5], i * 3)
        this._life[i] = 0.5 + this._rand() * 0.5
        this._size[i] = this.water ? 0.012 + 0.04 * this._rand() ** 3 : 0.014 + this._rand() ** 2 * 0.055
        this._spin[i] = this._rand() * 6
    }

    /** Water thrown up by a wheel at (x, y): a fan back and out, higher with speed (0..1). */
    splash(x: number, y: number, vx: number, speed: number, n: number) {
        for (let k = 0; k < n; k++) {
            const s = this._rand()
            this._emit(x + (this._rand() - 0.5) * 0.5, y, vx * (0.15 + 0.5 * s) + (this._rand() - 0.6) * 3.2 * speed, (1.2 + 4.6 * this._rand()) * (0.35 + 0.65 * speed))
            const i = (this._next + N - 1) % N
            this._v[i * 3 + 2] = (this._rand() - 0.35) * 4.5 * speed
            this._p[i * 3 + 2] = (this._rand() < 0.5 ? -0.75 : 0.75) + (this._rand() - 0.5) * 0.4
        }
    }

    update(sim: Sim, dt: number, landed = 0) {
        const v = sim.vehicle
        // emit from each driven wheel on the ground
        v.wheels.forEach((w, i) => {
            if (this.water || !v.grounded[i] || v.cfg.wheels[i].drive <= 0) return
            const r = v.cfg.wheels[i].radius
            const surf = -(w.getAngularVelocity()) * r // ground speed the tyre surface drives
            const car = w.getLinearVelocity()
            const slip = Math.abs(surf - car.x)
            const rate = (Math.abs(v.throttle) > 0 ? 30 : 0) + 60 * Math.min(1, slip / 4)
            this._acc += rate * dt
            const c = w.getPosition()
            while (this._acc >= 1) {
                this._acc -= 1
                const dir = Math.sign(surf) || 1
                this._emit(c.x - dir * r * 0.6, c.y - r * 0.85, car.x - dir * (1.5 + Math.abs(surf) * 0.35 * this._rand()), 1.5 + 3 * this._rand())
            }
        })
        for (let k = 0; k < landed; k++) {
            const c = v.wheels[k % v.wheels.length].getPosition()
            this._emit(c.x + (this._rand() - 0.5), c.y - 0.4, (this._rand() - 0.5) * 5, 1 + 2.5 * this._rand())
        }
        let n = 0
        for (let i = 0; i < N; i++) {
            if (this._life[i] <= 0) continue
            this._life[i] -= dt
            this._v[i * 3 + 1] -= 9.8 * dt
            for (let a = 0; a < 3; a++) this._p[i * 3 + a] += this._v[i * 3 + a] * dt
            if (this._life[i] <= 0) continue
            const sc = this._size[i] * Math.min(1, this._life[i] * 4)
            this._q.setFromAxisAngle(this._ax, this._spin[i] + this._life[i] * 8)
            this._pos.set(this._p[i * 3], this._p[i * 3 + 1], this._p[i * 3 + 2])
            if (this.water) {
                // a drop is drawn out along its way
                const vx = this._v[i * 3], vy = this._v[i * 3 + 1], sp = Math.hypot(vx, vy)
                this._q.setFromAxisAngle(Z, Math.atan2(vy, vx))
                this._s.set(sc * (1 + Math.min(2.2, sp * 0.3)), sc, sc)
            } else this._s.setScalar(sc)
            this._im.setMatrixAt(n++, this._m.compose(this._pos, this._q, this._s))
        }
        this._im.count = n
        this._im.instanceMatrix.needsUpdate = true
    }

    clear() {
        this._life.fill(0)
        this._im.count = 0
    }
}

const P = 96

/**
 * Dust: soft camera-facing puffs from the driven wheels when they spin or bite, and a ring of them on hard landings.
 * They grow and thin out over a second; transparent, so they stay out of the G-buffer (no GI, no motion vectors).
 */
export class Dust {
    private _im: InstancedMesh
    private _p = new Float32Array(P * 3)
    private _v = new Float32Array(P * 3)
    private _age = new Float32Array(P).fill(9)
    private _life = new Float32Array(P).fill(1)
    private _size = new Float32Array(P)
    private _next = 0
    private _acc = 0
    private _m = new Matrix4()
    private _s = new Vector3()
    private _pos = new Vector3()
    private _seed = 7

    constructor(readonly viewer: ThreeViewer, color = '#c8b08a', opacity = 0.55) {
        const c = document.createElement('canvas')
        c.width = c.height = 64
        const g = c.getContext('2d')!
        // an alpha map is read from the green channel: the puff fades on black
        g.fillStyle = '#000'
        g.fillRect(0, 0, 64, 64)
        const grd = g.createRadialGradient(32, 32, 2, 32, 32, 31)
        grd.addColorStop(0, 'rgba(255,255,255,0.9)')
        grd.addColorStop(0.5, 'rgba(255,255,255,0.35)')
        grd.addColorStop(1, 'rgba(255,255,255,0)')
        g.fillStyle = grd
        g.fillRect(0, 0, 64, 64)
        const mat = new PhysicalMaterial({color: new Color(color), roughness: 1, metalness: 0})
        mat.alphaMap = new CanvasTexture(c)
        mat.transparent = true
        mat.opacity = opacity
        mat.depthWrite = false
        mat.name = 'Dust'
        this._im = new InstancedMesh(new PlaneGeometry(1, 1), mat, P)
        this._im.count = 0
        this._im.castShadow = false
        this._im.userData.__keepShadowDef = true // threepipe sets castShadow on add otherwise
        this._im.receiveShadow = false
        this._im.frustumCulled = false
        this._im.renderOrder = 2
        this._im.name = 'Dust puffs'
        viewer.scene.addObject(this._im as any)
    }

    private _rand() {
        this._seed = (this._seed * 16807) % 2147483647
        return this._seed / 2147483647
    }

    emit(x: number, y: number, vx: number, vy: number, size: number, life = 1) {
        const i = this._next
        this._next = (this._next + 1) % P
        this._p.set([x, y, 0.6 + (this._rand() - 0.5) * 1.2], i * 3)
        this._v.set([vx, vy, (this._rand() - 0.5) * 0.6], i * 3)
        this._age[i] = 0
        this._life[i] = life * (0.7 + 0.6 * this._rand())
        this._size[i] = size * (0.7 + 0.6 * this._rand())
    }

    update(sim: Sim, dt: number, landed = 0, wheels = true) {
        const v = sim.vehicle
        v.wheels.forEach((w, i) => {
            if (!wheels || !v.grounded[i]) return
            const r = v.cfg.wheels[i].radius
            const surf = -w.getAngularVelocity() * r
            const car = w.getLinearVelocity()
            const slip = Math.abs(surf - car.x)
            const rate = (v.cfg.wheels[i].drive > 0 && Math.abs(v.throttle) > 0 ? 6 : 0) + 14 * Math.min(1, slip / 5) + 3 * Math.min(1, Math.abs(car.x) / 15)
            this._acc += rate * dt
            const c = w.getPosition()
            while (this._acc >= 1) {
                this._acc -= 1
                this.emit(c.x - Math.sign(surf || 1) * r * 0.7, c.y - r * 0.6, car.x * 0.3 - Math.sign(surf || 1) * (0.6 + this._rand()), 0.4 + 0.6 * this._rand(), 0.5)
            }
        })
        if (landed > 0 && wheels) {
            for (const w of v.wheels) {
                const c = w.getPosition()
                for (let k = 0; k < Math.min(8, landed); k++) {
                    const s = this._rand() < 0.5 ? -1 : 1
                    this.emit(c.x, c.y - 0.35, s * (1 + 2.5 * this._rand()), 0.3 + 0.8 * this._rand(), 0.8, 1.3)
                }
            }
        }
        const cam = this.viewer.scene.mainCamera
        let n = 0
        for (let i = 0; i < P; i++) {
            if (this._age[i] >= this._life[i]) continue
            this._age[i] += dt
            const t = this._age[i] / this._life[i]
            if (t >= 1) continue
            for (let a = 0; a < 3; a++) {
                this._p[i * 3 + a] += this._v[i * 3 + a] * dt
                this._v[i * 3 + a] *= 1 - 1.8 * dt
            }
            // grows, and fades by shrinking its dense core (one opacity for all instances)
            const sc = this._size[i] * (0.5 + 1.6 * t) * (1 - t * t)
            this._pos.set(this._p[i * 3], this._p[i * 3 + 1], this._p[i * 3 + 2])
            this._im.setMatrixAt(n++, this._m.compose(this._pos, cam.quaternion, this._s.setScalar(sc)))
        }
        this._im.count = n
        this._im.instanceMatrix.needsUpdate = true
    }

    clear() {
        this._age.fill(9)
        this._im.count = 0
    }
}
