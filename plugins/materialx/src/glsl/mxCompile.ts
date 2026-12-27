import type {ITexture} from 'threepipe'
import {MxDocument} from '../MxDocument'
import {MxGraph, type MxNode} from '../MxGraph'
import {MxLifter} from '../MxExpr'
import {mapSurface, type MxSurfaceMapping, type MxTarget} from '../surfaces'
import {type MxMaterialPlan, planMaterial} from '../MxBinder'
import {MxGlslGenerator, type MxGlslProgram, type MxGlslSampler} from './MxGlslGenerator'

/**
 * What a material made from a MaterialX document keeps in `userData._materialX` when some of its targets are generated
 * GLSL (procedural graphs). Saved with the material in JSON (the textures as textures), not in glTF (`_` keys).
 */
export interface MxMaterialUserData extends MxMaterialFlags {
    /** The MaterialX document */
    document: string
    /** The name of the material in the document (a `surfacematerial`) */
    material: string
    /** The url of the document, for messages */
    url?: string
    /** The textures of the samplers of the generated code, by {@link mxSamplerKey} */
    textures: Record<string, ITexture | null | undefined>
    /**
     * Targets generated though they are a map: a greyscale read of a texture whose pixels the loader could not read
     * (see `MaterialXLoader.GreyRGBA`), a dropped clamp of a float texture (see `MxMapBinding.unit`)
     */
    generate?: MxTarget[]
}

/**
 * Flags in the `userData._materialX` of a material from MaterialX, read by the material extension: changes to the
 * three.js chunks for MaterialX behaviour. A material with no generated targets has only these.
 */
export interface MxMaterialFlags {
    /**
     * `normalMap` and `clearcoatNormalMap` read a sample of (0, 0, 0) as the flat normal, as `mx_normalmap` in
     * MaterialX does (three.js decodes it as (-1, -1, -1)). Set by the loader on a material with one of these maps.
     */
    flatZeroNormals?: boolean
    /**
     * `map` gives the colour only (`.rgb`), as `mx_image_color3` in MaterialX does; three.js also multiplies the
     * opacity by its alpha. Set by the loader on a material with a colour map.
     */
    colorMapRGB?: boolean
    /**
     * Reads texture coordinates (maps, or generated code): they are flipped in V on a geometry whose uv origin is the
     * top left (glTF, see `IGeometryUserData.uvOrigin`), as MaterialX reads them from the bottom left (MaterialXView
     * flips the uvs of glTF meshes). Set by the loader on a material with a map or generated code.
     */
    texcoords?: boolean
    /**
     * The tangent frame of `normalMap` and `clearcoatNormalMap` comes from uv0, as in MaterialX (MaterialXView makes the
     * tangents of a mesh from its uv0), not from the uvs the map is read with: three.js derives it from the map's
     * transformed uvs on a geometry without a tangent attribute, so a rotated or mirrored map, or one on another uv
     * set, turns the normal. Set by the loader on a material with such a map.
     */
    normalFrameUv0?: boolean
}

/** A material compiled from a document: its plan and the GLSL of its generated targets */
export interface MxCompiledMaterial {
    mapping: MxSurfaceMapping
    plan: MxMaterialPlan
    program?: MxGlslProgram
    /** A hash of the generated code, for the program cache key of three.js */
    key: string
    doc: MxDocument
}

/** The key of a texture of a sampler: its file and its sampler settings */
export function mxSamplerKey(s: Pick<MxGlslSampler, 'file' | 'colorspace' | 'uaddress' | 'vaddress' | 'filter'>): string {
    return [s.file, s.colorspace ?? '', s.uaddress, s.vaddress, s.filter].join('|')
}

/** FNV-1a, 32 bits, as hex, with the length */
export function mxHash(text: string): string {
    let h = 0x811c9dc5
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i)
        h = Math.imul(h, 0x01000193)
    }
    return (h >>> 0).toString(16) + '_' + text.length.toString(36)
}

/** The material node (or the surface shader used as a material) named `name` */
export function mxFindMaterialNode(graph: MxGraph, name: string): MxNode | undefined {
    return graph.getMaterialNodes().find(n => n.name === name)
}

/**
 * Plans and generates a material of a lifted document. Used by the loader (with its lifter) and by
 * {@link mxCompileMaterial}.
 * @param lifter
 * @param node - the material node
 * @param generate - targets to generate even when they are a map, see {@link MxMaterialUserData.generate}
 * @returns undefined when the material or its surface is not found or not supported
 */
export function mxCompileNode(lifter: MxLifter, node: MxNode, generate?: MxTarget[]): MxCompiledMaterial | undefined {
    const doc = lifter.graph.doc
    const surface = node.category === 'surfacematerial' ? node.input('surfaceshader') : {kind: 'node', node, output: 'out'} as const
    if (surface?.kind !== 'node') return undefined
    const displacement = node.category === 'surfacematerial' ? node.input('displacementshader') : undefined
    const mapping = mapSurface(lifter, surface.node, displacement?.kind === 'node' ? displacement.node : undefined)
    if (!mapping) return undefined
    const plan = planMaterial(mapping, {generate})
    let program: MxGlslProgram | undefined
    const generated = Object.keys(plan.generated)
    if (generated.length) {
        if (plan.generated.displacement) doc.warn(`material "${node.name}": a procedural displacement is not generated yet (vertex stage), it is not applied`, node.element)
        program = new MxGlslGenerator(lifter, {unlit: plan.kind === 'unlit'}).generate(plan.generated)
    }
    const key = program ? mxHash(program.vertexPars + program.vertexMain + program.fragmentPars + program.fragmentMain) : ''
    return {mapping, plan, program, key, doc}
}

const compiled = new Map<string, MxCompiledMaterial | null>()

function cacheKeyOf(document: string, material: string, generate?: MxTarget[]) {
    return mxHash(document) + '\u0000' + material + (generate?.length ? '\u0000' + [...generate].sort().join(',') : '')
}

/**
 * Compiles a material of a document once (cached by document, name and the targets to generate): the plan and the
 * generated GLSL. The messages of the compilation are printed once.
 */
export function mxCompileMaterial(document: string, material: string, generate?: MxTarget[]): MxCompiledMaterial | undefined {
    const cacheKey = cacheKeyOf(document, material, generate)
    const cached = compiled.get(cacheKey)
    if (cached !== undefined) return cached ?? undefined
    let res: MxCompiledMaterial | undefined
    try {
        const doc = MxDocument.Parse(document)
        const graph = new MxGraph(doc)
        const lifter = new MxLifter(graph)
        const node = mxFindMaterialNode(graph, material)
        res = node && mxCompileNode(lifter, node, generate)
        if (!res) console.error(`MaterialX: material "${material}" is not found or not supported`)
        for (const m of doc.messages) (m.level === 'error' ? console.error : console.warn)('MaterialX:', m.message)
    } catch (e) {
        console.error('MaterialX: unable to compile the material', material, e)
    }
    compiled.set(cacheKey, res ?? null)
    return res
}

/** Puts a compiled material in the cache of {@link mxCompileMaterial} (the loader compiles before the material exists) */
export function mxSetCompiledMaterial(document: string, material: string, res: MxCompiledMaterial, generate?: MxTarget[]) {
    compiled.set(cacheKeyOf(document, material, generate), res)
}

/** Empties the cache of {@link mxCompileMaterial} */
export function mxClearCompiledMaterials() {
    compiled.clear()
}
