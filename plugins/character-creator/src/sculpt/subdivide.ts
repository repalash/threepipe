/** New points as fixed mixes of old ones: point `i` is the sum of `weight[k] * old[index[k]]` for k from `start[i]` to `start[i + 1]` */
export interface Stencils {
    start: Uint32Array
    index: Uint32Array
    weight: Float32Array
}

export interface QuadMesh {
    /** Number of points */
    points: number
    /** Four points for each quad */
    quads: Uint32Array
    /** Two numbers for each corner of each quad */
    uvs?: Float32Array
    /** The point on the other side of the face for each point, or the point itself where there is none */
    mirror?: Uint32Array
}

/**
 * One step of Catmull-Clark subdivision: each quad becomes four, and the surface smoother. The quads that come from quad `q`
 * are `4 * q` to `4 * q + 3`. It gives no places but {@link Stencils}: whatever moves the old points moves the new ones, also
 * the movements of sliders and expressions.
 */
export function subdivide({points: n, quads, uvs, mirror}: QuadMesh): QuadMesh & {stencils: Stencils} {
    const m = quads.length / 4, edgeOf = new Map<number, number>(), sides = new Uint32Array(4 * m)
    const ends: number[] = [], faces: number[] = [], many: number[] = []
    const key = (a: number, b: number) => a < b ? a * n + b : b * n + a
    for (let f = 0; f < m; f++) {
        for (let i = 0; i < 4; i++) {
            const a = quads[4 * f + i], b = quads[4 * f + (i + 1) % 4], k = key(a, b)
            let e = edgeOf.get(k)
            if (e === undefined) {
                edgeOf.set(k, e = many.length)
                ends.push(a, b)
                faces.push(f, -1)
                many.push(0)
            } else if (many[e] === 1) faces[2 * e + 1] = f
            many[e]++
            sides[4 * f + i] = e
        }
    }
    const E = many.length, total = n + E + m, rows: Map<number, number>[] = Array.from({length: total}, () => new Map())
    const add = (row: number, from: number, w: number) => rows[row].set(from, (rows[row].get(from) ?? 0) + w)
    const addFace = (row: number, f: number, w: number) => {
        for (let i = 0; i < 4; i++) add(row, quads[4 * f + i], w / 4)
    }
    const valence = new Uint16Array(n), border: number[][] = []
    for (const v of quads) valence[v]++
    for (let e = 0; e < E; e++) {
        const a = ends[2 * e], b = ends[2 * e + 1]
        if (many[e] === 2) {
            add(n + e, a, 0.25)
            add(n + e, b, 0.25)
            addFace(n + e, faces[2 * e], 0.25)
            addFace(n + e, faces[2 * e + 1], 0.25)
        } else {
            add(n + e, a, 0.5)
            add(n + e, b, 0.5)
            ;(border[a] ??= []).push(b)
            ;(border[b] ??= []).push(a)
        }
    }
    for (let v = 0; v < n; v++) {
        if (!valence[v]) add(v, v, 1)
        else if (border[v]) {
            // the edge of the mesh is a curve of its own
            if (border[v].length === 2) for (const o of border[v]) add(v, o, 0.125)
            add(v, v, border[v].length === 2 ? 0.75 : 1)
        } else add(v, v, (valence[v] - 3) / valence[v])
    }
    for (let f = 0; f < m; f++) {
        addFace(n + E + f, f, 1)
        for (let i = 0; i < 4; i++) {
            const v = quads[4 * f + i], k = valence[v]
            if (!border[v]) addFace(v, f, 1 / (k * k))
        }
    }
    for (let e = 0; e < E; e++) {
        for (const v of [ends[2 * e], ends[2 * e + 1]]) {
            if (border[v]) continue
            const w = 1 / (valence[v] * valence[v]) // 2 / k of the mean of the middles of its k edges
            add(v, ends[2 * e], w)
            add(v, ends[2 * e + 1], w)
        }
    }
    const start = new Uint32Array(total + 1)
    rows.forEach((r, i) => start[i + 1] = start[i] + r.size)
    const index = new Uint32Array(start[total]), weight = new Float32Array(start[total])
    rows.forEach((r, i) => {
        let k = start[i]
        for (const [from, w] of r) {
            index[k] = from
            weight[k++] = w
        }
    })
    const out = new Uint32Array(16 * m), uv = uvs && new Float32Array(32 * m)
    for (let f = 0; f < m; f++) {
        for (let i = 0; i < 4; i++) {
            const before = (i + 3) % 4, o = 4 * (4 * f + i)
            out.set([quads[4 * f + i], n + sides[4 * f + i], n + E + f, n + sides[4 * f + before]], o)
            if (!uvs || !uv) continue
            for (let c = 0; c < 2; c++) {
                const at = (j: number) => uvs[8 * f + 2 * (j % 4) + c]
                uv[2 * o + c] = at(i)
                uv[2 * o + 2 + c] = (at(i) + at(i + 1)) / 2
                uv[2 * o + 4 + c] = (at(0) + at(1) + at(2) + at(3)) / 4
                uv[2 * o + 6 + c] = (at(i) + at(before)) / 2
            }
        }
    }
    let other: Uint32Array | undefined
    if (mirror) {
        other = Uint32Array.from({length: total}, (_, i) => i)
        other.set(mirror)
        for (let e = 0; e < E; e++) other[n + e] = n + (edgeOf.get(key(mirror[ends[2 * e]], mirror[ends[2 * e + 1]])) ?? e)
        // a quad by two corners that lie across
        const across = new Map<number, number>()
        for (let f = 0; f < m; f++) for (let i = 0; i < 2; i++) across.set(key(quads[4 * f + i], quads[4 * f + i + 2]), f)
        for (let f = 0; f < m; f++) other[n + E + f] = n + E + (across.get(key(mirror[quads[4 * f]], mirror[quads[4 * f + 2]])) ?? f)
    }
    return {points: total, quads: out, uvs: uv, mirror: other, stencils: {start, index, weight}}
}

/** The new points from the places of the old ones, x y z for each */
export function applyStencils<T extends Float32Array>({start, index, weight}: Stencils, from: ArrayLike<number>, to: T): T {
    for (let i = 0, n = start.length - 1; i < n; i++) {
        let x = 0, y = 0, z = 0
        for (let k = start[i], end = start[i + 1]; k < end; k++) {
            const o = 3 * index[k], w = weight[k]
            x += w * from[o]
            y += w * from[o + 1]
            z += w * from[o + 2]
        }
        to[3 * i] = x
        to[3 * i + 1] = y
        to[3 * i + 2] = z
    }
    return to
}
