/**
 * The curve edit helpers of PathToolPlugin and LineHelper: the editable points of each curve type, moving, adding and
 * removing a point, shared joints of a path, and the shape of a split Bezier.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {
    CatmullRomCurve3,
    CubicBezierCurve3,
    EllipseCurve,
    LineCurve,
    LineCurve3,
    QuadraticBezierCurve3,
    SplineCurve,
    Vector2,
    Vector3,
} from 'three'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
}, 60_000)

const v = (x: number, y: number, z: number) => new Vector3(x, y, z)
const arr = (p: {x: number, y: number, z?: number}) => [p.x, p.y, p.z ?? 0]
const near = (a: {x: number, y: number, z?: number}, b: number[], d = 1e-6) =>
    expect(arr(a).every((x, i) => Math.abs(x - b[i]) < d)).toBe(true)

/** A path of two cubic Beziers with a shared joint, like PathToolPlugin makes */
function penPath(closed = false) {
    const a = v(0, 0, 0), b = v(2, 0, 0), c = v(4, 0, 0)
    const path = new tp.CurvePath3()
    path.add(new CubicBezierCurve3(a, v(0, 1, 0), v(1, 1, 0), b))
    path.add(new CubicBezierCurve3(b, v(3, -1, 0), v(4, -1, 0), c))
    if (closed) path.add(new CubicBezierCurve3(c, v(4, 2, 0), v(0, 2, 0), a))
    return path
}

/** The same path as loaded from a file: equal joints, not the same vector */
function loadedPath() {
    const path = new tp.CurvePath3()
    path.add(new CubicBezierCurve3(v(0, 0, 0), v(0, 1, 0), v(1, 1, 0), v(2, 0, 0)))
    path.add(new CubicBezierCurve3(v(2, 0, 0), v(3, -1, 0), v(4, -1, 0), v(4, 0, 0)))
    return path
}

describe('getCurveEditPoints', () => {
    test('a line: two anchors', () => {
        const pts = tp.getCurveEditPoints(new LineCurve3(v(0, 0, 0), v(1, 2, 3)))
        expect(pts.map(p => p.keys[0])).toEqual(['v1', 'v2'])
        expect(pts.every(p => p.kind === 'anchor')).toBe(true)
    })

    test('a cubic Bezier: anchors and handles, each handle on its anchor', () => {
        const pts = tp.getCurveEditPoints(new CubicBezierCurve3(v(0, 0, 0), v(0, 1, 0), v(1, 1, 0), v(1, 0, 0)))
        expect(pts.map(p => p.kind)).toEqual(['anchor', 'control', 'control', 'anchor'])
        expect(pts[1].anchors).toEqual([0])
        expect(pts[2].anchors).toEqual([3])
    })

    test('a quadratic Bezier: the control point pulls on both anchors', () => {
        const pts = tp.getCurveEditPoints(new QuadraticBezierCurve3(v(0, 0, 0), v(1, 1, 0), v(2, 0, 0)))
        expect(pts.map(p => p.kind)).toEqual(['anchor', 'control', 'anchor'])
        expect(pts[1].anchors).toEqual([0, 2])
    })

    test('a spline: each point, the vectors of the curve', () => {
        const curve = new CatmullRomCurve3([v(0, 0, 0), v(1, 1, 0), v(2, 0, 0)])
        const pts = tp.getCurveEditPoints(curve)
        expect(pts.map(p => p.keys[0])).toEqual(['points.0', 'points.1', 'points.2'])
        expect(pts[1].vec).toBe(curve.points[1])
    })

    test('a path: the shared joint is one point with both keys', () => {
        const pts = tp.getCurveEditPoints(penPath())
        expect(pts).toHaveLength(7)
        expect(pts[3].keys).toEqual(['curves.0.v3', 'curves.1.v0'])
        expect(pts.filter(p => p.kind === 'anchor')).toHaveLength(3)
        // the handles around the joint pull on it
        expect(pts[2].anchors).toEqual([3])
        expect(pts[4].anchors).toEqual([3])
    })

    test('a loaded path: equal joints are one point with both vectors', () => {
        const path = loadedPath()
        const pts = tp.getCurveEditPoints(path)
        expect(pts).toHaveLength(7)
        expect(pts[3].vecs).toEqual([path.curves[0].v3, path.curves[1].v0])
    })

    test('a closed path: the end of the last curve is the first point', () => {
        const pts = tp.getCurveEditPoints(penPath(true))
        expect(pts.filter(p => p.kind === 'anchor')).toHaveLength(3)
        expect(pts[0].keys).toEqual(['curves.0.v0', 'curves.2.v3'])
        // the last handle pulls on the first point
        expect(pts[pts.length - 1].anchors).toEqual([0])
    })

    test('an open path whose end meets its start (other vectors) stays open', () => {
        const path = new tp.CurvePath3()
        path.add(new CubicBezierCurve3(v(0, 0, 0), v(0, 1, 0), v(1, 1, 0), v(2, 0, 0)))
        path.add(new CubicBezierCurve3(path.curves[0].v3, v(3, -1, 0), v(1, -1, 0), v(0, 0, 0)))
        const pts = tp.getCurveEditPoints(path)
        expect(pts.filter(p => p.kind === 'anchor')).toHaveLength(3)
        expect(pts[0].vecs).toEqual([path.curves[0].v0])
        expect(pts[pts.length - 1].vecs).toEqual([path.curves[1].v3])
        // the last handle pulls on the last point, not the first
        expect(pts[pts.length - 2].anchors).toEqual([pts.length - 1])
        // moving the end does not move the start
        tp.setCurveEditPoint(path, pts.length - 1, v(5, 5, 0))
        near(path.curves[0].v0, [0, 0, 0])
    })

    test('a 2D spline and an ellipse', () => {
        expect(tp.getCurveEditPoints(new SplineCurve([new Vector2(0, 0), new Vector2(1, 1)]))).toHaveLength(2)
        expect(tp.getCurveEditPoints(new EllipseCurve(0, 0, 1, 1))).toHaveLength(0)
        expect(tp.canAddCurvePoints(new EllipseCurve(0, 0, 1, 1))).toBe(false)
    })
})

