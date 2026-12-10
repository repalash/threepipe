/**
 * Collider providers (`setColliderProvider` / `refreshColliders`) on both engine plugins: a package's engine colliders
 * on the body of an object's PhysicsBodyComponent (a vehicle's damage hull), in place of the fallback collider. Attached
 * when the body is made, kept over a rebuild of the component's colliders, detached before the body goes; a swap of the
 * provider's colliders, or of the body, carries the body's touches on.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import * as CANNON from '@threepipe/cannon-es'
import {BoxGeometry, Mesh, Vector3} from 'three'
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

const setup = (engine: PhysicsTestEngine) => setupPhysicsViewer(tp, engine)
type Ctx = ReturnType<typeof setup>

/** The body-level touch events as `type:<the two objects' names, sorted>`. */
function touches(plugin: any) {
    const events: string[] = []
    for (const t of ['touchBegin', 'touchEnd']) plugin.addEventListener(t, (e: any) => events.push(t + ':' + [e.objectA.name, e.objectB.name].sort().join('+')))
    return events
}

/**
 * A provider of one box collider (`half` its half extent, density 1: 1 kg for 1 m) made through the engine's API, as a
 * package makes its own. `calls` records attach and detach with the body; `swap` replaces the collider with a new one
 * (the provider rebuilt its colliders itself, as a dented hull), of another half extent if given.
 */
function boxProvider(engine: PhysicsTestEngine, ctx: Ctx, half = 0.5) {
    const calls: {call: 'attach' | 'detach', body: any}[] = []
    let current: any[] = []
    let body: any = null
    const make = (b: any, h = half) => {
        if (engine.name === 'rapier') return ctx.plugin.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(h, h, h).setDensity(1), b)
        const s = new CANNON.Box(new CANNON.Vec3(h, h, h))
        b.addShape(s)
        return s
    }
    const remove = (b: any, c: any) => {
        if (engine.name === 'rapier') { if (c.isValid()) ctx.plugin.physics.world.removeCollider(c, true) } else b.removeShape(c)
    }
    const provider: any = {
        attach(b: any) {
            calls.push({call: 'attach', body: b})
            body = b
            current = [make(b)]
            return current
        },
        detach(b: any) {
            calls.push({call: 'detach', body: b})
            for (const c of current) remove(b, c)
            current = []
            body = null
        },
        colliders: () => current,
    }
    const swap = (h = half) => {
        for (const c of current) remove(body, c)
        current = [make(body, h)]
    }
    return {provider, calls, swap, current: () => current}
}

/** A 2 m box mesh (its fallback collider would be 2 m wide) named `car`, with a provider set before its body component starts. */
function providedCar(engine: PhysicsTestEngine, ctx: Ctx, y = 0.5, options: any = {contactEvents: true}, comp: any = {}) {
    const object = ctx.add(new Mesh(new BoxGeometry(2, 2, 2)))
    object.name = 'car'
    object.position.set(0, y, 0)
    object.updateMatrixWorld(true)
    const p = boxProvider(engine, ctx)
    ctx.plugin.setColliderProvider(object, p.provider, options)
    const body = ctx.ecp.addComponent(object as any, {type: tp.PhysicsBodyComponent.ComponentType, state: {...comp}}).component as InstanceType<typeof tp.PhysicsBodyComponent>
    return {object, body, ...p}
}

/** The engine colliders (Rapier) or shapes (cannon) on a body. */
function collidersOn(engine: PhysicsTestEngine, body: any): any[] {
    if (engine.name === 'cannon') return body.shapes.slice()
    const out: any[] = []
    for (let i = 0; i < body.numColliders(); i++) out.push(body.collider(i))
    return out
}

const down = {x: 0, y: -1, z: 0}

