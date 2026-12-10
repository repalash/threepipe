/**
 * @threepipe/vehicle-damage/plugin: VehicleDamagePlugin with VehicleDamageComponent on @threepipe/rapier's RapierPhysicsPlugin,
 * through threepipe's EntityComponentPlugin. A box car driven into a wall dents, and its mesh bends with the lattice;
 * the component is data (its body and mesh changes come at start and go at stop, which restores the object); a fresh
 * viewer replays the same. The fit: a car's shape (the wheels found, left out, and used for the axles), its bounds, or
 * the stand-in, the component's body on them, and a body provider over all of it; the frame and units. No WebGL: a small viewer with the parts the plugins use (as
 * rapier-physics-plugin.test.ts).
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import {BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, EventDispatcher, Group, Mesh, Object3D, Quaternion, Scene, Vector3} from 'three'

let tp: typeof import('threepipe')
let rp: typeof import('../../plugins/rapier/src/plugin')
let sd: typeof import('../../plugins/vehicle-damage/src/plugin')
// a cold import of the threepipe entry can take longer than the default 10 s hook timeout
beforeAll(async() => {
    tp = await import('threepipe')
    rp = await import('../../plugins/rapier/src/plugin')
    sd = await import('../../plugins/vehicle-damage/src/plugin')
    await RAPIER.init()
}, 60_000)

interface Listener {order?: number, callback: (e: any) => void}

/** A viewer with what EntityComponentPlugin, RapierPhysicsPlugin and VehicleDamagePlugin use. */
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
    // the asset manager's exporter (its exportFile events: the plugin shows exports the rest geometry)
    viewer.assetManager = {exporter: new tp.AssetExporter()}
    const listeners: Record<string, Listener[]> = {}
    viewer.on = (type: string, l: Listener) => {
        (listeners[type] ??= []).push(l)
        return () => listeners[type].splice(listeners[type].indexOf(l), 1)
    }
    const frame = (deltaMs = 1000 / 60) => {
        for (const l of [...listeners.preFrame ?? []].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)))
            l.callback({type: 'preFrame', deltaTime: deltaMs, time: 0, timeline: {delta: deltaMs / 1000}})
    }
    const ecp = new tp.EntityComponentPlugin(false)
    ecp.onAdded(viewer)
    viewer.plugins[tp.EntityComponentPlugin.PluginType] = ecp
    const physics = new rp.RapierPhysicsPlugin(RAPIER)
    physics.onAdded(viewer)
    viewer.plugins[rp.RapierPhysicsPlugin.PluginType] = physics
    const damage = new sd.VehicleDamagePlugin()
    damage.onAdded(viewer)
    viewer.plugins[sd.VehicleDamagePlugin.PluginType] = damage
    const add = <T extends Object3D>(o: T, parent: Object3D = scene): T => {
        parent.add(o)
        o.traverse(c => {
            (c as any).setDirty = vi.fn()
            objects.push(c)
            viewer.object3dManager.dispatchEvent({type: 'objectAdd', object: c})
        })
        return o
    }
    return {viewer, scene, ecp, physics, damage, frame, add, listeners}
}

/** A ground, a wall, and a box car (4.2 x 1.3 x 1.7 m, +z forward, its origin on the ground) facing it. */
function arena(ctx: ReturnType<typeof setup>) {
    const {ecp, add} = ctx
    const ground = add(new Mesh(new BoxGeometry(40, 1, 40)))
    ground.position.y = -0.5
    ecp.addComponent(ground as any, tp.PhysicsColliderComponent)
    const wall = add(new Mesh(new BoxGeometry(6, 2, 1)))
    wall.position.set(0, 1, 6.5)
    ecp.addComponent(wall as any, tp.PhysicsColliderComponent)
    const material = new tp.PhysicalMaterial()
    const car = add(new Mesh(new BoxGeometry(1.7, 1.3, 4.2, 8, 6, 20).translate(0, 0.65, 0), material))
    car.position.set(0, -0.29, 0)
    const comp = ecp.addComponent(car as any, sd.VehicleDamageComponent).component
    return {car, comp, material, ground, wall}
}

const maxDiff = (a: ArrayLike<number>, b: ArrayLike<number>) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m }

/** Plays: the car at 50 km/h into the wall for `frames` frames at 60 fps. */
function drive(ctx: ReturnType<typeof setup>, comp: InstanceType<typeof sd.VehicleDamageComponent>, frames = 180) {
    ctx.ecp.start()
    comp.damage!.body.setLinvel({x: 0, y: 0, z: 50 / 3.6}, true)
    for (let i = 0; i < frames; i++) ctx.frame()
}

