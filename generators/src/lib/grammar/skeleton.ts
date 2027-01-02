// Ported from straight-skeleton 1.1.0 (the `v1` branch of https://github.com/StrandedKitty/straight-skeleton, MIT,
// vHawk / StrandedKitty; LICENSE-straight-skeleton), src/lib: SkeletonBuilder.ts, the circular lists, the event and
// chain classes, the face queues and the primitives, merged into one file. That is a TypeScript port of
// StraightSkeletonNet (https://github.com/reinterpretcat/csharp-libs/tree/master/straight_skeleton, Apache-2.0,
// reinterpretcat; LICENSE-StraightSkeletonNet), itself a C# port of kendzi-straight-skeleton
// (https://github.com/kendzi/kendzi-math, BSD-3-Clause, Tomasz Kędziora; LICENSE-kendzi-math).
//
// The algorithm: Felkel & Obdržálek's "Straight Skeleton Implementation" (1998), the wavefront of a polygon's edges
// moving inward at unit speed, tracked by the bisectors of its vertices (lavs: lists of active vertices) and a queue
// of edge events (two neighbouring bisectors meet) and split events (a reflex vertex hits an opposite edge). Kendzi's
// version adds vertex-split events and groups all events at one distance and point (`MultiEdgeEvent`,
// `MultiSplitEvent`, `PickEvent`), which is what right-angled (and 45°) footprints need.
//
// Changes from the TypeScript: the C#-style helpers (`List`, `HashSet`, `Dictionary`) are plain arrays and sets; the
// names are camelCase; holes are left out (a footprint here has none); the result is per input edge: its face (the
// region of the skeleton that edge sweeps) as points with their distances from the edge's line (`straightSkeleton`).
// The arithmetic, the epsilons, the event order and the vertex distance's rounding to 5 digits are as upstream's.

/** A 2-D vector (`Vector2d`) */
class V2 {
    constructor(public x: number, public y: number) {}

    negate(): void {
        this.x = -this.x
        this.y = -this.y
    }

    distanceTo(v: V2): number {
        const dx = this.x - v.x, dy = this.y - v.y
        return Math.sqrt(dx * dx + dy * dy)
    }

    normalized(): V2 {
        const r = 1 / Math.sqrt(this.x * this.x + this.y * this.y)
        return new V2(this.x * r, this.y * r)
    }

    dot(v: V2): number {
        return this.x * v.x + this.y * v.y
    }

    distanceSquared(v: V2): number {
        const dx = this.x - v.x, dy = this.y - v.y
        return dx * dx + dy * dy
    }

    add(v: V2): V2 {
        return new V2(this.x + v.x, this.y + v.y)
    }

    sub(v: V2): V2 {
        return new V2(this.x - v.x, this.y - v.y)
    }

    scale(s: number): V2 {
        return new V2(this.x * s, this.y * s)
    }

    equals(v: V2): boolean {
        return this.x === v.x && this.y === v.y
    }
}

/** The "no point" sentinel (`Vector2d.Empty`): compared by value */
const EMPTY = new V2(Number.MIN_VALUE, Number.MIN_VALUE)

/** A line `a·x + b·y + c = 0` (`LineLinear2d`) */
class LineLinear {
    a: number
    b: number
    c: number

    constructor(p1: V2 = EMPTY, p2: V2 = EMPTY) {
        this.a = p1.y - p2.y
        this.b = p2.x - p1.x
        this.c = p1.x * p2.y - p2.x * p1.y
    }

    setFromCoefficients(a: number, b: number, c: number): LineLinear {
        this.a = a
        this.b = b
        this.c = c
        return this
    }

    collide(other: LineLinear): V2 {
        return collideCoeff(this.a, this.b, this.c, other.a, other.b, other.c)
    }
}

function collideCoeff(a1: number, b1: number, c1: number, a2: number, b2: number, c2: number): V2 {
    const wab = a1 * b2 - a2 * b1
    const wbc = b1 * c2 - b2 * c1
    const wca = c1 * a2 - c2 * a1
    return wab === 0 ? EMPTY : new V2(wbc / wab, wca / wab)
}

/** A ray from `a` along `u` (`LineParametric2d`) */
class LineParametric {
    constructor(public a: V2, public u: V2) {}

    createLinearForm(): LineLinear {
        const x = this.a.x, y = this.a.y
        const b = -this.u.x
        const a = this.u.y
        const c = -(a * x + b * y)
        return new LineLinear().setFromCoefficients(a, b, c)
    }

    /** Where the ray meets the line, or EMPTY when it does not (ahead of the ray's start by `epsilon`) */
    static collide(ray: LineParametric, line: LineLinear, epsilon: number): V2 {
        const collide = ray.createLinearForm().collide(line)
        if (collide.equals(EMPTY)) return EMPTY
        const collideVector = collide.sub(ray.a)
        return ray.u.dot(collideVector) < epsilon ? EMPTY : collide
    }

    isOnLeftSite(point: V2, epsilon: number): boolean {
        return orthogonalRight(this.u).dot(point.sub(this.a)) < epsilon
    }

    isOnRightSite(point: V2, epsilon: number): boolean {
        return orthogonalRight(this.u).dot(point.sub(this.a)) > -epsilon
    }
}

const EMPTY_RAY = new LineParametric(EMPTY, EMPTY)

function orthogonalLeft(v: V2): V2 {
    return new V2(-v.y, v.x)
}

function orthogonalRight(v: V2): V2 {
    return new V2(v.y, -v.x)
}

function orthogonalProjection(unitVector: V2, v: V2): V2 {
    const n = new V2(unitVector.x, unitVector.y).normalized()
    const px = v.x, py = v.y, ax = n.x, ay = n.y
    return new V2(px * ax * ax + py * ax * ay, px * ax * ay + py * ay * ay)
}

/** The bisector of two edge directions, pointing inside (`BisectorNormalized`; not unit length) */
function bisectorNormalized(norm1: V2, norm2: V2): V2 {
    const e1v = orthogonalLeft(norm1)
    const e2v = orthogonalLeft(norm2)
    if (norm1.dot(norm2) > 0) return e1v.add(e2v)
    let ret = new V2(norm1.x, norm1.y)
    ret.negate()
    ret = ret.add(norm2)
    if (e1v.dot(norm2) < 0) ret.negate()
    return ret
}

const SMALL_NUM = 0.00000001

