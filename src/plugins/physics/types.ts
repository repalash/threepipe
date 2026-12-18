import type {EventListener, Object3D, Quaternion, Vector3} from 'three'
import type {IObject3D} from '../../core'
import type {ThreeViewer} from '../../viewer'
import type {AViewerPluginEventMap} from '../../viewer/AViewerPlugin'
import type {APhysicsComponent} from './components/APhysicsComponent'

export interface V3Like {x: number, y: number, z: number}
export interface Q4Like {x: number, y: number, z: number, w: number}

// ---------- shapes ----------

/**
 * A collision shape in one convention for every engine. Round shapes (capsule, cylinder, cone) run along their local +y,
 * and every size is a half size: half extents, radius, half height (a capsule's half height is the half length of its
 * segment, without the caps).
 */
export type PhysicsShape =
    | {type: 'box', halfExtents: V3Like}
    | {type: 'sphere', radius: number}
    | {type: 'capsule', radius: number, halfHeight: number}
    | {type: 'cylinder', radius: number, halfHeight: number}
    | {type: 'cone', radius: number, halfHeight: number}
    /** Convex hull of the points (xyz, in the shape's frame). */
    | {type: 'hull', points: Float32Array}
    /** Triangles (xyz vertices and an index, in the shape's frame), wound counter-clockwise seen from outside. */
    | {type: 'trimesh', vertices: Float32Array, indices: Uint32Array}
    /**
     * A grid of heights over the shape's local xz plane, centred on its origin: `rows` along z, `columns` along x,
     * `heights[row * columns + column]` along +y, `size` the grid's extent in x and z.
     */
    | {type: 'heightfield', rows: number, columns: number, heights: Float32Array, size: {x: number, z: number}}

export type PhysicsShapeType = PhysicsShape['type']

/** A shape placed in a frame (a body's, or the world for a collider without a body). */
export interface PhysicsShapeDesc {
    shape: PhysicsShape
    /** The shape's offset in the frame. */
    position: Vector3
    quaternion: Quaternion
}

// ---------- queries ----------

export interface PhysicsQueryOptions {
    /** Collision layers to hit (16 bits): a collider is hit when its `filterLayer` shares a bit with this. Default all. */
    mask?: number
    /**
     * The querying shape's own layers (16 bits), for a two-way filter like the simulation's: a collider is hit only when
     * its `filterMask` also shares a bit with this. Default: not checked (every collider's mask accepts the query).
     */
    layer?: number
    /** Objects to skip: a body's object (all its colliders) or a collider's object. */
    exclude?: readonly Object3D[]
    /** Hit sensors too (default false). */
    includeSensors?: boolean
    /** Keep a hit only when this returns true (the collider's object). */
    predicate?: (collider: IObject3D) => boolean
}

export interface PhysicsRayHit {
    /** The object of the body hit (or the collider's object for a collider without a body). */
    object: IObject3D
    /** The object whose collider was hit. */
    collider: IObject3D
    /** World space. */
    point: Vector3
    /** World space, unit, pointing out of the surface hit. */
    normal: Vector3
    /** Along the ray (world units). */
    distance: number
    /** The collider's `materialId`. */
    materialId: number
    /** The velocity of the hit body at the point (zero for a fixed collider): a moving platform under a character. */
    velocity: Vector3
}

export interface PhysicsShapeHit extends PhysicsRayHit {
    /** The fraction of the translation travelled before the hit (0..1). */
    fraction: number
    /** The shape overlapped the collider at the start (fraction 0, the normal is the separation direction). */
    startedInside: boolean
}

/** A contact plane between a query shape and a collider, from {@link IPhysicsPlugin.overlap}. */
export interface PhysicsContactPlane {
    object: IObject3D
    collider: IObject3D
    /** World space, unit, pointing from the collider towards the query shape (the direction to push the shape out). */
    normal: Vector3
    /** Penetration depth (world units): above 0 overlapping, below 0 apart (within the query's margin). */
    depth: number
    /** The contact point on the collider (world space). */
    point: Vector3
}

export interface PhysicsOverlapOptions extends PhysicsQueryOptions {
    /** Also report colliders this far apart (world units, default 0): the planes a mover is about to touch. */
    margin?: number
}

// ---------- events ----------