describe('VehicleDamagePlugin with components', () => {
    test('an export of the playing car sees its rest geometry (the damage is the component\'s), and the dents show again after; the lattice deforms on meanwhile', () => {
        for (const threepipeObject of [false, true]) {
            const ctx = setup()
            const {car, comp} = arena(ctx)
            if (threepipeObject) tp.iObjectCommons.upgradeObject3D.call(car as any)
            const rest = Float32Array.from(car.geometry.getAttribute('position').array as Float32Array)
            const original = car.geometry
            drive(ctx, comp, 30)
            const dented = car.geometry
            expect(dented).not.toBe(original)
            const exporter = ctx.viewer.assetManager.exporter as InstanceType<typeof tp.AssetExporter>
            // as AssetExporter._exportFile: processing, then the writer between 'exporting' and 'done'
            let seen: BufferGeometry | null = null
            const onExporting = (e: any) => { if (e.state === 'exporting') seen = car.geometry as BufferGeometry }
            exporter.addEventListener('exportFile', onExporting)
            exporter.dispatchEvent({type: 'exportFile', obj: ctx.scene as any, state: 'processing', exportOptions: {}})
            exporter.dispatchEvent({type: 'exportFile', obj: ctx.scene as any, state: 'exporting', exportOptions: {}})
            expect(seen).toBe(original)
            expect(maxDiff(seen!.getAttribute('position').array, rest)).toBe(0)
            // frames during the (async) export: the car crushes on in its own geometry, the rest one untouched
            const before = Float32Array.from(dented.getAttribute('position').array as Float32Array)
            for (let i = 0; i < 30; i++) ctx.frame()
            expect(maxDiff(original.getAttribute('position').array, rest)).toBe(0)
            expect(maxDiff(dented.getAttribute('position').array, before)).toBeGreaterThan(0)
            exporter.dispatchEvent({type: 'exportFile', obj: ctx.scene as any, state: 'done', exportOptions: {}})
            expect(car.geometry).toBe(dented)
            // stopped while an export runs: the rest geometry back, the export's view over
            exporter.dispatchEvent({type: 'exportFile', obj: car as any, state: 'processing', exportOptions: {}})
            ctx.ecp.stop()
            expect(car.geometry).toBe(original)
            exporter.dispatchEvent({type: 'exportFile', obj: car as any, state: 'done', exportOptions: {}})
            expect(car.geometry).toBe(original)
            exporter.removeEventListener('exportFile', onExporting)
        }
    })

    test('a box car into a wall: the lattice dents, the mesh bends with it, the paint goes on its material', () => {
        const ctx = setup()
        const {car, comp, material} = arena(ctx)
        const rest = Float32Array.from(car.geometry.getAttribute('position').array as Float32Array)
        const original = car.geometry
        // data until played
        ctx.frame()
        expect(comp.damage).toBe(null)
        expect(ctx.damage.count).toBe(0)
        ctx.viewer.setDirty.mockClear()
        drive(ctx, comp)
        expect(ctx.damage.count).toBe(1)
        expect(ctx.damage.damageOf(car)).toBe(comp.damage)
        const r = comp.damage!.readouts()
        expect(r.frontCrush).toBeGreaterThan(0.05)
        expect(r.rearCrush).toBeLessThan(0.02)
        // a clone of the geometry, bent: the nose moved back, the tail stayed
        expect(car.geometry).not.toBe(original)
        const pos = car.geometry.getAttribute('position').array as Float32Array
        let nose = 0, tail = 0
        for (let i = 0; i < pos.length; i += 3) {
            if (rest[i + 2] > 2) nose = Math.max(nose, rest[i + 2] - pos[i + 2])
            if (rest[i + 2] < -2) tail = Math.max(tail, Math.abs(rest[i + 2] - pos[i + 2]))
        }
        expect(nose).toBeGreaterThan(0.05)
        expect(tail).toBeLessThan(0.02)
        expect(maxDiff(original.getAttribute('position').array, rest)).toBe(0)
        expect(material.materialExtensions).toContain(sd.vehicleDamagePaintExtension)
        expect(car.geometry.getAttribute('damage')).toBeTruthy()
        // redraws and shadow resets once a frame at most, together
        expect(ctx.viewer.setDirty).toHaveBeenCalled()
        expect(ctx.viewer.renderManager.resetShadows).toHaveBeenCalled()
        // the car stopped at the wall (its face at z = 6): the nose short of it
        expect(car.position.z + 2.1 - nose).toBeLessThan(6.05)
    })

    test('the car is in the physics contract: body methods, queries and events name it, across hull rebuilds; released on stop', () => {
        const ctx = setup()
        const {car, comp, ground, wall} = arena(ctx)
        comp.contactEvents = true
        const physics = ctx.physics
        const touches: string[] = []
        const name = (o: unknown) => o === car ? 'car' : o === ground ? 'ground' : o === wall ? 'wall' : '?'
        for (const t of ['touchBegin', 'touchEnd']) physics.addEventListener(t, (e: any) => touches.push(t + ':' + [name(e.objectA), name(e.objectB)].sort().join('+')))
        ctx.ecp.start()
        expect(physics.hasBody(car)).toBe(true)
        expect(physics.bodyOf(car)).toBe(comp.damage!.body)
        expect(physics.getMass(car)).toBeCloseTo(comp.mass, 0)
        const down = {x: 0, y: -1, z: 0}
        expect(physics.raycast({x: 0, y: 5, z: 0}, down, 10)?.object).toBe(car)
        // driven through the contract
        physics.setVelocity(car, {x: 0, y: 0, z: 50 / 3.6})
        const v = new Vector3()
        ctx.frame()
        expect(physics.getVelocity(car, v)).toBe(true)
        expect(v.z).toBeGreaterThan(10)
        for (let i = 0; i < 180; i++) ctx.frame()
        // it rested on the ground the whole way (the hull rebuilt after the crush and when the lattice slept: no end and
        // begin with the ground), and touched the wall
        expect(comp.damage!.readouts().frontCrush).toBeGreaterThan(0.05)
        expect(touches.filter(t => t.endsWith('car+ground'))).toEqual(['touchBegin:car+ground'])
        expect(touches).toContain('touchBegin:car+wall')
        const impulse = comp.damage!.body.linvel().x
        physics.applyImpulse(car, {x: 1200, y: 0, z: 0})
        expect(comp.damage!.body.linvel().x).toBeCloseTo(impulse + 1, 1)
        // stopped: the body is given back (and removed before the next step); the car is no body of the plugin's
        ctx.ecp.stop()
        expect(physics.hasBody(car)).toBe(false)
        expect(touches.filter(t => t.startsWith('touchEnd') && t.includes('car'))).toContain('touchEnd:car+ground')
    })

    test('a crush (the engine\'s contact off) still touches the wall in the physics events: begun with a hit at the crush\'s start, no end while it lasts', () => {
        const ctx = setup()
        const {car, comp, ground, wall} = arena(ctx)
        comp.contactEvents = true
        comp.hitEvents = true
        const physics = ctx.physics
        const name = (o: unknown) => o === car ? 'car' : o === ground ? 'ground' : o === wall ? 'wall' : '?'
        // each event with the frame it came in
        const log: string[] = []
        const clock = {frame: 0}
        for (const t of ['touchBegin', 'touchEnd', 'hit']) physics.addEventListener(t as any, (e: any) => { if (name(e.objectA) === 'wall' || name(e.objectB) === 'wall') log.push(clock.frame + ' ' + t) })
        for (const t of ['crushStart', 'crushEnd'] as const) ctx.damage.addEventListener(t, () => log.push(clock.frame + ' ' + t))
        ctx.ecp.start()
        comp.damage!.body.setLinvel({x: 0, y: 0, z: 50 / 3.6}, true)
        for (clock.frame = 1; clock.frame <= 240; clock.frame++) ctx.frame()
        const at = (t: string) => log.filter(l => l.endsWith(' ' + t)).map(l => +l.split(' ')[0])
        const [start] = at('crushStart'), [end] = at('crushEnd')
        expect(start).toBeGreaterThan(0)
        expect(end).toBeGreaterThan(start)
        // the touch begins with the crush (the frame after its start: the hold is reported before the next step), with
        // its hit (the closing speed about the car's), and goes on through it
        expect(at('touchBegin')[0]).toBeLessThanOrEqual(start + 1)
        expect(at('hit')[0]).toBeLessThanOrEqual(start + 1)
        expect(at('touchEnd').filter(f => f <= end)).toEqual([])
        expect(comp.damage!.readouts().frontCrush).toBeGreaterThan(0.05)
        // stopped: the touch ends (the crush's pair released with it)
        ctx.ecp.stop()
        expect(at('touchEnd').length).toBeGreaterThan(0)
        expect(at('touchBegin').length).toBe(at('touchEnd').length)
    })

    test('savedDamage ignored at the start (saveDamage off), saveDamage turned on in play: the undamaged car is saved over it', () => {
        const ctx = setup()
        const {comp} = arena(ctx)
        comp.saveDamage = true
        drive(ctx, comp, 240)
        const dented = comp.savedDamage
        expect(dented.length).toBeGreaterThan(0)
        ctx.ecp.stop()
        // the next play without it: undamaged, savedDamage still the old dent
        comp.saveDamage = false
        ctx.ecp.start()
        expect(comp.damage!.readouts().dent).toBe(0)
        // turned on with no new hit: the undamaged car is what the next play gets
        comp.saveDamage = true
        for (let i = 0; i < 120; i++) ctx.frame()
        expect(comp.savedDamage).not.toBe(dented)
        ctx.ecp.stop()
        ctx.ecp.start()
        expect(comp.damage!.readouts().dent).toBe(0)
    })

    test('saveDamage and a setting that changes the lattice: the old damage is not kept in savedDamage (it would come back with the old setting)', () => {
        const ctx = setup()
        const {comp} = arena(ctx)
        comp.saveDamage = true
        drive(ctx, comp, 240)
        expect(comp.damage!.damage.asleep).toBe(true)
        const dented = comp.savedDamage
        expect(dented.length).toBeGreaterThan(0)
        // the stand-in at its own size: another lattice, the damage dropped
        comp.fit = 'none'
        expect(comp.damage!.readouts().dent).toBe(0)
        for (let i = 0; i < 240; i++) ctx.frame()
        expect(comp.savedDamage).not.toBe(dented)
        // the fit back, played again: not the damage dropped above
        ctx.ecp.stop()
        comp.fit = 'shape'
        ctx.ecp.start()
        expect(comp.damage!.readouts().dent).toBe(0)
    })

    test('saveDamage: the settled damage is kept with the component and the next play (or a loaded scene) starts from it', () => {
        const ctx = setup()
        const {car, comp} = arena(ctx)
        comp.saveDamage = true
        drive(ctx, comp, 240)
        expect(comp.damage!.damage.asleep).toBe(true)
        const dent = comp.damage!.readouts().dent
        expect(dent).toBeGreaterThan(0.05)
        expect(comp.savedDamage.length).toBeGreaterThan(0)
        const positions = Array.from(comp.damage!.damage.positions)
        // played again: dented from the start
        ctx.ecp.stop()
        ctx.ecp.start()
        expect(comp.damage!.readouts().dent).toBe(dent)
        expect(Array.from(comp.damage!.damage.positions)).toEqual(positions)
        // the component's saved state on a new car in a new viewer (a loaded scene)
        // what the scene saves for it: its state (the entity component plugin writes stateRef)
        const json = {state: JSON.parse(JSON.stringify(comp.stateRef))}
        expect(json.state.savedDamage).toBe(comp.savedDamage)
        const ctx2 = setup()
        const {car: car2, comp: made} = arena(ctx2)
        ctx2.ecp.removeComponent(car2 as any, made.uuid)
        const loaded = ctx2.ecp.addComponent(car2 as any, {type: sd.VehicleDamageComponent.ComponentType, state: json.state}).component as InstanceType<typeof sd.VehicleDamageComponent>
        ctx2.ecp.start()
        expect(loaded.damage!.readouts().dent).toBe(dent)
        // repaired: nothing kept
        loaded.repair()
        expect(loaded.savedDamage).toBe('')
        // off: every play starts undamaged
        comp.saveDamage = false
        ctx.ecp.stop()
        ctx.ecp.start()
        expect(comp.damage!.readouts().dent).toBe(0)
        expect(car).toBeTruthy()
    })

    test('the plugin sends each car\'s damage events with its object and component, across rebuilds and repairs', () => {
        const ctx = setup()
        const {car, comp} = arena(ctx)
        const log: string[] = []
        for (const t of ['impact', 'crushStart', 'crushEnd', 'settled', 'repaired'] as const) {
            ctx.damage.addEventListener(t, (e: any) => {
                expect(e.object).toBe(car)
                expect(e.component).toBe(comp)
                if (t === 'repaired' || log.at(-1) !== t) log.push(t)
            })
        }
        drive(ctx, comp, 240)
        // (a car may land with a light impact first)
        const start = log.indexOf('crushStart')
        expect(start).toBeGreaterThanOrEqual(0)
        expect(log.indexOf('impact', start)).toBeGreaterThan(start)
        expect(log.indexOf('crushEnd', start)).toBeGreaterThan(start)
        expect(log.at(-1)).toBe('settled')
        // a settings rebuild makes a new damage body: the plugin's listeners still hear it
        log.length = 0
        comp.mass = 1000
        // rebuilt with its damage restored: not a repair
        expect(log).toEqual([])
        comp.repair()
        expect(log).toEqual(['repaired'])
    })

    test('a model in centimetres: the lattice is scaled with it (the node count of a model twice the stand-in), with a warning', () => {
        const nodes = (scale: number) => {
            const ctx = setup()
            const car = ctx.add(new Mesh(new BoxGeometry(1.7 * scale, 1.3 * scale, 4.2 * scale, 4, 4, 8).translate(0, 0.65 * scale, 0), new tp.PhysicalMaterial()))
            const comp = ctx.ecp.addComponent(car as any, sd.VehicleDamageComponent).component
            ctx.ecp.start()
            const n = comp.damage!.lattice.numNodes
            ctx.ecp.stop()
            return n
        }
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        try {
            const metres = nodes(1), twice = nodes(2)
            expect(twice).toBeGreaterThan(metres)
            expect(warn).not.toHaveBeenCalled()
            const t0 = performance.now()
            const cm = nodes(100)
            expect(performance.now() - t0).toBeLessThan(5000)
            expect(cm).toBe(twice)
            expect(warn).toHaveBeenCalledTimes(1)
            expect(String(warn.mock.calls[0][0])).toContain('metres')
        } finally {
            warn.mockRestore()
        }
    })

    test('meshes sharing a material all get the paint; it stays while one of them plays, and a user\'s own stays', () => {
        const ctx = setup()
        const {ecp, add} = ctx
        const shared = new tp.PhysicalMaterial(), own = new tp.PhysicalMaterial()
        own.registerMaterialExtensions([sd.vehicleDamagePaintExtension])
        const car = (x: number, material: InstanceType<typeof tp.PhysicalMaterial>) => {
            const m = add(new Mesh(new BoxGeometry(1.7, 1.3, 4.2, 4, 4, 8).translate(0, 0.65, 0), material))
            m.position.set(x, -0.29, 0)
            return {m, comp: ecp.addComponent(m as any, sd.VehicleDamageComponent).component}
        }
        const a = car(-3, shared), b = car(3, shared), c = car(9, own)
        ecp.start()
        for (const x of [a, b, c]) {
            expect(x.m.geometry.getAttribute('damage')).toBeTruthy()
            expect(x.m.geometry.getAttribute('restPosition')).toBeTruthy()
        }
        expect(shared.materialExtensions!.filter(e => e === sd.vehicleDamagePaintExtension).length).toBe(1)
        ecp.removeComponent(a.m as any, a.comp.uuid)
        expect(shared.materialExtensions).toContain(sd.vehicleDamagePaintExtension)
        ecp.stop()
        expect(shared.materialExtensions).not.toContain(sd.vehicleDamagePaintExtension)
        // added by the user, not the plugin: kept
        expect(own.materialExtensions).toContain(sd.vehicleDamagePaintExtension)
    })

    test('a car under a moved parent whose matrices are stale: the body starts at the car\'s world pose', () => {
        const ctx = setup()
        const {ecp, add} = ctx
        const parent = add(new Object3D())
        const car = add(new Mesh(new BoxGeometry(1.7, 1.3, 4.2, 4, 4, 8).translate(0, 0.65, 0), new tp.PhysicalMaterial()), parent)
        // moved after the matrices were last computed (add() does not update them): stale until something does
        parent.position.set(5, 2, -3)
        parent.rotation.set(0, Math.PI / 2, 0)
        parent.scale.setScalar(2)
        car.position.set(1, 0, 0)
        // where the car is meant to be, from copies (the real matrices stay stale until the start)
        const p2 = new Object3D(), c2 = new Object3D()
        p2.position.copy(parent.position); p2.quaternion.copy(parent.quaternion); p2.scale.copy(parent.scale)
        c2.position.copy(car.position); p2.add(c2); p2.updateMatrixWorld(true)
        const expected = new tp.Vector3().setFromMatrixPosition(c2.matrixWorld) // (5, 2, -5)
        const comp = ecp.addComponent(car as any, sd.VehicleDamageComponent).component
        ecp.start()
        const t = comp.damage!.body.translation()
        expect(Math.hypot(t.x - expected.x, t.y - expected.y, t.z - expected.z)).toBeLessThan(1e-4)
        // fitted to the world size (scale 2): the lattice spans the car's 8.4 m, not 4.2
        let zMin = Infinity, zMax = -Infinity
        const rest = comp.damage!.lattice.restPos
        for (let i = 2; i < rest.length; i += 3) { zMin = Math.min(zMin, rest[i]); zMax = Math.max(zMax, rest[i]) }
        expect(zMax - zMin).toBeGreaterThan(7)
    })

    test('determinism: the same play in a fresh viewer gives the same dent and pose, bit for bit', () => {
        const run = () => {
            const ctx = setup()
            const {car, comp} = arena(ctx)
            drive(ctx, comp, 120)
            return {pose: car.position.toArray(), positions: Float32Array.from(car.geometry.getAttribute('position').array as Float32Array)}
        }
        const a = run(), b = run()
        expect(b.pose).toEqual(a.pose)
        expect(maxDiff(b.positions, a.positions)).toBe(0)
    })

    test('stop restores the object (pose, geometry, material, visibility); the body goes before the next step; it plays again', () => {
        const ctx = setup()
        const {car, comp, material} = arena(ctx)
        const original = car.geometry
        const start = car.position.clone()
        drive(ctx, comp, 120)
        const body = comp.damage!.body
        const mask = car.layers.mask
        ctx.damage.xray = 'xray'
        ctx.frame()
        // the car's mesh hidden by its layers, not `visible`: the x-ray is under it and stays drawn
        expect(car.visible).toBe(true)
        expect(car.layers.mask).toBe(0)
        const xrayRoot = car.children.find(o => o.name === 'Vehicle damage x-ray')!
        const springs = xrayRoot.children.find(o => o.name === 'Damage x-ray: springs')!
        expect(springs.visible).toBe(true)
        let shown = true
        for (let o: Object3D | null = springs; o; o = o.parent) shown &&= o.visible
        expect(shown).toBe(true)
        ctx.ecp.stop()
        expect(comp.damage).toBe(null)
        expect(car.geometry).toBe(original)
        expect(car.visible).toBe(true)
        expect(car.layers.mask).toBe(mask)
        expect(car.position.equals(start)).toBe(true)
        expect(material.materialExtensions).not.toContain(sd.vehicleDamagePaintExtension)
        expect(car.children.length).toBe(0)
        // removed before the next creation or step
        expect(body.isValid()).toBe(true)
        ctx.frame()
        expect(body.isValid()).toBe(false)
        ctx.damage.xray = 'off'
        drive(ctx, comp, 120)
        // dented again from undamaged. Close to the first play, not bit for bit: Rapier's world keeps state from its
        // history that removing and recreating does not reset (a body with several colliders, see @threepipe/rapier's
        // README); a fresh viewer replays exactly (the test above)
        expect(comp.damage!.readouts().frontCrush).toBeGreaterThan(0.05)
        expect(car.geometry).not.toBe(original)
    })

    test('a car stopped while the damage plugin is disabled: its body still goes before the next step (no invisible obstacle)', () => {
        const ctx = setup()
        const {comp} = arena(ctx)
        drive(ctx, comp, 60)
        const body = comp.damage!.body
        ctx.damage.enabled = false
        ctx.ecp.stop()
        expect(body.isValid()).toBe(true)
        // the physics plugin goes on stepping: the queued removal happens before its next step all the same
        ctx.frame()
        expect(body.isValid()).toBe(false)
        ctx.damage.enabled = true
    })

    test('turning the x-ray off on a settled car brings its shadow back (the shadow maps are reset)', () => {
        const ctx = setup()
        const {car, comp} = arena(ctx)
        drive(ctx, comp, 600)
        expect(comp.damage!.damage.asleep).toBe(true)
        ctx.damage.xray = 'xray'
        ctx.frame()
        expect(car.layers.mask).toBe(0)
        const reset = ctx.viewer.renderManager.resetShadows as ReturnType<typeof vi.fn>
        reset.mockClear()
        // the lattice asleep and unchanged: only the visibility change can ask for new shadow maps
        ctx.damage.xray = 'off'
        ctx.frame()
        expect(car.layers.mask).not.toBe(0)
        expect(reset).toHaveBeenCalled()
        // and stop, after the x-ray hid the body, gives its meshes back their shadow too
        ctx.damage.xray = 'xray'
        ctx.frame()
        reset.mockClear()
        ctx.ecp.stop()
        expect(reset).toHaveBeenCalled()
    })

    test('a state change rebuilds the damage body, keeping the damage; repair resets it', () => {
        const ctx = setup()
        const {car, comp} = arena(ctx)
        const start = car.position.clone()
        drive(ctx, comp, 120)
        expect(comp.damage!.readouts().dent).toBeGreaterThan(0.05)
        // backed off the wall: the dented nose rests against it, and an undamaged hull rebuilt there would start inside it
        for (let i = 0; i < 40; i++) { comp.damage!.body.setLinvel({x: 0, y: 0, z: -3}, true); ctx.frame() }
        const before = comp.damage!
        // rebuilt where the car is (not put back to its pose from before the play), with its velocity
        const at = car.position.clone()
        before.body.setLinvel({x: 0.5, y: 0, z: 0}, true)
        comp.mass = 900
        expect(comp.damage).not.toBe(before)
        expect(car.position.distanceTo(at)).toBeLessThan(1e-4)
        const b = comp.damage!.body.translation()
        expect(Math.hypot(b.x - at.x, b.y - at.y, b.z - at.z)).toBeLessThan(1e-4)
        expect(comp.damage!.body.linvel().x).toBeCloseTo(0.5, 5)
        // the dent kept (the same lattice: a mass change), in the lattice and the hull
        expect(comp.damage!.readouts().dent).toBeCloseTo(before.readouts().dent, 9)
        expect(Array.from(comp.damage!.damage.positions)).toEqual(Array.from(before.damage.positions))
        expect(comp.damage!.colliders.reduce((m, c) => m + c.mass(), 0)).toBeCloseTo(900, 3)
        comp.repair()
        expect(comp.damage!.readouts().dent).toBe(0)
        comp.damage!.body.setLinvel({x: 0, y: 0, z: 50 / 3.6}, true)
        for (let i = 0; i < 120; i++) ctx.frame()
        expect(comp.damage!.readouts().dent).toBeGreaterThan(0.05)
        comp.repair()
        expect(comp.damage!.readouts().dent).toBe(0)
        // the stop still restores the pose from before the play
        ctx.ecp.stop()
        expect(car.position.equals(start)).toBe(true)
    })

    test('onRemove stops the components and takes the listeners off', () => {
        const ctx = setup()
        const {car, comp} = arena(ctx)
        const original = car.geometry
        drive(ctx, comp, 30)
        const listeners = ctx.listeners.preFrame.length
        ctx.damage.onRemove(ctx.viewer)
        expect(car.geometry).toBe(original)
        expect(ctx.listeners.preFrame.length).toBe(listeners - 2)
        expect(ctx.physics.physics!.dynamicCount()).toBe(0)
    })

    test('the lattice takes LATTICE_MASS_SHARE of the component mass: twice the mass crushes deeper, as twice the energy can', () => {
        const run = (mass: number) => {
            const ctx = setup()
            const {comp} = arena(ctx)
            comp.mass = mass
            drive(ctx, comp, 120)
            let m = 0
            for (const v of comp.damage!.lattice.nodeMass) m += v
            return {lattice: m, body: comp.damage!.body.mass(), front: comp.damage!.readouts().frontCrush}
        }
        const light = run(1200), heavy = run(2400)
        expect(light.lattice).toBeCloseTo(800, 3)
        expect(heavy.lattice).toBeCloseTo(1600, 3)
        expect(heavy.body).toBeCloseTo(2 * light.body, 1)
        expect(light.front).toBeGreaterThan(0.05)
        // the same structure at the same speed: twice the energy, so a crush between sqrt 2 (a spring) and 2 (a constant
        // crush force) times deeper. Measured: 1.51 here, 1.73 with the shape fit; with the lattice at 800 kg whatever
        // the body's mass, 1.76 and 2.02
        expect(heavy.front / light.front).toBeGreaterThan(Math.SQRT2 * 0.95)
        expect(heavy.front / light.front).toBeLessThan(1.9)
    })

    test('the impacts log keeps the last FED_LOG entries', () => {
        const ctx = setup()
        const {comp} = arena(ctx)
        ctx.ecp.start()
        const Body = comp.damage!.constructor as typeof comp.damage & {FED_LOG: number}
        const keep = Body.FED_LOG
        Body.FED_LOG = 3
        try {
            comp.damage!.body.setLinvel({x: 0, y: 0, z: 50 / 3.6}, true)
            for (let i = 0; i < 180; i++) ctx.frame()
            const fed = comp.damage!.fed
            expect(fed.length).toBe(3)
            expect(fed[0].step).toBeLessThanOrEqual(fed[1].step)
            expect(fed[1].step).toBeLessThanOrEqual(fed[2].step)
        } finally {
            Body.FED_LOG = keep
        }
    })

    // ---------- on a PhysicsBodyComponent's body (the RapierPhysicsPlugin's collider provider) ----------

    /**
     * The arena's car with a PhysicsBodyComponent too, the two components added (so started) in `order`. Records, for
     * each setColliderProvider call, whether the body component had a body then (which component started first).
     */
    function bodyArena(ctx: ReturnType<typeof setup>, order: 'body first' | 'damage first' = 'body first', body: Record<string, unknown> = {}, damage: Record<string, unknown> = {}) {
        const {ecp, add} = ctx
        const ground = add(new Mesh(new BoxGeometry(40, 1, 40)))
        ground.position.y = -0.5
        ecp.addComponent(ground as any, tp.PhysicsColliderComponent)
        const wall = add(new Mesh(new BoxGeometry(6, 2, 1)))
        wall.position.set(0, 1, 6.5)
        ecp.addComponent(wall as any, tp.PhysicsColliderComponent)
        const car = add(new Mesh(new BoxGeometry(1.7, 1.3, 4.2, 8, 6, 20).translate(0, 0.65, 0), new tp.PhysicalMaterial()))
        car.position.set(0, -0.29, 0)
        let bc: InstanceType<typeof tp.PhysicsBodyComponent> | null = null
        let comp: InstanceType<typeof sd.VehicleDamageComponent> | null = null
        const addBody = () => { bc = ecp.addComponent(car as any, {type: tp.PhysicsBodyComponent.ComponentType, state: body}).component as any }
        const addDamage = () => { comp = ecp.addComponent(car as any, {type: sd.VehicleDamageComponent.ComponentType, state: damage}).component as any }
        if (order === 'body first') { addBody(); addDamage() } else { addDamage(); addBody() }
        const providerCalls: {set: boolean, hadBody: boolean}[] = []
        const set = ctx.physics.setColliderProvider.bind(ctx.physics)
        vi.spyOn(ctx.physics, 'setColliderProvider').mockImplementation((o: any, provider: any, options?: any) => {
            if (o === car) providerCalls.push({set: !!provider, hadBody: !!ctx.physics.bodyOf(car)})
            return set(o, provider, options)
        })
        return {car, comp: comp!, bc: bc!, ground, wall, providerCalls}
    }

    /** The colliders on a Rapier body. */
    const collidersOf = (body: RAPIER.RigidBody) => Array.from({length: body.numColliders()}, (_, i) => body.collider(i))

    /** The physics plugin's touch and hit events as `type:<objects>`, and the damage plugin's events by type. */
    function listen(ctx: ReturnType<typeof setup>, names: Map<unknown, string>) {
        const touches: string[] = [], damage: string[] = []
        const name = (o: unknown) => names.get(o) ?? '?'
        for (const t of ['touchBegin', 'touchEnd', 'hit']) ctx.physics.addEventListener(t as any, (e: any) => touches.push(t + ':' + [name(e.objectA), name(e.objectB)].sort().join('+')))
        for (const t of ['impact', 'crushStart', 'crushEnd', 'settled', 'repaired'] as const) {
            ctx.damage.addEventListener(t, (e: any) => { if (names.get(e.object) === 'car' && damage.at(-1) !== t) damage.push(t) })
        }
        return {touches, damage}
    }

    test.each(['body first', 'damage first'] as const)('a car with a PhysicsBodyComponent (%s) plays with one body, the hull as its colliders: it dents into the wall, with the damage and touch events', order => {
        const ctx = setup()
        const {car, comp, ground, wall, providerCalls} = bodyArena(ctx, order, {}, {contactEvents: true})
        const ev = listen(ctx, new Map<unknown, string>([[car, 'car'], [ground, 'ground'], [wall, 'wall']]))
        ctx.ecp.start()
        // the provider set once, before or after the body component made its body
        expect(providerCalls).toEqual([{set: true, hadBody: order === 'body first'}])
        const body = ctx.physics.bodyOf(car)!
        expect(body).toBeTruthy()
        expect(comp.damage!.body).toBe(body)
        // one body in the world, its colliders the hull's (no fallback collider from the mesh)
        expect(ctx.physics.physics!.dynamicCount()).toBe(1)
        expect(collidersOf(body).map(c => c.handle).sort()).toEqual(comp.damage!.colliders.map(c => c.handle).sort())
        expect(ctx.physics.getMass(car)).toBeCloseTo(comp.mass, 0)
        expect(ctx.physics.raycast({x: 0, y: 5, z: 0}, {x: 0, y: -1, z: 0}, 10)?.object).toBe(car)
        // the hits turned on in play: the car registered again with the new options
        comp.hitEvents = true
        ctx.physics.setVelocity(car, {x: 0, y: 0, z: 50 / 3.6})
        for (let i = 0; i < 180; i++) ctx.frame()
        expect(comp.damage!.body).toBe(body)
        expect(comp.damage!.readouts().frontCrush).toBeGreaterThan(0.05)
        const start = ev.damage.indexOf('crushStart')
        expect(start).toBeGreaterThanOrEqual(0)
        expect(ev.damage.indexOf('impact', start)).toBeGreaterThan(start)
        expect(ev.damage.indexOf('crushEnd', start)).toBeGreaterThan(start)
        // on the ground all along (across the hull rebuilds), touched and hit the wall
        expect(ev.touches.filter(t => t.endsWith('car+ground') && !t.startsWith('hit'))).toEqual(['touchBegin:car+ground'])
        expect(ev.touches).toContain('touchBegin:car+wall')
        expect(ev.touches).toContain('hit:car+wall')
    })

    test('a setting that remakes the PhysicsBodyComponent\'s body: the dent kept, the hull on the new body, the events still arrive', () => {
        const ctx = setup()
        const {car, comp, bc, ground, wall} = bodyArena(ctx, 'body first', {}, {contactEvents: true})
        const ev = listen(ctx, new Map<unknown, string>([[car, 'car'], [ground, 'ground'], [wall, 'wall']]))
        ctx.ecp.start()
        ctx.physics.setVelocity(car, {x: 0, y: 0, z: 50 / 3.6})
        for (let i = 0; i < 120; i++) ctx.frame()
        // backed off the wall
        for (let i = 0; i < 40; i++) { ctx.physics.setVelocity(car, {x: 0, y: 0, z: -3}); ctx.frame() }
        for (let i = 0; i < 120; i++) ctx.frame()
        const before = comp.damage!, old = ctx.physics.bodyOf(car)!
        expect(before.readouts().dent).toBeGreaterThan(0.05)
        const positions = Array.from(before.damage.positions)
        ev.touches.length = 0
        ev.damage.length = 0
        // Rapier has no setter for canSleep: the physics plugin makes a new engine body
        bc.canSleep = false
        const body = ctx.physics.bodyOf(car)!
        expect(body).not.toBe(old)
        expect(comp.damage).not.toBe(before)
        expect(comp.damage!.body).toBe(body)
        expect(ctx.damage.damageOf(car)).toBe(comp.damage)
        expect(ctx.damage.roster.bodies).toEqual([comp.damage])
        expect(Array.from(comp.damage!.damage.positions)).toEqual(positions)
        expect(collidersOf(body).map(c => c.handle).sort()).toEqual(comp.damage!.colliders.map(c => c.handle).sort())
        expect(ctx.physics.physics!.dynamicCount()).toBe(1)
        ctx.frame()
        // no touch end and begin with the ground across the new body; a restore is not a repair
        expect(ev.touches).toEqual([])
        expect(ev.damage).toEqual([])
        // the plugin hears the new damage body: a repair, then another crash
        comp.repair()
        expect(ev.damage).toEqual(['repaired'])
        ctx.physics.setVelocity(car, {x: 0, y: 0, z: 50 / 3.6})
        for (let i = 0; i < 120; i++) ctx.frame()
        expect(comp.damage!.readouts().frontCrush).toBeGreaterThan(0.05)
        expect(ev.damage).toContain('crushStart')
        expect(ev.touches).toContain('touchBegin:car+wall')
    })

    test('a damage setting changed on a PhysicsBodyComponent\'s body: the body stays, the damage body is made again with the dent, its touches go on', () => {
        const ctx = setup()
        const {car, comp, ground, wall} = bodyArena(ctx, 'body first', {}, {contactEvents: true})
        const ev = listen(ctx, new Map<unknown, string>([[car, 'car'], [ground, 'ground'], [wall, 'wall']]))
        ctx.ecp.start()
        ctx.physics.setVelocity(car, {x: 0, y: 0, z: 50 / 3.6})
        for (let i = 0; i < 120; i++) ctx.frame()
        for (let i = 0; i < 40; i++) { ctx.physics.setVelocity(car, {x: 0, y: 0, z: -3}); ctx.frame() }
        const before = comp.damage!, body = ctx.physics.bodyOf(car)!
        const positions = Array.from(before.damage.positions)
        ev.touches.length = 0
        comp.mass = 900
        expect(ctx.physics.bodyOf(car)).toBe(body)
        expect(comp.damage).not.toBe(before)
        expect(comp.damage!.body).toBe(body)
        expect(Array.from(comp.damage!.damage.positions)).toEqual(positions)
        expect(collidersOf(body).map(c => c.handle).sort()).toEqual(comp.damage!.colliders.map(c => c.handle).sort())
        expect(body.mass()).toBeCloseTo(900, 1)
        for (let i = 0; i < 10; i++) ctx.frame()
        expect(ev.touches.filter(t => t.endsWith('car+ground'))).toEqual([])
    })

    test('a PhysicsBodyComponent added to a playing car, then removed: the car moves to that body and back, one body, the dent and the motion kept', () => {
        const ctx = setup()
        const {car, comp} = arena(ctx)
        ctx.ecp.start()
        comp.damage!.body.setLinvel({x: 0, y: 0, z: 50 / 3.6}, true)
        for (let i = 0; i < 240; i++) ctx.frame()
        const dent = comp.damage!.readouts().dent
        expect(dent).toBeGreaterThan(0.05)
        const own = comp.damage!.body
        // backing away from the wall when the body component comes
        own.setLinvel({x: 0, y: 0, z: -2}, true)
        const bc = ctx.ecp.addComponent(car as any, tp.PhysicsBodyComponent).component
        ctx.frame()
        const body = ctx.physics.bodyOf(car)!
        expect(body).not.toBe(own)
        expect(own.isValid()).toBe(false)
        expect(comp.damage!.body).toBe(body)
        expect(ctx.physics.physics!.dynamicCount()).toBe(1)
        expect(comp.damage!.readouts().dent).toBe(dent)
        expect(body.linvel().z).toBeLessThan(-1)
        // removed: a body of its own again, from where the car is and moving on (not back at its start, at rest)
        for (let i = 0; i < 10; i++) ctx.frame()
        const at = {...body.translation()}, v = body.linvel().z
        expect(v).toBeLessThan(-1)
        ctx.ecp.removeComponent(car as any, bc.uuid)
        ctx.frame()
        const again = comp.damage!.body
        expect(Math.abs(again.translation().z - at.z)).toBeLessThan(0.2)
        expect(again.linvel().z).toBeLessThan(0.5 * v)
        expect(again.isValid()).toBe(true)
        expect(ctx.physics.bodyOf(car)).toBe(again)
        expect(ctx.physics.physics!.dynamicCount()).toBe(1)
        expect(comp.damage!.readouts().dent).toBe(dent)
        for (let i = 0; i < 30; i++) ctx.frame()
        expect(car.position.y).toBeGreaterThan(-0.5)
    })

    test('the damage component stopped while the PhysicsBodyComponent plays: its fallback collider comes back, the body stays', () => {
        const ctx = setup()
        const {car, comp} = bodyArena(ctx)
        const original = car.geometry
        ctx.ecp.start()
        // dented first: the fallback collider is built from the restored meshes, not the bent ones
        ctx.physics.setVelocity(car, {x: 0, y: 0, z: 50 / 3.6})
        for (let i = 0; i < 180; i++) ctx.frame()
        expect(comp.damage!.readouts().frontCrush).toBeGreaterThan(0.05)
        const body = ctx.physics.bodyOf(car)!, hull = comp.damage!.colliders.slice()
        expect(collidersOf(body).length).toBe(hull.length)
        ctx.ecp.removeComponent(car as any, comp.uuid)
        expect(comp.damage).toBe(null)
        expect(car.geometry).toBe(original)
        expect(ctx.physics.bodyOf(car)).toBe(body)
        expect(hull.every(c => !c.isValid())).toBe(true)
        // the mesh's fallback collider (a box over the car), as long as the undented car
        expect(collidersOf(body).length).toBe(1)
        original.computeBoundingBox()
        const fallback = collidersOf(body)[0]
        // a box from the restored mesh (a hull from the bent one)
        let length = 2 * (fallback.halfExtents()?.z ?? 0)
        const v = fallback.vertices()
        if (v) {
            let lo = Infinity, hi = -Infinity
            for (let i = 2; i < v.length; i += 3) { lo = Math.min(lo, v[i]); hi = Math.max(hi, v[i]) }
            length = hi - lo
        }
        expect(length).toBeCloseTo(original.boundingBox!.max.z - original.boundingBox!.min.z, 2)
        expect(ctx.physics.raycast({x: car.position.x, y: 5, z: car.position.z}, {x: 0, y: -1, z: 0}, 10)?.object).toBe(car)
        for (let i = 0; i < 10; i++) ctx.frame()
        expect(ctx.physics.physics!.dynamicCount()).toBe(1)
    })

    test('saveDamage and repair on a PhysicsBodyComponent\'s body, also while the body is not there', () => {
        const ctx = setup()
        const {car, comp, bc} = bodyArena(ctx, 'body first', {}, {saveDamage: true})
        ctx.ecp.start()
        ctx.physics.setVelocity(car, {x: 0, y: 0, z: 50 / 3.6})
        for (let i = 0; i < 240; i++) ctx.frame()
        expect(comp.damage!.damage.asleep).toBe(true)
        const dent = comp.damage!.readouts().dent
        expect(dent).toBeGreaterThan(0.05)
        expect(comp.savedDamage.length).toBeGreaterThan(0)
        // played again: dented from the start
        ctx.ecp.stop()
        ctx.ecp.start()
        expect(comp.damage!.readouts().dent).toBe(dent)
        // the body component disabled: no damage body; repaired then, the next body starts undamaged
        bc.enabled = false
        expect(comp.damage).toBe(null)
        comp.repair()
        expect(comp.savedDamage).toBe('')
        bc.enabled = true
        expect(comp.damage!.body).toBe(ctx.physics.bodyOf(car))
        expect(comp.damage!.readouts().dent).toBe(0)
        // and repaired on the body
        ctx.physics.setVelocity(car, {x: 0, y: 0, z: 50 / 3.6})
        for (let i = 0; i < 120; i++) ctx.frame()
        expect(comp.damage!.readouts().dent).toBeGreaterThan(0.05)
        comp.repair()
        expect(comp.damage!.readouts().dent).toBe(0)
    })

    test('the plugin\'s Repair all while the PhysicsBodyComponent\'s body is not there: the saved damage goes too, the next play starts undamaged', () => {
        const ctx = setup()
        const {car, comp, bc} = bodyArena(ctx, 'body first', {}, {saveDamage: true})
        ctx.ecp.start()
        ctx.physics.setVelocity(car, {x: 0, y: 0, z: 50 / 3.6})
        for (let i = 0; i < 240; i++) ctx.frame()
        expect(comp.savedDamage.length).toBeGreaterThan(0)
        bc.enabled = false
        ctx.damage.repairAll()
        expect(comp.savedDamage).toBe('')
        bc.enabled = true
        expect(comp.damage!.readouts().dent).toBe(0)
        for (let i = 0; i < 240; i++) ctx.frame()
        ctx.ecp.stop()
        ctx.ecp.start()
        expect(comp.damage!.readouts().dent).toBe(0)
    })

    test('the PhysicsBodyComponent\'s mass settings don\'t change the hull\'s mass (the damage component\'s)', () => {
        const ctx = setup()
        const {car, bc} = bodyArena(ctx, 'body first', {mass: 5000}, {mass: 1500})
        ctx.ecp.start()
        expect(ctx.physics.getMass(car)).toBeCloseTo(1500, 0)
        bc.mass = 3000
        expect(ctx.physics.getMass(car)).toBeCloseTo(1500, 0)
        ctx.frame()
        expect(ctx.physics.bodyOf(car)!.mass()).toBeCloseTo(1500, 0)
    })

    test('a PhysicsBodyComponent that is not dynamic gets no hull (warned), and gets it once it is dynamic', () => {
        const ctx = setup()
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        try {
            const {car, comp, bc} = bodyArena(ctx, 'body first', {type: 'kinematic'})
            ctx.ecp.start()
            expect(warn.mock.calls.some(c => String(c[0]).includes('not dynamic'))).toBe(true)
            expect(comp.damage).toBe(null)
            // its own fallback collider
            expect(collidersOf(ctx.physics.bodyOf(car)!).length).toBe(1)
            bc.type = 'dynamic'
            const body = ctx.physics.bodyOf(car)!
            expect(comp.damage!.body).toBe(body)
            expect(collidersOf(body).length).toBe(comp.damage!.colliders.length)
            warn.mockClear()
            bc.type = 'kinematic'
            expect(warn.mock.calls.some(c => String(c[0]).includes('not dynamic'))).toBe(true)
            expect(comp.damage).toBe(null)
            expect(collidersOf(ctx.physics.bodyOf(car)!).length).toBe(1)
        } finally {
            warn.mockRestore()
        }
    })
})

