import {BufferAttribute, BufferGeometry, CanvasTexture, LinearSRGBColorSpace, Mesh, PhysicalMaterial, RepeatWrapping, ThreeViewer} from 'threepipe'
import type {Sim} from '../physics/sim.js'

const CAP = 420, STEP = 0.14, HALF = 0.16

/** The tyre tracks the truck leaves on soft ground: two ribbons with the tread pressed in, dark and damp, fading at their far end. */
export class TyreTracks {
    private readonly _mesh: Mesh
    private readonly _pos = new Float32Array(CAP * 4 * 3)
    private readonly _uv = new Float32Array(CAP * 4 * 2)
    private readonly _a = new Float32Array(CAP * 4 * 4)
    private _n = 0
    private _last = NaN
    private _v = 0

    constructor(readonly viewer: ThreeViewer, readonly z = 0.76) {
        const g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(this._pos, 3))
        g.setAttribute('normal', new BufferAttribute(new Float32Array(CAP * 12).map((_, i) => i % 3 === 1 ? 1 : 0), 3))
        g.setAttribute('uv', new BufferAttribute(this._uv, 2))
        g.setAttribute('color', new BufferAttribute(this._a, 4))
        g.setIndex(new BufferAttribute(new Uint32Array((CAP - 1) * 12), 1))
        const m = new PhysicalMaterial({color: '#1d130b', roughness: 0.55, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4} as any)
        m.vertexColors = true
        m.alphaMap = tread()
        m.name = 'Tyre tracks'
        m.userData.renderToGBuffer = false
        this._mesh = new Mesh(g, m)
        this._mesh.name = 'Tyre tracks'
        this._mesh.frustumCulled = false
        this._mesh.castShadow = false
        this._mesh.userData.__keepShadowDef = true // threepipe sets castShadow on add otherwise
        this._mesh.receiveShadow = true
        this._mesh.renderOrder = 1
        viewer.scene.addObject(this._mesh as any)
    }

    /** soft: how deep the ground takes the tread at x (0 none: stone, wood, water). */
    update(sim: Sim, ground: (x: number, z: number) => number, soft: (x: number) => number) {
        const v = sim.vehicle, w = v.wheels[0].getPosition(), x = w.x
        if (!(Math.abs(x - this._last) < 2)) this._last = x
        while (Math.abs(x - this._last) >= STEP) {
            this._last += Math.sign(x - this._last) * STEP
            this._add(this._last, v.grounded[0] ? soft(this._last) : 0, ground)
        }
    }

    private _add(x: number, k: number, ground: (x: number, z: number) => number) {
        const i = this._n++ % CAP
        this._v += STEP / 0.62
        for (let s = 0; s < 2; s++) for (let e = 0; e < 2; e++) {
            const q = i * 4 + s * 2 + e, z = (s ? 1 : -1) * this.z + (e ? HALF : -HALF)
            this._pos.set([x, ground(x, z) + 0.014, z], q * 3)
            this._uv.set([e, this._v], q * 2)
            this._a.set([1, 1, 1, k], q * 4)
        }
        const g = this._mesh.geometry, I = g.index!.array as Uint32Array, n = Math.min(this._n, CAP), first = this._n - n
        let o = 0
        for (let j = 0; j < n - 1; j++) {
            const a = (first + j) % CAP * 4, b = (first + j + 1) % CAP * 4
            // the oldest metres fade out
            if (j < 40 && n === CAP) for (let q = 0; q < 4; q++) this._a[(a + q) * 4 + 3] *= 0.97
            for (const s of [0, 2]) { I.set([a + s, a + s + 1, b + s, b + s, a + s + 1, b + s + 1], o); o += 6 }
        }
        g.setDrawRange(0, o)
        g.index!.needsUpdate = true
        for (const [name, size] of [['position', 12], ['uv', 8]] as const) {
            const a = g.attributes[name] as BufferAttribute
            a.addUpdateRange(i * size, size)
            a.needsUpdate = true
        }
        g.attributes.color.needsUpdate = true
    }

    clear() {
        this._n = 0
        this._last = NaN
        this._mesh.geometry.setDrawRange(0, 0)
    }
}

/** Off-road lugs, as an opacity. */
function tread() {
    const c = document.createElement('canvas')
    c.width = 64; c.height = 128
    const g = c.getContext('2d')!
    g.fillStyle = '#4c4c4c'; g.fillRect(0, 0, 64, 128)
    g.fillStyle = '#d8d8d8'
    for (let i = 0; i < 4; i++) for (const s of [0, 1]) {
        g.save(); g.translate(s ? 64 : 0, i * 32 + (s ? 16 : 0)); g.scale(s ? -1 : 1, 1)
        for (const dy of [0, -128, 128]) { g.beginPath(); g.moveTo(3, 4 + dy); g.lineTo(18, 4 + dy); g.lineTo(38, 15 + dy); g.lineTo(38, 25 + dy); g.lineTo(17, 15 + dy); g.lineTo(3, 15 + dy); g.fill() }
        g.restore()
    }
    const e = g.createLinearGradient(0, 0, 64, 0)
    e.addColorStop(0, 'rgba(0,0,0,1)'); e.addColorStop(0.14, 'rgba(0,0,0,0)'); e.addColorStop(0.86, 'rgba(0,0,0,0)'); e.addColorStop(1, 'rgba(0,0,0,1)')
    g.fillStyle = e; g.fillRect(0, 0, 64, 128)
    const t = new CanvasTexture(c)
    t.wrapT = RepeatWrapping
    t.colorSpace = LinearSRGBColorSpace
    t.anisotropy = 8
    return t
}
