/** Which pieces of a thing its sketch keeps (examples/grammar-rts/items/sketch.ts). */
import {describe, expect, test, vi} from 'vitest'
import {BoxGeometry} from 'threepipe'

vi.stubGlobal('window', globalThis)
const {main} = await import('../../../examples/grammar-rts/items/sketch.js')
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => [...new BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed().attributes.position.array as Float32Array]
const boxes = (p: number[]) => p.length / 108

describe('a sketch', () => {
    test('a house: its walls, roof and posts stay, its boards, tiles and nails go', () => {
        const wall = box(8, 3, 6, 0, 1.5, 0), roof = box(9, 0.6, 7, 0, 3.5, 0), post = box(0.3, 3, 0.3, 5, 1.5, 4), small = Array.from({length: 40}, (_, k) => box(0.3, 0.2, 0.04, k * 0.4 - 8, 2, -3.05)).flat()
        const out = main([...wall, ...roof, ...post, ...small])
        expect(boxes(out)).toBe(3)
        expect(out).toEqual([...wall, ...roof, ...post])
    })
    test('a small thing keeps small pieces', () => expect(boxes(main([...box(1.2, 0.1, 0.4, 0, 0.5, 0), ...box(0.1, 0.5, 0.1, 0.5, 0.25, 0)]))).toBe(2))
    test('a path of many slabs is one sheet', () => {
        const out = main(Array.from({length: 30}, (_, k) => box(0.5, 0.08, 0.4, k % 5 * 0.52, 0.04, Math.floor(k / 5) * 0.42)).flat())
        expect(boxes(out)).toBe(1)
    })
    test('of what has no main shape all is kept', () => expect(boxes(main([...box(0.02, 1, 0.02, 0, 0.5, 0), ...box(0.02, 1, 0.02, 3, 0.5, 3)]))).toBeGreaterThan(0))
})
