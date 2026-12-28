import {Rng} from '../../sim/rng.js'
import {landscape, river} from '../big.js'
import type {Made, MadeLike} from '../made.js'
import {smooth} from '../nature.js'

// A retreating ice sheet scraped long hollows behind the hard ribs of a granite plain.
// Two higher pools spill into the long basin. Hard rock survives as an islet.
export function lakes(like: MadeLike): Made {
    const r = new Rng(like.seed), wind = r.range(0, Math.PI), c = Math.cos(wind), s = Math.sin(wind)
    const starts: Made['starts'] = [[-183, -151], [174, 163], [166, -174], [-165, 180]]
    // Coordinates along and across the direction of the ice. The feeder pools
    // are the broad heads of short rivers, so their beds, reeds and fords agree.
    const point = (u: number, v: number) => [u * c - v * s, u * s + v * c]
    const rivers = [-1, 1].map(side => {
        const head = r.range(124, 142), turn = r.range(-1, 1)
        const at = Array.from({length: 13}, (_, i) => {
            const u = side * (head + (47 - head) * i / 12)
            return point(u, side * (8 + 8 * Math.sin(i / 2.4 + turn)))
        }).flat()
        const stream = river(at, [15, 3.6])
        stream.fords = [stream.long * 0.55]
        return stream
    })
    const hollows: {u: number, v: number, length: number, width: number, swing: number, spur: number}[] = []
    for (let i = 0; i < 2500 && hollows.length < 26; i++) {
        const x = r.range(-246, 246), z = r.range(-246, 246)
        const u = x * c + z * s, v = z * c - x * s
        const length = i < 400 && hollows.length < 2 ? r.range(53, 72) : r.range(14, 39)
        const width = length > 50 ? r.range(17, 26) : r.range(8, 16)
        if (Math.max(Math.abs(x), Math.abs(z)) + length > 284) continue
        if (Math.min(Math.abs(x), Math.abs(z)) > 125) continue
        if (starts.some(([a, b]) => Math.hypot(x - a, z - b) < 75 + length)) continue
        if (Math.abs(v) < 48 + width && Math.abs(u) < 150 + length) continue
        if (hollows.some(h => Math.hypot((h.u - u) / (h.length + length + 12), (h.v - v) / (h.width + width + 18)) < 1)) continue
        hollows.push({u, v, length, width, swing: r.range(-0.76, 0.76), spur: r.range(-0.62, 0.62)})
    }
    const ribs = Array.from({length: 37}, () => ({
        x: r.range(-293, 293), z: r.range(-293, 293), length: r.range(27, 98), width: r.range(7, 24), peak: r.range(7, 19),
    }))
    return landscape(like, {starts, wind, rivers, rockyShore: true,
        climate: (_x, _z, warm, wet) => [Math.min(0.48, 0.18 + 0.37 * warm), 0.02 + 0.46 * wet],
        height(x, z) {
            const a = x * c + z * s, b = z * c - x * s
            const bend = b - 11 * Math.sin(a / 29)
            let trough = Math.min(1, (a / 96) ** 2 + (bend / 37) ** 2,
                ((a + 18 - 0.6 * b) / 24) ** 2 + ((b - 26) / 53) ** 2)
            let rib = 0
            for (const h of hollows) {
                const u = (a - h.u) / h.length
                if (Math.abs(u) > 1.4) continue
                const v = (b - h.v) / h.width - h.swing * Math.sin(u * 2)
                trough = Math.min(trough, u * u + v * v * (1 + 0.35 * Math.tanh(u * 3)))
                if (h.length > 45) trough = Math.min(trough, ((u - h.spur + v * 0.22) * 2.1) ** 2 + ((v - 1.1) * 1.15) ** 2)
            }
            for (const h of ribs) {
                const dx = x - h.x, dz = z - h.z
                const along = (dx * c + dz * s) / h.length, across = (dz * c - dx * s) / h.width
                const crest = across + 0.38 * Math.sin(along * 5 + h.z)
                rib = Math.max(rib, h.peak * smooth(1, 0, along * along + crest * crest))
            }
            const away = Math.min(...starts.map(([tx, tz]) => Math.hypot(x - tx, z - tz)))
            const lowland = smooth(271, 225, Math.max(Math.abs(x), Math.abs(z))) * smooth(174, 130, Math.min(Math.abs(x), Math.abs(z)))
            const islet = 8.8 * smooth(1, 0, ((a - 9) / 23) ** 2 + ((bend + 3) / 14) ** 2)
            const bank = smooth(0.28, 0.97, trough) * Math.max(smooth(24, 40, Math.abs(b)), smooth(150, 171, Math.abs(a)))
            return 3.8 - 10 * smooth(1, 0, trough) * smooth(70, 82, away) + islet + rib * lowland * smooth(69, 96, away) * bank
        }})
}
