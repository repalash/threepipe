import {BoxGeometry, Mesh, Object3D, type ThreeViewer, TorusGeometry, UnlitMaterial} from 'threepipe'
import {both, box, circle, type Outline} from '../field/border.js'
import type {Field} from '../field/field.js'
import {Folk, People} from '../field/people.js'
import {Match, type Source, type Standing, type What} from '../play/match.js'
import type {Box} from '../sim/world.js'
import {OF_GAME, type Place, PLACES, ROUND, THERE, WALKERS, YARD} from './places.js'
import {hallFloor} from './hall.js'
import type {Piece} from './plot.js'
import {hold, plotPieces, preview} from './preview.js'
import {sketches, sketchOf} from './sketch.js'
import type {Item, Table} from './table.js'
import {GROVE} from './town.js'

// The game so far: the field, and on it all that has left scratch, each at its place. Nothing here says what is in: the
// stages do (Palash moves them), and `sync` puts in and takes out by them. The places are the approved cottage scene's
// (looklab/scene.ts: its x + 1, its z - 3), the cottage on the flat of the land.

/** where a thing stands no grass grows through it: its own shape about 0, 0, and how far that reaches */
const CLEAR: Record<string, [Outline, number]> = {
    'berry-bush': [circle(0, 0, 0.4), 0.6], 'stone-outcrop': [circle(0, 0, 1.3), 1.5],
    'cabbage-bed': [box(0, 0, 3.05, 1.95), 2],
    'water-barrel': [both(circle(0, -0.4, 0.36), circle(0, 0.4, 0.36)), 1], 'wood-pile': [box(0, 0, 1.4, 1.45), 1.2], 'flower-pot': [circle(0, 0, 0.28), 0.5],
}
/** a shape put at a place, turned as a thing there is */
const put = (of: Outline, [x, z, turn = 0]: Place): Outline => { const c = Math.cos(turn), s = Math.sin(turn); return (a, b) => of(c * (a - x) - s * (b - z), s * (a - x) + c * (b - z)) }

/** plants beside the bushes and the trees: what grows is what they are */
const GREEN = ['wild-flower', 'grass-tuft', 'flower-pot', 'cabbage-bed']

/** what one can gather from what stands: how wide it is, and, of a thing of many, where each is */
const GIVES: Record<string, {what: What, amount: string, wide: number, parts?: [x: number, z: number, size: number, turn: number][]}> = {
    'small-tree': {what: 'wood', amount: 'tree', wide: 0.9}, 'tree-grove': {what: 'wood', amount: 'tree', wide: 0.9, parts: GROVE}, 'berry-bush': {what: 'food', amount: 'bush', wide: 1.7}, 'stone-outcrop': {what: 'stone', amount: 'outcrop', wide: 3.2},
}
/** how much of its corner of a plot a thing itself takes (metres): one walks round it, not round the corner */
const STANDS: Record<string, number> = {'Tree': 0.9, 'Bench': 1.7, 'Barrels': 1.5, 'Wood pile': 2.2}

export class Game {
    readonly root = new Object3D()
    /** those moved by hand, over the first ones */
    moved: Record<string, Place[]> = {}
    /** each thing as made: the first of them is it, the others its copies */
    private _ones = new Map<string, Object3D>()
    /** the pieces of each plot, as its grammar laid them out */
    private _plots = new Map<string, Piece[]>()
    /** what each thing was made by */
    private _by = new Map<string, string>()
    private _things = new Map<string, Object3D>()
    private _turn = 0
    private _folk?: Folk
    private _last = 0
    readonly play: Match
    /** what is not final is drawn as a sketch, else all is as made */
    drawn = true
    /** the sketch of each piece of each thing, made when first shown */
    private _sketches = new Map<string, Mesh>()
    private _start = ''
    private _rings: Mesh[] = []
    private _frame?: Object3D
    private _gone = ''

    constructor(private _viewer: ThreeViewer, private _field: Field, private _table: Table, private _stage: (i: Item) => string) {
        this.root.name = 'Game'
        _viewer.scene.addObject(this.root as any, {addToRoot: true})
        this.play = new Match((item, key) => _table.number(item, key), rule => this.has(rule), {yard: YARD, round: ROUND}, _table.number('map-shape', 'size'))
    }

    /** where all of a kind stand now */
    places(id: string): Place[] { return this.moved[id] ?? PLACES[id] ?? [] }

    /** out of scratch */
    has(id: string) { return this._stage(this._table.get(id)) !== 'scratch' }

