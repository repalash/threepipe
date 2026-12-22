import {BufferAttribute, BufferGeometry, Camera, Float32BufferAttribute, BackSide, DoubleSide, FrontSide, Intersection, InterleavedBufferAttribute, Material, Matrix3, Matrix4, Mesh, Object3D, Raycaster, Vector2, Vector3} from 'three'
import type {HotspotRect} from './HotspotUV'

/** A vertex while clipping: world position (clipped against), and what is interpolated with it */
interface ClipVertex {
    /** position in the space the planes are in */
    p: Vector3
    /** normal (geometry space for edge bands, world space for projected decals) */
    n: Vector3
    /** the face normal in world space (edge bands, set after clipping) */
    l?: Vector3
}

function lerpVertex(a: ClipVertex, b: ClipVertex, t: number): ClipVertex {
    return {
        p: a.p.clone().lerp(b.p, t),
        n: a.n.clone().lerp(b.n, t),
        l: a.l,
    }
}

/**
 * Clips a convex polygon to the side of a plane where `dot(p, normal) <= offset` (Sutherland–Hodgman, one plane).
 * The same interpolation as the clipping of three.js' DecalGeometry, for polygons instead of the cases of a triangle.
 */
function clipPolygon(polygon: ClipVertex[], normal: Vector3, offset: number): ClipVertex[] {
    const out: ClipVertex[] = []
    for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i], b = polygon[(i + 1) % polygon.length]
        const da = a.p.dot(normal) - offset, db = b.p.dot(normal) - offset
        if (da <= 0) out.push(a)
        if (da <= 0 !== db <= 0) out.push(lerpVertex(a, b, da / (da - db)))
    }
    return out
}

/** Triangles of a convex polygon (a fan), in its winding */
function fan(polygon: ClipVertex[], push: (v: ClipVertex) => void) {
    for (let i = 1; i + 1 < polygon.length; i++) {
        push(polygon[0])
        push(polygon[i])
        push(polygon[i + 1])
    }
}

/**
 * The ranges (of the index, or of the vertices) that three.js draws for a geometry with these materials, as
 * WebGLRenderer does: the draw range; with an array of materials, each group whose material is visible, cut to the draw
 * range (nothing without groups); with one material, nothing when it is not visible. No material: the draw range.
 */
export function drawnRanges(geometry: BufferGeometry, material?: Material | Material[] | null): [start: number, end: number, material?: Material][] {
    const count = geometry.index ? geometry.index.count : geometry.getAttribute('position').count
    const start = Math.max(0, geometry.drawRange.start)
    const end = Math.min(count, start + geometry.drawRange.count) // count is Infinity by default
    if (!Array.isArray(material)) return material && !material.visible ? [] : [[start, end, material ?? undefined]]
    const ranges: [number, number, Material][] = []
    for (const group of geometry.groups) {
        const m = material[group.materialIndex ?? 0]
        if (!m || !m.visible) continue
        const s = Math.max(start, group.start), e = Math.min(end, group.start + group.count)
        if (e > s) ranges.push([s, e, m])
    }
    return ranges
}

/** The triangles of a geometry that are drawn ({@link drawnRanges}), as vertex indices (index / 3, or vertex / 3) */
function forEachTriangle(geometry: BufferGeometry, cb: (a: number, b: number, c: number, material?: Material) => void, material?: Material | Material[] | null) {
    const index = geometry.index
    for (const [start, end, m] of drawnRanges(geometry, material)) {
        for (let i = start; i + 2 < end; i += 3) {
            if (index) cb(index.getX(i), index.getX(i + 1), index.getX(i + 2), m)
            else cb(i, i + 1, i + 2, m)
        }
    }
}

export interface ProjectDecalOptions {
    /**
     * Faces turned more than this angle (degrees) away from the projector are left out, so a decal does not wrap onto
     * the back of a thin wall or stretch along a side. Default 80.
     */
    maxAngle?: number
    /** The rectangle of a decal atlas the decal uses (0–1 from the top left of the image). Default the whole texture. */
    rect?: HotspotRect
    /** `flipY` of the decal texture (true for images loaded with three.js loaders). Default true. */
    flipY?: boolean
    /**
     * Transform from the mesh's geometry space to world space. Default `mesh.matrixWorld`; for an instance of an
     * InstancedMesh, {@link surfaceMatrix} with its instance id.
     */
    matrix?: Matrix4
}

