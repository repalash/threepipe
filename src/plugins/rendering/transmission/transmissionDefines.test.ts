/**
 * The defines the TransmissionPlugin sets on a transmissive material before each draw: set once, then stable, also
 * when the camera's updateShaderProperties writes PERSPECTIVE_CAMERA on the same material (another extension with the
 * camera in its updaters), so the material is not recompiled on every draw. No WebGL.
 */
import {beforeAll, expect, test} from 'vitest'

let tp: any
beforeAll(async() => {
    // through the package entry: importing the plugin module alone runs into an import cycle
    tp = await import('../../../index')
}, 60_000)

test.each(['PerspectiveCamera2', 'OrthographicCamera2'])('the defines stay the same between draws, with the updaters of a %s', (cameraType) => {
    const camera = new tp[cameraType]()
    const plugin = new tp.TransmissionPlugin()
    plugin._viewer = {scene: {mainCamera: camera, renderCamera: camera}, getPlugin: () => undefined, setDirty: () => undefined}
    const material = new tp.PhysicalMaterial({transmission: 1, thickness: 1})
    const object = new tp.Mesh(new tp.BoxGeometry(), material)
    const renderer = {userData: {}}
    const draw = () => {
        camera.updateShaderProperties({defines: material.defines, uniforms: {}})
        plugin.refractionExtension.onObjectRender(object, material, renderer)
    }
    draw()
    expect(material.defines.PERSPECTIVE_CAMERA).toBe(cameraType === 'PerspectiveCamera2' ? '1' : '0')
    const version = material.version
    draw()
    draw()
    expect(material.version).toBe(version)
})

test('the depth uniforms and the camera type are of the camera of this render (a virtual camera), not the main one', () => {
    const main = new tp.PerspectiveCamera2()
    const virtual = new tp.OrthographicCamera2()
    virtual.near = 0.5
    virtual.far = 50
    virtual.updateProjectionMatrix()
    const plugin = new tp.TransmissionPlugin()
    plugin._viewer = {scene: {mainCamera: main, renderCamera: virtual}, getPlugin: () => undefined, setDirty: () => undefined}
    expect(plugin.perspectiveCamera).toBe(false)
    const uniforms = {tNormalDepth: {value: null}, cameraNearFar: {value: new tp.Vector2()}, projection: {value: new tp.Matrix4()}}
    plugin.updateDepthUniforms(uniforms)
    expect(uniforms.cameraNearFar.value.toArray()).toEqual([0.5, 50])
    expect(uniforms.projection.value.equals(virtual.projectionMatrix)).toBe(true)
})

test('a material with plugins disabled is not denoised (its raw render is its shaded colour) and follows no rays', () => {
    const plugin = new tp.TransmissionPlugin()
    // the parts of a viewer that onAdded uses
    plugin.onAdded({materialManager: {registerMaterialExtension: () => undefined}, renderManager: {renderPass: {}},
        addEventListener: () => undefined, removeEventListener: () => undefined, setDirty: () => undefined, getPlugin: () => undefined})
    const rough = () => new tp.PhysicalMaterial({transmission: 1, thickness: 1, roughness: 0.5})
    const on = rough(), off = rough()
    off.userData.pluginsDisabled = true
    expect(plugin.refractionDefines(off, {userData: {}}).model).toBe(0)
    expect(plugin._denoisePass.isDenoisedMaterial(on)).toBe(true)
    expect(plugin._denoisePass.isDenoisedMaterial(off)).toBe(false)
    // nor a ray-following model: the glass behind it is refreshed into what it samples (no group of the sorter)
    for (const model of ['traced', 'peeled', 'backface'] as const) {
        plugin.refractionModel = model
        expect([plugin.tracer.isTracedMaterial(on), plugin._peelPass.isPeeledMaterial(on), plugin._backfacePass.isBackfaceMaterial(on)].filter(Boolean)).toHaveLength(1)
        expect([plugin.tracer.isTracedMaterial(off), plugin._peelPass.isPeeledMaterial(off), plugin._backfacePass.isBackfaceMaterial(off)].filter(Boolean)).toHaveLength(0)
    }
    plugin.refractionModel = 'peeled'
    plugin._peelPass.peels = () => true
    expect(plugin._groupOf(new tp.Mesh(new tp.BoxGeometry(), on))).toBe('peeled')
    expect(plugin._groupOf(new tp.Mesh(new tp.BoxGeometry(), off))).toBe(undefined)
})

