# Home interior (props set 8): spec

Fifteen assets that furnish a home for games (set id `interior`): a kitchen kit on the 600 mm module (base, corner, wall
and tall cabinets, a worktop with the sink, a fridge-freezer and a cooker), a dining set, a living room (sofa, coffee
table, bookcase) and a bedroom (bed, wardrobe, chest of drawers). Three more catalog rows are variants of these builders
(armchair, nightstand, TV stand). A test home (`test-home`, like castle/castle.mjs) places a kitchen run, a dining set,
a living corner and a bedroom inside building-kit walls and checks clearances, door swings and a 1.8 m figure.

Built like sets 1 to 6 (demos/props-set: the modelling command API, run.mjs checks, catalog.mjs export). Generic: no
brand, no maker's design; where a maker's sheet gives a size, only the size is used. Every number has a source or is
marked **(chosen)**. "Read" means I fetched the page or PDF and read the text; "snippet" means a search summary only.
Sources: section 8. Scratch notes and downloaded texts: `/tmp/claude-0/s/766870173900/scratchpad/interior/` (`notes.md`,
`dl/`).

Status: **approved** with every recommended answer in section 9 (2026-12-31); **built** in phase 2 (section 11).

**Lesson from set 4.** Every rock passed its checks and still looked wrong on the GPU. So each asset below has a
"reads as real" list (silhouette, edge radii, gaps, crowning, hardware at real size) and 2 or 3 reference links to
compare proportions against in the GPU review. Those lists are pass marks of the GPU review (section 3.3), not
decoration.

## 0. Rules for the whole set

### 0.1 The assets (15 builders, 18 catalog rows)

| # | Folder id (catalog name) | What | Size W x H x D (mm) | Key source |
| --- | --- | --- | --- | --- |
| 1 | `kitchen-base` (kitchen_base_cabinet) | base cabinet: door, drawers (variant), sink base (variant) | 600 x 870 x 581 (carcass top 870) | Nobilia type list (720 carcass, 561 deep, plinth 150); EN 1116 via CATAS |
| 2 | `kitchen-corner` (kitchen_corner_cabinet) | blind corner base with filler | 1200 x 870 x 581 | Nobilia corner bases (900/1000 carcass); geometry (chosen) |
| 3 | `kitchen-wall` (kitchen_wall_cabinet) | wall cabinet: one or two doors, glass door (variant) | 600 x 720 x 371, hung 1446..2166 | Nobilia wall cabinets (720 high, 350 deep); EN 1116 (≥ 450 over the worktop, 310..400 deep) |
| 4 | `kitchen-tall` (kitchen_tall_cabinet) | tall larder cabinet, two doors | 600 x 2166 x 581 | Nobilia tall carcass 2016 + plinth 150 |
| 5 | `kitchen-worktop` (kitchen_worktop) | worktop, 38 mm, with an inset sink and a tap | 2400 x 38 x 600 at 870..908 | Nobilia worktops 38 mm; EN 1116 ≥ 600 deep, 900 +50 high |
| 6 | `fridge` (fridge_freezer) | freestanding fridge-freezer, freezer drawers at the bottom | 600 x 1860 x 660 | maker sheet (Bosch KGN36VWEAG, sizes only) |
| 7 | `stove` (cooker) | freestanding 60 cm cooker: hob, controls, oven door, drawer | 596 x 908 x 600 | Hotpoint and Belling 60 cm installation manuals |
| 8 | `dining-table` (dining_table) | four-seat table, legs and aprons; 6-seat variant | 1200 x 750 x 800 | London Housing Design Guide 2010 (LHDG) furniture schedule; NKBA seating |
| 9 | `dining-chair` (dining_chair) | wooden side chair; upholstered seat variant | 450 x 880 x 500 | LHDG (450 x 450 plan); ANSUR II (seat height and depth) |
| 10 | `sofa` (sofa_3_seat) | three-seat sofa, crowned piped cushions; loveseat variant | 2000 x 850 x 900 | upholstery maker catalog (Superstyle 2024, sizes and construction only); LHDG |
| 10a | `armchair` (armchair) | the sofa builder, one seat (variant folder) | 900 x 850 x 900 | same |
| 11 | `coffee-table` (coffee_table) | coffee table with a lower shelf; glass-top variant | 1050 x 420 x 500 | LHDG (500 x 1050) |
| 12 | `bookshelf` (bookcase) | bookcase, adjustable shelves on pins | 800 x 2020 x 280 | maker (IKEA BILLY 80 x 28 x 202 cm, size only) |
| 13 | `bed` (bed_double) | platform bed, slats, mattress, two pillows; size variants | 1600 x 2000 mattress; frame 1680 x 1000 x 2080 | IKEA EU mattress sizes; Casper US sizes; LHDG |
| 14 | `wardrobe` (wardrobe) | two-door wardrobe, rail and shelf | 1000 x 2010 x 600 | maker (IKEA PAX frame 100 x 58 x 201 cm); LHDG (600 x 1200 double wardrobe) |
| 15 | `dresser` (chest_of_drawers) | chest of three drawers | 800 x 780 x 480 | LHDG (450 x 750 chest); construction as 0.4 |
| 15a | `nightstand` (nightstand) | the dresser builder: one drawer and an open shelf (variant folder) | 400 x 550 x 400 | LHDG (400 x 400 bedside table) |
| 15b | `tv-stand` (tv_stand) | the dresser builder: low, open shelf and two drawers (variant folder) | 1500 x 500 x 400 | LHDG (TV space 220 x 650) **(size chosen)** |

Why these: they are the inventory's highest-scoring furniture (revision 6: sofa 11.5, kitchen-counter 11, bed 9.5,
dining-table 7.5, dining-chair 7.5, stove 7.5; then armchair, coffee-table, tv-stand, bookshelf, side-table, fridge,
kitchen-cabinet 4.5; wardrobe, dresser, nightstand 2.5), and together they make every room a game needs to look lived in.
Variant rows (10a, 15a, 15b) are one-line folders, as the farm set's `garage-double`; they cost little once the builder
exists. The microwave, cookware and small appliances are left for a "kitchen props" pass.

**Not in the set: the bathroom.** Toilet, basin and bathtub are vitreous china and enamel: smooth organic forms made
on subdivision cages, a different technique from case goods and upholstery, with their own standards (EN 997, EN 31,
EN 14516 sizes). They make a good set of their own; question 1.

Ids: kebab-case, checked unique against demos/props-set (no `kitchen-*`, `fridge`, `stove`, `dining-*`, `sofa`,
`armchair`, `coffee-table`, `bookshelf`, `bed`, `wardrobe`, `dresser`, `nightstand`, `tv-stand`, `interior` or
`test-home` folder exists). A shared module folder `interior/` (like `kit/`, `farm/`) holds this set's helpers; it is
not a prop. Inventory ids served: kitchen-counter (base, corner, sink), kitchen-cabinet (single, double, glass), fridge,
stove, dining-table, dining-chair, sofa, armchair, coffee-table, bookshelf, tv-stand, side-table (nightstand style),
nightstand, bed, wardrobe, dresser.

### 0.2 Frame and units

Metres in the model, mm here. Y up, front +z. Furniture (rows 6 to 15): origin on the floor at the centre of the
footprint. **Kitchen kit (rows 1 to 5): the run frame**: `meta.origin: 'wall'`, x centred on the piece's width, **z = 0
the wall face** (the carcass back, the piece in +z), **y = 0 the floor** for every piece, the wall cabinet and the worktop
included. So a whole run is placed by moving each piece along x only, and run.mjs's `origin: 'wall'` row (centred on x)
applies. With `origin: 'wall'` run.mjs skips its ground row, so the floor-standing kit pieces carry a landmark
"feet min y = 0" instead.

### 0.3 Kitchen module rules (the pieces must fit together)

| | Value | Source |
| --- | --- | --- |
| Module | widths are multiples of 300 on a 600 module: base and wall 300, 400 (not on grid: allowed as a filler), 450, 500, 600, 800, 900, 1000; corner 1200 | EN 1116 nominal widths 400, 500, 600, 900 (CATAS summary, read); Nobilia base widths 30/40/45/50/60 cm, corner 90/100 cm (type list, read). 600 module **(chosen, as asked)** |
| Plinth | 150 high, 13 mm board, on levelling legs | Nobilia: plinth 70/100/150/200 mm, default 150, 13 mm (read); EN 1116 plinth ≥ 80 (CATAS, read) |
| Base carcass | 720 high, 560 deep | Nobilia: Korpushöhe 720, Seitentiefe 561 (read); 560 **(chosen, rounded)** |
| Worktop | 38 thick → top at 150 + 720 + 38 = **908** | Nobilia 38 mm (read); EN 1116 fixed heights 850, 900, 950 (+50) (CATAS, read): 908 is in 900 +50 |
| Worktop depth | 600; front overhang = 600 − (560 + 2 + 19) = **19 mm** past the fronts | EN 1116 depth ≥ 600 (CATAS, read); overhang clause 4.3.2 not read: **chosen** |
| Wall cabinets | carcass 350 deep (+ 2 + 19 fronts = 371), 720 high, top **2166** = tall cabinet top, bottom **1446** | Nobilia wall cabinets 360/576/720/792/864 high, 350 deep (read); EN 1116 wall unit 310..400 deep, ≥ 450 above the worktop (CATAS, read): 1446 − 908 = 538 ✓ |
| Tall cabinets | carcass 2016 on the 150 plinth → 2166 | Nobilia "Hochschränke Höhe 1 – 2036/2086/2116/2166/2216" = 2016 + plinth (read) |
| Boards | carcass 18 mm **(chosen as asked; Nobilia 16/19, US makers 5/8 in)**; fronts 19 mm (Nobilia 19/22, read); back 3 mm HDF in a groove (Nobilia 2.8 mm HDF, "4-6 mm tief eingenutet", read); shelves 18 mm on metal pins (Nobilia 16 mm, "Metall-Bodenträger", read) | |
| Front gaps | 3 mm between fronts, 1.5 mm at each outer edge, 3 mm under the worktop | Blum Process 32: reveals 3 mm (1/8 in) between fronts (read); the hinge datasheet's minimum gap 1.5 mm (read) |
| Front stand-off | fronts stand 2 mm proud of the carcass on bumpers | Nobilia: "2-mm starke Kunststoffpuffer an der Innenseite der Front" (read) |
| Joins | carcasses touch side to side (screwed together); fronts 3 mm apart; plinth sections butt; the worktop runs over many carcasses | as built; checked by `b.tile` and the test home |
| Corner | the blind corner takes 1200 (two modules) along its run; the return run starts at the worktop's front line, z = 600 | **chosen** (0.3.1) |
| Fridge, cooker slots | a 600 gap in the run; the cooker 596 wide, the fridge 600 with 10 mm each side | Hotpoint: "designed to fit between kitchen cabinets spaced 600mm apart" (read); fridge gap **chosen** |
| Above the hob | nothing combustible within 650 mm above the hob | Hotpoint and Belling manuals: 650 mm (read); NKBA 24 in / 30 in (read) |

#### 0.3.1 Corner geometry (chosen, from the rules above)

