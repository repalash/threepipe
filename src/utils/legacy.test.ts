import {afterEach, describe, expect, test, vi} from 'vitest'
// through the index: importing core files one by one hits an import cycle
import {GLTFViewerConfigExtension, PerspectiveCamera2, PipelinePassPlugin, RootScene, SSAOPlugin, ThreeViewer} from '../index'
import {isUntypedViewerConfig} from './legacy'

// Configs as the webgi editor saved them (the shapes are from real files, 0.3.4 to 0.11)

afterEach(() => vi.restoreAllMocks())

describe('viewer configs of the webgi editor', () => {
    test('SSAOPlugin reads the settings from passes.ssao.parameters', () => {
        const fromJSON = vi.spyOn(PipelinePassPlugin.prototype, 'fromJSON').mockImplementation(function(this: any) {return this})
        const parameters = {intensity: 0.24, occlusionWorldRadius: 1.027, bias: 0.000999, falloff: 0.9867}
        const data = {type: 'SSAO', passes: {ssao: {bilateralPass: {enabled: true}, parameters, enabled: false}}}
        SSAOPlugin.prototype.fromJSON.call(Object.create(SSAOPlugin.prototype), data)
        expect(fromJSON.mock.calls[0][0]).toMatchObject({type: 'SSAO', enabled: false, pass: {...parameters, enabled: false}})
        expect(data.passes.ssao.parameters).toBe(parameters) // the file's data stays as it is
    })

    test('RootScene reads envMapIntensity as environmentIntensity', () => {
        const load = (json: any) => {
            const scene = new RootScene(new PerspectiveCamera2('', undefined, undefined, 45))
            scene.fromJSON(json)
            return scene.environmentIntensity
        }
        expect(load({envMapIntensity: 0.77})).toBe(0.77)
        expect(load({envMapIntensity: 0})).toBe(0)
        expect(load({envMapIntensity: 0.77, environmentIntensity: 1.5})).toBe(1.5) // files that have both
        expect(load({environmentIntensity: 1.5})).toBe(1.5)
        expect(load({})).toBe(1)
        const json = {envMapIntensity: 0.77, environment: null}
        load(json)
        expect(json).toEqual({envMapIntensity: 0.77, environment: null}) // the file's data stays as it is
    })

    test('a config without a type is told from others', () => {
        expect(isUntypedViewerConfig({plugins: [], scene: {}})).toBe(true)
        expect(isUntypedViewerConfig({plugins: [{type: 'Ground'}], resources: {}})).toBe(true) // exportPluginPresets
        expect(isUntypedViewerConfig({type: 'ViewerApp', plugins: []})).toBe(false)
        expect(isUntypedViewerConfig({type: 'Ground', bakedShadows: true})).toBe(false)
        expect(isUntypedViewerConfig({some: 'json'})).toBe(false)
        expect(isUntypedViewerConfig(null)).toBe(false)
    })

    test('importConfig imports a config without a type as one of webgi', async() => {
        const fromJSON = vi.fn()
        const viewer = {type: 'ThreeViewer', loadConfigResources: async() => ({}), getPlugin: () => undefined, fromJSON, console: {error: vi.fn()}}
        const config = {plugins: [{type: 'Tonemap'}], scene: {envMapIntensity: 1.3}}
        expect(await ThreeViewer.prototype.importConfig.call(viewer as any, config as any)).toBe(viewer)
        // the version is for the rotation of the environment, see RootScene.fromJSON
        expect(fromJSON.mock.calls[0][0]).toMatchObject({...config, type: 'ViewerApp', metadata: {version: 1}})
        expect(config).not.toHaveProperty('type')
    })

    test('a glb with a config without a type is one of webgi, with a type it keeps it', async() => {
        const load = async(config: any) => GLTFViewerConfigExtension.ImportViewerConfig({json: {scenes: [{extensions: {WEBGI_viewer: config}}]}} as any, {} as any, [])
        expect(await load({version: '0.4.8', plugins: []})).toMatchObject({type: 'ViewerApp', version: '0.4.8', metadata: {version: 1}})
        expect(await load({plugins: []})).toMatchObject({type: 'ViewerApp', version: '0.0.0'})
        expect(await load({type: 'ThreeViewer', version: '0.7.0', plugins: []})).toEqual({type: 'ThreeViewer', version: '0.7.0', plugins: [], assetType: 'config'})
    })
})
