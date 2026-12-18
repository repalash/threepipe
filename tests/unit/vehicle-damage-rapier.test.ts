/**
 * @threepipe/vehicle-damage/rapier: a RapierDamageBody on @threepipe/rapier's RapierPhysics. The stand-in body driven into a
 * wall crushes its nose, and a second run gives the same state bit for bit; the crush slows it over many steps and
 * ends with the dented nose against the wall or the pole; an off-centre pole turns it; a body resting against a wall
 * is a push, not a hit; a tracked obstacle (a sled) crushes the side; two damage bodies crush each other through a
 * DamageRoster and their momentum is conserved; a light prop is knocked away by the hull's rigid contact; the hull is
 * rebuilt from the dented lattice once the crush ends; a loose part hanging on its last mount holds its weight (the
 * joint load estimate, as in the wreck-arena game's tests); reset and dispose.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import {Quaternion, Vector3} from 'three'
import {RapierPhysics} from '../../plugins/rapier/src'
import {buildShellLattice, PartSpec, ShellLattice, standInBody} from '../../plugins/vehicle-damage/src'
import {DamageRoster, DEFAULT_HULL_GROUPS, interactionGroups, RapierDamageBody, RapierDamageBodyOptions, RapierDamageEngine} from '../../plugins/vehicle-damage/src/rapier'

let lattice: ShellLattice
beforeAll(async() => {
    await RAPIER.init()
    lattice = buildShellLattice(standInBody().lattice)
})

const kmh = (v: number) => v / 3.6
/** The stand-in's floor is 0.3 m above its origin (its wheels' ground), and its crumple beads' ridges stand 1.5 cm below
 * it: with no wheels it rests on them. (Dropped 1 cm onto them, a body sliding at speed could be jolted by Rapier's
 * contact with its hull cells.) */
const ON_FLOOR = -0.285
/** Turned to face -z (its nose is +z in its own frame). */
const FACING_BACK = {x: 0, y: 1, z: 0, w: 0}

function world() {
    const physics = new RapierPhysics(RAPIER)
    physics.addFixedBox({x: 100, y: 1, z: 100}, {x: 0, y: -1, z: 0}, undefined, {friction: 0.5})
    return physics
}

/** The lowest point of a hull cell (world y): its shape's vertices posed, less its border radius (a round hull's). */
function lowestPoint(c: RAPIER.Collider) {
    const shape = c.shape as RAPIER.ConvexPolyhedron | RAPIER.RoundConvexPolyhedron
    const r = shape instanceof RAPIER.RoundConvexPolyhedron ? shape.borderRadius : 0
    const t = c.translation(), q = new Quaternion().copy(c.rotation()), v = new Vector3()
    let lo = Infinity
    for (let i = 0; i < shape.vertices.length; i += 3) lo = Math.min(lo, t.y + v.fromArray(shape.vertices, i).applyQuaternion(q).y - r)
    return lo
}

/**
 * A 10 kg slab held to the world by a load-limited joint, as a guard rail piece on its bolts and hinges: along one axis
 * an elastic-plastic spring (`k` N/m up to `cap` N, beyond which its rest moves on, so it does not throw back what pushed
 * it: wreck-arena's rail joints, physics/plastic.ts), the rest locked. A spring starts with no force: a kick moves the
 * piece before the joint holds it (a damper capped at the same force held it at once, and hid that).
 */
function heldPiece(physics: RapierPhysics, half: {x: number, y: number, z: number}, at: {x: number, y: number, z: number}, axis: 'x' | 'z', k: number, cap: number) {
    const R = physics.R, M = R.JointAxesMask, mass = 10
    const {body: piece} = physics.addBox(half, {position: at, linearDamping: 0, angularDamping: 0}, {mass})
    const anchor = physics.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(at.x, at.y, at.z))
    const free = axis === 'x' ? M.LinY | M.LinZ : M.LinX | M.LinY, ax = axis === 'x' ? R.JointAxis.LinX : R.JointAxis.LinZ
    const joint = physics.world.createImpulseJoint(R.JointData.generic({x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0}, {x: 1, y: 0, z: 0},
        free | M.AngX | M.AngY | M.AngZ), anchor, piece, true)
    const raw = physics.world.impulseJoints.raw as any, c = 2 * Math.sqrt(k * mass)
    raw.jointConfigureMotorModel(joint.handle, ax, R.MotorModel.ForceBased)
    raw.jointConfigureMotor(joint.handle, ax, 0, 0, k, c)
    raw.jointSetMotorMaxForce(joint.handle, ax, cap)
    // plasticity: past its yield (cap / k from its rest), the rest moves on
    let rest = 0
    physics.afterStep.push(() => {
        if (!joint.isValid()) return
        const e = piece.translation()[axis] - at[axis] - rest, lim = cap / k
        if (Math.abs(e) <= lim) return
        rest += e > 0 ? e - lim : e + lim
        raw.jointConfigureMotor(joint.handle, ax, rest, 0, k, c)
    })
    return piece
}

function hash(a: Float64Array) {
    let h = 2166136261 >>> 0
    for (const x of new Uint32Array(a.buffer, a.byteOffset, a.length * 2)) { h ^= x; h = Math.imul(h, 16777619) >>> 0 }
    return h.toString(16)
}

/**
 * The stand-in at `speed` (km/h) into a wall, its nose 1 cm from the wall's face (at z = -5.5) and at rest for a step
 * first, for `seconds`. Started 3.4 m off, it slid on its hull to the wall, and ground contacts kicked it about on the
 * way (an 80 km/h car met the wall at 14 m/s, spinning at 4 rad/s, after one cell took 7 kN s from the ground). A car
 * has wheels; the stand-in slides on its hull.
 */
