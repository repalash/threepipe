import {
    BoxGeometry,
    EntityComponentPlugin,
    IObject3D,
    Material,
    Mesh,
    Object3D,
    PhysicsBodyComponent,
    PhysicsColliderComponent,
} from 'threepipe'

/**
 * A marble machine, as threepipe's core physics components (so any physics plugin runs it): four ramps zig-zagging
 * down, two paddle wheels that sweep the marbles along (kinematic bodies turned by code), a field of pins, a feeder into
 * a lift (a kinematic tray that rises, tips the marbles onto the top ramp and comes back down), a sensor gate that counts
 * the laps, and a sensor over the floor for the marbles that fly off. It is built and animated here, away from the page,
 * so a unit test can run it on every engine.
 */
export interface MarbleRun {
    /** The sensor across the last ramp: a marble through it has done a lap. */
    gate: IObject3D
    /** The sensor over the floor: a marble that left the track. */
    floor: IObject3D
    wheels: IObject3D[]
    lift: IObject3D
    door: IObject3D
    /** Where a stray marble is put back (on the feeder). */
    restart: {x: number, y: number, z: number}
    /** Where new marbles drop in (over the first ramp). */
    spawn: (i: number) => {x: number, y: number, z: number}
    /** Moves the wheels and the lift to time `t` (s). */
    animate: (t: number, wheelSpeed: number) => void
}

export interface MarbleRunMaterials {
    wood: Material
    rail: Material
    metal: Material
    wheel: Material
    /** The side walls of the turns (see through). */
    glass: Material
}

/** The ramps' slope (rise over run) and width; the marbles' radius it is laid out for. */
export const SLOPE = 0.12
export const WIDTH = 1.3
export const MARBLE_RADIUS = 0.15
/** The rails' height over the boards. */
export const RAIL = 0.8

/**
 * Builds the machine. `add` puts an object in the scene (returns it as an IObject3D). Distances in metres; the track
 * runs along x at z = 0.
 */
