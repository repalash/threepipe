/**
 * Core physics (src/plugins/physics): the data components, the FixedStepClock, PoseSnapshot, shapeFromObject, the
 * Box3D plane solver port and the core character controllers (on a small analytic world: a ground plane and a wall).
 * No engine here: the engines' plugins have their own tests.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {
    BoxGeometry, CapsuleGeometry, ConeGeometry, CylinderGeometry, Group, Mesh, Object3D, PlaneGeometry, Quaternion,
    SphereGeometry, TorusKnotGeometry, Vector3,
} from 'three'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
}, 60_000)

describe('FixedStepClock', () => {
    test('steps at the fixed rate from the frame time and carries the remainder (alpha)', () => {
        const clock = new tp.FixedStepClock({stepRate: 120})
        const steps: number[] = []
        clock.frame(1 / 60, dt => steps.push(dt))
        expect(steps.length).toBe(2)
        expect(steps[0]).toBeCloseTo(1 / 120)
        // 5 ms frames: a step on some frames only, by the time carried over
        let n = 0
        for (let i = 0; i < 12; i++) n += clock.frame(0.005, () => undefined).lastSteps
        expect(n).toBe(Math.floor(12 * 0.005 * 120 + 1e-9))
        expect(clock.alpha).toBeGreaterThanOrEqual(0)
        expect(clock.alpha).toBeLessThan(1)
    })

    test('caps the steps of a slow frame and drops the excess once', () => {
        const clock = new tp.FixedStepClock({stepRate: 120, maxStepsPerFrame: 12})
        clock.frame(1, () => undefined)
        expect(clock.lastSteps).toBe(12)
        // the dropped time does not come back
        clock.frame(1 / 120, () => undefined)
        expect(clock.lastSteps).toBe(1)
    })

    test('a frame with no time changes nothing (still); paused steps nothing; stepOnce takes a 60 fps frame', () => {
        const clock = new tp.FixedStepClock({stepRate: 120})
        clock.frame(1 / 60, () => undefined)
        clock.frame(0, () => undefined)
        expect(clock.lastSteps).toBe(0)
        expect(clock.still).toBe(true)
        clock.running = false
        clock.frame(1 / 60, () => undefined)
        expect(clock.lastSteps).toBe(0)
        clock.stepOnce()
        clock.frame(1 / 60, () => undefined)
        expect(clock.lastSteps).toBe(2)
        clock.frame(1 / 60, () => undefined)
        expect(clock.lastSteps).toBe(0)
    })

    test('the clock hook replaces the frame time (a converge-mode recording)', () => {
        const clock = new tp.FixedStepClock({stepRate: 120})
        let d = 0
        clock.clock = () => d
        clock.frame(0.5, () => undefined)
        expect(clock.lastSteps).toBe(0)
        d = 1 / 30
        clock.frame(0.5, () => undefined)
        expect(clock.lastSteps).toBe(4)
    })

    test('reset drops the carried time: the same frames step on the same frames again', () => {
        const clock = new tp.FixedStepClock({stepRate: 120})
        const run = () => {
            const s: number[] = []
            for (let i = 0; i < 20; i++) s.push(clock.frame(0.005, () => undefined).lastSteps)
            return s
        }
        const a = run()
        clock.frame(0.007, () => undefined)
        clock.reset()
        expect(run()).toEqual(a)
    })
})

describe('PoseSnapshot', () => {
    test('saves once, restores the local pose and matrices, keep or forget', () => {
        const o = new Object3D()
        o.position.set(1, 2, 3)
        o.scale.set(2, 2, 2)
        const snap = new tp.PoseSnapshot()
        snap.save(o)
        o.position.set(5, 5, 5)
        snap.save(o) // the first save wins
        o.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), 1)
        o.scale.set(1, 1, 1)
        expect(snap.restore(o, true)).toBe(true)
        expect(o.position.toArray()).toEqual([1, 2, 3])
        expect(o.quaternion.w).toBe(1)
        expect(o.scale.x).toBe(2)
        expect(o.matrixWorld.elements[13]).toBe(2)
        expect(snap.has(o)).toBe(true)
        o.position.x = 9
        snap.restoreAll()
        expect(o.position.x).toBe(1)
        expect(snap.has(o)).toBe(false)
        expect(snap.restore(o)).toBe(false)
    })
})

describe('shapeFromObject', () => {
    test('primitives while intact; hulls when moved; trimesh for a fixed body', () => {
        const box = new Mesh(new BoxGeometry(2, 1, 4))
        let d = tp.shapeFromObject(box)!
        expect(d.shape).toEqual({type: 'box', halfExtents: {x: 1, y: 0.5, z: 2}})
        const ball = new Mesh(new SphereGeometry(0.5, 16, 12))
        ball.scale.setScalar(2)
        d = tp.shapeFromObject(ball)!
        expect(d.shape.type).toBe('sphere')
        expect((d.shape as any).radius).toBeCloseTo(1, 5)
        const cyl = new Mesh(new CylinderGeometry(0.5, 0.5, 3, 16))
        d = tp.shapeFromObject(cyl)!
        expect(d.shape).toMatchObject({type: 'cylinder', halfHeight: 1.5})
        expect((d.shape as any).radius).toBeCloseTo(0.5, 5)
        const cone = new Mesh(new ConeGeometry(1, 2, 16))
        d = tp.shapeFromObject(cone)!
        expect(d.shape).toMatchObject({type: 'cone', halfHeight: 1})
        const cap = new Mesh(new CapsuleGeometry(0.5, 1, 4, 8))
        d = tp.shapeFromObject(cap)!
        expect(d.shape).toMatchObject({type: 'capsule', halfHeight: 0.5})
        expect((d.shape as any).radius).toBeCloseTo(0.5, 5)
        // three.js r180+ names the middle section `height` in the parameters (`length` before)
        const r180 = new CapsuleGeometry(0.5, 1, 4, 8)
        const {radius, length, capSegments, radialSegments} = r180.parameters as any
        ;(r180 as any).parameters = {radius, height: length, capSegments, radialSegments, heightSegments: 1}
        expect(tp.shapeFromObject(new Mesh(r180))!.shape).toMatchObject({type: 'capsule', halfHeight: 0.5})
        // a cylinder rotated onto x in its vertices: not the primitive any more (a hull of its vertices)
        const rotated = new CylinderGeometry(0.5, 0.5, 3, 16).rotateZ(Math.PI / 2)
        d = tp.shapeFromObject(new Mesh(rotated))!
        expect(d.shape.type).toBe('hull')
        // a capsule scaled unevenly: a hull
        const squashed = new Mesh(new CapsuleGeometry(0.5, 1, 4, 8))
        squashed.scale.set(1, 2, 1)
        expect(tp.shapeFromObject(squashed)!.shape.type).toBe('hull')
        const knot = new Mesh(new TorusKnotGeometry(1, 0.3, 32, 6))
        expect(tp.shapeFromObject(knot)!.shape.type).toBe('hull')
        expect(tp.shapeFromObject(knot, {dynamic: false})!.shape.type).toBe('trimesh')
    })

    test('placed in a body frame: offsets and rotations relative to the body', () => {
        const group = new Group()
        group.position.set(0, 5, 0)
        group.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2)
        const child = new Mesh(new BoxGeometry(1, 1, 1))
        child.position.set(2, 0, 0) // local x of the group: world -z
        group.add(child)
        group.updateMatrixWorld(true)
        const frame = tp.worldPose(group)
        const d = tp.shapeFromObject(child, {frame})!
        expect(d.position.toArray().map(v => +v.toFixed(5))).toEqual([2, 0, 0])
        expect(d.quaternion.w).toBeCloseTo(1, 5)
        const world = tp.shapeFromObject(child)!
        expect(world.position.toArray().map(v => +v.toFixed(5))).toEqual([0, 5, -2])
    })

    test('a group gets a box around its meshes, leaving out skipped subtrees', () => {
        const group = new Group()
        const a = new Mesh(new BoxGeometry(1, 1, 1))
        a.position.set(-1, 0, 0)
        const b = new Mesh(new BoxGeometry(1, 1, 1))
        b.position.set(3, 0, 0)
        group.add(a, b)
        let d = tp.shapeFromObject(group)!
        expect(d.shape).toEqual({type: 'box', halfExtents: {x: 2.5, y: 0.5, z: 0.5}})
        expect(d.position.x).toBeCloseTo(1)
        d = tp.shapeFromObject(group, {skip: o => o === b})!
        expect(d.shape).toEqual({type: 'box', halfExtents: {x: 0.5, y: 0.5, z: 0.5}})
        expect(tp.shapeFromObject(new Group())).toBeNull()
    })

    test('a cone keeps its tip direction: a negative scale along its axis or vertices turned over point it down', () => {
        const tipOf = (d: any) => new Vector3(0, 1, 0).applyQuaternion(d.quaternion)
        const cone = new ConeGeometry(1, 2, 16)
        expect(tipOf(tp.shapeFromGeometry(cone, 'cone')!).y).toBeCloseTo(1, 6)
        expect(tipOf(tp.shapeFromGeometry(cone, 'cone', {x: 1, y: -1, z: 1})!).y).toBeCloseTo(-1, 6)
        expect(tipOf(tp.shapeFromGeometry(new ConeGeometry(0.5, 2, 16).rotateX(Math.PI), 'cone')!).y).toBeCloseTo(-1, 6)
        // along x: tip at +x, then mirrored
        const sideways = new ConeGeometry(0.5, 2, 16).rotateZ(-Math.PI / 2)
        expect(tipOf(tp.shapeFromGeometry(sideways, 'cone')!).x).toBeCloseTo(1, 6)
        expect(tipOf(tp.shapeFromGeometry(sideways, 'cone', {x: -1, y: 1, z: 1})!).x).toBeCloseTo(-1, 6)
    })

    test('a plane grid as a heightfield (heights along the plane normal), else a trimesh', () => {
        const g = new PlaneGeometry(4, 2, 4, 2)
        const pos = g.getAttribute('position')
        pos.setZ(4, 0.7) // row 0, last column
        const d = tp.shapeFromGeometry(g, 'heightfield')!
        expect(d.shape.type).toBe('heightfield')
        const hf = d.shape as Extract<typeof d.shape, {type: 'heightfield'}>
        expect(hf.columns).toBe(5)
        expect(hf.rows).toBe(3)
        expect(hf.size).toEqual({x: 4, z: 2})
        expect(hf.heights[4]).toBeCloseTo(0.7)
        // the heightfield's +y is the plane's +z
        expect(new Vector3(0, 1, 0).applyQuaternion(d.quaternion).z).toBeCloseTo(1)
        pos.setX(0, 0.3)
        expect(tp.shapeFromGeometry(g, 'heightfield')!.shape.type).toBe('trimesh')
    })

    test('volumes and the convex hull', () => {
        expect(tp.shapeVolume({type: 'box', halfExtents: {x: 1, y: 2, z: 3}})).toBe(48)
        expect(tp.shapeVolume({type: 'sphere', radius: 1})).toBeCloseTo(4 / 3 * Math.PI)
        expect(tp.shapeVolume({type: 'capsule', radius: 1, halfHeight: 1})).toBeCloseTo(2 * Math.PI + 4 / 3 * Math.PI)
        const box = new BoxGeometry(2, 2, 2)
        const pts = tp.scaledPositions(box)
        expect(tp.hullVolume(pts)).toBeCloseTo(8, 4)
        const hull = tp.convexHull(pts)!
        expect(hull.vertices.length / 3).toBe(8)
        expect(tp.signedVolume(hull.vertices, hull.indices)).toBeCloseTo(8, 4) // wound outward
        expect(tp.convexHull(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]))).toBeNull()
    })
})

describe('Box3D mover maths (solvePlanes, clipVector, springDamper)', () => {
    const plane = (n: [number, number, number], offset: number, pushLimit = Infinity) =>
        ({normal: new Vector3(...n).normalize(), offset, pushLimit, push: 0, clipVelocity: true})

    test('a delta into a floor is stopped at the floor (within the slop, against jitter), the motion along it kept', () => {
        const planes = [plane([0, 1, 0], 0)]
        const r = tp.solvePlanes(new Vector3(1, -1, 0), planes, 1, 0.005)
        expect(r.delta.x).toBeCloseTo(1)
        // Box3D keeps the mover a slop into the plane, so the contact stays (b3SolvePlanes)
        expect(r.delta.y).toBeCloseTo(-0.005)
        expect(planes[0].push).toBeCloseTo(0.995)
    })

    test('a delta away from a plane is left alone (no pull)', () => {
        const planes = [plane([0, 1, 0], 0)]
        const r = tp.solvePlanes(new Vector3(0, 1, 0), planes, 1, 0.005)
        expect(r.delta.y).toBeCloseTo(1)
        expect(planes[0].push).toBe(0)
    })

    test('an overlap pushes out by the depth; a corner of two walls stops both ways', () => {
        let planes = [plane([0, 1, 0], 0.1)]
        let r = tp.solvePlanes(new Vector3(), planes, 1, 0.005)
        expect(r.delta.y).toBeCloseTo(0.095)
        planes = [plane([1, 0, 0], 0), plane([0, 0, 1], 0)]
        r = tp.solvePlanes(new Vector3(-1, 0, -1), planes, 2, 0)
        expect(r.delta.length()).toBeLessThan(1e-6)
        // a wedge between a floor and a 45 degree wall converges (iterations used)
        planes = [plane([0, 1, 0], 0), plane([1, 1, 0], 0)]
        r = tp.solvePlanes(new Vector3(-1, -1, 0), planes, 2, 0.005)
        expect(r.delta.x).toBeGreaterThan(-0.02)
        expect(r.delta.y).toBeGreaterThan(-0.02)
        expect(r.iterationCount).toBeLessThan(20)
    })

    test('pushLimit makes a soft plane', () => {
        const planes = [plane([0, 1, 0], 1, 0.25)]
        const r = tp.solvePlanes(new Vector3(), planes, 1, 0)
        expect(r.delta.y).toBeCloseTo(0.25)
    })

    test('clipVector removes the velocity into planes that pushed only', () => {
        const planes = [plane([0, 1, 0], 0), plane([1, 0, 0], 0)]
        planes[0].push = 1
        planes[1].push = 0
        const v = tp.clipVector(new Vector3(-2, -3, 1), planes, 2)
        expect(v.toArray()).toEqual([-2, 0, 1])
        planes[0].clipVelocity = false
        expect(tp.clipVector(new Vector3(0, -3, 0), planes, 2).y).toBe(-3)
    })

    test('springDamper: an implicit damped spring that settles at rest, stable at a large step', () => {
        let x = 1, v = 0
        for (let i = 0; i < 600; i++) {
            v = tp.springDamper(4, 0.7, x, v, 1 / 120)
            x += v / 120
        }
        expect(Math.abs(x)).toBeLessThan(1e-3)
        // a huge step does not explode
        v = tp.springDamper(1000, 0.1, 1, 0, 1)
        expect(Math.abs(v)).toBeLessThan(1.01)
        const {stiffness, damping} = tp.springCoefficients(1, 1, 2)
        expect(stiffness).toBeCloseTo(2 * (2 * Math.PI) ** 2)
        expect(damping).toBeCloseTo(2 * 2 * 2 * Math.PI)
        expect(tp.effectiveMass(2, 2)).toBe(1)
        expect(tp.effectiveMass(0, 3)).toBe(3)
    })
})

/**
 * A plugin with a ground plane (y = 0), a wall (x = 2, facing -x) and optionally a step, answering the contract's queries
 * analytically for capsules, as a world would. The character's own body: setKinematicTarget moves its object.
 */
