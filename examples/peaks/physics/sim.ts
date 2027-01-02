import {Body, Chain, Contact, Fixture, Vec2, World} from 'planck'
import type {TrackProfile} from '../track/profile.js'
import {JEEP, VehicleConfig, WORLD, WorldConfig} from './config.js'
import {Input, PartData, Vehicle} from './vehicle.js'
import {Bridge, CAT_GROUND} from './bridge.js'

export interface Pose {
    x: number
    y: number
    angle: number
}

export type SimEvent =
    | {type: 'crash', t: number, rotation: number}
    | {type: 'takeoff', t: number}
    | {type: 'land', t: number, airTime: number, rotation: number}

/** Chain vertex spacing and chunk length of the ground, metres. */
export const GROUND_DX = 0.5
export const CHUNK = 40

/** Sample xs of the ground between x0 and x1: a regular grid plus the profile's corners. */
export function groundXs(profile: TrackProfile, x0: number, x1: number, dx = GROUND_DX) {
    const corners = profile.corners(x0, x1)
    const xs: number[] = []
    let ci = 0
    for (let x = x0; x <= x1 + 1e-9; x += dx) {
        while (ci < corners.length && corners[ci] < x - 0.05) xs.push(corners[ci++])
        if (ci < corners.length && Math.abs(corners[ci] - x) <= 0.05) continue
        xs.push(x)
    }
    while (ci < corners.length) xs.push(corners[ci++])
    return xs
}

/**
 * The physics world: fixed 1/120 s steps (deterministic for a given input sequence), the ground streamed in
 * chunks of chain shapes around the car (ghost vertices at the chunk ends, so wheels roll across the seams without
 * a bump), and the car. Rendering reads interpolated poses between the last two steps.
 */
export class Sim {
    readonly world: World
    readonly vehicle: Vehicle
    readonly cfg: WorldConfig
    private _chunks = new Map<number, Body>()
    /** Plank bridges near the car, by the chunk that holds their left end. */
    private _bridgeMap = new Map<number, Bridge[]>()
    private _logs = new Set<object>()
    private _prev = new Map<Body, Pose>()
    private _acc = 0
    /** Interpolation factor between the previous and the current step. */
    alpha = 0
    time = 0
    steps = 0
    readonly events: SimEvent[] = []
    /** Rotation of the chassis since takeoff (radians, positive = counter-clockwise = backflip when driving right). */
    airRotation = 0
    private _wasAir = false
    private _airStart = 0

    constructor(readonly profile: TrackProfile, readonly vcfg: VehicleConfig = JEEP, wcfg: WorldConfig = WORLD, start?: {x: number, angle?: number, drop?: number}) {
        this.cfg = wcfg
        this.world = new World({gravity: Vec2(0, -wcfg.gravity)})
        const x = start?.x ?? profile.startX
        this.ensureGround(x - 60, x + 120)
        // rest the wheels on the ground
        const wheelDrop = -Math.min(...vcfg.wheels.map(w => w.anchor[1] - w.radius))
        const y = Math.max(...vcfg.wheels.map(w => profile.deck?.(x + w.anchor[0]) ?? profile.height(x + w.anchor[0]))) + wheelDrop + 0.05 + (start?.drop ?? 0)
        this.vehicle = new Vehicle(this.world, vcfg, x, y, start?.angle ?? 0)
        if (wcfg.drag) for (const b of this.vehicle.bodies) b.setLinearDamping(wcfg.drag)
        this.world.on('begin-contact', (c: Contact) => this._onContact(c))
        for (const b of this.vehicle.bodies) this._prev.set(b, this._poseNow(b))
    }

    private _onContact(c: Contact) {
        const a = c.getFixtureA().getUserData() as PartData | undefined, b = c.getFixtureB().getUserData() as PartData | undefined
        if (!a || !b) return
        const head = (a.kind === 'head' && b.kind === 'ground') || (b.kind === 'head' && a.kind === 'ground')
        // the head is a sensor: the contact begins when it overlaps the ground
        if (head && !this.vehicle.crashed) this._crashPending = true
    }
    private _crashPending = false

    /** Creates the chain chunks covering [x0, x1] and removes the ones far outside it. */
    ensureGround(x0: number, x1: number) {
        const i0 = Math.floor(x0 / CHUNK), i1 = Math.floor(x1 / CHUNK)
        for (let i = i0; i <= i1; i++) if (!this._chunks.has(i)) {
            this._chunks.set(i, this._makeChunk(i))
            this._makeBridges(i)
            this._makeLogs(i)
        }
        for (const [i, b] of this._chunks) if (i < i0 - 1 || i > i1 + 1) {
            this.world.destroyBody(b)
            this._chunks.delete(i)
            for (const br of this._bridgeMap.get(i) ?? []) {
                for (const p of br.planks) this._prev.delete(p)
                br.destroy()
            }
            this._bridgeMap.delete(i)
        }
    }

