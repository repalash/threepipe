import {Object3D, Quaternion, Vector3} from 'three'
import type {CharacterControllerComponent} from '../components/CharacterControllerComponent'
import type {ICharacterMover, IPhysicsPlugin, PhysicsContactPlane, PhysicsOverlapOptions, PhysicsQueryOptions, PhysicsRayHit, PhysicsShape, PhysicsShapeDesc, Q4Like} from '../types'
import {clipVector, LINEAR_SLOP, MoverPlane, solvePlanes, springDamper} from './mover'
import {createPhysicsRayHit, createPhysicsShapeHit} from './queryHits'

// The movement follows Box3D's geometric and dynamic mover samples (samples/geometric_mover.cpp,
// samples/dynamic_mover.cpp, MIT, SPDX-FileCopyrightText: 2026 Erin Catto), which follow the Quake ground and air model
// (https://github.com/id-Software/Quake/blob/master/QW/client/pmove.c). The kinematic mover is Box3D's on the contract's
// overlap and shape cast; the dynamic one replaces Box3D's mover and pogo joints (which other engines don't have) with
// impulses on a rigid body.

/** The pogo spring that holds a character above the ground (Box3D's geometric mover: 4 Hz, 0.7). */
export const CHARACTER_POGO_HERTZ = 4
export const CHARACTER_POGO_DAMPING_RATIO = 0.7
/** Box3D's mover: below this speed (world units per second at 1 unit per metre) the horizontal motion stops. */
export const CHARACTER_MIN_SPEED = 0.01
/** Box3D's mover: the friction works on at least this speed, so a slow character stops in finite time. */
export const CHARACTER_STOP_SPEED = 1

/**
 * The body a physics plugin makes for a character: the object's origin is at the character's feet, the capsule (or
 * box) floats `stepHeight` above them and reaches up to `height`.
 */
export interface CharacterBodySpec {
    type: 'kinematic' | 'dynamic'
    /** The shape in the body's frame (the object's pose). */
    collider: PhysicsShapeDesc
    /** Dynamic: the character's mass; kinematic: 0. */
    mass: number
    gravityScale: number
}

const _yAxis = new Vector3(0, 1, 0)

/** The up vector of a character (unit). */
export function characterUp(c: CharacterControllerComponent, target = new Vector3()) {
    const u = c.up
    target.set(u[0] ?? 0, u[1] ?? 1, u[2] ?? 0)
    if (target.lengthSq() < 1e-12) target.set(0, 1, 0)
    return target.normalize()
}

/**
 * The character's shape and where it sits relative to the object (its feet): a capsule (or box) from `stepHeight` above
 * the feet up to `height`, along `up`.
 */
export function characterShape(c: CharacterControllerComponent): PhysicsShapeDesc {
    const up = characterUp(c)
    const radius = Math.max(c.radius, 1e-3)
    const length = Math.max(c.height - c.stepHeight, 2 * radius)
    const center = up.clone().multiplyScalar(c.stepHeight + length / 2)
    const quaternion = new Quaternion().setFromUnitVectors(_yAxis, up)
    const shape: PhysicsShape = c.shape === 'box' ?
        {type: 'box', halfExtents: {x: radius, y: length / 2, z: radius}} :
        {type: 'capsule', radius, halfHeight: Math.max(length / 2 - radius, 0)}
    return {shape, position: center, quaternion}
}

/**
 * A shape desc in world axes (around a body's origin) in the frame of a body turned by `bodyQuaternion`: what goes on the
 * body so the shape keeps its world orientation (a character's capsule along `up` on an object turned about another axis).
 */
export function shapeInBodyFrame(desc: PhysicsShapeDesc, bodyQuaternion: Q4Like): PhysicsShapeDesc {
    const inv = new Quaternion(bodyQuaternion.x, bodyQuaternion.y, bodyQuaternion.z, bodyQuaternion.w).invert()
    return {shape: desc.shape, position: desc.position.clone().applyQuaternion(inv), quaternion: inv.multiply(desc.quaternion)}
}