test('the media table keeps the dispersion; glass in front of a medium with dispersion is traced per channel', () => {
    const plugin = new tp.TransmissionPlugin()
    plugin.onAdded({materialManager: {registerMaterialExtension: () => undefined}, renderManager: {renderPass: {}},
        addEventListener: () => undefined, removeEventListener: () => undefined, setDirty: () => undefined, getPlugin: () => undefined})
    plugin.refractionModel = 'peeled'
    const camera = new tp.PerspectiveCamera2()
    plugin._viewer = {...plugin._viewer, scene: {mainCamera: camera, renderCamera: camera}, getPlugin: () => undefined, setDirty: () => undefined}
    const clear = new tp.PhysicalMaterial({transmission: 1, thickness: 1, ior: 1.5})
    const prism = new tp.PhysicalMaterial({transmission: 1, thickness: 1, ior: 1.6, dispersion: 4})
    const media = plugin.peelPass.media
    const object = new tp.Mesh(new tp.BoxGeometry(), clear)
    const draw = () => plugin.refractionExtension.onObjectRender(object, clear, {userData: {}})

    media.update([clear])
    expect(media.dispersive).toBe(false)
    draw()
    expect(clear.defines.TRANSMISSION_MODEL).toBe(tp.TRANSMISSION_REFRACTION_MODELS.indexOf('peeled'))
    expect(clear.defines.TRANSMISSION_MEDIA_DISPERSION).toBe(0)

    media.update([clear, prism])
    expect(media.dispersive).toBe(true)
    // texel 0 of each material: (ior, attenuation distance, dispersion, partly diffuse)
    const data = media.texture.image.data
    expect([data[2], data[12], data[14]]).toEqual([0, Math.fround(1.6), 4])
    draw()
    expect(clear.defines.TRANSMISSION_MEDIA_DISPERSION).toBe(1)
})

test('a partly diffuse material (transmission < 1) is in no group of the sorter, and rays that enter it end there', () => {
    const plugin = new tp.TransmissionPlugin()
    plugin.onAdded({materialManager: {registerMaterialExtension: () => undefined}, renderManager: {renderPass: {}},
        addEventListener: () => undefined, removeEventListener: () => undefined, setDirty: () => undefined, getPlugin: () => undefined})
    plugin.refractionModel = 'peeled'
    plugin._peelPass.peels = () => true
    const clear = new tp.PhysicalMaterial({transmission: 1, thickness: 1})
    const partly = new tp.PhysicalMaterial({transmission: 0.1, thickness: 1, color: '#e02020'})
    // still peeled itself (its own ray goes through it), but refreshed into what the glass in front samples
    expect(plugin._peelPass.isPeeledMaterial(partly)).toBe(true)
    expect(plugin._groupOf(new tp.Mesh(new tp.BoxGeometry(), clear))).toBe('peeled')
    expect(plugin._groupOf(new tp.Mesh(new tp.BoxGeometry(), partly))).toBe(undefined)
    // the flag the shader reads (texel 0 .w), and the base colour (texel 2), linear
    const media = plugin.peelPass.media
    media.update([clear, partly])
    const data = media.texture.image.data
    expect([data[3], data[15]]).toEqual([0, 1])
    expect([data[20], data[21], data[22]]).toEqual([partly.color.r, partly.color.g, partly.color.b].map(Math.fround))
    // a change of colour rebuilds the table
    partly.color.set('#2020e0')
    expect(media.update([clear, partly])).toBe(true)
    // the roughness (texel 1 .w), which widens the blur of what is seen through the glass
    clear.roughness = 0.4
    expect(media.update([clear, partly])).toBe(true)
    expect(media.texture.image.data[7]).toBe(Math.fround(0.4))
    // a blended material (transparent, opacity < 1) ends the rays too: they can't go through a part of it
    const faded = new tp.PhysicalMaterial({transmission: 1, thickness: 1, transparent: true, opacity: 0.3})
    expect(plugin._groupOf(new tp.Mesh(new tp.BoxGeometry(), faded))).toBe(undefined)
    media.update([clear, faded])
    expect(media.texture.image.data[15]).toBe(1)
    // opaque again: a medium, and in the group
    faded.opacity = 1
    expect(media.update([clear, faded])).toBe(true)
    expect(media.texture.image.data[15]).toBe(0)
    expect(plugin._groupOf(new tp.Mesh(new tp.BoxGeometry(), faded))).toBe('peeled')
    // the opacity of a material that is not transparent is not blended
    faded.opacity = 0.3
    faded.transparent = false
    media.update([clear, faded])
    expect(media.texture.image.data[15]).toBe(0)
})

