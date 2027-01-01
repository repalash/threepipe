import {fording, type River} from '../play/big.js'
import {BufferGeometry, Color, Float32BufferAttribute, type IMaterial, InstancedBufferAttribute, InstancedMesh, type MaterialExtension, Matrix4, Mesh, Object3D, PhysicalMaterial, Quaternion, Vector3} from 'threepipe'
import {random} from '../looklab/plants.js'
import {dressMaterial, KIND} from '../looklab/style.js'
import {type Pond, sheet, shore} from './pond.js'
import {block} from './block.js'
import {dryTuft, FEWER, SEEN} from './dry.js'
import type {Kind, Layer, Many, One} from './many.js'
import {SWAYS} from '../looklab/stuff.js'
import {Land} from './land.js'
import {type GroundState, REACH} from './state.js'

// A stream: a line someone drew, and all that follows from it. It digs its bed, and never runs up: where the land rises it digs
// deeper. Water runs in from its head, and wherever it has got to, the earth is wet, then its banks turn green outwards:
// grass, reeds, bushes. Stones lie in it, and the water breaks at them.

/** metres a second the water comes, and flows */
export const RUNS = 5.5

export interface Course {
    /** every half metre: x, z, the water's level, the way it goes (x, z) */
    points: {x: number, z: number, level: number, dx: number, dz: number}[]
    wide: number
    deep: number
    long: number
    /** a river: how wide it is at its head, as a share; how shallow it is at each of its points (0 … 1: a ford) */
    head?: number
    shallow?: Float32Array
    tidal?: boolean
    /** it comes over the edge of the land: as wide there as further on, not a spring */
    over?: boolean
}
const STEP = 0.5

/** Without its loops: where a line comes near to where it was before, the water goes straight on. What is left of it */
function straight(all: [number, number][], near: number): [number, number][] {
    let cut = false
    const out: [number, number][] = [], cells = new Map<string, number[]>(), key = (x: number, z: number) => Math.floor(x / near) + ',' + Math.floor(z / near)
    for (const [x, z] of all) {
        let met = -1
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const k of cells.get(key(x + a * near, z + b * near)) ?? []) if (k < out.length && (met < 0 || k < met) && (out.length - k) * STEP > near * 2.6 && out[k] && Math.hypot(out[k][0] - x, out[k][1] - z) < near) met = k
        if (met >= 0) { out.length = met + 1; cut = true }
        const k = out.push([x, z]) - 1, c = key(x, z), l = cells.get(c)
        if (l) l.push(k); else cells.set(c, [k])
    }
    // (where it was cut it turns too sharply)
    if (cut) for (let turn = 0; turn < 6; turn++) for (let k = 2; k < out.length - 2; k++) out[k] = [(out[k - 2][0] + out[k - 1][0] + out[k][0] * 2 + out[k + 1][0] + out[k + 2][0]) / 6, (out[k - 2][1] + out[k - 1][1] + out[k][1] * 2 + out[k + 1][1] + out[k + 2][1]) / 6]
    return out
}

/** The course of a line drawn on a land: its corners rounded, from its higher end to its lower, its level never rising. `water`:
 * how high water stands at a place already: it ends where it runs into that, and does not run over itself */
export function course(at: number[], wide: number, height: (x: number, z: number) => number, water?: (x: number, z: number) => number | null): Course | null {
    let p: [number, number][] = []
    for (let k = 0; k < at.length; k += 2) if (!p.length || Math.hypot(at[k] - p[p.length - 1][0], at[k + 1] - p[p.length - 1][1]) > 0.8) p.push([at[k], at[k + 1]])
    if (p.length < 3) return null
    const rounder = (q: [number, number][]) => q.flatMap((a, k): [number, number][] => {
        const b = q[k + 1]
        return !b ? [a] : k === 0 ? [a, [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]] : [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]]
    })
    for (let turn = 0; turn < 4; turn++) p = rounder(p)
    let out: [number, number][] = [p[0]]
    let [x, z] = p[0]
    for (const [a, b] of p) for (let d = Math.hypot(a - x, b - z); d >= STEP; d = Math.hypot(a - x, b - z)) { x += (a - x) / d * STEP; z += (b - z) / d * STEP; out.push([x, z]) }
    if (out.length < 6) return null
    if (water) out = straight(out, wide * 1.15)
    if (out.length < 6) return null
    // (one that starts in water runs out of that; one that ends in it, into it)
    const wets = water ? out.map(q => water(...q)) : [], first = wets[0] ?? null, last = wets[wets.length - 1] ?? null
    if (first === null && (last !== null ? height(...out[0]) < last : height(...out[out.length - 1]) > height(...out[0]) + 0.3)) { out.reverse(); wets.reverse() }
    if (water) {
        const dry = wets.findIndex(v => v === null), from = Math.max(0, dry - 3), to = wets.findIndex((v, k) => k > dry && v !== null)
        if (dry < 0) return null
        out = out.slice(from, to < 0 ? undefined : to + 3)
        wets.splice(0, from)
        if (out.length < 6) return null
    }
    const deep = Math.min(2.2, 0.34 + wide * 0.23), under = 0.16, points = out.map(([a, b], k) => {
        const [c, d] = out[Math.max(0, k - 2)], [e, f] = out[Math.min(out.length - 1, k + 2)], l = Math.hypot(e - c, f - d) || 1
        return {x: a, z: b, level: 0, dx: (e - c) / l, dz: (f - d) / l}
    })
    // the lowest ground across it so far down is where its water stands
    let level = Infinity
    for (const [k, q] of points.entries()) { const there = wets[k] ?? null; if (there !== null) level = Math.min(level, there); else for (const s of [-0.5, 0, 0.5]) level = Math.min(level, height(q.x - q.dz * wide * s, q.z + q.dx * wide * s) - under); q.level = level }
    // (and it goes down evenly, not in steps)
    for (let turn = 0; turn < 3; turn++) for (let k = points.length - 2; k > 0; k--) points[k].level = Math.min(points[k].level, (points[k - 1].level + points[k].level + points[k + 1].level) / 3 + 0.004)
    for (let k = 1; k < points.length; k++) points[k].level = Math.min(points[k].level, points[k - 1].level)
    return {points, wide, deep, long: (points.length - 1) * STEP}
}

