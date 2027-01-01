import {type Placed, THINGS, Things} from '../things/things.js'
import {packed, together, unpacked} from '../field/sculpt.js'
import {mapKind} from '../play/maps/index.js'
import {Box3, BoxGeometry, ConeGeometry, type Material, Mesh, Object3D, Ray, type ThreeViewer, TorusGeometry, UnlitMaterial, Vector3} from 'threepipe'
import {both, box, circle, type Outline} from '../field/border.js'
import type {Field} from '../field/field.js'
import {Folk, People} from '../field/people.js'
import {type Given, type Gives, made, type Made, type MadeLike, sizeOf} from '../play/made.js'
import {type Fit, type House, ITEM_OF, Match, PEOPLES, type People as APeople, type Saved, type Source, type Start, type Standing, type What} from '../play/match.js'
import type {Nature} from '../play/edit.js'
import {GroundState, type Stroke} from '../field/state.js'
import type {BuildingType} from '../sim/defs.js'
import {Land as Fine} from '../field/land.js'
import {Ground} from '../sim/map.js'
import {type AiLevel, type Box, faceRot} from '../sim/world.js'
import {Buildings, inPieces, NOT_HERE} from './buildings.js'
import {Resting, Stands} from './stands.js'
import {homeTable, isHome, isTown, PLOT} from './own-home.js'
import type {Solid} from '../board/clear.js'
import {ABOUT, BARE} from './between.js'
import {Gardens} from './gardens.js'
import {YEAR} from '../motion/year.js'
import {type Piece, layoutNow} from './plot.js'
import {Fight} from './fight.js'
import {Steps} from './steps.js'
import {Fog} from './fog.js'
import {Hanging, type Hung} from './hanging.js'
import {OF_GAME, ON_LAND, type Place, PLACES, ROUND, roundEach, THERE, WALKERS, WILD, YARD} from './places.js'
import {forest} from './forest.js'
import {kindsOf, speciesLook, speciesOf} from './species.js'
import {Ducks} from '../motion/hand.js'
import {lightsIn} from '../motion/pieces.js'
import {hallFloor} from './hall.js'
import {village, type Village} from './village.js'
import {inColour, pageViewer} from './older.js'
import {plotLike, hold, plotPieces, preview, whole} from './preview.js'
import {sketches, sketchesNow, sketchOf, team} from './sketch.js'
import {meets} from './pick.js'
import type {Item, Table} from './table.js'
import {GROVE} from './town.js'
import {LOOKS, Painted} from './rocks.js'
import {draw, Herd, type Look, lookOf, type Still, Woods} from './woods.js'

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
const GIVES: Record<string, {what: What, kind: Gives, amount: string, wide: number, parts?: [x: number, z: number, size: number, turn: number][]}> = {
    'small-tree': {what: 'wood', kind: 'tree', amount: 'tree', wide: 0.9}, 'tree-grove': {what: 'wood', kind: 'tree', amount: 'tree', wide: 0.9, parts: GROVE}, 'berry-bush': {what: 'food', kind: 'berry', amount: 'bush', wide: 1.7}, 'stone-outcrop': {what: 'stone', kind: 'stone', amount: 'outcrop', wide: 3.2},
}
/** what the made land gives: the item each is, what it gives, how much (a number of an item), how wide it stands */
const LAND: Record<Gives, {item: string, what: What, amount: [item: string, key: string], wide: number, clear: number}> = {
    tree: {item: 'small-tree', what: 'wood', amount: ['gathering-rule', 'tree'], wide: 0.9, clear: 0}, berry: {item: 'berry-bush', what: 'food', amount: ['gathering-rule', 'bush'], wide: 1.7, clear: 0.4},
    stone: {item: 'stone-outcrop', what: 'stone', amount: ['gathering-rule', 'outcrop'], wide: 3.2, clear: 1.3}, ore: {item: 'ore-outcrop', what: 'ore', amount: ['ore-outcrop', 'ore'], wide: 2.6, clear: 1.2},
    deer: {item: 'deer', what: 'food', amount: ['deer', 'food'], wide: 1, clear: 0},
}
/** how far round each of the town's own things nothing of the land stands (metres); a plot: its corner and a way round it */
const ROOM = 2.6

/** how much of its corner of a plot a thing itself takes (metres): one walks round it, not round the corner */
const STANDS: Record<string, number> = {'Tree': 0.9, 'Bench': 1.7, 'Barrels': 1.5, 'Wood pile': 2.2}

/** What one chooses before a game begins (the Start panel) */
/** what the player changed of a land, to be kept: the town centre and the first cottages moved ('town-centre:0'), which things are gone, those that are more or not as they were (by their number), of which species their trees are and how large; what was done to the ground */
export interface Changed {placed?: Record<string, Place>, gone: number[], more: [part: number, as: Given][], wild: [part: number, look: string, size: number][], strokes: Stroke[], /** what was put on it */ things?: Placed[], /** how feet have worn it (field/tread.ts) */ trodden?: string}
/** the colours of a feast */
const FEAST = ['#ffd34d', '#ff8f6b', '#fff6e2', '#6fb7ff', '#ff9fc4']
/** strokes that shape the ground right after one another, kept as one */
function joinedShapes(all: Stroke[]): Stroke[] {
    const out: Stroke[] = []
    for (let k = 0; k < all.length; k++) {
        let e = k
        while (e < all.length && all[e].tool === 'shape') e++
        if (e - k < 2) { out.push(all[k]); continue }
        const o = together(all.slice(k, e).flatMap(s => (s.like && unpacked(s.like)) || []))
        if (o) out.push({...all[k], at: all.slice(k, e).flatMap(s => s.at), like: packed(o)})
        k = e - 1
    }
    return out
}
/** what stands from the start as buildings */
/** by these people stand now and then: how far round, how worn it is (of 255) */
const BY: Record<string, [r: number, much: number]> = {'Bench': [1, 120], 'Wood pile': [1.3, 140], 'Barrels': [1, 140], ...ABOUT}
/** what of a plot nothing grows on */
const FLOORS = ['House', 'Path', 'Bed', 'Kitchen bed', 'Wood pile', 'Barrels', 'Barn', 'Haystack', ...BARE]
const STOOD = ['town-centre', 'cottage-plot', 'cottage']
export interface NewGame {battle: boolean, people: APeople, rivals: number, level: AiLevel, land: string, seed: number, /** all of the land is known from the start */ known: boolean}
/** a copy with a house of its own: not the one that goes from holder to holder (preview.ts: `hold`) */
const ownCopy = (one: Object3D) => { hold(one); const c = one.clone(); c.traverse(o => { if (o.userData.shares) o.userData = {...o.userData, shares: undefined} }); return c }
/** the others' towns, by name */
const TOWNS = ['Ashwick', 'Dunmere', 'Holloway'], COLOURS = ['first', 'second', 'third']

export class Game {
    /** the game as it was chosen; null: the one the table describes (what the items' pages are looked at in) */
    chosen: NewGame | null = null
    /** a game that was kept, to go on with once its land is there */
    private _kept: Saved | null = null
    /** a sheet lies over it: nothing goes on */
    paused = false
    /** how fast time goes */
    speed = 1
    /** where the others' town centres stand */
    private _others: Place[] = []
    private _fog?: Fog
    private _whole = new Uint8Array(0)
    /** what the mist does not cover: what one has seen; all of it in the sandbox, on known land, and without the Sight rule */
    private _knows(): Uint8Array {
        const {explored} = this.play.world.players[0]
        if (!this._bared && !this.chosen?.known && this.has('sight-rule')) return explored
        if (this._whole.length !== explored.length) this._whole = new Uint8Array(explored.length).fill(1)
        return this._whole
    }
    readonly root = new Object3D()
    /** those moved by hand, over the first ones: as `PLACES` has them, about a town in the middle of the land */
    moved: Record<string, Place[]> = {}
    /** from there to where the town is on a land made from a seed (0, 0 on the one drawn by hand) */
    home: [x: number, z: number] = [0, 0]
    /** the land's own: what it gives, and which of that stands (its place in `Made.given`) */
    private _land: Made | null = null
    private _given: number[] = []
    private _woods?: Woods
    /** those past the edge of the land */
    private _far?: Woods
    private _herd?: Herd
    private _looks = new Map<string, Look>()
    private _lookBy = ''
    private _landBy = ''
    private _townBy = ''
    /** only the land is on show */
    private _bare = false
    /** nobody plays: what stands there only stands */
    private _still = false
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
    private _sketches = new Map<string, Object3D>()
    private _start = ''
    private _rings: Mesh[] = []
    private _frames: Object3D[] = []
    private _gone = new Set<number>()
    /** what is built while one plays */
    readonly town: Buildings
    /** the first things are objects of their own again, until the game is on show */
    loose() { this._first_.clear() }
    /** the first things, drawn with all others while they rest */
    private _first_: Resting
    private _fight: Fight
    private _drawnAt = 0
    private _restAt = 0
    /** a wall being drawn: a plate on each step of it */
    private _line = new Object3D()
    /** their lots: the ground levelled for them, no grass on them, nothing of the first things left there */
    private _lots = new Map<number, {/** the cells laid level for it, and by how much each */ by: Map<string, number>, box: [number, number, number, number], /** the ground there was shaped since */ due: boolean}>()
    private _clears: Parameters<Field['clear']>[0] = []

