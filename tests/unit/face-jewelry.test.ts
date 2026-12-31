import {expect, it} from 'vitest'
import {earCuff} from '../../plugins/character-creator/src/face/jewelry'

const mm = 1e-3, ear = [0.08, 0, -0.005]
/** An ear as a plate that stands off the head to the back, 60 mm high, with its rim 20 mm out */
const plate = (side: number) => Array.from({length: 121}, (_, i) => Array.from({length: 21}, (__, k) => [side * (0.07 + 0.02 * k / 20), (i - 60) * 0.5 * mm, -0.005 - 0.01 * k / 20])).flat(2)

it.each([1, -1] as const)('an ear cuff goes around the rim of the ear, side %i', side => {
    const g = earCuff(plate(side), [side * ear[0], ear[1], ear[2]], side), box = (g.computeBoundingBox(), g.boundingBox!)
    // the rim is in it, with metal outside of it
    expect(box.containsPoint({x: side * 0.09, y: 0, z: -0.015} as any)).toBe(true)
    expect(Math.max(box.max.x * side, box.min.x * side)).toBeGreaterThan(0.0905)
    expect(box.max.y - box.min.y).toBeLessThan(9 * mm)
    // its faces look outwards
    const p = g.attributes.position.array, n = g.attributes.normal.array, [a, b, c] = Array.from(g.index!.array.slice(300, 303)).map(i => [0, 1, 2].map(k => p[3 * i + k])), u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k])
    const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], i = g.index!.array[300]
    expect(face.reduce((s, w, k) => s + w * n[3 * i + k], 0)).toBeGreaterThan(0)
})
