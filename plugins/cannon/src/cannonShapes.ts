import {convexHull, PhysicsShape, PhysicsShapeDesc, Quaternion, Vector3} from 'threepipe'
import type {CANNON, CannonModule} from './types'

// Core shapes as cannon-es shapes. Modernised from the threepipe editor's port of three-to-cannon
// (https://github.com/donmccurdy/three-to-cannon, MIT, Don McCurdy): the shapes come from threepipe's shapeFromObject;
// cannon-es's Cylinder runs along y (three-to-cannon rotated it for cannon.js, whose cylinders ran along z); hulls are
// three.js's ConvexHull, centred on their centroid so cannon's origin-inside checks hold; and cannon-es's missing shapes
// are built from the ones it has.

/** One cannon shape and its offset in its body's frame. */
export interface CannonShapePart {
    shape: CANNON.Shape
    offset: Vector3
    orientation: Quaternion
}

export interface CannonShapeOptions {
    /** The body is dynamic (a triangle mesh becomes a hull: cannon-es has no mass for one). */
    dynamic: boolean
    /** Segments of the cylinders cannon-es builds as polyhedra (default 16). */
    segments?: number
    /** Thickness of the prisms a static triangle mesh is made of (world units, default 0.1). */
    trimeshThickness?: number
}

const _q = new Quaternion(), _v = new Vector3()

/** A convex polyhedron of the hull of `points` (xyz), centred on its centroid; null when degenerate. */
export function cannonHull(C: CannonModule, points: ArrayLike<number>): {shape: CANNON.ConvexPolyhedron, center: Vector3} | null {
    const hull = convexHull(points)
    if (!hull) return null
    const v = hull.vertices
    const center = new Vector3()
    const n = v.length / 3
    for (let i = 0; i < n; i++) center.x += v[i * 3], center.y += v[i * 3 + 1], center.z += v[i * 3 + 2]
    center.divideScalar(n)
    const vertices: CANNON.Vec3[] = []
    for (let i = 0; i < n; i++) vertices.push(new C.Vec3(v[i * 3] - center.x, v[i * 3 + 1] - center.y, v[i * 3 + 2] - center.z))
    return {shape: new C.ConvexPolyhedron({vertices, faces: hull.faces}), center}
}

/** The points of a cone along y (apex up, centred), for its hull. */
function conePoints(radius: number, halfHeight: number, segments: number) {
    const pts = [0, halfHeight, 0]
    for (let i = 0; i < segments; i++) {
        const a = i / segments * Math.PI * 2
        pts.push(Math.cos(a) * radius, -halfHeight, Math.sin(a) * radius)
    }
    return pts
}

/**
 * A static triangle mesh as thin prisms, one per triangle (each extruded `thickness` behind its face): cannon-es's
 * Trimesh collides with spheres and planes only, the prisms (convex polyhedra) with every shape.
 */
function trimeshPrisms(C: CannonModule, vertices: Float32Array, indices: Uint32Array, thickness: number): CannonShapePart[] {
    const parts: CannonShapePart[] = []
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), e1 = new Vector3(), e2 = new Vector3(), center = new Vector3()
    for (let i = 0; i + 2 < indices.length; i += 3) {
        a.fromArray(vertices, indices[i] * 3)
        b.fromArray(vertices, indices[i + 1] * 3)
        c.fromArray(vertices, indices[i + 2] * 3)
        n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a))
        const area2 = n.length()
        if (area2 < 1e-12) continue
        n.divideScalar(area2)
        center.copy(a).add(b).add(c).divideScalar(3).addScaledVector(n, -thickness / 2)
        const pts: CANNON.Vec3[] = []
        for (const p of [a, b, c]) pts.push(new C.Vec3(p.x - center.x, p.y - center.y, p.z - center.z))
        for (const p of [a, b, c]) pts.push(new C.Vec3(p.x - n.x * thickness - center.x, p.y - n.y * thickness - center.y, p.z - n.z * thickness - center.z))
        // the front face counter-clockwise seen from outside (along n), the back reversed, then the sides
        const faces = [[0, 1, 2], [3, 5, 4], [0, 3, 4, 1], [1, 4, 5, 2], [2, 5, 3, 0]]
        parts.push({shape: new C.ConvexPolyhedron({vertices: pts, faces}), offset: center.clone(), orientation: new Quaternion()})
    }
    return parts
}

/**
 * A core shape (placed in its body's frame) as cannon-es shapes. What cannon-es lacks is made from what it has (see
 * the plugin's capabilities): a capsule from two spheres and a cylinder, a cone and a hull as convex polyhedra (three's
 * quickhull), a triangle mesh on a dynamic body as its hull, a static one as thin prisms, a heightfield with uneven
 * cells as prisms. Empty when degenerate.
 */
