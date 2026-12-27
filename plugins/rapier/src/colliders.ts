import {Box3, BufferGeometry, Matrix4, Object3D, Quaternion, Vector3} from 'three'
import type {RAPIER, RapierModule, V3, Q4, ColliderOptions} from './types'
import type {RapierPhysics} from './RapierPhysics'

/** Collider shapes made from a three.js geometry; 'auto' picks one from the geometry type. */
export const colliderShapes = ['auto', 'box', 'sphere', 'capsule', 'cylinder', 'convex', 'trimesh'] as const
export type ColliderShape = typeof colliderShapes[number]

/** A rigid frame (a body's pose): world position and rotation, no scale. */
export interface Frame {
    position: V3
    quaternion: Q4
}

export interface GeometryShapeOptions {
    /** Scale baked into the shape (the object's world scale): bodies and colliders have no scale. Default 1. */
    scale?: V3
    /**
     * For 'auto' on a geometry with no primitive match: a convex hull for a dynamic body (default), a triangle mesh for a
     * fixed one. A triangle mesh has no volume, so it gives a dynamic body no mass: use it for fixed and kinematic bodies.
     */
    dynamic?: boolean
}

interface GeometryParams {width?: number, height?: number, depth?: number, radius?: number, radiusTop?: number, radiusBottom?: number, length?: number, phiLength?: number, thetaStart?: number, thetaLength?: number}
const _v = new Vector3(), _v2 = new Vector3(), _s = new Vector3(), _q = new Quaternion(), _q2 = new Quaternion()
const _box = new Box3(), _m = new Matrix4()
const Y = new Vector3(0, 1, 0)
const AXES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]

const isUniform = (s: V3) => Math.abs(Math.abs(s.x) - Math.abs(s.y)) < 1e-6 * Math.abs(s.x) + 1e-12 && Math.abs(Math.abs(s.x) - Math.abs(s.z)) < 1e-6 * Math.abs(s.x) + 1e-12

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-4 * Math.max(Math.abs(a), Math.abs(b), 1e-6)

/**
 * Whether a three.js primitive's vertices are still as its constructor made them, up to a translation (a shape is
 * placed at the bounding box's centre). `geometry.rotateX/Y/Z`, `scale` and `applyMatrix4` move the vertices but keep
 * the type and `parameters`, so a shape read from those would be wrong (a cylinder rotated onto x read as one along y).
 * Boxes: the bounding box is the parameters' size. Cylinders and capsules: the height along y, a round cross-section
 * (a capsule's of its radius), and the first vertex where the constructor puts it (a top-rim vertex, the bottom pole), which also catches a rotation
 * that keeps the bounding box (a cylinder as tall as it is wide, turned onto z).
 */
function primitiveIntact(geometry: BufferGeometry): boolean {
    const p = (geometry as BufferGeometry & {parameters?: GeometryParams}).parameters
    if (!p) return false
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const bb = geometry.boundingBox!, size = bb.getSize(new Vector3()), c = bb.getCenter(new Vector3())
    const pos = geometry.getAttribute('position'), y0 = pos.getY(0) - c.y
    switch (geometry.type) {
    case 'BoxGeometry': return near(size.x, p.width!) && near(size.y, p.height!) && near(size.z, p.depth!)
    case 'CylinderGeometry': return near(size.y, p.height!) && near(size.x, size.z) && near(y0, size.y / 2)
    // the radius too: scaled evenly across (scale(2, 1, 2)) its height and its pole stay, its ends turn into ellipsoids
    // the middle section: `length` in its parameters before three.js r180, `height` from r180
    case 'CapsuleGeometry':
        return near(size.y, (p.height ?? p.length)! + 2 * p.radius!) && near(size.x, 2 * p.radius!) && near(size.z, 2 * p.radius!) && near(y0, -size.y / 2) &&
            Math.abs(pos.getX(0) - c.x) <= 1e-4 * size.y && Math.abs(pos.getZ(0) - c.z) <= 1e-4 * size.y
    default: return false
    }
}

/**
 * The shape 'auto' resolves to for a geometry: its primitive where there is one (and its vertices are still the
 * primitive's: {@link primitiveIntact}; a sphere with a cube for a bounding box, so also rotated or scaled evenly),
 * else a hull (always the vertices' own shape) or a triangle mesh.
 */
