import type {PhysicsShape, PhysicsShapeDesc} from 'threepipe'
import type {RAPIER, RapierModule} from '../types'

/**
 * A core heightfield's heights (`heights[row * columns + column]`, rows along z) in Rapier's layout: a column-major
 * matrix of (rows) x (columns) heights with rows along z and columns along x (parry's `HeightField`), over the
 * heightfield's subdivisions (one fewer than the heights each way).
 */
function rapierHeights(shape: Extract<PhysicsShape, {type: 'heightfield'}>) {
    const {rows, columns, heights} = shape
    const out = new Float32Array(rows * columns)
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) out[c * rows + r] = heights[r * columns + c]
    return out
}

/** A core shape as a Rapier collider description (no offset). Null when it comes out degenerate (a flat hull). */
export function rapierShapeDesc(R: RapierModule, shape: PhysicsShape): RAPIER.ColliderDesc | null {
    switch (shape.type) {
    case 'box': return R.ColliderDesc.cuboid(shape.halfExtents.x, shape.halfExtents.y, shape.halfExtents.z)
    case 'sphere': return R.ColliderDesc.ball(shape.radius)
    case 'capsule': return R.ColliderDesc.capsule(shape.halfHeight, shape.radius)
    case 'cylinder': return R.ColliderDesc.cylinder(shape.halfHeight, shape.radius)
    case 'cone': return R.ColliderDesc.cone(shape.halfHeight, shape.radius)
    case 'hull': return R.ColliderDesc.convexHull(shape.points)
    case 'trimesh': {
        // FIX_INTERNAL_EDGES: bodies don't catch on the edges between adjacent triangles (see RapierPhysics.addFixedTrimesh)
        const flags = R.TriMeshFlags?.FIX_INTERNAL_EDGES
        return flags !== undefined ? R.ColliderDesc.trimesh(shape.vertices, shape.indices, flags) : R.ColliderDesc.trimesh(shape.vertices, shape.indices)
    }
    case 'heightfield':
        return R.ColliderDesc.heightfield(shape.rows - 1, shape.columns - 1, rapierHeights(shape), {x: shape.size.x, y: 1, z: shape.size.z})
    default: return null
    }
}

/** A core shape placed in a frame as a Rapier collider description (its offset set). */
export function rapierColliderDesc(R: RapierModule, desc: PhysicsShapeDesc): RAPIER.ColliderDesc | null {
    const d = rapierShapeDesc(R, desc.shape)
    if (!d) return null
    const p = desc.position, q = desc.quaternion
    d.setTranslation(p.x, p.y, p.z)
    d.setRotation({x: q.x, y: q.y, z: q.z, w: q.w})
    return d
}

/** A core shape as a Rapier query shape. */
export function rapierShape(R: RapierModule, shape: PhysicsShape): RAPIER.Shape | null {
    switch (shape.type) {
    case 'box': return new R.Cuboid(shape.halfExtents.x, shape.halfExtents.y, shape.halfExtents.z)
    case 'sphere': return new R.Ball(shape.radius)
    case 'capsule': return new R.Capsule(shape.halfHeight, shape.radius)
    case 'cylinder': return new R.Cylinder(shape.halfHeight, shape.radius)
    case 'cone': return new R.Cone(shape.halfHeight, shape.radius)
    case 'hull': return new R.ConvexPolyhedron(shape.points, null)
    case 'trimesh': return new R.TriMesh(shape.vertices, shape.indices)
    case 'heightfield': return new R.Heightfield(shape.rows - 1, shape.columns - 1, rapierHeights(shape), {x: shape.size.x, y: 1, z: shape.size.z})
    default: return null
    }
}
