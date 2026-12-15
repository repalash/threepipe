/**
 * TransmissionGlassTracer without and with three-mesh-bvh (TransmissionPlugin loads it the first time traced glass is
 * in the scene).
 */
import {expect, test} from 'vitest'
import {BatchedMesh, BoxGeometry, BufferGeometry, InstancedMesh, DataTexture, Material, Mesh, MeshPhysicalMaterial, PerspectiveCamera, Plane, Scene, Skeleton, SkinnedMesh, SphereGeometry, Texture, Vector3} from 'three'
import * as bvhLib from 'three-mesh-bvh'
import {TransmissionGlassTracer, TransmissionTracerBVHLib, transmissionAlphaCutDiscards, transmissionDisplaces} from './TransmissionGlassTracer'

const camera = new PerspectiveCamera()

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
    expect(tracer.update(scene, camera)).toBe(false)
    expect(tracer.needsLib).toBe(true)
    expect(tracer.ready).toBe(false)
    expect(tracer.bvh).toBeUndefined()
    tracer.isTracedMaterial = () => false
    tracer.update(scene, camera)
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
    tracer.update(scene, camera)
    tracer.setLib(lib)
    expect(tracer.update(scene, camera)).toBe(true)
    expect(tracer.needsLib).toBe(false)
    expect(tracer.ready).toBe(true)
    expect(tracer.meshCount).toBe(1)
    expect(tracer.triangleCount).toBe(12)
    expect((tracer.normals as DataTexture).isDataTexture).toBe(true)
    expect(tracer.materialIndex.get(traced)).toBe(0)
    tracer.update(scene, camera)
    expect(builds).toBe(1)
    a.position.y = 1
    a.updateMatrixWorld()
    tracer.update(scene, camera)
    expect(builds).toBe(2)
    tracer.dispose()
    expect(tracer.ready).toBe(false)
    expect(tracer.update(scene, camera)).toBe(true) // built again with the same library
    expect(builds).toBe(3)
})

// the lib with MeshBVH counting the builds and keeping the geometry of the last one
function recordingLib() {
    const record = {builds: 0, geometry: undefined as BufferGeometry | undefined}
    const lib: TransmissionTracerBVHLib = {
        ...bvhLib as any,
        MeshBVH: class extends bvhLib.MeshBVH {
            constructor(geometry: BufferGeometry, options?: any) {
                super(geometry, options)
                record.builds++
                record.geometry = geometry.clone()
            }
        } as any,
    }
    return {lib, record}
}

test('the world matrices are updated before they are read: a moved mesh is traced where it is drawn', () => {
    const {scene, traced, a} = makeScene()
    const {lib, record} = recordingLib()
    const tracer = new TransmissionGlassTracer(lib)
    tracer.isTracedMaterial = m => m === traced
    tracer.update(scene, camera)
    a.position.y = 5 // an animation moved it, the render has not updated matrixWorld yet
    tracer.update(scene, camera)
    expect(record.builds).toBe(2)
    record.geometry!.computeBoundingBox()
    expect(record.geometry!.boundingBox!.min.y).toBeCloseTo(4.5)
})

test('a material of a mesh with several that starts or stops being traced rebuilds the BVH', () => {
    const scene = new Scene()
    const first = new MeshPhysicalMaterial({transmission: 1, thickness: 1, ior: 1.5})
    const second = new MeshPhysicalMaterial({transmission: 1, thickness: 1, ior: 1.4})
    const geometry = new BoxGeometry() // 6 groups, materials 0 to 5
    const mesh = new Mesh(geometry, [first, first, first, second, second, second])
    scene.add(mesh)
    const traced = new Set([first])
    const {lib, record} = recordingLib()
    const tracer = new TransmissionGlassTracer(lib)
    tracer.isTracedMaterial = m => traced.has(m as MeshPhysicalMaterial)
    tracer.update(scene, camera)
    expect(tracer.triangleCount).toBe(6)
    traced.add(second) // only which materials are traced changed
    tracer.update(scene, camera)
    expect(record.builds).toBe(2)
    expect(tracer.triangleCount).toBe(12)
    traced.delete(second)
    tracer.update(scene, camera)
    expect(record.builds).toBe(3)
    expect(tracer.triangleCount).toBe(6)
})