function wallCrash(speed = 50, seconds = 3, options: Partial<RapierDamageBodyOptions> = {}) {
    const physics = world()
    // the wall's face at z = -5.5
    physics.addFixedBox({x: 3, y: 1, z: 0.5}, {x: 0, y: 1, z: -6})
    let nose = -Infinity
    for (let i = 0; i < lattice.numNodes; i++) nose = Math.max(nose, lattice.restPos[3 * i + 2])
    const car = new RapierDamageBody(physics, {lattice, ...options,
        bodyOptions: {ccd: true, angularDamping: 0.05, position: {x: 0, y: ON_FLOOR, z: -5.5 + nose + 0.01}, rotation: FACING_BACK}})
    physics.onImpact(e => car.handleImpact(e))
    const box0 = {...car.hullBox.half}
    let impacts = 0
    car.addEventListener('impact', () => { impacts++ })
    physics.step()
    car.body.setLinvel({x: 0, y: 0, z: -kmh(speed)}, true)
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
        // settled on the ground first: it starts 1.5 cm above it (on its floor's bead ridges), and that drop is a rigid
        // contact with the ground, fed as one (under the deadband: nothing dents)
        for (let i = 0; i < 30; i++) physics.step()
        const fed = car.fed.length
        // pushed gently into it
        for (let i = 0; i < 240; i++) { car.body.applyImpulse({x: 0, y: 0, z: -2}, true); physics.step() }
        expect(car.fed.length).toBe(fed)
        expect(car.readouts().dent).toBe(0)
        physics.free()
    })

    test('a tracked obstacle (a sled) crushes the side of a parked body, and pushes it along', () => {
        const physics = world()
        const car = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 0, y: ON_FLOOR, z: 0}}})
        // a 1500 kg block from +x at 50 km/h, its face 0.3-1.5 m up (a side-impact barrier's: at the floor it meets the
        // sills' hardpoints, the rigid frame, which stop it as a rigid contact would), flying level
        const {body: sled} = physics.addBox({x: 0.5, y: 0.6, z: 1.8}, {position: {x: 4, y: 0.9, z: 0}, linearVelocity: {x: -kmh(50), y: 0, z: 0}, ccd: true, linearDamping: 0, gravityScale: 0}, {mass: 1500, friction: 0.4})
        car.trackObstacle(sled)
        physics.onImpact(e => car.handleImpact(e))
        let crushed = false, carV = 0, sledV = 0
        for (let i = 0; i < 360; i++) {
            physics.step()
            crushed ||= car.crushing
            // a quarter of a second in (the hit is at about 0.18 s), before the ground's friction has slowed them much
            if (i === 30) { carV = car.body.linvel().x; sledV = sled.linvel().x }
        }
        expect(crushed).toBe(true)
        expect(car.readouts().keys.doorL).toBeGreaterThan(0.05)
        // the far side: what the cabin's cage passes on (it racks a little under a crush this deep)
        expect(car.readouts().keys.doorR).toBeLessThan(car.readouts().keys.doorL / 2)
        // the block took the reaction: the two moved on together (the car slides on its hull, so friction slows both)
        expect(carV).toBeLessThan(-3)
        expect(Math.abs(sledV - carV)).toBeLessThan(1)
        car.untrackObstacle(sled)
        physics.free()
    })

    test('two damage bodies dent each other (a DamageRoster)', () => {
        const physics = world()
        // nose to nose, 1 cm apart, at rest for a step, then 30 km/h each: the hit at the first step. Sliding 0.9 m on their
        // hulls first, a ground contact kicked one up at 1.7 m/s before they met, and the two crushes then differed as
        // that kick decided
        let nose = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) nose = Math.max(nose, lattice.restPos[3 * i + 2])
        const a = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, position: {x: 0, y: ON_FLOOR, z: nose + 0.005}, rotation: FACING_BACK}})
        const b = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, position: {x: 0, y: ON_FLOOR, z: -nose - 0.005}}})
        const roster = new DamageRoster()
        roster.add(a); roster.add(b)
        expect(roster.carOf(a.body)).toBe(a)
        expect(roster.carOf(physics.createBody())).toBe(null)
        physics.onImpact(e => roster.handleImpact(e))
        physics.step()
        a.body.setLinvel({x: 0, y: 0, z: -kmh(30)}, true)
        b.body.setLinvel({x: 0, y: 0, z: kmh(30)}, true)
        for (let i = 0; i < 360; i++) physics.step()
        expect(a.readouts().frontCrush).toBeGreaterThan(0.03)
        expect(b.readouts().frontCrush).toBeGreaterThan(0.03)
        // the same closing speed and the same lattice: about the same crush
        expect(Math.abs(a.readouts().frontCrush - b.readouts().frontCrush)).toBeLessThan(0.5 * a.readouts().frontCrush)
        roster.remove(a)
        expect(a.carOf).toBe(null)
        physics.free()
    })

    test('two identical cars head-on at 50 + 50 km/h crush alike, each as one into a wall at 50 (the same closing energy each)', () => {
        const wall = wallCrash(50, 3).out.readouts.frontCrush
        const physics = world()
        let nose = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) nose = Math.max(nose, lattice.restPos[3 * i + 2])
        const a = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, position: {x: 0, y: ON_FLOOR, z: nose + 0.005}, rotation: FACING_BACK}})
        const b = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, position: {x: 0, y: ON_FLOOR, z: -nose - 0.005}}})
        const roster = new DamageRoster()
        roster.add(a); roster.add(b)
        physics.onImpact(e => roster.handleImpact(e))
        physics.step()
        a.body.setLinvel({x: 0, y: 0, z: -kmh(50)}, true)
        b.body.setLinvel({x: 0, y: 0, z: kmh(50)}, true)
        for (let i = 0; i < 360; i++) physics.step()
        const ca = a.readouts().frontCrush, cb = b.readouts().frontCrush
        // the hull of the side whose crush ends first is rebuilt shorter by its dent: read as the two coming apart, the
        // split drifted to 38 and 51 cm (and with an even split each step, to 15.5 and 12.4 at 25 + 25)
        expect(Math.abs(ca - cb)).toBeLessThan(0.05 * Math.max(ca, cb))
        expect(Math.abs(ca - wall)).toBeLessThan(0.1 * wall)
        expect(Math.abs(cb - wall)).toBeLessThan(0.1 * wall)
        physics.free()
    })

    test('a car into a parked car\'s side: the side reaches its frame and the nose crumples on (one force, each by its stiffness)', () => {
        const physics = world()
        let nose = -Infinity, side = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) { nose = Math.max(nose, lattice.restPos[3 * i + 2]); side = Math.max(side, lattice.restPos[3 * i]) }
        // a at 50 km/h (+z), its nose 0.5 cm from b's side (b turned a quarter about y), at rest for a step first
        const a = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, position: {x: 0, y: ON_FLOOR, z: -nose - 0.005}}})
        const b = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, position: {x: 0, y: ON_FLOOR, z: side + 0.005}, rotation: {x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2}}})
        const roster = new DamageRoster()
        roster.add(a); roster.add(b)
        physics.onImpact(e => roster.handleImpact(e))
        physics.step()
        a.body.setLinvel({x: 0, y: 0, z: kmh(50)}, true)
        for (let i = 0; i < 12; i++) physics.step()
        // the closing is gone and the momentum shared (a little to the ground's friction)
        const va = a.body.linvel().z, vb = b.body.linvel().z
        expect(Math.abs(va - vb)).toBeLessThan(0.5)
        expect(va + vb).toBeGreaterThan(0.9 * kmh(50))
        for (let i = 0; i < 240; i++) physics.step()
        // the door is against the cabin at once (its hardpoints a few cm in): the nose takes the crash, about as into a
        // wall at the closing energy's (half of 50 km/h's: 36 cm into a wall at 50). Split evenly and stopped rigidly once
        // the door was against the cabin, the nose crushed 3 cm
        expect(a.readouts().frontCrush).toBeGreaterThan(0.12)
        expect(b.readouts().dent).toBeLessThan(0.5 * a.readouts().dent)
        physics.free()
    })

    test('pushed on into another car\'s side after the hit while that car turns away, the side takes no new hit and no new dent', () => {
        // the bench's car vs car: the driven car keeps its throttle on through the hit, and the other car, pushed off its
        // middle, turns away against its nose. The two hull boxes' overlap was measured along the contact's normal as the
        // pushes last gave it: as the other car turned, that line ran along its length, and the "overlap" grew to metres
        // while the two came apart; the other's box, moved into its lattice by its share of that, then dented its side
        // 53 cm in one step with a car's momentum. No gravity and no ground: the two bodies alone (on the ground the
        // hit lifts the side's car, and its landing is a jolt of its own), and the turn given once the hit is over (the
        // game's van turned 74 degrees in 3 s)
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        let nose = -Infinity, side = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) { nose = Math.max(nose, lattice.restPos[3 * i + 2]); side = Math.max(side, lattice.restPos[3 * i]) }
        // a at 50 km/h (+z) into b's side; b turned a quarter about y, at rest
        const a = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, linearDamping: 0, position: {x: 0, y: 0, z: -nose - 0.005}}})
        const b = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, linearDamping: 0, position: {x: 0, y: 0, z: side + 0.005}, rotation: {x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2}}})
        const roster = new DamageRoster()
        roster.add(a); roster.add(b)
        physics.onImpact(e => roster.handleImpact(e))
        // while they rest against each other after the hit (until they are apart)
        let worst = 0, after = false, resting = false
        a.addEventListener('impact', e => { if (resting) worst = Math.max(worst, e.impulse) })
        b.addEventListener('impact', e => { if (resting) worst = Math.max(worst, e.impulse) })
        physics.step()
        a.body.setLinvel({x: 0, y: 0, z: kmh(50)}, true)
        // the throttle: a car's drive force in second gear, 250 N m x 2.1 x 3.9 (final drive) / 0.31 m (wheel) = 6.6 kN,
        // along a's heading
        const drive = 6600, turn = 74 / 180 * Math.PI / 3
        let dentEnd = -1, dentMax = 0, turned = b.body.rotation()
        for (let i = 0; i < Math.round(3.5 / physics.dt); i++) {
            const q = a.body.rotation(), fwd = new Vector3(0, 0, 1).applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w))
            a.body.resetForces(true)
            a.body.addForce({x: fwd.x * drive, y: fwd.y * drive, z: fwd.z * drive}, true)
            // when the hit is over, b is set turning about y (its side at a's nose swings on along a's push), then left free
            physics.step()
            if (!after && i > 2 && !a.crushing && !b.crushing) {
                after = resting = true; dentEnd = b.readouts().dent
                const w = b.body.angvel(); b.body.setAngvel({x: w.x, y: w.y - turn, z: w.z}, true)
            }
            if (resting && !a.numCrushes && !b.numCrushes) resting = false
            if (resting) { dentMax = Math.max(dentMax, b.readouts().dent); turned = b.body.rotation() }
        }
        expect(dentEnd).toBeGreaterThanOrEqual(0)
        // b turned against a's nose while they rested on each other (by 10 degrees and more)
        expect(Math.abs(2 * Math.atan2(turned.y, turned.w) - Math.PI / 2)).toBeGreaterThan(0.17)
        // after the hit the push is the drive force's: 6.6 kN x 1/120 s = 55 N s a step (a step's reaction can hold a few
        // steps' of it); the false hit was a car's momentum, 12-18 kN s, in a step
        expect(worst).toBeLessThan(1000)
        // and the side's dent stays what the hit made (the push rests a's dented nose on it)
        expect(dentMax - dentEnd).toBeLessThan(0.03)
        physics.free()
    })

    test('an engine block 25 cm behind the nose: in a 50 km/h wall crash the nose folds up to it and the block never enters the wall', () => {
        // the block's front face 25 cm behind the nose (2.10 m); without it the nose crushes past there (36 cm)
        const engine = {name: 'engine', center: {x: 0, y: 0.6, z: 1.65}, half: {x: 0.3, y: 0.18, z: 0.2}}
        const blockFront = engine.center.z + engine.half.z
        const withBlock = wallCrash(50, 3, {lattice: buildShellLattice({...standInBody().lattice, blocks: [engine]})})
        const without = wallCrash(50, 3)
        // world z of the block's front face: the car faces -z (FACING_BACK), the wall's face is at z = -5.5
        const front = (r: typeof withBlock) => r.car.body.translation().z - blockFront
        expect(without.out.readouts.frontCrush).toBeGreaterThan(2.1 - blockFront)
        expect(front(withBlock)).toBeGreaterThan(-5.5 - 0.01)
        // and no node of the shell is inside the block
        const p = withBlock.car.damage.positions
        let inside = 0
        for (let i = 0; i < withBlock.car.lattice.numNodes; i++) {
            const dx = Math.abs(p[3 * i] - engine.center.x) - engine.half.x, dy = Math.abs(p[3 * i + 1] - engine.center.y) - engine.half.y, dz = Math.abs(p[3 * i + 2] - engine.center.z) - engine.half.z
            if (dx < -0.005 && dy < -0.005 && dz < -0.005) inside++
        }
        expect(inside).toBe(0)
        withBlock.physics.free(); without.physics.free()
    })

    test('a crush stopped at the engine block reports the stop: the step\'s reported impulse is the car\'s momentum change', () => {
        // the stop at the block takes most of the car's speed in one step (the block is rigid); the hit feedback reads
        // the impulses (onImpact), so the step's report must hold the stop's impulse as well as the crush's
        const engine = {name: 'engine', center: {x: 0, y: 0.6, z: 1.65}, half: {x: 0.3, y: 0.18, z: 0.2}}
        const physics = world()
        physics.addFixedBox({x: 3, y: 1, z: 0.5}, {x: 0, y: 1, z: -6})
        const blockLattice = buildShellLattice({...standInBody().lattice, blocks: [engine]})
        let nose = -Infinity
        for (let i = 0; i < blockLattice.numNodes; i++) nose = Math.max(nose, blockLattice.restPos[3 * i + 2])
        const car = new RapierDamageBody(physics, {lattice: blockLattice, impactSpeedChange: 0,
            bodyOptions: {ccd: true, angularDamping: 0.05, position: {x: 0, y: ON_FLOOR, z: -5.5 + nose + 0.01}, rotation: FACING_BACK}})
        physics.onImpact(e => car.handleImpact(e))
        let stepReported = 0
        car.addEventListener('impact', e => { stepReported += e.impulse })
        physics.step()
        car.body.setLinvel({x: 0, y: 0, z: -kmh(50)}, true)
        // the step that took most of the speed (the stop at the block): its momentum change and what was reported in it
        let stop = {dv: 0, reported: 0}
        for (let i = 0; i < Math.round(0.3 / physics.dt); i++) {
            const before = car.body.linvel().z
            stepReported = 0
            physics.step()
            const dv = car.body.linvel().z - before
            if (dv > stop.dv) stop = {dv, reported: stepReported}
        }
        const dp = car.body.mass() * stop.dv
        expect(stop.dv).toBeGreaterThan(0.5 * kmh(50))
        // the floor's friction in that step is a few % of it (1 g over 8 ms: 0.08 m/s against ~10)
        expect(stop.reported).toBeGreaterThan(0.95 * dp)
        car.dispose()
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
        const hooks = physics.beforeStep.length, after = physics.afterStep.length, filters = physics.contactFilters.length, body = car.body
        car.dispose()
        expect(physics.beforeStep.length).toBe(hooks - 1)
        expect(physics.afterStep.length).toBe(after - 1)
        expect(physics.contactFilters.length).toBe(filters - 1)
        expect(body.isValid()).toBe(false)
        physics.free()
    })

    test('dispose in a crush after the caller removed the body with its hull (the game\'s order) does not touch the removed colliders', () => {
        const physics = world()
        let nose = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) nose = Math.max(nose, lattice.restPos[3 * i + 2])
        physics.addFixedBox({x: 3, y: 1.5, z: 0.5}, {x: 0, y: 1.5, z: nose + 0.51})
        const body = physics.createBody({position: {x: 0, y: ON_FLOOR, z: 0}, ccd: true})
        const car = new RapierDamageBody(physics, {lattice, body})
        physics.onImpact(e => car.handleImpact(e))
        physics.step()
        car.body.setLinvel({x: 0, y: 0, z: kmh(50)}, true)
        for (let i = 0; i < 4; i++) physics.step()
        expect(car.crushing).toBe(true)
        // the caller removes its body, and with it the hull's colliders, then disposes the damage body
        physics.removeBody(body)
        expect(() => car.dispose()).not.toThrow()
        expect(physics.contactFilters.length).toBe(0)
        // the world steps on
        expect(() => { for (let i = 0; i < 10; i++) physics.step() }).not.toThrow()
        physics.free()
    })

    test('body options given for a position keep the adapter\'s defaults (CCD on, angular damping 0.05)', () => {
        const physics = world()
        const car = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 0, y: 2, z: 0}}})
        expect(car.body.isCcdEnabled()).toBe(true)
        expect(car.body.angularDamping()).toBeCloseTo(0.05, 6)
        expect(car.body.translation().y).toBeCloseTo(2, 6)
        // and they can still be turned off
        const car2 = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 5, y: 2, z: 0}, ccd: false}})
        expect(car2.body.isCcdEnabled()).toBe(false)
        car.dispose(); car2.dispose()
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