export function autoShape(geometry: BufferGeometry, options: GeometryShapeOptions = {}): Exclude<ColliderShape, 'auto'> {
    const s = options.scale ?? {x: 1, y: 1, z: 1}
    const p = (geometry as BufferGeometry & {parameters?: GeometryParams}).parameters
    switch (geometry.type) {
    case 'BoxGeometry': return primitiveIntact(geometry) ? 'box' : 'convex'
    case 'SphereGeometry': {
        if (!geometry.boundingBox) geometry.computeBoundingBox()
        const size = geometry.boundingBox!.getSize(new Vector3())
        // and all of it (an octant's bounding box is a cube too): phi a turn, theta from pole to pole
        const whole = !p || (p.phiLength ?? 2 * Math.PI) >= 2 * Math.PI - 1e-6 && (p.thetaStart ?? 0) <= 1e-6 && (p.thetaLength ?? Math.PI) >= Math.PI - 1e-6
        return whole && isUniform(s) && near(size.x, size.y) && near(size.x, size.z) ? 'sphere' : 'convex'
    }
    // a capsule's ends are spheres: any uneven scale makes them ellipsoids (a cylinder only needs x and z equal)
    case 'CapsuleGeometry': return primitiveIntact(geometry) && isUniform(s) ? 'capsule' : 'convex'
    // all the way round (a sector, thetaLength under a turn, is not the cylinder: its vertices are still the
    // constructor's, so primitiveIntact can't tell)
    case 'CylinderGeometry':
        return p && p.radiusTop === p.radiusBottom && (p.thetaLength ?? 2 * Math.PI) >= 2 * Math.PI - 1e-6 && primitiveIntact(geometry) &&
            Math.abs(Math.abs(s.x) - Math.abs(s.z)) < 1e-6 ? 'cylinder' : 'convex'
    default: return options.dynamic === false ? 'trimesh' : 'convex'
    }
}

/** The geometry's positions scaled, as a flat xyz array. */
export function scaledPositions(geometry: BufferGeometry, scale: V3 = {x: 1, y: 1, z: 1}) {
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
function flipWinding(indices: Uint32Array) {
    for (let i = 0; i + 2 < indices.length; i += 3) { const t = indices[i + 1]; indices[i + 1] = indices[i + 2]; indices[i + 2] = t }
    return indices
}

/**
 * The axis a round shape runs along: y for three.js cylinders and capsules (their own axis) while their vertices are
 * the primitive's ({@link primitiveIntact}), else for a capsule the longest extent, for a cylinder the axis whose
 * cross-section is the most round (the other two extents closest).
 */
function roundAxis(geometry: BufferGeometry, half: Vector3, capsule: boolean) {
    if (geometry.type === (capsule ? 'CapsuleGeometry' : 'CylinderGeometry') && primitiveIntact(geometry)) return 1
    const h = [half.x, half.y, half.z]
    if (capsule) return h[0] >= h[1] && h[0] >= h[2] ? 0 : h[1] >= h[2] ? 1 : 2
    let best = 1, bestDiff = Infinity
    for (let a = 0; a < 3; a++) {
        const d = Math.abs(h[(a + 1) % 3] - h[(a + 2) % 3]) / Math.max(h[(a + 1) % 3], h[(a + 2) % 3], 1e-9)
        if (d < bestDiff - 1e-9) { bestDiff = d; best = a }
    }
    return best
}

/**
 * A collider description for a geometry in its own frame, scaled. The description's translation and rotation hold the
 * shape's offset in that frame (a bounding box's centre, a capsule's axis). Null when the shape comes out degenerate
 * (a flat convex hull, an empty geometry).
 */
export function geometryColliderDesc(R: RapierModule, geometry: BufferGeometry, shape: ColliderShape, options: GeometryShapeOptions = {}): RAPIER.ColliderDesc | null {
    const scale = options.scale ?? {x: 1, y: 1, z: 1}
    const sa = _s.set(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z))
    if (!geometry.getAttribute('position')?.count) return null
    if (shape === 'auto') shape = autoShape(geometry, options)
    if (shape === 'convex') return R.ColliderDesc.convexHull(scaledPositions(geometry, scale))
    if (shape === 'trimesh') {
        const vertices = scaledPositions(geometry, scale), indices = triangleIndex(geometry)
        if (indices.length < 3) return null
        // a mirror turns the triangles over (see flipWinding)
        if (scale.x * scale.y * scale.z < 0) flipWinding(indices)
        const flags = R.TriMeshFlags?.FIX_INTERNAL_EDGES
        return flags !== undefined ? R.ColliderDesc.trimesh(vertices, indices, flags) : R.ColliderDesc.trimesh(vertices, indices)
    }
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const bb = geometry.boundingBox!
    const half = bb.getSize(_v).multiply(sa).multiplyScalar(0.5)
    const center = bb.getCenter(_v2).multiply(scale as Vector3)
    let desc: RAPIER.ColliderDesc
    _q.identity()
    if (shape === 'box') {
        desc = R.ColliderDesc.cuboid(Math.max(half.x, 1e-4), Math.max(half.y, 1e-4), Math.max(half.z, 1e-4))
    } else if (shape === 'sphere') {
        // from the vertices (the bounding sphere: exact for a sphere), not a SphereGeometry's constructor parameters,
        // which stay as they were when its vertices are scaled or moved (geometry.scale, applyMatrix4)
        if (!geometry.boundingSphere) geometry.computeBoundingSphere()
        const radius = geometry.boundingSphere!.radius * Math.max(sa.x, sa.y, sa.z)
        center.copy(geometry.boundingSphere!.center).multiply(scale as Vector3)
        desc = R.ColliderDesc.ball(Math.max(radius, 1e-4))
    } else { // capsule, cylinder: along y in Rapier, rotated onto the geometry's axis
        const capsule = shape === 'capsule'
        const axis = roundAxis(geometry, half, capsule)
        const h = [half.x, half.y, half.z]
        const radius = Math.max(h[(axis + 1) % 3], h[(axis + 2) % 3], 1e-4)
        const halfHeight = capsule ? Math.max(h[axis] - radius, 0) : Math.max(h[axis], 1e-4)
        desc = capsule ? R.ColliderDesc.capsule(halfHeight, radius) : R.ColliderDesc.cylinder(halfHeight, radius)
        _q.setFromUnitVectors(Y, AXES[axis])
    }
    desc.setTranslation(center.x, center.y, center.z)
    desc.setRotation({x: _q.x, y: _q.y, z: _q.z, w: _q.w})
    return desc
}

