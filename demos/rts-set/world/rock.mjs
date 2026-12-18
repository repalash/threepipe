/**
 * rock a/b/c: faceted boulders (icosphere level 1 with noise on the radius, flattened where they meet the ground and
 * sunk 10-20 cm). a: one big boulder with two pebbles; b: a tall leaning pair; c: a low cluster of slabs.
 */
import {paint} from '../lib.mjs'
import {blob, chisel, variants} from './kit.mjs'

const rocks = {
    a: [[[0, 0.5, 0], 0.85, [1.15, 0.85, 1.0], 0.4, 'stone'], [[0.95, 0.1, 0.45], 0.28, [1.1, 0.7, 1], 1.3, 'stone-dark'], [[-0.7, 0.08, 0.7], 0.2, [1, 0.7, 1.2], 2.2, 'stone-dark']],
    b: [[[-0.25, 0.6, 0], 0.7, [0.85, 1.25, 0.8], 0.3, 'stone'], [[0.55, 0.35, 0.2], 0.55, [1.0, 0.85, 0.9], 1.1, 'stone-dark'], [[0.1, 0.06, 0.75], 0.2, [1.2, 0.6, 1], 2.0, 'stone']],
    c: [[[0, 0.2, 0], 0.8, [1.25, 0.45, 1.0], 0.7, 'stone'], [[0.85, 0.15, -0.35], 0.55, [1.1, 0.45, 0.9], 1.9, 'stone-dark'], [[-0.7, 0.12, 0.45], 0.45, [1.0, 0.5, 1.2], 2.6, 'stone'], [[0.3, 0.07, 0.8], 0.2, [1, 0.6, 1], 3.1, 'stone-dark']],
}

export async function rockGroup(s, list, name, seed) {
    for (let i = 0; i < list.length; i++) {
        const [at, r, scale, yaw, mat] = list[i]
        const big = r > 0.5
        await blob(s, `${name}-p${i}`, {at, r, scale, sub: big ? 2 : 1, amp: 0.18, freq: 1.5, seed: seed + i * 13, yaw, floor: 0.0, floorSquash: 0.08, jitter: big ? 0.03 : 0.08})
        if (big) await chisel(s, `${name}-p${i}`, at, r, {cuts: 6, seed: seed + i, scale})
        await paint(s, `${name}-p${i}`, mat)
    }
}

export default async s => {
    await variants(s, 'rock', [['a', {k: 'a', seed: 3}], ['b', {k: 'b', seed: 9}], ['c', {k: 'c', seed: 15}]], (s, {k, seed}, name) => rockGroup(s, rocks[k], name, seed), {angle: 28})
}
