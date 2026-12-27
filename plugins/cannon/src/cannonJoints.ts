import {PhysicsJointComponent, Quaternion, springCoefficients, Vector3} from 'threepipe'
import type {CANNON, CannonModule} from './types'

/** A joint's frame in its body's frame. */
export interface JointFrame {
    position: Vector3
    quaternion: Quaternion
}

/** What a core joint became in cannon-es: a constraint, or a spring applied every step. */
export interface CannonJoint {
    constraint: CANNON.Constraint | null
    spring: CANNON.Spring | null
    /** Called before each step (limits switched on near them, position motors, springs). */
    update: ((dt: number) => void) | null
    /** A spring's force in the last step (it has no constraint equations to read a break from). */
    springForce?: number
}

/** The force a cannon-es Spring applies (its own formula: stiffness on the stretch, damping on the anchors' approach). */
function springForce(C: CannonModule, spring: CANNON.Spring) {
    const a = spring.bodyA, b = spring.bodyB
    const wa = new C.Vec3(), wb = new C.Vec3()
    spring.getWorldAnchorA(wa)
    spring.getWorldAnchorB(wb)
    const r = wb.vsub(wa), len = r.length()
    if (len > 0) r.scale(1 / len, r)
    const ra = wa.vsub(a.position), rb = wb.vsub(b.position)
    const u = b.velocity.vsub(a.velocity).vadd(b.angularVelocity.cross(rb)).vsub(a.angularVelocity.cross(ra))
    return Math.abs(-spring.stiffness * (len - spring.restLength) - spring.damping * u.dot(r))
}

const _q = new Quaternion(), _q2 = new Quaternion(), _v = new Vector3()

/**
 * Prismatic and rope constraints made of cannon-es's own equations (cannon-es has neither): a prismatic joint is
 * LockConstraint's three rotational equations and PointToPointConstraint's linear equations across the axis (two, not
 * three), plus a one-sided ContactEquation at each limit; a rope is one one-sided ContactEquation between the anchors,
 * on when it is taut. A ContactEquation keeps `n . (xj + rj - xi - ri) >= 0`; shifting rj by `n k` (which leaves its
 * torque arm `rj x n` unchanged) makes it `>= -k`, the offset of a limit.
 */
