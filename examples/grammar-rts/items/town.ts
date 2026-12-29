import {Mesh, Object3D} from 'threepipe'
import {type HallPart, house, type HouseLike} from '../looklab/hall.js'
import {hall} from './hall.js'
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
    const like = {...houseLike(t, id), player: t.colour('coat-fabric', 'player')}, key = on + JSON.stringify(like)
    let o = built.get(key)
    if (!o) {
        built.set(key, o = like.family === 'hall' ? hall(like).then(h => h.whole) : house(like))
        o.catch(() => built.delete(key))
        if (built.size > 6) { const [old, was] = built.entries().next().value!; built.delete(old); void was.then((h: Object3D) => { if (!h.parent) h.traverse((c: Object3D) => { if ((c as any).isBatchedMesh) (c as any).dispose(); else (c as Mesh).geometry?.dispose() }) }) }
    }
    return o
}
/** one built for whoever asks, and theirs */
export const newHouse = (t: Table, id: House): Promise<Object3D> => { const like = {...houseLike(t, id), player: t.colour('coat-fabric', 'player')}; return like.family === 'hall' ? hall(like).then(h => h.whole) : house(like) }
/** `on`: which plot it is for (each has one of its own; none: by itself) */
export const timberBuilding = (t: Table, id: House, on = '') => build(t, id, on)
let parts: {key: string, of: Partial<Record<HallPart, Object3D>>} | undefined
/** one part of a timber building by itself, planned as a hall (a house has no tower) */
export async function townPart(k: HallPart, t: Table): Promise<Object3D> {
    const like = {...houseLike(t, 'town-hall'), player: t.colour('coat-fabric', 'player')}, key = JSON.stringify(like)
    if (parts?.key !== key) parts = {key, of: (await hall(like)).parts}
    return parts.of[k]?.clone() ?? new Object3D()
}

/** where the trees of a grove stand about its middle, how large and turned */
export const GROVE: [x: number, z: number, size: number, turn: number][] = [[0, 0, 1.25, 0], [3.4, 1.2, 1.05, 1], [-3.1, 1.6, 1.12, 2], [1.4, 3.9, 0.95, 3], [-1.6, -3.2, 1.08, 4], [2.6, -2.9, 1.2, 5], [-4.9, -1.7, 0.9, 0.5], [5.6, -1.4, 0.94, 2.5], [-1.9, 5, 1.1, 1.6]]
