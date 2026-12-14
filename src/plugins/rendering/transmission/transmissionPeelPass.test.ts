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
    const renderer: any = fakeRenderer(scene, () => {
        for (const object of [seen, hidden]) {
            pass.material.onBeforeRender(renderer, scene, camera, object.geometry, object, null)
            enabled.set(object, pass.material.uniforms.peelEnabled.value)
        }
    })
    expect(pass.render(renderer, scene, camera, 64, 64)).toBe(true)
    expect(pass.peels(seen)).toBe(true)
    expect(pass.peels(hidden)).toBe(false)
    expect(enabled.get(seen)).toBe(1)
    expect(enabled.get(hidden)).toBe(0)
})

test('the peel material displaces as the material of each object, and compiles it in only while one has a map', () => {
    const scene = new tp.Scene()
    const camera = new tp.PerspectiveCamera()
    camera.position.set(0, 0, 5)
    const map = new tp.Texture()
    map.repeat.set(2, 3)
    const displaced = new tp.Mesh(new tp.SphereGeometry(), new tp.MeshPhysicalMaterial({transmission: 1, thickness: 1, displacementMap: map, displacementScale: 0.5, displacementBias: 0.1}))
    const plain = new tp.Mesh(new tp.SphereGeometry(), new tp.MeshPhysicalMaterial({transmission: 1, thickness: 1}))
    scene.add(displaced, plain)
    const pass = new tp.TransmissionPeelPass({
        createTarget: (o: any) => ({width: o.size.width, height: o.size.height, texture: {}, viewport: new tp.Vector4(), setSize: () => undefined}),
        disposeTarget: () => undefined,
    })
    pass.isPeeledMaterial = () => true
    const drawn = new Map<any, any>()
    const renderer: any = fakeRenderer(scene, () => {
        for (const object of scene.children.filter((o: any) => o.visible)) {
            pass.material.onBeforeRender(renderer, scene, camera, object.geometry, object, null)
            const u = pass.material.uniforms
            drawn.set(object, {map: u.displacementMap.value, scale: u.displacementScale.value, bias: u.displacementBias.value, transform: u.displacementMapTransform.value.clone()})
        }
    })

    expect(pass.render(renderer, scene, camera, 64, 64)).toBe(true)
    expect(pass.material.defines.USE_DISPLACEMENTMAP).toBeDefined()
    expect(drawn.get(displaced)).toMatchObject({map, scale: 0.5, bias: 0.1})
    expect(drawn.get(displaced).transform.elements).toEqual(map.matrix.elements)
    expect(drawn.get(plain)).toMatchObject({map: null, scale: 0, bias: 0})

    const version = pass.material.version
    pass.render(renderer, scene, camera, 64, 64)
    expect(pass.material.version).toBe(version) // the same objects: no recompile

    // the bounds (the sphere of the box) hold the displaced surface: radius 1, displaced by up to 0.6
    expect(pass.bounds.radius).toBeCloseTo(1.6 * Math.sqrt(3))

    displaced.visible = false
    pass.render(renderer, scene, camera, 64, 64)
    expect(pass.material.defines.USE_DISPLACEMENTMAP).toBeUndefined() // no displaced object: compiled out
    expect(pass.bounds.radius).toBeCloseTo(Math.sqrt(3))
    expect(pass.material.version).toBeGreaterThan(version)
})

// a renderer with the parts the pass uses; `draw` runs for the render of the scene (not the copy into the atlas)
function fakeRenderer(scene: any, draw: () => void): any {
    return {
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
        render: (_scene: any) => {
            if (_scene === scene) draw()
        },
    }
}
