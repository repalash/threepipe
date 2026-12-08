/**
 * EntityComponentPlugin's frame loop: components run by their class's ExecutionOrder (the same value in the order they
 * were added) in start, preFrame and update, and in reverse in stop; a hook a component doesn't override is passed over;
 * a hook returning true asks for a render; update runs only while the plugin plays; an error in one component doesn't
 * stop the others.
 */
import {beforeAll, describe, expect, test, vi} from 'vitest'
import {EventDispatcher, Object3D, Scene} from 'three'

let tp: typeof import('threepipe')
beforeAll(async() => { tp = await import('threepipe') })

function setup(running: boolean) {
    const scene = new Scene()
    const objects: Object3D[] = []
    let frameCallback: ((e: any) => void) | undefined
    const viewer = new EventDispatcher() as any
    Object.assign(viewer, {
        scene, plugins: {}, getPlugin: () => undefined, renderEnabled: true, setDirty: vi.fn(), renderManager: {resetShadows: vi.fn()},
        object3dManager: Object.assign(new EventDispatcher(), {getObjects: () => objects}),
        on: (_: string, l: {callback: (e: any) => void}) => { frameCallback = l.callback; return () => undefined },
    })
    const ecp = new tp.EntityComponentPlugin(running)
    ecp.onAdded(viewer)
    const add = () => {
        const o = new Object3D()
        scene.add(o)
        objects.push(o)
        viewer.object3dManager.dispatchEvent({type: 'objectAdd', object: o})
        return o
    }
    const frame = (delta = 0.016) => frameCallback!({type: 'preFrame', deltaTime: 16, time: 0, timeline: {delta}})
    return {ecp, viewer, add, frame}
}

function loggingClasses(log: string[]) {
    const make = (name: string, order: number) => class extends tp.Object3DComponent {
        static ComponentType = 'FrameTest' + name
        static ExecutionOrder = order
        tag = name
        start() { log.push('start ' + this.tag) }
        stop() { log.push('stop ' + this.tag) }
        preFrame() { log.push('preFrame ' + this.tag) }
        update() { log.push('update ' + this.tag) }
    }
    return {Early: make('Early', -10), Mid: make('Mid', 0), Late: make('Late', 5)}
}

describe('EntityComponentPlugin frame loop', () => {
    test('components run by ExecutionOrder, the same order in the order they were added; stop in reverse', () => {
        const log: string[] = []
        const {Early, Mid, Late} = loggingClasses(log)
        const {ecp, add, frame} = setup(false)
        ecp.addComponent(add() as any, Late)
        const m1 = ecp.addComponent(add() as any, Mid).component
        ecp.addComponent(add() as any, Early)
        const m2 = ecp.addComponent(add() as any, Mid).component
        m1.tag = 'Mid1'
        m2.tag = 'Mid2'
        ecp.start()
        frame()
        ecp.stop()
        const order = ['Early', 'Mid1', 'Mid2', 'Late']
        expect(log).toEqual([
            ...order.map(n => 'start ' + n),
            ...order.map(n => 'preFrame ' + n),
            ...order.map(n => 'update ' + n),
            // stop in reverse: teardown mirrors setup
            ...[...order].reverse().map(n => 'stop ' + n),
        ])
    })

    test('the order follows adds and removals between frames', () => {
        const log: string[] = []
        const {Early, Mid} = loggingClasses(log)
        const {ecp, add, frame} = setup(true)
        const o = add()
        const mid = ecp.addComponent(o as any, Mid).component
        frame()
        // added after: runs before by its order
        ecp.addComponent(add() as any, Early)
        log.length = 0
        frame()
        expect(log).toEqual(['preFrame Early', 'preFrame Mid', 'update Early', 'update Mid'])
        ecp.removeComponent(o as any, mid.uuid)
        log.length = 0
        frame()
        expect(log).toEqual(['preFrame Early', 'update Early'])
    })

    test('a component removed or added in preFrame gets no update or its update in the same frame', () => {
        const log: string[] = []
        const {Mid, Late} = loggingClasses(log)
        const {ecp, add, frame} = setup(true)
        const victimObject = add()
        const victim = ecp.addComponent(victimObject as any, Late).component
        const spawnAt = add()
        class Changer extends tp.Object3DComponent {
            static ComponentType = 'FrameTestChanger'
            static ExecutionOrder = -100
            preFrame() {
                ecp.removeComponent(victimObject as any, victim.uuid)
                ecp.addComponent(spawnAt as any, Mid)
            }
        }
        ecp.addComponent(add() as any, Changer)
        log.length = 0
        frame()
        // the victim stopped and gets no hook after it (not even the rest of this preFrame pass); the new one updates
        // this frame
        expect(log).toEqual(['stop Late', 'start Mid', 'update Mid'])
    })

    test('hooks a component does not override are passed over; a hook set on the instance runs', () => {
        const {ecp, viewer, add, frame} = setup(true)
        class Idle extends tp.Object3DComponent {static ComponentType = 'FrameTestIdle'}
        const idle = ecp.addComponent(add() as any, Idle).component
        const base = vi.spyOn(tp.Object3DComponent.prototype, 'update')
        frame()
        expect(base).not.toHaveBeenCalled()
        base.mockRestore()
        expect(viewer.setDirty).not.toHaveBeenCalled()
        const update = vi.fn(() => true)
        idle.update = update
        frame()
        expect(update).toHaveBeenCalledTimes(1)
        // returned true: a render
        expect(viewer.setDirty).toHaveBeenCalledWith(ecp)
    })

    test('update runs only while playing and the timeline moves; preFrame runs in edit mode too', () => {
        const log: string[] = []
        const {Mid} = loggingClasses(log)
        const {ecp, add, frame} = setup(false)
        ecp.addComponent(add() as any, Mid)
        frame()
        ecp.start()
        frame(0)
        expect(log).toEqual(['preFrame Mid', 'start Mid', 'preFrame Mid'])
    })

    test('an error in one component does not stop the others', () => {
        const log: string[] = []
        const {Late} = loggingClasses(log)
        const {ecp, add, frame} = setup(true)
        class Broken extends tp.Object3DComponent {
            static ComponentType = 'FrameTestBroken'
            update(): boolean { throw new Error('broken') }
        }
        ecp.addComponent(add() as any, Broken)
        ecp.addComponent(add() as any, Late)
        log.length = 0
        const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        frame()
        expect(error).toHaveBeenCalled()
        error.mockRestore()
        expect(log).toEqual(['preFrame Late', 'update Late'])
    })
})
