# rts-set / siege: siege engines, carts and ships

Build: `bash demos/rts-set/run.sh siege <asset>` (from the repo root) writes `tmp/rts-set/siege/<asset>.glb`.
Shared helpers: `h.mjs` (beams placed by end points, chunky wooden wheels, ropes, corner-moved solids (`hexa`, `prism`),
swallowtail flags, swept boat hulls, moving-part groups with their pivot at the joint, delivery). The vehicle kit's
`kit/vehicle/tyre`, `rim` and `hub-mount` are modern road parts (ISO tyre sizes, alloy spokes, coil-overs), so the set
builds its own spoked wooden wheel with an iron tyre (`h.mjs` `wheel`). Metres, +Y up, origin on the ground at the footprint centre, front (muzzle, ram head, bow) +Z.
Ships: waterline at y = 0.

## Spec (written before building)

| asset | footprint x × z (m) | height (m) | silhouette parts | story props | moving parts (pivot) | budget (tris) |
| --- | --- | --- | --- | --- | --- | --- |
| mangonel | 2.7 × 4.3 | 3.4 (pennant) | low wheeled timber bed, tall stop frame with a padded crossbar, long arm cocked back over the bed with a big bucket | rock in the bucket, a pile of shot on the bed, rear windlass with handspikes and rope to the arm, team pad, side shields and pennant | `-arm` (torsion skein axle), `-wheels-f`, `-wheels-r` (axles) | 5,000 |
| trebuchet | 4.2 × 7.0 | 9.0 | two tall A-frames with side shores on long base skids; the long beam standing up and back at rest, the team-panelled counterweight box hanging between the frames | sling hanging from the tip with a stone in the pouch, rear windlass with hand wheels, two piles of shot | `-arm` (beam axle on the A-frame apex; counterweight box and sling ride on it) | 5,000 |
| battering-ram | 2.6 × 5.6 | 3.0 | steep gabled gallery roofed in hides, iron-capped ram head jutting from the front gable | lashed hides, team shield on the gable, ropes on the ridge | `-ram` (rope hangers at the ridge), `-wheels-f`, `-wheels-r` | 5,000 |
| ballista | 3.3 × 4.5 | 2.2 | wide bent bow arms and a big loaded bolt on a swivel post over a two-wheel carriage with a long trail | spare bolts tied on the trail, winch on the stock, team mantlet and fletching | `-bow` (swivel post top), `-wheels` (axle) | 5,000 |
| siege-tower | 4.0 × 4.5 | 10.3 | tall tapering timber tower, hide-covered front, crenellated top, raised drawbridge | team banner on top, braces and ladders visible on the open sides | `-bridge` (hinge at its bottom edge), `-wheels-f`, `-wheels-r` | 5,000 |
| supply-cart | 2.6 × 4.1 | 2.7 (pennant) | two big wheels, a staked plank bed, long shafts on a prop leg | sacks, barrels, a crate under a team tarp, team pennant | `-wheels` (axle) | 2,500 |
| fishing-boat | 2.0 × 5.4 | 4.3 above water | small open hull, single mast with a square sail (team stripe), team top strake | net heaped in the stern and drawn over the side with floats, oars, fish basket | none | 2,500 |
| transport-ship | 4.9 × 15.4 (with rudder, bowsprit) | 13 above water | broad deep cog hull, stern castle with merlons, fighting top, one big striped team square sail | crates, barrels and sacks on deck, team shields on the castle | `-sail` (yard on the mast) | 6,000 |
| war-galley | 8.8 (oars out) × 20 | 10.3 above water | long low hull with an iron ram at the waterline, curled stem and sternpost, nine oars a side, one mast with a striped sail | team shields along both rails, benches and gangway, stern deck with a steering oar | `-sail` (yard on the mast) | 6,000 |

Materials: palette only, at most six an asset. Team colour on mantlets, pennants, shields, sails.
(The table was written first; the footprint and height columns now hold the built numbers where they moved.)

## Rounds

Each round is a GPU sheet (RTS, close, wire) plus a 4-view review sheet (RTS, close, side from -x, rear).

- **mangonel** - r1: arm lay at 11 degrees and hid behind the torsion posts and stop frame: the asset read as a cart
  with a flag. r2: arm 2.6 m at 34 degrees with a bigger bucket and rock, so its diagonal makes the silhouette; cap
  beam over the skein removed (the arm could not have swung through it) and replaced by back braces; swallowtail
  pennant; side shields moved off the skein levers (they intersected); wheels lightened (unbevelled spokes, 12
  segments) to get under budget (5,248 -> 4,416).
- **trebuchet** - r1: cocked pose, long arm down to the rear windlass: from the RTS and close cameras the beam was
  hidden behind the A-frames and the box read as a block on stilts. r2: thicker tapered beam (no help). r3: rest
  pose: the long arm stands up and back 25 degrees, the sling hangs from the tip with its stone, the box hangs low
  between the frames; height 6.4 -> 9.0 m and the silhouette is now unmistakable. Deck joists added under planks
  that floated.
