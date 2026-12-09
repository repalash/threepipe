# The model spec

Write the spec before any geometry. Most of the quality is decided here.
Keep it next to the builder (as a comment block or a `<id>.spec.md`), and drive the code from its numbers.

The spec grows in phases. Fill the core first, then each phase's part when you get there.
Ids stay stable from the first draft: a part named `wheel-fl` keeps that name until the end.

## 1. Core (before the blockout)

```yaml
id: sedan-modern            # lowercase-dashed, unique in the props library
label: Sedan (modern)
inventory: vehicles.road.cars.sedan    # its place in the asset inventory tree
class: hard-surface vehicle            # hard-surface | organic | vegetation | architecture | terrain | character
style: realistic                       # one of the inventory styles: realistic, stylized, low-poly, toon, voxel ...
frame: metres, y up, origin on the ground at the centre of the footprint, front +z
references:                            # where the numbers and the look come from
  - Camry-class mid-size sedan specs (carexpert.com.au, 2025): 4920 × 1840 × 1445 mm, wheelbase 2825, track 1590/1600
  - tyre 215/55 R17 → outer diameter 0.668 m
size:                                  # the real envelope, with tolerance
  length: 4.90 ± 0.15
  width:  1.84 ± 0.05   (body, without mirrors)
  height: 1.45 ± 0.05
landmarks:                             # numbers that make it read as this class
  wheelbase: 2.82
  track: 1.59
  wheelDiameter: 0.668
  frontOverhang: 0.98       # bumper to front axle
  groundClearance: 0.14
  beltline: 0.98            # height of the window sills
  roofLength: 1.9
silhouette:                            # how the outline reads from each view
  side: three boxes (hood, cabin, trunk), long sloped windscreen, short deck
  front: wide and low, the cabin narrower than the body (tumblehome)
  top: rounded rectangle, tapering at the nose
negativeSpace: wheel arches, the gap under the body, window openings
assumptions:                           # what we chose without evidence; say so
  - interior is a dark low-detail tub (not visible through tinted glass at game distances)
risks:
  - windscreen rake is guessed from photos (about 60° from vertical)
```

Rules:
- Every number has a source or is marked as an assumption.
- Write derived numbers as formulas, not copies: `hubZ = track / 2`, `archRadius = wheelRadius + 0.04`.
- The landmarks list is short. Pick the 5 to 10 numbers that make the object read as itself.

## 2. Part tree (before the form pass)

A tree of components. Each node is one of:
- **component**: a part with its own shape, material, attachment or motion (door, wheel, mirror);
- **feature**: a detail cut into or raised on its host (a seam, a vent, a crease, a panel line). Not a separate mesh;
- **sub-model**: a component built by another `PropDef`, with its own params (wheel, window, chair). See parts.md.

```yaml
parts:
  body:                       { kind: component, slot: paint, op: loft of side + plan profiles }
    features: [door-seams, hood-seam, trunk-seam, crease-line, fuel-door]
    hood:                     { kind: feature }          # closed: a seam line is enough
    door-fl:                  { kind: component, moves: hinge, pivot: front edge, axis: y, limit: 0..70° }
  glasshouse:                 { kind: component, slot: paint }
    windscreen:               { kind: component, slot: glass, attach: set into frame, gap 0 }
    side-glass-*:             { kind: component, slot: glass, repeat: 4 doors + 2 quarter }
  wheel-*:                    { kind: sub-model, def: wheel, repeat: 4, sockets: wheel-fl/fr/rl/rr }
  lamps:
    headlamp-l / headlamp-r:  { kind: component, slot: light, mirror: true }
    taillamp-l / taillamp-r:  { kind: component, slot: tailLight, mirror: true }
  mirror-l / mirror-r:        { kind: sub-model, def: car-mirror, mirror: true }
  bumper-front / bumper-rear: { kind: component, slot: trim }
  underbody:                  { kind: component, slot: dark, lod: 0..1 }
```

For every non-root part, write how it attaches:

```yaml
attach:
  part: mirror-l
  parent: body
  socket: mirror-l            # a named point + direction on the parent (see parts.md)
  contact: surface            # surface | socket | hinge | embedded | gap
  gap: 0                      # largest visible gap allowed (m)
  overlap: 0.003              # how far it may sink into the parent (m); 0 for flush
```

Repeated parts declare the relation once: `repeat: 4, host: body, contact: socket`.

## 3. Params and slots

List the params a user will change, with ranges that stay valid. Use the standard names from the props README
(`length`, `width`, `height`, `seed`-only small changes, `<slot>Color`, `<slot>Material`, `detail`, `lods`).

```yaml
params:
  length:      { value: 4.9,  min: 4.2, max: 5.3 }
  wheelbase:   { value: 2.82, min: 2.5, max: 3.1, rule: "<= length - 1.7" }
  wheelRadius: { value: 0.334, min: 0.30, max: 0.38 }
  roofline:    { value: notch, options: [notch, fastback] }
slots: paint, glass, trim, rubber, rim, light, tailLight, dark
```

Rules:
- A param range must never produce a broken model. If two params fight (wheelbase vs length), clamp one from the other and say so in the doc.
- The seed only changes small things (wear, a tilt, which trim). It never changes the class or the size.

## 4. LOD plan and budget

```yaml
lod:
  0: { tris: 25000-35000, keeps: everything }
  1: { tris: 7000-11000, drops: [bolts, underbody detail, door seams as geometry], wheel: lod 1 }
  2: { tris: 2000-3500, drops: [mirrors' arms, inner arches, lamp lenses], wheel: lod 2, glass: flat }
distances: default (max(6, 3 × diagonal), max(18, 9 × diagonal))
```

See lod.md for the rules. The budget is a range: too few triangles is also a fault at LOD 0.

## 5. Review views

List the views the reviewer will check (see review.md). Always the 6 orthographic views plus a front 3/4
and a rear 3/4. Add the views that matter for this object: wheel close-up, a door open, the view from a game camera
height (a city builder looks from 30 to 60 m up; a racing game from 1.2 m behind).

## 6. Motion (only if the real thing moves)

```yaml
motion:
  wheels: { parts: wheel-*, axis: x (local), pivot: hub, rate: speed / wheelRadius }
  door-fl: { axis: y, pivot: front hinge line, limit: 0..70°, clearance: must not cut the front wheel arch }
```

If nothing moves, write `motion: none` and why.

## Checklist before the blockout

- [ ] Every size has a source or is an assumption.
- [ ] The landmark numbers are written.
- [ ] The part tree is complete to the level the LOD 0 budget allows.
- [ ] Every part says how it attaches.
- [ ] Sub-models are named, and exist or are on the list to make.
- [ ] Params have safe ranges.
- [ ] The LOD plan says what each level drops.
