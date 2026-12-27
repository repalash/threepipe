/**
 * The engine plugins' extension points, so a user never has to patch one: the build events (`bodyBuilt`,
 * `colliderBuilt`, `jointBuilt`) on both engines, sent on every (re)build so tweaks made in them survive rebuilds;
 * Rapier's options for fallback and character colliders and its extra ColliderOptions; cannon's body, shape, contact
 * material, joint force and broad phase options.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import * as CANNON from '@threepipe/cannon-es'
import {BoxGeometry, Group, Mesh, Vector3} from 'three'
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

/** Records the build events as they come. */
function builds(plugin: any) {
    const events: {type: string, e: any}[] = []
    for (const t of ['bodyBuilt', 'colliderBuilt', 'jointBuilt']) plugin.addEventListener(t, (e: any) => events.push({type: t, e: {...e}}))
    return events
}

/** The engine body's linear damping (Rapier's own value, or cannon-es's). */
const damping = (engine: PhysicsTestEngine, body: any) => engine.name === 'rapier' ? body.linearDamping() : body.linearDamping
const setDamping = (engine: PhysicsTestEngine, body: any, d: number) => engine.name === 'rapier' ? body.setLinearDamping(d) : body.linearDamping = d

describe.each(engines)('build events on $name', engine => {
    test('bodyBuilt and colliderBuilt for a body with a collider component, after its colliders; colliderBuilt with a null body or the static body for a fixed collider', () => {
        const ctx = setup(engine)
        const events = builds(ctx.plugin)
        const b = ctx.box(1, 0, 3)
        const bc = tp.EntityComponentPlugin.GetComponent(b as any, tp.PhysicsBodyComponent)!
        const cc = ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
        const body = ctx.plugin.bodyOf(b)
        expect(body).toBeTruthy()
        // the box got a fallback first, then its collider component's collider (a rebuild of its colliders)
        const last = events.filter(x => x.type === 'colliderBuilt').at(-1)!.e
        expect(last.component).toBe(cc)
        expect(last.object).toBe(b)
        expect(last.body).toBe(body)
        if (engine.name === 'rapier') expect(last.collider).toBe(ctx.plugin.colliderOf(cc))
        else expect(last.shapes).toEqual([...ctx.plugin.shapesOf(cc)])
        const bodies = events.filter(x => x.type === 'bodyBuilt')
        expect(bodies.length).toBe(1)
        expect(bodies[0].e.component).toBe(bc)
        expect(bodies[0].e.object).toBe(b)
        expect(bodies[0].e.body).toBe(body)
        // its first colliderBuilt (the fallback) came before its bodyBuilt
        expect(events.findIndex(x => x.type === 'colliderBuilt')).toBeLessThan(events.findIndex(x => x.type === 'bodyBuilt'))
        // the ground, a collider without a body, built again by a reset
        events.length = 0
        ctx.plugin.reset()
        const ground = events.find(x => x.type === 'colliderBuilt' && x.e.component === ctx.groundCollider)!.e
        expect(ground.object).toBe(ctx.ground)
        if (engine.name === 'rapier') {
            expect(ground.body).toBeNull()
            expect(ground.collider).toBe(ctx.plugin.colliderOf(ctx.groundCollider))
        } else {
            // cannon-es has no collider without a body: the collider's own static body
            expect(ground.body.type).toBe(CANNON.Body.STATIC)
            expect(ground.shapes).toEqual([...ctx.plugin.shapesOf(ctx.groundCollider)])
        }
    })

    test('a fallback collider (a body without collider components) has a colliderBuilt with a null component', () => {
        const ctx = setup(engine)
        const events = builds(ctx.plugin)
        const b = ctx.box(1, 0, 3)
        const c = events.filter(x => x.type === 'colliderBuilt')
        expect(c.length).toBe(1)
        expect(c[0].e.component).toBeNull()
        expect(c[0].e.object).toBe(b)
        expect(c[0].e.body).toBe(ctx.plugin.bodyOf(b))
        if (engine.name === 'rapier') expect(c[0].e.collider.parent()).toBe(ctx.plugin.bodyOf(b))
        else expect(c[0].e.shapes.every((s: any) => s.body === ctx.plugin.bodyOf(b))).toBe(true)
    })

    test('a character: bodyBuilt with its component, colliderBuilt with a null component; again when its shape changes', () => {
        const ctx = setup(engine)
        const events = builds(ctx.plugin)
        const hero = ctx.add(new Group())
        hero.position.set(0, 0.2, 0)
        hero.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(hero as any, {type: tp.CharacterControllerComponent.ComponentType, state: {mode: 'kinematic'}}).component
        const body = ctx.plugin.bodyOf(hero)
        expect(events.map(x => x.type)).toEqual(['colliderBuilt', 'bodyBuilt'])
        expect(events[0].e.component).toBeNull()
        expect(events[0].e.object).toBe(hero)
        expect(events[0].e.body).toBe(body)
        expect(events[1].e.component).toBe(c)
        expect(events[1].e.body).toBe(body)
        events.length = 0
        c.radius = 0.4
        expect(events.map(x => x.type)).toEqual(['colliderBuilt', 'bodyBuilt'])
        expect(events[1].e.body).toBe(ctx.plugin.bodyOf(hero))
        expect(events[1].e.body).not.toBe(body)
    })

    test('jointBuilt with the engine joint, before the next step; again after a motor change rebuilds it', () => {
        const ctx = setup(engine)
        const events = builds(ctx.plugin)
        const b = ctx.box(0.5, 0, 4)
        const j = ctx.ecp.addComponent(b as any, tp.PhysicsJointComponent).component
        j.type = 'spherical'
        ctx.frame()
        const joints = events.filter(x => x.type === 'jointBuilt')
        expect(joints.length).toBe(1)
        expect(joints[0].e.component).toBe(j)
        if (engine.name === 'rapier') expect(joints[0].e.joint).toBe(ctx.plugin.jointOf(j))
        else expect(joints[0].e.joint.constraint).toBe(ctx.plugin.constraintOf(j))
        j.collideConnected = true
        ctx.frame()
        expect(events.filter(x => x.type === 'jointBuilt').length).toBe(2)
    })

    test('a tweak made in bodyBuilt survives a rebuild (a type change makes a new body); one made once from code does not', () => {
        const ctx = setup(engine)
        ctx.plugin.gravity.set(0, 0, 0)
        const tweaked = ctx.box(1, 0, 3)
        const plain = ctx.box(1, 3, 3)
        ctx.plugin.addEventListener('bodyBuilt', (e: any) => { if (e.object === tweaked) setDamping(engine, e.body, 0.75) })
        // the listener came after the first build: a rebuild applies it
        const tc = tp.EntityComponentPlugin.GetComponent(tweaked as any, tp.PhysicsBodyComponent)!
        const pc = tp.EntityComponentPlugin.GetComponent(plain as any, tp.PhysicsBodyComponent)!
        setDamping(engine, ctx.plugin.bodyOf(plain), 0.75)
        for (const c of [tc, pc]) { c.type = 'kinematic'; c.type = 'dynamic' }
        ctx.frames(2)
        expect(damping(engine, ctx.plugin.bodyOf(tweaked))).toBeCloseTo(0.75, 6)
        expect(damping(engine, ctx.plugin.bodyOf(plain))).not.toBeCloseTo(0.75, 6)
        // and after a reset
        ctx.plugin.reset()
        expect(damping(engine, ctx.plugin.bodyOf(tweaked))).toBeCloseTo(0.75, 6)
    })

    test('a build listener that throws is reported once and the body, its colliders and the other listeners go on', () => {
        const ctx = setup(engine)
        const err = vi.spyOn(console, 'error').mockImplementation(() => {})
        const seen: string[] = []
        for (const t of ['bodyBuilt', 'colliderBuilt']) {
            ctx.plugin.addEventListener(t, () => { throw new Error('bad listener') })
            ctx.plugin.addEventListener(t, () => seen.push(t))
        }
        const b = ctx.box(1, 0, 3)
        ctx.box(1, 3, 3)
        expect(ctx.plugin.hasBody(b)).toBe(true)
        expect(seen).toEqual(['colliderBuilt', 'bodyBuilt', 'colliderBuilt', 'bodyBuilt'])
        ctx.frames(90)
        // fell onto the ground: its collider is there
        expect(b.position.y).toBeLessThan(0.7)
        expect(b.position.y).toBeGreaterThan(0.3)
        const reports = err.mock.calls.filter(c => String(c[0]).includes('listener threw'))
        expect(reports.map(c => String(c[0]))).toEqual([
            expect.stringContaining('a colliderBuilt listener threw'), expect.stringContaining('a bodyBuilt listener threw'),
        ])
        err.mockRestore()
    })

    test('a colliderBuilt listener that rebuilds the body (a body setting changed): the new body is set up and bound, once', () => {
        const ctx = setup(engine)
        const events = builds(ctx.plugin)
        let changed = false
        ctx.plugin.addEventListener('colliderBuilt', (e: any) => {
            if (changed) return
            changed = true
            // a body setting: rebuilds the body from inside its own build
            const body = tp.EntityComponentPlugin.GetComponent(e.object, tp.PhysicsBodyComponent) as any
            if (body) body.canSleep = false
        })
        const b = ctx.box(1, 0, 3)
        expect(changed).toBe(true)
        expect(ctx.plugin.hasBody(b)).toBe(true)
        // one bodyBuilt: the replacement's (the first body was removed before its own)
        expect(events.filter(x => x.type === 'bodyBuilt').length).toBe(1)
        ctx.frames(90)
        // the replacement moves its object: fell onto the ground
        expect(b.position.y).toBeLessThan(0.7)
        expect(b.position.y).toBeGreaterThan(0.3)
    })
})

