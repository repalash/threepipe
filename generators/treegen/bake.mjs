// Bakes TreeGen Studio's presets to GLB for the threepipe catalog (source treegen): each preset's tree as its generator
// module builds it with its defaults (src/treegen.js, the same recipe), at three levels of detail (the library's own
// plan: planTreeLODs, createMeshLOD), each a GLB with its maps, staged as an a/ folder per preset; and a manifest of them
// in the catalog's manifest shape (build-catalog.mjs manifestRows: props [{name, label, tags, url, files, metadata,
// doc, params, bounds}]), staged as its own a/ folder. Upload both (npm run assets -- upload), then the list
// scripts/sample-assets/lists/treegen.json names the manifest's URL.
//
//   npm run bake:treegen -- --out <dir> [--only "English Oak,Oxeye Daisy"] [--shard 1/4] [--limit n]
//   npm run bake:treegen -- --out <dir> --manifest     the shards' manifests as one, staged in <dir>/a/<id> (uploaded with the rest)
//   npm run bake:treegen -- --out <other dir> --variants [--shard i/n]   the trees' variants (VARIANTS): young, old, seed 2
// A run goes on where its shard's manifest stopped (the presets in it are skipped).
//
// The GLBs: plain glTF (any app opens them): quantized geometry (KHR_mesh_quantization, read by three.js without a
// decoder), PNG maps (base colour with the leaves' cut-out alpha, normal, and the ORM map as occlusion and
// metallic-roughness: glTF's channels are the library's), level 1 and 2 with maps at a half and a quarter of the size.
// Without the library's shader patches (bark relief, leaf undersides, wind), as its own GLB export.
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import sharp from 'sharp'
import {Document, NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {dedup, prune, quantize} from '@gltf-transform/functions'
import * as THREE from 'three'
import {createMeshLOD, planTreeLODs} from 'treegen-src/lod.js'
import {assetCatalog} from 'treegen-src/catalog.js'
import {buildTree, treegen, VERSION} from './src/treegen.js'
import {slugOf} from './src/slug.mjs'
import {stageFolder} from '../../scripts/sample-assets/a-folders.mjs'

const {values: args} = parseArgs({options: {
    out: {type: 'string'},
    only: {type: 'string'},
    shard: {type: 'string'},
    limit: {type: 'string'},
    manifest: {type: 'boolean', default: false},
    variants: {type: 'boolean', default: false},
}})

/**
 * --variants: a few recipes of each tree preset as their own rows (variant_of the preset's row, its module with these
 * parameters): species × age × seed. Young and old are the library's growth simulation (the Growth parameters)
 */
const VARIANTS = [
    {suffix: 'young', label: 'young, 8 years', params: {age: 8}, tags: ['young', 'age-8']},
    {suffix: 'old', label: 'old, 150 years', params: {age: 150}, tags: ['old', 'age-150']},
    {suffix: 'seed-2', label: 'another specimen', seed: 2, tags: ['specimen']},
]
if (!args.out) throw new Error('--out <dir> is needed')

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const quiet = {debug() {}, info() {}, warn: console.warn, error: console.error}
const STUDIO = 'https://samg-coder.github.io/ProcThreeTree/'

// --manifest: the shards' manifests as one, staged as an a/ folder (manifest.json), for the list's `manifest`
if (args.manifest) {
    const props = fs.readdirSync(args.out).filter(f => /^manifest.*\.json$/.test(f)).sort()
        .flatMap(f => JSON.parse(fs.readFileSync(path.join(args.out, f), 'utf8')).props)
    const names = new Set()
    for (const p of props) { if (names.has(p.name)) throw new Error(`${p.name} is in two shards`); names.add(p.name) }
    props.sort((a, b) => a.name.localeCompare(b.name))
    const manifest = {about: `TreeGen Studio's presets (threejs-tree-gen ${VERSION}) baked by generators/treegen/bake.mjs`, version: VERSION, props}
    // in <out>/a/ with the presets' folders: `assets -- upload --out <out>` uploads it with them
    const folder = stageFolder(args.out, [{path: 'manifest.json', bytes: Buffer.from(JSON.stringify(manifest))}])
    console.log(`${props.length} presets of ${assetCatalog.length}: ${folder.url('manifest.json')} (staged in ${folder.dir})`)
    process.exit(0)
}

// the catalog's facets (scripts/sample-assets/facets.mjs) from the library's catalogue
const CATEGORY = {rock: 'rock', tree: 'tree', bamboo: 'tree', plantation: 'tree'}
const SETTING = {coastal: 'coastal', shore: 'coastal', desert: 'desert', arid: 'desert', alpine: 'alpine', mountain: 'alpine',
    woodland: 'forest', forest: 'forest', rainforest: 'forest', boreal: 'forest', savanna: 'savanna', grassland: 'savanna',
    arctic: 'polar', tundra: 'polar', garden: 'garden', ornamental: 'garden', farm: 'rural', crop: 'rural', urban: 'urban'}
function tagsOf(p) {
    const plain = new Set([...p.tags ?? [], p.kind, p.type].filter(Boolean).map(t => String(t).toLowerCase().replace(/[\s_]+/g, '-')).filter(t => !t.includes(':')))
    const facets = new Set(['category:' + (CATEGORY[p.kind] ?? 'plant'), p.kind === 'rock' ? 'material:stone' : 'material:foliage'])
    if (p.isTree || p.kind === 'shrub') facets.add('material:wood')
    for (const t of [...p.habitats ?? [], ...p.tags ?? []]) if (SETTING[t]) facets.add('setting:' + SETTING[t])
    return [...plain, ...facets]
}

/** A texture of the library (RGBA 8-bit, row 0 at v = 0: a PNG's first row, as glTF reads it) as a PNG, at `scale` */
async function png(texture, scale, channels = 4) {
    const {data, width, height} = texture.image
    let s = sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), {raw: {width, height, channels: 4}})
    if (channels === 3) s = s.removeAlpha()
    if (scale < 1 && width > 4) s = s.resize(Math.max(4, Math.round(width * scale)), Math.max(4, Math.round(height * scale)), {kernel: 'lanczos3'})
    return s.png({compressionLevel: 9}).toBuffer()
}

