import type * as CANNON_NS from 'cannon-es'

/**
 * The cannon-es module the user passes in (`import * as CANNON from 'cannon-es'`). The package never imports cannon-es
 * at runtime: there is one copy, the user's.
 */
export type CannonModule = typeof CANNON_NS
export type {CANNON_NS as CANNON}
