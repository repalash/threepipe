import {type AssetManager, type GLTFWriter2, type IMaterial, isNonRelativeUrl, type ITexture, ThreeSerialization, type ThreeViewer, UnsignedByteType} from 'threepipe'

export interface UserDataExtensionOptions {
    /** Key of the flag in the object. A material without it is not saved */
    enabledKey?: string
    /** Its textures, for programs that go over the file: `{detailMap: 'RGBA'}` */
    textures?: Record<string, string>
    /** What to leave out of the file, as it can be made again */
    skip?: (data: any) => string[]
    /** Makes again what was left out, after loading */
    restore?: (data: any) => void
}

/**
 * A glTF material extension that saves one object of `material.userData` (the settings of a material extension) as it is.
 * Textures in it are images of the file. Those that were loaded from a URL are saved with only that, and those with other
 * numbers than bytes with their data.
 * @param name - name of the glTF extension
 * @param key - key of the object in `material.userData`
 * @param add - adds the object with its default values to a material (or to the parameters of one that is being loaded)
 */
export function createUserDataGLTFExtension(name: string, key: string, add: (material: Pick<IMaterial, 'userData'>) => unknown, {enabledKey, textures, skip, restore}: UserDataExtensionOptions = {}) {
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
                const target = materialParams.userData[key]
                await Promise.all(Object.entries<any>(data).filter(e => e[1]?.index !== undefined).map(async([k, {colorSpace, ...def}]) => {
                    delete data[k]
                    await parser.assignTexture(target, k, def, colorSpace)
                }))
                ThreeSerialization.Deserialize(data, target, loaded)
                restore?.(target)
            },
        }),
        export: (w: GLTFWriter2) => ({
            writeMaterial: (material: any, materialDef: any) => {
                const data = material.userData?.[key]
                if (!data || enabledKey && !data[enabledKey]) return
                const resources = {images: {}, textures: {}}, saved: any = {}, left = skip?.(data) ?? []
                for (const [k, value] of Object.entries<any>(data)) {
                    if (value === undefined || left.includes(k)) continue
                    const texture = value?.isTexture ? value as ITexture : undefined, url = texture?.userData.rootPath
                    if (texture && !(url && isNonRelativeUrl(url)) && texture.type === UnsignedByteType && w.checkEmptyMap(texture)) {
                        const def: any = {index: w.processTexture(texture as any)}
                        w.applyTextureTransform(def, texture as any)
                        if (texture.colorSpace) def.colorSpace = texture.colorSpace
                        saved[k] = def
                        continue
                    }
                    // a texture from a URL is saved without its image, which is loaded again: that needs the resources
                    saved[k] = ThreeSerialization.Serialize(value, url && isNonRelativeUrl(url) ? resources : undefined)
                }
                if (Object.keys(resources.textures).length) saved.resources = resources
                if (!materialDef.extensions) materialDef.extensions = {}
                materialDef.extensions[name] = saved
                w.extensionsUsed[name] = true
            },
        }),
        textures,
    } satisfies AssetManager['gltfExtensions'][number]
}
