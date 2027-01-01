import {CircleGeometry, Color, DoubleSide, Euler, type IMaterial, InstancedMesh, Matrix4, PhysicalMaterial, Quaternion, Vector3} from 'threepipe'
import {dressMaterial, KIND} from '../looklab/style.js'

// What comes down through the air: petals in spring, leaves in autumn, snow as winter comes. As many as the year has just now,
// in a box about where one looks; one that has come down begins again above.

const MANY = 420, DROPS = 900, HIGH = 13
const PETALS = ['#ffd9e4', '#ffc2d6', '#fff4f6'], LEAVES = ['#f2b01e', '#e8741c', '#c8362a'], SNOW = ['#ffffff'], RAIN = ['#e4eefb', '#c9daf0']
export class Falling {
    readonly mesh: InstancedMesh
    private _own = Array.from({length: DROPS}, (_, k) => { const r = (n: number) => { const v = Math.sin((k + 1) * (12.9 + n * 7.7)) * 43758.5; return v - Math.floor(v) }; return {x: r(1), y: r(2), z: r(3), spin: r(4), sway: r(5), rank: r(6)} })
    private _kind = ''
    private _drift = [0, 0]
    private _t = 0
    private _mat: PhysicalMaterial

    constructor() {
        const m = this._mat = new PhysicalMaterial({color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0, roughness: 1, side: DoubleSide})
        m.name = 'What falls'
        m.userData.disposeOnIdle = false
        m.userData.renderToGBuffer = false
        dressMaterial(m as unknown as IMaterial, {kind: KIND.figure})
        const mesh = this.mesh = new InstancedMesh(new CircleGeometry(0.55, 7), m, DROPS)
        mesh.name = 'Falling'
        mesh.count = 0
        mesh.frustumCulled = false
        mesh.castShadow = false
        mesh.receiveShadow = false
        mesh.userData.__keepShadowDef = true
        mesh.userData.userSelectable = false
        for (let k = 0; k < DROPS; k++) mesh.setColorAt(k, new Color(1, 1, 1))
    }

    /** a moment on, about a place, seen from so far; how much of each there is (0 … 1). Whether anything falls */
    step(dt: number, at: Vector3, far: number, ground: (x: number, z: number) => number, much: {petals: number, leaves: number, snow: number, rain?: number}, day = 1): boolean {
        const rain = much.rain ?? 0, [kind, share] = rain > 0.02 ? ['rain', 0.25 + 0.75 * rain] as const : much.snow > 0.02 ? ['snow', much.snow] as const : much.leaves > 0.02 ? ['leaves', much.leaves * 0.30] as const : ['petals', much.petals * 0.35] as const, wide = Math.min(90, 18 + far * 0.8)
        this._t += dt
        const shown = share < 0.02 ? 0 : Math.round((kind === 'rain' ? DROPS : MANY) * Math.min(1, share))
        this.mesh.count = shown
        this.mesh.visible = shown > 0
        if (!shown) return false
        if (kind !== this._kind) {
            this._kind = kind
            const from = {petals: PETALS, leaves: LEAVES, snow: SNOW, rain: RAIN}[kind], c = new Color()
            this._own.forEach((o, k) => this.mesh.setColorAt(k, c.set(from[Math.floor(o.spin * from.length)])))
            if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
        }
        // (light goes through a petal and a flake: neither has a dark side)
        this._mat.emissiveIntensity = {petals: 0.35, leaves: 0.04, snow: 0.6, rain: 0.35}[kind] * (0.25 + 0.75 * day)
        const speed = {petals: 0.55, leaves: 0.9, snow: 1.5, rain: 15}[kind], size = {petals: 0.13, leaves: 0.24, snow: 0.13, rain: 0.05}[kind] * Math.max(1, far / 55), wind = {petals: 1.1, leaves: 1.3, snow: 0.8, rain: 1.6}[kind]
        this._drift[0] += dt * wind * 0.8
        this._drift[1] += dt * wind * 0.6
        const m = new Matrix4(), p = new Vector3(), q = new Quaternion(), e = new Euler(), s = new Vector3(), wrap = (v: number) => (v % 1 + 1) % 1
        for (let k = 0; k < shown; k++) {
            const o = this._own[k], down = wrap(o.y - this._t * speed * (0.7 + 0.6 * o.sway) / HIGH), x = at.x + (wrap(o.x + (this._drift[0] - at.x) / wide) - 0.5) * wide, z = at.z + (wrap(o.z + (this._drift[1] - at.z) / wide) - 0.5) * wide, w = this._t * (1.3 + o.spin) + o.sway * 6
            if (kind === 'rain') {
                // (a drop is a streak, all of them aslant the same way)
                p.set(x, ground(x, z) + down * HIGH, z)
                q.setFromEuler(e.set(0.05, o.spin * 3.1, 0.1))
                this.mesh.setMatrixAt(k, m.compose(p, q, s.set(size * 0.22, size * (6 + 6 * o.rank) * Math.min(1, down * 9), size)))
                continue
            }
            p.set(x + Math.sin(w) * 0.35, ground(x, z) + down * HIGH, z + Math.cos(w * 0.8) * 0.35)
            q.setFromEuler(e.set(w * 0.9, w * 1.3, Math.sin(w) * 0.8))
            // (small where it begins and where it ends: none pops)
            const now = size * (0.7 + 0.6 * o.rank) * Math.min(1, down * 9, (1 - down) * 7)
            this.mesh.setMatrixAt(k, m.compose(p, q, s.set(now, now * 0.7, now)))
        }
        this.mesh.instanceMatrix.needsUpdate = true
        return true
    }
}
