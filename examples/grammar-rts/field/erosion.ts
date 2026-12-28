import {random} from '../looklab/random.js'

// Water at work on a land: drops fall, run down, take earth along where they are quick and leave it where they are slow.
// What comes of it is what one knows of mountains: gullies that join, ribs between them, fans of rubble at their feet.
//
// Ported from Sebastian Lague's Hydraulic-Erosion (https://github.com/SebLague/Hydraulic-Erosion, Erosion.cs), after
// Hans Theobald Beyer's "Implementation of a method for hydraulic erosion". MIT License, Copyright (c) 2019 Sebastian Lague.
// Other than there: a drop gains speed going down (the sign of its height's change was the wrong way round), what it takes
// and leaves is also counted, and `hard` says how much a place withstands.

/*
 MIT License

 Copyright (c) 2019 Sebastian Lague

 Permission is hereby granted, free of charge, to any person obtaining a copy
 of this software and associated documentation files (the "Software"), to deal
 in the Software without restriction, including without limitation the rights
 to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 copies of the Software, and to permit persons to whom the Software is
 furnished to do so, subject to the following conditions:

 The above copyright notice and this permission notice shall be included in all
 copies or substantial portions of the Software.

 THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 SOFTWARE.
 */

export interface ErosionLike {drops: number, radius: number, inertia: number, capacity: number, least: number, erode: number, deposit: number, evaporate: number, gravity: number, life: number}
export const EROSION: ErosionLike = {drops: 60000, radius: 3, inertia: 0.05, capacity: 4, least: 0.01, erode: 0.3, deposit: 0.3, evaporate: 0.01, gravity: 4, life: 40}

/** `map`: n × n heights, about 0..1 high; changed in place. What was left (over 0) and taken (under 0) at each place */
export function erode(map: Float32Array, n: number, like: Partial<ErosionLike> = {}, seed = 1, hard?: (k: number) => number, /** only drops that fall there */ falls?: (k: number) => boolean): Float32Array {
    const e = {...EROSION, ...like}, r = random(seed), moved = new Float32Array(n * n), at: [dx: number, dy: number, w: number][] = []
    for (let y = -e.radius; y <= e.radius; y++) for (let x = -e.radius; x <= e.radius; x++) if (x * x + y * y < e.radius * e.radius) at.push([x, y, 1 - Math.sqrt(x * x + y * y) / e.radius])
    const put = (k: number, by: number) => { map[k] += by; moved[k] += by }
    for (let drop = 0; drop < e.drops; drop++) {
        let px = r() * (n - 1.001), py = r() * (n - 1.001), dx = 0, dy = 0, speed = 1, water = 1, load = 0
        if (falls && !falls(Math.floor(py) * n + Math.floor(px))) continue
        for (let life = 0; life < e.life; life++) {
            const i = Math.floor(px), j = Math.floor(py), k = j * n + i, u = px - i, v = py - j
            const a = map[k], b = map[k + 1], c = map[k + n], d = map[k + n + 1], height = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v
            dx = dx * e.inertia - ((b - a) * (1 - v) + (d - c) * v) * (1 - e.inertia)
            dy = dy * e.inertia - ((c - a) * (1 - u) + (d - b) * u) * (1 - e.inertia)
            const l = Math.hypot(dx, dy)
            if (l === 0) break
            dx /= l
            dy /= l
            px += dx
            py += dy
            if (px < 0 || px >= n - 1 || py < 0 || py >= n - 1) break
            const i2 = Math.floor(px), j2 = Math.floor(py), k2 = j2 * n + i2, s = px - i2, t = py - j2
            const by = (map[k2] * (1 - s) + map[k2 + 1] * s) * (1 - t) + (map[k2 + n] * (1 - s) + map[k2 + n + 1] * s) * t - height
            const can = Math.max(-by * speed * water * e.capacity, e.least)
            if (load > can || by > 0) {
                // too much for it, or a hollow to fill before it can go on
                const leaves = by > 0 ? Math.min(by, load) : (load - can) * e.deposit
                load -= leaves
                put(k, leaves * (1 - u) * (1 - v))
                put(k + 1, leaves * u * (1 - v))
                put(k + n, leaves * (1 - u) * v)
                put(k + n + 1, leaves * u * v)
            } else {
                const takes = Math.min((can - load) * e.erode, -by) * (hard ? 1 - hard(k) : 1)
                let sum = 0
                for (const [x, y, w] of at) if (i + x >= 0 && i + x < n && j + y >= 0 && j + y < n) sum += w
                for (const [x, y, w] of at) if (i + x >= 0 && i + x < n && j + y >= 0 && j + y < n) { const q = (j + y) * n + i + x, out = Math.min(Math.max(0, map[q]), takes * w / sum); put(q, -out); load += out }
            }
            speed = Math.sqrt(Math.max(0, speed * speed - by * e.gravity))
            water *= 1 - e.evaporate
        }
    }
    return moved
}