/** One level over a whole tidal bed. The sea covers its forks without overlapping ribbons. */
export function riverCourse(r: River, height: (x: number, z: number) => number) {
    const c = course(r.at, r.wide[1], height)
    if (!c) return null
    c.head = r.wide[0] / r.wide[1]
    const from = Math.hypot(c.points[0].x - r.at[0], c.points[0].z - r.at[1]) < 3
    c.shallow = Float32Array.from(c.points, (_, k) => fording(r, (from ? k : c.points.length - k) / c.points.length * r.long))
    c.tidal = r.tidal
    for (const p of c.points) p.level = r.tidal ? 0 : Math.max(p.level, 0.02)
    return c
}

const width = (c: Course, k: number) => c.tidal ?
    c.wide :
    c.wide * (0.84 + 0.12 * Math.sin(k * 0.11 + 1) + 0.09 * Math.sin(k * 0.27)) * (c.over ? 1 : Math.min(1, 0.35 + k * 0.05)) * (c.head === undefined ? 1 : c.head + (1 - c.head) * k / c.points.length)

export interface Rock {x: number, z: number, size: number, high: number, turn: number, tone: number, y: number}
/** its stones: a few places with some together */
export function rocks(c: Course, seed = 9): Rock[] {
    const r = random(seed + Math.round(c.points[0].x * 7)), out: Rock[] = [], much = Math.round(c.long / 4.5)
    for (let k = 0; k < much; k++) {
        const at = Math.floor(6 + r() * (c.points.length - 12)), n = 1 + Math.floor(r() * 4), side = r() < 0.5 ? -1 : 1
        for (let j = 0; j < n; j++) {
            const i = Math.min(c.points.length - 1, Math.max(0, at + Math.round((r() - 0.5) * 7))), q = c.points[i], w = width(c, i) / 2, off = side * w * (0.25 + r() * 0.95), size = (0.3 + r() * r() * 0.75) * Math.min(1, 0.45 + c.wide * 0.18)
            out.push({x: q.x - q.dz * off, z: q.z + q.dx * off, size, high: 0.8 + r() * 0.5, turn: r() * 6.28, tone: r(), y: q.level - size * 0.10 - r() * 0.05})
        }
    }
    return out
}

