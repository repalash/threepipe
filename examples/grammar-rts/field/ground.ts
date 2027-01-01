import {Box3, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, Mesh, MirroredRepeatWrapping, Object3D, type PhysicalMaterial, RedFormat, RGBAFormat, RGFormat, Sphere, Vector3, type WebGLRenderer} from 'threepipe'
import type {Outline} from './border.js'
import type {Beyond} from './beyond.js'
import {Land} from './land.js'

// The land drawn: a mesh in pieces of 32 m, fine where it steps, coarse where it is even, each as fine as its neighbour
// along the edge they share; and the same heights as a texture, for the grass to stand on. The country beyond is flat. From far
// off the pieces of a large square are drawn as one: together they have no more triangles than they had, in a hundredth of the drawings.

const PIECE = 32
/** A part of a picture that is on the graphics card already, sent again: a large land's is 46 MB, and a brush changes a corner of it. Whether it could be.
 * (It is given from its first row on: Safari hands on all that lies before the part too, to another process, for each footprint up to 23 MB) */
export function resend(renderer: WebGLRenderer, t: DataTexture, [i0, j0, i1, j1]: [number, number, number, number]): boolean {
    const on = renderer.properties.get(t) as {__webglTexture?: WebGLTexture, __version?: number}
    if (!on.__webglTexture || on.__version !== t.version) return false
    const gl = renderer.getContext() as WebGL2RenderingContext, half = t.type === HalfFloatType
    renderer.state.bindTexture(gl.TEXTURE_2D, on.__webglTexture as any)
    for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE], [gl.UNPACK_ALIGNMENT, half ? 2 : 1], [gl.UNPACK_ROW_LENGTH, t.image.width], [gl.UNPACK_SKIP_PIXELS, 0], [gl.UNPACK_SKIP_ROWS, 0]] as const) gl.pixelStorei(k, v)
    const all = t.image.data as unknown as Uint8Array, each = all.length / (t.image.width * t.image.height), at = (i: number, j: number) => (j * t.image.width + i) * each
    gl.texSubImage2D(gl.TEXTURE_2D, 0, i0, j0, i1 - i0 + 1, j1 - j0 + 1, t.format === RGFormat ? gl.RG : t.format === RedFormat ? gl.RED : gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, all.subarray(at(i0, j0), at(i1 + 1, j1)))
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0)
    return true
}

/** a large square: so many pieces a side, from so far off (metres, its nearest corner) */
const WHOLES = [{side: 12, from: 330}, {side: 4, from: 95}] as const
/** pieces as one geometry, each as it is now */
export function asOne(all: BufferGeometry[]): BufferGeometry {
    const g = new BufferGeometry(), corners = all.reduce((n, o) => n + o.attributes.position.count, 0), index = new Uint32Array(all.reduce((n, o) => n + o.index!.count, 0))
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) { const to = new Float32Array(corners * size); let at = 0; for (const o of all) { to.set(o.attributes[name].array as Float32Array, at); at += o.attributes[name].count * size } g.setAttribute(name, new BufferAttribute(to, size)) }
    let at = 0, from = 0
    for (const o of all) { const ix = o.index!.array; for (let k = 0; k < ix.length; k++) index[at + k] = ix[k] + from; at += ix.length; from += o.attributes.position.count }
    g.setIndex(new BufferAttribute(index, 1))
    g.userData.disposeOnIdle = false
    const box = new Box3()
    for (const o of all) { if (!o.boundingBox) o.computeBoundingBox(); box.union(o.boundingBox!) }
    return bounded(g, box)
}
/** how far it reaches is known already: three.js would go through all corners for it */
function bounded(g: BufferGeometry, box: Box3) { g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new Sphere()); return g }

export class GroundMesh {
    readonly root = new Object3D()
    /** height, cover, how much it rises a metre along x and along z; half floats */
    readonly map: DataTexture
    /** how far inside sand, and whether something stands there that no grass grows through; half floats */
    readonly sand: DataTexture
    private _sandy: Uint16Array<ArrayBuffer>
    private _pieces = new Map<string, Mesh>()
    private _range: Float32Array
    private _tiles: number
    /** the lowest and the highest ground there is */
    span: [number, number] = [0, 0]