describe('RapierPhysicsPlugin options', () => {
    const rapier = engines[0]

    test('activeHooks, solverGroups, the combine rules and the contact skin reach the collider', () => {
        const ctx = setup(rapier)
        ctx.plugin.colliderOptions = () => ({
            activeHooks: RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS, solverGroups: rp.collisionGroups(0x2, 0x4),
            frictionCombineRule: RAPIER.CoefficientCombineRule.Max, restitutionCombineRule: RAPIER.CoefficientCombineRule.Min, contactSkin: 0.01,
        })
        const b = ctx.box(1, 0, 3)
        const cc = ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
        const col = ctx.plugin.colliderOf(cc)
        expect(col.activeHooks()).toBe(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS)
        expect(col.solverGroups()).toBe(rp.collisionGroups(0x2, 0x4))
        expect(col.frictionCombineRule()).toBe(RAPIER.CoefficientCombineRule.Max)
        expect(col.restitutionCombineRule()).toBe(RAPIER.CoefficientCombineRule.Min)
        expect(col.contactSkin()).toBeCloseTo(0.01, 6)
        // the ground (no options before it was built) keeps the defaults
        const g = ctx.plugin.colliderOf(ctx.groundCollider)
        expect(g.activeHooks()).toBe(RAPIER.ActiveHooks.NONE)
        expect(g.solverGroups() >>> 0).toBe(0xffffffff)
    })

    test('a collider made a sensor by colliderOptions is the sensor in sensorEnter / sensorExit (not the body passing through it)', () => {
        const ctx = setup(rapier)
        const gate = ctx.add(new Mesh(new BoxGeometry(2, 0.2, 2)))
        gate.position.set(0, 2, 0)
        gate.updateMatrixWorld(true)
        ctx.plugin.colliderOptions = (c: any) => c.object === gate ? {sensor: true} : undefined
        const gc = ctx.ecp.addComponent(gate as any, tp.PhysicsColliderComponent).component
        expect(gc.sensor).toBe(false)
        expect(ctx.plugin.colliderOf(gc).isSensor()).toBe(true)
        const ball = ctx.ball(0.2, 0, 3.5)
        const events: [string, any, any][] = []
        for (const t of ['sensorEnter', 'sensorExit']) ctx.plugin.addEventListener(t, (e: any) => events.push([t, e.sensor, e.other]))
        ctx.frames(90)
        expect(events.map(e => e[0])).toEqual(['sensorEnter', 'sensorExit'])
        for (const [, sensor, other] of events) { expect(sensor).toBe(gate); expect(other).toBe(ball) }
    })

    test('a collider with the FILTER_CONTACT_PAIRS hook goes through the contact filters; solver groups that do not match push nothing', () => {
        const ctx = setup(rapier)
        const filtered = ctx.box(1, 0, 2)
        const ghost = ctx.box(1, 3, 2)
        const plain = ctx.box(1, 6, 2)
        const fc = ctx.ecp.addComponent(filtered as any, tp.PhysicsColliderComponent).component
        const gc = ctx.ecp.addComponent(ghost as any, tp.PhysicsColliderComponent).component
        ctx.ecp.addComponent(plain as any, tp.PhysicsColliderComponent)
        ctx.plugin.colliderOptions = (c: any) => c === fc ? {activeHooks: RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS} : c === gc ? {solverGroups: rp.collisionGroups(0xffff, 0)} : undefined
        // rebuilt with the options: a reset builds everything again
        ctx.plugin.reset()
        const fh = ctx.plugin.colliderOf(fc).handle
        ctx.plugin.physics.contactFilters.push((c1: number, c2: number) => c1 !== fh && c2 !== fh)
        ctx.frames(120)
        expect(filtered.position.y).toBeLessThan(-2)
        expect(ghost.position.y).toBeLessThan(-2)
        expect(plain.position.y).toBeCloseTo(0.5, 1)
    })

    test('fallbackColliderOptions reach a body\'s fallback collider (and its mass), characterOptions a character\'s body and collider', () => {
        const ctx = setup(rapier)
        ctx.plugin.fallbackColliderOptions = () => ({friction: 0.123, solverGroups: rp.collisionGroups(0x8, 0xffff), mass: 3})
        ctx.plugin.characterOptions = () => ({body: {dominance: 5}, collider: {solverGroups: rp.collisionGroups(0x10, 0xffff), friction: 0.2}})
        const b = ctx.box(1, 0, 3)
        const fall = ctx.plugin.bodyOf(b).collider(0)
        expect(fall.friction()).toBeCloseTo(0.123, 6)
        expect(fall.solverGroups()).toBe(rp.collisionGroups(0x8, 0xffff))
        expect(ctx.plugin.getMass(b)).toBeCloseTo(3, 4)
        // a mass change re-masses the body's colliders: the fallback's mass option holds
        tp.EntityComponentPlugin.GetComponent(b as any, tp.PhysicsBodyComponent)!.mass = 0
        expect(ctx.plugin.getMass(b)).toBeCloseTo(3, 4)
        const hero = ctx.add(new Group())
        hero.position.set(4, 0.2, 0)
        hero.updateMatrixWorld(true)
        ctx.ecp.addComponent(hero as any, {type: tp.CharacterControllerComponent.ComponentType, state: {mode: 'kinematic'}})
        const hb = ctx.plugin.bodyOf(hero)
        expect(hb.dominanceGroup()).toBe(5)
        expect(hb.collider(0).solverGroups()).toBe(rp.collisionGroups(0x10, 0xffff))
        expect(hb.collider(0).friction()).toBeCloseTo(0.2, 6)
        // the plugin's own still hold where not given: no sleep
        expect(hb.isSleeping()).toBe(false)
    })

    test('a kinematic character\'s controller collides with what its collider\'s collision groups allow', () => {
        const ctx = setup(rapier)
        // the ground in group 2; the character's collider only interacts with group 1
        ctx.plugin.colliderOptions = (c: any) => c === ctx.groundCollider ? {membership: 0x2} : undefined
        ctx.plugin.characterOptions = () => ({collider: {membership: 0x1, filter: 0x1}})
        const hero = ctx.add(new Group())
        hero.position.set(0, 0.2, 0)
        hero.updateMatrixWorld(true)
        ctx.ecp.addComponent(hero as any, {type: tp.CharacterControllerComponent.ComponentType, state: {mode: 'kinematic'}})
        ctx.plugin.reset()
        ctx.frames(60)
        // it falls through the ground (before, the controller ignored the groups and stood on it)
        expect(hero.position.y).toBeLessThan(-1)
    })

    test('without the new options a fallback has the core collider defaults (as on cannon) and a character no friction', () => {
        const ctx = setup(rapier)
        const b = ctx.box(1, 0, 3)
        const fall = ctx.plugin.bodyOf(b).collider(0)
        expect(fall.friction()).toBeCloseTo(tp.physicsColliderDefaults.friction, 6)
        expect(fall.restitution()).toBeCloseTo(tp.physicsColliderDefaults.restitution, 6)
        expect(fall.density()).toBeCloseTo(tp.physicsColliderDefaults.density, 6)
        const hero = ctx.add(new Group())
        ctx.ecp.addComponent(hero as any, {type: tp.CharacterControllerComponent.ComponentType, state: {mode: 'kinematic'}})
        expect(ctx.plugin.bodyOf(hero).collider(0).friction()).toBe(0)
    })
})

