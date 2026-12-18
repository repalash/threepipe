# rts-set / military

Military and service buildings for the RTS set (ART.md). One build script per asset, `kit.mjs` is this set's
helper (bevelled boxes, beams between points, chamfered lathed posts, profile prisms with auto-oriented winding,
pivoted groups for moving parts, stepped tile-course roof profiles).

Build: `bash demos/rts-set/run.sh military <asset>` from `/home/user/tpme`; GLBs in `tmp/rts-set/military/`.

## Spec

Footprints in RTS tiles of 2 m (origin at the footprint centre, front +Z). Heights to the highest point.

| asset | footprint | height | silhouette (what the black shape says) | story props | moving parts | materials (max 6) | budget |
| --- | --- | --- | --- | --- | --- | --- | --- |
| barracks | 4x4 tiles (8 x 8 m) | ~8.5 m (flag) | long stone hall with a steep tiled roof + a crenellated square tower with a flag at one end + a palisade-fenced yard in front with two tall gate posts carrying team pennants | weapon rack with spears, swords and shields; training dummy in a pot helm with a team shield; a practice pell; team banners and a shield-and-crossed-swords plaque on the hall | gate leaves `barracks-gate-l`, `barracks-gate-r` (pivot at the hinge) | stone, timber, roof-tile, team, iron, thatch | 6,000 |
| archery-range | 4x4 tiles (8 x 8 m) | ~5 m | covered shooting stand (open post shed, lean-to roof) at the back, a lane of three oversized round straw targets on A-frame easels at the front, each target ringed white/team | arrow barrels with arrow bundles, a bow rack, a shooting-line rail | none | timber, timber-light, thatch, cloth, team, stone | 6,000 |
| stable | 4x3 tiles (8 x 6 m) | ~5.5 m | long low thatched shed whose whole front is a row of stalls with half doors, a hay-loft door and hoist beam in the gable | hay bales, water trough, hitching rail, saddle on the rail | stall half doors (top leaves) `stable-door-*` | timber, timber-light, thatch, stone, water, team | 6,000 |
| blacksmith | 3x3 tiles (6 x 6 m) | ~7 m | open-fronted workshop under a tiled lean-to dominated by a huge stone chimney stack; the forge hearth glows | anvil on a stump, quench barrel, weapon rack, grindstone | none | stone, timber, roof-tile, iron, fire, team | 6,000 |
| siege-workshop | 4x4 tiles (8 x 8 m) | ~7.5 m | big open-fronted timber shed on tall posts, a half-built trebuchet frame sticking out of it, a jib crane | timber stacks, a big wheel leaning, rope coils | crane jib `siege-workshop-crane` | stone, timber, timber-light, roof-tile, rope, team | 6,000 |
| chapel | 3x4 tiles (6 x 8 m) | ~11 m (spire) | small stone nave with a steep roof and a square bell tower with a spire at the front | bell in the tower, team banner on the door, a stone cross | bell `chapel-bell` (pivot at its axle) | stone, stone-dark, roof-tile, timber, gold, team | 6,000 |
| tavern | 3x3 tiles (6 x 6 m) | ~8 m | two-storey timber-framed inn with a jettied upper floor, a big hanging sign on a bracket, a tall chimney | barrels and a bench outside, a tankard sign | hanging sign `tavern-sign` (pivot at its hooks) | stone, plaster, timber, roof-tile, team, timber-light | 6,000 |

Priority is the order above; quality first.

## Rounds

GPU sheet (`demos/rts-set/sheet`, host folder `~/ij-work/rts-military`, port 8872) after every round; sheets in
`tmp/rts-set/military/<asset>-r<n>.png`, the final one `military-sheet.png`.

- **barracks**
  - r1: hall + tower + yard. The roof did not sit on the walls: the wall plate, buttress caps and stone gable poked
    through the tile courses; the crest sat inside the roof; 7,302 tris. The static object's origin was the first
    part's position, not the footprint centre (see tool notes).
  - r2: roofs fitted to the wall plate (`roofFit`), a cross-gabled entrance bay, lower buttresses, quoins and a string
    course on the tower, bevels dropped on small parts; 6,042 tris. Crest on the bay gable was lost under the verge,
    slit lintels read as "T" marks.
  - r3: crest moved to the tower's yard face (big team shield, crossed swords), king-post truss in the bay gable, wider
    slits, fence runs trimmed; 5,994 tris. Final pass: gate leaves now open into the yard (they opened outward), roof,
    tower and fence pulled inside the 8 x 8 m footprint.
- **archery-range**
  - r1: targets and backstop read at once; the stand was a thatch box with king posts poking through the roof.
  - r2: stand turned gable-to-front with trusses under the roof line (`roofFit.under`), team ridge cloth, bow rack and
    bench inside.
  - r3: thatch courses for texture; final pass pulled the stand inside the footprint.