export function createConstraintClasses(C: CannonModule) {
    class PrismaticConstraint extends C.Constraint {
        readonly pivotA: CANNON.Vec3
        readonly pivotB: CANNON.Vec3
        readonly axisA: CANNON.Vec3
        readonly xA: CANNON.Vec3; readonly yA: CANNON.Vec3; readonly zA: CANNON.Vec3
        readonly xB: CANNON.Vec3; readonly yB: CANNON.Vec3; readonly zB: CANNON.Vec3
        readonly r1: CANNON.RotationalEquation; readonly r2: CANNON.RotationalEquation; readonly r3: CANNON.RotationalEquation
        readonly t1: CANNON.ContactEquation; readonly t2: CANNON.ContactEquation
        readonly lower: CANNON.ContactEquation; readonly upper: CANNON.ContactEquation
        limits: [number, number] | null = null
        /** @internal */ readonly _axis = new C.Vec3()
        /** @internal */ readonly _ta = new C.Vec3()
        /** @internal */ readonly _tb = new C.Vec3()

        /** The bodies must be at a pose where the joint's frames coincide (see withAlignedPose). */
        constructor(bodyA: CANNON.Body, pivotA: CANNON.Vec3, axisA: CANNON.Vec3, bodyB: CANNON.Body, pivotB: CANNON.Vec3, maxForce = 1e6) {
            super(bodyA, bodyB)
            this.pivotA = pivotA.clone()
            this.pivotB = pivotB.clone()
            this.axisA = axisA.clone()
            this.axisA.normalize()
            this.xA = bodyA.vectorToLocalFrame(C.Vec3.UNIT_X)
            this.xB = bodyB.vectorToLocalFrame(C.Vec3.UNIT_X)
            this.yA = bodyA.vectorToLocalFrame(C.Vec3.UNIT_Y)
            this.yB = bodyB.vectorToLocalFrame(C.Vec3.UNIT_Y)
            this.zA = bodyA.vectorToLocalFrame(C.Vec3.UNIT_Z)
            this.zB = bodyB.vectorToLocalFrame(C.Vec3.UNIT_Z)
            this.r1 = new C.RotationalEquation(bodyA, bodyB, {maxForce})
            this.r2 = new C.RotationalEquation(bodyA, bodyB, {maxForce})
            this.r3 = new C.RotationalEquation(bodyA, bodyB, {maxForce})
            this.t1 = new C.ContactEquation(bodyA, bodyB)
            this.t2 = new C.ContactEquation(bodyA, bodyB)
            this.lower = new C.ContactEquation(bodyA, bodyB)
            this.upper = new C.ContactEquation(bodyA, bodyB)
            for (const e of [this.t1, this.t2]) { e.minForce = -maxForce; e.maxForce = maxForce }
            for (const e of [this.lower, this.upper]) { e.minForce = 0; e.maxForce = maxForce; e.enabled = false }
            this.equations.push(this.r1, this.r2, this.r3, this.t1, this.t2, this.lower, this.upper)
        }

        /** The slide of A's anchor from B's along the axis. */
        position() {
            const a = this.bodyA, b = this.bodyB
            a.quaternion.vmult(this.axisA, this._axis)
            a.pointToWorldFrame(this.pivotA, this._ta)
            b.pointToWorldFrame(this.pivotB, this._tb)
            this._ta.vsub(this._tb, this._ta)
            return this._ta.dot(this._axis)
        }

        update() {
            const a = this.bodyA, b = this.bodyB
            // LockConstraint.update: the rotations held
            a.vectorToWorldFrame(this.xA, this.r1.axisA)
            b.vectorToWorldFrame(this.yB, this.r1.axisB)
            a.vectorToWorldFrame(this.yA, this.r2.axisA)
            b.vectorToWorldFrame(this.zB, this.r2.axisB)
            a.vectorToWorldFrame(this.zA, this.r3.axisA)
            b.vectorToWorldFrame(this.xB, this.r3.axisB)
            // PointToPointConstraint.update, across the axis only
            const axis = a.quaternion.vmult(this.axisA, this._axis)
            axis.tangents(this.t1.ni, this.t2.ni)
            for (const e of [this.t1, this.t2, this.lower, this.upper]) {
                a.quaternion.vmult(this.pivotA, e.ri)
                b.quaternion.vmult(this.pivotB, e.rj)
            }
            const lim = this.limits
            this.lower.enabled = this.upper.enabled = false
            if (!lim) return
            const d = this.position()
            const slop = 0.01
            if (d < lim[0] + slop) {
                // d - lower >= 0: n = -axis gives g = d, shifted by -lower
                this.lower.enabled = true
                this.lower.ni.copy(axis).negate(this.lower.ni)
                this.lower.rj.addScaledVector(-lim[0], this.lower.ni, this.lower.rj)
            }
            if (d > lim[1] - slop) {
                // upper - d >= 0: n = axis gives g = -d, shifted by upper
                this.upper.enabled = true
                this.upper.ni.copy(axis)
                this.upper.rj.addScaledVector(lim[1], this.upper.ni, this.upper.rj)
            }
        }
    }

    class RopeConstraint extends C.Constraint {
        readonly pivotA: CANNON.Vec3
        readonly pivotB: CANNON.Vec3
        readonly equation: CANNON.ContactEquation
        /** @internal */ readonly _wa = new C.Vec3()
        /** @internal */ readonly _wb = new C.Vec3()

        constructor(bodyA: CANNON.Body, pivotA: CANNON.Vec3, bodyB: CANNON.Body, pivotB: CANNON.Vec3, public length: number, maxForce = 1e6) {
            super(bodyA, bodyB)
            this.pivotA = pivotA.clone()
            this.pivotB = pivotB.clone()
            const e = this.equation = new C.ContactEquation(bodyA, bodyB)
            e.minForce = 0
            e.maxForce = maxForce
            this.equations.push(e)
        }

        update() {
            const a = this.bodyA, b = this.bodyB, e = this.equation
            a.quaternion.vmult(this.pivotA, e.ri)
            b.quaternion.vmult(this.pivotB, e.rj)
            a.position.vadd(e.ri, this._wa)
            b.position.vadd(e.rj, this._wb)
            // n from B's anchor towards A's: g = length - distance >= 0
            this._wa.vsub(this._wb, e.ni)
            const dist = e.ni.length()
            e.enabled = dist > this.length - 0.01 && dist > 1e-9
            if (!e.enabled) return
            e.ni.scale(1 / dist, e.ni)
            e.rj.addScaledVector(this.length, e.ni, e.rj)
        }
    }

    /**
     * A constraint with no equations, for its `collideConnected` alone: cannon-es skips the contacts of the bodies of a
     * constraint that doesn't collide them (World.internalStep), and a spring (CANNON.Spring, a force) is no constraint.
     */
    class NoCollisionConstraint extends C.Constraint {
        constructor(bodyA: CANNON.Body, bodyB: CANNON.Body) {
            super(bodyA, bodyB, {collideConnected: false, wakeUpBodies: false})
        }

        update() {
            return
        }
    }

    /**
     * cannon-es's ConeTwistConstraint with the twist measured between the joint frames' transverse axes (each frame's y,
     * in its body). cannon-es takes each body's twist reference from its cone axis alone (Vec3.tangents of it): two
     * bodies that start turned about the axis (a valid pose, the frames coincide) read as twisted past the limit, and
     * the constraint turned them to another pose (90 degrees about the axis: 1.77 rad off). The tangents aren't unit
     * length either, so the limit's cosine compared a shortened dot product.
     */
    class FramedConeTwistConstraint extends C.ConeTwistConstraint {
        constructor(bodyA: CANNON.Body, bodyB: CANNON.Body, options: ConstructorParameters<typeof C.ConeTwistConstraint>[2], readonly twistRefA: CANNON.Vec3, readonly twistRefB: CANNON.Vec3) {
            super(bodyA, bodyB, options)
        }

        update() {
            super.update()
            this.bodyA.vectorToWorldFrame(this.twistRefA, this.twistEquation.axisA)
            this.bodyB.vectorToWorldFrame(this.twistRefB, this.twistEquation.axisB)
        }
    }

    return {PrismaticConstraint, RopeConstraint, NoCollisionConstraint, FramedConeTwistConstraint}
}

