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

/** Draws a mesh as the pass does; gives what the shader reads as the previous matrix of an instance (its x), and the uploads */
function drawer() {
    const material = new VelocityBufferPlugin().material as any, mesh = new tp.InstancedMesh(new tp.BoxGeometry(1, 1, 1), new tp.MeshBasicMaterial(), 3), parent = new tp.Group()
    parent.add(mesh)
    const uploads: any[] = [], versions = new Map<any, number>()
    // (as three.js: a texture is uploaded when its version is another one than at the last upload)
    const upload = (t: any) => { if (versions.get(t) !== t.version) { versions.set(t, t.version); uploads.push(t) } }
    let frame = 0
    const move = (x: number) => { for (let i = 0; i < 3; i++) mesh.setMatrixAt(i, new tp.Matrix4().makeTranslation(x + i, 0, 0)); mesh.instanceMatrix.needsUpdate = true }
    const draw = (groups = 1) => {
        frame++
        material.prepareFrame({initTexture: upload})
        const before = uploads.length
        let previous = 0
        for (let i = 0; i < groups; i++) {
            material._instancePrevious(mesh, frame)
            const u = material.extraUniformsToUpload, t = u.instanceMatrixPrevious.value
            if (t) upload(t)
            previous = u.hasInstanceMatrixPrevious.value ? t.image.data[16 + 12] : mesh.instanceMatrix.array[16 + 12]
        }
        return {previous: previous - 1, amongDraws: uploads.length - before}
    }
    return {move, draw, uploads}
}

test('instances that do not move upload nothing, and have no motion', () => {
    const {move, draw, uploads} = drawer()
    move(5)
    for (let i = 0; i < 5; i++) expect(draw()).toEqual({previous: 5, amongDraws: 0})
    expect(uploads.length).toBe(0)
})

test('instances that move have the matrices of the last frame, uploaded once and before the draws', () => {
    const {move, draw, uploads} = drawer()
    move(1)
    draw()
    for (let x = 2; x < 6; x++) {
        move(x)
        expect(draw(2)).toEqual({previous: x - 1, amongDraws: 0}) // (two material groups: the same for both)
    }
    expect(uploads.length).toBe(4)
    // they stop: one frame later there is no motion left, and nothing more to upload
    expect(draw().previous).toBe(5)
    expect(draw().previous).toBe(5)
    expect(uploads.length).toBe(4)
    // and go on from where they stood
    move(9)
    expect(draw()).toEqual({previous: 5, amongDraws: 0})
    expect(draw().previous).toBe(9)
})
