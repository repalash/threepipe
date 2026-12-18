/**
 * rally-flag: the rally point marker, 1 tile, 3.2 m. A pole driven into a low earth mound ringed with stones, a gold
 * finial, and a big waving triangular team flag with a team-dark hoist. The flag is its own object, rally-flag-flag,
 * pivot on the pole at the hoist so the game can wave it.
 */
import {paint, must} from '../lib.mjs'
import {rng, blob, tube, cloth, variants, TAU} from './kit.mjs'

export default async s => {
    await variants(s, 'rally-flag', [['', {seed: 27}]], async(s, {seed}, name) => {
        const g = rng(seed)
        const H = 3.1, FT = 2.95, FH = 1.0, FL = 1.6
        await blob(s, `${name}-mound`, {at: [0, 0, 0], r: 0.75, scale: [1, 0.3, 1], sub: 2, amp: 0.15, seed, floor: 0, floorSquash: 0.02})
        for (let i = 0; i < 6; i++) {
            const a = i / 6 * TAU + g.range(-0.2, 0.2)
            await blob(s, `${name}-stone${i}`, {at: [Math.cos(a) * 0.72, 0.06, Math.sin(a) * 0.72], r: g.range(0.11, 0.15), scale: [1.1, 0.75, 1], sub: 1, amp: 0.2, seed: seed + i, yaw: a, floor: 0, floorSquash: 0.1})
        }
        await tube(s, `${name}-pole`, [[0, 0, 0], [0, H, 0]], 0.06, [1.1, 0.9], 8)
        await blob(s, `${name}-finial`, {at: [0, H + 0.09, 0], r: 0.11, scale: [1, 1.3, 1], sub: 1, amp: 0.02, seed})
        // the flag, built about its pivot on the pole (the top of the hoist) then moved there
        const fn = `${name}-flag`
        await cloth(s, fn, (u, v) => {
            const x = 0.07 + u * FL
            const half = FH / 2 * (1 - u * 0.92) // tapers to the fly
            const y = -FH / 2 + (v - 0.5) * 2 * half - 0.1 * u * u
            const z = 0.12 * Math.sin(u * 4.2) * u
            return [x, y, z]
        }, 6, 3, 0.04)
        await tube(s, `${fn}-hoist`, [[0, -FH - 0.03, 0], [0, 0.03, 0]], 0.085, null, 6)
        await paint(s, fn, 'team')
        await paint(s, `${fn}-hoist`, 'team-dark')
        await must(s, {op: 'join', object: [fn, `${fn}-hoist`]})
        await must(s, {op: 'transform', object: fn, move: [0, FT, 0]})
        await paint(s, `${name}-mound`, 'dirt')
        await paint(s, `${name}-stone*`, 'stone')
        await paint(s, `${name}-pole`, 'timber')
        await paint(s, `${name}-finial`, 'gold')
    }, {keep: ['<asset>-flag']})
}
