// Compresses GLB files with EXT_meshopt_compression, for pages that load them (the homepage models: ASSETS.md in
// website/.vitepress/theme/home). Viewers decode them with GLTFMeshOptDecodePlugin.
//
//   npm run assets -- meshopt <in.glb ...> --out <folder>
//
// gltf-transform's meshopt() at level 'high': reorder for size, quantize (positions 14 bits in each mesh's bounds, normals
// 8, UVs 12, colours 8; morph targets too), then the meshopt filters. Names, materials, lights, morph targets and the node
// tree stay as they are; quantizing positions moves each mesh's bounds into its node's matrix (scale and offset), so code
// that moves a mesh node must compose with the node's own transform, not replace it.
// Prints each file's size before and after, and fails when a node, material or morph target went missing.
import fs from 'node:fs'
import path from 'node:path'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {meshopt} from '@gltf-transform/functions'
import {MeshoptDecoder, MeshoptEncoder} from 'meshoptimizer'

const args = process.argv.slice(2)
const outIndex = args.indexOf('--out')
const out = outIndex >= 0 ? args[outIndex + 1] : undefined
const inputs = args.filter((a, i) => i !== outIndex && i !== outIndex + 1)
if (!out || !inputs.length) {
    console.error('usage: npm run assets -- meshopt <in.glb ...> --out <folder>')
    process.exit(1)
}
fs.mkdirSync(out, {recursive: true})

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder})

/** What the pages look up: node and material names, lights and morph target counts */
function inventory(doc) {
    const root = doc.getRoot()
    return JSON.stringify({
        nodes: root.listNodes().map(n => n.getName()).filter(Boolean).sort(),
        materials: root.listMaterials().map(m => m.getName()).sort(),
        lights: root.listNodes().filter(n => n.getExtension('KHR_lights_punctual')).length,
        morphs: root.listMeshes().map(m => m.getName() + ':' + m.listPrimitives().map(p => p.listTargets().length).join()).sort(),
        textures: root.listTextures().length,
    })
}

let failed = false
for (const file of inputs) {
    const doc = await io.read(file)
    const before = inventory(doc)
    await doc.transform(meshopt({encoder: MeshoptEncoder, level: 'high'}))
    const bytes = await io.writeBinary(doc)
    const target = path.join(out, path.basename(file))
    fs.writeFileSync(target, bytes)
    const after = inventory(await io.read(target))
    const ok = before === after
    if (!ok) failed = true
    const size = fs.statSync(file).size
    console.log(`${path.basename(file)}: ${size} → ${bytes.byteLength} bytes (${(100 * bytes.byteLength / size).toFixed(1)}%)${ok ? '' : '  CHANGED: ' + before + ' → ' + after}`)
}
process.exit(failed ? 1 : 0)
