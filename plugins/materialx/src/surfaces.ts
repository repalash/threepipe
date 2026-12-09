import {mxTypeSize} from './MxElement'
import type {MxNode} from './MxGraph'
import {constNumber, isConst, isConstNear, mxConst, type MxExpr, type MxExprOp, MxLifter, mxOp} from './MxExpr'

/**
 * The material properties a surface maps to, named as in three.js `MeshPhysicalMaterial`. `normal` and `clearcoatNormal`
 * are world space normals (a `normalmap` operator for a tangent space map), `displacement` is the vertex offset along
 * the normal in scene units.
 */
export type MxTarget = 'color' | 'opacity' | 'roughness' | 'metalness' | 'specularIntensity' | 'specularColor' | 'ior' |
    'transmission' | 'thickness' | 'attenuationColor' | 'attenuationDistance' | 'clearcoat' | 'clearcoatRoughness' |
    'clearcoatNormal' | 'sheenColor' | 'sheenRoughness' | 'iridescence' | 'iridescenceIOR' | 'iridescenceThickness' |
    'anisotropy' | 'anisotropyRotation' | 'dispersion' | 'emissive' | 'normal' | 'ao' | 'displacement'

/** The result of mapping a surface shader (and a displacement shader) of a MaterialX material */
export interface MxSurfaceMapping {
    /** `physical` for a `PhysicalMaterial`, `unlit` for an `UnlitMaterial` (`surface_unlit`) */
    kind: 'physical' | 'unlit'
    /** The surface category, like `open_pbr_surface` */
    category: string
    targets: Partial<Record<MxTarget, MxExpr>>
    /** Blending with the alpha (an opacity below 1) */
    transparent?: boolean
    /** Alpha test cutoff (glTF MASK, UsdPreviewSurface `opacityThreshold`) */
    alphaTest?: number
    /** `surface_unlit` blending: the colour is already multiplied by the opacity */
    premultipliedAlpha?: boolean
    /** The authored inputs that have no material property */
    ignored: string[]
}

const t = (a: MxExpr, b: MxExpr) => mxTypeSize(a.type) >= mxTypeSize(b.type) ? a.type : b.type
const mul = (a: MxExpr, b: MxExpr) => mxOp('multiply', t(a, b), [a, b])
const div = (a: MxExpr, b: MxExpr) => mxOp('divide', t(a, b), [a, b])
const add = (a: MxExpr, b: MxExpr) => mxOp('add', t(a, b), [a, b])
const sub = (a: MxExpr, b: MxExpr) => mxOp('subtract', t(a, b), [a, b])
const op = (o: MxExprOp, type: string, ...args: MxExpr[]) => mxOp(o, type, args)
const f = (v: number) => mxConst('float', v)
const extract = (a: MxExpr, i: number) => mxTypeSize(a.type) <= 1 ? a : mxOp('extract', 'float', [a], i)

/** True when the expression is not a constant equal to `value` (a weight that is used) */
const isMeaningful = (e: MxExpr | undefined, value = 0) => !!e && !isConstNear(e, value)

type Inputs = Record<string, MxExpr>

function lift(lifter: MxLifter, node: MxNode): {inputs: Inputs, authored: string[]} {
    const inputs: Inputs = {}
    for (const n of node.inputNames) inputs[n] = lifter.input(node, n)
    return {inputs, authored: node.authoredInputNames}
}

const mapped = (...names: string[]) => new Set(names)
const standardSurfaceInputs = mapped('base', 'base_color', 'specular_roughness', 'metalness', 'specular', 'specular_color',
    'specular_anisotropy', 'specular_rotation', 'transmission', 'transmission_color', 'transmission_depth', 'thin_film_thickness',
    'thin_film_IOR', 'sheen', 'sheen_color', 'sheen_roughness', 'coat', 'coat_color', 'coat_roughness', 'coat_normal', 'normal',
    'opacity', 'specular_IOR', 'emission', 'emission_color', 'tangent')
const gltfPbrInputs = mapped('base_color', 'occlusion', 'roughness', 'metallic', 'normal', 'transmission', 'specular',
    'specular_color', 'ior', 'alpha', 'alpha_mode', 'alpha_cutoff', 'iridescence', 'iridescence_ior', 'iridescence_thickness',
    'sheen_color', 'sheen_roughness', 'clearcoat', 'clearcoat_roughness', 'clearcoat_normal', 'emissive', 'emissive_strength',
    'attenuation_distance', 'attenuation_color', 'thickness', 'dispersion', 'anisotropy_strength', 'anisotropy_rotation', 'tangent')
