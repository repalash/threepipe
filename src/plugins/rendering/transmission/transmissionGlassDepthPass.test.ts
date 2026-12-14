/**
 * TransmissionGlassDepthPass: the override material draws the glass as the render does. No WebGL.
 */
import {beforeAll, expect, test} from 'vitest'

let tp: any
beforeAll(async() => {
    // through the package entry: importing the pass module alone runs into an import cycle
    tp = await import('../../../index')
}, 60_000)

test('the glass depth material displaces as the material of each object, and compiles it in only while one has a map', () => {
    const map = new tp.Texture()
    map.repeat.set(2, 3)
    const displaced = new tp.Mesh(new tp.SphereGeometry(), new tp.MeshPhysicalMaterial({transmission: 1, thickness: 1, displacementMap: map, displacementScale: 0.5, displacementBias: 0.1}))
    const plain = new tp.Mesh(new tp.SphereGeometry(), new tp.MeshPhysicalMaterial({transmission: 1, thickness: 1}))
    // opaque: not drawn by the pass, its map does not compile the displacement in
    const opaque = new tp.Mesh(new tp.SphereGeometry(), new tp.MeshPhysicalMaterial({displacementMap: map}))
    const pass = new tp.TransmissionGlassDepthPass({createTarget: () => ({}), disposeTarget: () => undefined})
    const material = pass.material
    const renderer: any = {}
    const draw = (object: any) => {
        material.onBeforeRender(renderer, null, null, object.geometry, object, null)
        const u = material.uniforms
        return {map: u.displacementMap.value, scale: u.displacementScale.value, bias: u.displacementBias.value, transform: u.displacementMapTransform.value.clone()}
    }

    material.updateDisplacement([displaced, plain])
    expect(material.defines.USE_DISPLACEMENTMAP).toBeDefined()
    expect(material.defines.DISPLACEMENTMAP_UV).toBe('uv')
    const d = draw(displaced)
    expect(d).toMatchObject({map, scale: 0.5, bias: 0.1})
    expect(d.transform.elements).toEqual(map.matrix.elements)
    expect(draw(plain)).toMatchObject({map: null, scale: 0, bias: 0})

    const version = material.version
    material.updateDisplacement([displaced, plain])
    expect(material.version).toBe(version) // unchanged: no recompile

    material.updateDisplacement([plain, opaque])
    expect(material.defines.USE_DISPLACEMENTMAP).toBeUndefined()
    expect(material.version).toBeGreaterThan(version)
})