describe('setCurveEditPoint', () => {
    test('a spline point', () => {
        const curve = new CatmullRomCurve3([v(0, 0, 0), v(1, 1, 0), v(2, 0, 0)])
        tp.setCurveEditPoint(curve, 1, v(1, 3, 1))
        near(curve.points[1], [1, 3, 1])
    })

    test('a 2D curve takes x and y', () => {
        const curve = new LineCurve(new Vector2(0, 0), new Vector2(1, 1))
        tp.setCurveEditPoint(curve, 1, v(3, 4, 5))
        expect(curve.v2.toArray()).toEqual([3, 4])
    })

    test('a joint moves both curves, and its handles with it', () => {
        const path = loadedPath()
        tp.setCurveEditPoint(path, 3, v(2, 1, 0))
        near(path.curves[0].v3, [2, 1, 0])
        near(path.curves[1].v0, [2, 1, 0])
        near(path.curves[0].v2, [1, 2, 0])
        near(path.curves[1].v1, [3, 0, 0])
        // the other handles stay
        near(path.curves[0].v1, [0, 1, 0])
        near(path.curves[1].v2, [4, -1, 0])
    })

    test('moveHandles: false moves the anchor only', () => {
        const path = penPath()
        tp.setCurveEditPoint(path, 3, v(2, 1, 0), {moveHandles: false})
        near(path.curves[0].v2, [1, 1, 0])
    })

    test('a smooth point stays smooth when a handle moves; the other handle keeps its length', () => {
        const a = v(0, 0, 0), b = v(2, 0, 0), c = v(4, 0, 0)
        const path = new tp.CurvePath3()
        path.add(new CubicBezierCurve3(a, v(0, 1, 0), v(1, 0, 0), b))
        path.add(new CubicBezierCurve3(b, v(4, 0, 0), v(4, 1, 0), c))
        tp.setCurveEditPoint(path, 2, v(2, -1, 0)) // the handle before the joint, now below it
        near(path.curves[1].v1, [2, 2, 0]) // the other one above it, length 2
    })

    test('a corner stays a corner', () => {
        const b = v(2, 0, 0)
        const path = new tp.CurvePath3()
        path.add(new CubicBezierCurve3(v(0, 0, 0), v(0, 1, 0), v(1, 1, 0), b))
        path.add(new CubicBezierCurve3(b, v(3, 1, 0), v(4, 1, 0), v(4, 0, 0)))
        tp.setCurveEditPoint(path, 2, v(1, 2, 0))
        near(path.curves[1].v1, [3, 1, 0])
    })

    test('updates the cached lengths of the curves of a path', () => {
        const path = new tp.CurvePath3()
        const a = v(0, 0, 0), b = v(1, 0, 0), c = v(2, 0, 0)
        path.add(new LineCurve3(a, b))
        path.add(new LineCurve3(b, c))
        expect(path.getLength()).toBeCloseTo(2)
        tp.setCurveEditPoint(path, 2, v(5, 0, 0))
        expect(path.getLength()).toBeCloseTo(5)
        near(path.getPointAt(1), [5, 0, 0])
    })
})

