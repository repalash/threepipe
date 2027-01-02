import {describe, expect, test} from 'vitest'
import {captureVisualFrame, unpackVisualGBuffer} from './captureVisualFrame'
import {compareVisualFrames, compareVisualSequences, compareVisualViews, VisualFrame} from './visual-validation'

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

/** Opaque grey pixels, one row per frame */
function gray(...rows: number[][]): VisualFrame[] {
    return rows.map(row => ({width: row.length, height: 1, data: Uint8Array.from(row.flatMap(v => [v, v, v, 255]))}))
}

describe('visual sequences', () => {
    test('shared motion and a constant offset cancel, each is no flicker', () => {
        const a = gray([10, 200], [200, 10], [10, 200])
        const b = gray([15, 205], [205, 15], [15, 205])
        expect(compareVisualSequences(a, b).metrics).toMatchObject({passed: true, flicker: 0, regions: []})
        expect(compareVisualFrames(a[0], b[0]).metrics.passed).toBe(false)
    })

    test('is the RMS of the finite differences (tPSNR)', () => {
        const a = gray([50, 50], [60, 50], [70, 50]), b = gray([50, 50], [64, 50], [70, 53])
        const {metrics} = compareVisualSequences(a, b)
        // Changes of 4, 0 and then -4, 3
        expect(metrics.steps.map(s => s.flicker)).toEqual([Math.sqrt(8), Math.sqrt(12.5)])
        expect(metrics.flicker).toBeCloseTo(Math.sqrt(41 / 4), 12)
        expect(metrics.worst).toBe(metrics.steps[1])
        expect(metrics.worst).toMatchObject({frame: 2, changedPixels: 2, changedFraction: 1})
    })

    test('flicker too small for each still is found', () => {
        const a = gray([100], [100], [100]), b = gray([102], [98], [102])
        a.forEach((f, i) => expect(compareVisualFrames(f, b[i], {color: 2}).metrics.passed).toBe(true))
        expect(compareVisualSequences(a, b, {color: 2}).metrics.passed).toBe(false)
        expect(compareVisualSequences(a, b, {color: 4}).metrics.passed).toBe(true)
        expect(compareVisualSequences(a, b, {color: 4, maxFlicker: 3.9}).metrics.passed).toBe(false)
    })

    test('a pop in one frame cannot be averaged away by a long sequence', () => {
        const row = Array(10).fill(0), a = Array.from({length: 200}, () => gray(row)[0]), b = [...a]
        b[120] = gray([90, ...row.slice(1)])[0]
        const {metrics} = compareVisualSequences(a, b, {maxChangedFraction: 0.05})
        expect(metrics.passed).toBe(false)
        expect(metrics.steps.filter(s => s.flicker).map(s => s.frame)).toEqual([120, 121])
        expect(metrics.worst.frame).toBe(120)
        expect(metrics.regions).toEqual([{x: 0, y: 0, width: 1, height: 1, pixels: 1}])
    })

    test('a single reference frame is a still', () => {
        const [still] = gray([40, 40]), b = gray([40, 40], [42, 40], [40, 40])
        expect(compareVisualSequences([still], b)).toEqual(compareVisualSequences([still, still, still], b))
    })

    test('transparent RGB is ignored, a change of alpha is not', () => {
        const a = [frame(0), frame(0)], b = [frame(0), frame(0)]
        b[1].data[0] = 255
        expect(compareVisualSequences(a, b).metrics).toMatchObject({passed: true, flicker: 0})
        expect(compareVisualSequences(a, [frame(0), frame(9)]).metrics.passed).toBe(false)
    })

    test('the heatmap has the RMS of each pixel, magnified', () => {
        const a = gray([0, 0, 0], [0, 0, 0]), b = gray([0, 0, 0], [0, 10, 100])
        const heat = (gain?: number) => [...compareVisualSequences(a, b, {gain}).heatmap]
        expect(heat(5)).toEqual([0, 0, 0, 255, 150, 0, 0, 255, 255, 255, 255, 255])
        expect(heat(10).slice(4, 8)).toEqual([255, 45, 0, 255])
        expect(compareVisualSequences(a, b, {gain: 5}).metrics).toEqual(compareVisualSequences(a, b, {gain: 10}).metrics)
    })

    test('rejects sequences that do not match', () => {
        const a = gray([0], [0]), camera = Array(32).fill(0)
        expect(() => compareVisualSequences(a, gray([0], [0], [0]))).toThrow(/length/)
        expect(() => compareVisualSequences([a[0]], [a[0]])).toThrow(/length/)
        expect(() => compareVisualSequences([], a)).toThrow(/length/)
        expect(() => compareVisualSequences(a, [a[0], gray([0, 0])[0]])).toThrow(/sizes/)
        expect(() => compareVisualSequences(a, a.map(f => ({...f, camera})))).toThrow(/camera/)
        const moved = [{...a[0], camera}, {...a[1], camera: camera.map(() => 1)}]
        expect(() => compareVisualSequences(a.map(f => ({...f, camera})), moved)).toThrow(/cameras differ/)
        expect(() => compareVisualSequences(a, a, {maxFlicker: -1})).toThrow(/tolerance/)
    })
})
