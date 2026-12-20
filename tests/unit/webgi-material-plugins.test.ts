/**
 * TriplanarUVMappingPlugin, ThinFilmLayerPlugin and LayeredMaterialPlugin of webgi-plugins: their settings on a material,
 * the glTF extensions (names and values as in files of the old WebGi editor) and the patches of the shader of
 * PhysicalMaterial, which shaderReplaceString reports as an error when the code they replace changed.
 */
import {afterEach, beforeAll, describe, expect, test, vi} from 'vitest'
import {ShaderLib, UniformsUtils} from 'three'

let tp: any, wp: any
beforeAll(async() => {
    // through the package entry first: importing a plugin module alone runs into an import cycle
    tp = await import('../../src/index')
    const dir = '../../plugins/webgi-plugins/src/plugins/extras/'
    wp = {
        ...await import(dir + 'TriplanarUVMappingPlugin'),
        ...await import(dir + 'ThinFilmLayerPlugin'),
        ...await import(dir + 'LayeredMaterialPlugin'),
        ...await import(dir + 'AnisotropyPlugin'),
    }
}, 60_000)
afterEach(() => vi.restoreAllMocks())

const cases = () => [
    {Plugin: wp.TriplanarUVMappingPlugin, add: wp.TriplanarUVMappingPlugin.AddTriplanarMapping, key: '_triplanarMapping', flag: 'enable', ext: wp.triplanarMappingGLTFExtension, name: 'WEBGI_materials_triplanar',
        saved: {enable: true, scaleFactor: 2.5, blendFactor: 3, offsetFactor: 0.1, fixToObject: true}, code: 'textureTriplanar( map, vTriplanarPosition )'},
    {Plugin: wp.ThinFilmLayerPlugin, add: wp.ThinFilmLayerPlugin.AddThinFilmLayer, key: '_thinFilmLayer', flag: 'hasThinFilm', ext: wp.thinFilmLayerGLTFExtension, name: 'WEBGI_materials_thin_film_layer',
        saved: {hasThinFilm: true, baseLayerFactors: [0.1, 0.2, 0.3, 0.4], noiseLayerFactors: [0.5, 0.6, 0.7, 0.8], colorNoiseParams: [0.9, 1, 0.1, 0.2], filmFactor: 0.7}, code: 'voronoise3(vUv'},
    {Plugin: wp.LayeredMaterialPlugin, add: wp.LayeredMaterialPlugin.AddLayeredMaterial, key: '_layeredMaterial', flag: 'enable', ext: wp.layeredMaterialGLTFExtension, name: 'WEBGI_materials_layered',
        saved: {enable: true, cutoff: -0.3, cavityColor: {isColor: true, r: 0.4, g: 0.05, b: 0.02}, cavityRoughness: 0.3, cavityMetalness: 0.6, cavityScale: 1.2, stepSize: 7}, code: 'getScreenSpaceCurvature(vViewPosition, normal)'},
]

/** The shader of a PhysicalMaterial with the extensions of the plugins, in this order */
function compile(material: any, plugins: any[]) {
    const shader: any = {
        vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader,
        uniforms: UniformsUtils.clone(ShaderLib.physical.uniforms), defines: {},
    }
    material.registerMaterialExtensions(plugins.map(p => p.materialExtension))
    material.onBeforeCompile(shader, {capabilities: {isWebGL2: true}} as any)
    return shader
}

