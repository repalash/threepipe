/**
 * The adapter and deformer templates of plugins/vehicle-damage/AGENT_GUIDE.md, working: a toy physics engine written here
 * (no Rapier: boxes that slide, turned about y, against fixed walls, inelastic contacts reported in the world frame), the
 * adapter that feeds its contacts to the lattice through the contract (applyContact, then step with the fixed step, the
 * collider rebuilt once the crush settles), and a deformer for a renderer whose mesh is a plain vertex buffer. The car
 * hits a wall and dents; resting against the wall is a push and does not; the collider is rebuilt from the dent; the
 * vertex buffer follows the lattice.
 */
import {describe, expect, test} from 'vitest'
import {
    applyContact, buildShellLattice, DamageLattice, damageReadouts, LatticeBinding, ShellLattice, standInBody, XYZ,
} from '../../plugins/vehicle-damage/src'

// ---------------------------------------------------------------------------------------------------------------------
// A toy physics engine (stands for yours): dynamic boxes turned about y that slide in x-z, fixed walls (planes), a
// fixed step. Each step: move, then push each box out of each wall and stop its velocity into the wall (an inelastic
// contact), and report the contact: the point, the normal (world, pointing into the box) and the impulse (N s).

interface ToyBody {
    mass: number
    position: XYZ
    /** Rotation about +y (rad): the body frame's +z points along (sin yaw, 0, cos yaw) in the world. */
    yaw: number
    velocity: XYZ
    /** The collider: a box in the body frame. */
    box: {min: XYZ, max: XYZ}
}
interface ToyWall {point: XYZ, normal: XYZ}
interface ToyContact {body: ToyBody, wall: ToyWall, point: XYZ, normal: XYZ, impulse: number}

class ToyWorld {
    readonly dt = 1 / 120
    readonly bodies: ToyBody[] = []
    readonly walls: ToyWall[] = []

    step(): ToyContact[] {
        const contacts: ToyContact[] = []
        for (const b of this.bodies) {
            b.position = add(b.position, scale(b.velocity, this.dt))
            for (const w of this.walls) {
                // the box's corners in the world, the deepest one under the wall's plane
                let deepest = 0, point: XYZ | null = null
                for (let i = 0; i < 8; i++) {
                    const c = {x: i & 1 ? b.box.max.x : b.box.min.x, y: i & 2 ? b.box.max.y : b.box.min.y, z: i & 4 ? b.box.max.z : b.box.min.z}
                    const p = toWorld(b, c), d = dot(sub(p, w.point), w.normal)
                    if (d < deepest) { deepest = d; point = p }
                }
                if (!point) continue
                b.position = sub(b.position, scale(w.normal, deepest))
                const vn = dot(b.velocity, w.normal)
                if (vn >= 0) continue
                b.velocity = sub(b.velocity, scale(w.normal, vn))
                contacts.push({body: b, wall: w, point, normal: w.normal, impulse: -vn * b.mass})
            }
        }
        return contacts
    }
}

const add = (a: XYZ, b: XYZ): XYZ => ({x: a.x + b.x, y: a.y + b.y, z: a.z + b.z})
const sub = (a: XYZ, b: XYZ): XYZ => ({x: a.x - b.x, y: a.y - b.y, z: a.z - b.z})
const scale = (a: XYZ, s: number): XYZ => ({x: a.x * s, y: a.y * s, z: a.z * s})
const dot = (a: XYZ, b: XYZ) => a.x * b.x + a.y * b.y + a.z * b.z
/** A body-frame direction in the world, and back. */
const rotY = (v: XYZ, a: number): XYZ => ({x: v.x * Math.cos(a) + v.z * Math.sin(a), y: v.y, z: -v.x * Math.sin(a) + v.z * Math.cos(a)})
const toWorld = (b: ToyBody, p: XYZ) => add(rotY(p, b.yaw), b.position)

// ---------------------------------------------------------------------------------------------------------------------
// The adapter template (AGENT_GUIDE.md, "An adapter for another physics engine"): one damage body on one engine body.

