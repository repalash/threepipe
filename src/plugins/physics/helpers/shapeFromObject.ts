import {Box3, BufferGeometry, Matrix4, Object3D, Quaternion, Vector3} from 'three'
import {ConvexHull} from 'three/examples/jsm/math/ConvexHull.js'
import type {PhysicsShape, PhysicsShapeDesc, PhysicsShapeType, Q4Like, V3Like} from '../types'

// Ported from @threepipe/rapier's colliders.ts (primitive checks, axes, hulls and triangle meshes), with the engine
// parts removed: the result is a core shape any physics plugin turns into its own.

/** A rigid frame (a body's pose): world position and rotation, no scale. */
export interface PhysicsFrame {
    position: V3Like
    quaternion: Q4Like
}

export interface ShapeFromObjectOptions {
    /**
     * 'auto' (default): the geometry's primitive (box, sphere, capsule, cylinder, cone) while its vertices are still the
     * constructor's, else a hull for a dynamic body and a triangle mesh for a fixed or kinematic one. Another shape fits
     * the geometry's bounds (a hull and a triangle mesh use its vertices).
     */
    shape?: 'auto' | PhysicsShapeType
    /** The frame to place the shape in (a body's pose); null or undefined: world space. */
    frame?: PhysicsFrame | null
    /** For 'auto' on a geometry with no primitive: a hull (default) or, false, a triangle mesh (no volume, no mass). */
    dynamic?: boolean
    /**
     * For an object without geometry (a group): a box around its meshes. Leaves out an object below it and everything
     * under it when this returns true (a child with a body of its own).
     */
    skip?: (object: Object3D) => boolean
}

interface GeometryParams {width?: number, height?: number, depth?: number, radius?: number, radiusTop?: number, radiusBottom?: number, length?: number, phiLength?: number, thetaStart?: number, thetaLength?: number, widthSegments?: number, heightSegments?: number}
const _v = new Vector3(), _v2 = new Vector3(), _s = new Vector3(), _q = new Quaternion(), _q2 = new Quaternion()
const _box = new Box3(), _m = new Matrix4()
const Y = new Vector3(0, 1, 0)
const AXES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]

const isUniform = (s: V3Like) => Math.abs(Math.abs(s.x) - Math.abs(s.y)) < 1e-6 * Math.abs(s.x) + 1e-12 && Math.abs(Math.abs(s.x) - Math.abs(s.z)) < 1e-6 * Math.abs(s.x) + 1e-12
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-4 * Math.max(Math.abs(a), Math.abs(b), 1e-6)

/**
 * Whether a three.js primitive's vertices are still as its constructor made them, up to a translation (a shape is
 * placed at the bounding box's centre). `geometry.rotateX/Y/Z`, `scale` and `applyMatrix4` move the vertices but keep
 * the type and `parameters`, so a shape read from those would be wrong (a cylinder rotated onto x read as one along y).
 * Boxes: the bounding box is the parameters' size. Cylinders, cones and capsules: the height along y, a round
 * cross-section (a capsule's of its radius), and the first vertex where the constructor puts it (a top-rim vertex, the
 * apex, the bottom pole), which also catches a rotation that keeps the bounding box.
 */
export function primitiveIntact(geometry: BufferGeometry): boolean {
    const p = (geometry as BufferGeometry & {parameters?: GeometryParams}).parameters
    if (!p) return false
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const bb = geometry.boundingBox!, size = bb.getSize(new Vector3()), c = bb.getCenter(new Vector3())
    const pos = geometry.getAttribute('position'), y0 = pos.getY(0) - c.y
    switch (geometry.type) {
    case 'BoxGeometry': return near(size.x, p.width!) && near(size.y, p.height!) && near(size.z, p.depth!)
    case 'CylinderGeometry':
    case 'ConeGeometry':
        return near(size.y, p.height!) && near(size.x, size.z) && near(y0, size.y / 2)
    // the radius too: scaled evenly across (scale(2, 1, 2)) its height and its pole stay, its ends turn into ellipsoids
    // the middle section: `length` in its parameters before three.js r180, `height` from r180
    case 'CapsuleGeometry':
        return near(size.y, (p.height ?? p.length)! + 2 * p.radius!) && near(size.x, 2 * p.radius!) && near(size.z, 2 * p.radius!) && near(y0, -size.y / 2) &&
            Math.abs(pos.getX(0) - c.x) <= 1e-4 * size.y && Math.abs(pos.getZ(0) - c.z) <= 1e-4 * size.y
    default: return false
    }
}

