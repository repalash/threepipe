---
prev:
  text: '@threepipe/rapier'
  link: './rapier'

next: false

aside: false
---

# @threepipe/cannon

[cannon-es](https://github.com/pmndrs/cannon-es) physics for [threepipe](https://threepipe.org/): `CannonPhysicsPlugin`
builds threepipe's core physics components (bodies, colliders, joints, characters) in a cannon-es world, on
[`@threepipe/cannon-es`](https://www.npmjs.com/package/@threepipe/cannon-es), threepipe's fork of cannon-es 0.20 (forces
in newtons, Coulomb friction, contact events that don't stop; [repo](https://github.com/repalash/cannon-es)).

[Github](https://github.com/repalash/threepipe/tree/master/plugins/cannon) &mdash;
[Example](https://threepipe.org/examples/#rapier-physics-plugin) &mdash;
[Physics guide](../guide/physics) &mdash;
[API Reference](https://threepipe.org/docs/)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/cannon.svg)](https://www.npmjs.com/package/@threepipe/cannon)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-green.svg)](https://opensource.org/license/apache-2-0/)

```bash
npm install @threepipe/cannon @threepipe/cannon-es
```

The scene is the same data as for [`@threepipe/rapier`](./rapier): switch engines by removing
one plugin and adding the other. The package never imports cannon-es at runtime: you pass your module in.

```ts
import {EntityComponentPlugin, PhysicsBodyComponent, PhysicsColliderComponent, ThreeViewer} from 'threepipe'
import {CannonPhysicsPlugin} from '@threepipe/cannon'
import * as CANNON from '@threepipe/cannon-es'

const viewer = new ThreeViewer({canvas, plugins: [EntityComponentPlugin]})
const physics = viewer.addPluginSync(new CannonPhysicsPlugin(CANNON))
const ecp = viewer.getPlugin(EntityComponentPlugin)!

ecp.addComponent(ground, PhysicsColliderComponent) // no body above it: a fixed collider
ecp.addComponent(box, PhysicsBodyComponent)         // an 'auto' collider from its geometry

physics.raycast({x: 0, y: 10, z: 0}, {x: 0, y: -1, z: 0}, 100)
physics.addEventListener('hit', e => console.log(e.objectA, e.objectB, e.speed))
physics.reset()
```

## What it does

- **The same loop as `@threepipe/rapier`**: a fixed step (120 Hz, the core `FixedStepClock`) with a step cap and an
  optional budget; objects of awake bodies drawn between the last two steps; nothing allocated per frame in the sync;
  the viewer marked dirty and the shadows reset once, only when something moved, so a resting scene stops redrawing;
  the clock follows threepipe's converge-mode recording.
- **`IPhysicsPlugin`**: bodies by object, queries (`raycast`, `raycastAll`, `shapeCast`, `overlap`), events
  (`touchBegin`/`touchEnd` per body pair and `colliderTouchBegin`/`colliderTouchEnd` per collider pair, `hit` with the approach speed, `sensorEnter`/`sensorExit` and their collider ones, dispatched after each step on the
  plugin and to the objects' components), joints, characters (the core controller), `reset()` (it replays: the same steps
  give the same result on the same JS engine), `capabilities`.
- **Materials**: a cannon-es material per friction, restitution and `materialId`, with a contact material for each pair
  (the two values averaged, as Rapier does by default). `cannon.contactMaterial = (idA, idB, defaults) => ...` changes a
  pair's values by the colliders' `materialId`s (friction, restitution, the contact and friction equations' stiffness
  and relaxation; null keeps the defaults); a fallback's and a character's id is 0. Set it before the play, or call
  `cannon.updateContactMaterials()` after changing it.

  ```ts
  // ice (materialId 2) slides on everything, rubber (3) bounces off the ground (0)
  cannon.contactMaterial = (a, b) => a === 2 || b === 2 ? {friction: 0} : a + b === 3 ? {restitution: 0.8} : null
  ```
- **cannon-es options** from code, read at each build: `cannon.bodyOptions = c => ({linearFactor: {x: 1, y: 1, z: 0}})`
  (damping, sleep limits, linear and angular factors, `fixedRotation`, in cannon-es's own units),
  `cannon.shapeOptions = c => ({collisionResponse: false})` (touches reported, nothing pushed; friction and restitution
  too), `cannon.fallbackShapeOptions` for the shapes a body without collider components gets from its meshes,
  `cannon.characterOptions = c => ({body: {...}, shape: {...}})` for characters. Settings (saved with the viewer config):
  `jointMaxForce` (the joints' equations' `maxForce` in N, cannon-es's default 1e6; not the motors') and `broadphase`
  (`'sap'`, the default, or `'naive'`); `cannon.broadphaseFactory = world => new CANNON.NaiveBroadphase()` makes your
  own (it must implement `aabbQuery`: cannon-es's GridBroadphase does not), read when the world is made or by
  `cannon.updateBroadphase()`.
- **Build events** with the cannon-es objects, so you never patch the plugin: `bodyBuilt` `{component, object, body}` (a
  body component's or a character's body, in the world with its shapes, mass and velocities), `colliderBuilt`
  `{component, object, body, shapes}` (the shapes of one collider: a capsule is three; `component` null for a body's
  fallback or a character's shapes; a fixed collider's `body` is its own static body) and `jointBuilt`
  `{component, joint}` (`joint.constraint`, `joint.spring`). Each is sent synchronously when the plugin makes the object,
  and again every time it makes it again (a state change that rebuilds it, `reset()`, the next play): a tweak made in a
  listener is made again on each, where one made once from code is lost at the next rebuild. A listener that throws is
  reported and the build goes on.

  ```ts
  // one weaker joint: its equations' cap in N (two-sided equations have a minForce too)
  cannon.addEventListener('jointBuilt', ({component, joint}) => {
      if (component.object.name !== 'gate') return
      for (const eq of joint.constraint?.equations ?? []) { eq.maxForce = 50; eq.minForce = -50 }
  })
  ```
- **Mass from density**: cannon-es takes a mass; the plugin sums the colliders' volumes x densities.
- **`bodyOf(object)`, `shapesOf(component)`, `constraintOf(component)`, `world`** for cannon-es code. A dynamic body's
  position is its centre of mass: `cannon.originOf(body)` is its object's origin, and a point in the object's frame is at
  `point - body.centerOfMassOffset` in the body's (a provider's shape offsets too).
- **Bodies made with cannon-es in the contract**: `cannon.adoptBody(object, body, {contactEvents, hitEvents, hitThreshold,
  follow})` with a `CANNON.Body` added to `cannon.world` makes it take part as if a component made it: `object` gets the
  body methods (`hasBody`, `getVelocity`, `applyImpulse`...), its shapes' touch, hit and sensor events (none unless
  asked; a shape without `collisionResponse` is a sensor; touches it is in already begin with the next step) and the
  queries name `object` (a shape's collision filter group and mask are its layer and mask), and it follows the body
  (`follow: false` to leave it). The body stays yours: `cannon.releaseBody(object)` gives it back (its touches end, it
  stays in the world); `reset()` and the play's stop leave it. Shapes added or removed later: call `adoptBody` again.

  ```ts
  const body = new CANNON.Body({mass: 800, shape: new CANNON.Box(new CANNON.Vec3(1, 0.5, 2))})
  body.position.set(0, 2, 0)
  cannon.world!.addBody(body)
  cannon.adoptBody(car, body, {contactEvents: true, hitEvents: true, hitThreshold: 2})
  ```
- **Static bodies made with cannon-es in the contract** (a level): `cannon.adoptColliders(object, bodies, {contactEvents,
  hitEvents, hitThreshold})` takes static `CANNON.Body`s in `cannon.world` as a fixed collider component's: the queries
  (`raycast`, `shapeCast`, `overlap`, and so the core character's ground probe) see their shapes and name `object`, and
  they send touch, hit and sensor events by the options. Without it the queries skip them, though bodies collide with
  them. Several bodies can make one object; `object` gets no body (`hasBody` is false; a moving body: `adoptBody`). They
  stay yours: `cannon.releaseColliders(object)` gives them back (their touches end, they stay in the world); `reset()`
  and the play's stop leave them. Bodies or shapes added or removed later: call `adoptColliders` again with all of them.

  ```ts
  const floor = new CANNON.Body({type: CANNON.Body.STATIC, shape: new CANNON.Box(new CANNON.Vec3(10, 0.5, 10))})
  cannon.world!.addBody(floor)
  cannon.adoptColliders(levelRoot, [floor])
  ```
- **A package's shapes on a body component's body**: `cannon.setColliderProvider(object, provider, {contactEvents,
  hitEvents, hitThreshold})` puts cannon-es shapes on the body of `object`'s `PhysicsBodyComponent` (a damage hull on the
  user's car: its body component, controllers, joints and damping stay). `provider.attach(body)` is called each time the
  component's body is made (the play starts, a reset, a type change), after the component's own shapes and before the
  mass and `colliderBuilt` / `bodyBuilt`; the shapes it returns take part as an adopted body's do (each shape a collider,
  events by the options, the queries name `object`, `colliderBuilt` with `component` null) and the body gets no fallback
  shape. A rebuild of the component's shapes on the same body leaves them; `provider.detach(body)` comes before the body
  goes (removed, remade, the play stopped), and a remade body's new shapes carry its touches on. After the provider
  changed its shapes itself: `cannon.refreshColliders(object)` (it reads `provider.colliders()`; no body-level
  `touchEnd` / `touchBegin`). Mass: the body's is the component's (its `mass`, else its collider components' volume x
  density) plus the provider's optional `mass()`, 1 kg when both are 0. Set before the play it waits for the body, the
  play's stop keeps it, `setColliderProvider(object, null)` detaches it (its touches end) and the fallback comes back;
  removing the plugin forgets all. Not for a character (ignored, warned).

  ```ts
  let hull: CANNON.Shape[] = []
  cannon.setColliderProvider(car, {
      attach: body => { hull = cells.map(c => new CANNON.ConvexPolyhedron(c)); for (const s of hull) body.addShape(s); return hull },
      detach: body => { for (const s of hull) body.removeShape(s); hull = [] },
      colliders: () => hull,
      mass: () => 300,
  }, {contactEvents: true})
  ```
- **A contact the engine doesn't see**: `cannon.holdContact(shapeA, shapeB, hit?)` counts a contact a package solves itself
  (it turned the engine's off, as vehicle-damage's crush does) with the engine's: the pair touches while the engine's
  contact or a hold keeps it. A new pair begins with the next step's events (by the colliders' contact events) and, with
  `hit` (`{point, normal, speed}`), sends a `hit` when a collider has hit events and the speed reaches its threshold; a
  pair touching already goes on. Each hold needs its `cannon.releaseHeldContact(shapeA, shapeB)`: the pair ends with the next
  step's events when nothing keeps it. A hold also ends with its shape (removed, or rebuilt: hold the new one before
  the next step, as after `refreshColliders`). Both shapes must be the plugin's (a component's, an adopted body's or a
  provider's); false for an unknown one, a sensor or the same shape twice.
- **A debug view** (`debug`): lines along every shape, ported from cannon-es-debugger.

## What cannon-es lacks, and what the plugin does instead

See `physics.capabilities` ('native', 'emulated' or false):

| Feature | On cannon-es |
|---|---|
| Capsule | two spheres and a cylinder (one body, three shapes) |
| Cone, hull | convex polyhedra from three.js's quickhull, centred on their centroid |
| Static triangle mesh | thin prisms, one per triangle: cannon-es's Trimesh collides with spheres and planes only. The prisms go on static bodies of at most 64 near each other (`CannonPhysicsPlugin.CHUNK_SHAPES`), so the broad phase keeps only those under a body: cannon-es tests every shape pair of two bodies whose bounds meet |
| Dynamic triangle mesh | its convex hull (warned once) |
| Heightfield | native for square cells, prisms otherwise |
| Gravity scale | the difference as a force each step |
| Kinematic bodies | a velocity to the target pose each step (cannon-es integrates kinematic bodies by velocity) |
| Shape cast, overlap | cannon-es's own narrowphase against a query body; a cast steps along the sweep and bisects to the contact; a query capsule is a chain of spheres (cannon-es's cylinder-box contact normals are not reliable); an overlap's margin grows the query shape (a hull's faces move out by it, its edges bevelled; a heightfield query gets no margin) |
| Prismatic joint | cannon-es's equations: LockConstraint's rotations, PointToPoint's linear equations across the axis, one-sided contact equations at the limits |
| Distance joint | a rope (a one-sided contact equation between the anchors), or a `Spring` |
| Spherical limits | ConeTwistConstraint (the twist limit is symmetric) |
| Revolute position motor | a velocity motor towards the angle |
| CCD | a fast CCD body's bounding sphere swept along its step's motion; on a hit it is moved to the hit, so the step finds a shallow contact there (motion clamping, as in Bullet) |
| Revolute limits, prismatic and spherical motors | not supported (warned once) |

cannon-es turns a body about its origin: the plugin moves a dynamic body's origin to its centre of mass (its
colliders' masses by volume, as on Rapier), so an off-centre collider swings and tips as it should; the object keeps
its own origin, `getPose` and `setPose` are the object's, the velocity is the centre of mass's (Rapier's `linvel`), and
the joints' frames stay in the objects' frames. The inertia comes from the colliders (`@threepipe/cannon-es` 0.21.1).
Friction is Coulomb's
(mu times each contact's normal force, as on Rapier: a box sliding at 4 m/s on friction 0.5 stops in 1.6 m on both), and
force caps are in N: `jointMaxForce`, a `jointBuilt` listener's `maxForce`, a revolute motor's `motorMaxForce` (N m).
Contacts are soft (cannon-es's defaults). The solver warm-starts the contacts (0.22: each starts from 0.7 of its last
impulse, `world.warmStarting`, `world.warmStartingFactor`), but in a tall stack the contact forces, and the friction
they bound, still converge over more iterations than the default 10, so tall stacks sway and creep more than on Rapier
and stay awake longer. They benefit from more `solverIterations`.

## Notes

- **Cost.** cannon-es is pure JavaScript, and box-against-box contacts are its expensive case. The demolition example's
  tower (360 boxes on 24 rings), awake, takes 30 to 90 ms a step in Node at 10 solver iterations (by the machine), and
  its stacked blocks jitter enough that most stay awake (336 at 6 s; with 40 iterations, a third more a step: all asleep
  within 4 s); Rapier takes about 5 ms a step while the same tower settles and has it asleep within 2 s. For big stacks, use Rapier, fewer bodies, more
  `solverIterations`, or start them asleep (`startAsleep`).

- Needs `@threepipe/cannon-es` 0.22 (the peer dependency). Upstream cannon-es 0.20 does not run: it has no
  `Body.alignCenterOfMass` (a dynamic body turns about its centre of mass here). Besides, its contact events stop once the page made 32,768 shapes (touch, hit and sensor events with them; a
  9,800-triangle static mesh makes 9,800 shapes a play), and its solver capped each step's impulse with the force, so
  friction, joint caps and motors act step-rate times stronger (at 120 Hz a friction of 0.01 tips a sliding box over, a
  joint capped at 0.12 N holds a box of 1.2 N).
- The plugin uses the sweep-and-prune broadphase by default (cannon-es's default is the naive O(n²) one): `broadphase`.
- A body that falls asleep keeps its touches (cannon-es drops the contacts of sleeping bodies; the plugin does not
  report them as ended). Once it wakes, the next step makes the contact again or the touch ends then (a sleeping box
  teleported into the air ends its touch at once).
- **Terrain.** A static triangle mesh costs each body near it a sphere-convex test per prism around it: 30 balls on a
  9,800-triangle mesh take 17 ms a frame in Node (28 ms with the prisms on one body). The same surface as a heightfield
  (`shape: 'heightfield'` on a PlaneGeometry, square cells) uses cannon-es's Heightfield: 3.3 ms.
