import type {IObject3D} from '../../../core'
import {EntityComponentPlugin} from '../../extras/EntityComponentPlugin'
import type {PhysicsEvent, PhysicsHitEvent, PhysicsTouchEvent} from '../types'

/**
 * Dispatches a physics event to the components of the objects it names (EntityComponentPlugin.ObjectDispatch):
 * `onTouchBegin`, `onTouchEnd`, `onHit` with the other body's object, `onSensorEnter` and `onSensorExit` with the other
 * collider's object. Both colliders' objects get it, and their bodies' objects when they differ. `onJointBreak` goes to
 * the joint's object and its target, each with the other (null for the world). For physics plugins, after they
 * dispatched it on themselves.
 */
export function dispatchPhysicsEvent(e: PhysicsEvent) {
    const call = (o: IObject3D, fn: string, other: IObject3D | null) =>
        (EntityComponentPlugin.ObjectDispatch as (o: IObject3D, t: string, ...a: unknown[]) => unknown)(o, fn, e, other)
    if (e.type === 'jointBreak') {
        call(e.object, 'onJointBreak', e.target)
        if (e.target) call(e.target, 'onJointBreak', e.object)
        return
    }
    if (e.type === 'sensorEnter' || e.type === 'sensorExit') {
        const fn = e.type === 'sensorEnter' ? 'onSensorEnter' : 'onSensorExit'
        call(e.sensor, fn, e.other)
        if (e.sensorBody !== e.sensor) call(e.sensorBody, fn, e.other)
        call(e.other, fn, e.sensor)
        if (e.otherBody !== e.other) call(e.otherBody, fn, e.sensor)
        return
    }
    const t = e as PhysicsTouchEvent | PhysicsHitEvent
    const fn = t.type === 'hit' ? 'onHit' : t.type === 'touchBegin' ? 'onTouchBegin' : 'onTouchEnd'
    call(t.colliderA, fn, t.objectB)
    if (t.objectA !== t.colliderA) call(t.objectA, fn, t.objectB)
    call(t.colliderB, fn, t.objectA)
    if (t.objectB !== t.colliderB) call(t.objectB, fn, t.objectA)
}