/**
 * The faces of a mesh inside a decal box, clipped to it, with UVs that project the decal along the box's z axis: a
 * port of three.js' `DecalGeometry` (MIT), with faces turned away from the projector left out (`maxAngle`) and the UVs
 * in a rectangle of a decal atlas.
 *
 * @param mesh - the mesh the decal is on (its `matrixWorld` must be up to date)
 * @param projector - world matrix of the decal box: its center, and its rotation; the decal looks along -z, so +z is
 *   the normal of the surface it is on
 * @param size - size of the box in world units: width, height and depth of the projection
 * @returns a non-indexed geometry in world space, with position, normal and uv
 */
export function projectDecalGeometry(mesh: Mesh, projector: Matrix4, size: Vector3, options: ProjectDecalOptions = {}): BufferGeometry {
    const geometry = mesh.geometry as BufferGeometry
    const position = geometry.getAttribute('position') as BufferAttribute | InterleavedBufferAttribute
    const normalAttr = geometry.getAttribute('normal') as BufferAttribute | InterleavedBufferAttribute | undefined
    const inverse = projector.clone().invert()
    const facing = new Vector3().setFromMatrixColumn(projector, 2).normalize() // +z of the projector, toward the viewer
    const minDot = Math.cos((options.maxAngle ?? 80) * Math.PI / 180)
    const matrix = options.matrix ?? mesh.matrixWorld
    const mirrored = matrix.determinant() < 0
    const normalMatrix = new Matrix3().getNormalMatrix(matrix)
    const planes = [new Vector3(1, 0, 0), new Vector3(-1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, -1, 0), new Vector3(0, 0, 1), new Vector3(0, 0, -1)]
    const half = [size.x / 2, size.x / 2, size.y / 2, size.y / 2, size.z / 2, size.z / 2]

    const out: ClipVertex[] = []
    const w = [new Vector3(), new Vector3(), new Vector3()]
    const e1 = new Vector3(), e2 = new Vector3(), faceNormal = new Vector3()
    forEachTriangle(geometry, (a, b, c, material) => {
        const ids = [a, b, c]
        ids.forEach((id, k) => w[k].fromBufferAttribute(position, id).applyMatrix4(matrix))
        faceNormal.crossVectors(e1.subVectors(w[1], w[0]), e2.subVectors(w[2], w[0]))
        if (faceNormal.lengthSq() === 0) return
        faceNormal.normalize()
        if (mirrored) faceNormal.negate()
        // the side the projector sees must be drawn: the front, or the back of a BackSide or DoubleSide face, which then
        // gets the decal turned toward it (winding reversed, normals flipped), as the material shows that side
        const side = material?.side ?? FrontSide
        const dot = faceNormal.dot(facing)
        const back = side === BackSide || side === DoubleSide && dot < 0
        if ((back ? -dot : dot) < minDot) return
        if (back) {
            ids.reverse()
            w.reverse()
        }
        let polygon: ClipVertex[] = ids.map((id, k) => {
            const n = normalAttr ? new Vector3().fromBufferAttribute(normalAttr, id).applyMatrix3(normalMatrix).normalize() : faceNormal.clone()
            return {p: w[k].clone().applyMatrix4(inverse), n: back ? n.negate() : n}
        })
        for (let i = 0; i < planes.length && polygon.length >= 3; i++) polygon = clipPolygon(polygon, planes[i], half[i])
        if (polygon.length >= 3) fan(polygon, v => out.push(v))
    }, mesh.material)

    const r = options.rect ?? {x: 0, y: 0, w: 1, h: 1}
    const flipY = options.flipY ?? true
    const positions = new Float32Array(out.length * 3), normals = new Float32Array(out.length * 3), uvs = new Float32Array(out.length * 2)
    const p = new Vector3()
    out.forEach((v, i) => {
        const s = 0.5 + v.p.x / size.x, t = 0.5 + v.p.y / size.y // in the box
        const imageY = r.y + r.h - t * r.h
        uvs[i * 2] = r.x + s * r.w
        uvs[i * 2 + 1] = flipY ? 1 - imageY : imageY
        p.copy(v.p).applyMatrix4(projector)
        p.toArray(positions, i * 3)
        v.n.normalize().toArray(normals, i * 3)
    })
    const result = new BufferGeometry()
    result.setAttribute('position', new Float32BufferAttribute(positions, 3))
    result.setAttribute('normal', new Float32BufferAttribute(normals, 3))
    result.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    return result
}

