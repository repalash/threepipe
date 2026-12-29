import * as T from 'threepipe'
import {mainFile, resourceOf} from './files.js'
import {gltfLoader} from './loaders.js'

/**
 * Reads a glTF: from the person's `files` (a GLB, or a glTF with its resources), or from `url`. Gives its scene and the names
 * of its material variants; the materials are in `userData._variantMaterials` of each mesh, by name.
 */
export async function readModel(renderer, {files, url, failed = 'Model unavailable'}) {
    const manager = new T.LoadingManager(),
        loader = gltfLoader(renderer, manager)
    const urls = []
    let variants = []
    loader.register(parser => ({
        name: 'KHR_materials_variants',
        async afterRoot(gltf) {
            variants = await readVariants(parser, gltf.scene)
        },
    }))
    try {
        let contents,
            base = ''
        if (files) {
            const main = mainFile(files)
            if (!main) throw Error('Choose a .glb or .gltf model together with its resources.')
            manager.setURLModifier(path => {
                if (/^(data|blob):/.test(path)) return path
                const resource = URL.createObjectURL(resourceOf(files, path, main))
                urls.push(resource)
                return resource
            })
            contents = await main.arrayBuffer()
        } else {
            const res = await fetch(url)
            if (!res.ok) throw Error(failed)
            contents = await res.arrayBuffer()
            base = new URL('.', res.url || url).href
        }
        const {scene} = await loader.parseAsync(contents, base)
        return {scene, variants}
    } finally {
        urls.forEach(resource => URL.revokeObjectURL(resource))
    }
}

// Material variants are resolved per primitive, without losing the original hierarchy.
async function readVariants(parser, scene) {
    const names = (parser.json.extensions?.KHR_materials_variants?.variants || []).map(v => v.name)
    if (!names.length) return names
    const jobs = []
    scene.traverse(mesh => {
        if (!mesh.isMesh) return
        const ref = parser.associations.get(mesh)
        const primitive = parser.json.meshes?.[ref?.meshes]?.primitives?.[ref?.primitives || 0]
        const table = (mesh.userData._variantMaterials = Object.create(null))
        for (const name of names) table[name] = {material: mesh.material}
        for (const mapping of primitive?.extensions?.KHR_materials_variants?.mappings || [])
            jobs.push(
                parser.getDependency('material', mapping.material).then(material => {
                    for (const n of mapping.variants) table[names[n]] = {material}
                })
            )
    })
    await Promise.all(jobs)
    return names
}

/** Frees the geometry, the materials (those of every variant) and the textures of a model. */
export function disposeModel(model) {
    const materials = new Set(),
        textures = new Set()
    model.traverse(mesh => {
        if (!mesh.isMesh) return
        mesh.geometry.dispose()
        for (const {material} of [mesh, ...Object.values(mesh.userData._variantMaterials || {})])
            for (const m of [].concat(material)) if (m) materials.add(m)
    })
    for (const material of materials) {
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value)
        material.dispose()
    }
    for (const texture of textures) texture.dispose()
}
