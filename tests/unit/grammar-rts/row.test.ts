/** Triangles in tight rows (examples/grammar-rts/looklab/plants.ts) */
import {expect, test, vi} from 'vitest'

vi.stubGlobal('window', globalThis)
const {Row, Tris} = await import('../../../examples/grammar-rts/looklab/plants.js')

test('numbers come out as they went in, however many, and it goes on after that', () => {
    const r = new Row(), want: number[] = []
    for (let k = 0; k < 40000; k++) { r.push(k, k + 0.5, -k); want.push(k, k + 0.5, -k) }
    expect(r.length).toBe(120000)
    expect([...r.done()]).toEqual(want)
    r.push(7, 8, 9)
    expect([...r.done().slice(-3)]).toEqual([7, 8, 9])
    expect(r.done()).toBe(r.done())
})
test('a triangle has its corners, its colours and one way it looks', () => {
    const t = new Tris()
    for (let k = 0; k < 500; k++) t.tri([k, 1, 2], [3, 4, 5], [6, 7, 8], [0.1, 0, 0], [0, 0.2, 0], [0, 0, 0.3], [0, 1, 0])
    expect(t.triangles).toBe(500)
    expect([...t.raw.p.slice(4491, 4500)]).toEqual([499, 1, 2, 3, 4, 5, 6, 7, 8])
    expect([...t.raw.n.slice(4491, 4500)]).toEqual([0, 1, 0, 0, 1, 0, 0, 1, 0])
    expect(t.raw.c[4499]).toBeCloseTo(0.3)
})
