import {
    CatmullRomCurve3,
    CubicBezierCurve,
    CubicBezierCurve3,
    Curve,
    CurvePath,
    LineCurve,
    LineCurve3,
    QuadraticBezierCurve,
    QuadraticBezierCurve3,
    SplineCurve,
    Vector2,
    Vector3,
} from 'three'
import {CurvePath3} from './curve'

/** A point of a curve: a `Vector3` of a 3D curve, a `Vector2` of a 2D curve */
export type CurveVector = Vector2 | Vector3

/**
 * An editable point of a three.js curve (in the space of the curve), from {@link getCurveEditPoints}.
 *
 * The joint of two curves of a path is one point: the end of a curve and the start of the next one. They can be the
 * same `Vector3` (as `PathToolPlugin` makes them) or two equal vectors (a path loaded from a file), `vecs` has each.
 * The end of the last curve and the start of the first one are one point only when they are the same vector, or two
 * equal vectors of a path with `autoClose` (a closed path, also loaded from a file; {@link closeCurve} sets it): an open
 * path whose ends are at the same position stays open.
 */
export interface CurveEditPoint {
    /** The position, in the space of the curve. The first of `vecs` */
    vec: CurveVector
    /** Every vector of the curve at this point; {@link setCurveEditPoint} sets them all */
    vecs: CurveVector[]
    /** The path of each vector of `vecs` in the curve, like `v0`, `points.2`, `curves.1.v3` */
    keys: string[]
    /** `anchor`: on the curve. `control`: a Bezier control point (a handle), off the curve */
    kind: 'anchor' | 'control'
    /**
     * For a control point, the anchors (indices in the list) it pulls on: one for a cubic Bezier handle, two for the
     * control point of a quadratic Bezier. A cubic handle moves with its anchor. Empty for an anchor.
     */
    anchors: number[]
}

/** A part of a curve between two anchors, from {@link getCurveSegments} */
export interface CurveSegment {
    /** Index of the segment, for {@link addCurvePoint} */
    index: number
    /** Index of the anchor at the start, in {@link getCurveEditPoints} */
    from: number
    /** Index of the anchor at the end */
    to: number
    /** The point of the curve in the middle of the segment, where {@link addCurvePoint} adds a point by default */
    mid: Vector3
    /** The point of the curve at `t` of the segment (0: `from`, 1: `to`), in the space of the curve */
    at(t: number): Vector3
}

/** The end points of a curve, from {@link getCurveEnds} */
export interface CurveEnds {
    /** Index of the first anchor, in {@link getCurveEditPoints} */
    start: number
    /** Index of the last anchor; the same as `start` for a closed path */
    end: number
    /** A closed spline, or a path whose last curve ends at the start of its first one (the same vector, or an equal one with `autoClose`) */
    closed: boolean
}

type Kind = 'line' | 'cubic' | 'quad' | 'spline' | 'other'

/** A curve that is not a path (a leaf of the path tree) */
interface Part {
    curve: any
    kind: Kind
    /** The path that has this curve, and its index there; none for a curve that is not in a path */
    parent?: CurvePath<any>
    indexInParent: number
    /** Indices of the points of this curve in the list, in curve order */
    pointIdx: number[]
    /** Indices of its anchors, in curve order */
    anchorIdx: number[]
    /** The number of segments; one for a line or a Bezier, one between two points of a spline */
    segments: number
}

interface Analysis {
    points: CurveEditPoint[]
    parts: Part[]
}

function isVec(v: any): v is CurveVector {
    return !!v && (v.isVector3 || v.isVector2)
}

function isPath(c: any): c is CurvePath<any> {
    return !!c && Array.isArray(c.curves)
}

function kindOf(c: any): Kind {
    if (c.isLineCurve || c.isLineCurve3) return 'line'
    if (c.isCubicBezierCurve || c.isCubicBezierCurve3) return 'cubic'
    if (c.isQuadraticBezierCurve || c.isQuadraticBezierCurve3) return 'quad'
    if ((c.isCatmullRomCurve3 || c.isSplineCurve) && Array.isArray(c.points)) return 'spline'
    return 'other'
}

/** The keys of a curve in curve order, and which ones are anchors */
function partKeys(c: any, kind: Kind): {key: string, anchor: boolean}[] {
    switch (kind) {
    case 'line': return [{key: 'v1', anchor: true}, {key: 'v2', anchor: true}]
    case 'cubic': return [{key: 'v0', anchor: true}, {key: 'v1', anchor: false}, {key: 'v2', anchor: false}, {key: 'v3', anchor: true}]
    case 'quad': return [{key: 'v0', anchor: true}, {key: 'v1', anchor: false}, {key: 'v2', anchor: true}]
    case 'spline': return (c.points as any[]).map((_, i) => ({key: 'points.' + i, anchor: true}))
    default: {
        // another curve type with vector fields: its points, shown as anchors
        const res = ['v0', 'v1', 'v2', 'v3'].filter(k => isVec(c[k])).map(key => ({key, anchor: true}))
        if (Array.isArray(c.points)) (c.points as any[]).forEach((p, i) => isVec(p) && res.push({key: 'points.' + i, anchor: true}))
        return res
    }
    }
}

function getVec(c: any, key: string): CurveVector {
    return key.startsWith('points.') ? c.points[+key.slice(7)] : c[key]
}

function same(a: CurveVector, b: CurveVector) {
    return a === b || a.x === b.x && a.y === b.y && (a as Vector3).z === (b as Vector3).z
}

function leaves(curve: any, prefix: string, out: {curve: any, prefix: string, parent?: CurvePath<any>, index: number}[], parent?: CurvePath<any>, index = 0) {
    if (isPath(curve)) curve.curves.forEach((c, i) => leaves(c, prefix + 'curves.' + i + '.', out, curve, i))
    else if (curve) out.push({curve, prefix, parent, index})
    return out
}

