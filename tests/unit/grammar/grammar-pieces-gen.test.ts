/**
 * Generated pieces (pieces-gen.ts and the generators pieces-wood.ts, pieces-stone.ts, pieces-roof.ts, pieces-post.ts,
 * on pieces-mesh.ts) and catalog materials: each generator's mesh fills its box exactly, its normals and tangents
 * unit length, its triangles facing out, the same for the same seed; a terminal's placement (the rounded size, the
 * scale that makes it exact, a face's depth outward, the seed buckets); the registry's checks; buildObject's
 * `pieceMesh`; the cottage grammar (generators/grammars/cottage.cga) built through RuntimeGeneratorPlugin with its
 * catalog materials loaded once and scaled to its UVs. threepipe is imported here only.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import {EventDispatcher} from 'three'
import {mkdtempSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import type {IObject3D, Material, Object3D, RuntimeGeneratorPlugin as RuntimeGeneratorPluginType} from 'threepipe'
import {
    buildObject, type GenPieceSpec, genPiecePlacement, generatePiece, generateTangentsForMesh, grammarInterpreter, grammarRegistry, isGrammarAssetError, type MeshData,
    meshGeometry, parseGrammarRegistry, parseGrammarText, PIECE_GENERATORS, type PieceGeneratorName, type PieceMeshData, roundedSide, scopeNew,
    type ShapeObjectData, ShapeRegistry, WEATHER_SHADER, weatherExtension, buildProfiledMeshWith,
} from '../../../generators/src/lib/grammar/index.js'
// @ts-expect-error a script without types
import {grammarModuleSource, readGrammar} from '../../../generators/build-grammars.mjs'

let tp: typeof import('threepipe')
let dir: string, trusted: string
const engine = pathToFileURL(join(import.meta.dirname, '../../../generators/src/model-grammar.ts')).href

beforeAll(async() => {
    tp = await import('threepipe')
    dir = mkdtempSync(join(tmpdir(), 'grammar-pieces-gen-'))
    trusted = pathToFileURL(dir).href + '/'
    const {text, registry} = readGrammar('cottage')
    writeFileSync(join(dir, 'model-grammar-cottage.mjs'), grammarModuleSource('cottage', text, registry, engine))
}, 60_000)

const GENS = Object.keys(PIECE_GENERATORS) as PieceGeneratorName[]

/** The boxes each generator is tried in: a wall, a board, a thin face, a cube, a column, a long slope (metres) */
const SIZES: [number, number, number][] = [[3.3, 2.7, 0.2], [0.9, 2, 0.05], [1, 2.4, 0.04], [0.25, 0.25, 0.25], [0.3, 3, 0.3], [6, 3.1, 0.08]]

/** Each generator's parameters beyond the defaults: the other axes, modes and counts */
const VARIANTS: Record<PieceGeneratorName, Record<string, number | string>[]> = {
    bevel: [{}, {segments: 1, radius: 0.08}, {radius: 0}, {segments: 5, radius: 5}],
    planks: [{}, {axis: 'x', jitterTilt: 0.01}, {gap: 0, backing: 0}, {segments: 1, width: 5}],
    stones: [{}, {gap: 0}, {lengthMin: 0.8, lengthMax: 0.3, segments: 1}],
    tiles: [{}, {segments: 2, bevel: 0.005}, {overlap: 0, width: 0.6}],
    thatch: [{}, {ragged: 0, segments: 1}, {wave: 0.1, layer: 0.15}],
    frame: [{}, {braces: 'cross', rails: 0}, {braces: 'all', posts: 0, sill: 0, plate: 0, rails: 0, lean: 'right'}, {braces: 'none', rails: 3, segments: 1}],
    post: [{}, {segments: 16, taper: 0.3}, {flutes: 12, segments: 48}, {flutes: 10}, {segments: 18, bulge: 0.12}],
    logs: [{}, {axis: 'x', jitter: 0.4}, {radius: 0.3, jitterLength: 0}],
    tuft: [{}, {blades: 3, lean: 0}, {blades: 40, width: 0.2, lean: 1}],
    hewn: [{}, {chip: 0}, {chip: 0.3, slope: 0.2}, {foot: 0, corners: 2}],
    turned: [{}, {outline: 'bowl'}, {outline: 'nozzle', segments: 12}, {outline: 'nose'}, {outline: 'wheel'}],
}

function bounds(m: MeshData) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < m.positions.length; i += 3) {
        for (let k = 0; k < 3; k++) {
            lo[k] = Math.min(lo[k], m.positions[i + k])
            hi[k] = Math.max(hi[k], m.positions[i + k])
        }
    }
    return {lo, hi}
}