/**
 * The stand-in's surface as a car model with wheels: a body mesh, a steering wheel inside (a body part), and four wheel
 * groups of a tyre each (`wheel_FL`, `WheelFrontR`, `RearLeftTyre`, and `Hub` marked with userData.vehicleDamageWheel).
 */
function wheeledCar(ctx: ReturnType<typeof setup>) {
    const surface = sd.standInBody().surface.tessellate(0.04)
    const q = surface.quads as ArrayLike<number>, index: number[] = []
    for (let i = 0; i < q.length; i += 4) index.push(q[i], q[i + 1], q[i + 2], q[i], q[i + 2], q[i + 3])
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(Float32Array.from(surface.positions as ArrayLike<number>), 3))
    geometry.setIndex(index)
    const material = new tp.PhysicalMaterial()
    const root = new Object3D()
    root.name = 'Car'
    const body = new Mesh(geometry, material)
    body.name = 'Body'
    const steering = new Mesh(new CylinderGeometry(0.18, 0.18, 0.03), material)
    steering.name = 'SteeringWheel'
    steering.position.set(0.35, 0.95, 0.3)
    root.add(body, steering)
    const wheels: Mesh[] = []
    for (const [name, x, z] of [['wheel_FL', 0.72, 1.3], ['WheelFrontR', -0.72, 1.3], ['RearLeftTyre', 0.72, -1.3], ['Hub', -0.72, -1.3]] as const) {
        const g = new Group()
        g.name = name
        if (name === 'Hub') g.userData.vehicleDamageWheel = true
        g.position.set(x, 0.33, z)
        const tyre = new Mesh(new CylinderGeometry(0.33, 0.33, 0.2).rotateZ(Math.PI / 2), material)
        tyre.name = 'tyre'
        g.add(tyre)
        root.add(g)
        wheels.push(tyre)
    }
    // the wheels hold it up visually; it rests on its floor (no wheel physics)
    root.position.y = -0.29
    ctx.add(root)
    const comp = ctx.ecp.addComponent(root as any, sd.VehicleDamageComponent).component
    return {root, body, steering, wheels, comp}
}

