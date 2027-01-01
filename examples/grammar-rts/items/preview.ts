import {strokeOf} from './rocks.js'
import {Box3, CylinderGeometry, DoubleSide, type IMaterial, IcosahedronGeometry, Mesh, Object3D, PhysicalMaterial, PlaneGeometry, Vector3} from 'threepipe'
import {GARDEN as BOARD, gardenPiece, sceneMaterial} from '../board/garden.js'
import {swatch} from '../board/parts.js'
import {blossom, bush, random, Tris, tuft} from '../looklab/plants.js'
import {board, flag} from '../looklab/scene.js'
import {dressMaterial, KIND, type Surface} from '../looklab/style.js'
import {POND_AT, SAND_AT} from '../field/land.js'
import type {Item, Table} from './table.js'
import {berry, boulder, bushOf, fenceOf, flagOf, pavingOf, rock, rocksOf, slabs, treeOf} from './general.js'
import {square} from '../field/roads.js'
import {Laid} from '../motion/laid.js'
import {glow, gold} from './hall.js'
import {homesBy, olderPiece, pageViewer} from './older.js'
import {PLOT} from './own-home.js'
import {speciesLook, speciesOf} from './species.js'
import {homeOf, homePiece, ofHomes} from './homes.js'
import {appleTree, BARN, haystack, kitchenBed} from './farm.js'
import {gathered, type Laid as Laid_} from './afar.js'
import type {GardenKind} from './between.js'
import {grammarEngine, type Piece, planned, type PlotLike} from './plot.js'
import {GARDEN, gardenThing} from '../things/garden.js'
import {shadowOf} from '../things/life.js'
import {newHouse, GROVE, type House, timberBuilding, townPart} from './town.js'

// An item to look at, standing in the field: what is built shows as the field itself, from as near as it needs; what is
// still the cottage scene's is taken from there. Small things are shown larger, and say so.

export interface Shown {
    object?: Object3D
    /** metres from it */
    far: number
    /** a round without grass for it to stand in */
    clear?: number
    /** the grass away, the ground bare */
    bare?: boolean
    /** where on the land */
    at?: [number, number]
    /** the camera's turn and tilt, degrees */
    turn?: number
    tilt?: number
    note?: string
}

/** the field itself, from how near */
const FIELD: Record<string, Shown> = {
    'grass-blade-shape': {far: 2.2}, 'grass-colour': {far: 16}, 'grass-blades': {far: 7}, 'grass-soil': {far: 9, bare: true}, 'day-movement': {far: 62}, 'year-movement': {far: 80}, 'wind-movement': {far: 40}, 'made-map': {far: 190, at: [0, 0], tilt: 48}, 'field': {far: 42, at: SAND_AT, tilt: 32}, 'world': {far: 105, at: [27, 15], tilt: 32}, 'game-rules': {far: 96, at: [27, 17], tilt: 34}, 'game-interface': {far: 96, at: [27, 17], tilt: 34}, 'camera-view': {far: 37}, 'gablecrown': {far: 96, at: [27, 17], tilt: 34},
    'sandy-ground': {far: 40, at: [4, 8]}, 'dry-sand': {far: 40, at: [4, 8]}, 'dune-sand': {far: 88, at: [2, 6], turn: 100, tilt: 29}, 'beach-sand': {far: 52, at: [0, -36], turn: 29, tilt: 35},
    'rocky-coast': {far: 110, at: [0, -30], turn: 14, tilt: 21},
    'pond': {far: 40, at: POND_AT}, 'water': {far: 24, at: POND_AT},
    'sand-soil': {far: 34, at: SAND_AT}, 'sand-grains': {far: 15, at: SAND_AT}, 'sand-grain-shape': {far: 8, at: SAND_AT}, 'sand-grain-colour': {far: 8, at: SAND_AT}, 'soil-border': {far: 22, at: [SAND_AT[0] - 4, SAND_AT[1] - 3]},
    'smooth-edge': {far: 70, at: [-40, 40], tilt: 20}, 'bank-edge': {far: 26, at: [-6, -30], turn: 195, tilt: 24}, 'step-edge': {far: 24, at: [53, 30], tilt: 28}, 'bare-soil': {far: 9, at: [53, 30], tilt: 28}, 'ground-cell': {far: 40, at: [62, 34]}, 'ground': {far: 90, at: [50, 36], bare: true}, 'map-shape': {far: 185, at: [0, 0]},
}

