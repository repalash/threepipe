---
prev:
  text: '@threepipe/rapier'
  link: './rapier'

next:
  text: '@threepipe/soft-damage'
  link: './soft-damage'

aside: false
---

# @threepipe/cannon

[cannon-es](https://github.com/pmndrs/cannon-es) physics for [threepipe](https://threepipe.org/): `CannonPhysicsPlugin`
builds threepipe's core physics components (bodies, colliders, joints, characters) in a cannon-es world.

[Github](https://github.com/repalash/threepipe/tree/dev/plugins/cannon) &mdash;
[Example](https://threepipe.org/examples/#rapier-physics-plugin) &mdash;
[Physics guide](../guide/physics) &mdash;
[API Reference](https://threepipe.org/docs/)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/cannon.svg)](https://www.npmjs.com/package/@threepipe/cannon)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-green.svg)](https://opensource.org/license/apache-2-0/)

```bash
npm install @threepipe/cannon cannon-es
```

The scene is the same data as for [`@threepipe/rapier`](./rapier): switch engines by removing
one plugin and adding the other. The package never imports cannon-es at runtime: you pass your module in.

```ts
import {EntityComponentPlugin, PhysicsBodyComponent, PhysicsColliderComponent, ThreeViewer} from 'threepipe'
import {CannonPhysicsPlugin} from '@threepipe/cannon'
import * as CANNON from 'cannon-es'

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
- **Materials**: a cannon-es material per friction and restitution, with a contact material for each pair (the two
  values averaged, as Rapier does by default).
- **Mass from density**: cannon-es takes a mass; the plugin sums the colliders' volumes x densities.
- **`bodyOf(object)`, `shapesOf(component)`, `constraintOf(component)`, `world`** for cannon-es code.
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
- **A debug view** (`debug`): lines along every shape, ported from cannon-es-debugger.
- **The editor's old components**: `Cannon3DBodyComponent` and `Cannon3DShapeComponent` in a saved scene load as the
  core components (and are saved as them from then on).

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

cannon-es puts a body's centre of mass at its origin and takes its inertia from its bounding box; its friction is
approximated from gravity, not the normal force. Contacts are soft (cannon-es's defaults): tall stacks sway more than on
Rapier, and benefit from more `solverIterations`.

## Notes

- **Cost.** cannon-es is pure JavaScript, and box-against-box contacts are its expensive case. The demolition example's
  tower (360 boxes on 24 rings) takes about 20 ms a step in Node while it is awake, and its stacked blocks jitter
  enough that most stay awake (299 of 360 after 2 s); Rapier takes 4.3 ms a step while the same tower settles and has it
  asleep within 2 s. For big stacks, use Rapier, fewer bodies, or start them asleep (`startAsleep`).

- Tested with cannon-es 0.20.
- The plugin uses the sweep-and-prune broadphase (cannon-es's default is the naive O(n²) one).
- A body that falls asleep keeps its touches (cannon-es drops the contacts of sleeping bodies; the plugin does not
  report them as ended). Once it wakes, the next step makes the contact again or the touch ends then (a sleeping box
  teleported into the air ends its touch at once).
- **Terrain.** A static triangle mesh costs each body near it a sphere-convex test per prism around it: 30 balls on a
  9,800-triangle mesh take 17 ms a frame in Node (28 ms with the prisms on one body). The same surface as a heightfield
  (`shape: 'heightfield'` on a PlaneGeometry, square cells) uses cannon-es's Heightfield: 3.3 ms.
