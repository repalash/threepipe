/** The plot's grammar (examples/grammar-rts/items/plot.ts), by the engine of all our grammars. */
import {describe, expect, test} from 'vitest'
import {HALL_GRAMMAR} from '../../../examples/grammar-rts/items/hall.js'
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
        // a gate on every side: two runs each, three metres apart
        const all = plan(18, 16, {Gates: 4}).filter(q => q.name === 'Fence')
        expect(all.length).toBe(8)
        for (const side of [all.filter(q => q.x < -8.5), all.filter(q => q.x > 8.5)]) { const [a, b] = side.sort((u, v) => u.z - v.z); expect(b.z - b.deep / 2 - a.z - a.deep / 2).toBeCloseTo(3, 6) }
    })
    test('its settings say how much there is on it; the same number, the same plot', () => {
        const names = (a: Record<string, number>) => plan(24, 22, a).map(q => q.name)
        expect(names({Beds: 0, Work: 0, Green: 0, FlagOn: 1}).filter(n => n !== 'Fence')).toEqual(expect.arrayContaining(['House', 'Path', 'Flag']))
        expect(names({Beds: 0, Work: 0, Green: 0}).some(n => ['Bush', 'Tree', 'Bed', 'Wood pile', 'Barrels', 'Bench'].includes(n))).toBe(false)
        expect(names({Green: 1}).filter(n => n === 'Bush' || n === 'Tree').length).toBeGreaterThan(4)
        expect(plan(24, 22, {}, 9)).toEqual(plan(24, 22, {}, 9))
    })
    test('a large one is a farm: corn, a barn, fruit trees, a kitchen garden and hay, none on another; a small one has none of it', () => {
        const FARM = ['Corn', 'Barn', 'Apple tree', 'Kitchen bed', 'Haystack'], has = (p: {name: string}[]) => FARM.filter(n => p.some(q => q.name === n))
        expect(has(plan(16, 16))).toEqual([])
        expect(has(plan(46, 38))).toEqual(FARM)
        expect(has(plan(46, 38, {Farm: 0}))).toEqual([])
        for (let wide = 9; wide <= 80; wide += 3.7) for (const deep of [9, 17.3, 26, 41, 80]) {
            const p = plan(wide, deep, {Beds: 1, Work: 1, Green: 1}), at = `${wide} x ${deep}`
            expect(p.filter(q => q.name === 'House').length, at).toBe(1)
            expect(p.filter(q => q.name === 'Barn').length, at).toBeLessThan(2)
            const farm = p.filter(q => FARM.includes(q.name)), house = p.find(q => q.name === 'House')!
            for (const q of farm) {
                expect(Math.abs(q.x) + q.wide / 2, at).toBeLessThan(wide / 2 + 1e-3)
                expect(Math.abs(q.z) + q.deep / 2, at).toBeLessThan(deep / 2 + 1e-3)
                for (const o of [house, ...farm]) if (o !== q) expect(Math.abs(q.x - o.x) >= (q.wide + o.wide) / 2 - 1e-6 || Math.abs(q.z - o.z) >= (q.deep + o.deep) / 2 - 1e-6, `${q.name} on ${o.name}, ${at}`).toBe(true)
            }
        }
    })
})

describe('a wall of the great hall', () => {
    const cells = (long: number, high: number, attrs: Record<string, number>, seed = 5) => {
        const it = engine.grammarInterpreter(engine.parseGrammarText(HALL_GRAMMAR))
        it.seed = seed
        for (const [k, v] of Object.entries({Wealth: 0.6, Storey: 3.6, Stone: 1, ...attrs})) it.setAttr(k, v)
        return it.derive(engine.scopeNew([0, 0, 0], [0, 0, 0, 1], [long, high, 0]), 'Wall').terminals.map(t => ({name: t.mesh_id, x: t.scope.position[0], y: t.scope.position[1], w: t.scope.size[0], h: t.scope.size[1]}))
    }
    test('stone below, framed above, a brace at each end; all of the wall and no more', () => {
        const c = cells(13.8, 7.2, {}), up = c.filter(q => q.y > 3).sort((a, b) => a.x - b.x)
        expect(c.filter(q => q.y < 3).every(q => ['Arched window', 'Plain'].includes(q.name))).toBe(true)
        expect([up[0].name, up.at(-1)!.name]).toEqual(['Brace left', 'Brace right'])
        expect(up.reduce((a, q) => a + q.w, 0)).toBeCloseTo(13.8, 6)
        expect(Math.max(...c.map(q => q.y + q.h))).toBeCloseTo(7.2, 6)
    })
    test('the better off, the more windows', () => {
        const count = (Wealth: number) => Array.from({length: 30}, (_, k) => cells(14, 7.2, {Wealth}, k).filter(q => q.name === 'Window').length).reduce((a, b) => a + b, 0)
        expect(count(1)).toBeGreaterThan(count(0) * 1.3)
    })
})
