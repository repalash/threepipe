import {type Kind, type Layer, Many, type One} from '../field/many.js'
import {COARSE, farther} from '../items/afar.js'
import {Box3, InstancedMesh, type Material, Matrix4, type Mesh, Object3D, Quaternion, Vector3} from 'threepipe'
import {bridge, deckAt, type Span} from './bridges.js'
import {FURNITURE} from './furniture.js'
import {gardenThing} from './garden.js'
import {shadowOf} from './life.js'
import {Kit, stream} from './kit.js'
import {OUTDOOR} from './outdoor.js'
import {STORYBOOK} from './parts.js'

// Things one puts on the land in the sandbox: a well, a stall, a boat, a bridge, a table. Each is made once for each of its few looks and
// drawn as often as it stands there. What they are, where they may stand; where they stand is the game's (play/edit.ts puts them).

/** one that stands there: which, where, turned how, which of its looks */
export interface Placed {id: number, item: string, x: number, z: number, turn: number, seed: number}
export interface Sort {name: string, /** out of doors, over water, in a room */ of: 'yard' | 'way' | 'room', /** how far round its middle it reaches, how high it is (metres) */ wide: number, up: number, /** bare ground under it: so far round */ bare?: number, /** it stands in water */ wet?: boolean, /** it is what stands in gardens too (garden.ts) */ garden?: string}
const Y = (name: string, wide: number, up: number, bare = 0): Sort => ({name, of: 'yard', wide, up, bare}), R = (name: string, wide: number, up: number): Sort => ({name, of: 'room', wide, up, bare: wide * 0.75})
const G = (name: string, garden: string, wide: number, up: number, bare = 0): Sort => ({name, of: 'yard', wide, up, bare, garden})
export const THINGS: Record<string, Sort> = {
    'stone-bridge': {name: 'Stone bridge', of: 'way', wide: 3, up: 2, wet: true}, 'timber-bridge': {name: 'Timber bridge', of: 'way', wide: 3, up: 2, wet: true}, 'boat': {name: 'Rowing boat', of: 'way', wide: 1.9, up: 0.9, wet: true},
    'well': Y('Well', 1.3, 2.8, 1.2), 'stall': Y('Market stall', 1.7, 2.6, 1.5), 'campfire': Y('Campfire', 1.5, 0.8, 1.5), 'signpost': Y('Signpost', 0.5, 2.5, 0.3), 'bench': Y('Bench', 0.9, 1), 'cart': Y('Cart', 1.6, 1.3), 'barrels': Y('Barrels', 0.9, 1, 0.7), 'crates': Y('Crates', 0.9, 0.9, 0.7),
    'woodpile': Y('Wood pile', 1.2, 1.4, 1), 'laundry': Y('Washing line', 1.8, 2.1), 'garden': Y('Vegetable beds', 1.6, 1.1, 1.3), 'hay': Y('Hay', 0.9, 1.7, 0.8),
    'vegetables': G('Vegetable rows', 'rows', 1.8, 0.6, 1.4), 'beans': G('Bean poles', 'beans', 1.5, 2, 1.1), 'flowers': G('Flowers', 'border', 0.9, 0.8, 0.6), 'sunflowers': G('Sunflowers', 'tall', 0.85, 1.9, 0.5), 'arch': G('Flower arch', 'arch', 1.15, 2.5), 'pots': G('Flower pots', 'pots', 0.5, 0.8), 'garden-table': G('Garden table', 'table', 1.2, 1, 1), 'hives': G('Beehives', 'hives', 1.15, 1.2), 'hen-house': G('Hen house', 'coop', 1.45, 1.9, 1.5), 'chopping-block': G('Chopping block', 'chop', 0.95, 1, 0.8),
    'table': R('Table and chairs', 1.1, 1), 'bed': R('Bed', 1.2, 1), 'wardrobe': R('Wardrobe', 0.7, 2.1), 'dresser': R('Dresser', 0.8, 2.1), 'shelf': R('Bookshelf', 0.6, 2.1), 'desk': R('Desk', 0.8, 1), 'settle': R('Settle', 0.75, 1.2), 'counter': R('Kitchen counter', 0.95, 1.2), 'washstand': R('Washstand', 0.55, 1.6),
    'nightstand': R('Nightstand', 0.35, 0.8), 'chest': R('Chest', 0.55, 0.6), 'easel': R('Easel', 0.55, 1.75), 'hearth': R('Hearth', 1.1, 2.6), 'fireplace': R('Fireplace', 0.75, 2.6), 'goods': R('Shop shelves', 0.95, 2.2), 'till': R('Shop counter', 1.25, 1.4), 'sacks': R('Sacks', 0.55, 0.65),
}
export const isBridge = (item: string) => item === 'stone-bridge' || item === 'timber-bridge'
/** each has so many looks (another load, another colour) */
export const LOOKS = 4
/** what it needs to know of the land */
export interface Land {height(x: number, z: number): number, /** how high water stands there (null: it is dry) */ water(x: number, z: number): number | null}

