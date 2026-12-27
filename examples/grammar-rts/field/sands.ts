import type {Table} from '../items/table.js'
import type {Outline} from './border.js'

// One sand, and its kinds: the item *Sandy ground* (items/items.json) with its settings, and its variants, dry ground, dunes, a
// beach. Nothing below knows which kind it is: a dune is a height, a beach a coast with little else on it.

export interface SandLike {
    colour: string
    /** 0..1: how strongly its patches differ in hue, the wind's streaks show, dry crust cracks */
    hues: number
    streaks: number
    crust: number
    /** its ripples: metres high, metres apart, how much of it has them (0..1) */
    ripple: number
    apart: number
    rippled: number
    /** 0..1: how many pebbles; stones, tufts of grass, shells for every 100 square metres */
    pebbles: number
    stones: number
    tufts: number
    shells: number
    /** metres: the highest dune, from one to the next */
    dune: number
    duneApart: number
    /** its grass */
    grass: string
}
const NUMBERS = ['hues', 'streaks', 'crust', 'ripple', 'apart', 'rippled', 'pebbles', 'stones', 'tufts', 'shells', 'dune', 'duneApart'] as const
/** (one that shares its soil has the colour and the ripples of the item *Sand soil*: one place to change them) */
export const sandLike = (t: Table, id: string): SandLike => ({...numbersOf(t, id), ...t.choice(id, 'soil') === 'shared' ? {colour: t.colour('sand-soil', 'colour'), ripple: t.number('sand-soil', 'ripple'), apart: t.number('sand-soil', 'apart')} : {}})
const numbersOf = (t: Table, id: string): SandLike => ({colour: t.colour(id, 'colour'), grass: t.colour(id, 'grass'), ...Object.fromEntries(NUMBERS.map(k => [k, t.number(id, k)]))} as unknown as SandLike)

/** where the wind goes (the ripples and the streaks lie by it too: border.ts, looklab/style.ts) */
export const WIND: [x: number, z: number] = [0.8, 0.6]
/** as steep as dry sand lies: about 32 degrees */
const REST = 0.62

const fract = (v: number) => v - Math.floor(v), hash = (x: number, z: number) => fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453)
const noise = (x: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v)
    return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b
}

/** Dunes as the wind builds them: row behind row across it, each a long gentle climb, a sharp winding crest, and a face down
 * the lee as steep as sand can lie. The height at a place (metres) */
export function dunes(high: number, apart: number): Outline {
    const one: Outline = (x, z) => {
        const down = x * WIND[0] + z * WIND[1], across = -x * WIND[1] + z * WIND[0]
        const at = down / apart + 1.05 * noise(across / 34 + 3, down / 110) + 0.34 * noise(across / 13 + 9, down / 70), row = Math.floor(at), t = at - row
        // (a crest rises and dies away along its row)
        const h = high * (0.18 + 0.82 * Math.min(1, 1.25 * noise(across / 24 + row * 7.3, row * 3.1))), lee = Math.min(0.5, h / REST / apart), top = 1 - lee
        if (t > top) return h * (1 - t) / lee
        const s = t / top
        return h * Math.sin(s * Math.PI / 2) ** 1.55
    }
    // (a crest is as sharp as sand can hold it, and no sharper than the land's own samples can)
    const T = [[0.3, 0.1], [-0.1, 0.3], [-0.3, -0.1], [0.1, -0.3]]
    return (x, z) => T.reduce((sum, [a, b]) => sum + one(x + a, z + b), 0) / 4
}

export interface Coast {
    /** the water's edge: about this z; the sea lies beyond it, towards −z */
    z: number
    /** how wide the dry beach is, metres */
    wide: number
    /** how far it falls in a metre, and how deep the sea gets */
    slope: number
    deep: number
}
/** how far inland of the water's edge a place is (metres; under 0: in the sea) */
export const inland = (c: Coast): Outline => (x, z) => z - c.z - 5 * Math.sin(x * 0.045 + 0.8) - 2.2 * Math.sin(x * 0.12 + 2) - 0.7 * Math.sin(x * 0.31)
/** how much lower the land lies there: down to the water and on under it; level with the country behind the beach */
export const shore = (c: Coast): Outline => {
    const far = inland(c), level = c.wide * c.slope
    return (x, z) => {
        const d = far(x, z)
        if (d >= c.wide) return 0
        // (a low bank of its own at the top of the tide)
        const berm = 0.16 * Math.exp(-(((d - c.wide * 0.42) / 2.2) ** 2))
        const h = d * c.slope - level
        // (shallow for long, then deeper)
        return Math.max(-level - c.deep, d < -6 ? h + (d + 6) * 0.075 + Math.min(0, d + 24) * 0.12 : h) + berm * Math.min(1, Math.max(0, d / 3))
    }
}
/** the sea's level under the country behind */
export const sea = (c: Coast) => -c.wide * c.slope