/**
 * The shape 'auto' resolves to for a geometry at a scale: its primitive where there is one (and its vertices are still
 * the primitive's: {@link primitiveIntact}; a sphere with a cube for a bounding box, so also rotated or scaled evenly),
 * else a hull (always the vertices' own shape) or a triangle mesh.
 */
export function autoShapeType(geometry: BufferGeometry, scale: V3Like = {x: 1, y: 1, z: 1}, dynamic = true): Exclude<PhysicsShapeType, 'heightfield'> {
    const s = scale
    const p = (geometry as BufferGeometry & {parameters?: GeometryParams}).parameters
    switch (geometry.type) {
    case 'BoxGeometry': return primitiveIntact(geometry) ? 'box' : 'hull'
    case 'SphereGeometry': {
        if (!geometry.boundingBox) geometry.computeBoundingBox()
        const size = geometry.boundingBox!.getSize(new Vector3())
        // and all of it (an octant's bounding box is a cube too): phi a turn, theta from pole to pole
        const whole = !p || (p.phiLength ?? 2 * Math.PI) >= 2 * Math.PI - 1e-6 && (p.thetaStart ?? 0) <= 1e-6 && (p.thetaLength ?? Math.PI) >= Math.PI - 1e-6
        return whole && isUniform(s) && near(size.x, size.y) && near(size.x, size.z) ? 'sphere' : 'hull'
    }
    // a capsule's ends are spheres: any uneven scale makes them ellipsoids (a cylinder only needs x and z equal)
    case 'CapsuleGeometry': return primitiveIntact(geometry) && isUniform(s) ? 'capsule' : 'hull'
    // all the way round (a sector, thetaLength under a turn, is not the cylinder: its vertices are still the
    // constructor's, so primitiveIntact can't tell)
    case 'CylinderGeometry':
        return p && p.radiusTop === p.radiusBottom && (p.thetaLength ?? 2 * Math.PI) >= 2 * Math.PI - 1e-6 && primitiveIntact(geometry) &&
            Math.abs(Math.abs(s.x) - Math.abs(s.z)) < 1e-6 ? 'cylinder' : 'hull'
    case 'ConeGeometry':
        return p && (p.thetaLength ?? 2 * Math.PI) >= 2 * Math.PI - 1e-6 && primitiveIntact(geometry) &&
            Math.abs(Math.abs(s.x) - Math.abs(s.z)) < 1e-6 ? 'cone' : 'hull'
    default: return dynamic ? 'hull' : 'trimesh'
    }
}

/** The geometry's positions scaled, as a flat xyz array. */
export function scaledPositions(geometry: BufferGeometry, scale: V3Like = {x: 1, y: 1, z: 1}) {
    const pos = geometry.getAttribute('position')
    const out = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
        out[i * 3] = pos.getX(i) * scale.x
        out[i * 3 + 1] = pos.getY(i) * scale.y
        out[i * 3 + 2] = pos.getZ(i) * scale.z
    }
    return out
}

/** The geometry's triangle index (a sequential one for non-indexed geometry). */
export function triangleIndex(geometry: BufferGeometry) {
    const index = geometry.getIndex()
    const count = geometry.getAttribute('position').count
    return index ? Uint32Array.from(index.array as ArrayLike<number>) : Uint32Array.from({length: count}, (_, i) => i)
}

/**
 * Each triangle's winding turned over, in place (its second and third corners swapped). Vertices baked through a mirror
 * (a negative determinant: an odd number of negative scale axes) need it, or a closed mesh comes out inside out.
 */
export function flipWinding(indices: Uint32Array) {
    for (let i = 0; i + 2 < indices.length; i += 3) { const t = indices[i + 1]; indices[i + 1] = indices[i + 2]; indices[i + 2] = t }
    return indices
}

