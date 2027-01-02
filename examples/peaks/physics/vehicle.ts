import {Body, Circle, Contact, Fixture, Polygon, RevoluteJoint, Vec2, WeldJoint, WheelJoint, World} from 'planck'
import type {VehicleConfig, V2} from './config.js'

/** What a fixture is, for contact handling. */
export type PartKind = 'ground' | 'hull' | 'wheel' | 'torso' | 'head'

export interface PartData {
    kind: PartKind
    index?: number
}

/** Vehicle parts never collide with each other. */
const CAR_GROUP = -1

export interface Input {
    gas: boolean
    brake: boolean
}

const area = (pts: V2[]) => {
    let a = 0
    for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length]
        a += x0 * y1 - x1 * y0
    }
    return Math.abs(a) / 2
}

/**
 * The car as rigid bodies: a chassis hull, two wheels on wheel joints (a spring-damper along the chassis' up axis
 * and a motor), and the driver: a torso welded to the seat with a soft weld (he sways), a head on a limited
 * revolute neck. The head is a sensor: when it touches the ground the run ends and the driver goes limp.
 */
export class Vehicle {
    readonly chassis: Body
    readonly wheels: Body[] = []
    readonly joints: WheelJoint[] = []
    readonly torso: Body
    readonly head: Body
    seatJoint: WeldJoint | RevoluteJoint | null
    neckJoint: RevoluteJoint
    crashed = false
    /** Seconds since any wheel last touched the ground. */
    airTime = 0
    /** Per wheel: touching the ground this step. */
    readonly grounded: boolean[] = []
    /** Per wheel: suspension compression (m, positive = compressed), for the rendered suspension. */
    readonly compression: number[] = []
    /** Drive state for sound and effects: -1 reverse, 0 coast/brake, 1 drive; and how hard (0..1). */
    throttle = 0
    /** Last drive torque applied per wheel (N m), for dust and sound. */
    readonly wheelTorque: number[] = []

    constructor(readonly world: World, readonly cfg: VehicleConfig, x: number, y: number, angle = 0) {
        const pos = (p: V2) => this._toWorld(p, x, y, angle)
        // chassis
        this.chassis = world.createBody({type: 'dynamic', position: Vec2(x, y), angle, angularDamping: cfg.lean.angularDamping, bullet: true})
        const hullArea = cfg.hull.reduce((a, p) => a + area(p), 0)
        for (const poly of cfg.hull) {
            this.chassis.createFixture(new Polygon(poly.map(([px, py]) => Vec2(px, py))), {
                density: cfg.chassisMass / hullArea, friction: cfg.hullFriction, restitution: 0.05,
                filterGroupIndex: CAR_GROUP, userData: {kind: 'hull'} as PartData,
            })
        }
        const md = {mass: 0, center: Vec2(), I: 0}
        this.chassis.getMassData(md)
        // move the centre of mass, keeping the inertia about it (scaled)
        const Icm = md.I - md.mass * Vec2.dot(md.center, md.center)
        this.chassis.setMassData({mass: md.mass, center: Vec2(cfg.centerOfMass[0], cfg.centerOfMass[1]), I: Icm * cfg.inertiaScale + md.mass * (cfg.centerOfMass[0] ** 2 + cfg.centerOfMass[1] ** 2)})

        // wheels
        cfg.wheels.forEach((w, i) => {
            const p = pos(w.anchor)
            const b = world.createBody({type: 'dynamic', position: p, angle, bullet: true})
            b.createFixture(new Circle(w.radius), {
                density: w.mass / (Math.PI * w.radius * w.radius), friction: w.friction, restitution: w.restitution,
                filterGroupIndex: CAR_GROUP, userData: {kind: 'wheel', index: i} as PartData,
            })
            const axis = this.chassis.getWorldVector(Vec2(0, 1))
            const j = world.createJoint(new WheelJoint({
                enableMotor: true, maxMotorTorque: cfg.engine.coastTorque, motorSpeed: 0,
                frequencyHz: cfg.suspension.frequency, dampingRatio: cfg.suspension.damping,
            }, this.chassis, b, p, axis))!
            this.wheels.push(b)
            this.joints.push(j)
            this.grounded.push(false)
            this.compression.push(0)
            this.wheelTorque.push(0)
        })

        // driver
        const d = cfg.driver
        const seat = pos(d.seat)
        const torsoC = pos([d.seat[0] + d.torso.offset[0], d.seat[1] + d.torso.offset[1]])
        this.torso = world.createBody({type: 'dynamic', position: torsoC, angle})
        const [tw, th] = d.torso.size
        this.torso.createFixture(new Polygon([Vec2(-tw / 2, -th / 2), Vec2(tw / 2, -th / 2), Vec2(tw / 2 * 0.85, th / 2), Vec2(-tw / 2 * 0.85, th / 2)]), {
            density: d.torso.mass / (tw * th * 0.925), friction: 0.6, isSensor: true,
            filterGroupIndex: CAR_GROUP, userData: {kind: 'torso'} as PartData,
        })
        this.seatJoint = world.createJoint(new WeldJoint({frequencyHz: d.sway.frequency, dampingRatio: d.sway.damping}, this.chassis, this.torso, seat))!
        const neck = pos([d.seat[0] + d.neck[0], d.seat[1] + d.neck[1]])
        const headC = pos([d.seat[0] + d.neck[0] + d.head.offset[0], d.seat[1] + d.neck[1] + d.head.offset[1]])
        this.head = world.createBody({type: 'dynamic', position: headC, angle})
        this.head.createFixture(new Circle(d.head.radius), {
            density: d.head.mass / (Math.PI * d.head.radius ** 2), friction: 0.5, isSensor: true,
            filterGroupIndex: CAR_GROUP, userData: {kind: 'head'} as PartData,
        })
        this.neckJoint = world.createJoint(new RevoluteJoint({
            enableLimit: true, lowerAngle: -d.neckLimit, upperAngle: d.neckLimit,
            enableMotor: true, maxMotorTorque: 6, motorSpeed: 0, // friction in the neck: the head nods and settles
        }, this.torso, this.head, neck))!
    }

