# Building the form

How to turn the spec into geometry that reads well. Work big to small: the outline, then the main forms, then detail.

## 1. Three passes: primary, secondary, tertiary

| Pass | What | Example (car) | Check |
|---|---|---|---|
| **Primary** (blockout) | The few big masses at true size | body, glasshouse, 4 wheel discs, the gap under the body | silhouette from side, front, top and 3/4 |
| **Secondary** (form) | The shapes that make it this class | wheel arches, bonnet and boot slopes, tumblehome, bumpers, lamps, mirrors | proportions against the landmark numbers |
| **Tertiary** (detail) | The small real parts | panel seams, door handles, wiper arms, bolts, grille slats, badges | close-up at LOD 0; nothing floats or stops mid-face |

Rules:
- Do not start a pass before the one above looks right. Detail does not fix a wrong outline.
- The primary pass already has every identity part, roughly placed. A car without wheels is not a blockout.
- Spend triangles in this order: silhouette, openings, edge highlights, contact points, then flat hidden faces.

## 2. Silhouette and proportion

- Check the outline in flat colour from the 6 orthographic views and a 3/4 view. Squint: does it still read?
- Compare the measured envelope and the landmark numbers to the spec (review.md). A car 10% too tall reads as a toy.
- Keep negative space: the gap under a car, the space between a chair's legs, window openings, the gaps between fence slats.
- Stylised work changes proportions on purpose (bigger wheels, a taller cabin), but it starts from the real numbers
  and writes the changes down as ratios in the spec.

## 3. Pick the operation that owns the form

| Form | Operation | Props builder |
|---|---|---|
| constant section (a beam, a skirting, a car body seen from the side) | extrude a profile | `b.extrude(mat, shape, depth, m, tint, bevel)` |
| round part on an axis (a tyre, a vase, a lamp post, a column) | lathe a half-section | `b.lathe(mat, profile, seg, m)` |
| rail, pipe, cable, branch, handle | sweep a circle along a path | `b.tube(mat, pts, radii, seg)`, `b.rod`, `curveTube` |
| block with soft edges (a crate, a plinth, a housing) | rounded box | `b.box(mat, w, h, d, m, tint, r)`, `sbox`, `softBox` |
| member between two points (a strut, a rafter) | beam or rod from a to b | `b.beam`, `b.rod` |
| leaf, sign, flat panel seen from one side | card | `b.card` |
| changing section (a car body, a hull, a bottle) | loft through section rings | none yet: write a `loft` helper in the kit when the first model needs it |

Rules:
- A visible housing built from a box, a cylinder and a sphere still needs a single outline and designed joins.
  Primitives are fine only for things that really are primitive, or hidden.