export type CannonConstraintClasses = ReturnType<typeof createConstraintClasses>

/**
 * Runs `fn` with body A moved to where the joint's frames coincide (body B's pose x frame B x frame A inverse), then puts
 * it back: cannon-es's LockConstraint (and the prismatic one) hold the relative pose the bodies have when made.
 */
export function withAlignedPose<T>(bodyA: CANNON.Body, bodyB: CANNON.Body, frameA: JointFrame, frameB: JointFrame, fn: () => T): T {
    const p = bodyA.position.clone(), q = bodyA.quaternion.clone()
    const qb = _q.set(bodyB.quaternion.x, bodyB.quaternion.y, bodyB.quaternion.z, bodyB.quaternion.w)
    // world frame = B * frameB; A = world frame * frameA^-1
    const wq = qb.clone().multiply(frameB.quaternion)
    const wp = frameB.position.clone().applyQuaternion(qb).add(_v.set(bodyB.position.x, bodyB.position.y, bodyB.position.z))
    const aq = wq.clone().multiply(_q2.copy(frameA.quaternion).invert())
    const ap = wp.sub(frameA.position.clone().applyQuaternion(aq))
    bodyA.position.set(ap.x, ap.y, ap.z)
    bodyA.quaternion.set(aq.x, aq.y, aq.z, aq.w)
    try {
        return fn()
    } finally {
        bodyA.position.copy(p)
        bodyA.quaternion.copy(q)
    }
}

