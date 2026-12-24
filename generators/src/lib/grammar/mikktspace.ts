// Ported from bevy_mikktspace 1.0.0 (Zlib AND (MIT OR Apache-2.0); LICENSE-bevy_mikktspace): src/lib.rs (the
// `Geometry` interface, `TangentSpace`, `generate_tangents`), src/math.rs (`Vec3`, `not_zero`), src/mikktspace.rs (all
// of it), and the modules its default features compile: mikktspace/face_vertex.rs, raw_tangent_space.rs,
// quick_sort_legacy.rs (the C implementation's edge sort, faults included) and weld_vertices_legacy.rs. Then bevy_mesh
// 0.20.1 src/mikktspace.rs (`generate_tangents_for_mesh`: an indexed triangle list, and the handedness flip).
//
// This is a Rust reimplementation of https://github.com/mmikk/MikkTSpace, altered here into TypeScript:
//
// > Copyright (C) 2011 by Morten S. Mikkelsen
// >
// > This software is provided 'as-is', without any express or implied
// > warranty.  In no event will the authors be held liable for any damages
// > arising from the use of this software.
// >
// > Permission is granted to anyone to use this software for any purpose,
// > including commercial applications, and to alter it and redistribute it
// > freely, subject to the following restrictions:
// >
// > 1. The origin of this software must not be misrepresented; you must not
// >    claim that you wrote the original software. If you use this software
// >    in a product, an acknowledgment in the product documentation would be
// >    appreciated but is not required.
// > 2. Altered source versions must be plainly marked as such, and must not be
// >    misrepresented as being the original software.
// > 3. This notice may not be removed or altered from any source distribution.
//
// All arithmetic is f32, as in Rust: every operation is rounded with `Math.fround` (exact for + − × ÷ √ of f32
// values, as a double holds the exact result before the one rounding). `acos` goes through f64, as `StdOps::acos`.

import {libm} from './math.js'

const f = Math.fround

/** An f32 vector (mikktspace's `Vec3`). */
type V3 = [number, number, number]

/** f32::MIN_POSITIVE */
const F32_MIN_POSITIVE = 1.1754943508222875e-38

/** `fabsf(x) > f32::MIN_POSITIVE` */
function notZero(x: number): boolean {
    return Math.abs(x) > F32_MIN_POSITIVE
}

function add(a: V3, b: V3): V3 {
    return [f(a[0] + b[0]), f(a[1] + b[1]), f(a[2] + b[2])]
}

function sub(a: V3, b: V3): V3 {
    return [f(a[0] - b[0]), f(a[1] - b[1]), f(a[2] - b[2])]
}

/** `s * v` (`rhs * self.x` …) */
function scale(s: number, v: V3): V3 {
    return [f(s * v[0]), f(s * v[1]), f(s * v[2])]
}

function dot(a: V3, b: V3): number {
    return f(f(f(a[0] * b[0]) + f(a[1] * b[1])) + f(a[2] * b[2]))
}

function length(v: V3): number {
    return f(Math.sqrt(dot(v, v)))
}

/** `normalized_or_zero`: `v * length().recip()` unless every component is (almost) zero */
function normalizedOrZero(v: V3): V3 {
    if (notZero(v[0]) || notZero(v[1]) || notZero(v[2])) return scale(f(1 / length(v)), v)
    return v
}

function v3Eq(a: V3, b: V3): boolean {
    return a[0] === b[0] && a[1] === b[1] && a[2] === b[2]
}

/** `(x as f64).acos() as f32` */
function acos(x: number): number {
    return f(libm.acos(x))
}

/** A mesh as mikktspace reads it (`Geometry`): faces of 3 or 4 vertices; others are skipped. */
export interface MikkGeometry {
    numFaces(): number
    numVerticesOfFace(face: number): number
    position(face: number, vert: number): V3
    normal(face: number, vert: number): V3
    texCoord(face: number, vert: number): [number, number]
    setTangent(tangentSpace: TangentSpace | undefined, face: number, vert: number): void
}

/** The tangent space of a vertex (lib.rs `TangentSpace`). */
export interface TangentSpace {
    tangent: V3
    biTangent: V3
    magS: number
    magT: number
    isOrientationPreserving: boolean
}

/** `TangentSpace::default()`: what a vertex without a computed space gets */
export function tangentSpaceDefault(): TangentSpace {
    return {tangent: [1, 0, 0], biTangent: [0, 1, 0], magS: 1, magT: 1, isOrientationPreserving: false}
}

/** `tangent_encoded`: the tangent and the bitangent's sign (1 when orientation preserving, else −1) */
export function tangentEncoded(ts: TangentSpace): [number, number, number, number] {
    return [ts.tangent[0], ts.tangent[1], ts.tangent[2], ts.isOrientationPreserving ? 1 : -1]
}