/**
 * The stand-in at `speed` (km/h) into a wall, a pole, or a pole 0.5 m off its centre line (+x, its left), its nose 1 cm
 * from the obstacle's face at z = 4, for `steps`: per step the body's speed (along z), its yaw (deg), and the gap from
 * the nose to the obstacle (from the lattice's outer nodes in the world; negative inside it).
 */
function crash(kind: 'wall' | 'pole' | 'offpole', speed: number, steps = 240) {
    const physics = world()
    const face = 4, r = 0.15, px = kind === 'offpole' ? 0.5 : 0
    if (kind === 'wall') physics.addFixedBox({x: 3, y: 1.5, z: 0.5}, {x: 0, y: 1.5, z: face + 0.5})
    else physics.addCollider(RAPIER.ColliderDesc.cylinder(1.5, r).setTranslation(px, 1.5, face + r), {}, null)
    const car = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, angularDamping: 0.05, position: {x: 0, y: ON_FLOOR, z: face - 2.11}}})
    physics.onImpact(e => car.handleImpact(e))
    // a step at rest first: Rapier's scene queries (the crush's contact search) see a new collider once a step has put
    // it in the broad phase
    physics.step()
    car.body.setLinvel({x: 0, y: 0, z: kmh(speed)}, true)
    const gap = () => {
        const t = car.body.translation(), q = car.body.rotation(), p = car.damage.positions
        let g = Infinity
        for (let k = 0; k < lattice.numOuter; k++) {
            const w = new Vector3(p[3 * k], p[3 * k + 1], p[3 * k + 2]).applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w)).add(new Vector3(t.x, t.y, t.z))
            if (w.y < 0 || w.y > 3) continue
            g = Math.min(g, kind === 'wall' ? face - w.z : Math.hypot(w.x - px, w.z - face - r) - r)
        }
        return g
    }
    const v: number[] = [], yaw: number[] = [], gaps: number[] = []
    let crushing = 0
    for (let i = 0; i < steps; i++) {
        physics.step()
        const q = car.body.rotation()
        v.push(car.body.linvel().z); yaw.push(2 * Math.atan2(q.y, q.w) * 180 / Math.PI); gaps.push(gap())
        if (car.crushing) crushing++
    }
    return {physics, car, v, yaw, gaps, crushing}
}

describe('RapierDamageEngine', () => {
    test('a body\'s inverse inertia stays its own after another body\'s is read (rapier.js gives its scratch buffer)', () => {
        // the crush's reaction on a moving obstacle reads the car's and the obstacle's in turn (DamageCrush._applyReaction)
        const physics = world()
        const {body: a} = physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {position: {x: 0, y: 2, z: 0}}, {mass: 10})
        const {body: b} = physics.addBox({x: 2, y: 0.5, z: 0.5}, {position: {x: 6, y: 2, z: 0}}, {mass: 1000})
        const engine = new RapierDamageEngine(physics)
        const ia = engine.invInertia(a), ofA = [ia.m11, ia.m22, ia.m33]
        const ib = engine.invInertia(b)
        expect([ia.m11, ia.m22, ia.m33]).toEqual(ofA)
        expect(ib.m11).not.toBe(ia.m11)
        physics.free()
    })
})

