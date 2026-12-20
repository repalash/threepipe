import {describe, expect, test, vi} from 'vitest'
import {PerspectiveCamera2, RootScene, ThreeViewer, TonemapPlugin, UiConfigMethods} from 'threepipe'

describe('RootScene background', () => {
    test('backgroundBlurriness is saved and loaded with the scene', () => {
        const scene = new RootScene(new PerspectiveCamera2())
        expect(scene.backgroundBlurriness).toBe(0)
        scene.backgroundBlurriness = 0.4
        const json = scene.toJSON()
        expect(json.backgroundBlurriness).toBe(0.4)
        const scene2 = new RootScene(new PerspectiveCamera2())
        scene2.fromJSON(json)
        expect(scene2.backgroundBlurriness).toBe(0.4)
    })
    test('a change of backgroundBlurriness marks the scene dirty', () => {
        const scene = new RootScene(new PerspectiveCamera2())
        const onUpdate = vi.fn()
        scene.addEventListener('sceneUpdate', onUpdate)
        scene.backgroundBlurriness = 0.5
        expect(onUpdate).toHaveBeenCalled()
    })
    test('backgroundFollowsEnvironment is the userData flag of the renderers, saved and loaded with the scene', () => {
        const scene = new RootScene(new PerspectiveCamera2())
        expect(scene.backgroundFollowsEnvironment).toBe(true)
        expect(scene.userData.backgroundFollowsEnvironment).toBeUndefined()
        let updates = 0
        scene.addEventListener('sceneUpdate', () => updates++)
        scene.backgroundFollowsEnvironment = false
        expect(scene.userData.backgroundFollowsEnvironment).toBe(false)
        expect(updates).toBeGreaterThan(0)

        const json = JSON.parse(JSON.stringify(scene.toJSON()))
        expect(json.backgroundFollowsEnvironment).toBe(false)
        const loaded = new RootScene(new PerspectiveCamera2())
        loaded.fromJSON({backgroundFollowsEnvironment: false})
        expect(loaded.userData.backgroundFollowsEnvironment).toBe(false)
        loaded.fromJSON({backgroundFollowsEnvironment: true})
        expect(loaded.backgroundFollowsEnvironment).toBe(true)
        expect(loaded.userData.backgroundFollowsEnvironment).toBeUndefined()
    })

    test('a file saved before config version 3 keeps its still background', () => {
        const load = (config: any) => {
            const scene = new RootScene(new PerspectiveCamera2())
            const viewer = Object.assign(Object.create(ThreeViewer.prototype), {_scene: scene})
            const data = {type: 'ThreeViewer', assetType: 'config', plugins: undefined, ...config}
            const before = JSON.stringify(data)
            expect(viewer.fromJSON(data, {__isLoadedResources: true})).toBe(viewer)
            expect(JSON.stringify(data)).toBe(before) // the config of the caller does not change
            return scene
        }
        const background = 'environment'
        const follows = (config: any) => {
            const scene = load(config)
            expect(scene.background).toBe(config.scene?.background ?? config.background ?? null)
            return scene.backgroundFollowsEnvironment
        }
        vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        expect(follows({version: '0.7.0', metadata: {generator: 'ThreePipe', version: 2}, scene: {background}})).toBe(false)
        expect(follows({type: 'ViewerApp', version: '0.22.3', metadata: {generator: 'WebGiViewerApp', version: 2}, scene: {background}})).toBe(false)
        // webgi files from before May 2023 have the version of the viewer only
        expect(follows({type: 'ViewerApp', version: '0.4.2', scene: {background}})).toBe(false)
        // a new file, a config that no viewer saved, another background, and a file that has the setting
        expect(follows({version: '0.8.0', metadata: {generator: 'ThreePipe', version: 3}, scene: {background}})).toBe(true)
        expect(follows({scene: {background}})).toBe(true)
        expect(follows({version: '0.7.0', metadata: {version: 2}, scene: {background: null}})).toBe(true)
        expect(follows({version: '0.7.0', metadata: {version: 2}, scene: {background, backgroundFollowsEnvironment: true}})).toBe(true)
        vi.restoreAllMocks()
    })

    test('Rotate Background shows in the scene UI only while the environment is the background', () => {
        const scene = new RootScene(new PerspectiveCamera2())
        const config: any = UiConfigMethods.GetChildren(scene.uiConfig).find((c: any) => UiConfigMethods.GetLabel(c) === 'Rotate Background')
        expect(config).toBeDefined()
        const hidden = () => typeof config.hidden === 'function' ? config.hidden() : config.hidden
        expect(hidden()).toBe(true)
        scene.background = 'environment'
        expect(hidden()).toBe(false)
    })
})

describe('TonemapPlugin background tone mapping', () => {
    // the define function of the screen pass extension, with a viewer that has or has not a primary GBuffer
    const define = (backgroundTonemap: boolean, hasGBuffer: boolean) => {
        const plugin = new TonemapPlugin()
        ;(plugin as any)._viewer = {
            scene: {backgroundTonemap},
            renderManager: {gbufferUnpackExtension: hasGBuffer ? {extraDefines: {HAS_GBUFFER: () => 1}} : undefined},
        }
        return {plugin, value: () => (plugin as any).extraDefines.TONEMAP_BACKGROUND()}
    }
    test('scene.backgroundTonemap false turns the background tone mapping off', () => {
        expect(define(true, true).value()).toBe('1')
        expect(define(false, true).value()).toBe('0')
    })
    test('without a GBuffer it warns once, since the screen pass cannot find the background pixels', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const d = define(false, false)
        d.value(); d.value()
        expect(warn).toHaveBeenCalledTimes(1)
        expect(String(warn.mock.calls[0][0])).toMatch(/GBufferPlugin or DepthBufferPlugin/)
        warn.mockClear()
        define(false, true).value()
        define(true, false).value()
        expect(warn).not.toHaveBeenCalled()
        warn.mockRestore()
    })
})