function perp(u: V2, v: V2): number {
    return u.x * v.y - u.y * v.x
}

function inCollinearRay(p: V2, rayStart: V2, rayDirection: V2): boolean {
    return !(rayDirection.dot(p.sub(rayStart)) < 0)
}

/** The first point where two rays meet, or EMPTY (`IntersectRays2D`'s `Intersect`) */
function intersectRays2D(r1: LineParametric, r2: LineParametric): V2 {
    const s1p0 = r1.a
    const s1p1 = r1.a.add(r1.u)
    const s2p0 = r2.a
    const u = r1.u
    const v = r2.u
    const w = s1p0.sub(s2p0)
    const d = perp(u, v)
    if (Math.abs(d) < SMALL_NUM) {
        if (perp(u, w) !== 0 || perp(v, w) !== 0) return EMPTY
        const du = u.dot(u)
        const dv = v.dot(v)
        if (du === 0 && dv === 0) return s1p0.equals(s2p0) ? s1p0 : EMPTY
        if (du === 0) return inCollinearRay(s1p0, s2p0, v) ? s1p0 : EMPTY
        if (dv === 0) return inCollinearRay(s2p0, s1p0, u) ? s2p0 : EMPTY
        let t0: number, t1: number
        const w2 = s1p1.sub(s2p0)
        if (v.x !== 0) {
            t0 = w.x / v.x
            t1 = w2.x / v.x
        } else {
            t0 = w.y / v.y
            t1 = w2.y / v.y
        }
        if (t0 > t1) [t0, t1] = [t1, t0]
        if (t1 < 0) return EMPTY
        t0 = t0 < 0 ? 0 : t0
        return new V2(v.x, v.y).scale(t0).add(s2p0)
    }
    const sI = perp(v, w) / d
    if (sI < 0) return EMPTY
    const tI = perp(u, w) / d
    if (tI < 0) return EMPTY
    return new V2(u.x, u.y).scale(sI).add(s1p0)
}

function polygonArea(polygon: V2[]): number {
    const n = polygon.length
    let a = 0
    for (let p = n - 1, q = 0; q < n; p = q++) a += polygon[p].x * polygon[q].y - polygon[q].x * polygon[p].y
    return a * 0.5
}

function isPointInsidePolygon(point: V2, points: V2[]): boolean {
    const n = points.length
    if (n < 3) return false
    let odd = false
    for (let i = 0; i < n; i++) {
        const n1 = points[i], n2 = points[(i + 1) % n]
        const x = point.x, y = point.y
        if (n1.y < y && n2.y >= y || n2.y < y && n1.y >= y) {
            if (n1.x + (y - n1.y) / (n2.y - n1.y) * (n2.x - n1.x) < x) odd = !odd
        }
    }
    return odd
}

// ── Circular lists (`CircularList`, `CircularNode`)

class CircularNode {
    list: CircularList<any> | null = null
    next: CircularNode | null = null
    previous: CircularNode | null = null

    addNext(node: CircularNode): void {
        this.list!.addNext(this, node)
    }

    addPrevious(node: CircularNode): void {
        this.list!.addPrevious(this, node)
    }

    remove(): void {
        this.list!.remove(this)
    }
}

class CircularList<T extends CircularNode> {
    private _first: T | null = null
    size = 0

    addNext(node: CircularNode, newNode: CircularNode): void {
        if (newNode.list !== null) throw new Error('Node is already assigned to different list!')
        newNode.list = this
        newNode.previous = node
        newNode.next = node.next
        node.next!.previous = newNode
        node.next = newNode
        this.size++
    }

    addPrevious(node: CircularNode, newNode: CircularNode): void {
        if (newNode.list !== null) throw new Error('Node is already assigned to different list!')
        newNode.list = this
        newNode.previous = node.previous
        newNode.next = node
        node.previous!.next = newNode
        node.previous = newNode
        this.size++
    }

    addLast(node: T): void {
        if (node.list !== null) throw new Error('Node is already assigned to different list!')
        if (this._first === null) {
            this._first = node
            node.list = this
            node.next = node
            node.previous = node
            this.size++
        } else this.addPrevious(this._first, node)
    }

    remove(node: CircularNode): void {
        if (node.list !== this) throw new Error('Node is not assigned to this list!')
        if (this.size <= 0) throw new Error('List is empty can\'t remove!')
        node.list = null
        if (this.size === 1) this._first = null
        else {
            if (this._first === node) this._first = this._first.next as T
            node.previous!.next = node.next
            node.next!.previous = node.previous
        }
        node.previous = null
        node.next = null
        this.size--
    }

    first(): T | null {
        return this._first
    }

    * iterate(): Generator<T> {
        let current = this._first
        let i = 0
        while (current !== null) {
            yield current
            if (++i === this.size) return
            current = current.next as T
        }
    }
}

/** An input edge (`Edge`): its line, direction and the bisectors at its ends */
class Edge extends CircularNode {
    readonly lineLinear: LineLinear
    readonly norm: V2
    bisectorNext: LineParametric = EMPTY_RAY
    bisectorPrevious: LineParametric = EMPTY_RAY

    constructor(readonly begin: V2, readonly end: V2, readonly index: number) {
        super()
        this.lineLinear = new LineLinear(begin, end)
        this.norm = end.sub(begin).normalized()
    }
}

/** A wavefront vertex (`Vertex`): its point, its distance (the event's time), its bisector and edges, its faces */
class Vertex extends CircularNode {
    readonly distance: number
    leftFace: FaceNode | null = null
    rightFace: FaceNode | null = null
    isProcessed = false

    constructor(public point: V2, distance: number, readonly bisector: LineParametric,
        readonly previousEdge: Edge | null, readonly nextEdge: Edge | null) {
        super()
        this.distance = +distance.toFixed(5)
    }
}

// ── Face queues (`PathQueue`, `PathQueueNode`, `FaceQueue`, `FaceNode`, `FaceQueueUtil`): each input edge's face as
// a chain of vertices that grows at both ends until it closes

class PathQueueNode {
    list: PathQueue | null = null
    next: PathQueueNode | null = null
    previous: PathQueueNode | null = null

    get isEnd(): boolean {
        return this.next === null || this.previous === null
    }

    addPush(node: PathQueueNode): void {
        this.list!.addPush(this, node)
    }