/** `object`'s world pose and scale. */
export function worldPose(object: Object3D, position = new Vector3(), quaternion = new Quaternion(), scale = new Vector3()) {
    object.updateWorldMatrix(true, false)
    object.matrixWorld.decompose(position, quaternion, scale)
    return {position, quaternion, scale}
}

/**
 * Places a description (holding an offset in its object's frame) relative to `frame` (a body's pose): the offset is
 * composed with the object's world pose relative to the frame. Without a frame, in world space (a fixed collider).
 */
export function placeColliderDesc(desc: RAPIER.ColliderDesc, objectPosition: V3, objectQuaternion: Q4, frame?: Frame | null) {
    // the object's pose relative to the frame
    const relQ = _q2.set(objectQuaternion.x, objectQuaternion.y, objectQuaternion.z, objectQuaternion.w)
    const relT = _v.set(objectPosition.x, objectPosition.y, objectPosition.z)
    if (frame) {
        _q.set(frame.quaternion.x, frame.quaternion.y, frame.quaternion.z, frame.quaternion.w).invert()
        relT.sub(_v2.set(frame.position.x, frame.position.y, frame.position.z)).applyQuaternion(_q)
        relQ.premultiply(_q)
    }
    const t = desc.translation, r = desc.rotation
    const offset = _v2.set(t.x, t.y, t.z).applyQuaternion(relQ).add(relT)
    const rot = _q.set(r.x, r.y, r.z, r.w).premultiply(relQ)
    desc.setTranslation(offset.x, offset.y, offset.z)
    desc.setRotation({x: rot.x, y: rot.y, z: rot.z, w: rot.w})
    return desc
}

/**
 * A collider description for a mesh, with its world scale baked in, placed relative to `frame` (the pose of the body
 * it goes on), or in world space without one. Null for an object without geometry or a degenerate shape.
 */
export function objectColliderDesc(R: RapierModule, object: Object3D, shape: ColliderShape = 'auto', frame?: Frame | null, options: Omit<GeometryShapeOptions, 'scale'> = {}): RAPIER.ColliderDesc | null {
    const geometry = (object as Object3D & {geometry?: BufferGeometry}).geometry
    if (!geometry?.isBufferGeometry) return null
    const {position, quaternion, scale} = worldPose(object)
    const desc = geometryColliderDesc(R, geometry, shape, {...options, scale})
    return desc ? placeColliderDesc(desc, position, quaternion, frame) : null
}

