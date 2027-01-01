import {largeLand} from '../play/maps/index.js'
import {DataUtils, BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, type IMaterial, Mesh, type PerspectiveCamera, PhysicalMaterial, RepeatWrapping, SRGBColorSpace, type Texture, TextureLoader, Vector3} from 'threepipe'
import type {Table} from '../items/table.js'
import {dressMaterial, KIND, SUN, UNDER} from '../looklab/style.js'
import type {makeViewer} from '../review/look.js'
import {SHARE, Grass, type GrassLike} from './grass.js'
import {GroundMesh, resend} from './ground.js'
import {Beyond, ENDS, past, TURNS} from './beyond.js'
import {box} from './border.js'
import {rock, slabs} from '../items/general.js'
import {Laid} from '../motion/laid.js'
import {coloursAt, dayAt, gardenAt, lampLight, YEAR, yearAt} from '../motion/year.js'
import {cliffLike, Cliffs} from './cliffs.js'
import {Crops, FEET} from './crop.js'
import {Dry, DRY} from './dry.js'
import {type Change, Land, landLike, SAND_AT} from './land.js'
import type {River} from '../play/big.js'
import {Ground} from '../sim/map.js'
import {made as madeLand, type MadeLike, sizeOf} from '../play/made.js'
import {Crags, crags} from './crags.js'
import {Many} from './many.js'
import {pile, pilesLost, piling} from '../looklab/stuff.js'
import {grainLike, SandGrains} from './sand.js'
import {fill, type Pond, pond} from './pond.js'
import {levelled, Road, square, terrace, type Terrace, wallOf} from './roads.js'
import {type Dots, drain, edged, Flowers, MEADOW, type Meadow, meadowMap, meadowTexture} from './meadow.js'
import {type Box, grows, Undergrowth} from './undergrowth.js'
import {type Rect, footing, type Brush, GroundState, type Stroke, type Taken, TICK} from './state.js'
import {keepTread, readTread} from './tread.js'
import {type Sky as Airs, Wear, WORN} from './wear.js'
import {Pools, sendState} from './pools.js'
import {load as loadRock, RockFaces} from './rockface.js'
import {packed, Sculpt, type Shape, unpacked, type Work} from './sculpt.js'
import {carve, type Course, course, riverCourse, rocks, Streams} from './stream.js'
import {type Coast, inland, sandLike, sea} from './sands.js'
import {Clouds} from './clouds.js'
import {Sky} from './sky.js'
import {pondLike, waterMaterial, waterUniforms} from './water.js'

// The field, made from its items (items/items.json): the land by its cells, its soil, the grass, the light, the view.
// A setting changed in the table and `apply` again: the field as it says.

type Made = Awaited<ReturnType<typeof makeViewer>>

const grassLike = (t: Table): GrassLike => ({
    perMetre: t.number('grass-blades', 'perMetre'), lush: t.number('grass-blades', 'lush'), foot: t.number('grass-blades', 'foot'), between: t.number('grass-blades', 'between'),
    low: t.number('grass-blade-shape', 'low'), high: Math.max(t.number('grass-blade-shape', 'low'), t.number('grass-blade-shape', 'high')), width: t.number('grass-blade-shape', 'width'), lean: t.number('grass-blade-shape', 'lean'),
    greens: [t.colour('grass-colour', 'deep'), t.colour('grass-colour', 'sunny'), t.colour('grass-colour', 'shade')],
})

/** how high a wave runs up a beach, metres */
const RUN = 0.1
/** the Big land: its desert's sand, and that of its beach, up to so many metres over the sea */
const DESERT = 'dune-sand', BEACH = 'beach-sand', SHORE = 3.4
/** snow lies on its mountains from about this height on */
const PEAKS = 31
/** how many metres of its edge the grass thins out over, into sand */
const THIN = 1.3

/** the smallest part that holds both */
const spread = (a: Box | null, b: Box): Box => a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b

/** whether a thing that stands there has to do with that part */
const beside = ([x0, z0, x1, z1]: Box) => ({about: [x, z, r]}: {about: [number, number, number]}) => x > x0 - r - 3 && x < x1 + r + 3 && z > z0 - r - 3 && z < z1 + r + 3

/** the land as it was before a stroke, in tiles of so many samples a side: taken before anything in them is other */
interface Before {land: Land, tiles: Map<number, Taken>, streams: ReturnType<Streams['take']>, stones: number, walls: number, road: string[]}
const KEPT = 64
/** so much of the last strokes is remembered, to be taken back at once (megabytes); of the others the land is made anew */
const KEEPS = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 24 : 160

export class Field {
    land!: Land
    ground!: GroundMesh
    grass!: Grass
    grains!: SandGrains
    private _soil!: PhysicalMaterial
    private _in: {sand: boolean, pond: [x: number, z: number] | null, /** a land made from a seed, instead of the one drawn by hand */ made?: MadeLike | null, /** what a town begins with: its lane and stream, where flowers grow (items/village.ts) */ village?: {strokes: Stroke[], gardens: [number, number, number][], calm: [number, number, number][]} | null} = {sand: true, pond: null}
    private _stood: Parameters<GroundMesh['clear']>[0] = []
    /** which sand it has: an item that is a variant of *Sand* */
    sandKind = 'dry-sand'
    /** a beach along one side of it, and the sea */
    coast: Coast | null = null
    /** one kind of sand and nothing else, for a picture of it; null: the land as it is */
    private _only: string | null = null
    only(kind: string | null) {
        if (kind === this._only) return
        this._only = kind
        this.rocky = kind === 'rocky-coast'
        this.sandKind = kind && !this.rocky ? kind : 'dry-sand'
        this.coast = null
        this.apply()
    }
    /** a rocky coast instead of all of it */
    rocky = false
    cliffs?: Cliffs
    /** what was done to it, in order; and how it is now for that */
    readonly strokes: Stroke[] = []
    state!: GroundState
    streams!: Streams
    crops?: Crops
    /** roads: which stones lie, and all of them; the walls of terraces */
    private _road = new Road()
    /** the stones of roads: how many there are, whether one lies so near */
    get paving(): Pick<Road, 'many' | 'near'> { return this._road }
    private _stones?: Laid
    private _walls?: Laid
    /** a terrace that is rising */
    private _rises: {t: number, rect: [number, number, number, number], from: Float32Array, to: Float32Array}[] = []
    /** something of it was laid there (for dust, for sound) */
    laid: (x: number, y: number, z: number, what: 'stone' | 'wall' | 'earth') => void = () => { /* the page's */ }
    private _changed: {rect: [number, number, number, number], heights: boolean} | null = null
    private _then = 0
    private _ripe = 0
    /** now, as crops reckon it */
    private get _tick() { return performance.now() / 1000 / TICK }
    /** stones and dry grass on its sand */
    readonly dry: Dry
    /** all there is many of (many.ts) */
    readonly many = new Many()
    /** a sheet of water, where the land has any */
    water: Mesh | null = null
    private _wet = waterUniforms()
    private _waterMat?: PhysicalMaterial
    private _lies = ''
    private _map!: Texture
    /** where it looks, how far off (the light and the sharpness follow) */
    private _at = new Vector3()
    private _far = 37
    /** what needs making again when it changes */
    private _made = ''

    constructor(private _v: Made, readonly table: Table, private _dense = 1) {
        const {scene, renderManager: r} = _v.viewer
        this.dry = new Dry(this.many)
        scene.addObject(this.many.root, {addToRoot: true})
        // (last of all before a picture: whatever came or went for it is known)
        r.addEventListener('preRender', () => {
            this.many.root.visible = !!this.ground?.root.visible
            this.ground?.send(r.webglRenderer)
            if (piling() && pile(r.webglRenderer)) r.resetShadows()
            this.many.sun = UNDER.labSunDir.value
            this.many.time = this.grass?.uniforms.streamTime.value ?? 0
            if (this.many.update(scene.mainCamera, r.webglRenderer)) r.resetShadows()
        })
        _v.viewer.canvas.addEventListener('webglcontextrestored', () => { pilesLost(); this.many.lost(); this.ground?.lost() })
    }

    async load() {
        const stone = loadRock().catch(e => { console.warn('no pictures of the rock:', e) })
        this._map = await new TextureLoader().loadAsync(new URL('../textures/meadow.jpg', import.meta.url).href)
        this._map.colorSpace = SRGBColorSpace
        this._map.wrapS = this._map.wrapT = RepeatWrapping
        this._map.anisotropy = 8
        await stone
        this.apply()
        return this
    }

    /** the lawn's photo */
    get soilMap() { return this._map }

