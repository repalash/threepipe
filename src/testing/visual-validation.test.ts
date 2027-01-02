import {describe, expect, test} from 'vitest'
import {captureVisualFrame, unpackVisualGBuffer} from './captureVisualFrame'
import {compareVisualFrames, compareVisualViews, VisualFrame} from './visual-validation'

function frame(...alpha: number[]): VisualFrame {
    const data = new Uint8Array(alpha.length * 4)
    alpha.forEach((v, i) => data[i * 4 + 3] = v)
    return {width: alpha.length, height: 1, data}
}

describe('visual validation', () => {
    test('transparent RGB is ignored, empty silhouettes agree', () => {
        const a = frame(0), b = frame(0)
        a.data[0] = 255
        expect(compareVisualFrames(a, b).metrics).toMatchObject({passed: true, iou: 1, regions: []})
    })

    test('counts both directions of silhouette change once and gates IoU independently', () => {
        const a = frame(255, 255, 0), b = frame(0, 255, 255)
        const diff = compareVisualFrames(a, b, {maxChangedFraction: 1, minIoU: 0.5})
        expect(diff.metrics).toMatchObject({passed: false, iou: 1 / 3, added: 1, missing: 1, changedPixels: 2, colorPixels: 2})
        expect(diff.heatmap.slice(0, 4)).not.toEqual(diff.heatmap.slice(8))
    })

    test('explicit masks override alpha and exclude missing surfaces from geometry counts', () => {
        const a = {...frame(255, 255), mask: Uint8Array.of(1, 1), depth: Float32Array.of(0, 0), materialIds: Uint8Array.of(1, 1)}
        const b = {...a, mask: Uint8Array.of(1, 0), depth: Float32Array.of(0.25, 1), materialIds: Uint8Array.of(2, 2)}
        expect(compareVisualFrames(a, b).metrics).toMatchObject({iou: 0.5, depthPixels: 1, materialPixels: 1, colorPixels: 0, changedPixels: 2})
        expect(compareVisualFrames(a, b, {depth: 0.25}).metrics.depthPixels).toBe(0)
    })

    test('applies angular and color tolerances before the frame budget', () => {
        const a = {...frame(255, 255), normals: Float32Array.of(0, 0, 1, 0, 0, 1)}
        const b = {...frame(255, 255), normals: Float32Array.of(1, 0, 0, 0, 0, 1)}
        b.data[4] = 8
        const options = {color: 8, normalDegrees: 89, maxChangedFraction: 0.5}
        expect(compareVisualFrames(a, b, options).metrics).toMatchObject({passed: true, normalPixels: 1, colorPixels: 0, changedFraction: 0.5})
        expect(compareVisualFrames(a, b, {...options, color: 7}).metrics.passed).toBe(false)
        expect(compareVisualFrames(a, b, {...options, normalDegrees: 90}).metrics.normalPixels).toBe(0)
    })

    test('ranks components without wrapping across row boundaries', () => {
        const a = {...frame(0, 0, 255, 255, 255, 0), width: 3, height: 2}
        const b = {...a, data: new Uint8Array(24)}
        expect(compareVisualFrames(a, b).metrics.regions).toEqual([
            {x: 0, y: 1, width: 2, height: 1, pixels: 2},
            {x: 2, y: 0, width: 1, height: 1, pixels: 1},
        ])
    })

    test('rejects misregistration, truncated inputs, missing layers and invalid thresholds', () => {
        const a = frame(255), camera = Array(32).fill(0)
        expect(() => compareVisualFrames(a, frame(255, 255))).toThrow(/sizes/)
        expect(() => compareVisualFrames(a, {...a, mask: new Uint8Array()})).toThrow(/length/)
        expect(() => compareVisualFrames(a, {...a, mask: Uint8Array.of(0)})).toThrow(/mask/)
        expect(() => compareVisualFrames({...a, camera}, {...a, camera: camera.map(() => 1)})).toThrow(/camera/)
        expect(() => compareVisualFrames(a, a, {color: NaN})).toThrow(/tolerance/)
        expect(() => compareVisualFrames(a, a, {minIoU: 2})).toThrow(/tolerance/)
    })

    test('a single changed or absent view cannot be averaged away', () => {
        const front = frame(255), back = frame(0)
        const report = compareVisualViews({front, back}, {back: front, front})
        expect(report.passed).toBe(false)
        expect(report.views.map(v => v.metrics.passed)).toEqual([true, false])
        expect(() => compareVisualViews({front}, {back})).toThrow(/view/)
        expect(() => compareVisualViews({}, {})).toThrow(/view/)
    })

    test('flips both G-buffer attachments and preserves the far plane', () => {
        const bytes = Uint8Array.of(255, 255, 255, 255, 255, 0, 255, 255, 127, 128, 128, 128, 0, 0, 128, 128)
        const flags = Uint8Array.of(0, 0, 0, 0, 0, 0, 7, 0, 0, 0, 19, 0, 0, 0, 0, 0)
        const result = unpackVisualGBuffer(2, 2, bytes, flags)
        expect([...result.mask]).toEqual([1, 1, 0, 1])
        expect(result.depth[0]).toBeCloseTo(0.25, 4)
        expect(result.depth[3]).toBe(1)
        expect(result.normals[2]).toBeCloseTo(1, 3)
        expect(result.normals[11]).toBe(-1)
        expect(result.materialIds).toEqual(Uint8Array.of(19, 0, 0, 7))
        expect(unpackVisualGBuffer(2, 2, bytes).materialIds).toBeUndefined()
    })

    test.each([false, true])('rejects stale data when no render occurs (postFrame %s)', async(completed) => {
        const viewer = {
            scene: {mainCamera: {visible: true}}, renderEnabled: true, setDirty() {}, nextFrame: async() => completed,
            renderManager: {defaultRenderToScreen: true, totalFrameCount: 1},
        }
        await expect(captureVisualFrame(viewer as Parameters<typeof captureVisualFrame>[0])).rejects.toThrow(/interrupted/)
    })
})
