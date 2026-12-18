// node clearcoat.mjs in.glb out.glb mesh1,mesh2 : KHR_materials_clearcoat on the materials of the named meshes
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, KHRMaterialsClearcoat } from '@gltf-transform/extensions'
const [inp, out, names] = process.argv.slice(2)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(inp)
const ext = doc.createExtension(KHRMaterialsClearcoat)
const want = new Set(names.split(','))
let n = 0
for (const node of doc.getRoot().listNodes()) {
  if (!want.has(node.getName()) || !node.getMesh()) continue
  for (const p of node.getMesh().listPrimitives()) {
    const m = p.getMaterial(); if (!m) continue
    m.setExtension('KHR_materials_clearcoat', ext.createClearcoat().setClearcoatFactor(1).setClearcoatRoughnessFactor(0.04)); n++
  }
}
await io.write(out, doc); console.log('clearcoat on', n, 'materials')
