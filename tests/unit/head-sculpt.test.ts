import {describe, expect, it} from 'vitest'
import {Ray, Vector3} from 'three'
import {applyStencils, HeadCage, linesOfAge, subdivide, SculptHead} from '../../plugins/character-creator/src/sculpt'

const N = 12
/** A cube blown up to a ball, 10 cm wide: quads, the same on both sides of x = 0 */
function ball() {
    const at = new Map<string, number>(), points: number[] = [], quads: number[] = [], uvs: number[] = []
    const point = (v: number[]) => {
        const l = Math.hypot(...v), p = v.map(c => 0.1 * c / l), k = p.map(c => Math.round(1e7 * c)).join()
        if (!at.has(k)) {
            at.set(k, points.length / 3)
            points.push(...p)
        }
        return at.get(k)!
    }
    const sides: ((a: number, b: number) => number[])[] = [(a, b) => [a, b, 1], (a, b) => [-a, b, -1], (a, b) => [1, b, -a], (a, b) => [-1, b, a], (a, b) => [a, 1, -b], (a, b) => [a, -1, b]]
    sides.forEach((side, s) => {
        for (let i = 0; i < N; i++) {
            for (let j = 0; j < N; j++) {
                for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]) {
                    quads.push(point(side(2 * a / N - 1, 2 * b / N - 1)))
                    uvs.push((s + a / N) / 6, b / N)
                }
            }
        }
    })
    const mirror = Array.from({length: points.length / 3}, (_, i) => at.get([-points[3 * i], points[3 * i + 1], points[3 * i + 2]].map(c => Math.round(1e7 * c)).join().replace(/-0(?=,|$)/g, '0'))
        ?? at.get([-points[3 * i], points[3 * i + 1], points[3 * i + 2]].map(c => Math.round(1e7 * c)).join())!)
    return {points: new Float32Array(points), quads: new Uint32Array(quads), uvs: new Float32Array(uvs), mirror: new Uint32Array(mirror)}
}
/** A head model of a ball. Each of its numbers pushes a soft bump out, somewhere */
function model() {
    const b = ball(), n = b.points.length / 3, count = 60, modes = new Int8Array(3 * n * count)
    for (let k = 0; k < count; k++) {
        const y = 1 - 2 * (k + 0.5) / count, r = Math.sqrt(1 - y * y), f = 2.399963 * k, c = [0.1 * r * Math.cos(f), 0.1 * y, 0.1 * r * Math.sin(f)]
        for (let i = 0; i < n; i++) {
            const p = [0, 1, 2].map(a => b.points[3 * i + a]), w = Math.exp(-0.5 * (Math.hypot(...p.map((v, a) => v - c[a])) / 0.03) ** 2)
            for (let a = 0; a < 3; a++) modes[3 * (n * k + i) + a] = Math.round(127 * w * p[a] / 0.1)
        }
    }
    const names = ['forehead', 'brow', 'temple', 'infraorbital', 'cheek', 'nose', 'upper_lip', 'lower_lip', 'chin']
    const heights = [0.07, 0.045, 0.05, 0.02, -0.01, 0, -0.03, -0.038, -0.07], regions = new Uint32Array(n)
    names.forEach((_, k) => { for (let i = 0; i < n; i++) if (b.points[3 * i + 2] > 0.03 && Math.abs(b.points[3 * i + 1] - heights[k]) < 0.012) regions[i] |= 1 << k })
    return new HeadCage({
        version: 1, license: '', points: n, quads: b.quads.length / 4, modes: {count, scale: new Array(count).fill(0.004)}, regions: names, sliders: ['wide'], expressions: ['up'], expressionScale: [0.01],
        eyes: [-1, 1].map(s => ({center: [0.03 * s, 0.02, 0.08], radius: 0.012, modes: new Array(count).fill([0, 0, 0])})),
    }, {
        points: b.points.buffer, quads: Uint16Array.from(b.quads).buffer, uvs: Uint16Array.from(b.uvs, v => v * 65535).buffer, mirror: Uint16Array.from(b.mirror).buffer, modes: modes.buffer,
        expressions: Int8Array.from({length: 3 * n}, (_, i) => i % 3 === 1 ? 127 : 0).buffer, regions: regions.buffer, sliders: Float32Array.from({length: count}, (_, i) => i ? 0 : 1).buffer,
    } as any)
}
const at = (h: SculptHead, x: number, y: number) => h.hit(new Ray(new Vector3(x, y, 1), new Vector3(0, 0, -1)))!
const place = (h: SculptHead, v: number) => new Vector3().fromArray((h as any)._position, 3 * v)

