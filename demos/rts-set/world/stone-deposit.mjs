/**
 * stone-deposit: a resource node, 2x2 tiles. Three big rounded boulders, the main one quarried: a flat sawn face and a
 * stepped notch where blocks came off, with iron wedges in a split. In front: cut blocks stacked on a timber sledge,
 * two loose blocks, and a mallet.
 */
import {paint, must} from '../lib.mjs'
import {rng, blob, chisel, box, tube, variants} from './kit.mjs'

export default async s => {
    await variants(s, 'stone-deposit', [['', {seed: 19}]], async(s, {seed}, name) => {
        const g = rng(seed)
        const bould = [
            [[-0.35, 0.85, -0.55], 1.25, [1.15, 0.95, 1.0], 0.2, 'stone'],
            [[1.05, 0.55, -0.6], 0.85, [1.0, 0.95, 1.0], 1.4, 'stone-dark'],
            [[-1.35, 0.45, 0.35], 0.7, [1.0, 0.9, 1.1], 2.3, 'stone-dark'],
        ]
        for (let i = 0; i < bould.length; i++) {
            const [at, r, scale, yaw, mat] = bould[i]
            await blob(s, `${name}-boulder${i}`, {at, r, scale, sub: 2, amp: 0.12, freq: 1.3, seed: seed + i * 9, yaw, floor: 0, floorSquash: 0.06})
            await chisel(s, `${name}-boulder${i}`, at, r, {cuts: 5, depth: [0.8, 0.93], seed: seed + i, scale})
            await paint(s, `${name}-boulder${i}`, mat)
        }
        // the quarry: a sawn vertical face towards the front, and a stepped notch on its top corner
        const b0 = `${name}-boulder0`
        await must(s, {op: 'bisect', object: b0, planeCo: [-0.35, 0, -0.05], planeNo: [0.15, 0, 1], fill: true, clearOuter: true})
        await must(s, {op: 'primitive', type: 'cube', name: `${name}-notch`, width: 1.2, height: 0.9, depth: 1.0, position: [0.35, 1.65, -0.2]})
        await must(s, {op: 'boolean', object: b0, with: `${name}-notch`})
        // iron wedges driven into a split along the top of the sawn face
        for (let i = 0; i < 3; i++) {
            const x = -1.05 + i * 0.32
            await must(s, {op: 'primitive', type: 'cube', name: `${name}-wedge${i}`, width: 0.09, height: 0.22, depth: 0.12, position: [x, 1.42, -0.12]})
            await must(s, {op: 'applyTransform', object: `${name}-wedge${i}`})
        }
        // a timber sledge with three cut blocks, two more lying loose
        for (const z of [0.55, 1.25]) await box(s, `${name}-runner${z}`, [1.9, 0.14, 0.16], [0.45, 0.07, z], {bevel: 0.025})
        for (const x of [-0.3, 0.45, 1.2]) await box(s, `${name}-slat${x}`, [0.22, 0.06, 1.0], [x, 0.17, 0.9], {bevel: 0.015})
        await box(s, `${name}-block0`, [0.85, 0.5, 0.55], [0.05, 0.45, 0.9], {bevel: 0.045, rot: [0, 0.06, 0]})
        await box(s, `${name}-block1`, [0.85, 0.5, 0.55], [0.95, 0.45, 0.88], {bevel: 0.045, rot: [0, -0.05, 0]})
        await box(s, `${name}-block2`, [0.85, 0.5, 0.55], [0.5, 0.95, 0.92], {bevel: 0.045, rot: [0, 0.12, 0]})
        await box(s, `${name}-block3`, [0.8, 0.45, 0.5], [-1.2, 0.225, 1.35], {bevel: 0.045, rot: [0, 0.5, 0]})
        await box(s, `${name}-block4`, [0.5, 0.42, 0.45], [1.75, 0.21, 0.2], {bevel: 0.04, rot: [0, -0.35, 0]})
        // a mallet leaning on the loose block
        await tube(s, `${name}-mallet-handle`, [[-0.85, 0, 1.75], [-1.05, 0.72, 1.55]], 0.035, null, 6)
        await must(s, {op: 'primitive', type: 'cylinder', name: `${name}-mallet-head`, radius: 0.1, height: 0.32, segments: 8, axis: 'x', position: [-1.07, 0.76, 1.53], rotation: [0, 0.78, 0.4]})
        await must(s, {op: 'applyTransform', object: `${name}-mallet-head`})
        await paint(s, `${name}-block*`, 'stone')
        await paint(s, `${name}-runner*`, 'timber')
        await paint(s, `${name}-slat*`, 'timber-light')
        await paint(s, `${name}-wedge*`, 'iron')
        await paint(s, `${name}-mallet-handle`, 'timber-light')
        await paint(s, `${name}-mallet-head`, 'timber')
    }, {angle: 30})
}
