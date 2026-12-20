/**
 * Edge cases of the IPhysicsPlugin contract on every engine plugin (found in review): live changes that must not end
 * touches or stop characters, events around removals and sleep, joints whose target is gone, queries between steps and
 * with changed shapes, rays from inside, filters, heightfields from mirrored meshes, the build cost of big scenes.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import * as CANNON from '@threepipe/cannon-es'
import {BoxGeometry, Group, Mesh, PlaneGeometry, Quaternion, SphereGeometry, Vector3} from 'three'
import {PhysicsTestEngine, setupPhysicsViewer} from './physics-test-viewer'

let tp: typeof import('threepipe')
let rp: typeof import('../../plugins/rapier/src/plugin')
let cp: typeof import('../../plugins/cannon/src')
beforeAll(async() => {
    tp = await import('threepipe')
    rp = await import('../../plugins/rapier/src/plugin')
    cp = await import('../../plugins/cannon/src')
    await RAPIER.init()
}, 60_000)

const engines: PhysicsTestEngine[] = [
    {name: 'rapier', create: () => new rp.RapierPhysicsPlugin(RAPIER), tolerance: 0.02},
    {name: 'cannon', create: () => new cp.CannonPhysicsPlugin(CANNON), tolerance: 0.04},
]

const setup = (engine: PhysicsTestEngine, options?: {running?: boolean}) => setupPhysicsViewer(tp, engine, options)

/** Records the plugin's touch and sensor events as `type:pairId` (or `type:<other's name>` with `named`). */
function record(plugin: any, named = false) {
    const events: string[] = []
    for (const t of ['touchBegin', 'touchEnd', 'sensorEnter', 'sensorExit']) {
        plugin.addEventListener(t, (e: any) => events.push(t + ':' + (named ? e.other?.name ?? e.objectB?.name : e.pairId)))
    }
    return events
}

/** A box resting on the ground with contact events, inside a fixed sensor, after it fell asleep. */
function restingBoxInSensor(engine: PhysicsTestEngine) {
    const ctx = setup(engine)
    const b = ctx.box(1, 0, 0.5)
    b.name = 'box'
    const c = ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
    c.contactEvents = true
    const sensor = ctx.add(new Mesh(new BoxGeometry(4, 4, 4)))
    sensor.name = 'sensor'
    sensor.position.set(0, 0.5, 0)
    sensor.updateMatrixWorld(true)
    const sc = ctx.ecp.addComponent(sensor as any, tp.PhysicsColliderComponent).component
    sc.sensor = true
    sc.fit = false
    sc.shape = 'box'
    sc.halfExtents = [2, 2, 2]
    ctx.frames(240)
    return {ctx, b, c, sensor, sc}
}

/** A 1 m box body made through the engine's own API (not from a component), in the plugin's world, and an object for it. */
function engineBox(engine: PhysicsTestEngine, ctx: ReturnType<typeof setup>, x: number, y: number, z = 0, type: 'dynamic' | 'static' | 'kinematic' = 'dynamic', name = 'adopted') {
    const object = ctx.add(new Mesh(new BoxGeometry(1, 1, 1)))
    object.name = name
    let body: any
    if (engine.name === 'rapier') {
        body = ctx.plugin.physics.addBox({x: 0.5, y: 0.5, z: 0.5}, {type: type === 'static' ? 'fixed' : type, position: {x, y, z}}, {density: 1}).body
    } else {
        const t = type === 'static' ? CANNON.Body.STATIC : type === 'kinematic' ? CANNON.Body.KINEMATIC : CANNON.Body.DYNAMIC
        body = new CANNON.Body({mass: type === 'dynamic' ? 1 : 0, type: t, shape: new CANNON.Box(new CANNON.Vec3(0.5, 0.5, 0.5))})
        body.position.set(x, y, z)
        // cannon-es keeps the bounds from the constructor (at the origin) until told the body moved
        body.aabbNeedsUpdate = true
        ctx.plugin.world.addBody(body)
    }
    return {object, body}
}

/** The engine body is (still) in the plugin's world. */
function inWorld(engine: PhysicsTestEngine, ctx: ReturnType<typeof setup>, body: any) {
    return engine.name === 'rapier' ? body.isValid() && ctx.plugin.physics.world.getRigidBody(body.handle) === body : ctx.plugin.world.bodies.includes(body)
}

/** The body-level touch events as `type:<the two objects' names, sorted>`. */
function touches(plugin: any) {
    const events: string[] = []
    for (const t of ['touchBegin', 'touchEnd']) plugin.addEventListener(t, (e: any) => events.push(t + ':' + [e.objectA.name, e.objectB.name].sort().join('+')))
    return events
}

describe.each(engines)('adopted engine bodies on $name', engine => {
    test('an adopted body has the contract methods (hasBody, getMass, setVelocity, getVelocity, applyImpulse, getPose); a static one takes no velocity', () => {
        const ctx = setup(engine)
        ctx.plugin.gravity.set(0, 0, 0)
        const {object, body} = engineBox(engine, ctx, 0, 5)
        expect(ctx.plugin.hasBody(object)).toBe(false)
        expect(ctx.plugin.getMass(object)).toBe(0)
        ctx.plugin.adoptBody(object, body)
        expect(ctx.plugin.hasBody(object)).toBe(true)
        expect(ctx.plugin.bodyOf(object)).toBe(body)
        expect(ctx.plugin.getMass(object)).toBeCloseTo(1, 3)
        const v = new Vector3(), p = new Vector3()
        ctx.plugin.setVelocity(object, {x: 1, y: 0, z: 0})
        expect(ctx.plugin.getVelocity(object, v)).toBe(true)
        expect(v.x).toBeCloseTo(1, 5)
        ctx.plugin.applyImpulse(object, {x: 2, y: 0, z: 0})
        ctx.plugin.getVelocity(object, v)
        expect(v.x).toBeCloseTo(3, 3)
        expect(ctx.plugin.getPose(object, p)).toBe(true)
        expect(p.y).toBeCloseTo(5, 5)
        ctx.frames(30)
        ctx.plugin.getPose(object, p)
        expect(p.x).toBeGreaterThan(1)
        const s = engineBox(engine, ctx, 5, 0.5, 0, 'static', 'static')
        ctx.plugin.adoptBody(s.object, s.body)
        expect(ctx.plugin.hasBody(s.object)).toBe(true)
        expect(ctx.plugin.getMass(s.object)).toBe(0)
        ctx.plugin.setVelocity(s.object, {x: 1, y: 0, z: 0})
        ctx.plugin.applyImpulse(s.object, {x: 1, y: 0, z: 0})
        ctx.plugin.getVelocity(s.object, v)
        expect(v.x).toBe(0)
    })

    test('an adopted body touching a component body: touchBegin with contactEvents, a hit with hitEvents; none without them', () => {
        const ctx = setup(engine)
        const base = ctx.box(2, 0, 1, 0, {type: 'static'})
        base.name = 'base'
        const {object, body} = engineBox(engine, ctx, 0, 4)
        ctx.plugin.adoptBody(object, body, {contactEvents: true, hitEvents: true, hitThreshold: 1})
        // no events asked: a body falling on the ground (no events either) sends none
        const quiet = engineBox(engine, ctx, 6, 3, 0, 'dynamic', 'quiet')
        ctx.plugin.adoptBody(quiet.object, quiet.body)
        const events = touches(ctx.plugin)
        const hits: {names: string, speed: number}[] = []
        ctx.plugin.addEventListener('hit', (e: any) => hits.push({names: [e.objectA.name, e.objectB.name].sort().join('+'), speed: e.speed}))
        ctx.frames(120)
        expect(events).toEqual(['touchBegin:adopted+base'])
        // fell 1.5 m: 5.4 m/s
        expect(hits.length).toBeGreaterThanOrEqual(1)
        expect(hits[0].names).toBe('adopted+base')
        expect(hits[0].speed).toBeGreaterThan(4)
        expect(ctx.plugin.isSleeping(quiet.object) || quiet.object.position.y < 0.6).toBe(true)
    })

    test('the queries name an adopted body\'s object; adopting again takes in a collider added since', () => {
        const ctx = setup(engine)
        const down = {x: 0, y: -1, z: 0}
        const {object, body} = engineBox(engine, ctx, 5, 3, 0, 'static')
        // made through the engine only: not the plugin's, the queries pass it
        expect(ctx.plugin.raycast({x: 5, y: 10, z: 0}, down, 100)?.object).toBe(ctx.ground)
        ctx.plugin.adoptBody(object, body)
        // before the next step, and after
        for (let i = 0; i < 2; i++) {
            const hit = ctx.plugin.raycast({x: 5, y: 10, z: 0}, down, 100)
            expect(hit?.object).toBe(object)
            expect(hit?.collider).toBe(object)
            expect(hit?.distance).toBeCloseTo(6.5, 3)
            ctx.frame()
        }
        expect(ctx.plugin.raycast({x: 5, y: 10, z: 0}, down, 100, {exclude: [object]})?.object).toBe(ctx.ground)
        const q = {x: 0, y: 0, z: 0, w: 1}
        expect(ctx.plugin.overlap({type: 'box', halfExtents: {x: 0.2, y: 0.2, z: 0.2}}, {x: 5, y: 3, z: 0}, q).map((p: any) => p.object)).toEqual([object])
        // a second collider 2 m along x, added to the body after it was adopted
        if (engine.name === 'rapier') ctx.plugin.physics.addCollider(RAPIER.ColliderDesc.ball(0.3).setTranslation(2, 0, 0), {}, body)
        else body.addShape(new CANNON.Sphere(0.3), new CANNON.Vec3(2, 0, 0))
        ctx.frame()
        expect(ctx.plugin.raycast({x: 7, y: 10, z: 0}, down, 100)?.object).toBe(ctx.ground)
        ctx.plugin.adoptBody(object, body)
        expect(ctx.plugin.raycast({x: 7, y: 10, z: 0}, down, 100)?.object).toBe(object)
        expect(ctx.plugin.raycast({x: 5, y: 10, z: 0}, down, 100)?.object).toBe(object)
    })

    test('the object follows an adopted body (placed at once), not with follow false', () => {
        const ctx = setup(engine)
        const a = engineBox(engine, ctx, 0, 5)
        const b = engineBox(engine, ctx, 3, 5, 0, 'dynamic', 'still')
        ctx.plugin.adoptBody(a.object, a.body)
        ctx.plugin.adoptBody(b.object, b.body, {follow: false})
        expect(a.object.position.y).toBeCloseTo(5, 5)
        expect(b.object.position.y).toBe(0)
        ctx.frames(30)
        const pa = new Vector3(), pb = new Vector3()
        ctx.plugin.getPose(a.object, pa)
        ctx.plugin.getPose(b.object, pb)
        expect(a.object.position.y).toBeLessThan(4.5)
        // drawn between the last two steps: within a step's fall of the body
        expect(Math.abs(a.object.position.y - pa.y)).toBeLessThan(0.1)
        expect(pb.y).toBeLessThan(4.5)
        expect(b.object.position.y).toBe(0)
        ctx.frames(240)
        expect(a.object.position.y).toBeCloseTo(0.5, 1)
    })

    test('reset and the play\'s stop leave an adopted body in the world, adopted; a component body made on the object takes it over', () => {
        const ctx = setup(engine)
        const {object, body} = engineBox(engine, ctx, 0, 5)
        ctx.plugin.adoptBody(object, body, {contactEvents: true})
        ctx.frames(30)
        ctx.plugin.reset()
        expect(inWorld(engine, ctx, body)).toBe(true)
        expect(ctx.plugin.hasBody(object)).toBe(true)
        ctx.frames(10)
        ctx.ecp.stop()
        expect(inWorld(engine, ctx, body)).toBe(true)
        expect(ctx.plugin.bodyOf(object)).toBe(body)
        ctx.ecp.start()
        ctx.frames(240)
        // it went on falling and rests on the ground
        expect(object.position.y).toBeCloseTo(0.5, 1)
        // refused for an object with a component body
        const other = engineBox(engine, ctx, 4, 3, 0, 'dynamic', 'other')
        const owned = ctx.box(1, -4, 3)
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        ctx.plugin.adoptBody(owned, other.body)
        expect(warn).toHaveBeenCalledTimes(1)
        expect(ctx.plugin.bodyOf(owned)).not.toBe(other.body)
        // a component body on the adopted object: the adopted body is given back (in the world)
        ctx.ecp.addComponent(object as any, tp.PhysicsBodyComponent)
        expect(warn).toHaveBeenCalledTimes(2)
        warn.mockRestore()
        expect(ctx.plugin.bodyOf(object)).not.toBe(body)
        expect(ctx.plugin.hasBody(object)).toBe(true)
        expect(inWorld(engine, ctx, body)).toBe(true)
    })

    test('a body adopted while it rests on the ground (asleep): touchBegin with the next step, no hit; awake and resting too', () => {
        const ctx = setup(engine)
        const a = engineBox(engine, ctx, 0, 0.5)
        const b = engineBox(engine, ctx, 3, 0.5, 0, 'dynamic', 'awake')
        ctx.frames(60 * 5)
        const asleep = engine.name === 'rapier' ? a.body.isSleeping() : a.body.sleepState === CANNON.Body.SLEEPING
        expect(asleep).toBe(true)
        // kept awake (resting)
        if (engine.name === 'rapier') b.body.wakeUp()
        else b.body.wakeUp()
        const events = touches(ctx.plugin)
        let hits = 0
        ctx.plugin.addEventListener('hit', () => { hits++ })
        ctx.plugin.adoptBody(a.object, a.body, {contactEvents: true, hitEvents: true})
        ctx.plugin.adoptBody(b.object, b.body, {contactEvents: true, hitEvents: true})
        ctx.frames(3)
        expect(events.sort()).toEqual(['touchBegin:adopted+ground', 'touchBegin:awake+ground'])
        expect(hits).toBe(0)
        ctx.frames(120)
        expect(events.length).toBe(2)
        // its touch ends when it leaves the ground (on cannon a pair it was in asleep is held: ended once it wakes apart)
        ctx.plugin.setPose(a.object, {x: 0, y: 5, z: 0})
        ctx.frames(3)
        expect(events.slice(2)).toEqual(['touchEnd:adopted+ground'])
    })

    test('an adopted body whose collider is swapped and adopted again: no body-level touchEnd / touchBegin, the new collider begins before the old one ends', () => {
        const ctx = setup(engine)
        const {object, body} = engineBox(engine, ctx, 0, 0.5)
        ctx.plugin.adoptBody(object, body, {contactEvents: true})
        ctx.frames(60)
        const events = touches(ctx.plugin)
        const colliderEvents: string[] = []
        for (const t of ['colliderTouchBegin', 'colliderTouchEnd']) ctx.plugin.addEventListener(t, () => colliderEvents.push(t))
        // the same box, a new engine collider (a damage hull rebuilt, a shape swapped by the user)
        if (engine.name === 'rapier') {
            const old = body.collider(0)
            ctx.plugin.physics.world.removeCollider(old, false)
            ctx.plugin.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5), body)
        } else {
            body.removeShape(body.shapes[0])
            body.addShape(new CANNON.Box(new CANNON.Vec3(0.5, 0.5, 0.5)))
        }
        ctx.plugin.adoptBody(object, body, {contactEvents: true})
        ctx.frames(10)
        expect(events).toEqual([])
        expect(colliderEvents).toEqual(['colliderTouchBegin', 'colliderTouchEnd'])
        ctx.plugin.setPose(object, {x: 0, y: 5, z: 0})
        ctx.frames(3)
        expect(events).toEqual(['touchEnd:adopted+ground'])
    })

    test('releaseBody ends its touches and gives the body back: still in the world, no body methods, not followed, no events', () => {
        const ctx = setup(engine)
        const {object, body} = engineBox(engine, ctx, 0, 0.5)
        const flags = engine.name === 'rapier' ? body.collider(0).activeEvents() : 0
        ctx.plugin.adoptBody(object, body, {contactEvents: true})
        const events = touches(ctx.plugin)
        ctx.frames(30)
        expect(events).toEqual(['touchBegin:adopted+ground'])
        ctx.plugin.releaseBody(object)
        expect(events).toEqual(['touchBegin:adopted+ground', 'touchEnd:adopted+ground'])
        expect(ctx.plugin.hasBody(object)).toBe(false)
        expect(ctx.plugin.getVelocity(object, new Vector3())).toBe(false)
        expect(inWorld(engine, ctx, body)).toBe(true)
        if (engine.name === 'rapier') expect(body.collider(0).activeEvents()).toBe(flags)
        expect(ctx.plugin.raycast({x: 0, y: 10, z: 0}, {x: 0, y: -1, z: 0}, 100)?.object).toBe(ctx.ground)
        // thrown up through the engine: it moves, its object stays, no events
        const y = object.position.y
        if (engine.name === 'rapier') body.setLinvel({x: 0, y: 5, z: 0}, true)
        else { body.velocity.set(0, 5, 0); body.wakeUp() }
        ctx.frames(120)
        expect(object.position.y).toBe(y)
        expect(events.length).toBe(2)
        // adopted again: it takes part again
        ctx.plugin.adoptBody(object, body, {contactEvents: true})
        ctx.frames(240)
        expect(events[events.length - 1]).toBe('touchBegin:adopted+ground')
    })
})

