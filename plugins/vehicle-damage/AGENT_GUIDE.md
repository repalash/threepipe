# Adding vehicle damage to a car: a guide for agents and people

`@threepipe/vehicle-damage` gives a car body a plastic shell lattice that dents, crushes and tears from physics contacts,
and bends the car's meshes with it. This guide is the shortest path from a car model to a car that dents, for three
setups, the contract an adapter keeps, templates for another physics engine and another renderer, and how to check the
result. The package README has the full API.

Contents: [The car frame](#the-car-frame) · [threepipe](#threepipe) · [three.js with Rapier](#threejs-with-rapier) ·
[Another physics engine](#another-physics-engine) · [Another renderer](#another-renderer) · [Auto-fit](#auto-fit) ·
[Checking the result](#checking-the-result) · [Pitfalls](#pitfalls)

## The car frame

Everything is in the car's own frame (the lattice's): **+z forward, +y up, +x left, the origin on the ground under the
middle of the body, in metres**. Before anything else, put the model in that frame:

- Turn it so the nose points to +z (a glTF car usually faces +z or -z; check where the hood is). With the threepipe
  plugin you can instead set the component's `forward` and `up` to the model's axes (`forward: [1, 0, 0]` for a model
  facing +x): the meshes are turned into the car frame before the fit, so it fits as the model turned to +z.
- Scale it to metres (a car is about 4 to 5 m long). With the threepipe plugin a scene in other units sets the
  RapierPhysicsPlugin's `lengthUnitsPerMeter` (100 for centimetres) instead: the meshes are converted to metres before
  the fit. A model in centimetres in a scene that says metres still works but gets a coarse lattice and a warning.
- Move it so the wheels stand on y = 0 and the body's middle (between its front and rear ends, not between the axles)
  is at z = 0. The lattice is always centred on z = 0; a body off centre is noted by the fit.
- Keep the wheels as separate meshes (a node per wheel). A car whose wheels are merged into the body mesh fits badly:
  the tyres are taken for the body (its floor on the ground, its width over the tyres).

## threepipe

1. Add the plugins: `EntityComponentPlugin`, `RapierPhysicsPlugin` (from `@threepipe/rapier/plugin`, with your Rapier
   module), then `VehicleDamagePlugin`.
2. Give the ground and the obstacles a `PhysicsColliderComponent` (from threepipe; with no body above it, a fixed
   collider; a box ground, not a triangle mesh: see [Pitfalls](#pitfalls)).
3. Load the car, put it in the car frame (above), and add a `VehicleDamageComponent` to its root. Do not also give it a
   `PhysicsBodyComponent`: the damage body is its rigid body.
4. Start the `EntityComponentPlugin` (it plays): the component makes the damage body. `component.damage` is the
   `RapierDamageBody` while it plays (`component.damage.body` is the Rapier body: give it a velocity).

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
ecp.addComponent(ground, PhysicsColliderComponent)
ecp.addComponent(wall, PhysicsColliderComponent)

const car = await viewer.load<IObject3D>(url) // then put it in the car frame
const vehicle = ecp.addComponent(car, VehicleDamageComponent).component
ecp.start()
physics.setVelocity(car, {x: 0, y: 0, z: 14}) // the car is a body of the physics plugin's while it plays
console.log(vehicle.bodyFit?.notes) // what the fit assumed
damage.xray = 'over' // see the lattice
```

- **The lattice**, from the first that gives one: the plugin's `damage.bodyProvider = (component, {size, totalMass}) =>
  ({lattice, parts})` (any body, the rest not used); the component's `body` (data saved with it: `description`, `zones`,
  `beams`, `keyPoints`, `blocks`, `parts`), each field it gives replacing the fit's; the component's `fit`: `'shape'`
  (the default) fits a body description to the car's meshes ([Auto-fit](#auto-fit)), `'bounds'` scales the package's
  stand-in body (an 80s three-box car) to their bounds, `'none'` uses the stand-in as it is. So `vehicle.body =
  {blocks: [engine]}` puts an engine block in the shape-fitted lattice, and `vehicle.body = {description}` replaces the
  fitted description with yours (scaled to the bounds). Points and boxes in `body` are in the car frame, metres.
- **The wheels** are found by name (`wheel`, `tyre`, `tire`, but not `steer`, `arch`, `well`, `house`: see
  `damage.wheelNames` and `notWheelNames`) or by `userData.vehicleDamageWheel = true`; `false` makes a wheel-named object
  (and all under it) body. The wheels are left out of the fit and of the bending, and their bounds give the axles.
  They ride with the body; they are not simulated (the body slides on its floor).
- Meshes with `userData.vehicleDamageIgnore` are left alone (not fitted, not bent).
- The example `examples/vehicle-damage-car` does all of this with a glTF car (Khronos' CarConcept).

## three.js with Rapier

The same without threepipe: `@threepipe/rapier`'s `RapierPhysics` (plain three.js), the fit and the build from the
core, `RapierDamageBody` from `./rapier`, the meshes and the x-ray from `./three`.

```ts
import RAPIER from '@dimforge/rapier3d-compat'
import {Matrix4, Mesh, Vector3} from 'three'
import {RapierPhysics} from '@threepipe/rapier'
import {buildBodyLattice, fitBodyToMesh, FitMesh, FitWheel} from '@threepipe/vehicle-damage'
import {RapierDamageBody} from '@threepipe/vehicle-damage/rapier'
import {DamageDeformer, DamageXray} from '@threepipe/vehicle-damage/three'

await RAPIER.init()
const physics = await RapierPhysics.create(RAPIER)
physics.addFixedBox({x: 50, y: 0.5, z: 50}, {x: 0, y: -0.5, z: 0})

// the car's meshes in its own frame (car is in the car frame; its root may be anywhere in the scene)
car.updateMatrixWorld(true)
const toCar = new Matrix4().copy(car.matrixWorld).invert()
const isWheel = (o) => /wheel|tyre|tire/i.test(o.name) && !/steer|arch|well|house/i.test(o.name)
const body: Mesh[] = [], meshes: FitMesh[] = [], wheels: FitWheel[] = []
car.traverse(o => {
    if (!o.isMesh) return
    let w = null
    for (let p = o; p && p !== car; p = p.parent) if (isWheel(p)) w = p
    const t = new Matrix4().multiplyMatrices(toCar, o.matrixWorld), a = o.geometry.attributes.position
    const v = new Vector3(), positions = new Float32Array(a.count * 3)
    for (let i = 0; i < a.count; i++) v.fromBufferAttribute(a, i).applyMatrix4(t).toArray(positions, 3 * i)
    if (w) { // a wheel: its bounds (merge the meshes of one wheel in your code)
        const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
        for (let i = 0; i < positions.length; i++) { min[i % 3] = Math.min(min[i % 3], positions[i]); max[i % 3] = Math.max(max[i % 3], positions[i]) }
        wheels.push({min, max})
    } else { body.push(o); meshes.push({positions, index: o.geometry.index?.array}) }
})
const fit = fitBodyToMesh(meshes, {wheels}) // fit.description, fit.notes
const {lattice} = buildBodyLattice(fit.description)

const damageBody = new RapierDamageBody(physics, {lattice, mass: 1200,
    // the car rests on its floor (no wheel physics): its origin floorY under the ground's surface
    bodyOptions: {position: {x: 0, y: -fit.description.floorY + 0.01, z: 0}, linearVelocity: {x: 0, y: 0, z: 14}}})
physics.onImpact(e => damageBody.handleImpact(e))

// the car follows its body; its meshes bend with the lattice (each mesh's matrix into the car frame: toLattice)
physics.bind(car, damageBody.body)
const deformer = new DamageDeformer(damageBody.damage)
for (const m of body) deformer.addMesh(m, {paint: false, toLattice: new Matrix4().multiplyMatrices(toCar, m.matrixWorld)})
const xray = new DamageXray()
xray.attach(car, damageBody.lattice)
xray.mode = 'over'

renderer.setAnimationLoop(() => {
    physics.update(clock.getDelta())
    if (deformer.update(damageBody.damage, damageBody.version)) xray.update(damageBody.damage)
    renderer.render(scene, camera)
})
```

`damageBody.readouts()` gives the dent and the crush, `damageBody.reset()` repairs it. For several damaged cars in one
world, add them to a `DamageRoster` and feed it the impacts: two cars dent each other.

## Another physics engine

The core knows no physics engine. An adapter feeds it each fixed step's contacts and steps it; `./rapier` is the one
for Rapier. This is the contract (`src/contract.ts`), every fixed physics step:

**In**, for each contact of the body with something else in the step:

- the impulse on the body (N s), in the body's frame, pointing into it: the solver's contact impulses of the step,
  summed;
- the contact points (body frame) with their share of the impulse;
- the closing speed along the impulse (m/s), from the other body's velocity *before* the step;
- the other body's shape in the body's frame (an `IntruderShape`: a box, a cylinder, a ball or a plane), and a key for
  it, one per obstacle;
- a light dynamic obstacle's impulse capped by the momentum it can deliver (`lightObstacleCap(mass, relativeSpeed)`).

Then `damage.step(dt)` with the fixed step, after the step's contacts were fed. `applyContact(damage, contact)` does the
engine-independent part of the "in" side: the push gate, the intruder, the footprint splat when the shape reaches no
node.

**Out**: the deformed nodes (`damage.positions`, body frame), the read-outs (`damageReadouts(damage)`), and
`damage.asleep`: when it turns true after a hit, the crush has settled; rebuild the body's collider from the dented
nodes then.

**Pitfalls** (each one was a real bug in the game this came from):

- **A fixed timestep.** Step the lattice with the physics step it was fed in. A variable step changes how far a hit
  pushes the nodes.
- **Impulses, not forces.** An engine that reports contact forces: multiply by the step. A force fed as an impulse dents
  120 times too deep at 120 Hz.
- **The closing speed from before the step.** After the step, the hit has already changed the velocities: keep each
  body's velocity before the step (a before-step hook) and use those.
- **The impulse capped by the closing momentum** for light dynamic obstacles: a solver can apply more impulse in one
  step than a traffic cone carries (a joint holding it for a step). Uncapped, the cone dents the car like a wall.
- **One key per obstacle.** Another car's compound collider raises a contact per cell: give them one key, or one hit is
  split into several, each under the deadband, and nothing dents.
- **The collider rebuilt after the crush settles, not during it.** A collider that changes every step pushes back on
  what it hits.
- **The lattice's floor.** Set `damage.floor` (a half-space in the body frame) to the ground under the car each step,
  or a crumpling nose buckles through the ground. `./rapier` casts a ray down from the centre of mass.

### The adapter template

A toy engine stands in for yours: boxes turned about y that slide against fixed walls, reporting each contact's point,
normal (world, into the body) and impulse. The adapter maps the world into the body frame, feeds the contract, steps
the lattice, and rebuilds the collider once the crush settles. **This exact code runs in
`tests/unit/vehicle-damage-adapter.test.ts`**, with the toy engine: the car dents in a wall at 50 km/h, resting against the
wall does not dent, and the collider is rebuilt shorter. Replace `ToyWorld`, `ToyBody` and `ToyContact` with your
engine's world, body and contact report, and `rotY` with your body's rotation.

```ts
import {applyContact, DamageLattice, ShellLattice, XYZ} from '@threepipe/vehicle-damage'

class ToyDamageBody {
    readonly damage: DamageLattice
    /** Bumped when the lattice moved: re-skin the meshes when it changes. */
    version = 0
    private _vBefore: XYZ = {x: 0, y: 0, z: 0}
    private _hit = false

    constructor(readonly world: ToyWorld, readonly body: ToyBody, lattice: ShellLattice) {
        this.damage = new DamageLattice(lattice)
        this.rebuildCollider()
    }

    /** The world's point and direction in the body frame (the lattice's frame: +z forward, +y up). */
    toBody(p: XYZ) { return rotY(sub(p, this.body.position), -this.body.yaw) }
    toBodyDir(v: XYZ) { return rotY(v, -this.body.yaw) }

    /** 1. Before the engine's step: the velocity before the step (the closing speed is measured from it). */
    beforeStep() {
        this._vBefore = {...this.body.velocity}
    }

    /** 2. After the engine's step: this step's contacts in, then the lattice's step with the same fixed dt. */
    afterStep(contacts: ToyContact[]) {
        for (const c of contacts) {
            if (c.body !== this.body) continue
            // the impulse on the body, in its frame, pointing into it (an impulse in N s: not a force)
            const impulse = this.toBodyDir(scale(c.normal, c.impulse))
            const dir = scale(impulse, 1 / Math.hypot(impulse.x, impulse.y, impulse.z))
            // the closing speed along the impulse, from the velocities before the step (the wall is at rest)
            const closing = -dot(this.toBodyDir(this._vBefore), dir)
            const wall = c.wall
            const result = applyContact(this.damage, {
                impulse, closing,
                // the obstacle's shape in the body frame, made on demand: the wall's plane, its normal towards the car
                shape: () => ({kind: 'plane', point: this.toBody(wall.point), normal: this.toBodyDir(wall.normal)}),
                // one key per obstacle: its contacts within a hit add up
                key: this.world.walls.indexOf(wall) + 1,
                points: [this.toBody(c.point)], weights: [c.impulse],
            })
            if (result.accepted) this._hit = true
        }
        const asleep = this.damage.asleep
        if (this.damage.step(this.world.dt)) this.version++
        // the collider from the dented nodes once the crush has settled, not while it crushes
        if (this._hit && !asleep && this.damage.asleep) { this.rebuildCollider(); this._hit = false }
    }

    /** The engine's collider from the lattice's outer nodes (here a box; a compound of convex hulls in ./rapier). */
    rebuildCollider() {
        const p = this.damage.positions, n = this.damage.lattice.numOuter
        const min = {x: Infinity, y: Infinity, z: Infinity}, max = {x: -Infinity, y: -Infinity, z: -Infinity}
        for (let i = 0; i < n; i++) {
            min.x = Math.min(min.x, p[3 * i]); min.y = Math.min(min.y, p[3 * i + 1]); min.z = Math.min(min.z, p[3 * i + 2])
            max.x = Math.max(max.x, p[3 * i]); max.y = Math.max(max.y, p[3 * i + 1]); max.z = Math.max(max.z, p[3 * i + 2])
        }
        this.body.box = {min, max}
    }
}
```

What a real adapter adds (see `src/rapier/RapierDamageBody.ts`): the obstacle's real shape (a box, a cylinder or a
ball from its collider: the plane is only right for a wall), the light obstacle cap, another damaged car's velocity
before the step and its key, the lattice's floor, a compound collider (convex hulls of the outer nodes in a grid of
cells, so a crushed nose is not filled in), and the body's mass properties after each rebuild.

## Another renderer

The lattice binds any points: a mesh's vertices in the body frame are embedded in its tetrahedra once
(`damage.bindPoints`), then rewritten whenever the lattice moved. This is the deformer of `./three`
(`DamageDeformer`) without three.js. **This exact code runs in `tests/unit/vehicle-damage-adapter.test.ts`**: a vertex
buffer follows the dent.

```ts
import {DamageLattice, LatticeBinding} from '@threepipe/vehicle-damage'

class VertexBufferDeformer {
    readonly binding: LatticeBinding
    private _version = -1

    /** `positions`: the renderer's vertex buffer (x, y, z per vertex, the body frame), written in place. */
    constructor(damage: DamageLattice, readonly positions: Float32Array, readonly normals?: Float32Array) {
        this.binding = damage.bindPoints(positions)
        this._restNormals = normals ? Float32Array.from(normals) : null
    }

    private readonly _restNormals: Float32Array | null

    /** Per frame: true when the vertices changed (upload them then). */
    update(damage: DamageLattice, version: number) {
        if (version === this._version) return false
        this._version = version
        // a reset gives a new DamageLattice: the binding follows it
        if (this.binding.lattice !== damage) this.binding.retarget(damage)
        this.binding.deformPoints(this.positions)
        if (this.normals && this._restNormals) this.binding.transformNormals(this._restNormals, this.normals)
        return true
    }
}
```

For skinning on the GPU, upload `binding.nodeIds` and `binding.weights` once (four lattice nodes and their weights per
vertex) and `damage.positions` per frame as a texture. `DamageDeformer` also re-normals only the parts whose nodes
moved, moves rigid groups (an engine) as one piece by shape matching (`matchShape`), and writes the paint's damage
attributes.

## Auto-fit

`fitBodyToMesh(meshes, {wheels})` fits a body description (the three-box side profile the lattice is built from:
sections, belt line, roof width, ends, crumple zones, axles) to a car mesh. It ports how the wreck-arena game's eight
cars were measured by hand: it samples the profile every 5 cm along the car (the top, the underside, the half width
at each height) and derives each field by a rule (`FIT_RULES`, see `bodyFromProfile`'s documentation).

- **Input**: the body's meshes (vertex positions in the car frame, and their triangles), without the wheels; the
  wheels apart, as bounds or centres and radii. Interior meshes and glass are fine (the fit takes the outside).
- **Output**: `fit.description` (build it with `buildBodyLattice(fit.description)`), `fit.profile`, `fit.top` (the top
  profile the sections were fitted to) and `fit.notes` (what it assumed: no roof, a body off centre, no wheels).
- **Without wheels** the axles are found at the wheel arches (the underside near the sides rising above the sills), or
  put 31 % of the length either side of the middle, and the fit says so in `notes`.
- **Overrides**: `fitBodyToMesh(meshes, {wheels, overrides: {firewallZ: 0.8}})` keeps a hand-measured field. A whole
  hand-written description replaces the fit (the component's `body.description` in the plugin).
- **Units**: `unit` is the model's units per metre (100 for centimetres); the description comes back in the model's
  units.

How close it gets, on the eight hand-measured cars (a Golf Mk1, an RX-7, a GT3 RS, a Cobra, a pickup, a hatch, a wedge
coupe and a delivery van; their models are in a private repository, the study's scripts beside them):

- **Axles and mounts** from the wheels: the axles exact, the mounts within 6 cm (the GT3's 10).
- **Length, width, floor**: within 3 cm, except where the hand value was chosen another way: the RX-7's and the van's
  length (9 cm longer: the fit takes the bumpers, the hand left the van's step bumper out), the Cobra's and the GT3's
  width (11 and 4 cm narrower: the hand took them over the wheel arches), the Cobra's floor (7 cm lower).
- **Roof**: within 5 cm (the fit takes the crown off the tops; the lattice adds it back). **Belt line**: within 7 cm,
  but the Golf's (10 cm under the hand's window line) and the Cobra's.
- **Section ends**: mostly within 15 cm. Weaker: the windscreen's base on a curved screen (the RX-7's and the coupe's,
  17 to 21 cm behind the hand's), a sloping engine lid (the GT3's, read as the end of its fastback), the hoods' tops (on
  five cars 5 to 11 cm lower than the hand's: the fit takes the hood's mean, the hand its top near the windscreen).
- **The ends** (narrowing, drop, lift) are measured; the hand values were mostly the same defaults on every car.
- **An open car** fits poorly: the Cobra's windscreen is its highest part, so its "cabin" is a short hump at the
  windscreen's height (the fit says so in `notes`). Give such a car a description.
- **Crashes**: the same crashes on both lattices (a wall and a pole at 50 km/h, a 1500 kg sled into the left door at
  50 km/h), against the spread of the hand lattice itself (another seed of its ±15 % yield jitter, another spacing).
  Of 56 read-outs (the dent and the front crush of each crash, the door's dent in the side hit), 20 fell inside that
  spread and most others within 2 cm of it. The large misses come from the end shape, which the crashes are sensitive
  to: the coupe's pole hit (40 cm against 9 to 16: the hand's 0.6 m end taper), the van's wall and pole hits (7 to 8
  cm less: its square front, measured), the hatch's and the pickup's wall hits (4 to 7 cm more: their bumpers'
  undersides, measured as an end lift), and the Cobra.

## Checking the result

- **Look at the lattice**: the x-ray (`damage.xray = 'over'` in the plugin, `DamageXray.mode` in three.js) draws the
  lattice over the body; `'xray'` hides the body. It should wrap the body closely: the nose and tail where the car's
  are, the roof on the roof, the floor at the sills. Colours: blue at rest, amber squeezed, red stretched, crimson bent
  for good.
- **Read the fit**: `component.bodyFit` (the plugin) or the `fitBodyToMesh` result: its `notes`, and the description
  against the car (length and width, the roof height, the axles at the wheels).
- **Read the damage**: `damageReadouts(damage)` (or `component.damage.readouts()`): `dent` (the deepest dent, m),
  `frontCrush`, `rearCrush`, and `keys` (`engine`, `trunk`, `cabinFL/FR/RL/RR`, `doorL/R`).
- **A crash test**: the car head on into a wall at 50 km/h, its floor on the ground, then 3 s of steps. On the
  eight cars above (750 to 1100 kg of lattice, 800 to 1820 kg of car, fitted and hand lattices) the deepest dent was 35
  to 72 cm, the front crush 21 to 55 cm, and the cabin's corners moved under 2.5 cm. A car that does not dent: check the
  impulses (N s), the closing speed, the key per obstacle. A car that crumples to the cabin at 20 km/h: forces fed as
  impulses. `tests/unit/vehicle-damage-rapier.test.ts` has this test for Rapier.
- **Headless**: the core and `./rapier` run in Node (`await RAPIER.init()` first), so the crash test needs no browser.

## Pitfalls

- **The wrong frame**: a car facing -z dents its tail in a head-on crash; a car in centimetres gets a coarse lattice and
  a warning; a car floating above y = 0 has its floor fitted in the air.
- **Wheels in the body**: name the wheel nodes, or mark them with `userData.vehicleDamageWheel`, or the fit takes the tyres
  for the body.
- **A sliding hull on a triangle mesh**: the body has no wheel physics and slides on its floor; on a triangle-mesh
  ground it can catch on the edge between two triangles and dent itself. Use a box ground.
- **A lattice that does not build**: `buildShellLattice` keeps the inner layer from folding at sharp corners of the
  grid (it shortens or holds back the moves that would twist a prism) and throws only when it cannot: a shell too thick
  for its grid (reduce `thickness`), a ramp steeper than 45 degrees, or an end drop steeper than half its taper.
- **Determinism**: the same steps in a fresh world repeat bit for bit. Rapier's deterministic build repeats across
  machines; the standard build may not.
