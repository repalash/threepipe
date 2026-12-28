import {AttrDomain, AttrName, arrayGeometry, ArrayOptions, bmFromMesh, bmToMesh, MeshData, solidifyMeshData, SolidifyOptions, weldVerts} from '@threepipe/mesh-kernel'
import type {BMVert} from '@threepipe/mesh-kernel'
import {UV_MAP} from './meshStack'

/**
 * Mirror, Array and Solidify on a `MeshData` (Blender's space), as Blender's modifiers compute them. Array and
 * Solidify are the kernel's ports (`generate/array.ts`, `ops/solidifyMesh.ts`), checked against Blender 5.3's evaluated
 * meshes in the kernel's `tests/modifier-parity.test.ts`; Mirror is ported here from `mesh_mirror.cc`. Each returns a
 * new mesh. `warn` collects what a modifier's settings ask for and the port doesn't do, once per modifier.
 */
export type Warn = (message: string) => void

// ArrayModifierData (DNA_modifier_types.h): offset_type, fit_type, flags.
const MOD_ARR_OFF_CONST = 1 << 0, MOD_ARR_OFF_RELATIVE = 1 << 1, MOD_ARR_OFF_OBJ = 1 << 2
const MOD_ARR_FITLENGTH = 1, MOD_ARR_FITCURVE = 2
const MOD_ARR_MERGE = 1 << 0, MOD_ARR_MERGEFINAL = 1 << 1
// SolidifyModifierData.flag and mode.
const MOD_SOLIDIFY_RIM = 1 << 0, MOD_SOLIDIFY_EVEN = 1 << 1, MOD_SOLIDIFY_NORMAL_CALC = 1 << 2
const MOD_SOLIDIFY_FLIP = 1 << 5, MOD_SOLIDIFY_NOSHELL = 1 << 6, MOD_SOLIDIFY_OFFSET_ANGLE_CLAMP = 1 << 7
const MOD_SOLIDIFY_MODE_NONMANIFOLD = 1
// MirrorModifierData.flag.
export const MOD_MIR_MIRROR_U = 1 << 1, MOD_MIR_MIRROR_V = 1 << 2
export const MOD_MIR_AXIS_X = 1 << 3, MOD_MIR_AXIS_Y = 1 << 4, MOD_MIR_AXIS_Z = 1 << 5
export const MOD_MIR_NO_MERGE = 1 << 7
export const MOD_MIR_BISECT_AXIS_X = 1 << 8, MOD_MIR_BISECT_AXIS_Y = 1 << 9, MOD_MIR_BISECT_AXIS_Z = 1 << 10
export const MOD_MIR_MIRROR_UDIM = 1 << 14

/** The most copies an Array makes here (Blender has no limit short of ~2^31 vertices; 0.4.0 also stopped at 1000). */
export const MAX_ARRAY_COPIES = 1000

const vec = (v: any, n: number, d = 0): number[] => Array.from({length: n}, (_, i) => typeof v?.[i] === 'number' ? v[i] : d)
const nameOf = (s: any): string => typeof s === 'string' ? s : ''

/** The Array modifier (`MOD_array.cc`). Object offset, start/end caps and fit to curve are not supported (warned). */
export function arrayMesh(mesh: MeshData, amd: any, warn: Warn): MeshData {
    const offType = (amd.offset_type ?? MOD_ARR_OFF_RELATIVE) | 0
    const flags = (amd.flags ?? 0) | 0
    if (offType & MOD_ARR_OFF_OBJ && amd.offset_ob) warn('Array: object offset is not supported (ignored)')
    if (amd.start_cap || amd.end_cap) warn('Array: start and end caps are not supported (ignored)')
    let fitType: ArrayOptions['fitType'] = 'fixedCount'
    if (amd.fit_type === MOD_ARR_FITLENGTH) fitType = 'fitLength'
    else if (amd.fit_type === MOD_ARR_FITCURVE) warn('Array: fit to curve is not supported (the count is used)')
    const opts: ArrayOptions = {
        fitType,
        // a runaway count would not fit in memory: at most 1000 copies, also when Fit Length computes the count
        count: Math.max(1, Math.min(MAX_ARRAY_COPIES, (amd.count ?? 2) | 0)),
        maxCount: MAX_ARRAY_COPIES,
        length: typeof amd.length === 'number' ? amd.length : 0,
        useConstantOffset: !!(offType & MOD_ARR_OFF_CONST),
        constantOffset: vec(amd.offset, 3) as [number, number, number],
        useRelativeOffset: !!(offType & MOD_ARR_OFF_RELATIVE),
        relativeOffset: vec(amd.scale, 3, 1) as [number, number, number],
        useMerge: !!(flags & MOD_ARR_MERGE),
        useMergeFirstLast: !!(flags & MOD_ARR_MERGEFINAL),
        mergeThreshold: typeof amd.merge_dist === 'number' ? amd.merge_dist : 0.01,
        uvOffset: vec(amd.uv_offset, 2) as [number, number],
    }
    const bm = bmFromMesh(mesh)
    arrayGeometry(bm, {verts: [...bm.verts], edges: [...bm.edges], faces: [...bm.faces]}, opts)
    return bmToMesh(bm)
}

