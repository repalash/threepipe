/** The plot's grammar (examples/grammar-rts/items/plot.ts), by the engine of all our grammars. */
import {describe, expect, test} from 'vitest'
import {layout} from '../../../examples/grammar-rts/items/plot.js'
import * as engine from '../../../generators/src/lib/grammar/index.js'

const plan = (wide: number, deep: number, attrs: Record<string, number> = {}, seed = 3) => layout(engine as never, wide, deep, seed, {HouseW: 7, HouseD: 5, ...attrs})
describe('a plot', () => {
    test('one house in its middle, as large as asked; everything inside the plot, nothing in the house', () => {
        for (let seed = 1; seed < 25; seed++) {
            const p = plan(18, 16, {Beds: 1, Work: 1, Green: 1}, seed), house = p.filter(q => q.name === 'House')
            expect(house.length).toBe(1)
            expect([house[0].wide, house[0].deep]).toEqual([7, 5].map(v => expect.closeTo(v, 6)))
            expect(house[0].x).toBeCloseTo(0, 6)
            for (const q of p) {
                expect(Math.abs(q.x) + q.wide / 2).toBeLessThan(9.001)
                expect(Math.abs(q.z) + q.deep / 2).toBeLessThan(8.001)
                if (q !== house[0]) expect(Math.abs(q.x - house[0].x) >= (q.wide + 7) / 2 - 1e-6 || Math.abs(q.z - house[0].z) >= (q.deep + 5) / 2 - 1e-6, q.name).toBe(true)
            }
        }
    })
    test('a path from the gate to the door; a fence with a gap, or none', () => {
        const p = plan(18, 16), path = p.find(q => q.name === 'Path')!, house = p.find(q => q.name === 'House')!
        expect(path.z + path.deep / 2).toBeCloseTo(house.z - house.deep / 2, 6)
        expect(path.x).toBeCloseTo(0, 6)
        const front = p.filter(q => q.name === 'Fence' && q.z < -7.5)
        expect(front.length).toBe(2)
        expect(front.every(q => Math.abs(q.x) - q.wide / 2 > 0.8)).toBe(true)
        expect(plan(18, 16, {FenceOn: 0}).some(q => q.name === 'Fence')).toBe(false)
    })
    test('its settings say how much there is on it; the same number, the same plot', () => {
        const names = (a: Record<string, number>) => plan(24, 22, a).map(q => q.name)
        expect(names({Beds: 0, Work: 0, Green: 0, FlagOn: 1}).filter(n => n !== 'Fence')).toEqual(expect.arrayContaining(['House', 'Path', 'Flag']))
        expect(names({Beds: 0, Work: 0, Green: 0}).some(n => ['Bush', 'Tree', 'Bed', 'Wood pile', 'Barrels', 'Bench'].includes(n))).toBe(false)
        expect(names({Green: 1}).filter(n => n === 'Bush' || n === 'Tree').length).toBeGreaterThan(4)
        expect(plan(24, 22, {}, 9)).toEqual(plan(24, 22, {}, 9))
    })
})
