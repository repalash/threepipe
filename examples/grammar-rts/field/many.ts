import {BufferAttribute, type BufferGeometry, type Camera, DataTexture, DynamicDrawUsage, FloatType, InstancedBufferAttribute, InstancedBufferGeometry, type Material, type Matrix4, Mesh, MeshDepthMaterial, NearestFilter, Object3D, type PhysicalMaterial, RGBADepthPacking, RGBAFormat, RGBAIntegerFormat, UnsignedIntType, type WebGLRenderer} from 'threepipe'
import {laidBy, shaped, type Stuff, STUFF_VERTEX, stuffMaterial, stuffOf, UNIFORMS, type Way} from '../looklab/stuff.js'
import {sight} from './squares.js'

// Things of which there are many: trees, bushes, weeds, stones, what stands in gardens. Each kind is a few shapes, from near to far.
// All shapes of all kinds lie in one picture (a dot for each corner), all places in another; and what is drawn is a list: of this
// shape's next thirty-two triangles, at that place. So however many kinds there are and wherever they stand, all that is in the
// picture is one drawing for each of the three ways a thing is seen (looklab/stuff.ts), and one each for their shadows. A thing that
// is moved, put down or taken away changes its place in that picture and no other; how near each is, is looked at one by one.

/** corners in a piece of a shape: the last one of a shape is filled up with corners that show nothing */
export const PIECE = 96
/** dots a side of the shapes' picture, and places in a row of the places' */
const WIDE = 2048, ROW = 256
const WAYS: Way[] = ['front', 'double', 'cut']

interface Part {geometry: BufferGeometry, material: Material}
/** some pieces of the shapes' picture, drawn in one way */
interface Run {way: number, first: number, pieces: number}
/** a kind: its shapes from near to far */
export interface Kind {/** every corner lies so near to its middle (metres, before its size) */ reach: number, levels: Run[][], triangles: number[]}

