import {BufferAttribute, BufferGeometry, type Material, Mesh, PhysicalMaterial} from 'threepipe'

// A mist over the land nobody has seen (the Sight rule), in a game begun on unknown land: one sheet over the map, high where nothing
// is known and down on the ground at the edge of what is, so that it hides what stands there without anything being taken away.

/** how high it lies over the land */
const HIGH = 10
/** it goes on past the map's edge, so many metres */
const PAST = 72
/** and its last row is drawn out to where nobody looks: the land has no edge one could see, however far off one is */
const OUT = 2400

export class Fog {
    readonly mesh: Mesh
    private _n: number
    private _now: Float32Array
    private _want: Float32Array
    private _y: Float32Array
    private _for: Uint8Array | null = null
    private _moves = true

    /** metres between two corners (more on a large land); how many of them lie past its edge */
    private _every: number
    private _past: number

    constructor(readonly size: number, /** the land goes on past its edge: there it is as known as at the edge */ private _open = false) {
        const every = this._every = size > 400 ? 6 : 4, past = this._past = PAST / every, n = this._n = Math.round(size / every) + 1 + 2 * past, g = new BufferGeometry(), index = new Uint32Array((n - 1) * (n - 1) * 6)
        for (let z = 0, k = 0; z < n - 1; z++) for (let x = 0; x < n - 1; x++) { const a = z * n + x; for (const i of [a, a + n, a + 1, a + 1, a + n, a + n + 1]) index[k++] = i }
        g.setAttribute('position', new BufferAttribute(new Float32Array(n * n * 3), 3))
        g.setAttribute('normal', new BufferAttribute(new Float32Array(n * n * 3).map((_, k) => k % 3 === 1 ? 1 : 0), 3))
        g.setAttribute('color', new BufferAttribute(new Float32Array(n * n * 4).fill(1), 4))
        g.setIndex(new BufferAttribute(index, 1))
        this._now = new Float32Array(n * n).fill(1)
        this._want = new Float32Array(n * n).fill(1)
        this._y = new Float32Array(n * n)
        const m = new PhysicalMaterial({color: '#dfe5f0', roughness: 1, transparent: true, vertexColors: true, depthWrite: false}) as unknown as Material
        m.name = 'Mist'
        m.userData.disposeOnIdle = false
        this.mesh = new Mesh(g, m as any)
        this.mesh.name = 'Mist'
        this.mesh.frustumCulled = false
        this.mesh.castShadow = this.mesh.receiveShadow = false
        Object.assign(this.mesh.userData, {__keepShadowDef: true, userSelectable: false})
        this.mesh.renderOrder = 5
        this.mesh.visible = false
    }

    /** a new game on this land */
    begin(height: (x: number, z: number) => number) {
        const n = this._n, half = this.size / 2, on = (k: number) => Math.max(0.1 - half, Math.min(half - 0.1, (k - this._past) * this._every - half))
        for (let z = 0, k = 0; z < n; z++) for (let x = 0; x < n; x++, k++) this._y[k] = height(on(x), on(z))
        this._now.fill(1)
        this._for = null
    }
    /** a moment on; `explored`: what is known, on squares of two metres, `w` to a side; whether it moves */
    step(dt: number, explored: Uint8Array, w: number): boolean {
        const n = this._n, per = this._every / 2, past = this._past
        let changed = !this._for
        if (!changed) for (let k = 0; k < explored.length; k++) if (explored[k] !== this._for![k]) { changed = true; break }
        if (changed) {
            this._for = explored.slice()
            // (how much of what is round a corner nobody has seen; soft at the edge)
            for (let z = 0, k = 0; z < n; z++) for (let x = 0; x < n; x++, k++) {
                let no = 0, all = 0
                for (let b = -3; b < 3; b++) for (let a = -3; a < 3; a++) { const in_ = (v: number) => this._open ? Math.min(w - 1, Math.max(0, v)) : v, i = in_((x - past) * per + a), j = in_((z - past) * per + b); all++; if (i < 0 || j < 0 || i >= w || j >= w || !explored[j * w + i]) no++ }
                const s = Math.max(0, Math.min(1, (no / Math.max(1, all) - 0.25) / 0.7))
                this._want[k] = s * s * (3 - 2 * s)
            }
            this._moves = true
        }
        if (!this._moves) return false
        const p = this.mesh.geometry.attributes.position as BufferAttribute, c = this.mesh.geometry.attributes.color as BufferAttribute, half = this.size / 2 + PAST, every = this._every, by = 1 - Math.exp(-dt * 2.4)
        let most = 0
        for (let z = 0, k = 0; z < n; z++) for (let x = 0; x < n; x++, k++) {
            const d = this._want[k] - this._now[k]
            this._now[k] += Math.abs(d) < 0.004 ? d : d * by
            most = Math.max(most, Math.abs(d))
            const a = this._now[k], roll = Math.sin(x * 0.9 + z * 0.35) + Math.sin(z * 0.8 - x * 0.4) * 0.8
            p.setXYZ(k, x * every - half + (x === 0 ? -OUT : x === n - 1 ? OUT : 0), this._y[k] + 0.1 + a * (HIGH + roll), z * every - half + (z === 0 ? -OUT : z === n - 1 ? OUT : 0))
            c.setW(k, Math.min(1, a * 1.25))
        }
        p.needsUpdate = c.needsUpdate = true
        this.mesh.geometry.computeVertexNormals()
        this._moves = most > 0.002
        return true
    }
}