    addQueue(queue: PathQueueNode): PathQueueNode | null {
        if (this.list === queue.list) return null
        // upstream's loop from `this`, its first pass unrolled
        let next: PathQueueNode | null = queue.pop()
        this.addPush(queue)
        let currentQueue: PathQueueNode = queue
        let current = next
        while (current !== null) {
            next = current.pop()
            currentQueue.addPush(current)
            currentQueue = current
            current = next
        }
        return currentQueue
    }

    findEnd(): PathQueueNode {
        if (this.isEnd) return this
        // not an end: it has a previous node
        let current: PathQueueNode = this.previous!
        while (current.previous !== null) current = current.previous
        return current
    }

    pop(): PathQueueNode | null {
        return this.list!.pop(this)
    }
}

class PathQueue {
    size = 0
    first: PathQueueNode | null = null

    addPush(node: PathQueueNode, newNode: PathQueueNode): void {
        if (newNode.list !== null) throw new Error('Node is already assigned to different list!')
        if (node.next !== null && node.previous !== null) throw new Error('Can\'t push new node. Node is inside a Quere. New node can by added only at the end of queue.')
        newNode.list = this
        this.size++
        if (node.next === null) {
            newNode.previous = node
            newNode.next = null
            node.next = newNode
        } else {
            newNode.previous = null
            newNode.next = node
            node.previous = newNode
        }
    }

    addFirst(node: PathQueueNode): void {
        if (node.list !== null) throw new Error('Node is already assigned to different list!')
        if (this.first !== null) throw new Error('First element already exist!')
        this.first = node
        node.list = this
        node.next = null
        node.previous = null
        this.size++
    }

    pop(node: PathQueueNode): PathQueueNode | null {
        if (node.list !== this) throw new Error('Node is not assigned to this list!')
        if (this.size <= 0) throw new Error('List is empty can\'t remove!')
        if (!node.isEnd) throw new Error('Can pop only from end of queue!')
        node.list = null
        let previous: PathQueueNode | null = null
        if (this.size === 1) this.first = null
        else {
            if (this.first === node) {
                if (node.next !== null) this.first = node.next
                else if (node.previous !== null) this.first = node.previous
                else throw new Error('Ups ?')
            }
            if (node.next !== null) {
                node.next.previous = null
                previous = node.next
            } else if (node.previous !== null) {
                node.previous.next = null
                previous = node.previous
            }
        }
        node.previous = null
        node.next = null
        this.size--
        return previous
    }

    * iterate(): Generator<PathQueueNode> {
        let current: PathQueueNode | null = this.first !== null ? this.first.findEnd() : null
        let i = 0
        while (current !== null) {
            yield current
            if (++i === this.size) return
            current = current.next
        }
    }
}

class FaceQueue extends PathQueue {
    edge: Edge | null = null
    closed = false

    get isUnconnected(): boolean {
        return this.edge === null
    }

    override addPush(node: PathQueueNode, newNode: PathQueueNode): void {
        if (this.closed) throw new Error('Can\'t add node to closed FaceQueue')
        super.addPush(node, newNode)
    }

    close(): void {
        this.closed = true
    }
}

class FaceNode extends PathQueueNode {
    constructor(readonly vertex: Vertex) {
        super()
    }

    get faceQueue(): FaceQueue {
        return this.list as FaceQueue
    }

    get isQueueUnconnected(): boolean {
        return this.faceQueue.isUnconnected
    }

    queueClose(): void {
        this.faceQueue.close()
    }
}

function connectQueues(firstFace: FaceNode, secondFace: FaceNode): void {
    if (firstFace.list === null) throw new Error('firstFace.list cannot be null.')
    if (secondFace.list === null) throw new Error('secondFace.list cannot be null.')
    if (firstFace.list === secondFace.list) {
        if (!firstFace.isEnd || !secondFace.isEnd) throw new Error('try to connect the same list not on end nodes')
        if (firstFace.isQueueUnconnected || secondFace.isQueueUnconnected) throw new Error('can\'t close node queue not conected with edges')
        firstFace.queueClose()
        return
    }
    if (!firstFace.isQueueUnconnected && !secondFace.isQueueUnconnected) {
        throw new Error('can\'t connect two diffrent queues if each of them is connected to edge')
    }
    if (!firstFace.isQueueUnconnected) {
        const qLeft = secondFace.faceQueue
        firstFace.addQueue(secondFace)
        qLeft.close()
    } else {
        const qRight = firstFace.faceQueue
        secondFace.addQueue(firstFace)
        qRight.close()
    }
}

// ── Lav helpers (`LavUtil`)

function isSameLav(v1: Vertex, v2: Vertex): boolean {
    if (v1.list === null || v2.list === null) return false
    return v1.list === v2.list
}

function removeFromLav(vertex: Vertex | null): void {
    if (vertex === null || vertex.list === null) return
    vertex.remove()
}

function cutLavPart(startVertex: Vertex, endVertex: Vertex): Vertex[] {
    const ret: Vertex[] = []
    const size = startVertex.list!.size
    let next = startVertex
    for (let i = 0; i < size; i++) {
        const current = next
        next = current.next as Vertex
        current.remove()
        ret.push(current)
        if (current === endVertex) return ret
    }
    throw new Error('End vertex can\'t be found in start vertex lav')
}

function mergeBeforeBaseVertex(base: Vertex, merged: Vertex): void {
    const size = merged.list!.size
    for (let i = 0; i < size; i++) {
        const nextMerged = merged.next as Vertex
        nextMerged.remove()
        base.addPrevious(nextMerged)
    }
}

// ── Events (`SkeletonEvent` and its kinds) and chains (`IChain`: `EdgeChain`, `SplitChain`, `SingleEdgeChain`)

abstract class SkeletonEvent {
    protected constructor(public v: V2, public distance: number) {}

    abstract get isObsolete(): boolean
}

class EdgeEvent extends SkeletonEvent {
    constructor(point: V2, distance: number, readonly previousVertex: Vertex, readonly nextVertex: Vertex) {
        super(point, distance)
    }

    override get isObsolete(): boolean {
        return this.previousVertex.isProcessed || this.nextVertex.isProcessed
    }
}

class SplitEvent extends SkeletonEvent {
    constructor(point: V2, distance: number, readonly parent: Vertex, readonly oppositeEdge: Edge | null) {
        super(point, distance)
    }

    override get isObsolete(): boolean {
        return this.parent.isProcessed
    }
}