/** Digs it into the land and says so in the ground's state. The samples it changed */
export function carve(c: Course, state: GroundState, stones: Rock[]): [number, number, number, number] {
    const {land, n, data} = state, half = land.like.size / 2, F = Land.FINE, bank = 1.5, reach = c.wide * 0.6 + REACH, xs = c.points.map(p => p.x), zs = c.points.map(p => p.z)
    const rect = state.rect(Math.min(...xs) - reach, Math.min(...zs) - reach, Math.max(...xs) + reach, Math.max(...zs) + reach)
    // the nearest of its points for every sample about it: how far from the bank, and which
    const w = rect[2] - rect[0] + 1, h = rect[3] - rect[1] + 1, far = new Float32Array(w * h).fill(99), which = new Int32Array(w * h).fill(-1), R = Math.ceil(reach * F)
    c.points.forEach((p, k) => {
        const ci = Math.round((p.x + half) * F) - rect[0], cj = Math.round((p.z + half) * F) - rect[1], wide = width(c, k) / 2
        for (let j = Math.max(0, cj - R); j <= Math.min(h - 1, cj + R); j++) for (let i = Math.max(0, ci - R); i <= Math.min(w - 1, ci + R); i++) {
            const dx = (i + rect[0]) / F - half - p.x, dz = (j + rect[1]) / F - half - p.z
            // (across from its line, so that the half metres between points leave no scallops)
            const on = dx * p.dx + dz * p.dz, d = Math.hypot(dx - p.dx * Math.max(-0.3, Math.min(0.3, on)), dz - p.dz * Math.max(-0.3, Math.min(0.3, on))) - wide
            if (d < far[j * w + i]) { far[j * w + i] = d; which[j * w + i] = k }
        }
    })
    // (evened out a little: a shore is one line, not a row of the half metres it was reckoned by)
    for (let turn = 0; turn < 3; turn++) { const was = far.slice(); for (let j = 1; j + 1 < h; j++) for (let i = 1; i + 1 < w; i++) { const o = j * w + i; if (was[o] < 2) far[o] = (was[o] * 4 + (was[o - 1] + was[o + 1] + was[o - w] + was[o + w]) * 2 + was[o - w - 1] + was[o - w + 1] + was[o + w - 1] + was[o + w + 1]) / 16 } }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const o = j * w + i, k = which[o], d = far[o]
        if (k < 0 || d > REACH) continue
        const q = c.points[k], at = (j + rect[1]) * n + i + rect[0], was = land.samples[at * 2], wide = width(c, k) / 2
        // (a river's mouth: the sea has it)
        if (c.head !== undefined && was < 0.05) continue
        if (d < 0) land.samples[at * 2] = Math.min(was, q.level - c.deep * (1 - 0.82 * (c.shallow?.[k] ?? 0)) * Math.min(1, (-d / Math.max(0.6, wide * 0.8))) ** 0.7)
        else if (d < bank) { const t = d / bank, s = t * t * (3 - 2 * t); land.samples[at * 2] = Math.max(q.level + 0.05 * Math.min(1, d * 4), (q.level + 0.05) * (1 - s) + was * s) }
        if (d < 1) state.level(at, q.level)
        const near = Math.round(255 * (1 - Math.max(0, d) / REACH))
        if (near > data[at * 4]) { data[at * 4] = near; data[at * 4 + 1] = Math.max(1, Math.round(255 * k / c.points.length)) }
    }
    for (const s of stones) state.rock(s.x, s.z, s.size * 0.42)
    state.map.needsUpdate = state.levels.needsUpdate = true
    return rect
}

export const streamUniforms = () => ({streamTime: {value: 0}, /** seconds since the newest began to run, and how long it needs for its whole length */ streamAge: {value: 999}, streamRun: {value: 1}})
export type StreamUniforms = ReturnType<typeof streamUniforms>

/** in GLSL: `state(p)`: near, along, worn, rock; `arrived(s)`: seconds since the water got there */
export const STATE = /* glsl */`
uniform sampler2D stateMap; uniform float streamTime, streamAge, streamRun;
vec4 stateAt(vec2 p) { return texture2D(stateMap, (p - borderFrom) / borderSize); }
float streamSince(vec4 s) { return s.g < 0.002 ? 999.0 : streamAge - s.g * streamRun; }
`

/** the water: a ribbon at its level, a little wider than its bed; where the ground is higher none is seen */
function ribbon(c: Course): BufferGeometry {
    const rows = [-1, -0.6, -0.2, 0.2, 0.6, 1], p: number[] = [], s: number[] = [], f: number[] = [], nn: number[] = [], idx: number[] = []
    // (its two ends go on as far as its bed does)
    const first = c.points[0], last = c.points[c.points.length - 1], more = Math.ceil((c.wide / 2 + 1) / STEP), on = (q: typeof first, by: number) => ({...q, x: q.x + q.dx * by, z: q.z + q.dz * by})
    const all = [...Array.from({length: more}, (_, k) => on(first, (k - more) * STEP)), ...c.points, ...Array.from({length: more}, (_, k) => on(last, (k + 1) * STEP))]
    all.forEach((q, at) => {
        const k = Math.min(c.points.length - 1, Math.max(0, at - more)), w = width(c, k) / 2 + 0.7, next = c.points[Math.min(c.points.length - 1, k + 4)], fall = Math.max(0, q.level - next.level) / 2
        for (const r of rows) { p.push(q.x - q.dz * w * r, q.level, q.z + q.dx * w * r); s.push((at - more) * STEP, r * w, Math.min(1, fall * 5), k / c.points.length); f.push(q.dx, q.dz); nn.push(0, 1, 0) }
        if (at) for (let r = 0; r + 1 < rows.length; r++) { const a = (at - 1) * rows.length + r, b = a + rows.length; idx.push(a, a + 1, b, b, a + 1, b + 1) }
    })
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new Float32BufferAttribute(nn, 3))
    g.setAttribute('stream', new Float32BufferAttribute(s, 4))
    g.setAttribute('flow', new Float32BufferAttribute(f, 2))
    g.setIndex(idx)
    return g
}

