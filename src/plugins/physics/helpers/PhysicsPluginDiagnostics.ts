import {physicsEventTypes} from '../types'

/**
 * What a physics plugin reports, once each (a later, different one is still seen), and its guarded event listeners:
 * listeners of the physics events ({@link physicsEventTypes}, and the plugin's own `guardedTypes`) are called through a
 * wrapper that catches a throw and reports it, so one listener can't stop the others, the events or the simulation (as
 * DOM events). For a plugin's `addEventListener` / `removeEventListener` / `hasEventListener`: pass the listener through
 * {@link wrap} or {@link added}.
 */
export class PhysicsPluginDiagnostics {
    private readonly _warned = new Set<string>()
    private readonly _reported = new Set<string>()
    private readonly _wrappers = new WeakMap<object, (event: {type: string}) => void>()
    private readonly _guarded: ReadonlySet<string>

    /**
     * @param name - the plugin's name, the start of every message
     * @param owner - the `this` of the wrapped listeners (the plugin, as three's dispatcher calls them)
     * @param guardedTypes - more event types whose listeners are guarded, the plugin's own (an engine's build events:
     * a listener that throws must not stop a rebuild halfway)
     */
    constructor(readonly name: string, private readonly _owner: object, guardedTypes: readonly string[] = []) {
        this._guarded = new Set<string>([...physicsEventTypes, ...guardedTypes])
    }

    /** Warns once per `key` (an arrow: pass it as it is). */
    readonly warnOnce = (key: string, message: string, ...args: unknown[]) => {
        if (this._warned.has(key)) return
        this._warned.add(key)
        console.warn(message, ...args)
    }

    /** Logs an error once per distinct `what` and message (an arrow). */
    readonly report = (what: string, err: unknown) => {
        const key = what + ':' + (err instanceof Error ? err.message : String(err))
        if (this._reported.has(key)) return
        this._reported.add(key)
        console.error(`${this.name}: ${what}`, err)
    }

    /**
     * The listener to add for `type`: a physics event's (or one of the `guardedTypes`) is wrapped (the same wrapper each
     * time), any other as it is.
     */
    wrap<L>(type: string, listener: L): L {
        if (!this._guarded.has(type) || typeof listener !== 'function') return listener
        let w = this._wrappers.get(listener)
        if (!w) {
            w = (event: {type: string}) => {
                try {
                    (listener as (e: unknown) => void).call(this._owner, event)
                } catch (err) {
                    this.report(`a ${event.type} listener threw`, err)
                }
            }
            this._wrappers.set(listener, w)
        }
        return w as L
    }

    /**
     * The listener as it was added for `type` (its wrapper for a guarded type, else itself), to remove or check it: the
     * same function added for a guarded and an unguarded type is its wrapper on the one and itself on the other.
     */
    added<L>(type: string, listener: L): L {
        if (!this._guarded.has(type) || typeof listener !== 'function') return listener
        return (this._wrappers.get(listener) ?? listener) as L
    }
}
