import {IObject3D, InstancedMesh, Matrix4, Mesh, Object3D, Quaternion, Vector3} from 'threepipe'
import {type Pose} from './motion.js'
import type {Derivation, Node} from './blocks.js'
import {thin} from './scene.js'

/** One piece of the finished thing: where it is drawn, the pose it was made for, and where it is now (null: not to be seen) */
export interface Piece {of: InstancedMesh | Mesh, k: number, base: Matrix4, leaf: Node, home: Pose, now: Pose | null}

const m = new Matrix4(), inv = new Matrix4(), NONE = new Matrix4().makeScale(0, 0, 0)
const a = new Matrix4(), b = new Matrix4(), one = new Vector3(1, 1, 1), size = new Vector3(), back = new Quaternion(), none = new Vector3()
/** The matrix that takes a thing made for the pose `home` to the pose `now` */
export function carry(home: Pose, now: Pose, out: Matrix4): Matrix4 {
    size.set(now.s.x / home.s.x, now.s.y / home.s.y, now.s.z / home.s.z)
    a.compose(now.p, now.q, size)
    b.compose(none, back.copy(home.q).invert(), one).multiply(out.makeTranslation(-home.p.x, -home.p.y, -home.p.z))
    return out.multiplyMatrices(a, b)
}

/** The finished thing, taken as its single pieces, each of which can be put anywhere */
export class Made {
    object?: IObject3D
    pieces: Piece[] = []
    /** what the grammar's finishing touches add over the pieces (moss, straps): seen when all is at rest */
    rest: IObject3D[] = []
    /** pieces of what stood here before, on their way out */
    readonly leaving = new Object3D()

    set(object: IObject3D, tree: Derivation) {
        this.object = object
        this.pieces = []
        this.rest = []
        object.updateMatrixWorld(true)
        object.traverse(o => {
            if (!o.isMesh) return
            o.castShadow = o.receiveShadow = true
            for (const l of [(o as unknown as Mesh).material].flat() as any[]) if (l.alphaTest > 0 || /tuft/i.test(o.name)) {
                thin(l)
                // the sun shines through a leaf
                if (l.map && !l.emissiveMap) { l.emissiveMap = l.map; l.emissive.set('#ffffff'); l.emissiveIntensity = 0.2 }
                // (far off, the holes of a leaf's picture run into the leaf: with the cut as it is close by, only twigs are left)
                if (l.alphaTest > 0.12) l.alphaTest = 0.12
                l.setDirty?.()
            }
            const terminals = (o.userData as {terminals?: number[]}).terminals, of = o as unknown as InstancedMesh
            if (!terminals) { this.rest.push(o); return }
            of.frustumCulled = false
            if (!of.isInstancedMesh) of.matrixAutoUpdate = false
            terminals.forEach((t, k) => {
                const base = new Matrix4(), leaf = tree.leaves[t]
                if (of.isInstancedMesh) of.getMatrixAt(k, base); else base.copy(o.matrix)
                this.pieces.push({of, k, base: base.premultiply(o.parent!.matrixWorld), leaf, home: leaf.box, now: leaf.box})
            })
        })
    }

    put(piece: Piece, pose: Pose | null) {
        piece.now = pose
        if (pose) m.multiplyMatrices(carry(piece.home, pose, m), piece.base).premultiply(inv.copy(piece.of.parent!.matrixWorld).invert()); else m.copy(NONE)
        if ((piece.of as InstancedMesh).isInstancedMesh) { (piece.of as InstancedMesh).setMatrixAt(piece.k, m); (piece.of as InstancedMesh).instanceMatrix.needsUpdate = true } else { piece.of.matrix.copy(m); piece.of.matrixWorldNeedsUpdate = true; piece.of.visible = !!pose }
    }

    /** a copy of a piece, to leave after its thing is gone */
    ghost(piece: Piece): {mesh: Mesh, put(pose: Pose | null): void} {
        const mesh = new Mesh(piece.of.geometry, piece.of.material as any), {home} = piece, base = piece.base.clone()
        mesh.castShadow = mesh.receiveShadow = true
        mesh.matrixAutoUpdate = false
        mesh.frustumCulled = false
        this.leaving.add(mesh)
        return {mesh, put: pose => { mesh.visible = !!pose; if (pose) { mesh.matrix.multiplyMatrices(carry(home, pose, m), base); mesh.matrixWorldNeedsUpdate = true } }}
    }
}
