import {BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat} from 'threepipe'

// The world past the edge of a map: nobody builds there, and it has no end one could see. Near the edge the land is its own mirror image: its
// heights, its sand, its rock and its woods go on without a seam, for what is read there is the same pictures, the other way round (their
// wrapping is mirrored). Farther out it becomes land as it would be there: sea where the edge is sea, hills behind hills, desert behind desert,
// mountains behind mountains. That is worked out once, in numbers, as a mesh and as one small picture for the shaders.

/** from so far past the edge it begins to be another land than the mirror's, and from so far on it is (metres) */
export const TURNS = [25, 130] as const
/** it goes on as far as this from the middle: the haze has closed before */
export const ENDS = 4200
/** the picture of it: dots a side; they lie closer in the middle */
const DOTS = 320, BENT = 0.6

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const hash = (x: number, z: number) => { let v = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263); v = Math.imul(v ^ v >>> 13, 1274126177); return ((v ^ v >>> 16) >>> 0) / 4294967296 }
const noise = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g); return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), w) }

/** what is asked of the land inside */
export interface Inside {
    size: number
    height(x: number, z: number): number
    /** 0 grass, 1 rock, 2 sand */
    cover(x: number, z: number): number
    /** how thick its wood stands (0 … 1) */
    wood(x: number, z: number): number
    /** rivers that leave over the edge at the sea's level: where they are a little inside it, and how wide */
    rivers?: {x: number, z: number, wide: number}[]
    /** where others run on as their mirror image: from where to where along the edge. Their beds need a finer mesh */
    beds?: [number, number][]
}
/** how it is at a place out there: how high, metres inside the sand (under 0: outside it), rock and wood (0 … 1) */
export interface There {height: number, sand: number, rock: number, wood: number}

/** a place past the edge, and the one inside that it mirrors */
export const mirrored = (v: number, half: number) => { const a = Math.abs(v), t = a % (half * 4), m = t <= half ? t : t <= half * 3 ? half * 2 - t : t - half * 4; return v < 0 ? -m : m }
/** how far a place lies past the edge (metres; inside: 0) */
export const past = (x: number, z: number, half: number) => Math.hypot(Math.max(0, Math.abs(x) - half), Math.max(0, Math.abs(z) - half))
/** how much of it is another land than the mirror's there */
export const turned = (d: number) => smooth(TURNS[0], TURNS[1], d)

