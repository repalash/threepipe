/**
 * campfire: 1 tile. A ring of nine stones round a dark ash bed, four logs leaning into a teepee, and a spit on two
 * forked sticks with an iron pot over the fire. The flames (fire, emissive) are their own object, campfire-flames,
 * pivot on the ground at the centre, so the game can flicker them.
 */
import {paint, must} from '../lib.mjs'
import {rng, blob, tube, moveVerts, variants, TAU} from './kit.mjs'

export default async s => {
    await variants(s, 'campfire', [['', {seed: 91}]], async(s, {seed}, name) => {
        const g = rng(seed)
        await must(s, {op: 'primitive', type: 'cylinder', name: `${name}-ash`, radius: 0.55, height: 0.06, segments: 10, position: [0, 0.03, 0]})
        await must(s, {op: 'applyTransform', object: `${name}-ash`})
        for (let i = 0; i < 9; i++) {
            const a = i / 9 * TAU + g.range(-0.1, 0.1), d = 0.68
            await blob(s, `${name}-stone${i}`, {at: [Math.cos(a) * d, 0.08, Math.sin(a) * d], r: g.range(0.14, 0.18), scale: [1.1, 0.8, 1], sub: 1, amp: 0.2, seed: seed + i, yaw: a, floor: 0, floorSquash: 0.1})
            await paint(s, `${name}-stone${i}`, i % 3 ? 'stone' : 'stone-dark')
        }
        // log teepee
        for (let i = 0; i < 4; i++) {
            const a = i / 4 * TAU + 0.4
            await tube(s, `${name}-log${i}`, [[Math.cos(a) * 0.52, 0.06, Math.sin(a) * 0.52], [Math.cos(a) * 0.06, 0.62, Math.sin(a) * 0.06]], 0.075, [1, 0.8], 6)
        }
        // flames: three teardrops, pinched towards their tips
        const fl = [[[0, 0, 0], 0.3, 0.9], [[0.14, 0, 0.1], 0.2, 0.62], [[-0.13, 0, -0.08], 0.2, 0.7]]
        for (let i = 0; i < fl.length; i++) {
            const [at, r, h] = fl[i], nm = `${name}-flames-${i}`
            await must(s, {op: 'primitive', type: 'icosphere', name: nm, radius: 1, subdivisions: 1})
            const tw = g.range(-0.5, 0.5)
            await moveVerts(s, nm, ([x, y, z]) => {
                const t = (y + 1) / 2 // 0 bottom, 1 top
                const k = t > 0.5 ? Math.pow(1 - (t - 0.5) * 2, 1.4) * 0.9 + 0.02 : 1
                const ox = Math.sin(t * 3 + tw) * 0.08 * t
                return [at[0] + x * r * k + ox, 0.06 + t * h, at[2] + z * r * k]
            })
        }
        await must(s, {op: 'join', object: [`${name}-flames-0`, `${name}-flames-1`, `${name}-flames-2`], name: `${name}-flames`})
        // spit: forked sticks either side, a crossbar, a pot hanging over the flames
        for (const sx of [-1, 1]) {
            const x = sx * 0.95
            await tube(s, `${name}-fork${sx}`, [[x, -0.05, 0], [x, 1.3, 0]], 0.04, null, 5)
            await tube(s, `${name}-prong${sx}`, [[x, 1.2, 0], [x + 0.08, 1.42, 0]], 0.03, null, 4)
        }
        await tube(s, `${name}-bar`, [[-1.1, 1.32, 0], [1.1, 1.32, 0]], 0.035, null, 5)
        await tube(s, `${name}-hook`, [[0, 1.32, 0], [0, 1.1, 0]], 0.02, null, 4)
        await must(s, {op: 'lathe', name: `${name}-pot`, segments: 10, profile: [[0, 0.8], [0.16, 0.8], [0.22, 0.88], [0.23, 0.98], [0.19, 1.08], [0.2, 1.12], [0.16, 1.12], [0.16, 1.04], [0, 1.04]]})
        await paint(s, `${name}-ash`, 'stone-dark')
        await paint(s, `${name}-log*`, 'bark')
        await paint(s, `${name}-flames`, 'fire')
        await paint(s, `${name}-fork*`, 'timber')
        await paint(s, `${name}-prong*`, 'timber')
        await paint(s, `${name}-bar`, 'timber')
        await paint(s, `${name}-hook`, 'iron')
        await paint(s, `${name}-pot`, 'iron')
    }, {keep: ['<asset>-flames']})
}
