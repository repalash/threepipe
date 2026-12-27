// Homes in their gardens, from 1100 to 2500: four styles (a timber cottage, a Victorian villa, a suburban house, a solar
// house), five other footprints and seven roof shapes for each, fifteen finishes, what stands in the garden and in the
// rooms, and what the years add. The rules (rules.ts) divide the lot; the modules beside this one build what the rules name.
// From the Meadow house editor (https://files.threepipe.org/s/meadow-eras-01/, MIT, Palash Bansal), on this folder's grammar
// engine. ../model-home.ts is the generator module.
import type {Material, Object3D} from 'threepipe'
import {buildObject, type GenPieceCache, genPiecePlacement, grammarInterpreter, type GrammarText, parseGrammarText, scopeNew, type ShapeModel, ShapeRegistry, type Terminal, weatherExtension} from '../lib/grammar/index.js'
import type {Threepipe} from '../lib/pixels.js'
import {building} from './building.js'
import {decor} from './decor.js'
import {details} from './details.js'
import {facades} from './facades.js'
import {cover, facade, finishes} from './finishes.js'
import {lantern, windowGarden} from './floristry.js'
import {furnish, objects} from './furniture.js'
import {garden} from './garden.js'
import {grounds} from './grounds.js'
import {evolve} from './history.js'
import {kitchen} from './joinery.js'
import {kit} from './kit.js'
import {palette} from './materials.js'
import {pavilion} from './pavilion.js'
import pieces from './pieces.js'
import {createPreview} from './preview.js'
import {type Params, resolve, styles, typicalProfile} from './resolver.js'
import {COMMON, PAVILIONS, SOLAR, SUBURBAN, TIMBER, VICTORIAN} from './rules.js'
import type {Home, Kit, Pal, Site} from './types.js'
import {wattle} from './wattle.js'
import {gardenRooms, gardenThings} from './yard.js'

export * from './resolver.js'
export {finishes, swatches} from './finishes.js'

/** The text of each style's rules, and of those for the other footprints */
export const RULES = {timber: TIMBER, victorian: COMMON + VICTORIAN, suburban: COMMON + SUBURBAN, solar: COMMON + SOLAR, footprints: COMMON + PAVILIONS}
const parsed = new Map<string, GrammarText>()
const rules = (text: string) => { let g = parsed.get(text); if (!g) parsed.set(text, g = parseGrammarText(text)); return g }
const cache: GenPieceCache = new Map()

/** what is drawn: all of it, the house without its lot, a part of the house, or one thing that stands in a home */
export const WHOLE = ['home', 'house', 'walls', 'roof'] as const
type Thing = (k: Kit, p: Home, site: Site) => void
const THINGS: Record<string, Thing | undefined> = {
    'chair': (k, p) => objects(k, p).chair(0, 0, 0, false), 'table': (k, p) => objects(k, p).table(0, 0), 'sofa': (k, p) => objects(k, p).sofa(0, 0, 0), 'low-table': (k, p) => objects(k, p).lowTable(0, 0),
    'bed': (k, p) => objects(k, p).bed(0, 0), 'shelves': (k, p) => objects(k, p).shelves(0, 0, 1.7, 1.9), 'pendant': (k, p) => objects(k, p).pendant(0, 0, 2.6), 'kitchen': (k, p) => kitchen(k, p, 2.4), 'plant': (k, p) => objects(k, p).plant(0, 0, 0, 0.9, true),
    'pond': (k, p, site) => gardenThings(k, p, site).pond(0, 0, 1.5, 1.05), 'fountain': (k, p, site) => gardenThings(k, p, site).fountain(0, 0, 1), 'garden-lamp': (k, p, site) => gardenThings(k, p, site).lamp(0, 0, 0.6), 'parasol': (k, p, site) => gardenThings(k, p, site).parasol(),
    'grill': (k, p, site) => gardenThings(k, p, site).bbq(0, 0), 'woodshed': (k, p, site) => gardenThings(k, p, site).woodshed(0, 0), 'window-box': (k, p) => windowGarden(k, p, 0, 0.3, 0, 1.5), 'lantern': k => lantern(k, 0, 0.5, 0),
    'window': (k, p) => facades(k, p).window(0, 1, 1.25, 1.35), 'door': (k, p) => facades(k, p).door(1.7, p.WallH, p.style === 4), 'bay': (k, p) => facades(k, p).bay(3.4, p.WallH),
}
export const SHOWS: string[] = [...WHOLE, ...Object.keys(THINGS), 'woven-fence']

