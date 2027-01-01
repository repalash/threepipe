/** All there is many of, drawn at once (examples/grammar-rts/field/many.ts), and whole things in it (items/stands.ts). */
import {describe, expect, test, vi} from 'vitest'
import {BoxGeometry, type BufferGeometry, Matrix4, PerspectiveCamera} from 'three'

vi.stubGlobal('window', globalThis)
const {PhysicalMaterial} = await import('threepipe')
const {dressMaterial, KIND} = await import('../../../examples/grammar-rts/looklab/style.js')
const {corner, Many, PIECE, rowsOf} = await import('../../../examples/grammar-rts/field/many.js')
const {moves, stuffOf, SWAYS, UNIFORMS} = await import('../../../examples/grammar-rts/looklab/stuff.js')
const {life} = await import('../../../examples/grammar-rts/things/life.js')
const {Stands} = await import('../../../examples/grammar-rts/items/stands.js')

const paint = (clean: string, more = {}) => { const m = new PhysicalMaterial(more); dressMaterial(m as any, {kind: KIND.painted, clean}); return m }
const wood = paint('#aa7744'), stone = paint('#999999')
/** a card that takes what it is given, and keeps only how many dots of shapes that were */
const sent: number[] = []
const card = {properties: {get: () => ({})}, state: {bindTexture: () => 0}, initTexture: () => 0, getContext: () => ({pixelStorei: () => 0, texSubImage2D: (...a: any[]) => { sent.push(a[4] * a[5]) }})} as any
const eye = (x: number, y: number, z: number, at: [number, number, number] = [0, 0, 0]) => { const c = new PerspectiveCamera(20, 2, 1, 5000); c.position.set(x, y, z); c.lookAt(...at); c.updateMatrixWorld(); c.updateProjectionMatrix(); return c }
const many = () => { const m = new Many(); m.sun = {x: 0.6, y: 0.7, z: 0}; return m }
const box = (n = 1) => new BoxGeometry(1, 1, 1, n, n, n)
const at = (x: number, y = 0, z = 0) => new Matrix4().makeTranslation(x, y, z).toArray()
/** how many pieces are drawn, and of how many the shadow */
const drawn = (m: InstanceType<typeof Many>) => m.holds.pieces.reduce((s, [a, b]) => [s[0] + a, s[1] + b], [0, 0])

describe('what each material is in the one for all', () => {
    test('the same row each time, another for another; seen from both sides is another way', () => {
        expect(stuffOf(wood)).toBe(stuffOf(wood))
        expect(stuffOf(wood)!.row).not.toBe(stuffOf(stone)!.row)
        expect(stuffOf(wood)!.way).toBe('front')
        expect(stuffOf(paint('#ffffff', {side: 2}))!.way).toBe('double')
    })
    test('what the look does not know, or lets light through, is drawn by itself', () => {
        expect(stuffOf(new PhysicalMaterial())).toBeNull()
        expect(stuffOf(paint('#ffffff', {transparent: true}))).toBeNull()
        expect(stuffOf(paint('#ffffff', {transmission: 1}))).toBeNull()
    })
})
test('a corner is kept to a few tenths of a millimetre, its row whole', () => {
    const o = new Uint32Array(4)
    corner(o, 0, 3.21, -4.5, 9.99, 0, 1, 0, 1.25, -3.5, 0.5, 1, 1.5, 300, 10)
    const q = (v: number) => (v / 32767.5 - 1) * 10
    expect(q(o[0] & 65535)).toBeCloseTo(3.21, 3)
    expect(q(o[0] >>> 16)).toBeCloseTo(-4.5, 3)
    expect(q((o[1] & 32767) * 2)).toBeCloseTo(9.99, 2)
    expect((o[3] >>> 24) + ((o[1] >>> 15 & 1) << 8)).toBe(300)
    expect(((o[2] & 65535) / 32767.5 - 1) * 16).toBeCloseTo(1.25, 3)
    expect(((o[2] >>> 16) / 32767.5 - 1) * 16).toBeCloseTo(-3.5, 3)
})