const openPbrInputs = mapped('base_weight', 'base_color', 'specular_weight', 'specular_color', 'specular_roughness',
    'base_metalness', 'specular_roughness_anisotropy', 'specular_ior', 'coat_weight', 'coat_ior', 'coat_color', 'coat_roughness',
    'geometry_coat_normal', 'fuzz_weight', 'fuzz_color', 'fuzz_roughness', 'transmission_weight', 'transmission_color',
    'transmission_depth', 'transmission_dispersion_scale', 'transmission_dispersion_abbe_number', 'geometry_normal',
    'geometry_opacity', 'geometry_thin_walled', 'thin_film_weight', 'thin_film_thickness', 'thin_film_ior', 'emission_color',
    'emission_luminance', 'geometry_tangent')
const usdPreviewSurfaceInputs = mapped('diffuseColor', 'emissiveColor', 'useSpecularWorkflow', 'specularColor', 'metallic',
    'roughness', 'clearcoat', 'clearcoatRoughness', 'opacity', 'opacityMode', 'opacityThreshold', 'ior', 'normal', 'occlusion', 'displacement')
const unlitInputs = mapped('emission', 'emission_color', 'transmission', 'transmission_color', 'opacity')

function ignoredInputs(authored: string[], known: Set<string>): string[] {
    return authored.filter(n => !known.has(n))
}

/** Normal inputs: the default world normal (an `Nworld` geomprop) is no normal at all */
function normalTarget(e: MxExpr | undefined): MxExpr | undefined {
    if (!e || (e.op === 'geom' && e.geomprop.attrs.geomprop === 'normal')) return undefined
    return e
}

/**
 * Anisotropy, as three.js: a strength and a rotation (radians).
 */
function setAnisotropy(targets: MxSurfaceMapping['targets'], strength: MxExpr | undefined, rotation: MxExpr | undefined) {
    if (!isMeaningful(strength)) return
    targets.anisotropy = strength
    if (isMeaningful(rotation)) targets.anisotropyRotation = rotation
}

// The mappings below are ported from three.js r187, examples/jsm/loaders/materialx/MaterialXSurfaceMappings.js (MIT),
// from TSL nodes on a MeshPhysicalNodeMaterial to the properties of a MeshPhysicalMaterial.

function mapStandardSurface(i: Inputs, authored: string[]): MxSurfaceMapping {
    const tg: MxSurfaceMapping['targets'] = {}
    const res: MxSurfaceMapping = {kind: 'physical', category: 'standard_surface', targets: tg, ignored: ignoredInputs(authored, standardSurfaceInputs)}
    const coat = isMeaningful(i.coat)
    const sheen = isMeaningful(i.sheen)
    const transmission = isMeaningful(i.transmission)
    const thinFilm = isMeaningful(i.thin_film_thickness)

    let color = mul(i.base, i.base_color)
    if (coat) color = mul(color, i.coat_color)
    // suppress the diffuse tint as transmission ramps up
    if (transmission) color = op('mix', 'color3', color, i.transmission_color, i.transmission)
    tg.color = color
    tg.roughness = i.specular_roughness
    if (isMeaningful(i.specular_color, 1)) tg.specularColor = i.specular_color
    const opacity = extract(i.opacity, 0)
    if (isMeaningful(opacity, 1)) {
        tg.opacity = opacity
        res.transparent = true
    }
    if (isMeaningful(i.metalness)) tg.metalness = i.metalness
    if (isMeaningful(i.specular, 1)) tg.specularIntensity = i.specular
    if (isMeaningful(i.specular_IOR, 1.5)) tg.ior = i.specular_IOR
    // standard_surface rotates the tangent by specular_rotation * 360 degrees (bxdf/standard_surface.mtlx)
    setAnisotropy(tg, i.specular_anisotropy, i.specular_rotation && mul(i.specular_rotation, f(2 * Math.PI)))
    if (transmission) {
        tg.transmission = i.transmission
        tg.attenuationColor = i.transmission_color
        // keep transmissive materials volumetric when transmission_depth is 0 or not set
        tg.thickness = isMeaningful(i.transmission_depth) ? i.transmission_depth : f(1)
        if (isMeaningful(i.transmission_depth)) tg.attenuationDistance = i.transmission_depth
    }
    if (thinFilm) {
        tg.iridescence = f(1)
        tg.iridescenceThickness = i.thin_film_thickness // nanometers, as three.js
        tg.iridescenceIOR = op('clamp', 'float', i.thin_film_IOR, f(1), f(2.333))
    }
    if (sheen) {
        tg.sheenColor = mul(i.sheen, i.sheen_color)
        tg.sheenRoughness = i.sheen_roughness
    }
    if (coat) {
        tg.clearcoat = i.coat
        tg.clearcoatRoughness = i.coat_roughness
        const cn = normalTarget(i.coat_normal)
        if (cn) tg.clearcoatNormal = cn
    }
    const n = normalTarget(i.normal)
    if (n) tg.normal = n
    if (isMeaningful(i.emission)) tg.emissive = mul(i.emission, i.emission_color)
    return res
}

