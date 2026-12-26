/**
 * examples/grammar-draw's strokes → outlines and spines: the distance transform is exact, marching squares closes its
 * loops, a stroke's island is snapped to the 8 directions with filleted corners, it is deterministic, a stroke on one
 * island leaves the others exactly as they were, tiny islands are not objects, erasing splits an island, a pull moves
 * one, and a spine is cut into even modules with posts at the corners.
 */
import {describe, expect, test, vi} from 'vitest'
// (the .ts sources, not stale built .js beside them)
vi.mock('../../../examples/grammar-draw/outline.js', () => import('../../../examples/grammar-draw/outline.ts'))
vi.mock('../../../examples/grammar-draw/spine.js', () => import('../../../examples/grammar-draw/spine.ts'))
import {
    cleanOutline, components, distanceTransform, fillet, marchingSquares, Outliner, type P2, PaintGrid, selfIntersects, signedArea,
} from '../../../examples/grammar-draw/outline.js'
import {modules, spinePath, TRAIN_SPINE, WALL_SPINE} from '../../../examples/grammar-draw/spine.js'

/** A stroke through points, stamped every 0.2 m (as the brush is) */
function draw(g: PaintGrid, pts: P2[], r: number, erase = false) {
    for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2))
        for (let k = 0; k < n; k++) g.stamp([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], [a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n], r, erase)
    }
}
/** A wobbly hand-drawn line (a deterministic wobble) */
const wobble = (pts: P2[], amp = 0.15): P2[] => pts.flatMap((p, i) => i === pts.length - 1 ? [p] : Array.from({length: 10}, (_, k) => {
    const q = pts[i + 1], t = k / 10
    return [p[0] + (q[0] - p[0]) * t + Math.sin(i * 7 + k * 1.3) * amp, p[1] + (q[1] - p[1]) * t + Math.cos(i * 5 + k * 1.7) * amp] as P2
}))
const angles = (p: P2[]) => p.map((a, i) => { const b = p[(i + 1) % p.length]; return Math.atan2(b[1] - a[1], b[0] - a[0]) })
const isEighth = (a: number) => Math.abs(Math.round(a / (Math.PI / 4)) * (Math.PI / 4) - a) < 1e-6

describe('the distance transform and marching squares', () => {
    test('the squared distances are exact (brute force on a random mask)', () => {
        const w = 23, h = 17, seeds: number[] = []
        for (let i = 0; i < w * h; i++) if ((i * 7919) % 31 === 0) seeds.push(i)
        const d = distanceTransform(w, h, i => seeds.includes(i))
        for (let i = 0; i < w * h; i++) {
            const x = i % w, z = Math.floor(i / w)
            const exact = Math.min(...seeds.map(s => (s % w - x) ** 2 + (Math.floor(s / w) - z) ** 2))
            expect(d[i]).toBe(exact)
        }
    })
    test('a disc gives one closed counter-clockwise loop round it', () => {
        const w = 30, h = 30, f = new Float64Array(w * h)
        for (let i = 0; i < w * h; i++) f[i] = Math.hypot(i % w - 14.5, Math.floor(i / w) - 14.5) - 9
        const loops = marchingSquares(f, w, h)
        expect(loops).toHaveLength(1)
        expect(signedArea(loops[0])).toBeGreaterThan(0)
        expect(Math.abs(signedArea(loops[0]) - Math.PI * 81) / (Math.PI * 81)).toBeLessThan(0.02)
        for (const p of loops[0]) expect(Math.abs(Math.hypot(p[0] - 14.5, p[1] - 14.5) - 9)).toBeLessThan(0.05)
    })
})

