/**
 * The document's material library: named materials that objects share through their mesh's material slots
 * (Blender's material datablocks). See issues/open/modelling-tools/material-library.md.
 *
 * A library entry is a {@link MaterialSpec}: plain JSON of every property the `material` command (and `decal`,
 * `groove`) sets, with textures by UUID. The library lives in the document data slot {@link MATERIALS_DATA_KEY},
 * so it is recorded for undo and saved in the glTF topology extension like any other document data; the live
 * `PhysicalMaterial` of each entry is derived from its spec and never edited behind its back.
 */
import {Color, PhysicalMaterial, Texture} from 'threepipe'

/** The document data key of the library: `{[name]: MaterialSpec}`. */
export const MATERIALS_DATA_KEY = 'materials'

export interface MaterialSpec {
    color: [number, number, number]
    metalness: number
    roughness: number
    opacity: number
    transparent: boolean
    depthWrite: boolean
    flatShading: boolean
    wireframe: boolean
    transmission: number
    ior: number
    thickness: number
    emissive: [number, number, number]
    emissiveIntensity: number
    clearcoat: number
    clearcoatRoughness: number
    sheen: number
    sheenColor: [number, number, number]
    sheenRoughness: number
    /** The base colour texture (a decal print) by UUID, or null. */
    map: string | null
    /** The normal map (a relief, an embossed print) by UUID and its scale, or null. */
    normalMap: {uuid: string, scale: [number, number]} | null
}

export type MaterialLibrary = Record<string, MaterialSpec>

/**
 * Textures that specs name, by UUID. A spec holds only the UUID: specs are compared and saved as JSON, which a
 * texture cannot be. A texture is registered when a spec is taken from a material that carries it.
 */
export const libraryTextures = new Map<string, Texture>()

/** The look of a new object: the document's default grey (or the colour given), slightly metallic. */
export function defaultSpec(color = '#b7bcc4'): MaterialSpec {
    return specOf(new PhysicalMaterial({color: new Color(color), roughness: 0.55, metalness: 0.1}))
}

/** A material's properties as a spec, registering its textures. */
export function specOf(mat: PhysicalMaterial): MaterialSpec {
    const map = mat.map as Texture | null | undefined
    const nm = mat.normalMap as Texture | null | undefined
    if (map) libraryTextures.set(map.uuid, map)
    if (nm) libraryTextures.set(nm.uuid, nm)
    return {
        color: mat.color.toArray() as [number, number, number],
        metalness: mat.metalness,
        roughness: mat.roughness,
        opacity: mat.opacity,
        transparent: mat.transparent,
        depthWrite: mat.depthWrite,
        flatShading: !!mat.flatShading,
        wireframe: !!mat.wireframe,
        transmission: mat.transmission ?? 0,
        ior: mat.ior ?? 1.5,
        thickness: mat.thickness ?? 0,
        emissive: (mat.emissive?.toArray() ?? [0, 0, 0]) as [number, number, number],
        emissiveIntensity: mat.emissiveIntensity ?? 1,
        clearcoat: mat.clearcoat ?? 0,
        clearcoatRoughness: mat.clearcoatRoughness ?? 0,
        sheen: mat.sheen ?? 0,
        sheenColor: (mat.sheenColor?.toArray() ?? [0, 0, 0]) as [number, number, number],
        sheenRoughness: mat.sheenRoughness ?? 1,
        map: map ? map.uuid : null,
        normalMap: nm ? {uuid: nm.uuid, scale: [mat.normalScale.x, mat.normalScale.y]} : null,
    }
}

/** Write a spec onto a material; asks for a new program only when a shader feature turns on or off. */
export function applySpec(mat: PhysicalMaterial, spec: MaterialSpec): void {
    const features = (m: PhysicalMaterial) => [m.transmission > 0, m.clearcoat > 0, m.sheen > 0, !!m.map, !!m.normalMap,
        !!m.flatShading, !!m.wireframe, m.transparent].join()
    const before = features(mat)
    mat.color.fromArray(spec.color)
    mat.metalness = spec.metalness
    mat.roughness = spec.roughness
    mat.opacity = spec.opacity
    mat.transparent = spec.transparent
    mat.depthWrite = spec.depthWrite
    mat.flatShading = spec.flatShading
    mat.wireframe = spec.wireframe
    mat.transmission = spec.transmission
    mat.ior = spec.ior
    mat.thickness = spec.thickness
    mat.emissive.fromArray(spec.emissive)
    mat.emissiveIntensity = spec.emissiveIntensity
    mat.clearcoat = spec.clearcoat
    mat.clearcoatRoughness = spec.clearcoatRoughness
    mat.sheen = spec.sheen
    mat.sheenColor.fromArray(spec.sheenColor)
    mat.sheenRoughness = spec.sheenRoughness
    mat.map = (spec.map ? libraryTextures.get(spec.map) ?? null : null) as never
    mat.normalMap = (spec.normalMap ? libraryTextures.get(spec.normalMap.uuid) ?? null : null) as never
    if (spec.normalMap) mat.normalScale.set(spec.normalMap.scale[0], spec.normalMap.scale[1])
    if (features(mat) !== before) mat.needsUpdate = true
    mat.setDirty?.()
}

/** Equality of two specs: the same JSON (every field is written in one order by {@link specOf} and the command). */
export function sameSpec(a: MaterialSpec, b: MaterialSpec): boolean {
    return JSON.stringify(a) === JSON.stringify(b)
}

/** `base`, or Blender's `base.001`, `base.002`, ... - the first free one. */
export function uniqueMaterialName(library: MaterialLibrary, base: string): string {
    const root = base.replace(/\.\d{3}$/, '') || 'material'
    if (!(root in library)) return root
    for (let i = 1; ; i++) {
        const name = `${root}.${String(i).padStart(3, '0')}`
        if (!(name in library)) return name
    }
}

/** Let `uuid` (a texture a spec names) stand for `texture`, unless that UUID already has one. */
export function libraryTextureAlias(uuid: string, texture: Texture): void {
    if (!libraryTextures.has(uuid)) libraryTextures.set(uuid, texture)
}