// ── raw_tangent_space.rs ─────────────────────────────────────────────────────

interface RawTangentSpace {
    s: V3
    t: V3
    sMagnitude: number
    tMagnitude: number
}

const RAW_ZERO = (): RawTangentSpace => ({s: [0, 0, 0], t: [0, 0, 0], sMagnitude: 0, tMagnitude: 0})

function rawEq(a: RawTangentSpace, b: RawTangentSpace): boolean {
    return v3Eq(a.s, b.s) && v3Eq(a.t, b.t) && a.sMagnitude === b.sMagnitude && a.tMagnitude === b.tMagnitude
}

/** `combine`: equal spaces stay (averaging equal ones would drift a little and split later) */
function combine(a: RawTangentSpace, b: RawTangentSpace): RawTangentSpace {
    if (rawEq(a, b)) return a
    return {
        sMagnitude: f(0.5 * f(a.sMagnitude + b.sMagnitude)),
        tMagnitude: f(0.5 * f(a.tMagnitude + b.tMagnitude)),
        s: normalizedOrZero(add(a.s, b.s)),
        t: normalizedOrZero(add(a.t, b.t)),
    }
}

// ── face_vertex.rs: a face's vertex as `face << 2 | vertex` ──────────────────

function faceVertex(face: number, vertex: number): number {
    return face * 4 + (vertex & 3)
}

function fvFace(v: number): number {
    return Math.floor(v / 4)
}

function fvVertex(v: number): number {
    return v % 4
}

// ── mikktspace.rs ────────────────────────────────────────────────────────────

interface TS {
    value: RawTangentSpace
    isCombined: boolean
    orientationPreserving: boolean
}

interface TriangleInfo {
    faceNeighbors: [number | undefined, number | undefined, number | undefined]
    assignedGroup: [number | undefined, number | undefined, number | undefined]
    tangent: RawTangentSpace
    originalFaceIndex: number
    tangentSpacesOffset: number
    missingVertex: number | undefined
    isDegenerate: boolean
    quadWithOneDegenerateTriangle: boolean
    groupWithAny: boolean
    orientationPreserving: boolean
}

function vertexIndices(info: TriangleInfo): [number, number, number] {
    switch (info.missingVertex) {
    case undefined:
    case 3: return [0, 1, 2]
    case 0: return [1, 2, 3]
    case 1: return [0, 2, 3]
    case 2: return [0, 1, 3]
    default: throw new Error('internal error: entered unreachable code')
    }
}

interface Group {
    id: number
    faceIndices: number[]
    vertexRepresentative: number
    orientationPreserving: boolean
}

/** `generate_tangents` (the threshold −1, `generate_tangents_with_threshold`'s default) */
export function generateTangents(context: MikkGeometry): void {
    generateTangentsWithThreshold(context, -1)
}

/** `generate_tangents_with_threshold` → `generate_tangent_space_and_write` */
export function generateTangentsWithThreshold(context: MikkGeometry, linearThreshold: number): void {
    const facesTotal = context.numFaces()
    const tangentSpaces = generateTangentSpace(context, f(linearThreshold), facesTotal)
    let next = 0
    for (let fi = 0; fi < facesTotal; fi++) {
        const vertices = context.numVerticesOfFace(fi)
        if (vertices === 3 || vertices === 4) {
            for (let v = 0; v < vertices; v++) {
                // `tangent_spaces_iter.next().unwrap()`
                if (next >= tangentSpaces.length) throw new Error('called `Option::unwrap()` on a `None` value')
                const ts = tangentSpaces[next++]
                context.setTangent(ts && {
                    tangent: [ts.value.s[0], ts.value.s[1], ts.value.s[2]],
                    biTangent: [ts.value.t[0], ts.value.t[1], ts.value.t[2]],
                    magS: ts.value.sMagnitude,
                    magT: ts.value.tMagnitude,
                    isOrientationPreserving: ts.orientationPreserving,
                }, fi, v)
            }
        }
    }
}

function generateTangentSpace(context: MikkGeometry, linearThreshold: number, facesTotal: number): (TS | undefined)[] {
    const triangleInfoList = generateTriangleInfoList(context, facesTotal)
    // partition by degeneracy (a stable sort by (is_degenerate, tangent_spaces_offset))
    triangleInfoList.sort((a, b) => (Number(a.isDegenerate) - Number(b.isDegenerate)) || (a.tangentSpacesOffset - b.tangentSpacesOffset))
    let partition = triangleInfoList.findIndex(t => t.isDegenerate)
    if (partition < 0) partition = triangleInfoList.length
    const good = triangleInfoList.slice(0, partition)
    const degenerate = triangleInfoList.slice(partition)
    const triangleVertexList: number[] = []
    for (const info of good.concat(degenerate)) for (const t of vertexIndices(info)) triangleVertexList.push(faceVertex(info.originalFaceIndex, t))
    weldVertices(context, triangleVertexList)
    return generateTangentSpaces(good, degenerate, triangleVertexList, linearThreshold, context)
}