test('a traced material is drawn with sphere where its surfaces are not in the BVH (an instanced mesh, a displaced group), also while the BVH is ready', async() => {
    const bvhLib = await import('three-mesh-bvh')
    const plugin = new tp.TransmissionPlugin()
    plugin.onAdded({materialManager: {registerMaterialExtension: () => undefined}, renderManager: {renderPass: {}},
        addEventListener: () => undefined, removeEventListener: () => undefined, setDirty: () => undefined, getPlugin: () => undefined})
    plugin.refractionModel = 'traced'
    const glass = new tp.PhysicalMaterial({transmission: 1, thickness: 1, attenuationDistance: 0.5})
    const scene = new tp.Scene()
    const mesh = new tp.Mesh(new tp.BoxGeometry(), glass)
    const instanced = new tp.InstancedMesh(new tp.BoxGeometry(), glass, 1)
    instanced.position.z = 2
    scene.add(mesh, instanced)
    scene.updateMatrixWorld()
    const camera = new tp.PerspectiveCamera2()
    plugin.tracer.setLib(bvhLib)
    plugin.tracer.update(scene, camera)
    expect(plugin.tracer.ready).toBe(true)
    const traced = tp.TRANSMISSION_REFRACTION_MODELS.indexOf('traced')
    const sphere = tp.TRANSMISSION_REFRACTION_MODELS.indexOf('sphere')
    expect(plugin.refractionDefines(glass, {userData: {}}, mesh).model).toBe(traced)
    expect(plugin.refractionDefines(glass, {userData: {}}, instanced).model).toBe(sphere)
    // a mesh with a material array is in the BVH with its traced groups: a group whose material is left out of it
    // (displaced) is drawn with sphere
    const displaced = new tp.PhysicalMaterial({transmission: 1, thickness: 1, displacementMap: new tp.Texture(), displacementScale: 0.1})
    const both = new tp.Mesh(new tp.BoxGeometry(), [glass, displaced, glass, glass, glass, glass])
    both.position.x = 3
    scene.add(both)
    scene.updateMatrixWorld()
    plugin.tracer.update(scene, camera)
    expect(plugin.tracer.traces(both)).toBe(true)
    expect(plugin.refractionDefines(glass, {userData: {}}, both).model).toBe(traced)
    expect(plugin.refractionDefines(displaced, {userData: {}}, both).model).toBe(sphere)
    // the group of the sorter: from the materials the mesh draws, not an entry of the array that no group draws
    const slab = new tp.PhysicalMaterial({transmission: 1, thickness: 1})
    slab.userData.transmissionRefractionModel = 'slab'
    const unused = new tp.Mesh(new tp.BoxGeometry(), [glass, slab])
    unused.geometry.clearGroups()
    unused.geometry.addGroup(0, Infinity, 0)
    unused.position.x = -3
    scene.add(unused)
    scene.updateMatrixWorld()
    plugin.tracer.update(scene, camera)
    expect(plugin._groupOf(unused)).toBe('traced')
    unused.geometry.addGroup(0, 6, 1) // drawn now: not all traced
    expect(plugin._groupOf(unused)).toBe(undefined)
})

