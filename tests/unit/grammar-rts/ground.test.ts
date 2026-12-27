/** What is done to the ground: brushes and streams (examples/grammar-rts/field/state.ts, stream.ts), and the kinds of sand (sands.ts). */
import {DataUtils} from 'threepipe'
import {describe, expect, test} from 'vitest'
import {Land, type LandLike} from '../../../examples/grammar-rts/field/land.js'
import {dunes, inland, sea, shore} from '../../../examples/grammar-rts/field/sands.js'
import {GroundState} from '../../../examples/grammar-rts/field/state.js'
import {carve, course, rocks} from '../../../examples/grammar-rts/field/stream.js'

const like: LandLike = {shape: 'square', edge: 'smooth', size: 64, cell: 2, step: 1, bank: 1.2, upright: 0.3, rolling: 0, hill: 0, terrace: 0, hollow: 0, sand: 0}
const land = () => new Land(like)
const S = [-14, -20, -4, -10, 6, -4, 10, 6, 0, 12, -8, 20]

describe('a brush', () => {
    test('digs and raises, no further than it may, and only under it', () => {
        const l = land(), s = new GroundState(l)
        for (let k = 0; k < 100; k++) s.dab('dig', 0, 0, 4)
        expect(l.height(0, 0)).toBeCloseTo(-4, 1)
        expect(l.height(4, 0)).toBe(0)
        for (let k = 0; k < 200; k++) s.dab('raise', 0, 0, 4)
        expect(l.height(0, 0)).toBeCloseTo(4, 1)
    })
    test('sand and grass take each other\'s place; a path is worn and grass heals it', () => {
        const l = land(), s = new GroundState(l), at = (x: number, z: number) => { const [i, j] = s.rect(x, z, x, z); return j * s.n + i }
        s.dab('sand', 5, 5, 6)
        expect(l.sand[at(5, 5)]).toBeCloseTo(3, 1)
        expect(l.sand[at(5, 9)]).toBeLessThan(0)
        s.dab('path', 5, 5, 3)
        expect(s.data[at(5, 5) * 4 + 2]).toBe(255)
        s.dab('grass', 5, 5, 3)
        expect(l.sand[at(5, 5)]).toBeLessThan(0)
        expect(s.data[at(5, 5) * 4 + 2]).toBe(0)
        expect(l.sand[at(5, 7.5)]).toBeGreaterThan(0)
    })
    test('a stroke touches the ground every so often, however fast it was drawn', () => {
        const d = GroundState.dabs({tool: 'dig', wide: 4, at: [0, 0, 10, 0]})
        expect(d.length).toBeGreaterThan(11)
        for (let k = 1; k < d.length; k++) expect(Math.hypot(d[k][0] - d[k - 1][0], d[k][1] - d[k - 1][1])).toBeCloseTo(0.8, 5)
    })
})

describe('a stream', () => {
    const hilly = (x: number, z: number) => 0.6 * Math.sin(x * 0.3) + 0.5 * Math.cos(z * 0.25) - z * 0.03
    test('its water never runs up, and stands under the ground it runs through', () => {
        const c = course(S, 3, hilly)!
        for (let k = 1; k < c.points.length; k++) expect(c.points[k].level).toBeLessThanOrEqual(c.points[k - 1].level + 1e-9)
        for (const p of c.points) expect(p.level).toBeLessThan(hilly(p.x, p.z))
    })
    test('drawn uphill, it runs the other way', () => {
        const up = (_x: number, z: number) => z * 0.1, c = course(S, 3, up)!
        expect(c.points[0].z).toBeGreaterThan(c.points[c.points.length - 1].z)
    })
    test('too short a line is none', () => expect(course([0, 0, 0.5, 0.5], 3, () => 0)).toBeNull())
    test('it has a bed under its water all along, and banks over it', () => {
        const l = land(), s = new GroundState(l), c = course(S, 3, (x, z) => l.height(x, z))!
        carve(c, s, rocks(c))
        for (const p of c.points.slice(6, -6)) {
            expect(l.height(p.x, p.z)).toBeLessThan(p.level - 0.2)
            for (const side of [-1, 1]) expect(l.height(p.x - p.dz * 2.6 * side, p.z + p.dx * 2.6 * side)).toBeGreaterThan(p.level - 0.02)
        }
        // near water is known, and when the water came: later further down
        const near = (k: number) => { const p = c.points[k], [i, j] = s.rect(p.x, p.z, p.x, p.z), o = (j * s.n + i) * 4; return [s.data[o], s.data[o + 1]] }
        expect(near(20)[0]).toBe(255)
        expect(near(60)[1]).toBeGreaterThan(near(20)[1])
    })
})