describe('VehicleDamagePlugin fit', () => {
    test('shape (the default): the wheels are found by name or flag, left out of the bending, and give the axles', () => {
        const ctx = setup()
        const {body, steering, wheels, comp} = wheeledCar(ctx)
        expect(comp.fit).toBe('shape')
        const wheelGeometries = wheels.map(w => w.geometry), bodyGeometry = body.geometry, steeringGeometry = steering.geometry
        ctx.ecp.start()
        const fit = comp.bodyFit!
        expect(fit).toBeTruthy()
        expect(fit.axlesFrom).toBe('wheels')
        expect(fit.wheels.length).toBe(4)
        expect(fit.description.axles[0]).toBeCloseTo(1.3, 2)
        expect(fit.description.axles[1]).toBeCloseTo(-1.3, 2)
        // the body (not the tyres, which reach the ground): its floor
        expect(fit.description.floorY).toBeCloseTo(0.3, 2)
        // the body and the steering wheel bend with the lattice; the wheels keep their geometry and layers
        expect(body.geometry).not.toBe(bodyGeometry)
        expect(steering.geometry).not.toBe(steeringGeometry)
        expect(wheels.map(w => w.geometry)).toEqual(wheelGeometries)
        const masks = wheels.map(w => w.layers.mask)
        ctx.damage.xray = 'xray'
        ctx.frame()
        expect(body.layers.mask).toBe(0)
        expect(wheels.map(w => w.layers.mask)).toEqual(masks)
        // it drives into a wall and dents
        const wall = ctx.add(new Mesh(new BoxGeometry(6, 2, 1)))
        wall.position.set(0, 1, 6.5)
        ctx.ecp.addComponent(wall as any, tp.PhysicsColliderComponent)
        comp.damage!.body.setLinvel({x: 0, y: 0, z: 50 / 3.6}, true)
        for (let i = 0; i < 180; i++) ctx.frame()
        expect(comp.damage!.readouts().frontCrush).toBeGreaterThan(0.05)
        ctx.ecp.stop()
        expect(body.geometry).toBe(bodyGeometry)
    })

    test('a body geometry whose position attribute is replaced between plays is fitted again (same uuid, same attribute version)', () => {
        const ctx = setup()
        const {body, comp} = wheeledCar(ctx)
        ctx.ecp.start()
        const before = comp.bodyFit!.description.length
        ctx.ecp.stop()
        // a new attribute (version 0, as the old one), 20 % longer, on the same geometry object
        const old = body.geometry.getAttribute('position') as BufferAttribute
        const longer = new BufferAttribute(Float32Array.from(old.array as Float32Array), 3)
        for (let i = 0; i < longer.count; i++) longer.setZ(i, longer.getZ(i) * 1.2)
        expect(longer.version).toBe(old.version)
        body.geometry.setAttribute('position', longer)
        body.geometry.computeBoundingBox()
        ctx.ecp.start()
        expect(comp.bodyFit!.description.length).toBeGreaterThan(1.1 * before)
        ctx.ecp.stop()
    })

    test('a body geometry edited in place between plays is fitted again (the fit is not the cached one of its old shape)', () => {
        const ctx = setup()
        const {body, comp} = wheeledCar(ctx)
        ctx.ecp.start()
        const before = comp.bodyFit!.description.length
        ctx.ecp.stop()
        // the same geometry object (same uuid, same mesh transform), 20 % longer
        body.geometry.scale(1, 1, 1.2)
        ctx.ecp.start()
        expect(comp.bodyFit!.description.length).toBeGreaterThan(1.1 * before)
        ctx.ecp.stop()
    })

    test('the fit and lattice caches stay bounded over many geometry versions; the newest are reused', () => {
        const ctx = setup()
        const {body, comp} = wheeledCar(ctx)
        const plugin = ctx.damage as any
        for (let i = 0; i < 40; i++) {
            // a new version of the geometry each play (edited in place: its version goes up)
            body.geometry.scale(1, 1, 1.002)
            ctx.ecp.start()
            ctx.ecp.stop()
        }
        expect(plugin._fits.size).toBeLessThanOrEqual(sd.VehicleDamagePlugin.CACHE_LIMIT)
        expect(plugin._lattices.size).toBeLessThanOrEqual(sd.VehicleDamagePlugin.CACHE_LIMIT)
        // the last version again: its fit and lattice are the cached ones
        ctx.ecp.start()
        const lattice = comp.damage!.lattice
        ctx.ecp.stop()
        ctx.ecp.start()
        expect(comp.damage!.lattice).toBe(lattice)
        ctx.ecp.stop()
    })

    test('a container named like a wheel (Wheels over four wheel groups) gives four wheels, a wheel of several meshes one', () => {
        const ctx = setup()
        const {root, comp} = wheeledCar(ctx)
        // regroup: one 'Wheels' container over the four wheel groups, each wheel with a tyre and a rim
        const container = new Group()
        container.name = 'Wheels'
        for (const g of root.children.filter(c => c.type === 'Group')) {
            const rim = new Mesh(new CylinderGeometry(0.2, 0.2, 0.22).rotateZ(Math.PI / 2), new tp.PhysicalMaterial())
            rim.name = 'rim'
            g.add(rim)
            container.add(g)
        }
        root.add(container)
        root.updateMatrixWorld(true)
        ctx.ecp.start()
        const fit = comp.bodyFit!
        expect(fit.wheels.length).toBe(4)
        expect(fit.axlesFrom).toBe('wheels')
        expect(fit.description.axles[0]).toBeCloseTo(1.3, 2)
        expect(fit.description.axles[1]).toBeCloseTo(-1.3, 2)
        expect(fit.description.mountHalfWidth).toBeGreaterThan(0.5)
    })

    test('a wheel can be unmarked: userData.vehicleDamageWheel false makes a wheel-named object a body part', () => {
        const ctx = setup()
        const {root, wheels, comp} = wheeledCar(ctx)
        root.getObjectByName('wheel_FL')!.userData.vehicleDamageWheel = false
        const g = wheels[0].geometry
        ctx.ecp.start()
        expect(comp.bodyFit!.wheels.length).toBe(3)
        expect(wheels[0].geometry).not.toBe(g)
    })

    test('bounds: the stand-in fitted to the body\'s bounds (the wheels left out), as before the shape fit', () => {
        const ctx = setup()
        const {body, comp} = wheeledCar(ctx)
        comp.fit = 'bounds'
        ctx.ecp.start()
        expect(comp.bodyFit).toBe(null)
        body.geometry.computeBoundingBox()
        const b = body.geometry.boundingBox!
        const size = {length: b.max.z - b.min.z, width: b.max.x - b.min.x, height: b.max.y}
        const d = sd.fitBody(sd.STAND_IN_BODY, size), cage = sd.bodyCage(d)
        const expected = sd.buildShellLattice(sd.bodyLattice(d, cage.beams, cage.keyPoints).lattice)
        expect(comp.damage!.lattice.restPos).toEqual(expected.restPos)
    })

    test('a shape fit whose lattice fails to build falls back to the bounds fit (warned once), not a failed start', () => {
        const ctx = setup()
        const {body, comp} = wheeledCar(ctx)
        // a description that fits but builds no lattice (a twisted prism): the shape lattice's build throws
        const plugin = ctx.damage as any, cached = plugin._cached.bind(plugin)
        plugin._cached = (key: string, build: () => unknown) => key.startsWith('shape ') ? (() => { throw new Error('twisted prism at node 159') })() : cached(key, build)
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        ctx.ecp.start()
        expect(comp.damage).toBeTruthy()
        expect(comp.bodyFit).toBe(null)
        body.geometry.computeBoundingBox()
        const b = body.geometry.boundingBox!
        const size = {length: b.max.z - b.min.z, width: b.max.x - b.min.x, height: b.max.y}
        const d = sd.fitBody(sd.STAND_IN_BODY, size), cage = sd.bodyCage(d)
        expect(comp.damage!.lattice.restPos).toEqual(sd.buildShellLattice(sd.bodyLattice(d, cage.beams, cage.keyPoints).lattice).restPos)
        // played again: not built (or warned) again
        ctx.ecp.stop()
        ctx.ecp.start()
        expect(warn.mock.calls.filter(c => String(c[0]).includes('lattice failed')).length).toBe(1)
        warn.mockRestore()
    })

    test('none: the stand-in at its own size; a body provider overrides every fit', () => {
        const ctx = setup()
        const {comp} = wheeledCar(ctx)
        const standIn = sd.buildShellLattice(sd.standInBody().lattice)
        comp.fit = 'none'
        ctx.ecp.start()
        expect(comp.damage!.lattice.restPos).toEqual(standIn.restPos)
        ctx.ecp.stop()
        comp.fit = 'shape'
        const d = {...sd.STAND_IN_BODY, length: 4.0}, cage = sd.bodyCage(d)
        ctx.damage.bodyProvider = () => sd.bodyLattice(d, cage.beams, cage.keyPoints)
        ctx.ecp.start()
        expect(comp.bodyFit).toBe(null)
        expect(comp.damage!.lattice.restPos).toEqual(sd.buildShellLattice(sd.bodyLattice(d, cage.beams, cage.keyPoints).lattice).restPos)
    })

    test('isWheel: names and flags', () => {
        const p = new sd.VehicleDamagePlugin()
        const o = (name: string, flag?: boolean) => { const x = new Object3D(); x.name = name; if (flag !== undefined) x.userData.vehicleDamageWheel = flag; return x }
        for (const n of ['wheel_FL', 'WheelFrontL', 'RearRightWheel', 'Tyre.001', 'tire_rr']) expect(p.isWheel(o(n))).toBe(true)
        for (const n of ['Body', 'InteriorSteeringWheel01', 'WheelArchLiner', 'wheel_well', 'Wheelhouse']) expect(p.isWheel(o(n))).toBe(false)
        expect(p.isWheel(o('Hub', true))).toBe(true)
        expect(p.isWheel(o('wheel_FL', false))).toBe(false)
    })
})

