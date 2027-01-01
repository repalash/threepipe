# Medieval and fantasy (props set 5): spec

Eleven assets from the asset inventory (revision 6), with their variants, plus an assembled test castle:
a castle kit of four pieces (curtain wall, corner, tower, gatehouse), a palisade, a timber-frame house, a trebuchet,
a chest and three containers. Together they serve the medieval, RTS, 4X, city-builder (historical), fantasy RPG,
survival and tower-defence genres (inventory scores 15 to 23). Built like sets 1 to 3 (demos/props-set: the
modelling command API on the mesh kernel, run.mjs checks, catalog.mjs export). Set id `medieval`.

The truth is archaeology, surviving buildings and documented reconstructions. Generic: no single castle, house or
machine is copied, and no game's look. "Fantasy" is a variant at most (the tower's conical roof, the gilded chest),
and each such variant is still grounded in a real precedent.

Every number has a source or is marked **(chosen)**. "Read" means I read the page or PDF text; "snippet" means only a
search-engine summary was seen (the page was blocked or not opened): those numbers are weaker and say so.
Sources: section 7. Scratch notes and downloaded texts: `/tmp/claude-0/s/766870173900/scratchpad/medieval/`.

**Not in the set, and why.** The barrel and the crate are done in the props library (inventory ✅). The battering
ram, siege tower, ballista and mangonel are other siege engines: the trebuchet has the best published reconstruction
numbers (1.7) and the clearest moving part. A twin-towered gatehouse is two towers and the gatehouse block (a later
preset of the castle check, no new piece). The "damaged" wall variant and the market goods (fruit in the basket,
coins in the chest) are later.

## 0. Castle kit rules (the pieces must fit together)

| | Value | Source |
| --- | --- | --- |
| Grid | 1 m; every footprint and every join on it | as the building kit **(chosen)** |
| Crenel pitch | 3.0 m: a merlon 2.1 m wide and a crenel 0.9 m | Conwy town walls: merlons 2.1 m at 0.9 m intervals (medievalheritage.eu, read; secondary). Viollet-le-Duc, *Créneau* (read): 13th-c. merlons 1.70 to 3.30 m wide, crenels 0.70 to 1.00 m |
| Curtain wall | 2.0 m thick **(chosen)** | Conwy 1.68 to 1.8 m (Cadw guide via castlewales, snippet; Coflein, snippet); Caernarfon town wall 6 ft (1.82 m) (RCAHMW quoted in the Landmark Trust Bath Tower album, read); Beaumaris inner ward 15.5 ft (4.7 m) (Wikipedia, read) |
| Wall-walk | 7.0 m above the ground **(chosen)** | Caernarfon: wall-walk 22 ft (6.70 m) above the interior ground, walls ca. 28 ft (8.53 m) (Bath Tower album, read); Conwy 7.8 m to the corbelled wall-walk (Coflein, snippet) |
| Parapet | 0.45 m thick; crenel sill 1.0 m above the walk; merlons 2.0 m high, so their tops are at 9.0 m | Viollet-le-Duc, *Créneau* (read): "l'appui des créneaux est à 1 mètre du sol du chemin de ronde", merlons "2 mètres de haut … sur 0,45 c. d'épaisseur". Conwy 9 m overall (medievalheritage.eu, read) |
| Walk width | 1.55 m on the wall (2.0 − 0.45), 1.85 m with a 0.30 m corbel course on the inner face | derived; Conwy's walk is corbelled out on the town side (Cadw listing, snippet; Wikipedia, read: "a sequence of corbels to provide a flat, relatively wide wall-walk") |
| Arrow loops | a slit 0.08 m wide, splayed to 0.45 m inside, one in the middle of each merlon, alternating low and high from merlon to merlon | Viollet-le-Duc (read): 13th-c. loops 0.07 to 0.08 m, splay 0.40 to 0.45 m, "au milieu de chaque merlon est percée une archère"; Cadw CN014 (read): Conwy's merlons have "arrowloops alternating between low and high levels". Slit length 1.2 m **(chosen)** |
| Towers | rise one storey (4.0 m) over the walk: tower walk at 11.0 m, merlon tops at 13.0 m | Conwy towers "stand up to 15m high" (Cadw CN014, read); Caernarfon towers "rising up to 12' [3.66 m] higher" than the wall (Bath Tower album, read). 4.0 m **(chosen)** |
| Tower spacing | free on the grid (towers every 14 to 26 m in the test castle) | real circuits: Conwy 21 towers on 1.3 km, about every 45 to 54 m (Cadw CN014, read; medievalheritage.eu, read); Caernarfon "roughly seventy yards apart" (Bath Tower album, read). The test castle is smaller than real (a game layout): say so in the catalog doc |

Frame and joins:
- **Frame** as the building kit: metres, y up, the outside of the castle is +z for a straight piece. Origin on the ground:
  a straight wall at the centre of its bottom edge on its centre line (`meta.origin: 'wall'`); the corner at the
  crossing of its two centre lines; a tower and the gatehouse at the centre of their shaft (`meta.originPart`, so a
  stub on one side only does not move the check).
- **Ends.** Every piece ends in the same flat section: the wall section (2.0 m with the batter outside and the corbel
  course inside) cut square at a grid line. Two pieces join by touching those end faces; nothing overlaps.
- **Merlon rhythm across joins.** Each 3.0 m pitch is: half a crenel (0.45), a merlon (2.1), half a crenel (0.45). Two
  pieces side by side make a full 0.9 m crenel at the join, so no merlon (and no loop) is ever split by a seam.
- **Towers and the gatehouse take walls on stubs.** Their shaft is 7.0 m across; a stub of the wall section runs from
  the shaft out to the 8 m footprint's edge (±4.0 m) on each side named in the `walls` param (default `-x, +x`; `+x, -z`
  makes a corner tower; one side, an end). A wall piece butts against the stub's end face. The stub is bonded into the
  shaft as real towers are (the curtain is built into the tower), so the seam between them is inside one piece.
- **Wall-walk continuity.** The walk enters a tower or the gatehouse through a door in the stub (0.9 × 2.0 m
  **(chosen)**), on the same level, so a figure can walk the whole circuit.
- **Battered base.** Outer faces of walls, towers and gatehouse spread out 0.5 m at the ground, rising to 2.0 m
  **(chosen)**; all pieces use the same batter, so the lines meet at every join.

Kit check (section 2.1): a small castle assembled from the pieces, as kit/house.mjs does for the building kit.

## 1. The assets

Ids are new folder ids (none exists in demos/props-set). Catalog names in section 5.

### 1.1 curtain-wall: curtain wall, 6 m (variant: length 3, 6, 9 or 12 m; `stairs`)

Size 6.0 × 9.0 m, 2.85 m deep with the batter and corbels. Parts, bottom up (each sits on the one below):

| Part | How it is built | Contact |
| --- | --- | --- |
| `wall` | one prism of the wall section along x: batter outside, plain inner face | on the ground (y = 0) |
| `corbel-*` | stone corbels on the inner face every 1.5 m **(chosen)**, 0.3 m out, under the walk's edge | touch the wall's inner face |
| `walk` | the walk slab's projecting edge on the corbels (the walk itself is the wall's top) | on the corbels and the wall |
| `parapet` | the parapet 0.45 m thick on the outer edge, cut into merlons and crenels; the loops cut through the merlons with their splay | on the wall top |
| `putlog-*` | scaffold holes left by the builders, 0.15 m square, 0.3 m deep, rows every 1.5 m up and 3 m along **(chosen)** | features: cut into the wall |

