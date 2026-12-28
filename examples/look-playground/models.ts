import {hash, type Slot} from './games/types.js'

// Every model of the playground, once, as a few simple parts: how a part is cut (sharp, round, faceted, in voxels, by
// hand) is the look's shape layer (shapes.ts), its colour is a role the look's palette fills. All of our own design.
// Sizes in tiles; +y up from the floor, facing +x.

export const ROLES = [
    'ground', 'soil', 'path', 'pathB', 'rim', 'block', 'blockB', 'stone', 'leaf', 'leafB', 'trunk', 'hero',
    'heroB', 'skin', 'enemy', 'enemyB', 'hazard', 'pickup', 'accent', 'white', 'dark', 'far', 'cloud', 'lamp',
] as const
export type Role = typeof ROLES[number]
type V3 = [number, number, number]

export interface Part {
    k: 'box' | 'ball' | 'tube' | 'cone'
    c: Role
    /** width, height, depth; its middle; its turn (radians, about x, y, z) */
    s: V3, p: V3, r?: V3
    /** the joint it hangs on, for poses */
    j?: string
}
export interface Model {
    parts: Part[]
    /** where each joint turns */
    joints?: Record<string, V3>
    /** a piece that must meet its neighbour: never puffed up, bent or cut into voxels */
    tile?: boolean
}
const box = (c: Role, s: V3, p: V3, o: Partial<Part> = {}): Part => ({k: 'box', c, s, p, ...o})
const ball = (c: Role, s: V3, p: V3, o: Partial<Part> = {}): Part => ({k: 'ball', c, s, p, ...o})
const tube = (c: Role, s: V3, p: V3, o: Partial<Part> = {}): Part => ({k: 'tube', c, s, p, ...o})
const cone = (c: Role, s: V3, p: V3, o: Partial<Part> = {}): Part => ({k: 'cone', c, s, p, ...o})
const eyes = (x: number, y: number, z: number, size = 0.1, j?: string): Part[] => [z, -z].map(d => ball('dark', [size * 0.6, size * 1.3, size], [x, y, d], {j}))

