import {BufferGeometry, Float32BufferAttribute, Vector3} from 'threepipe'
import {random} from '../looklab/plants.js'

// The shape of a rock: what is left of a block when planes have cut it. What is painted on it (layers, flakes, cracks, turf) is
// looklab/style.ts's (KIND.rock).

export type Plane = [n: Vector3, h: number]
/** the faces of what is under all of these planes: each a flat polygon, its corners in turn */
export function faces(planes: Plane[]): {of: number, at: Vector3[]}[] {
    return planes.flatMap(([n, h], of) => {
        const u = new Vector3(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize(), v = n.clone().cross(u)
        let at = [[-9, -9], [9, -9], [9, 9], [-9, 9]].map(([a, b]) => n.clone().multiplyScalar(h).addScaledVector(u, a).addScaledVector(v, b))
        planes.forEach(([m, k], other) => {
            if (other === of || !at.length) return
            const out: Vector3[] = []
            at.forEach((a, i) => {
                const b = at[(i + 1) % at.length], da = a.dot(m) - k, db = b.dot(m) - k
                if (da <= 0) out.push(a)
                if (da * db < 0) out.push(a.clone().lerp(b, da / (da - db)))
            })
            at = out
        })
        return at.length > 2 ? [{of, at}] : []
    })
}

/** One block, a metre about: upright faces along two joints (its front looks to +z), a top nearly level, corners knocked off,
 * every edge worn */
export function block(seed: number, plain = false): BufferGeometry {
    const r = random(seed), planes: Plane[] = [], add = (x: number, y: number, z: number, h: number) => planes.push([new Vector3(x, y, z).normalize(), h]), j = () => (r() - 0.5)
    add(j() * 0.8, 1, 0.18 + j() * 0.6, 0.36 + r() * 0.10)
    add(0, -1, 0, 0.6)
    add(j() * 0.4, 0.12 + r() * 0.16, 1, 0.42 + r() * 0.06)
    add(j() * 0.4, 0.05, -1, 0.46)
    add(1, 0.06 + r() * 0.16, j() * 0.5, 0.42 + r() * 0.07)
    add(-1, 0.06 + r() * 0.16, j() * 0.5, 0.42 + r() * 0.07)
    // corners: a few large flakes gone, mostly high up and in front
    for (let k = 0; k < (plain ? 2 : 7); k++) { const a = j() * 4.4, y = r() * 1.3 - 0.2; add(Math.sin(a), y, Math.cos(a), 0.43 + r() * 0.12) }
    const all = [...planes]
    if (!plain) {
        const ends = new Map<string, {of: number, at: Vector3}[]>()
        for (const f of faces(planes)) f.at.forEach((a, i) => { const b = f.at[(i + 1) % f.at.length], key = [a, b].map(v => v.toArray().map(q => Math.round(q * 1e4)).join()).sort().join('|'); ends.set(key, [...ends.get(key) ?? [], {of: f.of, at: a}]) })
        for (const e of ends.values()) if (e.length === 2) { const n = planes[e[0].of][0].clone().add(planes[e[1].of][0]); if (n.lengthSq() > 0.05) { n.normalize(); all.push([n, n.dot(e[0].at) - 0.007 - r() * r() * 0.026]) } }
    }
    const p: number[] = [], n: number[] = [], c: number[] = []
    for (const f of faces(all)) {
        const tone = f.of >= planes.length ? 1.2 : 0.92 + r() * 0.14, m = all[f.of][0]
        for (let k = 1; k + 1 < f.at.length; k++) for (const v of [f.at[0], f.at[k], f.at[k + 1]]) { p.push(...v.toArray()); n.push(...m.toArray()); c.push(tone, tone, tone) }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new Float32BufferAttribute(n, 3))
    g.setAttribute('color', new Float32BufferAttribute(c, 3))
    return g
}
