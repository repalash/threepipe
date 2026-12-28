import {Rng} from '../../sim/rng.js'
import {landscape} from '../big.js'
import type {Made, MadeLike} from '../made.js'
import {smooth} from '../nature.js'

// A retreating ice sheet scraped long hollows behind the hard ribs of a granite plain.
// The basins share a water table, so the existing water surface fills every tarn.
export function lakes(like: MadeLike): Made {
    const r = new Rng(like.seed), wind = r.range(0, Math.PI), c = Math.cos(wind), s = Math.sin(wind)
    const starts: Made['starts'] = [[-183, -151], [174, 163], [166, -174], [-165, 180]]
    const hollows: {x: number, z: number, length: number, width: number, swing: number, spur: number}[] = []
    for (let i = 0; i < 1800 && hollows.length < 23; i++) {
        const x = r.range(-231, 231), z = r.range(-231, 231), length = r.range(27, 51)
        if (Math.min(Math.abs(x), Math.abs(z)) > 125) continue
        if (starts.some(([a, b]) => Math.hypot(x - a, z - b) < 72 + length)) continue
        if (hollows.some(h => Math.hypot(h.x - x, h.z - z) < (h.length + length) * 0.86 + 15)) continue
        hollows.push({x, z, length, width: r.range(12, 27), swing: r.range(-0.65, 0.65), spur: r.range(-0.62, 0.62)})
    }
    const ribs = Array.from({length: 37}, () => ({
        x: r.range(-293, 293), z: r.range(-293, 293), length: r.range(27, 98), width: r.range(7, 24), peak: r.range(7, 19),
    }))
    return landscape(like, {starts, wind,
        climate: (_x, _z, warm, wet) => [Math.min(0.48, 0.18 + 0.37 * warm), 0.02 + 0.46 * wet],
        height(x, z) {
            let trough = 1, rib = 0
            for (const h of hollows) {
                const dx = x - h.x, dz = z - h.z
                if (Math.abs(dx) > 94 || Math.abs(dz) > 94) continue
                const u = (dx * c + dz * s) / h.length, v = (dz * c - dx * s) / h.width - h.swing * Math.sin(u * 2)
                trough = Math.min(trough, u * u + v * v * (1 + 0.35 * Math.tanh(u * 3)))
                // A second scoop opens a cove in the flank of the longer basin.
                trough = Math.min(trough, ((u - h.spur) * 2.1) ** 2 + ((v - h.swing) * 1.34) ** 2)
            }
            for (const h of ribs) {
                const dx = x - h.x, dz = z - h.z
                const along = (dx * c + dz * s) / h.length, across = (dz * c - dx * s) / h.width
                const crest = across + 0.38 * Math.sin(along * 5 + h.z)
                rib = Math.max(rib, h.peak * smooth(1, 0, along * along + crest * crest))
            }
            const away = Math.min(...starts.map(([a, b]) => Math.hypot(x - a, z - b)))
            const lowland = smooth(271, 225, Math.max(Math.abs(x), Math.abs(z))) * smooth(174, 130, Math.min(Math.abs(x), Math.abs(z)))
            return 3.8 - 10 * smooth(1, 0, trough) + rib * lowland * smooth(69, 96, away) * smooth(0.3, 0.98, trough)
        }})
}
