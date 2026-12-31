import {type Object3D as O3, Object3D} from 'threepipe'
import {barrel, crate} from '../grammar-rts/things/outdoor.js'
import {Kit, type Rand, stream, vary} from '../grammar-rts/things/kit.js'

// The wagon behind its horse, of the game's own pieces (things/kit.ts). The horse walks as the rules say; the wagon is drawn along like a real one: its
// hitch is where the horse is, its axle follows at a fixed length, so it cuts corners and swings round. The wheels turn by the way they went.

const WOOD = '#8a6a4a', DARK = '#5a4230', RADIUS = 0.42, LONG = 2.75, HITCH = 0.75
const TAU = Math.PI * 2

function bed(kit: Kit, r: Rand) {
    // (its front to +z; the hind axle at z = 0)
    for (let i = 0; i < 6; i++) kit.add('box', 'wood', [-0.42 + i * 0.168, 0.62, 0.62], [0.16, 0.05, 2.05], vary(r, WOOD, 0.16))
    for (const s of [-1, 1]) {
        for (let k = 0; k < 2; k++) kit.add('box', 'wood', [s * 0.52, 0.74 + k * 0.2, 0.62], [0.045, 0.16, 2.05], vary(r, k ? '#b0472f' : WOOD, 0.1))
        for (const z of [-0.36, 0.62, 1.58]) kit.add('box', 'wood', [s * 0.555, 0.8, z], [0.04, 0.52, 0.07], vary(r, DARK, 0.1))
        // the shafts, to either side of the horse
        kit.add('cylinder', 'wood', [s * 0.4, 0.78, 2.5], [0.06, 2.1, 0.06], vary(r, DARK, 0.1), [Math.PI / 2 - 0.14, 0, 0])
    }
    for (const z of [-0.4, 1.64]) for (let k = 0; k < 2; k++) kit.add('box', 'wood', [0, 0.74 + k * 0.2, z], [1.04, 0.16, 0.045], vary(r, k ? '#b0472f' : WOOD, 0.1))
    for (const z of [0, 1.24]) kit.add('cylinder', 'wood', [0, RADIUS, z], [0.09, 1.36, 0.09], DARK, [0, 0, Math.PI / 2])
    kit.add('box', 'wood', [0, 0.52, 0.62], [0.12, 0.1, 1.5], DARK)
    // a lantern at its corner
    kit.add('cylinder', 'metal', [0.5, 1.22, -0.36], [0.03, 0.4, 0.03], '#2b2d2e')
    kit.add('box', 'wick', [0.5, 1.45, -0.36], [0.11, 0.15, 0.11], '#ffcf6b')
}
function wheel(kit: Kit, r: Rand) {
    kit.at([0, 0, 0], [Math.PI / 2], () => {
        kit.add('ring', 'wood', [0, 0, 0], [RADIUS * 2, RADIUS * 2, 1], DARK)
        kit.add('ring', 'metal', [0, 0, 0], [RADIUS * 2.06, RADIUS * 2.06, 0.6], '#3a3c3d')
        for (let k = 0; k < 4; k++) kit.add('box', 'wood', [0, 0, 0], [RADIUS * 1.7, 0.05, 0.05], vary(r, WOOD, 0.12), [0, 0, k * Math.PI / 4])
        kit.add('cylinder', 'wood', [0, 0, 0], [0.16, 0.16, 0.16], DARK, [Math.PI / 2, 0, 0])
    })
}
/** a quarter of a full load, of each kind: its place in the bed, back to front */
const LOADS: Record<string, (kit: Kit, r: Rand, z: number) => void> = {
    wood: (kit, r, z) => { for (let k = 0; k < 6; k++) kit.add('cylinder', 'wood', [-0.32 + k % 4 * 0.21 + (k > 3 ? 0.11 : 0), 0.76 + (k > 3 ? 0.17 : 0), z], [0.19, 0.5, 0.19], vary(r, '#a0764c', 0.2), [Math.PI / 2, 0, 0]) },
    stone: (kit, r, z) => { for (let k = 0; k < 8; k++) { const s = r.range(0.2, 0.32); kit.add('bud', 'stone', [r.around(0.32), 0.76 + (k > 4 ? 0.18 : 0), z + r.around(0.16)], [s, s * 0.8, s], vary(r, '#a59c92', 0.15), [r.range(0, 6), r.range(0, 6), 0]) } },
    ore: (kit, r, z) => { for (let k = 0; k < 8; k++) { const s = r.range(0.17, 0.28); kit.add('bud', 'metal', [r.around(0.32), 0.76 + (k > 4 ? 0.16 : 0), z + r.around(0.16)], [s, s * 0.8, s], vary(r, k % 2 ? '#e0ac3c' : '#a59c92', 0.12), [r.range(0, 6), r.range(0, 6), 0]) } },
    food: (kit, r, z) => { crate(kit, r, [-0.22, 0.65, z], [0.38, 0.26, 0.4], 0.05, '#b3392a'); if (z > 0.6) barrel(kit, r, [0.25, 0.65, z], 0.46); else crate(kit, r, [0.24, 0.65, z], [0.38, 0.26, 0.4], -0.05, '#7a3c5c') },
}
const built = (f: (kit: Kit, r: Rand) => void, seed = 3): O3 => { const k = new Kit(); f(k, stream(seed, 'wagon')); return k.build() }