interface Made {parts: {geometry: Mesh['geometry'], material: Material}[], lights: Vector3[], smoke: Vector3[]}
const made = new Map<string, Made>()
const keep = (k: Kit): Made => ({parts: (k.build().children as Mesh[]).map(m => ({geometry: m.geometry, material: m.material as Material})), lights: k.lights, smoke: k.smoke})
function look(item: string, seed: number): Made {
    const n = seed % LOOKS, key = item + n
    let m = made.get(key)
    const {garden} = THINGS[item]
    if (!m && garden) made.set(key, m = {parts: gardenThing(garden, n), lights: [], smoke: []})
    if (!m) { const k = new Kit(), r = stream(11 + n * 7, item); if (item in OUTDOOR) OUTDOOR[item](k, r); else FURNITURE[item](k, r, {style: STORYBOOK, height: 2.6}); made.set(key, m = keep(k)) }
    return m
}
/** How a bridge lies that is put there and looks that way: from bank to bank, wherever they are */
export function spanAt(land: Land, x: number, z: number, turn: number): Span {
    const c = Math.cos(turn), s = Math.sin(turn), at = (d: number): [number, number] => [x + s * d, z + c * d], wetAt = (d: number) => { const [a, b] = at(d), w = land.water(a, b); return w === null ? null : w - land.height(a, b) > 0.12 ? w : null }
    const end = (way: number) => { let d = 0, last = 0; for (; d < 17; d += 0.25) { if (wetAt(way * d) !== null) last = d; else if (d > last + 1.6) break } return last }
    const here = wetAt(0) !== null || [1, -1].some(w => [1, 2, 3].some(d => wetAt(w * d) !== null)), a = here ? end(-1) + 1.5 : 3.6, b = here ? end(1) + 1.5 : 3.6
    // (the same way to both ends from where it is put: its middle stays there)
    const half = Math.min(16, Math.max(3, a, b)), [ax, az] = at(-half), [bx, bz] = at(half), from = land.height(ax, az), to = land.height(bx, bz)
    let water = Infinity
    for (let d = -half; d <= half; d += 0.5) { const w = wetAt(d); if (w !== null) water = Math.min(water, w) }
    const low = Math.min(from, to), level = Number.isFinite(water) ? water : low - 0.9, up = Math.max(from, to, level + 0.5)
    return {length: half * 2, width: 2.4, from: Math.max(from, up - 1.2) + 0.12, to: Math.max(to, up - 1.2) + 0.12, rise: 0.35 + half * 0.085, water: level}
}
/** which way a bridge lies there by itself: the shortest from bank to bank (null: there is no water) */
export function across(land: Land, x: number, z: number): number | null {
    let best: number | null = null, short = Infinity
    if ([[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([a, b]) => land.water(x + a, z + b) === null)) return null
    for (let k = 0; k < 16; k++) { const s = spanAt(land, x, z, k * Math.PI / 16), long = s.length + Math.abs(s.from - s.to) * 2; if (long < short - 0.01) { short = long; best = k * Math.PI / 16 } }
    return best
}
function crossing(item: string, s: Span, seed: number): Made {
    const n = seed % LOOKS, key = [item, n, ...[s.length, s.from - s.water, s.to - s.water].map(v => v.toFixed(1))].join()
    let m = made.get(key)
    if (!m) { const k = new Kit(); bridge(k, stream(3 + n, item), item === 'stone-bridge' ? 'stone' : 'timber', {...s, from: s.from - s.water, to: s.to - s.water, water: 0}); made.set(key, m = keep(k)) }
    return m
}

const UP = new Vector3(0, 1, 0), ONE = new Vector3(1, 1, 1)
export class Things {
    readonly root = new Object3D()
    /** all that stand there */
    all: Placed[] = []
    /** in the hand: not drawn at its place */
    air = 0
    /** where light falls from them after dark, x, y, z each */
    lights: [number, number, number, number][] = []
    /** where nothing grows for them */
    bare: [x: number, z: number, wide: number][] = []
    private _next = 5e6
    private _drawn: InstancedMesh[] = []
    private _layer?: Layer
    private _kinds = new WeakMap<Mesh['geometry'], Map<Material, Kind | null>>()
    private _told = new Set<string>()
    constructor(private _land: Land, /** they are drawn with all else there is many of (field/many.ts) */ private _many?: Many) { this.root.name = 'Things'; this._layer = _many?.layer('Things') }
    private _kind(part: {geometry: Mesh['geometry'], material: Material}): Kind | null {
        let by = this._kinds.get(part.geometry)
        if (!by) this._kinds.set(part.geometry, by = new Map())
        let k = by.get(part.material)
        if (k === undefined) by.set(part.material, k = Many.can(part) ? this._many!.kind([[part], [{...part, geometry: farther(part, COARSE.far)}], [{...part, geometry: farther(part, COARSE.off)}]]) : null)
        return k
    }
    /** whether they are there at all */
    update(on: boolean) { if (this._layer) this._layer.on = on && this.root.visible }

    get(id: number) { return this.all.find(o => o.id === id) }
    /** one more: it, with its number (or the one it had) */
    put(o: Omit<Placed, 'id'>, id = this._next++): Placed { const p = {...o, id}; this._next = Math.max(this._next, id + 1); this.all.push(p); this.draw(); return p }
    take(id: number) { this.all = this.all.filter(o => o.id !== id); this.draw() }
    set(all: Placed[]) { this.all = all.map(o => ({...o})); this._next = Math.max(this._next, ...all.map(o => o.id + 1)); this.air = 0; this.draw() }
    /** the floor one walks on there (null: no bridge) */
    deck(x: number, z: number): number | null {
        for (const o of this.all) if (isBridge(o.item)) { const s = spanAt(this._land, o.x, o.z, o.turn), dx = x - o.x, dz = z - o.z, c = Math.cos(o.turn), n = Math.sin(o.turn), along = dx * n + dz * c; if (Math.abs(along) <= s.length / 2 && Math.abs(dx * c - dz * n) < s.width / 2 + 0.2) return deckAt(s, along) }
        return null
    }
    /** what one is made of there, and how high it stands */
    of(item: string, seed: number, x: number, z: number, turn: number): Made & {y: number} {
        if (isBridge(item)) { const s = spanAt(this._land, x, z, turn); return {...crossing(item, s, seed), y: s.water} }
        const h = this._land.height(x, z), w = THINGS[item].wet ? this._land.water(x, z) : null
        // (a boat lies as deep in the water as it does)
        return {...look(item, seed), y: w !== null && w > h ? Math.max(h, w - 0.02) : h}
    }
    /** drawn anew: something was put, taken, moved, or the ground under them changed */
    draw() {
        for (const m of this._drawn) { m.removeFromParent(); m.dispose() }
        this._drawn = []
        this.lights = []
        this.bare = []
        const told = new Map<string, One[]>(), by = new Map<Mesh['geometry'], {material: Material, at: Matrix4[]}>(), q = new Quaternion(), p = new Vector3()
        for (const o of this.all) {
            if (!THINGS[o.item]) continue
            const {bare} = THINGS[o.item]
            if (bare && o.id !== this.air) this.bare.push([o.x, o.z, bare])
            if (o.id === this.air) continue
            // (no grass through a bridge's floor)
            if (isBridge(o.item)) { const half = spanAt(this._land, o.x, o.z, o.turn).length / 2; for (let d = -half; d <= half + 0.1; d += half / 4) if (Math.abs(d) > half * 0.4) this.bare.push([o.x + Math.sin(o.turn) * d, o.z + Math.cos(o.turn) * d, 1.35]) }
            const m = this.of(o.item, o.seed, o.x, o.z, o.turn), at = new Matrix4().compose(p.set(o.x, m.y, o.z), q.setFromAxisAngle(UP, o.turn), ONE)
            for (const part of m.parts) { const kind = this._many && !isBridge(o.item) ? this._kind(part) : null; if (kind) { const key = String(o.id), l = told.get(key), one = {kind, at: at.toArray()}; if (l) l.push(one); else told.set(key, [one]); continue } let l = by.get(part.geometry); if (!l) by.set(part.geometry, l = {material: part.material, at: []}); l.at.push(at) }
            if (m.lights.length) { const l = m.lights.reduce((s, v) => s.add(v), new Vector3()).divideScalar(m.lights.length).applyMatrix4(at); this.lights.push([l.x, l.y, l.z, o.item === 'campfire' ? 1.1 : Math.min(0.7, 0.35 + 0.1 * m.lights.length)]) }
        }
        for (const key of this._told) if (!told.has(key)) this._layer?.set(key, [], [])
        for (const [key, l] of told) this._layer?.set(key, l, [105, 300, Infinity])
        this._told = new Set(told.keys())
        for (const [g, {material, at}] of by) {
            const m = new InstancedMesh(g, material, at.length)
            at.forEach((a, k) => { m.setMatrixAt(k, a) })
            m.name = 'Things'
            m.castShadow = m.receiveShadow = true
            const shadow = shadowOf(material)
            if (shadow) m.customDepthMaterial = shadow
            m.userData.__keepShadowDef = true
            m.userData.userSelectable = false
            m.computeBoundingSphere()
            this._drawn.push(m)
            this.root.add(m)
        }
        this.changed()
    }
    changed: () => void = () => { /* the page's */ }
    /** whether a house that was built is there itself, not its garden */
    solid: (x: number, z: number) => boolean = () => true
    /** a picture of one by itself */
    static alone(item: string): Object3D {
        const o = new Object3D(), m = isBridge(item) ? crossing(item, {length: 9, width: 2.4, from: 0.8, to: 0.8, rise: 0.8, water: 0}, 0) : look(item, 0)
        for (const p of m.parts) { const i = new InstancedMesh(p.geometry, p.material, 1); i.setMatrixAt(0, new Matrix4()); i.castShadow = i.receiveShadow = true; o.add(i) }
        const b = new Box3().setFromObject(o)
        o.position.y = -b.min.y
        // (its front to the one who looks; the page draws it where it is, and moves nothing itself)
        if (!isBridge(item)) o.rotation.y = Math.PI
        o.updateMatrixWorld(true)
        return o
    }
}
