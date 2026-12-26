import {BufferAttribute, BufferGeometry, Float16BufferAttribute, InterleavedBufferAttribute, Matrix4, Vector3} from 'three'

/**
 * One rectangle of a hotspot texture: a panel with finished edges on all four sides that is used whole, not tiled.
 * Coordinates are fractions (0–1) of the texture, with the origin at the top left of the image (as in an image editor).
 */
export interface HotspotRect {
    /** Left edge, from the left of the image (0–1) */
    x: number
    /** Top edge, from the top of the image (0–1) */
    y: number
    /** Width (0–1 of the image width) */
    w: number
    /** Height (0–1 of the image height) */
    h: number
    /**
     * The rectangle can be used turned by 90° (its content has no up direction).
     * Default: {@link HotspotLayout.rotate}, which defaults to true.
     */
    rotate?: boolean
    /**
     * The rectangle is a row of a trim sheet: it tiles along u, and a long thin face is laid along it with u past 1
     * (the texture's wrapS must be RepeatWrapping). Only a row as wide as the texture can tile (wrapping repeats the
     * whole width): a row as wide as the texture tiles unless this is false.
     */
    tile?: boolean
    /** Optional name, for UIs and debugging */
    name?: string
}

/**
 * The rectangles of a hotspot texture, and the size the texture covers in the world.
 * Saved on a material in `material.userData.hotspotLayout` by {@link HotspotUVPlugin}.
 */
export interface HotspotLayout {
    rects: HotspotRect[]
    /**
     * Size in world units that the whole texture (0–1 UV) covers: a number for a square texture, or `[width, height]`.
     * A face is matched to a rectangle of about its own size, so the texel density stays the same everywhere.
     * Default 1.
     */
    worldSize?: number | [number, number]
    /**
     * Inset of every rectangle, in UV units (0–1), so that mip-maps of the neighbouring rectangles do not bleed in.
     * For example 4 / 2048 for 4 pixels of a 2048 texture. Default 0.
     */
    padding?: number
    /** Default of {@link HotspotRect.rotate}. Default true. */
    rotate?: boolean
}

export interface HotspotUVOptions {
    /**
     * A face joins an island while its normal is within this angle (degrees) of the island's first face, so islands
     * are flat. Curved surfaces become one island per facet, as in a hard surface workflow. Default 10.
     */
    angle?: number
    /**
     * `'world'`: the texture's up points to the world up on walls (and floors get the wide side of the rectangle along
     * their longer side). `'fit'`: only the shape of the face counts. Default `'world'`.
     */
    orientation?: 'world' | 'fit'
    /** The world up direction, for `orientation: 'world'`. Default +Y. */
    up?: Vector3
    /**
     * Transform from geometry space to world space (usually `mesh.matrixWorld`). Sizes and the up direction are measured
     * after it. Default identity.
     */
    matrix?: Matrix4
    /**
     * Only the triangles of these material indices (`geometry.groups[].materialIndex`) are mapped, the others keep their
     * UVs. A geometry without groups has material index 0. Default: all triangles.
     */
    materialIndices?: number[]
    /** The UV attribute to write. Default `'uv'`. */
    uvAttribute?: string
    /**
     * `flipY` of the textures the UVs are for: true for images loaded with three.js loaders (v = 0 at the bottom),
     * false for glTF textures (v = 0 at the top). Default true.
     */
    flipY?: boolean
    /** Overrides {@link HotspotLayout.worldSize} */
    worldSize?: number | [number, number]
    /** Overrides {@link HotspotLayout.padding} */
    padding?: number
    /**
     * Rectangles whose aspect ratio is within this fraction of the best match are all candidates, and the one of the
     * closest size wins. 0 picks the closest aspect ratio only. Default 0.2.
     */
    aspectTolerance?: number
    /** Candidates whose size is within this fraction of the best size are equal, one of them is picked at random. Default 0.1. */
    sizeTolerance?: number
    /** Seed of the random choices, the same seed gives the same UVs. Default 1. */
    seed?: number
    /**
     * Turn the rectangles at random by 180° (and by 90° when the face and the rectangle are square) for variation.
     * Only rectangles that can rotate. Default false.
     */
    randomRotation?: boolean
    /**
     * Use the tiling rows of the layout (see {@link HotspotRect.tile}) for long thin islands that no rectangle fits, and
     * for chains of islands. False makes them rectangles like the others. Default true.
     */
    trims?: boolean
    /**
     * Islands of the same height that share their end edges (the facets of a cylinder's band, the sides around a slab,
     * a bevel around a top) are laid one after the other along a row, so the texture runs on without a break; a closed
     * loop gets a whole number of repeats. Only when no rectangle fits the whole chain. Default true.
     */
    chains?: boolean
    /** A row is used only when its world height is within this factor of the island's height (unless the layout has only rows). Default 2. */
    trimFit?: number
    /** Distance under which two vertices are the same point, to find the edges faces share. Default 1e-6 of the size. */
    weldTolerance?: number
}