const ALONG = 240, SPANS = [24, 90, 320]
/** The land past the edge of one inside. All of it is a matter of where one asks: the same each time */
export class Beyond {
    private _half: number
    /** along the edge, once round: how high it is, and how much of it is sea, desert, rock and wood; each evened out over a longer way the farther off one asks */
    private _edge: Float32Array[][]
    constructor(private _in: Inside) {
        const half = this._half = _in.size / 2, n = ALONG * 4, raw = Array.from({length: 5}, () => new Float32Array(n))
        for (let k = 0; k < n; k++) for (const deep of [3, 14, 32]) {
            const [x, z] = this._place(k, half - deep), h = _in.height(x, z), c = _in.cover(x, z)
            for (const [i, v] of [Math.max(0, h), h < 0 ? 1 : 0, c === 2 && h > 1.6 ? 1 : 0, c === 1 ? 1 : 0, _in.wood(x, z)].entries()) raw[i][k] += v / 3
        }
        this._edge = raw.map(a => SPANS.map(span => {
            const w = Math.max(1, Math.round(span / (_in.size / ALONG))), o = new Float32Array(n)
            let sum = 0
            for (let k = -w; k <= w; k++) sum += a[(k + n) % n]
            for (let k = 0; k < n; k++) { o[k] = sum / (w * 2 + 1); sum += a[(k + w + 1) % n] - a[(k - w + n) % n] }
            return o
        }))
    }
    /** a place on the edge by how far round it is */
    private _place(k: number, half: number): [number, number] { const side = Math.floor(k / ALONG) % 4, t = ((k % ALONG + 0.5) / ALONG * 2 - 1) * half; return side === 0 ? [t, -half] : side === 1 ? [half, t] : side === 2 ? [-t, half] : [-half, -t] }
    private _round(x: number, z: number): number {
        const h = this._half, a = Math.min(h, Math.max(-h, x)), b = Math.min(h, Math.max(-h, z)), over = Math.abs(x) - Math.abs(z), t = (v: number) => (v / h + 1) / 2 * ALONG - 0.5
        return over < 0 ? z < 0 ? t(a) : ALONG * 2 + t(-a) : x > 0 ? ALONG + t(b) : ALONG * 3 + t(-b)
    }
    private _at(what: number, round: number, d: number): number {
        const n = ALONG * 4, i = Math.floor(round), f = round - i, a = (i + n) % n, b = (a + 1) % n, of = (s: Float32Array) => mix(s[a], s[b], f), [near, mid, far] = this._edge[what]
        return d < 160 ? mix(of(near), of(mid), d / 160) : mix(of(mid), of(far), Math.min(1, (d - 160) / 600))
    }
    /** how much of a place out there is a river's bed; `more`: so much wider (metres) */
    river(x: number, z: number, more = 0): number {
        let most = 0
        for (const r of this._in.rivers ?? []) {
            const on = Math.abs(r.x) > Math.abs(r.z), out = (on ? x * Math.sign(r.x) : z * Math.sign(r.z)) - this._half
            if (out <= 0) continue
            const from = on ? r.z : r.x, go = smooth(60, 260, out), way = from + go * (34 * Math.sin(out / 88 + from) + 55 * (noise(out / 260 + from, 5) - 0.5) + out * 0.16 * Math.sin(from * 7)), w = r.wide / 2 + more
            most = Math.max(most, 1 - smooth(w, w + 9, Math.abs((on ? z : x) - way)))
        }
        return most
    }
    /** the land as it would be there, farther out */
    far(x: number, z: number, /** for the picture, whose dots are wider than a river */ coarse = false): There {
        const d = past(x, z, this._half), bend = Math.min(90, d * 0.5), broad = noise(x / 420 + 7, z / 420 + 3), fine = noise(x / 130 + 31, z / 130 + 17), small = noise(x / 47 + 5, z / 47 + 9)
        const round = this._round(x + (noise(x / 210, z / 210 + 50) - 0.5) * 2 * bend, z + (noise(x / 210 + 90, z / 210) - 0.5) * 2 * bend), out = Math.min(1, d / 260)
        const sea = smooth(0.45, 0.55, this._at(1, round, d) + (broad - 0.5) * 0.45 * out + (small - 0.5) * 0.1), rock = smooth(0.38, 0.62, this._at(3, round, d) + (fine - 0.5) * 0.5 * out), desert = this._at(2, round, d) + (fine - 0.5) * 0.5 * out + (small - 0.5) * 0.15
        const hills = 2.5 + (broad * 30 + fine * 9) * smooth(40, 800, d), ridge = (1 - Math.abs(noise(x / 170 + 3, z / 170 + 61) * 2 - 1)) * 34 + small * 9
        const own = this._at(0, round, d), land = mix(mix(own, Math.min(own, 9) * 0.6 + hills, smooth(0, 320, d)), mix(own, 16 + ridge, smooth(0, 220, d)), rock), bed = this._in.rivers?.length ? this.river(x, z, coarse ? 9 : 0) : 0, height = mix(mix(land, -9, sea), -1.9, sea > 0.5 ? 0 : bed)
        const wood = smooth(0.50, 0.60, noise(x / 88 + 11, z / 88 + 77) * 0.72 + small * 0.16 + this._at(4, round, d) * 0.5) * (1 - rock) * (1 - smooth(0.35, 0.5, desert)) * smooth(2, 4, height)
        return {height, sand: Math.max(-20, Math.min(20, Math.max((1.3 - height) * 5, (desert - 0.55) * 160))), rock: rock * smooth(1.5, 4, height), wood}
    }
    height(x: number, z: number): number {
        const d = past(x, z, this._half), t = turned(d), near = t < 1 ? this._in.height(mirrored(x, this._half), mirrored(z, this._half)) : 0
        return t ? mix(near, this.far(x, z).height, t) : near
    }
    /** how thick the wood stands there, mirrored and then its own */
    wood(x: number, z: number): number { const t = turned(past(x, z, this._half)); return mix(t < 1 ? this._in.wood(mirrored(x, this._half), mirrored(z, this._half)) : 0, t ? this.far(x, z).wood : 0, t) }

