# Gablecrown — design

## Status

## State and next steps (2026-12-27, for whoever continues)

**Branch and worktree**: feat/grammar-rts in /Users/palash/Projects/threepipe/.claude/worktrees/grammar-rts (not
pushed). feat/grammar-world (worktree grammar-world) holds examples/grammar-draw and the grammar engine; it is merged
into feat/grammar-rts (last merge 6785886b2); grammar engine changes made on feat/grammar-rts since then are on
feat/grammar-rts only: pieces-roof.ts thatch `binding`, model-grammar.ts material fallback, and pass 10's post
stages (generators/src/stages, asset.ts `post`, model-grammar.ts `grammarStages`, build-grammars.mjs), images of the
catalog as materials (asset.ts `isImageUrl`, `bump`, `roughness`; model-grammar.ts `loadMaterial`), the cottage's
rules and registry, and their tests (tests/unit/grammar/grammar-stages.test.ts, grammar-modules, grammar-pieces-gen).

**How to check** (npm scripts only; static server: `npm run test:e2e:serve -- -p 9231`, kill its node process after):
- `npm run build:generators`, `npm run build-examples`, `npm run lint`, tools/controls.mjs (mouse and trackpad),
  `npm run test:unit -- tests/unit/grammar-rts tests/unit/grammar tests/unit/grammar-draw` (836 pass),
  `TEST_PORT=9241 npm run test:e2e -- --grep "grammar-rts"` (5 tests; software GL is slow: --workers 2).
- examples/grammar-rts/tools: `tutorial.mjs`, `smoke.mjs` (desktop, BASE=http://127.0.0.1:9231/),
  `mobile.mjs webkit|chromium` (49 phone checks), `save-out.mjs webkit|chromium` (sandboxed save paths),
  `cloud-saves.mjs` (live teenyapp service), `visual.mjs [out]` (GPU: the Mac browser at ~/.aibox/host/browser.url,
  client /tmp/pw/node_modules/playwright 1.64; the game reached as http://9231.threepipe.aibox.localhost/; env
  FRAMES, MINUTES, BURSTS; writes results.json, shots, a contact sheet), `clips.mjs` (GPU mp4s). One GPU client at a
  time; keep `FRAMES` ≤ 24 (big read-backs closed the browser once).
- The side-by-side with the cottage editor: /tmp/compare.cjs <out> (a copy is /tmp/gcs/compare.cjs), then
  `ffmpeg -i <out>/cottage-editor.jpg -i <out>/game-house-0.jpg -filter_complex "[0]scale=-1:600[a];[1]scale=-1:600[b];[a][b]hstack=2" <out>/side-by-side.jpg`.
  A grammar on the GPU: the preview page (`examples/grammar-rts/preview/?g=rts-house&vary=Age&values=0,1,2&seed=3`)
  through a Playwright client like /tmp/gcs/gpu-shot.cjs.
- Budgets to keep: still-scene flicker 0 (visual.mjs), 58-60 fps on the M4 Pro, ~270-340 draw calls (now 343-409:
  see pass 10, Palash to decide), ~4.6-4.9 M triangles in a two-minute town; a building ≤ 100k triangles and ≤ 90
  meshes (grammars-civic.test.ts); phones: light trees below high quality, textures capped at 1024, no SSAO default.

**Done** (passes 1-10 above): the game, tutorial, touch scheme, saves (slots, file, code, cloud on teenyapp.com
"gablecrown": claim before 2026-12-27 08:57 UTC via ~/.config/teenyapp/gablecrown.json; backend source in cloud/),
flicker fix, waterfront light and haze, European trees, card bushes, painterly fog edge, water, skinned horse crowd
(view/crowd.ts), Kenney siege engines, bound thatch and deeper reveals; pass 10: the Homestead is the cottage in the
Hearth and Kiln Ages (the study's rules, the details stage, the study's reed and meadow images), side-by-side in
tmp/compare-after (side-by-side.jpg at 16 m, side-by-side-24m.jpg).

**Share (s/) paths the game loads** (Palash moves them all to permanent paths at once when final; keep them until then):
- https://files.threepipe.org/s/cottage-study-1afa442b7/thatch-basecolor.png — the study's reed: the palette's `Reed`,
  `ReedOld` (generators/grammars/palettes/rts.json) and cottage.json's reed;
- https://files.threepipe.org/s/cottage-meadow-01/meadow.png — the study's meadow: the palette's `Grass` (house lawns) and
  cottage.json's lawn.
(Everything else is on a/ catalog paths or in examples/grammar-rts/textures.)

**Licence** (Palash, pass 11): his Meadow work, the cottage study and the rp18 study are MIT; the credits say so.

**The plan now (Palash, end of pass 11)**: the game aims at a fixed target, a key-art scene of 5-6 hero shots
approved first; the game is then made to match it. That target settles unit scale, trees and the rest, so the list
below is on hold except as notes. Done before the change: people, siege engines, ground, yards, the phone drag, MIT
credits, engines at life size, readability (distance upscale, stronger coats, no permanent discs), far figures, the
pennants checked, and the trackpad and controls fix (below). Dropped for the key art to decide (notes): the
readability scale values (1 → 1.35 with distance) and far-figure distance (40 m) may change with the target's unit
scale; tree LODs not started.

**Key art** (pass 12, 2026-12-27; the target the game is made to match): examples/grammar-rts/keyart/ (page),
keyart/shots.ts (the authored world and six shots), keyart/ART-DIRECTION.md (the decisions, the light table, what is
short of the bar), tools/keyart.mjs (GPU render: PNG a shot + contact sheet). Renders: tmp/keyart/final (the six
1920×1080 PNGs, contact.jpg); before: tmp/keyart/r1 (`*-game.png`: the game's look as it was). Game support added:
`Game.still` (hold the view; only a camera move redraws, so frames accumulate), `Game.timeOfDay`, `Game.lighting`
(the light ramps as data, `LIGHTING` = the old values), `RtsCamera.settled`, `TerrainView.grassUniforms`. Changed in
the game itself (the art direction): the land beyond the map (terrain.ts `skirt`, woods there: `woodsBeyond`,
nature.ts `addBeyond`), people at life size (`FIG` 1.0, upscale ×1 to 24 m → ×1.25 at 80 m), the owner's colour as a
dyed cloth (buildings.ts `dyedCloth`: banners, shutters, figures), clay tiles toned down (palette `Tile`, weather `fade`
new in generators weather.ts), banks narrower and muddier, darker water, fish ripples as rings. Not adopted yet (the
key art sets them): the light table, the grass grade, the lower pitch curve. Open for Palash: the flag on every house
and on every wall pier/post (tests grammars-civic/works hold "a banner at every age"; the key art suggests the owner's
colour on shutters, doors and people instead), the woods' cost, SSGI darkening (ART-DIRECTION.md). Before/after:
tmp/keyart/before-after.jpg (left the game as it was, right the key art). GPU (M4 Pro, visual.mjs FRAMES 12, MINUTES 4,
tmp/visual-keyart2): still flicker 0-0.001 %, 60 fps, 276-340 draw calls, 7.41-7.64 M triangles (the woods beyond:
~+2.5 M; 1400 tries, high quality on a computer only, 512 m chunks, no shadows; 2400 tries in 64 m chunks had cost
~890 draw calls: tree cards for the far woods would bring the triangles back to the ~4.6-5.3 M budget). Checks: unit 873
pass (grammar-rts, grammar, grammar-draw), lint clean; e2e not run for this pass.

**Key art round two (handover, 2026-12-27; the coordinator's brief: change the base, not the grade)**. Done: the
flag rule (houses and walls without flags, owner-coloured doors at every age, tests updated, unit 873 pass, lint
clean); the architecture kit reviewed on the GPU (tmp/kit-review: VERDICT.md, lods.jpg, families-ages.jpg; its
house.js loads in the key-art page through RuntimeGeneratorPlugin: 8 meshes, 25.1k triangles at LOD 3). To do, in
order: (1) port the cottage editor's scene into keyart/ (source as data in /tmp/cmsrc and /tmp/dl/meadow: its
continuous meadow lawn with dense grass, garden.js, materials, light and post) and populate the town with it, no game
budget; check each shot side by side against the editor's view at a similar distance (tmp/compare-after/side-by-side.jpg
is the reference); (2) buildings: the kit's house.js at LOD 3 (thatch) for the early homes where it beats rts-house, its
hall and market; not its mill (sails through a cottage gable) or tower (timber over stone); the 16 meadow-houses designs
for variety; tiles from ambientCG RoofingTiles (desaturated scan) copied into keyart assets, listed for a catalog copy;
(3) far woods as tree cards; (4) crop rows (wheat and barley cards by ripeness), coursed stone walls (small varied
stones, mortar, batter, crenellations), figure cloth and kit detail with bossed rimmed shields, a pier (Codex's
pier-kit-001), mill or bridge on the river; (5) the SSGI repro page (a box on a plane, the key art's plugin settings:
config or bug; a bug goes to issues/open/ with screenshots, no core change). Kit bug seen: viewer.dispose() with its
batch in the scene throws in BatchedMesh.dispose (tmp/kit-review/VERDICT.md has the repro steps).

**Key art round two, progress (2026-12-27, waiting on Palash's grade pick)**. Done in keyart/ (each part off with
`?kit=0`, `?wall=0`, `?fields=0`, `?meadow=0`, `?shrubs=0`, `?tiles=0`): dress.ts runs after the world is grown;
meadow.ts ports the cottage editor's garden.js to the valley: clumps of ten blade triangles, a sixth with five-petal
flowers, gathered at seams (walls, lot fences, field edges, lane edges, banks) and sparse on open lawn (425k blades,
30k flowers, 0.16 s), plus its shrubs and trees (GardenPlants); the terrain gets the editor's lawn (terrain.ts
`lawnUniforms`: the meadow image at one 3.2 m scale, tinted; 0 in the game, so the game is unchanged); kit.ts puts the
architecture kit (a/896b6bee2af4e5e1/building.js, generateBatch, LOD 3) in place of every house (era 1500 thatch, shell
6.3-7.4 × 4.8-5.5 m set back in its 10 m lot), the hall and the market (54 game buildings replaced), with the editor's
yard round each home (split-rail fence with a gate gap, a paver path); the wall and gate are the kit's gate family
over the authored 38 m line, plus a crenellated parapet and a battered plinth (geometry carrying the kit's vertex
colour and weather channels; without them the kit's material draws black); fields.ts draws ploughed ridges and
wheat/barley/green/stubble crops as geometry (104k stalks in 15 fields), fenced; restyle.ts swaps the palette's `Tile`
maps for ambientCG RoofingTiles015C (CC0, keyart/assets at 1K; 014B there too; both to list for a catalog copy on a/)
and draws the berry thickets as the editor's shrubs (nature.ts `meshesOf`, instances.ts `meshes`). Grades
(grades.ts, the page's dropdown, `?grade=`, keyart.mjs `GRADES=`): filmic (now), vivid (Neutral, ~6000 K sun, blue
fill, clear-sky HDRI), stylized (vivid + cleaner albedos), painterly (AgX, soft cool shade). Look sheet:
tmp/keyart/looks/sheet.jpg (rows close, town, river; columns the four grades). Work renders: tmp/keyart2/k3. Next,
after the pick: tune all six shots in the chosen grade, the 1500 meadow-houses designs for variety
(s/meadow-eras-01/residential.js: roundhouse, octagonal lodge, clay hall; the 1900-2100 ones are out of period),
far-wood tree cards, figure cloth and shields, the river pier (pier-kit-001), the SSGI and BatchedMesh repros.
Seen: the game's banners stand on non-civic buildings (lumber, barracks, farm sheds); a game hall build logs "still
running after 60 s" in the key art (its view is removed by then).

**Look lab** (2026-12-27; replaces the four grades and the six big shots until Palash answers): examples/grammar-rts/looklab/
(style.ts the shading extension, scene.ts one cottage scene, script.ts the light and the panel), rendered by
tools/looklab.mjs (strip of eight, tmp/looklab). Seven ingredients of a bright, painted, miniature look, each a switch
with a strength: violet-blue shade, white pale surfaces, emerald greens, painted simple surfaces, pure accents,
miniature blur, dense planting. The shade colour is put on the indirect light where the sun does not reach (the
material extension compares the direct light with the sun's), so sunlit whites stay white; no core change, and the game
is not touched. Round two (Palash approved the direction; less blur, and the detail is the point): plants.ts (bushes in
three kinds, tufts, blossoms), the thatch as painted strokes and courses (KIND.thatch), textures reduced to four tones
instead of blurred, hewn fence boards and laid flagstones, picture.ts (the tone curve blends from ACES to Neutral with
its slider; a depth band either side of the focus stays sharp: DepthOfFieldPlugin has none of its own). `CLOSE=1` on
tools/looklab.mjs adds two close looks at 8 m. Renders: tmp/looklab2. The board (board/) shares style.ts. The key art stands as committed in 6620585b3.

**Controls** (pass 11, Palash could not pan with a Mac trackpad): a trackpad's two-finger scroll pans (the ground
follows the fingers), a pinch (wheel + ctrlKey) zooms, a mouse wheel zooms; told apart in view/camera.ts
`wheelSource` (deltaMode lines → wheel; deltaX or a fraction → trackpad; whole steps ≥ 50 px → wheel; else the device
last told apart for sure, kept in storage `gablecrown.wheelDevice`); Settings "Scroll wheel" Auto / Zoom / Pan. A
right-drag pans (past 6 px; a right click still orders). Edge-pan only with the pointer on the game itself
(`elementFromPoint`), at 0.6 × distance + 12 m/s (37 m/s at 40 m). Checks: tests/unit/grammar-rts/camera-wheel.test.ts,
tools/controls.mjs (GPU browser, or LOCAL=1): ALL OK (9 checks). Checks on the controls head (ae3167874): unit 873
pass, lint clean, tutorial ALL STEPS OK, smoke ALL OK, mobile webkit ALL OK, e2e 4 passed + 1 flaky (the play-save-
load test passed on its retry), mobile chromium ALL OK in 2 of 5 runs: each failing run missed a different check once
(✓ places it; the drag from a selected Folk; the guide's touch text read at load) — timing under software GL, not
reproduced twice; mobile.mjs now logs the drag's state (the selected unit near the finger, what the end picks, the
orders before and after) and accepts the drag's order whether a move or work at its end. Real hardware (Palash's trackpad, a Safari mouse,
whose wheel can send fractional pixel deltas and would read as a trackpad: the setting is the way out) is the last check.

