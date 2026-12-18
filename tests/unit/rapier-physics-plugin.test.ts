/**
 * @threepipe/rapier/plugin: RapierPhysicsPlugin with threepipe's core PhysicsBodyComponent and PhysicsColliderComponent
 * through the EntityComponentPlugin. Components are data: they register on start and unregister on stop (which restores
 * the poses); the plugin's one preFrame loop moves the objects and marks the viewer dirty once, only when something
 * moved. No WebGL: a small viewer with the parts the two plugins use.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import {BoxGeometry, EventDispatcher, Group, Mesh, Object3D, Scene, SphereGeometry} from 'three'

let tp: typeof import('threepipe')
let rp: typeof import('../../plugins/rapier/src/plugin')
// a cold import of the threepipe entry can take longer than the default 10 s hook timeout
beforeAll(async() => {
    tp = await import('threepipe')
    rp = await import('../../plugins/rapier/src/plugin')
    await RAPIER.init()
}, 60_000)

interface Listener {order?: number, callback: (e: any) => void}

/** The Rapier body / collider a core component got from the viewer's RapierPhysicsPlugin. */
const B = (c: any) => c.ctx.viewer.getPlugin('RapierPhysicsPlugin').bodyOf(c.object)
const C = (c: any) => c.ctx.viewer.getPlugin('RapierPhysicsPlugin').colliderOf(c)

/** A viewer with what EntityComponentPlugin and RapierPhysicsPlugin use. */
function setup(options: {running?: boolean} = {}) {
    const scene = new Scene() as Scene & {addObject: (o: Object3D) => Object3D}
    const objects: Object3D[] = []
    scene.addObject = (o: Object3D) => { scene.add(o); return o }
    const viewer = new EventDispatcher() as any
    viewer.scene = scene
    viewer.plugins = {} as Record<string, any>
    viewer.getPlugin = (t: any) => viewer.plugins[typeof t === 'string' ? t : t.PluginType]
    viewer.object3dManager = Object.assign(new EventDispatcher(), {getObjects: () => objects})
    viewer.renderManager = {resetShadows: vi.fn()}
    viewer.setDirty = vi.fn()
    viewer.renderEnabled = true
    const listeners: Record<string, Listener[]> = {}
    viewer.on = (type: string, l: Listener) => {
        (listeners[type] ??= []).push(l)
        return () => listeners[type].splice(listeners[type].indexOf(l), 1)
    }
    const frame = (deltaMs = 1000 / 60) => {
        for (const l of [...listeners.preFrame ?? []].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)))
            l.callback({type: 'preFrame', deltaTime: deltaMs, time: 0, timeline: {delta: deltaMs / 1000}})
    }
    const ecp = new tp.EntityComponentPlugin(options.running ?? false)
    ecp.onAdded(viewer)
    viewer.plugins[tp.EntityComponentPlugin.PluginType] = ecp
    const plugin = new rp.RapierPhysicsPlugin(RAPIER)
    plugin.onAdded(viewer)
    viewer.plugins[rp.RapierPhysicsPlugin.PluginType] = plugin
    /** Adds an object to the scene as threepipe does (object3dManager's objectAdd), with a counted setDirty. */
    const add = <T extends Object3D>(o: T, parent: Object3D = scene): T & {setDirty: ReturnType<typeof vi.fn>} => {
        parent.add(o)
        o.traverse(c => {
            (c as any).setDirty = vi.fn()
            objects.push(c)
            viewer.object3dManager.dispatchEvent({type: 'objectAdd', object: c})
        })
        return o as any
    }
    return {viewer, scene, ecp, plugin, frame, add}
}

/** A ground (a fixed collider component) and a few boxes and balls with body components. */
function pile(ctx: ReturnType<typeof setup>, n = 8) {
    const {ecp, add} = ctx
    const ground = add(new Mesh(new BoxGeometry(20, 1, 20)))
    ground.position.y = -0.5
    ecp.addComponent(ground as any, tp.PhysicsColliderComponent)
    const bodies: Mesh[] = []
    for (let i = 0; i < n; i++) {
        const m = add(new Mesh(i % 2 ? new SphereGeometry(0.4, 12, 8) : new BoxGeometry(0.8, 0.8, 0.8)))
        m.position.set((i % 4) * 1.5 - 2, 2 + Math.floor(i / 4) * 1.5, 0)
        m.rotation.set(0.1 * i, 0.2, 0)
        m.updateMatrix()
        const c = ecp.addComponent(m as any, tp.PhysicsBodyComponent).component
        if (i % 2) c.angularDamping = 1.5 // round bodies (Rapier has no rolling resistance)
        bodies.push(m)
    }
    return {ground, bodies}
}

