/** The vector helpers (the core's), and the Rapier interaction groups. */
export {cross3, norm, qmul, rotate} from '../math'
export type {V3, Q4} from '../math'

/**
 * Rapier interaction groups: memberships in the high 16 bits, filter in the low 16 bits (the same encoding as
 * `collisionGroups` of `@threepipe/rapier`, here so the adapter has no runtime import).
 */
export const interactionGroups = (membership: number, filter = 0xffff) => ((membership & 0xffff) << 16) | (filter & 0xffff)
