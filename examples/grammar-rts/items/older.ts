import {Color, type Material, Matrix4, Mesh, Object3D, PhysicalMaterial, type ThreeViewer} from 'threepipe'
import {crowns} from '../board/crowns.js'
import {dress} from '../board/dress.js'
import {lighten} from '../board/lighten.js'
import {type People, type Person, villager} from '../field/people.js'
import {ARMS, HELMETS} from '../field/soldiers.js'
import {meadowMaterials} from '../keyart/meadow.js'
import {GENERATORS} from '../view/buildings.js'
import {teamCoat} from '../view/figure-rig.js'
import {modelParts} from '../view/instances.js'
import {NATURE_ASSETS} from '../view/nature.js'
import {deerShapes, poseDeer} from '../view/units.js'
import {KIND} from '../looklab/style.js'
import {paint} from './general.js'
import {photos} from './photos.js'
import {sketchIn, team} from './sketch.js'
import {homeTable, isHome, NOT, PLOT} from './own-home.js'
import type {Item, Table} from './table.js'

// What the older game brings (`from: older`): its buildings, engines, soldiers, deer, ore and sounds, each an item, built as its
// own asset board builds them (board/items.ts) and in the new look. Every one is to be made anew, under the same item.

export const AGES = ['timber', 'tile', 'glass', 'tower'], PEOPLES = ['lowland', 'northern', 'southern']
/** the buildings, and the grammar of each (generators/grammars/rts-*.cga) */
export const GRAMMAR_OF: Record<string, string> = {
    'family-house': 'house', 'farm-field': 'farm', 'granary': 'granary', 'sawmill': 'lumber', 'quarry': 'quarry', 'training-yard': 'barracks', 'watchtower': 'tower', 'town-wall': 'wall', 'town-gate': 'gate', 'archery-range': 'range', 'forge': 'smithy',
    'market': 'market', 'stable': 'stable', 'siege-workshop': 'workshop', 'lantern-spire': 'monument', 'town-hall': 'hall',
}
/** a wall is seen as a run of pieces with a corner: where each stands and to what sides it is joined */
const RUN: [x: number, z: number, links: Record<string, number>][] = [[-3, 0, {E: 1}], [-1, 0, {E: 1, W: 1}], [1, 0, {E: 1, W: 1}], [3, 0, {W: 1, S: 1}], [3, 2, {N: 1}]]

let viewer: ThreeViewer | undefined
/** the page's viewer: it loads the grammars and the models */
export const olderIn = (v: ThreeViewer) => { viewer = v; ready = photos(v) }
/** the small photos are known: before the first building */
let ready: Promise<void> | undefined
/** the page's viewer, for whoever loads a model */
export const pageViewer = () => viewer!
let bushes: ReturnType<typeof crowns> | undefined
const dressed = new WeakSet<object>()
/** the largest side of a photo on a building of the town (its own are 2048): a stone or a tile is still a dozen dots */
export const PHOTO = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 512 : 1024
/** in the look, each material once */
const inLook = (o: Object3D) => { o.traverse(c => { const m = (c as Mesh).material as Material | undefined; if (m && !dressed.has(m)) { dressed.add(m); lighten(m, PHOTO, true); dress(m) } }); return o }

async function grammar(type: string, params: Record<string, number>, seed: number, show = 'full') {
    await ready
    const o = await viewer!.import(GENERATORS + 'model-grammar-rts-' + type + '.js', {fileExtension: 'tpgen', params: {...params, show}, seed} as any) as unknown as Object3D | undefined
    if (!o) throw new Error('older: no ' + type)
    if (show !== 'full') return o
    return inLook((bushes ??= crowns(meadowMaterials()))(o))
}
/** what a building's grammar is asked for, by the table */
const numbers = (t: Table, id: string) => ({Age: AGES.indexOf(t.choice(id, 'age')), Culture: PEOPLES.indexOf(t.choice(id, 'people')), Level: t.number(id, 'level'), Wear: t.number(id, 'wear'), Wealth: t.number(id, 'wealth'), Stone: 0.4, Grass: 0})

/** A building of the town as the table has it; `show`: 'sketch' for its main shapes in paper and ink (generators/src/lib/grammar/sketch.ts) */
export async function townBuilding(t: Table, id: string, show = 'full'): Promise<Object3D> {
    const type = GRAMMAR_OF[t.choice(id, 'plan')], p = numbers(t, id), seed = t.number(id, 'seed')
    if (type === 'wall') {
        const o = new Object3D(), run = await Promise.all(RUN.map(async([,, links], k) => grammar(type, {...p, Runs: 1, N: 0, E: 0, S: 0, W: 0, ...links}, seed + k, show)))
        run.forEach((c, k) => { c.position.x += RUN[k][0]; c.position.z += RUN[k][1]; o.add(c) })
        return o
    }
    return grammar(type, type === 'farm' ? {...p, Growth: t.get(id).settings!.growth ? t.number(id, 'growth') : 1} : p, seed, show)
}
/**
 * A building as it is in the game: how it is to be made, and a key that is the same for all that look alike. The game says how far
 * it is built up, its age and how ripe its field is (`looks`), its health how worn it is; the rest its item says.
 */
