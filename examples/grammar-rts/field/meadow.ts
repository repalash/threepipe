import {BufferGeometry, Color, DataTexture, Float32BufferAttribute, type IMaterial, InstancedMesh, LinearFilter, type MaterialExtension, Matrix4, MirroredRepeatWrapping, Object3D, PhysicalMaterial, Quaternion, RGBAFormat, UnsignedByteType, Vector3} from 'threepipe'
import {random} from '../looklab/plants.js'
import {dressMaterial, KIND} from '../looklab/style.js'
import type {Outline} from './border.js'

// What a meadow is at each place, so that it is never the same twice and there is something to see from any height. It comes from
// the land itself: a hollow is lush and dark, a ridge dry and pale; flowers stand in drifts, each of a kind or two; long grass
// where nobody mows, along walls, fences and trunks; here and there the earth shows. One picture holds it, a dot a metre: how
// lush, how many flowers, of which kind, and how high the grass is (0 none, a third as usual, 1 long). Blades, ground and
// flowers all read it.

export interface MeadowLike {/** how much one place differs from another (0 … 1) */ tones: number, /** how much of it is in flower, how much bare, how much long grass (0 … 1) */ flowers: number, bare: number, long: number}
export const MEADOW: MeadowLike = {tones: 1, flowers: 0.5, bare: 0.4, long: 0.5}
/** grass as usual */
export const USUAL = 1 / 3
/** the kinds of flowers a drift may be of: most of them the first colour, some the second (linear) */
export const FLOWERS: [string, string][] = [['#ffffff', '#ffe27a'], ['#ffd23a', '#fff3b0'], ['#5f8fee', '#ffffff'], ['#ff5a48', '#ffd23a'], ['#f29ac4', '#ffffff']]

const smooth = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k) }
const hash = (x: number, z: number, k: number) => { const v = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v) }
const noise = (x: number, z: number, k: number) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g); return (hash(i, j, k) * (1 - u) + hash(i + 1, j, k) * u) * (1 - w) + (hash(i, j + 1, k) * (1 - u) + hash(i + 1, j + 1, k) * u) * w }
/** the mean about each dot, `r` dots each way (twice over: soft) */
function mean(from: Float32Array, w: number, d: number, r: number): Float32Array {
    const dot = (of: Float32Array, across: boolean, i: number, j: number) => { const c = Math.min((across ? w : d) - 1, Math.max(0, i)); return across ? of[j * w + c] : of[c * w + j] }
    let a = from
    for (let turn = 0; turn < 4; turn++) {
        const out = new Float32Array(w * d), across = turn % 2 === 0
        for (let j = 0; j < (across ? d : w); j++) {
            let sum = 0
            for (let i = -r; i <= r; i++) sum += dot(a, across, i, j)
            for (let i = 0; i < (across ? w : d); i++) { out[across ? j * w + i : i * w + j] = sum / (2 * r + 1); sum += dot(a, across, i + r + 1, j) - dot(a, across, i - r, j) }
        }
        a = out
    }
    return a
}

/** spots of one sort, one to a cell of the land or none: how much of it is at a place, and which cell's it is */
function spots(cell: number, k: number, some: number, large: [number, number]) {
    return (x: number, z: number): [much: number, which: number] => {
        const bend = cell * 0.42, bx = x + bend * (noise(x / cell * 1.7, z / cell * 1.7, k + 5) - 0.5) + 2.4 * (noise(x / 2.4, z / 2.4, k + 6) - 0.5), bz = z + bend * (noise(x / cell * 1.7, z / cell * 1.7, k + 7) - 0.5) + 2.4 * (noise(x / 2.4, z / 2.4, k + 8) - 0.5), i = Math.floor(bx / cell), j = Math.floor(bz / cell)
        let much = 0, which = 0
        for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
            if (hash(a, b, k) > some) continue
            const cx = (a + 0.2 + 0.6 * hash(a, b, k + 1)) * cell, cz = (b + 0.2 + 0.6 * hash(a, b, k + 2)) * cell, r = large[0] + (large[1] - large[0]) * hash(a, b, k + 3) ** 2, turn = hash(a, b, k + 4) * Math.PI, thin = 0.34 + 0.45 * hash(a, b, k + 9)
            const u = Math.cos(turn) * (bx - cx) + Math.sin(turn) * (bz - cz), w = (-Math.sin(turn) * (bx - cx) + Math.cos(turn) * (bz - cz)) / thin, m = 1 - Math.hypot(u, w) / r
            if (m > much) { much = m; which = hash(a, b, k + 10) }
        }
        return [much, which]
    }
}