    private _like() { const t = this.table, l = landLike(t); const all = !this._only && largeLand(this._in.made?.kind); return {...l, size: this._in.made ? sizeOf(this._in.made.kind, l.size) : l.size, sand: this._in.sand && !this._in.made ? l.sand : 0, made: this._in.made ?? null, pond: this._in.pond ? {...pondLike(t), at: this._in.pond} : null, dune: all ? [0, 1] as [number, number] : [t.number(this.sandKind, 'dune'), t.number(this.sandKind, 'duneApart')] as [number, number], coast: this._in.sand ? this.coast : null, relief: this.rocky ? {...cliffLike(t), z: -40} : null, ...this._only ? {hill: 0, terrace: 0, hollow: 0, rolling: 0, sand: this.coast || this.rocky ? 0 : 70} : {}} }
    /** which sand it has now: the Big land's is its desert's */
    private get _sand() { return largeLand(this._in.made?.kind) && !this._only ? DESERT : this.sandKind }
    /** what of the land is in: its round of sand, a pond and where */
    compose(what: Field['_in']) {
        if (what.sand === this._in.sand && String(what.pond) === String(this._in.pond) && JSON.stringify([what.made ?? null, what.village ?? null]) === JSON.stringify([this._in.made ?? null, this._in.village ?? null])) return
        // (another land with woods on it: its meadow is worked out once they are known, not twice)
        if (what.made && JSON.stringify(what.made) !== JSON.stringify(this._in.made ?? null)) this._awaits = performance.now()
        this._in = {...what}
        this.apply()
    }
    /** the lots that lie on it, by their middles and sizes: yards and squares, and how trodden each is */
    private _lots = new Map<string, {of: 'yard' | 'square' | 'spot', at: [x: number, z: number, wide: number, deep: number, much: number], rect: Rect}>()
    /** those of a kind, all there are. (They may change every frame, while a plot is pulled) */
    private _lay({of, at}: {of: 'yard' | 'square' | 'spot', at: [x: number, z: number, wide: number, deep: number, much: number]}, within?: Rect): Rect { return of === 'spot' ? this.state.spot(at[0], at[1], at[2] / 2, at[4], within) : this.state.yard(...at, of === 'square', within) }
    private _lie(of: 'yard' | 'square' | 'spot', all: number[][], much?: number) {
        const want = new Map(all.map(y => [of + y.join(), (much === undefined ? y : [...y, much]) as [number, number, number, number, number]])), part: Rect[] = [], about = ([x, z, w, d]: number[]): Box => [x - w / 2 - 1, z - d / 2 - 1, x + w / 2 + 1, z + d / 2 + 1]
        for (const [k, l] of this._lots) if (l.of === of && !want.has(k)) { this.state.unyard(l.rect); this._lots.delete(k); part.push(l.rect); this._dirty = spread(this._dirty, about(l.at)) }
        for (const gone of [...part]) for (const l of this._lots.values()) if (l.rect[0] <= gone[2] && l.rect[2] >= gone[0] && l.rect[1] <= gone[3] && l.rect[3] >= gone[1]) this._lay(l, gone)
        for (const [k, at] of want) if (!this._lots.has(k)) { const rect = this._lay({of, at}); this._lots.set(k, {of, at, rect}); part.push(rect); this._dirty = spread(this._dirty, about(at)) }
        for (const p of part) if (!resend(this._v.viewer.renderManager.webglRenderer, this.state.map, p)) this.state.map.needsUpdate = true
        if (this._dirty) { this._touched = performance.now(); this._v.viewer.setDirty() }
    }
    /** where work is done the earth is trodden: so many lots */
    yards(all: [x: number, z: number, wide: number, deep: number][]) { this._lie('yard', all, 235) }
    /** where people go in and out and stand about the earth is trodden from the first: before doors and gates, about a well (how far round, how much of 255) */
    spots(all: [x: number, z: number, r: number, much: number][]) { this._lie('spot', all.map(([x, z, r, much]) => [x, z, r * 2, r * 2, much])) }
    /** The squares of towns, all there are. `fresh`: one that is new is laid stone by stone, from its middle on */
    private _squares = new Map<string, Laid>()
    private _spare: Laid[] = []
    squares(all: [x: number, z: number, wide: number, deep: number][], fresh = false) {
        const height = (x: number, z: number) => this.land.height(x, z)
        // (and as high as the land is there: it may have been laid level since)
        const key = (q: number[]) => [...q.map(v => v.toFixed(2)), ...[-1, 0, 1].map(k => height(q[0] + k * q[2] / 2, q[1] + k * q[3] / 2).toFixed(3))].join(), want = new Map(all.map(q => [key(q), q]))
        if (want.size === this._squares.size && [...want.keys()].every(k => this._squares.has(k))) return
        for (const [k, l] of this._squares) if (!want.has(k)) { l.clear(); this._spare.push(l); this._squares.delete(k) }
        for (const [k, [x, z, wide, deep]] of want) {
            if (this._squares.has(k)) continue
            let l = this._spare.pop()
            if (!l) { l = new Laid('Square stones', slabs(), 0, 60000); l.mesh.castShadow = false; this._v.viewer.scene.addObject(l.mesh, {addToRoot: true}) }
            this._squares.set(k, l)
            const now = this._now, rows = new Set<number>()
            for (const s of square(x, z, wide, deep, height)) {
                const when = fresh ? now + 0.35 + s.far * 0.085 + 0.12 * Math.abs(Math.sin(s.x * 7.3 + s.z * 3.1)) : -9
                l.add(s.faces, when)
                // (heard as it goes outward, not every stone)
                if (fresh && !rows.has(Math.round(s.far))) { rows.add(Math.round(s.far)); this._coming.push({x: s.x, y: height(s.x, s.z), z: s.z, t: when + 0.3, what: 'stone'}) }
            }
        }
        this._coming.sort((a, b) => a.t - b.t)
        this._lie('square', all, 215)
        this._v.viewer.renderManager.resetShadows()
        this._v.viewer.setDirty()
    }
    /** Corn on plots: middle, width and depth of each acre, all there are. (They may change every frame, while a plot is pulled) */
    private _acres = new Map<string, {rect: Rect, was: Uint8Array}>()
    acres(all: [x: number, z: number, wide: number, deep: number][]) {
        // (each once: a home that was just let go is there as it stands and as it was in the hand)
        const key = (a: number[]) => a.map(v => +v.toFixed(2)).join()
        all = all.filter((a, k) => all.findIndex(o => key(o) === key(a)) === k)
        const keys = all.map(key)
        if (keys.length === this._acres.size && keys.every(k => this._acres.has(k))) return
        let part: Rect | null = null
        const add = (r: Rect) => { part = part ? [Math.min(part[0], r[0]), Math.min(part[1], r[1]), Math.max(part[2], r[2]), Math.max(part[3], r[3])] : [...r] }
        for (const a of [...this._acres.values()].reverse()) { this.state.fallow(a); add(a.rect) }
        this._acres.clear()
        all.forEach((a, k) => { const one = this.state.acre(...a); this._acres.set(keys[k], one); add(one.rect) })
        if (part && !resend(this._v.viewer.renderManager.webglRenderer, this.state.crops, part)) this.state.crops.needsUpdate = true
        this._sown()
        this._v.viewer.setDirty()
    }
    /** where things stand on it, that no grass grows through */
    clear(places: Parameters<GroundMesh['clear']>[0]) {
        const key = ({of, about: [x, z, r]}: typeof places[0]) => [x, z, r, of(x, z), of(x + r * 0.7, z), of(x, z + r * 0.7), of(x + r * 0.5, z + r * 0.5)].map(v => v.toFixed(2)).join(), was = new Map(this._stood.map(p => [key(p), p])), is = new Map(places.map(p => [key(p), p]))
        this._stood = places
        const other = [...[...was].filter(([k]) => !is.has(k)), ...[...is].filter(([k]) => !was.has(k))]
        if (!other.length) return
        for (const [, {about: [x, z, r]}] of other) this._dirty = spread(this._dirty, [x - r - 3, z - r - 3, x + r + 3, z + r + 3])
        this.ground.clear(places, other.length < 200 ? other.map(([, {about: [x, z, r]}]) => [x - r, z - r, x + r, z + r]) : undefined, this._v.viewer.renderManager.webglRenderer)
        this._regrow()
        this._v.viewer.setDirty()
    }

    /** The field as the table says now */
    apply() {
        if (this._only && !this.rocky) this.coast = this.table.choice(this._only, 'coast') === 'sea' ? {z: -44, wide: 26, slope: 0.038, deep: 10} : null
        const t = this.table, scene = this._v.viewer.scene, like = grassLike(t), lie = this._like(), made = [lie.size, ...like.greens, t.colour('grass-soil', 'colour')].join(), lies = JSON.stringify([this._in.village ?? null, lie, sandLike(t, this._sand)])
        this._map.repeat.setScalar(1 / t.number('grass-soil', 'repeat'))
        const soilNew = made !== this._made, landNew = soilNew || lies !== this._lies
        if (soilNew) {
            this._made = made
            this._soil = new PhysicalMaterial({color: t.colour('grass-soil', 'colour'), map: this._map, roughness: 1})
            this._soil.name = 'Meadow soil'
            dressMaterial(this._soil as unknown as IMaterial, {kind: KIND.green, ref: 0.15, greens: like.greens})
            const seen = this.grass?.root.visible ?? true
            this.grass?.root.removeFromParent()
            this.grass = new Grass(lie.size, like, this._dense)
            this.grass.root.visible = seen
            Object.assign(this.grass.uniforms.markMap, {value: this.wear.marks.map})
            Object.assign(this.grass.uniforms.markAt, {value: this.wear.marks.at})
            this.grass.uniforms.markSize.value = this.wear.marks.size
            this.grass.cover(this._soil)
            this.flowers?.root.removeFromParent()
            this.flowers = this.grass.flowers = new Flowers(this.grass.uniforms, SHARE)
            this.grass.root.add(this.flowers.root)
            scene.addObject(this.grass.root, {addToRoot: true})
            scene.addObject(this.sky.mesh, {addToRoot: true})
            scene.addObject(this.clouds.mesh, {addToRoot: true})
            this.grains?.root.removeFromParent()
            this.grains = new SandGrains(lie.size, this.grass.uniforms, this._dense, (x, z, side) => this.land.anySand(x, z, side))
            this.grains.root.visible = seen
            scene.addObject(this.grains.root, {addToRoot: true})
        } else this.grass.set(like)
        if (landNew) {
            // (what was changed by hand stays, as long as the cells are the same ones)
            const hand = this.land && JSON.stringify(this.land.like.made) === JSON.stringify(lie.made) ? this.land.changes : []
            this._lies = lies
            this.land = new Land(lie)
            if (hand.length) this.land.restore(hand)
            this._ground()
        }
        const s = sandLike(t, this._sand), g = grainLike(t), whole = !!this.land.big, u = this.grass.uniforms
        this.grains.set({...g, perMetre: g.perMetre * s.pebbles})
        u.landEarth.value.set(t.colour('bare-soil', 'colour'))
        u.borderSand.value.set(s.colour)
        u.sandRipple.value = s.ripple
        u.sandApart.value = s.apart
        u.sandRippled.value = s.rippled
        u.sandLike.value.set(s.hues, s.streaks, s.crust)
        u.sandWet.value.set(lie.coast ? sea(lie.coast) : 0, RUN, 0.09, lie.coast || whole ? 1 : 0)
        const b = new Color(t.colour(BEACH, 'colour'))
        u.landBeach.value.set(b.r, b.g, b.b, whole ? SHORE : 0)
        const w = this._wet
        w.waterDeep.value.set(t.colour('water', 'deep'))
        w.waterPale.value.set(t.colour('water', 'pale'))
        w.waterSand.value.set(s.colour)
        if (whole) w.waterSand.value.set(this.land.big?.rockyShore ? cliffLike(t).colours[0] : t.colour(BEACH, 'colour'))
        w.waterRun.value = lie.coast || lie.relief || whole ? RUN : 0
        if (lie.relief || whole) { const c = new Color(cliffLike(t).colours[0]); u.landRock.value.set(c.r, c.g, c.b, whole ? 2 : 1) } else u.landRock.value.set(0, 0, 0, 0)
        YEAR.labPeaks.value = whole ? this.land.big?.snowLine ?? PEAKS : 0
        w.waterClear.value = t.number('water', 'clear')
        UNDER.labUnderPale.value.set(t.colour('water', 'pale'))
        UNDER.labUnderDeep.value.set(t.colour('water', 'deep'))
        UNDER.labUnderClear.value = Math.max(0.05, t.number('water', 'clear'))
        w.waterFoam.value = t.number('water', 'foam')
        u.borderFade.value = t.number('soil-border', 'fade')
        u.borderRough.value = t.number('soil-border', 'rough')
        u.borderWave.value = t.number('soil-border', 'wave')
        u.borderThin.value = THIN
        this._light()
        this._v.viewer.setDirty()
    }

