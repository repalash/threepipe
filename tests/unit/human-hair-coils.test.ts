import {beforeAll, describe, expect, it} from 'vitest'
import {PlaneGeometry} from 'three'

let H: typeof import('../../plugins/human/src')
beforeAll(async() => { H = await import('../../plugins/human/src') })

const mm = 1e-3, coils = {radius: 2 * mm, stray: 0}
/** Hair 26 mm long on a patch of 40 by 40 mm that faces +z */
const patch = (more = {}) => H.growHair(new PlaneGeometry(40 * mm, 40 * mm, 8, 8) as any, {count: 2000, length: 26 * mm, lengthVariation: 0, points: 24, gravity: 0, coils: {...coils, ...more}, seed: 3})
const point = (p: Float32Array, i: number) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]]
const apart = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

describe('coils', () => {
    it('keep the length of the hair and its roots, and stay above the skin', () => {
        const {points: p, counts} = patch()
        let first = 0
        counts.forEach(n => {
            let length = 0
            for (let j = 1; j < n; j++) length += apart(point(p, first + j), point(p, first + j - 1))
            expect(length / mm).toBeGreaterThan(11) // those of a lock with few hairs are shorter
            expect(length / mm).toBeLessThan(33)
            expect(p[3 * first + 2]).toBeCloseTo(0, 6)
            for (let j = 2; j < n; j++) expect(p[3 * (first + j) + 2]).toBeGreaterThan(-0.5 * mm)
            first += n
        })
        const high = Math.max(...Array.from(p).filter((_, i) => i % 3 === 2))
        // two turns that lie on each other
        expect(high / mm).toBeGreaterThan(4)
        expect(high / mm).toBeLessThan(14)
    })

    it('hold the strands of a lock together, all along', () => {
        const near = ({points: p, counts}: ReturnType<typeof patch>) => {
            const n = counts[0], tips = Array.from(counts, (_, i) => point(p, i * n + n - 1))
            const d = tips.map((a, i) => tips.reduce((least, b, k) => k === i ? least : Math.min(least, apart(a, b)), Infinity)).sort((a, b) => a - b)
            return d[d.length >> 1]
        }
        // on their own they are spread out
        expect(near(patch())).toBeLessThan(0.6 * near(patch({stray: 1})))
    })

    it('are the same for the same seed', () => {
        expect(patch().points).toEqual(patch().points)
    })

    it('tell how many turns a strand makes', () => {
        expect(H.coilTurns(26 * mm, coils)).toBeCloseTo(26 / Math.hypot(2.6, 4 * Math.PI), 5)
    })
})

it('hair without a strand has no place and casts no shadow', () => {
    const none = H.growHair(new PlaneGeometry(1, 1) as any, {count: 0}), mesh = H.HairPlugin.CreateHair(none)
    expect(none.counts.length).toBe(0)
    expect(mesh.geometry.boundingSphere!.isEmpty()).toBe(true)
    expect(mesh.castShadow).toBe(false)
    expect(H.HairPlugin.CreateHair(patch()).castShadow).toBe(true)
})