/** An island: connected triangles that are about coplanar, mapped to one rectangle */
export interface HotspotIsland {
    /** Triangle indices (index / 3, or vertex / 3 for a non-indexed geometry) */
    triangles: number[]
    /** Area weighted normal, in world space */
    normal: Vector3
    /** World size along the texture's u direction */
    width: number
    /** World size along the texture's v direction */
    height: number
    /** Index of the rectangle in the layout */
    rect: number
    /** Quarter turns (clockwise) of the island in the rectangle, 0–3. Odd when the rectangle is used turned. */
    turns: number
    /** Set when the island is laid along a tiling row: its chain (-1 for an island alone) and the u per world unit */
    trim?: {chain: number, uScale: number}
}

export interface HotspotUVResult {
    /** A new geometry with the UVs. The input geometry is not changed. */
    geometry: BufferGeometry
    islands: HotspotIsland[]
}

/**
 * Hotspot UV mapping: splits the (selected) triangles into flat islands and maps each island to the rectangle of the
 * layout that matches its aspect ratio and world size best, so the edges of every face get the edge detail of the
 * texture. No unwrapping, baking or unique texture.
 *
 * Returns a new geometry. Vertices shared by two islands are split (a UV seam), the other attributes are copied, and
 * a `tangent` attribute is computed again when the input has one. Triangle order, groups and the draw range are kept.
 *
 * Method from the HotSpot tool of DreamUV by Bram Eulaers (CC0, https://github.com/leukbaars/DreamUV): find islands,
 * fit a rectangle to each, turn it to the world up, pick the rectangles of the closest aspect ratio, of those the
 * closest size, and one at random of equal ones. Differences: islands are flat (angle to the first face, there is no
 * conformal unwrap), the rectangle fit is the minimum area one (rotating calipers), and aspect ratio and size are
 * compared as ratios (log), with tolerances instead of rounding to whole numbers.
 */