describe('outlines', () => {
    const grid = () => new PaintGrid(200, 200, 0.25)

    test('a rough rectangle drawn by hand becomes a clean rectangle: 4 long runs on the 8 directions, filleted', () => {
        const g = grid()
        draw(g, wobble([[-6, -3], [6, -3], [6, 3], [-6, 3], [-6, -3]]), 1.3)
        // fill it
        for (let z = -3; z <= 3; z += 0.8) draw(g, [[-6, z], [6, z]], 1.1)
        const [is] = new Outliner().islands(g)
        expect(is).toBeDefined()
        expect(is.corners).toHaveLength(4)
        for (const a of angles(is.corners)) expect(isEighth(a)).toBe(true)
        // the brush's width is round it: about 14.6 × 8.6 m
        const bw = is.bounds.x1 - is.bounds.x0, bd = is.bounds.z1 - is.bounds.z0
        expect(bw).toBeGreaterThan(13.5); expect(bw).toBeLessThan(15.5)
        expect(bd).toBeGreaterThan(7.5); expect(bd).toBeLessThan(9.5)
        // fillets: more points than corners, the outline inside the corner polygon (area a little less), no crossing
        expect(is.outline.length).toBeGreaterThan(8)
        expect(signedArea(is.outline)).toBeLessThan(signedArea(is.corners))
        expect(signedArea(is.outline)).toBeGreaterThan(signedArea(is.corners) * 0.97)
        expect(selfIntersects(is.outline)).toBe(false)
    })

    test('an L with a 45° cut: its corners on the 8 directions, a reflex corner, counter-clockwise, simple', () => {
        const g = grid()
        for (let z = -5; z <= 5; z += 0.8) draw(g, [[-6, z], [-2, z]], 1)
        for (let x = -6; x <= 6; x += 0.8) draw(g, [[x, 2], [x, 5]], 1)
        draw(g, [[3, -1], [6, 2]], 1.4)
        const islands = new Outliner().islands(g)
        expect(islands).toHaveLength(1)
        const c = islands[0].corners
        expect(c.length).toBeGreaterThanOrEqual(6)
        for (const a of angles(c)) expect(isEighth(a)).toBe(true)
        expect(signedArea(c)).toBeGreaterThan(0)
        expect(selfIntersects(islands[0].outline)).toBe(false)
        // a reflex corner (a right turn on a counter-clockwise loop)
        const turns = c.map((b, i) => { const a = c[(i - 1 + c.length) % c.length], d = c[(i + 1) % c.length]; return (b[0] - a[0]) * (d[1] - b[1]) - (b[1] - a[1]) * (d[0] - b[0]) })
        expect(turns.some(t => t < 0)).toBe(true)
    })

    test('deterministic: the same strokes give the same outline, to the bit', () => {
        const make = () => {
            const g = grid()
            draw(g, wobble([[-4, -4], [5, -2], [3, 4], [-3, 3]], 0.3), 1.6)
            return new Outliner().islands(g)
        }
        expect(make()).toEqual(make())
    })

    test('a stroke on one island leaves the other exactly as it was (the same object, by its cells\' key)', () => {
        const g = grid(), o = new Outliner()
        draw(g, [[-15, 0], [-8, 0]], 1.5)
        draw(g, [[8, 0], [15, 0]], 1.5)
        const before = o.islands(g)
        expect(before).toHaveLength(2)
        draw(g, [[10, 0], [12, 4]], 1.2)
        const after = o.islands(g)
        expect(after).toHaveLength(2)
        const left = (l: typeof after) => l.find(i => i.bounds.x1 < 0)!
        expect(left(after)).toBe(left(before))
        const right = (l: typeof after) => l.find(i => i.bounds.x0 > 0)!
        expect(right(after).key).not.toBe(right(before).key)
    })

    test('tiny islands are not objects; erasing across one splits it in two', () => {
        const g = grid(), o = new Outliner()
        g.stamp([0, 0], [0.1, 0], 0.4)
        expect(o.islands(g)).toHaveLength(0)
        g.clear()
        draw(g, [[-8, 0], [8, 0]], 1.5)
        expect(o.islands(g)).toHaveLength(1)
        draw(g, [[0, -3], [0, 3]], 1, true)
        expect(o.islands(g)).toHaveLength(2)
        expect(components(g)).toHaveLength(2)
    })

    test('a pull moves the island under the brush along the drag', () => {
        const g = grid()
        draw(g, [[-2, 0], [2, 0]], 1.5)
        const cx = (gg: PaintGrid) => { const [is] = new Outliner().islands(gg); return (is.bounds.x0 + is.bounds.x1) / 2 }
        const before = cx(g)
        for (let k = 0; k < 4; k++) g.pull([before + k * 0.5, 0], [0.5, 0], 10)
        expect(cx(g)).toBeGreaterThan(before + 1)
    })

    test('fillets: a square\'s corners become quarter arcs of the radius, the edges keep their middles', () => {
        const sq: P2[] = [[0, 0], [4, 0], [4, 4], [0, 4]]
        const f = fillet(sq, 1)
        expect(selfIntersects(f)).toBe(false)
        // the area loses (4 − π) r² over the four corners
        // (the arcs are chords: a little less)
        expect(signedArea(f)).toBeGreaterThan(16 - (4 - Math.PI) - 0.15)
        expect(signedArea(f)).toBeLessThan(16 - (4 - Math.PI))
        // a fillet larger than the edges allow is clamped (0.45 of the shorter edge)
        const g = fillet(sq, 10)
        expect(selfIntersects(g)).toBe(false)
        expect(signedArea(g)).toBeGreaterThan(8)
    })

    test('the snapped corners of a jagged circle are a regular-ish octagon (each edge on a direction)', () => {
        const c: P2[] = Array.from({length: 90}, (_, i) => { const a = i / 90 * Math.PI * 2; return [Math.cos(a) * 6 + Math.sin(i * 3.1) * 0.08, Math.sin(a) * 6 + Math.cos(i * 2.3) * 0.08] })
        const {corners} = cleanOutline(c)
        expect(corners.length).toBe(8)
        for (const a of angles(corners)) expect(isEighth(a)).toBe(true)
    })
})