/**
 * The body a plugin makes for a character component (see {@link CharacterBodySpec}). Its collider is along the
 * component's `up` in world axes: pass the body's rotation (its object's) to get it in the body's frame.
 */
export function characterBodySpec(c: CharacterControllerComponent, bodyQuaternion?: Q4Like): CharacterBodySpec {
    const collider = characterShape(c)
    return {
        type: c.mode === 'dynamic' ? 'dynamic' : 'kinematic',
        collider: bodyQuaternion ? shapeInBodyFrame(collider, bodyQuaternion) : collider,
        mass: c.mode === 'dynamic' ? Math.max(c.mass, 1e-3) : 0,
        gravityScale: c.gravityScale,
    }
}

/**
 * Shared by the core characters: the input, the ground model (Quake-style friction and acceleration from Box3D's
 * movers) and the read-outs.
 */
export abstract class ACharacterMover implements ICharacterMover {
    readonly object: Object3D
    protected readonly _up = new Vector3()
    protected readonly _shape: PhysicsShapeDesc
    protected readonly _query: PhysicsQueryOptions
    /** The character's own velocity (world units per second), relative to the ground it stands on. */
    readonly velocity = new Vector3()
    protected _grounded = false
    protected _jumping = false
    protected readonly _ground: {hit: boolean, normal: Vector3, point: Vector3, distance: number, velocity: Vector3, object: Object3D | null} =
        {hit: false, normal: new Vector3(0, 1, 0), point: new Vector3(), distance: 0, velocity: new Vector3(), object: null}

    protected readonly _tmp = new Vector3()
    protected readonly _tmp2 = new Vector3()
    /** The queries' results, reused each step (the plugins write into them: no allocation per probe or cast). */
    protected readonly _probeHit = createPhysicsRayHit()
    protected readonly _castHit = createPhysicsShapeHit()
    protected readonly _wish = new Vector3()

    constructor(readonly plugin: IPhysicsPlugin, readonly component: CharacterControllerComponent) {
        this.object = component.object
        characterUp(component, this._up)
        this._shape = characterShape(component)
        this._query = {exclude: [this.object], includeSensors: false}
    }

    /**
     * The character collider's collision filter: its layers and the layers it collides with (16 bits each). The queries
     * (ground probe, overlap, shape cast) then see only what that collider collides with, both ways, as the simulation
     * does: a wall whose `filterMask` leaves out the character's layer doesn't block it. The engine plugin that made the
     * collider sets it ({@link createCoreCharacter}); unset, the queries see every collider.
     */
    setCollisionFilter(layer: number, mask: number) {
        this._query.layer = layer & 0xffff
        this._query.mask = mask & 0xffff
    }

    /** Length units per metre of the plugin (scales Box3D's tolerances). */
    protected get _units() { return this.plugin.lengthUnitsPerMeter || 1 }

    /** The capsule's lower sphere centre (or the box's bottom centre), world space, for a character at `feet`. */
    protected _footProbe(feet: Vector3, target: Vector3) {
        const c = this.component
        const lift = c.shape === 'box' ? c.stepHeight : c.stepHeight + Math.max(c.radius, 1e-3)
        return target.copy(feet).addScaledVector(this._up, lift)
    }

    /** The probe's rest length: from the foot probe down to the ground when standing. */
    protected get _restLength() {
        const c = this.component
        return c.shape === 'box' ? c.stepHeight : c.stepHeight + Math.max(c.radius, 1e-3)
    }

    /** Casts the ground probe from `feet` down `length`; fills {@link _ground}. */
    protected _probeGround(feet: Vector3, length: number) {
        const origin = this._footProbe(feet, this._tmp2)
        const dir = this._tmp.copy(this._up).negate()
        const hit: PhysicsRayHit | null = this.plugin.raycast(origin, dir, length, this._query, this._probeHit)
        const g = this._ground
        g.hit = !!hit
        if (hit) {
            g.normal.copy(hit.normal)
            g.point.copy(hit.point)
            g.distance = hit.distance
            g.velocity.copy(hit.velocity)
            g.object = hit.object
        } else {
            g.normal.copy(this._up)
            g.velocity.set(0, 0, 0)
            g.object = null
        }
        return g
    }

