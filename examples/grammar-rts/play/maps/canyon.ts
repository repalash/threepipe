import {Rng} from '../../sim/rng.js'
import {landscape, river} from '../big.js'
import type {Made, MadeLike} from '../made.js'
import {smooth} from '../nature.js'

// A river incises a sandstone shelf. Outside bends eat into the wall, and the
// side washes leave flat-topped remnants of the same beds on both sides.
export function canyon(like: MadeLike): Made {
    const r = new Rng(like.seed), phase = r.range(0, 6.28), swing = r.range(31, 44)
    const bed = (z: number) => swing * Math.sin(z / 77 + phase) + 11 * Math.sin(z / 33 - phase)
    const at = Array.from({length: 61}, (_, k) => k * 10 - 300).flatMap(z => [bed(z), z])
    const starts: Made['starts'] = [[-1, -162], [1, 162], [1, -162], [-1, 162]].map(([side, z]) => [Math.round(bed(z)) + side * 108, z])
    const tables = [-1, 1].flatMap(side => Array.from({length: 7}, (_, k) => {
        const z = k * 94 - 282 + r.range(-13, 13)
        return {x: side * r.range(183, 268), z, width: r.range(36, 72), depth: r.range(32, 54), top: r.range(12, 16)}
    }))
    const bank = (x: number, z: number) => Math.abs(x - bed(z))
    return landscape(like, {starts, rivers: [river(at, [7, 11])],
        climate(x, z, warm, wet) {
            const floodplain = smooth(84, 22, bank(x, z))
            return [0.69 + 0.24 * warm, 0.035 + 0.10 * wet + 0.63 * floodplain]
        },
        height(x, z) {
            const floor = 1.4 + (300 - z) * 0.007, d = bank(x, z)
            const wall = 180 + 38 * Math.sin(z / 48 + Math.sign(x - bed(z)) * phase)
            const wash = Math.abs(Math.sin(z / 57 + d / 83 + phase))
            let shelf = 14 * smooth(wall, wall + 21, d) * smooth(0.09, 0.57, wash)
            for (const t of tables) {
                const u = (x - t.x + 0.27 * (z - t.z)) / t.width, v = (z - t.z) / t.depth
                shelf = Math.max(shelf, t.top * smooth(1.3, 0.69, u ** 4 + v ** 4))
            }
            const room = Math.min(...starts.map(([a, b]) => Math.hypot(x - a, z - b)))
            return floor + smooth(69, 110, room) * (shelf + 2 * smooth(59, 110, d))
        }})
}
