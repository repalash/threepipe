# fortifications

Stone walls, towers, a palisade kit, the castle and an outpost for the rts-set (ART.md). Metres, +Y up, +Z out of the
fortification (the enemy side), origin on the ground at the centre of the footprint. RTS grid: tiles of 2 m.

## Spec

| asset | footprint (tiles) | height | silhouette parts | story props | team colour | moving parts | budget |
| --- | --- | --- | --- | --- | --- | --- | --- |
| wall-straight | 4 x 2 m (2 x 1) | 6.1 m (walk 4.5) | battered plinth, 1.7 m body, string course, breastwork on stepped corbels, 4 merlons at a 1 m pitch, inner kerb | proud ashlar stones | hanging banner | - | 800 |
| wall-corner | 2 x 2 m (1 x 1) | 11.8 m | square turret, corbelled crown, pyramid tile roof on posts, cross slits, walkway doors on both joining faces | timber walkway doors | flag | - | 800 (wall); 3,000 if counted as a tower |
| wall-end | 2 x 2 m (1 x 1) | 6.1 m | wall stops in a battlement that turns the corner, plinth and string course wrap the end | iron-runged ladder up the inner face | banner on the end face | - | 800 |
| wall-gate | 8 x 4 m (4 x 2) | 10.5 m | two square towers with crowns, round arch 2.6 x 4.2 m, voussoirs, quoins, machicolated battlement | raised portcullis, torches, garrison doors with steps | banners, flags | `wall-gate-leaf-l`, `-r` (hinges x = -/+1.28, z = 0.6) | 3,000 |
| watch-tower | 4 x 4 m (2 x 2) | 13.8 m | stone base, four splayed posts with X bracing, plank lookout at 7.3 m, oversized thatch pyramid | ladder, warning bell, barrel, crate, spear rack | banner, flag | - | 3,000 |
| stone-tower | 4 x 4 m (2 x 2) | 14.9 m | round tower, plinth, string course, slits in three tiers, corbelled crown of 10 merlons, roofed watch room with conical tile roof | wall spurs and walkway doors at 4.5 m (fits the wall kit), door up steps | banner, flag | - | 3,000 |
| palisade-straight | 4 x 2 m (2 x 1) | 4.3 m | 12 sharpened logs at 1/3 m (tile across joints), binding rails, berm | walkway on posts | shield | - | 800 |
| palisade-corner | 2 x 2 m (1 x 1) | 6.1 m | thick corner post, logs on the same pitch, berm L | fighting platform | pennant, shield | - | 800 |
| palisade-gate | 6 x 2 m (3 x 1) | 5.0 m | two thick gate posts, log lintel lashed with rope | walkways both sides | banner | `palisade-gate-leaf-l`, `-r` (hinges x = -/+1.22, z = 0.2) | 3,000 |
| castle | 12 x 12 m (6 x 6) | 15.0 m | curtain ring, 4 round corner towers with cone roofs, gatehouse with 2 bartizans, square keep with 4 corner turrets and a roof hut | well, weapon rack, barrels and crates, keep stair | keep turret roofs, banners, flags | `castle-gate-leaf-l`, `-r` (hinges x = -/+1.05, z = 5.05) | 10,000 |
| outpost | 4 x 4 m (2 x 2) | 5.2 m | four log legs, plank platform at 3 m, log railing, sloping cloth canopy | ladder, campfire with stones, log bench, crate | canopy, pennant on a spear | - | 2,500 |

Kit rules: wall runs join on the wall's centre line (z = 0 of a run); straights are 4 m between square joint faces
(no bevel on joint edges, so runs meet without a groove); merlons sit on every x = k + 0.5 so the 1 m pitch carries
across joints; the corner joins at x = -1 and z = -1 (a straight turned +90 degrees about y runs along -z, outer face
+x); the gate and the stone tower join at x = -/+4 and -/+2 with spurs in the wall's section. The palisade logs sit on
z = 0.2 at a third of a metre, the walkway behind them (-z). Moving parts swing inwards (-z) about their own origin.

