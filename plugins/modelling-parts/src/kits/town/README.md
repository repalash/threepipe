# Town kit (`kit/town/*`)

A grid town builder: a player toggles cells of a 3D grid (`grid[level][z][x]`, true = building) and `solveTown(grid,
seed)` returns the modules that build it, as `Placement[]` for `assemble`, a material (kind and colour) per
placement, the blocks (neighbouring columns with the same levels: one house, one colour) and the roof areas.

One cell is one storey of a house: 3.6 m square, 3.0 m tall (`dims.ts`; sources in `SOURCES.md`). Cell (i, j, k) has
its floor centre at (3.6 i, 3.0 j, 3.6 k).

## How modules are picked

Quarter-tile autotiling (the dual grid cut along the base grid): each face of a cell whose neighbour is empty gets
two bays; each bay end is typed from the neighbour beside it and the diagonal one:

| beside | diagonal | end | wall | plinth / overhang |
| --- | --- | --- | --- | --- |
| empty | empty | `outer` | stops 0.3 m short; corner post in this cell | mitred outwards |
| empty | built | `saddle` | as outer | mitred inwards |
| built | empty | `open` | runs on into the next bay | runs on |
| built | built | `inner` | runs to the cell edge; the left-over corner column gets an inner post | mitred inwards |

Roofs: every building cell with nothing above gets four roof quarters. A roof area (touching roofed cells at one
level) is hip (underside = pitch x L-infinity distance to the empty cells, capped at half a cell: hips, valleys,
plateaus), gable (a rectangle whose rows along the ridge have equal neighbours: distance across the ridge only, plus
gable infills), or flat (slab, parapet bays and posts). Ground-floor wings next to taller cells become terraces;
a roof under an arcade is flat without parapets. Overhangs only go into free cells.

Also: arcades (an empty cell under a building cell: soffit, arches on its open faces, corner pillars down to the
ground or a roof), one stair per ground-floor terrace (from open ground, the parapet opens for it), one door per
block, balconies on upper bays with open air round them, one chimney per pitched-roof block. All random choices are
hashes of the seed and a cell, block or roof area.

## Parts

| id | what |
| --- | --- |
| `kit/town/wall` | wall bay (half a cell face): `left`/`right` end types, `opening` none/window/door, `height` (parapets), stair `gap*` |
| `kit/town/post` | corner post filling the 0.3 x 0.3 m corner column (outer and inner corners) |
| `kit/town/window`, `kit/town/pane` | window frame with a cross, and its glass (attached to the wall's `sill`, then `glazing`) |
| `kit/town/door` | panelled door leaf (attached to the wall's `sill`) |
| `kit/town/plinth` | ground plinth in front of a bay, mitred at corners, gap at a door |
| `kit/town/roof` | pitched roof quarter: `u`/`v` eave, gable, join or wall, `diag` valley, overhang ends |
| `kit/town/gable` | gable infill over one bay |
| `kit/town/terrace` | flat roof quarter inside parapets |
| `kit/town/arch`, `kit/town/pillar`, `kit/town/soffit` | arcade under a cell that sits over an empty one |
| `kit/town/stair` | one straight flight across a cell, ground to a flat roof |
| `kit/town/balcony` | slab and balustrade in front of a door bay (attached to the wall's `balcony`) |
| `kit/town/chimney` | stack on a roof slope with a cap |

Connectors: self-mating kinds per shared face (`town-wall`, `town-post`, `town-roof`, ...). Those named `j-*` must
meet a twin in a solved town; the tests check that the faces there coincide and that no two modules overlap.

## Presets

`TOWN_GRIDS` (grid, seed) and `TOWN_PRESETS` (placements): `hillside-cluster`, `canal-row`, `tower-arches`.

## Known limits

- Inside a pitched roof the slab's underside rises off the inner half of the wall top (a hidden wedge, at most
  0.25 m); the outside is closed.
- A one-cell stair meets the private-stair limits but not the 280 mm going asked for external dwelling stairs.
- Windows look into a taller neighbour's roof only where the roof is right outside (those bays are blank).
