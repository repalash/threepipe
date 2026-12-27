import {Box3, BoxGeometry, BufferAttribute, BufferGeometry, type Camera, InstancedMesh, type Material, Matrix4, Mesh, Object3D, type PhysicalMaterial, PlaneGeometry, Quaternion, UnlitMaterial, Vector3} from 'threepipe'
import type {BuildingType} from '../sim/defs.js'
import {type Fit, type House, ITEM_OF} from '../play/match.js'
import {buildingNow} from './older.js'
import {sketches, sketchOf} from './sketch.js'
import type {Table} from './table.js'

// The buildings of the town as they stand in the game: each of a kind that looks alike is drawn at once with the others, near in
// every piece, far off its main shapes; one going up shows the pieces that are up so far; one that is not final is a sketch.
// What a building looks like is asked of its item (older.ts), here nobody knows who made it.

interface Part {geometry: BufferGeometry, material: Material}
/** one piece as the grammar set it: a post, a board, a wall */
export interface Piece extends Part {/** what its grammar calls it */ id: string, matrix: Matrix4, box: Box3, /** when it goes up: 0 with the ground, 1 last */ when: number}
interface Model {pieces: Piece[], high: number, stages: Map<string, Part[]>}
/** how far a building is up, in so many steps */
const STEPS = 6
/** from so many metres on only its main shapes are drawn */
const FAR = 105

const v = new Vector3()
const keep = (g: BufferGeometry) => { g.userData.disposeOnIdle = false; return g }

/** a building taken into its pieces */
export function pieces(o: Object3D): Model {
    const out: Piece[] = [], whole = new Box3()
    o.updateMatrixWorld(true)
    o.traverse(c => {
        const m = c as InstancedMesh
        if (!m.isMesh || !m.visible) return
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox()
        for (let i = 0; i < (m.isInstancedMesh ? m.count : 1); i++) {
            const matrix = new Matrix4()
            if (m.isInstancedMesh) m.getMatrixAt(i, matrix)
            matrix.premultiply(m.matrixWorld)
            const box = m.geometry.boundingBox!.clone().applyMatrix4(matrix)
            out.push({id: (m.userData.meshIds as string[] | undefined)?.[i] ?? m.name, geometry: m.geometry, material: m.material as Material, matrix, box, when: 0})
            whole.union(box)
        }
    })
    const high = Math.max(0.5, whole.max.y)
    for (const p of out) {
        const s = p.box.getSize(v), flat = p.box.max.y < 0.3, [a, b] = [s.x, s.y, s.z].sort((x, y) => y - x)
        // (the lowest first, and what holds before what fills)
        p.when = flat ? 0 : Math.min(1, 0.04 + Math.max(0, p.box.min.y) / high * 0.82 + (a * b > 1.6 ? 0.16 : 0))
    }
    return {pieces: out, high, stages: new Map()}
}

