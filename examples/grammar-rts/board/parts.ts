import {Box3, BoxGeometry, Color, Float32BufferAttribute, InstancedMesh, type Material, Matrix4, Mesh, Object3D, type PhysicalMaterial, SphereGeometry, Vector3} from 'threepipe'
import {instancesOf, rangeOf} from './batch.js'

// Taking a piece apart: a building made by a grammar into the parts its rules name (generators/src/lib/grammar/parts.ts),
// anything else into its materials; each part an object of its own, for showing apart, for tapping, for going into.

/** A rule of a grammar in words and as it is written (generators/src/lib/grammar/explain.ts) */
export interface RuleText {rule: string, name: string, says: string[], choices: number, passes: boolean, text: string}
export interface PartInfo {/** the grammar rules that make it */ rules?: RuleText[], /** how it is made, where rules do not say (all of) it */ note?: string, path: string, name: string, count: number, /** how many parts it has itself */ inner: number, /** one shape: its mesh id and material */ mesh?: string, material?: string}
interface Listed extends PartInfo {terminals?: number[], others?: number[][]}
export interface Part extends PartInfo {parts: Listed[]}
/** A piece (or a part of it) taken into what it is made of */
export interface Apart {object: Object3D, info: Part}
/** One of the parts of an object: its info and its shapes (`alike` numbers the same thing's copies) */
export interface Split {info: PartInfo, alike: number, object: Object3D, centre: Vector3, box: Box3}

/** An object by the parts listed for it: every shape with the part it belongs to (fittings with the one they are on) */
export function split({object, info}: Apart): Split[] {
    object.updateMatrixWorld(true)
    const of = new Map<number, number>(), out: Split[] = []
    for (const p of info.parts) for (const [n, list] of [p.terminals ?? [], ...p.others ?? []].entries()) {
        for (const t of list) of.set(t, out.length)
        out.push({info: p, alike: n, object: new Object3D(), centre: new Vector3(), box: new Box3()})
    }
    const x = new Matrix4(), loose: [Mesh, number[], Matrix4[]][] = [], box = new Box3()
    const give = (m: Mesh, to: Split, matrices: Matrix4[]) => {
        const g = m.geometry
        if (!g.boundingBox) g.computeBoundingBox()
        const i = new InstancedMesh(g, m.material as Material, matrices.length)
        i.name = m.name
        i.castShadow = i.receiveShadow = true
        matrices.forEach((k, n) => { i.setMatrixAt(n, k); to.box.union(box.copy(g.boundingBox!).applyMatrix4(k)) })
        to.object.add(i)
    }
    object.traverse(o => {
        const m = o as Mesh
        if (!m.isMesh) return
        const inst = m as InstancedMesh, count = inst.isInstancedMesh ? inst.count : 1, terminals = m.userData.terminals as number[] | undefined, by = new Map<number, Matrix4[]>()
        for (let i = 0; i < count; i++) {
            if (inst.isInstancedMesh) inst.getMatrixAt(i, x)
            else x.identity()
            const at = x.clone().premultiply(m.matrixWorld), part = terminals ? of.get(terminals[i]) ?? -1 : -1
            const list = by.get(part)
            if (list) list.push(at)
            else by.set(part, [at])
        }
        for (const [part, matrices] of by) if (part >= 0) give(m, out[part], matrices); else loose.push([m, [], matrices])
    })
    // what a finishing step added (hinges, ropes, reed ends): to the smallest part it is within reach of
    const c = new Vector3(), near = (at: Vector3) => {
        let best = -1, score = Infinity
        out.forEach((p, i) => {
            if (p.box.isEmpty()) return
            const s = p.box.distanceToPoint(at) * 40 + p.box.getSize(new Vector3()).length()
            if (s < score) { score = s; best = i }
        })
        return best
    }
    for (const [m, , matrices] of loose) {
        const by = new Map<number, Matrix4[]>()
        for (const k of matrices) { const to = near(c.setFromMatrixPosition(k)), l = by.get(to); if (l) l.push(k); else by.set(to, [k]) }
        for (const [to, l] of by) if (to >= 0) give(m, out[to], l)
    }
    for (const p of out) p.box.getCenter(p.centre)
    return out.filter(p => p.object.children.length)
}

