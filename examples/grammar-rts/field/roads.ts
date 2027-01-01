import {Vector3} from 'threepipe'
import {random} from '../looklab/plants.js'
import {faces, type Plane} from './block.js'
import {Land} from './land.js'
import type {GroundState} from './state.js'

// What people make of the ground: a road, its stones fitted to each other over all of the land beforehand, so that two roads
// that meet are one; a terrace, level ground held by a wall of laid stones.

export interface Face {at: Vector3[], tone: number}
const fract = (v: number) => v - Math.floor(v), hash = (x: number, z: number, k: number) => fract(Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453)
/** the stones' middles: one in every square of so many metres, off its middle */
const CELL = 0.74
const seed = (i: number, j: number): [number, number] => [(i + 0.5 + (hash(i, j, 1) - 0.5) * 0.72) * CELL, (j + 0.5 + (hash(i, j, 2) - 0.5) * 0.72) * CELL]

/** what of an outline is on this side of a line across (dx, dz), so far off */
const cut = (all: [number, number][], dx: number, dz: number, h: number) => all.flatMap((p, k) => {
    const q = all[(k + 1) % all.length], dp = p[0] * dx + p[1] * dz - h, dq = q[0] * dx + q[1] * dz - h, t = dp / (dp - dq)
    return [...dp <= 0 ? [p] : [], ...dp * dq < 0 ? [[p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t] as [number, number]] : []]
})
/** a stone from its outline: its top, a worn edge, its sides down into the ground */
function laidStone(line: [number, number][], x: number, z: number, tone: number, high: number, ground: (x: number, z: number) => number): Face[] {
    const V = (p: [number, number], inn: number, y: number) => { const a = p[0] + (x - p[0]) * inn, b = p[1] + (z - p[1]) * inn; return new Vector3(a, ground(a, b) + y, b) }, n = line.length
    const top = line.map(p => V(p, 0.10, high)), edge = line.map(p => V(p, 0.02, high - 0.025)), foot = line.map(p => V(p, 0, -0.10)), f: Face[] = [{at: top, tone}]
    for (let k = 0; k < n; k++) { const q = (k + 1) % n; f.push({at: [top[k], top[q], edge[q], edge[k]], tone: tone * 1.22}, {at: [edge[k], edge[q], foot[q], foot[k]], tone: tone * 0.72}) }
    return f
}

const stones = new Map<number, ReturnType<typeof shaped>>()
/** the stone of a square: its outline, all that is nearer to its middle than to another's, less a joint. (The same one each time: worked out once) */
export function flagstone(i: number, j: number) {
    const key = i * 40009 + j
    let s = stones.get(key)
    if (!s) { if (stones.size > 20000) stones.clear(); stones.set(key, s = shaped(i, j)) }
    return s
}
function shaped(i: number, j: number): {x: number, z: number, line: [number, number][]} {
    const [x, z] = seed(i, j)
    let line: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
        if (!a && !b) continue
        const [ox, oz] = seed(i + a, j + b), l = Math.hypot(ox - x, oz - z)
        line = cut(line, (ox - x) / l, (oz - z) / l, l / 2 - 0.028)
    }
    return {x, z, line: line.map(([a, b]) => [x + a, z + b])}
}

/** the stones of a road as it is drawn: each once */
export class Road {
    private _has = new Set<string>()
    clear() { this._has.clear() }
    /** which there are; and only those again */
    get has(): string[] { return [...this._has] }
    set has(all: string[]) { this._has = new Set(all) }
    /** how many lie; whether one lies so near */
    get many() { return this._has.size }
    near(x: number, z: number, r: number) { for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) if (this._has.has(i + ',' + j)) return true; return false }
    /** those about a place, so wide, that are not there yet: nearest first */
    lay(x: number, z: number, wide: number, ground: (x: number, z: number) => number): {faces: Face[], x: number, z: number, far: number}[] {
        const r = wide / 2, out: {faces: Face[], x: number, z: number, far: number}[] = []
        for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
            const key = i + ',' + j
            if (this._has.has(key)) continue
            const s = flagstone(i, j), far = Math.hypot(s.x - x, s.z - z)
            if (far > r - 0.34 + (hash(i, j, 5) - 0.5) * 0.3 || s.line.length < 3) continue
            this._has.add(key)
            out.push({faces: laidStone(s.line, s.x, s.z, 0.72 + hash(i, j, 3) * 0.46, 0.05 + hash(i, j, 4) * 0.03, ground), x: s.x, z: s.z, far})
        }
        return out.sort((a, b) => a.far - b.far)
    }
}

