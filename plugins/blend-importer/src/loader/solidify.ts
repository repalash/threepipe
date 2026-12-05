import {Ctx} from './ctx'

// SolidifyModifierData.flag bits — DNA_modifier_types.h.
const MOD_SOLIDIFY_RIM = 1 << 0
const MOD_SOLIDIFY_FLIP = 1 << 5
const MOD_SOLIDIFY_NOSHELL = 1 << 6
const MOD_SOLIDIFY_MODE_NONMANIFOLD = 1

/**
 * The mesh vertex of each render vertex. The geometry builder splits a vertex at UV seams and hard edges (one
 * render vertex per distinct corner), so its copies have the same position: they are welded back by position for
 * the topology (boundary edges, offset normals), as Blender's Solidify sees the mesh.
 */
function meshVertices(pos: Float32Array): {of: Int32Array, count: number} {
    const n = pos.length / 3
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

// Blender's vertex normals of the mesh (BKE mesh_normals: face normals weighted by the corner angle), per mesh vertex.
function meshVertexNormals(pos: Float32Array, index: ArrayLike<number>, of: Int32Array, count: number): Float32Array {
    const nor = new Float32Array(count * 3)
    const p = (v: number, k: number) => pos[v * 3 + k]
    for (let t = 0; t < index.length; t += 3) {
        const c = [index[t], index[t + 1], index[t + 2]]
        const ux = p(c[1], 0) - p(c[0], 0), uy = p(c[1], 1) - p(c[0], 1), uz = p(c[1], 2) - p(c[0], 2)
        const wx = p(c[2], 0) - p(c[0], 0), wy = p(c[2], 1) - p(c[0], 1), wz = p(c[2], 2) - p(c[0], 2)
        let fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx
        const fl = Math.hypot(fx, fy, fz)
        if (fl < 1e-20) continue
        fx /= fl; fy /= fl; fz /= fl
        for (let i = 0; i < 3; i++) {
            const a = c[i], b = c[(i + 1) % 3], d = c[(i + 2) % 3]
            const e1 = [p(b, 0) - p(a, 0), p(b, 1) - p(a, 1), p(b, 2) - p(a, 2)]
            const e2 = [p(d, 0) - p(a, 0), p(d, 1) - p(a, 1), p(d, 2) - p(a, 2)]
            const l = Math.hypot(...e1) * Math.hypot(...e2)
            const angle = l > 0 ? Math.acos(Math.max(-1, Math.min(1, (e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2]) / l))) : 0
            const m = of[a]
            nor[m * 3] += fx * angle; nor[m * 3 + 1] += fy * angle; nor[m * 3 + 2] += fz * angle
        }
    }
    for (let m = 0; m < count; m++) {
        const l = Math.hypot(nor[m * 3], nor[m * 3 + 1], nor[m * 3 + 2]) || 1
        nor[m * 3] /= l; nor[m * 3 + 1] /= l; nor[m * 3 + 2] /= l
    }
    return nor
}

/**
 * Apply a Blender Solidify modifier (Simple mode) to an indexed triangle BufferGeometry (already in three.js
 * space), porting `MOD_solidify_extrude.cc`:
 *
 * - Two shells: the mesh and a copy with reversed faces, moved along the vertex normals by `ofs_new` and
 *   `ofs_orig` (from `offset` and `offset_fac`). The mesh takes `ofs_new` and the copy `ofs_orig`, the other way
 *   round with Flip Normals or a negative thickness, so the solid faces out (in, with Flip Normals), as Blender's.
 * - A rim on the open boundary edges (edges of one face in the mesh, seams and hard edges not counted), a quad
 *   per edge with the UVs of the edge's corners, flat shaded.
 * - The shells keep the input's normals (reversed on the reversed shell) and UVs.
 *
 * Complex mode, even thickness, vertex groups, per-shell and rim material offsets and crease are not supported.
 * Returns a new geometry.
 */
