import {BufferAttribute, type BufferGeometry, type Camera, DataTexture, DynamicDrawUsage, FloatType, InstancedBufferAttribute, InstancedBufferGeometry, type Material, Matrix3, type Matrix4, Mesh, MeshDepthMaterial, NearestFilter, Object3D, type PhysicalMaterial, RGBADepthPacking, RGBAFormat, RGBAIntegerFormat, UnsignedIntType, Vector3, type WebGLRenderer} from 'threepipe'
import {laidBy, shaped, STUFF_VERTEX, stuffMaterial, stuffOf, UNIFORMS, type Way} from '../looklab/stuff.js'
import {KIND, LAB, surfaces} from '../looklab/style.js'
import {MOVES} from '../things/life.js'
import {drain} from './meadow.js'
import {sight} from './squares.js'

// Things of which there are many: trees, bushes, weeds, stones, what stands in gardens. Each kind is a few shapes, from near to far.
// All shapes of all kinds lie in one picture (a dot for each corner), all places in another; and what is drawn is a list: of this
// shape's next thirty-two triangles, at that place. So however many kinds there are and wherever they stand, all that is in the
// picture is one drawing for each of the three ways a thing is seen (looklab/stuff.ts), and one each for their shadows. A thing that
// is moved, put down or taken away changes its place in that picture and no other; how near each is, is looked at one by one.
// What there is only one of, a house, is a kind too: a large one, whose shapes are laid down only when somebody sees them from
// there, a few thousandths of a second a picture, and are gone again when nobody did for a while and the room is needed.

/** corners in a piece of a shape: the last one of a shape is filled up with corners that show nothing */
export const PIECE = 96
/** the shapes' pictures: dots a side and high, and how many there can be; places in a row of the places' */
const WIDE = 2048, HIGH = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 512 : 2048, /* (many small ones on a phone: each is there when it is needed) */ PAGES = HIGH < 2048 ? 4 : 3, ROW = 256
/** pieces that lie in one of them */
const HOLDS = Math.floor(WIDE * HIGH / PIECE)
const WAYS: Way[] = ['front', 'double', 'cut']

export interface Part {geometry: BufferGeometry, material: Material, /** where it lies in the thing (none: as it is) */ matrix?: Matrix4}
/** some pieces of the shapes' picture, drawn in one way */
interface Run {way: number, first: number, pieces: number}
/** a kind: its shapes from near to far */
export interface Kind {
    /** every corner lies so near to its middle (metres, before its size) */
    reach: number
    /** null: of a large one, not laid down now */
    levels: (Run[] | null)[]
    triangles: number[]
    /** of a large one: what it is made of from there, bit by bit */
    make?: (level: number) => Generator<void, Part[]>
    /** of a small one: what it was laid from */
    from?: (Part[] | null)[]
    /** when each level was seen last (the count of pictures) */
    seen?: number[]
}

/** how far a place on a texture can be from its corner, in textures */
const FAR_ON = 16
const along = (v: number) => Math.min(65535, Math.max(0, Math.round((v / FAR_ON + 1) * 32767.5)))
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
    out[at + 2] = (along(u) | along(v) << 16) >>> 0
    out[at + 3] = (s(r) | s(g) << 8 | s(b) << 16 | (row & 255) << 24) >>> 0
}
const READ = /* glsl */`
uniform highp usampler2D manyShapes[${PAGES}]; uniform highp sampler2D manyPlaces;
attribute uvec2 many;
vec3 manyAt, manyNormal; float manySize;
void manyRead() {
    int page = int(many.y >> 24), v = int(many.y & 16777215u) + gl_VertexID, s = int(many.x);
    ivec2 d = ivec2(v & ${WIDE - 1}, v >> 11);
    uvec4 q = ${Array.from({length: PAGES}, (_, k) => k < PAGES - 1 ? `page == ${k} ? texelFetch(manyShapes[${k}], d, 0) : ` : `texelFetch(manyShapes[${k}], d, 0)`).join('')};
    ivec2 p = ivec2((s & ${ROW - 1}) * 4, s >> 8);
    vec4 a = texelFetch(manyPlaces, p, 0), b = texelFetch(manyPlaces, p + ivec2(1, 0), 0), c = texelFetch(manyPlaces, p + ivec2(2, 0), 0), t = texelFetch(manyPlaces, p + ivec2(3, 0), 0);
    manySize = t.w;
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
    stuffUv = (vec2(q.z & 65535u, q.z >> 16) / 32767.5 - 1.0) * ${FAR_ON.toFixed(1)};
    stuffRow = int(q.w >> 24 | (q.y >> 15 & 1u) << 8);
}
`
/** reeds sway from the foot (as field/stream.ts); what lives in a garden moves as things/life.ts says
 * (a number that is none comes out of the picture as one half step: it is none again) */