function mapGltfPbr(i: Inputs, authored: string[]): MxSurfaceMapping {
    const tg: MxSurfaceMapping['targets'] = {}
    const res: MxSurfaceMapping = {kind: 'physical', category: 'gltf_pbr', targets: tg, ignored: ignoredInputs(authored, gltfPbrInputs)}
    // alpha_mode: 0 OPAQUE, 1 MASK, 2 BLEND; a connected alpha_mode is BLEND
    const alphaModeValue = constNumber(i.alpha_mode)
    const alphaMode = alphaModeValue === undefined ? 2 : Math.round(alphaModeValue)
    const opacity = alphaMode === 0 ? f(1) : i.alpha
    const transmission = isMeaningful(i.transmission)
    tg.color = i.base_color
    tg.roughness = i.roughness
    tg.metalness = i.metallic
    if (isMeaningful(i.specular_color, 1)) tg.specularColor = i.specular_color
    if (isMeaningful(i.attenuation_color, 1)) {
        tg.attenuationColor = i.attenuation_color
        // a tint without a distance gets a finite distance, so the absorption is visible
        tg.attenuationDistance = authored.includes('attenuation_distance') ? i.attenuation_distance : f(1)
    } else if (authored.includes('attenuation_distance')) tg.attenuationDistance = i.attenuation_distance
    if (isMeaningful(i.occlusion, 1)) tg.ao = i.occlusion
    if (isMeaningful(i.specular, 1)) tg.specularIntensity = i.specular
    if (isMeaningful(i.ior, 1.5)) tg.ior = i.ior
    if (isMeaningful(opacity, 1)) {
        tg.opacity = opacity
        if (alphaMode === 2) res.transparent = true
    }
    if (alphaMode === 1) res.alphaTest = constNumber(i.alpha_cutoff) ?? 0.5
    if (transmission) tg.transmission = i.transmission
    if (isMeaningful(i.clearcoat)) {
        tg.clearcoat = i.clearcoat
        tg.clearcoatRoughness = i.clearcoat_roughness
        const cn = normalTarget(i.clearcoat_normal)
        if (cn) tg.clearcoatNormal = cn
    }
    if (isMeaningful(i.sheen_color) || isMeaningful(i.sheen_roughness)) {
        tg.sheenColor = i.sheen_color
        tg.sheenRoughness = i.sheen_roughness
    }
    if (isMeaningful(i.iridescence)) {
        tg.iridescence = i.iridescence
        tg.iridescenceIOR = i.iridescence_ior
        tg.iridescenceThickness = i.iridescence_thickness
    }
    if (isMeaningful(i.thickness)) tg.thickness = i.thickness
    else if (transmission) tg.thickness = f(1)
    if (isMeaningful(i.dispersion)) tg.dispersion = i.dispersion
    setAnisotropy(tg, i.anisotropy_strength, i.anisotropy_rotation)
    const n = normalTarget(i.normal)
    if (n) tg.normal = n
    if (isMeaningful(i.emissive)) tg.emissive = mul(i.emissive, i.emissive_strength)
    return res
}

