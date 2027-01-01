import type {BufferAttribute, IObject3D, Material, PhysicalMaterial} from 'threepipe'
import {BufferGeometry, InstancedMesh, Matrix4, mergeGeometries, Mesh, Object3D, Quaternion, Vector3} from 'threepipe'
import {hit} from './pick.js'

// Two dozen others round the one in the middle: the same rules, other numbers.

export interface Other {seed: number, params: Record<string, number>, at: Vector3, size: Vector3, object?: Object3D, /** when it touches down */ lands: number}
type Specs = Record<string, {min: number, max: number, step?: number}>

/** Places in rings about the middle, the nearest first; numbers within the ranges of the sliders, not their very ends */
export function others(specs: Specs, now: Record<string, number>, count: number, random = Math.random): Other[] {
    const gap = {x: specs.width.max * 1.18, z: specs.depth.max * 1.2}, out: Other[] = []
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (i || j) out.push({
        seed: Math.floor(random() * 1e6), lands: Infinity, size: new Vector3(),
        at: new Vector3((i + (j % 2 ? 0.5 : 0)) * gap.x + (random() - 0.5) * gap.x * 0.08, 0, j * gap.z + (random() - 0.5) * gap.z * 0.08),
        params: Object.fromEntries(Object.entries(now).map(([k, v]) => {
            const s = specs[k]
            if (!s) return [k, v]
            const step = s.step ?? 0.05, whole = step >= 1, r = whole ? random() : 0.08 + random() * 0.8
            return [k, +Math.min(s.max, s.min + Math.round((s.max - s.min) * r / step) * step).toFixed(4)]
        })),
    })
    return out.sort((a, b) => a.at.length() - b.at.length()).slice(0, count)
}

const HIGH = 46, LONG = 1.1
/** How high over its place one is at a moment: it brakes all the way down, as a block does */
export const above = ({lands}: Other, t: number): number | null => { const left = lands - t, x = left / LONG; return x > 1 ? null : left > 0 ? 0.4 * left + HIGH * x * x * x : 0 }
export const FALL = LONG

/** Which of them a ray meets first */
export function which(list: readonly Other[], from: Vector3, way: Vector3): Other | null {
    let best: Other | null = null, near = Infinity
    for (const o of list) {
        if (!o.object?.visible) continue
        const far = hit(from, way, {p: new Vector3(o.at.x, o.size.y / 2, o.at.z), q: new Quaternion(), s: o.size})
        if (far < near) { near = far; best = o }
    }
    return best
}

const m = new Matrix4(), root = new Matrix4(), LARGE = 4000
/**
 * A finished thing as few draws: what is of one material becomes one mesh (a stone of its own size is a mesh of its own
 * otherwise, and two dozen things thousands of draws). A large model (a tree) is not copied: where it stands is kept
 * for `Trees`, which draws all of one kind at once.
 */
export function pack(object: IObject3D, trees: Trees): Object3D {
    const by = new Map<Material, BufferGeometry[]>(), out = new Object3D()
    object.updateMatrixWorld(true)
    root.copy(object.matrixWorld).invert()
    object.traverse(o => {
        const mesh = o as unknown as InstancedMesh
        if (!mesh.isMesh || Array.isArray(mesh.material)) return
        const count = mesh.isInstancedMesh ? mesh.count : 1, large = mesh.geometry.attributes.position.count > LARGE
        for (let i = 0; i < count; i++) {
            if (mesh.isInstancedMesh) mesh.getMatrixAt(i, m); else m.identity()
            m.premultiply(mesh.matrixWorld).premultiply(root)
            if (large) { trees.add(out, mesh.geometry, mesh.material as Material, m); continue }
            const g = new BufferGeometry()
            for (const [k, a] of Object.entries(mesh.geometry.attributes)) g.setAttribute(k, (a as BufferAttribute).clone())
            if (mesh.geometry.index) g.setIndex(mesh.geometry.index.clone())
            g.applyMatrix4(m)
            by.set(mesh.material as Material, [...by.get(mesh.material as Material) ?? [], g])
        }
    })
    for (const [material, l] of by) {
        // (what only some of them have can't be merged)
        const same = Object.keys(l[0].attributes).filter(k => l.every(g => g.attributes[k]?.itemSize === l[0].attributes[k].itemSize)), indexed = l.every(g => g.index)
        const whole = mergeGeometries(l.map(g => {
            for (const k of Object.keys(g.attributes)) if (!same.includes(k)) g.deleteAttribute(k)
            return indexed || !g.index ? g : g.toNonIndexed()
        }))
        const mesh = new Mesh(whole, material as PhysicalMaterial)
        mesh.castShadow = mesh.receiveShadow = true
        out.add(mesh)
    }
    return out
}

/** All large models of the field: one draw for each kind */
export class Trees {
    readonly object = new Object3D()
    private _kinds = new Map<BufferGeometry, {mesh: InstancedMesh, of: {thing: Object3D, at: Matrix4}[]}>()

    add(thing: Object3D, geometry: BufferGeometry, material: Material, at: Matrix4) {
        let kind = this._kinds.get(geometry)
        if (!kind) {
            const mesh = new InstancedMesh(geometry, material as PhysicalMaterial, 400)
            mesh.castShadow = mesh.receiveShadow = true
            mesh.frustumCulled = false
            mesh.count = 0
            this._kinds.set(geometry, kind = {mesh, of: []})
            this.object.add(mesh)
        }
        kind.of.push({thing, at: at.clone()})
    }

    /** where their things are now */
    place() {
        for (const {mesh, of} of this._kinds.values()) {
            let n = 0
            for (const {thing, at} of of) if (thing.visible && n < 400) mesh.setMatrixAt(n++, m.makeTranslation(thing.position.x, thing.position.y, thing.position.z).multiply(at))
            mesh.count = n
            mesh.visible = n > 0
            mesh.instanceMatrix.needsUpdate = true
        }
    }

    clear() {
        for (const {mesh} of this._kinds.values()) { mesh.removeFromParent() }
        this._kinds.clear()
    }
}