test('what lives in gardens says so in its row; a number that is none is so small that it counts as none', () => {
    const m = life(), {row, way} = stuffOf(m)!, out = new Uint32Array(4), read = (v: number) => (v / 32767.5 - 1) * 16
    expect(moves(m)).toBe(true)
    expect(moves(wood)).toBe(false)
    expect(way).toBe('double')
    expect((UNIFORMS.stuffRows.value.image.data as Float32Array)[(row * 9 + 7) * 4 + 3] % 10).toBe(SWAYS.garden)
    corner(out, 0, 0, 0, 0, 0, 1, 0, 0.42, 0, 1, 1, 1, row, 1)
    expect(read(out[2] & 65535)).toBeCloseTo(0.42, 3)
    // (it is not 0: the shader takes what is under a thousandth for none, field/many.ts)
    expect(read(out[2] >>> 16)).not.toBe(0)
    expect(Math.abs(read(out[2] >>> 16))).toBeLessThan(0.001)
})
describe('many things', () => {
    test('each as simple as it is far off, and not at all from where nothing of it is seen', () => {
        const m = many(), l = m.layer('a'), kind = m.kind([[{geometry: box(8), material: wood}], [{geometry: box(), material: wood}]])!
        const near = Math.ceil(8 * 8 * 12 * 3 / PIECE)
        l.set('q', [{kind, at: at(0)}, {kind, at: at(0, 0, -100)}, {kind, at: at(0, 0, -60), most: 90}], [50, Infinity])
        m.update(eye(0, 0, 40), card)
        expect(drawn(m)[0]).toBe(near + 1)
        m.update(eye(0, 0, 20), card)
        expect(drawn(m)[0]).toBe(near + 2)
        l.on = false
        expect(m.update(eye(0, 0, 20), card)).toBe(true)
        expect(drawn(m)).toEqual([0, 0])
    })
    test('while nothing moves nothing is worked out again', () => {
        const m = many(), l = m.layer('a'), kind = m.kind([[{geometry: box(), material: wood}]])!
        l.set('q', [{kind, at: at(0)}], [Infinity])
        expect(m.update(eye(0, 0, 40), card)).toBe(true)
        expect(m.update(eye(0, 0, 40), card)).toBe(false)
        l.set('q', [{kind, at: at(1)}], [Infinity])
        expect(m.update(eye(0, 0, 40), card)).toBe(true)
    })
    test('of what stands beside the picture only the shadow is drawn, if it falls into it', () => {
        const m = many(), l = m.layer('a'), kind = m.kind([[{geometry: box(), material: wood}]])!, look = eye(0, 100, 0.01)
        // (the picture is some 70 m wide and 35 high; the sun stands to the right: shadows go to the left)
        l.set('right', [{kind, at: new Matrix4().makeScale(12, 12, 12).setPosition(44, 6, 0).toArray()}], [Infinity])
        m.update(look, card)
        expect(drawn(m)).toEqual([0, 1])
        l.set('right', [{kind, at: new Matrix4().makeScale(12, 12, 12).setPosition(-46, 6, 0).toArray()}], [Infinity])
        m.update(look, card)
        expect(drawn(m)).toEqual([0, 0])
    })
    test('one that is moved changes its own place, and no other', () => {
        const m = many(), l = m.layer('a'), kind = m.kind([[{geometry: box(), material: wood}]])!
        l.set('a', [{kind, at: at(1)}, {kind, at: at(2)}], [Infinity])
        l.set('b', [{kind, at: at(3)}], [Infinity])
        const places = () => [...(m as any)._places.data as Float32Array], was = places()
        l.set('b', [{kind, at: at(9)}], [Infinity])
        const is = places(), other = was.flatMap((v, k) => v === is[k] ? [] : [k])
        expect(other).toEqual([2 * 16 + 3])
        // (and lifted by the ground)
        l.lift([0, -1, 1.5, 1], () => 5)
        expect(places().flatMap((v, k) => v === is[k] ? [] : [k])).toEqual([7])
        // what is gone gives its place to the next
        l.set('a', [], [])
        l.set('c', [{kind, at: at(4)}, {kind, at: at(5)}], [Infinity])
        expect(m.holds.places).toBe(3)
    })
    test('a shape of two materials, and the same shape twice, take the room they need and no more', () => {
        const m = many(), g = box(8), one = Math.ceil(8 * 8 * 12 * 3 / PIECE)
        m.kind([[{geometry: g, material: wood}], [{geometry: g, material: wood}]])
        expect(m.holds.corners).toBe(one * PIECE)
    })
})

