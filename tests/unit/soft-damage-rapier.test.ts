/**
 * @threepipe/soft-damage/rapier: a RapierDamageBody on @threepipe/rapier's RapierPhysics. The stand-in body driven into a
 * wall dents its nose, and a second run gives the same state bit for bit; a body resting against a wall is a push, not
 * a hit; a tracked obstacle (a sled) dents the side; two damage bodies dent each other through a DamageRoster; the hull
 * is rebuilt from the dented lattice once the crush settles; a loose part hanging on its last mount holds its weight
 * (the joint load estimate, as in the wreck-arena game's tests); reset and dispose.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import {RapierPhysics} from '../../plugins/rapier/src'
import {buildShellLattice, PartSpec, ShellLattice, standInBody} from '../../plugins/soft-damage/src'
import {DamageRoster, DEFAULT_HULL_GROUPS, interactionGroups, RapierDamageBody, RapierDamageBodyOptions} from '../../plugins/soft-damage/src/rapier'

let lattice: ShellLattice
beforeAll(async() => {
    await RAPIER.init()
    lattice = buildShellLattice(standInBody().lattice)
})

const kmh = (v: number) => v / 3.6
/** The stand-in's floor is 0.3 m above its origin (its wheels' ground): with no wheels it rests on its floor. */
const ON_FLOOR = -0.29
/** Turned to face -z (its nose is +z in its own frame). */
const FACING_BACK = {x: 0, y: 1, z: 0, w: 0}

function world() {
    const physics = new RapierPhysics(RAPIER)
    physics.addFixedBox({x: 100, y: 1, z: 100}, {x: 0, y: -1, z: 0}, undefined, {friction: 0.5})
    return physics
}

function hash(a: Float64Array) {
    let h = 2166136261 >>> 0
    for (const x of new Uint32Array(a.buffer, a.byteOffset, a.length * 2)) { h ^= x; h = Math.imul(h, 16777619) >>> 0 }
    return h.toString(16)
}

/** The stand-in at `speed` (km/h) into a wall 3.4 m ahead of its nose, for `seconds`. */
function wallCrash(speed = 50, seconds = 3, options: Partial<RapierDamageBodyOptions> = {}) {
    const physics = world()
    // the wall's face at z = -5.5
    physics.addFixedBox({x: 3, y: 1, z: 0.5}, {x: 0, y: 1, z: -6})
    const car = new RapierDamageBody(physics, {lattice, ...options,
        bodyOptions: {ccd: true, angularDamping: 0.05, position: {x: 0, y: ON_FLOOR, z: 0}, rotation: FACING_BACK, linearVelocity: {x: 0, y: 0, z: -kmh(speed)}}})
    physics.onImpact(e => car.handleImpact(e))
    const box0 = {...car.hullBox.half}
    let impacts = 0
    car.onImpact = () => { impacts++ }
    for (let i = 0; i < Math.round(seconds / physics.dt); i++) physics.step()
    const out = {readouts: car.readouts(), state: physics.stateHash(), lattice: hash(car.damage.positions), fed: car.fed.length, impacts,
        asleep: car.damage.asleep, box0, box1: {...car.hullBox.half}, z: car.body.translation().z}
    return {physics, car, out}
}