test('in the sorted render, glass reads the denoised light unless its rectangle is over a refreshed part of the chain', () => {
    const plugin = new tp.TransmissionPlugin()
    const scene = new tp.Scene()
    const glass = new tp.PhysicalMaterial({transmission: 1, thickness: 1, roughness: 0.4})
    const left = new tp.Mesh(new tp.SphereGeometry(0.4), glass)
    const right = new tp.Mesh(new tp.SphereGeometry(0.4), glass)
    left.position.x = -1.5
    right.position.x = 1.5
    scene.add(left, right)
    scene.updateMatrixWorld()
    const camera = new tp.PerspectiveCamera2()
    camera.position.set(0, 0, 6)
    camera.updateMatrixWorld()
    plugin._sorter.begin(camera, scene, () => true)
    // outside the sorted render: always
    expect(plugin.readsDenoised(left)).toBe(true)
    plugin._sceneSoFar = () => undefined
    expect(plugin.readsDenoised(left)).toBe(true)
    // a refresh of the left half of the screen (uv): the left glass is over it, the right one is not
    plugin._refreshedRects.push(new tp.Box2(new tp.Vector2(0, 0), new tp.Vector2(0.45, 1)))
    expect(plugin.readsDenoised(left)).toBe(false)
    expect(plugin.readsDenoised(right)).toBe(true)
})

test('in a sorted frame the medium around glass is the sorter\'s, also before the sorted draw (the raw render of the denoiser)', () => {
    const plugin = new tp.TransmissionPlugin()
    const scene = new tp.Scene()
    const water = new tp.Mesh(new tp.BoxGeometry(1, 1, 1), new tp.PhysicalMaterial({transmission: 1, thickness: 1, ior: 1.333}))
    const ice = new tp.Mesh(new tp.BoxGeometry(0.3, 0.3, 0.3), new tp.PhysicalMaterial({transmission: 1, thickness: 0.3, ior: 1.31, roughness: 0.4}))
    scene.add(water, ice)
    scene.updateMatrixWorld()
    const camera = new tp.PerspectiveCamera2()
    camera.position.set(0, 0, 5)
    camera.updateMatrixWorld()
    plugin._sorter.begin(camera, scene, (m: any) => m.transmission > 0 && m.thickness > 0)
    expect(plugin.outerIorOf(ice)).toBe(1) // not a sorted frame
    plugin._sortedFrame = true // beforeTransmission: sorted, before the denoiser's raw render and the sorted draw
    expect(plugin.outerIorOf(ice)).toBeCloseTo(1.333)
    expect(plugin.outerIorOf(water)).toBe(1)
})

test('the sorted transmission render puts back the transparent sort of the app, also when the draw throws', () => {
    const plugin = new tp.TransmissionPlugin() as any
    const appSort = () => 0
    let sort: any = appSort
    const renderer = {getTransparentSort: () => sort, setTransparentSort: (f: any) => sort = f}
    let inside: any
    plugin._sortedFrame = true
    plugin.renderTransmission(renderer, () => inside = sort, () => undefined)
    expect(inside).toBe(plugin._sorter.sort)
    expect(sort).toBe(appSort)
    expect(() => plugin.renderTransmission(renderer, () => { throw new Error('draw') }, () => undefined)).toThrow('draw')
    expect(sort).toBe(appSort)
    // no sort of the app: three's own again
    sort = null
    plugin.renderTransmission(renderer, () => inside = sort, () => undefined)
    expect(inside).toBe(plugin._sorter.sort)
    expect(sort).toBe(null)
})