/** where in the field a setting of a part of it is seen: by `item.setting`, or for all of an item's. (Two show nothing in an
 * empty field, with no shadow in it and nothing to light from below.) */
const SPOTS: Record<string, Shown> = {
    'map-shape.hill': FIELD['smooth-edge'], 'map-shape.terrace': FIELD['ground-cell'], 'map-shape.hollow': {...FIELD['bank-edge'], far: 60}, 'map-shape.rolling': {far: 150, at: [-60, 0], tilt: 20}, 'map-shape.size': {far: 150, at: [118, 0]},
    'map-shape.sand': FIELD['sand-soil'], 'sand-soil.ripple': FIELD['sand-grains'], 'sand-soil.apart': FIELD['sand-grains'], 'sand-grains': FIELD['sand-grains'], 'sand-grain-shape': FIELD['sand-grain-shape'], 'sand-grain-colour': FIELD['sand-grain-shape'], 'sand-soil': FIELD['sand-soil'], 'soil-border': FIELD['soil-border'], 'ground-cell': FIELD['ground-cell'], 'ground-cell.edge': FIELD['smooth-edge'], 'bank-edge': FIELD['bank-edge'], 'step-edge': FIELD['step-edge'], 'bare-soil': FIELD['step-edge'], 'grass-blade-shape': FIELD['grass-blades'], 'grass-blades': FIELD['grass-blades'], 'grass-soil': {far: 12},
}
export const spot = (key: string): Shown | undefined => SPOTS[key] ?? SPOTS[key.split('.')[0]]

const mats = new Map<string, PhysicalMaterial>()
const mat = (name: string, s: Surface, colour = '#ffffff') => {
    let m = mats.get(name)
    if (!m) {
        mats.set(name, m = new PhysicalMaterial({color: colour, vertexColors: true, side: DoubleSide, roughness: 0.9}))
        m.name = name
        m.userData.disposeOnIdle = false
        dressMaterial(m as unknown as IMaterial, s)
    }
    return m
}
const LEAF = () => mat('Leaf', {kind: KIND.leaf, ref: 0.19}), BLOOM = () => mat('Bloom', {kind: KIND.flower}), WOOD = () => mat('Wood', {kind: KIND.painted, clean: '#bd8a68'}), STONE = () => mat('Paving', {kind: KIND.paving, clean: '#aca2ac'})
const PLAIN = () => mat('Plain', {kind: KIND.painted, clean: '#e9e2da'})
const V = (x: number, y: number, z: number) => new Vector3(x, y, z)
const group = (...o: Object3D[]) => { const g = new Object3D(); g.add(...o); return g }
/** drawn `k` times its size, its middle `y` over the ground */
const larger = (o: Object3D, k: number, y = 0, x = 0) => {
    const m = o as Mesh, p = m.geometry.attributes.position, n = Math.min(p.count, m.geometry.drawRange.count), b = new Box3(), v = new Vector3()
    for (let i = 0; i < n; i++) b.expandByPoint(v.fromBufferAttribute(p, i))
    o.scale.setScalar(k)
    o.position.set(x, y, x).addScaledVector(b.getCenter(v), -k)
    return group(o)
}

export const stones = (rows: number, wide: number) => {
    const t = new Tris(), rand = random(4)
    for (let z = 0; z < rows; z++) for (let x = -wide / 2; x < wide / 2 - 0.2;) { const w = Math.min(wide / 2 - x, 0.42 + rand() * 0.36); flag(t, rand, x, (z - rows / 2) * 0.44, w - 0.035, 0.4, 0.08); x += w }
    return t.mesh('Flagstones', STONE())
}

