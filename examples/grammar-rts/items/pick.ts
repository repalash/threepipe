import {Box3, type BufferGeometry, type Object3D, Ray, Raycaster, Vector3} from 'threepipe'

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
const A = new Vector3(), B = new Vector3(), C = new Vector3(), D = new Vector3()
/** Where a ray meets the nearest side of a shape that looks towards it, both in the shape's own frame (Infinity: nowhere). (As `meets`, without an
 * object for it: a house has twenty thousand triangles, and a click is not to be felt. Möller and Trumbore, 1997) */
export function meetsShape({origin: o, direction: d}: Ray, g: BufferGeometry, both = false): number {
    const p = g.attributes.position, a = p.array, ix = g.index?.array, n = Math.min(g.index?.count ?? p.count, g.drawRange.start + g.drawRange.count), plain = a instanceof Float32Array && !(p as {isInterleavedBufferAttribute?: boolean}).isInterleavedBufferAttribute
    let far = Infinity
    for (let k = g.drawRange.start; k + 2 < n; k += 3) {
        const i = ix ? ix[k] : k, j = ix ? ix[k + 1] : k + 1, l = ix ? ix[k + 2] : k + 2
        if (plain) { A.set(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]); B.set(a[j * 3], a[j * 3 + 1], a[j * 3 + 2]); C.set(a[l * 3], a[l * 3 + 1], a[l * 3 + 2]) } else { A.fromBufferAttribute(p, i); B.fromBufferAttribute(p, j); C.fromBufferAttribute(p, l) }
        const ux = B.x - A.x, uy = B.y - A.y, uz = B.z - A.z, vx = C.x - A.x, vy = C.y - A.y, vz = C.z - A.z, px = d.y * vz - d.z * vy, py = d.z * vx - d.x * vz, pz = d.x * vy - d.y * vx, det = ux * px + uy * py + uz * pz
        if (both ? Math.abs(det) < 1e-12 : det < 1e-12) continue
        D.set(o.x - A.x, o.y - A.y, o.z - A.z)
        const u = (D.x * px + D.y * py + D.z * pz) / det
        if (u < 0 || u > 1) continue
        const qx = D.y * uz - D.z * uy, qy = D.z * ux - D.x * uz, qz = D.x * uy - D.y * ux, v = (d.x * qx + d.y * qy + d.z * qz) / det
        if (v < 0 || u + v > 1) continue
        const t = (vx * qx + vy * qy + vz * qz) / det
        if (t > 0 && t < far) far = t
    }
    return far
}
