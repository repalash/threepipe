import {describe, expect, it} from 'vitest'
import {LANDS, nature} from '../../../examples/grammar-rts/play/nature.js'

const like = {size: 600, step: 4, high: 46}
describe('gablecrown: a land that comes about', () => {
    const m = nature({seed: 7, ...like}), share = (k: string) => m.kind.reduce((s, v) => s + (LANDS[v] === k ? 1 : 0), 0) / m.kind.length
    it('is the same each time, another with another seed', () => {
        expect([...nature({seed: 7, ...like}).kind]).toEqual([...m.kind])
        expect([...nature({seed: 8, ...like}).kind]).not.toEqual([...m.kind])
        expect(m.height.every(Number.isFinite)).toBe(true)
        expect(Math.max(...m.height)).toBeGreaterThan(30)
    })
    it('has every great land in it, whichever seed', () => {
        for (const seed of [1, 2, 3, 11, 42]) {
            const o = nature({seed, ...like}), of = (k: string) => o.kind.reduce((s, v) => s + (LANDS[v] === k ? 1 : 0), 0) / o.kind.length
            for (const k of ['sea', 'meadow', 'wood', 'taiga', 'desert', 'alpine']) expect(of(k), `${k} of ${seed}`).toBeGreaterThan(0.03)
        }
        expect(share('sea')).toBeLessThan(0.35)
    })
    it('its rivers gather towards the sea, and it is drier behind the range and colder high up', () => {
        const {n} = m, most = m.flow.reduce((b, v, k) => m.height[k] > 0 && v > m.flow[b] ? k : b, 0)
        expect(m.height[most]).toBeLessThan(6)
        const mean = (f: (k: number) => boolean, of: Float32Array) => { let s = 0, c = 0; for (let k = 0; k < n * n; k++) if (f(k)) { s += of[k]; c++ } return s / c }
        expect(mean(k => LANDS[m.kind[k]] === 'desert', m.wet)).toBeLessThan(mean(k => LANDS[m.kind[k]] === 'wood', m.wet))
        expect(mean(k => m.height[k] > 28, m.warm)).toBeLessThan(mean(k => m.height[k] > 0 && m.height[k] < 6, m.warm))
    })
})
