/**
 * @threepipe/vehicle-damage's crush (crush.ts) on a hand-made engine: a world of boxes that move without turning, where
 * a hull cell is the box around its points, a cast sweeps two boxes, a rigid contact removes the closing speed (unless
 * the crush's contact filter drops the pair), and the crush's hooks run around each step as an adapter runs them. A box
 * car into a static box: the crush starts the step before the hull touches it, its contact off from then, presses
 * through many steps and ends with the dented nose resting against the box; a slow push, a landing on the floor and a
 * light body are no crush; two damage bodies head-on share one pair and conserve their momentum.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {
    buildShellLattice, CONTACT, DamageContacts, DamageCrush, DamageCrushEvent, DamageEngine, DamageLattice, damageReadouts,
    DamagePairFilter, DamagePrimitive, Motion, Q4, ShellLattice, standInBody, SymMat3, V3,
} from '../../plugins/vehicle-damage/src'

let lattice: ShellLattice
let nose = -Infinity, tail = Infinity, top = -Infinity, bottom = Infinity
beforeAll(() => {
    lattice = buildShellLattice(standInBody().lattice)
    for (let i = 0; i < lattice.numOuter; i++) {
        nose = Math.max(nose, lattice.restPos[3 * i + 2]); tail = Math.min(tail, lattice.restPos[3 * i + 2])
        top = Math.max(top, lattice.restPos[3 * i + 1]); bottom = Math.min(bottom, lattice.restPos[3 * i + 1])
    }
})

const kmh = (v: number) => v / 3.6
const ZERO = (): V3 => ({x: 0, y: 0, z: 0})
const IDENTITY: Q4 = {x: 0, y: 0, z: 0, w: 1}
/** Turned half a turn about y: facing -z. */
const FACING_BACK: Q4 = {x: 0, y: 1, z: 0, w: 0}
const rot = (q: Q4, v: V3): V3 => {
    const tx = 2 * (q.y * v.z - q.z * v.y), ty = 2 * (q.z * v.x - q.x * v.z), tz = 2 * (q.x * v.y - q.y * v.x)
    return {x: v.x + q.w * tx + (q.y * tz - q.z * ty), y: v.y + q.w * ty + (q.z * tx - q.x * tz), z: v.z + q.w * tz + (q.x * ty - q.y * tx)}
}

interface FBody {id: number, pos: V3, q: Q4, vel: V3, mass: number, dynamic: boolean, valid: boolean}
/** A collider: a box (half extents about `center`, in its body's frame or the world's) or a hull cell (its points in its
 * body's frame). */
interface FCollider {id: number, body: FBody | null, half?: V3, center: V3, points?: number[], valid: boolean}
interface Box {lo: V3, hi: V3}

/** A world of boxes that don't turn (their orientation fixed), with a rigid contact along the axis of least gap. */
class FakeWorld {
    readonly dt = 1 / 120
    steps = 0
    gravity = ZERO()
    readonly bodies: FBody[] = []
    readonly colliders: FCollider[] = []
    readonly filters: DamagePairFilter[] = []
    readonly cars: FakeCar[] = []
    private _id = 0

    addBody(pos: V3, mass: number, dynamic = true, q: Q4 = IDENTITY, vel: V3 = ZERO()): FBody {
        const b = {id: ++this._id, pos: {...pos}, q, vel: {...vel}, mass, dynamic, valid: true}
        this.bodies.push(b)
        return b
    }

    addBox(half: V3, center: V3, body: FBody | null = null): FCollider {
        const c = {id: ++this._id, body, half, center, valid: true}
        this.colliders.push(c)
        return c
    }

    addCell(points: number[], body: FBody): FCollider {
        const c: FCollider = {id: ++this._id, body, center: ZERO(), points, valid: true}
        this.colliders.push(c)
        return c
    }

    remove(c: FCollider) {
        c.valid = false
        this.colliders.splice(this.colliders.indexOf(c), 1)
    }

