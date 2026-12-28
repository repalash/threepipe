import {Box3, type BufferGeometry, Matrix4, type SkinnedMesh, Sphere, Vector3} from 'threepipe'

interface Rest {
    positions: unknown
    version: number
    /** For each bone: the vertices that it moves, in the space of the mesh at rest */
    bones: (Sphere | undefined)[]
    /** The longest way that a vertex goes for each morph target */
    morphs: number[]
}
const cache = new WeakMap<BufferGeometry, Rest>()
const m = new Matrix4(), v = new Vector3(), d = new Vector3(), s = new Sphere()

function restOf(g: BufferGeometry, bind: Matrix4): Rest {
    const position = g.attributes.position as any, {skinIndex, skinWeight} = g.attributes
    let rest = cache.get(g)
    // a mesh that changes all the time can say when its bounds do
    const version = g.userData.boundsVersion ?? position.version
    if (rest && rest.positions === position && rest.version === version) return rest
    const boxes: (Box3 | undefined)[] = []
    for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).applyMatrix4(bind)
        for (let k = 0; k < 4; k++) if (skinWeight.getComponent(i, k) > 0) (boxes[skinIndex.getComponent(i, k)] ??= new Box3()).expandByPoint(v)
    }
    const morphs = (g.morphAttributes.position ?? []).map(a => {
        let most = 0
        for (let i = 0; i < a.count; i++) {
            d.fromBufferAttribute(a, i)
            if (!g.morphTargetsRelative) d.sub(v.fromBufferAttribute(position, i))
            most = Math.max(most, d.lengthSq())
        }
        return Math.sqrt(most)
    })
    cache.set(g, rest = {positions: position, version, bones: Array.from(boxes, b => b?.getBoundingSphere(new Sphere())), morphs})
    return rest
}

/**
 * A sphere around a mesh with a skeleton in its pose now, in the space of the mesh. A vertex lies between the places where
 * each of its bones would put it, so the spheres around what each bone moves hold it. It is a bit larger than needed, but
 * does not go over the vertices in each frame, like `SkinnedMesh.computeBoundingSphere()`.
 */
export function posedSphere(mesh: SkinnedMesh, target = new Sphere()): Sphere {
    const {bones, morphs} = restOf(mesh.geometry, mesh.bindMatrix), {skeleton} = mesh
    target.makeEmpty()
    // morph targets move the vertices before the bones do
    let morph = 0
    mesh.morphTargetInfluences?.forEach((w, i) => { morph += Math.abs(w) * (morphs[i] ?? 0) })
    morph *= mesh.bindMatrix.getMaxScaleOnAxis()
    bones.forEach((sphere, i) => {
        if (!sphere || !skeleton.bones[i]) return
        m.multiplyMatrices(skeleton.bones[i].matrixWorld, skeleton.boneInverses[i]).premultiply(mesh.bindMatrixInverse)
        s.copy(sphere).radius += morph
        target.union(s.applyMatrix4(m))
    })
    return target
}
