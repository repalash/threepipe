# @threepipe/vehicle-damage

Soft-body vehicle damage for [three.js](https://threejs.org) scenes: a plastic shell lattice that dents, crushes and tears
from physics contacts, with a [Rapier](https://rapier.rs) adapter (the crush) and a [cannon-es](https://github.com/pmndrs/cannon-es)
one (rigid impacts), mesh deformation and an x-ray for three.js, and a [threepipe](https://threepipe.org/) plugin.

[Github](https://github.com/repalash/threepipe/tree/master/plugins/vehicle-damage) &mdash;
[Example](https://threepipe.org/examples/#vehicle-damage-plugin) &mdash;
[Example (glTF car)](https://threepipe.org/examples/#vehicle-damage-car) &mdash;
[Agent guide](AGENT_GUIDE.md) &mdash;
[API Reference](https://threepipe.org/docs/)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/vehicle-damage.svg)](https://www.npmjs.com/package/@threepipe/vehicle-damage)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-green.svg)](https://opensource.org/license/apache-2-0/)

```bash
npm install @threepipe/vehicle-damage @threepipe/rapier @dimforge/rapier3d-compat
# or, for cannon-es (rigid impacts only, see below)
npm install @threepipe/vehicle-damage cannon-es
```

Five entry points:

| Import | What | Needs |
|---|---|---|
| `@threepipe/vehicle-damage` | The core: the shell lattice (`buildShellLattice`, `DamageLattice`), the mesh binding (`LatticeBinding`), shape matching, the body descriptions and the stand-in body (`standInBody`, `fitBody`), the auto-fit of a description to a car mesh (`fitBodyToMesh`), `buildBodyLattice`, the adapter contract (`applyContact`, `damageReadouts`), the crush on any physics engine (`DamageCrush`, through a `DamageEngine`) | nothing (pure TypeScript, runs in Node and Workers) |
| `@threepipe/vehicle-damage/rapier` | `RapierDamageBody` (a damage body in a `RapierPhysics` world), `RapierDamageEngine` (the crush's engine on Rapier), `RapierDamageParts` (loose panels on joints), `DamageRoster` (several damage bodies in one world) | `@threepipe/rapier`, your Rapier module |
| `@threepipe/vehicle-damage/cannon` | `CannonDamageBody` (a damage body in a cannon-es world, from rigid impacts only), `CannonDamageEngine` | your `@threepipe/cannon-es` module (threepipe's fork of cannon-es) |
| `@threepipe/vehicle-damage/three` | `DamageDeformer` (meshes bend with the lattice), `computeVertexNormalsFast`, the paint attributes, `DamageXray` (the lattice drawn with three/examples' fat lines) | three.js |
| `@threepipe/vehicle-damage/plugin` | `VehicleDamagePlugin` with `VehicleDamageComponent` (threepipe's `EntityComponentPlugin`), the damage paint as a material extension, `ThreepipeDamageXray`, and everything of `.`, `./rapier` and `./three` except `DamageXray` | threepipe, `@threepipe/rapier/plugin`, your Rapier module |

## What it does

- **A plastic shell lattice**: two layers of nodes under the body's surface, tied by edges (springs) and tetrahedra
  (volumes), solved with XPBD in the body's frame. Edges yield past their strain (a dent stays), stop at their
  compression and stretch limits, and break past their break strain. A cage of beams (diagonals at the pillars, along the
  sides) and hardpoints (the sills, the suspension mounts) stiffens it. Zones give the nose, the cabin, the tail and the doors their own stiffness.
- **Auto-fit**: a body description fitted to any car mesh (`fitBodyToMesh`), its wheels apart; or the stand-in body
  scaled to a size, or a hand-written description.
- **Asleep at rest**: a step costs nothing until a hit wakes the region around it, and only that region is solved.
- **The car moves through its crush**: a wall, a pole or another car is pressed into the lattice where it really is,
  and the reaction of the nodes it stops decelerates the body (and turns it, off centre): a 50 km/h wall takes the
  stand-in 0.42 m into its crush over 75 ms at 19 g mean, and its dented nose ends against the wall. A light prop is
  knocked away by the body's collider and dents by its impulse. A body resting against a wall is a push, not a hit.
- **Read-outs**: the deepest dent, the front and rear crush, and each key point's displacement (`damageReadouts`).
- **Meshes that follow**: any mesh is bound to the lattice (tet-barycentric) and bends with it; rigid parts (an
  engine) move as one piece, fitted by shape matching.
- **Loose panels**: bumpers, doors and hoods come off on joints when their mounts are crushed, and tear off by load.
- **The x-ray**: the lattice drawn over the body or instead of it, coloured by strain (blue at rest, amber squeezed,
  red stretched, crimson bent for good).

**Adding vehicle damage to a car** (an agent or a person): [the agent guide](AGENT_GUIDE.md) has the steps for threepipe, for
three.js with Rapier and for another physics engine, the contract's pitfalls, an adapter template and a deformer
template (both tested), and how to check the result.

## The adapter contract

The core knows no physics engine. An adapter (`./rapier`, or your own for another engine) does this every fixed
physics step.

**A crush** (the body hits something that stops it: the static world, a held rail, another damage body, a driven or
heavy body; `CONTACT.heavyShare` of the body's mass or more), closing faster than `CONTACT.crushSpeed` (1.1 m/s):

- From the step the body would first touch it, the body's collider does not collide with it (Rapier: a contact filter
  hook). Instead the obstacle's shape (an `IntruderShape`: a box, a cylinder, a ball or a plane), in the body's frame
  where it really is, is pressed into the lattice: `damage.pressObstacle(key, shapeNow, {from: shapeBefore, friction})`,
  so the body's motion into it during the step is swept through the lattice's substeps.
- After `damage.step(dt)`, `damage.obstacleReaction(key)` is the impulse the obstacle gave the nodes it pushed out of
  itself, and its moment. Apply it to the body (and its opposite to a moving obstacle): the structure's resistance
  decelerates the car through its crush. It is inelastic: it stops the closing at the contact but does not push the
  bodies apart.
- When the closing speed at the contact is about zero (`crushEnd`), or the crush is at its limit (a node near
  `maxDisplacement`, or the obstacle about to reach a hardpoint: then the closing speed is removed as by a rigid
  contact, so nothing tunnels), the crush ends: the collider is rebuilt from the dented nodes and its contact with the
  obstacle turned on again where it is clear of it (`restSlop`). The obstacle stays pressed (not crushing) while the
  rebuilt collider still overlaps it (a convex cell fills in a pole's notch) and until the lattice sleeps.

**A rigid impact** (a light dynamic obstacle, which the collider's contact knocks away), for each contact in the step:
the impulse on the body (N s, body frame, into it), the contact points with their share, the closing speed from the
other body's velocity *before* the step, the other body's shape and a key for it, and the impulse capped by the
momentum it can deliver (`lightObstacleCap`). `applyContact(damage, contact)` does the push gate, the intruder and the
footprint splat when the shape reaches no node.

Then `damage.step(dt)` with the fixed step.

**The crush on your engine**: the core's `DamageCrush` runs the crush above on any engine that implements
`DamageEngine`: the bodies' poses, velocities and mass properties, impulses at points, a shape cast, closest points and
the contact manifold's normal between two colliders, the colliders in a box, and a contact filter the engine asks per
collider pair before its solver. The adapter builds the hull (convex cells, `crush.setHull`) and calls `crush.detect()`
and `crush.reportContacts()` before each step, `crush.press()` before the lattice's step, `crush.react()` after it
(true: a crush ended, rebuild the hull) and `crush.rest()` after that. `RapierDamageEngine` is Rapier's. The rigid
impacts are in the core too: `RigidImpacts` adds up a step's contacts per obstacle (`add`) and feeds them to the lattice
through `applyContact` (`apply`), on any `DamageBodyEngine` (the bodies' masses and velocities, the colliders' poses,
closed-form shapes and point distances).

Out: the deformed nodes (`damage.positions`), the read-outs (`damageReadouts`), and `damage.asleep`. When `asleep`
turns true after a hit, the lattice has settled, and the body's collider should be rebuilt from the dented nodes.

**Settings relative to the body**, so a 1.2 t car, a 20 t truck and a 200 kg bike behave alike with the same defaults:

- The rigid impact's deadband is a speed change of the lattice's mass: the solver option `minSpeedChange` (0.75 m/s:
  600 N s on the stand-in's 800 kg lattice); `damage.minImpulse` is it in N s for that body.
- The backstop is a share of the body's length (the outer nodes' extent along z at rest, `lattice.length`): the solver
  option `maxDisplacementShare` (0.85 / 4.2: 0.85 m on the 4.2 m stand-in); `damage.maxDisplacement` is it in metres. A
  crush is at its limit near it.
- The adapters report an impact from a speed change of the body: `impactSpeedChange` (1/6 m/s: 200 N s on 1200 kg).
- Speeds stay speeds (`CONTACT.crushSpeed`, `crushEnd`, `minClosing`: a closing speed means the same for any mass), and
  the lattice's contact lengths stay metres (`footprintReach`, `splatRadius`, `limitMargin`, `restSlop`, the solver's
  `activationRadius`): they follow its spacing, not the body's size.

### Pitfalls

- **A fixed timestep.** Step the lattice with the physics step it was fed in (`RapierPhysics` steps at 120 Hz). A
  variable step changes how far a hit pushes the nodes.
- **Impulses, not forces.** A force event's force is the step's impulse divided by the step: multiply it back
  (`RapierPhysics`'s impact `impulse` is `totalForce * dt`). A force fed as an impulse dents 120 times too deep.
- **The impulse capped by the closing momentum.** The solver can apply more impulse in one step than a light object
  carries (a prop held by a joint for a step). Uncapped, a traffic cone dents the car like a wall.
- **The crush starts before the solver sees the contact.** Decide it before the step (the hull's cells cast along
  their velocity: does a cell reach the obstacle in this step, and how fast does it close along the obstacle's normal
  there?) and drop the pair's contact for that step. A rigid contact that has already stopped the body cannot be
  undone. The closest points of two shapes that touch have no reliable normal (one 50 degrees off a flat ground's):
  take the contact manifold's whenever the pair has one.
- **Rounded hull cells.** Rapier takes a convex hull's contact normal with another convex shape from GJK, which against
  a large shape (a 100 m ground box) finds no reliable direction while the two touch: plain hull cells sliding on the
  ground got normals up to 90 degrees off and kicks of kN s that spun the car. Each cell is the hull of its points eroded
  by 2 cm and rounded by 2 cm (the same faces): a round shape's contact runs GJK on its core, which stays 2 cm off what
  the cell touches.
- **A crush resolved finely.** The obstacle sweeps through the lattice at the real closing speed, and the stiff edges
  converge only over many substeps: the solver option `crushSubsteps` (24) applies while an obstacle crushes. At the
  lattice's 8 the stand-in's nose resisted with a quarter of its converged force and every 50 km/h hit ran to the limit.
- **One obstacle per other car.** Another car's hull is a compound of cells, each with its own contact: press one shape
  for the whole car (its hull's box), each car to the middle of the two boxes' overlap, and share the reactions.
- **The hull rebuilt when the crush ends, not during it.** A collider that changes every step pushes back on what
  it hits. Rebuilt then, the dented nose rests against the obstacle, and loose panels rest on the dented shape.
- **The closing speed from before the step.** After the step, the hit has already changed the velocities.
- **A sliding hull on a triangle mesh.** A body with no wheels slides on its floor. In a test, a sliding hull caught on
  the edge between two triangles of a flat triangle-mesh floor, and the kick dented the car. A box ground did not do
  this.

## Your Rapier

Nothing imports Rapier at runtime: the `RapierPhysics` you pass in carries your module, so any build works
(`@dimforge/rapier3d-compat`, or `@dimforge/rapier3d-deterministic-compat` for results that repeat across machines).
Tested with Rapier 0.21.

## Core only

```ts
import {buildShellLattice, DamageLattice, damageReadouts, standInBody} from '@threepipe/vehicle-damage'

// one build per body shape (the slow part), shared by every body of that shape
const lattice = buildShellLattice(standInBody().lattice)
const damage = new DamageLattice(lattice)

// a hit on the nose: point and impulse (N s) in the body's frame (+z forward, +y up, origin on the ground)
damage.applyImpact({x: 0.5, y: 0.6, z: 2.1}, {x: 0, y: 0, z: -12000}, 0.3)
for (let i = 0; i < 2400 && !damage.asleep; i++) damage.step(1 / 120)
console.log(damageReadouts(damage)) // {dent, frontCrush, rearCrush, keys, asleep}
```

`fitBody(STAND_IN_BODY, {length, width, height})` scales the stand-in to a model's size. `bodyLattice(description,
beams, keyPoints)` builds the lattice of your own body description; `buildBodyLattice(description)` does the cage, the
lattice and the build in one call.

## Auto-fit

`fitBodyToMesh` fits a body description to a car mesh: the profile is sampled every 5 cm along the car (the top, the
underside, the half width at each height; `sampleBodyProfile`), and each field comes from a rule (`bodyFromProfile`,
`FIT_RULES`): the roof plateau, the ramps and the hood, trunk or bed either side as a two-segment fit (ramps widened to
45 degrees, steeper twists the lattice), the belt line, the ends, the crown, the firewall at the windscreen's base, the
bulkhead, the axles and mounts from the wheels. The rules port how the wreck-arena game's eight cars were measured by
hand, calibrated on them; the agent guide has the comparison, field by field and by crash.

```ts
import {buildBodyLattice, fitBodyToMesh} from '@threepipe/vehicle-damage'

// the body's meshes in the car frame (+z forward, +y up, the origin on the ground under the middle, metres), without
// the wheels; the wheels apart, as bounds (or centres and radii). A model whose origin is elsewhere: fit it moved under
// its middle, and move the lattice back onto it with movedLattice(lattice, offset)
const fit = fitBodyToMesh([{positions, index}], {wheels: [{min: [0.6, 0, 0.9], max: [0.85, 0.62, 1.53]}, /* ... */]})
console.log(fit.notes) // what it assumed: no roof (an open car), a body off centre, no wheels
const {lattice} = buildBodyLattice(fit.description)
```

- **Wheels**: they are not the body. Without them, the axles are found at the wheel arches (the underside near the
  sides rising above the sills), or put 31 % of the length either side of the middle, and `notes` says so; a wheel left
  in the body's meshes is taken for the body (its floor on the ground, its width over the tyres).
- **Overrides**: `{overrides: {firewallZ: 0.8}}` keeps hand-measured fields; a hand-written description replaces it.
- **Units**: `unit` is the model's units per metre (100 for centimetres).
- **Where it is weak**: an open car (its windscreen is its highest part: the fit says "no roof"), the base of a curved
  windscreen, a sloping engine lid; the crashes are sensitive to the ends' shape, which it measures.

The damage can be kept and repaired: `damage.snapshot()` is its state (typed arrays, structured-clone friendly; take
it asleep), `damage.restore(state)` puts it back (on the same lattice: another's is refused), `damage.encodeState()` /
`decodeState(text)` turn it into a compact string for a save (only what the damage changed), and
`damage.repairRegion(center, radius, amount)` undoes the damage in a sphere (`amount` 1: as new), the seam left without
strain.

## Rapier

```ts
import RAPIER from '@dimforge/rapier3d-compat'
import {RapierPhysics} from '@threepipe/rapier'
import {buildShellLattice, standInBody} from '@threepipe/vehicle-damage'
import {RapierDamageBody} from '@threepipe/vehicle-damage/rapier'

const physics = await RapierPhysics.create(RAPIER)
physics.addFixedBox({x: 50, y: 0.5, z: 50}, {x: 0, y: -0.5, z: 0})
physics.addFixedBox({x: 2.5, y: 0.8, z: 0.5}, {x: 0, y: 0.8, z: 6.5})

const car = new RapierDamageBody(physics, {
    lattice: buildShellLattice(standInBody().lattice),
    mass: 1200,
    // the stand-in rests on its floor, 0.3 m above its origin
    bodyOptions: {position: {x: 0, y: -0.29, z: 0}, linearVelocity: {x: 0, y: 0, z: 14}},
})
physics.onImpact(e => car.handleImpact(e))

// steps the world; the car's hook steps the lattice every fixed step
physics.update(dt)
car.readouts() // the dent, the crush, the key points
car.addEventListener('impact', e => console.log(e.kind, e.impulse)) // 'rigid' or 'crush', N s
car.damage.positions // the deformed nodes, in the body's frame
```

- **The body**: a dynamic body with the lattice in its frame. Its collider is a compound of convex hulls of the
  lattice's outer nodes (5 slices along, 3 across; their edges rounded by `hull.rounding`, 2 cm), rebuilt from the
  dented nodes when a crush ends and when the lattice settles. While it crushes, the hull's contact with the obstacle is
  off (`RapierPhysics.contactFilters`) and the lattice carries it; `car.crushing` tells. Pass `body` to use your own (a
  vehicle's chassis): the hull's colliders go on it, and it stays yours.
- **Frame and units**: the lattice is in metres, +z forward and +y up. `latticeRotation` turns it in the body (a model
  facing +x: the rotation taking +z to +x); the world's lengths are converted by its `lengthUnit` (Rapier's, scene units
  in a metre; `body.lengthUnit`), so the hull, the loose parts and the events' points are in the world's units while
  the lattice, the crush, the read-outs and the events' impulses (N s) and closing speeds (m/s) stay SI.
  `latticeToBody` / `bodyToLattice` convert a point.
- **Options**: `groups` (the hull's collision groups; default `DEFAULT_HULL_GROUPS`, its own group bit
  15), `floorGroups` (what the floor ray hits), `partGroups` and `partGroupsClear` (the loose panels' groups),
  `friction`, `restitution`, `impactSpeedChange` (m/s of the body's speed per step), `contact` (`CONTACT` overrides: `crushSpeed`, `heavyShare`
  and the rest), `solver` (the lattice's options), `parts` (loose
  panels), `onHull` (called after each hull build: set extra mass properties there, such as a ballast for a lower
  centre of mass than the hull's own).
- **Several damage bodies**: add them to a `DamageRoster` and feed it the impacts
  (`physics.onImpact(e => roster.handleImpact(e))`). Two cars crush each other, each to the middle of their overlap,
  and their momentum is conserved (they share the reactions).
- **A driven obstacle** (a crash-test sled, a ram): `car.trackObstacle(body)`. It crushes whatever its mass (a lighter
  dynamic body than `heavyShare` of the car's is knocked away by the collider), and takes the reaction. A body held by
  load-limited joints (a guard rail piece): `car.heldBy = collider => key | null` (or the `heldBy` option) gives the
  obstacle it is part of (a rail run's pieces share one key; null: not held), and it is treated the same.
- **A crush's contact in your engine's events**: a crush turns the hull's contact with the obstacle off (the lattice
  carries it), so the engine sees no touch there. `car.contacts = {hold(cell, other, hit?), release(cell, other)}` (or
  the `contacts` option) is told of it: one collider pair per crush (a hull cell whose contact is off and the obstacle's
  collider; another car's cell), held when the crush starts (with its hit: point, normal out of the hull, closing speed)
  and again when a hull rebuild on either side changes the pair, before the step; released when it is replaced and when
  the crush ends. The plugin passes these to the RapierPhysicsPlugin's `holdContact` / `releaseHeldContact`.
- **Loose panels** (`parts: PartSpec[]`): a hinged part (a door, a hood) swings on a revolute joint once its latch is
  crushed; a mounted part (a bumper) hangs from its last mount on a ball joint. Past `detach`, or when a joint's load
  wears it out, the part is free. `car.addEventListener('partChanged', e => ...)` is told of each change.
- `car.snapshot()` / `car.restore(state)` keep and put back the damage (the hull rebuilt from it, loose panels back
  on); `car.repairRegion(center, radius, amount)` repairs part of it and rebuilds the hull to match.
- `car.reset()` gives a fresh lattice and hull; `car.dispose()` removes what it made, newest first (Rapier reuses
  freed slots last in, first out). What a world that goes on does next still depends on the order things were
  removed, and on more of its history: remove your own bodies in an order you keep, and compare runs in fresh worlds.

## cannon-es

```ts
import * as CANNON from '@threepipe/cannon-es'
import {buildShellLattice, standInBody} from '@threepipe/vehicle-damage'
import {CannonDamageBody} from '@threepipe/vehicle-damage/cannon'

const world = new CANNON.World({gravity: new CANNON.Vec3(0, -9.81, 0)})
world.defaultContactMaterial.friction = 0 // the wheel-less stand-in slides on its hull to the wall at its speed (see Friction)
world.addBody(new CANNON.Body({mass: 0, shape: new CANNON.Box(new CANNON.Vec3(50, 0.5, 50)), position: new CANNON.Vec3(0, -0.5, 0)}))

const car = new CannonDamageBody(CANNON, world, {lattice: buildShellLattice(standInBody().lattice), mass: 1200})
// the body's origin (its centre of mass) is the lattice's moved by car.offset; the stand-in rests on its floor, 0.29 m
// above the lattice's origin
car.body.position.set(-car.offset.x, -0.29 - car.offset.y, -car.offset.z)
car.body.velocity.set(0, 0, 14)
car.addEventListener('impact', e => console.log(e.kind, e.impulse)) // always 'rigid', N s

// one fixed step at a time: the car's hooks feed and step the lattice
world.step(1 / 120)
car.readouts() // the dent, the crush, the key points
```

- **Rigid impacts only: an engine difference.** cannon-es gives no contact filter per pair before its solver, no
  closest points and no swept shape test, which the crush needs (see "The crush on your engine"). So there is no crush on
  cannon-es: every contact is a rigid impact, the contract's `applyContact` through the core's `RigidImpacts`. A heavy
  obstacle (a wall, a pole, another car) does not crush the car deep over many steps while it decelerates: the solver
  stops the car against it as a rigid contact in a step or two (and bounces it off by cannon-es's restitution), and the
  nose dents by that step's impulse. The stand-in at 50 km/h into a wall: 30 cm of front crush (37 cm through Rapier's
  crush). A light body (a crate) is knocked away and dents by its impulse, capped by its momentum, as on Rapier.
  The ground under the car (a static or kinematic body within `CONTACT.floorCone` of straight down: a landing, the
  car resting on it) is reported but dents nothing, as the crush skips the floor; a dynamic body under it (a crate)
  dents it. No `crushStart` / `crushEnd`, no `contacts`, no loose panels, no `DamageRoster`.
- **The body**: a dynamic cannon-es body (made with `mass` and `bodyOptions`, or given in `body`: its shapes, mass and
  settings stay yours, and dispose takes only the hull off it). Its hull is a convex polyhedron per cell of the lattice's
  outer nodes (5 slices along, 3 across), rebuilt from the dented nodes when the lattice settles. cannon-es turns a
  body about its origin, so the lattice's origin is at `offset` in the body's frame as its shapes are given (by default,
  for a body made, minus the middle of the lattice at rest; 0 for a given body); once the body moved its origin to its
  centre of mass (`Body.alignCenterOfMass`, as CannonPhysicsPlugin does), at `offset - body.centerOfMassOffset`. `collisionFilterGroup` / `Mask` and `material` go on
  the hull's shapes; `impactSpeedChange`, `contact`, `heldBy`, `floor` as on Rapier.
- **The step**: a fixed step (`world.step(dt)`, or its accumulator: the hooks run on each internal step). Before the
  step's collision detection (a world subsystem, which cannon-es updates first in its step) the motions of the bodies
  near the hull are taken for the closing speeds; after it (`postStep`) the contact equations with the hull's shapes give the impulses (the solver's
  `multiplier`, a force, times the step), the lattice steps with `world.dt`.
- **Friction**: Coulomb in `@threepipe/cannon-es` (upstream cannon-es capped a friction equation's impulse with a force,
  and a body sliding on its hull stopped in a step): the stand-in without wheels, sliding at 50 km/h on friction 0.3,
  slows by about μ g (10.8 m/s after a second, 10.95 by Coulomb). Give a car wheels (a `RaycastVehicle`) to drive it.
- `car.snapshot()` / `car.restore(state)`, `car.repairRegion(center, radius, amount)`, `car.reset()` (events `settled`,
  `repaired`) and `car.dispose()` as on Rapier. The threepipe plugin (`VehicleDamagePlugin`) is Rapier's only for now.

## three.js

```ts
import {DamageDeformer, DamageXray} from '@threepipe/vehicle-damage/three'

// meshes in the body's frame (a nested mesh: `toLattice`, its matrix into the body's frame)
const deformer = new DamageDeformer(car.damage)
deformer.addMesh(carMesh, {paint: true})
deformer.addMesh(engineMesh, {rigid: 'engine'}) // moves as one piece

const xray = new DamageXray()
xray.attach(carRoot, car.lattice) // carRoot: the object in the body's frame
xray.mode = 'over' // 'off' | 'over' | 'xray' (the body hidden, see onBodyVisible)

renderer.setAnimationLoop(() => {
    physics.update(clock.getDelta())
    // true when a mesh changed: only the parts whose nodes moved are deformed again
    if (deformer.update(car.damage, car.version)) xray.update(car.damage)
    renderer.render(scene, camera)
})
```

`computeVertexNormalsFast(geometry)` is three.js r168's `computeVertexNormals` on the typed arrays, without the
per-vertex attribute accessors (the meshes are re-normaled every frame while the lattice moves). `initDamageAttributes` and `updateDamageAttributes` write the `restPosition` and `damage`
attributes a paint shader reads.

## threepipe

```ts
import {EntityComponentPlugin, PhysicsColliderComponent, ThreeViewer} from 'threepipe'
import {RapierPhysicsPlugin} from '@threepipe/rapier/plugin'
import {VehicleDamageComponent, VehicleDamagePlugin} from '@threepipe/vehicle-damage/plugin'
import RAPIER from '@dimforge/rapier3d-compat'

const viewer = new ThreeViewer({canvas, plugins: [EntityComponentPlugin]})
await RAPIER.init()
const physics = viewer.addPluginSync(new RapierPhysicsPlugin(RAPIER))
const damage = viewer.addPluginSync(VehicleDamagePlugin)
const ecp = viewer.getPlugin(EntityComponentPlugin)!

ecp.addComponent(ground, PhysicsColliderComponent) // fixed colliders: no body above them
ecp.addComponent(wall, PhysicsColliderComponent)
const vehicle = ecp.addComponent(carModel, VehicleDamageComponent).component // +z forward, origin on the ground (see forward, up)
vehicle.contactEvents = true // touchBegin / touchEnd for the car, as for any collider
ecp.start()
physics.setVelocity(carModel, {x: 0, y: 0, z: 14}) // the car is a body of the physics plugin's while it plays

damage.xray = 'over'
```

- **Components are data**, as the core physics components: saved with their objects, with a generated UI. When the
  EntityComponentPlugin starts, each makes a damage body in the RapierPhysicsPlugin's world; when it stops, the body
  goes, and the object gets its pose, its meshes' geometries, its materials and their layers back.
  - `VehicleDamageComponent`: `mass` (kg; the damage lattice gets `VehicleDamagePlugin.LATTICE_MASS_SHARE` of it, two
    thirds, so its inertia follows the body's: at the same speed, twice the mass has twice the energy to crush with),
    `fit` (`'shape'`: a description fitted to the object's meshes, the default; `'bounds'`: the stand-in scaled to
    their bounds; `'none'`: the stand-in at its own size; each placed under the middle of the meshes, wherever the
    model's origin is along and across), `forward` and `up` (the car's axes in the object, default +z
    and +y: a model facing +x sets `forward` to `[1, 0, 0]`), `body` (see The body below),
    `paint` (the damage paint on the meshes' physical materials), `intruders`, `friction`, `restitution`,
    `impactSpeedChange` (the `impact` events, relative to the body's speed), `ccd` and `angularDamping` (for the car's own body only, see below), and the physics events of
    the car's hull as a collider's: `contactEvents`, `hitEvents`, `hitThreshold`; `saveDamage` keeps the settled damage
    with the scene (in `savedDamage`, a compact string) and the next play starts from it. A settings change keeps the
    damage too (a new fit or size starts it new). `component.damage` is the `RapierDamageBody` while it plays, and
    `component.repair()` gives a fresh lattice. `component.bodyFit` is the shape fit (its description and notes).
  - The damage body is the object's rigid body, in the physics plugin as any body is: `hasBody`, `setVelocity`,
    `applyImpulse`, `getPose` and the rest work on the object, the queries name it, its touches and hits come as the
    physics plugin's events, and a hull rebuild (after a crush, when the lattice settles) sends no touch end and begin.
    Two ways:
    - Without a `PhysicsBodyComponent` on the object, the plugin makes the body (with the component's `ccd` and
      `angularDamping`) and registers it with `adoptBody`.
    - With a (dynamic) `PhysicsBodyComponent`, the car keeps that component's body (its settings, joints and
      controllers), and the damage hull is its colliders, in place of the fallback collider from the meshes (the
      RapierPhysicsPlugin's `setColliderProvider`). The hull carries the damage component's `mass` (the body
      component's `mass` scales only its collider components' colliders); the body component's own `ccd` and
      `angularDamping` apply. The components can start in either order, and a body component added to a playing car,
      or removed from it, moves the car to the other body before the next step, with its damage and motion. When the
      physics plugin remakes the body (a setting such as `canSleep` or the type, a reset), a new damage body goes on the
      new one with the damage, so
      `component.damage` changes; the plugin's events go on. Stopping the damage component while the body plays gives
      the body its fallback collider back. A body component that is not dynamic gets no hull (warned) until it is.
  - Meshes with `userData.vehicleDamageIgnore` are left alone.
  - **Wheels** (`damage.isWheel`): an object named like a wheel (`wheelNames`: wheel, tyre, tire; not `notWheelNames`:
    steer, arch, well, house), or with `userData.vehicleDamageWheel = true`; `false` makes it, and all under it, body. A
    wheel's meshes are left out of the fit and of the bending (they ride with the body; there is no wheel physics, the
    body slides on its floor), and their bounds give the fit its axles and track.
- **One system loop** on the viewer's `preFrame`, after the physics step: it bends the meshes and draws the x-ray, and
  calls `viewer.setDirty()` and `renderManager.resetShadows()` once, only when a lattice moved.
- **Impacts**: every impact of the world goes to the damage bodies through one `DamageRoster` (`damage.roster`), so two
  damaged cars dent each other.
- **The body**, from the first that gives one:
  1. the plugin's `bodyProvider` (below): the whole body, the component's `body` and `fit` not used;
  2. the component's `body` (data, saved with the component), field by field: each field it gives replaces the one the
     `fit` gives, the rest come from the fit;
  3. the component's `fit`: `'shape'` (the default) fits a description to the object's meshes (`fitBodyToMesh`; a
     failed fit warns and falls back to the bounds), `'bounds'` scales the stand-in (an 80s three-box car) to the
     meshes' bounds, `'none'` uses the stand-in at its own size. The cage is `bodyCage` of the description (the
     stand-in's own at its own size).

  The component's `body`: `description` (a `BodyDescription` in place of the shape fit's and the stand-in's: scaled to
  the bounds with `'shape'` or `'bounds'`, it is not measured from the meshes; at its own size with `'none'`), `zones`
  (the four zones' materials, by `ZONE_NOSE`, `ZONE_CABIN`, `ZONE_TAIL`, `ZONE_DOOR`), the cage's `beams` and the
  `keyPoints`, rigid `blocks` (an engine block: the lattice folds around it, a crush stops at it) and loose `parts` (a
  hood on a hinge, a bumper on mounts). So the shape fit with an engine block is the fitted description with the block
  in it. Points and boxes are in the lattice's frame (metres, +z forward), as the model is (not fitted). A loose part's
  meshes are those under the car's child named as its `id`: once it comes loose they stop bending and follow its body,
  and go back on with a repair.

  ```ts
  vehicle.body = {
      blocks: [{name: 'engine', center: {x: 0, y: 0.6, z: 1.65}, half: {x: 0.3, y: 0.18, z: 0.2}}],
      parts: [{id: 'bumper', mass: 8, box: {center: {x: 0, y: 0.45, z: 2.02}, half: {x: 0.75, y: 0.1, z: 0.08}},
          mounts: [{x: 0.65, y: 0.45, z: 2.0}, {x: -0.65, y: 0.45, z: 2.0}], unlatch: 0.03, detach: 0.08}],
  }
  ```

  For a body of any other shape (a bike), a body provider gives each car its lattice and parts, with the car's fitted
  size (its body meshes' bounds, the wheels left out, in the lattice's frame and metres) and lattice mass; it replaces
  the component's `body` and the fit, and is asked each time a car's damage body is made (call
  `damage.refreshComponent(component)` for a playing car after changing it):

  ```ts
  damage.bodyProvider = (component, {size, totalMass}) => {
      const d = fitBody(MY_TRUCK, size!), cage = bodyCage(d)
      return {lattice: {...bodyLattice(d, cage.beams, cage.keyPoints, {totalMass}).lattice, blocks}, parts}
  }
  ```
- **Units**: lengths come from the RapierPhysicsPlugin's `lengthUnitsPerMeter` only (100 for a scene in centimetres:
  a car modelled in centimetres there dents as one in metres). The lattice is in metres inside (its 0.25 m spacing, the
  dents, the read-outs, the body's points), and the shape fit reads the meshes in that frame (turned onto `forward` and
  `up`, in metres): a car facing +x, or in centimetres, gets the fit of the metre car facing +z. The component's speeds
  (`impactSpeedChange`, `hitThreshold`) are m/s. A change of `lengthUnitsPerMeter` applies to the cars started after
  it. A model up to twice the stand-in's size (in metres) keeps that spacing; a larger one gets a coarser lattice (and
  the shape fit works at that scale), so a car in centimetres in a scene in metres still builds quickly, and a warning
  says to set the units.
- **The x-ray** (`damage.xray`): 'over' draws the lattice over the body; 'xray' hides the body's meshes by their layers (not
  `visible`, which would hide the x-ray under the object and the meshes left out of the damage, such as the wheels).
- **The paint**: `vehicleDamagePaintExtension`, a material extension that creases the normals and scuffs, scratches and
  chips the paint where the metal bent, from the damage attributes. A material shared by several meshes or cars gets it once, and loses it when the last of them stops (only if the plugin added it). Optional chip and steel textures:
  `loadVehicleDamageTextures(viewer, chipsUrl, steelUrl)` (none ship with the package).
- **UI and serialization**: `enabled` and `xray` are in the plugin's UI and saved with the viewer config; Repair all
  and the count of damage bodies are in the UI.
- **Events**: the plugin sends each car's damage events with its `object` and `component`: `impact` (`kind` 'rigid'
  or 'crush', `impulse`, `closing`, `point`), `crushStart`, `crushEnd` (`reason` 'stopped', 'limit' or 'removed'),
  `partChanged`, `settled` and `repaired`. Listeners on the plugin last across a car's rebuilds and repairs.
  `damage.heldBy = collider => key | null` names the bodies held by load-limited joints for every car it makes.
  A crush's contact counts in the physics plugin's touch and hit events (the car touches the wall it crushes into,
  with a `hit` when the crush starts; see `contacts` above).

### Differences from RapierPhysicsPlugin

- The loop runs at two `preFrame` orders: before the physics step (order -2: removals, then the creations that waited
  for the world) and after it (order 0: the meshes). RapierPhysicsPlugin steps at order -1 in between.
- A stop then a play does not always replay the same steps. RapierPhysicsPlugin removes its bodies newest first, so
  the next play reuses Rapier's arena slots in the same order. That holds for a body with one collider. A damage
  body's hull has many colliders, and Rapier's world keeps state from its history that removing and recreating does
  not reset. The second play is close to the first, not equal. A fresh viewer replays exactly.

## Credits

- The soft body substep loop, the edge and volume constraints, the tet skinning and the spatial hash are ported from
  [Ten Minute Physics](https://github.com/matthias-research/pages) (`10-softBodies.html`, `11-hashing.html`,
  `12-softBodySkinning.html`), Copyright 2021, 2022 Matthias Müller, MIT licence (the notice is in `src/lattice.ts`).
- Shape matching: Müller, Heidelberger, Teschner, Gross 2005, "Meshless deformations based on shape matching"; the
  rotation extraction: Müller, Bender, Chentanez, Macklin 2016, "A Robust Method to Extract the Rotational Part of
  Deformations".
- The prism to tet split: Dompierre, Labbé, Vallet, Camarero 1999, "How to Subdivide Pyramids, Prisms and Hexahedra
  into Tetrahedra".
- `computeVertexNormalsFast`: three.js r168's `BufferGeometry.computeVertexNormals` (MIT).
- The hull cells' convex hull: the incremental algorithm of de Berg, Cheong, van Kreveld, Overmars, "Computational
  Geometry: Algorithms and Applications" (3rd ed., 2008), section 11.2.
- The plastic parameters follow BeamNG's beam semantics (`beamDeform`, `deformLimit`, `beamStrength`).
- Ported from the car damage of wreck-arena, a destruction driving demo built on threepipe.
- The example `vehicle-damage-car` loads Car Concept from the
  [Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept):
  &copy; 2024 Darmstadt Graphics Group GmbH (Eric Chadwick, model and textures),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The Khronos (&copy; 2015) and 3D Commerce (&copy; 2017) logos
  on it are trademarks of the Khronos Group, not under CC BY
  ([Khronos legal mark](https://github.com/KhronosGroup/glTF-Sample-Assets/blob/main/LICENSES/LicenseRef-LegalMark-Khronos.txt)).
  It is not in the package.
