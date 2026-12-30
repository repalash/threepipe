import {type BufferGeometry, InstancedMesh, type Material, Matrix4, Mesh, SkinnedMesh} from 'three'

/**
 * A stand-in for a mesh with another material, to draw it in a scene of its own without a change to the mesh. It shares the
 * geometry, the skeleton and the instances. Call {@link syncMeshProxy} before each draw.
 */
export function makeMeshProxy(mesh: Mesh, material: Material): Mesh {
    let proxy: Mesh
    if ((mesh as SkinnedMesh).isSkinnedMesh) {
        const from = mesh as SkinnedMesh, to = new SkinnedMesh(mesh.geometry as BufferGeometry, material)
        to.bindMode = from.bindMode
        to.skeleton = from.skeleton
        to.bindMatrix = from.bindMatrix
        to.bindMatrixInverse = from.bindMatrixInverse
        proxy = to
    } else if ((mesh as InstancedMesh).isInstancedMesh) {
        const from = mesh as InstancedMesh, to = new InstancedMesh(mesh.geometry, material, 0)
        to.instanceMatrix = from.instanceMatrix
        proxy = to
    } else proxy = new Mesh(mesh.geometry, material)
    proxy.matrixAutoUpdate = false
    proxy.matrixWorldAutoUpdate = false
    proxy.frustumCulled = false
    proxy.matrixWorld = new Matrix4()
    return proxy
}

export function syncMeshProxy(proxy: Mesh, mesh: Mesh, layers: number) {
    proxy.matrixWorld.copy(mesh.matrixWorld)
    proxy.receiveShadow = mesh.receiveShadow
    proxy.layers.mask = layers
    proxy.morphTargetInfluences = mesh.morphTargetInfluences
    proxy.morphTargetDictionary = mesh.morphTargetDictionary
    if ((mesh as InstancedMesh).isInstancedMesh) {
        const from = mesh as InstancedMesh, to = proxy as InstancedMesh
        to.count = from.count
        to.instanceMatrix = from.instanceMatrix
        to.morphTexture = from.morphTexture
    }
}