const FLOWS = /* glsl */`#include <color_fragment>
{
    vec3 place = cameraPosition - vViewPosition * mat3(viewMatrix);
    float since = streamFresh > 0.5 ? streamAge - vStream.w * streamRun : 999.0;
    labDepth = place.y - texture2D(waterBed, (place.xz - waterFrom) / waterSize).r;
    // (it creeps in: thin and torn at its front)
    float torn = labNoise(vec2(vStream.x * 1.1, vStream.y * 2.2));
    if (labDepth < 0.0 || since < 0.9 * torn - 0.3 * labDepth) discard;
    // (what stands is hardly stirred)
    float runs = min(1.0, length(vFlow)); vec2 way = vFlow / max(0.001, length(vFlow));
    float t = streamTime * mix(0.25, 1.0, smoothstep(0.2, 0.9, runs)), s = vStream.x, a = vStream.y;
    labFlow = vec4(s, a, t, 0.35 + 0.65 * vStream.z);
    // where it meets a stone: a bright line about it, and a wake down the stream
    vec2 px = place.xz;
    float rock = stateAt(px).a, wake = runs * max(stateAt(px - way * 0.45).a * 0.9, max(stateAt(px - way * 0.95).a * 0.7, stateAt(px - way * 1.6).a * 0.5));
    float strands = 1.0 - smoothstep(0.05, 0.16, abs(labNoise(vec2(s * 0.9 - t * 1.7, a * 3.4 + 0.8 * labNoise(vec2(s * 0.7 - t, a)))) - 0.5));
    float foam = smoothstep(0.80, 0.92, rock + 0.10 * (labNoise(px * 9.0 + vec2(t, -t)) - 0.5)) * (0.55 + 0.45 * strands);
    foam = max(foam, smoothstep(0.35, 0.75, wake) * strands * 0.75);
    // its edge: a thin line that comes and goes; white where it falls; white at its front while it runs in
    foam = max(foam, (1.0 - smoothstep(0.015, 0.05, labDepth)) * smoothstep(0.35, 0.6, labNoise(vec2(s * 0.8 - t * 0.5, 3.0))) * 0.8);
    // (a few long threads of it drift along anywhere)
    foam = max(foam, 0.55 * runs * strands * smoothstep(0.60, 0.78, labNoise(vec2(s * 0.16 - t * 0.55, a * 0.8 + 30.0))));
    foam = max(foam, vStream.z * strands * smoothstep(0.45, 0.7, labNoise(vec2(s * 0.45 - t * 0.9, a * 1.2))) * 0.9);
    foam = max(foam, (1.0 - smoothstep(0.1, 1.1, since)) * (0.4 + 0.6 * strands));
    labFoam = clamp(foam, 0.0, 1.0);
    labWet = 0.9 * (1.0 - smoothstep(0.0, max(0.01, waterClear * 1.3), labDepth));
    labSandy = waterSand * vec3(0.55, 0.52, 0.48);
    labWaterDeep = waterDeep;
    labWaterPale = waterPale;
    float fine = 1.0 - smoothstep(0.03, 0.16, fwidth(px.x) + fwidth(px.y));
    vec2 slope = labSlopes(vec2(a * 1.6, s * 1.1), t * (1.1 + vStream.z), fine) * (0.85 + 0.6 * vStream.z) * smoothstep(-0.03, 0.4, labDepth);
    vec2 tilt = (way * slope.y + vec2(-way.y, way.x) * slope.x) * mix(0.45, 1.0, runs);
    labWave = vec3(-tilt.x, 1.0, -tilt.y);
    labClearWater = 1.0;
}`

type Uniforms = Record<string, {value: unknown}>
export class Streams {
    readonly root = new Object3D()
    readonly courses: Course[] = []
    private _water?: PhysicalMaterial
    private _old?: PhysicalMaterial
    private _stone = make('Stream stone', KIND.rock)
    private _plants: PhysicalMaterial[] = []
    private _far = new Map<BufferGeometry, BufferGeometry>()
    private _shapes = {stone: Array.from({length: 4}, (_, k) => block(241 + k * 5)), reed: Array.from({length: 3}, (_, k) => reed(3 + k)), herb: Array.from({length: 3}, (_, k) => dryTuft(60 + k * 3, 46))}