function analyticWorld(options: {step?: {x: number, height: number}} = {}) {
    // planes: n . p = d, solid on the side where n . p < d
    const planes: {n: Vector3, d: number, box?: {minX: number}}[] = [
        {n: new Vector3(0, 1, 0), d: 0},
        {n: new Vector3(-1, 0, 0), d: -2},
    ]
    // a step: the region x > step.x, y < height (its top)
    const step = options.step
    const capsuleDistance = (shape: any, c: Vector3, q: Quaternion, n: Vector3, d: number) => {
        const axis = new Vector3(0, 1, 0).applyQuaternion(q)
        const h = shape.type === 'capsule' ? shape.halfHeight : 0
        return n.dot(c) - d - shape.radius - h * Math.abs(n.dot(axis))
    }
    /** The surfaces near a query at `c` whose lowest point is at `bottom`. */
    const surfaces = (c: Vector3, bottom = c.y) => {
        const s = planes.map(p => ({n: p.n, d: p.d}))
        if (step && c.x > step.x - 1) {
            // the step's top (only above it) and its face (only in front of it, for what reaches below its top)
            if (c.x > step.x) s.push({n: new Vector3(0, 1, 0), d: step.height})
            else if (bottom < step.height) s.push({n: new Vector3(-1, 0, 0), d: -step.x})
        }
        return s
    }
    const bottomOf = (shape: any, c: Vector3) => c.y - shape.radius - (shape.halfHeight ?? 0)
    const obj = (name: string) => Object.assign(new Object3D(), {name}) as any
    const ground = obj('ground')
    const plugin: any = {
        isPhysicsPlugin: true,
        gravity: new Vector3(0, -9.81, 0),
        lengthUnitsPerMeter: 1,
        raycast(origin: any, dir: any, max: number) {
            const o = new Vector3(origin.x, origin.y, origin.z), dd = new Vector3(dir.x, dir.y, dir.z)
            let best: any = null
            for (const s of surfaces(o)) {
                const den = s.n.dot(dd)
                if (den >= 0) continue
                const t = (s.d - s.n.dot(o)) / den
                if (t < 0 || t > max || best && t >= best.distance) continue
                best = {object: ground, collider: ground, point: o.clone().addScaledVector(dd, t), normal: s.n.clone(), distance: t, materialId: 0, velocity: new Vector3()}
            }
            return best
        },
        overlap(shape: any, pos: any, quat: any, opt: any = {}) {
            const c = new Vector3(pos.x, pos.y, pos.z), q = new Quaternion(quat.x, quat.y, quat.z, quat.w)
            const out: any[] = []
            for (const s of surfaces(c, bottomOf(shape, c))) {
                const dist = capsuleDistance(shape, c, q, s.n, s.d)
                if (dist > (opt.margin ?? 0)) continue
                out.push({object: ground, collider: ground, normal: s.n.clone(), depth: -dist, point: c.clone().addScaledVector(s.n, -(dist + shape.radius))})
            }
            return out
        },
        shapeCast(shape: any, pos: any, quat: any, t: any) {
            const c = new Vector3(pos.x, pos.y, pos.z), q = new Quaternion(quat.x, quat.y, quat.z, quat.w), tt = new Vector3(t.x, t.y, t.z)
            let best: any = null
            for (const s of surfaces(c, Math.min(bottomOf(shape, c), bottomOf(shape, c) + tt.y))) {
                const dist = capsuleDistance(shape, c, q, s.n, s.d)
                const rate = s.n.dot(tt)
                if (rate >= 0) continue
                const f = dist <= 0 ? 0 : dist / -rate
                if (f > 1 || best && f >= best.fraction) continue
                best = {object: ground, collider: ground, point: new Vector3(), normal: s.n.clone(), distance: f * tt.length(), materialId: 0, velocity: new Vector3(), fraction: f, startedInside: dist <= 0}
            }
            return best
        },
        setKinematicTarget(o: Object3D, p: any) { o.position.set(p.x, p.y, p.z); o.updateMatrixWorld(true) },
        setPose(o: Object3D, p: any) { o.position.set(p.x, p.y, p.z); o.updateMatrixWorld(true) },
        getMass: () => 0,
        getVelocity: () => false,
        getPose: () => false,
        applyImpulse: () => undefined,
    }
    return plugin
}