class VertexSplitEvent extends SplitEvent {
    constructor(point: V2, distance: number, parent: Vertex) {
        super(point, distance, parent, null)
    }
}

/** upstream's `ChainType` (its `Edge` is `OpenEdge` here, beside the class `Edge`) */
const enum ChainType {OpenEdge, ClosedEdge, Split}

interface Chain {
    readonly previousEdge: Edge
    readonly nextEdge: Edge
    readonly previousVertex: Vertex
    readonly nextVertex: Vertex
    readonly currentVertex: Vertex | null
    readonly chainType: ChainType
}

class EdgeChain implements Chain {
    private readonly _closed: boolean

    constructor(readonly edgeList: EdgeEvent[]) {
        this._closed = this.previousVertex === this.nextVertex
    }

    get previousEdge(): Edge {
        return this.edgeList[0].previousVertex.previousEdge!
    }

    get nextEdge(): Edge {
        return this.edgeList[this.edgeList.length - 1].nextVertex.nextEdge!
    }

    get previousVertex(): Vertex {
        return this.edgeList[0].previousVertex
    }

    get nextVertex(): Vertex {
        return this.edgeList[this.edgeList.length - 1].nextVertex
    }

    get currentVertex(): Vertex | null {
        return null
    }

    get chainType(): ChainType {
        return this._closed ? ChainType.ClosedEdge : ChainType.OpenEdge
    }
}

class SingleEdgeChain implements Chain {
    private readonly _previousVertex: Vertex

    constructor(private readonly _oppositeEdge: Edge, private readonly _nextVertex: Vertex) {
        this._previousVertex = _nextVertex.previous as Vertex
    }

    get previousEdge(): Edge {
        return this._oppositeEdge
    }

    get nextEdge(): Edge {
        return this._oppositeEdge
    }

    get previousVertex(): Vertex {
        return this._previousVertex
    }

    get nextVertex(): Vertex {
        return this._nextVertex
    }

    get currentVertex(): Vertex | null {
        return null
    }

    get chainType(): ChainType {
        return ChainType.Split
    }
}

class SplitChain implements Chain {
    constructor(private readonly _splitEvent: SplitEvent) {}

    get oppositeEdge(): Edge | null {
        return this._splitEvent instanceof VertexSplitEvent ? null : this._splitEvent.oppositeEdge
    }

    get previousEdge(): Edge {
        return this._splitEvent.parent.previousEdge!
    }

    get nextEdge(): Edge {
        return this._splitEvent.parent.nextEdge!
    }

    get previousVertex(): Vertex {
        return this._splitEvent.parent.previous as Vertex
    }

    get nextVertex(): Vertex {
        return this._splitEvent.parent.next as Vertex
    }

    get currentVertex(): Vertex | null {
        return this._splitEvent.parent
    }

    get chainType(): ChainType {
        return ChainType.Split
    }
}

class MultiEdgeEvent extends SkeletonEvent {
    constructor(point: V2, distance: number, readonly chain: EdgeChain) {
        super(point, distance)
    }

    override get isObsolete(): boolean {
        return false
    }
}

class PickEvent extends SkeletonEvent {
    constructor(point: V2, distance: number, readonly chain: EdgeChain) {
        super(point, distance)
    }

    override get isObsolete(): boolean {
        return false
    }
}

class MultiSplitEvent extends SkeletonEvent {
    constructor(point: V2, distance: number, readonly chains: Chain[]) {
        super(point, distance)
    }

    override get isObsolete(): boolean {
        return false
    }
}

/** A binary min-heap by distance (`PriorityQueue` with `SkeletonEventDistanseComparer`), as upstream's indexing */
class EventQueue {
    private readonly _heap: SkeletonEvent[] = []

    private static _compare(a: SkeletonEvent, b: SkeletonEvent): number {
        return a.distance > b.distance ? 1 : a.distance < b.distance ? -1 : 0
    }

    add(item: SkeletonEvent): void {
        const h = this._heap
        let n = h.length
        h.push(item)
        while (n !== 0) {
            const p = Math.floor(n / 2)
            if (EventQueue._compare(h[n], h[p]) >= 0) break
            const tmp = h[n]
            h[n] = h[p]
            h[p] = tmp
            n = p
        }
    }

    get empty(): boolean {
        return this._heap.length === 0
    }

    peek(): SkeletonEvent | null {
        return this._heap.length === 0 ? null : this._heap[0]
    }

    next(): SkeletonEvent {
        const h = this._heap
        const val = h[0]
        const nMax = h.length - 1
        h[0] = h[nMax]
        h.splice(nMax, 1)
        let p = 0
        for (;;) {
            let c = p * 2
            if (c >= nMax) break
            if (c + 1 < nMax && EventQueue._compare(h[c + 1], h[c]) < 0) c++
            if (EventQueue._compare(h[p], h[c]) <= 0) break
            const tmp = h[p]
            h[p] = h[c]
            h[c] = tmp
            p = c
        }
        return val
    }
}

/** A split candidate of a vertex on an opposite edge (`SplitCandidate`) */
interface SplitCandidate {
    point: V2
    distance: number
    oppositeEdge: Edge | null
    oppositePoint: V2
}

const SPLIT_EPSILON = 1e-10

/** The builder (`SkeletonBuilder`): one run over one polygon */
class SkeletonBuilder {
    private readonly _queue = new EventQueue()
    private readonly _sLav = new Set<CircularList<Vertex>>()
    readonly faces: FaceQueue[] = []
    private readonly _edges: Edge[] = []

    /** `Build` for a counter-clockwise polygon without holes */
    build(polygon: V2[]): void {
        this._initSlav(polygon)
        this._initEvents()
        let count = 0
        while (!this._queue.empty) {
            if (++count > 10000) throw new Error('Too many interaction: bug?')
            const levelHeight = this._queue.peek()!.distance
            for (const event of this._loadAndGroupLevelEvents()) {
                if (event.isObsolete) continue
                if (event instanceof EdgeEvent) throw new Error('All edge@events should be converted to MultiEdgeEvents for given level')
                if (event instanceof SplitEvent) throw new Error('All split events should be converted to MultiSplitEvents for given level')
                if (event instanceof MultiSplitEvent) this._multiSplitEvent(event)
                else if (event instanceof PickEvent) this._pickEvent(event)
                else if (event instanceof MultiEdgeEvent) this._multiEdgeEvent(event)
                else throw new Error('Unknown event type')
            }
            this._processTwoNodeLavs()
            this._removeEventsUnderHeight(levelHeight)
            for (const lav of [...this._sLav]) if (lav.size === 0) this._sLav.delete(lav)
        }
    }

