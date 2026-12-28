import {Rng} from '../../sim/rng.js'
import {landscape, river} from '../big.js'
import type {Made, MadeLike} from '../made.js'
import {smooth} from '../nature.js'

// A river loses its fall, leaves its load and splits. Each mouth builds its own
// tongue of sand out into the bay. The lowest parts between the tongues flood.
export function delta(like: MadeLike): Made {
    const r = new Rng(like.seed), phase = r.range(0, 6.28), split = r.int(5) * 10 - 120
    const trunk = (z: number) => 17 * Math.sin(z / 63 + phase) + 9 * Math.sin(z / 31 - phase)
    const mouths = [-2, -1, 0, 1, 2].map(k => ({
        x: k * 99 + r.range(-19, 19), reach: r.range(90, 142), spread: r.range(47, 68),
    }))
    const branch = (k: number, z: number) => {
        const t = Math.max(0, (z - split) / (238 - split))
        return trunk(z) * (1 - t) + mouths[k].x * t + Math.sin(t * 10 + k) * 18 * Math.sin(Math.PI * t)
    }
    const line = (from: number, to: number, x: (z: number) => number) => Array.from({length: 1 + (to - from) / 10}, (_, k) => from + k * 10).flatMap(z => [x(z), z])
    const rivers = [river(line(-300, 270, z => branch(2, z)), [9, 12])]
    for (const k of [0, 4, 1, 3]) {
        const outer = k === 0 || k === 4, from = outer ? split : split + 90
        const at = line(from, 270, z => branch(2, z) + (branch(k, z) - branch(2, z)) * smooth(from - 20, from + 80, z))
        at[0] = branch(2, from)
        rivers.push(river(at, outer ? [5, 9] : [4, 7]))
    }
    // Broken offshore bars are left by the breaking waves off each pair of mouths.
    const bars = mouths.slice(1).map(({x, reach}, k) => ({
        x: (x + mouths[k].x) / 2, z: 140 + Math.max(reach, mouths[k].reach), width: r.range(25, 46), lean: r.range(-0.4, 0.4),
    }))
    const starts: Made['starts'] = [[-172, -191], [218, -4], [162, -196], [-216, 2]]
    return landscape(like, {starts, rivers, wind: -Math.PI / 2,
        climate: (_x, z, warm, wet) => [0.51 + 0.24 * warm, Math.min(0.77, 0.47 + wet * 0.21 + 0.14 * smooth(-80, 120, z))],
        height(x, z) {
            let bank = 104 + 14 * Math.sin(x / 36 + phase)
            for (const {x: mouth, reach, spread} of mouths) {
                const d = (x - mouth - 12 * Math.sin(z / 23 + phase)) / spread
                bank = Math.max(bank, 105 + reach * Math.exp(-d * d))
            }
            const shore = bank - z
            if (shore < 0) {
                let bed = -7 * smooth(0, 64, -shore)
                for (const bar of bars) {
                    const u = (x - bar.x) / bar.width
                    const across = z - bar.z - u * bar.lean * bar.width + 9 * u * u
                    bed = Math.max(bed, 0.95 - 1.3 * u * u - 0.004 * across * across)
                }
                return bed
            }
            return Math.min(0.7 + (260 - z) * 0.011, 0.34 * smooth(0, 18, shore) + 4 * smooth(22, 87, shore))
        }})
}
