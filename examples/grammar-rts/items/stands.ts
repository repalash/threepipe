import {type BufferGeometry, type LOD, type Material, Matrix4, type Mesh, type Object3D, Vector3} from 'threepipe'
import type {Kind, Layer, One, Part} from '../field/many.js'
import {Many} from '../field/many.js'
import {COARSE, farther, farthering, FROM, simpler, sparser} from './afar.js'
import {moves} from '../looklab/stuff.js'
import type {Piece} from './buildings.js'
import {UNSEEN} from './pick.js'

// What stands whole: homes and their gardens, halls, sheds, and the first things of a place. All of it is drawn with all else there
// is many of (field/many.ts): what stands in many gardens alike, a bush, a bed, a barrel, is a kind that is there once; what one home
// has for itself, its house and its fence, is a kind of its own, made simpler with the distance when somebody looks at it from there.

/** a thing as its maker left it, in pieces */
export interface Whole {pieces: Piece[], /** how high it is */ high: number}
/** how large a piece must be to be seen from there (square metres, the two longer sides of its box) */
export const LEAST = {light: 0, far: 0.35, off: 0.9}
const v = new Vector3()
/** how far off a piece is still seen; what reaches highest always */
const most = (m: Whole, p: Piece) => { const [a, b] = p.box.getSize(v).toArray().sort((x, y) => y - x), big = a * b; return p.box.max.y > m.high * 0.8 || big > LEAST.off ? Infinity : big > LEAST.far ? FROM.off : FROM.far }

/** a piece that stands in many places, from near to far */
const shapes = ({geometry: g, material}: Part) => g.userData.far && moves(material) ? [g, g, g.userData.far as BufferGeometry, g.userData.far as BufferGeometry, sparser(g.userData.far as BufferGeometry, true)] : g.userData.leaf ? (['near', 'light', 'far', 'off', 'dot'] as const).map(h => simpler(g, h)) : [g, g, farther({geometry: g, material}, COARSE.far), farther({geometry: g, material}, COARSE.off), farther({geometry: g, material}, COARSE.off)]

/** how a whole thing is drawn: what it has for itself, what others have too, and what cannot be drawn so */
interface Drawn {own: Kind | null, with_: {kind: Kind, matrix: Matrix4, most: number}[], apart: Piece[], high: number}
/** in every piece; simpler; its shape alone */
const FAR_OWN = [FROM.far, 300, Infinity], FAR_WITH = [FROM.light, 140, 300, FROM.dot, Infinity]

export class Stands {
    private _layer: Layer
    private _drawn = new WeakMap<Whole, Drawn>()
    private _kinds = new WeakMap<BufferGeometry, Map<Material, Kind | null>>()
    private _there = new Map<string, {of: Whole, place: string}>()
    constructor(private _many: Many, name: string) { this._layer = _many.layer(name) }

    /** a piece that stands in many places */
    private _kind(p: Piece): Kind | null {
        let by = this._kinds.get(p.geometry)
        if (!by) this._kinds.set(p.geometry, by = new Map())
        let k = by.get(p.material)
        if (k === undefined) by.set(p.material, k = Many.can(p) ? this._many.kind(shapes(p).map(geometry => [{geometry, material: p.material}])) : null)
        return k
    }
    /** what it is drawn by: worked out once */
    drawn(m: Whole): Drawn {
        let d = this._drawn.get(m)
        if (d) return d
        const own: Piece[] = [], with_: Drawn['with_'] = [], apart: Piece[] = []
        for (const p of m.pieces) {
            // (one turned inside out is laid down so, by itself)
            const k = (p.geometry.userData.many || p.geometry.userData.leaf || p.geometry.userData.far) && p.matrix.determinant() > 0 ? this._kind(p) : null
            if (k) with_.push({kind: k, matrix: p.matrix, most: most(m, p)}); else (Many.can(p) ? own : apart).push(p)
        }
        const make = function* (level: number): Generator<void, Part[]> {
            if (!level) return own
            const out: Part[] = []
            for (const p of own) { out.push({...p, geometry: yield* farthering(p, level === 1 ? COARSE.far : COARSE.off)}); yield }
            return out
        }
        d = {own: own.length ? this._many.large(Math.max(...own.map(Many.reach)), 3, make) : null, with_, apart, high: m.high}
        this._drawn.set(m, d)
        return d
    }
    /** It stands there now, looking so (told again each time: nothing is done if it did already); whether it can be seen yet */
    set(key: string, m: Whole, place: Matrix4): boolean {
        const d = this.drawn(m), was = this._there.get(key), at = place.elements.map(n => +n.toFixed(4)).join(), ready = !d.own || Many.has(d.own)
        if (was?.of !== m || was.place !== at) {
            if (was && was.of !== m) this._gone(was.of, key)
            this._there.set(key, {of: m, place: at})
            this._layer.set(key + ' own', d.own ? [{kind: d.own, at: place.elements}] : [], FAR_OWN)
            const q = new Matrix4()
            this._layer.set(key + ' with', d.with_.map((w): One => ({kind: w.kind, at: q.multiplyMatrices(place, w.matrix).toArray(), most: w.most})), FAR_WITH)
        }
        return ready
    }
    /** What it will look like is laid down before it stands there; whether it is. `now`: one looks at it, so as it should be from there; else its
     * simplest shape is enough, till it comes into the picture */
    ahead(m: Whole, away = 0, now = false): boolean { const {own} = this.drawn(m); if (!own || Many.has(own)) return true; this._many.want(own, now ? FAR_OWN.findIndex(f => away < f) : FAR_OWN.length - 1, away); return false }
    /** it does not stand there any more */
    take(key: string) { const was = this._there.get(key); if (!was) return; this._there.delete(key); this._layer.set(key + ' own', [], []); this._layer.set(key + ' with', [], []); this._gone(was.of, key) }
    /** (its shapes are given back when nobody else looks so) */
    private _gone(m: Whole, key: string) { for (const [k, o] of this._there) if (k !== key && o.of === m) return; const {own} = this.drawn(m); if (own) this._many.drop(own) }
    /** what it looks like there now */
    of(key: string) { return this._there.get(key)?.of }
    has(key: string) { return this._there.has(key) }
    keys() { return this._there.keys() }
    set on(on: boolean) { this._layer.on = on }
    clear() { for (const k of [...this._there.keys()]) this.take(k) }
}