    private _processTwoNodeLavs(): void {
        for (const lav of this._sLav) {
            if (lav.size === 2) {
                const first = lav.first()!
                const last = first.next as Vertex
                connectQueues(first.leftFace!, last.rightFace!)
                connectQueues(first.rightFace!, last.leftFace!)
                first.isProcessed = true
                last.isProcessed = true
                removeFromLav(first)
                removeFromLav(last)
            }
        }
    }

    private _multiEdgeEvent(event: MultiEdgeEvent): void {
        const center = event.v
        const edgeList = event.chain.edgeList
        const previousVertex = event.chain.previousVertex
        previousVertex.isProcessed = true
        const nextVertex = event.chain.nextVertex
        nextVertex.isProcessed = true
        const bisector = calcBisector(center, previousVertex.previousEdge!, nextVertex.nextEdge!)
        const edgeVertex = new Vertex(center, event.distance, bisector, previousVertex.previousEdge, nextVertex.nextEdge)
        addFaceLeft(edgeVertex, previousVertex)
        addFaceRight(edgeVertex, nextVertex)
        previousVertex.addPrevious(edgeVertex)
        addMultiBackFaces(edgeList, edgeVertex)
        this._computeEvents(edgeVertex)
    }

    private _pickEvent(event: PickEvent): void {
        const vertex = new Vertex(event.v, event.distance, EMPTY_RAY, null, null)
        vertex.isProcessed = true
        addMultiBackFaces(event.chain.edgeList, vertex)
    }

    private _multiSplitEvent(event: MultiSplitEvent): void {
        const chains = event.chains
        const center = event.v
        this._createOppositeEdgeChains(chains, center)
        // `ChainComparer`: by the angle of each chain's previous edge's start around the centre
        const angle = (c: Chain) => Math.atan2(c.previousEdge.begin.y - center.y, c.previousEdge.begin.x - center.x)
        chains.sort((x, y) => x === y ? 0 : angle(x) > angle(y) ? 1 : -1)
        let lastFaceNode: FaceNode | null = null
        let n = chains.length
        for (let i = 0; i < n; i++) {
            const chainBegin = chains[i]
            const chainEnd = chains[(i + 1) % n]
            const newVertex = createMultiSplitVertex(chainBegin.nextEdge, chainEnd.previousEdge, center, event.distance)
            const beginNextVertex = chainBegin.nextVertex
            const endPreviousVertex = chainEnd.previousVertex
            correctBisectorDirection(newVertex.bisector, beginNextVertex, endPreviousVertex, chainBegin.nextEdge, chainEnd.previousEdge)
            if (isSameLav(beginNextVertex, endPreviousVertex)) {
                const lavPart = cutLavPart(beginNextVertex, endPreviousVertex)
                const lav = new CircularList<Vertex>()
                this._sLav.add(lav)
                lav.addLast(newVertex)
                for (const vertex of lavPart) lav.addLast(vertex)
            } else {
                mergeBeforeBaseVertex(beginNextVertex, endPreviousVertex)
                endPreviousVertex.addNext(newVertex)
            }
            this._computeEvents(newVertex)
            lastFaceNode = addSplitFaces(lastFaceNode, chainBegin, chainEnd, newVertex)
        }
        n = chains.length
        for (let i = 0; i < n; i++) {
            const chainBegin = chains[i]
            const chainEnd = chains[(i + 1) % n]
            removeFromLav(chainBegin.currentVertex)
            removeFromLav(chainEnd.currentVertex)
            if (chainBegin.currentVertex !== null) chainBegin.currentVertex.isProcessed = true
            if (chainEnd.currentVertex !== null) chainEnd.currentVertex.isProcessed = true
        }
    }

    private _createOppositeEdgeChains(chains: Chain[], center: V2): void {
        const oppositeEdges = new Set<Edge>()
        const oppositeEdgeChains: Chain[] = []
        const chainsForRemoval: Chain[] = []
        for (const chain of chains) {
            if (chain instanceof SplitChain) {
                const oppositeEdge = chain.oppositeEdge
                if (oppositeEdge !== null && !oppositeEdges.has(oppositeEdge)) {
                    const nextVertex = this._findOppositeEdgeLav(oppositeEdge, center)
                    if (nextVertex !== null) oppositeEdgeChains.push(new SingleEdgeChain(oppositeEdge, nextVertex))
                    else chainsForRemoval.push(chain)
                    oppositeEdges.add(oppositeEdge)
                }
            }
        }
        for (const chain of chainsForRemoval) {
            for (let i = chains.length - 1; i >= 0; i--) if (chains[i] === chain) chains.splice(i, 1)
        }
        chains.push(...oppositeEdgeChains)
    }

    private _removeEventsUnderHeight(levelHeight: number): void {
        while (!this._queue.empty) {
            if (this._queue.peek()!.distance > levelHeight + SPLIT_EPSILON) break
            this._queue.next()
        }
    }

    private _loadAndGroupLevelEvents(): SkeletonEvent[] {
        return groupLevelEvents(this._loadLevelEvents())
    }

    private _loadLevelEvents(): SkeletonEvent[] {
        const level: SkeletonEvent[] = []
        let levelStart: SkeletonEvent | null
        do levelStart = this._queue.empty ? null : this._queue.next()
        while (levelStart !== null && levelStart.isObsolete)
        if (levelStart === null || levelStart.isObsolete) return level
        const levelStartHeight = levelStart.distance
        level.push(levelStart)
        let event: SkeletonEvent | null
        while ((event = this._queue.peek()) !== null && Math.abs(event.distance - levelStartHeight) < SPLIT_EPSILON) {
            const nextLevelEvent = this._queue.next()
            if (!nextLevelEvent.isObsolete) level.push(nextLevelEvent)
        }
        return level
    }

