// After npm run build-examples: npm run gablecrown:map -- islands 7 map.png
// A survey of the generated land, without a browser. North is -z. Gold rings mark the starts.
import sharp from 'sharp'
import {performance} from 'node:perf_hooks'
import {made, sizeOf} from '../play/made.js'
import {MAPS} from '../play/maps/index.js'
import {Ground} from '../sim/map.js'

const [id, number = '7', file = 'map.png'] = process.argv.slice(2)
const map = MAPS.find(m => m.id === id)
if (!map) throw new Error('Choose ' + MAPS.map(m => m.id).join(', '))
const size = sizeOf(map.kind, 256), seed = Number(number), start = performance.now()
const {height, big, starts, given} = made({kind: map.kind, size, towns: 4, seed})
console.log(map.name, seed, Math.round(performance.now() - start), 'ms', given.length, 'resources', starts)
const colours = {beach: 0xffe2a8, meadow: 0x98ca74, wood: 0x479967, taiga: 0x348376, alpine: 0xb9b9cb, desert: 0xf7c585, steppe: 0xc4cc74, marsh: 0x6abaa0}
const side = size * 2, data = Buffer.alloc(side * side * 3)
for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const x = (i - size) / 2, z = (j - size) / 2, h = height(x, z), g = big?.ground(x, z)
    const slope = height(x + 1, z) - height(x - 1, z) + height(x, z + 1) - height(x, z - 1)
    let tint = colours[big?.kind(x, z)] ?? colours.meadow
    let light = 0.96 + 0.22 * Math.tanh(slope) + Math.min(0.12, h / 240)
    if (g === Ground.Ford) { tint = 0xa5e7da; light = 1 }
    else if (g === Ground.Water || h < 0) { tint = 0x48afc9; light = 1 + Math.max(-0.47, h / 15) }
    else if (big?.snowLine !== 0 && h > (big?.snowLine ?? 31) - 1) tint = 0xf4faff
    else if (big?.cover(x, z) === 1) tint = colours.alpine
    for (let c = 0; c < 3; c++) data[(j * side + i) * 3 + c] = Math.min(255, (tint >> (2 - c) * 8 & 255) * light)
}
const path = big?.trail ? `<polyline fill="none" stroke="#ffdf99" stroke-width="${big.trail.wide * 2}" points="${big.trail.at.map(v => size + v * 2).join(' ')}"/>` : ''
const rings = starts.map(([x, z]) => `<circle cx="${size + x * 2}" cy="${size + z * 2}" r="12" fill="#254956" stroke="#ffdf72" stroke-width="5"/>`).join('')
await sharp(data, {raw: {width: side, height: side, channels: 3}})
    .composite([{input: Buffer.from(`<svg width="${side}" height="${side}">${path}${rings}</svg>`)}]).png().toFile(file)
