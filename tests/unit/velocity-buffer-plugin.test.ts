/**
 * VelocityBufferPlugin: the per-instanced-mesh history (two float textures of the previous instance matrices, and a
 * dispose listener on the mesh) is released when the plugin is removed, not only when the mesh is disposed.
 */
import {beforeAll, expect, test} from 'vitest'

let tp: any, VelocityBufferPlugin: any
beforeAll(async() => {
    // through the package entry first: importing a plugin module alone runs into an import cycle
    tp = await import('../../src/index')
    VelocityBufferPlugin = (await import('../../plugins/webgi-plugins/src/plugins/buffer/VelocityBufferPlugin')).VelocityBufferPlugin
}, 60_000)

test('removing the plugin disposes the instance-history textures and drops its listener on the mesh', () => {
    const plugin = new VelocityBufferPlugin()
    const mesh = new tp.InstancedMesh(new tp.BoxGeometry(1, 1, 1), new tp.MeshBasicMaterial(), 4)
    const listeners = () => (mesh as any)._listeners?.dispose?.length ?? 0
    const before = listeners()
    // what a velocity draw of the mesh does (the material's onBeforeRender, frame 1)
    ;(plugin.material as any)._instancePrevious(mesh, 1)
    const entry = (plugin.material as any)._previousInstanceMatrices[mesh.uuid]
    expect(entry.textures.length).toBe(2)
    expect(listeners()).toBe(before + 1)
    let disposed = 0
    const count = () => { disposed++ }
    for (const t of entry.textures) t.addEventListener('dispose', count)
    const viewer: any = {renderManager: {disposeTarget: () => {}, unregisterPass: () => {}}, addEventListener: () => {}, removeEventListener: () => {}}
    plugin._viewer = viewer
    plugin.onRemove(viewer)
    expect(disposed).toBe(2)
    expect(listeners()).toBe(before)
})

test('the instance matrices are uploaded for the next frame only when they changed', () => {
    const plugin = new VelocityBufferPlugin()
    const m = plugin.material as any
    const mesh = new tp.InstancedMesh(new tp.BoxGeometry(1, 1, 1), new tp.MeshBasicMaterial(), 2)
    const at = (x: number) => { mesh.setMatrixAt(0, new tp.Matrix4().makeTranslation(x, 0, 0)); mesh.instanceMatrix.needsUpdate = true }
    // the x of the first instance that a frame's draw reads as its previous one, and the uploads so far
    const uploads = () => m._previousInstanceMatrices[mesh.uuid].textures.reduce((a: number, t: any) => a + t.version, 0)
    const draw = (frame: number) => { m._instancePrevious(mesh, frame); return m.extraUniformsToUpload.instanceMatrixPrevious.value?.image.data[12] }
    at(1)
    expect(draw(1)).toBeUndefined() // the first frame has no history
    expect(draw(2)).toBe(1)
    const n = uploads()
    for (let f = 3; f < 10; f++) expect(draw(f)).toBe(1)
    expect(uploads()).toBe(n) // at rest: nothing new to upload
    at(5)
    expect(draw(10)).toBe(1) // it moved in this frame: the previous place
    expect(draw(11)).toBe(5)
    expect(uploads()).toBe(n + 1)
})

test('a mesh of static instances keeps no history: a list in another order is no motion', () => {
    const plugin = new VelocityBufferPlugin()
    const m = plugin.material as any
    const mesh = new tp.InstancedMesh(new tp.BoxGeometry(1, 1, 1), new tp.MeshBasicMaterial(), 2)
    mesh.userData.staticInstances = true
    for (let f = 1; f < 4; f++) m._instancePrevious(mesh, f)
    expect(m._previousInstanceMatrices[mesh.uuid]).toBeUndefined()
    expect(m.extraUniformsToUpload.hasInstanceMatrixPrevious.value).toBe(false)
})