function mapOpenPbr(i: Inputs, authored: string[]): MxSurfaceMapping {
    const tg: MxSurfaceMapping['targets'] = {}
    const res: MxSurfaceMapping = {kind: 'physical', category: 'open_pbr_surface', targets: tg, ignored: ignoredInputs(authored, openPbrInputs)}
    const transmission = isMeaningful(i.transmission_weight)
    tg.color = mul(i.base_weight, i.base_color)
    tg.roughness = i.specular_roughness
    if (isMeaningful(i.specular_color, 1)) tg.specularColor = i.specular_color
    if (isMeaningful(i.base_metalness)) tg.metalness = i.base_metalness
    if (isMeaningful(i.specular_weight, 1)) tg.specularIntensity = i.specular_weight
    if (isMeaningful(i.specular_ior, 1.5)) tg.ior = i.specular_ior
    setAnisotropy(tg, i.specular_roughness_anisotropy, undefined)
    if (isMeaningful(i.coat_weight)) {
        // the coat weight times the coat's Fresnel reflectance at normal incidence relative to the fixed F0 of 0.04 of
        // the three.js clearcoat
        const f0 = div(sub(i.coat_ior, f(1)), add(i.coat_ior, f(1)))
        tg.clearcoat = op('clamp', 'float', mul(i.coat_weight, div(mul(f0, f0), f(0.04))), f(0), f(1))
        tg.clearcoatRoughness = i.coat_roughness
        const cn = normalTarget(i.geometry_coat_normal)
        if (cn) tg.clearcoatNormal = cn
        if (isMeaningful(i.coat_color, 1)) tg.color = mul(tg.color, i.coat_color)
    }
    if (isMeaningful(i.fuzz_weight)) {
        tg.sheenColor = mul(i.fuzz_weight, i.fuzz_color)
        tg.sheenRoughness = op('power', 'float', i.fuzz_roughness, f(1.5))
    }
    if (transmission) {
        tg.transmission = i.transmission_weight
        tg.attenuationColor = i.transmission_color
        const thin = constNumber(i.geometry_thin_walled)
        if (isMeaningful(i.transmission_depth)) {
            tg.thickness = thin ? f(0) : i.transmission_depth
            tg.attenuationDistance = i.transmission_depth
        } else tg.thickness = thin ? f(0) : f(1)
        if (isMeaningful(i.transmission_dispersion_scale)) {
            tg.dispersion = div(mul(i.transmission_dispersion_scale, f(20)), i.transmission_dispersion_abbe_number)
        }
    }
    if (isMeaningful(i.geometry_opacity, 1)) {
        tg.opacity = i.geometry_opacity
        res.transparent = true
    }
    const n = normalTarget(i.geometry_normal)
    if (n) tg.normal = n
    if (isMeaningful(i.thin_film_weight)) {
        tg.iridescence = i.thin_film_weight
        tg.iridescenceThickness = mul(i.thin_film_thickness, f(1000)) // micrometers to nanometers
        tg.iridescenceIOR = i.thin_film_ior
    }
    // as the implementation of open_pbr_surface (bxdf/open_pbr_surface.mtlx): emission_color * emission_luminance
    if (isMeaningful(i.emission_luminance)) tg.emissive = mul(i.emission_color, i.emission_luminance)
    return res
}

/**
 * UsdPreviewSurface (https://openusd.org/release/spec_usdpreviewsurface.html), new here: metallic or specular workflow,
 * clearcoat, opacity with `opacityThreshold` as alpha test, a tangent space normal in [-1, 1], occlusion and displacement.
 */
