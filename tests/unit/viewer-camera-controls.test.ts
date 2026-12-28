// ThreeViewer updates the controls of the main camera after each frame: not when they are disabled (their target is stale,
// so the camera would never rest), but a turntable (autoRotate) that the user cannot move keeps turning.
import {beforeAll, describe, expect, it, vi} from 'vitest'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
}, 60_000)

function updates(controls: any, {canUserInteract = true, delta = undefined as number | undefined} = {}) {
    const update = vi.fn()
    const viewer = {
        _scene: {mainCamera: {canUserInteract, controls: controls && {...controls, update}}},
        getPlugin: () => ({postFrameConvergedRecordingDelta: () => delta}),
    }
    ;(tp.ThreeViewer.prototype as any)._updateCameraControls.call(viewer)
    return update.mock.calls.length
}

describe('camera controls after a frame', () => {
    it('are updated while enabled', () => {
        expect(updates({enabled: true})).toBe(1)
        expect(updates({})).toBe(1) // controls without the property
    })
    it('are not updated while disabled', () => {
        expect(updates({enabled: false})).toBe(0)
        expect(updates({enabled: false, autoRotate: false})).toBe(0)
    })
    it('are updated while disabled with autoRotate', () => {
        expect(updates({enabled: false, autoRotate: true})).toBe(1)
    })
    it('are not updated when the user cannot interact, or while a recording waits for convergence', () => {
        expect(updates({enabled: true, autoRotate: true}, {canUserInteract: false})).toBe(0)
        expect(updates({enabled: true}, {delta: 0})).toBe(0)
        expect(updates(undefined)).toBe(0)
    })
})