const bits = new Float32Array(1), word = new Uint32Array(bits.buffer)
/** a number as sixteen bits with a sign, a place after the point and five for its size (IEEE half) */
function half(v: number): number {
    bits[0] = v
    const x = word[0], sign = x >>> 16 & 0x8000, e = (x >>> 23 & 255) - 112
    if (e <= 0) { if (e < -10) return sign; const m = (x & 0x7fffff | 0x800000) >> 1 - e; return sign | m + 0x1000 >> 13 }
    return e > 30 ? sign | 0x7bff : Math.min(sign | 0x7bff, (sign | e << 10 | (x & 0x7fffff) >> 13) + (x >>> 12 & 1))
}
const byte = (v: number) => Math.min(255, Math.max(0, Math.round(v)))
/** colours go up to this, darker ones in finer steps */
const LIGHTEST = 2
/** One corner in four words: where (sixteen bits each, fifteen the last), which way it looks (folded out of eight sides), where on its texture, its colour and its row (nine bits) */
export function corner(out: Uint32Array, at: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, r: number, g: number, b: number, row: number, reach: number) {
    const q = (p: number) => Math.min(65535, Math.max(0, Math.round((p / reach + 1) * 32767.5))), l = Math.abs(nx) + Math.abs(ny) + Math.abs(nz) || 1
    let a = nx / l, c = ny / l
    if (nz < 0) { const t = a; a = (1 - Math.abs(c)) * (t < 0 ? -1 : 1); c = (1 - Math.abs(t)) * (c < 0 ? -1 : 1) }
    const s = (p: number) => byte(Math.sqrt(Math.max(0, p) / LIGHTEST) * 255)
    out[at] = (q(x) | q(y) << 16) >>> 0
    out[at + 1] = (q(z) >> 1 | row >> 8 << 15 | byte((a + 1) * 127.5) << 16 | byte((c + 1) * 127.5) << 24) >>> 0
    out[at + 2] = (half(u) | half(v) << 16) >>> 0
    out[at + 3] = (s(r) | s(g) << 8 | s(b) << 16 | (row & 255) << 24) >>> 0
}
const READ = /* glsl */`
uniform highp usampler2D manyShapes; uniform highp sampler2D manyPlaces;
attribute uvec2 many;
vec3 manyAt, manyNormal;
void manyRead() {
    int v = int(many.y) + gl_VertexID, s = int(many.x);
    uvec4 q = texelFetch(manyShapes, ivec2(v & ${WIDE - 1}, v >> 11), 0);
    ivec2 p = ivec2((s & ${ROW - 1}) * 4, s >> 8);
    vec4 a = texelFetch(manyPlaces, p, 0), b = texelFetch(manyPlaces, p + ivec2(1, 0), 0), c = texelFetch(manyPlaces, p + ivec2(2, 0), 0), t = texelFetch(manyPlaces, p + ivec2(3, 0), 0);
    vec3 at = vec3(uvec3(q.x & 65535u, q.x >> 16, (q.y & 32767u) * 2u)) / 32767.5 - 1.0;
    manyAt = vec3(dot(a.xyz, at) + a.w, dot(b.xyz, at) + b.w, dot(c.xyz, at) + c.w);
`
const NORMAL = /* glsl */`
    vec2 o = vec2(uvec2(q.y >> 16 & 255u, q.y >> 24)) / 127.5 - 1.0;
    vec3 n = vec3(o, 1.0 - abs(o.x) - abs(o.y));
    if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x < 0.0 ? -1.0 : 1.0, n.y < 0.0 ? -1.0 : 1.0);
    // (wider one way than the other: what it looks to turns the other way)
    n /= max(vec3(1e-12), vec3(a.x * a.x + b.x * b.x + c.x * c.x, a.y * a.y + b.y * b.y + c.y * c.y, a.z * a.z + b.z * b.z + c.z * c.z));
    manyNormal = normalize(vec3(dot(a.xyz, n), dot(b.xyz, n), dot(c.xyz, n)));
    vec3 k = vec3(uvec3(q.w & 255u, q.w >> 8 & 255u, q.w >> 16 & 255u)) / 255.0;
    stuffColour = k * k * ${LIGHTEST.toFixed(1)} * t.rgb;
`
const REST = /* glsl */`
    stuffUv = unpackHalf2x16(q.z);
    stuffRow = int(q.w >> 24 | (q.y >> 15 & 1u) << 8);
}
`
/** reeds sway from the foot (as field/stream.ts) */
const REEDS = /* glsl */`
{ float sway = mod(texelFetch(stuffRows, ivec2(7, stuffRow), 0).w, 10.0); if (sway > 1.5) { int s = int(many.x); ivec2 p = ivec2((s & ${ROW - 1}) * 4, s >> 8); vec3 foot = vec3(texelFetch(manyPlaces, p, 0).w, texelFetch(manyPlaces, p + ivec2(1, 0), 0).w, texelFetch(manyPlaces, p + ivec2(2, 0), 0).w); float up = transformed.y - foot.y; transformed.xz += 0.05 * up * up * vec2(sin(manyTime * 1.3 + foot.x * 0.6 + foot.z * 0.4), sin(manyTime * 1.1 + foot.z * 0.7)); } }
`

/** a picture of numbers that is changed in places */
class Numbers<A extends Uint32Array | Float32Array> {
    texture: DataTexture
    data: A
    private _lo = Infinity
    private _hi = -1
    constructor(private _make: (n: number) => A, private _wide: number, public high: number) { this.data = _make(_wide * high * 4); this.texture = this._new() }
    private _new() {
        const whole = this.data instanceof Uint32Array, t = new DataTexture(this.data as never, this._wide, this.high, whole ? RGBAIntegerFormat : RGBAFormat, whole ? UnsignedIntType : FloatType)
        if (whole) t.internalFormat = 'RGBA32UI'
        t.minFilter = t.magFilter = NearestFilter
        t.generateMipmaps = false
        t.userData.disposeOnIdle = false
        t.needsUpdate = true
        return t
    }
    /** room for so many dots; whether it is another picture now */
    room(dots: number): boolean {
        if (dots <= this._wide * this.high) return false
        while (dots > this._wide * this.high) this.high = Math.ceil(this.high * 1.5)
        const was = this.data
        this.data = this._make(this._wide * this.high * 4)
        this.data.set(was)
        this.texture.dispose()
        this.texture = this._new()
        this._lo = Infinity
        this._hi = -1
        return true
    }
    /** these dots are other than they were */
    changed(from: number, many: number) { this._lo = Math.min(this._lo, Math.floor(from / this._wide)); this._hi = Math.max(this._hi, Math.floor((from + many - 1) / this._wide)) }
    /** sent on: only the rows that changed, if it is on the card already */
    send(renderer: WebGLRenderer) {
        if (this._hi < 0) return
        const on = renderer.properties.get(this.texture) as {__webglTexture?: WebGLTexture, __version?: number}, gl = renderer.getContext() as WebGL2RenderingContext, lo = this._lo, n = this._hi - lo + 1
        this._lo = Infinity
        this._hi = -1
        if (!on.__webglTexture || on.__version !== this.texture.version) { this.texture.needsUpdate = true; return }
        renderer.state.bindTexture(gl.TEXTURE_2D, on.__webglTexture as never)
        for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE], [gl.UNPACK_ALIGNMENT, 4], [gl.UNPACK_ROW_LENGTH, 0], [gl.UNPACK_SKIP_PIXELS, 0], [gl.UNPACK_SKIP_ROWS, 0]] as const) gl.pixelStorei(k, v)
        const part = this.data.subarray(lo * this._wide * 4, (lo + n) * this._wide * 4), whole = part instanceof Uint32Array
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, lo, this._wide, n, whole ? gl.RGBA_INTEGER : gl.RGBA, whole ? gl.UNSIGNED_INT : gl.FLOAT, part as ArrayBufferView)
    }
}