const REPEAT = 10497, CLAMP = 33071
const wrapOf = w => w === THREE.RepeatWrapping ? REPEAT : CLAMP

/** One level of a tree (a Group of meshes with the library's MeshStandardMaterials) as a glTF document */
async function documentOf(object, label, scale) {
    const doc = new Document().setLogger(quiet)
    const buffer = doc.createBuffer()
    const scene = doc.createScene(label)
    const root = doc.createNode(label)
    scene.addChild(root)
    const textures = new Map() // a library texture (and channels) → its glTF texture: the ORM map is used twice
    const textureOf = async(t, channels, name) => {
        const key = t.uuid + ':' + channels
        if (!textures.has(key)) textures.set(key, doc.createTexture(name).setMimeType('image/png').setImage(await png(t, scale, channels)))
        return textures.get(key)
    }
    for (const mesh of object.children.filter(c => c.isMesh)) {
        const g = mesh.geometry, count = g.index ? g.index.count : g.attributes.position.count
        if (!count) continue // an empty part (a flower's bark, a rock's leaves)
        const m = mesh.material
        const material = doc.createMaterial(m.name || mesh.name)
            .setBaseColorFactor([m.color.r, m.color.g, m.color.b, 1]).setMetallicFactor(m.metalness).setRoughnessFactor(m.roughness)
            .setDoubleSided(m.side === THREE.DoubleSide)
        if (m.alphaTest > 0) material.setAlphaMode('MASK').setAlphaCutoff(m.alphaTest)
        const sampler = t => ({wrapS: wrapOf(t.wrapS), wrapT: wrapOf(t.wrapT)})
        if (m.map) material.setBaseColorTexture(await textureOf(m.map, m.alphaTest > 0 ? 4 : 3, `${mesh.name} base colour`)).getBaseColorTextureInfo().setWrapS(sampler(m.map).wrapS).setWrapT(sampler(m.map).wrapT)
        if (m.normalMap) material.setNormalTexture(await textureOf(m.normalMap, 3, `${mesh.name} normal`)).setNormalScale(m.normalScale.x).getNormalTextureInfo().setWrapS(sampler(m.normalMap).wrapS).setWrapT(sampler(m.normalMap).wrapT)
        // the library's ORM map: occlusion (R), roughness (G), metalness (B), as glTF's channels; its alpha (the bark's
        // height) is left out
        const orm = m.roughnessMap ?? m.metalnessMap ?? m.aoMap
        if (orm) {
            const t = await textureOf(orm, 3, `${mesh.name} occlusion roughness metalness`)
            if (m.roughnessMap || m.metalnessMap) material.setMetallicRoughnessTexture(t).getMetallicRoughnessTextureInfo().setWrapS(sampler(orm).wrapS).setWrapT(sampler(orm).wrapT)
            if (m.aoMap) material.setOcclusionTexture(t).setOcclusionStrength(m.aoMapIntensity ?? 1).getOcclusionTextureInfo().setWrapS(sampler(orm).wrapS).setWrapT(sampler(orm).wrapT)
        }
        const prim = doc.createPrimitive().setMaterial(material)
        const accessor = (array, type) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer)
        const at = g.attributes
        prim.setAttribute('POSITION', accessor(new Float32Array(at.position.array), 'VEC3'))
        if (at.normal) prim.setAttribute('NORMAL', accessor(new Float32Array(at.normal.array), 'VEC3'))
        if (at.uv) prim.setAttribute('TEXCOORD_0', accessor(new Float32Array(at.uv.array), 'VEC2'))
        if (at.color && m.vertexColors) prim.setAttribute('COLOR_0', accessor(new Float32Array(at.color.array), at.color.itemSize === 4 ? 'VEC4' : 'VEC3'))
        if (g.index) prim.setIndices(accessor(g.index.array instanceof Uint16Array ? new Uint16Array(g.index.array) : new Uint32Array(g.index.array), 'SCALAR'))
        const node = doc.createNode(mesh.name).setMesh(doc.createMesh(mesh.name).addPrimitive(prim))
        mesh.updateMatrix()
        node.setMatrix(mesh.matrix.toArray())
        root.addChild(node)
    }
    await doc.transform(dedup(), prune(), quantize())
    return doc
}

