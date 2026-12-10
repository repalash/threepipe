/**
 * `@threepipe/vehicle-damage/rapier`: the Rapier adapter, built on `@threepipe/rapier`'s `RapierPhysics`. A
 * {@link RapierDamageBody} is a dynamic body with the damage lattice in its frame: its collider is rebuilt from the
 * dented lattice, its contacts feed the lattice each fixed step, and its loose panels ({@link RapierDamageParts}) come
 * off on joints. {@link DamageRoster} handles several damage bodies in one world. Its crush is the core's (`DamageCrush`),
 * on {@link RapierDamageEngine}.
 *
 * No runtime import of Rapier or `@threepipe/rapier`: the `RapierPhysics` you pass in carries the Rapier module (any
 * build: the deterministic one for results that repeat across machines).
 * @module
 */
export {RapierDamageBody} from './RapierDamageBody'
export {RapierDamageEngine} from './RapierDamageEngine'
export type {RapierDamageBodyOptions, RapierDamageBodyEventMap, RapierDamageContacts, DamageImpact, HullImpact, FedImpact} from './RapierDamageBody'
export {RapierDamageParts, DEFAULT_HULL_GROUPS} from './RapierDamageParts'
export type {PartState, PartRuntime} from './RapierDamageParts'
export {DamageRoster} from './DamageRoster'
export {interactionGroups} from './math'
export type {V3, Q4} from './math'
