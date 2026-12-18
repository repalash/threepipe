/**
 * gold-deposit: a resource node, 2x2 tiles. A rock outcrop of four chiselled crags (stone and stone-dark) with clusters
 * of gold crystals breaking out of their faces, nuggets scattered on the ground, a pickaxe leaning on the big crag
 * and a basket of ore. Gold is ~12 % of the view from the RTS camera.
 */
import {paint, must} from '../lib.mjs'
import {rng, blob, chisel, crystal, basket, pickaxe, place, variants, v3, TAU} from './kit.mjs'

export default async s => {
    await variants(s, 'gold-deposit', [['', {seed: 7}]], async(s, {seed}, name) => {
        const g = rng(seed)
        // the crags: [centre, radius, scale, yaw, material]
        const crags = [
            [[-0.2, 0.75, -0.35], 1.15, [1.0, 1.35, 0.95], 0.3, 'stone-dark'],
            [[0.95, 0.45, -0.05], 0.8, [1.0, 1.1, 1.0], 1.3, 'stone'],
            [[-1.15, 0.35, 0.45], 0.7, [1.1, 0.9, 1.0], 2.1, 'stone-dark'],
            [[0.35, 0.25, 0.85], 0.5, [1.2, 0.8, 1.0], 0.9, 'stone'],
        ]
        for (let i = 0; i < crags.length; i++) {
            const [at, r, scale, yaw, mat] = crags[i]
            await blob(s, `${name}-crag${i}`, {at, r, scale, sub: 2, amp: 0.16, freq: 1.5, seed: seed + i * 5, yaw, floor: 0, floorSquash: 0.08})
            await chisel(s, `${name}-crag${i}`, at, r, {cuts: i < 2 ? 7 : 5, seed: seed + i * 3, scale})
            await paint(s, `${name}-crag${i}`, mat)
        }
        // gold veins: thin tilted lenses cutting through the crags, so a gold band shows where each leaves the rock
        const veins = [[[-0.2, 1.05, -0.35], 1.12, 0.35, 0.3], [[-0.2, 0.55, -0.35], 1.12, -0.25, 1.6], [[0.95, 0.55, -0.05], 0.8, 0.4, 2.2], [[-1.15, 0.4, 0.45], 0.72, -0.35, 0.7]]
        for (let i = 0; i < veins.length; i++) {
            const [at, r, tilt, yaw] = veins[i]
            const nm = `${name}-vein${i}`
            await blob(s, nm, {r, scale: [1, 0.11, 0.9], sub: 2, amp: 0.12, freq: 2.0, seed: seed + 70 + i})
            await place(s, nm, {rot: [tilt, yaw, tilt * 0.5], move: at})
        }
        // gold crystal clusters: three fat crystals fanning out of a crag face, rooted inside the rock
        const clusters = [[0, 0.6, 0.35, 1.0], [0, -0.4, 0.55, 0.8], [1, 0.3, 0.6, 0.8], [2, 1.9, 0.5, 0.75], [0, 2.4, 0.25, 0.85]]
        let k = 0
        for (const [ci, az, el, size] of clusters) {
            const [at, r, scale] = crags[ci]
            const dir = v3.norm([Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)])
            const base = [at[0] + dir[0] * r * scale[0] * 0.5, at[1] + dir[1] * r * scale[1] * 0.5, at[2] + dir[2] * r * scale[2] * 0.5]
            for (let j = 0; j < 3; j++) {
                const tilt = v3.norm([dir[0] + g.range(-0.5, 0.5), dir[1] + g.range(-0.1, 0.5), dir[2] + g.range(-0.5, 0.5)])
                await crystal(s, `${name}-gold${k++}`, base, tilt, r * (0.75 + 0.15 * j) * size, 0.2 * size * (1 - j * 0.18), 5)
            }
        }
        // nuggets on the ground in front
        for (let i = 0; i < 7; i++) {
            const a = g.range(-0.3, 2.6), d = g.range(1.4, 1.95)
            await blob(s, `${name}-nugget${i}`, {at: [Math.cos(a) * d, 0.06, Math.sin(a) * d], r: g.range(0.12, 0.2), sub: 1, amp: 0.3, seed: seed + 40 + i, floor: 0, floorSquash: 0.1})
        }
        // story props: an ore basket and a pickaxe leaning on the big crag
        await basket(s, `${name}-basket`, [1.25, 0, 1.15], 0.32, 0.38, seed + 60)
        await pickaxe(s, `${name}-pick`, [-0.75, 0, 1.3], [-0.6, 1.05, 0.62])
        await paint(s, `${name}-gold*`, 'gold')
        await paint(s, `${name}-nugget*`, 'gold')
        await paint(s, `${name}-vein*`, 'gold')
        await paint(s, `${name}-basket-fill`, 'gold')
        await paint(s, `${name}-basket`, 'rope')
        await paint(s, `${name}-pick-handle`, 'timber-light')
        await paint(s, `${name}-pick-head`, 'iron')
    }, {angle: 30})
}