    constructor(private _viewer: ThreeViewer, private _field: Field, private _table: Table, private _stage: (i: Item) => string) {
        this.root.name = 'Game'
        _viewer.scene.addObject(this.root as any, {addToRoot: true})
        this.play = new Match((item, key) => _table.number(item, key), (item, key) => _table.choice(item, key), rule => this.has(rule), _table.number('map-shape', 'size'), item => this.has(item))
        _field.lifted = part => { this.lift(part) }
        _field.rests = () => { this._settle() }
        _field.unrocked = () => { this._replant() }
        _field.stands = () => [...this.play.state.houses, ...this.play.state.theirs].filter(h => h.looks).map(h => [h.x, h.z, h.wide, h.deep])
        _field.lies = part => { this.shaped(part) }
        this.town = new Buildings(_table, (x, z) => _field.land.height(x, z), _field.many)
        this._first_ = new Resting(new Stands(_field.many, 'First things'), inPieces)
        this._steps = new Steps(_field, _table)
        this.town.shaped = () => { cancelAnimationFrame(this._shaping); this._shaping = requestAnimationFrame(() => { this._clear() }) }
        this.town.now = type => this.play.looksOf(type)
        this.gardens = new Gardens(this.things, {height: (x, z) => _field.land.height(x, z), water: (x, z) => _field.waterOver(x, z), paved: (x, z, r) => _field.paving.near(x, z, r), stones: () => _field.paving.many}, h => layoutNow(plotLike(homeTable(_table, h.looks!), PLOT)))
        this.town.looks = h => this.gardens.looks(h)
        this.root.add(this.gardens.root)
        this.root.add(this.hanging.root, this.things.root)
        this.things.solid = (x, z) => [...this.play.state.houses, ...this.play.state.theirs].filter(h => h.looks).some(h => (isHome(h.looks) ? this._on(h, ['House', 'Barn']) : [this.town.foot(h) ?? h]).some(f => Math.abs(x - f.x) < f.wide / 2 + 0.2 && Math.abs(z - f.z) < f.deep / 2 + 0.2))
        this.things.changed = () => { this._clear(); this._viewer.renderManager.resetShadows(); this._viewer.setDirty() }
        this.hanging.landed = (what, x, z) => {
            const y = this._field.land.height(x, z), wide = 'kind' in what ? 0.6 : 1.4 * what.size
            this.town.dust.ring(x, y, z, wide, wide, 0, 0.45)
            this.town.heard('parts' in what && what.parts.length > 1 ? 'rustling-sound' : 'laying-sound', x, z)
        }
        this.town.changed = () => { this._drawnAt = 0; _viewer.renderManager.resetShadows(); _viewer.setDirty() }
        this.play.gives = kind => { const l = LAND[kind]; return {item: l.item, what: l.what, wide: l.wide, left: _table.number(...l.amount)} }
        this.town.stirred = () => _viewer.renderManager.resetShadows()
        this.town.drawn(item => this._paper(item))
        this._fight = new Fight(_table)
        this.root.add(this.town.root, this._fight.root, this._line)
    }

    /** where all of a kind stand now */
    places(id: string): Place[] {
        const kind = ON_LAND[id], [hx, hz] = this.home
        if (kind) return this._given.map(k => this._land!.given[k]).filter(g => g.kind === kind).map(g => [g.x, g.z, g.turn] as Place).sort((a, b) => Math.hypot(a[0] - hx - 26, a[1] - hz - 24) - Math.hypot(b[0] - hx - 26, b[1] - hz - 24))
        const built = this._built(id)
        if (built.length) return built.map(h => [h.x, h.z, h.rot * -Math.PI / 2])
        const l = this.moved[id] ?? PLACES[id] ?? []
        return hx || hz ? l.map(([x, z, turn = 0]) => [x + hx, z + hz, turn]) : l
    }
    /** all of a kind that stands from the start: one's own, and for each of the others the same: their town centre, and what there is to gather round it, turned as their town is */
    private _all(id: string): Place[] {
        const own = this.places(id), moved = this._placed
        if (STOOD.includes(id)) return [...own, ...id === 'town-centre' ? this._others : []].map((p, k) => moved[id + ':' + k] ?? p)
        if (!GIVES[id] || !this._others.length) return own
        return [...own, ...roundEach(own, this.places('town-centre')[0], this._others)]
    }
    /** what was built of a kind, by its item */
    private _built(id: string) { return this.play.state.houses.filter(h => h.looks && h.item === id && !isTown(h.looks)) }
    /** they stand elsewhere now (null: at their first places again) */
    move(id: string, list: Place[] | null) {
        const [hx, hz] = this.home
        if (list) this.moved[id] = list.map(([x, z, ...turn]) => [+(x - hx).toFixed(2), +(z - hz).toFixed(2), ...turn] as Place)
        else delete this.moved[id]
    }
    /** there can be battles: a land with room for others, and the rules of it */
    get canFight() { return ['made-map', 'town-centre', 'opponent-rule', 'winning-rule', 'fighting-rule'].every(id => this.has(id)) }
    private get _battle() { return !!this.chosen?.battle && this.canFight }
    /** another game: with what was chosen, or as it was kept */
    async start(chosen: NewGame | null, kept: Saved | null = null, land: Changed | null = null) {
        this.chosen = chosen
        this._mine = null
        this._opened = land && structuredClone(land)
        this._placed = {...land?.placed}
        this.things.set(land?.things ?? [])
        const f = this._field.strokes
        if (f.length || land?.strokes.length) { f.length = 0; f.push(...land?.strokes ?? []); this._field.again() }
        this._field.trodden = land?.trodden
        this._kept = kept
        this._start = ''
        // (the page may ask for it to be put together anew meanwhile: until it has begun)
        const all = (async() => { while (!this._start) await this.sync(true) })()
        // (one can play once the land and one's own town centre stand; the rest comes meanwhile)
        let over = false
        const stands = async() => { while (!over && !(this._start && (!this.has('town-centre') || this._things.get('town-centre')?.children[0]?.children.length))) await new Promise(r => setTimeout(r, 50)) }
        try { await Promise.race([all, stands()]) } finally { over = true }
        all.catch(e => console.error(e))
    }
    /** the land's things once the player changed some of them (the sandbox): all of them, and which stand; what an opened game says of it */
    private _mine: {given: Given[], stands: number[]} | null = null
    private _opened: Changed | null = null
    private _placed: Record<string, Place> = {}
    /** as the land is by itself: its things, and which of them stand */
    private _first: {given: Given[], stands: number[]} = {given: [], stands: []}
    /** the player shaped it, or put something on it */
    get byHand() { return !!this._mine || !!this._field.strokes.length || !!this.things.all.length }
    /** what is to be kept of it (null: nothing was changed) */
    get changed(): Changed | null {
        const m = this._mine, strokes = joinedShapes(this._field.strokes), f = this._first, {trodden} = this._field
        if (!m && !((strokes.length || this.things.all.length || trodden) && this._land)) return null
        const more = (m?.given ?? []).flatMap((g, k) => { const o = f.given[k]; return o && o.size === g.size && o.turn === g.turn ? [] : [[k, g] as [number, Given]] }), stands = new Set(m?.stands ?? f.stands)
        return {placed: this._placed, gone: [...f.stands, ...more.map(([k]) => k)].filter((k, n, l) => !stands.has(k) && l.indexOf(k) === n), more, wild: more.flatMap(([k]) => { const w = this._wild.get(k); return w ? [[k, w.look, w.size] as [number, string, number]] : [] }), strokes, ...trodden ? {trodden} : {}, ...this.things.all.length ? {things: this.things.all.map(o => ({...o}))} : {}}
    }
    /** the land's things are this game's own from now on */
    private _own() {
        if (!this._mine) { this._mine = {given: this._land!.given.map(g => ({...g})), stands: [...this._given]}; this._land = {...this._land!, given: this._mine.given} }
        return this._mine
    }
    /** the ground was changed by hand: the rules know of it, and what stands on it stands on it again */
    ground() {
        const w = this.play.world, m = w.map, half = this._field.land.like.size / 2, W = m.w + 1
        for (let z = 0; z <= m.h; z++) for (let x = 0; x <= m.w; x++) m.heights[z * W + x] = this._field.land.height(Math.min(half - 0.01, x * 2 - half), Math.min(half - 0.01, z * 2 - half))
        this._waters()
        this.things.draw()
        for (const o of this._things.values()) for (const c of o.children) { c.position.y = this._field.land.height(c.position.x, c.position.z); hold(c) }
        this._lots.clear()
        this._evened.clear()
        this._evenFor = ''
        this._drawnAt = 0
        this._own()
        if (this._painted) this._rocks(true)
        this._replant()
    }
    private _rocked = 0
    /** the hand is shaping the land there: all that stands on it goes with it, in the same moment */
    lift(part: [number, number, number, number]) {
        const [x0, z0, x1, z1] = part, land = this._field.land, height = (x: number, z: number) => land.height(x, z), inside = (x: number, z: number, r = 0) => x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r
        this._woods?.lift(part, height)
        for (const o of this._things.values()) for (const c of o.children) if (inside(c.position.x, c.position.z, 4)) { c.position.y = height(c.position.x, c.position.z); hold(c) }
        if ([...this.play.state.houses, ...this.play.state.theirs].some(h => inside(h.x, h.z, 4))) this._drawnAt = 0
        const now = performance.now()
        if (this._painted && now - this._rocked > 90) { this._rocked = now; this._painted.lift(part) }
    }
    /** the rules know how high the ground is there */
    private _told([x0, z0, x1, z1]: [number, number, number, number]) {
        const m = this.play.world.map, half = this._field.land.like.size / 2, W = m.w + 1, c = (v: number, most: number) => Math.min(most, Math.max(0, v))
        for (let z = c(Math.floor((z0 + half) / 2), m.h); z <= c(Math.ceil((z1 + half) / 2), m.h); z++) for (let x = c(Math.floor((x0 + half) / 2), m.w); x <= c(Math.ceil((x1 + half) / 2), m.w); x++) m.heights[z * W + x] = this._field.land.height(Math.min(half - 0.01, x * 2 - half), Math.min(half - 0.01, z * 2 - half))
    }
    /** it lies there now: the rules know of it, and the lots on it are level again */
    shaped([x0, z0, x1, z1]: [number, number, number, number]) {
        this._told([x0, z0, x1, z1])
        for (const h of [...this.play.state.houses, ...this.play.state.theirs]) if (h.x + h.wide > x0 && h.x - h.wide < x1 && h.z + h.deep > z0 && h.z - h.deep < z1) { const l = this._lots.get(h.id); if (l) l.due = true }
        this._waters()
        this._rocked = 0
        this.lift([x0, z0, x1, z1])
        this._drawnAt = 0
    }
    /** what a tile is now that somebody shaped the land there, or let water in: deep, nobody walks there; shallow, they wade; steep, nobody climbs; what was sea and lies dry is land */
    private _laid = new Map<number, number>()
    private _natural = new Uint8Array(0)
    private _waters() {
        const w = this.play.world, n = w.map.w, half = this._field.land.like.size / 2, f = this._field, l = f.land, hand = f.pools.some || f.strokes.some(s => s.tool === 'stream' || s.tool === 'pond'), shaped = f.handled
        if (!hand && !shaped && !this._laid.size) return
        const F = Fine.FINE, side = l.side
        w.relay((k, now) => {
            const x = (k % n + 0.5) * 2 - half, z = (Math.floor(k / n) + 0.5) * 2 - half, was = this._laid.has(k) ? this._natural[k] : now
            let is = was
            if (shaped) {
                const o = Math.round((z + half) * F) * side + Math.round((x + half) * F), h = l.samples[o * 2]
                if (Math.abs(f.moved(o)) > 0.2) {
                    const e = F, at = (d: number) => l.samples[(o + d) * 2] ?? h, sea = l.water ? l.water.level : -Infinity, steep = Math.max(Math.abs(at(e) - at(-e)), Math.abs(at(e * side) - at(-e * side))) / 2
                    is = h < sea - 0.45 ? Ground.Water : h < sea + 0.02 ? Ground.Ford : steep > 1.05 ? Ground.Rock : was === Ground.Water || was === Ground.Ford || was === Ground.Rock ? Ground.Meadow : was
                }
            }
            const high = hand && is !== Ground.Water && is !== Ground.Ford ? f.state.waterAt(x, z) : null
            if (high !== null) is = high - l.height(x, z) > 0.45 ? Ground.Water : Ground.Ford
            if (is === was) this._laid.delete(k); else this._laid.set(k, is)
            return is
        })
    }
    /** which kinds stand there from the start; where no grass grows for all that stands */
    private _inside: string[] = []
    private _open() {
        const inside = this._inside
        this._clears = [...this._land ? this._given.flatMap(k => { const {kind, x, z} = this._land!.given[k], r = LAND[kind].clear; return r && !this.isPainted(k) ? [{of: circle(x, z, r), about: [x, z, r + 0.2] as [number, number, number]}] : [] }) : [], ...inside.flatMap(id => { const c = this._clearing(id); return c ? this._all(id).map(p => ({of: put(c[0], p), about: [p[0], p[1], c[1]] as [number, number, number]})) : [] })]
    }
    /** all of the land is seen for now (the sandbox); then what was known of it before */
    reveal(on: boolean) { this._bared = on; this.play.reveal(on) }
    private _bared = false
    private _village: Village | null = null
    private _later = 0
    private _replant() { cancelAnimationFrame(this._later); this._later = requestAnimationFrame(() => { this._plant(); this._open(); this._clear(); this._viewer.renderManager.resetShadows(); this._viewer.setDirty() }) }
    private _painted: Painted | null = null
    private _loading = false
    /** what is painted on the land, made as it is now; its plants, to stand with the woods. `again`: the ground under it moved */
    private _rocks(again = false): Still[] {
        const f = this._field, strokes = f.going ? [...f.strokes, f.going] : f.strokes
        if (!this._painted && !strokes.some(s => s.tool === 'rock')) return []
        if (!this._painted) { this._painted = new Painted((x, z) => this._field.land.height(x, z)); this.root.add(this._painted.root) }
        const all = this.play.state.sources.filter(o => o.index < 0 && this.isPainted(o.part)), stand = all.filter(o => o.left > 0)
        if (this._painted.set(strokes, all.filter(o => o.left <= 0 && !stand.some(p => Math.hypot(p.x - o.x, p.z - o.z) < 1)).map(o => [o.x, o.z]), again)) { this._viewer.renderManager.resetShadows(); this._viewer.setDirty() }
        const plants = this._painted.plants()
        if (plants.length && LOOKS.some(k => !this._looks.has(k))) {
            if (!this._loading) { this._loading = true; void Promise.all(LOOKS.map(async k => { this._looks.set(k, await this._lookFor(k)) })).finally(() => { this._loading = false; this._replant() }) }
            return []
        }
        return plants
    }
    /** (while one paints) */
    painting() { this._plant() }
    /** a place in painted rock or in a thicket, not a thing of its own */
    isPainted(part: number) { return !!this._wild.get(part)?.look.includes('.painted') }
    /** where one can gather in all that is painted; what is under it */
    get painted() { return this._painted }
    private async _lookFor(k: string) { const [kind, id, n] = k.split('.'); return kind === 'tree' && WILD.includes(id) ? speciesLook(pageViewer(), speciesOf(this._table, id, Number(n ?? 0))) : lookOf(this._table, k) }
    /** the land's things for the sandbox: one more, one less */
    readonly nature: Nature & {/** the looks of these kinds of trees are loaded, whatever their shape: then what is planted is there at once */ ready(ids: string[], kind?: Gives): Promise<void>, again(): void, sized(part: number, size: number): void, species(): string[]} = {
        ready: async(ids, kind = 'tree') => { await Promise.all(ids.flatMap(id => (kind === 'tree' ? [0, 1, 2, 3] : [0, 1, 2]).map(async n => { const k = `${kind}.${id}.${n}`; if (!this._looks.has(k)) this._looks.set(k, await this._lookFor(k)) }))) },
        again: () => { this._own(); this._replant() },
        sized: (k, size) => { const own = this._own(), w = this._wild.get(k); own.given[k].size = size; if (w) w.size = size; this._replant() },
        stands: (x, z) => STOOD.filter(id => this.has(id)).flatMap(id => this._all(id).map((p, k) => ({key: id + ':' + k, place: p}))).find(o => Math.hypot(o.place[0] - x, o.place[1] - z) < 6) ?? null,
        lot: (key, place) => { const [id, k] = key.split(':'); return this._stood(id, +k, place) },
        stand: (key, place) => {
            const [id, k] = key.split(':'), c = this._things.get(id)?.children[+k]
            this._own()
            this._placed = {...this._placed, [key]: place}
            if (c) { c.position.set(place[0], this._field.land.height(place[0], place[1]), place[1]); c.rotation.y = place[2] ?? 0; hold(c) }
            this._replant()
        },
        species: () => WILD.filter(id => this._table.get(id).of === 'wild-tree' && this.has(id)),
        of: k => this._land!.given[k],
        put: g => {
            const own = this._own(), k = own.given.length
            own.given.push(g)
            own.stands.push(k)
            this._given = own.stands
            if (g.look || g.kind === 'tree' && this._wild.size) {
                // (of the species asked for, else of the one that stands nearest)
                let near = Infinity, like = ''
                if (!g.look) for (const [n, w] of this._wild) if (w.look.startsWith('tree')) { const o = own.given[n], d = Math.hypot(o.x - g.x, o.z - g.z); if (d < near) { near = d; like = w.look } }
                const w = {look: g.look ? g.kind + '.' + g.look : like, size: g.size}
                this._wild.set(k, w)
                if (!this._looks.has(w.look)) { void this._lookFor(w.look).then(l => { this._looks.set(w.look, l); this._replant() }); return k }
            }
            this._replant()
            return k
        },
        take: k => { const own = this._own(); own.stands = own.stands.filter(n => n !== k); this._given = own.stands; this._replant() },
        back: k => { const own = this._own(); own.stands.push(k); this._replant() },
    }
    /** the land to be made, if it is out of scratch */
    private _madeLike(): MadeLike {
        const t = this._table
        const c = this.chosen
        const lies = c?.land ?? t.choice('made-map', 'land'), kind = mapKind(lies)
        return {kind, seed: c?.seed ?? t.number('made-map', 'seed'), size: sizeOf(kind, t.number('map-shape', 'size')), towns: 1 + (this._battle ? c!.rivals : 0)}
    }