    private _initSlav(polygon: V2[]): void {
        const edgesList = new CircularList<Edge>()
        const size = polygon.length
        for (let i = 0; i < size; i++) edgesList.addLast(new Edge(polygon[i], polygon[(i + 1) % size], i))
        for (const edge of edgesList.iterate()) {
            const nextEdge = edge.next as Edge
            const bisector = calcBisector(edge.end, edge, nextEdge)
            edge.bisectorNext = bisector
            nextEdge.bisectorPrevious = bisector
            this._edges.push(edge)
        }
        const lav = new CircularList<Vertex>()
        this._sLav.add(lav)
        for (const edge of edgesList.iterate()) lav.addLast(new Vertex(edge.end, 0, edge.bisectorNext, edge, edge.next as Edge))
        for (const vertex of lav.iterate()) {
            const next = vertex.next as Vertex
            const rightFace = new FaceNode(vertex)
            const faceQueue = new FaceQueue()
            faceQueue.edge = vertex.nextEdge
            faceQueue.addFirst(rightFace)
            this.faces.push(faceQueue)
            vertex.rightFace = rightFace
            const leftFace = new FaceNode(next)
            rightFace.addPush(leftFace)
            next.leftFace = leftFace
        }
    }

    private _initEvents(): void {
        for (const lav of this._sLav) for (const vertex of lav.iterate()) this._computeSplitEvents(vertex, -1)
        for (const lav of this._sLav) for (const vertex of lav.iterate()) this._computeEdgeEvents(vertex, vertex.next as Vertex)
    }

    private _computeSplitEvents(vertex: Vertex, distanceSquared: number): void {
        const source = vertex.point
        for (const oppositeEdge of calcOppositeEdges(vertex, this._edges)) {
            const point = oppositeEdge.point
            if (Math.abs(distanceSquared - (-1)) > SPLIT_EPSILON) {
                if (source.distanceSquared(point) > distanceSquared + SPLIT_EPSILON) continue
            }
            if (!oppositeEdge.oppositePoint.equals(EMPTY)) {
                this._queue.add(new VertexSplitEvent(point, oppositeEdge.distance, vertex))
                continue
            }
            this._queue.add(new SplitEvent(point, oppositeEdge.distance, vertex, oppositeEdge.oppositeEdge))
        }
    }

    private _computeEvents(vertex: Vertex): void {
        const distanceSquared = this._computeCloserEdgeEvent(vertex)
        this._computeSplitEvents(vertex, distanceSquared)
    }

    private _computeCloserEdgeEvent(vertex: Vertex): number {
        const nextVertex = vertex.next as Vertex
        const previousVertex = vertex.previous as Vertex
        const point = vertex.point
        const point1 = computeIntersectionBisectors(vertex, nextVertex)
        const point2 = computeIntersectionBisectors(previousVertex, vertex)
        if (point1.equals(EMPTY) && point2.equals(EMPTY)) return -1
        let distance1 = Number.MAX_VALUE
        let distance2 = Number.MAX_VALUE
        if (!point1.equals(EMPTY)) distance1 = point.distanceSquared(point1)
        if (!point2.equals(EMPTY)) distance2 = point.distanceSquared(point2)
        if (Math.abs(distance1 - SPLIT_EPSILON) < distance2) this._queue.add(createEdgeEvent(point1, vertex, nextVertex))
        if (Math.abs(distance2 - SPLIT_EPSILON) < distance1) this._queue.add(createEdgeEvent(point2, previousVertex, vertex))
        return distance1 < distance2 ? distance1 : distance2
    }

    private _computeEdgeEvents(previousVertex: Vertex, nextVertex: Vertex): void {
        const point = computeIntersectionBisectors(previousVertex, nextVertex)
        if (!point.equals(EMPTY)) this._queue.add(createEdgeEvent(point, previousVertex, nextVertex))
    }

    private _findOppositeEdgeLav(oppositeEdge: Edge, center: V2): Vertex | null {
        const edgeLavs: Vertex[] = []
        for (const lav of this._sLav) {
            const v = getEdgeInLav(lav, oppositeEdge)
            if (v !== null) edgeLavs.push(v)
        }
        return chooseOppositeEdgeLav(edgeLavs, oppositeEdge, center)
    }
}

function addMultiBackFaces(edgeList: EdgeEvent[], edgeVertex: Vertex): void {
    for (const edgeEvent of edgeList) {
        const leftVertex = edgeEvent.previousVertex
        leftVertex.isProcessed = true
        removeFromLav(leftVertex)
        const rightVertex = edgeEvent.nextVertex
        rightVertex.isProcessed = true
        removeFromLav(rightVertex)
        addFaceBack(edgeVertex, leftVertex, rightVertex)
    }
}

function correctBisectorDirection(bisector: LineParametric, beginNextVertex: Vertex, endPreviousVertex: Vertex, beginEdge: Edge, endEdge: Edge): void {
    const beginEdge2 = beginNextVertex.previousEdge
    const endEdge2 = endPreviousVertex.nextEdge
    if (beginEdge !== beginEdge2 || endEdge !== endEdge2) throw new Error('straight skeleton: the bisector\'s edges do not match')
    if (beginEdge.norm.dot(endEdge.norm) < -0.97) {
        const n1 = endPreviousVertex.point.sub(bisector.a).scale(-1).normalized()
        const n2 = beginNextVertex.point.sub(bisector.a).normalized()
        const bisectorPrediction = bisectorNormalized(n1, n2)
        if (bisector.u.dot(bisectorPrediction) < 0) bisector.u.negate()
    }
}

function addSplitFaces(lastFaceNodeIn: FaceNode | null, chainBegin: Chain, chainEnd: Chain, newVertex: Vertex): FaceNode | null {
    let lastFaceNode = lastFaceNodeIn
    if (chainBegin instanceof SingleEdgeChain) {
        if (lastFaceNode === null) {
            const beginVertex = createOppositeEdgeVertex(newVertex)
            newVertex.rightFace = beginVertex.rightFace
            lastFaceNode = beginVertex.leftFace
        } else {
            if (newVertex.rightFace !== null) throw new Error('newVertex.RightFace should be null')
            newVertex.rightFace = lastFaceNode
            lastFaceNode = null
        }
    } else addFaceRight(newVertex, chainBegin.currentVertex!)
    if (chainEnd instanceof SingleEdgeChain) {
        if (lastFaceNode === null) {
            const endVertex = createOppositeEdgeVertex(newVertex)
            newVertex.leftFace = endVertex.leftFace
            lastFaceNode = endVertex.leftFace
        } else {
            if (newVertex.leftFace !== null) throw new Error('newVertex.LeftFace should be null.')
            newVertex.leftFace = lastFaceNode
            lastFaceNode = null
        }
    } else addFaceLeft(newVertex, chainEnd.currentVertex!)
    return lastFaceNode
}

