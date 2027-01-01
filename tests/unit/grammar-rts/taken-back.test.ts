/** What changes after an edit, and what does not: strokes taken back where they lie, growth bit by bit, far ground in large squares */
import {describe, expect, test, vi} from 'vitest'
import {BufferAttribute, BufferGeometry} from 'three'

vi.stubGlobal('window', globalThis)
const {GroundState} = await import('../../../examples/grammar-rts/field/state.js')
const {Land} = await import('../../../examples/grammar-rts/field/land.js')
const {asOne} = await import('../../../examples/grammar-rts/field/ground.js')
const {MEADOW, meadowMap} = await import('../../../examples/grammar-rts/field/meadow.js')
const {Undergrowth} = await import('../../../examples/grammar-rts/field/undergrowth.js')
const {Many} = await import('../../../examples/grammar-rts/field/many.js')
const {rock} = await import('../../../examples/grammar-rts/items/general.js')
const {judged} = await import('../../../examples/grammar-rts/items/pace.js')
const {fineAt} = await import('../../../examples/grammar-rts/items/strength.js')

const like = {size: 64, cell: 2, hill: 2, terrace: 0, hollow: 0, rolling: 0.5, sand: 0} as any

describe('a part of the ground, kept and put back', () => {
    test('is as it was to the last number, and only it is sent', () => {
        const s = new GroundState(new Land(like)), sent: number[][] = [], all = () => [s.data, s.sown, s.highs, s.land.samples, s.land.sand].map(a => [...a])
        s.dab('path', -10, 5, 3)
        // (a field elsewhere: its map is there from the first one on)
        s.dab('sow', -20, -20, 2)
        const was = all(), rect = s.rect(-4, -4, 12, 12), kept = s.take(rect)
        for (const tool of ['path', 'sand', 'sow', 'raise', 'grass'] as const) s.dab(tool, 4, 4, 5)
        expect(all()).not.toEqual(was)
        s.send = (_, r) => { sent.push([...r]) }
        s.put(kept)
        expect(all()).toEqual(was)
        expect(sent).toEqual([rect, rect, rect])
        // (and it goes on from there as if nothing had been)
        s.dab('path', 4, 4, 5)
        const again = new GroundState(new Land(like))
        again.dab('path', -10, 5, 3)
        again.dab('path', 4, 4, 5)
        expect([...s.data]).toEqual([...again.data])
    })
})
test('the first field and the first hole there ever were are taken back too', () => {
    const s = new GroundState(new Land(like)), rect = s.rect(-4, -4, 12, 12), kept = s.take(rect), was = [...s.land.samples]
    expect(s.sown.length).toBe(4)
    expect(s.anyCrop(0, 0, 8)).toBe(false)
    s.dab('sow', 4, 4, 5)
    s.dab('dig', 4, 4, 5)
    expect(s.anyCrop(0, 0, 8)).toBe(true)
    s.put(kept)
    expect(s.anyCrop(0, 0, 8)).toBe(false)
    expect([...s.land.samples]).toEqual(was)
    // (and a hole there is as deep as the first one was)
    s.dab('dig', 4, 4, 5)
    const again = new GroundState(new Land(like))
    again.dab('dig', 4, 4, 5)
    expect([...s.land.samples]).toEqual([...again.land.samples])
})
test('feet that walked there since stay, and those a stroke wiped are back', () => {
    const s = new GroundState(new Land(like)), rect = s.rect(-4, -4, 12, 12), [i, j] = rect, walked = j * s.n + i + 3, wiped = (j + 2) * s.n + i + 5
    s.feet[wiped] = 180
    s.worn(wiped)
    const kept = s.take(rect)
    s.feet[wiped] = 0
    s.feet[walked] = 90
    s.put(kept)
    expect([s.feet[walked], s.data[walked * 4 + 2], s.feet[wiped], s.data[wiped * 4 + 2]]).toEqual([90, 90, 180, 180])
})
describe('what grows', () => {
    test('bit by bit it becomes the same as at once', () => {
        const hills = (x: number) => 2 * Math.sin(x / 11), a = meadowMap(96, hills, MEADOW, [[3, 3, 2]]), b = meadowMap(96, hills, MEADOW, [[3, 3, 2]]), trees: [number, number, number][] = [[3, 3, 2], [20, -9, 3]]
        const part = a.again(trees, [30, 30, 50, 50]), g = b.going(trees, [30, 30, 50, 50])
        let steps = 0, r = g.next()
        while (!r.done) { steps++; r = g.next() }
        expect(steps).toBeGreaterThan(20)
        expect(r.value).toEqual(part)
        expect([...b.data]).toEqual([...a.data])
    })
    test('after an edit only the squares it lies in are told', () => {
        const u = new Undergrowth(() => rock(), new Many()), one = (x: number, z: number) => ({sort: 'weed' as const, shape: 0, x, z, size: 1, turn: 0}), told: string[] = [], layer = (u as any)._layer, set = layer.set.bind(layer)
        u.set([one(5, 5), one(50, 5), one(-50, -50)], () => 0)
        layer.set = (key: string, ...more: unknown[]) => { told.push(key); set(key, ...more) }
        u.patch([0, 0, 10, 10], [one(5, 5)], () => 0)
        expect(told).toEqual([])
        u.patch([0, 0, 10, 10], [one(5, 5), one(6, 7)], () => 0)
        expect(told).toEqual(['0,0,weed'])
        u.patch([0, 0, 10, 10], [], () => 0)
        expect(told).toEqual(['0,0,weed', '0,0,weed'])
        expect(layer.bunches.has('0,0,weed')).toBe(false)
        expect(layer.bunches.size).toBe(2)
    })
})
test('far ground: pieces as one, each where it was', () => {
    const piece = (x: number) => { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([x, 0, 0, x + 1, 2, 0, x, 0, 1]), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(9), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2)); g.setIndex([0, 1, 2]); return g }
    const g = asOne([piece(0), piece(10)] as any)
    expect([...g.index!.array]).toEqual([0, 1, 2, 3, 4, 5])
    expect(g.attributes.position.getX(4)).toBe(11)
    expect(g.boundingBox!.max.toArray()).toEqual([11, 2, 1])
})
test('the fine shade is there near by, fades, and is gone far off', () => {
    expect([0, 240, 300, 360, 900].map(fineAt)).toEqual([1, 1, 0.5, 0, 0])
})
test('a picture that stutters is told from one that flows, though the middle frame is the same', () => {
    const of = (late: number, n = 45) => Array.from({length: n}, (_, k) => k < late ? 33.4 : 16.7)
    expect([0, 1, 4, 7, 20, 30].map(k => judged(of(k), 18.3))).toEqual(['good', 'good', 'fair', 'uneven', 'uneven', 'slow'])
})
