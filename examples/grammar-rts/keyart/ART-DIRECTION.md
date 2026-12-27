# Gablecrown: art direction (the key art's decisions)

The key art is a set of finished-looking stills of the game, drawn in real time by the game's own renderer and views,
from the game's own camera (RtsCamera: a point, a distance, a turn, a pitch). Nothing simulates while a shot stands:
the view is held still (`Game.still`), so the renderer can accumulate frames. These notes are the game's acceptance
targets: the game is made to match them.

- Page: examples/grammar-rts/keyart/ (`?shot=close|town|battle|river|dusk|wide`, `?look=game` for the game's own
  renderer settings, `?clean=1` without the buttons, `?frames=N`). Buttons: the shots, the look, Export PNG. Drag
  turns, shift- or right-drag pans, the wheel zooms.
- Render: `node examples/grammar-rts/tools/keyart.mjs <out>` on the Mac's GPU browser (env `SHOTS`, `LOOK=keyart|game|both`,
  `W`, `H`, `FRAMES`): a PNG a shot and a contact sheet.
- The world (keyart/shots.ts): seed 7, a 128-tile river vale, two computer players (hard) with 1500 more of each
  resource, grown for 11 minutes of play (both towns in the Kiln Age), then stopped and authored: the raiders' town put in
  the Guild Age, a stone wall with a gate on the side the raiders come from, a host at it (a ram at the burning gate,
  hewers and pikes packed along the wall, bows behind, riders on the flank, two stonecasters), defenders behind the
  gate, arrows in flight, Folk set to work at the houses, fishers on the river bank.

## The shots

| Shot | Camera (distance, pitch) | Time of day | What it shows |
|---|---|---|---|
| 1 Town, close | 18 m, 0.44 rad (25°), the sun from the side-front | 0.70 (afternoon, sun at 27°) | the cottage with the most room round it, its Folk at work; depth of field on the house |
| 2 Town, mid zoom | 58 m (the game's default distance), 0.52 rad (30°) | 0.70 | the hall, houses, fields, the market, the wall behind |
| 3 Battle at the wall | 24 m, 0.50 rad, from outside the wall at 35° to it | 0.66 | the host at the gate and along the wall |
| 4 The river | 46 m, 0.44 rad, from across the river towards the town | 0.12 (morning) | the river, fishers, deer, the town beyond |
| 5 Dusk | 40 m, 0.50 rad, against the low sun | 0.775 | windows lit, chimney smoke, long shadows |
| 6 The settlement | 130 m, 0.62 rad | 0.70 | the town, its fields and wall, the river, the land and woods beyond the map |

The camera's turn in a shot follows the sun (shots.ts `sunYaw`): the light from the side and in front (40-45° off the
view) shows the buildings' form; straight behind the camera it is flat, against it the walls go black.

## Decisions

### Camera
- **Lower pitch.** The game looks down at 0.55 rad (32°) at 16 m to 1.14 rad (65°) at 150 m: 42° at the default 58 m,
  which reads as a board seen from above. The key art uses 25-30° up close and at mid zoom, 36° at 130 m.
  Proposed game curve: `pitchNear 0.42`, `pitchFar 0.95`, `pitchCurve 1.3` (0.54 rad at 58 m, 0.85 at 130 m). A low
  view shows the horizon, so it needs the land beyond the map (done, below) and the haze.

### Scale
- **People at life size**: figures 1.73 m (`FIG` 1.0; was 1.13). Doors, eaves and fences set the scale; at 1.13 and the
  old upscale (×1.35 from 60 m) a Folk at mid zoom stood 2.6 m against a 3 m eave.
- **Readability by distance**: life size to 24 m, growing to ×1.25 at 80 m (units.ts `_upscale`; was ×1 at 16 m to
  ×1.35 at 60 m). At 58 m a figure is ~2 m and ~35 px tall at 1080p.
- Siege engines at life size (pass 11, unchanged).

### Palette
- **The owner's colour is a dyed cloth**, not the interface's colour: `dyedCloth` (view/buildings.ts) takes the team
  colour's saturation ×0.62 and lightness ×0.82, then 12 % toward `#6b5a44`. Banners, shutters and doors of the
  owner's colour, and the figures' coats and tabards, use it; the HUD and minimap keep the bright colours.
- **Clay tiles toned down**: the palette's `Tile` (Poly Haven clay_roof_tiles_02) tint `#c8a090` (was `#e8b8a0`),
  weather `fade 0.4` (new: washed toward grey by sun and rain, generators weather.ts), `vary 0.6`, `edges 0.4`.
  The photo's own orange is strong: a less saturated tile set would do better (catalog: ambientCG RoofingTiles*, not
  yet copied to a/).
- **Grass graded** (terrain): saturation 0.74, tint (0.96, 0.93, 0.80) linear: less lime, a little olive.
  The key art sets it (`look.grass`); the game's default is still 1 and white (to adopt).

