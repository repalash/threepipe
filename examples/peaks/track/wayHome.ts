import type {LevelDef} from './levels.js'
import type {Knot, RootSpec} from './profile.js'

const k = (x: number, y: number, sharp?: boolean): Knot => ({x, y, sharp})
const roots = (...list: [number, number][]): RootSpec[] => list.map(([x, h]) => ({x, h}))

/**
 * The Way Home: the forest stage's designed run, 558 m from a clearing to the door in the old tree. Each stretch is one
 * picture of the concept art (peaks-concept-forest-*): a wet climb over roots, a fallen log over a stream with a small
 * waterfall, moss hills, a broken log to jump a second stream from, root hills with a red flag, and the dip before the door.
 */
export const WAY_HOME: LevelDef = {
    id: 'home',
    name: 'The Way Home',
    blurb: 'Through the forest to the door in the old tree',
    biome: 'forest',
    startX: 0,
    finishX: 558,
    knots: [
        k(-70, 9), k(-50, 2.4), k(-36, 0.1), k(14, 0), k(26, 1.2), k(36, 0.4), k(46, 1.5), k(56, 0.5), k(61, 0.15), k(66, 0.2),
        // the wet climb over roots
        k(71, 0.9), k(80, 3.6), k(85, 4.2), k(94, 7.6), k(99, 8.2), k(108, 11.4), k(114, 12),
        k(122, 11.4), k(132, 12.7), k(142, 11.2), k(160, 6.5), k(168, 6.9), k(184, 3.9), k(194, 4),
        // the log over the stream
        k(201, 4), k(205, 2.9), k(209, 0.2), k(212, -1.1), k(216, -1.5), k(221, -1.2), k(225, 0.6), k(230, 4.6), k(236, 8.2), k(242, 8.8),
        // moss hills
        k(254, 7.4), k(266, 9.8), k(277, 7.6), k(289, 10.6), k(300, 8.4), k(312, 10.4), k(322, 9.8), k(333, 9.5),
        // the broken log and the second stream
        k(337, 9.2), k(340, 8), k(343, 6), k(345.5, 5.4), k(347.5, 5.8), k(349.5, 7.9), k(351.5, 9.5), k(356, 9.9), k(368, 8.6),
        // a crest to fly from, roots like a washboard, a puddle
        k(378, 8.2), k(390, 11.6), k(396, 11.9), k(410, 6.6), k(426, 5.4), k(431, 4.9), k(436, 5.1),
        // root hills
        k(452, 8.2), k(463, 5.9), k(477, 10), k(489, 7.6), k(503, 12), k(511, 11.2),
        // down to the puddle, up to the door
        k(521, 7.6), k(531, 3), k(537, 1.6), k(541, 1.45), k(545, 1.7), k(552, 4.2), k(558, 6.8), k(561, 7.3), k(584, 7.4), k(594, 9), k(606, 18),
    ],
    logs: [
        {r: 1.3, pts: [[199.6, 3.94], [203, 4.12], [208, 3.5], [213, 2.75], [218, 2.7], [223, 3.7], [228, 5.8], [233, 8], [237.5, 8.75], [240.5, 8.72]]},
        {r: 1.15, ramp: true, pts: [[330, 9.42], [333, 9.72], [337, 10.4], [341.6, 11.75]]},
    ],
    roots: [
        ...roots([73.5, 0.2], [77, 0.28], [80.6, 0.2], [84.5, 0.3], [88.5, 0.22], [92, 0.3], [96.5, 0.24], [101, 0.3], [105, 0.2], [110.5, 0.26]),
        ...roots([150, 0.2], [158, 0.16], [271, 0.2], [283, 0.28], [306, 0.2]),
        ...roots([411, 0.2], [414, 0.24], [417, 0.22], [420, 0.26], [423, 0.2], [444, 0.24], [448.5, 0.2], [470, 0.28], [474, 0.2], [495, 0.26], [499, 0.2]),
        {x: 549.5, h: 0.14, w: 0.3, kind: 'step'}, {x: 552.6, h: 0.14, w: 0.3, kind: 'step'}, {x: 555.7, h: 0.14, w: 0.3, kind: 'step'},
    ],
    water: [
        {kind: 'puddle', x0: 57, x1: 68.5, depth: 0.2, wide: 2.3},
        {kind: 'stream', x0: 205, x1: 228, depth: 0.75},
        {kind: 'stream', x0: 339, x1: 351, depth: 0.6},
        {kind: 'puddle', x0: 427, x1: 436, depth: 0.16, wide: 2},
        {kind: 'puddle', x0: 534.5, x1: 546, depth: 0.28, wide: 2.9},
    ],
    places: [
        {what: 'sign', x: 356, z: -2.7, yaw: -0.15, pad: 0.6},
        {what: 'flag', x: 503, z: -2.3, pad: 0.5},
        {what: 'checkers', x: 557.6, z: -2.6},
        {what: 'home', x: 567, z: -3.2, scale: 1.25, pad: 3.4},
        {what: 'bonnets', x: 477.5, z: -2.1, scale: 2.1}, {what: 'bonnets', x: 199, z: 1.9, scale: 1.2}, {what: 'bonnets', x: 574.5, z: -2.4, scale: 1.4},
        {what: 'oak', x: 236, z: -9.5},
    ],
    views: [{x: 0, width: 16}, {x: 48, width: 15}, {x: 70, width: 12, pitch: 7}, {x: 108, width: 13}, {x: 130, width: 20}, {x: 180, width: 19}, {x: 200, width: 21, pitch: 7, far: 0.42}, {x: 236, width: 20, pitch: 6}, {x: 262, width: 17},
        {x: 318, width: 17}, {x: 336, width: 20, pitch: 7}, {x: 362, width: 19}, {x: 392, width: 22}, {x: 424, width: 14}, {x: 452, width: 18}, {x: 505, width: 19}, {x: 535, width: 18, pitch: 8}, {x: 566, width: 15, pitch: 6}],
    coins: [
        {x: 24, n: 5, value: 5}, {x: 86, n: 6, value: 5}, {x: 128, n: 7, value: 5}, {x: 166, n: 5, value: 5}, {x: 211, n: 9, value: 5}, {x: 262, n: 7, value: 5},
        {x: 286, n: 5, value: 5}, {x: 343, n: 6, value: 5, dy: 3, arc: 0.9, spacing: 1.4}, {x: 399, n: 6, value: 5, dy: 1.9, spacing: 1.5}, {x: 448, n: 6, value: 5}, {x: 474, n: 6, value: 5},
        {x: 500, n: 6, value: 5}, {x: 552, n: 5, value: 5},
    ],
    fuel: [146, 295, 438],
    checkpoints: [116, 262, 372, 503],
    features: [
        {kind: 'start', x0: -70, x1: 30},
        {kind: 'mud', x0: 54, x1: 118},
        {kind: 'chasm', x0: 203, x1: 231},
        {kind: 'chasm', x0: 336, x1: 351},
        {kind: 'mud', x0: 408, x1: 440},
        {kind: 'mud', x0: 522, x1: 556},
        {kind: 'finish', x0: 556, x1: 606},
    ],
}
