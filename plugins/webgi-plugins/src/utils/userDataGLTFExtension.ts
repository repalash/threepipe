import {type AssetManager, type GLTFWriter2, type IMaterial, ThreeSerialization} from 'threepipe'
import type {GLTFParser} from 'three/examples/jsm/loaders/GLTFLoader.js'

/**
 * A glTF material extension that saves one object of `material.userData` (the settings of a material extension) as it is.
 * @param name - name of the glTF extension
 * @param key - key of the object in `material.userData`
 * @param enabledKey - key of the flag in the object. A material without it is not saved.
 * @param add - adds the object with its default values to a material (or to the parameters of one that is being loaded)
 */
export function createUserDataGLTFExtension(name: string, key: string, enabledKey: string, add: (material: Pick<IMaterial, 'userData'>) => boolean) {
    return {
        name,
        import: (parser: GLTFParser) => ({
            name,
            async extendMaterialParams(materialIndex: number, materialParams: any) {
                const extension = parser.json.materials[materialIndex].extensions?.[name]
                if (!extension) return
                if (!materialParams.userData) materialParams.userData = {}
                add(materialParams)
                ThreeSerialization.Deserialize(extension, materialParams.userData[key])
            },
        }),
        export: (w: GLTFWriter2) => ({
            writeMaterial: (material: any, materialDef: any) => {
                const data = material.userData?.[key]
                if (!data?.[enabledKey]) return
                if (!materialDef.extensions) materialDef.extensions = {}
                materialDef.extensions[name] = ThreeSerialization.Serialize(data)
                w.extensionsUsed[name] = true
            },
        }),
        textures: undefined,
    } satisfies AssetManager['gltfExtensions'][number]
}
