import {Rng} from '../../sim/rng.js'
import {landscape} from '../big.js'
import type {Made, MadeLike} from '../made.js'
import {smooth} from '../nature.js'

// A drowned rim. The exposed shoulders are rock, the sheltered ones trail off in spits.
// In the gaps, two opposing spits meet under a handspan of water.
export function islands(like: MadeLike): Made {
    const r = new Rng(like.seed), turn = r.range(0, 2 * Math.PI)
    const rim = (a: number) => 183 + 13 * Math.sin(2 * a + turn) + 8 * Math.cos(3 * a - turn)
    const isles = Array.from({length: 4}, (_, i) => {
        const a = turn + i * Math.PI / 2 + r.range(-0.09, 0.09)
        return {a, radius: r.range(82, 96), tail: r.range(16, 64), peak: r.range(13, 26), bend: r.range(-0.38, 0.38), fingers: Array.from({length: 5}, (_finger, k) => [k * 31 - 81 + r.range(-9, 9), r.range(59, 97), r.range(16, 32)])}
    })
    const starts = [0, 2, 1, 3].map(i => {
        const {a} = isles[i]
        return [Math.round(rim(a) * Math.cos(a)), Math.round(rim(a) * Math.sin(a))] as [number, number]
    })
    return landscape(like, {starts, wind: turn, height(x, z) {
        const angle = Math.atan2(z, x), distance = Math.hypot(x, z), across = distance - rim(angle)
        const width = 17 + 7 * Math.sin(7 * angle - turn) + 3 * Math.cos(11 * angle)
        const bar = Math.abs(across + 22 + 21 * Math.sin(5 * angle + turn) + 7 * Math.cos(9 * angle))
        let y = -0.10 - 0.16 * smooth(0, width, bar) - 8 * smooth(width, width + 62, bar)
        for (const {a, radius, tail, peak, bend, fingers} of isles) {
            const t = angle - a, along = Math.atan2(Math.sin(t), Math.cos(t)) * 183
            if (Math.abs(along) > 202) continue
            const d = Math.hypot(x - rim(a) * Math.cos(a), z - rim(a) * Math.sin(a))
            const spit = Math.hypot((along - tail) * 0.81, across + 20 + bend * along)
            const shore = Math.max(radius - d, 63 - spit, 50 - Math.hypot(along + 60, across - 28))
            // A broken scarp faces the open sea. Rain cuts it into ledges in the shared erosion pass.
            let head = 0
            for (const [u, v, w] of fingers) {
                const ridge = Math.hypot(along - u - bend * (across - v), (across - v) * 0.72)
                head += peak * smooth(w + 9, 0, ridge) * w / 32
            }
            const shelf = 286 + 7 * Math.sin(8 * angle + turn) - distance
            const rock = head * smooth(0, 23, shelf) * smooth(69, 88, d) * smooth(118, 86, Math.abs(along))
            const edge = Math.min(shore, 117 - Math.abs(along), 2 * shelf)
            y = Math.max(y, Math.min(4, edge * 0.105) + rock)
        }
        return y
    }})
}
