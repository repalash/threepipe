# Town kit: sources

Opened 2026-12-18. Numbers marked *ours* are game conventions chosen for this kit, not taken from a standard.

## Tiling and roofs (the solver)

- **Quarter-tile autotiling.** Boris the Brave, "Quarter-Tile Autotiling" (2023-05-31),
  https://www.boristhebrave.com/2023/05/31/quarter-tile-autotiling/ : each cell is split into four quarters, and
  each quarter's tile is chosen from the cell and the three cells it touches (two beside it, one diagonal); with
  rotation five quarter tiles cover the set. The article relates it to the dual grid (tiles offset half a cell,
  picked by marching squares from their four corners) and notes that quarter tiles stay on the base grid. Our wall
  bays, corner posts, plinth and roof quarters are exactly these quarter tiles: a bay end is `open`, `outer`, `inner`
  or `saddle` from the neighbour beside it and the diagonal one (`solver.ts`, `cornerType`).
- **Marching squares.** Boris the Brave, "Marching Cubes Tutorial" (2018-04-15, 2D part),
  https://www.boristhebrave.com/2018/04/15/marching-cubes-tutorial/ : each cell looks at its four corners, a
  16-entry lookup gives its boundary, cells are processed independently and the boundaries join. The same
  independence is what lets one toggled cell change only the modules next to it.
- **Dual grid in a town builder.** Oskar Stålberg, talk at Sweden Game Conference 2021,
  https://youtu.be/Uxeo9c-PX-w (credited by the dual-grid write-ups above as where the dual-grid autotiling idea was
  shown). We did not copy its modules, look or numbers: square cells, our own storey and roof sizes, our palettes.
- **Hip roofs from a distance field (straight skeleton).** Aichholzer, Alberts, Aurenhammer, Gärtner, "A novel type
  of skeleton for polygons" (1995),
  https://www.sthu.org/misc/SKRW14/papers/Aichholzer_1995_ANovelTypeOfSkeletonsForPolygons.pdf : the roof of
  constant slope over a floor plan is built on the straight skeleton; for rectilinear polygons the skeleton is a
  medial axis under a polyhedral metric (L1 in the paper's axes, L-infinity once the axes are aligned with the
  edges; see also https://en.wikipedia.org/wiki/Straight_skeleton). Our roof slab's underside is the pitch times the
  L-infinity distance to the empty cells (capped at half a cell, a plateau), which gives 45 degree hips and valleys
  and lets each quarter be built on its own while matching its neighbours exactly.

## Building dimensions

- **Storey height 3.0 m** (*ours*, from these): National Construction Code 2022 (Australia), Part F5 Room heights,
  https://abcb.gov.au/editions/ncc-2022/adopted/volume-one/f-health-and-amenity/part-f5-room-heights : habitable rooms
  at least 2.4 m (2.1 m for kitchens, corridors, bathrooms). We take a 2.7 m clear room (above that minimum, as
  apartment guidance commonly asks for ground floors) + 0.3 m floor = 3.0 m floor to floor.
- **Door opening 0.95 x 2.2 m.** IRC R311.2 (as quoted by
  https://buildingcodetrainer.com/front-door-size-residential-egress/ and the NC Office of the State Fire Marshal
  interpretation of R311.2, https://ncosfm.gov/residential/03112-exterior-egress-door-dimensions/open): egress door
  clear width at least 32 in (813 mm), which takes a 36 in (914 mm) leaf, and clear height at least 78 in (1981 mm).
- **Stair: 16 risers of 200 mm, 225 mm goings, 41.6 degrees.** Approved Document K (England, 2013 edition), Table 1.1,
  https://assets.publishing.service.gov.uk/media/60d5bdcde90e07716f516cfd/Approved_Document_K.pdf : private stair rise
  150-220 mm, going 220-300 mm, maximum pitch 42 degrees, 2R + G between 550 and 700 mm (ours: 625). Note [2] of the
  same table asks 280 mm goings for external stairs of dwellings: a one-cell stair (3.6 m run for 3.2 m) cannot meet
  that, so our stair meets the private-stair limits only (a kit convention; a 2-cell flight would be needed for 280).
- **Guards 1.1 m** (parapets, balconies). Approved Document K, section 3 table of guarding heights: single family
  dwellings, external balconies and edges of roofs 1100 mm.
- **Chimney** above the roof by max(0.915 m, ridge + 0.61 m). IRC R1003.9 Termination, text at
  https://rumford.com/code/IRC06.html (2006 IRC) and the same wording in the 2009 IRC training deck
  https://portal.ct.gov/-/media/das/oedm/design-and-trades/dt_platz_masonry.pdf : "at least 2 feet (610 mm) higher
  than any portion of a building within 10 feet (3048 mm), but ... not less than 3 feet (914 mm) above the highest
  point where the chimney passes through the roof".
- *Ours*: cell 3.6 m (so the stair fits one cell), wall 0.3 m, window 0.8 x 1.4 m at a 0.9 m sill, roof pitch 40
  degrees with 0.35 m eaves and 0.2 m verges, plinth 0.45 m, pillars 0.45 m, arch springing at 1.2 m.
