import {type AssetManager, type GLTFWriter2, type IMaterial, isNonRelativeUrl, ThreeSerialization, type ThreeViewer} from 'threepipe'

/**
 * A glTF material extension that saves one object of `material.userData` (the settings of a material extension) as it is.
 * Textures in it are saved with their pixels, or with only their URL when they were loaded from one.
 * @param name - name of the glTF extension
 * @param key - key of the object in `material.userData`
 * @param add - adds the object with its default values to a material (or to the parameters of one that is being loaded)
 * @param enabledKey - key of the flag in the object. A material without it is not saved.
 */
export function createUserDataGLTFExtension(name: string, key: string, add: (material: Pick<IMaterial, 'userData'>) => unknown, enabledKey?: string) {
    return {
        name,
        import: (parser, viewer?: ThreeViewer) => ({
            name,
            async extendMaterialParams(materialIndex: number, materialParams: any) {
                const extension = parser.json.materials[materialIndex].extensions?.[name]
                if (!extension) return
                const {resources, ...data} = extension
                const loaded = resources ? await viewer?.loadConfigResources(resources) : undefined
                if (!materialParams.userData) materialParams.userData = {}
                add(materialParams)
                ThreeSerialization.Deserialize(data, materialParams.userData[key], loaded)
            },
        }),
        export: (w: GLTFWriter2) => ({
            writeMaterial: (material: any, materialDef: any) => {
                const data = material.userData?.[key]
                if (!data || enabledKey && !data[enabledKey]) return
                const resources = {images: {}, textures: {}}, saved: any = {}
                for (const [k, value] of Object.entries<any>(data)) {
                    if (value === undefined) continue
                    // a texture from a URL is saved without its image, which is loaded again: that needs the resources
                    const url = value?.isTexture && value.userData.rootPath
                    saved[k] = ThreeSerialization.Serialize(value, url && isNonRelativeUrl(url) ? resources : undefined)
                }
                if (Object.keys(resources.textures).length) saved.resources = resources
                if (!materialDef.extensions) materialDef.extensions = {}
                materialDef.extensions[name] = saved
                w.extensionsUsed[name] = true
            },
        }),
        textures: undefined,
    } satisfies AssetManager['gltfExtensions'][number]
}