    /** how high the land is by itself, before anything was dug or raised */
    private _raw = new Float32Array(0)
    private _ground() {
        this.state?.map.dispose()
        this.state?.crops.dispose()
        this.state?.levels.dispose()
        this.state = new GroundState(this.land)
        this.state.send = (t, rect) => { if (!resend(this._v.viewer.renderManager.webglRenderer, t, rect)) t.needsUpdate = true }
        this._before = null
        const other = this.wear.land(this.state, JSON.stringify(this.land.like.made ?? null))
        this.streams ??= new Streams(this._wet, this._stateUniforms(), this.grass.uniforms as any, this.many)
        this.streams.clear()
        // (its water first: a stream drawn over it has its own level)
        if (this.land.water) { const {at: [x, z], side, level} = this.land.water; this.state.flood(x, z, side, level) }
        this._road.clear()
        this._stones?.clear()
        this._walls?.clear()
        this._rises = []
        this._coming = []
        this._was.clear()
        this._acres.clear()
        this._hands = undefined
        this.rocks?.clear()
        this.rocks ??= new RockFaces(this.land.water?.level ?? -50)
        this._raw = new Float32Array(this.land.samples.length / 2)
        for (let k = 0; k < this._raw.length; k++) this._raw[k] = this.land.samples[k * 2]
        this.land.raw = this._raw
        this._rivers(this.land.big?.rivers ?? [])
        if (this.land.big?.trail) this._do({tool: 'path', ...this.land.big.trail}, false)
        // (yards first: what is painted lies on them)
        for (const l of this._lots.values()) l.rect = this._lay(l)
        for (const s of [...this._in.village?.strokes ?? [], ...this.strokes]) this._do(s, false)
        this.wear.made(this.state)
        this._changed = null
        this.grass.uniforms.stateMap.value = this.state.map
        this.grass.uniforms.streamAge.value = 999
        this.grass.uniforms.cropMap.value = this.state.crops
        if (other && this._kept !== null) { this._tread(this._kept); this._kept = null }
        this._sown()
        this.ground?.dispose()
        this.ground = new GroundMesh(this.land, this._soil)
        this._v.viewer.scene.addObject(this.ground.root, {addToRoot: true})
        const u = this.grass.uniforms
        u.landMap.value = this.ground.map
        // (its samples are at the texels' middles)
        u.borderMap.value = this.ground.sand
        u.borderFrom.value.setScalar(-this.land.like.size / 2 - 0.5 / Land.FINE)
        u.borderSize.value = this.land.side / Land.FINE
        u.landSize.value.set(this.land.like.size, this.land.side, u.landSize.value.z)
        u.landCell.value = this.land.like.cell
        this._wet.waterBed.value = this.ground.map
        this._wet.waterFrom.value.copy(u.borderFrom.value)
        this._wet.waterSize.value = u.borderSize.value
        this._wet.waterRocks.value = this.state.map
        UNDER.labLevels.value = this.state.levels
        this._flooded()
        this._goesOn()
        this._flooded()
        this.ground.clear(this._stood)
        this.water?.removeFromParent()
        this.water?.geometry.dispose()
        this.water = null
        if (this.land.water) {
            const {at: [x, z], side, level} = this.land.water, w = this._wet
            w.waterLevel.value = level
            this._seas.clear()
            this.water = new Mesh(this.land.big ? this._sea() : new BoxGeometry(side, 0.001, side), this._waterMat ??= waterMaterial(w))
            // (as high as a wave runs up: what is dry of it is left out, water.ts)
            this.water.position.set(x, level + (this.land.like.coast || this.land.relief || this.land.big ? RUN : 0), z)
            this.water.receiveShadow = true
            this.water.castShadow = false
            this.water.userData.__keepShadowDef = true
            this.ground.root.add(this.water)
        }
        this.ground.root.add(this.streams.root)
        this.ground.root.add(this.pools.root)
        this.ground.root.add(this.rocks!.root)
        this.pools.clear()
        this._pool()
        this.cliffs?.root.removeFromParent()
        if (this.land.relief) {
            const c = this.cliffs ??= new Cliffs(0), half = this.land.like.size / 2, z = this.land.relief.z
            c.set(this.land.relief, [Math.max(-half, -90), z - 14, Math.min(half, 90), z + this.land.relief.like.deep + 16])
            this.ground.root.add(c.root)
            // (the water knows of those that stand in it)
            for (const b of c.blocks) if (b.y + b.high * 0.45 > -0.15 && b.y - b.high * 0.6 < 0.2) this.state.rock(b.x, b.z, Math.max(b.wide, b.deep) * 0.44)
        }
        this.crags?.root.removeFromParent()
        if (this.land.big) {
            const cliffs = this.crags ??= new Crags(this.many), {big} = this.land, l = this.land.like.made!
            const all = crags(this.land.like.size, (x, z) => this.land.height(x, z), (x, z) => big.cover(x, z) === 1 && big.ground(x, z) === Ground.Rock, l.seed)
            cliffs.set([...all, ...this._mirror(all, c => ({...c, y: c.y - this.land.height(c.x, c.z)})).map(c => ({...c, y: c.y + this.beyond!.height(c.x, c.z)}))], cliffLike(this.table).colours)
            this.ground.root.add(cliffs.root)
        }
        this._stands()
        if (this._awaits) this._bare(); else this._sow()
        this.grass.ground = this.ground.range
        this.grass.span = this.ground.span
        this.grass.refresh()
        this.grains.refresh()
    }

