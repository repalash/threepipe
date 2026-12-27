/** The land by its cells (examples/grammar-rts/field/land.ts): its slopes, banks and steps, what a change by hand does. */
import {describe, expect, test} from 'vitest'
import {Land, type LandLike, SAND_AT} from '../../../examples/grammar-rts/field/land.js'

const FLAT: LandLike = {shape: 'square', edge: 'smooth', sand: 0, size: 64, cell: 2, step: 1, bank: 1.4, upright: 0.3, rolling: 0, hill: 0, terrace: 0, hollow: 0}
/** a block of cells raised to one level */
const raised = (edge: 'smooth' | 'bank' | 'step', height = 1) => {
    const l = new Land(FLAT), cells = []
    for (let z = 12; z < 20; z++) for (let x = 12; x < 20; x++) cells.push({x, z, height, edge})
    l.change(cells)
    return l
}
/** the steepest way down on the line across its edge, and how wide the way down is */
const across = (l: Land) => {
    let steep = 0, from = 0, to = 0
    for (let x = -14; x < 0; x += 0.02) {
        const a = l.surface(x, 0)[0], b = l.surface(x + 0.02, 0)[0]
        steep = Math.max(steep, (b - a) / 0.02)
        if (a < 0.02 && b >= 0.02) from = x
        if (a < 0.98 && b >= 0.98) to = x
    }
    return {steep, wide: to - from}
}