/**
 * Two bodies started or stopped touching (`touchBegin`, `touchEnd`: once per body pair, at its first touching collider
 * pair and after its last), or two colliders did (`colliderTouchBegin`, `colliderTouchEnd`). As Godot's `body_entered`
 * and `body_shape_entered`: a body with two colliders landing on the ground gets one `touchBegin` and two
 * `colliderTouchBegin`.
 */
export interface PhysicsTouchEvent {
    type: 'touchBegin' | 'touchEnd' | 'colliderTouchBegin' | 'colliderTouchEnd'
    /** The bodies' objects (a collider's own object when it has no body). An end event can name a removed object. */
    objectA: IObject3D
    objectB: IObject3D
    /** The colliders' objects (for a body event: the collider pair that began or ended it). */
    colliderA: IObject3D
    colliderB: IObject3D
    /** The same for the begin and the end of one contact (a body pair's for the body events). */
    pairId: string
}

/** Two colliders started touching with an approach speed above a collider's `hitThreshold`. */
export interface PhysicsHitEvent {
    type: 'hit'
    objectA: IObject3D
    objectB: IObject3D
    colliderA: IObject3D
    colliderB: IObject3D
    /** World space, the mean contact point. */
    point: Vector3
    /** World space, unit, from A towards B. */
    normal: Vector3
    /** The speed at which they approached along the normal before the step (world units per second). */
    speed: number
}

/**
 * A body entered or left a sensor (`sensorEnter`, `sensorExit`: once per sensor and body, at its first collider inside
 * and after its last), or a collider did (`colliderSensorEnter`, `colliderSensorExit`).
 */
export interface PhysicsSensorEvent {
    type: 'sensorEnter' | 'sensorExit' | 'colliderSensorEnter' | 'colliderSensorExit'
    /** The sensor's object. */
    sensor: IObject3D
    /** The sensor's body's object (the sensor's own when it is a collider of its own). */
    sensorBody: IObject3D
    /** The other body's object (a collider's own object when it has no body). */
    other: IObject3D
    /** The other collider's object (for a body event: the one that entered first or left last). */
    otherCollider: IObject3D
    pairId: string
}

/**
 * A breakable joint (`breakForce` above 0) pulled harder than its break force in a step: it is gone until the next play
 * (its component's `broken` is true). Only plugins with `capabilities.breakableJoints` send it.
 */
export interface PhysicsJointBreakEvent {
    type: 'jointBreak'
    /** The joint component's object. */
    object: IObject3D
    /** The object it held to (its `target`; null: the world). */
    target: IObject3D | null
    /** The force that broke it (N, world units). */
    force: number
}

export type PhysicsEvent = PhysicsTouchEvent | PhysicsHitEvent | PhysicsSensorEvent | PhysicsJointBreakEvent

/** The events every physics plugin dispatches (after each fixed step, in the order they happened). */
export interface PhysicsPluginEventMap extends AViewerPluginEventMap {
    touchBegin: PhysicsTouchEvent
    touchEnd: PhysicsTouchEvent
    colliderTouchBegin: PhysicsTouchEvent
    colliderTouchEnd: PhysicsTouchEvent
    hit: PhysicsHitEvent
    sensorEnter: PhysicsSensorEvent
    sensorExit: PhysicsSensorEvent
    colliderSensorEnter: PhysicsSensorEvent
    colliderSensorExit: PhysicsSensorEvent
    jointBreak: PhysicsJointBreakEvent
    /**
     * Before every fixed step (time step in seconds), before the components' `fixedUpdate` and the characters' moves:
     * apply forces here (see {@link IPhysicsPlugin.applyForce}).
     */
    beforeStep: {dt: number}
    /** After every fixed step (time step in seconds). */
    step: {dt: number}
    /**
     * The simulation failed outside any listener (in the engine or the plugin itself) and stopped: `running` is false
     * until set again. A listener that throws is reported and does not stop it.
     */
    error: {error: unknown}
}

/**
 * The physics event types of {@link PhysicsPluginEventMap}. A physics plugin calls their listeners guarded: one that
 * throws is reported and doesn't stop the others or the simulation (as DOM events).
 */
export const physicsEventTypes = [
    'touchBegin', 'touchEnd', 'colliderTouchBegin', 'colliderTouchEnd', 'hit', 'sensorEnter', 'sensorExit',
    'colliderSensorEnter', 'colliderSensorExit', 'jointBreak', 'beforeStep', 'step', 'error',
] as const