/** What is wrong with a mesh in a box of `size`: its bounds, its normals and tangents, its triangles' facing */
function problems(m: MeshData, size: readonly number[]): string[] {
    const out: string[] = []
    const n = m.positions.length / 3
    if (m.normals.length !== n * 3 || m.uvs.length !== n * 2 || m.tangents.length !== n * 4) out.push('attribute lengths')
    for (const a of [m.positions, m.normals, m.uvs, m.tangents]) if (a.some(v => !Number.isFinite(v))) out.push('a value not finite')
    if (m.indices.some(i => i >= n) || m.indices.length % 3) out.push('indices')
    const {lo, hi} = bounds(m)
    for (let k = 0; k < 3; k++) {
        // exact up to f32's rounding of the sides
        const tol = Math.abs(size[k]) * 2 ** -22
        if (Math.abs(lo[k] + size[k] / 2) > tol || Math.abs(hi[k] - size[k] / 2) > tol) out.push(`axis ${k}: ${lo[k]}..${hi[k]} in a side of ${size[k]}`)
    }
    for (let i = 0; i < n; i++) {
        const [x, y, z] = m.normals.slice(i * 3, i * 3 + 3), [tx, ty, tz, w] = m.tangents.slice(i * 4, i * 4 + 4)
        if (Math.abs(Math.hypot(x, y, z) - 1) > 1e-5) out.push(`normal ${i} of length ${Math.hypot(x, y, z)}`)
        if (Math.abs(Math.hypot(tx, ty, tz) - 1) > 1e-4 || Math.abs(Math.abs(w) - 1) > 1e-6) out.push(`tangent ${i}`)
        if (Math.abs(tx * x + ty * y + tz * z) > 2e-3) out.push(`tangent ${i} not across the normal`)
    }
    // each triangle faces the way its vertices' normals do (counter-clockwise outward)
    const p = (i: number) => [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]]
    const nm = (i: number) => [m.normals[i * 3], m.normals[i * 3 + 1], m.normals[i * 3 + 2]]
    for (let t = 0; t < m.indices.length; t += 3) {
        const [a, b, c] = [m.indices[t], m.indices[t + 1], m.indices[t + 2]]
        const [pa, pb, pc] = [p(a), p(b), p(c)]
        const u = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], v = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]]
        const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        if (Math.hypot(...f) < 1e-12) continue
        const avg = [0, 1, 2].map(k => nm(a)[k] + nm(b)[k] + nm(c)[k])
        if (f[0] * avg[0] + f[1] * avg[1] + f[2] * avg[2] <= 0) out.push(`triangle ${t / 3} faces in`)
    }
    return [...new Set(out)].slice(0, 5)
}