describe('the land', () => {
    test('sand: a round one is round, a painted one goes by its cells, the grass keeps off neither for the height', () => {
        const l = new Land({...FLAT, sand: 5}), F = Land.FINE, half = FLAT.size / 2, at = (x: number, z: number) => l.sand[Math.round((z + half) * F) * l.side + Math.round((x + half) * F)]
        expect(at(SAND_AT[0], SAND_AT[1])).toBeCloseTo(5, 5)
        expect(at(SAND_AT[0] + 5, SAND_AT[1])).toBeCloseTo(0, 5)
        expect(at(SAND_AT[0] + 3, SAND_AT[1] + 4)).toBeCloseTo(0, 5)
        expect(at(SAND_AT[0] - 9, SAND_AT[1])).toBeLessThan(-3)
        const [x, z] = l.middle(3, 3), was = l.surface(x, z)
        expect(at(x, z)).toBeLessThan(0)
        l.change([2, 3, 4].flatMap(a => [2, 3, 4].map(b => ({x: a, z: b, cover: 'sand' as const}))))
        expect(at(x, z)).toBeGreaterThan(0.5)
        expect(l.surface(x, z)).toEqual(was)
        const again = new Land(FLAT)
        again.restore(l.changes)
        expect(again.at(x, z)!.cover).toBe('sand')
    })
    test('a cell goes down as the table says, where nothing else is said of it', () => {
        const flat = new Land({...FLAT, edge: 'step'}), was = new Land(FLAT)
        expect(flat.at(1, 1)!.edge).toBe('step')
        expect(was.at(1, 1)!.edge).toBe('smooth')
    })
    test('flat is flat, and grown over', () => {
        const l = new Land(FLAT)
        expect(Math.max(...l.samples.filter((_, i) => !(i % 2)))).toBe(0)
        expect(l.surface(3.3, -7.1)[0]).toBe(0)
        expect(l.surface(3.3, -7.1)[1]).toBeCloseTo(1, 10)
        expect(l.at(0.5, 0.5)).toEqual({x: 16, z: 16, height: 0, edge: 'smooth', cover: 'grass'})
        expect(l.at(40, 0)).toBeNull()
    })
    test('a level stands at its height; smooth, bank and step go down ever steeper', () => {
        const [s, b, u] = (['smooth', 'bank', 'step'] as const).map(e => { const l = raised(e); expect(l.surface(0, 0)[0]).toBeCloseTo(1, 5); expect(l.surface(-14, 0)[0]).toBe(0); return across(l) })
        expect(s.steep).toBeLessThan(0.6)
        expect(b.steep).toBeGreaterThan(s.steep * 1.5)
        expect(u.steep).toBeGreaterThan(b.steep * 2.5)
        expect(s.wide).toBeGreaterThan(b.wide)
        expect(b.wide).toBeGreaterThan(u.wide)
        expect(u.wide).toBeLessThan(0.45)
    })
    test('no seam: the surface has no jump, a step\'s aside', () => {
        for (const e of ['smooth', 'bank'] as const) {
            const l = raised(e)
            for (let t = -15; t < 15; t += 0.05) for (const z of [-7.9, -3.01, 0, 5]) expect(Math.abs(l.surface(t + 0.05, z)[0] - l.surface(t, z)[0])).toBeLessThan(0.09)
        }
    })
    test('the line of a step turns a corner in a curve, not along the squares', () => {
        // cells raised in stairs, two along and one up: their line is a slant, no more than a quarter of a cell off a straight one
        const l = new Land(FLAT), cells = []
        for (let x = 0; x < 32; x++) for (let z = 0; z < 32; z++) if (z > 8 + Math.floor(x / 2)) cells.push({x, z, height: 1, edge: 'step' as const})
        l.change(cells)
        const at = (x: number) => { let z = -31; while (l.surface(x, z)[0] < 0.5) z += 0.02; return z }, xs = Array.from({length: 40}, (_, i) => -20 + i), zs = xs.map(at)
        const mx = xs.reduce((a, b) => a + b) / 40, mz = zs.reduce((a, b) => a + b) / 40, slope = xs.reduce((a, x, i) => a + (x - mx) * (zs[i] - mz), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0)
        expect(slope).toBeCloseTo(0.5, 1)
        expect(Math.max(...xs.map((x, i) => Math.abs(zs[i] - mz - slope * (x - mx))))).toBeLessThan(0.5)
    })
    test('levels one over another are steps one over another', () => {
        const l = raised('step', 2), h = new Set<number>()
        for (let x = -12; x < 0; x += 0.01) h.add(Math.round(l.surface(x, 0)[0] * 20) / 20)
        expect(l.surface(0, 0)[0]).toBeCloseTo(2, 5)
        expect(h.has(1)).toBe(true)
    })
    test('a change by hand: its own part only is made again, it can be kept and put back', () => {
        const l = new Land(FLAT), before = l.samples.slice(), r = l.change([{x: 16, z: 16, height: 1}, {x: 17, z: 16, cover: 'bare'}])
        for (let j = 0; j < l.side; j++) for (let i = 0; i < l.side; i++) if (i < r[0] || i > r[2] || j < r[1] || j > r[3]) expect(l.samples[(j * l.side + i) * 2]).toBe(before[(j * l.side + i) * 2])
        const again = new Land(FLAT)
        again.restore(JSON.parse(JSON.stringify(l.changes)))
        expect(again.samples).toEqual(l.samples)
        // and equals the land sampled whole
        for (const [x, z] of [[0.75, 1], [3, 1.25], [-1, 2.5]]) expect(l.height(x, z)).toBeCloseTo(l.surface(x, z)[0], 5)
        expect(l.surface(3, 1)[1]).toBeLessThan(0.6)
    })
    test('this land: flat where the cottage is to stand, level with the country at its edge', () => {
        const l = new Land({...FLAT, size: 256, rolling: 0.6, hill: 4, terrace: 2, hollow: 1})
        for (const [x, z] of [[26, 22], [31, 24], [20, 12], [36, 30]]) expect(Math.abs(l.height(x, z))).toBeLessThan(0.02)
        for (const t of [-128, -40, 0, 77, 128]) { expect(l.height(t, 128)).toBeCloseTo(0, 5); expect(l.height(-128, t)).toBeCloseTo(0, 5) }
        expect(l.height(-46, 52)).toBeGreaterThan(3)
        expect(l.height(78, 44)).toBeGreaterThan(1.5)
        expect(l.height(-6, -46)).toBeLessThan(-0.9)
    })
})
