# Collider providers: a package's colliders on a PhysicsBodyComponent's body

Parent: [vehicle-damage-step4.md](vehicle-damage-step4.md), item 4 (Q2). Approved core change (user, 2026-12-08:
"External colliders", then "Collider provider"). On #304 (feat/cannon-package), both engines.

## Why

A package that brings its own engine colliders (vehicle-damage's hull: convex cells it rebuilds from the dented
lattice) can't use a `PhysicsBodyComponent`'s body today: the engine plugin refuses to adopt a component body, and a
body component with no collider components builds a fallback collider from the meshes. The user's car keeps its
`PhysicsBodyComponent` (controllers, joints, mass, damping all as usual) and the package provides the colliders.

## API (engine-typed, like `adoptBody`; not part of `IPhysicsPlugin`)

Rapier (`RapierPhysicsPlugin`):

```ts
export interface RapierColliderProvider {
    /** Puts the colliders on `body` (the object's PhysicsBodyComponent's body, just made or remade) and returns them. */
    attach(body: RAPIER.RigidBody): readonly RAPIER.Collider[]
    /** Takes its colliders off `body`: the body goes (removed, rebuilt, the play stopped) or the provider was replaced. */
    detach(body: RAPIER.RigidBody): void
    /** Its colliders now (read by refreshColliders, after the provider changed them itself). */
    colliders(): readonly RAPIER.Collider[]
}
setColliderProvider(object: Object3D, provider: RapierColliderProvider | null, options?: {contactEvents?: boolean, hitEvents?: boolean, hitThreshold?: number}): void
refreshColliders(object: Object3D): void
```

cannon (`CannonPhysicsPlugin`): the same with `CANNON.Body` and `CANNON.Shape[]`, plus an optional `mass?(): number`
(cannon-es has one mass per body: the provider's is added to the body's, see Mass).

## Behaviour

1. While an object has a provider and a started `PhysicsBodyComponent`: no fallback collider for that body, even with
   no collider components. Its collider components build as usual.
2. When the component's engine body is made or remade (a new engine body: start, a rebuilding setting, a type change):
   `attach(body)` after the component's own colliders, before the mass is applied and before `colliderBuilt` /
   `bodyBuilt`. The returned colliders are registered as adopted colliders are: one collider info per engine collider,
   the options' contact / hit events (a sensor's always), the queries name the object, `colliderBuilt` for each (with
   `component: null`).
3. A rebuild of the component's colliders on the same engine body (a collider component added, removed or changed):
   the provided colliders stay as they are (not removed, not attached again), still registered.
4. The body goes or is remade: the provided colliders are unregistered first, then `detach(oldBody)`, then the body
   is removed. A remade body's new colliders replace the old ones as in `PhysicsPairTracker.replaced`: no body-level
   touch end and begin across a rebuild.
5. `refreshColliders(object)`: the provider changed its colliders on the current body itself (a rebuilt hull): the
   ones gone are dropped with `replaced` (ended after the next step unless carried), new ones registered and seeded,
   kept ones keep their infos (their pairs carry on). Nothing when there is no started body.
6. `setColliderProvider(object, null)`, or another provider: the current one is detached from the body, its colliders'
   touches end now (as releaseBody), the body's colliders are built again (the fallback may come back), the new
   provider attached.
7. A provider set before the component starts (or on an object without a body component) is kept and used when the
   body is made. The play's stop detaches it (the body goes) but keeps it set for the next play; `dispose` / the plugin's
   removal detaches and forgets all.
8. Mass: a provider's colliders bring their own mass. Rapier: the colliders' own masses (as their creator set them);
   the component's `mass` scales its collider components' colliders only (none: nothing to scale). cannon: the body's
   mass is the component's resolved mass (its `mass`, else its shapes' volume mass) plus `provider.mass?.()`; 1 kg
   when both are 0.
9. A character controller is not a provider target (its collider is its own): ignored with a warning.

## Tests (both engines, tests/unit/physics-collider-provider.test.ts)

- attach called once at start with the component's body; no fallback collider; queries and touch / hit events name
  the object; `bodyOf(object)` is the component's body.
- A collider component added to the same body: attach not called again, the provided colliders still there and
  registered.
- `refreshColliders` after the provider swapped its colliders: no body-level touchEnd / touchBegin while resting on
  the ground; collider level begin (new) then end (old); lifted: one touchEnd.
- A rebuilding body setting (one that remakes the engine body): detach(old) then attach(new), no body-level end and
  begin with the ground.
- Stop: detach called, touchEnd; the next play attaches again.
- `setColliderProvider(object, null)` while playing: detach, touches end now, the fallback collider comes back.
- Mass per the rule above, on both engines.
- A provider on a character: warned, ignored.

## Docs

`website/guide/physics.md` (next to adoptBody), both engine READMEs and package pages.

## Status

- [x] Both engines, tests in tests/unit/physics-collider-provider.test.ts (each shown to fail without the code it
  tests), docs. Decisions beyond the spec: `refreshColliders` sends no `colliderBuilt` (the provider made the new
  colliders; only an attach to a new body sends them); the same provider set again only takes the new options; a
  provider's `attach` / `detach` / `mass` that throws is reported once and the build goes on (as the build listeners);
  a collider (shape) the provider returns that is not on the body is left out, warned; cannon's `refreshColliders`
  wakes the body and re-springs its joints when the mass changed (as a change of the component's `mass`).
- ~~Known limit: cannon's CCD sweep reads the plugin-made shapes only.~~ Fixed: an adopted or provided cannon-es shape
  (box, sphere, convex polyhedron, cylinder) is described from its own data for the sweep (see
  physics-springs-and-ccd-after-collider-changes.md).