    private _toWorld([px, py]: V2, x: number, y: number, a: number) {
        const c = Math.cos(a), s = Math.sin(a)
        return Vec2(x + c * px - s * py, y + s * px + c * py)
    }

    /** All bodies, for interpolation and removal. */
    get bodies() {
        return [this.chassis, ...this.wheels, this.torso, this.head]
    }

    /** Ground speed along the chassis' forward axis (m/s). */
    forwardSpeed() {
        const v = this.chassis.getLinearVelocity()
        const f = this.chassis.getWorldVector(Vec2(1, 0))
        return v.x * f.x + v.y * f.y
    }

    /** Updates the wheel contact flags (call after a step). */
    updateContacts() {
        this.wheels.forEach((w, i) => {
            let touching = false
            for (let ce = w.getContactList(); ce; ce = ce.next!) {
                const c = ce.contact as Contact
                if (!c.isTouching()) continue
                const other = (c.getFixtureA().getBody() === w ? c.getFixtureB() : c.getFixtureA()) as Fixture
                if ((other.getUserData() as PartData)?.kind === 'ground') { touching = true; break }
            }
            this.grounded[i] = touching
        })
    }

    get onGround() {
        return this.grounded.some(g => g)
    }

    /** Moment of inertia of the whole car about the chassis' centre of mass (for the air control limit). */
    private _inertia() {
        const c = this.chassis.getWorldCenter()
        let I = this.chassis.getInertia()
        for (const b of [...this.wheels, ...(this.crashed ? [] : [this.torso, this.head])]) {
            const p = b.getWorldCenter()
            I += b.getInertia() + b.getMass() * ((p.x - c.x) ** 2 + (p.y - c.y) ** 2)
        }
        return I
    }

    private _brakeHeld = 0

