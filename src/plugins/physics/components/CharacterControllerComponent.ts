import {Vector3} from 'three'
import type {IObject3D} from '../../../core'
import {ComponentDefn, literalStrings} from '../../extras/components/componentTypes'
import {APhysicsComponent} from './APhysicsComponent'
import {numberArray} from '../../extras/components/stateTypes'

export const characterShapes = ['capsule', 'box'] as const
export type CharacterShape = typeof characterShapes[number]
export const characterModes = ['kinematic', 'dynamic'] as const
export type CharacterMode = typeof characterModes[number]

/**
 * A character (a player, an NPC) for its object, as data plus its input and read-outs. The physics plugin gives the
 * object a body with a capsule (or box) and moves it each fixed step from {@link move} and {@link jump}:
 *
 * - 'kinematic': collide and slide. The capsule is moved by shape casts and pushed out of what it touches (a plane
 *   solver ported from Box3D's mover), held above the ground by a spring so it walks up steps; it pushes dynamic bodies
 *   and rides moving platforms. On the engine's own controller where the plugin has one (Rapier).
 * - 'dynamic': a rigid body with its rotation locked, floating on a spring over a ray to the ground and driven by
 *   impulses: everything can push it.
 *
 * The object's origin is at the character's feet: the capsule (or box) floats {@link stepHeight} above them (the spring's
 * rest) and reaches up to {@link height}. On an engine's own controller (`capabilities.characterController` is
 * 'engine', a 'kinematic' character on Rapier) the capsule reaches down to the feet instead and the engine climbs steps
 * up to {@link stepHeight} (autostep): the space under the core movers' capsule is solid there, so an obstacle lower than
 * `stepHeight` is touched (and stepped onto) rather than passed over. Set the plugin's engine option off (Rapier:
 * `engineCharacters`) for the core movers' shape on every engine. Movement is in world space; {@link up} is the
 * character's up. The object's rotation is left to the game (turn the model to face the motion).
 */
export class CharacterControllerComponent extends APhysicsComponent {
    static ComponentType = 'CharacterControllerComponent'
    static StateProperties: ComponentDefn['StateProperties'] = [
        {key: 'mode', type: literalStrings(characterModes)},
        {key: 'shape', type: literalStrings(characterShapes)},
        'radius', 'height',
        {key: 'up', type: numberArray},
        'skin', 'stepHeight',
        {key: 'maxSlope', label: 'Max slope (radians)'},
        'snapDistance',
        'maxSpeed', 'acceleration', 'airControl', 'friction', 'jumpSpeed', 'jumpBuffer', 'gravityScale',
        'pushBodies', 'mass',
    ]

    /**
     * The state keys that change the character's body (its type or shape): after a change of one of these a plugin
     * makes the body and mover again, moving on from where the body is, at its velocity
     * (`ACharacterMover.carryOver`). Any other setting changes in place: the movers read the speeds, the friction and
     * the jump each step, the plugin sets the mass and the gravity scale on the live body.
     */
    static readonly BodyKeys: readonly string[] = ['mode', 'shape', 'radius', 'height', 'up', 'stepHeight']

    mode: CharacterMode = 'kinematic'
    shape: CharacterShape = 'capsule'
    /** The capsule's radius (half the box's width). */
    radius = 0.3
    /** From the feet to the top of the head. */
    height = 1.8
    up: number[] = [0, 1, 0]
    /** The gap kept between the shape and what it touches (world units). */
    skin = 0.02
    /** Steps up to this height are climbed (the spring holds the capsule this far above the ground). */
    stepHeight = 0.3
    /** The steepest ground it stands on (radians); steeper ground is a wall it slides down. */
    maxSlope = Math.PI / 4
    /** Kept on the ground going down steps and slopes up to this far below it. */
    snapDistance = 0.3
    /** World units per second (with {@link move} of length 1). */
    maxSpeed = 5
    /** How fast it reaches its target speed (1/s; Quake's accelerate). */
    acceleration = 12
    /** The share of the acceleration in the air (0..1). */
    airControl = 0.3
    /** Ground friction (1/s): how fast it stops without input. */
    friction = 8
    jumpSpeed = 5
    /**
     * How long a jump asked for in the air waits for the ground (s): pressed just before landing it jumps on landing, held
     * from longer before it is dropped (it would jump at a landing long after the press).
     */
    jumpBuffer = 0.15
    gravityScale = 1
    /** Pushes the dynamic bodies it walks into. */
    pushBodies = true
    /** The character's mass (kg): what it pushes with, and the dynamic body's mass. */
    mass = 80

    // ---------- input (set by the game each frame, not saved) ----------

    /** The wanted horizontal velocity as a fraction of {@link maxSpeed} (length up to 1), in world space. */
    readonly move = new Vector3()
    /** Jump at the next step when grounded (cleared when it jumps, or after {@link jumpBuffer} in the air). */
    jump = false
    private _jumpWait = 0

    /**
     * For the movers, once each step: whether to jump now. A {@link jump} while grounded is taken (and cleared); one
     * waiting in the air longer than {@link jumpBuffer} is dropped.
     */
    takeJump(grounded: boolean, dt: number): boolean {
        if (!this.jump) {
            this._jumpWait = 0
            return false
        }
        if (grounded) {
            this.jump = false
            this._jumpWait = 0
            return true
        }
        this._jumpWait += dt
        if (this._jumpWait > this.jumpBuffer) {
            this.jump = false
            this._jumpWait = 0
        }
        return false
    }

    // ---------- read-outs (written by the controller every step) ----------

    grounded = false
    readonly groundNormal = new Vector3(0, 1, 0)
    groundObject: IObject3D | null = null
    /** The character's velocity (world units per second). */
    readonly velocity = new Vector3()
}
