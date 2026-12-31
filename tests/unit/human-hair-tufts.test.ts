import {describe, expect, it} from 'vitest'
import {createHairGeometry, gatherTufts, type HairStrands} from '@threepipe/plugin-human'

/** Strands of 10 mm that stand on a square of 40 mm, each leaning its own way */
function lawn(n = 4000): HairStrands {
    const points = new Float32Array(12 * n)
    let seed = 1
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
    for (let i = 0; i < n; i++) {
        const x = 0.04 * random(), z = 0.04 * random(), a = 0.3 * (random() - 0.5), b = 0.3 * (random() - 0.5)
        for (let j = 0; j < 4; j++) points.set([x + a * 0.01 * j / 3, 0.01 * j / 3, z + b * 0.01 * j / 3], 12 * i + 3 * j)
    }
    return {points, counts: new Uint8Array(n).fill(4), radius: new Float32Array(n).fill(4e-5)}
}
/** Mean distance from each of some strands to the nearest other one, at a point along them */
function nearest({points: p, counts}: HairStrands, at: number) {
    let sum = 0
    for (let i = 0; i < 200; i++) {
        let best = Infinity
        for (let k = 0; k < counts.length; k++) {
            if (k !== i) best = Math.min(best, Math.hypot(p[12 * i + 3 * at] - p[12 * k + 3 * at], p[12 * i + 3 * at + 1] - p[12 * k + 3 * at + 1], p[12 * i + 3 * at + 2] - p[12 * k + 3 * at + 2]))
        }
        sum += best / 200
    }
    return sum
}
const tuftOf = (strands: HairStrands) => {
    const {strands: data, order, count} = createHairGeometry(strands).userData.__hair, out = new Uint8Array(count)
    for (let i = 0; i < count; i++) out[order[i]] = Math.floor(data.image.data[4 * i + 3])
    return out
}

describe('tufts of hair', () => {
    it('gathers only neighbours, also around the origin', () => {
        const hair = lawn(), {points: p} = hair
        for (let i = 0; i < p.length; i += 3) {
            p[i] -= 0.02
            p[i + 2] -= 0.02
        }
        gatherTufts(hair, 0.8)
        let most = 0
        for (let i = 0; i < p.length; i += 12) most = Math.max(most, Math.hypot(p[i + 9] - p[i], p[i + 11] - p[i + 2]))
        // cells on opposite sides had the same number once, and hair leaned across all of the lawn
        expect(most).toBeLessThan(0.005)
    })

    it('brings the tips together and leaves the roots', () => {
        const before = lawn(), after = lawn()
        gatherTufts(after, 0.8)
        for (let i = 0; i < before.counts.length; i += 37) expect([...after.points.subarray(12 * i, 12 * i + 3)]).toEqual([...before.points.subarray(12 * i, 12 * i + 3)])
        expect(nearest(after, 3)).toBeLessThan(0.5 * nearest(before, 3))
        expect(after.points.every(Number.isFinite)).toBe(true)
    })
    it('leaves out strands that get nothing', () => {
        const before = lawn(), after = lawn()
        gatherTufts(after, i => i % 2 ? 0.8 : 0)
        for (let i = 0; i < before.counts.length; i += 74) expect([...after.points.subarray(12 * i, 12 * i + 12)]).toEqual([...before.points.subarray(12 * i, 12 * i + 12)])
    })
    it('stay after the strands were gathered, and grow with the unit of the hair', () => {
        const metres = lawn(), gathered = lawn()
        const tufts = tuftOf(metres)
        expect(new Set([...tufts].map(v => v >> 4)).size).toBeGreaterThan(8)
        gatherTufts(gathered, 0.6)
        const same = tuftOf(gathered).reduce((n, v, i) => n + (v === tufts[i] ? 1 : 0), 0)
        expect(same / tufts.length).toBeGreaterThan(0.95)
        // twice the size: the cells grow with it
        const twice = lawn()
        twice.points.forEach((v, i) => twice.points[i] = 2 * v)
        twice.radius = Float32Array.from(twice.radius, v => 2 * v)
        const other = tuftOf(twice)
        const edges = (t: Uint8Array) => t.reduce((n, v) => n + (v & 15), 0) / t.length
        expect(Math.abs(edges(other) - edges(tufts))).toBeLessThan(1)
    })
})