const vec = (C: CannonModule, v: Vector3) => new C.Vec3(v.x, v.y, v.z)
const xAxisOf = (C: CannonModule, q: Quaternion) => {
    const a = new Vector3(1, 0, 0).applyQuaternion(q)
    return new C.Vec3(a.x, a.y, a.z)
}

/** The twist of A's frame relative to B's frame about the joint's x axis (radians). */
export function hingeAngle(bodyA: CANNON.Body, bodyB: CANNON.Body, frameA: JointFrame, frameB: JointFrame) {
    const qa = _q.set(bodyA.quaternion.x, bodyA.quaternion.y, bodyA.quaternion.z, bodyA.quaternion.w).multiply(frameA.quaternion)
    const qb = _q2.set(bodyB.quaternion.x, bodyB.quaternion.y, bodyB.quaternion.z, bodyB.quaternion.w).multiply(frameB.quaternion)
    const rel = qb.invert().multiply(qa)
    return 2 * Math.atan2(rel.x, rel.w)
}

/**
 * A core joint component as a cannon-es constraint (or spring). Returns null for what cannon-es can't do at all (see the
 * plugin's capabilities); `warn` is told about what is approximated.
 * @param mass - the joint's effective mass (for a spring in hertz)
 * @param state - the joint's record: a distance joint's rest length is kept in it over rebuilds
 * @param maxForce - the largest force of the constraint's equations (cannon-es's default 1e6; not the motor's, which is
 * the component's `motorMaxForce`, nor a spring's)
 */