function analyze(curve: Curve<any> | undefined | null): Analysis {
    const points: CurveEditPoint[] = []
    const parts: Part[] = []
    if (!curve) return {points, parts}
    for (const leaf of leaves(curve, '', [])) {
        const kind = kindOf(leaf.curve)
        const keys = partKeys(leaf.curve, kind)
        const part: Part = {curve: leaf.curve, kind, parent: leaf.parent, indexInParent: leaf.index, pointIdx: [], anchorIdx: [], segments: 0}
        const prev = parts[parts.length - 1]
        const prevEnd = prev?.anchorIdx[prev.anchorIdx.length - 1]
        keys.forEach(({key, anchor}, i) => {
            const vec = getVec(leaf.curve, key)
            if (!isVec(vec)) return
            const k = leaf.prefix + key
            let idx: number
            // the start of a curve of a path, at the end of the curve before it: one point, the joint. The curves of a
            // path follow each other, so an equal vector is the joint too (a path loaded from a file shares no vector)
            if (i === 0 && anchor && prevEnd !== undefined && same(points[prevEnd].vec, vec)) {
                idx = prevEnd
                points[idx].vecs.push(vec)
                points[idx].keys.push(k)
            } else {
                idx = points.length
                points.push({vec, vecs: [vec], keys: [k], kind: anchor ? 'anchor' : 'control', anchors: []})
            }
            part.pointIdx.push(idx)
            if (anchor) part.anchorIdx.push(idx)
        })
        // the anchors each control point pulls on
        if (kind === 'cubic' && part.pointIdx.length === 4) {
            const [a0, c1, c2, a1] = part.pointIdx
            points[c1].anchors.push(a0)
            points[c2].anchors.push(a1)
        } else if (kind === 'quad' && part.pointIdx.length === 3) {
            const [a0, c, a1] = part.pointIdx
            points[c].anchors.push(a0, a1)
        }
        const n = part.anchorIdx.length
        part.segments = kind === 'spline' ? leaf.curve.closed ? n : n - 1 : kind === 'other' ? 0 : 1
        parts.push(part)
    }
    // a closed path: the end of the last curve is the start of the first one. The same vector, or an equal one in a path
    // with `autoClose` (a file shares no vector): an open path whose end is moved onto its start stays open
    if (parts.length > 1) {
        const first = parts[0], last = parts[parts.length - 1]
        const a = first.anchorIdx[0], b = last.anchorIdx[last.anchorIdx.length - 1]
        const joint = a !== undefined && b !== undefined && a !== b &&
            (points[b].vecs.some(v => points[a].vecs.includes(v)) || isPath(curve) && curve.autoClose && same(points[a].vec, points[b].vec))
        if (joint) merge(points, parts, b, a)
    }
    return {points, parts}
}

/** Merge point `from` into point `into`, and renumber the indices after `from` */
function merge(points: CurveEditPoint[], parts: Part[], from: number, into: number) {
    const p = points[from]
    points[into].vecs.push(...p.vecs)
    points[into].keys.push(...p.keys)
    points.splice(from, 1)
    const re = (i: number) => i === from ? into : i > from ? i - 1 : i
    for (const pt of points) pt.anchors = pt.anchors.map(re)
    for (const part of parts) {
        part.pointIdx = part.pointIdx.map(re)
        part.anchorIdx = part.anchorIdx.map(re)
    }
}

/**
 * The editable points of a three.js curve, in the order of the curve: `v0`..`v3` of lines and Beziers, `points` of
 * splines, and the points of each curve of a `CurvePath` (`curves.i.*`), with each joint between two curves once.
 * The vectors are the ones of the curve (not copies).
 */
export function getCurveEditPoints(curve: Curve<any> | undefined | null): CurveEditPoint[] {
    return analyze(curve).points
}

/**
 * Every vector of a curve, each once, in the structure of the curve (not merged by position), for a snapshot of its
 * points: keep each vector with its value, see {@link snapshotCurve}.
 */
export function getCurveVectors(curve: Curve<any> | undefined | null): CurveVector[] {
    const res = new Set<CurveVector>()
    if (curve) for (const leaf of leaves(curve, '', [])) {
        for (const {key} of partKeys(leaf.curve, kindOf(leaf.curve))) {
            const vec = getVec(leaf.curve, key)
            if (isVec(vec)) res.add(vec)
        }
    }
    return [...res]
}

/** The vectors of a curve with copies of their values, see {@link restoreCurve} */
export type CurveSnapshot = [CurveVector, CurveVector][]

/** Each vector of the curve with a copy of its value, to put back with {@link restoreCurve} (for undo) */
export function snapshotCurve(curve: Curve<any> | undefined | null): CurveSnapshot {
    return getCurveVectors(curve).map(v => [v, v.clone()])
}

/** Put back the values of a {@link snapshotCurve} into the same vectors, and update the arc lengths of the curve */
export function restoreCurve(curve: Curve<any>, snapshot: CurveSnapshot) {
    for (const [v, value] of snapshot) (v as Vector3).copy(value as Vector3)
    updateCurveArcLengths(curve)
}

/**
 * Call after changing the points of a curve. `CurvePath.updateArcLengths` keeps the cached lengths of its curves, so
 * the lengths of each curve are reset too.
 */
export function updateCurveArcLengths(curve: Curve<any>) {
    if (isPath(curve)) curve.curves.forEach(updateCurveArcLengths)
    curve.updateArcLengths()
}