function tower(w: number, h: number, c: Role, seed: number): Model {
    const parts = [box(c, [w, h, w], [0, h / 2, 0]), box('rim', [w * 1.06, 0.16, w * 1.06], [0, h, 0]), box('stone', [w * 0.35, 0.5, w * 0.35], [w * 0.12, h + 0.3, 0])]
    for (let y = 0; y < Math.floor(h / 0.8) - 1; y++) for (let x = 0; x < 3; x++) for (const side of [0, 1]) {
        const u = (x - 1) * w * 0.3, lit: Role = hash(seed + y * 7 + x + side * 31) < 0.4 ? 'lamp' : 'dark'
        parts.push(side ? box(lit, [0.06, 0.42, w * 0.18], [w / 2 + 0.01, 0.85 + y * 0.8, u]) : box(lit, [w * 0.18, 0.42, 0.06], [u, 0.85 + y * 0.8, w / 2 + 0.01]))
    }
    return {parts}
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
    ground: {tile: true, parts: [box('path', [1, 0.42, 1], [0, -0.21, 0]), box('soil', [1, 1.3, 0.94], [0, -1.07, 0]), box('soil', [1, 1.3, 0.94], [0, -2.37, 0])]},
    // ── blocks
    brick: {tile: true, parts: [box('block', [0.98, 0.47, 0.98], [0, 0.245, 0]), box('block', [0.48, 0.47, 0.98], [-0.25, 0.745, 0]), box('blockB', [0.48, 0.47, 0.98], [0.25, 0.745, 0])]},
    prize: {tile: true, parts: [box('pickup', [0.98, 0.98, 0.98], [0, 0.5, 0]), box('white', [0.2, 0.46, 0.06], [0, 0.56, 0.49]), box('white', [0.2, 0.14, 0.06], [0, 0.2, 0.49])]},
    spent: {tile: true, parts: [box('blockB', [0.98, 0.98, 0.98], [0, 0.5, 0])]},
    hard: {tile: true, parts: [box('stone', [0.98, 0.98, 0.98], [0, 0.5, 0])]},
    spikes: {parts: [-0.33, 0, 0.33].flatMap(x => [-0.3, 0.3].map(z => cone('hazard', [0.32, 0.62, 0.32], [x, 0.31, z])))},
    pipe: {parts: [tube('leafB', [1.7, 1.55, 1.7], [0, 0.77, 0]), tube('leaf', [2, 0.5, 2], [0, 1.75, 0]), tube('dark', [1.46, 0.12, 1.46], [0, 2.02, 0])]},
    // ── the ones who play
    hero: {
        joints: {legL: [0, 0.42, 0.13], legR: [0, 0.42, -0.13], armL: [0, 0.78, 0.27], armR: [0, 0.78, -0.27]},
        parts: [
            box('heroB', [0.2, 0.44, 0.2], [0, 0.22, 0.13], {j: 'legL'}), box('dark', [0.32, 0.13, 0.23], [0.05, 0.065, 0.13], {j: 'legL'}),
            box('heroB', [0.2, 0.44, 0.2], [0, 0.22, -0.13], {j: 'legR'}), box('dark', [0.32, 0.13, 0.23], [0.05, 0.065, -0.13], {j: 'legR'}),
            box('hero', [0.42, 0.48, 0.5], [0, 0.63, 0]), box('accent', [0.24, 0.36, 0.38], [-0.29, 0.66, 0]),
            box('hero', [0.15, 0.4, 0.14], [0, 0.62, 0.32], {j: 'armL'}), ball('skin', [0.18, 0.18, 0.18], [0, 0.4, 0.32], {j: 'armL'}),
            box('hero', [0.15, 0.4, 0.14], [0, 0.62, -0.32], {j: 'armR'}), ball('skin', [0.18, 0.18, 0.18], [0, 0.4, -0.32], {j: 'armR'}),
            ball('skin', [0.64, 0.58, 0.62], [0.03, 1.12, 0]), ball('accent', [0.72, 0.44, 0.7], [-0.02, 1.3, 0]), ball('white', [0.18, 0.18, 0.18], [-0.05, 1.57, 0]),
            ...eyes(0.33, 1.1, 0.13), ball('skin', [0.12, 0.1, 0.1], [0.36, 1.02, 0]),
        ],
    },
    walker: {
        joints: {legL: [0, 0.18, 0.2], legR: [0, 0.18, -0.2]},
        parts: [
            box('dark', [0.34, 0.16, 0.24], [0.04, 0.08, 0.2], {j: 'legL'}), box('dark', [0.34, 0.16, 0.24], [0.04, 0.08, -0.2], {j: 'legR'}),
            ball('enemyB', [0.62, 0.46, 0.66], [0, 0.32, 0]), ball('enemy', [0.98, 0.62, 1], [0, 0.62, 0]),
            ball('white', [0.12, 0.22, 0.2], [0.42, 0.55, 0.17]), ball('white', [0.12, 0.22, 0.2], [0.42, 0.55, -0.17]), ...eyes(0.49, 0.54, 0.15, 0.1),
            box('dark', [0.08, 0.07, 0.26], [0.47, 0.71, 0.19], {r: [0.4, 0, 0]}), box('dark', [0.08, 0.07, 0.26], [0.47, 0.71, -0.19], {r: [-0.4, 0, 0]}),
        ],
    },
    lizard: {
        joints: {legL: [-0.05, 0.42, 0.15], legR: [-0.05, 0.42, -0.15], armL: [0.2, 0.72, 0]},
        parts: [
            box('heroB', [0.2, 0.42, 0.18], [-0.05, 0.24, 0.15], {j: 'legL'}), box('heroB', [0.32, 0.12, 0.2], [0.04, 0.06, 0.15], {j: 'legL'}),
            box('heroB', [0.2, 0.42, 0.18], [-0.05, 0.24, -0.15], {j: 'legR'}), box('heroB', [0.32, 0.12, 0.2], [0.04, 0.06, -0.15], {j: 'legR'}),
            box('hero', [0.62, 0.5, 0.48], [-0.05, 0.65, 0], {r: [0, 0, 0.35]}), box('white', [0.12, 0.42, 0.34], [0.23, 0.66, 0], {r: [0, 0, 0.35]}),
            cone('hero', [0.4, 0.8, 0.36], [-0.62, 0.55, 0], {r: [0, 0, 1.85]}), box('hero', [0.3, 0.45, 0.32], [0.18, 0.98, 0], {r: [0, 0, -0.2]}),
            box('hero', [0.66, 0.36, 0.42], [0.36, 1.25, 0]), box('heroB', [0.5, 0.12, 0.38], [0.4, 1.05, 0]), ...eyes(0.24, 1.33, 0.21, 0.12),
            ball('white', [0.16, 0.16, 0.06], [0.24, 1.33, 0.2]), ball('white', [0.16, 0.16, 0.06], [0.24, 1.33, -0.2]),
            box('heroB', [0.2, 0.09, 0.42], [0.32, 0.72, 0], {j: 'armL'}),
            ...[0, 1, 2, 3].map(i => cone('accent', [0.16, 0.2, 0.1], [0.12 - i * 0.2, 1.42 - i * 0.2 - (i > 1 ? 0.12 : 0), 0], {r: [0, 0, 0.3 + i * 0.2]})),
        ],
    },
    flyer: {
        joints: {wingL: [0, 0.35, 0.14], wingR: [0, 0.35, -0.14]},
        parts: [
            ball('enemy', [0.72, 0.42, 0.4], [0, 0.3, 0]), ball('enemy', [0.34, 0.32, 0.32], [0.38, 0.42, 0]), cone('pickup', [0.14, 0.34, 0.14], [0.66, 0.4, 0], {r: [0, 0, -Math.PI / 2]}),
            box('enemyB', [0.4, 0.07, 0.72], [-0.02, 0.38, 0.48], {j: 'wingL'}), box('enemyB', [0.4, 0.07, 0.72], [-0.02, 0.38, -0.48], {j: 'wingR'}),
            cone('enemyB', [0.3, 0.4, 0.1], [-0.45, 0.32, 0], {r: [0, 0, Math.PI / 2]}), ...eyes(0.5, 0.48, 0.12, 0.08),
        ],
    },
    snakeHead: {parts: [
        ball('hero', [1.06, 0.78, 0.94], [0.02, 0.4, 0]), ball('white', [0.26, 0.28, 0.26], [0.24, 0.72, 0.24]), ball('white', [0.26, 0.28, 0.26], [0.24, 0.72, -0.24]),
        ball('dark', [0.13, 0.17, 0.15], [0.34, 0.76, 0.25]), ball('dark', [0.13, 0.17, 0.15], [0.34, 0.76, -0.25]), box('hazard', [0.36, 0.05, 0.1], [0.62, 0.26, 0]), ball('heroB', [0.7, 0.3, 0.7], [-0.12, 0.68, 0]),
    ]},
    snakeBody: {parts: [ball('hero', [1.08, 0.72, 0.84], [0, 0.36, 0])]},
    snakeBodyB: {parts: [ball('heroB', [1.08, 0.72, 0.84], [0, 0.36, 0])]},
    snakeTail: {parts: [cone('hero', [0.62, 1, 0.68], [-0.02, 0.3, 0], {r: [0, 0, Math.PI / 2]})]},
    bat: {parts: [box('hero', [0.4, 0.75, 2.5], [0, 0.375, 0]), box('white', [0.44, 0.2, 2.1], [0, 0.5, 0]), box('heroB', [0.5, 0.18, 2.54], [0, 0.09, 0])]},
    batB: {parts: [box('enemy', [0.4, 0.75, 2.5], [0, 0.375, 0]), box('white', [0.44, 0.2, 2.1], [0, 0.5, 0]), box('enemyB', [0.5, 0.18, 2.54], [0, 0.09, 0])]},
    ball: {joints: {body: [0, 0.38, 0]}, parts: [ball('accent', [0.76, 0.76, 0.76], [0, 0.38, 0], {j: 'body'}), box('white', [0.24, 0.775, 0.24], [0, 0.38, 0], {j: 'body'}), box('white', [0.775, 0.24, 0.24], [0, 0.38, 0], {j: 'body'})]},
    // ── what one gathers, and where one is going
    coin: {parts: [tube('pickup', [0.64, 0.14, 0.64], [0, 0.42, 0], {r: [Math.PI / 2, 0, 0]}), box('white', [0.14, 0.32, 0.18], [0, 0.42, 0])]},
    apple: {parts: [ball('hazard', [0.78, 0.7, 0.78], [0, 0.4, 0]), tube('trunk', [0.09, 0.26, 0.09], [0, 0.82, 0]), ball('leaf', [0.34, 0.1, 0.18], [0.16, 0.86, 0], {r: [0, 0, 0.4]})]},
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
    tree: {parts: [tube('trunk', [0.34, 1.3, 0.34], [0, 0.65, 0]), ball('leaf', [1.9, 1.7, 1.9], [0, 2, 0]), ball('leafB', [1.3, 1.1, 1.3], [0.55, 1.6, 0.35]), ball('leaf', [1.2, 1.1, 1.2], [-0.5, 2.55, -0.1])]},
    poplar: {parts: [tube('trunk', [0.26, 0.9, 0.26], [0, 0.45, 0]), ball('leafB', [1.15, 3, 1.15], [0, 2.2, 0]), ball('leaf', [0.85, 2, 0.85], [0.18, 2.7, 0.2])]},
    pine: {parts: [tube('trunk', [0.3, 0.8, 0.3], [0, 0.4, 0]), cone('leafB', [2, 1.5, 2], [0, 1.35, 0]), cone('leaf', [1.6, 1.4, 1.6], [0, 2.1, 0]), cone('leafB', [1.1, 1.3, 1.1], [0, 2.9, 0])]},
    palm: {parts: [tube('trunk', [0.26, 1.7, 0.26], [0.08, 0.85, 0], {r: [0, 0, -0.1]}), tube('trunk', [0.2, 1.6, 0.2], [0.34, 2.35, 0], {r: [0, 0, -0.22]}), ...[0, 1, 2, 3, 4, 5].map(i => {
        const a = i / 6 * Math.PI * 2
        return ball(i % 2 ? 'leaf' : 'leafB', [1.6, 0.16, 0.5], [0.52 + Math.cos(a) * 0.72, 3.02, -Math.sin(a) * 0.72], {r: [0, a, -0.35]})
    }), ball('block', [0.24, 0.24, 0.24], [0.6, 2.95, 0.14])]},
    cactus: {parts: [tube('leaf', [0.5, 2.1, 0.5], [0, 1.05, 0]), ball('leaf', [0.5, 0.5, 0.5], [0, 2.1, 0]), tube('leafB', [0.6, 0.3, 0.3], [0.4, 1, 0], {r: [0, 0, Math.PI / 2]}), tube('leafB', [0.3, 0.8, 0.3], [0.66, 1.35, 0]), tube('leafB', [0.5, 0.28, 0.28], [-0.36, 1.35, 0], {r: [0, 0, Math.PI / 2]}), tube('leafB', [0.28, 0.6, 0.28], [-0.6, 1.6, 0]), ball('accent', [0.24, 0.2, 0.24], [0, 2.38, 0])]},
    bush: {parts: [ball('leafB', [1.1, 0.8, 1], [0, 0.36, 0]), ball('leaf', [0.8, 0.7, 0.8], [0.4, 0.3, 0.2]), ball('accent', [0.14, 0.14, 0.14], [0.1, 0.72, 0.32]), ball('accent', [0.14, 0.14, 0.14], [-0.3, 0.6, 0.36]), ball('accent', [0.14, 0.14, 0.14], [0.55, 0.6, 0.45])]},
    rock: {parts: [ball('stone', [1, 0.8, 0.9], [0, 0.3, 0]), ball('stone', [0.6, 0.5, 0.6], [0.5, 0.18, 0.25])]},
    fence: {parts: [...[-0.7, 0, 0.7].map(x => box('trunk', [0.16, 0.9, 0.14], [x, 0.45, 0])), box('trunk', [1.8, 0.14, 0.08], [0, 0.65, 0.06]), box('trunk', [1.8, 0.14, 0.08], [0, 0.35, 0.06])]},
    flower: {parts: [tube('leaf', [0.05, 0.34, 0.05], [0, 0.17, 0]), ball('accent', [0.26, 0.12, 0.26], [0, 0.36, 0]), ball('pickup', [0.12, 0.1, 0.12], [0, 0.42, 0]), tube('leaf', [0.05, 0.24, 0.05], [0.24, 0.12, 0.12]), ball('white', [0.2, 0.1, 0.2], [0.24, 0.26, 0.12])]},
    tuft: {parts: [[0, 0, 0.42], [0.14, 0.06, 0.3], [-0.13, 0.08, 0.32], [0.04, -0.13, 0.28]].map(([x, z, h]) => cone('leaf', [0.12, h, 0.12], [x, h / 2, z], {r: [z * 2, 0, -x * 2]}))},
    pebbles: {parts: [ball('stone', [0.3, 0.2, 0.26], [0, 0.07, 0]), ball('stone', [0.18, 0.13, 0.18], [0.24, 0.05, 0.1])]},
    house: house('white'),
    houseB: house('blockB', 2.6),
    towerA: tower(2.2, 5.6, 'stone', 1),
    towerB: tower(1.8, 8, 'blockB', 2),
    towerC: tower(2.6, 4, 'rim', 3),
    streetlight: {parts: [tube('dark', [0.12, 3, 0.12], [0, 1.5, 0]), box('dark', [0.8, 0.1, 0.12], [0.34, 3, 0]), box('lamp', [0.42, 0.1, 0.2], [0.55, 2.92, 0])]},
    sign: {parts: [tube('dark', [0.14, 1.9, 0.14], [0, 0.95, 0]), box('accent', [1.5, 0.8, 0.12], [0, 2.1, 0]), box('lamp', [1.1, 0.14, 0.05], [0, 2.22, 0.08]), box('lamp', [0.7, 0.14, 0.05], [-0.2, 1.98, 0.08])]},
    crate: {parts: [box('trunk', [0.8, 0.8, 0.8], [0, 0.4, 0]), box('blockB', [0.84, 0.12, 0.84], [0, 0.72, 0]), box('blockB', [0.84, 0.12, 0.84], [0, 0.08, 0])]},
    barrier: {parts: [box('white', [1.5, 0.3, 0.12], [0, 0.72, 0]), box('hazard', [0.3, 0.31, 0.13], [-0.4, 0.72, 0]), box('hazard', [0.3, 0.31, 0.13], [0.25, 0.72, 0]), box('dark', [0.1, 0.7, 0.4], [-0.6, 0.35, 0]), box('dark', [0.1, 0.7, 0.4], [0.6, 0.35, 0])]},
    trafficCone: {parts: [box('hazard', [0.42, 0.06, 0.42], [0, 0.03, 0]), cone('hazard', [0.34, 0.6, 0.34], [0, 0.34, 0]), tube('white', [0.22, 0.1, 0.22], [0, 0.3, 0])]},
    hill: {parts: [ball('far', [16, 9, 9], [0, 0, 0]), ball('far', [10, 6, 7], [7, 0, 1])]},
    mesa: {parts: [tube('far', [9, 6, 6], [0, 3, 0]), tube('far', [11, 2.6, 7.4], [0.4, 1.3, 0]), tube('far', [4, 4, 4], [7, 2, 1])]},
    peak: {parts: [cone('far', [13, 13, 9], [0, 6.5, 0]), cone('white', [4.4, 4.4, 3.1], [0, 10.9, 0]), cone('far', [9, 8, 7], [6.5, 4, 1])]},
    skyline: {parts: [[-6, 9, 3], [-3, 14, 2.6], [0, 11, 3.4], [3.4, 17, 2.4], [6.4, 8, 3]].map(([x, h, w]) => box('far', [w, h, 3], [x, h / 2, 0]))},
    cloud: {parts: [ball('cloud', [3.2, 1.3, 1.7], [0, 0, 0]), ball('cloud', [1.8, 1.4, 1.5], [0.5, 0.55, 0]), ball('cloud', [1.5, 1, 1.3], [-0.9, 0.35, 0.1])]},
    // ── the hurdles, one high (scaled up for a tall one)
    stump: {parts: [tube('trunk', [0.56, 0.9, 0.56], [0, 0.45, 0]), tube('skin', [0.46, 0.04, 0.46], [0, 0.91, 0]), box('trunk', [0.3, 0.14, 0.14], [0.3, 0.5, 0], {r: [0, 0, 0.6]})]},
    cactusSmall: {parts: [tube('leaf', [0.4, 0.95, 0.4], [0, 0.45, 0]), ball('leaf', [0.4, 0.3, 0.4], [0, 0.93, 0]), tube('leafB', [0.2, 0.36, 0.2], [0.32, 0.62, 0]), tube('leafB', [0.2, 0.3, 0.2], [-0.32, 0.5, 0])]},
    boulder: {parts: [ball('stone', [0.76, 1.1, 0.8], [0, 0.45, 0])]},
    hydrant: {parts: [tube('hazard', [0.42, 0.8, 0.42], [0, 0.4, 0]), ball('hazard', [0.42, 0.34, 0.42], [0, 0.82, 0]), tube('white', [0.66, 0.2, 0.2], [0, 0.55, 0], {r: [0, 0, Math.PI / 2]})]},
}