/** things that stand together: where about, and each of them */
interface Bunch {
    x: number, y: number, z: number, r: number, n: number
    slots: Int32Array, at: Float32Array, most: Float32Array, kinds: Kind[]
    /** how near each level is drawn up to (metres), for a thing of its usual size; and for its shadow */
    far: ArrayLike<number>, shadow: ArrayLike<number>
    layer: Layer
    key: string
}
/** One thing: its kind, its place (column by column, as three.js has it), its tint */
export interface One {kind: Kind, at: ArrayLike<number>, tint?: [number, number, number], /** from so far off nothing of it is seen any more (metres) */ most?: number}

/** Things of one sort: shown or not together, each bunch of them told by its own name */
export class Layer {
    readonly bunches = new Map<string, Bunch>()
    on = true
    /** how much farther or nearer all of it changes its shape (1: as told) */
    sharp = 1
    constructor(private _all: Many, readonly name: string) {}
    /** the things of this name are these now (none: gone) */
    set(key: string, all: One[], far: ArrayLike<number>, shadow: ArrayLike<number> = far) {
        const was = this.bunches.get(key)
        if (was && was.n === all.length && all.length) { this._all.place(was, all); was.far = far; was.shadow = shadow; return }
        if (was) { this._all.free(was); this.bunches.delete(key) }
        if (!all.length) { this._all.stir(); return }
        const b: Bunch = {x: 0, y: 0, z: 0, r: 0, n: all.length, slots: this._all.take(all.length), at: new Float32Array(all.length * 4), most: new Float32Array(all.length), kinds: [], far, shadow, layer: this, key}
        this.bunches.set(key, b)
        this._all.place(b, all)
    }
    /** the ground moved there: each stands on it again */
    lift([x0, z0, x1, z1]: [number, number, number, number], height: (x: number, z: number) => number, only?: (key: string) => boolean) {
        for (const b of this.bunches.values()) if (b.x + b.r >= x0 && b.x - b.r <= x1 && b.z + b.r >= z0 && b.z - b.r <= z1 && (!only || only(b.key))) this._all.raise(b, [x0, z0, x1, z1], height)
    }
    clear() { for (const k of [...this.bunches.keys()]) this.set(k, [], []) }
    get triangles() { return this._all.drawn.get(this) ?? 0 }
}

/** all of them, whoever they are of */
export class Many {
    readonly root = new Object3D()
    private _shapes = new Numbers(n => new Uint32Array(n), WIDE, 256)
    private _places = new Numbers(n => new Float32Array(n), ROW * 4, 16)
    private _u = {manyShapes: {value: this._shapes.texture}, manyPlaces: {value: this._places.texture}, manyTime: {value: 0}}
    private _used = 0
    private _slots = 0
    private _spare: number[] = []
    private _runs = new WeakMap<BufferGeometry, Map<string, Run>>()
    private _lists: {seen: Mesh, shade: Mesh, n: number, m: number, a: Uint32Array, b: Uint32Array}[] = []
    readonly layers: Layer[] = []
    /** triangles drawn of each layer */
    readonly drawn = new Map<Layer, number>()
    private _stirred = true
    private _looked = ''

