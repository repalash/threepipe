import {beforeAll, describe, expect, test} from 'vitest'

let tp: any

beforeAll(async() => {
    // through the package entry: importing the plugin module alone runs into an import cycle
    tp = await import('../../index')
}, 60_000) // a cold import of the package entry can take longer than the default 10 s hook timeout

describe('MaterialConfiguratorBasePlugin applyVariationAnimate', () => {
    test('a click during the animation keeps the frame fade off until the new animation ends', async() => {
        const frameFade = new tp.FrameFadePlugin()
        const popmotion = new tp.PopmotionPlugin()
        const plugins: Record<string, any> = {[tp.FrameFadePlugin.PluginType]: frameFade, [tp.PopmotionPlugin.PluginType]: popmotion}
        const configurator = new tp.MaterialConfiguratorBasePlugin()
        // the parts of a viewer the animation uses
        configurator._viewer = {
            getPlugin: (t: any) => plugins[typeof t === 'string' ? t : t.PluginType],
            materialManager: {applyMaterial: () => true},
        }
        const variation: any = {uuid: 'dial', title: 'Dial', preview: 'color', materials: [new tp.PhysicalMaterial(), new tp.PhysicalMaterial()]}

        const first = configurator.applyVariationAnimate(variation, 0, 1000)
        expect(frameFade.isDisabled()).toBe(true)
        // the next click stops the first animation, which ends its call
        const second = configurator.applyVariationAnimate(variation, 1, 1000)
        await first
        expect(frameFade.isDisabled()).toBe(true)

        variation._animation.stop()
        await second
        expect(frameFade.isDisabled()).toBe(false)
    })
})
