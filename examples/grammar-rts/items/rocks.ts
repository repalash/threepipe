import {type Mesh, Object3D} from 'threepipe'
import {GroundState, type Stroke} from '../field/state.js'
import type {Gives} from '../play/made.js'
import {type Area, type Dab, gives, inside, REACH, type Rock, ROCKS, rockOf} from './painted.js'
import {formation} from './formations.js'
import type {Still} from './woods.js'

// What is painted on the land and gives something: rock with its ore, and thickets. It is kept as the strokes of the brush, in order,
// as sand is (field/state.ts): so it can be taken back and saved. Out of them comes a list of touches of each kind; rock is made of
// those a square of the land at a time, and only where something changed; a thicket is many small plants, drawn with the woods.

/** a stroke's `like`: what is painted, how much ore is in it (`crag:0.3`); `none`: what is there is taken away */
export const THICKETS: Record<string, {/** from the middle outwards: which tuft, from how far inside on, how thick they stand */ tufts: [of: string, from: number, share: number][]}> = {
    thicket: {tufts: [['elder', 1.7, 0.5], ['bramble', 0.35, 0.8], ['strawberry', -0.7, 0.4]]},
    bramble: {tufts: [['bramble', 0.1, 0.85], ['green', -0.7, 0.35]]},
    heath: {tufts: [['bilberry', 0, 0.8], ['green', -0.8, 0.3]]},
    strawberries: {tufts: [['strawberry', -0.3, 0.65], ['green', -0.8, 0.25]]},
}
export const LOOKS = ['elder', 'bramble', 'strawberry', 'bilberry', 'green'].flatMap(k => [0, 1, 2].map(n => `berry.tuft-${k}.${n}`))

const SQUARE = 12, /** a place one can dig: so far from the next (metres) */ PLACE = 3, /** so much is gone round one that is used up */ PIT = 2
const hash = (a: number, b: number, c: number) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v) }

/** a short stroke of one of them, to be looked at by itself */
export function strokeOf(like: string, ore = 0): Object3D {
    const o = new Object3D()
    if (ROCKS[like]) { const r = rockOf([[-2, 0.4, 2.2, ore], [0, 0, 2.6, ore], [2, -0.5, 2.1, ore]], ROCKS[like]); if (r) o.add(r) } else {
        const p = new Painted(() => 0)
        p.set([{tool: 'rock', like, wide: 4.4, at: [-1.4, 0.2, 1.4, -0.2]}], [])
        for (const s of p.plants()) { const [kind, tuft, n] = s.look.split('.'), one = formation(kind, tuft, Number(n))!.o; one.position.set(s.x, 0, s.z); one.rotation.y = s.turn; one.scale.setScalar(s.size); o.add(one) }
    }
    o.updateMatrixWorld(true)
    return o
}

export class Painted {
    readonly root = new Object3D()
    /** the touches of each kind, after all that was painted and taken away */
    private _dabs = new Map<string, Dab[]>()
    private _dug: Dab[] = []
    private _squares = new Map<string, {of: string, mesh: Object3D | null}>()

    constructor(private _ground: (x: number, z: number) => number) { this.root.name = 'Painted rock' }

