import {describe, expect, it} from 'vitest'
import type {Mesh, Object3D} from 'threepipe'
import type {Stroke} from '../../../examples/grammar-rts/field/state.js'
import {type Dab, ROCKS, rockOf} from '../../../examples/grammar-rts/items/painted.js'
import {Painted, THICKETS} from '../../../examples/grammar-rts/items/rocks.js'

const points = (o: Object3D | null) => { const p: number[] = []; o?.traverse(c => { if ((c as Mesh).isMesh) for (const v of (c as Mesh).geometry.attributes.position.array) p.push(v) }); return p }
const stroke = (like: string, at: number[], wide = 6): Stroke => ({tool: 'rock', like, wide, at})
const made = (strokes: Stroke[], dug: [number, number][] = []) => { const p = new Painted(() => 0); p.set(strokes, dug); return p }
const count = (p: Painted) => points(p.root).length / 9
const ridge: Dab[] = [[-3, 0, 2.5], [0, 0.4, 3], [3, 0, 2.5]]

describe('rock that is painted', () => {
    it.each(Object.keys(ROCKS))('%s grows out of the ground, is not heavy, and is the same each time', k => {
        const a = points(rockOf(ridge, ROCKS[k])), ys = a.filter((_, i) => i % 3 === 1), top = ys.reduce((m, v) => Math.max(m, v), -9), low = ys.reduce((m, v) => Math.min(m, v), 9)
        expect(a.every(Number.isFinite)).toBe(true)
        expect(low).toBeLessThan(0)
        expect(top).toBeGreaterThan(0.2)
        expect(top).toBeLessThan(ROCKS[k].high * 2.2 + 1)
        expect(a.length / 9).toBeLessThan(40000)
        expect(points(rockOf(ridge, ROCKS[k]))).toEqual(a)
    })
    it('in squares it is the whole: nothing twice, nothing missing, also far from the middle', () => {
        const far = ridge.map(([x, z, r]) => [x + 211, z - 173, r] as Dab)
        for (const k of Object.keys(ROCKS)) { let n = 0; for (let i = 16; i < 20; i++) for (let j = -17; j < -12; j++) n += points(rockOf(far, ROCKS[k], undefined, [], [i * 12, j * 12, i * 12 + 12, j * 12 + 12])).length; expect(n, k).toBe(points(rockOf(far, ROCKS[k])).length); expect(n).toBeGreaterThan(900) }
    })
    it('painting elsewhere changes nothing here; what is taken away is gone, and can be painted again', () => {
        const a = made([stroke('crag', [0, 0, 4, 0])]), n = count(a)
        expect(a.set([stroke('crag', [0, 0, 4, 0])], [])).toBe(false)
        expect(count(made([stroke('crag', [0, 0, 4, 0]), stroke('none', [2, 0], 24)]))).toBe(0)
        expect(count(made([stroke('crag', [0, 0, 4, 0]), stroke('none', [2, 0], 24), stroke('crag', [0, 0, 4, 0])]))).toBe(n)
        const some = count(made([stroke('crag', [0, 0, 4, 0]), stroke('none', [6, 0], 5)]))
        expect(some).toBeGreaterThan(0)
        expect(some).toBeLessThan(n)
    })
    it('dug it is less; with ore in it some of its places give ore, without none', () => {
        const at = [-8, 0, 0, 2, 8, 0], all = made([stroke('crag', at, 9)]), kinds = (p: Painted) => p.places().map(o => o.kind)
        expect(count(made([stroke('crag', at, 9)], [[0, 3]]))).toBeLessThan(count(all))
        expect(new Set(kinds(all))).toEqual(new Set(['stone']))
        expect(new Set(kinds(made([stroke('crag:0.35', at, 9)])))).toEqual(new Set(['stone', 'ore']))
    })
    it.each(Object.keys(THICKETS))('%s: plants and berries, no rock', k => {
        const p = made([stroke(k, [0, 0, 6, 1])])
        expect(count(p)).toBe(0)
        expect(p.plants().length).toBeGreaterThan(20)
        expect(p.places().every(o => o.kind === 'berry')).toBe(true)
        expect(p.places().length).toBeGreaterThan(2)
        expect(made([stroke(k, [0, 0, 6, 1])]).plants()).toEqual(p.plants())
    })
})