/** each mesh that is drawn of a thing; of leaves that have several for near and far the first, whichever is on show. `all`: each of those too */
function shownOf(o: Object3D, f: (m: Mesh) => void, all = false) {
    if (!o.visible) return
    if ((o as Mesh).isMesh) f(o as Mesh)
    const levels = (o as LOD).isLOD ? (o as LOD).levels : null
    if (levels) for (const l of all ? levels : levels.slice(0, 1)) f(l.object as Mesh)
    else for (const c of o.children) shownOf(c, f, all)
}
/** The first things of a place are objects of their own: they are moved, hidden, and bend out of the way. While one only stands, it is drawn
 * as all else that stands, and itself is not; as soon as anything of it is other than it was it is drawn by itself again, until it rests */
export class Resting {
    private _all = new Map<Object3D, {sign: string, since: number, key: string, of: Whole | null, hidden: Mesh[]}>()
    private _n = 0
    constructor(private _stands: Stands, private _pieces: (o: Object3D) => Whole) {}
    /** what of it is drawn, and where */
    private _sign(o: Object3D): string {
        let s = ''
        o.updateWorldMatrix(true, true)
        shownOf(o, m => { const e = m.matrixWorld.elements; s += m.geometry.id + ',' + (m.material as Material).id + ',' + (m as unknown as {count?: number}).count + ',' + (e[0] + e[2] * 3 + e[5] * 5 + e[9] * 7).toFixed(3) + ',' + e[12].toFixed(2) + ',' + e[13].toFixed(3) + ',' + e[14].toFixed(2) + ';' })
        return s
    }
    private _shown(o: Object3D): boolean { for (let c: Object3D | null = o; c; c = c.parent) if (!c.visible) return false; return true }
    /** it is moving, or will be: by itself from now on, until it rests */
    loose(o: Object3D) { const r = this._all.get(o); if (!r) return; r.since = performance.now(); r.sign = ''; this._out(r) }
    private _out(r: {key: string, of: Whole | null, hidden: Mesh[]}) { for (const m of r.hidden) m.layers.set(0); r.hidden = []; if (r.of) this._stands.take(r.key); r.of = null }
    /** some times a second: `all` that stand there now; whether anything changed */
    step(all: Object3D[], now = performance.now()): boolean {
        const there = new Set(all)
        let changed = false
        for (const [o, r] of this._all) if (!there.has(o)) { this._out(r); this._all.delete(o); changed = true }
        for (const o of all) {
            let r = this._all.get(o)
            if (!r) this._all.set(o, r = {sign: '', since: now, key: 'first ' + this._n++, of: null, hidden: []})
            const sign = this._shown(o) ? this._sign(o) : ''
            if (sign !== r.sign) { r.sign = sign; r.since = now; if (r.of) changed = true; this._out(r); continue }
            if (!sign || r.hidden.length || now - r.since < 400) continue
            r.of ??= this._pieces(o)
            // (what cannot be drawn with the others stays as it is)
            if (!this._stands.set(r.key, r.of, o.matrixWorld)) continue
            const no = new Set<unknown>(this._stands.drawn(r.of).apart.map(p => p.material))
            shownOf(o, m => { if (!no.has(m.material)) { m.layers.set(UNSEEN); r.hidden.push(m) } }, true)
            changed = true
        }
        return changed
    }
    clear() { for (const r of this._all.values()) this._out(r); this._all.clear() }
}
