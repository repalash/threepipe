import {Ctx} from './ctx'
import {getMeshVertices, setMeshVertices} from './meshVertices'

// ArrayModifierData.offset_type bits — DNA_modifier_types.h (ArrayModifierOffsetType).
const MOD_ARR_OFF_CONST = 1 << 0
const MOD_ARR_OFF_RELATIVE = 1 << 1
const MOD_ARR_OFF_OBJ = 1 << 2
// fit_type — ArrayModifierFitType.
const MOD_ARR_FITLENGTH = 1, MOD_ARR_FITCURVE = 2
// ArrayModifierData.flags — ArrayModifierFlag.
const MOD_ARR_MERGE = 1 << 0, MOD_ARR_MERGEFINAL = 1 << 1

function bboxSize(pos: Float32Array): [number, number, number] {
    let xn = Infinity, yn = Infinity, zn = Infinity, xx = -Infinity, yx = -Infinity, zx = -Infinity
    for (let i = 0; i < pos.length; i += 3) {
        const x = pos[i], y = pos[i + 1], z = pos[i + 2]
        if (x < xn) xn = x; if (x > xx) xx = x
        if (y < yn) yn = y; if (y > yx) yx = y
        if (z < zn) zn = z; if (z > zx) zx = z
    }
    return [xx - xn, yx - yn, zx - zn]
}

/**
 * Apply a Blender Array modifier to an indexed triangle BufferGeometry (already in three.js space), porting
 * `MOD_array.cc`: build the per-duplicate offset = (const offset) + (relative factor × bounding-box size),
 * then emit `count` copies, copy `c` translated by `c × offset`. `count` is fixed (FIXEDCOUNT) or computed
 * from `length / |offset|` (FITLENGTH). Object-offset (`MOD_ARR_OFF_OBJ`), fit-to-curve and caps are not
 * supported (warned). UVs shift by `uv_offset` per copy. Merge (and First Last) joins the mesh vertices of
 * neighbouring copies as Blender does, for the topology later modifiers see (Solidify, `meshVertices.ts`), and drops
 * the faces that merging makes duplicates; a merged vertex moves onto the one it merges into, its render vertices keeping
 * their normals. Returns a new geometry.
 */
