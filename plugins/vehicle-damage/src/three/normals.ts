import {BufferAttribute, BufferGeometry} from 'three'

/**
 * BufferGeometry.computeVertexNormals (three.js r168, core/BufferGeometry.js) on the typed arrays directly: the same
 * area-weighted face normals summed per vertex and normalized, without the per-vertex attribute accessors
 * (fromBufferAttribute, setXYZ, getX). A damaged body's meshes are re-deformed and re-normaled every frame while the
 * damage lattice moves ({@link DamageDeformer}); in the wreck-arena game three's version took 290 ms of a 2.5 s rail
 * hit (headless CPU profile), a stutter after the hit. Falls back to three's for attributes it can't index directly
 * (interleaved, normalized, not 3 components).
 */
export function computeVertexNormalsFast(geometry: BufferGeometry) {
    const position = geometry.getAttribute('position') as BufferAttribute | undefined
    let normal = geometry.getAttribute('normal') as BufferAttribute | undefined
    const plain = (a?: BufferAttribute) => !!a && !(a as any).isInterleavedBufferAttribute && a.itemSize === 3 && !a.normalized && a.array instanceof Float32Array
    if (!position || !plain(position) || (normal && !plain(normal))) return geometry.computeVertexNormals()
    if (!normal) {
        normal = new BufferAttribute(new Float32Array(position.count * 3), 3)
        geometry.setAttribute('normal', normal)
    }
    const p = position.array as Float32Array, n = normal.array as Float32Array
    n.fill(0)
    const index = geometry.index
    const add = (a: number, b: number, c: number) => {
        const ax = p[3 * a], ay = p[3 * a + 1], az = p[3 * a + 2]
        const bx = p[3 * b], by = p[3 * b + 1], bz = p[3 * b + 2]
        const cx = p[3 * c], cy = p[3 * c + 1], cz = p[3 * c + 2]
        // cb x ab, as three.js: cb = c - b, ab = a - b
        const ux = cx - bx, uy = cy - by, uz = cz - bz
        const vx = ax - bx, vy = ay - by, vz = az - bz
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
        n[3 * a] += nx; n[3 * a + 1] += ny; n[3 * a + 2] += nz
        n[3 * b] += nx; n[3 * b + 1] += ny; n[3 * b + 2] += nz
        n[3 * c] += nx; n[3 * c + 1] += ny; n[3 * c + 2] += nz
    }
    if (index) {
        const ix = index.array
        for (let i = 0, il = index.count; i < il; i += 3) add(ix[i], ix[i + 1], ix[i + 2])
    } else {
        for (let i = 0, il = position.count; i < il; i += 3) add(i, i + 1, i + 2)
    }
    // normalizeNormals: a zero vector stays zero (Vector3.normalize divides by length || 1)
    for (let i = 0; i < n.length; i += 3) {
        const l = Math.sqrt(n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2]) || 1
        n[i] /= l; n[i + 1] /= l; n[i + 2] /= l
    }
    normal.needsUpdate = true
}

/** Per geometry, the tangent sums of {@link computeTangentsFast}: reused each update (no garbage per frame). */
const tangentScratch = new WeakMap<BufferGeometry, {s: Float32Array, t: Float32Array, used: Uint8Array}>()

/**
 * Recomputes a geometry's `tangent` attribute in place from its positions, normals and uvs (three.js's
 * `computeTangents`, Lengyel's per-vertex tangents, ported to typed arrays: no Vector3 per vertex per call), so a
 * tangent-space normal map follows the deformed surface. Indexed or not. Without a plain tangent, normal and uv
 * attribute it changes nothing. A model's own tangents (MikkTSpace, as glTF's) differ a little from these: only the
 * parts that were deformed get them.
 */