describe('webgi material plugins', () => {
    test('a setting that is not given gets its default, and one that is there is kept', () => {
        for (const {add, key, flag, saved} of cases()) {
            const material = new tp.PhysicalMaterial()
            expect(add(material)).toBe(true)
            expect(Object.keys(material.userData[key]).sort()).toEqual(Object.keys(saved).sort())
            const [setting, value] = Object.entries(saved).find(([k]) => k !== flag)!
            add(material, {[setting]: value})
            material.userData[key][flag] = false
            add(material)
            expect(material.userData[key]).toMatchObject({[setting]: value, [flag]: true})
        }
        expect(wp.LayeredMaterialPlugin.AddLayeredMaterial(undefined)).toBe(false)
    })

    test('the settings of a glTF file are read, and saved as they were', async() => {
        for (const {ext, name, key, flag, saved} of cases()) {
            expect(ext.name).toBe(name)
            const params: any = {}
            const importer = ext.import({json: {materials: [{extensions: {[name]: saved}}, {}]}})
            await importer.extendMaterialParams(0, params)
            expect(params.userData[key]).toMatchObject(saved)
            const other: any = {}
            await importer.extendMaterialParams(1, other)
            expect(other).toEqual({})

            const material = new tp.PhysicalMaterial({userData: params.userData})
            const writer = {extensionsUsed: {} as any}, def: any = {}
            ext.export(writer).writeMaterial(material, def)
            expect(JSON.parse(JSON.stringify(def.extensions[name]))).toMatchObject(saved)
            expect(writer.extensionsUsed[name]).toBe(true)
            material.userData[key][flag] = false
            const off: any = {}
            ext.export(writer).writeMaterial(material, off)
            expect(off).toEqual({})
        }
    })

    test('the shader is patched only for a material that has it on', () => {
        const error = vi.spyOn(console, 'error')
        for (const {Plugin, add, key, flag, code} of cases()) {
            const plugin = new Plugin()
            const off = compile(new tp.PhysicalMaterial(), [plugin])
            expect(off.fragmentShader).not.toContain(code)
            const material = new tp.PhysicalMaterial()
            add(material)
            const cacheKey = plugin.materialExtension.computeCacheKey(material)
            expect(compile(material, [plugin]).fragmentShader).toContain(code)
            plugin.enabled = false
            expect(compile(material.clone(), [plugin]).fragmentShader).not.toContain(code)
            expect(plugin.materialExtension.computeCacheKey(material)).not.toBe(cacheKey)
            plugin.enabled = true
            material.userData[key][flag] = false
            expect(plugin.materialExtension.computeCacheKey(material)).not.toBe(cacheKey)
        }
        expect(error).not.toHaveBeenCalled()
    })

    test('they work together, and with anisotropy, in any order', () => {
        const error = vi.spyOn(console, 'error')
        const list = cases()
        for (const order of [list, [...list].reverse()]) {
            for (const anisotropyFirst of [true, false]) {
                const material = new tp.PhysicalMaterial()
                material.userData._isAnisotropic = true
                order.forEach(c => c.add(material))
                const plugins = order.map(c => new c.Plugin())
                const anisotropy = new wp.AnisotropyPlugin()
                const {fragmentShader} = compile(material, anisotropyFirst ? [anisotropy, ...plugins] : [...plugins, anisotropy])
                for (const c of list) expect(fragmentShader).toContain(c.code)
            }
        }
        expect(error).not.toHaveBeenCalled()
    })

    test('triplanar mapping is in the G-buffer pass too, with the settings of the material of the object', () => {
        const error = vi.spyOn(console, 'error')
        const plugin = new wp.TriplanarUVMappingPlugin()
        const source = new tp.PhysicalMaterial()
        wp.TriplanarUVMappingPlugin.AddTriplanarMapping(source, {scaleFactor: 3})
        const gbuffer = new tp.GBufferMaterial()
        gbuffer.userData.isGBufferMaterial = true
        const compileGBuffer = () => {
            const shader: any = {vertexShader: gbuffer.vertexShader, fragmentShader: gbuffer.fragmentShader, uniforms: {}, defines: {}}
            gbuffer.registerMaterialExtensions([plugin.materialExtension])
            gbuffer.onBeforeCompile(shader, {capabilities: {isWebGL2: true}} as any)
            return shader
        }
        expect(compileGBuffer().fragmentShader).not.toContain('textureTriplanar')
        const key = plugin.materialExtension.computeCacheKey(gbuffer)
        gbuffer.sourceMaterial = source // set by the pass for each draw
        const {vertexShader, fragmentShader} = compileGBuffer()
        expect(fragmentShader).toContain('textureTriplanar( bumpMap')
        expect(fragmentShader).toContain('triplanarNormalMap')
        expect(vertexShader).toContain('vTriplanarPosition')
        expect(plugin.materialExtension.computeCacheKey(gbuffer)).not.toBe(key)
        plugin.materialExtension.onObjectRender({}, gbuffer, {})
        expect(plugin.materialExtension.extraUniforms.triplanarScale.value).toBe(3)
        expect(error).not.toHaveBeenCalled()
    })
})