describe('RapierDamageBody', () => {
    test('a box car into a wall dents its nose, and the hull takes the dented shape', () => {
        const {physics, car, out} = wallCrash(50)
        expect(out.impacts).toBeGreaterThan(0)
        expect(out.fed).toBeGreaterThan(0)
        expect(out.readouts.frontCrush).toBeGreaterThan(0.05)
        expect(out.readouts.rearCrush).toBeLessThan(0.02)
        expect(out.readouts.dent).toBeGreaterThan(0.05)
        // the cabin stays
        expect(Math.max(out.readouts.keys.cabinFL, out.readouts.keys.cabinFR)).toBeLessThan(0.02)
        // settled, and the hull rebuilt from the dented nodes: shorter
        expect(out.asleep).toBe(true)
        expect(out.box1.z).toBeLessThan(out.box0.z - 0.02)
        // stopped at the wall, not through it
        expect(out.z).toBeGreaterThan(-5.5 + 2.1 - 0.6)
        expect(car.colliders.every(c => c.isValid())).toBe(true)
        car.dispose()
        physics.free()
    })

    test('determinism: the same crash twice gives the same world and lattice, bit for bit', () => {
        const a = wallCrash(50), b = wallCrash(50)
        expect(b.out.state).toBe(a.out.state)
        expect(b.out.lattice).toBe(a.out.lattice)
        expect(b.out.readouts).toEqual(a.out.readouts)
        a.physics.free(); b.physics.free()
    })

    test('faster hits dent deeper', () => {
        const crush = [20, 50, 80].map(v => { const r = wallCrash(v, 2.5); r.physics.free(); return r.out.readouts.frontCrush })
        expect(crush[1]).toBeGreaterThan(crush[0])
        expect(crush[2]).toBeGreaterThan(crush[1])
    })

    test('resting against a wall is a push, not a hit', () => {
        const physics = world()
        // the nose 1 cm from the wall's face, at rest
        physics.addFixedBox({x: 3, y: 1, z: 0.5}, {x: 0, y: 1, z: -2.11 - 0.5 - 0.01})
        const car = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 0, y: ON_FLOOR, z: 0}, rotation: FACING_BACK}})
        physics.onImpact(e => car.handleImpact(e))
        // pushed gently into it
        for (let i = 0; i < 240; i++) { car.body.applyImpulse({x: 0, y: 0, z: -2}, true); physics.step() }
        expect(car.fed.length).toBe(0)
        expect(car.readouts().dent).toBe(0)
        physics.free()
    })

    test('a tracked obstacle (a sled) dents the side of a parked body', () => {
        const physics = world()
        const car = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 0, y: ON_FLOOR, z: 0}}})
        // a 1500 kg block from +x at 50 km/h
        const {body: sled} = physics.addBox({x: 0.5, y: 0.6, z: 1.8}, {position: {x: 4, y: 0.61, z: 0}, linearVelocity: {x: -kmh(50), y: 0, z: 0}, ccd: true, linearDamping: 0}, {mass: 1500, friction: 0.4})
        car.trackObstacle(sled)
        physics.onImpact(e => car.handleImpact(e))
        for (let i = 0; i < 360; i++) physics.step()
        expect(car.readouts().keys.doorL).toBeGreaterThan(0.03)
        expect(car.readouts().keys.doorR).toBeLessThan(0.01)
        car.untrackObstacle(sled)
        physics.free()
    })

    test('two damage bodies dent each other (a DamageRoster)', () => {
        const physics = world()
        const a = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, position: {x: 0, y: ON_FLOOR, z: 3}, linearVelocity: {x: 0, y: 0, z: -kmh(30)}, rotation: FACING_BACK}})
        const b = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, position: {x: 0, y: ON_FLOOR, z: -3}, linearVelocity: {x: 0, y: 0, z: kmh(30)}}})
        const roster = new DamageRoster()
        roster.add(a); roster.add(b)
        expect(roster.carOf(a.body)).toBe(a)
        expect(roster.carOf(physics.createBody())).toBe(null)
        physics.onImpact(e => roster.handleImpact(e))
        for (let i = 0; i < 360; i++) physics.step()
        expect(a.readouts().frontCrush).toBeGreaterThan(0.03)
        expect(b.readouts().frontCrush).toBeGreaterThan(0.03)
        // the same closing speed and the same lattice: about the same crush
        expect(Math.abs(a.readouts().frontCrush - b.readouts().frontCrush)).toBeLessThan(0.5 * a.readouts().frontCrush)
        roster.remove(a)
        expect(a.carOf).toBe(null)
        physics.free()
    })

    test('reset gives an undamaged lattice and hull; dispose removes the body and the hook', () => {
        const {physics, car, out} = wallCrash(50, 2)
        expect(out.readouts.dent).toBeGreaterThan(0.05)
        const v = car.version
        car.reset()
        expect(car.version).toBe(v + 1)
        expect(car.readouts().dent).toBe(0)
        expect(car.hullBox.half.z).toBeCloseTo(out.box0.z, 6)
        expect(car.lastImpactStep).toBe(-100)
        const hooks = physics.beforeStep.length, body = car.body
        car.dispose()
        expect(physics.beforeStep.length).toBe(hooks - 1)
        expect(body.isValid()).toBe(false)
        physics.free()
    })

    test('a given body stays the caller\'s (dispose takes only the hull off it); the hull\'s groups default to their own group', () => {
        const physics = world()
        const body = physics.createBody({position: {x: 0, y: ON_FLOOR, z: 0}})
        const car = new RapierDamageBody(physics, {lattice, body})
        expect(car.body).toBe(body)
        // Rapier gives the groups back as an unsigned 32-bit number
        expect(car.colliders[0].collisionGroups()).toBe(DEFAULT_HULL_GROUPS >>> 0)
        const mass = car.colliders.reduce((m, c) => m + c.mass(), 0)
        expect(mass).toBeCloseTo(1200, 3)
        car.dispose()
        // the caller's body stays, without the hull
        expect(body.isValid()).toBe(true)
        expect(body.numColliders()).toBe(0)
        const g = interactionGroups(2)
        const car2 = new RapierDamageBody(physics, {lattice, body, groups: g, mass: 600})
        expect(car2.colliders[0].collisionGroups()).toBe(g >>> 0)
        expect(car2.colliders.reduce((m, c) => m + c.mass(), 0)).toBeCloseTo(600, 3)
        physics.free()
    })
})

