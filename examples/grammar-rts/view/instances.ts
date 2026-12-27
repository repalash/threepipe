import {
    type BufferGeometry, Color, InstancedBufferAttribute, InstancedMesh, type Material, Matrix4, type Mesh, type Object3D, Box3, Vector3,
} from 'threepipe'

// Instancing helpers. A model (a catalog GLB) becomes "parts" (its meshes' geometry, material and place in the model,
// normalised to stand on y = 0 at a given height); a ChunkedInstances draws many copies of a model as one
// InstancedMesh per part and per chunk of the map, so the camera's frustum culls the chunks it doesn't see.

export interface Part {geometry: BufferGeometry, material: Material, matrix: Matrix4}

/** The meshes of a model as parts, scaled so the model is `height` tall (or its largest side `size`), its base at 0 */
export function modelParts(object: Object3D, height: number, by: 'height' | 'size' = 'height'): Part[] {
    object.updateMatrixWorld(true)
    const box = new Box3().setFromObject(object)
    const size = box.getSize(new Vector3()), centre = box.getCenter(new Vector3())
    const s = by === 'height' ? height / Math.max(1e-3, size.y) : height / Math.max(size.x, size.y, size.z, 1e-3)
    const norm = new Matrix4().makeScale(s, s, s).multiply(new Matrix4().makeTranslation(-centre.x, -box.min.y, -centre.z))
    const parts: Part[] = []
    object.traverse(o => {
        const m = o as Mesh
        if (!m.isMesh || !m.geometry) return
        const mats = Array.isArray(m.material) ? m.material : [m.material]
        parts.push({geometry: m.geometry, material: mats[0] as Material, matrix: norm.clone().multiply(m.matrixWorld)})
    })
    return parts
}

const CHUNK = 64
const tmp = new Matrix4()

interface Chunk {meshes: InstancedMesh[], ids: number[], dirty: boolean}

export class ChunkedInstances {
    private _chunks = new Map<number, Chunk>()
    private _where = new Map<number, {chunk: number, i: number}>()
    readonly root: Object3D

    constructor(root: Object3D, private _parts: Part[], private _opts: {shadows?: boolean, receive?: boolean, colours?: boolean, /** metres a chunk (default 64) */ chunk?: number} = {}) {
        this.root = root
    }

    /** every instanced mesh of the set (all chunks, all parts) */
    get meshes(): InstancedMesh[] {
        return [...this._chunks.values()].flatMap(c => c.meshes)
    }

    private _chunkOf(x: number, z: number) {
        const c = this._opts.chunk ?? CHUNK
        return Math.floor(z / c) * 1024 + Math.floor(x / c)
    }

    private _make(capacity: number): InstancedMesh[] {
        return this._parts.map(p => {
            const m = new InstancedMesh(p.geometry, p.material, capacity)
            m.count = 0
            m.castShadow = this._opts.shadows ?? true
            m.receiveShadow = this._opts.receive ?? true
            m.userData.userSelectable = false
            if (this._opts.colours) m.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3)
            this.root.add(m)
            return m
        })
    }

    /** Adds a copy (its matrix in the world, x z its place for the chunk) */
    add(id: number, x: number, z: number, matrix: Matrix4, colour?: Color) {
        const key = this._chunkOf(x, z)
        let c = this._chunks.get(key)
        if (!c) this._chunks.set(key, c = {meshes: this._make(32), ids: [], dirty: true})
        if (c.ids.length >= c.meshes[0].instanceMatrix.count) {
            // grow: a mesh twice the size, the copies moved over
            const old = c.meshes
            const bigger = this._make(old[0].instanceMatrix.count * 2)
            bigger.forEach((m, k) => {
                (m.instanceMatrix.array as Float32Array).set(old[k].instanceMatrix.array as Float32Array)
                if (m.instanceColor && old[k].instanceColor) (m.instanceColor.array as Float32Array).set(old[k].instanceColor!.array as Float32Array)
                m.count = old[k].count
            })
            for (const m of old) { m.removeFromParent(); m.dispose() }
            c.meshes = bigger
        }
        const i = c.ids.length
        c.ids.push(id)
        this._where.set(id, {chunk: key, i})
        this._write(c, i, matrix, colour)
        for (const m of c.meshes) m.count = c.ids.length
    }

    private _write(c: Chunk, i: number, matrix: Matrix4, colour?: Color) {
        c.meshes.forEach((m, k) => {
            m.setMatrixAt(i, tmp.multiplyMatrices(matrix, this._parts[k].matrix))
            m.instanceMatrix.needsUpdate = true
            if (colour && m.instanceColor) { m.setColorAt(i, colour); m.instanceColor.needsUpdate = true }
        })
        c.dirty = true
    }

    /** Moves a copy (its chunk stays the one it was added in) */
    set(id: number, matrix: Matrix4, colour?: Color) {
        const w = this._where.get(id)
        if (!w) return
        this._write(this._chunks.get(w.chunk)!, w.i, matrix, colour)
    }

    has(id: number) {
        return this._where.has(id)
    }

    remove(id: number) {
        const w = this._where.get(id)
        if (!w) return
        const c = this._chunks.get(w.chunk)!
        const last = c.ids.length - 1
        if (w.i !== last) {
            // the last copy into the hole
            const moved = c.ids[last]
            c.ids[w.i] = moved
            this._where.set(moved, {chunk: w.chunk, i: w.i})
            for (const m of c.meshes) {
                m.getMatrixAt(last, tmp)
                m.setMatrixAt(w.i, tmp)
                if (m.instanceColor) { const col = new Color(); m.getColorAt(last, col); m.setColorAt(w.i, col); m.instanceColor.needsUpdate = true }
                m.instanceMatrix.needsUpdate = true
            }
        }
        c.ids.pop()
        for (const m of c.meshes) m.count = c.ids.length
        c.dirty = true
        this._where.delete(id)
    }

    /** The bounds again for the chunks that changed (frustum culling uses them) */
    refresh() {
        for (const c of this._chunks.values()) {
            if (!c.dirty) continue
            c.dirty = false
            for (const m of c.meshes) {
                if (m.count === 0) { m.visible = false; continue }
                m.visible = true
                m.computeBoundingSphere()
                m.computeBoundingBox?.()
            }
        }
    }

    clear() {
        for (const c of this._chunks.values()) for (const m of c.meshes) { m.removeFromParent(); m.dispose() }
        this._chunks.clear()
        this._where.clear()
    }

    get count() {
        return this._where.size
    }
}