function setVec(v: CurveVector, p: {x: number, y: number, z?: number}) {
    v.x = p.x
    v.y = p.y
    if ((v as Vector3).isVector3) (v as Vector3).z = p.z ?? 0
}

function toV3(v: {x: number, y: number, z?: number}) {
    return new Vector3(v.x, v.y, v.z ?? 0)
}

export interface SetCurvePointOptions {
    /** Moving an anchor moves its cubic Bezier handles by the same amount, as in Figma or Illustrator. Default `true` */
    moveHandles?: boolean
    /**
     * Moving a handle of a smooth point (two handles on one line through the anchor) turns the other handle to keep
     * the point smooth; its length stays. Default `true`
     */
    keepSmooth?: boolean
}

/**
 * A function that moves the point `index` of {@link getCurveEditPoints}, for a drag: it keeps the vectors of the point
 * (and of the handles that move with it) from now, not the index, so the drag moves the same point when it passes over
 * another one. Each call sets the point (all its vectors) to a position in the space of the curve (a 2D curve takes
 * `x` and `y`) and updates the arc lengths. Null when there is no such point.
 */
export function curvePointMover(curve: Curve<any>, index: number, options: SetCurvePointOptions = {}): ((position: {x: number, y: number, z?: number}) => void) | null {
    const points = getCurveEditPoints(curve)
    const p = points[index]
    if (!p) return null
    // the handles that move with an anchor
    const handles = p.kind === 'anchor' && (options.moveHandles ?? true) ?
        points.filter(c => c.kind === 'control' && c.anchors.length === 1 && c.anchors[0] === index) : []
    // a handle of a smooth point (the two handles point in opposite directions): the other one turns with it
    let smooth: {other: CurveEditPoint, anchor: CurveVector, length: number} | null = null
    if (p.kind === 'control' && p.anchors.length === 1 && (options.keepSmooth ?? true)) {
        const ai = p.anchors[0]
        const others = points.filter(c => c !== p && c.kind === 'control' && c.anchors.length === 1 && c.anchors[0] === ai)
        if (others.length === 1) {
            const anchor = toV3(points[ai].vec)
            const d0 = toV3(p.vec).sub(anchor), d1 = toV3(others[0].vec).sub(anchor)
            const l0 = d0.length(), l1 = d1.length()
            if (l0 > 1e-9 && l1 > 1e-9 && d0.dot(d1) / (l0 * l1) < -0.9999) smooth = {other: others[0], anchor: points[ai].vec, length: l1}
        }
    }
    return (position) => {
        const delta = toV3(position).sub(toV3(p.vec))
        for (const c of handles) {
            const q = toV3(c.vec).add(delta)
            c.vecs.forEach(v => setVec(v, q))
        }
        if (smooth) {
            const anchor = toV3(smooth.anchor)
            const dir = toV3(position).sub(anchor)
            if (dir.lengthSq() > 1e-18) {
                const q = anchor.addScaledVector(dir.normalize(), -smooth.length)
                smooth.other.vecs.forEach(v => setVec(v, q))
            }
        }
        p.vecs.forEach(v => setVec(v, position))
        updateCurveArcLengths(curve)
    }
}

/**
 * Set the point `index` of {@link getCurveEditPoints} (all its vectors) to a position in the space of the curve. A 2D
 * curve takes `x` and `y`. Updates the arc lengths of the curve. For a drag, use {@link curvePointMover}.
 */
export function setCurveEditPoint(curve: Curve<any>, index: number, position: {x: number, y: number, z?: number}, options: SetCurvePointOptions = {}) {
    curvePointMover(curve, index, options)?.(position)
}

/**
 * A copy of the curve. Vectors that are shared in the curve (the joints of a path) are shared in the copy, and the
 * copy shares no vector with the curve.
 */
export function cloneCurve<T extends Curve<any>>(curve: T, map = new Map<CurveVector, CurveVector>()): T {
    const v = (x: CurveVector) => {
        let y = map.get(x)
        if (!y) {
            y = x.clone()
            map.set(x, y)
        }
        return y
    }
    if (isPath(curve)) {
        const path = new (curve.constructor as any)() as CurvePath<any>
        path.autoClose = curve.autoClose
        curve.curves.forEach(c => path.curves.push(cloneCurve(c, map)))
        return path as any
    }
    const c = curve.clone() as any
    for (const k of ['v0', 'v1', 'v2', 'v3']) if (isVec((curve as any)[k])) c[k] = v((curve as any)[k])
    if (Array.isArray((curve as any).points)) c.points = (curve as any).points.map((p: any) => isVec(p) ? v(p) : p)
    return c
}

/** True when {@link addCurvePoint} can add a point to the curve: lines, Beziers, splines and paths of them */
export function canAddCurvePoints(curve: Curve<any> | undefined | null): boolean {
    return getCurveSegments(curve).length > 0
}

function partOfSegment(parts: Part[], segment: number) {
    let s = segment
    for (const part of parts) {
        if (s < part.segments) return {part, local: s}
        s -= part.segments
    }
    return undefined
}

/** The parameter of a spline at `t` of its segment `i` */
function splineT(c: any, i: number, t = 0.5) {
    const n = c.points.length
    return (i + t) / (c.closed ? n : n - 1)
}

/** The segments of a curve: between two anchors of a line, a Bezier or a spline. Empty for other curves (an ellipse) */
export function getCurveSegments(curve: Curve<any> | undefined | null): CurveSegment[] {
    const {parts} = analyze(curve)
    const res: CurveSegment[] = []
    for (const part of parts) {
        const a = part.anchorIdx
        for (let i = 0; i < part.segments; i++) {
            const at = (t: number) => toV3(part.curve.getPoint(part.kind === 'spline' ? splineT(part.curve, i, t) : t))
            res.push({index: res.length, from: a[i], to: a[(i + 1) % a.length], mid: at(0.5), at})
        }
    }
    return res
}

