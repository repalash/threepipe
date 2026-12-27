import {type BufferGeometry, Object3D2, type InstancedMesh, type Material, Matrix4, mergeGeometries, Mesh2, type Object3D, PhysicalMaterial} from 'threepipe'
import {instancesOf, rangeOf} from '../board/batch.js'

// A piece as an ordinary model for a GLB: its instanced and batched parts made plain, one mesh a material.

export function plainModel(objects: Object3D[]): Object3D2 {
    const sets = new Map<Material, BufferGeometry[]>()
    const add = (m: Material, g: BufferGeometry, x: Matrix4) => {
        const c = g.index ? g.toNonIndexed() : g.clone()
        for (const n of Object.keys(c.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(n)) c.deleteAttribute(n)
        c.morphAttributes = {}
        c.applyMatrix4(x)
        let s = sets.get(m)
        if (!s) sets.set(m, s = [])
        s.push(c)
    }
    const x = new Matrix4()
    for (const o of objects) {
        o.updateMatrixWorld(true)
        // (with the meshes it lent to the batch on show: ../board/items.ts)
        const parts: any[] = [...o.userData.lent ?? []]
        o.traverse(c => { if ((c as any).isMesh) parts.push(c) })
        for (const m of parts) {
            const world = m.userData.at ?? m.matrixWorld
            const material = (Array.isArray(m.material) ? m.material[0] : m.material) as Material
            if (m.isBatchedMesh) {
                const all = m.geometry as BufferGeometry
                for (const [i, id] of instancesOf(m).entries()) {
                    m.getMatrixAt(i, x)
                    const r = rangeOf(m, id), part = all.clone()
                    part.setIndex(Array.from({length: r.count}, (_, k) => all.index ? all.index.getX(r.start + k) : r.start + k))
                    add(material, part, x.premultiply(world))
                }
            } else for (let i = 0; i < (m.isInstancedMesh ? m.count : 1); i++) {
                if (m.isInstancedMesh) (m as InstancedMesh).getMatrixAt(i, x)
                else x.identity()
                add(material, m.geometry, x.premultiply(world))
            }
        }
    }
    const root = new Object3D2()
    for (const [m, list] of sets) {
        const names = list.map(g => new Set(Object.keys(g.attributes))), shared = [...names[0]].filter(n => names.every(s => s.has(n)))
        for (const g of list) for (const n of Object.keys(g.attributes)) if (!shared.includes(n)) g.deleteAttribute(n)
        const s = m as PhysicalMaterial, plain = new PhysicalMaterial({color: s.color, map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap, metalnessMap: s.metalnessMap, roughness: s.roughness, metalness: s.metalness,
            transparent: s.transparent, opacity: s.opacity, side: s.side, vertexColors: shared.includes('color') && s.vertexColors})
        plain.name = m.name
        const mesh = new Mesh2(mergeGeometries(list, false) as any, plain as any)
        mesh.name = m.name
        root.add(mesh)
    }
    return root
}
