/**
 * @threepipe/cannon: what is particular to CannonPhysicsPlugin (the shared contract is in physics-engines.test.ts):
 * the shapes cannon-es lacks, breakable joints, the cannon-es version it needs, and
 * switching engines live with the same scene.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import * as CANNON from '@threepipe/cannon-es'
import {BoxGeometry, CapsuleGeometry, EventDispatcher, Mesh, Object3D, Scene, TorusKnotGeometry} from 'three'

let tp: typeof import('threepipe')
let rp: typeof import('../../plugins/rapier/src/plugin')
let cp: typeof import('../../plugins/cannon/src')
beforeAll(async() => {
    tp = await import('threepipe')
    rp = await import('../../plugins/rapier/src/plugin')
    cp = await import('../../plugins/cannon/src')
    await RAPIER.init()
}, 60_000)

interface Listener {order?: number, callback: (e: any) => void}

function setup() {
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
    const frames = (n: number) => { for (let i = 0; i < n; i++) frame() }
    const ecp = new tp.EntityComponentPlugin(true)
    ecp.onAdded(viewer)
    viewer.plugins[tp.EntityComponentPlugin.PluginType] = ecp
    const addPlugin = (p: any) => { viewer.plugins[p.constructor.PluginType] = p; p.onAdded(viewer); return p }
    const removePlugin = (p: any) => { p.onRemove(viewer); delete viewer.plugins[p.constructor.PluginType] }
    const add = <T extends Object3D>(o: T, parent: Object3D = scene): T => {
        parent.add(o)
        o.traverse(c => {
            objects.push(c)
            viewer.object3dManager.dispatchEvent({type: 'objectAdd', object: c})
        })
        return o
    }
    return {viewer, scene, ecp, frame, frames, add, addPlugin, removePlugin}
}

describe('CannonPhysicsPlugin', () => {
    test('a capsule (spheres and a cylinder) and a dynamic triangle mesh (its hull) land on a static triangle mesh (prisms)', () => {
        const ctx = setup()
        const plugin = ctx.addPlugin(new cp.CannonPhysicsPlugin(CANNON))
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        try {
            const floor = ctx.add(new Mesh(new BoxGeometry(20, 1, 20)))
            floor.position.y = -0.5
            floor.updateMatrixWorld(true)
            const fc = ctx.ecp.addComponent(floor as any, tp.PhysicsColliderComponent).component
            fc.shape = 'trimesh'
            const cap = ctx.add(new Mesh(new CapsuleGeometry(0.3, 1, 4, 12)))
            cap.position.set(-2, 2, 0)
            cap.rotation.z = Math.PI / 2
            cap.updateMatrixWorld(true)
            ctx.ecp.addComponent(cap as any, tp.PhysicsBodyComponent)
            const knot = ctx.add(new Mesh(new TorusKnotGeometry(0.5, 0.15, 48, 8)))
            knot.position.set(2, 3, 0)
            knot.updateMatrixWorld(true)
            const kc = ctx.ecp.addComponent(knot as any, tp.PhysicsColliderComponent).component
            kc.shape = 'trimesh'
            ctx.ecp.addComponent(knot as any, tp.PhysicsBodyComponent)
            // the static floor is 12 triangles: 12 prisms
            expect(plugin.shapesOf(fc).length).toBe(12)
            expect(plugin.shapesOf(kc).length).toBe(1)
            expect(warn.mock.calls.some((c: any[]) => String(c[0]).includes('convex hull'))).toBe(true)
            ctx.frames(240)
            expect(cap.position.y).toBeGreaterThan(0.25)
            expect(cap.position.y).toBeLessThan(0.4)
            expect(knot.position.y).toBeGreaterThan(0.3)
            expect(knot.position.y).toBeLessThan(1)
        } finally {
            warn.mockRestore()
        }
    })

    test('a cannon-es module older than 0.22 (or upstream cannon-es) is refused with the version it needs', () => {
        // upstream cannon-es 0.20 and the fork before 0.21.1 have no Body.alignCenterOfMass; 0.21.x has no WarmStartCache
        const old = {...CANNON, Body: class extends CANNON.Body {}} as any
        old.Body.prototype.alignCenterOfMass = undefined
        expect(() => new cp.CannonPhysicsPlugin(old)).toThrow(/needs @threepipe\/cannon-es 0\.22/)
        expect(() => new cp.CannonPhysicsPlugin({...CANNON, WarmStartCache: undefined} as any)).toThrow(/0\.22/)
        expect(new cp.CannonPhysicsPlugin(CANNON).world).toBeTruthy()
    })

    test('a joint with a break force breaks under load', () => {
        const ctx = setup()
        const plugin = ctx.addPlugin(new cp.CannonPhysicsPlugin(CANNON))
        const weight = ctx.add(new Mesh(new BoxGeometry(1, 1, 1)))
        weight.position.set(0, 5, 0)
        weight.updateMatrixWorld(true)
        ctx.ecp.addComponent(weight as any, {type: 'PhysicsBodyComponent', state: {mass: 50}})
        const j = ctx.ecp.addComponent(weight as any, tp.PhysicsJointComponent).component
        j.type = 'spherical'
        j.frameAPosition = [0, 0.5, 0]
        j.breakForce = 100 // 50 kg hangs with ~490 N
        ctx.frames(5)
        expect(j.broken).toBe(true)
        expect(plugin.constraintOf(j)).toBeNull()
        ctx.frames(60)
        expect(weight.position.y).toBeLessThan(4)
    })

    test('switching engines live: remove Rapier, add cannon; the same components, the poses from the start', () => {
        const ctx = setup()
        const rapier = ctx.addPlugin(new rp.RapierPhysicsPlugin(RAPIER))
        const ground = ctx.add(new Mesh(new BoxGeometry(20, 1, 20)))
        ground.position.y = -0.5
        ground.updateMatrixWorld(true)
        ctx.ecp.addComponent(ground as any, tp.PhysicsColliderComponent)
        const boxes = [0, 1, 2].map(i => {
            const m = ctx.add(new Mesh(new BoxGeometry(1, 1, 1)))
            m.position.set(0, 1 + i * 1.5, 0)
            m.updateMatrixWorld(true)
            ctx.ecp.addComponent(m as any, tp.PhysicsBodyComponent)
            return m
        })
        ctx.frames(30)
        expect(boxes[2].position.y).toBeLessThan(4)
        ctx.removePlugin(rapier)
        expect(boxes[2].position.y).toBe(4)
        const cannon = ctx.addPlugin(new cp.CannonPhysicsPlugin(CANNON))
        expect(tp.getPhysicsPlugin(ctx.viewer)).toBe(cannon)
        expect(cannon.bodyCount).toBe(4)
        ctx.frames(240)
        // stacked on cannon
        boxes.forEach((b, i) => expect(b.position.y).toBeCloseTo(0.5 + i, 1))
        // and back
        ctx.removePlugin(cannon)
        const again = ctx.addPlugin(new rp.RapierPhysicsPlugin(RAPIER))
        expect(again.bodyCount).toBe(3)
    })
})