declare module '../extras/components/Object3DComponent' {
    interface Object3DComponent {
        /**
         * Physics events of the object, after each fixed step. Body events go to the bodies' objects with the other
         * body (and a sensor's to the sensor's object): `onTouchBegin`, `onTouchEnd`, `onHit`, `onSensorEnter`,
         * `onSensorExit`. Collider events go to the colliders' objects with the other collider.
         */
        onTouchBegin?(event: PhysicsTouchEvent, other: IObject3D): void
        onTouchEnd?(event: PhysicsTouchEvent, other: IObject3D): void
        onColliderTouchBegin?(event: PhysicsTouchEvent, other: IObject3D): void
        onColliderTouchEnd?(event: PhysicsTouchEvent, other: IObject3D): void
        onHit?(event: PhysicsHitEvent, other: IObject3D): void
        onSensorEnter?(event: PhysicsSensorEvent, other: IObject3D): void
        onSensorExit?(event: PhysicsSensorEvent, other: IObject3D): void
        onColliderSensorEnter?(event: PhysicsSensorEvent, other: IObject3D): void
        onColliderSensorExit?(event: PhysicsSensorEvent, other: IObject3D): void
        /** A joint of the object broke (`other`: what it held to, null for the world). */
        onJointBreak?(event: PhysicsJointBreakEvent, other: IObject3D | null): void
    }
}

// ---------- capabilities ----------

/** 'native': the engine does it; 'emulated': the plugin does it another way (see the plugin's docs); false: not at all. */
export type PhysicsSupport = 'native' | 'emulated' | false

export const physicsJointTypes = ['fixed', 'revolute', 'prismatic', 'spherical', 'distance'] as const
export type PhysicsJointType = typeof physicsJointTypes[number]

/**
 * The version of {@link IPhysicsPlugin} this threepipe defines. It goes up when the contract gains a member that code
 * outside the plugin may call (a plugin written for an older one has `contractVersion` lower: check it before calling
 * the newer members). Additions that a plugin may leave out (an optional member, a new key of a capability record) do
 * not change it.
 */
export const PHYSICS_CONTRACT_VERSION = 1

/**
 * What a physics plugin can do. A key missing from a record is `false`: a shape or joint type added to the contract
 * later reads as unsupported by plugins written before it.
 */
export interface PhysicsCapabilities {
    /** The engine's name ('rapier', 'cannon-es', ...). */
    engine: string
    ccd: PhysicsSupport
    shapeCast: PhysicsSupport
    overlap: PhysicsSupport
    /** A triangle mesh on a dynamic body. */
    dynamicTrimesh: PhysicsSupport
    shapes: Partial<Record<PhysicsShapeType, PhysicsSupport>>
    gravityScale: PhysicsSupport
    lockRotation: PhysicsSupport
    joints: Partial<Record<PhysicsJointType, PhysicsSupport>>
    jointLimits: Partial<Record<PhysicsJointType, PhysicsSupport>>
    jointMotors: Partial<Record<PhysicsJointType, PhysicsSupport>>
    jointSprings: Partial<Record<PhysicsJointType, PhysicsSupport>>
    breakableJoints: PhysicsSupport
    /** The same steps from the same state give the same result: on any machine, with the same build, or not. */
    determinism: 'cross-platform' | 'same-build' | false
    /**
     * Who moves the characters of `CharacterControllerComponent`s: the engine's own controller, or the core movers
     * (`createCoreCharacter`). The plugin runs them either way.
     */
    characterController: 'engine' | 'core'
}

// ---------- the contract ----------

/**
 * A character's controller, run by its physics plugin before each fixed step: the core movers (`KinematicCharacter`,
 * `DynamicCharacter`) or an engine's own.
 */
export interface ICharacterMover {
    /** Before each fixed step: read the component's input, move, write its read-outs. */
    step(dt: number): void
    /** The plugin teleported the character's body ({@link IPhysicsPlugin.setPose}): carry on from `position` (its feet). */
    teleported(position: Vector3): void
    /**
     * Carries on from the mover this one replaces (the character's body was made again after a change of its shape or
     * mode): its velocity, whether it is grounded or jumping, what it stands on, as far as it knows the other's kind.
     */
    carryOver?(previous: ICharacterMover): void
    /**
     * The character collider's collision filter (its layers, the layers it collides with; 16 bits each), from the plugin
     * that made the collider: the mover's own queries (its ground probe) see only what the collider collides with.
     */
    setCollisionFilter?(layer: number, mask: number): void
    dispose(): void
}

