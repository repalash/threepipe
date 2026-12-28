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
    const starts: Made['starts'] = [[-1, -145], [1, 139], [1, -191], [-1, 185]].map(([side, z]) => [Math.round(bed(z)) + side * 108, z])
    const floor = (z: number) => 1.4 + (300 - z) * 0.007
    const bank = (x: number, z: number) => Math.abs(x - bed(z))
    const room = (x: number, z: number) => starts.reduce((d, [a, b]) => Math.min(d, Math.hypot(x - a, z - b)), Infinity)
    // The harder beds stand in three steps. A tongue of scree runs out below them.
    const ledges = (d: number) => 2 * smooth(-9, 1, d) + 6 * smooth(0, 5, d) + 7 * smooth(8, 13, d) + 7 * smooth(16, 21, d)
    const tables = [-1, 1].flatMap(side => Array.from({length: 2}, (_, k) => ({
        x: side * r.range(195, 265), z: k * 274 - 142 + r.range(-122, 122), width: r.range(29, 46), depth: r.range(33, 53),
    })))
    return landscape(like, {starts, rivers: [river(at, [7, 11])], snowLine: 0, scrub: true,
        climate(x, z, warm, wet) {
            const green = Math.max(smooth(60, 17, bank(x, z)), smooth(78, 40, room(x, z)))
            return [0.69 + 0.24 * warm, 0.04 + 0.09 * wet + 0.62 * green]
        },
        habitat(x, z, kind, y) {
            if (y > floor(z) + 2) return 'alpine'
            if (kind === 'desert' && (room(x, z) < 76 || bank(x, z) < 51)) return 'steppe'
            return kind
        },
        trees: (x, z) => 0.14 + 0.27 * smooth(39, 78, bank(x, z)),
        height(x, z) {
            const d = bank(x, z), side = Math.sign(x - bed(z))
            // The current undercuts the outside bend and leaves a broad slip-off slope opposite.
            const bend = side * Math.sin(z / 77 + phase)
            const foot = 99 - 40 * bend + 11 * Math.sin(z / 23 + side * phase)
            const wash = Math.abs(Math.sin(z / 61 + d / 94 + phase))
            // Tributaries widen the floor at the towns. The rim recedes with it.
            const back = starts.reduce((edge, [a, b]) => Math.max(edge, side * (a - bed(z)) + 133 - Math.abs(z - b) * 0.89), foot + 70 + 16 * Math.cos(z / 25 + phase))
            let inside = Math.min(d - foot, back - d, 82 * wash - 9)
            for (const t of tables) {
                const u = (x - t.x + 0.27 * (z - t.z)) / t.width, v = (z - t.z) / t.depth
                inside = Math.max(inside, Math.min(t.width, t.depth) * (1 - (u ** 4 + v ** 4) ** 0.25))
            }
            return floor(z) + ledges(Math.min(inside, room(x, z) - 82 + 6 * Math.sin(x / 18 + z / 16), d - 51))
        }})
}