const trianglesOf = o => { let n = 0; o.traverse(c => { if (c.isMesh) n += (c.geometry.index ? c.geometry.index.count : c.geometry.attributes.position.count) / 3 }); return n }

function dispose(o) {
    const textures = new Set()
    o.traverse(c => {
        if (!c.isMesh) return
        c.geometry.dispose()
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (c.material[k]) textures.add(c.material[k])
        c.material.dispose()
    })
    for (const t of textures) t.dispose()
}

const presets = assetCatalog
// variants: the presets that grow (trees: the Growth parameters), each recipe of VARIANTS
const jobs = args.variants
    ? presets.flatMap(p => 'age' in treegen(p.name).generator.params ? VARIANTS.map(v => ({p, v})) : [])
    : presets.map(p => ({p}))
let todo = jobs
if (args.only) {
    const only = new Set(args.only.split(',').map(s => s.trim()))
    todo = todo.filter(({p}) => only.has(p.name) || only.has(slugOf(p.name)))
}
if (args.shard) {
    const [i, n] = args.shard.split('/').map(Number)
    todo = todo.filter((_, k) => k % n === i - 1)
}
if (args.limit) todo = todo.slice(0, +args.limit)

fs.mkdirSync(args.out, {recursive: true})
const manifestFile = path.join(args.out, `manifest${args.shard ? '-' + args.shard.replace('/', '-of-') : ''}.json`)
const done = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : {props: []}
// done already: in any manifest of <out> (another shard's, an earlier run's with other shards)
const have = new Set(fs.readdirSync(args.out).filter(f => /^manifest.*\.json$/.test(f))
    .flatMap(f => JSON.parse(fs.readFileSync(path.join(args.out, f), 'utf8')).props.map(p => p.name)))