export function arrayGeometry(geometry: any, amd: any, ctx: Ctx): any {
    if (!geometry.index || !geometry.attributes.position) return geometry
    const pos = geometry.attributes.position.array as Float32Array
    const uv = geometry.attributes.uv ? geometry.attributes.uv.array as Float32Array : null
    // the copies are translated: they keep the input's normals (split, smooth-by-angle or custom), which
    // computeVertexNormals on the seam-split vertices would crease
    const nor = geometry.attributes.normal ? geometry.attributes.normal.array as Float32Array : null
    const index = geometry.index.array as Uint32Array | Uint16Array

    const offType = (amd.offset_type ?? MOD_ARR_OFF_RELATIVE) | 0
    // three-space bbox → Blender axis sizes (three tx=bx, ty=bz, tz=-by ⇒ blender X/Y/Z = three X/Z/Y sizes).
    const [tsx, tsy, tsz] = bboxSize(pos)
    const bSize = [tsx, tsz, tsy]
    // Accumulate the offset in BLENDER space, then convert the vector to three (x, z, -y).
    const bo = [0, 0, 0]
    if (offType & MOD_ARR_OFF_CONST && amd.offset) for (let j = 0; j < 3; j++) bo[j] += amd.offset[j]
    if (offType & MOD_ARR_OFF_RELATIVE && amd.scale) for (let j = 0; j < 3; j++) bo[j] += amd.scale[j] * bSize[j]
    if (offType & MOD_ARR_OFF_OBJ) console.warn('BlendLoader - Array object-offset (rotation/scale per copy) is unsupported; using translation only')
    const off = [bo[0], bo[2], -bo[1]]

    let count = amd.count ?? 2
    if (amd.fit_type === MOD_ARR_FITLENGTH) {
        const len = Math.hypot(off[0], off[1], off[2])
        count = len > 1e-6 ? Math.floor((amd.length || 0) / len) + 1 : 1
    } else if (amd.fit_type === MOD_ARR_FITCURVE) {
        console.warn('BlendLoader - Array fit-to-curve is unsupported; using the fixed count')
    }
    count = Math.max(1, Math.min(1000, count | 0)) // cap runaway counts
    if (count <= 1) return geometry

    const n = pos.length / 3
    const uOff = amd.uv_offset?.[0] || 0, vOff = amd.uv_offset?.[1] || 0
    const outPos = new Float32Array(n * 3 * count)
    const outUv = uv ? new Float32Array(n * 2 * count) : null
    const outNor = nor ? new Float32Array(n * 3 * count) : null
    for (let c = 0; c < count; c++) {
        const vb = c * n
        if (outNor && nor) outNor.set(nor, vb * 3)
        for (let v = 0; v < n; v++) {
            outPos[(vb + v) * 3] = pos[v * 3] + c * off[0]
            outPos[(vb + v) * 3 + 1] = pos[v * 3 + 1] + c * off[1]
            outPos[(vb + v) * 3 + 2] = pos[v * 3 + 2] + c * off[2]
            if (outUv && uv) { outUv[(vb + v) * 2] = uv[v * 2] + c * uOff; outUv[(vb + v) * 2 + 1] = uv[v * 2 + 1] + c * vOff }
        }
    }
    const Ctor = n * count > 65535 ? Uint32Array : Uint16Array
    const outIdx = new Ctor(index.length * count)
    for (let c = 0; c < count; c++) {
        const ib = c * index.length, vb = c * n
        for (let k = 0; k < index.length; k++) outIdx[ib + k] = index[k] + vb
    }

    // Mesh vertices: copy c of mesh vertex m is c × count + m, joined to its double with Merge.
    const ids = getMeshVertices(geometry, ctx)
    const flags = (amd.flags ?? 0) | 0
    const doubles = flags & MOD_ARR_MERGE ? mergeDoubles(pos, ids, count, off, amd.merge_dist ?? 0.01, !!(flags & MOD_ARR_MERGEFINAL)) : null
    const outOf = new Int32Array(n * count)
    // Mesh vertices the merge touches (`find_affected_verts`): those merged into another, and those they merge into.
    const affected = new Uint8Array(doubles ? ids.count * count : 0)
    if (doubles) for (let g = 0; g < doubles.length; g++) if (doubles[g] !== g) affected[g] = affected[doubles[g]] = 1
    for (let c = 0; c < count; c++) for (let v = 0; v < n; v++) {
        const g = c * ids.count + ids.of[v]
        outOf[c * n + v] = doubles ? doubles[g] : g
    }
    // A merged vertex moves onto the one it merges into (mesh_merge_verts keeps the target), closing the gap up to
    // merge_dist between the copies.
    if (doubles) {
        const at = new Map<number, number>() // mesh vertex -> a render vertex of it that didn't move
        for (let r = 0; r < n * count; r++) {
            const g = Math.floor(r / n) * ids.count + ids.of[r % n]
            if (doubles[g] === g && !at.has(g)) at.set(g, r)
        }
        for (let r = 0; r < n * count; r++) {
            const g = Math.floor(r / n) * ids.count + ids.of[r % n]
            const t = doubles[g] === g ? undefined : at.get(doubles[g])
            if (t !== undefined) for (let k = 0; k < 3; k++) outPos[r * 3 + k] = outPos[t * 3 + k]
        }
    }
    // Index ranges of the output's material groups: each input group once per copy.
    let ranges: {start: number, count: number, materialIndex?: number}[] | null = geometry.groups && geometry.groups.length ? [] : null
    if (ranges) for (let c = 0; c < count; c++)
        for (const g of geometry.groups) ranges.push({start: g.start + c * index.length, count: g.count, materialIndex: g.materialIndex})
    let finalIdx: Uint16Array | Uint32Array = outIdx
    if (doubles) {
        const kept = keptTriangles(outIdx, outOf, affected)
        if (kept) {
            const all = ranges ?? [{start: 0, count: outIdx.length}]
            const idx: number[] = [], next: typeof all = []
            for (const r of all) {
                const start = idx.length
                for (let k = r.start; k < r.start + r.count; k += 3) if (kept[k / 3]) idx.push(outIdx[k], outIdx[k + 1], outIdx[k + 2])
                next.push({...r, start, count: idx.length - start})
            }
            finalIdx = new Ctor(idx)
            if (ranges) ranges = next
        }
    }

    const out = new ctx.BufferGeometry()
    out.setAttribute('position', new ctx.BufferAttribute(outPos, 3))
    if (outNor) out.setAttribute('normal', new ctx.BufferAttribute(outNor, 3))
    if (outUv) out.setAttribute('uv', new ctx.BufferAttribute(outUv, 2))
    out.setIndex(new ctx.BufferAttribute(finalIdx, 1))
    if (ranges) for (const r of ranges) out.addGroup(r.start, r.count, r.materialIndex)
    // a copy has the shading of its original
    const flat = ids.flat ? new Uint8Array(n * count) : undefined
    if (flat && ids.flat) for (let c = 0; c < count; c++) flat.set(ids.flat, c * n)
    setMeshVertices(out, {of: outOf, count: ids.count * count, flat}, ctx)
    if (!outNor) out.computeVertexNormals()
    out.name = geometry.name
    return out
}

