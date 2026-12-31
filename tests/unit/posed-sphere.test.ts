import {beforeAll, expect, it} from 'vitest'
import {Bone, BufferAttribute, Mesh, PlaneGeometry, Skeleton, SkinnedMesh, Vector3} from 'three'

let tp: typeof import('threepipe')
beforeAll(async() => { tp = await import('threepipe') })

it('posedSphere holds the vertices after they get another bone', () => {
    const g = new PlaneGeometry(1, 1), n = g.attributes.position.count, bones = [new Bone(), new Bone()]
    g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(4 * n), 4))
    g.setAttribute('skinWeight', new BufferAttribute(Float32Array.from({length: 4 * n}, (_, i) => i % 4 ? 0 : 1), 4))
    const mesh = new SkinnedMesh(g)
    mesh.add(...bones)
    mesh.bind(new Skeleton(bones))
    bones[1].position.x = 10
    mesh.updateMatrixWorld(true)
    const holds = () => {
        const sphere = tp.posedSphere(mesh as any), v = new Vector3()
        return Array.from({length: n}, (_, i) => mesh.getVertexPosition(i, v).distanceTo(sphere.center) <= sphere.radius + 1e-6).every(b => b)
    }
    expect(holds()).toBe(true)
    // the same buffer with other numbers, then another buffer
    ;(g.attributes.skinIndex.array as Uint16Array).fill(1)
    g.attributes.skinIndex.needsUpdate = true
    expect(holds()).toBe(true)
    g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(4 * n), 4))
    expect(holds()).toBe(true)
})

it('posedSphere holds the vertices after a morph target gets larger', () => {
    const g = new PlaneGeometry(1, 1), n = g.attributes.position.count, mesh = new Mesh(g), move = new BufferAttribute(new Float32Array(3 * n), 3)
    g.morphTargetsRelative = true
    g.morphAttributes.position = [move]
    mesh.updateMorphTargets()
    mesh.morphTargetInfluences![0] = 1
    const small = tp.posedSphere(mesh as any).radius
    ;(move.array as Float32Array).fill(5)
    move.needsUpdate = true
    expect(tp.posedSphere(mesh as any).radius).toBeGreaterThan(small + 8)
})
