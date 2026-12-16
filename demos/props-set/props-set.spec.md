# Shared props set: spec

Twelve generic props that 9 to 17 genres of the asset inventory need (counted from inventory revision 4).
Built with the modelling command API on the mesh kernel, like `demos/eurorack-vco`. No brands, no logos, no
real product's design: each is the generic object, sized by a standard or by published spec sheets.

Every number has a source, or is marked **(chosen)**. "Primary" means the standard body, the maker or a
public authority; "secondary" means a retailer, a forum or a summary.

## 0. Rules for the whole set

- Units: metres in the model, millimetres in this file. Y up. Origin on the ground at the centre of the
  footprint. Front (the side a player sees first, or the traffic side) faces +Z.
- One shared palette of material slots, so the set reads as one family in a scene:

| Slot | Used by | Look |
| --- | --- | --- |
| wood-raw | pallet | sawn pine, light |
| card | box | kraft brown, matte |
| tape | box | tan packing tape, slight gloss |
| plastic-hdpe | bin, cone, barrier caps | coloured, satin |
| rubber | speed bump, wheels, cone base | black, rough |
| reflective | cone, bollard, bump, rail | white or yellow, retroreflective look |
| steel-paint | container, skip, dumpster, cylinder, bollard | painted steel, colour param |
| steel-galv | guard rail, posts, bolts | galvanised zinc grey |
| concrete | Jersey barrier | light grey, rough |
| brass | cylinder valve | |
| plastic-abs | suitcase shell | colour param |

- Every prop has a `color` param where the real thing comes in colours, and presets for the common ones.
- LOD: 3 levels by the skill's rules (`lod.md`): same slots at every level, same bounds, LOD 1 about 1/3 and
  LOD 2 about 1/10 of LOD 0. A prop under 1,000 triangles at LOD 0 may ship 2 levels.
- Wear (dents, dirt, rust) is out of scope for this pass: it is a material/texture job, later.
- No reference photos: these are generic objects, so the checks are against the standard's numbers and the
  part drawings below, as for the eurorack module. If you want photo overlays as well, that is one more step
  per prop (licensed photo, solved camera, IoU).

## 1. The props (in build order: simple first)

### 1.1 pallet: EUR pallet (EPAL 1)

| Dimension | Value | Source |
| --- | --- | --- |
| Footprint, height | 1200 x 800 x 144 | EPAL (primary): https://uk-irl.epal-pallets.org/load-carriers/epal-euro-pallet |
| Parts count | 11 boards, 9 blocks, 78 nails | same |
| Board thickness | 22 (22 to 24 allowed) | same |
| Bottom boards | chamfered on the upper edge of both long sides | same |
| Deck boards | 2 x 145 outer, 1 x 145 middle, 2 x 100 between; 1200 long | Mecalux and mypalletsonline tables (secondary, agree) |
| Blocks | 6 x 145 x 100 x 78, 3 x 145 x 145 x 78 | Falkenhahn data sheet via search (secondary) |

Height check: 22 deck + 22 stringer + 78 block + 22 bottom = 144.

| Part | Count | Built from | Sits on |
| --- | ---: | --- | --- |
| Deck board | 5 | box, 1 mm edge round | the 3 stringer boards |
| Stringer board | 3 | box 800 x 145 x 22 across the deck | the 9 blocks |
| Block | 9 | box, wider ones in the middle row along the 1200 side **(chosen: the standard was not readable)** | the 3 bottom boards |
| Bottom board | 3 | box 1200 x 22, widths 100, 145, 100, 8 mm chamfer on upper long edges **(chamfer size chosen)** | ground |
| Nail heads | 78 | discs Ø7: top heads 0.2 proud, bottom heads flush in a pocket; LOD 0 only **(pattern chosen, count from EPAL)** | boards |

Openings: four-way fork entry, 100 mm clear under the stringers on the 1200 sides (78 block + 22 stringer).
Variants: `empty` (this), `loaded` (later, takes a child load: boxes from 1.6).
Budget: LOD 0 <= 3.2k, LOD 1 <= 600 (no nails), LOD 2 <= 250 (20 plain boxes, no chamfers). Changed after the build: 3k / 200 were below the floor.

### 1.2 traffic-cone: 750 mm one-piece road cone