describe('RapierPhysicsPlugin with components', () => {
    test('components register on start: bodies fall onto the fixed collider and come to rest; redraws stop when they sleep', () => {
        const ctx = setup()
        const {plugin, ecp, frame, viewer} = ctx
        const {bodies} = pile(ctx)
        const physics = plugin.physics!
        expect(physics.bindingCount).toBe(0) // not playing yet: the components are data
        frame()
        expect(bodies[0].position.y).toBe(2)
        ecp.start()
        expect(physics.bindingCount).toBe(bodies.length)
        expect(physics.dynamicCount()).toBe(bodies.length)
        for (const b of bodies) (b as any).setDirty.mockClear()
        viewer.setDirty.mockClear()
        viewer.renderManager.resetShadows.mockClear()
        let frames = 0, lastDirty = 0
        for (; frames < 60 * 20; frames++) {
            const before = viewer.setDirty.mock.calls.length
            frame()
            const after = viewer.setDirty.mock.calls.length
            // at most one setDirty and one shadow reset a frame
            expect(after - before).toBeLessThanOrEqual(1)
            if (after > before) lastDirty = frames
            if (physics.awakeCount() === 0 && frames - lastDirty > 5) break
        }
        expect(physics.awakeCount()).toBe(0)
        expect(viewer.renderManager.resetShadows.mock.calls.length).toBe(viewer.setDirty.mock.calls.length)
        // no per-object setDirty in the loop
        for (const b of bodies) expect((b as any).setDirty).not.toHaveBeenCalled()
        // at rest on the ground (box half height 0.4, ball radius 0.4)
        for (const b of bodies) {
            expect(b.position.y).toBeGreaterThan(0.3)
            expect(b.position.y).toBeLessThan(1.3)
        }
        // a resting scene: no more redraws
        const n = viewer.setDirty.mock.calls.length
        for (let i = 0; i < 120; i++) frame()
        expect(viewer.setDirty.mock.calls.length).toBe(n)
    })

    test('stop removes the bodies and restores the poses from before start; start again replays the same', () => {
        const ctx = setup()
        const {plugin, ecp, frame} = ctx
        const {bodies} = pile(ctx, 4)
        const start = bodies.map(b => ({p: b.position.clone(), q: b.quaternion.clone()}))
        ecp.start()
        for (let i = 0; i < 90; i++) frame()
        expect(bodies[0].position.y).toBeLessThan(1.5)
        const midway = bodies.map(b => b.position.clone())
        ecp.stop()
        expect(plugin.physics!.bindingCount).toBe(0)
        bodies.forEach((b, i) => {
            expect(b.position.equals(start[i].p)).toBe(true)
            expect(b.quaternion.equals(start[i].q)).toBe(true)
            expect(b.matrix.elements[13]).toBe(start[i].p.y)
            // once at stop, for the transform UI
            expect((b as any).setDirty).toHaveBeenCalledWith(expect.objectContaining({change: 'transform'}))
        })
        // the Rapier bodies go before the next step (newest first, see RapierPhysicsPlugin._flushRemovals)
        frame()
        expect(plugin.physics!.dynamicCount()).toBe(0)
        // frames while stopped move nothing
        for (let i = 0; i < 30; i++) frame()
        expect(bodies[0].position.equals(start[0].p)).toBe(true)
        ecp.start()
        for (let i = 0; i < 90; i++) frame()
        // the same steps from the same state (the removals hand Rapier's indices back in order): the same poses
        bodies.forEach((b, i) => expect(b.position.equals(midway[i])).toBe(true))
    })

    test('a play after a stop replays the same poses for the same frame times, whatever the frames while stopped (5 ms frames)', () => {
        // the fixed step is 1/120 s: a 5 ms frame steps only on some frames, by the time carried over. Carried over from
        // the last play and grown by the frames while stopped, the second play stepped on other frames than the first
        const ctx = setup()
        const {ecp, frame} = ctx
        const {bodies} = pile(ctx, 4)
        const play = () => {
            ecp.start()
            const poses: string[] = []
            for (let i = 0; i < 61; i++) { frame(5); poses.push(bodies.map(b => b.position.toArray().join(',')).join(';')) }
            ecp.stop()
            return poses
        }
        const first = play()
        // stopped for a few frames of another length (7 ms: not a whole number of steps)
        for (let i = 0; i < 3; i++) frame(7)
        const second = play()
        expect(second).toEqual(first)
    })

    test('userData.physicsMass is the mass default; physicsMass 0 makes a body fixed', () => {
        const ctx = setup({running: true})
        const {ecp, add, plugin} = ctx
        const a = add(new Mesh(new BoxGeometry(1, 1, 1)))
        a.userData.physicsMass = 5
        const ca = ecp.addComponent(a as any, tp.PhysicsBodyComponent).component
        expect(B(ca).mass()).toBeCloseTo(5, 4)
        const b = add(new Mesh(new BoxGeometry(1, 1, 1)))
        b.userData.physicsMass = 0
        const cb = ecp.addComponent(b as any, tp.PhysicsBodyComponent).component
        expect(B(cb).isFixed()).toBe(true)
        // an explicit mass wins, and a change rebuilds the body
        ca.mass = 12
        expect(B(ca).mass()).toBeCloseTo(12, 4)
        expect(plugin.physics!.bindingCount).toBe(2)
    })

    test('changing a playing body\'s mass or canSleep keeps it moving as it was (no stop, not put back to sleep)', () => {
        // the change rebuilt the body as at the start: its velocity gone, and a body placed asleep (startAsleep) asleep
        // again in mid-flight
        const ctx = setup()
        const {ecp, add, frame} = ctx
        const m = add(new Mesh(new BoxGeometry(1, 1, 1)))
        m.position.set(0, 20, 0)
        m.updateMatrix()
        const c = ecp.addComponent(m as any, tp.PhysicsBodyComponent).component
        c.startAsleep = true
        ecp.start()
        frame()
        expect(B(c).isSleeping()).toBe(true)
        // hit: moving sideways, awake
        B(c).setLinvel({x: 5, y: 0, z: 0}, true)
        B(c).setAngvel({x: 0, y: 2, z: 0}, true)
        frame()
        const v0 = B(c).linvel(), w0 = B(c).angvel(), x0 = B(c).translation().x
        c.mass = 12
        expect(B(c).mass()).toBeCloseTo(12, 4)
        expect(B(c).isSleeping()).toBe(false)
        expect(B(c).linvel().x).toBeCloseTo(v0.x, 4)
        expect(B(c).linvel().y).toBeCloseTo(v0.y, 4)
        expect(B(c).angvel().y).toBeCloseTo(w0.y, 4)
        expect(B(c).translation().x).toBeCloseTo(x0, 4)
        // a change that rebuilds the body (Rapier has no setter for canSleep) keeps it moving too
        c.canSleep = false
        expect(B(c).isSleeping()).toBe(false)
        expect(B(c).linvel().x).toBeCloseTo(v0.x, 4)
        expect(B(c).angvel().y).toBeCloseTo(w0.y, 4)
        expect(B(c).translation().x).toBeCloseTo(x0, 4)
        expect(B(c).mass()).toBeCloseTo(12, 4)
        frame()
        expect(B(c).translation().x).toBeGreaterThan(x0)
    })

    test('collider components below a body go on it, placed where their objects are', () => {
        const ctx = setup({running: true})
        const {ecp, add, frame, plugin} = ctx
        const group = add(new Group())
        group.position.set(0, 5, 0)
        group.updateMatrixWorld(true)
        const left = add(new Mesh(new BoxGeometry(1, 1, 1)), group)
        left.position.set(-2, 0, 0)
        const right = add(new Mesh(new SphereGeometry(0.5, 12, 8)), group)
        right.position.set(2, 0, 0)
        group.updateMatrixWorld(true)
        const cl = ecp.addComponent(left as any, tp.PhysicsColliderComponent).component
        const cr = ecp.addComponent(right as any, tp.PhysicsColliderComponent).component
        expect(C(cl)).toBeTruthy() // no body yet: a fixed collider
        expect(C(cl).parent()).toBeNull()
        const body = ecp.addComponent(group as any, tp.PhysicsBodyComponent).component
        expect(B(body).numColliders()).toBe(2)
        expect(C(cl).parent()).toBe(B(body))
        expect(C(cr).parent()).toBe(B(body))
        const t = C(cl).translation()
        expect([t.x, t.y, t.z].map(v => +v.toFixed(5))).toEqual([-2, 5, 0])
        expect(C(cr).shape.type).toBe(RAPIER.ShapeType.Ball)
        // the fixed colliders they were are gone (2 colliders in the world, both on the body)
        frame()
        expect(plugin.physics!.world.colliders.len()).toBe(2)
        // removing one collider component rebuilds the body's colliders
        ecp.removeComponent(right as any, cr.uuid)
        expect(B(body).numColliders()).toBe(1)
        // removing the body component while playing: the left collider becomes a fixed collider again
        ecp.removeComponent(group as any, body.uuid)
        frame()
        expect(C(cl)).toBeTruthy()
        expect(C(cl).parent()).toBeNull()
        expect(plugin.physics!.world.colliders.len()).toBe(1)
        expect(plugin.physics!.world.bodies.len()).toBe(0)
    })

    test('a body component added below a body takes its collider components off the body above', () => {
        const ctx = setup({running: true})
        const {ecp, add, frame, plugin} = ctx
        const group = add(new Group())
        const a = add(new Mesh(new BoxGeometry(1, 1, 1)), group)
        a.position.set(-2, 0, 0)
        const b = add(new Mesh(new BoxGeometry(1, 1, 1)), group)
        b.position.set(2, 3, 0)
        group.updateMatrixWorld(true)
        ecp.addComponent(a as any, tp.PhysicsColliderComponent)
        const cb = ecp.addComponent(b as any, tp.PhysicsColliderComponent).component
        const fixed = ecp.addComponent(group as any, tp.PhysicsBodyComponent).component
        fixed.type = 'static'
        expect(B(fixed).numColliders()).toBe(2)
        const own = ecp.addComponent(b as any, tp.PhysicsBodyComponent).component
        // b's collider is on its own body only: none left on the fixed body above
        expect(B(own).numColliders()).toBe(1)
        expect(C(cb).parent()).toBe(B(own))
        expect(B(fixed).numColliders()).toBe(1)
        frame()
        expect(plugin.physics!.world.colliders.len()).toBe(2)
        // b falls (nothing invisible holds it up)
        for (let i = 0; i < 30; i++) frame()
        expect(b.position.y).toBeLessThan(2.5)
    })

    test('a body whose only collider component goes to a nested body gets no fallback collider around it', () => {
        const ctx = setup({running: true})
        const {ecp, add, frame, plugin} = ctx
        const group = add(new Group())
        const b = add(new Mesh(new BoxGeometry(1, 1, 1)), group)
        b.position.set(0, 3, 0)
        group.updateMatrixWorld(true)
        ecp.addComponent(b as any, tp.PhysicsColliderComponent)
        const fixed = ecp.addComponent(group as any, tp.PhysicsBodyComponent).component
        fixed.type = 'static'
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        try {
            const own = ecp.addComponent(b as any, tp.PhysicsBodyComponent).component
            expect(B(own).numColliders()).toBe(1)
            // the group's own geometry is none: no box around the child's mesh on the fixed body
            expect(B(fixed).numColliders()).toBe(0)
            frame()
            expect(plugin.physics!.world.colliders.len()).toBe(1)
            for (let i = 0; i < 30; i++) frame()
            expect(b.position.y).toBeLessThan(2.5)
        } finally {
            warn.mockRestore()
        }
    })

    test('a body added below a body with a fallback collider takes its meshes; removed, they go back', () => {
        const ctx = setup({running: true})
        const {ecp, add, frame, plugin} = ctx
        const group = add(new Group())
        const child = add(new Mesh(new BoxGeometry(1, 1, 1)), group)
        child.position.set(0, 3, 0)
        group.updateMatrixWorld(true)
        // no collider components: the group's body gets a box around its meshes (the child's)
        const fixed = ecp.addComponent(group as any, tp.PhysicsBodyComponent).component
        fixed.type = 'static'
        expect(B(fixed).numColliders()).toBe(1)
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        try {
            const own = ecp.addComponent(child as any, tp.PhysicsBodyComponent).component
            expect(B(own).numColliders()).toBe(1)
            expect(B(fixed).numColliders()).toBe(0)
            frame()
            expect(plugin.physics!.world.colliders.len()).toBe(1)
            for (let i = 0; i < 30; i++) frame()
            expect(child.position.y).toBeLessThan(2.5)
            // the child's body removed while playing: its mesh is the group's again
            ecp.removeComponent(child as any, own.uuid)
            frame()
            expect(B(fixed).numColliders()).toBe(1)
            expect(plugin.physics!.world.colliders.len()).toBe(1)
        } finally {
            warn.mockRestore()
        }
    })

    test('a collider component made from a group\'s bounds leaves out nested bodies, on a body and as a fixed collider', () => {
        for (const withBody of [true, false]) {
            const ctx = setup({running: true})
            const {ecp, add, frame, plugin} = ctx
            const group = add(new Group())
            const child = add(new Mesh(new BoxGeometry(1, 1, 1)), group)
            child.position.set(0, 3, 0)
            group.updateMatrixWorld(true)
            // a collider component on the group (no geometry of its own): a box around its meshes, the child's
            const cg = ecp.addComponent(group as any, tp.PhysicsColliderComponent).component
            const fixed = withBody ? ecp.addComponent(group as any, tp.PhysicsBodyComponent).component : null
            if (fixed) fixed.type = 'static'
            expect(C(cg)).toBeTruthy()
            const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
            try {
                const own = ecp.addComponent(child as any, tp.PhysicsBodyComponent).component
                frame()
                // the group's box no longer covers the child: no collider left from the group's meshes
                expect(C(cg)).toBeNull()
                expect(plugin.physics!.world.colliders.len()).toBe(1)
                for (let i = 0; i < 30; i++) frame()
                expect(child.position.y).toBeLessThan(2.5)
                // the child's body removed: the group's box covers the child again
                ecp.removeComponent(child as any, own.uuid)
                frame()
                expect(C(cg)).toBeTruthy()
                expect(plugin.physics!.world.colliders.len()).toBe(1)
            } finally {
                warn.mockRestore()
            }
        }
    })

    test('a kinematic body component follows its object', () => {
        const ctx = setup({running: true})
        const {ecp, add, frame} = ctx
        const m = add(new Mesh(new BoxGeometry(2, 0.5, 2)))
        const c = ecp.addComponent(m as any, tp.PhysicsBodyComponent).component
        c.type = 'kinematic'
        expect(B(c).isKinematic()).toBe(true)
        m.position.set(1, 2, 3)
        frame()
        const t = B(c).translation()
        expect([t.x, t.y, t.z].map(v => +v.toFixed(5))).toEqual([1, 2, 3])
        expect(m.position.toArray()).toEqual([1, 2, 3])
    })

    test('a body bound through the code API runs in the same loop', () => {
        const ctx = setup()
        const {plugin, frame, viewer} = ctx
        const physics = plugin.physics!
        const o = new Object3D()
        const {body} = physics.addBall(0.5, {position: {x: 0, y: 3, z: 0}})
        plugin.bind(o, body)
        viewer.setDirty.mockClear()
        frame()
        expect(o.position.y).toBeLessThan(3)
        expect(viewer.setDirty).toHaveBeenCalledTimes(1)
    })

    test('the clock follows the converge-mode recording: no time while a frame converges, one video frame after', () => {
        const ctx = setup({running: true})
        const {plugin, frame, viewer, add, ecp} = ctx
        const m = add(new Mesh(new BoxGeometry(1, 1, 1)))
        m.position.y = 10
        ecp.addComponent(m as any, tp.PhysicsBodyComponent)
        frame()
        let delta = 0
        viewer.plugins.ProgressivePlugin = {postFrameConvergedRecordingDelta: () => delta}
        const steps = plugin.physics!.steps, y = m.position.y
        viewer.setDirty.mockClear()
        for (let i = 0; i < 10; i++) frame()
        expect(plugin.physics!.steps).toBe(steps)
        expect(m.position.y).toBe(y)
        expect(viewer.setDirty).not.toHaveBeenCalled()
        delta = 1 / 30
        frame(500) // a slow captured frame still advances one video frame
        expect(plugin.physics!.steps).toBe(steps + 4)
        delta = -1 // not recording: the frame time
        frame(1000 / 60)
        expect(plugin.physics!.steps).toBe(steps + 6)
    })

    test('settings serialize and apply to the world', () => {
        const ctx = setup()
        const {plugin} = ctx
        plugin.stepRate = 60
        plugin.gravity.set(0, -3, 0)
        plugin.running = false
        const json = plugin.toJSON()
        expect(json.stepRate).toBe(60)
        const other = setup().plugin
        other.fromJSON(JSON.parse(JSON.stringify(json)))
        expect(other.stepRate).toBe(60)
        expect(other.physics!.dt).toBeCloseTo(1 / 60)
        expect(other.physics!.world.gravity.y).toBeCloseTo(-3)
        expect(other.physics!.running).toBe(false)
    })

    test('the debug view adds threepipe line segments at the scene root, kept out of exports', () => {
        const ctx = setup({running: true})
        const {plugin, scene, frame} = ctx
        pile(ctx, 2)
        plugin.debug = true
        frame()
        const lines = scene.children.find(c => c.name === 'Physics debug') as any
        expect(lines).toBeTruthy()
        expect(lines.material).toBeInstanceOf(tp.UnlitLineMaterial)
        expect(lines.userData.excludeFromExport).toBe(true)
        expect(lines.geometry.getAttribute('position').count).toBeGreaterThan(0)
        plugin.debug = false
        expect(lines.visible).toBe(false)
    })

    test('startAsleep: a stack placed at rest stays still until hit; without it the stack is awake at the start', () => {
        const column = (asleep: boolean) => {
            const ctx = setup()
            const {ecp, add, plugin, frame} = ctx
            const ground = add(new Mesh(new BoxGeometry(20, 1, 20)))
            ground.position.y = -0.5
            ecp.addComponent(ground as any, tp.PhysicsColliderComponent)
            const boxes: Mesh[] = []
            const comps: InstanceType<typeof tp.PhysicsBodyComponent>[] = []
            for (let i = 0; i < 5; i++) {
                const m = add(new Mesh(new BoxGeometry(1, 1, 1)))
                m.position.set(0, 0.5 + i, 0)
                m.updateMatrix()
                const c = ecp.addComponent(m as any, tp.PhysicsBodyComponent).component
                c.startAsleep = asleep
                comps.push(c)
                boxes.push(m)
            }
            ecp.start()
            frame()
            const awakeAfterOne = plugin.physics!.awakeCount()
            for (let i = 0; i < 60; i++) frame()
            return {ctx, boxes, comps, awakeAfterOne}
        }
        const still = column(true)
        expect(still.awakeAfterOne).toBe(0)
        expect(still.ctx.plugin.physics!.awakeCount()).toBe(0)
        // the first contacts wake the stack during the first step (Rapier), so it moves one step (under 1 mm), then sleeps
        still.boxes.forEach((m, i) => expect(Math.abs(m.position.y - (0.5 + i))).toBeLessThan(1e-3))
        const ys = still.boxes.map(m => m.position.y)
        for (let i = 0; i < 60; i++) still.ctx.frame()
        still.boxes.forEach((m, i) => expect(m.position.y).toBe(ys[i]))
        // a hit wakes it
        B(still.comps[4]).applyImpulse({x: 20, y: 0, z: 0}, true)
        for (let i = 0; i < 30; i++) still.ctx.frame()
        expect(still.boxes[4].position.x).toBeGreaterThan(0.1)
        const awake = column(false)
        expect(awake.awakeAfterOne).toBe(5)
    })

    test('startAsleep as the initial state of a body added while the components run: placed asleep (set after the add, it waits for the next start)', () => {
        const ctx = setup()
        const {ecp, add, frame} = ctx
        ecp.start()
        const ground = add(new Mesh(new BoxGeometry(20, 1, 20)))
        ground.position.y = -0.5
        ecp.addComponent(ground as any, tp.PhysicsColliderComponent)
        const box = (x: number) => { const m = add(new Mesh(new BoxGeometry(1, 1, 1))); m.position.set(x, 0.5, 0); m.updateMatrix(); return m }
        const placed = ecp.addComponent<typeof tp.PhysicsBodyComponent>(box(0) as any, {type: tp.PhysicsBodyComponent.ComponentType, state: {startAsleep: true}}).component
        const late = ecp.addComponent(box(3) as any, tp.PhysicsBodyComponent).component
        late.startAsleep = true
        frame()
        expect(placed.startAsleep).toBe(true)
        expect(B(placed).isSleeping()).toBe(true)
        expect(B(late).isSleeping()).toBe(false)
    })

    test('removing the plugin removes the bodies and restores the poses; the components stay (data)', () => {
        const ctx = setup({running: true})
        const {plugin, frame, viewer} = ctx
        const {bodies} = pile(ctx, 2)
        const y0 = bodies[0].position.y
        for (let i = 0; i < 60; i++) frame()
        expect(bodies[0].position.y).not.toBe(y0)
        plugin.onRemove(viewer)
        expect(bodies[0].position.y).toBe(y0)
        expect(plugin.physics!.bindingCount).toBe(0)
        plugin.dispose()
        expect(plugin.physics).toBeNull()
    })
})
