import type * as CANNON_NS from '@threepipe/cannon-es'

/**
 * The cannon-es module the user passes in: threepipe's fork, `@threepipe/cannon-es` (`import * as CANNON from
 * '@threepipe/cannon-es'`). The package never imports it at runtime: there is one copy, the user's.
 */
export type CannonModule = typeof CANNON_NS
export type {CANNON_NS as CANNON}