    /** drawn as a sketch: not final, itself or by what it is a piece of */
    private _paper(id: string, of = id) { return this.drawn && ![id, of].some(i => this._table.items.has(i) && this._stage(this._table.get(i)) === 'final') }
    /** Each thing that stands here as made or as a sketch, piece by piece: a final hall in a fence that is none */
    async show(drawn = this.drawn) {
        this.drawn = drawn
        if (drawn) await sketches()
        for (const [id, all] of this._things) for (const c of all.children) {
            const pieces: Object3D[] = []
            c.traverse(o => { if (o !== c && o.userData.item) pieces.push(o) })
            for (const [k, p] of (pieces.length ? pieces : [c]).entries()) {
                const item = pieces.length ? p.userData.item as string : id, on = this._paper(item, id), key = id + ':' + k
                let sketch = p.children.find(o => o.userData.sketch)
                if (on && !sketch) {
                    let one = this._sketches.get(key)
                    const kind = this._table.get(item)
                    if (!one) this._sketches.set(key, one = sketchOf(p, ['bush', 'tree'].includes(kind.of ?? '') || GREEN.includes(item)))
                    p.add(sketch = one.clone())
                    sketch.updateMatrixWorld(true)
                }
                for (const o of p.children) o.visible = o === sketch ? on : !on
            }
        }
    }

    /** what stands in the world now, out of scratch, and how many of each */
    get standing(): [id: string, count: number][] { return Object.entries(PLACES).filter(([id]) => !OF_GAME.includes(id) && this.has(id)).map(([id]) => [id, this.places(id).length] as [string, number]).filter(([, n]) => n) }

    /** where in the game an item is seen: itself or, a part, in what is made of it; null: nowhere yet */
    seenIn(id: string): string | null {
        if (!this.has(id)) return null
        if (THERE.has(id) || PLACES[id]) return id
        for (const u of this._table.usedIn(id)) { const s = this.seenIn(u.id); if (s) return s }
        return null
    }

    /** where one of them is now (they walk about) */
    where(id: string): [number, number] | null { const p = WALKERS.includes(id) ? this.play.state.people.find(q => q.kind === id) : null; return p ? [p.x, p.z] : null }

    /** one of them, as it stands (null: not there) */
    one(id: string, k: number) { return this.has(id) ? this._things.get(id)?.children[k] ?? null : null }

    /** The game a moment further, and drawn; whether anything moves */
    move(now: number): boolean {
        const dt = (now - this._last) / 1000, play = this.play, s = play.state, f = this._field
        this._last = now
        if (!this.root.visible || !s.people.length && !s.town?.queue.length) { this._mark(); return false }
        play.step(dt)
        const t = this._table, look = ['skin-colour', 'hair-colour', 'coat-fabric', 'trouser-fabric'].map(id => JSON.stringify(t.get(id).settings)).join() + t.number('villager', 'women')
        this._folk?.draw(play, (x, z) => f.land.height(x, z), look, kind => this._paper(kind))
        this._mark()
        // what is gathered up is gone
        const gone = s.sources.filter(o => o.left <= 0).map(o => o.id).join()
        if (gone !== this._gone) {
            this._gone = gone
            for (const o of s.sources) {
                const thing = this._things.get(o.item)?.children[o.index], part = GIVES[o.item].parts ? thing?.children[o.part] : thing
                if (part) part.visible = o.left > 0
            }
        }
        return true
    }

    /** a ring under each of those picked; a frame round the town centre */
    private _mark() {
        const chosen = this.play.chosen, s = this.play.state, yellow = () => new UnlitMaterial({color: '#ffd94a'}) as any
        while (this._rings.length < chosen.length) { const m = new Mesh(new TorusGeometry(0.55, 0.045, 6, 40).rotateX(Math.PI / 2), yellow()); this._rings.push(m); this.root.add(m) }
        this._rings.forEach((m, k) => {
            const p = chosen[k]
            m.visible = !!p
            if (p) { m.position.set(p.x, this._field.land.height(p.x, p.z) + 0.1, p.z); m.scale.setScalar(p.kind === 'scout' ? 2.2 : 1) }
        })
        const t = s.townPicked ? s.town : null
        if (t && !this._frame) { this._frame = new Object3D(); for (let k = 0; k < 4; k++) this._frame.add(new Mesh(new BoxGeometry(1, 0.05, 1), yellow())); this.root.add(this._frame) }
        if (this._frame) this._frame.visible = !!t
        if (t) {
            const w = t.wide + 1.4, d = t.deep + 1.4
            this._frame!.position.set(t.x, this._field.land.height(t.x, t.z) + 0.12, t.z)
            this._frame!.children.forEach((c, k) => { const along = k < 2, side = k % 2 ? 1 : -1; c.scale.set(along ? w + 0.14 : 0.14, 1, along ? 0.14 : d); c.position.set(along ? 0 : side * w / 2, 0, along ? side * d / 2 : 0) })
        }
    }

