import {BufferAttribute, BufferGeometry, Vector3} from 'threepipe'
import {random} from './games/types.js'
import type {Model, Part} from './models.js'
import {type Role, ROLES} from './models.js'

// Leaves, grass and flowers as geometry, one leaf and one blade at a time. Ported from the look lab of the RTS example
// (feat/grammar-rts, looklab/plants.ts): a leaf is lit as the mass it belongs to, lighter toward its tip and in the
// sprigs that stick out, so a crown has a loose bright edge over a dark inside.
//
// Each point carries, in the places shade.ts reads: its tone (aIn.x), how high it is in its plant (aIn.y, −1..1) and how
// far the wind moves it (aIn.z).

type V3 = [number, number, number]
type Rand = () => number
const tau = Math.PI * 2

class Leaves {
    p: number[] = []
    n: number[] = []
    r: number[] = []
    i: number[] = []
    tri(a: V3, b: V3, c: V3, role: number, n: V3, tones: V3, up: V3, sway: V3) {
        this.p.push(...a, ...b, ...c)
        this.n.push(...n, ...n, ...n)
        this.r.push(role, 0, role, 0, role, 0)
        for (const k of [0, 1, 2]) this.i.push(tones[k], up[k], sway[k])
    }
    geometry() {
        const g = new BufferGeometry(), set = (name: string, a: number[] | Float32Array, k: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(a), k))
        set('position', this.p, 3)
        set('normal', this.n, 3)
        set('aRole', this.r, 2)
        set('aIn', this.i, 3)
        set('aHalf', new Float32Array(this.p.length), 3)
        return g
    }
}
const role = (r: Role) => ROLES.indexOf(r)

/** One leaf of two triangles from `p` along `d` */
function leaf(out: Leaves, p: Vector3, d: Vector3, side: Vector3, l: number, w: number, tone: number, who: number, n: V3, up: number, sway: number) {
    const at = (u: number, v: number): V3 => [p.x + d.x * u * l + side.x * v * w, p.y + d.y * u * l + side.y * v * w, p.z + d.z * u * l + side.z * v * w]
    const a = at(0, 0), b = at(0.48, 0.5), c = at(0.48, -0.5), t = at(1, 0)
    out.tri(a, c, b, who, n, [tone * 0.74, tone, tone], [up, up, up], [sway, sway, sway])
    out.tri(c, t, b, who, n, [tone, tone * 1.3, tone], [up, up, up], [sway, sway * 1.2, sway])
}
function sprig(out: Leaves, rand: Rand, p: Vector3, d: Vector3, size: number, tone: number, leaves: number, who: number, up: number, sway: number) {
    const a = new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(d).normalize(), b = new Vector3().crossVectors(d, a), l = new Vector3(), s = new Vector3(), turn = rand() * tau
    const n = d.clone().addScaledVector(new Vector3(0, 1, 0), 0.25).normalize()
    for (let k = 0; k < leaves; k++) {
        const q = turn + k * tau / leaves + (rand() - 0.5) * 0.5
        l.copy(a).multiplyScalar(Math.cos(q)).addScaledVector(b, Math.sin(q)).addScaledVector(d, 0.15 + rand() * 0.55).normalize()
        s.crossVectors(d, l).normalize()
        leaf(out, p, l, s, size * (0.75 + rand() * 0.45), size * (0.55 + rand() * 0.14), tone * (0.88 + rand() * 0.24), who, n.clone().addScaledVector(l, 0.35).normalize().toArray() as V3, up, sway)
    }
}
function blossom(out: Leaves, p: Vector3, d: Vector3, r: number, turn: number, who: Role, sway = 0.5) {
    const a = new Vector3(d.z, 0.01, -d.x).normalize(), b = new Vector3().crossVectors(d, a), n = d.toArray() as V3
    const at = (q: number, k: number, h = 0): V3 => [p.x + (a.x * Math.cos(q) + b.x * Math.sin(q)) * r * k + d.x * h, p.y + (a.y * Math.cos(q) + b.y * Math.sin(q)) * r * k + d.y * h, p.z + (a.z * Math.cos(q) + b.z * Math.sin(q)) * r * k + d.z * h]
    const w = role(who), s: V3 = [sway, sway, sway]
    for (let k = 0; k < 5; k++) {
        const q = turn + k * tau / 5
        out.tri(at(q, 0), at(q - 0.56, 0.86, r * 0.25), at(q, 1.05, r * 0.3), w, n, [0.7, 1.05, 1.1], [1, 1, 1], s)
        out.tri(at(q, 0), at(q, 1.05, r * 0.3), at(q + 0.56, 0.86, r * 0.25), w, n, [0.7, 1.1, 1.05], [1, 1, 1], s)
    }
    const m = role(who === 'pickup' ? 'white' : 'pickup')
    for (let k = 0; k < 3; k++) out.tri(at(k * 2.1, 0.3, r * 0.2), at(k * 2.1 + 2.1, 0.3, r * 0.2), at(0, 0, r * 0.35), m, n, [1, 1, 1.2], [1, 1, 1], s)
}