describe.each(engines)('events through IPhysicsPlugin on $name', engine => {
    test('addEventListener / hasEventListener / removeEventListener are in the contract, typed by PhysicsPluginEventMap', () => {
        const ctx = setup(engine)
        const physics: tp.IPhysicsPlugin = tp.getPhysicsPlugin(ctx.viewer)!
        expect(physics).toBe(ctx.plugin)
        const steps: number[] = []
        const onStep = (e: {dt: number}) => { steps.push(e.dt) }
        physics.addEventListener('step', onStep)
        expect(physics.hasEventListener('step', onStep)).toBe(true)
        ctx.frames(2)
        expect(steps.length).toBeGreaterThan(0)
        expect(steps[0]).toBeCloseTo(1 / physics.stepRate, 6)
        physics.removeEventListener('step', onStep)
        expect(physics.hasEventListener('step', onStep)).toBe(false)
        const n = steps.length
        ctx.frames(2)
        expect(steps.length).toBe(n)
        // guarded as before: a throwing listener is reported, the simulation goes on
        const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        const bad = () => { throw new Error('listener') }
        physics.addEventListener('step', bad)
        ctx.frames(2)
        expect(physics.running).toBe(true)
        expect(err).toHaveBeenCalled()
        physics.removeEventListener('step', bad)
        err.mockRestore()
    })
})

