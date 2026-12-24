// Writes the cases of the golden's `mesh`, `mikk` and `spawn` modes (bevy_symbios_shape 0.11.0) to ../fixtures:
// - mesh-cases.json: `build_profiled_mesh_with` of every face profile, its parameters inside, at and past their clamps,
//   sizes (zero, negative, tiny, huge, not exact in f32), stretched UVs, and round sections (at, below and past the
//   segment clamps);
// - mikk-cases.json: meshes for `bevy_mikktspace::generate_tangents`: triangles and quads (both diagonals, ties),
//   degenerate faces, quads with one degenerate triangle, faces of other sizes, mirrored and zero-area UVs, NaN, −0,
//   welded duplicates, a seeded random soup, thresholds;
// - golden/mikk-obj-cases.json (not kept: the test reads the meshes): bevy_mikktspace's sample meshes
//   (../fixtures/mikk-obj, CC0, from github.com/bevyengine/bevy_mikktspace data/), for a hash of their tangents;
// - spawn-cases.json: `spawn_shape` with a registry: bevy_symbios_shape's three examples as they register their
//   materials, stretched and round meshes (the whole meshes written), its spawner tests' and tests/language_0_3.rs's
//   grammars, and the registry's edges (registered scenes, stretch and round by material, segment clamps, the
//   default material, the fallback colours of UTF-8 mesh ids, a bounded mesh cache).
// The `spawn` mode also runs on ../fixtures/derive-cases.json (no registry). Usage: node make-mesh-cases.mjs
import {readdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {parseObj} from './obj.mjs'

const here = import.meta.dirname
const fixtures = join(here, '../fixtures')
const derive = JSON.parse(readFileSync(join(fixtures, 'derive-cases.json'), 'utf8'))
const named = name => {
    const c = derive.find(d => d.name === name)
    if (!c) throw new Error(`no derive case ${name}`)
    return c
}

// ── mesh ─────────────────────────────────────────────────────────────────────
const SIZES = [[1, 1, 1], [4, 3, 2], [10, 2.5, 0], [0, 0, 0], [-2, 3, 1], [1e-30, 1e30, 3], [0.1, 0.2, 0.3], [2, 5, 1.2], [0.0005, 7, 0.002]]
const mesh = []
const add = (profile, sizes = SIZES, rounds = [0]) => {
    // the whole mesh for two sizes (one negative), a hash for the rest
    for (const size of sizes) for (const stretch of [false, true]) for (const round of rounds) {
        mesh.push({profile, size, stretch, round, ...(size === SIZES[1] || size === SIZES[4] ? {full: true} : {})})
    }
}
const ROUNDS = [0, 1, 2, 3, 8, 16, 20, 24, 255, 256, 257, 1000]
add('Rectangle', SIZES, ROUNDS)
for (const t of [0, 0.14, 0.25, 0.35, 0.5, 0.8, 0.99999, 1 - 1e-5, 1 - 5e-6, 1 - 1e-6, 0.9999999, 1, 1.5, -0.5, 1e-7]) add({Taper: t}, SIZES.slice(0, 5), [0, 3, 12, 24])
for (const p of [0, 0.3, 0.5, 0.7, 1, -0.2, 1.4]) add({Triangle: {peak_offset: p}}, SIZES.slice(0, 5), [0, 24])
for (const [tw, ox] of [[0.5, 0.25], [1, 0], [0, 0], [0.6, 0.6], [1.2, 0.1], [-0.1, 0.5], [0.3, -0.2], [0.25, 0.75], [0.999, 0.0005]]) {
    add({Trapezoid: {top_width: tw, offset_x: ox}}, SIZES.slice(0, 5), [0, 24])
}
const hexagon = [[0, 0], [1, 0], [1, 0.6], [0.8, 1], [0.2, 1], [0, 0.6]]
const POLYGONS = [
    hexagon, [...hexagon].reverse(),
    [[0, 0], [1, 0], [1, 1], [0, 1]], [[0, 1], [1, 1], [1, 0], [0, 0]],
    Array.from({length: 5}, (_, i) => [0.5 + 0.5 * Math.cos(2 * Math.PI * i / 5), 0.5 + 0.5 * Math.sin(2 * Math.PI * i / 5)]),
    [[0, 0], [1, 0], [1, 0.4], [0.4, 0.4], [0.4, 1], [0, 1]], // an L (concave)
    [[0, 0], [0.5, 0.3], [1, 0], [0.5, 1]], // an arrowhead (one reflex vertex)
    [[0, 0], [0.5, 0], [1, 0], [1, 1], [0, 1]], // collinear points
    [[0, 0], [1, 0], [1, 0], [1, 1], [0, 1]], // a duplicate
    [[0, 0], [1, 1], [1, 0], [0, 1]], // a bow tie (self-intersecting)
    [[0, 0], [0.5, 0], [1, 0]], // all collinear
    [[0, 0], [0.5, 0], [1, 0], [2, 0]], // all collinear, 4 points
    [[0, 0], [1, 0]], [], [[0.2, 0.1], [0.9, 0.3], [0.4, 0.8]],
    Array.from({length: 12}, (_, i) => [0.5 + (i % 2 ? 0.2 : 0.5) * Math.cos(2 * Math.PI * i / 12), 0.5 + (i % 2 ? 0.2 : 0.5) * Math.sin(2 * Math.PI * i / 12)]), // a star
]
for (const pts of POLYGONS) add({Polygon: pts}, SIZES.slice(0, 5), [0, 24])

// ── mikk ─────────────────────────────────────────────────────────────────────
const dv = new DataView(new ArrayBuffer(4))
const bits = x => {
    dv.setFloat32(0, x)
    return dv.getUint32(0)
}
const mikk = []
const mk = (positions, normals, uvs, faces, threshold) => mikk.push({
    positions: positions.map(p => p.map(bits)), normals: normals.map(p => p.map(bits)), uvs: uvs.map(p => p.map(bits)), faces,
    ...(threshold === undefined ? {} : {threshold}),
})
const N = [0, 0, 1]
// a quad: both diagonals by the UVs, and a tie broken by the positions
mk([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [N, N, N, N], [[0, 0], [1, 0], [1, 1], [0, 1]], [[0, 1, 2, 3]])
mk([[0, 0, 0], [2, 0, 0], [2, 1, 0], [0, 1, 0]], [N, N, N, N], [[0, 0], [2, 0], [2, 1], [0, 1]], [[0, 1, 2, 3]])
mk([[0, 0, 0], [1, 0, 0], [1.2, 1, 0], [0, 1, 0]], [N, N, N, N], [[0, 0], [1, 0], [1.2, 1], [0, 1]], [[0, 1, 2, 3]])
mk([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1.5, 0]], [N, N, N, N], [[0, 0], [1, 0], [1, 1], [0, 1]], [[0, 1, 2, 3]])
// a quad with mirrored UVs on one half (orientations disagree), and a twisted quad
mk([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [N, N, N, N], [[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 1, 2, 3]])
// quads with one or both triangles degenerate
mk([[0, 0, 0], [1, 0, 0], [1, 1, 0], [1, 1, 0]], [N, N, N, N], [[0, 0], [1, 0], [1, 1], [0, 1]], [[0, 1, 2, 3]])
mk([[0, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0]], [N, N, N, N], [[0, 0], [1, 0], [1, 1], [0, 1]], [[0, 1, 2, 3]])
// two quads sharing an edge, and a quad beside a triangle
mk([[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 1, 0], [1, 1, 0], [2, 1, 0]], Array(6).fill(N), [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]], [[0, 1, 4, 3], [1, 2, 5, 4]])
mk([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [2, 0.5, 0]], Array(5).fill(N), [[0, 0], [1, 0], [1, 1], [0, 1], [2, 0.5]], [[0, 1, 2, 3], [1, 4, 2]])
// faces of other sizes are skipped (and take no tangent space)
mk([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0.5, 1.5, 0]], Array(5).fill(N), [[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 1.5]], [[0, 1, 2, 3, 4], [0, 1], [0, 1, 2]])
// a degenerate triangle beside good ones (it copies its space from a good neighbour), and all degenerate
mk([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [N, N, N, N], [[0, 0], [1, 0], [1, 1], [0, 1]], [[0, 1, 2], [0, 2, 3], [0, 0, 1]])
mk([[0, 0, 0], [1, 0, 0]], [N, N], [[0, 0], [1, 0]], [[0, 0, 1], [1, 1, 0]])
// zero-area UVs (group with anything), mirrored triangles, NaN and −0
mk([[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]], [N, N, N, N], [[0, 0], [0, 0], [0, 0], [1, 1]], [[0, 1, 2], [1, 3, 2]])
mk([[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]], [N, N, N, N], [[0, 0], [1, 0], [0, 1], [0, 0]], [[0, 1, 2], [1, 3, 2]])
mk([[0, 0, 0], [1, 0, 0], [0, 1, 0], [NaN, 1, 0]], [N, N, N, N], [[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 1, 2], [1, 3, 2]])
mk([[-0, 0, 0], [1, -0, 0], [0, 1, -0], [0, 0, 0]], [N, N, N, [0, -0, 1]], [[-0, 0], [1, 0], [0, 1], [0, -0]], [[0, 1, 2], [3, 1, 2]])
mk([[NaN, NaN, NaN], [NaN, NaN, NaN], [NaN, NaN, NaN]], [N, N, N], [[0, 0], [1, 0], [0, 1]], [[0, 1, 2]])
mk([], [], [], [])
// duplicate vertices with equal attributes (welded) and with different normals (not)
mk([[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [N, N, N, N, N, [0, 0.6, 0.8]], [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]], [[0, 1, 2], [3, 4, 5]])
// a cube of quads and the same as triangles, and a tetrahedron
const cubeP = [], cubeN = [], cubeUv = [], cubeQ = [], cubeT = []
for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3, base = cubeP.length
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0]
        p[axis] = 0.5 * sign
        p[u] = 0.5 * a * sign
        p[v] = 0.5 * c
        cubeP.push(p)
        const n = [0, 0, 0]
        n[axis] = sign
        cubeN.push(n)
        cubeUv.push([(a + 1) / 2, (c + 1) / 2])
    }
    cubeQ.push([base, base + 1, base + 2, base + 3])
    cubeT.push([base, base + 1, base + 2], [base, base + 2, base + 3])
}
mk(cubeP, cubeN, cubeUv, cubeQ)
mk(cubeP, cubeN, cubeUv, cubeT)
mk(cubeP, cubeN, cubeUv, cubeT, 0.5)
mk(cubeP, cubeN, cubeUv, cubeT, 1)
// a seeded random soup on shared vertices (many in one weld bucket)
let a = 7
const rnd = () => ((a = (Math.imul(a, 1103515245) + 12345) >>> 0) / 2 ** 32)
for (let k = 0; k < 4; k++) {
    const n = 40, P = [], Nn = [], U = [], F = []
    for (let i = 0; i < n; i++) {
        P.push(k === 3 ? [0.25, rnd(), rnd()] : [Math.round(rnd() * 4) / 4, rnd(), rnd()])
        const nn = [rnd() - 0.5, rnd() - 0.5, rnd() + 0.1]
        const l = Math.hypot(...nn)
        Nn.push(nn.map(x => x / l))
        U.push([rnd() * 3, rnd() * 3])
    }
    for (let i = 0; i < 60; i++) F.push(rnd() < 0.3 ? [0, 1, 2, 3].map(() => Math.floor(rnd() * n)) : [0, 1, 2].map(() => Math.floor(rnd() * n)))
    mk(P, Nn, U, F)
}

