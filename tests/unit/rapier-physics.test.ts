/**
 * @threepipe/rapier, the plain three.js entry: the fixed-step world (ported from the wreck-arena game's physics tests:
 * rest height, no tunnelling, a pile settles and sleeps, determinism, impacts, even drawn time) and the binding loop
 * (interpolation between steps, sleeping bodies not rewritten, a zero-time frame changes nothing, parents).
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import {BoxGeometry, BufferGeometry, CapsuleGeometry, CylinderGeometry, Group, Mesh, Object3D, Quaternion, SphereGeometry, Vector3} from 'three'
import {createFixedColliders, geometryColliderDesc, Impact, RapierDebugView, RapierPhysics, signedVolume, worldTriangles} from '../../plugins/rapier/src'

const H = 1 / 120

beforeAll(async() => {
    await RAPIER.init()
})

/** A flat ground (a big fixed box with its top at y = 0) and a ramp as a fixed triangle mesh. */
function addGroundAndRamp(physics: RapierPhysics) {
    physics.addFixedBox({x: 200, y: 1, z: 200}, {x: 0, y: -1, z: 0}, undefined, {friction: 0.85})
    // a 6 m long, 8 m wide kicker rising 1.3 m along +x, centred at x = 20
    const HT = 1.3, W = 4
    const v = new Float32Array([
        17, 0, -W, 23, 0, -W, 23, HT, -W,
        17, 0, W, 23, 0, W, 23, HT, W,
    ])
    // wound outward: an inside-out mesh pushes resting bodies the wrong way and they never sleep
    const idx = new Uint32Array([0, 2, 1, 3, 4, 5, 0, 4, 3, 0, 1, 4, 1, 5, 4, 1, 2, 5, 0, 5, 2, 0, 3, 5])
    expect(signedVolume(v, idx)).toBeGreaterThan(0)
    physics.addFixedTrimesh(v, idx, {friction: 0.8})
}

function seeded(seed: number) {
    let a = seed >>> 0
    return () => {
        a = a + 0x6D2B79F5 >>> 0
        let t = a
        t = Math.imul(t ^ t >>> 15, t | 1)
        t ^= t + Math.imul(t ^ t >>> 7, t | 61)
        return ((t ^ t >>> 14) >>> 0) / 4294967296
    }
}

/** Drops `n` boxes and balls over the ground and the ramp, steps `seconds`, returns the final state. */
function pileRun(n: number, seconds: number) {
    const physics = new RapierPhysics(RAPIER)
    addGroundAndRamp(physics)
    const r = seeded(7)
    for (let i = 0; i < n; i++) {
        const position = {x: 10 + r() * 20, y: 2 + r() * 12, z: (r() - 0.5) * 12}
        if (r() < 0.7) {
            const s = 0.4 + r() * 0.5
            physics.addBox({x: s, y: s, z: s}, {position}, {density: 120})
        } else physics.addBall(0.3 + r() * 0.3, {position}, {density: 120})
    }
    const steps = Math.round(seconds / H)
    let allAsleepAt = -1, worstMs = 0, settleMs = 0
    for (let i = 0; i < steps; i++) {
        const t0 = performance.now()
        physics.step()
        const ms = performance.now() - t0
        if (i < 240) settleMs += ms
        worstMs = Math.max(worstMs, ms)
        if (allAsleepAt < 0 && i % 30 === 0 && physics.awakeCount() === 0) allAsleepAt = i
    }
    let nan = 0, below = 0
    physics.world.forEachRigidBody(b => {
        if (!b.isDynamic()) return
        const t = b.translation()
        if (!Number.isFinite(t.x + t.y + t.z)) nan++
        if (t.y < -0.05) below++
    })
    const out = {hash: physics.stateHash(), awake: physics.awakeCount(), nan, below, allAsleepAt, settleMs: settleMs / 240, worstMs}
    physics.free()
    return out
}