/**
 * Signed volume of a closed triangle mesh: positive when the triangles face outward (counter-clockwise seen from
 * outside). A negative volume means an inside-out mesh, which pushes resting bodies the wrong way.
 */
export function signedVolume(vertices: ArrayLike<number>, indices: ArrayLike<number>) {
    let vol = 0
    for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3
        vol += (vertices[a] * (vertices[b + 1] * vertices[c + 2] - vertices[b + 2] * vertices[c + 1])
            - vertices[a + 1] * (vertices[b] * vertices[c + 2] - vertices[b + 2] * vertices[c])
            + vertices[a + 2] * (vertices[b] * vertices[c + 1] - vertices[b + 1] * vertices[c])) / 6
    }
    return vol
}

/**
 * The axis a round shape runs along: y for three.js cylinders, cones and capsules while their vertices are the
 * primitive's ({@link primitiveIntact}), else for a capsule the longest extent, for a cylinder or cone the axis whose
 * cross-section is the most round (the other two extents closest).
 */
function roundAxis(geometry: BufferGeometry, half: Vector3, type: 'capsule' | 'cylinder' | 'cone') {
    const own = type === 'capsule' ? geometry.type === 'CapsuleGeometry' : geometry.type === 'CylinderGeometry' || geometry.type === 'ConeGeometry'
    if (own && primitiveIntact(geometry)) return 1
    const h = [half.x, half.y, half.z]
    if (type === 'capsule') return h[0] >= h[1] && h[0] >= h[2] ? 0 : h[1] >= h[2] ? 1 : 2
    let best = 1, bestDiff = Infinity
    for (let a = 0; a < 3; a++) {
        const d = Math.abs(h[(a + 1) % 3] - h[(a + 2) % 3]) / Math.max(h[(a + 1) % 3], h[(a + 2) % 3], 1e-9)
        if (d < bestDiff - 1e-9) { bestDiff = d; best = a }
    }
    return best
}

/** The rotation that turns a round shape (along +y) onto an axis (0 x, 1 y, 2 z). */
export function axisRotation(axis: number, target = new Quaternion()) {
    return target.setFromUnitVectors(Y, AXES[axis])
}

/**
 * A PlaneGeometry's grid as a heightfield (its vertices moved only along the plane's normal, z), scaled; null when the
 * vertices left the grid. The heightfield frame's +y is the plane's +z (a rotation of +90 degrees about x).
 */
function planeHeightfield(geometry: BufferGeometry, scale: Vector3): {shape: PhysicsShape, quaternion: Quaternion} | null {
    const p = (geometry as BufferGeometry & {parameters?: GeometryParams}).parameters
    if (geometry.type !== 'PlaneGeometry' || !p) return null
    const columns = Math.floor(p.widthSegments ?? 1) + 1, rows = Math.floor(p.heightSegments ?? 1) + 1
    const pos = geometry.getAttribute('position')
    if (pos.count !== rows * columns) return null
    const w = p.width!, h = p.height!
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < columns; c++) {
            const i = r * columns + c
            // PlaneGeometry: x from -w/2, rows from y = +h/2 down
            if (!near(pos.getX(i), c * w / (columns - 1) - w / 2) || !near(pos.getY(i), h / 2 - r * h / (rows - 1))) return null
        }
    }
    // a mirror along the grid's x or y reverses its columns or rows: the heightfield's grid keeps its axes, its samples
    // are read from the other end (the heights' own mirror, along z, is in their sign)
    const flipC = scale.x < 0, flipR = scale.y < 0
    const heights = new Float32Array(rows * columns)
    for (let r = 0; r < rows; r++) {
        const sr = flipR ? rows - 1 - r : r
        for (let c = 0; c < columns; c++) heights[r * columns + c] = pos.getZ(sr * columns + (flipC ? columns - 1 - c : c)) * scale.z
    }
    return {
        shape: {type: 'heightfield', rows, columns, heights, size: {x: w * Math.abs(scale.x), z: h * Math.abs(scale.y)}},
        quaternion: new Quaternion().setFromAxisAngle(AXES[0], Math.PI / 2),
    }
}