describe('the piece generators', () => {
    for (const gen of GENS) {
        test.each(VARIANTS[gen].map(v => [JSON.stringify(v), v] as const))(`${gen} %s: fills each box exactly, unit normals and tangents, facing out`, (_, params) => {
            for (const size of SIZES) {
                for (const seed of [1, 99]) {
                    const m = generatePiece({gen, ...params} as GenPieceSpec, size, seed)
                    expect(m.indices.length, `${size}`).toBeGreaterThan(0)
                    expect(problems(m, size), `${gen} ${JSON.stringify(params)} ${size} seed ${seed}`).toEqual([])
                }
            }
        })
    }

    test('parameters that leave a side of the box empty leave it so (nothing stretched to it)', () => {
        // braces under a rail, no posts and no plate: nothing above the rail
        const m = generatePiece({gen: 'frame', braces: 'all', posts: 0, sill: 0, plate: 0, rails: 1, beam: 0.15}, [3.3, 2.7, 0.2], 1)
        const {lo, hi} = bounds(m)
        expect(lo[1]).toBeCloseTo(-1.35, 6)
        // the rail's top: the middle of the height and half a beam
        expect(hi[1]).toBeCloseTo(0.075, 6)
        expect(problems(m, [3.3, 2.7, 0.2])).toEqual([`axis 1: ${lo[1]}..${hi[1]} in a side of 2.7`])
    })

    test('the tangents (made per vertex from the planar UVs, no mikktspace pass) are mikktspace\'s: the same w, the same direction within 0.1° flat, 1° smooth', () => {
        // flat-shaded pieces (chamfers, sharp boxes, tiles, tufts, a clipped roof): each triangle's ∂P/∂u exactly;
        // smooth ones (round bevels, thatch, posts, logs): the same angle-weighted mean of the triangles' (measured:
        // 0.49° at most, frame's round bevel; flat ones 0.08°)
        const cases: [string, Record<string, unknown>, number][] = [
            ['bevel', {radius: 0}, 0.1], ['bevel', {segments: 1, radius: 0.05}, 0.1], ['planks', {segments: 1}, 0.1], ['stones', {segments: 1}, 0.1],
            ['frame', {segments: 1}, 0.1], ['tiles', {}, 0.1], ['tuft', {}, 0.1], ['tiles', {profile: {Triangle: {peak_offset: 0.5}}}, 0.15],
            ['bevel', {}, 1], ['planks', {}, 1], ['stones', {}, 1], ['frame', {}, 1], ['thatch', {}, 1], ['post', {segments: 16}, 1], ['logs', {}, 1],
            ['thatch', {profile: {Trapezoid: {top_width: 0.4, offset_x: 0.3}}}, 1],
        ]
        for (const [gen, params, tolerance] of cases) {
            const {profile, ...rest} = params as any
            const size = gen === 'post' ? [0.4, 2, 0.4] : gen === 'tuft' ? [0.3, 0.3, 0.3] : [3.3, 2.7, 0.3]
            const m = generatePiece({gen, ...rest} as GenPieceSpec, size, 3, profile)
            const n = m.positions.length / 3
            const at = (a: Float32Array, i: number, k: number) => Array.from(a.slice(i * k, i * k + k))
            const mikk = generateTangentsForMesh(
                Array.from({length: n}, (_, i) => at(m.positions, i, 3) as [number, number, number]),
                Array.from({length: n}, (_, i) => at(m.normals, i, 3) as [number, number, number]),
                Array.from({length: n}, (_, i) => at(m.uvs, i, 2) as [number, number]), m.indices)
            let worst = 0
            for (let i = 0; i < n; i++) {
                const t = at(m.tangents, i, 4), k = mikk[i]
                expect(t[3], `${gen} ${JSON.stringify(params)} w of ${i}`).toBe(k[3])
                worst = Math.max(worst, Math.acos(Math.min(1, t[0] * k[0] + t[1] * k[1] + t[2] * k[2])) * 180 / Math.PI)
            }
            expect(worst, `${gen} ${JSON.stringify(params)}`).toBeLessThan(tolerance)
        }
    })

    test('a face and a solid as thick as it are two meshes, whichever comes first', () => {
        const spec: GenPieceSpec = {gen: 'bevel', depth: 0.2, variants: 1}, scope = (z: number) => ({position: [0, 0, 0], rotation: [0, 0, 0, 1], size: [1, 1, z]}) as any
        for (const order of [[0, 0.2], [0.2, 0]]) {
            const cache = new Map(), of = new Map(order.map(z => [z, genPiecePlacement(spec, 'A', scope(z), cache).mesh]))
            const [face, solid] = [bounds(of.get(0)!), bounds(of.get(0.2)!)]
            expect(face.lo[2]).toBeCloseTo(0, 5)
            expect(face.hi[2]).toBeCloseTo(0.2, 5)
            expect(solid.lo[2]).toBeCloseTo(-0.1, 5)
            expect(solid.hi[2]).toBeCloseTo(0.1, 5)
        }
    })

    test('the same seed gives the same mesh; another seed moves the jittered ones', () => {
        const size = [3.3, 2.7, 0.2]
        for (const gen of GENS) {
            const a = generatePiece({gen}, size, 5), b = generatePiece({gen}, size, 5), c = generatePiece({gen}, size, 6)
            expect(Array.from(b.positions), gen).toEqual(Array.from(a.positions))
            expect(Array.from(b.indices), gen).toEqual(Array.from(a.indices))
            // bevel, post and turned have nothing random
            const same = c.positions.length === a.positions.length && c.positions.every((v, i) => v === a.positions[i])
            expect(same, gen).toBe(gen === 'bevel' || gen === 'post' || gen === 'turned')
            expect(Array.from((b as PieceMeshData).weather), gen).toEqual(Array.from((a as PieceMeshData).weather))
        }
    })

    test('the parts: planks by width and gap, courses by height, tile rows by overlap, frame bays by spacing', () => {
        // a part is a separate bevelled box: count them by their front faces' normals (+Z) at the front
        const fronts = (m: MeshData, z: number) => {
            let k = 0
            for (let i = 0; i < m.normals.length; i += 3) if (m.normals[i + 2] > 0.999 && Math.abs(m.positions[i + 2] - z) < 1e-6) k++
            return k
        }
        // 1 m of planks 0.16 wide with a 0.006 gap: round(1.006 / 0.166) = 6 planks, the one on the face of 4 vertices (flat
        // shading: each face's quad its own; smooth: its middle quad's corners), no jitter: all on the face
        const p = generatePiece({gen: 'planks', jitterDepth: 0, jitterTilt: 0, jitterLength: 0, segments: 1}, [1, 2, 0.04], 1)
        expect(fronts(p, 0.02) / 6).toBe(6)
        // 2.7 m of 0.28 courses: round(9.64) = 10; the frame's 3.3 m at 1.2: round(3.14 / 1.2) = 3 bays, 4 posts
        const s = generatePiece({gen: 'stones', jitter: 0}, [3.3, 2.7, 0.2], 1)
        const ys = new Set<number>()
        for (let i = 0; i < s.positions.length; i += 3) if (s.normals[i + 1] < -0.999) ys.add(Math.round(s.positions[i + 1] * 1e4))
        // each course's stones' bottoms (one height per course, the first at the box's bottom), and the mortar's
        expect(ys.size).toBe(10)
        const f = generatePiece({gen: 'frame', braces: 'none', rails: 0, jitter: 0, segments: 1}, [3.3, 2.7, 0.2], 1)
        const xs = new Set<number>()
        for (let i = 0; i < f.positions.length; i += 3) if (f.normals[i] < -0.999) xs.add(Math.round(f.positions[i] * 1e4))
        // the posts' left faces and the sill's and plate's (at the left end, with the first post's)
        expect(xs.size).toBe(4)
    })
})