export function hotspotUV(geometry: BufferGeometry, layout: HotspotLayout, options: HotspotUVOptions = {}): HotspotUVResult {
    // the usable rectangles, and their indices in layout.rects
    const rectIndex: number[] = []
    const rects = (layout.rects || []).filter((r, i) => r.w > 0 && r.h > 0 && rectIndex.push(i))
    if (!rects.length) throw new Error('hotspotUV: the layout has no rectangles')
    const position = geometry.getAttribute('position') as BufferAttribute | InterleavedBufferAttribute | undefined
    if (!position) throw new Error('hotspotUV: the geometry has no position attribute')

    const angle = options.angle ?? 10
    const orientation = options.orientation ?? 'world'
    const up = (options.up ?? new Vector3(0, 1, 0)).clone().normalize()
    const uvName = options.uvAttribute ?? 'uv'
    const flipY = options.flipY ?? true
    const worldSize = options.worldSize ?? layout.worldSize ?? 1
    const [worldW, worldH] = typeof worldSize === 'number' ? [worldSize, worldSize] : worldSize
    if (!(worldW > 0 && worldH > 0)) throw new Error('hotspotUV: worldSize must be greater than 0')
    const padding = Math.max(0, options.padding ?? layout.padding ?? 0)
    const aspectSlack = Math.log(1 + Math.max(0, options.aspectTolerance ?? 0.2))
    const sizeSlack = Math.log(1 + Math.max(0, options.sizeTolerance ?? 0.1))
    const random = mulberry32(options.seed ?? 1)
    const layoutRotate = layout.rotate ?? true

    const index = geometry.index
    const cornerCount = index ? index.count : position.count
    const triCount = Math.floor(cornerCount / 3)
    const vertexOf = (corner: number) => index ? index.getX(corner) : corner

    // world positions
    const vertexCount = position.count
    const wp = new Float64Array(vertexCount * 3)
    const v = new Vector3()
    for (let i = 0; i < vertexCount; i++) {
        v.fromBufferAttribute(position, i)
        if (options.matrix) v.applyMatrix4(options.matrix)
        wp[i * 3] = v.x; wp[i * 3 + 1] = v.y; wp[i * 3 + 2] = v.z
    }
    /** The extent of the world positions of the vertices `ids` along u and v */
    const frameOf = (fu: Vector3, fv: Vector3, ids: number[]) => {
        let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity
        for (const id of ids) {
            const x = wp[id * 3], y = wp[id * 3 + 1], z = wp[id * 3 + 2]
            const pu = x * fu.x + y * fu.y + z * fu.z, pv = x * fv.x + y * fv.y + z * fv.z
            if (pu < uMin) uMin = pu
            if (pu > uMax) uMax = pu
            if (pv < vMin) vMin = pv
            if (pv > vMax) vMax = pv
        }
        return {u: fu, v: fv, uMin, vMin, width: uMax - uMin, height: vMax - vMin}
    }
    // a mirroring transform turns the winding, the front of a face is then the other side
    const mirrored = options.matrix ? options.matrix.determinant() < 0 : false

    // weld: the same point gets the same id, whatever its other attributes (normals, old UVs) are
    // the size of the geometry from its extent on each axis, so moving it far from the origin changes nothing
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < wp.length; i++) {
        const axis = i % 3
        if (wp[i] < lo[axis]) lo[axis] = wp[i]
        if (wp[i] > hi[axis]) hi[axis] = wp[i]
    }
    const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 0)
    const tolerance = options.weldTolerance ?? (size * 1e-6 || 1e-9)
    const weld = new Int32Array(vertexCount)
    {
        const ids = new Map<string, number>()
        for (let i = 0; i < vertexCount; i++) {
            const key = Math.round(wp[i * 3] / tolerance) + '_' + Math.round(wp[i * 3 + 1] / tolerance) + '_' + Math.round(wp[i * 3 + 2] / tolerance)
            let id = ids.get(key)
            if (id === undefined) {
                id = ids.size
                ids.set(key, id)
            }
            weld[i] = id
        }
    }

    // the triangles to map
    const selected = new Uint8Array(triCount)
    if (options.materialIndices) {
        const indices = options.materialIndices
        if (!geometry.groups.length) {
            if (indices.includes(0)) selected.fill(1)
        } else {
            for (const group of geometry.groups) {
                if (!indices.includes(group.materialIndex ?? 0)) continue
                const end = Math.min(triCount, Math.floor((group.start + group.count) / 3))
                for (let t = Math.floor(group.start / 3); t < end; t++) selected[t] = 1
            }
        }
    } else selected.fill(1)

    // face normals and areas
    const normals = new Float64Array(triCount * 3)
    const areas = new Float64Array(triCount)
    for (let t = 0; t < triCount; t++) {
        const a = vertexOf(t * 3) * 3, b = vertexOf(t * 3 + 1) * 3, c = vertexOf(t * 3 + 2) * 3
        const e1x = wp[b] - wp[a], e1y = wp[b + 1] - wp[a + 1], e1z = wp[b + 2] - wp[a + 2]
        const e2x = wp[c] - wp[a], e2y = wp[c + 1] - wp[a + 1], e2z = wp[c + 2] - wp[a + 2]
        let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x
        const len = Math.hypot(nx, ny, nz)
        areas[t] = len / 2
        if (len > 0) {
            const s = (mirrored ? -1 : 1) / len
            nx *= s; ny *= s; nz *= s
        }
        normals[t * 3] = nx; normals[t * 3 + 1] = ny; normals[t * 3 + 2] = nz
    }
    const degenerate = (t: number) => areas[t] <= tolerance * tolerance

    // edges shared by the selected triangles
    const edgeTris = new Map<string, number[]>()
    const edgeKey = (t: number, k: number) => {
        const a = weld[vertexOf(t * 3 + k)], b = weld[vertexOf(t * 3 + (k + 1) % 3)]
        return a < b ? a + '_' + b : b + '_' + a
    }
    for (let t = 0; t < triCount; t++) {
        if (!selected[t]) continue
        for (let k = 0; k < 3; k++) {
            const key = edgeKey(t, k)
            const list = edgeTris.get(key)
            if (list) list.push(t)
            else edgeTris.set(key, [t])
        }
    }

    // islands: grow from a triangle while the normals stay within the angle of the first one
    const islandOf = new Int32Array(triCount).fill(-1)
    const islandTris: number[][] = []
    // less a rounding margin: coplanar faces have normals whose dot product can be 1 - 2e-16 (angle 0 must join them)
    const cosAngle = Math.cos(angle * Math.PI / 180) - 1e-9
    for (let seed = 0; seed < triCount; seed++) {
        if (!selected[seed] || islandOf[seed] >= 0 || degenerate(seed)) continue
        const id = islandTris.length
        const tris = [seed]
        islandOf[seed] = id
        const sx = normals[seed * 3], sy = normals[seed * 3 + 1], sz = normals[seed * 3 + 2]
        for (const t of tris) { // grows while it is iterated
            for (let k = 0; k < 3; k++) {
                for (const n of edgeTris.get(edgeKey(t, k))!) {
                    if (islandOf[n] >= 0 || degenerate(n)) continue
                    if (normals[n * 3] * sx + normals[n * 3 + 1] * sy + normals[n * 3 + 2] * sz < cosAngle) continue
                    islandOf[n] = id
                    tris.push(n)
                }
            }
        }
        islandTris.push(tris)
    }
    // degenerate triangles join an island they touch, or get one of their own
    for (let changed = true; changed;) {
        changed = false
        for (let t = 0; t < triCount; t++) {
            if (!selected[t] || islandOf[t] >= 0) continue
            for (let k = 0; k < 3 && islandOf[t] < 0; k++) {
                for (const n of edgeTris.get(edgeKey(t, k))!) {
                    if (islandOf[n] < 0) continue
                    islandOf[t] = islandOf[n]
                    islandTris[islandOf[n]].push(t)
                    changed = true
                    break
                }
            }
        }
    }
    for (let t = 0; t < triCount; t++) {
        if (!selected[t] || islandOf[t] >= 0) continue
        islandOf[t] = islandTris.length
        islandTris.push([t])
    }

    // rows as wide as the texture tile along u (the rows of a trim sheet), unless their tile is false; with trims off
    // they are rectangles like the others
    const useTrims = options.trims ?? true
    // (wrapping repeats the whole width, so a narrower rectangle cannot tile)
    const isRow = (r: HotspotRect) => useTrims && isTilingRow(r)
    const rows = rects.flatMap((r, i) => isRow(r) ? [i] : [])
    const trimFit = Math.log(Math.max(1, options.trimFit ?? 2))

    // the placements a rectangle can have: as it is, and turned by 90°
    const placements: {rect: number, turned: boolean, logAspect: number, logArea: number}[] = []
    rects.forEach((r, i) => {
        if (isRow(r)) return
        const rw = r.w * worldW, rh = r.h * worldH
        const logArea = Math.log(rw * rh)
        placements.push({rect: i, turned: false, logAspect: Math.log(rw / rh), logArea})
        if (r.rotate ?? layoutRotate) placements.push({rect: i, turned: true, logAspect: Math.log(rh / rw), logArea})
    })
    const eps = 1e-9
    const bestAspectError = (logAspect: number) => placements.reduce((m, p) => Math.min(m, Math.abs(p.logAspect - logAspect)), Infinity)
    /** The height of a row inside its padding (v is laid over it), in UV units */
    const rowHeight = (r: HotspotRect) => Math.max(r.h - 2 * Math.min(padding, r.h / 2), eps)
    /** The row whose world height is closest to `height` (within trimFit unless forced), of equal ones one at random */
    const pickRow = (height: number, force: boolean, candidates = rows) => {
        const errors = candidates.map(i => Math.abs(Math.log(rowHeight(rects[i]) * worldH) - Math.log(Math.max(height, eps))))
        const best = Math.min(...errors)
        if (!candidates.length || !force && best > trimFit + eps) return -1
        const equal = candidates.filter((_, k) => errors[k] <= best + sizeSlack + eps)
        return equal[Math.min(equal.length - 1, Math.floor(random() * equal.length))]
    }

    // 1. a frame (the texture's u and v directions in world space) for every island
    interface Frame {u: Vector3, v: Vector3, uMin: number, vMin: number, width: number, height: number}
    const islandData: {tris: number[], normal: Vector3, frame: Frame, vertexIds: number[]}[] = []
    const n = new Vector3(), upInPlane = new Vector3(), bx = new Vector3(), by = new Vector3()
    for (const tris of islandTris) {
        n.set(0, 0, 0)
        for (const t of tris) n.add(v.set(normals[t * 3], normals[t * 3 + 1], normals[t * 3 + 2]).multiplyScalar(areas[t]))
        if (n.lengthSq() === 0) n.set(normals[tris[0] * 3], normals[tris[0] * 3 + 1], normals[tris[0] * 3 + 2])
        if (n.lengthSq() === 0) n.copy(up)
        n.normalize()

        // a basis of the plane, by along the world up when the face is not horizontal
        upInPlane.copy(up).addScaledVector(n, -n.dot(up))
        const horizontal = upInPlane.length() < 0.1 // within ~6° of a floor or a ceiling
        if (upInPlane.lengthSq() > 1e-12) by.copy(upInPlane).normalize()
        else by.set(1, 0, 0).addScaledVector(n, -n.x).normalize()
        if (by.lengthSq() === 0) by.set(0, 0, 1).addScaledVector(n, -n.z).normalize()
        bx.crossVectors(by, n)

        // the vertices of the island in the plane
        const vertexIds: number[] = []
        const seen = new Set<number>()
        for (const t of tris) for (let k = 0; k < 3; k++) {
            const id = vertexOf(t * 3 + k)
            if (seen.has(id)) continue
            seen.add(id)
            vertexIds.push(id)
        }
        const points = vertexIds.map(id => {
            v.set(wp[id * 3], wp[id * 3 + 1], wp[id * 3 + 2])
            return [v.dot(bx), v.dot(by)] as [number, number]
        })
        const [ax, ay] = minAreaRectAxis(points)
        // the rectangle's axes in 3D: a, and b = a turned by 90° in the plane (a × b = n)
        const a = bx.clone().multiplyScalar(ax).addScaledVector(by, ay)
        const b = bx.clone().multiplyScalar(-ay).addScaledVector(by, ax)

        // the four ways to lay the texture on it, all with u × v = n (not mirrored)
        const frameOptions = [[a, b], [b, a.clone().negate()], [a.clone().negate(), b.clone().negate()], [b.clone().negate(), a]]
            .map(([fu, fv]) => frameOf(fu, fv, vertexIds))
        let frame = frameOptions[0]
        const wide = (f: Frame) => f.width >= f.height * (1 - 1e-9)
        if (orientation === 'world' && !horizontal) {
            for (const f of frameOptions) if (f.v.dot(up) > frame.v.dot(up) + 1e-9) frame = f
        } else {
            // the wide side along u, then (for floors in world mode) u closest to the world x, else the first
            const worldX = new Vector3(1, 0, 0)
            frame = frameOptions.find(wide)!
            if (orientation === 'world') {
                for (const f of frameOptions) if (wide(f) && f.u.dot(worldX) > frame.u.dot(worldX) + 1e-9) frame = f
            }
        }
        islandData.push({tris, normal: n.clone(), frame, vertexIds})
    }

    // what each island gets: a rectangle (with quarter turns), or a trim row (u0 = u at uMin, uScale = u per world unit)
    const rectOf = new Int32Array(islandData.length).fill(-1)
    const turnsOf = new Int8Array(islandData.length)
    const trimOf: ({row: number, u0: number, uScale: number, chain: number} | undefined)[] = []
    const frames: Frame[] = islandData.map(d => d.frame)

    // 2. chains: islands of the same height that share the edge at the end of one (uMax) and the start of the next
    // (uMin), with the same up, are laid one after the other along a trim row (a cylinder's band, the sides of a slab);
    // a closed loop gets a whole number of repeats, so it has no seam
    let chainCount = 0
    if (rows.length && (options.chains ?? true)) {
        const endTolerance = (f: Frame) => Math.max(f.width, f.height) * 1e-4 + tolerance * 4
        const ends = frames.map((f, i) => {
            const start = new Set<number>(), end = new Set<number>()
            const tol = endTolerance(f)
            for (const id of islandData[i].vertexIds) {
                v.set(wp[id * 3], wp[id * 3 + 1], wp[id * 3 + 2])
                const pu = v.dot(f.u) - f.uMin
                if (pu <= tol) start.add(weld[id])
                if (pu >= f.width - tol) end.add(weld[id])
            }
            return {start, end}
        })
        const byStart = new Map<number, number[]>()
        ends.forEach((e, i) => e.start.forEach(w => {
            const list = byStart.get(w)
            if (list) list.push(i)
            else byStart.set(w, [i])
        }))
        const next = new Int32Array(frames.length).fill(-1), prev = new Int32Array(frames.length).fill(-1)
        const ambiguous = new Uint8Array(frames.length)
        frames.forEach((f, i) => {
            const counts = new Map<number, number>()
            ends[i].end.forEach(w => byStart.get(w)?.forEach(j => j !== i && counts.set(j, (counts.get(j) ?? 0) + 1)))
            const found = [...counts].filter(([j, c]) => {
                const g = frames[j]
                return c >= 2 && f.v.dot(g.v) > 0.9 && Math.abs(f.height - g.height) <= 0.02 * Math.max(f.height, g.height)
            }).map(([j]) => j)
            if (found.length !== 1) return
            const j = found[0]
            if (prev[j] >= 0) ambiguous[j] = 1
            next[i] = j
            prev[j] = i
        })
        // a join is kept only when it is the only one into and out of both islands
        frames.forEach((_, j) => {
            if (!ambiguous[j]) return
            for (let i = 0; i < frames.length; i++) if (next[i] === j) next[i] = -1
            prev[j] = -1
        })
        const visited = new Uint8Array(frames.length)
        const walk = (first: number) => {
            const chain = [first]
            visited[first] = 1
            for (let i = next[first]; i >= 0 && !visited[i]; i = next[i]) {
                chain.push(i)
                visited[i] = 1
            }
            return chain
        }
        const chains: {islands: number[], closed: boolean}[] = []
        for (let i = 0; i < frames.length; i++) if (prev[i] < 0 && !visited[i]) chains.push({islands: walk(i), closed: false})
        for (let i = 0; i < frames.length; i++) if (!visited[i]) chains.push({islands: walk(i), closed: true}) // loops
        for (const chain of chains) {
            if (chain.islands.length < 2) continue
            const length = chain.islands.reduce((sum, i) => sum + frames[i].width, 0)
            const height = chain.islands.reduce((sum, i) => sum + frames[i].height, 0) / chain.islands.length
            // a rectangle that fits the whole chain wins, so short runs stay panels
            if (placements.length && bestAspectError(Math.log(length / Math.max(height, eps))) <= aspectSlack) continue
            const row = pickRow(height, !placements.length)
            if (row < 0) continue
            const r = rects[row]
            let uScale = rowHeight(r) * worldH / Math.max(height, eps) / worldW // even scale: the height fills the row inside its padding
            if (chain.closed) uScale = Math.max(1, Math.round(length * uScale)) / length // whole repeats around a loop
            let u0 = random()
            for (const i of chain.islands) {
                trimOf[i] = {row, u0, uScale, chain: chainCount}
                u0 += frames[i].width * uScale
            }
            chainCount++
        }
    }

    // 3. the other islands: the rectangle of the closest aspect ratio (with a tolerance), of those the closest size, of
    // equal ones one at random; a long thin island that no rectangle fits gets a trim row along its long side
    for (let i = 0; i < islandData.length; i++) {
        if (trimOf[i]) continue
        let frame = frames[i]
        const width = Math.max(frame.width, eps), height = Math.max(frame.height, eps)
        const logAspect = Math.log(width / height), logArea = Math.log(width * height)
        const bestAspect = bestAspectError(logAspect)
        if (rows.length && (!placements.length || bestAspect > aspectSlack)) {
            // the long side along u: turn the frame by 90° (u × v stays n), only onto rows that can rotate (a row with
            // an up direction, like the leaks of a decal atlas, stays upright)
            const turnable = rows.filter(k => rects[k].rotate ?? layoutRotate)
            let candidates = rows
            if (frame.height > frame.width && turnable.length) {
                frame = frameOf(frame.v.clone(), frame.u.clone().negate(), islandData[i].vertexIds)
                frames[i] = frame
                candidates = turnable
            }
            const row = pickRow(frame.height, !placements.length, candidates)
            if (row >= 0) {
                const r = rects[row]
                trimOf[i] = {row, u0: random(), uScale: rowHeight(r) * worldH / Math.max(frame.height, eps) / worldW, chain: -1}
                continue
            }
            frame = frames[i] = islandData[i].frame // no row fits: a rectangle after all
        }
        const aspectError = placements.map(p => Math.abs(p.logAspect - logAspect))
        const byAspect = placements.filter((_, k) => aspectError[k] <= bestAspect + aspectSlack + eps)
        const sizeError = byAspect.map(p => Math.abs(p.logArea - logArea))
        const bestSize = Math.min(...sizeError)
        const equalSize = byAspect.filter((_, k) => sizeError[k] <= bestSize + sizeSlack + eps)
        // of equal ones, the rectangles as they are come first: turning one loses the up direction of the layout, so a
        // rectangle is turned only when no rectangle as it is matches as well (randomRotation turns them on purpose)
        const unturned = equalSize.filter(p => !p.turned)
        const candidates = unturned.length ? unturned : equalSize
        const pick = candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))]
        const rect = rects[pick.rect]

        let turns = pick.turned ? 1 : 0
        if (options.randomRotation && (rect.rotate ?? layoutRotate)) {
            const square = Math.abs(logAspect) <= aspectSlack && Math.abs(placements.find(p => p.rect === pick.rect)!.logAspect) <= aspectSlack
            turns += square ? Math.floor(random() * 4) : Math.floor(random() * 2) * 2
            turns %= 4
        }
        rectOf[i] = pick.rect
        turnsOf[i] = turns
    }

    const islands: HotspotIsland[] = islandData.map((d, i) => {
        const trim = trimOf[i]
        return {
            triangles: d.tris, normal: d.normal, width: frames[i].width, height: frames[i].height,
            rect: rectIndex[trim ? trim.row : rectOf[i]], turns: turnsOf[i],
            ...trim ? {trim: {chain: trim.chain, uScale: trim.uScale}} : {},
        }
    })

    // new vertices: one per (vertex, island), so islands do not share UVs
    const newSource: number[] = []
    const newIsland: number[] = []
    const vertexKey = new Map<number, number>()
    const islandSlots = islandTris.length + 1
    const newIndex = new Uint32Array(cornerCount)
    for (let corner = 0; corner < cornerCount; corner++) {
        const source = vertexOf(corner)
        const t = Math.floor(corner / 3)
        const island = t < triCount ? islandOf[t] : -1
        const key = source * islandSlots + island + 1
        let id = vertexKey.get(key)
        if (id === undefined) {
            id = newSource.length
            newSource.push(source)
            newIsland.push(island)
            vertexKey.set(key, id)
        }
        newIndex[corner] = id
    }
    if (!index) {
        // a non-indexed geometry stays non-indexed: every corner is its own vertex, in the same order
        for (let i = cornerCount; i < vertexCount; i++) {
            newSource.push(i)
            newIsland.push(-1)
        }
    }

    const result = new BufferGeometry()
    result.name = geometry.name
    for (const name of Object.keys(geometry.attributes)) {
        // the tangents follow 'uv', they are computed again below when it changes
        if (name === uvName || name === 'tangent' && uvName === 'uv') continue
        result.setAttribute(name, remapAttribute(geometry.attributes[name] as BufferAttribute | InterleavedBufferAttribute, newSource))
    }
    for (const name of Object.keys(geometry.morphAttributes) as (keyof typeof geometry.morphAttributes)[]) {
        result.morphAttributes[name] = geometry.morphAttributes[name]!.map(attr => remapAttribute(attr, newSource))
    }
    result.morphTargetsRelative = geometry.morphTargetsRelative

    // the UVs, float, the old ones kept for the triangles that are not mapped
    const oldUv = geometry.getAttribute(uvName) as BufferAttribute | InterleavedBufferAttribute | undefined
    const uv = new Float32Array(newSource.length * 2)
    for (let i = 0; i < newSource.length; i++) {
        const island = newIsland[i]
        const source = newSource[i]
        if (island < 0) {
            if (oldUv) {
                uv[i * 2] = oldUv.getX(source)
                uv[i * 2 + 1] = oldUv.getY(source)
            }
            continue
        }
        const f = frames[island]
        v.set(wp[source * 3], wp[source * 3 + 1], wp[source * 3 + 2])
        const s = f.width > 0 ? (v.dot(f.u) - f.uMin) / f.width : 0.5
        const t = f.height > 0 ? (v.dot(f.v) - f.vMin) / f.height : 0.5
        const trim = trimOf[island]
        if (trim) {
            // along the row, tiling (u past 1 repeats the row, the texture's wrapS is RepeatWrapping)
            const r = rects[trim.row]
            const py = Math.min(padding, r.h / 2)
            const imageY = r.y + r.h - py - t * (r.h - 2 * py)
            uv[i * 2] = trim.u0 + s * f.width * trim.uScale
            uv[i * 2 + 1] = flipY ? 1 - imageY : imageY
            continue
        }
        // clockwise quarter turns in the rectangle (s right, t up)
        const turns = turnsOf[island]
        const [rs, rt] = turns === 0 ? [s, t] : turns === 1 ? [t, 1 - s] : turns === 2 ? [1 - s, 1 - t] : [1 - t, s]
        const r = rects[rectOf[island]]
        const px = Math.min(padding, r.w / 2), py = Math.min(padding, r.h / 2)
        const imageX = r.x + px + rs * (r.w - 2 * px)
        const imageY = r.y + r.h - py - rt * (r.h - 2 * py) // from the top of the image
        uv[i * 2] = imageX
        uv[i * 2 + 1] = flipY ? 1 - imageY : imageY
    }
    result.setAttribute(uvName, new BufferAttribute(uv, 2))

    if (index) result.setIndex(new BufferAttribute(newSource.length > 65535 ? newIndex : new Uint16Array(newIndex), 1))
    for (const group of geometry.groups) result.addGroup(group.start, group.count, group.materialIndex)
    result.setDrawRange(geometry.drawRange.start, geometry.drawRange.count)
    if (geometry.boundingBox) result.boundingBox = geometry.boundingBox.clone()
    if (geometry.boundingSphere) result.boundingSphere = geometry.boundingSphere.clone()

    // the old tangents are for the old UVs
    if (geometry.getAttribute('tangent') && uvName === 'uv') {
        if (result.index && result.getAttribute('normal')) result.computeTangents()
        else console.warn('hotspotUV: the tangent attribute was removed, it can be computed only for an indexed geometry with normals and uv')
    }

    return {geometry: result, islands}
}

