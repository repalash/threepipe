/**
 * banner-pole: 1 tile, 4.3 m. A tall pole on a stone cairn with a crossbar near the top and a long swallow-tailed team
 * banner hanging from it in a team-dark sleeve, a gold finial on top. The banner is its own object,
 * banner-pole-banner, its pivot at the crossbar so the game can sway it.
 */
import {paint, must} from '../lib.mjs'
import {rng, blob, tube, cloth, variants, TAU} from './kit.mjs'

export default async s => {
    await variants(s, 'banner-pole', [['', {seed: 13}]], async(s, {seed}, name) => {
        const g = rng(seed)
        const H = 4.1, BY = 3.75, BW = 0.95, BH = 1.9
        await tube(s, `${name}-pole`, [[0, -0.1, 0], [0, H, 0]], 0.075, [1.1, 0.9], 8)
        await blob(s, `${name}-finial`, {at: [0, H + 0.08, 0], r: 0.12, sub: 1, amp: 0.02, seed})
        await tube(s, `${name}-crossbar`, [[-BW / 2 - 0.12, BY, 0.12], [BW / 2 + 0.12, BY, 0.12]], 0.045, null, 6)
        await tube(s, `${name}-lash`, [[0, BY - 0.07, 0.0], [0, BY + 0.07, 0.0]], 0.095, null, 6)
        // cairn: stones piled round the foot
        for (let i = 0; i < 7; i++) {
            const a = i / 7 * TAU + g.range(-0.2, 0.2), top = i >= 5
            const d = top ? 0.16 : 0.38
            await blob(s, `${name}-cairn${i}`, {at: [Math.cos(a) * d, top ? 0.32 : 0.12, Math.sin(a) * d], r: top ? 0.17 : g.range(0.2, 0.25), scale: [1.1, 0.75, 1], sub: 1, amp: 0.2, seed: seed + i, yaw: a, floor: 0, floorSquash: 0.1})
            await paint(s, `${name}-cairn${i}`, i % 2 ? 'stone' : 'stone-dark')
        }
        // the banner, built about its pivot (the crossbar centre) and then moved there
        const bn = `${name}-banner`
        await cloth(s, bn, (u, v) => {
            const x = (u - 0.5) * BW
            const tail = 0.38 * (1 - Math.abs(u - 0.5) * 2) // swallow tail: the middle of the bottom edge rises
            const y = -0.05 - (1 - v) * (BH - (v < 0.01 ? tail : 0))
            const z = 0.05 * Math.sin(u * 5.5 + v * 2.0) * (1 - v * 0.7)
            return [x, y, z]
        }, 4, 6, 0.04)
        await tube(s, `${bn}-sleeve`, [[-BW / 2 - 0.02, -0.02, 0], [BW / 2 + 0.02, -0.02, 0]], 0.07, null, 6)
        await paint(s, bn, 'team')
        await paint(s, `${bn}-sleeve`, 'team-dark')
        await must(s, {op: 'join', object: [bn, `${bn}-sleeve`]})
        await must(s, {op: 'transform', object: bn, move: [0, BY, 0.12]})
        await paint(s, `${name}-pole`, 'timber')
        await paint(s, `${name}-crossbar`, 'timber')
        await paint(s, `${name}-lash`, 'team-dark')
        await paint(s, `${name}-finial`, 'gold')
    }, {keep: ['<asset>-banner']})
}