describe('the crush (the body moves on through its crush)', () => {
    test('a 50 km/h wall: the speed falls over many steps, not in one, through about half a metre of crush', () => {
        const {physics, car, v, crushing} = crash('wall', 50)
        const v0 = kmh(50), stop = v.findIndex(x => x <= 0)
        // the old coupling stopped the body in one step (13.2 -> -0.8 m/s, about 170 g)
        const drops = v.slice(0, stop + 1).map((x, i) => (i ? v[i - 1] : v0) - x)
        expect(stop).toBeGreaterThanOrEqual(6)
        expect(Math.max(...drops)).toBeLessThan(0.4 * v0)
        expect(crushing).toBeGreaterThanOrEqual(6)
        // the body travelled into its crush: 0.3-0.6 m (the barrier tests' 0.4-0.6 m for a 50 km/h car)
        expect(car.body.translation().z - (4 - 2.11)).toBeGreaterThan(0.3)
        expect(car.body.translation().z - (4 - 2.11)).toBeLessThan(0.6)
        expect(car.readouts().frontCrush).toBeGreaterThan(0.25)
        physics.free()
    })

    test('at the end the dented nose touches the wall and the pole (gap under 1 cm), after a small rebound', () => {
        for (const kind of ['wall', 'pole'] as const) {
            const {physics, car, v, gaps} = crash(kind, 50, 360)
            expect(Math.abs(gaps[gaps.length - 1])).toBeLessThan(0.01)
            // the rebound: the lattice's elastic store is not given back (see RapierDamageBody._applyReaction)
            expect(-Math.min(...v)).toBeLessThan(0.5)
            expect(car.damage.asleep).toBe(true)
            physics.free()
        }
    })

    test('an off-centre pole turns the car', () => {
        const {physics, yaw, v} = crash('offpole', 30)
        // the pole on the car's left (+x) stops that corner: the car turns left (+yaw about y)
        expect(yaw[yaw.length - 1]).toBeGreaterThan(5)
        expect(v[v.length - 1]).toBeLessThan(kmh(30) / 2)
        const centred = crash('pole', 30)
        expect(Math.abs(centred.yaw[centred.yaw.length - 1])).toBeLessThan(2)
        physics.free(); centred.physics.free()
    })

    test('a glancing hit along a wall crushes the approach only: the crush ends, and the car slides on along the wall', () => {
        for (const speed of [30, 50]) {
            // no gravity and no ground: the stand-in has no wheels, and sliding on its hull the ground's friction would
            // slow it as much as the wall. A long wall along z, its face at x = 3; the car at 25 degrees to it (the
            // guard rail tests' angle), its nose turned towards it
            const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
            physics.addFixedBox({x: 0.5, y: 1, z: 40}, {x: 3.5, y: 1, z: 20}, undefined, {friction: 0.5})
            const a = 25 * Math.PI / 180, v0 = kmh(speed)
            const car = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 0, y: 0.5, z: 0}, rotation: {x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2)}}})
            physics.onImpact(e => car.handleImpact(e))
            physics.step()
            car.body.setLinvel({x: v0 * Math.sin(a), y: 0, z: v0 * Math.cos(a)}, true)
            // the first crush (the nose's corner; the tail swings in after it, a crush of its own): its first and last step
            let first = -1, last = -1, along = 0
            for (let i = 0; i < 300; i++) {
                physics.step()
                if (car.crushing && (first < 0 || last === i - 1)) { if (first < 0) first = i; last = i }
                if (i === 120) along = car.body.linvel().z
            }
            expect(first).toBeGreaterThan(0)
            // the crush takes the closing along the wall's normal (3.5 m/s at 30 km/h) and ends: its friction leans the
            // lattice's impulse towards the slide, and measured along that lean the car sliding on still read as
            // closing, so the crush never ended (crushing to the end of the run, 24 substeps a step, the hull's contact
            // with the wall off)
            expect(last - first).toBeLessThan(30)
            // it slides on: friction can take at most its share of the normal impulse from the speed along the wall
            // (0.5 x 3.5 m/s at 30 km/h), so it keeps well over half of its speed
            expect(along).toBeGreaterThan(0.5 * v0)
            expect(car.numCrushes).toBe(0)
            expect(car.damage.asleep).toBe(true)
            expect(car.readouts().dent).toBeGreaterThan(0.02)
            physics.free()
        }
    })

    test('impactSpeedChange is a change of the body\'s speed: with a ballast doubling the body\'s mass, the impact threshold doubles', () => {
        const physics = world()
        const threshold = (d: RapierDamageBody) => (d as unknown as {_impacts: {_s: {impactThreshold: number}}})._impacts._s.impactThreshold
        const plain = new RapierDamageBody(physics, {lattice, mass: 1200, bodyOptions: {position: {x: -10, y: ON_FLOOR, z: 0}}})
        let ballast: RAPIER.Collider | null = null
        const heavy = new RapierDamageBody(physics, {lattice, mass: 1200, bodyOptions: {position: {x: 10, y: ON_FLOOR, z: 0}},
            onHull: d => { ballast ??= physics.world.createCollider(RAPIER.ColliderDesc.cuboid(0.3, 0.1, 0.3).setMass(1200).setSensor(true), d.body); d.body.recomputeMassPropertiesFromColliders() }})
        expect(plain.body.mass()).toBeCloseTo(1200, 0)
        expect(heavy.body.mass()).toBeCloseTo(2400, 0)
        expect(threshold(plain)).toBeCloseTo(200, 1)
        expect(threshold(heavy)).toBeCloseTo(400, 1)
        physics.free()
    })

    test('contacts: each crush holds one pair of current colliders (the other car\'s cell, a hull rebuilt on either side re-held), with the hit first; all released at the end', () => {
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        // the pairs held now (by collider handles, cell first), and every call
        const held = new Map<string, number>(), calls: string[] = []
        const key = (a: RAPIER.Collider, b: RAPIER.Collider) => a.handle + '/' + b.handle
        const contacts = (side: string) => ({
            hold: (cell: RAPIER.Collider, other: RAPIER.Collider, hit?: {speed: number}) => {
                held.set(key(cell, other), (held.get(key(cell, other)) ?? 0) + 1)
                calls.push(side + ' hold' + (hit ? ' hit ' + hit.speed.toFixed(1) : ''))
            },
            release: (cell: RAPIER.Collider, other: RAPIER.Collider) => {
                const n = held.get(key(cell, other)) ?? 0
                expect(n).toBeGreaterThan(0)
                if (n > 1) held.set(key(cell, other), n - 1); else held.delete(key(cell, other))
                calls.push(side + ' release')
            },
        })
        const a = new RapierDamageBody(physics, {lattice, contacts: contacts('a'), bodyOptions: {ccd: true, position: {x: 0, y: 0, z: 3}, rotation: FACING_BACK}})
        const b = new RapierDamageBody(physics, {lattice, contacts: contacts('b'), bodyOptions: {ccd: true, position: {x: 0, y: 0, z: -3}}})
        const roster = new DamageRoster()
        roster.add(a); roster.add(b)
        physics.onImpact(e => roster.handleImpact(e))
        physics.step()
        a.body.setLinvel({x: 0, y: 0, z: -kmh(50)}, true)
        b.body.setLinvel({x: 0, y: 0, z: kmh(50)}, true)
        let rebuilds = 0
        a.addHullListener(() => rebuilds++)
        b.addHullListener(() => rebuilds++)
        const handles = (d: RapierDamageBody) => new Set(d.colliders.map(c => c.handle))
        // before each step, after the bodies' searches (which report): every pair held is a's cell and b's, or b's and a's
        let stale = 0, checked = 0
        physics.beforeStep.push(() => {
            const ha = handles(a), hb = handles(b)
            for (const k of held.keys()) {
                const [c, o] = k.split('/').map(Number)
                checked++
                if (!(ha.has(c) && hb.has(o) || hb.has(c) && ha.has(o))) stale++
            }
        })
        for (let i = 0; i < 240; i++) physics.step()
        expect(checked).toBeGreaterThan(0)
        expect(stale).toBe(0)
        expect(rebuilds).toBeGreaterThan(0)
        // each side's first hold carried the hit at about the closing speed (100 km/h), and only the first
        for (const side of ['a', 'b']) {
            const holds = calls.filter(c => c.startsWith(side + ' hold'))
            expect(holds[0]).toMatch(/hit/)
            expect(Number(holds[0].split(' ').pop())).toBeGreaterThan(kmh(80))
            expect(holds.slice(1).every(c => !c.includes('hit'))).toBe(true)
        }
        // re-held after the rebuilds (more holds than the two starts)
        expect(calls.filter(c => c.includes('hold')).length).toBeGreaterThan(2)
        a.dispose()
        b.dispose()
        expect(held.size).toBe(0)
        physics.free()
    })

    test('two damage bodies head-on: both crush, and their momentum is conserved (within 1 %)', () => {
        // no gravity and no ground: nothing outside the two bodies acts on them (on the ground, Rapier's contact with the
        // stand-in's sliding hull jolted it along the line now and then)
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        const a = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, position: {x: 0, y: 0, z: 3}, rotation: FACING_BACK}})
        const b = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, position: {x: 0, y: 0, z: -3}}})
        const roster = new DamageRoster()
        roster.add(a); roster.add(b)
        physics.onImpact(e => roster.handleImpact(e))
        physics.step()
        // 50 km/h and 30 km/h: the momentum is not zero
        a.body.setLinvel({x: 0, y: 0, z: -kmh(50)}, true)
        b.body.setLinvel({x: 0, y: 0, z: kmh(30)}, true)
        const momentum = () => a.body.mass() * a.body.linvel().z + b.body.mass() * b.body.linvel().z
        const p0 = momentum(), scale = a.body.mass() * kmh(50)
        // the bodies' linear damping (0.05 /s) is the one other thing that changes their momentum: taken out
        const damped = (t: number) => p0 * Math.exp(-0.05 * t)
        let worst = 0, crushed = 0
        for (let i = 0; i < 120; i++) {
            physics.step()
            if (a.crushing && b.crushing) crushed++
            worst = Math.max(worst, Math.abs(momentum() - damped((i + 1) * physics.dt)))
        }
        expect(crushed).toBeGreaterThan(3)
        expect(worst).toBeLessThan(0.01 * scale)
        expect(a.readouts().frontCrush).toBeGreaterThan(0.05)
        expect(b.readouts().frontCrush).toBeGreaterThan(0.05)
        // they move on together, the way the faster one was going
        expect(a.body.linvel().z).toBeLessThan(0)
        expect(Math.abs(a.body.linvel().z - b.body.linvel().z)).toBeLessThan(0.5)
        physics.free()
    })

    test.each(['reset', 'restore'] as const)('a damage body %s mid-crush with another: the other ends its side too (no stale pair for the repaired car)', how => {
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        const a = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, position: {x: 0, y: 0, z: 3}, rotation: FACING_BACK}})
        const b = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, position: {x: 0, y: 0, z: -3}}})
        const roster = new DamageRoster()
        roster.add(a); roster.add(b)
        physics.onImpact(e => roster.handleImpact(e))
        const fresh = a.snapshot()
        physics.step()
        a.body.setLinvel({x: 0, y: 0, z: -kmh(50)}, true)
        b.body.setLinvel({x: 0, y: 0, z: kmh(50)}, true)
        while (!(a.crushing && b.crushing) && physics.steps < 120) physics.step()
        for (let i = 0; i < 3; i++) physics.step()
        expect(a.crushing && b.crushing).toBe(true)
        const crushes = (d: RapierDamageBody) => (d as unknown as {_crush: {_crushes: {car: unknown}[]}})._crush._crushes
        const crushOf = (d: RapierDamageBody) => (d as unknown as {_crush: unknown})._crush
        if (how === 'reset') a.reset(); else a.restore(fresh)
        expect(crushes(a)).toEqual([])
        expect(crushes(b).filter(c => c.car === crushOf(a))).toEqual([])
        physics.free()
    })

    test('a damage body disposed mid-crush on a body that stays (a rebuilt adapter): the other ends its side, and a new damage body on that body starts a new pair', () => {
        // the plugin rebuilds a car on a PhysicsBodyComponent's body this way (a new damage body, the rigid body kept). No
        // gravity and no ground, as the momentum test
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        const released: string[] = [], held: string[] = []
        const contacts = {hold: (c: RAPIER.Collider, o: RAPIER.Collider) => { held.push(c.handle + '/' + o.handle) }, release: (c: RAPIER.Collider, o: RAPIER.Collider) => { released.push(c.handle + '/' + o.handle) }}
        const body = physics.createBody({ccd: true, position: {x: 0, y: 0, z: 3}, rotation: FACING_BACK})
        const a = new RapierDamageBody(physics, {lattice, body})
        const b = new RapierDamageBody(physics, {lattice, contacts, bodyOptions: {ccd: true, position: {x: 0, y: 0, z: -3}}})
        const roster = new DamageRoster()
        roster.add(a); roster.add(b)
        physics.onImpact(e => roster.handleImpact(e))
        const ends: string[] = []
        b.addEventListener('crushEnd', e => ends.push(e.reason))
        physics.step()
        a.body.setLinvel({x: 0, y: 0, z: -kmh(50)}, true)
        b.body.setLinvel({x: 0, y: 0, z: kmh(50)}, true)
        while (!(a.crushing && b.crushing) && physics.steps < 120) physics.step()
        for (let i = 0; i < 3; i++) physics.step()
        expect(a.crushing && b.crushing).toBe(true)
        interface Pair {sides: unknown[]}
        const crushes = (d: RapierDamageBody) => (d as unknown as {_crush: {_crushes: {car: unknown, pair?: Pair}[]}})._crush._crushes
        const crushOf = (d: RapierDamageBody) => (d as unknown as {_crush: unknown})._crush
        roster.remove(a)
        a.dispose()
        // the other's side of the contact ended with it (its crushEnd, its contact released)
        expect(crushes(b).filter(c => c.car === crushOf(a))).toEqual([])
        expect(ends).toContain('removed')
        expect(released.length).toBe(held.length)
        // a new damage body on the same rigid body, still moving into b
        const a2 = new RapierDamageBody(physics, {lattice, body})
        roster.add(a2)
        let pairs = 0
        for (let i = 0; i < 30; i++) {
            physics.step()
            expect(crushes(b).filter(c => c.car === crushOf(a))).toEqual([])
            for (const c of [...crushes(b), ...crushes(a2)]) {
                if (!c.pair) continue
                pairs++
                expect(new Set(c.pair.sides)).toEqual(new Set([crushOf(b), crushOf(a2)]))
            }
        }
        expect(pairs).toBeGreaterThan(0)
        physics.free()
    })

    test('a car that ends a step a fraction of a millimetre short of a wall crushes into it in the next', () => {
        // no gravity and no ground: nothing slows the car, so where it ends each step is known
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        const car = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 0, y: 0, z: 0}, linearDamping: 0}})
        physics.onImpact(e => car.handleImpact(e))
        let nose = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) nose = Math.max(nose, lattice.restPos[3 * i + 2])
        // 50 km/h; the wall's face two steps' travel and 0.5 mm ahead of the nose: the second step ends 0.5 mm short of it
        // (as a body's CCD stops one a millimetre off), and the next step hits it
        const v = kmh(50), step = v * physics.dt
        physics.addFixedBox({x: 3, y: 1.5, z: 0.5}, {x: 0, y: 0.7, z: nose + 2 * step + 0.0005 + 0.5})
        physics.step()
        car.body.setLinvel({x: 0, y: 0, z: v}, true)
        let crushed = false
        for (let i = 0; i < 60; i++) { physics.step(); crushed ||= car.crushing }
        // the cast to contact missed it in the second step (0.5 mm beyond the step's travel) and found it touching in the
        // third, with no normal it trusts: a rigid stop, no dent
        expect(crushed).toBe(true)
        expect(car.readouts().frontCrush).toBeGreaterThan(0.1)
        physics.free()
    })

    test('landing on its floor at 4 m/s is no crush and no dent (the rigid contact takes it), landing on its roof crushes', () => {
        let top = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) top = Math.max(top, lattice.restPos[3 * i + 1])
        const drop = (roof: boolean) => {
            const physics = world()
            // 10 cm above the ground, coming down at 4 m/s (a drop of 0.8 m): on its floor, or turned over onto its roof
            const car = new RapierDamageBody(physics, {lattice, bodyOptions: roof
                ? {position: {x: 0, y: top + 0.1, z: 0}, rotation: {x: 0, y: 0, z: 1, w: 0}, linearVelocity: {x: 0, y: -4, z: 0}}
                : {position: {x: 0, y: ON_FLOOR + 0.1, z: 0}, linearVelocity: {x: 0, y: -4, z: 0}}})
            physics.onImpact(e => car.handleImpact(e))
            let crushes = 0
            for (let i = 0; i < 120; i++) { physics.step(); crushes = Math.max(crushes, car.numCrushes) }
            const out = {crushes, dent: car.readouts().dent}
            physics.free()
            return out
        }
        // the floor: it crushed against the ground like a wall (a jump's landing dented the floor 8-10 cm and lost the car
        // most of its speed in the wreck-arena game)
        const floor = drop(false), roof = drop(true)
        expect(floor.crushes).toBe(0)
        expect(floor.dent).toBe(0)
        expect(roof.crushes).toBeGreaterThan(0)
        expect(roof.dent).toBeGreaterThan(0.05)
    })

    test('a car sliding on its roof over a triangle-mesh ground stays on it (the crush\'s slab follows the contact)', () => {
        let top = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) top = Math.max(top, lattice.restPos[3 * i + 1])
        for (const vz of [5, 10]) {
            const physics = new RapierPhysics(RAPIER)
            // a triangle mesh (no closed form: the crush presses a slab 3 m across, placed at the contact), the car upside
            // down 10 cm above it, coming down at 4 m/s and sliding along it
            physics.addCollider(RAPIER.ColliderDesc.trimesh(new Float32Array([-100, 0, -100, 100, 0, -100, 100, 0, 100, -100, 0, 100]), new Uint32Array([0, 2, 1, 0, 3, 2])), {friction: 0.5}, null)
            const car = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 0, y: top + 0.1, z: 0}, rotation: {x: 0, y: 0, z: 1, w: 0}, linearVelocity: {x: 0, y: -4, z: vz}}})
            physics.onImpact(e => car.handleImpact(e))
            let deepest = 0, ke = 0
            for (let i = 0; i < 180; i++) {
                physics.step()
                // how deep the hull is in the ground (its top at y = 0): its lowest point, not a cell's closest points with
                // the ground (contactCollider), which against this 200 m triangle now and then read a cell resting on it
                // 1 to 7 m deep (GJK against a large shape gives no reliable depth)
                for (const c of car.colliders) deepest = Math.min(deepest, lowestPoint(c))
                ke = Math.max(ke, car.damage.kineticEnergy)
            }
            // the slab stayed where the crush started: the car slid off it, the hull cells kept off the ground sank into
            // it with nothing pressing the lattice (2.3 m at 5 m/s), and a slab met again deep in the nodes threw them out
            // (the lattice's kinetic energy 7.6e5 J at 10 m/s): within the crush's depth, and no blow-up
            expect(deepest).toBeGreaterThan(-(car.damage.maxDisplacement + 0.1))
            expect(ke).toBeLessThan(1e5)
            physics.free()
        }
    })

    test('a light piece held by load-limited joints (heldBy) is a rigid contact: its joints\' load dents the car, less than a wall, uncapped', () => {
        const crushInto = (kind: 'wall' | 'held' | 'loose joint') => {
            // no gravity and no ground. A 10 kg slab (a guard rail piece) 1 cm ahead of the nose, held to the world by a
            // load-limited joint along the hit (giving way at 100 kN); or a wall there. 'loose joint': the same piece not
            // told as held (the light-object cap)
            const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
            let nose = -Infinity
            for (let i = 0; i < lattice.numNodes; i++) nose = Math.max(nose, lattice.restPos[3 * i + 2])
            const car = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 0, y: 0, z: 0}, linearDamping: 0}})
            const at = {x: 0, y: 0.7, z: nose + 0.01 + 0.1}
            if (kind !== 'wall') {
                const piece = heldPiece(physics, {x: 1.5, y: 0.3, z: 0.1}, at, 'z', 1e6, 1e5)
                if (kind === 'held') car.heldBy = c => c.parent()?.handle === piece.handle ? 1 : null
            } else physics.addFixedBox({x: 1.5, y: 0.3, z: 0.1}, at)
            physics.onImpact(e => car.handleImpact(e))
            physics.step()
            car.body.setLinvel({x: 0, y: 0, z: kmh(30)}, true)
            for (let i = 0; i < 120; i++) physics.step()
            const out = {crush: car.readouts().frontCrush, vz: car.body.linvel().z}
            physics.free()
            return out
        }
        const wall = crushInto('wall'), held = crushInto('held'), loose = crushInto('loose joint')
        expect(wall.crush).toBeGreaterThan(0.05)
        // its joints give way at their limit: less than a wall (the dent grows with the limit: 0.4, 1.9, 13 and 23 cm at
        // 20, 50, 100 and 200 kN against the wall's 20); the load they pass on dents it, its steps' shares added up
        // (spread: each under the deadband), more than the piece's own momentum would (the light-object cap)
        expect(held.crush).toBeLessThan(wall.crush)
        expect(held.crush).toBeGreaterThan(0.02)
        expect(held.crush).toBeGreaterThan(loose.crush + 0.01)
        // and it is not thrown back: on an unlimited fixed joint, Rapier's solver threw the car (its hull a compound of
        // cells) back at 2x its speed
        expect(held.vz).toBeGreaterThan(-0.3 * kmh(30))
    })

    test.each([false, true])('a car glancing off a guard rail piece held by joints at 25 deg is turned along it, as off a wall (wall: %s)', wallInstead => {
        // no gravity and no ground. A 10 kg slab 8 m long along z (its face at x = -0.1), held to the world by a joint that
        // gives sideways as a guard rail's bolts and hinges do (a spring of 200 kN/m capped at 30 kN: wreck-arena's rails
        // are such joints); or a wall there. The car at 30 km/h, 25 deg off the slab's line, its nearest corner 5 cm from
        // the face
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        const half = {x: 0.1, y: 0.3, z: 4}, at = {x: 0, y: 0.7, z: 0}
        const car = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 0, y: 0, z: 0}, linearDamping: 0, angularDamping: 0}})
        if (wallInstead) physics.addFixedBox(half, at)
        else {
            const piece = heldPiece(physics, half, at, 'x', 2e5, 3e4)
            car.heldBy = c => c.parent()?.handle === piece.handle ? 1 : null
            // its posts behind it every 2 m (fixed: a wall in all but name), 20 cm back from its back face
            for (const z of [-4, -2, 0, 2, 4]) physics.addFixedBox({x: 0.08, y: 0.4, z: 0.08}, {x: half.x + 0.2 + 0.08, y: 0.5, z})
        }
        const a = 25 * Math.PI / 180, c = Math.cos(a), s = Math.sin(a)
        let reach = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) reach = Math.max(reach, lattice.restPos[3 * i] * c + lattice.restPos[3 * i + 2] * s)
        car.body.setTranslation({x: -half.x - 0.05 - reach, y: 0.7 - 0.6, z: -2}, true)
        car.body.setRotation({x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2)}, true)
        physics.onImpact(e => car.handleImpact(e))
        physics.step()
        const v = kmh(30)
        car.body.setLinvel({x: s * v, y: 0, z: c * v}, true)
        for (let i = 0; i < 180; i++) physics.step()
        const lv = car.body.linvel(), speed = Math.hypot(lv.x, lv.z)
        // turned along the face: most of its speed kept, moving along z (off the yielding piece up to 20 deg away from it,
        // as real cars leave guard rails: TTI's 15), not into it. (The rail run whose crush failed so, a chain of pieces
        // on hinges and bolts, is wreck-arena's: its rails test, the Golf at 25 deg, stopped at 0-3 % of its speed.)
        expect(speed).toBeGreaterThan(0.5 * v)
        expect(Math.abs(Math.atan2(lv.x, lv.z)) * 180 / Math.PI).toBeLessThan(20)
        physics.free()
    })

    test('a light prop is knocked away by the hull\'s rigid contact and dents little, with no crush', () => {
        const physics = world()
        // a 20 kg crate in the path of a 30 km/h car
        const {body: crate} = physics.addBox({x: 0.3, y: 0.3, z: 0.3}, {position: {x: 0, y: 0.3, z: 4.3}}, {mass: 20, friction: 0.4})
        const car = new RapierDamageBody(physics, {lattice, bodyOptions: {ccd: true, angularDamping: 0.05, position: {x: 0, y: ON_FLOOR, z: 4 - 2.11}}})
        physics.onImpact(e => car.handleImpact(e))
        let impacts = 0, crushes = 0
        car.addEventListener('impact', () => { impacts++ })
        physics.step()
        car.body.setLinvel({x: 0, y: 0, z: kmh(30)}, true)
        for (let i = 0; i < 10; i++) { physics.step(); crushes = Math.max(crushes, car.numCrushes) }
        // it bounced off ahead of the car, which lost little speed (the car slides on its hull: 0.04 m/s a step to the
        // ground's friction besides)
        expect(crate.linvel().z).toBeGreaterThan(car.body.linvel().z)
        expect(car.body.linvel().z).toBeGreaterThan(kmh(30) - 1)
        for (let i = 0; i < 110; i++) { physics.step(); crushes = Math.max(crushes, car.numCrushes) }
        expect(crushes).toBe(0)
        expect(impacts).toBeGreaterThan(0)
        expect(car.readouts().dent).toBeLessThan(0.05)
        physics.free()
    })

    test('a car set moving just before the step that hits a light prop closes at that speed', () => {
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        const car = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 0, y: 0, z: 0}, linearDamping: 0}})
        physics.onImpact(e => car.handleImpact(e))
        let closing = 0
        car.addEventListener('impact', e => { closing = Math.max(closing, e.closing) })
        let nose = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) nose = Math.max(nose, lattice.restPos[3 * i + 2])
        // a 100 kg block 1 cm ahead of the nose, at the hull's mid height; the car at rest for a step, then set to
        // 30 km/h: the hit is in the next step
        physics.addBox({x: 0.3, y: 0.3, z: 0.3}, {position: {x: 0, y: 0.7, z: nose + 0.31}, linearDamping: 0}, {mass: 100, friction: 0.4})
        physics.step()
        car.body.setLinvel({x: 0, y: 0, z: kmh(30)}, true)
        physics.step()
        expect(closing).toBeGreaterThan(kmh(30) - 1)
        physics.free()
    })

    test('a light prop spinning in place closes at its contact point\'s speed (its spin counts), and the hit is reported at a real point', () => {
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        const car = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 0, y: 0, z: 0}, linearDamping: 0}})
        physics.onImpact(e => car.handleImpact(e))
        let closing = 0, finite = true
        car.addEventListener('impact', e => { closing = Math.max(closing, e.closing); finite &&= [e.point.x, e.point.y, e.point.z].every(Number.isFinite) })
        let side = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) side = Math.max(side, lattice.restPos[3 * i])
        // a 300 kg bar 3 m long (under heavyShare: a prop), its centre at rest 1.4 m out from the car's side (+x), lying
        // along z and turning about y at 8 rad/s: its end sweeps round at 12 m/s and meets the side
        const {body: bar} = physics.addBox({x: 1.5, y: 0.05, z: 0.05}, {position: {x: side + 1.4, y: 0.6, z: 0}, rotation: {x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2},
            angularVelocity: {x: 0, y: 8, z: 0}, angularDamping: 0, linearDamping: 0, ccd: true}, {mass: 300, friction: 0.4})
        for (let i = 0; i < 60; i++) physics.step()
        // its end struck the side and it turns slower
        expect(bar.angvel().y).toBeLessThan(6)
        expect(finite).toBe(true)
        // the end reaches the side (1.4 m from the bar's centre) with the bar 21 degrees short of square to it: its 12 m/s
        // goes into the side at 12 sin 21 = 4.3 m/s (the old closing speed, from the bodies' linear velocities: 0)
        expect(closing).toBeGreaterThan(3.5)
        expect(closing).toBeLessThan(5.5)
        physics.free()
    })

    test('a long light plank into the side: its small shares on several cells add up before the reporting threshold', () => {
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        // the reporting threshold (250 N s on 1200 kg) between one cell's share (about 200 N s: the plank meets two cells'
        // bulges) and their sum (about 400; at the default 200, a share of 207 or 197 decided the test by how the two split
        // it)
        const car = new RapierDamageBody(physics, {lattice, impactSpeedChange: 250 / 1200, bodyOptions: {position: {x: 0, y: 0, z: 0}, linearDamping: 0}})
        const events: number[] = [], eventSteps: number[] = []
        physics.onImpact(e => {
            if (car.isHullCollider(e.collider1.handle) || car.isHullCollider(e.collider2.handle)) { events.push(e.impulse); eventSteps.push(physics.steps) }
            car.handleImpact(e)
        })
        let reported = 0
        car.addEventListener('impact', e => { reported = Math.max(reported, e.impulse) })
        let side = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) side = Math.max(side, lattice.restPos[3 * i])
        // a 100 kg plank 4 m long and 0.5 m tall, flat against the side (+x) and coming in at 4 m/s: it meets the side's
        // cells along the car at once
        physics.addBox({x: 0.03, y: 0.25, z: 2}, {position: {x: side + 0.1, y: 0.75, z: 0}, linearVelocity: {x: -4, y: 0, z: 0}, linearDamping: 0, angularDamping: 0}, {mass: 100, friction: 0.4})
        for (let i = 0; i < 60; i++) physics.step()
        // every share under the threshold, their sum over it: reported, and fed to the lattice as one hit, of the shares of
        // several cells in that step
        expect(Math.max(...events)).toBeLessThan(250)
        expect(reported).toBeGreaterThan(250)
        const hits = car.fed.filter(f => f.impulse > 250)
        expect(hits.length).toBe(1)
        expect(eventSteps.filter(s => s === hits[0].step).length).toBeGreaterThan(1)
        expect(hits[0].points).toBeGreaterThan(2)
        physics.free()
    })

    test('a plank of two colliders (one body) into the side: its colliders\' shares add up as one obstacle\'s', () => {
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        const car = new RapierDamageBody(physics, {lattice, impactSpeedChange: 250 / 1200, bodyOptions: {position: {x: 0, y: 0, z: 0}, linearDamping: 0}})
        const colliders = new Set<number>()
        let eventMax = 0
        physics.onImpact(e => {
            const mine = car.isHullCollider(e.collider1.handle) ? 1 : car.isHullCollider(e.collider2.handle) ? 2 : 0
            if (mine) { colliders.add((mine === 1 ? e.collider2 : e.collider1).handle); eventMax = Math.max(eventMax, e.impulse) }
            car.handleImpact(e)
        })
        let reported = 0
        car.addEventListener('impact', e => { reported = Math.max(reported, e.impulse) })
        let side = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) side = Math.max(side, lattice.restPos[3 * i])
        // the plank of the test above (100 kg, 4 m long, flat against the side, at 4 m/s) as one body of two 2 m halves
        const R = physics.R
        const plank = physics.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(side + 0.1, 0.75, 0).setLinvel(-4, 0, 0))
        for (const z of [-1, 1]) physics.world.createCollider(R.ColliderDesc.cuboid(0.03, 0.25, 1).setTranslation(0, 0, z).setMass(50).setFriction(0.4), plank)
        for (let i = 0; i < 60; i++) physics.step()
        // both halves touched the hull, each share under the threshold
        expect(colliders.size).toBe(2)
        expect(eventMax).toBeLessThan(250)
        // their sum is one obstacle's hit: reported over the threshold and fed once in its step, with both halves' contacts
        expect(reported).toBeGreaterThan(250)
        const hits = car.fed.filter(f => f.impulse > 250)
        expect(hits.length).toBe(1)
        expect(car.fed.filter(f => f.step === hits[0].step).length).toBe(1)
        physics.free()
    })

    test('a car launched just before the step that starts its crash keeps that speed as its speed before the impact', () => {
        const physics = world()
        let nose = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) nose = Math.max(nose, lattice.restPos[3 * i + 2])
        // the wall 1 cm ahead of the nose (+z), the car at rest for a step, then set to 50 km/h: it hits in that step
        physics.addFixedBox({x: 3, y: 1.5, z: 0.5}, {x: 0, y: 1.5, z: nose + 0.51})
        const car = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 0, y: ON_FLOOR, z: 0}}})
        physics.onImpact(e => car.handleImpact(e))
        physics.step()
        car.body.setLinvel({x: 0, y: 0, z: kmh(50)}, true)
        physics.step()
        expect(car.crushing).toBe(true)
        expect(car.preImpactVelocity.z).toBeCloseTo(kmh(50), 1)
        for (let i = 0; i < 30; i++) physics.step()
        // kept through the crash
        expect(car.preImpactVelocity.z).toBeCloseTo(kmh(50), 1)
        physics.free()
    })

    test('a position-driven kinematic body pushed into a parked car crushes it from the step it hits (its scheduled motion counts)', () => {
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        const car = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 0, y: 0, z: 0}, linearDamping: 0}})
        physics.onImpact(e => car.handleImpact(e))
        let nose = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) nose = Math.max(nose, lattice.restPos[3 * i + 2])
        // a kinematic ram 1 cm ahead of the nose (+z), driven by its next pose at 10 m/s towards the car (-z): Rapier
        // gives it that velocity only in the step
        const ram = physics.world.createRigidBody(physics.R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.7, nose + 0.51))
        physics.world.createCollider(physics.R.ColliderDesc.cuboid(1.5, 0.5, 0.5), ram)
        physics.step()
        let crushStep = -1
        for (let i = 0; i < 20; i++) {
            const t = ram.translation()
            ram.setNextKinematicTranslation({x: t.x, y: t.y, z: t.z - 10 * physics.dt})
            physics.step()
            if (crushStep < 0 && car.numCrushes > 0) crushStep = i
        }
        // the first step it moves, it reaches the car (1 cm at 8 cm a step): the crush starts then
        expect(crushStep).toBe(0)
        expect(car.readouts().dent).toBeGreaterThan(0.02)
        physics.free()
    })

    test('a light prop thrown at a car at rest dents it: its closing speed is its own speed before the hit', () => {
        // no gravity and no ground: only the block and the car (on the ground, the block's blow presses the car into it
        // faster than crushSpeed, a crush of the floor)
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        const car = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 0, y: 0, z: 0}, linearDamping: 0}})
        physics.onImpact(e => car.handleImpact(e))
        let closing = 0
        car.addEventListener('impact', e => { closing = Math.max(closing, e.closing) })
        // a 300 kg block (under heavyShare, 0.3 of the 1200 kg car: a prop, not a crush) coming down onto the roof at
        // 7.7 m/s (a 3 m fall). It touches several of the hull's cells, each a contact event with a share of its impulse
        // under the deadband (600 N s): they count together
        let top = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) top = Math.max(top, lattice.restPos[3 * i + 1])
        physics.addBox({x: 0.4, y: 0.2, z: 0.4}, {position: {x: 0, y: top + 0.3, z: 0}, linearVelocity: {x: 0, y: -7.7, z: 0}, linearDamping: 0}, {mass: 300, friction: 0.4})
        for (let i = 0; i < 240; i++) physics.step()
        expect(car.numCrushes).toBe(0)
        expect(closing).toBeGreaterThan(7)
        // one hit (the step's contacts with the block together), and it dents
        const hits = car.fed.filter(f => f.accepted > 0)
        expect(hits.length).toBe(1)
        expect(hits[0].points).toBeGreaterThan(4)
        expect(car.readouts().dent).toBeGreaterThan(0.005)
        physics.free()
    })
})