/** all of it at once */
export function drain<T>(g: Generator<void, T>): T { for (;;) { const r = g.next(); if (r.done) return r.value } }
/** a part of the picture: its dots, from and to */
export type Dots = [i0: number, j0: number, i1: number, j1: number]
type Tree = [x: number, z: number, r: number]
export interface Meadow {data: Uint8Array, n: number, /** how high the grass is without what stands on it */ grown: Uint8Array, /** how much it is under trees (0 … 1) */ wood: Float32Array, size: number, /** as `again`, bit by bit */ going(trees: Tree[], lifted?: Dots | null): Generator<void, Dots | null>, /** other trees stand on it, or a part of the land lies higher or lower: only what is about those is made again, and that part is returned (null: all is as it was) */ again(trees: Tree[], lifted?: Dots | null): Dots | null}
/** The picture of it: `height` of the land, where the trees are (their places and how far their crowns reach) */
export function meadowMap(size: number, height: Outline, like: MeadowLike, trees: [x: number, z: number, r: number][], /** where all is in flower, and where no earth lies bare */ gardens: [x: number, z: number, r: number][] = [], calm: [x: number, z: number, r: number][] = [], /** the Big land: whether grass grows there at all, and how wet it is (0 … 1) */ climate?: {grass: (x: number, z: number) => boolean, wet: Outline}): Meadow {
    const n = Math.round(size) + 1, half = size / 2, h = new Float32Array(n * n), raw = new Uint8Array(n * n * 4), data = new Uint8Array(n * n * 4), grown = new Uint8Array(n * n), wood = new Float32Array(n * n), edge = new Float32Array(n * n)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = height(i - half, j - half)
    const NEAR = 7, WIDE = 24, about = mean(h, n, n, NEAR), wide = mean(h, n, n, WIDE)
    const all: Dots = [0, 0, n - 1, n - 1]
    const near = ([x, z, r]: Tree, more: number, [i0, j0, i1, j1]: Dots, f: (k: number, x: number, z: number) => void) => { for (let j = Math.max(j0, Math.floor(z - r - more + half)); j <= Math.min(j1, Math.ceil(z + r + more + half)); j++) for (let i = Math.max(i0, Math.floor(x - r - more + half)); i <= Math.min(i1, Math.ceil(x + r + more + half)); i++) f(j * n + i, i - half, j - half) }
    // (each garden and each quiet place on the dots about it: the same as asking every dot for all of them)
    const loves = new Float32Array(n * n), quiets = new Uint8Array(n * n)
    for (const [gx, gz, r] of gardens) near([gx, gz, r], 1, all, (k, x, z) => { loves[k] = Math.max(loves[k], 1 - Math.hypot(x - gx, z - gz) / r) })
    for (const [gx, gz, r] of calm) near([gx, gz, r], 1, all, (k, x, z) => { if (Math.hypot(x - gx, z - gz) < r) quiets[k] = 1 })
    const drift = spots(19, 40, 0.30 + 0.75 * like.flowers, [3.5, 13]), bald = spots(17, 60, 0.12 + 0.75 * like.bare, [1.6, 5.5]), high = spots(11, 80, 0.15 + 0.8 * like.long, [2, 7])
    /** (a row at a time: whoever has no time for all of it goes on later) */
    const make = function* (part: Dots, stand: Tree[]): Generator<void, void> {
        const [i0, j0, i1, j1] = part
        for (let j = j0; j <= j1; j++) { wood.fill(0, j * n + i0, j * n + i1 + 1); edge.fill(0, j * n + i0, j * n + i1 + 1) }
        for (const t of stand) near(t, 4, part, (k, x, z) => { const d = Math.hypot(x - t[0], z - t[1]); wood[k] = Math.max(wood[k], 1 - smooth(t[2] * 0.6, t[2] + 4, d)); edge[k] = Math.max(edge[k], 0.8 * (1 - smooth(0.5, 1.7, d))) })
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
            const k = j * n + i, x = i - half, z = j - half
            if (climate && !climate.grass(x, z)) { raw[k * 4] = 110; raw[k * 4 + 3] = 255 * USUAL; if (i === i1) yield; continue }
            // wet: where water would gather; and large slow changes, bent, that no slope explains
            const hollow = (about[k] - h[k]) * 0.9 + (wide[k] - h[k]) * 0.16, bx = x + 26 * noise(x / 47, z / 47, 1), bz = z + 26 * noise(x / 47, z / 47, 2)
            let lush = 0.5 + hollow * 0.9 + 0.75 * (noise(bx / 58, bz / 58, 3) - 0.5) + 0.5 * (noise(bx / 21, bz / 21, 4) - 0.5) + 0.16 * (noise(x / 6, z / 6, 5) - 0.5) + 0.35 * wood[k] + (climate ? 1.1 * (climate.wet(x, z) - 0.5) : 0)
            lush = 0.5 + (Math.min(1, Math.max(0, lush)) - 0.5) * like.tones
            const [f, which] = drift(x, z), [b] = bald(x, z), [t] = high(x, z), open = 1 - wood[k]
            const flowers = Math.max(smooth(0.02, 0.6, f) * (0.35 + 0.65 * noise(x / 2.7, z / 2.7, 11)), 0.11 * like.flowers * smooth(0.5, 0.75, noise(x / 17, z / 17, 13))) * open, bare = smooth(0.05, 0.4, b) * (1 - smooth(0.55, 0.8, lush)) * (1 - edge[k])
            const loved = loves[k], quiet = quiets[k] > 0
            const tall = Math.max(edge[k] * (0.45 + 0.75 * noise(x / 3, z / 3, 12)), smooth(0.05, 0.6, t) * (0.55 + 0.5 * lush) * open)
            raw[k * 4] = lush * 255
            // (a garden's are of many kinds, side by side)
            const many = loved > 0 ? smooth(0, 0.45, loved) * (0.45 + 0.55 * noise(x / 1.6, z / 1.6, 21)) * open : 0, kind = many > flowers ? hash(Math.floor(x / 2), Math.floor(z / 2), 22) : which
            raw[k * 4 + 1] = Math.max(flowers, many) * 255
            raw[k * 4 + 2] = (Math.floor(kind * FLOWERS.length) + 0.5) / FLOWERS.length * 255
            raw[k * 4 + 3] = 255 * (bare > 0.02 && !quiet ? USUAL * (1 - bare) : USUAL + (1 - USUAL) * Math.min(1, tall))
            if (i === i1) yield
        }
        // (a drift's kind reaches past its edge: so no other kind shows between two; that of the dots just outside too)
        for (let j = Math.max(0, j0 - 1); j <= Math.min(n - 1, j1 + 1); j++) for (let i = Math.max(0, i0 - 1); i <= Math.min(n - 1, i1 + 1); i++) {
            const k = j * n + i
            data.set(raw.subarray(k * 4, k * 4 + 4), k * 4)
            grown[k] = raw[k * 4 + 3]
            if (raw[k * 4 + 1] > 6 || !i || !j || i === n - 1 || j === n - 1) continue
            let best = 0
            for (const o of [k - 1, k + 1, k - n, k + n, k - n - 1, k - n + 1, k + n - 1, k + n + 1]) if (raw[o * 4 + 1] > best) { best = raw[o * 4 + 1]; data[k * 4 + 2] = raw[o * 4 + 2] }
        }
    }
    let stand = trees
    drain(make(all, stand))
    const going = function* (now: Tree[], lifted?: Dots | null): Generator<void, Dots | null> {
        const key = (t: Tree) => t.join(), was = new Set(stand.map(key)), is = new Set(now.map(key)), other = [...stand.filter(t => !is.has(key(t))), ...now.filter(t => !was.has(key(t)))]
        stand = now
        if (!other.length && !lifted) return null
        const c = (v: number) => Math.min(n - 1, Math.max(0, v)), more = ([a, b, d, e]: Dots, by: number): Dots => [c(a - by), c(b - by), c(d + by), c(e + by)]
        let part: Dots = [n, n, 0, 0]
        if (lifted) {
            // (a mean reaches twice its dots; it is right in a window where it has as much again to go by)
            part = more(lifted, WIDE * 2)
            const [i0, j0, i1, j1] = more(part, WIDE * 2), w = i1 - i0 + 1, d = j1 - j0 + 1, of = new Float32Array(w * d)
            for (let j = lifted[1]; j <= lifted[3]; j++) for (let i = lifted[0]; i <= lifted[2]; i++) h[j * n + i] = height(i - half, j - half)
            for (let j = 0; j < d; j++) of.set(h.subarray((j + j0) * n + i0, (j + j0) * n + i1 + 1), j * w)
            yield
            for (const [to, r] of [[about, NEAR], [wide, WIDE]] as const) { yield; const m = mean(of, w, d, r); for (let j = part[1]; j <= part[3]; j++) for (let i = part[0]; i <= part[2]; i++) to[j * n + i] = m[(j - j0) * w + i - i0] }
        }
        for (const [x, z, r] of other) { part[0] = Math.min(part[0], c(Math.floor(x - r - 4 + half))); part[1] = Math.min(part[1], c(Math.floor(z - r - 4 + half))); part[2] = Math.max(part[2], c(Math.ceil(x + r + 4 + half))); part[3] = Math.max(part[3], c(Math.ceil(z + r + 4 + half))) }
        yield* make(part, now)
        return more(part, 1)
    }
    return {data, n, size, wood, grown, going, again: (now, lifted) => drain(going(now, lifted))}
}
/** What stands on it now: long grass against it, where nobody mows (`part`: only there is anything other than before) */
export function edged(m: Meadow, stood: {of: Outline, about: [number, number, number]}[], [a0, b0, a1, b1]: Dots = [0, 0, m.n - 1, m.n - 1]) {
    const {data, n, grown} = m, half = m.size / 2
    for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) data[(j * n + i) * 4 + 3] = grown[j * n + i]
    for (const {of, about: [x0, z0, r]} of stood) for (let j = Math.max(b0, Math.floor(z0 - r - 2 + half)); j <= Math.min(b1, Math.ceil(z0 + r + 2 + half)); j++) for (let i = Math.max(a0, Math.floor(x0 - r - 2 + half)); i <= Math.min(a1, Math.ceil(x0 + r + 2 + half)); i++) {
        const x = i - half, z = j - half, d = -of(x, z), k = (j * n + i) * 4 + 3, much = d > -0.6 ? (1 - smooth(0.5, 1.9, d)) * (0.35 + 0.85 * noise(x / 2.6, z / 2.6, 12)) : 0
        if (much > 0) data[k] = Math.max(data[k], 255 * (USUAL + (1 - USUAL) * Math.min(1, much)))
    }
}
export function meadowTexture({data, n}: {data: Uint8Array, n: number}): DataTexture {
    const t = new DataTexture(data as Uint8Array<ArrayBuffer>, n, n, RGBAFormat, UnsignedByteType)
    t.minFilter = t.magFilter = LinearFilter
    // (past the map's edge the meadow goes on, turned back: its last row was drawn out into streaks)
    t.wrapS = t.wrapT = MirroredRepeatWrapping
    t.needsUpdate = true
    return t
}
/** a meadow without any of it: as grass was */
export const PLAIN = () => meadowTexture({data: new Uint8Array([128, 0, 0, 85]), n: 1})