describe('RapierDamageParts', () => {
    /** A bumper on two mounts at the nose's corners. */
    const bumper: PartSpec = {id: 'bumper', mass: 8, box: {center: {x: 0, y: 0.45, z: 2.02}, half: {x: 0.75, y: 0.1, z: 0.08}},
        mounts: [{x: 0.65, y: 0.45, z: 2.0}, {x: -0.65, y: 0.45, z: 2.0}], unlatch: 0.03, detach: 0.08}

    test('a corner hit leaves the bumper on one mount; lifted and held, it holds its weight (the joint load estimate)', () => {
        const physics = world()
        // the wall takes the stand-in's -x corner only (it faces -z: its +x side is at world -x)
        physics.addFixedBox({x: 3, y: 1, z: 0.5}, {x: -3.5, y: 1, z: -6})
        const car = new RapierDamageBody(physics, {lattice, parts: [bumper],
            bodyOptions: {ccd: true, angularDamping: 0.05, position: {x: 0, y: ON_FLOOR, z: 0}, rotation: FACING_BACK, linearVelocity: {x: 0, y: 0, z: -kmh(30)}}})
        const changes: string[] = []
        car.parts.onChange = (id, state) => changes.push(`${id} ${state}`)
        physics.onImpact(e => car.handleImpact(e))
        for (let i = 0; i < 240; i++) physics.step()
        const p = car.parts.parts[0]
        expect(changes).toEqual(['bumper hanging'])
        expect(p.mounts).toEqual([false, true])
        // lifted clear of the ground and held: the bumper hangs free on its ball joint. The estimate comes from its
        // velocity change, so it equals m g only once the swing has died down (this one swings on for over 10 s: a long
        // arm, light damping); the mean of the last 2 s of 40 (a pendulum's tension swings about m g)
        const t = car.body.translation()
        car.body.setBodyType(RAPIER.RigidBodyType.Fixed, true)
        car.body.setTranslation({x: t.x, y: t.y + 1.5, z: t.z + 3}, true)
        car.parts.followCar({position: {x: t.x, y: t.y, z: t.z}, rotation: car.body.rotation()})
        const H = physics.dt
        let sum = 0, n = 0
        for (let i = 0; i < Math.round(40 / H); i++) {
            physics.step()
            if (i >= Math.round(38 / H)) { sum += p.load; n++ }
        }
        expect(p.state).toBe('hanging')
        let touching = 0
        physics.world.contactPairsWith(p.body!.collider(0), () => { touching++ })
        expect(touching).toBe(0)
        const weight = p.body!.mass() * 9.81
        expect(Math.abs(sum / n - weight)).toBeLessThan(0.05 * weight)
        expect(car.parts.states()).toEqual({bumper: 'hanging'})
        // back on
        const body = p.body!
        car.parts.reset()
        expect(p.state).toBe('attached')
        expect(p.body).toBe(null)
        expect(body.isValid()).toBe(false)
        physics.free()
    })

    test('both mounts crushed: the part comes off, and collides with the body once clear of it', () => {
        const {physics, car} = wallCrash(60, 3, {parts: [bumper]})
        const p = car.parts.parts[0]
        expect(p.state).toBe('detached')
        expect(p.body!.isValid()).toBe(true)
        // its groups: all once clear (default), the hull's filtered out before
        expect(p.carContactIn).toBe(-1)
        expect(p.body!.collider(0).collisionGroups()).toBe(interactionGroups(0xffff) >>> 0)
        physics.free()
    })
})
