import {hash, type Slot} from './games/types.js'

// Every model of the playground, once, as a few simple parts: how a part is cut (sharp, round, faceted, in voxels, by
// hand) is the look's shape layer (shapes.ts), its colour is a role the look's palette fills. All of our own design.
// Sizes in tiles; +y up from the floor, facing +x.

export const ROLES = [
    'ground', 'soil', 'path', 'pathB', 'rim', 'block', 'blockB', 'stone', 'leaf', 'leafB', 'trunk', 'hero',
    'heroB', 'skin', 'enemy', 'enemyB', 'hazard', 'pickup', 'accent', 'white', 'dark', 'far', 'cloud', 'lamp',
    'snake', 'snakeB', 'dino', 'dinoB', 'water', 'glass', 'pipe', 'pipeB',
] as const
export type Role = typeof ROLES[number]
type V3 = [number, number, number]

export interface Part {
    k: 'box' | 'ball' | 'tube' | 'cone'
    c: Role
    /** width, height, depth; its middle; its turn (radians, about x, y, z) */
    s: V3, p: V3, r?: V3
    /** goes on into its neighbour where the land is grown over: no seam */
    flush?: boolean
    /** the joint it hangs on, for poses */
    j?: string
}
export interface Model {
    parts: Part[]
    /** where each joint turns */
    joints?: Record<string, V3>
    /** a joint that hangs on another: a shin on its thigh */
    hangs?: Record<string, string>
    /** a piece that must meet its neighbour: never puffed up, bent or cut into voxels */
    tile?: boolean
    /** parts of one colour run into each other, as from one piece (soft.ts): how far, in tiles */
    soft?: number
    /** its leaf-coloured parts can be leaves (plants.ts) */
    leafy?: boolean
    /** broken stone: flat faces in every shape but the softest */
    chipped?: boolean
}
const box = (c: Role, s: V3, p: V3, o: Partial<Part> = {}): Part => ({k: 'box', c, s, p, ...o})
const ball = (c: Role, s: V3, p: V3, o: Partial<Part> = {}): Part => ({k: 'ball', c, s, p, ...o})
const tube = (c: Role, s: V3, p: V3, o: Partial<Part> = {}): Part => ({k: 'tube', c, s, p, ...o})
const cone = (c: Role, s: V3, p: V3, o: Partial<Part> = {}): Part => ({k: 'cone', c, s, p, ...o})
const eyes = (x: number, y: number, z: number, size = 0.1, j?: string): Part[] => [z, -z].map(d => ball('dark', [size * 0.6, size * 1.3, size], [x, y, d], {j}))

/** The question mark, five dots by seven, as bars on the front and the back of a block */
const mark = (z: number): Part[] => ['01110', '10001', '00001', '00110', '00100', '00000', '00100'].flatMap((row, y) => {
    const bars: Part[] = []
    for (let x = 0; x < 5; x++) {
        if (row[x] === '0') continue
        let to = x
        while (row[to + 1] === '1') to++
        bars.push(box('white', [(to - x + 1) * 0.1, 0.1, 0.05], [((x + to) / 2 - 2) * 0.1, 0.8 - y * 0.1, z]))
        x = to
    }
    return bars
})
/** A wall a tile high: four rows of bricks round a core of mortar */
const bricks = (): Part[] => [box('blockB', [0.95, 0.97, 0.95], [0, 0.5, 0]), ...[0, 1, 2, 3].flatMap(y => (y % 2 ? [[-0.25, 0.47], [0.25, 0.47]] : [[-0.375, 0.22], [0, 0.47], [0.375, 0.22]]).map(([x, w]) => box('block', [w, 0.215, 0.99], [x, 0.125 + y * 0.25, 0])))]
/** The face of the ground: a wall of rough stones, no row at its neighbour's height */
const laid = (seed: number): Part[] => {
    const out: Part[] = []
    let y = -0.43
    // (every one ends at the same foot)
    for (let row = 0; y > -2.99; row++) {
        let high = 0.4 + 0.5 * hash(seed, row)
        if (y - high < -2.65) high = y + 3
        const whole = hash(seed, row + 20) < 0.3, cut = whole ? 0.5 : 0.3 + 0.4 * hash(seed, row + 40)
        for (const [a, b] of whole ? [[-0.5, 0.5]] : [[-0.5, cut - 0.5], [cut - 0.5, 0.5]]) {
            const k = seed * 13 + row * 5 + a
            out.push(box('stone', [b - a - 0.03, high - 0.03, 0.94 + 0.12 * hash(k, 3)], [(a + b) / 2, y - high / 2, 0], {r: [0, 0, (hash(k, 7) - 0.5) * 0.12]}))
        }
        y -= high
    }
    return out
}

/** What stands on a roof: air units, a water tank on legs, a mast with its light */
const roof = (kind: number, w: number, h: number): Part[] => kind === 0 ? [box('stone', [w * 0.35, 0.5, w * 0.35], [w * 0.16, h + 0.3, -w * 0.1]), box('white', [w * 0.22, 0.3, w * 0.26], [-w * 0.24, h + 0.22, w * 0.18]), tube('dark', [w * 0.16, 0.06, w * 0.16], [-w * 0.24, h + 0.4, w * 0.18])]
    : kind === 1 ? [...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => box('dark', [0.07, 0.6, 0.07], [x * w * 0.17, h + 0.36, z * w * 0.17])), tube('trunk', [w * 0.52, 0.85, w * 0.52], [0, h + 1.05, 0]), cone('blockB', [w * 0.6, 0.4, w * 0.6], [0, h + 1.66, 0])]
        : [box('stone', [w * 0.4, 0.4, w * 0.4], [0, h + 0.26, 0]), tube('dark', [0.09, 1.9, 0.09], [0, h + 1.3, 0]), box('dark', [0.5, 0.05, 0.05], [0, h + 1.5, 0]), box('dark', [0.34, 0.05, 0.05], [0, h + 1.8, 0]), ball('hazard', [0.18, 0.18, 0.18], [0, h + 2.3, 0])]
