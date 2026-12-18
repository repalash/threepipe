import type {IObject3D} from '../../../core'
import {EntityComponentPlugin} from '../../extras/EntityComponentPlugin'
import type {PhysicsEvent} from '../types'

const handlers = {
    touchBegin: 'onTouchBegin', touchEnd: 'onTouchEnd',
    colliderTouchBegin: 'onColliderTouchBegin', colliderTouchEnd: 'onColliderTouchEnd',
    sensorEnter: 'onSensorEnter', sensorExit: 'onSensorExit',
    colliderSensorEnter: 'onColliderSensorEnter', colliderSensorExit: 'onColliderSensorExit',
    hit: 'onHit', jointBreak: 'onJointBreak',
} as const

/**
 * Dispatches a physics event to the components of the objects it names (EntityComponentPlugin.ObjectDispatch), each
 * with the other side:
 * - body events (`onTouchBegin`, `onTouchEnd`) to the two bodies' objects, with the other body's;
 * - `onSensorEnter`, `onSensorExit` to the sensor's object (and its body's when it differs) with the other body's, and to
 *   the other body's object with the sensor's;
 * - collider events (`onColliderTouchBegin`, ..., `onColliderSensorExit`) to the two colliders' objects, with the other
 *   collider's;
 * - `onHit` to both colliders' objects and their bodies' objects when they differ, with the other body's;
 * - `onJointBreak` to the joint's object and its target, each with the other (null for the world).
 *
 * For physics plugins, after they dispatched it on themselves.
 */
export function dispatchPhysicsEvent(e: PhysicsEvent) {
    const fn = handlers[e.type]
    const call = (o: IObject3D, other: IObject3D | null) =>
        (EntityComponentPlugin.ObjectDispatch as (o: IObject3D, t: string, ...a: unknown[]) => unknown)(o, fn, e, other)
    switch (e.type) {
    case 'jointBreak':
        call(e.object, e.target)
        if (e.target) call(e.target, e.object)
        return
    case 'sensorEnter':
    case 'sensorExit':
        call(e.sensor, e.other)
        if (e.sensorBody !== e.sensor) call(e.sensorBody, e.other)
        call(e.other, e.sensor)
        return
    case 'colliderSensorEnter':
    case 'colliderSensorExit':
        call(e.sensor, e.otherCollider)
        call(e.otherCollider, e.sensor)
        return
    case 'touchBegin':
    case 'touchEnd':
        call(e.objectA, e.objectB)
        call(e.objectB, e.objectA)
        return
    case 'colliderTouchBegin':
    case 'colliderTouchEnd':
        call(e.colliderA, e.colliderB)
        call(e.colliderB, e.colliderA)
        return
    case 'hit':
        call(e.colliderA, e.objectB)
        if (e.objectA !== e.colliderA) call(e.objectA, e.objectB)
        call(e.colliderB, e.objectA)
        if (e.objectB !== e.colliderB) call(e.objectB, e.objectA)
        return
    }
}
