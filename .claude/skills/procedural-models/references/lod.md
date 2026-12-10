# Levels of detail

How to make the 3 levels with the props builder, what each level keeps, and how to check them.

## How our builder does it

- `makeModel` runs the generator once per level: `b.lod` is 0 (close-up), 1 (mid) or 2 (far). Same seed every time,
  so the same choices are made at every level.
- `b.seg(n)` scales a segment count by `[1, 0.5, 0.28]` per level, times the `detail` param (0.25–2).
- `b.box` and `b.beam` round their edges only at LOD 0; `b.extrude` bevels only at LOD 0.
- Targets: LOD 1 ≈ 1/3 and LOD 2 ≈ 1/10 of LOD 0's triangles (props README).
  Common game practice is a bit gentler (40–60% and 15–30%); ours is fine because our far views are very far.
- Default switch distances: `max(6, 3 × diagonal)` and `max(18, 9 × diagonal)` metres, at scale 1.
  Set `lodDistances` when the object is unusual (a tall thin tower switches later than its diagonal suggests).
- The `lods` param (1–3) can ask for fewer levels.

## Pick by screen size, not by ratio

A detail can go when it is smaller than about a pixel at the distance where the level takes over.
One pixel is about `2 × d × tan(fov / 2) / H` metres (d distance, fov vertical field of view, H image height in pixels).
At fov 50° and H = 1080:

| Distance | 1 px is about |
|---|---|
| 5 m | 4 mm |
| 15 m | 13 mm |
| 50 m | 4 cm |
| 150 m | 13 cm |

So for a car (diagonal about 5.3 m): LOD 1 takes over near 16 m, where a 1.3 cm bolt is a pixel; LOD 2 near 48 m,
where a 4 cm wiper arm is a pixel. The triangle ratios are a check on top of this, not the rule.

Simplygon's rule of thumb fits this: each level starts about twice as far as the one before and has about half
its triangles, and the allowed error at a switch is about 1 px (2–4 px is acceptable)
([Simplygon](https://simplygon.com/posts/51aba9d5-bafd-459d-94b8-718273fdf092)). Our defaults switch at 3× and 9×
the diagonal, a factor of 3 between levels, so our levels drop more per step.

Below about 1000 triangles at LOD 0, extra levels gain little: a small prop may use `lods: 2`, or keep LOD 2 as a box.

## What each level keeps

| Level | Keeps | Drops or simplifies |
|---|---|---|
| 0 | everything in the spec | nothing |
| 1 | silhouette, all identity parts, openings with depth, moving parts, lamps | bolts, rivets, thin seams as geometry, bevels, underbody and interior detail, small handles; segment counts halve |
| 2 | silhouette and the identity anchors only: the masses, wheels, glass as flat panels, lamps as flat shapes | everything under about a pixel at the LOD 2 distance; inner faces; repeats become one merged shape (a fence run's slats can become a single panel only if the gaps no longer read) |

The identity anchors (from the spec's landmarks) must survive every level. A car at LOD 2 still has 4 round-reading
wheels, a glasshouse narrower than the body, and wheel arches. A house still has its roof shape and its window rhythm.

Example, a car (from the vehicle-artist split in arjun988/blender-skills, adapted to our 3 levels):

| Part | Moves | Keep until |
|---|---|---|
| body | rarely | LOD 2 |
| wheels | spin | LOD 2 (simpler at each level) |
| glass | no | LOD 2 (flat at LOD 2) |
| lamps | glow | LOD 2 |
| mirrors, wipers | maybe | LOD 1 |
| brake calipers, interior | no | LOD 1 |
| bolts, badges, seams | no | LOD 0 |

## Rules

- **Same slots at every level.** A level must not add or lose a material: switching materials pops.
- **Same outline, same colour, same bounds.** The switch must not move the pivot, change the height, or shift colour.
  If dropping a part changes the colour mix at distance (a chrome grille), keep a flat stand-in in the same slot.
- **Moving parts exist at every level they are visible.** Wheels spin at LOD 2 too.
- **Colliders do not change with the level.** They come from the spec, once.
- **Sub-models build at the parent's level.** Small repeated sub-models can drop a level earlier
  (bolts at LOD 1 of the wheel are already gone at LOD 1 of the car).
- **Dropping a part must not leave a hole.** If a part covered an opening (a grille, a vent), the host closes it at that level.
- **Tag parts in the spec** as `primary`, `secondary`, `tertiary` or `interior`. Default: `tertiary` goes at LOD 1,
  `secondary` at LOD 2 unless it is an identity anchor (lamps and wheel arches stay), `interior` at LOD 1 or 2
(earlier when the glass is dark), and `primary` stays at every level with fewer segments.
- **Counts per level in one place:** `const k = [4, 2, 1][b.lod]` or `b.seg(n)`. Do not scatter `if (b.lod ...)`
  through the code without a reason written next to it.
- **Seeded choices are made before the level check**, so a seeded random draw happens at every level and later draws
  do not shift. (Call `r()` the same number of times at every level, or derive each choice from its own index.)

## Check

- Print triangles per level and the ratios. Out of range is a fault to explain or fix.
- Render each level side by side at its switch distance, from the 3/4 view and the game camera:
  the silhouette and colour must not visibly change.
- Render LOD 2 large, alone: it must still read as the object (the img2obj "silhouette alone" test).