describe('whole things', () => {
    const piece = (geometry: BufferGeometry, material: any, matrix = new Matrix4()) => ({id: 'p', geometry, material, matrix, box: geometry.boundingBox ?? (geometry.computeBoundingBox(), geometry.boundingBox!.clone().applyMatrix4(matrix)), when: 0})
    const house = (wide = 8) => ({pieces: [piece(new BoxGeometry(wide, 5, 6, 20, 12, 15), wood), piece(new BoxGeometry(wide, 0.5, 6), stone, new Matrix4().makeTranslation(0, 3, 0))], high: 5})
    const all = (m: InstanceType<typeof Many>) => { for (let n = 0; n < 500 && m.waits; n++) m.work(20); expect(m.waits).toBe(false) }
    test('its shapes are laid down when somebody looks, each distance by itself', () => {
        const m = many(), s = new Stands(m, 'houses')
        expect(s.set('1', house(), new Matrix4())).toBe(false)
        m.update(eye(0, 20, 60), card)
        expect(drawn(m)[0]).toBe(0)
        all(m)
        m.update(eye(0, 20, 60), card)
        const [near] = drawn(m), room = m.holds.corners
        expect(near).toBeGreaterThan(20)
        // (from far off: the near one, till the simple one is there)
        m.update(eye(0, 200, 800), card)
        expect(drawn(m)[0]).toBe(near)
        all(m)
        m.update(eye(0, 200, 800), card)
        // (a flat wall keeps a corner every 60 cm)
        expect(drawn(m)[0]).toBeLessThan(near / 2)
        expect(m.holds.corners).toBeGreaterThan(room)
    })
    test('two that look alike are laid down once; the last that goes takes its shapes with it', () => {
        const m = many(), s = new Stands(m, 'houses'), one = house()
        s.set('1', one, new Matrix4())
        s.set('2', one, new Matrix4().makeTranslation(20, 0, 0))
        m.update(eye(0, 20, 60), card)
        all(m)
        const room = m.holds.corners
        s.set('3', one, new Matrix4().makeTranslation(-20, 0, 0))
        m.update(eye(0, 20, 60), card)
        all(m)
        expect(m.holds.corners).toBe(room)
        s.take('1')
        s.take('2')
        expect(m.holds.corners).toBe(room)
        s.take('3')
        expect(m.holds).toMatchObject({corners: 0, places: 0})
    })
    test('when there is no more room, what is not in the picture goes first, and comes again when one looks', () => {
        const m = many(), s = new Stands(m, 'houses'), look = (x: number) => { m.update(eye(x, 20, 60, [x, 0, 0]), card); all(m); m.update(eye(x, 20, 60, [x, 0, 0]), card); return drawn(m)[0] }
        // (a card with room for hardly more than two of them)
        const one = Math.ceil(2 * (20 * 15 + 20 * 12 + 15 * 12) * 2 * 3 / PIECE) + 1, take = (m as any)._take.bind(m)
        ;(m as any)._take = (n: number) => m.holds.corners / PIECE + n > one * 2.6 ? null : take(n)
        for (let k = 0; k < 5; k++) s.set(String(k), house(8 + k / 10), new Matrix4().makeTranslation(k * 300, 0, 0))
        const near = look(0)
        expect(near).toBeGreaterThan(one - 2)
        for (const k of [1, 2, 3, 4, 0]) expect(look(k * 300)).toBeGreaterThan(one - 2)
        expect(m.holds.corners).toBeLessThanOrEqual(one * 2.6 * PIECE)
    })
    test('one that looks another way now is asked for before it takes the place', () => {
        const m = many(), s = new Stands(m, 'houses'), was = house(), now = house(11)
        s.set('1', was, new Matrix4())
        m.update(eye(0, 20, 60), card)
        all(m)
        expect(s.ahead(now, 60, true)).toBe(false)
        expect(s.of('1')).toBe(was)
        all(m)
        expect(s.ahead(now, 60, true)).toBe(true)
        expect(s.set('1', now, new Matrix4())).toBe(true)
    })
    test('work is done in slices: one call does not take much longer than it is given', () => {
        const m = many(), s = new Stands(m, 'houses'), big = {pieces: Array.from({length: 30}, (_, k) => piece(new BoxGeometry(6, 5, 6, 30, 30, 30), wood, new Matrix4().makeTranslation(k, 0, 0))), high: 5}
        s.set('1', big, new Matrix4())
        m.update(eye(0, 200, 800), card)
        let calls = 0
        while (m.waits && calls < 2000) { m.work(1); calls++ }
        expect(calls).toBeGreaterThan(5)
    })
})

