// node demos/rts-set/units/stats.mjs <glb>...: triangles, draws (primitives), materials and objects (name, pivot) per file.
// Reads the GLB's JSON chunk only (no dependencies). V=1 lists every object.
import fs from 'node:fs'
import path from 'node:path'
for (const f of process.argv.slice(2)) {
    const b = fs.readFileSync(f)
    const len = b.readUInt32LE(12)
    const j = JSON.parse(b.subarray(20, 20 + len).toString('utf8'))
    let tris = 0, draws = 0
    const mats = new Set(), rows = []
    for (const n of j.nodes ?? []) {
        if (n.mesh === undefined) continue
        let t = 0
        for (const p of j.meshes[n.mesh].primitives) {
            const c = p.indices !== undefined ? j.accessors[p.indices].count : j.accessors[p.attributes.POSITION].count
            t += c / 3; draws++
            if (p.material !== undefined) mats.add(j.materials[p.material].name)
        }
        tris += t
        rows.push(`${n.name}: ${t} tris @[${(n.translation ?? (n.matrix ? n.matrix.slice(12, 15) : [0, 0, 0])).map(v => +v.toFixed(3)).join(', ')}]${n.rotation || (n.matrix && [0, 1, 2, 4, 5, 6, 8, 9, 10].some((k, i) => Math.abs(n.matrix[k] - [1, 0, 0, 0, 1, 0, 0, 0, 1][i]) > 1e-6)) ? ' (rotated)' : ''}`)
    }
    console.log(`${path.basename(f)}: ${tris} tris, ${draws} draws, ${mats.size} materials (${[...mats].join(', ')}), ${rows.length} objects`)
    if (process.env.V) console.log('  ' + rows.join('\n  '))
}
