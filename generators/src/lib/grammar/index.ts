// A port of symbios-shape 0.5.0 (MIT, TheJanusStream; see LICENSE-symbios-shape), a derivation engine for CGA shape
// grammars, to TypeScript: the language (the AST, expressions, the text parser), the interpreter and its output.
// Plain ES modules with no dependencies; the AST and the model are plain JSON in the serde form of the Rust types.
// Then the meshing of bevy_symbios_shape 0.11.0 (MIT, TheJanusStream; LICENSE-bevy_symbios_shape), its Bevy parts
// as data: the procedural meshes (mesh.ts, with mikktspace.ts's tangents), the placements (transform.ts), the
// registry, the mesh cache and the spawn plan (spawn.ts); three.ts builds three.js objects from them.
// Polygon footprints are threepipe's (footprint.ts, roof-footprint.ts, with skeleton.ts's straight skeleton, ported
// from straight-skeleton 1.x / StraightSkeletonNet / kendzi-straight-skeleton): a lot drawn as a polygon.

export * from './asset.js'
export * from './cache.js'
export * from './error.js'
export * from './expr.js'
export * from './footprint.js'
export * from './grammar.js'
export * from './interpreter.js'
export * from './json.js'
export * from './math.js'
export * from './mesh.js'
export * from './mikktspace.js'
export * from './model.js'
export * from './explain.js'
export * from './parts.js'
export * from './pieces.js'
export * from './pieces-gen.js'
export * from './pieces-mesh.js'
export * from './ops.js'
export * from './query.js'
export * from './registry.js'
export * from './rng.js'
export * from './roof-footprint.js'
export * from './scope.js'
export * from './skeleton.js'
export * from './sketch.js'
export * from './spawn.js'
export * from './three.js'
export * from './transform.js'
export * from './weather.js'
export type {Trace} from './work.js'