describe('VehicleDamagePlugin body options', () => {
    /** An engine block 25 cm behind the nose (as the Rapier suite's), and a bumper on two mounts at the nose's corners. */
    const engine = {name: 'engine', center: {x: 0, y: 0.6, z: 1.65}, half: {x: 0.3, y: 0.18, z: 0.2}}
    const bumper = {id: 'bumper', mass: 8, box: {center: {x: 0, y: 0.45, z: 2.02}, half: {x: 0.75, y: 0.1, z: 0.08}},
        mounts: [{x: 0.65, y: 0.45, z: 2.0}, {x: -0.65, y: 0.45, z: 2.0}], unlatch: 0.03, detach: 0.08}
    /** Lattice nodes more than 5 mm inside the block. */
    const insideBlock = (d: NonNullable<InstanceType<typeof sd.VehicleDamageComponent>['damage']>) => {
        const p = d.damage.positions
        let n = 0
        for (let i = 0; i < d.lattice.numNodes; i++) {
            const dx = Math.abs(p[3 * i] - engine.center.x) - engine.half.x, dy = Math.abs(p[3 * i + 1] - engine.center.y) - engine.half.y, dz = Math.abs(p[3 * i + 2] - engine.center.z) - engine.half.z
            if (dx < -0.005 && dy < -0.005 && dz < -0.005) n++
        }
        return n
    }
    /** The arena's car with a bumper mesh (a child named as the part), at 50 km/h into the wall. */
    function crash(setBody: (ctx: ReturnType<typeof setup>, comp: InstanceType<typeof sd.VehicleDamageComponent>) => void, frames = 240) {
        const ctx = setup()
        const {car, comp} = arena(ctx)
        const mesh = ctx.add(new Mesh(new BoxGeometry(1.5, 0.2, 0.16), new tp.PhysicalMaterial()), car)
        mesh.name = 'bumper'
        mesh.position.set(0, 0.45, 2.02)
        setBody(ctx, comp)
        const changes: string[] = []
        ctx.damage.addEventListener('partChanged', e => { expect(e.object).toBe(car); changes.push(`${e.id} ${e.state}`) })
        drive(ctx, comp, frames)
        return {ctx, car, comp, mesh, changes}
    }

    test('an export of a car with a loose panel sees the panel\'s mesh where it was on the car, and on the panel\'s body again after', () => {
        const {ctx, comp} = crash((_, c) => { c.body = {parts: [bumper]} }, 600)
        expect(comp.damage!.parts.states()).toEqual({bumper: 'detached'})
        const m = comp.deformer!.parts.find(p => p.mesh.name === 'bumper')!.mesh
        const live = m.matrix.clone()
        // its own transform before the play (matrixAutoUpdate on: from its position, rotation and scale)
        const own = new tp.Matrix4().compose(m.position, m.quaternion, m.scale)
        expect(live.equals(own)).toBe(false)
        const exporter = ctx.viewer.assetManager.exporter as InstanceType<typeof tp.AssetExporter>
        exporter.dispatchEvent({type: 'exportFile', obj: ctx.scene as any, state: 'processing', exportOptions: {}})
        expect(m.matrixAutoUpdate).toBe(true)
        expect(m.matrix.equals(own)).toBe(true)
        // frames meanwhile leave it there (the panel's body would move it back)
        comp.damage!.parts.parts[0].body!.setTranslation({x: 3, y: 2, z: 0}, true)
        for (let i = 0; i < 5; i++) ctx.frame()
        expect(m.matrix.equals(own)).toBe(true)
        exporter.dispatchEvent({type: 'exportFile', obj: ctx.scene as any, state: 'done', exportOptions: {}})
        expect(m.matrixAutoUpdate).toBe(false)
        expect(m.matrix.equals(live)).toBe(true)
        // and it follows the panel's body on
        ctx.frame()
        expect(m.matrix.equals(live)).toBe(false)
    })

    test('a loose panel at rest asks for no more redraws (the viewer can go idle after a crash)', () => {
        const {ctx, comp} = crash((_, c) => { c.body = {parts: [bumper]} }, 600)
        const d = comp.damage!
        expect(d.parts.states()).toEqual({bumper: 'detached'})
        // everything asleep by now: the car's lattice and the panel's body
        expect(d.damage.asleep).toBe(true)
        expect(d.parts.parts[0].body!.isSleeping()).toBe(true)
        ctx.viewer.setDirty.mockClear()
        ;(ctx.viewer.renderManager.resetShadows as any).mockClear()
        for (let i = 0; i < 10; i++) ctx.frame()
        expect(ctx.viewer.renderManager.resetShadows).not.toHaveBeenCalled()
        expect(ctx.viewer.setDirty.mock.calls.filter((c: unknown[]) => c[0] === ctx.damage).length).toBe(0)
    })

    test('a panel coming loose mid-frame keeps its shape at the step it came off (not the last frame\'s)', () => {
        let diff = -1, moved = 0
        crash((ctx, c) => {
            c.body = {parts: [bumper]}
            ctx.damage.addEventListener('partChanged', e => {
                if (e.state !== 'detached') return
                const comp = e.component, d = comp.damage!, def = comp.deformer!
                const part = def.parts.find(p => p.mesh.name === 'bumper')!
                const attr = part.mesh.geometry.getAttribute('position')
                const frozen = Float32Array.from(attr.array as Float32Array)
                // the shape the lattice gives it now, at this step
                part.loose = false
                def.version = -1
                def.update(d.damage, d.version)
                const now = Float32Array.from(attr.array as Float32Array)
                diff = maxDiff(frozen, now)
                moved = maxDiff(now, part.rest as ArrayLike<number>)
                // put back as the plugin left it
                ;(attr.array as Float32Array).set(frozen)
                attr.needsUpdate = true
                part.loose = true
            })
        })
        expect(moved).toBeGreaterThan(0.01)
        expect(diff).toBeLessThan(1e-6)
    })

    test('the component\'s body: a rigid block and a loose part reach the damage body (the nose folds up to the block, the bumper comes off and its mesh goes with it)', () => {
        const plain = crash(() => undefined)
        const {ctx, car, comp, mesh, changes} = crash((_, c) => { c.body = {blocks: [engine], parts: [bumper]} })
        const d = comp.damage!
        expect(d.lattice.blocks).toEqual([engine])
        expect(insideBlock(d)).toBe(0)
        // without the block the nose crushes past where it is
        expect(plain.comp.damage!.readouts().frontCrush).toBeGreaterThan(d.readouts().frontCrush + 0.05)
        expect(plain.comp.damage!.parts.parts.length).toBe(0)
        // both mounts crushed: off, and the plugin says so for the car
        expect(d.parts.states()).toEqual({bumper: 'detached'})
        expect(changes).toEqual(['bumper detached'])
        // the bumper's mesh follows the part's body (it started at the car's pose: the mesh's place in the car's frame,
        // moved with that body), not the car
        const b = d.parts.parts[0].body!
        const t = b.translation(), q = b.rotation()
        const expected = new Vector3(0, 0.45, 2.02).applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w)).add(new Vector3(t.x, t.y, t.z))
        car.updateMatrixWorld(true)
        const at = mesh.getWorldPosition(new Vector3())
        expect(at.distanceTo(expected)).toBeLessThan(1e-4)
        expect(at.distanceTo(car.localToWorld(new Vector3(0, 0.45, 2.02)))).toBeGreaterThan(0.05)
        // and it is not bent with the lattice any more (frozen in its dented shape)
        expect(comp.deformer!.parts.find(p => p.mesh === mesh)!.loose).toBe(true)
        // a repair puts it back on: the mesh in its place on the car again
        comp.repair()
        expect(changes.at(-1)).toBe('bumper attached')
        car.updateMatrixWorld(true)
        expect(mesh.getWorldPosition(new Vector3()).distanceTo(car.localToWorld(new Vector3(0, 0.45, 2.02)))).toBeLessThan(1e-6)
        expect(comp.deformer!.parts.find(p => p.mesh === mesh)!.loose).toBe(false)
        // stopped: the mesh's own transform back
        ctx.ecp.stop()
        expect(mesh.matrixAutoUpdate).toBe(true)
        expect(mesh.position.toArray()).toEqual([0, 0.45, 2.02])
    })

    test('the component\'s body: zones and a description (the stand-in\'s profile with its own size when fit is off)', () => {
        const soft = crash(() => undefined, 180).comp.damage!.readouts().frontCrush
        // a nose three times as hard to yield crushes less
        const zones = sd.standInZones()
        zones[0] = {...zones[0], yieldStrain: 0.03}
        const hard = crash((_, c) => { c.body = {zones} }, 180)
        expect(hard.comp.damage!.lattice.zones[0].yieldStrain).toBe(0.03)
        expect(hard.comp.damage!.readouts().frontCrush).toBeLessThan(soft - 0.03)
        // a description of its own size (not fitted): a 5 m car's lattice is 5 m long, with the cage and key points made
        // for it (bodyCage)
        const ctx = setup()
        const {comp} = arena(ctx)
        comp.fit = 'none'
        comp.body = {description: sd.fitBody(sd.STAND_IN_BODY, {length: 5, width: 1.8, height: 1.4})}
        ctx.ecp.start()
        const rest = comp.damage!.lattice.restPos
        let lo = Infinity, hi = -Infinity
        for (let i = 0; i < comp.damage!.lattice.numOuter; i++) { lo = Math.min(lo, rest[3 * i + 2]); hi = Math.max(hi, rest[3 * i + 2]) }
        expect(hi - lo).toBeCloseTo(5, 1)
        expect(comp.damage!.lattice.keyPoints.map(k => k.name)).toContain('engine')
    })

    test('new zones while the dented car plays: the dent kept, its hardening on the new zones\' yields', () => {
        const {comp} = crash(() => undefined, 180)
        const before = comp.damage!
        const crush = before.readouts().frontCrush
        expect(crush).toBeGreaterThan(0.05)
        interface Yields {_yieldC: Float32Array, _yieldT: Float32Array}
        const y0 = before.damage as unknown as Yields, base0 = before.lattice
        const nose = (l: typeof base0) => Array.from({length: l.edges.length / 2}, (_, e) => e).filter(e => l.edgeZone[e] === 0)
        const hardened = nose(base0).filter(e => y0._yieldC[e] !== base0.edgeYieldCompression[e])
        expect(hardened.length).toBeGreaterThan(0)
        const ratioC = new Map(nose(base0).map(e => [e, y0._yieldC[e] / base0.edgeYieldCompression[e]]))
        const ratioT = new Map(nose(base0).map(e => [e, y0._yieldT[e] / base0.edgeYieldTension[e]]))
        // the nose three times as hard to yield: the same lattice (its rest shape), so the dent stays
        const zones = sd.standInZones()
        zones[0] = {...zones[0], yieldStrain: 0.03}
        comp.body = {zones}
        const after = comp.damage!
        expect(after).not.toBe(before)
        expect(after.readouts().frontCrush).toBe(crush)
        const y1 = after.damage as unknown as Yields, base1 = after.lattice
        expect(base1.zones[0].yieldStrain).toBe(0.03)
        for (const e of nose(base1)) {
            expect(base1.edgeYieldCompression[e]).toBeCloseTo(3 * base0.edgeYieldCompression[e], 6)
            // each edge as hardened as it was, on the new yield (an undamaged one: the new yield itself)
            expect(y1._yieldC[e]).toBe(Math.fround(base1.edgeYieldCompression[e] * ratioC.get(e)!))
            expect(y1._yieldT[e]).toBe(Math.fround(base1.edgeYieldTension[e] * ratioT.get(e)!))
        }
    })

    test('the component\'s body is data: saved with the component (an unbreakable zone too) and a loaded car gets it', () => {
        const ctx = setup()
        const {comp} = arena(ctx)
        comp.body = {blocks: [engine], parts: [bumper], zones: sd.standInZones()}
        // JSON has no Infinity (the cabin's breakStrain): it is saved as null, and read back as Infinity
        const json = {state: JSON.parse(JSON.stringify(comp.stateRef))}
        expect(json.state.body.zones[1].breakStrain).toBe(null)
        const ctx2 = setup()
        const {car: car2, comp: made} = arena(ctx2)
        ctx2.ecp.removeComponent(car2 as any, made.uuid)
        const loaded = ctx2.ecp.addComponent(car2 as any, {type: sd.VehicleDamageComponent.ComponentType, state: json.state}).component as InstanceType<typeof sd.VehicleDamageComponent>
        ctx2.ecp.start()
        expect(loaded.damage!.lattice.blocks).toEqual([engine])
        expect(loaded.damage!.parts.parts.map(p => p.spec)).toEqual([bumper])
        expect(loaded.damage!.lattice.zones[1].breakStrain).toBe(Infinity)
        // a change of body while it plays makes the damage body again with it
        loaded.body = null
        expect(loaded.damage!.lattice.blocks).toEqual([])
        expect(loaded.damage!.parts.parts.length).toBe(0)
    })

    test('a body provider: the plugin asks it for each car with the car\'s fitted size and lattice mass; its lattice and parts are the damage body\'s', () => {
        const asked: unknown[] = []
        const {comp, changes} = crash(ctx => {
            ctx.damage.bodyProvider = (c, context) => {
                asked.push({c, ...context})
                const d = sd.fitBody(sd.STAND_IN_BODY, context.size!)
                const cage = sd.bodyCage(d)
                const b = sd.bodyLattice(d, cage.beams, cage.keyPoints, {totalMass: context.totalMass})
                return {lattice: {...b.lattice, blocks: [engine]}, parts: [bumper]}
            }
        })
        expect(asked.length).toBe(1)
        const a = asked[0] as {c: unknown, size: {length: number, width: number, height: number}, totalMass: number}
        expect(a.c).toBe(comp)
        expect(a.size.length).toBeCloseTo(4.2, 4)
        expect(a.size.width).toBeCloseTo(1.7, 4)
        expect(a.size.height).toBeCloseTo(1.3, 4)
        expect(a.totalMass).toBeCloseTo(800, 6)
        const d = comp.damage!
        expect(d.lattice.blocks).toEqual([engine])
        expect(insideBlock(d)).toBe(0)
        expect(changes).toEqual(['bumper detached'])
        // the component's own body settings are not used with a provider's body (it gives the whole body)
        comp.body = {parts: []}
        expect(comp.damage!.parts.parts.length).toBe(1)
    })
})

