# rts-set: art direction (2026-12-18)

Assets for a medieval real-time strategy or battle-simulator game: faction buildings, fortifications, units and
their gear, siege engines and ships, nature, resources, camp props and markers. One original faction, a temperate
high-medieval kingdom (timber-framed plaster, grey stone, thatch and tile, iron, wool and linen). No game's names,
characters, emblems or look are copied; reference packs are for quality and budgets only.

## The bar

Look at the reference sheet (KayKit Medieval Hexagon Pack, CC0) before you build: https://files.threepipe.org/p/asset-factory/rts-set/v1/sheets/refs-kaykit.png It shows what "finished" means here:

- **Silhouette first.** Every asset must be recognisable from the RTS camera (first column of the sheet) as a black
  shape: a barracks is not a house with a flag. Exaggerate the one feature that says what it is (the archery range's
  targets, the mill's sails, the mine's timbered mouth and ore carts, the smithy's chimney and anvil).
- **Chunky and stylised, not realistic.** Thick walls, oversized roofs (overhangs 0.4-0.8 m), doors and windows a
  bit large, beams 0.2-0.3 m, visible bevels (`bevel` on silhouette edges, 2-6 cm, 1-2 segments, then
  `shade {mode: "byAngle"}`). No paper-thin parts: nothing under 4 cm thick.
- **A plinth and a footprint.** Buildings sit on a stone or timber plinth slightly wider than the walls, so they read
  as placed, and stay inside their footprint (RTS grid: tiles of 2 m; house 3x3 tiles, barracks 4x4, castle 6x6).
- **Story props.** Two to five small props that tell what happens there (logs and a saw horse at the lumber camp,
  sacks at the mill, targets at the archery range, weapon rack at the barracks). Props are part of the asset.
- **Team colour.** Every building and unit carries the `team` material on a meaningful area (roof ridge cloth,
  banners, shields, tabards, sails) so a player's colour reads from far. Not everything: 10-25 % of the view.
- **Clean colour fields.** Use only the palette below (`lib.mjs` `paint`), at most 6 materials an asset. No noise,
  no texture (the catalog ships these untextured; a later pass may add trims).

## Palette (library material names; `lib.mjs` PALETTE has the values)

stone, stone-dark, plaster, timber, timber-light, thatch, roof-tile, iron, steel, gold, leather, cloth, rope,
foliage, foliage-dark, bark, grass, dirt, water, fire, skin, team, team-dark.

## Budgets (triangles at LOD0, one asset)

| kind | budget |
| --- | --- |
| house, small building | 2,500 |
| building (barracks, market, mill, ...) | 6,000 |
| town hall, castle | 10,000 |
| wall segment, gate | 800, 3,000 |
| tower | 3,000 |
| unit (body and gear) | 2,500 |
| weapon, shield | 300 |
| horse, large animal | 2,500 |
| siege engine | 5,000 |
| ship | 6,000 |
| tree | 1,500 |
| rock, bush | 400 |
| resource node | 2,000 |
| prop, marker | 600 |

Draw calls: an asset is delivered as one object (its static parts joined, one draw per material), plus one object per
moving part (a mill's sails, a gate's leaves, a catapult's arm, a cart's wheels, a unit's limbs), each with its pivot
at the joint.

## Conventions

- Metres, +Y up, origin on the ground at the centre of the footprint, front (door, face, muzzle) towards +Z.
- Units: 1.8 m tall people; doors 2.4 m; horses 1.6 m at the withers.
- Names: `<asset>` for the static object, `<asset>-<part>` for moving parts. Library materials by palette name only.
- Build with the modelling command API through `run.sh` (one CLI session per asset). Parts first (`part {list: true}`:
  standard parts and the kits), primitives, lathe and sweep next; booleans for openings.
- A finished asset has: a build script, its GLB, a row on your set's sheet, and numbers within budget.