const REEDS = /* glsl */`
{ float sway = mod(texelFetch(stuffRows, ivec2(7, stuffRow), 0).w, 10.0); if (sway > 1.5) { int s = int(many.x); ivec2 p = ivec2((s & ${ROW - 1}) * 4, s >> 8); vec3 foot = vec3(texelFetch(manyPlaces, p, 0).w, texelFetch(manyPlaces, p + ivec2(1, 0), 0).w, texelFetch(manyPlaces, p + ivec2(2, 0), 0).w); float up = transformed.y - foot.y; if (sway < 2.5) transformed.xz += 0.05 * up * up * vec2(sin(manyTime * 1.3 + foot.x * 0.6 + foot.z * 0.4), sin(manyTime * 1.1 + foot.z * 0.7)); else transformed = gardenMoves(transformed, manyNormal, stuffUv * step(0.001, abs(stuffUv)) * manySize, transformed); } }
`

/** a picture of numbers that is changed in places */
class Numbers {
    texture: DataTexture
    data: Float32Array<ArrayBuffer>
    private _lo = Infinity
    private _hi = -1
    constructor(private _wide: number, public high: number) { this.data = new Float32Array(_wide * high * 4); this.texture = this._new() }
    private _new() {
        const t = new DataTexture(this.data, this._wide, this.high, RGBAFormat, FloatType)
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
        this.data = new Float32Array(this._wide * this.high * 4)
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
        plain(gl)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, lo, this._wide, n, gl.RGBA, gl.FLOAT, this.data.subarray(lo * this._wide * 4, (lo + n) * this._wide * 4) as ArrayBufferView<ArrayBuffer>)
    }
}

/** A page of shapes: it is on the graphics card alone. What is laid into it waits here till the next picture (a copy of all of it would be as large
 * again: 100 MB on a phone) */