// ── spawn ────────────────────────────────────────────────────────────────────
const spawn = []
const I = [0, 0, 0, 1]
const fp = (x, z) => ({position: [0, 0, 0], rotation: I, size: [x, 0, z]})
const villa = named('bevy detailed_villa'), castle = named('bevy medieval_castle')
spawn.push({...villa, name: 'spawn detailed_villa', full_meshes: true, registry: {
    materials: ['Brick', 'Stucco', 'Concrete', 'Shingle', 'Metal', 'Glass', 'Wood', 'Pavers', 'Grass'], stretch_meshes: ['Pane', 'Door', 'GDoor'],
}})
spawn.push({...castle, name: 'spawn medieval_castle', full_meshes: true, registry: {
    materials: ['Stone', 'Shingle', 'Wood', 'Glass', 'Dark', 'Grass'], stretch_meshes: ['Door', 'Gate', 'Pane'],
}})
for (const style of ['default', 'Modest', 'Grand']) {
    spawn.push({...named(`bevy parametric_hall ${style}`), name: `spawn parametric_hall ${style}`, full_meshes: true, registry: {
        materials: ['Stone', 'Marble', 'Tile', 'Foliage', 'Shade', 'Glass'], default_material: true, round_meshes: ['Column', 'Shrub'], round_segments: 20,
    }})
}
// the spawner tests' grammars
const rule = (name, lines, scopes, seeds, registry = {}, extra = {}) => spawn.push({name, setup: lines.map(l => ({rule: l})), root: 'Lot', scopes, seeds, registry, ...extra})
const stmt = (name, lines, scopes, seeds, registry = {}, extra = {}) => spawn.push({name, setup: lines.map(l => ({stmt: l})), root: 'Lot', scopes, seeds, registry, ...extra})
rule('spawner label', ['Lot --> Split(X) { ~1: Tagged | ~1: Plain }', 'Tagged --> Extrude(2) Label("roof") I("Tile")', 'Plain --> Extrude(2) I("Wall")'], [fp(2, 2)], [0])
rule('spawner round off', ['Lot --> Extrude(3) Mat("Marble") I("Column")'], [fp(2, 2)], [0], {}, {full_meshes: true})
rule('spawner round on', ['Lot --> Extrude(3) Mat("Marble") I("Column")'], [fp(2, 2)], [0], {round_meshes: ['Column']}, {full_meshes: true})
rule('spawner mass', ['Lot --> Extrude(2) Mat("Stone", 1800) I("Wall")'], [fp(2, 2)], [0])
rule('spawner snap', ['Lot --> Extrude(2) RegSnap("walls") I("Wall")'], [fp(2, 2)], [0])
// the second spawn of the same grammar hits the cache for every mesh
rule('spawner cache reuse', ['Lot --> Extrude(2) I("Wall")'], [fp(2, 2)], [0, 0])
// upstream's is a NaN scope (JSON has no NaN): a derivation that fails the same way, InvalidNumericValue
rule('spawner derivation fails', ['Lot --> Extrude(scope.x - scope.x) I("Wall")'], [fp(2, 2)], [0])
// tests/language_0_3.rs
const LANG = [
    'const FloorH = 3.0', 'attr Floors = 3', 'style Tall { Floors = 6 }',
    'Lot     --> ShapeL(6, 5) { Shape: Wing | Remainder: Court }', 'Court   --> Scatter(Top, 4) { Shrub }',
    'Shrub   --> Size(0.6, 0.8, 0.6) I("Shrub")', 'Wing    --> Extrude(Floors * FloorH) Massing',
    'Massing --> Split(Y) { FloorH: Ground | ~1: Upper | 2: Cap }', 'Ground  --> Comp(Faces) { Side: Portico | Top: NIL | Bottom: NIL }',
    'Portico --> when(scope.x < 3): Wall | else: Split(X) { 0.5: Wall | { 0.6: Column | ~1: Gap }* | 0.5: Wall }',
    'Column  --> Extrude(0.5) Taper(0.15) I("Column")', 'Gap     --> Extrude(0.05) I("Gap")',
    'Upper   --> Comp(Faces) { Side: FloorBands | Top: NIL | Bottom: NIL }', 'FloorBands --> Repeat(Y, FloorH) { Facade }',
    'Facade  --> when(scope.x < 2.5): Wall | else: Repeat(X, 2.2) { Bay }', 'Bay     --> Pick("win") { 50% WinA | 50% WinB }',
    'WinA    --> Extrude(0.1) I("WinA")', 'WinB    --> Extrude(0.1) I("WinB")',
    'Cap     --> Roof(Hip, height=2, overhang=0.3) { Slope: Tiles | _: Wall }', 'Tiles   --> Label("roof") I("Tile")',
    'Wall    --> Extrude(0.3) I("Wall")',
]
const SEEDS12 = Array.from({length: 12}, (_, i) => i)
stmt('language plain', LANG, [fp(16, 14)], [3])
stmt('language Tall', LANG, [fp(16, 14)], [3], {}, {style: 'Tall'})
stmt('language Floors 8', LANG, [fp(16, 14)], [3], {}, {attrs: [['Floors', 8]]})
stmt('language round Column', LANG, [fp(16, 14)], [3], {round_meshes: ['Column']})
stmt('language seeds', LANG, [fp(16, 14)], SEEDS12.slice(0, 6))
stmt('language bounded cache', LANG, [fp(16, 14)], SEEDS12, {cache_capacity: 8})
stmt('language unbounded cache', LANG, [fp(16, 14)], SEEDS12, {cache_capacity: null})
// the registry's edges
const mixed = ['Lot --> Split(X) { 1: A | 1: B | 1: C | 1: D | 1: E | 1: F | ~1: G }', 'A --> Extrude(2) I("Wall")', 'B --> Extrude(1.5) Mat("Glass") I("Pane")',
    'C --> Extrude(1) Taper(0.4) Mat("Pipe") I("Tank")', 'D --> Extrude(2) Mat("Brick") I("Wall")', 'E --> Extrude(1) Mat("Nope") I("Ziegel_ä")',
    'F --> Extrude(1) I("屋根")', 'G --> Comp(Faces) { Top: Roofing | Side: Wall }', 'Roofing --> Roof(Hip, 30) { All: Tile }']