function tower(w: number, h: number, c: Role, seed: number, step = 0): Model {
    const parts = [box(c, [w, h, w], [0, h / 2, 0]), box('rim', [w * 1.06, 0.16, w * 1.06], [0, h, 0]), box('dark', [w * 0.94, 0.04, w * 0.94], [0, h + 0.09, 0])]
    // (a narrower part on top of some)
    if (step) parts.push(box(c, [w * 0.64, step, w * 0.64], [0, h + step / 2, 0]), box('rim', [w * 0.7, 0.14, w * 0.7], [0, h + step, 0]))
    parts.push(...roof(seed % 3, step ? w * 0.6 : w, h + step))
    // a floor's band of glass between two ledges, some of its panes lit; on all four sides
    const floors = Math.floor(h / 0.8) - 1
    for (let y = 0; y < floors; y++) {
        const at = 0.85 + y * 0.8
        parts.push(box(c, [w * 1.03, 0.07, w * 1.03], [0, at - 0.28, 0]))
        for (let side = 0; side < 4; side++) for (let x = 0; x < 3; x++) {
            const u = (x - 1) * w * 0.3, lit: Role = hash(seed + y * 7 + x + side * 31) < 0.18 ? 'lamp' : 'glass', out = (side % 2 ? -1 : 1) * (w / 2 + 0.005)
            parts.push(side > 1 ? box(lit, [0.05, 0.44, w * 0.25], [out, at, u]) : box(lit, [w * 0.25, 0.44, 0.05], [u, at, out]))
        }
    }
    // a sign hung on its corner
    if (seed % 2) parts.push(box('accent', [0.12, Math.min(2.2, h * 0.34), 0.62], [w / 2 + 0.1, h * 0.62, w * 0.24]), box('white', [0.14, Math.min(1.5, h * 0.22), 0.2], [w / 2 + 0.1, h * 0.62, w * 0.24]))
    return {parts, tile: true}
}
function house(c: Role, w = 2.2): Model {
    // two slabs lean on a gable that is the upper half of a box on its corner; its lower half is inside the walls
    const eave = w / 2 + 0.2, slab = (x: number) => box('block', [eave * Math.SQRT2 + 0.1, 0.16, 2.2], [x * eave / 2, 1.66 + (w / 2 - 0.2) / 2, 0], {r: [0, 0, -x * Math.PI / 4]})
    return {parts: [
        box(c, [w, 1.6, 1.8], [0, 0.8, 0]), box(c, [w / Math.SQRT2, w / Math.SQRT2, 1.76], [0, 1.58, 0], {r: [0, 0, Math.PI / 4]}), slab(1), slab(-1),
        box('trunk', [0.5, 0.95, 0.08], [-0.45, 0.48, 0.92]), box('lamp', [0.5, 0.5, 0.08], [0.45, 0.92, 0.92]), box('accent', [0.62, 0.14, 0.2], [0.45, 0.6, 0.98]), box('lamp', [0.34, 0.34, 0.08], [0, 1.85, 0.88]),
        ...[1, -1].map(x => box('lamp', [0.08, 0.45, 0.45], [x * (w / 2 + 0.01), 0.9, 0])), box('stone', [0.34, 0.9, 0.34], [w * 0.27, 1.6 + w * 0.32, -0.35]),
    ]}
}

