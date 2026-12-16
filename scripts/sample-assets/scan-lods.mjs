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
//
// Foliage (a material with alpha blending or a cutout: needles, leaves, grass) is not simplified, which would remove its
// small separate pieces, but thinned: each level keeps a share of its pieces (the same ones as the level before, and
// fewer), scaled about their centre so the crown keeps its cover (at most 24 times: far levels are big flakes).
// Blending by a texture's alpha (leaves, grass, sails) becomes a cutout (alphaMode MASK at 0.5), as games draw foliage,
// so the batches can draw it with the opaque objects; a uniform opacity (glass) stays blended.
// A file with several variants side by side (Poly Haven's root nodes <id>_a_LOD0, <id>_b_LOD0, …) gives one asset per
// variant, named after its node (fir_tree_01_a), placed at the origin.
import fs from 'node:fs'
import path from 'node:path'
import {Document, Logger, NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {dedup, meshopt, prune, simplifyPrimitive, textureCompress, weld} from '@gltf-transform/functions'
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
    return {gltf: path.join(dir, all[0][0]), info, res: r, files}
}

function triangles(doc) {
    let n = 0
    for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
        const idx = p.getIndices()
        n += (idx ? idx.getCount() : p.getAttribute('POSITION').getCount()) / 3
    }
    return n
}

/**
 * The URL of the Poly Haven alpha map that goes with a colour map: <id>_twig_diff_1k.jpg → the map `twig_alpha`,
 * <id>_diff_1k.jpg → `Alpha` (the names as in the files API, any case), at the same resolution, as a JPG
 */
function alphaMapUrl(files, id, uri, size) {
    const base = path.basename(uri ?? '').replace(/\.\w+$/, '')
    const m = new RegExp(`^${id}_(.*?)_?(diff|diffuse)_${size}$`, 'i').exec(base)
    if (!m) return undefined
    const want = (m[1] ? m[1] + '_alpha' : 'alpha').toLowerCase()
    const key = Object.keys(files).find(k => k.toLowerCase() === want)
    return key ? files[key]?.[size]?.jpg?.url : undefined
}

const texSize = (level) => Math.max(256, parseInt(res) * 1024 >> level)

const isCutout = (material) => !!material && material.getAlphaMode() !== 'OPAQUE'

/** The separate pieces of a primitive (connected triangles): the piece of each vertex, numbered in index order */
function pieces(prim) {
    const idx = prim.getIndices().getArray()
    const nv = prim.getAttribute('POSITION').getCount()
    const parent = new Int32Array(nv)
    for (let i = 0; i < nv; i++) parent[i] = i
    const find = (x) => {
        while (parent[x] !== x) x = parent[x] = parent[parent[x]]
        return x
    }
    for (let t = 0; t < idx.length; t += 3) {
        const a = find(idx[t])
        parent[find(idx[t + 1])] = a
        parent[find(idx[t + 2])] = a
    }
    const ofRoot = new Int32Array(nv).fill(-1), piece = new Int32Array(nv).fill(-1)
    let count = 0
    for (const i of idx) {
        const r = find(i)
        if (ofRoot[r] < 0) ofRoot[r] = count++
    }
    for (let v = 0; v < nv; v++) piece[v] = ofRoot[find(v)]
    return {piece, count}
}

/** Foliage: a cutout material on many small pieces (needles, leaves, blades); a sail or a fence is one surface */
function isFoliage(prim) {
    if (!isCutout(prim.getMaterial()) || !prim.getIndices()) return false
    const tris = prim.getIndices().getCount() / 3
    const {count} = pieces(prim)
    return count >= 200 && tris / count <= 60
}

/** A new accessor like `like` with this array (primitives can share accessors: never change one in place) */
function replaceAccessor(prim, like, array) {
    const acc = Document.fromGraph(prim.getGraph()).createAccessor()
        .setType(like.getType()).setNormalized(like.getNormalized()).setBuffer(like.getBuffer()).setArray(array)
    return acc
}

/** Keeps the vertices that the indices use, in their order, for every attribute */
function compact(prim, idx) {
    const nv = prim.getAttribute('POSITION').getCount()
    const remap = new Int32Array(nv).fill(-1)
    let kept = 0
    for (const i of idx) if (remap[i] < 0) remap[i] = kept++
    for (const semantic of prim.listSemantics()) {
        const acc = prim.getAttribute(semantic)
        const src = acc.getArray(), size = acc.getElementSize()
        const out = new src.constructor(kept * size)
        for (let v = 0; v < nv; v++) if (remap[v] >= 0) for (let k = 0; k < size; k++) out[remap[v] * size + k] = src[v * size + k]
        prim.setAttribute(semantic, replaceAccessor(prim, acc, out))
    }
    const outIdx = kept > 65535 ? new Uint32Array(idx.length) : new Uint16Array(idx.length)
    for (let i = 0; i < idx.length; i++) outIdx[i] = remap[idx[i]]
    prim.setIndices(replaceAccessor(prim, prim.getIndices(), outIdx))
}

