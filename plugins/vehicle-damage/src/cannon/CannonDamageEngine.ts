import type * as CANNON from '@threepipe/cannon-es'
import type {DamageBodyEngine, DamagePrimitive} from '../impacts'
import {add3, conj, cross3, qmul, Q4, rotate, sub3, V3, v3} from '../math'

/** The cannon-es module the caller passes in (`import * as CANNON from '@threepipe/cannon-es'`): nothing imports it at runtime. */
export type CannonModule = typeof CANNON

/**
 * The rigid impacts' engine ({@link DamageBodyEngine}) on a cannon-es world. A collider is a shape (on its body: cannon-es
 * has no collider without one, a fixed one is on a static body), its pose the body's with the shape's offset and
 * orientation.
 */
export class CannonDamageEngine implements DamageBodyEngine<CANNON.Shape, CANNON.Body> {
    constructor(readonly C: CannonModule, readonly world: CANNON.World) {}

    get steps() { return this.world.stepnumber }

    colliderId(c: CANNON.Shape) { return c.id }
    bodyId(b: CANNON.Body) { return b.id }
    isDynamic(b: CANNON.Body) { return b.type === this.C.Body.DYNAMIC }
    mass(b: CANNON.Body) { return b.mass }
    /** cannon-es's centre of mass is the body's origin. */
    velocityAtPoint(b: CANNON.Body, p: V3): V3 { return add3(v3(b.velocity), cross3(v3(b.angularVelocity), sub3(p, v3(b.position)))) }
    colliderValid(c: CANNON.Shape) { return !!c.body && c.body.world === this.world }
    parent(c: CANNON.Shape) { return c.body }

    colliderTranslation(c: CANNON.Shape): V3 {
        const b = c.body!, i = b.shapes.indexOf(c)
        return add3(v3(b.position), rotate(q4(b.quaternion), v3(b.shapeOffsets[i])))
    }

    colliderRotation(c: CANNON.Shape): Q4 {
        const b = c.body!, i = b.shapes.indexOf(c)
        return qmul(q4(b.quaternion), q4(b.shapeOrientations[i]))
    }

    primitive(c: CANNON.Shape): DamagePrimitive | null {
        const T = this.C.Shape.types
        switch (c.type) {
        case T.BOX: return {kind: 'box', half: v3((c as CANNON.Box).halfExtents)}
        case T.SPHERE: return {kind: 'ball', radius: (c as CANNON.Sphere).radius}
        // cannon-es's cylinder runs along its local y, a prism of numSegments sides: the round cylinder around it
        case T.CYLINDER: {
            const cy = c as CANNON.Cylinder
            return {kind: 'cylinder', halfHeight: cy.height / 2, radius: Math.max(cy.radiusTop, cy.radiusBottom)}
        }
        default: return null
        }
    }

    /** Boxes, spheres, cylinders (as round) and planes (their +z side is outside); null for the other shapes. */
    pointDistance(c: CANNON.Shape, p: V3): number | null {
        if (!this.colliderValid(c)) return null
        const l = rotate(conj(this.colliderRotation(c)), sub3(p, this.colliderTranslation(c)))
        const T = this.C.Shape.types
        switch (c.type) {
        case T.BOX: {
            const h = (c as CANNON.Box).halfExtents
            return Math.hypot(Math.max(Math.abs(l.x) - h.x, 0), Math.max(Math.abs(l.y) - h.y, 0), Math.max(Math.abs(l.z) - h.z, 0))
        }
        case T.SPHERE: return Math.max(0, Math.hypot(l.x, l.y, l.z) - (c as CANNON.Sphere).radius)
        case T.CYLINDER: {
            const cy = c as CANNON.Cylinder
            return Math.hypot(Math.max(Math.hypot(l.x, l.z) - Math.max(cy.radiusTop, cy.radiusBottom), 0), Math.max(Math.abs(l.y) - cy.height / 2, 0))
        }
        case T.PLANE: return Math.max(0, l.z)
        default: return null
        }
    }
}

/** A cannon-es quaternion as a plain one. */
export const q4 = (q: {x: number, y: number, z: number, w: number}): Q4 => ({x: q.x, y: q.y, z: q.z, w: q.w})
