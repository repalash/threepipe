// Procedural pieces (threepipe's own, not part of the port): a registry piece `{gen: <name>, …params}` is drawn with
// a mesh made for its terminal's scope by one of the generators (pieces-wood.ts, pieces-stone.ts, pieces-roof.ts,
// pieces-post.ts, and `bevel` here), so it fits the scope exactly instead of a unit mesh stretched to it.
//
// A generated mesh is in metres, centred on the scope's centre (the terminal's translation): it is placed with the
// terminal's rotation and translation, and a scale of nearly 1 (below). An axis of size 0 (a face) has the piece's
// `depth` instead, outward ([0, depth] along the face's normal, its local Z).
//
// The mesh depends on the size, so for instancing the meshes are shared, keyed by (generator, parameters, the size
// rounded to 1 cm, the seed's bucket): the size is rounded and the instance's scale (size / rounded size, within half
// a centimetre of 1) makes it fit exactly; each terminal's seed is a hash of its mesh id and its position (to 1 cm:
// stable while the grammar's other parts change), and its bucket that seed modulo `variants` (default 4): a few
// variants of each size, so neighbours differ and equal walls still share their mesh. Sides under 5 cm are not rounded
// (a rounding would be a large stretch there).

import type {MeshData} from './mesh.js'
import {between, fitBox, hash32, PieceBuilder, pieceRandom, pieceShape, profileOutline, type PieceShape, type V3} from './pieces-mesh.js'
import type {FaceProfile} from './model.js'
import {post, type PostParams} from './pieces-post.js'
import {hewn, type HewnParams, turned, type TurnedParams} from './pieces-hewn.js'
import {thatch, type ThatchParams, tiles, type TilesParams} from './pieces-roof.js'
import {stones, type StonesParams} from './pieces-stone.js'
import {frame, type FrameParams, planks, type PlanksParams} from './pieces-wood.js'
import {logs, type LogsParams, tuft, type TuftParams} from './pieces-yard.js'
import type {Scope} from './scope.js'

/** The parameters of `bevel` */
export interface BevelParams {
    /** the edges' radius (metres), and the segments of a quarter (1: a chamfer) */
    radius: number
    segments: number
}

/** A bevelled box filling the scope (the base piece: slabs, beams, sills, lintels, steps) */
export function bevelBox(size: V3, p: BevelParams, seed: number, shape?: PieceShape): MeshData {
    const b = new PieceBuilder(shape)
    // a texture offset by the seed: panels, beams and slabs of one material do not all show the same patch
    const rand = pieceRandom(seed)
    b.addBox([-size[0] / 2, -size[1] / 2, -size[2] / 2], [size[0] / 2, size[1] / 2, size[2] / 2], {
        radius: p.radius, segments: p.segments, grain: size[1] > size[0] ? 1 : 0, uvOffset: [between(rand, 0, 5), between(rand, 0, 5)],
    })
    return b.finish()
}

interface NumberSpec {kind: 'number', default: number, min: number, max: number, integer?: boolean}
interface ChoiceSpec {kind: 'choice', default: string, values: string[]}
type ParamSpec = NumberSpec | ChoiceSpec

const num = (d: number, min: number, max: number): NumberSpec => ({kind: 'number', default: d, min, max})
const int = (d: number, min: number, max: number): NumberSpec => ({kind: 'number', default: d, min, max, integer: true})
const choice = (d: string, values: string[]): ChoiceSpec => ({kind: 'choice', default: d, values})

