/**
 * Tuning of the physics, in SI units (metres, kilograms, seconds, newton-metres). Everything that changes how the
 * car feels is here, so a car is one object. The values were tuned with the headless test (test/physics.test.ts)
 * and by driving.
 */

export interface WorldConfig {
    gravity: number
    /** Fixed step, seconds. */
    dt: number
    velocityIterations: number
    positionIterations: number
    groundFriction: number
    groundRestitution: number
    /** A stage's surface patches (ice, oil, mud) with their own friction (track/surface.ts). */
    surface?: import('../track/surface.js').Surface
    /** Linear damping of the car's bodies, 1/s (mud). */
    drag?: number
}

export const WORLD: WorldConfig = {
    gravity: 9.8,
    dt: 1 / 120,
    velocityIterations: 10,
    positionIterations: 5,
    groundFriction: 0.9,
    groundRestitution: 0.0,
}

export type V2 = [number, number]

export interface WheelConfig {
    /** Hub position in the chassis frame at rest length. */
    anchor: V2
    radius: number
    mass: number
    friction: number
    restitution: number
    /** Share of the drive torque (0 for an undriven wheel). */
    drive: number
}

export interface VehicleConfig {
    name: string
    /** Convex polygons of the body in the chassis frame (x forward, y up), the collision hull. */
    hull: V2[][]
    chassisMass: number
    /** Centre of mass in the chassis frame (lower = harder to flip). */
    centerOfMass: V2
    /** Multiplies the hull's rotational inertia (the hull is hollow; a real body has its mass at the ends). */
    inertiaScale: number
    hullFriction: number
    wheels: WheelConfig[]
    suspension: {
        /** Spring frequency (Box2D soft constraint, on the wheel's effective mass), Hz. */
        frequency: number
        damping: number
        /** Compression (m) past which the spring stiffens to the bump-stop frequency. */
        bumpTravel: number
        bumpFrequency: number
        bumpDamping: number
        /** Extension (m) past which the droop stop stiffens it. */
        droopTravel: number
    }
    engine: {
        /** Peak torque at the wheels, summed over driven wheels. */
        torque: number
        /** Engine power limit at the wheels, watts: the torque falls as 1/speed above the corner speed. */
        power: number
        /** Top wheel speed, as a ground speed, m/s. */
        topSpeed: number
        reverseSpeed: number
        brakeTorque: number
        /** Rolling resistance when coasting, per wheel. */
        coastTorque: number
    }
    /**
     * Lean (air control): a torque toward a target spin rate, tau = clamp(I * gain * (spin - omega), +-I * accel),
     * gas = nose up (counter-clockwise driving right), brake = nose down; on the ground a share of it while a pedal is
     * held and a wheel is off the ground (wheelies, cresting), on top of the engine's own reaction torque.
     */
    lean: {
        /** Target spin, rad/s (one flip in ~1.6 s at 4). */
        spin: number
        /** Gain, 1/s. */
        gain: number
        /** Torque limit as an angular acceleration of the whole car, rad/s^2. */
        accel: number
        /** Share of the limit on the ground (with a wheel unloaded). */
        groundShare: number
        angularDamping: number
    }
    /** Quadratic air drag coefficient, N/(m/s)^2. */
    drag: number
    driver: {
        /** Hip (seat) point in the chassis frame. */
        seat: V2
        torso: {size: V2, offset: V2, mass: number}
        /** Head centre relative to the neck pivot, radius, mass. */
        head: {radius: number, offset: V2, mass: number}
        /** Neck pivot relative to the seat. */
        neck: V2
        /** Seat weld spring (driver sway), Hz and damping. */
        sway: {frequency: number, damping: number}
        /** Neck limits, radians. */
        neckLimit: number
    }
    fuel: {
        /** Seconds a full tank lasts. */
        tankSeconds: number
    }
}

