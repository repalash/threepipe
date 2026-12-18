/**
 * `@threepipe/modelling-parts` - parametric parts as editable n-gon meshes (16-realism.md §4). Node-safe: depends on
 * `@threepipe/mesh-kernel` only. `plugin-modelling`'s `part` command builds them into the document by id.
 * Product parts (`product/*`) take the caller's units; standard parts (`profile/*`, `structure/*`, `timber/*`,
 * `fastener/*`, `hardware/*`, `glazing/*`, `furniture/*`) are in metres with sizes by name from `std.standards`.
 */
import {PartDefinition} from './types'
import {button, dial, knurledRing, lensBarrel} from './product/round'
import {eyecup, pad, rocker, strapLug} from './product/shaped'
import {STANDARD_PARTS} from './std'
import {KIT_PARTS} from './kits'

export * from './types'
export * from './revolve'
export * from './labels'
export * from './product/round'
export * from './product/shaped'
/** The standard parts (metres, sizes by name): `std.panel`, `std.standards.HEX_NUT_ISO4032`, ... */
export * as std from './std'
export {STANDARD_PARTS} from './std'
/** Kits: parts with connectors, the assembler and preset builds: `kits.assemble`, `kits.ROCKET_PRESETS`, ... */
export * as kits from './kits'
export {KIT_PARTS} from './kits'

export const PRODUCT_PARTS: PartDefinition<any>[] = [knurledRing, dial, button, lensBarrel, rocker, eyecup, strapLug, pad]

export const PARTS: Map<string, PartDefinition<any>> = new Map([...PRODUCT_PARTS, ...STANDARD_PARTS, ...KIT_PARTS].map(p => [p.id, p]))
