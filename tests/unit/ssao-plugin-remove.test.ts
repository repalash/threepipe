/** SSAOPlugin left its gbufferUnpackExtensionChanged listener on the render manager when it was removed; removing GBufferPlugin after it threw. */
import {beforeAll, expect, test, vi} from 'vitest'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
}, 60_000)

test('SSAOPlugin removes the listener it added to the render manager', () => {
    const listeners: [string, unknown][] = []
    const renderManager = {
        addEventListener: (t: string, l: unknown) => listeners.push([t, l]),
        removeEventListener: (t: string, l: unknown) => { const i = listeners.findIndex(x => x[0] === t && x[1] === l); if (i >= 0) listeners.splice(i, 1) },
        disposeTarget: vi.fn(), unregisterPass: vi.fn(), registerPass: vi.fn(),
    }
    const viewer = {renderManager, materialManager: {registerMaterialExtension: vi.fn(), unregisterMaterialExtension: vi.fn()}, forPlugin: vi.fn(), console, setDirty: vi.fn(), getPlugin: vi.fn(), removeEventListener: vi.fn(), addEventListener: vi.fn(), object3dManager: {}, plugins: {}} as any
    const plugin = new tp.SSAOPlugin() as any
    plugin._viewer = viewer
    plugin._createPass = () => ({material: {registerMaterialExtensions: vi.fn(), unregisterMaterialExtensions: vi.fn()}, materialExtension: {}, dispose: vi.fn()})
    plugin.onAdded(viewer)
    expect(listeners.map(l => l[0])).toContain('gbufferUnpackExtensionChanged')
    plugin.onRemove(viewer)
    expect(listeners).toEqual([])
})