describe.each(engines)('collider providers on $name', engine => {
    test('attached once at the start to the component\'s body, no fallback; the queries, touches and hits name the object; colliderBuilt for it', () => {
        const ctx = setup(engine)
        const built: {component: any, object: any}[] = []
        ctx.plugin.addEventListener('colliderBuilt', (e: any) => { if (e.object.name === 'car') built.push({component: e.component, object: e.object}) })
        const {object, calls, current} = providedCar(engine, ctx, 3, {contactEvents: true, hitEvents: true})
        const body = ctx.plugin.bodyOf(object)
        expect(body).toBeTruthy()
        expect(calls).toEqual([{call: 'attach', body}])
        // only the provider's collider (the 2 m mesh's fallback would be there too)
        expect(collidersOn(engine, body)).toEqual(current())
        expect(built).toEqual([{component: null, object}])
        // the 1 m box at x 0, nothing at x 0.8 (inside the mesh's 2 m)
        const hit = ctx.plugin.raycast({x: 0, y: 10, z: 0}, down, 100)
        expect(hit?.object).toBe(object)
        expect(hit?.collider).toBe(object)
        expect(hit?.distance).toBeCloseTo(6.5, 3)
        expect(ctx.plugin.raycast({x: 0.8, y: 10, z: 0}, down, 100)?.object).toBe(ctx.ground)
        const events = touches(ctx.plugin)
        const hits: string[] = []
        ctx.plugin.addEventListener('hit', (e: any) => hits.push([e.objectA.name, e.objectB.name].sort().join('+')))
        ctx.frames(120)
        // (on cannon it bounces: the provider's shape has cannon-es's default contact material)
        expect(events[0]).toBe('touchBegin:car+ground')
        expect(events.every(e => e.endsWith(':car+ground'))).toBe(true)
        expect(hits[0]).toBe('car+ground')
        expect(object.position.y).toBeCloseTo(0.5, 1)
        expect(calls.length).toBe(1)
    })

    test('a collider component added to the body: the provided collider stays (not attached again), still registered', () => {
        const ctx = setup(engine)
        const {object, calls, current} = providedCar(engine, ctx)
        ctx.frames(60)
        const events = touches(ctx.plugin)
        const provided = current()[0]
        // a 0.5 m box 2 m along x, a child with its own collider component
        const child = ctx.add(new Mesh(new BoxGeometry(0.5, 0.5, 0.5)), object)
        child.name = 'arm'
        child.position.set(2, 0, 0)
        child.updateMatrixWorld(true)
        ctx.ecp.addComponent(child as any, tp.PhysicsColliderComponent)
        const body = ctx.plugin.bodyOf(object)
        expect(calls.length).toBe(1)
        const cols = collidersOn(engine, body)
        expect(cols.length).toBe(2)
        expect(cols).toContain(provided)
        expect(ctx.plugin.raycast({x: 0, y: 10, z: 0}, down, 100)?.collider).toBe(object)
        const arm = ctx.plugin.raycast({x: 2, y: 10, z: 0}, down, 100)
        expect(arm?.object).toBe(object)
        expect(arm?.collider).toBe(child)
        // the provided collider's touch with the ground goes on
        ctx.frames(10)
        expect(events).toEqual([])
    })

    test('refreshColliders after the provider made its body heavier: a spring joint on it keeps its hertz (the sag stays g / (2 pi f)^2)', () => {
        const ctx = setup(engine)
        const {object, swap} = providedCar(engine, ctx, 5)
        const j = ctx.ecp.addComponent(object as any, tp.PhysicsJointComponent).component
        j.type = 'distance'
        j.springHertz = 2
        j.springDampingRatio = 1
        const p = new Vector3()
        const sag = () => { ctx.frames(240); ctx.plugin.getPose(object, p); return 5 - p.y }
        const light = sag()
        // a box 1.6 m wide for 1 m: 4.1 times the mass
        swap(0.8)
        ctx.plugin.refreshColliders(object)
        const heavy = sag()
        expect(light).toBeGreaterThan(0.03)
        expect(heavy / light).toBeCloseTo(1, 1)
    })

    test('refreshColliders after the provider swapped its collider: no body-level touchEnd / touchBegin, the new collider begins before the old one ends; lifted: one touchEnd', () => {
        const ctx = setup(engine)
        const {object, swap, current} = providedCar(engine, ctx)
        ctx.frames(60)
        const events = touches(ctx.plugin)
        const colliderEvents: string[] = []
        for (const t of ['colliderTouchBegin', 'colliderTouchEnd']) ctx.plugin.addEventListener(t, () => colliderEvents.push(t))
        const old = current()[0]
        swap()
        ctx.plugin.refreshColliders(object)
        expect(current()[0]).not.toBe(old)
        expect(ctx.plugin.raycast({x: 0, y: 10, z: 0}, down, 100)?.object).toBe(object)
        ctx.frames(10)
        expect(events).toEqual([])
        expect(colliderEvents).toEqual(['colliderTouchBegin', 'colliderTouchEnd'])
        ctx.plugin.setPose(object, {x: 0, y: 5, z: 0})
        ctx.frames(3)
        expect(events).toEqual(['touchEnd:car+ground'])
    })

    test('refreshColliders on a sleeping body after its collider shrank (no events asked): it wakes and settles lower', () => {
        const ctx = setup(engine)
        const {object, swap} = providedCar(engine, ctx, 0.5, {})
        ctx.frames(60 * 6)
        expect(ctx.plugin.isSleeping(object)).toBe(true)
        expect(object.position.y).toBeCloseTo(0.5, 1)
        swap(0.25)
        ctx.plugin.refreshColliders(object)
        ctx.frames(60)
        expect(object.position.y).toBeCloseTo(0.25, 1)
    })

    test('a setting that remakes the engine body: detach from the old body, then attach to the new one; no body-level end and begin with the ground', () => {
        const ctx = setup(engine)
        const {object, body: comp, calls} = providedCar(engine, ctx)
        ctx.frames(60)
        const events = touches(ctx.plugin)
        const old = ctx.plugin.bodyOf(object)
        // a type change remakes the body on both engines (cannon-es and Rapier have no type setter that keeps it)
        comp.type = 'kinematic'
        const now = ctx.plugin.bodyOf(object)
        expect(now).not.toBe(old)
        expect(calls).toEqual([{call: 'attach', body: old}, {call: 'detach', body: old}, {call: 'attach', body: now}])
        ctx.frames(10)
        expect(events).toEqual([])
        expect(ctx.plugin.raycast({x: 0, y: 10, z: 0}, down, 100)?.object).toBe(object)
    })

    test('a held contact (holdContact) of a swapped collider: re-held on the new one, the touch goes on; the old hold ends with its collider', () => {
        const ctx = setup(engine)
        ctx.plugin.gravity.set(0, 0, 0)
        const ground = engine.name === 'rapier' ? ctx.plugin.colliderOf(ctx.groundCollider) : ctx.plugin.shapesOf(ctx.groundCollider)[0]
        // 2.5 m above the ground: no engine contact, only the holds
        const {object, swap, current} = providedCar(engine, ctx, 3)
        ctx.frame()
        const events = touches(ctx.plugin)
        const colliderEvents: string[] = []
        for (const t of ['colliderTouchBegin', 'colliderTouchEnd']) ctx.plugin.addEventListener(t, () => colliderEvents.push(t))
        expect(ctx.plugin.holdContact(current()[0], ground)).toBe(true)
        ctx.frame()
        expect(events).toEqual(['touchBegin:car+ground'])
        // the hull rebuilt: the new collider held before the next step, the old one (gone) never released
        swap()
        ctx.plugin.refreshColliders(object)
        expect(ctx.plugin.holdContact(current()[0], ground)).toBe(true)
        ctx.frames(5)
        expect(events).toEqual(['touchBegin:car+ground'])
        expect(colliderEvents).toEqual(['colliderTouchBegin', 'colliderTouchBegin', 'colliderTouchEnd'])
        ctx.plugin.releaseHeldContact(current()[0], ground)
        ctx.frame()
        expect(events).toEqual(['touchBegin:car+ground', 'touchEnd:car+ground'])
        // swapped again while held, not held on the new one: the touch ends after the next step
        events.length = 0
        ctx.plugin.holdContact(current()[0], ground)
        ctx.frame()
        swap()
        ctx.plugin.refreshColliders(object)
        ctx.frames(3)
        expect(events).toEqual(['touchBegin:car+ground', 'touchEnd:car+ground'])
    })

    test('the play\'s stop detaches (touchEnd) and keeps the provider: the next play attaches again; removing the plugin detaches and forgets it', () => {
        const ctx = setup(engine)
        const {object, calls} = providedCar(engine, ctx)
        const events = touches(ctx.plugin)
        ctx.frames(60)
        expect(events).toEqual(['touchBegin:car+ground'])
        const first = ctx.plugin.bodyOf(object)
        ctx.ecp.stop()
        expect(calls.map(c => c.call)).toEqual(['attach', 'detach'])
        expect(calls[1].body).toBe(first)
        expect(events).toEqual(['touchBegin:car+ground', 'touchEnd:car+ground'])
        expect(ctx.plugin.hasBody(object)).toBe(false)
        ctx.ecp.start()
        expect(calls.map(c => c.call)).toEqual(['attach', 'detach', 'attach'])
        expect(calls[2].body).toBe(ctx.plugin.bodyOf(object))
        ctx.frames(60)
        expect(events.slice(2)).toEqual(['touchBegin:car+ground'])
        // removed: detached; added again (an engine switch back), it no longer has the provider: the fallback
        const plugin = ctx.plugin
        ctx.removePlugin(plugin)
        expect(calls.map(c => c.call)).toEqual(['attach', 'detach', 'attach', 'detach'])
        ctx.addPlugin(plugin)
        expect(calls.length).toBe(4)
        expect(collidersOn(engine, plugin.bodyOf(object)).length).toBe(1)
        expect(plugin.raycast({x: 0.8, y: 10, z: 0}, down, 100)?.object).toBe(object)
    })

    test('setColliderProvider(object, null) while playing: detached, its touches end at once, the fallback comes back; another provider is attached', () => {
        const ctx = setup(engine)
        const {object, calls} = providedCar(engine, ctx)
        ctx.frames(60)
        const events = touches(ctx.plugin)
        const body = ctx.plugin.bodyOf(object)
        ctx.plugin.setColliderProvider(object, null)
        expect(calls).toEqual([{call: 'attach', body}, {call: 'detach', body}])
        expect(events).toEqual(['touchEnd:car+ground'])
        // the same body, its 2 m fallback
        expect(ctx.plugin.bodyOf(object)).toBe(body)
        expect(collidersOn(engine, body).length).toBe(1)
        expect(ctx.plugin.raycast({x: 0.8, y: 10, z: 0}, down, 100)?.object).toBe(object)
        // (the fallback has no contact events)
        ctx.frames(60)
        expect(events).toEqual(['touchEnd:car+ground'])
        // another provider: the fallback goes, the new one is attached
        const second = boxProvider(engine, ctx)
        ctx.plugin.setColliderProvider(object, second.provider, {contactEvents: true})
        expect(second.calls).toEqual([{call: 'attach', body}])
        expect(collidersOn(engine, body)).toEqual(second.current())
        expect(ctx.plugin.raycast({x: 0.8, y: 10, z: 0}, down, 100)?.object).toBe(ctx.ground)
        expect(calls.length).toBe(2)
    })

    test('mass: the provided colliders bring their own', () => {
        const ctx = setup(engine)
        ctx.plugin.gravity.set(0, 0, 0)
        if (engine.name === 'rapier') {
            // the colliders' own masses (1 kg for the 1 m box): the component's mass scales its collider components' only
            const a = providedCar(engine, ctx, 5, {}, {mass: 5})
            expect(ctx.plugin.getMass(a.object)).toBeCloseTo(1, 3)
            // a 1 m collider component on the body: scaled to 5 kg, the provided 1 kg on top
            const child = ctx.add(new Mesh(new BoxGeometry(1, 1, 1)), a.object)
            child.position.set(2, 0, 0)
            child.updateMatrixWorld(true)
            ctx.ecp.addComponent(child as any, tp.PhysicsColliderComponent)
            expect(ctx.plugin.getMass(a.object)).toBeCloseTo(6, 3)
            expect(a.current()[0].mass()).toBeCloseTo(1, 3)
            return
        }
        // cannon-es: the component's mass (its mass, else its shapes' volume mass) plus the provider's
        const make = (x: number, comp: any, mass?: number) => {
            const object = ctx.add(new Mesh(new BoxGeometry(2, 2, 2)))
            object.position.set(x, 5, 0)
            object.updateMatrixWorld(true)
            const p = boxProvider(engine, ctx)
            if (mass !== undefined) p.provider.mass = () => mass
            ctx.plugin.setColliderProvider(object, p.provider)
            ctx.ecp.addComponent(object as any, {type: tp.PhysicsBodyComponent.ComponentType, state: comp})
            return {object, provider: p.provider}
        }
        expect(ctx.plugin.getMass(make(0, {mass: 5}, 2).object)).toBeCloseTo(7, 5)
        expect(ctx.plugin.getMass(make(5, {}, 3).object)).toBeCloseTo(3, 5)
        // no mass at all: 1 kg
        expect(ctx.plugin.getMass(make(10, {}).object)).toBeCloseTo(1, 5)
        // a 1 m collider component (1 kg from its volume) and the provider's 2 kg; refreshed with a new provider mass
        const v = make(15, {}, 2)
        const child = ctx.add(new Mesh(new BoxGeometry(1, 1, 1)), v.object)
        child.position.set(2, 0, 0)
        child.updateMatrixWorld(true)
        ctx.ecp.addComponent(child as any, tp.PhysicsColliderComponent)
        expect(ctx.plugin.getMass(v.object)).toBeCloseTo(3, 5)
        // a spring to the world, its stiffness from the body's mass
        let spring: any = null
        ctx.plugin.addEventListener('jointBuilt', (e: any) => { spring = e.joint.spring })
        ctx.ecp.addComponent(v.object as any, {type: tp.PhysicsJointComponent.ComponentType, state: {type: 'distance', springHertz: 2}})
        ctx.plugin.constraintOf(tp.EntityComponentPlugin.GetComponent(v.object as any, tp.PhysicsJointComponent)!)
        expect(spring).toBeTruthy()
        const stiffness = spring.stiffness
        v.provider.mass = () => 4
        ctx.plugin.sleep(v.object)
        ctx.plugin.refreshColliders(v.object)
        expect(ctx.plugin.getMass(v.object)).toBeCloseTo(5, 5)
        // a new mass wakes it and its springs take it (as a change of the component's mass): 5 kg against 3
        expect(ctx.plugin.isSleeping(v.object)).toBe(false)
        expect(spring.stiffness / stiffness).toBeCloseTo(5 / 3, 5)
    })

    test('ccd on a body whose only collider is a provider\'s: a fast body stops at a thin wall (not through it)', () => {
        const ctx = setup(engine)
        ctx.plugin.gravity.set(0, 0, 0)
        const wall = ctx.add(new Mesh(new BoxGeometry(6, 6, 0.05)))
        wall.name = 'wall'
        wall.position.set(0, 3, 6)
        wall.updateMatrixWorld(true)
        ctx.ecp.addComponent(wall as any, tp.PhysicsColliderComponent)
        const {object} = providedCar(engine, ctx, 3, {}, {ccd: true})
        ctx.frame()
        // 150 m/s: 1.25 m in a 120 Hz step, past the 5 cm wall in one
        ctx.plugin.setVelocity(object, {x: 0, y: 0, z: 150})
        ctx.frames(30)
        expect(object.position.z).toBeLessThan(6)
    })

    test('a provider on a character: warned, ignored (its collider is its own)', () => {
        const ctx = setup(engine)
        const object = ctx.add(new Mesh(new BoxGeometry(0.5, 1.8, 0.5)))
        object.position.set(0, 1, 0)
        object.updateMatrixWorld(true)
        const character = ctx.ecp.addComponent(object as any, tp.CharacterControllerComponent).component
        const p = boxProvider(engine, ctx)
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        ctx.plugin.setColliderProvider(object, p.provider)
        expect(warn).toHaveBeenCalledTimes(1)
        warn.mockRestore()
        ctx.frames(10)
        expect(p.calls).toEqual([])
        expect(ctx.plugin.getVelocity(object, new Vector3())).toBe(true)
        // not kept either: a body component that takes the character's place builds its fallback
        ctx.ecp.removeComponent(object as any, character.uuid)
        ctx.ecp.addComponent(object as any, tp.PhysicsBodyComponent)
        expect(p.calls).toEqual([])
        expect(ctx.plugin.raycast({x: 0, y: 10, z: 0}, down, 100)?.object).toBe(object)
    })
})