describe('addCurvePoint', () => {
    test('a spline gets a point on it, in the middle of the segment; the curve is not changed', () => {
        const curve = new CatmullRomCurve3([v(0, 0, 0), v(1, 1, 0), v(2, 0, 0)])
        const mid = curve.getPoint(0.25)
        const res = tp.addCurvePoint(curve, 0)!
        expect(curve.points).toHaveLength(3)
        const next = res.curve as CatmullRomCurve3
        expect(next.points).toHaveLength(4)
        expect(res.index).toBe(1)
        near(next.points[1], arr(mid))
        expect(next.points[0]).not.toBe(curve.points[0])
    })

    test('a closed spline has a segment from the last point to the first', () => {
        const curve = new CatmullRomCurve3([v(0, 0, 0), v(1, 1, 0), v(2, 0, 0)], true)
        expect(tp.getCurveSegments(curve)).toHaveLength(3)
        const res = tp.addCurvePoint(curve, 2)!
        expect((res.curve as CatmullRomCurve3).points).toHaveLength(4)
        expect(res.index).toBe(3)
    })

    test('a line becomes a path of two straight lines', () => {
        const res = tp.addCurvePoint(new LineCurve3(v(0, 0, 0), v(2, 0, 0)), 0)!
        const path = res.curve as InstanceType<typeof tp.CurvePath3>
        expect(path.type).toBe('CurvePath3')
        expect(path.curves).toHaveLength(2)
        expect(path.curves[0]).toBeInstanceOf(LineCurve3)
        expect((path.curves[0] as LineCurve3).v2).toBe((path.curves[1] as LineCurve3).v1)
        expect(res.index).toBe(1)
        near(tp.getCurveEditPoints(path)[1].vec, [1, 0, 0])
    })

    test('a cubic Bezier split keeps the shape and shares the new joint', () => {
        const curve = new CubicBezierCurve3(v(0, 0, 0), v(0, 2, 0), v(3, 2, 1), v(3, 0, 0))
        const res = tp.addCurvePoint(curve, 0)!
        const path = res.curve as InstanceType<typeof tp.CurvePath3>
        const [c0, c1] = path.curves as CubicBezierCurve3[]
        expect(c0.v3).toBe(c1.v0)
        expect(res.index).toBe(3)
        for (let i = 0; i <= 10; i++) {
            const t = i / 10
            near(c0.getPoint(t), arr(curve.getPoint(t / 2)), 1e-9)
            near(c1.getPoint(t), arr(curve.getPoint(0.5 + t / 2)), 1e-9)
        }
    })

    test('a quadratic Bezier split keeps the shape', () => {
        const curve = new QuadraticBezierCurve3(v(0, 0, 0), v(1, 2, 0), v(2, 0, 0))
        const path = tp.addCurvePoint(curve, 0)!.curve as InstanceType<typeof tp.CurvePath3>
        const [c0, c1] = path.curves
        near(c0.getPoint(0.3), arr(curve.getPoint(0.15)), 1e-9)
        near(c1.getPoint(0.3), arr(curve.getPoint(0.65)), 1e-9)
    })

    test('a path: the segment is split in place, all the joints stay shared', () => {
        const path = penPath(true)
        const res = tp.addCurvePoint(path, 1)!
        const next = res.curve as InstanceType<typeof tp.CurvePath3>
        expect(path.curves).toHaveLength(3)
        expect(next.curves).toHaveLength(4)
        const cs = next.curves as CubicBezierCurve3[]
        for (let i = 0; i < cs.length; i++) expect(cs[i].v3).toBe(cs[(i + 1) % cs.length].v0)
        expect(tp.getCurveEditPoints(next).filter(p => p.kind === 'anchor')).toHaveLength(4)
        expect(tp.getCurveEditPoints(next)[res.index].keys).toEqual(['curves.1.v3', 'curves.2.v0'])
        // the copy shares no vector with the old path
        expect(cs[0].v0).not.toBe((path.curves[0] as CubicBezierCurve3).v0)
    })

    test('segment midpoints and a segment that does not exist', () => {
        const segs = tp.getCurveSegments(penPath())
        expect(segs.map(s => [s.from, s.to])).toEqual([[0, 3], [3, 6]])
        near(segs[0].mid, arr(penPath().curves[0].getPoint(0.5)))
        expect(tp.addCurvePoint(penPath(), 5)).toBeNull()
    })
})

