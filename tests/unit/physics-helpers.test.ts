/**
 * The engine-neutral rules and helpers the physics plugins share (audit step 3, item 1): the body type and mass rules,
 * the joint target lookup and frames, the diagnostics (warn once, report once, guarded listeners).
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import {Object3D, Quaternion, Scene, Vector3} from 'three'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

/** A component on an object without the plugin (its plain fields; `object` is the component's getter). */
function on<T extends object>(Cls: new () => T, object: Object3D, state: Partial<T> = {}) {
    const c = new Cls() as any
    c._object = object
    Object.assign(c, state)
    return c as T
}

describe('PhysicsBodyComponent rules', () => {
    test('resolvedType: a dynamic body with mass 0 on a physicsMass 0 object is static', () => {
        const ground = new Object3D()
        ground.userData.physicsMass = 0
        expect(on(tp.PhysicsBodyComponent, ground).resolvedType()).toBe('static')
        expect(on(tp.PhysicsBodyComponent, ground, {mass: 5}).resolvedType()).toBe('dynamic')
        expect(on(tp.PhysicsBodyComponent, ground, {type: 'kinematic'}).resolvedType()).toBe('kinematic')
        expect(on(tp.PhysicsBodyComponent, new Object3D()).resolvedType()).toBe('dynamic')
    })

    test('resolvedMass: mass, else userData.physicsMass above 0, else 0', () => {
        const o = new Object3D()
        expect(on(tp.PhysicsBodyComponent, o).resolvedMass()).toBe(0)
        o.userData.physicsMass = 12
        expect(on(tp.PhysicsBodyComponent, o).resolvedMass()).toBe(12)
        expect(on(tp.PhysicsBodyComponent, o, {mass: 3}).resolvedMass()).toBe(3)
        expect(tp.PhysicsBodyComponent.NextPlayKeys).toContain('startAsleep')
        expect(tp.PhysicsColliderComponent.InPlaceKeys).toContain('friction')
        expect(tp.PhysicsColliderComponent.InPlaceKeys).not.toContain('shape')
    })
})

describe('joint helpers', () => {
    test('findTarget: targetObject while in the scene, else uuid, else name', () => {
        const scene = new Scene(), a = new Object3D(), b = new Object3D()
        b.name = 'door'
        scene.add(a, b)
        const j = on(tp.PhysicsJointComponent, a)
        expect(j.namesTarget).toBe(false)
        expect(j.findTarget(scene)).toBe(null)
        j.target = 'door'
        expect(j.namesTarget).toBe(true)
        expect(j.findTarget(scene)).toBe(b)
        j.target = b.uuid
        expect(j.findTarget(scene)).toBe(b)
        const loose = new Object3D()
        ;(j as any)._targetObject = loose
        expect(j.findTarget(scene)).toBe(null)
        scene.add(loose)
        expect(j.findTarget(scene)).toBe(loose)
    })

    test('physicsJointFrames: auto frame B is frame A in body B\'s frame, computed once', () => {
        const j = on(tp.PhysicsJointComponent, new Object3D(), {frameAPosition: [1, 0, 0]})
        const state = {frameB: null as any}
        const qa = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2)
        const {frameA, frameB} = tp.physicsJointFrames(j, state, {position: {x: 0, y: 0, z: 0}, quaternion: qa}, {position: {x: 0, y: 2, z: 0}, quaternion: {x: 0, y: 0, z: 0, w: 1}})
        expect(frameA.position.x).toBe(1)
        // frame A's origin in the world: (0, 0, -1); in body B's frame (at y 2): (0, -2, -1)
        expect(frameB.position.x).toBeCloseTo(0, 6)
        expect(frameB.position.y).toBeCloseTo(-2, 6)
        expect(frameB.position.z).toBeCloseTo(-1, 6)
        expect(state.frameB).toBe(frameB)
        // kept: a rebuilt joint gets the same frame B whatever the poses now
        expect(tp.physicsJointFrames(j, state, {position: {x: 5, y: 5, z: 5}, quaternion: {x: 0, y: 0, z: 0, w: 1}}, null).frameB).toBe(frameB)
        // without autoFrameB: the component's
        j.autoFrameB = false
        j.frameBPosition = [0, 3, 0]
        expect(tp.physicsJointFrames(j, {frameB: null}, {position: {x: 0, y: 0, z: 0}, quaternion: {x: 0, y: 0, z: 0, w: 1}}, null).frameB.position.y).toBe(3)
    })

    test('physicsJointTargetMissing: waits for a named target, warns once until it was found', () => {
        const j = on(tp.PhysicsJointComponent, new Object3D(), {target: 'gone'})
        const warn = vi.fn(), state = {resolved: false}
        expect(tp.physicsJointTargetMissing(j, state, null, warn, 'P')).toBe(true)
        expect(warn).toHaveBeenCalledTimes(1)
        expect(tp.physicsJointTargetMissing(j, state, new Object3D(), warn, 'P')).toBe(false)
        expect(state.resolved).toBe(true)
        // found once: a later absence waits without a warning (it was there, it may come back)
        expect(tp.physicsJointTargetMissing(j, state, null, warn, 'P')).toBe(true)
        expect(warn).toHaveBeenCalledTimes(1)
        expect(tp.physicsJointTargetMissing(on(tp.PhysicsJointComponent, new Object3D()), {resolved: false}, null, warn, 'P')).toBe(false)
    })
})

