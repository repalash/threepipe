---
prev:
  text: '@threepipe/plugin-character-creator'
  link: './plugin-character-creator'

next:
  text: '@threepipe/cannon'
  link: './cannon'

aside: false
---

# @threepipe/rapier

[Rapier](https://rapier.rs) physics for [three.js](https://threejs.org) scenes, with a [threepipe](https://threepipe.org/) plugin.

[Github](https://github.com/repalash/threepipe/tree/master/plugins/rapier) &mdash;
[Example](https://threepipe.org/examples/#rapier-physics-plugin) &mdash;
[API Reference](https://threepipe.org/docs/)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/rapier.svg)](https://www.npmjs.com/package/@threepipe/rapier)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-green.svg)](https://opensource.org/license/apache-2-0/)

```bash
npm install @threepipe/rapier @dimforge/rapier3d-compat
```

<iframe src="https://threepipe.org/examples/rapier-physics-plugin/" style="width:100%;min-height:600px;border:none;" loading="lazy" title="Threepipe Rapier Physics Plugin Example"></iframe>

Two entry points:

| Import | What | Needs |
|---|---|---|
| `@threepipe/rapier` | `RapierPhysics`: a fixed-step world with three.js objects following its bodies; collider helpers; a debug line view | three.js, your Rapier module |
| `@threepipe/rapier/plugin` | `RapierPhysicsPlugin`: threepipe's core physics components (bodies, colliders, joints, characters) on Rapier, `IPhysicsPlugin`, and everything of `.` | threepipe, your Rapier module |

In a threepipe project import everything from `@threepipe/rapier/plugin`: it uses threepipe's three.js (threepipe's bundle has its own), and it has its own copy of what `.` exports, so a class from `.` is not the plugin's.

## What it does

- **A fixed timestep**: the world steps at 120 Hz (`stepRate`) from the frame time, at most `maxStepsPerFrame` steps a frame (12, so a slow frame can't start a death spiral; the time over it is dropped once). An optional `budget` limits a frame's steps by their measured cost. The same steps from the same state give the same result (across machines with Rapier's deterministic build).
- **Objects follow bodies** (`bind(object, body)`), drawn between the last two steps (interpolated), so motion is smooth at any frame rate. A sleeping body is skipped (one `isSleeping()` call), a body that falls asleep gets its final pose once, and a fixed body is never visited. It writes `position`, `quaternion` and `matrix` directly, and the loop allocates nothing (rapier.js 0.21's pose getters still box their floats: about 84 bytes per awake body per frame). `update()` returns whether anything moved: redraw only then, so **a resting scene stops redrawing**.
- **Objects driving kinematic bodies** (`drive(object, body)`): the body follows the object (moved by code, an animation, a gizmo) over the frame's steps and pushes dynamic bodies.
- **The clock hook**: `clock(deltaTime)` returns the frame's time step. A frame with no time in it changes nothing (no step, no write, no redraw), which a converge-mode recording needs.
- **Impacts** (`onImpact`): point, normal, impulse, forces and the two colliders and bodies, for colliders with an `impactThreshold`. Contact start and stop (`onCollision`) for colliders with `collisionEvents` and sensors.
- **CCD** per body (`ccd`, `softCcd`), and `maxCcdSubsteps` for the world.
- **Colliders from meshes**: box, sphere, capsule, cylinder, convex hull, triangle mesh, or `auto` from the geometry type (`objectColliderDesc`, `addObject`); fixed triangle meshes for a level (`createFixedColliders`, with visibility).
- **A debug view** (`RapierDebugView`): lines along every collider.

## Your Rapier

The package never imports Rapier at runtime: you pass your module in, so there is one copy of its WebAssembly and any build works:

- `@dimforge/rapier3d-compat`: the standard build (WebAssembly inlined, loaded by `init()`);
- `@dimforge/rapier3d-deterministic-compat`: bit-identical results across platforms; tell the plugin (`new RapierPhysicsPlugin(RAPIER, {deterministic: true})`) so its `capabilities` say so, since both builds report the same version (same API; the types come from the standard build, so it may need `as any as RapierModule`).

Tested with Rapier 0.21 (the peer range is `~0.21.0`): `RapierPhysics.step` uses rapier.js internals on 0.21 only, and another version gets the public `World.step` and a console warning.

## three.js

```ts
import * as THREE from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {RapierPhysics, RapierDebugView} from '@threepipe/rapier'

const physics = await RapierPhysics.create(RAPIER) // awaits RAPIER.init()

// a fixed ground, a box from a mesh (body and collider at the mesh's world pose, the mesh bound to the body)
physics.addFixedBox({x: 10, y: 0.5, z: 10}, {x: 0, y: -0.5, z: 0})
const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial())
box.position.set(0, 4, 0)
scene.add(box)
physics.addObject(box)

// or a body of your own, bound to any object
const {body} = physics.addBall(0.5, {position: {x: 0.2, y: 6, z: 0}})
physics.bind(ballMesh, body)

const debug = new RapierDebugView(physics)
scene.add(debug.lines)
debug.visible = true

const clock = new THREE.Clock()
renderer.setAnimationLoop(() => {
    // steps the world and moves the bound objects; true when something moved
    if (physics.update(clock.getDelta())) renderer.render(scene, camera)
})
```

Bodies live in world space. A bound object can be nested: its local pose is made through its parent's world matrix, taken when it is bound (`refreshParent(object)` after the parent moves).

Drive the steps yourself with `advance(dt)` (returns the steps and the interpolation `alpha`) or `step()`, and read the poses from the bodies.

Hooks run around every fixed step: `beforeStep` (game logic, inputs) and `afterStep`. Each binding's `prevPos`/`prevRot` is the start of the interpolation, stored before a frame's last step only; with `storePosesEveryStep` it is stored before every step, so a `beforeStep` hook reads the pose the last step left from it without a call into Rapier (a replay recorder). `lastSteps`, `lastCap` and `lastBudgetMs` describe the last frame's stepping, for a frame-time graph.

Contact filters (Rapier's `filterContactPair` physics hook): push a function to `contactFilters` and set `ActiveHooks.FILTER_CONTACT_PAIRS` on the colliders it is about (`collider.setActiveHooks`). During each step Rapier asks about every pair with such a collider whose bounds overlap; the pair gets contacts only if every filter returns true (else no impulse, no events, and the CCD skips it). The filters run inside the world step, so they must not call into the world: decide from state a `beforeStep` hook prepared. Without a filter every pair is kept.

### The clock

```ts
// a recording: one video frame of time per captured frame, none while a frame converges
physics.clock = (deltaTime) => recording ? (frameReady ? 1 / 30 : 0) : deltaTime
```

`frameDelta` is the frame's time step from the clock, `frameTime` the time the drawn world moved (less than the frame time when the step cap or the budget dropped some): move what follows the physics (a chase camera) by it.

### Impacts

```ts
const {body} = physics.addBox({x: 1, y: 0.5, z: 2}, {position: {x: 0, y: 5, z: 0}}, {mass: 1000, impactThreshold: 20000})
physics.onImpact(e => console.log(e.point, e.normal, e.impulse, e.body1 === body || e.body2 === body))
```

Thresholds are forces (N, impulse / dt): at 120 Hz a light tap is ~2 kN. A resting body pushes on its support every step, so a threshold of 0 reports every resting contact.

The point and normal cost a `world.contactPair` query per event. Listeners that read only the forces and colliders can turn them off: `new RapierPhysics(RAPIER, {impactContacts: false})` (or `physics.impactContacts = false`); they are zero then.

## threepipe

`RapierPhysicsPlugin` reads threepipe's core physics components (`PhysicsBodyComponent`, `PhysicsColliderComponent`,
`PhysicsJointComponent`, `CharacterControllerComponent`, from `threepipe`) and implements threepipe's `IPhysicsPlugin`.
The same scene runs on [`@threepipe/cannon`](./cannon) too: switching engines is removing one plugin and adding the other.
See [Physics](../guide/physics) for the components, the contract and the core helpers.

```ts
import {EntityComponentPlugin, Mesh, BoxGeometry, PhysicalMaterial, PhysicsBodyComponent, PhysicsColliderComponent, ThreeViewer} from 'threepipe'
import {RapierPhysicsPlugin} from '@threepipe/rapier/plugin'
import RAPIER from '@dimforge/rapier3d-compat'

const viewer = new ThreeViewer({canvas, plugins: [EntityComponentPlugin]})
await RAPIER.init()
const rapier = viewer.addPluginSync(new RapierPhysicsPlugin(RAPIER)) // or `await plugin.init(RAPIER)` later
const ecp = viewer.getPlugin(EntityComponentPlugin)!

const ground = viewer.scene.addObject(new Mesh(new BoxGeometry(20, 1, 20), new PhysicalMaterial()))
ground.position.y = -0.5
ecp.addComponent(ground, PhysicsColliderComponent) // no body above it: a fixed collider

const box = viewer.scene.addObject(new Mesh(new BoxGeometry(1, 1, 1), new PhysicalMaterial()))
box.position.y = 4
const body = ecp.addComponent(box, PhysicsBodyComponent).component // with no collider component: an 'auto' collider
body.mass = 10

rapier.raycast({x: 0, y: 10, z: 0}, {x: 0, y: -1, z: 0}, 100) // {object, point, normal, distance, ...}
rapier.applyImpulse(box, {x: 0, y: 50, z: 0})
rapier.reset() // the poses from the start of the play, the world rebuilt (it replays)

ecp.stop()  // removes the bodies and puts the objects back where they were before start
ecp.start() // plays again from the same state
```

A play after a stop (or a `reset()`) replays the first one exactly for bodies with one collider each. A body with several
colliders (a compound) can differ slightly: Rapier's broad phase and contact order keep state that removing and
re-creating bodies does not reset. Each fresh viewer gives the same result every time.

- **Components are data**, saved with their objects (in the scene file), with a generated UI in the object's Components folder. When the EntityComponentPlugin starts, each is built in the world; when it stops, it is removed and the objects get their poses from before the start back. They never run per frame. `rapier.bodyOf(object)`, `rapier.colliderOf(component)` and `rapier.jointOf(component)` give the Rapier objects while they play; `rapier.objectOfCollider(collider)` finds the object from an impact.
- **The contract** (`IPhysicsPlugin`): bodies by object (`setVelocity`, `getVelocity`, `applyImpulse`, `applyForce` for the next step, `setKinematicTarget`, `setPose`, `wake`, `sleep`, `getMass`), queries (`raycast`, `raycastAll`, `shapeCast`, `overlap` with contact planes; mask, excluded objects, sensors, a predicate), events (`touchBegin`/`touchEnd` per body pair and `colliderTouchBegin`/`colliderTouchEnd` per collider pair, `hit` with the approach speed, `sensorEnter`/`sensorExit` and their collider ones) on the plugin and to the objects' components (`onTouchBegin`, `onHit`, ...), `reset()` and `capabilities`.
- **Joints**: fixed, revolute, prismatic, spherical (twist and swing limits, the swing per axis: a square cone), distance (a rope, or a spring in hertz and damping ratio); revolute and prismatic limits and motors. The frames' x axis is the joint's axis. rapier.js does not expose joint impulses: `breakForce` is not supported.
- **Characters**: a `CharacterControllerComponent` in 'kinematic' mode runs on Rapier's KinematicCharacterController (collide and slide, autostep, snap to ground, pushing dynamic bodies; `engineCharacters: false` for the core mover), in 'dynamic' mode on the core floating rigid body.
- **Rapier-only options** from code, read at each build (they win over the component's values): `rapier.bodyOptions = c => ({dominance: 1})`, `rapier.colliderOptions = c => ({impactThreshold: 20000})` (impacts through `rapier.physics.onImpact`), `rapier.fallbackColliderOptions = c => ({friction: 0.3})` for the collider a body without collider components gets from its meshes, `rapier.characterOptions = c => ({body: {dominance: 1}, collider: {...}})` for characters. `ColliderOptions` also has Rapier's `activeHooks` (the collider's pairs go through `rapier.physics.contactFilters`), `solverGroups` (packed with `collisionGroups(membership, filter)`: a pair that doesn't match still touches, but pushes nothing), `frictionCombineRule`, `restitutionCombineRule` and `contactSkin`.
- **Build events** with the Rapier objects, so you never patch the plugin: `bodyBuilt` `{component, object, body}` (a body component's or a character's body, with its colliders, mass and velocities set), `colliderBuilt` `{component, object, body, collider}` (`component` null for a body's fallback or a character's collider, `body` null for a collider fixed in the world) and `jointBuilt` `{component, joint}`. Each is sent synchronously when the plugin makes the object, and again every time it makes it again (a state change that rebuilds it, `reset()`, the next play): a tweak made in a listener is made again on each, where one made once from code is lost at the next rebuild. A listener that throws is reported and the build goes on.

  ```ts
  rapier.addEventListener('bodyBuilt', ({object, body}) => {
      if (object.name === 'car') body.setAdditionalMass(200, true)
  })
  ```
- **One system loop** on the viewer's `preFrame` (order -1): it steps the world, moves the objects of awake bodies, and calls `viewer.setDirty()` and `renderManager.resetShadows()` once, only when something moved (no per-object `setDirty`).
- **The code API feeds the same loop**: make bodies with `rapier.physics` and `rapier.bind(object, body)` (the object follows the body, nothing more).
- **Bodies made with Rapier's API in the contract**: `rapier.adoptBody(object, body, {contactEvents, hitEvents, hitThreshold, follow})` makes the body take part as if a component made it: `object` gets the body methods (`hasBody`, `getVelocity`, `applyImpulse`...), its colliders' touch, hit and sensor events (none unless asked; a sensor's always; touches it is in already begin with the next step) and the queries name `object`, and it follows the body (`follow: false` to leave it). The body stays yours: `rapier.releaseBody(object)` gives it back (its touches end, it stays in the world, its colliders' active events are restored); `reset()` and the play's stop leave it. Colliders added or removed later: call `adoptBody` again. A vehicle body, a damage hull:

  ```ts
  const {body} = rapier.physics!.addBox({x: 1, y: 0.5, z: 2}, {position: {x: 0, y: 2, z: 0}})
  rapier.adoptBody(car, body, {contactEvents: true, hitEvents: true, hitThreshold: 2})
  rapier.addEventListener('hit', e => { if (e.objectA === car || e.objectB === car) console.log('crash', e.speed) })
  rapier.applyImpulse(car, {x: 0, y: 0, z: 500})
  ```
- **Colliders made with Rapier's API in the contract** (a level from `createFixedColliders`): `rapier.adoptColliders(object, colliders, {contactEvents, hitEvents, hitThreshold})` takes colliders with no body, or on a fixed body, as a fixed collider component's: the queries (`raycast`, `shapeCast`, `overlap`, and so the core character's ground probe) see them and name `object`, and they send touch, hit and sensor events by the options. Without it the queries skip them, though bodies collide with them. `object` gets no body (`hasBody` is false; a collider on a moving body: `adoptBody`). They stay yours: `rapier.releaseColliders(object)` gives them back (their touches end, they stay in the world); `reset()` and the play's stop leave them. Colliders added or removed later: call `adoptColliders` again with all of them.

  ```ts
  const level = createFixedColliders(rapier.physics!, levelRoot)
  rapier.adoptColliders(levelRoot, level.colliders.map(c => c.collider))
  ```
- **A package's colliders on a body component's body**: `rapier.setColliderProvider(object, provider, {contactEvents, hitEvents, hitThreshold})` puts colliders made with Rapier's API on the body of `object`'s `PhysicsBodyComponent` (a damage hull on the user's car: its body component, controllers, joints and damping stay). `provider.attach(body)` is called each time the component's body is made (the play starts, a reset, a setting that remakes the body), after the component's own colliders and before the mass and `colliderBuilt` / `bodyBuilt`; the colliders it returns take part as an adopted body's do (events by the options, the queries name `object`, `colliderBuilt` with `component` null) and the body gets no fallback collider. A rebuild of the component's colliders on the same body leaves them; `provider.detach(body)` comes before the body goes (removed, remade, the play stopped), and a remade body's new colliders carry its touches on. After the provider changed its colliders itself: `rapier.refreshColliders(object)` (it reads `provider.colliders()`; no body-level `touchEnd` / `touchBegin`). The colliders keep their own masses; the component's `mass` scales its collider components' colliders only. Set before the play it waits for the body, the play's stop keeps it, `setColliderProvider(object, null)` detaches it (its touches end) and the fallback comes back; removing the plugin forgets all. Not for a character (ignored, warned).

  ```ts
  let hull: RAPIER.Collider[] = []
  rapier.setColliderProvider(car, {
      attach: body => hull = cells.map(c => rapier.physics!.world.createCollider(c, body)),
      detach: () => { for (const c of hull) rapier.physics!.world.removeCollider(c, true); hull = [] },
      colliders: () => hull,
  }, {contactEvents: true, hitEvents: true})
  ```
- **A contact the engine doesn't see**: `rapier.holdContact(colliderA, colliderB, hit?)` counts a contact a package solves itself
  (it turned the engine's off, as vehicle-damage's crush does) with the engine's: the pair touches while the engine's
  contact or a hold keeps it. A new pair begins with the next step's events (by the colliders' contact events) and, with
  `hit` (`{point, normal, speed}`), sends a `hit` when a collider has hit events and the speed reaches its threshold; a
  pair touching already goes on. Each hold needs its `rapier.releaseHeldContact(colliderA, colliderB)`: the pair ends with the next
  step's events when nothing keeps it. A hold also ends with its collider (removed, or rebuilt: hold the new one before
  the next step, as after `refreshColliders`). Both colliders must be the plugin's (a component's, an adopted body's or a
  provider's); false for an unknown one, a sensor or the same collider twice.
- **The clock** follows threepipe's converge-mode recording (`CanvasRecorderPlugin`): no time while a frame converges, one video frame after. Set `rapier.clock` to use your own.
- **UI and serialization**: running, gravity, step rate, max steps per frame, budget, length units per metre, Rapier's character controller and the debug view are in the plugin's UI and saved with the viewer config.

Round bodies need angular damping (about 1.5): Rapier has no rolling resistance, so a ball rolls forever and keeps the pile it touches awake.

## Notes

- A triangle mesh has no volume: it gives a dynamic body no mass. Use it for fixed and kinematic bodies; `auto` picks a convex hull for dynamic ones.
- Closed triangle meshes must face outward (`signedVolume` > 0): an inside-out mesh pushes resting bodies the wrong way and they never sleep.
- Shapes have no scale: the object's world scale is baked in when the collider is made.
- rapier.js 0.21's `World.step` maps the pieces of torn soft bodies after every step, a cost in every body and collider of the world even with no soft bodies. `RapierPhysics.step` skips it while the world has none (`RapierPhysics.SKIP_SOFT_BODY_MAPPING`).
