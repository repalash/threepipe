# Roads and rail kit (props set 7): spec

Twelve kit pieces (30 catalog rows with their variants) and an assembled test layout: a modular road and rail kit
whose pieces join on one grid. They serve the inventory's Infrastructure branch (revision 6): rail track
(`rail-track`, score 20: straight, curve, switch, buffer stop), road segment (`road-segment`, 18: 2-lane, 4-lane, dirt,
cobble, one-way), tunnel portal (`tunnel-portal`, 18: road, rail), intersection (`intersection`, 15: T, cross,
roundabout), sidewalk and curb (`sidewalk`, 9: straight, corner, driveway cut) and level crossing (`level-crossing`,
7: barriers, lights). Built like sets 1 to 6 (demos/props-set: the modelling command API on the mesh kernel, run.mjs
checks, catalog.mjs export). Set id `roads`.

The truth is published standards and design details: UK DMRB (CD 116, CD 127, CD 352), the UK Traffic Signs Manual
chapter 5, DfT Inclusive Mobility, council standard details, the MUTCD (11th edition, via WisDOT), the EU
infrastructure TSI, the ARTC track code, DB turnout data and makers' sheets (size only). Generic: no country's branded
signage, no sign legends, no maker's design.

Every number has a source or is marked **(chosen)**. "Read" means I read the page or PDF text (or rendered the
drawing); "snippet" means only a search summary was seen: those numbers are weaker and say so. Sources: section 8.
Scratch notes and downloads: `/tmp/claude-0/s/766870173900/scratchpad/roads/`.

Status: **approved** (every recommended answer, 2026-12-31); **built, gate 2 passed** on the fixed kernel (manifold-3d 4.0.0), **GPU-reviewed** (ANGLE Metal), phase 3 (sections 10 and 11). Photo overlays: not achieved (section 11.4).

**Not in the set, and why.** Highway, ramps, overpass, parking, toll booth, platform, catenary, signals, tram track:
other inventory assets with their own sources; the kit's grid and sections leave room for them. A rail diamond
crossing (two tracks crossing at grade): rare on the 1:9 geometry here and a frog-heavy piece; later. Text and
arrows on the road (one-way arrows, legends): need TSRGD working drawings I did not read; later.

## 0. Kit rules (the pieces must join)

### 0.1 The assets

| # | Folder id (catalog name) | What | Size (footprint) | Key source |
| --- | --- | --- | --- | --- |
| 1 | `road-segment` (road_segment) | straight road with kerbs, footways and layers; variants 2-lane, 4-lane, one-way, cobble, dirt | 12 x 12 m (4-lane 12 x 20) | DMRB CD 127 (lanes 3.65), N. Yorks A1 (layers), TSM ch 5 (markings) |
| 2 | `road-curve` (road_curve) | 90° bend, centreline R 36 m; 2-lane, 4-lane | 42 x 42 m | TxDOT RDM Table 4-4 (20 mph: R ≥ 107 ft) |
| 3 | `road-junction-t` (intersection_t) | T junction, 6 m kerb returns, dropped kerbs, give-way line; main 2- or 4-lane | 36 x 24 m | Manual for Streets 6.3 (radii), Inclusive Mobility 4.11 |
| 4 | `road-junction-cross` (intersection_cross) | crossroads, same rules | 36 x 36 m | same |
| 5 | `roundabout` (roundabout) | compact roundabout, ICD 32 m, overrun area, splitter islands, four 2-lane arms | 48 x 48 m | DMRB CD 116 (3.5, 3.6, 3.7, Table 3.8) |
| 6 | `sidewalk` (sidewalk_kerb) | kerb, channel, footway and edging; variants straight, corner, dropped crossing, driveway | 12 x 2.5 m | Edinburgh detail 11101 (kerb), Inclusive Mobility (widths, drops) |
| 7 | `rail-track` (rail_track) | ballasted track, 60E1 rails, B70-class sleepers at 600 mm; single, double | 12 x 4.8 m (double 12 x 8.8) | EN 13674-1 60E1 (ArcelorMittal), EU INF TSI, ARTC CoP s4 |
| 8 | `rail-curve` (rail_curve) | 15° of a R 300 m curve; six make 90° on the grid; single, double | 78.5 m of arc | TSI 4.2.3.4 (R ≥ 150 m), turnout radius 300 |
| 9 | `rail-turnout` (rail_turnout) | EW 60-300-1:9 turnout, left or right; variants free end, siding (parallel at 4.0 m), crossover | 36 x 7 m; 72 x 9 m | DB turnout table (R 300, 6.3402°, 50 km/h) |
| 10 | `buffer-stop` (buffer_stop) | friction buffer stop on 12 m of track | 12 x 4.8 m | buffer height and spacing (RIV via Wikipedia) |
| 11 | `level-crossing` (level_crossing) | 2-lane road over single track, panels, half barriers, lights; variants passive, double track | 36 x 12 m | INDOT 47-1.0 (profile), MUTCD 8B/8D (gates, lights) |
| 12 | `tunnel-portal` (tunnel_portal) | portal headwall, wing walls and 12 m of lining; variants road, rail single, rail double, lining | road 24 x 17 m | DMRB CD 352 Table 4.12, CD 127 Table 4.1, EN 15273 GC |

Ids: kebab-case, checked unique against demos/props-set (only `road-barrier`, `guard-rail` and `railing` share a
word; none of the ids above exists). The catalog names follow the inventory ids where they match. A shared module
folder `roads/` (like `kit/` and `castle/`) holds this set's helpers and the test layout; it is not a catalog prop.

### 0.2 Frame, grid and datums

- Metres, y up. A straight piece runs along x; its front (+z) is its left kerb side. Left and right are the model's own
  (glTF: left is +x when facing +z).
- **Grid G = 4.0 m (chosen).** It is the track spacing (4.00 m, TSI Table 4 for 200 to 250 km/h; ≥ 3.80 m for 160 to
  200 km/h) and divides the road corridors (12 m, 20 m).
