import {DataTexture, LinearFilter, RedFormat, RepeatWrapping, UnsignedByteType, Vector4} from 'threepipe'

// What feet, hooves and wheels press into soft ground: a print for each step, two ruts for a cart. They lie in a picture of their own,
// 40 dots a metre, of the land about where one looks (it goes along with the view: what leaves it on one side comes in on the other),
// and are kept as a list, so that they are there again when one comes back. The ground's material (grass.ts) reads the picture: how deep,
// or how high at a print's rim. However many there are, nothing more is drawn.
// Each fades in its own time, by what it was pressed into: sand soon, mud when it has dried, snow when new snow falls.

/** what made it */
export const FOOT = 0, HOOF = 1, WHEEL = 2
/** what it was made in */
export const GRASS = 0, SAND = 1, EARTH = 2, SNOW = 3
/** dots a side of the picture, and of its tiles: what is made anew at once */
const PER_METRE = 40, TILE = 64
/** the most that are kept (then the oldest go) */
const MOST = 16384
const NONE = 128
/** the most that are kept of one tile (1.6 m a side) */
const CROWD = 150
type Part = [i: number, j: number, w: number, h: number]

/** how deep a place is pressed, by where it is in the print (`u`: along it, `v`: across, metres; 0: its middle): 1 its floor, under 0 its rim */
const PRINT: ((u: number, v: number) => number)[] = [
    // a sole, a waist, a heel
    (u, v) => rim(Math.min(oval(u - 0.045, v, 0.085, 0.046), oval(u + 0.085, v, 0.042, 0.037))),
    // (a horseshoe is open behind)
    (u, v) => { const d = Math.hypot(u, v) - 0.062; return rim(u < -0.01 && Math.abs(v) < 0.022 ? Math.max(d, 0.004) : d) },
    (_, v) => rim(Math.abs(v) - 0.05),
]
const oval = (u: number, v: number, a: number, b: number) => (Math.hypot(u / a, v / b) - 1) * Math.min(a, b)
/** metres outside of its edge: pressed in, a soft edge, the rim that was pushed up */
const rim = (d: number) => d < -0.012 ? 1 : d < 0.01 ? 1 - (d + 0.012) / 0.022 : d < 0.06 ? -0.45 * Math.sin((d - 0.01) / 0.05 * Math.PI) : 0
/** and how far round its middle it reaches */
const WIDE = [0.2, 0.14, 0.12]

export class Marks {
    readonly side: number
    readonly map: DataTexture
    /** the middle of what is in the picture, half its side (metres), and how much of it is shown (0: nothing) */
    readonly at = new Vector4()
    private _data: Uint8Array<ArrayBuffer>
    private _x = new Float32Array(MOST)
    private _z = new Float32Array(MOST)
    private _turn = new Float32Array(MOST)
    /** how long (a wheel's) */
    private _long = new Float32Array(MOST)
    private _kind = new Uint8Array(MOST)
    private _in = new Uint8Array(MOST)
    private _born = new Float32Array(MOST)
    private _next = 0
    /** which marks lie on a tile of the land (its column and row there) */
    private _on = new Map<number, number[]>()
    /** those that stay: ruts that were painted */
    private _stay = new Map<number, {x: number, z: number, turn: number, long: number}[]>()
    /** how far each kind of ground is on in its forgetting: a mark made at 3.2 is gone at 4.2 */
    private _clock = [0, 0, 0, 0]
    /** tiles of the picture to be made anew: what lies there is another part of the land, or has faded since */
    private _stale = new Set<number>()
    private _round = 0
    private _tiles: number