/**
 * The Solidify modifier's Simple mode (`MOD_solidify_extrude.cc`). Complex mode runs as Simple (warned), and a vertex
 * group's thickness factor is not applied (warned); creases and bevel weights are not carried.
 */
export function solidifyMesh(mesh: MeshData, smd: any, warn: Warn): MeshData {
    if (smd.mode === MOD_SOLIDIFY_MODE_NONMANIFOLD) warn('Solidify: Complex mode is not supported (Simple is used)')
    if (nameOf(smd.defgrp_name)) warn('Solidify: the vertex group is not supported (ignored)')
    const flag = (smd.flag ?? MOD_SOLIDIFY_RIM) | 0
    const opts: SolidifyOptions = {
        thickness: typeof smd.offset === 'number' ? smd.offset : 0.01,
        offset: typeof smd.offset_fac === 'number' ? smd.offset_fac : -1,
        offsetClamp: typeof smd.offset_clamp === 'number' ? smd.offset_clamp : 0,
        useAngleClamp: !!(flag & MOD_SOLIDIFY_OFFSET_ANGLE_CLAMP),
        useEvenOffset: !!(flag & MOD_SOLIDIFY_EVEN),
        useHighQualityNormals: !!(flag & MOD_SOLIDIFY_NORMAL_CALC),
        useRim: !!(flag & MOD_SOLIDIFY_RIM),
        useRimOnly: !!(flag & MOD_SOLIDIFY_RIM) && !!(flag & MOD_SOLIDIFY_NOSHELL),
        flipNormals: !!(flag & MOD_SOLIDIFY_FLIP),
        materialOffset: smd.mat_ofs | 0,
        materialOffsetRim: smd.mat_ofs_rim | 0,
    }
    // on the mesh's arrays, as the modifier runs (`solidifyMeshData`: Blender's layout, and no BMesh to build and convert)
    return solidifyMeshData(mesh, opts)
}

/**
 * The Mirror modifier (`MOD_mirror.cc` and `mesh_mirror.cc`, `BKE_mesh_mirror_apply_mirror_on_axis_for_modifier`):
 * per enabled axis (X, Y, Z, each on the previous result), the mesh and a copy reflected across the object's plane
 * through its origin, the copy's faces flipped (`mesh_flip_faces`: corner 0 stays, the rest reverse) and its UVs
 * flipped and offset. A vertex closer than the merge distance to its own reflection moves to the midpoint with it, and
 * the two merge (`geometry::mesh_merge_verts` without mixing: the kernel's weld with `mergeFlags: false`, which keeps
 * the surviving edges and faces as they are, and drops a face that lands on another). Bisect and a mirror object are
 * not supported (warned).
 */
export function mirrorMesh(mesh: MeshData, mmd: any, warn: Warn): MeshData {
    const flag = (mmd.flag ?? MOD_MIR_AXIS_X) | 0
    if (flag & (MOD_MIR_BISECT_AXIS_X | MOD_MIR_BISECT_AXIS_Y | MOD_MIR_BISECT_AXIS_Z)) warn('Mirror: bisect is not supported (ignored)')
    if (mmd.mirror_ob) warn('Mirror: a mirror object is not supported (the object\'s own origin is used)')
    // DNA_modifier_types.h: use_correct_order_on_merge, set for modifiers added since 3.0 (merge the copy into the
    // original); older ones merge the original into the copy
    const correctOrder = mmd.use_correct_order_on_merge === undefined ? true : !!mmd.use_correct_order_on_merge
    for (const [axis, bit] of [[0, MOD_MIR_AXIS_X], [1, MOD_MIR_AXIS_Y], [2, MOD_MIR_AXIS_Z]] as const) {
        if (flag & bit) mesh = mirrorAxis(mesh, axis, mmd, flag, correctOrder)
    }
    return mesh
}

