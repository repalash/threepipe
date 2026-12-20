import {describe, expect, test} from 'vitest'
import {BoxGeometry, EventDispatcher, FrameFadePlugin, Mesh, PerspectiveCamera2, RootScene} from '../../src'

/** A viewer with what FrameFadePlugin uses: the scene, the render manager's pass and target calls, setDirty. */
function fadeViewer() {
    // the plugin listens for pointer moves on the window (the test setup's window has no events)
    const w = (globalThis as any).window
    w.addEventListener ??= () => {}
    w.removeEventListener ??= () => {}
    const camera = new PerspectiveCamera2('', undefined, undefined, 45)
    camera.position.set(0, 0, 10)
    const scene = new RootScene(camera)
    scene.flushSceneBounds()
    const viewer: any = Object.assign(new EventDispatcher<any>(), {
        scene,
        renderManager: {
            registerPass: () => {}, unregisterPass: () => {},
            getTempTarget: () => ({texture: {}}), releaseTempTarget: () => {},
            composerTarget: {texture: {colorSpace: ''}}, maxHDRIntensity: 1,
        },
        setDirty: () => {},
    })
    const plugin = new FrameFadePlugin()
    plugin.onAdded(viewer)
    return {scene, camera, plugin}
}

describe('FrameFadePlugin with deferred scene bounds', () => {
    test('a scene change fades, and the near/far refit at the next frame does not cancel the fade', () => {
        const {scene, camera, plugin} = fadeViewer()
        const far0 = camera.far
        // an object far behind the scene: the automatic near/far changes at the flush
        const m = new Mesh(new BoxGeometry(2, 2, 2))
        m.position.set(0, 0, -300)
        scene.addObject(m)
        expect(plugin.pass!.fadeTimeState).toBeGreaterThan(0)
        // what the viewer does before rendering the next frame
        expect(scene.flushSceneBounds()).toBe(true)
        expect(camera.far).not.toBe(far0)
        expect(plugin.pass!.fadeTimeState).toBeGreaterThan(0)
    })

    test('moving the camera still stops the fade', () => {
        const {scene, camera, plugin} = fadeViewer()
        scene.addObject(new Mesh(new BoxGeometry(1, 1, 1)))
        scene.flushSceneBounds()
        expect(plugin.pass!.fadeTimeState).toBeGreaterThan(0)
        camera.position.set(3, 0, 10)
        camera.setDirty()
        expect(plugin.pass!.fadeTimeState).toBe(0)
    })
})
