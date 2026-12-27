import {Box3, Matrix4, type Mesh, type Object3D, Vector3} from 'threepipe'

// What is named in the picture of an item, and where: each of its parts that can be seen, and nothing that is no part of it
// (tests/unit/grammar-rts/items.test.ts). A place is a share of the item's box (0 … 1 along x, y, z), or metres from its own
// middle; with the name of a material it goes to the nearest point drawn with it.

export interface Named {
    /** a part's id, or a setting of the item's own (land.hill) */
    id: string
    at: [x: number, y: number, z: number]
    on?: RegExp
    metres?: boolean
}
const n = (id: string, x: number, y: number, z: number, on?: RegExp): Named => ({id, at: [x, y, z], on: on ?? /./})
const m = (id: string, x: number, y: number, z: number): Named => ({id, at: [x, y, z], metres: true})

export const NAMES: Record<string, Named[]> = {
    'leaf-sprig': [n('leaf-shape', 0.5, 1, 0.5), n('leaf-colour', 0.1, 0.5, 0.2)],
    'grass-blades': [n('grass-blade-shape', 0.75, 1, 0.5), n('grass-colour', 0.2, 0.6, 0.3)],
    'sand-grains': [n('sand-grain-shape', 0.75, 1, 0.5), n('sand-grain-colour', 0.2, 0.6, 0.3)],
    'wild-flower': [n('blossom-shape', 0.7, 1, 0.8, /Bloom/), n('petal-colour', 0.2, 0.9, 0.5, /Bloom/), n('grass-blade-shape', 0.9, 0.3, 0.2, /Stems/), n('grass-colour', 0.1, 0.3, 0.1, /Stems/)],
    'grass-tuft': [n('grass-blade-shape', 0.95, 1, 0.5), n('grass-colour', 0.1, 0.7, 0.5)],
    'round-bush': [n('leaf-sprig', 0.5, 0.95, 0.4)],
    'tall-bush': [n('leaf-sprig', 0.6, 0.3, 0.3, /Leaf/), n('wild-flower', 0.4, 1, 0.5, /Bloom/)],
    'flowering-bush': [n('round-bush', 0.6, 0.9, 0.5, /Leaf/), n('wild-flower', 0.3, 0.5, 0.05, /Bloom/)],
    'small-tree': [n('round-bush', 0.6, 0.9, 0.4, /Leaf/), n('tree-bark', 0.5, 0.2, 0.5, /Bark/)],
    'garden-fence': [n('board-shape', 1, 1, 0.5), n('garden-wood', 0.3, 0.7, 0.5)],
    'garden-path': [n('paving-slab-shape', 0.7, 1, 0.8), n('paving-stone', 0.3, 1, 0.2)],
    'paved-lane': [n('paving-slab-shape', 0.8, 1, 0.5), n('paving-stone', 0.2, 1, 0.5)],
    'flower-pot': [n('flowering-bush', 0.5, 1, 0.5, /Bush/), n('pot-shape', 0.9, 0.35, 0.3, /Glazed/), n('pot-glaze', 0.2, 0.15, 0.1, /Glazed/)],
    'water-barrel': [n('pot-shape', 0.5, 1, 0.9), n('barrel-wood', 0.5, 0.5, 0)],
    'wood-pile': [n('board-shape', 0.8, 1, 0.5), n('garden-wood', 0.2, 0.5, 0)],
    'cabbage-bed': [n('leaf-sprig', 0.6, 1, 0.6, /Bush/), n('garden-soil', 0.35, 0.3, 0.35, /soil/), n('board-shape', 1, 0.6, 0.5, /Fence/), n('garden-wood', 0.4, 0.6, 0, /Fence/)],
    'garden-bench': [n('board-shape', 0.9, 1, 0.5), n('bench-paint', 0.1, 0.5, 0.2)],
    'washing-line': [n('board-shape', 1, 1, 0.5, /Fence/), n('hanging-cloth-shape', 0.75, 0.6, 0.5, /Washing/), n('cloth-fabric', 0.2, 0.7, 0.5, /Washing/), n('garden-wood', 0, 0.4, 0.5, /Fence/)],
    'town-centre-base': [n('house-stone', 0.6, 1, 0, /stone/)], 'town-centre-wall': [n('house-timber', 0.95, 0.75, 0, /oak/), n('house-plaster', 0.35, 0.3, 0, /lime/)],
    'town-centre-window': [n('house-timber', 0.6, 0.95, 0, /oak/), n('window-glass', 0.45, 0.6, 0, /Glass/), n('house-stone', 0.5, 0, 0, /stone/), n('door-paint', 1, 0.4, 0, /paint/), n('house-iron', 0.95, 0.75, 0, /iron/)],
    'town-centre-door': [n('door-paint', 0.6, 0.6, 0, /paint/), n('house-iron', 0.8, 0.8, 0, /iron/), n('house-timber', 0.5, 1, 0, /oak/)], 'town-centre-roof': [n('house-slate', 0.5, 0.6, 0.1, /slate/), n('house-timber', 1, 0.3, 0.05, /oak/)],
    'town-centre-chimney': [n('house-brick', 0.5, 0.5, 0, /brick/), n('house-stone', 0.6, 0.85, 0, /stone/), n('house-iron', 0.2, 0.95, 0.3, /iron/)], 'town-centre-tower': [n('house-slate', 0.5, 0.95, 0.3, /slate/), n('house-timber', 0.8, 0.55, 0, /oak/), n('door-paint', 0.3, 0.35, 0, /paint/), n('house-stone', 0.7, 0.15, 0, /stone/), n('house-iron', 0.4, 0.6, 0.4, /iron/)],
    'player-flag': [n('flag-shape', 0, 0.35, 0.5, /pole/), n('coat-fabric', 0.7, 0.9, 0.5, /cloth/)],
    'town-centre': [n('town-centre-tower', 0.5, 0.93, 0.55, /slate/), n('town-centre-chimney', 0.8, 0.85, 0.55, /brick/), n('town-centre-roof', 0.75, 0.62, 0.35, /slate/), n('town-centre-wall', 0.97, 0.3, 0.6, /lime/), n('town-centre-window', 0.3, 0.32, 0.15, /Glass/), n('town-centre-door', 0.5, 0.12, 0.15, /paint/), n('town-centre-base', 0.95, 0.02, 0.15, /stone/), n('player-flag', 0.8, 0.3, 0, /cloth/)],
    'berry-bush': [n('round-bush', 0.55, 1, 0.5, /Lea/), n('berry-shape', 0.8, 0.5, 0.1, /Berries/), n('berry-colour', 0.25, 0.4, 0.05, /Berries/)], 'tree-grove': [n('small-tree', 0.6, 0.95, 0.5, /Lea/)], 'stone-outcrop': [n('boulder-shape', 0.55, 1, 0.5), n('boulder-stone', 0.2, 0.4, 0.1)],
    'cottage': [n('house-brick', 0.9, 0.95, 0.5, /brick/), n('house-thatch', 0.4, 0.85, 0.3, /thatch/), n('house-timber', 1, 0.5, 0.4, /oak/), n('house-plaster', 1, 0.3, 0.7, /lime/), n('window-glass', 0.75, 0.3, 0.1, /Glass/), n('door-paint', 0.45, 0.25, 0.1, /paint/), n('house-iron', 0.4, 0.3, 0.1, /iron/), n('house-stone', 0.8, 0.03, 0, /stone/)],
    'cottage-with-garden': [m('cottage', 0, 6.2, 1), m('washing-line', 3.6, 1.9, -3.75), m('cabbage-bed', -3.9, 0.45, -4.5), m('flower-pot', -0.95, 0.8, -2.8), m('garden-bench', 2.5, 0.5, -2.95), m('water-barrel', -4, 0.95, -1.2), m('wood-pile', 4.55, 0.6, 0.8), m('garden-fence', 6.6, 1.1, 3), m('garden-path', 0, 0.1, -5), m('round-bush', 5.6, 1.1, -5), m('tall-bush', -3, 1.1, -2.15), m('flowering-bush', -5.7, 1.1, -1.7), m('grass-blades', 4, 0.1, -5.6), m('wild-flower', -3, 0.3, -6.2)],
    'ground-cell': [],
    'ground': [],
    'map-shape': [m('map-shape.hill', -46, 0, 52), m('map-shape.terrace', 78, 0, 44), m('map-shape.hollow', -6, 0, -46), m('map-shape.sand', 2, 0, 6), m('ground', 60, 0, -90)],
    'stream': [m('water', 0.6, 0.05, -0.4), n('river-stone-shape', 0.8, 1, 1, /River/), n('river-stone', 0.2, 1, 1, /River/)],
}