describe('RapierPhysics world', () => {
    test('a tested Rapier minor whose pipeline step takes other arguments gets the public World.step', () => {
        // a 0.21.x patch could change the internal step's arguments: the direct step needs its 13
        const proto = Object.getPrototypeOf(new RAPIER.World({x: 0, y: 0, z: 0}).physicsPipeline)
        const step = proto.step
        try {
            proto.step = function(this: unknown, ...args: unknown[]) { return step.apply(this, args) } // length 0
            const physics = new RapierPhysics(RAPIER)
            expect((physics as any)._directStep).toBe(false)
            const {body} = physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {position: {x: 0, y: 2, z: 0}})
            for (let i = 0; i < 30; i++) physics.step()
            expect(body.translation().y).toBeLessThan(2)
            physics.free()
        } finally { proto.step = step }
        const tested = new RapierPhysics(RAPIER)
        expect((tested as any)._directStep).toBe(true)
        tested.free()
    })

    test('an untested Rapier version gets the public World.step and a warning, and still simulates', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const physics = new RapierPhysics({...RAPIER, version: () => '0.99.0'} as typeof RAPIER)
        expect(warn).toHaveBeenCalledTimes(1)
        warn.mockRestore()
        expect((physics as any)._directStep).toBe(false)
        const tested = new RapierPhysics(RAPIER)
        expect((tested as any)._directStep).toBe(true)
        tested.free()
        addGroundAndRamp(physics)
        const {body} = physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {position: {x: 0, y: 5, z: 0}}, {density: 300})
        for (let i = 0; i < 240; i++) physics.step()
        expect(body.translation().y).toBeCloseTo(0.5, 1)
        physics.free()
    })

    test('a throwing hook or listener does not stop the world or the others, and is reported once', () => {
        const physics = new RapierPhysics(RAPIER)
        let after = 0
        physics.afterStep.push(() => { throw new Error('broken hook') })
        physics.afterStep.push(() => { after++ })
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        for (let i = 0; i < 10; i++) physics.step()
        expect(error).toHaveBeenCalledTimes(1)
        error.mockRestore()
        expect(after).toBe(10)
        expect(physics.steps).toBe(10)
        physics.free()
    })

    test('a box lands, rests at its half height and sleeps', () => {
        const physics = new RapierPhysics(RAPIER)
        addGroundAndRamp(physics)
        const {body} = physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {position: {x: 0, y: 5, z: 0}}, {density: 300})
        let sleptAt = -1
        for (let i = 0; i < 600; i++) {
            physics.step()
            if (sleptAt < 0 && body.isSleeping()) sleptAt = i
        }
        const y = body.translation().y
        expect(Math.abs(y - 0.5)).toBeLessThan(0.02)
        expect(sleptAt).toBeGreaterThan(0)
        physics.free()
    })

    test('a fast ball does not tunnel through a thin fixed wall', () => {
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        // a wall 4 cm thick at x = 10, as a triangle mesh (two quads)
        const v = new Float32Array([10, -5, -5, 10, 5, -5, 10, 5, 5, 10, -5, 5, 10.04, -5, -5, 10.04, 5, -5, 10.04, 5, 5, 10.04, -5, 5])
        const idx = new Uint32Array([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6])
        physics.addFixedTrimesh(v, idx)
        let passed = 0
        for (const speed of [30, 60, 120]) {
            const {body} = physics.addBall(0.1, {position: {x: 0, y: 0, z: speed / 100}, linearVelocity: {x: speed, y: 0, z: 0}}, {density: 1000})
            for (let i = 0; i < 240; i++) physics.step()
            if (body.translation().x > 10.04) passed++
            physics.removeBody(body)
        }
        expect(passed).toBe(0)
        physics.free()
    })

    test('CCD stops a fast ball tunnelling through a thin dynamic plate (and without CCD it tunnels)', () => {
        const run = (ccd: boolean) => {
            const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
            // a 4 cm plate, dynamic and heavy, at x = 10; the ball moves 1 m per step at 120 m/s, from x = 0.5: it is at
            // 9.5 then 10.5, never touching the plate at a step
            physics.addBox({x: 0.02, y: 2, z: 2}, {position: {x: 10, y: 0, z: 0}}, {density: 5000})
            const {body} = physics.addBall(0.1, {position: {x: 0.5, y: 0, z: 0}, linearVelocity: {x: 120, y: 0, z: 0}, ccd}, {density: 1000})
            for (let i = 0; i < 60; i++) physics.step()
            const x = body.translation().x
            physics.free()
            return x
        }
        expect(run(true)).toBeLessThan(10)
        expect(run(false)).toBeGreaterThan(10.02)
    })

    test('contact filters: a pair dropped by a filter has no contacts (the CCD skips it too); kept, it collides', () => {
        const run = (drop: boolean) => {
            const physics = new RapierPhysics(RAPIER)
            // a ground without a body, and a fast CCD ball through a thin dynamic plate (as in the CCD test above)
            physics.addFixedBox({x: 20, y: 1, z: 20}, {x: 0, y: -1, z: 0})
            physics.addBox({x: 0.02, y: 2, z: 2}, {position: {x: 10, y: 3, z: 0}, gravityScale: 0}, {density: 5000})
            const box = physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {position: {x: 0, y: 2, z: 0}})
            const ball = physics.addBall(0.1, {position: {x: 0.5, y: 3, z: 0}, linearVelocity: {x: 120, y: 0, z: 0}, gravityScale: 0, ccd: true}, {density: 1000})
            for (const c of [box.collider, ball.collider]) c.setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS)
            const seen: (number | null)[][] = []
            physics.contactFilters.push((c1, c2, b1, b2) => {
                seen.push([c1, c2, b1, b2])
                return !drop
            })
            for (let i = 0; i < 120; i++) physics.step()
            const out = {boxY: box.body.translation().y, ballX: ball.body.translation().x, seen}
            physics.free()
            return out
        }
        const kept = run(false), dropped = run(true)
        // kept: the box rests on the ground, the ball stops at the plate
        expect(kept.boxY).toBeCloseTo(0.5, 1)
        expect(kept.ballX).toBeLessThan(10)
        // dropped: both pass through
        expect(dropped.boxY).toBeLessThan(-1)
        expect(dropped.ballX).toBeGreaterThan(10.02)
        // asked with the colliders' and bodies' handles, null for a collider without a body
        expect(kept.seen.some(s => s.includes(null))).toBe(true)
        // no filter: every pair is kept (rapier.js fails on a collider with active hooks in a step without hooks)
        const physics = new RapierPhysics(RAPIER)
        physics.addFixedBox({x: 20, y: 1, z: 20}, {x: 0, y: -1, z: 0})
        const box = physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {position: {x: 0, y: 2, z: 0}})
        box.collider.setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS)
        for (let i = 0; i < 120; i++) physics.step()
        expect(box.body.translation().y).toBeCloseTo(0.5, 1)
        physics.free()
    })

    test('a pile of 300 bodies settles (no NaN, none below the ground, all asleep) and is deterministic', () => {
        const a = pileRun(300, 20)
        console.log(`pile: all asleep after ${(a.allAsleepAt * H).toFixed(1)} s, ${a.settleMs.toFixed(2)} ms per step while settling, worst ${a.worstMs.toFixed(2)} ms`)
        expect(a.nan).toBe(0)
        expect(a.below).toBe(0)
        expect(a.awake).toBe(0)
        const b = pileRun(300, 20)
        expect(b.hash).toBe(a.hash)
    }, 120_000)

    test('impact events: a heavy box dropped from 5 m reports an impact near m v / dt, with point and normal', () => {
        const physics = new RapierPhysics(RAPIER)
        addGroundAndRamp(physics)
        const impacts: Impact[] = []
        physics.onImpact(e => impacts.push(e))
        const mass = 1000
        const {body} = physics.addBox({x: 1, y: 0.5, z: 2}, {position: {x: 0, y: 5.5, z: 0}}, {mass, impactThreshold: 20000})
        for (let i = 0; i < 300; i++) physics.step()
        expect(impacts.length).toBeGreaterThan(0)
        const peak = impacts.reduce((m, e) => e.totalForce > m.totalForce ? e : m)
        const expected = mass * Math.sqrt(2 * 9.81 * 5) / H // if stopped within one step
        expect(peak.totalForce).toBeGreaterThan(expected * 0.2)
        expect(peak.totalForce).toBeLessThan(expected * 3)
        expect(peak.impulse).toBeCloseTo(peak.totalForce * H, 6)
        // the contact is at the ground, under the box, and the normal is vertical
        expect(Math.abs(peak.point.y)).toBeLessThan(0.05)
        expect(Math.abs(peak.point.x)).toBeLessThan(1.01)
        expect(Math.abs(peak.point.z)).toBeLessThan(2.01)
        expect(Math.abs(Math.abs(peak.normal.y) - 1)).toBeLessThan(1e-3)
        // the normal points from collider1 to collider2: towards the box when collider2 is the box
        const boxIs2 = peak.body2 === body
        expect(Math.sign(peak.normal.y)).toBe(boxIs2 ? 1 : -1)
        expect(peak.body1 === body || peak.body2 === body).toBe(true)
        physics.free()
    })

    test('impactContacts off: the same impacts with their forces, no point or normal', () => {
        const drop = (impactContacts: boolean) => {
            const physics = new RapierPhysics(RAPIER, {impactContacts})
            addGroundAndRamp(physics)
            const impacts: Impact[] = []
            physics.onImpact(e => impacts.push(e))
            physics.addBox({x: 1, y: 0.5, z: 2}, {position: {x: 0, y: 5.5, z: 0}}, {mass: 1000, impactThreshold: 20000})
            for (let i = 0; i < 300; i++) physics.step()
            const hash = physics.stateHash()
            physics.free()
            return {impacts, hash}
        }
        const on = drop(true), off = drop(false)
        expect(off.impacts.length).toBe(on.impacts.length)
        expect(off.impacts.length).toBeGreaterThan(0)
        expect(off.impacts.map(e => e.totalForce)).toEqual(on.impacts.map(e => e.totalForce))
        expect(off.impacts.map(e => e.impulse)).toEqual(on.impacts.map(e => e.impulse))
        expect(off.hash).toBe(on.hash) // the query changes nothing in the world
        for (const e of off.impacts) {
            expect(e.point).toEqual({x: 0, y: 0, z: 0})
            expect(e.normal).toEqual({x: 0, y: 0, z: 0})
        }
        expect(on.impacts.some(e => e.normal.y !== 0)).toBe(true)
    })

    test('drawn time advances by the frame time at 30 fps (no step dropped or doubled)', () => {
        const physics = new RapierPhysics(RAPIER)
        let prev = -1, worst = 0, seed = 7
        const rnd = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647 }
        for (let i = 0; i < 600; i++) {
            const dt = 1 / 30 * (1 + (rnd() - 0.5) * 0.002) // +-0.1 % timer noise
            const {alpha} = physics.advance(dt)
            const t = (physics.steps - 1 + alpha) * H
            if (prev >= 0) worst = Math.max(worst, Math.abs(t - prev - dt) * 1000)
            prev = t
        }
        expect(worst).toBeLessThan(0.5)
        physics.free()
    })

    test('drawn time advances by the frame time at low, uneven fps (30-100 ms frames)', () => {
        const physics = new RapierPhysics(RAPIER)
        let prev = -1, worst = 0, seed = 11
        const rnd = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647 }
        for (let i = 0; i < 600; i++) {
            const dt = 0.03 + 0.07 * rnd()
            const {alpha} = physics.advance(dt)
            const t = (physics.steps - 1 + alpha) * H
            if (prev >= 0) worst = Math.max(worst, Math.abs(t - prev - dt) * 1000)
            prev = t
        }
        expect(worst).toBeLessThan(0.5)
        physics.free()
    })

    test('the step rate and the per-frame step cap', () => {
        const physics = new RapierPhysics(RAPIER, {stepRate: 60, maxStepsPerFrame: 3})
        expect(physics.dt).toBeCloseTo(1 / 60)
        expect(physics.world.timestep).toBeCloseTo(1 / 60)
        expect(physics.advance(1).steps).toBe(3) // capped, the extra time dropped
        expect(physics.advance(1 / 60).steps).toBe(1)
        physics.free()
    })
})

