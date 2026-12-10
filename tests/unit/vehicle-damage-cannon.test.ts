/**
 * @threepipe/vehicle-damage/cannon: a CannonDamageBody on a cannon-es world, denting from rigid impacts only (cannon-es
 * has no crush). The stand-in at 50 km/h into a static wall stops as a rigid contact and its nose dents by the impulse;
 * a slower hit and a light crate dent less; two runs give the same lattice bit for bit; events, snapshot, restore,
 * repair, reset and dispose.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import * as CANNON from '@threepipe/cannon-es'
import {buildShellLattice, ShellLattice, standInBody} from '../../plugins/vehicle-damage/src'
import {CannonDamageBody, CannonDamageBodyOptions} from '../../plugins/vehicle-damage/src/cannon'

let lattice: ShellLattice
let nose = -Infinity, bottom = Infinity
beforeAll(() => {
    lattice = buildShellLattice(standInBody().lattice)
    for (let i = 0; i < lattice.numOuter; i++) { nose = Math.max(nose, lattice.restPos[3 * i + 2]); bottom = Math.min(bottom, lattice.restPos[3 * i + 1]) }
})

const kmh = (v: number) => v / 3.6
const DT = 1 / 120

function hash(a: Float64Array) {
    let h = 2166136261 >>> 0
    for (const x of new Uint32Array(a.buffer, a.byteOffset, a.length * 2)) { h ^= x; h = Math.imul(h, 16777619) >>> 0 }
    return h.toString(16)
}

/**
 * A world with gravity and a 100 m static ground box (its top at y = 0), without friction: the stand-in has no wheels and
 * slides on its hull, so the crash reaches the wall at the speed it was given (with friction it slows by about μ g,
 * Coulomb in @threepipe/cannon-es).
 */
function world() {
    const w = new CANNON.World({gravity: new CANNON.Vec3(0, -9.81, 0)})
    w.defaultContactMaterial.friction = 0
    w.addBody(new CANNON.Body({mass: 0, shape: new CANNON.Box(new CANNON.Vec3(50, 0.5, 50)), position: new CANNON.Vec3(0, -0.5, 0)}))
    return w
}

/** The stand-in on the ground (its lattice's origin 2 mm under the lowest node's height), its nose `gap` m from z = face. */
function car(w: CANNON.World, face: number, gap = 0.01, options: Partial<CannonDamageBodyOptions> = {}) {
    const c = new CannonDamageBody(CANNON, w, {lattice, ...options})
    // the body's origin is the lattice's moved by the offset
    c.body.position.set(-c.offset.x, -bottom + 0.002 - c.offset.y, face - gap - nose - c.offset.z)
    return c
}

/** The stand-in at `speed` (km/h) along +z into a static wall (its face at z = 4) or a crate of `crate` kg there, after
 * settling on the ground for a quarter of a second, for `seconds`. */
function crash(speed: number, o: {crate?: number, seconds?: number} = {}) {
    const w = world()
    const face = 4
    let crate: CANNON.Body | null = null
    if (o.crate) {
        crate = new CANNON.Body({mass: o.crate, shape: new CANNON.Box(new CANNON.Vec3(0.3, 0.3, 0.3)), position: new CANNON.Vec3(0, 0.6, face + 0.3)})
        w.addBody(crate)
    } else w.addBody(new CANNON.Body({mass: 0, shape: new CANNON.Box(new CANNON.Vec3(3, 1.5, 0.5)), position: new CANNON.Vec3(0, 1.5, face + 0.5)}))
    const c = car(w, face, 0.3)
    const events: string[] = []
    let impulse = 0
    c.addEventListener('impact', e => { events.push('impact ' + e.kind); impulse = Math.max(impulse, e.impulse) })
    c.addEventListener('settled', () => events.push('settled'))
    for (let i = 0; i < 30; i++) w.step(DT)
    const settledDent = c.readouts().dent
    c.body.velocity.set(0, 0, kmh(speed))
    const steps = Math.round((o.seconds ?? 2) / DT)
    let stop = -1
    for (let i = 0; i < steps; i++) {
        w.step(DT)
        if (stop < 0 && c.body.velocity.z < 0.5 * kmh(speed)) stop = i
    }
    return {w, c, crate, events, impulse, settledDent, stop, readouts: c.readouts(), hash: hash(c.damage.positions),
        pose: [c.body.position.x, c.body.position.y, c.body.position.z, c.body.quaternion.x, c.body.quaternion.y, c.body.quaternion.z, c.body.quaternion.w]}
}

