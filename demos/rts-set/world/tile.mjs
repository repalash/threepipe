/**
 * tile-grass / tile-path: a 2x2 m terrain tile, top at y = 0 (the ground units stand on). An 8 cm grass cap with
 * bevelled edges on a dirt body 0.2 m deep, slightly inset so the cap overhangs: the layers read at the tile edge. The
 * path variant cuts a gently curving 0.8 m dirt track through the cap from -z to +z, its ends at the tile centre line so
 * path tiles join, with a few pebbles in it.
 */
import {paint, must} from '../lib.mjs'
import {rng, box, blob, variants} from './kit.mjs'

export default async s => {
    await variants(s, 'tile', [['grass', {path: false}], ['path', {path: true, seed: 4}]], async(s, {path, seed}, name) => {
        await box(s, `${name}-cap`, [2, 0.08, 2], [0, -0.04, 0], {bevel: 0.03, segs: 1})
        await box(s, `${name}-body`, [1.96, 0.14, 1.96], [0, -0.13, 0], {bevel: 0.02})
        if (path) {
            // the track: a bent strip cutter, 0.8 m wide, from edge to edge along z (ends centred so tiles join)
            const g = rng(seed)
            const pts = [[0, -1.2], [0, -1.0], [0.18, -0.4], [0.22, 0.2], [0.05, 0.8], [0, 1.0], [0, 1.2]]
            const half = 0.4
            for (let i = 0; i < pts.length - 1; i++) {
                const [x0, z0] = pts[i], [x1, z1] = pts[i + 1]
                const nm = `${name}-cut${i}`
                await must(s, {op: 'primitive', type: 'cube', name: nm, width: 2 * half, height: 0.2, depth: Math.hypot(x1 - x0, z1 - z0) + 0.12,
                    position: [(x0 + x1) / 2, 0, (z0 + z1) / 2], rotation: [0, Math.atan2(x1 - x0, z1 - z0), 0]})
            }
            for (let i = 0; i < pts.length - 1; i++) await must(s, {op: 'boolean', object: `${name}-cap`, with: `${name}-cut${i}`})
            for (let i = 0; i < 4; i++) {
                const p = pts[2 + Math.floor(g() * 3)]
                await blob(s, `${name}-pebble${i}`, {at: [p[0] + g.range(-0.25, 0.25), -0.075, p[1] + g.range(-0.15, 0.15)], r: g.range(0.05, 0.08), scale: [1.2, 0.6, 1], sub: 1, amp: 0.2, seed: seed + i, floor: -0.08, floorSquash: 0.1})
            }
            await paint(s, `${name}-pebble*`, 'stone')
        }
        await paint(s, `${name}-cap`, 'grass')
        await paint(s, `${name}-body`, 'dirt')
    })
}
