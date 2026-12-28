// The woods' trees, light: of each species four shapes from the catalog (treegen, MIT, SamG-Coder: young, grown, another grown, old),
// 0.3 to 1.4 MB and up to 25,000 triangles a file. Here each becomes one of about 10,000 at most (near by; items/species.ts thins it for further off): thin twigs go, fewer leaves are larger,
// numbers are short, one small picture of its bark and one of its leaves. Writes trees/<name>.glb. The catalog's files stay as they are.
//   node examples/grammar-rts/tools/trees.mjs [name …]
import {mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS, EXTTextureWebP} from '@gltf-transform/extensions'
import {dequantize, meshopt, prune, simplifyPrimitive, weldPrimitive} from '@gltf-transform/functions'
import {MeshoptEncoder, MeshoptSimplifier} from 'meshoptimizer'
import sharp from 'sharp'

const BARK = 2400, LEAVES = 8000, PICTURE = 256
const out = new URL('../trees/', import.meta.url), src = readFileSync(new URL('../items/species.ts', import.meta.url), 'utf8'), API = 'https://cloud.threepipe.org/api/v1/catalog/assets/treegen/'
mkdirSync(out, {recursive: true})
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready])
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder': MeshoptEncoder}), full = [...src.matchAll(/^ {4}'[a-z-]+': '([a-z-]+)',$/gm)].map(m => m[1]), only = process.argv.slice(2)
const all = full.flatMap(n => ['-young', '', '-seed-2', '-old'].map(s => n + s)).filter(n => !only.length || only.includes(n))
if (!all.length) throw new Error('no species found in items/species.ts')

/** triangles that belong together (a twig, a card of leaves), by the corners they share */
function parts(p, index) {
    const n = index.length / 3, up = Int32Array.from({length: n}, (_, k) => k), at = new Map(), root = k => { while (up[k] !== k) k = up[k] = up[up[k]]; return k }
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const v = index[t * 3 + k] * 3, key = [0, 1, 2].map(e => Math.round(p[v + e] * 2000)).join(), o = at.get(key); if (o === undefined) at.set(key, t); else up[root(t)] = root(o) }
    const by = new Map()
    for (let t = 0; t < n; t++) { const r = root(t), l = by.get(r); if (l) l.push(t); else by.set(r, [t]) }
    return [...by.values()]
}
const area = (p, index, t) => { const [a, b, c] = [0, 1, 2].map(e => index[t * 3 + e] * 3), u = [0, 1, 2].map(e => p[b + e] - p[a + e]), v = [0, 1, 2].map(e => p[c + e] - p[a + e]); return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2 }

async function one(name) {
    const r = await (await fetch(API + name)).json(), url = (r.asset ?? r).files.find(f => f.lod === 2).url, was = new Uint8Array(await (await fetch(url)).arrayBuffer()), doc = await io.readBinary(was), counts = []
    await doc.transform(dequantize())
    for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
        const leaf = /leaf|foliage|needle|frond/i.test(prim.getMaterial().getName() + mesh.getName())
        prim.setAttribute('COLOR_0', null)
        if (!prim.getIndices()) weldPrimitive(prim)
        const pos = prim.getAttribute('POSITION'), p = Float32Array.from(pos.getArray()), index = prim.getIndices().getArray(), whole = parts(p, index)
        let keep
        if (leaf) {
            // (one of so many, spread over the whole crown; what stays grows by as much as went)
            const every = Math.max(1, index.length / 3 / LEAVES), grow = 1 + (Math.sqrt(every) - 1) * 0.92
            keep = whole.filter((_, k) => Math.floor((k + 1) / every) !== Math.floor(k / every))
            if (every > 1) for (const l of keep) {
                const own = [...new Set(l.flatMap(t => [0, 1, 2].map(e => index[t * 3 + e])))], mid = [0, 1, 2].map(e => own.reduce((s, i) => s + p[i * 3 + e], 0) / own.length)
                for (const i of own) for (let e = 0; e < 3; e++) p[i * 3 + e] = mid[e] + (p[i * 3 + e] - mid[e]) * grow
            }
        } else {
            // (the thickest first, until nearly all of its wood is there)
            const big = whole.map(l => ({l, a: l.reduce((s, t) => s + area(p, index, t), 0)})).sort((a, b) => b.a - a.a), sum = big.reduce((s, b) => s + b.a, 0)
            let have = 0
            keep = big.filter(b => { const in_ = have < sum * 0.9; have += b.a; return in_ }).map(b => b.l)
        }
        pos.setArray(p)
        prim.getIndices().setArray(new Uint32Array(keep.flat().flatMap(t => [0, 1, 2].map(e => index[t * 3 + e]))))
        if (!leaf) { const n = prim.getIndices().getCount() / 3; weldPrimitive(prim); if (n > BARK) simplifyPrimitive(prim, {simplifier: MeshoptSimplifier, ratio: BARK / n, error: 0.02}) }
        counts.push(prim.getIndices().getCount() / 3)
    }
    doc.createExtension(EXTTextureWebP).setRequired(true)
    for (const m of doc.getRoot().listMaterials()) { m.setNormalTexture(null).setOcclusionTexture(null).setMetallicRoughnessTexture(null); const t = m.getBaseColorTexture(); t.setImage(new Uint8Array(await sharp(t.getImage()).resize(PICTURE, PICTURE, {fit: 'inside', withoutEnlargement: true}).webp({quality: 82}).toBuffer())).setMimeType('image/webp') }
    await doc.transform(prune({keepAttributes: true}), meshopt({encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12}))
    const file = new URL(name + '.glb', out)
    writeFileSync(file, await io.writeBinary(doc))
    return {name, tris: counts.reduce((a, b) => a + b, 0), was: was.length, now: statSync(file).size}
}
const done = [], wait = [...all]
await Promise.all(Array.from({length: 4}, async() => { for (let n; (n = wait.shift());) done.push(await one(n)) }))
for (const d of done.sort((a, b) => a.name < b.name ? -1 : 1)) console.log(d.name.padEnd(34), String(d.tris).padStart(6), 'triangles', (d.was / 1e3).toFixed(0).padStart(5), '->', (d.now / 1e3).toFixed(0), 'KB')
console.log(done.length, 'trees,', (done.reduce((s, d) => s + d.was, 0) / 1e6).toFixed(1), 'MB ->', (done.reduce((s, d) => s + d.now, 0) / 1e6).toFixed(1), 'MB')
