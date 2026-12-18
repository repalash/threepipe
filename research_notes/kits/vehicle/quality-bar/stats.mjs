import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
for (const f of process.argv.slice(2)) {
  let doc; try { doc = await io.read(f) } catch (e) { console.log(f, 'ERR', e.message); continue }
  const root = doc.getRoot()
  let tris = 0, verts = 0, prims = 0, colors = 0, uvs = 0
  const min = [1e9,1e9,1e9], max = [-1e9,-1e9,-1e9]
  // world bbox via scene traversal
  const scene = root.getDefaultScene() || root.listScenes()[0]
  const mul = (a,b)=>{const o=new Array(16).fill(0);for(let i=0;i<4;i++)for(let j=0;j<4;j++)for(let k=0;k<4;k++)o[j*4+i]+=a[k*4+i]*b[j*4+k];return o}
  const walk = (n, M) => {
    const W = mul(M, n.getMatrix())
    const mesh = n.getMesh()
    if (mesh) for (const p of mesh.listPrimitives()) {
      prims++
      const pos = p.getAttribute('POSITION'); const idx = p.getIndices()
      tris += (idx ? idx.getCount() : pos.getCount()) / 3; verts += pos.getCount()
      if (p.getAttribute('COLOR_0')) colors++
      if (p.getAttribute('TEXCOORD_0')) uvs++
      const v=[0,0,0]
      for (let i=0;i<pos.getCount();i++){ pos.getElement(i,v); for(let a=0;a<3;a++){ const w=W[a]*v[0]+W[4+a]*v[1]+W[8+a]*v[2]+W[12+a]; if(w<min[a])min[a]=w; if(w>max[a])max[a]=w } }
    }
    for (const c of n.listChildren()) walk(c, W)
  }
  const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
  for (const n of scene.listChildren()) walk(n, I)
  const tex = root.listTextures().map(t => { const s = t.getSize(); return s ? s.join('x') : '?' })
  const mats = root.listMaterials().map(m => `${m.getName()||'-'}${m.getBaseColorTexture()?'[T]':''}${m.getNormalTexture()?'[N]':''}${m.getMetallicRoughnessTexture()?'[MR]':''} m${m.getMetallicFactor().toFixed(1)} r${m.getRoughnessFactor().toFixed(1)}`)
  const size = max.map((x,i)=>(x-min[i]).toFixed(2)).join('x')
  console.log(JSON.stringify({ file: f.split('/').slice(-2).join('/'), tris, verts, prims, meshes: root.listMeshes().length, colors, uvs, size, textures: tex, materials: mats.length, mats: mats.slice(0,12) }))
}
