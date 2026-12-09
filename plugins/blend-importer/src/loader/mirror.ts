import {Ctx} from './ctx'
import {getMeshVertices, setMeshVertices} from './meshVertices'

// MirrorModifierData.flag bits — DNA_modifier_types.h (MirrorModifierFlag).
export const MOD_MIR_CLIPPING = 1 << 0
export const MOD_MIR_MIRROR_U = 1 << 1
export const MOD_MIR_MIRROR_V = 1 << 2
export const MOD_MIR_AXIS_X = 1 << 3
export const MOD_MIR_AXIS_Y = 1 << 4
export const MOD_MIR_AXIS_Z = 1 << 5
export const MOD_MIR_NO_MERGE = 1 << 7

// Blender mirror axis (0=X,1=Y,2=Z) → the three.js position component to reflect, given the loader's
// Z-up→Y-up vertex mapping tx=bx, ty=bz, tz=-by: mirroring Blender X/Y/Z reflects three X/Z/Y.
const AXIS_TO_THREE_COMP = [0, 2, 1]

/**
 * Apply a Blender Mirror modifier to an indexed triangle BufferGeometry (already in three.js space),
 * porting `MOD_mirror.cc` / `BKE_mesh_mirror_apply_mirror_on_axis_for_modifier`: for each enabled axis the
 * geometry is duplicated and reflected across the object-origin plane, the duplicate's face winding is
 * reversed (so normals stay outward), and vertices within `tolerance` of the plane are MERGED into their
 * originals (unless NO_MERGE) to avoid a centre seam. Mirror-object planes (`mirror_ob`) are not supported
 * (falls back to the object's own origin). UVs are flipped per MIRROR_U / MIRROR_V. Returns a new geometry.
 *
 * Normals: the input's (split, smooth-by-angle or custom normals from the geometry builder) are kept for the
 * originals and reflected for the copies. A smooth vertex welded on the plane gets the average of its normal and
 * its reflection (the reflected component zeroed), as Blender's normals of the merged mesh. A flat corner on the
 * plane (its normal is the normal of each of its faces) isn't welded: its copy gets the reflected normal, so the
 * crease stays. A geometry without normals gets computed ones.
 */