describe('what goes to the card', () => {
    test('corners in a row as few rectangles, each dot once', () => {
        for (const [first, n] of [[0, 96], [2040, 96], [5, 2048 * 3], [2048, 4096], [2047, 1]]) {
            const all = rowsOf(first, n, 2048), dots: number[] = []
            expect(all.length).toBeLessThanOrEqual(3)
            for (const [x, y, w, h, from] of all) { expect(x + w).toBeLessThanOrEqual(2048); for (let k = 0; k < w * h; k++) dots[from + k] = (y + Math.floor(k / w)) * 2048 + x + k % w }
            expect(dots).toEqual(Array.from({length: n}, (_, k) => first + k))
        }
    })
    test('when the card has lost all, what stands is laid again: small kinds at once, large ones when they are seen', () => {
        const m = many(), l = m.layer('t'), small = m.kind([[{geometry: box(), material: wood}], [{geometry: box(), material: wood}]])!, made: number[] = [], home = m.large(2, 1, function* (n) { made.push(n); yield; return [{geometry: box(3), material: stone}] })
        l.set('a', [{kind: small, at: at(0)}, {kind: home, at: at(4)}], [Infinity])
        const look = () => { m.update(eye(0, 20, 60), card); while (m.waits) m.work(5); m.update(eye(0, 20, 60.01 + made.length), card) }
        sent.length = 0
        look()
        const was = m.holds.corners
        expect(made).toEqual([0])
        // (to the last corner, and nothing twice)
        expect(sent.splice(0).reduce((a, b) => a + b)).toBe(was)
        m.lost()
        expect(small.levels.every(r => r?.length)).toBe(true)
        expect(home.levels).toEqual([null])
        look()
        expect(made).toEqual([0, 0])
        expect(m.holds.corners).toBe(was)
    })
})
test('a tree is there at once in its simplest shape, and has its finer ones when somebody comes near', () => {
    const m = many(), l = m.layer('t'), k = m.waiting([[{geometry: box(6), material: wood}], [{geometry: box(3), material: wood}], [{geometry: box(1), material: wood}]])!
    expect(k.levels.map(r => !!r)).toEqual([false, false, true])
    l.set('a', [{kind: k, at: at(0)}], [30, 100, Infinity])
    const look = (z: number) => { m.update(eye(0, 1, z), card); while (m.waits) m.work(5); m.update(eye(0, 1, z + 0.01), card) }
    m.update(eye(0, 1, 20), card)
    expect(drawn(m)[0]).toBeGreaterThan(0)
    look(300)
    expect(k.levels.map(r => !!r)).toEqual([false, false, true])
    look(20)
    expect(k.levels.map(r => !!r)).toEqual([true, false, true])
    m.lost()
    expect(k.levels.map(r => !!r)).toEqual([false, false, true])
})