    protected _walkable(normal: Vector3) {
        return normal.dot(this._up) >= Math.cos(this.component.maxSlope) - 1e-6
    }

    /** Quake ground friction on the horizontal velocity (Box3D's movers). */
    protected _friction(v: Vector3, dt: number) {
        const c = this.component
        const up = this._up
        const vUp = v.dot(up)
        const h = this._tmp.copy(v).addScaledVector(up, -vUp)
        const speed = h.length()
        const units = this._units
        if (speed < CHARACTER_MIN_SPEED * units) {
            h.set(0, 0, 0)
        } else {
            // Linear damping above stopSpeed and fixed reduction below stopSpeed
            const control = speed < CHARACTER_STOP_SPEED * units ? CHARACTER_STOP_SPEED * units : speed
            // friction has units of 1/time
            const drop = control * c.friction * dt
            const newSpeed = Math.max(0, speed - drop)
            h.multiplyScalar(newSpeed / speed)
        }
        v.copy(h).addScaledVector(up, vUp)
    }

    /** Quake acceleration towards the wished velocity (horizontal), scaled by `steer` (air control). */
    protected _accelerate(v: Vector3, dt: number, steer: number) {
        const c = this.component
        const up = this._up
        const maxSpeed = c.maxSpeed
        const wish = this._wish.copy(c.move).addScaledVector(up, -c.move.dot(up))
        if (wish.lengthSq() > 1) wish.normalize()
        wish.multiplyScalar(maxSpeed)
        let desiredSpeed = wish.length()
        if (desiredSpeed < 1e-9) return
        const dir = wish.divideScalar(desiredSpeed)
        if (desiredSpeed > maxSpeed) desiredSpeed = maxSpeed
        const currentSpeed = v.dot(dir)
        const addSpeed = desiredSpeed - currentSpeed
        if (addSpeed <= 0) return
        let accelSpeed = steer * c.acceleration * maxSpeed * dt
        if (accelSpeed > addSpeed) accelSpeed = addSpeed
        v.addScaledVector(dir, accelSpeed)
    }

    protected _writeReadouts() {
        const c = this.component
        c.grounded = this._grounded
        c.groundNormal.copy(this._ground.hit ? this._ground.normal : this._up)
        c.groundObject = this._ground.hit ? this._ground.object as typeof c.groundObject : null
        c.velocity.copy(this.velocity)
        if (this._grounded) c.velocity.add(this._ground.velocity)
    }

    abstract step(dt: number): void

    /**
     * Carries on from the mover it replaces (the character's body was made again after a change of its shape or mode):
     * its velocity, whether it is grounded or jumping, and what it stands on. The plugin puts the new body where the old
     * one was and calls {@link teleported}.
     */
    carryOver(previous: ICharacterMover) {
        if (!(previous instanceof ACharacterMover)) return
        this.velocity.copy(previous.velocity)
        this._grounded = previous._grounded
        this._jumping = previous._jumping
        const g = this._ground, pg = previous._ground
        g.hit = pg.hit
        g.normal.copy(pg.normal)
        g.point.copy(pg.point)
        g.distance = pg.distance
        g.velocity.copy(pg.velocity)
        g.object = pg.object
    }

    teleported(_position: Vector3) {
        return
    }

    dispose() {
        return
    }
}

/**
 * The core kinematic character (Box3D's geometric mover): each step it collects the contact planes around the capsule
 * ({@link IPhysicsPlugin.overlap}), solves for the translation closest to the wanted one ({@link solvePlanes}), sweeps
 * the capsule along it ({@link IPhysicsPlugin.shapeCast}), and repeats up to 5 times. A pogo spring on a ray holds it
 * above the ground (it walks up steps up to `stepHeight`), the velocity is clipped against what it pushed into, it
 * rides what it stands on (the ground's velocity at the ray's hit) and pushes dynamic bodies it walks into. The body is
 * a kinematic body moved to the result ({@link IPhysicsPlugin.setKinematicTarget}).
 */