    constructor() {
        this.root.name = 'Many'
        this.root.userData.userSelectable = false
        for (const way of WAYS) this._lists.push({seen: this._mesh(way, false), shade: this._mesh(way, true), n: 0, m: 0, a: new Uint32Array(0), b: new Uint32Array(0)})
    }
    layer(name: string) { const l = new Layer(this, name); this.layers.push(l); return l }
    /** the seconds reeds sway by */
    set time(v: number) { this._u.manyTime.value = v }

    private _mesh(way: Way, shade: boolean): Mesh {
        const m = new Mesh(this._geometry(new Uint32Array(2)), stuffMaterial(way, {key: 'many-1', uniforms: this._u, pars: 'uniform float manyTime;\n' + READ + NORMAL + REST, begin: 'manyRead();', place: 'transformed = manyAt;' + REEDS, normal: 'objectNormal = manyNormal;'}))
        m.name = `Many ${way}${shade ? ', shadows' : ''}`
        m.frustumCulled = false
        m.castShadow = shade
        m.receiveShadow = true
        m.matrixAutoUpdate = false
        Object.assign(m.userData, {__keepShadowDef: true, userSelectable: false})
        m.raycast = () => { /* asked of whoever put them there */ }
        if (shade) {
            const depth = new MeshDepthMaterial({depthPacking: RGBADepthPacking})
            depth.onBeforeCompile = s => {
                Object.assign(s.uniforms, UNIFORMS, this._u)
                s.vertexShader = s.vertexShader.replace('void main() {', STUFF_VERTEX + READ + REST + 'void main() {\nmanyRead();').replace('#include <begin_vertex>', 'vec3 transformed = manyAt;')
                if (way === 'cut') s.fragmentShader = s.fragmentShader.replace('void main() {', 'flat varying int stuffRow; varying vec2 stuffUv; uniform highp sampler2D stuffRows; uniform mediump sampler2DArray stuffSmall;\nvoid main() {\nif (texelFetch(stuffRows, ivec2(7, stuffRow), 0).w >= 10.0 && texture(stuffSmall, vec3(stuffUv, texelFetch(stuffRows, ivec2(4, stuffRow), 0).w - 1000.0)).g < 0.42) discard;')
            }
            depth.customProgramCacheKey = () => 'many-depth-1-' + way
            m.customDepthMaterial = depth
            // (it is there for its shadow alone: no piece of it is drawn in any other picture)
            m.onBeforeShadow = () => { (m.geometry as InstancedBufferGeometry).instanceCount = m.userData.count as number }
            m.onAfterShadow = () => { (m.geometry as InstancedBufferGeometry).instanceCount = 0 }
        }
        this.root.add(m)
        return m
    }
    private _geometry(list: Uint32Array): InstancedBufferGeometry {
        const g = new InstancedBufferGeometry(), a = new InstancedBufferAttribute(list, 2)
        a.setUsage(DynamicDrawUsage)
        // (three.js draws as many corners as there are places: these say only how many)
        g.setAttribute('position', NOTHING)
        g.setAttribute('many', a)
        g.instanceCount = 0
        g.userData.disposeOnIdle = false
        return g
    }