function mirrorAxis(src: MeshData, axis: number, mmd: any, flag: number, correctOrder: boolean): MeshData {
    const V = src.vertsNum, F = src.facesNum, C = src.cornersNum, E = src.edgesNum
    const fo = src.faceOffsets, cv = src.cornerVerts

    // positions: the mesh, then its reflection
    const pos = new Float32Array(V * 6)
    pos.set(src.positions)
    pos.set(src.positions, V * 3)
    for (let i = 0; i < V; i++) pos[(V + i) * 3 + axis] = -pos[(V + i) * 3 + axis]

    // faces: the mesh, then the copy flipped as `mesh_flip_faces` flips (corner 0 stays, the rest reverse); `cornerOf`
    // is the source corner of each result corner, for the corner attributes
    const faces: number[][] = []
    const cornerOf = new Int32Array(C * 2)
    let c = 0
    for (let f = 0; f < F; f++) {
        const face: number[] = []
        for (let k = fo[f]; k < fo[f + 1]; k++) { face.push(cv[k]); cornerOf[c++] = k }
        faces.push(face)
    }
    for (let f = 0; f < F; f++) {
        const s = fo[f], n = fo[f + 1] - s
        const face: number[] = []
        for (let j = 0; j < n; j++) {
            const k = s + (j === 0 ? 0 : n - j)
            face.push(V + cv[k])
            cornerOf[c++] = k
        }
        faces.push(face)
    }

    const mat = src.attributes.get(AttrName.materialIndex)
    const out = MeshData.fromFaces({
        positions: pos, faces,
        materialIndices: mat ? Int32Array.from({length: F * 2}, (_, f) => mat.data[f % F]) : undefined,
    })
    out.materials = [...src.materials]

    // corner attributes: the UV map, the copy's flipped and offset (`mesh_mirror.cc`, the "handle uvs" block)
    const uv = src.attributes.get(UV_MAP)
    if (uv) {
        const dst = out.attributes.add({name: UV_MAP, domain: AttrDomain.Corner, type: 'float2'}).data as Float32Array
        for (let k = 0; k < C * 2; k++) { dst[k * 2] = uv.data[cornerOf[k] * 2]; dst[k * 2 + 1] = uv.data[cornerOf[k] * 2 + 1] }
        const doU = !!(flag & MOD_MIR_MIRROR_U), doV = !!(flag & MOD_MIR_MIRROR_V), udim = !!(flag & MOD_MIR_MIRROR_UDIM)
        const off = vec(mmd.uv_offset, 2), copyOff = vec(mmd.uv_offset_copy, 2)
        if (doU || doV || copyOff[0] || copyOff[1]) {
            const flip = (x: number, o: number) => udim ? Math.ceil(x) - (x % 1) + o : 1 - x + o // ceilf(x) - fmodf(x, 1)
            for (let k = C; k < C * 2; k++) {
                if (doU) dst[k * 2] = flip(dst[k * 2], off[0])
                if (doV) dst[k * 2 + 1] = flip(dst[k * 2 + 1], off[1])
                dst[k * 2] += copyOff[0]
                dst[k * 2 + 1] += copyOff[1]
            }
        }
    }
    // face attributes: flat shading
    const flat = src.attributes.get(AttrName.sharpFace)
    if (flat) {
        const dst = out.attributes.add({name: AttrName.sharpFace, domain: AttrDomain.Face, type: 'bool'}).data
        for (let f = 0; f < F * 2; f++) dst[f] = flat.data[f % F]
    }
    // edge attributes: the sharp edges and their copies (fromFaces derived the edges, so they are found by their ends)
    const sharp = src.attributes.get(AttrName.sharpEdge)
    if (sharp) {
        const index = new Map<string, number>()
        const ev = out.edgeVerts
        for (let e = 0; e < out.edgesNum; e++) {
            const a = ev[e * 2], b = ev[e * 2 + 1]
            index.set(a < b ? a + ',' + b : b + ',' + a, e)
        }
        const dst = out.attributes.add({name: AttrName.sharpEdge, domain: AttrDomain.Edge, type: 'bool'}).data
        const sev = src.edgeVerts
        for (let e = 0; e < E; e++) {
            if (!sharp.data[e]) continue
            for (const o of [0, V]) {
                const a = sev[e * 2] + o, b = sev[e * 2 + 1] + o
                const i = index.get(a < b ? a + ',' + b : b + ',' + a)
                if (i !== undefined) dst[i] = 1
            }
        }
    }

    if (flag & MOD_MIR_NO_MERGE) return out

    // the pairs within the merge distance move to their midpoint and merge
    const tol = typeof mmd.tolerance === 'number' ? mmd.tolerance : 0.001
    const p = out.positions
    const pairs: [number, number][] = []
    for (let i = 0; i < V; i++) {
        const a = i * 3, b = (V + i) * 3
        const dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2]
        if (dx * dx + dy * dy + dz * dz >= tol * tol) continue
        for (let k = 0; k < 3; k++) p[a + k] = p[b + k] = (p[a + k] + p[b + k]) / 2
        pairs.push(correctOrder ? [V + i, i] : [i, V + i]) // [merged, target]
    }
    if (!pairs.length) return out
    const bm = bmFromMesh(out)
    const verts: BMVert[] = [...bm.verts]
    const targetmap = new Map<BMVert, BMVert>()
    for (const [from, to] of pairs) targetmap.set(verts[from], verts[to])
    weldVerts(bm, targetmap, {mergeFlags: false})
    return bmToMesh(bm)
}
