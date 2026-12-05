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
    plugin._viewer = {scene: {mainCamera: camera}, getPlugin: () => undefined, setDirty: () => undefined}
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