function characterComponent(o: Object3D) {
    const c = new tp.CharacterControllerComponent()
    ;(c as any)._object = o
    return c
}

describe('core KinematicCharacter (Box3D geometric mover on the contract)', () => {
    test('falls, lands and floats stepHeight above the ground (the spring), grounded', () => {
        const world = analyticWorld()
        const o = new Object3D()
        o.position.set(0, 2, 0)
        const c = characterComponent(o)
        const ch = new tp.KinematicCharacter(world, c)
        for (let i = 0; i < 240; i++) ch.step(1 / 120)
        expect(c.grounded).toBe(true)
        // the feet at the ground: the capsule floats stepHeight above them
        expect(o.position.y).toBeGreaterThan(-0.02)
        expect(o.position.y).toBeLessThan(0.05)
        expect(c.groundNormal.y).toBeCloseTo(1)
    })

    test('walks at maxSpeed, stops at a wall and slides along it, stops without input (friction)', () => {
        const world = analyticWorld()
        const o = new Object3D()
        const c = characterComponent(o)
        const ch = new tp.KinematicCharacter(world, c)
        for (let i = 0; i < 60; i++) ch.step(1 / 120)
        c.move.set(1, 0, 0)
        for (let i = 0; i < 30; i++) ch.step(1 / 120)
        expect(c.velocity.x).toBeCloseTo(c.maxSpeed, 3)
        expect(o.position.x).toBeGreaterThan(0.9)
        // into the wall at x = 2: stopped at radius + skin from it
        for (let i = 0; i < 240; i++) ch.step(1 / 120)
        expect(o.position.x).toBeLessThan(2 - c.radius + 1e-3)
        expect(o.position.x).toBeGreaterThan(2 - c.radius - c.skin - 0.03)
        expect(Math.abs(c.velocity.x)).toBeLessThan(1e-3) // clipped: no speed builds up against the wall
        // diagonal: slides along the wall at the tangential speed
        c.move.set(1, 0, 1).normalize()
        const z0 = o.position.z
        for (let i = 0; i < 120; i++) ch.step(1 / 120)
        expect(o.position.z - z0).toBeGreaterThan(1)
        expect(o.position.x).toBeLessThan(2 - c.radius + 1e-3)
        c.move.set(0, 0, 0)
        for (let i = 0; i < 120; i++) ch.step(1 / 120)
        expect(c.velocity.length()).toBeLessThan(1e-6)
    })

    test('jumps when grounded, lands again', () => {
        const world = analyticWorld()
        const o = new Object3D()
        const c = characterComponent(o)
        const ch = new tp.KinematicCharacter(world, c)
        for (let i = 0; i < 60; i++) ch.step(1 / 120)
        c.jump = true
        ch.step(1 / 120)
        expect(c.jump).toBe(false)
        expect(c.grounded).toBe(false)
        let top = 0
        for (let i = 0; i < 60; i++) { ch.step(1 / 120); top = Math.max(top, o.position.y) }
        // v^2 / 2g = 25 / 19.6
        expect(top).toBeGreaterThan(1.0)
        expect(top).toBeLessThan(1.4)
        for (let i = 0; i < 240; i++) ch.step(1 / 120)
        expect(c.grounded).toBe(true)
    })

    test('walks up a step lower than stepHeight (the spring lifts it)', () => {
        const world = analyticWorld({step: {x: 1, height: 0.2}})
        const o = new Object3D()
        o.position.set(0, 0, 3)
        const c = characterComponent(o)
        const ch = new tp.KinematicCharacter(world, c)
        for (let i = 0; i < 60; i++) ch.step(1 / 120)
        c.move.set(1, 0, 0)
        for (let i = 0; i < 100; i++) ch.step(1 / 120)
        expect(o.position.x).toBeGreaterThan(1.1)
        expect(o.position.y).toBeGreaterThan(0.15)
    })
})

