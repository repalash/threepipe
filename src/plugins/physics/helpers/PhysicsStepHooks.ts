import type {ThreeViewer} from '../../../viewer'
import {EntityComponentPlugin} from '../../extras/EntityComponentPlugin'

/**
 * What a physics plugin runs before each fixed step: its `beforeStep` event, then the components' `fixedUpdate`
 * (EntityComponentPlugin), with {@link inHooks} true meanwhile (a kinematic target set there moves the body in that
 * step, see the engines' setKinematicTarget). One event object for every step (no allocation per step).
 */
export class PhysicsStepHooks {
    private readonly _event: {type: 'beforeStep', dt: number} = {type: 'beforeStep', dt: 0}
    /** In the `beforeStep` listeners or the components' `fixedUpdate`. */
    inHooks = false

    run(plugin: {dispatchEvent(event: {type: 'beforeStep', dt: number}): void}, viewer: ThreeViewer | undefined, dt: number) {
        this._event.dt = dt
        this.inHooks = true
        try {
            plugin.dispatchEvent(this._event)
            viewer?.getPlugin(EntityComponentPlugin)?.fixedUpdate(dt)
        } finally {
            this.inHooks = false
        }
    }
}