    /** the ground a house stands on: its walls and a little more */
    private _floor(id: 'town-hall' | 'cottage') { return {wide: this._table.number(id, 'width') + 0.75, deep: this._table.number(id, 'depth') + 0.75} }
    private _clearing(id: string): [Outline, number] | undefined { if (this._table.get(id).of === 'paving') { const w = this._table.number(id, 'wide') + 0.1, l = this._table.number(id, 'long') + 0.1; return [box(0, 0, w, l), Math.hypot(w, l) / 2 + 0.2] } const plot = this._plots.get(id); if (plot) { const flat = plot.filter(p => ['House', 'Path', 'Bed', 'Wood pile', 'Barrels'].includes(p.name)); const t = this._table, house = t.choice(id, 'house'), w = t.number(house, 'width'), d = t.number(house, 'depth'); return [flat.flatMap(p => p.name === 'House' ? (t.choice(house, 'plan') === 'hall' ? hallFloor(w, d) : [[0, 0, w + 0.7, d + 0.7]]).map(([x, z, a, b]) => box(p.x + x, p.z + z, a, b)) : [box(p.x, p.z, p.wide, p.deep)]).reduce(both), Math.hypot(this._table.number(id, 'wide'), this._table.number(id, 'deep')) / 2] } if (id !== 'cottage') return CLEAR[id]; const {wide, deep} = this._floor(id); return [box(0, 0, wide, deep), Math.hypot(wide, deep) / 2 + 0.3] }

    /** What stands at the start as buildings: the town centre, the cottage on its plot or by itself. What of it one walks round (a fence, to its gate), and where its door is */
    private _standing(): Standing[] {
        const out: Standing[] = []
        for (const id of ['town-centre', 'cottage-plot', 'cottage'] as const) if (this.has(id)) for (const [x, z, turn = 0] of this.places(id)) {
            const c = Math.cos(turn), n = Math.sin(turn), across = Math.abs(n) > 0.7, t = this._table, pieces = this._plots.get(id) ?? [], home = pieces.find(p => p.name === 'House')
            // (turned by quarters: as wide as it was deep)
            const at = (a: number, b: number, wide: number, deep: number): Box => { const mx = x + c * a + n * b, mz = z - n * a + c * b, w = (across ? deep : wide) / 2, d = (across ? wide : deep) / 2; return {x0: mx - w, z0: mz - d, x1: mx + w, z1: mz + d} }
            const {wide, deep} = this._floor(id === 'town-centre' ? 'town-hall' : 'cottage'), more = id === 'town-centre' ? 0 : id === 'cottage' ? 0.6 : 0, house = at(home?.x ?? 0, home?.z ?? 0, wide + more, deep + more)
            const solid = pieces.filter(p => !['Path', 'Flag', 'Bush', 'House'].includes(p.name)).map(p => { const own = STANDS[p.name]; return at(p.x, p.z, own ? Math.min(own, p.wide) : p.wide, own ? Math.min(own, p.deep) : p.deep) })
            const lot = pieces.length ? at(0, 0, t.number(id, 'wide'), t.number(id, 'deep')) : house, d = (house.z1 - house.z0) / 2 + 0.9
            out.push({type: id === 'town-centre' ? 'hall' : 'house', turn, lot, house, solid, door: [(house.x0 + house.x1) / 2 - n * (across ? (house.x1 - house.x0) / 2 + 0.9 : d), (house.z0 + house.z1) / 2 - c * d]})
        }
        return out
    }

    /** The game from its start: as many as the table says, all there is to gather full */
    begin() {
        const sources: Omit<Source, 'id'>[] = [], t = this._table, land = this._field.land, w = land.water
        for (const [item, g] of Object.entries(GIVES)) if (this.has(item)) this.places(item).forEach(([x, z, turn = 0], index) => {
            for (const [part, [a, b]] of (g.parts ?? [[0, 0, 1, 0]] as typeof GROVE).entries()) sources.push({item, index, part, what: g.what, wide: g.wide, left: t.number('gathering-rule', g.amount), x: x + Math.cos(turn) * a + Math.sin(turn) * b, z: z - Math.sin(turn) * a + Math.cos(turn) * b})
        })
        this.play.restart({
            villagers: this.has('villager') ? Math.round(t.number('villager', 'count')) : 0, scouts: this.has('scout') ? Math.round(t.number('scout', 'count')) : 0, sources, buildings: this._standing(),
            height: (x, z) => land.height(x, z), shut: w ? (x, z) => Math.abs(x - w.at[0]) < w.side / 2 && Math.abs(z - w.at[1]) < w.side / 2 && land.height(x, z) < w.level + 0.05 : undefined,
        })
        this._gone = '-'
    }