/** The generators: each one's function, its parameters (defaults and ranges, metres), and its thickness on a face */
export const PIECE_GENERATORS = {
    bevel: {build: bevelBox, depth: 0.05, params: {radius: num(0.02, 0, 10), segments: int(2, 1, 8)}},
    planks: {build: planks, depth: 0.04, params: {
        axis: choice('y', ['y', 'x']), width: num(0.16, 0.01, 5), gap: num(0.006, 0, 0.5), bevel: num(0.005, 0, 1),
        segments: int(2, 1, 8), jitterDepth: num(0.006, 0, 1), jitterLength: num(0.015, 0, 1), jitterTilt: num(0.004, 0, 1),
        backing: num(0.3, 0, 1),
    }},
    stones: {build: stones, depth: 0.2, params: {
        course: num(0.28, 0.02, 10), lengthMin: num(0.3, 0.02, 20), lengthMax: num(0.6, 0.02, 20), gap: num(0.012, 0, 0.5),
        bevel: num(0.025, 0, 1), segments: int(2, 1, 8), jitter: num(0.015, 0, 1), mortar: num(0.02, 0, 1),
    }},
    tiles: {build: tiles, depth: 0.08, params: {
        width: num(0.22, 0.02, 5), length: num(0.32, 0.02, 5), overlap: num(0.45, 0, 0.9), thickness: num(0.018, 0.002, 1),
        gap: num(0.004, 0, 0.5), bevel: num(0.003, 0, 1), segments: int(1, 1, 8), jitter: num(0.006, 0, 1),
    }},
    thatch: {build: thatch, depth: 0.38, params: {
        layer: num(0.4, 0.02, 5), length: num(0.9, 0.02, 10), thickness: num(0.16, 0.005, 2), ragged: num(0.12, 0, 2),
        lift: num(0.3, 0, 1), eave: num(1.5, 1, 3), wave: num(1, 0.05, 20), bevel: num(0.07, 0, 1), segments: int(3, 1, 8),
        binding: int(0, 0, 8), bindingZone: num(0.22, 0.05, 0.9),
    }},
    frame: {build: frame, depth: 0.18, params: {
        post: num(0.16, 0.01, 5), beam: num(0.15, 0.01, 5), spacing: num(1.2, 0.05, 50), rails: int(1, 0, 16),
        braces: choice('ends', ['ends', 'none', 'all', 'cross']), brace: num(0.12, 0.01, 5), bevel: num(0.012, 0, 1),
        segments: int(2, 1, 8), sill: int(1, 0, 1), plate: int(1, 0, 1), posts: int(1, 0, 1), lean: choice('out', ['out', 'left', 'right']),
        jitter: num(0.004, 0, 1),
    }},
    post: {build: post, depth: 0.2, params: {segments: int(12, 3, 128), taper: num(0, 0, 0.95), flutes: int(0, 0, 64), fluteDepth: num(0.12, 0, 0.5), bulge: num(0, 0, 0.5), axis: choice('y', ['y', 'x', 'z'])}},
    logs: {build: logs, depth: 0.5, params: {radius: num(0.08, 0.01, 2), axis: choice('z', ['z', 'x']), jitter: num(0.15, 0, 0.5), jitterLength: num(0.05, 0, 2), segments: int(9, 5, 64)}},
    hewn: {build: hewn, depth: 0.3, params: {chip: num(0.08, 0, 1), corners: num(1, 0, 3), foot: num(0.6, 0, 1), slope: num(0.04, 0, 0.5)}},
    turned: {build: turned, depth: 0.3, params: {outline: choice('jar', ['jar', 'bowl', 'nozzle', 'nose', 'wheel']), segments: int(28, 3, 128), axis: choice('y', ['y', 'x', 'z'])}},
    tuft: {build: tuft, depth: 0.3, params: {blades: int(14, 1, 200), width: num(0.08, 0.005, 1), lean: num(0.5, 0, 1)}},
} satisfies Record<string, {build: (size: V3, p: any, seed: number) => MeshData, depth: number, params: Record<string, ParamSpec>}>

export type PieceGeneratorName = keyof typeof PIECE_GENERATORS

/** The parameters of each generator, by name */
export interface PieceGeneratorParams {
    bevel: BevelParams
    planks: PlanksParams
    stones: StonesParams
    tiles: TilesParams
    thatch: ThatchParams
    frame: FrameParams
    post: PostParams
    logs: LogsParams
    tuft: TuftParams
    hewn: HewnParams
    turned: TurnedParams
}

/** A registry piece made by a generator: its name, its parameters (any left out: the defaults) and the common ones */
export type GenPieceSpec = {
    gen: PieceGeneratorName
    /** the thickness on a face (an axis of size 0), metres; default the generator's */
    depth?: number
    /** the variants of each size (the seed's buckets), default 4 */
    variants?: number
} & Record<string, number | string | undefined>

/** The keys every generated piece takes */
const COMMON = ['gen', 'depth', 'variants']

/** Whether a registry piece is a generated one */
export function isGenPiece(spec: object): spec is GenPieceSpec {
    return 'gen' in spec
}

/**
 * A generated piece's spec checked: an error message naming the key, or undefined. The generator is one of
 * PIECE_GENERATORS, each key one of its parameters (or `depth`, `variants`), each value in its range.
 */
export function checkGenPiece(spec: Record<string, unknown>): {key: string, message: string} | undefined {
    const name = spec.gen
    if (typeof name !== 'string' || !(name in PIECE_GENERATORS)) {
        return {key: 'gen', message: `${JSON.stringify(name)} is not one of ${Object.keys(PIECE_GENERATORS).join(', ')}`}
    }
    const g = PIECE_GENERATORS[name as PieceGeneratorName]
    const params = g.params as Record<string, ParamSpec>
    for (const [k, v] of Object.entries(spec)) {
        if (k === 'gen') continue
        if (k === 'depth') {
            if (typeof v !== 'number' || !(v > 0 && v <= 10)) return {key: k, message: `${JSON.stringify(v)} is not a number > 0 and ≤ 10 (metres)`}
            continue
        }
        if (k === 'variants') {
            if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 64) return {key: k, message: `${JSON.stringify(v)} is not a whole number from 1 to 64`}
            continue
        }
        const p = params[k]
        if (!p) return {key: k, message: `unknown key (one of ${[...COMMON, ...Object.keys(params)].join(', ')})`}
        if (p.kind === 'choice') {
            if (typeof v !== 'string' || !p.values.includes(v)) return {key: k, message: `${JSON.stringify(v)} is not one of ${p.values.map(x => `'${x}'`).join(', ')}`}
            continue
        }
        if (typeof v !== 'number' || !Number.isFinite(v) || v < p.min || v > p.max || (p.integer && !Number.isInteger(v))) {
            return {key: k, message: `${JSON.stringify(v)} is not a ${p.integer ? 'whole number' : 'number'} from ${p.min} to ${p.max}`}
        }
    }
    return undefined
}