/**
 * A core shape for a geometry in its own frame, scaled, and its offset in that frame (a bounding box's centre, a round
 * shape's axis). Null when the shape comes out degenerate (an empty geometry).
 */
export function shapeFromGeometry(geometry: BufferGeometry, shape: 'auto' | PhysicsShapeType = 'auto', scale: V3Like = {x: 1, y: 1, z: 1}, dynamic = true): PhysicsShapeDesc | null {
    const sa = _s.set(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z))
    if (!geometry.getAttribute('position')?.count) return null
    if (shape === 'auto') shape = autoShapeType(geometry, scale, dynamic)
    const position = new Vector3(), quaternion = new Quaternion()
    if (shape === 'heightfield') {
        const hf = planeHeightfield(geometry, _v.set(scale.x, scale.y, scale.z))
        if (hf) return {shape: hf.shape, position, quaternion: hf.quaternion}
        shape = 'trimesh' // not a grid: the same surface as triangles
    }
    if (shape === 'hull') return {shape: {type: 'hull', points: scaledPositions(geometry, scale)}, position, quaternion}
    if (shape === 'trimesh') {
        const vertices = scaledPositions(geometry, scale), indices = triangleIndex(geometry)
        if (indices.length < 3) return null
        // a mirror turns the triangles over (see flipWinding)
        if (scale.x * scale.y * scale.z < 0) flipWinding(indices)
        return {shape: {type: 'trimesh', vertices, indices}, position, quaternion}
    }
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const bb = geometry.boundingBox!
    const half = bb.getSize(new Vector3()).multiply(sa).multiplyScalar(0.5)
    position.copy(bb.getCenter(_v2)).multiply(_v.set(scale.x, scale.y, scale.z))
    let s: PhysicsShape
    if (shape === 'box') {
        s = {type: 'box', halfExtents: {x: Math.max(half.x, 1e-4), y: Math.max(half.y, 1e-4), z: Math.max(half.z, 1e-4)}}
    } else if (shape === 'sphere') {
        // from the vertices (the bounding sphere: exact for a sphere), not a SphereGeometry's constructor parameters,
        // which stay as they were when its vertices are scaled or moved (geometry.scale, applyMatrix4)
        if (!geometry.boundingSphere) geometry.computeBoundingSphere()
        const radius = geometry.boundingSphere!.radius * Math.max(sa.x, sa.y, sa.z)
        position.copy(geometry.boundingSphere!.center).multiply(_v.set(scale.x, scale.y, scale.z))
        s = {type: 'sphere', radius: Math.max(radius, 1e-4)}
    } else { // capsule, cylinder, cone: along y, rotated onto the geometry's axis
        const axis = roundAxis(geometry, half, shape)
        const h = [half.x, half.y, half.z]
        const radius = Math.max(h[(axis + 1) % 3], h[(axis + 2) % 3], 1e-4)
        const halfHeight = shape === 'capsule' ? Math.max(h[axis] - radius, 0) : Math.max(h[axis], 1e-4)
        s = {type: shape, radius, halfHeight}
        axisRotation(axis, quaternion)
        // a cone is not symmetric along its axis: its tip end from the vertices (turned over, or a negative scale along
        // the axis, points it down: half extents and the axis alone kept it pointing up)
        if (shape === 'cone' && coneTipNegative(geometry, axis, scale)) quaternion.setFromUnitVectors(Y, _v.copy(AXES[axis]).negate())
    }
    return {shape: s, position, quaternion}
}

/**
 * Whether a cone geometry's tip is at the negative end of its axis once scaled (signed): the end whose vertices come
 * nearest the axis (the tip) against the other's (the base ring), over the tenth of the length at each end.
 */