test('a mirrored mesh keeps its faces outward in the BVH (the winding is reversed with the transform)', () => {
    const {scene, traced, a} = makeScene()
    a.scale.x = -1
    a.updateMatrixWorld()
    const {lib, record} = recordingLib()
    const tracer = new TransmissionGlassTracer(lib)
    tracer.isTracedMaterial = m => m === traced
    tracer.update(scene, camera)
    const g = record.geometry!
    const position = g.attributes.position, index = g.index!
    const p0 = new Vector3(), p1 = new Vector3(), p2 = new Vector3(), n = new Vector3(), c = new Vector3()
    for (let i = 0; i < index.count; i += 3) {
        p0.fromBufferAttribute(position, index.getX(i))
        p1.fromBufferAttribute(position, index.getX(i + 1))
        p2.fromBufferAttribute(position, index.getX(i + 2))
        n.subVectors(p1, p0).cross(c.subVectors(p2, p0))
        c.addVectors(p0, p1).add(p2).divideScalar(3).sub(a.position) // from the centre of the box to the face
        expect(n.dot(c)).toBeGreaterThan(0) // the face normal (counter-clockwise) points out of the box
    }
})

test('a hidden material (visible false) is not traced, and hiding or showing it rebuilds the BVH', () => {
    const scene = new Scene()
    const first = new MeshPhysicalMaterial({transmission: 1, thickness: 1, ior: 1.5})
    const second = new MeshPhysicalMaterial({transmission: 1, thickness: 1, ior: 1.4})
    const mesh = new Mesh(new BoxGeometry(), [first, first, first, second, second, second])
    scene.add(mesh)
    const {lib, record} = recordingLib()
    const tracer = new TransmissionGlassTracer(lib)
    tracer.isTracedMaterial = () => true
    second.visible = false
    tracer.update(scene, camera)
    expect(tracer.triangleCount).toBe(6)
    expect(tracer.tracesMaterial(second)).toBe(false)
    second.visible = true
    tracer.update(scene, camera)
    expect(record.builds).toBe(2)
    expect(tracer.triangleCount).toBe(12)
    first.visible = second.visible = false // no traced surface left: the mesh is not traced
    tracer.update(scene, camera)
    expect(tracer.traces(mesh)).toBe(false)
})

test('an indexed mesh without normals gets them from its own triangles (the index)', () => {
    const {scene, traced, a} = makeScene()
    a.geometry.deleteAttribute('normal')
    const {lib, record} = recordingLib()
    const tracer = new TransmissionGlassTracer(lib)
    tracer.isTracedMaterial = m => m === traced
    tracer.update(scene, camera)
    const g = record.geometry!
    const position = g.attributes.position, data = g.attributes.traceData
    const p = new Vector3(), n = new Vector3()
    for (let i = 0; i < data.count; i++) {
        p.fromBufferAttribute(position, i).sub(a.position)
        n.fromBufferAttribute(data, i)
        // each face of the box has its own 4 vertices: its normal is the face's, along the axis the vertex is out on
        expect(n.length()).toBeCloseTo(1)
        expect(n.dot(p)).toBeCloseTo(0.5)
    }
})

test('only the triangles of the draw range are traced, and a change of the range rebuilds the BVH', () => {
    const {scene, traced, a} = makeScene()
    const {lib, record} = recordingLib()
    const tracer = new TransmissionGlassTracer(lib)
    tracer.isTracedMaterial = m => m === traced
    a.geometry.setDrawRange(6, 12) // 2 faces of the box, 4 triangles
    tracer.update(scene, camera)
    expect(tracer.triangleCount).toBe(4)
    a.geometry.setDrawRange(0, Infinity)
    tracer.update(scene, camera)
    expect(record.builds).toBe(2)
    expect(tracer.triangleCount).toBe(12)
})

test('a new or edited index rebuilds the BVH', () => {
    const {scene, traced, a} = makeScene()
    const {lib, record} = recordingLib()
    const tracer = new TransmissionGlassTracer(lib)
    tracer.isTracedMaterial = m => m === traced
    tracer.update(scene, camera)
    a.geometry.setIndex(Array.from(a.geometry.index!.array).slice(0, 18)) // a new index of 6 triangles
    tracer.update(scene, camera)
    expect(record.builds).toBe(2)
    expect(tracer.triangleCount).toBe(6)
    a.geometry.index!.setX(0, 1) // edited in place
    a.geometry.index!.needsUpdate = true
    tracer.update(scene, camera)
    expect(record.builds).toBe(3)
    tracer.update(scene, camera)
    expect(record.builds).toBe(3) // unchanged: no rebuild
})