class ToyDamageBody {
    readonly damage: DamageLattice
    /** Bumped when the lattice moved: re-skin the meshes when it changes. */
    version = 0
    private _vBefore: XYZ = {x: 0, y: 0, z: 0}
    private _hit = false

    constructor(readonly world: ToyWorld, readonly body: ToyBody, lattice: ShellLattice) {
        this.damage = new DamageLattice(lattice)
        this.rebuildCollider()
    }

    /** The world's point and direction in the body frame (the lattice's frame: +z forward, +y up). */
    toBody(p: XYZ) { return rotY(sub(p, this.body.position), -this.body.yaw) }
    toBodyDir(v: XYZ) { return rotY(v, -this.body.yaw) }

    /** 1. Before the engine's step: the velocity before the step (the closing speed is measured from it). */
    beforeStep() {
        this._vBefore = {...this.body.velocity}
    }

    /** 2. After the engine's step: this step's contacts in, then the lattice's step with the same fixed dt. */
    afterStep(contacts: ToyContact[]) {
        for (const c of contacts) {
            if (c.body !== this.body) continue
            // the impulse on the body, in its frame, pointing into it (an impulse in N s: not a force)
            const impulse = this.toBodyDir(scale(c.normal, c.impulse))
            const dir = scale(impulse, 1 / Math.hypot(impulse.x, impulse.y, impulse.z))
            // the closing speed along the impulse, from the velocities before the step (the wall is at rest)
            const closing = -dot(this.toBodyDir(this._vBefore), dir)
            const wall = c.wall
            const result = applyContact(this.damage, {
                impulse, closing,
                // the obstacle's shape in the body frame, made on demand: the wall's plane, its normal towards the car
                shape: () => ({kind: 'plane', point: this.toBody(wall.point), normal: this.toBodyDir(wall.normal)}),
                // one key per obstacle: its contacts within a hit add up
                key: this.world.walls.indexOf(wall) + 1,
                points: [this.toBody(c.point)], weights: [c.impulse],
            })
            if (result.accepted) this._hit = true
        }
        const asleep = this.damage.asleep
        if (this.damage.step(this.world.dt)) this.version++
        // the collider from the dented nodes once the crush has settled, not while it crushes
        if (this._hit && !asleep && this.damage.asleep) { this.rebuildCollider(); this._hit = false }
    }

    /** The engine's collider from the lattice's outer nodes (here a box; a compound of convex hulls in ./rapier). */
    rebuildCollider() {
        const p = this.damage.positions, n = this.damage.lattice.numOuter
        const min = {x: Infinity, y: Infinity, z: Infinity}, max = {x: -Infinity, y: -Infinity, z: -Infinity}
        for (let i = 0; i < n; i++) {
            min.x = Math.min(min.x, p[3 * i]); min.y = Math.min(min.y, p[3 * i + 1]); min.z = Math.min(min.z, p[3 * i + 2])
            max.x = Math.max(max.x, p[3 * i]); max.y = Math.max(max.y, p[3 * i + 1]); max.z = Math.max(max.z, p[3 * i + 2])
        }
        this.body.box = {min, max}
    }
}

// ---------------------------------------------------------------------------------------------------------------------
// The deformer template (AGENT_GUIDE.md, "A deformer for another renderer"): a mesh's vertices in the body frame, bound
// to the lattice once, rewritten when the lattice moved.

class VertexBufferDeformer {
    readonly binding: LatticeBinding
    private _version = -1

    /** `positions`: the renderer's vertex buffer (x, y, z per vertex, the body frame), written in place. */
    constructor(damage: DamageLattice, readonly positions: Float32Array, readonly normals?: Float32Array) {
        this.binding = damage.bindPoints(positions)
        this._restNormals = normals ? Float32Array.from(normals) : null
    }

    private readonly _restNormals: Float32Array | null