/** a holder for a building there is one of */
const shared = (it: Object3D) => { const o = new Object3D(); o.userData.shares = {it, whole: true}; hold(o); return o }
/** the ones made here, of the scene's own parts */
/** a real species, as it is seen from near */
async function wildTree(t: Table, id: string): Promise<Object3D> {
    const l = await speciesLook(pageViewer(), speciesOf(t, id)), o = new Object3D()
    for (const p of l.levels[0]) { const m = new Mesh(p.geometry, p.material as PhysicalMaterial); m.castShadow = m.receiveShadow = true; o.add(m) }
    o.userData.kept = true
    return o
}
/** the general things (general.ts), by their own numbers or those of a variant */
const GENERAL: Record<string, (t: Table, id: string) => Object3D | Promise<Object3D>> = {
    'timber-building': async(t, id) => shared(await timberBuilding(t, id as House)), 'bush': bushOf, 'tree': treeOf, 'rock-pile': rocksOf, 'paving': pavingOf, 'flag': flagOf, 'plot': plotOf, 'home': homeOf, 'wild-tree': wildTree,
    'painted-rock': (t, id) => strokeOf(t.choice(id, 'shown'), t.number(id, 'ore')), 'painted-thicket': (t, id) => strokeOf(t.choice(id, 'shown')),
    'rail-fence': async(t, id) => fenceOf(t, id, (await sceneMaterial('Fence wood') ?? WOOD()) as PhysicalMaterial),
}
/** the table, but for a few numbers */
const but = (t: Table, over: Record<string, number | string>) => ({number: (id: string, k: string) => over[k] as number ?? t.number(id, k), choice: (id: string, k: string) => over[k] as string ?? t.choice(id, k), colour: (id: string, k: string) => t.colour(id, k)}) as unknown as Table
/** what a plot is planned with */
export function plotLike(t: Table, id: string): PlotLike {
    const house = t.choice(id, 'house'), yes = (k: string) => t.choice(id, k) === 'yes' ? 1 : 0
    // (no plot is smaller than what stands on it)
    return {wide: Math.max(t.number(id, 'wide'), t.number(house, 'width') + 1.6), deep: Math.max(t.number(id, 'deep'), t.number(house, 'depth') + 1.6 + t.number(id, 'square')), seed: t.number(id, 'seed'), attrs: {HouseW: t.number(house, 'width') + 1, HouseD: t.number(house, 'depth') + 1, Front: t.number(id, 'front'), PathW: t.number(id, 'path'), FenceOn: t.choice(id, 'fence') === 'no' ? 0 : 1, Gates: t.choice(id, 'gates') === 'every-side' ? 4 : 1, FlagOn: yes('flag'), Beds: t.number(id, 'beds'), Work: t.number(id, 'work'), Green: t.number(id, 'green'), Farm: yes('farm'), Square: t.number(id, 'square')},
        garden: {full: t.number(id, 'full'), kind: t.choice(id, 'garden') as GardenKind, wealth: t.number(house, 'wealth'), age: t.number(house, 'age'), house: [t.number(house, 'width'), t.number(house, 'depth'), 0.55 + t.number(house, 'height') * t.number(house, 'floors') + t.number(house, 'rise')], ...t.choice(house, 'plan') === 'hall' ? {hall: true} : {}, ...t.choice(id, 'fence') === 'hedge' ? {hedge: true} : {}, ...t.not?.length ? {not: t.not} : {}}}
}
export const plotPieces = async(t: Table, id: string) => { const l = plotLike(t, id); return planned(await grammarEngine(), l) }
/** what stands in all gardens alike, made once (and again when its numbers are others): ninety homes had ninety times the same leaves */
const stocks = new Map<string, Promise<{ready: Map<string, Object3D>, stacks: Object3D[], kitchen: Object3D[]}>>()
function stock(t: Table) {
    const of = ['cabbage-bed', 'wood-pile', 'water-barrel', 'garden-bench', 'small-tree', ...BUSHES], key = JSON.stringify(of.map(i => t.get(i).settings))
    let s = stocks.get(key)
    if (!s) {
        const ready = new Map<string, Object3D>()
        stocks.set(key, s = Promise.all(of.map(async i => { ready.set(i, (await preview(t.get(i), t)).object ?? new Object3D()) })).then(() => {
            const all = {ready, stacks: [1, 2, 3].map(haystack), kitchen: [0, 1, 2].map(kitchenBed)}
            // (drawn as what there is many of: stands.ts)
            for (const o of [...ready.values(), ...all.stacks, ...all.kitchen]) o.traverse(c => { if ((c as Mesh).isMesh) (c as Mesh).geometry.userData.many = true })
            return all
        }))
        s.catch(() => { stocks.delete(key) })
        if (stocks.size > 4) stocks.delete(stocks.keys().next().value!)
    }
    return s
}
/** What stands on a plot, one piece at a time (`k`: which one of them): all but its house, and the corn, which is the land's own. What each is made of is made once */
export async function plotMaker(t: Table): Promise<(p: Piece, k: number) => Object3D | null> {
    const wood = (await sceneMaterial('Fence wood') ?? WOOD()) as PhysicalMaterial, {ready, stacks, kitchen} = await stock(t)
    const other = (item: string) => ready.get(item)!.clone(), of: Record<string, string> = {Fence: 'garden-fence', Path: 'garden-path', Flag: 'player-flag', Bed: 'cabbage-bed', 'Wood pile': 'wood-pile', Barrels: 'water-barrel', Bench: 'garden-bench', Tree: 'small-tree', 'Apple tree': 'small-tree', fruit: 'small-tree', Haystack: 'farm-field', 'Kitchen bed': 'cabbage-bed'}
    return (p, k) => {
        if (p.name === 'House' || p.name === 'Corn' || p.name === 'Barn' || p.name === 'Square') return null
        const sort = p.name in GARDEN ? p.name : p.name === 'Bed' && p.look !== undefined ? 'bed' : null
        if (sort) {
            const o = new Object3D(), s = p.size ?? 1
            o.name = p.name
            o.userData.item = sort === 'bed' ? 'cabbage-bed' : 'garden-rule'
            for (const q of gardenThing(sort, p.look!)) { const m = new Mesh(q.geometry, q.material as PhysicalMaterial); m.castShadow = m.receiveShadow = true; m.userData.__keepShadowDef = true; m.customDepthMaterial = shadowOf(q.material); o.add(m) }
            o.position.set(p.x, p.y ?? 0, p.z)
            o.rotation.y = p.turn ?? (p.deep > p.wide ? Math.PI / 2 : 0)
            // (a hedge as long as it has to be, as high as the next)
            if (sort === 'hedge') o.scale.x = s; else o.scale.setScalar(s)
            return o
        }
        const long = p.deep > p.wide, item = p.name === 'Bush' ? BUSHES[k % 3] : of[p.name], o = new Object3D()
        o.name = p.name
        o.userData.item = item
        o.add(p.name === 'Fence' ? fenceOf(but(t, {plan: 'line', long: Math.max(p.wide, p.deep), seed: k}), 'garden-fence', wood) : p.name === 'Path' ? pavingOf(but(t, {long: p.deep, wide: p.wide}), 'garden-path') : p.name === 'Flag' ? flagOf(t, 'player-flag')
            : p.name === 'Haystack' ? stacks[k % 3].clone() : p.name === 'Kitchen bed' ? kitchen[Math.round(p.z / 2.9 + 40) % 3].clone() : p.name === 'Apple tree' || p.name === 'fruit' ? appleTree(ready.get(item)!, p.look ?? k) : other(item))
        o.position.set(p.x, 0, p.z)
        if (p.name === 'Fence' && long || (p.name === 'Bed' || p.name === 'Kitchen bed') && long) o.rotation.y = Math.PI / 2
        if (p.name === 'Bush' || p.name === 'Tree' || p.name === 'Apple tree' || p.name === 'Haystack') { o.rotation.y = k * 1.3; const fit = Math.min(1, Math.min(p.wide, p.deep) / 2); o.scale.setScalar(p.name === 'Bush' ? 0.65 + 0.35 * fit : p.name === 'Apple tree' ? 0.92 + 0.16 * (k * 0.37 % 1) : 1) }
        if (p.name === 'fruit') { o.rotation.y = p.turn ?? 0; o.scale.setScalar(p.size ?? 1) }
        if (p.name === 'Wood pile' || p.name === 'Bench') o.rotation.y = p.x < 0 ? Math.PI / 2 : -Math.PI / 2
        return o
    }
}
const BUSHES = ['round-bush', 'flowering-bush', 'tall-bush']
/** a farm's barn, for whoever asks */
export const barnOf = (t: Table, seed = 9) => newHouse(but(t, {...BARN, seed}), 'timber-building')
/** plot: its pieces, as its grammar lays them out, each an item of its own */
async function plotOf(t: Table, id: string, /** its house is nobody else's: it is in it at once */ alone = false): Promise<Object3D> {
    const o = new Object3D(), make = await plotMaker(t), houses: Promise<unknown>[] = [], garden: Laid_[] = []
    // (its house takes longest, for its photos: the plot is there before it, and says when it has come)
    const coming = () => { const h = new Object3D(); houses.push(alone ? newHouse(t, t.choice(id, 'house') as House).then(it => { h.add(it) }) : timberBuilding(t, t.choice(id, 'house') as House, id).then(it => { h.userData.shares = {it, whole: true}; hold(h) })); return h }
    let k = 0
    for (const p of await plotPieces(t, id)) {
        k++
        let one = make(p, p.k ?? k)
        if (p.name === 'House' || p.name === 'Barn') {
            one = new Object3D()
            one.name = p.name
            one.userData.item = p.name === 'House' ? t.choice(id, 'house') : 'timber-building'
            one.position.set(p.x, 0, p.z)
            if (p.name === 'House') one.add(coming()); else { const h = one; houses.push(barnOf(t).then(it => { h.add(it) })) }
        }
        // (of one that stands on the land it is the land's own: field/field.ts)
        if (p.name === 'Square' && !alone) { const l = new Laid('Square', slabs(), 0); for (const s of square(p.x, p.z, p.wide, p.deep, () => 0)) l.add(s.faces, -9); one = new Object3D(); one.name = p.name; one.userData.item = 'paving'; one.add(l.mesh) }
        // (of one that stands there from the start all of its garden is drawn at once: nothing else joins its pieces)
        if (one && !alone && p.look !== undefined && p.name !== 'fruit') { one.updateMatrixWorld(true); one.traverse(c => { const m = c as Mesh; if (m.isMesh) garden.push({geometry: m.geometry, material: m.material as PhysicalMaterial, matrix: m.matrixWorld.clone()}) }); continue }
        if (one) o.add(one)
    }
    for (const q of gathered(garden)) { const m = new Mesh(q.geometry, q.material as PhysicalMaterial), shadow = shadowOf(q.material); m.name = 'Garden'; m.castShadow = m.receiveShadow = true; m.userData.__keepShadowDef = true; m.userData.item = 'garden-rule'; if (shadow) m.customDepthMaterial = shadow; o.add(m) }
    whole.set(o, Promise.all(houses))
    return o
}
/** when a plot has its house (`preview` with `soon` does not wait for it) */
export const whole = new WeakMap<Object3D, Promise<unknown>>()
homesBy(async t => { const o = await plotOf(t, PLOT, true); await whole.get(o); return o })
const MADE: Record<string, (t: Table) => Shown | Promise<Shown>> = {
    'building-base': async t => ({object: await townPart('base', t), far: 40}),
    'building-wall': async t => ({object: await townPart('wall', t), far: 40}),
    'building-window': async t => ({object: await townPart('window', t), far: 40}),
    'building-door': async t => ({object: await townPart('door', t), far: 40}),
    'building-roof': async t => ({object: await townPart('roof', t), far: 40}),
    'building-chimney': async t => ({object: await townPart('chimney', t), far: 40}),
    'building-tower': async t => ({object: await townPart('tower', t), far: 40}),
    'flag-shape': t => ({object: flagOf(t, 'flag'), far: 18}),
    'house-gold': () => ({object: swatch(gold()), far: 10}), 'lantern-glow': () => ({object: swatch(glow()), far: 10}),
    'house-slate': async t => { let m: PhysicalMaterial | undefined; (await timberBuilding(t, 'town-hall')).traverse(c => { if (((c as Mesh).material as any)?.name === 'slate') m = (c as Mesh).material as PhysicalMaterial }); return {object: swatch(m!), far: 10} },
    'berry-colour': () => ({object: swatch(berry(1).material as PhysicalMaterial), far: 10}), 'boulder-stone': () => ({object: swatch(rock() as PhysicalMaterial), far: 10}),
    'berry-shape': () => { const b = berry(0.5); b.position.y = 0.5; return {object: group(b), far: 6} }, 'boulder-shape': () => { const b = boulder(1.8, 2); b.position.y = 0.4; return {object: group(b), far: 9} },
    'tree-grove': async t => { const o = new Object3D(), one = treeOf(t, 'small-tree'); GROVE.forEach(([x, z, size, turn], k) => { const c = k ? one.clone() : one; c.position.set(x, 0, z); c.scale.setScalar(size); c.rotation.y = turn; c.userData.item = 'small-tree'; o.add(c) }); return {object: o, far: 40} },
    'leaf-shape': () => { const t = new Tris(); bush(t, new Tris(), random(2), 'round', 0, 0, 0, 0.02); const m = t.mesh('Leaves', LEAF()); m.geometry.setDrawRange(0, 12); return {object: larger(m, 7, 0.6), far: 7, clear: 0.9, note: 'Seven times its size'} },
    'leaf-sprig': () => { const t = new Tris(); bush(t, new Tris(), random(2), 'round', 0, 0, 0, 0.02); const m = t.mesh('Leaves', LEAF()); m.geometry.setDrawRange(0, 60); return {object: larger(m, 4.5, 0.7), far: 8, clear: 0.9, note: 'About five times its size'} },
    'blossom-shape': () => { const t = new Tris(); blossom(t, V(0, 0, 0), V(0.3, 0.6, -0.7).normalize(), 0.06, 0.4); return {object: larger(t.mesh('Blossom', BLOOM()), 6, 0.6, 0.45), far: 8, clear: 1.2, note: 'Six times its size'} },
    'wild-flower': () => { const t = new Tris(), g = new Tris(), r = random(5); for (let i = 0; i < 14; i++) { const x = (r() - 0.5) * 1.1, z = (r() - 0.5) * 1.1, h = 0.18 + r() * 0.16; blossom(t, V(x, h, z), V((r() - 0.5) * 0.7, 1, -r() * 0.7).normalize(), 0.05 + r() * 0.03, r() * 6); tuft(g, r, x, 0, z, h, 6) } return {object: group(t.mesh('Blossom', BLOOM()), g.mesh('Stems', mat('Stems', {kind: KIND.green, ref: 0.17}))), far: 5} },
    'board-shape': () => { const t = new Tris(), r = random(3); board(t, r, V(-0.9, 0.35, 0), V(0.9, 0.42, 0.1), 0.14, 0.06); board(t, r, V(-0.75, 0, 0.1), V(-0.72, 0.8, 0.1), 0.12, 0.12, V(1, 0, 0)); return {object: t.mesh('Boards', WOOD()), far: 7, clear: 1} },
    'paving-slab-shape': () => ({object: larger(stones(1, 0.6), 2.2, 0.1), far: 7, clear: 1.1, note: 'Twice its size'}),
    'river-stone-shape': () => { const g = new IcosahedronGeometry(0.6, 4).scale(1.2, 0.7, 1), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const q = 0.86 + 0.16 * Math.sin(p.getX(k) * 4.7) * Math.cos(p.getZ(k) * 5.1 + 2); p.setXYZ(k, p.getX(k) * q, p.getY(k) * q, p.getZ(k) * q) } g.computeVertexNormals(); return {object: new Mesh(g.translate(0, 0.3, 0), river()), far: 7, clear: 0.7} },
    'grass-tuft': () => { const t = new Tris(), r = random(8); for (let i = 0; i < 3; i++) tuft(t, r, (i - 1) * 0.5, 0, (i % 2) * 0.3, 0.42); return {object: t.mesh('Tufts', mat('Stems', {kind: KIND.green, ref: 0.17})), far: 6, clear: 0.95} },
    // (the scene's bushes, without what grows about them there)
    'stream': () => {
        const water = single('Water', {kind: KIND.water, shore: 24.2}), g = new Object3D(), r = random(9)
        water.color.setRGB(0.03, 0.06, 0.06)
        water.roughness = 0.12
        g.add(new Mesh(new PlaneGeometry(9, 4.6).rotateX(-Math.PI / 2).translate(0, 0.05, 0), water))
        for (let x = -4.1; x < 4.3; x += 0.75 + r() * 0.5) { const k = 0.2 + r() * 0.3, s = new IcosahedronGeometry(1, 3), p = s.attributes.position; for (let q = 0; q < p.count; q++) { const w = 0.86 + 0.16 * Math.sin(p.getX(q) * 2.7 + x) * Math.cos(p.getZ(q) * 3.1 + x * 2); p.setXYZ(q, p.getX(q) * w, p.getY(q) * w, p.getZ(q) * w) } s.computeVertexNormals(); g.add(new Mesh(s.scale(k * 1.2, k * 0.7, k).translate(x, k * 0.25, 2.15 + r() * 0.2), river())) }
        return {object: g, far: 22, clear: 4.4}
    },
}
const single = (name: string, s: Surface) => { const m = mat(name, s); m.vertexColors = false; return m }
const river = () => single('River stone', {kind: KIND.painted, clean: '#a59cb4'})

