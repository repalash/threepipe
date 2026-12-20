/**
 * The pool of temporary targets of RenderTargetManager: a target released into a full pool is disposed, and the manager
 * keeps no reference to it. It stayed in the list of temporary targets until the manager was disposed. No WebGL.
 */
import {beforeAll, expect, test, vi} from 'vitest'

let tp: any, RenderTargetManager: any
beforeAll(async() => {
    tp = await import('../../src/index')
    RenderTargetManager = (await import('../../src/rendering/RenderTargetManager')).RenderTargetManager
}, 60_000)

test('a temporary target released into a full pool is disposed and forgotten', () => {
    class TestManager extends RenderTargetManager {
        isWebGL2 = true
        renderSize = new tp.Vector2(100, 50)
        renderScale = 1
        createTarget(): any {
            const target = {texture: new tp.Texture(), dispose: vi.fn()}
            this.trackTarget(target)
            return target
        }
    }
    const manager: any = new TestManager()
    const count = manager.maxTempPerKey + 4
    const targets = Array.from({length: count}, () => manager.getTempTarget({sizeMultiplier: 1}))
    expect(manager._trackedTempTargets.length).toBe(count)
    targets.forEach(t => manager.releaseTempTarget(t))

    const disposed = targets.filter(t => t.dispose.mock.calls.length > 0)
    expect(disposed.length).toBeGreaterThan(0)
    for (const list of [manager._trackedTargets, manager._trackedTempTargets]) {
        expect(list.length).toBe(count - disposed.length)
        for (const t of disposed) expect(list).not.toContain(t)
    }
    // the pooled ones are reused
    expect(targets).toContain(manager.getTempTarget({sizeMultiplier: 1}))
})
