import {Rng} from '../../sim/rng.js'
import {landscape} from '../big.js'
import type {Made, MadeLike} from '../made.js'
import {smooth} from '../nature.js'

// Two glaciers cut troughs along either side of a divide. Where their heads
// met, a lower saddle survives between two rows of frost-shattered summits.
export function pass(like: MadeLike): Made {
    const r = new Rng(like.seed), phase = r.range(0, 6.28), saddle = r.range(-23, 23)
    const divide = (z: number) => 21 * Math.sin(z / 77 + phase) + 12 * Math.sin(z / 32 - phase)
    const way = (x: number) => saddle + 20 * Math.sin(x / 51 + phase) + 7 * Math.sin(x / 24 - phase)
    const trail = {wide: 4.5, at: Array.from({length: 97}, (_, i) => i * 4 - 192).flatMap(x => [x, way(x)])}
    const peaks = Array.from({length: 7}, (_, i) => {
        const z = (i - 3) * 94 + r.range(-21, 21)
        return {x: divide(z), z, high: r.range(41, 55), lean: r.range(-0.7, 0.7)}
    })
    const starts: Made['starts'] = [[-188, -158], [189, 168], [-187, 169], [190, -171]]
    return landscape(like, {starts, trail, wind: 0.18,
        climate(x, z, warm, wet) {
            // Firs on the sheltered slopes, bare rock above them and meadow below.
            const d = Math.abs(x - divide(z)), high = smooth(96, 47, d) * smooth(19, 43, Math.abs(z - way(x)))
            const open = Math.max(smooth(68, 142, d), smooth(28, 10, Math.abs(z - way(x))))
            return [(0.23 + 0.15 * warm + 0.17 * open) * (1 - high), 0.36 + wet * 0.21]
        },
        height(x, z) {
            const d = Math.abs(x - divide(z))
            const valley = 4 + 0.011 * (300 - Math.abs(z)) + 11 * smooth(232, 318, d)
            let ridge = 32 - 0.33 * d
            for (const peak of peaks) {
                const u = x - peak.x, v = z - peak.z + peak.lean * u
                ridge = Math.max(ridge, peak.high - Math.hypot(u * 0.48, v * 0.31))
            }
            // A broad bed under the path leaves room for the shoulders to erode.
            const track = 7.4 + 16.6 * smooth(183, 0, Math.abs(x)), away = Math.abs(z - way(x))
            const mountain = Math.max(valley, ridge, track - 0.08 * away)
            return track + (mountain - track) * Math.max(smooth(15, 56 + 0.25 * Math.abs(x), away), smooth(192, 226, Math.abs(x)))
        }})
}