const positionOf = (c: MikkGeometry, v: number): V3 => c.position(fvFace(v), fvVertex(v))
const normalOf = (c: MikkGeometry, v: number): V3 => c.normal(fvFace(v), fvVertex(v))
const texOf = (c: MikkGeometry, v: number): [number, number] => c.texCoord(fvFace(v), fvVertex(v))

function newInfo(fi: number, tangentSpacesOffset: number): TriangleInfo {
    return {
        faceNeighbors: [undefined, undefined, undefined], assignedGroup: [undefined, undefined, undefined], tangent: RAW_ZERO(),
        originalFaceIndex: fi, tangentSpacesOffset, missingVertex: undefined, isDegenerate: false,
        quadWithOneDegenerateTriangle: false, groupWithAny: false, orientationPreserving: false,
    }
}

function generateTriangleInfoList(context: MikkGeometry, facesTotal: number): TriangleInfo[] {
    const out: TriangleInfo[] = []
    let offset = 0
    for (let fi = 0; fi < facesTotal; fi++) {
        const verts = context.numVerticesOfFace(fi)
        if (verts !== 3 && verts !== 4) continue
        const tangentSpacesOffset = offset
        offset += verts
        let chunk: TriangleInfo[]
        if (verts === 3) chunk = [newInfo(fi, tangentSpacesOffset)]
        else {
            const a = newInfo(fi, tangentSpacesOffset), b = newInfo(fi, tangentSpacesOffset)
            // split along the shortest diagonal (in texture space; then in position space)
            const tx = [0, 1, 2, 3].map(i => context.texCoord(fi, i))
            const d = [[2, 0], [3, 1]].map(([p, q]) => [f(tx[p][0] - tx[q][0]), f(tx[p][1] - tx[q][1])])
            const l = d.map(dd => f(f(dd[0] * dd[0]) + f(dd[1] * dd[1])))
            let diagonal02: boolean
            if (l[0] < l[1]) diagonal02 = true
            else if (l[0] > l[1]) diagonal02 = false
            else {
                const p = [0, 1, 2, 3].map(i => context.position(fi, i))
                const dl = [[2, 0], [3, 1]].map(([x, y]) => {
                    const v = sub(p[x], p[y])
                    return dot(v, v)
                })
                diagonal02 = dl[1] >= dl[0]
            }
            if (diagonal02) {
                a.missingVertex = 3
                b.missingVertex = 1
            } else {
                a.missingVertex = 2
                b.missingVertex = 0
            }
            chunk = [a, b]
        }
        // degenerate: two coincident vertices
        for (const face of chunk) {
            const p = vertexIndices(face).map(i => context.position(face.originalFaceIndex, i))
            if (v3Eq(p[0], p[1]) || v3Eq(p[1], p[2]) || v3Eq(p[2], p[0])) face.isDegenerate = true
        }
        if (chunk.length === 2 && (chunk[0].isDegenerate !== chunk[1].isDegenerate)) {
            chunk[0].quadWithOneDegenerateTriangle = true
            chunk[1].quadWithOneDegenerateTriangle = true
        }
        // the first-order tangent
        for (const info of chunk) {
            if (info.isDegenerate) continue
            const vi = vertexIndices(info)
            const v = vi.map(i => context.position(info.originalFaceIndex, i))
            const tx = vi.map(i => context.texCoord(info.originalFaceIndex, i))
            const dTx = [1, 2].map(t => [f(tx[t][0] - tx[0][0]), f(tx[t][1] - tx[0][1])])
            const dV = [1, 2].map(i => sub(v[i], v[0]))
            const signedAreaDouble = f(f(dTx[0][0] * dTx[1][1]) - f(dTx[0][1] * dTx[1][0]))
            const areaDouble = Math.abs(signedAreaDouble)
            const s = sub(scale(dTx[1][1], dV[0]), scale(dTx[0][1], dV[1])) // eq 18
            const t = add(scale(-dTx[1][0], dV[0]), scale(dTx[0][0], dV[1])) // eq 19
            // assumed bad
            info.groupWithAny = true
            if (signedAreaDouble > 0) info.orientationPreserving = true
            if (!notZero(areaDouble)) continue
            const sign = info.orientationPreserving ? 1 : -1
            info.tangent = {
                s: scale(sign, normalizedOrZero(s)),
                t: scale(sign, normalizedOrZero(t)),
                sMagnitude: f(length(s) / areaDouble),
                tMagnitude: f(length(t) / areaDouble),
            }
            if (notZero(info.tangent.sMagnitude) && notZero(info.tangent.tMagnitude)) info.groupWithAny = false
        }
        // force otherwise healthy quads to one orientation
        if (chunk.length === 2) {
            let [a, b] = chunk
            if (!a.isDegenerate && !b.isDegenerate && a.orientationPreserving !== b.orientationPreserving) {
                const areaA = calculateTextureArea(context, a)
                const areaB = calculateTextureArea(context, b)
                if (!(b.groupWithAny || areaA >= areaB)) [a, b] = [b, a]
                b.orientationPreserving = a.orientationPreserving
            }
        }
        out.push(...chunk)
    }
    return out
}

