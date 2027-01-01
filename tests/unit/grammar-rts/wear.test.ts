/** The ground remembers (examples/grammar-rts/field/wear.ts, tread.ts, marks.ts; items/steps.ts): what feet and wheels do to it, and how it goes again. */
import {describe, expect, test} from 'vitest'
import {EARTH, FOOT, Marks, SAND, SNOW, WHEEL} from '../../../examples/grammar-rts/field/marks.js'
import {GroundState, type Stroke} from '../../../examples/grammar-rts/field/state.js'
import {GROWS, keepTread, readTread} from '../../../examples/grammar-rts/field/tread.js'
import {Wear} from '../../../examples/grammar-rts/field/wear.js'
import {Steps} from '../../../examples/grammar-rts/items/steps.js'

const SIDE = 257, SIZE = 64
const land = () => ({side: SIDE, like: {size: SIZE, made: null}, sand: new Float32Array(SIDE * SIDE).fill(-9), samples: new Float32Array(SIDE * SIDE * 2)})
const field = (wear = new Wear(25.6), l = land()) => { const s = new GroundState(l as never); wear.land(s, 'here'); wear.made(s); return {wear, s, l, worn: (x: number, z: number) => s.data[(Math.round((z + SIZE / 2) * 4) * SIDE + Math.round((x + SIZE / 2) * 4)) * 4 + 2]} }
let who = 0
/** somebody goes from one place to another, as the game moves them: a little each time */
const walk = (w: Wear, [ax, az]: [number, number], [bx, bz]: [number, number], gait: 'foot' | 'wheel' | 'hoof' = 'foot') => { const id = ++who, n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.15); for (let k = 0; k <= n; k++) w.goes(id, gait, ax + (bx - ax) * k / n, az + (bz - az) * k / n) }