    private _layer: Layer
    /** what has grown stands with all else there is many of (many.ts): by which square of which stream */
    private _told = new Map<string, {ones: One[], grows: boolean}>()
    private _n = 0
    constructor(private _water_: Uniforms, private _state: Uniforms, readonly uniforms: StreamUniforms, private _many: Many) {
        this.root.name = 'Streams'
        this._layer = _many.layer('Streams')
        // (from far off a clump has fewer, wider blades)
        this._shapes.reed.forEach((g, k) => this._far.set(g, reed(3 + k, 6, 3.2, 1)))
        this._shapes.herb.forEach((g, k) => this._far.set(g, dryTuft(60 + k * 3, 11, 3.4, 1)))
    }
    get any() { return this.root.children.length > 0 || this._told.size > 0 }
    private _kinds = new Map<BufferGeometry, Kind>()
    private _kind(geometry: BufferGeometry, material: PhysicalMaterial, far?: BufferGeometry) {
        let k = this._kinds.get(geometry)
        if (!k) this._kinds.set(geometry, k = this._many.kind([[{geometry, material}], [{geometry: far ?? geometry, material}]], {sway: far ? SWAYS.reed : SWAYS.none})!)
        return k
    }
    private _tell(key: string, ones: One[], grows: boolean) { if (ones.length) this._told.set(key, {ones, grows}); else this._told.delete(key); this._layer.set(key, ones, [FEWER, Infinity]) }
    /** what there is of it, to be put back (`put`): all that is added later is its own */
    take() { return {children: [...this.root.children] as Mesh[], of: this.root.children.map(o => (o as Mesh).material), told: new Map(this._told), courses: [...this.courses]} }
    put(was: ReturnType<Streams['take']>) {
        const here = new Set(was.children)
        for (const o of [...this.root.children] as Mesh[]) if (!here.has(o)) { o.removeFromParent(); o.geometry.dispose() }
        was.children.forEach((o, k) => { if (o.parent) o.material = was.of[k] })
        this.courses.splice(0, Infinity, ...was.courses)
        for (const k of [...this._told.keys()]) if (!was.told.has(k) && !was.children.some(o => k === 'grown ' + o.uuid)) this._tell(k, [], false)
        for (const [k, {ones, grows}] of was.told) if (this._told.get(k)?.ones !== ones) this._tell(k, ones, grows)
    }
    /** whether any of it is there at all */
    update(on: boolean) { this._layer.on = on && !!this.root.parent }
    /** those that were only coming stand there now: with all the others */
    private _settled(m: InstancedMesh) {
        const {shape, far, grows} = m.userData as {shape: BufferGeometry, far?: BufferGeometry, grows: boolean}, at = new Matrix4(), c = new Color(), kind = this._kind(shape, m.material as PhysicalMaterial, far)
        this._tell('grown ' + m.uuid, Array.from({length: m.count}, (_, k): One => { m.getMatrixAt(k, at); m.getColorAt(k, c); return {kind, at: at.toArray(), tint: [c.r, c.g, c.b], most: Math.max(at.elements[0], at.elements[5]) * SEEN} }), grows)
        m.removeFromParent()
        m.geometry.dispose()
        m.dispose()
    }

    private _material(fresh: boolean) {
        const m = new PhysicalMaterial({color: new Color(0.03, 0.06, 0.06), roughness: 0.12, transmission: 1, thickness: 0})
        m.name = 'Stream water'
        m.userData.disposeOnIdle = false
        m.userData.renderToGBuffer = false
        ;(m as unknown as IMaterial).registerMaterialExtensions([{
            extraUniforms: {...this._water_, ...this._state, streamFresh: {value: fresh ? 1 : 0}}, isCompatible: () => true, computeCacheKey: 'field-stream-5', priority: -10,
            parsVertexSnippet: 'attribute vec4 stream; attribute vec2 flow; varying vec4 vStream; varying vec2 vFlow;',
            parsFragmentSnippet: 'varying vec4 vStream; varying vec2 vFlow; uniform float streamFresh; uniform sampler2D waterBed; uniform vec2 waterFrom; uniform float waterSize, waterClear; uniform vec3 waterDeep, waterPale, waterSand; uniform vec2 borderFrom; uniform float borderSize;' + STATE,
            shaderExtender: (s: {vertexShader: string, fragmentShader: string}) => {
                s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvStream = stream; vFlow = flow;')
                s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', FLOWS)
            },
        } as unknown as MaterialExtension])
        dressMaterial(m as unknown as IMaterial, {kind: KIND.water})
        return m
    }

    /** What grew has all come up: from now on it casts its shadow (one that is not up yet has none), and is drawn with all else that stands. True once */
    grown(): boolean {
        const u = this.uniforms, late = this.root.children.filter(o => o.userData.shape) as InstancedMesh[]
        if (!late.length || u.streamAge.value < u.streamRun.value + 7) return false
        for (const o of late) this._settled(o)
        return true
    }

    clear() { this.courses.length = 0; for (const o of [...this.root.children] as Mesh[]) { o.removeFromParent(); o.geometry.dispose() } for (const k of [...this._told.keys()]) this._tell(k, [], false) }