describe('a terminal\'s generated piece', () => {
    const scope = (position: number[], size: number[]) => scopeNew(position as any, [0, 0, 0, 1], size as any)

    test('the size rounded to 1 cm (below 5 cm to 0.1 mm), the scale making it exact; a face\'s axis its depth, outward', () => {
        expect(roundedSide(2.345)).toBe(2.35)
        expect(roundedSide(-2.344)).toBe(2.34)
        expect(roundedSide(0.0333)).toBe(0.0333)
        const cache = new Map()
        const spec: GenPieceSpec = {gen: 'planks', depth: 0.05}
        const p = genPiecePlacement(spec, 'Door', scope([1, 2, 3], [0.947, 1.953, 0]), cache)
        expect(p.scale).toEqual([0.947 / 0.95, 1.953 / 1.95, 1])
        const {lo, hi} = bounds(p.mesh)
        expect([lo[0], hi[0], lo[1], hi[1]].map(v => Math.fround(v))).toEqual([-0.475, 0.475, -0.975, 0.975].map(v => Math.fround(v)))
        // the face's depth: [0, depth] along its normal
        expect(lo[2]).toBeCloseTo(0, 6)
        expect(hi[2]).toBeCloseTo(0.05, 6)
        // a mirrored scope keeps its sign in the scale
        expect(genPiecePlacement(spec, 'Door', scope([1, 2, 3], [-0.947, 1.953, 0]), cache).scale[0]).toBeCloseTo(-0.947 / 0.95, 12)
    })

    test('the seed from the mesh id and the position (to 1 cm), in `variants` buckets: equal sizes share their meshes', () => {
        const cache = new Map()
        const spec: GenPieceSpec = {gen: 'stones', variants: 3}
        const at = (x: number, id = 'Wall') => genPiecePlacement(spec, id, scope([x, 0, 0], [2, 1, 0.3]), cache)
        // the same place: the same key and the very same mesh (the cache's)
        expect(at(4).mesh).toBe(at(4.001).mesh)
        const keys = new Set(Array.from({length: 40}, (_, i) => at(i * 0.37).key))
        expect(keys.size).toBe(3)
        expect(cache.size).toBe(3)
        // another size, another mesh; the parameters with their defaults filled in key alike
        expect(genPiecePlacement({gen: 'stones', variants: 3, course: 0.28}, 'Wall', scope([4, 0, 0], [2, 1, 0.3]), cache).key).toBe(at(4).key)
        expect(genPiecePlacement(spec, 'Wall', scope([4, 0, 0], [2.5, 1, 0.3]), cache).key).not.toBe(at(4).key)
    })

    test('buildObject\'s pieceMesh: one InstancedMesh per key and material, each instance at its terminal with the placement\'s scale', () => {
        const interp = grammarInterpreter(parseGrammarText('Lot --> Extrude(2) Repeat(X, 1.25) { Panel }\nPanel --> Mat("Wood") I("Planks")'))
        const model = interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [5, 0, 0.1]), 'Lot')
        expect(model.terminals.length).toBe(4)
        const cache = new Map()
        const spec: GenPieceSpec = {gen: 'planks', variants: 1}
        const o = buildObject(tp, model, new ShapeRegistry<Object3D, Material>(), {
            pieceMesh: t => t.mesh_id === 'Planks' ? genPiecePlacement(spec, t.mesh_id, t.scope, cache) : undefined,
        })
        const inst = o.children as import('threepipe').InstancedMesh[]
        expect(inst.length).toBe(1)
        expect(inst[0].isInstancedMesh).toBe(true)
        expect(inst[0].count).toBe(4)
        const m = new tp.Matrix4(), p = new tp.Vector3(), q = new tp.Quaternion(), s = new tp.Vector3()
        inst[0].getMatrixAt(2, m)
        m.decompose(p, q, s)
        // the third panel's centre, and a scale of 1 (its mesh is 1.25 × 2 × 0.1 already)
        expect(p.toArray().map(v => +v.toFixed(5))).toEqual([3.125, 1, 0.05])
        expect(s.toArray().map(v => +v.toFixed(6))).toEqual([1, 1, 1])
        inst[0].geometry.computeBoundingBox()
        expect(inst[0].geometry.boundingBox!.getSize(new tp.Vector3()).toArray().map(v => +v.toFixed(5))).toEqual([1.25, 2, 0.1])
    })
})

