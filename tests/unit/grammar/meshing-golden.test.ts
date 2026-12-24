/**
 * The meshing of the bevy_symbios_shape port (mesh.ts, mikktspace.ts, transform.ts, cache.ts, registry.ts, spawn.ts)
 * against bevy_symbios_shape 0.11.0 itself (the golden crate's `mesh`, `mikk` and `spawn` modes, tests/unit/grammar/
 * golden): every f32 compared by its bits.
 * - fixtures/mesh-cases.json: `build_profiled_mesh_with` of every profile, parameter edge, size, UV stretch and round
 *   section: the whole mesh, or its FNV-1a hash and counts;
 * - fixtures/mikk-cases.json: `bevy_mikktspace::generate_tangents`, the tangent space of every face vertex;
 * - fixtures/mikk-obj: bevy_mikktspace's own sample meshes (CC0), a hash of their tangent spaces;
 * - fixtures/spawn-cases.json and fixtures/derive-cases.json: `spawn_shape` in a Bevy app (the examples with their
 *   registries, the spawner's and tests/language_0_3.rs's grammars, the registry's edges; the whole derive corpus
 *   with none): per derivation each spawned entity's Transform, scene, mesh (by first use), material, label and
 *   mass, the snap planes and the mesh cache's counters, and the meshes.
 */
