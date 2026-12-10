import {Object3DComponent} from '../../extras/components/Object3DComponent'
import type {ThreeViewer} from '../../../viewer'
import {getPhysicsComponentHost} from '../types'

/** Started physics components per viewer, in start order (see {@link startedPhysicsComponents}). */
const started = new WeakMap<object, Set<APhysicsComponent>>()

/**
 * The physics components of a viewer that play now (started and not stopped), in the order they started: what a physics
 * plugin added while the scene plays builds its world from.
 */
export function startedPhysicsComponents(viewer: ThreeViewer): readonly APhysicsComponent[] {
    const s = started.get(viewer)
    return s ? [...s] : []
}

/**
 * Base of the core physics components: plain data. On start, stop and every state change it tells the viewer's physics
 * plugin ({@link getPhysicsPlugin}), which builds what the data describes in its own engine. It never runs per frame.
 */
export abstract class APhysicsComponent extends Object3DComponent {
    readonly isPhysicsComponent = true

    constructor() {
        super()
        // every state property of the class and its bases
        const keys = new Set<string>()
        for (let c = this.constructor as typeof Object3DComponent | undefined; c && c !== Object3DComponent; c = Object.getPrototypeOf(c)) {
            for (const p of c.StateProperties ?? []) keys.add(typeof p === 'string' ? p : p.key)
        }
        for (const key of keys) {
            this.onStateChange(key as keyof this & string, () => {
                if (this._started) this._plugin()?.physicsComponentChanged(this, key)
            })
        }
    }

    private _started = false
    /** Whether the component plays (between start and stop). */
    get started() { return this._started }

    protected _plugin() {
        return getPhysicsComponentHost(this.ctx?.viewer)
    }

    start() {
        if (this._started) return
        this._started = true
        const viewer = this.ctx?.viewer
        if (viewer) {
            let s = started.get(viewer)
            if (!s) started.set(viewer, s = new Set())
            s.add(this)
        }
        this._plugin()?.physicsComponentStarted(this)
    }

    stop() {
        if (!this._started) return
        this._started = false
        const viewer = this.ctx?.viewer
        if (viewer) started.get(viewer)?.delete(this)
        this._plugin()?.physicsComponentStopped(this)
    }
}