describe('removeCurvePoint', () => {
    test('a spline point; a spline keeps 2 points, a closed one 3', () => {
        const curve = new CatmullRomCurve3([v(0, 0, 0), v(1, 1, 0), v(2, 0, 0)])
        const next = tp.removeCurvePoint(curve, 1) as CatmullRomCurve3
        expect(next.points.map(arr)).toEqual([[0, 0, 0], [2, 0, 0]])
        expect(curve.points).toHaveLength(3)
        expect(tp.removeCurvePoint(next, 0)).toBeNull()
        expect(tp.removeCurvePoint(new CatmullRomCurve3([v(0, 0, 0), v(1, 1, 0), v(2, 0, 0)], true), 0)).toBeNull()
    })

    test('a line keeps its two points', () => {
        expect(tp.removeCurvePoint(new LineCurve3(v(0, 0, 0), v(1, 0, 0)), 0)).toBeNull()
        expect(tp.removeCurvePoint(new CubicBezierCurve3(v(0, 0, 0), v(0, 1, 0), v(1, 1, 0), v(1, 0, 0)), 3)).toBeNull()
    })

    test('a joint joins its two curves, with their outer handles', () => {
        const next = tp.removeCurvePoint(penPath(), 3) as InstanceType<typeof tp.CurvePath3>
        expect(next.curves).toHaveLength(1)
        const c = next.curves[0] as CubicBezierCurve3
        expect([c.v0, c.v1, c.v2, c.v3].map(arr)).toEqual([[0, 0, 0], [0, 1, 0], [4, -1, 0], [4, 0, 0]])
    })

    test('two lines join in one line', () => {
        const path = tp.addCurvePoint(new LineCurve3(v(0, 0, 0), v(2, 0, 0)), 0)!.curve
        const next = tp.removeCurvePoint(path, 1) as InstanceType<typeof tp.CurvePath3>
        expect(next.curves).toHaveLength(1)
        expect(next.curves[0]).toBeInstanceOf(LineCurve3)
    })

    test('the first or the last anchor of an open path removes its curve', () => {
        const path = tp.addCurvePoint(penPath(), 0)!.curve // 3 curves
        const first = tp.removeCurvePoint(path, 0) as InstanceType<typeof tp.CurvePath3>
        expect(first.curves).toHaveLength(2)
        const pts = tp.getCurveEditPoints(path)
        const last = tp.removeCurvePoint(path, pts.length - 1) as InstanceType<typeof tp.CurvePath3>
        expect(last.curves).toHaveLength(2)
        near(tp.getCurveEditPoints(last).at(-1)!.vec, arr(pts.at(-4)!.vec))
    })

    test('a closed path: the first point joins the last and the first curve, joints stay shared', () => {
        const next = tp.removeCurvePoint(penPath(true), 0) as InstanceType<typeof tp.CurvePath3>
        const cs = next.curves as CubicBezierCurve3[]
        expect(cs).toHaveLength(2)
        for (let i = 0; i < cs.length; i++) expect(cs[i].v3).toBe(cs[(i + 1) % cs.length].v0)
        // a closed path of 2 points keeps them
        expect(tp.removeCurvePoint(next, 0)).toBeNull()
    })

    test('a handle goes back to its anchor', () => {
        const next = tp.removeCurvePoint(penPath(), 1) as InstanceType<typeof tp.CurvePath3>
        near((next.curves[0] as CubicBezierCurve3).v1, [0, 0, 0])
        expect(next.curves).toHaveLength(2)
    })
})

test('a 2D Path of lines: points, add and remove keep a Path of 2D lines', () => {
    const path = new tp.Path().moveTo(0, 0).lineTo(2, 0).lineTo(2, 2)
    expect(tp.getCurveEditPoints(path).map(p => p.vec.toArray())).toEqual([[0, 0], [2, 0], [2, 2]])
    const added = tp.addCurvePoint(path, 1)!
    expect(added.curve).toBeInstanceOf(tp.Path)
    expect(tp.getCurveEditPoints(added.curve)[added.index].vec.toArray()).toEqual([2, 1])
    const removed = tp.removeCurvePoint(added.curve, 1) as InstanceType<typeof tp.Path>
    expect(removed.curves).toHaveLength(2)
    expect(removed.curves[0]).toBeInstanceOf(LineCurve)
    expect(tp.getCurveEditPoints(removed).map(p => p.vec.toArray())).toEqual([[0, 0], [2, 1], [2, 2]])
})

test('curvePointMover moves the vectors of the press, also over another point', () => {
    // a path with a gap: the end of the first line is not the start of the second
    const path = new tp.CurvePath3()
    path.add(new LineCurve3(v(0, 0, 0), v(1, 0, 0)))
    path.add(new LineCurve3(v(1.5, 0, 0), v(2, 0, 0)))
    const move = tp.curvePointMover(path, 1)!
    move(v(1.5, 0, 0)) // on the start of the second line: now one point by position
    expect(tp.getCurveEditPoints(path)).toHaveLength(3)
    move(v(1, 1, 0))
    near((path.curves[0] as LineCurve3).v2, [1, 1, 0])
    near((path.curves[1] as LineCurve3).v1, [1.5, 0, 0])
})

test('snapshotCurve and restoreCurve pair each vector with its value', () => {
    const a = v(0, 0, 0), b = v(1, 0, 0), c = v(2, 0, 0)
    const path = new tp.CurvePath3()
    path.add(new LineCurve3(a, b))
    path.add(new LineCurve3(b, c))
    const snap = tp.snapshotCurve(path)
    expect(snap.map(([x]) => x)).toEqual([a, b, c])
    tp.setCurveEditPoint(path, 2, v(0, 0, 0))
    tp.restoreCurve(path, snap)
    expect([a, b, c].map(x => x.x)).toEqual([0, 1, 2])
})

test('cloneCurve keeps shared vectors shared', () => {
    const path = penPath()
    const copy = tp.cloneCurve(path)
    const [c0, c1] = copy.curves as CubicBezierCurve3[]
    expect(c0.v3).toBe(c1.v0)
    expect(c0.v3).not.toBe((path.curves[0] as CubicBezierCurve3).v3)
    expect(copy.type).toBe('CurvePath3')
})