    /** The collider's bounds in the world, moved by `shift`. */
    box(c: FCollider, shift: V3 = ZERO()): Box {
        const lo = {x: Infinity, y: Infinity, z: Infinity}, hi = {x: -Infinity, y: -Infinity, z: -Infinity}
        const t = c.body ? c.body.pos : ZERO(), q = c.body ? c.body.q : IDENTITY
        const add = (l: V3) => {
            const w = rot(q, l)
            for (const k of ['x', 'y', 'z'] as const) { const v = t[k] + w[k] + shift[k]; lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v) }
        }
        if (c.points) for (let i = 0; i < c.points.length; i += 3) add({x: c.points[i], y: c.points[i + 1], z: c.points[i + 2]})
        else for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) add({x: c.center.x + sx * c.half!.x, y: c.center.y + sy * c.half!.y, z: c.center.z + sz * c.half!.z})
        return {lo, hi}
    }

    /** The signed gap of two boxes along each axis (negative: overlapping by that much). */
    static gaps(a: Box, b: Box): V3 {
        const g = (k: 'x' | 'y' | 'z') => Math.max(b.lo[k] - a.hi[k], a.lo[k] - b.hi[k])
        return {x: g('x'), y: g('y'), z: g('z')}
    }

    /** Distance (negative: least penetration), its axis and the direction from `a` to `b` along it. */
    static separation(a: Box, b: Box) {
        const g = FakeWorld.gaps(a, b), ks = ['x', 'y', 'z'] as const
        const dir = (k: 'x' | 'y' | 'z') => {
            const n = ZERO()
            n[k] = b.lo[k] + b.hi[k] > a.lo[k] + a.hi[k] ? 1 : -1
            return n
        }
        if (g.x > 0 || g.y > 0 || g.z > 0) {
            const d = Math.hypot(Math.max(g.x, 0), Math.max(g.y, 0), Math.max(g.z, 0))
            const k = ks.reduce((m, k2) => g[k2] > g[m] ? k2 : m, 'x')
            return {distance: d, axis: k, normal: dir(k)}
        }
        const k = ks.reduce((m, k2) => g[k2] > g[m] ? k2 : m, 'x')
        return {distance: g[k], axis: k, normal: dir(k)}
    }

    allowed(a: FCollider, b: FCollider) {
        return this.filters.every(f => f(a.id, b.id, a.body?.id ?? null, b.body?.id ?? null))
    }

    /** The crushes before the step, the rigid contacts, the move, the crushes after (as an adapter's hooks run). */
    step() {
        for (const car of this.cars) { car.crush.detect(); car.crush.reportContacts() }
        for (const b of this.bodies) if (b.dynamic) { b.vel.x += this.gravity.x * this.dt; b.vel.y += this.gravity.y * this.dt; b.vel.z += this.gravity.z * this.dt }
        // rigid contacts (inelastic): the closing speed along the pair's axis is removed where the step would close the
        // gap, the pairs the filters drop left out
        for (let i = 0; i < this.colliders.length; i++) for (let j = i + 1; j < this.colliders.length; j++) {
            const a = this.colliders[i], b = this.colliders[j]
            const ba = a.body, bb = b.body
            if (ba === bb || !(ba?.dynamic || bb?.dynamic) || !this.allowed(a, b)) continue
            const s = FakeWorld.separation(this.box(a), this.box(b)), k = s.axis, n = s.normal[k]
            const va = ba?.dynamic ? ba.vel[k] : 0, vb = bb?.dynamic ? bb.vel[k] : 0
            const closing = (va - vb) * n, allow = Math.max(0, s.distance) / this.dt
            if (closing <= allow) continue
            if (s.distance > (closing + 1) * this.dt) continue
            const ima = ba?.dynamic ? 1 / ba.mass : 0, imb = bb?.dynamic ? 1 / bb.mass : 0
            const j0 = (closing - allow) / (ima + imb)
            if (ba?.dynamic) ba.vel[k] -= j0 * ima * n
            if (bb?.dynamic) bb.vel[k] += j0 * imb * n
        }
        for (const b of this.bodies) if (b.dynamic) { b.pos.x += b.vel.x * this.dt; b.pos.y += b.vel.y * this.dt; b.pos.z += b.vel.z * this.dt }
        this.steps++
        for (const car of this.cars) car.afterStep()
    }
}