const failed = []
let n = 0
const t0 = Date.now()
for (const {p, v} of todo) {
    const base = slugOf(p.name), slug = v ? `${base}-${v.suffix}` : base
    if (have.has(slug)) continue
    try {
        const {generator} = treegen(p.name)
        const params = {...Object.fromEntries(Object.entries(generator.params).map(([k, d]) => [k, d.default])), ...v?.params}
        const seed = v?.seed ?? generator.seed
        const tree = buildTree(p.name, params, seed)
        const plan = planTreeLODs(tree, {count: 3, system: 'none'})
        const levels = [tree, ...plan.levels.slice(1).map(l => createMeshLOD(tree, l.factor))]
        // grasses, flowers, crops and ferns reduce to a card (a few triangles): one card level, not two
        if (levels.length > 2 && trianglesOf(levels[1]) < 64 && trianglesOf(levels[2]) < 64) levels.splice(2).forEach(l => l.traverse(c => c.isMesh && c.geometry.dispose()))
        const scales = [1, 0.5, 0.25]
        const files = []
        for (const [i, level] of levels.entries()) {
            const doc = await documentOf(level, p.name, scales[i])
            files.push({path: i ? `${slug}-lod${i}.glb` : `${slug}.glb`, bytes: Buffer.from(await io.writeBinary(doc)), triangles: Math.round(trianglesOf(level))})
        }
        const folder = stageFolder(args.out, files)
        const box = new THREE.Box3().setFromObject(tree)
        done.props.push({
            kind: 'model', set_name: 'treegen', name: slug, label: v ? `${p.name} (${v.label})` : p.name, tags: [...tagsOf(p), ...v?.tags ?? []],
            ...v ? {module: base, relations: [['variant_of', `treegen/${base}`]]} : {},
            url: folder.url(files[0].path),
            files: files.map((f, i) => ({lod: i, url: folder.url(f.path), bytes: f.bytes.length, triangles: f.triangles})),
            metadata: {
                recipe: {generator: `treegen/${slug}`, version: VERSION, params, seed},
                botanical_name: p.botanicalName ?? undefined, plant_kind: p.kind, regions: p.regions, habitats: p.habitats,
                lod_thresholds: plan.thresholds, studio: `${STUDIO}?species=${encodeURIComponent(p.name)}`,
            },
            doc: v ? `${generator.doc} This one: ${v.label} (${Object.entries(v.params ?? {seed}).map(([k, x]) => `${k} ${x}`).join(', ')}).` : generator.doc,
            params: generator.params,
            bounds: {min: box.min.toArray().map(x => +x.toFixed(4)), max: box.max.toArray().map(x => +x.toFixed(4))},
        })
        for (const l of levels.slice(1)) l.traverse(c => c.isMesh && c.geometry.dispose())
        dispose(tree)
        n++
        if (n % 10 === 0) {
            fs.writeFileSync(manifestFile, JSON.stringify(done))
            console.log(`${done.props.length} baked (${((Date.now() - t0) / n / 1000).toFixed(1)} s each)`)
        }
    } catch (e) {
        failed.push({name: slug, error: String(e?.message ?? e)})
        console.error(`${p.name}: ${e?.stack ?? e}`)
    }
}
fs.writeFileSync(manifestFile, JSON.stringify(done))
console.log(`${done.props.length} in ${manifestFile}; this run ${n}, ${failed.length} failed${failed.length ? ': ' + failed.map(f => f.name).join(', ') : ''}`)
if (failed.length) fs.writeFileSync(path.join(args.out, 'failed.json'), JSON.stringify(failed, null, 1))
