import {Matrix4, type Mesh, Object3D} from 'threepipe'
import {Bunch, type BunchPart} from './bunch.js'
import {GARDEN, gardenThing} from '../things/garden.js'
import {HOUSE, PLOT} from './own-home.js'
import {layoutNow, type Piece} from './plot.js'
import {barnOf, plotLike, plotMaker} from './preview.js'
import type {Table} from './table.js'
import {newHouse} from './town.js'

// A home as it is while its numbers change: every piece the real one, all the time. What is new springs up out of the ground, what
// has no room any more draws in, the rest goes along. Only the house itself takes a moment to be built (the kit): until the next
// one is there the last one is stretched to its size.

interface One {it: Object3D, p: Piece, k: number, v: number, want: number, x: number, z: number, vx: number, vz: number, /** as large as it is made */ size: number, by: string, /** drawn with the others of the garden (bunch.ts) */ parts?: BunchPart[]}
const HOUSES = ['plan', 'width', 'depth', 'floors', 'height', 'rise', 'wealth', 'age', 'condition', 'progress', 'seed']

export class LiveHome {
    readonly root = new Object3D()
    private _make: Awaited<ReturnType<typeof plotMaker>> | null = null
    private _all = new Map<string, One>()
    private _house: {it: Object3D, key: string, size: [number, number, number]} | null = null
    private _barn: Object3D | null = null
    private _coming: Promise<void> | null = null
    /** where its corn stands, as it is laid out now: middle, width, depth (its own metres) */
    corn: Piece[] = []
    /** as it is laid out now */
    pieces: Piece[] = []
    /** all of its garden, but for its trees, in two drawings */
    private _bunch = new Bunch()
    /** what steps aside there (gardens.ts) */
    room: (pieces: Piece[]) => string[] = () => []
    /** the room there is may be another */
    asks() { this._plan = '' }
    /** what is new is there at once */
    calm = false
    /** something new springs up on it */
    sprung?: (name: string) => void