describe.each(engines)('adoptColliders on $name', engine => {
    /** A level box (4 x 1 x 4, top at y 0) at x 50 made with the engine's own API, and its engine colliders. */
    const level = (ctx: ReturnType<typeof setup>) => {
        const root = ctx.add(new Group())
        root.name = 'level'
        const mesh = new Mesh(new BoxGeometry(4, 1, 4))
        mesh.position.set(50, -0.5, 0)
        root.add(mesh)
        root.updateMatrixWorld(true)
        if (engine.name === 'rapier') return {root, colliders: rp.createFixedColliders(ctx.plugin.physics, root).colliders.map(c => c.collider)}
        const body = new CANNON.Body({type: CANNON.Body.STATIC, position: new CANNON.Vec3(50, -0.5, 0)})
        body.addShape(new CANNON.Box(new CANNON.Vec3(2, 0.5, 2)))
        ctx.plugin.world.addBody(body)
        return {root, colliders: [body]}
    }
    const down = (ctx: ReturnType<typeof setup>) => ctx.plugin.raycast({x: 50, y: 3, z: 1.5}, {x: 0, y: -1, z: 0}, 10)

    test('the queries see colliders made with the engine\'s API once adopted, and name the object; their events too; release gives them back', () => {
        const ctx = setup(engine)
        const {root, colliders} = level(ctx)
        ctx.frames(1)
        // not the plugin's: the queries skip them (bodies still collide with them)
        expect(down(ctx)).toBeNull()
        ctx.plugin.adoptColliders(root, colliders, {contactEvents: true})
        ctx.frames(1)
        const hit = down(ctx)
        expect(hit?.object).toBe(root)
        expect(hit?.distance).toBeCloseTo(3, 2)
        expect(ctx.plugin.hasBody(root)).toBe(false)
        // a ball lands on it: a touch with the level
        const touched: any[] = []
        ctx.plugin.addEventListener('touchBegin', (e: any) => touched.push(e))
        const ball = ctx.ball(0.3, 50, 1.5)
        ctx.frames(90)
        expect(ball.position.y).toBeCloseTo(0.3, 1)
        const pair = (e: any) => [e.objectA, e.objectB].includes(root) && [e.objectA, e.objectB].includes(ball)
        expect(touched.some(pair)).toBe(true)
        // a reset leaves them
        ctx.plugin.reset()
        ctx.frames(1)
        expect(down(ctx)?.object).toBe(root)
        const ended: any[] = []
        ctx.plugin.addEventListener('touchEnd', (e: any) => ended.push(e))
        // the reset put the ball back up: it lands again
        ctx.frames(90)
        expect(ball.position.y).toBeCloseTo(0.3, 1)
        ctx.plugin.releaseColliders(root)
        ctx.frames(1)
        expect(down(ctx)).toBeNull()
        // the ball's touch with them ended (it still rests on them)
        expect(ended.some(pair)).toBe(true)
        ctx.frames(30)
        expect(ball.position.y).toBeCloseTo(0.3, 1)
    })

    test('skipped (warned): colliders the plugin has already, and colliders on a moving body', () => {
        const ctx = setup(engine)
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        try {
            const b = ctx.box(1, 0, 3)
            const own = engine.name === 'rapier' ? ctx.plugin.bodyOf(b).collider(0) : ctx.plugin.bodyOf(b)
            const o = ctx.add(new Group())
            ctx.plugin.adoptColliders(o, [own])
            expect(warn).toHaveBeenCalled()
            warn.mockClear()
            let moving: any
            if (engine.name === 'rapier') {
                const body = ctx.plugin.physics.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(-50, 2, 0))
                moving = ctx.plugin.physics.world.createCollider(RAPIER.ColliderDesc.ball(0.5), body)
            } else {
                moving = new CANNON.Body({mass: 1, position: new CANNON.Vec3(-50, 2, 0)})
                moving.addShape(new CANNON.Sphere(0.5))
                ctx.plugin.world.addBody(moving)
            }
            ctx.plugin.adoptColliders(o, [moving])
            expect(warn).toHaveBeenCalled()
            ctx.frames(1)
            expect(ctx.plugin.raycast({x: -50, y: 5, z: 0}, {x: 0, y: -1, z: 0}, 10)).toBeNull()
            // the component box is still its own
            expect(ctx.plugin.raycast({x: 0, y: 10, z: 0}, {x: 0, y: -1, z: 0}, 20)?.object).toBe(b)
        } finally {
            warn.mockRestore()
        }
    })

    test('adoptBody refuses a body adopted with adoptColliders (its colliders would be the plugin\'s twice); after releaseColliders it adopts it', () => {
        const ctx = setup(engine)
        let body: any, cols: any[]
        if (engine.name === 'rapier') {
            body = ctx.plugin.physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(50, -0.5, 0))
            cols = [ctx.plugin.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(2, 0.5, 2), body)]
        } else {
            body = new CANNON.Body({type: CANNON.Body.STATIC, position: new CANNON.Vec3(50, -0.5, 0)})
            body.addShape(new CANNON.Box(new CANNON.Vec3(2, 0.5, 2)))
            ctx.plugin.world.addBody(body)
            cols = [body]
        }
        const lvl = ctx.add(new Group())
        const other = ctx.add(new Group())
        ctx.plugin.adoptColliders(lvl, cols)
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        try {
            ctx.plugin.adoptBody(other, body)
            expect(warn).toHaveBeenCalled()
        } finally {
            warn.mockRestore()
        }
        expect(ctx.plugin.hasBody(other)).toBe(false)
        ctx.frames(1)
        expect(ctx.plugin.raycast({x: 50, y: 3, z: 1.5}, {x: 0, y: -1, z: 0}, 10)?.object).toBe(lvl)
        ctx.plugin.releaseColliders(lvl)
        ctx.plugin.adoptBody(other, body)
        expect(ctx.plugin.hasBody(other)).toBe(true)
        ctx.frames(1)
        expect(ctx.plugin.raycast({x: 50, y: 3, z: 1.5}, {x: 0, y: -1, z: 0}, 10)?.object).toBe(other)
    })
})

