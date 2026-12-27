/** Ponds (examples/grammar-rts/field/water.ts): an outline, and the ground lowered inside it. */
import {describe, expect, test} from 'vitest'
import {pond, PONDS} from '../../../examples/grammar-rts/field/water.js'

const like = {across: 12, depth: 1.5, shore: 2, under: 0.4, sand: 0.5}
describe('a pond', () => {
    test('of every outline: level ground outside, as deep as it says inside, about as wide as it says', () => {
        for (const shape of Object.keys(PONDS)) {
            const p = pond({...like, shape}), xs: number[] = []
            let low = 0
            for (let x = -9; x <= 9; x += 0.1) for (let z = -9; z <= 9; z += 0.1) {
                const h = p.bed(x, z)
                low = Math.min(low, h)
                if (p.inside(x, z) > 0) xs.push(x)
                else expect(h, shape).toBeCloseTo(0, 9)
            }
            expect(low, shape).toBeGreaterThanOrEqual(-1.5)
            expect(low, shape).toBeLessThan(-1.2)
            expect(Math.max(...xs) - Math.min(...xs), shape).toBeGreaterThan(12 * 0.85)
            expect(Math.max(...xs) - Math.min(...xs), shape).toBeLessThan(12 * 1.1)
        }
    })
    test('its water has no outline: it is where the ground is lower than the level', () => {
        const p = pond({...like, shape: 'round'}), wet = (x: number) => p.bed(x, 0) < p.level
        expect(wet(0)).toBe(true)
        expect(wet(5.9)).toBe(false)
        const higher = pond({...like, shape: 'round', under: 0.05}), edge = (q: typeof p) => { let x = 0; while (q.bed(x, 0) < q.level) x += 0.01; return x }
        expect(edge(higher)).toBeGreaterThan(edge(p) + 0.3)
    })
})
