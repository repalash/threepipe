# Physics packages audit (2026-12-08): plan and status

Audit of the new packages as a library and architecture review: core physics (`src/plugins/physics`), `@threepipe/rapier`
(#266), `@threepipe/cannon` (#304) and `@threepipe/soft-damage` (#269, #271; to become `@threepipe/vehicle-damage`).
Four independent reviews; the items below were checked against the code before they were listed.

The owner's rules for the packages: a package's name says exactly what it does, it does that well, a user never needs
anything else or has to patch it, and it has extension points and hooks where needed. Engine-neutral logic that both
engines need belongs in core as optional helpers (no adapter layer); approved 2026-12-08, all five steps in order.

## Step 1: correctness and packaging

- [x] `@threepipe/rapier/plugin` bundles a second three.js: `plugins/rapier/vite.config.js` keeps `three` external on
  the belief that threepipe does too, but threepipe's build inlines three (`vite.config.js` `globals = {}`). Rewrite
  `three` to `threepipe` for the `./plugin` entry (the `.` entry stays plain three.js), as
  `plugins/gaussian-splatting/vite.config.js` does; check the packed tarball.
- [x] Peer ranges: `threepipe >=0.7.0` in both engine packages accepts the published 0.7.0 (2026-12-01), which has no
  physics core. Require the first release that ships `src/plugins/physics`. `cannon-es >=0.20.0` (optional; now
  `@threepipe/cannon-es ^0.21.0`) and `@dimforge/rapier3d-compat >=0.21.0` are open while the code uses their
  internals (cannon: shape arrays, 7-argument `getContacts`, `eq.multiplier`, Spring defaults; Rapier:
  `physicsPipeline.step`, `rawSet.jointSetLimits`): pin to the tested minor, and say how to use the deterministic Rapier
  build.
- [x] Capabilities that overstate: cannon `determinism: 'cross-platform'` (cannon-es and the plugin use `Math.pow`,
  `exp`, `atan2`, three's slerp, which JS engines may round differently) and `breakableJoints: 'native'` (emulated from
  equation multipliers); cannon revolute position motor, symmetric spherical twist limit and non-square heightfield are
  emulations. Rapier's deterministic detection (`version().includes('deterministic')`) never matches: both 0.21.0
  builds report `"0.21.0"` (run 2026-12-08); take an option instead. Guide table (`website/guide/physics.md`) to match.
- [x] A throwing event listener freezes physics silently, in both engines: the event loop has no try/finally (the queue
  is never cleared and is re-sent every step), and `_preFrame` logs only the first error ever. Catch per listener, clear
  the queue in `finally`, log each distinct error; on an engine (wasm) error stop and dispatch an `error` event.
- [x] soft-damage: `RapierDamageBody.fed` grows by an entry per crush step and rigid impact, cleared only by `reset()`:
  cap it (or drop it for the events of step 4). The lattice mass stays the 800 kg default whatever the component's
  `mass` (the plugin never passes `totalMass`): derive it from the body mass.

## Step 2: the contract

- [x] No per-fixed-step hook while `applyForce` lasts one step: a force applied from a component's `update()` gives
  half the impulse at 60 fps and a quarter at 30 (120 Hz steps). Add a `beforeStep {dt}` event and a component
  `onFixedUpdate(dt)`, and state the force semantics.
- [x] World settings (gravity, step rate, length units, debug) are each plugin's serialized fields: switching engines
  loses them, and the names differ (Rapier `clock` is a function, cannon `clock` is a FixedStepClock and the override is
  `clockOverride`). Make them scene data the engines read, and give `stepRate`, `stepOnce`, `simulate`, `timeSource` one
  name and type in the contract.
- [x] The contract mixes the user API with the component-to-engine plumbing (`physicsComponentStarted/Stopped/Changed`,
  `createCharacter`). `createCharacter?` says the core controller runs without it, but each engine runs it itself. Split
  the user interface from the engine-host one; state who runs characters; add `carryOver?` to `ICharacterMover`.
- [x] No contract version; `shapes` and joint records require every key (a new shape breaks third-party engines). Add
  `contractVersion`, make the capability records partial (missing = false).
- [x] Import cycle: `physics/types.ts` value-imports `EntityComponentPlugin` (for `dispatchPhysicsEvent`) while the
  plugin imports the physics components; a deep import of `physics/types` crashes. Keep `types.ts` type-only and
  register the default physics component types from `physics/index.ts`.
- [x] Array state (`halfExtents`, velocities, frames) edited in place is lost: the getter returns the default array
  itself (`setupComponent.ts` `getStateProperty`), so `halfExtents[0] = 2` changes the default and nothing is saved or
  sent to the engine. Freeze default and assigned arrays now; Vector3/Quaternion state types later (ECS change).
- [x] Event semantics: per collider pair delivered to body objects (a compound body gets two begins and an early end);
  `other` is the body for touch and hit but the collider for sensors; no `jointBreak` event; handlers run between steps
  (objects drawn behind: use `getPose`). Decide body-level or pair-level, make `other` consistent, add `jointBreak`.
- [x] Smaller: guard a second physics plugin; units section (density per world unit vs 80 kg characters; gravity not
  scaled by `lengthUnitsPerMeter`); jump buffered until landing (`jumpBuffer`, 0.15 s).
- [ ] Optional `out` parameters for queries (no allocation per raycast): moved to step 3, with the query paths both
  engines share.

Done (1802968): `fixedUpdate(dt)` on components and the `beforeStep` event; `contractVersion` and partial capability
records; `dispatchPhysicsEvent` out of `types.ts` (the older ECS cycle: issues/open/ecs-object3dcomponent-import-cycle.md);
array state frozen (every component); `jointBreak`.

Decisions (2026-12-08, owner):
- World settings stay on the engine plugin (owner, revised the same day after a scene component was built): one place
  for all of an engine's settings, saved with the viewer config (which exported scenes embed), engines add their own.
  The shared ones have one name and type in `IPhysicsPlugin` (`gravity`, `stepRate`, `maxStepsPerFrame`, `budget`,
  `lengthUnitsPerMeter`, `timeSource`, `stepOnce`, `simulate`); `copyPhysicsSettings(from, to)` carries them on an
  engine switch. A scene saved with one engine doesn't carry them to another.
- Events at body level and shape level, as Godot's `body_entered` / `body_shape_entered`: `touchBegin`/`touchEnd` and
  `sensorEnter`/`sensorExit` once per body pair (begin at its first touching collider pair, end at its last), `other`
  always the other body, the colliders in the event; collider-pair events as `colliderTouchBegin`/`End` (and the sensor
  pair); `hit` stays per contact start. The body-pair bookkeeping is the first core helper of step 3 (a contact pair
  tracker both engines feed), not written twice.

## Step 3: shared engine-neutral helpers in core

- [ ] Rapier and cannon repeat the same engine-neutral logic under the same names (47 to 80 private members:
  component index, collider-to-body ownership, the 'auto' fallback, mass and type rules incl. `physicsMass`, joint
  target resolution, in-place collider keys, touch-pair begin/end bookkeeping, warn-once), and it has diverged (body
  removal deferred on Rapier, immediate on cannon). Optional core helpers (a scene index of body records and joint
  endpoints with change classification, a contact pair tracker); engines keep their world, stepping and sync. Plan
  before coding.
- [ ] Bodies made through the engines' code APIs: Rapier `bind` bodies get no events, queries or contract methods;
  cannon has no `bind`. A supported registration for user bodies (vehicle controllers, the damage hull).
- [ ] Extension hooks: Rapier object tweaks are lost on rebuild (no hook for fallback and character colliders, no
  `activeHooks`/solver groups in `ColliderOptions`, no built events); cannon has no body, shape, contact-material or joint
  hooks (`materialId` selects nothing, joint maxForce fixed 1e6, broadphase fixed).

### Step 3 plan (2026-12-08, from a map of both engines' private members, spot-checked against the code)

Both engine plugins repeat the same engine-neutral logic, line for line in most places. Optional core helpers in
`src/plugins/physics/helpers/`, used by both engines; each engine keeps its world, stepping, records and engine object
sync. In order, each its own commit with the engines moved onto it and the tests unchanged (they are the safety net):

1. [x] Small pure helpers (low risk; done, the query filter left out: Rapier filters inside its casts, a shared filter
   would build an object per candidate):
   - `PhysicsColliderComponent.InPlaceKeys` (the keys a live collider takes without a rebuild; both engines have the
     same private list).
   - `physicsBodyType(c)`, `physicsBodyMass(c)` and `classifyBodyChange(key, c, type)`: the dynamic/static/kinematic
     rule with `userData.physicsMass`, the mass rule, and which state changes are ignored, live, a mass change or a
     rebuild.
   - `PhysicsJointResolver`: the target lookup (`targetObject` in the scene, else uuid or name), "missing, wait" with the
     warn-once for a name that never matched, and frame A / auto frame B. Identical in both but for the warning prefix.
   - `PhysicsPluginDiagnostics`: warn once, report each distinct error once, stop and send `error`, and the guarded
     physics listeners (the three listener overrides become one line each).
   - `passesPhysicsQueryFilter(info, options)`: sensors, layer and mask, exclude, predicate.
2. [x] `PhysicsComponentIndex` (done; the re-homing stays in each engine: it works on their own records, Rapier's
   fixed colliders in one map, cannon's each a record, and a shared plan would need an adapter for a few lines): the body, collider, joint and character component sets, the per-object map and start
   order, `ownColliders`, `collidersAround`, `bodyComponentOf`, and the plan for re-homing colliders when a body
   component goes (the engine carries it out).
3. [x] `PhysicsPairTracker` (done; each engine keeps its own contact events, cannon's shape pairs and held pairs, and
   the hit point and speed; Rapier counts 1 contact per collider pair, cannon its shape pairs; the sensor order is an
   option, `sensorFirst`, see the divergence below): active collider pairs, the "suspect" pairs of rebuilt colliders, the event queue with
   `endPairsOf` (drops a removed collider's unseen events), `settle`, with `PhysicsBodyPairs` inside. Engines feed it
   their begin and end and give hit points; the pair id, sensor ordering and drop rules live once.
4. [x] `PhysicsStepHooks` (done, a class: it keeps the event object and the in-hooks flag): `beforeStep`, `fixedUpdate` and the in-hooks flag, the same in both.
5. [x] User bodies: a supported way to register a body made through an engine's own API (Rapier `bind` bodies, a vehicle
   controller, the damage hull) so it gets the plugin's events, queries and contract methods (`hasBody`,
   `setVelocity`...). Engine-specific signature (`plugin.adoptBody(object, engineBody)`), contract-visible result.
   cannon has no `bind` yet: it gets the same. (Done: `adoptBody(object, body, {follow, contactEvents, hitEvents,
   hitThreshold})` / `releaseBody(object)` on both; touches the body is in already begin with the next step. Found on
   the way: cannon events stop after 32,768 shapes, `cannon-shape-id-overflow-events.md` (fixed in
   `@threepipe/cannon-es`). soft-damage, on its own branch, calls `rp.bind(o, damage.body)`: to move to `adoptBody`.)
6. [x] Extension hooks: `bodyBuilt` / `colliderBuilt` / `jointBuilt` events on both engines with the component, its object
   and the engine object (tweaks survive a rebuild because they run on every build); Rapier hooks for the fallback
   and character colliders and `activeHooks`/solver groups in `ColliderOptions`; cannon options for bodies, shapes,
   contact materials (`materialId` selects one), joint max force and the broadphase. (Done: the build events, guarded
   through `PhysicsPluginDiagnostics`' new `guardedTypes`; Rapier `fallbackColliderOptions`, `characterOptions`, and
   `activeHooks`, `solverGroups`, the combine rules and `contactSkin` in `ColliderOptions`; cannon `bodyOptions`,
   `shapeOptions`, `fallbackShapeOptions`, `characterOptions`, `contactMaterial` + `updateContactMaterials()`,
   `jointMaxForce` and `broadphase` (serialized), `broadphaseFactory` + `updateBroadphase()`. Tests in
   physics-extension-hooks.test.ts. Found on the way: cannon-es caps an impulse with a force,
   `cannon-equation-bounds-per-step.md`, fixed in the fork `@threepipe/cannon-es`, the plugin's dependency since
   2026-12-08, see `cannon-es-fork.md`.)
7. [x] Optional `out` parameters for `raycast` and `shapeCast` (`createPhysicsRayHit`, `createPhysicsShapeHit`), used by the
   core movers and cannon's CCD sweep. Not for `raycastAll` and `overlap` (arrays of hits); cannon's ray still allocates
   inside cannon-es (`out` spares the result only).

Divergences the map found, decided in the helpers:
- [x] Rapier kept removed bodies in the world for the rest of a frame's steps (removals were flushed per frame):
  fixed (3edacbf).
- [x] `enabled = false` on a body drops its collider components (both engines), as the component's docs say ("left
  out of the world, with its colliders"); Rapier's comment said they move on: the comment was wrong, fixed.
- [x] A body whose type changes keeps its sleep state on Rapier, wakes on cannon: not a real difference. A type change
  goes through kinematic or static, which sleep on neither engine (checked); the only dynamic-to-dynamic rebuild is
  Rapier's for `canSleep`, which keeps it.
- [ ] cannon re-homes a removed body's colliders and then rebuilds some of them again (wasted, not wrong).
- [ ] Sensor pair order (kept as it was by `PhysicsPairTracker`'s `sensorFirst`): Rapier keeps the sensor as the pair's
  `a`; cannon keeps the contact's order and picks the sensor by the infos' `sensor` at the end. A sensor rebuilt as a
  solid while overlapping (`sensor` is not an in-place key, the info is reused) then ends on cannon with neither info a
  sensor: the exit can name the other collider as the sensor, and its body pair key differs from the enter's, so no
  body `sensorExit` (found reading the code, not reproduced on the engine yet). Likely fix: cannon on `sensorFirst`.

## Step 4: `@threepipe/vehicle-damage`

Subplan: [vehicle-damage-step4.md](vehicle-damage-step4.md).

- [ ] Rename `@threepipe/soft-damage` to `@threepipe/vehicle-damage` (classes, userData keys, docs).
- [ ] Not drivable and not attachable: the plugin always makes its own body (`SoftDamagePlugin` `_create`), which
  slides on its floor; the example raises an invisible ground to the fitted floor. Attach to the user's body or vehicle
  controller.
- [ ] The car is invisible to the physics contract: `rp.bind(o, damage.body)` only binds in `RapierPhysics`; the
  plugin's `hasBody`, `setVelocity`, `applyImpulse` and events ignore it. Register it (step 3's user-body registration).
- [ ] No events: single-slot `onImpact`, `heldBy`, `carOf`, `onChange`, lost when the plugin recreates the damage body;
  the plugin and component dispatch nothing. A typed event map (impact, crush start and end, part changed, settled,
  repaired), also through the core physics events.
- [ ] No damage state save or restore (no snapshot on `DamageLattice` or `RapierDamageBody`); repair is all or nothing.
- [ ] Car-sized and car-only: a three-box side profile, fixed nose/cabin/tail/door zones (no `zones` option), absolute
  thresholds (`minImpulse` 600 N s, `maxDisplacement` 0.85 m) and the fixed car frame (+z forward, metres; a centimetre
  car is fitted in "pseudo-metres"). Zones, key points and a user cage as options; thresholds scaled by mass and size;
  frame and units as component options. (More vehicle types are WA-101, after this.)
- [ ] The crush path is private to the Rapier adapter; `contract.ts` only covers the older light-impact path. Move the
  crush state machine to the core behind a small engine interface.
- [ ] Docs and comments reference the game's private design notes ("deformation.md section N", paths in
  threepipe-webgi): inline the rationale. Public surface: internals exported, `./plugin` doc lists wrong omissions.

## Step 5

More vehicles (bikes, trucks): WA-101 in the wreck-arena working stream.