    constructor(/** metres a side */ readonly size = 51.2) {
        this.side = Math.round(size * PER_METRE)
        this._tiles = this.side / TILE
        this._data = new Uint8Array(this.side * this.side).fill(NONE)
        const t = this.map = new DataTexture(this._data, this.side, this.side, RedFormat, UnsignedByteType)
        t.minFilter = t.magFilter = LinearFilter
        t.wrapS = t.wrapT = RepeatWrapping
        t.generateMipmaps = false
        t.userData.disposeOnIdle = false
        t.needsUpdate = true
        this._born.fill(-1)
    }
    /** the land's own columns and rows of tiles */
    private _cell(v: number) { return Math.floor(v * PER_METRE / TILE) }
    private _key(a: number, b: number) { return (a + 4096) * 8192 + b + 4096 }
    private _seen(a: number, b: number) { const h = this._tiles / 2, x = this._cell(this.at.x), z = this._cell(this.at.y); return this.at.w > 0 && a >= x - h && a < x + h && b >= z - h && b < z + h }

    /** One more, pressed into that kind of ground; `long`: a wheel went so far, from there back along its way */
    add(kind: number, x: number, z: number, turn: number, in_: number, long = 0) {
        const k = this._next
        this._next = (k + 1) % MOST
        if (this._born[k] >= 0) this._drop(k)
        this._x[k] = x; this._z[k] = z; this._turn[k] = turn; this._kind[k] = kind; this._in[k] = in_; this._long[k] = long; this._born[k] = this._clock[in_]
        this._each(x, z, turn, long, WIDE[kind], (a, b) => {
            const key = this._key(a, b), l = this._on.get(key)
            // (on a busy path the oldest are long trodden over)
            if (l) { l.push(k); if (l.length > CROWD) l.shift() } else this._on.set(key, [k])
            if (this._seen(a, b)) { this._press(a, b, kind, x, z, turn, long, 1); this._due.add(this._slot(a, b)) }
        })
    }
    private _drop(k: number) { this._each(this._x[k], this._z[k], this._turn[k], this._long[k], WIDE[this._kind[k]], (a, b) => { const key = this._key(a, b), l = this._on.get(key), i = l?.indexOf(k) ?? -1; if (i >= 0) { l!.splice(i, 1); if (!l!.length) this._on.delete(key) } }) }
    /** all tiles it lies on */
    private _each(x: number, z: number, turn: number, long: number, wide: number, f: (a: number, b: number) => void) {
        const bx = x - Math.sin(turn) * long, bz = z - Math.cos(turn) * long
        for (let b = this._cell(Math.min(z, bz) - wide); b <= this._cell(Math.max(z, bz) + wide); b++) for (let a = this._cell(Math.min(x, bx) - wide); a <= this._cell(Math.max(x, bx) + wide); a++) f(a, b)
    }
    /** a rut that stays, until it is wiped */
    rut(x: number, z: number, turn: number, long: number) { const o = {x, z, turn, long}; this._each(x, z, turn, long, WIDE[WHEEL], (a, b) => { const key = this._key(a, b), l = this._stay.get(key); if (l) l.push(o); else this._stay.set(key, [o]); if (this._seen(a, b)) { this._press(a, b, WHEEL, x, z, turn, long, 1); this._due.add(this._slot(a, b)) } }) }
    /** none any more so far round a place */
    wipe(x: number, z: number, r: number) {
        for (let b = this._cell(z - r - 0.5); b <= this._cell(z + r + 0.5); b++) for (let a = this._cell(x - r - 0.5); a <= this._cell(x + r + 0.5); a++) {
            const key = this._key(a, b), l = this._on.get(key), s = this._stay.get(key), far = (px: number, pz: number) => Math.hypot(px - x, pz - z) > r
            if (l) { const left = l.filter(k => far(this._x[k], this._z[k])); if (left.length) this._on.set(key, left); else this._on.delete(key) }
            if (s) { const left = s.filter(o => far(o.x - Math.sin(o.turn) * o.long / 2, o.z - Math.cos(o.turn) * o.long / 2)); if (left.length) this._stay.set(key, left); else this._stay.delete(key) }
            if ((l || s) && this._seen(a, b)) this._stale.add(this._slot(a, b))
        }
    }
    /** the painted ruts as they are, to be put back */
    get stay() { return new Map([...this._stay].map(([k, l]) => [k, [...l]])) }
    set stay(all: Map<number, {x: number, z: number, turn: number, long: number}[]>) { this._stay = new Map([...all].map(([k, l]) => [k, [...l]])); this._allStale() }
    /** another land: none of either */
    clear() { this._on.clear(); this._stay.clear(); this._born.fill(-1); this._allStale() }
    private _allStale() { if (this.at.w > 0) for (let t = 0; t < this._tiles ** 2; t++) this._stale.add(t) }