import {describe, expect, test} from 'vitest'
import {readdirSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {
    buildProfiledMeshWith, type FaceProfile, generateTangentsWithThreshold, isShapeError, type MeshData, type MikkGeometry,
    ShapeMeshCache, ShapeRegistry, spawnShape, type TangentSpace,
} from '../../../generators/src/lib/grammar/index.js'
import {canon} from './canon.js'
// @ts-expect-error a script without types
import {parseObj} from './golden/obj.mjs'
import {build, type DeriveCase, type ErrJson, f32Bits, f32FromBits, fixtures, withGlibc} from './golden-cases.js'

const json = (name: string) => JSON.parse(readFileSync(join(fixtures, name), 'utf8'))
const gz = (name: string) => JSON.parse(gunzipSync(readFileSync(join(fixtures, name))).toString('utf8'))

interface FullMesh {positions: number[], normals: number[], uvs: number[], tangents: number[] | null, indices: number[] | null}
interface MeshSummary {hash: string, vertices: number, indices: number | null}

const toBits = (a: Float32Array) => Array.from(a, f32Bits)

function fullMesh(m: MeshData): FullMesh {
    return {positions: toBits(m.positions), normals: toBits(m.normals), uvs: toBits(m.uvs), tangents: toBits(m.tangents), indices: Array.from(m.indices)}
}

/** The golden's `mesh_hash`: FNV-1a 64 of the vertex count, the attributes' bits and the indices (u32 little-endian) */
function meshSummary(m: MeshData): MeshSummary {
    let h = 0xcbf29ce484222325n
    const word = (w: number) => {
        for (let k = 0; k < 4; k++) {
            h ^= BigInt((w >>> (8 * k)) & 0xff)
            h = (h * 0x100000001b3n) & 0xffffffffffffffffn
        }
    }
    const vertices = m.positions.length / 3
    word(vertices)
    for (const a of [m.positions, m.normals, m.uvs, m.tangents]) for (const x of a) word(f32Bits(x))
    word(m.indices.length)
    for (const i of m.indices) word(i)
    return {hash: h.toString(16).padStart(16, '0'), vertices, indices: m.indices.length}
}

interface MeshCase {profile: FaceProfile, size: [number, number, number], stretch: boolean, round: number, full?: boolean}
const meshCases: MeshCase[] = json('mesh-cases.json')
const meshGolden: (FullMesh | MeshSummary)[] = gz('mesh-golden.json.gz')

/** The cases that differ, and for the whole meshes the largest difference of a value */
function meshOutcomes(): {index: number, c: MeshCase, max?: number}[] {
    const bad: {index: number, c: MeshCase, max?: number}[] = []
    meshCases.forEach((c, index) => {
        const size = c.size.map(Math.fround) as [number, number, number]
        const m = buildProfiledMeshWith(c.profile, size, c.stretch, c.round)
        const actual = c.full ? fullMesh(m) : meshSummary(m)
        const expected = meshGolden[index]
        if (canon(actual) === canon(expected)) return
        let max: number | undefined
        if (c.full) {
            const e = expected as FullMesh, a = actual as FullMesh
            max = Math.max(0, ...(['positions', 'normals', 'uvs', 'tangents'] as const)
                .flatMap(k => a[k]!.map((x, n) => Math.abs(f32FromBits(x) - f32FromBits(e[k]![n])))))
        }
        bad.push({index, c, max})
    })
    return bad
}

interface MikkCase {positions: [number, number, number][], normals: [number, number, number][], uvs: [number, number][], faces: number[][], threshold?: number}
const mikkCases: MikkCase[] = json('mikk-cases.json')
const mikkGolden: unknown[][][] = json('mikk-golden.json')

function mikkOutcomes(): string[] {
    const bad: string[] = []
    mikkCases.forEach((c, i) => {
        const out: unknown[][] = c.faces.map(face => face.map(() => 'unset'))
        const v3 = (b: number[]) => b.map(f32FromBits) as [number, number, number]
        const g: MikkGeometry = {
            numFaces: () => c.faces.length,
            numVerticesOfFace: face => c.faces[face].length,
            position: (face, vert) => v3(c.positions[c.faces[face][vert]]),
            normal: (face, vert) => v3(c.normals[c.faces[face][vert]]),
            texCoord: (face, vert) => c.uvs[c.faces[face][vert]].map(f32FromBits) as [number, number],
            setTangent: (ts, face, vert) => {
                out[face][vert] = ts === undefined ? null : {
                    tangent: ts.tangent.map(f32Bits), bi_tangent: ts.biTangent.map(f32Bits), mag_s: f32Bits(ts.magS), mag_t: f32Bits(ts.magT),
                    orientation_preserving: ts.isOrientationPreserving,
                }
            },
        }
        generateTangentsWithThreshold(g, c.threshold ?? -1)
        if (canon(out) !== canon(mikkGolden[i])) bad.push(`${i}`)
    })
    return bad
}

/** bevy_mikktspace's sample meshes (fixtures/mikk-obj, CC0): the golden's `tangents_hash` of their tangent spaces */
const objFiles = readdirSync(join(fixtures, 'mikk-obj')).filter(f => f.endsWith('.obj.gz')).sort()
const objGolden: {faces: number, hash: string}[] = json('mikk-obj-golden.json')

function objOutcomes(): string[] {
    const bad: string[] = []
    objFiles.forEach((f, i) => {
        const m: {positions: [number, number, number][], normals: [number, number, number][], uvs: [number, number][], faces: number[][]} =
            parseObj(gunzipSync(readFileSync(join(fixtures, 'mikk-obj', f))).toString('utf8'))
        const out: (TangentSpace | null | 'unset')[][] = m.faces.map(face => face.map(() => 'unset' as const))
        generateTangentsWithThreshold({
            numFaces: () => m.faces.length,
            numVerticesOfFace: face => m.faces[face].length,
            position: (face, vert) => m.positions[m.faces[face][vert]],
            normal: (face, vert) => m.normals[m.faces[face][vert]],
            texCoord: (face, vert) => m.uvs[m.faces[face][vert]],
            setTangent: (ts, face, vert) => out[face][vert] = ts ?? null,
        }, -1)
        let h = 0xcbf29ce484222325n
        const word = (w: number) => {
            for (let k = 0; k < 4; k++) {
                h ^= BigInt((w >>> (8 * k)) & 0xff)
                h = (h * 0x100000001b3n) & 0xffffffffffffffffn
            }
        }
        for (const face of out) {
            for (const v of face) {
                if (v === 'unset') word(0)
                else if (v === null) word(1)
                else {
                    word(2)
                    for (const x of [...v.tangent, ...v.biTangent, v.magS, v.magT]) word(f32Bits(x))
                    word(v.isOrientationPreserving ? 1 : 0)
                }
            }
        }
        const actual = {faces: m.faces.length, hash: h.toString(16).padStart(16, '0')}
        if (canon(actual) !== canon(objGolden[i])) bad.push(f)
    })
    return bad
}

interface RegistryConfig {
    meshes?: string[], materials?: string[], default_material?: boolean, stretch_meshes?: string[], stretch_materials?: string[],
    round_meshes?: string[], round_materials?: string[], round_segments?: number, cache_capacity?: number | null
}
type SpawnCase = DeriveCase & {registry?: RegistryConfig, full_meshes?: boolean}
type SpawnResult = {err: ErrJson} | {panic: string} | {terminals: Record<string, unknown>[], snap: unknown[], cache: number[]}
type SpawnGolden = {name: string, setup_err: ErrJson} | {name: string, results: SpawnResult[], meshes: (FullMesh | MeshSummary)[]}

function registryOf(cfg: RegistryConfig = {}): ShapeRegistry<string, string> {
    const r = new ShapeRegistry<string, string>()
    for (const id of cfg.meshes ?? []) r.registerMesh(id, id)
    for (const id of cfg.materials ?? []) r.registerMaterial(id, id)
    if (cfg.default_material) r.defaultMaterial = 'default'
    for (const id of cfg.stretch_meshes ?? []) r.registerStretchMesh(id)
    for (const id of cfg.stretch_materials ?? []) r.registerStretchMaterial(id)
    for (const id of cfg.round_meshes ?? []) r.registerRoundMesh(id)
    for (const id of cfg.round_materials ?? []) r.registerRoundMaterial(id)
    if (cfg.round_segments !== undefined) r.setRoundSegments(cfg.round_segments)
    return r
}

function cacheOf(cfg: RegistryConfig = {}): ShapeMeshCache<MeshData> {
    const c = new ShapeMeshCache<MeshData>()
    if (cfg.cache_capacity !== undefined) c.setCapacity(cfg.cache_capacity ?? undefined)
    return c
}

/** One case through `spawnShape`, in the golden's form */
function spawnCase(c: SpawnCase): SpawnGolden {
    try {
        build(c)
    } catch (e) {
        if (isShapeError(e)) return {name: c.name, setup_err: {kind: e.kind, message: e.message}}
        throw e
    }
    const registry = registryOf(c.registry)
    let cache = cacheOf(c.registry)
    const meshIndex = new Map<MeshData, number>()
    const meshes: (FullMesh | MeshSummary)[] = []
    const results: SpawnResult[] = []
    let seed: number | null = null
    for (const scope of c.scopes) {
        for (const s of c.seeds) {
            if (s !== null) seed = s
            const interp = build(c)
            if (seed !== null) interp.seed = seed
            let spawned
            try {
                spawned = spawnShape(interp, scope, c.root, registry, cache)
            } catch (e) {
                if (isShapeError(e)) results.push({err: {kind: e.kind, message: e.message}})
                else if (e instanceof Error) {
                    results.push({panic: e.message})
                    // the golden makes a fresh app (and cache) after a panic
                    cache = cacheOf(c.registry)
                } else throw e
                continue
            }
            const terminals = spawned.terminals.map(t => {
                const o: Record<string, unknown> = {tr: [...t.transform.translation, ...t.transform.rotation, ...t.transform.scale].map(f32Bits)}
                if (t.asset !== undefined) o.asset = t.asset
                if (t.mesh) {
                    let index = meshIndex.get(t.mesh)
                    if (index === undefined) {
                        meshIndex.set(t.mesh, index = meshes.length)
                        meshes.push(c.full_meshes ? fullMesh(t.mesh) : meshSummary(t.mesh))
                    }
                    o.mesh = index
                }
                if (t.material) {
                    const m = t.material
                    o.mat = m.kind === 'registry' ? m.material : [m.color.red, m.color.green, m.color.blue, m.color.alpha].map(f32Bits)
                }
                if (t.label !== undefined) o.label = t.label
                if (t.mass) o.mass = {mass: f32Bits(t.mass.mass), centroid: t.mass.centroid.map(f32Bits), inertia: t.mass.inertia ? t.mass.inertia.map(f32Bits) : null}
                return o
            })
            const snap = spawned.snapPlanes.map(p => ({point: p.point.map(f32Bits), normal: p.normal.map(f32Bits), label: p.label}))
            results.push({terminals, snap, cache: [cache.hits(), cache.misses(), cache.len(), cache.evictions()]})
        }
    }
    return {name: c.name, results, meshes}
}

/** The first difference between the port's and the golden's spawn of each case */
function spawnOutcomes(cases: SpawnCase[], golden: SpawnGolden[]): string[] {
    expect(golden.length).toBe(cases.length)
    const bad: string[] = []
    cases.forEach((c, i) => {
        const actual = spawnCase(c), expected = golden[i]
        expect(actual.name).toBe(expected.name)
        if (canon(actual) === canon(expected)) return
        if ('setup_err' in actual || 'setup_err' in expected) return void bad.push(`${c.name}: setup`)
        const r = actual.results.findIndex((x, k) => canon(x) !== canon(expected.results[k]))
        if (r >= 0) {
            const a = actual.results[r], e = expected.results[r]
            if ('terminals' in a && 'terminals' in e) {
                const t = a.terminals.findIndex((x, k) => canon(x) !== canon(e.terminals[k]))
                bad.push(`${c.name} run ${r} terminal ${t}: ${canon(a.terminals[t]).slice(0, 200)} vs ${canon(e.terminals[t]).slice(0, 200)}` +
                    (t < 0 ? ` (snap or cache: ${canon(a.cache)} vs ${canon(e.cache)})` : ''))
            } else bad.push(`${c.name} run ${r}: ${canon(a).slice(0, 200)} vs ${canon(e).slice(0, 200)}`)
            return
        }
        const m = actual.meshes.findIndex((x, k) => canon(x) !== canon(expected.meshes[k]))
        bad.push(`${c.name}: mesh ${m} of ${actual.meshes.length} (${expected.meshes.length} in Rust)`)
    })
    return bad
}

const spawnCases: SpawnCase[] = json('spawn-cases.json')
const spawnGolden: SpawnGolden[] = gz('spawn-golden.json.gz')
const deriveCases: SpawnCase[] = json('derive-cases.json')
const spawnDeriveGolden: SpawnGolden[] = gz('spawn-derive-golden.json.gz')

describe('meshing golden (bevy_symbios_shape 0.11.0)', () => {
    test('the corpus', () => {
        expect(meshCases.length).toBe(1456)
        expect(meshCases.filter(c => c.full).length).toBe(544)
        expect(mikkCases.length).toBe(27)
        expect(spawnCases.length).toBe(27)
        const runs = spawnDeriveGolden.flatMap(g => 'results' in g ? g.results : [])
        expect(runs.length).toBe(2119)
        expect(runs.reduce((n, r) => n + ('terminals' in r ? r.terminals.length : 0), 0)).toBe(25639)
    })

    test('with glibc: build_profiled_mesh_with gives the same meshes, bit for bit', () => {
        expect(withGlibc(meshOutcomes).slice(0, 5).map(b => `${b.index}: ${canon(b.c)}`)).toEqual([])
    })

    test('with glibc: generate_tangents gives the same tangent spaces, bit for bit', () => {
        expect(withGlibc(mikkOutcomes).slice(0, 5)).toEqual([])
    })

    test('with glibc: generate_tangents on bevy_mikktspace\'s sample meshes (24 to 8592 faces): the same tangent spaces', () => {
        expect(objFiles).toEqual(['cube.obj.gz', 'doomcone.obj.gz', 'doomcone_smooth.obj.gz', 'obliterated.obj.gz', 'rancid_geometry.obj.gz'])
        expect(withGlibc(objOutcomes)).toEqual([])
    })

    test('with glibc: spawn_shape spawns the same entities (registries and edges)', () => {
        expect(withGlibc(() => spawnOutcomes(spawnCases, spawnGolden)).slice(0, 5)).toEqual([])
    })

    test('with glibc: spawn_shape spawns the same entities (the derive corpus)', () => {
        expect(withGlibc(() => spawnOutcomes(deriveCases, spawnDeriveGolden)).slice(0, 5)).toEqual([])
    }, 60000)

    test('with the JavaScript Math: the differences are those of sinf and cosf in round sections, and two sign flips', () => {
        // V8's sin and cos (rounded to f32) differ from glibc's sinf and cosf in the last bit for a few angles of the
        // round sections' rings, which moves their vertices, normals, UVs and tangents by an f32 ulp or two; acos
        // (mikktspace's angle weights) gives no difference here. The two derive-corpus differences are the stage-2
        // ones: a Hip fascia wall at 5° and 27° whose rotation is −q for q (the same rotation)
        const mesh = meshOutcomes(), mikk = mikkOutcomes()
        const spawn = spawnOutcomes(spawnCases, spawnGolden), spawnDerive = spawnOutcomes(deriveCases, spawnDeriveGolden)
        expect(mesh.length).toBe(72)
        expect(mesh.every(b => b.c.profile === 'Rectangle' && b.c.round >= 3)).toBe(true)
        expect(Math.max(...mesh.map(b => b.max ?? 0))).toBe(1.1920928955078125e-7)
        expect(mikk).toEqual([])
        expect(objOutcomes()).toEqual([])
        expect(spawn.map(s => s.split(':')[0])).toEqual(['registry round segments at most 256'])
        expect(spawnDerive.map(s => s.split(' run')[0])).toEqual(['edge roof fascia pitch 5', 'edge roof fascia pitch 27'])
    }, 60000)
})
