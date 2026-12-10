/**
 * The IPhysicsPlugin contract on every engine plugin, with the same scene data (threepipe's core physics components):
 * bodies fall and rest, queries, events, kinematic targets, joints, characters, reset and switching engines. No WebGL:
 * a small viewer with the parts the plugins use.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import * as CANNON from '@threepipe/cannon-es'
import {Bone, BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, Object3D, PlaneGeometry, Quaternion, Skeleton, SkinnedMesh, SphereGeometry, Uint16BufferAttribute, Vector3} from 'three'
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

type Engine = PhysicsTestEngine
const engines: Engine[] = [
    {name: 'rapier', create: () => new rp.RapierPhysicsPlugin(RAPIER), tolerance: 0.02},
    {name: 'cannon', create: () => new cp.CannonPhysicsPlugin(CANNON), tolerance: 0.04},
]

/** A viewer with what the EntityComponentPlugin and a physics plugin use. */
function setup(engine: Engine, options: {running?: boolean} = {}) {
    return setupPhysicsViewer(tp, engine, options)
}

/**
 * A skinned humanoid of points: a skeleton (hips, spine, chest, head, legs, arms) and vertices around each bone's
 * segment, each skinned to its bone (radius 0.07).
 */
function humanoid() {
    const root = new Group()
    root.name = 'character'
    const bones: Bone[] = []
    const bone = (name: string, parent: Bone | null, x: number, y: number, z = 0) => {
        const b = new Bone()
        b.name = name
        // world positions given: local to the parent
        const world = new Vector3(x, y, z)
        if (parent) { parent.updateMatrixWorld(true); parent.worldToLocal(world) }
        b.position.copy(world)
        if (parent) parent.add(b); else root.add(b)
        bones.push(b)
        b.updateMatrixWorld(true)
        return b
    }
    const hips = bone('Hips', null, 0, 1)
    const spine = bone('Spine', hips, 0, 1.25)
    const chest = bone('Chest', spine, 0, 1.45)
    const head = bone('Head', chest, 0, 1.65)
    bone('HeadTop_End', head, 0, 1.9)
    for (const s of [-1, 1]) {
        const up = bone(s < 0 ? 'LeftUpLeg' : 'RightUpLeg', hips, 0.12 * s, 0.95)
        const leg = bone(s < 0 ? 'LeftLeg' : 'RightLeg', up, 0.12 * s, 0.5)
        bone(s < 0 ? 'LeftFoot' : 'RightFoot', leg, 0.12 * s, 0.08)
        const arm = bone(s < 0 ? 'LeftArm' : 'RightArm', chest, 0.22 * s, 1.45)
        const fore = bone(s < 0 ? 'LeftForeArm' : 'RightForeArm', arm, 0.5 * s, 1.45)
        bone(s < 0 ? 'LeftHand' : 'RightHand', fore, 0.75 * s, 1.45)
    }
    const pos: number[] = [], idx: number[] = [], wts: number[] = []
    const tmp = new Vector3(), tmp2 = new Vector3()
    bones.forEach((b, i) => {
        const child = b.children.find(c => (c as Bone).isBone)
        if (!child) return
        b.getWorldPosition(tmp)
        child.getWorldPosition(tmp2)
        for (let k = 0; k < 24; k++) {
            const t = (k % 6) / 5, a = Math.floor(k / 6) * Math.PI / 2
            const p = tmp.clone().lerp(tmp2, t)
            const dir = tmp2.clone().sub(tmp).normalize()
            const side = Math.abs(dir.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)
            const n = side.clone().applyAxisAngle(dir, a).multiplyScalar(0.07)
            pos.push(p.x + n.x, p.y + n.y, p.z + n.z)
            idx.push(i, 0, 0, 0)
            wts.push(1, 0, 0, 0)
        }
    })
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(pos, 3))
    g.setAttribute('skinIndex', new Uint16BufferAttribute(idx, 4))
    g.setAttribute('skinWeight', new Float32BufferAttribute(wts, 4))
    const mesh = new SkinnedMesh(g)
    root.add(mesh)
    root.updateMatrixWorld(true)
    mesh.bind(new Skeleton(bones))
    return {root, mesh, bones, hips, head}
}

