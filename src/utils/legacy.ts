import {MeshStandardMaterial2, PhysicalMaterial} from '../core'
import {EulerOrder, Object3D, Texture} from 'three'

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

/**
 * three.js r184 (#33077) turns the environment and the background as an object with the same rotation. Before, the
 * angles were applied in the reverse order, which is another orientation for a rotation about more than one axis.
 * Viewer configs have the new meaning from this `metadata.version`, material JSONs and glTF files from three.js revision 184
 * (`metadata.threeRevision`, the revision of the GLTFExporter).
 */
const envRotationConfigVersion = 4

/** Whether a saved viewer config has environment rotations from before three.js r184. One without a version was not saved by a viewer. */
export function isLegacyEnvRotationConfig(config: any): boolean {
    const version = config?.metadata?.version ?? (config?.version ? 0 : undefined) // the first ones have only the version of the viewer
    return version !== undefined && version < envRotationConfigVersion
}

/**
 * Whether a material JSON has an `envMapRotation` from before three.js r184. Its `metadata.version` does not tell: three.js
 * writes 4.7 from r177 on. threepipe writes `metadata.threeRevision` since r187, a JSON without it is from before.
 */
export function isLegacyEnvRotationMaterial(json: any): boolean {
    return json?.metadata?.version !== undefined && !(json.metadata.threeRevision >= 184)
}

/** The same for the materials of a glTF file (parsed json): by the three.js revision that wrote it, else by its viewer config. */
export function isLegacyEnvRotationGLTF(json: any): boolean {
    const exporter = /^THREE\.GLTFExporter(?: r(\d+))?/.exec(json?.asset?.generator ?? '')
    if (exporter) return Number(exporter[1] ?? 0) < 184 // older exporters write no revision
    const scene = json?.scenes?.find((s: any) => s?.extensions?.WEBGI_viewer)
    return isLegacyEnvRotationConfig(scene?.extensions.WEBGI_viewer)
}

/**
 * The order that gives a rotation saved before three.js r184 the orientation it had then: the reverse one, which matters
 * only with more than one axis. A `ZYX` stays: it is from webgi, which keeps the old orientation this way itself.
 */
export function legacyEnvRotationOrder(x = 0, y = 0, z = 0, order: EulerOrder = 'XYZ'): EulerOrder {
    if (order === 'ZYX' || [x, y, z].filter(Boolean).length < 2) return order
    return order.split('').reverse().join('') as EulerOrder
}