export function buildMarbleRun(ecp: EntityComponentPlugin, add: (o: Object3D) => IObject3D, m: MarbleRunMaterials): MarbleRun {
    const fixed = (w: number, h: number, d: number, x: number, y: number, z: number, rotZ: number, material: Material, parent?: IObject3D) => {
        const o = add(new Mesh(new BoxGeometry(w, h, d), material))
        o.position.set(x, y, z)
        o.rotation.z = rotZ
        o.castShadow = o.receiveShadow = true
        parent?.add(o)
        ecp.addComponent(o, {type: PhysicsColliderComponent.ComponentType, state: {friction: 0.3, restitution: 0.1}})
        return o
    }
    /**
     * A ramp from (xHigh, yHigh) along x towards xLow, falling SLOPE per metre, with a rail on each side. Its surface is at
     * y on the high end (the board's top). Returns the surface height at an x.
     */
    const ramp = (xHigh: number, yHigh: number, xLow: number) => {
        const len = Math.abs(xHigh - xLow), drop = len * SLOPE
        const a = Math.atan2(xLow > xHigh ? -drop : drop, len)
        const cx = (xHigh + xLow) / 2, cy = yHigh - drop / 2
        const t = 0.2
        // the board, its top at the surface
        fixed(Math.hypot(len, drop), t, WIDTH, cx + Math.sin(a) * t / 2, cy - Math.cos(a) * t / 2, 0, a, m.wood)
        // rails high enough that marbles knocked about in a crowd stay in (0.45 m let them hop out after a lift poured);
        // the front one (+z, the camera's side) of glass, so the marbles show
        for (const z of [-WIDTH / 2 - 0.05, WIDTH / 2 + 0.05]) fixed(Math.hypot(len, drop), RAIL, 0.1, cx - Math.sin(a) * (RAIL / 2 - 0.03), cy + Math.cos(a) * (RAIL / 2 - 0.03), z, a, z > 0 ? m.glass : m.rail)
        return (x: number) => yHigh - Math.abs(x - xHigh) * SLOPE
    }
    /** A wall across the track at x, from y0 to y1 (an end stop). */
    const stop = (x: number, y0: number, y1: number) => fixed(0.15, y1 - y0, WIDTH + 0.2, x, (y0 + y1) / 2, 0, 0, m.rail)

    const gap = 0.9 // the drop at each turn: between a ramp's low end and the stop beyond it
    // Each ramp starts below the end of the one above by a board, a marble and a margin: the lower ramp's high end runs
    // under the upper one's low end, and a smaller gap there (0.23 m, under a marble) stopped every marble at the turn.
    // At the first two turns a paddle wheel sits in the drop, so those are higher: the marbles fall onto its top and it
    // throws them back the other way, onto the ramp below (wheels on a ramp, sweeping along it, held the marbles back:
    // their blade tips hit the marbles' tops and pushed them uphill).
    const turn = 0.2 + 2 * MARBLE_RADIUS + 0.45
    const wheelRadius = 0.55, wheelClear = 2 * MARBLE_RADIUS + 0.15
    const wheelTurn = 0.2 + wheelClear + 2 * wheelRadius + 0.35
    const low = (xHigh: number, yHigh: number, xLow: number) => yHigh - Math.abs(xHigh - xLow) * SLOPE
    // R1 from the lift's top (left) to the right, R2 back, R3 right, R4 back
    const y1 = 15, y2 = low(-7.1, y1, 5.4) - wheelTurn, y3 = low(6.7, y2, -5.4) - wheelTurn, y4 = low(-6.7, y3, 5.4) - turn
    const r1 = ramp(-7.1, y1, 5.4)
    const r2 = ramp(6.7, y2, -5.4)
    const r3 = ramp(-6.7, y3, 5.4)
    const r4 = ramp(6.7, y4, -5.4)
    const above = 2 * MARBLE_RADIUS + 0.12
    // At the wheel turns one wall beyond the lower ramp's high end stops both; at the last turn a stop beyond the low end
    // (its bottom clears the ramp below) and one at the high end
    stop(6.85, r2(6.7) - 0.1, r1(5.4) + 1.2)
    stop(-6.85, r3(-6.7) - 0.1, r2(-5.4) + 1.2)
    stop(5.4 + gap, r4(5.4 + gap) + above, r3(5.4) + 1.2)
    stop(6.85, r4(6.7) - 0.1, r4(6.7) + 1)

    // Glass walls on both sides of each turn, from the ramp below to over the one above: a marble that a blade or another
    // marble knocks sideways in the drop (2 m and more) would clear the ramps' rails
    const sides = (x0: number, x1: number, bottom: number, top: number) => {
        for (const z of [-WIDTH / 2 - 0.12, WIDTH / 2 + 0.12]) fixed(Math.abs(x1 - x0), top - bottom, 0.04, (x0 + x1) / 2, (bottom + top) / 2, z, 0, m.glass)
    }
    sides(4.8, 6.9, r2(6.9) - 0.1, r1(4.8) + 0.9)
    sides(-6.9, -4.8, r3(-6.9) - 0.1, r2(-4.8) + 0.9)
    sides(4.8, 6.9, r4(6.9) - 0.1, r3(4.8) + 0.9)

    // the paddle wheels in the first two drops, over the ramps below with room for a marble under them
    const wheel = (x: number, surface: (x: number) => number, name: string) => {
        const w = add(new Object3D())
        w.name = name
        w.position.set(x, surface(x) + wheelClear + wheelRadius, 0)
        for (let i = 0; i < 3; i++) fixed(2 * wheelRadius, 0.1, WIDTH - 0.15, 0, 0, 0, i * Math.PI / 3, m.wheel, w)
        ecp.addComponent(w, {type: PhysicsBodyComponent.ComponentType, state: {type: 'kinematic'}})
        return w
    }
    // past the upper ramp's end and clear of the wall: a blade passing under the board's end or through the wall (a
    // kinematic body passes through a fixed one) crushed the marbles between them and shot them off the track
    const wheelX = 6.85 - 0.075 - 0.06 - wheelRadius
    const w1 = wheel(wheelX, r2, 'Paddle wheel 1')
    const w2 = wheel(-wheelX, r3, 'Paddle wheel 2')

    // the feeder: from under R4's low end down to the lift's tray at the bottom
    const feederHigh = r4(-5.4) - turn, feederAt = (x: number) => feederHigh - (-4.9 - x) * 0.14
    const fLen = 2.25, fDrop = fLen * 0.14, fa = Math.atan2(fDrop, fLen)
    fixed(Math.hypot(fLen, fDrop), 0.2, WIDTH, -4.9 - fLen / 2 + Math.sin(fa) * 0.1, feederHigh - fDrop / 2 - Math.cos(fa) * 0.1, 0, fa, m.wood)
    for (const z of [-WIDTH / 2 - 0.05, WIDTH / 2 + 0.05]) fixed(Math.hypot(fLen, fDrop), 0.45, 0.1, -4.9 - fLen / 2 - Math.sin(fa) * 0.2, feederHigh - fDrop / 2 + Math.cos(fa) * 0.2, z, fa, m.rail)
    stop(-5.4 - gap, feederAt(-5.4 - gap) + above, r4(-5.4) + 1.2)
    // the gate: a sensor across the middle of the last ramp, where the marbles always roll through (on the feeder, where
    // they queue for the lift, they went in and out of it and counted twice)
    const gate = fixed(0.3, 0.5, WIDTH, -1, r4(-1) + 0.25, 0, Math.atan(SLOPE), m.metal)
    gate.visible = false
    EntityComponentPlugin.GetComponent(gate, PhysicsColliderComponent)!.sensor = true

    // the lift: a tray with lips on three sides (open to the right), a kinematic body moved by animate()
    const shaftX = -7.95, trayW = 1.3, bottom = feederAt(-7.15) - 0.2, top = r1(-7.1) + 0.3
    const lift = add(new Object3D())
    lift.name = 'Lift'
    lift.position.set(shaftX, bottom, 0)
    fixed(trayW, 0.1, WIDTH, 0, -0.05, 0, 0, m.metal, lift)
    fixed(0.1, 0.4, WIDTH, -trayW / 2, 0.15, 0, 0, m.metal, lift)
    for (const z of [-WIDTH / 2, WIDTH / 2]) fixed(trayW, 0.4, 0.1, 0, 0.15, z, 0, m.metal, lift)
    ecp.addComponent(lift, {type: PhysicsBodyComponent.ComponentType, state: {type: 'kinematic'}})
    // the door at the end of the feeder: closed (up) while the tray is away, so the marbles queue on the feeder instead of
    // falling into the empty shaft; open (sunk under the feeder) while it waits at the bottom. It rises from below, easing:
    // a door that jumped down onto the queue in one step pushed with the speed of the jump and threw marbles out
    const doorClosed = feederAt(-7.2) + 0.25, doorOpen = doorClosed - 0.55
    const door = fixed(0.08, 0.5, WIDTH, -7.22, doorClosed, 0, 0, m.metal)
    ecp.addComponent(door, {type: PhysicsBodyComponent.ComponentType, state: {type: 'kinematic'}})
    // a back wall of the shaft, so a tray tipping marbles has them land on R1
    fixed(0.1, top - bottom + 1.5, WIDTH + 0.2, shaftX - trayW / 2 - 0.15, (top + bottom) / 2 + 0.5, 0, 0, m.rail)

    // the floor sensor
    const floor = fixed(60, 0.3, 60, 0, 0.15, 0, 0, m.wood)
    floor.visible = false
    EntityComponentPlugin.GetComponent(floor, PhysicsColliderComponent)!.sensor = true

    const ease = (u: number) => u < 0 ? 0 : u > 1 ? 1 : u * u * (3 - 2 * u)
    // one lift cycle: wait at the bottom, rise, tip right to pour, level, go down
    const phases = [2.2, 2.6, 0.6, 1.0, 0.5, 2.1]
    const cycle = phases.reduce((a, b) => a + b, 0)
    const holdTilt = 0.1, pourTilt = -0.5
    const animate = (t: number, wheelSpeed: number) => {
        // the wheels' tops move the way the ramp below runs: R2 to -x (counter-clockwise seen from +z), R3 to +x
        w1.rotation.z = wheelSpeed * t
        w2.rotation.z = -wheelSpeed * t
        let u = t % cycle, y = bottom, tilt = holdTilt
        const [wait, rise, tip, pour, level] = phases
        if (u < wait) {
            y = bottom
        } else if ((u -= wait) < rise) {
            y = bottom + (top - bottom) * ease(u / rise)
        } else if ((u -= rise) < tip) {
            y = top
            tilt = holdTilt + (pourTilt - holdTilt) * ease(u / tip)
        } else if ((u -= tip) < pour) {
            y = top
            tilt = pourTilt
        } else if ((u -= pour) < level) {
            y = top
            tilt = pourTilt + (holdTilt - pourTilt) * ease(u / level)
        } else {
            u -= level
            y = top - (top - bottom) * ease(u / phases[5])
        }
        lift.position.y = y
        lift.rotation.z = tilt
        // open while the tray waits: sinks after it arrives, rises before it leaves (0.4 s each way)
        const at = t % cycle
        const open = Math.min(ease((at - 0.1) / 0.4), ease((wait - 0.2 - at) / 0.4))
        door.position.y = doorClosed + (doorOpen - doorClosed) * open
    }
    animate(0, 0)

    return {
        gate, floor, wheels: [w1, w2], lift, door,
        restart: {x: -5.2, y: feederHigh + 0.4, z: 0},
        spawn: (i: number) => ({x: -6.4 + (i % 4) * 0.3, y: r1(-6.4) + 0.5 + Math.floor(i / 4) * 0.35, z: (i * 0.37) % 0.8 - 0.4}),
        animate,
    }
}
