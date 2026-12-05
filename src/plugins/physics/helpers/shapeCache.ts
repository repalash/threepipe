import type {PhysicsShape} from '../types'

/**
 * Engine shapes made from query shape descriptions, cached by the description's values: a query can pass the same
 * description object every call (a character's capsule) or one it changes between calls (a box it resizes), and gets
 * an engine shape of the sizes it has now. The sizes are compared on every call, nothing is allocated when they are
 * unchanged. Point, vertex and height arrays are compared by identity: pass a new array to change them (edits in
 * place are not seen).
 *
 * A description can have a few entries (`variant`: a plugin's inflated copies for overlap margins, say), the most
 * recent first.
 */
export class PhysicsShapeCache<T> {
    private readonly _entries = new WeakMap<PhysicsShape, ShapeCacheEntry<T>[]>()

    /**
     * @param maxVariants - entries kept per description (the oldest goes)
     * @param dispose - called for an entry that goes
     */
    constructor(readonly maxVariants = 4, readonly dispose?: (value: T) => void) {}

    /** The cached value for the shape as it is now (and `variant`), or `create`'s (null: not cached). */
    get(shape: PhysicsShape, create: (shape: PhysicsShape) => T | null, variant = 0): T | null {
        let list = this._entries.get(shape)
        if (list) {
            for (let i = 0; i < list.length; i++) {
                const e = list[i]
                if (e.variant !== variant) continue
                if (sameParams(shape, e)) return e.value
                list.splice(i, 1)
                this.dispose?.(e.value)
                break
            }
        }
        const value = create(shape)
        if (value === null) return null
        if (!list) this._entries.set(shape, list = [])
        const e: ShapeCacheEntry<T> = {variant, value, type: shape.type, n0: 0, n1: 0, n2: 0, n3: 0, a0: null, a1: null}
        readParams(shape, e)
        list.unshift(e)
        if (list.length > this.maxVariants) {
            const old = list.pop()!
            this.dispose?.(old.value)
        }
        return value
    }
}

interface ShapeCacheEntry<T> {
    variant: number
    value: T
    type: PhysicsShape['type']
    n0: number
    n1: number
    n2: number
    n3: number
    a0: unknown
    a1: unknown
}

function readParams(s: PhysicsShape, e: ShapeCacheEntry<unknown>) {
    e.type = s.type
    e.n0 = e.n1 = e.n2 = e.n3 = 0
    e.a0 = e.a1 = null
    switch (s.type) {
    case 'box': e.n0 = s.halfExtents.x; e.n1 = s.halfExtents.y; e.n2 = s.halfExtents.z; break
    case 'sphere': e.n0 = s.radius; break
    case 'capsule':
    case 'cylinder':
    case 'cone': e.n0 = s.radius; e.n1 = s.halfHeight; break
    case 'hull': e.a0 = s.points; e.n0 = s.points.length; break
    case 'trimesh': e.a0 = s.vertices; e.a1 = s.indices; e.n0 = s.vertices.length; e.n1 = s.indices.length; break
    case 'heightfield': e.a0 = s.heights; e.n0 = s.rows; e.n1 = s.columns; e.n2 = s.size.x; e.n3 = s.size.z; break
    }
}

function sameParams(s: PhysicsShape, e: ShapeCacheEntry<unknown>) {
    if (s.type !== e.type) return false
    switch (s.type) {
    case 'box': return e.n0 === s.halfExtents.x && e.n1 === s.halfExtents.y && e.n2 === s.halfExtents.z
    case 'sphere': return e.n0 === s.radius
    case 'capsule':
    case 'cylinder':
    case 'cone': return e.n0 === s.radius && e.n1 === s.halfHeight
    case 'hull': return e.a0 === s.points && e.n0 === s.points.length
    case 'trimesh': return e.a0 === s.vertices && e.a1 === s.indices && e.n0 === s.vertices.length && e.n1 === s.indices.length
    case 'heightfield': return e.a0 === s.heights && e.n0 === s.rows && e.n1 === s.columns && e.n2 === s.size.x && e.n3 === s.size.z
    default: return false
    }
}
