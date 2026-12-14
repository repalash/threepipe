import {Ctx} from './ctx'

/**
 * The Blender mesh vertex of each render vertex of a geometry: `of[v]` is in `[0, count)`. The geometry builder
 * splits a mesh vertex into several render vertices at UV seams and hard edges; modifiers that need the mesh's
 * topology (Solidify's boundary edges and vertex normals) join them back with this, so two mesh vertices that only
 * share a position stay apart, as Blender sees them.
 */
export interface MeshVertices {
    of: Int32Array
    count: number
    /**
     * Per render vertex: 1 when it belongs to flat-shaded faces (Blender's `sharp_face`), as the geometry builder
     * knows it. Modifiers that keep their input's faces carry it; one that doesn't leaves it out, and a modifier
     * that needs it (Mirror's seams) then infers it from the normals.
     */
    flat?: Uint8Array
}

/** Record the mesh vertices of a geometry built in this import (see {@link Ctx.meshVertices}). */
export function setMeshVertices(geometry: object, ids: MeshVertices, ctx: Ctx): void {
    if (!ctx.meshVertices) ctx.meshVertices = new WeakMap()
    ctx.meshVertices.set(geometry, ids)
}

/**
 * The mesh vertices of a geometry: those recorded when it was built, or, for a geometry without them (from a
 * modifier that doesn't carry them, e.g. Subsurf), its render vertices welded by position.
 */
export function getMeshVertices(geometry: any, ctx: Ctx): MeshVertices {
    const pos = geometry.attributes.position.array as ArrayLike<number>
    const n = pos.length / 3
    const known = ctx.meshVertices?.get(geometry)
    if (known && known.of.length === n) return known
    const of = new Int32Array(n)
    const ids = new Map<string, number>()
    for (let v = 0; v < n; v++) {
        const key = pos[v * 3] + ',' + pos[v * 3 + 1] + ',' + pos[v * 3 + 2]
        let id = ids.get(key)
        if (id === undefined) ids.set(key, id = ids.size)
        of[v] = id
    }
    return {of, count: ids.size}
}