- **stable**
  - r1: upper stall leaves swung flat against the wall covered the neighbouring stalls; horses were blobs.
  - r2: leaves open out of the wall (moving parts), bigger horse heads with dark muzzles, team blankets on two doors,
    a ventilation cupola with the pennant on the ridge.
  - r3: building fitted to 8 x 6 m, paddock rails round the front corners, hay pile moved into the paddock.
- **blacksmith**
  - r1: gable workshop with the forge at the back: the chimney read, the forge did not (hidden under the roof).
  - r2: tried a lean-to rising to the front: the roof top faced the camera and hid the forge completely. Rejected.
  - r3: the stack moved to the front-left corner with an arched fireplace in its foot and a hearth table of coals in
    front of it, so the glow is seen from the RTS camera; gable workshop with a bench and tool board behind.
- **siege-workshop**
  - r1: open front gable shed, half-built trebuchet, crane, stock. Crane jib too short to read.
  - r2: longer, higher jib. Bounds 9 m: the load beam and the roof were outside the footprint.
  - r3: load turned along z, shed moved into the footprint.
- **chapel**
  - r1: nave, apse, bell tower and spire read; sloped buttress caps came out as white fins; 8.7 m deep.
  - r2: plain stepped buttresses, nave shortened to fit 8 m. Final pass: larger team banner, apse roof inside footprint.
- **tavern**
  - r1: jettied inn read well; the bunting hid under the eave and the bracket sign was small and outside the footprint.
  - r2: team-painted shutters instead of bunting, a signpost in the yard with a big team board and tankard (moving
    part), keg moved to the east side, roof overhang trimmed to stay in 6 x 6 m.

## Results

Triangles and draws as the sheet counts them (whole GLB, moving parts included). Bounds are world bounds of the GLB.

| asset | tris | draws | materials | budget | moving parts | bounds x / y / z (m) |
| --- | --- | --- | --- | --- | --- | --- |
| barracks | 5,994 | 8 | stone, timber, iron, roof-tile, team, thatch | 6,000 met (6 to spare) | `barracks-gate-l`, `barracks-gate-r` | -4.05..4.00 / 9.08 / -4.01..3.97 |
| archery-range | 4,784 | 6 | stone, timber-light, timber, thatch, cloth, team | 6,000 met | none | -3.95..3.90 / 4.41 / -3.83..3.97 |
| stable | 3,394 | 14 | stone, timber-light, timber, team, thatch, water | 6,000 met | `stable-door-1..4` | -3.88..3.96 / 6.78 / -2.95..2.88 |
| blacksmith | 2,978 | 6 | stone, timber, iron, roof-tile, fire, team | 6,000 met | none | -2.98..2.97 / 7.55 / -2.97..2.85 |
| siege-workshop | 4,360 | 10 | stone, timber-light, timber, roof-tile, team, rope | 6,000 met | `siege-workshop-crane` | -3.91..3.52 / 7.50 / -3.88..3.36 |
| chapel | 3,344 | 8 | stone-dark, stone, roof-tile, timber, team, gold | 6,000 met | `chapel-bell` | -2.35..2.35 / 12.20 / -3.95..3.83 |
| tavern | 3,226 | 10 | stone, timber, timber-light, plaster, team, roof-tile | 6,000 met | `tavern-sign` | -2.98..2.98 / 9.64 / -2.97..2.70 |

Weaknesses still visible (honest list):

- barracks: at the budget limit; plain untextured stone walls; the roof overhang hides most of the hall facade from the
  RTS camera (the banners and door read only in the close view); 5 cm of the west gable sticks past the footprint.
- archery-range: the front-right quarter is sparse; the thatch, timber-light and bales are all one yellow family.
- stable: horse heads are stylised blobs (grey "stone"); 14 draws because each of the four door leaves has two
  materials; the roof is a big plain thatch field.
- blacksmith: the `fire` glow renders pale cream on the sheet, not orange (emissive 2 is tone-mapped to near white);
  the bellows reads as a bench; the workshop behind the stack is generic.
- siege-workshop: the crane mast stands in front of the shed and clutters the RTS view; the jib is thin from above;
  the spare wheel is hidden behind the shed.
- chapel: 12.2 m tall (spec said ~11); the nave windows are mostly hidden behind the buttresses; the bell is only a
  glint in the belfry.
- tavern: 9.6 m to the chimney top; the ground-floor door is under the jetty and dark.

## Tool notes

- `lib.mjs` `deliver` joins into the first object in the document, so the delivered asset's origin is that object's
  position, not the footprint centre. `kit.mjs` works round it: `begin()` puts a 1 cm anchor at the world origin
  first, and `k.deliver()` deletes the anchor's vertices after the join and checks the origin is (0, 0, 0).
- Moving parts need their origin at the joint, and there is no "set origin" command. `kit.group()` uses the same
  anchor trick at the pivot.
- `transform {rotate, pivot: "origin"}` turns about the world origin, not the object's origin.
- A `sweep` along +x maps a profile point (u, v) to (z = u, y = -v). A profile wound one way gives an inside-out
  solid (negative volume) with no warning. `kit.prism()` measures the winding and reverses it when needed, and
  `checkSolids()` validates every part (closed, volume > 0).