    constructor(readonly land: Land, private _material: PhysicalMaterial) {
        this.root.name = 'Ground'
        const n = land.side
        // (how high, what covers it, how it rises along x and z: made from the samples when it is sent. Kept here too it would be 46 MB)
        this.map = new DataTexture(null, n, n, RGBAFormat, HalfFloatType)
        this.map.source.dataReady = false
        this.map.needsUpdate = true
        this._sandy = new Uint16Array(n * n * 2)
        this.sand = new DataTexture(this._sandy, n, n, RGFormat, HalfFloatType)
        for (const t of [this.map, this.sand]) {
            t.minFilter = t.magFilter = LinearFilter
            // (past the edge the land is its own mirror image: beyond.ts)
            t.wrapS = t.wrapT = land.open ? MirroredRepeatWrapping : ClampToEdgeWrapping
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
        if (!land.open) this._add('beyond', g)
    }
    private _beyond?: Beyond
    /** The world past the edge of a land */
    around(b: Beyond) { this._beyond = b; this._add('beyond', b.mesh()) }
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
        this._other = true
        m.castShadow = m.receiveShadow = true
        this._pieces.set(key, m)
        this.root.add(m)
    }

    /** the lowest and highest ground of a 4 m tile, by its corner in metres */
    range = (x: number, z: number, side: number): [number, number] => {
        const s = this.land.like.size / 2, i = Math.min(this._tiles - 1, Math.max(0, Math.floor((x + s) / side))), j = Math.min(this._tiles - 1, Math.max(0, Math.floor((z + s) / side))), k = (j * this._tiles + i) * 2
        return [this._range[k], this._range[k + 1]]
    }