    /** where a tile of the land lies in the picture */
    private _slot(a: number, b: number) { const n = this._tiles, m = (v: number) => (v % n + n) % n; return m(b) * n + m(a) }
    /** and which tile of the land a place in the picture shows now */
    private _shows(t: number): [a: number, b: number] { const n = this._tiles, h = n / 2, x = this._cell(this.at.x) - h, z = this._cell(this.at.y) - h, m = (v: number) => (v % n + n) % n; return [x + m(t % n - x), z + m(Math.floor(t / n) - z)] }

    /** a print in the picture, as far as it lies on that tile; `much`: what is left of it */
    private _press(a: number, b: number, kind: number, x: number, z: number, turn: number, long: number, much: number) {
        const S = PER_METRE, s = Math.sin(turn), c = Math.cos(turn), wide = WIDE[kind], print = PRINT[kind], bx = x - s * long, bz = z - c * long, slot = this._slot(a, b), ox = slot % this._tiles * TILE, oz = Math.floor(slot / this._tiles) * TILE, d = this._data
        const i0 = Math.max(0, Math.floor((Math.min(x, bx) - wide) * S) - a * TILE), i1 = Math.min(TILE - 1, Math.ceil((Math.max(x, bx) + wide) * S) - a * TILE), j0 = Math.max(0, Math.floor((Math.min(z, bz) - wide) * S) - b * TILE), j1 = Math.min(TILE - 1, Math.ceil((Math.max(z, bz) + wide) * S) - b * TILE)
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
            const px = (a * TILE + i + 0.5) / S - x, pz = (b * TILE + j + 0.5) / S - z, u = px * s + pz * c, v = px * c - pz * s
            // (a wheel rolls: as deep all along, its rim broken here and there)
            if (kind === WHEEL && (u > 0.02 || u < -long - 0.02)) continue
            let h = print(u, v) * much
            if (!h) continue
            if (kind === WHEEL && h < 0) h *= 0.55 + 0.45 * Math.sin((a * TILE + i) * 0.31 + (b * TILE + j) * 0.23)
            const k = (oz + j) * this.side + ox + i, was = d[k], to = NONE - h * 112
            // (the floor of a new one goes over the rims of older ones; a rim does not fill a print)
            // (where all is trodden flat it is the rims that show)
            d[k] = h > 0 ? Math.min(was > NONE ? NONE + (was - NONE) * (1 - h) : was, to) : was < NONE - 20 ? Math.min(NONE, was - h * 150) : Math.max(was, to)
        }
    }
    private _anew(t: number) {
        const [a, b] = this._shows(t), ox = t % this._tiles * TILE, oz = Math.floor(t / this._tiles) * TILE, l = this._on.get(this._key(a, b)), s = this._stay.get(this._key(a, b))
        for (let j = 0; j < TILE; j++) this._data.fill(NONE, (oz + j) * this.side + ox, (oz + j) * this.side + ox + TILE)
        for (const o of s ?? []) this._press(a, b, WHEEL, o.x, o.z, o.turn, o.long, 1)
        if (!l) return
        let gone = false
        for (const k of l) { const left = this._left(k); if (left <= 0) gone = true; else this._press(a, b, this._kind[k], this._x[k], this._z[k], this._turn[k], this._long[k], left) }
        if (gone) { const left = l.filter(k => this._left(k) > 0); if (left.length) this._on.set(this._key(a, b), left); else this._on.delete(this._key(a, b)) }
    }
    /** what is left of one: as it was for a while, then it goes */
    private _left(k: number) { const t = this._clock[this._in[k]] - this._born[k]; return t < 0.35 ? 1 : Math.max(0, 1 - (t - 0.35) / 0.65) }

    /** So many seconds passed; `rates`: how much of a mark's time goes by in a second, in each kind of ground */
    pass(dt: number, rates: [grass: number, sand: number, earth: number, snow: number]) { for (let k = 0; k < 4; k++) this._clock[k] += dt * rates[k] }
    /** where one looks, and whether from so near that one can see them (0 … 1) */
    look(x: number, z: number, shown: number) {
        const was = this.at, a = this._cell(x), b = this._cell(z), moved = a !== this._cell(was.x) || b !== this._cell(was.y), begins = shown > 0 && was.w <= 0
        if (shown <= 0) { was.w = 0; return }
        const key_ = (t: number) => this._key(...this._shows(t)), before = begins || !moved ? null : Float64Array.from({length: this._tiles ** 2}, (_, t) => key_(t))
        if (moved || begins) was.set((a + 0.5) * TILE / PER_METRE, (b + 0.5) * TILE / PER_METRE, this.size / 2 - TILE / PER_METRE, shown); else was.w = shown
        if (!moved && !begins) return
        // (what came in is another part of the land: at first nothing lies there, then its marks, a few tiles at a time)
        for (let t = 0; t < this._tiles ** 2; t++) if (!before || before[t] !== key_(t)) {
            const [p, q] = this._shows(t), ox = t % this._tiles * TILE, oz = Math.floor(t / this._tiles) * TILE, key = this._key(p, q)
            for (let j = 0; j < TILE; j++) this._data.fill(NONE, (oz + j) * this.side + ox, (oz + j) * this.side + ox + TILE)
            this._due.add(t)
            if (this._on.has(key) || this._stay.has(key)) this._stale.add(t); else this._stale.delete(t)
        }
    }
    /** parts of the picture to be sent on */
    private _due = new Set<number>()
    /** A moment: what is stale is made anew, what is other is sent on (`send`: whether it could be). So many tiles at most */
    step(send: (part: Part) => boolean, most = 6): boolean {
        if (this.at.w <= 0) return false
        // (one by one they are gone over, so that they fade)
        for (let k = 0; k < 4; k++) { const t = this._round = (this._round + 1) % this._tiles ** 2; if (this._on.has(this._key(...this._shows(t)))) { this._stale.add(t); break } }
        let n = 0
        for (const t of this._stale) { if (n++ >= most) break; this._stale.delete(t); this._anew(t); this._due.add(t) }
        if (!this._due.size) return false
        if (this._due.size > 60) { this.map.needsUpdate = true; this._due.clear(); return true }
        n = 0
        for (const t of this._due) {
            if (n++ >= most * 2) break
            this._due.delete(t)
            if (!send([t % this._tiles * TILE, Math.floor(t / this._tiles) * TILE, TILE, TILE])) { this.map.needsUpdate = true; this._due.clear(); break }
        }
        return true
    }
    /** how deep it is pressed at a place of the land now (1: a print's floor, under 0 its rim; for tests) */
    depth(x: number, z: number) { const n = this.side, m = (v: number) => (Math.floor(v * PER_METRE) % n + n) % n; return (NONE - this._data[m(z) * n + m(x)]) / 112 }
}

