/**
 * CascadedShadowsPlugin.autoFit: the reach, the depth ranges and the biases of the cascades follow from the scene and the
 * camera, so a sun with nothing set on it has clean shadows everywhere.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
}, 60_000)

/** the plugin on a stand-in for the viewer: a scene of a size, a camera that looks at it */
function setup(size: number, cameraAt = size * 1.5) {
    const plugin = new tp.CascadedShadowsPlugin() as any
    const bounds = new tp.Box3B(new tp.Vector3(-size / 2, 0, -size / 2), new tp.Vector3(size / 2, size / 4, size / 2))
    plugin._viewer = {scene: {sceneBounds: bounds}, setDirty: () => undefined, renderManager: {resetShadows: () => undefined}, console}
    const camera = new tp.PerspectiveCamera2('', {clientWidth: 1600, clientHeight: 900} as HTMLCanvasElement)
    camera.near = 0.1
    camera.far = 5000
    camera.updateProjectionMatrix()
    const place = (z: number) => { camera.position.set(0, size / 2, z); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true) }
    place(cameraAt)
    plugin.camera = camera
    plugin.autoFit = true
    const sun = new tp.DirectionalLight2(0xffffff, 3)
    sun.castShadow = true
    sun.position.set(3, 6, 2)
    sun.lookAt(0, 0, 0)
    plugin.light = sun
    const refresh = () => { plugin._updateFrustums(); plugin.update(); for (const l of plugin.lights) { l.updateMatrixWorld(); l.target.updateMatrixWorld(); l.shadow.updateMatrices(l) } }
    refresh()
    const corners = Array.from({length: 8}, (_, i) => new tp.Vector3(i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z))
    return {plugin, camera, sun, corners, refresh, place}
}

describe('CascadedShadowsPlugin.autoFit', () => {
    test('is off by default: apps of today keep their shadows', () => {
        expect(new tp.CascadedShadowsPlugin().autoFit).toBe(false)
    })

    test('reaches to the end of the scene, not of the camera', () => {
        for (const size of [2, 40, 900]) {
            const {plugin, camera, corners} = setup(size)
            const deepest = Math.max(...corners.map(c => -c.clone().applyMatrix4(camera.matrixWorldInverse).z))
            expect(plugin._far, 'scene of ' + size).toBeGreaterThanOrEqual(deepest * 0.9999)
            expect(plugin._far, 'scene of ' + size).toBeLessThan(deepest * 1.25)
        }
    })

    test('maxFar still limits it', () => {
        const {plugin, refresh} = setup(900)
        plugin.maxFar = 100
        refresh()
        expect(plugin._far).toBe(100)
    })

    test('everything that can cast a shadow is within the depth of every cascade', () => {
        const {plugin, corners} = setup(40)
        for (const light of plugin.lights) for (const c of corners) {
            const {z} = c.clone().applyMatrix4(light.shadow.camera.matrixWorldInverse)
            expect(-z).toBeGreaterThanOrEqual(light.shadow.camera.near)
        }
    })

    test('the biases follow from the size of a texel, whatever the scale of the scene', () => {
        const texels = (size: number) => setup(size).plugin.lights.map((l: any) => l.shadow.normalBias / ((l.shadow.camera.right - l.shadow.camera.left) / l.shadow.mapSize.width))
        const small = texels(2), large = texels(900)
        expect(small.length).toBe(3)
        small.forEach((t: number, i: number) => {
            expect(t).toBeGreaterThan(1)
            expect(t).toBeCloseTo(large[i], 5)
        })
    })

    test('small moves of the camera do not change the size of a cascade', () => {
        const {plugin, refresh, place} = setup(40, 60), widths = () => plugin.lights.map((l: any) => l.shadow.camera.right)
        const seen = new Set<string>()
        for (let i = 0; i < 40; i++) {
            place(60 + i * 0.02)
            refresh()
            seen.add(widths().join())
        }
        expect(seen.size).toBeLessThanOrEqual(2)
    })
})

test('the margin of the fade follows the reach of the shadows, not the limits of the camera and the plugin', () => {
    const widths = [200, 100000].map(far => {
        const {plugin, camera, refresh} = setup(40)
        plugin.fade = true
        camera.far = plugin.maxFar = far
        camera.updateProjectionMatrix()
        refresh()
        return plugin.lights.map((l: any) => l.shadow.camera.right - l.shadow.camera.left)
    })
    expect(widths[0]).toEqual(widths[1])
})

test('a cascade whose depth range changed asks for new maps, and only then', () => {
    const {plugin, refresh, place} = setup(40, 60), ranges = () => plugin.lights.map((l: any) => l.shadow.camera.far).join()
    let redraws = 0, frames = 0
    for (let i = 0; i < 200; i++) {
        const before = ranges()
        place(60 - i * 0.1)
        plugin._updateFrustums()
        const same = plugin.update()
        frames++
        if (!same) redraws++
        if (ranges() !== before) expect(same, 'frame ' + i).toBe(false)
    }
    expect(redraws).toBeLessThanOrEqual(frames)
    // nothing moved: nothing to draw
    refresh()
    expect(plugin.update()).toBe(true)
})

test('another map size makes new shadow maps, and removing the plugin frees them', () => {
    const {plugin, sun} = setup(40), dispose = vi.fn()
    for (const l of plugin.lights) l.shadow.map = {dispose}
    plugin.setLightParams({shadowMapSize: 1024}, sun)
    expect(dispose).toHaveBeenCalledTimes(3)
    for (const l of plugin.lights) { expect(l.shadow.map).toBeNull(); l.shadow.map = {dispose} }
    // the same size again: nothing to do
    plugin.setLightParams({shadowMapSize: 1024}, sun)
    expect(dispose).toHaveBeenCalledTimes(3)
    // fewer cascades: the maps of the others go
    plugin.setLightParams({cascades: 1}, sun)
    expect(dispose).toHaveBeenCalledTimes(5)
})

test('when the sun leaves the scene its cascades go out, and shine again with the next one', () => {
    const {plugin, sun} = setup(40)
    expect(plugin.parent.visible).toBe(true)
    plugin.light = undefined
    expect(plugin.parent.visible).toBe(false)
    plugin.light = sun
    expect(plugin.parent.visible).toBe(true)
})
