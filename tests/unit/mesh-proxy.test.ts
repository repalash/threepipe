import {describe, expect, it} from 'vitest'
import {BoxGeometry, BufferAttribute, InstancedBufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial} from 'three'
import {makeMeshProxy, syncMeshProxy} from '../../src/three/utils/mesh-proxy'

describe('makeMeshProxy', () => {
    it('has the instances of the mesh, each with its shape, also when they are other ones later', () => {
        const g = new BoxGeometry(1, 1, 1)
        g.morphAttributes.position = [new BufferAttribute(new Float32Array(72), 3)]
        const mesh = new InstancedMesh(g, new MeshBasicMaterial(), 3), proxy = makeMeshProxy(mesh, new MeshBasicMaterial()) as InstancedMesh
        const one = new Mesh(g)
        one.morphTargetInfluences = [0.7]
        mesh.setMorphAt(1, one)
        mesh.count = 2
        syncMeshProxy(proxy, mesh, 1)
        expect(proxy.morphTexture).toBe(mesh.morphTexture)
        expect(proxy.count).toBe(2)
        mesh.instanceMatrix = new InstancedBufferAttribute(new Float32Array(80), 16)
        syncMeshProxy(proxy, mesh, 1)
        expect(proxy.instanceMatrix).toBe(mesh.instanceMatrix)
    })
})
