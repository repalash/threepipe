import {BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, Mesh, Object3D, type PhysicalMaterial, RGBAFormat, RGFormat} from 'threepipe'
import type {Outline} from './border.js'
import {Land} from './land.js'

// The land drawn: a mesh in pieces of 32 m, fine where it steps, coarse where it is even, each as fine as its neighbour
// along the edge they share; and the same heights as a texture, for the grass to stand on. The country beyond is flat.

const PIECE = 32

export class GroundMesh {
    readonly root = new Object3D()
    /** height, cover, how much it rises a metre along x and along z; half floats */
    readonly map: DataTexture
    /** how far inside sand, and whether something stands there that no grass grows through; half floats */
    readonly sand: DataTexture
    private _data: Uint16Array<ArrayBuffer>
    private _sandy: Uint16Array<ArrayBuffer>
    private _pieces = new Map<string, Mesh>()
    private _range: Float32Array
    private _tiles: number
    lowest = 0

    constructor(readonly land: Land, private _material: PhysicalMaterial) {
        this.root.name = 'Ground'
        const n = land.side
        this._data = new Uint16Array(n * n * 4)
        this.map = new DataTexture(this._data, n, n, RGBAFormat, HalfFloatType)
        this._sandy = new Uint16Array(n * n * 2)
        this.sand = new DataTexture(this._sandy, n, n, RGFormat, HalfFloatType)
        for (const t of [this.map, this.sand]) {
            t.minFilter = t.magFilter = LinearFilter
            t.wrapS = t.wrapT = ClampToEdgeWrapping
            t.generateMipmaps = false
            t.userData.disposeOnIdle = false
        }
        this._tiles = Math.ceil(land.like.size / 4)
        this._range = new Float32Array(this._tiles * this._tiles * 2)
        this.update([0, 0, n - 1, n - 1])
        // beyond the map
        const s = land.like.size / 2, far = s * 4, quads = [[-far, -far, far, -s], [-far, s, far, far], [-far, -s, -s, s], [s, -s, far, s]], p: number[] = [], uv: number[] = [], nn: number[] = [], idx: number[] = []
        for (const [x0, z0, x1, z1] of quads) { const b = p.length / 3; for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { p.push(x, 0, z); uv.push(x, z); nn.push(0, 1, 0) } idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3) }
        const g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3))
        g.setAttribute('normal', new BufferAttribute(new Float32Array(nn), 3))
        g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
        g.setIndex(idx)
        this._add('beyond', g)
    }

    private _add(key: string, g: BufferGeometry) {
        const old = this._pieces.get(key), m = new Mesh(g, this._material)
        old?.removeFromParent()
        old?.geometry.dispose()
        m.name = 'Ground ' + key
        m.castShadow = m.receiveShadow = true
        this._pieces.set(key, m)
        this.root.add(m)
    }

    /** the lowest and highest ground of a 4 m tile, by its corner in metres */
    range = (x: number, z: number, side: number): [number, number] => {
        const s = this.land.like.size / 2, i = Math.min(this._tiles - 1, Math.max(0, Math.floor((x + s) / side))), j = Math.min(this._tiles - 1, Math.max(0, Math.floor((z + s) / side))), k = (j * this._tiles + i) * 2
        return [this._range[k], this._range[k + 1]]
    }

    /** the part of the samples that changed: [i0, j0, i1, j1] */
    update([i0, j0, i1, j1]: [number, number, number, number], heights = true) {
        const {land, _data: d} = this, n = land.side, s = land.samples, F = Land.FINE, c = (v: number) => Math.min(n - 1, Math.max(0, v))
        // (a sample's slope is of its neighbours too: one more all round)
        for (let j = c(j0 - 1); j <= c(j1 + 1); j++) for (let i = c(i0 - 1); i <= c(i1 + 1); i++) {
            const k = (j * n + i) * 2, half = DataUtils.toHalfFloat, at = (a: number, b: number) => s[(c(b) * n + c(a)) * 2]
            d[k * 2] = half(s[k])
            d[k * 2 + 1] = half(s[k + 1])
            d[k * 2 + 2] = half((at(i + 1, j) - at(i - 1, j)) * F / 2)
            d[k * 2 + 3] = half((at(i, j + 1) - at(i, j - 1)) * F / 2)
            this._sandy[(j * n + i) * 2] = DataUtils.toHalfFloat(land.sand[j * n + i])
        }
        this.sand.needsUpdate = true
        if (!heights) return
        this.map.needsUpdate = true
        const t = 4 * F
        for (let b = Math.floor(c(j0) / t); b <= Math.min(this._tiles - 1, Math.floor(c(j1) / t)); b++) for (let a = Math.floor(c(i0) / t); a <= Math.min(this._tiles - 1, Math.floor(c(i1) / t)); a++) {
            let lo = Infinity, hi = -Infinity
            for (let j = b * t; j <= c((b + 1) * t); j += 2) for (let i = a * t; i <= c((a + 1) * t); i += 2) { const h = s[(j * n + i) * 2]; if (h < lo) lo = h; if (h > hi) hi = h }
            this._range.set([lo, hi], (b * this._tiles + a) * 2)
        }
        this.lowest = this._range.reduce((a, v, i) => i % 2 ? a : Math.min(a, v), 0)
        const pieces = Math.ceil(land.like.size / PIECE), q = PIECE * F
        // (one more all round: an edge goes with its neighbour's)
        for (let b = Math.max(0, Math.floor((c(j0) - 1) / q) - 1); b <= Math.min(pieces - 1, Math.floor((c(j1) + 1) / q) + 1); b++) for (let a = Math.max(0, Math.floor((c(i0) - 1) / q) - 1); a <= Math.min(pieces - 1, Math.floor((c(i1) + 1) / q) + 1); a++) this._add(a + ',' + b, this._piece(a, b))
    }

    private _stood: number[] = []
    /** where things stand: no blades there */
    clear(places: {of: Outline, about: [x: number, z: number, reach: number]}[]) {
        const n = this.land.side, F = Land.FINE, s = this.land.like.size / 2, one = DataUtils.toHalfFloat(1), c = (v: number) => Math.min(n - 1, Math.max(0, Math.round((v + s) * F)))
        for (const k of this._stood) this._sandy[k] = 0
        this._stood = []
        for (const {of, about: [x, z, r]} of places) for (let j = c(z - r); j <= c(z + r); j++) for (let i = c(x - r); i <= c(x + r); i++) if (of(i / F - s, j / F - s) > -0.05) { const k = (j * n + i) * 2 + 1; this._sandy[k] = one; this._stood.push(k) }
        this.sand.needsUpdate = true
    }

    /** how many samples a side of its squares spans: 1 where the land steps, 4 on slopes */
    private _step(a: number, b: number): number {
        const {land} = this, q = PIECE * Land.FINE, n = land.side, s = land.samples
        if (a < 0 || b < 0 || a * q >= n - 1 || b * q >= n - 1) return 4
        for (let j = b * q; j < Math.min(n - 1, (b + 1) * q); j++) for (let i = a * q; i < Math.min(n - 1, (a + 1) * q); i++) {
            const k = (j * n + i) * 2
            if (Math.abs(s[k + 2] - s[k]) > 0.13 || Math.abs(s[k + n * 2] - s[k]) > 0.13) return 1
        }
        return 4
    }

    private _piece(a: number, b: number): BufferGeometry {
        const {land} = this, F = Land.FINE, q = PIECE * F, n = land.side, s = land.samples, own = this._step(a, b), half = land.like.size / 2
        const w = Math.min(q, n - 1 - a * q) / own, h = Math.min(q, n - 1 - b * q) / own, count = (w + 1) * (h + 1), p = new Float32Array(count * 3), nn = new Float32Array(count * 3), uv = new Float32Array(count * 2)
        const at = (i: number, j: number) => s[(Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))) * 2]
        // a fine piece beside a coarse one: its edge's points on the coarse one's lines, so that no light comes through
        const by = own === 1 ? {w: this._step(a - 1, b), e: this._step(a + 1, b), n: this._step(a, b - 1), s: this._step(a, b + 1)} : null
        const on = (i: number, j: number, along: 'x' | 'z', step: number) => {
            const v = along === 'x' ? i : j, v0 = Math.floor(v / step) * step, t = (v - v0) / step
            return along === 'x' ? at(v0, j) * (1 - t) + at(v0 + step, j) * t : at(i, v0) * (1 - t) + at(i, v0 + step) * t
        }
        for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
            const i = a * q + x * own, j = b * q + y * own, k = y * (w + 1) + x
            const e = by && (x === 0 && by.w > 1 ? on(i, j, 'z', by.w) : x === w && by.e > 1 ? on(i, j, 'z', by.e) : y === 0 && by.n > 1 ? on(i, j, 'x', by.n) : y === h && by.s > 1 ? on(i, j, 'x', by.s) : null)
            p.set([i / F - half, e ?? at(i, j), j / F - half], k * 3)
            uv.set([i / F - half, j / F - half], k * 2)
            const dx = (at(i + 1, j) - at(i - 1, j)) * F / 2, dz = (at(i, j + 1) - at(i, j - 1)) * F / 2, l = 1 / Math.hypot(dx, 1, dz)
            nn.set([-dx * l, l, -dz * l], k * 3)
        }
        const idx = new Uint32Array(w * h * 6)
        for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 6) { const o = y * (w + 1) + x; idx.set([o, o + w + 1, o + 1, o + 1, o + w + 1, o + w + 2], k) }
        const g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(p, 3))
        g.setAttribute('normal', new BufferAttribute(nn, 3))
        g.setAttribute('uv', new BufferAttribute(uv, 2))
        g.setIndex(new BufferAttribute(idx, 1))
        return g
    }

    dispose() {
        for (const m of this._pieces.values()) { m.removeFromParent(); m.geometry.dispose() }
        this.map.dispose()
        this.sand.dispose()
        this.root.removeFromParent()
    }
}
