import {Box3, type BufferGeometry, Matrix4, type Mesh, type SkinnedMesh, Sphere, Vector3} from 'three'
import {attributeState} from './attribute-state'

interface Rest {
    state: unknown[]
    /** For each bone: the vertices that it moves, as they are in the geometry. All of them in the first, without a skeleton */
    bones: (Sphere | undefined)[]
    /** The longest way that a vertex goes for each morph target */
    morphs: number[]
}
const cache = new WeakMap<BufferGeometry, Rest>()
const m = new Matrix4(), v = new Vector3(), d = new Vector3(), s = new Sphere()

function restOf(g: BufferGeometry): Rest {
    const position = g.attributes.position as any, {skinIndex, skinWeight} = g.attributes
    let rest = cache.get(g)
    // a mesh that changes all the time can say when its bounds do
    const state = attributeState(position)
    if (g.userData.boundsVersion !== undefined) state[2] = g.userData.boundsVersion
    state.push(...[skinIndex, skinWeight, ...g.morphAttributes.position ?? []].flatMap(a => attributeState(a as any)), g.morphTargetsRelative)
    if (rest && rest.state.every((x, i) => x === state[i])) return rest
    const boxes: (Box3 | undefined)[] = []
    for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i)
        if (!skinIndex || !skinWeight) (boxes[0] ??= new Box3()).expandByPoint(v)
        else for (let k = 0; k < 4; k++) if (skinWeight.getComponent(i, k) > 0) (boxes[skinIndex.getComponent(i, k)] ??= new Box3()).expandByPoint(v)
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
    cache.set(g, rest = {state, bones: Array.from(boxes, b => b?.getBoundingSphere(new Sphere())), morphs})
    return rest
}

/**
 * A sphere around a mesh in its pose now, with its skeleton and its morph targets, in the space of the mesh. A vertex lies
 * between the places where each of its bones would put it, so the spheres around what each bone moves hold it. It is a bit
 * larger than needed, but does not go over the vertices in each frame, like `SkinnedMesh.computeBoundingSphere()`.
 */
export function posedSphere(mesh: Mesh, target = new Sphere()): Sphere {
    const {bones, morphs} = restOf(mesh.geometry), {skeleton, bindMatrix, bindMatrixInverse} = mesh as SkinnedMesh
    target.makeEmpty()
    // morph targets move the vertices before the bones do
    let morph = 0
    mesh.morphTargetInfluences?.forEach((w, i) => { morph += Math.abs(w) * (morphs[i] ?? 0) })
    if (!skeleton || !mesh.geometry.attributes.skinIndex) {
        bones.forEach(sphere => sphere && target.union(sphere))
        if (!target.isEmpty()) target.radius += morph
        return target
    }
    bones.forEach((sphere, i) => {
        if (!sphere || !skeleton.bones[i]) return
        m.multiplyMatrices(skeleton.bones[i].matrixWorld, skeleton.boneInverses[i]).premultiply(bindMatrixInverse).multiply(bindMatrix)
        s.copy(sphere).radius += morph
        target.union(s.applyMatrix4(m))
    })
    return target
}