class Page {
    readonly texture: DataTexture
    private _due: [first: number, corners: Uint32Array][] = []
    constructor() {
        const t = this.texture = new DataTexture(null, WIDE, HIGH, RGBAIntegerFormat, UnsignedIntType)
        t.internalFormat = 'RGBA32UI'
        t.minFilter = t.magFilter = NearestFilter
        t.generateMipmaps = false
        t.userData.disposeOnIdle = false
        // (three.js makes room for it, and has nothing to send)
        t.source.dataReady = false
        t.needsUpdate = true
    }
    /** these corners lie there from now on */
    lay(first: number, corners: Uint32Array) { this._due.push([first, corners]) }
    /** what was to be sent is not needed any more: the card lost all, and it is laid again */
    forget() { this._due.length = 0 }
    send(renderer: WebGLRenderer) {
        if (!this._due.length) return
        const {properties, state} = renderer, on = () => (properties.get(this.texture) as {__webglTexture?: WebGLTexture}).__webglTexture, gl = renderer.getContext() as WebGL2RenderingContext
        if (!on()) renderer.initTexture(this.texture)
        state.bindTexture(gl.TEXTURE_2D, on() as never)
        plain(gl)
        for (const [first, corners] of this._due) for (const [x, y, w, h, from] of rowsOf(first, corners.length / 4, WIDE)) gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA_INTEGER, gl.UNSIGNED_INT, corners.subarray(from * 4, (from + w * h) * 4) as ArrayBufferView<ArrayBuffer>)
        this._due.length = 0
    }
}
/** dots in a row, as rectangles of a picture so wide: the rest of a line, whole lines, the beginning of the last one. [x, y, wide, high, its first dot] */
export function rowsOf(first: number, many: number, wide: number): [number, number, number, number, number][] {
    const out: [number, number, number, number, number][] = []
    for (let at = 0; at < many;) {
        const x = (first + at) % wide, y = Math.floor((first + at) / wide), whole = !x && many - at >= wide, w = whole ? wide : Math.min(wide - x, many - at), h = whole ? Math.floor((many - at) / wide) : 1
        out.push([x, y, w, h, at])
        at += w * h
    }
    return out
}
/** numbers go to the card as they are */
function plain(gl: WebGL2RenderingContext) { for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE], [gl.UNPACK_ALIGNMENT, 4], [gl.UNPACK_ROW_LENGTH, 0], [gl.UNPACK_SKIP_PIXELS, 0], [gl.UNPACK_SKIP_ROWS, 0]] as const) gl.pixelStorei(k, v) }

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
    private _pages: Page[] = []
    /** what is free of each: [first piece, how many] */
    private _room: [number, number][][] = []
    private _places = new Numbers(ROW * 4, 16)
    private _u = {manyShapes: {value: Array.from({length: PAGES}, () => EMPTY)}, manyPlaces: {value: this._places.texture}, manyTime: {value: 0}}
    private _used = 0
    private _slots = 0
    private _spare: number[] = []
    private _lists: {seen: Mesh, shade: Mesh, n: number, m: number, a: Uint32Array, b: Uint32Array}[] = []
    readonly layers: Layer[] = []
    /** triangles drawn of each layer */
    readonly drawn = new Map<Layer, number>()
    /** and of each kind, by how near it was drawn (only when somebody asks: tools/scale.mjs) */
    counts: Map<Kind, number[]> | null = null
    private _stirred = true
    /** the way to the sun (or the moon) */
    sun = {x: 0, y: 1, z: 0}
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
        const m = new Mesh(this._geometry(new Uint32Array(2)), stuffMaterial(way, {key: 'many-2', uniforms: this._u, pars: 'uniform float manyTime;\n' + MOVES + READ + NORMAL + REST, begin: 'manyRead();', place: 'transformed = manyAt;' + REEDS, normal: 'objectNormal = manyNormal;'}))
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
                Object.assign(s.uniforms, LAB.uniforms, UNIFORMS, this._u)
                s.vertexShader = s.vertexShader.replace('void main() {', LAB.year + STUFF_VERTEX + 'uniform float manyTime;\n' + MOVES + READ + NORMAL + REST + 'void main() {\nmanyRead();').replace('#include <begin_vertex>', 'vec3 transformed = manyAt;' + REEDS)
                if (way === 'cut') s.fragmentShader = s.fragmentShader.replace('void main() {', 'flat varying int stuffRow; varying vec2 stuffUv; uniform highp sampler2D stuffRows; uniform mediump sampler2DArray stuffSmall;\nvoid main() {\nif (texelFetch(stuffRows, ivec2(7, stuffRow), 0).w >= 10.0 && texture(stuffSmall, vec3(stuffUv, texelFetch(stuffRows, ivec2(4, stuffRow), 0).w - 1000.0)).g < 0.42) discard;')
            }
            depth.customProgramCacheKey = () => 'many-depth-2-' + way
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
    /** room for so many pieces in a row: where they begin (its page over 24 bits); null: there is none left */
    private _take(pieces: number): number | null {
        for (let p = 0; ; p++) {
            if (p === this._pages.length) {
                if (p === PAGES || pieces > HOLDS) return null
                this._pages.push(new Page())
                this._room.push([[0, HOLDS]])
                this._u.manyShapes.value[p] = this._pages[p].texture
            }
            const l = this._room[p], k = l.findIndex(r => r[1] >= pieces)
            if (k < 0) continue
            const r = l[k], first = r[0]
            r[0] += pieces
            r[1] -= pieces
            if (!r[1]) l.splice(k, 1)
            this._used += pieces
            return p * 2 ** 24 + first * PIECE
        }
    }
    private _give({first, pieces}: Run) {
        const l = this._room[Math.floor(first / 2 ** 24)], from = first % 2 ** 24 / PIECE
        let k = l.findIndex(r => r[0] > from)
        if (k < 0) k = l.length
        l.splice(k, 0, [from, pieces])
        this._used -= pieces
        // (with what is free on either side)
        if (l[k + 1] && l[k][0] + l[k][1] === l[k + 1][0]) { l[k][1] += l[k + 1][1]; l.splice(k + 1, 1) }
        if (k && l[k - 1][0] + l[k - 1][1] === l[k][0]) { l[k - 1][1] += l[k][1]; l.splice(k, 1) }
    }
    /** whether a thing of this stuff and shape can be drawn so */
    static can({geometry, material}: Part, as?: {sway?: number}): boolean {
        const s = stuffOf(material, as)
        if (!s || s.row > 511 || !shaped(geometry)) return false
        const {uv} = geometry.attributes
        // (straw runs on over its roof by where it lies on the picture: that must fit into a number here. All else can be laid down a whole picture farther on)
        if (!uv || surfaces.get(material)?.kind !== KIND.thatch) return true
        const [a, b, c, d, e, f] = laidBy(material)
        for (let k = 0; k < uv.count; k++) { const u = uv.getX(k), v = uv.getY(k); if (Math.abs(a * u + b * v + c) > FAR_ON || Math.abs(d * u + e * v + f) > FAR_ON) return false }
        return true
    }
    /** how far a part reaches from the thing's middle */
    static reach({geometry: g, matrix}: Part): number {
        if (!g.boundingBox) g.computeBoundingBox()
        const {min, max} = matrix ? g.boundingBox!.clone().applyMatrix4(matrix) : g.boundingBox!
        return Math.max(-min.x, -min.y, -min.z, max.x, max.y, max.z, 1e-3) * 1.0001
    }
    /** A kind by its shapes from near to far (what is none is not drawn from there); null: some of it cannot be drawn so */
    kind(levels: (Part[] | null)[], as?: {sway?: number}): Kind | null {
        const parts = levels.flatMap(l => l ?? [])
        for (const p of parts) if (!Many.can(p, as)) { console.warn('many: cannot be drawn with the others:', p.material.name); return null }
        const kind: Kind = {reach: Math.max(1e-3, ...parts.map(Many.reach)), levels: [], triangles: [], from: levels}, known = new Map<string, Run[] | null>(), id = new Map<object, number>(), name = (o: object) => { let n = id.get(o); if (n === undefined) id.set(o, n = id.size); return n }
        for (const [k, l] of levels.entries()) {
            // (from two distances the same: laid down once)
            const key = (l ?? []).map(o => name(o.geometry) + '.' + name(o.material) + '.' + (o.matrix ? name(o.matrix) : '')).join()
            if (!known.has(key)) { known.set(key, drain(this._lay(l ?? [], kind.reach))) }
            const runs = known.get(key)
            if (!runs) return null
            kind.levels[k] = runs
            kind.triangles[k] = runs.reduce((n, r) => n + r.pieces * PIECE / 3, 0)
        }
        this._small.add(kind)
        return kind
    }
    /** a large one: each level is made when it is first seen from there. What it is made of can be drawn so (`can`) */
    large(reach: number, levels: number, make: NonNullable<Kind['make']>): Kind { return {reach, levels: Array.from({length: levels}, () => null), triangles: new Array<number>(levels).fill(0), make, seen: new Array<number>(levels).fill(0)} }
    /** A kind whose finer shapes are laid down when somebody looks from there, the simplest at once: it is there from the first picture on. Null: it cannot be drawn so */
    waiting(levels: (Part[] | null)[]): Kind | null {
        const parts = levels.flatMap(l => l ?? [])
        for (const p of parts) if (!Many.can(p)) { console.warn('many: cannot be drawn with the others:', p.material.name); return null }
        const last = levels.length - 1, k = this.large(Math.max(1e-3, ...parts.map(Many.reach)), levels.length, function* (n) { yield; return levels[n] ?? [] })
        k.from = levels
        return this._first(k, last) ? k : null
    }
    private _first(k: Kind, n: number): boolean { const r = drain(this._lay(k.from![n] ?? [], k.reach)); if (!r) return false; k.levels[n] = r; k.triangles[n] = r.reduce((s, q) => s + q.pieces * PIECE / 3, 0); return true }
    /** it is drawn, from wherever one looks: as it should be from there, or as it is from another distance */
    static has(k: Kind) { return !k.make || k.levels.some(l => l) }
    /** The card lost all it had (a phone that was put away): small kinds are laid again where they were, large ones when they are seen */
    lost() {
        for (const p of this._pages) p.forget()
        const all = new Set<Kind>()
        for (const l of this.layers) for (const b of l.bunches.values()) for (const k of b.kinds) all.add(k)
        for (const k of this._small) all.add(k)
        for (const k of all) if (k.make) k.levels.forEach((l, n) => { for (const r of l ?? []) this._give(r); k.levels[n] = null }); else this._again(k)
        for (const k of all) if (k.make && k.from) this._first(k, k.levels.length - 1)
        this._job = null
        this._places.texture.needsUpdate = true
        this.stir()
    }
    private _small = new Set<Kind>()
    private _again(k: Kind) {
        const done = new Set<Run[]>()
        k.levels.forEach((l, n) => { if (!l || done.has(l)) return; done.add(l); for (const r of l) this._give(r); const now = drain(this._lay(k.from![n] ?? [], k.reach)) ?? []; k.levels.forEach((o, m) => { if (o === l) { k.levels[m] = now; done.add(now) } }) })
    }
    /** nobody needs it any more */
    drop(k: Kind) { if (!k.make) return; for (const [n, l] of k.levels.entries()) if (l) { for (const r of l) this._give(r); k.levels[n] = null } if (this._job?.kind === k) this._job = null; this._wanted.delete(k); this._asked.delete(k); this.stir() }

    /** Parts laid into the pictures, all of one way in a row; bit by bit. Null: there is no room */
    private* _lay(parts: Part[], reach: number): Generator<void, Run[] | null> {
        const laid: {way: number, pieces: number, data: Uint32Array}[] = [], out: Run[] = [], v = new Vector3(), m3 = new Matrix3()
        for (let way = 0; way < WAYS.length; way++) {
            const mine = parts.map(p => ({...p, stuff: stuffOf(p.material)!})).filter(p => p.stuff.way === WAYS[way]), sizes = mine.map(({geometry: g}) => { const from = g.drawRange.start, all = (g.index?.count ?? g.attributes.position.count) - from; return Math.floor(Math.min(g.drawRange.count, all) / 3) * 3 }), corners = sizes.reduce((a, b) => a + b, 0), pieces = Math.ceil(corners / PIECE)
            if (!pieces) continue
            const data = new Uint32Array(pieces * PIECE * 4)
            let at = 0
            for (const [n, {geometry: g, material, matrix, stuff}] of mine.entries()) {
                const {position: p, normal: q, uv, color: c} = g.attributes, ix = g.index, from = g.drawRange.start, [a0, b0, c0, d0, e0, f0] = laidBy(material), tint = (material as PhysicalMaterial).vertexColors && c, turned = !!matrix && matrix.determinant() < 0
                if (matrix) m3.getNormalMatrix(matrix)
                let su = 0, sv = 0
                for (let k = 0; k < sizes[n]; k++) {
                    if (uv && k % 3 === 0) {
                        su = sv = 0
                        let most = 0
                        for (let d = 0; d < 3; d++) { const i = ix ? ix.getX(from + k + d) : from + k + d, u = uv.getX(i), w = uv.getY(i), x = a0 * u + b0 * w + c0, y = d0 * u + e0 * w + f0; su += x / 3; sv += y / 3; most = Math.max(most, Math.abs(x), Math.abs(y)) }
                        if (most < FAR_ON) su = sv = 0; else { su = Math.round(su); sv = Math.round(sv) }
                    }
                    const o = from + (turned && k % 3 ? k - k % 3 + 3 - k % 3 : k), i = ix ? ix.getX(o) : o, u = uv ? uv.getX(i) : 0, w = uv ? uv.getY(i) : 0
                    let x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = q.getX(i), ny = q.getY(i), nz = q.getZ(i)
                    if (matrix) { v.set(x, y, z).applyMatrix4(matrix); x = v.x; y = v.y; z = v.z; v.set(nx, ny, nz).applyMatrix3(m3); nx = v.x; ny = v.y; nz = v.z }
                    corner(data, at++ * 4, x, y, z, nx, ny, nz, a0 * u + b0 * w + c0 - su, d0 * u + e0 * w + f0 - sv, tint ? c.getX(i) : 1, tint ? c.getY(i) : 1, tint ? c.getZ(i) : 1, stuff.row, reach)
                    if (k % 1500 === 1499) yield
                }
            }
            for (; at < pieces * PIECE; at++) data.copyWithin(at * 4, (corners - 1) * 4, corners * 4)
            laid.push({way, pieces, data})
        }
        // (room is taken when all of it is there: work that is given up in between leaves nothing behind)
        for (const {way, pieces, data} of laid) {
            const first = this._take(pieces)
            if (first === null) { for (const r of out) this._give(r); return null }
            out.push({way, first, pieces})
            this._pages[Math.floor(first / 2 ** 24)].lay(first % 2 ** 24, data)
        }
        return out
    }
    /** large ones that are seen from where they have no shape yet, and how near they are */
    private _wanted = new Map<Kind, [level: number, away: number]>()
    private _job: {kind: Kind, level: number, go: Generator<void, Run[] | null>} | null = null
    private _pictures = 0
    /** somebody will look at it from there: laid down before it is seen */
    want(k: Kind, n: number, away: number) { if (k.make && !k.levels[n] && !(this._job?.kind === k && this._job.level === n)) this._asked.set(k, [n, away]) }
    private _asked = new Map<Kind, [level: number, away: number]>()
    /** something is still to be laid down */
    get waits() { return this._wanted.size > 0 || this._asked.size > 0 || !!this._job }
    /** Goes on laying down what is seen, the nearest first, for so many milliseconds; whether one of them is ready */
    work(ms: number): boolean {
        const until = performance.now() + ms
        let some = false
        while (performance.now() < until) {
            if (!this._job) {
                let best: Kind | null = null, near = Infinity
                for (const l of [this._asked, this._wanted]) for (const [k, [, away]] of l) if (away < near) { near = away; best = k }
                if (!best) return some
                const [level_] = (this._asked.get(best) ?? this._wanted.get(best))!, kind = best, lay = (parts: Part[]) => this._lay(parts, kind.reach)
                if (!this._asked.delete(kind)) this._wanted.delete(kind)
                if (kind.levels[level_]) continue
                this._job = {kind, level: level_, go: (function* () { return yield* lay(yield* kind.make!(level_)) })()}
            }
            const {kind, level, go} = this._job, r = go.next()
            if (!r.done) continue
            this._job = null
            // (all there is room for is in the picture: it stays as it is, till one looks elsewhere)
            if (!r.value) { if (this._clean(kind)) this._wanted.set(kind, [level, 0]); continue }
            kind.levels[level] = r.value
            kind.seen![level] = this._pictures
            kind.triangles[level] = r.value.reduce((n, q) => n + q.pieces * PIECE / 3, 0)
            some = true
            this.stir()
        }
        return some
    }
    /** Room is made: shapes of large ones that are not in the picture go, those first that nobody saw for the longest time; the simplest of each
     * stays as long as there is anything else. Whether there were any */
    private _clean(but: Kind): boolean {
        const all: [Kind, number, number][] = [], known = new Set<Kind>()
        for (const l of this.layers) for (const b of l.bunches.values()) for (const k of b.kinds) if (k.make && k !== but && !known.has(k)) { known.add(k); k.levels.forEach((r, n) => { if (r && k.seen![n] < this._pictures && n < k.levels.length - 1) all.push([k, n, k.seen![n]]) }) }
        all.sort((a, b) => a[2] - b[2])
        const gone = all.slice(0, Math.ceil(all.length / 4))
        for (const [k, n] of gone) { for (const r of k.levels[n]!) this._give(r); k.levels[n] = null }
        if (gone.length) this.stir()
        return gone.length > 0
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
            // (how high it is made: what grows and hangs goes by that)
            data[o + 15] = Math.hypot(e[4], e[5], e[6])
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
        const e = camera.matrixWorld.elements, p = camera.projectionMatrix.elements, looked = [e[0], e[1], e[2], e[8], e[9], e[10], e[12], e[13], e[14], p[0], p[5]].map(v => v.toFixed(4)).join() + this.layers.map(l => l.on ? l.sharp : 'x').join() + this.sun.x.toFixed(3) + this.sun.z.toFixed(3)
        for (const page of this._pages) page.send(renderer)
        this._places.send(renderer)
        if (!this._stirred && looked === this._looked) return false
        this._looked = looked
        this._stirred = false
        this._pictures++
        this._wanted.clear()
        const inside = sight(camera, 0), {x: sx, y: sy, z: sz} = this.sun, ex = e[12], ey = e[13], ez = e[14], bunches: [Bunch, number, boolean][] = []
        this.drawn.clear()
        for (const l of this.layers) if (l.on) for (const b of l.bunches.values()) {
            const own = inside(b.x, b.y, b.z, b.r)
            // (or its shadow is: along the way the light goes, as far as a thing so high throws it)
            if (own || throws(inside, b.x, b.y, b.z, b.r, sx, sy, sz)) bunches.push([b, Math.hypot(ex - b.x, ey - b.y, ez - b.z) - b.r, own])
        }
        // (the nearest first: what stands behind it need not be painted)
        bunches.sort((a, b) => a[1] - b[1])
        for (const l of this._lists) l.n = l.m = 0
        for (const [b, , own] of bunches) {
            const {sharp} = b.layer, all = b.r < 8
            let triangles = 0
            for (let k = 0; k < b.n; k++) {
                const dx = ex - b.at[k * 4], dy = ey - b.at[k * 4 + 1], dz = ez - b.at[k * 4 + 2], size = b.at[k * 4 + 3], kind = b.kinds[k], {levels} = kind, slot = b.slots[k]
                if (!size) continue
                const away = Math.sqrt(dx * dx + dy * dy + dz * dz) / sharp
                if (away > b.most[k]) continue
                const r0 = size * kind.reach * 1.3, x = b.at[k * 4], y = b.at[k * 4 + 1], z = b.at[k * 4 + 2], on = own && (all || inside(x, y, z, r0))
                if (!on && !all && !throws(inside, x, y, z, r0, sx, sy, sz)) continue
                const n = level(b.far, away, levels.length), m = b.shadow === b.far ? n : level(b.shadow, away, levels.length), seen_ = n < 0 ? null : this._there(kind, n, away)
                if (seen_ && on) for (const r of seen_) { this._put(this._lists[r.way], r, slot, false); triangles += r.pieces * PIECE / 3; if (this.counts) { let c = this.counts.get(kind); if (!c) this.counts.set(kind, c = levels.map(() => 0)); c[n] += r.pieces * PIECE / 3 } }
                const shade = m < 0 ? null : m === n ? seen_ : this._there(kind, m, away)
                if (shade) for (const r of shade) this._put(this._lists[r.way], r, slot, true)
            }
            this.drawn.set(b.layer, (this.drawn.get(b.layer) ?? 0) + triangles)
        }
        for (const l of this._lists) { this._send(l.seen, l.a, l.n); this._send(l.shade, l.b, l.m); l.shade.userData.count = l.m; (l.shade.geometry as InstancedBufferGeometry).instanceCount = 0 }
        return true
    }
    /** its shape from there; until that is laid down the next simpler one that is, or else the next better one */
    private _there(k: Kind, n: number, away: number): Run[] | null {
        if (!k.make) return k.levels[n]
        k.seen![n] = this._pictures
        if (k.levels[n]) return k.levels[n]
        if (this._job?.kind !== k || this._job.level !== n) { const w = this._wanted.get(k); if (!w || away < w[1]) this._wanted.set(k, [n, away]) }
        for (let d = 1; d < k.levels.length; d++) { const l = k.levels[n + d] ?? k.levels[n - d]; if (l) return l }
        return null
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
    get holds() { return {corners: this._used * PIECE, pages: this._pages.length, waits: this._wanted.size, places: this._slots - this._spare.length, pieces: this._lists.map(l => [l.n, l.m])} }
}
/** whether the shadow of a round thing may fall into the picture (the sun stands that way) */
function throws(inside: ReturnType<typeof sight>, x: number, y: number, z: number, r: number, sx: number, sy: number, sz: number): boolean {
    const long = Math.min(60, r * 2 / Math.max(0.2, sy))
    for (let d = 0; d <= long; d += Math.max(4, r)) if (inside(x - sx * d, y - sy * d, z - sz * d, r)) return true
    return inside(x - sx * long, y - sy * long, z - sz * long, r)
}
/** which of its levels a thing is drawn with, so far off (-1: none) */
const level = (far: ArrayLike<number>, away: number, levels: number) => { for (let n = 0; n < far.length && n < levels; n++) if (away < far[n]) return n; return -1 }
const EMPTY = new DataTexture(new Uint32Array(4) as never, 1, 1, RGBAIntegerFormat, UnsignedIntType)
EMPTY.internalFormat = 'RGBA32UI'
EMPTY.userData.disposeOnIdle = false
EMPTY.needsUpdate = true
const NOTHING = new BufferAttribute(new Uint8Array(PIECE * 4), 4)