export function buildingNow(t: Table, item: string, looks: Record<string, number>, health: number, seed: number, colour: string | null = null): {key: string, make(): Promise<Object3D>} {
    // (a home of its own: the cottage plot, as its grips have it)
    if (isHome(looks)) return {key: ['home', colour, ...Object.entries(looks).filter(([k]) => k === 'Home' || k.startsWith('h.') || k.startsWith(NOT) || t.get(PLOT).settings![k]).map(([k, v]) => k + v).sort()].join(), make: async() => { const own = homeTable(t, looks), o = await homeOf(own); return colour ? inColour(o, colour) : o }}
    // (a town centre built again: the older hall)
    const hall = item === 'town-centre', id = hall ? 'town-building' : item, own = numbers(t, id), p: Record<string, number> = {...own, Level: Math.max(own.Level, looks.Level ?? 0), Age: Math.max(own.Age, looks.Age ?? 0), Culture: looks.Culture ?? own.Culture, Wear: Math.max(own.Wear, health > 0.95 ? 0 : health > 0.5 ? 0.35 : 0.7)}, type = hall ? 'hall' : GRAMMAR_OF[t.choice(id, 'plan')], which = t.number(id, 'seed') + (type === 'wall' ? 0 : seed % 3)
    if (looks.Riches !== undefined && 'Wealth' in p) p.Wealth = looks.Riches
    if (type === 'farm') p.Growth = Math.round((looks.Growth ?? 1) * 4) / 4
    if (type === 'wall') { p.Runs = 1; for (const k of ['N', 'E', 'S', 'W']) p[k] = looks[k] ?? 0; /* (one by itself: a short stretch of wall, not a post) */ if (!(p.N + p.E + p.S + p.W)) p.E = p.W = 1 }
    return {key: [type, which, colour, ...Object.values(p)].join(), make: async() => { const o = await grammar(type, p, which); return colour ? inColour(o, colour) : o }}
}
export const siegeEngine = async(t: Table, id: string, show = 'full', age = 0) => grammar(t.choice(id, 'plan') === 'battering-ram' ? 'ram' : 'caster', {Age: Math.max(age, AGES.indexOf(t.choice(id, 'age'))), Wear: t.number(id, 'wear')}, 3, show)
/** a whole home, built for one who takes it (preview.ts: it knows how a plot is put together) */
let homeOf: (t: Table) => Promise<Object3D> = async() => { throw new Error('no homes here') }
export const homesBy = (f: typeof homeOf) => { homeOf = f }
const CLOTH = /^(banner|flag cloth|hall cloth|engine pennant)/i, dyed = new Map<string, Material>()
/** the cloth of it in the colour of whom it belongs to: a sketch's too (its own copies of the materials, each once) */
export function inColour(o: Object3D, colour: string): Object3D {
    o.traverse(c => {
        const m = (c as Mesh).material as PhysicalMaterial | undefined, paper = !!m && m.name === 'Sketch ' + team.colour
        if (!m || !paper && !CLOTH.test(m.name) || m.userData.dyed) return
        const key = m.uuid + colour
        let n = dyed.get(key) as PhysicalMaterial | undefined
        if (!n) {
            // (its name says its colour to the look: board/dress.ts, items/hall.ts)
            dyed.set(key, n = paper ? sketchIn(m, colour) as PhysicalMaterial : paint('Cloth ' + colour + (m.vertexColors ? ' v' : ''), {kind: KIND.painted, accent: colour}, m.vertexColors) as PhysicalMaterial)
            n.userData.dyed = true
        }
        ;(c as Mesh).material = n
    })
    return o
}
/** a people or an age: a family house of theirs */
const houseOf = async(more: Record<string, number>) => grammar('house', {Age: 0, Culture: 0, Level: 0, Wear: 0.05, Wealth: 0.4, Stone: 0.4, Grass: 0, ...more}, 5)

