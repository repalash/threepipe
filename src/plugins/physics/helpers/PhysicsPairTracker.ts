import type {IObject3D} from '../../../core'
import type {PhysicsEvent, PhysicsSensorEvent, PhysicsTouchEvent} from '../types'
import {PhysicsBodyPairs} from './PhysicsBodyPairs'

/**
 * What {@link PhysicsPairTracker} reads of a collider: one per collider component (or fallback / character collider),
 * kept by the engine while its engine colliders are rebuilt, so the pairs it is in carry on over a rebuild.
 */
export interface PhysicsPairInfo {
    /** Stable id, for the pair ids. */
    readonly id: number
    /** Its live engine colliders (Rapier colliders, cannon shapes; 0: gone or being rebuilt). */
    live: number
    /** The collider's object. */
    object: IObject3D
    /** Its body's object (the collider's own for a collider without a body). */
    bodyObject: IObject3D
    sensor: boolean
    contactEvents: boolean
    hitEvents: boolean
}

/** An active touch or overlap (or a contact of a hit collider), kept so its end can be reported when a collider is removed. */
export interface PhysicsActivePair<Info extends PhysicsPairInfo = PhysicsPairInfo> {
    readonly id: string
    readonly a: Info
    readonly b: Info
    /** The engine contacts holding it (cannon: shape pairs, a capsule is three shapes; Rapier: 1): the colliders touch while it is above 0. */
    count: number
    /** The contacts a caller holds on it (see {@link PhysicsPairTracker.hold}): it touches while this or `count` is above 0. */
    held: number
    readonly sensor: boolean
    /** A touch (a collider of the pair has contact events); else a pair of a hit collider, without begin or end. */
    readonly touch: boolean
}

export interface PhysicsPairTrackerOptions {
    /**
     * A sensor pair keeps its sensor as `a`, and its end names that collider as the sensor even if its `sensor` changed
     * since (Rapier). Else the pair keeps the engine's order and the end picks the sensor by the infos' `sensor` now
     * (cannon).
     */
    sensorFirst?: boolean
}

/**
 * The engine-neutral touch and sensor bookkeeping of a physics plugin: the collider pairs active now, the "suspect"
 * pairs of rebuilt colliders, the step's event queue (dispatched after the step through {@link PhysicsBodyPairs}, which
 * adds the body-level events), the end of a removed collider's pairs, and the colliders with hit events.
 *
 * The engine feeds it its contacts (`begin`, `addContact`, `removeContact`, `end`...) and queues the events it makes
 * itself (a hit, with its point and normal; a joint break); the pair ids, the event objects, the sensor order and the
 * drop rules live here.
 */
export class PhysicsPairTracker<Info extends PhysicsPairInfo = PhysicsPairInfo> {
    /** The events of the step, dispatched after it, and each one's pair id (see {@link endInfo}). */
    private readonly _events: PhysicsEvent[] = []
    private readonly _eventPairs: string[] = []
    /** The index of the event being dispatched (-1: none). */
    private _dispatching = -1
    private readonly _pairs = new Map<string, PhysicsActivePair<Info>>()
    /** Pairs of a collider that was rebuilt: carried on by a begin in the next step, else they end after it. */
    private readonly _suspects = new Set<PhysicsActivePair<Info>>()
    /** Live colliders with hit events (the engine reads the velocities before a step while there are any). */
    private readonly _hitInfos = new Set<Info>()
    /** Infos left without an engine collider by the last change: their touches end in {@link settle}, unless rebuilt by then. */
    private readonly _pendingEnd = new Set<Info>()
    /** Body-level touch and sensor events around the collider pairs' (see PhysicsBodyPairs). */
    private readonly _bodyPairs = new PhysicsBodyPairs()
    private readonly _sensorFirst: boolean

    /** @param emit sends an event (the plugin's dispatchEvent, then dispatchPhysicsEvent). */
    constructor(private readonly _emit: (e: PhysicsEvent) => void, options: PhysicsPairTrackerOptions = {}) {
        this._sensorFirst = options.sensorFirst ?? false
    }

