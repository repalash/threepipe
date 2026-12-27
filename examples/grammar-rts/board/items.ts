import * as T from 'threepipe'
import {
    BatchedMesh, BoxGeometry, type BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, IcosahedronGeometry, type InstancedMesh, type Material, Matrix4, type Mesh, Object3D,
    SphereGeometry, type ThreeViewer,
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
}
export interface Group {section: string, name: string, items: Item[]}
export interface Made {groups: Group[], /** the crowds' meshes, by whether they are as made */ crowds: Object3D[]}

const CULTURES = ['Meadowfolk', 'Fellmark', 'Sunreach']
export {CULTURES}
const SECTIONS: [string, BuildingType[]][] = [
    ['Homes', ['house']], ['Work', ['farm', 'granary', 'lumber', 'quarry', 'smithy', 'market']], ['Town', ['hall', 'monument', 'stable']],
    ['Army', ['barracks', 'range', 'workshop']], ['Defence', ['tower', 'wall', 'gate']],
]

export async function makeItems(viewer: ThreeViewer, culture: number, progress: (s: string) => void): Promise<Made> {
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
        for (const m of [...o.children] as InstancedMesh[]) {
            if (!m.isMesh || !/^Leaves/.test((m.material as Material).name)) continue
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
            o.add(out)
            m.removeFromParent()
        }
        return o
    }

    // ── buildings: a grammar at each age it has, as made and as a sketch
    const build = async(type: string, params: Record<string, number | string>, seed: number) => {
        const url = GENERATORS + 'model-grammar-rts-' + type + '.js'
        const load = async(show: string) => (await viewer.import(url, {fileExtension: 'tpgen', params: {...params, show}, seed} as any)) as unknown as Object3D
        const auto = await load('auto'), final = auto.userData.generator?.extras?.show === 'full' || !isSketch(auto)
        return final ? {final, full: bushes(auto), sketch: auto} : {final, full: bushes(await load('full')), sketch: auto}
    }
    for (const [section, types] of SECTIONS) for (const type of types) {
        const def = BUILDINGS[type], [w, d] = lotOf(type), grammar = def.grammar.replace('rts-', '')
        progress(`Building ${def.name}…`)
        const base = {Level: 0, Wear: 0.05, Wealth: 0.4, Culture: culture, Stone: 0.4, Grass: 0, width: w, depth: d}
        const rows: [string, Record<string, number>, number[]][] = type === 'house' ? [[def.name, {}, [0, 1, 2, 3]], [def.name + ', enlarged', {Level: 2}, [0, 1, 2, 3]]]
            : [[def.name, {}, AGES.map((_, a) => a).filter(a => a >= def.age)]]
        for (const [name, extra, ages] of rows) {
            const items: Item[] = []
            const add = async(label: string, params: Record<string, number>, seed: number) => {
                const b = await build(grammar, {...base, ...extra, ...params}, seed)
                items.push({name: label, w, d, h: 0, final: b.final, full: [b.full], sketch: [b.sketch]})
            }
            if (type === 'farm') for (const [label, Growth] of [['Tilled', 0], ['Growing', 0.4], ['Ripening', 0.8], ['Ripe', 1]] as const) await add(label, {Age: 1, Growth}, 5)
            else if (type === 'wall') {
                // a run of three pieces and a corner, at each age
                for (const a of ages) {
                    const full = new Object3D(), sketch = new Object3D()
                    let final = true
                    for (const [i, x, z, links] of [[0, -3, 0, {E: 1}], [1, -1, 0, {E: 1, W: 1}], [2, 1, 0, {E: 1, W: 1}], [3, 3, 0, {W: 1, S: 1}], [4, 3, 2, {N: 1}]] as const) {
                        const b = await build(grammar, {...base, N: 0, E: 0, S: 0, W: 0, ...links, Age: a}, 5 + i)
                        for (const [o, to] of b.full === b.sketch ? [[b.full, full]] as const : [[b.full, full], [b.sketch, sketch]] as const) { o.position.x += x; o.position.z += z; to.add(o) }
                        final &&= b.final
                    }
                    items.push({name: AGES[a].short, w: 8, d: 5, h: 0, final, full: [full], sketch: [sketch]})
                }
            } else for (const a of ages) await add(AGES[a].short, {Age: a}, type === 'house' ? 3 + a : 5)
            groups.push({section, name, items})
        }
    }

    // ── siege engines
    progress('Siege engines…')
    for (const [name, g] of [['Gatebreaker', 'ram'], ['Stonecaster', 'caster']]) {
        const items: Item[] = []
        for (const a of [2, 3]) { const b = await build(g, {Age: a, Wear: 0.1}, 3); items.push({name: AGES[a].short, w: 5, d: 6, h: 0, final: b.final, full: [b.full], sketch: [b.sketch]}) }
        groups.push({section: 'Army', name, items})
    }

    // ── the architecture kit's families (ChatGPT's, on our grammar engine)
    progress('The building kit…')
    const kit = await import(/* @vite-ignore */ KIT + 'building.js')
    const kitItems: Item[] = [], kitHouses: Item[] = []
    const kitOf = async(into: Item[], label: string, params: Record<string, string | number>) => {
        const family = params.family
        const {object} = await kit.generateBatch({provided: {threepipe: T}, mobile: false, buildings: [{params: {lod: 3, era: 1500, owner: '#3f6fd8', ...params}, seed: 7, matrix: new Matrix4()}]})
        const box = new T.Box3().setFromObject(object), s = box.getSize(new T.Vector3()), c = box.getCenter(new T.Vector3())
        into.push({name: label, w: s.x + 1, d: s.z + 1, h: s.y, final: family === 'house' && !params.Age, full: [object], sketch: [solid([[new BoxGeometry(s.x * 0.9, s.y, s.z * 0.9), c.x, s.y / 2, c.z]])]})
    }
    for (const [a, age] of AGES.entries()) await kitOf(kitHouses, age.short, {family: 'house', Age: a, ...a > 1 ? {floors: 2} : {}})
    for (const f of ['hall', 'barracks', 'stable', 'workshop', 'smithy', 'market', 'granary', 'mill', 'tower']) await kitOf(kitItems, f[0].toUpperCase() + f.slice(1), {family: f})
    groups.push({section: 'Kit', name: 'Kit house', items: kitHouses}, {section: 'Kit', name: 'Kit buildings', items: kitItems})

    // ── people, horses
    progress('People…')
    const man = () => solid([[new CapsuleGeometry(0.24, 0.85, 2, 8), 0, 0.68, 0], [new SphereGeometry(0.15, 8, 6), 0, 1.62, 0]])
    const crowd = new FigureCrowds(dress, 96), person = (kind: FigureKind, name: string, clip: string, mask: number, i: number, soldier: boolean): Item => ({
        name, w: 1.9, d: 2, h: 1.9, final: false, full: [], sketch: [man()],
        place: at => crowd.push(kind, at.clone().multiply(new Matrix4().makeRotationY(Math.PI + 0.35)), crowd.row(clip, 0.35), {
            mask, coat: teamCoat(new Color(TEAM_COLOURS[0]), WOOLS[i % WOOLS.length], soldier ? 0.85 : 0.5), skin: new Color(['#c98f6b', '#e1b18a', '#99623f', '#d19a72'][i % 4]),
            hair: new Color(['#5a3a26', '#7a4c2c', '#3a2920', '#8a6a52'][i % 4]), cloth: new Color(soldier ? '#c9ccd6' : '#efe6d8'),
        }),
    })
    const folk: [string, string, number][] = [['Woodcutter', 'chop', ITEM.axe], ['Miner', 'mine', ITEM.pick], ['Builder', 'hammer', ITEM.hammer], ['Farmer', 'hoe', ITEM.hoe], ['Fisher', 'fish', ITEM.rod],
        ['Gatherer', 'gather', ITEM.basket], ['With wood', 'carry', ITEM.loadWood], ['With stone', 'carry', ITEM.loadStone], ['With food', 'carry', ITEM.loadFood], ['Resting', 'idle', 0]]
    for (const [kind, name] of [['folkMan', 'Folk, men'], ['folkWoman', 'Folk, women']] as const) {
        groups.push({section: 'People', name, items: folk.map(([n, clip, tool], i) => person(kind, n, clip, bit(tool) | bit(kind === 'folkWoman' ? ITEM.bonnet : [ITEM.cap, ITEM.felt, 0][i % 3]) | bit(kind === 'folkMan' && i % 2 ? ITEM.beard : 0), i, false))})
    }
    const kits = [bit(ITEM.coif), bit(ITEM.kettle) | bit(ITEM.tabard), bit(ITEM.nasal) | bit(ITEM.tabard), bit(ITEM.greathelm) | bit(ITEM.tabard) | bit(ITEM.plate)]
    for (const [kind, name, from] of [['hewer', 'Hewers', 0], ['pikeward', 'Pikewards', 1], ['yewbow', 'Yewbows', 1], ['outrider', 'Outriders', 2], ['pathfinder', 'Pathfinders', 0]] as const) {
        groups.push({section: 'People', name, items: AGES.map((a, i) => [a, i] as const).filter(([, i]) => i >= from).map(([a, i]) => person(kind, a.short, 'guard', kits[i], i, true))})
    }
    const crowds: Object3D[] = [...crowd.meshes]
    const beast = () => solid([[new BoxGeometry(0.6, 0.8, 1.6), 0, 1.25, 0], [new BoxGeometry(0.3, 0.9, 0.4), 0, 1.9, -0.8], [new BoxGeometry(0.5, 0.85, 0.12), 0, 0.42, -0.6], [new BoxGeometry(0.5, 0.85, 0.12), 0, 0.42, 0.6]])
    const herd: Item[] = []
    try {
        const horses = await SkinnedCrowd.load(viewer, HORSE.model, HORSE.clips, {height: 2.35, max: 16, front: 'spine_5', back: 'hips', seat: 'spine_3', prepare: dress})
        horses.mesh.castShadow = horses.mesh.receiveShadow = true
        crowds.push(horses.mesh)
        for (const [n, clip, t] of [['Horse', 'idle', 0], ['Walking', 'walk', 0.3], ['Galloping', 'run', 0.2], ['Grazing', 'eat', 1]] as const) {
            herd.push({name: n, w: 3, d: 4, h: 2.4, final: false, full: [], sketch: [beast()], place: at => { horses.push(at.clone().multiply(new Matrix4().makeRotationY(Math.PI)), clip, t) }})
        }
        crowds.push(Object.assign(new Object3D(), {flush: () => horses.flush()}))
    } catch (e) { console.warn('board: the horse did not load', e) }
    herd.push({name: 'Deer', w: 3, d: 3, h: 2, final: false, full: [beast()], sketch: [beast()]})
    groups.push({section: 'Nature', name: 'Animals', items: herd})
    crowds.push(Object.assign(new Object3D(), {flush: () => crowd.flush()}))

    // ── trees, plants, rocks
    progress('Trees, plants and rocks…')
    const tree = (h: number) => solid([[new CylinderGeometry(0.16, 0.24, h * 0.4, 7), 0, h * 0.2, 0], [new IcosahedronGeometry(h * 0.28, 1), 0, h * 0.68, 0]])
    const rock = () => solid([[new IcosahedronGeometry(1.2, 0), 0, 0.7, 0]])
    const model = async(a: {url: string, height: number}, name: string, room: number, stand: () => Object3D): Promise<Item | null> => {
        const o = await viewer.import(a.url).catch(e => { console.warn('board: could not load', a.url, e) }) as unknown as Object3D | undefined
        if (!o) return null
        const root = new Object3D()
        for (const p of modelParts(o, a.height)) { const m = new T.Mesh(p.geometry, p.material); m.matrixAutoUpdate = false; m.matrix.copy(p.matrix); root.add(m) }
        return {name, w: room, d: room, h: a.height, final: false, full: [root], sketch: [stand()]}
    }
    const word = (k: string) => k.replace(/^treegen\//, '').replace(/-young$/, '').replace(/-/g, ' ').replace(/^./, c => c.toUpperCase())
    const list = async(name: string, assets: {key: string, url: string, height: number}[], room: number, stand: (h: number) => Object3D) => {
        groups.push({section: 'Nature', name, items: (await Promise.all(assets.map(a => model(a, word(a.key), room, () => stand(a.height))))).filter((i): i is Item => !!i)})
    }
    await list('Trees', NATURE_ASSETS.trees, 8, tree)
    await list('Trees for phones', NATURE_ASSETS.lightTrees, 8, tree)
    await list('Stone and ore', [...NATURE_ASSETS.stone, ...NATURE_ASSETS.ore], 5, rock)
    const plants: Item[] = []
    for (const [name, r, isTree] of [['Small shrub', 0.4, 0], ['Shrub', 0.55, 0], ['Large shrub', 0.7, 0], ['Garden tree', 1.8, 1]] as const) {
        const g = new GardenPlants(mats, 3 + plants.length)
        if (isTree) g.tree(0, 0, 0, r)
        else g.shrub(0, 0, 0, r)
        g.finish()
        plants.push({name, w: isTree ? 5 : 2.5, d: 3, h: isTree ? 4.5 : 1.2, final: false, full: [g.root], sketch: [isTree ? tree(4.5) : solid([[new IcosahedronGeometry(r * 1.1, 1), 0, r * 0.8, 0]])]})
    }
    const berry = await model(NATURE_ASSETS.berry[0], 'Berry bush', 3.5, () => solid([[new IcosahedronGeometry(0.95, 1), 0, 0.9, 0]]))
    if (berry) plants.push(berry)
    groups.push({section: 'Nature', name: 'Bushes', items: plants})
    return {groups: groups.filter(g => g.items.length), crowds}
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
        o.traverse(c => {
            const m = c as Mesh
            if (!m.isMesh) return
            const material = (Array.isArray(m.material) ? m.material[0] : m.material) as Material
            if ((m as any).isBatchedMesh) {
                prepare(material)
                const keep = m
                keep.userData.at = m.matrixWorld.clone()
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