| Dimension | Value | Source |
| --- | --- | --- |
| Height x base | 750 x 380 x 380 square base | SafeSite STS212100 sheet, BS EN 13422 compliant (maker, primary): https://www.safesitefacilities.co.uk |
| Smaller size | 450 x 290 x 290 | same (preset `small`) |
| Bands | one or two retroreflective sleeves | same |

| Part | Count | Built from | Sits on |
| --- | ---: | --- | --- |
| Base | 1 | square 380 slab, 40 thick **(chosen)**, corners R40, hollow under | ground |
| Cone body | 1 | lathe, hollow (wall 4 **(chosen)**), Ø300 at the base **(chosen)** to Ø50 at the top **(chosen)**, rounded rim | base |
| Sleeve bands | 2 | lathe rings 0.5 proud, 150 and 100 tall **(chosen)** | body |

Variants: `standard` 750 (red/orange + white), `small` 450, one or two bands.
Budget: LOD 0 <= 2k, LOD 1 <= 700, LOD 2 <= 150 (LOD 1 was 600 before the build; 640 measured).

### 1.3 bollard: steel bollard

| Dimension | Value | Source |
| --- | --- | --- |
| Diameter | 114 (Ø114.3 tube) or 168 | ASF 013, BSFG, Wrekin data sheets (makers, primary) |
| Height above ground | 1000 (range 750 to 1500) | same |
| Root below ground | 300 | same (not modelled: below origin) |

| Part | Count | Built from | Sits on |
| --- | ---: | --- | --- |
| Tube | 1 | cylinder Ø114.3 | ground |
| Dome cap | 1 | lathe, welded on, 5 mm lip **(chosen)** | tube |
| Reflective bands | 2 | rings 75 tall at 100 and 200 below the top **(chosen)** | tube |

Variants: `steel` (this), `concrete` and `lit` later. Params: height, diameter (114 or 168).
Budget: LOD 0 <= 1k, LOD 1 <= 400, LOD 2 <= 150 (3 levels: they cost little).

### 1.4 speed-bump: modular rubber speed bump, 50 mm

| Dimension | Value | Source |
| --- | --- | --- |
| Width across travel, height | 350 x 50 | Pittman 50 mm kit on NBS Source (maker-verified, primary) |
| Mid-section length | 500 | same |
| End cap length | 175 | same |
| Fixing | M10 coach screws, 4 per mid-section, 2 per end cap | same |
| Reflectors | cat's eyes on the mid-sections | same |

| Part | Count | Built from | Sits on |
| --- | ---: | --- | --- |
| Mid-section | n (param, default 4) | extruded profile, rounded hump 350 x 50 **(profile shape chosen)**, alternating black and yellow | ground |
| End cap | 2 | the profile swept into a quarter-round nose, 175 long | ground |
| Cat's eye | 2 per mid-section | inset reflector 60 x 20 **(chosen)** on each slope | mid-section |
| Coach screw head | 4 per mid, 2 per cap | recessed washer head Ø24 **(chosen)** in a counterbore | sections |

Params: sections (1 to 12). Budget per 4-section run: LOD 0 <= 4k, LOD 1 <= 1.2k, LOD 2 <= 300.

### 1.5 gas-cylinder: 13 kg propane cylinder

| Dimension | Value | Source |
| --- | --- | --- |
| Height x diameter | 580 x 315 | Calor 13 kg propane product page (primary): https://shop.calor.co.uk/13kg-propane-gas-bottle.html |
| Cross-check | 13 kg butane 560 x 305 | Flogas data sheet, section 4 (primary) |