/** The texture area times 2 */
function calculateTextureArea(context: MikkGeometry, info: TriangleInfo): number {
    const tx = vertexIndices(info).map(i => context.texCoord(info.originalFaceIndex, i))
    const dTx = [1, 2].map(t => [f(tx[t][0] - tx[0][0]), f(tx[t][1] - tx[0][1])])
    return Math.abs(f(f(dTx[0][0] * dTx[1][1]) - f(dTx[0][1] * dTx[1][0])))
}

/** Groups by connectivity, following the four rules */
function build4RuleGroups(infos: TriangleInfo[], allVertices: number[]): Group[] {
    const vertices = allVertices.slice(0, infos.length * 3)
    let ids = 0
    const groups: Group[] = []
    for (let fi = 0; fi < infos.length; fi++) {
        for (let i = 0; i < 3; i++) {
            const info = infos[fi]
            if (info.groupWithAny || info.assignedGroup[i] !== undefined) continue
            const group: Group = {id: ids++, vertexRepresentative: vertices[fi * 3 + i], orientationPreserving: info.orientationPreserving, faceIndices: [fi]}
            info.assignedGroup[i] = group.id
            const neighbors = [2, 0].map(t => (i + t) % 3).map(n => info.faceNeighbors[n])
            for (const neighbor of neighbors) if (neighbor !== undefined) assignToGroupRecursive(vertices, infos, neighbor, group)
            groups.push(group)
        }
    }
    return groups
}

function assignToGroupRecursive(vertices: number[], infos: TriangleInfo[], triangleIndex: number, group: Group): boolean {
    const info = infos[triangleIndex]
    const chunk = vertices.slice(triangleIndex * 3, triangleIndex * 3 + 3)
    const i = chunk.indexOf(group.vertexRepresentative)
    if (i < 0) throw new Error('called `Option::unwrap()` on a `None` value')
    const assigned = info.assignedGroup[i]
    if (assigned !== undefined) return assigned === group.id
    if (info.groupWithAny && info.assignedGroup[0] === undefined && info.assignedGroup[1] === undefined && info.assignedGroup[2] === undefined) {
        // the first group to take a group-with-anything triangle sets its orientation (the one order dependency)
        info.orientationPreserving = false
        if (group.orientationPreserving) info.orientationPreserving = true
    }
    if (info.orientationPreserving !== group.orientationPreserving) return false
    group.faceIndices.push(triangleIndex)
    info.assignedGroup[i] = group.id
    const neighbors = [2, 0].map(t => (i + t) % 3).map(n => info.faceNeighbors[n])
    for (const neighbor of neighbors) if (neighbor !== undefined) assignToGroupRecursive(vertices, infos, neighbor, group)
    return true
}

/** `v − (n·v) n`, normalized or zero */
function project(n: V3, v: V3): V3 {
    return normalizedOrZero(sub(v, scale(dot(n, v), n)))
}

