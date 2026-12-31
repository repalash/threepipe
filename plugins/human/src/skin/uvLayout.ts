import type {BufferAttribute, BufferGeometry, InterleavedBufferAttribute} from 'threepipe'

export interface UvLayout {
    /** `uv * scale + offset` is in 0 to 1 for the whole mesh. Identity when the UVs are in 0 to 1 already. */
    scale: [number, number]
    offset: [number, number]
    /** Share of the used UV area that more than one triangle covers, like the two halves of a mirrored face. */
    overlap: number
    /** Share of the 0 to 1 square that is used */
    coverage: number
}

const GRID = 256
const EPS = 1e-3

/**
 * Checks that every point of a mesh has its own place in UV space, which a map of the light on the mesh needs. UVs
 * outside 0 to 1 (a texture that repeats) are fitted into it.
 */
export function analyzeUvs(geometry: Pick<BufferGeometry, 'index' | 'attributes'>, name = 'uv'): UvLayout | null {
    const uv = geometry.attributes[name] as BufferAttribute | InterleavedBufferAttribute | undefined
    if (!uv?.count) return null
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity
    for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i), v = uv.getY(i)
        u0 = Math.min(u0, u)
        u1 = Math.max(u1, u)
        v0 = Math.min(v0, v)
        v1 = Math.max(v1, v)
    }
    if (!(u1 - u0 > 1e-9 && v1 - v0 > 1e-9)) return null
    const inside = u0 > -EPS && v0 > -EPS && u1 < 1 + EPS && v1 < 1 + EPS
    const pad = 2 / GRID
    const scale: [number, number] = inside ? [1, 1] : [(1 - 2 * pad) / (u1 - u0), (1 - 2 * pad) / (v1 - v0)]
    const offset: [number, number] = inside ? [0, 0] : [pad - u0 * scale[0], pad - v0 * scale[1]]

    const count = new Uint8Array(GRID * GRID)
    const index = geometry.index
    const n = index ? index.count : uv.count
    const x = [0, 0, 0], y = [0, 0, 0]
    for (let t = 0; t + 2 < n; t += 3) {
        for (let k = 0; k < 3; k++) {
            const i = index ? index.getX(t + k) : t + k
            x[k] = (uv.getX(i) * scale[0] + offset[0]) * GRID
            y[k] = (uv.getY(i) * scale[1] + offset[1]) * GRID
        }
        fillTriangle(count, x, y)
    }
    let used = 0, twice = 0
    for (const c of count) {
        if (c) used++
        if (c > 1) twice++
    }
    return {scale, offset, overlap: used ? twice / used : 0, coverage: used / count.length}
}

/** Counts the triangle in the cells with their centre in it. A centre on an edge that two triangles share counts once. */
function fillTriangle(count: Uint8Array, x: number[], y: number[]) {
    const area = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0])
    if (Math.abs(area) < 1e-12) return
    const [a, b, c] = area > 0 ? [0, 1, 2] : [0, 2, 1] // counterclockwise
    const j0 = Math.max(0, Math.floor(Math.min(...y))), j1 = Math.min(GRID - 1, Math.floor(Math.max(...y)))
    const i0 = Math.max(0, Math.floor(Math.min(...x))), i1 = Math.min(GRID - 1, Math.floor(Math.max(...x)))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = i + 0.5, py = j + 0.5
        if (inEdge(x[a], y[a], x[b], y[b], px, py) && inEdge(x[b], y[b], x[c], y[c], px, py) && inEdge(x[c], y[c], x[a], y[a], px, py)) {
            const k = j * GRID + i
            if (count[k] < 255) count[k]++
        }
    }
}

/** Left of the edge, or on it for the edges that go down or left: of two triangles that share it, one has the point. */
function inEdge(ax: number, ay: number, bx: number, by: number, px: number, py: number) {
    const e = (bx - ax) * (py - ay) - (by - ay) * (px - ax)
    return e > 0 || e === 0 && (by < ay || by === ay && bx < ax)
}