export function createCannonJoint(C: CannonModule, classes: CannonConstraintClasses, c: PhysicsJointComponent, bodyA: CANNON.Body, bodyB: CANNON.Body,
    frameA: JointFrame, frameB: JointFrame, mass: number, warn: (key: string, msg: string) => void, maxForce = 1e6, state?: {restLength?: number | null}): CannonJoint | null {
    const pa = vec(C, frameA.position), pb = vec(C, frameB.position)
    const collideConnected = c.collideConnected
    const joint: CannonJoint = {constraint: null, spring: null, update: null}
    switch (c.type) {
    case 'fixed':
        joint.constraint = withAlignedPose(bodyA, bodyB, frameA, frameB, () => {
            const lock = new C.LockConstraint(bodyA, bodyB, {maxForce})
            // the shared point at the frames' origin (where they coincide), as the frames say: cannon-es puts it halfway
            // between the bodies' origins, and from there (2.5 from a ball joined to the world origin) its correction
            // went through a long lever into the ball's small inertia, and the joint held it like a soft spring (a
            // ball at 20 m/s swung 1.6 past)
            lock.pivotA.copy(pa)
            lock.pivotB.copy(pb)
            return lock
        })
        break
    case 'revolute': {
        const hinge = new C.HingeConstraint(bodyA, bodyB, {pivotA: pa, pivotB: pb, axisA: xAxisOf(C, frameA.quaternion), axisB: xAxisOf(C, frameB.quaternion), maxForce, collideConnected})
        joint.constraint = hinge
        if (c.limitEnabled) warn('revoluteLimit', 'CannonPhysicsPlugin: cannon-es hinges have no limits; the revolute joint turns freely')
        if (c.motorMode !== 'off') {
            hinge.enableMotor()
            hinge.setMotorMaxForce(c.motorMaxForce)
            if (c.motorMode === 'velocity') hinge.setMotorSpeed(c.motorTarget)
            else {
                // a position motor as a velocity motor towards the target angle, at the spring's rate
                const rate = 2 * Math.PI * (c.springHertz > 0 ? c.springHertz : 5)
                joint.update = () => hinge.setMotorSpeed(rate * (c.motorTarget - hingeAngle(bodyA, bodyB, frameA, frameB)))
            }
        }
        break
    }
    case 'prismatic': {
        const axisA = vec(C, new Vector3(1, 0, 0).applyQuaternion(frameA.quaternion))
        const slider = withAlignedPose(bodyA, bodyB, frameA, frameB, () => new classes.PrismaticConstraint(bodyA, pa, axisA, bodyB, pb, maxForce))
        if (c.limitEnabled) slider.limits = [c.limitLower, c.limitUpper]
        if (c.motorMode !== 'off') warn('prismaticMotor', 'CannonPhysicsPlugin: prismatic motors are not supported on cannon-es')
        joint.constraint = slider
        break
    }
    case 'spherical':
        if (c.limitEnabled) {
            if (Math.abs(c.limitLower + c.limitUpper) > 1e-6) warn('twist', 'CannonPhysicsPlugin: cannon-es twist limits are symmetric; the larger of the two is used')
            // the twist from the frames' y axes (see FramedConeTwistConstraint)
            joint.constraint = new classes.FramedConeTwistConstraint(bodyA, bodyB, {
                pivotA: pa, pivotB: pb, axisA: xAxisOf(C, frameA.quaternion), axisB: xAxisOf(C, frameB.quaternion),
                angle: c.swingLimit, twistAngle: Math.max(Math.abs(c.limitLower), Math.abs(c.limitUpper)), maxForce, collideConnected,
            }, vec(C, new Vector3(0, 1, 0).applyQuaternion(frameA.quaternion)), vec(C, new Vector3(0, 1, 0).applyQuaternion(frameB.quaternion)))
        } else joint.constraint = new C.PointToPointConstraint(bodyA, pa, bodyB, pb, maxForce)
        if (c.motorMode !== 'off') warn('sphericalMotor', 'CannonPhysicsPlugin: spherical joint motors are not supported')
        break
    case 'distance': {
        const wa = bodyA.pointToWorldFrame(pa), wb = bodyB.pointToWorldFrame(pb)
        // the rest length without a limit: the distance at the first build, kept in `state` (a joint rebuilt for a setting
        // took the loaded, stretched distance as its new rest length)
        const length = c.limitEnabled ? Math.max(c.limitUpper, 0) : state ? (state.restLength ??= wa.distanceTo(wb)) : wa.distanceTo(wb)
        if (c.springHertz > 0) {
            const k = springCoefficients(c.springHertz, c.springDampingRatio, mass || 1)
            const spring = new C.Spring(bodyA, bodyB, {localAnchorA: pa, localAnchorB: pb, restLength: length})
            // set after: cannon-es's constructor reads `options.damping || 1` (an undamped spring got damping 1)
            spring.stiffness = k.stiffness
            spring.damping = k.damping
            joint.spring = spring
            // the anchors' offset at the last step: a sleeping end is woken when it changes (the other end moved, was
            // teleported or swung round). The force alone can't tell: a hanging body always has its spring's
            const wa0 = new C.Vec3(), wb0 = new C.Vec3(), last = new C.Vec3(), now = new C.Vec3()
            let hasLast = false
            joint.update = () => {
                spring.getWorldAnchorA(wa0)
                spring.getWorldAnchorB(wb0)
                wb0.vsub(wa0, now)
                // cannon-es applies a spring's force without waking its bodies, and doesn't integrate a sleeping one
                if (hasLast && now.distanceTo(last) > 1e-5) {
                    if (bodyA.sleepState === C.Body.SLEEPING) bodyA.wakeUp()
                    if (bodyB.sleepState === C.Body.SLEEPING) bodyB.wakeUp()
                }
                last.copy(now)
                hasLast = true
                joint.springForce = springForce(C, spring)
                spring.applyForce()
            }
            // the spring's bodies don't collide unless asked (as every other joint): an empty constraint says so
            if (!collideConnected) joint.constraint = new classes.NoCollisionConstraint(bodyA, bodyB)
        } else joint.constraint = new classes.RopeConstraint(bodyA, pa, bodyB, pb, length, maxForce)
        break
    }
    default: return null
    }
    if (joint.constraint) joint.constraint.collideConnected = collideConnected
    return joint
}