    /** what of the map the graphics card does not have yet */
    private _due: [number, number, number, number] | null = null
    /** the card lost all it had */
    lost() { this._due = [0, 0, this.land.side - 1, this.land.side - 1] }
    /** the map goes there, some rows after another */
    send(renderer: WebGLRenderer) {
        if (!this._due) return
        const [i0, j0, i1, j1] = this._due, {samples: s, side: n} = this.land, F = Land.FINE, half = DataUtils.toHalfFloat, w = i1 - i0 + 1, on = () => (renderer.properties.get(this.map) as {__webglTexture?: WebGLTexture}).__webglTexture, gl = renderer.getContext() as WebGL2RenderingContext
        this._due = null
        if (!on()) renderer.initTexture(this.map)
        renderer.state.bindTexture(gl.TEXTURE_2D, on() as any)
        for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE], [gl.UNPACK_ALIGNMENT, 2], [gl.UNPACK_ROW_LENGTH, 0], [gl.UNPACK_SKIP_PIXELS, 0], [gl.UNPACK_SKIP_ROWS, 0]] as const) gl.pixelStorei(k, v)
        const rows = 64, d = new Uint16Array(w * Math.min(rows, j1 - j0 + 1) * 4)
        for (let from = j0; from <= j1; from += rows) {
            const many = Math.min(rows, j1 - from + 1)
            for (let j = from, o = 0; j < from + many; j++) for (let i = i0, up = (j ? j - 1 : 0) * n, down = (j < n - 1 ? j + 1 : j) * n; i <= i1; i++, o += 4) {
                const k = (j * n + i) * 2
                d[o] = half(s[k])
                d[o + 1] = half(s[k + 1])
                d[o + 2] = half((s[i < n - 1 ? k + 2 : k] - s[i ? k - 2 : k]) * F / 2)
                d[o + 3] = half((s[(down + i) * 2] - s[(up + i) * 2]) * F / 2)
            }
            gl.texSubImage2D(gl.TEXTURE_2D, 0, i0, from, w, many, gl.RGBA, gl.HALF_FLOAT, d.subarray(0, w * many * 4))
        }
    }

    /** the part of the samples that changed: [i0, j0, i1, j1] */
    update([i0, j0, i1, j1]: [number, number, number, number], heights = true, /** a hand is shaping it: all as quick as can be, its pieces changed where they are */ live?: WebGLRenderer) {
        const {land} = this, n = land.side, s = land.samples, F = Land.FINE, c = (v: number) => Math.min(n - 1, Math.max(0, v))
        // (a sample's slope is of its neighbours too: one more all round)
        for (let j = c(j0 - 1); j <= c(j1 + 1); j++) for (let i = c(i0 - 1); i <= c(i1 + 1); i++) this._sandy[(j * n + i) * 2] = DataUtils.toHalfFloat(land.sand[j * n + i])
        const part: [number, number, number, number] = [c(i0 - 1), c(j0 - 1), c(i1 + 1), c(j1 + 1)]
        if (!live || !heights && !resend(live, this.sand, part)) this.sand.needsUpdate = true
        if (!heights) return
        this._due = this._due ? [Math.min(this._due[0], part[0]), Math.min(this._due[1], part[1]), Math.max(this._due[2], part[2]), Math.max(this._due[3], part[3])] : part
        if (live) this.send(live)
        const t = 4 * F
        for (let b = Math.floor(c(j0) / t); b <= Math.min(this._tiles - 1, Math.floor(c(j1) / t)); b++) for (let a = Math.floor(c(i0) / t); a <= Math.min(this._tiles - 1, Math.floor(c(i1) / t)); a++) {
            let lo = Infinity, hi = -Infinity
            for (let j = b * t; j <= c((b + 1) * t); j += 2) for (let i = a * t; i <= c((a + 1) * t); i += 2) { const h = s[(j * n + i) * 2]; if (h < lo) lo = h; if (h > hi) hi = h }
            this._range.set([lo, hi], (b * this._tiles + a) * 2)
        }
        let low = 0, high = 0
        for (let k = 0; k < this._range.length; k += 2) { if (this._range[k] < low) low = this._range[k]; if (this._range[k + 1] > high) high = this._range[k + 1] }
        this.span = [low, high]
        // (what mirrors it past the edge goes with it)
        const out = this._pieces.get('beyond'), m = (v: number) => c(v) / F - land.like.size / 2
        if (out && this._beyond) this._beyond.stand(out.geometry, [m(i0), m(j0), m(i1), m(j1)])
        const pieces = Math.ceil(land.like.size / PIECE), q = PIECE * F
        if (live) { for (let b = Math.floor(part[1] / q); b <= Math.min(pieces - 1, Math.floor(part[3] / q)); b++) for (let a = Math.floor(part[0] / q); a <= Math.min(pieces - 1, Math.floor(part[2] / q)); a++) this._lift(a, b, part); return }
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
            // (under a hand it is fine, and stays so until it is left alone)
            if (this._fine.size && this._fine.has(l.a + ',' + l.b)) continue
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
        return this._together(eye, changed) || changed
    }

    /** large squares that are drawn as one: of which pieces */
    private _wholes = new Map<string, {mesh: Mesh, of: BufferGeometry[], /** who is in it; how far off one was when it was put together */ who: string, away: number}>()
    private _eye = ''
    /** some of them are still to be put together anew */
    private _late = false
    get late() { return this._late }
    private _still = 0
    private _seen: [number, number, number] = [NaN, 0, 0]
    /** a piece was made anew */
    private _other = true
    /** Who of the pieces are far enough off to be drawn with their neighbours; whether that is other than before */
    private _together(eye: {x: number, y: number, z: number}, other: boolean): boolean {
        // (nobody moved, and no piece is other than it was: so it stays)
        if (!other && !this._late && !this._other && eye.x === this._seen[0] && eye.y === this._seen[1] && eye.z === this._seen[2]) return false
        this._seen = [eye.x, eye.y, eye.z]
        this._other = false
        const half = this.land.like.size / 2, many = Math.ceil(this.land.like.size / PIECE), want = new Map<string, {all: [Mesh, BufferGeometry][], who: string, away: number}>(), gone = new Set<Mesh>(), now = performance.now(), at = [eye.x, eye.y, eye.z].map(v => v.toFixed(1)).join()
        let changed = false
        this._late = false
        if (at !== this._eye) { this._eye = at; this._still = now }
        for (const {side, from} of WHOLES) for (let b = 0; b < many; b += side) for (let a = 0; a < many; a += side) {
            const key = side + ' ' + a + ' ' + b, x0 = a * PIECE - half, z0 = b * PIECE - half, away = Math.hypot(Math.max(0, x0 - eye.x, eye.x - x0 - side * PIECE), eye.y, Math.max(0, z0 - eye.z, eye.z - z0 - side * PIECE))
            // (it does not go to and fro at the border)
            if (away < (this._wholes.has(key) ? from * 0.94 : from)) continue
            const all: [Mesh, BufferGeometry][] = []
            let who = ''
            for (let j = b; j < Math.min(many, b + side); j++) for (let i = a; i < Math.min(many, a + side); i++) { const m = this._pieces.get(i + ',' + j); if (m && !gone.has(m) && !this._fine.has(i + ',' + j)) { all.push([m, m.geometry as BufferGeometry]); who += m.id + ' ' } }
            if (all.length < 2) continue
            want.set(key, {all, who, away})
            for (const [m] of all) gone.add(m)
        }
        for (const [key, w] of this._wholes) if (!want.has(key)) { w.mesh.removeFromParent(); w.mesh.geometry.dispose(); this._wholes.delete(key); changed = true }
        for (const [key, {all, who, away}] of want) {
            const was = this._wholes.get(key)
            if (was && was.of.length === all.length && all.every(([, g], k) => was.of[k] === g)) continue
            // (only finer or coarser than it was: that can wait till the view rests, or is another one altogether. Each takes the card a while)
            if (was?.who === who && now - this._still < 200 && away < was.away * 1.6 && away > was.away * 0.62) { this._late = true; continue }
            const mesh = was?.mesh ?? new Mesh(new BufferGeometry(), this._material)
            mesh.geometry.dispose()
            mesh.geometry = asOne(all.map(([, g]) => g))
            mesh.name = 'Ground whole'
            mesh.castShadow = mesh.receiveShadow = true
            if (!was) this.root.add(mesh)
            this._wholes.set(key, {mesh, of: all.map(([, g]) => g), who, away})
            changed = true
        }
        for (const m of this._pieces.values()) { const on = !gone.has(m); if (m.visible !== on) { m.visible = on; changed = true } }
        return changed
    }

    /** pieces under a hand: drawn fine until they are left alone */
    private _fine = new Set<string>()
    private _lift(a: number, b: number, [i0, j0, i1, j1]: [number, number, number, number]) {
        const key = a + ',' + b
        if (!this._fine.has(key)) { this._fine.add(key); this._add(key, this._piece(a, b), [a, b]); return }
        const m = this._pieces.get(key)!, l = this._levels.get(m)!, {land} = this, F = Land.FINE, q = PIECE * F, n = land.side, s = land.samples, g = l.shapes[0]!, p = g.attributes.position as BufferAttribute, nn = g.attributes.normal as BufferAttribute, P = p.array as Float32Array, N = nn.array as Float32Array
        const w = Math.min(q, n - 1 - a * q), h = Math.min(q, n - 1 - b * q), at = (i: number, j: number) => s[(Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))) * 2]
        if (l.now) { l.now = 0; m.geometry = g; this._other = true }
        for (let k = 1; k < l.shapes.length; k++) { l.shapes[k]?.dispose(); l.shapes[k] = null }
        l.off = null
        const y0 = Math.max(0, j0 - b * q), y1 = Math.min(h, j1 - b * q), x0 = Math.max(0, i0 - a * q), x1 = Math.min(w, i1 - a * q)
        for (let y = y0; y <= y1; y++) for (let x = x0, k = (y * (w + 1) + x0) * 3; x <= x1; x++, k += 3) {
            const i = a * q + x, j = b * q + y, dx = (at(i + 1, j) - at(i - 1, j)) * F / 2, dz = (at(i, j + 1) - at(i, j - 1)) * F / 2, r = 1 / Math.sqrt(dx * dx + 1 + dz * dz)
            P[k + 1] = at(i, j)
            N[k] = -dx * r; N[k + 1] = r; N[k + 2] = -dz * r
        }
        // (its hem hangs from its edge as before: left where it was it stood up out of whatever was dug)
        const from = (w + 1) * (h + 1), rim = 2 * (w + h), deep = 0.35 + 0.35 / F, edge = (k: number) => k < w ? k : k < w + h ? (k - w) * (w + 1) + w : k < 2 * w + h ? h * (w + 1) + w - (k - w - h) : (h - (k - 2 * w - h)) * (w + 1)
        const hem = x0 === 0 || y0 === 0 || x1 === w || y1 === h
        if (hem) for (let k = 0; k < rim; k++) { const o = edge(k) * 3, e = (from + k) * 3; P[e + 1] = P[o + 1] - deep; N[e] = N[o]; N[e + 1] = N[o + 1]; N[e + 2] = N[o + 2] }
        for (const o of [p, nn]) { o.clearUpdateRanges(); if (y1 >= y0) o.addUpdateRange(y0 * (w + 1) * 3, (y1 - y0 + 1) * (w + 1) * 3); if (hem) o.addUpdateRange(from * 3, rim * 3); o.needsUpdate = true }
        // (a sphere about it that holds any hill: worked out again when it is left alone)
        if (g.boundingSphere) g.boundingSphere.radius = Math.max(g.boundingSphere.radius, 60)
        if (g.boundingBox) { g.boundingBox.min.y -= 2; g.boundingBox.max.y += 2 }
    }
    /** the next piece there that is not fine yet (metres); whether there was one */
    ready([x0, z0, x1, z1]: [number, number, number, number]): boolean {
        const half = this.land.like.size / 2, most = Math.ceil(this.land.like.size / PIECE) - 1, c = (v: number) => Math.min(most, Math.max(0, Math.floor((v + half) / PIECE)))
        for (let b = c(z0); b <= c(z1); b++) for (let a = c(x0); a <= c(x1); a++) if (!this._fine.has(a + ',' + b)) { this._lift(a, b, [0, 0, 0, 0]); return true }
        return false
    }
    /** what a hand has left is drawn as coarse as it can be again, a piece at a time; whether there is more */
    rest(): boolean {
        const [key] = this._fine
        if (key === undefined) return false
        this._fine.delete(key)
        const [a, b] = key.split(',').map(Number)
        this._add(key, this._piece(a, b), [a, b])
        return this._fine.size > 0
    }

    private _stood: number[] = []
    /** where things stand: no blades there */
    clear(places: {of: Outline, about: [x: number, z: number, reach: number]}[], /** only what stands there is other than before (metres): that is sent on */ parts?: [number, number, number, number][], renderer?: WebGLRenderer) {
        const n = this.land.side, F = Land.FINE, s = this.land.like.size / 2, one = DataUtils.toHalfFloat(1), c = (v: number) => Math.min(n - 1, Math.max(0, Math.round((v + s) * F)))
        for (const k of this._stood) this._sandy[k] = 0
        this._stood = []
        for (const {of, about: [x, z, r]} of places) for (let j = c(z - r); j <= c(z + r); j++) for (let i = c(x - r); i <= c(x + r); i++) if (of(i / F - s, j / F - s) > -0.05) { const k = (j * n + i) * 2 + 1; this._sandy[k] = one; this._stood.push(k) }
        if (!parts || !renderer || !parts.every(([x0, z0, x1, z1]) => resend(renderer, this.sand, [c(x0), c(z0), c(x1), c(z1)]))) this.sand.needsUpdate = true
    }

    /** how many samples a side of its squares spans: 1 where the land steps, 4 on slopes */
    private _step(a: number, b: number): number {
        const {land} = this, q = PIECE * Land.FINE, n = land.side, s = land.samples
        if (a < 0 || b < 0 || a * q >= n - 1 || b * q >= n - 1) return 4
        if (this._fine.has(a + ',' + b)) return 1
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
        let lo = Infinity, hi = -Infinity
        for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
            const i = Math.min(n - 1, a * q + x * own), j = Math.min(n - 1, b * q + y * own), k = y * (w + 1) + x
            const e = by && (x === 0 && by.w > 1 ? on(i, j, 'z', by.w) : x === w && by.e > 1 ? on(i, j, 'z', by.e) : y === 0 && by.n > 1 ? on(i, j, 'x', by.n) : y === h && by.s > 1 ? on(i, j, 'x', by.s) : null)
            const X = i / F - half, Z = j / F - half, Y = e ?? at(i, j), dx = (at(i + 1, j) - at(i - 1, j)) * F / 2, dz = (at(i, j + 1) - at(i, j - 1)) * F / 2, l = 1 / Math.sqrt(dx * dx + 1 + dz * dz)
            p[k * 3] = X; p[k * 3 + 1] = Y; p[k * 3 + 2] = Z
            uv[k * 2] = X; uv[k * 2 + 1] = Z
            nn[k * 3] = -dx * l; nn[k * 3 + 1] = l; nn[k * 3 + 2] = -dz * l
            if (Y < lo) lo = Y
            if (Y > hi) hi = Y
        }
        const idx = new Uint32Array((w * h + rim) * 6)
        for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 6) { const o = y * (w + 1) + x; idx[k] = o; idx[k + 1] = idx[k + 4] = o + w + 1; idx[k + 2] = idx[k + 3] = o + 1; idx[k + 5] = o + w + 2 }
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
        bounded(g, new Box3(new Vector3(a * q / F - half, lo - deep, b * q / F - half), new Vector3(Math.min(n - 1, a * q + w * own) / F - half, hi, Math.min(n - 1, b * q + h * own) / F - half)))
        return g
    }

    dispose() {
        for (const m of this._pieces.values()) { m.removeFromParent(); for (const g of this._levels.get(m)?.shapes ?? [m.geometry]) g?.dispose() }
        for (const w of this._wholes.values()) { w.mesh.removeFromParent(); w.mesh.geometry.dispose() }
        this._wholes.clear()
        this._levels.clear()
        this.map.dispose()
        this.sand.dispose()
        this.root.removeFromParent()
    }
}