/** The rules run on these numbers: the home worked out, and what the rules left on the lot */
export function derive(params: Partial<Params>): {p: Home, model: ShapeModel} {
    const p: Home = resolve(params), g = rules(p.form ? RULES.footprints : [RULES.timber, RULES.victorian, RULES.suburban, RULES.solar][p.style - 1]), it = grammarInterpreter(g), own = p.style === 1 && !p.form
    const attrs: Record<string, number> = {...p as unknown as Record<string, number>, Open: p.open, Grass: 0, BayW: p.Bays ? Math.max(1.13, p.W / p.Bays) : 1.5, Form: p.form, Profile: p.profile || typicalProfile(p), Eave: p.over, Wear: p.wear, WallH: own ? p.high : p.WallH, Region: p.region}
    for (const {name} of g.attrs) it.setAttr(name, attrs[name])
    it.seed = p.Seed
    return {p, model: it.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [p.width, 0, p.depth]), 'Lot')}
}
/** where the house stands in its lot */
export const siteOf = (p: Home): Site => { const own = p.style === 1 && !p.form; return {left: (p.width - p.W) / 2, z: (p.depth - p.D - (own ? 0.2 : 0)) * 0.65 + (own ? 0.1 : 0), D: p.D, path: p.width / 2} }

async function materials(tp: Threepipe, p: Home, colours?: Record<string, string>): Promise<Pal> {
    const pal = await palette(tp, p.wear, weatherExtension)
    await decor(tp, p, pal)
    pal.finishes = finishes(tp, pal, colours)
    return pal
}

/** One of its finishes as a material of its own */
export async function finish(tp: Threepipe, name: string, colour?: string): Promise<Material> { return finishes(tp, await palette(tp, 0.05, weatherExtension), colour ? {[name]: colour} : {})[name] }

/** A board and a ball in one of the builders' own materials: the plain ones of kit.ts (oak, brass, iron …), those of the rooms and
 *  the garden of decor.ts (joinery, linen, mosaic …) */
export async function sample(tp: Threepipe, colour: string): Promise<Object3D> {
    const p = resolve({style: 1}), o: Object3D = new tp.Group(), k = kit(tp, o, await materials(tp, p), p)
    k.box(colour, -0.35, 0.7, 0.35, 1.5, 1.4, 0.14)
    k.ball(colour, 0.45, 0.42, -0.35, 0.42)
    k.finish()
    return o
}