    /** all of it, by its strokes; what was dug (the middles of the places that are used up). Whether anything is other than before */
    set(strokes: Stroke[], dug: [x: number, z: number][], /** the ground under it moved */ again = false): boolean {
        this._dabs.clear()
        for (const s of strokes) if (s.tool === 'rock' && s.like) {
            const [kind, ore] = s.like.split(':'), r = Math.max(0.8, s.wide / 2), all = GroundState.dabs(s)
            if (kind === 'none') {
                // (a touch that is partly taken away gets smaller; one that is wholly inside is gone)
                for (const [k, l] of this._dabs) this._dabs.set(k, l.flatMap(d => { let q = d[2]; for (const [x, z] of all) q = Math.min(q, Math.hypot(d[0] - x, d[1] - z) - r); return q === d[2] ? [d] : q < 0.7 ? [] : [[d[0], d[1], q, d[3]] as Dab] }))
                continue
            }
            let l = this._dabs.get(kind)
            if (!l) this._dabs.set(kind, l = [])
            // (a brush that hardly moves is one touch, not twenty)
            let last: Dab | null = null
            for (const [x, z] of all) if (!last || Math.hypot(x - last[0], z - last[1]) > r * 0.45) l.push(last = [+x.toFixed(2), +z.toFixed(2), r, +(ore ?? 0)])
        }
        this._dug = dug.map(([x, z]) => [x, z, PIT])
        return this._make(again)
    }
    private _make(again: boolean): boolean {
        const want = new Map<string, {kind: string, part: Area, dabs: Dab[], dug: Dab[]}>()
        for (const [kind, l] of this._dabs) {
            if (!ROCKS[kind]) continue
            const by = new Map<string, Dab[]>()
            for (const d of l) for (let i = Math.floor((d[0] - d[2] - REACH) / SQUARE); i <= (d[0] + d[2] + REACH) / SQUARE; i++) for (let j = Math.floor((d[1] - d[2] - REACH) / SQUARE); j <= (d[1] + d[2] + REACH) / SQUARE; j++) { const k = i + ' ' + j, o = by.get(k); if (o) o.push(d); else by.set(k, [d]) }
            for (const [k, dabs] of by) { const [i, j] = k.split(' ').map(Number), part: Area = [i * SQUARE, j * SQUARE, (i + 1) * SQUARE, (j + 1) * SQUARE]; want.set(kind + ' ' + k, {kind, part, dabs, dug: this._dug.filter(([x, z, r]) => x > part[0] - r - 4 && x < part[2] + r + 4 && z > part[1] - r - 4 && z < part[3] + r + 4)}) }
        }
        let some = false
        for (const [k, o] of this._squares) if (!want.has(k)) { this._away(o.mesh); this._squares.delete(k); some ||= !!o.mesh }
        for (const [k, w] of want) {
            const of = JSON.stringify([w.dabs, w.dug]), was = this._squares.get(k)
            if (was?.of === of && !again) continue
            this._away(was?.mesh ?? null)
            const mesh = rockOf(w.dabs, ROCKS[w.kind], this._ground, w.dug, w.part)
            mesh?.traverse(c => { const m = c as Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; m.userData.__keepShadowDef = true; m.userData.userSelectable = false } })
            if (mesh) this.root.add(mesh)
            this._squares.set(k, {of, mesh})
            some = true
        }
        return some
    }
    /** the ground moved there: the rock on it is made again where it is now */
    lift([x0, z0, x1, z1]: Area) {
        for (const [k, o] of this._squares) { const [, i, j] = k.split(' ').map(Number); if ((i + 1) * SQUARE + 3 < x0 || i * SQUARE - 3 > x1 || (j + 1) * SQUARE + 3 < z0 || j * SQUARE - 3 > z1) continue; o.of = '' }
        return this._make(false)
    }
    private _away(o: Object3D | null) { o?.removeFromParent(); o?.traverse(c => { (c as Mesh).geometry?.dispose() }) }

    /** the plants of the thickets, to be drawn with the woods; and here and there a green tuft at a rock's foot */
    plants(): Still[] {
        const out: Still[] = [], G = 0.62, open = (x: number, z: number) => this._dug.every(([a, b, r]) => Math.hypot(x - a, z - b) > r)
        const over = (l: Dab[], more: number, f: (i: number, j: number) => void) => { const done = new Set<string>(); for (const [x, z, r] of l) for (let i = Math.floor((x - r - more) / G); i <= (x + r + more) / G; i++) for (let j = Math.floor((z - r - more) / G); j <= (z + r + more) / G; j++) { const k = i + ' ' + j; if (!done.has(k)) { done.add(k); f(i, j) } } }
        const put = (of: string, x: number, z: number, size: number, q: number) => { out.push({id: -1 - out.length, look: `berry.tuft-${of}.${Math.floor(q * 2.999)}`, x, z, y: this._ground(x, z), size, turn: q * 6.28}) }
        for (const [kind, l] of this._dabs) {
            const t = THICKETS[kind]
            over(l, t ? 1 : 1.5, (i, j) => {
                const q = hash(i, j, 1), q2 = hash(j, i, 2), q3 = hash(i, j, 3), x = (i + q * 0.9) * G, z = (j + q2 * 0.9) * G
                if (!t && q3 > 0.12) return
                const d = inside(l, x, z, t ? 4 : ROCKS[kind].seed)
                if (!t) { if (d < 0.1 && d > -0.9 && open(x, z)) put('green', x, z, 0.8 + q * 0.7, q2); return }
                const own = t.tufts.find(o => d > o[1])
                if (own && q3 < own[2] && open(x, z)) put(own[0], x, z, 0.75 + q2 * 0.4 + Math.min(0.35, Math.max(0, d) * 0.12), q)
            })
        }
        return out
    }

    /** the places one can gather at, in all that is painted: what each gives */
    places(): {kind: Extract<Gives, 'stone' | 'ore' | 'berry'>, x: number, z: number}[] {
        const out = new Map<string, {kind: 'stone' | 'ore' | 'berry', x: number, z: number}>()
        for (const [kind, l] of this._dabs) for (const [a, b, r] of l) for (let i = Math.floor((a - r) / PLACE); i <= Math.ceil((a + r) / PLACE); i++) for (let j = Math.floor((b - r) / PLACE); j <= Math.ceil((b + r) / PLACE); j++) {
            const key = i + ' ' + j, x = i * PLACE, z = j * PLACE, k = ROCKS[kind] as Rock | undefined
            if (!out.has(key) && inside(l, x, z, k?.seed ?? 4) > 0.45) out.set(key, {kind: k ? gives(l, k, x, z) : 'berry', x, z})
        }
        return [...out.values()]
    }
    /** whether a place is under rock or in a thicket */
    under(x: number, z: number) { for (const [kind, l] of this._dabs) if (inside(l, x, z, ROCKS[kind]?.seed ?? 4) > -0.2) return true; return false }
}
