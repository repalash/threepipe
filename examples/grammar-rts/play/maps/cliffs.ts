import {Rng} from '../../sim/rng.js'
import {landscape} from '../big.js'
import type {Made, MadeLike} from '../made.js'
import {smooth} from '../nature.js'

// The sea has entered old valleys along joints in the rock. Headlands stand
// between them. Offshore stacks are pieces the surf has cut off from the cap.
export function cliffs(like: MadeLike): Made {
    const r = new Rng(like.seed), phase = r.range(0, 6.28)
    const rim = (x: number) => 146 + 28 * Math.sin(x / 69 + phase) + 16 * Math.sin(x / 22 - phase)
    const bays = [-273, -91, 0, 91, 273].map((x, i) => ({
        x, head: i === 2 ? r.range(-180, -115) : r.range(-45, 47), width: r.range(14, 22), lean: r.range(-0.10, 0.10),
    }))
    const stacks = [-215, -152, -53, 49, 154, 214].map(x => ({
        x, z: rim(x) + r.range(31, 79), width: r.range(10, 22), top: r.range(9, 23),
    }))
    const starts: Made['starts'] = [[-180, -182], [181, 0], [180, -182], [-181, 0]]
    return landscape(like, {starts, wind: -Math.PI / 2,
        climate: (_x, _z, warm, wet) => [0.43 + 0.22 * warm, 0.39 + wet * 0.31],
        height(x, z) {
            let inland = rim(x) - z
            for (const b of bays) {
                const up = Math.max(0, z - b.head)
                const side = x - b.x - b.lean * up - 8 * Math.sin(up / 29 + b.x + phase)
                const deep = Math.hypot(side, Math.min(0, z - b.head)) - b.width - 19 * smooth(52, 218, up)
                inland = Math.min(inland, deep)
            }
            const top = 19 + 4 * Math.sin(x / 80 + z / 65) + 3 * Math.cos(z / 41 + phase)
            let h = -8 + (top + 8) * smooth(-10, 14, inland)
            for (const stack of stacks) {
                const d = Math.hypot(x - stack.x + (z - stack.z) * 0.3, (z - stack.z) * 0.77)
                h = Math.max(h, -8 + stack.top * smooth(stack.width, 3, d))
            }
            return h
        }})
}