### Light (game.ts `Lighting`; the key art's values over the game's)
| | Day (0.66-0.70) | Morning (0.12) | Dusk (0.775) |
|---|---|---|---|
| sun | ×0.9 of the ramp (game ×0.72) | same | same |
| sky (hemisphere) | ×0.75 (game ×0.62) | same | ×1.05 |
| environment | 0.30 (game 0.32) | same | 0.36 |
| haze density at 16 m | 0.0062 (game 0.0042) | same | same |
| exposure | 1.05 | 1.05 | 1.2 (+ the night's 0.46 × night) |
Colours stay the waterfront's ramps (day `#ffe4bf`, golden `#ff9948`). The sun's elevation sets the mood: 25-35° for
day shots (long shadows, warm), not the midday 50-60°.

### Terrain and water
- **Land beyond the map** (terrain.ts `skirt`, in the game too): rings of ground from the map's edge out to 560 m,
  the edge's height easing into low rolling country and far hills; a river leaving the map runs on out. Before, the map
  ended in a flat sea that a low view showed.
- **Woods beyond the map** (`woodsBeyond` → nature.ts `addBeyond`, in the game too): 1400 tries, high quality on a
  computer only, kept where a slow noise makes woodland, out to 320 m; oaks and pines in 512 m chunks, no shadows cast
  (276-340 draw calls in the game; ~+2.5 M triangles: tree cards for the far woods are the fix).
- **Banks**: narrower and darker (sand weight 1.3 / 0.35 within 1.6 / 3 tiles of water, was 2.5 / 0.9; colour
  `#a99b7c`, was `#cdb88f`): a muddy margin, not a beach.
- **Water**: shallow (0.15, 0.20, 0.15), deep (0.026, 0.06, 0.066) (was a turquoise pool), environment ×2 (was ×3);
  fish shoals as faint rings, not discs.

### Vegetation
- Trees: the treegen European species, town groves kept. Woods beyond the map as above.
- Short of the bar: the card tufts are sprinkled evenly over every lawn (confetti), the card bushes read as lettuce;
  the meadow's tall grass and flowers need clumping and a darker, varied base (next).

### Post-processing
- **Key art**: 64 frames accumulated (ProgressivePlugin with SSAA jitter: soft shadows, clean occlusion), SSAO
  intensity 0.45, radius 1.4 m, 11 samples; bloom 0.10 above 1.6 (dusk 0.30 above 1.0); depth of field on the close
  shot only (focus on the camera's target, depth range 2.4, near/far blur 0.12/0.18); ACES, saturation 0.95,
  contrast 1.04.
- **Left out**: SSGI (webgi-plugins) darkened every shadow to near black in this scene (tmp/keyart: h0 against h1);
  contact shadows and the vignette darkened the frame for little gain at these distances.
- **Game-affordable** (to measure on the game itself, tools/visual.mjs): accumulation needs a still frame, so not in
  play (TemporalAAPlugin is the in-game way to the same clean edges and occlusion: not measured yet); the light,
  palette, grade, haze and the land beyond cost nothing per frame but the woods' triangles and draws (measured below
  in DESIGN.md); stronger SSAO showed speckle flicker without accumulation (pass 9), so the game keeps its SSAO.

## For Palash to decide
- **Flags on every house and every wall pier/post.** They read as a toy (a 5 m pole and a 1.3 × 0.8 m flag in every
  yard; a banner on each pier). The key art suggests the owner's colour on shutters, doors and people (already dyed),
  banners on gates, towers and the hall only. The grammar tests hold "a banner of the owner's colour at every age"
  (grammars-civic, grammars-works), so they stay until you decide.
- **The woods' triangles** (~+2.5 M over the budget) until tree cards exist; or fewer.
- **The lower pitch curve** for the game's camera (a gameplay change: more of the horizon, less of the map at once).

## Short of the bar (next, in order)
1. Ground: the lawns are still one even green with evenly sprinkled tufts; needs macro patches (dry, lush, worn),
   paths between doors and lanes, and the meadow's tall grass in clumps at the edges of lots.
2. Fields: the furrows read as dark planks; crops (wheat, ripe and green) as dense cards or a crop texture.
3. Stone walls: blocks too large and even (each merlon one big block); smaller coursed stone, a darker mortar.
4. Figures: clean low-poly at 18-24 m; cloth folds or a normal map, less flat shading; shields of plain colour.
5. Roof tiles: a less saturated tile texture; moss and lichen toward the eaves.
6. Houses: Hearth thatch cottages are the prettiest asset; the Kiln town is all tiles.
7. A pier, a mill or a bridge for the river shot (Codex's model-grammars pier kit: not used yet).
8. The game: adopt the light table, the grass grade and the pitch curve; then judge the game's own frames (TAA).