/** An object that counts its matrix updates. */
function counted() {
    const o = new Object3D() as Object3D & {writes: number}
    o.writes = 0
    const update = o.updateMatrix.bind(o)
    o.updateMatrix = () => { o.writes++; update() }
    return o
}

describe('RapierPhysics bindings', () => {
    test('objects are drawn between the last two steps (interpolation)', () => {
        const physics = new RapierPhysics(RAPIER)
        const {body} = physics.addBall(0.5, {position: {x: 0, y: 10, z: 0}, angularVelocity: {x: 0, y: 0, z: 5}, angularDamping: 0, linearDamping: 0})
        const o = counted()
        physics.bind(o, body)
        expect(o.position.y).toBe(10)
        // three frames of 1.5 steps: 1, 2 (1 + the carried half), 1 steps; alpha 0.5, 0, 0.5
        let prevY = body.translation().y
        for (let f = 0; f < 3; f++) {
            const before = physics.steps
            const startY = prevY
            expect(physics.update(1.5 * H)).toBe(true)
            const steps = physics.steps - before
            const b = physics.bindingOf(o)!
            const cur = body.translation(), r = body.rotation()
            // the binding's start pose is the pose before the frame's last step
            expect(b.prevPos.y).toBeLessThanOrEqual(startY)
            const expectY = b.prevPos.y + (cur.y - b.prevPos.y) * physics.alpha
            expect(o.position.y).toBeCloseTo(expectY, 6)
            const q = new Quaternion().slerpQuaternions(b.prevRot, new Quaternion(r.x, r.y, r.z, r.w), physics.alpha)
            expect(o.quaternion.angleTo(q)).toBeLessThan(1e-5)
            expect(o.matrix.elements[13]).toBeCloseTo(o.position.y, 6)
            expect(steps).toBe(f === 1 ? 2 : 1)
            expect(physics.alpha).toBeCloseTo(f === 1 ? 0 : 0.5, 6)
            prevY = cur.y
        }
        // drawn between the last two steps: below the previous pose, above the current one (falling)
        const b = physics.bindingOf(o)!
        expect(o.position.y).toBeLessThan(b.prevPos.y)
        expect(o.position.y).toBeGreaterThan(body.translation().y)
        physics.free()
    })

    test('storePosesEveryStep: a beforeStep hook reads each pose the last step left, a body asleep included', () => {
        const physics = new RapierPhysics(RAPIER, {storePosesEveryStep: true})
        addGroundAndRamp(physics)
        const falling = physics.addBall(0.5, {position: {x: 5, y: 10, z: 0}}).body
        // a box just above the ground: it lands and falls asleep within a frame of 12 steps at some point
        const resting = physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {position: {x: 0, y: 0.52, z: 0}}).body
        // a box placed asleep on the ground: its first contact wakes it, it moves in that step (the solver settles it
        // into the ground), and placeAsleep puts it back to sleep after the step: asleep in a pose the step changed
        const placed = physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {position: {x: -5, y: 0.5, z: 0}, sleeping: true}).body
        const a = counted(), b = counted(), c = counted()
        physics.bind(a, falling)
        physics.bind(b, resting)
        physics.bind(c, placed)
        const placedStart = placed.translation().y
        const after = new Map<object, {x: number, y: number, z: number, w: number}>()
        let checked = 0, checkedAsleep = 0
        physics.afterStep.push(() => {
            for (const [o, body] of [[a, falling], [b, resting], [c, placed]] as const) {
                const t = body.translation(), r = body.rotation()
                after.set(o, {x: t.x, y: t.y, z: t.z, w: r.w})
            }
        })
        physics.beforeStep.push(() => {
            for (const binding of physics.bindings) {
                const p = after.get(binding.object)
                if (!p) continue
                expect(binding.prevPos.x).toBe(p.x)
                expect(binding.prevPos.y).toBe(p.y)
                expect(binding.prevPos.z).toBe(p.z)
                expect(binding.prevRot.w).toBe(p.w)
                checked++
                if (binding.body.isSleeping()) checkedAsleep++
            }
        })
        // frames of 12 steps: most steps are not a frame's last
        for (let f = 0; f < 60; f++) physics.update(12 * H)
        expect(resting.isSleeping()).toBe(true)
        expect(placed.isSleeping()).toBe(true)
        expect(placed.translation().y).not.toBe(placedStart) // the case: it moved in the step that woke it
        expect(checked).toBeGreaterThan(1000)
        expect(checkedAsleep).toBeGreaterThan(10)
        physics.free()
    })

    test('the last frame\'s step cap and budget', () => {
        const physics = new RapierPhysics(RAPIER)
        physics.update(1 / 60)
        expect(physics.lastCap).toBe(RapierPhysics.MAX_STEPS_PER_FRAME)
        expect(physics.lastBudgetMs).toBe(Infinity)
        physics.budget = true
        physics.stepCost = 4 // ms a step: a 60 fps frame's budget (8.33 ms) fits 2
        physics.update(1 / 60)
        expect(physics.lastBudgetMs).toBeCloseTo(1000 / 120, 6)
        expect(physics.lastCap).toBe(2)
        physics.free()
    })

    test('a frame with no time in it changes nothing (the clock hook)', () => {
        const physics = new RapierPhysics(RAPIER)
        const {body} = physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {position: {x: 0, y: 10, z: 0}})
        const o = counted()
        physics.bind(o, body)
        physics.update(1 / 60)
        let frameStep = 0
        physics.clock = () => frameStep
        const steps = physics.steps, y = o.position.y, writes = o.writes, bodyY = body.translation().y
        for (let i = 0; i < 10; i++) expect(physics.update(1 / 60)).toBe(false) // the frame time is ignored, the clock says 0
        expect(physics.steps).toBe(steps)
        expect(o.position.y).toBe(y)
        expect(o.writes).toBe(writes)
        expect(body.translation().y).toBe(bodyY)
        expect(physics.frameDelta).toBe(0)
        expect(physics.frameTime).toBe(0)
        frameStep = 1 / 30 // one recorded video frame
        expect(physics.update(1 / 60)).toBe(true)
        expect(physics.steps).toBe(steps + 4)
        expect(physics.frameTime).toBeCloseTo(1 / 30, 9)
        physics.free()
    })

    test('a body that falls asleep gets its final pose once; sleeping bodies are not rewritten; a resting scene reports no motion', () => {
        const physics = new RapierPhysics(RAPIER)
        addGroundAndRamp(physics)
        const objects: (Object3D & {writes: number})[] = []
        for (let i = 0; i < 20; i++) {
            const o = counted()
            const {body} = physics.addBox({x: 0.3, y: 0.3, z: 0.3}, {position: {x: (i % 5) * 1.2, y: 1 + Math.floor(i / 5) * 0.8, z: 0}})
            physics.bind(o, body)
            objects.push(o)
        }
        let frames = 0, lastMoved = -1
        while (frames < 60 * 30) {
            if (physics.update(1 / 60)) lastMoved = frames
            frames++
            if (physics.awakeCount() === 0 && frames - lastMoved > 2) break
        }
        expect(physics.awakeCount()).toBe(0)
        // the final poses are the bodies' poses
        for (const o of objects) {
            const t = physics.bodyOf(o)!.translation()
            expect(o.position.distanceTo(new Vector3(t.x, t.y, t.z))).toBeLessThan(1e-6)
        }
        // asleep: further frames write nothing and report no motion
        const writes = objects.map(o => o.writes)
        objects[0].position.set(100, 100, 100) // not overwritten while its body sleeps
        for (let i = 0; i < 120; i++) expect(physics.update(1 / 60)).toBe(false)
        expect(objects.map(o => o.writes)).toEqual(writes)
        expect(objects[0].position.x).toBe(100)
        expect(physics.awakeBound).toBe(0)
        // waking one body: only its object is written again
        physics.snap(objects[0])
        const b1 = physics.bodyOf(objects[1])!
        b1.applyImpulse({x: 0, y: 5, z: 0}, true)
        expect(physics.update(1 / 60)).toBe(true)
        expect(objects[1].writes).toBeGreaterThan(writes[1])
        expect(objects[10].writes).toBe(writes[10])
        physics.free()
    })

    test('an object under a transformed parent gets its local pose through the parent', () => {
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        const parent = new Group()
        parent.position.set(5, 1, -2)
        parent.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 3)
        parent.scale.setScalar(2)
        const o = new Object3D()
        parent.add(o)
        const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.7)
        const {body} = physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {position: {x: 1, y: 2, z: 3}, rotation: q, linearVelocity: {x: 1, y: 0, z: 0}})
        physics.bind(o, body)
        physics.update(0.25)
        o.updateWorldMatrix(true, false)
        const wp = new Vector3(), wq = new Quaternion(), ws = new Vector3()
        o.matrixWorld.decompose(wp, wq, ws)
        const b = physics.bindingOf(o)!
        const t = body.translation(), r = body.rotation()
        const exp = new Vector3().lerpVectors(b.prevPos, new Vector3(t.x, t.y, t.z), physics.alpha)
        expect(wp.distanceTo(exp)).toBeLessThan(1e-5)
        expect(wq.angleTo(new Quaternion(r.x, r.y, r.z, r.w))).toBeLessThan(1e-4)
        physics.free()
    })

    test('a resting body under a driven parent that moves once, the frame after it settled, stays where its body is', () => {
        const physics = new RapierPhysics(RAPIER, {gravity: {x: 0, y: 0, z: 0}})
        const parent = new Object3D()
        const {body: kin} = physics.addBox({x: 1, y: 0.1, z: 1}, {type: 'kinematic', position: {x: 0, y: 0, z: 0}})
        physics.drive(parent, kin)
        const child = new Object3D()
        child.position.set(0, 2, 0)
        parent.add(child)
        const {body} = physics.addBox({x: 0.2, y: 0.2, z: 0.2}, {type: 'fixed', position: {x: 0, y: 2, z: 0}})
        physics.bind(child, body)
        // the frame it settles
        physics.update(1 / 60)
        // the parent moves once, then stops: the child's local pose follows so its world pose stays the body's
        parent.position.x = 3
        parent.updateMatrixWorld(true)
        physics.update(1 / 60)
        physics.update(1 / 60)
        const wp = new Vector3()
        child.getWorldPosition(wp)
        expect(wp.x).toBeCloseTo(0, 5)
        expect(wp.y).toBeCloseTo(2, 5)
        physics.free()
    })

    test('drive: an object moves a kinematic body over the frame\'s steps, which lifts a box resting on it', () => {
        const physics = new RapierPhysics(RAPIER)
        const platform = new Object3D()
        const {body: kin} = physics.addBox({x: 2, y: 0.25, z: 2}, {type: 'kinematic', position: {x: 0, y: 0, z: 0}})
        physics.drive(platform, kin)
        const {body: box} = physics.addBox({x: 0.3, y: 0.3, z: 0.3}, {position: {x: 0, y: 0.56, z: 0}})
        for (let i = 0; i < 60; i++) physics.update(1 / 60)
        const y0 = box.translation().y
        expect(y0).toBeCloseTo(0.55, 1)
        // the platform rises 1 m over 1 s: the body follows within a frame, smoothly (no step jumps by the whole frame)
        const steps: number[] = []
        for (let f = 1; f <= 60; f++) {
            platform.position.y = f / 60
            const before = kin.translation().y
            physics.update(1 / 60) // 2 steps
            steps.push(kin.translation().y - before)
        }
        expect(kin.translation().y).toBeCloseTo(1, 5)
        expect(Math.max(...steps) - Math.min(...steps)).toBeLessThan(1e-4) // the same rise every frame
        expect(box.translation().y - y0).toBeGreaterThan(0.9) // carried up
        expect(platform.position.y).toBe(1) // nothing written to the object
        physics.free()
    })

    test('addObject: a body and collider from a mesh at its world pose, bound', () => {
        const physics = new RapierPhysics(RAPIER)
        physics.addFixedBox({x: 20, y: 0.5, z: 20}, {x: 0, y: -0.5, z: 0})
        const box = new Mesh(new BoxGeometry(1, 2, 1))
        box.position.set(0, 3, 0)
        box.scale.set(2, 1, 1) // 2 x 2 x 1 in the world
        const ball = new Mesh(new SphereGeometry(0.5, 16, 8))
        ball.position.set(4, 2, 0)
        const a = physics.addObject(box)!, s = physics.addObject(ball)!
        expect(a.collider.shape.type).toBe(RAPIER.ShapeType.Cuboid)
        const he = (a.collider.shape as RAPIER.Cuboid).halfExtents
        expect([he.x, he.y, he.z]).toEqual([1, 1, 0.5])
        expect(s.collider.shape.type).toBe(RAPIER.ShapeType.Ball)
        for (let i = 0; i < 600; i++) physics.update(1 / 60)
        expect(box.position.y).toBeCloseTo(1, 1) // rests on its 2 m height
        expect(ball.position.y).toBeCloseTo(0.5, 1)
        physics.free()
    })

    test('collider shapes from geometries', () => {
        const cyl = geometryColliderDesc(RAPIER, new CylinderGeometry(0.5, 0.5, 2, 12), 'auto')!
        expect(cyl.shape.type).toBe(RAPIER.ShapeType.Cylinder)
        const capsule = geometryColliderDesc(RAPIER, new BoxGeometry(4, 1, 1), 'capsule')!
        expect(capsule.shape.type).toBe(RAPIER.ShapeType.Capsule)
        // along x: y rotated onto x
        const r = capsule.rotation
        expect(new Vector3(0, 1, 0).applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w)).x).toBeCloseTo(1, 6)
        const hull = geometryColliderDesc(RAPIER, new SphereGeometry(1, 8, 6), 'auto', {scale: {x: 1, y: 2, z: 1}})!
        expect(hull.shape.type).toBe(RAPIER.ShapeType.ConvexPolyhedron)
        const tri = geometryColliderDesc(RAPIER, new SphereGeometry(1, 8, 6), 'trimesh')!
        expect(tri.shape.type).toBe(RAPIER.ShapeType.TriMesh)
        // a sphere scaled in its vertices: the radius from the geometry, not its constructor parameters
        const scaled = geometryColliderDesc(RAPIER, new SphereGeometry(1, 16, 8).scale(2, 2, 2), 'auto')!
        expect(scaled.shape.type).toBe(RAPIER.ShapeType.Ball)
        expect((scaled.shape as RAPIER.Ball).radius).toBeCloseTo(2, 5)
        const moved = geometryColliderDesc(RAPIER, new SphereGeometry(0.5, 16, 8).translate(0, 1, 0), 'sphere')!
        expect((moved.shape as RAPIER.Ball).radius).toBeCloseTo(0.5, 5)
        expect(moved.translation.y).toBeCloseTo(1, 5)
    })

    test('primitives transformed in their vertices: auto gives their real shape (a hull), not the constructor\'s', () => {
        const type = (g: BufferGeometry, shape: 'auto' | 'cylinder' = 'auto') => geometryColliderDesc(RAPIER, g, shape)!.shape.type
        // untouched or only moved: the primitives
        expect(type(new CylinderGeometry(0.5, 0.5, 2, 16))).toBe(RAPIER.ShapeType.Cylinder)
        expect(type(new CylinderGeometry(0.5, 0.5, 2, 16).translate(1, 2, 3))).toBe(RAPIER.ShapeType.Cylinder)
        expect(type(new CapsuleGeometry(0.3, 1, 4, 8))).toBe(RAPIER.ShapeType.Capsule)
        // three.js r180+ names the middle section `height` in the parameters (`length` before)
        const r180 = new CapsuleGeometry(0.3, 1, 4, 8)
        const {radius, length, capSegments, radialSegments} = r180.parameters as any
        ;(r180 as any).parameters = {radius, height: length, capSegments, radialSegments, heightSegments: 1}
        expect(type(r180)).toBe(RAPIER.ShapeType.Capsule)
        // scaled by the object: a capsule only evenly (its ends are spheres), a cylinder along its axis too
        const scaled = (g: BufferGeometry, sc: {x: number, y: number, z: number}) => geometryColliderDesc(RAPIER, g, 'auto', {scale: sc})!.shape.type
        expect(scaled(new CapsuleGeometry(1, 2, 4, 8), {x: 1, y: 0.25, z: 1})).toBe(RAPIER.ShapeType.ConvexPolyhedron)
        expect(scaled(new CapsuleGeometry(1, 2, 4, 8), {x: 2, y: 2, z: 2})).toBe(RAPIER.ShapeType.Capsule)
        expect(scaled(new CylinderGeometry(0.5, 0.5, 2, 16), {x: 1, y: 3, z: 1})).toBe(RAPIER.ShapeType.Cylinder)
        expect(type(new BoxGeometry(1, 2, 3).translate(0, 1, 0))).toBe(RAPIER.ShapeType.Cuboid)
        // rotated or scaled unevenly: a hull of the vertices
        expect(type(new CylinderGeometry(0.5, 0.5, 2, 16).rotateZ(Math.PI / 2))).toBe(RAPIER.ShapeType.ConvexPolyhedron)
        expect(type(new CapsuleGeometry(0.3, 1, 4, 8).rotateX(Math.PI / 2))).toBe(RAPIER.ShapeType.ConvexPolyhedron)
        // scaled evenly across in its vertices: height, pole and a round section stay, the ends are ellipsoids now
        expect(type(new CapsuleGeometry(1, 2, 4, 8).scale(2, 1, 2))).toBe(RAPIER.ShapeType.ConvexPolyhedron)
        expect(type(new BoxGeometry(1, 2, 3).rotateY(Math.PI / 4))).toBe(RAPIER.ShapeType.ConvexPolyhedron)
        expect(type(new SphereGeometry(1, 16, 8).scale(1, 2, 1))).toBe(RAPIER.ShapeType.ConvexPolyhedron)
        // as tall as wide, turned onto z: the bounding box can't tell, the first vertex can
        expect(type(new CylinderGeometry(0.5, 0.5, 1, 16).rotateX(Math.PI / 2))).toBe(RAPIER.ShapeType.ConvexPolyhedron)
        // a sector of a cylinder (a quarter: its bounding box is square, its first vertex on the top rim) is not the full
        // cylinder: a hull. A full one open at the ends has a cylinder's outline still
        expect(type(new CylinderGeometry(1, 1, 2, 32, 1, false, 0, Math.PI / 2))).toBe(RAPIER.ShapeType.ConvexPolyhedron)
        expect(type(new CylinderGeometry(1, 1, 2, 32, 1, true))).toBe(RAPIER.ShapeType.Cylinder)
        // a half sphere: its bounding box is not a cube. An octant's is: a hull too, from its angles. A whole one is a ball
        expect(type(new SphereGeometry(1, 16, 8, 0, Math.PI))).toBe(RAPIER.ShapeType.ConvexPolyhedron)
        expect(type(new SphereGeometry(1, 32, 16, 0, Math.PI / 2, 0, Math.PI / 2))).toBe(RAPIER.ShapeType.ConvexPolyhedron)
        expect(type(new SphereGeometry(1, 32, 16))).toBe(RAPIER.ShapeType.Ball)
        // a cylinder asked for explicitly: its axis from the extents (x), radius 0.5, half height 1
        const desc = geometryColliderDesc(RAPIER, new CylinderGeometry(0.5, 0.5, 2, 16).rotateZ(Math.PI / 2), 'cylinder')!
        const cyl = desc.shape as RAPIER.Cylinder
        expect(cyl.radius).toBeCloseTo(0.5, 4)
        expect(cyl.halfHeight).toBeCloseTo(1, 4)
        const r = desc.rotation
        expect(Math.abs(new Vector3(0, 1, 0).applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w)).x)).toBeCloseTo(1, 6)
    })

    test('bind after drive: the object stops driving its kinematic body', () => {
        const physics = new RapierPhysics(RAPIER)
        const o = new Object3D()
        o.position.set(0, 3, 0)
        const {body: kin} = physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {type: 'kinematic', position: {x: 0, y: 3, z: 0}})
        physics.drive(o, kin)
        const {body: ball} = physics.addBall(0.5, {position: {x: 5, y: 3, z: 0}})
        physics.bind(o, ball)
        for (let i = 0; i < 30; i++) physics.update(1 / 60)
        // the object follows the falling ball; the kinematic body stays where it was
        expect(o.position.x).toBeCloseTo(5, 5)
        expect(o.position.y).toBeLessThan(2.5)
        const t = kin.translation()
        expect([t.x, t.y, t.z].map(v => +v.toFixed(5))).toEqual([0, 3, 0])
        physics.free()
    })

    test('a driven kinematic body that moves is reported as motion, with nothing else awake', () => {
        const physics = new RapierPhysics(RAPIER)
        const debug = new RapierDebugView(physics)
        debug.visible = true
        const platform = new Object3D()
        const {body: kin} = physics.addBox({x: 2, y: 0.25, z: 2}, {type: 'kinematic'})
        physics.drive(platform, kin)
        physics.update(1 / 60)
        // at rest: no motion
        expect(physics.update(1 / 60)).toBe(false)
        const lines0 = Float32Array.from(debug.lines.geometry.getAttribute('position').array as ArrayLike<number>)
        platform.position.x = 1
        expect(physics.update(1 / 60)).toBe(true)
        // the debug lines follow the body
        const lines1 = debug.lines.geometry.getAttribute('position').array as ArrayLike<number>
        expect(Array.from(lines1).some((v, i) => v !== lines0[i])).toBe(true)
        // reached: no motion again
        physics.update(1 / 60)
        expect(physics.update(1 / 60)).toBe(false)
        physics.free()
    })

    test('a mirrored mesh (a negative scale) keeps its triangles facing out: baked to the world, and as a scaled triangle mesh', () => {
        // a mirror (negative determinant) turns each triangle's winding over; with the index kept, a closed mesh came out
        // inside out (its collider pushes bodies the wrong way, and the inward warning fired for a correct mesh)
        const box = () => new BoxGeometry(1, 2, 3)
        const straight = worldTriangles(new Mesh(box()))
        expect(signedVolume(straight.vertices, straight.indices)).toBeGreaterThan(0)
        const mirrored = new Mesh(box())
        mirrored.scale.x = -1
        const m = worldTriangles(mirrored)
        expect(signedVolume(m.vertices, m.indices)).toBeCloseTo(6, 4)
        // mirrored by a parent, and twice (no mirror: the winding stays)
        const parent = new Group(), child = new Mesh(box())
        parent.scale.z = -1; parent.add(child)
        const p = worldTriangles(child)
        expect(signedVolume(p.vertices, p.indices)).toBeCloseTo(6, 4)
        child.scale.y = -1
        const twice = worldTriangles(child)
        expect(signedVolume(twice.vertices, twice.indices)).toBeCloseTo(6, 4)
        // the scaled triangle mesh of a body's collider
        for (const scale of [{x: -1, y: 1, z: 1}, {x: -1, y: -1, z: 1}, {x: -2, y: -1, z: -1}]) {
            const shape = geometryColliderDesc(RAPIER, box(), 'trimesh', {scale})!.shape as RAPIER.TriMesh
            expect(signedVolume(shape.vertices, shape.indices)).toBeCloseTo(6 * Math.abs(scale.x * scale.y * scale.z), 4)
        }
    })

    test('fixed colliders from meshes follow their visibility', () => {
        const physics = new RapierPhysics(RAPIER)
        const root = new Group()
        const ground = new Mesh(new BoxGeometry(20, 1, 20))
        ground.position.y = -0.5
        root.add(ground)
        const fixed = createFixedColliders(physics, root)
        expect(fixed.colliders.length).toBe(1)
        const {body} = physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {position: {x: 0, y: 2, z: 0}})
        for (let i = 0; i < 240; i++) physics.step()
        expect(body.translation().y).toBeCloseTo(0.5, 1)
        ground.visible = false
        fixed.sync()
        for (let i = 0; i < 120; i++) physics.step()
        expect(body.translation().y).toBeLessThan(-1)
        fixed.dispose()
        physics.free()
    })

    test('the debug view reads the colliders\' lines and updates after frames that moved something', () => {
        const physics = new RapierPhysics(RAPIER)
        physics.addFixedBox({x: 5, y: 0.5, z: 5}, {x: 0, y: -0.5, z: 0})
        const {body} = physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {position: {x: 0, y: 3, z: 0}})
        const view = new RapierDebugView(physics)
        view.visible = true
        const pos = () => view.lines.geometry.getAttribute('position')
        expect(pos().count).toBeGreaterThan(0)
        const maxY = () => { let m = -Infinity; for (let i = 0; i < pos().count; i++) m = Math.max(m, pos().getY(i)); return m }
        expect(maxY()).toBeCloseTo(3.5, 3)
        physics.update(0.5)
        expect(maxY()).toBeCloseTo(body.translation().y + 0.5, 3)
        // the GPU buffer: kept while the line count stays, freed (geometry dispose, the old attribute still on it)
        // before a new one when it changes
        let disposed = 0, attrOnDispose: unknown = null
        view.lines.geometry.addEventListener('dispose', () => { disposed++; attrOnDispose = pos() })
        const before = pos()
        physics.update(1 / 60)
        expect(disposed).toBe(0)
        physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {position: {x: 3, y: 3, z: 0}})
        physics.update(1 / 60)
        expect(disposed).toBe(1)
        expect(attrOnDispose).toBe(before)
        expect(pos()).not.toBe(before)
        view.dispose()
        physics.free()
    })
})