describe.each(engines)('contract edges on $name', engine => {
    test('stopping the scene rebuilds no colliders (the bodies stop with them); removing one collider component while playing still does', () => {
        const ctx = setup(engine)
        const m = ctx.box(1, 0, 3)
        // a second collider on the body's object, added after the body: it stops first
        const extra = ctx.ecp.addComponent(m as any, tp.PhysicsColliderComponent).component
        extra.shape = 'sphere'
        extra.fit = false
        extra.radius = 0.4
        ctx.frames(5)
        let built = 0
        ctx.plugin.addEventListener('colliderBuilt', () => { built++ })
        ctx.ecp.removeComponent(m as any, extra.uuid)
        expect(built).toBeGreaterThan(0)
        ctx.ecp.addComponent(m as any, tp.PhysicsColliderComponent)
        ctx.frames(5)
        built = 0
        ctx.ecp.stop()
        expect(built).toBe(0)
        expect(ctx.plugin.hasBody(m)).toBe(false)
        // and it plays again as before
        ctx.ecp.start()
        ctx.frames(120)
        expect(m.position.y).toBeCloseTo(0.5, 1)
    })

    test('a throwing event listener does not stop the other listeners, the events or the stepping; reported once', () => {
        const ctx = setup(engine)
        for (const x of [-2, 2]) {
            const b = ctx.box(1, x, 2)
            ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component.contactEvents = true
        }
        const begins: string[] = []
        let steps = 0
        ctx.plugin.addEventListener('touchBegin', () => { throw new Error('broken listener') })
        ctx.plugin.addEventListener('touchBegin', (e: any) => begins.push(e.pairId))
        ctx.plugin.addEventListener('step', () => { steps++ })
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        ctx.frames(180)
        const reported = error.mock.calls.length
        error.mockRestore()
        // the listener after the throwing one got the begins of both boxes
        expect(new Set(begins).size).toBeGreaterThanOrEqual(2)
        expect(steps).toBeGreaterThan(300)
        expect(ctx.plugin.running).toBe(true)
        // the same error each time: reported once
        expect(reported).toBe(1)
    })

    test('a physics listener can be checked and removed as added (it is wrapped to be guarded)', () => {
        const ctx = setup(engine)
        let steps = 0
        const listener = () => { steps++ }
        ctx.plugin.addEventListener('step', listener)
        expect(ctx.plugin.hasEventListener('step', listener)).toBe(true)
        ctx.frames(2)
        expect(steps).toBeGreaterThan(0)
        ctx.plugin.removeEventListener('step', listener)
        expect(ctx.plugin.hasEventListener('step', listener)).toBe(false)
        const n = steps
        ctx.frames(5)
        expect(steps).toBe(n)
    })

    test('a failure inside the engine stops the simulation and dispatches an error event', () => {
        const ctx = setup(engine)
        const b = ctx.box(1, 0, 5)
        ctx.frames(2)
        const errors: unknown[] = []
        ctx.plugin.addEventListener('error', (e: any) => errors.push(e.error))
        const target = engine.name === 'rapier' ? ctx.plugin.physics : ctx.plugin.world
        const key = engine.name === 'rapier' ? 'update' : 'step'
        const original = target[key]
        target[key] = () => { throw new Error('engine broke') }
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        ctx.frame()
        error.mockRestore()
        expect(ctx.plugin.running).toBe(false)
        expect((errors[0] as Error)?.message).toBe('engine broke')
        // set running again: it goes on
        target[key] = original
        ctx.plugin.running = true
        const y = b.position.y
        ctx.frames(30)
        expect(b.position.y).toBeLessThan(y - 0.1)
    })

    test('a force applied in fixedUpdate gives the same speed at any frame rate; beforeStep comes before each step', () => {
        class Pusher extends tp.Object3DComponent {
            static ComponentType = 'TestPusher'
            calls = 0
            fixedUpdate() {
                this.calls++
                const p = tp.getPhysicsPlugin(this.ctx!.viewer)!
                // 1 m/s^2 along x
                p.applyForce(this.object, {x: p.getMass(this.object), y: 0, z: 0})
            }
        }
        const speed = (fps: number) => {
            const ctx = setup(engine)
            ctx.plugin.gravity.set(0, 0, 0)
            ctx.ecp.addComponentType(Pusher)
            const b = ctx.box(1, 0, 5)
            const pusher = ctx.ecp.addComponent(b as any, Pusher).component as Pusher
            const order: string[] = []
            let steps = 0
            ctx.plugin.addEventListener('beforeStep', (e: any) => { order.push('before'); expect(e.dt).toBeCloseTo(1 / 120, 9) })
            ctx.plugin.addEventListener('step', () => { order.push('step'); steps++ })
            ctx.frames(fps, 1000 / fps)
            const v = new Vector3()
            ctx.plugin.getVelocity(b, v)
            expect(steps).toBeGreaterThan(110)
            expect(pusher.calls).toBe(steps)
            expect(order.slice(0, 4)).toEqual(['before', 'step', 'before', 'step'])
            // per step: the speed over the time stepped
            return v.x / (steps / 120)
        }
        const at30 = speed(30), at60 = speed(60), at144 = speed(144)
        expect(at60).toBeCloseTo(1, 1)
        expect(at30 / at60).toBeCloseTo(1, 4)
        expect(at144 / at60).toBeCloseTo(1, 4)
    })

    test.each([30, 144])('a kinematic target set in fixedUpdate moves the body in that step (%d fps), not a frame later', fps => {
        class Mover extends tp.Object3DComponent {
            static ComponentType = 'TestKinematicMover'
            x = 0
            fixedUpdate(dt: number) {
                this.x += 2 * dt
                tp.getPhysicsPlugin(this.ctx!.viewer)!.setKinematicTarget(this.object, {x: this.x, y: 1, z: 0})
            }
        }
        const ctx = setup(engine)
        ctx.ecp.addComponentType(Mover)
        const platform = ctx.box(1, 0, 1, 0, {type: 'kinematic'})
        const mover = ctx.ecp.addComponent(platform as any, Mover).component as Mover
        const p = new Vector3()
        for (let i = 0; i < 20; i++) {
            ctx.frame(1000 / fps)
            ctx.plugin.getPose(platform, p)
            expect(p.x).toBeCloseTo(mover.x, 4)
        }
        expect(mover.x).toBeGreaterThan(0.2)
        expect(platform.position.x).toBeCloseTo(mover.x, 4)
    })

    test('a body with two colliders: one touchBegin, a colliderTouchBegin each; its touchEnd after its last collider pair', () => {
        const ctx = setup(engine)
        const body = ctx.add(new Group())
        body.name = 'body'
        // just above the ground (a drop from higher bounces on cannon: both pairs end, and the body pair with them)
        body.position.set(0, 0.26, 0)
        body.updateMatrixWorld(true)
        const parts = [-0.6, 0.6].map((x, i) => {
            const m = new Mesh(new BoxGeometry(0.5, 0.5, 0.5))
            m.name = 'part' + i
            m.position.set(x, 0, 0)
            ctx.add(m, body)
            m.updateMatrixWorld(true)
            const c = ctx.ecp.addComponent(m as any, tp.PhysicsColliderComponent).component
            c.contactEvents = true
            return {m, c}
        })
        ctx.ecp.addComponent(body as any, tp.PhysicsBodyComponent)
        const log: string[] = []
        for (const t of ['touchBegin', 'touchEnd', 'colliderTouchBegin', 'colliderTouchEnd']) {
            ctx.plugin.addEventListener(t, (e: any) => log.push(t + ':' + (t.startsWith('collider') ? (e.colliderA === ctx.ground ? e.colliderB : e.colliderA).name : (e.objectA === ctx.ground ? e.objectB : e.objectA).name)))
        }
        const hooks: string[] = []
        class Hooks extends tp.Object3DComponent {
            static ComponentType = 'TestTouchHooks'
            onTouchBegin(_e: any, other: any) { hooks.push(this.object.name + '.onTouchBegin:' + other.name) }
            onColliderTouchBegin(_e: any, other: any) { hooks.push(this.object.name + '.onColliderTouchBegin:' + other.name) }
        }
        ctx.ecp.addComponentType(Hooks)
        ctx.ecp.addComponent(body as any, Hooks)
        ctx.ecp.addComponent(parts[0].m as any, Hooks)
        ctx.frames(120)
        // the body pair began once, before its first collider pair; each collider began its own
        expect(log.filter(l => l.startsWith('touchBegin'))).toEqual(['touchBegin:body'])
        expect(log.filter(l => l.startsWith('colliderTouchBegin')).sort()).toEqual(['colliderTouchBegin:part0', 'colliderTouchBegin:part1'])
        expect(log[0]).toBe('touchBegin:body')
        expect(hooks.filter(h => h.startsWith('body.onTouchBegin'))).toEqual(['body.onTouchBegin:ground'])
        expect(hooks.filter(h => h.startsWith('part0.onColliderTouchBegin'))).toEqual(['part0.onColliderTouchBegin:ground'])
        // a part without onTouchBegin of its own body: the body event goes to the bodies' objects only
        expect(hooks.some(h => h.startsWith('part0.onTouchBegin'))).toBe(false)
        log.length = 0
        ctx.ecp.removeComponent(parts[0].m as any, parts[0].c.uuid)
        ctx.frames(2)
        expect(log).toEqual(['colliderTouchEnd:part0'])
        ctx.ecp.removeComponent(parts[1].m as any, parts[1].c.uuid)
        ctx.frames(2)
        expect(log).toEqual(['colliderTouchEnd:part0', 'colliderTouchEnd:part1', 'touchEnd:body'])
    })

    test('a body with two colliders through a sensor: one sensorEnter with the body as other, a colliderSensorEnter each', () => {
        const ctx = setup(engine)
        const sensor = ctx.add(new Mesh(new BoxGeometry(4, 1, 4)))
        sensor.name = 'sensor'
        sensor.position.set(0, 2, 0)
        sensor.updateMatrixWorld(true)
        ctx.ecp.addComponent(sensor as any, {type: 'PhysicsColliderComponent', state: {sensor: true}})
        const body = ctx.add(new Group())
        body.name = 'body'
        body.position.set(0, 4, 0)
        body.updateMatrixWorld(true)
        for (const x of [-0.6, 0.6]) {
            const m = new Mesh(new BoxGeometry(0.5, 0.5, 0.5))
            m.name = 'part' + x
            m.position.set(x, 0, 0)
            ctx.add(m, body)
            m.updateMatrixWorld(true)
            ctx.ecp.addComponent(m as any, tp.PhysicsColliderComponent)
        }
        ctx.ecp.addComponent(body as any, tp.PhysicsBodyComponent)
        const events: any[] = []
        for (const t of ['sensorEnter', 'sensorExit', 'colliderSensorEnter', 'colliderSensorExit']) ctx.plugin.addEventListener(t, (e: any) => events.push(e))
        ctx.frames(120)
        const of = (t: string) => events.filter(e => e.type === t)
        expect(of('sensorEnter').length).toBe(1)
        expect(of('sensorEnter')[0].other).toBe(body)
        expect(of('sensorEnter')[0].sensor).toBe(sensor)
        expect(of('colliderSensorEnter').length).toBe(2)
        expect(new Set(of('colliderSensorEnter').map(e => e.otherCollider.name))).toEqual(new Set(['part-0.6', 'part0.6']))
        expect(of('colliderSensorEnter').every(e => e.other === body)).toBe(true)
        // it fell through and out: one exit, after both collider exits
        expect(of('sensorExit').length).toBe(1)
        expect(of('colliderSensorExit').length).toBe(2)
        expect(events[events.length - 1].type).toBe('sensorExit')
    })

    test('copyPhysicsSettings carries the shared settings to the other engine on a switch', () => {
        const ctx = setup(engine)
        ctx.plugin.gravity.set(0, -2, 0)
        ctx.plugin.stepRate = 60
        ctx.plugin.lengthUnitsPerMeter = 1
        ctx.plugin.maxStepsPerFrame = 5
        const source = (dt: number) => dt
        ctx.plugin.timeSource = source
        const other = engines.find(e => e !== engine)!
        const next = other.create()
        tp.copyPhysicsSettings(ctx.plugin, next)
        ctx.removePlugin(ctx.plugin)
        ctx.addPlugin(next)
        expect(next.gravity.y).toBe(-2)
        expect(next.stepRate).toBe(60)
        expect(next.maxStepsPerFrame).toBe(5)
        expect(next.timeSource).toBe(source)
        let steps = 0
        next.addEventListener('step', () => { steps++ })
        const b = ctx.box(0.5, 0, 10)
        ctx.frames(60)
        expect(steps).toBeGreaterThanOrEqual(59)
        expect(steps).toBeLessThanOrEqual(61)
        const v = new Vector3()
        next.getVelocity(b, v)
        expect(v.y).toBeCloseTo(-2, 0)
    })

    test('a wall removed in fixedUpdate is gone for the next step of the same frame', () => {
        const ctx = setup(engine)
        const wall = ctx.add(new Mesh(new BoxGeometry(0.2, 4, 4)))
        wall.position.set(1, 2, 0)
        wall.updateMatrixWorld(true)
        const wc = ctx.ecp.addComponent(wall as any, tp.PhysicsColliderComponent).component
        class Remover extends tp.Object3DComponent {
            static ComponentType = 'TestWallRemover'
            done = false
            fixedUpdate() {
                const p = new Vector3()
                tp.getPhysicsPlugin(this.ctx!.viewer)!.getPose(this.object, p)
                // a step before the ball reaches the wall's face (0.9): remove the wall
                if (!this.done && p.x > 0.5) { this.done = true; ctx.ecp.removeComponent(wall as any, wc.uuid) }
            }
        }
        ctx.ecp.addComponentType(Remover)
        const ball = ctx.add(new Mesh(new SphereGeometry(0.25, 16, 12)))
        ball.position.set(0, 2, 0)
        ball.updateMatrixWorld(true)
        ctx.ecp.addComponent(ball as any, {type: 'PhysicsBodyComponent', state: {linearVelocity: [12, 0, 0], gravityScale: 0, linearDamping: 0}})
        const remover = ctx.ecp.addComponent(ball as any, Remover).component as Remover
        // long frames (8 steps): the removal and the hit fall in one frame
        for (let i = 0; i < 4; i++) ctx.frame(1000 / 15)
        expect(remover.done).toBe(true)
        const v = new Vector3()
        ctx.plugin.getVelocity(ball, v)
        expect(v.x).toBeGreaterThan(11)
        expect(ball.position.x).toBeGreaterThan(1.5)
    })

    test('a sensor removed in its sensorEnter listener: the collider events still come enter, then exit', () => {
        const ctx = setup(engine)
        const sensor = ctx.add(new Mesh(new BoxGeometry(4, 1, 4)))
        sensor.position.set(0, 2, 0)
        sensor.updateMatrixWorld(true)
        const sc = ctx.ecp.addComponent(sensor as any, {type: 'PhysicsColliderComponent', state: {sensor: true}}).component
        ctx.box(0.5, 0, 4)
        const order: string[] = []
        for (const t of ['sensorEnter', 'sensorExit', 'colliderSensorEnter', 'colliderSensorExit']) ctx.plugin.addEventListener(t, () => order.push(t))
        ctx.plugin.addEventListener('sensorEnter', () => ctx.ecp.removeComponent(sensor as any, sc.uuid))
        ctx.frames(90)
        expect(order).toEqual(['sensorEnter', 'colliderSensorEnter', 'colliderSensorExit', 'sensorExit'])
    })

    test('a joint whose motor target changes every fixedUpdate keeps holding (it is rebuilt before each step)', () => {
        class Spinner extends tp.Object3DComponent {
            static ComponentType = 'TestMotorSpinner'
            t = 0
            fixedUpdate(dt: number) {
                this.t += dt
                const j = tp.EntityComponentPlugin.GetComponent(this.object, tp.PhysicsJointComponent)!
                j.motorTarget = 1 + this.t
            }
        }
        const ctx = setup(engine)
        ctx.ecp.addComponentType(Spinner)
        const b = ctx.box(0.5, 0, 4)
        const j = ctx.ecp.addComponent(b as any, tp.PhysicsJointComponent).component
        j.type = 'revolute'
        j.motorMode = 'velocity'
        ctx.ecp.addComponent(b as any, Spinner)
        // long frames (8 steps): a joint rebuilt only before a frame's steps was removed again before each
        for (let i = 0; i < 30; i++) ctx.frame(1000 / 15)
        // held at its anchor (4 m up), not fallen
        expect(b.position.y).toBeGreaterThan(3.8)
    })

    test('a spring joint keeps its hertz when its body\'s mass changes (the sag of a hanging ball stays g / (2 pi f)^2)', () => {
        const ctx = setup(engine)
        const ball = ctx.ball(0.2, 0, 5)
        const body = tp.EntityComponentPlugin.GetComponent(ball as any, tp.PhysicsBodyComponent)!
        body.mass = 1
        const j = ctx.ecp.addComponent(ball as any, tp.PhysicsJointComponent).component
        j.type = 'distance'
        j.springHertz = 2
        j.springDampingRatio = 1
        const p = new Vector3()
        const sag = () => { ctx.frames(240); ctx.plugin.getPose(ball, p); return 5 - p.y }
        const light = sag()
        body.mass = 4
        const heavy = sag()
        expect(light).toBeGreaterThan(0.03)
        expect(heavy / light).toBeCloseTo(1, 1)
    })

    test('a spring joint keeps its hertz when its body\'s mass comes from a collider density that changes', () => {
        const ctx = setup(engine)
        const ball = ctx.ball(0.2, 0, 5)
        const body = tp.EntityComponentPlugin.GetComponent(ball as any, tp.PhysicsBodyComponent)!
        body.mass = 0
        const col = ctx.ecp.addComponent(ball as any, tp.PhysicsColliderComponent).component
        col.density = 100
        const j = ctx.ecp.addComponent(ball as any, tp.PhysicsJointComponent).component
        j.type = 'distance'
        j.springHertz = 2
        j.springDampingRatio = 1
        const p = new Vector3()
        const sag = () => { ctx.frames(240); ctx.plugin.getPose(ball, p); return 5 - p.y }
        const light = sag()
        const m0 = ctx.plugin.getMass(ball)
        col.density = 400
        const heavy = sag()
        expect(ctx.plugin.getMass(ball)).toBeCloseTo(4 * m0, 3)
        expect(light).toBeGreaterThan(0.03)
        expect(heavy / light).toBeCloseTo(1, 1)
    })

    test('a spring joint keeps its hertz when a collider component added to its body adds mass', () => {
        const ctx = setup(engine)
        const ball = ctx.ball(0.2, 0, 5)
        const body = tp.EntityComponentPlugin.GetComponent(ball as any, tp.PhysicsBodyComponent)!
        body.mass = 0
        const col = ctx.ecp.addComponent(ball as any, tp.PhysicsColliderComponent).component
        col.density = 100
        const j = ctx.ecp.addComponent(ball as any, tp.PhysicsJointComponent).component
        j.type = 'distance'
        j.springHertz = 2
        j.springDampingRatio = 1
        const p = new Vector3()
        const sag = () => { ctx.frames(240); ctx.plugin.getPose(ball, p); return 5 - p.y }
        const light = sag()
        const m0 = ctx.plugin.getMass(ball)
        // a child with a collider of three times the ball's mass, at the ball's centre (no change of its centre of mass)
        const extra = ctx.add(new Mesh(new SphereGeometry(0.2)), ball)
        extra.updateMatrixWorld(true)
        const ec = ctx.ecp.addComponent(extra as any, tp.PhysicsColliderComponent).component
        ec.density = 300
        const heavy = sag()
        expect(ctx.plugin.getMass(ball)).toBeCloseTo(4 * m0, 2)
        expect(light).toBeGreaterThan(0.03)
        expect(heavy / light).toBeCloseTo(1, 1)
    })

    test('a spring joint keeps its hertz when its body\'s collider is resized (a rebuild with more mass)', () => {
        const ctx = setup(engine)
        const ball = ctx.ball(0.2, 0, 5)
        const body = tp.EntityComponentPlugin.GetComponent(ball as any, tp.PhysicsBodyComponent)!
        body.mass = 0
        const col = ctx.ecp.addComponent(ball as any, tp.PhysicsColliderComponent).component
        col.shape = 'sphere'
        col.fit = false
        col.radius = 0.2
        col.density = 100
        const j = ctx.ecp.addComponent(ball as any, tp.PhysicsJointComponent).component
        j.type = 'distance'
        j.springHertz = 2
        j.springDampingRatio = 1
        const p = new Vector3()
        const sag = () => { ctx.frames(240); ctx.plugin.getPose(ball, p); return 5 - p.y }
        const light = sag()
        const m0 = ctx.plugin.getMass(ball)
        // twice the radius: eight times the volume and mass
        col.radius = 0.4
        const heavy = sag()
        expect(ctx.plugin.getMass(ball) / m0).toBeGreaterThan(7)
        expect(light).toBeGreaterThan(0.03)
        expect(heavy / light).toBeCloseTo(1, 1)
    })

    test('a ball asleep on a spring joint falls when the joint component is removed', () => {
        const ctx = setup(engine)
        const ball = ctx.ball(0.2, 0, 5)
        const j = ctx.ecp.addComponent(ball as any, tp.PhysicsJointComponent).component
        j.type = 'distance'
        j.springHertz = 2
        j.springDampingRatio = 1
        ctx.frames(60 * 8)
        expect(ctx.plugin.isSleeping(ball)).toBe(true)
        const hung = ball.position.y
        ctx.ecp.removeComponent(ball as any, j.uuid)
        ctx.frames(30)
        expect(ball.position.y).toBeLessThan(hung - 0.5)
    })

    test('a sleeping body wakes when its gravity scale changes (asleep in the air at 0, it falls at 1)', () => {
        const ctx = setup(engine)
        const b = ctx.box(1, 0, 3, 0, {gravityScale: 0})
        ctx.frames(60 * 6)
        expect(ctx.plugin.isSleeping(b)).toBe(true)
        const body = tp.EntityComponentPlugin.GetComponent(b as any, tp.PhysicsBodyComponent)!
        body.gravityScale = 1
        ctx.frames(30)
        expect(b.position.y).toBeLessThan(2.5)
    })

    test('a sleeping body whose collider is rebuilt smaller wakes and settles (no events asked)', () => {
        const ctx = setup(engine)
        const b = ctx.box(1, 0, 0.5)
        const c = ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
        c.shape = 'box'
        c.fit = false
        ctx.frames(60 * 6)
        expect(ctx.plugin.isSleeping(b)).toBe(true)
        expect(b.position.y).toBeCloseTo(0.5, 1)
        c.halfExtents = [0.25, 0.25, 0.25]
        ctx.frames(60)
        expect(b.position.y).toBeCloseTo(0.25, 1)
    })

    test('a body asleep on a fixed collider that is rebuilt elsewhere wakes and falls (no events asked)', () => {
        const ctx = setup(engine)
        const shelf = ctx.add(new Mesh(new BoxGeometry(2, 0.2, 2)))
        shelf.position.set(0, 2, 0)
        shelf.updateMatrixWorld(true)
        const sc = ctx.ecp.addComponent(shelf as any, tp.PhysicsColliderComponent).component
        sc.shape = 'box'
        sc.fit = false
        sc.halfExtents = [1, 0.1, 1]
        const b = ctx.box(1, 0, 2.6)
        ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent)
        ctx.frames(60 * 6)
        expect(ctx.plugin.isSleeping(b)).toBe(true)
        expect(b.position.y).toBeCloseTo(2.6, 1)
        // the shelf's collider moved 10 m aside
        sc.offsetPosition = [10, 0, 0]
        ctx.frames(60)
        expect(b.position.y).toBeLessThan(1)
    })

    test('ccd: a body joined to one it does not collide with (collideConnected off) sweeps past that one and stops at the wall behind', () => {
        const ctx = setup(engine)
        ctx.plugin.gravity.set(0, 0, 0)
        const wall = ctx.add(new Mesh(new BoxGeometry(4, 4, 0.05)))
        wall.position.set(0, 3, 2.3)
        wall.updateMatrixWorld(true)
        ctx.ecp.addComponent(wall as any, tp.PhysicsColliderComponent)
        // a static sphere in the ball's path, joined to it by a slack rope with its collisions off; the sphere and the wall
        // in the same step's sweep (the second: 1.25 to 2.5 m)
        const post = ctx.add(new Mesh(new SphereGeometry(0.3)))
        post.position.set(0, 3, 1.8)
        post.updateMatrixWorld(true)
        ctx.ecp.addComponent(post as any, {type: tp.PhysicsBodyComponent.ComponentType, state: {type: 'static'}})
        ctx.ecp.addComponent(post as any, tp.PhysicsColliderComponent)
        const ball = ctx.ball(0.1, 0, 3, 0)
        const bc = tp.EntityComponentPlugin.GetComponent(ball as any, tp.PhysicsBodyComponent)!
        bc.ccd = true
        bc.linearDamping = 0
        const j = ctx.ecp.addComponent(ball as any, tp.PhysicsJointComponent).component
        j.type = 'distance'
        j.targetObject = post
        j.limitEnabled = true
        j.limitLower = 0
        j.limitUpper = 50
        j.collideConnected = false
        ctx.frame()
        // 150 m/s: 1.25 m in a 120 Hz step, through the sphere (no contact with it) and stopped by the 5 cm wall
        ctx.plugin.setVelocity(ball, {x: 0, y: 0, z: 150})
        ctx.frames(5)
        expect(ball.position.z).toBeLessThan(2.3)
        expect(ball.position.z).toBeGreaterThan(1.6)
    })

    test('ccd: a body at rest launched by a force in beforeStep stops at a thin wall in that same step', () => {
        const ctx = setup(engine)
        ctx.plugin.gravity.set(0, 0, 0)
        const wall = ctx.add(new Mesh(new BoxGeometry(4, 4, 0.05)))
        wall.position.set(0, 3, 1)
        wall.updateMatrixWorld(true)
        ctx.ecp.addComponent(wall as any, tp.PhysicsColliderComponent)
        const ball = ctx.ball(0.1, 0, 3, 0)
        const bc = tp.EntityComponentPlugin.GetComponent(ball as any, tp.PhysicsBodyComponent)!
        bc.ccd = true
        bc.linearDamping = 0
        ctx.frame()
        const m = ctx.plugin.getMass(ball)
        // 3 m in the first step at 120 Hz from rest: a = 2 * 3 * 120^2
        let once = true
        const push = () => { if (once) { once = false; ctx.plugin.applyForce(ball, {x: 0, y: 0, z: m * 2 * 3 * 120 * 120}) } }
        ctx.plugin.addEventListener('beforeStep', push)
        ctx.frames(10)
        expect(ball.position.z).toBeLessThan(1)
    })

    test('ccd: a fast body already a little into the floor (gravity moves it deeper) still stops at a thin wall ahead', () => {
        const ctx = setup(engine)
        const floor = ctx.add(new Mesh(new BoxGeometry(20, 1, 20)))
        floor.position.set(0, -0.5, 0)
        floor.updateMatrixWorld(true)
        ctx.ecp.addComponent(floor as any, tp.PhysicsColliderComponent)
        const wall = ctx.add(new Mesh(new BoxGeometry(0.05, 4, 4)))
        wall.position.set(2, 2, 0)
        wall.updateMatrixWorld(true)
        ctx.ecp.addComponent(wall as any, tp.PhysicsColliderComponent)
        // 5 mm into the floor, as a resting contact is, 1 m before the wall
        const ball = ctx.ball(0.1, 1, 0.095, 0)
        const bc = tp.EntityComponentPlugin.GetComponent(ball as any, tp.PhysicsBodyComponent)!
        bc.ccd = true
        bc.linearDamping = 0
        // 150 m/s along the floor: 1.25 m in a 120 Hz step, the wall in the first step's sweep
        ctx.plugin.setVelocity(ball, {x: 150, y: 0, z: 0})
        ctx.frames(5)
        expect(ball.position.x).toBeLessThan(2)
    })

    test('a body asleep on a static triangle mesh (split into chunks on cannon) falls when the mesh\'s collider is removed', () => {
        const ctx = setup(engine)
        // 10 x 10 quads: 200 triangles, more than one chunk of prisms on cannon
        const shelf = ctx.add(new Mesh(new PlaneGeometry(4, 4, 10, 10)))
        shelf.rotation.x = -Math.PI / 2
        shelf.position.set(0, 2, 0)
        shelf.updateMatrixWorld(true)
        const sc = ctx.ecp.addComponent(shelf as any, tp.PhysicsColliderComponent).component
        sc.shape = 'trimesh'
        const b = ctx.box(1, 0, 2.6)
        ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent)
        ctx.frames(60 * 6)
        expect(ctx.plugin.isSleeping(b)).toBe(true)
        expect(b.position.y).toBeGreaterThan(2.3)
        ctx.ecp.removeComponent(shelf as any, sc.uuid)
        ctx.frames(60)
        expect(b.position.y).toBeLessThan(1)
    })

    test('a body asleep on a static body that setPose moves away wakes and falls (no events asked)', () => {
        const ctx = setup(engine)
        const shelf = ctx.add(new Mesh(new BoxGeometry(2, 0.2, 2)))
        shelf.position.set(0, 2, 0)
        shelf.updateMatrixWorld(true)
        ctx.ecp.addComponent(shelf as any, {type: tp.PhysicsBodyComponent.ComponentType, state: {type: 'static'}})
        ctx.ecp.addComponent(shelf as any, tp.PhysicsColliderComponent)
        const b = ctx.box(1, 0, 2.6)
        ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent)
        ctx.frames(60 * 6)
        expect(ctx.plugin.isSleeping(b)).toBe(true)
        ctx.plugin.setPose(shelf, {x: 10, y: 2, z: 0})
        ctx.frames(60)
        expect(b.position.y).toBeLessThan(1)
    })

    test('a shape cast grazing a small obstacle diagonally hits it (its overlap is shorter than the cast\'s step)', () => {
        const ctx = setup(engine)
        const small = ctx.add(new Mesh(new BoxGeometry(0.0625, 0.0625, 0.0625)))
        small.position.set(1.125, 4.125, 0)
        small.updateMatrixWorld(true)
        ctx.ecp.addComponent(small as any, tp.PhysicsColliderComponent)
        ctx.frames(2)
        // a 2 m box from (0, 5, 0) along (1, 1, 0): its corner region crosses the small box over about 6 % of the sweep
        const hit = ctx.plugin.shapeCast({type: 'box', halfExtents: {x: 1, y: 1, z: 1}}, {x: 0, y: 5, z: 0}, {x: 0, y: 0, z: 0, w: 1}, {x: 1, y: 1, z: 0})
        expect(hit?.object).toBe(small)
        expect(hit!.fraction).toBeGreaterThan(0.05)
        expect(hit!.fraction).toBeLessThan(0.16)
    })

    test('the same small obstacle beside a wide compound body whose bounds cover the whole sweep: still hit', () => {
        const ctx = setup(engine)
        const small = ctx.add(new Mesh(new BoxGeometry(0.0625, 0.0625, 0.0625)))
        small.position.set(1.125, 4.125, 0)
        small.updateMatrixWorld(true)
        ctx.ecp.addComponent(small as any, tp.PhysicsColliderComponent)
        // a static body of two unit boxes 20 m apart: its bounds span the sweep, its boxes are nowhere near it
        const wide = ctx.add(new Group())
        wide.position.set(0, 5, 0)
        for (const x of [-10, 10]) {
            const part = new Mesh(new BoxGeometry(1, 1, 1))
            part.position.set(x, 0, 0)
            wide.add(part)
        }
        wide.updateMatrixWorld(true)
        ctx.ecp.addComponent(wide as any, {type: tp.PhysicsBodyComponent.ComponentType, state: {type: 'static'}})
        for (const part of wide.children) ctx.ecp.addComponent(part as any, tp.PhysicsColliderComponent)
        ctx.frames(2)
        const hit = ctx.plugin.shapeCast({type: 'box', halfExtents: {x: 1, y: 1, z: 1}}, {x: 0, y: 5, z: 0}, {x: 0, y: 0, z: 0, w: 1}, {x: 1, y: 1, z: 0})
        expect(hit?.object).toBe(small)
        expect(hit!.fraction).toBeGreaterThan(0.05)
        expect(hit!.fraction).toBeLessThan(0.16)
    })

    test('a sensor turned solid while a body is inside it: the exit names the sensor and the body, and the body-level exit comes', () => {
        const ctx = setup(engine)
        // the sensor first (the first collider of its pairs), then the box resting inside it
        const sensor = ctx.add(new Mesh(new BoxGeometry(4, 4, 4)))
        sensor.position.set(0, 0.5, 0)
        sensor.updateMatrixWorld(true)
        const sc = ctx.ecp.addComponent(sensor as any, tp.PhysicsColliderComponent).component
        sc.sensor = true
        sc.fit = false
        sc.shape = 'box'
        sc.halfExtents = [2, 2, 2]
        const b = ctx.box(1, 0, 0.5)
        ctx.frames(60)
        const events: any[] = []
        for (const t of ['sensorExit', 'colliderSensorExit']) ctx.plugin.addEventListener(t, (e: any) => events.push(e))
        sc.sensor = false
        ctx.frames(4)
        const exit = events.find(e => e.type === 'colliderSensorExit')
        expect(exit?.sensor).toBe(sensor)
        expect(exit?.other).toBe(b)
        expect(events.some(e => e.type === 'sensorExit' && e.sensor === sensor)).toBe(true)
    })

    test('simulate() steps with gravity edited in place since the last frame', () => {
        const ctx = setup(engine)
        const b = ctx.box(0.5, 0, 5)
        ctx.frames(2)
        ctx.plugin.gravity.set(0, 0, 0)
        ctx.plugin.setVelocity(b, {x: 0, y: 0, z: 0})
        const p0 = new Vector3(), p1 = new Vector3()
        ctx.plugin.getPose(b, p0)
        ctx.plugin.simulate(1)
        ctx.plugin.getPose(b, p1)
        expect(Math.abs(p1.y - p0.y)).toBeLessThan(1e-3)
    })

    test('a hanging spring joint keeps its rest length when a setting rebuilds it (it does not take the sagged length)', () => {
        const ctx = setup(engine)
        const ball = ctx.ball(0.2, 0, 5)
        tp.EntityComponentPlugin.GetComponent(ball as any, tp.PhysicsBodyComponent)!.mass = 1
        const j = ctx.ecp.addComponent(ball as any, tp.PhysicsJointComponent).component
        j.type = 'distance'
        j.springHertz = 2
        const p = new Vector3()
        ctx.frames(240)
        ctx.plugin.getPose(ball, p)
        const sag = 5 - p.y
        // settings that rebuild the joint, again and again: the sag stays (it grew by one sag each before)
        for (const ratio of [0.9, 1, 0.8]) { j.springDampingRatio = ratio; ctx.frames(240) }
        ctx.plugin.getPose(ball, p)
        expect(sag).toBeGreaterThan(0.03)
        expect((5 - p.y) / sag).toBeCloseTo(1, 1)
    })

    test('raycast and shapeCast write into `out` when given (the same object back, its vectors set), else a new hit', () => {
        const ctx = setup(engine)
        ctx.frames(2)
        const ray = tp.createPhysicsRayHit(), point = ray.point
        const a = ctx.plugin.raycast({x: 0, y: 5, z: 0}, {x: 0, y: -1, z: 0}, 10, undefined, ray)
        expect(a).toBe(ray)
        expect(ray.point).toBe(point)
        expect(ray.object).toBe(ctx.ground)
        expect(ray.point.y).toBeCloseTo(0, 3)
        expect(ray.normal.y).toBeCloseTo(1, 3)
        const fresh = ctx.plugin.raycast({x: 0, y: 5, z: 0}, {x: 0, y: -1, z: 0}, 10)
        expect(fresh).not.toBe(ray)
        expect(fresh!.distance).toBeCloseTo(ray.distance, 5)
        const cast = tp.createPhysicsShapeHit()
        const s = ctx.plugin.shapeCast({type: 'sphere', radius: 0.5}, {x: 0, y: 5, z: 0}, {x: 0, y: 0, z: 0, w: 1}, {x: 0, y: -10, z: 0}, undefined, cast)
        expect(s).toBe(cast)
        expect(cast.object).toBe(ctx.ground)
        expect(cast.fraction).toBeCloseTo(0.45, 2)
        expect(cast.startedInside).toBe(false)
        expect(ctx.plugin.raycast({x: 0, y: 5, z: 0}, {x: 0, y: 1, z: 0}, 1, undefined, ray)).toBe(null)
    })

    test('a material or event setting changed on a resting box: no touchEnd/sensorExit, no new begin, it sleeps on', () => {
        const {ctx, b, c} = restingBoxInSensor(engine)
        expect(ctx.plugin.isSleeping(b)).toBe(true)
        const events = record(ctx.plugin)
        c.friction = 0.9
        c.restitution = 0.2
        c.materialId = 7
        c.hitThreshold = 3
        c.filterMask = 0xfffe | 1
        expect(events).toEqual([])
        ctx.frames(30)
        expect(events).toEqual([])
        expect(ctx.plugin.isSleeping(b)).toBe(true)
        // queries see the new material id
        expect(ctx.plugin.raycast({x: 0, y: 5, z: 0}, {x: 0, y: -1, z: 0}, 10)?.materialId).toBe(7)
        // a new mass wakes it (its contacts are solved again), and the touches go on
        const mass = ctx.plugin.getMass(b)
        c.density = 2
        expect(ctx.plugin.getMass(b)).toBeCloseTo(mass * 2, 4)
        ;(tp.EntityComponentPlugin.GetComponent(b as any, tp.PhysicsBodyComponent) as any).mass = 5
        expect(ctx.plugin.getMass(b)).toBeCloseTo(5, 4)
        ctx.frames(240)
        expect(events).toEqual([])
        expect(ctx.plugin.isSleeping(b)).toBe(true)
    })

    test('a collider rebuilt (its shape changed) still touching: its touches carry on; once it no longer touches, they end', () => {
        const {ctx, sc} = restingBoxInSensor(engine)
        const events = record(ctx.plugin, true)
        // the sensor grows: the box is still inside
        sc.halfExtents = [2.5, 2.5, 2.5]
        ctx.frames(30)
        expect(events).toEqual([])
        // the sensor moves off (its offset): the box left it
        sc.offsetPosition = [10, 0, 0]
        ctx.frames(5)
        expect(events).toEqual(['sensorExit:box'])
    })

    test('a body nested under a resting body is added (its collider from its meshes is rebuilt): its touches carry on', () => {
        const ctx = setup(engine)
        const sensor = ctx.add(new Mesh(new BoxGeometry(4, 4, 4)))
        sensor.position.set(0, 0.5, 0)
        sensor.updateMatrixWorld(true)
        ctx.ecp.addComponent(sensor as any, tp.PhysicsColliderComponent).component.sensor = true
        // a body with no collider component: its collider is a box around its meshes
        const g = ctx.add(new Group())
        g.name = 'group'
        g.position.set(0, 0.5, 0)
        ctx.add(new Mesh(new BoxGeometry(1, 1, 1)), g)
        g.updateMatrixWorld(true)
        ctx.ecp.addComponent(g as any, tp.PhysicsBodyComponent)
        ctx.frames(240)
        const events = record(ctx.plugin, true)
        const child = ctx.add(new Mesh(new BoxGeometry(0.2, 0.2, 0.2)), g)
        child.name = 'child'
        child.position.set(0, 1, 0)
        child.updateMatrixWorld(true)
        ctx.ecp.addComponent(child as any, {type: tp.PhysicsBodyComponent.ComponentType, state: {gravityScale: 0}})
        ctx.frames(10)
        // the child enters the sensor; the group never left it
        expect(events).toEqual(['sensorEnter:child'])
    })

    test('a character setting changed while it runs: maxSpeed goes on from its speed; a new radius carries its velocity and ground over', () => {
        for (const mode of ['kinematic', 'dynamic'] as const) {
            const ctx = setup(engine)
            const hero = ctx.add(new Group())
            hero.position.set(0, 0.2, 0)
            hero.updateMatrixWorld(true)
            const c = ctx.ecp.addComponent(hero as any, {type: tp.CharacterControllerComponent.ComponentType, state: {mode}}).component
            ctx.frames(60)
            c.move.set(1, 0, 0)
            ctx.frames(60)
            expect(c.velocity.x).toBeCloseTo(5, 1)
            c.maxSpeed = 8 // sprint
            ctx.frame()
            expect(c.velocity.x, mode + ' sprint').toBeGreaterThan(5.2)
            ctx.frames(30)
            expect(c.velocity.x, mode + ' sprint').toBeCloseTo(8, 0)
            const x0 = hero.position.x
            c.radius = 0.35
            ctx.frame()
            expect(c.velocity.x, mode + ' radius').toBeGreaterThan(7)
            expect(c.grounded, mode + ' radius').toBe(true)
            ctx.frames(10)
            expect(hero.position.x - x0, mode + ' moves on').toBeGreaterThan(1)
            expect(c.grounded).toBe(true)
        }
    })

    test('a sensor removed in its own sensorEnter handler: every enter seen has its exit, none comes after', () => {
        const ctx = setup(engine)
        const s = ctx.add(new Mesh(new BoxGeometry(4, 1, 4)))
        s.position.set(0, 3, 0)
        s.updateMatrixWorld(true)
        const sc = ctx.ecp.addComponent(s as any, tp.PhysicsColliderComponent).component
        sc.sensor = true
        const b1 = ctx.box(0.5, -1, 4)
        const b2 = ctx.box(0.5, 1, 4)
        b1.name = 'b1'
        b2.name = 'b2'
        const seq: string[] = []
        let removed = false
        ctx.plugin.addEventListener('sensorExit', (e: any) => seq.push('exit:' + e.other.name))
        ctx.plugin.addEventListener('sensorEnter', (e: any) => {
            seq.push('enter:' + e.other.name)
            if (!removed) { removed = true; ctx.ecp.removeComponent(s as any, sc.uuid) }
        })
        ctx.frames(90)
        // the two enter in the same step; the first one's handler removes the sensor
        expect(seq.length).toBe(2)
        expect(seq[0].startsWith('enter:')).toBe(true)
        expect(seq[1]).toBe('exit:' + seq[0].slice(6))
    })

    test('a joint whose target is removed, or named wrong, is no joint (not one to the world from the old frame)', () => {
        const ctx = setup(engine)
        const a = ctx.box(0.5, 10, 3, 0, {gravityScale: 0})
        const anchor = ctx.box(0.5, 11, 3, 0, {type: 'static'})
        anchor.name = 'anchor'
        const j = ctx.ecp.addComponent(a as any, tp.PhysicsJointComponent).component
        j.type = 'fixed'
        j.target = 'anchor'
        ctx.frames(10)
        expect(ctx.plugin.jointOf?.(j) ?? ctx.plugin.constraintOf?.(j)).toBeTruthy()
        ctx.scene.remove(anchor)
        ctx.viewer.object3dManager.dispatchEvent({type: 'objectRemove', object: anchor})
        ctx.frames(60)
        expect(a.position.distanceTo(new Vector3(10, 3, 0))).toBeLessThan(0.05)
        expect(ctx.plugin.jointOf?.(j) ?? ctx.plugin.constraintOf?.(j) ?? null).toBeNull()

        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const b = ctx.box(0.5, -10, 3, 0, {gravityScale: 0})
        const k = ctx.ecp.addComponent(b as any, tp.PhysicsJointComponent).component
        k.type = 'spherical'
        k.target = 'ancor' // misspelled
        ctx.frames(60)
        expect(b.position.distanceTo(new Vector3(-10, 3, 0))).toBeLessThan(0.05)
        expect(warn.mock.calls.filter(c => String(c[0]).includes('ancor')).length).toBe(1)
        warn.mockRestore()
    })

    test('setPose of a box asleep on the ground: touchEnd at once, touchBegin when it lands; waking it sends nothing', () => {
        const ctx = setup(engine)
        const b = ctx.box(1, 0, 0.5)
        ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component.contactEvents = true
        const events: string[] = []
        for (const t of ['touchBegin', 'touchEnd']) ctx.plugin.addEventListener(t, () => events.push(t))
        ctx.frames(60 * 6)
        expect(ctx.plugin.isSleeping(b)).toBe(true)
        expect(events).toEqual(['touchBegin'])
        events.length = 0
        ctx.plugin.wake(b)
        ctx.frames(30)
        expect(events).toEqual([])
        ctx.frames(60 * 5)
        events.length = 0
        ctx.plugin.setPose(b, {x: 0, y: 5, z: 0})
        ctx.frames(3)
        expect(events).toEqual(['touchEnd'])
        ctx.frames(120)
        // landed (it may bounce: each begin has its end, the last is a begin)
        expect(events[1]).toBe('touchBegin')
        expect(events[events.length - 1]).toBe('touchBegin')
        expect(events.filter(e => e === 'touchBegin').length).toBe(events.filter(e => e === 'touchEnd').length)
    })

    test('a kinematic rotation reaches its target in the step: setKinematicTarget 90 degrees, and an object turned 90 degrees in a frame', () => {
        const ctx = setup(engine)
        const {object, body} = engineBox(engine, ctx, 0, 3, 0, 'kinematic')
        ctx.plugin.adoptBody(object, body)
        ctx.frame()
        const want = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2)
        ctx.plugin.setKinematicTarget(object, {x: 0, y: 3, z: 0}, want)
        ctx.frame()
        const p = new Vector3(), q = new Quaternion()
        ctx.plugin.getPose(object, p, q)
        expect(q.angleTo(want)).toBeLessThan(1e-4)
        // a kinematic body component following its object turned a quarter in one frame
        const k = ctx.box(1, 4, 3, 0, {type: 'kinematic'} as any)
        ctx.frame()
        k.quaternion.copy(want)
        k.updateMatrixWorld(true)
        ctx.frame()
        ctx.plugin.getPose(k, p, q)
        expect(q.angleTo(want)).toBeLessThan(1e-4)
    })

    test('an adopted kinematic body teleported by position only after a rotating kinematic target: it keeps its rotation', () => {
        const ctx = setup(engine)
        const {object, body} = engineBox(engine, ctx, 0, 3, 0, 'kinematic')
        ctx.plugin.adoptBody(object, body)
        ctx.frame()
        const p = new Vector3(), q0 = new Quaternion(), q = new Quaternion()
        ctx.plugin.getPose(object, p, q0)
        ctx.plugin.setKinematicTarget(object, {x: 0, y: 3, z: 0}, new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2))
        ctx.plugin.setPose(object, {x: -4, y: 3, z: 0})
        ctx.frames(3)
        ctx.plugin.getPose(object, p, q)
        expect(p.x).toBeCloseTo(-4, 4)
        expect(q.angleTo(q0)).toBeLessThan(1e-4)
    })

    test('an adopted kinematic body teleported after a kinematic target: the pose wins, the target is dropped', () => {
        const ctx = setup(engine)
        const {object, body} = engineBox(engine, ctx, 0, 3, 0, 'kinematic')
        ctx.plugin.adoptBody(object, body)
        ctx.frame()
        ctx.plugin.setKinematicTarget(object, {x: 4, y: 3, z: 0})
        ctx.plugin.setPose(object, {x: -4, y: 3, z: 0})
        ctx.frames(3)
        const p = new Vector3()
        ctx.plugin.getPose(object, p)
        expect(p.x).toBeCloseTo(-4, 4)
        const v = new Vector3()
        ctx.plugin.getVelocity(object, v)
        expect(v.length()).toBeLessThan(1e-6)
    })

    test('holdContact: a contact the engine doesn\'t see begins the touch (and its hit), its release ends it', () => {
        const ctx = setup(engine)
        ctx.plugin.gravity.set(0, 0, 0)
        const col = (c: any) => engine.name === 'rapier' ? ctx.plugin.colliderOf(c) : ctx.plugin.shapesOf(c)[0]
        const b = ctx.box(1, 0, 3)
        b.name = 'box'
        const bc = ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
        bc.contactEvents = true
        bc.hitEvents = true
        ctx.frame()
        const events = touches(ctx.plugin)
        const hits: number[] = []
        ctx.plugin.addEventListener('hit', (e: any) => hits.push(e.speed))
        // the box 2.5 m above the ground: no engine contact
        expect(ctx.plugin.holdContact(col(bc), col(ctx.groundCollider), {point: {x: 0, y: 0, z: 0}, normal: {x: 0, y: -1, z: 0}, speed: 5})).toBe(true)
        ctx.frame()
        expect(events).toEqual(['touchBegin:box+ground'])
        expect(hits).toEqual([5])
        ctx.frames(3)
        expect(events.length).toBe(1)
        ctx.plugin.releaseHeldContact(col(bc), col(ctx.groundCollider))
        ctx.frame()
        expect(events).toEqual(['touchBegin:box+ground', 'touchEnd:box+ground'])
        // an unknown collider or itself: not held
        expect(ctx.plugin.holdContact(col(bc), col(bc))).toBe(false)
    })

    test('holdContact with the engine\'s contact: the touch goes on while either keeps it, one begin and one end', () => {
        const ctx = setup(engine)
        const col = (c: any) => engine.name === 'rapier' ? ctx.plugin.colliderOf(c) : ctx.plugin.shapesOf(c)[0]
        const b = ctx.box(1, 0, 0.5)
        b.name = 'box'
        const bc = ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
        bc.contactEvents = true
        const events = touches(ctx.plugin)
        ctx.frames(30)
        expect(events).toEqual(['touchBegin:box+ground'])
        // held while resting: nothing new; lifted, the engine's contact stops but the hold keeps the touch
        ctx.plugin.holdContact(col(bc), col(ctx.groundCollider))
        ctx.plugin.setPose(b, {x: 0, y: 5, z: 0})
        ctx.frames(5)
        expect(events).toEqual(['touchBegin:box+ground'])
        ctx.plugin.releaseHeldContact(col(bc), col(ctx.groundCollider))
        ctx.frame()
        expect(events).toEqual(['touchBegin:box+ground', 'touchEnd:box+ground'])
        // held in the air, then landing (the engine's contact begins) and released on the ground: still touching
        events.length = 0
        ctx.plugin.holdContact(col(bc), col(ctx.groundCollider))
        ctx.frames(120)
        ctx.plugin.releaseHeldContact(col(bc), col(ctx.groundCollider))
        ctx.frames(5)
        expect(events).toEqual(['touchBegin:box+ground'])
    })

    test('holdContact then the collider removed before the next step: its queued begin is dropped, no end and no late begin', () => {
        const ctx = setup(engine)
        ctx.plugin.gravity.set(0, 0, 0)
        const col = (c: any) => engine.name === 'rapier' ? ctx.plugin.colliderOf(c) : ctx.plugin.shapesOf(c)[0]
        const b = ctx.box(1, 0, 3)
        b.name = 'box'
        const bc = ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
        bc.contactEvents = true
        bc.hitEvents = true
        ctx.frame()
        const events: string[] = []
        for (const t of ['touchBegin', 'touchEnd', 'colliderTouchBegin', 'colliderTouchEnd', 'hit']) ctx.plugin.addEventListener(t, () => events.push(t))
        expect(ctx.plugin.holdContact(col(bc), col(ctx.groundCollider), {point: {x: 0, y: 0, z: 0}, normal: {x: 0, y: -1, z: 0}, speed: 5})).toBe(true)
        ctx.ecp.removeComponent(b as any, bc.uuid)
        ctx.frames(3)
        expect(events).toEqual([])
    })

    test('holdContact: a delivered hold released and held again, then the collider removed before the next step: its end still comes', () => {
        const ctx = setup(engine)
        ctx.plugin.gravity.set(0, 0, 0)
        const col = (c: any) => engine.name === 'rapier' ? ctx.plugin.colliderOf(c) : ctx.plugin.shapesOf(c)[0]
        const b = ctx.box(1, 0, 3)
        b.name = 'box'
        const bc = ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
        bc.contactEvents = true
        ctx.frame()
        const events: string[] = []
        for (const t of ['touchBegin', 'touchEnd', 'colliderTouchBegin', 'colliderTouchEnd']) ctx.plugin.addEventListener(t, () => events.push(t))
        const ground = col(ctx.groundCollider)
        ctx.plugin.holdContact(col(bc), ground)
        ctx.frame()
        expect([...events].sort()).toEqual(['colliderTouchBegin', 'touchBegin'])
        // released (its end queued for the next step), held again (a new begin queued), then removed
        ctx.plugin.releaseHeldContact(col(bc), ground)
        ctx.plugin.holdContact(col(bc), ground)
        ctx.ecp.removeComponent(b as any, bc.uuid)
        ctx.frames(3)
        // one end for the begin that was delivered, no begin for the hold nobody saw
        expect(events.slice(2).sort()).toEqual(['colliderTouchEnd', 'touchEnd'])
    })

    test('holdContact on a collider that is rebuilt: the hold goes with the old collider; held again on the new one, the touch goes on', () => {
        const ctx = setup(engine)
        ctx.plugin.gravity.set(0, 0, 0)
        const col = (c: any) => engine.name === 'rapier' ? ctx.plugin.colliderOf(c) : ctx.plugin.shapesOf(c)[0]
        const b = ctx.box(1, 0, 3)
        b.name = 'box'
        const bc = ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
        bc.contactEvents = true
        ctx.frame()
        const events = touches(ctx.plugin)
        const ground = col(ctx.groundCollider)
        ctx.plugin.holdContact(col(bc), ground)
        ctx.frame()
        expect(events).toEqual(['touchBegin:box+ground'])
        // a setting that rebuilds the collider, the new one held before the step: no end and begin
        const before = col(bc)
        bc.shape = 'sphere'
        expect(col(bc)).not.toBe(before)
        ctx.plugin.holdContact(col(bc), ground)
        ctx.frames(3)
        expect(events).toEqual(['touchBegin:box+ground'])
        // one release (the new collider's hold) ends it: the old hold went with its collider
        ctx.plugin.releaseHeldContact(col(bc), ground)
        ctx.frame()
        expect(events).toEqual(['touchBegin:box+ground', 'touchEnd:box+ground'])
        // rebuilt and not held again: it ends after the next step
        events.length = 0
        ctx.plugin.holdContact(col(bc), ground)
        ctx.frame()
        bc.shape = 'box'
        ctx.frames(2)
        expect(events).toEqual(['touchBegin:box+ground', 'touchEnd:box+ground'])
    })

    test('one callback on a guarded event (step) and an unguarded one: each is found and removed on its own', () => {
        const ctx = setup(engine)
        const fn = () => undefined
        ctx.plugin.addEventListener('step', fn)
        ctx.plugin.addEventListener('serialize', fn)
        expect(ctx.plugin.hasEventListener('step', fn)).toBe(true)
        expect(ctx.plugin.hasEventListener('serialize', fn)).toBe(true)
        ctx.plugin.removeEventListener('serialize', fn)
        expect(ctx.plugin.hasEventListener('serialize', fn)).toBe(false)
        expect(ctx.plugin.hasEventListener('step', fn)).toBe(true)
        ctx.plugin.removeEventListener('step', fn)
        expect(ctx.plugin.hasEventListener('step', fn)).toBe(false)
    })

    test('a touching collider that changes body (a body added to it): the old body\'s touch ends, the new one\'s begins', () => {
        const ctx = setup(engine)
        const parent = ctx.add(new Group())
        parent.name = 'parent'
        parent.position.set(0, 0.5, 0)
        const child = new Mesh(new BoxGeometry(1, 1, 1))
        child.name = 'child'
        parent.add(child)
        parent.updateMatrixWorld(true)
        ctx.ecp.addComponent(parent as any, tp.PhysicsBodyComponent)
        ctx.ecp.addComponent(child as any, tp.PhysicsColliderComponent).component.contactEvents = true
        const events = touches(ctx.plugin)
        ctx.frames(60)
        expect(events).toEqual(['touchBegin:ground+parent'])
        events.length = 0
        ctx.ecp.addComponent(child as any, tp.PhysicsBodyComponent)
        ctx.frames(10)
        expect(events).toEqual(['touchEnd:ground+parent', 'touchBegin:child+ground'])
        events.length = 0
        ctx.plugin.setPose(child, {x: 0, y: 6, z: 0})
        ctx.frames(3)
        expect(events).toEqual(['touchEnd:child+ground'])
    })

    test('a filter change that ends a collision with a sleeping body without contact events: it falls (the floor\'s or its own filter)', () => {
        for (const edit of ['floor', 'own'] as const) {
            const ctx = setup(engine)
            const b = ctx.box(1, 0, 0.5)
            const c = ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
            ctx.frames(60 * 6)
            expect(ctx.plugin.isSleeping(b)).toBe(true)
            if (edit === 'floor') ctx.groundCollider.filterMask = 0
            else c.filterMask = 0
            ctx.frames(30)
            expect(b.position.y, edit).toBeLessThan(0)
        }
    })

    test('a filter change that ends a collision with a sleeping body: it falls, touchEnd (the floor\'s or its own filter)', () => {
        for (const edit of ['floor', 'own'] as const) {
            const ctx = setup(engine)
            const b = ctx.box(1, 0, 0.5)
            const c = ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
            c.contactEvents = true
            const events: string[] = []
            for (const t of ['touchBegin', 'touchEnd']) ctx.plugin.addEventListener(t, () => events.push(t))
            ctx.frames(60 * 6)
            expect(ctx.plugin.isSleeping(b)).toBe(true)
            expect(events).toEqual(['touchBegin'])
            if (edit === 'floor') ctx.groundCollider.filterMask = 0
            else c.filterMask = 0
            ctx.frames(30)
            expect(b.position.y, edit).toBeLessThan(0)
            expect(events, edit).toEqual(['touchBegin', 'touchEnd'])
        }
    })

    test('queries right after setPose or a new collider, before the next step, see them where they are', () => {
        const ctx = setup(engine)
        const b = ctx.box(1, 0, 3, 0, {type: 'static'})
        const w = ctx.add(new Mesh(new BoxGeometry(1, 1, 1)))
        w.position.set(-6, 3, 0)
        w.updateMatrixWorld(true)
        ctx.frame()
        ctx.plugin.setPose(b, {x: 6, y: 3, z: 0})
        ctx.ecp.addComponent(w as any, tp.PhysicsColliderComponent)
        const down = {x: 0, y: -1, z: 0}
        expect(ctx.plugin.raycast({x: 6, y: 10, z: 0}, down, 100)?.object).toBe(b)
        expect(ctx.plugin.raycast({x: 0, y: 10, z: 0}, down, 100)?.object).toBe(ctx.ground)
        expect(ctx.plugin.raycast({x: -6, y: 10, z: 0}, down, 100)?.object).toBe(w)
        expect(ctx.plugin.raycastAll({x: 6, y: 10, z: 0}, down, 100).map((h: any) => h.object)).toEqual([b, ctx.ground])
        const box = {type: 'box' as const, halfExtents: {x: 0.2, y: 0.2, z: 0.2}}
        const q = {x: 0, y: 0, z: 0, w: 1}
        expect(ctx.plugin.shapeCast(box, {x: 6, y: 10, z: 0}, q, {x: 0, y: -10, z: 0})?.object).toBe(b)
        expect(ctx.plugin.overlap(box, {x: -6, y: 3, z: 0}, q).map((p: any) => p.object)).toEqual([w])
    })

    test('a kinematic body moving into a static collider with contact events: touchBegin, then touchEnd', () => {
        const ctx = setup(engine)
        const wall = ctx.add(new Mesh(new BoxGeometry(1, 2, 4)))
        wall.position.set(3, 1.5, 0)
        wall.updateMatrixWorld(true)
        ctx.ecp.addComponent(wall as any, tp.PhysicsColliderComponent).component.contactEvents = true
        const k = ctx.box(1, 0, 1.5, 0, {type: 'kinematic'})
        const events: string[] = []
        for (const t of ['touchBegin', 'touchEnd']) ctx.plugin.addEventListener(t, () => events.push(t))
        for (let i = 0; i < 120; i++) { k.position.x += 3 / 60; k.updateMatrixWorld(true); ctx.frame() }
        expect(events).toEqual(['touchBegin', 'touchEnd'])
    })

    test('a collider added before its body component while it plays: the body starts asleep as asked (its static stand-in going wakes what was there, not it)', () => {
        const ctx = setup(engine)
        const below = ctx.box(1, 0, 0.5, 0, {startAsleep: true})
        ctx.frames(5)
        expect(ctx.plugin.isSleeping(below)).toBe(true)
        // a box above it: the collider first (a static body of its own), then its body component, asleep
        const top = ctx.add(new Mesh(new BoxGeometry(1, 1, 1)))
        top.position.set(0, 1.5, 0)
        top.updateMatrixWorld(true)
        ctx.ecp.addComponent(top as any, tp.PhysicsColliderComponent)
        ctx.frame()
        ctx.ecp.addComponent(top as any, {type: tp.PhysicsBodyComponent.ComponentType, state: {startAsleep: true}})
        ctx.frames(3)
        // (the box below touched the stand-in: it may wake, as for any collider removed on it)
        expect(ctx.plugin.isSleeping(top)).toBe(true)
    })

    test('setting the gravity wakes sleeping bodies', () => {
        const ctx = setup(engine)
        const b = ctx.box(1, 0, 0.5, 0, {startAsleep: true})
        ctx.frames(5)
        expect(ctx.plugin.isSleeping(b)).toBe(true)
        ctx.plugin.gravity = new Vector3(0, 9.81, 0)
        ctx.frames(60)
        expect(ctx.plugin.isSleeping(b)).toBe(false)
        expect(b.position.y).toBeGreaterThan(2)
    })

    test('a spring distance joint with collideConnected off: its bodies don\'t push each other apart', () => {
        const ctx = setup(engine)
        const a = ctx.box(1, 0, 3, 0, {gravityScale: 0})
        const b = ctx.box(1, 0.5, 3, 0, {gravityScale: 0})
        b.name = 'B'
        const j = ctx.ecp.addComponent(a as any, tp.PhysicsJointComponent).component
        j.type = 'distance'
        j.target = 'B'
        j.springHertz = 2
        ctx.frames(60)
        expect(a.position.distanceTo(b.position)).toBeCloseTo(0.5, 1)
    })

    test('overlap within a margin: a hull query reports the gap and the depth as a box does', () => {
        const ctx = setup(engine)
        ctx.frame()
        const pts = new Float32Array([-0.5, -0.5, -0.5, 0.5, -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, -0.5, 0.5, 0.5, 0.5, 0.5, 0.5])
        const hull = {type: 'hull' as const, points: pts}
        const box = {type: 'box' as const, halfExtents: {x: 0.5, y: 0.5, z: 0.5}}
        const q = {x: 0, y: 0, z: 0, w: 1}
        const depths = (s: any, y: number) => ctx.plugin.overlap(s, {x: 5, y, z: 0}, q, {margin: 0.1}).map((p: any) => p.depth)
        // 0.05 above the ground: within the margin, 0.05 apart
        expect(depths(box, 0.55)[0]).toBeCloseTo(-0.05, 2)
        expect(depths(hull, 0.55).length).toBe(1)
        expect(depths(hull, 0.55)[0]).toBeCloseTo(-0.05, 2)
        // sunk 0.05: 0.05 deep
        expect(depths(hull, 0.45)[0]).toBeCloseTo(0.05, 2)
        expect(depths(hull, 0.75)).toEqual([])
    })

    test('a query shape changed between calls: the new size is used', () => {
        const ctx = setup(engine)
        ctx.frame()
        const q = {x: 0, y: 0, z: 0, w: 1}
        const cast = (s: any) => ctx.plugin.shapeCast(s, {x: 5, y: 10, z: 0}, q, {x: 0, y: -10, z: 0})?.fraction
        const s = {type: 'box' as const, halfExtents: {x: 0.5, y: 0.5, z: 0.5}}
        expect(cast(s)).toBeCloseTo(0.95, 2)
        s.halfExtents.y = 2
        expect(cast(s)).toBeCloseTo(0.8, 2)
        const sp = {type: 'sphere' as const, radius: 0.5}
        expect(cast(sp)).toBeCloseTo(0.95, 2)
        sp.radius = 2
        expect(cast(sp)).toBeCloseTo(0.8, 2)
        const cap = {type: 'capsule' as const, radius: 0.5, halfHeight: 0.5}
        expect(cast(cap)).toBeCloseTo(0.9, 2)
        cap.halfHeight = 1
        expect(cast(cap)).toBeCloseTo(0.85, 2)
    })

    test('a ray from inside a collider hits it at distance 0, its normal against the ray', () => {
        const ctx = setup(engine)
        const b = ctx.box(2, 0, 3, 0, {type: 'static'})
        ctx.frame()
        const hit = ctx.plugin.raycast({x: 0, y: 3, z: 0}, {x: 0, y: -1, z: 0}, 100)
        expect(hit?.object).toBe(b)
        expect(hit?.distance).toBe(0)
        expect(hit?.point.toArray()).toEqual([0, 3, 0])
        expect(hit?.normal.toArray()).toEqual([-0, 1, -0])
        const all = ctx.plugin.raycastAll({x: 0, y: 3, z: 0}, {x: 0, y: -1, z: 0}, 100)
        expect(all.map((h: any) => [h.object, h.distance])).toEqual([[b, 0], [ctx.ground, 3]])
        // from outside, the face it enters
        expect(ctx.plugin.raycast({x: 0, y: 10, z: 0}, {x: 0, y: -1, z: 0}, 100)?.distance).toBeCloseTo(6, 4)
    })

    test('a joint whose targetObject changes while it plays is made again to the new target', () => {
        const ctx = setup(engine)
        const b = ctx.box(0.2, 0, 5, 0, {type: 'static'})
        const c = ctx.box(0.2, 6, 5, 0, {type: 'static'})
        const bob = ctx.ball(0.2, 2, 5)
        const j = ctx.ecp.addComponent(bob as any, tp.PhysicsJointComponent).component
        j.autoFrameB = false
        j.frameAPosition = [-2, 0, 0] // the pivot 2 to the left of the bob, at the target's origin
        j.targetObject = b
        ctx.frames(240)
        expect(bob.position.distanceTo(b.position)).toBeCloseTo(2, 1)
        j.targetObject = c
        ctx.frames(360)
        expect(bob.position.distanceTo(c.position)).toBeCloseTo(2, 1)
        expect(bob.position.distanceTo(b.position)).toBeGreaterThan(3)
    })

    test('a joint with an automatic frame added to a moving body holds it where it is in the simulation, not where it is drawn', () => {
        const ctx = setup(engine)
        const bob = ctx.ball(0.2, 0, 5)
        ctx.plugin.setVelocity(bob, {x: 20, y: 0, z: 0})
        ctx.plugin.wake(bob)
        const g = ctx.plugin.gravity.clone()
        ctx.plugin.gravity.set(0, 0, 0)
        ctx.frames(3)
        const sim = new Vector3()
        ctx.plugin.getPose(bob, sim)
        // drawn between the last two steps: behind the body
        expect(sim.x - bob.position.x).toBeGreaterThan(0.05)
        const j = ctx.ecp.addComponent(bob as any, tp.PhysicsJointComponent).component
        j.type = 'fixed'
        ctx.frames(30)
        ctx.plugin.gravity.copy(g)
        expect(bob.position.x).toBeCloseTo(sim.x, 1)
        expect(Math.abs(bob.position.x - sim.x)).toBeLessThan(0.03)
    })

    test('a fixed joint holds a light ball far from the other body rigidly, kicked at 20 m/s', () => {
        const ctx = setup(engine)
        const bob = ctx.ball(0.2, 1, 5)
        const j = ctx.ecp.addComponent(bob as any, tp.PhysicsJointComponent).component
        j.type = 'fixed' // to the world, whose origin is 5.1 away
        ctx.frames(2)
        const p0 = new Vector3()
        ctx.plugin.getPose(bob, p0)
        ctx.plugin.setVelocity(bob, {x: 20, y: 0, z: 0})
        const p = new Vector3()
        let most = 0
        for (let i = 0; i < 60; i++) { ctx.frame(); ctx.plugin.getPose(bob, p); most = Math.max(most, p.distanceTo(p0)) }
        expect(most).toBeLessThan(0.05)
    })

    test('a shape cast against a collider added since the last step gives its point and normal in world space', () => {
        const ctx = setup(engine)
        ctx.frame()
        const board = ctx.add(new Mesh(new BoxGeometry(2, 0.2, 2)))
        board.position.set(5, 1, 0)
        board.rotation.z = Math.PI / 6
        board.updateMatrixWorld(true)
        ctx.ecp.addComponent(board as any, tp.PhysicsColliderComponent)
        // no step since: Rapier tests it directly
        const h = ctx.plugin.shapeCast({type: 'sphere', radius: 0.1}, {x: 5, y: 4, z: 0}, {x: 0, y: 0, z: 0, w: 1}, {x: 0, y: -4, z: 0}, {exclude: [ctx.ground]})
        expect(h?.object).toBe(board)
        expect(h?.normal.x).toBeCloseTo(-0.5, 2)
        expect(h?.normal.y).toBeCloseTo(Math.sqrt(3) / 2, 2)
        // on the board's top face under the sphere: 0.1 / cos 30 above its centre
        expect(h?.point.x).toBeCloseTo(5, 1)
        expect(h?.point.y).toBeCloseTo(1 + 0.1 / Math.cos(Math.PI / 6), 1)
    })

    test('a collider\'s offset rotation turns its shape before the object\'s scale stretches it', () => {
        const ctx = setup(engine)
        const make = (z: number, angle: number, he: number[], shape = 'box') => {
            const m = ctx.add(new Mesh(new BoxGeometry(1, 1, 1)))
            m.position.set(0, 5, z)
            m.scale.set(2, 1, 1)
            m.updateMatrixWorld(true)
            ctx.ecp.addComponent(m as any, {type: tp.PhysicsColliderComponent.ComponentType, state: {
                shape, fit: false, halfExtents: he, radius: 0.5, halfHeight: 1, offsetRotation: [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)],
            }})
            return m
        }
        // a quarter turn: the 2 along y lies along x, stretched to 4
        const a = make(0, Math.PI / 2, [1, 2, 1])
        // an eighth: skewed, a parallelogram with corners at x 2 sqrt 2 and y sqrt 2
        const b = make(10, Math.PI / 4, [1, 1, 1])
        // a capsule along y turned a quarter: its axis along x, stretched to 2, and its ends with it (a hull): 2 + 1 along x,
        // its section (y and z) not scaled
        const c = make(20, Math.PI / 2, [1, 1, 1], 'capsule')
        ctx.frame()
        const left = {x: -1, y: 0, z: 0}, down = {x: 0, y: -1, z: 0}
        expect(ctx.plugin.raycast({x: 10, y: 5, z: 0}, left, 20)?.object).toBe(a)
        expect(ctx.plugin.raycast({x: 10, y: 5, z: 0}, left, 20)?.distance).toBeCloseTo(6, 3)
        expect(ctx.plugin.raycast({x: 0, y: 10, z: 0}, down, 20)?.distance).toBeCloseTo(4, 3)
        expect(ctx.plugin.raycast({x: 10, y: 5, z: 10}, left, 20)?.object).toBe(b)
        expect(ctx.plugin.raycast({x: 10, y: 5, z: 10}, left, 20)?.distance).toBeCloseTo(10 - 2 * Math.SQRT2, 2)
        expect(ctx.plugin.raycast({x: 0, y: 10, z: 10}, down, 20)?.distance).toBeCloseTo(5 - Math.SQRT2, 2)
        expect(ctx.plugin.raycast({x: 10, y: 5, z: 20}, left, 20)?.object).toBe(c)
        expect(ctx.plugin.raycast({x: 10, y: 5, z: 20}, left, 20)?.distance).toBeCloseTo(10 - 3, 2)
        expect(ctx.plugin.raycast({x: 0, y: 10, z: 20}, down, 20)?.distance).toBeCloseTo(5 - 0.5, 2)
    })

    test('a negative scale mirrors a turned collider: a down ray at -x into it meets what one at +x meets unmirrored', () => {
        const ctx = setup(engine)
        const make = (z: number, scale: number[], state: Record<string, any>) => {
            const m = ctx.add(new Mesh(new BoxGeometry(1, 1, 1)))
            m.position.set(0, 5, z)
            m.scale.fromArray(scale)
            m.updateMatrixWorld(true)
            ctx.ecp.addComponent(m as any, {type: tp.PhysicsColliderComponent.ComponentType, state: {fit: false, ...state}})
            return m
        }
        const eighth = [0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)]
        const bar = {shape: 'box', halfExtents: [2, 0.2, 0.5], offsetRotation: eighth}
        const pairs = [
            // a bar turned 45 degrees (a box, mirrored: a left-handed basis)
            [make(0, [1, 1, 1], bar), make(10, [-1, 1, 1], bar)],
            // stretched too: skewed, a hull
            [make(20, [2, 1, 1], bar), make(30, [-2, 1, 1], bar)],
        ]
        ctx.frame()
        const down = {x: 0, y: -1, z: 0}
        for (const [plain, mirrored] of pairs) {
            const z0 = plain.position.z, z1 = mirrored.position.z
            const want = ctx.plugin.raycast({x: 1.2, y: 10, z: z0}, down, 20)
            const got = ctx.plugin.raycast({x: -1.2, y: 10, z: z1}, down, 20)
            expect(got?.object).toBe(mirrored)
            expect(got?.distance).toBeCloseTo(want!.distance, 3)
            // not the same at +x: the bar leans the other way
            expect(Math.abs((ctx.plugin.raycast({x: 1.2, y: 10, z: z1}, down, 20)?.distance ?? 20) - want!.distance)).toBeGreaterThan(0.5)
        }
        // a cone mirrored in y: its tip down, its base on top (a ray off its axis meets the flat base at 6, not the side)
        const cone = make(40, [1, -1, 1], {shape: 'cone', radius: 0.5, halfHeight: 1})
        ctx.frame()
        const h = ctx.plugin.raycast({x: 0.3, y: 10, z: 40}, down, 20)
        expect(h?.object).toBe(cone)
        expect(h?.distance).toBeCloseTo(4, 2)
    })

    test('a capsule stretched along its axis keeps its ends: as tall as the stretched capsule', () => {
        const ctx = setup(engine)
        const m = ctx.add(new Mesh(new BoxGeometry(1, 1, 1)))
        m.position.set(0, 5, 0)
        m.scale.set(1, 2, 1)
        m.updateMatrixWorld(true)
        ctx.ecp.addComponent(m as any, {type: tp.PhysicsColliderComponent.ComponentType, state: {shape: 'capsule', fit: false, radius: 0.5, halfHeight: 0.5}})
        ctx.frame()
        // the segment 1 and the caps 1 tall above the centre: the top at 7
        expect(ctx.plugin.raycast({x: 0, y: 10, z: 0}, {x: 0, y: -1, z: 0}, 20)?.distance).toBeCloseTo(3, 2)
        expect(ctx.plugin.raycast({x: 10, y: 5, z: 0}, {x: -1, y: 0, z: 0}, 20)?.distance).toBeCloseTo(9.5, 2)
    })

    test('a fast CCD ball grazing the floor moves no further in a step than its speed', () => {
        const ctx = setup(engine)
        const g = ctx.plugin.gravity.clone()
        ctx.plugin.gravity.set(0, 0, 0)
        const ball = ctx.add(new Mesh(new SphereGeometry(0.1, 16, 8)))
        ball.position.set(0, 0.2, 0)
        ball.updateMatrixWorld(true)
        ctx.ecp.addComponent(ball as any, {type: 'PhysicsBodyComponent', state: {ccd: true, linearVelocity: [60, -6, 0], linearDamping: 0, angularDamping: 0}})
        const p = new Vector3(), prev = new Vector3()
        ctx.plugin.getPose(ball, prev)
        let most = 0
        // a step a frame at 120 Hz: 60.3 m/s is 0.503 a step
        for (let i = 0; i < 12; i++) {
            ctx.frame(1000 / 120)
            ctx.plugin.getPose(ball, p)
            most = Math.max(most, p.distanceTo(prev))
            prev.copy(p)
        }
        ctx.plugin.gravity.copy(g)
        expect(most).toBeLessThan(Math.hypot(60, 6) / 120 * 1.05)
        expect(p.y).toBeGreaterThan(0.05)
    })

    test('a thin disc or card swept along its thin axis finds a thin board across its path', () => {
        const ctx = setup(engine)
        const board = ctx.add(new Mesh(new BoxGeometry(4, 0.02, 4)))
        board.position.set(0, 0.25, 0)
        board.updateMatrixWorld(true)
        ctx.ecp.addComponent(board as any, tp.PhysicsColliderComponent)
        ctx.frame()
        const q = {x: 0, y: 0, z: 0, w: 1}
        const down = {x: 0, y: -1, z: 0}
        const disc = {type: 'cylinder' as const, radius: 1, halfHeight: 0.001}
        const h1 = ctx.plugin.shapeCast(disc, {x: 0, y: 0.5, z: 0}, q, down, {exclude: [ctx.ground]})
        expect(h1?.object).toBe(board)
        expect(h1?.fraction).toBeCloseTo(0.5 - 0.001 - 0.26, 2)
        const card = {type: 'hull' as const, points: new Float32Array([-1, -0.002, -1, 1, -0.002, -1, 1, -0.002, 1, -1, -0.002, 1, -1, 0.002, -1, 1, 0.002, -1, 1, 0.002, 1, -1, 0.002, 1])}
        const h2 = ctx.plugin.shapeCast(card, {x: 0, y: 0.5, z: 0}, q, down, {exclude: [ctx.ground]})
        expect(h2?.object).toBe(board)
        expect(h2?.fraction).toBeCloseTo(0.5 - 0.002 - 0.26, 2)
    })

    test('a ray from inside that ends inside still hits at distance 0; one from inside the bounds but outside the shape does not', () => {
        const ctx = setup(engine)
        const s = ctx.add(new Mesh(new SphereGeometry(1, 32, 16)))
        s.position.set(0, 3, 0)
        s.updateMatrixWorld(true)
        ctx.ecp.addComponent(s as any, {type: tp.PhysicsColliderComponent.ComponentType, state: {shape: 'sphere'}})
        const b = ctx.box(2, 6, 3, 0, {type: 'static'})
        ctx.frame()
        const hit = ctx.plugin.raycast({x: 0, y: 3, z: 0}, {x: 1, y: 0, z: 0}, 0.1)
        expect(hit?.object).toBe(s)
        expect(hit?.distance).toBe(0)
        expect(ctx.plugin.raycastAll({x: 6.2, y: 3.1, z: 0}, {x: 0, y: 0, z: 1}, 0.1).map((h: any) => [h.object, h.distance])).toEqual([[b, 0]])
        // in the sphere's bounds, 1.13 from its centre: the sphere is 0.13 away along the ray, past 0.05
        const d = {x: -Math.SQRT1_2, y: -Math.SQRT1_2, z: 0}
        expect(ctx.plugin.raycast({x: 0.8, y: 3.8, z: 0}, d, 0.05)).toBeNull()
        expect(ctx.plugin.raycast({x: 0.8, y: 3.8, z: 0}, d, 0.5)?.distance).toBeCloseTo(Math.hypot(0.8, 0.8) - 1, 2)
    })

    test('CCD: a fast box whose bounding sphere starts in a thin wall, its face still apart, stops at the wall', () => {
        const ctx = setup(engine)
        const wall = ctx.add(new Mesh(new BoxGeometry(6, 4, 0.1)))
        wall.position.set(0, 2, 0)
        wall.updateMatrixWorld(true)
        ctx.ecp.addComponent(wall as any, tp.PhysicsColliderComponent)
        // the face at 0.3 from the wall's, the bounding sphere (0.87) 0.07 into it; 300 m/s: 2.5 m a 120 Hz step
        const crate = ctx.add(new Mesh(new BoxGeometry(1, 1, 1)))
        crate.position.set(0, 2, 0.85)
        crate.updateMatrixWorld(true)
        ctx.ecp.addComponent(crate as any, {type: 'PhysicsBodyComponent', state: {ccd: true, linearVelocity: [0, 0, -300], gravityScale: 0, angularDamping: 1}})
        let behind = false
        for (let i = 0; i < 20; i++) { ctx.frame(); if (crate.position.z < 0) behind = true }
        expect(behind).toBe(false)
    })

    test('a collider whose mask leaves out every layer is still hit by queries without a layer (its mask unchecked), missed with one', () => {
        const ctx = setup(engine)
        const w = ctx.add(new Mesh(new BoxGeometry(1, 1, 1)))
        w.position.set(4, 3, 0)
        w.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(w as any, tp.PhysicsColliderComponent).component
        c.filterMask = 0
        ctx.frames(2)
        const down = {x: 0, y: -1, z: 0}
        const q = {x: 0, y: 0, z: 0, w: 1}
        const box = {type: 'box' as const, halfExtents: {x: 0.2, y: 0.2, z: 0.2}}
        expect(ctx.plugin.raycast({x: 4, y: 10, z: 0}, down, 100)?.object).toBe(w)
        expect(ctx.plugin.raycastAll({x: 4, y: 10, z: 0}, down, 100)[0]?.object).toBe(w)
        expect(ctx.plugin.shapeCast(box, {x: 4, y: 10, z: 0}, q, {x: 0, y: -10, z: 0})?.object).toBe(w)
        expect(ctx.plugin.overlap(box, {x: 4, y: 3, z: 0}, q).map((p: any) => p.object)).toEqual([w])
        // the mask against its layer still filters
        expect(ctx.plugin.raycast({x: 4, y: 10, z: 0}, down, 100, {mask: 2})?.object).not.toBe(w)
        // with a layer, its mask is checked: none accepts it
        expect(ctx.plugin.raycast({x: 4, y: 10, z: 0}, down, 100, {layer: 1})?.object).toBe(ctx.ground)
        expect(ctx.plugin.shapeCast(box, {x: 4, y: 10, z: 0}, q, {x: 0, y: -10, z: 0}, {layer: 1})?.object).toBe(ctx.ground)
    })

    test('a heightfield from a plane mirrored along x or y: the raised corner is where the mirrored mesh has it', () => {
        for (const mirror of ['x', 'y'] as const) {
            const ctx = setup(engine)
            ctx.ecp.removeComponent(ctx.ground as any, ctx.groundCollider.uuid)
            const g = new PlaneGeometry(4, 4, 2, 2)
            // raise the corner at plane (+2, +2): vertex 2 (row 0, column 2)
            g.getAttribute('position').setZ(2, 1)
            const m = ctx.add(new Mesh(g))
            m.rotation.x = -Math.PI / 2
            m.scale[mirror] = -1
            m.updateMatrixWorld(true)
            ctx.ecp.addComponent(m as any, {type: tp.PhysicsColliderComponent.ComponentType, state: {shape: 'heightfield'}})
            ctx.frame()
            // where the mirrored mesh's raised vertex is, in the world
            const corner = new Vector3(2, 2, 1).applyMatrix4(m.matrixWorld)
            const opposite = new Vector3(-corner.x, 0, -corner.z)
            const at = (p: Vector3) => ctx.plugin.raycast({x: p.x * 0.9, y: 5, z: p.z * 0.9}, {x: 0, y: -1, z: 0}, 20)?.point.y ?? -Infinity
            expect(at(corner), mirror).toBeGreaterThan(0.5)
            expect(Math.abs(at(opposite)), mirror).toBeLessThan(0.1)
        }
    })

    test('a dynamic character probes the ground from its body, not its drawn object: it leaves a ledge at the edge at any frame rate', () => {
        for (const fps of [60, 15]) {
            const ctx = setup(engine)
            ctx.ecp.removeComponent(ctx.ground as any, ctx.groundCollider.uuid)
            const ledge = ctx.add(new Mesh(new BoxGeometry(10, 1, 4)))
            ledge.position.set(-5, -0.5, 0) // top at y 0, its edge at x 0
            ledge.updateMatrixWorld(true)
            ctx.ecp.addComponent(ledge as any, tp.PhysicsColliderComponent)
            const hero = ctx.add(new Group())
            hero.position.set(-3, 0.3, 0)
            hero.updateMatrixWorld(true)
            const c = ctx.ecp.addComponent(hero as any, {type: tp.CharacterControllerComponent.ComponentType, state: {mode: 'dynamic'}}).component
            ctx.frames(fps)
            let lastGrounded = -Infinity
            // the body's x after each step (the engine's own body: the object is drawn between steps)
            const body = ctx.plugin.bodyOf(hero)
            const bodyX = () => engine.name === 'rapier' ? body.translation().x : body.position.x
            ctx.plugin.addEventListener('step', () => {
                if (c.grounded) lastGrounded = Math.max(lastGrounded, bodyX())
            })
            c.move.set(1, 0, 0)
            for (let i = 0; i < fps * 2; i++) ctx.frame(1000 / fps)
            // the probe is a ray at the feet: off the ledge once the feet pass its edge (a step's travel later at most)
            expect(lastGrounded, fps + ' fps').toBeLessThan(0.1)
            expect(lastGrounded, fps + ' fps').toBeGreaterThan(-0.2)
        }
    })

    test('getPose reads the body\'s pose in the simulation (its object is drawn between the steps)', () => {
        const ctx = setup(engine)
        const b = ctx.box(1, 0, 5)
        ctx.frames(10, 1000 / 50) // frames that end between steps: the object is drawn behind the body
        const p = new Vector3()
        expect(ctx.plugin.getPose(b, p)).toBe(true)
        const body = ctx.plugin.bodyOf(b)
        const y = engine.name === 'rapier' ? body.translation().y : body.position.y
        expect(p.y).toBe(y)
        expect(p.y).toBeLessThan(b.position.y)
        expect(ctx.plugin.getPose(ctx.ground, p)).toBe(false)
    })

    test('a static triangle mesh of 9,800 triangles builds and goes in well under a second', () => {
        const ctx = setup(engine)
        const t = ctx.add(new Mesh(new PlaneGeometry(50, 50, 70, 70)))
        t.rotation.x = -Math.PI / 2
        t.position.y = 0.01
        t.updateMatrixWorld(true)
        const t0 = performance.now()
        const c = ctx.ecp.addComponent(t as any, {type: tp.PhysicsColliderComponent.ComponentType, state: {shape: 'trimesh'}}).component
        const t1 = performance.now()
        ctx.frame()
        ctx.ecp.removeComponent(t as any, c.uuid)
        const t2 = performance.now()
        // (13.5 s to build on cannon-es before)
        expect(t1 - t0).toBeLessThan(1000)
        expect(t2 - t1).toBeLessThan(1000)
    }, 60_000)
})

