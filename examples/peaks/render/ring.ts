import {BufferAttribute, BufferGeometry, Material, Mesh, ThreeViewer} from 'threepipe'

/**
 * Streamed chunks drawn as one mesh: a fixed number of slots in one indexed geometry, each slot with room for a
 * chunk's vertices. A chunk is written into a free slot (only that range is uploaded); the live slots' triangles are
 * packed at the start of the index buffer, and only those are drawn. One draw call per pass for every chunk on screen, instead of
 * one per chunk.
 */
export class RingMesh {
    readonly mesh: Mesh
    private _free: number[]
    private _geo: BufferGeometry
    private _index: BufferAttribute

    constructor(viewer: ThreeViewer, readonly slots: number, readonly vertexCap: number, readonly indexCap: number,
        readonly attrs: Record<string, number>, material: Material, name: string) {
        this._geo = new BufferGeometry()
        for (const [k, size] of Object.entries(attrs)) {
            const a = new BufferAttribute(new Float32Array(slots * vertexCap * size), size)
            a.setUsage(35048) // DynamicDrawUsage
            this._geo.setAttribute(k, a)
        }
        this._index = new BufferAttribute(new Uint32Array(slots * indexCap), 1)
        this._index.setUsage(35048)
        this._geo.setIndex(this._index)
        this.mesh = new Mesh(this._geo, material as any)
        this.mesh.name = name
        this.mesh.frustumCulled = false
        this.mesh.castShadow = true
        this.mesh.receiveShadow = true
        viewer.scene.addObject(this.mesh as any)
        this._free = Array.from({length: slots}, (_, i) => slots - 1 - i)
        this._geo.setDrawRange(0, 0)
    }

    /** Live slots' indices (absolute), packed into the index buffer by commit(). */
    private _live = new Map<number, Uint32Array>()
    private _dirty = false

    /** Packs the live slots' triangles at the start of the index buffer and draws only those (once per frame). */
    commit() {
        if (!this._dirty) return
        this._dirty = false
        const I = this._index.array as Uint32Array
        let o = 0
        for (const idx of this._live.values()) {
            I.set(idx, o)
            o += idx.length
        }
        this._index.clearUpdateRanges()
        this._index.addUpdateRange(0, o)
        this._index.needsUpdate = true
        this._geo.setDrawRange(0, o)
    }

    /**
     * Writes a chunk (its attributes and local indices, or sequential indices when `index` is omitted) into a free
     * slot; returns the slot, or -1 when the ring is full. Data beyond a slot's capacity is cut.
     */
    write(data: Record<string, ArrayLike<number>>, count: number, index?: ArrayLike<number>) {
        const s = this._free.pop()
        if (s === undefined) return -1
        const n = Math.min(count, this.vertexCap)
        for (const [k, size] of Object.entries(this.attrs)) {
            const a = this._geo.attributes[k] as BufferAttribute, src = data[k]
            const arr = a.array as Float32Array
            if (src) arr.set((src as Float32Array).subarray ? (src as Float32Array).subarray(0, n * size) : Array.from(src).slice(0, n * size), s * this.vertexCap * size)
            // ranges add up until the upload (several chunks can be written before the next frame)
            a.addUpdateRange(s * this.vertexCap * size, n * size)
            a.needsUpdate = true
        }
        const base = s * this.vertexCap
        let idx: Uint32Array
        if (index) {
            const ni = Math.min(index.length, this.indexCap)
            idx = new Uint32Array(ni)
            for (let m = 0; m < ni; m++) {
                const v = index[m]
                idx[m] = v < n ? base + v : base
            }
        } else {
            idx = new Uint32Array(Math.min(n, this.indexCap) - Math.min(n, this.indexCap) % 3)
            for (let m = 0; m < idx.length; m++) idx[m] = base + m
        }
        this._live.set(s, idx)
        this._dirty = true
        return s
    }

    release(s: number) {
        if (s < 0) return
        this._live.delete(s)
        this._dirty = true
        this._free.push(s)
    }

    dispose() {
        this.mesh.removeFromParent()
        this._geo.dispose()
    }
}