function lerp(a: CurveVector, b: CurveVector, t: number): CurveVector {
    return (a.clone() as any).lerp(b, t)
}

/** The curve split in two at `t` (de Casteljau), sharing the new middle point; the ends stay the same vectors */
function split(c: any, kind: Kind, t: number): any[] {
    const is3 = (c.v0 ?? c.v1).isVector3 === true
    if (kind === 'line') {
        const m = lerp(c.v1, c.v2, t)
        return is3 ? [new LineCurve3(c.v1, m as Vector3), new LineCurve3(m as Vector3, c.v2)] :
            [new LineCurve(c.v1, m as Vector2), new LineCurve(m as Vector2, c.v2)]
    }
    if (kind === 'quad') {
        const a = lerp(c.v0, c.v1, t), b = lerp(c.v1, c.v2, t), m = lerp(a, b, t)
        const Q = is3 ? QuadraticBezierCurve3 : QuadraticBezierCurve
        return [new (Q as any)(c.v0, a, m), new (Q as any)(m, b, c.v2)]
    }
    const a = lerp(c.v0, c.v1, t), b = lerp(c.v1, c.v2, t), d = lerp(c.v2, c.v3, t)
    const e = lerp(a, b, t), f = lerp(b, d, t), m = lerp(e, f, t)
    const C = is3 ? CubicBezierCurve3 : CubicBezierCurve
    return [new (C as any)(c.v0, a, e, m), new (C as any)(m, f, d, c.v3)]
}

function newPath(is3: boolean): CurvePath<any> {
    return is3 ? new CurvePath3() : new CurvePath<Vector2>()
}

function startOf(part: Part): CurveVector {
    return part.kind === 'spline' ? part.curve.points[0] : part.kind === 'line' ? part.curve.v1 : part.curve.v0
}

function endOf(part: Part): CurveVector {
    return part.kind === 'spline' ? part.curve.points[part.curve.points.length - 1] : part.kind === 'cubic' ? part.curve.v3 : part.curve.v2
}

/**
 * Add a point at `t` of segment `segment` of {@link getCurveSegments} (default: its middle), and keep the shape of the
 * curve: a line or a Bezier is split in two there (de Casteljau for Beziers), with the new point shared by both
 * halves; a spline gets a point on it. A curve that is not a path (a line, a Bezier) becomes a `CurvePath3` (`CurvePath` in 2D)
 * of the two halves.
 *
 * The curve is not changed: the result is a new curve (see {@link cloneCurve}), so the old one can be put back on
 * undo. `index` is the index of the new point in {@link getCurveEditPoints} of the new curve. Null when the segment
 * does not exist.
 */
export function addCurvePoint<T extends Curve<any>>(curve: T, segment: number, t = 0.5): {curve: Curve<any>, index: number} | null {
    const next = cloneCurve(curve)
    const {parts} = analyze(next)
    const found = partOfSegment(parts, segment)
    if (!found) return null
    const {part, local} = found
    const c = part.curve
    let result: Curve<any> = next
    let added: CurveVector
    if (part.kind === 'spline') {
        added = c.getPoint(splineT(c, local, t))
        c.points.splice(local + 1, 0, added)
    } else {
        const halves = split(c, part.kind, t)
        added = endOf({...part, curve: halves[0]})
        if (part.parent) part.parent.curves.splice(part.indexInParent, 1, ...halves)
        else {
            const path = newPath((startOf(part) as Vector3).isVector3 === true)
            path.curves.push(...halves)
            result = path
        }
    }
    updateCurveArcLengths(result)
    const index = getCurveEditPoints(result).findIndex(p => p.vecs.includes(added))
    return {curve: result, index}
}

/** The handle of a curve at its start (`atEnd` false) or end, as the control point of a cubic Bezier */
function cubicHandle(part: Part, atEnd: boolean): CurveVector {
    const c = part.curve
    if (part.kind === 'cubic') return (atEnd ? c.v2 : c.v1).clone()
    if (part.kind === 'quad') return lerp(atEnd ? c.v2 : c.v0, c.v1, 2 / 3) // degree elevation
    return (atEnd ? c.v2 : c.v1).clone() // a line: no handle
}

/** The fewest anchors a curve keeps when a point is removed */
const MIN_ANCHORS = 2

/**
 * Remove the point `index` of {@link getCurveEditPoints}, with the curve kept valid:
 * - a point of a spline is removed (a spline keeps 2 points, 3 when closed),
 * - an anchor between two curves of a path joins them in one curve: a line for two lines, else a cubic Bezier with
 *   the outer handles of both,
 * - the first or the last anchor of an open path removes its curve,
 * - a cubic Bezier handle goes back to its anchor (a corner); the control point of a quadratic Bezier goes to the
 *   middle of its anchors (a straight segment).
 *
 * A curve keeps at least 2 anchors. Like {@link addCurvePoint}, the result is a new curve and the curve is not
 * changed. Null when the point cannot be removed.
 */