    constructor(private _t: Table) { this.root.name = 'Home'; this.root.add(this._bunch.root) }
    private _warm = 0
    /** Its garden is drawn so, too small to be seen, for a few pictures, before anybody pulls a home: the first of it had its shaders made, and that
     * held the hand up for a tenth of a second. True: it is done */
    warms(into: Object3D, x: number, y: number, z: number): boolean {
        if (this._warm > 3) return true
        const at = new Matrix4().makeScale(1e-4, 1e-4, 1e-4).setPosition(x, y, z), r = this._bunch.root
        if (!this._warm++) { this._bunch.set('warm', gardenThing('pots', 0), at); into.add(r) }
        if (this._warm > 3) { this._bunch.take('warm'); this.root.add(r) }
        return false
    }
    /** all that takes time the first time */
    async warm(own: Table) { this._make ??= await plotMaker(this._t); this._barn ??= await barnOf(this._t); await this._build(own) }
    /** another home from now on: what it was made of for the last one is let go */
    async take(own: Table) {
        const n = ++this._takes
        for (const [id, o] of this._all) { o.it.removeFromParent(); if (o.by) o.it.traverse(c => { (c as Mesh).geometry?.dispose() }); if (id === 'House') o.it.clear() }
        this._all.clear()
        this._bunch.clear()
        this._drop()
        this.calm = true
        await this.warm(own)
        if (n === this._takes) this.update(own, 0)
    }
    private _takes = 0
    /** what it was laid out for */
    private _plan = ''
    private _drop() {
        const was = this._house
        this._house = null
        if (!was) return
        was.it.removeFromParent()
        // (all of them first: one that is let go leaves its place in the tree)
        const all: Object3D[] = []
        was.it.traverse(c => { all.push(c) })
        for (const c of all) if ((c as unknown as {isBatchedMesh?: boolean}).isBatchedMesh) (c as unknown as {dispose(): void}).dispose(); else (c as Mesh).geometry?.dispose()
    }
    get ready() { return !!this._make && !!this._house }
    /** the house is being built */
    get busy() { return !!this._coming }
    private _key(own: Table) { return HOUSES.map(k => own.get(HOUSE).settings![k].value).join() }
    private _size(own: Table): [number, number, number] { const n = (k: string) => own.number(HOUSE, k); return [n('width'), 0.55 + n('height') * n('floors') + n('rise'), n('depth')] }
    private _build(own: Table) {
        const key = this._key(own), size = this._size(own), n = this._takes
        return newHouse(own, HOUSE).then(it => {
            if (n !== this._takes) return
            this._drop()
            this._house = {it, key, size}
            this._all.get('House')?.it.add(it)
        })
    }
    /** `own`: its numbers now; `dt`: seconds since the last time. Whether anything of it still moves */
    update(own: Table, dt: number): boolean {
        if (!this._make) return true
        if (this._house && this._house.key !== this._key(own) && !this._coming) this._coming = this._build(own).catch(e => { console.warn('home:', e) }).finally(() => { this._coming = null })
        const plan = plotLike(own, PLOT), key = JSON.stringify(plan)
        if (key !== this._plan) { const p = layoutNow(plan); if (p.length) { const not = this.room(p); this.pieces = not.length ? p.filter(q => !not.includes(q.id!)) : p; this._plan = key } }
        const {pieces} = this, seen = new Set<string>(), count = new Map<string, number>()
        this.corn = pieces.filter(p => p.name === 'Corn')
        for (const p of pieces) {
            if (p.name === 'Corn') continue
            // (the same one as before: the same kind, as many of them before it)
            const n = count.get(p.name) ?? 0, id = p.name === 'House' || p.name === 'Barn' ? p.name : p.id ?? p.name + n, sort = p.look === undefined || p.name === 'fruit' ? null : p.name === 'Bed' ? 'bed' : p.name in GARDEN ? p.name : null
            count.set(p.name, n + 1)
            seen.add(id)
            // (a fence, a path: cut to another length)
            const by = p.name === 'Fence' || p.name === 'Path' ? p.wide.toFixed(1) + p.deep.toFixed(1) : ''
            let o = this._all.get(id)
            if (!o) {
                const it = p.name === 'House' || p.name === 'Barn' || sort ? new Object3D() : this._make(p, p.k ?? n + 1)
                if (!it) continue
                if (p.name === 'House' && this._house) it.add(this._house.it)
                if (p.name === 'Barn' && this._barn) it.add(this._barn)
                this._all.set(id, o = {it, p, k: this.calm ? 1 : 0, v: 0, want: 1, x: p.x, z: p.z, vx: 0, vz: 0, size: sort ? p.size ?? 1 : it.scale.x, by, ...sort ? {parts: gardenThing(sort, p.look!)} : {}})
                if (!sort) this.root.add(it)
                if (!this.calm && p.name !== 'Fence') this.sprung?.(p.name)
            } else if (o.by !== by) {
                const it = this._make(p, p.k ?? n + 1)!
                o.it.removeFromParent()
                o.it.traverse(c => { (c as Mesh).geometry?.dispose() })
                o.it = it
                o.by = by
                this.root.add(it)
            }
            o.p = p
            o.want = 1
            if (sort) { o.it.rotation.y = p.turn ?? (p.deep > p.wide ? Math.PI / 2 : 0); o.size = sort === 'hedge' ? 1 : p.size ?? 1 }
        }
        let moves = this.busy
        const steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps
        for (const [id, o] of this._all) {
            if (!seen.has(id)) o.want = 0
            const fixed = !!o.by
            for (let k = 0; k < steps; k++) {
                o.v += ((o.want ? 260 : 420) * (o.want - o.k) - (o.want ? 17 : 34) * o.v) * h
                o.k += o.v * h
                if (fixed) { o.x = o.p.x; o.z = o.p.z } else { o.vx += (300 * (o.p.x - o.x) - 30 * o.vx) * h; o.vz += (300 * (o.p.z - o.z) - 30 * o.vz) * h; o.x += o.vx * h; o.z += o.vz * h }
            }
            if (!o.want && o.k < 0.03) { o.it.removeFromParent(); this._bunch.take(id); this._all.delete(id); continue }
            if (Math.abs(o.want - o.k) + Math.abs(o.v) + Math.abs(o.vx) + Math.abs(o.vz) > 0.004) moves = true
            // (up out of the ground: its height goes before its width)
            const k = Math.max(0.001, o.k), wide = id === 'House' || o.by ? 1 : Math.min(1.1, 0.4 + 0.6 * k)
            o.it.position.set(o.x, 0, o.z)
            o.it.scale.set(o.size * wide, o.size * k, o.size * wide)
            if (o.parts) { if (o.p.name === 'hedge') o.it.scale.x *= o.p.size ?? 1; if (o.p.y) o.it.position.y = o.p.y; o.it.updateMatrix(); this._bunch.set(id, o.parts, o.it.matrix) }
        }
        const house = this._house, on = this._all.get('House')
        if (house && on) { const [w, y, d] = this._size(own); on.it.scale.set(w / house.size[0], y / house.size[1] * Math.max(0.001, on.k), d / house.size[2]) }
        return moves
    }
}
