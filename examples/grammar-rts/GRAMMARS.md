# Gablecrown's building grammars: the contract between the game and generators/grammars/rts-*.cga

Every building of the game is a grammar module of `generators/grammars` (`rts-<name>.cga` and its registry
`rts-<name>.json`, built by `npm run build:generators` to `generators/dist/model-grammar-rts-<name>.js`). The game
loads each through RuntimeGeneratorPlugin and rebuilds it (`generators.regenerate(object, {params})`) whenever a
parameter below changes. They follow house.cga's structure and the registry conventions of generators/README.md
(header directives, `// @param` for every attr and for `width`/`depth`, styles as presets, Pick for family choices).

## Parameters every rts grammar has (exact names and ranges)

```
// @param Age 0..3 step 1 "Age (hearth, kiln, guild, crown)"
// @param Level 0..2 step 1 "Level (upgrades)"
// @param Wear 0..1 step 0.05 "Wear and damage"
// @param Wealth 0..1 step 0.05 "Wealth"
// @param Culture 0..2 step 1 "Culture (lowland, northern, southern)"
// @param Stone 0..1 step 0.05 "Local stone"
// @param Grass 0..2 step 0.1 "Grass tufts (per m²)"
attr Age = 0
attr Level = 0
attr Wear = 0.2
attr Wealth = 0.4
attr Culture = 0
attr Stone = 0.3
attr Grass = 0.5
style Lowland { Culture = 0 }
style Northern { Culture = 1 }
style Southern { Culture = 2 }
```

- **Age** — the owner's age. The showpiece: each age must change the building's *silhouette* and materials so it
  reads from the game camera (40–70 m away, 45–55° down). 0 Hearth: timber, wattle, thatch, turf, low single storeys,
  palisades. 1 Kiln: stone plinths and ground floors, clay tile roofs, brick, sturdier and a little taller. 2 Guild:
  two storeys, glazed windows, chimneys, dormers, more banners, ornament, paving. 3 Crown: cut stone, slate (and
  copper), turrets and towers, gilded finials, flags; the grandest.
- **Level** — the building's own upgrades (0–2): annexes, an extra storey, more yard features, bigger works.
- **Wear** — 0 new, 0.2–0.3 lived-in, 0.5 battered (missing roof cover patches, soot, broken boards, a rubble pile),
  0.8+ badly damaged (holes, collapsed parts, scorch). The game raises it with damage and lowers it with repairs.
- **Wealth** — richer materials and more ornament and yard life.
- **Culture** — 0 lowland (timber frame and plaster, reed thatch → clay tile), 1 northern (logs, rough stone, turf,
  shingles, steep gables), 2 southern (stone and warm ochre plaster, hipped tile roofs), as house.cga.
- **Stone** — how much stone is around (0–1): stone walls and footings are likelier where it is high.
- **Grass** — tufts per m² of yard (the game keeps it low: they cost instances).
- Building-specific: rts-farm `Growth` 0..1 (0 freshly tilled earth, 0.5 green rows, 1 ripe tall crop with a hay
  rick); rts-wall `N`, `E`, `S`, `W` 0..1 step 1 (a wall arm towards each linked neighbour: −Z is N, +X E, +Z S, −X W;
  none linked: a lone post or pillar).

## Lots (fixed per type: equal lots share their piece meshes)

| Grammar | Building | Lot (m) | | Grammar | Building | Lot (m) |
| --- | --- | --- | --- | --- | --- | --- |
| rts-hall | Hearthhall (town centre) | 16 × 16 | | rts-barracks | Muster Yard | 14 × 14 |
| rts-house | Homestead | 10 × 10 | | rts-range | Fletchery | 14 × 14 |
| rts-farm | Field | 12 × 12 | | rts-stable | Paddock | 14 × 14 |
| rts-granary | Granary | 10 × 10 | | rts-workshop | Siegeworks | 14 × 14 |
| rts-lumber | Sawpit | 10 × 10 | | rts-smithy | Forge | 10 × 10 |
| rts-quarry | Quarry Lodge | 10 × 10 | | rts-tower | Watchtower | 6 × 6 |
| rts-market | Market | 14 × 14 | | rts-wall | Wall segment | 2 × 2 |
| rts-monument | Lantern Spire | 18 × 18 | | rts-gate | Gate (passage along Z) | 6 × 2 |

`// @lot` is this size; the `width`/`depth` slider ranges include it (about 0.75× to 2×) and derive everywhere.

## What the game relies on

- **Front** — the lot's −Z side (the door, the path, the gate face −Z, as house.cga's).
- **Ground** — the whole lot covered by its yard (slabs a few cm high: grass, earth, cobbles); nothing outside the lot
  except roof overhangs (≤ 0.5 m).
- **`Banner`** — a plain registry material (`{"color": "#b8322a", "roughness": 0.85}`) on flags, pennants, awnings and
  painted trims: the game gives each player's copies its colour. Every building shows at least one banner visible from
  above (≥ 1 × 0.6 m) from Age 0, more with the ages.
- **`Glass`** — the plain material of window panes, named exactly so: the game lights it at night.
- **`SmokeCap`** — the mesh id (a `bevel` piece) on a chimney's top or a smoke hole where smoke rises.
- **Budget** (measured in Node with grammarModule, at the default lot, any age): a building ≤ 100k triangles and ≤ 90
  meshes (InstancedMeshes) — the hall (≤ 100 meshes) and the spire ≤ 180k, the tower ≤ 50k, a wall segment ≤ 12k — and a warm build
  ≤ 60 ms. Prefer big readable forms to tiny detail the camera never sees.
- Existing generated pieces only (bevel, planks, stones, tiles, thatch, frame, post, logs, tuft) with their parameters;
  catalog materials on files.threepipe.org only (house.json's set, plus e.g. `poly-haven/clay_roof_tiles_02`,
  `sharetextures/dark-olive-slate`, `sharetextures/brick-wall-5`, `cgbookcase/cobblestone-01`,
  `cgbookcase/cobblestone-wall-01`, `cgbookcase/brushed-gold-01`, `cgbookcase/brushed-iron-01`, `physically-based/copper`;
  `scale` from the catalog row's `metadata.dimensions`).

## Checking a grammar

- `npm run build:generators`, then the preview page (dev server on port 5179):
  `examples/grammar-rts/preview/?g=rts-hall&vary=Age&values=0,1,2,3` (any other query parameter is a module
  parameter: `&Wear=0.8&Level=2&seed=4`). Headless, software GL (slow; shapes, not looks):
  `node examples/grammar-rts/tools/shot.mjs 'examples/grammar-rts/preview/?g=rts-hall' /tmp/hall.png`.
- Tests: tests/unit/grammar-rts/grammars-*.test.ts (every slider's range derives on three seeds; Age, Level and Wear
  change the model; the budget).