test('a mesh on no layer of the camera is not traced, and a change of the layers rebuilds', () => {
    const {scene, traced, a} = makeScene()
    const tracer = new TransmissionGlassTracer(bvhLib as unknown as TransmissionTracerBVHLib)
    tracer.isTracedMaterial = m => m === traced
    expect(tracer.update(scene, camera)).toBe(true)
    expect(tracer.traces(a)).toBe(true)
    a.layers.set(3)
    expect(tracer.update(scene, camera)).toBe(false)
    expect(tracer.traces(a)).toBe(false)
    expect(tracer.ready).toBe(false) // no traced triangles left: released
    const onLayer = new PerspectiveCamera()
    onLayer.layers.enable(3)
    expect(tracer.update(scene, onLayer)).toBe(true)
    expect(tracer.traces(a)).toBe(true) // built again
})

test('instanced, batched and skinned meshes are not traced (the BVH is of the static geometry)', () => {
    const {scene, traced, a} = makeScene()
    const tracer = new TransmissionGlassTracer(bvhLib as unknown as TransmissionTracerBVHLib)
    tracer.isTracedMaterial = m => m === traced
    const instanced = new InstancedMesh(new BoxGeometry(), traced, 2)
    const batched = new BatchedMesh(2, 64, 64, traced)
    batched.addInstance(batched.addGeometry(new BoxGeometry()))
    const skinned = new SkinnedMesh(new BoxGeometry(), traced)
    skinned.bind(new Skeleton([]))
    scene.add(instanced, batched, skinned)
    scene.updateMatrixWorld()
    expect(batched.geometry.attributes.position).toBeDefined()
    expect(tracer.update(scene, camera)).toBe(true)
    expect(tracer.traces(a)).toBe(true)
    expect(tracer.traces(instanced)).toBe(false)
    expect(tracer.traces(batched)).toBe(false)
    expect(tracer.traces(skinned)).toBe(false)
})

test('a flat-shaded material is traced with its face normals, and a change of flatShading rebuilds', () => {
    const {scene, traced} = makeScene()
    const tracer = new TransmissionGlassTracer(bvhLib as unknown as TransmissionTracerBVHLib)
    tracer.isTracedMaterial = m => m === traced
    const sphere = new Mesh(new SphereGeometry(1, 8, 6), traced)
    scene.remove(...scene.children)
    scene.add(sphere)
    scene.updateMatrixWorld()
    const normals = () => {
        const d = tracer.normals!.image.data as unknown as Float32Array
        return Array.from({length: tracer.triangleCount * 3}, (_, i) => new Vector3(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]))
    }
    // the triangles of a triangle: the same normal at its three vertices only when flat
    const sameInTriangles = (n: Vector3[]) => n.every((v, i) => v.distanceTo(n[i - i % 3]) < 1e-6)
    tracer.update(scene, camera)
    expect(sameInTriangles(normals())).toBe(false)
    traced.flatShading = true
    // outward (away from the centre of the sphere), also for a mirrored mesh
    for (const scaleX of [1, -1]) {
        sphere.scale.x = scaleX
        scene.updateMatrixWorld()
        tracer.update(scene, camera)
        const flat = normals()
        expect(sameInTriangles(flat)).toBe(true)
        const pos = sphere.geometry.attributes.position, index = sphere.geometry.index!
        const centre = new Vector3()
        for (let t = 0; t < index.count / 3; t++) {
            centre.set(0, 0, 0)
            for (let k = 0; k < 3; k++) centre.add(new Vector3().fromBufferAttribute(pos, index.getX(t * 3 + k)))
            centre.x *= scaleX
            // the vertices of the merged geometry follow the source triangles (toNonIndexed): 3 per triangle
            expect(flat[t * 3].dot(centre)).toBeGreaterThan(0)
            expect(flat[t * 3].length()).toBeCloseTo(1)
        }
    }
})