function coneTipNegative(geometry: BufferGeometry, axis: number, scale: V3Like) {
    const pos = geometry.getAttribute('position')
    const sc = [scale.x, scale.y, scale.z], a1 = (axis + 1) % 3, a2 = (axis + 2) % 3
    const bb = geometry.boundingBox!
    const lo = [bb.min.x, bb.min.y, bb.min.z], hi = [bb.max.x, bb.max.y, bb.max.z]
    const c1 = (lo[a1] + hi[a1]) / 2, c2 = (lo[a2] + hi[a2]) / 2, band = (hi[axis] - lo[axis]) * 0.1
    let rLow = 0, rHigh = 0
    const p = [0, 0, 0]
    for (let i = 0; i < pos.count; i++) {
        p[0] = pos.getX(i); p[1] = pos.getY(i); p[2] = pos.getZ(i)
        const r = Math.hypot((p[a1] - c1) * sc[a1], (p[a2] - c2) * sc[a2])
        if (p[axis] <= lo[axis] + band) rLow = Math.max(rLow, r)
        if (p[axis] >= hi[axis] - band) rHigh = Math.max(rHigh, r)
    }
    // in the geometry's own frame the tip is at the low end when that end is the narrow one; a negative scale along the
    // axis swaps the ends
    const tipLow = rLow < rHigh
    return sc[axis] < 0 ? !tipLow : tipLow
}

/** `object`'s world pose and scale. */
export function worldPose(object: Object3D, position = new Vector3(), quaternion = new Quaternion(), scale = new Vector3()) {
    object.updateWorldMatrix(true, false)
    object.matrixWorld.decompose(position, quaternion, scale)
    return {position, quaternion, scale}
}

/**
 * Places a shape desc (holding an offset in its object's frame) relative to `frame` (a body's pose), in place: the
 * offset is composed with the object's world pose relative to the frame. Without a frame, in world space.
 */
export function placeShape(desc: PhysicsShapeDesc, objectPosition: V3Like, objectQuaternion: Q4Like, frame?: PhysicsFrame | null) {
    // the object's pose relative to the frame
    const relQ = _q2.set(objectQuaternion.x, objectQuaternion.y, objectQuaternion.z, objectQuaternion.w)
    const relT = _v.set(objectPosition.x, objectPosition.y, objectPosition.z)
    if (frame) {
        _q.set(frame.quaternion.x, frame.quaternion.y, frame.quaternion.z, frame.quaternion.w).invert()
        relT.sub(_v2.set(frame.position.x, frame.position.y, frame.position.z)).applyQuaternion(_q)
        relQ.premultiply(_q)
    }
    desc.position.applyQuaternion(relQ).add(relT)
    desc.quaternion.premultiply(relQ)
    return desc
}

/**
 * A box around every mesh under `root` (its own geometry included), in `frame` (world space without one), for an
 * object with no geometry of its own (a group). Null when there is no geometry.
 * @param skip - leaves out an object below `root` and everything under it when it returns true
 */
export function boundsShape(root: Object3D, frame?: PhysicsFrame | null, skip?: (object: Object3D) => boolean): PhysicsShapeDesc | null {
    root.updateWorldMatrix(true, true)
    const inv = frame ?
        _m.compose(_v.set(frame.position.x, frame.position.y, frame.position.z), _q.set(frame.quaternion.x, frame.quaternion.y, frame.quaternion.z, frame.quaternion.w), _s.set(1, 1, 1)).invert() :
        _m.identity()
    const total = new Box3()
    const local = new Matrix4()
    const visit = (o: Object3D) => {
        if (o !== root && skip?.(o)) return
        const g = (o as Object3D & {geometry?: BufferGeometry}).geometry
        if (g?.isBufferGeometry && g.getAttribute('position')?.count) {
            if (!g.boundingBox) g.computeBoundingBox()
            total.union(_box.copy(g.boundingBox!).applyMatrix4(local.multiplyMatrices(inv, o.matrixWorld)))
        }
        for (const c of o.children) visit(c)
    }
    visit(root)
    if (total.isEmpty()) return null
    const half = total.getSize(new Vector3()).multiplyScalar(0.5)
    return {
        shape: {type: 'box', halfExtents: {x: Math.max(half.x, 1e-4), y: Math.max(half.y, 1e-4), z: Math.max(half.z, 1e-4)}},
        position: total.getCenter(new Vector3()), quaternion: new Quaternion(),
    }
}