    // ---------- pairs ----------

    /** The active pairs, by pair id. */
    get pairs(): ReadonlyMap<string, PhysicsActivePair<Info>> { return this._pairs }

    /** Live colliders with hit events. */
    get hitInfos(): ReadonlySet<Info> { return this._hitInfos }

    /** Some pairs are suspects ({@link endSuspects} has work). */
    get hasSuspects() { return this._suspects.size > 0 }

    pairId(a: Info, b: Info) {
        return a.id < b.id ? a.id + ':' + b.id : b.id + ':' + a.id
    }

    get(id: string) {
        return this._pairs.get(id)
    }

    /**
     * A new pair (one engine contact) and its begin queued (a sensor's enter, else a touch's begin when a collider has
     * contact events). Null when nothing reports it: not a sensor, no contact and no hit events. The engine queues the
     * pair's hit after this.
     */
    begin(a: Info, b: Info, sensor: boolean): PhysicsActivePair<Info> | null {
        const id = this.pairId(a, b)
        if (sensor) {
            const s = a.sensor ? a : b, o = a.sensor ? b : a
            const pair = this._sensorFirst ? {id, a: s, b: o, count: 1, held: 0, sensor, touch: false} : {id, a, b, count: 1, held: 0, sensor, touch: false}
            this._pairs.set(id, pair)
            this.queue(sensorEvent('colliderSensorEnter', s, o, id), id)
            return pair
        }
        const touch = a.contactEvents || b.contactEvents
        if (!touch && !a.hitEvents && !b.hitEvents) return null
        const pair = {id, a, b, count: 1, held: 0, sensor, touch}
        this._pairs.set(id, pair)
        if (touch) this.queue(touchEvent('colliderTouchBegin', a, b, id), id)
        return pair
    }

    /** Another engine contact of colliders already touching, or a rebuilt collider's: it goes on. */
    addContact(pair: PhysicsActivePair<Info>) {
        pair.count++
        this._suspects.delete(pair)
    }

    /**
     * The engine reports the colliders touching while the pair is known (an engine with one contact per collider pair:
     * a rebuilt collider still touching, or a pair a caller holds): it goes on, no new begin.
     */
    carry(pair: PhysicsActivePair<Info>) {
        this._suspects.delete(pair)
        if (pair.count <= 0) pair.count = 1
    }

    /** An engine contact stopped: the pair ends (queued) with its last, unless a caller holds it. True when it ended. */
    removeContact(pair: PhysicsActivePair<Info>) {
        if (--pair.count > 0) return false
        pair.count = 0
        if (pair.held > 0) return false
        this.end(pair)
        return true
    }

    /**
     * The engine's contact of the pair stopped (an engine with one contact per collider pair): it ends, unless a caller
     * holds it (then it ends with the last release).
     */
    engineEnd(pair: PhysicsActivePair<Info>) {
        pair.count = 0
        if (pair.held > 0) return
        this.end(pair)
    }

    /**
     * A contact the engine doesn't see but that holds (a helper package that solves it itself: a crush that turns the
     * engine's contact off): counted with the engine's. A new pair begins (its begin queued; null when nothing reports
     * it, see {@link begin}); a known one goes on. Each hold needs its {@link unhold}, or goes with its collider (see
     * {@link emptied}).
     */
    hold(a: Info, b: Info): PhysicsActivePair<Info> | null {
        const pair = this._pairs.get(this.pairId(a, b))
        if (pair) {
            pair.held++
            this._suspects.delete(pair)
            return pair
        }
        const begun = this.begin(a, b, false)
        if (begun) { begun.count = 0; begun.held = 1 }
        return begun
    }

    /** Releases a {@link hold}: the pair ends (queued) when neither the engine nor another hold keeps it. True when it ended. */
    unhold(pair: PhysicsActivePair<Info>) {
        if (pair.held <= 0) return false
        if (--pair.held > 0 || pair.count > 0) return false
        this.end(pair)
        return true
    }