export class Wagon {
    readonly root = new Object3D()
    private _wheels: O3[] = []
    private _loads = new Map<string, O3[]>()
    /** the hind axle's middle, and how far it has rolled */
    private _x = 0
    private _z = 0
    private _rolled = 0
    private _set = false
    constructor() {
        this.root.name = 'Wagon'
        this.root.userData.userSelectable = false
        this.root.add(built(bed))
        for (const [x, z] of [[-0.68, 0], [0.68, 0], [-0.68, 1.24], [0.68, 1.24]]) { const w = built(wheel); w.position.set(x, RADIUS, z); this._wheels.push(w); this.root.add(w) }
    }
    /** drawn behind a horse there; `up`: it hangs from the player's hand, so high */
    step(horse: {x: number, z: number, angle: number}, height: (x: number, z: number) => number, load: {what: string | null, many: number}, holds: number, up = 0) {
        const hx = horse.x - Math.sin(horse.angle) * HITCH, hz = horse.z - Math.cos(horse.angle) * HITCH
        if (!this._set || Math.hypot(hx - this._x, hz - this._z) > LONG * 2.5) { this._set = true; this._x = hx - Math.sin(horse.angle) * LONG; this._z = hz - Math.cos(horse.angle) * LONG }
        const dx = hx - this._x, dz = hz - this._z, d = Math.hypot(dx, dz) || 1, x = hx - dx / d * LONG, z = hz - dz / d * LONG
        // (forward or back: along itself)
        this._rolled += ((x - this._x) * dx + (z - this._z) * dz) / d / RADIUS
        this._x = x
        this._z = z
        const angle = Math.atan2(dx, dz), y = height(x, z), fx = x + Math.sin(angle) * 1.24, fz = z + Math.cos(angle) * 1.24
        this.root.position.set(x, y + up, z)
        this.root.rotation.set(-Math.atan2(height(fx, fz) - y, 1.24), angle, 0, 'YXZ')
        for (const w of this._wheels) w.rotation.x = this._rolled % TAU
        const n = load.what ? Math.ceil(load.many / holds * 4) : 0
        if (load.what && !this._loads.has(load.what)) { const l = [0, 1, 2, 3].map(k => built((kit, r) => LOADS[load.what!](kit, r, -0.12 + k * 0.5), 5 + k)); this._loads.set(load.what, l); this.root.add(...l) }
        for (const [what, l] of this._loads) l.forEach((o, k) => { o.visible = what === load.what && k < n })
    }
}
