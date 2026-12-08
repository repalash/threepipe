import type {RAPIER, RapierPhysics} from '@threepipe/rapier'
import type {DamageCastHit, DamageClosestPoints, DamageEngine, DamagePairFilter, SymMat3} from '../crush'
import type {DamagePrimitive, Motion} from '../impacts'
import {add3, conj, qmul, Q4, rotate, scale3, sub3, V3, v3} from '../math'
import {DEFAULT_HULL_GROUPS} from './RapierDamageParts'

/**
 * The crush's engine ({@link DamageEngine}) on `@threepipe/rapier`'s {@link RapierPhysics}, for one damage body: the
 * scene queries in the hull's interaction groups (`options.groups`, read when queried; default
 * {@link DEFAULT_HULL_GROUPS}), the contact filter in `RapierPhysics.contactFilters` (Rapier asks it for the pairs of
 * colliders with `ActiveHooks.FILTER_CONTACT_PAIRS`: the hull's cells have them from the start).
 */
export class RapierDamageEngine implements DamageEngine<RAPIER.Collider, RAPIER.RigidBody> {
    private _filter: DamagePairFilter | null = null

    constructor(readonly physics: RapierPhysics, readonly options: {readonly groups?: number} = {}) {}

    get dt() { return this.physics.dt }
    get steps() { return this.physics.steps }

    colliderId(c: RAPIER.Collider) { return c.handle }
    bodyId(b: RAPIER.RigidBody) { return b.handle }

    bodyValid(b: RAPIER.RigidBody) { return b.isValid() }
    isDynamic(b: RAPIER.RigidBody) { return b.isDynamic() }
    translation(b: RAPIER.RigidBody): V3 { return v3(b.translation()) }
    rotation(b: RAPIER.RigidBody): Q4 { const q = b.rotation(); return {x: q.x, y: q.y, z: q.z, w: q.w} }
    motion(b: RAPIER.RigidBody): Motion { return {v: v3(b.linvel()), w: v3(b.angvel()), com: v3(b.worldCom())} }

    /**
     * Its velocities, or for a position-driven kinematic body, the motion to its next pose (`setNextKinematicTranslation`
     * / `Rotation`: Rapier gives it that velocity only during the step, so before it its velocities are the last step's,
     * at rest for one just starting to move).
     */
    stepMotion(b: RAPIER.RigidBody): Motion {
        if (b.bodyType() !== this.physics.R.RigidBodyType.KinematicPositionBased) return this.motion(b)
        const dt = this.physics.dt, t = v3(b.translation()), q = b.rotation(), t1 = v3(b.nextTranslation()), q1 = b.nextRotation()
        const com = v3(b.worldCom()), lc = rotate(conj(q), sub3(com, t)), com1 = add3(t1, rotate(q1, lc))
        // the rotation from q to q1 as an axis times its angle, over the step (the short way round)
        let dq = qmul(q1, conj(q))
        if (dq.w < 0) dq = {x: -dq.x, y: -dq.y, z: -dq.z, w: -dq.w}
        const s = Math.hypot(dq.x, dq.y, dq.z), angle = 2 * Math.atan2(s, dq.w), k = s > 1e-12 ? angle / s / dt : 2 / dt
        return {v: scale3(sub3(com1, com), 1 / dt), w: {x: dq.x * k, y: dq.y * k, z: dq.z * k}, com}
    }

    localCom(b: RAPIER.RigidBody): V3 { return v3(b.localCom()) }
    worldCom(b: RAPIER.RigidBody): V3 { return v3(b.worldCom()) }
    velocityAtPoint(b: RAPIER.RigidBody, p: V3): V3 { return v3(b.velocityAtPoint(p)) }
    mass(b: RAPIER.RigidBody) { return b.mass() }
    invMass(b: RAPIER.RigidBody) { return b.invMass() }
    invInertia(b: RAPIER.RigidBody): SymMat3 {
        // copied: rapier.js returns a matrix over its one scratch buffer, which the next body's call overwrites (the
        // crush's reaction reads the car's and a moving obstacle's together)
        const I = b.effectiveWorldInvInertia()
        return {m11: I.m11, m12: I.m12, m13: I.m13, m22: I.m22, m23: I.m23, m33: I.m33}
    }
    applyImpulse(b: RAPIER.RigidBody, impulse: V3) { b.applyImpulse(impulse, true) }
    applyTorqueImpulse(b: RAPIER.RigidBody, impulse: V3) { b.applyTorqueImpulse(impulse, true) }
    applyImpulseAtPoint(b: RAPIER.RigidBody, impulse: V3, point: V3) { b.applyImpulseAtPoint(impulse, point, true) }

