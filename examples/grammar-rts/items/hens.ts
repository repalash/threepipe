import {Color, InstancedMesh, type Material, Matrix4, type Mesh, Object3D, Quaternion, Vector3} from 'threepipe'
import {random} from '../looklab/random.js'
import {Kit, type V3} from '../things/kit.js'

// Hens about the hen houses of gardens (between.ts): they walk a few steps, stop, peck, look up; whoever comes near them, a person or the hand,
// has them run, and they come back. They keep to their own yard and go in at night, in rain and in snow. Only those near the one who looks are
// there at all; all of them are two drawings (what bends down, and the legs).

/** a yard: its middle, half its sides, how it is turned; what stands in it (each its middle and half its sides, in the yard's own metres); the door */
export interface Yard {id: string, x: number, z: number, turn: number, wide: number, deep: number, full: readonly (readonly [x: number, z: number, wide: number, deep: number])[], home: [x: number, z: number], many: number}
interface Hen {yard: Yard, x: number, z: number, angle: number, to: [number, number], wait: number, peck: number, run: number, tone: number, step: number, n: number, out: number}
const MOST = 90, NEAR = 75, FEATHERS = ['#f6efe2', '#c9703a', '#8a4a2e', '#f6efe2', '#e8b46a'].map(c => new Color(c)), UP = new Vector3(0, 1, 0), SIDE = new Vector3(1, 0, 0)

