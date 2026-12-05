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
| [`@threepipe/rapier`](../package/rapier) | `RapierPhysicsPlugin` | [Rapier](https://rapier.rs) (WebAssembly; the reference: every feature, deterministic builds) |
| [`@threepipe/cannon`](../package/cannon) | `CannonPhysicsPlugin` | [cannon-es](https://github.com/pmndrs/cannon-es) (pure JavaScript, small, deterministic) |

Switching engines is removing one plugin and adding the other: the scene's components are the same data. A plugin of
your own (another engine, a GPU solver) reads the same components and implements as much of the contract as it can.

```ts
import {EntityComponentPlugin, PhysicsBodyComponent, PhysicsColliderComponent, getPhysicsPlugin} from 'threepipe'
import {RapierPhysicsPlugin} from '@threepipe/rapier/plugin'
import {CannonPhysicsPlugin} from '@threepipe/cannon'
import RAPIER from '@dimforge/rapier3d-compat'
import * as CANNON from 'cannon-es'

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
  `target`'s (a uuid or name; none: the world); `frameA`/`frameB` from each body's origin, the frames' x axis the joint's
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
effect at the next play or `reset()`).

## The contract: IPhysicsPlugin

What code outside a physics plugin can rely on (gameplay, the editor's play mode, the core character controller):

- `running`, `gravity`, `lengthUnitsPerMeter`, `reset()` (the poses from the start of the play, the world rebuilt in
  the order the components started; no engine state is restored, there is no rollback), `bodyCount`, `frameTimeMs`.
- Bodies by object: `setVelocity`, `getVelocity`, `applyImpulse(impulse, atPoint?)`, `applyForce` (for the next step),
  `setKinematicTarget`, `setPose`, `wake`, `sleep`, `isSleeping`, `getMass`.
- Queries: `raycast`, `raycastAll`, `shapeCast` (the fraction of the translation, the normal, whether it started
  inside), `overlap` (contact planes: normal, depth, point; with a margin), with `{mask, layer, exclude,
  includeSensors, predicate}` (`mask`: the layers to hit; `layer`: the query's own layers, which the colliders' masks
  must accept too, as in the simulation). A hit has the object, the collider, point, normal, distance, materialId and the hit body's velocity at
  the point (a moving platform).
- Events, collected each fixed step and dispatched after it, on the plugin and to the objects' components:
  `touchBegin`/`touchEnd` (a pair id), `hit` (point, normal, the approach speed), `sensorEnter`/`sensorExit`. A
  component gets them as `onTouchBegin(event, other)`, `onHit`, `onSensorEnter`... A removed collider ends its
  touches at once.
- `capabilities`: what the plugin does natively, emulated or not at all (shapes, CCD, queries, joints, limits, motors,
  springs, breakable joints, determinism, the character controller).
- `createCharacter?(component)`: an engine's own character controller (Rapier's); otherwise the core one runs.

## Helpers

A plugin uses them or not:

- `FixedStepClock`: the fixed step, the step cap and frame budget, the interpolation fraction, the recording clock.
- `PoseSnapshot`: the objects' poses saved at play, restored at stop.
- `shapeFromObject`, `shapeFromCollider`: a mesh or group as a core shape (primitives kept only while their vertices
  are the constructor's), in a body's frame or world space; `shapeVolume`, `convexHull`.
- `KinematicCharacter`, `DynamicCharacter`: the core characters, on `shapeCast`, `overlap` and `raycast`, with the plane
  solver ported from Box3D (`solvePlanes`, `clipVector`, `springDamper`).
- `dispatchPhysicsEvent`, `setObjectWorldPose`, `springCoefficients`, `effectiveMass`.

## Engines compared

| | Rapier | cannon-es |
|---|---|---|
| Capsule, cone, hull | native | a capsule from spheres and a cylinder; cone and hull as convex polyhedra |
| Triangle mesh | native (static and dynamic) | static: thin prisms (cannon-es's Trimesh collides with spheres and planes only); dynamic: its hull |
| CCD | yes | emulated: a fast body's bounding sphere swept along its step, moved to the hit |
| Shape cast, overlap | native | through cannon-es's narrowphase (a cast steps and bisects) |
| Joint limits | revolute, prismatic, spherical (square swing cone), rope | spherical (symmetric twist), prismatic, rope; no revolute limits |
| Motors | revolute, prismatic | revolute (a position motor as a velocity motor) |
| Breakable joints | no (rapier.js does not expose joint impulses) | yes |
| Character | Rapier's KinematicCharacterController | the core one |
| Determinism | same build (the deterministic build: cross-platform) | yes (pure JavaScript) |
| Cost of a big awake stack | the demolition tower (360 boxes, Node): 4.3 ms a step while it settles, asleep within 2 s | about 20 ms a step (box against box in pure JavaScript); 299 of the 360 still awake after 2 s |