/** For the ground and for its grass. `markDeep`: how far a place is pressed in (under 0) or pushed up; `markShown`: how much of that is seen there */
export const MARKS = /* glsl */`
uniform sampler2D markMap; uniform vec4 markAt; uniform float markSize, markWet;
float markDeep(vec2 p) { return (texture2D(markMap, p / markSize).r - 0.50196) * 2.277; }
float markShown(vec2 p) { vec2 d = abs(p - markAt.xy); return markAt.w * (1.0 - smoothstep(markAt.z - 3.0, markAt.z - 0.4, max(d.x, d.y))); }
`
/** (only the ground:) trodden earth from near: clods, and loose stones of two sizes that lie in it; metres high */
export const EARTHEN = MARKS + /* glsl */`
vec2 labSlope = vec2(0.0); float labPuddle = 0.0, labLoose = 1.0, labTrod = 0.0;
float earthHigh(vec2 p, out float stone, out float who) {
    float h = 0.013 * borderNoise(p * 5.3) + 0.008 * borderNoise(p * 15.0) + 0.002 * borderNoise(p * 46.0);
    stone = 0.0; who = 0.0;
    for (int k = 0; k < 2; k++) {
        float scale = k == 0 ? 4.7 : 12.5;
        vec2 g = p * scale + float(k) * 11.0, i = floor(g), f = fract(g) - 0.3 - 0.4 * vec2(borderHash(i), borderHash(i + 57.0));
        float r = 0.10 + 0.18 * borderHash(i + 13.0), a = 6.28 * borderHash(i + 3.0), there = step(k == 0 ? 0.66 : 0.52, borderHash(i + 29.0));
        // (none is round: longer one way, a corner knocked off)
        f = vec2(cos(a) * f.x - sin(a) * f.y, (sin(a) * f.x + cos(a) * f.y) * 1.45);
        float d = max(length(f), (f.x + f.y) * 0.86) / r, up = there * sqrt(max(0.0, 1.0 - d * d));
        if (up > stone) { stone = up; who = borderHash(i + 71.0); }
        h += up * r / scale * 0.85;
    }
    return h;
}
`
/** What feet, wheels and rain do to the ground's colour; how it slopes there is kept for the light (`SLOPED`) */
export const MARKED = /* glsl */`
// (most of the land is none of this: untrodden, dry, and where one is far off)
if (labTrod > 0.02 || markWet > 0.01 || markAt.w > 0.0 || labGrass + labSand < 0.98) {
    vec2 p = labWorld.xz;
    float pixel = max(length(dFdx(p)), length(dFdy(p))), bare = (1.0 - labGrass) * (1.0 - labSand), trod = labTrod, wet = markWet;
    bare *= smoothstep(0.72, 0.92, abs(normalize(cross(dFdx(labWorld), dFdy(labWorld))).y)) * labLoose;
    // where feet go now and then the grass is short and dry
    vec3 dry = vec3(0.375, 0.360, 0.120);
    float thin = labGrass * smoothstep(0.05, 0.42, trod) * (1.0 - labSnow);
    diffuseColor.rgb = mix(diffuseColor.rgb, dry, 0.50 * thin);
    labShadeAlbedo = mix(labShadeAlbedo, dry * vec3(0.55, 0.72, 0.9), 0.40 * thin);
    // earth: trodden smooth and pale in the middle of a path, loose at its sides
    if (bare > 0.01) {
        float dusty = bare * smoothstep(0.35, 0.80, trod) * (1.0 - 0.75 * wet) * (1.0 - labSnow);
        vec3 dust = vec3(0.575, 0.465, 0.262) * (0.86 + 0.28 * borderNoise(p * 2.1));
        diffuseColor.rgb = mix(diffuseColor.rgb, dust, 0.62 * dusty);
        labShadeAlbedo = mix(labShadeAlbedo, dust, 0.62 * dusty);
        float near = bare * (1.0 - smoothstep(0.012, 0.040, pixel)) * (1.0 - labSnow);
        if (near > 0.01) {
            float e = max(0.008, pixel), a, b, stone, who, other, one, h = earthHigh(p, stone, who);
            a = earthHigh(p + vec2(e, 0.0), other, one); b = earthHigh(p + vec2(0.0, e), other, one);
            // (fewer where many walk)
            float loose = mix(1.0, 0.45, smoothstep(0.62, 0.90, trod));
            labSlope += vec2(a - h, b - h) / e * near * mix(1.0, loose, step(0.01, stone));
            // (grains, finer than any clod)
            float grit = 0.90 + 0.20 * borderNoise(p * 41.0) * (0.7 + 0.6 * borderNoise(p * 97.0));
            diffuseColor.rgb *= mix(1.0, grit, near); labShadeAlbedo *= mix(1.0, grit, near);
            vec3 pale = mix(vec3(0.58, 0.53, 0.52), vec3(0.40, 0.35, 0.36), who) * (0.80 + 0.30 * stone);
            float is = smoothstep(0.05, 0.30, stone) * near * loose;
            diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.34 * near * (1.0 - smoothstep(0.002, 0.016, h))), pale, is);
            labShadeAlbedo = mix(labShadeAlbedo, pale * 0.9, is);
        }
    }
    // rain: what is bare turns dark, water stands where it is low
    float soaks = wet * (1.0 - labSnow);
    if (soaks > 0.01) {
        vec3 dark = mix(vec3(1.0), vec3(0.66, 0.61, 0.60), soaks * (bare + 0.75 * labSand) * (1.0 - labSandWet)) * mix(1.0, 0.90, soaks * labGrass);
        diffuseColor.rgb *= dark;
        labShadeAlbedo *= dark;
        labPuddle = bare * smoothstep(0.35, 0.85, soaks) * smoothstep(0.64, 0.74, 0.50 * borderNoise(p * 1.15 + 3.0) + 0.36 * borderNoise(p * 3.7) + 0.20 * smoothstep(0.5, 0.95, trod));
    }
    // what was pressed in: deep in snow and mud, less in dry sand, hardly in dry earth
    float shown = markAt.w > 0.0 ? markShown(p) * (1.0 - smoothstep(0.030, 0.085, pixel)) : 0.0;
    if (shown > 0.0) {
        float soft = bare * mix(0.55, 1.0, wet) + labSand * mix(0.70, 1.0, max(labSandWet, wet)), deep = markDeep(p) * shown, e = max(0.014, pixel);
        vec2 to = vec2(markDeep(p + vec2(e, 0.0)) - markDeep(p - vec2(e, 0.0)), markDeep(p + vec2(0.0, e)) - markDeep(p - vec2(0.0, e))) * shown / (2.0 * e);
        float in_ = max(0.0, -deep), up = max(0.0, deep);
        soft *= 1.0 - labSnow;
        labSlope += to * 0.024 * soft;
        vec3 press = mix(vec3(1.0), vec3(0.62, 0.58, 0.62), in_ * soft) * (1.0 + 0.16 * up * soft);
        press *= mix(vec3(1.0), vec3(0.66, 0.77, 0.94), in_ * labSnow) * (1.0 + 0.05 * up * labSnow);
        diffuseColor.rgb *= press;
        labShadeAlbedo *= mix(press, vec3(1.0), 0.35);
        labSnowHigh += deep * 0.085 * labSnow;
        labPuddle = max(labPuddle, bare * smoothstep(0.60, 0.95, in_) * smoothstep(0.55, 1.0, soaks) * smoothstep(0.50, 0.66, borderNoise(p * 1.4 + 9.0)));
    }
    // (snow many walk on is pressed flat and grey)
    float packed = labSnow * smoothstep(0.08, 0.50, trod);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.80, 0.86, 0.95), packed);
    labSnowHigh *= 1.0 - 0.6 * packed;
    if (labPuddle > 0.0) {
        // (the sky in it, paler the flatter one looks; at its edge one sees through to the mud)
        float flat_ = pow(1.0 - abs(normalize(cameraPosition - labWorld).y), 2.0), much = labPuddle * (0.55 + 0.30 * flat_);
        vec3 sky = mix(vec3(0.10, 0.20, 0.31), vec3(0.52, 0.68, 0.82), 0.60 * flat_ + 0.30 * smoothstep(0.35, 0.75, borderNoise(p * 1.1 + 21.0)));
        diffuseColor.rgb = mix(diffuseColor.rgb * 0.80, sky, much);
        labShadeAlbedo = mix(labShadeAlbedo * 0.85, sky * 0.8, much); labSlope *= 1.0 - labPuddle;
    }
}
`
/** and the light on it */
export const SLOPED = /* glsl */`
normal = normalize(normal - (viewMatrix * vec4(labSlope.x, 0.0, labSlope.y, 0.0)).xyz);
`
export const markUniforms = (m: Marks) => ({markMap: {value: m.map}, markAt: {value: m.at}, markSize: {value: m.size}, markWet: {value: 0}})
