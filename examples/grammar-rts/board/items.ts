import * as T from 'threepipe'
import {
    BatchedMesh, BoxGeometry, type BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, IcosahedronGeometry, type InstancedMesh, type Material, Matrix4, type Mesh, Object3D,
    RuntimeGeneratorPlugin, SphereGeometry, type ThreeViewer,
} from 'threepipe'
import {AGES, BUILDINGS, type BuildingType, lotOf, TEAM_COLOURS} from '../sim/defs.js'
import {GardenPlants, meadowMaterials} from '../keyart/meadow.js'
import {bit, type FigureKind, ITEM, teamCoat, WOOLS} from '../view/figure-rig.js'
import {FigureCrowds} from '../view/figures.js'
import {SkinnedCrowd} from '../view/crowd.js'
import {modelParts} from '../view/instances.js'
import {NATURE_ASSETS} from '../view/nature.js'
import {HORSE} from '../view/units.js'
import {dress} from './dress.js'
import {kitRules} from './kit-rules.js'
import {type Apart, byMaterial, materialWords} from './parts.js'
import {cottage, GARDEN, gardenPiece, LOT} from './garden.js'

// Everything the game draws, as the board's groups of items: each item has what it is as made (`full`) and what stands
// for it while its design is not finished (`sketch`, in paper and ink: generators/src/lib/grammar/sketch.ts).

const GENERATORS = new URL('../../../generators/dist/', import.meta.url).href

/** the architecture kit's release 1.1 (its families each their own building, the house by age) */
const KIT = 'https://files.threepipe.org/a/2382c1500b51f6f5/'

export interface Item {
    name: string
    /** its room on the board (metres) and its height (its tag stands over it) */
    w: number, d: number, h: number
    /** its design is finished (only what has been approved) */
    final: boolean
    full: Object3D[]
    sketch: Object3D[]
    /** drawn by a crowd (people, horses): called with its place when the board is laid out */
    place?: (at: Matrix4) => void
    /** makes it: fills in what is above (once; the board makes them all, the review page one at a time) */
    load: () => Promise<void>
    /** a sketch of it at once, before its files are there */
    quick: () => Promise<Object3D> | Object3D
    /** what it is made of, or what a part of it is (parts.ts); `/` the whole */
    apart: (path: string) => Promise<Apart>
    /** other pieces that it is put together from (their ids) */
    madeOf?: string[]
}
function item(name: string, w: number, d: number, h: number, make: (i: Item) => Promise<void> | void, quick: Item['quick'], place?: Item['place']): Item {
    let made: Promise<void> | undefined
    const i: Item = {name, w, d, h, final: false, full: [], sketch: [], place, quick, load: () => made ??= Promise.resolve(make(i)).catch(e => { made = undefined; throw e }),
        apart: async() => {
            await i.load()
            const a = byMaterial(i.full, name, materialWords), note = 'No grammar rules here: it is a model, or drawn by code.'
            Object.assign(a.info, {note})
            for (const p of a.info.parts) p.note = note
            return a
        }}
    return i
}
export interface Group {section: string, name: string, items: Item[]}
export interface Made {groups: Group[], /** the crowd of figures, made when first asked for */ people: () => FigureCrowds, /** what draws the people and horses: their meshes, then what flushes them */ crowds: Object3D[]}

const CULTURES = ['Meadowfolk', 'Fellmark', 'Sunreach']
export {CULTURES}
const SECTIONS: [string, BuildingType[]][] = [
    ['Homes', ['house']], ['Work', ['farm', 'granary', 'lumber', 'quarry', 'smithy', 'market']], ['Town', ['hall', 'monument', 'stable']],
    ['Army', ['barracks', 'range', 'workshop']], ['Defence', ['tower', 'wall', 'gate']],
]