test('without traced triangles after a build, the BVH is released: not ready, nothing stale to trace', () => {
    const {scene, traced, a} = makeScene()
    const tracer = new TransmissionGlassTracer(bvhLib as unknown as TransmissionTracerBVHLib)
    tracer.isTracedMaterial = m => m === traced
    expect(tracer.update(scene, camera)).toBe(true)
    expect(tracer.ready).toBe(true)
    a.visible = false
    expect(tracer.update(scene, camera)).toBe(false)
    expect(tracer.ready).toBe(false)
    expect(tracer.bvh).toBeUndefined()
    expect(tracer.triangleCount).toBe(0)
    a.visible = true
    expect(tracer.update(scene, camera)).toBe(true)
    expect(tracer.ready).toBe(true)
})

test('the clipping table has the planes of each traced material as three clips them', () => {
    const {scene, traced, other} = makeScene()
    const tracer = new TransmissionGlassTracer(bvhLib as unknown as TransmissionTracerBVHLib)
    tracer.isTracedMaterial = m => m === traced || m === other
    const global = new Plane(new Vector3(0, 1, 0), 0.5)
    const own = [new Plane(new Vector3(1, 0, 0), 0), new Plane(new Vector3(0, 0, 1), -0.25)]
    traced.clippingPlanes = own
    const renderer = {clippingPlanes: [] as Plane[], localClippingEnabled: false}
    const row = (material: MeshPhysicalMaterial) => {
        const t = tracer.clipping, w = t.image.width, i = tracer.materialIndex.get(material)!
        return Array.from((t.image.data as unknown as Float32Array).slice(i * w * 4, (i + 1) * w * 4))
    }
    // the material's own planes only with localClippingEnabled, as three
    tracer.update(scene, camera, renderer)
    expect(tracer.clipped).toBe(false)
    tracer.update(scene, camera)
    expect(tracer.clipped).toBe(false)
    renderer.localClippingEnabled = true
    tracer.update(scene, camera, renderer)
    expect(tracer.clipped).toBe(true)
    expect(row(traced)).toEqual([2, 2, 0, 0, 1, 0, 0, 0, 0, 0, 1, -0.25])
    expect(row(other)).toEqual(Array(12).fill(0))
    // clipIntersection: the own planes clip only together; the global planes clip alone, for every material
    traced.clipIntersection = true
    renderer.clippingPlanes = [global]
    tracer.update(scene, camera, renderer)
    expect(row(traced)).toEqual([3, 1, 0, 0, 0, 1, 0, 0.5, 1, 0, 0, 0, 0, 0, 1, -0.25])
    expect(row(other).slice(0, 8)).toEqual([1, 1, 0, 0, 0, 1, 0, 0.5])
    // unchanged: not uploaded again
    const same = tracer.clipping.version
    tracer.update(scene, camera, renderer)
    expect(tracer.clipping.version).toBe(same)
    traced.clippingPlanes = null as any
    renderer.clippingPlanes = []
    tracer.update(scene, camera, renderer)
    expect(tracer.clipped).toBe(false)
})

test('a material whose alpha cut discards a part of its surface is not traced; the BVH is rebuilt without it', () => {
    const glass = (p: Partial<MeshPhysicalMaterial>) => Object.assign(new MeshPhysicalMaterial({transmission: 1, thickness: 1}), p)
    // the cut keeps all of it: traced
    expect(transmissionAlphaCutDiscards(glass({}))).toBe(false)
    expect(transmissionAlphaCutDiscards(glass({alphaTest: 0.5, opacity: 1}))).toBe(false)
    expect(transmissionAlphaCutDiscards(glass({alphaTest: 0.5, opacity: 0.5}))).toBe(false) // discard where alpha < 0.5
    expect(transmissionAlphaCutDiscards(glass({alphaHash: true, opacity: 1}))).toBe(false)
    expect(transmissionAlphaCutDiscards(glass({opacity: 0}))).toBe(false) // no cut: drawn, transparent
    // it discards: all of it, or per pixel from a texture's alpha
    expect(transmissionAlphaCutDiscards(glass({alphaTest: 0.5, opacity: 0}))).toBe(true)
    expect(transmissionAlphaCutDiscards(glass({alphaTest: 0.5, map: new Texture()}))).toBe(true)
    expect(transmissionAlphaCutDiscards(glass({alphaTest: 0.5, alphaMap: new Texture()}))).toBe(true)
    expect(transmissionAlphaCutDiscards(glass({alphaHash: true, opacity: 0.5}))).toBe(true)

    const {scene, traced} = makeScene()
    const tracer = new TransmissionGlassTracer(bvhLib as unknown as TransmissionTracerBVHLib)
    tracer.isTracedMaterial = m => m === traced
    expect(tracer.update(scene, camera)).toBe(true)
    traced.alphaTest = 0.5
    traced.opacity = 0
    expect(tracer.tracesMaterial(traced)).toBe(false)
    expect(tracer.update(scene, camera)).toBe(false) // its only glass: nothing traced
    expect(tracer.ready).toBe(false)
    traced.opacity = 1
    expect(tracer.update(scene, camera)).toBe(true)
})