/** The crush's engine on the fake world, for one damage body. */
class FakeEngine implements DamageEngine<FCollider, FBody> {
    private _filter: DamagePairFilter | null = null
    constructor(readonly w: FakeWorld) {}
    get dt() { return this.w.dt }
    get steps() { return this.w.steps }
    colliderId(c: FCollider) { return c.id }
    bodyId(b: FBody) { return b.id }
    bodyValid(b: FBody) { return b.valid }
    isDynamic(b: FBody) { return b.dynamic }
    translation(b: FBody) { return {...b.pos} }
    rotation(b: FBody) { return {...b.q} }
    motion(b: FBody): Motion { return {v: {...b.vel}, w: ZERO(), com: {...b.pos}} }
    stepMotion(b: FBody) { return this.motion(b) }
    localCom() { return ZERO() }
    worldCom(b: FBody) { return {...b.pos} }
    velocityAtPoint(b: FBody) { return {...b.vel} }
    mass(b: FBody) { return b.dynamic ? b.mass : 0 }
    invMass(b: FBody) { return b.dynamic ? 1 / b.mass : 0 }
    /** They don't turn. */
    invInertia(): SymMat3 { return {m11: 0, m12: 0, m13: 0, m22: 0, m23: 0, m33: 0} }
    applyImpulse(b: FBody, j: V3) { if (b.dynamic) { b.vel.x += j.x / b.mass; b.vel.y += j.y / b.mass; b.vel.z += j.z / b.mass } }
    applyTorqueImpulse() {}
    applyImpulseAtPoint(b: FBody, j: V3) { this.applyImpulse(b, j) }
    colliderValid(c: FCollider) { return c.valid }
    parent(c: FCollider) { return c.body }
    colliderTranslation(c: FCollider) {
        if (!c.body) return {...c.center}
        const r = rot(c.body.q, c.center)
        return {x: c.body.pos.x + r.x, y: c.body.pos.y + r.y, z: c.body.pos.z + r.z}
    }
    colliderRotation(c: FCollider) { return c.body ? {...c.body.q} : {...IDENTITY} }
    friction() { return 0.5 }
    primitive(c: FCollider): DamagePrimitive | null { return c.half ? {kind: 'box', half: {...c.half}} : null }
    collidersInBox(center: V3, rotation: Q4, half: V3, exclude: FBody) {
        // the turned box's bounds
        const probe: FCollider = {id: -1, body: {id: -1, pos: center, q: rotation, vel: ZERO(), mass: 0, dynamic: false, valid: true}, center: ZERO(), half, valid: true}
        const pb = this.w.box(probe)
        return this.w.colliders.filter(c => c.body !== exclude && FakeWorld.separation(this.w.box(c), pb).distance <= 0)
    }
    /** The two boxes swept at their relative velocity (the slab test), `b`'s box grown by the margin. */
    castCollider(a: FCollider, va: V3, b: FCollider, vb: V3, margin: number, maxTime: number) {
        const A = this.w.box(a), B = this.w.box(b), r = {x: va.x - vb.x, y: va.y - vb.y, z: va.z - vb.z}
        let enter = -Infinity, exit = Infinity, axis: 'x' | 'y' | 'z' = 'x'
        for (const k of ['x', 'y', 'z'] as const) {
            const lo = B.lo[k] - margin, hi = B.hi[k] + margin
            if (r[k] === 0) { if (A.hi[k] <= lo || A.lo[k] >= hi) return null; continue }
            let t0 = (lo - A.hi[k]) / r[k], t1 = (hi - A.lo[k]) / r[k]
            if (t0 > t1) [t0, t1] = [t1, t0]
            if (t0 > enter) { enter = t0; axis = k }
            exit = Math.min(exit, t1)
        }
        if (enter > exit || exit < 0 || enter > maxTime) return null
        const time = Math.max(0, enter), normal = ZERO()
        normal[axis] = r[axis] > 0 ? -1 : 1
        // the witness on b's face: the middle of the two boxes' overlap across the axis
        const witness = ZERO()
        for (const k of ['x', 'y', 'z'] as const) {
            witness[k] = k === axis ? normal[k] > 0 ? B.hi[k] : B.lo[k]
                : (Math.max(A.lo[k] + r[k] * time, B.lo[k]) + Math.min(A.hi[k] + r[k] * time, B.hi[k])) / 2
        }
        return {time, normal, witness}
    }
    closestPoints(a: FCollider, b: FCollider, maxDistance: number) {
        const A = this.w.box(a), B = this.w.box(b), s = FakeWorld.separation(A, B)
        if (s.distance > maxDistance) return null
        const mid = (k: 'x' | 'y' | 'z') => (Math.max(A.lo[k], B.lo[k]) + Math.min(A.hi[k], B.hi[k])) / 2
        const p = {x: mid('x'), y: mid('y'), z: mid('z')}
        return {point1: p, point2: p, normal1: s.normal, distance: s.distance}
    }
    contactNormal() { return null }
    convexHullsIntersect(a: Float32Array, ta: V3, qa: Q4, b: Float32Array, tb: V3, qb: Q4) {
        const bounds = (v: Float32Array, t: V3, q: Q4): Box => {
            const lo = {x: Infinity, y: Infinity, z: Infinity}, hi = {x: -Infinity, y: -Infinity, z: -Infinity}
            for (let i = 0; i < v.length; i += 3) {
                const w = rot(q, {x: v[i], y: v[i + 1], z: v[i + 2]})
                for (const k of ['x', 'y', 'z'] as const) { lo[k] = Math.min(lo[k], t[k] + w[k]); hi[k] = Math.max(hi[k], t[k] + w[k]) }
            }
            return {lo, hi}
        }
        return FakeWorld.separation(bounds(a, ta, qa), bounds(b, tb, qb)).distance < 0
    }
    setContactFilter(filter: DamagePairFilter | null) {
        if (this._filter) this.w.filters.splice(this.w.filters.indexOf(this._filter), 1)
        this._filter = filter
        if (filter) this.w.filters.push(filter)
    }
}

