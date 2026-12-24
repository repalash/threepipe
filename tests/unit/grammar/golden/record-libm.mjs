// Writes libm-inputs.json next to this file: every input the TypeScript port passes to sin, cos, tan, atan, acos, pow
// and the f32 sinf and cosf while it derives the cases of ../fixtures/derive-cases.json, meshes
// ../fixtures/mesh-cases.json, generates the tangents of ../fixtures/mikk-cases.json and ../fixtures/mikk-obj and spawns
// ../fixtures/spawn-cases.json. The golden crate's `libm` mode gives glibc's results
// for them (../fixtures/libm-glibc.json.gz), which the derive test plugs in to compare models bit for bit.
// The run uses glibc's results already in ../fixtures/libm-glibc.json.gz (glibc's values lead to other inputs), so run it
// and the `libm` mode in turn until the counts stop changing.
// Usage (after `npm run build:generators`): node record-libm.mjs
import {readdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {parseObj} from './obj.mjs'

const here = import.meta.dirname
const g = await import(join(here, '../../../../generators/dist/lib/grammar/index.js'))
const bits = x => {
    const b = new DataView(new ArrayBuffer(8))
    b.setFloat64(0, x)
    return b.getBigUint64(0).toString(16).padStart(16, '0')
}
const fromBits = h => {
    const b = new DataView(new ArrayBuffer(8))
    b.setBigUint64(0, BigInt('0x' + h))
    return b.getFloat64(0)
}
let known = {}
try {
    known = JSON.parse(gunzipSync(readFileSync(join(here, '../fixtures/libm-glibc.json.gz'))).toString('utf8'))
} catch {
    // the first run
}
const seen = {sin: new Set(), cos: new Set(), tan: new Set(), atan: new Set(), acos: new Set(), sinf: new Set(), cosf: new Set(), pow: new Set()}
for (const name of ['sin', 'cos', 'tan', 'atan', 'acos', 'sinf', 'cosf']) {
    const f = g.libm[name]
    g.libm[name] = x => {
        seen[name].add(bits(x))
        const h = known[name]?.[bits(x)]
        return h === undefined ? f(x) : fromBits(h)
    }
}
const pow = g.libm.pow
g.libm.pow = (a, b) => (seen.pow.add(bits(a) + ' ' + bits(b)), pow(a, b))
const cases = JSON.parse(readFileSync(join(here, '../fixtures/derive-cases.json'), 'utf8'))
const spawnCases = JSON.parse(readFileSync(join(here, '../fixtures/spawn-cases.json'), 'utf8'))
const registryOf = (cfg = {}) => {
    const r = new g.ShapeRegistry()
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
// derive (and spawn: the meshes of every terminal) each case
for (const c of [...cases, ...spawnCases]) {
    const registry = registryOf(c.registry)
    const cache = new g.ShapeMeshCache()
    const interp = new g.Interpreter()
    try {
        for (const s of c.setup) {
            if (s.stmt) interp.addStatement(g.parseStatement(s.stmt))
            else if (s.rule) interp.addGrammarRule(g.parseRule(s.rule))
            else if (s.ops) interp.addRule(s.ops[0], g.parseOps(s.ops[1]))
            else if (s.weighted) interp.addWeightedRules(s.weighted[0], s.weighted[1].map(([w, o]) => [w, g.parseOps(o)]))
            else if (s.def) interp.addRuleDef(s.def[0], s.def[1], s.def[2].map(([w, o]) => [w, g.parseOps(o)]))
            else if (s.ast) interp.addRule(s.ast[0], structuredClone(s.ast[1]))
            else interp.addWeightedRules(s.weighted_ast[0], structuredClone(s.weighted_ast[1]))
        }
        for (const [k, v] of c.attrs ?? []) interp.setAttr(k, v)
        if (c.style) interp.setStyle(c.style)
    } catch {
        continue
    }
    if (c.max_depth !== undefined) interp.max_depth = c.max_depth
    if (c.max_terminals !== undefined) interp.max_terminals = c.max_terminals
    for (const s of c.scopes) {
        for (const seed of c.seeds) {
            if (seed !== null) interp.seed = seed
            try {
                g.spawnShape(interp, s, c.root, registry, cache)
            } catch {
                // errors are compared by the test
            }
        }
    }
}
// the mesh cases and the tangents of the mikktspace cases
for (const c of JSON.parse(readFileSync(join(here, '../fixtures/mesh-cases.json'), 'utf8'))) {
    g.buildProfiledMeshWith(c.profile, c.size.map(Math.fround), c.stretch, c.round)
}
const f32 = b => {
    const v = new DataView(new ArrayBuffer(4))
    v.setUint32(0, b)
    return v.getFloat32(0)
}
for (const c of JSON.parse(readFileSync(join(here, '../fixtures/mikk-cases.json'), 'utf8'))) {
    g.generateTangentsWithThreshold({
        numFaces: () => c.faces.length,
        numVerticesOfFace: face => c.faces[face].length,
        position: (face, vert) => c.positions[c.faces[face][vert]].map(f32),
        normal: (face, vert) => c.normals[c.faces[face][vert]].map(f32),
        texCoord: (face, vert) => c.uvs[c.faces[face][vert]].map(f32),
        setTangent: () => {},
    }, c.threshold ?? -1)
}
// bevy_mikktspace's sample meshes
for (const f of readdirSync(join(here, '../fixtures/mikk-obj')).filter(n => n.endsWith('.obj.gz'))) {
    const m = parseObj(gunzipSync(readFileSync(join(here, '../fixtures/mikk-obj', f))).toString('utf8'))
    g.generateTangentsWithThreshold({
        numFaces: () => m.faces.length,
        numVerticesOfFace: face => m.faces[face].length,
        position: (face, vert) => m.positions[m.faces[face][vert]],
        normal: (face, vert) => m.normals[m.faces[face][vert]],
        texCoord: (face, vert) => m.uvs[m.faces[face][vert]],
        setTangent: () => {},
    }, -1)
}
const out = Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, [...v].sort()]))
writeFileSync(join(here, 'libm-inputs.json'), JSON.stringify(out))
console.log(Object.entries(out).map(([k, v]) => `${k} ${v.length}`).join(', '))