## Files

- `fort.mjs` - the builder (`Kit`: named primitives, prisms, bevels that skip joint edges, material remap, paint once
  per palette name) and the shared parts: wall section `W`, `wallRun`, `battlement`, `crownRect`, `plinthRect`,
  `slitCutters`, `banner`, `flag`, `torch`, `roofPyramid`, `post`, `ladder`, `barrel`, `crate`, palisade `P`, `log`,
  `logRow`, `berm`, `shield`, `frustum`, `tris`, `tagTris` (`TRI_DEBUG=1` prints triangles per build tag).
- One script per asset (`bash demos/rts-set/run.sh fortifications <asset>`).
- `wall-run.mjs` - the sheet cases, not assets: each piece built by its own script's `build` and placed on the grid as
  a player would (nothing adjusted). `LAYOUT` = (none) wall kit run, `tower` stone tower in a run, `palisade` palisade
  kit run, `open` the three gates with their leaves swung open about their pivots. It writes `wall-run.glb`; rename it
  to `<layout>-run.glb`.

## Results

Final sheet: `tmp/rts-set/fortifications/sheet.png` (stats `sheet.json`), rendered on the GPU host (ANGLE Metal).

| asset | triangles | draws | materials | budget met | moving parts |
| --- | --- | --- | --- | --- | --- |
| wall-straight | 452 | 6 | stone, stone-dark, team, team-dark, timber, iron | yes (800) | - |
| wall-corner | 848 | 6 | stone, stone-dark, timber, roof-tile, iron, team | no against 800 (wall), yes against 3,000 (tower) | - |
| wall-end | 472 | 5 | stone, stone-dark, timber, iron, team | yes (800) | - |
| wall-gate | 2,942 (static 2,566 + 2 x 188) | 10 | stone, stone-dark, timber, iron, team, fire | yes (3,000) | 2 leaves |
| watch-tower | 1,912 | 6 | stone, timber, timber-light, thatch, iron, team | yes (3,000) | - |
| stone-tower | 1,952 | 6 | stone, stone-dark, timber, iron, roof-tile, team | yes (3,000) | - |
| palisade-straight | 448 | 6 | dirt, bark, timber-light, timber, team, iron | yes (800) | - |
| palisade-corner | 428 | 6 | dirt, bark, timber-light, timber, iron, team | yes (800) | - |
| palisade-gate | 812 (static 596 + 2 x 108) | 12 | dirt, bark, timber-light, rope, timber, team | yes (3,000) | 2 leaves |
| castle | 7,822 (static 7,702 + 2 x 60) | 10 | stone, stone-dark, roof-tile, timber, iron, team | yes (10,000) | 2 leaves |
| outpost | 1,188 | 6 | bark, timber, timber-light, team, stone, fire | yes (2,500) | - |

Footprints (GLB bounds): every asset's ground contact is inside its tiles. Above the walls some roofs and flags
overhang: wall-corner roof +-1.25 (0.25 past its tile at 9.3 m), watch-tower thatch +-2.25, castle corner-tower roofs
+-6.26 and gate bartizan roofs to z 6.6, wall-gate tower flag to x 4.05.

### Rounds

1. Wall-straight alone: read as a wall, but 888 triangles (fully bevelled merlons, bevelled accent stones).
2. Corner turret (2 m square) read as a chimney: lowered it and gave it a tile pyramid roof on posts and a flag; built
   the gate (4,420 triangles, 9 materials) and the first combined run (joints clean, no gaps, merlon pitch continuous).
3. Budgets: top-edge-only bevels on merlons and breastworks (44 to 20 triangles), 4-point corbels, unbevelled accent
   stones and quoins, fewer gate-tower merlons, upper side slits dropped: gate 2,942. Material remaps to 6 per asset.
   Added wall-end; its ends meet the straight's section exactly (plinth battered on three sides only).
