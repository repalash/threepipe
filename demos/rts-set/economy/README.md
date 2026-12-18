# rts-set: economy

The faction's economy buildings: the town hall, two houses, the farm, the mill, the gatherers' camps, the market, the
storehouse and the well. Built with the modelling command API (`kit.mjs` on top of `../lib.mjs`), one script per asset,
`bash demos/rts-set/run.sh economy <asset>` → `tmp/rts-set/economy/<asset>.glb`.

## Spec

Metres, +Y up, origin on the ground at the footprint centre, front (door) towards +Z. Tiles of 2 m.

| asset | footprint | height | silhouette | story props | moving parts | materials (max 6) | budget |
| --- | --- | --- | --- | --- | --- | --- | --- |
| town-hall | 5x5 tiles (10 x 10 m) | 16 m (tower + flag) | long hall: stone ground storey, jettied timber-framed plaster upper storey, steep tile roof; square stone bell tower at the front-left with an open belfry, a pyramid roof and a flag; a porch over big double doors up stone steps | two long team banners on the front, the bell in the belfry, a notice board, barrels by the door | - | stone, plaster, timber, roof-tile, iron, team | 10,000 |
| house-a | 3x3 tiles (6 x 6 m) | ~6.5 m | cottage: one storey of timber-framed plaster on a stone plinth, a thick oversized thatch roof, a stone chimney | a woodpile by the wall, a bench, a barrel | - | stone, plaster, timber, thatch, iron, team (shutters, door) | 2,500 |
| house-b | 3x3 tiles (6 x 6 m) | ~8 m | town house: stone ground storey, jettied timber upper storey, steep tile roof with the ridge across, a dormer and a side chimney | a team awning over the door, crates, a lantern bracket | - | stone, plaster, timber, roof-tile, iron, team | 2,500 |
| farm | 3x3 tiles (6 x 6 m) | ~2.4 m (scarecrow) | a field plot: earth bed with ridged crop rows (wheat and cabbages), a low post-and-rail fence with a gate gap, a scarecrow | the scarecrow in a team tunic, a hay stack, sacks of grain | - | dirt, thatch, foliage, timber, team, cloth | 2,500 |
| mill | 3x3 tiles (6 x 6 m) | ~12 m (sail tip) | windmill: round stone foot, tapered timber-framed plaster tower, a thatch cap, four big lattice sails in team cloth | grain sacks at the door, a cart-wheel, a stone step | `mill-sails` (pivot at the hub, turns about z) | stone, plaster, timber, thatch, team, cloth | 6,000 |
| lumber-camp | 3x3 tiles (6 x 6 m) | ~4 m | open timber shed (four posts, plank roof with a team ridge cloth), log stacks | a log pile, a saw horse with a log and a saw, a chopping stump with an axe, a plank stack | - | timber, timber-light, bark, stone, iron, team | 6,000 |
| mining-camp | 3x3 tiles (6 x 6 m) | ~4.5 m | timbered shed over a timbered mouth in a rock mound, rails running out to an ore cart, ore heap | the ore cart on rails, a heap of ore with gold glints, pickaxe, a lantern post | - | timber, stone, stone-dark, iron, gold, team | 6,000 |
| market | 4x4 tiles (8 x 8 m) | ~4 m | paved square with three stalls under striped awnings (team and cloth), a central pole with a pennant | crates of produce, sacks, barrels | - | stone, timber, timber-light, cloth, team, foliage | 6,000 |
| storehouse | 3x3 tiles (6 x 6 m) | ~6 m | granary: plank building raised on mushroom stone piers (staddle stones), thatch roof, steps to the door | sacks at the door, a hand cart | - | stone, timber, timber-light, thatch, cloth, team | 6,000 |
| well | 1x1 tile (2 x 2 m) | ~3.5 m | round stone well head, two posts, a little tile roof, a windlass | the bucket on its rope, a pennant on the ridge | - | stone, timber, roof-tile, rope, water, team | 1,200 |

## Results

Final sheet: `tmp/rts-set/economy/sheets/final.png` (GPU host, `sheet/render.mjs`, stats in `final.json`). GLBs in
`tmp/rts-set/economy/<asset>.glb`. Every asset: 6 library materials, one static object (one draw per material), its
origin on the ground at the footprint centre; `selftest` on every GLB: 0 failures.

