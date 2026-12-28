import type {BufferAttribute, DataTexture, InterleavedBufferAttribute, Mesh, Mesh2} from 'threepipe'
import type {HairFollow} from './HairFollow'
import type {HairStrands} from './HairPlugin'

type Places = Pick<BufferAttribute | InterleavedBufferAttribute, 'getX' | 'getY' | 'getZ' | 'count'>

/** The strands of a hair object, in the order they were given. When it follows a mesh: at rest, on the shape that the mesh has now */
export function strandsOf(hair: Mesh2): Required<HairStrands> | HairStrands {
    const data = hair.geometry.userData.__hair, {count: n, order, counts: shuffled} = data, follow = data.follow as HairFollow | undefined
    const p = ((data.rest ?? data.points) as DataTexture).image.data as unknown as Float32Array, s = (data.strands as DataTexture).image.data as unknown as Float32Array
    const counts = new Uint16Array(n), start = new Uint32Array(n), radius = new Float32Array(n), pigment = new Float32Array(2 * n)
    const triangles = data.triangles ? new Uint32Array(n) : undefined
    let total = 0
    for (let at = 0; at < n; at++) counts[order[at]] = shuffled[at]
    for (let i = 0; i < n; i++) {
        start[i] = total
        total += counts[i]
    }
    const points = new Float32Array(3 * total), taper = new Float32Array(total)
    for (let at = 0, from = 0; at < n; at++) {
        const i = order[at]
        radius[i] = s[4 * at]
        pigment[2 * i] = s[4 * at + 1]
        pigment[2 * i + 1] = s[4 * at + 2]
        if (triangles) triangles[i] = data.triangles[at]
        for (let j = 0; j < counts[i]; j++, from++) {
            const to = start[i] + j
            points[3 * to] = p[4 * from]
            points[3 * to + 1] = p[4 * from + 1]
            points[3 * to + 2] = p[4 * from + 2]
            taper[to] = Math.abs(p[4 * from + 3])
        }
    }
    const strands: HairStrands = {points, counts, radius, taper, pigment, ...triangles ? {triangles} : {}}
    if (follow) moveStrands(strands, follow.surface, follow.shape)
    return strands
}

/** Moves strands from one shape of a mesh to the one it has now: what hairFollowPoints.frag.glsl does on the GPU */
export function moveStrands({points: p, counts, triangles}: HairStrands, {geometry}: Mesh, rest: Places) {
    const now = geometry.attributes.position as BufferAttribute, {index} = geometry
    if (!triangles || rest === now as any) return
    const corner = new Float64Array(9), moved = new Float64Array(9)
    // the axes of a triangle, as in the shader: its first side, its normal and the one across
    const axes = (t: Float64Array, out: Float64Array) => {
        const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2], vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2]
        const l = Math.hypot(ux, uy, uz) || 1, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, m = Math.hypot(nx, ny, nz) || 1
        const x0 = ux / l, x1 = uy / l, x2 = uz / l, y0 = nx / m, y1 = ny / m, y2 = nz / m
        out.set([x0, x1, x2, y0, y1, y2, x1 * y2 - x2 * y1, x2 * y0 - x0 * y2, x0 * y1 - x1 * y0])
    }
    const A = new Float64Array(9), B = new Float64Array(9)
    for (let i = 0, first = 0; i < counts.length; first += counts[i++]) {
        let still = true
        for (let k = 0; k < 3; k++) {
            const v = index ? index.getX(3 * triangles[i] + k) : 3 * triangles[i] + k
            corner[3 * k] = rest.getX(v)
            corner[3 * k + 1] = rest.getY(v)
            corner[3 * k + 2] = rest.getZ(v)
            moved[3 * k] = now.getX(v)
            moved[3 * k + 1] = now.getY(v)
            moved[3 * k + 2] = now.getZ(v)
        }
        for (let k = 0; k < 9; k++) still &&= corner[k] === moved[k]
        if (still) continue
        axes(corner, A)
        axes(moved, B)
        const o = 3 * first
        const e1x = corner[3] - corner[0], e1y = corner[4] - corner[1], e1z = corner[5] - corner[2], e2x = corner[6] - corner[0], e2y = corner[7] - corner[1], e2z = corner[8] - corner[2]
        const dx = p[o] - corner[0], dy = p[o + 1] - corner[1], dz = p[o + 2] - corner[2]
        const d11 = e1x * e1x + e1y * e1y + e1z * e1z, d12 = e1x * e2x + e1y * e2y + e1z * e2z, d22 = e2x * e2x + e2y * e2y + e2z * e2z
        const q1 = dx * e1x + dy * e1y + dz * e1z, q2 = dx * e2x + dy * e2y + dz * e2z, det = Math.max(d11 * d22 - d12 * d12, 1e-30)
        const u = (d22 * q1 - d12 * q2) / det, v = (d11 * q2 - d12 * q1) / det
        const from = [0, 1, 2].map(k => corner[k] + u * (corner[3 + k] - corner[k]) + v * (corner[6 + k] - corner[k]))
        const to = [0, 1, 2].map(k => moved[k] + u * (moved[3 + k] - moved[k]) + v * (moved[6 + k] - moved[k]))
        for (let j = 0; j < counts[i]; j++) {
            const a = o + 3 * j, x = p[a] - from[0], y = p[a + 1] - from[1], z = p[a + 2] - from[2]
            const la = A[0] * x + A[1] * y + A[2] * z, lb = A[3] * x + A[4] * y + A[5] * z, lc = A[6] * x + A[7] * y + A[8] * z
            for (let k = 0; k < 3; k++) p[a + k] = to[k] + B[k] * la + B[3 + k] * lb + B[6 + k] * lc
        }
    }
}
