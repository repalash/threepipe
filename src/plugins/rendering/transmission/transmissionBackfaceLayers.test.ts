/**
 * renderTransmissiveObjects (TransmissionBackfacePass): the objects are drawn on TRANSMISSION_BACKFACE_LAYER for the
 * render only, and their own layers and the camera's are restored after it, also for an object that was on that layer
 * already. No WebGL: a renderer with the parts the function uses.
 */
import {beforeAll, expect, test} from 'vitest'

let tp: any
beforeAll(async() => {
    // through the package entry: importing the pass module alone runs into an import cycle
    tp = await import('../../../index')
}, 60_000)

function fakeRenderer(onRender: () => void) {
    return {
        userData: {},
        autoClear: true,
        getRenderTarget: () => null,
        getActiveCubeFace: () => 0,
        getActiveMipmapLevel: () => 0,
        getClearColor: (c: any) => c,
        getClearAlpha: () => 1,
        setRenderTarget: () => undefined,
        setClearColor: () => undefined,
        clear: () => undefined,
        renderWithModes: (_modes: any, fn: () => void) => fn(),
        render: onRender,
    }
}

test('the objects\' and the camera\'s layers are restored, also for an object on the layer already', () => {
    const layer = tp.TRANSMISSION_BACKFACE_LAYER
    const scene = new tp.Scene()
    const camera = new tp.PerspectiveCamera()
    camera.layers.set(2)
    const onDefault = new tp.Mesh()
    const onLayer = new tp.Mesh()
    onLayer.layers.set(layer) // only on the layer of the pass
    const both = new tp.Mesh()
    both.layers.enable(layer)
    const objects = [onDefault, onLayer, both]
    const before = objects.map(o => o.layers.mask)
    let during: number[] = []
    let cameraDuring = 0
    const renderer = fakeRenderer(() => {
        during = objects.map(o => o.layers.mask)
        cameraDuring = camera.layers.mask
    })
    tp.renderTransmissiveObjects(renderer, scene, camera, objects, {}, null, 0)
    // during the render: every object on the layer, the camera on it only
    for (const mask of during) expect(mask & 1 << layer).toBe(1 << layer)
    expect(cameraDuring).toBe(1 << layer)
    // after it: as before
    expect(objects.map(o => o.layers.mask)).toEqual(before)
    expect(camera.layers.mask).toBe(1 << 2)
})