/**
 * What code outside a physics plugin can rely on: gameplay, the editor's play mode, the core character controller.
 * Implemented (not inherited) by every physics plugin (`RapierPhysicsPlugin`, `CannonPhysicsPlugin`, your own). Find the
 * viewer's with {@link getPhysicsPlugin}.
 *
 * Bodies are named by their objects. Every method that takes an object does nothing (or returns null / false / 0) for
 * an object without a body.
 */
export interface IPhysicsPlugin {
    readonly isPhysicsPlugin: true
    /** The {@link PHYSICS_CONTRACT_VERSION} the plugin implements. */
    readonly contractVersion: number
    readonly capabilities: PhysicsCapabilities
    /** Steps the world while true. */
    running: boolean
    // World settings: the plugin's own (its panel, saved with the viewer config), with one name and type in every
    // engine; `copyPhysicsSettings` carries them to another engine on a switch. An engine adds its own next to them.

    /** World units per second squared; applied before the next step (an edit in place too). */
    gravity: Vector3
    /** Scene units in a metre: engines are tuned for metres (sleep thresholds, contact slop). Default 1. */
    lengthUnitsPerMeter: number
    /** Fixed steps per second (default 120). */
    stepRate: number
    /** The most steps in a frame (default 12): a slower frame drops the time beyond it. */
    maxStepsPerFrame: number
    /** Stop a frame's steps when they took longer than the frame. */
    budget: boolean
    /** The frame's time step (s) from the viewer's delta time (s); null: the delta time (or a recording's frame time). */
    timeSource: ((deltaTime: number) => number) | null
    /** Advances one step while paused (`running` false). */
    stepOnce(): void
    /**
     * Runs the physics for `seconds` in frames of `frameTime` (default 1/60) now, without rendering (the same steps as
     * live): a scene settled before its first frame, a test. Returns whether anything moved.
     */
    simulate(seconds: number, frameTime?: number): boolean
    /** Bodies in the world (for stats). */
    readonly bodyCount: number
    /** Wall time of the physics in the last frame (ms), steps and sync. */
    readonly frameTimeMs: number

    /**
     * Restores the objects' poses from the start of the play and rebuilds every body, collider, joint and character from
     * the components, in a stable order. Engine state is never restored (no engine has a rollback).
     */
    reset(): void

    // events (PhysicsPluginEventMap): after each fixed step, guarded (a listener that throws is reported and stops nothing)
    addEventListener<T extends Extract<keyof PhysicsPluginEventMap, string>>(type: T, listener: EventListener<PhysicsPluginEventMap[T], T, IPhysicsPlugin>): void
    removeEventListener<T extends Extract<keyof PhysicsPluginEventMap, string>>(type: T, listener: EventListener<PhysicsPluginEventMap[T], T, IPhysicsPlugin>): void
    hasEventListener<T extends Extract<keyof PhysicsPluginEventMap, string>>(type: T, listener: EventListener<PhysicsPluginEventMap[T], T, IPhysicsPlugin>): boolean