/** A damage body on the fake world: the lattice, a hull of three cells along it, the crush, and its hooks after a step. */
class FakeCar {
    readonly body: FBody
    readonly damage: DamageLattice
    readonly crush: DamageCrush<FCollider, FBody>
    readonly events: (DamageCrushEvent<FCollider> & {step: number})[] = []
    cells: FCollider[] = []
    heldBy: ((c: FCollider) => number | null) | null = null
    contacts: DamageContacts<FCollider> | null = null

    constructor(readonly w: FakeWorld, pos: V3, q: Q4 = IDENTITY, vel: V3 = ZERO(), mass = 1200) {
        this.body = w.addBody(pos, mass, true, q, vel)
        this.damage = new DamageLattice(lattice)
        this.crush = new DamageCrush(new FakeEngine(w), this, {
            contact: CONTACT, friction: 0.5, impactThreshold: 200,
            crushOf: b => w.cars.find(c => c.body === b)?.crush ?? null,
            emit: e => this.events.push({...e, step: w.steps}),
            log: () => {},
        })
        this.rebuild(lattice.restPos)
        this.crush.attach()
        w.cars.push(this)
    }

    /** Three cells along the body (thirds of its length at rest), each the box around its outer nodes now. */
    rebuild(positions: ArrayLike<number>) {
        for (const c of this.cells) this.w.remove(c)
        const pts: number[][] = [[], [], []], third = (nose - tail) / 3
        for (let i = 0; i < lattice.numOuter; i++) {
            const k = Math.min(2, Math.floor((lattice.restPos[3 * i + 2] - tail) / third))
            pts[k].push(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2])
        }
        this.cells = pts.map(p => this.w.addCell(p, this.body))
        const centers = pts.map(p => {
            let x = 0, y = 0, z = 0
            for (let i = 0; i < p.length; i += 3) { x += p[i]; y += p[i + 1]; z += p[i + 2] }
            return {x: x * 3 / p.length, y: y * 3 / p.length, z: z * 3 / p.length}
        })
        const lo = {x: Infinity, y: Infinity, z: Infinity}, hi = {x: -Infinity, y: -Infinity, z: -Infinity}
        for (let i = 0; i < lattice.numOuter; i++) for (const [k, o] of [['x', 0], ['y', 1], ['z', 2]] as const) {
            lo[k] = Math.min(lo[k], positions[3 * i + o]); hi[k] = Math.max(hi[k], positions[3 * i + o])
        }
        this.crush.setHull(this.cells, centers, pts, {center: {x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2, z: (lo.z + hi.z) / 2}, half: {x: (hi.x - lo.x) / 2, y: (hi.y - lo.y) / 2, z: (hi.z - lo.z) / 2}})
    }

    afterStep() {
        const wasAwake = !this.damage.asleep
        this.crush.press()
        this.damage.step(this.w.dt)
        const ended = this.crush.react()
        if (ended || wasAwake && this.damage.asleep) this.rebuild(this.damage.positions)
        this.crush.rest()
    }

    count(type: DamageCrushEvent<FCollider>['type']) { return this.events.filter(e => e.type === type).length }
}

/** The car at `speed` (km/h) along +z, its nose 1 cm from a static box's face. */
function wall(speed: number) {
    const w = new FakeWorld()
    const face = nose + 0.01
    const box = w.addBox({x: 3, y: 1.5, z: 0.5}, {x: 0, y: 0.75, z: face + 0.5})
    const car = new FakeCar(w, ZERO(), IDENTITY, {x: 0, y: 0, z: kmh(speed)})
    return {w, box, car, face}
}