export class KinematicCharacter extends ACharacterMover {
    /** Positions are of the object's origin, the feet. */
    readonly position = new Vector3()
    protected _pogoVelocity = 0
    protected readonly _planes: MoverPlane[] = []
    protected _planeCount = 0
    protected readonly _planeContacts: PhysicsContactPlane[] = []
    protected readonly _target = new Vector3()
    protected readonly _overlapQuery: PhysicsOverlapOptions
    protected readonly _shapePos = new Vector3()
    protected readonly _gravity = new Vector3()

    setCollisionFilter(layer: number, mask: number) {
        super.setCollisionFilter(layer, mask)
        this._overlapQuery.layer = this._query.layer
        this._overlapQuery.mask = this._query.mask
    }

    constructor(plugin: IPhysicsPlugin, component: CharacterControllerComponent) {
        super(plugin, component)
        this._overlapQuery = {...this._query, margin: 2 * component.skin}
        // where the body is (its object can be drawn behind it)
        if (!plugin.getPose(this.object, this.position)) {
            this.object.updateWorldMatrix(true, false)
            this.position.setFromMatrixPosition(this.object.matrixWorld)
        }
    }

    /** Teleport the character (its velocity kept): the plugin's {@link IPhysicsPlugin.setPose}, which calls {@link teleported}. */
    setPosition(p: Vector3) {
        this.plugin.setPose(this.object, p)
    }

    teleported(position: Vector3) {
        this.position.copy(position)
    }

    carryOver(previous: ICharacterMover) {
        super.carryOver(previous)
        if (previous instanceof KinematicCharacter) this._pogoVelocity = previous._pogoVelocity
    }

    step(dt: number) {
        if (!(dt > 0)) return
        const c = this.component
        const up = this._up
        const v = this.velocity
        const units = this._units

        if (this._grounded) this._friction(v, dt)
        this._accelerate(v, dt, this._grounded ? 1 : c.airControl)
        if (this._grounded) v.addScaledVector(up, -v.dot(up)) // on the ground the spring owns the vertical motion

        if (c.takeJump(this._grounded, dt)) {
            v.addScaledVector(up, c.jumpSpeed)
            this._grounded = false
            this._jumping = true
        }

        // gravity
        this._gravity.copy(this.plugin.gravity).multiplyScalar(c.gravityScale)
        v.addScaledVector(this._gravity, dt)

        // the probe reaches past the rest length (snapping down steps and slopes while grounded)
        const rest = this._restLength
        const reach = rest + (this._grounded ? c.snapDistance : 0)
        const g = this._probeGround(this.position, reach)
        // after gravity, no spring while moving up: a jump is not pulled back to the ground
        const suppress = v.dot(up) > 0
        if (!g.hit || suppress || !this._walkable(g.normal)) {
            this._grounded = false
            this._pogoVelocity = 0
        } else {
            this._grounded = true
            this._jumping = false
            const offset = g.distance - rest
            this._pogoVelocity = springDamper(CHARACTER_POGO_HERTZ, CHARACTER_POGO_DAMPING_RATIO, offset, this._pogoVelocity, dt)
            // standing: no fall speed builds up
            if (v.dot(up) < 0) v.addScaledVector(up, -v.dot(up))
        }

        const target = this._target.copy(this.position).addScaledVector(v, dt).addScaledVector(up, dt * this._pogoVelocity)
        // ride the ground (a moving platform's velocity at the contact)
        if (this._grounded) target.addScaledVector(g.velocity, dt)

        const tolerance = 0.01 * units
        const slop = LINEAR_SLOP * units
        for (let iteration = 0; iteration < 5; ++iteration) {
            this._collectPlanes()
            const targetDelta = this._tmp.subVectors(target, this.position)
            const result = solvePlanes(targetDelta, this._planes, this._planeCount, slop)
            const delta = result.delta
            const len = delta.length()
            if (len < 1e-9) break
            const sp = this._shapePos.copy(this.position).add(this._shapeOffset())
            const hit = this.plugin.shapeCast(this._shape.shape, sp, this._shape.quaternion, delta, this._query, this._castHit)
            let fraction = 1
            if (hit && !hit.startedInside) fraction = Math.max(0, hit.fraction - c.skin / len)
            this.position.addScaledVector(delta, fraction)
            if (fraction * len < tolerance) break
        }

        if (c.pushBodies) this._pushBodies()
        // stop pushing into surfaces so speed can't accumulate against a wall
        clipVector(v, this._planes, this._planeCount)

        this.plugin.setKinematicTarget(this.object, this.position)
        this._writeReadouts()
    }