    // bodies
    hasBody(object: Object3D): boolean
    /** Reads the body's velocities (the linear one its centre of mass's) into the given vectors; false without a body. */
    getVelocity(object: Object3D, linear?: Vector3, angular?: Vector3): boolean
    /**
     * Reads the body's world pose in the simulation now (after the last step) into the given vectors; false without a
     * body. Its object is drawn between the last two steps (and moved after all the steps of a frame), so between the
     * steps of a frame its matrix is behind: code that runs per step (a character's ground probe) reads this.
     */
    getPose(object: Object3D, position?: Vector3, quaternion?: Quaternion): boolean
    /** Sets the velocities given (the linear one its centre of mass's; null or undefined: unchanged) and wakes the body. */
    setVelocity(object: Object3D, linear?: V3Like | null, angular?: V3Like | null): void
    /** An impulse (mass x velocity) at a world point (default the centre of mass); wakes the body. */
    applyImpulse(object: Object3D, impulse: V3Like, atPoint?: V3Like): void
    /**
     * A force for the next step only, at a world point (default the centre of mass); wakes the body. A frame has zero to
     * several steps: apply a steady force before each step (a component's `fixedUpdate`, or the `beforeStep` event).
     * Applied once a frame, it acts in one of the frame's steps: half the impulse at 60 fps (120 Hz steps), a quarter at 30.
     */
    applyForce(object: Object3D, force: V3Like, atPoint?: V3Like): void
    /**
     * A kinematic body moves to this world pose over the next step (so it pushes what it touches). A kinematic body that
     * follows its object gets its object moved there.
     */
    setKinematicTarget(object: Object3D, position: V3Like, quaternion?: Q4Like): void
    /** Teleports a body and its object (velocities kept). */
    setPose(object: Object3D, position: V3Like, quaternion?: Q4Like): void
    wake(object: Object3D): void
    sleep(object: Object3D): void
    isSleeping(object: Object3D): boolean
    /** The body's total mass (kg); 0 for a fixed or kinematic body. */
    getMass(object: Object3D): number

    // queries: they see the world as it is now (a body teleported with setPose or a collider added since the last step
    // included). A query shape is a plain description, read on every call: the plugins cache their engine shapes by its
    // sizes (its point, vertex and height arrays by identity: pass a new array to change them).

    /**
     * The first hit along a ray. Rays are solid: one that starts inside a collider hits it at distance 0, at the
     * origin, with the normal against the ray. With `out` (from `createPhysicsRayHit`) the hit is written into it and
     * returned, nothing allocated: code that queries every step reuses one (copy what it keeps before the next query).
     */
    raycast(origin: V3Like, direction: V3Like, maxDistance: number, options?: PhysicsQueryOptions, out?: PhysicsRayHit): PhysicsRayHit | null
    /** Every hit along the ray, nearest first. */
    raycastAll(origin: V3Like, direction: V3Like, maxDistance: number, options?: PhysicsQueryOptions): PhysicsRayHit[]
    /** Sweeps a shape (at a world pose) along `translation`; the first hit (written into `out` when given, as raycast). */
    shapeCast(shape: PhysicsShape, position: V3Like, quaternion: Q4Like, translation: V3Like, options?: PhysicsQueryOptions, out?: PhysicsShapeHit): PhysicsShapeHit | null
    /** The contact planes of a shape (at a world pose) with the colliders it overlaps (or is within `margin` of). */
    overlap(shape: PhysicsShape, position: V3Like, quaternion: Q4Like, options?: PhysicsOverlapOptions): PhysicsContactPlane[]

}

/**
 * What the core physics components call on the viewer's physics plugin when they start (the scene plays), stop, or a
 * state property changes. A physics plugin implements it next to {@link IPhysicsPlugin}; code outside a plugin has no use
 * for it. A plugin added while components play collects them with `startedPhysicsComponents`.
 */
export interface IPhysicsComponentHost {
    readonly isPhysicsPlugin: true
    physicsComponentStarted(component: APhysicsComponent): void
    physicsComponentStopped(component: APhysicsComponent): void
    physicsComponentChanged(component: APhysicsComponent, key: string): void
}

/**
 * The viewer's physics plugin (the plugin with `isPhysicsPlugin`), or undefined. A viewer has one at a time: switching
 * engines is removing one plugin and adding the other.
 */
export function getPhysicsPlugin(viewer: ThreeViewer | undefined | null): IPhysicsPlugin | undefined {
    return findPhysicsPlugin(viewer) as IPhysicsPlugin | undefined
}

/** The viewer's physics plugin as its components' host (see {@link IPhysicsComponentHost}), or undefined. */
export function getPhysicsComponentHost(viewer: ThreeViewer | undefined | null): IPhysicsComponentHost | undefined {
    return findPhysicsPlugin(viewer) as IPhysicsComponentHost | undefined
}

function findPhysicsPlugin(viewer: ThreeViewer | undefined | null): {isPhysicsPlugin: true} | undefined {
    const plugins = viewer?.plugins as Record<string, unknown> | undefined
    if (!plugins) return undefined
    for (const k in plugins) {
        const p = plugins[k] as {isPhysicsPlugin?: true} | undefined
        if (p?.isPhysicsPlugin) return p as {isPhysicsPlugin: true}
    }
    return undefined
}
