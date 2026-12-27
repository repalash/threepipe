import {Box3, type BufferGeometry, InstancedMesh, type Material, Matrix4, type Mesh, type Object3D, Vector3} from 'threepipe'
import {GardenPlants, type meadowMaterials} from '../keyart/meadow.js'

/** The grammars' round leaf crowns drawn as real shrubs, as the game does (view/buildings.ts): one fitted in each crown's box */
export function crowns(mats: ReturnType<typeof meadowMaterials>): (o: Object3D) => Object3D {
    const hedge = new GardenPlants(mats, 9)
    hedge.shrub(0, 0, 0, 0.7)
    hedge.finish()
    let leaves: BufferGeometry | undefined
    hedge.root.traverse(o => { if ((o as Mesh).isMesh && (o as Mesh).material === mats.Leaves) leaves = (o as Mesh).geometry })
    leaves!.computeBoundingBox()
    const lb = new Box3().copy(leaves!.boundingBox!), ls = lb.getSize(new Vector3()), lc = lb.getCenter(new Vector3())
    return o => {
        const found: InstancedMesh[] = []
        o.traverse(c => { const m = c as InstancedMesh; if (m.isMesh && /^Leaves/.test((m.material as Material).name)) found.push(m) })
        for (const m of found) {
            m.geometry.computeBoundingBox()
            const b = m.geometry.boundingBox!, s = b.getSize(new Vector3()), c = b.getCenter(new Vector3())
            const fit = new Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new Matrix4().makeScale(s.x * 1.12 / ls.x, s.y * 1.05 / ls.y, s.z * 1.12 / ls.z)).multiply(new Matrix4().makeTranslation(-lc.x, -lc.y, -lc.z))
            const n = m.isInstancedMesh ? m.count : 1, out = new InstancedMesh(leaves!, mats.Leaves, n), x = new Matrix4()
            for (let i = 0; i < n; i++) {
                if (m.isInstancedMesh) m.getMatrixAt(i, x)
                else x.identity()
                out.setMatrixAt(i, x.multiply(fit))
            }
            m.updateMatrix()
            out.applyMatrix4(m.matrix)
            Object.assign(out.userData, {terminals: m.userData.terminals, meshIds: m.userData.meshIds})
            m.parent!.add(out)
            m.removeFromParent()
        }
        return o
    }
}
