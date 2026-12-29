import {describe, expect, it} from 'vitest'
import {Land} from '../../../examples/grammar-rts/field/land.js'
import {pace, packed, Sculpt, together, type Shaping, unpacked, type Work} from '../../../examples/grammar-rts/field/sculpt.js'

const n = 401, flat = () => { const samples = new Float32Array(n * n * 2), half = (n - 1) / 2 / Land.FINE; return {side: n, samples, height: (x: number, z: number) => samples[(Math.round((z + half) * Land.FINE) * n + Math.round((x + half) * Land.FINE)) * 2]} as unknown as Land }
const work = (land: Land, tool: Shaping, seconds: number, more: Partial<Work> = {}) => { const s = new Sculpt(land), radius = more.radius ?? 6; s.begin(); const t = performance.now(); let k = 0; for (let q = 0; q < seconds; q += 1 / 60, k++) s.brush({tool, x: 0, z: 0, radius, strength: pace(tool, radius, 0.6), dt: 1 / 60, level: 0, dx: 0, dz: 0, ...more}); const ms = (performance.now() - t) / k; for (let q = 0; q < 60 && s.rest(); q++); return {s, ms, shape: s.end()} }
const steepest = (l: Land) => { let m = 0; for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const o = (j * n + i) * 2; m = Math.max(m, Math.hypot(l.samples[o + 2] - l.samples[o - 2], l.samples[o + n * 2] - l.samples[o - n * 2]) * Land.FINE / 2) } return m }

describe('shaping the land by hand', () => {
    it('a hill grows while one holds, lies at a slope it can lie at, and is not round', () => {
        const l = flat(), {ms} = work(l, 'raise', 1), high = l.height(0, 0)
        expect(high).toBeGreaterThan(2)
        expect(high).toBeLessThan(14)
        expect(steepest(l)).toBeLessThan(2.4)
        const ring = Array.from({length: 24}, (_, k) => l.height(Math.cos(k / 24 * 6.283) * 6, Math.sin(k / 24 * 6.283) * 6))
        expect(Math.max(...ring) - Math.min(...ring)).toBeGreaterThan(0.25)
        expect(ms).toBeLessThan(12)
        const longer = flat()
        work(longer, 'raise', 2.5)
        expect(longer.height(0, 0)).toBeGreaterThan(high)
    })
    it('digging makes a hollow with a bed, not a shaft', () => { const l = flat(); work(l, 'lower', 3); expect(l.height(0, 0)).toBeLessThan(-1.5); expect(l.height(0, 0)).toBeGreaterThan(-9.5); expect(l.height(0, 30)).toBe(0) })
    it('a cliff rises to its height and stands steep, however long one rubs', () => { const l = flat(); work(l, 'cliff', 3, {level: 8}); expect(l.height(0, 0)).toBeGreaterThan(6); expect(l.height(0, 0)).toBeLessThan(10); expect(steepest(l)).toBeGreaterThan(2.5); expect(l.height(0, 14)).toBe(0) })
    it('smooth lowers bumps, flatten goes to its level, push moves a hill along', () => {
        const l = flat(); work(l, 'raise', 1); const was = steepest(l), top = l.height(0, 0)
        work(l, 'smooth', 2, {radius: 14}); expect(steepest(l)).toBeLessThan(was)
        work(l, 'flatten', 4, {level: 1}); expect(Math.abs(l.height(0, 0) - 1)).toBeLessThan(0.2)
        const p = flat(); work(p, 'raise', 1, {radius: 4}); const s = new Sculpt(p); s.begin(); for (let k = 0; k < 40; k++) s.brush({tool: 'push', x: k * 0.25, z: 0, radius: 5, strength: 1, dt: 1 / 60, level: 0, dx: 0.25, dz: 0})
        expect(p.height(10, 0)).toBeGreaterThan(p.height(0, 0)); expect(top).toBeGreaterThan(0)
    })
    it('a house keeps its ground', () => { const l = flat(), s = new Sculpt(l); for (const tool of ['raise', 'cliff', 'lower'] as const) { s.begin([[4, 0, 6, 6]]); for (let k = 0; k < 90; k++) s.brush({tool, x: 0, z: 0, radius: 7, strength: 5, dt: 1 / 60, level: 6, dx: 0, dz: 0}); while (s.rest()); s.end(); for (const [x, z] of [[2, 0], [4, 2], [6.5, -2]]) expect(l.height(x, z)).toBe(0) } expect(l.height(-4, 0)).not.toBe(0) })
    it('one after another are one', () => { const l = flat(), a = work(l, 'raise', 0.5).shape!, b = work(l, 'lower', 0.5, {x: 6}).shape!, one = together([a, b])!, again = flat(); for (let j = one.part[1], k = 0; j <= one.part[3]; j++) for (let i = one.part[0]; i <= one.part[2]; i++, k++) again.samples[(j * n + i) * 2] = one.by[k] / 256; expect(again.samples).toEqual(l.samples); expect(together([])).toBeNull() })
    it('what a stroke changed is kept as text, and gives the same land again', () => {
        const l = flat(), {shape} = work(l, 'raise', 1), text = packed(shape!), back = unpacked(text)!, again = flat()
        expect(back.part).toEqual(shape!.part)
        expect(back.by).toEqual(shape!.by)
        for (let j = back.part[1], k = 0; j <= back.part[3]; j++) for (let i = back.part[0]; i <= back.part[2]; i++, k++) again.samples[(j * n + i) * 2] += back.by[k] / 256
        expect(again.samples).toEqual(l.samples)
        expect(text.length).toBeLessThan(shape!.by.length * 2.2)
        expect(unpacked('1,2,x,4:AA')).toBeNull()
    })
})
