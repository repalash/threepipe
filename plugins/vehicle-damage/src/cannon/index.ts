/**
 * `@threepipe/vehicle-damage/cannon`: a damage body on a cannon-es world, from rigid impacts only. A
 * {@link CannonDamageBody} is a cannon-es body with the damage lattice in its frame: its hull shapes are rebuilt from the
 * dented lattice when it settles, and the contact impulses of each step dent the lattice through the core's
 * `RigidImpacts` and `applyContact`. cannon-es has no crush (no contact filter per pair before its solver, no closest
 * points, no swept shape test): a heavy obstacle stops the body as a rigid contact, and dents it by that impulse.
 *
 * No runtime import of cannon-es: the module you pass in is used (`import * as CANNON from '@threepipe/cannon-es'`, threepipe's fork of cannon-es).
 * @module
 */
export {CannonDamageBody} from './CannonDamageBody'
export type {CannonDamageBodyOptions, CannonDamageBodyEventMap} from './CannonDamageBody'
export {CannonDamageEngine} from './CannonDamageEngine'
export type {CannonModule} from './CannonDamageEngine'
