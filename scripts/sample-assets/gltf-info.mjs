// What the catalog reads from a glTF file (gltf-transform): its triangles, its textures as parts with thumbnails, and the
// tags of what it has. Shared by build-catalog.mjs and rocketbox/rocketbox.mjs.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const FILES = 'https://files.threepipe.org'

/** low | mid | high: a rough guide, the row keeps the real count to filter on. */
export const polyClass = triangles => triangles < 50_000 ? 'low' : triangles < 500_000 ? 'mid' : 'high'

export const trianglesOf = mesh => mesh.listPrimitives().reduce((n, p) => {
    const count = (p.getIndices() ?? p.getAttribute('POSITION'))?.getCount() ?? 0
    return n + (p.getMode() === 4 ? Math.floor(count / 3) : p.getMode() === 5 || p.getMode() === 6 ? Math.max(0, count - 2) : 0) // triangles, strip, fan
}, 0)

/** The triangles the default scene draws: a mesh counts once per node using it and per GPU instance. */
export function sceneTriangles(root) {
    const scene = root.getDefaultScene() ?? root.listScenes()[0]
    if (!scene) return root.listMeshes().reduce((n, m) => n + trianglesOf(m), 0)
    let total = 0
    scene.traverse(node => {
        const mesh = node.getMesh()
        if (!mesh) return
        const instances = node.getExtension('EXT_mesh_gpu_instancing')?.listAttributes()[0]?.getCount() ?? 1
        total += trianglesOf(mesh) * instances
    })
    return total
}

export const SLOTS = {getBaseColorTexture: 'baseColor', getNormalTexture: 'normal', getMetallicRoughnessTexture: 'metallicRoughness', getOcclusionTexture: 'occlusion', getEmissiveTexture: 'emissive'}

/** What each texture is used for in the core material slots. Textures of material extensions are just `extension`. */
export function slotsOf(root) {
    const slots = new Map()
    for (const material of root.listMaterials()) {
        for (const [getter, slot] of Object.entries(SLOTS)) {
            const texture = material[getter]()
            if (texture) slots.set(texture, (slots.get(texture) ?? new Set()).add(slot))
        }
    }
    return slots
}

/**
 * The textures in a model's file as its parts (threepipe_asset_parts): one per texture and material slot (a material
 * extension's texture: `extension`), with its thumbnail; the same image in several models of a folder is one thumbnail.
 * The thumbnails go to `<out>/p/samples/<folder>/textures/`.
 */
export async function partsOf(root, model, thumbs, out) {
    const slots = slotsOf(root)
    const parts = []
    for (const texture of root.listTextures()) {
        const image = texture.getImage()
        if (!image) continue
        const hash = crypto.createHash('sha256').update(image).digest('hex').slice(0, 12)
        const textureDir = `p/samples/${model.folder}/textures`
        let known = thumbs.get(`${model.folder}/${hash}`)
        if (!known) {
            known = {thumb_url: null, width: null, height: null, placeholder: false}
            try {
                const meta = await sharp(image).metadata()
                ;({width: known.width, height: known.height} = meta)
                // a placeholder an exporter wrote for a texture it couldn't load: not a texture to list
                known.placeholder = meta.width < 16 && meta.height < 16
                if (!known.placeholder) {
                    fs.mkdirSync(path.join(out, textureDir), {recursive: true})
                    await sharp(image).resize(256, 256, {fit: 'inside', withoutEnlargement: true}).webp({quality: 80}).toFile(path.join(out, textureDir, `${hash}.webp`))
                    known.thumb_url = `${FILES}/${textureDir}/${hash}.webp`
                }
            } catch { /* a format sharp doesn't read (KTX2): no thumbnail or dimensions */ }
            thumbs.set(`${model.folder}/${hash}`, known)
        }
        if (known.placeholder) continue
        const name = texture.getName() || texture.getURI() || `${model.label} texture`
        for (const role of slots.get(texture) ?? ['extension']) parts.push({kind: 'texture', name, role, ...known.width ? {width: known.width, height: known.height} : {},
            ...known.thumb_url ? {thumb_url: known.thumb_url} : {}, metadata: {hash, size: image.byteLength}})
    }
    return parts
}

/** Tags for grouping and filtering: the source's, plus what the file has (`animated`, `transmission`, ...). */
export function tagsOf(tags, root) {
    const out = new Set(tags)
    if (root.listAnimations().length) out.add('animated')
    if (root.listSkins().length) out.add('skinned')
    if (root.listMeshes().some(m => m.listPrimitives().some(p => p.listTargets().length))) out.add('morph')
    if (root.listCameras().length) out.add('camera')
    if (root.listTextures().length) out.add('textured')
    for (const e of root.listExtensionsUsed()) {
        const material = /^KHR_materials_(.+)$/.exec(e.extensionName)?.[1]
        if (material) out.add(material)
        if (e.extensionName === 'KHR_lights_punctual') out.add('lights')
        // how the file itself is compressed, as fileTags does for the formats in metadata.files
        const compressed = {EXT_meshopt_compression: 'meshopt', KHR_draco_mesh_compression: 'draco', KHR_texture_basisu: 'ktx2', KHR_mesh_quantization: 'quantized'}[e.extensionName]
        if (compressed) out.add(compressed)
    }
    return [...out].sort()
}

/** Tags for what lists filter on in the files of an asset: compressed formats and levels of detail */
export function fileTags(files) {
    const out = files.flatMap(f => (f.variant ?? '').split('-')).filter(v => ['draco', 'ktx2', 'meshopt', 'quantized'].includes(v))
    if (files.some(f => f.lod > 0)) out.push('lods')
    return [...new Set(out)]
}