describe('DamageCrush on a hand-made engine', () => {
    test('a box car at 50 km/h into a static box: the crush starts before the hull touches it, its contact off, presses through many steps, ends, and the dented nose rests on the box', () => {
        const {w, box, car, face} = wall(50)
        const holds: {step: number, speed?: number}[] = [], held = new Set<string>()
        let releases = 0
        car.contacts = {
            hold: (cell, other, hit) => { holds.push({step: w.steps, speed: hit?.speed}); held.add(cell.id + '/' + other.id); expect(other).toBe(box) },
            release: (cell, other) => { releases++; expect(held.delete(cell.id + '/' + other.id)).toBe(true) },
        }
        const v: number[] = [], offWhileCrushing: boolean[] = []
        let touchedBeforeCrush = false
        for (let i = 0; i < 360; i++) {
            const front = w.box(car.cells[2]).hi.z
            if (car.crush.numCrushes === 0 && front > face) touchedBeforeCrush = true
            w.step()
            v.push(car.body.vel.z)
            if (car.crush.crushing) offWhileCrushing.push(car.cells.every(c => !w.allowed(c, box)))
        }
        // one crush against the box, started before the hull reached it (a rigid contact that has stopped the body can't
        // be undone)
        expect(touchedBeforeCrush).toBe(false)
        expect(car.count('crushStart')).toBe(1)
        expect(car.events.find(e => e.type === 'crushStart')!.other).toBe(box)
        // the hull's contact with the box off while it crushes
        expect(offWhileCrushing.length).toBeGreaterThanOrEqual(6)
        expect(offWhileCrushing.every(Boolean)).toBe(true)
        // the speed falls over many steps, not in one (a rigid stop), reported as crush impacts
        const v0 = kmh(50), stop = v.findIndex(x => x <= CONTACT.crushEnd)
        expect(stop).toBeGreaterThanOrEqual(6)
        expect(Math.max(...v.slice(0, stop + 1).map((x, i) => (i ? v[i - 1] : v0) - x))).toBeLessThan(0.4 * v0)
        expect(car.count('impact')).toBeGreaterThanOrEqual(6)
        expect(car.events.filter(e => e.type === 'impact').every(e => e.type === 'impact' && e.kind === 'crush' && e.other === box)).toBe(true)
        // it ends, and the front is crushed
        const end = car.events.find(e => e.type === 'crushEnd')
        expect(end && end.type === 'crushEnd' && ['stopped', 'limit'].includes(end.reason)).toBe(true)
        expect(damageReadouts(car.damage).frontCrush).toBeGreaterThan(0.1)
        expect(damageReadouts(car.damage).rearCrush).toBeLessThan(0.02)
        // settled: the crush contact over, the rigid contact back on, the rebuilt nose against the box (no rebound through it)
        expect(car.damage.asleep).toBe(true)
        expect(car.crush.numCrushes).toBe(0)
        expect(car.cells.every(c => w.allowed(c, box))).toBe(true)
        expect(Math.abs(w.box(car.cells[2]).hi.z - face)).toBeLessThan(0.01)
        expect(Math.abs(car.body.vel.z)).toBeLessThan(0.5)
        // the contact reported: held with the hit at the closing speed first, released at the end
        expect(holds[0].speed).toBeGreaterThan(kmh(45))
        expect(holds.slice(1).every(h => h.speed === undefined)).toBe(true)
        expect(releases).toBe(holds.length)
        expect(held.size).toBe(0)
    })

    test('faster hits crush deeper', () => {
        const crush = [20, 50].map(s => {
            const {w, car} = wall(s)
            for (let i = 0; i < 240; i++) w.step()
            return damageReadouts(car.damage).frontCrush
        })
        expect(crush[0]).toBeGreaterThan(0.01)
        expect(crush[1]).toBeGreaterThan(crush[0] + 0.05)
    })

    test('closing slower than crushSpeed: no crush, the rigid contact stops it, nothing dents', () => {
        const {w, car} = wall(0.8 * CONTACT.crushSpeed * 3.6)
        for (let i = 0; i < 120; i++) w.step()
        expect(car.count('crushStart')).toBe(0)
        expect(car.body.vel.z).toBeLessThan(0.01)
        expect(damageReadouts(car.damage).dent).toBe(0)
    })

    test('a landing on the floor is no crush (CONTACT.floorCone); on its roof it is', () => {
        const drop = (roof: boolean) => {
            const w = new FakeWorld()
            const ground = w.addBox({x: 50, y: 0.5, z: 50}, {x: 0, y: -0.5, z: 0})
            // 5 cm above the ground, coming down at 4 m/s; on its roof, turned half a turn about z
            const car = roof
                ? new FakeCar(w, {x: 0, y: top + 0.05, z: 0}, {x: 0, y: 0, z: 1, w: 0}, {x: 0, y: -4, z: 0})
                : new FakeCar(w, {x: 0, y: -bottom + 0.05, z: 0}, IDENTITY, {x: 0, y: -4, z: 0})
            for (let i = 0; i < 60; i++) w.step()
            return {starts: car.count('crushStart'), other: car.events[0]?.type === 'crushStart' ? car.events[0].other : null, ground, dent: damageReadouts(car.damage).dent}
        }
        const floor = drop(false), roof = drop(true)
        expect(floor.starts).toBe(0)
        expect(floor.dent).toBe(0)
        expect(roof.starts).toBe(1)
        expect(roof.other).toBe(roof.ground)
        expect(roof.dent).toBeGreaterThan(0.02)
    })

    test('classify: the fixed world and heavy or tracked bodies crush; a light body, a held one and the body itself do not', () => {
        const w = new FakeWorld()
        const car = new FakeCar(w, ZERO())
        const fixed = w.addBox({x: 1, y: 1, z: 1}, {x: 0, y: 0, z: 10})
        const light = w.addBox({x: 0.3, y: 0.3, z: 0.3}, ZERO(), w.addBody({x: 5, y: 0, z: 0}, 0.2 * 1200))
        const heavy = w.addBox({x: 1, y: 1, z: 1}, ZERO(), w.addBody({x: -5, y: 0, z: 0}, 0.3 * 1200))
        const kinematic = w.addBox({x: 1, y: 1, z: 1}, ZERO(), w.addBody({x: 0, y: 0, z: -10}, 1, false))
        expect(car.crush.classify(fixed)).toEqual({body: null, car: null, dynamic: false})
        expect(car.crush.classify(kinematic)).toMatchObject({car: null, dynamic: false})
        expect(car.crush.classify(heavy)).toMatchObject({car: null, dynamic: true})
        expect(car.crush.classify(light)).toBe(null)
        expect(car.crush.classify(car.cells[0])).toBe(null)
        car.crush.track(light.body!)
        expect(car.crush.classify(light)).toMatchObject({dynamic: true})
        car.crush.untrack(light.body!)
        expect(car.crush.classify(light)).toBe(null)
        car.heldBy = c => c === heavy ? 1 : null
        expect(car.crush.classify(heavy)).toBe(null)
    })

    test('two damage bodies head-on: each crushes the other (crushOf), about alike, and their momentum is conserved (the pair\'s split)', () => {
        const w = new FakeWorld()
        // nose to nose 1 cm apart: a at 50 km/h along +z, b at 30 km/h along -z (turned half a turn)
        const a = new FakeCar(w, {x: 0, y: 0, z: -nose - 0.005}, IDENTITY, {x: 0, y: 0, z: kmh(50)})
        const b = new FakeCar(w, {x: 0, y: 0, z: nose + 0.005}, FACING_BACK, {x: 0, y: 0, z: -kmh(30)})
        const momentum = () => a.body.mass * a.body.vel.z + b.body.mass * b.body.vel.z
        const p0 = momentum()
        let both = 0, worst = 0
        for (let i = 0; i < 120; i++) {
            w.step()
            if (a.crush.crushing && b.crush.crushing) both++
            worst = Math.max(worst, Math.abs(momentum() - p0))
        }
        expect(both).toBeGreaterThan(3)
        expect(worst).toBeLessThan(0.01 * 1200 * kmh(50))
        // each started its side against the other's cell; one pair between them
        expect(a.events.find(e => e.type === 'crushStart')!.other.body).toBe(b.body)
        expect(b.events.find(e => e.type === 'crushStart')!.other.body).toBe(a.body)
        const fa = damageReadouts(a.damage).frontCrush, fb = damageReadouts(b.damage).frontCrush
        expect(fa).toBeGreaterThan(0.05)
        expect(fb).toBeGreaterThan(0.05)
        expect(Math.abs(fa - fb)).toBeLessThan(0.2 * Math.max(fa, fb))
        // they move on together, the way the faster one was going
        expect(a.body.vel.z).toBeGreaterThan(0)
        expect(Math.abs(a.body.vel.z - b.body.vel.z)).toBeLessThan(0.5)
    })
})
