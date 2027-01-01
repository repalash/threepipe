import {expect, test} from 'vitest'
import {project} from '../../examples/reference-fit/camera-fit'
import {alignHousing} from '../../examples/photo-fit/align'
import {chooseTolerance, distanceField, features, segment} from '../../examples/photo-fit/features'

function square(transparent = false) {
    const data = new Uint8ClampedArray(16 * 16 * 4)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        const inside = x >= 4 && x < 12 && y >= 4 && y < 12
        data.set(inside ? [220, 120, 180, 255] : [14, 14, 14, transparent ? 0 : 255], (y * 16 + x) * 4)
    }
    return {width: 16, height: 16, data}
}

test('fill from border preserves enclosed dark features and drops isolated dust', () => {
    const a = square()
    a.data.set([14, 14, 14, 255], 4 * (16 * 8 + 8))
    a.data.set([200, 200, 200, 255], 4 * 17)
    const {mask, area} = segment(a)
    expect(area).toBe(64)
    expect(mask[17]).toBe(0)
    const {contour, edges} = features(a, mask)
    expect(contour).toHaveLength(28)
    expect(edges.reduce((n, v) => n + v, 0)).toBeGreaterThan(28)
})

test('transparent pixels inside a cutout stay empty', () => {
    const a = square(true)
    a.data[4 * 136 + 3] = 0
    expect(segment(a)).toMatchObject({alpha: true, area: 63, clipped: false})
})

test('distance is measured from edges without wrapping between rows', () => {
    const d = distanceField(Uint8Array.of(0, 0, 1, 0, 0, 0), 3)
    expect(d[3]).toBeCloseTo(1 + Math.SQRT2)
    expect(d[2]).toBe(0)
    expect(d[5]).toBe(1)
})

test('empty frame and mismatched masks fail clearly', () => {
    const a = square()
    a.data.fill(255)
    expect(() => segment(a)).toThrow(/isolated/)
    expect(() => features(a, new Uint8Array(0))).toThrow(/Mask/)
})

test('segmentation follows a gradual background shadow up to the object edge', () => {
    const a = square()
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        if (x >= 4 && x < 12 && y >= 4 && y < 12) continue
        const v = 230 - 6 * y
        a.data.set([v, v, v, 255], (y * 16 + x) * 4)
    }
    expect(segment(a)).toMatchObject({area: 64, clipped: false})
})

test('automatic tolerance keeps a product close in colour to the background', () => {
    const a = square()
    for (let i = 0; i < a.data.length; i += 4) if (a.data[i] === 220) a.data.set([23, 23, 23, 255], i)
    expect(segment(a, chooseTolerance(a)).area).toBe(64)
})

test('off-centre housing guides match the perspective projection of the returned pose', () => {
    const width = 240, height = 150, data = new Uint8ClampedArray(width * height * 4)
    const mask = new Uint8Array(width * height)
    for (let y = 20; y < 95; y++) for (let x = 15; x < 135; x++) {
        mask[y * width + x] = 1
        data.fill(255, 4 * (y * width + x), 4 * (y * width + x + 1))
    }
    const image = {width, height, data}
    const {pose, markers} = alignHousing(image, mask)
    // First sample along each guide, at two different depths.
    const rendered = project([[-0.94 - 0.289 * 4 / 5, 0.6 - 0.164, 0.48], [0.96 - 0.216 * 4 / 5, 0.61 - 0.136, 0.485]], pose, image)
    rendered.forEach(([x, y], i) => {
        expect(markers[28 * i][0]).toBeCloseTo(x, 6)
        expect(markers[28 * i][1]).toBeCloseTo(y, 6)
    })
})