describe('core DynamicCharacter (a floating body driven by impulses)', () => {
    /** The analytic world with the character as a point mass the mock steps (gravity and its impulses, no contacts). */
    function dynamicWorld() {
        const world = analyticWorld()
        const v = new Vector3()
        let body: Object3D | null = null
        world.getMass = (o: Object3D) => o === body ? 80 : 0
        world.getVelocity = (o: Object3D, lin?: Vector3) => { if (o !== body) return false; lin?.copy(v); return true }
        world.applyImpulse = (o: Object3D, imp: any) => { if (o === body) v.addScaledVector(imp, 1 / 80) }
        const stepWorld = (dt: number) => {
            v.addScaledVector(world.gravity, dt)
            body!.position.addScaledVector(v, dt)
            body!.updateMatrixWorld(true)
        }
        return {world, v, stepWorld, setBody: (o: Object3D) => { body = o }}
    }

    test('floats at its rest height on the spring, walks at maxSpeed, jumps', () => {
        const {world, stepWorld, setBody} = dynamicWorld()
        const o = new Object3D()
        o.position.set(0, 0.5, 0)
        setBody(o)
        const c = characterComponent(o)
        c.mode = 'dynamic'
        const ch = tp.createCoreCharacter(world, c)
        expect(ch).toBeInstanceOf(tp.DynamicCharacter)
        for (let i = 0; i < 360; i++) { ch.step(1 / 120); stepWorld(1 / 120) }
        expect(c.grounded).toBe(true)
        expect(Math.abs(o.position.y)).toBeLessThan(0.03)
        c.move.set(0, 0, -1)
        for (let i = 0; i < 120; i++) { ch.step(1 / 120); stepWorld(1 / 120) }
        expect(c.velocity.z).toBeCloseTo(-c.maxSpeed, 1)
        c.move.set(0, 0, 0)
        c.jump = true
        ch.step(1 / 120); stepWorld(1 / 120)
        expect(c.grounded).toBe(false)
        let top = 0
        for (let i = 0; i < 90; i++) { ch.step(1 / 120); stepWorld(1 / 120); top = Math.max(top, o.position.y) }
        expect(top).toBeGreaterThan(1)
        for (let i = 0; i < 360; i++) { ch.step(1 / 120); stepWorld(1 / 120) }
        expect(c.grounded).toBe(true)
    })
})

describe('the core physics components', () => {
    test('are registered by default in the EntityComponentPlugin, with the array properties typed', () => {
        const ecp = new tp.EntityComponentPlugin()
        for (const t of [tp.PhysicsBodyComponent, tp.PhysicsColliderComponent, tp.PhysicsJointComponent, tp.CharacterControllerComponent])
            expect(ecp.hasComponentType(t.ComponentType)).toBe(true)
        expect(tp.getPhysicsPlugin({plugins: {a: {}, b: {isPhysicsPlugin: true, id: 2}}} as any)).toMatchObject({id: 2})
        expect(tp.getPhysicsPlugin(null)).toBeUndefined()
    })
})