describe('getCurveEnds, extendCurve, closeCurve (the pen)', () => {
    test('getCurveEnds: the first and the last anchor, and closed', () => {
        expect(tp.getCurveEnds(penPath())).toEqual({start: 0, end: 6, closed: false})
        expect(tp.getCurveEnds(penPath(true))?.closed).toBe(true)
        expect(tp.getCurveEnds(undefined)).toBeNull()
    })

    test('addCurvePoint at t: the new point is on the curve at t of the segment', () => {
        const path = penPath()
        const at = path.curves[1].getPoint(0.25)
        const res = tp.addCurvePoint(path, 1, 0.25)!
        near(tp.getCurveEditPoints(res.curve)[res.index].vec, arr(at))
    })

    test('a path gets a cubic at its end or before its start, sharing the end vector, with the handles', () => {
        const path = penPath()
        const end = tp.extendCurve(path, false, v(6, 0, 0), {endHandle: v(5, 1, 0), handle: v(6, 1, 0)})!
        const curves = (end.curve as InstanceType<typeof tp.CurvePath3>).curves as CubicBezierCurve3[]
        expect(curves).toHaveLength(3)
        expect(curves[2].v0).toBe(curves[1].v3)
        expect([curves[2].v1, curves[2].v2, curves[2].v3].map(arr)).toEqual([[5, 1, 0], [6, 1, 0], [6, 0, 0]])
        expect(arr(tp.getCurveEditPoints(end.curve)[end.index].vec)).toEqual([6, 0, 0])
        expect(path.curves).toHaveLength(2) // the curve is not changed
        const start = tp.extendCurve(path, true, v(-2, 0, 0))!
        const first = (start.curve as InstanceType<typeof tp.CurvePath3>).curves[0] as CubicBezierCurve3
        expect(arr(first.v0)).toEqual([-2, 0, 0])
        expect(start.index).toBe(0)
    })

    test('a line gets a line, or a cubic with cubic: true; a spline gets the point; a closed or 2D curve nothing', () => {
        const line = new LineCurve3(v(0, 0, 0), v(1, 0, 0))
        const straight = tp.extendCurve(line, false, v(2, 0, 0))!.curve as InstanceType<typeof tp.CurvePath3>
        expect(straight.curves.map(c => c.type)).toEqual(['LineCurve3', 'LineCurve3'])
        const cubic = tp.extendCurve(line, false, v(2, 0, 0), {cubic: true})!.curve as InstanceType<typeof tp.CurvePath3>
        expect(cubic.curves.map(c => c.type)).toEqual(['LineCurve3', 'CubicBezierCurve3'])
        const spline = new CatmullRomCurve3([v(0, 0, 0), v(1, 1, 0)])
        const grown = tp.extendCurve(spline, false, v(2, 0, 0))!
        expect((grown.curve as CatmullRomCurve3).points).toHaveLength(3)
        expect(grown.index).toBe(2)
        expect(tp.extendCurve(penPath(true), false, v(6, 0, 0))).toBeNull()
        expect(tp.extendCurve(new SplineCurve([new Vector2(0, 0), new Vector2(1, 0)]), false, v(2, 0, 0))).toBeNull()
    })

    test('closeCurve: a joint from the last anchor to the first, sharing both vectors', () => {
        const path = penPath()
        const closed = tp.closeCurve(path, {endHandle: v(5, 0, 0), startHandle: v(-1, 0, 0)}) as InstanceType<typeof tp.CurvePath3>
        const curves = closed.curves as CubicBezierCurve3[]
        expect(curves).toHaveLength(3)
        expect(curves[2].v0).toBe(curves[1].v3)
        expect(curves[2].v3).toBe(curves[0].v0)
        expect(tp.getCurveEnds(closed)?.closed).toBe(true)
        expect(path.curves).toHaveLength(2)
        expect(tp.closeCurve(closed)).toBeNull()
    })

    test('closeCurve: a closed path is still closed when loaded from a file (autoClose); an open path whose ends meet is not', () => {
        const closed = tp.closeCurve(penPath(), {endHandle: v(5, 0, 0), startHandle: v(-1, 0, 0)}) as InstanceType<typeof tp.CurvePath3>
        expect(closed.autoClose).toBe(true)
        // the line of a closed path gets no extra point from autoClose: it ends at its start
        const points = closed.getPoints(4)
        near(points[points.length - 1], [0, 0, 0])
        expect(points.filter(p => p.equals(points[0]))).toHaveLength(2)
        // a file shares no vector
        const loaded = new tp.CurvePath3().fromJSON(JSON.parse(JSON.stringify(closed.toJSON())))
        expect(loaded.curves[2]).not.toBe(closed.curves[2])
        expect(tp.getCurveEnds(loaded)?.closed).toBe(true)
        const edit = tp.getCurveEditPoints(loaded)
        expect(edit.filter(p => p.kind === 'anchor')).toHaveLength(3)
        // the closing joint is one point: a move moves both curves
        tp.setCurveEditPoint(loaded, 0, v(0, 1, 0))
        near((loaded.curves[0] as CubicBezierCurve3).v0, [0, 1, 0])
        near((loaded.curves[2] as CubicBezierCurve3).v3, [0, 1, 0])
        // an open path with its end on its start (no autoClose) stays open
        const open = new tp.CurvePath3().fromJSON(JSON.parse(JSON.stringify({...closed.toJSON(), autoClose: false})))
        expect(tp.getCurveEnds(open)?.closed).toBe(false)
    })

    test('closeCurve: a spline of 3 points is closed; a straight close of 2 anchors is null', () => {
        const spline = tp.closeCurve(new CatmullRomCurve3([v(0, 0, 0), v(1, 1, 0), v(2, 0, 0)])) as CatmullRomCurve3
        expect(spline.closed).toBe(true)
        expect(tp.closeCurve(new CatmullRomCurve3([v(0, 0, 0), v(1, 1, 0)]))).toBeNull()
        // a 2D SplineCurve has no closed state: three.js draws it open
        expect(tp.closeCurve(new SplineCurve([new Vector2(0, 0), new Vector2(1, 1), new Vector2(2, 0)]))).toBeNull()
        expect(tp.closeCurve(new LineCurve3(v(0, 0, 0), v(1, 0, 0)))).toBeNull()
        const lines = tp.addCurvePoint(new LineCurve3(v(0, 0, 0), v(2, 0, 0)), 0)!.curve
        tp.setCurveEditPoint(lines, 1, v(1, 1, 0))
        const triangle = tp.closeCurve(lines) as InstanceType<typeof tp.CurvePath3>
        expect(triangle.curves.map(c => c.type)).toEqual(['LineCurve3', 'LineCurve3', 'LineCurve3'])
    })
})

