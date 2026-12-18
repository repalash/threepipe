import type {RAPIER} from '@threepipe/rapier'
import type {DamageImpact, RapierDamageBody} from './RapierDamageBody'

/**
 * The damage bodies of one world, for what involves more than one of them.
 *
 * - A body finds the other damage body of a contact (`RapierDamageBody.carOf`): two damage bodies crush each other,
 *   each pressing the other's hull box into its lattice (each to the middle of their overlap), as one obstacle per
 *   body, and they share the reactions so that momentum is conserved.
 * - Every impact goes to each body in turn ({@link handleImpact}): a body takes the events on its own colliders and
 *   leaves the rest (a rigid impact with a light prop, a loose panel's joint load).
 *
 * The order is the order the bodies were added, so a run's impact handling is the same each time.
 */
export class DamageRoster {
    readonly bodies: RapierDamageBody[] = []
    private readonly _carOf = (body: RAPIER.RigidBody) => this.carOf(body)

    add(body: RapierDamageBody) {
        if (this.bodies.includes(body)) return
        this.bodies.push(body)
        body.carOf = this._carOf
    }

    remove(body: RapierDamageBody) {
        const i = this.bodies.indexOf(body)
        if (i >= 0) this.bodies.splice(i, 1)
        if (body.carOf === this._carOf) body.carOf = null
    }

    /** The damage body whose rigid body this is (null: none of this roster). */
    carOf(body: RAPIER.RigidBody): RapierDamageBody | null {
        const h = body.handle
        for (const b of this.bodies) if (b.body.handle === h) return b
        return null
    }

    /** Feeds an impact event to every body; true if any took it. */
    handleImpact(e: DamageImpact) {
        let any = false
        for (const b of this.bodies) any = b.handleImpact(e) || any
        return any
    }
}