describe('RapierDamageBody events', () => {
    test('impacts are reported by the body\'s speed change: at rest on the ground none, at 1.2 t or 12 t; a 0.8 m/s bump into a wall one for both', () => {
        const run = (k: number, speed: number) => {
            const physics = world()
            physics.addFixedBox({x: 3, y: 1, z: 0.5}, {x: 0, y: 1, z: -2.11 - 0.5 - 0.01})
            const heavy = k === 1 ? lattice : buildShellLattice(standInBody({totalMass: 800 * k}).lattice)
            const car = new RapierDamageBody(physics, {lattice: heavy, mass: 1200 * k, bodyOptions: {position: {x: 0, y: ON_FLOOR, z: 0}, rotation: FACING_BACK}})
            physics.onImpact(e => car.handleImpact(e))
            // settled on its floor first (it starts 1.5 cm above it, on its beads' ridges)
            for (let i = 0; i < 60; i++) physics.step()
            let impacts = 0
            car.addEventListener('impact', () => { impacts++ })
            // resting: the ground's contact holds its weight, 98 N s a step at 1.2 t, 981 at 12 t
            for (let i = 0; i < 60; i++) physics.step()
            const resting = impacts
            car.body.setLinvel({x: 0, y: 0, z: -speed}, true)
            for (let i = 0; i < 30; i++) physics.step()
            const dent = car.readouts().dent
            physics.free()
            return {resting, bumped: impacts - resting, dent}
        }
        for (const k of [1, 10]) {
            const r = run(k, 0.8)
            // (with the old absolute 200 N s, the 12 t car at rest reported its weight as an impact every step)
            expect(r.resting, `${k}x at rest`).toBe(0)
            expect(r.bumped, `${k}x bumped`).toBeGreaterThan(0)
            // under the crush speed: the rigid contact, no dent
            expect(r.dent, `${k}x dent`).toBe(0)
        }
    })

    test('a 50 km/h wall crash: crushStart, crush impacts, crushEnd, then settled; repaired after reset; a throwing listener is isolated', () => {
        const physics = world()
        physics.addFixedBox({x: 3, y: 1, z: 0.5}, {x: 0, y: 1, z: -6})
        let nose = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) nose = Math.max(nose, lattice.restPos[3 * i + 2])
        const car = new RapierDamageBody(physics, {lattice,
            bodyOptions: {ccd: true, angularDamping: 0.05, position: {x: 0, y: ON_FLOOR, z: -5.5 + nose + 0.01}, rotation: FACING_BACK}})
        physics.onImpact(e => car.handleImpact(e))
        const log: string[] = []
        const kinds = new Set<string>()
        for (const t of ['crushStart', 'crushEnd', 'settled', 'repaired', 'partChanged'] as const) {
            car.addEventListener(t, (e: any) => log.push(e.type + (e.reason ? ':' + e.reason : '')))
        }
        car.addEventListener('impact', e => { kinds.add(e.kind); if (log.at(-1) !== 'impact') log.push('impact') })
        const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        car.addEventListener('crushStart', () => { throw new Error('bad listener') })
        physics.step()
        car.body.setLinvel({x: 0, y: 0, z: -kmh(50)}, true)
        for (let i = 0; i < 3 / physics.dt; i++) physics.step()
        expect(log[0]).toBe('crushStart')
        expect(log).toContain('impact')
        expect(kinds.has('crush')).toBe(true)
        const end = log.findIndex(e => e.startsWith('crushEnd'))
        expect(end).toBeGreaterThan(0)
        expect(['crushEnd:stopped', 'crushEnd:limit']).toContain(log[end])
        expect(log.at(-1)).toBe('settled')
        expect(err).toHaveBeenCalled()
        err.mockRestore()
        log.length = 0
        car.reset()
        expect(log).toEqual(['repaired'])
        physics.free()
    })

    test('a light box knocked away: a rigid impact, no crush', () => {
        const physics = world()
        const car = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 0, y: ON_FLOOR, z: 0}}})
        physics.onImpact(e => car.handleImpact(e))
        const kinds: string[] = []
        car.addEventListener('impact', e => kinds.push(e.kind))
        car.addEventListener('crushStart', () => kinds.push('crushStart'))
        physics.step()
        const box = physics.addBox({x: 0.2, y: 0.2, z: 0.2}, {position: {x: 0, y: 0.7, z: 4}, linearVelocity: {x: 0, y: 0, z: -15}, ccd: true}, {density: 300})
        expect(box).toBeTruthy()
        for (let i = 0; i < 60; i++) physics.step()
        expect(kinds).toContain('rigid')
        expect(kinds).not.toContain('crushStart')
        physics.free()
    })
})