    /** The shape's centre relative to the feet (world). */
    protected _shapeOffset() {
        return this._shape.position
    }

    /** The contact planes around the capsule at {@link position} (Box3D's b3World_CollideMover). */
    protected _collectPlanes() {
        const c = this.component
        const sp = this._shapePos.copy(this.position).add(this._shapeOffset())
        // twice the skin: the casts stop a skin away, so the surfaces it rests against are found again
        this._overlapQuery.margin = 2 * c.skin
        const contacts = this.plugin.overlap(this._shape.shape, sp, this._shape.quaternion, this._overlapQuery)
        this._planeContacts.length = 0
        let n = 0
        for (const ct of contacts) {
            let p = this._planes[n]
            if (!p) this._planes[n] = p = {normal: new Vector3(), offset: 0, pushLimit: Infinity, push: 0, clipVelocity: true}
            p.normal.copy(ct.normal)
            // keep the skin between the shape and the surface
            p.offset = ct.depth + c.skin
            p.pushLimit = Infinity
            // a dynamic body it pushes does not stop it (Box3D's clipVelocity false: the velocity along it is kept)
            p.clipVelocity = !(c.pushBodies && this.plugin.getMass(ct.object) > 0)
            this._planeContacts[n] = ct
            n++
        }
        this._planeCount = n
    }

    /**
     * Pushes the dynamic bodies it touches (Box3D's GeometricMover::PushBodies): the velocity constraint of a contact
     * with the character as infinitely heavy, so the impulse is all on the body (its mass x the closing speed), here
     * without the body's rotational inertia (the contract has no inertia tensor).
     */
    protected _pushBodies() {
        const v = this.velocity
        const vb = this._tmp
        for (let i = 0; i < this._planeCount; i++) {
            const ct = this._planeContacts[i]
            const m = this.plugin.getMass(ct.object)
            if (!(m > 0)) continue
            // the normal from the character into the body
            const n = this._tmp2.copy(ct.normal).negate()
            this.plugin.getVelocity(ct.object, vb)
            const vn = vb.sub(v).dot(n)
            // push only, a separating body is left alone
            const impulse = Math.max(-Math.min(m, this.component.mass) * vn, 0)
            if (impulse > 0) this.plugin.applyImpulse(ct.object, n.multiplyScalar(impulse), ct.point)
        }
    }
}

/**
 * The core dynamic character: a rigid body with its rotation locked, floating on a spring over a ray to the ground and
 * driven by impulses (Box3D's dynamic mover, with impulses in place of its mover and pogo joints). Everything can push
 * it; the ground gets the opposite of the spring's impulse (a character weighs on a plank), and it moves with what it
 * stands on.
 */
export class DynamicCharacter extends ACharacterMover {
    protected readonly _bodyVel = new Vector3()
    protected readonly _feet = new Vector3()
    protected readonly _impulse = new Vector3()
    protected _jumpTicks = 0
    carryOver(previous: ICharacterMover) {
        super.carryOver(previous)
        if (previous instanceof DynamicCharacter) this._jumpTicks = previous._jumpTicks
    }

    /** The most horizontal acceleration the ground gives (world units per second squared, at 1 unit per metre). */
    maxGroundAcceleration = 60
    /** The most the spring pulls down, as a multiple of the character's weight. */
    pogoTensionScale = 2