    crags?: Crags
    /** the world past the edge of a Big land (beyond.ts) */
    beyond?: Beyond
    private _goesOn() {
        const u = this.grass.uniforms, {land} = this, all = [u, this._wet]
        u.beyondMap.value?.dispose()
        for (const a of all) { a.beyondMap.value = null; a.beyondHalf.value = 0; a.beyondRiver.value = this._runsOn ? 1 : 0 }
        this.beyond = undefined
        if (!land.like.made) return
        // (how thick its woods stand, on squares of eight metres)
        const {size} = land.like, n = Math.ceil(size / 8), trees = new Float32Array(n * n), own = (v: number) => Math.min(n - 1, Math.max(0, Math.floor((v + size / 2) / 8))), {big} = land, cell = (v: number) => Math.min(land.n - 1, Math.max(0, Math.floor((v + size / 2) / land.like.cell)))
        for (const g of madeLand(land.like.made).given) if (g.kind === 'tree') for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) trees[own(g.z + b * 8) * n + own(g.x + a * 8)] += 0.2
        const b = this.beyond = new Beyond({size, height: (x, z) => land.height(x, z), cover: (x, z) => big ? big.cover(x, z) : land.cover[cell(z) * land.n + cell(x)], wood: (x, z) => Math.min(1, trees[own(z) * n + own(x)]), rivers: this._leaving(), beds: this._beds}), t = b.picture()
        for (const a of all) { a.beyondMap.value = t; a.beyondHalf.value = size / 2 }
        this.ground.around(b)
    }
    /** rivers that leave the land at the sea's level (one that comes from higher up goes on as its dry bed) */
    private _leaving(): {x: number, z: number, wide: number}[] {
        const {big} = this.land, h = this.land.like.size / 2, out: {x: number, z: number, wide: number}[] = []
        for (const {at, wide} of big?.rivers ?? []) for (const last of [false, true]) {
            const place = (k: number): [number, number] => last ? [at[at.length - 2 - k * 2], at[at.length - 1 - k * 2]] : [at[k * 2], at[k * 2 + 1]], [x, z] = place(0), from = Math.max(Math.abs(x), Math.abs(z))
            if (from < h - 14 || this.land.height(x, z) > -0.5) continue
            // (out there its mirror image runs first: where that is when it fades)
            let k = 0
            while (k < at.length / 2 - 1 && Math.max(...place(k).map(Math.abs)) > h - 80) k++
            const [a, b] = place(k), on = Math.abs(x) > Math.abs(z)
            out.push({x: on ? x : a, z: on ? b : z, wide: wide[last ? 1 : 0]})
        }
        return out
    }
    /** What stands near the edge stands there once more on its other side, the other way round, fewer and fewer farther out */
    private _mirror<T extends {x: number, z: number, turn: number}>(all: T[], as: (t: T) => T = t => t): T[] {
        const half = this.land.like.size / 2, [from, to] = TURNS, out: T[] = []
        if (!this.beyond) return out
        for (const t of all) for (const [i, j] of [[1, 0], [0, 1], [1, 1]]) {
            const x = i ? Math.sign(t.x || 1) * half * 2 - t.x : t.x, z = j ? Math.sign(t.z || 1) * half * 2 - t.z : t.z, d = past(x, z, half)
            if (d > to || (d - from) / (to - from) > (Math.abs(Math.sin(t.x * 12.9898 + t.z * 78.233)) * 43758.5453) % 1) continue
            out.push({...as(t), x, z, turn: i && j ? t.turn + Math.PI : i ? -t.turn : Math.PI - t.turn})
        }
        return out
    }
    /** what of a wood stands past the edge too */
    onward<T extends {x: number, y: number, z: number, turn: number}>(all: T[]): T[] { return this._mirror(all).map(t => ({...t, y: this.beyond!.height(t.x, t.z)})).filter(t => t.y > 1 || t.y > -0.5 && !this.land.big) }
    private _farSeas(): [number, number, number, number][] {
        if (!this.beyond) return []
        const h = this.land.like.size / 2, E = ENDS, out: [number, number, number, number][] = [], low = (x0: number, z0: number, x1: number, z1: number) => { const [a, b] = [x1 - x0, z1 - z0].map(v => Math.min(70, Math.max(3, Math.round(v / 55)))); for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) if (this.beyond!.height(x0 + (x1 - x0) * i / a, z0 + (z1 - z0) * j / b) < 0.3) return true; return false }
        // (each side in strips as wide as a square of the land's own sheet: where that goes on already nothing lies twice)
        const EACH = 30, has = (x: number, z: number) => this._seas.has(x + ',' + z)
        for (let k = -h; k < h; k += EACH) {
            if (!has(k, -h) && low(k, -E, k + EACH, -h)) out.push([k, -E, k + EACH, -h])
            if (!has(k, h - EACH) && low(k, h, k + EACH, E)) out.push([k, h, k + EACH, E])
            if (!has(-h, k) && low(-E, k, -h, k + EACH)) out.push([-E, k, -h, k + EACH])
            if (!has(h - EACH, k) && low(h, k, E, k + EACH)) out.push([h, k, E, k + EACH])
        }
        for (const [x, z, a, b] of [[-E, -E, -h, -h], [h, -E, E, -h], [-E, h, -h, E], [h, h, E, E]]) { const own = has(x < 0 ? -h : h - EACH, z < 0 ? -h : h - EACH); if (!own && low(x, z, a, b)) out.push([x, z, a, b]) }
        return out
    }
    /** the Big land's rivers: dug as streams are, wider the further they have come, shallow at their fords */
    private _runsOn = false
    private _beds: [number, number][] = []
    private _rivers(all: River[]) {
        // (each by the land as it lies: then where one runs into another both stand as high)
        const runs = all.flatMap(r => { const c = riverCourse(r, (x, z) => this.land.height(x, z)); return c ? [{c, r}] : [] })
        const beds = [], half = this.land.like.size / 2
        this._runsOn = false
        this._beds = []
        for (const {c, r} of runs) {
            const first = c.points[0]
            c.over = Math.max(Math.abs(first.x), Math.abs(first.z)) > half - 14
            const stones = rocks(c)
            carve(c, this.state, stones)
            this.state.settle()
            if (r.tidal) beds.push({c, stones})
            else {
                this.streams.add(c, stones, this.state, false)
                // (over the edge it goes on, as far as the land there is its mirror image)
                if (this.land.open && this.streams.onward(c, half, TURNS[1] - 20)) {
                    this._runsOn = true
                    const near = c.points.filter(p => Math.max(Math.abs(p.x), Math.abs(p.z)) > half - TURNS[1]), on = Math.abs(near[0].x) > Math.abs(near[0].z), along = near.map(p => on ? p.z : p.x)
                    this._beds.push([Math.min(...along) - c.wide, Math.max(...along) + c.wide])
                }
            }
        }
        for (const {c, stones} of beds) this.streams.add(c, stones, this.state, false)
    }
    /** its sea: a sheet wherever the land lies lower, and on past the edge there */
    /** the parts of the land its surface is laid over, each by its corner */
    private _seas = new Set<string>()
    /** dug under the sea's level where it was not laid: it is laid there too */
    private _seaTo(p: Rect) {
        if (!this.land.big || !this.water) return
        const EACH = 30, half = this.land.like.size / 2, F = Land.FINE, {side, samples} = this.land, {level} = this.land.water!, own = (v: number) => Math.floor(v / F / EACH) * EACH - half
        let some = false
        for (let j = p[1]; j <= p[3]; j += 4) for (let i = p[0]; i <= p[2]; i += 4) if (samples[(j * side + i) * 2] < level) { const key = own(i) + ',' + own(j); if (!this._seas.has(key)) { this._seas.add(key); some = true } }
        if (some) { this.water.geometry.dispose(); this.water.geometry = this._sea() }
    }
    private _sea(): BufferGeometry {
        const {size} = this.land.like, half = size / 2, EACH = 30, FAR = ENDS - half, p: number[] = [], nn: number[] = [], uv: number[] = []
        // (also where a hand has raised the ground over it: it may sink again)
        const F = Land.FINE, side = this.land.side, low = (x: number, z: number) => { for (let b = 0; b <= EACH; b += 5) for (let a = 0; a <= EACH; a += 5) { const k = Math.min(side - 1, Math.round((z + b + half) * F)) * side + Math.min(side - 1, Math.round((x + a + half) * F)); if (this.land.samples[k * 2] < 0.6 || this._raw[k] < 0.6) return true } return false }
        const quad = (x0: number, z0: number, x1: number, z1: number) => { for (const [x, z] of [[x0, z0], [x0, z1], [x1, z0], [x1, z0], [x0, z1], [x1, z1]]) { p.push(x, 0, z); nn.push(0, 1, 0); uv.push(x, z) } }
        for (let z = -half; z < half; z += EACH) for (let x = -half; x < half; x += EACH) if (this._seas.has(x + ',' + z) || low(x, z)) {
            this._seas.add(x + ',' + z)
            const x0 = x === -half ? x - FAR : x, z0 = z === -half ? z - FAR : z, x1 = x + EACH >= half ? half + FAR : x + EACH, z1 = z + EACH >= half ? half + FAR : z + EACH
            quad(x0, z0, x1, z1)
        }
        // (and the corners, and where sea lies out there though the edge is land)
        for (const [x0, z0, x1, z1] of this._farSeas()) quad(x0, z0, x1, z1)
        const g = new BufferGeometry()
        for (const [k, a, n] of [['position', p, 3], ['normal', nn, 3], ['uv', uv, 2]] as const) g.setAttribute(k, new Float32BufferAttribute(a, n))
        return g
    }

    flowers?: Flowers
    private _meadow?: Meadow
    private _trees: [x: number, z: number, r: number][] = []
    /** where trees stand on it, and how far their crowns reach: another meadow under them */
    /** since when the land waits to be told of its trees (0: it does not) */
    private _awaits = 0
    /** nothing grows yet: what grew on the land before is gone */
    private _bare() { this._meadow = undefined; for (const o of [this.flowers?.root, this.undergrowth?.root]) if (o) o.visible = false }
    wooded(trees: [x: number, z: number, r: number][]) { this._trees = trees; this._awaits = 0; if (this._meadow) { this._replanted = true; this._regrow() } else if (this.land) { this._sow(); this.grass.refresh() } }
    /** what kind of meadow it is at each place, from the land as it lies (meadow.ts) */
    private _sow() {
        this._awaits = 0
        this._growth = null
        for (const o of [this.flowers?.root, this.undergrowth?.root]) if (o) o.visible = true
        const {big} = this.land, size = this.land.like.size, t = this.table, own = (k: keyof typeof MEADOW) => t.items.get('field')?.settings?.[k] ? t.number('field', k) : MEADOW[k]
        this._meadow = meadowMap(size, (x, z) => this.land.height(x, z), {tones: 1, flowers: own('flowers'), bare: own('bare'), long: own('long')}, this._trees, this._in.village?.gardens, this._in.village?.calm, big ? {grass: (x, z) => big.cover(x, z) === 0, wet: big.wet} : undefined)
        edged(this._meadow, this._stood)
        const u = this.grass.uniforms
        u.meadowMap.value.dispose()
        u.meadowMap.value = meadowTexture(this._meadow)
        u.meadowSize.value.set(size, this._meadow.n, own('tones'))
        this.flowers!.set(this._meadow, size)
        this._undergrow()
        this._dirty = this._lifted = null
    }
    /** the parts (metres) where something came to stand or was worn, and where the land lies higher or lower: what grows there is of before */
    private _dirty: Box | null = null
    private _lifted: Box | null = null
    private _touched = 0
    private _grew = 0
    /** what grows, made again where anything is other than it was: a few thousandths of a second, where all of it takes a fifth */
    private _regrow() {
        if (!this._meadow || this._growth || !this._dirty && !this._lifted && !this._replanted) return
        this._growth = this._grows(this._meadow, this._dirty, this._lifted)
        this._dirty = this._lifted = null
        this._replanted = false
    }
    /** other trees stand on it */
    private _replanted = false
    /** what is growing again, a few milliseconds of each picture */
    private _growth: Generator<void, void> | null = null
    private* _grows(m: Meadow, of: Box | null, lifted: Box | null): Generator<void, void> {
        const half = m.size / 2, dots = ([a, b, c, d]: Box): Dots => { const k = (v: number) => Math.min(m.n - 1, Math.max(0, v)); return [k(Math.floor(a + half)), k(Math.floor(b + half)), k(Math.ceil(c + half)), k(Math.ceil(d + half))] }
        const part = yield* m.going(this._trees, lifted && dots(lifted))
        if (part) of = spread(of, [part[0] - half, part[1] - half, part[2] - half, part[3] - half])
        if (!of) return
        edged(m, this._stood.filter(beside(of)), dots(of))
        this.grass.uniforms.meadowMap.value.needsUpdate = true
        yield
        if (part) { this.flowers!.set(m, m.size, part); yield }
        yield* this._undergrows(of)
        this.grass.refresh()
        this._grew = performance.now()
        this._v.viewer.renderManager.resetShadows()
        this._v.viewer.setDirty()
    }
    /** all that is to grow again has grown */
    grown() { this._regrow(); while (this._growth) if (this._growth.next().done) { this._growth = null; this._regrow() } }
    undergrowth?: Undergrowth
    /** weeds, ferns, tufts and stones where they would grow, and nothing stands */
    private _undergrow(part?: Box) { drain(this._undergrows(part)) }
    private* _undergrows(part?: Box): Generator<void, void> {
        const m = this._meadow!, half = m.size / 2, {sand, coast} = this.land.like, u = this.undergrowth ??= new Undergrowth(() => rock(this.table), this.many)
        const stood = part ? this._stood.filter(beside(part)) : this._stood, free = (x: number, z: number) => this.land.surface(x, z)[1] > 0.75 && !(sand > 0 && Math.hypot(x - SAND_AT[0], z - SAND_AT[1]) < sand + 1.5) && this._turfAt(x, z) && stood.every(({of, about: [a, b, far]}) => Math.abs(x - a) > far + 1 || Math.abs(z - b) > far + 1 || of(x, z) < -0.3)
        const now = coast || this.land.relief ? [] : yield* grows(m, (x, z) => m.wood[Math.round(z + half) * m.n + Math.round(x + half)], free, part), height = (x: number, z: number) => this.land.height(x, z)
        if (part) u.patch(part, now, height); else u.set(now, height)
        this.grass.root.add(u.root)
    }

    /** what stands on its sand, where there is sand now, and dry */
    private _stands() {
        this.dry.root.removeFromParent()
        const {sand, coast, size} = this.land.like, own = sandLike(this.table, this._sand), like = {...DRY, rocky: own.stones, tufts: own.tufts, shells: own.shells, grass: [own.grass, own.grass === DRY.grass[0] ? DRY.grass[1] : own.grass] as [string, string]}
        if (coast) {
            // (nothing stands where the tide comes, but shells: those lie along its lines)
            const far = inland(coast), at: [number, number] = [0, coast.z + coast.wide / 2]
            this.dry.set(like, this.land, at, Math.min(70, size / 2), (x, z) => { const d = far(x, z); return d > 1 ? coast.wide - d : -1 }, (x, z) => { const up = this.land.height(x, z) - sea(coast) - RUN; return up > -0.03 && up < 0.3 }, (x, z) => far(x, z) > coast.wide * 0.5 && this._dryAt(x, z))
            this.ground.root.add(this.dry.root)
        } else if (this.land.big) {
            // (more on the dry ground than on dunes; shells along the tide's line)
            const {sand: within, side} = this.land, far = (x: number, z: number) => within[Math.min(side - 1, Math.max(0, Math.round((z + size / 2) * Land.FINE))) * side + Math.min(side - 1, Math.max(0, Math.round((x + size / 2) * Land.FINE)))]
            this.dry.set({...like, rocky: 0.5, tufts: 0.7, shells: 1.6}, this.land, [0, 0], size / 2 - 1, far, (x, z) => { const up = this.land.height(x, z) - RUN; return up > -0.03 && up < 0.5 }, (x, z) => this.land.height(x, z) > 0.9 && this._dryAt(x, z))
            this.ground.root.add(this.dry.root)
        } else if (sand > 0) {
            this.dry.set(like, this.land, SAND_AT, sand, (x, z) => sand - Math.hypot(x - SAND_AT[0], z - SAND_AT[1]), undefined, (x, z) => this._dryAt(x, z))
            this.ground.root.add(this.dry.root)
        }
    }

    /** all that lies under water is told so */
    private _flooded() { const u = this.grass.uniforms, a = UNDER.labLevelsAt.value; a.set(u.borderFrom.value.x, u.borderFrom.value.y, u.borderSize.value, this.state.wet ? this.land.big && this.beyond ? this._runsOn ? 3 : 2 : 1 : 0) }
    private _stateUniforms() { const {stateMap, streamTime, streamAge, streamRun, borderFrom, borderSize} = this.grass.uniforms; return {stateMap, streamTime, streamAge, streamRun, borderFrom, borderSize} }

    // ── what feet and wheels do (wear.ts)
    readonly wear = new Wear(typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 25.6 : undefined)
    private _trodAt = 0
    /** the ground is other there: as worn as it is now it is seen at once, what grows there a moment later */
    private _trodden(part: Rect, grown = true) {
        if (!resend(this._v.viewer.renderManager.webglRenderer, this.state.map, part)) this.state.map.needsUpdate = true
        if (grown) { this._dirty = spread(this._dirty, this._box(part)); this._touched = performance.now() }
        this._v.viewer.setDirty()
    }
    /** so many seconds of the game went by under such a sky (0: time stands, nothing wears and nothing grows back) */
    pass(dt: number, sky: Airs) { this.wear.sky = sky; this.wear.pass(dt) }
    /** what feet did, to be kept with a game; and as it was kept */
    get trodden(): string | undefined { return this.state && keepTread(this.state) }
    set trodden(kept: string | undefined) { this._kept = kept ?? ''; if (this.state) this._tread(this._kept) }
    /** (the game's land may still have to be made: it is for that one) */
    private _kept: string | null = null
    private _tread(kept: string) { readTread(this.state, kept); for (let k = 0; k < this.state.feet.length; k++) this.state.worn(k); this.wear.tread.all(); this.state.map.needsUpdate = true }
    /** each frame: what was trodden since is sent on, a little at a time */
    private _steps(now: number) {
        const {tread, marks} = this.wear, renderer = this._v.viewer.renderManager.webglRenderer
        for (let n = 0; n < 2; n++) { const p = tread.next(); if (p) this._trodden(p, false) }
        // (what grows there is asked now and then, and never while it is asked about something else)
        if (now - this._trodAt > 2.5 && !this._dirty && !this.shaping) { const p = tread.outgrown(); if (p) { this._trodAt = now; this._dirty = this._box(p) } }
        if (marks.step(([i, j, w, h]) => resend(renderer, marks.map, [i, j, i + w - 1, j + h - 1]))) this._v.viewer.setDirty()
    }

    /** a stroke done to the land's samples; the stream it makes, if it is one (`fresh`: its water only comes) */
    private _do(s: Stroke, fresh: boolean): boolean {
        if (s.tool === 'terrace') return this._terrace(s.at, fresh)
        if (s.tool === 'shape') { const o = s.like ? unpacked(s.like) : null; if (o) { this._note(o.part); this._apply(o, 1); if (this.land.water) this._tide(o.part) } return true }
        if (WORN.includes(s.tool)) { const p = this.wear.stroke(s, fresh); if (fresh && p) this._trodden(p); return true }
        this._was.clear()
        if (s.tool === 'rock') { for (const [x, z] of GroundState.dabs(s)) this._foot(x, z, s.wide, s.like); return true }
        if (s.tool !== 'stream' && s.tool !== 'pond') { const {tool} = s; for (const [x, z] of GroundState.dabs(s)) { this._mark(this.state.dab(tool, x, z, s.wide)); if (tool === 'road') this._pave(x, z, s.wide, -9) } return true }
        if (s.tool === 'pond' || this._zigzag(s)) {
            const p = pond(s.at, s.wide, this.land, (x, z) => this.state.waterAt(x, z))
            if (!p) return false
            if (fresh) this.state.settle()
            const rect = fill(p, this.state)
            if (!fresh) this.state.settle()
            this.streams.pond(p, this.state, fresh)
            this._flooded()
            this._mark({rect, heights: true})
            return true
        }
        const c = course(s.at, s.wide, (x, z) => this.land.height(x, z), (x, z) => this.state.waterAt(x, z))
        if (!c) return false
        if (fresh) this.state.settle()
        const stones = rocks(c), rect = carve(c, this.state, stones)
        if (!fresh) this.state.settle()
        this.streams.add(c, stones, this.state, fresh)
        this._flooded()
        this._mark({rect, heights: true})
        return true
    }
    /** the ground where rock is painted, or taken away (only where there was some) */
    private _foot(x: number, z: number, wide: number, like?: string) {
        const as = footing(like)
        if (!as || as === 'grass' && !this.strokes.some(s => s.tool === 'rock' && footing(s.like) === 'path' && GroundState.dabs(s).some(([a, b]) => Math.hypot(a - x, b - z) < (s.wide + wide) / 2))) return
        this._mark(this.state.dab(as, x, z, wide))
    }
    // ── shaped by hand (sculpt.ts): so much a second, each frame; what stands on it is told at once
    private _hand: Sculpt | null = null
    private _shaping = false
    /** steps in which loose ground may still come to rest */
    private _resting = 0
    private _done: ((some: boolean) => void) | null = null
    /** other changes since the hand last knew the ground */
    private _other = true
    private _shapes = new Map<Stroke, Shape>()
    /** the ground moved there (metres); the hand's own changes come each frame */
    lifted: (box: Box) => void = () => { /* the page's */ }
    /** it lies there now, shaped or taken back */
    lies: (box: Box) => void = () => { /* the page's */ }
    /** the hand is on the ground, or it still settles */
    get shaping() { return this._shaping || this._resting > 0 || this._backs.length > 0 }
    /** (takes a moment on a large land: so before the first touch) */
    ready() {
        if (!this._hand?.of(this.land)) { this._hand = new Sculpt(this.land, this.land.like.made && this.land.big ? 0 : null); this._other = false } else if (this._other) { this._hand.moved(); this._other = false }
        const height = (x: number, z: number) => this.land.height(x, z)
        this._stones?.hold(height)
        this._walls?.hold(height)
        for (const l of this._squares.values()) l.hold(height)
        return this._hand
    }
    /** what stands on it and keeps its ground */
    stands: () => [x: number, z: number, wide: number, deep: number][] = () => []
    // ── water that stands in what is dug (pools.ts)
    readonly pools = new Pools(this._wet)
    private _dug: [number, number][] = []
    private _pooled = 0
    private get _seeds(): [number, number][] { return [...this.strokes.flatMap(s => s.tool === 'shape' ? Array.from({length: s.at.length / 2}, (_, k) => [s.at[k * 2], s.at[k * 2 + 1]] as [number, number]) : []), ...this._dug] }
    /** the water as the land lies now */
    private _pool() {
        const seeds = this._seeds
        this._pooled = performance.now()
        if (!seeds.length && !this.pools.some) return
        const part = this.pools.set(seeds, this.state)
        if (!part) return
        sendState(this._v.viewer.renderManager.webglRenderer, this.state, this.ground, part)
        this._flooded()
        this._v.viewer.setDirty()
    }
    /** something else is done to the ground's state: without their marks, which come back after */
    private _dry() { const p = this.pools.drain(this.state); if (p) { sendState(this._v.viewer.renderManager.webglRenderer, this.state, this.ground, p); this._wasDry = true } }
    private _wasDry = false
    private _wetAgain() { if (this._wasDry) { this._wasDry = false; this._pool() } }
    shapeBegin() { this.settle(); this._dug = []; this.ready().begin(this.stands()); this._shaping = true }
    shape(w: Work) {
        const p = this._shaping && this._hand!.brush(w)
        if (!p) return
        this._live(p)
        // (where one digs water may come)
        if (w.tool === 'lower' && this._dug.every(([x, z]) => Math.hypot(x - w.x, z - w.z) > w.radius * 0.7)) this._dug.push([w.x, w.z])
    }
    /** let go: the ground comes to rest by itself in the next frames, then `done` */
    shapeEnd(done: (some: boolean) => void) { if (!this._shaping) return; this._shaping = false; this._resting = 48; this._done = done; this._v.viewer.setDirty() }
    /** whatever still moves is where it goes to */
    settle() {
        for (const r of this._rises) this._rise(r, 1)
        this._rises = []
        while (this._resting > 0) this._rest()
        for (const o of [...this._backs]) this._goBack(o, 1)
    }
    /** when the land was last shaped: what lies on its sand (shells, tufts) is laid out anew once the hand rests */
    private _strewn = 0
    private _rest() {
        const p = this._hand?.rest()
        if (p) this._live(p)
        if (p && --this._resting > 0) return
        this._resting = 0
        const o = this._hand?.end() ?? null, done = this._done
        this._done = null
        if (this._dug.length) this._pool()
        const dug = this._dug.filter(([x, z]) => this.pools.at([x - 1, z - 1, x + 1, z + 1], this.land.like.size / 2)).flatMap(q => q.map(v => +v.toFixed(1)))
        this._dug = []
        if (o) { this._apply(o, 1, true); const s: Stroke = {tool: 'shape', at: dug, wide: 0, like: packed(o)}; this._shapes.set(s, o); this.strokes.push(s); this._touched = performance.now(); this._grownBy(o.part); this.lies(this._box(o.part)) }
        done?.(!!o)
    }
    /** a hand is about to shape there: that ground is made fine, a piece at a time, so that the first touch does not wait */
    private _about = false
    warm(x: number, z: number, r: number) { this._about = true; if (this.ground.ready([x - r, z - r, x + r, z + r])) this._v.viewer.setDirty() }
    cool() { this._about = false }
    private _livePart: Rect | null = null
    private _live(p: Rect) { const l = this._livePart; this._livePart = l ? [Math.min(l[0], p[0]), Math.min(l[1], p[1]), Math.max(l[2], p[2]), Math.max(l[3], p[3])] : [...p]; this._v.viewer.setDirty() }
    private _box([a, b, c, d]: Rect): Box { const s = this.land.like.size / 2; return [a / Land.FINE - s, b / Land.FINE - s, c / Land.FINE - s, d / Land.FINE - s] }
    /** what grows goes by the new ground, once it lies */
    private _grownBy(p: Rect) { this._strewn = performance.now(); const b = this._box(p); this._dirty = spread(this._dirty, b); this._lifted = spread(this._lifted, b); this._pool() }
    private _apply({part, by}: Shape, much: number, /** (the land is so already: only noted) */ is = false) {
        const n = this.land.side, s = this.land.samples, hands = this._hands ??= new Float32Array(n * n)
        this.rocks?.touch(part)
        for (let j = part[1], k = 0; j <= part[3]; j++) for (let i = part[0]; i <= part[2]; i++, k++) if (by[k]) { const o = j * n + i, d = by[k] / 256 * much; if (!is) s[o * 2] += d; hands[o] += d }
    }
    /** the rock of the walls one makes (rockface.ts) */
    rocks?: RockFaces
    /** how far hands have moved the ground at each sample: all strokes together, and the one that is going on */
    private _hands?: Float32Array
    moved(k: number) { return (this._hands?.[k] ?? 0) + (this._shaping || this._resting > 0 ? this._hand!.by(k) : 0) }
    get handled() { return !!this._hands }
    /** shapes that are being taken back: seen to go */
    private _backs: {o: Shape, /** how much of it is gone, and shall be */ k: number, to: number}[] = []
    /** the sea's own level, where the land was moved: what lies lower is under it, what was raised is not */
    private _tide(p: Rect) {
        // (a river's own level stays)
        const {level} = this.land.water!, n = this.state.n, h = this.land.samples, own = DataUtils.toHalfFloat(level)
        for (let j = p[1]; j <= p[3]; j++) for (let i = p[0]; i <= p[2]; i++) { const k = j * n + i; if (h[k * 2] < level + 0.5) this.state.level(k, level); else if (this.state.highs[k] === own) this.state.level(k, -99) }
        if (!resend(this._v.viewer.renderManager.webglRenderer, this.state.levels, p)) this.state.levels.needsUpdate = true
        this._become(p, level)
    }
    /** what the ground was before it was moved, by tiles of 32 samples: what lies on it, how much is grown over, how far it had been moved */
    private _was = new Map<number, {sand: Float32Array, cover: Float32Array, by: Float32Array}>()
    private _note(p: Rect) {
        const n = this.state.n, {samples: h, sand} = this.land, T = 32, W = Math.ceil(n / T)
        for (let b = Math.floor(p[1] / T); b <= Math.floor(p[3] / T); b++) for (let a = Math.floor(p[0] / T); a <= Math.floor(p[2] / T); a++) {
            if (this._was.has(b * W + a)) continue
            const t = {sand: new Float32Array(T * T), cover: new Float32Array(T * T), by: new Float32Array(T * T)}
            this._was.set(b * W + a, t)
            for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) { const k = Math.min(n - 1, b * T + j) * n + Math.min(n - 1, a * T + i), o = j * T + i; t.sand[o] = sand[k]; t.cover[o] = h[k * 2 + 1]; t.by[o] = this._hands?.[k] ?? 0 }
        }
    }
    /** by the sea the ground is what its height makes it: under and at the water sand, higher up grass. Where it lies as it did it is what it was */
    private _become(p: Rect, level: number) {
        this._note(p)
        const n = this.state.n, {samples: h, sand} = this.land, T = 32, W = Math.ceil(n / T)
        for (let j = p[1]; j <= p[3]; j++) for (let i = p[0]; i <= p[2]; i++) {
            const t = this._was.get(Math.floor(j / T) * W + Math.floor(i / T))!, k = j * n + i, o = j % T * T + i % T, up = h[k * 2] - level, much = Math.min(1, Math.abs(this.moved(k) - t.by[o]) / 0.5)
            if (much < 0.02) { sand[k] = t.sand[o]; h[k * 2 + 1] = t.cover[o]; continue }
            // (the line wanders, as no beach ends in one)
            const line = 1.5 + 0.55 * Math.sin(i * 0.071 + 1.7 * Math.sin(j * 0.043)) + 0.3 * Math.sin(j * 0.19 + i * 0.05), want = (line - up) * 1.7
            sand[k] = t.sand[o] + (Math.max(-9, Math.min(9, want)) - t.sand[o]) * much
            h[k * 2 + 1] = up > 0.4 ? t.cover[o] + (1 - t.cover[o]) * much : t.cover[o]
        }
    }
    private _since = new WeakMap<object, number>()
    private _eased(b: object, dt: number) { const t = Math.min(1, (this._since.get(b) ?? 0) + dt / 0.38); this._since.set(b, t); return t >= 1 ? 1 : 1 - (1 - t) ** 3 }
    /** `t`: how far on its way, 0 to 1 */
    private _goBack(b: Field['_backs'][0], t: number) {
        const to = b.to ? t : 1 - t
        this._apply(b.o, b.k - to)
        b.k = to
        this._live(b.o.part)
        if (t >= 1) { this._backs = this._backs.filter(q => q !== b); this._other = true; this._touched = performance.now(); this._grownBy(b.o.part); this.lies(this._box(b.o.part)) }
    }
    /** the stroke that is being painted */
    get going() { return this._going }
    private get _now() { return performance.now() / 1000 % 3600 }
    private _pave(x: number, z: number, wide: number, now: number) {
        if (!this._stones) this._v.viewer.scene.addObject((this._stones = new Laid('Road stones', slabs(), 0)).mesh, {addToRoot: true})
        this._road.lay(x, z, wide, (a, b) => this.land.height(a, b)).forEach((o, k) => { this._stones!.add(o.faces, now < 0 ? -9 : now + 0.02 + k * 0.035); if (now > 0) this.laid(o.x, this.land.height(o.x, o.z), o.z, 'stone') })
    }
    private _terrace(at: number[], fresh: boolean): boolean {
        const t = terrace(at, (x, z) => this.land.height(x, z))
        if (!t) return false
        const was = (x: number, z: number) => this.land.height(x, z), stones = wallOf(t, was), change = levelled(t, this.state), now = this._now
        if (!this._walls) this._v.viewer.scene.addObject((this._walls = new Laid('Wall stones', rock(this.table), 1)).mesh, {addToRoot: true})
        if (fresh) { this._rises.push({...change, t: 0}); this.laid((t.x0 + t.x1) / 2, t.level, (t.z0 + t.z1) / 2, 'earth') } else this._rise(change, 1)
        if (fresh) this._coming.push(...stones.map(o => ({x: o.x, y: o.y, z: o.z, t: now + 0.45 + o.when * (0.9 + stones.length * 0.004) + 0.3})).sort((a, b) => a.t - b.t))
        for (const o of stones) this._walls.add(o.faces, fresh ? now + 0.45 + o.when * (0.9 + stones.length * 0.004) : -9)
        return true
    }
    /** stones on their way, to be told of when they lie */
    private _coming: {x: number, y: number, z: number, t: number, what?: 'stone'}[] = []
    private _rise({rect, from, to}: {rect: [number, number, number, number], from: Float32Array, to: Float32Array}, k: number) {
        const w = rect[2] - rect[0] + 1, n = this.state.n
        for (let j = rect[1]; j <= rect[3]; j++) for (let i = rect[0]; i <= rect[2]; i++) { const o = (j - rect[1]) * w + i - rect[0]; if (from[o] !== to[o]) this.land.samples[(j * n + i) * 2] = from[o] + (to[o] - from[o]) * k }
        this._mark({rect, heights: true})
    }
    private _mark({rect: [a, b, c, d], heights}: {rect: [number, number, number, number], heights: boolean}) {
        if (this._before) { const wide = Math.ceil(this.state.n / KEPT), has = this._before.tiles; for (let q = Math.floor(b / KEPT); q <= Math.floor(d / KEPT) && this._before; q++) for (let p = Math.floor(a / KEPT); p <= Math.floor(c / KEPT); p++) if (!has.has(q * wide + p)) { this._before = null; break } }
        const F = Land.FINE, s = this.land.like.size / 2, part: Box = [a / F - s, b / F - s, c / F - s, d / F - s]
        this._dirty = spread(this._dirty, part)
        if (heights) this._lifted = spread(this._lifted, part)
        this._touched = performance.now()
        if (heights) this._other = true
        const o = this._changed
        this._changed = o ? {rect: [Math.min(a, o.rect[0]), Math.min(b, o.rect[1]), Math.max(c, o.rect[2]), Math.max(d, o.rect[3])], heights: heights || o.heights} : {rect: [a, b, c, d], heights}
    }
    /** something is held over the land (its middle, how wide and deep); whether it can stand there; null: nothing is */
    hold(b: {x: number, z: number, wide: number, deep: number} | null, can = true) {
        const u = this.grass.uniforms
        if (!b && !u.landHeld.value.x) return
        u.landHeld.value.set(b ? 1 : 0, can ? 1 : 0)
        if (b) u.landHold.value.set(b.x, b.z, b.wide / 2, b.deep / 2)
        this._v.viewer.setDirty()
    }
    /** what stands on it: no grass grows there */
    stand(all: {x: number, z: number, wide: number, deep: number, of?: (x: number, z: number) => number}[]) { this.clear(all.map(b => ({of: b.of ?? box(b.x, b.z, b.wide - 0.6, b.deep - 0.6), about: [b.x, b.z, Math.hypot(b.wide, b.deep) / 2] as [number, number, number]}))) }
    /** One stroke of a brush goes on: from its last place to here. A stream is made when it is finished (`stroke`) */
    paint(tool: Brush, wide: number, x: number, z: number, /** it is held still there: once more */ again = false, /** of a rock: what kind */ like?: string) {
        const s = this._going
        if (!s) { this._was.clear(); this._begins() }
        // (the water stays while one paints elsewhere)
        const from = s ? this._last : [x, z], reach = wide + 3
        const wet = this.pools.at([Math.min(from[0], x) - reach, Math.min(from[1], z) - reach, Math.max(from[0], x) + reach, Math.max(from[1], z) + reach], this.land.like.size / 2)
        if (wet) this._dry()
        { const far = wide * 1.5 + 4; this._keeps(this.state.rect(Math.min(from[0], x) - far, Math.min(from[1], z) - far, Math.max(from[0], x) + far, Math.max(from[1], z) + far)) }
        if (tool === 'rock') {
            const to: [number, number][] = s ? GroundState.dabs({tool, wide, at: [...this._last, x, z]}).slice(1) : [[x, z]]
            if (!s) this._going = {tool, wide, at: [], like}
            for (const [a, b] of to) { this._foot(a, b, wide, like); this._going!.at.push(+a.toFixed(2), +b.toFixed(2)); this._last = [a, b] }
            this._wetAgain()
            this._v.viewer.setDirty()
            return
        }
        if (WORN.includes(tool)) {
            const own = s ?? (this._going = {tool, wide: tool === 'ruts' ? 3 : wide, at: []}), to: [number, number][] = s ? GroundState.dabs({tool, wide: own.wide, at: [...this._last, x, z]}).slice(1) : [[x, z]]
            for (const p of to) { const part = this.wear.brush(own, own.at.length ? this._last : null, p); if (part) this._trodden(part, tool !== 'ruts'); own.at.push(+p[0].toFixed(2), +p[1].toFixed(2)); this._last = p }
            return
        }
        const tick = this._tick
        if (!s) { this._going = {tool, wide, at: [x, z]}; this._last = [x, z]; this._mark(this.state.dab(tool, x, z, wide, tick)); if (tool === 'road') this._pave(x, z, wide, this._now) } else {
            const dabs: [number, number][] = again ? [[x, z]] : GroundState.dabs({tool, wide, at: [...this._last, x, z]}).slice(1)
            for (const [a, b] of dabs) { this._mark(this.state.dab(tool, a, b, wide, tick)); if (tool === 'road') this._pave(a, b, wide, this._now); s.at.push(+a.toFixed(2), +b.toFixed(2)); this._last = [a, b] }
        }
        this._wetAgain()
        this._v.viewer.setDirty()
    }
    /** the crops, once there are any */
    private _sown() {
        if (!this.strokes.some(s => s.tool === 'sow') && this._going?.tool !== 'sow' && !this._acres.size && !this.crops) return
        // (another land, other grass: they go by its maps and its size)
        if (this.crops && (this.crops.size !== this.land.like.size || this.crops.uniforms !== this.grass.uniforms)) { this.crops.dispose(); this.crops = undefined }
        if (!this.crops) {
            this.crops = new Crops(this.land.like.size, this.grass.uniforms, this._dense, (x, z, side) => this.state.anyCrop(x, z, side))
            this._v.viewer.scene.addObject(this.crops.root, {addToRoot: true})
        }
        this.crops.refresh()
    }
    /** who stands or goes about on it: the crop parts before them (x, z, how far, how much: 0..1); the nearest to where one looks */
    feet(all: [x: number, z: number, wide: number, much: number][]) {
        const f = this.grass.uniforms.cropFeet.value, near = all.length > FEET ? [...all].sort((a, b) => Math.hypot(a[0] - this._at.x, a[1] - this._at.z) - Math.hypot(b[0] - this._at.x, b[1] - this._at.z)) : all
        f.forEach((v, k) => { const o = near[k]; if (o) v.set(...o); else v.set(0, 0, 1, 0) })
    }
    private _going: Stroke | null = null
    private _last: [number, number] = [0, 0]
    /** the brush is lifted: that stroke is kept */
    lift() {
        const s = this._going
        this._going = null
        if (s) this.strokes.push(s)
        // (what feet and wheels do is taken back by itself: wear.ts)
        if (s && WORN.includes(s.tool)) { this._before = null; return }
        if (s) this._remember(s)
        this._wetAgain()
        this._strewn = performance.now()
        this._v.viewer.renderManager.resetShadows()
    }
    /** a stream drawn to and fro over the same place: most of it would run over itself, so it is a pond as wide as what was drawn */
    private _zigzag({tool, at, wide}: Stroke): boolean {
        if (tool !== 'stream') return false
        let long = 0
        for (let k = 2; k < at.length; k += 2) long += Math.hypot(at[k] - at[k - 2], at[k + 1] - at[k - 1])
        if (long < wide * 6) return false
        const c = course(at, wide, (x, z) => this.land.height(x, z), (x, z) => this.state.waterAt(x, z)), dry = course(at, wide, (x, z) => this.land.height(x, z))
        return !!c && !!dry && c.long < dry.long * 0.5 && !at.some((_, k) => k % 2 === 0 && this.state.waterAt(at[k], at[k + 1]) !== null)
    }
    /** what a line would make as it is drawn now: the way a stream runs and how high, a pond's sheet, a terrace; null: nothing yet */
    future(s: Stroke): {stream: Course} | {pond: Pond} | {terrace: Terrace} | null {
        const {at, wide} = s, tool = this._zigzag(s) ? 'pond' : s.tool
        const height = (x: number, z: number) => this.land.height(x, z), water = (x: number, z: number) => this.state.waterAt(x, z)
        if (tool === 'stream') { const c = course(at, wide, height, water); return c && {stream: c} }
        if (tool === 'pond') { const p = pond(at, wide, this.land, water); return p && {pond: p} }
        if (tool === 'terrace') { const t = terrace(at, height); return t && {terrace: t} }
        return null
    }
    /** a whole stroke at once; whether it could be done */
    stroke(s: Stroke, fresh = true): boolean {
        this._dry()
        this._begins()
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
        for (let k = 0; k < s.at.length; k += 2) { x0 = Math.min(x0, s.at[k]); z0 = Math.min(z0, s.at[k + 1]); x1 = Math.max(x1, s.at[k]); z1 = Math.max(z1, s.at[k + 1]) }
        const far = s.wide * 1.5 + 16
        if (s.tool !== 'shape') this._keeps(this.state.rect(x0 - far, z0 - far, x1 + far, z1 + far))
        const did = this._do(s, fresh)
        if (did) { this.strokes.push(s); this._remember(s) }
        this._wetAgain()
        if (!did) return false
        this._stands()
        this._v.viewer.renderManager.resetShadows()
        this._v.viewer.setDirty()
        return true
    }
    /** the last stroke (or all of them) taken back: the land made again without it */
    /** (whether it goes by itself, seen) */
    back(all = false): boolean {
        this.settle()
        const s = all ? undefined : this.strokes[this.strokes.length - 1], o = s?.tool === 'shape' ? this._shapes.get(s) ?? (s.like ? unpacked(s.like) : null) : null
        // (a shape goes back by itself, seen; anything else: the land made again without it)
        if (s && WORN.includes(s.tool)) { const parts = this.wear.back(s); if (parts) { this.strokes.pop(); for (const p of parts) this._trodden(p); return true } }
        if (s && o) { this.strokes.pop(); this._shapes.delete(s); this._note(o.part); this._backs.push({o, k: 0, to: 1}); this._v.viewer.setDirty(); return true }
        if (s && !all && this._put(s)) return true
        if (all) this.strokes.length = 0; else this.strokes.pop()
        this.again()
        return false
    }
    // ── a stroke taken back where it lies: the land as it was there before it
    private _before: Before | null = null
    private _olds = new WeakMap<Stroke, Before>()
    private _begins() { this._before = {land: this.land, tiles: new Map(), streams: this.streams.take(), stones: this._stones?.count ?? 0, walls: this._walls?.count ?? 0, road: this._road.has} }
    /** something is about to be other there */
    private _keeps([i0, j0, i1, j1]: Rect) {
        const b = this._before, n = this.state.n, wide = Math.ceil(n / KEPT)
        if (!b) return
        for (let q = Math.floor(j0 / KEPT); q <= Math.floor(j1 / KEPT); q++) for (let p = Math.floor(i0 / KEPT); p <= Math.floor(i1 / KEPT); p++) { const k = q * wide + p; if (!b.tiles.has(k)) b.tiles.set(k, this.state.take([p * KEPT, q * KEPT, Math.min(n - 1, (p + 1) * KEPT - 1), Math.min(n - 1, (q + 1) * KEPT - 1)])) }
    }
    /** (only the last ones are remembered: each may be some megabytes) */
    private _last20: Stroke[] = []
    /** how much of them, megabytes: of a long stroke over a large land there may be many */
    private _heavy(b: Before) { let sum = 0; for (const t of b.tiles.values()) sum += t.feet.byteLength + t.out.reduce((n, a) => n + (a?.byteLength ?? 0), 0); return sum / 1e6 }
    private _remember(s: Stroke) { if (this._before) this._olds.set(s, this._before); this._before = null; this._last20.push(s); let all = 0; for (let k = this._last20.length - 1; k >= 0; k--) { const b = this._olds.get(this._last20[k]); all += b ? this._heavy(b) : 0; if (all > KEEPS || this._last20.length - k > 20) { for (const o of this._last20.splice(0, k + 1)) this._olds.delete(o); break } } }
    /** what the land was levelled by since is undone first (items/game.ts) */
    rests: () => void = () => { /* the page's */ }
    /** rock that was painted is there no more */
    unrocked: () => void = () => { /* the page's */ }
    private _put(s: Stroke): boolean {
        const b = this._olds.get(s)
        // (what it did outside of what was kept cannot be put back)
        if (!b || b.land !== this.land || this.strokes[this.strokes.length - 1] !== s) return false
        this.rests()
        this._dry()
        this.strokes.pop()
        this._olds.delete(s)
        this._was.clear()
        let rect: Rect | null = null
        for (const t of b.tiles.values()) { this.state.put(t); const r: Rect = t.rect; rect = rect ? [Math.min(rect[0], r[0]), Math.min(rect[1], r[1]), Math.max(rect[2], r[2]), Math.max(rect[3], r[3])] : [...r] }
        this.wear.tread.all()
        this.streams.put(b.streams)
        this._stones?.cut(b.stones)
        this._walls?.cut(b.walls)
        this._road.has = b.road
        this._rises = []
        this._coming = []
        this._flooded()
        const heights = ['stream', 'pond', 'terrace', 'dig', 'raise'].includes(s.tool)
        if (rect) this._mark({rect, heights})
        this._wetAgain()
        this._strewn = performance.now()
        if (rect && heights) this.lies(this._box(rect))
        if (s.tool === 'rock') this.unrocked()
        this._v.viewer.renderManager.resetShadows()
        this._v.viewer.setDirty()
        return true
    }
    /** one that was taken back is done again: a shape is seen to rise as it went */
    redo(s: Stroke) {
        this.settle()
        const o = s.tool === 'shape' && s.like ? unpacked(s.like) : null
        if (!o) { this.stroke(s); return }
        this.ready()
        this._note(o.part)
        this._shapes.set(s, o)
        this.strokes.push(s)
        this._backs.push({o, k: 1, to: 0})
        this._v.viewer.setDirty()
    }
    /** the land made again, with the strokes there are */
    again() { this.land = new Land(this._like()); this._ground(); this._v.viewer.renderManager.resetShadows(); this._v.viewer.setDirty() }

    /** sand is there, no path, and no water near */
    private _dryAt(x: number, z: number) { const [i, j] = this.state.rect(x, z, x, z), k = j * this.state.n + i, d = this.state.data; return this.land.sand[k] > 0.3 && d[k * 4 + 2] < 60 && d[k * 4] < 190 }

    /** open grass: no way, no water, nothing that stands there */
    open(x: number, z: number) { return this._turfAt(x, z) && this._stood.every(({of, about: [a, b, r]}) => Math.abs(x - a) > r || Math.abs(z - b) > r || of(x, z) < -0.2) }
    /** grass, no sand, no way, not at the water */
    private _turfAt(x: number, z: number) { const [i, j] = this.state.rect(x, z, x, z), k = j * this.state.n + i, d = this.state.data; return !(this.land.sand[k] > 0.2) && d[k * 4 + 2] < 60 && d[k * 4] < 235 }

    /** when something on the land was last pulled: till a while after, its ground stays fine (else it was made coarse and fine by turns) */
    private _lived = 0
    /** Cells changed by hand. `live`: many times a second, while something on it is pulled */
    change(cells: Parameters<Land['change']>[0], live = false) {
        // (the land makes that part of itself anew: what was dug, raised and carved in it stays as deep and as high as it was)
        // (and what was painted with sand stays sand, unless it is the sand that is changed)
        const {land, _raw: raw} = this, s = land.samples, n = land.side, c = (v: number) => Math.min(n - 1, Math.max(0, v)), sand = !cells.some(o => o.cover !== undefined), renderer = live ? this._v.viewer.renderManager.webglRenderer : undefined
        const [i0, j0, i1, j1] = land.reach(cells).map(c), w = i1 - i0 + 1, was = new Float32Array(w * (j1 - j0 + 1) * 2), part = this._box([i0, j0, i1, j1]), height = (x: number, z: number) => land.height(x, z)
        const each = (f: (k: number, o: number) => void) => { for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * n + i, ((j - j0) * w + i - i0) * 2) }
        each((k, o) => { was[o] = s[k * 2]; was[o + 1] = land.sand[k] })
        // (the stones of a road that lies there go with it)
        this._stones?.hold(height)
        const rect = land.change(cells)
        each((k, o) => { if (sand) land.sand[k] = was[o + 1]; const by = was[o] - raw[k]; raw[k] = s[k * 2]; if (by) s[k * 2] += by })
        this._stones?.lift(part, height)
        this.ground.update(rect, true, renderer)
        if (live) this._lived = performance.now()
        if (renderer && !resend(renderer, this.ground.sand, [i0, j0, i1, j1])) this.ground.sand.needsUpdate = true
        this.grass.span = this.ground.span
        this.grass.refresh()
        this.grains.refresh()
        this._v.viewer.renderManager.resetShadows()
        this._v.viewer.setDirty()
    }
    /** what was changed by hand before, put back */
    restore(changes: Change[]) {
        this.land.restore(changes)
        this._ground()
        this._v.viewer.setDirty()
    }
    /** without what was changed by hand */
    reset() {
        this.land = new Land(this._like())
        this._ground()
        this._v.viewer.renderManager.resetShadows()
        this._v.viewer.setDirty()
    }

    /** The cells' lines drawn, and a square of picked ones lit: its middle and half its side */
    cells(shown: boolean, pick?: [x: number, z: number, half: number]) {
        const u = this.grass.uniforms
        u.landSize.value.z = shown ? 1 : 0
        u.landPick.value.set(pick?.[0] ?? 0, pick?.[1] ?? 0, pick?.[2] ?? 0, shown && pick ? 1 : 0)
        this._v.viewer.setDirty()
    }

    /** The ground under a point of the picture (-1..1, up) */
    under(nx: number, ny: number): Vector3 | null {
        const c = this._v.viewer.scene.mainCamera as unknown as PerspectiveCamera, o = c.getWorldPosition(new Vector3()), d = new Vector3(nx, ny, 0.5).unproject(c).sub(o).normalize(), p = new Vector3()
        let t0 = 0
        for (let t = 0.5; t < 900; t += Math.max(0.1, Math.min(2, (p.y - this.land.height(p.x, p.z)) * 0.4))) {
            p.copy(o).addScaledVector(d, t)
            if (p.y <= this.land.height(p.x, p.z)) {
                for (let k = 0; k < 16; k++) { const m = (t0 + t) / 2; p.copy(o).addScaledVector(d, m); if (p.y <= this.land.height(p.x, p.z)) t = m; else t0 = m }
                return p
            }
            t0 = t
        }
        return null
    }

    /** the hour of the day, and the time of the year (0 spring … 4 spring again); at first it is a summer's morning */
    readonly time = {hour: 11, season: 1.6}
    /** the wind, and how dark the clouds' shadows are (0: none; then nothing has to be drawn again) */
    readonly air = {wind: 0, clouds: 0}
    /** it is so late now, in the day and in the year */
    set(hour: number, season = this.time.season) {
        const was = this.time.hour
        Object.assign(this.time, {hour: (hour % 24 + 24) % 24, season})
        const y = yearAt(season)
        YEAR.labYear.value.set(y.autumn, y.snow, y.bloom, dayAt(this.time.hour, {height: 42, side: 0}).lamps)
        const g = gardenAt(season), u = YEAR.labGarden.value
        u.set(g.greens, g.flowers, g.fruit, u.w)
        const grown = [g.greens, g.flowers, g.fruit]
        if (was !== this.time.hour) this._light(); else if (grown.some((v, k) => Math.abs(v - this._grownAt[k]) > 0.04)) { this._grownAt = grown; this.shades() }
        this._v.viewer.setDirty()
    }
    private _grownAt = [1, 1, 0]
    /** the shadows are drawn anew: something grew, or was taken in */
    shades() { this._v.viewer.renderManager.resetShadows(); this._v.viewer.setDirty() }
    /** behind it all */
    readonly sky = new Sky()
    /** seen from high up (clouds.ts) */
    readonly clouds = new Clouds()
    /** how wet the land is of rain (0 … 1) */
    wet(v: number) { const u = this.grass.uniforms.markWet; if (Math.abs(u.value - v) > 0.002 || v === 0 && u.value) { u.value = v; this._v.viewer.setDirty() } }
    /** how high water stands over a place, of the sea, a river or a pond (null: it is dry) */
    waterOver(x: number, z: number): number | null {
        const own = this.state.waterAt(x, z), w = this.land.water
        return own ?? (w && this.land.height(x, z) < w.level && Math.hypot(x - w.at[0], z - w.at[1]) < w.side ? w.level : null)
    }
    private _lampsWere = ''
    /** where it is light at night (its place, how strong): all of them */
    lamps(all: [x: number, y: number, z: number, strong: number][]) {
        const key = this.land.like.size + ';' + all.map(l => l.map(v => v.toFixed(1)).join()).join(';')
        if (key === this._lampsWere) return
        this._lampsWere = key
        lampLight(all, this.land.like.size)
        this._v.viewer.setDirty()
    }

    /** the light and the lens about a place, from `far` metres off */
    look(at: Vector3, far: number, through: PerspectiveCamera | null = null) {
        this._at.copy(at)
        this._far = far
        this._through = through
        // (a print is seen from so near only)
        this.wear.marks.look(at.x, at.z, Math.min(1, Math.max(0, (85 - far) / 25)))
        this._light()
    }
    /** the camera whose whole picture has to have its shadows (none: what is about the place looked at) */
    private _through: PerspectiveCamera | null = null
    /** The box shadows are drawn in, over all the ground in the picture: its edge showed when one looked from far */
    private _shade(c: PerspectiveCamera, to: Vector3) {
        const {sun} = this._v, half = this.land.like.size / 2 + 50, right = new Vector3(0, 1, 0).cross(to).normalize(), up = to.clone().cross(right), lo = new Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(), v = new Vector3()
        // (the picture's corners, down to a little under the ground and to over the roofs; not to the horizon)
        for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (const level of [this._at.y - 4, this._at.y + 14]) {
            v.set(x, y, 0.5).unproject(c).sub(c.position).normalize()
            const t = v.y < -0.02 ? Math.min((level - c.position.y) / v.y, this._far * 2.6) : this._far * 2.6
            v.multiplyScalar(t).add(c.position)
            v.set(Math.min(half, Math.max(-half, v.x)), v.y, Math.min(half, Math.max(-half, v.z)))
            v.set(v.dot(right), v.dot(up), v.dot(to))
            lo.min(v)
            hi.max(v)
        }
        // (its size in steps, its middle on whole dots of the map: else every shadow's edge crawls as one moves)
        const side = 1.09 ** Math.ceil(Math.log(Math.max(hi.x - lo.x, hi.y - lo.y, 12) + 2) / Math.log(1.09)), dot = side / sun.shadow.mapSize.x, on = (n: number) => Math.round(n / dot) * dot
        // (what stands between the sun and the picture, a tower outside it, throws its shadow in)
        const far = hi.z + 130
        sun.position.set(0, 0, 0).addScaledVector(right, on((lo.x + hi.x) / 2)).addScaledVector(up, on((lo.y + hi.y) / 2)).addScaledVector(to, far)
        sun.lookAt(v.copy(sun.position).sub(to))
        sun.shadowFrustum = side
        sun.shadowFar = far - lo.z + 20
        sun.shadow.normalBias = 0.02 + dot * 0.5
    }

    /** the light, the glow and the blur as they should be now */
    relight() { if (this._far) this._light() }
    /** how thick the grass grows (0 … 1: a small device draws fewer blades) */
    get dense() { return this.grass.uniforms.grassDense.value }
    set dense(v) { this.grass.uniforms.grassDense.value = v; this.grass.refresh() }
    private _light() {
        const t = this.table, {sun, sky, setLook, dof, band, viewer} = this._v, day = dayAt(this.time.hour, {height: t.number('sun-light', 'height'), side: t.number('sun-light', 'side')}), a = day.height * Math.PI / 180, s = day.side * Math.PI / 180
        const c = coloursAt(day, t.colour('sun-light', 'colour'), t.colour('sky-light', 'above'), t.colour('sky-light', 'below'))
        setLook(true, this._at, this._far * 0.17)
        sun.color.copy(c.sun)
        // (snow gives back most of a night's light: less of it is enough)
        const lit = 1 - 0.42 * YEAR.labYear.value.y * day.night
        sun.intensity = t.number('sun-light', 'strength') * c.power * lit
        viewer.scene.environmentIntensity *= c.around
        SUN.value = Math.max(1e-3, (sun.color.r * 0.2126 + sun.color.g * 0.7152 + sun.color.b * 0.0722) * sun.intensity)
        sun.position.copy(this._at).addScaledVector(new Vector3(Math.cos(s) * Math.cos(a), Math.sin(a), Math.sin(s) * Math.cos(a)), 80)
        sun.lookAt(this._at)
        UNDER.labSunDir.value.copy(sun.position).sub(this._at).normalize()
        if (this._through) this._shade(this._through, UNDER.labSunDir.value); else { sun.shadowFar = 160; sun.shadow.normalBias = 0.02 }
        this.sky.at(this.time.hour, day.day ? UNDER.labSunDir.value : null, day.night)
        this.clouds.at(c.sun, c.above, UNDER.labHazeLow.value, day.night, Math.min(1, Math.max(0, Math.min(this.time.hour - 6, 18.6 - this.time.hour) / 2.5)))
        // (what is warm glows more when all else is dark)
        const glow = viewer.getPlugin<any>('BloomPlugin')?.pass
        if (glow) Object.assign(glow, {intensity: glow.intensity + 0.32 * day.night, threshold: glow.threshold - 0.12 * day.night})
        sky.color.copy(c.above)
        sky.groundColor.copy(c.below)
        sky.intensity = t.number('sky-light', 'strength') * c.sky * lit
        const blur = t.number('camera-view', 'blur')
        dof.enabled = blur > 0 && !this._v.light
        Object.assign(dof.pass!, {nearBlurScale: 0.45 * blur, farBlurScale: 0.3 * blur})
        // (more blur is also less that is sharp)
        if (blur > 0) band.value /= blur * blur
        // (from where one plays, all one builds on is sharp: the blur is for looking at something close)
        band.value *= 1 + 3.5 * Math.min(1, Math.max(0, (this._far - 45) / 45))
        viewer.renderManager.resetShadows()
    }

    /** Each frame: the grass where the camera looks, and the waves on a beach (`now`: seconds) */
    update(now = performance.now() / 1000) {
        YEAR.labAir.value.set(now % 3600, this.air.wind, this.air.clouds, 0)
        if (this.air.wind + this.air.clouds > 0) this._v.viewer.setDirty()
        if (this.state.wet) { UNDER.labTime.value = this._wet.waterTime.value = now % 3600; this._v.viewer.setDirty() }
        const u = this.grass.uniforms, dt = Math.min(0.1, Math.max(0, now - this._then))
        this._then = now
        if (this.streams.any) { u.streamTime.value = now % 3600; u.streamAge.value = Math.min(999, u.streamAge.value + dt); if (this.streams.grown()) this._v.viewer.renderManager.resetShadows(); this._v.viewer.setDirty() }
        if (this.crops?.triangles) { u.cropTime.value = now % 3600; u.cropTick.value = this._tick % 128; if (now - this._ripe > 15) { this._ripe = now; this.state.ripen(this._tick % 128) } this._v.viewer.setDirty() }
        this._steps(now)
        const laid = this._now
        while (this._coming.length && this._coming[0].t < laid) { const o = this._coming.shift()!; this.laid(o.x, o.y, o.z, o.what ?? 'wall') }
        if (this.pools.some) { UNDER.labTime.value = this._wet.waterTime.value = now % 3600; this.pools.step(dt); this._v.viewer.setDirty() }
        if (this._stones?.step(laid)) { this._v.viewer.renderManager.resetShadows(); this._v.viewer.setDirty() }
        for (const l of this._squares.values()) if (l.step(laid)) this._v.viewer.setDirty()
        if (this._walls?.step(laid)) { this._v.viewer.renderManager.resetShadows(); this._v.viewer.setDirty() }
        for (const r of [...this._rises]) {
            r.t += dt / 0.55
            const k = Math.min(1, r.t)
            this._rise(r, 1 - (1 - k) ** 3)
            if (k >= 1) this._rises = this._rises.filter(o => o !== r)
            this._v.viewer.setDirty()
        }
        // (what the brush did since the last frame, at once)
        // (what grows goes by it a moment later, and now and then while the brush goes on)
        if (this._awaits && performance.now() - this._awaits > 3000) { this._sow(); this.grass.refresh() }
        // (a few steps of it a frame, so that one sees it come to rest)
        if (this._resting > 0) for (let n = 0, until = performance.now() + 3; n < 3 && this._resting > 0 && performance.now() < until; n++) this._rest()
        for (const b of [...this._backs]) { this._goBack(b, this._eased(b, dt)) }
        if (this._livePart) {
            const p = this._livePart
            this._livePart = null
            // (the land first, then the water that was dug: else they paint over each other by turns)
            this.rocks?.touch(p)
            const wet = this.land.water && this.pools.some ? (this.pools.drain(this.state), true) : false
            if (this.land.water) { this._tide(p); this._seaTo(p) }
            const pools = wet ? this.pools.lay(this.state) : null
            this.ground.update(p, true, this._v.viewer.renderManager.webglRenderer)
            if (this.land.water && !resend(this._v.viewer.renderManager.webglRenderer, this.ground.sand, p)) this.ground.sand.needsUpdate = true
            if (pools) sendState(this._v.viewer.renderManager.webglRenderer, this.state, this.ground, pools)
            this.grass.span = this.ground.span
            this.lifted(this._box(p))
            const height = (x: number, z: number) => this.land.height(x, z)
            this.undergrowth?.lift(this._box(p), height)
            this._stones?.lift(this._box(p), height)
            this._walls?.lift(this._box(p), height)
            for (const l of this._squares.values()) l.lift(this._box(p), height)
            // (the water goes by it a few times a second, and rises by itself in between; the sea finds new shores at once)
            if (performance.now() - this._pooled > 140 && (this._dug.length || this.pools.at(this._box(p), this.land.like.size / 2))) this._pool()
            this._v.viewer.renderManager.resetShadows()
            this._v.viewer.setDirty()
        } else if (!this.shaping && !this._about && performance.now() - this._lived > 500 && this.ground.rest()) this._v.viewer.setDirty()
        if (this.handled && this.rocks!.step(this.land, k => this.moved(k), this._at, this.land.water?.level ?? -1e9)) { this._v.viewer.renderManager.resetShadows(); this._v.viewer.setDirty() }
        if (this._strewn && !this.shaping && !this._going && performance.now() - this._strewn > 450) { this._strewn = 0; this._stands(); this._v.viewer.setDirty() }
        if (!this.shaping && (this._dirty || this._lifted) && (performance.now() - this._touched > 150 || performance.now() - this._grew > 300)) this._regrow()
        if (this._growth) { const until = performance.now() + 4; while (this._growth && performance.now() < until) if (this._growth.next().done) this._growth = null }
        if (this._changed) {
            const {rect, heights} = this._changed, renderer = this._v.viewer.renderManager.webglRenderer
            this.ground.update(rect, heights, renderer)
            if (heights) { this._lived = performance.now(); if (!resend(renderer, this.ground.sand, rect)) this.ground.sand.needsUpdate = true; this.grass.span = this.ground.span; this._v.viewer.renderManager.resetShadows() }
            this.grass.refresh()
            this.grains.refresh()
            this._sown()
            this._changed = null
        }
        const m = this._v.viewer.renderManager
        this.sky.over(this._v.viewer.scene.mainCamera)
        this.sky.mesh.visible = this.ground.root.visible
        this.clouds.over(this._v.viewer.scene.mainCamera, this.ground.root.visible && !!this.beyond, this.air.clouds)
        const cam = this._v.viewer.scene.mainCamera, /* (as many blades as a plain screen shows: on a sharp one they would be thinner than one sees) */ plain = m.renderSize.y * Math.min(m.renderScale, 1), blades = this.grass.update(cam, plain)
        if (this.ground.far(cam.position, plain / (2 * Math.tan((cam as unknown as PerspectiveCamera).fov * Math.PI / 360)))) { this._v.viewer.renderManager.resetShadows(); this._v.viewer.setDirty() }
        if (this.many.waits && this.many.work(this._growth ? 2.5 : 5)) { this._v.viewer.renderManager.resetShadows(); this._v.viewer.setDirty() }
        const on = this.ground.root.visible
        this.crags?.update(on && !!this.land.big)
        this.dry.update(on)
        this.streams.update(on)
        this.undergrowth?.update(on && this.grass.root.visible, Math.min(1, plain / 800))
        if (this.crops?.update(cam, plain, this.ground.span, this.ground.range)) this._v.viewer.setDirty()
        if (this.grains.update(cam, plain, this.ground.span, this.ground.range) || blades) this._v.viewer.setDirty()
    }
}
