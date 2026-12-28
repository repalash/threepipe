import {describe, expect, it} from 'vitest'
import {box} from '../../../examples/grammar-rts/field/border.js'
import {edged, FLOWERS, Flowers, MEADOW, meadowMap, TILE, USUAL} from '../../../examples/grammar-rts/field/meadow.js'
import {growing} from '../../../examples/grammar-rts/field/undergrowth.js'

const hills = (x: number, z: number) => 3 * Math.sin(x / 16) + 0.2 * Math.sin(z / 9), at = (m: {data: Uint8Array, n: number, size: number}, x: number, z: number) => [0, 1, 2, 3].map(k => m.data[((Math.round(z + m.size / 2)) * m.n + Math.round(x + m.size / 2)) * 4 + k] / 255)
describe('gablecrown: a meadow', () => {
    const m = meadowMap(128, hills, MEADOW, [[20, 20, 2], [23, 21, 2], [21, 24, 2]])
    it('is the same each time, lush in the hollows and dry on the ridges', () => {
        expect([...meadowMap(128, hills, MEADOW, [[20, 20, 2], [23, 21, 2], [21, 24, 2]]).data]).toEqual([...m.data])
        let low = 0, high = 0
        for (let z = -60; z <= 60; z += 3) for (const [s, x] of [[1, 8 * Math.PI], [-1, -8 * Math.PI]]) if (s > 0) high += at(m, x, z)[0]; else low += at(m, x, z)[0]
        expect(low).toBeGreaterThan(high * 1.4)
    })
    it('has flowers, bare earth and long grass, each in its places, and most of it is meadow', () => {
        const n = m.n * m.n, share = (f: (k: number) => boolean) => Array.from({length: n}, (_, k) => k * 4).filter(f).length / n
        expect(share(k => m.data[k + 1] > 60)).toBeGreaterThan(0.03)
        expect(share(k => m.data[k + 1] > 60)).toBeLessThan(0.4)
        expect(share(k => m.data[k + 3] < 255 * USUAL * 0.5)).toBeGreaterThan(0.002)
        expect(share(k => m.data[k + 3] < 255 * USUAL * 0.5)).toBeLessThan(0.08)
        for (let k = 0; k < n; k++) if (m.data[k * 4 + 1] > 60) expect(Math.abs(m.data[k * 4 + 2] / 255 * FLOWERS.length % 1 - 0.5)).toBeLessThan(0.05)
        // none where the trees are
        expect(at(m, 21, 21)[1]).toBeLessThan(0.05)
        const none = meadowMap(64, () => 0, {tones: 0, flowers: 0, bare: 0, long: 0}, [])
        expect(new Set(Array.from({length: none.n ** 2}, (_, k) => none.data[k * 4])).size).toBe(1)
    })
    it('grass grows long against what stands there, and only as long as it stands', () => {
        const was = [...m.data], wall = {of: box(-30, -30, 6, 6), about: [-30, -30, 5] as [number, number, number]}, sum = () => { let s = 0; for (let x = -34; x <= -26; x++) s += at(m, x, -26.5)[3]; return s }, before = sum()
        edged(m, [wall])
        expect(sum()).toBeGreaterThan(before + 0.5)
        edged(m, [])
        expect([...m.data]).toEqual(was)
    })
    it('what grows in it is where it would be: ferns under trees, nothing where something stands', () => {
        const w = (x: number, z: number) => m.wood[Math.round(z + 64) * m.n + Math.round(x + 64)], all = growing(m, w, x => x > -40)
        expect(all.length).toBeGreaterThan(150)
        expect(all.every(g => g.x > -40)).toBe(true)
        const ferns = all.filter(g => g.sort === 'fern')
        expect(ferns.length).toBeGreaterThan(0)
        for (const f of ferns) expect(w(f.x, f.z)).toBeGreaterThan(0)
    })
    it('flowers are drawn only in tiles that have some', () => {
        const f = new Flowers({}, '')
        f.set(m, 128)
        f.begin()
        for (let x = -64; x < 64; x += TILE) for (let z = -64; z < 64; z += TILE) f.tile(x, z, x / TILE, z / TILE, 40)
        f.end()
        const near = f.triangles
        f.begin()
        for (let x = -64; x < 64; x += TILE) for (let z = -64; z < 64; z += TILE) f.tile(x, z, x / TILE, z / TILE, 9)
        f.end()
        expect(near).toBeGreaterThan(0)
        expect(f.triangles).toBeLessThan(near * 0.6)
    })

    it('a tree more, a tree less, a hill dug: the part made again is as if all of it had been', () => {
        let dug = 0
        const land = (x: number, z: number) => hills(x, z) - dug * Math.max(0, 1 - Math.hypot(x + 22, z - 9) / 6), trees: [number, number, number][] = [[20, 20, 2], [-40, 12, 3], [50, -50, 2.5]], mine = meadowMap(128, land, MEADOW, trees)
        const same = (now: typeof trees) => { const all = meadowMap(128, land, MEADOW, now); let most = 0; for (let k = 0; k < all.data.length; k++) most = Math.max(most, Math.abs(all.data[k] - mine.data[k])); return most + (all.wood.some((v, k) => v !== mine.wood[k]) ? 1000 : 0) }
        expect(mine.again(trees)).toBe(null)
        const more: typeof trees = [...trees, [-12, 30, 3]], part = mine.again(more)!
        expect(part[2] - part[0]).toBeLessThan(20)
        expect(same(more)).toBe(0)
        mine.again(trees.slice(1))
        expect(same(trees.slice(1))).toBe(0)
        dug = 2
        mine.again(trees, [35, 66, 49, 80])
        // (a mean summed from another end may differ by its last digit)
        expect(same(trees)).toBeLessThanOrEqual(1)
    })
    it('what grows in a part is what grows there in all of it', () => {
        const mine = meadowMap(128, hills, MEADOW, [[20, 20, 2], [23, 21, 2]]), wood = (x: number, z: number) => mine.wood[Math.round(z + 64) * mine.n + Math.round(x + 64)], all = growing(mine, wood, () => true), [a, b, c, d] = [5, 8, 33, 40]
        expect(growing(mine, wood, () => true, [a, b, c, d])).toEqual(all.filter(g => g.x >= a && g.x <= c && g.z >= b && g.z <= d))
    })
})