describe.each(engines)('IPhysicsPlugin on $name', engine => {
    test('a box falls, rests on the ground and falls asleep; the redraws stop', () => {
        const ctx = setup(engine)
        const b = ctx.box(1, 0, 3)
        expect(ctx.plugin.hasBody(b)).toBe(true)
        ctx.frames(60 * 4)
        expect(b.position.y).toBeGreaterThan(0.5 - engine.tolerance)
        expect(b.position.y).toBeLessThan(0.5 + engine.tolerance)
        expect(ctx.plugin.isSleeping(b)).toBe(true)
        expect(ctx.plugin.bodyCount).toBeGreaterThanOrEqual(1)
        const n = ctx.viewer.setDirty.mock.calls.length
        ctx.frames(60)
        expect(ctx.viewer.setDirty.mock.calls.length).toBe(n)
        // a box of 1 m^3 at density 1
        expect(ctx.plugin.getMass(b)).toBeCloseTo(1, 3)
    })

    test('raycast, raycastAll: point, normal, distance, object; exclude, mask, sensors', () => {
        const ctx = setup(engine)
        const b = ctx.box(1, 0, 3, 0, {type: 'static'})
        ctx.frame()
        const hit = ctx.plugin.raycast({x: 0, y: 10, z: 0}, {x: 0, y: -1, z: 0}, 100)!
        expect(hit.object).toBe(b)
        expect(hit.collider).toBe(b)
        expect(hit.point.y).toBeCloseTo(3.5, 3)
        expect(hit.normal.y).toBeCloseTo(1, 3)
        expect(hit.distance).toBeCloseTo(6.5, 3)
        expect(hit.velocity.length()).toBe(0)
        const all = ctx.plugin.raycastAll({x: 0, y: 10, z: 0}, {x: 0, y: -1, z: 0}, 100)
        expect(all.map((h: any) => h.object.name || 'box')).toEqual(['box', 'ground'])
        expect(all[1].point.y).toBeCloseTo(0, 3)
        const past = ctx.plugin.raycast({x: 0, y: 10, z: 0}, {x: 0, y: -1, z: 0}, 100, {exclude: [b]})!
        expect(past.object).toBe(ctx.ground)
        // the ground on layer 2: a query with mask 1 misses it
        ctx.groundCollider.filterLayer = 2
        ctx.frame()
        expect(ctx.plugin.raycast({x: 5, y: 10, z: 0}, {x: 0, y: -1, z: 0}, 100, {mask: 1})).toBeNull()
        expect(ctx.plugin.raycast({x: 5, y: 10, z: 0}, {x: 0, y: -1, z: 0}, 100, {mask: 2})!.object).toBe(ctx.ground)
        expect(ctx.plugin.raycast({x: 0, y: 10, z: 0}, {x: 0, y: -1, z: 0}, 100, {predicate: (o: any) => o === ctx.ground})!.object).toBe(ctx.ground)
        expect(ctx.plugin.raycast({x: 0, y: 10, z: 0}, {x: 0, y: -1, z: 0}, 2)).toBeNull()
    })

    test('shapeCast: the first hit along a sweep (fraction, normal); overlap: contact planes with depth', () => {
        const ctx = setup(engine)
        ctx.box(1, 0, 3, 0, {type: 'static'})
        ctx.frame()
        const sphere = {type: 'sphere' as const, radius: 0.5}
        const q = {x: 0, y: 0, z: 0, w: 1}
        const hit = ctx.plugin.shapeCast(sphere, {x: 0, y: 10, z: 0}, q, {x: 0, y: -10, z: 0})!
        expect(hit).toBeTruthy()
        // touches the box top (3.5) with its bottom: the centre at 4, 6 of 10 travelled
        expect(hit.fraction).toBeCloseTo(0.6, 2)
        expect(hit.normal.y).toBeCloseTo(1, 2)
        expect(hit.startedInside).toBe(false)
        expect(ctx.plugin.shapeCast(sphere, {x: 5, y: 10, z: 0}, q, {x: 0, y: 5, z: 0})).toBeNull()
        // a sphere sunk 0.2 into the ground
        const planes = ctx.plugin.overlap(sphere, {x: 5, y: 0.3, z: 0}, q)
        expect(planes.length).toBe(1)
        expect(planes[0].object).toBe(ctx.ground)
        expect(planes[0].normal.y).toBeCloseTo(1, 2)
        expect(planes[0].depth).toBeCloseTo(0.2, 2)
        // apart but within the margin: a negative depth
        const near = ctx.plugin.overlap(sphere, {x: 5, y: 0.55, z: 0}, q, {margin: 0.1})
        expect(near.length).toBe(1)
        expect(near[0].depth).toBeCloseTo(-0.05, 2)
        expect(ctx.plugin.overlap(sphere, {x: 5, y: 0.55, z: 0}, q).length).toBe(0)
    })

    test('events: touchBegin/touchEnd, a hit with its approach speed, sensors; the components get them', () => {
        const ctx = setup(engine)
        const b = ctx.box(1, 0, 5.5)
        const c = ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
        c.contactEvents = true
        c.hitEvents = true
        c.hitThreshold = 1
        // a sensor above the ground the box falls through
        const sensor = ctx.add(new Mesh(new BoxGeometry(4, 1, 4)))
        sensor.position.set(0, 3, 0)
        sensor.updateMatrixWorld(true)
        ctx.ecp.addComponent(sensor as any, tp.PhysicsColliderComponent).component.sensor = true
        const events: any[] = []
        for (const t of ['touchBegin', 'touchEnd', 'hit', 'sensorEnter', 'sensorExit']) ctx.plugin.addEventListener(t, (e: any) => events.push(e))
        // a component on the box hears its own events
        class Listener extends tp.Object3DComponent {
            static ComponentType = 'TestListenerComponent'
            heard: string[] = []
            onTouchBegin(_e: any, other: any) { this.heard.push('touch:' + other.name) }
            onHit(e: any) { this.heard.push('hit:' + e.speed.toFixed(0)) }
            onSensorEnter() { this.heard.push('sensor') }
        }
        const listener = ctx.ecp.addComponent(b as any, Listener).component as InstanceType<typeof Listener>
        ctx.frames(60 * 3)
        const types = events.map(e => e.type)
        expect(types).toContain('sensorEnter')
        expect(types).toContain('sensorExit')
        expect(types).toContain('touchBegin')
        const hit = events.find(e => e.type === 'hit')!
        expect(hit).toBeTruthy()
        // fell 5 m: sqrt(2 g h) ~ 9.9 m/s
        expect(hit.speed).toBeGreaterThan(8.5)
        expect(hit.speed).toBeLessThan(10.5)
        expect(Math.abs(hit.normal.y)).toBeCloseTo(1, 1)
        expect(hit.point.y).toBeCloseTo(0, 1)
        const begin = events.find(e => e.type === 'touchBegin')!
        expect([begin.objectA, begin.objectB]).toContain(ctx.ground)
        expect(listener.heard).toContain('touch:ground')
        expect(listener.heard.some(h => h.startsWith('hit:'))).toBe(true)
        expect(listener.heard).toContain('sensor')
        // a removed collider ends its touches at once
        events.length = 0
        ctx.ecp.removeComponent(b as any, c.uuid)
        expect(events.map(e => e.type)).toContain('touchEnd')
    })

    test('a kinematic body follows its object (setKinematicTarget too) and carries a box riding it', () => {
        const ctx = setup(engine)
        const platform = ctx.box(1, 0, 1, 0, {type: 'kinematic'})
        platform.scale.set(4, 0.5, 4)
        platform.updateMatrixWorld(true)
        ctx.plugin.reset()
        const rider = ctx.box(0.5, 0, 1.6)
        ctx.frames(60)
        const y0 = rider.position.y
        expect(y0).toBeGreaterThan(1.4)
        // the platform moves along x by code: the rider is carried (friction)
        for (let i = 0; i < 60; i++) {
            platform.position.x += 1 / 60
            platform.updateMatrixWorld(true)
            ctx.frame()
        }
        expect(rider.position.x).toBeGreaterThan(0.7)
        ctx.plugin.setKinematicTarget(platform, {x: 2, y: 1, z: 0})
        expect(platform.position.x).toBeCloseTo(2)
        ctx.frames(2)
        const v = new Vector3()
        expect(ctx.plugin.getVelocity(platform, v)).toBe(true)
    })

    test('body control: velocity, impulse, force, pose, sleep and wake', () => {
        const ctx = setup(engine)
        const b = ctx.box(1, 0, 0.5, 0, {startAsleep: true})
        ctx.frames(2)
        expect(ctx.plugin.isSleeping(b)).toBe(true)
        ctx.plugin.wake(b)
        ctx.plugin.setVelocity(b, {x: 0, y: 5, z: 0})
        const v = new Vector3()
        ctx.plugin.getVelocity(b, v)
        expect(v.y).toBeCloseTo(5)
        ctx.plugin.setVelocity(b, {x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0})
        ctx.plugin.applyImpulse(b, {x: 2, y: 0, z: 0})
        ctx.plugin.getVelocity(b, v)
        expect(v.x).toBeCloseTo(2, 3) // 1 kg
        ctx.plugin.setPose(b, {x: 10, y: 3, z: 0})
        expect(b.position.x).toBeCloseTo(10)
        ctx.frame()
        expect(b.position.x).toBeGreaterThan(9.9)
        ctx.plugin.setVelocity(b, {x: 0, y: 0, z: 0})
        ctx.plugin.applyForce(b, {x: 0, y: 100, z: 0})
        ctx.frame(1000 / 120)
        ctx.plugin.getVelocity(b, v)
        // one step of (100 - 9.81) N on 1 kg
        expect(v.y).toBeGreaterThan(0.5)
        const vy = v.y
        // the force was for that step only
        ctx.frame(1000 / 120)
        ctx.plugin.getVelocity(b, v)
        expect(v.y).toBeLessThan(vy)
        expect(ctx.plugin.getMass(ctx.ground)).toBe(0)
        expect(ctx.plugin.hasBody(new Object3D())).toBe(false)
    })

    /** A body whose only collider, a ball, is off its origin (the centre of mass is there, not at the origin). */
    const offCentre = (ctx: ReturnType<typeof setup>, offset: number[], at: number[], body: Record<string, unknown> = {}) => {
        const o = ctx.add(new Group())
        o.position.fromArray(at)
        o.updateMatrixWorld(true)
        ctx.ecp.addComponent(o as any, {type: tp.PhysicsColliderComponent.ComponentType, state: {shape: 'sphere', fit: false, radius: 0.25, offsetPosition: offset}})
        ctx.ecp.addComponent(o as any, {type: tp.PhysicsBodyComponent.ComponentType, state: {linearDamping: 0, angularDamping: 0, ...body}})
        return o
    }
    const ballAt = (o: Object3D, offset: number[]) => {
        o.updateMatrixWorld(true)
        return new Vector3().fromArray(offset).applyMatrix4(o.matrixWorld)
    }

    test('an off-centre collider: the body turns about its centre of mass, the object keeps its origin', () => {
        const ctx = setup(engine)
        const o = offCentre(ctx, [1, 0, 0], [0, 3, 0], {gravityScale: 0})
        ctx.frames(1)
        const start = ballAt(o, [1, 0, 0])
        // the origin's pose (not the centre of mass)
        const p = new Vector3()
        ctx.plugin.getPose(o, p)
        expect(p.distanceTo(new Vector3(0, 3, 0))).toBeLessThan(1e-6)
        ctx.plugin.setVelocity(o, {x: 0, y: 0, z: 0}, {x: 0, y: 2, z: 0})
        ctx.frames(60)
        // the ball spins in place, the origin goes round it
        expect(ballAt(o, [1, 0, 0]).distanceTo(start)).toBeLessThan(engine.tolerance)
        expect(o.position.distanceTo(new Vector3(0, 3, 0))).toBeGreaterThan(0.5)
        ctx.plugin.getPose(o, p)
        o.updateMatrixWorld(true)
        expect(p.distanceTo(new Vector3().setFromMatrixPosition(o.matrixWorld))).toBeLessThan(engine.tolerance)
        // a teleport puts the origin there
        ctx.plugin.setPose(o, {x: 4, y: 2, z: 0}, {x: 0, y: 0, z: 0, w: 1})
        ctx.plugin.setVelocity(o, {x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0})
        ctx.frames(2)
        expect(o.position.distanceTo(new Vector3(4, 2, 0))).toBeLessThan(1e-4)
        expect(ballAt(o, [1, 0, 0]).distanceTo(new Vector3(5, 2, 0))).toBeLessThan(1e-4)
    })

    test('an off-centre collider: a joint at the origin holds there, and an added collider moves the centre of mass', () => {
        const ctx = setup(engine)
        // a pendulum: the ball hangs 1 to the side of the pivot at the origin
        const o = offCentre(ctx, [1, 0, 0], [0, 5, 0])
        const j = ctx.ecp.addComponent(o as any, tp.PhysicsJointComponent).component
        j.type = 'spherical'
        ctx.frames(2)
        let maxErr = 0, lowest = Infinity
        for (let i = 0; i < 60 * 2; i++) {
            ctx.frame()
            maxErr = Math.max(maxErr, o.position.distanceTo(new Vector3(0, 5, 0)))
            lowest = Math.min(lowest, ballAt(o, [1, 0, 0]).y)
        }
        expect(maxErr).toBeLessThan(engine.tolerance * 2)
        expect(lowest).toBeLessThan(4.5)
        // a second ball on the other side: the pivot still holds (the joint at the new centre of mass's frame)
        const other = new Group()
        o.add(other)
        other.position.set(-1, 0, 0)
        ctx.add(other, o)
        ctx.ecp.addComponent(other as any, {type: tp.PhysicsColliderComponent.ComponentType, state: {shape: 'sphere', fit: false, radius: 0.25}})
        ctx.frames(2)
        maxErr = 0
        for (let i = 0; i < 60; i++) {
            ctx.frame()
            maxErr = Math.max(maxErr, o.position.distanceTo(new Vector3(0, 5, 0)))
        }
        expect(maxErr).toBeLessThan(engine.tolerance * 2)
    })

    test('joints: a pendulum holds its length, a fixed joint holds the pose, a rope its maximum, a slider its axis', () => {
        const ctx = setup(engine)
        // pendulum: a ball on a revolute joint to the world, about z
        const bob = ctx.ball(0.2, 2, 5)
        const j = ctx.ecp.addComponent(bob as any, tp.PhysicsJointComponent).component
        j.type = 'revolute'
        j.frameAPosition = [-2, 0, 0] // the pivot at (0, 5, 0)
        j.frameARotation = [0, -Math.SQRT1_2, 0, Math.SQRT1_2] // the joint's x axis along world z
        // fixed: a box glued to another falling one
        const a = ctx.box(0.5, -4, 3)
        const g = ctx.box(0.5, -4, 3.6)
        const jf = ctx.ecp.addComponent(g as any, tp.PhysicsJointComponent).component
        jf.type = 'fixed'
        jf.targetObject = a
        // rope of 1.5 from (6, 6, 0)
        const r = ctx.ball(0.2, 6, 5)
        const jr = ctx.ecp.addComponent(r as any, tp.PhysicsJointComponent).component
        jr.type = 'distance'
        jr.limitEnabled = true
        jr.limitUpper = 1.5
        jr.autoFrameB = false
        jr.frameBPosition = [6, 6, 0]
        // slider along world x, pushed diagonally
        const s = ctx.box(0.4, 10, 3)
        const js = ctx.ecp.addComponent(s as any, tp.PhysicsJointComponent).component
        js.type = 'prismatic'
        ctx.frames(2)
        ctx.plugin.setVelocity(s, {x: 2, y: 3, z: 1})
        let maxErr = 0, lowest = Infinity
        for (let i = 0; i < 60 * 3; i++) {
            ctx.frame()
            maxErr = Math.max(maxErr, Math.abs(bob.position.distanceTo(new Vector3(0, 5, 0)) - 2))
            lowest = Math.min(lowest, bob.position.y)
        }
        expect(maxErr).toBeLessThan(engine.tolerance * 3)
        // it swung down to the bottom (about z only)
        expect(lowest).toBeLessThan(3.1)
        expect(Math.abs(bob.position.z)).toBeLessThan(engine.tolerance)
        // the glued pair keeps its offset
        expect(g.position.clone().sub(a.position).length()).toBeCloseTo(0.6, 1)
        // the rope: at most 1.5 from its anchor (hanging at it)
        expect(r.position.distanceTo(new Vector3(6, 6, 0))).toBeLessThan(1.5 + engine.tolerance * 3)
        expect(r.position.distanceTo(new Vector3(6, 6, 0))).toBeGreaterThan(1.3)
        // the slider moved along x only
        expect(s.position.x).toBeGreaterThan(10.5)
        expect(Math.abs(s.position.y - 3)).toBeLessThan(engine.tolerance * 3)
        expect(Math.abs(s.position.z)).toBeLessThan(engine.tolerance * 3)
    })

    test('a revolute motor spins, a limit stops it', () => {
        const ctx = setup(engine)
        const wheel = ctx.box(1, 0, 5)
        const j = ctx.ecp.addComponent(wheel as any, tp.PhysicsJointComponent).component
        j.type = 'revolute'
        j.motorMode = 'velocity'
        j.motorTarget = 3
        j.motorMaxForce = 100
        ctx.frames(60)
        const w = new Vector3()
        ctx.plugin.getVelocity(wheel, undefined, w)
        expect(w.x).toBeCloseTo(3, 0)
        expect(wheel.position.y).toBeCloseTo(5, 1)
        // motorMaxForce is the motor's torque in N m on both engines: 0.1 spins the 1 kg box (1/6 kg m^2) up at about
        // 0.6 rad/s^2, 0.54 rad/s after 1 s on both (cannon-es 0.20 reached 3 rad/s: its cap acted step-rate times)
        j.motorMaxForce = 0.1
        ctx.plugin.reset()
        ctx.frames(60)
        ctx.plugin.getVelocity(wheel, undefined, w)
        expect(w.x).toBeGreaterThan(0.45)
        expect(w.x).toBeLessThan(0.65)
        j.motorMaxForce = 100
        if (!ctx.plugin.capabilities.jointLimits.revolute) return
        // limited to +-0.5 rad: the motor turns it to the limit and no further
        j.limitEnabled = true
        j.limitLower = -0.5
        j.limitUpper = 0.5
        ctx.plugin.reset()
        ctx.frames(120)
        const angle = 2 * Math.atan2(wheel.quaternion.x, wheel.quaternion.w)
        expect(angle).toBeGreaterThan(0.4)
        expect(angle).toBeLessThan(0.5 + engine.tolerance * 3)
    })

    test('a heightfield from a plane grid: rays hit the surface where the heights put it', () => {
        const ctx = setup(engine)
        const g = new PlaneGeometry(10, 10, 10, 10)
        const pos = g.getAttribute('position')
        for (let i = 0; i < pos.count; i++) pos.setZ(i, 0.2 * pos.getX(i) + 0.1 * pos.getY(i))
        const terrain = ctx.add(new Mesh(g))
        terrain.rotation.x = -Math.PI / 2 // the plane's +z up, its +y towards -z
        terrain.position.y = 2
        terrain.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(terrain as any, tp.PhysicsColliderComponent).component
        c.shape = 'heightfield'
        ctx.frame()
        // off the grid lines: rapier 0.21's heightfield misses a vertical ray through a grid vertex (checked in plain rapier.js)
        for (const [x, z] of [[2.1, 1.3], [-3.2, -2.1], [4.3, 3.6]]) {
            const hit = ctx.plugin.raycast({x, y: 10, z}, {x: 0, y: -1, z: 0}, 100)!
            expect(hit.object).toBe(terrain)
            // local y = -z
            expect(hit.point.y).toBeCloseTo(2 + 0.2 * x - 0.1 * z, 2)
        }
    })

    test('a fast ball wakes a wall placed asleep and knocks its blocks over', () => {
        const ctx = setup(engine)
        const blocks: Object3D[] = []
        for (let row = 0; row < 6; row++) for (let i = 0; i < 4; i++) blocks.push(ctx.box(0.5, (i - 1.5) * 0.5, 0.25 + row * 0.5, 0, {mass: 40, startAsleep: true}))
        ctx.frames(10)
        expect(blocks.every(b => ctx.plugin.isSleeping(b))).toBe(true)
        const ball = ctx.add(new Mesh(new SphereGeometry(0.35, 16, 12)))
        ball.position.set(0, 0.6, 6)
        ball.updateMatrixWorld(true)
        ctx.ecp.addComponent(ball as any, {type: 'PhysicsBodyComponent', state: {mass: 80, ccd: true, linearVelocity: [0, 0, -30]}})
        ctx.frames(60)
        const moved = blocks.filter((b, k) => b.position.z < -0.3 || Math.abs(b.position.y - (0.25 + Math.floor(k / 4) * 0.5)) > 0.2)
        expect(moved.length).toBeGreaterThan(3)
    })

    test('CCD: a fast small ball stops at a thin wall instead of passing through it', () => {
        const ctx = setup(engine)
        const wall = ctx.add(new Mesh(new BoxGeometry(4, 4, 0.1)))
        wall.position.set(0, 2, 0)
        wall.updateMatrixWorld(true)
        ctx.ecp.addComponent(wall as any, tp.PhysicsColliderComponent)
        const shot = (ccd: boolean) => {
            const b = ctx.add(new Mesh(new SphereGeometry(0.08, 12, 8)))
            b.position.set(ccd ? 1 : -1, 2, 3)
            b.updateMatrixWorld(true)
            ctx.ecp.addComponent(b as any, {type: 'PhysicsBodyComponent', state: {ccd, linearVelocity: [0, 0, -80], gravityScale: 0}})
            return b
        }
        const plain = shot(false), swept = shot(true)
        ctx.frames(30)
        // 80 m/s moves 0.67 m a 120 Hz step: past the 0.1 m wall without CCD
        expect(swept.position.z).toBeGreaterThan(0)
        if (engine.name === 'cannon') expect(plain.position.z).toBeLessThan(0)
        expect(ctx.plugin.capabilities.ccd).toBeTruthy()
    })

    test('CCD with a box face on: it stops at a thin wall (its own shape, not its bounding sphere, decides)', () => {
        const ctx = setup(engine)
        const wall = ctx.add(new Mesh(new BoxGeometry(6, 4, 0.1)))
        wall.position.set(0, 2, 0)
        wall.updateMatrixWorld(true)
        ctx.ecp.addComponent(wall as any, tp.PhysicsColliderComponent)
        const crate = ctx.add(new Mesh(new BoxGeometry(1, 1, 1)))
        crate.position.set(0, 2, 4)
        crate.updateMatrixWorld(true)
        ctx.ecp.addComponent(crate as any, {type: 'PhysicsBodyComponent', state: {ccd: true, linearVelocity: [0, 0, -150], gravityScale: 0, angularDamping: 1}})
        let behind = false
        for (let i = 0; i < 40; i++) { ctx.frame(); if (crate.position.z < 0) behind = true }
        expect(behind).toBe(false)
    })

    test('a force off the centre for one step: the spin it gave stays, it doesn\'t keep growing', () => {
        const ctx = setup(engine)
        const b = ctx.box(1, 0, 5, 0, {gravityScale: 0, angularDamping: 0, linearDamping: 0})
        ctx.frames(2)
        ctx.plugin.applyForce(b, {x: 0, y: 0, z: 200}, {x: b.position.x + 0.5, y: b.position.y, z: b.position.z})
        ctx.frames(2)
        const w1 = new Vector3(), w2 = new Vector3()
        ctx.plugin.getVelocity(b, undefined, w1)
        ctx.frames(30)
        ctx.plugin.getVelocity(b, undefined, w2)
        expect(w1.length()).toBeGreaterThan(0.01)
        expect(w2.length()).toBeCloseTo(w1.length(), 2)
    })

    test('CCD with balls of different sizes: each reaches the wall and stops at it with its own radius', () => {
        // both orders: on cannon-es the sweeps share one cached query sphere
        for (const radii of [[0.08, 0.5], [0.5, 0.08]]) {
            const ctx = setup(engine)
            const wall = ctx.add(new Mesh(new BoxGeometry(6, 4, 0.1)))
            wall.position.set(0, 2, 0)
            wall.updateMatrixWorld(true)
            ctx.ecp.addComponent(wall as any, tp.PhysicsColliderComponent)
            const balls = radii.map((radius, i) => {
                const b = ctx.add(new Mesh(new SphereGeometry(radius, 16, 12)))
                b.position.set(i * 2.5 - 1.25, 2, 3)
                b.updateMatrixWorld(true)
                ctx.ecp.addComponent(b as any, {type: 'PhysicsBodyComponent', state: {ccd: true, linearVelocity: [0, 0, -80], gravityScale: 0}})
                return {b, radius, closest: Infinity, behind: false}
            })
            for (let i = 0; i < 30; i++) {
                ctx.frame()
                for (const x of balls) { x.closest = Math.min(x.closest, x.b.position.z); if (x.b.position.z < 0) x.behind = true }
            }
            // the wall's face is at z 0.05: each ball got to it (not stopped short by the other's radius) and never through it
            for (const x of balls) {
                expect(x.behind).toBe(false)
                expect(x.closest).toBeLessThan(0.05 + x.radius + 0.05)
            }
        }
    })

    test('a limited spherical joint whose bodies start turned about its axis keeps that pose (it is the neutral one)', () => {
        const ctx = setup(engine)
        ctx.plugin.gravity.set(0, 0, 0)
        const anchor = ctx.box(0.5, 0, 4, 0, {type: 'static'} as any)
        const arm = ctx.box(0.5, 1, 4, 0, {angularDamping: 0, linearDamping: 0})
        // the arm turned 90 degrees about x, the joint's axis (its frames coincide where it starts)
        ctx.frame()
        ctx.plugin.setPose(arm, {x: 1, y: 4, z: 0}, new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2))
        ctx.frame()
        const j = ctx.ecp.addComponent(arm as any, tp.PhysicsJointComponent).component
        j.type = 'spherical'
        j.targetObject = anchor
        j.frameAPosition = [-0.5, 0, 0]
        j.limitEnabled = true
        j.swingLimit = 0.5
        j.limitLower = -0.2
        j.limitUpper = 0.2
        const q0 = arm.quaternion.clone()
        ctx.frames(90)
        expect(arm.quaternion.angleTo(q0)).toBeLessThan(0.02)
    })

    test('a broken joint is whole again after reset and on the next play', () => {
        const ctx = setup(engine)
        const bob = ctx.ball(0.2, 2, 5)
        const j = ctx.ecp.addComponent(bob as any, tp.PhysicsJointComponent).component
        j.type = 'spherical'
        j.frameAPosition = [-2, 0, 0] // the pivot at (0, 5, 0)
        ctx.frames(2)
        // as the plugin marks it when it breaks
        j.broken = true
        ctx.plugin.reset()
        expect(j.broken).toBe(false)
        ctx.frames(90)
        expect(bob.position.distanceTo(new Vector3(0, 5, 0))).toBeCloseTo(2, 1)
        j.broken = true
        ctx.ecp.stop()
        ctx.ecp.start()
        expect(j.broken).toBe(false)
    })

    test('a collider changed while its body moves keeps its place on the body (the interpolation gap not built in)', () => {
        const ctx = setup(engine)
        const b = ctx.box(1, 0, 6, 0, {gravityScale: 0, linearVelocity: [24, 0, 0], linearDamping: 0})
        const col = ctx.ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
        // partial frames: the object is drawn between two steps, up to 0.2 m behind the body at 24 m/s
        for (let i = 0; i < 37; i++) ctx.frame(1000 / 97)
        col.friction = 0.9
        ctx.frame(1000 / 97)
        // stopped: once it rests, the drawn mesh and the body coincide; an offset left is one built into the collider
        ctx.plugin.setVelocity(b, {x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0})
        ctx.frames(30)
        b.updateMatrixWorld(true)
        const hit = ctx.plugin.raycast({x: b.position.x, y: 20, z: 0}, {x: 0, y: -1, z: 0}, 40)
        expect(hit?.object).toBe(b)
        expect(hit?.point.y).toBeCloseTo(b.position.y + 0.5, 2)
        // rays just inside each side still hit it, and just outside miss it: the collider is where the mesh is along x
        for (const dx of [-0.46, 0.46]) expect(ctx.plugin.raycast({x: b.position.x + dx, y: 20, z: 0}, {x: 0, y: -1, z: 0}, 40)?.object).toBe(b)
        for (const dx of [-0.54, 0.54]) expect(ctx.plugin.raycast({x: b.position.x + dx, y: 20, z: 0}, {x: 0, y: -1, z: 0}, 40)?.object).toBe(ctx.ground)
    })

    test('a body nested under a moving body is drawn at its own pose, not moved again by its parent', () => {
        const ctx = setup(engine)
        // the parent falls; the child is a body of its own that floats (no gravity), placed 3 m to the side
        const parent = ctx.box(1, 0, 6)
        const child = new Mesh(new BoxGeometry(0.5, 0.5, 0.5))
        child.position.set(3, 0, 0)
        ctx.add(child, parent)
        child.updateMatrixWorld(true)
        ctx.ecp.addComponent(child as any, {type: 'PhysicsBodyComponent', state: {gravityScale: 0, linearDamping: 0}})
        // and a static one on the other side
        const post = new Mesh(new BoxGeometry(0.5, 0.5, 0.5))
        post.position.set(-3, 0, 0)
        ctx.add(post, parent)
        post.updateMatrixWorld(true)
        ctx.ecp.addComponent(post as any, {type: 'PhysicsBodyComponent', state: {type: 'static'}})
        const start = child.getWorldPosition(new Vector3()), postStart = post.getWorldPosition(new Vector3())
        ctx.frames(120)
        // the parent fell to the ground; the child, a body of its own, stayed where it was
        expect(parent.position.y).toBeLessThan(1)
        child.updateMatrixWorld(true)
        const now = child.getWorldPosition(new Vector3())
        expect(now.distanceTo(start)).toBeLessThan(0.02)
        // and the physics agrees: a ray down at its place hits it
        expect(ctx.plugin.raycast({x: now.x, y: 20, z: now.z}, {x: 0, y: -1, z: 0}, 40)?.object).toBe(child)
        post.updateMatrixWorld(true)
        expect(post.getWorldPosition(new Vector3()).distanceTo(postStart)).toBeLessThan(0.02)
    })

    test('an awake body nested under a moving body is drawn where its body is (interpolated), not at its parent\'s origin', () => {
        const ctx = setup(engine)
        // the parent falls; the child, a body of its own with no gravity, slides along x at 1 m/s and stays awake
        const parent = ctx.box(1, 0, 6)
        const child = new Mesh(new BoxGeometry(0.5, 0.5, 0.5))
        child.position.set(3, 0, 0)
        ctx.add(child, parent)
        child.updateMatrixWorld(true)
        ctx.ecp.addComponent(child as any, {type: 'PhysicsBodyComponent', state: {gravityScale: 0, linearDamping: 0, canSleep: false}})
        ctx.frame()
        ctx.plugin.setVelocity(child, {x: 1, y: 0, z: 0})
        const pose = new Vector3()
        for (let i = 0; i < 40; i++) {
            ctx.frame()
            child.updateMatrixWorld(true)
            ctx.plugin.getPose(child, pose)
            // drawn between the body's last two steps: within a step's travel (1/120 m) of its pose, far from the parent's
            expect(child.getWorldPosition(new Vector3()).distanceTo(pose)).toBeLessThan(0.02)
        }
        expect(pose.x).toBeGreaterThan(3.2)
    })

    test('a joint whose target changes while playing anchors at its frame A again (the old frame B not reused)', () => {
        const ctx = setup(engine)
        const anchor = ctx.box(1, 10, 0.5, 0, {type: 'static'})
        anchor.name = 'anchor'
        const bob = ctx.ball(0.2, 2, 5)
        const j = ctx.ecp.addComponent(bob as any, tp.PhysicsJointComponent).component
        j.type = 'spherical'
        j.frameAPosition = [-2, 0, 0] // the pivot at (0, 5, 0), first on the world
        ctx.frames(30)
        // now on the anchor body (10 m away): the automatic frame B is where frame A is now, in the anchor's frame
        const pivot = bob.position.clone().add(new Vector3(-2, 0, 0).applyQuaternion(bob.quaternion))
        j.target = 'anchor'
        ctx.frames(60)
        // still hanging from the same point (the bob within its arm of it), not pulled 10 m towards the anchor
        expect(bob.position.distanceTo(pivot)).toBeLessThan(2.2)
        expect(bob.position.x).toBeLessThan(5)
    })

    test('setPose moves a static body and its object together: rays hit where the mesh is', () => {
        const ctx = setup(engine)
        const block = ctx.box(1, 0, 3, 0, {type: 'static'})
        ctx.frames(2)
        ctx.plugin.setPose(block, {x: 5, y: 2, z: -1})
        ctx.frames(2)
        block.updateMatrixWorld(true)
        expect(block.position.x).toBeCloseTo(5, 4)
        expect(block.position.y).toBeCloseTo(2, 4)
        expect(block.position.z).toBeCloseTo(-1, 4)
        const hit = ctx.plugin.raycast({x: 5, y: 10, z: -1}, {x: 0, y: -1, z: 0}, 20)
        expect(hit?.object).toBe(block)
        expect(hit?.point.y).toBeCloseTo(2.5, 2)
        expect(ctx.plugin.raycast({x: 0, y: 10, z: 0}, {x: 0, y: -1, z: 0}, 20)?.object).toBe(ctx.ground)
    })

    test('a kinematic character walking through sensors (a fixed one, one on a kinematic platform) enters them; the sensors\' bodies hear it too', () => {
        const ctx = setup(engine)
        const hero = ctx.add(new Group())
        hero.position.set(0, 0.2, 0)
        hero.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(hero as any, tp.CharacterControllerComponent).component
        // a fixed sensor on the path, and a kinematic platform (on its object, still) with a sensor child further on
        const fixed = ctx.add(new Object3D())
        fixed.position.set(2, 0.9, 0)
        fixed.updateMatrixWorld(true)
        ctx.ecp.addComponent(fixed as any, {type: 'PhysicsColliderComponent', state: {shape: 'sphere', fit: false, radius: 0.4, sensor: true}})
        const platform = ctx.add(new Object3D())
        platform.position.set(4, 0, 0)
        platform.updateMatrixWorld(true)
        ctx.ecp.addComponent(platform as any, {type: 'PhysicsBodyComponent', state: {type: 'kinematic'}})
        const coin = new Object3D()
        coin.position.set(0, 0.9, 0)
        ctx.add(coin, platform)
        coin.updateMatrixWorld(true)
        ctx.ecp.addComponent(coin as any, {type: 'PhysicsColliderComponent', state: {shape: 'sphere', fit: false, radius: 0.4, sensor: true}})
        const entered: Object3D[] = []
        ctx.plugin.addEventListener('sensorEnter', (e: any) => { if (e.other === hero) entered.push(e.sensor) })
        // the sensor's body's object gets the callback too (the platform, not only the coin)
        const heard: string[] = []
        ctx.ecp.addComponent(platform as any, {type: 'Object3DComponent'})
        for (const comp of tp.EntityComponentPlugin.GetComponents(platform as any)) (comp as any).onSensorEnter = () => heard.push('platform')
        ctx.plugin.reset()
        ctx.frames(30)
        c.move.set(1, 0, 0)
        ctx.frames(90)
        expect(hero.position.x).toBeGreaterThan(4.5)
        expect(entered).toContain(fixed)
        expect(entered).toContain(coin)
        expect(heard).toContain('platform')
    })

    test('setPose teleports a character: it carries on from there, not from where it was', () => {
        const ctx = setup(engine)
        const hero = ctx.add(new Group())
        hero.position.set(0, 0.2, 0)
        hero.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(hero as any, tp.CharacterControllerComponent).component
        ctx.plugin.reset()
        ctx.frames(60)
        expect(c.grounded).toBe(true)
        ctx.plugin.setPose(hero, {x: 8, y: 0.2, z: -3})
        ctx.frames(60)
        expect(hero.position.x).toBeCloseTo(8, 1)
        expect(hero.position.z).toBeCloseTo(-3, 1)
        expect(c.grounded).toBe(true)
    })

    test('collision filters: a fast CCD ball whose mask leaves out a wall flies through it at its own speed; a query layer the collider\'s mask leaves out misses it', () => {
        const ctx = setup(engine)
        const wall = ctx.add(new Mesh(new BoxGeometry(4, 4, 0.1)))
        wall.position.set(0, 2, 0)
        wall.updateMatrixWorld(true)
        ctx.ecp.addComponent(wall as any, {type: 'PhysicsColliderComponent', state: {filterLayer: 2, filterMask: 0xffff & ~4}})
        const ball = ctx.add(new Mesh(new SphereGeometry(0.08, 12, 8)))
        ball.position.set(0, 2, 3)
        ball.updateMatrixWorld(true)
        ctx.ecp.addComponent(ball as any, {type: 'PhysicsColliderComponent', state: {filterLayer: 1, filterMask: 1}})
        ctx.ecp.addComponent(ball as any, {type: 'PhysicsBodyComponent', state: {ccd: true, linearVelocity: [0, 0, -80], gravityScale: 0, linearDamping: 0}})
        ctx.frames(2)
        const z0 = ball.position.z
        ctx.frames(30)
        // 30 frames at 60 Hz: 0.5 s at 80 m/s, through the wall (it doesn't collide with it) and no further than that
        expect(z0 - ball.position.z).toBeCloseTo(40, 1)
        // queries: the wall is on layer 2; a ray with mask 2 hits it, unless its layer (4) is left out of the wall's mask
        expect(ctx.plugin.raycast({x: 0, y: 2, z: 5}, {x: 0, y: 0, z: -1}, 20, {mask: 2})?.object).toBe(wall)
        expect(ctx.plugin.raycast({x: 0, y: 2, z: 5}, {x: 0, y: 0, z: -1}, 20, {mask: 2, layer: 4})).toBeNull()
        expect(ctx.plugin.raycast({x: 0, y: 2, z: 5}, {x: 0, y: 0, z: -1}, 20, {mask: 2, layer: 1})?.object).toBe(wall)
    })

    test('reset restores the poses and replays the same steps', () => {
        const ctx = setup(engine)
        const bodies = [ctx.box(1, 0, 3), ctx.ball(0.4, 0.3, 5), ctx.box(0.6, -0.2, 7)]
        bodies[1].rotation.set(0.3, 0, 0)
        bodies[1].updateMatrixWorld(true)
        ctx.plugin.reset()
        const start = bodies.map(b => b.position.clone())
        const run = () => {
            const poses: string[] = []
            for (let i = 0; i < 90; i++) { ctx.frame(); poses.push(bodies.map(b => b.position.toArray().join(',')).join(';')) }
            return poses
        }
        const first = run()
        ctx.plugin.reset()
        bodies.forEach((b, i) => expect(b.position.equals(start[i])).toBe(true))
        expect(run()).toEqual(first)
    })

    test('a kinematic character walks, stands on the ground, pushes a crate and stops at a wall', () => {
        const ctx = setup(engine)
        const wall = ctx.box(1, 6, 1, 0, {type: 'static'})
        wall.scale.set(1, 4, 10)
        wall.updateMatrixWorld(true)
        const crate = ctx.box(0.6, 2, 0.3)
        const hero = ctx.add(new Group())
        hero.position.set(0, 0.2, 0)
        hero.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(hero as any, tp.CharacterControllerComponent).component
        ctx.plugin.reset()
        ctx.frames(60)
        expect(c.grounded).toBe(true)
        expect(Math.abs(hero.position.y)).toBeLessThan(0.08)
        c.move.set(1, 0, 0)
        ctx.frames(60 * 2)
        // pushed the crate on, then stopped at the wall (x 5.5) with the crate between
        expect(crate.position.x).toBeGreaterThan(3)
        expect(hero.position.x).toBeLessThan(5.5)
        expect(hero.position.x).toBeGreaterThan(3)
        c.move.set(0, 0, 0)
        c.jump = true
        ctx.frames(10)
        expect(hero.position.y).toBeGreaterThan(0.3)
        ctx.frames(90)
        expect(c.grounded).toBe(true)
    })

    test('a kinematic character lands on a turning kinematic platform and rides it', () => {
        const ctx = setup(engine)
        const table = ctx.add(new Mesh(new BoxGeometry(5, 0.3, 5)))
        table.position.y = 0.25
        table.updateMatrixWorld(true)
        ctx.ecp.addComponent(table as any, {type: 'PhysicsBodyComponent', state: {type: 'kinematic'}})
        const hero = ctx.add(new Group())
        hero.position.set(1.5, 1.5, 0)
        hero.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(hero as any, tp.CharacterControllerComponent).component
        ctx.frames(60)
        expect(c.grounded).toBe(true)
        // standing on its top (0.4), not sunk into it
        expect(hero.position.y).toBeGreaterThan(0.35)
        expect(c.groundObject).toBe(table)
        // the table turns half a radian a second: carried round about its centre
        for (let i = 0; i < 120; i++) {
            table.rotation.y += 0.5 / 60
            table.updateMatrixWorld(true)
            ctx.frame()
        }
        const angle = Math.atan2(-hero.position.z, hero.position.x)
        expect(angle).toBeGreaterThan(0.6)
        expect(Math.hypot(hero.position.x, hero.position.z)).toBeCloseTo(1.5, 0)
    })

    test('a kinematic character is pushed out of a kinematic box that sweeps into it, and never ends inside it', () => {
        const ctx = setup(engine)
        // a long arm turning about y at the origin, low enough to stand on (0.45 high)
        const arm = ctx.add(new Mesh(new BoxGeometry(6, 0.45, 0.6)))
        arm.position.y = 0.225
        arm.updateMatrixWorld(true)
        ctx.ecp.addComponent(arm as any, {type: 'PhysicsBodyComponent', state: {type: 'kinematic'}})
        const hero = ctx.add(new Group())
        hero.position.set(0.3, 0.05, 1.6)
        hero.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(hero as any, tp.CharacterControllerComponent).component
        ctx.frames(30)
        let inside = 0
        for (let i = 0; i < 240; i++) {
            arm.rotation.y -= 1 / 60 // the arm's +x end swings towards +z, into the hero
            arm.updateMatrixWorld(true)
            ctx.frame()
            // the hero's feet inside the arm's box (below its top, within its footprint)
            // (the capsule floats stepHeight over the feet on the core mover: its legs may pass through a low box)
            const local = arm.worldToLocal(hero.position.clone())
            if (Math.abs(local.x) < 3 && Math.abs(local.z) < 0.3 && hero.position.y + c.stepHeight < 0.43) inside++
        }
        expect(inside).toBe(0)
        expect(c.grounded).toBe(true)
    })

    test('a kinematic character jumps onto a turning platform from the side and stays on top of it', () => {
        const ctx = setup(engine)
        const table = ctx.add(new Mesh(new BoxGeometry(5, 0.3, 5)))
        table.position.set(0, 0.25, 6)
        table.updateMatrixWorld(true)
        ctx.ecp.addComponent(table as any, {type: 'PhysicsBodyComponent', state: {type: 'kinematic'}})
        const hero = ctx.add(new Group())
        hero.position.set(-1.6, 0.05, -3)
        hero.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(hero as any, tp.CharacterControllerComponent).component
        c.jumpSpeed = 6
        const turn = () => {
            table.rotation.y += 0.5 / 60
            table.updateMatrixWorld(true)
            ctx.frame()
        }
        for (let i = 0; i < 30; i++) turn()
        c.move.set(0, 0, 1)
        // walk, jump 3.5 m before the table (a 5 m/s jump flies about 6 m): it lands on the table's middle
        for (let i = 0; i < 200 && hero.position.z < 0; i++) turn()
        c.jump = true
        c.move.set(0, 0, 0)
        for (let i = 0; i < 120; i++) turn()
        expect(c.grounded).toBe(true)
        expect(c.groundObject).toBe(table)
        // on the table's top (0.4), not sunk into it
        expect(hero.position.y).toBeGreaterThan(0.35)
    })

    test('a dynamic character floats on its spring and walks', () => {
        const ctx = setup(engine)
        const hero = ctx.add(new Group())
        hero.position.set(0, 0.3, 0)
        hero.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(hero as any, tp.CharacterControllerComponent).component
        c.mode = 'dynamic'
        ctx.plugin.reset()
        ctx.frames(120)
        expect(c.grounded).toBe(true)
        expect(Math.abs(hero.position.y)).toBeLessThan(0.08)
        c.move.set(0, 0, 1)
        ctx.frames(60)
        expect(c.velocity.z).toBeGreaterThan(c.maxSpeed * 0.8)
        expect(hero.position.z).toBeGreaterThan(2)
        // upright (the rotation is locked)
        expect(Math.abs(hero.quaternion.w)).toBeCloseTo(1, 3)
    })

    test.each(['kinematic', 'dynamic'] as const)('a jump asked for long before landing is dropped; one just before landing is taken (%s)', mode => {
        const fall = (pressAt: (c: any, hero: any) => boolean) => {
            const ctx = setup(engine)
            const hero = ctx.add(new Group())
            hero.position.set(0, 3, 0)
            hero.updateMatrixWorld(true)
            const c = ctx.ecp.addComponent(hero as any, tp.CharacterControllerComponent).component
            c.mode = mode
            ctx.plugin.reset()
            // the rise after the lowest point (a buffered jump leaves the ground in the frame it lands)
            let pressed = false, low = Infinity, rise = 0
            for (let i = 0; i < 150; i++) {
                if (!pressed && pressAt(c, hero)) { c.jump = true; pressed = true }
                ctx.frame()
                low = Math.min(low, hero.position.y)
                rise = Math.max(rise, hero.position.y - low)
            }
            return {pressed, rise}
        }
        // pressed at the start of a 3 m fall (about 0.75 s before landing): no jump after it
        const early = fall(() => true)
        expect(early.rise).toBeLessThan(0.3)
        // pressed 0.25 m above the ground (falling 7 m/s: about 0.04 s before): it jumps on landing
        const late = fall((c, hero) => !c.grounded && hero.position.y < 0.25)
        expect(late.pressed).toBe(true)
        expect(late.rise).toBeGreaterThan(0.8)
    })

    test.each(['kinematic', 'dynamic'] as const)('a character on an object turned about z still stands along its up (%s)', mode => {
        const ctx = setup(engine)
        const hero = ctx.add(new Group())
        hero.position.set(0, 0.2, 0)
        hero.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)
        hero.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(hero as any, tp.CharacterControllerComponent).component
        c.mode = mode
        ctx.plugin.reset()
        ctx.frames(60)
        // an upright capsule (height 1.8) crosses a horizontal ray at 1.4 m; one lying down (rotated twice) did not
        const hit = ctx.plugin.raycast({x: -3, y: 1.4, z: 0}, {x: 1, y: 0, z: 0}, 6)
        expect(hit?.object).toBe(hero)
        expect(c.grounded).toBe(true)
    })

    test('a character switched from kinematic to dynamic mid-jump keeps its speed and its jump', () => {
        const ctx = setup(engine)
        const hero = ctx.add(new Group())
        hero.position.set(0, 0.3, 0)
        hero.updateMatrixWorld(true)
        const c = ctx.ecp.addComponent(hero as any, tp.CharacterControllerComponent).component
        ctx.plugin.reset()
        ctx.frames(60)
        c.move.set(0, 0, 1)
        ctx.frames(60)
        expect(c.velocity.z).toBeGreaterThan(c.maxSpeed * 0.8)
        c.jump = true
        ctx.frames(3)
        expect(c.grounded).toBe(false)
        const vz = c.velocity.z, vy = c.velocity.y
        expect(vy).toBeGreaterThan(1)
        c.mode = 'dynamic'
        ctx.frames(2)
        // the new body carries on at the old one's velocity (gravity took a little off the jump over 2 frames)
        expect(c.velocity.z).toBeGreaterThan(vz * 0.8)
        expect(c.velocity.y).toBeGreaterThan(vy - 9.81 * 3 / 60 - 0.5)
    })

    test('a ragdoll that finds no bone long enough leaves its meshes\' culling as it was', () => {
        const ctx = setup(engine)
        const {root} = humanoid()
        ctx.add(root)
        const mesh = root.children.find((c: any) => c.isSkinnedMesh)!
        expect(mesh.frustumCulled).toBe(true)
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const ragdoll = ctx.ecp.addComponent(root as any, {type: tp.RagdollComponent.ComponentType, state: {minBoneLength: 5}}).component
        expect(ragdoll.parts.length).toBe(0)
        expect(warn).toHaveBeenCalled()
        warn.mockRestore()
        expect(mesh.frustumCulled).toBe(true)
        // a retry that makes bodies saves the flag as it was, and its deactivate puts it back
        ragdoll.minBoneLength = 0.06
        ragdoll.activate()
        expect(ragdoll.parts.length).toBeGreaterThan(0)
        expect(mesh.frustumCulled).toBe(false)
        ragdoll.deactivate()
        expect(mesh.frustumCulled).toBe(true)
    })

    test('a ragdoll from a skeleton: a body per segment, joints to the parents; it falls and the bones follow; stop puts it back', () => {
        const ctx = setup(engine)
        const {root, bones, hips, head} = humanoid()
        root.position.set(0, 0.5, 0)
        root.rotation.x = 0.3 // tipping forward
        root.updateMatrixWorld(true)
        ctx.add(root)
        const saved = bones.map(b => b.quaternion.clone())
        const ragdoll = ctx.ecp.addComponent(root as any, tp.RagdollComponent).component
        // drawn wherever the bones go (not culled by the bounding sphere of where it stood)
        expect(root.children.find((c: any) => c.isSkinnedMesh)!.frustumCulled).toBe(false)
        // hips, spine, chest, head, 2 x (up leg, leg, arm, fore arm): the feet, hands and the head's end are leaves
        expect(ragdoll.parts.length).toBe(12)
        expect(ragdoll.parts.filter(p => !p.parent).length).toBe(1)
        // radii from the skinned vertices (0.07 around each segment)
        const thigh = ragdoll.parts.find(p => p.bone.name === 'LeftUpLeg')!
        expect(thigh.radius).toBeCloseTo(0.07, 2)
        expect(ragdoll.parts.reduce((m, p) => m + p.mass, 0)).toBeCloseTo(70, 3)
        const y0 = hips.getWorldPosition(new Vector3()).y
        ctx.frames(60 * 3)
        const hipsY = hips.getWorldPosition(new Vector3()).y
        expect(hipsY).toBeLessThan(y0 - 0.5)
        expect(hipsY).toBeGreaterThan(0)
        // lying down: the head about as low as the hips
        expect(head.getWorldPosition(new Vector3()).y).toBeLessThan(0.6)
        // every part above the ground, and each joint holding its child's head at its parent's end
        for (const p of ragdoll.parts) {
            expect(p.proxy.position.y).toBeGreaterThan(-0.02)
            if (!p.parent) continue
            const childHead = p.headInProxy.clone().applyQuaternion(p.proxy.quaternion).add(p.proxy.position)
            const boneHead = p.bone.getWorldPosition(new Vector3())
            expect(childHead.distanceTo(boneHead)).toBeLessThan(0.12)
        }
        ctx.ecp.stop()
        expect(ragdoll.parts.length).toBe(0)
        expect(root.children.find((c: any) => c.isSkinnedMesh)!.frustumCulled).toBe(true)
        bones.forEach((b, i) => expect(b.quaternion.angleTo(saved[i])).toBeLessThan(1e-6))
        // every body left the world at the stop (the last component stopped)
        expect(ctx.plugin.bodyCount).toBe(0)
    })

    test('a ragdoll of a character lying down (its height along z) measures it as standing: the same parts and radii', () => {
        const ctx = setup(engine)
        const {root} = humanoid()
        root.position.set(0, 0.3, 1)
        root.rotation.x = -Math.PI / 2 // on its back
        root.updateMatrixWorld(true)
        ctx.add(root)
        const ragdoll = ctx.ecp.addComponent(root as any, tp.RagdollComponent).component
        expect(ragdoll.parts.length).toBe(12)
        // measured along y it was 0.15 m tall: every radius clamped to 0.0002
        expect(ragdoll.parts.find(p => p.bone.name === 'LeftUpLeg')!.radius).toBeCloseTo(0.07, 2)
    })

    test('a ragdoll uses every skeleton under the object: a second one (a tail) gets its own root part', () => {
        const ctx = setup(engine)
        const {root} = humanoid()
        root.position.set(0, 0.5, 0)
        root.updateMatrixWorld(true)
        // a tail with its own skeleton and mesh
        const tail: Bone[] = []
        for (let i = 0; i < 3; i++) {
            const b = new Bone()
            b.name = 'Tail' + i
            if (i) b.position.set(0, 0, -0.3)
            else b.position.set(0, 1, -0.1)
            ;(i ? tail[i - 1] : root).add(b)
            tail.push(b)
        }
        root.updateMatrixWorld(true)
        const tailMesh = new SkinnedMesh(new BufferGeometry())
        root.add(tailMesh)
        tailMesh.bind(new Skeleton(tail))
        ctx.add(root)
        const ragdoll = ctx.ecp.addComponent(root as any, tp.RagdollComponent).component
        // the humanoid's 12, and the tail's 2 segments (its end is a leaf)
        expect(ragdoll.parts.length).toBe(14)
        const roots = ragdoll.parts.filter(p => !p.parent)
        expect(roots.map(p => p.bone.name).sort()).toEqual(['Hips', 'Tail0'])
        expect(ragdoll.parts.find(p => p.bone.name === 'Tail1')!.parent!.bone.name).toBe('Tail0')
        const t1 = tail[1].getWorldPosition(new Vector3())
        ctx.frames(60)
        // the tail fell with its bodies; stop puts it back
        expect(tail[1].getWorldPosition(new Vector3()).y).toBeLessThan(t1.y - 0.3)
        ctx.ecp.stop()
        expect(tail[1].getWorldPosition(new Vector3()).distanceTo(t1)).toBeLessThan(1e-6)
    })

    test('a ragdoll at rest keeps its bones on its bodies when something else (an animation playing on) turns them', () => {
        const ctx = setup(engine)
        const {root, hips, head} = humanoid()
        root.position.set(0, 0.5, 0)
        root.rotation.x = 0.3
        root.updateMatrixWorld(true)
        ctx.add(root)
        const ragdoll = ctx.ecp.addComponent(root as any, tp.RagdollComponent).component
        ctx.frames(60 * 4)
        const headPart = ragdoll.parts.find(p => p.bone === head || p.bone.name === 'Head')!
        const onBody = head.getWorldPosition(new Vector3())
        // a mixer writing its pose each frame (as GLTFAnimationPlugin's postFrame), the bodies at rest
        const pose = (): void => { hips.quaternion.set(0, 0, 0, 1); for (const p of ragdoll.parts) if (p.bone !== hips) p.bone.quaternion.set(0, 0, 0, 1) }
        for (let i = 0; i < 10; i++) { pose(); ctx.frame() }
        expect(head.getWorldPosition(new Vector3()).distanceTo(onBody)).toBeLessThan(0.02)
        expect(headPart).toBeTruthy()
    })

    test('removing the plugin restores the poses and keeps the components; adding one again rebuilds them', () => {
        const ctx = setup(engine)
        const b = ctx.box(1, 0, 3)
        ctx.frames(60)
        expect(b.position.y).toBeLessThan(2)
        ctx.removePlugin(ctx.plugin)
        expect(b.position.y).toBe(3)
        expect(tp.getPhysicsPlugin(ctx.viewer)).toBeUndefined()
        const again = ctx.addPlugin(engine.create())
        expect(again.hasBody(b)).toBe(true)
        ctx.frames(60)
        expect(b.position.y).toBeLessThan(2)
    })
})
