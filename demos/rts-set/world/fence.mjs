/**
 * fence: one 2 m segment of split-rail fence along x (it tiles: posts at +-0.95, rails overhang to +-1.0). Two
 * pointed posts, two roughly split rails (six-sided, a little crooked), rope lashings at the four joints.
 */
import {paint, must} from '../lib.mjs'
import {rng, tube, variants} from './kit.mjs'

export default async s => {
    await variants(s, 'fence', [['', {seed: 3}]], async(s, {seed}, name) => {
        const g = rng(seed)
        for (const x of [-0.92, 0.92]) {
            await must(s, {op: 'lathe', name: `${name}-post${x}`, segments: 6, profile: [[0, -0.1], [0.085, -0.1], [0.085, 1.12], [0.06, 1.2], [0, 1.26]], position: [x, 0, 0]})
            await must(s, {op: 'applyTransform', object: `${name}-post${x}`})
        }
        for (const [i, y] of [[0, 0.48], [1, 0.95]]) {
            const z = 0.12, dy = g.range(-0.03, 0.03)
            await tube(s, `${name}-rail${i}`, [[-1.0, y + dy, z], [0, y + g.range(-0.04, 0.02), z + g.range(-0.02, 0.02)], [1.0, y - dy, z]], 0.07, [1, 0.92, 1.05], 6)
            for (const x of [-0.92, 0.92]) await tube(s, `${name}-lash${i}${x}`, [[x, y - 0.1, 0.03], [x, y + 0.1, 0.03]], 0.115, null, 6)
        }
        await paint(s, `${name}-post*`, 'timber')
        await paint(s, `${name}-rail*`, 'timber-light')
        await paint(s, `${name}-lash*`, 'rope')
    })
}