export const MODELS: Record<string, Model> = {
    // ── the ground
    field: {tile: true, parts: [box('ground', [1, 1, 1], [0, 0, 0])]},
    tile: {tile: true, parts: [box('path', [1, 0.5, 1], [0, -0.25, 0])]},
    tileB: {tile: true, parts: [box('pathB', [1, 0.5, 1], [0, -0.25, 0])]},
    tileLine: {tile: true, parts: [box('white', [1, 0.5, 1], [0, -0.25, 0])]},
    rim: {tile: true, parts: [box('rim', [1, 0.95, 1], [0, -0.075, 0])]},
    ground: {tile: true, parts: [box('path', [1, 0.42, 1], [0, -0.21, 0], {flush: true}), box('soil', [1, 2.6, 0.9], [0, -1.7, 0]), ...laid(1)]},
    groundB: {tile: true, parts: [box('path', [1, 0.42, 1], [0, -0.21, 0], {flush: true}), box('soil', [1, 2.6, 0.9], [0, -1.7, 0]), ...laid(5)]},
    groundC: {tile: true, parts: [box('path', [1, 0.42, 1], [0, -0.21, 0], {flush: true}), box('soil', [1, 2.6, 0.9], [0, -1.7, 0]), ...laid(9)]},
    // (a roof's edge, for a game played high up: a pale deck, a coloured trim, the house's front below)
    deck: {tile: true, parts: [box('path', [1, 0.26, 1], [0, -0.13, 0]), box('rim', [1, 0.17, 1.04], [0, -0.345, 0]), box('dark', [1, 0.07, 0.99], [0, -0.465, 0]), box('stone', [1, 2.5, 0.96], [0, -1.75, 0]), box('glass', [0.72, 0.8, 0.97], [0, -1.3, 0]), box('stone', [0.06, 0.8, 0.98], [0, -1.3, 0]), box('glass', [0.72, 0.8, 0.97], [0, -2.5, 0])]},
    deckB: {tile: true, parts: [box('path', [1, 0.26, 1], [0, -0.13, 0]), box('rim', [1, 0.17, 1.04], [0, -0.345, 0]), box('dark', [1, 0.07, 0.99], [0, -0.465, 0]), box('stone', [1, 2.5, 0.96], [0, -1.75, 0]), ...[0, 1, 2, 3, 4].map(i => box('dark', [0.6, 0.07, 0.97], [0, -0.95 - i * 0.15, 0])), box('stone', [1, 0.1, 0.98], [0, -1.95, 0])]},
    deckC: {tile: true, parts: [box('path', [1, 0.26, 1], [0, -0.13, 0]), box('rim', [1, 0.17, 1.04], [0, -0.345, 0]), box('dark', [1, 0.07, 0.99], [0, -0.465, 0]), box('stone', [1, 2.5, 0.96], [0, -1.75, 0]), box('dark', [0.16, 2.5, 0.985], [-0.3, -1.75, 0]), box('rim', [0.24, 0.1, 0.99], [-0.3, -0.9, 0]), box('rim', [0.24, 0.1, 0.99], [-0.3, -2.1, 0])]},
    water: {tile: true, parts: [box('water', [1, 1, 1], [0, -0.5, 0])]},
    // ── blocks
    brick: {tile: true, parts: bricks()},
    prize: {tile: true, parts: [box('pickup', [0.98, 0.98, 0.98], [0, 0.5, 0]), ...mark(0.49), ...mark(-0.49), ...[-0.4, 0.4].flatMap(x => [0.1, 0.9].map(y => ball('blockB', [0.1, 0.1, 1.04], [x, y, 0])))]},
    spent: {tile: true, parts: [box('blockB', [0.98, 0.98, 0.98], [0, 0.5, 0])]},
    hard: {tile: true, parts: [box('stone', [0.98, 0.98, 0.98], [0, 0.5, 0])]},
    spikes: {parts: [-0.33, 0, 0.33].flatMap(x => [-0.3, 0.3].map(z => cone('hazard', [0.32, 0.62, 0.32], [x, 0.31, z])))},
    pipe: {parts: [tube('pipeB', [1.7, 1.55, 1.7], [0, 0.77, 0]), tube('pipe', [2, 0.5, 2], [0, 1.75, 0]), tube('dark', [1.46, 0.12, 1.46], [0, 2.02, 0])]},
    // ── the ones who play
    hero: {
        soft: 0.09,
        joints: {legL: [0, 0.58, 0.15], legR: [0, 0.58, -0.15], shinL: [0, 0.34, 0.15], shinR: [0, 0.34, -0.15], armL: [0, 1.04, 0.27], armR: [0, 1.04, -0.27]},
        hangs: {shinL: 'legL', shinR: 'legR'},
        parts: [
            ...[0.15, -0.15].flatMap(z => { const j = z > 0 ? 'legL' : 'legR', k = z > 0 ? 'shinL' : 'shinR'; return [ball('heroB', [0.3, 0.44, 0.29], [0, 0.46, z], {j}), tube('heroB', [0.23, 0.3, 0.23], [0, 0.25, z], {j: k}), ball('trunk', [0.42, 0.22, 0.27], [0.07, 0.11, z], {j: k}), ball('trunk', [0.27, 0.26, 0.25], [-0.02, 0.15, z], {j: k})] }),
            ...([
                ball('heroB', [0.64, 0.56, 0.62], [0, 0.6, 0]), ball('hero', [0.55, 0.46, 0.58], [0, 0.84, 0]),
                box('heroB', [0.12, 0.34, 0.36], [0.24, 0.78, 0]), ...[0.17, -0.17].flatMap(z => [box('heroB', [0.5, 0.12, 0.1], [0.02, 0.99, z], {r: [0, 0, -0.12]}), ball('pickup', [0.09, 0.11, 0.11], [0.305, 0.88, z])]),
                ...[1, -1].flatMap(d => { const j = d > 0 ? 'armL' : 'armR'; return [ball('hero', [0.23, 0.4, 0.23], [0, 0.78, d * 0.34], {j, r: [d * -0.16, 0, 0]}), ball('white', [0.24, 0.23, 0.22], [0.02, 0.55, d * 0.39], {j})] }),
                ball('skin', [0.6, 0.56, 0.6], [0.03, 1.2, 0]), ball('skin', [0.22, 0.2, 0.21], [0.36, 1.16, 0]), ball('skin', [0.13, 0.17, 0.09], [-0.03, 1.17, 0.3]), ball('skin', [0.13, 0.17, 0.09], [-0.03, 1.17, -0.3]),
                ball('dark', [0.13, 0.11, 0.24], [0.31, 1.06, 0.09], {r: [0.25, 0, 0]}), ball('dark', [0.13, 0.11, 0.24], [0.31, 1.06, -0.09], {r: [-0.25, 0, 0]}), ball('trunk', [0.36, 0.34, 0.6], [-0.16, 1.16, 0]),
                ...[0.105, -0.105].flatMap(z => [ball('white', [0.1, 0.22, 0.17], [0.31, 1.26, z]), ball('dark', [0.07, 0.15, 0.09], [0.355, 1.255, z * 0.92])]), ball('hero', [0.7, 0.42, 0.68], [-0.03, 1.44, 0]), ball('hero', [0.46, 0.1, 0.5], [0.3, 1.36, 0], {r: [0, 0, -0.1]}), ball('white', [0.06, 0.17, 0.19], [0.3, 1.49, 0], {r: [0, 0, 0.35]}),
            ] as Part[]).map(p => ({...p, p: [p.p[0], p.p[1] + 0.12, p.p[2]] as V3})),
        ],
    },
    walker: {
        soft: 0.08,
        joints: {legL: [0, 0.2, 0.19], legR: [0, 0.2, -0.19]},
        parts: [
            ball('trunk', [0.42, 0.24, 0.28], [0.06, 0.12, 0.2], {j: 'legL'}), ball('trunk', [0.42, 0.24, 0.28], [0.06, 0.12, -0.2], {j: 'legR'}),
            ball('enemyB', [0.6, 0.56, 0.62], [0.02, 0.4, 0]), ball('enemyB', [0.74, 0.16, 0.76], [0, 0.6, 0]), ball('enemy', [1.12, 0.62, 1.12], [0, 0.78, 0]), ball('enemy', [1.16, 0.2, 1.16], [0, 0.66, 0]),
            ...([[0.33, 0.96, 0.2, 0.26], [0.02, 1.07, -0.12, 0.3], [0.1, 0.86, 0.5, 0.28], [-0.36, 0.94, 0.16, 0.26], [0.16, 0.88, -0.48, 0.26], [-0.3, 0.86, -0.4, 0.28]].map(([x, y, z, r]) => ball('white', [r, r * 0.55, r], [x, y - 0.015, z], {r: [z * 1.5, 0, -x * 1.5]}))),
            ball('white', [0.1, 0.22, 0.17], [0.28, 0.46, 0.12]), ball('white', [0.1, 0.22, 0.17], [0.28, 0.46, -0.12]), ...eyes(0.325, 0.45, 0.1, 0.085),
            box('dark', [0.07, 0.06, 0.2], [0.32, 0.575, 0.13], {r: [0.5, 0, 0]}), box('dark', [0.07, 0.06, 0.2], [0.32, 0.575, -0.13], {r: [-0.5, 0, 0]}), box('dark', [0.05, 0.035, 0.16], [0.315, 0.27, 0]),
        ],
    },
    lizard: {
        soft: 0.12,
        joints: {legL: [-0.06, 0.5, 0.16], legR: [-0.06, 0.5, -0.16], armL: [0.24, 0.76, 0]},
        parts: [
            ...[0.17, -0.17].flatMap(z => { const j = z > 0 ? 'legL' : 'legR'; return [ball('dinoB', [0.34, 0.42, 0.24], [-0.07, 0.42, z], {j}), tube('dinoB', [0.14, 0.3, 0.14], [-0.05, 0.2, z], {j}), ball('dinoB', [0.32, 0.13, 0.2], [0.05, 0.065, z], {j})] }),
            ball('dino', [0.72, 0.56, 0.5], [-0.05, 0.7, 0], {r: [0, 0, 0.45]}), ball('dino', [0.5, 0.3, 0.32], [-0.45, 0.6, 0], {r: [0, 0, 0.1]}), cone('dino', [0.24, 0.62, 0.22], [-0.82, 0.62, 0], {r: [0, 0, 1.45]}),
            ball('dino', [0.34, 0.56, 0.34], [0.2, 0.98, 0], {r: [0, 0, -0.25]}), ball('dino', [0.52, 0.42, 0.42], [0.3, 1.28, 0]), box('dino', [0.44, 0.24, 0.32], [0.54, 1.24, 0]),
            box('dinoB', [0.42, 0.09, 0.28], [0.5, 1.07, 0], {r: [0, 0, 0.08]}), ball('white', [0.2, 0.5, 0.32], [0.2, 0.7, 0], {r: [0, 0, 0.35]}), ...[0.5, 0.6, 0.7].map(x => cone('white', [0.05, 0.08, 0.3], [x, 1.13, 0], {r: [Math.PI, 0, 0]})),
            ball('white', [0.17, 0.18, 0.1], [0.33, 1.38, 0.17]), ball('white', [0.17, 0.18, 0.1], [0.33, 1.38, -0.17]), ...eyes(0.36, 1.38, 0.205, 0.085), ball('dark', [0.04, 0.04, 0.2], [0.73, 1.31, 0]),
            ...[0.15, -0.15].flatMap(z => [ball('dinoB', [0.24, 0.1, 0.1], [0.36, 0.76, z], {j: 'armL', r: [0, 0, -0.4]})]),
            ...[0, 1, 2, 3, 4].map(i => cone('dinoB', [0.17, 0.18, 0.08], [[0.12, 1.45], [0, 1.22], [-0.16, 1.02], [-0.38, 0.84], [-0.6, 0.76]][i].concat(0) as V3, {r: [0, 0, 0.5 + i * 0.1]})),
        ],
    },
    flyer: {
        // the one everyone jumps over: a pterodactyl, long beak, crest, skin wings
        soft: 0.1,
        joints: {wingL: [0, 0.4, 0.1], wingR: [0, 0.4, -0.1]},
        parts: [
            ball('enemy', [0.78, 0.32, 0.34], [-0.06, 0.34, 0], {r: [0, 0, 0.12]}), ball('enemy', [0.34, 0.22, 0.2], [0.34, 0.44, 0], {r: [0, 0, 0.5]}), ball('enemy', [0.36, 0.28, 0.26], [0.5, 0.54, 0]),
            cone('pickup', [0.17, 0.52, 0.15], [0.86, 0.5, 0], {r: [0, 0, -Math.PI / 2 - 0.1]}), cone('enemy', [0.14, 0.44, 0.1], [0.24, 0.7, 0], {r: [0, 0, 1.05]}), cone('enemy', [0.18, 0.4, 0.16], [-0.52, 0.28, 0], {r: [0, 0, Math.PI / 2]}),
            ...[1, -1].flatMap(d => { const j = d > 0 ? 'wingL' : 'wingR'; return [ball('enemyB', [0.52, 0.07, 0.62], [-0.04, 0.41, d * 0.34], {j}), ball('enemyB', [0.34, 0.06, 0.6], [-0.14, 0.42, d * 0.74], {j, r: [0, d * -0.45, 0]}), ball('enemy', [0.12, 0.09, 0.95], [0.14, 0.43, d * 0.5], {j, r: [0, d * -0.3, 0]})] }),
            ...eyes(0.58, 0.59, 0.1, 0.07),
        ],
    },
    snakeHead: {soft: 0.12, parts: [
        ball('snake', [1, 0.64, 0.8], [-0.02, 0.36, 0]), ball('snake', [0.62, 0.42, 0.72], [0.28, 0.32, 0]), ball('snake', [0.32, 0.32, 0.3], [0.12, 0.62, 0.2]), ball('snake', [0.32, 0.32, 0.3], [0.12, 0.62, -0.2]),
        ball('white', [0.24, 0.27, 0.22], [0.21, 0.67, 0.22]), ball('white', [0.24, 0.27, 0.22], [0.21, 0.67, -0.22]), ball('dark', [0.1, 0.17, 0.12], [0.315, 0.68, 0.23]), ball('dark', [0.1, 0.17, 0.12], [0.315, 0.68, -0.23]),
        ball('dark', [0.05, 0.05, 0.05], [0.57, 0.39, 0.1]), ball('dark', [0.05, 0.05, 0.05], [0.57, 0.39, -0.1]), box('hazard', [0.34, 0.035, 0.07], [0.7, 0.24, 0]), box('hazard', [0.14, 0.035, 0.05], [0.9, 0.24, 0.05], {r: [0, -0.6, 0]}), box('hazard', [0.14, 0.035, 0.05], [0.9, 0.24, -0.05], {r: [0, 0.6, 0]}),
    ]},
    snakeBody: {soft: 0.1, parts: [ball('snake', [1.3, 0.62, 0.74], [0, 0.32, 0]), ball('snakeB', [0.5, 0.16, 0.42], [0, 0.6, 0])]},
    snakeBodyB: {soft: 0.1, parts: [ball('snake', [1.3, 0.62, 0.74], [0, 0.32, 0])]},
    snakeTail: {soft: 0.1, parts: [cone('snake', [0.56, 1.3, 0.66], [-0.08, 0.27, 0], {r: [0, 0, Math.PI / 2]}), ball('snake', [0.7, 0.54, 0.64], [0.36, 0.29, 0])]},
    bat: {parts: [box('hero', [0.4, 0.75, 2.5], [0, 0.375, 0]), box('white', [0.44, 0.2, 2.1], [0, 0.5, 0]), box('heroB', [0.5, 0.18, 2.54], [0, 0.09, 0])]},
    batB: {parts: [box('enemy', [0.4, 0.75, 2.5], [0, 0.375, 0]), box('white', [0.44, 0.2, 2.1], [0, 0.5, 0]), box('enemyB', [0.5, 0.18, 2.54], [0, 0.09, 0])]},
    ball: {joints: {body: [0, 0.38, 0]}, parts: [ball('accent', [0.76, 0.76, 0.76], [0, 0.38, 0], {j: 'body'}), box('white', [0.24, 0.775, 0.24], [0, 0.38, 0], {j: 'body'}), box('white', [0.775, 0.24, 0.24], [0, 0.38, 0], {j: 'body'})]},
    // ── what one gathers, and where one is going
    coin: {parts: [tube('pickup', [0.68, 0.12, 0.68], [0, 0.42, 0], {r: [Math.PI / 2, 0, 0]}), tube('block', [0.52, 0.13, 0.52], [0, 0.42, 0], {r: [Math.PI / 2, 0, 0]}), tube('pickup', [0.46, 0.14, 0.46], [0, 0.42, 0], {r: [Math.PI / 2, 0, 0]}), box('white', [0.1, 0.26, 0.17], [0, 0.42, 0])]},
    apple: {soft: 0.12, parts: [ball('hazard', [0.5, 0.68, 0.66], [0.13, 0.4, 0]), ball('hazard', [0.5, 0.68, 0.66], [-0.13, 0.4, 0]), tube('trunk', [0.09, 0.26, 0.09], [0, 0.82, 0]), ball('leaf', [0.34, 0.1, 0.18], [0.16, 0.86, 0], {r: [0, 0, 0.4]})]},
    flag: {
        joints: {cloth: [0, 5.2, 0]},
        parts: [box('stone', [0.9, 0.4, 0.9], [0, 0.2, 0]), tube('white', [0.16, 6, 0.16], [0, 3.2, 0]), ball('pickup', [0.42, 0.42, 0.42], [0, 6.3, 0]), box('accent', [1.5, 1, 0.08], [0.8, 5.4, 0], {j: 'cloth'}), box('white', [0.4, 0.4, 0.1], [0.75, 5.4, 0], {j: 'cloth'})],
    },
    keep: {parts: [
        box('stone', [5, 3.2, 2.4], [0, 1.6, -0.6]), box('dark', [1.2, 1.9, 0.1], [0, 0.95, 0.62]), box('stone', [1.6, 5, 1.6], [-2.6, 2.5, -0.4]), box('stone', [1.6, 5, 1.6], [2.6, 2.5, -0.4]),
        cone('block', [2.2, 1.8, 2.2], [-2.6, 5.9, -0.4]), cone('block', [2.2, 1.8, 2.2], [2.6, 5.9, -0.4]), ...[-1.5, -0.5, 0.5, 1.5].map(x => box('stone', [0.55, 0.6, 0.5], [x, 3.5, 0.35])),
        ...[-2.6, 2.6].map(x => box('lamp', [0.4, 0.7, 0.1], [x, 3.4, 0.42])), ...[-1.4, 1.4].map(x => box('lamp', [0.4, 0.6, 0.1], [x, 2, 0.62])),
    ]},
    // ── what stands around: the slots of each set, below
    tree: {soft: 0.22, leafy: true, parts: [tube('trunk', [0.34, 1.3, 0.34], [0, 0.65, 0]), ball('leaf', [1.9, 1.7, 1.9], [0, 2, 0]), ball('leafB', [1.3, 1.1, 1.3], [0.55, 1.6, 0.35]), ball('leaf', [1.2, 1.1, 1.2], [-0.5, 2.55, -0.1])]},
    poplar: {soft: 0.22, leafy: true, parts: [tube('trunk', [0.26, 0.9, 0.26], [0, 0.45, 0]), ball('leafB', [1.15, 3, 1.15], [0, 2.2, 0]), ball('leaf', [0.85, 2, 0.85], [0.18, 2.7, 0.2])]},
    pine: {soft: 0.22, leafy: true, parts: [tube('trunk', [0.3, 0.8, 0.3], [0, 0.4, 0]), cone('leafB', [2, 1.5, 2], [0, 1.35, 0]), cone('leaf', [1.6, 1.4, 1.6], [0, 2.1, 0]), cone('leafB', [1.1, 1.3, 1.1], [0, 2.9, 0])]},
    palm: {parts: [tube('trunk', [0.26, 1.7, 0.26], [0.08, 0.85, 0], {r: [0, 0, -0.1]}), tube('trunk', [0.2, 1.6, 0.2], [0.34, 2.35, 0], {r: [0, 0, -0.22]}), ...[0, 1, 2, 3, 4, 5].map(i => {
        const a = i / 6 * Math.PI * 2
        return ball(i % 2 ? 'leaf' : 'leafB', [1.6, 0.16, 0.5], [0.52 + Math.cos(a) * 0.72, 3.02, -Math.sin(a) * 0.72], {r: [0, a, -0.35]})
    }), ball('block', [0.24, 0.24, 0.24], [0.6, 2.95, 0.14])]},
    cactus: {soft: 0.12, parts: [tube('leaf', [0.5, 2.1, 0.5], [0, 1.05, 0]), ball('leaf', [0.5, 0.5, 0.5], [0, 2.1, 0]), tube('leafB', [0.6, 0.3, 0.3], [0.4, 1, 0], {r: [0, 0, Math.PI / 2]}), tube('leafB', [0.3, 0.8, 0.3], [0.66, 1.35, 0]), tube('leafB', [0.5, 0.28, 0.28], [-0.36, 1.35, 0], {r: [0, 0, Math.PI / 2]}), tube('leafB', [0.28, 0.6, 0.28], [-0.6, 1.6, 0]), ball('accent', [0.24, 0.2, 0.24], [0, 2.38, 0])]},
    hedge: {soft: 0.4, leafy: true, parts: [ball('leafB', [2.6, 1.5, 1.4], [0, 0.6, 0]), ball('leaf', [1.8, 1.2, 1.2], [1.2, 0.5, 0.2]), ball('leafB', [1.7, 1.1, 1.2], [-1.3, 0.45, 0.1])]},
    bush: {soft: 0.22, leafy: true, parts: [ball('leafB', [1.1, 0.8, 1], [0, 0.36, 0]), ball('leaf', [0.8, 0.7, 0.8], [0.4, 0.3, 0.2]), ball('accent', [0.14, 0.14, 0.14], [0.1, 0.72, 0.32]), ball('accent', [0.14, 0.14, 0.14], [-0.3, 0.6, 0.36]), ball('accent', [0.14, 0.14, 0.14], [0.55, 0.6, 0.45])]},
    rock: {chipped: true, soft: 0.12, parts: [ball('stone', [1, 0.8, 0.9], [0, 0.3, 0]), ball('stone', [0.6, 0.5, 0.6], [0.5, 0.18, 0.25])]},
    fence: {parts: [...[-0.7, 0, 0.7].map(x => box('trunk', [0.16, 0.9, 0.14], [x, 0.45, 0])), box('trunk', [1.8, 0.14, 0.08], [0, 0.65, 0.06]), box('trunk', [1.8, 0.14, 0.08], [0, 0.35, 0.06])]},
    flower: {parts: [tube('leaf', [0.05, 0.34, 0.05], [0, 0.17, 0]), ball('accent', [0.26, 0.12, 0.26], [0, 0.36, 0]), ball('pickup', [0.12, 0.1, 0.12], [0, 0.42, 0]), tube('leaf', [0.05, 0.24, 0.05], [0.24, 0.12, 0.12]), ball('white', [0.2, 0.1, 0.2], [0.24, 0.26, 0.12])]},
    poppy: {parts: [[0, 0, 0.9, 'hazard'], [0.3, 0.2, 0.7, 'heroB'], [-0.28, 0.1, 0.78, 'white'], [0.1, -0.3, 0.6, 'pickup']].flatMap(([x, z, h, c]) => [tube('leaf', [0.035, h as number, 0.035], [x as number, h as number / 2, z as number]), ball(c as Role, [0.3, 0.15, 0.3], [x as number, h as number, z as number], {r: [0.4, 0, 0.2]}), ball('dark', [0.09, 0.07, 0.09], [x as number, h as number + 0.06, z as number + 0.03])])},
    tuft: {parts: [[0, 0, 0.42], [0.14, 0.06, 0.3], [-0.13, 0.08, 0.32], [0.04, -0.13, 0.28]].map(([x, z, h]) => cone('leaf', [0.12, h, 0.12], [x, h / 2, z], {r: [z * 2, 0, -x * 2]}))},
    reed: {parts: [[0, 0, 1.1, 0.05], [0.12, 0.05, 0.85, 0.2], [-0.13, 0.06, 0.95, -0.16], [0.05, -0.12, 0.75, 0.3], [-0.07, -0.1, 0.7, -0.3], [0.2, -0.04, 0.55, 0.42], [-0.22, 0, 0.5, -0.45]].map(([x, z, h, lean], i) => cone(i % 2 ? 'leafB' : 'leaf', [0.07, h, 0.045], [x + lean * h * 0.4, h / 2, z], {r: [z, 0, -lean]})).concat([[0.03, 0.02, 1.15], [-0.16, 0.08, 0.95]].flatMap(([x, z, h]) => [tube('leaf', [0.025, h, 0.025], [x, h / 2, z]), tube('trunk', [0.08, 0.24, 0.08], [x, h, z])]))},
    pebbles: {chipped: true, soft: 0.04, parts: [ball('stone', [0.3, 0.2, 0.26], [0, 0.07, 0]), ball('stone', [0.18, 0.13, 0.18], [0.24, 0.05, 0.1])]},
    house: house('white'),
    houseB: house('blockB', 2.6),
    towerA: tower(2.2, 5.6, 'white', 1),
    towerB: tower(1.8, 8, 'stone', 2),
    towerC: tower(2.6, 4, 'blockB', 3),
    towerD: tower(2.8, 5.6, 'stone', 4, 2.4),
    towerE: tower(2.4, 6.4, 'white', 5, 1.6),
    streetlight: {parts: [tube('dark', [0.12, 3, 0.12], [0, 1.5, 0]), box('dark', [0.8, 0.1, 0.12], [0.34, 3, 0]), box('lamp', [0.42, 0.1, 0.2], [0.55, 2.92, 0])]},
    sign: {parts: [tube('dark', [0.14, 1.9, 0.14], [0, 0.95, 0]), box('accent', [1.5, 0.8, 0.12], [0, 2.1, 0]), box('lamp', [1.1, 0.14, 0.05], [0, 2.22, 0.08]), box('lamp', [0.7, 0.14, 0.05], [-0.2, 1.98, 0.08])]},
    crate: {parts: [box('trunk', [0.8, 0.8, 0.8], [0, 0.4, 0]), box('blockB', [0.84, 0.12, 0.84], [0, 0.72, 0]), box('blockB', [0.84, 0.12, 0.84], [0, 0.08, 0])]},
    barrier: {parts: [box('white', [1.5, 0.3, 0.12], [0, 0.72, 0]), box('hazard', [0.3, 0.31, 0.13], [-0.4, 0.72, 0]), box('hazard', [0.3, 0.31, 0.13], [0.25, 0.72, 0]), box('dark', [0.1, 0.7, 0.4], [-0.6, 0.35, 0]), box('dark', [0.1, 0.7, 0.4], [0.6, 0.35, 0])]},
    trafficCone: {parts: [box('hazard', [0.42, 0.06, 0.42], [0, 0.03, 0]), cone('hazard', [0.34, 0.6, 0.34], [0, 0.34, 0]), tube('white', [0.22, 0.1, 0.22], [0, 0.3, 0])]},
    hill: {soft: 2, parts: [ball('far', [16, 9, 9], [0, 0, 0]), ball('far', [10, 6, 7], [7, 0, 1])]},
    mesa: {parts: [tube('far', [9, 6, 6], [0, 3, 0]), tube('far', [11, 2.6, 7.4], [0.4, 1.3, 0]), tube('far', [4, 4, 4], [7, 2, 1])]},
    peak: {parts: [cone('far', [13, 13, 9], [0, 6.5, 0]), cone('white', [4.4, 4.4, 3.1], [0, 10.9, 0]), cone('far', [9, 8, 7], [6.5, 4, 1])]},
    skyline: {parts: [[-6, 9, 3], [-3, 14, 2.6], [0, 11, 3.4], [3.4, 17, 2.4], [6.4, 8, 3]].flatMap(([x, h, w], i) => [box('far', [w, h, 3], [x, h / 2, 0]), box('far', [w * 0.6, 1.2 + i * 0.5, 1.8], [x + 0.2, h + 0.6 + i * 0.25, 0]), ...i % 2 ? [box('far', [0.16, 3, 0.16], [x, h + 3, 0])] : []])},
    woods: {soft: 0.6, leafy: true, parts: [[-4.5, 3.4, 5], [-1, 4.4, 6], [3, 3.6, 5.4], [6, 4.6, 5]].flatMap(([x, y, w], i) => [tube('trunk', [0.7, y, 0.7], [x, y / 2, 0]), ball(i % 2 ? 'leafB' : 'leaf', [w, w * 0.95, w * 0.8], [x, y + 0.6, 0]), ball('leafB', [w * 0.7, w * 0.6, w * 0.7], [x + 1.4, y - 1.2, 0.9])])},
    canopy: {leafy: true, soft: 0.6, parts: [[-4, 0, 5], [0, 1, 6], [4, -0.4, 5.4]].map(([x, y, w], i) => ball(i % 2 ? 'leafB' : 'leaf', [w, w * 0.8, w * 0.7], [x, y, 0]))},
    streak: {parts: [ball('cloud', [7, 0.5, 0.6], [0, 0, 0], {r: [0, 0, 0.16]}), ball('cloud', [4.4, 0.7, 0.6], [1.4, 0.36, 0], {r: [0, 0, 0.12]}), ball('cloud', [3, 0.36, 0.5], [-2.8, -0.5, 0], {r: [0, 0, 0.2]})]},
    cloud: {soft: 0.5, parts: [ball('cloud', [3.2, 1.3, 1.7], [0, 0, 0]), ball('cloud', [1.8, 1.4, 1.5], [0.5, 0.55, 0]), ball('cloud', [1.5, 1, 1.3], [-0.9, 0.35, 0.1])]},
    // ── what is in the air
    mote: {parts: [ball('cloud', [0.035, 0.035, 0.035], [0, 0, 0])]},
    petal: {parts: [ball('accent', [0.1, 0.02, 0.07], [0, 0, 0], {r: [0.6, 0, 0.5]})]},
    drop: {parts: [box('cloud', [0.012, 0.75, 0.012], [0, 0, 0], {r: [0, 0, 0.07]})]},
    // ── the hurdles, one high (scaled up for a tall one)
    stump: {parts: [tube('trunk', [0.56, 0.9, 0.56], [0, 0.45, 0]), tube('skin', [0.46, 0.04, 0.46], [0, 0.91, 0]), box('trunk', [0.3, 0.14, 0.14], [0.3, 0.5, 0], {r: [0, 0, 0.6]})]},
    cactusSmall: {soft: 0.1, parts: [tube('leaf', [0.4, 0.95, 0.4], [0, 0.45, 0]), ball('leaf', [0.4, 0.3, 0.4], [0, 0.93, 0]), tube('leafB', [0.2, 0.36, 0.2], [0.32, 0.62, 0]), tube('leafB', [0.2, 0.3, 0.2], [-0.32, 0.5, 0])]},
    boulder: {chipped: true, soft: 0.1, parts: [ball('stone', [0.76, 1.1, 0.8], [0, 0.45, 0])]},
    hydrant: {parts: [tube('hazard', [0.42, 0.8, 0.42], [0, 0.4, 0]), ball('hazard', [0.42, 0.34, 0.42], [0, 0.82, 0]), tube('white', [0.66, 0.2, 0.2], [0, 0.55, 0], {r: [0, 0, Math.PI / 2]})]},
}