4. Towers: stone tower's merlons were all in one spot (radial `array` turns about the object origin; fixed with
   `applyTransform` first); a 0.4 m gap showed where a wall met the round face, fixed with wall spurs to x = -/+2.
   Watch tower round 2: board-and-batten lookout walls, spear rack moved to the front where the camera sees it.
5. Palisade: logs as open shells (no hidden caps) halved the triangles; the corner's rotated berm stuck out as a spike,
   replaced by an L of frustums in the straight's section.
6. Castle: keep turret roofs in the team colour (the reference's team read is its roofs; flags and banners alone were a
   small part of the view, judged by eye). Gatehouse pulled 0.15 m back inside the 12 m footprint and the leaf hinge moved clear of
   the portcullis.
7. String course added to the wall section (carried through the end and the tower spurs); banners shortened so they
   end above it and hang inside the footprint; torches moved off faces where they poked past the tile; wall-end ladder
   lowered (its rails read as stray sticks above the battlement); outpost canopy given back legs up to its low edge.
8. `open` case: all six leaves swing about their hinges and stay on their jambs.

### Weaknesses (honest)

- The palette's `stone` renders near white on the sheet: large wall faces are flat and low-contrast next to the
  reference, which carries its stone with bevel highlights and a darker trim. Only the corbels, plinth and string
  course break it up.
- wall-straight: merlons are plain blocks with a top chamfer only (vertical edges sharp, to save budget). The inner face
  is bare. Every straight carries a banner unless built with `bannered: false`; long runs of it repeat.
- wall-corner is 848 triangles: over the 800 wall-segment budget if it is a wall piece. Its 2 m tile makes it a thin
  turret; it reads, but it is the weakest silhouette of the kit.
- wall-end is one-handed (outer face +z, joint at -x). Capping the other end of a run needs a mirrored instance
  (scale x -1) in the engine; I could not mirror it in the modelling tool (see tool problems).
- The gate tower's walkway doors show above a joining wall as small orange "windows".
- palisade: the walkway is only visible from inside; from the RTS camera the pieces are a brown fence with a shield.
  Log heights repeat per seed.
- castle: busy from the RTS camera (11 roofs: 4 towers, 2 bartizans, 4 keep turrets, the roof hut); the walk-ways have no stairs up; the courtyard props are small at
  that distance.
- outpost: the canopy is a thin slab, nearly invisible edge-on in the close view; there is no plinth or ground patch.
- Roofs and flags overhang the footprint as listed above.

### Tool problems

1. `transform {object, angle, axis}` without `pivot` (or with `pivot: "origin"`) turns the object about the world
   origin, not the object origin the help text promises. Repro (CLI session):
   `{op:'primitive',type:'cube',name:'b',position:[5,0,0]}` then `{op:'transform',object:'b',angle:Math.PI/2,axis:'y'}`
   gives position [0, 0, -5]; `rotate: [0, Math.PI/2, 0]` does the same. Workaround: pass `pivot` (the object's
   `inspect` position) explicitly; the `open` case does.
2. `applyTransform` and `join` with a negative scale do not flip face winding (Blender flips it when the determinant
   is negative), so the result is inside out. Repro: cube at [3,0,0], `transform {scale: [-1,1,1], pivot: [0,0,0]}`,
   `applyTransform`: signed volume -1 (was +1); joining a mirrored cube into another gives volume 0. Workaround: none
   in the tool; wall-end is not mirrored.
3. Radial `array {angle, pivot}` on a primitive made with `position` turns about the object origin (the box centre),
   so every copy lands on the first. Expected or not, `pivot` reads like a world point; `applyTransform` first works.
4. The shared scratchpad: another agent overwrote a helper there (my scripts now live in
   `scratchpad/fortifications/`). An early CLI session of mine without `--out-dir` may have written
   `/home/user/tpme/modelling-session/transcript.json` (untracked); other agents' sessions may write there too, so I
   left it.