describe('spines', () => {
    test('a wobbly L-shaped wall stroke: two straight stretches, a post at the corner, even 2 m modules', () => {
        const stroke = wobble([[0, 0], [12, 0], [12, 8]], 0.2)
        const {path, corners} = spinePath(stroke, WALL_SPINE)
        expect(corners).toHaveLength(1)
        const ms = modules(path, corners, WALL_SPINE.module)
        // 12 m and 8 m: 6 + 4 modules of ~2 m
        expect(ms.length).toBeGreaterThanOrEqual(9); expect(ms.length).toBeLessThanOrEqual(11)
        for (const m of ms) { expect(m.length).toBeGreaterThan(1.6); expect(m.length).toBeLessThan(2.4); expect(isEighth(m.yaw)).toBe(true) }
        expect(ms.filter(m => m.corner)).toHaveLength(1)
        expect(ms[0].first && ms[ms.length - 1].last).toBe(true)
        // deterministic
        expect(modules(...Object.values(spinePath(stroke, WALL_SPINE)) as [P2[], number[]], 2)).toEqual(ms)
    })
    test('a smooth train stroke: modules follow the curve (their yaw turns), none at a corner', () => {
        const stroke: P2[] = Array.from({length: 40}, (_, i) => [Math.cos(i / 39 * Math.PI) * 12, Math.sin(i / 39 * Math.PI) * 12])
        const {path, corners} = spinePath(stroke, TRAIN_SPINE)
        expect(corners).toHaveLength(0)
        const ms = modules(path, corners, TRAIN_SPINE.module)
        expect(ms.length).toBeGreaterThanOrEqual(6)
        const turned = Math.abs(ms[ms.length - 1].yaw - ms[0].yaw)
        expect(turned).toBeGreaterThan(2)
        expect(ms.some(m => m.corner)).toBe(false)
    })
})