/** the cut stones along a square's edge are so wide; its rose is at least and at most so large (its half) */
const KERB = 0.36, ROSE = [1.2, 2.7]
/** The stones of a town's square: the same as a road's, so that what is pulled is its edge and not its stones; cut ones all round it, and a
 * rose in its middle. `far`: how far each is from there. A little higher than a road: where one runs onto it the square lies over it */
export function square(x: number, z: number, wide: number, deep: number, ground: (x: number, z: number) => number): {faces: Face[], x: number, z: number, far: number}[] {
    const out: {faces: Face[], x: number, z: number, far: number}[] = [], a = wide / 2, b = deep / 2, R = Math.min(ROSE[1], Math.min(wide, deep) * 0.3), rose = R >= ROSE[0] ? R : 0
    const lay = (line: [number, number][], tone: number, high: number) => {
        if (line.length < 3) return
        const mx = line.reduce((s, p) => s + p[0], 0) / line.length, mz = line.reduce((s, p) => s + p[1], 0) / line.length
        let area = 0
        line.forEach((p, k) => { const q = line[(k + 1) % line.length]; area += (p[0] - mx) * (q[1] - mz) - (q[0] - mx) * (p[1] - mz) })
        // (a splinter is no stone)
        if (Math.abs(area) / 2 < 0.012) return
        const y = ground(mx, mz)
        out.push({faces: laidStone(line, mx, mz, tone, high, () => y), x: mx, z: mz, far: Math.hypot(mx - x, mz - z)})
    }
    // its edge: a stone in each corner, and along each side as many as fit
    const J = 0.014, block = (x0: number, z0: number, x1: number, z1: number, k: number) => lay([[x0 + J, z0 + J], [x1 - J, z0 + J], [x1 - J, z1 - J], [x0 + J, z1 - J]], 0.98 + 0.24 * hash(k, Math.round(wide), 6), 0.105)
    for (const s of [-1, 1]) for (const t of [-1, 1]) block(x + Math.min(s * a, s * (a - KERB)), z + Math.min(t * b, t * (b - KERB)), x + Math.max(s * a, s * (a - KERB)), z + Math.max(t * b, t * (b - KERB)), s * 3 + t)
    for (const [long, across, alongX] of [[a, b, true], [b, a, false]] as const) {
        const n = Math.max(1, Math.round((long - KERB) * 2 / 0.82)), each = (long - KERB) * 2 / n
        for (const s of [-1, 1]) for (let k = 0; k < n; k++) {
            const u = -long + KERB + k * each, v = Math.min(s * across, s * (across - KERB))
            if (alongX) block(x + u, z + v, x + u + each, z + v + KERB, k * 7 + s); else block(x + v, z + u, x + v + KERB, z + u + each, k * 11 + s)
        }
    }
    // the stones of the land's roads within it
    const ia = a - KERB - J, ib = b - KERB - J
    for (let j = Math.floor((z - b) / CELL) - 1; j <= Math.floor((z + b) / CELL) + 1; j++) for (let i = Math.floor((x - a) / CELL) - 1; i <= Math.floor((x + a) / CELL) + 1; i++) {
        const s = flagstone(i, j)
        let line = cut(cut(cut(cut(s.line, 1, 0, x + ia), -1, 0, ia - x), 0, 1, z + ib), 0, -1, ib - z)
        const dx = s.x - x, dz = s.z - z, d = Math.hypot(dx, dz)
        if (rose && d < rose + 1 && d > 1e-6) line = cut(line, -dx / d, -dz / d, -(x * dx + z * dz) / d - rose - 0.02)
        lay(line, 0.74 + hash(i, j, 3) * 0.40, 0.08 + hash(i, j, 4) * 0.016)
    }
    // the rose: a round stone, and about it rings of cut ones, light and dark by turns
    if (rose) {
        const at = (r: number, w: number): [number, number] => [x + Math.cos(w) * r, z + Math.sin(w) * r], T = Math.PI * 2
        lay(Array.from({length: 14}, (_, k) => at(rose * 0.15, k / 14 * T)), 1.24, 0.1)
        for (const [r0, r1, n, tones] of [[0.16, 0.42, 8, [0.66, 1.16]], [0.42, 0.74, 16, [1.12, 0.72]], [0.74, 0.865, 24, [0.62, 0.62]], [0.865, 1, 24, [1.14, 1.02]]] as [number, number, number, [number, number]][]) for (let k = 0; k < n; k++) {
            const g0 = 0.011 / (r0 * rose), g1 = 0.011 / (r1 * rose), w0 = k / n * T, w1 = (k + 1) / n * T, m = (w0 + w1) / 2
            lay([at(r0 * rose + 0.011, w0 + g0), at(r1 * rose - 0.011, w0 + g1), at((r1 * rose - 0.011) / Math.cos((w1 - w0) / 4) ** 0.5, m), at(r1 * rose - 0.011, w1 - g1), at(r0 * rose + 0.011, w1 - g0)], tones[k % 2] * (0.95 + 0.1 * hash(k, n, 8)), 0.094 + 0.006 * hash(k, n, 9))
        }
    }
    return out
}