/** The leaves of a model's crown: each of its leaf-coloured balls covered in sprigs, dark ones close inside */
export function crown(parts: Part[], seed: number, size: number): BufferGeometry {
    const out = new Leaves(), rand = random(seed * 977 + 5), d = new Vector3(), p = new Vector3(), balls = parts.filter(q => (q.c === 'leaf' || q.c === 'leafB') && q.k !== 'tube'), top = Math.max(...balls.map(b => b.p[1] + b.s[1] / 2))
    for (const b of balls) {
        const h = new Vector3(...b.s).multiplyScalar(0.5), area = (h.x * h.y + h.y * h.z + h.z * h.x) / 3, leafSize = size * Math.max(1, Math.max(...balls.map(q => Math.max(q.s[0], q.s[1]))) * 0.5 - 0.35), n = Math.round(200 * area * (0.14 / leafSize) ** 1.8) + 14, own = 0.92 + rand() * 0.2, who = role(b.c)
        const cone = b.k === 'cone'
        const place = (k: number) => {
            const y = 1 - rand() * 1.7, a = rand() * tau, s = Math.sqrt(Math.max(0, 1 - y * y))
            d.set(Math.cos(a) * s, y, Math.sin(a) * s)
            const swell = (0.88 + 0.13 * Math.sin(d.x * 3.1 + b.p[0] * 5) * Math.cos(d.z * 2.7 + seed) + 0.1 * Math.sin(d.y * 4.3 + d.x * 3.7 + seed)) * k
            if (cone) {
                // a fir's skirt: thickest at the foot, its boughs hanging out
                const u = Math.sqrt(rand()), r = u * (0.9 + 0.16 * Math.sin(a * 5 + seed))
                p.set(b.p[0] + Math.cos(a) * h.x * r * k, b.p[1] + h.y - u * h.y * 2, b.p[2] + Math.sin(a) * h.z * r * k)
                d.set(Math.cos(a), 0.45, Math.sin(a)).normalize()
            } else p.set(b.p[0] + d.x * h.x * swell, b.p[1] + d.y * h.y * swell, b.p[2] + d.z * h.z * swell)
            return Math.min(1, p.y / top * 2 - 1)
        }
        for (let i = 0; i < n * 0.4; i++) { const u = place(0.6 + rand() * 0.16); sprig(out, rand, p, d, leafSize * 1.7, own * 0.40, 4, who, u, 0.25) }
        for (let i = 0; i < n; i++) { const u = place(0.86 + rand() * 0.18); sprig(out, rand, p, d, leafSize, own * (0.72 + 0.32 * Math.max(0, d.y) + rand() * 0.18), 5, who, u, 0.45) }
        for (let i = 0; i < n * 0.28; i++) { const u = place(1.05 + rand() * 0.2); if (d.y > -0.15) sprig(out, rand, p, d, leafSize * 0.95, own * (1.16 + rand() * 0.34), 4, who, u, 0.7) }
    }
    // what blooms on it
    for (const f of parts.filter(q => q.c === 'accent' && q.k === 'ball')) {
        d.set(f.p[0], 0.5, f.p[2]).normalize()
        blossom(out, p.set(...f.p).addScaledVector(d, 0.1), d, 0.11, rand() * tau, 'accent')
    }
    return out.geometry()
}

