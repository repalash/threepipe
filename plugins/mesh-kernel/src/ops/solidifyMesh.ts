/**
 * The Solidify modifier's Simple mode on a {@link MeshData}, the way Blender's modifier runs on a `Mesh`: arrays in,
 * arrays out, no BMesh.
 *
 * Port of `MOD_solidify_extrude_modifyMesh` (`modifiers/intern/MOD_solidify_extrude.cc:150`) and
 * `mesh_calc_hq_normal` (`:60`). {@link solidify} in `solidify.ts` is the same modifier on a BMesh, for editing a
 * selection; this one takes the whole mesh, as the modifier does, and is several times faster on large meshes (no
 * linked elements to build and convert back). Both are checked against Blender 5.3's evaluated meshes in
 * `tests/modifier-parity.test.ts`.
 *
 * The result is laid out as Blender lays it out:
 * - vertices: the input's, then (with a shell) their copies, or (Rim Only) copies of the rim's vertices;
 * - edges: the input's, then their copies (or the rim's), then one edge across the shell per rim vertex;
 * - faces: the input's, then their copies reversed (keeping corner 0: "the diagonals in the new face match the
 *   original"), then one rim quad per open edge;
 * every attribute copied from the element each was made from, as `LegacyMeshInterpolator::copy` copies it.
 * Vertex groups (the thickness factor, shell and rim groups) are not supported: the kernel has no vertex weights.
 */
import {MeshData} from '../MeshData'
import {ATTR_TYPE_INFO, AttrDomain, AttrName} from '../constants'
import type {AttributeLayer} from '../attributes'
import {Vec3, v3add, v3dot, v3len, v3mul, v3sub} from '../math'
import type {SolidifyOptions} from './solidify'
import {angleNormalized, angleSignedOnAxis, midAngleWeighted, shellNormalizedToDist} from './solidifyMath'

const INVALID_UNUSED = -1, INVALID_PAIR = -2
const FLT_EPSILON = 1.1920929e-7
const FLT_MAX = 3.4028234663852886e38

const clamp = (x: number, lo: number, hi: number) => x < lo ? lo : x > hi ? hi : x

function normalized(a: Vec3): [Vec3, number] {
    const l = v3len(a)
    return l > 0 ? [[a[0] / l, a[1] / l, a[2] / l], l] : [[0, 0, 0], 0]
}

/**
 * Solidify the whole mesh (`opts`: as {@link solidify}; `selectResult` does not apply). Returns a new mesh; the input
 * is not changed. Material offsets are clamped to the input's slots (`mesh.materials`), as Blender clamps them to the
 * object's.
 */