function createOppositeEdgeVertex(newVertex: Vertex): Vertex {
    const vertex = new Vertex(newVertex.point, newVertex.distance, newVertex.bisector, newVertex.previousEdge, newVertex.nextEdge)
    const fn = new FaceNode(vertex)
    vertex.leftFace = fn
    vertex.rightFace = fn
    new FaceQueue().addFirst(fn)
    return vertex
}

function createMultiSplitVertex(nextEdge: Edge, previousEdge: Edge, center: V2, distance: number): Vertex {
    return new Vertex(center, distance, calcBisector(center, previousEdge, nextEdge), previousEdge, nextEdge)
}

function createChains(cluster: SkeletonEvent[]): Chain[] {
    const edgeCluster: EdgeEvent[] = []
    const splitCluster: SplitEvent[] = []
    const vertexEventsParents = new Set<Vertex>()
    for (const e of cluster) {
        if (e instanceof EdgeEvent) edgeCluster.push(e)
        else if (e instanceof VertexSplitEvent) { /* below */ } else if (e instanceof SplitEvent) {
            vertexEventsParents.add(e.parent)
            splitCluster.push(e)
        }
    }
    for (const e of cluster) {
        if (e instanceof VertexSplitEvent && !vertexEventsParents.has(e.parent)) {
            vertexEventsParents.add(e.parent)
            splitCluster.push(e)
        }
    }
    const edgeChains: EdgeChain[] = []
    while (edgeCluster.length > 0) edgeChains.push(new EdgeChain(createEdgeChain(edgeCluster)))
    const chains: Chain[] = [...edgeChains]
    splitLoop: while (splitCluster.length > 0) {
        const split = splitCluster.shift()!
        for (const chain of edgeChains) {
            if (chain.edgeList.some(ev => ev.previousVertex === split.parent || ev.nextVertex === split.parent)) continue splitLoop
        }
        chains.push(new SplitChain(split))
    }
    return chains
}

function createEdgeChain(edgeCluster: EdgeEvent[]): EdgeEvent[] {
    const edgeList: EdgeEvent[] = [edgeCluster.shift()!]
    loop: for (;;) {
        const beginVertex = edgeList[0].previousVertex
        const endVertex = edgeList[edgeList.length - 1].nextVertex
        for (let i = 0; i < edgeCluster.length; i++) {
            const edge = edgeCluster[i]
            if (edge.previousVertex === endVertex) {
                edgeCluster.splice(i, 1)
                edgeList.push(edge)
                continue loop
            }
            if (edge.nextVertex === beginVertex) {
                edgeCluster.splice(i, 1)
                edgeList.unshift(edge)
                continue loop
            }
        }
        break
    }
    return edgeList
}

function groupLevelEvents(levelEvents: SkeletonEvent[]): SkeletonEvent[] {
    const ret: SkeletonEvent[] = []
    const parentGroup = new Set<Vertex>()
    while (levelEvents.length > 0) {
        parentGroup.clear()
        const event = levelEvents.shift()!
        const eventCenter = event.v
        const distance = event.distance
        addEventToGroup(parentGroup, event)
        const cluster: SkeletonEvent[] = [event]
        for (let j = 0; j < levelEvents.length; j++) {
            const test = levelEvents[j]
            if (isEventInGroup(parentGroup, test) || eventCenter.distanceTo(test.v) < SPLIT_EPSILON) {
                levelEvents.splice(j, 1)
                cluster.push(test)
                addEventToGroup(parentGroup, test)
                j--
            }
        }
        ret.push(createLevelEvent(eventCenter, distance, cluster))
    }
    return ret
}

function isEventInGroup(parentGroup: Set<Vertex>, event: SkeletonEvent): boolean {
    if (event instanceof SplitEvent) return parentGroup.has(event.parent)
    if (event instanceof EdgeEvent) return parentGroup.has(event.previousVertex) || parentGroup.has(event.nextVertex)
    return false
}

function addEventToGroup(parentGroup: Set<Vertex>, event: SkeletonEvent): void {
    if (event instanceof SplitEvent) parentGroup.add(event.parent)
    else if (event instanceof EdgeEvent) {
        parentGroup.add(event.previousVertex)
        parentGroup.add(event.nextVertex)
    }
}

function createLevelEvent(eventCenter: V2, distance: number, eventCluster: SkeletonEvent[]): SkeletonEvent {
    const chains = createChains(eventCluster)
    if (chains.length === 1) {
        const chain = chains[0]
        if (chain.chainType === ChainType.ClosedEdge) return new PickEvent(eventCenter, distance, chain as EdgeChain)
        if (chain.chainType === ChainType.OpenEdge) return new MultiEdgeEvent(eventCenter, distance, chain as EdgeChain)
        return new MultiSplitEvent(eventCenter, distance, chains)
    }
    if (chains.some(c => c.chainType === ChainType.ClosedEdge)) throw new Error('Found closed chain of events for single point, but found more then one chain')
    return new MultiSplitEvent(eventCenter, distance, chains)
}

function createEdgeEvent(point: V2, previousVertex: Vertex, nextVertex: Vertex): SkeletonEvent {
    return new EdgeEvent(point, calcDistance(point, previousVertex.nextEdge!), previousVertex, nextVertex)
}

function calcOppositeEdges(vertex: Vertex, edges: Edge[]): SplitCandidate[] {
    const ret: SplitCandidate[] = []
    for (const edgeEntry of edges) {
        // the edge behind the bisector
        if (LineParametric.collide(vertex.bisector, edgeEntry.lineLinear, SPLIT_EPSILON).equals(EMPTY)) continue
        const candidate = calcCandidatePointForSplit(vertex, edgeEntry)
        if (candidate !== null) ret.push(candidate)
    }
    // `SplitCandidateComparer` (List.Sort; a stable sort in the TypeScript, as here)
    ret.sort((l, r) => l.distance > r.distance ? 1 : l.distance < r.distance ? -1 : 0)
    return ret
}