function generateTangentSpaces(infos: TriangleInfo[], degenerate: TriangleInfo[], vertices: number[], linearThreshold: number,
    context: MikkGeometry): (TS | undefined)[] {
    // the number of tangent spaces: from the last triangle with the largest offset (`max_by_key` keeps the last)
    let lastMax: TriangleInfo | undefined
    for (const info of [infos[infos.length - 1], degenerate[degenerate.length - 1]]) {
        if (info && (!lastMax || info.tangentSpacesOffset >= lastMax.tangentSpacesOffset)) lastMax = info
    }
    const total = lastMax ? lastMax.tangentSpacesOffset + context.numVerticesOfFace(lastMax.originalFaceIndex) : 0
    buildNeighbors(infos, vertices)
    const groups = build4RuleGroups(infos, vertices)
    const tangentSpaces: (TS | undefined)[] = new Array(total).fill(undefined)
    if (groups.length === 0) return tangentSpaces
    const subGroupTangentSpaces: RawTangentSpace[] = []
    const unifiedSubGroups: number[][] = []
    for (let g = 0; g < groups.length; g++) {
        const group = groups[g]
        for (const fi of group.faceIndices) {
            const a = infos[fi]
            const index = a.assignedGroup.findIndex(x => x === g)
            if (index < 0) throw new Error('called `Option::unwrap()` on a `None` value')
            const vertexIndex = vertices[fi * 3 + index]
            // normalized already
            const n = normalOf(context, vertexIndex)
            const sA = project(n, a.tangent.s)
            const tA = project(n, a.tangent.t)
            const tmpGroup = group.faceIndices.filter(t => {
                const b = infos[t]
                const sB = project(n, b.tangent.s)
                const tB = project(n, b.tangent.t)
                const meets = dot(sA, sB) > linearThreshold && dot(tA, tB) > linearThreshold
                const any = a.groupWithAny || b.groupWithAny
                const sameFace = a.originalFaceIndex === b.originalFaceIndex
                return any || sameFace || meets
            })
            tmpGroup.sort((x, y) => x - y)
            let l = unifiedSubGroups.findIndex(u => u.length === tmpGroup.length && u.every((x, k) => x === tmpGroup[k]))
            if (l < 0) {
                l = subGroupTangentSpaces.length
                subGroupTangentSpaces.push(evaluateTangentSpace(tmpGroup, vertices, infos, context, group.vertexRepresentative))
                unifiedSubGroups.push(tmpGroup)
            }
            const out = a.tangentSpacesOffset + vertexIndices(a)[index]
            const existing = tangentSpaces[out]
            if (existing) {
                tangentSpaces[out] = {value: combine(existing.value, subGroupTangentSpaces[l]), isCombined: true, orientationPreserving: group.orientationPreserving}
            } else {
                tangentSpaces[out] = {value: subGroupTangentSpaces[l], isCombined: false, orientationPreserving: group.orientationPreserving}
            }
        }
        subGroupTangentSpaces.length = 0
        unifiedSubGroups.length = 0
    }
    generateTangentSpacesForDegenerateTriangles(tangentSpaces, infos, degenerate, vertices)
    generateTangentSpacesForPartiallyDegenerateQuads(tangentSpaces, infos, context)
    return tangentSpaces
}

function evaluateTangentSpace(faceIndices: number[], vertices: number[], infos: TriangleInfo[], context: MikkGeometry,
    vertexRepresentative: number): RawTangentSpace {
    let angleSum = 0
    const res = RAW_ZERO()
    for (const fi of faceIndices) {
        const verts = vertices.slice(3 * fi, 3 * fi + 3)
        const info = infos[fi]
        // only valid triangles get to add their contribution
        if (info.groupWithAny) continue
        const i = verts.indexOf(vertexRepresentative)
        if (i < 0) throw new Error('called `Option::unwrap()` on a `None` value')
        const n = normalOf(context, verts[i])
        const p = [1, 0, 2].map(j => (i + j) % 3).map(k => positionOf(context, verts[k]))
        const v = [sub(p[0], p[1]), sub(p[2], p[1])].map(e => project(n, e))
        // weight by the angle between the two edges
        const cos = clampF32(dot(v[0], v[1]), -1, 1)
        const angle = acos(cos)
        const t = [info.tangent.s, info.tangent.t].map(x => project(n, x)).map(x => scale(angle, x))
        const tMag = [info.tangent.sMagnitude, info.tangent.tMagnitude].map(x => f(angle * x))
        res.s = add(res.s, t[0])
        res.t = add(res.t, t[1])
        res.sMagnitude = f(res.sMagnitude + tMag[0])
        res.tMagnitude = f(res.tMagnitude + tMag[1])
        angleSum = f(angleSum + angle)
    }
    res.s = normalizedOrZero(res.s)
    res.t = normalizedOrZero(res.t)
    if (angleSum > 0) {
        res.sMagnitude = f(res.sMagnitude / angleSum)
        res.tMagnitude = f(res.tMagnitude / angleSum)
    }
    return res
}

/** `f32::clamp` (NaN stays NaN) */
function clampF32(x: number, lo: number, hi: number): number {
    if (x < lo) x = lo
    if (x > hi) x = hi
    return x
}

interface Edge {
    i0: number
    i1: number
    f: number
}

function edgeCmp(a: Edge, b: Edge): number {
    return (a.i0 - b.i0) || (a.i1 - b.i1) || (a.f - b.f)
}

