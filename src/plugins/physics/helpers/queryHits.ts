import {Vector3} from 'three'
import type {IObject3D} from '../../../core'
import type {PhysicsRayHit, PhysicsShapeHit, V3Like} from '../types'

/** A ray hit to pass as `out` to {@link IPhysicsPlugin.raycast} (no allocation per query: per step code reuses one). */
export function createPhysicsRayHit(): PhysicsRayHit {
    return {object: null as unknown as IObject3D, collider: null as unknown as IObject3D, point: new Vector3(), normal: new Vector3(), distance: 0, materialId: 0, velocity: new Vector3()}
}

/** A shape hit to pass as `out` to {@link IPhysicsPlugin.shapeCast}. */
export function createPhysicsShapeHit(): PhysicsShapeHit {
    return {...createPhysicsRayHit(), fraction: 0, startedInside: false}
}

/**
 * For physics plugins: a ray hit written into `out` (its vectors set, nothing allocated), or a new one without it. The
 * normal is normalized.
 */
export function writePhysicsRayHit<T extends PhysicsRayHit = PhysicsRayHit>(out: T | undefined, object: IObject3D, collider: IObject3D, point: V3Like, normal: V3Like, distance: number, materialId: number, velocity: V3Like): T {
    const hit = (out ?? createPhysicsRayHit()) as T
    hit.object = object
    hit.collider = collider
    hit.point.set(point.x, point.y, point.z)
    hit.normal.set(normal.x, normal.y, normal.z).normalize()
    hit.distance = distance
    hit.materialId = materialId
    hit.velocity.set(velocity.x, velocity.y, velocity.z)
    return hit
}