describe.each(engines)('core character movers on $name', engine => {
    test.each(['kinematic', 'dynamic'] as const)('a %s character\'s queries follow its collider\'s filter: a floor whose filterMask leaves out its layer doesn\'t hold it', mode => {
        const ctx = setup(engine)
        if (engine.name === 'rapier') ctx.plugin.engineCharacters = false // the core movers
        ctx.groundCollider.filterMask = 0 // collides with nothing
        const hero = ctx.add(new Group())
        hero.position.set(0, 0.2, 0)
        hero.updateMatrixWorld(true)
        ctx.ecp.addComponent(hero as any, {type: tp.CharacterControllerComponent.ComponentType, state: {mode}})
        ctx.plugin.reset()
        ctx.frames(60)
        // before, the movers' queries took no filter: the ground probe stood it on the floor the simulation ignores
        expect(hero.position.y).toBeLessThan(-1)
    })
})

describe('Rapier\'s character controller', () => {
    test('its ground probe follows the collider\'s filter: a plank the character doesn\'t collide with is not what it stands on', () => {
        const ctx = setup(engines[0])
        // a thin plank lying on the floor that collides with nothing: the probe meets it first
        const plank = ctx.add(new Mesh(new BoxGeometry(4, 0.02, 4)))
        plank.position.set(0, 0.011, 0)
        plank.updateMatrixWorld(true)
        ctx.ecp.addComponent(plank as any, {type: tp.PhysicsColliderComponent.ComponentType, state: {filterMask: 0}})
        const hero = ctx.add(new Group())
        hero.position.set(0, 0.05, 0)
        hero.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(hero as any, {type: tp.CharacterControllerComponent.ComponentType, state: {mode: 'kinematic'}}).component
        ctx.plugin.reset()
        ctx.frames(30)
        // before, the probe took no filter: the plank was its ground (and a moving one would have carried it)
        expect(c.groundObject).toBe(ctx.ground)
    })
})

describe.each(engines)('fallback collider on $name', engine => {
    test('a body without collider components gets the core collider defaults (the same on every engine)', () => {
        const ctx = setup(engine)
        const b = ctx.box(1, 0, 3)
        const d = tp.physicsColliderDefaults
        if (engine.name === 'rapier') {
            const fall = ctx.plugin.bodyOf(b).collider(0)
            expect([fall.friction(), fall.restitution(), fall.density()]).toEqual([d.friction, d.restitution, d.density])
        } else {
            const m = ctx.plugin.bodyOf(b).shapes[0].material
            expect([m._f, m._r]).toEqual([d.friction, d.restitution])
        }
        // and a default collider component matches them
        const c = new tp.PhysicsColliderComponent()
        expect([c.friction, c.restitution, c.density]).toEqual([d.friction, d.restitution, d.density])
    })
})

