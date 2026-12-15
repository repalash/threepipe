/**
 * Unit tests for the glTF material extensions (Node) -
 * legacy bump scale detection on import (GLTFMaterialExtrasExtension) and the skip guards in the map extension exporters.
 */
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest'
import {Mesh, MeshStandardMaterial, Scene, Texture} from 'three'

// Deferred import — threepipe core has circular static-init dependencies that only resolve once the graph is fully loaded.
let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('legacy bump scale detection on import', () => {
    interface Params {
        subversion?: number
        /** asset.version, default '2.0' */
        version?: string
        /** asset.generator */
        generator?: string
        /** the file's extensionsUsed */
        extensionsUsed?: string[]
        /** legacyBumpScale in WEBGI_material_extras */
        extFlag?: boolean
        /** WEBGI_viewer scene extension */
        viewer?: any
        /** WEBGI_materials_bumpmap material extension */
        bumpExt?: any
        /** userData.legacyBumpScale restored from material extras */
        extrasFlag?: boolean
        /** define already set on the material */
        define?: boolean
        bumpMap?: boolean
    }
    async function load({subversion, version: assetVersion = '2.0', generator, extensionsUsed, extFlag, viewer, bumpExt, extrasFlag, define, bumpMap = true}: Params) {
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        const material = new MeshStandardMaterial()
        material.userData.gltfExtensions = {[tp.GLTFMaterialExtrasExtension.WebGiMaterialExtrasExtension]: extFlag !== undefined ? {legacyBumpScale: extFlag} : {}}
        if (bumpMap) material.bumpMap = new Texture()
        if (extrasFlag) material.userData.legacyBumpScale = true
        if (define) material.defines!.BUMP_MAP_SCALE_LEGACY = '1'
        const scene = new Scene()
        scene.add(new Mesh(undefined, material))
        const parser = {
            json: {
                asset: {version: assetVersion, ...generator ? {generator} : {}, ...subversion !== undefined ? {subversion} : {}},
                ...extensionsUsed ? {extensionsUsed} : {},
                scenes: [viewer ? {extensions: {['WEBGI_viewer']: viewer}} : {}],
                materials: [bumpExt ? {extensions: {[tp.GLTFMaterialsBumpMapExtension.WebGiMaterialsBumpMapExtension]: bumpExt}} : {}],
            },
            associations: new Map([[material, {materials: 0}]]),
        }
        const version = material.version
        await tp.GLTFMaterialExtrasExtension.Import(() => ({}))(parser as any).afterRoot!({scenes: [scene]} as any)
        return {
            legacy: !!material.userData.legacyBumpScale,
            define: material.defines!.BUMP_MAP_SCALE_LEGACY,
            updated: material.version !== version,
        }
    }
    const webgi = (version?: string) => ({type: 'ViewerApp', version, metadata: {generator: 'WebGiViewerApp'}})

    it('uses asset.subversion when present', async() => {
        expect(await load({subversion: 0})).toEqual({legacy: true, define: '1', updated: true})
        expect(await load({subversion: 1})).toEqual({legacy: false, define: undefined, updated: false})
        // subversion wins over the viewer config version
        expect((await load({subversion: 1, viewer: webgi('0.9.0')})).legacy).toBe(false)
    })

    it('falls back to the viewer config version for webgi files without a subversion', async() => {
        expect((await load({viewer: webgi('0.11.9')})).legacy).toBe(true)
        expect((await load({viewer: webgi('0.9.20')})).legacy).toBe(true) // numeric compare, not lexicographic
        expect((await load({viewer: webgi('0.12.0-dev.1')})).legacy).toBe(true)
        expect((await load({viewer: webgi('0.12.0-dev.4')})).legacy).toBe(true)
        expect((await load({viewer: webgi('0.12.0-dev.5')})).legacy).toBe(false) // first webgi build with three r158
        expect((await load({viewer: webgi('0.12.0-dev.10')})).legacy).toBe(false) // numeric pre-release compare
        expect((await load({viewer: webgi()})).legacy).toBe(true)
        expect((await load({viewer: webgi('0.12.0')})).legacy).toBe(false)
        expect((await load({viewer: webgi('0.21.5')})).legacy).toBe(false)
        // webgi files from before May 2023 have no metadata.generator
        expect((await load({viewer: {type: 'ViewerApp', version: '0.4.2'}})).legacy).toBe(true)
    })

    it('uses the threepipe version in the viewer config (three r157 until 0.0.43)', async() => {
        const tp3 = (version: string) => ({type: 'ThreeViewer', version, metadata: {generator: 'ThreePipe'}})
        expect((await load({viewer: tp3('0.0.1')})).legacy).toBe(true)
        expect((await load({viewer: tp3('0.0.43')})).legacy).toBe(true)
        expect((await load({viewer: tp3('0.0.44')})).legacy).toBe(false)
        expect((await load({viewer: tp3('0.6.0')})).legacy).toBe(false)
        expect((await load({viewer: {version: '1.0.0', metadata: {generator: 'SomeOtherApp'}}})).legacy).toBe(false)
    })

    it('uses asset.version and asset.generator without a subversion or viewer config', async() => {
        // "2.001" was written by the r158 builds of both forks until asset.subversion replaced it (June 2025)
        expect((await load({version: '2.001', generator: 'THREE.GLTFExporter'})).legacy).toBe(false)
        // written by three.js GLTFExporter before r158
        expect((await load({generator: 'THREE.GLTFExporter'})).legacy).toBe(true)
        // three.js GLTFExporter writes EXT_materials_bump since r159: the file has the new scale
        expect((await load({generator: 'THREE.GLTFExporter r160', extensionsUsed: ['KHR_materials_ior', 'EXT_materials_bump']})).legacy).toBe(false)
        // another extension says nothing about the version
        expect((await load({generator: 'THREE.GLTFExporter r160', extensionsUsed: ['KHR_materials_ior']})).legacy).toBe(true)
        // an explicit subversion still wins
        expect((await load({subversion: 0, extensionsUsed: ['EXT_materials_bump']})).legacy).toBe(true)
        // re-written by another tool (draco / glTF-Transform drops asset.subversion), or unknown
        expect((await load({generator: 'glTF-Transform v4.1.0'})).legacy).toBe(false)
        expect((await load({})).legacy).toBe(false)
    })

    it('keeps the flag restored from material extras', async() => {
        expect(await load({subversion: 1, extrasFlag: true})).toEqual({legacy: true, define: '1', updated: true})
    })

    it('legacyBumpScale in WEBGI_material_extras has the highest priority', async() => {
        expect(await load({generator: 'THREE.GLTFExporter', extFlag: false})).toEqual({legacy: false, define: undefined, updated: false})
        expect(await load({subversion: 1, extFlag: true})).toEqual({legacy: true, define: '1', updated: true})
        expect(await load({subversion: 1, bumpExt: {normalizedScale: false}, extFlag: false})).toEqual({legacy: false, define: undefined, updated: false})
        // stale flag and define are cleared, and the material is recompiled
        expect(await load({extFlag: false, extrasFlag: true, define: true})).toEqual({legacy: false, define: undefined, updated: true})
    })

    it('normalizedScale in the bump extension comes next', async() => {
        expect(await load({subversion: 1, bumpExt: {normalizedScale: false}})).toEqual({legacy: true, define: '1', updated: true})
        expect(await load({subversion: 0, bumpExt: {normalizedScale: true}})).toEqual({legacy: false, define: undefined, updated: false})
        expect(await load({bumpExt: {normalizedScale: true}, extrasFlag: true, define: true})).toEqual({legacy: false, define: undefined, updated: true})
    })

    it('ignores materials without a bump map', async() => {
        expect(await load({subversion: 0, bumpMap: false})).toEqual({legacy: false, define: undefined, updated: false})
    })
})

