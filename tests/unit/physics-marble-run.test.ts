/**
 * The marble run example's machine (examples/physics-marble-run/track.ts) on every engine: the marbles go round (down
 * the ramps, through the counting gate, up the lift) and few leave the track. A regression test for the track's layout
 * (a turn too tight for a marble, a wheel or a pin that stops them, a door that throws them out).
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import * as CANNON from '@threepipe/cannon-es'
import {BoxGeometry, EventDispatcher, Mesh, MeshBasicMaterial, Object3D, Scene, SphereGeometry} from 'three'

let tp: typeof import('threepipe')
let rp: typeof import('../../plugins/rapier/src/plugin')
let cp: typeof import('../../plugins/cannon/src')
let track: typeof import('../../examples/physics-marble-run/track')
beforeAll(async() => {
    tp = await import('threepipe')
    rp = await import('../../plugins/rapier/src/plugin')
    cp = await import('../../plugins/cannon/src')
    track = await import('../../examples/physics-marble-run/track')
    await RAPIER.init()
}, 60_000)

function simulate(engine: 'rapier' | 'cannon', seconds: number, count: number) {
    const scene = new Scene() as Scene & {addObject: (o: Object3D) => Object3D}
    scene.addObject = (o: Object3D) => { scene.add(o); return o }
    const viewer = new EventDispatcher() as any
    Object.assign(viewer, {scene, plugins: {}, renderManager: {resetShadows: vi.fn()}, setDirty: vi.fn(), renderEnabled: true})
    viewer.getPlugin = (t: any) => viewer.plugins[typeof t === 'string' ? t : t.PluginType]
    viewer.object3dManager = Object.assign(new EventDispatcher(), {getObjects: () => []})
    const listeners: {order?: number, callback: (e: any) => void}[] = []
    viewer.on = (_t: string, l: any) => { listeners.push(l); return () => undefined }
    const frame = () => {
        for (const l of [...listeners].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) l.callback({deltaTime: 1000 / 60, timeline: {delta: 1 / 60}})
    }
    const ecp = new tp.EntityComponentPlugin(true)
    ecp.onAdded(viewer)
    viewer.plugins.EntityComponentPlugin = ecp
    const plugin: any = engine === 'rapier' ? new rp.RapierPhysicsPlugin(RAPIER) : new cp.CannonPhysicsPlugin(CANNON)
    viewer.plugins[plugin.constructor.PluginType] = plugin
    plugin.onAdded(viewer)
    const ground = new Mesh(new BoxGeometry(80, 1, 80))
    ground.position.y = -0.5
    scene.add(ground)
    ground.updateMatrixWorld()
    ecp.addComponent(ground as any, tp.PhysicsColliderComponent)
    const mat = new MeshBasicMaterial()
    const run = track.buildMarbleRun(ecp, o => { scene.add(o); return o as any }, {wood: mat, rail: mat, metal: mat, wheel: mat, glass: mat})
    const marbles: Object3D[] = []
    let laps = 0, strays = 0
    plugin.addEventListener('sensorEnter', (e: any) => {
        if (!marbles.includes(e.other)) return
        if (e.sensor === run.gate) laps++
        else if (e.sensor === run.floor) {
            strays++
            plugin.setPose(e.other, run.restart)
            plugin.setVelocity(e.other, {x: 0, y: 0, z: 0}, {x: 0, y: 0, z: 0})
        }
    })
    let t = 0
    for (let f = 0; f < seconds * 60; f++) {
        if (marbles.length < count && f % 18 === 0) {
            const m = new Mesh(new SphereGeometry(track.MARBLE_RADIUS, 12, 8))
            const s = run.spawn(marbles.length)
            m.position.set(s.x, s.y, s.z)
            scene.add(m)
            m.updateMatrixWorld()
            ecp.addComponent(m as any, {type: 'PhysicsColliderComponent', state: {density: 2500, restitution: 0.15, friction: 0.3}})
            ecp.addComponent(m as any, {type: 'PhysicsBodyComponent', state: {angularDamping: 0.3, canSleep: false}})
            marbles.push(m)
        }
        t += 1 / 60
        run.animate(t, 3)
        frame()
    }
    return {laps, strays}
}

describe('the marble run example\'s machine', () => {
    test.each(['rapier', 'cannon'] as const)('marbles go round on %s: laps through the gate, few strays', engine => {
        const {laps, strays} = simulate(engine, 40, 30)
        // measured: rapier 29 laps and 1 stray in 40 s, cannon-es 30 and 2 (21 and none on cannon-es 0.20, whose friction
        // capped at the step rate held the marbles back)
        expect(laps).toBeGreaterThan(8)
        expect(strays).toBeLessThan(6)
    }, 120_000)
})
