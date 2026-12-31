import {describe, expect, it} from 'vitest'
import {finish} from '../../plugins/human/src/utils/steps'
import {fitHaircut, readHaircut} from '../../plugins/character-creator/src/face/haircut'

/** Points on a ball with its normals: a head of 90 mm */
const ball = (r: number, up = 0) => {
    const places: number[] = [], normals: number[] = []
    for (let i = 0; i < 4000; i++) {
        const y = 1 - 2 * (i + 0.5) / 4000, a = i * 2.399963, s = Math.sqrt(1 - y * y), n = [s * Math.cos(a), y, s * Math.sin(a)]
        places.push(r * n[0], r * n[1] + up, r * n[2])
        normals.push(...n)
    }
    return {places: Float32Array.from(places), normals: Float32Array.from(normals)}
}
/** A file with strands of 4 points that go down on the right side of the ball, 10 mm away from it */
function file(count = 50) {
    const each = 4, low = [0, -0.1, -0.1], size = [0.2, 0.2, 0.2], b = new ArrayBuffer(40 + 4 * count + 6 * count * each)
    new Uint32Array(b, 0, 4).set([0x54554348, 1, count, each])
    new Float32Array(b, 16, 6).set([...low, ...size])
    new Uint32Array(b, 40, count).set(Array.from({length: count}, (_, i) => i))
    const p = new Uint16Array(b, 40 + 4 * count)
    for (let i = 0; i < count; i++) for (let j = 0; j < each; j++) {
        const a = 0.9 - 0.4 * j, z = (i / count - 0.5) * 0.06, r = 0.09 + (j ? 0.01 : 0), at = [r * Math.cos(a), r * Math.sin(a), z]
        at.forEach((v, k) => { p[3 * (i * each + j) + k] = Math.round((v - low[k]) / size[k] * 65535) })
    }
    return b
}
const far = (p: Float32Array, i: number, up = 0) => Math.hypot(p[3 * i], p[3 * i + 1] - up, p[3 * i + 2])

describe('a haircut', () => {
    it('is read from its file, and another file is not', () => {
        const cut = readHaircut(file())
        expect([cut.strands, cut.each, cut.triangles[7]]).toEqual([50, 4, 7])
        expect(cut.points[0]).toBeCloseTo(0.09 * Math.cos(0.9), 4)
        expect(() => readHaircut(new ArrayBuffer(64))).toThrow('not a haircut')
    })

    it('moves as a whole with a head, and stays out of a larger one', () => {
        const cut = readHaircut(file()), rest = ball(0.09).places
        const higher = ball(0.09, 0.02), moved = finish(fitHaircut(cut, {rest, now: higher.places, normal: higher.normals}))
        for (let i = 0; i < cut.points.length; i++) expect(moved.points[i]).toBeCloseTo(cut.points[i] + (i % 3 === 1 ? 0.02 : 0), 3)
        // as one that did not follow, and is 8 mm deep in the skin now
        const large = ball(0.108), out = finish(fitHaircut(cut, {rest: large.places, now: large.places, normal: large.normals}))
        for (let i = 0; i < 200; i++) if (i % 4 > 1) expect(far(out.points, i)).toBeGreaterThan(0.1095)
    })

    it('has fewer strands when one asks', () => {
        const head = ball(0.09), half = finish(fitHaircut(readHaircut(file()), {rest: head.places, now: head.places, normal: head.normals}, 0.5))
        expect([half.strands, half.points.length, half.triangles.length]).toEqual([25, 300, 25])
    })
})