export function computeTangentsFast(geometry: BufferGeometry) {
    const position = geometry.getAttribute('position') as BufferAttribute | undefined
    const normal = geometry.getAttribute('normal') as BufferAttribute | undefined
    const uv = geometry.getAttribute('uv') as BufferAttribute | undefined
    const tangent = geometry.getAttribute('tangent') as BufferAttribute | undefined
    const plain = (a: BufferAttribute | undefined, size: number) => !!a && !(a as any).isInterleavedBufferAttribute && a.itemSize === size && !a.normalized && a.array instanceof Float32Array
    if (!plain(position, 3) || !plain(normal, 3) || !plain(uv, 2) || !plain(tangent, 4)) return
    const count = position!.count
    const p = position!.array as Float32Array, n = normal!.array as Float32Array, u = uv!.array as Float32Array, out = tangent!.array as Float32Array
    let scratch = tangentScratch.get(geometry)
    if (!scratch || scratch.s.length !== 3 * count) tangentScratch.set(geometry, scratch = {s: new Float32Array(3 * count), t: new Float32Array(3 * count), used: new Uint8Array(count)})
    const s = scratch.s, t = scratch.t, used = scratch.used
    s.fill(0)
    t.fill(0)
    used.fill(0)
    const tri = (a: number, b: number, c: number) => {
        used[a] = used[b] = used[c] = 1
        const x1 = p[3 * b] - p[3 * a], y1 = p[3 * b + 1] - p[3 * a + 1], z1 = p[3 * b + 2] - p[3 * a + 2]
        const x2 = p[3 * c] - p[3 * a], y2 = p[3 * c + 1] - p[3 * a + 1], z2 = p[3 * c + 2] - p[3 * a + 2]
        const s1 = u[2 * b] - u[2 * a], t1 = u[2 * b + 1] - u[2 * a + 1]
        const s2 = u[2 * c] - u[2 * a], t2 = u[2 * c + 1] - u[2 * a + 1]
        const r = 1 / (s1 * t2 - s2 * t1)
        // degenerate uv triangles (coincident or colinear) are skipped, as three.js
        if (!isFinite(r)) return
        const sx = (x1 * t2 - x2 * t1) * r, sy = (y1 * t2 - y2 * t1) * r, sz = (z1 * t2 - z2 * t1) * r
        const tx = (x2 * s1 - x1 * s2) * r, ty = (y2 * s1 - y1 * s2) * r, tz = (z2 * s1 - z1 * s2) * r
        for (const v of [a, b, c]) {
            s[3 * v] += sx; s[3 * v + 1] += sy; s[3 * v + 2] += sz
            t[3 * v] += tx; t[3 * v + 1] += ty; t[3 * v + 2] += tz
        }
    }
    const index = geometry.index
    if (index) {
        const ix = index.array
        for (let i = 0, il = index.count; i < il; i += 3) tri(ix[i], ix[i + 1], ix[i + 2])
    } else {
        for (let i = 0; i < count; i += 3) tri(i, i + 1, i + 2)
    }
    // only the vertices of a triangle (as three.js: the others keep theirs)
    for (let v = 0; v < count; v++) {
        if (!used[v]) continue
        const nx = n[3 * v], ny = n[3 * v + 1], nz = n[3 * v + 2]
        const sx = s[3 * v], sy = s[3 * v + 1], sz = s[3 * v + 2]
        // Gram-Schmidt against the normal, then the handedness from the bitangent sum
        const d = nx * sx + ny * sy + nz * sz
        let ox = sx - nx * d, oy = sy - ny * d, oz = sz - nz * d
        const l = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1
        ox /= l; oy /= l; oz /= l
        const cx = ny * sz - nz * sy, cy = nz * sx - nx * sz, cz = nx * sy - ny * sx
        const w = cx * t[3 * v] + cy * t[3 * v + 1] + cz * t[3 * v + 2] < 0 ? -1 : 1
        out[4 * v] = ox; out[4 * v + 1] = oy; out[4 * v + 2] = oz; out[4 * v + 3] = w
    }
    tangent!.needsUpdate = true
}