/** Fills `face_neighbors` from matching edges */
function buildNeighbors(triangles: TriangleInfo[], allVertices: number[]): void {
    const vertices = allVertices.slice(0, triangles.length * 3)
    const edges: Edge[] = []
    for (let fi = 0; fi < triangles.length; fi++) {
        const c = vertices.slice(fi * 3, fi * 3 + 3)
        for (let k = 0; k < 3; k++) {
            const a = c[k], b = c[(k + 1) % 3]
            edges.push({i0: Math.min(a, b), i1: Math.max(a, b), f: fi})
        }
    }
    // by i0, i1, then f (the costly one)
    quickSortEdges(edges)
    for (let index = 0; index < edges.length; index++) {
        const a = edges[index]
        const ea = getEdge(vertices.slice(a.f * 3, a.f * 3 + 3), a.i0, a.i1)
        if (!ea) throw new Error('called `Option::unwrap()` on a `None` value')
        const [nA, [i0A, i1A]] = ea
        if (triangles[a.f].faceNeighbors[nA] !== undefined) continue
        let found: [Edge, number] | undefined
        for (let k = index + 1; k < edges.length; k++) {
            const b = edges[k]
            if (!(a.i0 === b.i0 && a.i1 === b.i1)) break
            const eb = getEdge(vertices.slice(b.f * 3, b.f * 3 + 3), b.i0, b.i1)
            if (!eb) throw new Error('called `Option::unwrap()` on a `None` value')
            // flip i0_B and i1_B
            const [nB, [i1B, i0B]] = eb
            const unassignedB = triangles[b.f].faceNeighbors[nB] === undefined
            if (i0A === i0B && i1A === i1B && unassignedB) {
                found = [b, nB]
                break
            }
        }
        if (!found) continue
        const [b, nB] = found
        triangles[a.f].faceNeighbors[nA] = b.f
        triangles[b.f].faceNeighbors[nB] = a.f
    }
}

/** The edge `(i0, i1)` in `indices` (either way round): its number and its vertices as stored */
function getEdge(indices: number[], i0: number, i1: number): [number, [number, number]] | undefined {
    const lo = Math.min(i0, i1), hi = Math.max(i0, i1)
    for (let k = 0; k < indices.length; k++) {
        const a = indices[k], b = indices[(k + 1) % indices.length]
        if (Math.min(a, b) === lo && Math.max(a, b) === hi) return [k, [a, b]]
    }
    return undefined
}

function generateTangentSpacesForDegenerateTriangles(tangentSpaces: (TS | undefined)[], good: TriangleInfo[], degenerate: TriangleInfo[],
    vertices: number[]): void {
    const goodCount = good.length * 3
    // punishment for degenerate triangles is O(N²)
    for (let d = 0; d < degenerate.length; d++) {
        const a = degenerate[d]
        // a degenerate triangle of a quad with one good triangle is done in the next pass
        if (a.quadWithOneDegenerateTriangle) continue
        for (let i = 0; i < 3; i++) {
            const av = vertices[goodCount + d * 3 + i]
            let src: number | undefined
            for (let gi = 0; gi < good.length && src === undefined; gi++) {
                for (let j = 0; j < 3; j++) {
                    if (vertices[gi * 3 + j] === av) {
                        src = good[gi].tangentSpacesOffset + vertexIndices(good[gi])[j]
                        break
                    }
                }
            }
            if (src === undefined) continue
            tangentSpaces[a.tangentSpacesOffset + vertexIndices(a)[i]] = tangentSpaces[src]
        }
    }
}

function generateTangentSpacesForPartiallyDegenerateQuads(tangentSpaces: (TS | undefined)[], infos: TriangleInfo[], context: MikkGeometry): void {
    for (const info of infos) {
        if (!info.quadWithOneDegenerateTriangle) continue
        const dst = info.missingVertex
        if (dst === undefined) throw new Error('called `Option::unwrap()` on a `None` value')
        const offset = info.tangentSpacesOffset
        const face = info.originalFaceIndex
        const missingPosition = context.position(face, dst)
        const src = vertexIndices(info).find(vertex => v3Eq(context.position(face, vertex), missingPosition))
        if (src === undefined) throw new Error('called `Option::unwrap()` on a `None` value')
        tangentSpaces[dst + offset] = tangentSpaces[src + offset]
    }
}

// ── quick_sort_legacy.rs: the C implementation's edge sort, its faults kept for identical output ──

const INTERNAL_RND_SORT_SEED = 39871946