Run A along the back wall (x), run B along a side wall. The corner cabinet in run A spans x 0..1200 from the side wall.
Run B's cabinets cover x 0..581 (their depth with fronts); a filler of **50 mm** (chosen: ≥ the handle's 35 mm projection
+ 1.5 mm gap + margin, checked by motion in the test home) stands at x 581..631 on run A's front plane; the corner's
door covers x 632.5..1198.5 (566 wide). Formulas in the builder: `blind = depthB + filler`, `doorW = W − blind − 1.5 −
1.5`. Run B's first cabinet starts at z = 600 (behind run A's worktop line), so both runs keep the 600 grid.

### 0.4 Case goods: how they are built (kitchen, bookcase, wardrobe, chest, nightstand, TV stand)

One shared builder, `interior/case.mjs`: a carcass and a grid of compartments, each `door`, `drawer`, `open` or `glass`.

- **Carcass**: two sides (18 mm) full height, a bottom and a top between them (base cabinets: a top as two 100 mm rails
  front and back **(chosen, EU practice, the worktop covers them)**); dowelled corners (Nobilia: hardwood dowels 8 x 30,
  read) are not visible: plain touches. **Back** 3 mm HDF in a 4 mm deep groove in the sides, top and bottom, set 16 mm
  from the rear edge **(setback chosen)**: the wall cabinet's hanging rail lives in that 16 mm space.
