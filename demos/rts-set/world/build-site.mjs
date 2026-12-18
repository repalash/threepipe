/**
 * build-site: the placement marker for a 3x3-tile building (6x6 m). A levelled dirt pad, stakes at the corners and
 * edge middles of a 5 m foundation square with rope run between them, the first course of foundation stones laid along
 * the back and part of the left side, a scaffold corner (three poles, ledgers, a two-plank platform) at the back left,
 * and a pile of planks at the front right.
 */
import {paint, must} from '../lib.mjs'
import {rng, tube, box, variants} from './kit.mjs'

export default async s => {
    await variants(s, 'build-site', [['', {seed: 8}]], async(s, {seed}, name) => {
        const g = rng(seed)
        const P = 2.9, F = 2.5 // pad half size, foundation half size
        await box(s, `${name}-pad`, [2 * P, 0.06, 2 * P], [0, 0.03, 0], {bevel: 0.03})
        // stakes and rope round the foundation square
        const pts = [[-F, -F], [0, -F], [F, -F], [F, 0], [F, F], [0, F], [-F, F], [-F, 0]]
        for (let i = 0; i < pts.length; i++) {
            const [x, z] = pts[i]
            await tube(s, `${name}-stake${i}`, [[x, 0, z], [x, 0.62, z]], 0.05, [1, 0.6], 4)
            const [x2, z2] = pts[(i + 1) % pts.length]
            await tube(s, `${name}-rope${i}`, [[x, 0.48, z], [x2, 0.48, z2]], 0.022, null, 4, {capEnds: false})
        }
        // the first course: cut stones along the back (-z) and the back half of the left side
        let k = 0
        for (let x = -F + 0.35; x <= F - 0.3; x += 0.72) await box(s, `${name}-course${k++}`, [0.66, 0.32, 0.4], [x + g.range(-0.02, 0.02), 0.06 + 0.16, -F + 0.35], {bevel: 0})
        for (let z = -F + 1.07; z <= 0.2; z += 0.72) await box(s, `${name}-course${k++}`, [0.4, 0.32, 0.66], [-F + 0.35, 0.22, z + g.range(-0.02, 0.02)], {bevel: 0})
        // scaffold corner, back left, outside the stones
        const sx = -F - 0.05, sz = -F - 0.05, L = 1.7, top = 3.0
        for (const [x, z] of [[sx, sz], [sx + L, sz], [sx, sz + L]]) await tube(s, `${name}-pole${x}${z}`, [[x, 0, z], [x, top, z]], 0.065, null, 5)
        for (const y of [1.45, 2.7]) {
            await tube(s, `${name}-ledgerx${y}`, [[sx - 0.1, y, sz], [sx + L + 0.12, y, sz]], 0.05, null, 4)
            await tube(s, `${name}-ledgerz${y}`, [[sx, y + 0.08, sz - 0.1], [sx, y + 0.08, sz + L + 0.12]], 0.05, null, 4)
        }
        await tube(s, `${name}-brace`, [[sx + L, 0.15, sz], [sx + 0.05, 1.4, sz]], 0.04, null, 4)
        for (const i of [0, 1]) await box(s, `${name}-plank${i}`, [1.9, 0.05, 0.28], [sx + L / 2, 1.53, sz + 0.2 + i * 0.3], {bevel: 0})
        // plank pile, front right
        for (let i = 0; i < 4; i++) await box(s, `${name}-pile${i}`, [1.8, 0.06, 0.26], [1.3 + g.range(-0.05, 0.05), 0.06 + 0.03 + i * 0.06, 1.75 + (i % 2) * 0.12 - 0.1], {bevel: 0, rot: [0, g.range(-0.08, 0.08), 0]})
        await paint(s, `${name}-pad`, 'dirt')
        await paint(s, `${name}-stake*`, 'timber')
        await paint(s, `${name}-rope*`, 'rope')
        await paint(s, `${name}-course*`, 'stone')
        await paint(s, `${name}-pole*`, 'timber')
        await paint(s, `${name}-ledger*`, 'timber')
        await paint(s, `${name}-brace`, 'timber')
        await paint(s, `${name}-plank*`, 'timber-light')
        await paint(s, `${name}-pile*`, 'timber-light')
    })
}