function quickSortEdges(edges: Edge[]): void {
    // the first sort is right; it is unstable and the next ones are wrong, so it is this quick-sort too
    quickSortByKeyWithSeed(edges, 0, edges.length, e => e.i0, INTERNAL_RND_SORT_SEED)
    // the last run of equal i0 is sorted wrongly by the C implementation
    let lastChunkLen = edges.length
    if (edges.length > 0) {
        let k = edges.length - 1
        while (k > 0 && edges[k - 1].i0 === edges[k].i0) k--
        lastChunkLen = edges.length - k
    }
    const goodEnd = edges.length - lastChunkLen
    const good = edges.slice(0, goodEnd).sort(edgeCmp)
    for (let k = 0; k < goodEnd; k++) edges[k] = good[k]
    // within the bad run (all i0 equal): the runs of equal i1, last to first, skipping the last (the off-by-one)
    const runs: [number, number][] = []
    for (let k = goodEnd; k < edges.length;) {
        let e = k + 1
        while (e < edges.length && edges[e].i1 === edges[e - 1].i1) e++
        runs.push([k, e])
        k = e
    }
    for (let r = runs.length - 2; r >= 0; r--) quickSortByKeyWithSeed(edges, runs[r][0], runs[r][1], e => e.f, INTERNAL_RND_SORT_SEED)
}

/** The quick-sort of buffer[lo, hi) by `key` (u32 seed arithmetic, as Rust's wrapping ops) */
function quickSortByKeyWithSeed(buf: Edge[], lo: number, hi: number, key: (e: Edge) => number, seed: number): void {
    const len = hi - lo
    if (len <= 2) {
        // `sort_unstable_by_key` on ≤ 2 elements is an insertion sort: equal keys keep their order
        if (len === 2 && key(buf[lo + 1]) < key(buf[lo])) [buf[lo], buf[lo + 1]] = [buf[lo + 1], buf[lo]]
        return
    }
    const t0 = seed & 31
    const t = ((seed << t0) | (seed >>> ((32 - t0) & 31))) >>> 0
    const nextSeed = (seed + t + 3) >>> 0
    const pivotIndex = nextSeed % len
    const pivot = key(buf[lo + pivotIndex])
    let a = 0, b = len - 1
    while (a <= b) {
        let fa = -1
        for (let k = a; k < len; k++) {
            if (key(buf[lo + k]) >= pivot) {
                fa = k
                break
            }
        }
        if (fa < 0) throw new Error('called `Option::unwrap()` on a `None` value')
        a = fa
        let fb = -1
        for (let k = b; k >= 0; k--) {
            if (key(buf[lo + k]) <= pivot) {
                fb = k
                break
            }
        }
        if (fb < 0) throw new Error('called `Option::unwrap()` on a `None` value')
        b = fb
        if (a <= b) {
            [buf[lo + a], buf[lo + b]] = [buf[lo + b], buf[lo + a]]
            a = a + 1
            b = Math.max(b - 1, 0) // saturating_sub
        }
    }
    // lesser = [0, b], greater = [a, len)
    quickSortByKeyWithSeed(buf, lo, lo + b + 1, key, nextSeed)
    quickSortByKeyWithSeed(buf, lo + a, hi, key, nextSeed)
}

// ── weld_vertices_legacy.rs: the C implementation's welding, its NaN handling kept ──

interface TemporaryVertex {
    position: V3
    originalIndex: number
    bucket: number
}

/** f32::min / f32::max: NaN loses */
function minF32(a: number, b: number): number {
    if (Number.isNaN(a)) return b
    if (Number.isNaN(b)) return a
    return a < b ? a : b
}

function maxF32(a: number, b: number): number {
    if (Number.isNaN(a)) return b
    if (Number.isNaN(b)) return a
    return a > b ? a : b
}

function bbox(positions: V3[]): [V3, V3] {
    const min: V3 = [...positions[0]] as V3, max: V3 = [...positions[0]] as V3
    for (const v of positions) {
        for (let c = 0; c < 3; c++) {
            min[c] = minF32(min[c], v[c])
            max[c] = maxF32(max[c], v[c])
        }
    }
    return [min, max]
}

function widestAxis(d: V3): number {
    return d[1] > d[0] && d[1] > d[2] ? 1 : d[2] > d[0] ? 2 : 0
}