| Part | Count | Built from | Sits on |
| --- | ---: | --- | --- |
| Body | 1 | lathe: cylinder shell Ø315 with two 2:1 elliptical dished ends **(chosen: common for LPG)**, a girth weld bead | foot ring |
| Foot ring | 1 | lathe ring Ø280 x 60 **(chosen)**, with 3 drain cut-outs | ground |
| Collar (shroud) | 1 | lathe ring with 2 hand-hole cut-outs, 120 tall **(chosen)**, guards the valve | body top |
| Valve | 1 | lathe: body, outlet, handwheel with 6 spokes **(chosen generic, not a brand's valve)** | body top |

No maker's name, no label. Colour param (red, yellow, green, blue, grey presets).
Variants: `single` (this), `rack` (later, a cage of n cylinders), `propane` = this.
Budget: LOD 0 <= 5k, LOD 1 <= 1.5k, LOD 2 <= 300.

### 1.6 cardboard-box: regular slotted carton (FEFCO 0201)

| Dimension | Value | Source |
| --- | --- | --- |
| Style | FEFCO 0201: 4 flaps top and bottom, outer flaps meet in the middle | FEFCO Code (primary) |
| Board | single wall B flute, 3 mm **(B flute nominal 3.2 per Wikipedia table; measured 2.5 elsewhere; 3 chosen)** | Corrugated fiberboard tables (secondary) |
| Size | 400 x 300 x 300 default **(chosen)**; param from 150 to 800 | |
| Tape | 48 wide, running 60 down each end **(48 mm is the common roll width: chosen)** | |

| Part | Count | Built from | Sits on |
| --- | ---: | --- | --- |
| Walls | 4 | one shell 3 mm thick, slight bulge 2 mm **(chosen)** | ground |
| Glue joint flap | 1 | 30 wide strip inside one corner **(chosen)** | walls |
| Top and bottom flaps | 8 | 3 mm plates, outer pair meeting at the centre line, inner pair under them | walls |
| Fold creases | 8 edges | rounded edge R3 | |
| Tape | 1 top, 1 bottom | 0.2 mm strip over the seam | outer flaps |

Variants: `closed`, `open` (outer flaps folded out at 100° and 120° **(chosen)**), `stack` (later).
Budget: LOD 0 <= 1.5k, 2 levels.

### 1.7 road-barrier: New Jersey concrete barrier

| Dimension | Value | Source |
| --- | --- | --- |
| Height | 32 in = 813 | FHWA (primary, via Wikipedia and the FHWA chart on dot.nd.gov) |
| Base, top width | 24 in = 610, 6 in = 152 | vendor guide (secondary); consistent with the profile below |
| Profile | 3 in (76) vertical reveal, 55° face up to 13 in (330), then 84° face to the top | FHWA chart, dot.nd.gov (primary) |
| Length | 10 ft = 3048 per precast segment **(chosen from 48barriers' 10 ft product; NJDOT PCBs are 20 ft)** | |

Profile check: run 254 / tan 55° = 178 plus 483 / tan 84° = 51 = 229, and 305 - 229 = 76 = half the top. It closes.

| Part | Count | Built from | Sits on |
| --- | ---: | --- | --- |
| Body | 1 | the profile extruded 3048, 15 mm chamfers on the long edges **(chosen)** | ground |
| Fork slots | 2 | through-pockets at the base, 300 wide x 100 tall at 1/4 and 3/4 **(chosen)** | body |
| Lifting loops | 2 | steel bar loops Ø16 **(chosen)** in recesses on top | body |
| End connector | 2 | pin-and-loop: steel loops at each end **(chosen generic)** | body ends |

Variants: `jersey` (this), `water-filled` plastic version (same profile, hollow shell, later), `sawhorse` (later).
Params: length (1.0 to 6.1 m). Budget: LOD 0 <= 2k, LOD 1 <= 700, LOD 2 <= 250 (was 500 / 100 before the build: the end pockets must stay at every level so segments tile, and LOD 2 keeps loop stubs so the bounds do not change).

### 1.8 guard-rail: W-beam guard rail (Midwest Guardrail System)

| Dimension | Value | Source |
| --- | --- | --- |
| W-beam section | 311 wide (12 1/4 in), 83 deep (3 1/4 in), 2.67 thick (12 gauge) | Armtec W-beam sheet (maker, primary); AASHTO M180 per Manitoba spec |
| Rail top height | 31 in = 787 | Kentucky TC guardrail article (MGS); Pennsylvania test |
| Post | W6x9: 150 deep, 100 flange, 4.3 web, 5.5 flange thick; 6 ft long | Kentucky TC (MGS); Gerdau data sheet for the section |
| Blockout | 6 x 8 in wood or plastic (152 x 203) | Kentucky TC |
| Post spacing | 6 ft 3 in = 1905 | FHWA Federal Lands std. 617; Armtec |
| Rail panel | 12 ft 6 in = 3810 laid length, splice mid-span (MGS) | Armtec; Kentucky TC |

| Part | Count per bay | Built from | Sits on |
| --- | ---: | --- | --- |
| W-beam panel | 1 | the W profile (two peaks, three bends) swept 3810, rolled ends at a terminal **(later)** | blockouts |
| Post | 2 | W6x9 I-section, 32 in (813) above ground **(chosen to the rail top + 1 in)** | ground |
| Blockout | 2 | block 152 x 203 x 356 tall **(height chosen)** | post flange |
| Post bolt | 2 | button head Ø32 **(chosen)** + nut, through rail, block, post | rail |
| Splice bolts | 8 at each splice | button heads Ø32, 2 rows of 4 | rail overlap |

Tiling: one bay is 3810 long with 2 posts and tiles end to end. Ends (terminals) are a separate prop, later.
Variants: `highway` (this), `wooden` (later).
Budget per bay: LOD 0 <= 4k, LOD 1 <= 1.2k, LOD 2 <= 200. Post bolt: through the flange 1 1/8 in (28.6) off the post centre line, beside the web (MwRSF Q&A); the W's valley flat is widened to take the Ø32 head (chosen).

### 1.9 wheelie-bin: 240 litre two-wheeled bin (EN 840)

| Dimension | Value | Source |
| --- | --- | --- |
| Overall height (lid closed) | 1066 | IPL 240 L data sheet, EN 840 certified (maker, primary) |
| Height to handle | 1024 | same |
| Width at base with wheels / at top rim | 575 / 582 | same |
| Depth | 724 | same |
| Wheel diameter | 200 | same |
| Handle diameter | 25 | same |
| Cross-check | 1070 x 580 x 740; 107 x 58 x 74 cm | Test Valley spec, Croydon council (primary) |

| Part | Count | Built from | Sits on |
| --- | ---: | --- | --- |
| Body | 1 | tapered tub, wall 3 mm **(chosen)**, open top, rounded corners, a rim | wheels and 2 front feet |
| Front comb | 1 | the EN 840 lifting lip under the front rim (a ledge with ribs) | body |
| Lid | 1 | moulded lid with a lip, hinged at the back | rim |
| Hinge | 2 | knuckles on the handle line | body back |
| Handle | 1 | bar Ø25 across the back | body |
| Axle + wheels | 1 + 2 | Ø200 rubber wheels, hub cap | ground |
| Front feet | 2 | moulded pads | ground |

Moving parts: lid opens about the hinge axis 0 to 270°; wheels spin. Colour param (grey, green, blue, brown, black).
Variants: `single`, `row` (an array helper). Budget: LOD 0 <= 6k, LOD 1 <= 2k, LOD 2 <= 500 (was 400; 464 measured).

### 1.10 dumpster: 4 yard front-load container

| Dimension | Value | Source |
| --- | --- | --- |
| Height front / rear | 46 in / 56 in = 1168 / 1422 | Recology CleanScapes container sheet (hauler, primary) |
| Width, depth | 78 in, 51 in = 1981, 1295 | same |
| Cross-check | 72 in wide, 48.5 in high, 54 deep | Flood Brothers (hauler) |

| Part | Count | Built from | Sits on |
| --- | ---: | --- | --- |
| Body | 1 | sheet-steel box with sloped top (rear high), sloped lower front **(slope chosen)** | skids |
| Top rim | 1 | channel around the opening | body |
| Lids | 2 | plastic lids, hinged at the rear, sloped | rim |
| Fork pockets | 2 | rectangular sleeves on the sides at mid-height **(size and height chosen: no published sheet)** | body sides |
| Skids | 2 | channel runners under the body | ground |
| Side ribs | 2 per side | pressed vertical ribs | body |

Moving parts: lids 0 to 180°. Colour param. Variants: `small` (this), `roll-off` (later).
Budget: LOD 0 <= 4k, LOD 1 <= 1.2k; 2 levels (it came out under 1k triangles at LOD 0, where a third level gains nothing).

### 1.11 shipping-container: 20 ft dry container (ISO 668 type 1CC)

| Dimension | Value | Source |
| --- | --- | --- |
| Length, width, height | 6058 x 2438 x 2591 | ISO 668 table (Wikipedia, secondary); a container maker's spec gives 6058 (0, -5) and 2438 (primary) |
| Corner fittings | 8, to ISO 1161; 178 x 162 x 118 | ISO 1161 (paywalled): widely published size (secondary) |
| Side wall corrugation | trapezoid, depth 36, pitch 278, outer face 72, inner face 70, slope 68; 1.6 inner and 2.0 outer panels | maker spec sheets (secondary, 40 ft HC; the same panel is used on 20 ft) |
| Construction | steel frame, corrugated side and end walls, die-stamped roof, corner posts, rear door frame with header and sill | maker spec (Giants, primary) |

| Part | Count | Built from | Sits on |
| --- | ---: | --- | --- |
| Bottom side rails, cross members | 2 + about 20 | C channels | bottom corner fittings |
| Corner posts | 4 | pressed sections **(profile chosen)** | corner fittings |
| Corner fittings | 8 | box castings with the 3 oval apertures | the corners |
| Side walls | 2 | corrugated sheet (the trapezoid above) welded to the rails | rails |
| Front wall | 1 | corrugated, vertical | front frame |
| Roof | 1 | die-stamped panels with small camber | top rails |
| Rear frame | 1 | header and sill | rear corner posts |
| Doors | 2 | corrugated leaves in frames; 4 hinges each | rear frame |
| Locking bars | 4 | Ø27 **(chosen)** rods with cams, keepers, handles | doors |
| Door gasket | 2 | thin rubber trim | doors |
| Fork pockets | 2 | optional, in the bottom rails **(chosen)** | rails |

Moving parts: doors 0 to 270°, locking handles. Colour param (common RAL presets; no shipping-line logos or names).
Variants: `20ft` (this), `40ft` (same parts, 12192 long), `open` (doors open).
Budget: LOD 0 <= 25k, LOD 1 <= 6k, LOD 2 <= 600 (a corrugated box with doors as flat panels).

### 1.12 suitcase: hard-shell cabin case

| Dimension | Value | Source |
| --- | --- | --- |
| Envelope including wheels and handles | 550 x 400 x 200 | common European cabin size (travel sites, secondary; IATA's reference is 560 x 450 x 250) |
| Spinner wheels | 4 x Ø50 **(chosen)** | |

| Part | Count | Built from | Sits on |
| --- | ---: | --- | --- |
| Two shells | 2 | rounded box halves, 3 mm wall **(chosen)**, vertical ribs **(chosen generic, not a brand's pattern)** | wheels |
| Zip seam | 1 | a band between the shells with a zip pull | shells |
| Telescopic handle | 1 | two tubes and a grip, extend 0 to 450 **(chosen)** | back shell |
| Carry handle | 1 | top, moulded grip | top |
| Spinner wheels | 4 | swivel housings with twin wheels | corners |

Moving parts: handle extension, wheels swivel and spin. Colour param.
Variants: `suitcase` (this), `steamer trunk`, `briefcase` (later).
Budget: LOD 0 <= 6k, LOD 1 <= 2k, LOD 2 <= 350 (was 300; the four corner units cost about 130).

## 2. Checks and pass marks (for every prop)

- Envelope against the table, within 1 mm (2 mm for the container and skip-size objects), from the geometry.
- Landmarks: the numbers in each table (board widths, profile break heights, wheel diameter, post spacing...)
  within 0.5 mm, measured from the geometry.
- Contact: every part touches what it sits on (gap 0 within 0.1 mm); nothing floats; nothing overlaps
  except where it is welded or inset by design (listed above).
- Topology: `validate` passes on every object; closed parts are manifold and face outward (volume > 0).
- LOD: triangles per level within the budget and the ratios; the bounds stay within 1 mm across levels;
  the same material slots at every level.
- Tiling props (speed bump, guard rail, barrier): two copies placed end to end meet with no gap and no clash.
- Moving parts: pivot on the hinge line; at the limits nothing passes through anything.
- Look: GPU render on the host: front, 3/4, top, and the game-camera view (1.7 m eye height at 5 m and 15 m),
  4x close-ups of every junction; a set sheet with all 12 side by side with a 1.8 m figure for scale.
- Time: wall time per prop from start to the first GPU sheet, recorded.

## 3. Output

- Builder per prop: `demos/props-set/<id>/build.mjs` (command list), `check.py` (the checks above).
- Per prop: GLB with the 3 LODs, a check report with the numbers, a sheet.
- The set: one sheet, and the inventory status set to `done` with the model id once the checks pass.
- Where the code lands (which branch and PR) is decided with you before any push.