export async function makeItems(viewer: ThreeViewer, culture: number, progress: (s: string) => void, lazy = false, light = false): Promise<Made> {
    const lib = await import(/* @vite-ignore */ GENERATORS + 'lib/grammar/index.js')
    const paper = (o: Object3D): Object3D => lib.sketchObject(T, o)
    const solid = (parts: [BufferGeometry, number, number, number][]) => {
        const o = new Object3D()
        for (const [g, x, y, z] of parts) { const m = new T.Mesh(g); m.position.set(x, y, z); o.add(m) }
        return paper(o)
    }
    const groups: Group[] = []
    // the grammars' round leaf crowns drawn as real shrubs, as the game does (buildings.ts): one fitted in each crown's box
    const mats = meadowMaterials(), hedge = new GardenPlants(mats, 9)
    hedge.shrub(0, 0, 0, 0.7)
    hedge.finish()
    let leaves: BufferGeometry | undefined
    hedge.root.traverse(o => { if ((o as Mesh).isMesh && (o as Mesh).material === mats.Leaves) leaves = (o as Mesh).geometry })
    leaves!.computeBoundingBox()
    const lb = leaves!.boundingBox!, ls = lb.getSize(new T.Vector3()), lc = lb.getCenter(new T.Vector3())
    const bushes = (o: Object3D) => {
        const crowns: InstancedMesh[] = []
        o.traverse(c => { const m = c as InstancedMesh; if (m.isMesh && /^Leaves/.test((m.material as Material).name)) crowns.push(m) })
        for (const m of crowns) {
            m.geometry.computeBoundingBox()
            const b = m.geometry.boundingBox!, s = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3())
            const fit = new Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new Matrix4().makeScale(s.x * 1.12 / ls.x, s.y * 1.05 / ls.y, s.z * 1.12 / ls.z)).multiply(new Matrix4().makeTranslation(-lc.x, -lc.y, -lc.z))
            const n = m.isInstancedMesh ? m.count : 1, out = new T.InstancedMesh(leaves!, mats.Leaves, n), x = new Matrix4()
            for (let i = 0; i < n; i++) {
                if (m.isInstancedMesh) m.getMatrixAt(i, x)
                else x.identity()
                out.setMatrixAt(i, x.multiply(fit))
            }
            m.updateMatrix()
            out.applyMatrix4(m.matrix)
            Object.assign(out.userData, {terminals: m.userData.terminals, meshIds: m.userData.meshIds})
            m.parent!.add(out)
            m.removeFromParent()
        }
        return o
    }

    const crowds: Object3D[] = []

    // ── buildings: a grammar at each age it has, as made and as a sketch
    const build = async(type: string, params: Record<string, number | string>, seed: number) => {
        const url = GENERATORS + 'model-grammar-rts-' + type + '.js'
        const load = async(show: string) => (await viewer.import(url, {fileExtension: 'tpgen', params: {...params, show}, seed} as any)) as unknown as Object3D
        const auto = await load('auto'), final = auto.userData.generator?.extras?.show === 'full' || !isSketch(auto)
        return final ? {final, full: bushes(auto), sketch: await load('sketch')} : {final, full: bushes(await load('full')), sketch: auto}
    }
    const apartOf = async(type: string, params: Record<string, number | string>, seed: number, path: string): Promise<Apart> => {
        const o = (await viewer.import(GENERATORS + 'model-grammar-rts-' + type + '.js', {fileExtension: 'tpgen', params: {...params, part: path}, seed} as any)) as unknown as Object3D
        return {info: generators.resultOf(o as any)!.extras!.part, object: bushes(o)}
    }
    const generators = viewer.getPlugin(RuntimeGeneratorPlugin)!
    const sketchOf = async(type: string, params: Record<string, number | string>, seed: number) =>
        (await viewer.import(GENERATORS + 'model-grammar-rts-' + type + '.js', {fileExtension: 'tpgen', params: {...params, show: 'sketch'}, seed} as any)) as unknown as Object3D
    for (const [section, types] of SECTIONS) for (const type of types) {
        const def = BUILDINGS[type], [w, d] = lotOf(type), grammar = def.grammar.replace('rts-', '')
        const base = {Level: 0, Wear: 0.05, Wealth: 0.4, Culture: culture, Stone: 0.4, Grass: 0, width: w, depth: d}
        const rows: [string, Record<string, number>, number[]][] = type === 'house' ? [[def.name, {}, [0, 1, 2, 3]], [def.name + ', enlarged', {Level: 2}, [0, 1, 2, 3]]]
            : [[def.name, {}, AGES.map((_, a) => a).filter(a => a >= def.age)]]
        for (const [name, extra, ages] of rows) {
            const items: Item[] = []
            const add = (label: string, params: Record<string, number>, seed: number) => {
                const i = item(label, w, d, 0, async x => {
                    const b = await build(grammar, {...base, ...extra, ...params}, seed)
                    Object.assign(x, {final: b.final, full: [b.full], sketch: [b.sketch]})
                }, () => sketchOf(grammar, {...base, ...extra, ...params}, seed))
                i.apart = path => apartOf(grammar, {...base, ...extra, ...params}, seed, path)
                items.push(i)
            }
            if (type === 'farm') for (const [label, Growth] of [['Tilled', 0], ['Growing', 0.4], ['Ripening', 0.8], ['Ripe', 1]] as const) add(label, {Age: 1, Growth}, 5)
            else if (type === 'wall') {
                // a run of three pieces and a corner, at each age
                const run = [[0, -3, 0, {E: 1}], [1, -1, 0, {E: 1, W: 1}], [2, 1, 0, {E: 1, W: 1}], [3, 3, 0, {W: 1, S: 1}], [4, 3, 2, {N: 1}]] as const
                for (const a of ages) items.push(item(AGES[a].short, 8, 5, 0, async i => {
                    const full = new Object3D(), sketch = new Object3D()
                    let final = true
                    for (const [k, x, z, links] of run) {
                        const b = await build(grammar, {...base, N: 0, E: 0, S: 0, W: 0, ...links, Age: a}, 5 + k)
                        for (const [o, to] of b.full === b.sketch ? [[b.full, full]] as const : [[b.full, full], [b.sketch, sketch]] as const) { o.position.x += x; o.position.z += z; to.add(o) }
                        final &&= b.final
                    }
                    Object.assign(i, {final, full: [full], sketch: [sketch]})
                }, async() => {
                    const o = new Object3D()
                    for (const [k, x, z, links] of run) { const s = await sketchOf(grammar, {...base, N: 0, E: 0, S: 0, W: 0, ...links, Age: a}, 5 + k); s.position.x += x; s.position.z += z; o.add(s) }
                    return o
                }))
            } else for (const a of ages) add(AGES[a].short, {Age: a}, type === 'house' ? 3 + a : 5)
            groups.push({section, name, items})
        }
    }

    // ── the look lab's cottage with its garden, first of the homes, and the garden's things
    groups.unshift({section: 'Homes', name: 'Cottage with garden', items: [item('The demo', LOT, LOT, 8, async i => {
        // the one finished design (Palash, 2026-12-27): the others are sketches until each is looked at again
        i.final = true
        i.full = [await cottage()]
        i.sketch = [await sketchOf('house', {Age: 0, Level: 0, Wear: 0.05, Wealth: 0.4, Culture: 0, Stone: 0.4, Grass: 0, width: LOT, depth: LOT}, 3)]
    }, () => sketchOf('house', {Age: 0, Level: 0, Wear: 0.05, Wealth: 0.4, Culture: 0, Stone: 0.4, Grass: 0, width: LOT, depth: LOT}, 3))]})
    groups[0].items[0].madeOf = ['kit-house/hearth', ...GARDEN.map(([name]) => 'garden-things/' + name.toLowerCase().replace(/ /g, '-'))]
    groups.push({section: 'Nature', name: 'Garden things', items: GARDEN.map(([name, cut, w, d, h]) => {
        const stand = () => solid([[new BoxGeometry(w * 0.7, h, d * 0.6), 0, h / 2, 0]])
        return item(name, w, d, h, async i => { i.full = [await gardenPiece(name, cut)]; i.sketch = [stand()] }, stand)
    })})

    // ── siege engines
    for (const [name, g] of [['Gatebreaker', 'ram'], ['Stonecaster', 'caster']]) {
        const items: Item[] = []
        for (const a of [2, 3]) {
            items.push(item(AGES[a].short, 5, 6, 0, async i => { const b = await build(g, {Age: a, Wear: 0.1}, 3); Object.assign(i, {final: b.final, full: [b.full], sketch: [b.sketch]}) }, () => sketchOf(g, {Age: a, Wear: 0.1}, 3)))
            items.at(-1)!.apart = path => apartOf(g, {Age: a, Wear: 0.1}, 3, path)
        }
        groups.push({section: 'Army', name, items})
    }

    // ── the architecture kit's families (ChatGPT's, on our grammar engine)
    const kitItems: Item[] = [], kitHouses: Item[] = []
    const kitOf = (into: Item[], label: string, params: Record<string, string | number>, w: number, d: number, h: number) => {
        const made_ = item(label, w, d, h, async i => {
            const kit = await import(/* @vite-ignore */ KIT + 'building.js')
            const {object} = await kit.generateBatch({provided: {threepipe: T}, mobile: light, buildings: [{params: {lod: 3, era: 1500, owner: '#3f6fd8', ...params}, seed: 7, matrix: new Matrix4()}]})
            const box = new T.Box3().setFromObject(object), s = box.getSize(new T.Vector3()), c = box.getCenter(new T.Vector3())
            Object.assign(i, {h: s.y, full: [object], sketch: [solid([[new BoxGeometry(s.x * 0.9, s.y, s.z * 0.9), c.x, s.y / 2, c.z]])]})
        }, () => solid([[new BoxGeometry((w - 1) * 0.9, h, (d - 1) * 0.9), 0, h / 2, 0]]))
        const apart = made_.apart
        made_.apart = async path => { const a = await apart(path); await kitRules(a, KIT + 'building.js', String(params.family)).catch(e => console.warn('kit rules:', e)); return a }
        into.push(made_)
    }
    for (const [a, age] of AGES.entries()) kitOf(kitHouses, age.short, {family: 'house', Age: a, ...a > 1 ? {floors: 2} : {}}, 10.6, 9.7, a > 1 ? 11.3 : 8.6)
    // (their sizes measured: the board is laid out before they are made)
    for (const [f, w, d, h] of [['hall', 22.9, 14.7, 22.3], ['barracks', 18.9, 10.5, 8.1], ['stable', 14.9, 9.4, 6.4], ['workshop', 11.3, 8.8, 6.8], ['smithy', 10.9, 8.1, 8.8], ['market', 14.7, 9.7, 6.5], ['granary', 10.2, 10, 9.7],
        ['mill', 13, 8.7, 15.4], ['tower', 8.8, 8.8, 12.3]] as const) kitOf(kitItems, f[0].toUpperCase() + f.slice(1), {family: f}, w, d, h)
    groups.push({section: 'Kit', name: 'Kit house', items: kitHouses}, {section: 'Kit', name: 'Kit buildings', items: kitItems})

    // ── people, horses
    const man = () => solid([[new CapsuleGeometry(0.24, 0.85, 2, 8), 0, 0.68, 0], [new SphereGeometry(0.15, 8, 6), 0, 1.62, 0]])
    let crowd: FigureCrowds
    const people = () => {
        if (crowd) return crowd
        crowd = new FigureCrowds(dress, 96)
        crowds.push(...crowd.meshes, Object.assign(new Object3D(), {flush: () => crowd.flush()}))
        return crowd
    }
    const person = (kind: FigureKind, name: string, clip: string, mask: number, i: number, soldier: boolean) => item(name, 1.9, 2, 1.9, x => { people(); x.sketch = [man()] }, man,
        at => crowd.push(kind, at.clone().multiply(new Matrix4().makeRotationY(Math.PI + 0.35)), crowd.row(clip, 0.35), {
            mask, coat: teamCoat(new Color(TEAM_COLOURS[0]), WOOLS[i % WOOLS.length], soldier ? 0.85 : 0.5), skin: new Color(['#c98f6b', '#e1b18a', '#99623f', '#d19a72'][i % 4]),
            hair: new Color(['#5a3a26', '#7a4c2c', '#3a2920', '#8a6a52'][i % 4]), cloth: new Color(soldier ? '#c9ccd6' : '#efe6d8'),
        }))
    const folk: [string, string, number][] = [['Woodcutter', 'chop', ITEM.axe], ['Miner', 'mine', ITEM.pick], ['Builder', 'hammer', ITEM.hammer], ['Farmer', 'hoe', ITEM.hoe], ['Fisher', 'fish', ITEM.rod],
        ['Gatherer', 'gather', ITEM.basket], ['With wood', 'carry', ITEM.loadWood], ['With stone', 'carry', ITEM.loadStone], ['With food', 'carry', ITEM.loadFood], ['Resting', 'idle', 0]]
    for (const [kind, name] of [['folkMan', 'Folk, men'], ['folkWoman', 'Folk, women']] as const) {
        groups.push({section: 'People', name, items: folk.map(([n, clip, tool], i) => person(kind, n, clip, bit(tool) | bit(kind === 'folkWoman' ? ITEM.bonnet : [ITEM.cap, ITEM.felt, 0][i % 3]) | bit(kind === 'folkMan' && i % 2 ? ITEM.beard : 0), i, false))})
    }
    const kits = [bit(ITEM.coif), bit(ITEM.kettle) | bit(ITEM.tabard), bit(ITEM.nasal) | bit(ITEM.tabard), bit(ITEM.greathelm) | bit(ITEM.tabard) | bit(ITEM.plate)]
    for (const [kind, name, from] of [['hewer', 'Hewers', 0], ['pikeward', 'Pikewards', 1], ['yewbow', 'Yewbows', 1], ['outrider', 'Outriders', 2], ['pathfinder', 'Pathfinders', 0]] as const) {
        groups.push({section: 'People', name, items: AGES.map((a, i) => [a, i] as const).filter(([, i]) => i >= from).map(([a, i]) => person(kind, a.short, 'guard', kits[i], i, true))})
    }
    const beast = () => solid([[new BoxGeometry(0.6, 0.8, 1.6), 0, 1.25, 0], [new BoxGeometry(0.3, 0.9, 0.4), 0, 1.9, -0.8], [new BoxGeometry(0.5, 0.85, 0.12), 0, 0.42, -0.6], [new BoxGeometry(0.5, 0.85, 0.12), 0, 0.42, 0.6]])
    const herd: Item[] = []
    let stable: Promise<SkinnedCrowd> | undefined
    const herder: {horses?: SkinnedCrowd} = {}
    const horse = () => stable ??= (async() => {
        const horses = herder.horses = await SkinnedCrowd.load(viewer, HORSE.model, HORSE.clips, {height: 2.35, max: 16, front: 'spine_5', back: 'hips', seat: 'spine_3', prepare: dress})
        horses.mesh.castShadow = horses.mesh.receiveShadow = true
        crowds.push(horses.mesh, Object.assign(new Object3D(), {flush: () => horses.flush()}))
        return horses
    })()
    for (const [n, clip, t] of [['Horse', 'idle', 0], ['Walking', 'walk', 0.3], ['Galloping', 'run', 0.2], ['Grazing', 'eat', 1]] as const) {
        herd.push(item(n, 3, 4, 2.4, async i => { await horse(); i.sketch = [beast()] }, beast, at => { herder.horses!.push(at.clone().multiply(new Matrix4().makeRotationY(Math.PI)), clip, t) }))
    }
    herd.push(item('Deer', 3, 3, 2, i => { i.full = [beast()]; i.sketch = [beast()] }, beast))
    groups.push({section: 'Nature', name: 'Animals', items: herd})

    // ── trees, plants, rocks
    const tree = (h: number) => solid([[new CylinderGeometry(0.16, 0.24, h * 0.4, 7), 0, h * 0.2, 0], [new IcosahedronGeometry(h * 0.28, 1), 0, h * 0.68, 0]])
    const rock = () => solid([[new IcosahedronGeometry(1.2, 0), 0, 0.7, 0]])
    const model = (a: {url: string, height: number}, name: string, room: number, stand: () => Object3D) => item(name, room, room, a.height, async i => {
        const o = await viewer.import(a.url) as unknown as Object3D | undefined
        if (!o) throw new Error('could not load ' + a.url)
        const root = new Object3D()
        for (const p of modelParts(o, a.height)) { const m = new T.Mesh(p.geometry, p.material); m.matrixAutoUpdate = false; m.matrix.copy(p.matrix); root.add(m) }
        Object.assign(i, {full: [root], sketch: [stand()]})
    }, stand)
    const word = (k: string) => k.replace(/^treegen\//, '').replace(/-young$/, '').replace(/-/g, ' ').replace(/^./, c => c.toUpperCase())
    const list = (name: string, assets: {key: string, url: string, height: number}[], room: number, stand: (h: number) => Object3D) => {
        groups.push({section: 'Nature', name, items: assets.map(a => model(a, word(a.key), room, () => stand(a.height)))})
    }
    list('Trees', NATURE_ASSETS.trees, 8, tree)
    list('Trees for phones', NATURE_ASSETS.lightTrees, 8, tree)
    list('Stone and ore', [...NATURE_ASSETS.stone, ...NATURE_ASSETS.ore], 5, rock)
    const plants: Item[] = []
    const standIn = (r: number, isTree: number) => isTree ? tree(4.5) : solid([[new IcosahedronGeometry(r * 1.1, 1), 0, r * 0.8, 0]])
    for (const [name, r, isTree] of [['Small shrub', 0.4, 0], ['Shrub', 0.55, 0], ['Large shrub', 0.7, 0], ['Garden tree', 1.8, 1]] as const) plants.push(item(name, isTree ? 5 : 2.5, 3, isTree ? 4.5 : 1.2, i => {
        const g = new GardenPlants(mats, 3 + Math.round(r * 10))
        if (isTree) g.tree(0, 0, 0, r)
        else g.shrub(0, 0, 0, r)
        g.finish()
        Object.assign(i, {full: [g.root], sketch: [standIn(r, isTree)]})
    }, () => standIn(r, isTree)))
    plants.push(model(NATURE_ASSETS.berry[0], 'Berry bush', 3.5, () => solid([[new IcosahedronGeometry(0.95, 1), 0, 0.9, 0]])))
    groups.push({section: 'Nature', name: 'Bushes', items: plants})
    if (!lazy) {
        // a few at a time; what does not load is left out
        const all = groups.flatMap(g => g.items.map(i => [g, i] as const))
        let n = 0
        const work = async() => {
            for (let next = all.shift(); next; next = all.shift()) {
                const [g, i] = next
                progress(`Making ${g.name}… ${++n}`)
                await i.load().catch(e => { console.warn('board:', g.name, i.name, 'did not load', e); g.items.splice(g.items.indexOf(i), 1) })
            }
        }
        await Promise.all([work(), work(), work(), work()])
    }
    return {groups: groups.filter(g => g.items.length), crowds, people}
}

