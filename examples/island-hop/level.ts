// The one level, as numbers: where the islands are and what is on them. It shows a thing safely first, then with something to
// lose, then together with others.

export interface Level {
    start: [number, number]
    /** lower than this, one has fallen */
    bottom: number
    /** from x, to x, the height of its top */
    islands: [number, number, number][]
    /** crates to hit from below, with a coin */
    crates: [number, number][]
    coins: [number, number][]
    stars: [number, number][]
    hearts: [number, number][]
    /** x, y, how fast it throws one up */
    springs: [number, number, number][]
    /** x, y, width */
    spikes: [number, number, number][]
    /** middle x, y, how far it goes to the sides and up, seconds for a round */
    saws: [number, number, number, number, number][]
    movers: {from: [number, number], to: [number, number], wide: number, time: number, shift: number}[]
    /** boards that drop soon after one steps on them */
    planks: [number, number][]
    /** x, y, and between which x they walk */
    walkers: [number, number, number, number][]
    /** x, y, how far to the sides and up */
    fliers: [number, number, number, number][]
    checkpoints: [number, number][]
}

const row = (x: number, y: number, n: number, d = 0.9): [number, number][] => Array.from({length: n}, (_, i) => [x + i * d, y])
/** coins along a jump: from x over so many blocks, the middle so much higher */
const arc = (x: number, y: number, wide: number, high: number, n = 5): [number, number][] => Array.from({length: n}, (_, i) => { const k = i / (n - 1); return [x + k * wide, y + 4 * k * (1 - k) * high] })

/** where it ends */
export const FLAG: [number, number] = [129, 3]

export const LEVEL: Level = {
    start: [2.5, 0],
    bottom: -7,
    islands: [
        [-4, 14, 0], [16, 26, 0], [26, 32, 1], // run, jump, a first hog
        [35, 41, 2], [41, 45, 7.5], [43, 53, 0], // up the spring, or on below
        [60, 62, 1.5], [68, 78, 4], // over the gap, spikes
        [89, 101, 3], [103, 109, 1], [111, 117, 6.5], [103.4, 105.6, 6.2], // birds and a saw, up again
        [120, 136, 3], // home
    ],
    crates: [[19.6, 2.1], [20.5, 2.1], [21.4, 2.1], [46.6, 2.1], [48.4, 2.1], [94, 5.1], [94.9, 5.1]],
    coins: [
        ...row(6.6, 0.75, 4), ...arc(13.4, 1.1, 3.2, 1.5), ...row(27.8, 1.75, 3),
        ...arc(31.6, 2.2, 3.8, 1.7), ...[4, 5.2, 6.4].map(y => [39.4, y] as [number, number]), ...row(42, 8.25, 2),
        ...arc(53.6, 2.4, 5.6, 0.8), ...arc(69.8, 5, 2.6, 1.5), ...arc(72.9, 5, 2.6, 1.5),
        [79.9, 5], [82.1, 5.6], [84.3, 6.1], [86.5, 5.4], ...arc(96.4, 4.2, 3, 1.5),
        ...[3.2, 4.5, 5.8].map(y => [107.6, y] as [number, number]), ...arc(116.8, 7.2, 3.6, 0.9, 4), ...row(122.4, 3.75, 5),
    ],
    stars: [[44, 8.3], [84.3, 8.3], [104.5, 7.05]],
    hearts: [[76.6, 4.8], [113, 7.3]],
    springs: [[39.4, 2, 20.5], [107.6, 1, 20.5]],
    spikes: [[71.1, 4, 0.8], [74.2, 4, 0.8], [98, 3, 0.8]],
    saws: [[92, 3.15, 1.3, 0, 3.4], [114.6, 6.65, 1.3, 0, 3]],
    movers: [
        {from: [54.6, 1], to: [58.2, 1.5], wide: 2, time: 5, shift: 0},
        {from: [65, 1.5], to: [65, 4], wide: 2, time: 4.6, shift: 0},
    ],
    planks: [[79.9, 4], [82.1, 4.6], [84.3, 5.1], [86.5, 4.4]],
    walkers: [[23.5, 0, 17, 25], [30, 1, 27, 31.4], [46.6, 0, 45.4, 47.9], [50.4, 0, 49.2, 52], [97, 3, 94.4, 96.8], [125.5, 3, 122, 127]],
    fliers: [[81, 7.1, 2.4, 0.4], [101.8, 4.6, 1.6, 0.6], [118.4, 8.6, 1.4, 0.5]],
    checkpoints: [[69.2, 4], [103.9, 1]],
}
