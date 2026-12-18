# rts-set / world: nature, resources, camp props and markers

One build script per asset (`<asset>.mjs`); `kit.mjs` holds the shared organic helpers (seeded noise blobs, tapering
swept tubes, bevelled boxes). Seeded variants come out of one script each: the script builds every variant and
exports one GLB per variant (`tree-oak-a.glb`, `-b`, `-c`, ...). Build: `bash demos/rts-set/run.sh world <asset>`.

## Spec (written before building)

Tiles are 2 m. Heights in metres; people are 1.8 m. Budgets are ART.md LOD0 triangles.

| asset | footprint | height | silhouette parts | story props | moving parts | budget |
| --- | --- | --- | --- | --- | --- | --- |
| tree-oak a/b/c | trunk in 1 tile, crown 5-7 m across | 7-9 m | flared trunk with roots, 2-3 thick limbs, a broad lumpy crown of 5-7 blobs in two greens | roots | - | 1,500 |
| tree-pine a/b/c | 1 tile, skirt 3.5-4.5 m across | 9-12 m | short flared trunk, 5-6 jagged drooping tiers narrowing to a spike | roots | - | 1,500 |
| tree-dead | 1 tile | 6-7 m | leaning twisted trunk, broken top with light heartwood, 4 forked bare limbs | fallen branch | - | 1,500 |
| gold-deposit | 2x2 tiles | 2.3 m | 4 faceted grey crags, gold veins across them, gold crystal clusters | nuggets on the ground, pickaxe, ore basket | - | 2,000 |
| stone-deposit | 2x2 tiles | 2.2 m | 3 big rounded boulders, one split with a flat quarried face | stacked cut blocks, loose blocks, wedges, mallet | - | 2,000 |
| berry-bush | 1 tile | 1.3 m | round 3-4 blob bush | red berry clusters on the surface, woven basket of berries | - | 2,000 |
| wood-pile | 2x1 tiles | 1.3 m | a pyramid of logs with light end grain held by stakes | chopping block with axe, split billets | - | 2,000 |
| rock a/b/c | under 1 tile | 0.6-1.4 m | a faceted boulder / a pair / a low slab cluster | - | - | 400 |
| bush a/b | under 1 tile | 0.8-1.2 m | 3-5 lumpy blobs | - | - | 400 |
| tent | 1.5x1 tiles | 2.1 m | A-frame canvas prism, poles above the ridge, door flaps folded back | guy ropes and stakes, bedroll | - | 600 |
| campfire | 1 tile | 1.3 m | ring of stones, log teepee, tall flames | spit on forked sticks with a pot | campfire-flames (flicker) | 600 |
| banner-pole | 1 tile | 4.2 m | tall pole, crossbar, long swallow-tailed team banner | stone cairn at the base | banner-pole-banner (pivot at the crossbar) | 600 |
| fence | 2 m x 0.3 m | 1.2 m | 2 posts, 2 split rails | rope lashings | - | 600 |
| hay-bale | 1 tile | 1.1 m | 3 bales stacked 2+1 | rope bands, pitchfork | - | 600 |
| barrels-and-crates | 1 tile | 1.4 m | 2 barrels, 3 crates (one stacked), a sack | - | - | 600 |
| rally-flag | 1 tile | 3 m | pole in an earth mound, big triangular team flag | gold finial | rally-flag-flag (pivot at the pole) | 600 |
| build-site | 3x3 tiles | 3 m | dirt pad, stakes and rope outlining the foundation, scaffold corner | foundation stones, plank pile | - | 600 |
| tile-grass, tile-path | 1 tile (2x2 m) | 0.2 m | bevelled slab: grass top, dirt sides; path variant with a dirt track | - | - | 600 |

## Rounds

Sheets (GPU host, `sheet/render.mjs`, cell 360) are in `tmp/rts-set/world/`: `oak1.png` ... `world-sheet.png`.