`stairs: true` adds a straight flight against the inner face up to the walk (Caernarfon: "reached by flights of
stone steps beside the towers", Bath Tower album, read), 1.0 m wide, risers 0.2 m, treads 0.3 m **(chosen)**.

Slots: `stone` (new). Moving parts: none. Tiles along x every `length` (`b.tile = {step: [6, 0, 0]}`).

### 1.2 curtain-wall-corner: corner of the curtain wall (a 90° turn without a tower)

The same section turned through 90°: arms reach x = +3 and z = −3 from the crossing of the centre lines; the outer
corner is at (−1, +1) (with the batter, (−1.5, +1.5)); the outside is +z on the x-arm and −x on the z-arm, so a
straight piece turned −90° about y fits the z-arm. Footprint 4.5 × 4.5 m.

Parts: `core` (the 2 × 2 m block at the crossing: the origin part), the two arms as one prism each, corbels, walk,
parapet. Each outer face is 4.0 m from the outer corner to the arm's end: half a crenel at the end (0.45), a merlon
(2.1), a crenel (0.9), and an L-shaped corner merlon whose faces are 0.55 m each **(chosen layout, keeping full crenels
everywhere)**. The inner corner has no corbel (the corbel courses meet at a mitre).

### 1.3 castle-tower: round flanking tower (variants: `plan: round | square`, `roof: none | cone`, `walls`)

| | Value | Source |
| --- | --- | --- |
| Shaft | 7.0 m across over the batter, 8.0 m at the ground | Conwy town-wall towers "semicircular with a diameter from 4 to 5.2 meters" (medievalheritage.eu, read); Norwich D-towers 6.3 to 6.7 m (Norwich city walls survey, snippet; page gone); Chepstow's corner towers 20 m (Wikipedia, read). 7.0 **(chosen)** between town-wall towers and great towers |
| Shell | 1.5 m thick above the batter **(chosen)**, so the rooms are 4.0 m across | |
| Storeys | ground 0 to 3.5; first floor at 3.5; walk-level floor at 7.0 (doors to the stubs); fighting platform at 11.0 | Caernarfon town-wall towers had "two storeys with battlements … wooden floors" (Bath Tower album, read). Heights **(chosen)** from the kit rules |
| Floors | timber, 0.2 m thick, on a 0.15 m ledge (scarcement) where the shell steps in **(chosen)** | Southampton town walls: "a scarcement reduces the thickness of the wall" (Wikipedia, read) |
| Parapet | 8 merlons round the top: pitch 22.0 / 8 = 2.75 m, merlon 1.85, crenel 0.90 | within Viollet-le-Duc's ranges (above) |
| Loops | 3 per storey on the field side, alternating with the stubs **(chosen)** | Bath Tower album: "the upper storeys had arrowslits" |
| Doors | the walk doors in the stubs (0.9 × 2.0); a ground door on the bailey side (−z), 1.0 × 2.2 **(chosen)** | |

Parts: `shaft` (lathe of the batter and shell; the origin part), `stub-<side>` per wall side, `floor-1`, `floor-2`,
`platform` (each on its ledge: contact), `parapet` (merlons cut, loops), `door-ground` (a plank leaf: a moving part,
0 to 95° about its pintles **(chosen)**), and with `roof: cone`, `roof` (a slate cone inside the parapet, its eaves on the
parapet's inner ledge).

The cone is the "fantasy / restored" variant: Viollet-le-Duc's restorations of Carcassonne gave the towers conical
slate roofs (the inventory's "fairy-tale" castle comes from that look). Its height is 1.5 × its radius **(chosen)**; slot
`shingle`. `plan: square` is a 7.0 × 7.0 m shaft with the same storeys (Norman and town-wall towers were often
square).

Slots: `stone`, `wood-raw` (floors, door; colour override to weathered oak, below), `steel-dark` (door straps, pintles),
`shingle` (cone only).

### 1.4 gatehouse: simple gatehouse with a portcullis and doors

A tower-sized block (7.0 × 7.0 m shaft, 8.0 m with the batter, the same heights and parapet as the tower) with a gate
passage through it along z, the portcullis and two door leaves. It takes walls on stubs like a tower.

| | Value | Source |
| --- | --- | --- |
| Passage | 3.0 m wide, 4.0 m high to the crown of a two-centred arch (springing at 3.0 m) **(chosen: wide enough for a cart; no measured passage was read)** | Conwy's gates: "a central carriageway … protected by a drawbridge, portcullis and wooden gates" (Cadw CN014, read) |
| Portcullis | an oak lattice, bars 0.12 m square at 0.30 m centres **(chosen)**, iron-shod points; runs in grooves 0.15 m deep in the passage walls, 1.0 m inside the outer face; rises 4.2 m through a slot into the walk-level chamber (7.0 to 11.0 m), its top then at 8.6 m | form: Wikipedia, Portcullis (snippet: oak, metal-shod points); sizes **(chosen)** |
| Doors | two oak leaves, 0.10 m thick, of two layers of boards with iron straps and nail heads, on pintles; open inward to 95° against the passage walls **(chosen)** | Conwy (above): "wooden gates" |
| Chamber | the walk-level room holds the portcullis slot and a windlass **(chosen)** | |

Moving parts: `portcullis` slides up 0 to 4.2 m (`b.slides`); `door-l`, `door-r` turn 0 to 95° about their pintle lines
(`b.moves`, their straps and studs attached). Checks: section 2.

### 1.5 palisade: timber palisade, 6 m (variants: `walkway`, `height`)

| | Value | Source |
| --- | --- | --- |
| Logs | oak, split in two, the flat face outward; 7 to 13 in across, most 9 or 10 in: Ø 0.24 m default, seeded within 0.18 to 0.33 | Fort Necessity excavation (Harrington, NPS 1957, read): "white oak … split in two, with the split, or flat, side facing out. The original logs ranged from 7 to 13 inches in diameter; the majority 9 or 10 inches" |
| Fillers | small round poles about 5 in (0.13 m) behind the larger cracks, on the inside, at random | same: "small unsplit logs … mostly about 5 inches in diameter … fillers behind large cracks" |
| Height | 3.35 m above the ground (logs 14 ft long, 3 ft in the trench); `height` 2.2 to 3.66 | Jamestown stockade: logs "about 14 feet high and 8 to 10 inches in diameter" (historicjamestowne.org, read); Fort Necessity: post ends found 3 ft down; large stockades "pointed at the top, and often extending as much as 12 feet above the ground" (read). Modrá (9th c.) reconstruction: poles 15 to 20 cm, 220 cm above the ground (Galuška 2017, read) |
| Tops | pointed (an axe-cut point, 0.25 m long **(chosen)**) | Fort Le Boeuf, above; Modrá's were cut flat (variant `tops: flat`) |
| Setting | upright in a narrow slot trench (the buried part is not modelled: the logs end at y = 0) | Jamestown: "logs set upright into a narrow slot trench" (read); Fort Necessity trench 2.2 to 2.5 ft wide (read) |
| Rail | a cross-rail on the inside at 2/3 of the height, pegged to each log: the logs go up in units | Jamestown reconstruction: "units of logs connected by a cross-rail … installed using pegs and earthen trenches" (wydaily.com 2023, read). Rail: a half log 0.15 m **(chosen)** |
| Buttress posts | a larger post (Ø 0.36 m **(chosen)**) at each end of the 6.0 m unit | Jamestown: "Every 20 feet along the south palisade wall there is a larger support or buttress post" (read). 20 ft = 6.1 m → 6.0 on the grid |
| Loophole | one per unit: two logs set apart, a short filler behind, its top 4 ft (1.22 m) above the ground | Fort Necessity (read): "separating adjacent split logs and placing a short round log behind this opening, with the top of the filler log about 4 feet above the ground" |
| Walkway (variant `walkway`) | a fighting platform behind the logs: posts, joists and planks, 1.2 m wide **(chosen)**, its floor 1.3 m **(chosen)** under the log tops | Trelleborg had an archers' walkway (Nationalmuseet, snippet); Hen Domen had wall-walks on parts of the palisade (snippet) |

Parts: `log-*` (half-round prisms with pointed tops; 25 per unit), `filler-*`, `rail`, `peg-*` (LOD 0), `buttress-a`,
`buttress-b`, and with `walkway`, `walk-post-*`, `walk-joist-*`, `walk-plank-*`. Each log stands on the ground and
touches its neighbours (split logs set close: `gapsUnder` 30 mm **(chosen)**). Tiles along x every 6.0 m, the next
unit's `buttress-a` being this unit's `buttress-b` (`b.tile.shared`, as the scaffold bay).

Seed: each log's diameter (within the excavated range), its height (±0.1 m), a lean under 1°, which cracks get
fillers. Never the unit's length or height. Slots: `wood-raw` (oak colour), `wood-end` (the cut points and split
faces).

### 1.6 timber-house: timber-frame house, two storeys, jettied (variants below)

A box-framed house of the 15th century as surviving Suffolk houses are recorded. Every member sits on the one below:
plinth, sill, posts and studs, rails, plates, tie-beams, rafters, thatch.

| | Value | Source |
| --- | --- | --- |
| Plan | 3 bays of 3.0 m (9.0 m) by 4.6 m; `bays` 2 to 4 | Marquis of Cornwallis, Upper Layham: 11.5 × 4.6 m, "14 ft between the roof-plates"; Wickerstreet Cottage, Kersey: cross-wing 6.1 × 4.1 m (Leigh Alston, Suffolk historic building records, read). Bay 3.0 **(chosen)** |
| Plinth | brick, 0.30 m high **(chosen)**, 0.35 m wide | Alston: "a normal plinth of 15 cm (6 inches) beneath its ground sill" (Old Thatches, Preston St Mary); others 20, 60, 66, 80 cm (read) |
| Sill | 0.25 × 0.20 m **(chosen)**, on the plinth | Historic England timber guide (snippet): the sill beam along the base of the wall, studs from it to the wall plate |
| Posts | storey posts 0.25 × 0.25 m at the bay lines and corners **(chosen)** | Alston, Mullets Farm barn: posts 33 × 15 cm (read: a barn's, heavier) |
| Studs | 0.15 m face × 0.10 m deep | Old Thatches: "studs … approximately 15 cm by 10 in section" (read); Brick Kiln Farm: 14 × 9 cm (read) |
| Panels | `framing: panel` (default): 0.50 m between studs; `framing: close`: 0.305 m | Wickerstreet (1st half of the 15th c.): "relatively wide infill panels between the studs (50 cm or 20 ins)" (read); close studding panel 305 × 1830 mm (Cardiff IRC 2025 proceedings, snippet) |
| Rails | a mid-rail 0.18 × 0.13 m in each storey | Old Thatches: "mid-rails of 18 cm by 13 (7 inches by 5)" (read) |
| Braces | down-braces from the posts to the sill, in a V about the central post, trenched outside **(layout as recorded; sizes = studs)** | Wickerstreet: "the distinctive V-pattern of the wall bracing", "externally trenched braces" (read) |
| Height | plates at 4.4 m without a jetty; the jettied front adds the joist depth, 0.30 m (plates at 4.7 m) | Wickerstreet: "walls rise to a standard 4.4 m (14.5 ft) in height at their roof-plates … the mid-rails 2 m (6.5 ft) below the plates" (read) |
| Jetty | the upper storey oversails the front by 0.45 m on the ends of the floor joists (0.15 × 0.10 m at 0.40 m centres **(chosen)**), the upper sill on the joist ends, a jetty bracket at each post | Designing Buildings wiki (snippet): usually about 400 mm, up to 1200 mm; joist size: Old Thatches ceiling joists "15 cm by 10 cm" (read). 0.45 **(chosen)** |
| Roof | thatch on common rafters, pitch 55°; rafters 0.12 × 0.10 m at 0.45 m centres **(chosen)**, collars; thatch 0.30 m thick **(chosen)**, eaves 0.45 m out, gable verge 0.3 m | Alston (read, several houses and barns): "steeply pitched at 55 degrees for thatch", "between 55 and 60 degrees for straw thatch" |
| Windows | unglazed, 0.84 × 0.58 m, diamond mullions, sill and lintel tenoned to the studs; one per bay and storey on the front | Old Thatches: "84 cm wide by 58 cm deep … framed by sills and lintels that were pegged and tenoned to the adjacent studs"; "a single diamond mullion" (read) |
| Door | a doorway 0.90 m wide **(height 1.90 chosen)**, a ledged plank door on pintles | Alston: "a central aperture of 90 cm (3 ft) which would have formed a narrow, low door" (read) |
| Infill | wattle and daub, limewashed, 15 mm behind the timber faces **(chosen)**; `infill: brick` (nogging) | Historic England timber guide (snippet): oak staves sprung into the frame, hazel woven between, clay and straw daubed on both sides; Looking at Buildings (read): "wattle and mud, often replaced later by brick" |

Variants: `framing` (panel, close), `jetty` (on, off), `infill` (daub, brick), `roof` (thatch; tile later), `bays`.
A `tudor` preset is close studding, a jetty, brick plinth and black-painted timbers (the black-and-white look is later
than the frames; the default is weathered oak, **(chosen)** colours).

Parts (per bay, named by bay and storey): `plinth`, `sill-*`, `post-*`, `stud-*`, `rail-*`, `brace-*`, `joist-*`
(jetty ends), `bressumer`, `plate-*`, `tie-*`, `rafter-*`, `collar-*`, `panel-*` (the infill, in the slot between
members), `window-*` (sill, lintel, mullions), `door` (a moving part, 0 to 100°), `thatch` (a prism of the roof section
with the eaves and verge, its ridge rolled), `floor` (the upper floor boards, seen through the windows: interior,
LOD 0 and 1). Interior partitions are not modelled **(chosen)**.

Slots: `wood-raw` (oak colour), `plaster` (daub, limewash), `brick` (plinth; nogging), `thatch` (new), `steel-dark`
(door straps, pintles; LOD 0 and 1).

### 1.7 trebuchet: counterweight trebuchet (the siege engine)

Why the trebuchet: it is the siege engine of the castle era (12th to 15th c.), the inventory lists it, and several
full-size reconstructions are published with their numbers; its arm, box and sling are real moving parts.

| | Value | Source |
| --- | --- | --- |
| Axle | 3.5 m above the ground frame (0.25 m), so 3.75 m above the ground | Visby trebuchet (1995): "supports the axle at 3.5 m above the ground frame" (Visby trebuchet page, re-read 2026-12-18). The "3.6 m above the ground" on the same page is the Eketorp traction engine (1998), not the Visby trebuchet; Hansen's paper gives no axle height |
| Arm | ash, short arm 1.15 m and long arm 6.95 m: 1:6 | Visby: "a short and long arm of 1.15 and 6.95 m … divided in a ratio of 1:6" (read; its "total length of 8.6 m" does not add up: 8.1 m used); Marinus Sanudus (c. 1320) recommends 1:5.5, and 1:6 "for very long ranges" (Hansen, read); Middelaldercentret: "Ash wood was used to make the throwing arm", "splicing two pieces of square timber together" (Hansen, read) |
| Arm section | 0.35 m square at the axle, tapering to 0.15 m at the long end **(chosen)** | |
| Counterweight | a hinged box, 2650 kg loaded; box 1.2 × 1.0 × 1.25 m inside **(chosen from the mass at 1.8 t/m³ for stones and earth, chosen)**, log-cabin corner joints, on its own axle at the short arm's end | Visby: "a counterweight of c. 2650 kg" (read); Middelaldercentret box: "interlocking joints on the principle of a log cabin", built for 4000 kg (Hansen, read) |
| Frame | oak: ground frame 0.25 m square, uprights 0.20 m square; two side frames (a sill 6.0 m long **(chosen)**, an upright under the axle, two raking struts), tied by two cross sills and a top tie; 1.6 m clear between the side frames **(chosen: the box, 1.2 m wide outside, plus 0.2 m each side)** | Visby: "oak timber of 200x200 mm" uprights, ground frame "oak of 250x250mm" (read) |
| Clearance | axle height > short arm + the box's hang | Virtual Trebuchet documentation (snippet): "the height of the pivot should be greater than the sum of the Length of Short Arm and the total length of the weight"; 3.5 > 1.15 + 0.4 + 1.35 = 2.9 |
| Sling | 5 m of rope **(Ø 20 mm chosen)** with a leather pouch, its loop on a prong at the arm's end | Middelaldercentret: "sling 5 m" (Hansen, read); "The sling loop attaches to a prong at the end of the beam" (read) |
| Shot | a 15 kg ball (Ø 0.23 m at 2.4 t/m³ **(chosen)**) in the pouch | Visby and Middelaldercentret: 15 kg concrete balls (read) |
| Winch | a windlass across the rear of the frame with capstan bars, and a trigger hook on the rear cross sill **(chosen)** | Warwick's machine uses "large wooden wheels that serve as a winch" (archaeology.org, read): a treadwheel variant later |
| Trough | a plank chute on the centre line for the sling and ball **(chosen)** | |
| Overall | about 9.4 × 4.2 × 2.6 m cocked (derived); 12 t (Middelaldercentret), 22 t (Warwick, 18 m tall: a much larger machine) | Hansen; archaeology.org (read) |

Rest pose: cocked (the long arm down, its tip at the trough, the box up), as reconstructions stand ready. Param
`armAngle` poses it anywhere in its swing.

Parts: `sill-l/r`, `upright-l/r`, `raker-*`, `cross-*`, `top-tie`, `bearing-*` (iron straps over the axle), `axle`,
`arm` (with iron bands and the prong), `box-axle`, `hanger-*`, `box`, `windlass`, `bar-*`, `trigger`, `trough`,
`sling-*`, `pouch`, `ball`. Moving: `arm` turns about the axle (x) through its swing; the box, its axle and hangers,
the prong and the sling are attached to it. The box really swings on its own axle (it stays plumb): run.mjs can only
turn attached parts rigidly, so a pose script in the trebuchet's folder checks the true motion (section 2).

Slots: `wood-raw` (oak and ash), `steel-dark` (straps, bands, prong, hook), `rope` (new), `stone` (the ball; the box's
stones are not seen: the box is closed with a plank lid **(chosen)**).

### 1.8 treasure-chest: iron-bound chest (presets: coffer, strongbox, gilded)

| | Value | Source |
| --- | --- | --- |
| Coffer (default) | 1.40 m wide, 0.705 m high, 0.635 m deep; oak, clamped-front construction; wrought iron bands; a drop ring handle at each end; a central lock | V&A O109550, coffer, France, 14th c. (V&A API, read): "Chest of clamped-front type with applied iron scrollwork … At each end is a drop ring handle", "The front consists of a single plank tenoned into the front stiles … the sides … butt jointed" |
| Comparison | 1.53 × 0.76 × 0.61 m (V&A O117402, read); 1.48 × 0.62 × 0.64 m, 14th c., oak and iron (Muiderslot M1953-150, snippet); 1.44 × 0.825 × 0.54 m with strap hinges, a hasp and a square lock (Museum Wales F98.12.54, snippet) | |
| Strongbox (preset) | 0.47 × 0.25 × 0.26 m, oak and wrought iron | Science Museum A242952, "Iron bound wooden chest", 16th or 17th c. (read) |
| Gilded (preset, "golden" in the inventory) | the straps and fittings in the `brass` slot | later chests had brass fittings **(chosen as the fantasy variant)** |

Construction (as recorded for clamped-front chests): four stiles run down past the box as feet (0.20 × 0.06 m, feet
0.08 m **(chosen)**); the front and back boards are tenoned into the stiles, the ends butt between them; the bottom
sits in rebates; the lid is boards with end clamps, 0.03 m thick **(chosen)**. Iron: three strap hinges from the back
over the lid, horizontal bands on the front and ends, corner straps, nail heads every 0.10 m on the straps (LOD 0)
**(sizes chosen: straps 0.05 × 0.004 m)**; the hasp hangs from the lid's front and drops over a staple on the lock
plate (0.15 × 0.18 m **(chosen)**).

Moving: `lid` turns 0 to 100° about the hinge line (its boards, clamps, straps and the hasp attached). Slots:
`wood-raw` (oak colour), `steel-dark` (or `brass`), `wood-end`.

### 1.9 sack: filled grain sack (presets: grain, flour, lying)

| | Value | Source |
| --- | --- | --- |
| Sack | 94 × 57 cm flat, outside, for 50 kg of grain | IS 12650:2003, jute bags for 50 kg foodgrains (read): "Outside length, cm 94 … Outside width, cm 57" |
| Fill | 50 kg of wheat = 64.8 L | wheat 60 lb per US bushel of 35.239 L (Wikipedia, Bushel, read): 0.772 kg/L |
| Cloth | woven hessian (a medieval sack would be hemp or linen: same size **(chosen)**) | |

The filled shape: the 0.57 m flat width becomes a girth of 1.14 m (Ø 0.36 m); standing, the grain settles into a
flat-bottomed, bulging body; the mouth is sewn shut across, leaving two "ears" (preset `grain`) or gathered and tied
with cord (`flour`); `lying` rests on its side. Modelled as real geometry: a closed lathe of the standing body (rings and
segments known in order), then the `vertices` command moves every vertex: the flat contact patch, the slump, the sewn
mouth flattened to a seam line with ears, and seeded folds near the mouth (no cloth simulation; no new op). The checks
measure the volume.

Parts: `body`, `seam` (a stitched ridge along the mouth: a thin sweep), `cord` (flour). Slots: `cloth` (hessian colour
override), `rope` (cord).

### 1.10 basket: round willow basket, stake and strand (variant `handle`)

| | Value | Source |
| --- | --- | --- |
| Method | the base woven first, stakes pushed in beside the base sticks and turned up, the sides woven, the stakes laid down into the border | Woven Communities, stake-and-strand basketry (read): "Weave the base first … Once the sides are woven, these stakes are then used to create the border at the top" |
| Size | 0.35 m across at the rim, 0.25 m high, base 0.29 m **(chosen)** | a "typical 35 cm by 35 cm circular basket" in the Welsh hazel basket reconstruction (Thomas 2025, read; a frame basket, size only) |
| Stakes | 25 willow stakes, Ø 8 mm **(chosen)**: an odd number, so a single weaver goes in front of and behind alternate stakes on every round (randing) | **(chosen)**: the odd count is what randing needs |
| Weavers | Ø 6 mm **(chosen)**; three-rod waling at the foot and below the border **(chosen)** | |
| Base | a slath of 4 × 4 sticks crossing, opened out and woven with pairing **(chosen)** | |
| Border | a rope (plait) border from the stakes **(chosen)** | |

Real geometry: each round of weaving is a closed sweep along a path that passes in front of and behind the stakes
(the path lies on a cylinder of the basket's profile, waving out and in round each stake), so the weave reads as
woven at every level (rule: mesh-like parts never pop to flat panels). Parts: `slath-*`, `base-weave-*`,
`stake-*`, `wale-*`, `round-*`, `border`, `handle` (variant: a hoop of three rods wrapped). Slots: `wood-raw` (willow
colour override, buff).

### 1.11 amphora: Roman amphora, Dressel 1B (variant `type: dressel-20`)

| | Value | Source |
| --- | --- | --- |
| Dressel 1B | height 1.10 m **(chosen within 97 to 122 cm)**; belly Ø 0.29 m; rim Ø 0.17 m; capacity 24 L | Tyers, Internet Archaeology 1 (1996), Dressel 1 (read): "Cylindrical amphora with angular shoulders and long straight handles, generally oval in section … DR1B Collared rim with longer, slightly flared, spike … Capacity 24l"; Wikimedia Commons, Amphora Dressel 1B (Gaba; read): height 100 to 122 cm, belly 28 to 30 cm, opening 15 to 18 cm; ADS Roman Amphorae resource: 97 to 117 cm, width 28 to 29 cm, rim 17 to 18 cm (snippet) |
| Dressel 20 | globular, 0.75 m high, 0.60 m across **(chosen within)**, two thick handles, a thickened rim concave inside, a clay plug in the base; 61 to 70 L | Tyers, Dressel 20 (read): "a large globular form, with two handles and thickened, rounded or angular rim, concave internally. A distinctive 'plug' of clay seals the base", "Most record volumes between 7 and 8 modii (i.e. 61-70l)"; height 70 to 97 cm and width 56 to 66 cm (ADS resource, snippet) |
| Wall | 15 mm **(chosen; "thick-walled", ADS resource snippet)** | |

Parts: `body` (one lathe: outside up over the collared rim and down the inside to the inner floor: a closed, hollow
pot), `handle-l`, `handle-r` (sweeps of an oval section 45 × 30 mm **(chosen)** from under the rim to the shoulder,
their ends embedded 5 mm in the body: `allowOverlap` with that depth), `toe` (part of the body's lathe). The origin is
the toe's tip on the ground (`rest: upright`, open question 6) or the belly's contact line (`rest: side`).
Era: ancient (Roman); medieval settings used other jars: a medieval storage jar preset later.

Slots: `brick` (fired clay; terracotta colour override).

## 2. Checks (sets 1 to 3's, plus)

Every asset: envelope, on the ground, contacts, no unexpected overlaps, touching pairs really only touch (Manifold
intersection under 1 mm³ or thinner than 0.01 mm), closed parts face outward, triangle budget, and across levels: the
same bounds within a pixel, the same slots (or a declared drop), LOD 1 ≤ 0.5 and LOD 2 ≤ 0.2 of LOD 0's triangles.

| Asset | Checks and pass marks |
| --- | --- |
| curtain-wall | walk top 7.000 ±0.5 mm; merlon tops 9.000; each merlon 2.100 wide, each crenel 0.900 (landmarks on the merlon parts, ±0.5 mm); parapet 0.450 thick; walk width 1.550 on the wall (1.850 with the corbels); a loop is an opening 0.08 × 1.2 m through the merlon (`opening`); tiles: a copy 6 m along only touches; with `stairs`, every riser equal (±0.5 mm), the top tread level with the walk |
| curtain-wall-corner | the same heights; arm end faces at x = 3.000 and z = −3.000; each end section equal to the straight wall's (checked in the castle, below); only full crenels (0.900) on both outer faces |
| castle-tower | shaft 7.000 across at y = 3 (`sectionWidth`), 8.000 at the ground; stub ends at ±4.000; floors on their ledges (contact); walk doors' sills at 7.000; platform 11.000, merlon tops 13.000; the doors are openings 0.9 × 2.0; the ground door turns 0 to 95° clear; with `roof: cone`, the roof sits on the parapet ledge (contact) |
| gatehouse | the passage is an opening 3.0 wide below the springing at 3.0 m (`opening`) and its crown at 4.000; the portcullis slides 0 to 4.2 m without hitting anything; raised, its points are above 4.000; the door leaves turn 0, 30, 60, 95° clear of each other, the portcullis and the passage walls |
| palisade | log tops 3.35 ±0.1 m (seeded, landmark on the mean); every log on the ground; gaps between neighbouring logs under 30 mm (`gapsUnder`); the rail touches every log it crosses; buttress posts 6.000 apart; tiles with the shared buttress post; the loophole is an opening whose top is at 1.22 ±0.01 m; with `walkway`, its floor 1.30 under the log tops |
| timber-house | plinth on the ground, sill on the plinth, every post and stud on its sill or rail and under its rail or plate (contacts); jetty 0.450 (landmark: upper sill's face − lower sill's face); plates at 4.700 (jettied front) and 4.400 (back); roof pitch 55.0 ±0.2° (from the ridge height and span); panels 15 mm behind the timber faces; windows are openings 0.84 × 0.58; the door turns 0 to 100° clear; a 1.8 m figure fits under the door head (1.90 m) |
| trebuchet | axle centre at 3.500; arm 1.150 / 6.950 from the axle (landmarks on the arm's ends); box clear width ≥ 0.2 m each side to the side frames; the arm turns from cocked to 150° without hitting the frame (run.mjs, with the box rigid); **pose script** (trebuchet/poses.mjs, in its own folder like kit/house.mjs): the machine built at arm angles every 15° through the swing with the box hanging plumb: no part intersects another (real intersections) and the box never touches the ground; at rest the sling lies in the trough and the ball in the pouch (touches) |
| treasure-chest | size within ±2 mm of the preset; feet on the ground; the lid closes on the box (touches), turns 0, 45, 90, 100° clear (the hasp and strap hinges with it); the hasp sits on the staple when closed (touches); the strap hinges touch both the lid and the back |
| sack | volume 64.8 L ±10% (the measured closed volume of `body`); flat width check: girth at mid-height 1.14 ±0.05 m; the contact patch on y = 0 is at least 0.15 m across; the mesh is valid and does not cut itself (validate) |
| basket | rim 0.350 across, height 0.250 (±2 mm); 25 stakes; each round touches the stakes it passes (real intersection under 2 mm deep, the weaver pressed on the stake: `allowOverlap` with the depth written); rounds stack with gaps under 1 mm (`gapsUnder`); nothing floats |
| amphora | height 1.100, belly 0.290 and rim 0.170 across (`sectionWidth`); capacity from the inner profile 24 L ±15% (Dressel 20: 61 to 70 L); handles end on the neck and the shoulder (allowed 5 mm embed, no more) |

### 2.1 The castle check (castle/castle.mjs)

A test castle assembled from the four pieces at LOD 0, as kit/house.mjs: a front of tower, wall, gatehouse, wall,
tower; sides of two or more walls; a back with a tower at one corner and the corner piece at the other, so every
join type is used (wall to wall, wall to stub, wall to corner, gatehouse in the line). Checks:
- no two pieces share volume (real intersections of every pair whose boxes overlap);
- every join is flush: the two end faces coincide (their intersection is thinner than 0.01 mm and covers the section);
- every wall-walk top is at 7.000 ±0.5 mm and every tower platform at 11.000;
- walk probe: a box 0.6 × 1.8 m walked round the circuit at walk level, through each tower's and the gatehouse's
  walk doors, hits nothing;
- cart probe: a box 2.5 × 3.0 m passes through the gate passage with the portcullis raised and the doors open, and
  is blocked with the portcullis down.

The test castle goes in the catalog as a scene, like the kit house, with `uses` links to the four pieces.

## 3. LOD budgets (to measure)

Switch distances (run.mjs): max(6, 3 × diagonal) and max(18, 9 × diagonal); 1 px = 0.000863 × distance.

| Asset | Diagonal | LOD 1 at (1 px) | LOD 2 at (1 px) | LOD 0 | LOD 1 | LOD 2 |
| --- | --- | --- | --- | --- | --- | --- |
| curtain-wall | 11.2 m | 34 m (29 mm) | 101 m (87 mm) | 3k | 1.2k | 300 |
| curtain-wall-corner | 11.0 | 33 (29) | 99 (86) | 3k | 1.2k | 300 |
| castle-tower | 17.2 | 52 (45) | 155 (134) | 12k | 5k | 1.5k |
| gatehouse | 17.2 | 52 (45) | 155 (134) | 10k | 4k | 1.2k |
| palisade | 7.0 | 21 (18) | 63 (55) | 2.5k | 1.1k | 400 |
| timber-house | 14.3 | 43 (37) | 128 (111) | 25k | 9k | 3k |
| trebuchet | 10.7 | 32 (28) | 96 (83) | 10k | 4k | 1.5k |
| treasure-chest | 1.7 | 6 (5) | 18 (16) | 4k | 1.5k | 400 |
| sack | 1.0 | 6 (5) | 18 (16) | 3k | 1.2k | 400 |
| basket | 0.6 | 6 (5) | 18 (16) | 25k | 8k | 2.5k |
| amphora | 1.2 | 6 (5) | 18 (16) | 2k | 800 | 300 |

What each level keeps (identity anchors at every level: merlons and crenels, the batter, tower roundness, the gate
arch, the log points, the jetty and the roof pitch, the trebuchet's arm and box, the chest's straps):
- **Walls, corner, tower, gatehouse.** LOD 1 drops putlog holes (0.15 m = 5 px at 34 m: a judgement; they go before
  the loops) and the corbels become one corbel table; loops stay (0.08 m slits, 2 to 3 px, holes read dark). LOD 2:
  loops gone (1 px), tower floors and interior gone (interior), the portcullis becomes a lattice of 4 × 4 bars, the
  doors plain leaves. Merlons stay at every level (silhouette).
- **Palisade.** LOD 1: logs keep their split section with 6 segments, pegs gone (`steel-dark` none; pegs are wood).
  LOD 2: the logs merge into one prism with a sawtooth top (split logs touch: no gaps to lose), buttress posts and the
  rail stay.
- **Timber house.** LOD 1: studs and braces stay (the framing pattern is the house's identity, 0.15 m = 4 px),
  joist ends stay, rafters gone under the thatch (hidden), mullions become one bar, door straps gone. LOD 2: the frame
  members become proud boxes on the panels (still separate colours: no pop to a flat wall), windows dark recesses,
  the floor gone (interior), `steel-dark` dropped (reason: 25 mm straps under a pixel at 128 m).
- **Trebuchet.** LOD 1: bands and bearing straps gone (`steel-dark` keeps the prong and hook), sling ropes 4-sided.
  LOD 2: the windlass bars, trigger and trough planks merge; the sling becomes one rope; the box stays.
- **Chest.** LOD 1: nail heads gone; LOD 2: straps as raised bands, ring handles gone.
- **Sack.** Rings and segments halve each level; folds stay as the outline's dents.
- **Basket.** LOD 1: two rounds merge into one weaver of twice the height (12 mm, 2 px at 6 m) and the path samples
  halve; LOD 2: four rounds per band (24 mm, 1.5 px at 18 m): still in and out round the stakes, never a smooth
  cylinder. Stakes keep their count (they set the weave's rhythm).
- **Amphora.** Segments halve; handles keep their bend.

The budgets are estimates; section 4 will hold the measured numbers.

## 4. As built

All eleven assets, their variants and the test castle pass run.mjs (`**ALL PASS**`) at every level and in every pose,
rebuilt on the fixed kernel (origin/modelling-editor `ec3c4ce9`: Blender's polyfill, manifold-3d 4.0.0) on 2027-01-01.
Triangles per level (LOD 0 / 1 / 2), measured:

| Asset | Triangles | Checks beyond the common ones (numbers from the reports) |
| --- | --- | --- |
| curtain-wall | 624 / 240 | walk 7.000, merlon tops 9.000, merlon 2.100, crenel 0.900, half crenels 0.450 at the ends, parapet 0.450; loops are openings 0.08 x 1.2; tiles at 6 m. Variants 3 / 9 / 12 m: 348 / 140, 900 / 340, 1176 / 440 |
| curtain-wall-corner | 758 / 342 | arm ends at x = 4.000 and z = -4.000; crenels 0.900 at the corner; corner merlon faces 1.550; corbels rest on the body (Manifold, 1 mm) |
| castle-tower | 4360 / 1444 / 724 | shaft 7.000 and base 8.000 across (section widths); platform 11.000, merlon tops 13.000, walk floor 7.000; floors rest on their ledges; ground door turns 30 to 95° clear; the walk door is an opening 0.9 x 2.0. Variants: cone 4456 / 1492 / 704, corner 4360 / 1444 / 736, end 4248 / 1372 / 664 |
| gatehouse | 9582 / 1080 / 680 | passage an opening 3.0 wide under the springing; crown at 4.0 (stone above, clear below, probes); portcullis slides 1.0, 2.5, 4.2 m clear; leaves turn 30 to 90° clear; shut gate blocks a 2.5 x 3.0 m cart, the open pose passes it; portcullis points on the ground |
| palisade | 2158 / 906 / 356 | logs stand close (gaps 0); loophole clear above the short filler, shut below it, the filler's top at 1219.2 mm (4 ft); rail rests on the thickest log; tiles at 6 m sharing the post. Variants: walkway 2758 / 1026 / 476, low (2.2 m) 2158 / 906 / 356 |
| timber-house | 24456 / 6560 / 3960 | jetty 0.450; plates 4.700; plinth 0.300; rafters seated on the plates and tie-beams (bird's mouths; real intersections); braces cut the studs they cross; gable studs on the end tie-beams, under the end rafters; door turns 30 to 95° clear. Variants: tudor 32336 / 8168 / 4704, two-bay 18332 / 4884 / 2976, brick 24456 / 6560 / 3960 |
| trebuchet | 4304 / 1396 / 640 | axle centre 3.750 (3.5 over the ground frame); arm ratio 1:6.04; the arm turns 28 to 163° clear; box 180 mm clear of each side frame, 2.23 m over the ground at rest; poses at 0, 45, 90, 135° with the box plumb: no clashes, the box 0.67 m over the ground at its lowest (90°) |
| treasure-chest | 4092 / 668 / 396 | lid opens 45, 90, 100° clear (the hasp, lid straps and nails with it); the open pose has no clashes; stiles 0.27 m with curved feet, boards 0.16 m over the ground (V&A photo). Variants: strongbox 2860 / 636 / 364, gilded 4092 / 668 / 396 |
| sack | 1836 / 486 / 204 | 64.7 L measured (50 kg of wheat: 64.8 L); girth 1.140 m (the cloth's); 0.728 m standing; base flat over 0.15 m. Variants: flour 1840 / 512 / 216, lying 1836 / 486 / 204 |
| basket | 23628 / 10500 / 3400 | 25 stakes; weavers pressed 0.12 to 0.59 mm into the stakes and the round below (real intersections); 0.342 x 0.249 x 0.343 m (spec 0.35 x 0.25 within 3 mm of the built rim, 0.344). Variant handle 24432 / 11100 / 3796 |
| amphora | 3400 / 1016 / 584 | height 1.100, belly 0.290 (at 0.50 m), rim 0.170 (section widths); capacity 20.9 L from the inner profile (24 L ±15%: 20.4 to 27.6); both handle ends set into the wall (0.676 to 1.009 m). Variants: dressel-20 2776 / 832 / 480 (66.4 L), lying 3400 / 1016 / 584 (rests on the ground, nothing under it) |
| castle (test) | 32772 | 14 pieces placed with `b.place`; no clashes; the 14 joins flush (both sides 14.547 to 14.561 m² of wall section, within 0.1%); walks at 7.000, platforms at 11.000; a 0.6 x 1.8 m figure probe walks the whole circuit clear; the shut gate stops a cart, the open pose passes it. A planted fault (one wall 50 mm off) fails the join and overlap checks |

Rebuild on the fixed kernel (2027-01-01), and what changed from the 12-18 build:
- **Unchanged by the kernel:** curtain wall (all lengths), corner, tower (all variants), palisade (all), trebuchet (and its four
  swing poses), sack (all), basket (all): the same triangles and all rows PASS.
- **Gatehouse.** On the new tessellation the portcullis, one UNION of 19 bars touching face to face, grew to 1188 triangles
  (the faces on the shared plane keep every T-junction vertex) and the gatehouse failed its 10k budget (10530). Rebuilt as
  it is made: each timber its own part (verticals tenoned into a head beam, horizontals pinned to them, face-to-face
  touches checked), all attached to the head beam; the top rail now sits a bar's width under the head. 9582 / 1080 / 680.
- **Timber house** lost 12 triangles at LOD 1 and 2 on the new tessellation (no row changed), then gained framed gables
  (GPU review: the gable was a bare daub triangle): studs at the walls' panel spacing on the end tie-beams, up to the end
  rafters, the daub cut between them (one slab behind them at LOD 2, as the walls' infill).
- **Chest.** The photo comparison (below) showed the coffer's stiles 0.27 m wide (model 0.20) and its boards 0.16 m over
  the ground (model 0.08), the feet curving out from under the boards; rebuilt so (quarter-ellipse foot cut, a straight
  cut at LOD 2). 
- **Amphora.** Dressel 1B re-profiled from Gaba's drawing: a long tapering lower body, the widest at 0.50 m, an angular
  shoulder at 0.67 m turning in flat to a narrow neck; capacity 27.6 → 20.9 L (inside the ±15% band; the drawing's form at
  1.10 m holds about 21 L). Dressel 20 re-profiled globular (GPU review: its conical upper body read as a pear); 66.4 L.
- **Test castle** 32772 (the gatehouse's portcullis); every join, walk and cart check as before.
- **Colours.** The palisade's, basket's and chest's `meta.colors` sat after a `//` comment on the same line, so the 12-18
  GLBs shipped the plain `wood-raw` slot colour (pale); moved out of the comment (oak `#6f5d48` for the palisade and the
  chest, as section 5; willow `#c4a26b` for the basket) and rebuilt: the same triangles, all PASS.
- No workaround for the two fixed bugs (union false clashes, INTERSECT order) existed in this set's builders.

Photo comparisons (phase 3 gate; scripts, photos, cameras and overlays in
`/tmp/claude-0/s/766870173900/scratchpad/p3mf/photo/`). This spec names no reference photographs; two named sources have
images that can be scored:
- **treasure-chest**, V&A O109550 (the spec's source object; photos © V&A, used for comparison only, not distributed).
  Fit photo: the historic front photograph (4 known corners, near-orthographic camera): outline IoU 0.893 → 0.965, the
  boards' bottom edge 38 → 4 mm from the photo's edge (mean). Held-back photo: a modern 3/4 view (6 known corners, camera
  solved with 9 px rms, lens distortion not modelled): IoU 0.899 → 0.907. The iron scrollwork of the real coffer is not
  modelled (straight bands).
- **amphora**, Gaba's Dressel 1B drawing (Commons, CC BY-SA 3.0; orthographic, no camera to solve): profile IoU at 1.10 m
  0.802 → 0.901, mean radius difference 19.7 → 8.7 mm (the largest, 64 mm at 1.00 m, is the drawing's handle root). One
  drawing: nothing to hold back.
- No usable photo is named for the castle kit, palisade, timber house, trebuchet, sack, basket or Dressel 20: not scored.

Departures from the spec, and why:
- **Corner arms 4 m, not 3 m.** With 3 m arms a rectangle that mixes the corner piece with towers cannot close on the 3 m
  pitch (adjacent sides differ by 1 m). At 4 m the corner takes a tower's place anywhere; its corner merlon faces are
  1.55 m (not 0.55).
- **Chest stiles and feet** from the V&A photographs (0.27 m stiles, boards 0.16 m up), not the chosen 0.20 / 0.08 m.
- **Gate arch segmental, not two-centred.** A pointed two-centred arch cannot rise 1.0 m over a 1.5 m half span (its
  centres fall outside the opening).
- **Stubs and walks.** Tower and gatehouse walls are given as `[direction, outside]`; a stub's section is mirrored, not
  turned, where needed (a turn put the parapet on the inside of a `-x` stub).
- **Two levels for the walls and the corner** (under 1k triangles); LOD 1 drops the putlog holes. Tower and gatehouse
  loops are LOD 0 only (1.8 px at 52 m).
- **Budgets** differ from the spec's estimates where measured: tower 4.4k (spec 12k), gatehouse 9.6k (36 nail heads),
  trebuchet 4.3k (spec 10k), chest 4.1k (spec 4k, nail heads), amphora 3.4k (spec 2k), sack 1.8k (spec 3k).
- **Timber house.** The mid-rail is set by the windows (its top the sill, the lintel under the top member), not at 58%
  of the storey; both plates at 4.7 m (the jettied floor raises the whole upper storey); oak pegs at every stud tenon
  (Alston: "tenoned and pegged"); no tile-roof variant yet.
- **Trebuchet.** The box hangs 0.70 m (spec 0.40: the arm's short end crossed the box's back at rest); the windlass sits
  behind the rakers' feet; the trigger and the winch rope are not modelled; the sling and ball are left out of the
  swing poses (in flight).
- **Palisade.** The logs are split 0.5 r in front of the heart, so the flat faces are narrower than the logs and a V
  shows between them (a split through the exact middle made one flat plank wall); on a low palisade the rail rises
  above the loophole.
- **Sack.** The body is a computed ring mesh brought in with the `import` command (OBJ), not a lathe moved by `vertices`.
- **Basket.** Rods 8 mm (stakes) and 7 mm (weavers, spec 6); 28 rounds of randing from the upsett to the border; the
  three-rod waling bands are not modelled.

Not done: the tower's square plan, the wall's stairs, the house's tile roof, the chest's coins, a twin-towered gatehouse
preset, the damaged wall, the trebuchet's trigger and winch rope, an envelope check on the trebuchet, the coffer's iron
scrollwork, the thatch's rounded eaves (it reads as a slab), the strongbox's feet against its own photo (the Science
Museum page answered 403), photo comparisons for the assets without a named photo.

## 5. Slots, catalog names and facets

Slots reused: `wood-raw`, `wood-end`, `steel-dark`, `brass`, `plaster`, `brick`, `shingle`, `cloth`. Per-model colour
overrides (`meta.colors`, as the scaffold uses): oak `#6f5d48` **(chosen: weathered oak)** on `wood-raw` (palisade,
house, trebuchet, chest, tower floors and doors); willow `#c4a26b` on `wood-raw` (basket); hessian `#a68a5b` on
`cloth` (sack); terracotta `#b8734f` on `brick` (amphora).

New slots (lib.mjs SLOTS):

| Slot | Colour | Roughness | Metalness | Used by |
| --- | --- | --- | --- | --- |
| `stone` | `#9b968c` | 0.9 | 0 | curtain wall, corner, tower, gatehouse, trebuchet ball |
| `thatch` | `#9c8455` | 0.95 | 0 | timber house |
| `rope` | `#8b7752` | 0.9 | 0 | trebuchet sling, sack cord |

Catalog names and facets (scripts/sample-assets/facets.mjs values only; size from the bounds):

| Id | Catalog name | Facets |
| --- | --- | --- |
| curtain-wall | `curtain_wall` | category:structure, setting:rural, era:medieval, palette:neutral, material:stone |
| curtain-wall-corner | `curtain_wall_corner` | same |
| castle-tower | `castle_tower` | category:building, setting:rural, era:medieval, palette:neutral, material:stone, material:wood |
| gatehouse | `gatehouse` | category:building, setting:rural, era:medieval, palette:neutral, material:stone, material:wood, material:metal |
| palisade | `palisade` | category:structure, setting:forest, setting:rural, era:medieval, palette:warm, material:wood |
| timber-house | `timber_frame_house` | category:building, setting:rural, setting:urban, era:medieval, style:old-town, palette:white, material:wood, material:plaster |
| trebuchet | `trebuchet` | category:vehicle, setting:rural, era:medieval, palette:warm, material:wood, material:metal |
| treasure-chest | `treasure_chest` | category:decoration, setting:interior, era:medieval, palette:warm, material:wood, material:metal |
| sack | `grain_sack` | category:decoration, setting:rural, setting:interior, era:medieval, palette:warm, material:fabric |
| basket | `willow_basket` | category:decoration, setting:rural, setting:interior, era:medieval, palette:warm, material:wood |
| amphora | `amphora` | category:decoration, setting:coastal, setting:harbour, era:ancient, palette:warm, material:ceramic |
| (scene) | `test_castle` | category:building, era:medieval, material:stone |

## 6. Needs from the shared tools

Kept small and additive; nothing changes for sets 1 to 3:
1. **lib.mjs**: three new SLOTS entries (`stone`, `thatch`, `rope`, section 5). If the rocks set adds a `stone` slot
   first, this set uses theirs (one word for one thing).
2. **catalog.mjs**: a `medieval` entry in `SETS` with its props list (section 5), and the test castle as a scene,
   written like the kit house block. Additive lines only.
3. **run.mjs**: nothing. The two checks run.mjs cannot do (the castle assembly, the trebuchet's hanging box) live in
   this set's own folders (castle/castle.mjs, trebuchet/poses.mjs), as kit/house.mjs does. The corner, tower and
   gatehouse use the existing `meta.origin: 'wall'` and `meta.originPart`.
4. Optional, only if open question 4 picks it: catalog.mjs keeps the extras of an attached part that also moves (the
   box's own axis and pivot under the arm's node), so a game can keep the box plumb.

## 7. Sources

Read (text fetched and quoted above):
- Harrington, J. C., *New Light on Washington's Fort Necessity* (NPS, 1957), part 2: https://npshistory.com/publications/fone/new-light/part2.htm
- Historic Jamestowne: https://historicjamestowne.org/visit/plan-your-visit/fort-site/ ; https://historicjamestowne.org/archaeology/map-of-discoveries/palisades/ ; reconstruction: https://wydaily.com/latest/2023/05/29/jamestown-dedicates-reconstructed-palisade/
- Galuška, L., early medieval hillfort reconstructions at Modrá: https://www.sav.sk/journals/uploads/02111701044_Galuska.pdf
- Museum Sønderjylland, Olger Dyke panels (post setting in trench vs rammed): https://msj.dk/wp-content/uploads/2024/03/pl-2-what-did-the-olger-dyke-look-like.pdf
- Cadw, scheduled monument CN014, Conwy Town Walls: https://cadwpublic-api.azurewebsites.net/reports/sam/FullReport?id=3413
- Landmark Trust, *Bath Tower history album* (Caernarfon town walls, quoting RCAHMW): https://www.landmarktrust.org.uk/globalassets/3.-images-and-documents-to-keep/history-albums/bath-tower-history-album.pdf
- Medieval Heritage, Conwy town walls (secondary): https://medievalheritage.eu/en/main-page/heritage/wales/conwy-city-defensive-walls/
- Viollet-le-Duc, *Dictionnaire raisonné de l'architecture française*, "Créneau": https://fr.wikisource.org/wiki/Dictionnaire_raisonné_de_l’architecture_française_du_XIe_au_XVIe_siècle/Créneau
- Wikipedia: Beaumaris Castle, Conwy town walls, Chepstow Castle, Southampton town walls, Bushel
- Alston, L., Suffolk historic building records (Archaeology Data Service, arch-415-1): Old Thatches, Preston St Mary (suffolkc1-131737); Wickerstreet Cottage, Kersey (suffolkc1-61545); Mullets Farm (suffolkc1-145067); Brick Kiln Farm (suffolkc1-56002); Upper Barn, Ufford (suffolkc1-136422); the Marquis of Cornwallis, Upper Layham (suffolkc1-199729). https://archaeologydataservice.ac.uk/catalogue/adsdata/arch-415-1/dissemination/pdf/
- Looking at Buildings, timber walls: https://www.lookingatbuildings.org.uk/styles/medieval/walls-and-windows/timber-walls.html
- Visby trebuchet and Eketorp engine ("Medieval Mechanical Artillery"): https://linnamuuseum.ee/JaanMarss/juhendid/Mehaanilised_kaugrelvad_keskajal/andmebaas/Visby%20Trebuchet/artillery.html
- Hansen, P. V., experimental reconstruction of a medieval trebuchet (Middelaldercentret): https://linnamuuseum.ee/JaanMarss/juhendid/Mehaanilised_kaugrelvad_keskajal/andmebaas/Middelaldercentret/Peter%20Vemming%20Hansen/acta.html ; machines page: …/Middelaldercentret/MAC-trebuchet-biffa/middel3.html
- Archaeology magazine interview with Vemming Hansen: https://archive.archaeology.org/online/interviews/vemming/
- V&A collections API: O109550, O117402, O371851, O113758 (https://api.vam.ac.uk/v2/object/<id>)
- Science Museum Group, A242952: https://collection.sciencemuseumgroup.org.uk/objects/co155464/iron-bound-wooden-chest-chests
- Tyers, P., Roman amphoras in Britain, Internet Archaeology 1 (1996): https://intarch.ac.uk/journal/issue1/tyers/DR1.html , DR20.html , DR2-4.html
- Wikimedia Commons, File:Amphora_Dressel_1B.svg (Eric Gaba): https://commons.wikimedia.org/wiki/File:Amphora_Dressel_1B.svg
- Bureau of Indian Standards, IS 12650:2003: https://archive.org/download/gov.in.is.12650.2003/is.12650.2003.pdf
- Thomas, G., *Weaving Lost Traditions* (2025): https://repository.uwtsd.ac.uk/id/eprint/3998/
- Woven Communities, stake-and-strand basketry: https://wovencommunities.org/how-to-make/stake-and-strand-basketry/

Snippets only (not read; weaker): Coflein 95280 (Conwy: 1.8 m, 7.8 m); castlewales.com (Cadw guide: 1.68 m, 9 m);
Norwich city walls survey (towers 6.3 to 6.7 m; pages now 404); ADS Roman Amphorae resource (blocked by Cloudflare);
Designing Buildings wiki, jetty; Cardiff IRC 2025 proceedings, close-studded panel; Muiderslot and Museum Wales chests;
Warwick Castle trebuchet page (18 m, 22 t); Virtual Trebuchet documentation; Historic England timber guide;
Wikipedia, Portcullis; Nationalmuseet, Trelleborg. Historic England's *Earthwork and Timber Castles* (403) was not read.

## 8. Open questions for the user

1. **Kit module.** (a) 1 m grid, wall pieces of 3/6/9/12 m on a 3.0 m crenel pitch (Conwy's 2.1 + 0.9) **(recommended)**;
   (b) the medieval perch, 16.5 ft = 5.03 m, which Edward I's builders set out with (Bath Tower album), as the wall unit;
   (c) 2 m grid with 4 m walls, matching the building kit's panels.
2. **Towers on the wall line.** (a) the tower's centre on the wall's centre line, so one piece serves straight runs,
   corners and ends **(recommended)**; (b) towers projecting outward as real flanking towers do (D-shaped, centre
   outside the wall): truer, but straight-run only and a separate corner tower; (c) both, (b) as a later variant.
3. **Gate.** (a) a simple gatehouse block with a portcullis and doors, tower-sized so it fits the same slots
   **(recommended)**; (b) a twin-towered gatehouse as its own piece now; (c) a gate passage in a wall piece without a
   portcullis (no room above the passage for one to rise: section 1.4).
4. **Trebuchet counterweight.** (a) hinged box, checked by a pose script; in the GLB the box node is a child of the arm
   (a game keeps it plumb), with catalog need 4 **(recommended)**; (b) the same without catalog need 4 (the box turns
   rigidly with the arm unless the game handles it); (c) a fixed counterweight (simpler; an earlier, less efficient
   type).
5. **Chest default size.** (a) the 14th-c. coffer, 1.40 m (V&A), with the strongbox as a preset **(recommended)**;
   (b) the strongbox (0.47 m) as default; (c) a game-sized ~0.9 m chest **(chosen, no single source)**.
6. **Amphora at rest.** It stands on a spike and cannot stand alone. (a) upright, origin at the toe's tip, `rest: side`
   as a param **(recommended)**; (b) lying on its side by default; (c) upright in a wooden ring stand (a new part).
7. **Basket detail.** (a) real randing, about 25k triangles at LOD 0, 8k and 2.5k **(recommended: it is the only way it
   reads as wicker close up)**; (b) slewed bands (three rods worked as one, a real technique), about 8k at LOD 0;
   (c) a smooth shell with the weave left to a texture later (breaks the "real geometry" rule).
8. **Masonry.** (a) plain ashlar faces with the structural detail as geometry (batter, corbels, loops, putlog holes),
   coursing left to textures later **(recommended)**; (b) every course of blocks as geometry (tens of thousands of
   triangles per wall piece).
9. **Overlap with the farm set.** The farm set may plan a `feed-sack`. (a) this set builds `sack` (grain, flour, lying)
   and the farm set uses it **(recommended)**; (b) the farm set builds it and this set drops the sack.

## 9. What I could not verify

- Merlon and crenel widths come from one secondary page on Conwy (2.1 and 0.9 m); Viollet-le-Duc's ranges agree, and
  the Bath Tower album's figures for Caernarfon are garbled (3'6" printed as ".091m"; 9' printed as 2.14 m).
- Coflein and the Cadw guidebook figures for Conwy (1.8 m, 7.8 m; 1.68 m, 9 m) are search snippets; the Cadw
  scheduling record (read) gives only "at least 6 m" and towers "up to 15 m".
- No measured gate passage or portcullis was read: their sizes are chosen.
- Dressel 1 and Dressel 20 heights are from a Commons diagram and ADS snippets; Tyers (read) gives the forms and
  capacities only.
- The jetty depth (about 400 mm) and the close-studding panel width (305 mm) are snippets.
- The trebuchet's frame layout (sill length, rakers, windlass, trough) is chosen: the reconstructions I read give
  member sizes, axle height, arm and counterweight, not the frame's plan.
- The basket's rod sizes and counts are chosen; I found no measured medieval willow basket.
- Historic England's guides (timber framing, earthwork and timber castles) were blocked (403).