function mapUsdPreviewSurface(i: Inputs, authored: string[]): MxSurfaceMapping {
    const tg: MxSurfaceMapping['targets'] = {}
    const res: MxSurfaceMapping = {kind: 'physical', category: 'UsdPreviewSurface', targets: tg, ignored: ignoredInputs(authored, usdPreviewSurfaceInputs)}
    tg.color = i.diffuseColor
    tg.roughness = i.roughness
    const specularWorkflow = constNumber(i.useSpecularWorkflow) === 1
    if (specularWorkflow) {
        // the implementation (bxdf/usd_preview_surface.mtlx): F0 = specularColor, F90 = 1 (generalized_schlick_bsdf).
        // three.js: F0 = ((ior - 1) / (ior + 1))^2 * specularColor * specularIntensity, F90 = specularIntensity. The ior
        // of this workflow is only the refraction of the transmission (opacity here, an alpha), so three.js keeps 1.5:
        // F0 = 0.04 * specularColor, and the colour is divided by 0.04.
        tg.metalness = f(0)
        tg.specularColor = mul(i.specularColor, f(25))
    } else {
        if (isMeaningful(i.metallic)) tg.metalness = i.metallic
        if (isMeaningful(i.ior, 1.5)) tg.ior = i.ior // F0 of the dielectric: ((ior - 1) / (ior + 1))^2, as three.js
    }
    if (isMeaningful(i.clearcoat)) {
        tg.clearcoat = i.clearcoat
        tg.clearcoatRoughness = i.clearcoatRoughness
    }
    const threshold = constNumber(i.opacityThreshold) ?? 0
    if (isMeaningful(i.opacity, 1)) {
        tg.opacity = i.opacity
        if (threshold > 0) res.alphaTest = threshold
        else res.transparent = true
    }
    // a constant (0, 0, z) is normalize(z N): the surface normal only for z > 0 (-N below 0)
    const z = constNumber(extract(i.normal, 2))
    if (!(isConst(i.normal) && isConstNear(extract(i.normal, 0), 0) && isConstNear(extract(i.normal, 1), 0) && z !== undefined && z > 0)) {
        // the UsdPreviewSurface implementation: normalmap(normal * 0.5 + 0.5)
        tg.normal = mxOp('normalmap', 'vector3', [add(mul(i.normal, f(0.5)), f(0.5)), f(1)])
    }
    if (isMeaningful(i.occlusion, 1)) tg.ao = i.occlusion
    if (isMeaningful(i.displacement)) tg.displacement = i.displacement
    if (isMeaningful(i.emissiveColor)) tg.emissive = i.emissiveColor
    return res
}

/**
 * surface_unlit: color = emission * emission_color * opacity, blended with (One, OneMinusSrcAlpha) when the opacity is
 * below 1. A coloured transmission becomes grey (one alpha): only its luminance is used, as in three.js r187.
 */
function mapSurfaceUnlit(i: Inputs, authored: string[]): MxSurfaceMapping {
    const tg: MxSurfaceMapping['targets'] = {}
    const res: MxSurfaceMapping = {kind: 'unlit', category: 'surface_unlit', targets: tg, ignored: ignoredInputs(authored, unlitInputs)}
    tg.color = mul(mul(i.emission_color, i.emission), i.opacity)
    if (isMeaningful(i.opacity, 1) || isMeaningful(i.transmission)) {
        const transparency = op('mix', 'color3', mxConst('color3', 1), mul(i.transmission_color, i.transmission), i.opacity)
        tg.opacity = sub(f(1), op('dot', 'float', transparency, mxConst('color3', 1 / 3)))
        res.transparent = true
        res.premultipliedAlpha = true
    }
    return res
}

const surfaceMappers: Record<string, (i: Inputs, authored: string[]) => MxSurfaceMapping> = {
    standard_surface: mapStandardSurface,
    gltf_pbr: mapGltfPbr,
    open_pbr_surface: mapOpenPbr,
    UsdPreviewSurface: mapUsdPreviewSurface,
    surface_unlit: mapSurfaceUnlit,
}

/** The surface shader categories that are mapped */
export const mxSupportedSurfaces = Object.keys(surfaceMappers)

/**
 * Maps a surface shader node (and a displacement shader node) to material targets.
 * @returns undefined for a surface category that is not supported
 */
export function mapSurface(lifter: MxLifter, surface: MxNode, displacement?: MxNode): MxSurfaceMapping | undefined {
    const mapper = surfaceMappers[surface.category]
    if (!mapper) return undefined
    const {inputs, authored} = lift(lifter, surface)
    const res = mapper(inputs, authored)
    // an ignored input at its default value changes nothing (Poly Haven documents author every input)
    res.ignored = res.ignored.filter(n => {
        const decl = surface.nodedef && lifter.graph.doc.getNodedefInput(surface.nodedef, n)
        if (!decl) return true
        const a = inputs[n], b = lifter.source(lifter.graph.defaultSource(decl))
        return !(isConst(a) && isConst(b) && a.v.length === b.v.length && a.v.every((x, k) => Math.abs(x - b.v[k]) < 1e-6))
    })
    if (displacement && displacement.category === 'displacement') {
        const d = lifter.input(displacement, 'displacement')
        const scale = lifter.input(displacement, 'scale')
        if (d.type === 'vector3') {
            // vector displacement (tangent space) has no material property; its normal component is used
            res.targets.displacement = mul(extract(d, 2), scale)
            lifter.graph.doc.warn('vector displacement is applied along the normal only', displacement.element)
        } else if (isMeaningful(d)) res.targets.displacement = mul(d, scale)
    }
    return res
}