function isSketch(o: Object3D): boolean {
    let s = false
    o.traverse(c => { if (((c as Mesh).material as Material | undefined)?.name === 'Sketch') s = true })
    return s
}

/** Many objects as one BatchedMesh a material and vertex layout; what is batched already (the kit's) stays as it is */
export function batched(objects: Object3D[], prepare: (m: Material) => void): Object3D {
    const root = new Object3D()
    interface Set {material: Material, geometries: Map<BufferGeometry, number>, insts: [BufferGeometry, Matrix4][], v: number, i: number}
    const sets = new Map<string, Set>()
    for (const o of objects) {
        o.updateMatrixWorld(true)
        // (a mesh batched already moves into the batch: its object remembers it, to be batched again)
        if (o.userData.lent) root.userData.kept = [...root.userData.kept ?? [], ...o.userData.lent]
        o.traverse(c => {
            const m = c as Mesh
            if (!m.isMesh) return
            const material = (Array.isArray(m.material) ? m.material[0] : m.material) as Material
            if ((m as any).isBatchedMesh) {
                prepare(material)
                const keep = m
                keep.userData.at = m.matrixWorld.clone()
                o.userData.lent = [...o.userData.lent ?? [], keep]
                root.userData.kept = [...root.userData.kept ?? [], keep]
                return
            }
            const g = m.geometry, layout = Object.entries(g.attributes).map(([n, a]) => n + a.itemSize + a.array.constructor.name).sort().join()
            const key = material.uuid + layout + !!g.index
            let s = sets.get(key)
            if (!s) sets.set(key, s = {material, geometries: new Map(), insts: [], v: 0, i: 0})
            if (!s.geometries.has(g)) { s.geometries.set(g, -1); s.v += g.attributes.position.count; s.i += g.index?.count ?? 0 }
            const inst = m as InstancedMesh
            for (let k = 0; k < (inst.isInstancedMesh ? inst.count : 1); k++) {
                const x = new Matrix4()
                if (inst.isInstancedMesh) inst.getMatrixAt(k, x)
                s.insts.push([g, x.premultiply(m.matrixWorld)])
            }
        })
    }
    for (const m of (root.userData.kept ?? []) as Mesh[]) {
        m.removeFromParent()
        m.matrixAutoUpdate = false
        m.matrix.copy(m.userData.at)
        m.castShadow = m.receiveShadow = true
        root.add(m)
    }
    delete root.userData.kept
    for (const s of sets.values()) {
        prepare(s.material)
        const b = new BatchedMesh(s.insts.length, s.v, s.i, s.material)
        for (const g of s.geometries.keys()) s.geometries.set(g, b.addGeometry(g))
        for (const [g, x] of s.insts) b.setMatrixAt(b.addInstance(s.geometries.get(g)!), x)
        b.castShadow = !/Tuft|Glass|Crop/.test(s.material.name)
        b.receiveShadow = true
        b.sortObjects = false
        b.name = s.material.name
        root.add(b)
    }
    return root
}