    private _xs: number[] = []
    private _skirt = 0
    /** All of it as one mesh: fine at the edge, wider and wider farther out. A skirt hangs down inside the edge, so that no gap is seen where the map's own pieces are coarser */
    mesh(): BufferGeometry {
        const beds = this._in.beds ?? [], s = this._half, out = [...beds.length ? Array.from({length: 53}, (_, k) => 2.4 * (k + 1)) : [4, 8, 13, 19, 26, 35, 46, 60, 78, 100, 126], 158, 196, 242, 300, 370, 460, 570, 700, 860, 1050, 1280, 1560, 1900, 2400, 3100, ENDS - s], inner = Math.round(s * 2 / 4), row = [...out.map(d => -s - d).reverse(), ...[...Array.from({length: inner + 1}, (_, k) => -s + k * s * 2 / inner), ...beds.flatMap(([a, b]) => Array.from({length: Math.ceil((b - a) / 1.3)}, (_, k) => a + k * 1.3))].filter(v => Math.abs(v) <= s).sort((a, b) => a - b).filter((v, k, all) => !k || v - all[k - 1] > 0.05), ...out.map(d => s + d)]
        const n = row.length, q = out.length, at = new Int32Array(n * n).fill(-1), xs: number[] = this._xs = [], index: number[] = []
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (i <= q || j <= q || i >= n - 1 - q || j >= n - 1 - q) { at[j * n + i] = xs.length / 2; xs.push(row[i], row[j]) }
        for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) if (i < q || j < q || i >= n - 1 - q || j >= n - 1 - q) { const a = at[j * n + i], b = at[j * n + i + 1], c = at[(j + 1) * n + i], e = at[(j + 1) * n + i + 1]; index.push(a, c, b, b, c, e) }
        this._skirt = xs.length / 2
        const hang = (i: number, j: number) => { const k = xs.length / 2; xs.push(row[i], row[j]); return k }
        for (const [along, j, flip] of [[true, q, false], [true, n - 1 - q, true], [false, q, true], [false, n - 1 - q, false]] as const) {
            let was = -1
            for (let i = q; i < n - q; i++) { const now = along ? hang(i, j) : hang(j, i); if (was >= 0) { const a = at[along ? j * n + i - 1 : (i - 1) * n + j], b = at[along ? j * n + i : i * n + j]; if (flip) index.push(a, b, was, b, now, was); else index.push(a, was, b, b, was, now) } was = now }
        }
        const many = xs.length / 2, g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(new Float32Array(many * 3), 3))
        g.setAttribute('normal', new BufferAttribute(new Float32Array(many * 3), 3))
        g.setAttribute('uv', new BufferAttribute(new Float32Array(xs), 2))
        g.setIndex(index)
        this.stand(g)
        return g
    }
    /** its corners are as high as they should be now; `within` (metres, inside the map): only those that mirror it. Whether there were any */
    stand(g: BufferGeometry, within?: [number, number, number, number]): boolean {
        const p = g.attributes.position as BufferAttribute, nn = g.attributes.normal as BufferAttribute, xs = this._xs, half = this._half
        let some = false
        for (let k = 0; k < xs.length / 2; k++) {
            const x = xs[k * 2], z = xs[k * 2 + 1], d = past(x, z, half)
            if (within) { if (d > TURNS[1]) continue; const a = mirrored(x, half), b = mirrored(z, half); if (a < within[0] - 3 || a > within[2] + 3 || b < within[1] - 3 || b > within[3] + 3) continue }
            const e = Math.max(1, Math.min(20, d * 0.1)), h = this.height(x, z), dx = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e), dz = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz)
            // (a wood stands over the ground it grows on: seen from the side it hides what is behind it)
            p.setXYZ(k, x, h + (k >= this._skirt ? -2.5 : d > TURNS[0] ? 5 * this.far(x, z).wood * turned(d) : 0), z)
            nn.setXYZ(k, -dx / l, 1 / l, -dz / l)
            some = true
        }
        if (some) p.needsUpdate = nn.needsUpdate = true
        return some
    }
    /** the same for the shaders: how high, how far inside the sand, rock, wood. A dot lies where `BEYOND` looks for it */
    picture(): DataTexture {
        const data = new Uint16Array(DOTS * DOTS * 4), way = (k: number) => { const v = (k + 0.5) / DOTS * 2 - 1; return Math.sign(v) * Math.abs(v) ** (1 / BENT) * ENDS }
        for (let j = 0, k = 0; j < DOTS; j++) for (let i = 0; i < DOTS; i++, k += 4) { const t = this.far(way(i), way(j), true); data[k] = DataUtils.toHalfFloat(t.height); data[k + 1] = DataUtils.toHalfFloat(t.sand); data[k + 2] = DataUtils.toHalfFloat(t.rock); data[k + 3] = DataUtils.toHalfFloat(t.wood) }
        const t = new DataTexture(data, DOTS, DOTS, RGBAFormat, HalfFloatType)
        t.minFilter = t.magFilter = LinearFilter
        t.wrapS = t.wrapT = ClampToEdgeWrapping
        t.generateMipmaps = false
        t.userData.disposeOnIdle = false
        t.needsUpdate = true
        return t
    }
}
export const beyondUniforms = () => ({beyondMap: {value: null as DataTexture | null}, /** half the map's side; 0: nothing is known beyond */ beyondHalf: {value: 0}, /** a river goes on there as its mirror image: its bed too */ beyondRiver: {value: 0}})
/** `beyondFar(p)`: how much of a place is land past the mirror (0 … 1); `beyondAt(p)`: what is there */
export const BEYOND = /* glsl */`
uniform sampler2D beyondMap; uniform float beyondHalf, beyondRiver;
float beyondPast(vec2 p) { return beyondHalf > 0.0 ? length(max(abs(p) - beyondHalf, 0.0)) : 0.0; }
float beyondFar(vec2 p) { return smoothstep(${TURNS[0].toFixed(1)}, ${TURNS[1].toFixed(1)}, beyondPast(p)); }
vec4 beyondAt(vec2 p) { vec2 v = clamp(p / ${ENDS.toFixed(1)}, -1.0, 1.0); return texture2D(beyondMap, sign(v) * pow(abs(v), vec2(${BENT})) * 0.5 + 0.5); }
/* what rises inside along an axis falls in its mirror image */
vec2 beyondTurn(vec2 p) { return beyondHalf > 0.0 ? 1.0 - 2.0 * mod(floor(p / (2.0 * beyondHalf) + 0.5), 2.0) : vec2(1.0); }
`