describe('weathering (weather.ts)', () => {
    test('a piece\'s weather data: the bevel band (0 on flat faces, 1 at the bevel\'s middle) and the height in the piece', () => {
        const m = generatePiece({gen: 'bevel', radius: 0.05, segments: 2}, [1, 2, 0.5], 1) as PieceMeshData
        expect(m.weather.length).toBe(m.positions.length / 3 * 2)
        let flat = 0, band = 0
        for (let i = 0; i < m.weather.length / 2; i++) {
            const [edge, h] = [m.weather[i * 2], m.weather[i * 2 + 1]]
            expect(edge).toBeGreaterThanOrEqual(0)
            expect(edge).toBeLessThanOrEqual(1)
            // the height: (y − bottom) / height
            expect(h).toBeCloseTo((m.positions[i * 3 + 1] + 1) / 2, 6)
            // a vertex inside a face's flat middle has no edge; one at the 45° line is all edge
            const [x, y, z] = [m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]]
            const inside = [Math.abs(x) < 0.45, Math.abs(y) < 0.95, Math.abs(z) < 0.2].filter(Boolean).length
            if (inside >= 2) {
                expect(edge, `${x} ${y} ${z}`).toBe(0)
                flat++
            }
            if (edge === 1) band++
        }
        expect(flat).toBeGreaterThan(0)
        expect(band).toBeGreaterThan(0)
        // a box with no bevel has no band
        expect(Array.from((generatePiece({gen: 'bevel', radius: 0}, [1, 1, 1], 1) as PieceMeshData).weather).filter((_, i) => i % 2 === 0).every(v => v === 0)).toBe(true)
    })

    test('every geometry buildObject makes has the attribute: a generated piece\'s values, zeros for Bevy\'s meshes', () => {
        const piece = generatePiece({gen: 'stones'}, [2, 1, 0.3], 1) as PieceMeshData
        const g = meshGeometry(tp, piece)
        expect(Array.from(g.getAttribute('weather').array)).toEqual(Array.from(piece.weather))
        const bevy = buildProfiledMeshWith('Rectangle', [1, 1, 1], false, 24)
        const gb = meshGeometry(tp, bevy)
        expect(gb.getAttribute('weather').count).toBe(bevy.positions.length / 3)
        expect(Array.from(gb.getAttribute('weather').array).every(v => v === 0)).toBe(true)
    })

    test('the extension: its uniforms from the data (colours linear), its code after three\'s physical material\'s chunks', () => {
        const ext = weatherExtension(tp, {grime: 0.5, grimeHeight: 1.4, damp: 0.6, dampHeight: 0.3, soot: 0.8, sootFrom: 0.5, edges: 0.7, grimeColor: '#ffffff', ground: 2})
        const u = ext.extraUniforms as Record<string, {value: any}>
        expect(u.weatherGrime.value).toEqual([0.5, 1.4, 2, 0.7])
        expect(u.weatherGrimeColor.value).toEqual([1, 1, 1])
        expect(u.weatherDamp.value).toEqual([0.6, 0.3])
        expect(u.weatherSoot.value).toEqual([0.8, 0.5])
        expect(u.weatherEdges.value).toBe(0.7)
        // three.js's physical material has the chunks the code goes after
        const shader = {vertexShader: tp.ShaderLib.physical.vertexShader, fragmentShader: tp.ShaderLib.physical.fragmentShader} as any
        for (const marker of [WEATHER_SHADER.vertexAfter]) expect(shader.vertexShader).toContain(marker)
        for (const marker of [WEATHER_SHADER.colorAfter, WEATHER_SHADER.roughnessAfter]) expect(shader.fragmentShader).toContain(marker)
        ext.shaderExtender!(shader, undefined as any, undefined as any)
        expect(shader.vertexShader).toMatch(/#include <project_vertex>\s*\nvWeather = weather;/)
        // a BatchedMesh's piece matrix first, then an InstancedMesh's, as three's project_vertex (batchingMatrix is
        // declared by batching_vertex, which comes before project_vertex in main)
        const v = shader.vertexShader
        expect(v.indexOf('weatherWorld = batchingMatrix * weatherWorld')).toBeGreaterThan(v.indexOf('#include <project_vertex>'))
        expect(v.indexOf('weatherWorld = batchingMatrix * weatherWorld')).toBeLessThan(v.indexOf('weatherWorld = instanceMatrix * weatherWorld'))
        expect(v.indexOf('#include <batching_vertex>')).toBeLessThan(v.indexOf('#include <project_vertex>'))
        expect(shader.fragmentShader.indexOf('float weatherRough')).toBeGreaterThan(shader.fragmentShader.indexOf('#include <color_fragment>'))
        expect(shader.fragmentShader.indexOf('roughnessFactor = clamp(roughnessFactor + weatherRough')).toBeGreaterThan(shader.fragmentShader.indexOf('#include <roughnessmap_fragment>'))
        expect(ext.parsVertexSnippet).toContain('attribute vec2 weather;')
        expect(ext.isCompatible!(new tp.PhysicalMaterial() as any)).toBe(true)
    })
})