/** in GLSL: what it is at a place; what of the grass is gone there; how lush and long grass is coloured */
export const MEADOW_GLSL = /* glsl */`
uniform sampler2D meadowMap; uniform vec3 meadowSize; // metres a side, dots a side, how strong its tones are
vec4 meadowAt(vec2 p) { return texture2D(meadowMap, ((p / meadowSize.x + 0.5) * (meadowSize.y - 1.0) + 0.5) / meadowSize.y); }
float meadowBare(vec4 m) { return 1.0 - smoothstep(0.0, 0.30, m.a); }
float meadowLong(vec4 m) { return smoothstep(0.36, 1.0, m.a); }
/* dry and pale … deep and cool */
vec3 meadowTone(float lush, float tall) {
    float dry = 1.0 - smoothstep(0.10, 0.48, lush), wet = smoothstep(0.52, 0.92, lush);
    vec3 c = mix(vec3(1.0), vec3(1.42, 1.13, 0.80), dry * meadowSize.z);
    c = mix(c, vec3(0.66, 0.90, 0.86), wet * meadowSize.z);
    return c * mix(vec3(1.0), vec3(1.16, 1.07, 0.80), tall);
}
uniform vec3 flowerFirst[${FLOWERS.length}]; uniform vec3 flowerThen[${FLOWERS.length}];
vec3 flowerColour(float kind, float pick) { int k = int(floor(kind * ${FLOWERS.length}.0)); vec3 a = flowerFirst[0], b = flowerThen[0]; for (int i = 1; i < ${FLOWERS.length}; i++) if (i == k) { a = flowerFirst[i]; b = flowerThen[i]; } return pick < 0.8 ? a : b; }
`
const colours = (k: 0 | 1) => FLOWERS.map(f => { const c = new Color(f[k]); return new Vector3(c.r, c.g, c.b) })
export const meadowUniforms = () => ({meadowMap: {value: PLAIN()}, meadowSize: {value: new Vector3(256, 1, 1)}, flowerFirst: {value: colours(0)}, flowerThen: {value: colours(1)}})

