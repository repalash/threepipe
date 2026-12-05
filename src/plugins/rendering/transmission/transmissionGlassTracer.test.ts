/**
 * TransmissionGlassTracer without and with three-mesh-bvh (TransmissionPlugin loads it the first time traced glass is
 * in the scene).
 */
import {expect, test} from 'vitest'
import {BoxGeometry, DataTexture, Mesh, MeshPhysicalMaterial, Scene} from 'three'
import * as bvhLib from 'three-mesh-bvh'
import {TransmissionGlassTracer, TransmissionTracerBVHLib} from './TransmissionGlassTracer'

function makeScene() {
    const scene = new Scene()
    const traced = new MeshPhysicalMaterial({transmission: 1, thickness: 1, ior: 1.5})
    const other = new MeshPhysicalMaterial({transmission: 1, thickness: 1, ior: 1.4})
    const a = new Mesh(new BoxGeometry(), traced)
    const b = new Mesh(new BoxGeometry(), other)
    b.position.x = 2
    scene.add(a, b)
    scene.updateMatrixWorld()
    return {scene, traced, other, a}
}

test('without three-mesh-bvh, update finds the traced glass and asks for the library', () => {
    const {scene, traced} = makeScene()
    const tracer = new TransmissionGlassTracer()
    tracer.isTracedMaterial = m => m === traced
    expect(tracer.update(scene)).toBe(false)
    expect(tracer.needsLib).toBe(true)
    expect(tracer.ready).toBe(false)
    expect(tracer.bvh).toBeUndefined()
    tracer.isTracedMaterial = () => false
    tracer.update(scene)
    expect(tracer.needsLib).toBe(false) // no traced glass: nothing to load
})

test('with three-mesh-bvh, the BVH is built once for a static scene and again when the glass changes', () => {
    const {scene, traced, a} = makeScene()
    let builds = 0
    const lib: TransmissionTracerBVHLib = {
        ...bvhLib as any,
        MeshBVH: class extends bvhLib.MeshBVH {
            constructor(...args: any[]) {
                super(...args as [any, any])
                builds++
            }
        } as any,
    }
    const tracer = new TransmissionGlassTracer()
    tracer.isTracedMaterial = m => m === traced
    tracer.update(scene)
    tracer.setLib(lib)
    expect(tracer.update(scene)).toBe(true)
    expect(tracer.needsLib).toBe(false)
    expect(tracer.ready).toBe(true)
    expect(tracer.meshCount).toBe(1)
    expect(tracer.triangleCount).toBe(12)
    expect((tracer.normals as DataTexture).isDataTexture).toBe(true)
    expect(tracer.materialIndex.get(traced)).toBe(0)
    tracer.update(scene)
    expect(builds).toBe(1)
    a.position.y = 1
    a.updateMatrixWorld()
    tracer.update(scene)
    expect(builds).toBe(2)
    tracer.dispose()
    expect(tracer.ready).toBe(false)
    expect(tracer.update(scene)).toBe(true) // built again with the same library
    expect(builds).toBe(3)
})