describe('subdivide', () => {
    const b = ball(), n = b.points.length / 3, one = subdivide({...b, points: n})
    it('makes four quads of each, in order, with the same UVs at the corners', () => {
        expect(one.quads.length).toBe(4 * b.quads.length)
        expect(one.points).toBe(n + 2 * b.quads.length / 4 + b.quads.length / 4) // a closed mesh of quads has two edges for each
        for (const q of [0, 5, 100]) for (let i = 0; i < 4; i++) expect(one.quads[4 * (4 * q + i)]).toBe(b.quads[4 * q + i])
        for (const q of [0, 5, 100]) for (let i = 0; i < 4; i++) expect(one.uvs![8 * (4 * q + i)]).toBeCloseTo(b.uvs[8 * q + 2 * i], 6)
    })
    it('mixes points with shares that add up to one, so moving all moves all', () => {
        const {start, weight} = one.stencils
        for (let i = 0; i < one.points; i++) expect(weight.subarray(start[i], start[i + 1]).reduce((a, w) => a + w, 0)).toBeCloseTo(1, 5)
        const here = applyStencils(one.stencils, b.points, new Float32Array(3 * one.points)), there = applyStencils(one.stencils, b.points.map(v => v + 1), new Float32Array(3 * one.points))
        for (let i = 0; i < here.length; i += 97) expect(there[i] - here[i]).toBeCloseTo(1, 5)
    })
    it('knows the other side of each new point', () => {
        const p = applyStencils(one.stencils, b.points, new Float32Array(3 * one.points))
        for (let i = 0; i < one.points; i += 7) {
            const m = one.mirror![i]
            expect(p[3 * m]).toBeCloseTo(-p[3 * i], 5)
            expect(p[3 * m + 1]).toBeCloseTo(p[3 * i + 1], 5)
        }
    })
    it('keeps the straight edge of a flat sheet', () => {
        // 2 x 2 quads
        const sheet = subdivide({points: 9, quads: new Uint32Array([0, 1, 4, 3, 1, 2, 5, 4, 3, 4, 7, 6, 4, 5, 8, 7])}), p = applyStencils(sheet.stencils, Array.from({length: 9}, (_, i) => [i % 3, Math.floor(i / 3), 0]).flat(), new Float32Array(3 * sheet.points))
        expect(p[2]).toBe(0)
        expect(Math.min(...Array.from({length: sheet.points}, (_, i) => p[3 * i]))).toBeCloseTo(0.0, 5)
        expect([p[12], p[13]]).toEqual([1, 1])
    })
})

