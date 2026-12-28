import {Object3D, Vector3} from 'threepipe'

// A thing held in the hand: it hangs over the ground and comes after the hand with its weight, swings as it is moved, and when it
// is let go falls, gives a little where it lands, and stands. And what is in its way draws in, and comes out again when it has passed.

export interface HandLike {/** metres over the ground */ lift: number, /** how hard it is pulled after the hand, and how soon it is still */ pull: number, calm: number, /** how far it swings */ swing: number, /** at most (radians; none: a sixth) */ most?: number, /** it hangs by a point so high over its foot (none: it swings about its foot) */ top?: number}
export const HAND: HandLike = {lift: 1.6, pull: 90, calm: 15, swing: 0.03}

const UP = new Vector3()
export class Held {
    /** what is held is put in here */
    readonly root = new Object3D()
    private _x = 0
    private _z = 0
    private _y = 0
    private _v = {x: 0, z: 0, y: 0}
    private _tilt = {x: 0, z: 0, vx: 0, vz: 0}
    private _give = {k: 0, v: 0}
    private _want = {x: 0, z: 0}
    private _state: 'none' | 'held' | 'falls' | 'stands' = 'none'
    private _then?: () => void

    constructor(private _ground: (x: number, z: number) => number, public like = HAND) { this.root.name = 'Held'; this.root.visible = false }

    get state() { return this._state }
    get at(): [x: number, z: number] { return [this._x, this._z] }

    take(x: number, z: number, /** so high it is already */ up = this.like.lift * 0.35) {
        this._state = 'held'
        this._x = this._want.x = x
        this._z = this._want.z = z
        this._y = this._ground(x, z) + up
        Object.assign(this._v, {x: 0, y: 0, z: 0})
        Object.assign(this._tilt, {x: 0, z: 0, vx: 0, vz: 0})
        this._give = {k: 0, v: 0}
        this.root.visible = true
    }
    /** just as another hangs there: as high, swinging as it does */
    as(o: Held) {
        this.take(o._x, o._z)
        this._y = o._y
        Object.assign(this._v, o._v)
        Object.assign(this._tilt, o._tilt)
        this.step(0)
    }
    to(x: number, z: number) { this._want = {x, z} }
    /** let go: it falls where it is meant to be, not where it swings; `then` when it stands */
    down(x: number, z: number, then?: () => void) { this._want = {x, z}; this._state = 'falls'; this._v.y = 0; this._then = then }
    drop() { this._state = 'none'; this.root.visible = false }

    /** a moment on; whether it still moves */
    step(dt: number): boolean {
        if (this._state === 'none') return false
        const {pull, calm, swing, lift} = this.like, v = this._v, t = this._tilt, n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n
        let landed = false
        for (let k = 0; k < n; k++) {
            const ax = pull * (this._want.x - this._x) - calm * v.x, az = pull * (this._want.z - this._z) - calm * v.z
            v.x += ax * h
            v.z += az * h
            this._x += v.x * h
            this._z += v.z * h
            const g = this._ground(this._x, this._z)
            if (this._state === 'held') { v.y += (70 * (g + lift - this._y) - 13 * v.y) * h; this._y += v.y * h } else if (this._state === 'falls') {
                v.y -= 26 * h
                this._y += v.y * h
                if (this._y <= g) { this._y = g; this._give.v = Math.max(-9, v.y) * 0.32; v.y = 0; this._state = 'stands'; landed = true }
            } else this._y = g
            // it hangs from its top: the foot stays behind when it is pulled, and swings past when it stops
            const down = this._state === 'held' ? 1 : 0
            t.vx += (-46 * (t.x - down * swing * v.z) - 5.2 * t.vx) * h * (down ? 1 : 3)
            t.vz += (-46 * (t.z + down * swing * v.x) - 5.2 * t.vz) * h * (down ? 1 : 3)
            t.x += t.vx * h
            t.z += t.vz * h
            this._give.v += (-420 * this._give.k - 17 * this._give.v) * h
            this._give.k += this._give.v * h
        }
        const s = 1 + Math.max(-0.16, Math.min(0.1, this._give.k)), {most = 0.17, top} = this.like
        this.root.position.set(this._x, this._y, this._z)
        this.root.rotation.set(Math.max(-most, Math.min(most, t.x)), 0, Math.max(-most, Math.min(most, t.z)))
        if (top) this.root.position.add(UP.set(0, top, 0)).sub(UP.applyEuler(this.root.rotation))
        this.root.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s))
        if (landed) this._then?.()
        return this._state !== 'stands' || Math.abs(this._give.v) + Math.abs(this._give.k) > 0.002
    }
}

/** Those that draw in when something is held over them */
export class Ducks {
    private _all: {o: Object3D, x: number, z: number, wide: number, size: Vector3, k: number, v: number, want: number, gone: boolean}[] = []
    add(o: Object3D, wide: number) { this._all.push({o, x: o.position.x, z: o.position.z, wide, size: o.scale.clone(), k: 1, v: 0, want: 1, gone: false}) }
    clear() { this._all = [] }
    /** a box is held there (none: nothing is) */
    under(box: {x: number, z: number, wide: number, deep: number} | null) {
        for (const d of this._all) d.want = d.gone ? 0 : !box ? 1 : (() => { const a = Math.abs(d.x - box.x) - box.wide / 2 - d.wide / 2, b = Math.abs(d.z - box.z) - box.deep / 2 - d.wide / 2; return Math.min(1, 0.16 + 0.84 * Math.min(1, Math.max(0, Math.max(a, b)) / 0.8)) })()
    }
    /** something stands there now: those under it do not come back */
    stay(box: {x: number, z: number, wide: number, deep: number}) { for (const d of this._all) if (Math.abs(d.x - box.x) < box.wide / 2 + d.wide * 0.3 && Math.abs(d.z - box.z) < box.deep / 2 + d.wide * 0.3) d.gone = true }
    step(dt: number): boolean {
        let moves = false
        const n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n
        for (const d of this._all) {
            if (Math.abs(d.want - d.k) + Math.abs(d.v) < 0.002) { if (d.k !== d.want) { d.k = d.want; d.v = 0 } continue }
            moves = true
            for (let k = 0; k < n; k++) { d.v += (190 * (d.want - d.k) - 15 * d.v) * h; d.k += d.v * h }
            const s = Math.max(0.001, d.k)
            // (it draws in to its foot: narrower first, then low)
            d.o.scale.set(d.size.x * (0.35 + 0.65 * s), d.size.y * s, d.size.z * (0.35 + 0.65 * s))
            d.o.visible = d.k > 0.02
        }
        return moves
    }
}
