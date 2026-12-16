// Poly Haven scans (millions of triangles) as levels of detail for the web: <id>-lod0.glb … <id>-lod3.glb, each
// simplified with meshoptimizer from the one before, with WebP textures of its size and meshopt geometry (the files
// need the meshopt decoder: GLTFMeshOptDecodePlugin). For the render batching showcases, where copies of a scan are
// three.js LODs batched by level.
//
//   npm run assets -- scan-lods <polyhaven id> [<id> …] [--out <dir>] [--res 1k|2k|4k] [--levels 600000,120000,24000,5000]
//
// --out: where the files go (default tmp/scan-lods/<id>/); the downloads are kept in <out>/<id>/src/ for reruns.
// --res: the Poly Haven texture set to start from (default 2k); lod0 keeps it, each level after halves it (min 256).
// --levels: the most triangles of each level; a level is never more than a third of the one before, and a scan with
// fewer triangles than lod0's limit keeps its own mesh there.
import fs from 'node:fs'
import path from 'node:path'
import {Logger, NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {dedup, meshopt, prune, simplify, textureCompress, weld} from '@gltf-transform/functions'
import {MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier} from 'meshoptimizer'
import sharp from 'sharp'

const args = process.argv.slice(2)
const opt = (name, def) => {
    const i = args.indexOf('--' + name)
    if (i < 0) return def
    const v = args[i + 1]
    args.splice(i, 2)
    return v
}
const outRoot = path.resolve(opt('out', 'tmp/scan-lods'))
const res = opt('res', '2k')
const levels = opt('levels', '600000,120000,24000,5000').split(',').map(Number)
const ids = args
if (!ids.length) {
    console.log('npm run assets -- scan-lods <polyhaven id> [<id> …] [--out <dir>] [--res 2k] [--levels 600000,120000,24000,5000]')
    process.exit(1)
}

await MeshoptEncoder.ready
await MeshoptDecoder.ready
await MeshoptSimplifier.ready
const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder})

/** Downloads a Poly Haven model's glTF and its files (textures, buffers), once */
async function download(id, dir) {
    const files = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json()
    const sets = files.gltf
    const r = sets?.[res] ? res : Object.keys(sets ?? {})[0]
    if (!r) throw new Error(`${id}: no glTF on Poly Haven`)
    const entry = sets[r].gltf
    const all = [[path.basename(new URL(entry.url).pathname), entry], ...Object.entries(entry.include ?? {})]
    for (const [rel, f] of all) {
        const file = path.join(dir, rel)
        if (fs.existsSync(file) && fs.statSync(file).size === f.size) continue
        fs.mkdirSync(path.dirname(file), {recursive: true})
        process.stdout.write(`  ${rel} (${(f.size / 1e6).toFixed(1)} MB)\n`)
        const resp = await fetch(f.url)
        if (!resp.ok) throw new Error(`${f.url}: ${resp.status}`)
        await fs.promises.writeFile(file, Buffer.from(await resp.arrayBuffer()))
    }
    const info = (await (await fetch(`https://api.polyhaven.com/info/${id}`)).json())
    return {gltf: path.join(dir, all[0][0]), info, res: r}
}

function triangles(doc) {
    let n = 0
    for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
        const idx = p.getIndices()
        n += (idx ? idx.getCount() : p.getAttribute('POSITION').getCount()) / 3
    }
    return n
}

const texSize = (level) => Math.max(256, parseInt(res) * 1024 >> level)

for (const id of ids) {
    const dir = path.join(outRoot, id)
    console.log(`${id}:`)
    const src = await download(id, path.join(dir, 'src'))
    const doc = await io.read(src.gltf)
    doc.setLogger(new Logger(Logger.Verbosity.WARN))
    await doc.transform(weld())
    const report = {id, name: src.info.name, authors: Object.keys(src.info.authors ?? {}), license: 'CC0-1.0',
        source: `https://polyhaven.com/a/${id}`, triangles: triangles(doc), levels: []}
    let previous = report.triangles
    for (let l = 0; l < levels.length; l++) {
        const target = Math.min(levels[l], l ? previous / 3 : levels[l])
        const now = triangles(doc)
        if (now > target) await doc.transform(simplify({simplifier: MeshoptSimplifier, ratio: target / now, error: 1, lockBorder: false}))
        const tris = triangles(doc)
        previous = tris
        // the level's own copy: its textures and the meshopt compression
        const copy = await io.readBinary(await io.writeBinary(doc))
        copy.setLogger(new Logger(Logger.Verbosity.WARN))
        const size = texSize(l)
        await copy.transform(
            textureCompress({encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 85}),
            meshopt({encoder: MeshoptEncoder, level: 'medium'}),
            dedup(), prune(),
        )
        const file = path.join(dir, `${id}-lod${l}.glb`)
        await io.write(file, copy)
        const bytes = fs.statSync(file).size
        report.levels.push({file: path.basename(file), triangles: Math.round(tris), texture: size, bytes})
        console.log(`  lod${l}: ${Math.round(tris).toLocaleString()} triangles, ${size} px, ${(bytes / 1e6).toFixed(1)} MB`)
    }
    fs.writeFileSync(path.join(dir, 'lods.json'), JSON.stringify(report, null, 2))
}