/** What fills each slot, set by set (the first layer of a look) */
export const FILLS: Record<string, Record<Slot, string[]>> = {
    glade: {tall: ['tree', 'poplar', 'tree'], back: ['tree', 'hedge', 'hedge', 'poplar', 'hedge'], low: ['bush', 'bush', 'rock', 'fence', 'bush'], tiny: ['flower', 'tuft', 'flower'], far: ['woods'], sky: ['canopy'], hurdle: ['stump', 'boulder', 'stump'], near: ['poppy', 'poppy', 'tuft', 'bush']},
    garden: {tall: ['tree', 'poplar', 'tree'], back: ['tree', 'poplar', 'tree'], low: ['bush', 'bush', 'rock', 'fence'], tiny: ['flower', 'tuft', 'flower'], far: ['hill'], sky: ['cloud'], hurdle: ['stump', 'boulder', 'stump'], near: ['poppy', 'tuft']},
    village: {tall: ['house', 'tree', 'houseB'], back: ['house', 'tree', 'houseB'], low: ['bush', 'fence', 'crate'], tiny: ['flower', 'tuft'], far: ['hill'], sky: ['cloud'], hurdle: ['crate', 'stump'], near: ['poppy', 'tuft']},
    desert: {tall: ['cactus', 'cactus', 'rock'], back: ['cactus', 'cactus', 'rock'], low: ['rock', 'cactusSmall'], tiny: ['pebbles', 'tuft'], far: ['mesa'], sky: ['cloud'], hurdle: ['cactusSmall'], near: []},
    coast: {tall: ['palm', 'palm', 'house'], back: ['palm', 'palm', 'house'], low: ['rock', 'bush'], tiny: ['tuft', 'pebbles', 'flower'], far: ['hill'], sky: ['cloud'], hurdle: ['crate', 'boulder'], near: []},
    city: {tall: ['streetlight', 'sign'], back: ['towerA', 'towerB', 'towerC', 'towerD', 'towerE'], low: ['sign', 'barrier', 'crate'], tiny: ['trafficCone'], far: ['skyline'], sky: ['streak'], hurdle: ['hydrant', 'crate'], near: []},
    forest: {tall: ['pine', 'pine', 'rock'], back: ['pine', 'pine', 'rock'], low: ['rock', 'stump', 'bush'], tiny: ['tuft', 'pebbles'], far: ['peak'], sky: ['cloud'], hurdle: ['stump', 'boulder'], near: ['tuft', 'bush']},
}