    private _put(fresh: boolean) {
        const m = new Matrix4(), q = new Quaternion(), UP = new Vector3(0, 1, 0)
        type Put = <T extends {x: number, z: number}>(all: T[], shapes: BufferGeometry[], material: PhysicalMaterial, each: (o: T) => {x: number, y: number, z: number, turn: number, size: number, high: number, colour: Color, born: number}) => void
        const at = (s: {x: number, y: number, z: number, turn: number, size: number, high: number}) => m.compose(new Vector3(s.x, s.y, s.z), q.setFromAxisAngle(UP, s.turn), new Vector3(s.size, s.high, s.size)), put: Put = (all, shapes, material, each) => {
            const grows = material !== this._stone
            if (!fresh || !grows) {
                // (by squares: what is not in the picture is not drawn)
                const by = new Map<string, One[]>(), n = this._n++
                all.forEach((o, i) => { const s = each(o), shape = shapes[i % shapes.length], key = `${n} ${Math.floor(o.x / 44)} ${Math.floor(o.z / 44)}`, one: One = {kind: this._kind(shape, material, this._far.get(shape)), at: at(s).toArray(), tint: [s.colour.r, s.colour.g, s.colour.b], most: Math.max(s.size, s.high) * SEEN}, l = by.get(key); if (l) l.push(one); else by.set(key, [one]) })
                for (const [key, l] of by) this._tell(key, l, grows)
                return
            }
            shapes.forEach((shape, k) => {
                const mine = all.filter((_, i) => i % shapes.length === k)
                if (!mine.length) return
                const g = shape.clone(), mesh = new InstancedMesh(g, material, mine.length), born = new Float32Array(mine.length)
                mine.forEach((o, i) => { const s = each(o); mesh.setMatrixAt(i, at(s)); mesh.setColorAt(i, s.colour); born[i] = s.born })
                g.setAttribute('born', new InstancedBufferAttribute(born, 1))
                mesh.name = 'Of the stream'
                mesh.castShadow = false
                mesh.receiveShadow = true
                Object.assign(mesh.userData, {grows, shape, far: this._far.get(shape), __keepShadowDef: true, userSelectable: false})
                this.root.add(mesh)
            })
        }
        return put
    }
    /** a pond: its sheet, a few stones, and what grows on its shore once the water has come there */
    pond(p: Pond, state: GroundState, fresh: boolean) {
        this._drown(state)
        for (const o of this.root.children as Mesh[]) if (o.name === 'Stream') o.material = this._old ??= this._material(false)
        const {land} = state, water = new Mesh(sheet(p, land), fresh ? this._water ??= this._material(true) : this._old ??= this._material(false)), run = 0.6 + p.far / RUNS
        water.name = 'Stream'
        water.receiveShadow = true
        water.castShadow = false
        water.userData.__keepShadowDef = true
        this.root.add(water)
        const put = this._put(fresh), all = shore(p, land), r = random(23 + all.length), reeds: Plant[] = [], herbs: Plant[] = [], stones: Rock[] = [], tint = new Color(), other = new Color('#848d80')
        for (const {x, z} of all) {
            // (in companies: half of the shore is bare)
            const thick = Math.max(0, Math.sin(x * 0.42 + z * 0.23) * Math.sin(z * 0.37 - x * 0.19 + 1) * 1.6 + 0.25), at = fresh ? Math.min(1, Math.hypot(x - p.from[0], z - p.from[1]) / p.far) * run : -99, off = () => (r() - 0.5) * 0.9
            if (r() < thick) reeds.push({x: x + off(), z: z + off(), size: 0.8 + r() * 0.5, high: 0.55 + r() * 0.75, turn: r() * 6.28, tone: r(), born: at + 1.2 + r() * 2})
            if (r() < 0.35) herbs.push({x: x + off() * 2.6, z: z + off() * 2.6, size: 0.3 + r() * 0.45, high: 0.2 + r() * 0.35, turn: r() * 6.28, tone: r(), born: at + 1 + r()})
            if (r() < 0.05) { const size = 0.3 + r() * r() * 0.7; stones.push({x: x + off(), z: z + off(), size, high: 0.8 + r() * 0.5, turn: r() * 6.28, tone: r(), y: p.level - size * 0.1 - r() * 0.05}) }
        }
        for (const s of stones) state.rock(s.x, s.z, s.size * 0.42)
        put(stones, this._shapes.stone, this._stone, s => ({...s, high: s.size * s.high, colour: tint.set('#a39c8c').lerp(other, s.tone).clone(), born: -99}))
        this._grow(put, land, reeds, herbs)
        const u = this.uniforms
        if (fresh) { u.streamAge.value = 0; u.streamRun.value = run }
    }
    /** what grew where there is water now is gone */
    private _drown(state: GroundState) {
        const m = new Matrix4(), v = new Vector3(), under = (x: number, z: number) => { const high = state.waterAt(x, z); return high !== null && high - state.land.height(x, z) > 0.55 }
        for (const o of this.root.children as InstancedMesh[]) if (o.userData.grows) for (let k = 0; k < o.count; k++) {
            o.getMatrixAt(k, m)
            v.setFromMatrixPosition(m)
            if (under(v.x, v.z)) { o.setMatrixAt(k, m.makeScale(0, 0, 0).setPosition(v)); o.instanceMatrix.needsUpdate = true }
        }
        for (const [key, {ones, grows}] of [...this._told]) if (grows) { const left = ones.filter(o => !under(o.at[12], o.at[14])); if (left.length < ones.length) this._tell(key, left, grows) }
    }
    private _grow(put: ReturnType<Streams['_put']>, land: Land, reeds: Plant[], herbs: Plant[]) {
        const [reedy, herby] = this._plants.length ? this._plants : this._plants = [make('Reeds', KIND.plain, this.uniforms), make('Bank herbs', KIND.plain, this.uniforms)]
        const plant = (a: string, b: string) => (s: Plant) => ({...s, y: land.height(s.x, s.z) - 0.02, colour: new Color(a).lerp(new Color(b), s.tone)})
        put(reeds, this._shapes.reed, reedy, plant('#4f8f45', '#a9bf56'))
        put(herbs, this._shapes.herb, herby, plant('#3f8a4c', '#8fb84a'))
    }
    /** A river that comes over the edge of the land (`half`: half its side) from higher up: out there it runs on as its own mirror image, so far. Whether it does */
    onward(c: Course, half: number, far: number): boolean {
        const at = (k: number) => Math.max(Math.abs(c.points[k].x), Math.abs(c.points[k].z)), last = c.points.length - 1
        let some = false
        for (const end of [false, true]) {
            const k0 = end ? last : 0
            if (at(k0) < half - 14) continue
            const near = (end ? [...c.points].reverse() : c.points).slice(0, [...(end ? [...c.points].reverse() : c.points)].findIndex(p => Math.max(Math.abs(p.x), Math.abs(p.z)) < half - far) >>> 0), on = Math.abs(c.points[k0].x) > Math.abs(c.points[k0].z), side = Math.sign(on ? c.points[k0].x : c.points[k0].z)
            if (near.length < 4) continue
            // (from out there to the edge at its head, from the edge out at its end: its water goes one way all along)
            const points = near.map(p => on ? {...p, x: side * 2 * half - p.x, dz: -p.dz} : {...p, z: side * 2 * half - p.z, dx: -p.dx})
            if (!end) points.reverse()
            const water = new Mesh(ribbon({points, wide: width(c, k0), deep: c.deep, long: points.length / 2, over: true}), this._old ??= this._material(false))
            water.name = 'Stream'
            water.receiveShadow = true
            water.castShadow = false
            water.userData.__keepShadowDef = true
            this.root.add(water)
            some = true
        }
        return some
    }
    /** one more; `fresh`: its water is only coming */
    add(c: Course, stones: Rock[], state: GroundState, fresh: boolean) {
        if (this.root.children.length) this._drown(state)
        this.courses.push(c)
        for (const o of this.root.children as Mesh[]) if (o.name === 'Stream') o.material = this._old ??= this._material(false)
        // A tidal bed is already under the sea mesh, including the whole fork.
        if (!c.tidal) {
            const water = new Mesh(ribbon(c), fresh ? this._water ??= this._material(true) : this._old ??= this._material(false))
            water.name = 'Stream'
            water.receiveShadow = true
            water.castShadow = false
            water.userData.__keepShadowDef = true
            this.root.add(water)
        }
        const put = this._put(fresh), tint = new Color(), other = new Color('#848d80')
        put(stones, this._shapes.stone, this._stone, s => ({...s, high: s.size * s.high, colour: tint.set('#a39c8c').lerp(other, s.tone).clone(), born: -99}))
        // the banks: reeds stand in companies at the water's edge, herbs behind them; each when the water has been there a while
        const r = random(17 + Math.round(c.long)), land = state.land, run = c.long / RUNS, reeds: Plant[] = [], herbs: Plant[] = []
        c.points.forEach((p, k) => {
            const here = 0.5 + 0.5 * Math.sin(k * 0.13 + 2) * Math.sin(k * 0.047 + 1), at = fresh ? k / c.points.length * run : -99, w = width(c, k) / 2
            if (c.tidal && p.level > land.height(p.x, p.z) + c.deep + 0.2) return
            for (const side of [-1, 1]) {
                const thick = Math.max(0, here * 1.5 - 0.45 + 0.35 * side * Math.sin(k * 0.09))
                if (c.tidal && land.height(p.x - p.dz * (w + 0.6) * side, p.z + p.dx * (w + 0.6) * side) < -0.05) continue
                if (r() < thick * (c.tidal ? 1.3 : 0.8)) { const d = w + (r() * 0.9 - 0.25); reeds.push({x: p.x - p.dz * d * side, z: p.z + p.dx * d * side, size: 0.8 + r() * 0.5, high: 0.55 + r() * 0.75, turn: r() * 6.28, tone: r(), born: at + 2.2 + r() * 2}) }
                if (r() < 0.5) { const d = w + 0.35 + r() ** 1.6 * 2.6; herbs.push({x: p.x - p.dz * d * side, z: p.z + p.dx * d * side, size: 0.3 + r() * 0.45, high: 0.2 + r() * 0.35, turn: r() * 6.28, tone: r(), born: at + 1.4 + (d - w) * 0.9 + r()}) }
            }
        })
        this._grow(put, land, reeds, herbs)
        const u = this.uniforms
        if (fresh) { u.streamAge.value = 0; u.streamRun.value = run }
    }
}
interface Plant {x: number, z: number, size: number, high: number, turn: number, tone: number, born: number}