// ── the flowers themselves: a tile of places, on each a flower where the map has one
export const TILE = 4
const EACH = 210
/** the share of a tile's flowers that is drawn, by how near and how full it is */
const PARTS = [1, 0.6, 0.35, 0.2, 0.1]
type Put = (dx: number, y: number, dz: number, what: number, up?: [number, number]) => void
/** the head of one close by: petals that are round at their ends, rise from the heart and bend down again, and the heart itself, a low dome.
 * (What each corner is: 1 a petal, up to 2 the nearer it is to the heart, 3 the heart, up to 4 its top) */
function bloom(put: Put, high: number, r: number, turn: number, petals: number) {
    const each = Math.PI * 2 / petals, wide = petals > 6 ? 0.42 : 0.56, LINE: [far: number, half: number, up: number, what: number, tilt: number][] = [[0.14, 0.3, 0, 1.6, -0.5], [0.52, 0.86, 0.16, 1.12, -0.25], [0.82, 0.9, 0.2, 1, 0.15], [1, 0.38, 0.13, 1, 0.5]]
    for (let k = 0; k < petals; k++) {
        const a = turn + k * each, c = Math.cos(a), s = Math.sin(a), long = r * (k % 2 ? 1 : 0.93), sag = k % 3 * 0.03
        const p = (n: number, side: number) => { const [far, half, up, what, tilt] = LINE[n], w = half * wide * each * 0.5 * r * (petals > 6 ? 2.1 : 1.5) * side, y = high + r * (up - sag * far + (k % 2) * 0.05); put(c * far * long - s * w, y, s * far * long + c * w, what, [c * tilt - s * side * 0.25, s * tilt + c * side * 0.25]) }
        for (let n = 0; n < LINE.length - 1; n++) { p(n, -1); p(n, 1); p(n + 1, 1); p(n, -1); p(n + 1, 1); p(n + 1, -1) }
    }
    const h = r * (petals > 6 ? 0.27 : 0.2), rim = (k: number): Parameters<Put> => { const a = k / 7 * Math.PI * 2; return [Math.cos(a) * h, high + r * 0.03, Math.sin(a) * h, 3, [Math.cos(a) * 0.9, Math.sin(a) * 0.9]] }
    for (let k = 0; k < 7; k++) { put(0, high + r * 0.17, 0, 4); put(...rim(k + 1)); put(...rim(k)) }
}
/** a flower: five petals about a middle, on a stalk; `place` its foot, `petal` the corner's way from its head, how high */
function tile(seed: number, fine = false): BufferGeometry {
    const rand = random(seed), at: number[] = [], petal: number[] = [], rank: number[] = [], nn: number[] = []
    for (let i = 0; i < EACH; i++) {
        const x = rand() * TILE, z = rand() * TILE, high = 0.20 + rand() * 0.16, r = 0.075 + rand() * 0.05, turn = rand() * 6.28, lean = [rand() - 0.5, rand() - 0.5].map(v => v * 0.09), pick = rand()
        const put = (dx: number, y: number, dz: number, what: number, up: [number, number] = [0, 0]) => { at.push(x, 0, z); petal.push(lean[0] * y / high + dx, y, lean[1] * y / high + dz, what); rank.push(i / EACH, pick); { const l = Math.hypot(up[0], 1, up[1]); nn.push(up[0] / l, 1 / l, up[1] / l) } }
        put(-0.008, 0, 0, 0); put(0.008, 0, 0, 0); put(0, high, 0, 0)
        if (fine) { bloom(put, high, r, turn, i % 3 ? 9 : 5); continue }
        for (let k = 0; k < 5; k++) { const a = turn + k * 1.2566, b = a + 0.52, c = a - 0.52; put(0, high, 0, 2); put(Math.cos(b) * r, high + r * 0.25, Math.sin(b) * r, 1); put(Math.cos(c) * r, high + r * 0.25, Math.sin(c) * r, 1) }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(at, 3))
    g.setAttribute('normal', new Float32BufferAttribute(nn, 3))
    g.setAttribute('petal', new Float32BufferAttribute(petal, 4))
    g.setAttribute('rank', new Float32BufferAttribute(rank, 2))
    return g
}