export interface EdgeBandOptions {
    /** The band under the top edge of the walls (leaks, drips) or above their bottom edge (dirt, splashes). Default `'top'`. */
    edge?: 'top' | 'bottom'
    /** Height of the band in world units. Default 0.5. */
    height?: number
    /** Distance the band is moved out along the faces' normals, in world units, so it is drawn over the wall. Default 0.002. */
    offset?: number
    /** Faces whose normal is within this angle (degrees) of horizontal are walls. Default 45. */
    maxSlope?: number
    /** The world up direction. Default +Y. */
    up?: Vector3
    /** Transform from geometry space to world space (usually `mesh.matrixWorld`). Default identity. */
    matrix?: Matrix4
    /** The mesh's material(s): only the triangles they draw get a band ({@link drawnRanges}). Default: the draw range. */
    material?: Material | Material[] | null
    /** Distance under which two vertices are the same point, to find the walls that touch. Default 1e-6 of the size. */
    weldTolerance?: number
}

/**
 * The band of the walls of a geometry under their top edge (or above their bottom edge): wall faces are grouped into
 * the walls that touch each other, and each group is clipped to `height` under its highest point (or over its lowest),
 * then moved out along the face normals by `offset`. Map it with {@link hotspotUV} onto the tiling rows of a decal
 * layout (the chains lay it around the object without a break) for leaks under a roof edge or dirt at a base.
 *
 * @returns a non-indexed geometry in the same space as `geometry`, with position and normal
 */
export function edgeBandGeometry(geometry: BufferGeometry, options: EdgeBandOptions = {}): BufferGeometry {
    const position = geometry.getAttribute('position') as BufferAttribute | InterleavedBufferAttribute
    const normalAttr = geometry.getAttribute('normal') as BufferAttribute | InterleavedBufferAttribute | undefined
    const matrix = options.matrix ?? new Matrix4()
    const inverse = matrix.clone().invert()
    const up = (options.up ?? new Vector3(0, 1, 0)).clone().normalize()
    const top = (options.edge ?? 'top') === 'top'
    const height = options.height ?? 0.5
    const offset = options.offset ?? 0.002
    const maxUp = Math.sin((options.maxSlope ?? 45) * Math.PI / 180)
    const mirrored = matrix.determinant() < 0

    // world positions, welded to find the walls that touch
    const count = position.count
    const world: Vector3[] = []
    const lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity)
    for (let i = 0; i < count; i++) {
        const v = new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix)
        world.push(v)
        lo.min(v)
        hi.max(v)
    }
    // the size from the extent on each axis, so the tolerance does not depend on where the geometry is
    const size = count ? Math.max(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z, 0) : 0
    const tolerance = options.weldTolerance ?? (size * 1e-6 || 1e-9)
    const weldIds = new Map<string, number>()
    const weld = world.map(v => {
        const key = Math.round(v.x / tolerance) + '_' + Math.round(v.y / tolerance) + '_' + Math.round(v.z / tolerance)
        let id = weldIds.get(key)
        if (id === undefined) weldIds.set(key, id = weldIds.size)
        return id
    })

    // the wall triangles, and their face normals
    // a BackSide face shows its back: its band is turned that way (winding reversed, normals flipped, offset that side);
    // a DoubleSide face gets its band on the front
    const walls: {ids: number[], n: Vector3, back: boolean}[] = []
    const e1 = new Vector3(), e2 = new Vector3()
    forEachTriangle(geometry, (a, b, c, material) => {
        const n = new Vector3().crossVectors(e1.subVectors(world[b], world[a]), e2.subVectors(world[c], world[a]))
        if (n.lengthSq() === 0) return
        n.normalize()
        if (mirrored) n.negate()
        if (Math.abs(n.dot(up)) > maxUp) return
        const back = material?.side === BackSide
        walls.push(back ? {ids: [a, c, b], n: n.negate(), back} : {ids: [a, b, c], n, back})
    }, options.material)

    // walls that share an edge are one group (union find), each with its own top and bottom
    const parent = walls.map((_, i) => i)
    const find = (i: number): number => parent[i] === i ? i : parent[i] = find(parent[i])
    const edges = new Map<string, number>()
    walls.forEach((t, i) => {
        for (let k = 0; k < 3; k++) {
            const a = weld[t.ids[k]], b = weld[t.ids[(k + 1) % 3]]
            const key = a < b ? a + '_' + b : b + '_' + a
            const other = edges.get(key)
            if (other === undefined) edges.set(key, i)
            else parent[find(i)] = find(other)
        }
    })
    const extent = new Map<number, {lo: number, hi: number}>()
    walls.forEach((t, i) => {
        const root = find(i)
        const e = extent.get(root) ?? {lo: Infinity, hi: -Infinity}
        for (const id of t.ids) {
            const h = world[id].dot(up)
            e.lo = Math.min(e.lo, h)
            e.hi = Math.max(e.hi, h)
        }
        extent.set(root, e)
    })

    // clip each wall triangle to the band of its group, keep geometry space positions and normals along
    const out: ClipVertex[] = []
    const down = up.clone().negate()
    const toGeometryNormal = new Matrix3().setFromMatrix4(matrix).transpose()
    walls.forEach((t, i) => {
        const e = extent.get(find(i))!
        let polygon: ClipVertex[] = t.ids.map(id => ({
            p: world[id],
            // without normals: the face normal (world) back in geometry space, by the transpose of the matrix (a normal's
            // transform is the inverse transpose, here of the inverse)
            n: normalAttr ? new Vector3().fromBufferAttribute(normalAttr, id).multiplyScalar(t.back ? -1 : 1) : t.n.clone().applyMatrix3(toGeometryNormal).normalize(),
        }))
        // top: keep dot(p, up) >= hi - height, i.e. dot(p, -up) <= height - hi; bottom: dot(p, up) <= lo + height
        polygon = top ? clipPolygon(polygon, down, height - e.hi) : clipPolygon(polygon, up, e.lo + height)
        if (polygon.length >= 3) fan(polygon, v => {
            v.l = t.n // the face normal (world), for the offset below
            out.push(v)
        })
    })

    // move out along the average normal of the faces at each point (a shell), so walls that meet at a corner still
    // share its points: no crack, and the band stays one piece for the chains of hotspotUV
    const shell = new Map<string, Vector3>()
    const keyOf = (p: Vector3) => Math.round(p.x / tolerance) + '_' + Math.round(p.y / tolerance) + '_' + Math.round(p.z / tolerance)
    for (const v of out) {
        const key = keyOf(v.p)
        const sum = shell.get(key)
        if (sum) sum.add(v.l!)
        else shell.set(key, v.l!.clone())
    }
    const positions = new Float32Array(out.length * 3), normals = new Float32Array(out.length * 3)
    const p = new Vector3()
    out.forEach((v, i) => {
        const n = shell.get(keyOf(v.p))!
        p.copy(v.p).addScaledVector(n.lengthSq() > 0 ? n.clone().normalize() : v.l!, offset).applyMatrix4(inverse)
        p.toArray(positions, i * 3)
        v.n.normalize().toArray(normals, i * 3)
    })
    const result = new BufferGeometry()
    result.setAttribute('position', new Float32BufferAttribute(positions, 3))
    result.setAttribute('normal', new Float32BufferAttribute(normals, 3))
    return result
}

