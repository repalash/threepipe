/**
 * bush a/b: lumpy shrubs from noise blobs in two greens. a: a round 1.1 m bush of three blobs and two small ones;
 * b: a low, wide 0.8 m spread of four blobs.
 */
import {paint} from '../lib.mjs'
import {blob, variants} from './kit.mjs'

const bushes = {
    a: [[[0, 0.55, 0], 0.62, 2, 'foliage'], [[0.45, 0.4, 0.25], 0.45, 2, 'foliage-dark'], [[-0.4, 0.38, 0.2], 0.48, 2, 'foliage-dark'], [[0.1, 0.25, -0.5], 0.3, 1, 'foliage-dark'], [[0.65, 0.14, -0.2], 0.2, 1, 'foliage']],
    b: [[[0, 0.38, 0], 0.5, 2, 'foliage'], [[0.6, 0.3, 0.15], 0.42, 2, 'foliage-dark'], [[-0.55, 0.28, -0.1], 0.44, 2, 'foliage-dark'], [[0.05, 0.25, 0.5], 0.36, 2, 'foliage']],
}

export default async s => {
    await variants(s, 'bush', [['a', {k: 'a', seed: 51}], ['b', {k: 'b', seed: 63}]], async(s, {k, seed}, name) => {
        const list = bushes[k]
        for (let i = 0; i < list.length; i++) {
            const [at, r, sub, mat] = list[i]
            await blob(s, `${name}-p${i}`, {at, r, scale: [1.1, 0.85, 1.1], sub, amp: 0.22, freq: 2.2, seed: seed + i * 7, floor: 0.02, floorSquash: 0.2})
            await paint(s, `${name}-p${i}`, mat)
        }
    })
}
