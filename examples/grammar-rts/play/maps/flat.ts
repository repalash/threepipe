import {Rng} from '../../sim/rng.js'
import type {Given, Gives, Made, MadeLike} from '../made.js'

// Level ground, to try things on (examples/grammar-sandbox): open in the middle, a small wood on two sides of it, berries, rock, a few deer.

/** how many of a kind, about where (a part of the way from the middle to the edge, and round it by), how far apart */
const HEAPS: [kind: Gives, many: number, far: number, round: number, wide: number, apart: number][] = [
    ['tree', 26, 0.62, 0.55, 15, 2.8], ['tree', 20, 0.6, 2.7, 13, 2.8], ['tree', 9, 0.36, 2.35, 7, 3.4], ['tree', 14, 0.78, 4.4, 14, 3],
    ['berry', 5, 0.28, 5.6, 4, 2.5], ['berry', 3, 0.6, 3.6, 4, 2.5], ['stone', 3, 0.32, 3.9, 4.5, 4], ['ore', 2, 0.7, 5.2, 4, 4], ['deer', 3, 0.68, 1.75, 6, 3],
]
/** nothing stands so near to the middle, or to the edge (metres) */
const OPEN = 13, EDGE = 6

export function flat({seed, size}: MadeLike): Made {
    const rng = new Rng(seed * 131 + 17), r = () => rng.next(), half = size / 2, given: Given[] = []
    for (const [kind, many, far, round, wide, apart] of HEAPS) {
        const x0 = Math.cos(round) * far * half, z0 = Math.sin(round) * far * half
        for (let tries = 0, n = 0; tries < many * 30 && n < many; tries++) {
            const a = r() * Math.PI * 2, d = wide * Math.sqrt(r()), x = x0 + Math.cos(a) * d, z = z0 + Math.sin(a) * d
            if (Math.hypot(x, z) < OPEN || Math.max(Math.abs(x), Math.abs(z)) > half - EDGE || given.some(g => Math.hypot(g.x - x, g.z - z) < apart)) continue
            given.push({kind, x: +x.toFixed(2), z: +z.toFixed(2), size: +(kind === 'tree' ? 0.85 + r() * 0.6 : 0.9 + r() * 0.25).toFixed(2), turn: +(r() * 6.28).toFixed(2), shape: Math.floor(r() * 3)})
            n++
        }
    }
    return {starts: [[0, 0]], given, height: () => 0, steep: () => false}
}