export function solidifyGeometry(geometry: any, smd: any, ctx: Ctx): any {
    if (!geometry.index || !geometry.attributes.position) return geometry
    if (smd.mode === MOD_SOLIDIFY_MODE_NONMANIFOLD) {
        console.warn('BlendLoader - Solidify "Complex"/non-manifold mode is unsupported; using simple extrude')
    }
    const pos = geometry.attributes.position.array as Float32Array
    const uv = geometry.attributes.uv ? geometry.attributes.uv.array as Float32Array : null
    const inNor = geometry.attributes.normal ? geometry.attributes.normal.array as Float32Array : null
    const index = geometry.index.array as Uint32Array | Uint16Array
    const flag = (smd.flag ?? MOD_SOLIDIFY_RIM) | 0
    const offset = typeof smd.offset === 'number' ? smd.offset : 0.01
    const offsetFac = typeof smd.offset_fac === 'number' ? smd.offset_fac : -1
    const doRim = !!(flag & MOD_SOLIDIFY_RIM)
    const doShell = !(doRim && (flag & MOD_SOLIDIFY_NOSHELL))
    const doFlip = !!(flag & MOD_SOLIDIFY_FLIP)
    const ofsOrig = -(((-offsetFac + 1) * 0.5) * offset)
    const ofsNew = offset + ofsOrig
    // INIT_VERT_ARRAY_OFFSETS: which of the mesh (A) and its reversed copy (B) takes ofs_new
    const aTakesNew = (ofsNew >= ofsOrig) !== doFlip
    const ofsA = aTakesNew ? ofsNew : ofsOrig, ofsB = aTakesNew ? ofsOrig : ofsNew

    const n = pos.length / 3
    const {of, count} = meshVertices(pos)
    const vn = meshVertexNormals(pos, index, of, count)
    const triCount = index.length / 3

    // Rim edges: mesh edges used by one triangle, kept as the render vertices of that triangle, in its winding.
    const rim: {x: number, y: number, tri: number}[] = []
    if (doRim) {
        const uses = new Map<number, number>()
        const first = new Map<number, number>()
        for (let t = 0; t < triCount; t++) for (let i = 0; i < 3; i++) {
            const x = index[t * 3 + i], y = index[t * 3 + (i + 1) % 3]
            const a = of[x], b = of[y]
            if (a === b) continue
            const k = a < b ? a * count + b : b * count + a
            uses.set(k, (uses.get(k) ?? 0) + 1)
            if (!first.has(k)) first.set(k, t * 3 + i)
        }
        for (const [k, c] of uses) {
            if (c !== 1) continue
            const at = first.get(k)!, t = Math.floor(at / 3), i = at % 3
            rim.push({x: index[at], y: index[t * 3 + (i + 1) % 3], tri: t})
        }
    }

    // Vertices: shell A (n), shell B (n), then four per rim quad.
    const total = 2 * n + rim.length * 4
    const outPos = new Float32Array(total * 3)
    const outNor = new Float32Array(total * 3)
    const outUv = uv ? new Float32Array(total * 2) : null
    for (let v = 0; v < n; v++) {
        const m = of[v]
        for (let k = 0; k < 3; k++) {
            outPos[v * 3 + k] = pos[v * 3 + k] + ofsA * vn[m * 3 + k]
            outPos[(n + v) * 3 + k] = pos[v * 3 + k] + ofsB * vn[m * 3 + k]
            const nk = inNor ? inNor[v * 3 + k] : vn[m * 3 + k]
            outNor[v * 3 + k] = nk
            outNor[(n + v) * 3 + k] = -nk // the reversed shell
        }
        if (outUv && uv) {
            outUv[v * 2] = outUv[(n + v) * 2] = uv[v * 2]
            outUv[v * 2 + 1] = outUv[(n + v) * 2 + 1] = uv[v * 2 + 1]
        }
    }

    const tris: number[] = []
    if (doShell) {
        for (let t = 0; t < triCount; t++) tris.push(index[t * 3], index[t * 3 + 1], index[t * 3 + 2]) // shell A
        for (let t = 0; t < triCount; t++) tris.push(n + index[t * 3], n + index[t * 3 + 2], n + index[t * 3 + 1]) // shell B reversed
    }
    const shellLen = tris.length
    // Rim quads (y, x, x', y') as Blender's (edge in the face's winding, copy vertices +n): outward with the shells.
    // Grouped by the material of the face each edge belongs to.
    const triMaterial = (t: number) => {
        for (const g of geometry.groups ?? []) if (t * 3 >= g.start && t * 3 < g.start + g.count) return g.materialIndex ?? 0
        return 0
    }
    const rimByMaterial = new Map<number, number[]>()
    rim.forEach(({x, y, tri}, r) => {
        const base = 2 * n + r * 4
        const corners = [y, x, n + x, n + y]
        corners.forEach((src, i) => {
            for (let k = 0; k < 3; k++) outPos[(base + i) * 3 + k] = outPos[src * 3 + k]
            if (outUv) { outUv[(base + i) * 2] = outUv[src * 2]; outUv[(base + i) * 2 + 1] = outUv[src * 2 + 1] }
        })
        // flat: the quad's normal
        const p = (i: number, k: number) => outPos[(base + i) * 3 + k]
        const ax = p(2, 0) - p(0, 0), ay = p(2, 1) - p(0, 1), az = p(2, 2) - p(0, 2)
        const bx = p(3, 0) - p(1, 0), by = p(3, 1) - p(1, 1), bz = p(3, 2) - p(1, 2)
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
        const l = Math.hypot(nx, ny, nz) || 1
        nx /= l; ny /= l; nz /= l
        for (let i = 0; i < 4; i++) { outNor[(base + i) * 3] = nx; outNor[(base + i) * 3 + 1] = ny; outNor[(base + i) * 3 + 2] = nz }
        const mat = triMaterial(tri)
        let list = rimByMaterial.get(mat)
        if (!list) rimByMaterial.set(mat, list = [])
        list.push(base, base + 1, base + 2, base, base + 2, base + 3)
    })
    const rimMaterials = [...rimByMaterial.keys()].sort((a, b) => a - b)
    for (const m of rimMaterials) tris.push(...rimByMaterial.get(m)!)

    const Ctor = total > 65535 ? Uint32Array : Uint16Array
    const out = new ctx.BufferGeometry()
    out.setAttribute('position', new ctx.BufferAttribute(outPos, 3))
    out.setAttribute('normal', new ctx.BufferAttribute(outNor, 3))
    if (outUv) out.setAttribute('uv', new ctx.BufferAttribute(outUv, 2))
    out.setIndex(new ctx.BufferAttribute(new Ctor(tris), 1))
    // Material groups (a multi-material mesh): each shell as the input, then the rim by material.
    if (geometry.groups && geometry.groups.length) {
        if (doShell) {
            for (const g of geometry.groups) out.addGroup(g.start, g.count, g.materialIndex) // shell A
            for (const g of geometry.groups) out.addGroup(index.length + g.start, g.count, g.materialIndex) // shell B
        }
        let start = shellLen
        for (const m of rimMaterials) {
            const len = rimByMaterial.get(m)!.length
            out.addGroup(start, len, m)
            start += len
        }
    }
    out.name = geometry.name
    return out
}
