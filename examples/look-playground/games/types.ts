// What a game of the playground is: rules in tiles and seconds, and a list of the things there are now. It knows
// nothing of colours, shapes, light or cameras: those are the look (../looks.ts). A thing names a model of ../models.ts,
// or a slot (`tall`, `low`, `far`, ...) that the look's set fills with a tree, a tower or a cactus.
//
// Axes: +y up. A side-on game runs along +x with the camera on +z; a board lies on x and z. A model faces +x at yaw 0.

export type Slot = 'tall' | 'low' | 'tiny' | 'far' | 'sky' | 'hurdle' | 'near' | 'back'

export interface Thing {
    /** a model, or `@slot` */
    m: string
    x: number, y: number, z: number
    yaw?: number
    /** scale, one number or one an axis */
    s?: number | [number, number, number]
    /** which of a slot's models, and its own shade of the colour */
    seed?: number
    pose?: 'idle' | 'run' | 'air' | 'duck' | 'flat'
    /** the pose's clock (seconds, or steps for `run`) */
    t?: number
    /** squash (below 0) and stretch (above 0), -1..1 */
    squash?: number
    /** never moves: its pattern is laid in the world, so it goes on from one tile to the next */
    still?: boolean
    /** 0..1: just hit, eaten or won */
    flash?: number
}

export type Key = 'left' | 'right' | 'up' | 'down' | 'jump'
export interface Input {
    /** what is held */
    held: Partial<Record<Key, boolean>>
    /** what went down since the last step */
    hit: Partial<Record<Key, boolean>>
}

export interface Frame {
    /** the middle of what must be seen, and half its size */
    focus: [number, number, number]
    half: [number, number, number]
    /** for the views from the player's place */
    hero: [number, number, number]
    heading: number
    /** just where the one who plays is */
    who?: [number, number, number]
    /** a board: half its width and depth, where nothing grows */
    clear?: [number, number]
}

export interface Game {
    id: string
    name: string
    hint: string
    plane: 'board' | 'side'
    /** what a phone shows: swipes, a tap anywhere, or buttons */
    touch: 'swipe' | 'tap' | 'pad'
    score: string
    over: boolean
    reset(seed?: number): void
    step(dt: number, input: Input): void
    /** the input of someone who plays well, for the demo and the pictures */
    bot(): Input
    things(out: Thing[]): void
    frame(): Frame
}

/** 0..1 from a whole number, the same each time */
export const hash = (n: number, k = 0) => {
    const v = Math.sin(n * 127.1 + k * 311.7 + 74.7) * 43758.5453
    return v - Math.floor(v)
}
/** A row of random numbers from a seed (mulberry32) */
export const random = (seed: number) => () => {
    seed = seed + 0x6D2B79F5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
}
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
export const mix = (a: number, b: number, k: number) => a + (b - a) * k

/** What stands around a board: outside its edge, thicker further out, never between it and the camera */
export function surroundings(out: Thing[], w: number, h: number, seed = 1) {
    out.push({m: 'field', x: 0, y: -1, z: 0, s: [400, 1, 400], still: true})
    for (let i = 0; i < 150; i++) {
        const a = hash(i, seed) * Math.PI * 2, far = hash(i, seed + 1) ** 1.6 * 24 + 1.8
        const x = Math.cos(a) * (w / 2 + far), z = Math.sin(a) * (h / 2 + far)
        if (Math.abs(x) < w / 2 + 1.4 && Math.abs(z) < h / 2 + 1.4) continue
        // (tall things only behind and to the sides, so the board stays in view)
        const front = z > 0, k = hash(i, seed + 2), m = k < 0.32 && !front ? far > 6 ? '@back' : '@tall' : k < 0.55 && (!front || far > 3) ? '@low' : '@tiny'
        out.push({m, x, y: -0.5, z, yaw: hash(i, seed + 3) * 6.28, s: 0.8 + 0.5 * hash(i, seed + 4), seed: i, still: true})
    }
    for (let i = 0; i < 9; i++) out.push({m: '@far', x: (i - 4) * 17 + hash(i, 5) * 8, y: -0.5, z: -48 - hash(i, 6) * 24, s: 0.9 + 0.7 * hash(i, 7), seed: i, still: true})
    for (let i = 0; i < 7; i++) out.push({m: '@sky', x: (i - 3) * 15 + hash(i, 8) * 9, y: 15 + hash(i, 9) * 9, z: -40 - hash(i, 10) * 18, s: 1.6 + hash(i, 11), seed: i, still: true})
}