    /** The field and its things by the stages, as they are now; `all` false: the field by itself, whatever its parts' stages; `world`: without what is the game's own */
    async sync(all: boolean, world = false) {
        const me = ++this._turn, f = this._field, inside = Object.keys(PLACES).filter(id => all && !(world && OF_GAME.includes(id)) && id !== 'pond' && !WALKERS.includes(id) && this.has(id))
        f.grass.root.visible = !all || this.has('grass-blades')
        f.grains.root.visible = !all || this.has('sand-grains')
        f.compose({sand: !all || this.has('sand-soil'), pond: all && this.has('pond') && this.places('pond').length ? [this.places('pond')[0][0], this.places('pond')[0][1]] : null})
        for (const [id, o] of this._things) o.visible = inside.includes(id)
        for (const id of ['town-centre', 'cottage-plot']) if (this.has(id)) this._plots.set(id, await plotPieces(this._table, id)); else this._plots.delete(id)
        if (me !== this._turn) return
        f.clear(inside.flatMap(id => { const c = this._clearing(id); return c ? this.places(id).map(p => ({of: put(c[0], p), about: [p[0], p[1], c[1]] as [number, number, number]})) : [] }))
        if (all && !world) {
            if (!this._folk && (this.has('villager') || this.has('scout'))) {
                const p = new People(this._viewer)
                this._folk = new Folk(p, this._table)
                this.root.add(p.root)
            }
            // what the game starts with has changed: it begins again
            const t = this._table, start = JSON.stringify([...Object.keys(GIVES), 'town-centre', 'cottage-plot', 'cottage'].map(id => this.has(id) && this.places(id)).concat([this.has('sight-rule'), this.has('villager') && t.number('villager', 'count'), this.has('scout') && t.number('scout', 'count'), this.has('starting-stock-rule') && JSON.stringify(t.get('starting-stock-rule').settings), ...['tree', 'bush', 'outcrop'].map(k => t.number('gathering-rule', k)), String(this.has('pond') && this.places('pond')), ...String(this.has('cottage') && JSON.stringify(this._floor('cottage'))), JSON.stringify([...this._plots])] as any))
            if (start !== this._start) { this._start = start; this.begin() }
        }
        if (this._folk) this._folk.people.root.visible = all && !world
        for (const id of inside) {
            // (one of other numbers is made anew)
            const i = this._table.get(id), by = JSON.stringify([i.settings, id === 'tree-grove' && this._table.get('small-tree').settings, i.of === 'plot' && [this._table.choice(id, 'house'), 'player-flag', 'garden-fence', 'garden-path', 'small-tree', 'round-bush', 'flowering-bush', 'tall-bush'].map(k => this._table.get(k).settings), this._table.colour('coat-fabric', 'player')])
            if (by !== (this._by.get(id) ?? '')) { this._by.set(id, by); this._ones.delete(id); this._things.get(id)?.clear(); for (const [k, m] of this._sketches) if (k.startsWith(id + ':')) { this._sketches.delete(k); m.geometry.dispose() } }
            if (!this._ones.has(id)) {
                const one = (await preview(this._table.get(id), this._table)).object
                if (!one) continue
                if (!this._ones.has(id)) {
                    one.traverse(c => { if ((c as any).isMesh && !c.userData.__keepShadowDef) c.castShadow = c.receiveShadow = true })
                    this._ones.set(id, one)
                    if (!this._things.has(id)) {
                        const o = new Object3D()
                        o.name = id
                        this._things.set(id, o)
                        this.root.add(o)
                    }
                }
            }
            if (me !== this._turn) return
            const o = this._things.get(id)!, one = this._ones.get(id)!, places = this.places(id)
            o.visible = true
            while (o.children.length > places.length) o.remove(o.children[o.children.length - 1])
            while (o.children.length < places.length) o.add(o.children.length ? one.clone() : one)
            // (on the ground as it is now)
            o.children.forEach((c, k) => { const [x, z, turn = 0] = places[k]; c.position.set(x, f.land.height(x, z), z); c.rotation.y = turn; hold(c) })
        }
        await this.show()
        this.root.updateMatrixWorld(true)
    }
}