describe('CannonDamageBody', () => {
    test('a box car at 50 km/h into a static wall: stopped as a rigid contact, its front dented by the impulse, the hull rebuilt from the dented nodes', () => {
        const {c, events, impulse, settledDent, stop, readouts} = crash(50)
        // resting on the ground is a push, not a hit
        expect(settledDent).toBe(0)
        // the rigid contact stops it within a few steps (no crush on cannon-es)
        expect(stop).toBeGreaterThanOrEqual(0)
        expect(events).toContain('impact rigid')
        expect(impulse).toBeGreaterThan(0.5 * 1200 * kmh(50))
        expect(readouts.frontCrush).toBeGreaterThan(0.05)
        expect(readouts.rearCrush).toBeLessThan(0.02)
        expect(Math.max(readouts.keys.cabinFL, readouts.keys.cabinFR)).toBeLessThan(0.05)
        // settled, and the hull rebuilt shorter
        expect(c.damage.asleep).toBe(true)
        expect(events).toContain('settled')
        expect(c.hullBox.half.z).toBeLessThan((nose - Math.min(...Array.from({length: lattice.numOuter}, (_, i) => lattice.restPos[3 * i + 2]))) / 2 - 0.02)
        expect(c.shapes.every(s => s.body === c.body)).toBe(true)
    })

    test('a slower hit dents less, and a light crate at 50 km/h dents less than the wall', () => {
        const slow = crash(20), fast = crash(50), crate = crash(50, {crate: 30})
        expect(slow.readouts.frontCrush).toBeGreaterThan(0.005)
        expect(fast.readouts.frontCrush).toBeGreaterThan(slow.readouts.frontCrush + 0.02)
        // the crate is knocked away (it can deliver about twice its momentum): a small dent
        expect(crate.crate!.velocity.z).toBeGreaterThan(crate.c.body.velocity.z)
        expect(crate.readouts.dent).toBeLessThan(0.5 * fast.readouts.dent)
    })

    test('a landing on the ground is reported but dents nothing (CONTACT.floorCone, as the crush skips the floor); on a heavy crate below, the crate dents it', () => {
        const drop = (onCrate: boolean) => {
            const w = world()
            if (onCrate) w.addBody(new CANNON.Body({mass: 1000, shape: new CANNON.Box(new CANNON.Vec3(0.4, 0.3, 0.4)), position: new CANNON.Vec3(0, 0.3, 0)}))
            // 3 m above the ground (or the crate): 7.7 m/s at the landing
            const c = car(w, 0, 0)
            c.body.position.y += 3 + (onCrate ? 0.6 : 0)
            c.body.position.z = -c.offset.z
            const impacts: number[] = []
            c.addEventListener('impact', e => impacts.push(e.impulse))
            for (let i = 0; i < 240; i++) w.step(DT)
            return {dent: c.readouts().dent, impacts}
        }
        const ground = drop(false)
        expect(ground.impacts.length).toBeGreaterThan(0)
        expect(ground.dent).toBeLessThan(0.005)
        expect(drop(true).dent).toBeGreaterThan(0.02)
    })

    test('the lattice\'s floor is the ground under the car, not a trigger volume between it and the ground', () => {
        const floorWith = (trigger: boolean) => {
            const w = world()
            const c = car(w, 0, 0)
            c.body.position.z = -c.offset.z
            // a checkpoint: a trigger slab 20 cm above the ground, under the whole car
            if (trigger) w.addBody(new CANNON.Body({mass: 0, isTrigger: true, shape: new CANNON.Box(new CANNON.Vec3(5, 0.05, 5)), position: new CANNON.Vec3(0, 0.2, 0)}))
            ;(c as unknown as {_updateFloor(): void})._updateFloor()
            return c.damage.floor
        }
        const ground = floorWith(false), withTrigger = floorWith(true)
        expect(ground).toBeTruthy()
        expect(withTrigger!.offset).toBeCloseTo(ground!.offset, 6)
    })

    test('determinism: the same crash twice gives the same lattice and pose, bit for bit', () => {
        const a = crash(50, {seconds: 1}), b = crash(50, {seconds: 1})
        expect(b.hash).toBe(a.hash)
        expect(b.pose).toEqual(a.pose)
        expect(b.readouts).toEqual(a.readouts)
    })

    test('a given body moved to its centre of mass (as CannonPhysicsPlugin does): the lattice and the hull stay where they were', () => {
        const dented = crash(50, {seconds: 1}).c.snapshot()
        const make = (align: boolean) => {
            const w = world()
            // an off-centre part: the centre of mass is not at the origin
            const own = new CANNON.Body({mass: 1200, position: new CANNON.Vec3(1, 2, 3)})
            own.addShape(new CANNON.Box(new CANNON.Vec3(0.5, 0.5, 0.5)), new CANNON.Vec3(0, 0, 2))
            own.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), 0.4)
            w.addBody(own)
            const d = new CannonDamageBody(CANNON, w, {lattice, body: own})
            if (align) expect(own.alignCenterOfMass().length()).toBeGreaterThan(0.1)
            // dented cells: new shapes go on the moved body
            d.restore(dented)
            const shapes = d.shapes.map(s => own.pointToWorldFrame(own.shapeOffsets[own.shapes.indexOf(s)]))
            return {frame: d.frame(), shapes}
        }
        const a = make(false), b = make(true)
        for (const k of ['x', 'y', 'z'] as const) expect(b.frame.t[k]).toBeCloseTo(a.frame.t[k], 9)
        expect(b.shapes.length).toBe(a.shapes.length)
        a.shapes.forEach((p, i) => expect(b.shapes[i].distanceTo(p)).toBeLessThan(1e-9))
    })

    test('snapshot, restore, repairRegion and reset; dispose removes the body and its hooks, a given body keeps its own', () => {
        const {w, c, readouts} = crash(50, {seconds: 1})
        const state = c.snapshot()
        const repaired: string[] = []
        c.addEventListener('repaired', e => repaired.push(e.type))
        expect(c.repairRegion({x: 0, y: 0.6, z: nose}, 0.8, 1)).toBeGreaterThan(0)
        expect(c.readouts().frontCrush).toBeLessThan(readouts.frontCrush / 2)
        c.restore(state)
        expect(c.readouts().frontCrush).toBe(readouts.frontCrush)
        c.reset()
        expect(c.readouts().dent).toBe(0)
        expect(repaired).toEqual(['repaired', 'repaired'])
        const subsystems = w.subsystems.length
        c.dispose()
        expect(w.bodies.includes(c.body)).toBe(false)
        expect(w.subsystems.length).toBe(subsystems - 1)
        expect(w.hasEventListener('postStep', (c as unknown as {_postStep: () => void})._postStep)).toBe(false)
        // a given body: the hull's shapes go on it and come off at dispose; the body stays in the world
        const own = new CANNON.Body({mass: 800, position: new CANNON.Vec3(0, 2, 0)})
        own.addShape(new CANNON.Sphere(0.1))
        w.addBody(own)
        const d = new CannonDamageBody(CANNON, w, {lattice, body: own})
        expect(d.offset).toEqual({x: 0, y: 0, z: 0})
        expect(own.shapes.length).toBe(1 + d.shapes.length)
        expect(own.mass).toBe(800)
        d.dispose()
        expect(own.shapes.length).toBe(1)
        expect(w.bodies.includes(own)).toBe(true)
    })
})