    colliderValid(c: RAPIER.Collider) { return c.isValid() }
    parent(c: RAPIER.Collider) { return c.parent() }
    colliderTranslation(c: RAPIER.Collider): V3 { return v3(c.translation()) }
    colliderRotation(c: RAPIER.Collider): Q4 { const q = c.rotation(); return {x: q.x, y: q.y, z: q.z, w: q.w} }
    friction(c: RAPIER.Collider) { return c.friction() }

    primitive(c: RAPIER.Collider): DamagePrimitive | null {
        const T = this.physics.R.ShapeType
        switch (c.shapeType()) {
        case T.Cuboid: {
            const h = c.halfExtents()
            if (h) return {kind: 'box', half: v3(h)}
            break
        }
        case T.Cylinder: return {kind: 'cylinder', halfHeight: c.halfHeight(), radius: c.radius()}
        case T.Ball: return {kind: 'ball', radius: c.radius()}
        default: break
        }
        return null
    }

    pointDistance(c: RAPIER.Collider, p: V3): number | null {
        const pr = c.projectPoint(p, true)
        if (!pr) return null
        return pr.isInside ? 0 : Math.hypot(pr.point.x - p.x, pr.point.y - p.y, pr.point.z - p.z)
    }

    collidersInBox(center: V3, rotation: Q4, half: V3, exclude: RAPIER.RigidBody): RAPIER.Collider[] {
        const R = this.physics.R, found: RAPIER.Collider[] = []
        this.physics.world.intersectionsWithShape(center, rotation, new R.Cuboid(half.x, half.y, half.z), c => { found.push(c); return true },
            R.QueryFilterFlags.EXCLUDE_SENSORS, this.options.groups ?? DEFAULT_HULL_GROUPS, undefined, exclude)
        return found
    }

    castCollider(a: RAPIER.Collider, va: V3, b: RAPIER.Collider, vb: V3, margin: number, maxTime: number): DamageCastHit | null {
        const hit = a.castCollider(va, b, vb, margin, maxTime, false)
        if (!hit) return null
        // the witness and the normal on `b` are in its frame
        const q = b.rotation(), t = v3(b.translation())
        return {time: hit.time_of_impact, normal: rotate(q, v3(hit.normal2)), witness: add3(t, rotate(q, v3(hit.witness2)))}
    }

    closestPoints(a: RAPIER.Collider, b: RAPIER.Collider, maxDistance: number): DamageClosestPoints | null {
        const sc = a.contactCollider(b, maxDistance)
        return sc ? {point1: v3(sc.point1), point2: v3(sc.point2), normal1: v3(sc.normal1), distance: sc.distance} : null
    }

    contactNormal(a: RAPIER.Collider, b: RAPIER.Collider): V3 | null {
        let n: V3 | null = null
        this.physics.world.contactPair(a, b, (m, flipped) => {
            if (n || !m.numContacts()) return
            const mn = m.normal(), s = flipped ? -1 : 1
            n = {x: mn.x * s, y: mn.y * s, z: mn.z * s}
        })
        return n
    }

    convexHullsIntersect(a: Float32Array, ta: V3, qa: Q4, b: Float32Array, tb: V3, qb: Q4) {
        const R = this.physics.R
        return new R.ConvexPolyhedron(a, null).intersectsShape(ta, qa, new R.ConvexPolyhedron(b, null), tb, qb)
    }

    setContactFilter(filter: DamagePairFilter | null) {
        const fs = this.physics.contactFilters
        if (this._filter) {
            const i = fs.indexOf(this._filter)
            if (i >= 0) fs.splice(i, 1)
        }
        this._filter = filter
        if (filter) fs.push(filter)
    }
}