rule('registry none', mixed, [fp(10, 3)], [0])
rule('registry scenes', mixed, [fp(10, 3)], [0], {meshes: ['Wall', 'Tile']})
rule('registry materials', mixed, [fp(10, 3)], [0], {materials: ['Glass', 'Brick'], default_material: true})
rule('registry stretch and round by material', mixed, [fp(10, 3)], [0], {stretch_materials: ['Glass'], round_materials: ['Pipe'], round_segments: 7})
rule('registry round segments at least 3', mixed, [fp(10, 3)], [0], {round_meshes: ['Wall', 'Tank'], round_segments: 1}, {full_meshes: true})
rule('registry round segments at most 256', mixed, [fp(10, 3)], [0], {round_meshes: ['Tank'], round_segments: 9999})
rule('registry stretch by mesh', mixed, [fp(10, 3)], [0], {stretch_meshes: ['Wall', 'Tile']})
rule('registry rotated', mixed, [{position: [3, 1, -2], rotation: [0.1825741858350554, 0.3651483716701107, 0.5477225575051661, 0.7302967433402214], size: [10, 0, 3]}], [0], {materials: ['Glass']})

// bevy_mikktspace's sample meshes, for a hash of every face vertex's tangent space
const objCases = readdirSync(join(fixtures, 'mikk-obj')).filter(f => f.endsWith('.obj.gz')).sort().map(f => {
    const m = parseObj(gunzipSync(readFileSync(join(fixtures, 'mikk-obj', f))).toString('utf8'))
    return {name: f, positions: m.positions.map(p => p.map(bits)), normals: m.normals.map(p => p.map(bits)), uvs: m.uvs.map(p => p.map(bits)), faces: m.faces, hash: true}
})
writeFileSync(join(here, 'mikk-obj-cases.json'), JSON.stringify(objCases))

writeFileSync(join(fixtures, 'mesh-cases.json'), JSON.stringify(mesh))
writeFileSync(join(fixtures, 'mikk-cases.json'), JSON.stringify(mikk))
writeFileSync(join(fixtures, 'spawn-cases.json'), JSON.stringify(spawn))
console.log(`${mesh.length} mesh, ${mikk.length} mikk, ${spawn.length} spawn cases`)
