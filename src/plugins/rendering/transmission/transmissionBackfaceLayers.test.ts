/**
 * renderTransmissiveObjects (TransmissionBackfacePass): the objects are drawn on TRANSMISSION_BACKFACE_LAYER for the
 * render only, and their own layers and the camera's are restored after it, also for an object that was on that layer
 * already; the back-face material draws only the objects the pass collected, and displaces as their materials. No WebGL: a renderer with the parts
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

test('a mesh of the scene already on the layer but not in the list leaves it for the render (any material)', () => {
    const layer = tp.TRANSMISSION_BACKFACE_LAYER
    const scene = new tp.Scene()
    const camera = new tp.PerspectiveCamera()
    const listed = new tp.Mesh()
    // on the layer of the pass only (the camera's layers exclude it), and on it and layer 0
    const onLayer = new tp.Mesh()
    onLayer.layers.set(layer)
    const both = new tp.Mesh()
    both.layers.enable(layer)
    const light = new tp.PointLight()
    light.layers.set(layer) // lights are not drawn: left as they are
    scene.add(listed, onLayer, both, light)
    let during: number[] = []
    const renderer = fakeRenderer(() => {
        during = [listed, onLayer, both, light].map(o => o.layers.mask & 1 << layer)
    })
    tp.renderTransmissiveObjects(renderer, scene, camera, [listed], {}, null, 0)
    expect(during).toEqual([1 << layer, 0, 0, 1 << layer])
    expect(onLayer.layers.mask).toBe(1 << layer)
    expect(both.layers.mask).toBe(1 | 1 << layer)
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

test('the back-face material displaces as the material of each object, and compiles it in only while one has a map', () => {
    const scene = new tp.Scene()
    const camera = new tp.PerspectiveCamera()
    camera.position.set(0, 0, 5)
    const map = new tp.Texture()
    map.repeat.set(2, 3)
    const displaced = new tp.Mesh(new tp.SphereGeometry(), new tp.MeshPhysicalMaterial({transmission: 1, thickness: 1, displacementMap: map, displacementScale: 0.5, displacementBias: 0.1}))
    const plain = new tp.Mesh(new tp.SphereGeometry(), new tp.MeshPhysicalMaterial({transmission: 1, thickness: 1}))
    scene.add(displaced, plain)
    const pass = new tp.TransmissionBackfacePass({createTarget: (o: any) => ({width: o.size.width, height: o.size.height, texture: {}})})
    pass.isBackfaceMaterial = () => true
    const drawn = new Map<any, any>()
    const renderer: any = fakeRenderer(() => {
        for (const object of scene.children.filter((o: any) => o.visible)) {
            pass.material.onBeforeRender(renderer, scene, camera, object.geometry, object, null)
            const u = pass.material.uniforms
            drawn.set(object, {map: u.displacementMap.value, scale: u.displacementScale.value, bias: u.displacementBias.value, transform: u.displacementMapTransform.value.clone()})
        }
    })
    renderer.extensions = {has: () => true}

    expect(pass.render(renderer, scene, camera, 64, 64)).toBe(true)
    expect(pass.material.defines.USE_DISPLACEMENTMAP).toBeDefined()
    expect(drawn.get(displaced)).toMatchObject({map, scale: 0.5, bias: 0.1})
    expect(drawn.get(displaced).transform.elements).toEqual(map.matrix.elements)
    expect(map.matrix.elements[0]).toBe(2) // updated from the repeat
    expect(drawn.get(plain)).toMatchObject({map: null, scale: 0, bias: 0})

    // the same objects again: no recompile
    const version = pass.material.version
    pass.render(renderer, scene, camera, 64, 64)
    expect(pass.material.version).toBe(version)

    // no displaced object in the view: compiled out
    displaced.visible = false
    pass.render(renderer, scene, camera, 64, 64)
    expect(pass.material.defines.USE_DISPLACEMENTMAP).toBeUndefined()
    expect(pass.material.version).toBeGreaterThan(version)
})

test('the back-face material clips each object with the local clipping planes of its material', () => {
    const scene = new tp.Scene()
    const camera = new tp.PerspectiveCamera()
    camera.position.set(0, 0, 5)
    const planes = [new tp.Plane(new tp.Vector3(0, -1, 0), 0)]
    const clipped = new tp.Mesh(new tp.SphereGeometry(), new tp.MeshPhysicalMaterial({transmission: 1, thickness: 1, clippingPlanes: planes, clipIntersection: true}))
    const plain = new tp.Mesh(new tp.SphereGeometry(), new tp.MeshPhysicalMaterial({transmission: 1, thickness: 1}))
    scene.add(clipped, plain)
    const pass = new tp.TransmissionBackfacePass({createTarget: (o: any) => ({width: o.size.width, height: o.size.height, texture: {}})})
    pass.isBackfaceMaterial = () => true
    const drawn = new Map<any, any>()
    let resets = 0
    const renderer: any = fakeRenderer(() => {
        for (const object of [clipped, plain]) {
            pass.material.onBeforeRender(renderer, scene, camera, object.geometry, object, null)
            drawn.set(object, {planes: pass.material.clippingPlanes, intersection: pass.material.clipIntersection})
        }
    })
    renderer.extensions = {has: () => true}
    renderer.resetCurrentMaterial = () => resets++
    expect(pass.render(renderer, scene, camera, 64, 64)).toBe(true)
    expect(drawn.get(clipped)).toEqual({planes, intersection: true})
    expect(drawn.get(plain)).toEqual({planes: null, intersection: false})
    expect(resets).toBe(2) // the planes are projected again for each draw
})

test('the back-face material cuts what the material of each object cuts (alphaTest with map and alphaMap, alphaHash)', () => {
    const scene = new tp.Scene()
    const camera = new tp.PerspectiveCamera()
    camera.position.set(0, 0, 5)
    const map = new tp.Texture()
    map.repeat.set(2, 2)
    const alphaMap = new tp.Texture()
    alphaMap.channel = 1
    const cut = new tp.Mesh(new tp.SphereGeometry(), new tp.MeshPhysicalMaterial({transmission: 1, thickness: 1, map, alphaMap, alphaTest: 0.5, opacity: 0.8}))
    const hashed = new tp.Mesh(new tp.SphereGeometry(), new tp.MeshPhysicalMaterial({transmission: 1, thickness: 1, map, alphaHash: true}))
    const plain = new tp.Mesh(new tp.SphereGeometry(), new tp.MeshPhysicalMaterial({transmission: 1, thickness: 1, map}))
    scene.add(cut, hashed, plain)
    const pass = new tp.TransmissionBackfacePass({createTarget: (o: any) => ({width: o.size.width, height: o.size.height, texture: {}})})
    pass.isBackfaceMaterial = () => true
    const drawn = new Map<any, any>()
    const renderer: any = fakeRenderer(() => {
        for (const object of scene.children) {
            pass.material.onBeforeRender(renderer, scene, camera, object.geometry, object, null)
            const m = pass.material, u = m.uniforms
            drawn.set(object, {
                alphaTest: m.alphaTest, alphaHash: m.alphaHash, uAlphaTest: u.alphaTest.value, opacity: u.opacity.value,
                map: u.map.value, alphaMap: u.alphaMap.value, mapTransform: u.mapTransform.value.elements[0],
                defines: {...m.defines}, version: m.version,
            })
        }
    })
    renderer.extensions = {has: () => true}
    pass.render(renderer, scene, camera, 64, 64)
    expect(drawn.get(cut)).toMatchObject({alphaTest: 0.5, alphaHash: false, uAlphaTest: 0.5, opacity: 0.8, map, alphaMap, mapTransform: 2})
    expect(drawn.get(cut).defines).toMatchObject({USE_MAP: '', MAP_UV: 'uv', USE_ALPHAMAP: '', ALPHAMAP_UV: 'uv1', USE_UV1: ''})
    expect(drawn.get(hashed)).toMatchObject({alphaTest: 0, alphaHash: true, map, alphaMap: null})
    expect(drawn.get(hashed).defines.USE_ALPHAMAP).toBeUndefined()
    // no cut: no textures, and the program of the material without them
    expect(drawn.get(plain)).toMatchObject({alphaTest: 0, alphaHash: false, map: null, alphaMap: null})
    expect(drawn.get(plain).defines.USE_MAP).toBeUndefined()
    // only plain glass: the program stays from draw to draw
    scene.remove(cut, hashed)
    pass.render(renderer, scene, camera, 64, 64)
    const version = pass.material.version
    pass.render(renderer, scene, camera, 64, 64)
    expect(pass.material.version).toBe(version)
})

test('the back-face material is flat shaded for a flat-shaded material, and recompiles only on a change', () => {
    const scene = new tp.Scene()
    const camera = new tp.PerspectiveCamera()
    camera.position.set(0, 0, 5)
    const flat = new tp.Mesh(new tp.SphereGeometry(), new tp.MeshPhysicalMaterial({transmission: 1, thickness: 1, flatShading: true}))
    const smooth = new tp.Mesh(new tp.SphereGeometry(), new tp.MeshPhysicalMaterial({transmission: 1, thickness: 1}))
    scene.add(flat, smooth)
    const pass = new tp.TransmissionBackfacePass({createTarget: (o: any) => ({width: o.size.width, height: o.size.height, texture: {}})})
    pass.isBackfaceMaterial = () => true
    const drawn = new Map<any, boolean>()
    const renderer: any = fakeRenderer(() => {
        for (const object of scene.children) {
            pass.material.onBeforeRender(renderer, scene, camera, object.geometry, object, null)
            drawn.set(object, pass.material.flatShading)
        }
    })
    renderer.extensions = {has: () => true}
    pass.render(renderer, scene, camera, 64, 64)
    expect(drawn.get(flat)).toBe(true)
    expect(drawn.get(smooth)).toBe(false)
    scene.remove(flat)
    pass.render(renderer, scene, camera, 64, 64)
    const version = pass.material.version
    pass.render(renderer, scene, camera, 64, 64)
    expect(pass.material.version).toBe(version)
})

test('a render nested in another (back faces from inside the raw render) restores the clear colour of each caller', () => {
    const scene = new tp.Scene()
    const camera = new tp.PerspectiveCamera()
    const clear = new tp.Color(0x123456)
    let nested = false
    const renderer: any = fakeRenderer(() => {
        if (nested) return
        nested = true
        tp.renderTransmissiveObjects(renderer, scene, camera, [new tp.Mesh()], {}, null, 0, 0x00ff00)
    })
    renderer.getClearColor = (c: any) => c.copy(clear)
    renderer.setClearColor = (c: any) => clear.set(c)
    tp.renderTransmissiveObjects(renderer, scene, camera, [new tp.Mesh()], {}, null, 0)
    expect(clear.getHex()).toBe(0x123456)
})