test('Rapier: the deterministic build is told by an option (both builds report the same version)', () => {
    expect(new rp.RapierPhysicsPlugin(RAPIER).capabilities.determinism).toBe('same-build')
    expect(new rp.RapierPhysicsPlugin(RAPIER, {deterministic: true}).capabilities.determinism).toBe('cross-platform')
})

describe('contract edges on cannon', () => {
    test('an adopted body seeds no touch with a body a collideConnected-false constraint joins it to (cannon-es skips that pair)', () => {
        const engine = engines[1]
        const ctx = setup(engine)
        // two boxes overlapping by half, high above the ground, held together by a joint whose ends don't collide
        const a = engineBox(engine, ctx, 0, 4, 0, 'dynamic', 'a')
        const b = engineBox(engine, ctx, 0.5, 4, 0, 'dynamic', 'b')
        a.body.updateAABB()
        b.body.updateAABB()
        const joint = new CANNON.PointToPointConstraint(a.body, new CANNON.Vec3(), b.body, new CANNON.Vec3(-0.5, 0, 0))
        joint.collideConnected = false
        ctx.plugin.world.addConstraint(joint)
        const events = record(ctx.plugin, true)
        ctx.plugin.adoptBody(b.object, b.body, {contactEvents: true})
        ctx.plugin.adoptBody(a.object, a.body, {contactEvents: true})
        ctx.frames(3)
        // no begin between them, which no end would follow (the steps never make their contact)
        expect(events.filter(e => e === 'touchBegin:a' || e === 'touchBegin:b')).toEqual([])
        // the same pair without the constraint is seeded
        ctx.plugin.world.removeConstraint(joint)
        ctx.plugin.releaseBody(a.object)
        a.body.position.set(0, 4, 0)
        a.body.aabbNeedsUpdate = true
        b.body.position.set(0.5, 4, 0)
        b.body.aabbNeedsUpdate = true
        ctx.plugin.adoptBody(a.object, a.body, {contactEvents: true})
        ctx.frames(1)
        expect(events.filter(e => e === 'touchBegin:a' || e === 'touchBegin:b').length).toBeGreaterThan(0)
    })

    test('ccd: a ghost collider (shapeOptions collisionResponse: false) before a thin wall: the body passes the ghost and stops at the wall; a ghost body is not swept', () => {
        const ctx = setup(engines[1])
        ctx.plugin.gravity.set(0, 0, 0)
        const ghost = ctx.add(new Mesh(new BoxGeometry(4, 4, 0.05)))
        ghost.position.set(0, 3, 1.5)
        ghost.updateMatrixWorld(true)
        const wall = ctx.add(new Mesh(new BoxGeometry(4, 4, 0.05)))
        wall.position.set(0, 3, 2.3)
        wall.updateMatrixWorld(true)
        const ball = ctx.ball(0.1, 0, 3, 0)
        const ghostBall = ctx.ball(0.1, 3, 3, 0)
        ctx.plugin.shapeOptions = (c: any) => c?.object === ghost || c?.object === ghostBall ? {collisionResponse: false} : undefined
        ctx.ecp.addComponent(ghost as any, tp.PhysicsColliderComponent)
        ctx.ecp.addComponent(wall as any, tp.PhysicsColliderComponent)
        for (const b of [ball, ghostBall]) {
            const bc = tp.EntityComponentPlugin.GetComponent(b as any, tp.PhysicsBodyComponent)!
            bc.ccd = true
            bc.linearDamping = 0
        }
        ctx.frame()
        // 150 m/s: 1.25 m in a 120 Hz step; the second step's sweep meets the ghost (1.5) and then the wall (2.3)
        ctx.plugin.setVelocity(ball, {x: 0, y: 0, z: 150})
        ctx.plugin.setVelocity(ghostBall, {x: 0, y: 0, z: 150})
        ctx.frames(5)
        expect(ball.position.z).toBeLessThan(2.3)
        expect(ball.position.z).toBeGreaterThan(1.6)
        // a body that pushes nothing goes through everything: the sweep doesn't stop it (it would halt at the wall's face)
        expect(ghostBall.position.z).toBeGreaterThan(5)
    })

    test('a static triangle mesh is on bodies of at most 64 prisms near each other: balls rest on it, rays hit it, it goes whole', () => {
        const ctx = setup(engines[1])
        ctx.ecp.removeComponent(ctx.ground as any, ctx.groundCollider.uuid)
        const count0 = ctx.plugin.bodyCount
        const t = ctx.add(new Mesh(new PlaneGeometry(50, 50, 70, 70)))
        t.rotation.x = -Math.PI / 2
        t.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(t as any, {type: tp.PhysicsColliderComponent.ComponentType, state: {shape: 'trimesh'}}).component
        const shapes = ctx.plugin.shapesOf(c)
        expect(shapes.length).toBe(9800)
        const bodies = new Set(shapes.map((sh: any) => sh.body))
        expect(bodies.size).toBeGreaterThanOrEqual(9800 / 64)
        for (const b of bodies as Set<any>) expect(b.shapes.length).toBeLessThanOrEqual(64)
        const balls = [ctx.ball(0.3, -12, 2, 7), ctx.ball(0.3, 3, 2, -9), ctx.ball(0.3, 20, 2, 20)]
        ctx.frames(180)
        for (const b of balls) expect(b.position.y).toBeCloseTo(0.3, 1)
        expect(ctx.plugin.raycast({x: 7, y: 5, z: 7}, {x: 0, y: -1, z: 0}, 10)?.object).toBe(t)
        ctx.ecp.removeComponent(t as any, c.uuid)
        expect(ctx.plugin.bodyCount).toBe(count0 + balls.length)
    })


    test('a joint with collideConnected off to a chunked static mesh (over 64 prisms): its body passes the mesh, on every chunk, also after the mesh is rebuilt; on, it rests on it', () => {
        const run = (collideConnected: boolean, rebuild = false) => {
            const ctx = setup(engines[1])
            ctx.ecp.removeComponent(ctx.ground as any, ctx.groundCollider.uuid)
            const t = ctx.add(new Mesh(new PlaneGeometry(6, 6, 10, 10)))
            t.name = 'Shelf'
            t.rotation.x = -Math.PI / 2
            t.updateMatrixWorld(true)
            ctx.ecp.addComponent(t as any, {type: tp.PhysicsBodyComponent.ComponentType, state: {type: 'static'}})
            const c = ctx.ecp.addComponent(t as any, {type: tp.PhysicsColliderComponent.ComponentType, state: {shape: 'trimesh'}}).component
            ctx.frame()
            expect(new Set(ctx.plugin.shapesOf(c).map((sh: any) => sh.body)).size).toBeGreaterThan(1)
            const ball = ctx.ball(0.2, 1.3, 1, -0.7)
            const j = ctx.ecp.addComponent(ball as any, tp.PhysicsJointComponent).component
            j.type = 'distance'
            j.target = 'Shelf'
            j.springHertz = 0.3
            j.collideConnected = collideConnected
            ctx.frame()
            if (rebuild) {
                c.friction = 0.9 // the mesh's shapes made again: new chunks
                ctx.frame()
            }
            ctx.frames(120)
            return ball.position.y
        }
        expect(run(true)).toBeCloseTo(0.2, 1)
        expect(run(false)).toBeLessThan(-0.5)
        expect(run(false, true)).toBeLessThan(-0.5)
    })

    test('materials no shape uses any more are reclaimed with their contact pairs; those in use stay', () => {
        const ctx = setup(engines[1])
        const w = ctx.plugin.world
        const pair = (a: any, b: any) => w.getContactMaterial(a, b)
        const crate = ctx.add(new Mesh(new BoxGeometry(1, 1, 1)))
        crate.position.set(0, 0.5, 0)
        crate.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(crate as any, tp.PhysicsColliderComponent).component
        ctx.frame()
        for (let i = 1; i <= 200; i++) {
            c.friction = i / 200
            ctx.frame()
        }
        // 200 values: 20,100 pairs if every one were kept
        expect(ctx.plugin._materials.size).toBeLessThanOrEqual(34)
        expect(w.contactmaterials.length).toBeLessThanOrEqual(34 * 35 / 2)
        const ground = ctx.plugin.shapesOf(ctx.groundCollider)[0].material
        expect(pair(ctx.plugin.shapesOf(c)[0].material, ground)?.friction).toBeCloseTo((1 + 0.5) / 2, 6)
        // another collider's material is in use: kept, with its pair
        const post = ctx.add(new Mesh(new BoxGeometry(1, 1, 1)))
        post.position.set(3, 0.5, 0)
        post.updateMatrixWorld(true)
        const pc = ctx.ecp.addComponent(post as any, {type: tp.PhysicsColliderComponent.ComponentType, state: {friction: 0.8}}).component
        ctx.frame()
        for (let i = 0; i < 60; i++) { c.friction = 0.3 + i / 1000; ctx.frame() }
        expect(pair(ctx.plugin.shapesOf(pc)[0].material, ground)?.friction).toBeCloseTo((0.8 + 0.5) / 2, 6)
        // a reset keeps only the materials in use
        ctx.plugin.reset()
        const used = new Set(w.bodies.flatMap((b: any) => b.shapes.map((s: any) => s.material)))
        expect([...ctx.plugin._materials.values()].every(m => used.has(m))).toBe(true)
    })

    test('a spring distance joint breaks when its force passes the break force, not below it; jointBreak is sent', () => {
        const ctx = setup(engines[1])
        const breaks: any[] = [], hooks: any[] = []
        ctx.plugin.addEventListener('jointBreak', (e: any) => breaks.push(e))
        class Listener extends tp.Object3DComponent {
            static ComponentType = 'TestJointBreakListener'
            onJointBreak(e: any, other: any) { hooks.push([this.object, e.type, other]) }
        }
        ctx.ecp.addComponentType(Listener)
        const make = (x: number, breakForce: number) => {
            const ball = ctx.ball(0.2, x, 5)
            const j = ctx.ecp.addComponent(ball as any, tp.PhysicsJointComponent).component
            j.type = 'distance'
            j.springHertz = 2
            j.breakForce = breakForce
            return {ball, j}
        }
        const weak = make(0, 10), strong = make(20, 1000)
        ctx.ecp.addComponent(weak.ball as any, Listener)
        ctx.frames(30)
        expect(weak.j.broken).toBe(false)
        expect(breaks).toEqual([])
        // pulled 5 away: k = m (2 pi 2)^2, about 4.7 N/m for this 0.03 kg ball: about 23 N
        for (const {ball} of [weak, strong]) ctx.plugin.setPose(ball, {x: ball.position.x + 5, y: 5, z: 0})
        ctx.frames(2)
        expect(weak.j.broken).toBe(true)
        expect(strong.j.broken).toBe(false)
        expect(breaks.length).toBe(1)
        expect(breaks[0].object).toBe(weak.ball)
        expect(breaks[0].target).toBe(null)
        expect(breaks[0].force).toBeGreaterThan(10)
        expect(hooks).toEqual([[weak.ball, 'jointBreak', null]])
        ctx.frames(60)
        expect(breaks.length).toBe(1)
        // the broken one falls, the other is pulled back
        expect(weak.ball.position.y).toBeLessThan(3)
        expect(strong.ball.position.x).toBeLessThan(24)
    })

    test('CCD: a 2 mm disc falling flat at 48 m/s (0.4 a step, under half its radius) onto a 0.1 floor stops on it', () => {
        // the sweep starts when a body moves more than a quarter of its thinnest shape's width along the motion, not
        // half its bounding radius: the disc is 2 mm thick across its path (it passed the floor without a sweep)
        const ctx = setup(engines[1])
        const floor = ctx.add(new Mesh(new BoxGeometry(8, 0.1, 8)))
        floor.position.set(0, 2.95, 0)
        floor.updateMatrixWorld(true)
        ctx.ecp.addComponent(floor as any, tp.PhysicsColliderComponent)
        const disc = ctx.add(new Group())
        disc.position.set(0, 3.3, 0)
        disc.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(disc as any, tp.PhysicsColliderComponent).component
        c.fit = false
        c.shape = 'cylinder'
        c.radius = 1
        c.halfHeight = 0.001
        ctx.ecp.addComponent(disc as any, {type: 'PhysicsBodyComponent', state: {ccd: true, linearVelocity: [0, -48, 0], gravityScale: 0, angularDamping: 1}})
        let below = false
        for (let i = 0; i < 20; i++) { ctx.frame(); if (disc.position.y < 2.95) below = true }
        expect(below).toBe(false)
    })

    test('a second physics plugin in a viewer reports it and stays idle; the first one keeps the bodies', () => {
        const ctx = setup(engines[0])
        const b = ctx.box(1, 0, 3)
        ctx.frames(2)
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        const second = ctx.addPlugin(engines[1].create())
        expect(error).toHaveBeenCalledTimes(1)
        error.mockRestore()
        expect(second.bodyCount).toBe(0)
        const y = b.position.y
        ctx.frames(30)
        expect(b.position.y).toBeLessThan(y - 0.1)
        expect(second.bodyCount).toBe(0)
        expect(tp.getPhysicsPlugin(ctx.viewer)).toBe(ctx.plugin)
    })

    test('touch events go on after the page made 40,000 cannon-es shapes (their ids overflowed cannon-es\'s pair keys)', () => {
        // cannon-es ids come from a global counter: past 32,767 cannon-es 0.20's contact events carried null shapes (its
        // pair keys were i << 16 | j); @threepipe/cannon-es's own keeper has wide keys
        for (let i = 0; i < 40000; i++) new CANNON.Sphere(1)
        const ctx = setup(engines[1])
        const b = ctx.box(1, 0, 2)
        ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component.contactEvents = true
        const sensor = ctx.add(new Mesh(new BoxGeometry(3, 1, 3)))
        sensor.position.set(0, 1.2, 0)
        sensor.updateMatrixWorld(true)
        ctx.ecp.addComponent(sensor as any, {type: 'PhysicsColliderComponent', state: {sensor: true}})
        const events: string[] = []
        for (const t of ['touchBegin', 'sensorEnter']) ctx.plugin.addEventListener(t, () => events.push(t))
        ctx.frames(120)
        expect((ctx.plugin.world.bodies[0].shapes[0] as any).id).toBeGreaterThanOrEqual(32768)
        // the world's own keepers (the plugin replaces none), with wide keys
        for (const keeper of [ctx.plugin.world.shapeOverlapKeeper, ctx.plugin.world.bodyOverlapKeeper]) {
            expect(keeper.constructor.name).toBe('OverlapKeeper')
            expect(keeper.getKey(40001, 40000)).toBe(40000 * 2 ** 26 + 40001)
        }
        expect(events).toContain('touchBegin')
        expect(events).toContain('sensorEnter')
    })

    test('a spring with damping ratio 0 is undamped: it keeps swinging as far', () => {
        const ctx = setup(engines[1])
        const g = ctx.plugin.gravity.clone()
        ctx.plugin.gravity.set(0, 0, 0)
        const ball = ctx.add(new Mesh(new SphereGeometry(0.2, 16, 12)))
        ball.position.set(0, 5, 0)
        ball.updateMatrixWorld(true)
        // no body damping: only the spring's could take energy out
        ctx.ecp.addComponent(ball as any, {type: tp.PhysicsBodyComponent.ComponentType, state: {linearDamping: 0, angularDamping: 0, canSleep: false}})
        const j = ctx.ecp.addComponent(ball as any, tp.PhysicsJointComponent).component
        j.type = 'distance'
        j.springHertz = 1
        j.springDampingRatio = 0
        ctx.frames(2)
        // pulled 1 along x: it swings about its start
        ctx.plugin.setPose(ball, {x: 1, y: 5, z: 0})
        let late = 0
        for (let i = 0; i < 240; i++) { ctx.frame(); if (i >= 180) late = Math.max(late, Math.abs(ball.position.x)) }
        ctx.plugin.gravity.copy(g)
        expect(late).toBeGreaterThan(0.9)
    })

    test('a sleeping body on a spring follows when the other end moves', () => {
        const ctx = setup(engines[1])
        const anchor = ctx.box(0.2, 0, 6, 0, {type: 'kinematic'})
        const ball = ctx.ball(0.2, 0, 5)
        const j = ctx.ecp.addComponent(ball as any, tp.PhysicsJointComponent).component
        j.type = 'distance'
        j.springHertz = 2
        j.targetObject = anchor
        ctx.frames(600)
        expect(ctx.plugin.isSleeping(ball)).toBe(true)
        const y0 = ball.position.y
        anchor.position.x = 2
        anchor.updateMatrixWorld(true)
        ctx.frames(240)
        expect(ball.position.x).toBeGreaterThan(1.5)
        expect(ball.position.y).toBeCloseTo(y0, 1)
    })

    test('overlap with a margin reuses its cannon shapes (grown once, not every call)', () => {
        const ctx = setup(engines[1])
        const cap = {type: 'capsule' as const, radius: 0.3, halfHeight: 0.6}
        const q = {x: 0, y: 0, z: 0, w: 1}
        ctx.plugin.overlap(cap, {x: 0, y: 0.95, z: 0}, q, {margin: 0.04})
        const s1 = ctx.plugin._query.shapes[0]
        // a cast with no margin between: its own entry
        ctx.plugin.shapeCast(cap, {x: 0, y: 3, z: 0}, q, {x: 0, y: -1, z: 0})
        ctx.plugin.overlap(cap, {x: 0, y: 0.95, z: 0}, q, {margin: 0.04})
        expect(ctx.plugin._query.shapes[0]).toBe(s1)
    })
})