export function cannonShapes(C: CannonModule, desc: PhysicsShapeDesc, options: CannonShapeOptions): CannonShapePart[] {
    const s = desc.shape
    const segments = options.segments ?? 16
    const local = (shape: CANNON.Shape, offset = new Vector3(), orientation = new Quaternion()): CannonShapePart => ({
        shape, offset: offset.applyQuaternion(desc.quaternion).add(desc.position), orientation: desc.quaternion.clone().multiply(orientation),
    })
    switch (s.type) {
    case 'box': return [local(new C.Box(new C.Vec3(s.halfExtents.x, s.halfExtents.y, s.halfExtents.z)))]
    case 'sphere': return [local(new C.Sphere(s.radius))]
    case 'cylinder': return [local(new C.Cylinder(s.radius, s.radius, 2 * s.halfHeight, segments))]
    case 'capsule': {
        const parts = [local(new C.Sphere(s.radius), new Vector3(0, s.halfHeight, 0)), local(new C.Sphere(s.radius), new Vector3(0, -s.halfHeight, 0))]
        if (s.halfHeight > 1e-6) parts.push(local(new C.Cylinder(s.radius, s.radius, 2 * s.halfHeight, segments)))
        return parts
    }
    case 'cone': {
        const h = cannonHull(C, conePoints(s.radius, s.halfHeight, segments))
        return h ? [local(h.shape, h.center)] : []
    }
    case 'hull': {
        const h = cannonHull(C, s.points)
        return h ? [local(h.shape, h.center)] : []
    }
    case 'trimesh': {
        if (options.dynamic) {
            const h = cannonHull(C, s.vertices)
            return h ? [local(h.shape, h.center)] : []
        }
        return trimeshPrisms(C, s.vertices, s.indices, options.trimeshThickness ?? 0.1).map(p => local(p.shape, p.offset, p.orientation))
    }
    case 'heightfield': {
        const ex = s.size.x / (s.columns - 1), ez = s.size.z / (s.rows - 1)
        if (Math.abs(ex - ez) > 1e-6 * Math.max(ex, ez)) return cannonShapes(C, {...desc, shape: heightfieldTriangles(s)}, options)
        // cannon's grid: data[xi][yi], heights along its z, the origin at a corner; ours: columns along x, rows along z,
        // heights along y, centred. Its x is our x, its y our -z (yi from the last row), its z our y: -90 degrees about x
        const data: number[][] = []
        for (let c = 0; c < s.columns; c++) {
            const col: number[] = []
            for (let yi = 0; yi < s.rows; yi++) col.push(s.heights[(s.rows - 1 - yi) * s.columns + c])
            data.push(col)
        }
        const shape = new C.Heightfield(data, {elementSize: ex})
        return [local(shape, new Vector3(-s.size.x / 2, 0, s.size.z / 2), _q.setFromAxisAngle(_v.set(1, 0, 0), -Math.PI / 2).clone())]
    }
    default: return []
    }
}

/** A heightfield's surface as triangles (for cells cannon-es can't take: not square). */
function heightfieldTriangles(s: Extract<PhysicsShape, {type: 'heightfield'}>): PhysicsShape {
    const vertices = new Float32Array(s.rows * s.columns * 3)
    for (let r = 0; r < s.rows; r++) for (let c = 0; c < s.columns; c++) {
        const i = r * s.columns + c
        vertices[i * 3] = c / (s.columns - 1) * s.size.x - s.size.x / 2
        vertices[i * 3 + 1] = s.heights[i]
        vertices[i * 3 + 2] = r / (s.rows - 1) * s.size.z - s.size.z / 2
    }
    const indices: number[] = []
    for (let r = 0; r + 1 < s.rows; r++) for (let c = 0; c + 1 < s.columns; c++) {
        const i = r * s.columns + c
        // facing +y
        indices.push(i, i + s.columns, i + 1, i + 1, i + s.columns, i + s.columns + 1)
    }
    return {type: 'trimesh', vertices, indices: new Uint32Array(indices)}
}

/**
 * Grows a query shape by `margin`, for overlaps within a distance: a sphere's radius, a box's half extents...; a hull
 * (and a triangle mesh, a hull as a query shape on cannon-es) by moving its faces out by the margin (its edges and
 * corners bevelled, not rounded: a little more than the margin there). A heightfield can't grow: `margin` is 0 then,
 * the margin applied.
 */
export function inflateShape(shape: PhysicsShape, margin: number): {shape: PhysicsShape, margin: number} {
    if (margin <= 0) return {shape, margin: 0}
    switch (shape.type) {
    case 'box': return {shape: {type: 'box', halfExtents: {x: shape.halfExtents.x + margin, y: shape.halfExtents.y + margin, z: shape.halfExtents.z + margin}}, margin}
    case 'sphere': return {shape: {type: 'sphere', radius: shape.radius + margin}, margin}
    case 'capsule': return {shape: {type: 'capsule', radius: shape.radius + margin, halfHeight: shape.halfHeight}, margin}
    case 'cylinder':
    case 'cone': return {shape: {type: shape.type, radius: shape.radius + margin, halfHeight: shape.halfHeight + margin}, margin}
    case 'hull':
    case 'trimesh': {
        const grown = grownHull(shape.type === 'hull' ? shape.points : shape.vertices, margin)
        return grown ? {shape: grown, margin} : {shape, margin: 0}
    }
    default: return {shape, margin: 0}
    }
}

/** The hull of the points with each face moved out by `margin`: every face's corners pushed along its normal. */
function grownHull(points: ArrayLike<number>, margin: number): PhysicsShape | null {
    const hull = convexHull(points)
    if (!hull) return null
    const v = hull.vertices
    const out: number[] = []
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3()
    for (const face of hull.faces) {
        if (face.length < 3) continue
        // Newell's normal of the loop (counter-clockwise seen from outside: outward)
        n.set(0, 0, 0)
        for (let i = 0; i < face.length; i++) {
            a.fromArray(v, face[i] * 3)
            b.fromArray(v, face[(i + 1) % face.length] * 3)
            n.x += (a.y - b.y) * (a.z + b.z)
            n.y += (a.z - b.z) * (a.x + b.x)
            n.z += (a.x - b.x) * (a.y + b.y)
        }
        if (n.lengthSq() < 1e-24) continue
        n.normalize().multiplyScalar(margin)
        for (const i of face) {
            c.fromArray(v, i * 3).add(n)
            out.push(c.x, c.y, c.z)
        }
    }
    return out.length >= 12 ? {type: 'hull', points: new Float32Array(out)} : null
}