/**
 * A copy of an attribute with the vertices of `source`, of the same type (interleaved ones become plain). The values
 * are copied as stored, so a half float attribute stays a `Float16BufferAttribute` (its `Uint16Array` holds encoded
 * half floats, a plain `BufferAttribute` would read them as integers).
 */
function remapAttribute(attr: BufferAttribute | InterleavedBufferAttribute, source: number[]): BufferAttribute {
    const itemSize = attr.itemSize
    const interleaved = (attr as InterleavedBufferAttribute).isInterleavedBufferAttribute
    const data = interleaved ? (attr as InterleavedBufferAttribute).data.array : attr.array
    const stride = interleaved ? (attr as InterleavedBufferAttribute).data.stride : itemSize
    const offset = interleaved ? (attr as InterleavedBufferAttribute).offset : 0
    const Ctor = data.constructor as new (n: number) => typeof data
    const array = new Ctor(source.length * itemSize)
    for (let i = 0; i < source.length; i++) {
        const from = source[i] * stride + offset
        for (let c = 0; c < itemSize; c++) array[i * itemSize + c] = data[from + c]
    }
    const res = (attr as any).isFloat16BufferAttribute ? new Float16BufferAttribute(array, itemSize, attr.normalized) : new BufferAttribute(array, itemSize, attr.normalized)
    res.name = attr.name
    if (!interleaved) {
        res.usage = (attr as BufferAttribute).usage
        res.gpuType = (attr as BufferAttribute).gpuType
    }
    return res
}

