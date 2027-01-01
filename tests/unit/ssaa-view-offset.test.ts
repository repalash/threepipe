/**
 * SSAAPlugin's jitter on a camera that already shows a part of a larger view (setViewOffset: a lens shift, a tile of
 * a larger render): the jittered frame is that part moved by the sample, and the part is back after the render.
 * The jitter used to replace the view and then clear it, so the offset was gone from every jittered frame.
 */
import {beforeAll, describe, expect, test} from 'vitest'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

const size = {width: 800, height: 400}

function jitter(camera: any, frame: number) {
    const plugin = new tp.SSAAPlugin() as any
    plugin._jitter(camera, size, frame, false)
    return () => plugin._clearJitter(camera)
}

describe('SSAAPlugin jitter keeps a view offset', () => {
    for (const [name, make] of [
        ['perspective', () => new tp.PerspectiveCamera(40, 2, 0.1, 100)],
        ['orthographic', () => new tp.OrthographicCamera(-2, 2, 1, -1, 0.1, 100)],
    ] as const) {
        test(name, () => {
            const shifted = make()
            shifted.setViewOffset(2, 1, 0.3, -0.2, 2, 1) // a lens shift: 15% across, 20% up
            const before = shifted.projectionMatrix.clone()

            const clear = jitter(shifted, 1)
            const jittered = shifted.projectionMatrix.clone()
            // the same jitter on a camera without the shift, then the shift added: the jitter is a translation in
            // clip space, so it is the difference between the jittered and the plain projection
            const plain = make()
            const plainBefore = plain.projectionMatrix.clone()
            const clearPlain = jitter(plain, 1)
            for (const i of [8, 9, 12, 13]) { // the offset terms (perspective: 8, 9; orthographic: 12, 13)
                const sampleShift = plain.projectionMatrix.elements[i] - plainBefore.elements[i]
                expect(jittered.elements[i]).toBeCloseTo(before.elements[i] + sampleShift, 6)
            }
            clearPlain()

            clear()
            expect(shifted.view?.enabled).toBe(true)
            expect(shifted.projectionMatrix.elements).toEqual(before.elements)
            expect(shifted.userData.__viewBeforeJitter).toBeUndefined()
        })
    }

    test('an autoAspect camera with a view of another shape is not marked dirty by the jitter (Codex)', () => {
        const canvas = {clientWidth: 1000, clientHeight: 639} as HTMLCanvasElement
        const camera = new tp.PerspectiveCamera2('', canvas)
        camera.setViewOffset(500, 500, 100, 0, 500, 500) // a square tile of a wider image
        camera.updateProjectionMatrix()
        const before = camera.projectionMatrix.clone()
        const aspect = camera.aspect
        let dirty = 0
        camera.addEventListener('cameraUpdate' as any, () => dirty++)
        const setDirty = camera.setDirty.bind(camera)
        camera.setDirty = (...a: any[]) => { dirty++; return setDirty(...a) }
        for (let frame = 1; frame < 5; frame++) jitter(camera, frame)()
        expect(dirty).toBe(0)
        expect(camera.aspect).toBe(aspect)
        expect(camera.view!.offsetX).toBe(100)
        expect(camera.projectionMatrix.elements).toEqual(before.elements)
    })

    test('a camera without a view offset has none after the jitter, as before', () => {
        const camera = new tp.PerspectiveCamera(40, 2, 0.1, 100)
        const before = camera.projectionMatrix.clone()
        jitter(camera, 1)()
        expect(camera.view === null || !camera.view.enabled).toBe(true)
        expect(camera.projectionMatrix.elements).toEqual(before.elements)
    })
})
