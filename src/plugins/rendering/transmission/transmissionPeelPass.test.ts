/**
 * TransmissionPeelPass: the peel material writes only the objects the pass collected. No WebGL: a renderer with the
 * parts the pass uses.
 */
import {beforeAll, expect, test} from 'vitest'

let tp: any
beforeAll(async() => {
    // through the package entry: importing the pass module alone runs into an import cycle
    tp = await import('../../../index')
}, 60_000)

test('the peel material draws only the objects the pass collected, not another object on its layer', () => {
    const glass = () => new tp.MeshPhysicalMaterial({transmission: 1, thickness: 1})
    const scene = new tp.Scene()
    const camera = new tp.PerspectiveCamera()
    camera.position.set(0, 0, 5)
    const seen = new tp.Mesh(new tp.SphereGeometry(), glass())
    // on the layer of the pass only: the camera's layers exclude it, three draws it while the camera is on that layer
    const hidden = new tp.Mesh(new tp.SphereGeometry(), glass())
    hidden.layers.set(tp.TRANSMISSION_BACKFACE_LAYER)
    scene.add(seen, hidden)
    const pass = new tp.TransmissionPeelPass({
        createTarget: (o: any) => ({width: o.size.width, height: o.size.height, texture: {}, viewport: new tp.Vector4(), setSize: () => undefined}),
        disposeTarget: () => undefined,
    })
    pass.isPeeledMaterial = () => true
    const enabled = new Map<any, number>()
    const renderer: any = {
        userData: {},
        autoClear: true,
        extensions: {has: () => true},
        capabilities: {isWebGL2: true},
        getRenderTarget: () => null,
        getActiveCubeFace: () => 0,
        getActiveMipmapLevel: () => 0,
        getClearColor: (c: any) => c,
        getClearAlpha: () => 1,
        setRenderTarget: () => undefined,
        setClearColor: () => undefined,
        clear: () => undefined,
        renderWithModes: (_modes: any, fn: () => void) => fn(),
        render: (_scene: any, _camera: any) => {
            if (_scene !== scene) return // the copy into the atlas
            for (const object of [seen, hidden]) {
                pass.material.onBeforeRender(renderer, scene, camera, object.geometry, object, null)
                enabled.set(object, pass.material.uniforms.peelEnabled.value)
            }
        },
    }
    expect(pass.render(renderer, scene, camera, 64, 64)).toBe(true)
    expect(pass.peels(seen)).toBe(true)
    expect(pass.peels(hidden)).toBe(false)
    expect(enabled.get(seen)).toBe(1)
    expect(enabled.get(hidden)).toBe(0)
})
