import {expect, it} from 'vitest'
import {funnelNeck} from '../../plugins/character-creator/src/face/top'

const AROUND = 160, AXIS = -0.02
/** A neck, 60 mm to the front and 50 to the sides, and a shirt that is a flat cone around it */
const ring = (rx: number, rz: number, y: number) => Array.from({length: AROUND}, (_, j) => [rx * Math.sin(2 * Math.PI * j / AROUND), y, rz * Math.cos(2 * Math.PI * j / AROUND) + AXIS]).flat()
const neck = Array.from({length: 40}, (_, i) => ring(0.05, 0.06, -0.16 + 0.0025 * i)).flat()
const shirt = Float32Array.from(Array.from({length: 20}, (_, i) => ring(0.08 + 0.01 * i, 0.08 + 0.01 * i, -0.15 - 0.004 * i)).flat())

it('a funnel neck goes around the neck with room, and on into the shirt', () => {
    const points = funnelNeck(shirt, neck, 3), rings = points.length / 3 / AROUND
    expect(Number.isInteger(rings)).toBe(true)
    let high = -1
    for (let i = 0; i < points.length; i += 3) {
        const [x, y, z] = points.slice(i, i + 3), inside = Math.hypot(x / 0.05, (z - AXIS) / 0.06)
        high = Math.max(high, y)
        if (y > -0.14) expect(inside).toBeGreaterThan(1.02)
    }
    expect(high).toBeGreaterThan(-0.085)
    // no steps from ring to ring
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < AROUND; j++) {
        const a = 3 * (i * AROUND + j), b = a + 3 * AROUND
        expect(Math.hypot(points[a] - points[b], points[a + 1] - points[b + 1], points[a + 2] - points[b + 2])).toBeLessThan(0.02)
    }
    // the shirt itself stays
    expect(Array.from(points.slice(-3 * AROUND))).toEqual(Array.from(shirt.slice(-3 * AROUND)))
})