describe('VehicleDamagePlugin frame and units', () => {
    /** The arena (a ground, a wall 6 m ahead along `axis`, the box car facing it), in scene units of `u` per metre. */
    function frameArena(ctx: ReturnType<typeof setup>, u: number, axis: 'z' | 'x') {
        const {ecp, add} = ctx
        const ground = add(new Mesh(new BoxGeometry(40 * u, u, 40 * u)))
        ground.position.y = -0.5 * u
        ecp.addComponent(ground as any, tp.PhysicsColliderComponent)
        const wall = add(new Mesh(axis === 'z' ? new BoxGeometry(6 * u, 2 * u, u) : new BoxGeometry(u, 2 * u, 6 * u)))
        wall.position.set(axis === 'x' ? 6.5 * u : 0, u, axis === 'z' ? 6.5 * u : 0)
        ecp.addComponent(wall as any, tp.PhysicsColliderComponent)
        const geometry = axis === 'z' ? new BoxGeometry(1.7 * u, 1.3 * u, 4.2 * u, 8, 6, 20) : new BoxGeometry(4.2 * u, 1.3 * u, 1.7 * u, 20, 6, 8)
        const car = add(new Mesh(geometry.translate(0, 0.65 * u, 0), new tp.PhysicalMaterial()))
        car.position.set(0, -0.29 * u, 0)
        const comp = ecp.addComponent(car as any, sd.VehicleDamageComponent).component
        // the stand-in fitted to the bounds (its profile: a cabin a nose hit leaves alone); the shape fit in the frame and
        // units has its own tests below
        comp.fit = 'bounds'
        // a bumper on two mounts at the nose's corners (the lattice's frame, metres), with its mesh (the model's frame)
        comp.body = {parts: [{id: 'bumper', mass: 8, box: {center: {x: 0, y: 0.45, z: 2.02}, half: {x: 0.75, y: 0.1, z: 0.08}},
            mounts: [{x: 0.65, y: 0.45, z: 2.0}, {x: -0.65, y: 0.45, z: 2.0}], unlatch: 0.03, detach: 0.08}]}
        const bumper = add(new Mesh(axis === 'z' ? new BoxGeometry(1.5 * u, 0.2 * u, 0.16 * u) : new BoxGeometry(0.16 * u, 0.2 * u, 1.5 * u), new tp.PhysicalMaterial()), car)
        bumper.name = 'bumper'
        bumper.position.set(axis === 'x' ? 2.02 * u : 0, 0.45 * u, axis === 'z' ? 2.02 * u : 0)
        return {car, comp, bumper}
    }
    /** 50 km/h into the wall for `frames` frames. */
    function run(u: number, axis: 'z' | 'x', set: (comp: InstanceType<typeof sd.VehicleDamageComponent>) => void = () => undefined, frames = 180) {
        const ctx = setup()
        ctx.physics.lengthUnitsPerMeter = u
        ctx.physics.gravity.set(0, -9.81 * u, 0)
        const {car, comp, bumper} = frameArena(ctx, u, axis)
        const rest = Float32Array.from(car.geometry.getAttribute('position').array as Float32Array)
        set(comp)
        ctx.ecp.start()
        const v = 50 / 3.6 * u
        comp.damage!.body.setLinvel(axis === 'z' ? {x: 0, y: 0, z: v} : {x: v, y: 0, z: 0}, true)
        for (let i = 0; i < frames; i++) ctx.frame()
        // the mesh's nose: the most a point on its front face (along the axis) moved back, in metres
        const pos = car.geometry.getAttribute('position').array as Float32Array, k = axis === 'z' ? 2 : 0
        let nose = 0, tail = 0
        for (let i = 0; i < pos.length; i += 3) {
            if (rest[i + k] > 2 * u) nose = Math.max(nose, (rest[i + k] - pos[i + k]) / u)
            if (rest[i + k] < -2 * u) tail = Math.max(tail, Math.abs(rest[i + k] - pos[i + k]) / u)
        }
        // the bumper torn off: its box (the dented panel's) in the world's units, turned as the car is; its mesh on its body
        const part = comp.damage!.parts.parts[0], col = part.body?.collider(0)
        const t = part.body?.translation(), q = part.body?.rotation()
        const local = bumper.position.clone()
        const expected = t && q ? local.applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w)).add(new Vector3(t.x, t.y, t.z)) : null
        car.updateMatrixWorld(true)
        const off = expected ? bumper.getWorldPosition(new Vector3()).distanceTo(expected) / u : Infinity
        return {ctx, car, comp, r: comp.damage!.readouts(), nose, tail, part: {state: part.state, half: col ? col.halfExtents() : null, turn: col?.rotationWrtParent() ?? null, off}}
    }

    test('a scene in centimetres (lengthUnitsPerMeter 100) with a car modelled in centimetres dents as the scene in metres', () => {
        const m = run(1, 'z'), cm = run(100, 'z')
        const d = cm.comp.damage!
        // the lattice in metres: the stand-in's size and spacing (a 4.2 m car, not 420 m), the hull in centimetres
        expect(d.lattice.length).toBeCloseTo(m.comp.damage!.lattice.length, 4)
        expect(d.lattice.numNodes).toBe(m.comp.damage!.lattice.numNodes)
        expect(d.lengthUnit).toBe(100)
        expect(d.hullBox.half.z).toBeCloseTo(m.comp.damage!.hullBox.half.z, 1)
        // the same dent (Rapier's results in other units are close, not equal: measured 29.54 cm of front crush, 29.63 in
        // metres)
        expect(cm.r.frontCrush).toBeGreaterThan(0.05)
        expect(Math.abs(cm.r.frontCrush - m.r.frontCrush)).toBeLessThan(0.02 * m.r.frontCrush)
        expect(Math.abs(cm.r.dent - m.r.dent)).toBeLessThan(0.02 * m.r.dent)
        expect(cm.r.rearCrush).toBeLessThan(0.02)
        // the mesh in centimetres bent as the one in metres; stopped at the wall (its face at 600 cm), the nose short of it
        expect(Math.abs(cm.nose - m.nose)).toBeLessThan(0.02 * m.nose)
        expect(cm.tail).toBeLessThan(0.02)
        expect(cm.car.position.z / 100 + 2.1 - cm.nose).toBeLessThan(6.05)
        expect(Math.abs(cm.car.position.z / 100 - m.car.position.z)).toBeLessThan(0.05)
        // the bumper came off in both, its box in centimetres, its mesh on its body
        expect(m.part.state).toBe('detached')
        expect(cm.part.state).toBe('detached')
        expect(cm.part.half!.x / 100).toBeCloseTo(m.part.half!.x, 2)
        expect(cm.part.off).toBeLessThan(1e-4)
    })

    test('a car modelled facing +x with forward [1, 0, 0] crushes its front when driven forward, as a +z car does', () => {
        const z = run(1, 'z'), x = run(1, 'x', c => { c.forward = [1, 0, 0] })
        const d = x.comp.damage!
        // the lattice is the car's (4.2 m along its forward), turned onto +x
        expect(d.lattice.length).toBeCloseTo(4.2, 2)
        expect(x.r.frontCrush).toBeGreaterThan(0.05)
        // (measured 29.55 cm, the +z car's 29.63: the same crash turned a quarter, which Rapier does not compute bit for bit)
        expect(Math.abs(x.r.frontCrush - z.r.frontCrush)).toBeLessThan(0.02 * z.r.frontCrush)
        expect(x.r.rearCrush).toBeLessThan(0.02)
        expect(Math.max(x.r.keys.cabinFL, x.r.keys.cabinFR)).toBeLessThan(0.02)
        // the mesh's nose (+x) moved back as the +z car's, its tail stayed; stopped at the wall (its face at x = 6)
        expect(x.nose).toBeGreaterThan(0.05)
        expect(Math.abs(x.nose - z.nose)).toBeLessThan(0.02 * z.nose)
        expect(x.tail).toBeLessThan(0.02)
        expect(x.car.position.x + 2.1 - x.nose).toBeLessThan(6.05)
        expect(Math.abs(x.car.position.x - z.car.position.z)).toBeLessThan(0.05)
        // the bumper came off, its box (the same in its own frame) turned with the lattice in the body: its long side, the
        // lattice's x (across the car), along the body's z; its mesh on its body
        expect(x.part.state).toBe('detached')
        expect(x.part.half!.x).toBeCloseTo(z.part.half!.x, 2)
        const across = new Vector3(1, 0, 0).applyQuaternion(new Quaternion().copy(x.part.turn!))
        expect(Math.abs(across.z)).toBeCloseTo(1, 6)
        expect(x.part.off).toBeLessThan(1e-4)
    })
})