export function mirrorGeometry(geometry: any, mmd: any, ctx: Ctx): any {
    const flag = (mmd.flag ?? MOD_MIR_AXIS_X) | 0
    const axes: number[] = []
    if (flag & MOD_MIR_AXIS_X) axes.push(0)
    if (flag & MOD_MIR_AXIS_Y) axes.push(1)
    if (flag & MOD_MIR_AXIS_Z) axes.push(2)
    if (!axes.length || !geometry.index || !geometry.attributes.position) return geometry

    let pos = geometry.attributes.position.array as Float32Array
    let uv = geometry.attributes.uv ? geometry.attributes.uv.array as Float32Array : null
    let nor = geometry.attributes.normal ? geometry.attributes.normal.array as Float32Array : null
    let index = geometry.index.array as Uint32Array | Uint16Array
    let groups = geometry.groups && geometry.groups.length ? geometry.groups.map((g: any) => ({...g})) : null
    const tol = (mmd.tolerance ?? 0.001)
    const merge = !(flag & MOD_MIR_NO_MERGE)
    const flipU = !!(flag & MOD_MIR_MIRROR_U), flipV = !!(flag & MOD_MIR_MIRROR_V)
    const uOff = mmd.uv_offset?.[0] || 0, vOff = mmd.uv_offset?.[1] || 0
    // Mesh vertices: a copy is a new one, except on the plane when merging, where Blender welds it to its original
    // (also where the render vertex stays split for a flat corner).
    let {of: vertOf, count: vertCount} = getMeshVertices(geometry, ctx)

    for (const axis of axes) {
        const comp = AXIS_TO_THREE_COMP[axis]
        const n = pos.length / 3
        // Mirrored copy index for original vertex v: itself if on the mirror plane and merging (welds the
        // seam), else a fresh vertex appended after the originals.
        const onPlane = new Uint8Array(n)
        const copyOf = new Int32Array(n)
        let extra = 0
        const flat = merge && nor ? flatCorners(pos, nor, index, comp, tol) : null
        for (let v = 0; v < n; v++) {
            const c = pos[v * 3 + comp]
            if (merge && Math.abs(c) <= tol && !flat?.[v]) { onPlane[v] = 1; copyOf[v] = v } else copyOf[v] = n + (extra++)
        }
        // Positions: originals + reflected copies (only the non-welded ones).
        const outPos = new Float32Array((n + extra) * 3)
        outPos.set(pos)
        const outUv = uv ? new Float32Array((n + extra) * 2) : null
        if (outUv && uv) outUv.set(uv)
        const outNor = nor ? new Float32Array((n + extra) * 3) : null
        if (outNor && nor) outNor.set(nor)
        for (let v = 0; v < n; v++) {
            if (onPlane[v]) {
                // welded: the average of the normal and its reflection
                if (outNor) {
                    const x = outNor[v * 3], y = outNor[v * 3 + 1], z = outNor[v * 3 + 2]
                    const r = Math.hypot(comp === 0 ? 0 : x, comp === 1 ? 0 : y, comp === 2 ? 0 : z)
                    if (r > 1e-6) { // else the normal is along the axis: a face in the plane, kept
                        outNor[v * 3] = comp === 0 ? 0 : x / r; outNor[v * 3 + 1] = comp === 1 ? 0 : y / r; outNor[v * 3 + 2] = comp === 2 ? 0 : z / r
                    }
                }
                continue
            }
            const d = copyOf[v]
            outPos[d * 3] = pos[v * 3]; outPos[d * 3 + 1] = pos[v * 3 + 1]; outPos[d * 3 + 2] = pos[v * 3 + 2]
            outPos[d * 3 + comp] = -pos[v * 3 + comp] // reflect
            if (outNor && nor) {
                outNor[d * 3] = nor[v * 3]; outNor[d * 3 + 1] = nor[v * 3 + 1]; outNor[d * 3 + 2] = nor[v * 3 + 2]
                outNor[d * 3 + comp] = -nor[v * 3 + comp]
            }
            if (outUv && uv) {
                let u = uv[v * 2], w = uv[v * 2 + 1]
                if (flipU) u = uOff + 1 - u
                if (flipV) w = vOff + 1 - w
                outUv[d * 2] = u; outUv[d * 2 + 1] = w
            }
        }
        const outOf = new Int32Array(n + extra)
        outOf.set(vertOf)
        for (let v = 0; v < n; v++) if (!onPlane[v]) outOf[copyOf[v]] = merge && Math.abs(pos[v * 3 + comp]) <= tol ? vertOf[v] : vertCount + vertOf[v]
        vertOf = outOf; vertCount *= 2
        // Faces: originals + reflected copies with REVERSED winding (a,b,c) -> (a',c',b').
        const triCount = index.length / 3
        const Ctor = (n + extra) > 65535 ? Uint32Array : Uint16Array
        const outIdx = new Ctor(index.length * 2)
        outIdx.set(index)
        for (let t = 0; t < triCount; t++) {
            const a = index[t * 3], b = index[t * 3 + 1], c = index[t * 3 + 2]
            const o = index.length + t * 3
            outIdx[o] = copyOf[a]; outIdx[o + 1] = copyOf[c]; outIdx[o + 2] = copyOf[b]
        }
        // Groups: duplicate each for the appended mirror faces (same material), shifted by the original
        // index length (group ranges are in index units).
        if (groups) {
            const shift = index.length
            groups = groups.concat(groups.map((g: any) => ({...g, start: g.start + shift})))
        }
        pos = outPos; uv = outUv; nor = outNor; index = outIdx
    }

    const out = new ctx.BufferGeometry()
    out.setAttribute('position', new ctx.BufferAttribute(pos, 3))
    if (nor) out.setAttribute('normal', new ctx.BufferAttribute(nor, 3))
    if (uv) out.setAttribute('uv', new ctx.BufferAttribute(uv, 2))
    out.setIndex(new ctx.BufferAttribute(index, 1))
    if (groups) for (const g of groups) out.addGroup(g.start, g.count, g.materialIndex)
    setMeshVertices(out, {of: vertOf, count: vertCount}, ctx)
    if (!nor) out.computeVertexNormals()
    out.name = geometry.name
    return out
}

/**
 * The vertices on the mirror plane whose normal is the normal of every triangle they belong to, with a component
 * along the mirror axis: corners of flat faces (the geometry builder splits those per face), which keep a crease
 * at the plane. A smooth vertex's normal is an average, which differs from its faces'.
 */
function flatCorners(pos: ArrayLike<number>, nor: ArrayLike<number>, index: ArrayLike<number>, comp: number, tol: number): Uint8Array {
    const n = pos.length / 3
    const state = new Uint8Array(n) // 0: not on the plane or no triangle yet, 1: flat so far, 2: not flat
    for (let v = 0; v < n; v++) if (Math.abs(pos[v * 3 + comp]) > tol || Math.abs(nor[v * 3 + comp]) < 1e-4) state[v] = 2
    for (let t = 0; t < index.length; t += 3) {
        const a = index[t], b = index[t + 1], c = index[t + 2]
        if (state[a] === 2 && state[b] === 2 && state[c] === 2) continue
        const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2]
        const wx = pos[c * 3] - pos[a * 3], wy = pos[c * 3 + 1] - pos[a * 3 + 1], wz = pos[c * 3 + 2] - pos[a * 3 + 2]
        let fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx
        const r = Math.hypot(fx, fy, fz)
        if (r < 1e-12) continue // degenerate
        fx /= r; fy /= r; fz /= r
        for (const v of [a, b, c]) {
            if (state[v] === 2) continue
            const d = nor[v * 3] * fx + nor[v * 3 + 1] * fy + nor[v * 3 + 2] * fz
            state[v] = d > 0.9999 ? 1 : 2
        }
    }
    const flat = new Uint8Array(n)
    for (let v = 0; v < n; v++) flat[v] = state[v] === 1 ? 1 : 0
    return flat
}