test('a material with a displacement is not traced; the BVH is rebuilt without it', () => {
    const glass = (p: Partial<MeshPhysicalMaterial>) => Object.assign(new MeshPhysicalMaterial({transmission: 1, thickness: 1}), p)
    expect(transmissionDisplaces(glass({}))).toBe(false)
    expect(transmissionDisplaces(glass({displacementScale: 2}))).toBe(false) // no map: three does not displace
    expect(transmissionDisplaces(glass({displacementMap: new Texture(), displacementScale: 0}))).toBe(false)
    expect(transmissionDisplaces(glass({displacementMap: new Texture()}))).toBe(true) // scale 1
    expect(transmissionDisplaces(glass({displacementMap: new Texture(), displacementScale: 0, displacementBias: 0.1}))).toBe(true)

    const {scene, traced} = makeScene()
    const tracer = new TransmissionGlassTracer(bvhLib as unknown as TransmissionTracerBVHLib)
    tracer.isTracedMaterial = m => m === traced
    expect(tracer.update(scene, camera)).toBe(true)
    traced.displacementMap = new Texture()
    expect(tracer.tracesMaterial(traced)).toBe(false)
    expect(tracer.update(scene, camera)).toBe(false) // its only glass: nothing traced
    traced.displacementScale = 0
    expect(tracer.update(scene, camera)).toBe(true)
})

test('a mesh with a material array traces its groups only: none, no triangles (as three draws nothing)', () => {
    const scene = new Scene()
    const traced = new MeshPhysicalMaterial({transmission: 1, thickness: 1, ior: 1.5})
    const sphere = new SphereGeometry(1, 8, 4) // no groups
    const mesh = new Mesh<SphereGeometry, Material | Material[]>(sphere, [traced])
    scene.add(mesh)
    scene.updateMatrixWorld()
    const tracer = new TransmissionGlassTracer(bvhLib as unknown as TransmissionTracerBVHLib)
    tracer.isTracedMaterial = m => m === traced
    tracer.update(scene, camera)
    expect(tracer.triangleCount).toBe(0)
    expect(tracer.ready).toBe(false)
    sphere.addGroup(0, Infinity, 0)
    tracer.update(scene, camera)
    expect(tracer.triangleCount).toBe(sphere.index!.count / 3)
    // a single material: the whole geometry, groups or not
    mesh.material = traced
    sphere.clearGroups()
    tracer.update(scene, camera)
    expect(tracer.triangleCount).toBe(sphere.index!.count / 3)
})

test('the BVH is built again when a mesh changes between a material and an array of it, with the same geometry', () => {
    const scene = new Scene()
    const traced = new MeshPhysicalMaterial({transmission: 1, thickness: 1, ior: 1.5})
    const sphere = new SphereGeometry(1, 8, 4) // no groups: [traced] draws nothing, traced the whole sphere
    const mesh = new Mesh<SphereGeometry, Material | Material[]>(sphere, traced)
    scene.add(mesh)
    scene.updateMatrixWorld()
    const tracer = new TransmissionGlassTracer(bvhLib as unknown as TransmissionTracerBVHLib)
    tracer.isTracedMaterial = m => m === traced
    tracer.update(scene, camera)
    expect(tracer.triangleCount).toBe(sphere.index!.count / 3)
    mesh.material = [traced]
    tracer.update(scene, camera)
    expect(tracer.triangleCount).toBe(0)
    mesh.material = traced
    tracer.update(scene, camera)
    expect(tracer.triangleCount).toBe(sphere.index!.count / 3)
})