describe('corners: sharp and smooth points', () => {
    /** A pen path of 3 corners: handles on their anchors */
    function corners() {
        const a = v(0, 0, 0), b = v(2, 2, 0), c = v(4, 0, 0)
        const path = new tp.CurvePath3()
        path.add(new CubicBezierCurve3(a, a.clone(), b.clone(), b))
        path.add(new CubicBezierCurve3(b, b.clone(), c.clone(), c))
        return path
    }

    test('isCurvePointSmooth: corners, handles, splines, quads, lines', () => {
        const path = corners()
        expect([0, 3, 6].map(i => tp.isCurvePointSmooth(path, i))).toEqual([false, false, false])
        expect(tp.isCurvePointSmooth(path, 1)).toBe(false) // a control point
        expect(tp.isCurvePointSmooth(penPath(), 0)).toBe(true)
        expect(tp.isCurvePointSmooth(new CatmullRomCurve3([v(0, 0, 0), v(1, 1, 0), v(2, 0, 0)]), 1)).toBe(true)
        expect(tp.isCurvePointSmooth(new QuadraticBezierCurve3(v(0, 0, 0), v(1, 1, 0), v(2, 0, 0)), 0)).toBe(true)
        expect(tp.isCurvePointSmooth(new LineCurve3(v(0, 0, 0), v(1, 0, 0)), 0)).toBe(false)
    })

    test('setCurvePointSmooth: a middle corner gets handles parallel to its neighbours, a third of each distance', () => {
        const path = corners()
        const before = tp.getCurveVectors(path).map(arr)
        const res = tp.setCurvePointSmooth(path, 3, true)!
        expect(res.index).toBe(3)
        // the curve is not changed
        expect(tp.getCurveVectors(path).map(arr)).toEqual(before)
        const pts = tp.getCurveEditPoints(res.curve)
        const h = tp.getCurvePointHandles(res.curve, 3)
        const d = Math.sqrt(8) / 3
        near(pts[h.next!].vec, [2 + d, 2, 0])
        near(pts[h.prev!].vec, [2 - d, 2, 0])
        expect(tp.isCurvePointSmooth(res.curve, 3)).toBe(true)
        // the other corners stay
        expect(tp.isCurvePointSmooth(res.curve, 0)).toBe(false)
        // and back: the handles on the anchor, the same shape as before
        const sharp = tp.setCurvePointSmooth(res.curve, 3, false)!
        expect(tp.getCurveVectors(sharp.curve).map(arr)).toEqual(before)
        // already so: null
        expect(tp.setCurvePointSmooth(path, 3, false)).toBeNull()
        expect(tp.setCurvePointSmooth(path, 1, true)).toBeNull()
    })

    test('setCurvePointSmooth: an end of an open path gets a handle towards its neighbour', () => {
        const res = tp.setCurvePointSmooth(corners(), 0, true)!
        const h = tp.getCurvePointHandles(res.curve, 0)
        expect(h.prev).toBeNull()
        near(tp.getCurveEditPoints(res.curve)[h.next!].vec, [2 / 3, 2 / 3, 0])
    })

    test('setCurvePointSmooth: lines become cubic Beziers, the anchors stay', () => {
        const lines = tp.addCurvePoint(new LineCurve3(v(0, 0, 0), v(4, 0, 0)), 0)!.curve
        tp.setCurveEditPoint(lines, 1, v(2, 2, 0))
        const res = tp.setCurvePointSmooth(lines, 1, true)!
        const curve = res.curve as InstanceType<typeof tp.CurvePath3>
        expect(curve.curves.map(c => c.type)).toEqual(['CubicBezierCurve3', 'CubicBezierCurve3'])
        // the joint is still one vector
        expect((curve.curves[0] as CubicBezierCurve3).v3).toBe((curve.curves[1] as CubicBezierCurve3).v0)
        const anchors = tp.getCurveEditPoints(curve).filter(p => p.kind === 'anchor').map(p => arr(p.vec))
        expect(anchors).toEqual([[0, 0, 0], [2, 2, 0], [4, 0, 0]])
        expect(tp.getCurveEditPoints(curve)[res.index].vec).toBe((curve.curves[0] as CubicBezierCurve3).v3)
        // the end anchors stay corners
        expect(tp.isCurvePointSmooth(curve, 0)).toBe(false)
    })

    test('curveToBezier: a quadratic Bezier keeps its shape; a spline keeps its points; an ellipse is null', () => {
        const quad = new QuadraticBezierCurve3(v(0, 0, 0), v(1, 2, 0), v(2, 0, 0))
        const cubic = tp.curveToBezier(quad, 2)!
        expect(cubic.curve.type).toBe('CubicBezierCurve3')
        expect(cubic.index).toBe(3)
        for (const t of [0.2, 0.5, 0.8]) near(cubic.curve.getPoint(t), arr(quad.getPoint(t)))
        const spline = new CatmullRomCurve3([v(0, 0, 0), v(1, 1, 0), v(2, 0, 0), v(3, 1, 0)], true, 'catmullrom', 0.5)
        const res = tp.curveToBezier(spline, 2)!
        const path = res.curve as InstanceType<typeof tp.CurvePath3>
        expect(path.curves).toHaveLength(4)
        expect(tp.getCurveEnds(path)?.closed).toBe(true)
        expect(path.autoClose).toBe(true)
        expect(arr(tp.getCurveEditPoints(path)[res.index].vec)).toEqual([2, 0, 0])
        // a uniform Catmull-Rom spline is the same curve as its Beziers
        near(path.curves[1].getPoint(0.5), arr(spline.getPoint(1.5 / 4)), 1e-4)
        // only cubics: the same curve
        const pen = penPath()
        expect(tp.curveToBezier(pen)!.curve).toBe(pen)
        expect(tp.curveToBezier(new EllipseCurve(0, 0, 1, 1) as any)).toBeNull()
    })

    test('setCurveSmooth: each anchor, the closed joint too; sharp makes straight segments', () => {
        const closed = tp.closeCurve(corners())!
        const smooth = tp.setCurveSmooth(closed, true)!
        const anchors = tp.getCurveEditPoints(smooth).map((p, i) => ({p, i})).filter(({p}) => p.kind === 'anchor')
        expect(anchors).toHaveLength(3)
        expect(anchors.every(({i}) => tp.isCurvePointSmooth(smooth, i))).toBe(true)
        // the joint of the close: a handle on each side
        const h = tp.getCurvePointHandles(smooth, 0)
        expect(h.next).not.toBeNull()
        expect(h.prev).not.toBeNull()
        const sharp = tp.setCurveSmooth(smooth, false)!
        expect(tp.getCurveEditPoints(sharp).filter(p => p.kind === 'control').every(p => p.vec.equals(tp.getCurveEditPoints(sharp)[p.anchors[0]].vec))).toBe(true)
        expect(tp.setCurveSmooth(sharp, false)).toBeNull()
        // 2D: a line path of SplineCurve points
        const flat = tp.setCurveSmooth(new SplineCurve([new Vector2(0, 0), new Vector2(1, 1), new Vector2(2, 0)]), false)!
        expect(tp.getCurveEditPoints(flat).filter(p => p.kind === 'anchor')).toHaveLength(3)
        expect((tp.getCurveEditPoints(flat)[0].vec as any).isVector2).toBe(true)
    })
})