const GROWS = `#include <begin_vertex>
{
    // up quickly, a little too high, then as it is; and it sways, from the foot
    float g = clamp((streamAge - born) / 1.5, 0.0, 1.0);
    transformed *= born < -50.0 ? 1.0 : g * g * (3.0 - 2.0 * g) * (1.0 + 0.22 * sin(g * 3.1416));
    vec2 at = instanceMatrix[3].xz;
    transformed.xz += 0.05 * transformed.y * transformed.y * vec2(sin(streamTime * 1.3 + at.x * 0.6 + at.y * 0.4), sin(streamTime * 1.1 + at.y * 0.7));
}`
const growing = (uniforms: StreamUniforms) => ({
    extraUniforms: uniforms, isCompatible: () => true, computeCacheKey: 'field-grows-1', priority: -10, parsVertexSnippet: 'attribute float born; uniform float streamAge, streamTime;', parsFragmentSnippet: '',
    shaderExtender: (s: {vertexShader: string}) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', GROWS) },
} as unknown as MaterialExtension)

/** `grows`: it comes up out of the ground when it is `born` (seconds of the stream's age) */
function make(name: string, kind: number, grows?: StreamUniforms) {
    const m = new PhysicalMaterial({vertexColors: true, roughness: 0.9})
    m.name = name
    m.userData.disposeOnIdle = false
    if (grows) (m as unknown as IMaterial).registerMaterialExtensions([growing(grows)])
    dressMaterial(m as unknown as IMaterial, {kind})
    return m
}

