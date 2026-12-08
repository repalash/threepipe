import {ComponentDefn} from '../../extras/components/componentTypes'
import {APhysicsComponent} from './APhysicsComponent'
import {numberArray} from './stateTypes'

/**
 * The scene's physics world settings, as data (as Godot's WorldEnvironment node): gravity, the fixed step rate, the step
 * cap, the frame budget and the scene's length unit. It sits on an ordinary object of the scene (a "Physics World" empty
 * by default), so it is saved and loaded with the scene and every physics plugin reads it: switching engines keeps it.
 *
 * The viewer's physics plugin reads the first one in the scene (a second one is warned about and ignored); without one
 * it uses these defaults. Setting the plugin's `gravity`, `stepRate`, `maxStepsPerFrame`, `budget` or
 * `lengthUnitsPerMeter` writes here, and makes one when the scene has none ({@link ensurePhysicsWorld}).
 */
export class PhysicsWorldComponent extends APhysicsComponent {
    static ComponentType = 'PhysicsWorldComponent'
    static StateProperties: ComponentDefn['StateProperties'] = [
        {key: 'gravity', label: 'Gravity (x, y, z)', type: numberArray},
        {key: 'stepRate', label: 'Step rate (Hz)'},
        {key: 'maxStepsPerFrame', label: 'Max steps per frame'},
        {key: 'budget', label: 'Frame budget'},
        {key: 'lengthUnitsPerMeter', label: 'Length units per metre'},
    ]

    /** The values without a world component (and a new one's). */
    static readonly Defaults: Readonly<{gravity: readonly number[], stepRate: number, maxStepsPerFrame: number, budget: boolean, lengthUnitsPerMeter: number}> = Object.freeze({
        gravity: Object.freeze([0, -9.81, 0]),
        stepRate: 120,
        maxStepsPerFrame: 12,
        budget: false,
        lengthUnitsPerMeter: 1,
    })

    /** World units per second squared. */
    gravity: number[] = [...PhysicsWorldComponent.Defaults.gravity]
    /** Fixed steps per second. */
    stepRate = PhysicsWorldComponent.Defaults.stepRate
    /** The most steps in a frame: a slower frame drops the time beyond it (the world runs slower than real time). */
    maxStepsPerFrame = PhysicsWorldComponent.Defaults.maxStepsPerFrame
    /** Stop a frame's steps when they took longer than the frame (the plugin's frame budget). */
    budget = PhysicsWorldComponent.Defaults.budget
    /**
     * Scene units in a metre: engines are tuned for metres (sleep thresholds, contact slop), and scale their tolerances by
     * this. Gravity is not scaled: set it in scene units (-981 for a scene in centimetres).
     */
    lengthUnitsPerMeter = PhysicsWorldComponent.Defaults.lengthUnitsPerMeter
}