test('the raw render of the denoiser in a sorted frame renders the back faces of the layer of each glass, without a refresh', () => {
    const plugin = new tp.TransmissionPlugin() as any
    const glass = new tp.Mesh(new tp.SphereGeometry(1), new tp.PhysicalMaterial({transmission: 1, roughness: 0.5}))
    const calls: any[] = []
    const target = {}
    const renderer = {
        getRenderTarget: () => target, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
        setRenderTarget: (t: any) => calls.push(['target', t]),
    }
    plugin._viewer = {renderManager: {renderPass: {scene: new tp.Scene(), camera: new tp.PerspectiveCamera2()}}}
    plugin._backfacePass = {enabled: true, renderLayerOf: (_r: any, _s: any, _c: any, o: any) => calls.push(['layer', o])}
    plugin._pass = {render: () => calls.push(['chain'])}
    plugin._denoisePass = {rawActive: true, withOtherGroupsShown: (f: () => void) => { calls.push(['shown']); f() }}
    // not a sorted frame: nothing
    plugin.beforeTransmissiveObject(glass, renderer)
    expect(calls).toEqual([])
    // a sorted frame, the raw render (no scene so far): the back faces of its layer, the target restored, no chain
    plugin._sortedFrame = true
    plugin.beforeTransmissiveObject(glass, renderer)
    expect(calls).toEqual([['shown'], ['layer', glass], ['target', target]])
})

test('TransmissionDenoisePass.withOtherGroupsShown shows the groups hidden for the raw render, then hides them again', () => {
    const pass = Object.create(tp.TransmissionDenoisePass.prototype) as any
    const rough = new tp.PhysicalMaterial({transmission: 1, roughness: 0.5})
    const smooth = new tp.PhysicalMaterial({transmission: 1, roughness: 0})
    pass.isDenoisedMaterial = (m: any) => m.roughness > 0
    pass._objects = [new tp.Mesh(new tp.BoxGeometry(), [rough, smooth])]
    pass._hidden = pass._hideOtherGroups()
    expect(smooth.visible).toBe(false)
    let inside: boolean | undefined
    pass.withOtherGroupsShown(() => inside = smooth.visible)
    expect(inside).toBe(true)
    expect(smooth.visible).toBe(false)
    expect(rough.visible).toBe(true)
})

test('TransmissionDenoisePass: the raw render draws the denoised materials without blending, then gives theirs back', () => {
    const pass = Object.create(tp.TransmissionDenoisePass.prototype) as any
    const transparent = new tp.PhysicalMaterial({transmission: 1, roughness: 0.5, transparent: true})
    const additive = new tp.PhysicalMaterial({transmission: 1, roughness: 0.5, blending: tp.AdditiveBlending})
    const smooth = new tp.PhysicalMaterial({transmission: 1, roughness: 0, transparent: true})
    pass.isDenoisedMaterial = (m: any) => m.roughness > 0
    // the same material on two objects, and a material array with a glass that is not denoised
    pass._objects = [new tp.Mesh(new tp.BoxGeometry(), transparent), new tp.Mesh(new tp.BoxGeometry(), [transparent, additive, smooth])]
    const blended = pass._withoutBlending()
    expect(transparent.blending).toBe(tp.NoBlending)
    expect(additive.blending).toBe(tp.NoBlending)
    expect(smooth.blending).toBe(tp.NormalBlending) // not drawn by the raw render
    expect(blended.length).toBe(2)
    for (const [m, blending] of blended) m.blending = blending
    expect(transparent.blending).toBe(tp.NormalBlending)
    expect(additive.blending).toBe(tp.AdditiveBlending)
})
