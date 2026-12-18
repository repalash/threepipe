import { NodeIO } from '@gltf-transform/core'
const io = new NodeIO()
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f); const by = {}
  for (const n of doc.getRoot().listNodes()) { const m = n.getMesh(); if (!m) continue
    let t = 0; for (const p of m.listPrimitives()) { const i = p.getIndices(); t += (i ? i.getCount() : p.getAttribute('POSITION').getCount()) / 3 }
    by[n.getName()] = t }
  const tot = Object.values(by).reduce((a, b) => a + b, 0)
  console.log(f, tot); console.log(Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `  ${k} ${v} (${(100 * v / tot).toFixed(0)}%)`).join('\n'))
}