- **Trees.** Round 1 (`oak1`): crowns read but trunks were thin lollipop sticks, roots spiky. Round 2 (`oak2`): trunk
  0.36 -> 0.5 m radius, four thick buttress roots, limbs forking at 2.6-3.4 m, wider flatter core. Round 3 (`trees3`):
  the cap blob sat on the core like a beret, so it moved off-centre, lower, plus a second cap; variants spread apart
  (b narrow and leaning, c broad). Pines in round 1 were stacked plates on a visible pole, 4 m wide at 10.5 m tall;
  round 2 (`trees4`) spaces tiers linearly with each 2.5-2.9 spacings tall so they overlap, the last tier is the tip,
  skirts 2.5-2.9 m. Dead tree (`nature1`, `nature2`): less trunk wobble, thicker limbs and twigs.
- **Rocks and bushes.** Round 1 (`nature1`): level-1 icospheres looked like dice. Round 2 (`nature2`): level-2 noise
  blobs chiselled by 5-7 random bisect planes (flat split faces), shaded at 28 degrees so the cuts stay crisp; rock-c
  came in at 486 triangles, so only rocks over 0.5 m get level 2 and 6 cuts (now 340).
- **Resource nodes.** Round 1 (`res1`): gold crystals were thin thorns at 5 % of the view, the mallet floated. Round 2
  (`res2`): fat five-sided crystals, gold veins (thin tilted lenses through the crags so a band shows where each exits),
  bigger nuggets; berries were only on one side, so clusters are now placed only where no other blob covers them;
  billets lie flat. Round 3 (`world-sheet`): the big gold crag went stone-dark so the gold reads against it; the vein
  lenses were shrunk to stop them sticking out as fins.
- **Camp props and markers.** Round 1 (`camp1`): pot hid the flames (spit raised 0.3 m, flames shortened), banner-pole
  had 7 materials (lashing became team-dark). Round 2 (`camp2`): barrels-and-crates was 876 triangles (barrel profile 5
  points, hoops 3-point rings, crate frames on 5 faces, one plain crate: 584), the sack was a white d20 (level 2 now),
  path pebbles fell outside the tile. Tent canvas got a slight sag in its section.

## Results

| asset | triangles | draws | materials | budget | met? | moving parts |
| --- | --- | --- | --- | --- | --- | --- |
| tree-oak a / b / c | 1060 / 980 / 1140 | 3 | 3 | 1,500 | yes | - |
| tree-pine a / b / c | 708 / 628 / 788 | 3 | 3 | 1,500 | yes | - |
| tree-dead | 572 | 2 | 2 | 1,500 | yes | - |
| gold-deposit | 1674 | 6 | 6 | 2,000 | yes | - |
| stone-deposit | 952 | 5 | 5 | 2,000 | yes | - |
| berry-bush | 1400 | 4 | 4 | 2,000 | yes | - |
| wood-pile | 1048 | 4 | 4 | 2,000 | yes | - |
| rock a / b / c | 208 / 342 / 340 | 2 | 2 | 400 | yes | - |
| bush a / b | 280 / 320 | 2 | 2 | 400 | yes | - |
| tent | 320 | 5 | 5 | 600 | yes | - |
| campfire | 580 | 6 | 6 | 600 | yes | campfire-flames (pivot 0,0,0) |
| banner-pole | 384 | 7 (5 + 2) | 6 | 600 | yes | banner-pole-banner (pivot 0, 3.75, 0.12) |
| fence | 216 | 3 | 3 | 600 | yes | - |
| hay-bale | 584 | 4 | 4 | 600 | yes | - |
| barrels-and-crates | 584 | 5 | 5 | 600 | yes | - |
| rally-flag | 376 | 6 (4 + 2) | 6 | 600 | yes | rally-flag-flag (pivot 0, 2.95, 0) |
| build-site | 504 | 5 | 5 | 600 | yes | - |
| tile-grass / tile-path | 88 / 300 | 2 / 3 | 2 / 3 | 600 | yes | - |

Weaknesses (honest): oak crowns are smooth blob clusters with a visible ledge where the core's flattened underside
meets the caps; oaks a/b/c differ mostly in size, not character. Pine trunks show between tiers in the close view. The
stone palette colour renders near-white under the sheet light, so the rocks and stone-deposit boulders are low in
contrast. Build-site stones, crates and the tent are unbevelled (the 600 budget), so they read sharper than the rest.
The tent's door faces +z and is mostly hidden by the rolled flaps from the sheet's camera. Berries use roof-tile, the
only red in the palette, so they read orange-brown rather than red. The flames are an opaque emissive mesh, not a
fire effect.