    /** Applies the pedals for one step. fuel = false: the engine is dead, only the brake works. */
    control(input: Input, dt: number, fuel: boolean) {
        const cfg = this.cfg, e = cfg.engine
        const v = this.forwardSpeed()
        const both = input.gas && input.brake && this.onGround
        const gas = input.gas && fuel && !this.crashed && !both
        const brake = (input.brake || both) && !this.crashed
        this._brakeHeld = brake ? this._brakeHeld + dt : 0
        this.throttle = 0
        this.joints.forEach((j, i) => {
            const w = cfg.wheels[i]
            let speed = 0, torque = e.coastTorque
            if (gas && w.drive > 0) {
                // constant torque up to the corner speed, then constant power
                const wheelSpeed = Math.abs(this.wheels[i].getAngularVelocity() - this.chassis.getAngularVelocity()) * w.radius
                const t = Math.min(e.torque, e.power / Math.max(1, wheelSpeed) * w.radius)
                speed = -e.topSpeed / w.radius
                torque = t * w.drive
                this.throttle = 1
            } else if (brake) {
                // brake while rolling forward; reverse once stopped and the pedal is held 0.15 s (not with both pedals)
                if (v > 0.5 || both || this._brakeHeld < 0.15 || !fuel) {
                    speed = 0
                    torque = e.brakeTorque / cfg.wheels.length
                } else if (w.drive > 0) {
                    speed = e.reverseSpeed / w.radius
                    torque = e.torque * 0.6 * w.drive
                    this.throttle = -1
                } else {
                    speed = 0
                    torque = e.coastTorque
                }
            }
            j.enableMotor(true)
            j.setMotorSpeed(speed)
            j.setMaxMotorTorque(torque)
            this.wheelTorque[i] = speed !== 0 ? torque * Math.sign(-speed) : 0
        })

        // lean: gas tips the nose up (counter-clockwise when driving right), brake tips it down; toward a target
        // spin in the air, a share of it on the ground while a wheel is off it (the engine's reaction does the rest)
        const dir = (input.gas && fuel && !input.brake ? 1 : 0) - (input.brake && !input.gas ? 1 : 0)
        if (!this.crashed && dir !== 0) {
            const air = !this.onGround
            const unloaded = this.grounded.some(g => !g)
            if (air || unloaded) {
                const I = this._inertia(), L = cfg.lean
                const limit = I * L.accel * (air ? 1 : L.groundShare)
                const t = Math.max(-limit, Math.min(limit, I * L.gain * (dir * L.spin - this.chassis.getAngularVelocity())))
                this.chassis.applyTorque(t, true)
            }
        }

        // air drag
        const lv = this.chassis.getLinearVelocity(), sp = lv.length()
        if (sp > 0.1) this.chassis.applyForceToCenter(Vec2(-cfg.drag * lv.x * sp, -cfg.drag * lv.y * sp), true)

        // suspension: a progressive spring (stiffer near the bump stop and the droop stop)
        const s = cfg.suspension
        this.joints.forEach((j, i) => {
            const comp = j.getJointTranslation()
            this.compression[i] = comp
            if (comp > s.bumpTravel) {
                const k = Math.min(1, (comp - s.bumpTravel) / 0.06)
                j.setSpringFrequencyHz(s.frequency + (s.bumpFrequency - s.frequency) * k)
                j.setSpringDampingRatio(s.damping + (s.bumpDamping - s.damping) * k)
            } else if (-comp > s.droopTravel) {
                const k = Math.min(1, (-comp - s.droopTravel) / 0.06)
                j.setSpringFrequencyHz(s.frequency + (s.bumpFrequency - s.frequency) * k)
                j.setSpringDampingRatio(s.damping)
            } else {
                j.setSpringFrequencyHz(s.frequency)
                j.setSpringDampingRatio(s.damping)
            }
        })
        this.airTime = this.onGround ? 0 : this.airTime + dt
    }

    /** The head hit the ground: the driver is thrown out and goes limp (a loose neck, a solid body). */
    crash() {
        if (this.crashed) return
        this.crashed = true
        const d = this.cfg.driver
        // ejected, as in Prime Peaks: the seat lets go, the body tumbles in the plane with the car's velocity
        if (this.seatJoint) this.world.destroyJoint(this.seatJoint)
        this.seatJoint = null
        void d
        this.neckJoint.setLimits(-1.2, 1.2)
        this.neckJoint.setMaxMotorTorque(1)
        for (const b of [this.torso, this.head]) for (let f = b.getFixtureList(); f; f = f.getNext()) f.setSensor(false)
        for (const j of this.joints) {
            j.setMotorSpeed(0)
            j.setMaxMotorTorque(this.cfg.engine.coastTorque)
        }
    }

    destroy() {
        for (const b of this.bodies) this.world.destroyBody(b)
    }
}
