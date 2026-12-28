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
    // At a fork all three beds have the same centre and width for ten metres.
    // Outside the neck their banks diverge, leaving pointed bars between arms.
    const fork = (k: number) => k === 0 || k === 4 ? split : split + 100
    const channel = (k: number, z: number) => {
        const from = fork(k), main = branch(2, z)
        return main + (branch(k, z) - main) * smooth(from + 10, from + 70, z)
    }
    const line = (from: number, to: number, x: (z: number) => number) => Array.from({length: 1 + (to - from) / 10}, (_, k) => from + k * 10).flatMap(z => [x(z), z])
    const rivers = [2, 0, 4, 1, 3].map(k => {
        const from = k === 2 ? -300 : fork(k)
        const arm = river(line(from, 270, z => channel(k, z)), [10, 10])
        return {...arm, tidal: true}
    })
    const pools = [0, 1, 2, 3].flatMap(k => [64, 138].map(row => {
        const z = row + r.range(-24, 24), left = channel(k, z), right = channel(k + 1, z)
        return {x: left + (right - left) * r.range(0.37, 0.63), z, long: r.range(10, 23), across: Math.min(r.range(7, 13), (right - left) * 0.21), lean: (k - 1.5) * 0.40}
    })).filter(p => p.across > 6)
    const bankDistance = (x: number, z: number) => Math.min(...[0, 1, 2, 3, 4].map(k => Math.abs(x - channel(k, z))))
    // Broken offshore bars are left by the breaking waves off each pair of mouths.
    const bars = mouths.slice(1).map(({x, reach}, k) => ({
        x: (x + mouths[k].x) / 2, z: 140 + Math.max(reach, mouths[k].reach), width: r.range(25, 46), lean: r.range(-0.4, 0.4),
    }))
    const starts: Made['starts'] = [[-172, -191], [218, -4], [162, -196], [-216, 2]]
    return landscape(like, {starts, rivers, wind: -Math.PI / 2,
        climate: (_x, z, warm, wet) => [0.51 + 0.24 * warm, Math.min(0.77, 0.47 + wet * 0.21 + 0.14 * smooth(-80, 120, z))],
        trees: (x, z) => 0.018 + 0.42 * smooth(75, -160, z) * smooth(14, 66, bankDistance(x, z)),
        habitat(x, z, kind, y) {
            if (kind === 'beach' || y < 0.26) return 'beach'
            const d = bankDistance(x, z)
            if (d < 9 + 3 * Math.sin(z / 16 + phase)) return 'beach'
            if (z < split || Math.abs(x - trunk(z)) > 54 + (z - split) * 0.72) return kind
            return d < 21 || y < 0.46 ? 'marsh' : 'meadow'
        },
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
                // The current keeps a cut through any bar across a mouth.
                return Math.min(bed, -1 + 2 * smooth(7, 20, bankDistance(x, z)))
            }
            let y = Math.min(0.27 + 0.52 * smooth(5, 33, bankDistance(x, z)), 0.34 * smooth(0, 18, shore) + 4 * smooth(22, 87, shore))
            for (const p of pools) {
                const along = z - p.z, side = x - p.x - along * p.lean + 0.013 * along * along
                y = Math.min(y, (side / p.across) ** 2 + (along / p.long) ** 2 - 0.94)
            }
            return y
        }})
}
