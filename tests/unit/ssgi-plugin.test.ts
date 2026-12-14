/**
 * SSGIPlugin: settings saved before the spatiotemporal denoiser (they carry the removed `bilateralPass`) are mapped to
 * the new estimator on load, newer settings load unchanged; a change of a denoiser setting asks for a new frame without
 * recompiling the materials.
 */
import {beforeAll, expect, test, vi} from 'vitest'

let tp: any, SSGIPlugin: any, SSGIPluginPass: any
beforeAll(async() => {
    // through the package entry first: importing a plugin module alone runs into an import cycle
    tp = await import('../../src/index')
    const m = await import('../../plugins/webgi-plugins/src/plugins/postprocessing/SSGIPlugin')
    SSGIPlugin = m.SSGIPlugin
    SSGIPluginPass = m.SSGIPluginPass
}, 60_000)

/** The data SSGIPlugin.fromJSON hands on to PipelinePassPlugin.fromJSON, after its migration */
function migrated(data: any) {
    const spy = vi.spyOn(tp.PipelinePassPlugin.prototype, 'fromJSON').mockImplementation(function(this: any) { return this })
    new SSGIPlugin().fromJSON(data)
    const out = spy.mock.calls[0][0]
    spy.mockRestore()
    return out
}

test('settings saved with the bilateral filter map to the new estimator', () => {
    const old = {enabled: true, pass: {bilateralPass: {smoothEnabled: true, edgeSharpness: 0.1, enabled: true},
        intensity: 4, falloff: 0.7, objectRadius: 1, autoRadius: false, rayCount: 5}}
    const pass = migrated(old).pass
    expect(pass.bilateralPass).toBeUndefined()
    expect(pass.intensity).toBe(2)
    expect(pass.falloff).toBe(0)
    // the old ray length (objectRadius x the scene radius, autoRadius on or off) is autoRadius on with half the value
    expect(pass.objectRadius).toBe(0.5)
    expect(pass.autoRadius).toBe(true)
    expect(pass.rayCount).toBe(5)
    // the saved object is not changed
    expect(old.pass.intensity).toBe(4)
    expect(old.pass.bilateralPass).toBeDefined()
})

test('a falloff other than the old default and settings saved after the change load unchanged', () => {
    expect(migrated({pass: {bilateralPass: {}, falloff: 1.5}}).pass.falloff).toBe(1.5)
    const current = {pass: {intensity: 1, falloff: 0, objectRadius: 5, autoRadius: false}}
    expect(migrated(current)).toBe(current)
})

test('the legacy passes.ssrtgi shape is read and migrated too', () => {
    const out = migrated({passes: {ssrtgi: {enabled: false, bilateralPass: {}, intensity: 2, falloff: 0.7}}})
    expect(out.passes).toBeUndefined()
    expect(out.enabled).toBe(false)
    expect(out.pass.intensity).toBe(1)
    expect(out.pass.falloff).toBe(0)
})

test('denoiser settings and resetHistory ask for a new frame without recompiling the pass material', () => {
    const pass = new SSGIPluginPass('ssgi', () => undefined)
    const dirty = vi.fn()
    pass.onDirty.push(dirty)
    const version = pass.material.version
    pass.denoiser.spatialIterations = 2
    pass.denoiser.debugView = 1
    pass.smoothEnabled = false
    pass.resetHistory()
    expect(dirty).toHaveBeenCalledTimes(4)
    expect(pass.material.version).toBe(version)
})

test('the SSGI denoiser keeps 4 spatial iterations (the reflection default does not apply to it)', () => {
    const pass = new SSGIPluginPass('ssgi', () => undefined)
    expect(pass.denoiser.spatialIterations).toBe(4)
})