/** pieces of one material as one geometry */
export function joined(all: Piece[]): Part[] {
    const by = new Map<Material, Piece[]>()
    for (const p of all) { const l = by.get(p.material); if (l) l.push(p); else by.set(p.material, [p]) }
    return [...by].map(([material, l]) => {
        let n = 0, k = 0, q = 0
        const count = (g: BufferGeometry) => g.index?.count ?? g.attributes.position.count, names = Object.keys(l[0].geometry.attributes).filter(a => l.every(p => p.geometry.attributes[a]?.itemSize === l[0].geometry.attributes[a].itemSize))
        for (const p of l) { n += p.geometry.attributes.position.count; k += count(p.geometry) }
        const out = new BufferGeometry(), arrays = Object.fromEntries(names.map(a => [a, new Float32Array(n * l[0].geometry.attributes[a].itemSize)])), index = new Uint32Array(k)
        let at = 0
        for (const {geometry: g, matrix} of l) {
            const c = g.attributes.position.count, turn = matrix.determinant() < 0
            for (const a of names) {
                const from = g.attributes[a], to = arrays[a], size = from.itemSize
                for (let i = 0; i < c; i++) {
                    if (a === 'position') v.fromBufferAttribute(from, i).applyMatrix4(matrix).toArray(to, (at + i) * 3)
                    else if (a === 'normal') v.fromBufferAttribute(from, i).transformDirection(matrix).toArray(to, (at + i) * 3)
                    else for (let d = 0; d < size; d++) to[(at + i) * size + d] = from.getComponent(i, d)
                }
            }
            for (let i = 0, e = count(g); i < e; i += 3) for (const d of turn ? [0, 2, 1] : [0, 1, 2]) index[q++] = at + (g.index ? g.index.getX(i + d) : i + d)
            at += c
        }
        for (const a of names) out.setAttribute(a, new BufferAttribute(arrays[a], l[0].geometry.attributes[a].itemSize))
        out.setIndex(new BufferAttribute(index, 1))
        out.computeBoundingSphere()
        return {geometry: keep(out), material}
    })
}
const CROPS = /^(crop|ears|grain)/i
/** a part of the pieces drawn as made (`near`), by its main shapes (`far`), or as a sketch (`paper`) */
function stage(m: Model, step: number, how: 'near' | 'far' | 'paper'): Part[] {
    const key = step + how, was = m.stages.get(key)
    if (was) return was
    const up = step >= STEPS ? m.pieces : m.pieces.filter(p => p.when <= step / STEPS)
    let parts: Part[]
    if (how === 'near') parts = joined(up)
    else if (how === 'far') parts = joined(up.filter(p => { const [a, b] = p.box.getSize(v).toArray().sort((x, y) => y - x); return a * b > 0.35 || p.box.max.y > m.high * 0.8 }))
    else {
        const o = new Object3D()
        // (grain as a few long rows: a sketch has no ears)
        for (const p of joined([...up.filter(c => !CROPS.test(c.material.name)), ...rows(up.filter(c => CROPS.test(c.material.name)))])) o.add(new Mesh(p.geometry, p.material as PhysicalMaterial))
        parts = (sketchOf(o, false).children as Mesh[]).map(c => ({geometry: keep(c.geometry), material: c.material as Material}))
        for (const c of o.children as Mesh[]) c.geometry.dispose()
    }
    m.stages.set(key, parts)
    return parts
}
const BOX = new BoxGeometry(1, 1, 1)
/** what grows on a field as rows over all of it, of what there is most of, as high as it stands */
function rows(all: Piece[]): Piece[] {
    if (!all.length) return []
    const by = new Map<Material, number>(), whole = new Box3()
    for (const p of all) { by.set(p.material, (by.get(p.material) ?? 0) + 1); whole.union(p.box) }
    const material = [...by].sort((a, b) => b[1] - a[1])[0][0], s = whole.getSize(new Vector3()), c = whole.getCenter(new Vector3()), n = Math.max(2, Math.round(s.x / 1.5))
    return Array.from({length: n}, (_, k) => { const x = whole.min.x + (k + 0.5) * s.x / n, matrix = new Matrix4().compose(new Vector3(x, c.y, c.z), new Quaternion(), new Vector3(s.x / n * 0.62, s.y, s.z)); return {id: 'Row', geometry: BOX, material, matrix, box: whole, when: 1} })
}

interface Group {meshes: InstancedMesh[], by: string}