/**
 * The jeep, after the mechanics spec (harness/ref/game/mechanics.md, section 3.4): a stubby open 4x4 like Prime
 * Peaks' and Hill Climb Racing's starter cars. 3.3 m long, 2.3 m wheelbase, 0.42 m wheels, 350 kg body, rear-wheel
 * drive with 900 N m and a 20 m/s (72 km/h) top speed, 5 Hz / 0.7 suspension with -0.20/+0.12 m travel, air control
 * 4 rad/s. The driver's head stands above the windscreen, so a roof landing kills. Upgrades scale these values.
 */
export const JEEP: VehicleConfig = {
    name: 'Jeep',
    hull: [
        // floor pan and sills, nose and tail chamfered
        [[-1.55, -0.16], [1.45, -0.16], [1.72, 0.12], [1.68, 0.4], [-1.6, 0.46], [-1.66, 0.1]],
        // bonnet
        [[0.4, 0.38], [1.68, 0.4], [1.62, 0.6], [0.45, 0.66]],
        // windscreen frame (low enough that the head is the highest point)
        [[0.28, 0.58], [0.45, 0.6], [0.16, 1.04], [0.06, 1.02]],
        // rear tub
        [[-1.6, 0.38], [-0.7, 0.4], [-0.7, 0.72], [-1.58, 0.7]],
    ],
    chassisMass: 350,
    centerOfMass: [0.05, -0.02],
    inertiaScale: 1.1,
    hullFriction: 0.3,
    wheels: [
        {anchor: [-1.15, -0.3], radius: 0.42, mass: 32, friction: 1.2, restitution: 0.1, drive: 1},
        {anchor: [1.15, -0.3], radius: 0.42, mass: 32, friction: 1.2, restitution: 0.1, drive: 0},
    ],
    suspension: {
        frequency: 5,
        damping: 0.7,
        bumpTravel: 0.12,
        bumpFrequency: 14,
        bumpDamping: 1,
        droopTravel: 0.2,
    },
    engine: {
        torque: 900,
        power: 26000,
        topSpeed: 20,
        reverseSpeed: 6,
        brakeTorque: 2500,
        coastTorque: 10,
    },
    lean: {
        spin: 4,
        gain: 8,
        accel: 12,
        groundShare: 0.2,
        angularDamping: 0.05,
    },
    drag: 0.4,
    driver: {
        seat: [-0.36, 0.32],
        torso: {size: [0.34, 0.58], offset: [0.02, 0.3], mass: 36},
        head: {radius: 0.17, offset: [0.02, 0.16], mass: 5},
        neck: [0.04, 0.62],
        sway: {frequency: 6, damping: 0.5},
        neckLimit: 0.44,
    },
    fuel: {
        tankSeconds: 40,
    },
}

/**
 * A monster truck: wheels of 0.72 m on long, soft travel, four-wheel drive with a lot of torque, heavy and slow to
 * turn in the air; it rolls over bumps the jeep bounces on, and thirsts.
 */
export const MONSTER: VehicleConfig = {
    name: 'Monster truck',
    hull: [
        [[-1.7, -0.16], [1.6, -0.16], [1.85, 0.1], [1.82, 0.42], [-1.75, 0.46], [-1.8, 0.1]],
        [[0.5, 0.4], [1.82, 0.42], [1.78, 0.66], [0.55, 0.72]],
        [[0.36, 0.66], [0.52, 0.7], [0.24, 1.08], [0.12, 1.06]],
        [[-1.75, 0.4], [-0.62, 0.42], [-0.62, 0.78], [-1.72, 0.76]],
    ],
    chassisMass: 520,
    centerOfMass: [0.05, -0.05],
    inertiaScale: 1.25,
    hullFriction: 0.3,
    wheels: [
        {anchor: [-1.3, -0.5], radius: 0.72, mass: 55, friction: 1.3, restitution: 0.12, drive: 0.5},
        {anchor: [1.3, -0.5], radius: 0.72, mass: 55, friction: 1.3, restitution: 0.12, drive: 0.5},
    ],
    suspension: {frequency: 3.4, damping: 0.6, bumpTravel: 0.22, bumpFrequency: 12, bumpDamping: 1, droopTravel: 0.3},
    engine: {torque: 1700, power: 36000, topSpeed: 18, reverseSpeed: 6, brakeTorque: 4200, coastTorque: 16},
    lean: {spin: 3, gain: 7, accel: 8, groundShare: 0.15, angularDamping: 0.08},
    drag: 0.6,
    driver: JEEP.driver,
    fuel: {tankSeconds: 34},
}