describe('VehicleDamagePlugin shape fit with the body options, the frame and the units', () => {
    /** Every number in `a` within `tol` of `b`'s (the same keys, lengths and strings). */
    function expectClose(a: unknown, b: unknown, tol: number, path = 'description') {
        if (typeof a === 'number' && typeof b === 'number') {
            if (!(Math.abs(a - b) <= tol)) throw new Error(`${path}: ${a} vs ${b} (tolerance ${tol})`)
        } else if (Array.isArray(a) && Array.isArray(b)) {
            expect(a.length, path).toBe(b.length)
            a.forEach((v, i) => expectClose(v, b[i], tol, `${path}[${i}]`))
        } else if (a && b && typeof a === 'object' && typeof b === 'object') {
            expect(Object.keys(a).sort(), path).toEqual(Object.keys(b).sort())
            for (const k of Object.keys(a)) expectClose((a as any)[k], (b as any)[k], tol, `${path}.${k}`)
        } else expect(a, path).toEqual(b)
    }
    /** The wheeled car with its model (the body, the steering wheel, the wheels) under a group turned to face +x
     * (`turn`) and scaled to scene units of `u` per metre, the physics plugin in those units. */
    function placedCar(ctx: ReturnType<typeof setup>, u: number, turn: boolean) {
        ctx.physics.lengthUnitsPerMeter = u
        const car = wheeledCar(ctx)
        const model = new Group()
        model.name = 'Model'
        model.add(...car.root.children)
        // +z onto +x: a quarter turn about +y
        if (turn) model.rotation.y = Math.PI / 2
        model.scale.setScalar(u)
        car.root.add(model)
        car.root.position.y = -0.29 * u
        car.root.updateMatrixWorld(true)
        if (turn) car.comp.forward = [1, 0, 0]
        return car
    }
    const engine = {name: 'engine', center: {x: 0, y: 0.6, z: 1.65}, half: {x: 0.3, y: 0.18, z: 0.2}}
    const bumper = {id: 'bumper', mass: 8, box: {center: {x: 0, y: 0.45, z: 2.02}, half: {x: 0.75, y: 0.1, z: 0.08}},
        mounts: [{x: 0.65, y: 0.45, z: 2.0}, {x: -0.65, y: 0.45, z: 2.0}], unlatch: 0.03, detach: 0.08}

    test.each(['shape', 'bounds'] as const)('a model whose origin is not under its middle (%s fit): its lattice sits on its meshes, the description as the centred model\'s', fit => {
        const cc = setup(), centred = wheeledCar(cc)
        const oc = setup(), moved = wheeledCar(oc)
        centred.comp.fit = moved.comp.fit = fit
        // the origin at the rear bumper and off to the right: the model 2.1 m forward of it and 0.2 m to the left
        for (const ch of moved.root.children) ch.position.add(new Vector3(0.2, 0, 2.1))
        moved.root.updateMatrixWorld(true)
        cc.ecp.start()
        oc.ecp.start()
        if (fit === 'shape') {
            expectClose(moved.comp.bodyFit!.description, centred.comp.bodyFit!.description, 1e-3)
            expect(moved.comp.bodyFit!.notes.join(' ')).not.toContain('middle')
        }
        // the same lattice, moved with the model
        const a = moved.comp.damage!.lattice.restPos, b = centred.comp.damage!.lattice.restPos
        expect(a.length).toBe(b.length)
        let m = 0
        for (let i = 0; i < a.length; i += 3) m = Math.max(m, Math.abs(a[i] - b[i] - 0.2), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2] - 2.1))
        expect(m).toBeLessThan(1e-3)
    })

    test('a large vehicle in metres (the scale guard\'s coarser lattice): the shape fit\'s rules see its real size', () => {
        const ctx = setup()
        const car = placedCar(ctx, 1, false)
        // a 12.6 m bus: three times the stand-in, over MAX_UNSCALED
        car.root.children[0].scale.setScalar(3)
        car.root.position.y = -0.29 * 3
        car.root.updateMatrixWorld(true)
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        try {
            ctx.ecp.start()
        } finally {
            warn.mockRestore()
        }
        const d = car.comp.bodyFit!.description
        expect(d.length).toBeCloseTo(12.6, 1)
        // the beads are placed in metres from the ends (0.27 m from the front, a 15 mm ridge): fitted as a smaller car
        // and scaled back, they were 0.27 k from it with a 15 k mm ridge
        expect(d.length / 2 - d.beads[0].z).toBeCloseTo(0.27, 2)
        expect(d.beads[0].height).toBeCloseTo(0.015, 4)
    })

    test('a car modelled facing +x with forward [1, 0, 0]: the shape fit sees the +z car (the same description and lattice)', () => {
        const zc = setup(), z = placedCar(zc, 1, false)
        zc.ecp.start()
        const xc = setup(), x = placedCar(xc, 1, true)
        xc.ecp.start()
        expect(x.comp.bodyFit!.wheels.length).toBe(4)
        expect(x.comp.bodyFit!.axlesFrom).toBe('wheels')
        expectClose(x.comp.bodyFit!.description, z.comp.bodyFit!.description, 1e-4)
        expect(x.comp.damage!.lattice.numNodes).toBe(z.comp.damage!.lattice.numNodes)
        expect(maxDiff(x.comp.damage!.lattice.restPos, z.comp.damage!.lattice.restPos)).toBeLessThan(1e-3)
    })

    test('a scene in centimetres (lengthUnitsPerMeter 100), the car in centimetres: the shape fit is the metre car\'s, and so are the relative thresholds', () => {
        const mc = setup(), m = placedCar(mc, 1, false)
        mc.ecp.start()
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const cc = setup(), cm = placedCar(cc, 100, false)
        cc.ecp.start()
        // in metres: no scale guard (no "times the stand-in" warning), the same lattice
        expect(warn.mock.calls.some(c => String(c[0]).includes('times the stand-in'))).toBe(false)
        warn.mockRestore()
        expect(cm.comp.bodyFit!.wheels.length).toBe(4)
        expectClose(cm.comp.bodyFit!.description, m.comp.bodyFit!.description, 1e-4)
        const a = cm.comp.damage!, b = m.comp.damage!
        expect(a.lattice.numNodes).toBe(b.lattice.numNodes)
        expect(maxDiff(a.lattice.restPos, b.lattice.restPos)).toBeLessThan(1e-3)
        // the thresholds relative to the fitted lattice's measured length and mass (Q8), in metres
        expect(a.damage.maxDisplacement).toBeCloseTo(b.damage.maxDisplacement, 4)
        expect(a.damage.maxDisplacement).toBeCloseTo(sd.DEFAULT_SOLVER.maxDisplacementShare * a.lattice.length, 9)
        expect(a.lattice.length).toBeCloseTo(m.comp.bodyFit!.description.length, 1)
        expect(a.damage.minImpulse).toBeCloseTo(sd.DEFAULT_SOLVER.minSpeedChange * 1200 * sd.VehicleDamagePlugin.LATTICE_MASS_SHARE, 6)
    })

    test('a fitted car of another length and mass: the thresholds follow its lattice (Q8)', () => {
        const ctx = setup()
        const {body, comp} = wheeledCar(ctx)
        body.geometry.scale(1, 1, 1.2)
        comp.mass = 1800
        ctx.ecp.start()
        const d = comp.damage!
        expect(d.lattice.length).toBeGreaterThan(1.15 * 4.2)
        expect(d.damage.maxDisplacement).toBeCloseTo(sd.DEFAULT_SOLVER.maxDisplacementShare * d.lattice.length, 9)
        expect(d.damage.minImpulse).toBeCloseTo(sd.DEFAULT_SOLVER.minSpeedChange * 1800 * sd.VehicleDamagePlugin.LATTICE_MASS_SHARE, 6)
    })

    test('the shape fit\'s cache: a change of forward or of the scene\'s unit fits again (not the cached fit of the other frame)', () => {
        // without the wheels (their bounds, in the lattice's frame, are in the key too): the meshes' matrices carry the frame
        const noWheels = (car: ReturnType<typeof placedCar>) => { for (const w of car.wheels) w.userData.vehicleDamageIgnore = true; return car }
        const ref = setup(), z = noWheels(placedCar(ref, 1, false))
        ref.ecp.start()
        const ctx = setup(), x = noWheels(placedCar(ctx, 1, true))
        // forward left at +z: the fit sees the car sideways (its width as its length)
        x.comp.forward = [0, 0, 1]
        ctx.ecp.start()
        expect(x.comp.bodyFit!.description.length).toBeLessThan(2.5)
        ctx.ecp.stop()
        x.comp.forward = [1, 0, 0]
        ctx.ecp.start()
        expectClose(x.comp.bodyFit!.description, z.comp.bodyFit!.description, 1e-4)
        ctx.ecp.stop()
        // the same geometries in another unit: a scene in centimetres reads the car as 4.2 cm long (too small to fit: the
        // stand-in at its own size), then in metres again the fit of the metre car
        ctx.physics.lengthUnitsPerMeter = 100
        ctx.ecp.start()
        expect(x.comp.bodyFit).toBe(null)
        ctx.ecp.stop()
        ctx.physics.lengthUnitsPerMeter = 1
        ctx.ecp.start()
        expectClose(x.comp.bodyFit!.description, z.comp.bodyFit!.description, 1e-4)
    })

    test('the component\'s body on the shape fit: its zones, blocks and parts on the fitted description; its description in place of the fit\'s', () => {
        const ctx = setup()
        const {body, comp} = wheeledCar(ctx)
        const zones = sd.standInZones()
        zones[0] = {...zones[0], yieldStrain: 0.03}
        comp.body = {zones, blocks: [engine], parts: [bumper]}
        ctx.ecp.start()
        // the shape fit is used, with the body's settings on its lattice
        const fit = comp.bodyFit!
        expect(fit).toBeTruthy()
        const d = comp.damage!
        expect(d.lattice.blocks).toEqual([engine])
        expect(d.lattice.zones[0].yieldStrain).toBe(0.03)
        expect(d.parts.parts.map(p => p.spec)).toEqual([bumper])
        const cage = sd.bodyCage(fit.description)
        const b = sd.bodyLattice(fit.description, cage.beams, cage.keyPoints, {totalMass: 800})
        const expected = sd.buildShellLattice({...b.lattice, zones, blocks: [engine]})
        expect(d.lattice.restPos).toEqual(expected.restPos)
        // key points of its own replace the fitted cage's
        const keyPoints = [{name: 'probe', point: [0, 0.6, 1.5] as [number, number, number], radius: 0.3}]
        comp.body = {keyPoints}
        expect(comp.damage!.lattice.keyPoints.map(k => k.name)).toEqual(['probe'])
        expect(comp.bodyFit).toBeTruthy()
        // a description of its own takes the fit's place: scaled to the body's bounds (no shape fit)
        const truck = sd.fitBody(sd.STAND_IN_BODY, {length: 6, width: 2.2, height: 2.5})
        comp.body = {description: truck, blocks: [engine]}
        expect(comp.bodyFit).toBe(null)
        // the body's bounds (the wheels left out; the steering wheel is inside the body)
        body.geometry.computeBoundingBox()
        const bb = body.geometry.boundingBox!
        const td = sd.fitBody(truck, {length: bb.max.z - bb.min.z, width: bb.max.x - bb.min.x, height: bb.max.y}), tc = sd.bodyCage(td)
        expect(comp.damage!.lattice.restPos).toEqual(sd.buildShellLattice({...sd.bodyLattice(td, tc.beams, tc.keyPoints, {totalMass: 800}).lattice, blocks: [engine]}).restPos)
        expect(comp.damage!.lattice.blocks).toEqual([engine])
    })

    test('a body provider overrides the shape fit and the component\'s body; it is given the fitted size in the lattice\'s frame and metres', () => {
        const ctx = setup()
        const {comp} = placedCar(ctx, 100, true)
        comp.body = {blocks: [engine], parts: [bumper]}
        const sizes: unknown[] = []
        const d = {...sd.STAND_IN_BODY, length: 4.0}, cage = sd.bodyCage(d)
        ctx.damage.bodyProvider = (_, context) => {
            sizes.push(context.size)
            return {lattice: sd.bodyLattice(d, cage.beams, cage.keyPoints, {totalMass: context.totalMass}).lattice}
        }
        ctx.ecp.start()
        expect(comp.bodyFit).toBe(null)
        const L = comp.damage!.lattice
        expect(L.restPos).toEqual(sd.buildShellLattice(sd.bodyLattice(d, cage.beams, cage.keyPoints).lattice).restPos)
        expect(L.blocks).toEqual([])
        expect(comp.damage!.parts.parts.length).toBe(0)
        // the body's meshes (no wheels) in the lattice's frame, in metres: 4.2 m along the car's forward (the model's +x)
        const size = sizes[0] as {length: number, width: number, height: number}
        expect(size.length).toBeCloseTo(4.2, 2)
        expect(size.width).toBeCloseTo(1.7, 1)
        // a null result: the component's own (the shape fit, its body on it)
        ctx.damage.bodyProvider = () => null
        ctx.ecp.stop()
        ctx.ecp.start()
        expect(comp.bodyFit).toBeTruthy()
        expect(comp.damage!.lattice.blocks).toEqual([engine])
    })
})