    /** Per frame: true when the vertices changed (upload them then). */
    update(damage: DamageLattice, version: number) {
        if (version === this._version) return false
        this._version = version
        // a reset gives a new DamageLattice: the binding follows it
        if (this.binding.lattice !== damage) this.binding.retarget(damage)
        this.binding.deformPoints(this.positions)
        if (this.normals && this._restNormals) this.binding.transformNormals(this._restNormals, this.normals)
        return true
    }
}

// ---------------------------------------------------------------------------------------------------------------------

const kmh = (v: number) => v / 3.6
const lattice = buildShellLattice(standInBody().lattice)

/** The stand-in turned to face -x, sliding at `speed` (km/h) towards a wall 3 m ahead of its nose. */
function scene(speed: number) {
    const world = new ToyWorld()
    const body: ToyBody = {mass: 1200, position: {x: 0, y: 0, z: 0}, yaw: -Math.PI / 2, velocity: {x: -kmh(speed), y: 0, z: 0}, box: {min: {x: 0, y: 0, z: 0}, max: {x: 0, y: 0, z: 0}}}
    world.bodies.push(body)
    world.walls.push({point: {x: -2.1 - 3, y: 0, z: 0}, normal: {x: 1, y: 0, z: 0}})
    const car = new ToyDamageBody(world, body, lattice)
    const run = (seconds: number) => {
        for (let i = 0; i < Math.round(seconds / world.dt); i++) {
            car.beforeStep()
            car.afterStep(world.step())
        }
    }
    return {world, body, car, run}
}

describe('the adapter template on a toy engine', () => {
    test('a car into a wall at 50 km/h dents its nose, the cabin stays, the collider is rebuilt from the dent', () => {
        const {car, body, run} = scene(50)
        const front0 = body.box.max.z
        run(3)
        const r = damageReadouts(car.damage)
        expect(r.frontCrush).toBeGreaterThan(0.05)
        expect(r.rearCrush).toBeLessThan(0.02)
        expect(Math.max(r.keys.cabinFL, r.keys.cabinFR)).toBeLessThan(0.02)
        expect(r.asleep).toBe(true)
        expect(car.version).toBeGreaterThan(0)
        // rebuilt once the crush settled: the collider is shorter at the front
        expect(body.box.max.z).toBeLessThan(front0 - 0.02)
    })

    test('resting against the wall is a push, not a hit: no dent', () => {
        const {car, body, world, run} = scene(0)
        // the nose 1 mm from the wall, pushed gently into it every step
        body.position.x = world.walls[0].point.x + 2.1 + 0.001
        for (let i = 0; i < 240; i++) {
            body.velocity.x -= 0.05
            car.beforeStep()
            car.afterStep(world.step())
        }
        run(0.5)
        expect(damageReadouts(car.damage).dent).toBe(0)
    })

    test('the deformer template: a vertex buffer bound to the lattice follows the dent', () => {
        const {car, run} = scene(50)
        // a "mesh": the stand-in's surface at 8 cm, as the renderer's vertex buffer in the body frame
        const surface = standInBody().surface.tessellate(0.08)
        const positions = Float32Array.from(surface.positions as ArrayLike<number>), rest = positions.slice()
        const deformer = new VertexBufferDeformer(car.damage, positions)
        expect(deformer.update(car.damage, car.version)).toBe(true)
        // at rest the vertices are where they were
        let still = 0
        for (let i = 0; i < positions.length; i++) still = Math.max(still, Math.abs(positions[i] - rest[i]))
        expect(still).toBeLessThan(1e-4)
        run(3)
        expect(deformer.update(car.damage, car.version)).toBe(true)
        expect(deformer.update(car.damage, car.version)).toBe(false)
        let nose = 0, tail = 0
        for (let i = 0; i < positions.length; i += 3) {
            if (rest[i + 2] > 2) nose = Math.max(nose, rest[i + 2] - positions[i + 2])
            if (rest[i + 2] < -2) tail = Math.max(tail, Math.abs(rest[i + 2] - positions[i + 2]))
        }
        expect(nose).toBeGreaterThan(0.05)
        expect(tail).toBeLessThan(0.02)
    })
})