- Openings are real: a window has a recess with depth and a frame. Never a dark plane laid over a solid.
- Thin parts have thickness where their edge shows (a car door's edge, a roof's eave, a cup's rim).
- For a car body, two good routes: (a) extrude the side profile, then pinch it in plan by moving vertices
  (the pickup truck in vehicles.ts does this); (b) loft sections whose width, height and crown come from
  named curves along the length. Route (b) gives better shoulders and tumblehome; use it for realistic cars.

### Known methods per class

Port these rather than inventing them (AGENTS.md: port existing implementations):

| Class | Method | Source |
|---|---|---|
| buildings, facades | split grammar (CGA): a box scope split along an axis into floors, then bays, then a window tile; `repeat`, `split`, and component split into faces | [Müller et al. 2006](https://course.khoury.northeastern.edu/cs5150f14/readings/muller_buildings.pdf), [Wonka et al. 2003](https://www.cg.tuwien.ac.at/research/vr/instantarchitecture/instant_architecture.pdf) |
| trees | Weber–Penn parametric trees (levels, ratio, taper, curve, splits; Blender's Sapling add-on) or space colonisation (attraction points in a crown shape) | [Weber & Penn 1995](https://courses.cs.duke.edu/fall02/cps124/resources/p119-weber.pdf), [Runions et al. 2007](https://www.algorithmicbotany.org/papers/colonization.egwnp2007.pdf) |
| plants | parametric L-systems with a turtle | [Prusinkiewicz, algorithmicbotany](https://algorithmicbotany.org/papers/sigcourse.2003/2-1-lsystems.pdf) |
| modular sets (dungeons, interiors, streets) | kit pieces on a grid module (see proportions.md, "Kits and grids") | Bethesda GDC 2013 |

Our tree code (`trees-kit.ts`, `trees-gt.ts`, `trees-ath.ts`) already follows some of these: check it before writing a new grower.

## 4. Curves

- Curved surfaces are smooth-shaded. Flat facets only for things that really are faceted (gems, low-poly style, cut stone).
- **Crease rule:** the smooth angle must be larger than the angle between neighbouring faces around a curve
  (360° / segments). An 8-sided post has 45° between faces: a 30° crease makes it look flat-sided.
- **Segments by size and distance.** The outline facets when the chord's sag `r × (1 − cos(π / n))` is more than about
  half a pixel at the closest view. Starting points at LOD 0 for things seen from 2 to 5 m: radius up to 2.5 cm →
  10–14 segments; up to 10 cm → 16–24; 15 cm and up → 28–48. Use `b.seg(n)` so LODs and `detail` scale it.
- **Profiles through control points** use a monotone cubic (Fritsch–Carlson). A plain spline overshoots between
  points and prints ripples on the surface; a per-segment ease has zero slope at each point and makes terraces.
  Keep control points further apart than one ring spacing.

## 5. Edges

Manufactured edges catch light. A razor edge reads as CG; a bevel reads as made.
Size the bevel by the part, never one radius for everything (starting points, in metres):

| Part | Bevel |
|---|---|
| hardware, hinges, small fittings | 0.002 |
| panels, shelves, slats | 0.004 |
| furniture carcass, plinth, cut stone | 0.007 |
| frame, machine body, car panel edge | 0.013 |
| soft forms (cushions, upholstery) | 0.045 |

At game scale, a bevel smaller than a pixel at the closest view is wasted: drop it at LOD 1 and 2 (the builder
already uses `r` only at LOD 0 in `box` and `beam`).

## 6. Joins

Every place two parts meet is one of these, chosen on purpose:
1. **One continuous mesh** (the body and its arch flare);
2. **Exact contact** (a foot on the floor, a frame on a wall);
3. **A proud part** with a readable step (trim 1–5 mm proud of a panel);
4. **A reveal or gap** (a door seam: about 3–5 mm real, larger when it must read from far away).

Never two unrelated faces in the same plane (they z-fight). Sinking a part in by 2–5 mm is fine only where no
side of it lands flush with an edge of the host. The test: nothing floats, nothing pokes through, at any param value.

## 7. Detail that belongs

From the anatomy skill, in 3D terms:
- **Detail from structure, not texture.** Bolts on a flange, hinges on a door, seams between panels, a drip rail
  over a door, a sill under a window, a kick plate on a step. Each one sits on a part and has a job.
- **Two looks.** At game distance it reads as one clear object. Close up, every region still has a real part
  to find. A large bare face is unfinished; random bumps ("greebles") are worse.
- **Lines end on edges.** A seam, a groove or a row of rivets ends on an edge, a corner, or another seam, or
  fades out. It never stops in the middle of a face.
- **Rows follow the surface.** Ribs, slats and rivets are spaced evenly in real units (a rivet every 5 cm), and
  wrap around corners or end on a seam.
- **Size detail by its screen size.** At distance `d`, vertical field of view `fov` and image height `H` pixels,
  one pixel is about `2 × d × tan(fov / 2) / H` metres. Under 1 px: leave it to the material. 1–3 px: a drawn line
  (normal map or a vertex-colour seam). 3–10 px: relief that catches light. Over 10 px: real geometry with shadow.

## 8. Look: materials and slots

- Use the model's slots (`paint`, `trim`, `glass`, `rubber` ...) and the library's palettes. Every surface belongs to a slot.
- Describe the material as it is: hard or soft, matte or glossy, smooth or rough.
  - Painted metal is a dielectric with clearcoat; bare metal only where the paint is gone.
  - Rust and oxide are rough dielectrics, blended in by wear masks.
  - Rubber and plastic are dielectric, with roughness from the real thing (tyres are rough, trim is satin).
  - Glass: low roughness, transmission or a tinted dark reflection at game distances.
- Geometry makes the outline; the material makes detail smaller than the outline. Do not paint a missing form.
- Wear comes from the seed and is small (`wear(r, 0.03)`): a tint, dirt low down, edges a bit lighter.

## 9. Style

The inventory has styles (realistic, stylized, low-poly, toon, voxel ...). The same spec can serve several:

| | realistic | stylized | low-poly |
|---|---|---|---|
| proportions | real | exaggerated, written as ratios | real or slightly chunky |
| bevels | by part class | larger and rounder | none or one chamfer |
| curves | smooth, enough segments | smooth, fewer segments | flat-shaded facets, 6–12 sides |
| detail | real parts | fewer, bigger parts | only silhouette parts |
| colour | palettes and wear | flat bright palettes | flat colours per face |

Keep a set consistent: one style, one scale, one palette family, the same bevel classes.

A style is a transform on the spec, not a new model: exaggerate the class's key features (wheels and arches on cars,
head and hands on characters), change roundness, lower segment counts. The proportions stay inside the class's range,
so a stylized car still reads as a car. Shape language helps: round reads friendly, square reads stable, pointed
reads fast or dangerous.

## 10. Faults reviewers find first

- Parts float or sink (a mirror off its door, a wheel through its arch, a lamp hovering over its post).
- A wrong silhouette with lots of detail on it.
- Box and cylinder stacks where the real thing is one designed form.
- Dark planes for openings; paper-thin edges where a rim shows.
- Facets on curves at close range; ripples from overshooting curves.
- Seams and rows of rivets that stop in mid-face.
- One bevel size everywhere, or razor edges on manufactured parts.
- Random greebles to hide a plain form.
- Inside-out faces after a mirror.
- Painted parts that look like grey plastic, or a coat that turns metallic.