export function removeCurvePoint<T extends Curve<any>>(curve: T, index: number): Curve<any> | null {
    const next = cloneCurve(curve)
    const {points, parts} = analyze(next)
    const p = points[index]
    if (!p) return null
    if (p.kind === 'control') {
        if (p.anchors.length === 1) {
            const a = points[p.anchors[0]].vec
            p.vecs.forEach(v => setVec(v, a))
        } else if (p.anchors.length === 2) {
            const m = lerp(points[p.anchors[0]].vec, points[p.anchors[1]].vec, 0.5)
            p.vecs.forEach(v => setVec(v, m))
        } else return null
        updateCurveArcLengths(next)
        return next
    }
    const anchors = points.filter(q => q.kind === 'anchor').length
    if (anchors <= MIN_ANCHORS) return null
    // the curves with this anchor at the end (before) and at the start (after); a closed path has both at its ends
    const simple = (q: Part) => q.kind === 'line' || q.kind === 'cubic' || q.kind === 'quad'
    const before = parts.find(q => simple(q) && q.anchorIdx[q.anchorIdx.length - 1] === index)
    const after = parts.find(q => simple(q) && q.anchorIdx[0] === index)
    const spline = parts.find(q => q.kind === 'spline' && q.anchorIdx.includes(index))
    if (parts.some(q => q.kind === 'other' && q.anchorIdx.includes(index))) return null
    if (spline) {
        // a point of a spline that is not a joint with another curve
        const c = spline.curve
        const i = spline.anchorIdx.indexOf(index)
        const isEnd = i === 0 || i === spline.anchorIdx.length - 1
        if (isEnd && parts.length > 1) return null
        if (c.points.length <= (c.closed ? 3 : 2)) return null
        c.points.splice(i, 1)
    } else if (before && after && before !== after) {
        if (before.parent !== after.parent || !before.parent) return null
        const path = before.parent
        const is3 = (startOf(before) as Vector3).isVector3 === true
        let joined: Curve<any>
        const a = startOf(before), b = endOf(after)
        if (before.kind === 'line' && after.kind === 'line') joined = is3 ? new LineCurve3(a as Vector3, b as Vector3) : new LineCurve(a as Vector2, b as Vector2)
        else {
            const C = is3 ? CubicBezierCurve3 : CubicBezierCurve
            joined = new (C as any)(a, cubicHandle(before, false), cubicHandle(after, true), b)
        }
        // `before` is the last curve and `after` the first one of a closed path: the joined curve goes last
        const bi = path.curves.indexOf(before.curve), ai = path.curves.indexOf(after.curve)
        if (ai === bi + 1) path.curves.splice(bi, 2, joined)
        else {
            path.curves.splice(bi, 1, joined)
            path.curves.splice(ai, 1)
        }
    } else {
        const only = before ?? after
        if (!only?.parent) return null
        only.parent.curves.splice(only.parent.curves.indexOf(only.curve), 1)
    }
    updateCurveArcLengths(next)
    return next
}

/**
 * The end points of a curve: its first and last anchors, and whether it is closed. Null for a curve with no anchors.
 */
export function getCurveEnds(curve: Curve<any> | undefined | null): CurveEnds | null {
    const {parts} = analyze(curve)
    const first = parts[0], last = parts[parts.length - 1]
    const start = first?.anchorIdx[0], end = last?.anchorIdx[last.anchorIdx.length - 1]
    if (start === undefined || end === undefined) return null
    const closed = start === end || parts.length === 1 && first.kind === 'spline' && !!first.curve.closed
    return {start, end, closed}
}

export interface ExtendCurveOptions {
    /** The handle of the new point, towards the curve (a cubic Bezier control point). Default: none (the point) */
    handle?: {x: number, y: number, z?: number}
    /** The handle of the end that the curve grows from, towards the new point. Default: none (the end) */
    endHandle?: {x: number, y: number, z?: number}
    /** Always add a cubic Bezier (not a line), so the new point has a handle to pull out. Default: false */
    cubic?: boolean
}

/**
 * Add a point after the last anchor of an open 3D curve (or before the first one, `atStart`), as a pen continues a
 * path: a spline gets the point, a path gets a new curve to it that shares the end vector: a line when the end curve is
 * a line and there are no handles (and not `cubic`), else a cubic Bezier with the handles of {@link ExtendCurveOptions}. A curve that is
 * not a path (a line, a Bezier) becomes a `CurvePath3` with the new curve.
 *
 * Like {@link addCurvePoint}, the result is a new curve and the curve is not changed; `index` is the index of the new
 * point in {@link getCurveEditPoints} of the new curve. Null for a closed curve, a 2D curve, or a curve that has no
 * end to grow from (an ellipse).
 */
export function extendCurve<T extends Curve<any>>(curve: T, atStart: boolean, point: {x: number, y: number, z?: number}, options: ExtendCurveOptions = {}): {curve: Curve<any>, index: number} | null {
    const next = cloneCurve(curve)
    const {parts} = analyze(next)
    const ends = getCurveEnds(next)
    const part = atStart ? parts[0] : parts[parts.length - 1]
    if (!ends || ends.closed || !part || part.kind === 'other') return null
    const end = (atStart ? startOf(part) : endOf(part)) as Vector3
    if (!end?.isVector3) return null
    const p = toV3(point)
    let result: Curve<any> = next
    if (part.kind === 'spline') {
        if (atStart) part.curve.points.unshift(p)
        else part.curve.points.push(p)
    } else {
        const h = options.handle ? toV3(options.handle) : p.clone()
        const eh = options.endHandle ? toV3(options.endHandle) : end.clone()
        const added = !options.cubic && part.kind === 'line' && h.equals(p) && eh.equals(end) ?
            atStart ? new LineCurve3(p, end) : new LineCurve3(end, p) :
            atStart ? new CubicBezierCurve3(p, h, eh, end) : new CubicBezierCurve3(end, eh, h, p)
        let path = part.parent
        if (!path) {
            path = new CurvePath3()
            path.curves.push(next)
            result = path
        }
        if (atStart) path.curves.unshift(added)
        else path.curves.push(added)
    }
    updateCurveArcLengths(result)
    const index = getCurveEditPoints(result).findIndex(q => q.vecs.includes(p))
    return {curve: result, index}
}

