# EntityComponentPlugin.GetComponent(obj, Derived) matches instances of Derived's base classes

Found while adding the core physics components (`src/plugins/physics`), which share an abstract base
`APhysicsComponent`.

`EntityComponentPlugin.GetComponent`, `GetComponents`, `GetComponentData` (and so `GetComponentInParent`) build their
target from `getComponentTypes(type)`: the requested class's `ComponentType` **and its bases'**. A component matches when
its own type set shares any of them. So asking for a subclass also returns a component that is only an instance of one
of its bases: `GetComponent(obj, PhysicsBodyComponent)` returned a `PhysicsColliderComponent` while both had a common
base type.

Fixed part (in the same change): `getComponentTypes` added a base class's *inherited* static `ComponentType`, so an
abstract base without its own (`APhysicsComponent`) contributed `'Object3DComponent'`, which every component has. It now
adds a class's own `ComponentType` only. With that, the physics components work, since their base has no type.

Open part: should `GetComponent(obj, Derived)` match only components whose types include `Derived.ComponentType`
(instances of `Derived` or its subclasses)? That is what the name suggests, and what the physics plugins need if a
shared base ever gets a `ComponentType`. Changing it could affect code that relies on the current matching, so it needs a
decision. Files: `src/plugins/extras/EntityComponentPlugin.ts` (GetComponent*, GetComponentData),
`src/plugins/extras/components/setupComponent.ts` (getComponentTypes).