/**
 * A mesh (or a group) described as a core shape, placed in `frame` (a body's pose, world space without one), with the
 * object's world scale baked in. A mesh gets a shape from its geometry ({@link shapeFromGeometry}); an object without
 * geometry gets a box around its meshes ({@link boundsShape}, leaving out what `skip` returns true for). Null when
 * there is no geometry to make a shape of.
 */
export function shapeFromObject(object: Object3D, options: ShapeFromObjectOptions = {}): PhysicsShapeDesc | null {
    const geometry = (object as Object3D & {geometry?: BufferGeometry}).geometry
    if (geometry?.isBufferGeometry) {
        const {position, quaternion, scale} = worldPose(object, new Vector3(), new Quaternion(), new Vector3())
        const desc = shapeFromGeometry(geometry, options.shape ?? 'auto', scale, options.dynamic ?? true)
        return desc ? placeShape(desc, position, quaternion, options.frame) : null
    }
    const box = boundsShape(object, worldPose(object), options.skip)
    if (!box) return null
    const {position, quaternion} = worldPose(object)
    return placeShape(box, position, quaternion, options.frame)
}

/**
 * The volume of a shape (cubic world units), for a mass from a density on engines that take masses (cannon-es). A
 * triangle mesh and a heightfield have none.
 */
export function shapeVolume(shape: PhysicsShape): number {
    switch (shape.type) {
    case 'box': return 8 * shape.halfExtents.x * shape.halfExtents.y * shape.halfExtents.z
    case 'sphere': return 4 / 3 * Math.PI * shape.radius ** 3
    case 'capsule': return Math.PI * shape.radius ** 2 * (2 * shape.halfHeight + 4 / 3 * shape.radius)
    case 'cylinder': return Math.PI * shape.radius ** 2 * 2 * shape.halfHeight
    case 'cone': return Math.PI * shape.radius ** 2 * 2 * shape.halfHeight / 3
    case 'hull': return hullVolume(shape.points)
    default: return 0
    }
}

/** The volume of the convex hull of points (xyz), by the divergence theorem over the hull's triangles. */
export function hullVolume(points: ArrayLike<number>): number {
    const hull = convexHull(points)
    return hull ? Math.abs(signedVolume(hull.vertices, hull.indices)) : 0
}

/**
 * The convex hull of points (xyz) as vertices, outward-wound triangles and its faces (each a loop of vertex indices,
 * counter-clockwise seen from outside), from three.js's ConvexHull (quickhull); null when the points are degenerate
 * (flat, fewer than four).
 */
export function convexHull(points: ArrayLike<number>): {vertices: Float32Array, indices: Uint32Array, faces: number[][]} | null {
    const n = Math.floor(points.length / 3)
    if (n < 4) return null
    const pts: Vector3[] = []
    for (let i = 0; i < n; i++) pts.push(new Vector3(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]))
    let hull: ConvexHull
    try {
        hull = new ConvexHull().setFromPoints(pts)
    } catch {
        return null
    }
    if (!hull.faces.length) return null
    const index = new Map<Vector3, number>()
    const vertices: number[] = []
    const faces: number[][] = []
    const indices: number[] = []
    for (const face of hull.faces) {
        const loop: number[] = []
        let edge = face.edge
        do {
            const p = edge.head().point
            let i = index.get(p)
            if (i === undefined) {
                i = vertices.length / 3
                index.set(p, i)
                vertices.push(p.x, p.y, p.z)
            }
            loop.push(i)
            edge = edge.next
        } while (edge !== face.edge)
        faces.push(loop)
        for (let k = 1; k + 1 < loop.length; k++) indices.push(loop[0], loop[k], loop[k + 1])
    }
    return {vertices: new Float32Array(vertices), indices: new Uint32Array(indices), faces}
}

/**
 * A collider component's primitive with its own axes scaled by `k` (x, y, z of the shape's frame; a round shape's axis
 * is its y). A sphere or the round section of the others takes the larger of its scales (an ellipse as its bounding circle).
 */
