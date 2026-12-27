/**
 * VirtualCamerasPlugin.removeCamera: the target of the camera is disposed and no longer tracked by the render manager. It
 * was only disposed, so each removed camera left one target that every later resize still resized. The target tracking is
 * RenderTargetManager's own; no WebGL.
 */
import {beforeAll, expect, test, vi} from 'vitest'

let tp: any, RenderTargetManager: any
beforeAll(async() => {
    // through the package entry first: importing a plugin module alone runs into an import cycle
    tp = await import('../../src/index')
    RenderTargetManager = (await import('../../src/rendering/RenderTargetManager')).RenderTargetManager
}, 60_000)

function setup() {
    class TestManager extends RenderTargetManager {
        isWebGL2 = true
        renderSize = new tp.Vector2(100, 50)
        renderScale = 1
        composerTarget = this.target(true)
        target(track: boolean): any {
            const target = {sizeMultiplier: 1, dispose: vi.fn(), setSize: vi.fn(), clone: (t = true) => this.target(t)}
            if (track) this.trackTarget(target)
            return target
        }
    }
    const renderManager: any = new TestManager()
    const plugin = new tp.VirtualCamerasPlugin()
    plugin._viewer = {renderManager, getPlugin: () => undefined}
    return {plugin, renderManager, tracked: () => renderManager._trackedTargets.length}
}

test('adding and removing cameras leaves no tracked target, and a resize does not touch the removed ones', () => {
    const {plugin, renderManager, tracked} = setup()
    const before = tracked()
    const targets: any[] = []
    for (let i = 0; i < 3; i++) {
        const camera = new tp.PerspectiveCamera2()
        targets.push(plugin.addCamera(camera).target)
        expect(tracked()).toBe(before + 1)
        expect(plugin.removeCamera(camera)).toBe(true)
        expect(tracked()).toBe(before)
    }
    renderManager.resizeTrackedTargets()
    expect(renderManager.composerTarget.setSize).toHaveBeenCalledTimes(1)
    for (const target of targets) {
        expect(target.dispose).toHaveBeenCalledTimes(1)
        expect(target.setSize).not.toHaveBeenCalled()
    }
})

test('removing one camera keeps the target of the others', () => {
    const {plugin, renderManager, tracked} = setup()
    const [a, b] = [new tp.PerspectiveCamera2(), new tp.PerspectiveCamera2()]
    plugin.addCamera(a)
    const kept = plugin.addCamera(b).target
    plugin.removeCamera(a)
    expect(tracked()).toBe(2) // the composer target and b's
    expect(renderManager._trackedTargets).toContain(kept)
    expect(kept.dispose).not.toHaveBeenCalled()
    expect(plugin.removeCamera(a)).toBe(false)
})

test('a target given to addCamera that the render manager does not track is disposed too', () => {
    const {plugin, renderManager, tracked} = setup()
    const camera = new tp.PerspectiveCamera2(), target = renderManager.target(false), before = tracked()
    plugin.addCamera(camera, target)
    plugin.removeCamera(camera)
    expect(target.dispose).toHaveBeenCalledTimes(1)
    expect(tracked()).toBe(before)
})