describe('people wear paths', () => {
    test('once over the grass hardly shows; often it is short, then bare; beside the way nothing happens', () => {
        const {wear, worn} = field(), seen: number[] = []
        for (let k = 1; k <= 120; k++) { walk(wear, [-10, 0], [10, 0]); if ([1, 15, 120].includes(k)) seen.push(Math.max(worn(0, 0), worn(0.5, 0), worn(0.25, 0))) }
        expect(seen[0]).toBeLessThan(10)
        expect(seen[1]).toBeGreaterThan(30)
        expect(seen[1]).toBeLessThan(82)
        expect(seen[2]).toBeGreaterThan(165)
        expect([worn(0, 1.5), worn(0, -1.5)]).toEqual([0, 0])
    })
    test('it grows over again, slowly; not in winter, and not while time stands', () => {
        const {wear, worn} = field()
        for (let k = 0; k < 120; k++) walk(wear, [-10, 0], [10, 0])
        const was = worn(0, 0), pass = (seconds: number) => { for (let k = 0; k < seconds * 4; k++) wear.pass(0.25) }
        wear.pass(0)
        wear.sky = {snow: 1, falls: 0, wet: 0, grows: 0}
        pass(600)
        expect(worn(0, 0)).toBe(was)
        wear.sky = {snow: 0, falls: 0, wet: 0, grows: 1}
        pass(300)
        expect(was - worn(0, 0)).toBeGreaterThan(300 * GROWS * 0.8)
        expect(was - worn(0, 0)).toBeLessThan(300 * GROWS * 1.2)
        pass(5000)
        expect(worn(0, 0)).toBe(0)
        expect(wear.tread.busy).toBe(0)
    })
    test('a road is not worn, and has no prints; the earth beside it is', () => {
        const {wear, s, worn} = field()
        for (let z = -8; z <= 8; z += 0.5) s.dab('road', 0, z, 3)
        for (let k = 0; k < 60; k++) { walk(wear, [0, -8], [0, 8]); walk(wear, [3, -8], [3, 8]) }
        expect(Math.max(...[...s.feet.subarray(128 * SIDE + 124, 128 * SIDE + 133)])).toBe(0)
        expect(worn(0, 0)).toBe(215)
        expect(worn(3, 0)).toBeGreaterThan(80)
    })
    test('who was set down elsewhere by hand did not walk there', () => {
        const {wear, s} = field()
        wear.goes(1, 'foot', -20, 0)
        wear.goes(1, 'foot', 20, 0)
        expect(s.feet.every(v => v === 0)).toBe(true)
    })
    test('in the game: with each step that is taken, none while time stands', () => {
        const {wear, s} = field(), f = {wear, time: {hour: 11, season: 1.5}, pass: (dt: number, sky: Wear['sky']) => { wear.sky = sky; wear.pass(dt) }}, steps = new Steps(f as never), p = {id: 5, kind: 'villager', x: -5, z: 0}, state = {people: [p], foes: [], sources: []} as never
        for (let k = 0; k < 60; k++) { p.x = -5 + k * 0.15; steps.go(state, 0, 0) }
        expect(s.feet.some(v => v)).toBe(false)
        for (let k = 0; k < 60; k++) { p.x = -5 + k * 0.15; steps.go(state, 0.1, 0) }
        expect(s.feet.some(v => v)).toBe(true)
    })
})
describe('kept with a game', () => {
    test('small, and nearly as it was; a land nobody walked on is not written down; a game of before opens', () => {
        const {wear, s} = field()
        expect(keepTread(s)).toBeUndefined()
        for (let k = 0; k < 80; k++) { walk(wear, [-28, -20], [25, 18]); walk(wear, [-10, 28], [12, -28]) }
        const kept = keepTread(s)!, to = field()
        expect(kept.length).toBeLessThan(6000)
        readTread(to.s, kept)
        let off = 0, n = 0
        s.feet.forEach((v, k) => { if (v || to.s.feet[k]) { off += Math.abs(v - to.s.feet[k]); n++ } })
        expect(off / n).toBeLessThan(6)
        expect(keepTread(to.s)).toBe(kept)
        readTread(to.s, undefined)
        expect(to.s.feet.every(v => !v)).toBe(true)
    })
    test('the same land made again still has its paths; another has none', () => {
        const wear = new Wear(25.6), {s} = field(wear)
        for (let k = 0; k < 40; k++) walk(wear, [-10, 0], [10, 0])
        const again = new GroundState(land() as never)
        expect(wear.land(again, 'here')).toBe(false)
        wear.made(again)
        expect(again.feet).toEqual(s.feet)
        expect(again.data[(128 * SIDE + 128) * 4 + 2]).toBe(s.data[(128 * SIDE + 128) * 4 + 2])
        const other = new GroundState(land() as never)
        expect(wear.land(other, 'there')).toBe(true)
        expect(other.feet.some(v => v)).toBe(false)
    })
})
describe('prints and ruts', () => {
    const marks = () => { const m = new Marks(25.6); m.look(0, 0, 1); return m }, all = (m: Marks) => { for (let k = 0; k < 400; k++) m.step(() => true) }
    test('a foot is pressed in, its rim is pushed up, beside it all is as it was', () => {
        const m = marks()
        m.add(FOOT, 1, 1, 0, SNOW)
        expect(m.depth(1, 1.045)).toBeGreaterThan(0.9)
        expect(m.depth(1 + 0.085, 1.045)).toBeLessThan(0)
        expect(m.depth(1.4, 1)).toBe(0)
    })
    test('two wheels, two ruts', () => {
        const {wear} = field()
        wear.marks.look(0, 0, 1)
        wear.sky = {snow: 1, falls: 0, wet: 0, grows: 0}
        walk(wear, [0, -6], [0, 6], 'wheel')
        for (const z of [-3, 0.1, 2.7]) expect([-0.62, 0, 0.62].map(x => wear.marks.depth(x, z) > 0.8)).toEqual([true, false, true])
    })
    test('they are there again when one comes back', () => {
        const m = marks()
        m.add(FOOT, 1, 1, 0, SNOW)
        m.look(80, 80, 1); all(m)
        // (the same dot of the picture shows another part of the land now)
        expect(m.depth(1, 1.045)).toBe(0)
        m.look(0, 0, 1); all(m)
        expect(m.depth(1, 1.045)).toBeGreaterThan(0.9)
    })
    test('sand forgets soon, mud when it has dried, snow when new snow falls; none of them while time stands', () => {
        const after = (on: number, seconds: number, sky: Partial<Wear['sky']>) => { const {wear} = field(), m = wear.marks; m.look(0, 0, 1); wear.sky = {snow: 0, falls: 0, wet: 0, grows: 0, ...sky}; m.add(FOOT, 1, 1, 0, on); for (let k = 0; k < seconds; k++) wear.pass(1); all(m); return m.depth(1, 1.045) }
        expect(after(SAND, 10, {})).toBeGreaterThan(0.9)
        expect(after(SAND, 90, {})).toBe(0)
        expect(after(EARTH, 90, {wet: 1})).toBeGreaterThan(0.9)
        expect(after(EARTH, 90, {})).toBe(0)
        expect(after(SNOW, 90, {snow: 1})).toBeGreaterThan(0.9)
        expect(after(SNOW, 90, {snow: 1, falls: 1})).toBe(0)
        expect(after(SAND, 0, {})).toBeGreaterThan(0.9)
    })
    test('the oldest go when there are too many', () => {
        const m = marks()
        m.add(WHEEL, 0, 0, 0, SNOW, 0.4)
        for (let k = 0; k < 16384; k++) m.add(FOOT, 5 + k % 60 * 0.05, 5 + Math.floor(k / 60) * 0.01, 0, SNOW)
        m.look(80, 80, 1); all(m); m.look(0, 0, 1); all(m)
        expect(m.depth(0, -0.2)).toBe(0)
        // (and on one busy place the newest are there: 16383 lies at 5.15, 7.73)
        expect(m.depth(5.15, 7.775)).toBeGreaterThan(0.9)
    })
})
describe('the brushes', () => {
    const line = (tool: Stroke['tool'], wide = 3, x = 0): Stroke => ({tool, wide, at: Array.from({length: 21}, (_, k) => [x, -6 + k * 0.6]).flat()})
    test('each can be taken back exactly, what feet did too, and done again the same', () => {
        const {wear, s} = field(), shot = () => [s.data.slice(), s.feet.slice(), JSON.stringify([...wear.marks.stay])], strokes = [line('wear'), line('ruts', 3, 1), line('wipe', 2)]
        for (let k = 0; k < 40; k++) walk(wear, [-10, 0], [10, 0])
        const was = [shot()]
        for (const t of strokes) { wear.stroke(t, true); was.push(shot()) }
        expect(was[1]).not.toEqual(was[0])
        expect(was[2][2]).not.toBe('[]')
        for (const t of [...strokes].reverse()) { expect(wear.back(t)).not.toBeNull(); was.pop(); expect(shot()).toEqual(was.at(-1)) }
        for (const t of strokes) wear.stroke(t, true)
        const all = shot()
        // (and so when the land is made again from what was done to it)
        const again = new GroundState(land() as never)
        wear.land(again, 'here')
        for (const t of strokes) wear.stroke(t, false)
        wear.made(again)
        expect(again.data).toEqual(all[0])
    })
    test('wiping takes feet and ruts away, and leaves a road and a yard', () => {
        const {wear, s, worn} = field()
        for (let x = -6; x <= 6; x += 0.5) s.dab('road', x, 4, 2)
        s.yard(0, -4, 4, 4)
        for (let k = 0; k < 90; k++) walk(wear, [-10, 0], [10, 0])
        wear.stroke(line('ruts'), true)
        wear.stroke(line('wipe', 5), true)
        expect([worn(0, 0), worn(0.5, 1), worn(0, 4), worn(0, -4)]).toEqual([0, 0, 215, 235])
        expect(worn(8, 0)).toBeGreaterThan(100)
        expect([...wear.marks.stay.values()].flat().filter(o => Math.hypot(o.x, o.z) < 2)).toEqual([])
    })
})
