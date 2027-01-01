import {HOME_NAMES} from './home-names.js'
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
    ...HOME_NAMES,
    // the general things, and the variants made of them
    'timber-building': [n('flowering-bush', 0.55, 0.35, 0, /Blossoms/), n('round-bush', 0.95, 0.3, 0.3, /Leaves/), n('building-chimney', 0.85, 0.9, 0.55, /brick/), n('building-roof', 0.6, 0.75, 0.3, /thatch|slate/), n('building-wall', 0.97, 0.35, 0.6, /lime/), n('building-window', 0.3, 0.4, 0.05, /Glass/), n('building-door', 0.5, 0.15, 0.05, /paint/), n('building-base', 0.95, 0.02, 0.05, /stone/), n('building-tower', 0.5, 1, 0.5, /tower/)],
    'cottage': [n('timber-building', 0.6, 0.85, 0.3)], 'town-hall': [n('timber-building', 0.6, 0.75, 0.3)],
    'plot': [n('timber-building', 0.5, 0.9, 0.5, /slate|thatch/), n('rail-fence', 0.95, 0.1, 0, /Fence wood/), n('paving', 0.5, 0.02, 0.1, /Paving/), n('bush', 0.9, 0.1, 0.3, /Leaves/), n('tree', 0.2, 0.4, 1, /Bark/), n('cabbage-bed', 0.8, 0.05, 0.2, /soil/), n('wood-pile', 0.1, 0.05, 0.5, /Hewn|Fence wood/), n('water-barrel', 0.1, 0.05, 0.7, /Barrels/), n('garden-bench', 0.85, 0.05, 0.4, /Bench/), n('flag', 0.6, 0.3, 0.1, /Flag cloth/), n('garden-rule', 0.15, 0.1, 0.9, /wood|life/)],
    'town-centre': [n('town-hall', 0.6, 0.8, 0.5, /slate|thatch/), n('player-flag', 0.4, 0.3, 0.1, /Flag cloth/), n('plot', 0.5, 0, 0.05, /Paving/)], 'cottage-plot': [n('cottage', 0.6, 0.9, 0.5, /slate|thatch/), n('plot', 0.95, 0.1, 0, /Fence wood/)],
    'bush': [n('leaf-sprig', 0.6, 0.9, 0.4, /Lea/), n('wild-flower', 0.3, 0.6, 0.05, /Bloom/), n('berry-shape', 0.85, 0.45, 0.1, /Berries/), n('berry-colour', 0.5, 0.2, 0, /Berries/)],
    'round-bush': [n('bush', 0.5, 0.95, 0.4)], 'tall-bush': [n('bush', 0.5, 0.95, 0.5)], 'flowering-bush': [n('bush', 0.5, 0.95, 0.4)], 'berry-bush': [n('bush', 0.5, 0.95, 0.4)],
    'wild-tree': [n('species-leaf-picture', 0.6, 0.8, 0.4, /Leaves/), n('species-bark', 0.5, 0.15, 0.5, /Bark/)], 'oak-tree': [n('wild-tree', 0.6, 0.9, 0.4)], 'beech-tree': [n('wild-tree', 0.6, 0.9, 0.4)], 'birch-tree': [n('wild-tree', 0.6, 0.9, 0.4)], 'maple-tree': [n('wild-tree', 0.6, 0.9, 0.4)], 'lime-tree': [n('wild-tree', 0.6, 0.9, 0.4)], 'aspen-tree': [n('wild-tree', 0.6, 0.9, 0.4)], 'willow-tree': [n('wild-tree', 0.6, 0.9, 0.4)], 'pine-tree': [n('wild-tree', 0.6, 0.9, 0.4)], 'spruce-tree': [n('wild-tree', 0.6, 0.9, 0.4)], 'fir-tree': [n('wild-tree', 0.6, 0.9, 0.4)], 'larch-tree': [n('wild-tree', 0.6, 0.9, 0.4)], 'rowan-tree': [n('wild-tree', 0.6, 0.9, 0.4)], 'hawthorn-tree': [n('wild-tree', 0.6, 0.9, 0.4)], 'apple-tree': [n('wild-tree', 0.6, 0.9, 0.4)], 'juniper-tree': [n('wild-tree', 0.6, 0.9, 0.4)],
    'tree': [n('round-bush', 0.6, 0.9, 0.4, /Lea/), n('tree-bark', 0.5, 0.2, 0.5, /Bark/)], 'small-tree': [n('tree', 0.6, 0.95, 0.4)],
    'rock-pile': [n('boulder-shape', 0.55, 1, 0.5), n('boulder-stone', 0.2, 0.4, 0.1)], 'stone-outcrop': [n('rock-pile', 0.55, 1, 0.5)], 'painted-rock': [n('boulder-shape', 0.55, 1, 0.5), n('boulder-stone', 0.2, 0.4, 0.1)], 'painted-thicket': [n('bush', 0.5, 0.95, 0.4)],
    'paving': [n('paving-slab-shape', 0.7, 1, 0.8), n('paving-stone', 0.3, 1, 0.2)], 'garden-path': [n('paving', 0.6, 1, 0.6)], 'paved-lane': [n('paving', 0.6, 1, 0.6)],
    'rail-fence': [n('board-shape', 1, 1, 0.5), n('garden-wood', 0.3, 0.7, 0.5)], 'garden-fence': [n('rail-fence', 0.8, 1, 0)],
    'flag': [n('flag-shape', 0, 0.35, 0.5, /pole/), n('coat-fabric', 0.7, 0.9, 0.5, /cloth/)], 'player-flag': [n('flag', 0.5, 0.9, 0.5, /cloth/)],
    'leaf-sprig': [n('leaf-shape', 0.5, 1, 0.5), n('leaf-colour', 0.1, 0.5, 0.2)],
    'grass-blades': [n('grass-blade-shape', 0.75, 1, 0.5), n('grass-colour', 0.2, 0.6, 0.3)],
    'sand-grains': [n('sand-grain-shape', 0.75, 1, 0.5), n('sand-grain-colour', 0.2, 0.6, 0.3)],
    'wild-flower': [n('blossom-shape', 0.7, 1, 0.8, /Bloom/), n('petal-colour', 0.2, 0.9, 0.5, /Bloom/), n('grass-blade-shape', 0.9, 0.3, 0.2, /Stems/), n('grass-colour', 0.1, 0.3, 0.1, /Stems/)],
    'grass-tuft': [n('grass-blade-shape', 0.95, 1, 0.5), n('grass-colour', 0.1, 0.7, 0.5)],
    'flower-pot': [n('flowering-bush', 0.5, 1, 0.5, /Bush/), n('pot-shape', 0.9, 0.35, 0.3, /Glazed/), n('pot-glaze', 0.2, 0.15, 0.1, /Glazed/)],
    'water-barrel': [n('pot-shape', 0.5, 1, 0.9), n('barrel-wood', 0.5, 0.5, 0)],
    'wood-pile': [n('board-shape', 0.8, 1, 0.5), n('garden-wood', 0.2, 0.5, 0)],
    'cabbage-bed': [n('leaf-sprig', 0.6, 1, 0.6, /Bush/), n('garden-soil', 0.35, 0.3, 0.35, /soil/), n('board-shape', 1, 0.6, 0.5, /Fence/), n('garden-wood', 0.4, 0.6, 0, /Fence/)],
    'garden-bench': [n('board-shape', 0.9, 1, 0.5), n('bench-paint', 0.1, 0.5, 0.2)],
    'washing-line': [n('board-shape', 1, 1, 0.5, /Fence/), n('hanging-cloth-shape', 0.75, 0.6, 0.5, /Washing/), n('cloth-fabric', 0.2, 0.7, 0.5, /Washing/), n('garden-wood', 0, 0.4, 0.5, /Fence/)],
    'building-base': [n('house-stone', 0.5, 0.95, 0.1, /stone/)], 'building-wall': [n('house-timber', 0.5, 0.95, 0.1, /oak/), n('house-plaster', 0.15, 0.5, 0.05, /lime/), n('house-stone', 0.85, 0.35, 0.1, /stone/), n('house-gold', 0.3, 0.15, 0.05, /gold/), n('coat-fabric', 0.7, 0.7, 0.05, /cloth/)],
    'building-window': [n('house-timber', 0.5, 0.95, 0.1, /oak/), n('window-glass', 0.15, 0.5, 0.05, /Glass/), n('house-stone', 0.85, 0.35, 0.1, /stone/), n('door-paint', 0.3, 0.15, 0.05, /paint/), n('house-iron', 0.7, 0.7, 0.05, /\biron/), n('house-slate', 0.95, 0.8, 0.3, /slate|moss/)],
    'building-door': [n('door-paint', 0.5, 0.95, 0.1, /paint/), n('house-iron', 0.15, 0.5, 0.05, /\biron/), n('house-timber', 0.85, 0.35, 0.1, /oak/), n('house-stone', 0.3, 0.15, 0.05, /stone/), n('house-gold', 0.7, 0.7, 0.05, /gold/), n('coat-fabric', 0.95, 0.8, 0.3, /cloth/), n('lantern-glow', 0.05, 0.8, 0.3, /glow/), n('house-slate', 0.6, 0.05, 0.0, /slate|moss/), n('house-plaster', 0.4, 0.5, 0.0, /lime/)], 'building-roof': [n('house-slate', 0.5, 0.95, 0.1, /slate|moss/), n('house-thatch', 0.15, 0.5, 0.05, /thatch/), n('house-timber', 0.85, 0.35, 0.1, /oak/), n('house-plaster', 0.3, 0.15, 0.05, /lime/)],
    'building-chimney': [n('house-brick', 0.5, 0.95, 0.1, /brick/), n('house-stone', 0.15, 0.5, 0.05, /stone/)], 'building-tower': [n('house-stone', 0.5, 0.95, 0.1, /stone/), n('house-timber', 0.15, 0.5, 0.05, /oak/), n('house-slate', 0.85, 0.35, 0.1, /slate|moss/), n('house-plaster', 0.3, 0.15, 0.05, /lime/), n('house-gold', 0.7, 0.7, 0.05, /gold/), n('house-iron', 0.95, 0.8, 0.3, /\biron/), n('window-glass', 0.05, 0.8, 0.3, /Glass/), n('door-paint', 0.6, 0.05, 0.0, /paint/)],
    'tree-grove': [n('small-tree', 0.6, 0.95, 0.5, /Lea/)],
    'ground-cell': [],
    'ground': [],
    'map-shape': [m('map-shape.hill', -46, 0, 52), m('map-shape.terrace', 78, 0, 44), m('map-shape.hollow', -6, 0, -46), m('map-shape.sand', 2, 0, 6), m('ground', 60, 0, -90)],
    // the older game's: one name each, the general thing they are a variant of
    ...Object.fromEntries(['family-house', 'farm-field', 'granary', 'sawmill', 'quarry', 'training-yard', 'watchtower', 'town-wall', 'town-gate', 'archery-range', 'forge', 'market', 'stable', 'siege-workshop', 'lantern-spire'].map(id => [id, [n('town-building', 0.6, 0.8, 0.4)]])),
    'battering-ram': [n('siege-engine', 0.6, 0.9, 0.4)], 'stone-thrower': [n('siege-engine', 0.6, 0.9, 0.4)],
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
            const c = x as Mesh & {count: number, isBatchedMesh?: boolean, isInstancedMesh?: boolean, /* (r168 has no public way to a piece's range) */ _drawInfo: {active: boolean, geometryIndex: number}[], _drawRanges: {start: number, count: number}[], getMatrixAt(i: number, m: Matrix4): void}
            if (!c.isMesh || !c.visible || !on!.test((c.material as any).name + ' ' + c.name)) return
            // (many of one shape: the nearest of them, by its middle)
            if (c.isInstancedMesh) { for (let i = 0; i < c.count; i++) { c.getMatrixAt(i, mat4); const d = v.setFromMatrixPosition(mat4).applyMatrix4(c.matrixWorld).distanceToSquared(want); if (d < near) { near = d; best.copy(v) } } return }
            if (c.isBatchedMesh) {
                for (let i = 0; i < c._drawInfo.length; i++) { if (!c._drawInfo[i].active) continue; const r = c._drawRanges[c._drawInfo[i].geometryIndex]; c.getMatrixAt(i, mat4); look(c, mat4.premultiply(c.matrixWorld), r.start, r.count) }
            } else { const all = c.geometry.index?.count ?? c.geometry.attributes.position.count, r = c.geometry.drawRange; look(c, c.matrixWorld, r.start, Math.min(all, r.count)) }
        })
        // (a material that is not in it now, a thatch on a bare frame: no name)
        return near === Infinity && on!.source !== '.' ? null : {id: part, at: best}
    }).filter(t => !!t)
}
