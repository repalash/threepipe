/** The world past the edge of a map (examples/grammar-rts/field/beyond.ts): no seam, and what it should be there */
import {describe, expect, test, vi} from 'vitest'

vi.stubGlobal('window', globalThis)
const {Beyond, ENDS, mirrored, past, TURNS} = await import('../../../examples/grammar-rts/field/beyond.js')

const SIZE = 600, H = SIZE / 2
/** sea along the left side, a range along the right one, meadow between */
const inside = {size: SIZE, height: (x: number, z: number) => 4 + Math.sin(x / 30) + Math.cos(z / 25) - 12 / (1 + Math.exp((x + 230) / 6)) + 34 / (1 + Math.exp((240 - x) / 6)), cover: (x: number) => x > 250 ? 1 : 0, wood: () => 0.3}
const land = new Beyond(inside)

test('a place past the edge is the mirror of one inside', () => {
    expect([0, 100, 299, 301, 400, 899, 901, -301, -400].map(v => mirrored(v, H))).toEqual([0, 100, 299, 299, 200, -299, -299, -299, -200])
    expect(past(300, 0, H)).toBe(0)
    expect(past(330, 340, H)).toBe(50)
})
describe('the land past the edge', () => {
    test('goes on from the edge without a step, all round', () => {
        for (let t = -H; t <= H; t += 7.3) for (const [x, z, ox, oz] of [[t, -H, 0, -1], [t, H, 0, 1], [-H, t, -1, 0], [H, t, 1, 0]]) {
            expect(Math.abs(land.height(x + ox * 0.01, z + oz * 0.01) - inside.height(x, z))).toBeLessThan(0.05)
            // (nor is there one where the mirror ends)
            for (let d = 0; d < 400; d += 2) expect(Math.abs(land.height(x + ox * (d + 2), z + oz * (d + 2)) - land.height(x + ox * d, z + oz * d))).toBeLessThan(6)
        }
    })
    test('is sea behind the sea, mountains behind mountains, hills behind meadow', () => {
        const far = (x: number, z: number) => land.far(x, z), all = (x: number) => Array.from({length: 21}, (_, k) => far(x, (k - 10) * 25))
        expect(all(-700).filter(t => t.height < 0).length).toBeGreaterThan(17)
        expect(all(600).filter(t => t.rock > 0.5 && t.height > 15).length).toBeGreaterThan(17)
        const north = Array.from({length: 11}, (_, k) => far((k - 5) * 30, 900))
        expect(north.every(t => t.height > 1 && t.rock < 0.3)).toBe(true)
    })
    test('no wood grows in the sea, on sand or on rock', () => {
        for (let k = 0; k < 4000; k++) { const a = k * 2.399963, r = 330 + k * 0.9, t = land.far(Math.cos(a) * r, Math.sin(a) * r); if (t.height < 2 || t.rock > 0.9) expect(t.wood).toBeLessThan(0.11); expect(Number.isFinite(t.height + t.sand + t.rock + t.wood)).toBe(true) }
    })
})
test('its mesh reaches as far as it says, closes with the map, looks up, and follows a hand that digs at the edge', () => {
    let dug = 0
    const own = new Beyond({...inside, height: (x, z) => inside.height(x, z) - (x > 100 && x < 130 && z > 280 ? dug : 0)}), g = own.mesh(), p = g.attributes.position, n = g.attributes.normal, ix = g.index!
    g.computeBoundingBox()
    expect(g.boundingBox!.max.x).toBe(ENDS)
    expect(ix.count / 3).toBeLessThan(50000)
    let up = 0
    for (let k = 0; k < n.count; k++) up += n.getY(k) > 0.2 ? 1 : 0
    expect(up / n.count).toBeGreaterThan(0.98)
    for (let t = 0; t < ix.count; t += 3) { const [a, b, c] = [0, 1, 2].map(k => ix.getX(t + k)), y = (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)); if (y < -1e-3) throw new Error('a face that looks down: ' + t) }
    const at = (x: number, z: number) => { for (let k = 0; k < p.count; k++) if (Math.abs(p.getX(k) - x) < 2 && Math.abs(p.getZ(k) - z) < 2) return p.getY(k); return NaN }, was = at(116, 308), other = at(-116, 308)
    dug = 3
    expect(own.stand(g, [95, 280, 135, 300])).toBe(true)
    expect(at(116, 308)).toBeCloseTo(was - 3, 1)
    expect(at(-116, 308)).toBe(other)
    expect(own.stand(g, [-20, -20, 20, 20])).toBe(false)
    expect(TURNS[0]).toBeGreaterThan(8)
})