describe('PhysicsPluginDiagnostics', () => {
    test('warnOnce and report once per distinct message', () => {
        const d = new tp.PhysicsPluginDiagnostics('P', {})
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        d.warnOnce('k', 'a'); d.warnOnce('k', 'b'); d.warnOnce('j', 'c')
        d.report('x', new Error('1')); d.report('x', new Error('1')); d.report('x', new Error('2'))
        expect(warn).toHaveBeenCalledTimes(2)
        expect(error).toHaveBeenCalledTimes(2)
        expect(error.mock.calls[0][0]).toBe('P: x')
        warn.mockRestore(); error.mockRestore()
    })

    test('wrap: physics event listeners guarded (one wrapper each, owner as this); others as they are', () => {
        const owner = {}
        const d = new tp.PhysicsPluginDiagnostics('P', owner)
        const seen: unknown[] = []
        const throwing = function(this: unknown) { seen.push(this); throw new Error('boom') }
        const w = d.wrap('step', throwing)
        expect(w).not.toBe(throwing)
        expect(d.wrap('step', throwing)).toBe(w)
        expect(d.added('step', throwing)).toBe(w)
        // the same function on an unguarded type was added as it is
        expect(d.added('serialize', throwing)).toBe(throwing)
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        expect(() => (w as any)({type: 'step'})).not.toThrow()
        expect(error).toHaveBeenCalledTimes(1)
        error.mockRestore()
        expect(seen[0]).toBe(owner)
        const other = () => undefined
        expect(d.wrap('dispose', other)).toBe(other)
        expect(d.added('dispose', other)).toBe(other)
    })
})

describe('PhysicsComponentIndex', () => {
    test('a body owns the colliders on its object and below, down to a nested body, in start order', () => {
        const root = new Object3D(), child = new Object3D(), nested = new Object3D(), deep = new Object3D(), above = new Object3D()
        above.add(root); root.add(child); root.add(nested); nested.add(deep)
        const body = on(tp.PhysicsBodyComponent, root), inner = on(tp.PhysicsBodyComponent, nested)
        // the nested body is found through the EntityComponentPlugin's object map
        tp.EntityComponentPlugin.ObjectToComponents.set(nested as any, [inner])
        const cRoot = on(tp.PhysicsColliderComponent, root), cChild = on(tp.PhysicsColliderComponent, child)
        const cDeep = on(tp.PhysicsColliderComponent, deep), cAbove = on(tp.PhysicsColliderComponent, above)
        const index = new tp.PhysicsComponentIndex()
        expect(index.empty).toBe(true)
        for (const c of [cChild, cDeep, cRoot, cAbove, body, inner]) expect(index.add(c)).toBe(true)
        expect(index.add(cRoot)).toBe(false)
        expect(index.empty).toBe(false)
        expect(index.bodies.size).toBe(2)
        // start order (cChild before cRoot), not the nested body's
        expect(index.ownColliders(body)).toEqual([cChild, cRoot])
        expect(index.ownColliders(inner)).toEqual([cDeep])
        // around root: its subtree (nested included) and above it up to the nearest body
        expect(new Set(index.collidersAround(root))).toEqual(new Set([cRoot, cChild, cDeep, cAbove]))
        expect(index.collidersOn(root)).toEqual([cRoot])
        expect(index.remove(cRoot)).toBe(true)
        expect(index.remove(cRoot)).toBe(false)
        expect(index.collidersOn(root)).toBeUndefined()
        expect(index.has(cRoot)).toBe(false)
        index.clear()
        expect(index.empty).toBe(true)
        tp.EntityComponentPlugin.ObjectToComponents.delete(nested as any)
    })
})