export class Hens {
    readonly root = new Object3D()
    private _bodies: InstancedMesh
    private _legs: InstancedMesh
    private _all = new Map<string, Hen[]>()
    private _yards: Yard[] = []
    private _last = ''
    constructor() {
        this.root.name = 'Hens'
        this._bodies = this._mesh(k => {
            const ball = (at: V3, size: V3, turn: number[] = []) => k.add('apple', 'wood', at, size, '#ffffff', turn), red = '#ff4436'
            ball([0, 0.03, 0], [0.2, 0.2, 0.3])
            ball([0, 0.12, 0.13], [0.11, 0.24, 0.12], [0.3, 0, 0])
            ball([0, 0.24, 0.17], [0.1, 0.1, 0.11])
            k.add('cone', 'wood', [0, 0.235, 0.24], [0.04, 0.07, 0.04], '#ffb52e', [Math.PI / 2, 0, 0])
            k.add('box', 'wood', [0, 0.305, 0.165], [0.022, 0.06, 0.09], red)
            k.add('box', 'wood', [0, 0.18, 0.225], [0.022, 0.05, 0.02], red)
            for (const i of [-1, 0, 1]) k.add('leaf', 'wood', [i * 0.03, 0.05, -0.1], [0.16, 0.24, 0.1], '#ffffff', [-0.75, i * 0.3, 0])
            for (const i of [-1, 1]) ball([i * 0.095, 0.04, -0.02], [0.05, 0.14, 0.22])
        })
        this._legs = this._mesh(k => { for (const s of [-1, 1]) { k.add('rod', 'wood', [s * 0.045, 0.08, 0], [0.018, 0.17, 0.018], '#f2a92e'); k.add('box', 'wood', [s * 0.045, 0.008, 0.025], [0.06, 0.014, 0.08], '#f2a92e') } })
    }
    private _mesh(draw: (k: Kit) => void) {
        const k = new Kit(false, true)
        k.bright = true
        draw(k)
        const m = k.build().children[0] as Mesh, o = new InstancedMesh(m.geometry, m.material as Material, MOST)
        o.count = 0
        o.frustumCulled = false
        o.castShadow = o.receiveShadow = true
        Object.assign(o.userData, {__keepShadowDef: true, userSelectable: false})
        m.geometry.userData.disposeOnIdle = false
        this.root.add(o)
        return o
    }
    /** the yards there are now */
    set(yards: Yard[]) {
        const key = JSON.stringify(yards)
        if (key === this._last) return
        this._last = key
        this._yards = yards
        const there = new Map(yards.map(y => [y.id, y]))
        for (const [id, hens] of this._all) { const y = there.get(id); if (!y) this._all.delete(id); else for (const h of hens) { h.yard = y; if (!this._free(y, h.x, h.z)) [h.x, h.z] = y.home } }
    }
    private _free({wide, deep, full}: Yard, x: number, z: number) { return Math.abs(x) < wide && Math.abs(z) < deep && !full.some(([a, b, w, d]) => Math.abs(x - a) < w + 0.14 && Math.abs(z - b) < d + 0.14) }
    private _at = new Matrix4()
    /** A moment on. `near`: who or what frightens them, on the land; `away`: they are indoors. Whether anything moved */
    step(dt: number, time: number, eye: {x: number, z: number, far: number}, near: readonly {x: number, z: number, r: number}[], away: boolean, height: (x: number, z: number) => number): boolean {
        const p = new Vector3(), q = new Quaternion(), t = new Quaternion(), one = new Vector3(1, 1, 1)
        let legs = 0, moves = false
        if (eye.far < NEAR * 1.6) for (const y of this._yards) {
            const d = Math.hypot(y.x - eye.x, y.z - eye.z)
            if (d > NEAR) { if (d > NEAR * 1.3) this._all.delete(y.id); continue }
            let hens = this._all.get(y.id)
            const c = Math.cos(y.turn), s = Math.sin(y.turn)
            if (!hens) {
                if (away) continue
                const r = random(Math.round(y.x * 7 + y.z * 13))
                this._all.set(y.id, hens = Array.from({length: y.many}, (_, n): Hen => { let x = y.home[0], z = y.home[1]; for (let k = 0; k < 8; k++) { const a = y.home[0] + (r() - 0.5) * 4, b = y.home[1] + (r() - 0.7) * 4; if (this._free(y, a, b)) { x = a; z = b; break } } return {yard: y, x, z, angle: r() * 6.28, to: [x, z], wait: r() * 3, peck: 0, run: 0, tone: Math.floor(r() * FEATHERS.length), step: 0, n, out: 1} }))
            }
            const frights = near.map(f => { const dx = f.x - y.x, dz = f.z - y.z; return [c * dx - s * dz, s * dx + c * dz, f.r] as const }).filter(f => Math.abs(f[0]) < y.wide + 3 && Math.abs(f[1]) < y.deep + 3)
            for (const h of hens) {
                const fright = frights.find(f => Math.hypot(f[0] - h.x, f[1] - h.z) < f[2])
                if (fright && h.run <= 0.2) {
                    // (away from it, each a little another way; where there is a fence, along it)
                    const a = Math.atan2(h.x - fright[0], h.z - fright[1]) + (Math.sin(h.n * 2.4) * 0.7)
                    let best: [number, number] = h.to, most = -1
                    for (let k = 0; k < 7; k++) { const w = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.55; for (const l of [2.6, 1.5]) { const x = h.x + Math.sin(w) * l, z = h.z + Math.cos(w) * l, far = Math.hypot(x - fright[0], z - fright[1]); if (far > most && this._free(y, x, z)) { most = far; best = [x, z] } } }
                    h.to = best
                    h.run = 1.2
                    h.wait = 0
                }
                h.run = Math.max(0, h.run - dt)
                // (home when it is time, one after another)
                if (away) { h.to = y.home; if (Math.hypot(h.x - y.home[0], h.z - y.home[1]) < 0.3) h.out = Math.max(0, h.out - dt * 2) } else if (h.out < 1) h.out = Math.min(1, h.out + dt * 1.5)
                if (!h.out) continue
                const dx = h.to[0] - h.x, dz = h.to[1] - h.z, off = Math.hypot(dx, dz)
                if (off > 0.06 && (h.wait -= dt) <= 0) {
                    const way = Math.atan2(dx, dz), turn = Math.atan2(Math.sin(way - h.angle), Math.cos(way - h.angle)), fast = h.run ? 2.6 : away ? 1 : 0.42, go = Math.min(off, fast * dt * Math.max(0.15, Math.cos(turn)))
                    h.angle += turn * Math.min(1, dt * (h.run ? 14 : 6))
                    const x = h.x + Math.sin(h.angle) * go, z = h.z + Math.cos(h.angle) * go
                    if (this._free(y, x, z) || away || !this._free(y, h.x, h.z)) { h.x = x; h.z = z } else { h.to = [h.x, h.z]; h.wait = 0.5 }
                    h.step += go
                    h.peck = Math.max(0, h.peck - dt * 5)
                } else {
                    if (off <= 0.06 && h.wait <= 0) {
                        const k = Math.sin(h.n * 12.9 + time * 7.1) * 43758.5, a = k - Math.floor(k), b = Math.sin(h.n * 4.1 + time * 3.7) * 0.5 + 0.5, x = h.x * 0.75 + y.home[0] * 0.25 + Math.sin(a * 6.28) * (0.4 + 1.3 * b), z = h.z * 0.75 + y.home[1] * 0.25 + Math.cos(a * 6.28) * (0.4 + 1.3 * b)
                        h.wait = 1.2 + 3.5 * b
                        if (this._free(y, x, z)) h.to = [x, z]
                    }
                    if (off <= 0.06) h.wait -= dt
                    // pecks: down quickly, two or three times, then a look round
                    const w = (time * 0.5 + h.n * 0.37) % 1, down = w < 0.6 ? Math.max(0, Math.sin(w / 0.6 * Math.PI * 3)) : 0
                    h.peck += (down - h.peck) * Math.min(1, dt * 16)
                }
                moves = true
                const X = y.x + c * h.x + s * h.z, Z = y.z - s * h.x + c * h.z, Y = height(X, Z), high = 1.35 + 0.16 * Math.sin(h.n * 5.1)
                if (legs >= MOST) break
                one.setScalar(Math.max(0.01, high * h.out))
                q.setFromAxisAngle(UP, h.angle + y.turn)
                this._legs.setMatrixAt(legs++, this._at.compose(p.set(X, Y, Z), q, one))
                // (a nod with each step)
                q.multiply(t.setFromAxisAngle(SIDE, h.peck * 1.15 + 0.1 * Math.sin(h.step * 26)))
                this._bodies.setColorAt(legs - 1, FEATHERS[h.tone])
                this._bodies.setMatrixAt(legs - 1, this._at.compose(p.set(X, Y + 0.2 * high, Z), q, one))
            }
        }
        for (const m of [this._bodies, this._legs]) { if (legs || m.count) m.instanceMatrix.needsUpdate = true; if (legs && m.instanceColor) m.instanceColor.needsUpdate = true; m.count = legs; m.visible = legs > 0 }
        return moves
    }
}
