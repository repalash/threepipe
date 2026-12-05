/**
 * renderTransmissiveObjects (TransmissionBackfacePass): the objects are drawn on TRANSMISSION_BACKFACE_LAYER for the
 * render only, and their own layers and the camera's are restored after it, also for an object that was on that layer
 * already; and the back-face material draws only the objects the pass collected. No WebGL: a renderer with the parts
 * these use.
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

test('the back-face material draws only the objects the pass collected, not another object on its layer', () => {
    const layer = tp.TRANSMISSION_BACKFACE_LAYER
    const glass = () => new tp.MeshPhysicalMaterial({transmission: 1, thickness: 1})
    const scene = new tp.Scene()
    const camera = new tp.PerspectiveCamera()
    camera.position.set(0, 0, 5)
    const seen = new tp.Mesh(new tp.SphereGeometry(), glass())
    // on the layer of the pass only: the camera's layers exclude it, three draws it while the camera is on that layer
    const hidden = new tp.Mesh(new tp.SphereGeometry(), glass())
    hidden.layers.set(layer)
    scene.add(seen, hidden)
    const pass = new tp.TransmissionBackfacePass({createTarget: (o: any) => ({width: o.size.width, height: o.size.height, texture: {}})})
    pass.isBackfaceMaterial = () => true
    const enabled = new Map<any, number>()
    const renderer: any = fakeRenderer(() => {
        for (const object of [seen, hidden]) {
            pass.material.onBeforeRender(renderer, scene, camera, object.geometry, object, null)
            enabled.set(object, pass.material.uniforms.backfaceEnabled.value)
        }
    })
    renderer.extensions = {has: () => true}
    expect(pass.render(renderer, scene, camera, 64, 64)).toBe(true)
    expect(pass.idOf(seen)).toBe(1)
    expect(pass.idOf(hidden)).toBe(0)
    expect(enabled.get(seen)).toBe(1)
    expect(enabled.get(hidden)).toBe(0)
})
