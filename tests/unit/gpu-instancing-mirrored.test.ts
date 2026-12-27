/**
 * autoGPUInstanceMeshes keeps mirrored meshes (a negative scale) mirrored: in the scene after instancing, and in a glTF
 * written with EXT_mesh_gpu_instancing and loaded back (Node).
 */
import {beforeAll, describe, expect, it} from 'vitest'
import {BufferAttribute, BufferGeometry, Matrix4, Object3D} from 'three'

// Deferred import: threepipe core has circular static-init dependencies that only resolve once the graph is loaded.
let tp: typeof import('threepipe')
const timeout = 60_000
beforeAll(async() => {
    tp = await import('threepipe')
}, timeout)

/** One triangle off the origin, so a mirror on any axis moves it. */
function asymmetricGeometry() {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array([1, 0.5, 0.25, 2, 0.5, 0.25, 1, 1.5, 0.25]), 3))
    return g
}

/** A scene root with meshes of one geometry and material, at these scales (and a turn and an offset each). */
function scene(scales: [number, number, number][]) {
    const root = new Object3D()
    tp.iObjectCommons.upgradeObject3D.call(root)
    const geometry = asymmetricGeometry()
    const material = new tp.PhysicalMaterial()
    const meshes = scales.map((s, i) => {
        const m = new tp.Mesh(geometry, material)
        tp.iObjectCommons.upgradeObject3D.call(m)
        m.position.set(i * 3, i, -i)
        m.rotation.set(0.1 * i, 0.2 * i, 0.3 * i)
        m.scale.set(...s)
        root.add(m)
        return m
    })
    // in a viewer, the scene's Object3DManager keeps this set
    ;(geometry as any).appliedMeshes = new Set(meshes)
    root.updateMatrixWorld(true)
    return {root, geometry, meshes, world: meshes.map(m => m.matrixWorld.clone())}
}

/** The world matrix of every instance of every InstancedMesh under root. */
function instanceWorlds(root: Object3D) {
    root.updateMatrixWorld(true)
    const out: {world: Matrix4, objectDet: number, instanceDet: number}[] = []
    root.traverse((o: any) => {
        if (!o.isInstancedMesh) return
        for (let i = 0; i < o.count; i++) {
            const m = new Matrix4()
            o.getMatrixAt(i, m)
            out.push({world: o.matrixWorld.clone().multiply(m), objectDet: o.matrixWorld.determinant(), instanceDet: m.determinant()})
        }
    })
    return out
}

/** Each expected world matrix is matched by one instance, the mirror on the object's matrix, not the instance's. */
function expectSameDraws(expected: Matrix4[], got: ReturnType<typeof instanceWorlds>) {
    expect(got.length).toBe(expected.length)
    for (const e of expected) {
        const hit = got.find(g => g.world.elements.every((v, k) => Math.abs(v - e.elements[k]) < 1e-5))
        expect(hit, 'an instance with the world matrix of ' + e.elements.map(v => v.toFixed(3)).join(',')).toBeTruthy()
        // three.js picks the winding from the object's matrixWorld: it must carry the sign
        expect(Math.sign(hit!.objectDet)).toBe(Math.sign(e.determinant()))
        expect(hit!.instanceDet).toBeGreaterThan(0)
    }
}

const scales: [number, number, number][] = [[1, 1, 1], [-1, 1, 1], [1, -2, 1], [0.5, 0.5, 0.5], [1, 1, -1]]

describe('autoGPUInstanceMeshes with mirrored meshes', {timeout}, () => {
    it('keeps every mesh where it was, mirrored ones in their own InstancedMesh', () => {
        const {root, geometry, world} = scene(scales)
        tp.autoGPUInstanceMeshes(geometry as any)
        const instanced = root.children.filter((o: any) => o.isInstancedMesh)
        // 2 unmirrored, 3 mirrored
        expect(instanced.map((o: any) => o.count).sort()).toEqual([2, 3])
        expect(root.children.length).toBe(2)
        expectSameDraws(world, instanceWorlds(root))
    })

    it('writes the same draws to glTF and reads them back', async() => {
        const {root, geometry, world} = scene(scales)
        tp.autoGPUInstanceMeshes(geometry as any)
        // the exporter registers three.js's EXT_mesh_gpu_instancing writer (GLTFWriter2 alone has no plugins)
        const glb = await (await new tp.GLTFExporter2().parseAsync(root, {binary: true})).arrayBuffer()
        const {GLTFLoader} = await import('three/examples/jsm/loaders/GLTFLoader.js')
        const gltf = await new GLTFLoader().parseAsync(glb, '')
        expectSameDraws(world, instanceWorlds(gltf.scene))
    })
})
