import {describe, expect, it} from 'vitest'
import {BoxGeometry, InstancedMesh, Matrix4, MeshBasicMaterial} from 'three'
import {ambientDirections, areaSamples, casterSphere, createHairGeometry} from '../../plugins/human/src'

describe('createHairGeometry', () => {
    // two strands: 3 points and 2 points
    const g = createHairGeometry({
        points: new Float32Array([0, 0, 0, 0, 1, 0, 0, 2, 0, 5, 0, 0, 5, 1, 0]),
        counts: [3, 2], radius: [0.1, 0.2], pigment: [1.3, 0, 0.3, 0.5],
    })
    const {points, strands} = g.userData.hair

    it('has one instance for each piece between two points, none between strands', () => {
        expect(g.instanceCount).toBe(3)
        // the strands are in a random order, the pieces of one strand stay together
        const a = Array.from(g.getAttribute('hairSegment').array), t = Array.from(g.getAttribute('uv').array)
        const pieces = [0, 1, 2].map(i => [a[2 * i], a[2 * i + 1], t[2 * i], t[2 * i + 1]]).sort((x, y) => x[0] - y[0])
        expect(pieces).toEqual([[0, 0, 0, 0.5], [1, 0, 0.5, 1], [3, 1, 0, 1]])
    })

    it('marks the ends of a strand with a negative width, so it never bends towards the next strand', () => {
        const w = [0, 1, 2, 3, 4].map(i => points.image.data[4 * i + 3])
        expect(w.map(Math.sign)).toEqual([-1, 1, -1, -1, -1])
    })

    it('keeps the radius and the pigment of each strand', () => {
        expect(strands.image.data[0]).toBeCloseTo(0.1)
        expect(strands.image.data[4]).toBeCloseTo(0.2)
        expect(Array.from(strands.image.data.slice(5, 7) as Float32Array).map(v => +v.toFixed(3))).toEqual([0.3, 0.5])
    })

    it('has bounds that hold all points', () => {
        expect(g.boundingSphere!.center.toArray()).toEqual([2.5, 1, 0])
        expect(g.boundingSphere!.radius).toBeCloseTo(Math.hypot(2.5, 1))
    })

    it('spreads the random number of the strands evenly: far away, only a share of them is drawn', () => {
        const n = 20000
        const many = createHairGeometry({points: new Float32Array(6 * n), counts: new Array(n).fill(2), radius: new Float32Array(n)})
        const bins = new Array(10).fill(0)
        for (let i = 0; i < n; i++) bins[Math.floor(many.userData.hair.strands.image.data[4 * i + 3] * 10)]++
        for (const b of bins) expect(Math.abs(b / n - 0.1)).toBeLessThan(0.01)
        // a sixth of them casts shadows, six times as wide
        expect(many.userData.hair.shadowSegments).toBe(Math.ceil(n / 6))
        expect(many.userData.hair.shadowWidth).toBeCloseTo(6, 2)
    })
})

describe('samples of the area light shadows', () => {
    it('stay on the light, around its middle, and move from frame to frame', () => {
        for (const aspect of [0.3, 1, 4]) {
            const s = areaSamples(12, aspect, 1)
            expect(s.length).toBe(12)
            for (const [x, y] of s) expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThanOrEqual(1)
            const mean = [0, 1].map(k => s.reduce((t, v) => t + v[k], 0) / s.length)
            expect(Math.hypot(...mean)).toBeLessThan(0.35)
            expect(areaSamples(12, aspect, 2)).not.toEqual(s)
        }
    })

    it('cover the whole sphere for the ambient light', () => {
        const d = ambientDirections(16, 1)
        expect(d.length).toBe(16)
        for (const v of d) expect(v.length()).toBeCloseTo(1, 5)
        const mean = d.reduce((t, v) => t.add(v), d[0].clone().set(0, 0, 0)).divideScalar(16)
        expect(mean.length()).toBeLessThan(0.15)
    })

    it('fit around all instances of a caster, not only its geometry', () => {
        const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), 2)
        mesh.setMatrixAt(0, new Matrix4().makeTranslation(-10, 0, 0))
        mesh.setMatrixAt(1, new Matrix4().makeTranslation(10, 0, 0))
        expect(casterSphere(mesh as any).radius).toBeGreaterThan(10)
    })
})