- **Route lines** (road centrelines, track centrelines) lie on grid lines. **Piece ends** are planes on grid lines,
  square to the route (a curve's ends are radial planes; a 90° road curve and six 15° rail segments end on grid lines).
- **Lengths along a route are multiples of 12 m**: 12 m holds two 6 m centre-line modules (TSM diagram 1008:
  2 m mark + 4 m gap) and exactly 20 sleepers at 600 mm. Pieces join end to end with no gap and no overlap.
- **Road datum: y = 0 is the road surface at the kerb face** (the channel line). Every road piece shares it, so kerb
  tops (+0.125) and footways line up at every join and junction. The pavement layers go below (to −0.420), so road
  pieces use `meta.ground: false` and check the datum by landmarks instead.
- **Rail datum: a rail piece stands on its formation** (y = 0 is the top of the subgrade under the ballast), like every
  model so far, so it shows the ballast bed. Top of rail is then +0.696 (2.3).
- **How the two meet (open question 1):** recommended, a **shared formation**: rail pieces are placed 0.420 below the
  road datum, so the formations coincide and the top of rail is 0.276 above the road surface; the level crossing
  ramps the road up 0.276 m (1.11). The datum offset is a named constant (`RAIL_Y = -0.420`) in `roads/kit.mjs`.
- **Origins:** a straight piece at the centre of its footprint on the route line; curves at the arc centre; junctions
  at the crossing of their route lines; the turnout at the middle of its through route. Those not centred on their
  footprint use the new `meta.origin: 'route'` (section 6) and place their ends by landmarks.

### 0.3 The sections (every join is between two identical sections)

**Road, 2-lane (corridor 12.0 m, centred on the route line):**

| z from the centreline (m) | Element | Source |
| --- | --- | --- |
| 0 | crown, +0.091 (3.65 x 1:40) | carriageway 7.30 = 2 x 3.65 (CD 127 Figure 2.1.1N1g, SU2, read); crossfall 1:40 (N. Yorks A1, read) |
| ±3.50 to ±3.65 | channel blocks 150 x 150, top at 0 at the kerb face | N. Yorks A1: 150 x 150 channel block, "channels only required when gradients is less than 1:80" (read); the kit is level |
| ±3.65 to ±3.775 | half-battered kerb 125 x 255, upstand 125 | Marshalls HB2 datasheet (125 x 255, read); Edinburgh detail 11101 (upstand 125, bed 150, haunch, read); CD 127 2.27.1 (urban: HB, upstand ≥ 100 mm, read) |
| ±3.775 to ±5.95 | footway, falls 1:50 to the kerb | Inclusive Mobility 4.2: ≥ 2000 mm, crossfall 1 to 2 % (read); width 2.175 + kerb = 2.30 **(chosen to fill the corridor)** |
| ±5.95 to ±6.00 | edging kerb 50 x 150 on a concrete bed | **(chosen size)** |

Layers (every layer parallel to its surface, each a closed part whose cut face shows at the piece ends):
- carriageway: surface course 45 mm, binder 60, base 90, sub-base 225 → formation 0.420 under the surface
  (N. Yorks A1 rev F 2025, "45mm Surface Course AC10, 60mm Binder Course AC20, 90mm Base Course AC32", Type 1 sub-base
  thickness varies with CBR; 225 **(chosen within)**; the capping layer below the formation is not modelled);
- footway: 20 mm surface, 60 binder, 225 sub-base (N. Yorks A1, read);
- kerb: on a 150 mm concrete bed with a haunch behind, 175 wide at the base (Edinburgh 11101, read).

**Road, 4-lane (corridor 20.0 m):** 4 x 3.65 = 14.60 m carriageway (CD 127 lane width; four lanes on a single
carriageway as TSM Table 2-3 names them), crown +0.183, footways 2.525 m (plus kerb and edging: 2.70 a side). **One-way:** the 2-lane section.

**Track, single (bed 4.825 m wide at the formation):**

| Element | Value | Source |
| --- | --- | --- |
| Gauge | 1435 mm between the heads' gauge faces, measured 14 mm below the running surface | TSI 4.2.4.1 (1 435 mm, read); 14 mm is the TSI's measuring depth for S&C (4.2.8.6, read); Wikipedia: 12.7 to 15.9 mm (read) |
| Rail | 60E1: height 172, foot 150, head 72, head depth 51, web 16.5 mm; 60.21 kg/m | EN 13674-1 via ArcelorMittal's 60E1 page (read) |
| Inclination | 1:40 toward the track centre | TSI 4.2.4.7: 1/20 to 1/40 (read); 1:40 **(chosen within)** |
| Pad | 10 mm under the rail foot | **(chosen)** |
| Sleeper | 2600 long, 300 wide at the base, 214 high at the rail seats, 175 at the centre | B70 class: 2600 x 300 (RailOne, snippet; the Themos B70 drawing shows 2600, 300 and 175, read); 214 (RailOne, snippet) |
| Spacing | 600 mm | **(chosen: European practice; not read)**; ARTC uses 667 mm for concrete (Section 2, snippet) |
| Ballast | 300 mm under the sleeper; shoulder 400 mm past the sleeper ends; side slope 1 in 1.5; crib and shoulder top level with the sleeper centre (+0.475) | ARTC CoP Section 4 Table 4.1 (heavy haul depth 300; shoulder 300 straight, 400 on curves under 600 m) and note 11 (slope 1 in 1.5), read. 400 everywhere **(chosen)** so straight and curved sections are identical at joins |
| Top of rail | 0.300 + 0.214 + 0.010 + 0.172 = **0.696** above the formation | derived |
| Bed width | 2.600 + 2 x 0.400 + 2 x 1.5 x 0.475 = **4.825** at the formation | derived |
| Double track | centres 4.00 m (one grid step); one merged bed, 8.825 m | TSI Table 4 (read) |

### 0.4 Markings (open question 2)

Default **(recommended)**: UK Traffic Signs Manual chapter 5 dimensions (2018, read), white, as most countries under
the Vienna convention mark white; right-hand traffic by default, `drive: 'left'` mirrors what depends on the side
(roundabout circulation, give-way and barrier sides). Variant `markings: 'us'`: MUTCD colours.

| Marking | UK default | US variant (MUTCD 11th ed., WisDOT copy, read) |
| --- | --- | --- |
| centre line, 2-lane | diagram 1008: 2 m mark, 4 m gap, 100 mm | double yellow solid, 150 mm lines, 100 mm apart **(150 chosen within 4 to 6 in; spacing ≤ 2 x line width, 3A.06)** |
| centre line, 4-lane | 1008, 150 mm (TSM 2.2.2) | as above |
| lane line | diagram 1005: 1 m mark, 5 m gap, 100 mm | white broken, 3 m line, 9 m gap, 150 mm: MUTCD's 10 ft / 30 ft "or dimensions in a similar ratio" (3A.06): 1:3 kept, module 12 m to fit the grid **(chosen)** |
| warning line (junction approaches) | diagram 1004: 4 m mark, 2 m gap | white broken as the lane line |
| give way at junctions and roundabouts | double broken transverse line 200 mm wide (TSM 6.2.2 for 1003.1); 600 mm mark, 300 gap **(chosen: TSM ch 3 not read)** | yield line triangles, base 12 to 24 in, height 1.5 x base (3B.19): 450 base **(chosen)** |
| edge lines | none on kerbed urban roads (TSM Table 2-5: 1012.1 "not normally used" at ≤ 40 mph) | none |

Markings are **thin raised geometry, 3 mm proud** of the surface **(chosen: thermoplastic thickness not read)**, each
dash a closed prism whose underside follows the crossfall (`allowOverlap` 1.5 mm into the surface, written). Not
decals: Node builds cannot rasterise a decal yet. They stay at every level (they are the road's identity, and
dropping them would pop the colour).

### 0.5 Slots

Reused from SLOTS: `concrete` (sleepers, kerbs, channels, edging, portal), `stone` (setts, portal masonry variant),
`rock-fines` (gravel road, sub-base edges, roundabout island mulch), `paint-white` (markings, barrier stripes),
`paint-red` (barrier stripes, crossing cross border, buffer beam), `reflective-yellow` (US centre lines),
`steel-galv` (the polished running band of the rail head, barrier masts), `steel-dark` (fastenings, point machine,
buffer frame), `rubber` (crossing panels, rail pads), `led` (barrier and crossing lamps), `aluminium` (boom).

New slots (lib.mjs, inside `// roads and rail (set 7)`):

| Slot | Colour | Roughness | Metalness | Why |
| --- | --- | --- | --- | --- |
| `asphalt` | `#3a3a3c` | 0.9 | 0 | the road surface and binder; `steel-dark` and `rubber` are other materials |
| `ballast` | `#8b8782` | 0.95 | 0 | crushed grey rock; `rock-fines` is the brown gravel of a farm track |
| `rust` | `#6a3d26` | 0.85 | 0 | rail web and foot, as rust is (craft.md: oxide is a rough dielectric); the bright band on the head stays `steel-galv` |

### 0.6 LOD rules for the set

As sets 5 and 6: switch at max(6, 3 x diag) and max(18, 9 x diag); 1 px = 0.000863 x distance; LOD 1 ≤ 0.5 and
LOD 2 ≤ 0.2 of LOD 0; under 1k triangles, one or two levels. And:
- **Repeated detail keeps its rhythm.** Sleepers stay as boxes at every level (0.30 m wide at 0.60 m pitch is 3 px at
  rail-track's LOD 2 distance); markings stay at every level; kerb joints (8 mm) go at LOD 1; setts (≥ 2 px only at
  LOD 0) become a flat course at LOD 1 at the setts' mean plane (farm rule 0.6).
- **Ballast reads as stone, not dough** (the rocks lesson): LOD 0 is a faceted surface (1.0 below); LOD 1 coarser facets;
  LOD 2 the plain trapezoid prism (stones are under a pixel there).
- A slot dropped at a coarser level has its reason next to `b.dropSlot` (fastening clips, 20 mm bars: 0.6 px at
  rail-track's LOD 1 distance).
- The 90° road curve and the 15° rail segment are long thin pieces: their LOD distances come from their own diagonals,
  as run.mjs does; the rail curve ships as 15° segments partly so that a whole 90° bend does not switch as one object.

## 1. The assets

Each asset: the truth, the parts as built (bottom up, each on the one below), **what makes it read as the real thing**
(the feature lines and proportions the GPU review checks against the reference photos), the photos, params and slots.

Reference photos: Wikimedia Commons files I saw **listed** on category pages (I did not open the images; the Commons
search API was rate-limited). At build time, pick two per asset, solve their cameras (skill gate 2) and hold one out.

### 1.1 road-segment: straight road (variants 2-lane, 4-lane, one-way, cobble, dirt)

Truth: section 0.3 and 0.4. Length 12 m (`length` 12 to 96 in 12 m steps).

Parts as built: `subbase-c` (Type 1 prism on the formation) → `base`, `binder`, `surface` (asphalt prisms of the
carriageway section, the crown at the centre) → `channel-l/r` (150 x 150 block rows, 8 mm joints at LOD 0) and
`kerb-l/r` (HB profile swept along x, on `kerb-bed-l/r` with its haunch, joints every 923 mm: 13 units of 915 + 8 mm
**(chosen)**, LOD 0) → `fw-sub-l/r`, `fw-binder-l/r`, `fw-surface-l/r` (footway layers, falling 1:50 to the kerb) →
`edging-l/r` (on its bed) → `mark-*` (centre-line dashes at 0 to 2 and 6 to 8 m from the piece's −x end, so every
12 m piece continues the module).

Variants:
- `4-lane`: section 0.3; centre line 150 mm, lane lines 1005 on both sides.
- `one-way`: two lanes the same way: a 1005 lane line, no centre line.
- `cobble`: the asphalt layers replaced by granite setts 100 x 200 x 100 mm **(chosen)** in courses across the road,
  10 mm joints **(chosen)**, on 30 mm of sand (N. Yorks A1: block paving on "30mm Sand to BS 7533-3", read) and the
  base and sub-base; the setts follow the crown; no markings (setts are not lined in the TSM's sense: **chosen**).
- `dirt`: gravel road, no kerbs: running surface 6.0 m **(chosen)** crowned 4 % ("at least 1/2 inch of crown per foot
  (approximately 4%)", Gravel Roads Maintenance and Design Manual, SD LTAP / FHWA, read), 150 mm gravel wearing course
  on 150 mm base **(chosen)**, shoulders 1.5 m each side falling 1:4 **(chosen)** to 0.375 m below the edge, then flat
  to the 12 m corridor edge. No centre line (TSM 2.2.6: omitted below 5.5 m; this is a rural track). Joins only to
  `dirt` pieces.

What makes it read as a real street:
- the kerb line: a crisp 125 mm upstand with a half-battered face (its top 125 mm set back about 20 mm: 81° face,
  Hardscape HB2 radius-unit datasheet, snippet; **chosen** for the straight unit) and a small top arris; at LOD 0 its
  joints every 0.92 m are what says "precast kerb";
- the channel blocks along the kerb: a pale concrete strip 150 mm wide that breaks the black asphalt edge;
- the crown: the road visibly rises 91 mm to the centre (seen in raking light and at the piece ends);
- the 2 m dash / 4 m gap rhythm, 100 mm wide (a dash is 20 times as long as it is wide);
- at the piece ends the layered cut: thin black surface, dark binder, darker base, light grey sub-base;
- cobble: each sett a slightly domed block with chamfered arrises, joints dark, courses square to the kerb.

Reference photos: `File:A52 Lane Markings - geograph.org.uk - 1065142.jpg` and
`File:Abridge - junction of Market Place and Abridge Rd (1) 6D.jpg` (Category:Road markings in the United Kingdom);
`File:2011 Carters yard Kerbs close.JPG` (Category:Kerbs in the United Kingdom); dirt: `File:A gravel road.jpg`,
`File:2017 Droga szutrowa w Starej Morawie 1.jpg` (Category:Gravel roads). Proportions to compare: dash length 20 x
its width; kerb upstand to lane width 1 : 29; footway to lane width 0.6.

Params: `length`, `lanes` (2, 4), `oneway`, `surface` (asphalt, setts, gravel), `markings` (uk, us, none), `drive`.
Slots: asphalt, concrete, rock-fines (sub-base faces), paint-white (reflective-yellow for us), stone (setts).
Tiles: `b.tile = {step: [length, 0, 0]}`.

### 1.2 road-curve: 90° bend

| | Value | Source |
| --- | --- | --- |
| Radius | centreline R 36 m (inner kerb face 32.35, outer 39.65) | TxDOT RDM 4.7, Table 4-4: low-speed urban, normal crown −2 %: 20 mph needs ≥ 107 ft (32.6 m), 25 mph ≥ 198 ft (read). 36 **(chosen on the grid, above the 20 mph minimum)**; our crossfall is 2.5 %, a little worse than the table's 2 % (the margin covers it: an assumption) |
| Widening | none | CD 127 2.2 note 1 sends lanes on curves under 400 m to CD 109 (not read): **(chosen: none)** |
| Markings | centre line in 9 modules of 6.283 m (2 m mark, 4.283 gap) along the 56.55 m arc | **(chosen: whole modules on the arc)** |

Built as the segment's section swept along the arc (a horizontal sweep: the frame does not twist, create.ts says so;
`zUp` keeps it level), kerbs and footways the same, kerb joints radial. Origin at the arc centre (`meta.origin:
'route'`); ends on the planes x = 0 and z = 0. Variants: 2-lane, 4-lane (R 36 on the centreline too: inner kerb
28.7 m). Param `radius` 24 to 60 in 4 m steps (open question 4).

Reads as real when: the kerb lines are true concentric arcs with no facets visible at 5 m (segments by the sag rule:
R 32 m needs about 96 per quarter at LOD 0); the dash rhythm continues round the bend; the crown stays on the
centreline.

Reference photos: Category:Road markings in the United Kingdom, `File:A56 towards Rising Bridge -
geograph.org.uk - 490973.jpg` (listed; whether it shows a bend is unchecked). Compare: kerb concentricity, footway width
constant round the bend.

### 1.3 road-junction-t and 1.4 road-junction-cross

| | Value | Source |
| --- | --- | --- |
| Kerb returns | radius 6.0 m at every corner | Manual for Streets Fig. 6.3: small radius "eg. 1 metre" (turns at 10 to 15 mph), large "eg. 7 metres" (20 to 30 mph), read; 6.0 **(chosen)** so a 12 m arm clears the returns |
| Dropped kerbs | at each arm's crossing point, just back from the returns (MfS 6.3.12: not on the curved kerbing, read): flush ±6 mm with a bullnose, 2.4 m wide, ramps of 1:12 down the footway, side transitions ≤ 1:11 | Inclusive Mobility 4.11 (read); 2.4 m **(chosen: the controlled-crossing width, more than the 1.2 m minimum)**; CD 127 2.27.5 (lowered kerbs flush or 6 mm, read) |
| Give way | at the minor arm(s): the give-way line (0.4) across the entry half | TSM ch 5; dims as 0.4 |
| Main road through | the centre line turns into the warning line (1004: 4 m mark, 2 m gap) past the mouth | TSM 2.4.9 (warning lines at junctions, read) |
| Junction surface | inside the box framed by the kerb lines, a Coons patch of the arms' crowned edge profiles: the main road's crown runs through, the minor road's crown fades to the main road's crossfall at the give-way line | **(chosen)**, the usual contouring; checked by slope and continuity |

Sizes: **T**: main along x, 36 m (mouth 7.30 + 2 x 6.0 returns, plus 8.35 each side), stem +z to 18 m past the main
centre line (z −6 to +18); **cross**: 36 x 36, four arms. Variant `main: 4-lane` (T only): the 20 m main section, a
2-lane stem. Origin at the crossing of the route lines (`meta.origin: 'route'` for the T).

Parts: the arms' sections as 1.1, cut and joined to the box surface; `kerb-return-*` (the HB profile on a 6 m arc);
`drop-*` (dropped-kerb units: bullnose kerbs flush, and two transition kerbs each side, **(chosen)** lengths 0.915);
the footway ramps; `mark-*`.

Reads as real when: the four kerb returns are clean quadrants meeting the straight kerbs tangentially; the dropped
kerbs read as a dip in the kerb line with the footway warping down to it; the give-way line's short double dashes
sit square across the minor road; no crown ridge crosses the main road.

Reference photos: `File:Abridge - junction of Market Place and Abridge Rd (1) 6D.jpg` (Category:Road markings in the
United Kingdom); `File:Elberton Road at the corner of Redhill Lane (geograph 6414058).jpg` (Category:Kerbs in the
United Kingdom). Compare: return radius to lane width (6.0 : 3.65), mouth width.

Tactile paving at the dropped kerbs (DfT guidance not read) is left for a later pass: a known gap, written in the
as-built.

### 1.5 roundabout: compact roundabout

| | Value | Source |
| --- | --- | --- |
| Type | compact: ICD 28 to 36 m, single-lane entries and exits, central island ≥ 4 m | DMRB CD 116 v2.1.0 (2023), definitions and 3.5, 3.5.1, 3.7 (read) |
| ICD | 32.0 m (8 grid steps) | CD 116 Table 3.8: a 12.0 m central island needs ICD ≥ 32.0 for the 15.5 m articulated design vehicle (R1 7.0, R2 15.0) (read) |
| Central island | Ø 12.0 m, kerbed (HB, 125 upstand) | CD 116 3.7, 3.7.2 (read); Table 3.8 row |
| Overrun area | r 6.0 to 10.0 m, raised behind a full-battered kerb with a 75 mm upstand, paved in setts | CD 116 3.8.1 (an overrun may be needed at compact roundabouts, read); CD 127 2.27.3 (full battered, 75 mm, "at features such as traffic islands and roundabouts", read); width and setts **(chosen)**; R1 7.0 (the truck's inner path) lies on it |
| Circulatory carriageway | r 10.0 to 16.0: 6.0 m wide | CD 116 3.6.7: compact ≤ 6 m so two cars cannot pass (read) |
| Entries and exits | flared from 3.65 to 5.0 m at the give-way line | CD 116 3.6: circulatory width 1.0 to 1.2 x the entry width → entry 5.0 to 6.0 (read); 3.28.11 exit similar to entry (read); 5.0 **(chosen)** |
| Splitter islands | kerbed teardrops between each entry and exit, 12 m long **(chosen)** | |
| Give way | 1003.1, 200 mm wide (approach marked with 1004) | TSM 6.2.2 (read) |
| Arms | four 2-lane arms to the piece edges at ±24 m | grid |

Circulation anticlockwise for right-hand traffic, clockwise with `drive: 'left'`. Parts: `island` (a sett or
`rock-fines` mulch top **(chosen: no grass slot)**), `island-kerb`, `overrun` (setts) and `overrun-kerb`,
`circ-*` (the circulatory surface, crossfall 2.5 % falling outward **(chosen)**), `splitter-*` with their kerbs, the
four arm sections, outer kerb ring and footway ring, dropped kerbs at the splitter crossings, `mark-*`.

Reads as real when: three concentric rings read from above (island, overrun, carriageway) with two different kerb
heights; the splitter islands' kerbs curve smoothly into the outer kerb; the entries visibly flare; the give-way lines
follow the ICD's curve.

Reference photos: `File:Roundabout, Aldeburgh - geograph.org.uk - 3585706.jpg`,
`File:Ladbroke Rd roundabout (769563146).jpg` (Category:Roundabouts in England). Compare: island to ICD ratio
(12 : 32), circulatory width to entry width (6.0 : 5.0).

### 1.6 sidewalk: kerb and footway (variants straight, corner, dropped, driveway)

The road pieces' edge as a piece of its own, for plazas, car parks, platforms' edges and custom layouts: channel row,
kerb, footway (layers), edging; 12 m long (`length` in 12 m steps), origin on the kerb face line.

Variants:
- `straight`;
- `corner`: a 90° kerb return of radius 6.0 (the junction's), footway round it;
- `dropped`: a pedestrian dropped kerb, as 1.3 (flush ±6 mm, 2.4 m, ramps ≤ 1:12, transitions ≤ 1:11; Inclusive
  Mobility 4.11, read);
- `driveway`: a vehicle crossover, 3.6 m of bullnose kerbs with a 25 mm upstand **(chosen: no standard read)**, the
  footway on a 1:12 ramp, the footway build-up strengthened (N. Yorks note 5 "medium construction" where vehicles cross,
  read; layer depths as the footway, **chosen**).

Reads as real when: the kerb, channel and footway read as three materials of three heights; the dropped kerb's
ramps are short and steep (1:12 over 1.5 m), not a gentle smear.

Reference photos: `File:2011 Carters yard Kerbs close.JPG`, `File:Close-up of paving in the West Midlands.jpg`
(Category:Kerbs in the United Kingdom); drawing: Edinburgh standard detail 11101. Compare: kerb face 125 to channel
150 to footway 2.3 m.

Slots: concrete, asphalt (footway surface), rock-fines (sub-base faces). Tiles along x (`straight`).

### 1.7 rail-track: ballasted plain track (variants single, double)

Truth: section 0.3. Length 12 m (20 sleepers at 0.6 m, the first 0.3 m from the −x end), `length` 12 to 96 m.

Parts as built: `ballast` (the bed: a closed solid on the formation, its top a faceted surface at LOD 0 and 1) →
`sleeper-*` (B70-class: 2600 long, the base 300 wide tapering to about 220 at the top **(top width read off the Themos
drawing; uncertain)**, 214 high at the rail seats falling to 175 at the centre, the seats inclined 1:40; merged into
one part per piece, each sleeper sunk into the ballast to its seat: `allowOverlap` with the depth written) →
`pad-*` (rubber, 10 mm) → `rail-l/r` (the 60E1 section swept along x, inclined 1:40; split into `rail-l/r` in `rust`
and `head-l/r`, the top 10 mm of the head in `steel-galv`: the polished running band) → `clip-*` and `shoulder-*`
(an elastic clip on a cast shoulder each side of each rail seat: generic, **(chosen shape)**: a 20 mm bar bent in a
loop, LOD 0 only).

The 60E1 section: a polygon from the five read dimensions with **(chosen)** fillets (head corners r 13, head to web
r 20, web to foot r 20, foot tips 12 thick tapering to the web): about 28 points at LOD 0, 12 at LOD 1, a head box
over a web box at LOD 2. EN 13674-1's full drawing was not read.

The faceted ballast (LOD 0): the bed's top and shoulder slopes as a grid of 125 mm cells, each vertex jittered ±20 mm
in height and ±30 mm along the surface by the seed **(chosen)**, flat-shaded, made as a computed mesh brought in with
the `import` command (as the sack); the sleepers stand in it (their sides 0 to 40 mm proud of the crib, the crib
level with their centre top). LOD 1: 250 mm cells, ±25 mm. LOD 2: the plain trapezoid.

Variant `double`: two tracks at 4.0 m centres on one bed (8.825 m).

Reads as real when (the lesson of set 4):
- **the ballast profile**: a flat-topped trapezoid with 1:1.5 slopes, its shoulder 400 mm past the sleeper ends,
  the sleepers' ends exposed and the rails standing 0.22 m above the crib;
- **the rhythm**: sleeper : gap = 300 : 300, rails with the thin bright running band on a rust-brown section;
- **the rail section**: a narrow web (16.5 mm) between a heavy head and a wide foot, readable at 2 m;
- **the stone**: angular facets catching light; no smooth soft mound.

Reference photos: `File:2023-05-27 Station Ommen spoorzijde (1).jpg`, `File:2018 at Lawrence Hill - relaying main
line (01).JPG` (Category:Track ballast). Compare: sleeper pitch to gauge (0.6 : 1.435), rail height to sleeper width
(172 : 300), shoulder width.

Params: `length`, `double`, `seed` (facets only). Slots: ballast, concrete, rubber, rust, steel-galv, steel-dark.
Tiles: `b.tile = {step: [length, 0, 0]}`.

### 1.8 rail-curve: 15° of a 300 m curve

| | Value | Source |
| --- | --- | --- |
| Radius | 300 m on the track centreline | TSI 4.2.3.4: new lines ≥ 150 m (read); 300 is the turnout's radius (1.9), so a siding's closing curve and the plain curve are one family **(chosen)**; question 3 |
| Angle | 15° (arc 78.54 m); six make 90° | **(chosen)**: a 90° bend in one object is 300 x 300 m and would switch LOD as one |
| Sleepers | 131, radial, at 0.5995 m on the centreline | 78.54 / 0.6 = 130.9 → 131 **(chosen)** |
| Cant, transitions | none | **(chosen: the kit is level and arcs only)**; real lines cant curves and enter them on clothoids; question 7 |

Built as 1.7 swept along the arc (frames on a horizontal arc do not twist: create.ts). Origin at the arc centre
(`meta.origin: 'route'`); param `from` (0, 15, ... 75°) builds the k-th segment in place, so six placements with the
same transform (and quarter turns) make the 90° bend on the grid: its ends at x = 0 and z = 0, the track centreline
at radius 300 from a grid node. Variant `double` (R 300 and 304 concentric). LOD 0 ballast facets as 1.7.

Reads as real when: the rails are smooth arcs (no visible kinks at 2 m: the chord sag over a 0.6 m step at R 300 is
0.15 mm), the sleepers fan radially, and the bed is uniform with the straight track's.

Reference photos: Category:Track ballast (as 1.7); a curved line with a solved camera to be picked at build.

### 1.9 rail-turnout: EW 60-300-1:9 (left or right; variants free, siding, crossover)

| | Value | Source |
| --- | --- | --- |
| Type | DB standard turnout EW xx-300-1:9: diverging radius 300 m, curved frog, angle 6.3402°, 50 km/h on the diverging track | de.wikipedia, *Weiche (Bahn)*, Regelweichen table (read) |
| Geometry | tangent length a = b = R tan(α/2) = **16.615 m**; length 33.231 m; diverging end offset b sin α = **1.835 m** | derived; Wuppertal formula collection lists 16.6155 / 33.2310 / 1.8377 for the 49-rail form (snippet: its 1.8377 differs from my 1.835 by 3 mm, to settle in the build) |
| Switch | blades 15.0 m long, planed to the stock rails, throw 160 mm, heel blocks **(all chosen)**; a point machine 1.2 x 0.4 x 0.3 m beside the toe with drive rods **(chosen)** | |
| Frog | 60E1 nose and wing rails, flangeways 41 mm | TSI 4.2.8.6: fixed nose protection ≥ 1392 mm, flangeway ≥ 38 mm, free wheel passage ≤ 1380 at the check entry (read); 41 **(chosen)**: 1435 − 41 = 1394 ≥ 1392 |
| Check rails | 6 m long **(chosen)** opposite the nose on both outer rails, flangeway 41 mm, 20 mm above the running rail | TSI: check rail ≤ 70 mm high (read) |
| Bearers | concrete, square to the through track at 0.6 m, each long enough to carry both routes plus 0.5 m past the outer rail **(chosen)** | |

Variants (all left or right with `hand`):
- `free`: the turnout alone, 36 m (the 33.231 m turnout and 1.385 m of plain track each end); the diverging end leaves
  at 6.34° off the grid, for free layouts.
- `siding`: the turnout, 2.99 m straight, then a closing curve of R 300 back to parallel at **4.00 m**:
  R(1 − cos α) = 1.835 m, so 1.835 + 1.835 + 2.99 sin α = 4.000; 72 m long with plain track to both grid ends.
- `crossover`: two turnouts back to back between tracks 4.00 m apart: the tangent points are 4.0 / tan α = 36.0 m
  apart along the track, so 2 x 16.615 + 36.0 = 69.23 m; the straight between the two diverging ends is
  4.0 / sin α − 2 x 16.615 = 2.99 m; 72 m long.

The switch blades are moving parts: `points: 'normal' | 'reverse'` as poses (each blade turns about its heel by
throw / length), checked: the closed blade touches its stock rail, the open one clears it by the flangeway.

Reads as real when: the long tapering blades lie against the stock rail; the frog's V nose with its flared wing rails
and the gap in front of it; the two check rails; the fan of lengthening bearers; the point machine box beside the toe.

Reference photos: `File:2025-12-05, Manual railway switch at Vratimov station.jpg`, `File:A crossover on the south
side of Zhongxiao Xinsheng Station.JPG` (Category:Railway points; Category:Rail crossovers). Compare: frog angle
(1:9), lead to frog, bearer lengths.

Slots: as 1.7.

### 1.10 buffer-stop: friction buffer stop

| | Value | Source |
| --- | --- | --- |
| Buffers | two, 1750 mm apart, centres 1.000 m above the top of rail, heads Ø 450 | Wikipedia *Buffer (rail transport)* (read; the page cites RIV §38 for 1750 ± 10 and gives 940 to 1065 mm for the height and 340 to 500 mm freight plates, unsourced there); 1.000 and 450 **(chosen within)** |
| Type | a welded frame of rail sections on four friction shoes clamped to the running rails, which slide under a heavy impact | Wikipedia *Buffer stop*: "friction buffer stops (bolted down to the rail)" (read); frame layout **(chosen)** |
| Frame | a buffer beam 2.4 m wide, 0.35 deep **(chosen)**, two raking struts and two horizontal ties each side to the shoes; shoes 0.40 m long over 2.5 m **(chosen)** | |
| Marking | the beam's face in red and white stripes, a red lamp **(chosen)** | |

On a 12 m rail-track (placed with `b.place`), the stop at the +x end, its beam face 1.5 m inside the end.

Reads as real when: the stop reads as a raked steel A-frame standing on the rails (not a block on the ballast), the
buffers at wagon-buffer height, and the shoes visibly gripping the rail heads.

Reference photos: `File:Buffer stops (41557426045).jpg`, `File:Melling Branch 01.JPG`, `File:Kraj krnjeg kolosjeka
VŽ.jpg` (Category:Buffer stops). Compare: buffer height to gauge (1.0 : 1.435), strut rake.

Slots: as 1.7, plus paint-red, paint-white, led.

### 1.11 level-crossing: road over rail with half barriers (variants passive, double track)

| | Value | Source |
| --- | --- | --- |
| Profile | the road at rail-top level for 2 ft (0.61 m) outside the rails; at 30 ft from the rail not more than 3 in higher or 6 in lower than the rail top | INDOT Design Manual ch 47-1.0 (2012, read) |
| Our profile | rail top +0.276 over the road datum (shared formation, 0.2): level to 0.61 m past each outer rail edge, then a constant 1.66 % to y = 0 at ±18 m (vertical curves r 400 m at the breaks **(chosen)**): at 30 ft the road is 0.142 m below the rail top (≤ 0.152) | derived from INDOT |
| Surface | rubber panels between and outside the rails, flangeways 70 mm **(chosen: no panel sheet read)**; the footways cross on panels too, their kerbs ramped with the road | |
| Barriers | one half barrier per approach, on the nearside: a mast, a boom covering the approach half of the carriageway plus 0.5 m, 1.2 m above the crown when down, about vertical when up | MUTCD 8D.03: down 3.5 to 4.5 ft above the crown, upright about vertical, red and white vertical stripes at 16 in (406 mm), sheeting ≥ 4 in, at least three red lights about 4 in Ø (read); 1.2 m **(chosen within)** |
| Lights | two red lamps, 12 in (300 mm) nominal, side by side on each mast, black background discs Ø 600 **(chosen)** | MUTCD 8D.02 (12 in lenses; two lights in a horizontal line, read) |
| Cross | St Andrew's cross, white blades with a red border, no legend, centre 9 ft (2.74 m) above the road edge; mast ≥ 15 ft (4.57 m) from the near rail along the road | MUTCD 8B.03 (height, offsets; its sign carries the words RAILROAD CROSSING, which we leave off: generic), read. Blade size 1.20 x 0.23 m **(chosen: MUTCD Table 8B-1 not readable)** |

Footprint: the road along z, 36 m (±18, at y = 0 at both ends); the track along x, 12 m (±6, its formation at
y = −0.420). Parts: the rail-track bed and track (placed with `b.place`); the road sections as 1.1 but ramped;
`panel-*`; `mast-*`, `boom-*` (moving: turns 0 to 88° about its pivot; pose `barrier: down`), `lamp-*`, `cross-*`.
Variants: `passive` (crosses only, no masts), `double` (two tracks at 4.0 m, panels 4.0 m longer; the road 48 m
long, the next multiple of 12, its ramps flatter).

Reads as real when: the road visibly humps over the rails with panels flush with the rail heads and dark flangeway
slots beside each rail; the booms' red and white stripes are 406 mm; the masts and crosses stand back from the rails.

Reference photos: `File:Bahnschranken.JPG`, `File:Bahnübergang 2677.jpg` (Category:Level crossings in Germany);
diagram `File:Bild 3 - Lichtzeichen mit Halbschranke, BOStab 1987.svg`. Compare: boom height to lane width, panel
extent past the rails.

Slots: as 1.1 and 1.7, plus rubber (panels), aluminium (boom), paint-red, paint-white, led, steel-galv (masts).

### 1.12 tunnel-portal (variants road, rail single, rail double, lining)

| | Road | Rail single | Rail double | Source |
| --- | --- | --- | --- | --- |
| Carriageway or track | 7.30 m, 2 lanes | one track | two at 4.0 m | CD 127; 0.3 |
| Verges or walkways | 1.0 m each side, raised 125 mm; 2.3 m headroom over them | 0.8 m walkway each side **(chosen: TSI SRT not read)** | same | CD 352 Table 4.12: verge 1000, verge headroom 2300, 600 of verge with the maintained headroom (read; my copy is Revision 0, marked superseded) |
| Clearance | 5.03 + 0.25 = 5.28 m over the carriageway and 0.6 m of verge; we keep 5.30 | GC: 3.15 m wide, 4.70 m above the rail top (kinematic) + 1.3 m for an overhead line **(chosen)** | same | CD 127 Table 4.1 (5.03 maintained, 5.30 new, read); CD 352 4.10 (+250 mm, read); Wikipedia *Loading gauge* (GC 3.150 x 4.650 static, 4.700 kinematic, read) |
| Opening | walls to a springing at 3.5 m, a semicircle r 4.65: 9.30 wide, crown 8.15 m | walls 3.0 m above the rail top, r 3.0: 6.0 wide, crown 6.0 above the rail top | r 5.0: 10.0 wide, crown 8.0 | **(chosen)**, checked against the clearances (2) |

Parts: `headwall` (concrete, 1.0 m thick, coping 1.5 m above the crown **(chosen)**), the arch ring (a 0.5 m
projecting band round the opening, **chosen**), `wing-l/r` (retaining walls splayed 45° with stepped tops,
**chosen**), `lining` (0.5 m concrete, 12 m into the hill), the roadway or track inside and in front (placed road
sections or rail-track, so the piece joins the kit at its outer end), the verges with kerbs and the inside walls'
drainage channel (road, **chosen**). The hill itself is the game's terrain: the piece stops at the headwall's back and
the lining's outside.

Variant `lining`: 12 m of tunnel tube only (tiles along the route) so a tunnel can continue.

Reads as real when: a thick headwall with a coping and a clear arch ring, the wing walls holding back the cutting,
the dark depth of a real 12 m tube (no black plane), the verges and walkways inside.

Reference photos: rail: `File:8 Loetschbergbahn 120818.jpg`, `File:Big-Hill-tunnel-Bendigo-line.jpg` (Category:Rail
tunnel portals); road: `File:Acton Tunnel viewed from the east in September 2019.jpg`, `File:Bouillon tunnel.jpg`
(Category:Road tunnel portals). Compare: opening width to height, headwall above the crown.

Slots: concrete, stone (a masonry-faced headwall as a preset), plus the road or rail slots.

## 2. Checks and pass marks

Every asset: the common checks of sets 1 to 6 (envelope ±2 mm, ±5 mm over 40 m; contacts ±0.1 mm; no unexpected
overlaps; touching pairs intersect under 1 mm³; closed and outward; validate; budget per level; LOD bounds within
1 px; same slots per level or a declared drop; export one mesh per slot plus moving parts). Road pieces replace "on
the ground" by datum landmarks; rail pieces stand on y = 0.

| Asset | Check | Pass mark |
| --- | --- | --- |
| all road pieces | channel line (surface at the kerb face) at y = 0; kerb top +0.125; crown +0.091 (2-lane) / +0.183 (4-lane) | ±0.5 mm |
| | carriageway 7.300 (14.600) between kerb faces (`sectionWidth` at y = 0.01) | ±1 mm |
| | layers: 45, 60, 90, 225 under the channel; formation at −0.420 | ±0.5 mm |
| | footway ≥ 2.000 clear; its crossfall 1:50 toward the kerb | ±0.5 mm; ±0.1 % |
| | markings 3 mm proud, mark/gap 2.0/4.0 (1005: 1.0/5.0), width 100 (150) | ±0.5 mm |
| | tiles: a copy one length along only touches | as set 1 |
| | end sections: the cut at each end equals the reference section of its type (area of a 0.5 mm slice, both ends) | within 0.1 % |
| road-curve | kerb faces at R 32.35 / 39.65 from the arc centre at the middle of the arc | ±2 mm (facets) |
| | ends on x = 0 and z = 0 | ±0.5 mm |
| road-junction-t, -cross | return radius 6.000 (kerb face) | ±2 mm |
| | dropped kerbs: flush to +6 mm, 2.4 m flush, ramps ≤ 1:12, transitions ≤ 1:11 | measured from the parts |
| | junction surface: no step > 1 mm at an arm, no slope > 5 % anywhere **(chosen)** | |
| roundabout | ICD 32.000; island Ø 12.000; overrun to r 10.000; circulatory width 6.000 | ±2 mm |
| | island kerb 125 upstand, overrun kerb 75 upstand | ±0.5 mm |
| | entry width at the give-way line 5.0 (1.0 to 1.2 x ≤ 6.0) | ±5 mm |
| | a car probe (2.2) drives each entry round to each exit clear of every kerb | clear |
| sidewalk | as the road pieces; dropped and driveway: upstands 6 and 25 mm, ramps ≤ 1:12 | ±0.5 mm |
| rail-track | gauge 1435.0 between gauge faces at 14 mm below the running surface (`sectionWidth` on the heads) | ±0.5 mm |
| | top of rail 0.696; rail 60E1: 172 / 150 / 72 / 16.5 (`sectionWidth` at the foot, web, head) | ±0.5 mm |
| | inclination 1:40 (head-top normal) | ±0.1° |
| | 20 sleepers, pitch 600; every sleeper sunk into the ballast (its declared depth) and every pad on its seat, every rail on its pads (contacts) | count; ±0.1 mm |
| | ballast: 300 under the sleeper seat, shoulder 400 past the sleeper end, slope 1:1.5, bed 4.825 at y = 0 | ±2 mm (facets within ±20 mm, the mean plane checked) |
| | tiles at 12 m: rail ends coincide (end-face centroids within 0.1 mm) | |
| rail-curve | centreline radius 300.000 at both ends and the middle; 131 sleepers, radial within 0.1° | ±1 mm |
| | six segments `from` 0..75 make 90°: the 6th's end face on x = 0 | ±0.5 mm |
| rail-turnout | α 6.3402° between the routes' end tangents; a = b = 16.615 | ±0.005°; ±2 mm |
| | siding: parallel route 4.000 from the through route at the far end; crossover: 4.000 | ±1 mm |
| | flangeways 41 at the frog and checks; check rails 20 above; fixed nose protection ≥ 1392 | ±0.5 mm |
| | points poses: closed blade touches its stock rail, open blade ≥ 41 mm clear, no blade passes into a rail | touch; clear |
| | the train probe (2.2) runs both routes clear; the flange probe finds a gap at the frog on both routes | clear |
| buffer-stop | buffer centres 1750 apart, 1.000 above the rail top, heads Ø 450 | ±1 mm |
| | each shoe touches its rail head (Manifold, touch only) | |
| | a train probe stopping at the buffers touches both heads and nothing else | |
| level-crossing | panels at rail-top level to 0.61 past each outer rail edge | ±1 mm |
| | road at 30 ft (9.144 m) from the near rail: rail top −0.152 to +0.076 | INDOT |
| | road ends at y = 0 at ±18; rail ends at y = −0.420 formation, top of rail +0.276 | ±0.5 mm |
| | flangeways 70 mm clear along both rails (flange probe) | clear |
| | boom down: 1.20 above the crown, its stripes 406 mm; up: within 2° of vertical; it turns 0 to 88° hitting nothing | ±1 mm; clear |
| | boom down blocks the car probe on its approach; up, the car probe passes; the train probe passes in both | blocked / clear |
| | lamps 300 Ø; cross centre 2.74 above the road edge; mast ≥ 4.57 from the near rail | ±1 mm |
| tunnel-portal | road: a box 7.30 x 5.30 over the carriageway, 0.6 x 5.30 over each verge edge and 1.0 x 2.30 over the verges is clear | clear |
| | rail: the GC kinematic outline (3.15 x 4.70 above the rail top, as a box) plus 1.30 above it is clear; walkways 0.8 | clear |
| | the inner road or track joins the kit (end sections, 0.3) | 0.1 % |

Every check is shown to fail on a planted fault before it is trusted (review.md): a kerb moved 5 mm, a sleeper 10 mm
out of its pitch, a rail 1 mm off gauge, a boom 20° short of down.

### 2.1 The kit check (roads/roads.mjs, run by run.mjs like castle/castle.mjs)

A layout assembled with `b.place` (quarter turns only), road pieces at y = 0 and rail pieces at y = −0.420:

- Roads: the roundabout in the middle; west arm: two road-segments to a T junction, its stem north through two
  segments and the road-curve; on the T's west arm a cobble segment then the road tunnel portal; south arm: a segment to a
  4-lane-main T with 4-lane segments both ways; east arm: a segment to the level crossing, a segment, then the
  crossroads with segments (one `one-way`) on its three other arms; a sidewalk `corner` and `driveway` off the cross.
- Rail: the track through the level crossing (along z): north, a rail-track, the `siding` turnout, a buffer stop on the
  siding, plain track on, then the six rail-curve segments (90°) ending in the single-track rail portal; south, a
  rail-track, the `crossover` to a second track at 4.0 m, a double-track rail portal on both.

So every join is used: road segment–segment, segment–curve, segment–T (main and stem), segment–cross, segment–
roundabout, segment–level crossing, segment–portal, asphalt–cobble, 2-lane–one-way, 4-lane–4-lane; track–track,
track–turnout (both ends and the diverging end), turnout–buffer stop, track–curve, curve–curve, curve–portal,
crossover–double portal, level crossing–track.

Checks:
- no two pieces share volume (real intersections of every pair whose boxes overlap);
- **every join is flush**: at each join plane a 0.5 mm slice each side fills the same section area (the castle's
  method) and that area equals the type's reference section (0.3) within 0.1 %; rail ends coincide within 0.1 mm;
- **a car drives every road route**: a car-sized box (4.90 x 1.84 x 1.45 m, a mid-size sedan: references/proportions.md)
  at 0.15 m over the surface, sampled every 2 m along each lane's centreline (rotated to the path on curves and round
  the roundabout), hits no part; a 20 mm slab under its four wheel tracks is filled by road surface everywhere (≥ 99 %
  of each slab): no gap at any join;
- **a train runs every track route**: a box 3.15 m wide from 0.10 to 4.70 m above the rail top (GC kinematic),
  12 m long, sampled every 6 m (rotated on the curve and the turnout's diverging routes) hits nothing, through the
  level crossing (booms down and up), the turnouts and the portals; the flange probe (35 x 30 mm along each gauge
  face) is clear, and the tread probe (70 mm on each head) is filled ≥ 95 % in every 12 m;
- the buffer stop stops it: the train box run 0.1 m into the stop touches both buffers;
- landmarks: every road channel line at y = 0, every top of rail at +0.276.

Probes are this set's own helper (`roads/kit.mjs`, built on castle/kit.mjs's `probe` and `finishProbes`, imported
read-only, plus a rotated box and a fill ratio). The layout goes in the catalog as a scene (`roads_layout`) with
`uses` links. If its run passes 10 minutes, probes take only the parts near them (`names`), and the layout may build
at LOD 1 (clips gone): to decide at build time and write down.

## 3. LOD budgets and switch distances (to measure)

| Asset | diag (m) | LOD 1 at (1 px) | LOD 2 at (1 px) | LOD 0 | LOD 1 | LOD 2 | What reduces |
| --- | --- | --- | --- | --- | --- | --- | --- |
| road-segment 2-lane | 17.0 | 51 m (44 mm) | 153 m (132 mm) | 3k | 1k | 400 | kerb and channel joints, kerb arris at 1; footway layers to one at 2 (they show only at the ends); markings stay |
| road-segment 4-lane | 23.3 | 70 | 210 | 4k | 1.3k | 500 | as above |
| road-segment cobble | 17.0 | 51 | 153 | 45k | 1.2k | 400 | 4,380 setts (100 mm: 2.3 px at 51 m, joints 0.2 px) → a flat course at the setts' mean plane at 1 |
| road-segment dirt | 17.0 | 51 | 153 | 600 | 300 | (2 levels) | |
| road-curve 2-lane | 59.4 | 178 (154 mm) | 535 | 10k | 3k | 900 | arc segments 96 → 48 → 24 per quarter; joints at 1 |
| road-junction-t | 30.6 | 92 | 275 | 9k | 3k | 900 | as segment; return and drop detail at 1 |
| road-junction-cross | 50.9 | 153 | 458 | 12k | 4k | 1.2k | as above |
| roundabout | 67.9 | 204 | 611 | 22k | 7k | 2k | arcs halve each level; sett overrun flat at 1 |
| sidewalk | 12.3 | 37 | 111 | 900 | 300 | (2 levels) | joints at 1 |
| rail-track | 12.9 | 39 (33 mm) | 117 (101 mm) | 18k | 4k | 700 | clips and shoulders go at 1 (`steel-dark` dropped: 20 mm bars, 0.6 px); ballast 125 → 250 mm facets → prism; 60E1 28 → 12 → 6 points; sleepers boxes at 2 (kept: 3 px) |
| rail-curve (15°) | 78.6 | 236 | 707 | 110k | 22k | 4k | as rail-track over 131 sleepers |
| rail-turnout siding / crossover | 72.6 | 218 | 653 | 150k | 30k | 6k | as rail-track; blades, frog, checks stay (identity), the point machine's rods at 1 |
| rail-turnout free | 36.7 | 110 | 330 | 75k | 15k | 3k | as above |
| buffer-stop | 12.9 | 39 | 117 | 22k | 5k | 900 | shoe bolts at 1; struts as boxes at 2 |
| level-crossing | 38.0 | 114 | 342 | 35k | 9k | 2k | lamps' hoods and boom lamps at 1; panels' grooves at 1 |
| tunnel-portal road | 27.5 | 83 | 248 | 6k | 2k | 600 | coping arris, wing steps at 1 |
| tunnel-portal rail single | 26.3 | 79 | 237 | 22k | 5k | 900 | the inner track as rail-track |

The LOD 0 figures are estimates to measure; the ratios (≤ 0.5, ≤ 0.2) are the pass marks. A placed piece (track in
a portal, a buffer stop's track) builds at the host's level. The sleepers keep their count at every level (no pop).

## 4. Build order (phase 2)

1. `roads/kit.mjs`: the grid and datums, the road sections (layers, kerb HB profile, channel, footway, edging), the
   marking runs, the 60E1 section, the sleeper, the ballast bed and its faceted surface, the rotated-box and fill
   probes. The new slots and `meta.origin: 'route'` (section 6) as small separate edits, all earlier props re-run.
2. sidewalk → road-segment (all variants) → road-curve → junctions → roundabout.
3. rail-track → rail-curve → buffer-stop → rail-turnout (free, siding, crossover).
4. level-crossing → tunnel-portal → roads/roads.mjs (the layout).
5. Per asset: blockout at true size, checks, form, detail, LODs, GPU sheets with the numbers (close-ups: a kerb end with
   its layers, a dropped kerb, the roundabout's three kerbs, a rail seat with its clip, the frog, the blade tip, the
   buffer shoes, the barrier mast), then the photo overlays, then the as-built section and the catalog rows.

## 5. Catalog names and facets

Facets (scripts/sample-assets/facets.mjs values only; size from the bounds):

| Id | Catalog names | Facets |
| --- | --- | --- |
| road-segment | `road_segment`, `road_segment_4lane`, `road_segment_oneway`, `road_segment_cobble`, `road_segment_dirt` | category:street, setting:urban (dirt: setting:rural), era:modern, palette:dark, material:concrete (cobble: material:stone) |
| road-curve | `road_curve`, `road_curve_4lane` | same as road_segment |
| road-junction-t | `intersection_t`, `intersection_t_4lane` | same |
| road-junction-cross | `intersection_cross` | same |
| roundabout | `roundabout` | same, material:stone |
| sidewalk | `sidewalk_kerb`, `sidewalk_corner`, `sidewalk_dropped`, `sidewalk_driveway` | category:street, setting:urban, era:modern, palette:neutral, material:concrete |
| rail-track | `rail_track`, `rail_track_double` | category:structure, setting:rural, setting:urban, era:modern, palette:neutral, material:metal, material:concrete, material:stone |
| rail-curve | `rail_curve`, `rail_curve_double` | same |
| rail-turnout | `rail_turnout`, `rail_turnout_siding`, `rail_crossover` | same |
| buffer-stop | `buffer_stop` | same |
| level-crossing | `level_crossing`, `level_crossing_passive`, `level_crossing_double` | category:street, setting:rural, era:modern, palette:neutral, material:metal, material:concrete |
| tunnel-portal | `tunnel_portal_road`, `tunnel_portal_rail`, `tunnel_portal_rail_double`, `tunnel_lining` | category:structure, setting:alpine, setting:rural, era:modern, palette:neutral, material:concrete |
| (scene) | `roads_layout` | category:structure, era:modern |

## 6. Needs from the shared tools

Small and additive; nothing changes for sets 1 to 6 (proved by hashing every existing prop's GLBs before and after).
Phase 2 runs beside the home-interior and gameplay sets in the same worktree: this set touches only its folders
(`roads/` and the twelve asset folders), this spec, and the lines below.

| Tool | Addition | Why | Size |
| --- | --- | --- | --- |
| lib.mjs | SLOTS `asphalt`, `ballast`, `rust`, inside `// roads and rail (set 7)` | section 0.5 | 3 lines |
| run.mjs | `meta.origin: 'route'`: skip the "centred on the origin" row (as `'wall'` skips z); the builder's own landmarks place its route ends | curves, the T junction and the turnout have their origin at a route point (the arc centre, the crossing of route lines, the through route's middle), not the footprint's centre; without it they cannot sit on the grid | about 3 lines |
| catalog.mjs | `--set roads`: the rows of section 5 and the layout as a scene (as the kit house and the castle) | catalog export | additive |

Not needed: changes to `b.place` (quarter turns are enough: every piece's ends lie on grid lines, and the rail curve's
15° segments are built in place), `b.tile`, `decal`, a new command (the faceted ballast uses `import`, as the sack did;
the probes live in `roads/kit.mjs`).

## 7. Open questions for the user

1. **Where rail sits against the road.** (A) shared formation: rail pieces 0.420 below the road datum, the top of rail
   0.276 above the road, a 36 m crossing with a 1.66 % hump; tracks in flat ground show the top 0.1 m of their bed
   **(recommended: a gentle real crossing, and each kit keeps its own natural origin)**; (B) rail formation at the road
   surface: the whole bed shows like an embankment, but the road must climb 0.70 m and the crossing grows to about
   48 m (a "humped crossing"); (C) top of rail flush with the road: a flat crossing, but the ballast bed is buried
   unless the game cuts the terrain.
2. **Marking standard and driving side.** (A) UK TSM dimensions, white lines (Vienna-convention style), right-hand
   traffic by default with `drive: 'left'` and a `us` variant (yellow centre lines, 1:3 dashes) **(recommended)**;
   (B) MUTCD as the default; (C) UK fully, left-hand traffic by default.
3. **Rail curve radius.** (A) R 300 m in 15° segments, six to a 90° bend (the turnout's radius) **(recommended)**;
   (B) R 152 m (near the TSI minimum of 150 for new lines, a 90° bend 240 m long: tighter layouts, sidings only);
   (C) both, R as a param.
4. **Road curve radius.** (A) centreline 36 m (above TxDOT's 20 mph minimum), `radius` 24 to 60 as a param
   **(recommended)**; (B) 24 m default (game-tight, below the 20 mph table); (C) 60 m (25 mph).
5. **Scope.** (A) all twelve pieces with their 30 rows and the layout **(recommended)**; (B) drop the roundabout and the
   tunnel portal to a later pass; (C) roads now, rail as the next set.
6. **Level crossing equipment.** (A) half barriers with lights and a legend-free St Andrew's cross; booms move
   (poses) **(recommended)**; (B) passive only (crosses); (C) full barriers (four booms).
7. **Cant and transition curves on rail curves.** (A) none: level track, pure arcs, so pieces join on the grid
   **(recommended for the kit)**; (B) 100 mm cant with clothoid transitions (truer, but curve pieces become
   entry/body/exit pieces and the grid fit is harder).
8. **Ballast and sett detail.** (A) faceted ballast (about 10k triangles per 12 m at LOD 0) and setts as blocks
   (45k per cobble segment) **(recommended: the rocks lesson)**; (B) smooth ballast and flat setts with textures
   later; (C) individual ballast stones (hundreds of thousands of triangles).

## 8. Sources

Read (text fetched; drawings rendered and read):
- EU Commission Regulation 1299/2014, INF TSI, annex (legislation.gov.uk, 2020-01-31 version): 4.2.3.2 Table 4,
  4.2.3.4, 4.2.3.5, 4.2.4.1, 4.2.4.7, 4.2.8.6. https://www.legislation.gov.uk/eur/2014/1299/annexes/2020-01-31
- ArcelorMittal, 60E1 (UIC60) rail: https://rails.arcelormittal.com/profiles/transport-rails/european-standards/rail-uic60-60e1/
- ARTC Engineering (Track & Civil) Code of Practice, Section 4 Ballast, v2.7 (2012), Table 4.1 and notes:
  https://extranet.artc.com.au/docs/eng/track-civil/procedures/ballast/Section4.pdf
- Themos, B70 sleeper drawing (PDF, dimensions read off the drawing): https://www.themos-sa.gr/b70.pdf
- de.wikipedia, *Weiche (Bahn)*, Regelweichen table: https://de.wikipedia.org/wiki/Weiche_(Bahn)
- Wikipedia: *Track ballast*, *Track gauge*, *Loading gauge*, *Buffer (rail transport)*, *Buffer stop*, *Rail profile*
- DMRB CD 127 v1.0.1 (2021), cross-sections and headrooms: Figure 2.1.1N1g, 2.27, Table 4.1:
  https://standardsforhighways.co.uk/tses/attachments/10442706-b592-42c8-85f8-2a0c779a8e37
- DMRB CD 116 v2.1.0 (2023), roundabouts: 3.5 to 3.8, Table 3.8:
  https://www.standardsforhighways.co.uk/tses/attachments/7b5ea157-9b3e-4774-9781-7d1656e83338
- DMRB CD 352 Revision 0 (2020, a superseded copy), road tunnels: 4.10, Table 4.12, 4.14:
  https://www.standardsforhighways.co.uk/tses/attachments/987a669b-13a1-40b9-94da-1ea4e4604fdd
- Traffic Signs Manual chapter 5, Road markings (DfT 2018/19): 2.1 to 2.5, Tables 2-1 to 2-5, 6.2.2:
  https://assets.publishing.service.gov.uk/media/5c4ace6ded915d38a0611abc/traffic-signs-manual-chapter-05.pdf
- DfT, *Inclusive Mobility* (Dec 2021): 4.2, crossfall, 4.11:
  https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/1044542/inclusive-mobility-a-guide-to-best-practice-on-access-to-pedestrian-and-transport-infrastructure.pdf
- DfT, *Manual for Streets* (2007): 6.3.11 to 6.3.15, Figure 6.3:
  https://assets.publishing.service.gov.uk/media/5a7e0035ed915d74e6223743/pdfmanforstreets.pdf
- North Yorkshire Council, standard detail A1 rev F (2025), residential estate roads:
  https://www.northyorks.gov.uk/sites/default/files/2026-03/A1%20Rev%20F%20Residential%20Estate%20Roads.pdf
- City of Edinburgh Council, standard detail 11101, 125 x 255 half batter kerb (2010):
  https://www.edinburgh.gov.uk/downloads/file/24438/11101-precast-concrete-road-kerb-125-x-255mm-half-batter
- Marshalls, 125 x 255 half battered kerb datasheet:
  https://media.marshalls.co.uk/image/upload/v1523957771/125_x_255_Half_Battered_Kerb_Datasheet.pdf
- Skorseth and Selim, *Gravel Roads: Maintenance and Design Manual* (SD LTAP / FHWA; EPA copy):
  https://www.epa.gov/sites/default/files/2015-10/documents/2003_07_24_nps_gravelroads_gravelroads.pdf
- WisDOT WMUTCD (MUTCD 11th edition with state text), chapters 3 and 8:
  https://wisconsindot.gov/dtsdManuals/traffic-ops/manuals-and-standards/wmutcd/wmutcd-ch03.pdf ,
  https://wisconsindot.gov/dtsdManuals/traffic-ops/manuals-and-standards/wmutcd/wmutcd-ch08.pdf
- INDOT Design Manual chapter 47 (2012), railroad-highway grade crossings:
  https://secure.in.gov/indot/design-manual/files/Ch47_2012.pdf
- TxDOT Roadway Design Manual 4.7, Table 4-4:
  https://www.txdot.gov/manuals/des/rdw/chapter-4--basic-design-criteria/4-7-horizontal-alignment.html
- Wikimedia Commons category pages (file lists only): Buffer stops, Level crossings in Germany, Track ballast, Kerbs in
  the United Kingdom, Roundabouts in England, Rail tunnel portals, Road tunnel portals, Railway points, Gravel roads.

Snippets only (not read; weaker): RailOne B70 data (2600 x 300, 234 / 214 / 175 mm, 280 kg); ARTC Section 2 (667 mm
concrete sleeper spacing); Wuppertal turnout formula table (16.6155, 33.2310, 1.8377); HB2 lengths 914/915 and the
Hardscape 81° face angle; AREMA ballast rules of thumb.

## 9. What I could not verify

- **Sleeper spacing (600 mm)**: no European source opened (DB Ril 820 not public); ARTC's 667 mm is a snippet.
- **B70 heights and top width**: 214 mm at the seat is a snippet; the top width is read off a drawing without a
  clear dimension line.
- **The 60E1 profile's radii**: only the five main dimensions were read; EN 13674-1's drawing was not.
- **Turnout details**: blade length, throw, check-rail length and bearer lengths are chosen; DB's drawing catalogue
  was not reachable. The 3 mm gap between my derived offset (1.835) and the table snippet (1.8377) is open.
- **Give-way line dash (600/300)**: TSM chapter 3 not read. **Marking thickness (3 mm)**: no source read.
- **Level-crossing panels and flangeways (70 mm)**, **crossbuck blade size** (MUTCD Table 8B-1 did not extract) and
  the **rail tunnel walkway (0.8 m)** and **overhead-line allowance (1.3 m)**: chosen; TSI SRT and TSI ENE not read
  (legislation.gov.uk returned errors).
- **Road tunnels**: my CD 352 copy is Revision 0, marked superseded; the current version was not found.
- **Reference photos**: file names seen on category pages only; no image opened, no camera solved. Commons search was
  rate-limited. Specific photos for the road curve and the rail curve are still to find.
- **US geometry variants** (12 ft lanes, 6 in curbs, AREMA No. 10 turnout, 8 ft 6 in ties at 24 in): not researched;
  the kit is European in its track and UK in its streets.

## 10. As built (phase 2, 2027-01-01)

Every asset and variant below shows **ALL PASS** in `node demos/props-set/run.mjs <id> [--variant k]` at every level and
every pose. Code: `roads/mesh.mjs` (computed meshes: lofts, slabs, mitred quads), `roads/kit.mjs` (sections, edges,
markings, probes), `roads/junction.mjs`, `roads/rail.mjs`, `roads/turnout.mjs`, the twelve asset folders, and the test
layout `roads/roads.mjs`. Every part is a closed mesh computed in JS and imported (as the sack is).

### 10.1 Triangles (LOD 0 / 1 / 2) and variants

| Asset | Variants run | LOD 0 / 1 / 2 | Spec estimate |
| --- | --- | --- | --- |
| road-segment | 2-lane, 4-lane, one-way, cobble, dirt, us | 1,584 / 432 / 212 (4-lane 1,632 / 480 / 260; cobble 54,632 / 392 / 172; dirt 80, one level) | 3k / 1k / 400; cobble 45k |
| road-curve | 2-lane, 4-lane | 32,164 / 11,960 / 2,852 | 10k / 3k / 900 |
| road-junction-t | 2-lane, 4-lane, us | 32,468 / 14,248 / 4,136 | 9k / 3k / 900 |
| road-junction-cross | base, us | 55,044 / 23,180 / 6,328 | 12k / 4k / 1.2k |
| roundabout | base | 89,116 / 38,728 / 9,936 | 22k / 7k / 2k |
| sidewalk (2 levels) | straight, corner, dropped, driveway | 732 / 76; corner 4,142 / 1,212; dropped 1,324 / 384 | 900 / 300 |
| rail-track | single, double | 17,384 / 4,750 / 532 (double 32,832 / 9,014 / 1,052) | 18k / 4k / 700 |
| rail-curve | single, double, from75 | 136,068 / 44,924 / 3,912 (double 260,132) | 110k / 22k / 4k |
| rail-turnout | free, siding, crossover, right, siding-right, crossover-right; pose points reverse | 59,468 / 27,172 / 10,394; siding 128,334; crossover 144,074 | 75k / 150k |
| buffer-stop | base | 18,556 / 5,538 / 1,128 | 22k / 5k / 900 |
| level-crossing | active, passive, double; pose barriers down | 69,430 / 24,848 / 5,476 (double 101,768) | 35k / 9k / 2k |
| tunnel-portal | road, rail, rail-double, lining | 4,472 / 1,592 / 864 (rail 36,096; double 66,992; lining 1,988) | 6k / 22k |
| roads (layout) | LOD 1 only | 374,568 (912 objects) | |

The LOD ratios (≤ 0.5, ≤ 0.2) pass everywhere. The estimates were low where a piece is many layered parts on curves
(every closed layer needs the arc's stations) or four layered slabs (junctions, roundabout): the budgets are the measured
numbers, recorded here.

### 10.2 Deviations from the spec, and why

- **Arm lengths on the grid.** A 36 m piece centred on a grid crossing puts its ends 2 m off the 4 m grid, so the
  junctions' arms run to ±20 (40 x 26 T, 40 x 40 cross), the level crossing's road to ±20 (double ±24) and its track to
  ±12 (24 m), the turnout's origin is its start (x 0 to 36 / 72). The junctions' warning lines run in whole modules.
- **Level crossing:** vertical curves r 200 m (r 400 does not fit a 0.276 m rise in 20 m); INDOT at 30 ft: the crown
  32 mm under the rail top. Panels step clear of the fastenings (shoulders at 135 mm); no panel grooves.
- **Buffer stop:** the buffer faces 3.0 m inside the end (1.5 left no room for shoes over 2.5 m behind them); its lamp
  uses a new slot `led-red`.
- **60E1:** the chosen fillets and fishing surfaces are tuned so the section's area is the rail's mass (7,680 mm² for
  7,670); the spec's "head depth 51" is not kept (47 at the fishing surface). Checked: 172 / 150 / 72 / 16.5, 1:40,
  area, gauge 1435 at 14 mm (on the leaning rail the gauge point is on the head's corner radius).
- **Turnout:** all ties are flat-topped bearers with wedge pads under the leaning rails (DB's inclined baseplates),
  square to the through track, merged where two tracks' 2.6 m spans overlap; the blades are a solid switch-rail section
  planed by their stock rails' head planes, on slide plates; the wings' flangeways are 41 mm between the heads' widest
  points (0.13 to 0.31 mm under the gauge points) and their knuckles rounded; the V nose is joined and split on one level
  plane; the point machine stands outside the structure gauge on two long bearers. Not modelled: drive rods, clips in
  the turnout (baseplates only). Diverging end offset b sin alpha = 1.8349 (the Wuppertal snippet's 1.8377 is the 49 kg
  rail form).
- **Roundabout:** splitters 5.4 m with a 0.5 m tip (the 8 m arms leave no room for 12 m); the flare is a quartic so the
  footway outside it never folds (tightest concave radius 4.5 m); the overrun is a flat stone course (10k setts would be
  140k triangles); the give-way lines are concentric arcs across each entry; no dropped kerbs or approach markings yet.
- **Tunnel portal:** rail openings r 3.2 (single, springing 3.5 over the rail) and r 5.2 (double, springing 3.0) so the
  0.8 m walkways fit beside the 4.825 / 8.825 beds; arch facets circumscribe the circle so no facet cuts a clearance.
- **Road LOD 2:** the pavement as one layer and the footway as one (the layers are 2 px); sidewalk LOD 1 (its last
  level) merged the same way; `dirt` ships one level (80 triangles: under 1k).
- **Setts:** domed blocks (6 mm) in courses with half courses at the piece ends; the reference area of their end
  section is the setts' own.

### 10.3 Shared-tool needs and kernel findings

- `meta.variants[k].lods` in run.mjs (and catalog.mjs): the `dirt` variant has one level while its module has three;
  meanwhile run with `--lods 0`.
- catalog.mjs: `--set roads` rows (spec 5) and the layout scene `roads_layout` with `uses` links; variants `us`,
  `from75`, `siding-right`, `crossover-right` are check variants, not rows.
- **Manifold INTERSECT is not symmetric for parts that share a long curved coplanar face:** repro
  `/tmp/claude-0/s/766870173900/scratchpad/roads/repro-coplanar-fw-first.json` gives a 57 cm³ "sliver", the same two
  meshes the other way round (`repro-coplanar-edge-first.json`) -7 cm³. `touchAll` now puts the smaller part first.
- measure reports volumes to 6 significant figures and float32 positions move a 0.5 mm slice's faces by up to 0.5 µm
  far from the origin: slice areas use the slice's own measured volume.

### 10.4 Not done

- GPU review (the GPU host renders in software only) and the photo overlays with solved cameras; render specs
  `/tmp/claude-0/s/766870173900/scratchpad/roads/render/s1.json` and `s2.json`.
- Tactile paving at dropped kerbs; the roundabout's dropped kerbs; the planted-fault runs of every check.
- The layout has two of the six 15° rail curves (track-curve and curve-curve joins; the 6th segment's end on x = 0 is
  checked in `rail-curve --variant from75`), no curve-portal join, no sidewalk pieces off the crossroads; its car
  probes run the straight road runs (the roundabout's car paths are in its own run), its trains the tracks (the
  crossover's second half is probed only on its through tracks).
- Catalog rows, export, inventory and ledger (the parent's step).

## 11. As built (phase 3, 2027-01-01)

### 11.1 Rebuild on the fixed kernel

Every asset, level, variant and pose rebuilt on `claude/kernel-fixes` (manifold-3d 4.0.0). The "smaller part first"
order in `touchAll` (roads/kit.mjs) existed only for the INTERSECT order bug and is removed: every touch pair is
checked in plain order. With it removed, every asset gave the same counts and ALL PASS except rail-turnout, whose
`wing-t x pad-wing-t` (2,041 mm³ in both operand orders, so real) came from pads laid straight under the bent wing
rail. The pads now follow the rail's own stations (`padUnder` with `alongUnit`); all six turnout variants pass.

### 11.2 Added

- Tactile blister paving (DfT, Guidance on the use of tactile paving surfaces, 2021, Figure 2): 400 mm slabs, 6 x 6
  blisters at 66.8 mm pitch, 5 mm high, 6-sided frusta (LOD 0 only), 3 mm joints, 1.2 m deep over the flush width,
  slot `paving-buff` #c4ad7f. In `sidewalk --variant dropped` and on every junction drop (T: 6, crossroads: 8). The
  footway is cut 12 mm below its courses; at the merged levels a 2 mm bed lies under the slabs (no shared face).
  The ramp checks read the footway outside the slabs plus the slabs' own tops (1:12.00 measured).
- Budgets raised by the measured tactile load (about 14k triangles per drop at LOD 0): T [118000, 17000, 6000],
  crossroads [168000, 27000, 9000], dropped sidewalk 16000 at LOD 0. LOD ratios still pass.
- Level crossing: the boom pivot moved 0.80 m road-ward of the mast on an L arm, so the raised boom stands beside
  the lamps and the cross instead of in front of them (GPU review finding).
- Test layout: all six R 300 curve segments (a full 90°), the curve-to-portal join, the sidewalk corner, straight
  and driveway pieces with their joins, the crossover's second turnout probed on its diverging route and track 4's
  through route, bend probes along the curve.

### 11.3 Planted faults (each fails on its intended row)

| variant | intended row | read |
|---|---|---|
| road-segment fault-kerb (kerb 5 mm out) | left kerb face 3650 ±0.5 | 3655.00 FAIL |
| rail-track fault-sleeper (one sleeper +10 mm) | 20 sleepers at 600 ±0.1 | off by 10.00 FAIL |
| rail-track fault-gauge (rail 1 mm in) | gauge probe 1435.5 meets the rail | 0 mm³ (blocked expected) FAIL |
| level-crossing fault-boom (boom 20° up) | boom down, level | FAIL at both booms; cars not stopped |
| tunnel-portal fault-low (springing 0.5 m low) | headroom 5.30 over the verges | 4.9e8 mm³ in it FAIL |

### 11.4 Photo comparisons

Commons answers 429 to this container; five photos were fetched through the GPU host (scratch `roads/photos/`).
None allows a solved camera: no photo shows four or more points of known position on a piece of this kit.
- kerbs.jpg: a top-down close-up of one kerb; no perspective to solve.
- lc.jpg: a German half-barrier crossing, cropped (focal length unknown).
- roundabout.jpg: 52 mm equivalent, uncropped, but no points of standard size in view.
- junction.jpg: the junction mostly hidden by traffic.
- tunnel.jpg (Big Hill tunnel, 1600 mm gauge, cropped): only a scale reading from the gauge. Opening about 5.8 m
  wide, springing about 3.0 m; the model's rail portal is 6.4 m wide, springing 3.5 m. Outline IoU of the two
  openings drawn to these sizes (not a rendered overlay): 0.80; mean outline distance 0.35 m. This is a proportion
  check of one photo, not the spec's solved-camera comparison, and no photo is held back.
So the spec's photo comparison is **not done**; it needs photos with a known camera or surveyed points.

### 11.5 GPU review (ANGLE Metal, lane roads, 2027-01-01)

36 files, 70 views; the 1.8 m figure stands 0.5 m off each footprint, behind and to one side. Turnouts (base,
siding, crossover, reverse) now seen from about 45° above on both sides, plus toe, switch, frog and machine
close-ups. Sheets in the scratch folder `roads/sheets/`. Read against the slot values (the sun is warm): asphalt,
kerbs, ballast, rust-brown rails, buff tactile paving and red-white booms read as their slots.