describe('RapierDamageBody snapshot, restore and regional repair', () => {
    test('a crashed car\'s damage restored on a new damage body: the same lattice and hull', () => {
        const {physics, car} = wallCrash(50, 3)
        expect(car.damage.asleep).toBe(true)
        expect(car.readouts().frontCrush).toBeGreaterThan(0.1)
        const state = car.snapshot()
        const other = new RapierDamageBody(physics, {lattice, bodyOptions: {position: {x: 6, y: ON_FLOOR, z: 0}}})
        const v = other.version
        other.restore(state)
        expect(other.version).toBeGreaterThan(v)
        expect(other.readouts()).toEqual(car.readouts())
        expect(Array.from(other.damage.positions)).toEqual(Array.from(car.damage.positions))
        // the hull rebuilt from the restored shape: the same cells
        expect(other.colliders.length).toBe(car.colliders.length)
        const vol = (b: RapierDamageBody) => b.colliders.map(c => c.volume()).sort()
        expect(vol(other)).toEqual(vol(car))
        physics.free()
    })

    test('repairRegion on the nose: the crush gone, the hull rebuilt to the repaired shape', () => {
        const {physics, car} = wallCrash(50, 3)
        const crushed = car.readouts().frontCrush
        expect(crushed).toBeGreaterThan(0.1)
        const before = car.colliders.map(c => c.volume()).reduce((a, b) => a + b, 0)
        // the stand-in's nose in its own frame is +z
        let nose = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) nose = Math.max(nose, lattice.restPos[3 * i + 2])
        expect(car.repairRegion({x: 0, y: 0.6, z: nose}, 1.5)).toBeGreaterThan(0)
        expect(car.readouts().frontCrush).toBeLessThan(0.01)
        // the hull grew back (the crushed nose's cells were smaller)
        expect(car.colliders.map(c => c.volume()).reduce((a, b) => a + b, 0)).toBeGreaterThan(before * 1.02)
        physics.free()
    })
})

