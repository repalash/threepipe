import {Box3, Color, IObject3D, Mesh, MeshStandardMaterial, Object3D, RuntimeGeneratorPlugin, ThreeViewer} from 'threepipe'

// Not an example: scripts/sample-assets/bake-variants.mjs opens this page on a GPU browser and calls
// window.__bake(moduleUrl, params, seed) for each curated recipe of a generator: the module builds the object (as the
// catalog page does, with @threepipe/webgi-plugins provided) and threepipe exports it as a GLB (the page's Download
// GLB). It answers {levels: [{glb: base64, triangles}], bounds}: one GLB per level of detail when the object is a
// THREE.LOD (a prop's LOD 0, 1, 2, as the catalog's base rows have them), else one.
const viewer = new ThreeViewer({canvas: document.getElementById('mcanvas') as HTMLCanvasElement, renderScale: 1, dropzone: false})
const plugin = viewer.addPluginSync(RuntimeGeneratorPlugin)
let webgi: any

/**
 * A level as the catalog's prop GLBs are made (threepipe-webgi props/export.ts, exportPropGLB): plain standard materials
 * (a material's `userData.exportColor`, its flat albedo, times the tint in COLOR_0; leaf cards keep their sprite and alpha
 * test), the geometry's glTF attributes only (not the shaders' `grain`), nodes kept (moving parts). The procedural surface
 * detail is not in the file, as in the generators' own rows
 */
const GLTF_ATTRIBUTES = new Set(['position', 'normal', 'uv', 'uv1', 'color'])
function portable(level: Object3D) {
    const materials = new Map<any, MeshStandardMaterial>()
    const plain = (src: any) => {
        let m = materials.get(src)
        if (m) return m
        const key = String(src.name || '').replace(/^Prop /, '')
        m = new MeshStandardMaterial({color: new Color(src.userData?.exportColor ?? (src.color ? '#' + src.color.getHexString() : '#ffffff')),
            roughness: src.roughness ?? 1, metalness: src.metalness ?? 0, vertexColors: true, side: src.side})
        if (src.map) { m.map = src.map; m.alphaTest = src.alphaTest }
        m.name = key
        materials.set(src, m)
        return m
    }
    const copy = (o: any): Object3D => {
        let out: Object3D
        if (o.isMesh) {
            const g = o.geometry.clone()
            for (const name of Object.keys(g.attributes)) if (!GLTF_ATTRIBUTES.has(name)) g.deleteAttribute(name)
            out = new Mesh(g, Array.isArray(o.material) ? o.material.map(plain) : plain(o.material))
        } else out = new Object3D()
        out.name = o.name
        out.position.copy(o.position); out.quaternion.copy(o.quaternion); out.scale.copy(o.scale)
        out.userData = {...o.userData}
        for (const c of o.children) out.add(copy(c))
        return out
    }
    return copy(level)
}

function base64(bytes: Uint8Array) {
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(s)
}

;(window as any).__bake = async(url: string, params: Record<string, any>, seed: number) => {
    webgi ??= await import('@threepipe/webgi-plugins')
    plugin.provided['@threepipe/webgi-plugins'] = webgi
    plugin.trustedUrls = [new URL('./', url).href]
    viewer.scene.modelRoot.clear()
    const root = await viewer.load<IObject3D>(url, {fileExtension: 'tpgen', params, seed})
    if (!root) throw new Error('the generator did not load')
    const trianglesOf = (object: any) => {
        let n = 0
        object.traverse((o: any) => {
            if (!o.isMesh) return
            const g = o.geometry, c = g.index ? g.index.count : g.attributes.position.count
            n += (c / 3) * (o.isInstancedMesh ? o.count : 1)
        })
        return Math.round(n)
    }
    let lod: any
    root.traverse((o: any) => { if (!lod && o.isLOD) lod = o })
    const objects: any[] = lod ? lod.levels.map((l: any) => l.object) : [root]
    const box = new Box3().setFromObject(objects[0])
    const levels = []
    for (const object of objects) {
        // each level on its own, shown, at the root (a LOD shows one level at a time), as the gallery exports a level
        const level = portable(object)
        level.visible = true
        level.position.set(0, 0, 0)
        const added = viewer.scene.addObject(level as any, {addToRoot: true} as any)
        try {
            const blob = await viewer.export(added as any, {exportExt: 'glb', embedUrlImages: true, viewerConfig: false} as any)
            if (!blob) throw new Error('nothing to export')
            levels.push({glb: base64(new Uint8Array(await blob.arrayBuffer())), triangles: trianglesOf(object)})
        } finally {
            ;(added as any).removeFromParent()
            added.traverse((o: any) => o.geometry?.dispose())
        }
    }
    root.removeFromParent()
    return {levels, bounds: {min: box.min.toArray(), max: box.max.toArray()}}
}
;(window as any).__ready = true
