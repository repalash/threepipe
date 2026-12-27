import {Mesh, Object3D} from 'threepipe'
import {type HallPart, hallParts, house, type HouseLike} from '../looklab/hall.js'
import type {Table} from './table.js'

// What the game starts with beside the people: the town centre with its flag, and what there is to gather.

/** the timber building and its variants */
export type House = 'timber-building' | 'cottage' | 'town-hall'
/** what the table says of one of the houses the kit builds */
export const houseLike = (t: Table, id: House): HouseLike => ({
    family: t.choice(id, 'plan') as 'house' | 'hall', width: t.number(id, 'width'), depth: t.number(id, 'depth'), floors: t.number(id, 'floors'), height: t.number(id, 'height'), rise: t.number(id, 'rise'),
    wealth: t.number(id, 'wealth'), age: t.number(id, 'age'), condition: t.choice(id, 'condition'), progress: t.number(id, 'progress'), seed: t.number(id, 'seed'),
})
/** the last few built of each, by what they were built by: no need to build one twice */
const built = new Map<string, Promise<Object3D>>()
function build(t: Table, id: House, on = ''): Promise<Object3D> {
    const like = houseLike(t, id), key = on + JSON.stringify(like)
    let o = built.get(key)
    if (!o) {
        built.set(key, o = house(like))
        o.catch(() => built.delete(key))
        if (built.size > 6) { const [old, was] = built.entries().next().value!; built.delete(old); void was.then((h: Object3D) => { if (!h.parent) h.traverse((c: Object3D) => { if ((c as any).isBatchedMesh) (c as any).dispose(); else (c as Mesh).geometry?.dispose() }) }) }
    }
    return o
}
/** `on`: which plot it is for (each has one of its own; none: by itself) */
export const timberBuilding = (t: Table, id: House, on = '') => build(t, id, on)
let parts: {key: string, of: ReturnType<typeof hallParts>} | undefined
/** one part of a timber building by itself, planned as a hall (a house has no tower); of windows and chimneys, one */
export async function townPart(k: HallPart, t: Table): Promise<Object3D> {
    const like: HouseLike = {...houseLike(t, 'timber-building'), family: 'hall'}, key = JSON.stringify(like)
    if (parts?.key !== key) parts = {key, of: hallParts(await house(like), like)}
    const o = parts.of[k === 'window' ? 'oneWindow' : k].clone()
    if (k !== 'chimney') return o
    const out = new Object3D()
    o.children.forEach(c => {
        const m = c as Mesh, p = m.geometry.attributes.position, ix: number[] = []
        for (let i = 0; i < p.count; i += 3) if (p.getX(i) > 0) ix.push(i, i + 1, i + 2)
        if (!ix.length) return
        const g = m.geometry.clone()
        g.setIndex(ix)
        out.add(new Mesh(g.toNonIndexed(), m.material))
    })
    return out
}

/** where the trees of a grove stand about its middle, how large and turned */
export const GROVE: [x: number, z: number, size: number, turn: number][] = [[0, 0, 1.25, 0], [3.4, 1.2, 1.05, 1], [-3.1, 1.6, 1.12, 2], [1.4, 3.9, 0.95, 3], [-1.6, -3.2, 1.08, 4], [2.6, -2.9, 1.2, 5], [-4.9, -1.7, 0.9, 0.5], [5.6, -1.4, 0.94, 2.5], [-1.9, 5, 1.1, 1.6]]