    step(dt: number) {
        if (!(dt > 0)) return
        const c = this.component
        const plugin = this.plugin
        const object = this.object
        const up = this._up
        const mass = plugin.getMass(object) || c.mass
        // the body's pose now: the object is drawn between the last two steps and moved once after all the steps of a
        // frame, so its matrix is a step or more behind (it gave the same stale probe to every step of a frame)
        const feet = this._feet
        if (!plugin.getPose(object, feet)) {
            object.updateWorldMatrix(true, false)
            feet.setFromMatrixPosition(object.matrixWorld)
        }

        const rest = this._restLength
        const reach = rest + (this._grounded ? c.snapDistance : 0)
        const g = this._probeGround(feet, reach)

        if (this._jumping) {
            this._jumpTicks++
            // jump ticks allow time to leave the ground
            if (this._jumpTicks > 2 && g.hit && this.velocity.dot(g.normal) <= 0) this._jumping = false
        }
        this._grounded = g.hit && !this._jumping && this._walkable(g.normal)

        plugin.getVelocity(object, this._bodyVel)
        // relative to the ground
        const v = this.velocity.copy(this._bodyVel)
        if (g.hit) v.sub(g.velocity)
        const before = this._tmp2.copy(v)

        if (this._grounded) this._friction(v, dt)
        this._accelerate(v, dt, this._grounded ? 1 : c.airControl)

        // horizontal impulse towards the new velocity, limited by the ground's (or the air's) grip
        const imp = this._impulse.subVectors(v, before)
        imp.addScaledVector(up, -imp.dot(up)).multiplyScalar(mass)
        const maxImpulse = mass * this.maxGroundAcceleration * this._units * dt * (this._grounded ? 1 : Math.max(c.airControl, 0))
        if (imp.length() > maxImpulse) imp.setLength(maxImpulse)

        const gravity = this._tmp.copy(plugin.gravity).multiplyScalar(c.gravityScale)
        const g1 = -gravity.dot(up) // gravity's magnitude against up
        let upImpulse = 0
        if (c.takeJump(this._grounded, dt)) {
            const vUp = v.dot(up)
            upImpulse = mass * (c.jumpSpeed - vUp)
            this._jumping = true
            this._jumpTicks = 0
            this._grounded = false
        } else if (this._grounded) {
            // the spring towards the rest length, on the velocity relative to the ground, plus the weight it carries
            const vUp = v.dot(up)
            const offset = g.distance - rest
            const target = springDamper(CHARACTER_POGO_HERTZ, CHARACTER_POGO_DAMPING_RATIO * 1.15, offset, vUp, dt)
            upImpulse = mass * (target - vUp) + mass * g1 * dt
            const minImpulse = -this.pogoTensionScale * mass * Math.abs(g1) * dt
            if (upImpulse < minImpulse) upImpulse = minImpulse
        }
        imp.addScaledVector(up, upImpulse)
        if (imp.lengthSq() > 0) {
            plugin.applyImpulse(object, imp)
            // the ground takes the opposite of the spring and the drive
            if (this._grounded && g.object && g.object !== object && plugin.getMass(g.object) > 0) {
                plugin.applyImpulse(g.object, imp.negate(), g.point)
            }
        }
        // the read-out: the velocity this step aims at, relative to the ground
        this.velocity.copy(v)
        this._writeReadouts()
    }
}

/**
 * The core character for a component: kinematic or dynamic, see {@link KinematicCharacter}, {@link DynamicCharacter}.
 * `filter`: the collision filter of the collider the engine made for it (see {@link ACharacterMover.setCollisionFilter}).
 */
export function createCoreCharacter(plugin: IPhysicsPlugin, component: CharacterControllerComponent, filter?: {layer: number, mask: number}): ACharacterMover {
    const mover = component.mode === 'dynamic' ? new DynamicCharacter(plugin, component) : new KinematicCharacter(plugin, component)
    if (filter) mover.setCollisionFilter(filter.layer, filter.mask)
    return mover
}
