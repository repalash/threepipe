/**
 * berry-bush: a food resource node, 1 tile. A round shrub of four noise blobs in two greens, studded with oversized
 * berry clusters (roof-tile red: the palette has no brighter red) so the food reads from the RTS camera, and a woven
 * basket half full of berries at its foot.
 */
import {paint} from '../lib.mjs'
import {rng, blob, basket, variants, TAU} from './kit.mjs'

export default async s => {
    await variants(s, 'berry-bush', [['', {seed: 77}]], async(s, {seed}, name) => {
        const g = rng(seed)
        const parts = [[[0, 0.62, -0.1], 0.68, 'foliage'], [[0.52, 0.45, 0.2], 0.5, 'foliage-dark'], [[-0.5, 0.45, 0.12], 0.52, 'foliage-dark'], [[0.05, 0.42, 0.5], 0.42, 'foliage']]
        const surf = []
        for (let i = 0; i < parts.length; i++) {
            const [at, r, mat] = parts[i]
            surf.push(await blob(s, `${name}-leaf${i}`, {at, r, scale: [1.1, 0.9, 1.1], sub: 2, amp: 0.2, freq: 2.0, seed: seed + i * 11, floor: 0.02, floorSquash: 0.2}))
            await paint(s, `${name}-leaf${i}`, mat)
        }
        // berry clusters: three berries each, set into the blob surface (half sunk)
        // keep a spot only if no other blob covers it, so every cluster is on the visible skin
        const covered = (p, self) => parts.some(([at, r], j) => j !== self && Math.hypot((p[0] - at[0]) / 1.1, (p[1] - at[1]) / 0.9, (p[2] - at[2]) / 1.1) < r * 0.95)
        let k = 0, placed = 0
        for (let c = 0; c < 200 && placed < 16; c++) {
            const pi = c % parts.length
            const a = g() * TAU, el = g.range(-0.1, 1.1)
            const d = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)]
            const p = surf[pi].surface(d, -0.02)
            if (p[1] < 0.3 || covered(p, pi)) continue
            placed++
            for (let j = 0; j < 3; j++) {
                const o = [g.range(-0.09, 0.09), g.range(-0.06, 0.06), g.range(-0.09, 0.09)]
                await blob(s, `${name}-berry${k++}`, {at: [p[0] + o[0], p[1] + o[1], p[2] + o[2]], r: g.range(0.065, 0.085), sub: 1, amp: 0.05, seed: seed + 100 + k})
            }
        }
        await basket(s, `${name}-basket`, [0.75, 0, 0.85], 0.28, 0.32, seed + 5)
        await paint(s, `${name}-berry*`, 'roof-tile')
        await paint(s, `${name}-basket-fill`, 'roof-tile')
        await paint(s, `${name}-basket`, 'rope')
    })
}