describe('RapierPhysicsPlugin spherical joint limits', () => {
    const rapier = engines[0]

    test('go through the world\'s public raw joint set; a rapier.js without per-axis limits warns once and keeps the joint unlimited', () => {
        const ctx = setup(rapier)
        expect(ctx.plugin.capabilities.jointLimits.spherical).toBe('emulated')
        // a rapier.js whose raw joint set has no jointSetLimits
        const set = ctx.plugin.physics.world.impulseJoints
        const raw = set.raw
        set.raw = new Proxy(raw, {get: (t, k) => {
            if (k === 'jointSetLimits') return undefined
            const v = Reflect.get(t, k)
            return typeof v === 'function' ? v.bind(t) : v
        }})
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        try {
            const anchor = ctx.box(0.5, 0, 4, 0, {type: 'static'} as any)
            const arm = ctx.box(0.5, 1, 4, 0)
            const j = ctx.ecp.addComponent(arm as any, tp.PhysicsJointComponent).component
            j.type = 'spherical'
            j.targetObject = anchor
            j.frameAPosition = [-0.5, 0, 0]
            j.limitEnabled = true
            j.swingLimit = 0.3
            expect(() => ctx.frames(10)).not.toThrow()
            expect(ctx.plugin.running).toBe(true)
            expect(warn.mock.calls.filter(c => String(c[0]).includes('no per-axis joint limits')).length).toBe(1)
        } finally {
            warn.mockRestore()
            set.raw = raw
        }
    })
})

