import {type DataTexture, Mesh, Object3D, type PhysicalMaterial, type WebGLRenderer} from 'threepipe'
import {resend} from './ground.js'
import type {GroundMesh} from './ground.js'
import {Land} from './land.js'
import {fill, hollow, type Pond, sheet} from './pond.js'
import type {GroundState, Rect} from './state.js'
import {waterMaterial, type waterUniforms} from './water.js'

// Water that is found by digging: where the land has a hollow deep enough it stands in it, always as high as its rim lets it. So nobody
// makes it: it comes, rises, joins another, runs off or dries as the land is shaped, and is not kept (only where somebody dug: a stroke's `at`).

type Uniforms = ReturnType<typeof waterUniforms>
interface Pool {seed: [x: number, z: number], p: Pond, mesh: Mesh, level: {value: number}, /** what the ground was like there before */ was: {data: Uint8Array, levels: Uint16Array, sand: Float32Array}, /** how high it stands now: it rises, or sinks, to its level */ now: number}

/** how small its waves are at the edge, metres; how wide the sand about it is */
const LAP = 0.05, SAND = 1.9
/** a hollow so deep is wet; the deeper, the farther under its rim it stands */
const WORTH = 1.15, under = (deep: number) => Math.min(1.5, 0.3 + deep * 0.2)

export class Pools {
    readonly root = new Object3D()
    private _all: Pool[] = []
    /** those the ground is without for a moment (drained): they go on from where they stood */
    private _off: Pool[] = []
    constructor(private _wet: Uniforms) { this.root.name = 'Pools' }
    get some() { return this._all.length > 0 }

    /** all of them as the land lies now; `seeds`: where one has dug. What of the ground is other now */
    set(seeds: [x: number, z: number][], state: GroundState): Rect | null {
        let part = this.drain(state)
        const was = this._off
        this._off = []
        const now: Pool[] = []
        for (const seed of seeds) {
            const wet = state.waterAt(...seed)
            if (wet !== null) continue
            const p = hollow(seed[0], seed[1], state.land, under, WORTH)
            if (!p) continue
            // (it is the same one as before if it lies about the same place: then it goes on rising from where it stood)
            const old = was.find(o => !now.includes(o) && Math.hypot(o.p.from[0] - p.from[0], o.p.from[1] - p.from[1]) < 9), deepest = state.land.height(...p.from)
            const level = old?.level ?? {value: p.level}, mesh = old?.mesh ?? this._mesh(level), [a, b, c, d] = p.rect
            const was_ = this._lay(p, state)
            mesh.geometry.dispose()
            mesh.geometry = sheet(p, state.land, 1.2)
            this.root.add(mesh)
            now.push({seed, p, mesh, level, was: was_, now: old ? Math.min(old.now, p.level) : Math.max(deepest, p.level - 1.6)})
            part = part ? [Math.min(part[0], a), Math.min(part[1], b), Math.max(part[2], c), Math.max(part[3], d)] : [...p.rect]
        }
        for (const o of was) if (!now.some(q => q.mesh === o.mesh)) { o.mesh.removeFromParent(); o.mesh.geometry.dispose() }
        this._all = now
        this._rise(0)
        return part
    }
    /** its marks on the ground: the bed, the water over it, the sand about it; and what was there */
    private _lay(p: Pond, state: GroundState): Pool['was'] {
        const [a, b, c, d] = p.rect, n = state.n, w = c - a + 1, h = d - b + 1, {sand} = state.land, was = {data: new Uint8Array(w * h * 4), levels: new Uint16Array(w * h), sand: new Float32Array(w * h)}
        for (let j = 0; j < h; j++) { const o = (b + j) * n + a; was.data.set(state.data.subarray(o * 4, (o + w) * 4), j * w * 4); was.levels.set(state.highs.subarray(o, o + w), j * w); was.sand.set(sand.subarray(o, o + w), j * w) }
        fill(p, state, true)
        p.off.forEach((off, k) => { if (off < SAND + 6) { const o = (b + Math.floor(k / w)) * n + a + k % w; sand[o] = Math.max(sand[o], SAND - off) } })
        return was
    }
    /** those that were drained lie there again just as they were (the ground under them may be another by now) */
    lay(state: GroundState): Rect | null {
        let part: Rect | null = null
        for (const o of this._off) { o.was = this._lay(o.p, state); part = part ? [Math.min(part[0], o.p.rect[0]), Math.min(part[1], o.p.rect[1]), Math.max(part[2], o.p.rect[2]), Math.max(part[3], o.p.rect[3])] : [...o.p.rect] }
        this._all.push(...this._off)
        this._off = []
        return part
    }
    private _mesh(level: {value: number}): Mesh {
        const m = new Mesh(undefined, waterMaterial({...this._wet, waterLevel: level, waterRun: {value: LAP}}) as PhysicalMaterial)
        m.name = 'Pool'
        m.receiveShadow = true
        m.castShadow = false
        m.frustumCulled = false
        m.userData.__keepShadowDef = true
        m.userData.userSelectable = false
        return m
    }
    /** the ground as it was without them (before anything else is done to it); they are to be set again after */
    drain(state: GroundState): Rect | null {
        let part: Rect | null = null
        for (const {p: {rect: [a, b, c, d]}, was} of [...this._all].reverse()) {
            const n = state.n, w = c - a + 1
            for (let j = 0; j <= d - b; j++) { const o = (b + j) * n + a; state.data.set(was.data.subarray(j * w * 4, (j + 1) * w * 4), o * 4); state.highs.set(was.levels.subarray(j * w, (j + 1) * w), o); state.land.sand.set(was.sand.subarray(j * w, (j + 1) * w), o) }
            part = part ? [Math.min(part[0], a), Math.min(part[1], b), Math.max(part[2], c), Math.max(part[3], d)] : [a, b, c, d]
        }
        this._off.push(...this._all)
        this._all = []
        return part
    }
    /** the land is another one */
    clear() { for (const o of [...this._all, ...this._off]) { o.mesh.removeFromParent(); o.mesh.geometry.dispose() } this._all = []; this._off = [] }
    /** whether one of them reaches there (metres) */
    at([x0, z0, x1, z1]: [number, number, number, number], half: number) { const F = Land.FINE; return this._all.some(({p: {rect: [a, b, c, d]}}) => a / F - half < x1 && c / F - half > x0 && b / F - half < z1 && d / F - half > z0) }
    /** a moment on: the water rises to where it stands; whether any still does */
    step(dt: number): boolean { return this._rise(dt) }
    private _rise(dt: number): boolean {
        let moves = false
        for (const o of this._all) {
            if (Math.abs(o.now - o.p.level) > 0.004) { o.now += (o.p.level - o.now) * (1 - Math.exp(-dt * 2.6)); moves = true } else o.now = o.p.level
            o.level.value = o.now
            o.mesh.position.y = o.now - o.p.level + LAP
        }
        return moves
    }
}
/** the ground's state and its sand, sent again for that part */
export function sendState(renderer: WebGLRenderer, state: GroundState, ground: GroundMesh, part: Rect) {
    for (const t of [state.map, state.levels] as DataTexture[]) if (!resend(renderer, t, part)) t.needsUpdate = true
    ground.update(part, false, renderer)
}