function primitiveShape(params: ColliderShapeParams, type: PhysicsShapeType, k: number[]): PhysicsShape {
    const he = params.halfExtents
    if (type === 'box') return {type: 'box', halfExtents: {x: Math.max((he[0] ?? 0.5) * k[0], 1e-4), y: Math.max((he[1] ?? 0.5) * k[1], 1e-4), z: Math.max((he[2] ?? 0.5) * k[2], 1e-4)}}
    if (type === 'sphere') return {type: 'sphere', radius: Math.max(params.radius * Math.max(k[0], k[1], k[2]), 1e-4)}
    const t = type === 'capsule' || type === 'cylinder' || type === 'cone' ? type : 'cylinder'
    return {type: t, radius: Math.max(params.radius * Math.max(k[0], k[2]), 1e-4), halfHeight: Math.max(params.halfHeight * k[1], t === 'capsule' ? 0 : 1e-4)}
}

/** Points on a primitive's surface (its corners; 16 around a round one), for its hull once skewed. */
function primitivePoints(shape: PhysicsShape): Float32Array {
    const out: number[] = []
    const ring = (y: number, r: number) => { for (let i = 0; i < 16; i++) { const t = i / 16 * Math.PI * 2; out.push(Math.cos(t) * r, y, Math.sin(t) * r) } }
    switch (shape.type) {
    case 'box': {
        const h = shape.halfExtents
        for (const x of [-h.x, h.x]) for (const y of [-h.y, h.y]) for (const z of [-h.z, h.z]) out.push(x, y, z)
        break
    }
    case 'sphere':
    case 'capsule': {
        const r = shape.radius, hh = shape.type === 'capsule' ? shape.halfHeight : 0
        for (let j = 1; j < 8; j++) {
            const phi = j / 8 * Math.PI
            const y = Math.cos(phi) * r
            ring(y + (y >= 0 ? hh : -hh), Math.sin(phi) * r)
            if (hh > 0 && j === 4) ring(-hh, r)
        }
        out.push(0, r + hh, 0, 0, -r - hh, 0)
        break
    }
    case 'cylinder': ring(shape.halfHeight, shape.radius); ring(-shape.halfHeight, shape.radius); break
    case 'cone': ring(-shape.halfHeight, shape.radius); out.push(0, shape.halfHeight, 0); break
    default: break
    }
    return new Float32Array(out)
}

/**
 * A round shape's scales: its section's (the bounding circle of the ellipse it becomes: the largest stretch of the
 * section's plane, its largest singular value) and its axis's. Null for a capsule scaled other than evenly: its ends are
 * spheres, ellipsoids once stretched (cut off by a primitive), so it is a hull, as an 'auto' capsule.
 */
function roundScales(type: PhysicsShapeType, cx: Vector3, cy: Vector3, cz: Vector3): {radial: number, ky: number} | null {
    const g11 = cx.dot(cx), g12 = cx.dot(cz), g22 = cz.dot(cz)
    const radial = Math.sqrt((g11 + g22 + Math.sqrt((g11 - g22) ** 2 + 4 * g12 * g12)) / 2)
    const low = Math.sqrt(Math.max(0, (g11 + g22 - Math.sqrt((g11 - g22) ** 2 + 4 * g12 * g12)) / 2))
    const ky = cy.length()
    if (type === 'capsule' && (Math.abs(ky - radial) > 1e-6 * radial || Math.abs(low - radial) > 1e-6 * radial)) return null
    return {radial, ky}
}

/** The shape parameters of a collider component (see `PhysicsColliderComponent`). */
export interface ColliderShapeParams {
    shape: 'auto' | PhysicsShapeType
    fit: boolean
    halfExtents: number[]
    radius: number
    halfHeight: number
    axis: 'x' | 'y' | 'z'
    offsetPosition: number[]
    offsetRotation: number[]
}

const AXIS_INDEX = {x: 0, y: 1, z: 2} as const

/**
 * The shape of a collider component on `object`, placed in `frame` (its body's pose; world space without one): fitted
 * to the object's geometry ({@link shapeFromObject}) with `fit` or for the shapes that need vertices (hull, trimesh,
 * heightfield), else from the component's parameters, in the object's frame with its world scale baked in. What every
 * physics plugin builds its collider from.
 */