/**
 * Array's Merge, ported from `MOD_array.cc` (`dm_mvert_map_doubles` and the "Handle merging" step): each mesh vertex
 * of copy c joins the nearest vertex of copy c - 1 within `dist` (following that vertex's own join while it stays
 * within `dist`); with First Last, the first copy's free vertices join the last copy's. Returns, per mesh vertex of
 * the result (c × count + m), the vertex it is merged into (itself when not merged).
 */
function mergeDoubles(pos: Float32Array, ids: {of: Int32Array, count: number}, copies: number, off: number[], dist: number, final: boolean): Int32Array {
    const mc = ids.count
    const base = new Float64Array(mc * 3), has = new Uint8Array(mc)
    for (let v = 0; v < ids.of.length; v++) {
        const m = ids.of[v]
        if (has[m]) continue
        has[m] = 1
        base[m * 3] = pos[v * 3]; base[m * 3 + 1] = pos[v * 3 + 1]; base[m * 3 + 2] = pos[v * 3 + 2]
    }
    const at = (g: number, k: number) => base[(g % mc) * 3 + k] + Math.floor(g / mc) * off[k]
    const d2 = (a: number, b: number) => (at(a, 0) - at(b, 0)) ** 2 + (at(a, 1) - at(b, 1)) ** 2 + (at(a, 2) - at(b, 2)) ** 2
    const map = new Int32Array(mc * copies).fill(-1)
    const limit = dist * dist
    const cell = Math.max(dist, 1e-6)
    const key = (x: number, y: number, z: number) => x + ',' + y + ',' + z
    const mapDoubles = (target: number, source: number) => {
        const grid = new Map<string, number[]>()
        for (let m = 0; m < mc; m++) {
            if (!has[m]) continue
            const g = target * mc + m
            const k = key(Math.floor(at(g, 0) / cell), Math.floor(at(g, 1) / cell), Math.floor(at(g, 2) / cell))
            let list = grid.get(k)
            if (!list) grid.set(k, list = [])
            list.push(g)
        }
        for (let m = 0; m < mc; m++) {
            const s = source * mc + m
            if (!has[m] || map[s] !== -1) continue // already joined (an earlier pass)
            const cx = Math.floor(at(s, 0) / cell), cy = Math.floor(at(s, 1) / cell), cz = Math.floor(at(s, 2) / cell)
            let best = -1, bestD = limit
            for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (let z = cz - 1; z <= cz + 1; z++) {
                for (const t of grid.get(key(x, y, z)) ?? []) {
                    const d = d2(s, t)
                    if (d > bestD) continue
                    bestD = d
                    best = t
                    // a target joined elsewhere: follow it only while the end stays within dist
                    for (let i = 0; best !== -1 && map[best] !== -1 && map[best] !== best && i < copies + 1; i++)
                        best = d2(s, map[best]) <= limit ? map[best] : -1
                }
            }
            map[s] = best
        }
    }
    for (let c = 1; c < copies; c++) mapDoubles(c - 1, c)
    if (final && copies > 1) mapDoubles(copies - 1, 0)
    // Follow the chains (First Last makes some) to their ends.
    const out = new Int32Array(mc * copies)
    for (let g = 0; g < out.length; g++) {
        let t = g
        for (let i = 0; map[t] !== -1 && map[t] !== t && i < copies + 1; i++) t = map[t]
        out[g] = t
    }
    return out
}

/**
 * After a merge, the triangles that duplicate an earlier one (the same mesh vertices in a cycle, either winding), as
 * `mesh_merge_verts` drops duplicate faces (`bke::find_duplicate_faces`), the lowest index kept. Only triangles with an
 * affected mesh vertex are checked, the faces the merge touches. Returns a keep flag per triangle, or null when all stay.
 */
function keptTriangles(index: ArrayLike<number>, of: Int32Array, affected: Uint8Array): Uint8Array | null {
    const tris = index.length / 3
    const keep = new Uint8Array(tris).fill(1)
    const seen = new Set<string>()
    let dropped = 0
    for (let t = 0; t < tris; t++) {
        const a = index[t * 3], b = index[t * 3 + 1], c = index[t * 3 + 2]
        const v = [of[a], of[b], of[c]]
        if (!affected[v[0]] && !affected[v[1]] && !affected[v[2]]) continue
        v.sort((x, y) => x - y)
        const key = v.join(',') // a triangle's three vertices are the same cycle in one winding or the other
        if (seen.has(key)) { keep[t] = 0; dropped++ } else seen.add(key)
    }
    return dropped ? keep : null
}
