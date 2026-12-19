/**
 * A viewer with what the EntityComponentPlugin and a physics plugin use (no WebGL), for the physics tests: frames, a
 * ground, boxes and balls with body components.
 */
import {vi} from 'vitest'
import {BoxGeometry, EventDispatcher, Mesh, Object3D, Scene, SphereGeometry} from 'three'

export interface PhysicsTestEngine {
    name: string
    create: () => any
    /** Steps the joints and stacks need on this engine (tolerances differ by solver). */
    tolerance: number
}

interface Listener {order?: number, callback: (e: any) => void}

/** @param tp - threepipe, imported by the test (in its beforeAll) */
export function setupPhysicsViewer(tp: typeof import('threepipe'), engine: PhysicsTestEngine, options: {running?: boolean} = {}) {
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
    const frames = (n: number, deltaMs?: number) => { for (let i = 0; i < n; i++) frame(deltaMs) }
    const ecp = new tp.EntityComponentPlugin(options.running ?? true)
    ecp.onAdded(viewer)
    viewer.plugins[tp.EntityComponentPlugin.PluginType] = ecp
    const addPlugin = (p: any) => {
        viewer.plugins[p.constructor.PluginType] = p
        p.onAdded(viewer)
        return p
    }
    const removePlugin = (p: any) => {
        p.onRemove(viewer)
        delete viewer.plugins[p.constructor.PluginType]
    }
    const plugin = addPlugin(engine.create())
    const add = <T extends Object3D>(o: T, parent: Object3D = scene): T => {
        parent.add(o)
        o.traverse(c => {
            objects.push(c)
            viewer.object3dManager.dispatchEvent({type: 'objectAdd', object: c})
        })
        return o
    }
    const ground = add(new Mesh(new BoxGeometry(40, 1, 40)))
    ground.name = 'ground'
    ground.position.y = -0.5
    ground.updateMatrixWorld(true)
    const groundCollider = ecp.addComponent(ground as any, tp.PhysicsColliderComponent).component
    const box = (size: number, x: number, y: number, z = 0, comp: Partial<InstanceType<typeof tp.PhysicsBodyComponent>> = {}) => {
        const m = add(new Mesh(new BoxGeometry(size, size, size)))
        m.position.set(x, y, z)
        m.updateMatrixWorld(true)
        // the state given before it starts (startAsleep and the initial velocity are read at the start)
        ecp.addComponent(m as any, {type: tp.PhysicsBodyComponent.ComponentType, state: {...comp}})
        return m
    }
    const ball = (radius: number, x: number, y: number, z = 0) => {
        const m = add(new Mesh(new SphereGeometry(radius, 16, 12)))
        m.position.set(x, y, z)
        m.updateMatrixWorld(true)
        ecp.addComponent(m as any, tp.PhysicsBodyComponent).component.angularDamping = 1.5
        return m
    }
    return {viewer, scene, ecp, plugin: plugin as import('threepipe').IPhysicsPlugin & any, frame, frames, add, box, ball, ground, groundCollider, addPlugin, removePlugin}
}