describe('PhysicsPairTracker', () => {
    /** A collider info on an object of its own (its own body). */
    const info = (name: string, state: Record<string, unknown> = {}) => {
        const object = Object.assign(new Object3D(), {name})
        return {id: ++infoIds, live: 1, object, bodyObject: object, sensor: false, contactEvents: true, hitEvents: false, ...state} as any
    }
    let infoIds = 0
    const label = (e: any) => e.type + ' ' + ('sensor' in e ? e.sensor.name + '>' + e.otherCollider.name : e.colliderA.name + e.colliderB.name)
    const tracker = (options?: {sensorFirst?: boolean}, onEmit?: (e: any) => void) => {
        const out: string[] = []
        const t = new tp.PhysicsPairTracker((e: any) => {
            out.push(label(e))
            onEmit?.(e)
        }, options)
        return {t, out}
    }

    test('a collider removed by a listener of a delivered begin, its hit still queued: the hit is dropped and the end comes', () => {
        const a = info('a', {hitEvents: true}), b = info('b')
        let t: any = null
        const {t: tr, out} = tracker(undefined, e => { if (e.type === 'colliderTouchBegin') t.endInfo(a) })
        t = tr
        const pair = t.begin(a, b, false)!
        t.queue({type: 'hit', colliderA: a.object, colliderB: b.object, objectA: a.object, objectB: b.object} as any, pair.id)
        t.dispatchQueued()
        // the begin was delivered: its end comes; the hit queued after it is dropped
        expect(out).toEqual(['touchBegin ab', 'colliderTouchBegin ab', 'colliderTouchEnd ab', 'touchEnd ab'])
    })

    test('a pair begins once, counts its contacts and ends with the last; the body events come around it', () => {
        const {t, out} = tracker()
        const a = info('a'), b = info('b')
        const pair = t.begin(a, b, false)!
        expect(pair.id).toBe(t.pairId(b, a))
        expect(t.get(pair.id)).toBe(pair)
        t.addContact(pair)
        expect(pair.count).toBe(2)
        expect(t.removeContact(pair)).toBe(false)
        expect(out).toEqual([])
        t.dispatchQueued()
        expect(out).toEqual(['touchBegin ab', 'colliderTouchBegin ab'])
        expect(t.removeContact(pair)).toBe(true)
        expect(t.pairs.size).toBe(0)
        t.dispatchQueued()
        expect(out.slice(2)).toEqual(['colliderTouchEnd ab', 'touchEnd ab'])
        // a hit collider's pair is tracked without begin or end; a pair nothing reports is not
        const h = info('h', {contactEvents: false, hitEvents: true}), q = info('q', {contactEvents: false})
        const hits = t.begin(h, q, false)!
        expect(hits.touch).toBe(false)
        expect(t.begin(q, info('r', {contactEvents: false}), false)).toBe(null)
        t.end(hits)
        t.dispatchQueued()
        expect(out.length).toBe(4)
    })

    test('a sensor pair: sensorFirst keeps the sensor as a and names it at the end; else the order is kept', () => {
        const o = info('o'), s = info('s', {sensor: true})
        const first = tracker({sensorFirst: true})
        const p1 = first.t.begin(o, s, true)!
        expect([p1.a, p1.b, p1.sensor, p1.touch]).toEqual([s, o, true, false])
        // rebuilt as a solid since: the exit still names the collider that entered as the sensor
        s.sensor = false
        first.t.end(p1)
        first.t.dispatchQueued()
        expect(first.out).toEqual(['sensorEnter s>o', 'colliderSensorEnter s>o', 'colliderSensorExit s>o', 'sensorExit s>o'])
        s.sensor = true
        const kept = tracker()
        const p2 = kept.t.begin(o, s, true)!
        expect([p2.a, p2.b]).toEqual([o, s])
        kept.t.end(p2)
        kept.t.dispatchQueued()
        expect(kept.out).toEqual(['sensorEnter s>o', 'colliderSensorEnter s>o', 'colliderSensorExit s>o', 'sensorExit s>o'])
    })

    test('endInfo while dispatching: a removed collider\'s queued events are dropped, no end for a begin nobody saw', () => {
        const a = info('a'), b = info('b'), c = info('c', {hitEvents: true})
        let removed = false
        const {t, out} = tracker({}, e => {
            if (removed || e.type !== 'colliderTouchBegin') return
            removed = true
            t.endInfo(c) // its begin and hit are still queued: dropped, no end
            t.endInfo(b) // its begin was dispatched: it ends now
        })
        const ab = t.begin(a, b, false)!, ac = t.begin(a, c, false)!
        t.queue({type: 'hit', objectA: a.object, objectB: c.object, colliderA: a.object, colliderB: c.object} as any, ac.id)
        expect(ab.id).not.toBe(ac.id)
        t.dispatchQueued()
        expect(out).toEqual(['touchBegin ab', 'colliderTouchBegin ab', 'colliderTouchEnd ab', 'touchEnd ab'])
        expect(t.pairs.size).toBe(0)
        // outside a dispatch an end is sent at once
        const ab2 = t.begin(a, b, false)!
        t.dispatchQueued()
        t.endInfo(a)
        expect(out.slice(4)).toEqual(['touchBegin ab', 'colliderTouchBegin ab', 'colliderTouchEnd ab', 'touchEnd ab'])
        expect(t.get(ab2.id)).toBeUndefined()
    })

    test('suspects: carried on by a contact in the next step, else they end after it', () => {
        const {t, out} = tracker()
        const a = info('a'), b = info('b'), c = info('c')
        const ab = t.begin(a, b, false)!, ac = t.begin(a, c, false)!
        t.addContact(ac)
        t.dispatchQueued()
        out.length = 0
        // a rebuilt: its contacts are let go without an end
        expect(t.releaseContact(ab)).toBe(true)
        expect(t.releaseContact(ac)).toBe(false)
        expect(t.releaseContact(ac)).toBe(true)
        expect(t.hasSuspects).toBe(true)
        t.addContact(ab) // still touching b
        t.endSuspects()
        expect(t.hasSuspects).toBe(false)
        t.dispatchQueued()
        expect(out).toEqual(['colliderTouchEnd ac', 'touchEnd ac'])
        expect(t.get(ab.id)).toBe(ab)
        // one contact per pair (Rapier): carry
        t.suspect(ab)
        t.carry(ab)
        t.endSuspects()
        expect(t.get(ab.id)).toBe(ab)
    })

    test('a collider left without engine colliders ends its touches in settle, unless built again by then', () => {
        const {t, out} = tracker()
        const a = info('a', {hitEvents: true}), b = info('b')
        t.updateHits(a)
        expect(t.hitInfos.has(a)).toBe(true)
        t.begin(a, b, false)
        t.dispatchQueued()
        out.length = 0
        a.live = 0
        t.emptied(a)
        expect(t.hitInfos.has(a)).toBe(false)
        a.live = 1
        t.built(a)
        t.updateHits(a)
        t.settle()
        expect(t.pairs.size).toBe(1)
        expect(t.hitInfos.has(a)).toBe(true)
        a.live = 0
        t.emptied(a)
        t.settle()
        expect(out).toEqual(['colliderTouchEnd ab', 'touchEnd ab'])
        expect(t.pairs.size).toBe(0)
        t.clear()
    })
})
