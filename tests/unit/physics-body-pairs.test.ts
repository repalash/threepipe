/**
 * PhysicsBodyPairs: body-level touch and sensor events from the collider pairs' as the plugin dispatches them.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {Object3D} from 'three'

let tp: typeof import('threepipe')
beforeAll(async() => {
    tp = await import('threepipe')
})

const named = (name: string) => Object.assign(new Object3D(), {name}) as any

describe('PhysicsBodyPairs', () => {
    const ground = named('ground'), body = named('body'), a = named('a'), b = named('b'), sensor = named('sensor')
    const touch = (type: string, collider: any) => ({type, objectA: body, objectB: ground, colliderA: collider, colliderB: ground, pairId: collider.name}) as any
    const inSensor = (type: string, collider: any) => ({type, sensor, sensorBody: sensor, other: body, otherCollider: collider, pairId: collider.name}) as any
    const run = (events: any[]) => {
        const pairs = new tp.PhysicsBodyPairs(), out: string[] = []
        for (const e of events) pairs.dispatch(e, x => out.push(x.type + ':' + ('otherCollider' in x ? x.otherCollider.name : x.colliderA.name)))
        return {out, pairs}
    }

    test('a body pair begins before its first collider pair and ends after its last', () => {
        const {out, pairs} = run([touch('colliderTouchBegin', a), touch('colliderTouchBegin', b), touch('colliderTouchEnd', a), touch('colliderTouchEnd', b)])
        expect(out).toEqual(['touchBegin:a', 'colliderTouchBegin:a', 'colliderTouchBegin:b', 'colliderTouchEnd:a', 'colliderTouchEnd:b', 'touchEnd:b'])
        expect(pairs.size).toBe(0)
    })

    test('a sensor counts per body: one enter and one exit for two colliders', () => {
        const {out} = run([inSensor('colliderSensorEnter', a), inSensor('colliderSensorEnter', b), inSensor('colliderSensorExit', b), inSensor('colliderSensorExit', a)])
        expect(out).toEqual(['sensorEnter:a', 'colliderSensorEnter:a', 'colliderSensorEnter:b', 'colliderSensorExit:b', 'colliderSensorExit:a', 'sensorExit:a'])
    })

    test('an end whose begin was never dispatched gives no body event; other events pass through', () => {
        const {out} = run([touch('colliderTouchEnd', a), {type: 'hit', colliderA: a} as any])
        expect(out).toEqual(['colliderTouchEnd:a', 'hit:a'])
    })

    test('an end dispatched by a listener of the begin waits until the begin is delivered (the order stays begin, end)', () => {
        const pairs = new tp.PhysicsBodyPairs(), out: string[] = []
        const emit = (x: any) => {
            out.push(x.type)
            // the sensor removed by a listener of the body's enter: the plugin ends its pairs at once
            if (x.type === 'sensorEnter') pairs.dispatch(inSensor('colliderSensorExit', a), emit)
        }
        pairs.dispatch(inSensor('colliderSensorEnter', a), emit)
        expect(out).toEqual(['sensorEnter', 'colliderSensorEnter', 'colliderSensorExit', 'sensorExit'])
        expect(pairs.size).toBe(0)
    })

    test('the body pair key does not depend on which body is A', () => {
        const pairs = new tp.PhysicsBodyPairs(), out: string[] = []
        pairs.dispatch(touch('colliderTouchBegin', a), x => out.push(x.type))
        pairs.dispatch({...touch('colliderTouchBegin', b), objectA: ground, objectB: body}, x => out.push(x.type))
        expect(out).toEqual(['touchBegin', 'colliderTouchBegin', 'colliderTouchBegin'])
        pairs.clear()
        expect(pairs.size).toBe(0)
    })
})