/** so near (dots a metre) one sees a flower's petals; at most so many tiles of each kind */
const PETALS = 230, CLOSE = 24

export class Flowers {
    readonly root = new Object3D()
    /** by kind of tile, then by how many of its flowers */
    private _meshes: InstancedMesh[][]
    /** the most flowers a tile has at any place of it (0 … 255), by its corner */
    private _most: (x: number, z: number) => number = () => 0
    private _counts: number[][] = []
    /** those close by, by kind of tile, and how many there are */
    private _close: InstancedMesh[]
    private _near: number[] = []
    private _tiles = new Uint8Array(0)

    constructor(uniforms: Record<string, {value: any}>, /** the field's own GLSL: the land, its borders, what is worn */ share: string) {
        this.root.name = 'Flowers'
        const m = new PhysicalMaterial({roughness: 1})
        m.name = 'Field flowers'
        m.userData.disposeOnIdle = false
        m.userData.renderToGBuffer = false
        ;(m as unknown as IMaterial).registerMaterialExtensions([{
            extraUniforms: uniforms, computeCacheKey: 'field-flowers-4', isCompatible: () => true,
            parsVertexSnippet: share + 'attribute vec4 petal; attribute vec2 rank; varying vec3 vFlower;',
            parsFragmentSnippet: 'varying vec3 vFlower;',
            shaderExtender: (s: {vertexShader: string, fragmentShader: string}) => {
                s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', /* glsl */`#include <begin_vertex>
{
    vec3 at = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
    vec4 land = landAll(at.xz), mead = meadowAt(at.xz), state = stateAt(at.xz);
    float far = distance(at, cameraPosition), px = grassPixels / max(1.0, far);
    // fewer and larger from far off: a drift stays a drift
    float few = clamp(px / 40.0, 0.12, 1.0), stands = smoothstep(0.0, 0.06, mead.g * few - rank.x) * smoothstep(5.0, 9.0, px);
    stands *= landGrown(at.xz, land.ba, land.y) * (1.0 - landWorn(at.xz, state)) * (1.0 - landBed(state)) * (1.0 - yearSnow(at.xz)) * (1.0 - step(0.47, cropAt(at.xz).r)) * (1.0 - labYear.x);
    vec2 beside = texture2D(borderMap, (at.xz - borderFrom) / borderSize).rg;
    // (none on sand, nor where something stands)
    stands *= (1.0 - smoothstep(0.3, 0.7, beside.g)) * (1.0 - smoothstep(-0.5, 0.2, beside.r));
    if (landHeld.x > 0.0) { vec2 h = abs(at.xz - landHold.xy) - landHold.zw; stands *= 1.0 - landHeld.x * (1.0 - smoothstep(-0.6, 0.3, max(h.x, h.y))); }
    float big = min(2.6, 1.0 / sqrt(few)) * stands;
    vec2 go = labAir.y * 0.3 * petal.y * vec2(0.8, 0.6) * yearGust(at.xz, labAir.x);
    vec3 off = vec3(petal.x * big + go.x, petal.y * (0.85 + 0.5 * meadowLong(mead)) * stands * mix(1.0, big, 0.3), petal.z * big + go.y);
    transformed = position + vec3((vec3(off.x, 0.0, off.z) * mat3(instanceMatrix)).x, land.x + off.y, (vec3(off.x, 0.0, off.z) * mat3(instanceMatrix)).z);
    vec3 one = flowerColour(mead.b, rank.y);
    vFlower = petal.w < 0.5 ? vec3(0.09, 0.22, 0.05) : petal.w > 2.5 ? mix(vec3(0.80, 0.36, 0.02), vec3(1.0, 0.72, 0.10), petal.w - 3.0) : mix(one * (0.86 + 0.2 * fract(rank.x * 77.0)), mix(one, vec3(0.95, 0.60, 0.05), 0.75), petal.w - 1.0);
}`)
                s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vFlower;')
            },
        } as MaterialExtension])
        dressMaterial(m as unknown as IMaterial, {kind: KIND.plain})
        const mesh = (g: BufferGeometry, name: string, most: number) => {
            const o = new InstancedMesh(g, m, most)
            o.name = name
            o.count = 0
            o.castShadow = false
            o.receiveShadow = true
            o.frustumCulled = false
            o.userData.__keepShadowDef = true
            o.userData.userSelectable = false
            this.root.add(o)
            return o
        }
        this._meshes = [0, 1, 2].map(k => {
            const whole = tile(301 + k), each = whole.attributes.position.count / EACH
            return PARTS.map((part, i) => {
                const g = i ? new BufferGeometry() : whole
                if (i) for (const [n, a] of Object.entries(whole.attributes)) g.setAttribute(n, a)
                g.setDrawRange(0, Math.ceil(EACH * part) * each)
                return mesh(g, `Flowers ${k} ${part}`, 500)
            })
        })
        // (the same flowers in the same places)
        this._close = [0, 1, 2].map(k => mesh(tile(301 + k, true), `Flowers ${k} close`, CLOSE))
    }
    /** another meadow: where any stand */
    set(map: {data: Uint8Array, n: number}, size: number, /** only there it is other */ [i0, j0, i1, j1]: Dots = [0, 0, map.n - 1, map.n - 1]) {
        const {data, n} = map, half = size / 2, side = Math.ceil(size / TILE), whole = this._tiles.length !== side * side || i1 - i0 === n - 1 && j1 - j0 === n - 1, most = whole ? this._tiles = new Uint8Array(side * side) : this._tiles, on = (v: number) => Math.min(side - 1, Math.max(0, v))
        if (!whole) {
            for (let b = on(Math.floor(j0 / TILE) - 1); b <= on(Math.floor(j1 / TILE)); b++) for (let a = on(Math.floor(i0 / TILE) - 1); a <= on(Math.floor(i1 / TILE)); a++) {
                let m = 0
                for (let j = b * TILE; j <= Math.min(n - 1, (b + 1) * TILE); j++) for (let i = a * TILE; i <= Math.min(n - 1, (a + 1) * TILE); i++) m = Math.max(m, data[(j * n + i) * 4 + 1])
                most[b * side + a] = m
            }
            return
        }
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (const [a, b] of [[i, j], [i - 1, j], [i, j - 1], [i - 1, j - 1]]) { const c = Math.floor(b / TILE) * side + Math.floor(a / TILE); if (a >= 0 && b >= 0 && c < most.length) most[c] = Math.max(most[c], data[(j * n + i) * 4 + 1]) }
        this._most = (x, z) => most[Math.floor((z + half) / TILE + 0.001) * side + Math.floor((x + half) / TILE + 0.001)] ?? 0
    }
    begin() { this._counts = this._meshes.map(l => l.map(() => 0)); this._near = this._close.map(() => 0) }
    /** a tile in sight, by its corner; `metre`: pixels one has there */
    tile(x: number, z: number, tx: number, tz: number, metre: number) {
        const most = this._most(x, z)
        if (metre < 5 || most < 12) return
        const need = Math.min(1, Math.max(0.12, metre / 40)) * most / 255
        let l = 0
        while (l < PARTS.length - 1 && PARTS[l + 1] >= need) l++
        const h = Math.abs((tx * 19349663) ^ (tz * 73856093)), k = h % 3, close = metre > PETALS && this._near[k] < CLOSE, i = close ? this._near[k] : this._counts[k][l], mesh = close ? this._close[k] : this._meshes[k][l]
        if (i >= mesh.instanceMatrix.count) return
        const turn = new Quaternion().setFromAxisAngle(UP, (h >> 4) % 4 * Math.PI / 2)
        mesh.setMatrixAt(i, new Matrix4().compose(new Vector3(-TILE / 2, 0, -TILE / 2).applyQuaternion(turn).add(new Vector3(x + TILE / 2, 0, z + TILE / 2)), turn, ONE))
        if (close) this._near[k]++; else this._counts[k][l]++
    }
    end() { this._close.forEach((m, k) => { m.count = this._near[k]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true }); this._meshes.forEach((l, k) => l.forEach((m, i) => { m.count = this._counts[k][i]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true })) }
    get triangles() { return this._meshes.flat().reduce((s, m) => s + m.count * m.geometry.drawRange.count / 3, 0) }
}
const UP = new Vector3(0, 1, 0), ONE = new Vector3(1, 1, 1)
