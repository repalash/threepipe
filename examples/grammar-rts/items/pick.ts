import {Box3, type Object3D, Ray, Raycaster, Vector3} from 'threepipe'

/** in this layer a thing is there to be pointed at, and is not drawn (stands.ts) */
export const UNSEEN = 7

// What a click means. First what the ray really meets, the nearest first; only when it meets nothing, whatever small thing is
// beside it: a person is hard to hit, a house is not.

export interface Way {/** metres to where the ray meets it (Infinity: it does not) */ far: number, /** pixels beside it */ off: number}
export interface Meant<P, S, H> {person?: Way & {of: P}, source?: Way & {of: S}, house?: {of: H, far: number}}
/** how near one must click to a person or a thing to have it although something stands behind it (pixels) */
const ON = 9

/** Which of the three is meant. `gathers`: villagers are picked, a tree is something to do; `reach`: how far beside a person counts (pixels) */
export function meant<P, S, H>(m: Meant<P, S, H>, gathers: boolean, reach: number): 'person' | 'source' | 'house' | null {
    const {person: p, source: s, house: h} = m, wall = h?.far ?? Infinity
    // (half a metre: who stands in a door is before the house)
    const seen = (w: Way) => w.far < wall + 0.5, person = p && p.off < reach && seen(p) ? p : undefined, source = gathers && s && s.off < Math.max(20, reach * 0.8) && seen(s) ? s : undefined
    if (person && person.off < ON && !(source && source.off < person.off * 0.5)) return 'person'
    if (source && source.off < ON) return 'source'
    if (h) return 'house'
    if (person && !(source && source.off < person.off)) return 'person'
    return source ? 'source' : person ? 'person' : null
}

const shown = (o: Object3D | null): boolean => { for (let c = o; c; c = c.parent) if (!c.visible) return false; return true }
const caster = new Raycaster()
// (what is drawn with all that stands is still there itself: stands.ts)
caster.layers.enable(UNSEEN)
/** where a ray first meets what is drawn of an object (Infinity: nowhere) */
export function meets(ray: Ray, o: Object3D): {far: number, object: Object3D | null, instance: number} {
    caster.ray.copy(ray)
    const hit = caster.intersectObject(o, true).find(i => shown(i.object))
    return {far: hit?.distance ?? Infinity, object: hit?.object ?? null, instance: hit?.instanceId ?? -1}
}
/** where a ray meets a box that stands on the ground, turned or not */
export function meetsBox(ray: Ray, x: number, y: number, z: number, wide: number, high: number, deep: number): number {
    const at = ray.intersectBox(new Box3(new Vector3(x - wide / 2, y, z - deep / 2), new Vector3(x + wide / 2, y + high, z + deep / 2)), new Vector3())
    return at ? at.distanceTo(ray.origin) : Infinity
}
