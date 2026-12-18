// node merge.mjs in.glb [out.glb]: draw calls after merging by material (dedup materials, flatten, join), wheels kept apart
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, flatten, join, prune } from '@gltf-transform/functions'
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const [inp, out] = process.argv.slice(2)
const doc = await io.read(inp)
const root = doc.getRoot()
for (const m of root.listMaterials()) m.setExtras({})
// keep each wheel (tyre + rim) as its own node so it can turn: tag by name, join the rest by material
await doc.transform(dedup(), flatten(), join({keepNamed: false, filter: m => !/^(tyre|rim)-/.test(m.getName())}), prune())
let draws = 0, tris = 0   // per node: instanced meshes count once per instance
for (const n of root.listNodes()) { const m = n.getMesh(); if (!m) continue
    for (const p of m.listPrimitives()) { draws++; const i = p.getIndices(); tris += (i ? i.getCount() : p.getAttribute('POSITION').getCount()) / 3 } }
console.log(inp.split('/').pop(), 'materials', root.listMaterials().length, 'draw calls', draws, 'tris', tris)
if (out) await io.write(out, doc)