describe('CannonPhysicsPlugin options', () => {
    const cannon = engines[1]

    /** Two boxes sliding on the ground at 4 m/s, one with materialId 1: where each is after 1.5 s, and the rock's up (y). */
    function slide(contactMaterial: ((a: number, b: number, d: any) => any) | null) {
        const ctx = setup(cannon)
        ctx.plugin.contactMaterial = contactMaterial
        const ice = ctx.box(1, 0, 0.5, 0, {linearVelocity: [4, 0, 0]})
        const rock = ctx.box(1, 0, 0.5, 4, {linearVelocity: [4, 0, 0]})
        const iceCollider = ctx.ecp.addComponent(ice as any, tp.PhysicsColliderComponent).component
        iceCollider.materialId = 1
        ctx.ecp.addComponent(rock as any, tp.PhysicsColliderComponent)
        ctx.frames(90)
        const up = new Vector3(0, 1, 0).applyQuaternion(rock.quaternion)
        return {ice: ice.position.x, rock: rock.position.x, rockUp: up.y, ctx, iceCollider}
    }

    test('contactMaterial: a materialId selects the pair\'s friction (a box on friction 0.001 slides on); without it both stop the same (Coulomb)', () => {
        const same = slide(null)
        expect(same.ice).toBeCloseTo(same.rock, 3)
        const calls: number[][] = []
        const icy = slide((a, b, d) => {
            calls.push([a, b])
            // the plugin's defaults are given: the averaged friction of the two colliders, cannon-es's equation values
            expect(d.contactEquationStiffness).toBe(1e7)
            // a small friction acts as small (Coulomb: mu times the normal force). On cannon-es 0.20 0.001 stopped the box
            // within 1.7 m, and 0.01 tipped it over: its solver capped each step's friction impulse with a force
            return a === 1 || b === 1 ? {friction: 0.001} : null
        })
        expect(calls.some(([a, b]) => a + b === 1)).toBe(true)
        // the rock (friction 0.5) stops where Coulomb's friction stops it, v^2 / (2 mu g) = 1.63 m (less the damping's
        // share; Rapier 1.585), sliding, not tipped over (cannon-es 0.20: tipped over at 1.0 m)
        expect(same.rock).toBeGreaterThan(1.4)
        expect(same.rock).toBeLessThan(1.7)
        expect(same.rockUp).toBeGreaterThan(0.99)
        expect(icy.rock).toBeCloseTo(same.rock, 3)
        // the damping and 0.001 g slow it: 5.75 m with no friction, 0.01 m less with it
        expect(icy.ice).toBeGreaterThan(5.6)
        // the contact material of the ground's material with the icy box's
        const w = icy.ctx.plugin.world as CANNON.World
        const iceShape = icy.ctx.plugin.shapesOf(icy.iceCollider)[0]
        const groundShape = icy.ctx.plugin.shapesOf(icy.ctx.groundCollider)[0]
        expect(w.getContactMaterial(iceShape.material!, groundShape.material!)!.friction).toBe(0.001)
    })

    test('a materialId changed in place takes the other contact material; updateContactMaterials applies a changed callback', () => {
        const ctx = setup(cannon)
        const b = ctx.box(1, 0, 0.5)
        const c = ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
        const w = ctx.plugin.world as CANNON.World
        const shape = () => ctx.plugin.shapesOf(c)[0]
        const ground = () => ctx.plugin.shapesOf(ctx.groundCollider)[0]
        expect(w.getContactMaterial(shape().material!, ground().material!)!.friction).toBe(0.5)
        ctx.plugin.contactMaterial = (x: number, y: number) => x === 7 || y === 7 ? {friction: 0.05, contactEquationRelaxation: 4} : null
        c.materialId = 7
        const cm = w.getContactMaterial(shape().material!, ground().material!)!
        expect(cm.friction).toBe(0.05)
        expect(cm.contactEquationRelaxation).toBe(4)
        ctx.plugin.contactMaterial = (x: number, y: number) => x === 7 || y === 7 ? {friction: 0.9} : null
        ctx.plugin.updateContactMaterials()
        expect(w.getContactMaterial(shape().material!, ground().material!)!.friction).toBe(0.9)
        expect(w.getContactMaterial(shape().material!, ground().material!)!.contactEquationRelaxation).toBe(3)
    })

    test('a contactMaterial that throws is reported and the pair keeps the defaults', () => {
        const err = vi.spyOn(console, 'error').mockImplementation(() => {})
        const ctx = setup(cannon)
        ctx.plugin.contactMaterial = () => { throw new Error('bad callback') }
        const b = ctx.box(1, 0, 3)
        const c = ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
        c.friction = 0.3
        const w = ctx.plugin.world as CANNON.World
        expect(w.getContactMaterial(ctx.plugin.shapesOf(c)[0].material!, ctx.plugin.shapesOf(ctx.groundCollider)[0].material!)!.friction).toBeCloseTo(0.4, 6)
        expect(err.mock.calls.some(x => String(x[0]).includes('contactMaterial threw'))).toBe(true)
        ctx.frames(60)
        expect(b.position.y).toBeCloseTo(0.5, 1)
        err.mockRestore()
    })

    test('jointMaxForce reaches the constraint equations (1e6 N by default), rebuilding live joints; jointBuilt can cap one joint, in N', () => {
        const ctx = setup(cannon)
        const b = ctx.box(0.5, 0, 4)
        const j = ctx.ecp.addComponent(b as any, tp.PhysicsJointComponent).component
        j.type = 'spherical'
        const b2 = ctx.box(0.5, 3, 4)
        const j2 = ctx.ecp.addComponent(b2 as any, tp.PhysicsJointComponent).component
        j2.type = 'fixed'
        ctx.frame()
        const forces = (jc: any) => ctx.plugin.constraintOf(jc).equations.map((e: any) => e.maxForce)
        expect(forces(j).every((f: number) => f === 1e6)).toBe(true)
        ctx.plugin.jointMaxForce = 500
        ctx.frame()
        expect(forces(j).length).toBeGreaterThan(0)
        expect(forces(j).every((f: number) => f === 500)).toBe(true)
        expect(forces(j2).every((f: number) => f === 500)).toBe(true)
        // a weaker joint gives under its load, by the force: the 0.125 kg box weighs 1.23 N. Held by 1 N it falls at
        // g - 1 / 0.125 = 1.8 m/s^2 (0.9 m in 1 s); 1.5 N holds it. (cannon-es 0.20 capped each step's impulse with the
        // force: 0.12 N held it at 120 Hz.)
        const weight = ctx.plugin.getMass(b) * 9.81
        expect(weight).toBeCloseTo(1.23, 2)
        let cap = 1
        ctx.plugin.addEventListener('jointBuilt', (e: any) => {
            if (e.component !== j) return
            for (const eq of e.joint.constraint.equations) { eq.maxForce = cap; eq.minForce = -cap }
        })
        j.collideConnected = true // rebuilds it
        ctx.frames(60)
        expect(forces(j).every((f: number) => f === 1)).toBe(true)
        expect(forces(j2).every((f: number) => f === 500)).toBe(true)
        expect(b.position.y).toBeGreaterThan(2.9)
        expect(b.position.y).toBeLessThan(3.3)
        expect(b2.position.y).toBeGreaterThan(3.9)
        cap = 1.5
        ctx.plugin.reset()
        ctx.frames(60)
        expect(forces(j).every((f: number) => f === 1.5)).toBe(true)
        expect(b.position.y).toBeGreaterThan(3.95)
    })

    test('the broadphase setting: SAP by default, naive on demand (live, the SAP\'s world listeners gone), a factory wins; queries go on', () => {
        const ctx = setup(cannon)
        const w = ctx.plugin.world as CANNON.World
        const sap = w.broadphase as CANNON.SAPBroadphase
        expect(sap).toBeInstanceOf(CANNON.SAPBroadphase)
        ctx.plugin.broadphase = 'naive'
        expect(w.broadphase).toBeInstanceOf(CANNON.NaiveBroadphase)
        const n = sap.axisList.length
        const b = ctx.box(1, 0, 3)
        // the old sweep and prune no longer tracks the world's bodies
        expect(sap.axisList.length).toBe(n)
        ctx.frames(90)
        expect(b.position.y).toBeCloseTo(0.5, 1)
        expect(ctx.plugin.raycast({x: 0, y: 5, z: 0}, {x: 0, y: -1, z: 0}, 10)?.object).toBe(b)
        // back to SAP: it learns the bodies already in the world
        ctx.plugin.broadphase = 'sap'
        expect(w.broadphase).toBeInstanceOf(CANNON.SAPBroadphase)
        expect((w.broadphase as CANNON.SAPBroadphase).axisList.length).toBe(w.bodies.length)
        // serialized, and applied when loaded
        expect(ctx.plugin.toJSON().broadphase).toBe('sap')
        ctx.plugin.fromJSON({...ctx.plugin.toJSON(), broadphase: 'naive'})
        expect(w.broadphase).toBeInstanceOf(CANNON.NaiveBroadphase)
        // a factory, set before the world is made
        let made = 0
        const factory = {...cannon, create: () => {
            const p = new cp.CannonPhysicsPlugin()
            p.broadphaseFactory = () => { made++; return new CANNON.NaiveBroadphase() }
            p.init(CANNON)
            return p
        }}
        const f = setup(factory)
        expect(made).toBe(1)
        expect(f.plugin.world.broadphase).toBeInstanceOf(CANNON.NaiveBroadphase)
        const fb = f.box(1, 0, 3)
        f.frames(90)
        expect(fb.position.y).toBeCloseTo(0.5, 1)
    })

    test('jointMaxForce is serialized; bodyOptions, shapeOptions, fallbackShapeOptions and characterOptions reach the bodies and shapes', () => {
        const ctx = setup(cannon)
        expect(ctx.plugin.toJSON().jointMaxForce).toBe(1e6)
        ctx.plugin.bodyOptions = () => ({linearFactor: {x: 0, y: 1, z: 0}, sleepTimeLimit: 3})
        ctx.plugin.shapeOptions = (c: any) => c === ctx.groundCollider ? undefined : {collisionResponse: false}
        ctx.plugin.fallbackShapeOptions = () => ({friction: 0.2})
        ctx.plugin.characterOptions = () => ({body: {sleepSpeedLimit: 0.3}, shape: {friction: 0.1}})
        const ghost = ctx.box(1, 0, 2)
        ctx.ecp.addComponent(ghost as any, tp.PhysicsColliderComponent)
        const plain = ctx.box(1, 4, 2)
        const gb = ctx.plugin.bodyOf(ghost) as CANNON.Body
        expect(gb.linearFactor.x).toBe(0)
        expect(gb.sleepTimeLimit).toBe(3)
        expect(gb.shapes.every(s => !s.collisionResponse)).toBe(true)
        const pb = ctx.plugin.bodyOf(plain) as CANNON.Body
        const w = ctx.plugin.world as CANNON.World
        expect(w.getContactMaterial(pb.shapes[0].material!, ctx.plugin.shapesOf(ctx.groundCollider)[0].material!)!.friction).toBeCloseTo(0.35, 6)
        const hero = ctx.add(new Group())
        hero.position.set(-4, 0.2, 0)
        hero.updateMatrixWorld(true)
        ctx.ecp.addComponent(hero as any, {type: tp.CharacterControllerComponent.ComponentType, state: {mode: 'dynamic'}})
        const hb = ctx.plugin.bodyOf(hero) as CANNON.Body
        expect(hb.sleepSpeedLimit).toBe(0.3)
        expect(hb.allowSleep).toBe(false)
        expect((hb.shapes[0].material as any)._f).toBe(0.1)
        ctx.frames(60)
        // the ghost fell through the ground (no response)
        expect(ghost.position.y).toBeLessThan(-1)
        expect(plain.position.y).toBeCloseTo(0.5, 1)
    })

    test('rays hit a ghost collider (shapeOptions collisionResponse: false), not a sensor', () => {
        const ctx = setup(cannon)
        const ghost = ctx.add(new Group())
        // built as the component starts: known by its object
        ctx.plugin.shapeOptions = (c: any) => c?.object === ghost ? {collisionResponse: false} : undefined
        ghost.position.set(0, 2, 0)
        ghost.updateMatrixWorld(true)
        const ghostCollider = ctx.ecp.addComponent(ghost as any, {type: tp.PhysicsColliderComponent.ComponentType, state: {shape: 'box', fit: false, halfExtents: [0.5, 0.5, 0.5]}}).component
        const sensor = ctx.add(new Group())
        sensor.position.set(3, 2, 0)
        sensor.updateMatrixWorld(true)
        ctx.ecp.addComponent(sensor as any, {type: tp.PhysicsColliderComponent.ComponentType, state: {shape: 'box', fit: false, halfExtents: [0.5, 0.5, 0.5], sensor: true}})
        ctx.frame()
        expect(ctx.plugin.shapesOf(ghostCollider).every((s: CANNON.Shape) => !s.collisionResponse)).toBe(true)
        const down = {x: 0, y: -1, z: 0}
        const g = ctx.plugin.raycast({x: 0, y: 10, z: 0}, down, 20)
        expect(g?.object).toBe(ghost)
        expect(g!.distance).toBeCloseTo(7.5, 3)
        expect(ctx.plugin.raycastAll({x: 0, y: 10, z: 0}, down, 20).map((h: any) => h.object)).toEqual([ghost, ctx.ground])
        // the sensor is skipped unless asked for
        expect(ctx.plugin.raycast({x: 3, y: 10, z: 0}, down, 20)?.object).toBe(ctx.ground)
        expect(ctx.plugin.raycast({x: 3, y: 10, z: 0}, down, 20, {includeSensors: true})?.object).toBe(sensor)
    })

    test('defaults unchanged: a character\'s shapes have no friction, a fallback 0.5 against the ground', () => {
        const ctx = setup(cannon)
        const hero = ctx.add(new Group())
        ctx.ecp.addComponent(hero as any, {type: tp.CharacterControllerComponent.ComponentType, state: {mode: 'kinematic'}})
        const w = ctx.plugin.world as CANNON.World
        const g = ctx.plugin.shapesOf(ctx.groundCollider)[0].material!
        expect(w.getContactMaterial((ctx.plugin.bodyOf(hero) as CANNON.Body).shapes[0].material!, g)!.friction).toBeCloseTo(0.25, 6)
        const b = ctx.box(1, 3, 3)
        expect(w.getContactMaterial((ctx.plugin.bodyOf(b) as CANNON.Body).shapes[0].material!, g)!.friction).toBeCloseTo(0.5, 6)
        const p = new Vector3()
        ctx.frames(60)
        ctx.plugin.getPose(b, p)
        expect(p.y).toBeCloseTo(0.5, 1)
    })
})