/** A row of a trim sheet: as wide as the texture (wrapping repeats the whole width) and its tile not false */
export function isTilingRow(rect: HotspotRect) {
    return rect.tile !== false && rect.x <= 1e-3 && rect.x + rect.w >= 1 - 1e-3
}

/**
 * Direction (unit, 2D) of a side of the minimum area rectangle around the points. One side of that rectangle lies on
 * an edge of the convex hull, so every hull edge is tried (rotating calipers, without the speed up).
 */
export function minAreaRectAxis(points: [number, number][]): [number, number] {
    const hull = convexHull2D(points)
    if (hull.length < 2) return [1, 0]
    if (hull.length === 2) {
        const dx = hull[1][0] - hull[0][0], dy = hull[1][1] - hull[0][1]
        const len = Math.hypot(dx, dy)
        return len > 0 ? [dx / len, dy / len] : [1, 0]
    }
    let best: [number, number] = [1, 0]
    let bestArea = Infinity
    for (let i = 0; i < hull.length; i++) {
        const p = hull[i], q = hull[(i + 1) % hull.length]
        const dx = q[0] - p[0], dy = q[1] - p[1]
        const len = Math.hypot(dx, dy)
        if (len === 0) continue
        const ax = dx / len, ay = dy / len
        let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity
        for (const [x, y] of hull) {
            const pa = x * ax + y * ay, pb = -x * ay + y * ax
            if (pa < aMin) aMin = pa
            if (pa > aMax) aMax = pa
            if (pb < bMin) bMin = pb
            if (pb > bMax) bMax = pb
        }
        const area = (aMax - aMin) * (bMax - bMin)
        if (area < bestArea * (1 - 1e-9)) {
            bestArea = area
            best = [ax, ay]
        }
    }
    return best
}

/** Convex hull (Andrew's monotone chain), counter-clockwise, without collinear points */
export function convexHull2D(points: [number, number][]): [number, number][] {
    const sorted = points.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1])
    if (sorted.length < 3) return sorted
    const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    const lower: [number, number][] = []
    for (const p of sorted) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop()
        lower.push(p)
    }
    const upper: [number, number][] = []
    for (let i = sorted.length - 1; i >= 0; i--) {
        const p = sorted[i]
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop()
        upper.push(p)
    }
    lower.pop()
    upper.pop()
    return lower.concat(upper)
}

/** Small seeded random number generator (mulberry32), 0 ≤ x < 1 */
export function mulberry32(seed: number) {
    let a = seed >>> 0
    return () => {
        a = a + 0x6D2B79F5 >>> 0
        let t = a
        t = Math.imul(t ^ t >>> 15, t | 1)
        t ^= t + Math.imul(t ^ t >>> 7, t | 61)
        return ((t ^ t >>> 14) >>> 0) / 4294967296
    }
}
