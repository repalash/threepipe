import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(process.argv[2]); const re = new RegExp(process.argv[3] ?? '.')
for (const n of doc.getRoot().listNodes()) { const m = n.getMesh(); if (!m || !re.test(n.getName())) continue
  const M = n.getWorldMatrix(), mn = [1e9,1e9,1e9], mx = [-1e9,-1e9,-1e9], v = [0,0,0]
  for (const p of m.listPrimitives()) { const a = p.getAttribute('POSITION'); for (let i=0;i<a.getCount();i++){ a.getElement(i,v); for(let k=0;k<3;k++){const w=M[k]*v[0]+M[4+k]*v[1]+M[8+k]*v[2]+M[12+k]; mn[k]=Math.min(mn[k],w); mx[k]=Math.max(mx[k],w)}}}
  console.log(n.getName().padEnd(16), mn.map(x=>x.toFixed(2)).join(','), ' .. ', mx.map(x=>x.toFixed(2)).join(','))
}