const v = new Vector3(), mat4 = new Matrix4(), one = new Box3()

/** the box round what is seen of an object (three's own counts what is hidden in it too); `userData.seen` is its own word for it */
export function seenBox(o: Object3D, out = new Box3()): Box3 {
    out.makeEmpty()
    const add = (x: Object3D) => {
        const c = x as Mesh & {count?: number, isBatchedMesh?: boolean, isInstancedMesh?: boolean, boundingBox?: Box3 | null, computeBoundingBox?: () => void}
        if (x.userData.seen) { out.union(one.copy(x.userData.seen).applyMatrix4(x.matrixWorld)); return }
        if (c.isMesh && c.count !== 0) {
            if (c.isBatchedMesh || c.isInstancedMesh) c.computeBoundingBox!(); else c.geometry.computeBoundingBox()
            out.union(one.copy((c.isBatchedMesh || c.isInstancedMesh ? c.boundingBox : c.geometry.boundingBox)!).applyMatrix4(c.matrixWorld))
        }
        for (const k of x.children) if (k.visible) add(k)
    }
    add(o)
    return out
}
/** the places of an item's names, in the world */
export function placeNames(id: string, o: Object3D, box: Box3, ground?: (x: number, z: number) => number): {id: string, at: Vector3}[] {
    const size = box.getSize(new Vector3())
    // (what is off a small map has no place on it)
    const there = (NAMES[id] ?? []).filter(({at, metres}) => !metres || !ground || at[0] > box.min.x && at[0] < box.max.x && at[2] > box.min.z && at[2] < box.max.z)
    return there.map(({id: part, at, on, metres}) => {
        if (metres) { const p = new Vector3(...at); if (ground) p.y = ground(p.x, p.z); return {id: part, at: p.applyMatrix4(o.matrixWorld)} }
        const want = new Vector3(...at).multiply(size).add(box.min), best = want.clone()
        let near = Infinity
        const look = (c: any, world: Matrix4, from: number, count: number) => {
            const p = c.geometry.attributes.position, index = c.geometry.index, step = Math.max(1, Math.floor(count / 1500))
            for (let k = from; k < from + count; k += step) {
                const d = v.fromBufferAttribute(p, index ? index.getX(k) : k).applyMatrix4(world).distanceToSquared(want)
                if (d < near) { near = d; best.copy(v) }
            }
        }
        o.traverse(x => {
            const c = x as Mesh & {isBatchedMesh?: boolean, isInstancedMesh?: boolean, /* (r168 has no public way to a piece's range) */ _drawInfo: {active: boolean, geometryIndex: number}[], _drawRanges: {start: number, count: number}[], getMatrixAt(i: number, m: Matrix4): void}
            if (!c.isMesh || c.isInstancedMesh || !c.visible || !on!.test((c.material as any).name + ' ' + c.name)) return
            if (c.isBatchedMesh) {
                for (let i = 0; i < c._drawInfo.length; i++) { if (!c._drawInfo[i].active) continue; const r = c._drawRanges[c._drawInfo[i].geometryIndex]; c.getMatrixAt(i, mat4); look(c, mat4.premultiply(c.matrixWorld), r.start, r.count) }
            } else { const all = c.geometry.index?.count ?? c.geometry.attributes.position.count, r = c.geometry.drawRange; look(c, c.matrixWorld, r.start, Math.min(all, r.count)) }
        })
        // (a material that is not in it now, a thatch on a bare frame: no name)
        return near === Infinity && on!.source !== '.' ? null : {id: part, at: best}
    }).filter(t => !!t)
}