export function solidifyMeshData(mesh: MeshData, opts: SolidifyOptions = {}): MeshData {
    const V = mesh.vertsNum, E = mesh.edgesNum, F = mesh.facesNum, C = mesh.cornersNum
    const pos = mesh.positions, ev = mesh.edgeVerts, fo = mesh.faceOffsets
    const cv = mesh.cornerVerts, ce = mesh.cornerEdges

    const thickness = opts.thickness ?? 0.01
    const offsetFac = opts.offset ?? -1
    const offsetClamp = opts.offsetClamp ?? 0
    const matNrMax = mesh.materials.length > 1 ? mesh.materials.length - 1 : 0
    const matOfs = matNrMax ? Math.trunc(opts.materialOffset ?? 0) : 0
    const matOfsRim = matNrMax ? Math.trunc(opts.materialOffsetRim ?? 0) : 0
    const creaseRim = opts.creaseRim ?? 0, creaseOuter = opts.creaseOuter ?? 0, creaseInner = opts.creaseInner ?? 0
    const bevelConvex = opts.bevelConvex ?? 0
    const ofsOrig = -(((-offsetFac + 1) * 0.5) * thickness)
    const ofsNew = thickness + ofsOrig
    const doFlip = opts.flipNormals === true
    const doClamp = offsetClamp !== 0
    const doAngleClamp = doClamp && opts.useAngleClamp === true
    const doBevelConvex = bevelConvex !== 0
    const doRim = opts.useRim !== false
    const doShell = !(doRim && opts.useRimOnly === true)
    const doEven = opts.useEvenOffset === true
    const doHq = opts.useHighQualityNormals === true
    const stride = doShell ? 2 : 1

    const P = (v: number): Vec3 => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]

    // face normals (`normal_calc_ngon`, Newell; +Z for a face without area) and vertex normals (`vert_normals_true`:
    // the faces' normals weighted by the corner angle)
    const faceNormals: Vec3[] = new Array(F)
    for (let f = 0; f < F; f++) {
        let nx = 0, ny = 0, nz = 0
        const s = fo[f], n = fo[f + 1] - s
        let prev = cv[s + n - 1]
        for (let k = 0; k < n; k++) {
            const curr = cv[s + k]
            const a = prev * 3, b = curr * 3
            nx += (pos[a + 1] - pos[b + 1]) * (pos[a + 2] + pos[b + 2])
            ny += (pos[a + 2] - pos[b + 2]) * (pos[a] + pos[b])
            nz += (pos[a] - pos[b]) * (pos[a + 1] + pos[b + 1])
            prev = curr
        }
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz)
        faceNormals[f] = len === 0 ? [0, 0, 1] : [nx / len, ny / len, nz / len]
    }
    const vertNormals: Vec3[] = Array.from({length: V}, () => [0, 0, 0] as Vec3)
    for (let f = 0; f < F; f++) {
        const s = fo[f], n = fo[f + 1] - s
        for (let k = 0; k < n; k++) {
            const v = cv[s + k], vp = cv[s + (k + n - 1) % n], vn = cv[s + (k + 1) % n]
            const [dp] = normalized(v3sub(P(vp), P(v))), [dn] = normalized(v3sub(P(vn), P(v)))
            const factor = Math.acos(clamp(v3dot(dp, dn), -1, 1))
            vertNormals[v] = v3add(vertNormals[v], v3mul(faceNormals[f], factor))
        }
    }
    for (let v = 0; v < V; v++) vertNormals[v] = normalized(vertNormals[v])[0]

    // the rim: the edges with one face (`edge_users`, which face and its direction; `edge_order`, its corner)
    const edgeUsers = new Int32Array(E).fill(INVALID_UNUSED)
    const edgeOrder = new Int32Array(E)
    const newVertArr: number[] = [], newEdgeArr: number[] = []
    const oldVertArr = new Int32Array(V).fill(INVALID_UNUSED)
    if (doRim) {
        for (let f = 0; f < F; f++) {
            const s = fo[f], n = fo[f + 1] - s
            let prevC = s + n - 1
            for (let j = 0; j < n; j++) {
                const c = s + j
                const vi = cv[c], prevVi = cv[prevC]
                const e = ce[prevC]
                if (edgeUsers[e] === INVALID_UNUSED) {
                    edgeUsers[e] = (prevVi > vi) === (ev[e * 2] < ev[e * 2 + 1]) ? f : f + F
                    edgeOrder[e] = j
                } else {
                    edgeUsers[e] = INVALID_PAIR
                }
                prevC = c
            }
        }
        const tag = new Uint8Array(V)
        for (let e = 0; e < E; e++) {
            if (edgeUsers[e] !== INVALID_UNUSED && edgeUsers[e] !== INVALID_PAIR) {
                tag[ev[e * 2]] = 1
                tag[ev[e * 2 + 1]] = 1
                newEdgeArr.push(e)
            }
        }
        for (let v = 0; v < V; v++) if (tag[v]) { oldVertArr[v] = newVertArr.length; newVertArr.push(v) }
    }
    const newPolys = newEdgeArr.length, rimVerts = newVertArr.length
    const newVerts = doShell ? 0 : rimVerts
    const newEdges = doShell ? 0 : newPolys

    // high quality normals (`mesh_calc_hq_normal`), and the edges with 3+ faces they leave out
    const edgeTmpTag = new Uint8Array(E)
    let vertNors: Vec3[] | null = null
    if (doHq) {
        const ref = new Int32Array(E * 2).fill(-3) // -3: not initialised
        for (let f = 0; f < F; f++) {
            for (let c = fo[f]; c < fo[f + 1]; c++) {
                const e = ce[c]
                if (ref[e * 2] === -3) {
                    ref[e * 2] = f
                    ref[e * 2 + 1] = -1
                } else if (ref[e * 2] !== -1 && ref[e * 2 + 1] === -1) {
                    ref[e * 2 + 1] = f
                } else {
                    ref[e * 2] = ref[e * 2 + 1] = -1
                    edgeTmpTag[e] = 1
                }
            }
        }
        const acc: Vec3[] = Array.from({length: V}, () => [0, 0, 0] as Vec3)
        for (let e = 0; e < E; e++) {
            if (ref[e * 2] === -3 || ref[e * 2] === -1) continue
            const n = ref[e * 2 + 1] !== -1 ? midAngleWeighted(faceNormals[ref[e * 2]], faceNormals[ref[e * 2 + 1]]) : faceNormals[ref[e * 2]]
            acc[ev[e * 2]] = v3add(acc[ev[e * 2]], n)
            acc[ev[e * 2 + 1]] = v3add(acc[ev[e * 2 + 1]], n)
        }
        vertNors = acc.map((a, v) => { const [n, l] = normalized(a); return l === 0 ? vertNormals[v] : n })
    }

    // --- the result's layout, and where each element comes from ---
    const outV = V * stride + newVerts, outE = E * stride + newEdges + rimVerts
    const outF = F * stride + newPolys, outC = C * stride + newPolys * 4
    const out = new MeshData()
    out.resize({verts: outV, edges: outE, faces: outF, corners: outC})
    out.materials = [...mesh.materials]
    const vertSrc = new Int32Array(outV).fill(-1), edgeSrc = new Int32Array(outE).fill(-1)
    const faceSrc = new Int32Array(outF).fill(-1), cornerSrc = new Int32Array(outC).fill(-1)
    const opos = out.positions, oev = out.edgeVerts, ofo = out.faceOffsets, ocv = out.cornerVerts

    for (let v = 0; v < V; v++) vertSrc[v] = v
    for (let e = 0; e < E; e++) { edgeSrc[e] = e; oev[e * 2] = ev[e * 2]; oev[e * 2 + 1] = ev[e * 2 + 1] }
    for (let f = 0; f < F; f++) { faceSrc[f] = f; ofo[f] = fo[f] }
    for (let c = 0; c < C; c++) { cornerSrc[c] = c; ocv[c] = cv[c] }
    if (doShell) {
        for (let v = 0; v < V; v++) vertSrc[V + v] = v
        for (let e = 0; e < E; e++) { edgeSrc[E + e] = e; oev[(E + e) * 2] = ev[e * 2] + V; oev[(E + e) * 2 + 1] = ev[e * 2 + 1] + V }
        for (let f = 0; f < F; f++) {
            faceSrc[F + f] = f
            ofo[F + f] = fo[f] + C
            // reversed, keeping corner 0: corner j goes to loop_end - j_prev
            const s = fo[f], n = fo[f + 1] - s, loopEnd = n - 1
            for (let j = 0, jPrev = loopEnd; j < n; jPrev = j++) {
                const dst = s + (loopEnd - jPrev) + C
                cornerSrc[dst] = s + j
                ocv[dst] = cv[s + j] + V
            }
        }
    } else {
        for (let k = 0; k < rimVerts; k++) vertSrc[V + k] = newVertArr[k]
        newEdgeArr.forEach((e, k) => {
            edgeSrc[E + k] = e
            oev[(E + k) * 2] = oldVertArr[ev[e * 2]] + V
            oev[(E + k) * 2 + 1] = oldVertArr[ev[e * 2 + 1]] + V
        })
    }
    for (let v = 0; v < outV; v++) {
        const s = vertSrc[v]
        opos[v * 3] = pos[s * 3]; opos[v * 3 + 1] = pos[s * 3 + 1]; opos[v * 3 + 2] = pos[s * 3 + 2]
    }

    // --- the offsets ---
    // `INIT_VERT_ARRAY_OFFSETS`: which block an offset moves, and through which vertex list
    const blockOf = (test: boolean) => ((ofsNew >= ofsOrig) === doFlip) === test
        ? {end: V, align: true, start: 0}
        : {end: doShell ? V : newVerts, align: doShell, start: V}
    const move = (at: number, n: Vec3, d: number) => { opos[at * 3] += n[0] * d; opos[at * 3 + 1] += n[1] * d; opos[at * 3 + 2] += n[2] * d }
    const edgeAngles = doBevelConvex ? new Float32Array(E) : null
    const bevelPairs = doBevelConvex ? new Uint8Array(E) : null // `edge_users[i] = INVALID_PAIR` for the bevel pass

    // the dihedral angles of the edges with two faces of opposite directions (`edge_user_pairs`)
    const dihedrals = (perEdge: (e: number, n0: Vec3, n1: Vec3) => void) => {
        const pairs = new Int32Array(E * 2).fill(INVALID_UNUSED)
        for (let f = 0; f < F; f++) {
            const s = fo[f], n = fo[f + 1] - s
            let prevC = s + n - 1
            for (let j = 0; j < n; j++) {
                const c = s + j
                const e = ce[prevC]
                const flip = (cv[prevC] > cv[c]) === (ev[e * 2] < ev[e * 2 + 1]) ? 1 : 0
                if (pairs[e * 2 + flip] === INVALID_UNUSED) pairs[e * 2 + flip] = f
                else pairs[e * 2] = pairs[e * 2 + 1] = INVALID_PAIR
                prevC = c
            }
        }
        for (let e = 0; e < E; e++) {
            if (pairs[e * 2] >= 0 && pairs[e * 2 + 1] >= 0) perEdge(e, faceNormals[pairs[e * 2]], faceNormals[pairs[e * 2 + 1]])
        }
    }
    const edgeDir = (e: number) => normalized(v3sub(P(ev[e * 2]), P(ev[e * 2 + 1])))[0]
    const minEdgeLenSq = () => {
        const lens = new Float64Array(V).fill(FLT_MAX)
        for (let e = 0; e < E; e++) {
            const a = ev[e * 2], b = ev[e * 2 + 1]
            const d = v3sub(P(a), P(b)), l = v3dot(d, d)
            if (l < lens[a]) lens[a] = l
            if (l < lens[b]) lens[b] = l
        }
        return lens
    }

    if (!doEven) {
        const offset = Math.abs(thickness) * offsetClamp
        const offsetSq = offset * offset
        const vertLens = doClamp ? minEdgeLenSq() : null
        const vertAngs = doAngleClamp ? new Float64Array(V).fill(0.5 * Math.PI) : null
        if (doAngleClamp || doBevelConvex) {
            dihedrals((e, n0, n1) => {
                const angle = angleSignedOnAxis(n0, n1, edgeDir(e))
                if (vertAngs) for (const v of [ev[e * 2], ev[e * 2 + 1]]) vertAngs[v] = Math.max(vertAngs[v], angle)
                if (edgeAngles) { edgeAngles[e] = angle; bevelPairs![e] = 1 }
            })
        }
        const nors = vertNors ?? vertNormals
        for (const [ofs, test] of [[ofsNew, false], [ofsOrig, true]] as const) {
            if (ofs === 0) continue
            const {end, align, start} = blockOf(test)
            for (let iOrig = 0, at = start; iOrig < end; iOrig++, at++) {
                const i = align ? iOrig : newVertArr[iOrig]
                let d: number = ofs
                if (doClamp && offset > FLT_EPSILON) {
                    if (vertAngs) {
                        // the swapped pass reads the angle by `i_orig`, as Blender does
                        const ang = test ? vertAngs[iOrig] * 0.5 : (2 * Math.PI - vertAngs[i]) * 0.5
                        const cosAng = Math.cos(ang)
                        if (cosAng > 0) {
                            const maxOff = Math.sqrt(vertLens![i]) * 0.5 / cosAng
                            if (maxOff < offset * 0.5) d *= maxOff / offset * 2
                        }
                    } else if (vertLens![i] < offsetSq) {
                        d *= Math.sqrt(vertLens![i]) / offset
                    }
                }
                move(at, nors[i], d)
            }
        }
    } else {
        const nors = vertNors ?? vertNormals
        const vertAngles = new Float64Array(V), vertAccum = new Float64Array(V)
        for (let f = 0; f < F; f++) {
            const s = fo[f], n = fo[f + 1] - s
            let iCurr = n - 1
            let norPrev = normalized(v3sub(P(cv[s + iCurr - 1]), P(cv[s + iCurr])))[0]
            for (let iNext = 0; iNext < n; iNext++) {
                const norNext = normalized(v3sub(P(cv[s + iCurr]), P(cv[s + iNext])))[0]
                const angle = Math.max(angleNormalized(norPrev, norNext), FLT_EPSILON)
                const v = cv[s + iCurr]
                vertAccum[v] += angle
                // USE_NONMANIFOLD_WORKAROUND: with high quality normals, edges of 3+ faces are skipped
                if (!doHq || (!edgeTmpTag[ce[s + iCurr]] && !edgeTmpTag[ce[s + iNext]])) {
                    vertAngles[v] += shellNormalizedToDist(nors[v], faceNormals[f]) * angle
                } else {
                    vertAngles[v] += angle
                }
                norPrev = norNext
                iCurr = iNext
            }
        }
        const vertAngs = doAngleClamp ? new Float64Array(V).fill(0.5 * Math.PI) : null
        if (doAngleClamp || doBevelConvex) {
            dihedrals((e, n0, n1) => {
                if (vertAngs) {
                    const angle = Math.PI - angleNormalized(n0, n1)
                    for (const v of [ev[e * 2], ev[e * 2 + 1]]) vertAngs[v] = Math.max(vertAngs[v], angle)
                }
                if (edgeAngles) { edgeAngles[e] = angleSignedOnAxis(n0, n1, edgeDir(e)); bevelPairs![e] = 1 }
            })
        }
        if (doClamp) {
            const offset = Math.abs(thickness) * offsetClamp * (1 + (doAngleClamp ? Math.abs(offsetFac) : 0))
            if (offset > FLT_EPSILON) {
                const lens = minEdgeLenSq()
                for (let v = 0; v < V; v++) {
                    if (vertAngs) {
                        const cosAng = Math.cos(vertAngs[v] * 0.5)
                        if (cosAng > 0) {
                            const maxOff = Math.sqrt(lens[v]) * 0.5 / cosAng
                            if (maxOff < offset * 0.5) vertAngles[v] *= maxOff / offset * 2
                        }
                    } else if (lens[v] < offset * offset) {
                        vertAngles[v] *= Math.sqrt(lens[v]) / offset
                    }
                }
            }
        }
        for (const [ofs, test] of [[ofsNew, false], [ofsOrig, true]] as const) {
            if (ofs === 0) continue
            const {end, align, start} = blockOf(test)
            for (let iOrig = 0, at = start; iOrig < end; iOrig++, at++) {
                const i = align ? iOrig : newVertArr[iOrig]
                if (vertAccum[i]) move(at, nors[i], ofs * (vertAngles[i] / vertAccum[i]))
            }
        }
    }

    // --- the rim: an edge across the shell per rim vertex, a quad per open edge ---
    for (let k = 0; k < rimVerts; k++) {
        const e = E * stride + newEdges + k
        oev[e * 2] = newVertArr[k]
        oev[e * 2 + 1] = (doShell ? newVertArr[k] : k) + V
    }
    const rimFaceCorners: number[][] = []
    for (let k = 0; k < newPolys; k++) {
        const e = newEdgeArr[k]
        let p = edgeUsers[e]
        const flip = p >= F
        if (flip) p -= F
        const f = F * stride + k
        faceSrc[f] = p
        const c = C * stride + k * 4
        ofo[f] = c
        const size = fo[p + 1] - fo[p]
        const k1 = fo[p] + ((edgeOrder[e] - 1 + size) % size), k2 = fo[p] + edgeOrder[e]
        cornerSrc[c] = k2; cornerSrc[c + 1] = k1; cornerSrc[c + 2] = k1; cornerSrc[c + 3] = k2
        const e0 = ev[e * 2], e1 = ev[e * 2 + 1]
        const copy = (v: number) => (doShell ? v : oldVertArr[v]) + V
        const corners = flip ? [e1, e0, copy(e0), copy(e1)] : [e0, e1, copy(e1), copy(e0)]
        for (let j = 0; j < 4; j++) ocv[c + j] = corners[j]
        rimFaceCorners.push(corners)
    }
    ofo[outF] = outC

    // --- the attributes, from the element each one was made from ---
    const INDEX = new Set<string>([AttrName.position, AttrName.edgeVerts, AttrName.cornerVert, AttrName.cornerEdge])
    const copyDomain = (domain: AttrDomain, src: Int32Array) => {
        for (const layer of mesh.attributes.layersOnDomain(domain) as AttributeLayer[]) {
            if (INDEX.has(layer.name)) continue
            const dst = out.attributes.ensure(layer.name, layer.domain, layer.type)
            const k = ATTR_TYPE_INFO[layer.type].components
            for (let i = 0; i < src.length; i++) {
                if (src[i] < 0) continue
                for (let c = 0; c < k; c++) dst.data[i * k + c] = layer.data[src[i] * k + c]
            }
        }
    }
    copyDomain(AttrDomain.Point, vertSrc)
    copyDomain(AttrDomain.Edge, edgeSrc)
    copyDomain(AttrDomain.Face, faceSrc)
    copyDomain(AttrDomain.Corner, cornerSrc)

    // Each corner's edge as MOD_solidify_extrude sets it, never found again by vertex pair, which would take the
    // last of two parallel edges: the copied faces keep theirs; a shell face, reversed about corner 0, takes the
    // edge before it (Blender copies them with the corners, then rotates by one); a rim quad runs along its edge,
    // up the rim edge at its far end, along the shell (or new) edge and down the rim edge at its near end.
    const oce = out.cornerEdges
    for (let c = 0; c < C; c++) oce[c] = ce[c]
    if (doShell) {
        for (let f = 0; f < F; f++) {
            const s = fo[f], n = fo[f + 1] - s
            for (let p = 0; p < n; p++) oce[s + p + C] = ce[s + n - 1 - p] + E
        }
    }
    const rimEdge = (v: number) => E * stride + oldVertArr[v] + newEdges
    for (let k = 0; k < newPolys; k++) {
        const e = newEdgeArr[k]
        const flip = edgeUsers[e] >= F
        const c = C * stride + k * 4
        const e0 = ev[e * 2], e1 = ev[e * 2 + 1]
        oce[c] = e
        oce[c + 1] = rimEdge(flip ? e0 : e1)
        oce[c + 2] = (doShell ? e : k) + E
        oce[c + 3] = rimEdge(flip ? e1 : e0)
    }

    if (matOfs || matOfsRim) {
        const mat = out.attributes.ensure(AttrName.materialIndex, AttrDomain.Face, 'int32').data
        if (matOfs && doShell) for (let f = F; f < 2 * F; f++) mat[f] = clamp(mat[f] + matOfs, 0, matNrMax)
        if (matOfsRim) for (let f = F * stride; f < outF; f++) mat[f] = clamp(mat[f] + matOfsRim, 0, matNrMax)
    }
    // bevel weights: the edges across the shell take their vertex's; with Convex, the edges of two faces get it by
    // their angle (`bevel_convex`)
    const vertBweight = mesh.attributes.get(AttrName.bevelWeightVert)
    if (mesh.attributes.get(AttrName.bevelWeightEdge) || doBevelConvex || vertBweight) {
        const bw = out.attributes.ensure(AttrName.bevelWeightEdge, AttrDomain.Edge, 'float').data
        if (doBevelConvex) {
            for (let e = 0; e < E; e++) {
                if (!bevelPairs![e]) continue
                const angle = edgeAngles![e]
                bw[e] = clamp(bw[e] + (angle < Math.PI ? clamp(bevelConvex, 0, 1) : clamp(bevelConvex, -1, 0)), 0, 1)
                if (doShell) bw[e + E] = clamp(bw[e + E] + (angle > Math.PI ? clamp(bevelConvex, 0, 1) : clamp(bevelConvex, -1, 0)), 0, 1)
            }
        }
        if (vertBweight) for (let k = 0; k < rimVerts; k++) bw[E * stride + newEdges + k] = vertBweight.data[newVertArr[k]]
    }
    if (doRim && (creaseRim || creaseOuter || creaseInner)) {
        const cr = out.attributes.ensure(AttrName.creaseEdge, AttrDomain.Edge, 'float').data
        if (creaseRim) for (let k = 0; k < rimVerts; k++) cr[E * stride + newEdges + k] = creaseRim
        for (let k = 0; k < newPolys; k++) {
            const e = newEdgeArr[k]
            if (creaseOuter) cr[e] = Math.min(1, cr[e] + creaseOuter)
            if (creaseInner) { const i = E + (doShell ? e : k); cr[i] = Math.min(1, cr[i] + creaseInner) }
        }
    }
    return out
}
