import {BufferGeometry, Color, Float32BufferAttribute, type IMaterial, Mesh, PhysicalMaterial} from 'threepipe'
import type {Table} from '../items/table.js'
import {random} from '../looklab/plants.js'
import {dressMaterial, KIND} from '../looklab/style.js'

// What lies on sand soil, as grass stands on its own: grains, very many specks and few small pebbles, gathered here and
// there as wind and feet leave them. The soil under them, its colour and its ripples, is painted (border.ts).

export interface GrainLike {
    perMetre: number
    /** 0: evenly spread, 1: all in drifts */
    gather: number
    /** metres across: the smallest and the largest */
    small: number
    large: number
    /** three colours of them */
    colours: [string, string, string]
}
export const grainLike = (t: Table): GrainLike => ({
    perMetre: t.number('sand-grains', 'perMetre'), gather: t.number('sand-grains', 'gather'), small: t.number('sand-grain-shape', 'small'), large: Math.max(t.number('sand-grain-shape', 'small'), t.number('sand-grain-shape', 'large')),
    colours: [t.colour('sand-grain-colour', 'pale'), t.colour('sand-grain-colour', 'warm'), t.colour('sand-grain-colour', 'dark')],
})

const fract = (v: number) => v - Math.floor(v), hash = (x: number, z: number) => fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453)
const noise = (x: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v)
    return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b
}

export interface Grain {x: number, z: number, across: number, colour: number, /** the ground's height there */ y?: number}
/** the grains of a square about 0, 0, so many metres a side; `there` says where any may lie */
export function scatter(like: GrainLike, side: number, there: (x: number, z: number) => boolean = () => true, seed = 7): Grain[] {
    const r = random(seed), out: Grain[] = [], n = Math.round(side * side * like.perMetre)
    for (let k = 0; k < n; k++) {
        const x = (r() - 0.5) * side, z = (r() - 0.5) * side, big = r() ** 9, pick = r(), keep = r(), drift = noise(x * 1.9 + 40, z * 1.9 + 40) * 0.65 + noise(x * 5.3, z * 5.3) * 0.35
        // (few in the open, most in the drifts, about as many in all)
        if (keep > 1 - like.gather + like.gather * Math.max(0, drift - 0.38) * 4 || !there(x, z)) continue
        out.push({x, z, across: like.small + (like.large - like.small) * big, colour: pick < 0.5 ? 0 : pick < 0.82 ? 1 : 2})
    }
    return out
}

/** one worn stone each: a specks' five sides, a pebble's rounder form, lying in the ground by a third of its height */
export function grainShapes(grains: Grain[], colours: GrainLike['colours'], seed = 3): BufferGeometry {
    const r = random(seed), p: number[] = [], n: number[] = [], c: number[] = [], tint = colours.map(v => new Color(v))
    for (const g of grains) {
        const around = g.across > 0.03 ? 9 : g.across > 0.014 ? 6 : 4, rings = g.across > 0.03 ? [[0.86, -0.1], [1, 0.3], [0.66, 0.78]] : g.across > 0.014 ? [[0.95, 0], [0.7, 0.7]] : [[1, 0]]
        const lie = g.y ?? 0, turn = r() * 6.283, long = 0.75 + r() * 0.5, high = g.across * (0.32 + r() * 0.16), k = 0.8 + r() * 0.4, t = tint[g.colour], wob = Array.from({length: around}, () => 0.88 + r() * 0.24)
        const at = (ring: number, i: number): number[] => {
            const [w, h] = rings[ring], a = i / around * 6.283, q = wob[i % around] * w * g.across / 2, x = Math.cos(a) * q * long, z = Math.sin(a) * q / long
            return [g.x + x * Math.cos(turn) - z * Math.sin(turn), lie + h * high, g.z + x * Math.sin(turn) + z * Math.cos(turn)]
        }
        const top = [g.x, lie + high, g.z], put = (...v: number[][]) => { for (const q of v) { p.push(...q); const nx = q[0] - g.x, ny = (q[1] - lie + high * 0.25) * 1.3, nz = q[2] - g.z, l = Math.hypot(nx, ny, nz) || 1; n.push(nx / l, ny / l, nz / l); c.push(t.r * k, t.g * k, t.b * k) } }
        for (let i = 0; i < around; i++) {
            for (let q = 1; q < rings.length; q++) put(at(q - 1, i), at(q, i), at(q - 1, i + 1), at(q - 1, i + 1), at(q, i), at(q, i + 1))
            put(at(rings.length - 1, i), top, at(rings.length - 1, i + 1))
        }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new Float32BufferAttribute(n, 3))
    g.setAttribute('color', new Float32BufferAttribute(c, 3))
    return g
}

let material: PhysicalMaterial | undefined
export function grainMesh(grains: Grain[], like: GrainLike): Mesh {
    if (!material) {
        material = new PhysicalMaterial({vertexColors: true, roughness: 0.85})
        material.name = 'Grains'
        material.userData.disposeOnIdle = false
        dressMaterial(material as unknown as IMaterial, {kind: KIND.plain})
    }
    const m = new Mesh(grainShapes(grains, like.colours), material)
    m.name = 'Grains'
    return m
}
