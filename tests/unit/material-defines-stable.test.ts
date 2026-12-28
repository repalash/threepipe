// Extensions set their defines on a material before each draw. The same value written another way (1, '1', true) is no
// change: it is the same shader. As a change it bumps the material's version, and three.js then works out the shader of every
// mesh anew, in every frame.
import {expect, test} from 'vitest'
import {BoxGeometry, Mesh, OrthographicCamera2, PerspectiveCamera2, PhysicalMaterial, updateMaterialDefines} from 'threepipe'
import {SSContactShadowsPlugin} from '../../plugins/webgi-plugins/src/plugins/postprocessing/SSContactShadowsPlugin'

test('the same define written another way does not change the material', () => {
    const material = new PhysicalMaterial() as any
    updateMaterialDefines({A: 1, B: true, C: 'x'}, material)
    const version = material.version
    material.defines.A = '1' // as a camera's updateShaderProperties does
    updateMaterialDefines({A: 1, B: true, C: 'x'}, material)
    updateMaterialDefines({A: '1', B: 1}, material)
    expect(material.version).toBe(version)
    updateMaterialDefines({A: 2}, material)
    expect(material.version).toBe(version + 1)
    updateMaterialDefines({A: undefined}, material)
    expect(material.version).toBe(version + 2)
    expect('A' in material.defines).toBe(false)
})

test.each([['PerspectiveCamera2', PerspectiveCamera2, '1'], ['OrthographicCamera2', OrthographicCamera2, '0']])('contact shadows leave a material alone between draws, with a %s', (_, Camera, kind) => {
    const camera = new Camera() as any, plugin = new SSContactShadowsPlugin() as any, material = new PhysicalMaterial() as any, object = new Mesh(new BoxGeometry(), material)
    plugin._viewer = {scene: {mainCamera: camera, renderCamera: camera}, getPlugin: () => undefined, setDirty: () => undefined}
    const draw = () => {
        plugin.materialExtension.onObjectRender(object, material, {userData: {}})
        camera.updateShaderProperties({defines: material.defines, uniforms: {}})
    }
    draw()
    const version = material.version
    draw()
    draw()
    expect(material.version).toBe(version)
    expect(String(material.defines.PERSPECTIVE_CAMERA)).toBe(kind)
})