/** the cottage is one, wherever it is shown: whoever shows it now takes it */
export function hold(own: Object3D) {
    // (a plot holds a house that others show too)
    const holders: Object3D[] = []
    own.traverse(o => { if (o.userData.shares) holders.push(o) })
    for (const h of holders) {
        const s = h.userData.shares as {it: Object3D, whole: boolean}
        for (const c of s.it.children) c.visible = s.whole || !!(c as any).isBatchedMesh
        // (the game may have hidden it behind its sketch)
        s.it.visible = true
        h.add(s.it)
    }
}

export async function preview(i: Item, t: Table, soon = false): Promise<Shown> {
    if (FIELD[i.id]) return FIELD[i.id]
    if (i.id === 'sun-light' || i.id === 'sky-light') {
        // the light needs something to fall on
        const ball = new Mesh(new IcosahedronGeometry(0.7, 6).translate(-1, 0.72, 0), single('White', {kind: KIND.plaster, clean: '#f3e6cc'})), post = new Mesh(new CylinderGeometry(0.12, 0.12, 2.4, 20).translate(1, 1.2, 0), PLAIN())
        return {object: group(ball, post), far: 14, note: 'A ball and a post to see it by'}
    }
    if (ofHomes(i.id)) { const p = await homePiece(t, i.id); if (p.material) { const o = swatch(p.material); o.userData.asMade = true; return {object: o, far: 10} } return {object: p.object, far: 12} }
    if (i.from === 'older') return {object: await olderPiece(t, i), far: 12}
    const own = await MADE[i.id]?.(t)
    const general = own ? undefined : GENERAL[i.of ?? i.id]
    if (general) { const o = await general(t, i.id); if (!soon) await whole.get(o); return {object: o, far: 12} }
    if (own) return own
    const s = i.scene
    if (s?.material) {
        const m = await sceneMaterial(s.material)
        if (m) return {object: swatch(m), far: 10, clear: 1.15}
    }
    if (s?.thing) {
        const [name, cut, w, d, h] = BOARD.find(g => g[0] === s.thing)!
        return {object: await gardenPiece(name, cut), far: 6 + Math.max(w, d, h) * 2.6, clear: Math.min(w, d) * 0.32}
    }
    return {far: 30, note: i.from === 'none' ? 'Not made yet' : 'No picture of it alone yet'}
}