- **battering-ram** - r1: 5,184 tris; rope lashings unbevelled and the ram bands cut to 8 segments (4,880). Reads
  well first time; hides still look like boards (see weaknesses).
- **ballista** - r1: thin bow arms on a low bow, hidden behind a big team mantlet: read as a cluttered cart. r2:
  arms bent in two pieces, longer. r3: arms thicker and in timber-light against the dark frame, span 3.3 m, bow
  raised 0.42 m on a taller swivel post, loaded bolt bigger (r 6 cm, 2.3 m).
- **siege-tower** - r1: 5,316 tris and small wheels. r2: braces unbevelled (4,860), wheels 0.72 m with 8 spokes,
  vertical seam lashings on the hides, the banner rod fixed (it ran 1.6 m off to one side), girts set behind the hides
  and the hides held inside the corner posts (they were 1 cm apart: z-fight risk).
- **supply-cart** - r1: 3,036 tris, the middle stakes ran through the wheel rims. r2: wheels moved out to x 1.0,
  hidden bed beams unbevelled, 10-segment wheels, lighter sacks and hoops (2,460); wheels stood on a flat of the
  10-gon 3 cm above the ground, so `wheel()` now turns every wheel to stand on a rim vertex.
- **fishing-boat** - r1 read well (swept hull, team strakes and sail stripe). Foredeck and stern seat were
  1-2 cm thick near the ends (they scaled with the hull): rebuilt with absolute thickness. Net drape made vertical.
- **transport-ship** - r1: the rudder floated 0.6 m behind the stern. r2: rudder hung on the sternpost line with
  two iron pintles, aft merlons on the castle.
- **war-galley** - r1 read well. r2: shields 0.4 m and raised over the gunwale so the team colour reads along the rail.

## Results

Numbers from the sheet (`tmp/rts-set/siege/sheet.json`, read from the GLBs as loaded). Draws: static object one per
material, plus one per material for each moving part.

| asset | triangles | draws | materials | budget met? | moving parts (pivot) |
| --- | --- | --- | --- | --- | --- |
| mangonel | 4,416 | 17 | 6 | yes (5,000) | `-arm` (0, 1.02, -0.10), `-wheels-f` (0, 0.55, 1.2), `-wheels-r` (0, 0.55, -1.2) |
| trebuchet | 4,060 | 12 | 6 | yes (5,000) | `-arm` (0, 4.6, 0.3) |
| battering-ram | 4,880 | 15 | 6 | yes (5,000) | `-ram` (0, 2.45, 0), `-wheels-f/-r` (0, 0.5, ±1.55) |
| ballista | 3,748 | 13 | 5 | yes (5,000) | `-bow` (0, 1.62, 0.45), `-wheels` (0, 0.55, 0.4) |
| siege-tower | 4,860 | 15 | 6 | yes (5,000) | `-bridge` (0, 5.72, 1.53), `-wheels-f/-r` (0, 0.72, ±1.15) |
| supply-cart | 2,460 | 9 | 6 | yes (2,500) | `-wheels` (0, 0.66, 0) |
| fishing-boat | 1,912 | 6 | 6 | yes (2,500) | none |
| transport-ship | 4,780 | 10 | 6 | yes (6,000) | `-sail` (0, 10.4, 0.9) |
| war-galley | 4,152 | 8 | 6 | yes (6,000) | `-sail` (0, 8.6, 1.2) |

Builds are deterministic (mangonel rebuilt byte-identical).

Weaknesses (honest):

- Draw counts are high on wheeled engines (13-17): every moving part carries its own timber / timber-light / iron
  draws. Fewer draws would need the wheels in one material or a texture atlas.
- mangonel: shot reads light grey and faceted (icosphere level 1); the skein and levers are mostly hidden.
- trebuchet: the counterweight is rigid on the arm (no separate hinge part), and the sling is rigid on the arm too,
  so a swing animation will look stiff. The box is partly hidden between the frames from the front.
- battering-ram: the hides read as brown boards (leather and timber are close in value); no irregular hide outline.
  The ram swings about one pivot while two parallel ropes would translate it: fine for small swings only.
- ballista: still the weakest silhouette of the set - busy at RTS distance, the carriage and trail compete with the
  bow. The bolt is part of `-bow` (no separate bolt to fire).
- siege-tower: the bridge is vertical while the front rakes back, leaving a 0.3 m gap at its top; no ropes to raise
  it; the fighting top is empty.
- supply-cart: cargo is generic; sacks are plain cloth lathes.
- fishing-boat / transport-ship / war-galley: hull ends are capped sweeps (small blunt n-gons, hidden by the posts);
  oars are static (no per-oar pivots: one object a side cannot pivot each oar); the cog's castle is a plain block
  with merlons; ship sails and sheets ride on `-sail` so the sheets' deck ends move with it.