describe('the registry: generated pieces and catalog materials, checked', () => {
    const err = (json: unknown) => {
        try {
            parseGrammarRegistry(json)
        } catch (e) {
            expect(isGrammarAssetError(e)).toBe(true)
            return (e as Error).message
        }
        throw new Error('no error')
    }
    const pmat = 'https://files.threepipe.org/a/24e3a774bd6827f8/Wood04.pmat'

    test('a generated piece: a generator, its parameters in their ranges, depth and variants', () => {
        expect(parseGrammarRegistry({pieces: {W: {gen: 'planks', axis: 'x', width: 0.2, depth: 0.04, variants: 2}}}).pieces!.W).toEqual({gen: 'planks', axis: 'x', width: 0.2, depth: 0.04, variants: 2})
        expect(err({pieces: {W: {gen: 'boards'}}})).toBe('registry.pieces.W.gen: "boards" is not one of bevel, planks, stones, tiles, thatch, frame, post, logs, hewn, turned, tuft')
        expect(err({pieces: {W: {gen: 'planks', width: 0}}})).toBe('registry.pieces.W.width: 0 is not a number from 0.01 to 5')
        expect(err({pieces: {W: {gen: 'planks', axis: 'z'}}})).toBe('registry.pieces.W.axis: "z" is not one of \'y\', \'x\'')
        expect(err({pieces: {W: {gen: 'post', segments: 2.5}}})).toBe('registry.pieces.W.segments: 2.5 is not a whole number from 3 to 128')
        expect(err({pieces: {W: {gen: 'bevel', depth: 0}}})).toBe('registry.pieces.W.depth: 0 is not a number > 0 and ≤ 10 (metres)')
        expect(err({pieces: {W: {gen: 'bevel', variants: 0}}})).toBe('registry.pieces.W.variants: 0 is not a whole number from 1 to 64')
        expect(err({pieces: {W: {gen: 'bevel', url: pmat}}})).toBe('registry.pieces.W.url: unknown key (one of gen, depth, variants, radius, segments)')
    })

    test('a catalog material: its key, its file on the catalog\'s host, a scale, a turn, a tint and a plain colour', () => {
        const m = {catalog: 'cgbookcase/wood-04', url: pmat, scale: 1.2, rotate: 90, tint: '#8a7a68', color: '#4a3a2c'}
        expect(parseGrammarRegistry({materials: {Timber: m}}).materials!.Timber).toEqual(m)
        expect(err({materials: {T: {...m, catalog: 'wood-04'}}})).toBe('registry.materials.T.catalog: "wood-04" is not a catalog key <source>/<name>')
        expect(err({materials: {T: {...m, url: 'https://dl.polyhaven.org/x.gltf'}}})).toBe('registry.materials.T.url: "https://dl.polyhaven.org/x.gltf" is not an https URL on files.threepipe.org')
        expect(err({materials: {T: {...m, scale: 0}}})).toBe('registry.materials.T.scale: 0 is not a number > 0 (metres per repeat)')
        expect(err({materials: {T: {...m, tint: 'brown'}}})).toBe('registry.materials.T.tint: "brown" is not a \'#rrggbb\' colour')
        expect(err({materials: {T: {...m, shine: 0.5}}})).toBe('registry.materials.T.shine: unknown key (one of catalog, url, scale, rotate, tint, color, weather, bump, roughness, role)')
        // a texture of the catalog (an image) as a material: its colour map, its bump and roughness its own
        const img = {catalog: 'threepipe/cottage-study-thatch-basecolor', url: 'https://files.threepipe.org/s/cottage-study-1afa442b7/thatch-basecolor.png', scale: 1.72, tint: '#dac8aa', bump: 0.016, roughness: 0.8}
        expect(parseGrammarRegistry({materials: {Reed: img}}).materials!.Reed).toEqual(img)
        expect(err({materials: {T: {...m, roughness: 0.5}}})).toBe('registry.materials.T.roughness: only a material made from an image takes roughness (the material file has its own)')
        expect(err({materials: {T: {...img, bump: 2}}})).toBe('registry.materials.T.bump: 2 is not a number from 0 to 1')
        // the default material is a plain one
        expect(err({defaultMaterial: m})).toBe('registry.defaultMaterial.catalog: unknown key (one of color, roughness, metalness, opacity, role)')
        // weathering, on catalog and plain materials
        expect(parseGrammarRegistry({materials: {T: {...m, weather: {grime: 0.4, grimeColor: '#123456', ground: -2}}, P: {color: '#ffffff', weather: {soot: 1}}}}).materials!.P).toEqual({color: '#ffffff', weather: {soot: 1}})
        expect(err({materials: {T: {...m, weather: {grime: 2}}}})).toBe('registry.materials.T.weather.grime: 2 is not a number from 0 to 1')
        expect(err({materials: {T: {...m, weather: {grimeHeight: 0}}}})).toBe('registry.materials.T.weather.grimeHeight: 0 is not a number > 0 (metres)')
        expect(err({materials: {T: {...m, weather: {sootColor: 'black'}}}})).toBe('registry.materials.T.weather.sootColor: "black" is not a \'#rrggbb\' colour')
        expect(err({materials: {P: {color: '#ffffff', weather: {moss: 1}}}})).toMatch(/^registry\.materials\.P\.weather\.moss: unknown key \(one of grime, /)
    })

    test('a catalog material not loaded is its plain colour (a view without the files: the explorer, Node)', () => {
        const data = parseGrammarRegistry({materials: {T: {catalog: 'cgbookcase/wood-04', url: pmat, tint: '#8a7a68'}, U: {catalog: 'cgbookcase/wood-04', url: pmat, color: '#4a3a2c'}}})
        const {material} = grammarRegistry<Object3D, any>(data, tp)
        expect(material('T').color.getHexString(tp.SRGBColorSpace)).toBe('8a7a68')
        expect(material('U').color.getHexString(tp.SRGBColorSpace)).toBe('4a3a2c')
        const loaded = new tp.PhysicalMaterial()
        expect(grammarRegistry<Object3D, any>(data, tp, undefined, new Map([['T', loaded]])).material('T')).toBe(loaded)
    })
})

describe('the cottage', () => {
    /** A viewer whose `import` gives a stand-in for each catalog material (Node loads no images), counting its calls */
    function setup() {
        const imported: string[] = []
        const viewer = Object.assign(new EventDispatcher<any>(), {
            object3dManager: new tp.Object3DManager(),
            assetManager: {importer: {addImporter: () => undefined, removeImporter: () => undefined}},
            forPlugin: () => undefined,
            getPlugin: () => undefined,
            renderManager: {resetShadows: vi.fn()},
            setDirty: vi.fn(),
            timeline: {time: 0},
            import: async(url: string) => {
                imported.push(url)
                // a treegen piece: a stand-in model of its size (oak LOD1: 2.25 × 3.29 × 2.22 m)
                if (url.endsWith('.glb')) {
                    const mesh = new tp.Mesh(new tp.BoxGeometry(2.25, 3.29, 2.22), new tp.PhysicalMaterial())
                    mesh.position.y = 3.29 / 2
                    return new tp.Group().add(mesh)
                }
                // an image (a texture of the catalog): a texture
                if (/\.(png|jpe?g|webp)$/.test(url)) return new tp.Texture()
                const m = new tp.PhysicalMaterial({map: new tp.Texture(), normalMap: new tp.Texture(), roughnessMap: new tp.Texture()})
                m.name = url.split('/').pop()!
                return m
            },
        }) as any
        const plugin = new tp.RuntimeGeneratorPlugin()
        plugin.trustedUrls.push(trusted)
        plugin.onAdded(viewer)
        return {plugin, imported}
    }
    const load = (plugin: RuntimeGeneratorPluginType, u: string, options?: Record<string, any>): Promise<IObject3D> => (plugin as any)._load(u, options)

    test('derives on seeds and lots, from its pieces and materials only (every mesh id a piece or a plain mesh, every material in the registry)', () => {
        const {text, registry} = readGrammar('cottage')
        const grammar = parseGrammarText(text)
        const data = parseGrammarRegistry(registry)
        const plain = ['Ground', 'Gable', 'Glass', 'Water']
        for (const seed of [7, 1, 2, 3]) {
            for (const [w, d] of [[12, 10.5], [14, 12], [24, 15], [17.5, 10.5]]) {
                const interp = grammarInterpreter(grammar)
                interp.seed = seed
                const model = interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [w, 0, d]), 'Lot')
                const ids = new Set(model.terminals.map(t => t.mesh_id))
                for (const id of ids) expect(plain.includes(id) || data.pieces?.[id] !== undefined, id).toBe(true)
                // every terminal but a kit piece's (a model with its own materials) has a material of the registry
                for (const t of model.terminals) {
                    const kit = data.pieces?.[t.mesh_id] && 'url' in data.pieces[t.mesh_id]
                    if (!kit) expect(data.materials?.[t.material?.id ?? ''], t.mesh_id).toBeDefined()
                }
                // its parts: the door, windows, braces at the corners, the chimney, the thatch on both slopes
                // the house's parts on every lot; the yard's all from the default lot up (a smaller one drops what has no
                // room: a tree's crown in a narrow side yard becomes a shrub)
                const yard = w >= 14 ? ['Logs', 'Barrel', 'WellStones', 'Tree', 'Shrub'] : []
                for (const id of ['Door', 'WinFrame', 'BraceLeft', 'BraceRight', 'ChimneyStones', 'Ridge', 'Plinth', 'Fence', 'Tuft', ...yard]) {
                    expect(ids.has(id), `${id} ${w}x${d} seed ${seed}`).toBe(true)
                }
                expect(model.terminals.filter(t => t.mesh_id === 'Thatch').length).toBe(2)
            }
        }
    })

    test('builds through RuntimeGeneratorPlugin: each catalog file loaded once, its materials clones scaled to metres, the pieces instanced', async() => {
        const {plugin, imported} = setup()
        const o = await load(plugin, trusted + 'model-grammar-cottage.mjs')
        const result = plugin.resultOf(o)!
        const data = parseGrammarRegistry(readGrammar('cottage').registry)
        const urls = new Set([...Object.values(data.materials!).flatMap(m => 'url' in m ? [m.url] : []),
            ...Object.values(data.pieces!).flatMap(p => 'url' in p ? [p.url as string] : [])])
        // (what is on the model, and only that: not the hay of a stack it does not have, nor the cobbles its paving stones replace)
        const on = new Set<string>()
        o.traverse(c => { const m = (c as any).material; if (m) on.add(m.name); for (const id of c.userData.meshIds ?? []) on.add(id) })
        const needed = new Set(Object.entries({...data.materials!, ...data.pieces!}).flatMap(([id, x]) => 'url' in x && on.has(id) ? [x.url as string] : []))
        expect(imported.length).toBe(new Set(imported).size)
        expect(new Set(imported)).toEqual(needed)
        expect(on.has('Hay')).toBe(false)
        expect(on.has('Cobbles')).toBe(false)
        expect(needed.size).toBe(urls.size - 2)
        expect(result.extras!.materials.Timber).toBe('poly-haven/rough_wood')
        expect(result.extras!.pieces.Tree).toBe('treegen/field-maple-young')
        expect(result.extras!.pieces.Thatch).toBe('gen:thatch')
        const objs: Object3D[] = []
        o.traverse(c => {
            if (Array.isArray((c.userData as ShapeObjectData).terminals)) objs.push(c)
        })
        const byId = (id: string) => objs.filter(x => (x.userData as ShapeObjectData).meshIds.includes(id)) as import('threepipe').Mesh[]
        // the timber: its textures repeat every 0.5 m (Poly Haven's size of rough_wood; UVs in metres), the tint multiplied
        // in; the loaded material untouched
        const timber = byId('Timber')[0].material as import('threepipe').PhysicalMaterial
        expect(timber.name).toBe('Timber')
        expect(timber.map!.repeat.toArray()).toEqual([2, 2])
        expect(timber.normalMap!.repeat.toArray()).toEqual([2, 2])
        expect(timber.map!.wrapS).toBe(tp.RepeatWrapping)
        expect(timber.color.getHexString(tp.SRGBColorSpace)).toBe('7a6450')
        // weathered: its extension registered once, with its data; a plain material too; one without weather has none
        const ext = (m: any) => (m.materialExtensions ?? []).filter((e: any) => e.extraUniforms?.weatherGrime)
        expect(ext(timber).length).toBe(1)
        expect(ext(timber)[0].extraUniforms.weatherEdges.value).toBe(0.7)
        expect(ext(byId('ChimneyStones')[0].material)[0].extraUniforms.weatherSoot.value).toEqual([0.95, 0.5])
        expect(ext(byId('Tuft')[0].material).length).toBe(0)
        expect(ext(byId('Glass')[0].material).length).toBe(0)
        // the thatch: the study's reed image as its colour and bump maps, repeating every 1.72 m, tinted
        const thatch = (byId('Thatch')[0].material as import('threepipe').PhysicalMaterial)
        expect(thatch.map!.repeat.x).toBeCloseTo(1 / 1.72, 12)
        expect(thatch.bumpMap!.repeat.x).toBeCloseTo(1 / 1.72, 12)
        expect(thatch.bumpScale).toBe(0.016)
        expect(thatch.map!.colorSpace).toBe(tp.SRGBColorSpace)
        expect(thatch.color.getHexString(tp.SRGBColorSpace)).toBe('c2bcac')
        // Door and Shutter share a file: one load, two materials
        expect(byId('Door')[0].material).not.toBe(byId('Shutter')[0].material)
        // the timbers (posts and beams; the well's posts and beam) in a few InstancedMeshes: by rounded size and seed bucket
        const timbers = byId('Timber')
        const timberCount = timbers.reduce((n, x) => n + ((x as any).count ?? 1), 0)
        const grammar = parseGrammarText(readGrammar('cottage').text)
        const interp = grammarInterpreter(grammar)
        interp.seed = grammar.seed!
        const model = interp.derive(scopeNew([0, 0, 0], [0, 0, 0, 1], [grammar.lot![0], 0, grammar.lot![1]]), 'Lot')
        expect(timberCount).toBe(model.terminals.filter(t => t.mesh_id === 'Timber').length)
        expect(timbers.length).toBeLessThan(timberCount)
        // the tree: one instance of its model, fitted to its 3.6 × 5.27 × 3.55 m scope (uniformly: the box's proportions)
        const tree = byId('Tree')[0]
        tree.geometry.computeBoundingBox()
        const m4 = new tp.Matrix4()
        ;(tree as any).getMatrixAt(0, m4)
        const size = tree.geometry.boundingBox!.clone().applyMatrix4(m4).getSize(new tp.Vector3())
        // (fit is uniform: the scope is the model's proportions to a centimetre, so it fills it to a few millimetres)
        expect(size.x).toBeCloseTo(3.6, 1)
        expect(size.y).toBeCloseTo(5.27, 1)
        expect(size.z).toBeCloseTo(3.55, 1)
        // built again with more wear: the files are not loaded again, the materials are the same
        await plugin.regenerate(o, {params: {Wear: 0.8}})
        expect(imported.length).toBe(needed.size)
        const again: Object3D[] = []
        o.traverse(c => {
            if ((c.userData as ShapeObjectData).meshIds?.includes('Timber')) again.push(c)
        })
        expect((again[0] as import('threepipe').Mesh).material).toBe(timber)
    })
})