/**
 * Simplifies a primitive to about `ratio` of its triangles. Where the simplifier stops early (seams of UVs and
 * normals on hard-edged models), meshoptimizer's sloppy simplifier finishes it (positions only, for the far levels),
 * except on cutout materials.
 */
function simplifySolid(prim, ratio) {
    const before = prim.getIndices().getCount() / 3
    simplifyPrimitive(prim, {simplifier: MeshoptSimplifier, ratio, error: 1, lockBorder: false})
    const target = Math.max(4, Math.round(before * ratio))
    const idx = prim.getIndices().getArray()
    // a cutout (sails, cloth) keeps what the simplifier gave: the sloppy one moves its UVs off its holes
    if (idx.length / 3 <= target * 1.5 || isCutout(prim.getMaterial())) return
    const pos = prim.getAttribute('POSITION').getArray()
    if (!(pos instanceof Float32Array)) return
    const [out] = MeshoptSimplifier.simplifySloppy(idx instanceof Uint32Array || idx instanceof Uint16Array ? idx : new Uint32Array(idx), pos, 3, null, target * 3, 1)
    if (out.length) compact(prim, out)
}
const MAX_LEAF_SCALE = 24
/** A scaled piece stays within this share of the primitive's size (its bounds' half diagonal): no spikes off the crown */
const MAX_PIECE_SHARE = 0.06

/**
 * Keeps the share `ratio` of a foliage primitive's separate pieces (connected triangles), the same pieces for a lower
 * ratio and fewer, each scaled about its centre by 1/sqrt(ratio) (at most MAX_LEAF_SCALE) to keep the cover.
 */
function thinFoliage(prim, ratio) {
    const position = prim.getAttribute('POSITION')
    const indices = prim.getIndices()
    const idx = indices.getArray()
    const nv = position.getCount()
    // pieces numbered in index order (the same in every level), kept by a hash below the ratio: nested levels
    const {piece, count: pieceCount} = pieces(prim)
    const keep = (p) => (Math.imul(p + 1, 2654435761) >>> 0) / 4294967296 < ratio
    const scale = Math.min(MAX_LEAF_SCALE, 1 / Math.sqrt(ratio))
    // the centre of each kept piece
    const pos = position.getArray()
    const centre = new Float64Array(pieceCount * 3), count = new Uint32Array(pieceCount)
    for (let v = 0; v < nv; v++) {
        const p = piece[v]
        if (p < 0 || !keep(p)) continue
        centre[p * 3] += pos[v * 3]
        centre[p * 3 + 1] += pos[v * 3 + 1]
        centre[p * 3 + 2] += pos[v * 3 + 2]
        count[p]++
    }
    // each piece's own scale: its scaled radius stays within MAX_PIECE_SHARE of the primitive's
    const radius = new Float64Array(pieceCount)
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    for (let v = 0; v < nv; v++) {
        for (let k = 0; k < 3; k++) {
            min[k] = Math.min(min[k], pos[v * 3 + k])
            max[k] = Math.max(max[k], pos[v * 3 + k])
        }
        const p = piece[v]
        if (p < 0 || !keep(p)) continue
        let d = 0
        for (let k = 0; k < 3; k++) d += (pos[v * 3 + k] - centre[p * 3 + k] / count[p]) ** 2
        radius[p] = Math.max(radius[p], Math.sqrt(d))
    }
    const limit = MAX_PIECE_SHARE * Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2
    const pieceScale = (p) => Math.max(1, Math.min(scale, radius[p] > 0 ? limit / radius[p] : scale))
    const remap = new Int32Array(nv).fill(-1)
    let kept = 0
    for (let v = 0; v < nv; v++) {
        const p = piece[v]
        if (p >= 0 && keep(p)) remap[v] = kept++
    }
    for (const semantic of prim.listSemantics()) {
        const acc = prim.getAttribute(semantic)
        const src = acc.getArray(), size = acc.getElementSize()
        const out = new src.constructor(kept * size)
        for (let v = 0; v < nv; v++) {
            const n = remap[v]
            if (n < 0) continue
            for (let k = 0; k < size; k++) out[n * size + k] = src[v * size + k]
            if (semantic === 'POSITION') {
                const p = piece[v]
                const sp = pieceScale(p)
                for (let k = 0; k < 3; k++) {
                    const c = centre[p * 3 + k] / count[p]
                    out[n * 3 + k] = c + (src[v * 3 + k] - c) * sp
                }
            }
        }
        prim.setAttribute(semantic, replaceAccessor(prim, acc, out))
    }
    const outIdx = []
    for (let t = 0; t < idx.length; t += 3) {
        if (remap[idx[t]] < 0) continue
        outIdx.push(remap[idx[t]], remap[idx[t + 1]], remap[idx[t + 2]])
    }
    prim.setIndices(replaceAccessor(prim, indices, kept > 65535 ? new Uint32Array(outIdx) : new Uint16Array(outIdx)))
}

const clone = async(doc) => {
    const c = await io.readBinary(await io.writeBinary(doc))
    c.setLogger(new Logger(Logger.Verbosity.WARN))
    return c
}

