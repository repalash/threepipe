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
