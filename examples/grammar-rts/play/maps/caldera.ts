import {Rng} from '../../sim/rng.js'
import {landscape} from '../big.js'
import type {Made, MadeLike} from '../made.js'
import {smooth} from '../nature.js'

// Part of a volcano slid into the sea. Water entered through the scar and
// flooded the old crater. A later eruption left a young cone in the lagoon.
export function caldera(like: MadeLike): Made {
    const r = new Rng(like.seed), phase = r.range(0, 6.28), tilt = r.range(-0.18, 0.18)
    const cone = [r.range(-28, 23), r.range(-29, 9)]
    const gullies = Array.from({length: 17}, (_, i) => ({
        angle: (i + r.next()) * 2 * Math.PI / 17, width: r.range(0.05, 0.16), depth: r.range(0.29, 0.93),
    }))
    // Debris from the collapse forms a broken fan across the entrance.
    const blocks = Array.from({length: 8}, (_, i) => {
        const z = r.range(146, 252)
        return {x: z * tilt + (i % 2 ? 1 : -1) * r.range(17, 69), z, width: r.range(8, 21), high: r.range(7, 16)}
    })
    const starts: Made['starts'] = [[-189, -182], [192, 179], [182, -189], [-187, 191]]
    return landscape(like, {starts, snowLine: 0, wind: phase,
        climate(x, z, warm, wet) {
            const windward = smooth(-96, 112, x * Math.cos(phase) + z * Math.sin(phase))
            return [0.47 + 0.25 * warm, 0.385 + wet * 0.18 + windward * 0.14]
        },
        height(x, z) {
            const a = Math.atan2(z, x), d = Math.hypot(x, z * 1.09)
            const rim = 113 + 12 * Math.sin(3 * a + phase) + 7 * Math.cos(5 * a - phase)
            // Water cuts furrows down the long outer slope, leaving a steep inner scarp.
            let cut = 0
            for (const g of gullies) {
                const chord = 2 * Math.abs(Math.sin((a - g.angle) / 2))
                cut = Math.max(cut, g.depth * smooth(g.width, 0, chord))
            }
            const scar = Math.abs(x - z * tilt - 13 * Math.sin(z / 39 + phase))
            const gap = smooth(26, 92, z) * smooth(0.38 * z + 26, 0.21 * z, scar)
            const peak = 19 + 4 * Math.cos(2 * a + phase)
            const coneSide = smooth(rim + 86, rim, d) * (1 - cut * smooth(rim - 18, rim + 38, d))
            const lip = smooth(rim - 26, rim + 3, d - cut * 9)
            const shore = smooth(rim - 58, rim - 17, d)
            const apron = 7 * smooth(294, 132, d) * smooth(136, 186, d) * (1 - cut)
            const land = -7 + 10 * shore + peak * coneSide * lip + apron
            const basin = land + (-6 - land) * gap
            const vent = Math.hypot(x - cone[0] + 0.35 * (z - cone[1]), (z - cone[1]) * 1.2)
            let h = Math.max(basin, 16 - 0.64 * vent - 10 * smooth(13, 1, vent))
            for (const b of blocks) {
                const dz = z - b.z, radius = Math.hypot(x - b.x - tilt * dz, dz * 0.72)
                h = Math.max(h, -6 + b.high * smooth(b.width, 1, radius))
            }
            const away = starts.reduce((far, [tx, tz]) => Math.min(far, Math.hypot(x - tx, z - tz)), Infinity)
            return 3 + (h - 3) * smooth(68, 108, away)
        }})
}
