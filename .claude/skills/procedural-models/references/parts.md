# Parts, sub-models and hierarchy

How to split a model into parts, which parts become their own models, and how they attach.

## Split the way the real thing is built

Ask: if you built this for real, what pieces would you order, and how would they join?
A car is a body shell, doors, a bonnet, a boot lid, glass, 4 wheels, lamps, mirrors, bumpers.
A wheel is a tyre, a rim, a hub, bolts. A house is walls, a roof, windows, doors, a chimney.

Make a separate **component** when the piece:
- has its own shape that does not continue its host's surface (a mirror, a bumper);
- has its own material (glass in a frame, a rubber tyre on a rim);
- moves (a door, a wheel, a rotor, a lid);
- is placed by an attachment (a lamp on a post, a handle on a door);
- repeats (bolts, slats, windows).

Make it a **feature** of its host when it is part of the same continuous surface:
a seam, a crease, a vent slot, a panel line, a recess. Features change the host's geometry or its normals.
They are not loose meshes laid on top (a dark plane over a solid reads as a sticker and z-fights).

## When a part becomes a sub-model

A sub-model is a part built by another `PropDef`, with its own params, LODs and spec.
Make one when a part:
- **repeats with some complexity**: wheels, windows, doors, chairs, street lamps, railings, roof tiles of a type;
- **is shared across models**: the same wheel family serves a sedan, a van and a pickup;
- **is worth making alone**: someone would place it on its own (a barrel, a crate, a lamp);
- **has its own params**: a wheel has `radius`, `width`, `spokes`, `tyreProfile`; a window has `width`, `height`, `panes`, `frame`.

Keep it inline when it is simple (a box with a bevel), used once, or tightly fused to its host's surface.

Good sub-model families to build first, since many models need them:

| Sub-model | Used by |
|---|---|
| wheel (tyre + rim + hub + bolts) | cars, vans, trucks, buses, trailers, carts (with a spoked variant) |
| window (frame, sill, panes, glass) | every building style, with a style param |
| door (frame, leaf, handle, hinges) | buildings, vehicles (as a body cut + leaf), furniture |
| railing / fence run | bridges, balconies, stairs, parks |
| lamp (head + post) | streets, interiors, vehicles' lamps as a smaller family |
| seat / chair | interiors, vehicles, transit, parks |
| stair flight | buildings, ruins, harbours |
| person / humanoid base | crowds, games (a separate big topic) |

## Levels of the tree

Borrowed from USD's model kinds, which studios use to keep big scenes sane:
- **assembly**: a model made of other models (a car, a house, a market stall with its goods);
- **component**: a reusable model with no models inside it (a wheel, a window, a chair) — our sub-models;
- **subcomponent**: a named part inside a component (the wheel's tyre, rim, hub).

Keep the tree of models 2 to 3 levels deep. The geometry inside a component can be as detailed as it needs.

## Variants

Variants are named switches (`rear: notch | fastback`, `wheelStyle: alloy | steel`), as params or presets.
A variant can hide a part or swap its generator, but never moves its pivot or socket (Unity's prefab variants
"deactivate, don't delete" for the same reason: placed copies keep working). Very different things are separate
models, not variants (props README).

## Sockets, anchors and pivots

A **socket** is a named point plus a frame on the parent: where a child attaches and how it is oriented.
In code it is an anchor with a direction: `wheel-fl: {p: [x, y, z], up: [0,1,0], out: [-1,0,0]}`.
The parent computes sockets from its own spec numbers (`hubZ = track / 2`), so the child lands in the right
place for any param value.

Rules:
- **The child's origin is its attach point**, not its centre. A wheel's origin is the hub centre with its axle
  along local x. A door's origin is on its hinge line. A lamp's origin is the base of its post. A mirror's origin
  is where its arm meets the door. Then placing it is one matrix, and a rotation spins it about the right point.
- **Endpoint parts are built from start to end.** A strut, a pipe, a branch or a limb is generated from its
  `start` (on the parent) to its `end`, never centred and then moved.
- **Write the contact type.** `surface` (rests on the face), `socket` (sits in a hole), `hinge` (shares an axis),
  `embedded` (sunk in by a stated depth, only where the seam is hidden), or `gap` (a stated reveal).
- **Pivots are where the real joint is.** Door: the hinge line. Wheel: the hub. Lid: its back edge. Bonnet: its
  hinges near the windscreen.

## Naming

Stable, lowercase, dashed names that say what and where:
`body`, `door-fl` (front left), `wheel-rr`, `headlamp-l`, `window-2-3` (floor 2, bay 3), `bolt-*` for repeats.
Left and right are the model's own, facing its front (+z): its left is +x, as in glTF.
Anchors use the same names (`headlight_left` style exists in old models; new ones use `headlamp-l`).

## Instancing and mirroring

- Identical repeats (4 wheels, 30 rivets, 12 windows) share one geometry. When the model is merged for drawing,
  that costs nothing extra. When it is exported with a hierarchy, the same mesh is reused by every node
  (and a glTF can use `EXT_mesh_gpu_instancing` for many copies).
- **Mirroring flips winding.** A matrix with a negative determinant turns faces inside out. Three's
  `BufferGeometry.applyMatrix4` mirrors the normals correctly (through the normal matrix) but leaves the triangle
  order as it was, so front-side materials then show the back faces. Swap two indices per triangle after a mirror.
  Mirrored UVs also mirror any text or logo: use a separate variant for lettered parts.
- **Build one side, mirror the other** for symmetric objects (car body halves, a chair's legs), but check the
  centre seam: the mirrored half must not cap its face at the centre line.

## How our library does it

- **Child models** (`b.child`, threepipe-webgi branch `claude/complex-models`): a model places another model with
  `b.child(name, def, params, matrix, {seed, axis, pivot, speed})`. The child is made once per model with the
  parent's `detail` and `lods` and shared by every place (four wheels, one geometry). It stays a node: the generator
  and the GLB export give it its own node in every level, a turning child turns about its pivot, and `userData.prop`
  and the manifest list the children (`childSummary`). The parent's colliders, anchors (`<child>.<anchor>`),
  profile, bounds (from the child's pieces, not its turned box) and triangle counts include its children.
  `flattenModel` merges children for instancing (`PropSet`, `composeModels`).
- Right-hand parts are the same child turned half a turn about y, never mirrored (a mirror flips the winding;
  `composeModels` does not fix negative-determinant matrices yet: an open bug).
- Like every model, a child stands on its origin (a wheel on its contact point, its `hub` anchor at the tyre
  radius); the parent gives the pivot.
- `vehicles-kit.ts` has shared primitives (cyl, torus, sphere, boxes, curved tubes). Anchors are points without a
  direction; sockets with a frame (point + up + out) are still to do.