export interface GrassStyle {
    /** blades on a tile */
    blades: number
    /** metres */
    tall: number, wide: number
    /** flowers on a tile */
    flowers: number
}
export const TILE = 2
/** A square of turf, TILE metres a side: blades, taller in tufts, and a few flowers */
export function turf(seed: number, s: GrassStyle): BufferGeometry {
    const out = new Leaves(), rand = random(seed * 131 + 7), who = role('ground')
    const lush = (x: number, z: number) => 0.5 + 0.5 * Math.sin(x * Math.PI + Math.sin(z * Math.PI) + seed) * Math.sin(z * Math.PI + seed * 2)
    for (let i = 0; i < s.blades; i++) {
        const x = (rand() - 0.5) * TILE, z = (rand() - 0.5) * TILE, a = rand() * tau, l = s.tall * (0.45 + rand() * 0.5 + lush(x, z) ** 2 * 0.75), b = l * (0.2 + rand() * 0.55), w = s.wide * (0.7 + rand() * 0.6), t = 0.82 + rand() * 0.36
        const cx = Math.cos(a), cz = Math.sin(a), tip: V3 = [x + cx * b, l, z + cz * b], q = a + Math.PI / 2 + (rand() - 0.5), sx = Math.cos(q) * w, sz = Math.sin(q) * w
        out.tri([x - sx, 0, z - sz], [x + sx, 0, z + sz], tip, who, [cx * 0.18, 0.97, cz * 0.18], [0.36 * t, 0.36 * t, 1.42 * t], [-1, -1, 1], [0, 0, 0.8])
    }
    const kinds: Role[] = ['accent', 'white', 'pickup', 'white', 'hero']
    for (let g = 0; g < s.flowers; g++) {
        // in families
        const x = (rand() - 0.5) * TILE, z = (rand() - 0.5) * TILE, kind = kinds[Math.floor(rand() * kinds.length)]
        for (let k = 0; k < 2 + rand() * 4; k++) {
            const h = s.tall * (0.9 + rand() * 0.8), px = x + (rand() - 0.5) * 0.5, pz = z + (rand() - 0.5) * 0.5
            out.tri([px - 0.008, 0, pz], [px + 0.008, 0, pz], [px, h, pz], role('leaf'), [0, 1, 0], [0.5, 0.5, 1], [-1, -1, 1], [0, 0, 0.5])
            blossom(out, new Vector3(px, h, pz), new Vector3((rand() - 0.5) * 0.7, 1, 0.5 * rand()).normalize(), 0.035 + rand() * 0.03 + s.wide, rand() * tau, kind)
        }
    }
    return out.geometry()
}
/** The rim of grass that hangs over an edge a tile long: along z, blades leaning out to +z */
export function lip(seed: number, s: GrassStyle): BufferGeometry {
    const out = new Leaves(), rand = random(seed * 733 + 1), who = role('ground')
    for (let i = 0; i < s.blades * 0.24; i++) {
        const u = rand(), x = rand() - 0.5, z = -0.34 + 0.36 * Math.sqrt(u), l = s.tall * (0.5 + rand() * 0.6), t = 0.84 + rand() * 0.34, over = z > -0.08 && rand() < 0.6, w = s.wide * (0.8 + rand() * 0.6), a = rand() * tau
        const tip: V3 = over ? [x + (rand() - 0.5) * 0.12, l * (0.25 - rand() * 0.7), z + l * (0.5 + rand() * 0.3)] : [x + Math.cos(a) * l * 0.35, l, z + Math.sin(a) * l * 0.35], c = Math.cos(a) * w, d = over ? 0 : Math.sin(a) * w
        out.tri([x - (over ? w : c), 0, z - d], [x + (over ? w : c), 0, z + d], tip, who, [0, 0.85, 0.5], [0.42 * t, 0.42 * t, 1.36 * t], [-1, -1, 1], [0, 0, 0.6])
    }
    return out.geometry()
}
/** whether a model's crown can be drawn in leaves */
export const isLeafy = (m: Model) => !!m.leafy
