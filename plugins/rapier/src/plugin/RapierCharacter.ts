import {
    ACharacterMover,
    CharacterControllerComponent,
    characterUp,
    IPhysicsPlugin,
    PhysicsShapeDesc,
    Quaternion,
    Vector3,
} from 'threepipe'
import type {RAPIER} from '../types'
import type {RapierPhysics} from '../RapierPhysics'

const _y = new Vector3(0, 1, 0)

/**
 * A 'kinematic' character on Rapier's KinematicCharacterController: the core mover's input and ground model
 * (Quake-style friction and acceleration, jump, gravity, riding the ground's velocity), with Rapier's collide and slide,
 * autostep, slope limits, snap to ground and pushing dynamic bodies in place of the core plane solver. The capsule
 * reaches down to the feet (Rapier climbs steps itself, no spring under it).
 */
export class RapierCharacterMover extends ACharacterMover {
    readonly controller: RAPIER.KinematicCharacterController
    private readonly _pos = new Vector3()
    private readonly _desired = new Vector3()
    private readonly _moved = new Vector3()
    private readonly _n = new Vector3()

    /** The character's capsule (or box) for Rapier's controller: from the feet up to `height`. */
    static colliderShape(c: CharacterControllerComponent): PhysicsShapeDesc {
        const up = characterUp(c)
        const radius = Math.max(c.radius, 1e-3)
        const length = Math.max(c.height, 2 * radius)
        return {
            shape: c.shape === 'box' ? {type: 'box', halfExtents: {x: radius, y: length / 2, z: radius}} : {type: 'capsule', radius, halfHeight: Math.max(length / 2 - radius, 0)},
            position: up.clone().multiplyScalar(length / 2),
            quaternion: new Quaternion().setFromUnitVectors(_y, up),
        }
    }

    constructor(plugin: IPhysicsPlugin, component: CharacterControllerComponent, readonly physics: RapierPhysics, readonly body: RAPIER.RigidBody, readonly collider: RAPIER.Collider) {
        super(plugin, component)
        this.controller = physics.world.createCharacterController(Math.max(component.skin, 1e-4))
        this.configure()
        const t = body.translation()
        this._pos.set(t.x, t.y, t.z)
    }

    /** Puts the component's settings on Rapier's controller (at the start, and after a setting changed). */
    configure() {
        const kcc = this.controller, c = this.component
        const up = this._up
        kcc.setOffset(Math.max(c.skin, 1e-4))
        kcc.setUp({x: up.x, y: up.y, z: up.z})
        kcc.setMaxSlopeClimbAngle(c.maxSlope)
        kcc.setMinSlopeSlideAngle(c.maxSlope)
        if (c.stepHeight > 0) kcc.enableAutostep(c.stepHeight, c.radius * 0.5, true)
        else kcc.disableAutostep()
        if (c.snapDistance > 0) kcc.enableSnapToGround(c.snapDistance)
        else kcc.disableSnapToGround()
        kcc.setApplyImpulsesToDynamicBodies(c.pushBodies)
        kcc.setCharacterMass(c.mass)
    }

    private readonly _filter = (c: RAPIER.Collider) => c.handle !== this.collider.handle

    teleported(position: Vector3) {
        this._pos.copy(position)
    }

    step(dt: number) {
        if (!(dt > 0) || !this.body.isValid()) return
        const c = this.component
        const up = this._up
        const v = this.velocity

        if (this._grounded) this._friction(v, dt)
        this._accelerate(v, dt, this._grounded ? 1 : c.airControl)
        if (c.takeJump(this._grounded, dt)) {
            v.addScaledVector(up, c.jumpSpeed - v.dot(up))
            this._grounded = false
            this._jumping = true
        }
        v.addScaledVector(this._tmp.copy(this.plugin.gravity).multiplyScalar(c.gravityScale), dt)

        // what it stands on (for riding a moving platform and the read-outs)
        const g = this._probeGround(this._pos, this._restLength + c.snapDistance + c.skin)
        const desired = this._desired.copy(v).multiplyScalar(dt)
        if (this._grounded && g.hit) desired.addScaledVector(g.velocity, dt)

        const kcc = this.controller
        // the character collider's own groups: the controller collides with what its collider does (characterOptions)
        kcc.computeColliderMovement(this.collider, desired, this.physics.R.QueryFilterFlags.EXCLUDE_SENSORS, this.collider.collisionGroups(), this._filter)
        const moved = kcc.computedMovement(this._moved)
        this._pos.add(moved as Vector3)
        this.body.setNextKinematicTranslation(this._pos)

        const grounded = kcc.computedGrounded()
        if (grounded && !(v.dot(up) > 0)) {
            v.addScaledVector(up, -v.dot(up))
            this._jumping = false
        }
        this._grounded = grounded && !this._jumping
        // stop pushing into what it ran into (as the core mover's clip), except a dynamic body it pushes: it keeps its speed
        const n = kcc.numComputedCollisions()
        for (let i = 0; i < n; i++) {
            const col = kcc.computedCollision(i)
            if (!col) continue
            if (c.pushBodies && col.collider?.parent()?.isDynamic()) continue
            const nn = this._n.set(col.normal1.x, col.normal1.y, col.normal1.z)
            const into = v.dot(nn)
            if (into < 0) v.addScaledVector(nn, -into)
        }
        this._writeReadouts()
    }

    dispose() {
        this.physics.world.removeCharacterController(this.controller)
    }
}