    private _makeChunk(i: number) {
        const p = this.profile
        const x0 = i * CHUNK, x1 = x0 + CHUNK
        const xs = groundXs(p, x0, x1)
        const body = this.world.createBody({type: 'static'})
        // one chain per run of the same surface (a stage's ice, oil or mud patches have their own friction)
        const patches = this.cfg.surface?.patches(x0, x1) ?? []
        const cuts = [x0, ...patches.flatMap(q => [q.x0, q.x1]).filter(x => x > x0 && x < x1).sort((a, b) => a - b), x1]
        for (let k = 0; k < cuts.length - 1; k++) {
            const a = cuts[k], b = cuts[k + 1]
            if (b - a < 1e-3) continue
            const run = [a, ...xs.filter(x => x > a + 1e-4 && x < b - 1e-4), b]
            const chain = new Chain(run.map(x => Vec2(x, p.height(x))), false)
            chain.setPrevVertex(Vec2(a - GROUND_DX, p.height(a - GROUND_DX)))
            chain.setNextVertex(Vec2(b + GROUND_DX, p.height(b + GROUND_DX)))
            const patch = patches.find(q => (a + b) / 2 > q.x0 && (a + b) / 2 < q.x1)
            body.createFixture(chain, {friction: patch?.spec.friction ?? this.cfg.groundFriction, restitution: this.cfg.groundRestitution, filterCategoryBits: CAT_GROUND,
                userData: {kind: 'ground'} as PartData} as any)
        }
        return body
    }

    /** The bridges whose left end is in chunk i (built with the chunk, removed with it). */
    private _makeBridges(i: number) {
        const p = this.profile, x0 = i * CHUNK
        const list = p.features(x0, x0 + CHUNK).filter(f => f.kind === 'bridge' && f.x0 >= x0 && f.x0 < x0 + CHUNK)
        if (!list.length) return
        const made = list.map(f => new Bridge(this.world, f.x0, p.height(f.x0), f.x1, p.height(f.x1)))
        for (const br of made) for (const b of br.planks) this._prev.set(b, this._poseNow(b))
        this._bridgeMap.set(i, made)
    }

    /** The logs that start in chunk i: a fixed chain along each one's top (they stay for the run). */
    private _makeLogs(i: number) {
        for (const log of this.profile.logs ?? []) {
            if (this._logs.has(log) || Math.floor(log.x0 / CHUNK) !== i) continue
            this._logs.add(log)
            const pts: Vec2[] = [], n = Math.ceil((log.x1 - log.x0) / 0.4)
            for (let k = 0; k <= n; k++) { const x = log.x0 + (log.x1 - log.x0) * k / n; pts.push(Vec2(x, log.y(x))) }
            // the broken end of a ramp drops straight down
            if (log.spec.ramp) pts.push(Vec2(log.x1 + 0.02, log.y(log.x1) - 0.6))
            this.world.createBody({type: 'static'}).createFixture(new Chain(pts, false), {friction: 0.95, restitution: 0, filterCategoryBits: CAT_GROUND, userData: {kind: 'ground'} as PartData} as any)
        }
    }

    /** The bridges in the world now. */
    get bridges() {
        const out: Bridge[] = []
        for (const l of this._bridgeMap.values()) out.push(...l)
        return out
    }

    private _poseNow(b: Body): Pose {
        const p = b.getPosition()
        return {x: p.x, y: p.y, angle: b.getAngle()}
    }

    /** One fixed step with the given input. */
    step(input: Input, fuel = true) {
        const v = this.vehicle
        for (const [b, p] of this._prev) {
            const q = b.getPosition()
            p.x = q.x; p.y = q.y; p.angle = b.getAngle()
        }
        const cx = v.chassis.getPosition().x
        this.ensureGround(cx - 50, cx + 110)
        v.control(input, this.cfg.dt, fuel)
        this.world.step(this.cfg.dt, this.cfg.velocityIterations, this.cfg.positionIterations)
        v.updateContacts()
        this.time += this.cfg.dt
        this.steps++
        if (this._crashPending && !v.crashed) {
            v.crash()
            this.events.push({type: 'crash', t: this.time, rotation: this.airRotation})
        }
        this._crashPending = false
        // air time and rotation: a takeoff after 0.12 s off the ground, a landing when a wheel touches again
        const air = !v.onGround
        if (air) {
            this.airRotation += v.chassis.getAngularVelocity() * this.cfg.dt
            if (!this._wasAir && v.airTime > 0.12) {
                this._wasAir = true
                this._airStart = this.time - v.airTime
                this.events.push({type: 'takeoff', t: this.time})
            }
        } else {
            if (this._wasAir) this.events.push({type: 'land', t: this.time, airTime: this.time - this._airStart, rotation: this.airRotation})
            this._wasAir = false
            this.airRotation = 0
        }
    }

    /** Advances real time by dt (seconds) in fixed steps; returns the steps taken. */
    advance(dt: number, input: Input | (() => Input), fuel: boolean | (() => boolean) = true, maxSteps = 12) {
        this._acc += Math.min(dt, maxSteps * this.cfg.dt)
        let n = 0
        while (this._acc >= this.cfg.dt) {
            this.step(typeof input === 'function' ? input() : input, typeof fuel === 'function' ? fuel() : fuel)
            this._acc -= this.cfg.dt
            n++
        }
        this.alpha = this._acc / this.cfg.dt
        return n
    }

    /** Interpolated pose of a body for rendering. */
    pose(b: Body, out: Pose = {x: 0, y: 0, angle: 0}) {
        const p = this._prev.get(b)
        const q = b.getPosition(), a = b.getAngle()
        if (!p) { out.x = q.x; out.y = q.y; out.angle = a; return out }
        const t = this.alpha
        out.x = p.x + (q.x - p.x) * t
        out.y = p.y + (q.y - p.y) * t
        out.angle = p.angle + (a - p.angle) * t
        return out
    }

    get chunkCount() {
        return this._chunks.size
    }

    /** Ground fixtures, for debugging. */
    groundFixtures() {
        const out: Fixture[] = []
        for (const b of this._chunks.values()) for (let f = b.getFixtureList(); f; f = f.getNext()) out.push(f)
        return out
    }
}