    /**
     * An engine contact let go without an end (its collider is rebuilt or removed): with its last, the pair is a suspect.
     * True then (the engine wakes the pair's bodies, so the next step sees whether they still touch).
     */
    releaseContact(pair: PhysicsActivePair<Info>) {
        if (--pair.count > 0) return false
        pair.count = 0
        // a held pair goes on (its hold ends it)
        if (pair.held > 0) return false
        this.suspect(pair)
        return true
    }

    /** The pair ends (its end queued, null for a pair of a hit collider without contact events). */
    end(pair: PhysicsActivePair<Info>) {
        this._pairs.delete(pair.id)
        this._suspects.delete(pair)
        const end = this._endEvent(pair)
        if (end) this.queue(end, pair.id)
    }

    /** A pair of a rebuilt collider: carried on by a begin (or {@link carry}) in the next step, else it ends after it. */
    suspect(pair: PhysicsActivePair<Info>) {
        this._suspects.add(pair)
    }

    /** After the step's contacts: the pairs of rebuilt colliders that did not begin again in it stopped touching. */
    endSuspects() {
        if (!this._suspects.size) return
        for (const pair of this._suspects) {
            // held: the hold keeps it (the engine's contact is gone, see engineEnd)
            if (pair.held > 0) { pair.count = 0; continue }
            this._pairs.delete(pair.id)
            const end = this._endEvent(pair)
            if (end) this.queue(end, pair.id)
        }
        this._suspects.clear()
    }

    /** Forgets every pair without ending them (the plugin ended them, or the scene is gone). */
    clear() {
        this._pairs.clear()
        this._bodyPairs.clear()
        this._suspects.clear()
    }

    // ---------- the step's events ----------

    /** Queues an event of the step, with its pair id ('' for none, e.g. a joint break). */
    queue(e: PhysicsEvent, pairId: string) {
        this._events.push(e)
        this._eventPairs.push(pairId)
    }

    /** Dispatches the step's events, in order; a listener's changes can drop events still queued (see {@link endInfo}). */
    dispatchQueued() {
        const events = this._events
        if (!events.length) return
        for (let i = 0; i < events.length; i++) {
            this._dispatching = i
            this._dispatch(events[i])
        }
        this._dispatching = -1
        events.length = 0
        this._eventPairs.length = 0
    }

    private _dispatch(e: PhysicsEvent) {
        // the listeners are guarded (the plugin's addEventListener) and so are the components' handlers: a throw can't
        // leave the queue uncleared (it was sent again every step)
        this._bodyPairs.dispatch(e, this._emit)
    }

    // ---------- colliders ----------

    /** Reads the info's hit events (after a change of its settings or its engine colliders). */
    updateHits(info: Info) {
        if (info.hitEvents && info.live > 0) this._hitInfos.add(info)
        else this._hitInfos.delete(info)
    }

    /**
     * The info's collider now belongs to another body (a body component added to it or removed from it, its record
     * changed): the pairs it is in end now, named with the old body (dispatched at once, as for a removed collider), and
     * begin again with the next step's contacts, named with the new one. The engine calls it before it sets
     * `bodyObject`, and sets it after; nothing happens when the body is the same.
     */
    rehome(info: Info, bodyObject: PhysicsPairInfo['bodyObject']) {
        if (info.bodyObject === bodyObject) return
        this.endInfo(info)
        info.bodyObject = bodyObject
    }

    /**
     * The info's engine colliders were replaced by others under new infos (an adopted body's colliders swapped and the
     * body adopted again): its pairs stay suspects, ended after the next step unless a contact carries them, not at the
     * next {@link settle}. The new colliders' begins in that step come first, so the body pairs never end in between.
     */
    replaced(info: Info) {
        this._pendingEnd.delete(info)
    }