test('the velocity split compiles in only while it is on (camera motion left of it), and its x is the uniform', () => {
    const plugin = new VelocityBufferPlugin()
    const m = plugin.material as any
    expect(m.defines.VELOCITY_SPLIT).toBeUndefined()
    const v0 = m.version
    plugin.split = 0.4
    expect(m.defines.VELOCITY_SPLIT).toBe(1)
    expect(m.uniforms.velocitySplitX.value).toBe(0.4)
    expect(m.version).toBeGreaterThan(v0)
    // moving it is a uniform change, no recompile
    const v1 = m.version
    plugin.split = 0.7
    expect(m.uniforms.velocitySplitX.value).toBe(0.7)
    expect(m.version).toBe(v1)
    plugin.split = 0
    expect(m.defines.VELOCITY_SPLIT).toBeUndefined()
})

test('the TAA split compiles in only while it is on (the current frame left of it)', async() => {
    const {TemporalAAPluginPass} = await import('../../plugins/webgi-plugins/src/plugins/postprocessing/TemporalAAPlugin')
    const pass = new TemporalAAPluginPass('taa', undefined) as any
    expect(pass.material.defines.TAA_SPLIT).toBeUndefined()
    pass.split = 0.5
    expect(pass.material.defines.TAA_SPLIT).toBe(1)
    expect(pass.uniforms.taaSplitX.value).toBe(0.5)
    expect(pass.material.fragmentShader).toContain('taaSplitX')
    pass.split = 0
    expect(pass.material.defines.TAA_SPLIT).toBeUndefined()
})

test('the TAA clamp is compiled out only while it is off (the history kept as reprojected), and back on', async() => {
    const {TemporalAAPluginPass} = await import('../../plugins/webgi-plugins/src/plugins/postprocessing/TemporalAAPlugin')
    const pass = new TemporalAAPluginPass('taa', undefined) as any
    expect(pass.clamp).toBe(true)
    expect(pass.material.defines.TAA_NO_CLAMP).toBeUndefined()
    // the clamp is in the shader, under the define
    const fs: string = pass.material.fragmentShader
    expect(fs).toContain('TAA_NO_CLAMP')
    expect(fs.indexOf('TAA_NO_CLAMP')).toBeLessThan(fs.indexOf('clip_aabb(cmin'))
    const v0 = pass.material.version
    pass.clamp = false
    expect(pass.material.defines.TAA_NO_CLAMP).toBe(1)
    expect(pass.material.version).toBeGreaterThan(v0)
    pass.clamp = true
    expect(pass.material.defines.TAA_NO_CLAMP).toBeUndefined()
})

test('a material with alphaTest is cut by the alpha of its colour map, an opaque one is not', () => {
    const plugin = new VelocityBufferPlugin()
    const m = plugin.material as any, u = m.extraUniformsToUpload
    const map = new tp.Texture()
    map.repeat.set(2, 3)
    m._setMapCut(new tp.UnlitMaterial({map, alphaTest: 0.4, opacity: 0.8}))
    expect(u.mapCut.value).toBe(map)
    expect(u.mapCutTest.value).toBeCloseTo(0.5) // the alpha of the render is the map's times the opacity
    expect(u.mapCutTransform.value.elements[0]).toBe(2)
    const version = m.version
    // the alpha of a map without alphaTest is not a cut-out, and a plain material after a cut one is whole again
    for (const mat of [new tp.UnlitMaterial({map}), new tp.UnlitMaterial({alphaTest: 0.4}), undefined]) {
        m._setMapCut(mat)
        expect(u.mapCut.value).toBeNull()
        expect(u.mapCutTest.value).toBe(0)
    }
    expect(m.version).toBe(version) // no new shader from object to object
    // a texture on the second UV set
    const map1 = new tp.Texture()
    map1.channel = 1
    m._setMapCut(new tp.UnlitMaterial({map: map1, alphaTest: 0.4}))
    expect([m.defines.MAP_CUT_UV, m.defines.USE_UV1]).toEqual(['uv1', 1])
    m._setMapCut(new tp.UnlitMaterial({map, alphaTest: 0.4}))
    expect([m.defines.MAP_CUT_UV, m.defines.USE_UV1]).toEqual([undefined, undefined])
})