const ORES = ['ironstone', 'banded-rock']
const ore = async(t: Table, id: string) => oreRock(ORES.indexOf(t.choice(id, 'shown')))
/** one of the older game's rocks with ore */
export async function oreRock(shape: number) {
    const a = NATURE_ASSETS.ore[shape % NATURE_ASSETS.ore.length], o = await viewer!.import(a.url) as unknown as Object3D | undefined, root = new Object3D()
    if (!o) throw new Error('older: no ' + a.url)
    for (const p of modelParts(o, a.height)) {
        const m = new Mesh(p.geometry, p.material)
        // (the look knows what it is by its name: board/dress.ts)
        p.material.name = 'Ore'
        ;(p.material as PhysicalMaterial).color.set('#c49a7a')
        m.matrixAutoUpdate = false
        m.matrix.copy(p.matrix)
        root.add(m)
    }
    return inLook(root)
}
let hide: {coat: PhysicalMaterial, horn: PhysicalMaterial, shapes: ReturnType<typeof deerShapes>} | undefined
/** a deer's coat and horn, and its parts */
export function deerSkins() {
    if (!hide) {
        const of = (name: string, color: string) => { const m = new PhysicalMaterial({color, roughness: 0.8}); m.name = name; m.userData.disposeOnIdle = false; dress(m); return m }
        hide = {coat: of('Deer coat', '#9a6c44'), horn: of('Antler', '#d8c8a8'), shapes: deerShapes()}
        for (const g of Object.values(hide.shapes)) g.userData.disposeOnIdle = false
    }
    return hide
}
function deer(t: Table, id: string): Object3D {
    const o = new Object3D(), does = t.choice(id, 'shown'), parts: Mesh[] = [], {coat, horn, shapes} = deerSkins()
    const pose = (step: number | null) => {
        let k = 0
        poseDeer((part, at) => { const m = parts[k] ??= new Mesh(shapes[part], part === 'deer-antler' ? horn : coat); k++; if (!m.parent) { m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; o.add(m) } m.matrix.copy(at); m.matrixWorldNeedsUpdate = true }, new Matrix4().makeRotationY(Math.PI + 0.9), step, does === 'grazing', t.choice(id, 'antlers') === 'yes')
    }
    pose(does === 'walking' ? 0 : null)
    if (does === 'walking') o.userData.tick = (now: number) => pose(now * 8)
    return o
}

// ── soldiers: the figures of the crowd, their helmets and coats by the age
export interface Soldier {look: Person, mounted: boolean, /** puts them there at a moment */ draw(p: People, now: number): void}
export function soldier(t: Table, id: string): Soldier {
    const {kind, clips} = ARMS[t.choice(id, 'arms')], v = villager(t, 1, false), mask = HELMETS[AGES.indexOf(t.choice(id, 'age'))], mounted = kind === 'outrider', does = ['on-guard', 'marching', 'fighting'].indexOf(t.choice(id, 'shown'))
    const look: Person = {...v, kind, gear: mask, mask, coat: teamCoat(new Color(t.colour('coat-fabric', 'player')), new Color(t.colour('coat-fabric', 'wool')).getHex(), 0.85), cloth: new Color('#c9ccd6')}
    // (a blow, then a breath)
    const at = (now: number) => does === 2 ? Math.min(0.999, now % 1.7) : now
    return {look, mounted, draw: (p, now) => mounted ? p.horse(look, 0, 0, 0, Math.PI + 0.9, does === 1 ? 'run' : 'idle', now, clips[does]) : p.person(look, 0, 0, 0, Math.PI + 0.5, clips[does], at(now))}
}

/** what the picture of one of them shows; none: it is no thing to look at, or its people move (items/alone.ts) */
export async function olderPiece(t: Table, i: Item): Promise<Object3D | undefined> {
    const of = i.of ?? i.id
    if (of === 'town-building') return townBuilding(t, i.id)
    if (of === 'siege-engine') return siegeEngine(t, i.id)
    if (i.kind === 'age') return houseOf({Age: AGES.indexOf(i.id.replace('-age', ''))})
    if (i.kind === 'people') return houseOf({Age: 2, Culture: PEOPLES.indexOf(i.id.replace('-people', ''))})
    if (i.id === 'ore-outcrop') return ore(t, i.id)
    if (i.id === 'deer') return deer(t, i.id)
    return undefined
}

/** For which people (three digits) in which age wealth is to be seen on a building: 0, none of it (measured: tests/unit/grammar-rts/older.test.ts) */
export const WEALTH_SHOWS: Record<string, string> = {
    'farm-field': '000 000 000 000', 'granary': '111 111 000 111', 'watchtower': '000 000 101 111', 'town-wall': '000 000 000 111', 'town-gate': '000 000 000 111', 'archery-range': '111 111 111 000', 'forge': '111 111 000 000',
}
/** Why a setting of theirs does nothing now (null: it does) */
export function olderIdle(t: Table, id: string, key: string): string | null {
    if ((t.get(id).of ?? id) !== 'town-building') return null
    const plan = t.choice(id, 'plan'), age = AGES.indexOf(t.choice(id, 'age')), of = PEOPLES.indexOf(t.choice(id, 'people')), name = t.items.get(plan)?.name.toLowerCase() ?? plan
    if (key === 'level' && (plan === 'town-wall' || plan === 'town-gate')) return `A ${name} is never built up further`
    if (key === 'wealth' && WEALTH_SHOWS[plan]?.split(' ')[age][of] === '0') return `Wealth is not to be seen on a ${name} of this age and people`
    if (key === 'people' && (plan === 'market' && age < 2 || plan === 'town-wall' && age === 0 || plan === 'farm-field' && age > 1)) return `A ${name} of this age is the same for all peoples`
    return null
}