| asset | triangles | draws | materials | budget | moving parts |
| --- | --- | --- | --- | --- | --- |
| town-hall | 6,574 | 6 | stone, plaster, timber, iron, team, roof-tile | 10,000 yes | - |
| house-a | 2,432 | 6 | stone, plaster, timber, team, iron, thatch | 2,500 yes | - |
| house-b | 2,444 | 6 | stone, plaster, timber, iron, team, roof-tile | 2,500 yes | - |
| farm | 2,416 | 6 | dirt, thatch, foliage, timber, team, cloth | 2,500 yes | - |
| mill | 2,636 (808 sails) | 8 | timber, team, stone, plaster, thatch, cloth | 6,000 yes | `mill-sails`, pivot at the hub (0, 8.55, 2.29), turns about z |
| lumber-camp | 2,760 | 6 | dirt, timber, timber-light, team, bark, iron | 6,000 yes | - |
| mining-camp | 2,208 | 6 | stone-dark, stone, iron, timber, team, gold | 6,000 yes | - |
| market | 5,364 | 6 | stone, timber, timber-light, team, cloth, foliage | 6,000 yes | - |
| storehouse | 2,962 | 6 | stone, timber, timber-light, team, thatch, cloth | 6,000 yes | - |
| well | 1,428 | 6 | stone, water, timber, rope, roof-tile, team | over the 1,200 set above; under the 2,500 of a small building | - |

### Deviations from the spec

- mill: footprint 4x4 tiles (8 m), not 3x3: the sails span 7 m. No cart-wheel; a hand cart of sacks instead.
- house-a: no bench (budget). house-b: no dormer (budget); the gable faces the street instead.
- lumber-camp: dirt yard instead of stone (no stone used). market: four stalls, not three; two banners on the pole.
- mining-camp: the shed is beside the mouth (a lean-to over it hid the mouth from the RTS camera).

### Rounds (sheets in `tmp/rts-set/economy/sheets/`)

- house-a. r1: roof plain, the top plates and gable collar poked through the thatch (dots and a line on the slope),
  3,484 tris. r2: roof raised 0.2 m off the plates, collar shortened, thatch in three wedge courses (`roofCourses`) so
  it reads in tiers, team pennant on the gable, flush trims unbevelled. r3: under budget (window and door details
  unbevelled, woodpile one-sided), ridge roll and woodpile pulled inside the 6 m footprint.
- town-hall. r1: good massing; banner hid the tower's upper slit, the hall overhung the 10 m footprint (5.48 m).
  r2: hall shortened, tower moved in, team ridge cloth on the main roof, tower roof in three tiers, quoins on the
  tower. r3: quoins were invisible (same stone colour, 1,000 tris), replaced with corbels under the belfry cornice; the
  tower slit moved off the banner.
- house-b. r1: 2,840 tris. r2: side joist ends and a crate frame removed; lintels unbevelled across the kit.
- farm. r1: wheat rows as four long blocks read as hay bales, 3,592 tris. r2: six sheaf-shaped clumps per row with a
  notched crown, the gate leaf folded against the fence (it crossed a wheat row), sacks inside the fence, posts and
  wheat unbevelled, cabbages lighter: 2,416.
- mill. r1: a sack sank below the ground, the door floated off the tapered wall. Fixed in r1b with a stone doorway
  block and a thatch hood. r2: wider team sail cloth, a hand cart of sacks.
- lumber-camp. r1: the log rack ran out of the footprint at the back; shed moved 0.15 m forward, rack turned along x.
  r2 (final sheet): no further change needed by eye.
- mining-camp. r1: read as a shed with a cart: the lean-to hid the mouth, the mound was small and smooth, out of the
  footprint. r2: rewritten: the mound across the back (rocks cut at the ground with `bisect`), a heavy portal with a
  gable hood and banner, the shed moved to the left. r3: rocks as faceted icosahedra, more stone-dark.
- market. r1: a big empty slab in front. r2: a fourth stall facing in from the left, props moved round it.
- storehouse. r1: a hoist beam read as a stick on the roof, steps ran out of the footprint. r2: hoist removed, the
  building moved back 0.2 m, steps shortened.
- well. r1: rope and bucket handle 3.5 and 3 cm thick. r2: 4.5 cm.

### Honest weaknesses

- All: stone and plaster render very close to white on the sheet, so stone walls, quoins and plaster panels separate
  only by shading; the refs read stone as mid grey. No texture or trim pass yet.
- town-hall: the tower face between the slit and the banner is still plain; the porch is dark and the doors barely read
  from the RTS camera; the notice board is too small to read.
- house-a: from the RTS camera the roof is over half the view and the front wall is mostly hidden under the eave.
- farm: wheat still reads more like hedges of straw than standing grain; the cabbages are simple lathes.
- mill: the sail cloth is flat slabs (no billow); the sacks are small light lumps that read as pebbles from far.
- market: the paving is one flat light slab; produce is generic lumps (no red or orange: the palette has none besides team).
- mining-camp: the ore cart is mostly black iron and the rocks are coarse 20-face lumps.
- storehouse: the planks read through battens only; the hand cart is crude.
- well: over the budget I set (1,428 vs 1,200); the roof is large for the well head.