export interface Terrace {x0: number, z0: number, x1: number, z1: number, level: number}
/** Level ground from one corner to another: as high as where it was begun; on a level land it is raised */
export function terrace(at: number[], ground: (x: number, z: number) => number): Terrace | null {
    const dx = at[at.length - 2] - at[0], dz = at[at.length - 1] - at[1]
    if (Math.max(Math.abs(dx), Math.abs(dz)) < 1.5) return null
    // (drawn along one side only it is a strip, 3 m deep, the hand's line in its middle)
    const LEAST = 3, side = (a: number, d: number) => { const w = Math.abs(d) < LEAST ? LEAST : Math.abs(d), lo = Math.abs(d) < LEAST ? a + d / 2 - w / 2 : Math.min(a, a + d), s = Math.round(lo * 2) / 2; return [s, s + Math.round(w * 2) / 2] }
    const [x0, x1] = side(at[0], dx), [z0, z1] = side(at[1], dz)
    let lo = Infinity, hi = -Infinity
    for (let a = 0; a <= 8; a++) for (let b = 0; b <= 8; b++) { const h = ground(x0 + (x1 - x0) * a / 8, z0 + (z1 - z0) * b / 8); lo = Math.min(lo, h); hi = Math.max(hi, h) }
    const first = ground(at[0], at[1])
    return {x0, z0, x1, z1, level: hi - lo < 0.7 ? hi + 1.1 : Math.max(first, lo + 0.6)}
}
/** the samples it changes, as they were and as they will be */
export function levelled(t: Terrace, state: GroundState): {rect: [number, number, number, number], from: Float32Array, to: Float32Array} {
    const {land, n} = state, half = land.like.size / 2, F = Land.FINE, out = 2.2, rect = state.rect(t.x0 - out, t.z0 - out, t.x1 + out, t.z1 + out), w = rect[2] - rect[0] + 1, h = rect[3] - rect[1] + 1, from = new Float32Array(w * h), to = new Float32Array(w * h)
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const x = (i + rect[0]) / F - half, z = (j + rect[1]) / F - half, was = land.samples[((j + rect[1]) * n + i + rect[0]) * 2], a = Math.max(t.x0 - x, x - t.x1), b = Math.max(t.z0 - z, z - t.z1), far = Math.max(a, b)
        from[j * w + i] = was
        // (where the land about it is higher it comes down to it in a slope; where it is lower the wall stands)
        to[j * w + i] = far <= 0.001 ? t.level : was > t.level ? Math.min(was, t.level + (was - t.level) * Math.min(1, far / out)) : was
    }
    return {rect, from, to}
}
/** The stones of its wall, row on row: when each comes (0 … 1) */
export function wallOf(t: Terrace, ground: (x: number, z: number) => number): {faces: Face[], when: number, x: number, y: number, z: number}[] {
    const r = random(Math.round(t.x0 * 7 + t.z1 * 13)), out: {faces: Face[], when: number, x: number, y: number, z: number}[] = [], ROW = 0.33
    const sides: [ax: number, az: number, bx: number, bz: number, ox: number, oz: number][] = [[t.x0, t.z0, t.x1, t.z0, 0, -1], [t.x1, t.z0, t.x1, t.z1, 1, 0], [t.x1, t.z1, t.x0, t.z1, 0, 1], [t.x0, t.z1, t.x0, t.z0, -1, 0]]
    let deepest = 0
    sides.forEach(([ax, az, bx, bz, ox, oz], side) => {
        const long = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / long, uz = (bz - az) / long
        for (let row = 0; row < 40; row++) {
            const y1 = t.level + 0.05 - row * ROW, y0 = y1 - ROW
            let some = false
            // (at a corner the one side's stone goes past, in the next row the other's)
            const past = (row + side) % 2 ? 0.33 : -0.13, end = long + past
            for (let s = -past; s < end - 0.01;) {
                let w = 0.42 + r() * 0.42
                if (end - s - w < 0.3) w = end - s
                const m = s + w / 2, x = ax + ux * m + ox * 0.10, z = az + uz * m + oz * 0.10, g = ground(x + ox * 0.45, z + oz * 0.45)
                s += w
                if (y1 < g - 0.12 || t.level - g < 0.22) continue
                some = true
                const hw = w / 2 - 0.012, hh = ROW / 2 - 0.008, hd = 0.2 + r() * 0.06, j = () => (r() - 0.5) * 0.16, planes: Plane[] = []
                const add = (nx: number, ny: number, nz: number, h: number) => planes.push([new Vector3(nx, ny, nz).normalize(), h])
                add(1, j(), j(), hw); add(-1, j(), j(), hw); add(j() * 0.5, 1, j() * 0.5, hh); add(j() * 0.5, -1, j() * 0.5, hh); add(j(), j(), 1, hd); add(j(), j(), -1, hd)
                // (worn edges, in front most)
                for (const a of [-1, 1]) { add(a, 0, 1, (hw + hd) / Math.SQRT2 - 0.03 - r() * 0.03); for (const b of [-1, 1]) { add(a, b, 0, (hw + hh) / Math.SQRT2 - 0.022); add(0, b, 1, (hh + hd) / Math.SQRT2 - 0.02 - r() * 0.022) } }
                const tone = 0.80 + r() * 0.34, cy = (y0 + y1) / 2, turn = (v: Vector3) => new Vector3(x + ux * v.x + ox * v.z, cy + v.y, z + uz * v.x + oz * v.z)
                out.push({faces: faces(planes).map(f => ({at: f.at.map(turn), tone: tone * (f.of > 5 ? 1.16 : 1)})), when: -row + (s / long) * 0.8, x, y: y0, z})
            }
            if (!some && row > 2) break
            deepest = Math.max(deepest, row)
        }
    })
    // the lowest row first, each from one end to the other
    for (const o of out) o.when = Math.min(1, Math.max(0, (o.when + deepest) / (deepest + 0.8)))
    return out
}