- **System holes**: Ø5 mm, 32 mm apart, the front row **37 mm** from the front edge (Blum Process 32: "Ø 5 typ., 32 c. to
  c. typ.", 37 from the front, read). Shelf pins sit in them; LOD 0 shows the empty holes as real Ø5 x 1 mm recesses on the
  inside faces only where a shelf is not (≤ 1 px at 6 m: LOD 0 only).
- **Shelves**: 18 mm, 2 mm short of the back, 20 mm back from the front edge **(chosen)**, each resting on 4 pins
  (`touches`, Ø5 x 16 mm pin with a 3 mm ledge, **chosen**).
- **Doors**: full overlay, 19 mm, edges eased 1.5 mm (craft.md: panels 2 to 4 mm; 1.5 mm reads as an edge-banded
  panel **(chosen)**). Concealed cup hinges: cup **Ø35, 13 deep**, boring distance 5 mm (Blum 71B3750 datasheet: "diametre
  hinge boss drilling 35", "boss drilling depth 13", drilling distance 3 to 7, opening 110°, hinge arm height 39.5, read);
  cup centre 5 + 17.5 = 22.5 mm from the door edge; the mounting plate on the side's front hole row (37 mm). Hinges per
  door: 2 up to 900, 3 up to 1600, 4 up to 2000, 5 above **(chosen; Blum's chart not read)**. Hinge parts are this
  set's helper (0.9 and section 6).
- **Door pivot**: the door's hinge-side front edge. With that fixed pivot the hinge-side back edge moves inward by
  t·sin θ, so it never passes the 1.5 mm half gap into the neighbour and never touches its own carcass (worked out for the
  spec; the motion check proves it). The cup and arm move with the door; the mounting plate stays on the side. **Known
  limit**: a cup hinge is a linkage; in an open pose the arm leaves its plate by a few mm inside the cabinet.
- **Drawers**: a front (19 mm) on a box of 16 mm sides **(chosen)**, 12 mm bottom in a groove; side-mount full-extension
  ball-bearing slides **12.7 mm each side, 45.7 high** (Accuride 3832E sheet: side space (.50" + 0.031) x 2, height 1.80",
  32 mm system, read); box 500 long in a 560 carcass (Latitude: 21 in box in a 24 in cabinet, read: depth − 76 mm; we
  use depth − 60) **(chosen)**; box sides 102 or 203 high (Latitude: 4 in and 8 in sides, read). The slide's inner member,
  the box and the front move together (`slides` + `attach`); the outer member stays on the side.
- **Front heights in a 720 carcass**: one door 717; three drawers 141 + 285 + 285 with 3 mm gaps and 3 mm at the top
  **(chosen; Blum's 3-drawer split for the US 30½ in box is 157/285/317, read)**.
- **Handles**: `hardware/handle` bar, 12 mm rod, **128 mm centres** (4 x 32, the part's default), 35 mm projection;
  wardrobe and tall doors 320 mm centres **(chosen)**; nightstand `hardware/knob` Ø30 **(chosen)**. Placed at a fixed
  distance from the opening edge: 40 mm in from the free edge, top drawers centred **(chosen)**.
- **Plinth or legs**: kitchen: `furniture/foot` levelling feet (4 per carcass, Ø30 **chosen**) and a 13 mm plinth board
  set back 50 mm from the fronts **(setback chosen)**; furniture: a recessed kick of 18 mm board, set back 30 mm
  **(chosen)**, or legs.

### 0.5 Upholstery: how it is built (sofa, armchair, upholstered chair seat, mattress, pillows)

`interior/upholstery.mjs`. Real upholstery is a hardwood frame, a spring deck, foam wrapped in fibre, covered in fabric
sewn along seams. Our upholstery maker sheet (Superstyle catalog 2024, read): "Selected hardwood Solids & Furniture grade
laminates, Reinforced double wood dowels … Corner blocked", "Seat foundation is low profile 8-gauge Sinuous springs,
5-springs per seat", "foam cores. Book wrapped in bonded polyester fiber". The frame and springs are hidden: the model
is the **covered volumes** (base, arms, back) and **loose cushions** on the deck.

- **Cushion form**: a box cage of the cushion's size, its top and bottom faces subdivided and their centres raised by the
  **crown** (seat 18 mm, back 25 mm, mattress 12 mm, pillow: the full 120 mm loft **(all chosen)**), then a Catmull–Clark
  subdivision (the kernel's `subsurf` modifier, applied) with the **boxing seams creased**, so the seam stays a sharp
  feature line and the panels between are tensioned and smooth (craft.md: "few strong lines, smooth tensioned
  surfaces"). The boxing side has a slight waist (3 mm, **chosen**) as a filled cover does. Corner radius in plan 25 mm
  **(chosen)**, not a big blob radius: soft forms in craft.md take 45 mm; our cushions are firm modern ones.
- **Piping**: a 6 mm round cord (`sweep`, **chosen**) along every boxing seam of a cushion, half sunk in the seam
  (`allowOverlap` with the depth written). It is the line that stops a cushion reading as dough.
- **Gaps**: neighbouring cushions touch at their crowned sides, so a V-groove shows between them; they never overlap
  (Manifold touch check, ≤ 1 mm³).
- **Route check first**: phase 2 builds one seat cushion and renders it on the GPU before any other upholstery (question 5).
  Fallback: the sack's route (a computed ring mesh brought in with `import`), which set 5 proved.

### 0.6 Slots

Reused from SLOTS: `door-paint` (painted kitchen and furniture fronts, with colour overrides per model: the default
kitchen front is a light grey `#d9dbd6` **chosen**), `wood-raw` (hidden framing, slats, drawer boxes: raw birch/pine),
`fabric-a` (upholstery, colour override per model), `fabric-b` (mattress ticking, pillows), `glass` (glass doors, coffee
table top, fridge shelves), `steel-galv` (hinges, slides, shelf pins, rails: nickel-plated steel reads the same),
`steel-dark` (bed frame brackets, glides), `paint-white` (fridge and cooker enamel), `rubber` (fridge gaskets, feet),
`plastic-hdpe` (cooker knobs, plinth feet), `brass` (knob variant).

New slots, added only inside `// home interior (set 8)` in lib.mjs:

| Slot | Colour | Roughness | Metalness | Why |
| --- | --- | --- | --- | --- |
| `melamine` | `#f1f0eb` | 0.55 | 0 | carcass board (white melamine inside and out, Nobilia "Standard: innen weiß"); `trim` is painted woodwork, `plaster` a wall |
| `wood-finish` | `#a87b4f` | 0.45 | 0 | lacquered solid wood and veneer (tables, chairs, bed, legs); `wood-raw` (0.85) is sawn lumber and would read unfinished |
| `worktop` | `#d8d3ca` | 0.35 | 0 | laminate or quartz worktop: satin, light stone colour; nothing in SLOTS is a satin stone |
| `stainless` | `#c8cbcd` | 0.25 | 1 | brushed stainless (sink, tap, appliance trim, handles); `steel-galv` (0.45, 0.85) is galvanised and `aluminium` is painted |
| `glass-dark` | `#141618` | 0.04 | 0, opacity 0.9 | the cooker's black ceramic hob and oven door glass: dark and glossy, not the clear `glass` |

### 0.7 LOD rules for the set

- Switch distances `max(6, 3 × diag)` and `max(18, 9 × diag)`; 1 px = 0.000863 × distance. Almost every piece here is
  small: LOD 1 at 6 m (5.2 mm/px), LOD 2 at 18 m (15.5 mm/px).
- LOD 1 ≤ 0.5 and LOD 2 ≤ 0.2 of LOD 0's triangles. Under 1k triangles at LOD 0: ship one or two levels (`meta.lods`).
- **Kept at every level** (identity): the shut lines between fronts (3 mm: 0.6 px at 6 m, but they are the rhythm of a
  kitchen; the fronts stay separate boxes at every level, which costs nothing), handles (12 mm bar 2.3 px at 6 m; a box at
  LOD 2), the plinth's shadow line (50 mm setback), the worktop's overhang, the cushions' grooves, the gap under a sofa
  or bed, the legs.
- **LOD 1 drops**: system holes, hinge cups and arms, shelf pins, slides' members, drawer boxes (the front stays), piping as
  geometry (6 mm: 1.2 px; the crease line stays in the cushion), screw heads, interior shelves of closed carcasses
  (kitchen base and wall: hidden behind doors; the bookcase keeps its shelves: they are its face).
- **LOD 2**: cushions at a quarter of the subdivision, legs 6-sided, the tap and knobs as simple solids, the sink bowl
  as a 5 mm recess.
- **Slot drops (stated)**: `steel-galv` at LOD 1 in closed cabinets ("hinges, slides and pins are inside closed fronts");
  `glass` at LOD 1 in the fridge ("its shelves are inside the closed door"). Every other slot stays at every level.
- Moving parts exist at every level (doors, drawers, oven door, fridge doors), so a game can open them at any distance.

### 0.8 What makes the set read as real (general)

1. **Shut lines are real gaps** with depth (3 mm between fronts, 2 mm stand-off from the carcass), dark in shade.
2. **Edges by class** (craft.md): fronts 1.5 mm, carcass 1 mm, worktop front edge 2 mm, table tops 3 mm, solid-wood
   legs 2 mm, cushions crease + crown, appliance doors 8 to 15 mm radii. One radius everywhere is a fault.
3. **Shadow lines**: the plinth setback, the worktop overhang, the kick under the wardrobe, the gap under a sofa.
4. **Hardware at true size**: 128 mm handle centres on a 600 door look right; an oversize handle reads as a toy.
5. **Proportions from the sources**: the worktop at 908, the wall cabinets starting 538 above it, the seat at 450, the
   table at 750. Wrong by 10% and it reads as dollhouse furniture.

### 0.9 Helpers in `interior/` (this set's folder only)

`case.mjs` (0.4), `upholstery.mjs` (0.5), `hardware.mjs` (cup hinge: cup, arm, mounting plate; side-mount slide: outer and
inner members; shelf pin; wardrobe rail and rail sockets; built from `box`, `cyl`, `lathe`, sizes from 0.4),
`kitchen.mjs` (the constants of 0.3 and the run layout helper the test home uses).

## 1. The assets

### 1.1 kitchen-base: base cabinet (variants `drawers`, `sink`)

| | Value | Source |
| --- | --- | --- |
| Carcass | W x 720 x 560 on a 150 plinth (0.3) | Nobilia (read) |
| Widths | 300..1000 (0.3); two doors from 800 | Nobilia; US makers: "24" and wider will have 2 equal width 'butt' doors" (Latitude, read) |
| Inside | one adjustable shelf at mid-height (door); 3 drawers (`drawers`); no shelf and a lower back cut away for the trap (`sink`) | Nobilia: "1 Einlegeboden" (read); sink back cut **chosen** 350 high |
| Hinges, slides, fronts | 0.4 | |

Parts as built: `foot-0..3` (levelling feet on the floor) → `bottom` (on the feet: contact) → `side-l`, `side-r` (standing
on the feet beside the bottom, which sits between them: `touches`) → `rail-f`, `rail-b` (top rails between the sides) → `back`
(in the grooves, `touches`) → `pin-*`, `shelf` (on the pins) → `plinth` (13 mm, clipped to the front feet, its top 2 mm
under the bottom panel, **chosen**) → `door` (with `hinge-cup-*`, `hinge-arm-*` attached) and `plate-*` on the side, or
`drawer-k` (front, box, bottom, inner slide members attached) and `slide-k-l/r` (outer members on the sides) → `handle-*`
(attached to its door or drawer).

Reads as real: the 3 mm shut lines and 2 mm stand-off; the plinth 50 mm back in shadow; the handle bar at 128 mm centres
standing 35 mm off; the front's eased 1.5 mm edge catching a line of light; open, a white melamine box with an HDF back,
a shelf on four pins and a row of Ø5 holes, the hinge cups' Ø35 dishes on the door's back.

References: Nobilia type list, base cabinet drawings (https://www.nobilia.de/fileadmin/assets/downloads/nobilia_typenuebersicht_kurztypenliste_DE.pdf);
Wikimedia Commons, kitchen run with tall units (https://commons.wikimedia.org/wiki/File:Fridge_protruding.png, viewed);
Commons category Kitchen cabinets (https://commons.wikimedia.org/wiki/Category:Kitchen_cabinets).

Params: `width` (0.3 list), `doors` (1 or 2; default by width), `hinge` (`left`, `right`), `top` (false; true adds its
own 600-deep worktop section for a standalone counter, question 3), `open` (0..1, poses), `slotColors`.
Variants: `drawers` (3 drawers), `sink` (one door 600 or two 800+, no shelf, back cut). Slots: melamine, door-paint,
stainless (handle), steel-galv, plastic-hdpe (feet), wood-raw (drawer boxes). Motion: door 0..110° about its hinge-side
front edge (checked at 30, 60, 110); drawers slide 250 and 500.

### 1.2 kitchen-corner: blind corner base

Geometry 0.3.1: carcass 1200 x 720 x 560, a fixed `blind-panel` (melamine, 18 mm) on the blind part's front behind run B,
the `filler` (19 mm front board, 50 wide, on its own fixing batten), one 566 door, one shelf. Nobilia makes corner bases
900 and 1000 wide with 40 to 60 cm doors (read); we choose 1200 to keep the 600 grid and a full-size door.
Reads as real: from the room, a normal door with a narrow filler strip beside it that meets run B's first front at a
right angle with a 3 mm shadow; nothing else of the blind part shows.
References: Commons, corner layouts (https://commons.wikimedia.org/wiki/File:Efficiency_of_Corner_Cabinet_Solutions.svg, not viewed);
Nobilia type list (corner base drawings, link above).
Params: `side` (`left`, `right`: which end is blind), `filler` (50..100). Slots as 1.1. Motion: door 0..110°; the
handle clear of run B's door and handle at all angles (test home).

### 1.3 kitchen-wall: wall cabinet (variant `glass`)

| | Value | Source |
| --- | --- | --- |
| Carcass | W x 720 x 350, bottom at 1446, top at 2166 | Nobilia wall 720, 350 deep (read); 0.3 |
| Hanging | a steel hanging rail on the wall (z 0..4 mm) and two hangers in the top back corners hooking it, in the 16 mm space behind the back | Nobilia; hanger sizes **chosen** (rail 4 x 60 mm) |
| Inside | two shelves on pins | **chosen** |
| Underside | the bottom panel is the visible face from below: melamine, front edge banded | Nobilia: "WS-Unterseite: außen in Korpusfarbe" (read) |
| Glass door | a 19 mm frame 60 wide **(chosen)**, 4 mm float glass in a rebate (Nobilia glass shelves 5/6 mm, glass doors "ESG", read; 4 mm `glazing/pane` **chosen**) | |

Parts: `rail`, `hanger-l/r` (`touches` the rail), carcass as 1.1 without plinth and feet, `shelf-0/1`, `door` (or
`door-frame` + `door-glass`), hinges, `handle` at the door's bottom (40 mm up, **chosen**: wall doors are pulled from
below).
Reads as real: the 538 mm gap over the worktop; the cabinet's underside edge; for `glass`, shelves and pins visible
through a 4 mm pane with a frame of real depth.
References: Nobilia type list (wall cabinets); Commons category Kitchen cabinets (link above).
Params: `width`, `doors`, `height` (720 default; 360, 576, 792, 864 allowed, bottom stays 1446 except 864 which starts at
1302 **chosen**), `hinge`. Variant: `glass`. Slots: melamine, door-paint, glass, stainless, steel-galv, steel-dark (rail).
`meta.ground: false`. Motion: door 0..110°.

### 1.4 kitchen-tall: tall larder

Carcass 600 x 2016 x 560 on the plinth (2166 top). Two doors: lower 150..1446 (1293 high), upper 1446..2166 (717):
**chosen** so the door joint lines up with the wall cabinets' bottom edge, as fitted kitchens do. Five shelves, a fixed
middle shelf at 1446 **(chosen)**. 3 hinges below, 2 above. Handles 320 centres, vertical, on the lower door's top and the
upper door's bottom **(chosen)**.
Reads as real: the full-height block that ends the run; its joint line continues the wall cabinets' bottom line.
References: Nobilia type list (Hochschränke); Commons File:Fridge_protruding.png (tall units, viewed).
Params: `width` (400..600), `hinge`. Slots as 1.1. Motion: both doors 0..110°.

### 1.5 kitchen-worktop: worktop with an inset sink and a tap

| | Value | Source |
| --- | --- | --- |
| Board | 38 mm, top at 908, 600 deep; front edge eased 2 mm; 1.5 mm edging | Nobilia (read: 38 mm, 1.5 mm PP edging); radius **chosen** |
| Length | 600..4200 in 300 steps; default 2400 | Nobilia max 4100/5100 mm (read); **chosen** |
| Sink | inset single bowl with drainer, 860 x 500, bowl 340 x 400 x 180 deep, rim 1 mm sheet with a 3 mm rolled edge **(all chosen; LHDG "sink top drainer 600x1000", read)**; cut-out 840 x 480 | |
| Tap | single-lever deck mixer: base Ø50, spout 220 high, 200 reach **(chosen)**, on the sink's tap ledge | |
| Back edge | flush with the wall (z = 0) | |

Parts: `top` (a prism with the cut-out by `cut`, cutter grown 2 mm past both faces), `sink-rim` (on the top: contact),
`sink-bowl` (a closed shell 1.5 mm thick **chosen**, hanging through the cut-out: `opening` check on the top),
`drainer` (pressed ribs as 2 mm grooves, LOD 0), `waste` (Ø90 plug), `tap-base`, `tap-body`, `tap-spout` (sweep),
`tap-lever`. Reads as real: the 38 mm edge and 19 mm overhang shadow; a sink rim 1 mm proud with a rounded edge and a
bowl of real depth; a tap of true height over the bowl's back.
References: Commons category Kitchen sinks (https://commons.wikimedia.org/wiki/Category:Kitchen_sinks); LHDG kitchen
schedule (link in 8).
Params: `length`, `sink` (null or the bowl centre x, snapped so the bowl lies over one 600 sink base), `sinkSide`
(drainer left or right). `meta.ground: false`. Slots: worktop, stainless. Motion: none (the tap lever is fixed).

### 1.6 fridge: freestanding fridge-freezer

| | Value | Source |
| --- | --- | --- |
| Size | 1860 x 600 x 660 | Bosch KGN36VWEAG sheet: "Height: 1860 mm", "Width of the appliance: 600 mm", "Depth of the product: 660 mm" (read) |
| Layout | freezer at the bottom; right-hinged, reversible doors; height-adjustable front feet | same sheet (read) |
| Doors | fridge door 1860 − 820 **(chosen split: freezer door 0.80 m)**, 60 mm thick, 4 mm gap between them; edges radius 12 **(chosen)** | |
| Inside | white liner (a real cavity 40 mm walls), 4 glass shelves (sheet: "4 safety glass shelves", read), door bins, 3 freezer drawers | |

Parts: `cabinet` (shell with the two cavities cut, top hinge covers), `grille` (toe grille: slats in an opening 40 mm
deep at the bottom front, **chosen** 70 high), `foot-*`, `door-fridge`, `door-freezer` (each with its `gasket` in
`rubber`, `handle` vertical stainless bar, `bin-*` attached), `shelf-*` (glass on liner ribs), `drawer-*` (freezer, clear).
Reads as real: a tall plain box proud of the worktop line by 60 mm (the reference drawing shows this), two doors with a
4 mm black shut line, the gasket as a dark line round each door, rounded door edges, the hinge covers on top.
References: Bosch spec sheet (photo, https://media3.bosch-home.com/Documents/specsheet/en-GB/KGN36VWEAG.pdf);
Commons File:Fridge_protruding.png (viewed); Commons category Refrigerators.
Params: `hinge` (left/right), `color` (white, stainless via `slotColors`). Slots: paint-white, stainless, rubber, glass,
plastic-hdpe (liner trim), melamine (liner, white). Motion: both doors 0..120° about the hinge-side front edge
(checked 45, 90, 120); the doors' hinge side may not pass the fridge's side by more than 2 mm (so it opens beside a
tall cabinet: test home).

### 1.7 stove: freestanding cooker

| | Value | Source |
| --- | --- | --- |
| Width | fits a 600 gap: 596 **(chosen)** | Hotpoint: "fit between kitchen cabinets spaced 600mm apart" (read) |
| Height | 908, the worktop line | Hotpoint: adjustable feet, 900 to 920 mm (read) |
| Depth | 600 **(chosen; no manual read gives it)** | |
| Above | no shelf within 650 mm of the hob | Hotpoint, Belling (read) |
| Hob | black ceramic glass 4 mm on a stainless frame, four zones as 0.3 mm etched rings (LOD 0) **(chosen)** | |
| Front | control strip (5 knobs Ø38, **chosen**), oven door 596 x 560 with a glass window 400 x 260 and a bar handle, a storage drawer 150 high at the bottom **(chosen)** | |

Parts: `body` (enamel box with the oven cavity cut: real cavity with a white enamel liner, 2 shelf ladders, one wire shelf),
`hob`, `hob-frame`, `panel` (control strip), `knob-*` (on the panel: contact), `door-frame`, `door-glass` (two panes,
glass-dark outside, the inner clear), `door-handle`, `drawer` (`slides`), `foot-*` behind the drawer.
Reads as real: the hob flush with the worktop, a dark glass top with a bevel; the oven door's window showing a lit-able
cavity with shelf runners; knobs as real cylinders with a grip flat; the handle 40 mm off the door.
References: Belling 60 cm installation manual (drawing of the cooker in a run, link in 8); Hotpoint manual (link in 8);
Commons category Kitchen stoves (https://commons.wikimedia.org/wiki/Category:Kitchen_stoves).
Params: `color` (white, stainless, black via slotColors), `fuel` (electric only in v1). Slots: paint-white, stainless,
glass-dark, glass, plastic-hdpe, steel-galv (shelves). Motion: oven door turns 0..90° down about its bottom front edge
(checked 30, 60, 90: clear of the floor and the body); drawer slides 300.

### 1.8 dining-table: four-seat table (variant `six-seat`)

| | Value | Source |
| --- | --- | --- |
| Top | 1200 x 800 (4 people); 6-seat variant 1500 x 800 | LHDG schedule: dining table 4p 1200, 6p 1500, depth 800 (read) |
| Height | 750 **(chosen)**: between Bassett 737 (proportions.md) and NKBA's 30 in (762) table (read) | |
| Knee room | 610 wide x 457 deep per diner at a 30 in table | NKBA guideline 9a (read) |
| Thigh clearance | apron underside ≥ seat 450 + 191 = **641** (ANSUR II female p95 thigh clearance 191; male p50 180, p95 207) | ANSUR II public data (read, computed) |
| Build | top 28 mm (solid boards glued edge to edge, 3 mm round edges), aprons 22 x 75 set 15 mm back from the legs' outer faces, legs 70 square tapering to 45 on the inner faces, corner brackets, top fixed with buttons **(all chosen)** | |

750 − 28 − 75 = 647 ≥ 641 ✓ (the male p95, 657, does not clear: said in the checks).
Parts: `leg-0..3` (on the floor, glides), `apron-*` (tenoned into the legs: `touches`), `bracket-*` (LOD 0), `top`
(on the aprons and legs: contact), `button-*` (LOD 0), `board-joint-*` (glue lines as 0.5 mm grooves, LOD 0).
Reads as real: a thin top edge over a recessed apron (the 15 mm reveal makes the legs read as posts); tapered legs
inside; the knee space.
References: LHDG dining schedule drawings; Commons category Dining tables (https://commons.wikimedia.org/wiki/Category:Dining_tables);
Commons File:A_modern_dinner_set,_table_and_chairs_in_a_beach_house,_Auckland_-_1028.jpg (not viewed).
Params: `length` (1200..1800), `width` (800..900), `height` (720..760). Slots: wood-finish, steel-dark (brackets),
plastic-hdpe (glides).

### 1.9 dining-chair: wooden side chair (variant `upholstered`)

| | Value | Source |
| --- | --- | --- |
| Plan | 450 x 450 seat footprint (+ back rake to 500 deep overall) | LHDG: dining chair 450x450 (read) |
| Seat height | 450 | ANSUR II popliteal height (computed): male p50 430, female p50 387, p5 350; + 25 mm shoe **(chosen)**: 450 serves the male p50 and the female p95 (428 + 25); Bassett 457 (proportions.md) |
| Seat depth | 420 | ≤ ANSUR II female p5 buttock-popliteal length 441, so the seat front clears the back of the knee |
| Seat width | 430 at the front, 400 at the back **(chosen)** | ≥ the female p50 hip breadth sitting (397) |
| Back | top at 880, raked 8° **(chosen)**; three slats | |
| Build | back legs continuous floor to top rail (40 x 40, raked above the seat), front legs 40 square tapering to 32, seat rails 22 x 70, corner blocks, an H stretcher, seat 20 mm solid (or a 50 mm upholstered pad on a ply base), glides **(chosen)** | |

Parts: `leg-fl/fr` (`furniture/leg` square-taper), `leg-bl/br` (prisms: their rake is a section), `rail-*` (seat rails,
`touches` the legs), `block-*` (LOD 0), `stretcher-*`, `seat` (on the rails: contact) or `pad` (upholstery 0.5, crown
10, piped), `top-rail`, `slat-0..2`, `glide-*`.
Reads as real: thin square legs and the gap between them; the back legs' single bend where the rake starts; a 20 mm seat
with eased edges overhanging the rails by 10 mm.
References: Commons category Dining chairs (https://commons.wikimedia.org/wiki/Category:Dining_chairs); LHDG schedule.
Params: `upholstered`, `slats` (2..5). Slots: wood-finish, fabric-a (variant), plastic-hdpe.

### 1.10 sofa: three-seat sofa (variant `loveseat`; variant folder `armchair`)

| | Value | Source |
| --- | --- | --- |
| Size | 2000 x 850 x 900 **(chosen within the maker's 78..88 in long, 36..38 in deep, 35..39 in high; LHDG plans 850 x 1850 for a 3-seat, 850 x 1300 2-seat, 850 x 850 armchair, read)** | Superstyle 2024 (read): e.g. sofa 88 x 38 x 39 in, AH 26, SD 20, SH 19; chair 47 in |
| Seat height (cushion crown) | 450 | maker SH 19 in = 483 (read); Robin Bruce 18 in (snippet); chairs here at 450 **(chosen)** |
| Seat depth | 530 | maker SD 20 in = 508 (read); 23 in (snippet) **(chosen between)** |
| Arm height | 630, arms 180 wide | maker AH 26 in = 660; Rowe 24 in (snippet) **(chosen)** |
| Seats | 3 cushions of (2000 − 2 x 180)/3 = 547 wide | each ≥ ANSUR female p95 hip breadth 456 |
| Cushions | seat 150 thick, back 180 thick, leaning 15° **(chosen)**; foam core with fibre wrap (maker, read) | |
| Legs | 120 high, tapered, 6 (4 corners + 2 under the middle rail) **(chosen)** | |
| Frame | hardwood, dowelled, corner-blocked; 5 sinuous springs per seat (maker, read): hidden | |

Parts: `base` (covered seat box, 230 high, on the legs: contact), `deck` (fabric over the springs, under the cushions),
`arm-l/r` (covered, track arms: top radius 40, front panel inset 10 mm with a piped edge **chosen**), `back` (covered
frame behind the back cushions), `seat-cushion-0..2`, `back-cushion-0..2` (0.5), `piping-*`, `leg-*`.
Reads as real: the 120 mm gap under the base (negative space, the silhouette's first read); crowned cushions with piped
edges and V-grooves between them; back cushions leaning on a firm back; arms a little lower than the back; a straight,
tensioned front. Not a stack of soft boxes: the seams are sharp lines.
References: Superstyle catalog photos with dimensions (https://cdn.shopify.com/s/files/1/0283/9871/4985/files/Superstyle_Catalog_March_2024.pdf);
Commons File:Chesterfield_Buckingham_sofa.jpg (a different style; proportions of a 3-seater only); Commons category Sofas.
Params: `seats` (1, 2, 3), `armStyle` (`track` default; `rolled` later), `legHeight` (100..160). Variants: `loveseat`
(2 seats, 1460 long), folder `armchair` (1 seat, 900 x 850 x 900 **chosen between LHDG 850 and the maker's 47 in**).
Slots: fabric-a, wood-finish (legs). Motion: none.

### 1.11 coffee-table (variant `glass`)

Top 1050 x 500 (LHDG: coffee table 500x1050 or 750 diameter, read), height 420 **(chosen: just under the sofa seat;
Bassett 483, proportions.md)**, top 25 mm, legs 50 square, aprons 20 x 60, a lower shelf 18 mm at 150 **(chosen)**.
Variant `glass`: a 10 mm glass top (`glazing/pane` thickness 10) on the frame. Parts as the table, plus `shelf` on four
cleats. Reads as real: thin top and lower shelf, the shelf's shadow, the glass's green edge (glass slot thickness reads at
10 mm). References: LHDG living schedule; Commons category Coffee tables (https://commons.wikimedia.org/wiki/Category:Coffee_tables).
Slots: wood-finish, glass (variant).

### 1.12 bookshelf: bookcase

| | Value | Source |
| --- | --- | --- |
| Size | 800 x 2020 x 280 | IKEA BILLY "31 1/2x11x79 1/2"" (read; 80 x 28 x 202 cm) |
| Shelves | a fixed shelf at 1010 (the middle), 4 adjustable on pins, top and bottom; pitch about 300 (octavo books) **(chosen)** | |
| Build | 0.4 carcass (18 mm), HDF back nailed into a 3 mm rebate **(chosen)**, a kick 60 high set back 20 **(chosen)** | |

Parts: case (`side-l/r`, `top`, `bottom`, `kick`, `back`, `shelf-fixed`, `shelf-0..3` on `pin-*`), system holes (LOD 0).
Reads as real: a thin case of 18 mm edges with deep shelves in shadow, the back panel's colour between them, pins under
each loose shelf, the kick's shadow. Empty: books are a later prop.
References: Commons File:Billy_Bookcase.jpg (not viewed); IKEA BILLY page (photo with sizes, https://www.ikea.com/us/en/p/billy-bookcase-white-00263850/);
Commons category Bookcases (https://commons.wikimedia.org/wiki/Category:Bookcases).
Params: `width` (400, 800), `height` (1060, 2020), `shelves`. Slots: melamine (or door-paint colour), steel-galv (pins).

### 1.13 bed: platform bed, slats, mattress, pillows (variants `single`, `double-140`, `us-queen`, `us-king`)

| | Value | Source |
| --- | --- | --- |
| Mattress | 1600 x 2000 (default); 900, 1400, 1800 x 2000; US queen 60 x 80 in (1524 x 2032), king 76 x 80 in (1930 x 2032) | IKEA "European sizes: 80 x 200, 90 x 200, 140 x 200, 160 x 200, 180 x 200" (read); Casper "Queen: 60" x 80"", "King: 76" x 80"" (read); LHDG double bed 2000x1500, single 2000x900 (read) |
| Mattress thickness | 200 **(chosen; no source read)**, a 12 mm crown, tape-edge piping at top and bottom | |
| Mattress top | 500 above the floor **(chosen: sitting height on the edge ≈ the chair seat + crushed foam)** | |
| Frame | side rails 25 x 200, head and foot rails, ledger strips inside the rails, 28 slats 70 x 18 with a centre rail on two legs, corner legs 60 square; mattress 20 mm clear of the rails all round; rails' top 120 below the mattress top **(all chosen)** | |
| Headboard | 1000 above the floor, 25 mm panel between the head legs **(chosen)** | |
| Pillows | 500 x 800 (IKEA "standard 50cm x 80cm", read); US variants 20 x 26 in (snippet) | |
| Room | 400 mm bed-making space along each side | LHDG activity zones: "Bed Making Space 400x Length of Bedspace" (read) |

Parts: `leg-*` → `rail-head`, `rail-foot`, `rail-l/r` (`touches` the legs) → `ledger-l/r` → `slat-0..27` (on the ledgers:
contact) and `centre-rail` on `centre-leg-*` → `mattress` (on the slats: contact; 0.5) with `tape-top`, `tape-bottom`
(piping) → `pillow-0/1` (on the mattress, 0.5: crown is the loft, corners pinched to 40 mm).
Reads as real: a mattress standing 120 mm proud of the rails with a soft piped edge; a slight crown; pillows that are
thick in the middle and thin at the corners; the gap under the bed; a headboard that frames it.
References: Commons category Beds (https://commons.wikimedia.org/wiki/Category:Beds); Commons category Mattresses
(https://commons.wikimedia.org/wiki/Category:Mattresses); LHDG bedroom schedule.
Params: `size` (variants), `headboard` (true), `pillows` (0..4). Slots: wood-finish, wood-raw (slats), fabric-b, steel-dark
(rail brackets, LOD 0). Motion: none. Bedding: question 6.

### 1.14 wardrobe: two-door wardrobe

| | Value | Source |
| --- | --- | --- |
| Size | 1000 x 2010 x 600 (with doors) | IKEA PAX frame "39 3/8 x 22 7/8 x 79 1/8 in" (100 x 58 x 201 cm, read); LHDG double wardrobe 600x1200 plan (read) |
| Inside | top shelf at 1750, hanging rail (Ø25 oval steel tube **chosen**) 60 mm under it: 1690 clear hanging height above the bottom **(chosen)** | |
| Doors | two 19 mm, 4 hinges each (0.4), 110° | |
| Base | kick 60 set back 30 **(chosen)** | |

Parts: case (0.4) → `shelf` (fixed), `rail` on `rail-socket-l/r` → `door-l/r` with hinges, `handle-l/r` (320 centres,
vertical, at the meeting edges).
Reads as real: two tall flat doors with a 3 mm line down the middle and the long handles; the kick's shadow; open, a rail
with room under it for a coat (a 1000 mm probe).
References: IKEA PAX category page (photos with sizes, https://www.ikea.com/us/en/cat/pax-wardrobes-19086/); Commons
category Wardrobes (https://commons.wikimedia.org/wiki/Category:Wardrobes); Commons File:Empty_wooden_wardrobe_closeup.jpg (not viewed).
Params: `width` (500, 750, 1000), `height` (2010, 2360). Slots: melamine, door-paint, stainless, steel-galv.
Motion: doors 0..110° (checked 30, 60, 110).

### 1.15 dresser: chest of drawers (variant folders `nightstand`, `tv-stand`)

| | Size | Layout | Source |
| --- | --- | --- | --- |
| dresser | 800 x 780 x 480 | 3 drawers (equal **chosen**), top 22 mm overhanging 10 mm, kick 60 | LHDG chest of drawers 450 x 750 (read); size **chosen** a little deeper |
| nightstand | 400 x 550 x 400 | one drawer 150 over an open shelf; top level with the mattress + 50 | LHDG bedside table 400x400 (read); height **chosen** |
| tv-stand | 1500 x 500 x 400 | open compartment 1500 x 200 over two drawers 750 wide, on 100 mm legs | LHDG "space for TV" (read); all **chosen** |

Parts as 0.4 (drawers on side-mount slides, knobs on the nightstand).
Reads as real: drawer fronts with even 3 mm gaps, a top thicker than the sides overhanging by 10 mm, handles centred;
the TV stand's open shelf in shadow.
References: Commons category Chests of drawers (https://commons.wikimedia.org/wiki/Category:Chests_of_drawers); Commons
File:Caixoneira_branca_(20240831).jpg (not viewed); Commons category Nightstands; Commons File:Aanightstand1.jpg (not viewed).
Params: `width`, `drawers` (2..4). Slots: wood-finish (or melamine + door-paint), stainless, brass (knobs), steel-galv.
Motion: every drawer slides 50% and 100% of its box.

## 2. The test home (`test-home`, like castle/castle.mjs)

Built with `b.place` at LOD 0. Walls: the building kit's `wall-panel` and `wall-panel-door` pieces (2 m panels, 0.2 m
thick, drywall inside, storey 3.0 m), laid out as kit/house.mjs does (side walls run past the ends, no corner piece). Floor
at y = 0 (the kit house's ground floor has no slab either). Origin: `meta.originPart` on the open-plan room's back wall.

Plan (centre lines, metres): one row of two rooms, 4.0 m deep (inside 3.8).
- **Open-plan kitchen, dining and living**, x 0..8 (inside 7.8 x 3.8):
  - an L-shaped kitchen in the back-left corner, so every join type is used (corner, filler, return run, worktop
    corner butt joint) **(chosen)**. Run A along the back wall from the left wall's drywall face: `kitchen-corner`
    (1200, blind end in the corner), `kitchen-base` sink 600, `kitchen-base` drawers 600, `stove` (600 slot),
    `kitchen-base` 600, `fridge` (600 slot), `kitchen-tall` 600. `kitchen-worktop` over the bases (two lengths: the
    cooker breaks it). `kitchen-wall` 600 over the sink, drawers and last base, none over the cooker (650 rule).
    Run B along the left wall, starting at z = 600 from the back wall: `kitchen-base` 600 x 2 under its own worktop;
  - the fridge's hinge side faces the tall cabinet, so its door check runs against a real neighbour;
  - dining: `dining-table` (1200 x 800) with 4 `dining-chair`s, placed 1100 from the counter fronts;
  - living corner at the right end: `sofa` against the right wall, `armchair`, `coffee-table` 450 in front of the sofa,
    `bookshelf` against the back wall, `tv-stand` opposite the sofa.
- **Bedroom**, x 8..12 (inside 3.8 x 3.8, ≥ LHDG 12 m² and 2.75 m wide, read): `bed` (1600) head against the back wall,
  centred; `nightstand` each side; `wardrobe` on the side wall; `dresser` on the front wall. The two rooms connect through
  a `wall-panel-door` (the kit door: 36 in leaf, more than the LHDG 750 mm clear opening, read).

Checks (all from the geometry, with `probe` and `restsOn` from castle/kit.mjs, imported read-only):
1. **Fit**: every pair of placed pieces only touches (real intersections, as the castle); every piece stands on the floor
   or hangs on the wall (landmarks), wall cabinets' backs on the drywall face.
2. **Run joins**: carcasses side to side (touch), fronts 3 mm apart (gapsOver 2.9 / gapsUnder 3.1 along x), the worktop
   on every base carcass top (contact), worktop overhang 19 ±0.5 past the fronts, the corner butt joint of the two worktops
   (touch), the corner door's handle clear of the return run's first door at every angle (motion, below).
3. **Door swings**: every door, drawer, fridge door and oven door brought in by `b.place` keeps its motion check, now
   against everything in the room (lib.mjs `place` merges motion checks): no door hits a wall, a neighbour, a handle, the
   table, the bed or a nightstand at any checked angle. Fridge doors at 90° clear the tall cabinet beside them.
4. **Clearances** (probe boxes 2.0 m high that must be clear):
   - kitchen work aisle ≥ 1067 between the counter fronts (and the fridge's front) and the tucked chairs (NKBA guideline 6,
     read: 42 in for one cook);
   - walkway ≥ 914 (NKBA guideline 7, read) from the room door to the kitchen, the table and the sofa; LHDG hallways 900
     (read);
   - behind a seated diner where people pass: ≥ 914 to edge past (NKBA 8a, read);
   - dishwasher-free run: each drawer's full extension (500) clear;
   - bedroom: 400 bed-making space along both sides of the bed (LHDG, read); 700 x 1100 dressing space in front of the
     wardrobe (LHDG activity zone "Dressing/Drying Space 700x1100", read);
   - the door's swing (kit door, 0..90°) clear.
5. **The 1.8 m figure** (sizes: ANSUR II male p50 scaled to 1.80 m stature, factor 1800/1755; probes must be clear of
   everything except the surface they rest on and, for the bed, the pillow):
   - seated: thigh box 400 wide x 633 deep x 185 high on the seat top (+1 mm), torso box 400 x 250 x 757 above it against
     the back, lower-leg box from the floor to the seat front; on each chair (pulled out 300), each sofa seat, the
     armchair. At the table: the thigh box under the apron (the knee check of 1.8);
   - lying: 1800 x 530 x 250 on the mattress top (+1 mm), its head end 50 mm from the headboard: clear of the headboard,
     the foot rail and the nightstands; the pillows are allowed (the head rests on one).
6. **Planted faults** (shown to fail before trusted, review.md): a chair moved 300 into the aisle (aisle probe fails); a
   wall cabinet 50 mm lower (the 538 landmark fails); the wardrobe 300 closer to the bed (door motion fails); the fridge
   moved 10 mm into the tall cabinet (fit fails).

Run time risk: ~40 moving parts, each checked against the union of the room at 3 angles. The castle ran 14 pieces fine.
If a run passes 10 minutes, the room builder keeps only the motion checks of pieces within 1 m of another piece
(a filter in `test-home` itself, no tool change), and the rest stay checked in their own runs.

## 3. Checks and pass marks

### 3.1 Every asset

Sets 1 to 6's checks: envelope (±1 mm of the spec size; upholstery ±5 mm, since the crown and piping sit on the
surface), on the floor (or the run frame's landmarks, 0.2), centred, contacts (±0.1 mm), no unexpected overlaps, touching
pairs only touch (Manifold, < 1 mm³ or thinner than 0.01 mm), closed and outward, validate, budget per level, LOD bounds
within 1 px at the switch distance, same slots at every level (declared drops only), export one mesh per slot plus the
moving parts. Each variant is run with `--variant`, each pose with `meta.poses` (doors and drawers open).

### 3.2 Per asset

| Asset | Check | Pass mark |
| --- | --- | --- |
| kitchen-base | carcass top (rail-f max y) | 870.0 ±0.5 |
| | carcass depth; fronts' front face | 560.0 ±0.5; 581.0 ±0.5 (2 mm stand-off: landmark on the front's min z = 562) |
| | plinth front face 50 behind the fronts | 531.0 ±0.5 |
| | front widths W − 3 (two doors (W − 6)/2), heights 717 or 141/285/285 | ±0.3 |
| | gaps between fronts | 3.0 ±0.2 (gapsOver 2.8, gapsUnder 3.2) |
| | shelf on 4 pins, pins in holes 37 from the front, 32 pitch | touches; landmarks ±0.2 |
| | hinge cup Ø35 x 13 in the door, 22.5 from the edge | sectionWidth 35.0 ±0.2; landmark ±0.2 |
| | door 30/60/110° clear (pose `open`: no clashes) | clear |
| | drawers slide 250, 500 clear; the inner slide member on the outer one at full extension (overlap ≥ 100) | clear; verify |
| | tiles at W (a copy W along only touches) | < 1 mm³ |
| | feet on the floor | min y 0 ±0.1 |
| kitchen-corner | filler at x 581..631 from the blind end; door 566 | ±0.5 |
| | door 110° clear; tiles with a 600 base on its open side | clear; touch |
| kitchen-wall | bottom 1446.0, top 2166.0; depth 350 + 21 | ±0.5 |
| | hangers hook the rail (touch); rail on the wall plane z 0 | touch; ±0.1 |
| | glass variant: the pane sits in the frame's rebate (touches); opening through the frame | touch; opening |
| kitchen-tall | top 2166.0; door joint at 1446 ±0.5 (lines up with kitchen-wall) | ±0.5 |
| kitchen-worktop | top at 908.0, underside 870.0, depth 600.0 | ±0.5 |
| | sink cut-out 840 x 480 (`opening`), rim on the top (contact), bowl depth 180 | ±0.5 |
| | tap spout 220 over the sink deck, reaching the bowl's centre ±20 | landmarks |
| fridge | 1860 x 600 x 660 | ±1 |
| | door gap 4 ±0.3; each door 0..120° clear; hinge side never past the side by > 2 mm (verify on the posed door's bounds) | clear |
| | shelves on the liner ribs (contact); gasket on the door (touch) | |
| stove | 596 x 908 x 600; hob top 908.0 = worktop | ±0.5 |
| | oven door 30/60/90° clear of the floor and the body; drawer slides 300 | clear |
| | knobs on the panel (contact) | |
| dining-table | top 750.0; apron underside ≥ 641 (report 647) | ±0.5 |
| | knee probes 610 x 457 per diner (2 per long side) from the floor to the apron underside, inside the legs | clear |
| | legs on the floor, aprons into legs (touch) | |
| dining-chair | seat top 450 ±1 (pad crown ±3); seat depth 420; front width 430 | landmarks |
| | the 1.8 m seated probe (2.5) clear | clear |
| | back legs continuous floor to top rail; rails touch the legs | |
| sofa (and variants) | seat crown 450 ±5; arm top 630 ±2; seat depth 530 ±5; gap under the base 120 ±1 | landmarks |
| | each seat cushion ≥ 456 wide; cushions touch, never overlap | Manifold |
| | the seated probe on each seat clear of the arms and the back cushions | clear |
| | piping sunk ≤ 3 mm into its cushion (allowOverlap with the depth) | verify |
| coffee-table | top 420.0; shelf top 168 | ±0.5 |
| bookshelf | 800 x 2020 x 280 ±1; shelves on pins; fixed shelf at 1010 | |
| bed (and variants) | mattress size exact (1600 x 2000, etc.) ±1; top 500 ±2 (crown +12) | |
| | mattress on the slats (contact), slats on the ledgers (contact), mattress 20 clear of the rails all round | |
| | the lying probe clear (2.5) | clear |
| wardrobe | 1000 x 2010 x 600; doors 0..110° clear | ±1; clear |
| | hanging space: a 900 x 1000 x 500 probe under the rail clear | clear |
| dresser, nightstand, tv-stand | sizes ±1; drawers 50%/100% clear; front gaps 3 ±0.2 | |

### 3.3 GPU review (pass marks of the look, never software rendering)

Per asset: the 6 orthographic views, front and rear 3/4 at 1.6 m eye height, a game view (third person at 3 m behind and
2 m up; a top-down management-sim view 12 m up at 60°), each pose open, LOD 0/1/2 side by side at their switch distances,
close-ups (4x) of: a front corner with its gaps and handle; a hinge open; a drawer on its slides; the worktop edge and sink
rim; a cushion corner with its piping; the mattress edge; a chair leg joint. Each "reads as real" list in section 1 is
answered yes/no from the renders by a fresh reviewer (review.md 4), with the reference links beside them; every "no" is a
fault to fix. Proportions are compared to the references by eye **and** by the numbers above; a photo overlay with a solved
camera is done for the sofa and the fridge if the user wants it (question 8).

## 4. LOD budgets (estimates to measure)

| Asset | diag (m) | LOD 1 at (mm/px) | LOD 2 at (mm/px) | LOD 0 | LOD 1 | LOD 2 | What reduces |
| --- | --- | --- | --- | --- | --- | --- | --- |
| kitchen-base | 1.21 | 6.0 (5.2) | 18.0 (15.5) | 3k | 900 | 300 | holes, hinges, pins, slides, drawer boxes at 1 (steel-galv declared); handle bar to 8 sides at 1, a box at 2; feet 6-sided |
| kitchen-corner | 1.59 | 6.0 | 18.0 | 3k | 900 | 300 | as base |
| kitchen-wall | 1.01 | 6.0 | 18.0 | 2.5k | 700 | 250 | shelves and pins at 1 (behind the door); glass variant keeps them |
| kitchen-tall | 2.32 | 7.0 (6.0) | 20.9 (18.0) | 4k | 1.2k | 400 | as base |
| kitchen-worktop | 2.47 | 7.4 (6.4) | 22.3 (19.2) | 4k | 1.5k | 500 | drainer ribs, tap lever at 1; bowl a 5 mm recess, tap a bent box at 2 |
| fridge | 2.06 | 6.2 (5.3) | 18.6 (16.0) | 6k | 2k | 500 | interior (shelves, bins, drawers) at 1 (glass declared); gasket a flat ring at 2; grille slats to a recess at 2 |
| stove | 1.24 | 6.0 | 18.0 | 6k | 2k | 600 | hob rings, oven shelves at 1; knobs 8 sides at 1, boxes at 2 |
| dining-table | 1.63 | 6.0 | 18.0 | 1.5k | 500 | 150 | brackets, buttons, glue lines at 1 |
| dining-chair | 1.11 | 6.0 | 18.0 | 1.2k | 450 | 150 | blocks at 1; slats merge at 2 |
| sofa | 2.35 | 7.1 (6.1) | 21.2 (18.3) | 25k | 8k | 2.5k | subdivision levels 2 → 1 → 0 (cage); piping as geometry at 1 (6 mm = 1 px), the crease stays |
| armchair | 1.53 | 6.0 | 18.0 | 10k | 3.5k | 1k | as sofa |
| coffee-table | 1.24 | 6.0 | 18.0 | 800 | 300 | — | two levels (under 1k) |
| bookshelf | 2.19 | 6.6 (5.7) | 19.7 (17.0) | 3k | 900 | 300 | holes and pins at 1 |
| bed | 2.88 | 8.6 (7.5) | 25.9 (22.4) | 12k | 4k | 1.2k | slats merge to one deck at 2 (hidden under the mattress); tape piping at 1 |
| wardrobe | 2.32 | 7.0 | 20.9 | 3k | 900 | 300 | interior (rail, shelf) kept at 1 for open doors; hinges at 1 |
| dresser | 1.22 | 6.0 | 18.0 | 3k | 900 | 300 | drawer boxes and slides at 1 |
| nightstand | 0.79 | 6.0 | 18.0 | 1.5k | 500 | 150 | as dresser |
| tv-stand | 1.63 | 6.0 | 18.0 | 2.5k | 800 | 250 | as dresser |
| test-home | — | — | — | (sum, LOD 0 only) | | | a check, not a catalog model (like castle) |

The ratios (≤ 0.5, ≤ 0.2) are the pass marks; the counts are estimates to replace with measured ones in "As built".

## 5. Build order (phase 2)

1. `interior/` helpers: `kitchen.mjs` constants, `hardware.mjs` (hinge, slide, pin, rail), `case.mjs`; one upholstery
   test cushion rendered on the GPU (question 5) before `upholstery.mjs` is finished.
2. kitchen-base (and its variants) → kitchen-wall → kitchen-tall → kitchen-corner → kitchen-worktop → stove → fridge.
3. dresser (nightstand, tv-stand) → bookshelf → wardrobe → dining-table → dining-chair → coffee-table.
4. sofa (armchair, loveseat) → bed (variants).
5. test-home; then GPU sheets, catalog rows (`catalog.mjs --set interior`), "As built".

## 6. Needs from the shared tools

All additive; no existing prop's output changes (to prove: every earlier prop's report unchanged after the edits).

| Tool | Addition | Why | Size |
| --- | --- | --- | --- |
| lib.mjs | five SLOTS entries in the `// home interior (set 8)` block (0.6) | materials that no slot has | 5 lines |
| catalog.mjs | an `interior` entry in SETS (rows of 0.1, catalog names and facets of section 7), the test home as a scene like the kit house | catalog export | additive lines |
| run.mjs | nothing | `origin: 'wall'`, `ground: false`, `poses`, `variants`, `slides`, `attach`, `place`, `verify` cover the set | — |
| castle/kit.mjs | nothing: `probe`, `finishProbes`, `restsOn` imported read-only | the test home's probes | — |
| modelling-parts | nothing now: the cup hinge, drawer slide and shelf pin are this set's helpers (`interior/hardware.mjs`) | a shared part needs a CLI rebuild while two other sets build in the same worktree; question 4 proposes moving them into `@threepipe/modelling-parts` in a follow-up PR | — |

Possible: the `subsurf` modifier through run.mjs's export. If the export does not evaluate modifiers, the upholstery
helper applies them (`modifier {apply: true}`) in the builder: no tool change. To verify on the first cushion.
This set touches only its own folders (`interior/`, the 15 asset folders, 3 variant folders, `test-home/`) and this spec.

## 7. Catalog names and facets

Facets from scripts/sample-assets/facets.mjs only: every row `category:furniture`, `setting:interior`, `era:modern`,
size from the bounds. Materials: kitchen pieces `material:wood` (board), `material:metal`; worktop adds `material:stone`
(a quartz look) **(chosen)**; fridge and stove `material:metal`, `material:glass`; table, chair, coffee table, bed
`material:wood` (+ `material:fabric` for the bed, upholstered chair, sofa, armchair; + `material:glass` for the glass
variants and the kitchen-wall glass door). Palettes: kitchen `palette:neutral`; wood furniture `palette:warm`; sofa by its
fabric colour (default `palette:cool` for the green-grey `fabric-a`). Catalog names in 0.1.

## 8. Sources

Read (text fetched; quotes in section 1):
- NKBA, Kitchen Planning Guidelines (based on the 2015 IRC): https://kb.nkba.org/uploads/2022/05/Kitchen-Planning-Guidelines.pdf
- CATAS (A. Giavon, 2018), "UNI EN 1116:2018 Coordinating sizes for kitchen furniture and kitchen appliances": https://catas.com/uploads/media/unien1116-eng.pdf
- DIN EN 1116:2018-03 table of contents (DIN): https://www.din.de/de/mitwirken/normenausschuesse/nhm/wdc-beuth:din21:275325871/toc-2830247/download
- Nobilia, Technische Produktbeschreibung (Dec 2025): https://www.nobilia.de/fileadmin/assets/downloads/nobilia-Technische-Produktbeschreibung.pdf
- Nobilia, Typenübersicht Kurztypenliste: https://www.nobilia.de/fileadmin/assets/downloads/nobilia_typenuebersicht_kurztypenliste_DE.pdf
- Latitude Cabinets, Base configurations 2018 (US frameless): https://bloqs.s3.amazonaws.com/567-5932/267349_Latitude_Base_Configurations_2018_sm.pdf
- Blum Inc, Process 32 manual (2004): https://woodweb.com/knowledge_base_images/ms/Process32_041204.pdf
- Blum 71B3750 hinge datasheet (via Würth): https://xcart.wurthlac.com/skin/common_files/files/specs/B71B375_Datasheet.pdf
- Blum, CLIP top BLUMOTION assembly ("the boring depth has changed to 13 mm"): https://blum.com/us/en/products/hingesystems/clip-top-blumotion/assembly
- Accuride 3832E technical sheet: https://res.cloudinary.com/amerhart/image/upload/Documents/Product/3832E%20Technical%20Sheet.pdf
- Greater London Authority / Design for London, London Housing Design Guide, interim edition (2010), 4.3, 4.5 and Appendix 2: https://www.london.gov.uk/media/8395/download
- ANSUR II public data (male and female CSV): https://www.openlab.psu.edu/ansur2/
- Bosch KGN36VWEAG spec sheet: https://media3.bosch-home.com/Documents/specsheet/en-GB/KGN36VWEAG.pdf
- Belling 60 cm cooker installation manual: https://www.belling.co.uk/sites/g/files/emiian401/files/2022-12/084050100%20-%20Installation%20manual%20EI%2060%20cm%20-%20v02.pdf
- Hotpoint HAE60 cooker manual: https://www.london.ac.uk/sites/default/files/hotpoint_cooker_hae60k_s.pdf
- Superstyle catalog (March 2024): https://cdn.shopify.com/s/files/1/0283/9871/4985/files/Superstyle_Catalog_March_2024.pdf
- Baer's, sofa construction guide (retailer): https://baers.com/buying-guide/sofa-construction
- Casper, mattress sizes: https://casper.com/mattress-size-comparison/
- IKEA Spain, mattress sizes: https://www.ikea.com/es/en/ideas/any-mattress-size-can-be-found-at-ikea-puba34e0110
- IKEA BILLY: https://www.ikea.com/us/en/p/billy-bookcase-white-00263850/ ; IKEA PAX: https://www.ikea.com/us/en/cat/pax-wardrobes-19086/
- SIST EN 1729-1:2016 preview (definitions only; no tables): https://cdn.standards.iteh.ai/samples/35302/348023559434440cbef696102c8e0ea6/SIST-EN-1729-1-2016.pdf
- Asset inventory revision 6, "Furniture and interior props": https://files.threepipe.org/p/asset-inventory/index.md
- Wikimedia Commons: File:Fridge_protruding.png (viewed); category pages Kitchen cabinets, Refrigerators, Kitchen sinks,
  Dining tables, Wardrobes, Bookcases, Chests of drawers, Armchairs, Nightstands, Mattresses (listings read); Sofas,
  Kitchen stoves, Dining chairs, Beds, Coffee tables (pages exist, listings not read).

Snippets only (search summaries, not opened): Rowe and Robin Bruce sofa sizes; US pillow sizes (20 x 26 in); German
mattress sizes from retailers; Blum's 3 to 6 mm boring distance (the datasheet read says 3 to 7).

## 9. Open questions for the user

1. **Scope.** (A) the 15 builders and 3 variant rows above, bathroom later as its own set **(recommended)**; (B) swap the
   bookcase, coffee table and TV stand for a toilet, basin and bathtub now; (C) make the armchair its own builder (wingback,
   recliner) instead of a sofa variant.
2. **Kitchen standard.** (A) EU metric (150 plinth, 720 carcass, 38 top = 908; 600 module) **(recommended: the 600 module
   you asked for)**; (B) US inch (34½ in box with a 4½ in integral toe kick, 24 in deep, 36 in counter, Latitude/Blum
   read); (C) both now through a `region` param (twice the checks).
3. **Worktop.** (A) a separate worktop over the run, with the sink in it, as built; each base also takes `top: true` for a
   standalone counter **(recommended)**; (B) every base carries its own 600 top (a joint at every module, not real);
   (C) the separate worktop only.
4. **Cabinet hardware parts.** (A) cup hinge, drawer slide and shelf pin as this set's helpers now, moved into
   `@threepipe/modelling-parts` (with the Blum and Accuride sources) in a follow-up PR **(recommended)**; (B) add them to
   modelling-parts now (a CLI rebuild while two other sets build); (C) boxes only, no hardware.
5. **Upholstery method.** (A) a subdivision cage with creased seams and crown, piping as sweeps; one cushion rendered on
   the GPU before the rest **(recommended)**; (B) computed ring meshes imported as OBJ (the sack's proven route); (C) bevelled
   boxes (fast; the "dough" look set 4 warned about).
6. **Bedding.** (A) mattress and pillows only, as asked **(recommended)**; (B) also a duvet as a crowned slab turned back
   at the top, lying flat (no drape over the sides); (C) a draped duvet (needs cloth simulation: not in the tools).
7. **Front style.** (A) flat slab fronts now, a shaker front (frame and 6 mm recessed panel) as a variant later
   **(recommended)**; (B) shaker as the default; (C) both now.
8. **Photo overlays.** (A) none in this pass: numbers from the sources plus a blind GPU review against the reference links
   **(recommended)**; (B) solved-camera overlays (IoU) for the sofa and the fridge, using the maker photos with known sizes;
   (C) for every asset.

## 10. What I could not verify

- **Neufert and Panero & Zelnik**: both are lending-only on archive.org; the text and search-inside were refused. No
  number here comes from them. Seat sizes come from ANSUR II (computed), LHDG plans and maker sheets instead.
- **EN 1116** itself: only the CATAS summary and DIN's table of contents. The overhang clause (4.3.2) and the appliance
  recess tables were not read. **EN 1729-1** tables are not in the free preview. **ISO 3055** not opened.
- Not found in any source read: mattress thickness and bed height, worktop overhang, plinth setback, cooker depth, sink
  and tap sizes, fridge door split, sofa cushion thicknesses and leg height, wardrobe rail height, dresser and TV stand
  sizes, hinge count per door height (Blum's chart not opened). All are **(chosen)** above.
- The sofa's construction rests on one maker catalog (Superstyle) and one retailer guide; seat and arm heights cross-check
  only against snippets (Rowe, Robin Bruce).
- Reference photos: the Commons API rate-limited this session (HTTP 429); only File:Fridge_protruding.png was viewed.
  Other files are named from category listings and are to be looked at in the GPU review; the maker pages (Superstyle,
  Bosch, IKEA) were read for sizes, their photos not viewed. The IKEA MALM page did not load.
- The `subsurf` modifier's behaviour through run.mjs's export and `measure` is unverified (section 6).
- The fixed-pivot door is an approximation of a cup hinge's linkage (0.4).

## 11. As built

Built 2026-12-31 in `demos/props-set` (run with `node demos/props-set/run.mjs <id> [--variant <key>]`). Every asset, every
level and every catalog variant shows **ALL PASS**; so does the test home in both its states. The GPU review is not done:
see 11.5.

### 11.1 Files

- Helpers in `interior/`: `kitchen.mjs` (0.3 constants), `hardware.mjs` (cup hinge, three-member slide, shelf pin, system
  hole, kitchen leg, handle and knob placement), `case.mjs` (carcass, shelves, doors, drawers, `swing`, `finishMoves`,
  `touchesNeighbour`), `base.mjs` (kitchen legs and plinth), `chest.mjs` (dresser, nightstand, TV stand), `wood.mjs`
  (`hexa`: a hexahedron from eight corners; `cornerLeg`), `upholstery.mjs` (cushion cage, seam curve, piping,
  `topLimitMax`), `cage.mjs` (a cage brought in as topology), `sofa.mjs` (sofa, loveseat, armchair).
- 15 asset folders, 3 variant folders (`armchair`, `nightstand`, `tv-stand`), `test-home/`.
- Slots added in lib.mjs's set 8 block: `melamine`, `wood-finish`, `worktop`, `stainless`, `glass-dark` (0.6). No other set
  had added a slot for these materials.

### 11.2 Triangles per level (measured) and results

| Asset (variant) | LOD 0 | LOD 1 | LOD 2 | Result |
| --- | --- | --- | --- | --- |
| kitchen-base (+ pose open; each variant too) | 4056 | 684 | 220 | ALL PASS |
| kitchen-base (shaker, phase 3) | 4072 | 700 | 220 | ALL PASS |
| kitchen-base (drawers) | 2536 | 988 | 268 | ALL PASS |
| kitchen-base (sink) | 1968 | 704 | 240 | ALL PASS |
| kitchen-corner (+ pose open) | 4552 | 924 | 292 | ALL PASS |
| kitchen-wall (+ pose open) | 3530 | 368 | 240 | ALL PASS |
| kitchen-wall (glass, + pose) | 3630 | 488 | 360 | ALL PASS |
| kitchen-tall (+ pose open) | 9486 | 824 | 232 | ALL PASS |
| kitchen-worktop | 2452 | 592 | 128 | ALL PASS |
| fridge (phase 3: photo-fixed split, 700 deep) | 1488 | 536 | 248 | ALL PASS |
| stove | 3552 | 772 | 472 | ALL PASS |
| dining-table (and six-seat) | 1860 | 620 | 220 | ALL PASS |
| dining-chair | 1764 | 756 | 324 | ALL PASS |
| dining-chair (upholstered) | 6108 | 1548 | 492 | ALL PASS |
| sofa | 27980 | 5100 | 1340 | ALL PASS |
| sofa (loveseat) | 18956 | 3468 | 940 | ALL PASS |
| armchair | 10316 | 2028 | 580 | ALL PASS |
| coffee-table (two levels) | 552 | 168 | — | ALL PASS |
| coffee-table (glass) | 504 | 216 | — | ALL PASS |
| bookshelf | 6596 | 164 | 164 | ALL PASS |
| bed (eu 1600) | 16584 | 3576 | 948 | ALL PASS |
| bed (single / double-140 / us-queen / us-king) | 18312 / 17416 / 16584 / 14920 | 3768 / 3736 / 3576 / 3256 | 996 / 988 / 948 / 868 | ALL PASS |
| wardrobe (+ pose doors open) | 3224 | 536 | 248 | ALL PASS |
| dresser (+ pose drawers open) | 1700 | 576 | 192 | ALL PASS |
| nightstand (+ pose) | 1340 | 400 | 156 | ALL PASS |
| tv-stand (+ pose) | 2068 | 820 | 260 | ALL PASS |
| test-home (LOD 0; + pose chairs pulled out) | 133778 | — | — | ALL PASS (188 rows), 9 min a state |

The counts differ from section 4's estimates: the system holes (a recess per hole) make the case goods heavier at LOD 0
(the bookcase has 240 holes), the subdivided cushions and their cords make the sofa and the bed heavier. The ratios hold
everywhere (largest LOD 1 / LOD 0: 0.43, the dining chair and the glass coffee table; largest LOD 2 / LOD 0: 0.18, the chair).

### 11.3 Deviations from the spec, and why

- **Subsurf (6).** run.mjs's export, `join`, `measure` and booleans all evaluate a live `subsurf` modifier (checked on
  the first cushion: 122 cage vertices, 3840 triangles in the GLB, joins and intersections of the evaluated mesh). The
  cushion helper applies it anyway (`modifier {apply: true}`), so every check sees one mesh. The cage comes in through
  `import` as a glTF carrying the modelling plugin's own `THREEPIPE_mesh_topology` extension (quads and edge order kept),
  then `crease` and `modifier` run as commands: no command builds a mesh from vertices and faces (shared-tool need).
- **Cup hinge (0.4).** The cup moves with the door; the arm and the plate stay on the side. A 63 mm arm turning about the
  door's front edge would sweep through the side panel; a fixed pivot cannot carry it. Open, the cup leaves the arm.
- **Slides.** Three members (outer, intermediate, inner). The intermediate member moves half the drawer's travel: alone,
  with the drawer shut in front of it, it would hit the drawer front, so it is checked with its drawer (`finishMoves`: the
  drawer at full travel, the intermediate at half, against the rest), plus a verify that each member still runs 100 mm or
  more on the next at full extension.
- **Poses.** Kitchen pieces have no `meta.poses`: run.mjs checks `origin: 'wall'` pieces for x centring in every pose, and an
  open door moves the bounds off centre (shared-tool need). Their swings are motion checks; `open: 1` builds the open look.
  The chests and the wardrobe pose open with the bottom panel as their origin part.
- **Kitchen.** Tall cabinet: the lower door is 1294.5 (not 1293) so the joint is 3 mm wide and centred on 1446. Sink base:
  rails 50 (front) and 90 (rear) to clear the bowl. Corner: the blind panel sits 15 mm behind the carcass front (the front
  shelf pins clear it) and runs to the filler line (631); the filler is on a 20 mm batten; the plinth returns to the return
  run's plinth line. Wall cabinet: the sides are notched where the continuous rail runs behind them. Worktop: the rim is a
  4 mm sheet with rounded edges, the bowl's vertical and bottom edges are rounded 18, the tap reaches 230 (spec 200) so its
  outlet is over the bowl's centre. Fridge (phase 3, 11.7): 660 deep with the doors and 700 with 40 mm bar handles (the maker's drawing); at 90°
  the door body stays within the side (0.0 mm) and the handle on its outer face stands 40 past it (the drawing: 640 wide). Cooker: 600 body and door plus a 40 mm handle,
  centred on that footprint.
- **Dining.** Table legs are straight at apron height and taper below (so the tenons meet flat faces). Chair: 473 deep overall
  (spec "to 500"), the seat overhangs the rails by 15; the side rails, stretchers and cross stretcher are hexahedra whose ends
  lie exactly on the tapered or slanted faces they meet. Upholstered: rails at 390, a 12 mm ply base and a 38 mm pad crowned
  10 (seat 449.2), the pad 3 mm inside the seat outline so its cord's outside is the outline.
- **Sofa.** The base is 155 high, not 230: 120 legs + 230 + 150 cushion + 18 crown is 518, not the 450 seat height; with
  155 the crown is at 449.7. The back frame's raked face starts at the deck 263 behind the centre, so the seat cushion is 530
  deep. Cushions are 540.7 wide (spec 547): neighbours are spaced by their 3 mm cords (cord to cord, cord to arm), so they
  never overlap. Seat cushions rest on their bottom cords, 3 mm over the deck. Back cushions have flat backs on the raked
  frame and a cord on the front seam only.
- **Piping.** Centred on a square seam edge, about a quarter of the cord is inside (measured 24%), not half; it is sunk at
  most its 3 mm radius, which is the spec's mark.
- **Bed.** Frame 1690 x 2125 (spec 1680 x 2080): 1600 + 2 x 20 clearance + 2 x 25 rails; the head posts stand 35 behind
  the head rail, so the mattress clears them, and the foot legs are under the rails (the gap under the rails is 180). The
  mattress rests on its bottom cord; its top seam is at 500 (crown at 512). Pillows have flat bottoms and the loft on top
  (40 at the seams, 120 at the middle), laid at the mattress's highest limit point (`topLimitMax`). A 1400 bed has two
  700 pillows; one pillow under 1400.
- **Wardrobe.** The rail's centre is at 1690 (60 under the 1750 shelf).
- **Chests.** The spec's depths are the top's depths, fronts included; envelopes include the handles.
- **Test home.** Walls on the kit's 2 m grid: back and front walls run past, side walls between: open plan 7.7 x 4.0,
  bedroom 3.7 x 4.0 inside (spec 7.8 x 3.8 and 3.8 x 3.8). Origin: the dining table's centre (the wall panels' parts are
  not symmetric in z). The table is turned (long axis across the room) so the 1067 aisle and the 914 walkways fit in a 4 m
  deep room. A3 is a drawer base and the tall cabinet is hinged right: a door there hits the cooker's or the fridge's handle at
  110°. The living corner is the sofa against the partition, the coffee table 450 in front, the TV stand facing it (its
  drawers clear the table, its back clears the tall cabinet's door), the armchair in the back corner, the bookcase on the
  front wall. NKBA 8a is measured from the table edge with the chairs left out. Walkway probes run with the chairs tucked; the
  pose pulls them out 300 and seats a figure on each. Sections of turned pieces are left to their own runs (11.6).

### 11.4 Planted faults (test home variants `fault-*`)

Each was run (`run.mjs test-home --variant fault-<x>`) and fails where it should:
- `fault-fridge` (fridge 30 mm toward the tall cabinet: 10 into it): no unexpected overlaps, 6 found: FAIL.
- `fault-wall` (W1 50 mm lower): W1 538 over the worktop, 1396.00 against 1446.00: FAIL.
- `fault-chair` (a chair 300 into the aisle): kitchen work aisle, 5,070,000 mm³ in it: FAIL (and it meets the table).
- `fault-wardrobe` (300 nearer the bed): wardrobe/door-l at -110°, 214,594 mm³: FAIL; dressing space: FAIL.
(Rerun on the phase 3 kernel and layout: all four still fail, with the numbers above.)

### 11.5 Not done

- **GPU review and photo comparisons.** The GPU host (`palash-mac2-utm-mac-1-s`) renders in software only (WebGL
  renderer SwiftShader: it rebooted on Dec 26 and nobody has logged in to its desktop since). The rule is never software
  rendering, so no sheets were made and the "reads as real" lists of section 1 are not answered yet; the coordinator
  deferred them. The views and commands are ready: `RENDER.md`, `s-all.json`, `iviews.py` and `render.sh` in the scratch
  folder `interior/r/`.
  One test cushion was rendered at the start of the session (a 4-view sheet): firm box cushions with crisp piped seams;
  its vertical corners were tight, so the sofa's and the bed's cushions use a 50 mm plan support line (60 for pillows).
- Catalog entries, the test home as a scene, hardware into `@threepipe/modelling-parts` (question 4): later steps.
- Not built (phase 2): the shaker front and photo overlays (both done in phase 3, 11.7); fridge and cooker open looks.

### 11.6 Shared-tool needs found

- run.mjs: in a pose, skip (or move to the at-rest levels) the `origin: 'wall'` centring row, so a kitchen door can pose open.
- lib.mjs `place`: a section on a turned piece is measured on object-space vertices along the turned axis (wrong axis).
- catalog.mjs: the slides' intermediate members are moving parts without a motion entry (axis +z, half the drawer's travel).
- A `mesh` command (vertices and faces in, with creases) would replace the topology-glTF import of `cage.mjs`.
- run.mjs prints only 8 unexpected overlaps (a scratch script lists all).

### 11.7 Phase 3 (2027-01-01): the fixed kernel, open poses, the GPU review, the photo comparison

- **Rebuild** on `claude/kernel-fixes` (ec3c4ce9, manifold 4.0.0, the polyfill tessellator): every asset, level, variant
  and pose ALL PASS again. Triangles unchanged except kitchen-wall (3530, was 3532) and its glass variant (3630, was
  3632). No workaround of mine was for the two fixed bugs, so none was removed.
- **Open poses** (run.mjs no longer checks centring in a pose): kitchen-base (and drawers, sink), kitchen-corner,
  kitchen-wall (and glass) and kitchen-tall pose open (doors at 90°, drawers at full extension). `finishPose` drops the
  shut-state rows about the moving parts (their sizes, faces, gaps, sections, openings), the envelope and the tile;
  contacts of the fixed parts, overlaps, real intersections and closed parts stay. All pass.
- **Photo comparison** (the approved answer to question 8 was "none in this pass"; done now because phase 3 asks for it,
  where a usable photo exists). Tools: `interior/photo/tools/cmp.py` (OpenCV solvePnP with the focal length and the
  principal point searched, then refined; the model's outline projected from its GLB; IoU; feature lines against the
  photo's Canny edges) and `gpu_overlay.py` (a GPU render made with the solved camera, cropped to the photo, blended).
  - Fridge, against the maker's product photo (Bosch KGN36VWEAG sheet, sizes only): 6 box corners, reprojection 2.2 px,
    f 2202 px, roll 0.3°, 3.3 mm a pixel. The first score found the door split 90 mm off: the model had a 70 mm toe grille
    under an 800 freezer door (spec chosen); the photo has none and the split at 776. Fixed: freezer door from the feet
    (22, measured) to 776. Now **IoU 0.987**; the split line 3.3 mm from the photo's edge (mean, 6.3 max), the front's left
    edge 3.7 mm. The maker's dimension drawing (table: 590 cabinet, 660 with the door, 700 with an outer handle, 640 wide
    at 90°) set the depth (doors 62 on 8 mm gaskets, bar handles 40 proud: 700) and the handles' length and place (200
    centres beside the split).
  - **Held back as the test:** the same drawing's side elevation (9.7 mm a pixel, scaled by its 1860 dimension): split at
    789 ±10; the model's 776 (set from the photo) is 13 mm off, under 1.5 px of the drawing.
  - Sofa: the upholstery catalog's track-arm photos (models 972 and 1048) give only length, depth and height (no arm or
    seat height), too few known points to solve a camera; the models with arm and seat heights (788, 9347) have rolled or
    sloped arms. Not scored; compared by eye only (below).
  - Every other asset: the Commons photos named in section 1 could not be fetched (HTTP 429 all session) and no maker
    photo is in hand. Not scored.
- **The test home** moved for the fridge's true depth: the table 20 further from the kitchen (its near end 1067 from
  the fridge's handles) and the fridge 20 from the tall cabinet on its hinge side (the maker's installation sheet: min.
  20 there for its 125° swing). Planted faults: see 11.4 (rerun on this kernel).
- **GPU review** (ANGLE Metal; sheets `interior/gpu1/sheets/*.png`, 131 shots). Views: the 1.8 m figure stands behind
  and to the right of each footprint, 0.5 m out, clear of the 3/4, front and back cameras; every open pose is shown.
  Reads as real, per section 1 (yes unless said):
  - kitchen-base: 3 mm shut lines, the plinth 50 back in shadow, the 128 bar 35 off, the eased front edge; open, the
    melamine box, the shelf on its pins, the cups in the door. The hole rows are too small to read at the sheet's scale.
  - kitchen-corner: the filler strip beside a normal door; standing alone the blind panel reads as a door without a handle
    (in a run it is behind the return run).
  - kitchen-wall: the underside edge; glass: the shelves through a framed pane. kitchen-tall: the joint on the 1446 line.
  - kitchen-worktop: the 38 edge and overhang, the rim 4 proud with its drainer ribs, a deep bowl, a gooseneck of true size.
  - fridge: two doors with a dark shut line, rounded door edges, gaskets, hinge cover; matches the photo (above) but for
    the bar handles (the photo's are recessed).
  - stove: the dark hob flush in its frame (the etched zones barely read), knobs with grips, the window onto a shelf.
  - dining-table: a thin top over a recessed apron, the legs tapering inside; dining-chair: thin legs, the bend of the
    back legs, the eased seat; upholstered: a crowned, piped pad on a ply base.
  - sofa, loveseat, armchair: the gap under the base, crowned cushions with piped seams and V-grooves, the back cushions
    leaning, the arms lower than the back. The cushions' boxing shows faint facet bands (3 cage spans), a look to improve.
    Against the catalog's track-arm sofa photos by eye: the same parts and proportions; the photos have two seat cushions.
  - bed: the mattress proud of the rails with its cords, pillows thick in the middle, the gap under the bed, the headboard.
  - bookcase, wardrobe, chests: thin 18 mm edges, shelves in shadow, even 3 mm gaps, the tops' overhang, open drawers on
    slides, the wardrobe's rail and shelf.
  - Three close-up cameras miss their detail (the base's open hinge, the wardrobe's rail, the bookcase's pins): the open
    views show those parts.
- **Shaker front** (question 7): `shakerPanel` in case.mjs, a variant `shaker` of kitchen-base (the door's middle recessed
  6 mm inside a 70 mm frame; a measured check: the recess clear, its floor solid). 4072 / 700 / 220, ALL PASS; reads as a
  shaker door on the GPU (`interior/gpu3`).
- Test home (phase 3 kernel, fridge 700 deep): ALL PASS in both states.