**Next, in this order** (approved by the coordinator; on hold for the key art):
1. ~~Houses on the cottage grammar~~ (pass 10). Left of it: the garden stage (the study's garden.js: a lawn mesh,
   site-aware grass and flowers, procedural trees) is not ported (the game has its own meadow cards and trees; port it
   for the standalone cottage module only if wanted); Guild and Crown houses stay the family's storeys until the
   shared architecture system (ARCHITECTURE-PLAN.md); a thatch material of the study's reeds as a catalog `.pmat` on
   files.threepipe.org/a/ (it is read from the share s/cottage-study-1afa442b7/ now) is Palash's call (paths).
2. ~~**People**~~ (pass 11) from the Meadow port's figures (rp18.zip, extracted to /tmp/rp18: port-life.js `figure` builds a
   figure from lofted clothes (port-tailor.js `clothing`: tabard, doublet, skirt, cloak, slacks, boots, upper arms,
   cuffs, face, beard, hats) and blobs, bars and posts of port-kit.js's Batch, each part owned by a joint; its
   `update` poses the joints procedurally: base → chest (x-turn at y 0.933) → look (yaw at 1.42) → head; base → hip±
   (0.856) → knee± (0.448) → foot± (0.102); chest → arm± (1.297) → elbow± (1.047); a walk with the knee folding in
   the recovery half, idle gestures, a porter's hoist, a basket carried). Plan: build each figure kind as one geometry
   (vertex colours, a team mask where the coat is) skinned rigidly (skinIndex = its joint, weight 1), bake the game's
   clips (idle, walk, sprint, attack-melee, shoot, holding, interact, pick-up, die, sit, carry) from joint-angle
   functions at 30 fps into crowd.ts's bone texture (one draw per kind, one shadow draw), and evaluate the same
   functions on the CPU for the hand (tools, weapons, shields: units.ts's grips) and the back (loads). Kenney stays
   the fallback (a rig that does not load). units.ts hard-codes Kenney's bone indices (armR 5, armL 4, torso 3).
3. ~~**Siege engines as rts grammars**~~ (pass 11) (planks, logs, frame, post pieces; catalog rough_wood, an iron, a rope
   material), posed by the code in units.ts `_drawEngine` (wheels, ram, arm by node names).
4. Ground cover: ~~flowers, pebbles, mud and wear by paths and lots, wind, furrows~~ (pass 11). **Next: tree LODs**
   (the trees are treegen's lod2 everywhere; nearer chunks on lod1/lod0 would need those GLBs in the catalog and a
   draw a species a chunk more: measure first), the deer (procedural; no animated catalog deer).
5. Open from pass 11: a Folk's attack shows a knife only, riders do not dismount, the siege crews are not drawn, the
   draw calls of the river shot (345) at the budget's top.
- Open smaller items: deer stay procedural (no animated catalog deer); the waterfront's planar mirror not ported;
  the one-finger field draw's intermittent WebKit miss not seen in pass 11's runs (mobile.mjs still logs its state if it
  happens); the drag from a selected Folk fixed in the game (input.ts `pickSelected`).

**Pass 11 (people, siege engines)** — 2026-12-27 (in progress; see the list above for what is left)

- **People are the Meadow study's period figures** (view/figure-rig.ts, view/figures.ts; rp18's port-tailor.js lofts and
  port-life.js `figure` ported): each kind (Folk man, Folk woman, Hewer, Pikeward, Yewbow, Outrider, Pathfinder) is one
  merged geometry whose vertices carry a joint (16: the port's base → chest → look → head, hips → knees → feet,
  chest → arms → elbows, plus a wrist each side for what is held), a colour slot (fixed, skin, hair, coat, cloth) and an
  item (0 always; tools, loads, hats, beards, helmets, tabards, plate: shown by a 24-bit mask per instance). The clips
  (idle, walk, run, carry, guard ×3, march ×3, strike, thrust, shoot, chop, mine, hoe, hammer, gather, fish, ride,
  ride-strike, die) are pose functions (the port's stride and idle, the rest in its manner) baked at 30 fps into one
  bone texture shared by every kind; one InstancedMesh a kind skins rigidly in the vertex shader (crowd.ts's technique),
  one shadow draw a kind. The owner's colour is mixed into coats (Folk 45 %, soldiers' tabards 82 %, the Hearth Age
  levies' coats); the soldiers' kit goes by age (coif; kettle hat and tabard; nasal helm, aventail and mail; great helm,
  plate). Kenney's characters stay as `?figures=0`. A figure preview page: examples/grammar-rts/preview/figures.html
  (`?kinds=…&clips=…&t=…&age=…`). Credit: the study's figures (Palash's), on the Credits screen through UNIT_CREDITS.
- **Siege engines are rts grammars** (generators/grammars/rts-ram.cga, rts-caster.cga, palette rts): the ram's sills,
  cross beams, plank wheels, braced side frames (`frame` gen), plank-and-hide roof (iron `tiles` scales in the Crown
  Age), the log (`post` gens, iron head and bands) on ropes, a pennant; the caster's A-frame trestles, iron axle, arm with
  a crate of stones and a sling, shot, a winch. Built once an age (2 and 3) in view/units.ts `_grammarEngine`; wheels
  (Wheel*, Hub) roll, the log (Ram*) is driven, the arm (Arm*) turns about the ArmAxle. Kenney's stay as the fallback.
- **GPU** (M4 Pro, visual.mjs FRAMES 24): the people alone (tmp/visual-figures): still flicker 0-0.001 %, 60 fps,
  246-299 draw calls (pass 10, tmp/visual-cottage3: 343-409; Kenney's units were ~50 draws of parts), 4.74-5.07 M
  triangles; with the engines and the ground (tmp/visual-ground): still flicker 0-0.001 %, 60 fps, 261-345 draw calls,
  4.82-5.26 M triangles. Before/after pictures: tmp/pass11 (units close and mid, the siege shot, the town at 58 m). Units
  close and mid (tools: /tmp/gcs/units-shot.cjs): tmp/units-before (Kenney) vs tmp/units-after2, tmp/units-engines.
- **Round two (the coordinator's notes)**: credits MIT for Palash's Meadow, cottage and rp18 work (grammars' @credit,
  details.ts, the Credits screen, UNIT_CREDITS); engines at life size; **readability**: people and horses drawn larger as
  the camera pulls back (1 at 16 m → 1.35 from 60 m, units.ts `_upscale`, `zoom` set by game.ts), the owner's colour
  stronger (Folk coats 66 %, tabards 92 %, women's bodices in the coat, skirts in the cloth), no disc under every unit
  (fx.ts's rings round the selected; Kenney's fallback keeps its disc); judged by GPU shots at 16, 32, 48 m
  (tmp/readable/compare.jpg: before at 32 m, after at 32 and 48 m; tmp/readable-far/crop48.jpg). **Far figures** from
  40 m (FAR_FIGURES): the same kinds built with half-round garments, six-sided rods, twenty-face balls and nothing
  under 6 cm (figure-rig.ts `buildFigure(kind, true)`, under 55 % of the near triangles; −120k triangles at 48 m in the
  army shot); one more mesh a kind, only one of the two drawn. **Pennants** render (tmp/pennant/crop.jpg: the
  caster's flag on its trestle, the ram's pole over the ridge).
- **Checks** (pass 11's last head before round two): unit 862 pass (grammar-rts, grammar, grammar-draw), lint clean, tutorial.mjs ALL
  STEPS OK, smoke.mjs ALL OK, mobile.mjs webkit ALL OK twice (49), chromium ALL OK, e2e 5 passed.
- Tests: tests/unit/grammar-rts/figures.test.ts (budgets, attributes, finite rigid clips, feet on the ground, the fall),
  grammars-engines.test.ts; the palette and module lists know the two engines.
- **Ground**: lanes and yards wear to the river port's trodden soil (textures/soil.jpg, cut from port-wear.jpg: leaves,
  twigs, ruts) through the grass, mud (darker, wetter) where most trodden and low in the noise; a building's wear now
  reaches a ragged margin of up to two tiles round its lot (view/terrain.ts `wear`). Wild flowers in patches on the
  grass (a card clump in one of three colours, drawn into a canvas atlas: white and yellow, buttercups, violets with
  poppies) and pebbles over grass, meadow and banks (a jittered twenty-face stone, greys): two more instanced meshes, no
  shadows (view/meadow.ts). Wind in the trees and berry bushes (meadow.ts TREE_WIND: a bend with the square of the
  height, one way across the map, by the meadow's clock, so it stops while paused). The farm's furrow ridges are
  rounded (`post` along Z, 10 sides) instead of chamfered boxes (fewer triangles too).
- **Yards**: the palette's `Yard` (Poly Haven sparse_grass: worn grass on earth) for the working buildings' Hearth and
  Kiln yards (Muster Yard, Fletchery, Paddock, Siegeworks, Granary, Market, Watchtower, walls, gates, fields), Sawdust
  for the Sawpit, Earth for the Quarry Lodge, the Forge and the Hearthhall; the lawn (`Grass`, the study's meadow) only
  round houses, the Fletchery's lawn patch and the Lantern Spire's green.
- **Phones**: a drag that starts on a selected unit is a move order when the finger is within 36 px of any selected unit
  of the player's (input.ts `pickSelected`); before, the nearest unit of all had to be the selected one (a neighbour, or
  the walking Folk itself moving off the point, made it a pan: the intermittent WebKit miss). tools/mobile.mjs takes
  the Folk's point again just before its drag.

**Pass 10 (the Homestead is the cottage)** — 2026-12-27

- **The cottage on the study's rules**: generators/grammars/cottage.cga has the Meadow Cottage study's rule changes
  (ridge roll 0.86 m, a shrub corner where a tree cell is under 4.4 m, a stone sill under every casement, the eave
  capped at `min(Eave, WallH · min(x, z) / (8 · RoofH))`, a taller ground tier, the door nearer the head beam, a
  gable truss of tie, king post and braces), cottage.json its pieces, the `details` stage and the study's reed and
  meadow images. Credit: MIT, Palash Bansal (his decision, pass 11: his Meadow work, the cottage study and the rp18
  study are MIT, whatever LICENSE file their packages carry).
- **Post stages on grammar modules** (generators/src/stages, the generator library, not threepipe core): a
  registry's `post` names stages run after buildObject on the derived terminals; a stage may leave terminals out (it
  replaces them), draws with registry materials (a role's id from its options, else its own default colour) and shares
  its geometries across builds, in the generated pieces' vertex layout (so the game's BatchedMeshes take them into the
  batch of their material). The `details` stage is the study's details.js ported: rope saddles and oak liggers on the
  ridge roll, cut reed ends (instanced tiles of fibres) and verge and eave boards on the thatch, strap hinges, pintles,
  nails, a latch and a ring on doors and shutters, leaded lights and a frame on casements, hoops on barrels, ropes on
  haystacks, a windlass on the well, pots, slates and lead flashing on the chimney cap, a cobbled path laid as pavers.
  An id `<mesh>/<material>` takes that mesh in that material only (the game's `SmokeCap/SlateCap`: the cottage's cap,
  not the Guild Age's). The study's garden.js (lawn mesh, grass blades, procedural trees) is not ported: the game has
  its own meadow cards, card bushes and treegen trees, and the study's grass alone is ~145k triangles a lot.
- **Images of the catalog as materials**: a catalog material whose `url` is an image (a texture of the catalog) is a
  material with it as its colour map (`bump`: its bump map too; `roughness`). The reed of the study
  (threepipe/cottage-study-thatch-basecolor) and its meadow (threepipe/meadow-cottage-meadow) are the palette's `Reed`,
  `ReedOld` (the stage's reed ends use `Reed`) and `Grass`. Why: Poly Haven's reed_roof_03 (the palette's `Thatch`) is a photo of a roof with
  its bound ridge in it, and tiled down a slope that ridge showed as a pale band with spars every repeat.
- **rts-house**: the Hearth and Kiln Ages build the cottage (its rules in rts-house.cga with a C before their names;
  the root `Lot` splits on the age, the family's lot is `HouseLot`), the Guild and Crown Ages the family's storeys as
  before. The cottage on the 10 × 10 lot: the house a part of the lot growing with Wealth and Level, the pennant in the
  front corner, a shrub, the woodpile against the house, the path to the door between shrubs, a well for the richer,
  a garden from Level 1, the back yard's barrels (the family's yard rules where they fit: Shrubs, Tree, Garden, Field,
  BackYard, Rubble). Kiln: a 0.95 m plinth, a brick chimney, clay tiles for most. Culture: the north steeper (×1.2)
  under turf or shingles with clay-daubed panels; the south lower (×0.88) with ochre panels. Level 2: a loft (the
  frame's second tier, windows in both). Wear: worn panels and old reed (all panels or none: a Pick, as the family's
  soot), holes and a burnt or charred slope, a scorched gable, gaps in the fence, rubble, breached bays, the door gone.
- **Budget** (Node, 8 seeds, mean): the Hearth house 30.5k → 66.0k triangles, 55 → 67 meshes; Kiln 33.5k → 48.4k,
  57 → 64; Level 2 with Grass 2: 47.7k → 92.3k (Hearth), 51.5k → 70.9k (Kiln), 68-70 → 82-86 meshes; all within 100k
  and 90 (the cottage's thatch with 2 bevel segments, its plinth, frames and fence with 1, a 6-sided rod for the
  fittings).
- **GPU** (M4 Pro, tools/visual.mjs, the two-minute town, FRAMES 24): before (tmp/visual-thatch) → after (tmp/visual-cottage3; the AI's town differs a little between runs): still
  flicker 0 → 0-0.001 % (scattered single pixels: units and the swaying cards, as pass 9's runs had), 58-60 → 60 fps,
  281-339 → 343-409 draw calls, 4.61-4.71 → 4.75-4.95 M triangles. The draw calls are over the ~270-340 budget by
  ~40-60: the cottage brings materials a chunk (Reed, ReedOld, SlateCap, Rope, Iron; Brick in the Kiln Age) and the
  details' shapes. Already folded (−15): the stage's Oak into Timber, Lead and Dark into Iron, Slate into SlateCap,
  Paver into Stone, ReedEnds into Reed; the palette's Grass is the study's meadow (one lawn material for every rts
  yard); the details geometries in the pieces' layout (they batch with their material's pieces).
- **The side-by-side** (tmp/compare-after/side-by-side.jpg, the game at RtsCamera.minDistance 16): plaster and timber,
  a straw roof with its roll (saddles, liggers), a stone chimney with its cap, post and rail round a lawn, a paved path,
  the well with its windlass, shrubs. Left: the yard is the lot's 10 × 10 (the editor's 14 × 12): no tree, and the
  game's card bushes stand for the study's shrubs.
- **Checks**: unit 836 pass, lint clean, tutorial.mjs ALL STEPS OK, smoke.mjs ALL OK, mobile.mjs chromium ALL OK
  (49), webkit ALL OK (49) on the second run (the first missed "a drag from the selected Folk sends it where the drag
  ends" once: the Folk had walked off the touch point; an intermittent like the field draw's), e2e 5 passed (a first run had the tutorial test flaky while the generators were rebuilt under it; 5 of 5 on
  the rerun).
- Tests changed for the new design (tests/unit/grammar-rts/grammars-civic.test.ts): no smoke holes (every cottage has
  its chimney: stone, then brick), the cottage's post and rail at Age 0 in every culture, wings and the cross gable from
  the Guild Age, a loft at Level 2. New: tests/unit/grammar/grammar-stages.test.ts.

**Pass 9 (bushes, the fog's edge, water, the skinned horse, siege engines)** — 2026-12-26

- **Bushes**: the grammars' round leaf crowns (yard shrubs, garden bushes, small trees: materials `Leaves*`) are
  drawn as the meadow's flowering card bush (three crossed card pairs leaning out, the Meadow port's atlas, alpha-cut,
  swaying, no shadow), fitted into each crown's box: one shared geometry.
- **The war fog's edge**: unexplored is a dark parchment haze brushed by world-space noise (nothing beneath shows),
  explored-but-unseen drained toward a cool grey and dimmed, the edge blurred over a few texels and broken by the
  noise. No more hard black (the minimap keeps black).
- **Water**: a material extension on the river: four travelling sines plus noise as its normal, the colour by the
  depth under it (a depth texture per tile corner) from a green-brown at the bank to a deep blue-green, a thin moving
  foam line, opacity by depth and the waterfront's Fresnel, the sky reflected more strongly than on the land. The
  waterfront's planar mirror is not ported (the RTS view looks down; reflected buildings would cost a second render).
- **The skinned horse** (view/crowd.ts): three.js has no instanced skinning, so a skinned model's clips are baked at
  30 fps into a float texture (three texels per bone per frame: Mesh2Motion's horse, 56 bones, 6 clips) and one
  InstancedMesh draws all horses, a vertex shader blending four bones per vertex with the model's own weights, the
  shadow pass skinned the same way. Cost: one draw call (and one shadow draw) for every horse; riders sit on the
  spine bone per frame. The deer stay procedural: the catalog's deer has no clips.
- **Siege engines**: Kenney's Castle Kit ram and trebuchet (CC0), wheels turning, the ram driven, the trebuchet's
  arm thrown, posed by code.
- **GPU** (M4 Pro, tools/visual.mjs, a two-minute town): still flicker 0-0.001 % in all seven shots, 58-60 fps,
  290-341 draw calls, 4.62-4.71 M triangles.
- **Not done in this pass**: ground cover (flowers, stones, mud by the paths), tree LODs and wind, the deer and other
  animals (no animated catalog deer), Codex's vehicles (modern: not for this age), and the rts-* grammars' close-up
  detail against the cottage editor (the house grammar already has plinths, sills, casings, steps, porches and
  chimneys; the gaps: eave thickness, bound thatch rolls, deeper window reveals, garden detail).

**Pass 8 (visual testing, flicker, light and air, trees, cloud saves)** — 2026-12-26

- **Visual testing on the GPU** (the Mac's browser, ANGLE Metal, Apple M4 Pro): tools/visual.mjs plays a fixed match
  (seed 7, the player played by the computer for a few minutes), takes four shots (the hall and a house close, the
  town at 58 and 120 m) and reads back frames after each render in the page. Flicker is a pixel that changes and comes
  back (A, B, A) between frames; a pop is a large share of the frame changing at once. It writes results.json, a
  contact sheet with a heat map per shot, and the worst growth frames. tools/clips.mjs records short mp4s (the camera,
  a house rising, a fight) on the GPU.
- **The flicker found**: with the town standing still there is none (0.000-0.003 % of pixels: the units). While it
  grows, buildings were rebuilt 49-227 times a burst, and every rebuild of a standing building restarted its rising
  animation: the building vanished and grew back. The rebuilds' causes, counted: the player's Wealth 296, a field's
  Growth 183, the Age 118, Wear 85, Level 30, the Grass round a house 26. Now only a new age or level rises again; the
  rest swap in place (view/buildings.ts `look`). Also the sun's shadow centre slid with every pan (its texel grid moved
  under the town and the edges crawled): it is snapped to the shadow map's texels in the light's frame, the frustum
  in 10 m steps.
- **Light and air from the Meadow waterfront** (its `light2`: verified in its source): the sun, sky and ground
  colours ramp day → golden hour → night (sun #ffe4bf → #ff9948 → #96bcff, sky #d5e6ff → #a8beec → #95b3df, ground
  #c6ad90 → #e19261 → #777185), a strong hemisphere under the sun, the environment map turned down (0.32), distance
  haze (FogExp2 in the light's colour, #abb9c5 by day, thinner as the view closes in), exposure 1.05 + 0.46 at night
  (TonemapPlugin), shadow bias −0.00023 and normal bias 0.039. The house project's stronger SSAO (intensity .7,
  11 samples) was tried and left out: its per-frame noise showed as speckle flicker on a still town (0.02 % of the
  pixels, against 0.000 with the defaults), since the game draws every frame without accumulating.
- **Trees**: the European treegen species (English oak, European beech, silver birch, Scots pine, MIT) in place of
  the American post and black oaks, downy birch and black spruce; 4-6 thousand triangles each against 2-3 thousand,
  so low quality and phones below high keep the lighter set. On the GPU: 60 fps, ~320-350 draw calls, 4.6 M
  triangles in a five-minute town (2.6 M before). **Folk**: three more Kenney characters for variety.
- **Cloud saves** (teenyapp.com project "gablecrown"; Palash claims it): a `saves` table (owner = the SHA-256 of
  the player's key, slot, name, data = the save code, version, size; unique per owner and slot; at most 1.5 MB, 12
  slots a key; no table rules, so the CRUD API refuses everyone) and four worker routes (`/saves/list`, `get`,
  `put`, `delete`: POST JSON with the key, CORS for any origin, the sandboxed preview's `Origin: null` included). No
  account: a random key (24 bytes, base64url) made at the first cloud save, kept in the page's storage; the sandboxed
  preview has none, so its menus say so and offer **Keep it in the address** (`#savekey=…`). **Show my save key** /
  **Use a save key** move it to another device. Save to cloud (three slots), Load from cloud (and the cloud
  autosave), a cloud autosave every three minutes once there is a key, and words for each failure (offline, refused,
  a timeout). tools/cloud-saves.mjs checks it end to end against the live service from the sandboxed preview and a
  desktop page (save, list, load the same match back, a second device with the key, a wrong key, offline).
- **Next** (not done in this pass): water (the waterfront's mirror, waves and glint), wind on the trees and their
  LODs by distance, the Kenney Castle Kit siege engines and carts, animals from the catalog (the skinned horse needs a
  path besides the one-bone-a-vertex bake: a structural change to ask first), the rts-* grammars toward the house
  project's detail, and the shared architecture system when it is published (examples/grammar-rts/ARCHITECTURE-PLAN.md).

**Pass 7 (phones, second round: saves, cancel, the next age, icons, touch)** — 2026-12-26

From Palash's iPhone play of the pass 6 snapshot.
- **Saves as files**: the pause menu's *Download save* gives the match as a JSON file (a slot's data marked
  `kind: "gablecrown-save"`, a Blob link: iOS Safari saves it to Files); *Load save from file* (title, Load, a file
  input) checks it first (sim/save.ts `readSaveFile`: not JSON, another program's, another version, a part missing,
  each said in words). The page served sandboxed keeps slots in memory only, so a file is how a match outlasts it.
  tools/mobile.mjs downloads one, loads it back and runs both two minutes on: alike to the last unit.
- **Saving out on an iPhone** (Palash: Download save opened a `blob:null/…` page with the JSON, nothing saved; the
  files host serves pages sandboxed, an opaque origin, and iOS Safari opens a download link there as a page). Save to
  a file now tries, in order: the **share sheet** with the file (`navigator.canShare({files})`, `navigator.share`, in
  the tap: iOS offers Save to Files), then the **download link** (computers, Android; never on iOS, where it opens the
  page). Where neither saves, the **save code** shows: the JSON gzipped and base64 (`GABLECROWN1:…`, sim/save.ts
  `saveCode`; ~46-49 kB of text for ~187 kB of JSON at the start of a match, about a quarter), selectable in a box.
  **Copy save code** copies it (a promised ClipboardItem, else writeText, else a selected box and execCommand) and
  Load → **Paste save code** loads it (it takes the JSON as it is too). Each says what happened: "Saved as …", "Not
  saved (the share was cancelled)", "Could not save a file: … copy the code", "Copied (… kB of text): …", or why a
  paste is refused. tools/save-out.mjs checks it on the sandboxed preview (the host's CSP, served locally) in WebKit
  (iPhone) and Chromium (Pixel); neither headless browser has a share sheet, so it is stubbed there (its file
  checked, a refusal and a cancel falling back). The real one is for the phone to show.
- **Cancel**: while placing (or drawing, or an attack-move) a Cancel button stands above the panels (Esc and the right
  button as before). Nothing is paid until a building is placed; a foundation cancelled before any work is now paid
  back in full (before: three quarters), three quarters of the rest after.
- **The next age**: `World.ageStatus` (cost short, buildings of this age standing and missing, the hall, queued,
  ready). With nothing selected the goal says exactly what is missing ("350 food (you have 120)", "build a Granary,
  Sawpit, Quarry Lodge or Muster Yard (1 of 2)") and a tap opens the Hearthhall; when all is there it is a glowing
  *Advance to the Kiln Age* button with its cost (a tap starts it), the age chip at the top glows too (a tap opens the
  hall), the hall's Advance action glows, and a hint says where it is once per age. The panel is redrawn only when its
  content changes (a redraw between press and release lost the tap).
- **Icons**: each building and unit its own silhouette, each action its own sign (ui/icons.ts; tests/unit/grammar-rts/
  icons.test.ts: none alike, none missing). On a touch screen a word under each action's icon; a press held a quarter
  second shows the tooltip (name, cost, one line, why it cannot act) without acting; a tap on one that cannot act shows
  why. Tooltips everywhere give one line and the cost.
- **No page zoom**: `touch-action: none` on the page and the HUD (the menus pan-y, the top bar pan-x), and iOS's
  gesture events and a double tap's zoom stopped in script.ts (iOS ignores `user-scalable=no`).

**Touch** (the scheme; Palash: with a Folk selected every tap on the ground moved it, so there was no way to let go).
How other games do it (researched from their manuals, store pages and reviews; links below):
- *Rome: Total War* (iOS, Feral's manual): a tap on an unselected unit adds it, on a selected one removes it, **on the
  terrain or sky cancels the selection**; a **drag from the selection draws its move**; a drag on the landscape pans,
  pinch zooms, a two-finger twist turns round the point between the fingers; a double tap on a unit flies to it; a
  three-finger swipe is Escape.
- *Total War: Empire* (Feral): select by a tap; moves and attacks by a tap on the destination or target; after an
  order **the next tap deselects** (an option); drags, pinches and twists pan, zoom and turn.
- *Company of Heroes* (iOS): a press on the squad opens a command wheel; the game slows while it is open.
- *Iron Marines*: a double tap selects a unit and those near; they stay selected until a single tap on a unit; a drag after the double tap sends them all there.
- *Clash of Clans* (Supercell): attacks start with no troop selected, "so you won't accidentally deploy a troop when
  touching the map". *Townscaper*: undo. *Kingdom Two Crowns*: a patch stopped coins dropping "without the ruler's
  consent", and players ask for a way to cancel. (That Clash's new buildings wait for a ✓ rests on forum posts only,
  not an official page: not relied on.)
- The conflict they all settle: a tap on the ground cannot be both "move there" and "let go". The Total War games
  make it "let go" (or make deselecting automatic after an order) and give the move to a drag from the units or a tap
  on a target; Clash and Kingdom took accidental touches that spend or commit out of the game.

Gablecrown's scheme, from that: a **tap on one of yours** selects it, on the selected one lets it go; a **tap on open
ground deselects** (no order); a **tap on a target** (a tree, a rock, berries, an enemy, a site to build or mend)
orders the selected to it; a **move** is a press held on open ground (380 ms, a buzz) or a **drag from the selected**
to the spot (a ring shows where); **Deselect** stands above the panels with a selection, and a **two-finger tap** is
back (cancels a placement, leaves box mode, clears the selection). A **double tap** on one of yours selects all of its
kind on the screen, on open ground looks there. **Placing** on a phone: a tap shows the building there (no hover on
a touch screen), **✓ Place here** or a second tap on it places it, **Cancel** gives up; a drag paints a field, lot or
wall as before. **Camera**: one finger drags the ground under it (it glides on after a flick; a finger down stops it),
pinch zooms round the point between the fingers, a twist turns round it past a dead zone (0.16 rad: a two-finger pan
does not turn), the compass button resets the turn and zoom, and the view stays over the map. The guide's touch steps
teach it (a touch-only "Move, and let go" step; ✓ in the building steps); the controls card and How to play have a
touch table.

Sources: [Rome: Total War manual (Feral, totalwar.com)](https://r2enc.totalwar.com/en/manual/single-player/0005_enc_page_help_keyboard_shortcuts) ·
[Total War: Empire mobile (Feral)](https://feralinteractive.com/en/games/empiremobile/android-ios/building-an-empire) ·
[Company of Heroes iOS FAQ (Feral)](https://feralinteractive.com/en/faqs/companyofheroes/1.0.2/ios) ·
[Company of Heroes iPad controls (Pocket Gamer)](https://www.pocketgamer.com/company-of-heroes/feral-interactive-reveal-more-details-on-how-company-of-heroes-for-ipad-will-con) ·
[Iron Marines guide (Pocket Gamer)](https://www.pocketgamer.com/iron-marines/iron-marines-tips-and-tricks-a-beginners-guide-to-successful-space-ops) ·
[Clash of Clans quality-of-life notes (Supercell)](https://supercell.com/en/games/clashofclans/blog/news/upcoming-quality-of-life-improvements) ·
[Kingdom Two Crowns (App Store)](https://apps.apple.com/app/id1477991646) ·
[Townscaper on Android (Android Police)](https://www.androidpolice.com/townscaper-is-a-charming-citybuilder-and-one-of-the-best-sandbox-games-on-android/) ·
[Bad North guide (148Apps)](https://www.148apps.com/bad-north-jotunn-edition/bad-north-jotunn-edition-guide/) ·
[Warcraft Rumble overview (Blizzard)](https://news.blizzard.com/en-us/article/23785121/warcraft-rumbletm-gameplay-overview).

**Pass 6 (phones)** — 2026-12-26

On an iPhone the game was hard to use and the hall showed as a white rectangle. Now:
- **The white hall**: the white patch was the ground's dirt (the terrain shader's default texture, white) and the hall
  was not built at all, at 4 minutes in: both catalog material loads failing. The cause found: a town loads about forty
  2048² maps (five per catalog material; ~920 MB on the GPU with mipmaps, measured from the scene). On a phone (no fine
  pointer), images over 1024 px are now scaled down on upload (three.js's own resize to the
  renderer's `capabilities.maxTextureSize`, lowered to 1024; `?textures=N` overrides), a quarter of the memory. A
  phone starts at medium quality without SSAO (render scale up to 1.5, a 2048 shadow map) until the player chooses.
  If a material still fails, the grammar builds in its plain colour (model-grammar.ts) and the terrain shows each
  texture's average colour; a build that never ends no longer stalls the build queue (60 s); a lost WebGL context says
  so. Not reproduced on Linux WebKit (no memory limit there), so the phone itself is the check.
- **Touch**: one finger pans; two fingers pinch (zoom), twist (turn) and move together (pan); a tap selects, a tap on
  ground or a target with a selection commands, a long press commands anywhere; the box button then a drag selects
  several. In the build menu one finger draws a field, a lot or a wall (a tap places the standard one).
- **The guide and the panels in touch words** (ui/touch.ts `TOUCH`: a coarse pointer and no fine one): drag, pinch,
  twist, tap, hold; the box step marks the box button.
- **Narrow screens** (≤ 600 px): the selection's panel a full-width row above the minimap and the actions (which wrap);
  the top bar scrolls sideways; the guide spans the screen under it, and the notices go under the guide when it is too
  wide to sit beside (they overlapped it).
- tools/mobile.mjs checks it in WebKit (iPhone 15) and Chromium (Pixel 7) with touch.

**Pass 5 (drawing with the placement tool)** — 2026-12-26

The placement tool draws, as examples/grammar-draw does (its outline.ts and spine.ts, imported):
- **A field**: B, F, then drag to paint it, any shape. The painted island's outline is snapped to 8 directions and
  filleted. Its tiles are those whose centre is inside it. The field takes those tiles alone (an L's notch stays
  free), and its outline is the lot's footprint: rts-farm with `Drawn = 1` insets it (the straight skeleton), puts its
  rows inside, clipped to it, and a low wall along each edge. Its food and farmers go by its area (two on a standard
  6 × 6, more on a larger one).
- **A homestead's lot**: B, E, then drag to paint it. The lot is the largest rectangle in the painted tiles (no
  longer than twice its width; the maximal-rectangle scan); rts-house builds on it as on any lot (4–10 tiles a side).
  rts-house clipped to a free outline broke on 4 of 24 derivations (its splits overrun the narrow pieces), so a
  house takes the rectangle and a field the outline.
- **A wall**: B, W, then drag along the line. The stroke is snapped to the 8 directions (the spine's Viterbi pass),
  each stretch rasterized to tiles, and each tile becomes a wall piece. The Folk build them in order.
- **Costs and rules** (sim/world.ts `checkLot`, `checkWall`, `DRAWN`):
  - cost by size against the standard building's (a field by its tiles against 6 × 6, a lot by its rectangle against
    5 × 5, a wall a piece each), rounded up;
  - no tile over a building or a resource, on water or rock, near the map's edge, unexplored (the fog), or outside the
    territory (within 9 tiles of one's buildings, 16 of a hall);
  - sizes: a field 16–100 tiles with each side of its bounds 5–12 tiles (the grammar's 9–24 m), a lot 16–64 tiles
    with each side 4–10, a wall at most 60 pieces at once;
  - a foundation taken down before any work on it gives back what it cost (every building's, drawn or clicked).
- While drawing, the tiles show green or red, the outline as dots, and a label at the cursor with the size, the cost
  and why not. A click (no drag) still places the standard building. Drawn fields are saved and loaded with their
  tiles and outline.
- Tests: tests/unit/grammar-rts/draw.test.ts (costs, sizes, rules, refunds, the largest rectangle, save/load); the
  smoke and tutorial runs draw a field and a wall with the mouse (tools/draw-input.mjs); an e2e test does the same.

**Pass 4 (one material palette, batching on, ground cover, notices, balance)** — 2026-12-26

- **One material palette** for the rts grammars: generators/grammars/palettes/rts.json, one spec per id (83 ids; it
  was 109 distinct specs, 20 ids with 2–3 accidental variants: Tile, Slate, Copper, Gold, Earth, Paving…; the most
  used spec of each kept, the cased windows' Glass for all). A registry with `"palette": "rts"` gets, at the build
  (generators/build-grammars.mjs `readGrammar`, used by the build and the tests alike), the palette's materials its
  text names; its own `materials` may not redefine them (the build fails). tests/unit/grammar-rts/palette.test.ts
  checks it.
- **Batching on by default** (Settings: "Batched buildings"; `?batch=0` turns it off). Headless counts (SwiftShader,
  seed 7, 14 simulated minutes, the default zoom; the AI's town differs a little between runs):

  | | draw calls | batches (drawn) |
  | --- | --- | --- |
  | pass 3, `?quality=low`, unbatched (55 buildings) | 1,094 | – |
  | pass 3, `?quality=low`, batched (55) | 470 | 409 (247) |
  | pass 4, `?quality=low`, unbatched (59) | 1,222 | – |
  | pass 4, `?quality=low`, batched (55) | 483 | 388 (261) |
  | pass 4, default quality, batched (55) | 462 | 390 (239) |

  The palette cut the batches only ~5%: a batch is a material (and vertex layout and shadow casting) in a 48 m
  chunk, and a town's chunk holds ~40 of the 83 materials, so the batches are materials × chunks. The default
  quality's unbatched run snapshot caught the town still building (50 pools shown), so it is not in the table.
  Checked batched: the fog, the weathering (bc809481e), selection and hover, rebuilds and foundations (the tutorial
  and smoke runs play with it on), the far boxes.
- **Ground cover**: the cards were black on the GPU: a double-sided material turns a back face's normal down, so the
  back of every card was unlit. Now both windings, front faces only, normals up; the atlas's transparent texels take
  their neighbours' colours (no dark fringe in the mips).
- **Picking** a resource now goes along its body (foot to top), not its middle only: a right-click at a tree's foot
  had fallen on the tile in front of it and become a move (the tutorial's run found it).
- **Smoke run** checks notices: ten at once, none over the top bar, the idle button, the controls hint, the bottom
  panel or the guide.
- **Notices**: their column sits under the top bar (measured each frame), left of the guide, above the idle button
  and the controls hint, the oldest dropped when it is full: a notice never covers the interface.
- **Balance**: the Meadowfolk's fields 15% → farmers 10% faster; the Fellmark hunt and fish 30% faster; the AI keeps
  food back for Folk when short of them and wood for a fallow field, and sows fallow fields again (their farmers stood
  idle by them: two towns starved, neither could grow back). 20 matches (meadow–fell both ways on 8 seeds, sun–sun on
  4): 19 end, in 26.0–47.5 min, median 30.5 (31.0 counting the unfinished one as 50); 1 has no winner at 50
  (meadow–fell seed 17: the Meadowfolk lost 79 Folk to raids and had food for none, 650 wood unspent: the market's
  wood-into-food trade is the next lever). The Meadowfolk win 8, the Fellmark 7 (was 11–4); seat 0 wins 12, seat 1 7.


New in pass 3:
- **Balance**: Normal vs Normal, 112 tiles, outlaws on, 24 matches (3 folk pairings × seeds 3, 5, 7, 9, 11, 14, 17,
  21): 22 end, in 24.5–48.9 min (median of those 35.9; of all 24, the two unfinished counted as 50: 36.6), 2 have
  no winner at 50 (meadow-fell seeds 11 and 21: one army brought the other's hall to 200 hp and fell short). Seat 0
  wins 12, seat 1 10. The Meadowfolk beat the Fellfolk 11 to 4 (sun-sun: 4 to 4 by seat). Was (pass 2b): 7 of 9
  in 32–45 min, seat 0 won 5 of 7. What changed, each found by tracing waves and losses (`WAVES=1` in balance.test.ts: each wave's
  size, what is left, the enemy hall's hp; what killed each side's units and where):
  - waves went for the nearest building and stopped for every Folk and shed: now the hall, soldiers near first, a
    busy unit turned to the hall when its target is a Folk far off or a building other than a hall or tower;
  - attack-moves go at the group's slowest pace (rams and riders arrive with the rest);
  - a ram for every five soldiers (sturdier: 260 hp, melee armour 3), more Stonecasters; towers 6 → 5 attack, and a
    garrison adds an arrow per four (four at most) instead of per three (five);
  - a rich AI builds second and third yards from the Guild Age (one of each never spent its food);
  - stores by the work at 14 m instead of 22, more of them; the horn only for a real attack at the hall (the AI
    sheltered its whole town from five raiders for two minutes);
  - a wave that cost the enemy more than itself waits half way and goes again at 0.4 of the interval;
  - more ore in the late split (armies were ore-starved);
  - the second start is now its tile-exact mirror (rounding put it a tile off: its land and resources differed);
  - the computer yields when hopelessly behind (from minute 18: its army ≤ 1/5 and its people ≤ 0.72 of the
    strongest enemy's, for two minutes), and the pause menu has "Yield the match".
- **Windows under the eaves**: the camera's pitch at the default distance is 42° down (was 55°; 32° close, 65° far
  out), the hall's eave from the Kiln Age 0.35 m (was 0.45), the houses' deepest eave 0.55 m (was 0.7), the hall's
  windows larger. Judged by shots at the default zoom.
- **Tutorial**: hints wait while the guide runs and show after it, one every five seconds (tools/tutorial.mjs checks
  none shows during it); with `?demo=0` the title says nothing of a match behind it. Backspace goes to the last
  alert (the controls card says so).
- **Batching** (`?batch=1`, Settings `batching`): the building pools of a chunk that share a material and a vertex
  layout are one BatchedMesh, updated in place (slots per piece mesh; made again with room when full). The fog reads
  `batchingMatrix`; threepipe's G-buffer already includes the batching chunks. Off by default: the grammar's
  weathering needs the two-line change under Engine issues. Measured headless (SwiftShader, 1400×800, seed 7, 14 simulated minutes, 55 buildings, the default zoom): `?quality=low` 1,094 draw calls without, 470 with (409 batches, 247 drawn). The default quality's batched run did not finish building in time headless (a catalog texture failed to load: an HTTP/2 error), so it is not measured; fps in software GL says nothing of a GPU.
- **Meadow assets** (Palash's river port and cottage studies, MIT; credited on the Credits screen): the terrain's
  grass is the port's clover.png (lush) and the cottage's meadow.png (drier); tall grass tufts and flowering bushes
  from port-wild.png as crossed cards over the meadows (view/meadow.ts: about 2,500 + 300 at seed 7, two draws, the
  port's pale-fringe alpha and sway), cleared under a placed building; the port's "cross" roof as a cross gable on
  about a third of the Kiln Age houses with a storey and a half (rts-house.cga `CrossGable`).
  Not taken yet: the port's people (port-tailor.js jointed figures, port-life.js routes) and animals (they would
  replace the Kenney units' rigs and clips: a pass of its own), its branching trees (treegen's trees stay), the
  light controls (hour, rain, autumn, sun: the game's day drives the hour; rain and autumn would be a weather system),
  the camera (port-nav.js: the game's camera is an RTS camera), the slate/thatch/brick atlases (the grammars use the
  catalog's materials; an atlas needs a UV offset per material in the registry), the cottage grammar's details.
- **Picking**: a resource is picked by its body on the screen (an outcrop's top, a tree's crown): at the lower pitch a
  click on it fell on the ground behind it (found by the tutorial's run: a right-click on stone became a move).

**Pass 2b (tutorial, light, terrain, fog memory, balance, feel)** — 2026-12-25

Run: `npm run dev -- --host 0.0.0.0 --port 5179`, open `/examples/grammar-rts/` (the title over a live AI match; the
first button is "New here? Play the tutorial"). Shortcuts: `?start=1&seed=7&size=128` starts a game at once;
`?watch=1` a match of two AIs with the map shown; `?demo=0` the title without the match behind;
`?quality=low&ssao=0&shadows=0&lod=100` for a slow machine (also said on the title, in Settings and in How to play).
`window.__game`: `start()`, `watch()`, `simulate(minutes)`, `autoplay()`, `speed(n)`, `pause()`, `reveal()`,
`camera(x, z, dist)`, `save()/load()`, `perf()`, `summary()`, `screenOf(id)`, `guide`, `hints`, `controls`,
`showGuide()`. Grammar preview: `/examples/grammar-rts/preview/?g=rts-hall&vary=Age&values=0,1,2,3`.

New in pass 2b:
- **Tutorial** (ui/tutorial.ts): on by default for a new game until it has been seen once (storage.ts), and from the
  title's first button. 12 steps that wait for the player: look round (move, zoom, turn, ticked off), click a Folk, box
  several, right-click a tree, a Homestead (B, E, place), train a Folk at the hall, food and stone, the age goal (its
  button marked), a Muster Yard (V, M), a soldier, the horn and the all-clear, how to win. A ring marks the button to
  press, an arrow the thing in the world (at the screen's edge, pointing, when it is off the screen). Skip step / End
  guide at every step; "Show the tutorial" in the pause menu replays it. A step that costs what the player lacks makes
  up the shortfall and says so. `?` opens a controls card (a corner hint says so; not H, which selects the hall
  as in other games of the kind). One-line hints the first time an
  idle Folk, the population cap, an enemy in sight, a used-up resource or a fallow field happens (kept once seen).
  `node examples/grammar-rts/tools/tutorial.mjs` plays it through with real mouse and keys (all 12 steps pass, then
  ?, Show the tutorial, three skips, End guide); an e2e test checks the first visit, ?, skips and the end.
- **Light**: a 15-minute day with a short night (~20%): a moon arc with a blue key, a blue sky/ground fill and a
  lighter background, so night stays readable; windows glow only at night.
- **Terrain**: catalog grass (two kinds), dirt, rock and sand at two scales (the second turned), height-blended, with
  macro/meso/micro breakup; rock on slopes; wet banks; sand near water; lanes worn by traffic (spread on 4 vertices).
- **Hall and house windows**: cased windows (jambs, head and sill as Ashlar or Timber, inset frame and glass).
- **Fog memory**: enemy buildings are drawn as last seen (frozen state, a ghost after an unseen destruction until the
  spot is seen again); the minimap draws the known ones.
- **HUD**: with nothing selected the panel shows the next age's goal (cost, the age's buildings ticked), queues, and
  the actions idle Folk, the army, the hall, the sites, the horn.
- **Input playthrough**: `node examples/grammar-rts/tools/smoke.mjs` with real mouse and keys: box-select, right-click
  berries, F at the hall, B E and a click, U (to the Kiln Age), the horn and the all-clear from the overview, hover, a
  box round six soldiers, right-click an enemy (attack, a ground marker, the enemy dead), Esc to the menu: all pass.
- **Feel**: hover rings and health bars; team discs under units; voice-like acknowledgements (formant-filtered
  vowels) on select and order; dust on hits, falls and stone impacts, splashes for arrows in water, shake for stones.
- **Title and end**: crest and rule, a slow tour of both towns behind the title; the end screen tells a line of the
  story, the honours (most gathered, fights won, built, razed), a chart with a time axis and legend.
- **Balance**: maps are now the same round every start (heights blended under rotation, resources and fish made in
  one sector and turned), the AIs' periodic checks count their own thinks (the second AI's never ran), the world
  steps entities in alternating order, and a wave goes for the enemy hall (soldiers near first, Folk only when close).
  Normal vs Normal, 112 tiles, outlaws on, 9 matches (3 folk pairings × seeds 3, 9, 14): 7 end in 32–45 min (median
  37.6), 2 no winner at 50; seat 0 wins 5, seat 1 wins 2 (was: 40–48 min or no winner; seat 0 won every one).

What works (run headless in Chromium/SwiftShader and in Vitest; the look is unjudged on a GPU):
- All 16 buildings are rts-* grammars (generators/grammars, contract in GRAMMARS.md), four ages each, Level, Wear,
  Wealth, Culture, Stone (+ Growth for fields, links for walls); batched across buildings per map chunk; far chunks
  drawn as coloured boxes of each piece's bounds (a 40-building town at 120 m: ~250 meshes drawn instead of ~1250);
  foundations rise piece by piece with scaffolding; rebuilds (age, level, damage) rise again with a dust ring, nearest
  the camera first; houses and yards face the hall; smoke, fire when damaged, windows lit at night, team banners.
- Map (vale, highlands, fens), fair starts, fog of war on every material, lanes worn by traffic, minimap, day–night.
- Units: Kenney Mini Characters instanced as rigid parts with baked clips, weapons, tools, loads; procedural horses,
  deer, ram and caster; A*, formations, separation, archers stepping back from blades.
- Economy, 4 ages, 22 techs, counters (tested at equal cost), shelter: the hall's horn sends Folk inside (they heal,
  the hall shoots more), all-clear sends them back to work; market with moving prices.
- Events: outlaw bands (a neutral player) come out of the wilds every six minutes from the tenth, at the edge farthest
  from the towns, for the nearest outlying work; bigger as the game goes on (`outlaws: false` turns them off).
- Placement shows the building itself as a translucent hologram (its grammar at your age), faced to the hall.
- AI: economy split by age and goal, reserves for the next age, drop sites by the work, fields, houses ahead, the
  age's buildings, counters to what it saw, towers, horn, defence and counterattack, raids on outlying work, waves
  with siege that go for the hall, market trading. Hard beats Easy in 15–30 min; Normal vs Normal: see Balance above.
- UI: top bar, selection panel, actions with hotkeys and tooltips, queues, notices, idle Folk, speed, age banner,
  menus (title, new game, pause, save/load with autosave, settings, help, credits), end screen with chart, guide.
- Audio: WebAudio synthesis (tools, combat, UI, horns, ambience by day and night).
- Tests: tests/unit/grammar-rts (sim, match, and the grammar agents' civic, works, military): 234 pass;
  tests/unit/grammar/grammar-modules.test.ts with the rts grammars: passes; e2e `npm run test:e2e -- --grep grammar-rts`
  (after `npm run build-examples`): passes (boot, 6 simulated minutes, save and load, no console errors).

Please check on the GPU: overall look (terrain, light, shadows, SSAO), the units' scale and weapons in hand (the
rider's seat height), the far-LOD boxes vs the detailed chunks (pop-in at `lod`), frame rate in a 40-building town
with 150 units, the age-up wave across the town.

Measured (headless SwiftShader, 1300×760, low quality — not representative of a GPU): a 68-building Guild/Crown town
with 95 units at the default zoom draws ~1700 meshes (1480 building pools near the view, 6 far chunks as boxes; 1250
distinct piece meshes in the town) and ~3.5 M triangles; 18 fps in software GL; a tick ~1.6 ms (4 towns: ~0.6 ms per
town-minute in Vitest). Builds: 5–20 ms warm per building, ~0.5–1 s for the first of each grammar (materials).

Known issues / next:
- **Draw calls** are the main performance risk on a laptop GPU: each building adds ~30 distinct piece meshes (the
  grammars' pieces differ by type, size, seed variant), so a big town in detail is 1–2k draws, times the shadow and
  SSAO passes. Lower "Detail distance" in Settings helps (far chunks are one draw each). The real fix is a
  three.js BatchedMesh per material and chunk (one multi-draw for all pieces); it needs the fog and weathering
  extensions to read `batchingMatrix`, and threepipe's G-buffer/SSAO path checked with batching — not done.
- Weapons' grip angles are computed from the clips' arm poses; the rider's seat height and the horse's size are
  eyeballed in software GL.
- Normal vs Normal ends at a median 38 min (target 25–35): towers and the garrisoned hall still kill most of a wave
  (in one traced match towers 35 and the hall 20 of the attacker's 75 military losses); more siege in waves is next.
- The first build of each grammar waits for its catalog materials (a few seconds on a cold cache).

---

## The game in one paragraph

*Gablecrown* is a real-time strategy and settlement game in the river valleys of the **Emberfold**, a land of fords,
fens and stony uplands. Three folk arrive with a handful of settlers each and race through four ages — from huts of
timber and thatch to crowned stone towns — gathering grain, timber, stone and ore, raising buildings that grow and
change with their owner's age, wealth and fortunes, and fielding armies to burn the rival's Hearthhall or to keep
a Lantern Spire burning until the valley acknowledges them. Every building is a shape grammar: none is a fixed model.
A village is never built twice the same, and it visibly *grows*: houses gain storeys and tile roofs, the hall raises a
bell turret and then a clock tower, battered buildings lose roof tiles and smoke, repaired ones mend.

Original name, setting, folk, units, buildings, UI, text and sounds. The genre conventions (villagers, ages, a town
centre, a counter triangle) are the genre's; nothing is copied from any one game.

## The folk (factions) — the grammars' `Culture`

| Folk | Culture | Look (grammar presets) | Bonus |
| --- | --- | --- | --- |
| **Meadowfolk of Ambry** | 0 lowland | timber frame and plaster, reed thatch, then clay tile | fields yield +15%; Homesteads cost 20% less wood |
| **Fellmark Clans** | 1 northern | logs, rough stone, turf and shingle roofs, steep gables | wood gathering +15%; Hewers +15% health |
| **Sunreach Leagues** | 2 southern | stone and warm ochre plaster, hipped tile roofs | stone and ore gathering +15%; Watchtowers +1 range; better market rates |

The banner colour is the player's (eight team colours); every building flies it (the grammars' `Banner` material,
swapped per player by the game).

## Resources

**Food** (berry thickets, deer herds, fish shoals at the shore, Fields), **Wood** (forests of treegen trees, felled
one by one: a tree stands, falls, is cut down to a stump), **Stone** and **Ore** (outcrops of treegen rocks that shrink as
they are quarried). Villagers carry up to 10 (Hand carts: 15) to the nearest drop site that takes it.

## Ages

| Age | Name | Advance cost | Time | Needs | Look |
| --- | --- | --- | --- | --- | --- |
| 0 | **Hearth Age** | — | — | — | timber, wattle, thatch and turf; low single storeys |
| 1 | **Kiln Age** | 350 food, 50 wood | 50 s | 2 buildings of the Hearth Age (not houses, fields, walls) | stone plinths and ground floors, clay tile, brick |
| 2 | **Guild Age** | 650 food, 200 ore | 80 s | 2 buildings of the Kiln Age | two storeys, glazed windows, chimneys, banners, ornament |
| 3 | **Crown Age** | 800 food, 400 ore, 150 stone | 100 s | 2 buildings of the Guild Age | cut stone, slate and copper, turrets, gilded finials, flags |

Advancing is researched at the Hearthhall. When it completes, every building of the player rebuilds in a wave from
the Hearthhall outwards (a dust ring and scaffolding flash), so the town visibly steps into the new age.

## Buildings — each a grammar module (generators/grammars/rts-*.cga)

Tile = 2 m. Footprints in tiles; lots in metres. Every grammar takes the common attrs **Age** (0–3), **Level** (0–2),
**Wear** (0–1), **Wealth** (0–1), **Culture** (0–2), **Stone** (0–1: local stone) and **Grass**; its lot is fixed per
type (repeated buildings share their meshes: see Performance).

| Building | Grammar | Tiles | Age | Cost | Does | Level from |
| --- | --- | --- | --- | --- | --- | --- |
| **Hearthhall** | rts-hall | 8×8 | 0 | 300W 200S | trains Folk, takes every resource, advances ages, +5 pop | the age's research (Hand carts, Lantern watch) |
| **Homestead** | rts-house | 5×5 | 0 | 30W | +5 population | prosperity: services nearby (Granary, Market, Well) and Wealth |
| **Field** | rts-farm | 6×6 | 0 | 50W | 300 food, 2 farmers, reseeds for 40W | its Growth (crop) follows its food left; Level from the Granary's techs |
| **Granary** | rts-granary | 5×5 | 0 | 100W | takes food; field techs | Heavy plough, Crop rotation |
| **Sawpit** | rts-lumber | 5×5 | 0 | 100W | takes wood; wood techs | Felling axes, Two-man saw |
| **Quarry Lodge** | rts-quarry | 5×5 | 0 | 100W | takes stone and ore; mining techs | Iron picks, Ore sluices |
| **Muster Yard** | rts-barracks | 7×7 | 0 | 175W | trains Hewer, Pikeward | Drill, Veteran companies |
| **Watchtower** | rts-tower | 3×3 | 0 | 50W 125S | shoots arrows, sight 12 | Hoardings, Arrow slits |
| **Palisade / Wall** | rts-wall | 1×1 | 0 / 1 | 3W / 6S per tile | blocks; links to neighbours (attrs N E S W) | Age (palisade → stone) |
| **Gate** | rts-gate | 3×1 | 1 | 30S | wall that lets its owner through | Age |
| **Fletchery** | rts-range | 7×7 | 1 | 175W | trains Yewbow | Bodkin points |
| **Forge** | rts-smithy | 5×5 | 1 | 150W | attack and armour techs | the techs researched (0–2) |
| **Market** | rts-market | 7×7 | 1 | 175W | buy and sell (prices move) | trades made, Guild charter |
| **Paddock** | rts-stable | 7×7 | 2 | 175W 50S | trains Outrider | Bloodlines |
| **Siegeworks** | rts-workshop | 7×7 | 2 | 200W 100O | trains Gatebreaker, Stonecaster (Crown) | Counterweights |
| **Lantern Spire** | rts-monument | 9×9 | 3 | 1000W 1000S 800O | wins when it stands lit for 8 minutes | its building progress (Level) |

What drives the grammars' parameters (the building rebuilds when one changes; see *Rebuilds*):

- **Age** — the owner's age: materials and forms (timber and thatch → stone and tile → glazing and ornament → cut stone, slate, turrets).
- **Level** — the building's own upgrades (its techs), a house's prosperity, a field's tech: annexes, storeys, yard features.
- **Wealth** — the owner's wealth: stockpile and income over the last minutes, in quarters (0, .25, .5, .75, 1).
- **Wear** — a base wear by how long it stood, plus damage: missing roof cover, soot, broken timbers, rubble; repairs lower it; smoke at ≥ 0.5, fire at ≥ 0.75.
- **Culture** — the owner's folk.
- **Stone** — the share of stone outcrops within 14 tiles when it was placed (near a quarry walls are stone more likely; near forests timber).
- **Growth** (Field) — its crop, from tilled earth to a ripe field and back down as it is harvested.
- **Grass** — fewer tufts in a busy town (occupancy), lower at low graphics quality.

## Units

Kenney's *Mini Characters* (CC0, animated: idle, walk, sprint, attack, pick-up, interact, die, sit) with Kenney's
weapons, drawn as instanced rigid parts (see Performance); horses, deer and siege engines are procedural.

| Unit | From | Age | Cost | HP | Attack | Armour m/p | Range | Speed | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Folk** | Hearthhall | 0 | 50F | 25 | 3 | 0/0 | melee | 1.0 | gathers, builds, repairs |
| **Pathfinder** | start | 0 | — | 60 | 3 | 0/2 | melee | 1.9 | scout, sight 11 |
| **Hewer** | Muster Yard | 0 | 55F 20O | 55 | 8 | 1/0 | melee | 1.0 | +4 vs buildings, +3 vs infantry |
| **Pikeward** | Muster Yard | 1 | 35F 25W | 50 | 4 | 0/1 | melee | 1.0 | ×3 vs cavalry |
| **Yewbow** | Fletchery | 1 | 25W 45O | 35 | 5 | 0/0 | 5 | 1.0 | +3 vs infantry; weak vs cavalry |
| **Outrider** | Paddock | 2 | 80F 70O | 110 | 9 | 2/2 | melee | 1.6 | +6 vs ranged and siege |
| **Gatebreaker** | Siegeworks | 2 | 160W 75O | 180 | 40 | 0/150 | melee | 0.6 | buildings only |
| **Stonecaster** | Siegeworks | 3 | 200W 135O | 70 | 30 | 0/4 | 9 (min 3) | 0.6 | splash, ×2 vs buildings |

Counters: **Pikeward › Outrider › Yewbow › Hewer › Pikeward**; Gatebreakers break buildings and lose to anything
with a blade; Outriders run down siege. Damage = max(1, attack − armour) × the bonus, per hit; rates 1.5–4 s.

## Technologies

Researched in buildings (one at a time each, a queue of 5): Hand carts (Hearthhall), Lantern watch (+2 sight),
Heavy plough, Crop rotation (Granary), Felling axes, Two-man saw (Sawpit), Iron picks, Ore sluices (Quarry Lodge),
Tempered blades I–II (+1 melee each), Bodkin points I–II (+1 ranged each), Quilted mail / Plate (+1/+1 armour each)
(Forge), Drill (Muster Yard: −25% training time), Hoardings (Watchtower: +40% health, +1 arrow), Bloodlines
(Paddock: +20 health), Counterweights (Siegeworks: +25% siege attack), Guild charter (Market: better rates).

## AI

A rule-based player (ai.ts) that sees only what its units see (and the map it has explored), issuing the same
commands as the player:

- **Economy** — a target split of villagers per resource by age (food heavy early, ore later) with a villager target
  that grows to 30–60 by difficulty; idle villagers get work; drop sites placed near the resource they serve.
- **Build order** — houses ahead of the population cap, fields when berries and deer run out, a Sawpit and Quarry Lodge
  by the nearest forest and outcrop, a Muster Yard early, advancing as soon as it can afford it with its required
  buildings, then the age's military buildings, Forge techs, Watchtowers at the edge facing the enemy.
- **Defence** — any attack on its buildings or villagers pulls its army home and (Hard) garrisons villagers at the hall.
- **Attacks** — waves from minute 6–12 by difficulty, growing; a wave waits for its army to gather, marches on the
  nearest enemy building it knows (scouting first if it knows none), retreats under 30% strength.
- **Difficulty** — Easy (slower gathering ×0.8, small late waves, no micro), Normal, Hard (×1.15 gathering, earlier and
  larger waves, focused fire, rebuilds); Hard sees the whole map.

## Winning

**Conquest** — destroy every enemy Hearthhall and their last villager-training building (the default), or
**Lantern** — keep a lit Lantern Spire standing for 8 minutes. A match is about 20–40 minutes at normal speed.

## Map

Procedural from a seed (sim/map.ts): a height field (fbm), lakes and a river with fords, stony uplands (outcrops of
stone and ore), forests (noise with clearings), berry thickets and deer herds, fish at shores. Sizes 96, 128, 160
tiles (192–320 m) for 2–4 players. Starts on a ring around the centre, each with the same resources nearby (two
forests, berries, a herd, a stone and an ore outcrop within reach); every start reaches every other (fords cut).
Fog of war per player (unexplored black, explored dimmed with buildings remembered, visible); day and night (a 12
minute cycle: windows glow at night, the sun swings round).

## Controls and UI

RTS camera (pan by edge, drag (middle/space) or WASD/arrows, rotate Q/E or right-drag with Alt, zoom wheel or pinch,
bounds), box select, click and shift-click, double-click for all of a type on screen, right-click to move, gather,
attack, build, repair; control groups Ctrl+1–9 (1–9 selects, twice centres); hotkeys (B build menu, H hall, period
idle villager, Delete, S stop, F1 help); a ghost preview for placement (green / red, R to rotate, shift to queue
walls by dragging), a HUD (resources, population, age, idle villagers, clock), selection panel with stats and actions,
research queues, notifications ("Your village is under attack", age reached), a minimap (click and drag to move,
right-click to order), main menu (map size, difficulty, AI count, folk, seed), pause, game speed (0.5–4×), save and
load (localStorage, three slots + autosave), end screens with stats graphs, a first-match tutorial in steps, settings
(graphics quality: shadows, SSAO, LOD distance, render scale; audio volumes). Touch: one finger pans, tap selects, long
press commands, two fingers zoom and rotate.

## Audio

WebAudio only (audio.ts): chopping, mining, building hammers, sword clashes, bow twangs, arrow hits, collapses,
UI clicks, horns for alerts and age-ups; a soft ambient bed (wind and birds by day, crickets at night). No samples.

## Architecture

- `sim/` — the simulation, plain TypeScript, no three.js and no DOM (it runs in Vitest and headless): fixed 10 Hz
  ticks, a seeded RNG, typed-array grids. `defs.ts` (data), `map.ts`, `path.ts` (A* on the tile grid with a binary heap,
  line-of-sight smoothing, a cached flow field for group moves), `world.ts` (entities, commands, systems), `ai.ts`,
  `save.ts`. The game runs any number of ticks per frame (speed), and `window.__game.simulate(minutes)` runs them flat out.
- `view/` — three.js on threepipe: terrain, water, resources, buildings (grammar modules through RuntimeGeneratorPlugin,
  batched), units (instanced rigid parts), effects, selection, fog.
- `ui/` — DOM HUD, panels, minimap (2D canvas), menus.
- `audio.ts`.

## Performance plan

- **Batching** — a building's grammar is built by its module (RuntimeGeneratorPlugin); the game takes the built
  InstancedMeshes apart and puts their instances into shared pools, one InstancedMesh per (geometry, material, chunk of
  the map), so repeated pieces across all buildings draw once per chunk. Fixed lots per type make houses share
  almost all their piece meshes (generated pieces are cached by size).
- **LOD** — chunks near the camera draw the detailed pools; far chunks a coarse version of each building (the same
  grammar derived in a worker into plain bevelled boxes and colours, as the grammar explorer does), and units far
  away skip animation.
- **Rebuilds** — a queue, at most one build per ~120 ms (≈ 10–75 ms each), nearest the camera first, off-screen ones
  later; parameters quantised (Wealth and Wear in quarters) so they don't rebuild for small changes.
- **Units** — Kenney's characters are rigidly skinned (one bone a vertex): split into parts, each part an InstancedMesh
  for all units of a model, the clips baked to bone matrices, so 200 units are ~50 draw calls.
- **Nature** — treegen trees and rocks at their lowest LOD, instanced per chunk.

## Engine issues

Hit while writing the rts grammars; not fixed in the engine (generators/src/lib/grammar), for the grammar branch:

- **Errors don't name the rule.** A derivation error ("Split absolute sizes exceed scope dimension 14") says nothing of
  the rule, its arguments or its scope; the authors found theirs by patching `Interpreter.prototype._applyOps` in a
  scratch test. Repro: `Lot --> Split(X) { 20: A }` on a 14 m lot.
- **"Non-finite numeric value" for a floating slot with no room.** `Lot --> Split(X) { 14: A | ~1: B }` on a 14 m lot
  (or `~1: A | 1: B | ~1: A` on a 1 m lot) fails in comp.ts `resolveSplitSizes` with a NaN message instead of "the
  floating slots get no room".
- **Raw parser errors for a roof case that is not a rule name.** `Roof(Pyramid, 30) { Slope: Mat("T") I("T") }` gives
  nom's "TakeWhile1" (with the line); the message could say a case takes a rule name.
- **No include.** About 330 lines are pasted into each of the four military grammars (rts-barracks, -range, -stable,
  -workshop); a fix to the shared part has to be made four times.
- **A chamfered bevel box is 108 triangles where 44 would do** (`segments: 1` makes each face a 4×4 grid of
  half-bevels); several grammars use plain boxes for slabs, flags and glass to save them.
- **Materials per module**: every grammar module's registry makes its own material instances (registry.ts
  `_materials` per ShapeRegistry), so "Timber" in rts-house and "Timber" in rts-hall are two materials; the batched
  path batches per material and chunk, so the town's ~16 modules give ~400 batches where one shared instance per
  registry entry (a page-wide cache keyed by the entry's JSON) would give roughly a third of that.
- **Weathering under BatchedMesh** (for the batched draw path, `?batch=1`): weather.ts's vertex snippet reads the
  instance's matrix only. The change, in `generators/src/lib/grammar/weather.ts` after the `USE_INSTANCING` lines:
  ```glsl
  #ifdef USE_BATCHING
  weatherWorld = batchingMatrix * weatherWorld;
  #endif
  ```
  (`batchingMatrix` is in scope there: three's `batching_vertex` chunk declares it at the top of `main`), and the
  extension's cache key bumped. Without it a batched piece's grime, damp and soot go by its own height, not the
  world's. The fog (view/fog.ts) has the same two lines.
- Smaller: a split drops a hip's face profile (a second layer on a hip slope needs the Roof op again); the slot sizes
  of a Split see the scope after the rule's earlier ops (worth a line in the README next to the `split.i` note).

