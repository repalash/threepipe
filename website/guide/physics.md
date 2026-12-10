---
prev:
  text: 'Plugin System'
  link: './plugin-system'

next: false
---

# Physics

threepipe's physics is a set of plain data components in the core, a small contract the engine plugins implement, and a
few helpers. Each engine is an ordinary plugin that owns its world, its stepping, its sync and its debug view:

| Package | Plugin | Engine |
|---|---|---|
| [`@threepipe/rapier`](../package/rapier) | `RapierPhysicsPlugin` | [Rapier](https://rapier.rs) (WebAssembly; native shape casts and CCD, a cross-platform deterministic build) |
| [`@threepipe/cannon`](../package/cannon) | `CannonPhysicsPlugin` | [cannon-es](https://github.com/pmndrs/cannon-es) as [`@threepipe/cannon-es`](https://www.npmjs.com/package/@threepipe/cannon-es), threepipe's fork (pure JavaScript, small; the same results on the same JS engine; forces in N, Coulomb friction) |

Switching engines is removing one plugin and adding the other: the scene's components are the same data. A plugin of
your own (another engine, a GPU solver) reads the same components and implements as much of the contract as it can.

```ts
import {EntityComponentPlugin, PhysicsBodyComponent, PhysicsColliderComponent, getPhysicsPlugin} from 'threepipe'
import {RapierPhysicsPlugin} from '@threepipe/rapier/plugin'
import {CannonPhysicsPlugin} from '@threepipe/cannon'
import RAPIER from '@dimforge/rapier3d-compat'
import * as CANNON from '@threepipe/cannon-es'

const ecp = viewer.getPlugin(EntityComponentPlugin)!
ecp.addComponent(ground, PhysicsColliderComponent) // no body above it: a fixed collider
ecp.addComponent(box, PhysicsBodyComponent)         // an 'auto' collider from its geometry

await RAPIER.init()
let physics = viewer.addPluginSync(new RapierPhysicsPlugin(RAPIER))
// later, the same scene on cannon-es:
viewer.removePlugin(physics)
physics = viewer.addPluginSync(new CannonPhysicsPlugin(CANNON))
getPhysicsPlugin(viewer) // the viewer's physics plugin, whichever it is
```

## Examples

Each has an engine dropdown that switches between Rapier and cannon-es live, with the physics time and the body count:

- [Physics Playground](https://threepipe.org/examples/#rapier-physics-plugin): a brick wall, a plank tower, dominoes, a rain of boxes and balls, a kinematic sweeper, balls thrown with a click.
- [Demolition](https://threepipe.org/examples/#physics-demolition): a tower of 360 blocks, a wrecking ball on a rope joint, a cannon.
- [Marble Run](https://threepipe.org/examples/#physics-marble-run): ramps, a kinematic paddle wheel and lift, sensors counting marbles.
- [Ragdolls](https://threepipe.org/examples/#physics-ragdolls): a skinned character as a ragdoll from its own skeleton, down the stairs.
- [Character](https://threepipe.org/examples/#physics-character): the character controller on steps, slopes, crates and moving platforms.

## Components

Plain data (like Box3D's definition structs), saved with their objects, with a generated UI. They are built in the
engine when the EntityComponentPlugin starts (plays) and removed when it stops, which puts the objects back where they
were. The EntityComponentPlugin knows them from the start, so a scene saved with them loads with any engine or none.

- `PhysicsBodyComponent`: `type` (dynamic, static, kinematic: a kinematic body follows its object, moved by an
  animation, code or a gizmo, as a velocity so what it carries moves with it), `mass` (0: the object's
  `userData.physicsMass`, else from the colliders' density; a `physicsMass` of 0 makes a dynamic body static, as
  threepipe's ground plane is marked), `linearDamping`, `angularDamping`, `gravityScale`, `lockRotation`, `ccd`,
  `canSleep`, `startAsleep`, initial `linearVelocity` and `angularVelocity`, `enabled`.
- `PhysicsColliderComponent`: `shape` (auto, box, sphere, capsule, cylinder, cone, hull, trimesh, heightfield), fitted to
  the object's geometry (`fit`) or from `halfExtents`, `radius`, `halfHeight`, `axis` and an offset; `density`,
  `friction`, `restitution`, `materialId`; `sensor`; `filterLayer` and `filterMask` (16 bits); `contactEvents`,
  `hitEvents` and `hitThreshold`. It goes on the nearest body on its object or a parent; with none, it is fixed.
- `PhysicsJointComponent`: `type` (fixed, revolute, prismatic, spherical, distance) between its object's body and
  `target`'s (a uuid or name, or `targetObject` from code, which a running joint follows when it changes; none: the world; a target that is not in the scene, removed or misspelled, makes no joint
  until it is there, never a joint to the world, and a name that never matched is warned about once); `frameA`/`frameB` from each body's origin, the frames' x axis the joint's
  axis (`autoFrameB`: where frame A is at the start); `collideConnected`; limits (spherical: a swing cone and a twist);
  a velocity or position motor; a spring in hertz and damping ratio; `breakForce`.
- `CharacterControllerComponent`: a capsule or box character whose origin is at its feet; `mode` kinematic (collide
  and slide) or dynamic (a floating rigid body); `stepHeight`, `maxSlope`, `snapDistance`, speeds, `pushBodies`, `mass`.
  The game sets `move` and `jump`; it reads `grounded`, `groundNormal`, `groundObject` and `velocity`.

- `RagdollComponent`: any skinned character as a ragdoll from its own skeleton: a capsule body per bone segment (radii
  from the vertices skinned to each bone, masses by volume), spherical joints to the parent parts with a swing cone and a
  twist limit, the bones turned to the bodies every frame. `active` (at play, else `activate()`), `mass`,
  `swingLimit`, `twistLimit`, `minBoneLength`, `excludeBones`; `applyImpulse`, `setVelocity`. It only uses the
  components above, so it runs on any engine.

Changing a property while the scene plays updates the body (some, like `startAsleep` and the initial velocities, take
effect at the next play or `reset()`). A collider's material, filter and event settings (`friction`, `restitution`,
`density`, `materialId`, `filterLayer`, `filterMask`, `contactEvents`, `hitEvents`, `hitThreshold`) go on the live
collider; a shape change rebuilds it, and the touches it still has carry on (no `touchEnd` and new `touchBegin`; the
ones it lost end after the next step). A character's speeds, friction, jump, slopes and mass change in place; its shape
or mode (`CharacterControllerComponent.BodyKeys`) makes its body again where the old one was, at its velocity.

Array properties (`halfExtents`, the frames, the initial velocities, `lockRotation`) are values, as in every
component's state: assign a new array to change one (`c.halfExtents = [1, 2, 1]`). The arrays a component hands out
are frozen, so `c.halfExtents[0] = 1` throws instead of changing nothing.

### Per step: `fixedUpdate`

The physics steps at a fixed rate (120 Hz), so a frame has zero to several steps. A component's `fixedUpdate(dt)` runs
before each step while the scene plays, in `ExecutionOrder`, before its `update` of the frame; the plugin's
`beforeStep` event comes just before it. Apply forces there: `applyForce` lasts one step, so a force applied once a
frame in `update` acts in one of the frame's steps (half the impulse at 60 fps, a quarter at 30). Set a character's
`move` there too when it changes per step. Impulses and velocity changes are fine from `update`.

```ts
class Thruster extends Object3DComponent {
    static ComponentType = 'Thruster'
    force = 50
    fixedUpdate() {
        getPhysicsPlugin(this.ctx?.viewer)?.applyForce(this.object, {x: 0, y: this.force, z: 0})
    }
}
```

## Units

Everything is in scene units except masses (kg) and time (s). Engines are tuned for metres (sleep thresholds, contact
slop), so a scene in other units sets the world's `lengthUnitsPerMeter` (100 for centimetres). That scales only the
engines' tolerances, not the values you give:

- Gravity is in scene units per second squared: -981 in a centimetre scene.
- `density` is kg per cubic scene unit: a 1 m cube at density 1 is 1 kg in a metre scene; in a centimetre scene that cube
  is 100 units wide and density 1 makes it 1,000,000 kg. Set densities per cubic unit, or a body's `mass`.
- Speeds (a character's `maxSpeed`, `jumpSpeed`, velocities) are scene units per second; a character's `mass` is kg.

## The contract: IPhysicsPlugin

What code outside a physics plugin can rely on (gameplay, the editor's play mode, the core character controller):

- `running`, `gravity`, `lengthUnitsPerMeter`, `stepRate`, `maxStepsPerFrame`, `budget`, `timeSource` (the plugin's own
  settings, the same names on every engine), `stepOnce()`, `simulate(seconds)`, `reset()` (the poses from the start of the play, the world rebuilt in
  the order the components started; no engine state is restored, there is no rollback), `bodyCount`, `frameTimeMs`.
- Bodies by object: `setVelocity`, `getVelocity`, `getPose` (the body's pose in the simulation: its object is drawn
  between the last two steps, so code that runs per step reads this), `applyImpulse(impulse, atPoint?)`, `applyForce`
  (for the next step: see `fixedUpdate` above), `setKinematicTarget`, `setPose`, `wake`, `sleep`, `isSleeping`, `getMass`. Setting `gravity`
  wakes the sleeping bodies.
- Queries: `raycast`, `raycastAll`, `shapeCast` (the fraction of the translation, the normal, whether it started
  inside), `overlap` (contact planes: normal, depth, point; with a margin), with `{mask, layer, exclude,
  includeSensors, predicate}` (`mask`: the layers to hit; `layer`: the query's own layers, which the colliders' masks
  must accept too, as in the simulation; without it the masks are not checked). A hit has the object, the collider,
  point, normal, distance, materialId and the hit body's velocity at the point (a moving platform). Rays are solid: one
  that starts inside a collider hits it at distance 0, at its origin, the normal against the ray. Queries see what
  changed since the last step (a `setPose`, a new collider) at once. A query shape is a plain description: the plugins
  cache their engine shapes by its sizes, so changing a description between calls is fine (point, vertex and height
  arrays are compared by identity: pass a new array to change them). `raycast` and `shapeCast` take an `out` hit (`createPhysicsRayHit()`,
  `createPhysicsShapeHit()`) to write into: code that queries every step reuses one, nothing allocated for the result.
- Events (`addEventListener`, typed by `PhysicsPluginEventMap`: `getPhysicsPlugin(viewer)?.addEventListener('hit', e => ...)`
  works with any engine), collected each fixed step and dispatched after it, on the plugin and to the objects' components, at two
  levels as Godot's `body_entered` and `body_shape_entered`. Body events: `touchBegin`/`touchEnd` once per pair of
  bodies (at its first touching collider pair, after its last; a body with two colliders landing gets one), and
  `sensorEnter`/`sensorExit` once per sensor and body; `other` is always the other body, the colliders are in the
  event. Collider events: `colliderTouchBegin`/`colliderTouchEnd` and `colliderSensorEnter`/`colliderSensorExit` per
  collider pair. Also `hit` (point, normal, the approach speed, per contact start) and `jointBreak` (a breakable joint
  went: its object, its target, the force). Components get body events on the bodies' objects (`onTouchBegin(event,
  otherBody)`, `onSensorEnter`; a sensor's object too), collider events on the colliders' objects
  (`onColliderTouchBegin(event, otherCollider)`...), and `onHit`, `onJointBreak`. Also `beforeStep` and `step` around each
  step, and `error` when the engine fails (the simulation stops until `running` is set again). A listener that throws
  is reported and stops nothing. A removed collider ends its
  touches at once; removed by a listener while a step's events are dispatched, the events of its pairs still queued
  are dropped (no begin is seen without its end). A kinematic body touching a fixed or kinematic collider with contact
  events reports it too.
- `capabilities`: what the plugin does natively, emulated or not at all (shapes, CCD, queries, joints, limits, motors,
  springs, breakable joints, determinism, the character controller). A shape or joint type missing from a record is
  not supported (a type added to the contract later reads so for older plugins).
- `contractVersion`: the `PHYSICS_CONTRACT_VERSION` the plugin implements. It goes up when the contract gets a member
  that callers may use; check it before calling a newer member on a plugin you did not ship with.
- Characters: the plugin runs its `CharacterControllerComponent`s itself, on its engine's controller or the core movers
  (`capabilities.characterController` says which); a mover (`ICharacterMover`) can carry on from the one it replaces.

A body made with the engine's own API (a vehicle, a damage hull) takes part in the contract once adopted:
`plugin.adoptBody(object, engineBody, {contactEvents, hitEvents, hitThreshold, follow})` (each engine takes its own body
type: a Rapier `RigidBody`, a cannon-es `Body`) gives `object` the body methods, its colliders' events and its place
in the queries, and moves it with the body; `releaseBody(object)` gives the body back, still in the world. After its
colliders change (a rebuilt hull), call `adoptBody` again: a swap sends no body-level `touchEnd` / `touchBegin`. Not part of
`IPhysicsPlugin` (the signature is the engine's): see [`@threepipe/rapier`](../package/rapier) and
[`@threepipe/cannon`](../package/cannon).

Fixed level geometry made with the engine's API (Rapier's `createFixedColliders`, static cannon-es bodies) is skipped by
the queries until adopted: `plugin.adoptColliders(object, engineColliders, {contactEvents, hitEvents, hitThreshold})`
(Rapier colliders with no body or on a fixed body, cannon-es static bodies) makes them take part as a fixed collider
component's, named `object` in the queries and events; `releaseColliders(object)` gives them back.

Engine colliders a package brings for a `PhysicsBodyComponent`'s body (a damage hull on the user's car, which keeps its
body component, controllers, joints and damping) go through a collider provider:
`plugin.setColliderProvider(object, {attach(body), detach(body), colliders()}, {contactEvents, hitEvents, hitThreshold})`.
The plugin calls `attach(body)` each time the component's engine body is made (the play starts, a reset, a setting that
remakes the body), after the component's own colliders; the colliders it returns take part as an adopted body's do, and
the body gets no fallback collider. A rebuild of the component's colliders on the same body leaves them; `detach(body)`
comes before the body goes, and a remade body's new colliders carry its touches on. After the provider changed its
colliders itself, `plugin.refreshColliders(object)` (no body-level `touchEnd` / `touchBegin` either). Mass: on Rapier the
colliders keep their own (the component's `mass` scales its collider components' colliders only); on cannon-es, which
has one mass per body, the provider's optional `mass()` is added to the component's. Set before the play it waits for
the body; `setColliderProvider(object, null)` detaches it (its touches end) and the fallback comes back. Not for a
character (ignored, warned).

A package that solves a contact itself and turns the engine's off (vehicle-damage's crush) keeps the touch events
right with `plugin.holdContact(colliderA, colliderB, hit?)` (Rapier colliders, cannon-es shapes): the pair touches while
the engine's contact or a hold keeps it, a new pair begins with the next step's events (with `hit`, `{point, normal,
speed}`, a `hit` event by the colliders' thresholds), and `plugin.releaseHeldContact(colliderA, colliderB)` ends it when
nothing else keeps it. A hold also ends with its collider (removed, or rebuilt: hold the new one before the next step).

### Extending an engine

Engine settings the components don't have go through the engine plugin, never a patch of it:

- Options read at each build, from code: `bodyOptions`, `colliderOptions` (Rapier) / `shapeOptions` (cannon), the
  fallback collider's (`fallbackColliderOptions` / `fallbackShapeOptions`) and the characters' (`characterOptions`),
  each in the engine's own terms; cannon's `contactMaterial(idA, idB, defaults)` gives a pair of `materialId`s their
  contact material.
- Build events, with the engine objects: `bodyBuilt`, `colliderBuilt` and `jointBuilt` on the plugin, sent each time
  it makes a body, a collider or a joint from a component. A tweak made once from code is lost when the plugin rebuilds
  the object (a state change that remakes it, `reset()`, the next play); made in a listener, it is made again on every
  build. Their listeners are guarded as the physics events'.

```ts
rapier.addEventListener('colliderBuilt', ({component, collider}) => {
    if (component?.materialId === 7) collider.setActiveHooks(RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS)
})
```

They carry engine objects, so they are not part of `IPhysicsPlugin`: see each package's page.

What the core components call on the plugin (`physicsComponentStarted`, `Stopped`, `Changed`) is a separate interface,
`IPhysicsComponentHost`, which a plugin implements next to `IPhysicsPlugin` (`getPhysicsComponentHost(viewer)`).

## Helpers

A plugin uses them or not:

- `FixedStepClock`: the fixed step, the step cap and frame budget, the interpolation fraction, the recording clock.
- `PoseSnapshot`: the objects' poses saved at play, restored at stop.
- `shapeFromObject`, `shapeFromCollider`: a mesh or group as a core shape (primitives kept only while their vertices
  are the constructor's), in a body's frame or world space; `shapeVolume`, `convexHull`.
- `KinematicCharacter`, `DynamicCharacter`: the core characters, on `shapeCast`, `overlap` and `raycast`, with the plane
  solver ported from Box3D (`solvePlanes`, `clipVector`, `springDamper`).
- `copyPhysicsSettings(from, to)`: the settings every engine has (gravity, step rate, step cap, budget, length unit,
  time source, running) to the next plugin on an engine switch.
- `PhysicsBodyPairs`: the body events from the collider pairs' as a plugin dispatches them (a plugin queues collider
  events only).
- `dispatchPhysicsEvent`, `setObjectWorldPose`, `springCoefficients`, `effectiveMass`.

## Engines compared

| | Rapier | cannon-es |
|---|---|---|
| Capsule, cone, hull | native | a capsule from spheres and a cylinder; cone and hull as convex polyhedra |
| Triangle mesh | native (static and dynamic) | static: thin prisms (cannon-es's Trimesh collides with spheres and planes only), on bodies of 64 near each other; dynamic: its hull. 30 balls on 9,800 triangles: 17 ms a frame (Rapier 0.5 ms); as a heightfield 3.3 ms |
| CCD | yes | emulated: a fast body's bounding sphere swept along its step, moved to the hit |
| Shape cast, overlap | native | through cannon-es's narrowphase (a cast steps and bisects) |
| Joint limits | revolute, prismatic, spherical (square swing cone), rope | spherical (symmetric twist), prismatic, rope; no revolute limits |
| Motors | revolute, prismatic | revolute (a position motor as a velocity motor) |
| Breakable joints | no (rapier.js does not expose joint impulses) | emulated (from the joint equations' forces after each step) |
| Character | Rapier's KinematicCharacterController | the core one |
| Determinism | same build; with the deterministic build (pass `deterministic: true`): cross-platform | same JS engine (cannon-es and the plugin use `Math.pow`, `exp` and `atan2`, which JS engines may round differently) |
| Friction, force caps | Coulomb; caps and motors in N | the same (the fork; cannon-es 0.20 had friction from gravity per contact point, and caps that acted step-rate times stronger) |
| Cost of a big awake stack | the demolition tower (360 boxes, Node): about 5 ms a step while it settles, asleep within 2 s | about 30 ms a step (box against box in pure JavaScript); all 360 still awake after 2 s at 10 solver iterations (no warm starting: a tall stack's contacts converge slowly), asleep within 6 s at 40 |