    /** out of scratch */
    has(id: string) { return this._stage(this._table.get(id)) !== 'scratch' }

    /** drawn as a sketch: not final, itself or by what it is a piece of */
    private _paper(id: string, of = id) { return this.drawn && ![id, of].some(i => this._table.items.has(i) && this._stage(this._table.get(i)) === 'final') }
    /** Each thing that stands here as made or as a sketch, piece by piece: a final hall in a fence that is none */
    async show(drawn = this.drawn, only?: string) {
        this.drawn = drawn
        // (a player of another colour: what is in it is drawn again)
        const colour = this._table.colour('coat-fabric', 'player')
        if (colour !== team.colour) { team.colour = colour; this._sketches.clear(); for (const all of this._things.values()) for (const s of this._drawnIn(all)) s.removeFromParent() }
        if (drawn) await sketches()
        for (const [id, all] of this._things) if (!only || id === only) for (const c of all.children) {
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
                if (sketch && id === 'town-centre' && c !== all.children[0]) inColour(sketch, this._table.colour('opponent-rule', COLOURS[all.children.indexOf(c) - 1]))
            }
        }
        this._drawnAt = 0
        if (!this._woods) return
        const paper = (look: string) => !this._bare && this._paper(LAND[look.split('.')[0] as Gives].item)
        for (const [k, l] of this._looks) if (paper(k)) draw(l, !/^(stone|ore)/.test(k))
        this._woods.drawn(paper)
        this._far!.drawn(paper)
    }

    private _drawnIn(o: Object3D) { const out: Object3D[] = []; o.traverse(c => { if (c.name === 'Sketch') out.push(c) }); return out }

    /** what stands in the world now, out of scratch, and how many of each */
    get standing(): [id: string, count: number][] { return Object.entries(PLACES).filter(([id]) => !OF_GAME.includes(id) && this.has(id)).map(([id]) => [id, this.places(id).length] as [string, number]).filter(([, n]) => n) }

    /** where in the game an item is seen: itself or, a part, in what is made of it; null: nowhere yet */
    seenIn(id: string): string | null {
        if (!this.has(id)) return null
        if (this._built(id).length) return id
        if (ON_LAND[id]) return this._given.some(k => this._land!.given[k].kind === ON_LAND[id]) ? id : null
        if (THERE.has(id) || PLACES[id]) return id
        for (const u of this._table.usedIn(id)) { const s = this.seenIn(u.id); if (s) return s }
        return null
    }

    /** where one of them is now (they walk about) */
    where(id: string): [number, number] | null { const p = WALKERS.includes(id) ? this.play.state.people.find(q => q.kind === id) : null; return p ? [p.x, p.z] : null }

    /** one of them, as it stands (null: not there) */
    one(id: string, k: number) { return this.has(id) ? this._things.get(id)?.children[k] ?? null : null }

    /** The game a moment further, and drawn; whether anything moves */
    further(now: number): boolean {
        const dt = (now - this._last) / 1000, play = this.play, s = play.state, f = this._field
        this._last = now
        this._woods?.update(this._viewer.scene.mainCamera as any)
        this._far?.update(this._viewer.scene.mainCamera as any)
        this.things.update(this.root.visible)
        if (now - this._restAt > (this._held ? 30 : 130)) { this._restAt = now; if (this._first_.step(this.root.visible ? [...this._things.values()].flatMap(o => o.children) : [], now)) { this._viewer.renderManager.resetShadows(); this._viewer.setDirty() } }
        const ducks = this._ducks.step(Math.min(0.05, dt)), stirs = this.root.visible && this.town.step(Math.min(0.05, dt), this._viewer.scene.mainCamera.target) || ducks
        const hangs = this.hanging.any && this.hanging.step(Math.min(0.05, dt))
        if (this._woods?.step(Math.min(0.05, dt)) || ducks || hangs) { this._viewer.renderManager.resetShadows(); this._viewer.setDirty() }
        if (stirs) this._viewer.setDirty()
        if (this.root.visible) this._tends(Math.min(0.05, dt), now)
        if (this._still) { this._deer(now / 1000); return this.root.visible && !!this._herd }
        if (!this.root.visible || !s.people.length && !s.town?.queue.length) { this._mark(); return stirs }
        // (faster: more steps, none longer than the rules take)
        for (let left = this.paused ? 0 : Math.min(0.1, dt) * this.speed; left > 1e-6; left -= 0.1) play.step(Math.min(0.1, left))
        if (this.paused) play.step(0); else this._steps.go(s, Math.min(0.1, dt) * this.speed, this.wet)
        const t = this._table, look = ['skin-colour', 'hair-colour', 'coat-fabric', 'trouser-fabric'].map(id => JSON.stringify(t.get(id).settings)).join() + t.number('villager', 'women')
        this._folk?.draw(play, (x, z) => f.land.height(x, z), look, kind => this._paper(kind === 'villager' || kind === 'scout' ? kind : 'soldier', kind), this.hanging.people, p => this.gardens.busy(p))
        this._mark()
        // what is gathered up is gone
        // (many at once: a game kept is opened, or time was run ahead: they are long gone)
        const gone = s.sources.filter(o => o.left <= 0 && !this._gone.has(o.id))
        for (const o of gone) {
            this._gone.add(o.id)
            if (o.index < 0) { this._woods?.remove(o.part, gone.length < 4); if (this.isPainted(o.part)) this._replant(); continue }
            const thing = this._things.get(o.item)?.children[o.index], part = GIVES[o.item].parts ? thing?.children[o.part] : thing
            if (part) part.visible = false
        }
        // (put back by the sandbox)
        if (this._gone.size) for (const o of s.sources) if (o.left > 0 && this._gone.delete(o.id) && o.index >= 0) { const thing = this._things.get(o.item)?.children[o.index], part = GIVES[o.item].parts ? thing?.children[o.part] : thing; if (part) part.visible = true }
        this._deer(s.time)
        // (the spire is lit: lights and petals over the town for a while)
        const feast = s.feast && s.time - s.feast.at
        if (s.feast && feast !== null && feast < 45 && !this.paused) for (let k = 0; k < 3; k++) { const a = Math.random() * 6.283, r = Math.random() ** 0.5 * 26, up = 8 + Math.random() * 22; this.town.dust.add(s.feast.x + Math.cos(a) * r, f.land.height(s.feast.x, s.feast.z) + up, s.feast.z + Math.sin(a) * r, 0.16 + Math.random() * 0.2, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.6, FEAST[k + Math.floor(Math.random() * 3)], {life: 2.6 + Math.random(), vy: -0.6, still: true}) }
        if (this._fog?.mesh.visible && this._fog.step(Math.min(0.1, dt), this._knows(), play.world.map.w)) this._viewer.setDirty()
        this._fight.draw(play, (x, z) => f.land.height(x, z), this._viewer.scene.mainCamera as any, item => sketchesNow() && this._paper(item), this.hanging.people)
        if (now - this._drawnAt > 130) { this._drawnAt = now; this._settle(); this._centres(); this._town(); this.town.draw([...s.houses, ...s.theirs], this._viewer.scene.mainCamera as any) }
        return true
    }

    /** the town centres that stood from the start: as long as they stand, and the others' once one has seen them */
    private _centres() {
        const s = this.play.state, all = this._things.get('town-centre'), at = this._all('town-centre')
        all?.children.forEach((c, k) => { const p = at[k]; if (p) c.visible = (k ? s.theirs : s.houses).some(h => h.type === 'hall' && !h.looks && Math.hypot(h.x - p[0], h.z - p[1]) < 6) })
        // (and the cottages)
        for (const id of ['cottage-plot', 'cottage']) { const l = this._all(id); this._things.get(id)?.children.forEach((c, k) => { const p = l[k]; if (p) c.visible = s.houses.some(h => h.type === 'house' && !h.looks && Math.hypot(h.x - p[0], h.z - p[1]) < 6) }) }
    }
    /** the ground under what was built or taken down since */
    private _settle() {
        const s = this.play.state, built = [...s.houses, ...s.theirs].filter(h => h.looks), w = this.play.world, m = w.map, half = this._field.land.like.size / 2, land = this._field.land
        if (built.length === this._lots.size && built.every(h => { const l = this._lots.get(h.id); return l && !l.due })) return
        // (what followed a hand goes first: each is measured against the land itself)
        this._even(null)
        const cells: Parameters<Field['change']>[0] = [], stand = new Set(built.map(h => h.id)), bare: [number, number, number, number][] = []
        // (where one stood that is gone the ground is as it was)
        for (const [id, l] of [...this._lots]) if (!stand.has(id)) {
            this._lots.delete(id)
            bare.push(l.box)
            for (const [k, by] of l.by) { const [x, z] = k.split(',').map(Number), c = land.at(...land.middle(x, z)); if (c) cells.push({x, z, height: c.height - by}) }
        }
        if (cells.length) { this._field.change(cells.splice(0), true); for (const b of bare) this._told(b) }
        // (those that stand there now lie as level as they were put)
        if (bare.length) for (const b of w.buildings.values()) {
            const x = b.x - half, z = b.z - half
            if (bare.some(([x0, z0, x1, z1]) => x + b.w > x0 && x - b.w < x1 && z + b.h > z0 && z - b.h < z1)) for (let j = b.tz; j <= b.tz + b.h; j++) for (let i = b.tx; i <= b.tx + b.w; i++) m.heights[j * (m.w + 1) + i] = b.y
        }
        for (const h of built) if (!this._lots.get(h.id) || this._lots.get(h.id)!.due) {
            const lot = this._lots.get(h.id) ?? {by: new Map<string, number>(), box: [h.x - h.wide / 2 - 9, h.z - h.deep / 2 - 9, h.x + h.wide / 2 + 9, h.z + h.deep / 2 + 9] as [number, number, number, number], due: false}
            lot.due = false
            this._lots.set(h.id, lot)
            const cell = land.like.cell, reach = 7
            for (let z = h.z - h.deep / 2 - reach; z < h.z + h.deep / 2 + reach; z += cell) for (let x = h.x - h.wide / 2 - reach; x < h.x + h.wide / 2 + reach; x += cell) {
                const c = land.at(x, z)
                if (!c) continue
                const [mx, mz] = land.middle(c.x, c.z), W = m.w + 1, at = Math.min(m.h - 1, Math.floor((mz + half) / 2)) * W + Math.min(m.w - 1, Math.floor((mx + half) / 2)), want = (m.heights[at] + m.heights[at + 1] + m.heights[at + W] + m.heights[at + W + 1]) / 4, by = want - land.height(mx, mz)
                if (Math.abs(by) > 0.004) { cells.push({x: c.x, z: c.z, height: c.height + by}); const k = c.x + ',' + c.z; lot.by.set(k, (lot.by.get(k) ?? 0) + by) }
            }
        }
        if (cells.length) this._field.change(cells, true)
        this._clear()
        this._viewer.renderManager.resetShadows()
    }
    /** no grass where something stands; and the first things of the place are gone where one has built */
    private _clear() {
        const built = [...this.play.state.houses, ...this.play.state.theirs].filter(h => h.looks), inside = (x: number, z: number) => built.some(h => Math.abs(x - h.x) < h.wide / 2 && Math.abs(z - h.z) < h.deep / 2)
        // (a home of its own is clear where its house, its path, its beds and its wood are; the rest is garden)
        this._field.clear([...this._clears, ...[...built.flatMap(h => !isHome(h.looks) ? [this.town.foot(h) ?? h] : this._tended && h.id === this.town.without ? [] : this._floors(h)), ...this._tended ? this._laid_(this._tended.pieces, this._tended, FLOORS) : []].map(f => ({of: box(f.x, f.z, f.wide, f.deep), about: [f.x, f.z, Math.hypot(f.wide, f.deep) / 2] as [number, number, number]})), ...this.things.bare.map(([a, b, wide]) => ({of: (x: number, z: number) => wide - Math.hypot(x - a, z - b), about: [a, b, wide] as [number, number, number]}))])
        this._corn(built)
        const beds: [number, number, number, number][] = []
        this._field.spots(this._trodden(built, beds))
        this.gardens.set([...built.filter(h => isHome(h.looks) && !(this._tended && h.id === this.town.without)).map(h => ({id: String(h.id), at: h, pieces: this._plot(h)})), ...this._tended ? [{id: String(this.town.without), at: this._tended, pieces: this._tended.pieces}] : [], ...[...this._plots].flatMap(([id, pieces]) => this.has(id) ? this._all(id).filter((_, k) => this._things.get(id)?.children[k]?.visible !== false).map(([x, z, turn = 0], k) => ({id: id + k, at: {x, z, rot: -turn / (Math.PI / 2)}, pieces})) : [])])
        this._field.yards([...built.filter(h => h.type !== 'wall' && !isHome(h.looks) && this.town.foot(h)?.yard).map((h): [number, number, number, number] => [h.x, h.z, h.wide - 0.3, h.deep - 0.3]), ...beds])
        for (const [id, all] of this._things) if (this._yields(id)) all.children.forEach((c, k) => { const p = this.places(id)[k]; c.visible = !p || !inside(p[0], p[1]) })
    }
    /** Where people go in and out and stand about: before each door and gate of a home, by its bench and its wood; about a well, a stall. Trodden from
     * the day it stands there, as the rules of a plot have it; what feet do comes on top (items/steps.ts) */
    private _trodden(built: House[], /** (and about its beds all round: into here, each its middle, how wide and deep) */ beds: [x: number, z: number, wide: number, deep: number][]): [x: number, z: number, r: number, much: number][] {
        const out: [number, number, number, number][] = [], one = (pieces: Piece[], x: number, z: number, turn: number) => {
            const c = Math.cos(turn), n = Math.sin(turn), at = (a: number, b: number, r: number, much: number) => { out.push([+(x + c * a + n * b).toFixed(2), +(z - n * a + c * b).toFixed(2), r, much]) }, open = pieces.some(p => p.name === 'Square')
            for (const p of pieces) {
                const front = p.z - p.deep / 2
                if (p.name === 'House') at(p.x, front + 0.2, 1.35, 190); else if (p.name === 'Path' && !open) at(p.x, front - 0.5, 1.2, 182); else if (p.name === 'Barn') at(p.x, front + 0.3, 1.9, 205); else if (p.name in BY) at(p.x, p.z, ...BY[p.name]); else if (p.name === 'Bed' || p.name === 'Kitchen bed') { const across = Math.abs(n) > 0.7, [w, d] = [p.wide, p.deep].map(v => v - 0.1); beds.push([+(x + c * p.x + n * p.z).toFixed(2), +(z - n * p.x + c * p.z).toFixed(2), across ? d : w, across ? w : d]) }
            }
        }
        for (const h of built) if (isHome(h.looks) && !(this._tended && h.id === this.town.without)) one(this._plot(h), h.x, h.z, -h.rot * Math.PI / 2)
        if (this._tended) one(this._tended.pieces, this._tended.x, this._tended.z, -this._tended.rot * Math.PI / 2)
        for (const [id, pieces] of this._plots) if (this.has(id)) for (const [x, z, turn = 0] of this._all(id)) one(pieces, x, z, turn)
        for (const o of this.things.all) { const r = THINGS[o.item]?.bare; if (r && THINGS[o.item].of !== 'room' && o.id !== this.things.air) out.push([o.x, o.z, r + 0.4, 200]) }
        return out
    }
    /** where nothing grows on a home's plot, on the land */
    private _floors(h: House) { return this._on(h, FLOORS) }
    /** what of the plots is the land's own: corn, and the squares of towns */
    private _corn(built: House[]) {
        const own = (name: string) => [...built.filter(h => isHome(h.looks) && !(this._tended && h.id === this.town.without)).flatMap(h => this._on(h, [name])), ...this._tended ? this._laid_(this._tended.pieces, this._tended, [name]) : []], squares = own('Square').map((f): [number, number, number, number] => [f.x, f.z, f.wide, f.deep])
        this._field.squares(squares, this._founds)
        if (squares.length) this._founds = false
        this._field.acres(own('Corn').map(f => [f.x, f.z, f.wide - 0.6, f.deep - 0.6]))
    }
    /** a town was just founded: its square is laid stone by stone */
    founds() { this._founds = true }
    private _founds = false
    /** a home that is being pulled: the land about it goes with it, what grows and what does not */
    private _tended: {x: number, z: number, rot: number, wide: number, deep: number, pieces: Piece[]} | null = null
    /** the land under it, as level as it will be: by cell, how high it was, and in its middle */
    private _evened = new Map<string, [x: number, z: number, height: number, middle: number, now: number]>()
    private _evenFor = ''
    private _even(home: Game['_tended']) {
        const key = home ? [home.x, home.z, home.rot, home.wide.toFixed(1), home.deep.toFixed(1)].join() : '', land = this._field.land, cells: Parameters<Field['change']>[0] = []
        if (key === this._evenFor) return
        this._evenFor = key
        const seen = new Set<string>()
        if (home) {
            const across = home.rot % 2 === 1, w = (across ? home.deep : home.wide) / 2 + 0.5, d = (across ? home.wide : home.deep) / 2 + 0.5, reach = 5, cell = land.like.cell, mid = land.at(home.x, home.z)
            if (!mid) return
            const level = this._evened.get(mid.x + ',' + mid.z)?.[3] ?? land.height(home.x, home.z)
            for (let z = home.z - d - reach; z < home.z + d + reach; z += cell) for (let x = home.x - w - reach; x < home.x + w + reach; x += cell) {
                const c = land.at(x, z)
                if (!c) continue
                const k = c.x + ',' + c.z, [mx, mz] = land.middle(c.x, c.z)
                let was = this._evened.get(k)
                if (!was) this._evened.set(k, was = [c.x, c.z, c.height, land.height(mx, mz), c.height])
                seen.add(k)
                const out = Math.min(1, Math.max(0, Math.hypot(Math.max(0, Math.abs(mx - home.x) - w), Math.max(0, Math.abs(mz - home.z) - d)) / reach)), height = was[2] + (level - was[3]) * (1 - out * out * (3 - 2 * out))
                if (Math.abs(height - was[4]) > 0.004) cells.push({x: c.x, z: c.z, height: was[4] = height})
            }
        }
        for (const [k, was] of this._evened) if (!seen.has(k)) { if (was[4] !== was[2]) cells.push({x: was[0], z: was[1], height: was[2]}); this._evened.delete(k) }
        if (cells.length) this._field.change(cells, !!home)
    }
    private _tendedAt = 0
    private _tendsGround = false
    tend(home: Game['_tended']) {
        const was = this._tended, now = performance.now()
        this._tended = home
        if (!home && !was) return
        // (corn every time; the ground and the grass a few times a second, never both in one picture)
        const turn = !!home && now - this._tendedAt >= 70
        if (turn && (this._tendsGround = !this._tendsGround)) { this._tendedAt = now; this._even(home); return }
        if (home && !turn) { this._corn([...this.play.state.houses, ...this.play.state.theirs].filter(h => h.looks)); return }
        this._tendedAt = now
        if (!home) this._even(null)
        this._clear()
    }
    /** a home's plot as it is laid out now */
    private _plot(h: House): Piece[] { return layoutNow(plotLike(homeTable(this._table, this.gardens.looks(h)!), PLOT)) }
    /** the pieces of a home's plot of these names, on the land */
    private _on(h: House, names: string[]): {x: number, z: number, wide: number, deep: number}[] {
        return this._laid_(this._plot(h), h, names)
    }
    private _laid_(pieces: Piece[], h: {x: number, z: number, rot: number}, names: string[]) {
        const a = -h.rot * Math.PI / 2, c = Math.round(Math.cos(a)), n = Math.round(Math.sin(a)), across = h.rot % 2 === 1
        return pieces.filter(p => names.includes(p.name)).map(p => { const less = p.name === 'House' ? 1 : p.name === 'Path' ? -0.15 : p.name === 'Haystack' ? 1.4 : p.name === 'Corn' || p.name === 'Square' ? 0 : 0.25; return {x: h.x + c * p.x + n * p.z, z: h.z - n * p.x + c * p.z, wide: (across ? p.deep : p.wide) - less, deep: (across ? p.wide : p.deep) - less} })
    }
    /** where light falls out of windows in the evening: of what was built, and of the first things */
    lamps(): [number, number, number, number][] {
        const out = [...this.town.lamps(this.play.state.houses), ...this.things.lights], v = new Vector3()
        for (const id of ['town-centre', 'cottage-plot', 'cottage', 'town-hall']) for (const c of this._things.get(id)?.children ?? []) if (c.visible) for (const l of c.userData.lights as Vector3[] ?? (c.userData.lights = lightsIn(c))) { v.copy(l).applyMatrix4(c.matrixWorld); out.push([v.x, v.y, v.z, 1]) }
        return out
    }
    private _shaping = 0
    /** where the own town is, and how far round: no cloud lies before it */
    private _town() {
        const own = this.play.state.houses, hall = own.find(h => h.type === 'hall') ?? own[0]
        if (!hall) { this._field.clouds.town.set(0, 0, 0); return }
        let far = 30
        for (const h of own) { const d = Math.hypot(h.x - hall.x, h.z - hall.z); if (d < 150 && d > far) far = d }
        this._field.clouds.town.set(hall.x, hall.z, far + 25)
    }
    /** what the eye must not stand in, so far about a place: houses, and the crowns of trees */
    solids(x: number, z: number, r: number): Solid[] {
        const out: Solid[] = [], land = this._field.land, on = (a: number, b: number) => Math.abs(a - x) < r + 12 && Math.abs(b - z) < r + 12
        for (const h of [...this.play.state.houses, ...this.play.state.theirs]) if (on(h.x, h.z) && h.type !== 'wall') {
            const f = this.town.foot(h) ?? h, y = land.height(f.x, f.z), high = this.town.tall(h) || (h.type === 'hall' ? 14 : 6)
            out.push({x0: f.x - f.wide / 2, x1: f.x + f.wide / 2, z0: f.z - f.deep / 2, z1: f.z + f.deep / 2, y0: y - 1, y1: y + high})
        }
        this._woods?.crowns(x, z, r, out)
        return out
    }
    /** how wet the land is (items/weather.ts) */
    wet = 0
    private _steps: Steps
    /** what stands between the houses (items/gardens.ts) */
    readonly gardens: Gardens
    /** what hangs from the pointer in the sandbox, and what falls out of it (items/hanging.ts) */
    /** wells, stalls, bridges, tables: what one puts on the land in the sandbox */
    readonly things = new Things({height: (x, z) => this._field.land.height(x, z), water: (x, z) => this._field.waterOver(x, z)}, this._field.many)
    readonly hanging = new Hanging((x, z) => this._field.land.height(x, z), NOT_HERE as unknown as Material)
    /** a plant or a stone as it would stand there: what it is made of (null: it is not loaded yet) */
    plant(look: string, size: number, part?: number): Hung | null { const l = this._looks.get(look); return l ? {parts: this._paper(LAND[look.split('.')[0] as Gives]?.item ?? 'wild-tree', look.split('.')[1]) && l.paper || l.levels[this._viewer.scene.mainCamera.position.distanceTo(this._viewer.scene.mainCamera.target) < 38 ? 0 : 1], size, part} : null }
    /** how a part of the land looks (tree.oak-tree.1) */
    lookOf(part: number): string { return this._wild.get(part)?.look ?? this._land!.given[part].kind + '.' + this._land!.given[part].shape }
    /** one is taken away by hand: a tree falls over first */
    fells(part: number, index: number) { if (index < 0) this._woods?.remove(part, true) }
    /** what is in the air has come down: it is drawn where it stands */
    landed() { this._replant() }
    /** the gardens a moment on: what steps aside, the hens */
    private _tends(dt: number, now: number) {
        const s = this.play.state, c = this._viewer.scene.mainCamera, {x, z} = c.target, hour = this._field.time.hour
        if (this.gardens.look([...s.houses, ...s.theirs].filter(h => h.looks), now)) { this._clear(); this.town.changed() }
        const near = [...s.people, ...s.foes].map(p => ({x: p.x, z: p.z, r: p.doing === 'walk' ? 2 : 1.2})), hand = this.hanging.at
        if (hand) near.push({x: hand[0], z: hand[1], r: 3})
        if (this.gardens.hens.step(dt, now / 1000, {x, z, far: c.position.distanceTo(c.target)}, near, hour < 5.8 || hour > 19.6 || YEAR.labGarden.value.w < 0.5 && (this.rain > 0.1 || YEAR.labYear.value.y > 0.3), (a, b) => this._field.land.height(a, b))) this._viewer.setDirty()
    }
    /** how much it rains (items/weather.ts) */
    rain = 0
    /** where the player is about to build (null: nowhere) */
    site(type: BuildingType | null, fit?: Fit, rot = 0) {
        this.town.ghost(type, fit, rot)
        this._field.hold(type && fit ? fit : null, !fit?.no)
        // bushes, pots and small things in its way draw in, and come out again when it has passed
        if (type && fit) {
            if (!this._held) { this._ducks.clear(); for (const [id, all] of this._things) if (this._yields(id)) for (const c of all.children) { const size = new Box3().setFromObject(c).getSize(new Vector3()); if (c.visible && Math.max(size.x, size.z) < 3.4) this._ducks.add(c, Math.max(size.x, size.z)) } }
            this._held = fit
            this._ducks.under(fit)
        } else if (this._held) {
            const {x, z} = this._held, half = this._field.land.like.size / 2
            // (they stay in where it was set down)
            if ([...this.play.world.buildings.values()].some(b => Math.hypot(b.x - half - x, b.z - half - z) < 1)) this._ducks.stay(this._held)
            this._ducks.under(null)
            this._held = null
        }
    }
    private _ducks = new Ducks()
    private _held: Fit | null = null
    /** it is no hindrance to who builds: it goes where a building comes */
    private _yields(id: string) { return !GIVES[id] && this._table.get(id).of !== 'plot' }

    /** a wall as it would be: each step green, or red where it cannot (null: none) */
    line(steps: {x: number, z: number, ok: boolean}[] | null) {
        this._line.visible = !!steps?.length
        const l = this._line.children as Mesh[]
        while (l.length < (steps?.length ?? 0)) { const m = new Mesh(new BoxGeometry(1.86, 1.5, 1.86).translate(0, 0.75, 0), new UnlitMaterial({transparent: true, opacity: 0.5}) as any); m.castShadow = false; m.userData.__keepShadowDef = true; this._line.add(m) }
        l.forEach((m, k) => { const s = steps?.[k]; m.visible = !!s; if (s) { m.position.set(s.x, this._field.land.height(s.x, s.z), s.z); (m.material as unknown as UnlitMaterial).color.set(s.ok ? '#3ddc70' : '#f43f3f') } })
    }

    /** which building a ray meets first: those that were built, and the town centres (the hall itself, not its yard) */
    hit(ray: Ray): {house: House, far: number} | null {
        const s = this.play.state, all = [...s.houses, ...s.theirs], b = this.town.hit(ray, all)
        let best = b && all.some(h => h.id === b.id) ? {house: all.find(h => h.id === b.id)!, far: b.far} : null
        const near = (o: Object3D, h: House | undefined) => { if (!h) return; const {far} = meets(ray, o); if (far < (best?.far ?? Infinity)) best = {house: h, far} }
        const at = this._all('town-centre')
        this._things.get('town-centre')?.children.forEach((c, k) => {
            const p = at[k]
            if (!p || !c.visible) return
            const hall = c.getObjectByProperty('name', 'town-hall') ?? c.children.find(o => o.userData.item === 'town-hall') ?? c
            near(hall, all.find(h => h.type === 'hall' && !h.looks && Math.hypot(h.x - p[0], h.z - p[1]) < 6))
        })
        // (the cottage that stands there from the start)
        for (const id of ['cottage-plot', 'cottage']) this._things.get(id)?.children.forEach((c, k) => { const p = this._all(id)[k]; if (p && c.visible) near(c, all.find(h => h.type === 'house' && !h.looks && Math.hypot(h.x - p[0], h.z - p[1]) < 6)) })
        return best
    }
    /** the same from a place, one way (tests of the page) */
    hitAt(from: Vector3, way: Vector3) { return this.hit(new Ray(from, way)) }
    /** what the guide points at: a ring that lies on the ground about it, and over it an arrow that comes and goes (null: nothing) */
    point(at: {x: number, z: number, up: number, wide?: number} | null) {
        if (!at) { if (this._points) this._points.visible = false; return }
        if (!this._points) {
            const yellow = new UnlitMaterial({color: '#ffd94a'}) as any
            this._points = new Object3D()
            this._points.add(new Mesh(new TorusGeometry(1, 0.05, 6, 48).rotateX(Math.PI / 2), yellow), new Mesh(new ConeGeometry(0.42, 0.75, 4).rotateX(Math.PI).translate(0, 0.38, 0), yellow))
            for (const c of this._points.children) { c.castShadow = false; c.userData.__keepShadowDef = true; c.userData.userSelectable = false }
            this.root.add(this._points)
        }
        const t = performance.now() / 1000, y = this._field.land.height(at.x, at.z), [ring, arrow] = this._points.children, w = at.wide ?? 0.9
        this._points.visible = true
        this._points.position.set(at.x, y, at.z)
        ring.position.y = 0.14
        ring.scale.set(w, 1, w)
        arrow.position.y = at.up + 0.5 + 0.28 * Math.abs(Math.sin(t * 2.6))
        arrow.rotation.y = t * 0.9
    }
    private _points?: Object3D
    /** what the pointer is over (null: nothing to be had there): a pale ring, or a frame */
    hover: {x: number, z: number, wide: number, deep?: number} | null = null
    /** where an order dragged from someone will take them (a finger) */
    aim: {x: number, z: number} | null = null
    private _flash: {x: number, z: number, at: number, colour: string} | null = null
    /** an order was given there: a ring that closes */
    flash(x: number, z: number, colour: string) { this._flash = {x, z, at: performance.now(), colour} }

    /** a ring under each of those picked, a frame round each building; what one looks at, is over, sends to, and where the trained go */
    private _mark() {
        const chosen = this.play.chosen, s = this.play.state, land = this._field.land, rings: [x: number, z: number, wide: number, colour: string][] = [], frames: [x: number, z: number, wide: number, deep: number, colour: string][] = []
        for (const p of chosen) rings.push([p.x, p.z, p.kind === 'scout' || p.kind === 'rider' ? 1.2 : p.kind === 'battering-ram' || p.kind === 'stone-thrower' ? 2 : 0.55, '#7be07b'])
        const l = s.looked, o = l?.source !== undefined ? s.sources.find(q => q.id === l.source && q.left > 0) : undefined, f = l?.foe !== undefined ? s.foes.find(q => q.id === l.foe) : undefined
        if (o) rings.push([o.x, o.z, o.wide / 2 + 0.5, '#ffd24a'])
        if (f) rings.push([f.x, f.z, 0.7, '#ff5a4a'])
        for (const h of [...s.houses.filter(q => s.pickedHouses.includes(q.id)), ...s.theirs.filter(q => q.id === l?.house)]) {
            const t = h.type === 'hall' && !h.looks && !h.owner && s.town ? s.town : h
            frames.push([t.x, t.z, t.wide + 1.4, t.deep + 1.4, h.owner ? '#ff5a4a' : '#7be07b'])
            if (h.rally) rings.push([h.rally.x, h.rally.z, 0.5, '#ffd24a'], [h.rally.x, h.rally.z, 0.9, '#ffd24a'])
        }
        if (this.hover) { const {x, z, wide, deep} = this.hover; if (deep === undefined) rings.push([x, z, wide, '#ffffff']); else frames.push([x, z, wide, deep, '#e8e4d8']) }
        if (this.aim) rings.push([this.aim.x, this.aim.z, 1.4, '#7be07b'], [this.aim.x, this.aim.z, 0.5, '#7be07b'])
        if (this._flash) { const {x, z, at, colour} = this._flash, k = (performance.now() - at) / 550; if (k < 1) { rings.push([x, z, 0.25 + 1.3 * (1 - k), colour]); this._viewer.setDirty() } else this._flash = null }
        const colour = (m: Mesh, c: string) => (m.material as unknown as UnlitMaterial).color.set(c), plain = (m: Mesh) => { m.castShadow = false; Object.assign(m.userData, {__keepShadowDef: true, userSelectable: false}); return m }
        while (this._rings.length < rings.length) { const m = plain(new Mesh(new TorusGeometry(1, 0.075, 6, 40).rotateX(Math.PI / 2), new UnlitMaterial() as any)); this._rings.push(m); this.root.add(m) }
        this._rings.forEach((m, k) => { const r = rings[k]; m.visible = !!r; if (r) { m.position.set(r[0], land.height(r[0], r[1]) + 0.1, r[1]); m.scale.set(r[2], 0.6, r[2]); colour(m, r[3]) } })
        while (this._frames.length < frames.length) { const g = new Object3D(); for (let k = 0; k < 4; k++) g.add(plain(new Mesh(new BoxGeometry(1, 0.05, 1), new UnlitMaterial() as any))); this._frames.push(g); this.root.add(g) }
        this._frames.forEach((g, n) => {
            const r = frames[n]
            g.visible = !!r
            if (!r) return
            const [x, z, w, d, c] = r
            g.position.set(x, land.height(x, z) + 0.12, z)
            g.children.forEach((m, k) => { const along = k < 2, side = k % 2 ? 1 : -1; m.scale.set(along ? w + 0.14 : 0.14, 1, along ? 0.14 : d); m.position.set(along ? 0 : side * w / 2, 0, along ? side * d / 2 : 0); colour(m as Mesh, c) })
        })
    }

    /** the ground a house stands on: its walls and a little more */
    private _floor(id: 'town-hall' | 'cottage') { return {wide: this._table.number(id, 'width') + 0.75, deep: this._table.number(id, 'depth') + 0.75} }
    private _clearing(id: string): [Outline, number] | undefined { if (this._table.get(id).of === 'paving') { const w = this._table.number(id, 'wide') + 0.1, l = this._table.number(id, 'long') + 0.1; return [box(0, 0, w, l), Math.hypot(w, l) / 2 + 0.2] } const plot = this._plots.get(id); if (plot) { const flat = plot.filter(p => ['House', 'Path', 'Bed', 'Wood pile', 'Barrels'].includes(p.name)); const t = this._table, house = t.choice(id, 'house'), w = t.number(house, 'width'), d = t.number(house, 'depth'); return [flat.flatMap(p => p.name === 'House' ? (t.choice(house, 'plan') === 'hall' ? hallFloor(w, d) : [[0, 0, w + 0.7, d + 0.7]]).map(([x, z, a, b]) => box(p.x + x, p.z + z, a, b)) : [box(p.x, p.z, p.wide, p.deep)]).reduce(both), Math.hypot(this._table.number(id, 'wide'), this._table.number(id, 'deep')) / 2] } if (id !== 'cottage') return CLEAR[id]; const {wide, deep} = this._floor(id); return [box(0, 0, wide, deep), Math.hypot(wide, deep) / 2 + 0.3] }

    /** the `k`th of one of them, there */
    private _stood(id: string, k: number, [x, z, turn = 0]: Place): Standing {
        const c = Math.cos(turn), n = Math.sin(turn), across = Math.abs(n) > 0.7, t = this._table, pieces = this._plots.get(id) ?? [], home = pieces.find(p => p.name === 'House')
        // (turned by quarters: as wide as it was deep)
        const at = (a: number, b: number, wide: number, deep: number): Box => { const mx = x + c * a + n * b, mz = z - n * a + c * b, w = (across ? deep : wide) / 2, d = (across ? wide : deep) / 2; return {x0: mx - w, z0: mz - d, x1: mx + w, z1: mz + d} }
        const {wide, deep} = this._floor(id === 'town-centre' ? 'town-hall' : 'cottage'), more = id === 'town-centre' ? 0 : id === 'cottage' ? 0.6 : 0, house = at(home?.x ?? 0, home?.z ?? 0, wide + more, deep + more)
        const solid = pieces.filter(p => !['Path', 'Flag', 'Bush', 'House', 'Square'].includes(p.name)).map(p => { const own = STANDS[p.name]; return at(p.x, p.z, own ? Math.min(own, p.wide) : p.wide, own ? Math.min(own, p.deep) : p.deep) })
        const lot = pieces.length ? at(0, 0, t.number(id, 'wide'), t.number(id, 'deep')) : house, d = (house.z1 - house.z0) / 2 + 0.9
        return {owner: id === 'town-centre' ? k : 0, type: id === 'town-centre' ? 'hall' : 'house', turn, lot, house, solid, door: [(house.x0 + house.x1) / 2 - n * (across ? (house.x1 - house.x0) / 2 + 0.9 : d), (house.z0 + house.z1) / 2 - c * d]}
    }
    /** What stands at the start as buildings: the town centre, the cottage on its plot or by itself. What of it one walks round (a fence, to its gate), and where its door is */
    private _standing(): Standing[] {
        return STOOD.filter(id => this.has(id)).flatMap(id => this._all(id).map((p, k) => this._stood(id, k, p)))
    }

    /** The game from its start: as many as the table says, all there is to gather full */
    begin() {
        this._evened.clear(); this._evenFor = ''; if (this._lots.size) { this._lots.clear(); this._field.reset(); this._field.clear(this._clears) }
        const sources: Omit<Source, 'id'>[] = [], t = this._table, land = this._field.land, w = land.water
        for (const [item, g] of Object.entries(GIVES)) if (this.has(item)) this._all(item).forEach(([x, z, turn = 0], index) => {
            for (const [part, [a, b]] of (g.parts ?? [[0, 0, 1, 0]] as typeof GROVE).entries()) sources.push({item, index, part, what: g.what, kind: g.kind, wide: g.wide, left: t.number('gathering-rule', g.amount), x: x + Math.cos(turn) * a + Math.sin(turn) * b, z: z - Math.sin(turn) * a + Math.cos(turn) * b})
        })
        if (this._land) for (const k of this._given) { const g = this._land.given[k], l = LAND[g.kind]; sources.push({item: l.item, index: -1, part: k, what: l.what, kind: g.kind, wide: l.wide, left: t.number(...l.amount), x: g.x, z: g.z}) }
        const [hx, hz] = this.home, steep = this._land?.steep, big = this._land?.big, half = land.like.size / 2, shuts = w ? (x: number, z: number) => Math.abs(x - w.at[0]) < w.side / 2 && Math.abs(z - w.at[1]) < w.side / 2 && land.height(x, z) < w.level + 0.05 : steep
        const c = this.chosen, others = PEOPLES.filter(p => p !== (c?.people ?? 'lowland')), start: Start = {
            people: c?.people, known: c?.known, rivals: this._battle ? this._others.map((_, k) => ({name: TOWNS[k], people: others[k % others.length], level: c!.level, colour: t.colour('opponent-rule', COLOURS[k])})) : [],
            yard: {x: YARD.x + hx, z: YARD.z + hz}, round: ROUND.map(([x, z]) => [x + hx, z + hz]),
            villagers: this.has('villager') ? Math.round(t.number('villager', 'count')) : 0, scouts: this.has('scout') ? Math.round(t.number('scout', 'count')) : 0, sources, buildings: this._standing(),
            height: (x, z) => land.height(x, z), ...big ? {size: land.like.size, ground: big.ground, starts: this._land!.starts} : {}, shut: (x, z) => { const g = this._laid.get(Math.floor((z + half) / 2) * Math.round(half) + Math.floor((x + half) / 2)) ?? big?.ground(x, z); return g !== undefined ? g === Ground.Water || g === Ground.Rock : !!shuts?.(x, z) },
        }
        this._laid.clear()
        if (this._kept) this.play.load(start, this._kept); else this.play.restart(start)
        this._kept = null
        this._natural = this.play.world.map.ground.slice()
        this._waters()
        if (c) {
            if (this._fog && this._fog.size !== land.like.size) { this._fog.mesh.removeFromParent(); this._fog.mesh.geometry.dispose(); this._fog = undefined }
            if (!this._fog) { this._fog = new Fog(land.like.size, land.open); this.root.add(this._fog.mesh) }
            this._fog.begin((x, z) => land.height(x, z))
        }
        // (where all is known it lies about the land only)
        if (this._fog) this._fog.mesh.visible = !!c
        // (all there again)
        for (const o of this.play.state.sources) if (o.index >= 0 && this._gone.size) { const thing = this._things.get(o.item)?.children[o.index], part = GIVES[o.item].parts ? thing?.children[o.part] : thing; if (part) part.visible = true }
        if (this._gone.size) this._plant()
        this._gone.clear()
    }

    /** what of the made land stands: not what is still in scratch, nor what would stand in the town's own things */
    private _choose(all: boolean) {
        const m = this._land!, t = this._table, share = t.number('made-map', 'woods'), near: [x: number, z: number, far: number][] = []
        if (!all) {
            for (const id of Object.keys(PLACES)) if (this.has(id)) for (const [x, z] of STOOD.includes(id) ? this.places(id) : this._all(id)) near.push([x, z, ROOM + (t.get(id).of === 'plot' ? Math.hypot(t.number(id, 'wide'), t.number(id, 'deep')) / 2 : id === 'cottage' ? 5 : id === 'tree-grove' ? 7 : 0)])
            for (const [x, z] of this._others) near.push([x, z, ROOM + Math.hypot(t.number('town-centre', 'wide'), t.number('town-centre', 'deep')) / 2])
            for (const [x, z] of [...ROUND, [YARD.x, YARD.z]]) near.push([x + this.home[0], z + this.home[1], 3])
            if (this._village) near.push(...this._village.clear)
        }
        this._given = m.given.slice(0, this._first.given.length).flatMap((g, k) => (all || this.has(LAND[g.kind].item)) && (g.kind !== 'tree' || k * 0.618 % 1 < share) && near.every(([x, z, far]) => Math.hypot(g.x - x, g.z - z) > far) ? [k] : [])
    }
    /** each tree's kind and size, by the ground it stands on, once there are wild ones out of scratch */
    private _wild = new Map<number, {look: string, size: number}>()
    private _sort() {
        this._wild.clear()
        const m = this._land!, kinds = kindsOf(this._table, id => this.has(id) && this.has('wild-tree'))
        if (!kinds.some(k => !k.small)) return
        const all = this._given.filter(k => m.given[k].kind === 'tree'), hs = all.map(k => m.height(m.given[k].x, m.given[k].z)), lo = Math.min(...hs), span = Math.max(4, Math.max(...hs) - lo)
        // (wet: lower than the land about it, or where the meadow is lush)
        const {big} = m
        if (big) { forest(all.map(k => m.given[k]), kinds, (x, z) => big.kind(x, z) === 'desert' ? {wet: 0.02, high: 0.62} : {wet: Math.min(1, Math.max(0, big.wet(x, z) * 1.15 - 0.08)), high: Math.min(1, Math.max(0, 1.12 - 1.25 * big.warm(x, z)))}).forEach((s, n) => this._wild.set(all[n], {look: 'tree.' + s.kind + (s.shape ? '.' + s.shape : ''), size: s.size})); return }
        const wet = (x: number, z: number) => { const h = m.height(x, z); let about = 0; for (let a = 0; a < 8; a++) about += m.height(x + 22 * Math.cos(a * Math.PI / 4), z + 22 * Math.sin(a * Math.PI / 4)) / 8; return Math.min(1, Math.max(0, 0.45 + (about - h) * 0.22 - 0.25 * ((h - lo) / span - 0.4))) }
        forest(all.map(k => m.given[k]), kinds, (x, z) => ({wet: wet(x, z), high: (m.height(x, z) - lo) / span})).forEach((s, n) => this._wild.set(all[n], {look: 'tree.' + s.kind + (s.shape ? '.' + s.shape : ''), size: s.size}))
    }
    /** the woods and stones drawn, all that stand */
    private _plant() {
        const m = this._land
        if (!m || !this._woods) return
        const air = this.hanging.parts, land = this._field.land, all: Still[] = this._given.filter(k => !air.has(k) && (m.given[k].kind === 'deer' || this._looks.has(this._wild.get(k)?.look ?? m.given[k].kind + '.' + m.given[k].shape))).flatMap(k => { const g = m.given[k]; return g.kind === 'deer' ? [] : [{id: k, look: this._wild.get(k)?.look ?? g.kind + '.' + g.shape, x: g.x, z: g.z, y: land.height(g.x, g.z), size: this._wild.get(k)?.size ?? g.size, turn: g.turn}] })
        this._woods.fill([...all, ...this._rocks()])
        // (past the edge they go on: nobody cuts those)
        this._far!.fill(this._field.onward(all).map((t, k) => ({...t, id: -1 - k})))
        // (the looks are kept, and so are their materials. What stands is drawn by others, the same from near and from afar: these are for a tree
        // that falls or hangs from the hand, one of each kind, as the first time would hold the picture up)
        for (const k of new Set(all.map(a => a.look))) for (const parts of this._looks.get(k)!.levels) for (const {material: own} of parts) own.userData.disposeOnIdle = false
        for (const k of new Set(all.map(a => a.look.split('.').slice(0, 2).join('.')))) { const one = all.find(a => a.look.startsWith(k))!; this.town.warm(this._looks.get(one.look)!.levels[1], true, true) }
        this._woods.update(this._viewer.scene.mainCamera as any)
        this.hanging.swept()
        this._field.wooded(all.filter(a => a.look.startsWith('tree')).map(a => [a.x, a.z, ((this._looks.get(a.look) as {wide?: number}).wide ?? 3) * 0.5 * a.size] as [number, number, number]))
    }
    /** the deer, as they are at a moment */
    private _deer(time: number) {
        const h = this._herd, m = this._land
        if (!h || !m) return
        const land = this._field.land, looks = this._table.number('deer', 'food'), of = (x: number, z: number, angle: number, k: number, moves: boolean, lies: number | null) => ({x, z, y: land.height(x, z), angle, step: moves ? time * 8 + k : null, graze: !moves && Math.sin(time * 0.4 + k) > 0.3, antlers: k % 3 === 0, lies})
        h.draw(this._still ? this._given.filter(k => m.given[k].kind === 'deer').map(k => of(m.given[k].x, m.given[k].z, m.given[k].turn, k, false, null))
            : this.play.state.sources.filter(o => o.kind === 'deer' && o.left > 0).map(o => of(o.x, o.z, o.angle ?? 0, o.part, !!o.moves, o.alive === false ? o.left / looks : null)), !this._bare && sketchesNow() && this._paper('deer'))
    }

    /** The field and its things by the stages, as they are now; `all` false: the field by itself, whatever its parts' stages; `world`: without what is the game's own */
    async sync(all: boolean, world = false, bare = false) {
        let woods: Promise<void> | null = null
        const me = ++this._turn, f = this._field, t_ = this._table, like = all && (bare || this.has('made-map')) ? this._madeLike() : null
        this._bare = bare
        this._still = bare || world
        this._land = like && made(like)
        if (this._land) {
            this._first.given = this._land.given
            // (as the player left it)
            const o = this._opened
            if (o && !bare) { const given = this._land.given.map(g => ({...g})); for (const [k, g] of o.more) given[k] = g; this._mine = {given, stands: []} }
            if (this._mine && !bare) this._land = {...this._land, given: this._mine.given}
        }
        // (the town goes where the land has room for it)
        const [tx, tz] = (this.moved['town-centre'] ?? PLACES['town-centre'])[0]
        this.home = this._land ? [Math.round(this._land.starts[0][0] - tx), Math.round(this._land.starts[0][1] - tz)] : [0, 0]
        // (the others' the same, their doors to the middle of the land)
        this._others = this._land && this._battle ? this._land.starts.slice(1).map(([x, z]) => [Math.round(x), Math.round(z), faceRot(x, z, 0, 0) * -Math.PI / 2] as Place) : []
        const inside = Object.keys(PLACES).filter(id => all && !bare && !(world && OF_GAME.includes(id)) && id !== 'pond' && !WALKERS.includes(id) && this.has(id))
        f.grass.root.visible = !all || this.has('grass-blades')
        f.grains.root.visible = !all || this.has('sand-grains')
        // (the lane, the stream and the gardens of each town: nothing of them on a land by itself)
        const towns: Place[] = this._land && all && !bare && !world && this.has('town-centre') ? [this.places('town-centre')[0], ...this._others] : []
        this._village = towns.length ? village(towns, id => this.has(id)) : null
        const ways = (this._village?.strokes ?? []).filter(s => s.tool === 'stream' || s.tool === 'road').flatMap(s => GroundState.dabs(s).map(([x, z]) => ({x, z, r: s.wide / 2 + (s.tool === 'stream' ? 0.8 : 0.2), what: s.tool === 'stream' ? 'stream' : 'lane'})))
        this.play.ways = (x, z) => ways.find(w => Math.hypot(w.x - x, w.z - z) < w.r)?.what ?? (this._field.state.waterAt(x, z) !== null ? 'water' : null)
        f.compose({village: this._village, made: like, sand: !all || this.has('sand-soil'), pond: all && this.has('pond') && this.places('pond').length ? [this.places('pond')[0][0], this.places('pond')[0][1]] : null})
        for (const [id, o] of this._things) o.visible = inside.includes(id)
        for (const id of ['town-centre', 'cottage-plot']) if (this.has(id)) this._plots.set(id, await plotPieces(this._table, id)); else this._plots.delete(id)
        if (me !== this._turn) return
        if (this._land) {
            const by = JSON.stringify(['small-tree', 'berry-bush', 'stone-outcrop', ...WILD].map(id => t_.get(id).settings))
            if (by !== this._lookBy) { this._lookBy = by; this._looks.clear() }
            this._choose(bare)
            this._sort()
            if (this._mine && !bare) {
                this._first.stands = this._given.filter(k => k < this._first.given.length)
                const o = this._opened
                if (o) { const gone = new Set(o.gone); this._mine.stands = [...new Set([...this._first.stands, ...o.more.map(([k]) => k)])].filter(k => !gone.has(k)); for (const [k, look, size] of o.wild) this._wild.set(k, {look, size}); this._opened = null }
                this._given = this._mine.stands
            } else this._first.stands = [...this._given]
            const need = new Set(this._given.flatMap(k => { const g = this._land!.given[k]; return g.kind === 'deer' ? [] : [this._wild.get(k)?.look ?? g.kind + '.' + g.shape] }))
            // (what is to stand comes meanwhile; the woods as soon as all their kinds are there)
            // (of the wild ones first the young shape, for all of its kind: a wood stands at once; the grown ones take their place as they come)
            const wild = [...need].filter(k => !this._looks.has(k) && WILD.includes(k.split('.')[1])), load = async(k: string, shape: number) => speciesLook(pageViewer(), speciesOf(t_, k.split('.')[1], shape)), planted = () => { if (me === this._turn) this._plant() }
            woods = Promise.all([...need].filter(k => !this._looks.has(k)).map(async k => { this._looks.set(k, wild.includes(k) ? await load(k, 0) : await lookOf(t_, k)) })).then(planted)
            const grown = wild.filter(k => k.split('.')[2])
            // (on a slow line they would keep the town waiting)
            const stands = async() => { while (this.has('town-centre') && !bare && !world && !this._things.get('town-centre')?.children[0]?.children.length && me === this._turn) await new Promise(r => setTimeout(r, 150)) }
            if (grown.length) void woods.then(stands).then(async() => Promise.all(grown.map(async k => { const l = await load(k, Number(k.split('.')[2])); this._looks.set(k, l) }))).then(planted).catch(e => console.error(e))
            if (!this._woods) { this._woods = new Woods(this._looks, this._field.many); this._far = new Woods(this._looks, this._field.many); this._woods.fell = (x, y, z, long) => this.town.dust.ring(x, y, z, long * 0.5, long * 0.5, 0, 0.7, '#dcd9ae'); this._herd = new Herd(); this.root.add(this._woods.root, this._far.root, this._herd.root) }
        }
        if (this._woods) this._woods.root.visible = this._far!.root.visible = this._herd!.root.visible = !!this._land
        // (numbers of a building's item: those that stand are made anew)
        const looks = JSON.stringify(Object.values(this.play.kinds).map(k => t_.get(ITEM_OF[k]).settings))
        if (looks !== this._townBy) { this._townBy = looks; this.town.forget(); this._kinds = all && !world && !bare }
        this.town.root.visible = this._fight.root.visible = all && !world && !bare
        if (!this.town.root.visible) this.line(null)
        const land = JSON.stringify([like, this._given, this._lookBy])
        if (this._land && land !== this._landBy) { this._landBy = land; this._plant() }
        this._inside = inside
        this._open()
        this._clear()
        if (all && !world && !bare) {
            if (!this._folk && (this.has('villager') || this.has('scout'))) {
                const p = new People(this._viewer)
                this._folk = new Folk(p, this._table)
                this.root.add(p.root)
            }
            // what the game starts with has changed: it begins again
            const t = this._table, start = JSON.stringify([...Object.keys(GIVES), 'town-centre', 'cottage-plot', 'cottage'].map(id => this.has(id) && this.places(id)).concat([this.has('sight-rule'), this.has('raiding-rule'), this.has('villager') && t.number('villager', 'count'), this.has('scout') && t.number('scout', 'count'), this.has('starting-stock-rule') && JSON.stringify(t.get('starting-stock-rule').settings), ...['tree', 'bush', 'outcrop'].map(k => t.number('gathering-rule', k)), String(this.has('pond') && this.places('pond')), ...String(this.has('cottage') && JSON.stringify(this._floor('cottage'))), JSON.stringify([...this._plots]), land, JSON.stringify(this.chosen)] as any))
            if (start !== this._start) { this._start = start; this.begin() }
        }
        if (this._folk) this._folk.people.root.visible = all && !world && !bare
        // each as soon as it is there, all of them at once; the kinds of buildings only then
        await Promise.all([woods, ...inside.map(async id => this._stand(id, me))])
        if (me !== this._turn) return
        await this.show()
        this.root.updateMatrixWorld(true)
        if (this._kinds) { this._kinds = false; if (this._field.rocks) this.town.warm([this._field.rocks.sample], true); void this.town.prepare(this.play.kinds) }
    }
    /** the kinds of buildings are to be made */
    private _kinds = false

    /** one of the first things: made if it is not there, and each of it at its place */
    private async _stand(id: string, me: number) {
        const t_ = this._table, f = this._field, rivals = id === 'town-centre' ? this._others : []
        // (one of other numbers is made anew)
        const i = t_.get(id), by = JSON.stringify([i.settings, id === 'tree-grove' && t_.get('small-tree').settings, i.of === 'plot' && [t_.choice(id, 'house'), 'player-flag', 'garden-fence', 'garden-path', 'small-tree', 'round-bush', 'flowering-bush', 'tall-bush'].map(k => t_.get(k).settings), t_.colour('coat-fabric', 'player')])
        if (by !== (this._by.get(id) ?? '')) { this._by.set(id, by); this._ones.delete(id); this._things.get(id)?.clear(); for (const [k, m] of this._sketches) if (k.startsWith(id + ':')) { this._sketches.delete(k); for (const c of m.children) (c as Mesh).geometry.dispose() } }
        if (!this._ones.has(id)) {
            const one = (await preview(i, t_, true)).object
            if (!one) return
            if (!this._ones.has(id)) {
                // (what is there many times is drawn so: stands.ts)
                one.traverse(c => { if (!(c as Mesh).isMesh) return; if (!c.userData.__keepShadowDef) c.castShadow = c.receiveShadow = true; if (!STOOD.includes(id) && i.of !== 'plot') (c as Mesh).geometry.userData.many = true })
                this._ones.set(id, one)
                if (!this._things.has(id)) {
                    const o = new Object3D()
                    o.name = id
                    this._things.set(id, o)
                    this.root.add(o)
                }
            }
        }
        const one = this._ones.get(id)!, house = whole.get(one)
        // (those of the others are copies of one that is whole)
        const o = this._things.get(id)!, whole_ = this._all(id)
        let places = whole_
        const put_ = () => {
            o.visible = true
            while (o.children.length > places.length) o.remove(o.children[o.children.length - 1])
            while (o.children.length < places.length) o.add(o.children.length ? id === 'town-centre' ? inColour(ownCopy(one), t_.colour('opponent-rule', COLOURS[o.children.length - 1])) : house ? ownCopy(one) : one.clone() : one)
            // (on the ground as it is now)
            o.children.forEach((c, k) => { const [x, z, turn = 0] = places[k]; c.position.set(x, f.land.height(x, z), z); c.rotation.y = turn; hold(c) })
        }
        // (one's own at once; the others are copies of it, once it is whole)
        if (house && places.length > 1) { places = places.slice(0, 1); put_(); await this.show(this.drawn, id); await house; if (me !== this._turn) return; places = whole_ }
        put_()
        await this.show(this.drawn, id)
        this.town.changed()
        if (house && !rivals.length) await house.then(async() => { if (me !== this._turn) return; one.traverse(c => { if ((c as any).isMesh && !c.userData.__keepShadowDef) c.castShadow = c.receiveShadow = true }); for (const k of [...this._sketches.keys()]) if (k.startsWith(id + ':')) this._sketches.delete(k); for (const c of o.children) for (const q of this._drawnIn(c)) q.removeFromParent(); put_(); await this.show(this.drawn, id); this.town.changed() })
    }
}