/**
 * A box around every mesh under `root` (its own geometry included), in `frame` (a body's pose), for an object with no
 * geometry of its own (a group). Null when there is no geometry.
 * @param skip - leaves out an object below `root` and everything under it when it returns true (a child with a body of
 * its own: its geometry is its body's)
 */
export function boundsColliderDesc(R: RapierModule, root: Object3D, frame: Frame, skip?: (object: Object3D) => boolean): RAPIER.ColliderDesc | null {
    root.updateWorldMatrix(true, true)
    const inv = _m.compose(_v.set(frame.position.x, frame.position.y, frame.position.z), _q.set(frame.quaternion.x, frame.quaternion.y, frame.quaternion.z, frame.quaternion.w), _s.set(1, 1, 1)).invert()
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
    const half = total.getSize(_v).multiplyScalar(0.5), c = total.getCenter(_v2)
    return R.ColliderDesc.cuboid(Math.max(half.x, 1e-4), Math.max(half.y, 1e-4), Math.max(half.z, 1e-4)).setTranslation(c.x, c.y, c.z)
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

/** World-space vertices and a triangle index of a mesh (non-indexed geometry gets a sequential index), wound as the mesh
 * is drawn (a mirrored world matrix turns the index over, see flipWinding). */
export function worldTriangles(mesh: Object3D & {geometry: BufferGeometry}): {vertices: Float32Array, indices: Uint32Array} {
    mesh.updateWorldMatrix(true, false)
    const pos = mesh.geometry.getAttribute('position')
    const e = mesh.matrixWorld.elements
    const vertices = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
        vertices[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]
        vertices[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]
        vertices[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]
    }
    const indices = triangleIndex(mesh.geometry)
    if (mesh.matrixWorld.determinant() < 0) flipWinding(indices)
    return {vertices, indices}
}

const visibleInScene = (o: Object3D | null): boolean => {
    for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false
    return true
}

export interface FixedColliders {
    readonly colliders: {object: Object3D, collider: RAPIER.Collider}[]
    /** Turns each collider on or off to match its mesh's visibility; wakes the bodies when one changed. */
    sync(): void
    /** Removes the colliders. */
    dispose(): void
}

/**
 * Fixed triangle mesh colliders (world space) for every mesh under `root` that `filter` accepts (default: all meshes):
 * a level's floor, walls and ramps. Each collider follows its mesh's visibility through `sync()`.
 * @param options.warnInsideOut - warn about closed meshes wound inward (their colliders push the wrong way); open meshes like a
 * ground plane have no meaningful volume, return false for them in `isClosed`.
 */
export function createFixedColliders(physics: RapierPhysics, root: Object3D, options: ColliderOptions & {
    filter?: (o: Object3D) => boolean, isClosed?: (o: Object3D) => boolean, warnInsideOut?: boolean,
} = {}): FixedColliders {
    const {filter, isClosed, warnInsideOut = true, ...o} = options
    const colliders: {object: Object3D, collider: RAPIER.Collider}[] = []
    root.traverse(obj => {
        const mesh = obj as Object3D & {geometry?: BufferGeometry, isMesh?: boolean}
        if (!mesh.isMesh || !mesh.geometry?.getAttribute('position') || filter && !filter(obj)) return
        const {vertices, indices} = worldTriangles(mesh as Object3D & {geometry: BufferGeometry})
        if (indices.length < 3) return
        if (warnInsideOut && isClosed?.(obj) && signedVolume(vertices, indices) < -1e-3)
            console.warn(`RapierPhysics: ${obj.name} is wound inward; its collider will push bodies the wrong way`)
        colliders.push({object: obj, collider: physics.addFixedTrimesh(vertices, indices, o)})
    })
    const sync = () => {
        let changed = false
        for (const {object, collider} of colliders) {
            const on = visibleInScene(object)
            if (collider.isEnabled() !== on) { collider.setEnabled(on); changed = true }
        }
        // a sleeping body resting on a collider that went away would hang in the air
        if (changed) physics.wakeAll()
    }
    sync()
    return {
        colliders,
        sync,
        dispose() {
            for (const {collider} of colliders) physics.removeCollider(collider, false)
            colliders.length = 0
            physics.wakeAll()
        },
    }
}
