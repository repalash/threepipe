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
        this._add('beyond', land.big ? this._around() : g)
    }
    /** beyond the Big land: it goes on as it is at its edge, sinking slowly (its first row lies under the land's own) */
    private _around(): BufferGeometry {
        const {land} = this, s = land.like.size / 2, out = [16, 48, 110, 210, 380], inner = Array.from({length: Math.round(s * 2 / 4) - 1}, (_, k) => -s + 4 * (k + 1)), at = [...out.map(d => -s - d).reverse(), -s + 0.6, ...inner, s - 0.6, ...out.map(d => s + d)], n = at.length, p = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx: number[] = []
        for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { const x = at[i], z = at[j], d = Math.max(0, Math.abs(x) - s, Math.abs(z) - s), h = land.height(x, z); p.set([x, (h > 0 ? h * (1 - 0.6 * Math.min(1, d / 260)) : h) - (d ? 0 : 0.3), z], k * 3); uv.set([x, z], k * 2) }
        const q = out.length
        for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) if (i < q || j < q || i >= n - 1 - q || j >= n - 1 - q) { const o = j * n + i; idx.push(o, o + n, o + 1, o + 1, o + n, o + n + 1) }
        const g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(p, 3))
        g.setAttribute('uv', new BufferAttribute(uv, 2))
        g.setIndex(idx)
        g.computeVertexNormals()
        return g
    }

    /** a piece of it: where it lies, and drawn from near to far with ever fewer squares, each made when it is first needed */
    private _levels = new Map<Mesh, {a: number, b: number, steps: number[], shapes: (BufferGeometry | null)[], off: number[] | null, now: number, x: number, y: number, z: number}>()
    private _add(key: string, g: BufferGeometry, at?: [a: number, b: number]) {
        const old = this._pieces.get(key), m = new Mesh(g, this._material)
        g.userData.disposeOnIdle = false
        old?.removeFromParent()
        for (const o of old && this._levels.get(old)?.shapes || [old?.geometry]) o?.dispose()
        if (old) this._levels.delete(old)
        if (at) {
            const own = this._step(...at), F = Land.FINE, half = this.land.like.size / 2, x = (at[0] + 0.5) * PIECE - half, z = (at[1] + 0.5) * PIECE - half
            this._levels.set(m, {a: at[0], b: at[1], steps: [1, 2, 4, 8, 16].filter(v => v >= own && v <= PIECE * F), shapes: [g], off: null, now: 0, x, y: this.land.height(x, z), z})
        }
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
        for (let b = Math.max(0, Math.floor((c(j0) - 1) / q) - 1); b <= Math.min(pieces - 1, Math.floor((c(j1) + 1) / q) + 1); b++) for (let a = Math.max(0, Math.floor((c(i0) - 1) / q) - 1); a <= Math.min(pieces - 1, Math.floor((c(i1) + 1) / q) + 1); a++) this._add(a + ',' + b, this._piece(a, b), [a, b])
    }

    /** how far each coarser drawing of a piece is off the land at most (metres) */
    private _offs(a: number, b: number, steps: number[]): number[] {
        const {land} = this, q = PIECE * Land.FINE, n = land.side, s = land.samples, at = (i: number, j: number) => s[(Math.min(n - 1, j) * n + Math.min(n - 1, i)) * 2], by = Math.max(steps[0], 2)
        let most = 0
        return steps.map((step, k) => {
            if (!k) return 0
            for (let j = b * q; j <= (b + 1) * q; j += by) for (let i = a * q; i <= (a + 1) * q; i += by) {
                const x = Math.floor(i / step) * step, z = Math.floor(j / step) * step, u = (i - x) / step, w = (j - z) / step
                most = Math.max(most, Math.abs(at(i, j) - (at(x, z) * (1 - u) + at(x + step, z) * u) * (1 - w) - (at(x, z + step) * (1 - u) + at(x + step, z + step) * u) * w))
            }
            return most
        })
    }
    /** Each piece as coarse as one cannot see from here (`dots`: how many a metre has, a metre off). Whether any changed */
    far(eye: {x: number, y: number, z: number}, dots: number): boolean {
        let changed = false
        for (const [m, l] of this._levels) {
            // (as near as its nearest corner)
            const away = Math.max(1, Math.hypot(Math.max(0, Math.abs(eye.x - l.x) - PIECE / 2), eye.y - l.y, Math.max(0, Math.abs(eye.z - l.z) - PIECE / 2))), px = dots / away
            let k = 0
            if (away > 45) { l.off ??= this._offs(l.a, l.b, l.steps); for (let o = 1; o < l.steps.length; o++) if (l.off[o] * px < (o > l.now ? 0.45 : 0.6) && l.steps[o] / Land.FINE * px < 34) k = o }
            if (k === l.now) continue
            l.now = k
            const g = l.shapes[k] ??= this._piece(l.a, l.b, l.steps[k])
            g.userData.disposeOnIdle = false
            m.geometry = g
            changed = true
        }
        return changed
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
        // (the Big land is steep but even: fine only where something was cut into it, a river's bank, a terrace)
        if (land.big) {
            const r = land.raw
            if (r) for (let j = b * q; j < Math.min(n, (b + 1) * q + 1); j += 2) for (let i = a * q; i < Math.min(n, (a + 1) * q + 1); i += 2) if (Math.abs(s[(j * n + i) * 2] - r[j * n + i]) > 0.06) return 1
            return 4
        }
        for (let j = b * q; j < Math.min(n - 1, (b + 1) * q); j++) for (let i = a * q; i < Math.min(n - 1, (a + 1) * q); i++) {
            const k = (j * n + i) * 2
            if (Math.abs(s[k + 2] - s[k]) > 0.13 || Math.abs(s[k + n * 2] - s[k]) > 0.13) return 1
        }
        return 4
    }

    private _piece(a: number, b: number, step = this._step(a, b)): BufferGeometry {
        const {land} = this, F = Land.FINE, q = PIECE * F, n = land.side, s = land.samples, own = step, half = land.like.size / 2
        const w = Math.ceil(Math.min(q, n - 1 - a * q) / own), h = Math.ceil(Math.min(q, n - 1 - b * q) / own), rim = 2 * (w + h), count = (w + 1) * (h + 1) + rim, p = new Float32Array(count * 3), nn = new Float32Array(count * 3), uv = new Float32Array(count * 2)
        const at = (i: number, j: number) => s[(Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))) * 2]
        // a fine piece beside a coarse one: its edge's points on the coarse one's lines, so that no light comes through
        const by = own === 1 ? {w: this._step(a - 1, b), e: this._step(a + 1, b), n: this._step(a, b - 1), s: this._step(a, b + 1)} : null
        const on = (i: number, j: number, along: 'x' | 'z', span: number) => {
            const v = along === 'x' ? i : j, v0 = Math.floor(v / span) * span, t = (v - v0) / span
            return along === 'x' ? at(v0, j) * (1 - t) + at(v0 + span, j) * t : at(i, v0) * (1 - t) + at(i, v0 + span) * t
        }
        for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
            const i = Math.min(n - 1, a * q + x * own), j = Math.min(n - 1, b * q + y * own), k = y * (w + 1) + x
            const e = by && (x === 0 && by.w > 1 ? on(i, j, 'z', by.w) : x === w && by.e > 1 ? on(i, j, 'z', by.e) : y === 0 && by.n > 1 ? on(i, j, 'x', by.n) : y === h && by.s > 1 ? on(i, j, 'x', by.s) : null)
            p.set([i / F - half, e ?? at(i, j), j / F - half], k * 3)
            uv.set([i / F - half, j / F - half], k * 2)
            const dx = (at(i + 1, j) - at(i - 1, j)) * F / 2, dz = (at(i, j + 1) - at(i, j - 1)) * F / 2, l = 1 / Math.hypot(dx, 1, dz)
            nn.set([-dx * l, l, -dz * l], k * 3)
        }
        const idx = new Uint32Array((w * h + rim) * 6)
        for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 6) { const o = y * (w + 1) + x; idx.set([o, o + w + 1, o + 1, o + 1, o + w + 1, o + w + 2], k) }
        // (a hem hangs from its edge: beside a piece with other squares no light comes through)
        const edge = [...Array.from({length: w}, (_, x) => x), ...Array.from({length: h}, (_, y) => y * (w + 1) + w), ...Array.from({length: w}, (_, x) => h * (w + 1) + w - x), ...Array.from({length: h}, (_, y) => (h - y) * (w + 1))], from = (w + 1) * (h + 1), deep = 0.35 + own / F * 0.35
        edge.forEach((o, k) => {
            const e = from + k, next = edge[(k + 1) % rim], down = from + (k + 1) % rim
            p.set([p[o * 3], p[o * 3 + 1] - deep, p[o * 3 + 2]], e * 3)
            uv.set([uv[o * 2], uv[o * 2 + 1]], e * 2)
            nn.set([nn[o * 3], nn[o * 3 + 1], nn[o * 3 + 2]], e * 3)
            idx.set([o, next, e, e, next, down], (w * h + k) * 6)
        })
        const g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(p, 3))
        g.setAttribute('normal', new BufferAttribute(nn, 3))
        g.setAttribute('uv', new BufferAttribute(uv, 2))
        g.setIndex(new BufferAttribute(idx, 1))
        return g
    }

    dispose() {
        for (const m of this._pieces.values()) { m.removeFromParent(); for (const g of this._levels.get(m)?.shapes ?? [m.geometry]) g?.dispose() }
        this._levels.clear()
        this.map.dispose()
        this.sand.dispose()
        this.root.removeFromParent()
    }
}