/** A generated piece's parameters with the defaults filled in, its depth and variants */
export function resolveGenPiece(spec: GenPieceSpec): {gen: PieceGeneratorName, params: Record<string, number | string>, depth: number, variants: number} {
    const g = PIECE_GENERATORS[spec.gen]
    const params: Record<string, number | string> = {}
    for (const [k, p] of Object.entries(g.params as Record<string, ParamSpec>)) params[k] = (spec[k] as number | string | undefined) ?? p.default
    return {gen: spec.gen, params, depth: spec.depth ?? g.depth, variants: spec.variants ?? 4}
}

/**
 * A generator's mesh for a box of `size` (each side > 0, metres; centred on the origin): what `PIECE_GENERATORS`'s
 * function makes, with the parameters resolved
 */
export function generatePiece(spec: GenPieceSpec, size: readonly number[], seed: number, profile?: FaceProfile): MeshData {
    const {gen, params} = resolveGenPiece(spec)
    const build = PIECE_GENERATORS[gen].build as unknown as (size: V3, p: Record<string, number | string>, seed: number, shape?: PieceShape) => MeshData
    return fitBox(build([size[0], size[1], size[2]], params, seed >>> 0, pieceShape(profile, size)), size)
}

/** A side rounded to 1 cm (from 5 cm up; smaller sides as they are, to 0.1 mm), its sign dropped */
export function roundedSide(v: number): number {
    const a = Math.abs(v)
    return a >= 0.05 ? Math.round(a * 100) / 100 : Math.round(a * 1e4) / 1e4
}

/** What a terminal of a generated piece is drawn with: the shared mesh, its cache key, and the instance's scale */
export interface GenPiecePlacement {
    key: string
    mesh: MeshData
    /** the instance's scale (the size over the rounded size; 1 on a face's axis) */
    scale: [number, number, number]
}

/** The meshes of generated pieces by key, shared by the builds that use one */
export type GenPieceCache = Map<string, MeshData>

/** A face's axis: a side of no size */
const FLAT = 1e-6

/**
 * The mesh of a terminal of a generated piece: the cached one of its (generator, parameters, rounded size and which side is a face's, seed
 * bucket, and its face's outline when that is not a rectangle: the piece is clipped to it, pieces-mesh.ts
 * `pieceShape`), made when it is first asked for. `meshId` and the scope's position give the seed (the header).
 */
export function genPiecePlacement(spec: GenPieceSpec, meshId: string, scope: Scope, cache: GenPieceCache, profile?: FaceProfile): GenPiecePlacement {
    const {gen, params, depth, variants} = resolveGenPiece(spec)
    const sides = [0, 1, 2].map(k => Math.abs(scope.size[k]) < FLAT ? 0 : roundedSide(scope.size[k]))
    const box = sides.map(s => s === 0 ? depth : s)
    const pos = scope.position.map(v => Math.round(v * 100))
    const bucket = hash32(meshId, pos[0], pos[1], pos[2]) % variants
    const canonical = JSON.stringify(Object.keys(params).sort().map(k => [k, params[k]]))
    // a face's outline (a roof's triangle, trapezoid or hexagon) makes another mesh; a rectangle none
    const outline = profileOutline(profile)
    const key = `${gen}:${canonical}|${box.map((v, k) => v.toFixed(4) + (sides[k] === 0 ? 'f' : '')).join(',')}|${bucket}${outline ? '|' + JSON.stringify(outline) : ''}`
    let mesh = cache.get(key)
    if (!mesh) {
        mesh = generatePiece(spec, box, hash32(gen, canonical, bucket), profile)
        // a face's axis: the piece outward, [0, depth]
        for (let k = 0; k < 3; k++) {
            if (sides[k] !== 0) continue
            for (let i = k; i < mesh.positions.length; i += 3) mesh.positions[i] += depth / 2
        }
        cache.set(key, mesh)
    }
    const scale = [0, 1, 2].map(k => sides[k] === 0 ? 1 : scope.size[k] / sides[k]) as [number, number, number]
    return {key, mesh, scale}
}