/** A home of these numbers. `show`: of SHOWS; `margin`: metres of meadow round its lot; `colours`: of its finishes, by name */
export async function buildHome(tp: Threepipe, params: Partial<Params>, show = 'home', {margin = 12, colours}: {margin?: number, colours?: Record<string, string>} = {}): Promise<Object3D> {
    const thing = THINGS[show], {p, model} = derive(show === 'woven-fence' ? {...params, style: 1, form: 0, profile: 0} : thing ? {...params, open: 0, garden: 1} : params)
    const {width, depth, Seed: seed} = p, pal = await materials(tp, p, colours), site = siteOf(p), own = p.style === 1 && !p.form
    if (thing || show === 'woven-fence') {
        const o: Object3D = new tp.Group(), k = kit(tp, o, pal, p)
        if (thing) thing(k, p, site)
        else {
            // one side of it, with the gate
            const t = model.terminals.find(e => e.mesh_id === 'Fence')!
            wattle(tp, o, [{...t, scope: {...t.scope, position: [-2.3, 0, 0], rotation: [0, 0, 0, 1], size: [4.6, 1, 0.1]}}], {...p, width: 0}, pal, k)
        }
        k.finish()
        // (what grows in a window box, without the garden round it)
        if (p.planters?.length) garden(tp, o, [], pal, {...p, Grass: 0}, seed, site, true)
        return o
    }
    const whole = show === 'home', roofOnly = show === 'roof'
    let terms: Terminal[] = model.terminals, object: Object3D
    if (own) {
        // An addition takes the place of the historical woodpile where it fits.
        if (p.changes.includes('Brick addition')) terms = terms.filter(t => !['Logs', 'Barrel'].includes(t.mesh_id))
        if (p.changes.includes('Paved access')) terms = terms.filter(t => t.mesh_id !== 'Shrub' || t.scope.position[0] > site.left)
        if (p.changes.includes('Paved access') && site.left > 1.55) terms = terms.filter(t => !(t.mesh_id === 'Fence' && t.scope.position[2] < 0.2 && t.scope.rotation[1] > 0.99 && t.scope.position[0] <= width / 2 + 0.1))
        // (the house alone: what stands within its walls and eaves)
        const inHouse = (t: Terminal) => { const [x, , z] = t.scope.position; return x > site.left - 1 && x < width - site.left + 1 && z > site.z - 1.1 && z < site.z + p.D + 1 && !['Soil', 'WellStones', 'Haystack', 'Logs', 'Barrel', 'Water', 'Tuft', 'Ground'].includes(t.mesh_id) }
        const ROOF = ['Thatch', 'Ridge', 'Cap', 'Chimney'], isRoof = (t: Terminal) => ROOF.includes(t.mesh_id) || ['Thatch', 'ThatchOld', 'Ridge', 'ChimneyStone'].includes(t.material?.id ?? '')
        const architectural = terms.filter(t => !['Tree', 'Shrub', 'Fence'].includes(t.mesh_id) && !(t.mesh_id === 'Tuft' && t.material?.id !== 'Crop') && !(t.mesh_id === 'Ground' && ['Grass', 'Cobbles'].includes(t.material?.id ?? '')) && (whole || inHouse(t) && (show === 'house' || isRoof(t) === roofOnly)))
        if (cache.size > 2200) cache.clear()
        const regional: Pal = {...pal, Plaster: p.region === 1 ? pal.Stone : p.region === 2 ? pal.PlasterWorn : pal.Plaster, Timber: p.Wealth > 0.78 ? pal.Door : pal.Timber}
        if (p.skin) regional.Plaster = regional.PlasterWorn = pal.finishes[facade(p)]
        if (p.finish) regional.Thatch = regional.ThatchOld = regional.Ridge = pal.finishes[cover(p)]
        object = buildObject(tp, {...model, terminals: architectural}, new ShapeRegistry<Object3D, Material>(), {
            material: (id: string) => regional[id], pieceMesh: (t: Terminal) => pieces[t.mesh_id] && genPiecePlacement(pieces[t.mesh_id], t.mesh_id, t.scope, cache, t.face_profile),
        } as never)
        details(tp, object, whole ? terms : architectural, pal, seed, p.finish)
    } else object = new tp.Group()
    const k = kit(tp, object, pal, p, undefined, whole ? [] : show === 'house' ? ['wall', 'roof'] : [roofOnly ? 'roof' : 'wall'])
    if (own && whole) wattle(tp, object, terms, p, pal, k)
    if (p.form) { k.part('wall'); pavilion(k, p, terms, site); k.part(''); grounds(k, p, site) } else if (p.style !== 1) { k.part('wall'); building(k, p, terms, site); k.part(''); grounds(k, p, site) } else if (p.Wealth > 0.42) for (const s of [-1, 1]) {
        const x = width / 2 + s * 1.09, z = site.z - 0.52
        k.rod('clay', [x, 0.06, z], [x, 0.36, z], 0.186)
        for (let i = 0; i < 2 + Math.floor(p.Wealth * 10); i++) k.ball(i % 3 ? 'fern' : 'rose', x + k.rand() * 0.3 - 0.15, 0.41 + k.rand() * 0.17, z + k.rand() * 0.24 - 0.12, 0.096)
    }
    if (own) {
        for (const t of terms.filter(e => e.mesh_id === 'WinFrame' && e.scope.rotation[1] > 0.99)) { const [x, y, z] = t.scope.position; windowGarden(k, p, x - t.scope.size[0] * 0.5, y - 0.197, z - 0.164, t.scope.size[0] + 0.15) }
        lantern(k, width / 2 + 0.754, p.base + p.WallH * 0.59, site.z - 0.13)
    }
    k.part('garden')
    gardenRooms(k, p, site, terms)
    k.part('room')
    furnish(k, p, site)
    k.part('')
    evolve(k, p, site, terms)
    k.finish()
    if (whole) garden(tp, object, terms, pal, {...p, Grass: p.Grass * (1.33 - 0.42 * p.Maintenance)}, seed, site, false, margin)
    else if (p.planters?.length) garden(tp, object, [], pal, {...p, Grass: 0}, seed, site, true)
    object.position.set(-width / 2, 0, -depth / 2)
    object.userData.home = {style: styles[p.style], changes: p.changes, terms: terms.length}
    return object
}

/** Plain blocks of a home, at once: for the time its numbers are being pulled */
export const liveBlocks = (tp: Threepipe) => createPreview(tp, derive)