export interface CloseCurveOptions {
    /** The handle of the last anchor, towards the first one. Default: none (the anchor) */
    endHandle?: {x: number, y: number, z?: number}
    /** The handle of the first anchor, towards the last one. Default: none (the anchor) */
    startHandle?: {x: number, y: number, z?: number}
}

/**
 * Close an open curve: a 3D spline (`CatmullRomCurve3`, 3 or more points) becomes closed, a path gets a curve from its last anchor to its
 * first one that shares both vectors (a line when its end curves are lines and there are no handles, else a cubic
 * Bezier with the handles of {@link CloseCurveOptions}), and `autoClose`, so it is still closed when loaded from a file.
 * A curve that is not a path becomes a path. The result is a new
 * curve, as with {@link addCurvePoint}. Null for a closed curve, a curve with fewer than 2 anchors (3 for a straight
 * close), a 2D spline (`SplineCurve`, which cannot be closed), or a spline that is part of a path.
 */
export function closeCurve<T extends Curve<any>>(curve: T, options: CloseCurveOptions = {}): Curve<any> | null {
    const next = cloneCurve(curve)
    const {points, parts} = analyze(next)
    const ends = getCurveEnds(next)
    const first = parts[0], last = parts[parts.length - 1]
    if (!ends || ends.closed || !first || !last) return null
    const anchors = points.filter(q => q.kind === 'anchor').length
    if (parts.length === 1 && first.kind === 'spline') {
        // a 2D SplineCurve has no `closed` (three.js draws it open)
        if (!first.curve.isCatmullRomCurve3 || first.curve.points.length < 3) return null
        first.curve.closed = true
        updateCurveArcLengths(next)
        return next
    }
    if ([first.kind, last.kind].some(k => k === 'spline' || k === 'other') || first.parent !== last.parent) return null
    const s = startOf(first), e = endOf(last)
    const is3 = (s as Vector3).isVector3 === true
    const v = (x: {x: number, y: number, z?: number} | undefined, d: CurveVector) => x ? is3 ? toV3(x) : new Vector2(x.x, x.y) : d.clone()
    const eh = v(options.endHandle, e), sh = v(options.startHandle, s)
    const straight = same(eh, e) && same(sh, s)
    if (anchors < 2 || straight && anchors < 3) return null
    let joint: Curve<any>
    if (straight && first.kind === 'line' && last.kind === 'line') joint = is3 ? new LineCurve3(e as Vector3, s as Vector3) : new LineCurve(e as Vector2, s as Vector2)
    else joint = new ((is3 ? CubicBezierCurve3 : CubicBezierCurve) as any)(e, eh, sh, s)
    let result: Curve<any> = next
    let path = last.parent
    if (!path) {
        path = newPath(is3)
        path.curves.push(next)
        result = path
    }
    path.curves.push(joint)
    // saved with the path (CurvePath.toJSON), so a loaded path is closed too; it adds no line, as the path ends at its start
    ;(result as CurvePath<any>).autoClose = true
    updateCurveArcLengths(result)
    return result
}

/** The index of the anchor `index` among the anchors of `points`; -1 for a control point */
function anchorOrdinal(points: CurveEditPoint[], index: number) {
    if (points[index]?.kind !== 'anchor') return -1
    let n = 0
    for (let i = 0; i < index; i++) if (points[i].kind === 'anchor') n++
    return n
}

function anchorAt(points: CurveEditPoint[], ordinal: number) {
    for (let i = 0, n = 0; i < points.length; i++) if (points[i].kind === 'anchor' && n++ === ordinal) return i
    return -1
}

/** The cubic Beziers of a spline: each point gets handles along its Catmull-Rom tangent, so the shape stays close */
function splineToCubics(c: any, is3: boolean): Curve<any>[] {
    const pts = c.points as CurveVector[], n = pts.length, closed = !!c.closed
    // the end of an open spline: a point mirrored past it, as CatmullRomCurve3 does
    const at = (i: number) => closed ? pts[(i + n) % n] : i < 0 ? lerp(pts[0], pts[1], -1) : i >= n ? lerp(pts[n - 1], pts[n - 2], -1) : pts[i]
    const C = is3 ? CubicBezierCurve3 : CubicBezierCurve
    const res: Curve<any>[] = []
    for (let i = 0; i < (closed ? n : n - 1); i++) {
        const a = pts[i], b = pts[(i + 1) % n]
        const h1 = (a.clone() as any).addScaledVector((at(i + 1).clone() as any).sub(at(i - 1)), 1 / 6)
        const h2 = (b.clone() as any).addScaledVector((at(i + 2).clone() as any).sub(at(i)), -1 / 6)
        res.push(new (C as any)(a, h1, h2, b))
    }
    return res
}

/**
 * The curve with each segment as a cubic Bezier, so each anchor has handles: a line gets handles on its anchors (a
 * corner, the same shape), a quadratic Bezier is elevated (the same shape), a spline gets handles along its tangents
 * (a close shape). The anchors stay, in the same order. `index` (an anchor of {@link getCurveEditPoints}) gives the
 * index of the same anchor in the result (-1 for a control point).
 *
 * The curve itself when it has only cubic Beziers, else a new curve (a path when it has more than one segment).
 * Null for a curve with a part of another type (an ellipse).
 */