    /** The info has an engine collider again (after `live` went up): its touches carry on. */
    built(info: Info) {
        this._pendingEnd.delete(info)
    }

    /**
     * The info's last engine collider went (`live` is 0): its touches wait. Rebuilt, the next step carries on those it
     * still has (and ends the others, see {@link suspect}); removed, they end in {@link settle}.
     */
    emptied(info: Info) {
        this._hitInfos.delete(info)
        this._pendingEnd.add(info)
        // holds are on engine colliders: they go with them (nobody can release them); the pairs are suspects, carried on
        // by the next step's contacts or a hold of the new colliders, else ended after it
        for (const pair of this._pairs.values()) {
            if (pair.held <= 0 || pair.a !== info && pair.b !== info) continue
            pair.held = 0
            this._suspects.add(pair)
        }
    }

    /** Ends the touches of the colliders that went and were not made again (after a change, a removal, a reset). */
    settle() {
        if (!this._pendingEnd.size) return
        for (const info of [...this._pendingEnd]) if (!info.live) this.endInfo(info)
        this._pendingEnd.clear()
    }

    /**
     * A removed collider: its touches and overlaps end at once (no step will), dispatched now. A pair whose begin is
     * still queued (a listener removed the collider while the step's events were dispatched, or a hold's begin waits for
     * the next step's) did not begin for anyone: its queued events are dropped and no end is sent.
     */
    endInfo(info: Info) {
        this._pendingEnd.delete(info)
        this._hitInfos.delete(info)
        if (!this._pairs.size) return
        for (const [id, pair] of this._pairs) {
            if (pair.a !== info && pair.b !== info) continue
            this._pairs.delete(id)
            this._suspects.delete(pair)
            let begunUnseen = false
            // the events not dispatched yet: after the one being dispatched, or all of them between steps (a hold's begin
            // queued for the next step's events)
            const events = this._events, pairs = this._eventPairs
            for (let i = events.length - 1; i > this._dispatching; i--) {
                if (pairs[i] !== id) continue
                const t = events[i].type
                // an earlier lifetime of the same pair ends here (a delivered hold released, then held again): its end
                // and what came before it stay; only the current lifetime's events are dropped
                if (t === 'colliderTouchEnd' || t === 'colliderSensorExit') break
                // only an undelivered begin means nobody saw the pair begin: a hit is queued after its begin, and a
                // pending hit with the begin already out (a begin listener removed the collider) still gets the end
                if (t === 'colliderTouchBegin' || t === 'colliderSensorEnter') begunUnseen = true
                events.splice(i, 1)
                pairs.splice(i, 1)
            }
            if (begunUnseen) continue
            const end = this._endEvent(pair)
            if (end) this._dispatch(end)
        }
    }

    /** The end event of a pair (null for a pair of a hit collider without contact events). */
    private _endEvent(pair: PhysicsActivePair<Info>) {
        if (pair.sensor) {
            if (this._sensorFirst) return sensorEvent('colliderSensorExit', pair.a, pair.b, pair.id)
            const s = pair.a.sensor ? pair.a : pair.b, o = pair.a.sensor ? pair.b : pair.a
            return sensorEvent('colliderSensorExit', s, o, pair.id)
        }
        return pair.touch ? touchEvent('colliderTouchEnd', pair.a, pair.b, pair.id) : null
    }
}

function touchEvent(type: 'colliderTouchBegin' | 'colliderTouchEnd', a: PhysicsPairInfo, b: PhysicsPairInfo, pairId: string): PhysicsTouchEvent {
    return {type, objectA: a.bodyObject, objectB: b.bodyObject, colliderA: a.object, colliderB: b.object, pairId}
}

function sensorEvent(type: 'colliderSensorEnter' | 'colliderSensorExit', s: PhysicsPairInfo, o: PhysicsPairInfo, pairId: string): PhysicsSensorEvent {
    return {type, sensor: s.object, sensorBody: s.bodyObject, other: o.bodyObject, otherCollider: o.object, pairId}
}