export function shapeFromCollider(params: ColliderShapeParams, object: Object3D, frame: PhysicsFrame | null | undefined, dynamic: boolean, skip?: (object: Object3D) => boolean): PhysicsShapeDesc | null {
    const type = params.shape
    if (params.fit || type === 'auto' || type === 'hull' || type === 'trimesh' || type === 'heightfield') {
        return shapeFromObject(object, {shape: type, frame, dynamic, skip})
    }
    const {position, quaternion, scale} = worldPose(object, new Vector3(), new Quaternion(), new Vector3())
    const op = params.offsetPosition, or = params.offsetRotation
    // the shape's own frame in the object's: the offset rotation, and for the round shapes their axis to local y
    const rot = new Quaternion(or[0] ?? 0, or[1] ?? 0, or[2] ?? 0, or[3] ?? 1).normalize()
    const a = AXIS_INDEX[params.axis] ?? 1
    if (type !== 'box' && type !== 'sphere') rot.multiply(axisRotation(a, _q))
    const desc: PhysicsShapeDesc = {
        shape: primitiveShape(params, type, [1, 1, 1]),
        position: new Vector3((op[0] ?? 0) * scale.x, (op[1] ?? 0) * scale.y, (op[2] ?? 0) * scale.z),
        quaternion: rot,
    }
    // the object's scale applies after the shape's rotation (scale x rotation x shape): the shape's axes turned and
    // scaled. While they stay at right angles (quarter turns, a uniform scale; for a round shape its axis and its
    // section, a turn about its axis changes nothing) it is a primitive with each axis's scale and their directions as
    // its rotation; else it is skewed, and the hull of the primitive's points
    // signed: a negative scale mirrors the turned shape (a box turned +45 degrees on an object mirrored in x lies at -45)
    const s = scale
    const col = (x: number, y: number, z: number) => new Vector3(x, y, z).applyQuaternion(rot).multiply(s)
    const cx = col(1, 0, 0), cy = col(0, 1, 0), cz = col(0, 0, 1)
    const right = (u: Vector3, v: Vector3) => Math.abs(u.dot(v)) <= 1e-6 * u.length() * v.length()
    if (type === 'sphere') {
        // an ellipsoid once scaled unevenly: its bounding sphere
        desc.shape = primitiveShape(params, type, [Math.abs(s.x), Math.abs(s.y), Math.abs(s.z)])
        desc.quaternion.identity()
    } else if (type === 'box' && right(cx, cy) && right(cy, cz) && right(cx, cz)) {
        const k = [cx.length(), cy.length(), cz.length()]
        desc.shape = primitiveShape(params, type, k)
        // mirrored (a left-handed basis): the box is the same with its z axis the other way
        if (_v.crossVectors(cx, cy).dot(cz) < 0) cz.negate()
        desc.quaternion.setFromRotationMatrix(_m.makeBasis(cx.divideScalar(k[0]), cy.divideScalar(k[1]), cz.divideScalar(k[2])))
    } else if (type !== 'box' && right(cy, cx) && right(cy, cz) && roundScales(type, cx, cy, cz)) {
        const {radial, ky} = roundScales(type, cx, cy, cz)!
        desc.shape = primitiveShape(params, type, [radial, ky, radial])
        // z from x and y: right-handed even when mirrored (the section is round), the axis keeps its direction (a cone's tip)
        const y = cy.divideScalar(ky), x = cx.normalize()
        desc.quaternion.setFromRotationMatrix(_m.makeBasis(x, y, new Vector3().crossVectors(x, y)))
    } else {
        const points = primitivePoints(primitiveShape(params, type, [1, 1, 1]))
        for (let i = 0; i < points.length; i += 3) {
            _v.set(points[i], points[i + 1], points[i + 2]).applyQuaternion(rot).multiply(s)
            points[i] = _v.x; points[i + 1] = _v.y; points[i + 2] = _v.z
        }
        desc.shape = {type: 'hull', points}
        desc.quaternion.identity()
    }
    return placeShape(desc, position, quaternion, frame)
}