export function curveToBezier<T extends Curve<any>>(curve: T, index = -1): {curve: Curve<any>, index: number} | null {
    const {points, parts} = analyze(curve)
    if (!parts.length || parts.some(q => q.kind === 'other' || q.kind === 'spline' && q.curve.points.length < 2)) return null
    if (parts.every(q => q.kind === 'cubic')) return {curve, index: points[index]?.kind === 'anchor' ? index : -1}
    const ordinal = anchorOrdinal(points, index)
    const closed = !!getCurveEnds(curve)?.closed
    const next = cloneCurve(curve)
    const a = analyze(next)
    const is3 = (a.points[0].vec as Vector3).isVector3 === true
    const C = (is3 ? CubicBezierCurve3 : CubicBezierCurve) as any
    const convert = (part: Part): Curve<any>[] => {
        const c = part.curve
        if (part.kind === 'cubic') return [c]
        if (part.kind === 'line') return [new C(c.v1, c.v1.clone(), c.v2.clone(), c.v2)]
        if (part.kind === 'quad') return [new C(c.v0, lerp(c.v0, c.v1, 2 / 3), lerp(c.v2, c.v1, 2 / 3), c.v2)]
        return splineToCubics(c, is3)
    }
    let result: Curve<any>
    if (isPath(next)) {
        // from the last part, so the index of each part in its path stays right
        for (let i = a.parts.length - 1; i >= 0; i--) {
            const part = a.parts[i]
            part.parent!.curves.splice(part.indexInParent, 1, ...convert(part))
        }
        result = next
    } else {
        const curves = convert(a.parts[0])
        if (curves.length === 1) result = curves[0]
        else {
            const path = newPath(is3)
            path.curves.push(...curves)
            result = path
        }
    }
    if (closed && isPath(result)) result.autoClose = true
    updateCurveArcLengths(result)
    return {curve: result, index: ordinal < 0 ? -1 : anchorAt(getCurveEditPoints(result), ordinal)}
}

/** The handles of an anchor in {@link getCurveEditPoints}: towards the next anchor and towards the previous one */
export interface CurvePointHandles {
    /** The handle towards the next anchor (the first control point of the cubic Bezier after it); null when none */
    next: number | null
    /** The handle towards the previous anchor (the second control point of the cubic Bezier before it); null when none */
    prev: number | null
}

function partsAt(parts: Part[], index: number) {
    const ends = (q: Part) => q.anchorIdx[0] !== q.anchorIdx[q.anchorIdx.length - 1]
    return {
        after: parts.find(q => q.anchorIdx[0] === index && ends(q)),
        before: parts.find(q => q.anchorIdx[q.anchorIdx.length - 1] === index && ends(q)),
    }
}

/**
 * The cubic Bezier handles of the anchor `index` of {@link getCurveEditPoints}: one on each side in a path, one at an
 * end. Both null for a control point, or an anchor of a line or a spline (see {@link curveToBezier}).
 */
export function getCurvePointHandles(curve: Curve<any> | undefined | null, index: number): CurvePointHandles {
    const {points, parts} = analyze(curve)
    if (points[index]?.kind !== 'anchor') return {next: null, prev: null}
    const {after, before} = partsAt(parts, index)
    return {
        next: after?.kind === 'cubic' ? after.pointIdx[1] : null,
        prev: before?.kind === 'cubic' ? before.pointIdx[2] : null,
    }
}

function isSmooth(points: CurveEditPoint[], parts: Part[], index: number) {
    if (points[index]?.kind !== 'anchor') return false
    const a = points[index].vec
    return parts.some(q => q.kind === 'spline' && q.anchorIdx.includes(index)) ||
        points.some(c => c.kind === 'control' && c.anchors.includes(index) && !same(c.anchors.length === 1 ? c.vec : lerp(a, c.vec, 2 / 3), a))
}

/**
 * True when the anchor `index` of {@link getCurveEditPoints} is smooth: it has a handle that is not on it (a cubic
 * Bezier handle, or the control point of a quadratic Bezier), or it is a point of a spline. False for a corner (a line,
 * or handles on the anchor) and for a control point.
 */
export function isCurvePointSmooth(curve: Curve<any> | undefined | null, index: number): boolean {
    const {points, parts} = analyze(curve)
    return isSmooth(points, parts, index)
}

/** Set the handles of an anchor (in place): on it (`smooth` false), else on one line through it, see {@link setCurvePointSmooth} */
function smoothAnchor(points: CurveEditPoint[], parts: Part[], index: number, smooth: boolean) {
    const {after, before} = partsAt(parts, index)
    const out = after?.kind === 'cubic' ? after : undefined, inn = before?.kind === 'cubic' ? before : undefined
    const set = (i: number, p: Vector3) => points[i].vecs.forEach(v => setVec(v, p))
    const a = toV3(points[index].vec)
    const n = out && toV3(points[out.anchorIdx[1]].vec), p = inn && toV3(points[inn.anchorIdx[0]].vec)
    const d = smooth && n && p ? n.clone().sub(p) : null
    if (d && d.lengthSq() > 1e-18) {
        d.normalize()
        set(out!.pointIdx[1], a.clone().addScaledVector(d, n!.distanceTo(a) / 3))
        set(inn!.pointIdx[2], a.clone().addScaledVector(d, -p!.distanceTo(a) / 3))
        return
    }
    if (n) set(out!.pointIdx[1], smooth ? a.clone().lerp(n, 1 / 3) : a)
    if (p) set(inn!.pointIdx[2], smooth ? a.clone().lerp(p, 1 / 3) : a)
}

/**
 * Make the anchor `index` of {@link getCurveEditPoints} smooth or a corner (sharp):
 * - smooth: its handles go on one line through it, parallel to the line from the previous anchor to the next one, a
 *   third of the distance to each of them (at an end of an open curve: towards its neighbour),
 * - sharp: its handles go on it.
 *
 * A curve with a line, a quadratic Bezier or a spline becomes cubic Beziers first (see {@link curveToBezier}). Like
 * {@link addCurvePoint}, the result is a new curve and the curve is not changed; `index` is the index of the anchor in
 * the new curve. Null when the anchor is already so ({@link isCurvePointSmooth}), for a control point, or for a curve
 * that cannot become cubic Beziers.
 */