/** A clump of reeds, 1 m high: upright blades, a few brown heads over them */
function reed(seed: number, blades = 22, /** for far off: each so much wider, in so many pieces */ wider = 1, steps = 3): BufferGeometry {
    const r = random(seed), p: number[] = [], n: number[] = [], c: number[] = []
    const quad = (a: number[][], tone: number[], out: [number, number]) => { for (const i of [0, 1, 2, 0, 2, 3, 2, 1, 0, 3, 2, 0]) { p.push(...a[i]); n.push(out[0] * 0.3, 0.9, out[1] * 0.3); const d = 0.62 + 0.5 * Math.min(1, a[i][1] * 1.4); c.push(...tone.map(v => v * d)) } }
    for (let k = 0; k < blades; k++) {
        const a = r() * 6.283, far = Math.sqrt(r()) * 0.22, x = Math.cos(a) * far, z = Math.sin(a) * far, high = 0.6 + r() * 0.4, lean = 0.05 + far * (0.6 + r() * 0.7), w = (0.014 + r() * 0.01) * wider, face = r() * 3.14, sx = Math.cos(face) * w, sz = Math.sin(face) * w, tone = 0.85 + r() * 0.3
        const at = (t: number) => [x + Math.cos(a) * lean * t * t, high * t * (1 - 0.12 * t * lean * 4), z + Math.sin(a) * lean * t * t]
        for (let s = 0; s < steps; s++) { const A = at(s / steps), B = at((s + 1) / steps), wa = 1 - s / steps * 0.5, wb = s === steps - 1 ? 0.06 : 1 - (s + 1) / steps * 0.5; quad([[A[0] - sx * wa, A[1], A[2] - sz * wa], [A[0] + sx * wa, A[1], A[2] + sz * wa], [B[0] + sx * wb, B[1], B[2] + sz * wb], [B[0] - sx * wb, B[1], B[2] - sz * wb]], [tone, tone, tone], [Math.cos(a), Math.sin(a)]) }
        if (k % 7 === 3) { const T = at(1), h = 0.16, b = 0.022; for (const turn of [0, 1.57]) { const ex = Math.cos(turn) * b, ez = Math.sin(turn) * b; quad([[T[0] - ex, T[1] - h * 0.6, T[2] - ez], [T[0] + ex, T[1] - h * 0.6, T[2] + ez], [T[0] + ex, T[1] + h * 0.4, T[2] + ez], [T[0] - ex, T[1] + h * 0.4, T[2] - ez]], [0.85, 0.42, 0.28], [0, 0]) } }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new Float32BufferAttribute(n, 3))
    g.setAttribute('color', new Float32BufferAttribute(c, 3))
    return g
}