/**
 * The frontmost visible mesh under the pointer (`mouse` in normalized device coordinates), not in a widget: where a
 * click places a decal. Not the hit of the picker, which can cycle to the object behind the selected one (or to none)
 * and gives the selectable object instead of the mesh that was hit.
 */
export function frontSurfaceHit(raycaster: Raycaster, camera: Camera, root: Object3D, mouse: Vector2): Intersection | undefined {
    raycaster.setFromCamera(mouse, camera)
    const visible = (o: Object3D | null) => {
        for (let p = o; p; p = p.parent) if (!p.visible || (p as any).isWidget || (p as any).assetType === 'widget') return false
        return true
    }
    // the face's own material too: a raycast hits faces whose material is hidden (as the whole mesh's or a group's)
    const drawn = (h: Intersection) => {
        const material = (h.object as Mesh).material
        const m = Array.isArray(material) ? material[h.face!.materialIndex] : material
        return !!m && m.visible
    }
    return raycaster.intersectObject(root, true).find(h => (h.object as Mesh).isMesh && h.face && visible(h.object) && drawn(h))
}

/**
 * The world normal of the side of a hit face that a ray sees, to place a decal or a projector on it: the face normal
 * with the normal matrix of the surface ({@link surfaceMatrix}), turned toward the ray. A raycast gives the front normal
 * of the triangle also when the back of a DoubleSide or BackSide face is hit, the side three.js shades from there.
 */
export function hitNormal(hit: Intersection, rayDirection: Vector3, target = new Vector3()): Vector3 {
    target.copy(hit.face!.normal).applyMatrix3(new Matrix3().getNormalMatrix(surfaceMatrix(hit.object, hit.instanceId))).normalize()
    if (target.dot(rayDirection) > 0) target.negate()
    return target
}

/**
 * The world matrix of the surface of a hit: the object's, times the instance's for an instance of an InstancedMesh
 * (as the anchors of the annotations plugin).
 */
export function surfaceMatrix(object: Object3D, instanceId?: number, target = new Matrix4()): Matrix4 {
    const mesh = object as any
    if (instanceId === undefined || !mesh.isInstancedMesh || instanceId >= mesh.count) return target.copy(object.matrixWorld)
    mesh.getMatrixAt(instanceId, target)
    return target.premultiply(object.matrixWorld)
}