describe('convertCurve and the Curve Type dropdown', () => {
    const anchors = (c: any) => tp.getCurveEditPoints(c).filter(p => p.kind === 'anchor').map(p => arr(p.vec))
    const sameShape = (a: any, b: any, n = 8) => {
        for (let i = 0; i <= n; i++) near(a.getPoint(i / n), arr(b.getPoint(i / n)), 1e-4)
    }

    test('a pen path: a spline through its points, a line from end to end, a cubic with its outer handles', () => {
        const pen = penPath()
        const spline = tp.convertCurve(pen, 'CatmullRomCurve3') as CatmullRomCurve3
        expect(spline.type).toBe('CatmullRomCurve3')
        expect(spline.points.map(arr)).toEqual([[0, 0, 0], [2, 0, 0], [4, 0, 0]])
        expect(spline.closed).toBe(false)
        expect((tp.convertCurve(penPath(true), 'CatmullRomCurve3') as CatmullRomCurve3).closed).toBe(true)
        const line = tp.convertCurve(pen, 'LineCurve3') as LineCurve3
        expect([arr(line.v1), arr(line.v2)]).toEqual([[0, 0, 0], [4, 0, 0]])
        // a closed path opens at the joint that closes it: not a line of zero length
        const fromLoop = tp.convertCurve(penPath(true), 'LineCurve3') as LineCurve3
        expect([arr(fromLoop.v1), arr(fromLoop.v2)]).toEqual([[0, 0, 0], [4, 0, 0]])
        const cubic = tp.convertCurve(pen, 'CubicBezierCurve3') as CubicBezierCurve3
        expect([cubic.v0, cubic.v1, cubic.v2, cubic.v3].map(arr)).toEqual([[0, 0, 0], [0, 1, 0], [4, -1, 0], [4, 0, 0]])
        // the curve is not changed, and shares no vector with the result
        expect(anchors(pen)).toEqual([[0, 0, 0], [2, 0, 0], [4, 0, 0]])
        expect(tp.getCurveVectors(pen).some(x => tp.getCurveVectors(cubic).includes(x))).toBe(false)
    })

    test('the same shape where the type can keep it: a line as a cubic or a path, a quadratic and back, a spline as a path', () => {
        const line = new LineCurve3(v(0, 0, 0), v(3, 1, 0))
        // straight: each point on the line (handles on the anchors space the points differently along it)
        const straight = (c: any) => {
            for (let i = 0; i <= 8; i++) {
                const q = c.getPoint(i / 8)
                expect(Math.abs(q.x - 3 * q.y)).toBeLessThan(1e-6)
                expect(q.x).toBeGreaterThanOrEqual(-1e-6)
                expect(q.x).toBeLessThanOrEqual(3 + 1e-6)
            }
        }
        straight(tp.convertCurve(line, 'CubicBezierCurve3'))
        sameShape(tp.convertCurve(line, 'QuadraticBezierCurve3'), line)
        const path = tp.convertCurve(line, 'CurvePath3') as InstanceType<typeof tp.CurvePath3>
        expect(path.type).toBe('CurvePath3')
        straight(path)
        const quad = new QuadraticBezierCurve3(v(0, 0, 0), v(1, 2, 0), v(2, 0, 0))
        const back = tp.convertCurve(tp.convertCurve(quad, 'CubicBezierCurve3')!, 'QuadraticBezierCurve3') as QuadraticBezierCurve3
        expect(arr(back.v1)).toEqual([1, 2, 0])
        const spline = new CatmullRomCurve3([v(0, 0, 0), v(1, 1, 0), v(2, 0, 0), v(3, 1, 0)], true, 'catmullrom', 0.5)
        const loop = tp.convertCurve(spline, 'CurvePath3') as InstanceType<typeof tp.CurvePath3>
        expect(loop.curves).toHaveLength(4)
        expect(loop.autoClose).toBe(true)
        // the joints stay shared
        expect((loop.curves[0] as CubicBezierCurve3).v3).toBe((loop.curves[1] as CubicBezierCurve3).v0)
        near(loop.curves[1].getPoint(0.5), arr(spline.getPoint(1.5 / 4)), 1e-4)
    })

    test('2D and 3D: a 3D path as a 2D spline loses z; an ellipse is null', () => {
        const path = tp.convertCurve(penPath(), 'CurvePath') as any
        expect(path.type).toBe('CurvePath')
        expect((path.curves[0].v0 as any).isVector2).toBe(true)
        const flat = tp.convertCurve(new LineCurve3(v(0, 0, 5), v(1, 1, 5)), 'SplineCurve') as SplineCurve
        expect(flat.points.map(p => [p.x, p.y])).toEqual([[0, 0], [1, 1]])
        expect(tp.convertCurve(new EllipseCurve(0, 0, 1, 1) as any, 'CurvePath3')).toBeNull()
        expect(tp.convertCurve(penPath(), 'EllipseCurve')).toBeNull()
    })

    test('the Curve Type dropdown keeps the points of a pen path; an ellipse keeps its values by name', () => {
        const changed: any[] = []
        const dropdown = tp.createCurveTypeDropdown(penPath(), c => changed.push(c)) as any
        expect(dropdown.getValue()).toBe('CurvePath3')
        dropdown.setValue('CatmullRomCurve3')
        expect(changed[0].type).toBe('CatmullRomCurve3')
        expect(changed[0].points.map(arr)).toEqual([[0, 0, 0], [2, 0, 0], [4, 0, 0]])
        const ellipse = new EllipseCurve(1, 2, 3, 4)
        tp.createCurveTypeDropdown(ellipse as any, c => changed.push(c)).setValue!('ArcCurve' as any, undefined as any)
        expect([changed[1].type, changed[1].aX, changed[1].aY, changed[1].xRadius]).toEqual(['ArcCurve', 1, 2, 3])
    })
})