describe('SculptHead', () => {
    const m = model()
    it('pulls a place to the hand and leaves what is far away', () => {
        const h = new SculptHead(m), hit = at(h, 0.02, 0.01), far = at(h, 0.0, -0.08), before = [hit, far].map(x => place(h, x.vertex))
        expect(hit.point.distanceTo(place(h, hit.vertex))).toBeLessThan(0.004)
        h.modes = h.pull(hit, false)(0, 0, 0.004)
        h.update()
        expect(place(h, hit.vertex).z - before[0].z).toBeGreaterThan(0.0025)
        expect(place(h, far.vertex).distanceTo(before[1])).toBeLessThan(0.0006)
    })
    it('pulls both sides alike, and does not go beyond what people are like', () => {
        const h = new SculptHead(m), hit = at(h, 0.05, 0.01), other = h.mirrored(hit)
        expect(other.point.x).toBeCloseTo(-place(h, hit.vertex).x, 4)
        const pull = h.pull(hit, true)
        h.modes = pull(0.001, 0, 0.003)
        h.update()
        expect(place(h, hit.vertex).z).toBeCloseTo(place(h, other.vertex).z, 3)
        expect(HeadCage.Unusual(pull(0.2, 0.2, 0.4))).toBeLessThanOrEqual(1.7501)
        expect(HeadCage.Unusual(pull(0.2, 0.2, 0.4))).toBeGreaterThan(1.7)
    })
    it('builds clay under the brush only, on both sides, and takes it away again', () => {
        const h = new SculptHead(m), hit = at(h, 0.04, 0.03), side = h.mirrored(hit), far = at(h, 0, -0.06), was = [hit, side, far].map(x => place(h, x.vertex).length())
        for (let i = 0; i < 5; i++) h.dab('build', hit, {radius: 0.015, strength: 1})
        const now = [hit, side, far].map(x => place(h, x.vertex).length())
        expect(now[0] - was[0]).toBeGreaterThan(0.002)
        expect(now[1] - was[1]).toBeGreaterThan(0.002)
        expect(now[2]).toBe(was[2])
        for (let i = 0; i < 60; i++) h.dab('erase', hit, {radius: 0.03, strength: 1})
        expect(place(h, hit.vertex).length() - was[0]).toBeLessThan(1e-4)
    })
    it('keeps the clay on the skin when the person changes, and brings a state back', () => {
        const h = new SculptHead(m), hit = at(h, 0.04, 0.03), flat = new SculptHead(m), before = h.state
        for (let i = 0; i < 5; i++) h.dab('build', hit, {radius: 0.015, strength: 1})
        h.modes = flat.modes = SculptHead.RandomModes(m, 3)
        h.update()
        flat.update()
        const high = place(h, hit.vertex).sub(place(flat, hit.vertex))
        expect(high.length()).toBeGreaterThan(0.002)
        expect(high.normalize().dot(new Vector3().fromArray((flat as any)._smoothNormal, 3 * hit.vertex))).toBeGreaterThan(0.9)
        const after = h.state
        expect(h.state.clay).toBe(after.clay) // nothing changed: not copied again
        h.state = before
        expect(place(h, hit.vertex).distanceTo(place(new SculptHead(m), hit.vertex))).toBe(0)
        h.state = after
        expect(place(h, hit.vertex).distanceTo(place(flat, hit.vertex))).toBeGreaterThan(0.002)
    })
    it('finds clay that was pulled far out, and has bounds that hold it', () => {
        const h = new SculptHead(model()), hit = at(h, 0, 0), far = hit.point.z + 0.1
        h.grab(hit, {radius: 0.02, strength: 1})(new Vector3(0, 0, 0.1))
        expect(at(h, 0, 0).point.z).toBeCloseTo(far, 2)
        expect(h.geometry.boundingSphere!.containsPoint(new Vector3(0, 0, far - 1e-3))).toBe(true)
        // from the side, where the ray meets only what was pulled
        const side = h.hit(new Ray(new Vector3(1, hit.point.y, hit.point.z + 0.05), new Vector3(-1, 0, 0)))!
        expect(side.point.x).toBeGreaterThan(0)
        expect(side.point.x).toBeLessThan(0.02)
    })

    it('has the normals of the whole mesh after a dab', () => {
        const h = new SculptHead(m), n = (h as any)._normal as Float32Array
        h.dab('crease', at(h, 0.03, 0.02), {radius: 0.02, strength: 1})
        h.grab(at(h, 0.0, 0.05), {radius: 0.02, strength: 1})(new Vector3(0, 0.004, 0.004))
        const quick = n.slice()
        h.update()
        for (let i = 0; i < n.length; i += 31) expect(quick[i]).toBeCloseTo(n[i], 5)
    })
    it('gets more lines with age', () => {
        const at30 = linesOfAge(30), at80 = linesOfAge(80), h = new SculptHead(m), smooth = (h as any)._position.slice()
        for (const k of Object.keys(at80) as (keyof typeof at80)[]) expect(at80[k]).toBeGreaterThan(at30[k])
        h.lines = at80
        h.update()
        const moved = (h as any)._position.reduce((s: number, v: number, i: number) => Math.max(s, Math.abs(v - smooth[i])), 0)
        expect(moved).toBeGreaterThan(0.0003)
        expect(moved).toBeLessThan(0.02)
    })
})