function calcCandidatePointForSplit(vertex: Vertex, edge: Edge): SplitCandidate | null {
    const vertexEdge = choseLessParallelVertexEdge(vertex, edge)
    if (vertexEdge === null) return null
    const edgesBisector = bisectorNormalized(vertexEdge.norm, edge.norm)
    const edgesCollide = vertexEdge.lineLinear.collide(edge.lineLinear)
    if (edgesCollide.equals(EMPTY)) throw new Error('Ups this should not happen')
    const edgesBisectorLine = new LineParametric(edgesCollide, edgesBisector).createLinearForm()
    const candidatePoint = LineParametric.collide(vertex.bisector, edgesBisectorLine, SPLIT_EPSILON)
    if (candidatePoint.equals(EMPTY)) return null
    if (edge.bisectorPrevious.isOnRightSite(candidatePoint, SPLIT_EPSILON) && edge.bisectorNext.isOnLeftSite(candidatePoint, SPLIT_EPSILON)) {
        const distance = calcDistance(candidatePoint, edge)
        if (edge.bisectorPrevious.isOnLeftSite(candidatePoint, SPLIT_EPSILON)) return {point: candidatePoint, distance, oppositeEdge: null, oppositePoint: edge.begin}
        if (edge.bisectorNext.isOnRightSite(candidatePoint, SPLIT_EPSILON)) return {point: candidatePoint, distance, oppositeEdge: null, oppositePoint: edge.begin}
        return {point: candidatePoint, distance, oppositeEdge: edge, oppositePoint: EMPTY}
    }
    return null
}

function choseLessParallelVertexEdge(vertex: Vertex, edge: Edge): Edge | null {
    const edgeA = vertex.previousEdge!
    const edgeB = vertex.nextEdge!
    const edgeADot = Math.abs(edge.norm.dot(edgeA.norm))
    const edgeBDot = Math.abs(edge.norm.dot(edgeB.norm))
    if (edgeADot + edgeBDot >= 2 - SPLIT_EPSILON) return null
    return edgeADot > edgeBDot ? edgeB : edgeA
}

function computeIntersectionBisectors(vertexPrevious: Vertex, vertexNext: Vertex): V2 {
    const intersect = intersectRays2D(vertexPrevious.bisector, vertexNext.bisector)
    if (vertexPrevious.point.equals(intersect) || vertexNext.point.equals(intersect)) return EMPTY
    return intersect
}

function chooseOppositeEdgeLav(edgeLavs: Vertex[], oppositeEdge: Edge, center: V2): Vertex | null {
    if (edgeLavs.length === 0) return null
    if (edgeLavs.length === 1) return edgeLavs[0]
    const edgeStart = oppositeEdge.begin
    const edgeNorm = oppositeEdge.norm
    const centerDot = edgeNorm.dot(center.sub(edgeStart))
    for (const end of edgeLavs) {
        const begin = end.previous as Vertex
        const beginDot = edgeNorm.dot(begin.point.sub(edgeStart))
        const endDot = edgeNorm.dot(end.point.sub(edgeStart))
        if (beginDot < centerDot && centerDot < endDot || beginDot > centerDot && centerDot > endDot) return end
    }
    for (const end of edgeLavs) {
        const size = end.list!.size
        const points: V2[] = []
        let next = end
        for (let i = 0; i < size; i++) {
            points.push(next.point)
            next = next.next as Vertex
        }
        if (isPointInsidePolygon(center, points)) return end
    }
    throw new Error('Could not find lav for opposite edge, it could be correct but need some test data to check.')
}

function getEdgeInLav(lav: CircularList<Vertex>, oppositeEdge: Edge): Vertex | null {
    for (const node of lav.iterate()) if (oppositeEdge === node.previousEdge || oppositeEdge === node.previous!.next) return node
    return null
}

function addFaceBack(newVertex: Vertex, va: Vertex, vb: Vertex): void {
    const fn = new FaceNode(newVertex)
    va.rightFace!.addPush(fn)
    connectQueues(fn, vb.leftFace!)
}

function addFaceRight(newVertex: Vertex, vb: Vertex): void {
    const fn = new FaceNode(newVertex)
    vb.rightFace!.addPush(fn)
    newVertex.rightFace = fn
}

function addFaceLeft(newVertex: Vertex, va: Vertex): void {
    const fn = new FaceNode(newVertex)
    va.leftFace!.addPush(fn)
    newVertex.leftFace = fn
}

function calcDistance(intersect: V2, currentEdge: Edge): number {
    const edge = currentEdge.end.sub(currentEdge.begin)
    const vector = intersect.sub(currentEdge.begin)
    return vector.distanceTo(orthogonalProjection(edge, vector))
}

function calcBisector(p: V2, e1: Edge, e2: Edge): LineParametric {
    return new LineParametric(p, bisectorNormalized(e1.norm, e2.norm))
}

/** One input edge's face of the straight skeleton */
export interface SkeletonFace {
    /** The input edge: from point `edge` to point `edge + 1` */
    edge: number
    /** The face's outline: the edge's two points and the skeleton nodes it sweeps to, in order */
    points: [number, number][]
    /** Each point's distance from the edge's line (0 for the edge's own points): a roof's run, its height / tan(pitch) */
    distances: number[]
}

/**
 * The straight skeleton of a simple polygon (`SkeletonBuilder.Build` without holes): `points` counter-clockwise (a
 * positive shoelace area; a clockwise polygon is reversed first, as upstream, and its faces then refer to the
 * reversed edges: pass it counter-clockwise), no repeated closing point. One face per edge that keeps one; throws an
 * `Error` when the polygon defeats the algorithm (self-intersecting input, or the cases upstream does not handle).
 */
export function straightSkeleton(points: readonly (readonly [number, number])[]): SkeletonFace[] {
    let polygon = points.map(p => new V2(p[0], p[1]))
    if (polygon.length < 3) throw new Error('straight skeleton: a polygon needs 3 points')
    if (polygon[0].equals(polygon[polygon.length - 1])) throw new Error('polygon can\'t start and end with the same point')
    if (polygonArea(polygon) < 0) polygon = polygon.reverse()
    const builder = new SkeletonBuilder()
    builder.build(polygon)
    const faces: SkeletonFace[] = []
    for (const face of builder.faces) {
        if (face.size === 0 || face.edge === null) continue
        const pts: [number, number][] = []
        const distances: number[] = []
        for (const fn of face.iterate()) {
            const v = (fn as FaceNode).vertex
            pts.push([v.point.x, v.point.y])
            distances.push(v.distance)
        }
        faces.push({edge: face.edge.index, points: pts, distances})
    }
    return faces
}