for (const id of ids) {
    console.log(`${id}:`)
    const src = await download(id, path.join(outRoot, id, 'src'))
    const source = await io.read(src.gltf)
    source.setLogger(new Logger(Logger.Verbosity.WARN))
    await source.transform(weld())
    // the alpha of leaves, grass and sails: Poly Haven's glTF has JPG colour maps and leaves its alpha maps out (glTF has
    // no slot for them), marking the material BLEND, MASK or even OPAQUE, so they would draw as solid cards. A colour map
    // with an alpha map on Poly Haven gets it as its alpha, and the material becomes a cutout, as games draw foliage and
    // as the batches can draw it (with the opaque objects). BLEND with no alpha anywhere is opaque; a uniform opacity
    // (glass) stays blended.
    for (const m of source.getRoot().listMaterials()) {
        const tex = m.getBaseColorTexture()
        const alphaUrl = tex?.getImage() ? alphaMapUrl(src.files, id, tex.getURI(), src.res) : undefined
        if (alphaUrl) {
            const image = Buffer.from(tex.getImage())
            const {width, height} = await sharp(image).metadata()
            const alpha = await sharp(Buffer.from(await (await fetch(alphaUrl)).arrayBuffer())).extractChannel(0).resize(width, height).toBuffer()
            const merged = await sharp(image).removeAlpha().joinChannel(alpha).png().toBuffer()
            tex.setImage(new Uint8Array(merged)).setMimeType('image/png').setURI(tex.getURI().replace(/\.\w+$/, '.png'))
            m.setAlphaMode('MASK').setAlphaCutoff(0.5)
            console.log(`  ${m.getName()}: alpha from ${path.basename(new URL(alphaUrl).pathname)}`)
        } else if (m.getAlphaMode() === 'BLEND') {
            if (tex?.getImage() && (await sharp(Buffer.from(tex.getImage())).metadata()).hasAlpha) m.setAlphaMode('MASK').setAlphaCutoff(0.5)
            else if (m.getAlpha() >= 1) m.setAlphaMode('OPAQUE')
        }
    }
    // one asset per model in the file
    const roots = source.getRoot().getDefaultScene()?.listChildren() ?? source.getRoot().listNodes().filter(n => !n.getParentNode())
    // Poly Haven's variants side by side are root nodes named <id>_<variant>_LOD0; other root nodes are parts of one model
    const variants = roots.length > 1 && roots.every(n => /_LOD0$/i.test(n.getName()))
    const models = variants ? roots.map(n => n.getName().replace(/_LOD\d+$/i, '')) : [id]
    for (let r = 0; r < models.length; r++) {
        const name = models[r]
        const base = await clone(source)
        if (variants) {
            const keep = (base.getRoot().getDefaultScene()?.listChildren() ?? [])[r]
            for (const n of base.getRoot().getDefaultScene().listChildren()) if (n !== keep) n.dispose()
            keep.setTranslation([0, 0, 0])
            await base.transform(prune())
        }
        const dir = path.join(outRoot, name)
        fs.mkdirSync(dir, {recursive: true})
        const total = triangles(base)
        const report = {id: name, from: id, name: src.info.name, authors: Object.keys(src.info.authors ?? {}), license: 'CC0-1.0',
            source: `https://polyhaven.com/a/${id}`, triangles: total, levels: []}
        let previous = total
        for (let l = 0; l < levels.length; l++) {
            const target = Math.min(levels[l], l ? previous / 3 : levels[l])
            const ratio = Math.min(1, target / total)
            const doc = await clone(base)
            if (ratio < 1) for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
                if (isFoliage(prim)) thinFoliage(prim, ratio)
                else simplifySolid(prim, ratio)
            }
            // what is left of nothing at this level: empty primitives (the simplifier may dispose one itself), empty meshes
            for (const mesh of doc.getRoot().listMeshes()) {
                for (const prim of mesh.listPrimitives()) {
                    const position = prim.getAttribute('POSITION'), indices = prim.getIndices()
                    if (!position || !position.getCount() || (indices && !indices.getCount())) prim.dispose()
                }
                if (!mesh.listPrimitives().length) mesh.dispose()
            }
            const tris = triangles(doc)
            previous = tris
            const size = texSize(l)
            await doc.transform(
                textureCompress({encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 85}),
                meshopt({encoder: MeshoptEncoder, level: 'medium'}),
                dedup(), prune(),
            )
            const file = path.join(dir, `${name}-lod${l}.glb`)
            await io.write(file, doc)
            const bytes = fs.statSync(file).size
            report.levels.push({file: path.basename(file), triangles: Math.round(tris), texture: size, bytes})
            console.log(`  ${name} lod${l}: ${Math.round(tris).toLocaleString()} triangles, ${size} px, ${(bytes / 1e6).toFixed(1)} MB`)
        }
        fs.writeFileSync(path.join(dir, 'lods.json'), JSON.stringify(report, null, 2))
    }
}