function weldVertices(context: MikkGeometry, triangleVertices: number[]): void {
    if (triangleVertices.length === 0) return
    const positions = triangleVertices.map(v => positionOf(context, v))
    const [min, max] = bbox(positions)
    const d = sub(max, min)
    const cMax = widestAxis(d)
    const GROUPS = 2048
    const temporary: TemporaryVertex[] = positions.map((position, index) => {
        const t = f(f(position[cMax] - min[cMax]) / d[cMax])
        // `(GROUPS as f32 * t.clamp(0., 1.)) as u16` (NaN → 0), then clamped to the groups
        const g = f(GROUPS * clampF32(t, 0, 1))
        const group = Number.isNaN(g) ? 0 : Math.min(Math.max(Math.trunc(g), 0), 65535)
        return {bucket: Math.min(Math.max(group, 0), GROUPS - 1), position, originalIndex: index}
    })
    temporary.sort((a, b) => a.bucket - b.bucket)
    for (let k = 0; k < temporary.length;) {
        let e = k + 1
        while (e < temporary.length && temporary[e].bucket === temporary[k].bucket) e++
        mergeVertsFast(context, triangleVertices, temporary, k, e)
        k = e
    }
}

function attrEq(context: MikkGeometry, pa: V3, ia: number, pb: V3, ib: number): boolean {
    const na = normalOf(context, ia), nb = normalOf(context, ib)
    const ta = texOf(context, ia), tb = texOf(context, ib)
    return v3Eq(pa, pb) && v3Eq(na, nb) && ta[0] === tb[0] && ta[1] === tb[1]
}

function mergeVertsFast(context: MikkGeometry, vertices: number[], buffer: TemporaryVertex[], lo: number, hi: number): void {
    if (hi - lo < 2) return
    const [min, max] = bbox(buffer.slice(lo, hi).map(t => t.position))
    const d = sub(max, min)
    const c = widestAxis(d)
    const sep = f(0.5 * f(max[c] + min[c]))
    // stop if all vertices are NaNs
    if (!Number.isFinite(sep)) return
    // the separation is no longer strictly between min and max: complete the weld
    if (!(min[c] < sep && sep < max[c])) {
        for (let l = lo; l < hi; l++) {
            const vA = buffer[l]
            const i = vA.originalIndex
            let j: number | undefined
            for (let m = lo; m < l; m++) {
                const vB = buffer[m]
                if (attrEq(context, vA.position, vertices[i], vB.position, vertices[vB.originalIndex])) {
                    j = vB.originalIndex
                    break
                }
            }
            if (j !== undefined) vertices[i] = vertices[j]
        }
        return
    }
    // split into the vertices below and at-or-above the separation, swapping pairs (indices relative to lo)
    let start = 0, end = hi - lo
    const pos = (k: number) => buffer[lo + k].position[c]
    while (end - start >= 2) {
        let a: number | undefined
        while (start < end) {
            const k = start++
            if (pos(k) >= sep) {
                a = k
                break
            }
        }
        let b: number | undefined
        while (start < end) {
            const k = --end
            if (pos(k) < sep) {
                b = k
                break
            }
        }
        if (a !== undefined && b !== undefined) {
            [buffer[lo + a], buffer[lo + b]] = [buffer[lo + b], buffer[lo + a]]
            start = a + 1
            end = b
        } else if (a === undefined && b !== undefined) end = b + 1
        else if (a !== undefined && b === undefined) {
            start = a
            end = a + 1
        }
    }
    // the pairwise pass can leave one unsorted entry
    const partition = start < end && pos(start) < sep ? start + 1 : start
    mergeVertsFast(context, vertices, buffer, lo, lo + partition)
    mergeVertsFast(context, vertices, buffer, lo + partition, hi)
}

// ── bevy_mesh src/mikktspace.rs: `generate_tangents_for_mesh` ────────────────

/**
 * The tangents of an indexed triangle list (bevy_mesh's `generate_tangents_for_mesh`): per vertex `[x, y, z, w]`, the
 * last face that writes a vertex wins; `w` is negated, as Bevy does ("mikktspace seems to assume left-handedness").
 * `indices` undefined reads the vertices in order.
 */
export function generateTangentsForMesh(positions: V3[], normals: V3[], uvs: [number, number][], indices?: ArrayLike<number>): [number, number, number, number][] {
    const tangents: [number, number, number, number][] = positions.map(() => [0, 0, 0, 0])
    const index = (face: number, vert: number) => indices ? indices[face * 3 + vert] : face * 3 + vert
    generateTangents({
        numFaces: () => Math.floor((indices ? indices.length : positions.length) / 3),
        numVerticesOfFace: () => 3,
        position: (face, vert) => positions[index(face, vert)],
        normal: (face, vert) => normals[index(face, vert)],
        texCoord: (face, vert) => uvs[index(face, vert)],
        setTangent: (ts, face, vert) => {
            tangents[index(face, vert)] = tangentEncoded(ts ?? tangentSpaceDefault())
        },
    })
    for (const t of tangents) t[3] = -t[3]
    return tangents
}