describe('RapierDamageParts', () => {
    /** A bumper on two mounts at the nose's corners. */
    const bumper: PartSpec = {id: 'bumper', mass: 8, box: {center: {x: 0, y: 0.45, z: 2.02}, half: {x: 0.75, y: 0.1, z: 0.08}},
        mounts: [{x: 0.65, y: 0.45, z: 2.0}, {x: -0.65, y: 0.45, z: 2.0}], unlatch: 0.03, detach: 0.08}

    test('a panel let go by a spinning car starts with the car\'s velocity at the panel\'s centre of mass', () => {
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        const car = new RapierDamageBody(physics, {lattice, parts: [bumper], bodyOptions: {position: {x: 0, y: 0, z: 0}}})
        physics.step()
        // spinning about y at 2 rad/s in place: the bumper, 2 m ahead of the centre, moves sideways at about 4 m/s
        car.body.setLinvel({x: 0, y: 0, z: 0}, true)
        car.body.setAngvel({x: 0, y: 2, z: 0}, true)
        const b = (car.parts as unknown as {_body(p: unknown): RAPIER.RigidBody})._body(car.parts.parts[0])
        const expected = car.body.velocityAtPoint(b.worldCom()), v = b.linvel()
        expect(Math.hypot(expected.x, expected.y, expected.z)).toBeGreaterThan(3.5)
        expect(Math.hypot(v.x - expected.x, v.y - expected.y, v.z - expected.z)).toBeLessThan(1e-4)
        physics.free()
    })

    test('a panel let go inside a sensor keeps its box; inside a solid box it gives up the face toward it', () => {
        const release = (sensor: boolean) => {
            const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
            const car = new RapierDamageBody(physics, {lattice, parts: [bumper], bodyOptions: {position: {x: 0, y: 0, z: 0}}})
            // a box over the bumper's front half: a checkpoint trigger, or a wall
            physics.world.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.5, 0.5).setTranslation(0, 0.45, 2.55).setSensor(sensor))
            physics.step()
            const b = (car.parts as unknown as {_body(p: unknown): RAPIER.RigidBody})._body(car.parts.parts[0])
            const half = b.collider(0).halfExtents()
            physics.free()
            return half.z
        }
        expect(release(true)).toBeCloseTo(bumper.box.half.z, 6)
        expect(release(false)).toBeLessThan(bumper.box.half.z - 0.01)
    })

    test('a hood unlatched by a 50 km/h wall crush comes loose when the crush ends, from its dented shape, and stays on its hinge', () => {
        // a hood on a hinge at the windscreen's foot whose latch lets go early and whose hinge holds (detach far off).
        // Let go mid-crush, it was a rigid box at its rest length on a hinge ahead of a nose still crushing: it hit the
        // wall at 12 m/s (223 kN through its hinge, torn off); after the crush at its rest length, it started 30 cm
        // inside the wall the nose rests on
        const hood: PartSpec = {id: 'hood', mass: 14, box: {center: {x: 0, y: 0.9, z: 1.45}, half: {x: 0.6, y: 0.03, z: 0.55}},
            hinge: {point: {x: 0, y: 0.95, z: 0.85}, axis: {x: 1, y: 0, z: 0}, open: {x: 0, y: 1, z: 0}, maxAngle: 1.1},
            latch: {x: 0, y: 0.85, z: 2.0}, unlatch: 0.02, detach: 5}
        const physics = world()
        physics.addFixedBox({x: 3, y: 1, z: 0.5}, {x: 0, y: 1, z: -6})
        // the nose 1 cm from the wall, at rest for a step, then 50 km/h (see wallCrash: not 3.4 m on its hull first)
        let nose = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) nose = Math.max(nose, lattice.restPos[3 * i + 2])
        const car = new RapierDamageBody(physics, {lattice, parts: [hood],
            bodyOptions: {ccd: true, angularDamping: 0.05, position: {x: 0, y: ON_FLOOR, z: -5.5 + nose + 0.01}, rotation: FACING_BACK}})
        physics.onImpact(e => car.handleImpact(e))
        physics.step()
        car.body.setLinvel({x: 0, y: 0, z: -kmh(50)}, true)
        const p = car.parts.parts[0]
        // whether a collider is more than 5 mm inside anything
        const inside = (c: RAPIER.Collider) => {
            let deep = false
            physics.world.contactPairsWith(c, o => physics.world.contactPair(c, o, m => { for (let k = 0; k < m.numContacts(); k++) if (m.contactDist(k) < -0.005) deep = true }))
            return deep
        }
        let looseMidCrush = false, startedInside = false, first = true
        for (let i = 0; i < 240; i++) {
            physics.step()
            if (p.state !== 'attached' && car.crushing) looseMidCrush = true
            if (p.body && first) { first = false; startedInside = inside(p.body.collider(0)) }
        }
        expect(looseMidCrush).toBe(false)
        expect(startedInside).toBe(false)
        expect(p.state).toBe('hinged')
        // the box took the dent: shorter than at rest
        expect(p.body!.collider(0).halfExtents().z).toBeLessThan(0.5)
        // the hinge carries the hood's weight and its swing, not a blow (its yield is HINGE_TEAR's 1 kN)
        expect(p.peak).toBeLessThan(1000)
        physics.free()
    })

    test('a part on three mounts hanging from one that then breaks moves its joint to a mount still holding; the last one breaking frees it', () => {
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        const spec: PartSpec = {...bumper, id: 'bar', mounts: [{x: 0.65, y: 0.45, z: 2.0}, {x: 0, y: 0.45, z: 2.0}, {x: -0.65, y: 0.45, z: 2.0}]}
        const car = new RapierDamageBody(physics, {lattice, parts: [spec], bodyOptions: {position: {x: 0, y: 0, z: 0}}})
        physics.step()
        const parts = car.parts as unknown as {_mountsBroke(p: unknown): void}
        const p = car.parts.parts[0]
        const anchorAt = (i: number) => {
            const a = p.joint!.anchor1(), m = car.latticeToBody(spec.mounts![i])
            return Math.hypot(a.x - m.x, a.y - m.y, a.z - m.z)
        }
        // C breaks: it hangs from A
        p.mounts[2] = false
        parts._mountsBroke(p)
        expect(p.state).toBe('hanging')
        expect(p.hangMount).toBe(0)
        expect(anchorAt(0)).toBeLessThan(1e-6)
        // A breaks, B holds: the joint moves to B (before, it stayed at the broken A); one joint, not two
        p.mounts[0] = false
        parts._mountsBroke(p)
        expect(p.state).toBe('hanging')
        expect(p.hangMount).toBe(1)
        expect(anchorAt(1)).toBeLessThan(1e-6)
        expect(physics.world.impulseJoints.len()).toBe(1)
        // B breaks: free
        p.mounts[1] = false
        parts._mountsBroke(p)
        expect(p.state).toBe('detached')
        expect(p.joint).toBeNull()
        expect(physics.world.impulseJoints.len()).toBe(0)
        physics.free()
    })

    test('a corner hit leaves the bumper on one mount; lifted and held, it holds its weight (the joint load estimate)', () => {
        const physics = world()
        // the wall takes the stand-in's -x corner only (it faces -z: its +x side is at world -x)
        physics.addFixedBox({x: 3, y: 1, z: 0.5}, {x: -3.5, y: 1, z: -6})
        // the nose 1 cm from the wall's face, at rest for a step, then 25 km/h: the hit at the first step. Sliding 3.4 m on
        // its hull first, ground contacts kicked it about on the way: it met the wall at whatever speed and angle they
        // left, 3-5 m/s
        let nose = -Infinity
        for (let i = 0; i < lattice.numNodes; i++) nose = Math.max(nose, lattice.restPos[3 * i + 2])
        const car = new RapierDamageBody(physics, {lattice, parts: [bumper],
            bodyOptions: {ccd: true, angularDamping: 0.05, position: {x: 0, y: ON_FLOOR, z: -5.5 + nose + 0.01}, rotation: FACING_BACK}})
        const changes: string[] = []
        car.addEventListener('partChanged', e => changes.push(`${e.id} ${e.state}`))
        physics.onImpact(e => car.handleImpact(e))
        physics.step()
        car.body.setLinvel({x: 0, y: 0, z: -kmh(25)}, true)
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
        // the dented nose rests against the wall with the bumper between them: backed off, the bumper drops clear
        for (let i = 0; i < 120; i++) { car.body.setLinvel({x: 0, y: 0, z: 2}, true); physics.step() }
        // its groups: all once clear (default), the hull's filtered out before
        expect(p.carContactIn).toBe(-1)
        expect(p.body!.collider(0).collisionGroups()).toBe(interactionGroups(0xffff) >>> 0)
        physics.free()
    })
})
