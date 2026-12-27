import {MeshStandardMaterial2, PhysicalMaterial} from '../core'
import {Object3D, Texture} from 'three'

// todo needs testing with some more files maybe
export function legacySeparateMapSamplerUVFix(config: any, objs: Object3D[]) {
    const version = (config.version ? config.version as string : '0.0.0').split('.').map(v => parseInt(v))
    // separate texture map sampler properties added for materials in this version.
    if (!(config.type === 'ViewerApp' && version[0] === 0 && (version[1] < 7 || version[1] === 7 && version[2].toString()[0] < '6'))) {
        return
    }
    const materials = new Set<any>()
    objs.forEach(o1 => o1.traverse((o: any) => {
        if (o.material) materials.add(o.material)
    }))
    materials.forEach(material => {
        const map = material.map as Texture
        if (!map) return
        const repeat = map.repeat
        const offset = map.offset
        const center = map.center
        const rotation = map.rotation
        const others: ((keyof MeshStandardMaterial2) | (keyof PhysicalMaterial))[] = ['alphaMap', 'aoMap', 'bumpMap', 'displacementMap', 'emissiveMap', 'lightMap', 'metalnessMap', 'normalMap', 'roughnessMap', 'transmissionMap']
        others.forEach(k => {
            const m = material[k] as Texture
            if (m) {
                m.repeat.copy(repeat)
                m.offset.copy(offset)
                m.center.copy(center)
                m.rotation = rotation
                m.needsUpdate = true
            }
        })
        material.needsUpdate = true
    })
}

/**
 * Whether it is a viewer config without a `type`: a scene saved as `.vjson` by an early webgi editor, or the settings of
 * several plugins exported with its `exportPluginPresets`. Every other config has a type.
 */
export function isUntypedViewerConfig(json: any): boolean {
    return !!json && typeof json === 'object' && !json.type && !json.assetType && !json.isObject3D && Array.isArray(json.plugins)
}

/** What a config without a type is: a scene of the webgi editor, with the first version of the metadata. */
export const untypedViewerConfigDefaults = {
    type: 'ViewerApp' as const,
    version: '0.0.0', // the first ones have no version
    metadata: {generator: 'WebGiViewerApp', version: 1},
}