/** Any object by its materials (for what no grammar of ours made): a part each */
export function byMaterial(objects: Object3D[], name: string, words: (material: string) => string): Apart {
    const sets = new Map<string, Mesh[]>(), root = new Object3D(), parts: Listed[] = []
    const take = (m: Mesh, world: Matrix4) => {
        const mat = m.material as Material, list = sets.get(mat.name) ?? sets.set(mat.name, []).get(mat.name)!
        const inst = m as InstancedMesh, x = new Matrix4()
        if ((m as any).isBatchedMesh) {
            const b = m as any
            for (const [i, id] of instancesOf(b).entries()) {
                const r = rangeOf(b, id), g = m.geometry.clone()
                g.setIndex(Array.from({length: r.count}, (_, k) => m.geometry.index ? m.geometry.index.getX(r.start + k) : r.start + k))
                g.boundingBox = g.boundingSphere = null
                const o = new Mesh(g, mat)
                b.getMatrixAt(i, o.matrix)
                o.matrix.premultiply(world)
                o.matrixAutoUpdate = false
                list.push(o)
            }
        } else for (let i = 0; i < (inst.isInstancedMesh ? inst.count : 1); i++) {
            if (inst.isInstancedMesh) inst.getMatrixAt(i, x)
            else x.identity()
            const o = new Mesh(m.geometry, mat)
            o.matrix.multiplyMatrices(world, x)
            o.matrixAutoUpdate = false
            list.push(o)
        }
    }
    for (const o of objects) {
        o.updateMatrixWorld(true)
        for (const m of o.userData.lent ?? []) take(m, m.userData.at)
        o.traverse(c => { if ((c as Mesh).isMesh) take(c as Mesh, c.matrixWorld) })
    }
    let n = 0
    for (const [material, meshes] of sets) {
        const terminals: number[] = []
        for (const m of meshes) { m.userData.terminals = [n]; terminals.push(n++); root.add(m) }
        parts.push({path: '/' + material.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: words(material), count: 1, inner: 0, material, terminals, others: []})
    }
    return {object: root, info: {path: '/', name, count: 1, inner: parts.length, parts}}
}

/** A material on its own: a slab and a ball of it */
export function swatch(material: Material): Object3D {
    const o = new Object3D(), metres = (g: BoxGeometry | SphereGeometry, u: number, v: number) => { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * u, a.getY(i) * v); g.setAttribute('weather', a.clone()); (g.attributes.weather.array as Float32Array).fill(0); return g }
    const slab = new Mesh(metres(new BoxGeometry(1.7, 1.5, 0.12), 1.7, 1.5), material), ball = new Mesh(metres(new SphereGeometry(0.42, 48, 32), 2.6, 1.3), material)
    // (many a material takes a tint from its shape too: none here is white, not the black of one that is missing)
    for (const m of [slab, ball]) m.geometry.setAttribute('color', new Float32BufferAttribute(new Float32Array(m.geometry.attributes.position.count * 3).fill(1), 3))
    slab.position.set(0, 0.75, 0.15)
    slab.rotation.x = 0.12
    ball.position.set(0.35, 0.42, -0.55)
    o.add(slab, ball)
    return o
}

const MATERIALS: [RegExp, string][] = [
    [/^PlasterOchre/, 'Ochre plaster'], [/^PlasterRose/, 'Rose plaster'], [/^PlasterBlue/, 'Blue plaster'], [/^(Plaster|lime)/, 'Lime plaster'], [/^(Reed|Thatch|thatch)/, 'Thatch'], [/^LogWood|^Logs/, 'Logs'],
    [/^(Timber|oak|Frame)/, 'Oak timber'], [/^SlateCap/, 'Slate cap'], [/^(Slate|slate)/, 'Slate'], [/^(Tile|tile)/, 'Roof tiles'], [/^(Brick|brick)/, 'Brick'], [/^(iron|Iron)/, 'Iron'], [/^paint/, 'Painted wood'],
    [/^(Leaves|leaf|Garden leaves|Bush leaves)/, 'Leaves'], [/^bark/, 'Bark'], [/^Crop/, 'Crop'], [/^Banner/, 'Dyed cloth'], [/^Cobbles/, 'Cobbles'], [/^Bench paint/, 'Painted wood'],
]
/** A material's name for people: `ChimneyStone` → `Chimney stone` */
export function materialWords(m: string): string {
    const w = MATERIALS.find(([r]) => r.test(m))?.[1]
    if (w) return w
    const s = m.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
    return s ? s[0].toUpperCase() + s.slice(1) : 'Plain'
}
export const SHAPES: Record<string, string> = {
    bevel: 'a block with worn edges', planks: 'boards side by side', stones: 'laid stones', tiles: 'rows of tiles', thatch: 'bound thatch', frame: 'a timber frame', post: 'a post', logs: 'stacked logs', tuft: 'grass blades', model: 'a model',
}
/** its colour, for a swatch in a list */
export const colourOf = (m: Material | undefined) => '#' + ((m as PhysicalMaterial | undefined)?.color ?? new Color('#cccccc')).getHexString()
