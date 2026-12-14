import {beforeAll, describe, expect, test} from 'vitest'

let tp: any

beforeAll(async() => {
    // through the package entry: importing the plugin module alone runs into an import cycle
    tp = await import('../../index')
}, 60_000) // a cold import of the package entry can take longer than the default 10 s hook timeout

describe('FrameFadePlugin', () => {
    test('disable() stops the running fade: its saved frame is not shown again when the fade is turned on', () => {
        const plugin = new tp.FrameFadePlugin()
        plugin._pass = {fadeTimeState: 4000, enabled: true} // a fade with 4 s left
        plugin.disable('animation')
        expect(plugin._pass.fadeTimeState).toBe(0)
        expect(plugin._pass.enabled).toBe(false)
        plugin.enable('animation')
        expect(plugin.dirty).toBe(false) // no fade to go on with
    })
})
