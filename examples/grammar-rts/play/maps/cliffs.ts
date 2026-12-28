import {Rng} from '../../sim/rng.js'
import {landscape} from '../big.js'
import type {Made, MadeLike} from '../made.js'
import {smooth} from '../nature.js'

// The sea has entered old valleys along joints in the rock. Headlands stand
// between them. Offshore stacks are pieces the surf has cut off from the cap.
export function cliffs(like: MadeLike): Made {
    const r = new Rng(like.seed), phase = r.range(0, 6.28)
    const rim = (x: number) => 139 + 31 * Math.sin(x / 67 + phase) + 17 * Math.sin(x / 21 - phase) + 6 * Math.cos(x / 8)
    const bays = [-264, -82, 0, 98, 262].map((x, i) => ({
        x, head: i === 2 ? r.range(-182, -122) : r.range(21, 58), width: r.range(14, 24), lean: r.range(-0.16, 0.16),
    }))
    // A drowned tributary halfway up the long inlet. Its slope follows the
    // same fracture as the rows of stacks at the end of the headlands.
    const joint = r.range(0.54, 0.81), branch = r.range(-135, -99)
    const centre = (b: typeof bays[number], up: number) => {
        const turn = up / 31 + b.x + phase
        return b.x + b.lean * up + 10 * Math.sin(turn) + 4 * Math.sin(turn * 2.7)
    }
    const mouth = centre(bays[2], Math.max(0, branch - bays[2].head))
    const stacks = [-203, -43, 171].flatMap(x => {
        const z = rim(x) + r.range(18, 32)
        return Array.from({length: 2 + r.int(3)}, (_, i) => ({
            x: x + joint * i * 13 + r.range(-6, 6), z: z + i * 15, width: r.range(11, 22) - i * 2, top: r.range(17, 28) - i * 4,
        }))
    })
    const starts: Made['starts'] = [[-178, -207], [183, -51], [180, -214], [-179, -39]]
    return landscape(like, {starts, snowLine: 0, wind: -Math.PI / 2,
        climate: (_x, z, warm, wet) => [0.43 + 0.22 * warm, 0.37 + wet * 0.29 + 0.13 * smooth(0, -175, z)],
        height(x, z) {
            let inland = rim(x) - z
            for (const b of bays) {
                const up = Math.max(0, z - b.head), turn = up / 31 + b.x + phase
                const side = x - centre(b, up)
                const wide = b.width * (0.55 + 0.49 * smooth(0, 48, up)) + 11 * smooth(55, 189, up) + 4 * Math.cos(turn * 2)
                inland = Math.min(inland, Math.hypot(side, Math.min(0, z - b.head)) - wide)
            }
            const along = Math.min(0, Math.max(branch - z, -114))
            const tributary = Math.hypot(x - mouth * smooth(-84, 0, along) + joint * along - 5 * Math.sin(along / 14), z + along - branch)
            inland = Math.min(inland, tributary - 15 - 7 * Math.sin(along / 18))
            const top = 20 + 4 * Math.sin(x / 80 + z / 65) + 3 * Math.cos(z / 41 + phase)
            // A low wave-cut platform below the vertical face.
            let h = -8 + 8 * smooth(-19, 0, inland) + top * smooth(0, 13, inland)
            for (const stack of stacks) {
                const d = Math.hypot(x - stack.x - (z - stack.z) * joint, (z - stack.z) * 0.83)
                h = Math.max(h, -8 + stack.top * smooth(stack.width, 3, d))
            }
            return h
        }})
}
