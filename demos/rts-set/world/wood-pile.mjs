/**
 * wood-pile: a wood resource node, 2x1 tiles. A pyramid of ten logs (bark, light end grain) held by two pairs of stakes,
 * a chopping block with an axe in it, and split billets on the ground.
 */
import {paint, must} from '../lib.mjs'
import {rng, log, tube, place, variants} from './kit.mjs'

export default async s => {
    await variants(s, 'wood-pile', [['', {seed: 33}]], async(s, {seed}, name) => {
        const g = rng(seed)
        const R = 0.2, L = 2.5
        // rows of 4, 3, 2, 1 logs, along x, centred at z = -0.2
        let k = 0
        for (let row = 0; row < 4; row++) {
            const n = 4 - row
            for (let i = 0; i < n; i++) {
                const z = -0.2 + (i - (n - 1) / 2) * 2 * R * 1.02
                const y = R + row * R * Math.sqrt(3) * 1.01
                await log(s, `${name}-log${k++}`, [g.range(-0.12, 0.12), y, z], L * g.range(0.93, 1.0), R * g.range(0.9, 1.05), {yaw: g.range(-0.04, 0.04)})
            }
        }
        // stakes either side of the bottom row, leaning in a little
        for (const x of [-0.95, 0.95]) for (const sz of [-1, 1]) {
            const z = -0.2 + sz * 0.95
            await tube(s, `${name}-stake${x}${sz}`, [[x, -0.1, z], [x, 1.0, z - sz * 0.06]], 0.06, [1, 0.8], 6)
        }
        // chopping block with an axe, front right
        const bx = 1.25, bz = 0.75
        await must(s, {op: 'primitive', type: 'cylinder', name: `${name}-block`, radius: 0.3, height: 0.5, segments: 9, position: [bx, 0.25, bz]})
        await must(s, {op: 'primitive', type: 'cylinder', name: `${name}-block-top`, radius: 0.25, height: 0.04, segments: 9, position: [bx, 0.51, bz]})
        await must(s, {op: 'applyTransform', object: [`${name}-block`, `${name}-block-top`]})
        // the axe, built at the origin then set into the block: the blade sunk in the top, the handle rising at 45 degrees
        await tube(s, `${name}-axe-handle`, [[0, 0.0, 0.0], [0, 0.5, 0.48]], 0.033, null, 6)
        await must(s, {op: 'primitive', type: 'cube', name: `${name}-axe-head`, width: 0.06, height: 0.13, depth: 0.26, position: [0, -0.03, -0.06], rotation: [-Math.PI / 4, 0, 0]})
        await must(s, {op: 'applyTransform', object: `${name}-axe-head`})
        await place(s, [`${name}-axe-handle`, `${name}-axe-head`], {rot: [0, -0.9, 0], move: [bx, 0.55, bz]})
        // split billets: triangular prisms on the ground
        for (let i = 0; i < 4; i++) {
            const nm = `${name}-billet${i}`
            await must(s, {op: 'primitive', type: 'cylinder', name: nm, radius: 0.1, height: 0.45, segments: 3, axis: 'x'})
            await place(s, nm, {rot: [Math.PI / 2 + Math.PI / 6 + (i % 2) * Math.PI / 3, g.range(-0.8, 0.8), 0], move: [0.25 + i * 0.28, 0.05, 0.75 + g.range(-0.1, 0.4)]})
        }
        await paint(s, `${name}-log*`, 'bark')
        for (let i = 0; i < k; i++) await paint(s, `${name}-log${i}-end*`, 'timber-light')
        await paint(s, `${name}-stake*`, 'timber')
        await paint(s, `${name}-block`, 'bark')
        await paint(s, `${name}-block-top`, 'timber-light')
        await paint(s, `${name}-billet*`, 'timber-light')
        await paint(s, `${name}-axe-handle`, 'timber-light')
        await paint(s, `${name}-axe-head`, 'iron')
    })
}