export class Buildings {
    readonly root = new Object3D()
    private _models = new Map<string, Model | Promise<Model | null> | null>()
    private _groups = new Map<string, Group>()
    private _paper: (item: string) => boolean = () => false
    private _ghost = new Object3D()
    private _ghostOf = ''
    private _plate = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new UnlitMaterial({color: '#4ade80', transparent: true, opacity: 0.4, depthWrite: false}) as any)
    private _busy = false
    private _was = new Map<number, [string, Model]>()
    /** something is there to be drawn that was not */
    changed: () => void = () => { /* the page's */ }

    constructor(private _table: Table, private _height: (x: number, z: number) => number) {
        this.root.name = 'Buildings'
        this._ghost.visible = false
        this._plate.renderOrder = 5
        this.root.add(this._ghost)
    }

    private _look(h: Pick<House, 'item' | 'looks' | 'health' | 'seed'>) { return buildingNow(this._table, h.item, h.looks ?? {}, h.health, h.seed) }
    /** the model of a look: at once if it is there, else it is made, one after another */
    private _model(key: string, make: () => Promise<Object3D>): Model | null {
        const m = this._models.get(key)
        if (m && !(m instanceof Promise)) return m
        if (m === undefined && !this._busy) {
            this._busy = true
            this._models.set(key, Promise.all([make(), sketches()]).then(([o]) => pieces(o)).catch(e => { console.warn('buildings:', key, e); return null }).then(r => { this._models.set(key, r); this._busy = false; this.changed(); return r }))
        }
        return null
    }
    drawn(paper: (item: string) => boolean) { this._paper = paper }
    /** made before they are asked for, one after another, so that a site is no empty square */
    async prepare(types: BuildingType[]) {
        for (const type of types) {
            const {key, make} = this._look({item: ITEM_OF[type], looks: type === 'farm' ? {Growth: 0} : {}, health: 1, seed: 0})
            while (this._models.get(key) === undefined || this._models.get(key) instanceof Promise) { this._model(key, make); await new Promise(r => setTimeout(r, 120)) }
        }
    }

    /** All that stand, as they are now; what is alike in one go */
    draw(houses: House[], camera: Camera) {
        const eye = v.setFromMatrixPosition(camera.matrixWorld).clone(), want = new Map<string, {parts: Part[], at: Matrix4[]}>()
        for (const h of houses) {
            if (!h.looks) continue
            const look = this._look(h), y = this._height(h.x, h.z), now = this._model(look.key, look.make), /* (until its new look is made it keeps the one it had) */ [key, model] = now ? [look.key, now] : this._was.get(h.id) ?? [look.key, null], step = h.done ? STEPS : Math.min(STEPS - 1, Math.floor(h.progress * STEPS)), place = new Matrix4().makeRotationY(-h.rot * Math.PI / 2).setPosition(h.x, y + 0.02, h.z)
            const how = this._paper(h.item) ? 'paper' : Math.hypot(eye.x - h.x, eye.y - y, eye.z - h.z) > FAR ? 'far' : 'near', k = model ? `${key} ${step} ${how}` : 'lot'
            if (model) this._was.set(h.id, [key, model])
            let w = want.get(k)
            if (!w) want.set(k, w = {parts: model ? stage(model, step, how) : [{geometry: BOX, material: this._plate.material as unknown as Material}], at: []})
            w.at.push(model ? place : new Matrix4().makeScale(h.wide, 0.1, h.deep).setPosition(h.x, y + 0.05, h.z))
        }
        for (const [k, g] of this._groups) if (!want.has(k)) { for (const m of g.meshes) { m.removeFromParent(); m.dispose() } this._groups.delete(k) }
        for (const [k, w] of want) {
            const by = w.at.map(m => [12, 13, 14, 0, 2].map(i => m.elements[i].toFixed(2)).join()).join('|'), was = this._groups.get(k)
            if (was?.by === by) continue
            for (const m of was?.meshes ?? []) { m.removeFromParent(); m.dispose() }
            this._groups.set(k, {by, meshes: w.parts.map(p => {
                const m = new InstancedMesh(p.geometry, p.material, w.at.length)
                m.name = 'Building ' + k
                w.at.forEach((a, i) => m.setMatrixAt(i, a))
                m.castShadow = m.receiveShadow = k !== 'lot'
                m.userData.__keepShadowDef = true
                m.userData.userSelectable = false
                m.computeBoundingSphere()
                this.root.add(m)
                return m
            })})
        }
    }

    /** Where one would go: its sketch on its lot, green where it can stand, red where not; null: none */
    ghost(type: BuildingType | null, fit?: Fit, rot = 0) {
        this._ghost.visible = !!type
        if (!type || !fit) return
        const item = ITEM_OF[type], {key, make} = this._look({item, looks: type === 'farm' ? {Growth: 0.6} : {}, health: 1, seed: 0}), model = this._model(key, make), y = this._height(fit.x, fit.z)
        if (this._ghostOf !== key + !!model) {
            this._ghostOf = key + !!model
            this._ghost.clear()
            this._ghost.add(this._plate)
            if (model) for (const p of stage(model, STEPS, 'paper')) { const m = new Mesh(p.geometry, p.material as PhysicalMaterial); m.castShadow = true; m.userData.__keepShadowDef = true; m.name = 'Ghost'; this._ghost.add(m) }
        }
        ;(this._plate.material as unknown as UnlitMaterial).color.set(fit.no ? '#f43f3f' : '#3ddc70')
        this._ghost.position.set(fit.x, y, fit.z)
        // (the plate lies on the lot, whichever way the building looks)
        this._plate.scale.set(fit.wide + 0.6, 1, fit.deep + 0.6)
        this._plate.position.y = 0.35
        for (const c of this._ghost.children) if (c !== this._plate) { c.rotation.y = -rot * Math.PI / 2; c.position.y = 0.02 }
    }
    /** they are made anew (numbers of an item changed) */
    forget() { for (const g of this._groups.values()) for (const m of g.meshes) { m.removeFromParent(); m.dispose() } this._groups.clear(); this._models.clear(); this._was.clear(); this._ghostOf = '' }
}
