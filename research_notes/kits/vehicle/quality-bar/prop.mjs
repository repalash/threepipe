import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
// wheel nodes: by name (tyre-*) for ours; for refs, the 4 meshes nearest the ground corners
for (const [f, re] of process.argv.slice(2).map(a => a.split('@'))) {
  const doc = await io.read(f); const W = []
  const bb = n => { const m = n.getMesh(); const mn=[1e9,1e9,1e9], mx=[-1e9,-1e9,-1e9]; const M = n.getWorldMatrix(); const v=[0,0,0]
    for (const p of m.listPrimitives()) { const a = p.getAttribute('POSITION'); for (let i=0;i<a.getCount();i++){ a.getElement(i,v); for(let k=0;k<3;k++){const w=M[k]*v[0]+M[4+k]*v[1]+M[8+k]*v[2]+M[12+k]; mn[k]=Math.min(mn[k],w); mx[k]=Math.max(mx[k],w)}}}
    return [mn, mx] }
  let all = [[1e9,1e9,1e9],[-1e9,-1e9,-1e9]]
  for (const n of doc.getRoot().listNodes()) { if (!n.getMesh()) continue; const b = bb(n)
    for (let k=0;k<3;k++){ all[0][k]=Math.min(all[0][k],b[0][k]); all[1][k]=Math.max(all[1][k],b[1][k]) }
    if (new RegExp(re, 'i').test(n.getName())) W.push({ name: n.getName(), b }) }
  const L = all[1][2]-all[0][2], H = all[1][1]-all[0][1]
  const d = Math.max(...W.map(w => w.b[1][1]-w.b[0][1]))
  const zs = W.map(w => (w.b[0][2]+w.b[1][2])/2), wb = Math.max(...zs)-Math.min(...zs)
  const ohF = all[1][2]-Math.max(...zs), ohR = Math.min(...zs)-all[0][2]
  console.log(f.split('/').pop(), {wheels: W.length, length: L.toFixed(2), height: H.toFixed(2), wheelD: d.toFixed(2), wheelbase: wb.toFixed(2), 'wb/D': (wb/d).toFixed(2), 'D/H': (d/H).toFixed(2), overhangs: (ohF/L*100).toFixed(0)+'% / '+(ohR/L*100).toFixed(0)+'%'})
}