describe('the kinds of sand', () => {
    test('no dune is steeper than dry sand lies, nor higher than it says', () => {
        const d = dunes(3.6, 25)
        let high = 0, steep = 0
        for (let x = -60; x < 60; x += 0.7) for (let z = -60; z < 60; z += 0.7) { high = Math.max(high, d(x, z)); steep = Math.max(steep, Math.hypot(d(x + 0.25, z) - d(x - 0.25, z), d(x, z + 0.25) - d(x, z - 0.25)) / 0.5) }
        expect(high).toBeGreaterThan(2.4)
        expect(high).toBeLessThanOrEqual(3.6)
        // (across a crest that bends it is a little more than down it)
        expect(steep).toBeLessThan(0.95)
    })
    test('a beach goes down to the water and on under it', () => {
        const c = {z: -10, wide: 26, slope: 0.038, deep: 3}, h = shore(c), far = inland(c)
        for (let x = -30; x < 30; x += 5) for (let z = -60; z < 20; z += 1) {
            const d = far(x, z)
            if (d > c.wide) expect(h(x, z)).toBe(0)
            else if (d < -1) expect(h(x, z)).toBeLessThan(sea(c))
            else if (d > 1 && d < 20) expect(h(x, z)).toBeGreaterThan(sea(c))
        }
    })
})

describe('a crop', () => {
    const at = (s: GroundState, x: number, z: number) => { const [i, j] = s.rect(x, z, x, z), k = (j * s.n + i) * 4; return [...s.sown.slice(k, k + 3)] }
    test('each strip keeps the time it was sown, and is ripe for good before the ticks come round', () => {
        const s = new GroundState(land())
        s.dab('sow', 0, 0, 4, 120)
        s.dab('sow', 10, 0, 4, 126)
        expect([at(s, 0, 0)[1], at(s, 10, 0)[1]]).toEqual([120, 126])
        // 21 ticks after the first (past the round of 128): that one is ripe, the other not yet
        expect(s.ripen((120 + 21) % 128)).toBe(true)
        expect([at(s, 0, 0)[1], at(s, 10, 0)[1]]).toEqual([255, 126])
        expect(s.ripen((126 + 21) % 128)).toBe(false)
        expect(at(s, 10, 0)[1]).toBe(255)
    })
    test('sown again it goes on growing; cut it is stubble; sown over stubble it begins anew; grass takes its place', () => {
        const s = new GroundState(land())
        s.dab('sow', 0, 0, 4, 5)
        s.dab('sow', 0, 0, 4, 9)
        expect(at(s, 0, 0)[1]).toBe(5)
        s.dab('cut', 0, 0, 2)
        expect([at(s, 0, 0)[2], at(s, 1.5, 0)[2]]).toEqual([255, 0])
        s.dab('sow', 0, 0, 1, 30)
        expect(at(s, 0, 0).slice(1)).toEqual([30, 0])
        expect(s.anyCrop(-2, -2, 4)).toBe(true)
        s.dab('grass', 0, 0, 7)
        expect(at(s, 0, 0)[0]).toBe(0)
        expect(s.anyCrop(-2, -2, 4)).toBe(false)
    })
    test('a stroke done again later (undo, a saved ground) is a ripe field', () => {
        const s = new GroundState(land())
        s.dab('sow', 0, 0, 4)
        expect(at(s, 0, 0)).toEqual([255, 255, 0])
    })
})

describe('water', () => {
    const at = (s: GroundState, x: number, z: number) => { const [i, j] = s.rect(x, z, x, z); return DataUtils.fromHalfFloat((s.levels.image.data as Uint16Array)[j * s.n + i]) }
    test('its level is known where the land lies lower, and nowhere else', () => {
        const l = land(), s = new GroundState(l)
        for (let k = 0; k < 8; k++) s.dab('dig', 0, 0, 6)
        expect(s.wet).toBe(false)
        s.flood(0, 0, 40, -0.8)
        expect(s.wet).toBe(true)
        expect(at(s, 0, 0)).toBeCloseTo(-0.8, 2)
        expect(at(s, 12, 0)).toBeCloseTo(-99, 0)
    })
    test('a stream has its own level all along', () => {
        const l = land(), s = new GroundState(l), c = course(S, 4, (x, z) => l.height(x, z))!
        carve(c, s, [])
        for (const p of c.points.slice(4, -4)) expect(at(s, p.x, p.z)).toBeCloseTo(p.level, 1)
    })
})