export function setCurvePointSmooth<T extends Curve<any>>(curve: T, index: number, smooth: boolean): {curve: Curve<any>, index: number} | null {
    if (isCurvePointSmooth(curve, index) === smooth || getCurveEditPoints(curve)[index]?.kind !== 'anchor') return null
    const res = curveToBezier(curve, index)
    if (!res || res.index < 0) return null
    const next = res.curve === curve ? cloneCurve(curve) : res.curve
    const {points, parts} = analyze(next)
    smoothAnchor(points, parts, res.index, smooth)
    updateCurveArcLengths(next)
    return {curve: next, index: res.index}
}

/**
 * Make each anchor of the curve smooth or sharp, see {@link setCurvePointSmooth}; the anchors stay. Sharp makes each
 * segment straight. The result is a new curve; null when each anchor is already so, or for a curve that cannot become
 * cubic Beziers.
 */
export function setCurveSmooth<T extends Curve<any>>(curve: T, smooth: boolean): Curve<any> | null {
    const a = analyze(curve)
    if (!a.points.some((q, i) => q.kind === 'anchor' && isSmooth(a.points, a.parts, i) !== smooth)) return null
    const res = curveToBezier(curve)
    if (!res) return null
    const next = res.curve === curve ? cloneCurve(curve) : res.curve
    const {points, parts} = analyze(next)
    // from the positions of the anchors, which do not move: the order does not matter
    points.forEach((q, i) => q.kind === 'anchor' && smoothAnchor(points, parts, i, smooth))
    updateCurveArcLengths(next)
    return next
}

/** The curve types of {@link convertCurve} */
export type ConvertCurveType = 'LineCurve' | 'LineCurve3' | 'QuadraticBezierCurve' | 'QuadraticBezierCurve3' |
    'CubicBezierCurve' | 'CubicBezierCurve3' | 'SplineCurve' | 'CatmullRomCurve3' | 'CurvePath' | 'CurvePath3'

/**
 * The curve as another type, from its points (see {@link curveToBezier}), with its shape as far as the type can keep it:
 * - a path (`CurvePath`, `CurvePath3`): the curve as cubic Beziers with shared joints, the same shape (closed stays
 *   closed, `autoClose`),
 * - a spline (`SplineCurve`, `CatmullRomCurve3`): through each anchor of the curve (a closed curve gives a closed
 *   `CatmullRomCurve3`),
 * - a cubic Bezier: from the first anchor to the last one, with the outer handles (the same shape for one segment: a
 *   line stays straight, a quadratic Bezier stays the same),
 * - a quadratic Bezier: from the first anchor to the last one, with the control point that is nearest to the cubic
 *   (the same for a line, a quadratic Bezier, or a cubic that was one),
 * - a line: from the first anchor to the last one.
 *
 * A closed curve as a line or a Bezier opens at the joint that closes it: it goes to the anchor before the start.
 *
 * A type ending in `3` is 3D, else 2D (a 3D point loses `z`). The result is a new curve; null for a curve that has no
 * anchors to convert (an ellipse, an arc) or another type.
 */
export function convertCurve(curve: Curve<any>, type: ConvertCurveType | string): Curve<any> | null {
    const res = curveToBezier(curve)
    if (!res) return null
    const is3 = type.endsWith('3')
    // the same vector for the same vector of the curve, so the joints stay shared
    const map = new Map<CurveVector, any>()
    const v = (p: CurveVector) => {
        let q = map.get(p)
        if (!q) map.set(p, q = is3 ? toV3(p) : new Vector2(p.x, p.y))
        return q
    }
    const cubics: any[] = leaves(res.curve, '', []).map(l => l.curve)
    const closed = !!getCurveEnds(curve)?.closed
    // a line or a Bezier of a closed curve: open at the joint that closes it (its ends would be the same point)
    const open = closed && cubics.length > 1 ? cubics.slice(0, -1) : cubics
    const first = open[0], last = open[open.length - 1]
    const a = v(first.v0), b = v(last.v3)
    switch (type) {
    case 'LineCurve': return new LineCurve(a, b)
    case 'LineCurve3': return new LineCurve3(a, b)
    case 'CubicBezierCurve': return new CubicBezierCurve(a, v(first.v1), v(last.v2), b)
    case 'CubicBezierCurve3': return new CubicBezierCurve3(a, v(first.v1), v(last.v2), b)
    case 'QuadraticBezierCurve':
    case 'QuadraticBezierCurve3': {
        // (3 (c1 + c2) - (a + b)) / 4: the control point of a cubic that is an elevated quadratic Bezier
        const c = v(first.v1).clone().add(v(last.v2)).multiplyScalar(3).sub(a).sub(b).multiplyScalar(0.25)
        return is3 ? new QuadraticBezierCurve3(a, c, b) : new QuadraticBezierCurve(a, c, b)
    }
    case 'SplineCurve':
    case 'CatmullRomCurve3': {
        const points = getCurveEditPoints(curve).filter(p => p.kind === 'anchor').map(p => v(p.vec))
        if (points.length < 2) return null
        return is3 ? new CatmullRomCurve3(points, closed) : new SplineCurve(points)
    }
    case 'CurvePath':
    case 'CurvePath3': {
        const path = newPath(is3)
        for (const c of cubics) path.curves.push(new ((is3 ? CubicBezierCurve3 : CubicBezierCurve) as any)(v(c.v0), v(c.v1), v(c.v2), v(c.v3)))
        if (closed) path.autoClose = true
        updateCurveArcLengths(path)
        return path
    }
    default: return null
    }
}