describe('legacy bump scale flag on export', () => {
    async function writeExtras(props: Partial<MeshStandardMaterial>, legacy?: boolean) {
        const writer = {extensionsUsed: {} as Record<string, boolean>, options: {}}
        const material = Object.assign(new MeshStandardMaterial(), props)
        if (legacy) material.userData.legacyBumpScale = true
        const materialDef: any = {}
        await tp.GLTFMaterialExtrasExtension.Export(writer as any).writeMaterialAsync!(material, materialDef)
        return materialDef.extensions?.[tp.GLTFMaterialExtrasExtension.WebGiMaterialExtrasExtension]?.legacyBumpScale
    }

    it('writes legacyBumpScale in WEBGI_material_extras for every bump mapped material', async() => {
        expect(await writeExtras({bumpMap: new Texture()})).toBe(false)
        expect(await writeExtras({bumpMap: new Texture()}, true)).toBe(true)
        expect(await writeExtras({})).toBe(undefined)
    })
})

// both materials show the Legacy Bump Scale checkbox (iMaterialUI.bumpNormal), so both have the accessor (Codex review on #107)
describe.each(['PhysicalMaterial', 'LegacyPhongMaterial'] as const)('%s.legacyBumpScale', (cls) => {
    it('sets the flag and the define together, and survives copy and serialization', () => {
        const make = () => new tp[cls]()
        const m = make()
        m.legacyBumpScale = true
        expect(m.userData.legacyBumpScale).toBe(true)
        expect(m.defines!.BUMP_MAP_SCALE_LEGACY).toBe('1')
        const c = make()
        c.copy(m as any)
        expect(c.legacyBumpScale).toBe(true)
        expect(c.defines!.BUMP_MAP_SCALE_LEGACY).toBe('1')
        // the path the material manager takes (the public fromJSON hands the data to it with an event)
        const j = make()
        j.fromJSON(m.toJSON(), undefined, true)
        expect(j.legacyBumpScale).toBe(true)
        expect(j.defines!.BUMP_MAP_SCALE_LEGACY).toBe('1')
        m.legacyBumpScale = false
        expect(m.userData.legacyBumpScale).toBe(undefined)
        expect(m.defines!.BUMP_MAP_SCALE_LEGACY).toBe(undefined)
    })
})