/** What fills each slot, set by set (the first layer of a look) */
export const FILLS: Record<string, Record<Slot, string[]>> = {
    garden: {tall: ['tree', 'poplar', 'tree'], low: ['bush', 'bush', 'rock', 'fence'], tiny: ['flower', 'tuft', 'flower'], far: ['hill'], sky: ['cloud'], hurdle: ['stump', 'boulder', 'stump']},
    village: {tall: ['house', 'tree', 'houseB'], low: ['bush', 'fence', 'crate'], tiny: ['flower', 'tuft'], far: ['hill'], sky: ['cloud'], hurdle: ['crate', 'stump']},
    desert: {tall: ['cactus', 'cactus', 'rock'], low: ['rock', 'cactusSmall'], tiny: ['pebbles', 'tuft'], far: ['mesa'], sky: ['cloud'], hurdle: ['cactusSmall']},
    coast: {tall: ['palm', 'palm', 'house'], low: ['rock', 'bush'], tiny: ['tuft', 'pebbles', 'flower'], far: ['hill'], sky: ['cloud'], hurdle: ['crate', 'boulder']},
    city: {tall: ['towerA', 'towerB', 'streetlight', 'towerC'], low: ['sign', 'barrier', 'crate'], tiny: ['trafficCone'], far: ['skyline'], sky: ['cloud'], hurdle: ['hydrant', 'crate']},
    forest: {tall: ['pine', 'pine', 'rock'], low: ['rock', 'stump', 'bush'], tiny: ['tuft', 'pebbles'], far: ['peak'], sky: ['cloud'], hurdle: ['stump', 'boulder']},
}