    // ── shapes
    /** A kind by its shapes from near to far (what is none is not drawn from there); null: some of it cannot be drawn so */
    kind(levels: (Part[] | null)[], as?: {sway?: number}): Kind | null {
        let reach = 0
        for (const l of levels) for (const {geometry: g, material} of l ?? []) {
            const s = stuffOf(material, as)
            if (!s || s.row > 511 || !shaped(g)) { console.warn('many: cannot be drawn with the others:', material.name); return null }
            if (!g.boundingBox) g.computeBoundingBox()
            const {min, max} = g.boundingBox!
            reach = Math.max(reach, -min.x, -min.y, -min.z, max.x, max.y, max.z)
        }
        reach = (reach || 1) * 1.0001
        const own = new Map<Part['geometry'], Map<Material, Run>>(), triangles: number[] = []
        const run = (p: Part, k: number) => {
            let by = own.get(p.geometry), r = by?.get(p.material)
            if (!by) own.set(p.geometry, by = new Map())
            if (!r) by.set(p.material, r = this._run(p, stuffOf(p.material, as)!, reach))
            triangles[k] = (triangles[k] ?? 0) + r.pieces * PIECE / 3
            return r.pieces ? [r] : []
        }
        return {reach, triangles, levels: levels.map((l, k) => (l ?? []).flatMap(p => run(p, k)))}
    }
    private _run({geometry: g, material}: Part, {way, row}: Stuff, reach: number): Run {
        let by = this._runs.get(g)
        const key = row + ' ' + reach
        if (!by) this._runs.set(g, by = new Map())
        const was = by.get(key)
        if (was) return was
        const {position: p, normal: n, uv, color: c} = g.attributes, ix = g.index, from = g.drawRange.start, all = Math.min(g.drawRange.count, (ix?.count ?? p.count) - from), pieces = Math.ceil(all / PIECE), first = this._used, [a0, b0, c0, d0, e0, f0] = laidBy(material), tint = (material as PhysicalMaterial).vertexColors && c
        if (this._shapes.room(first + pieces * PIECE)) this._u.manyShapes.value = this._shapes.texture
        const {data} = this._shapes
        for (let k = 0; k < all; k++) {
            const i = ix ? ix.getX(from + k) : from + k, u = uv ? uv.getX(i) : 0, v = uv ? uv.getY(i) : 0
            corner(data, (first + k) * 4, p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), a0 * u + b0 * v + c0, d0 * u + e0 * v + f0, tint ? c.getX(i) : 1, tint ? c.getY(i) : 1, tint ? c.getZ(i) : 1, row, reach)
        }
        for (let k = all; k < pieces * PIECE; k++) data.copyWithin((first + k) * 4, (first + all - 1) * 4, (first + all) * 4)
        this._used += pieces * PIECE
        if (pieces) this._shapes.changed(first, pieces * PIECE)
        const r = {way: WAYS.indexOf(way), first, pieces}
        by.set(key, r)
        return r
    }

    // ── places
    take(n: number): Int32Array { const out = new Int32Array(n); for (let k = 0; k < n; k++) out[k] = this._spare.pop() ?? this._slots++; if (this._places.room(this._slots * 4)) this._u.manyPlaces.value = this._places.texture; return out }
    free(b: Bunch) { for (const s of b.slots) this._spare.push(s); this.stir() }
    stir() { this._stirred = true }
    place(b: Bunch, all: One[]) {
        const {data} = this._places
        let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
        b.kinds = all.map(o => o.kind)
        all.forEach(({kind, at: e, tint, most}, k) => {
            b.most[k] = most ?? Infinity
            const o = b.slots[k] * 16, r = kind.reach, size = Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10])), x = e[12], y = e[13], z = e[14]
            for (let n = 0; n < 3; n++) { data[o + n * 4] = e[n] * r; data[o + n * 4 + 1] = e[4 + n] * r; data[o + n * 4 + 2] = e[8 + n] * r; data[o + n * 4 + 3] = e[12 + n] }
            data[o + 12] = tint?.[0] ?? 1
            data[o + 13] = tint?.[1] ?? 1
            data[o + 14] = tint?.[2] ?? 1
            this._places.changed(b.slots[k] * 4, 4)
            b.at.set([x, y, z, size], k * 4)
            const far = size * r
            x0 = Math.min(x0, x - far); y0 = Math.min(y0, y - far); z0 = Math.min(z0, z - far); x1 = Math.max(x1, x + far); y1 = Math.max(y1, y + far); z1 = Math.max(z1, z + far)
        })
        b.x = (x0 + x1) / 2; b.y = (y0 + y1) / 2; b.z = (z0 + z1) / 2
        b.r = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2
        this.stir()
    }
    raise(b: Bunch, [x0, z0, x1, z1]: [number, number, number, number], height: (x: number, z: number) => number) {
        const {data} = this._places
        for (let k = 0; k < b.n; k++) {
            const x = b.at[k * 4], z = b.at[k * 4 + 2]
            if (x < x0 || x > x1 || z < z0 || z > z1) continue
            const y = height(x, z), o = b.slots[k]
            if (y === b.at[k * 4 + 1]) continue
            b.at[k * 4 + 1] = data[o * 16 + 7] = y
            this._places.changed(o * 4, 4)
            b.r = Math.max(b.r, Math.abs(y - b.y) + 2)
        }
        this.stir()
    }

    // ── each picture
    /** Who is in the picture, and as what; whether anything is other than before. Once for each picture, before it is drawn */
    update(camera: Camera, renderer: WebGLRenderer): boolean {
        const e = camera.matrixWorld.elements, p = camera.projectionMatrix.elements, looked = [e[0], e[1], e[2], e[8], e[9], e[10], e[12], e[13], e[14], p[0], p[5]].map(v => v.toFixed(4)).join() + this.layers.map(l => l.on ? l.sharp : 'x').join()
        this._shapes.send(renderer)
        this._places.send(renderer)
        if (!this._stirred && looked === this._looked) return false
        this._looked = looked
        this._stirred = false
        const seen = sight(camera), ex = e[12], ey = e[13], ez = e[14], bunches: [Bunch, number][] = []
        this.drawn.clear()
        for (const l of this.layers) if (l.on) for (const b of l.bunches.values()) if (seen(b.x, b.y, b.z, b.r)) bunches.push([b, Math.hypot(ex - b.x, ey - b.y, ez - b.z) - b.r])
        // (the nearest first: what stands behind it need not be painted)
        bunches.sort((a, b) => a[1] - b[1])
        for (const l of this._lists) l.n = l.m = 0
        for (const [b] of bunches) {
            const {sharp} = b.layer
            let triangles = 0
            for (let k = 0; k < b.n; k++) {
                const dx = ex - b.at[k * 4], dy = ey - b.at[k * 4 + 1], dz = ez - b.at[k * 4 + 2], size = b.at[k * 4 + 3], kind = b.kinds[k], {levels} = kind, slot = b.slots[k]
                if (!size) continue
                const away = Math.sqrt(dx * dx + dy * dy + dz * dz) / sharp
                if (away > b.most[k]) continue
                let n = 0
                while (n < b.far.length && away >= b.far[n]) n++
                if (n < levels.length && n < b.far.length) for (const r of levels[n]) { this._put(this._lists[r.way], r, slot, false); triangles += r.pieces * PIECE / 3 }
                n = 0
                while (n < b.shadow.length && away >= b.shadow[n]) n++
                if (n < levels.length && n < b.shadow.length) for (const r of levels[n]) this._put(this._lists[r.way], r, slot, true)
            }
            this.drawn.set(b.layer, (this.drawn.get(b.layer) ?? 0) + triangles)
        }
        for (const l of this._lists) { this._send(l.seen, l.a, l.n); this._send(l.shade, l.b, l.m); l.shade.userData.count = l.m; (l.shade.geometry as InstancedBufferGeometry).instanceCount = 0 }
        return true
    }
    private _put(l: Many['_lists'][number], r: Run, slot: number, shade: boolean) {
        let list = shade ? l.b : l.a, n = shade ? l.m : l.n
        if ((n + r.pieces) * 2 > list.length) { const more = new Uint32Array(Math.max(4096, (n + r.pieces) * 3)); more.set(list); list = more; if (shade) l.b = more; else l.a = more }
        for (let k = 0; k < r.pieces; k++, n++) { list[n * 2] = slot; list[n * 2 + 1] = r.first + k * PIECE }
        if (shade) l.m = n; else l.n = n
    }
    private _send(m: Mesh, list: Uint32Array, n: number) {
        let g = m.geometry as InstancedBufferGeometry
        m.visible = n > 0
        if (!n) { g.instanceCount = 0; return }
        if (g.attributes.many.array !== list) { const was = g; m.geometry = g = this._geometry(list); was.dispose() }
        const a = g.attributes.many as InstancedBufferAttribute
        a.clearUpdateRanges()
        a.addUpdateRange(0, n * 2)
        a.needsUpdate = true
        g.instanceCount = n
    }
    /** how much it holds */
    get holds() { return {corners: this._used, places: this._slots - this._spare.length, pieces: this._lists.map(l => [l.n, l.m])} }
}
const NOTHING = new BufferAttribute(new Uint8Array(PIECE * 4), 4)
export const placed = (m: Matrix4) => m.elements.slice()