describe('PhysicalMaterial.legacyBumpScale (setValues)', () => {

    it('setValues applies the define from userData even before a bump map is set', () => {
        const m = new tp.PhysicalMaterial()
        m.setValues({userData: {legacyBumpScale: true}} as any)
        expect(m.defines!.BUMP_MAP_SCALE_LEGACY).toBe('1')
    })
})

describe('map extension exporters', () => {
    async function write(extension: {Export: (writer: any) => any}, props: Partial<MeshStandardMaterial>, validMap = true) {
        const writer = {
            extensionsUsed: {} as Record<string, boolean>,
            checkEmptyMap: () => validMap,
            processTextureAsync: async() => 0,
            applyTextureTransform: () => {},
        }
        const material = Object.assign(new MeshStandardMaterial(), props)
        const materialDef: any = {}
        await extension.Export(writer).writeMaterialAsync(material, materialDef)
        return {extensions: materialDef.extensions, used: Object.keys(writer.extensionsUsed)}
    }

    it('does not write empty extensions', async() => {
        expect(await write(tp.GLTFMaterialsLightMapExtension, {})).toEqual({extensions: undefined, used: []})
        expect(await write(tp.GLTFMaterialsDisplacementMapExtension, {})).toEqual({extensions: undefined, used: []})
        expect(await write(tp.GLTFMaterialsAlphaMapExtension, {})).toEqual({extensions: undefined, used: []})
        // map without an image, with ignoreEmptyTextures
        expect(await write(tp.GLTFMaterialsAlphaMapExtension, {alphaMap: new Texture()}, false)).toEqual({extensions: undefined, used: []})
        expect(await write(tp.GLTFMaterialsLightMapExtension, {lightMap: new Texture()}, false)).toEqual({extensions: undefined, used: []})
    })

    it('keeps the map when the scale is 0', async() => {
        expect((await write(tp.GLTFMaterialsLightMapExtension, {lightMap: new Texture(), lightMapIntensity: 0})).extensions).toEqual({
            ['WEBGI_materials_lightmap']: {lightMapIntensity: 0, lightMapTexture: {index: 0}},
        })
        expect((await write(tp.GLTFMaterialsDisplacementMapExtension, {displacementMap: new Texture(), displacementScale: 0})).extensions).toEqual({
            ['WEBGI_materials_displacementmap']: {displacementScale: 0, displacementTexture: {index: 0}},
        })
        expect(await write(tp.GLTFMaterialsLightMapExtension, {lightMapIntensity: 0})).toEqual({extensions: undefined, used: []})
        expect(await write(tp.GLTFMaterialsDisplacementMapExtension, {displacementScale: 0})).toEqual({extensions: undefined, used: []})
    })

    it('writes normalizedScale in the bump map extension', async() => {
        expect((await write(tp.GLTFMaterialsBumpMapExtension, {bumpMap: new Texture(), bumpScale: 0})).extensions).toEqual({
            ['WEBGI_materials_bumpmap']: {bumpScale: 0, normalizedScale: true, bumpTexture: {index: 0}},
        })
        expect((await write(tp.GLTFMaterialsBumpMapExtension, {bumpMap: new Texture(), bumpScale: 2, userData: {legacyBumpScale: true}})).extensions).toEqual({
            ['WEBGI_materials_bumpmap']: {bumpScale: 2, normalizedScale: false, bumpTexture: {index: 0}},
        })
        expect(await write(tp.GLTFMaterialsBumpMapExtension, {bumpScale: 0})).toEqual({extensions: undefined, used: []})
    })
})

describe('GLTFWriter2 asset', () => {
    it('writes no asset.subversion (not a glTF property; the per-material legacyBumpScale flag replaces it)', () => {
        expect(new tp.GLTFWriter2().json.asset).not.toHaveProperty('subversion')
    })
})