/**
 * A dune buggy: a light tube frame on small wheels, fast, with the best air control (flips come quickly) and less
 * grip; it skips over bumps and is easy to over-rotate.
 */
export const BUGGY: VehicleConfig = {
    name: 'Dune buggy',
    hull: [
        [[-1.35, -0.12], [1.3, -0.12], [1.55, 0.1], [1.45, 0.3], [-1.3, 0.36], [-1.4, 0.08]],
        [[-0.78, 0.34], [-0.62, 0.34], [-0.56, 0.98], [-0.72, 0.98]],
    ],
    chassisMass: 230,
    centerOfMass: [0, -0.06],
    inertiaScale: 0.95,
    hullFriction: 0.3,
    wheels: [
        {anchor: [-1.0, -0.26], radius: 0.4, mass: 22, friction: 1.05, restitution: 0.12, drive: 1},
        {anchor: [1.05, -0.28], radius: 0.36, mass: 18, friction: 1.05, restitution: 0.12, drive: 0},
    ],
    suspension: {frequency: 3.8, damping: 0.55, bumpTravel: 0.2, bumpFrequency: 12, bumpDamping: 1, droopTravel: 0.28},
    engine: {torque: 760, power: 32000, topSpeed: 27, reverseSpeed: 7, brakeTorque: 2000, coastTorque: 8},
    lean: {spin: 5.6, gain: 9, accel: 20, groundShare: 0.25, angularDamping: 0.04},
    drag: 0.32,
    driver: {...JEEP.driver, seat: [-0.3, 0.26]},
    fuel: {tankSeconds: 36},
}

/**
 * A farm tractor: a huge, grippy rear wheel and a small front one, a heavy body with its weight forward, enormous
 * torque and a low top speed; it climbs anything slowly, barely turns in the air and sips diesel.
 */
export const TRACTOR: VehicleConfig = {
    name: 'Tractor',
    hull: [
        [[-0.9, -0.1], [1.6, -0.1], [1.75, 0.15], [1.7, 0.55], [-0.2, 0.6], [-0.9, 0.3]],
        [[-0.85, 0.42], [-0.7, 0.42], [-0.66, 1.0], [-0.82, 1.0]],
    ],
    chassisMass: 650,
    centerOfMass: [0.2, -0.1],
    inertiaScale: 1.3,
    hullFriction: 0.4,
    wheels: [
        {anchor: [-0.85, -0.18], radius: 0.72, mass: 70, friction: 1.7, restitution: 0.08, drive: 1},
        {anchor: [1.25, -0.34], radius: 0.38, mass: 25, friction: 1.2, restitution: 0.08, drive: 0},
    ],
    suspension: {frequency: 6, damping: 0.8, bumpTravel: 0.08, bumpFrequency: 16, bumpDamping: 1, droopTravel: 0.12},
    engine: {torque: 2600, power: 22000, topSpeed: 11, reverseSpeed: 5, brakeTorque: 5000, coastTorque: 20},
    lean: {spin: 2.4, gain: 6, accel: 6, groundShare: 0.12, angularDamping: 0.1},
    drag: 0.7,
    driver: {...JEEP.driver, seat: [-0.5, 0.42]},
    fuel: {tankSeconds: 60},
}

/** The cars of the garage, by id (the menu's order). */
export const CARS: Record<string, VehicleConfig> = {jeep: JEEP, monster: MONSTER, buggy: BUGGY, tractor: TRACTOR}
