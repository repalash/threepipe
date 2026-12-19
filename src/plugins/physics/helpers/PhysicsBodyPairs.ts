import type {PhysicsEvent, PhysicsSensorEvent, PhysicsTouchEvent} from '../types'

/**
 * Body-level touch and sensor events from collider-pair ones, for physics plugins (as Godot's `body_entered` from
 * `body_shape_entered`). A plugin queues the collider pairs' events (`colliderTouchBegin`, `colliderTouchEnd`,
 * `colliderSensorEnter`, `colliderSensorExit`) and dispatches each through {@link dispatch}, which counts the live
 * collider pairs of each body pair and sends `touchBegin` (or `sensorEnter`) before the pair that begins a body pair
 * and `touchEnd` (or `sensorExit`) after the one that ends it. Counting at dispatch, a collider pair's events the plugin
 * drops before they are dispatched (a collider removed by a listener) are never counted.
 *
 * A touch's body pair is the two bodies' objects; a sensor's is the sensor collider and the other body (a body with two
 * colliders enters a sensor once).
 */
export class PhysicsBodyPairs {
    private readonly _counts = new Map<string, number>()
    /** Events dispatched by a listener while one is delivered: sent after it, in order. */
    private readonly _later: [PhysicsEvent, (e: PhysicsEvent) => void][] = []
    private _delivering = false

    /**
     * Dispatches `e` through `emit`, with the body pair's begin before it or its end after it. Called again from a
     * listener (a collider removed in a `sensorEnter` handler ends its pairs at once), the new event waits until the
     * current one and its body event are delivered: a collider's listeners never get its begin after its end.
     */
    dispatch(e: PhysicsEvent, emit: (e: PhysicsEvent) => void) {
        if (this._delivering) {
            this._later.push([e, emit])
            return
        }
        this._delivering = true
        try {
            this._deliver(e, emit)
            // an array iterator sees what a listener pushes while it runs
            for (const [later, laterEmit] of this._later) this._deliver(later, laterEmit)
        } finally {
            this._later.length = 0
            this._delivering = false
        }
    }

    private _deliver(e: PhysicsEvent, emit: (e: PhysicsEvent) => void) {
        switch (e.type) {
        case 'colliderTouchBegin':
        case 'colliderSensorEnter': {
            const key = pairKey(e)
            const n = (this._counts.get(key) ?? 0) + 1
            this._counts.set(key, n)
            if (n === 1) emit(bodyEvent(e, key))
            emit(e)
            return
        }
        case 'colliderTouchEnd':
        case 'colliderSensorExit': {
            emit(e)
            const key = pairKey(e)
            const n = this._counts.get(key)
            // an end without a counted begin (its begin was dropped): no body event
            if (n === undefined) return
            if (n > 1) {
                this._counts.set(key, n - 1)
                return
            }
            this._counts.delete(key)
            emit(bodyEvent(e, key))
            return
        }
        default:
            emit(e)
        }
    }

    /** Body pairs with a live collider pair. */
    get size() {
        return this._counts.size
    }

    /** Forgets every body pair (the plugin cleared its collider pairs without ending them). */
    clear() {
        this._counts.clear()
        this._later.length = 0
    }
}

function pairKey(e: PhysicsTouchEvent | PhysicsSensorEvent) {
    if ('sensor' in e) return 's:' + e.sensor.uuid + ':' + e.other.uuid
    const a = e.objectA.uuid, b = e.objectB.uuid
    return a < b ? 't:' + a + ':' + b : 't:' + b + ':' + a
}

const bodyTypes = {
    colliderTouchBegin: 'touchBegin', colliderTouchEnd: 'touchEnd',
    colliderSensorEnter: 'sensorEnter', colliderSensorExit: 'sensorExit',
} as const

function bodyEvent(e: PhysicsTouchEvent | PhysicsSensorEvent, pairId: string): PhysicsEvent {
    return {...e, type: bodyTypes[e.type as keyof typeof bodyTypes], pairId} as PhysicsEvent
}
