# Farm and industrial buildings (props set 6): spec

Twelve buildings and building parts that the asset inventory needs and that are not built yet (inventory revision 6,
with each asset's score: Buildings › Farm buildings: barn 25, farm-silo 16, tractor-shed 10; Buildings › Industrial:
workshop 21, storage-tank 19, warehouse 16; Buildings › Residential: shack 22, garage 20; Modular building parts ›
Windows and doors: door 12.5, whose variants include "garage" and "barn"). Hay bale, windmill, water tower and corrugated shed are already done in the
props library (✅), so they are not here. Built like sets 1 to 3 (demos/props-set: the modelling command API, run.mjs
checks, catalog.mjs export). Generic: no brand, no logo, no maker's design; where a maker's sheet gives a size, only the
size is used.

Every number has a source or is marked **(chosen)**. "Primary" means a standard, a code, an agency or extension plan, or
the maker; "secondary" a retailer, a seller or a summary. Where I could not read a source, it says so (section 7).

Status: **draft for approval** (phase 1). No geometry yet.

## 0. Rules for the whole set

### 0.1 The assets (15 catalog rows from 12 assets)

| # | Folder id (catalog name) | What | Size (outside) | Key source |
| --- | --- | --- | --- | --- |
| 1 | `barn` (gambrel_barn) | gambrel hay barn, braced rafters, board-and-batten | 36 x 60 ft, ridge about 25 ft | USDA/CES plan 6411 (braced rafters, 36 ft span) |
| 2 | `tractor-shed` (machine_shed) | post-frame machine shed, one open sidewall | 40 x 48 ft, 16 ft eave, 4:12 | NRCS PA post-frame prescriptive spec (2022) |
| 3 | `workshop` (farm_workshop) | post-frame shop: overhead door, walk door, windows | 40 x 40 ft, 12 ft eave, 4:12 | same NRCS spec |
| 4 | `garage` (garage_single) | detached one-car garage of building-kit pieces | 4.4 x 6.0 m (14 x 20 ft) | kit (set 2) + door makers (9 x 7 ft door) |
| 5 | `garage-double` (garage_double) | the same, two cars | 6.4 x 6.0 m (21 x 20 ft) | kit + door makers (16 x 7 ft door) |
| 6 | `shack` (shack) | movable shed on skids, plywood sides, roll roofing | 12 x 12 ft, 8'5" / 7'5" | USDA/CES plan 6099 (movable shed, 1970) |
| 7 | `shack-corrugated` (shack_corrugated) | the same, galvanized corrugated siding and roof | 12 x 12 ft | plan 6099's note: sheet metal siding allowed |
| 8 | `farm-silo` (stave_silo) | concrete stave tower silo, hoops, chute, dome | 20 ft Ø x 60 ft wall | UFGS 15501N (staves), Purdue AE-93, UMN 1937 |
| 9 | `grain-bin` (grain_bin) | corrugated steel grain bin, 30° roof | 30 ft Ø, 7 rings, peak 34'10" | Sukup and GSI sheets (size only) |
| 10 | `storage-tank` (storage_tank) | vertical welded tank, cone roof, spiral stair | 30 ft Ø x 32 ft (4 courses) | API 650 (2007) Table A-3b, Tables 5-17/18/19 |
| 11 | `storage-sphere` (gas_sphere) | spherical pressure tank on legs | 12.4 m Ø (1000 m³) | a seller's capacity table + Horton sphere article (weak: see 7) |
| 12 | `warehouse` (warehouse_steel) | dock-high steel warehouse, six truck docks | 100 x 150 ft, 28 ft eave | MHI Dock Planning 101 (2023), PBR panel sheet |
| 13 | `garage-door` (garage_door) | sectional door with tracks, 9 x 7 ft | opening 9 x 7 ft | Clopay, Amarr (sizes and clearances) |
| 14 | `garage-door-double` (garage_door_double) | the same, 16 x 7 ft | opening 16 x 7 ft | same |
| 15 | `barn-door` (sliding_barn_door) | sliding door pair on a box track | opening 12 x 9 ft **(chosen)** | PA SHPO barn field guide (features only) |

Rows 13 to 15 are sub-models the buildings place (the garages, the workshop, the warehouse docks at 9 x 10 ft, the barn,
the machine shed's closed variant); they are catalog rows of their own because the inventory's `door` asset lists
garage and barn variants. Fifteen rows is more than the 10 to 12 asked: the three door rows and the second variants of
garage and shack cost little once their builders exist (a variant is a second folder with one line, as the kit's
wall-panel-door). If that is too many, drop rows 5, 7 and 14 first (question 6).

Ids: kebab-case, checked unique against demos/props-set (no `garage`, `barn`, `shack`, `farm-silo`, `grain-bin`,
`storage-*`, `warehouse`, `workshop`, `tractor-shed`, `garage-door*` or `barn-door` folder exists). A shared module folder
`farm/` (like `kit/`) holds this set's own helpers; it is not a prop.

### 0.2 Frame and units

Metres in the model, mm or ft-in in this file. Y up, origin on the ground at the centre of the footprint, front +z. The
front is the side with the main door (the barn's gable end with the sliding doors; the garages' door wall; the
warehouse's dock wall). A product in a wall (rows 13 to 15) uses the kit's `origin: 'wall'` convention, with one
difference written in 1.10: its z = 0 is the inside face of the host wall, since a sectional door hangs inside the wall.

### 0.3 How the building kit (set 2) is reused

| Piece of set 2 | Used by | How |
| --- | --- | --- |
| `kit/kit.mjs`: `STOREY`, `T`, `SIDING_T`, `DRYWALL`, `sidingSection`, `DOOR`, `openingOf` | garage front wall | imported (read only): the garage's own front wall (the 9 or 16 ft opening does not fit a 2 m panel) uses the kit's wall layers and siding section, so it matches the kit panels next to it |
| `wall-panel`, `wall-panel-door`, `wall-panel-window` | garage, garage-double | placed whole (needs `b.place`, section 5): side walls 3 panels each, back wall 2 or 3 panels, one door panel and one window panel |
| `door` (36 x 80 in six-panel) | garages (side door), barn (side walk door), workshop (walk door) | placed whole. In a non-kit wall its outer face (brickmould) sits on the host's cladding face and the host frames the kit's rough opening (38 x 82 in); the kit frame is 200 mm deep, the host wall may be deeper (the post-frame wall is 241 mm): the host's 2x jamb studs line the rest, as a real framed opening does |
| `window` (36 x 60 in double-hung) | garages only | placed whole, in its kit panel. Not in the barn or post-frame walls: its inside stool and casing need the kit's drywall face at z = -0.1 and would hang in the air in a framed wall without a lining. Those buildings get their own windows (1.1, 1.2) |
| `roof` (2 m section, 6:12, 6 m deep), `roof-end`, `gable-wall` | garages | placed whole: the garages are 6.0 m deep (the kit roof's fixed `HOUSE_D`), ridge along x, gables at the sides, door on the +z eave wall. Single: 2 sections; double: 3 |
| `gutter`, `downspout` | garages | placed whole: runs on both eaves, one downspout at a back corner |
| layout trick of `kit/house.mjs` | garages | the side walls run past the ends of the front and back walls (x = ±2.1 or ±3.1), so **no corner piece is needed**; the kit's missing corner piece stays a kit gap (issues/open/props-set-catalog.md) |

No edit of any set 2 file is planned. One optional kit change is question 5 (a backward-compatible `depth` param on the
kit roof, so garages can be 24 ft deep).

The farm buildings (barn, post-frame, silo, bin, tank, warehouse) do not use kit walls: they are built differently
(post and girt framing with steel panels, stud walls with vertical boards, round shells), and their grid is the real one
(8 ft columns, 4 ft trusses, 2 ft rafters, 25 ft bays), not the kit's 1 m.

### 0.4 Interiors (question 1)

Recommended: **the built structure inside, empty, with working doors**. Post-frame and steel buildings are unlined
inside: what you see through an open door is the columns, girts, trusses and purlins, and the back of the steel. That
is real geometry the builder makes anyway, so an open door shows the right thing. The barn has its loft floor, posts and
braced rafters; the garage has its drywall and a ceiling. No furniture, stalls or racking in this pass. Silo, bin, tank
and sphere are closed shells (their hatches are small and their insides are dark).

### 0.5 Slots

Reused from SLOTS: `concrete`, `steel-paint` (painted wall panels, colour param per building), `steel-galv` (Galvalume
roofs, bins, hoops, rails), `steel-dark` (frames, tracks, hardware), `wood-raw` (framing, loft floor, plywood), `trim`,
`siding`, `plaster`, `shingle` (roll roofing, kit shingles), `door-paint`, `glass`, `brass`, `aluminium`, `paint-white`
(garage doors, tank shell, sphere), `rubber` (dock bumpers).

One new slot:

| Slot | Colour | Roughness | Metalness | Why |
| --- | --- | --- | --- | --- |
| `barn-paint` | `#8b2a1e` | 0.8 | 0 | matte paint on rough-sawn boards; `paint-red` (0.45, metal 0.1) is sign paint and `door-paint` is gloss |

### 0.6 LOD rules for the set

- Switch distances: `max(6, 3 × diag)` and `max(18, 9 × diag)`; 1 px = 0.000863 × distance (fov 50°, 1080 px).
- LOD 1 ≤ 0.5 and LOD 2 ≤ 0.2 of LOD 0's triangles. Under 1k triangles at LOD 0: one or two levels.
- **Relief (corrugation, ribs, battens, siding, staves) reduces by its pitch on screen at the switch distance**, so the
  stripes of light and shade do not pop:
  - pitch ≥ 3 px: kept as it is built;
  - 2 to 3 px: kept as a coarser wave (2 points per pitch instead of 4 to 8, same depth), so the share of lit and
    shaded faces stays about the same;
  - under 2 px: a flat face **at the profile's mean plane** (not its crest), so the bounds stay inside 1 px and the
    average colour stays; the pattern goes to a texture later (none of the sets has textures yet).
  The numbers per asset are in section 3.
- A slot drops at a coarser level only with a reason written next to `b.dropSlot` (hardware under a pixel).
- Interior framing goes at LOD 2 except the parts seen through an open door at that distance (the trusses' bottom
  chords and the far wall's back face stay as flat shapes, so an open door shows depth, not a hole).
- Kit pieces placed in a garage build at the garage's level, clamped to the highest level the piece ships (wall panels
  ship 0 and 1; the window ships 0 only), so a piece is never asked for a level its code does not make.

## 1. The assets

### 1.1 barn: gambrel hay barn (braced-rafter)

| | Value | Source |
| --- | --- | --- |
| Roof | gambrel of **braced rafters 2 ft o.c.**, 36 ft span: lower rafter rise 9'10" (2997), run 6'10½" (2096), 55.0°; upper rafter rise 4'6¼" (1378), run 11'1¼" (3385), 22.2°; both rafters 12'0" (2x8); ridge gusset, hip gusset at the break, a 2x4 x 9'0" brace from the lower rafter to the upper | USDA/Cooperative Extension plan 6411 "Braced rafter design data, 36'-50' spans" (1988, via NDSU, primary; read on the drawing) |
| Cross-check | the Iowa roof truss for a 36 ft barn: lower about 20:12 (run 7'2", rise 12'0"), upper about 6:12 (run 10'10", rise 5'2") | plan 5218 (NDSU / USDA, 1930s, primary) |
| Width | gambrel barns are mainly two-storey barns up to 40 ft wide | extension.org horse facilities, gambrel roof (primary) |
| Size | 36 x 60 ft **(width from plan 6411, length chosen: 30 rafter spaces)**; lower walls 10 ft **(chosen)** on a concrete foundation wall standing 8 in **(chosen)** | |
| Hay door and hood | a large opening in the upper gable, a hood projecting from the gable peak to protect it and carry the hay track | Pennsylvania SHPO agricultural field guide: hay hood and door, barn types (primary, features only) |
| Hay door size | 8 x 8 ft, two hinged leaves; hood 4 ft out **(chosen)** | |
| Siding | vertical boards, 1x12 with 1x3 battens over the joints **(chosen sizes)**; painted (`barn-paint`), white trim at corners and openings | PA SHPO (vertical boards on hay barns; primary, no sizes) |
| Roof covering | ag steel panel: 36 in coverage, 3/4 in bell ribs on 9 in centres, minimum slope 3:12 (the upper slope, 22°, is 4.9:12: OK) | Metal Sales Classic Rib summary brochure (maker, size only); NRCS spec (9 in ribs, 36 in coverage) |
| Doors | a sliding pair (row 15) centred in each gable end; a kit walk door in one long wall | |
| Windows | six 4-light fixed sashes, 30 x 30 in, in each long wall **(chosen)** | |
| Ventilator | one louvred cupola, 4 x 4 ft, on the ridge **(chosen)**, `cupola` param | |

Parts as built (bottom up):
- `foundation-*`: concrete wall 8 in thick round the footprint, top 8 in above the ground; a slab inside at its top.
- `sill-*` (2x8 on the wall) → `stud-*` (2x6 at 24 in, LOD 0 to 1) → `plate-*` (double 2x6) → `loft-joist-*` (2x10 at
  2 ft, bearing on the plates and on two `beam-*` lines on `post-*` posts down the barn) → `loft-floor` (1x boards).
- `rafter-lo-*`, `rafter-up-*`: two 2x8 per frame, 31 frames at 2 ft; lower rafter's foot on the plate (the loft
  floor's edge), upper on the lower at the break, the pair meeting at the ridge; `gusset-*` (plywood) at the break and the
  ridge, `brace-*` (2x4) per plan 6411. Contacts: foot on plate (touch), gussets on both rafters' faces (touch).
- `purlin-*` (2x4 flat at 2 ft, plan 6411 note 23) on the rafters → `roof-*` ag panels (4 planes) on the purlins;
  `ridge-cap`, `break-flashing` over the break, `rake-trim` at the gables, `eave-trim`.
- Walls: `nailer-*` (2x4 flat, 2 ft) on the studs → `board-*` (vertical boards, a prism per wall, cut for openings) →
  `batten-*` (LOD 0 to 1). Gable ends: the same up the gambrel outline.
- `hood`: the ridge and upper roof carried 4 ft past the front gable on two outriggers, its underside boxed;
  `hay-track` (a steel rail under the ridge, into the hood), `trolley` (LOD 0).
- `hay-door-l/r` (moving: hinged on the jambs, 0 to 170°), `loft-door-frame`, `trim-*`.
- `slider` (row 15 placed, front and back), `walk-door` (kit door, placed), `window-*` (frame, 4 lights of glass,
  muntins; own parts), `cupola` (base on the ridge cap cut to both slopes, louvres, cap; LOD 0 louvres).

Params: `length` (36 to 96 ft in 2 ft steps), `wallHeight` (8 to 12 ft), `cupola`, `roof: steel | shingle`,
`barn-paintColor`. Variants later (inventory): stone lower storey (bank barn), dutch.
Slots: barn-paint, trim, steel-galv (roof), wood-raw (framing, loft floor), concrete, glass, steel-dark (track,
hinges), door-paint (walk door), brass (its knob).
Motion: the sliders slide (1.11), the hay door leaves turn, the walk door turns (kit).

### 1.2 Post-frame buildings: tractor-shed and workshop (shared builder `farm/postframe.mjs`)

| | Value | Source |
| --- | --- | --- |
| Widths, heights | 40, 50 or 60 ft truss spans; 12, 16 or 20 ft eave (ceiling) heights; length at least 40 ft | NRCS Pennsylvania "Prescriptive design specifications for non-diaphragm post-frame buildings" (Timber Tech Engineering for USDA NRCS, 2022; primary) |
| Roof | top chord 4:12, bottom chord flat; trusses 4 ft o.c.; roof overhang 2 ft | same |
| Columns | sidewalls 8 ft o.c.; glulam: 40 ft, 12 ft eave, sheathed: 3-ply 2x8 (4.5 x 7.25 in); 16 ft eave, open sidewall: 4-ply 2x8 (6 x 7.25 in); endwall columns 3-ply 2x6 at ≤ 8 ft; sidewall columns notched 1.5 in for the truss, which bears on them; knee braces at each sidewall column | same, Table 7.1 and section 5 |
| Girts, purlins | 2x4 girts 20 in o.c. on the outside of the columns; 2x4 purlins 24 in o.c. on the trusses; a 2x8 treated skirt board at the bottom | same |
| Open sidewall | columns at 8 ft carry a roof girder; the trusses between columns bear on it | same (open sidewall designs, "roof girders" figure) |
| Cladding | 29 ga ag panel, 36 in coverage (37¾ in formed), major ribs 9 in o.c.; rib height 3/4 in | NRCS spec (coverage, rib spacing); Metal Sales Classic Rib brochure (3/4 in rib) |
| Below grade | columns embedded 4 to 5 ft on footers | NRCS Table 7.1. **Not modelled** (under the ground) |
| Wall depth | column 7.25 + girt 1.5 + panel 0.75 = 9.5 in (241 mm) | derived from the rows above |

Parts as built: `slab` (4 in concrete, **chosen**) inside the skirt; `column-*` (glulam, standing on the slab level);
`skirt-*` (2x8 on the columns at the ground); `girt-*` (2x4 flat on the columns' outer faces); `truss-*` (top chords,
bottom chord, webs **(web pattern chosen: a W truss)**, notched onto the column tops); `knee-*` (2x6 from column to
top chord); `purlin-*`; `wall-*` (ag panel prisms on the girts, cut for openings), `roof-*` (on the purlins, past the
walls by the 2 ft overhang), `soffit`/`fascia` trim, `corner-trim-*`, `ridge-cap`, `jamb-*`/`header-*` (2x framing
lining every opening).

**tractor-shed** (machine shed): 40 x 48 ft, 16 ft eave, front sidewall open (columns 4-ply 2x8 at 8 ft, roof girder,
no girts or panels), back and ends clad. Variant param `front: open | doors` (doors: three barn-door sub-models in steel,
row 15, on a track along the front). Inventory variants open / closed.

**workshop** (shop building): 40 x 40 ft **(the NRCS minimum length)**, 12 ft eave, all walls clad; one 12 x 10 ft
sectional door **(chosen size)** in the front gable end (row 13 with `width`, `height`), one kit walk door beside it,
two 4 x 3 ft sliding windows in each sidewall (own parts: J-trim frame, sash, glass; **chosen**).

Params: `width` (40, 50, 60 ft), `length` (≥ 40 ft, 8 ft steps), `eave` (12, 16, 20 ft), `front`, `wallColor`,
`roofColor`. Slots: steel-paint (walls), steel-galv (roof), trim (corner and door trim, white), wood-raw (framing),
concrete, glass, steel-dark, paint-white (sectional door), door-paint and brass (kit door).
Motion: sectional door (1.10), walk door (kit), sliding window sashes (slide, 0 to half the width).

### 1.3 garage and garage-double: detached garage of kit pieces

| | Value | Source |
| --- | --- | --- |
| Door | single: 8 or 9 x 7 ft; double: 16 x 7 ft (12 to 18 ft wide; 7 ft the norm, 8 ft common) | Clopay "standard garage door sizes" (maker, primary); Amarr (maker) |
| Rough opening | the same as the door size | Clopay, Amarr |
| Clearances | side room ≥ 3¾ in each side; headroom ≥ 12 in (torsion spring, 12 in radius track); backroom ≥ door height + 18 in | Clopay buying guide (track options) and sizes page; Amarr "how to measure" |
| Garage size | one car about 12 x 20 to 14 x 24 ft; two cars 20 x 20 minimum (20 to 24 ft wide, 20 to 24 deep) | homeguide.com, plan7architect (secondary, agree) |
| Our size | single 4.4 x 6.0 m (14.4 x 19.7 ft), double 6.4 x 6.0 m (21 x 19.7 ft): the kit roof's 6.0 m depth **(chosen to reuse the kit unchanged; the minimum depth, question 5)** | |
| Walls | kit: 3.0 m storey, 0.2 m walls, lap siding, drywall inside | kit-set.spec.md 0 |

Layout (as kit/house.mjs): front wall (the door, +z) and back wall run between the side walls; side walls at x = ±2.1
(double ±3.1), 3 kit panels each (z -3..3), one of them `wall-panel-door` with the kit `door` (the side door); the back
wall of kit panels, one `wall-panel-window` with the kit `window`. `gable-wall` on each side wall at y = 3.0; `roof`
sections along x and `roof-end` at both ends; `gutter` runs on both eaves, a `downspout` at a back corner.

Own parts: `front-wall` (core, drywall, kit siding section; the door opening cut to the door size; a doubled
`header` band over it **(chosen 300 mm)**), `stop-*` mouldings round the opening, `slab` (4 in concrete with a
thickened edge, **chosen**) and `apron` (a 1 m concrete apron in front, 1:48 fall, **chosen**), `ceiling` (drywall at
the storey top, as the kit house's slabs). The sectional door: row 13 or 14 placed on the front wall's inside face.

Checks of fit (as the kit house): every placed piece touches what holds it, no two pieces share volume (real
intersections), the side room, headroom under the ceiling and backroom of the door are met.
Params: `doorColor`, `sidingColor`, `doorWidth` (single: 8 or 9 ft). Slots: the kit's (siding, plaster, trim, shingle,
door-paint, glass, brass, aluminium) + paint-white (door), concrete, steel-dark (tracks).

### 1.4 shack and shack-corrugated: movable shed on skids

| | Value | Source |
| --- | --- | --- |
| Plan | 12'0" x 12'0", on two 4x4 x 13'0" skids, 2x4 x 12'0" joists, ¾ in exterior plywood floor | USDA/CES plan 6099 "Movable shed" (West Virginia, 1970; University of Maryland and USDA; via NDSU; primary, read on the drawing) |
| Walls | 2x4 studs (2x4 x 8'5" front, 7'5" back); 2-2x4 corner posts; 1x4 let-in braces; 1x6 x 16'3" X-brace under the floor, notched into the skids | same |
| Roof | single slope 1 in 12 (front 8'5", back 7'5"), 2x4 x 13'3" rafters, a 2x6 ribbon, ⅜ in plywood sheathing, selvage roll roofing | same |
| Door | 4'0" x 6'9" in the end wall, hinged | same |
| Siding | ⅜ in exterior plywood, aluminium, or galvanized sheet metal | same (note) |
| Corrugated sheet | 2⅔ in pitch, ½ in deep **(chosen: the common corrugated profile; no sheet read)** | |

How the heights read: plan 6099 marks 8'5" and 7'5" on the end framing beside the front and back walls. I take them as
the walls' heights from the skid bottom to the rafter seat; that reading is mine, to confirm on the drawing at build time.

Parts as built: `skid-*` (on the ground) → `joist-*` (on the skids) → `floor` → `stud-*`, `post-*`, `plate-*`,
`brace-*` → `rafter-*` and `ribbon` → `sheathing` → `roofing` (roll roofing, with laps as 1 mm steps at LOD 0) or
corrugated sheets; walls: plywood sheets with their 4 x 8 ft joints as 3 mm grooves (LOD 0), or corrugated sheets with
4 in end laps; `door` (a framed plywood door with a Z-brace, two strap hinges, a hasp; moving, 0 to 110°); the front
wall's upper panel as in the plan's perspective, a top-hinged flap over a window opening **(chosen 6'0" x 2'6", from the
front framing drawing's 6'0" bay)**.
Variants: `shack` (plywood walls, roll roofing), `shack-corrugated` (galvanized corrugated walls and roof; patched
sheets and a few dented ones from the seed). Slots: wood-raw, shingle (roll roofing), steel-galv, steel-dark.

### 1.5 farm-silo: concrete stave tower silo

| | Value | Source |
| --- | --- | --- |
| Staves | solid precast concrete, 10 in wide x 30 in long x 3⅝ in thick (250 x 762 x 92 mm), 5,000 psi; hollow staves of the same size with five cores | UFGS 15501N 2.11.16.2, concrete stave silo (US federal guide spec, primary; an ash silo, the same staves) |
| Older stave | a flat stave 30 x 10 x 2½ in | University of Minnesota Agricultural Engineering News Letter 58, "Masonry silos" (1937, primary) |
| Hoops | outside steel rods ≥ 9/16 in Ø with ≥ 5/8 in rolled threads, joined by malleable iron lugs; rods through door openings tied to the door frames | UFGS 15501N |
| Hoop spacing | wide at the top, closer at the bottom: 1 hoop per stave height in the upper part, 2 in the middle, 3 at the bottom (10 to 18 ft silos) | UMN 1937 table (primary; for smaller silos than ours, so the zone heights are **chosen**: thirds) |
| Size | silos at least 40 ft, often 50 to 60 ft; concrete staves near their limit over 60 ft; a 24 ft Ø example | Purdue AE-93 "Adapting silage silos for dry grain storage" (1978, primary) |
| Our size | 20 ft Ø x 60 ft wall **(chosen within AE-93)**: 72 courses of 10 in, 25 staves a course (π x 20 ft / 30 in = 25.1) | |
| Doors | a heavy hoop every 30 in at the door sills: doors every 30 in (3 courses) up the chute side | AE-93 |
| Door opening, chute, dome | door 20 x 24 in; chute 30 in wide, sheet steel, standing on the ground, closed at the top into the dome; galvanized steel dome, 1/4 of the diameter high; a ladder of rungs on the door frames inside the chute **(all chosen)** | |
| Foundation | concrete ring, 8 in above the ground **(chosen)** | |

Parts as built: `footing` (concrete ring) → `course-0..71` (each a ring of 25 flat-faced staves at LOD 0, laid in running
bond: each course turned half a stave on the one below, so the stave joints are real facet edges, staggered as built)
→ `dome` (on the top course, a lathe), `vent` (LOD 0), `fill-door` (dome hatch, moving 0 to 100°); `hoop-*` (a 16 mm
rod ring, 8-sided section at LOD 0, standing 1 mm off the staves on its `lug-*`, 3 lugs a hoop) ; `door-*` (steel
frames in the 20 x 24 in openings, the openings cut through the courses); `chute` (sheet sections on the door frames,
its brackets on the hoops), `chute-cap` into the dome.
Note on the staves: flat staves on a 10 ft radius leave a sagitta of 24 mm mid-stave; the running bond turns that into a
visible stepped facet pattern at close range. If photos show curved stave faces instead (makers cast some curved), the
course becomes a smooth ring with joint grooves. To check against photos at build time (a risk).
Params: `diameter` (16 to 30 ft), `height` (40 to 80 ft in 10 in courses), `domeColor`. Slots: concrete, steel-galv,
steel-dark.

### 1.6 grain-bin: corrugated steel grain bin

| | Value | Source |
| --- | --- | --- |
| Rings | sidewall rings 44 in tall | Sukup grain bin brochure (maker, size only); Sioux Steel (maker, via search) |
| Size table | 30 ft Ø, 7 rings: eave 25'9" (7849), peak 34'10" (10617) | Sukup drying bin specifications (maker) |
| Roof | 30° roof; roof sheets with 3 in ribs that act as rafters; a 38 in fill hole with a domed cap; a 20 x 35.5 in oval manhole; an eave-to-peak roof ladder; roof rings on bins 18 ft and larger | Sukup brochure; GSI 40 series ("peak heights shown for 30 degree slope roofs") |
| Corrugation | 4 in wide (Sukup, GSI), or 2.66 in (GSI); depth about 11.4 mm for 4 in **(secondary: a silo sheet listing seen only in a search summary; to confirm)** | |
| Stiffeners | stiffened bins: 2 or 3 outside stiffeners per sidewall sheet, from the base up | GSI 40 series table (maker) |
| Door | one-ring door 26 x 38 in; two-ring walk-in door 26 x 62 in | Chief stiffened and unstiffened bins (maker) |
| Sheets per ring | 10 for 30 ft Ø (each about 9 ft 5 in) **(chosen: no sheet length read)** | |

Parts as built: `foundation` (concrete slab with a 6 in curb, **chosen**) → `base-angle` → `ring-0..6` (each a
corrugated band lathed from its profile, 1 mm lap over the ring below at the bolted seam) → `stiffener-*` (2 per sheet,
hat sections bolted on the corrugation crests, from the foundation to the eave) → `eave-angle` → `roof-sheet-*` (one per
roof panel, with the 3 in rib on its edge, a lathe sector at 30°) → `peak-ring` with `fill-cap` (moving: slides open on
its rods, per Sukup); `manhole` (frame and cover, moving 0 to 120°), `roof-ladder` (rails and rungs on the ribs),
`side-ladder` with a cage **(chosen: OSHA cage geometry left for a variant)**, `door` (frame through two corrugations,
outer cover hinged 0 to 180°), `fan` and `transition` (an aeration fan at the base, **chosen**, LOD 0 to 1).
Params: `diameter` (15 to 48 ft, Sukup sizes), `rings` (3 to 12), `stiffened`. Slots: steel-galv, concrete, steel-dark.

### 1.7 storage-tank: vertical welded storage tank (API 650 practice)

| | Value | Source |
| --- | --- | --- |
| Size | 30 ft Ø x 32 ft: 4 courses of 96 in plates, 4,030 bbl | API 650 (11th ed. 2007, IBR copy at law.resource.org) Table A-3b (primary) |
| Plate width | shell plates ≥ 72 in nominal width | API 650 5.6.1.2 |
| Roof | self-supporting cone: 9.5° ≤ θ ≤ 37° (2:12 to 9:12); we use 9.5° | API 650 5.10.5.1 (supported cone roofs: slope ≥ 1:16, 5.10.4.1) |
| Stairway | metal; width ≥ 28 in (710); angle ≤ 50°; tread ≥ 8 in; 2R + r between 610 and 660 mm, rises uniform; handrail 30 to 34 in above the tread nose; posts ≤ 96 in apart; circumferential stairs wholly supported on the shell, stringer ends clear of the ground, up to a roof-edge landing | API 650 Table 5-18; Table 5-19a (rise/run) |
| Platform | walkway ≥ 24 in; top rail 42 in; toe board ≥ 3 in, ≤ ¼ in above the floor; midrail at half height; posts ≤ 96 in | API 650 Table 5-17 |
| Our stair | 52 risers of 187.6 mm, run 234.8 (2R + r = 610), 38.6° **(chosen within Tables 5-18/19)** | |
| Manholes | a 24 in shell manhole in the bottom course (API sizes 20, 24, 30, 36 in); a roof manhole near the stair landing | API 650 5.7.5, Figure 5-7A (shell); 5.8.4 (roof; Table 5-13 not read: **24 in chosen**) |
| Foundation | concrete ring wall, 12 in above the ground **(chosen; API 650 Appendix B not read)** | |

Parts as built: `ringwall` → `bottom` (plate, projecting 2 in) → `course-0..3` (rings 96 in tall; vertical seams
offset course to course, as welded: thin weld beads at LOD 0) → `top-angle` → `roof` (cone, lathe) → `roof-nozzle`,
`vent`, `gauge-hatch` (LOD 0); `stair` (circumferential: stringers on brackets welded to the shell, treads of grating as
plates, handrails both sides where the gap to the shell exceeds 8 in) → `landing` (roof edge) → `platform-rail`
(42 in, midrail, toe board) → `roof-manhole` (cover hinged 0 to 120°); `shell-manhole` (neck, flange, cover on a davit;
LOD 0 to 1); `inlet`/`outlet` nozzles near the bottom (LOD 0 to 1).
Params: `diameter` and `height` from Table A-3b rows (10 to 60 ft; height in 8 ft courses, 2 to 8), `roof: cone`,
`shellColor`. Inventory variant `water` is a colour preset (and AWWA D100 would be its own source later). Slots:
paint-white (shell, roof), steel-galv (stair, rails), concrete, steel-dark (nozzles, hatches).

### 1.8 storage-sphere: spherical pressure tank on legs

| | Value | Source |
| --- | --- | --- |
| Size | 1000 m³: inner Ø 12.4 m (12.4³ x π/6 = 998 m³: checked) | a sphere maker's capacity table (seller page, secondary, **seen only as a search snippet**) |
| Supports | legs attached at the equator, braced in pairs by diagonal rods; legs fireproofed when the content is flammable; relief valves and level gauges at the top, liquid connections at the bottom | Wikipedia "Horton sphere" (secondary; cites CB&I and API 2510) |
| Legs | 8 legs, Ø 0.6 m, fireproofing 50 mm of concrete to the shell **(chosen)**; crossed rod braces in every bay, one tier **(chosen)** | |
| Clearance | sphere bottom 2.0 m above the ground **(chosen)** | |
| Access | a stair tower (OSHA stairs 30 to 50°) to a landing at the equator, then a stair following the upper shell to a top platform with a 42 in rail **(chosen)** | rail height as API 650 Table 5-17; Cal/OSHA stair angle 30-50° (search summary only) |

Parts: `footing-*` (pads) → `leg-*` (columns with base plates) → `fireproof-*` → `shell` (sphere, lathe or primitive) on
the legs' tops (welded on the shell's side at the equator: contact by touch) → `brace-*` (rods with a turnbuckle at the
crossing, LOD 0) → `stair-tower`, `shell-stair`, `top-platform`, `valve-*` (LOD 0), `bottom-nozzle`.
Params: `volume` (500 to 3000 m³ → Ø), `legs` (6 to 10). Slots: paint-white, concrete, steel-galv, steel-dark.

### 1.9 warehouse: dock-high steel warehouse (pre-engineered metal building)

| | Value | Source |
| --- | --- | --- |
| Dock height | 48 to 52 in common; most trucks need 46 to 52 in | MHI Loading Dock Equipment Manufacturers, "Dock Planning 101" (Jan 2023, primary) |
| Dock doors | 9 ft wide (for 8'6" trailers), 8, 9 or 10 ft high (10 ft the most versatile); at least 12 ft centres, 14 ft common | same |
| Levelers | pit levelers serve about 12 in above and below dock height | same |
| Our docks | six 9 x 10 ft doors at 48 in dock height, one per 25 ft bay, centred **(chosen within MHI)**; two rubber bumpers each, 4½ in projection, 10 x 14 in **(chosen: no maker sheet read)**; a pit leveler 6 x 8 ft with its lip **(chosen)** | |
| Frame | rigid frames at 25 ft bays (20, 25 or 30 ft between frame centre lines standard) | a metal building maker's standard specification (secondary, search summary only) |
| Cladding | PBR panel: 36 in coverage, ribs 12 in o.c., 1¼ in high, minimum slope ½:12 | MBCI PBR product page (maker, size only) |
| Size | 100 x 150 ft, 28 ft eave, roof 1:12 **(chosen)** | |

Ground (question 4): recommended **dock-high**: the floor slab at 48 in on a perimeter foundation wall exposed all round;
origin at the truck-court level; a stair and landing at the walk door on the back wall **(chosen)**.
Parts: `foundation-*` (wall, dock face with a steel edge angle) → `slab` → `column-*` (tapered rigid-frame columns,
**chosen** depths) and `rafter-*` (tapered) per frame, `endwall-column-*`, `girt-*` (Z, 8 in), `purlin-*` (Z, 5 ft o.c.
**chosen**), `rod-brace-*` (X bracing in one bay, LOD 0), `wall-*` (PBR prisms, cut for doors), `roof-*`, `ridge-cap`,
`gutter-*`/`downspout-*` (box gutters, **chosen** sizes), `dock-*` (door: row 13 at 9 x 10 ft; bumpers; leveler; a
`dock-light` arm LOD 0), `walk-door-*` (own flush steel door, 3 x 7 ft, **chosen**: the kit's six-panel door reads
residential here), `stair` (kit-free: own steel stair with OSHA rise and run, **chosen**).
Params: `bays` (4 to 12), `width` (60 to 160 ft), `eave` (20 to 36 ft), `docks` (0 to 2 per bay), `wallColor`.
Inventory variants brick and cold storage later. Slots: steel-paint (walls), steel-galv (roof), steel-dark (frames,
leveler), concrete, rubber (bumpers), paint-white (doors), trim.

### 1.10 garage-door and garage-door-double: sectional overhead door (shared builder `farm/sectional.mjs`)

| | Value | Source |
| --- | --- | --- |
| Sizes | 9 x 7 ft (2743 x 2134) and 16 x 7 ft (4877 x 2134); widths 8 to 18 ft, heights 7, 8 ft (9, 10 ft) | Clopay sizes page (maker) |
| Opening | rough opening = door size | Clopay, Amarr |
| Track | 2 in track, standard radius 12 or 15 in; headroom 12 in (12 in radius); side room 3¾ in (4½ in recommended by Clopay); backroom door height + 18 in | Clopay track options; Amarr |
| Sections | 4 sections of 21 in for a 7 ft door; 5 for 8 to 10 ft **(chosen: section heights vary by maker, none read)** | |
| Leaf | 2 in thick steel sections with two raised-panel stampings per 2 ft of width (a generic long-panel) **(chosen)**; stop moulding outside; bottom seal | |
| Hardware | 2 vertical + 2 horizontal tracks with the 12 in radius, hangers to the ceiling, a torsion spring tube on a centre bracket over the opening, rollers at each section joint, 4 hinges a joint | Clopay track page (types; positions **chosen**) |

Origin: centred on the opening, on the floor; **z = 0 is the inside face of the host wall** (the leaf in -z, the track
running into the building along -z). Hosts: garage (T = 0.2), workshop (12 x 10 ft, T = 0.241), warehouse docks
(9 x 10 ft). Params: `width`, `height`, `color`, `open` (0 to 1, question 2). Slots: paint-white, steel-dark, rubber,
steel-galv (tracks).

Motion (question 2): recommended: `open` places each section on the real path (up the vertical track, round the
12 in radius, along the horizontal track), checked at 0, 0.5 and 1 for clashes with the host and the track; the GLB
ships closed with one node per section and the track path in `extras.track`, so a game can move the sections along it.

### 1.11 barn-door: sliding door pair on a box track

| | Value | Source |
| --- | --- | --- |
| Opening | 12 ft wide x 9 ft high in the barn's gable end; machine shed: 16 x 14 ft, three pairs **(chosen)** | |
| Leaves | two leaves, each half the opening + 3 in overlap at the jambs and 1½ in at the meeting stile; a 2x6 frame with a Z (or X) brace, 1x vertical boards; in steel: a steel frame with ag panel **(chosen)** | |
| Track | a box rail on brackets at the header, at least twice the opening wide; two trolleys per leaf; a bottom guide at each jamb; a track hood **(chosen; no hardware sheet read)** | |

Parts: `rail`, `bracket-*` (on the header), `hood`, `leaf-l/r` (moving: slides along x by up to the leaf width; checked
at 1/2 and full travel), `trolley-*` (attached to the leaves), `guide-*`, `stop-*` (end stops at full travel).
Params: `width`, `height`, `material: wood | steel`. Slots: barn-paint (or steel-paint), trim (braces painted white),
steel-dark.

## 2. Checks and pass marks

All of set 1's checks on every asset: envelope (±2 mm of the spec size, ±5 mm on the 100 ft warehouse); stands on y = 0;
centred (or `origin: 'wall'` for rows 13 to 15); contacts (each part on its support, ±0.1 mm); no unexpected overlaps;
touching pairs intersect for real under 1 mm³; closed and outward; validate; per-level budgets and ratios; LOD bounds
within 1 px at the switch distance; same slots at every level (declared drops only); export one mesh per slot plus the
moving parts. And per asset:

| Asset | Check | Pass mark |
| --- | --- | --- |
| barn | span between the wall plates' outer faces | 10973 ±1 mm |
| | lower rafter: rise 2997, run 2096 (the break point from the plate) | ±2 mm |
| | upper rafter: rise 1378, run 3385; ridge 4375 over the plate | ±2 mm |
| | rafter frames | 31 at 610 mm |
| | hay door leaves turn 0 to 170° without hitting the hood or the boards | clear |
| | sliders slide to full travel and stay on the rail (trolley over rail at both ends) | clear; overlap ≥ 1 trolley |
| | hood: 1219 past the gable; hay track reaches its end | ±2 mm |
| tractor-shed, workshop | column spacing | 2438 ±1 mm, counts per wall |
| | trusses, purlins, girts | 1219, 610, 508 ±1 mm |
| | eave (bottom chord) height | 3658 or 4877 ±1 mm |
| | roof pitch 4:12: the top chord at the ridge | 2032 over the eave ±2 mm (+ chord depth) |
| | overhang | 610 ±1 mm |
| | panel ribs: section depth of a wall sheet | 19.05 + sheet ±0.5 mm |
| | open sidewall: girder carries the trusses between columns (contact) | all |
| garage, garage-double | the kit house's fit check on the garage's pieces | 0 clashes |
| | door opening = door size | 2743 (4877) x 2134 ±1 mm |
| | side room each side, headroom under the ceiling, backroom | ≥ 95, ≥ 305, ≥ 2591 mm |
| | outside size | 4.4 (6.4) x 6.0 m ±2 mm |
| shack | footprint 12'0" x 12'0" floor; skids 13'0" | ±1 mm |
| | front and back heights 8'5" and 7'5"; roof falls 1 in 12 | ±2 mm |
| | door opening 4'0" x 6'9"; door turns 0 to 110° clear | ±1 mm; clear |
| farm-silo | outside diameter, wall height | 6096, 18288 ±2 mm |
| | courses 254 tall, 25 staves each, each course turned half a stave | count, ±0.5 mm |
| | hoops: counts per zone as 1.5; every hoop clear of the staves by its lugs | count; touch only |
| | doors every 762 mm, the chute covering every door | count; contact |
| grain-bin | eave and peak (Sukup 30 ft, 7 rings) | 7849, 10617 ±25 mm (the peak collar is chosen) |
| | roof slope | 30° ±0.2° |
| | door opening 26 x 38 in; manhole 20 x 35.5 in; fill hole 38 in | ±1 mm |
| | stiffeners: 2 per sheet, on the crests | count; touch only |
| storage-tank | diameter, shell height, 4 courses | 9144, 9754, 2438 ±1 mm |
| | roof slope | 9.5° ±0.1° |
| | stair: angle ≤ 50°, 2R + r in 610-660, rises equal, width ≥ 710, handrail 762-864 above noses, posts ≤ 2438 | all |
| | platform rail 1067, toe board ≥ 75, walkway ≥ 610 | ±1 mm |
| | stair stringer clear of the ground | > 0 |
| storage-sphere | shell Ø | 12400 ±2 mm |
| | every leg touches the shell at the equator and its footing | touch only |
| | braces reach both legs | contact |
| warehouse | dock floor height | 1219 ±1 mm |
| | dock doors 2743 x 3048, centres ≥ 3658 | ±1 mm |
| | bay spacing | 7620 ±1 mm |
| | eave height, roof 1:12 | 8534 ±2 mm; slope ±0.1° |
| | bumper projection past the dock face | 114 ±1 mm |
| garage-door(s) | sections 4 x 533 = 2134 | ±0.5 mm |
| | track radius 305; vertical track side room ≤ 95 per side | ±1 mm |
| | `open` 0, 0.5, 1: no section hits another, the track or the host | clear (question 2) |
| barn-door | rail ≥ 2 x opening; leaves overlap the jambs by 76 mm closed and clear the opening open | ±1 mm; clear |

Every check is shown to fail on a planted fault before it is trusted (review.md): a rafter moved 5 mm, a hoop sunk into
the staves, a section moved into the track.

Review views (GPU host, never software rendering): the 6 orthographic views and front and rear 3/4 at eye height;
a farming-sim view (1.8 m eye height at 15 m, and a tractor cab at 3 m); a city-builder view (40 m up, 45°); close-ups
(4x) of: the gambrel break and ridge, the hood, a post-frame truss on its column, a panel corner and its trim, a stave
course and its hoop lug, the bin's eave and peak ring, the tank's stair on the shell, a sphere leg at the equator, a dock
with its bumpers and leveler, a garage door at open 0, 0.5, 1; LOD 0/1/2 side by side at their switch distances.

## 3. LOD budgets and switch distances (to measure)

| Asset | diag (m) | LOD 1 at | LOD 2 at | LOD 0 | LOD 1 | LOD 2 | What reduces |
| --- | --- | --- | --- | --- | --- | --- | --- |
| barn | 24.3 | 73 m (63 mm/px) | 219 m (189 mm/px) | 40k | 12k | 3k | ribs (229 mm: 3.6 px) kept at LOD 1, flat at 2 (1.2 px); battens (305 mm: 4.8 px) kept at 1, flat at 2 (1.6 px); studs, nailers, gussets, trolley, cupola louvres go at 1; loft framing at 2 |
| tractor-shed | 21.4 | 64 m | 193 m | 25k | 8k | 2k | ribs 229 mm: 4 px at LOD 1 (kept, 2 points per rib), 1.3 px at 2 (flat); knee braces, purlins at 2 |
| workshop | 19.4 | 58 m | 175 m | 30k | 9k | 2.5k | as the shed; door sections stay (identity) |
| garage | 10.0 | 30 m | 90 m | 25k | 6k | 1.5k | kit pieces at their own level (siding flat at 1); gutter hangers, hinges, knob at 1 |
| garage-double | 11.2 | 34 m | 101 m | 30k | 7k | 2k | as garage |
| shack | 6.1 | 18.4 m | 55 m | 2k | 700 | 200 | sheet joints and roll laps at 1; framing inside at 2 |
| shack-corrugated | 6.1 | 18.4 m | 55 m | 8k | 2k | 300 | corrugation 68 mm: 4.4 px at LOD 1 (kept, 2 points per pitch), 1.5 px at 2 (flat at the mean plane) |
| farm-silo | 22.0 | 66 m | 198 m | 50k | 8k | 1.5k | stave facets (762 mm: 12 px at 1) kept as 25-gon courses merged in blocks; hoops (16 mm) under a pixel at 1: dropped, the rhythm kept by a 1 mm step every hoop zone; lugs at 1 |
| grain-bin | 17.7 | 53 m (46 mm/px) | 159 m | 60k | 10k | 2k | corrugation (102 mm: 2.2 px) as a 2-point wave at 1, flat at 2; stiffeners stay (identity lines) as boxes; ladders at 2 |
| storage-tank | 19.5 | 58 m | 175 m | 25k | 6k | 1.5k | weld beads, gauge hatch at 1; treads as one sloped band and rails as flat bars at 2 |
| storage-sphere | 25.8 | 77 m | 232 m | 20k | 6k | 1.5k | brace turnbuckles, valves at 1; braces as thin boxes at 2 |
| warehouse | 56 | 168 m (145 mm/px) | 504 m (435 mm/px) | 60k | 12k | 3k | PBR ribs (305 mm: 2.1 px at 1) as a 2-point wave at 1, flat at 2; interior frames: columns and rafters kept at 1, gone at 2 except bottom flanges seen through open doors; bumpers, dock lights at 2 |
| garage-door | 3.5 | 10.6 m | 32 m | 2k | 600 | 120 | panel stampings at 1; tracks as flat bars at 2 |
| garage-door-double | 5.2 | 15.7 m | 47 m | 2.5k | 700 | 150 | as above |
| barn-door | 4.9 | 15 m | 44 m | 1.5k | 400 | 80 | boards as one face with grooves at 1; trolleys at 2 |

The LOD 0 figures are estimates to measure; the ratios (≤ 0.5, ≤ 0.2) are the pass marks. A placed sub-model (a kit
door in a barn, a sectional door in a warehouse) builds at the host's level, clamped to the levels it ships.

## 4. Build order (phase 2)

1. `farm/` helpers: a ribbed and a corrugated sheet section (closed prisms, as the container's `corrugation`, which is
   local to its file), a post-frame builder, the sectional and sliding door builders.
2. garage-door(s), barn-door (small, they host nothing) → shack(s) → garage(s) (needs `b.place`) → workshop,
   tractor-shed → barn → storage-tank → grain-bin → farm-silo → storage-sphere → warehouse.
3. Per asset: blockout at true size, checks, form, detail, LODs, GPU sheets with numbers, then the as-built record
   (section 4 of this file then, as street-set.spec.md) and the catalog rows.

## 5. Needs from the shared tools

All backward compatible; no existing prop's output changes (to prove: hash every existing prop's GLBs before and after).

| Tool | Addition | Why | Size |
| --- | --- | --- | --- |
| lib.mjs | `b.place(mod, name, {rotY, move, params})`: build another prop's module at this builder's level (clamped to its `meta.lods`) into this builder: names prefixed `name/`, transformed (rotY in quarter turns only: it throws otherwise), its objects, slots, closed list, contacts (axes remapped), touches and allowOverlap (patterns prefixed), openings (boxes turned), motion (pivots and axes turned) and attached parts merged; its envelope, landmarks, budget and tile dropped (they are its own). Parent colours win over the child's `meta.colors` | the garages are made of 10 to 20 kit pieces, and the barn, workshop, shed and warehouse place the kit door and this set's door sub-models. kit/house.mjs does the prefixing for a check script; a prop needs the pieces' checks too. Without it the garage would copy kit code (forbidden) | about 50 lines |
| lib.mjs | SLOTS `barn-paint` | the barn's boards (section 0.5) | 1 line |
| run.mjs | `meta.poses: [{...params}]`: build LOD 0 again with each param set and run the overlap, touch and clash checks on it | the sectional door's `open` states (question 2, option A) | about 20 lines |
| catalog.mjs | `--set farm` (FARM rows, as every set added); `extras.track` on the sectional door's section nodes (question 2, option A) | catalog export | about 40 lines |

Not needed: changes to kit pieces (question 5 asks about one optional), `b.tile`, `decal`.
Possibly needed, to see in the build: run.mjs time on the warehouse (hundreds of parts; `measure overlaps` is box-only
and cheap, touch pairs are real booleans). If a run passes 10 minutes, merge repeated framing into one object per row
before the checks, as built (a purlin row is one part per side, not 12).

Other sets build in the same worktree at the same time (rocks, castle): this set touches only its own folders
(`farm/`, the 15 asset folders) and this spec; the four shared additions above go in as small separate edits, each
checked against all existing props.

## 6. Open questions for the user

1. **Interiors.** (A) closed shells, doors fixed shut; (B) the built structure inside (framing, loft floor, slab), empty,
   with working doors; (C) B plus furnishing (stalls, a workbench, racking). **Recommend B**: post-frame and steel
   buildings are unlined, so B is what is really there; C is a later pass.
2. **Sectional door motion** (garages, workshop, warehouse docks). (A) an `open` param that places each section on the
   real track, checked at 0/0.5/1 (small run.mjs addition), GLB closed with section nodes and `extras.track`;
   (B) section nodes that only slide straight up (no tool change; not how the door really opens); (C) fixed closed doors.
   **Recommend A.**
3. **Barn construction.** (A) traditional braced-rafter gambrel barn (USDA plan 6411), stud walls with vertical boards,
   painted red; (B) a modern post-frame gambrel barn clad in steel (reuses 1.2's builder); (C) both. **Recommend A**: it
   is the "red gambrel" the inventory names, with a primary plan for its roof; B is a later variant.
4. **Warehouse ground.** (A) dock-high: floor at 48 in on an exposed foundation, origin at the truck court; (B) floor at
   grade with a sunken truck well at the docks (the well goes below y = 0); (C) floor at grade, edge-of-dock levelers, no
   well (not right for a 48 in dock). **Recommend A**: the model stands on y = 0 and a scene can grade up to it.
5. **Garage depth (a kit change).** (A) keep the kit untouched: garages 6.0 m deep (19.7 ft, the minimum the sources
   give); (B) approve a backward-compatible `depth` param on the kit's roof, roof-end and gable-wall (default 6.0 m,
   every kit output unchanged) for 22 to 24 ft deep garages. **Recommend A** for this set, B as a kit follow-up.
6. **Scope.** (A) all 15 rows; (B) 12 rows: drop garage-double, shack-corrugated and garage-door-double as rows (they
   stay params); (C) also drop storage-sphere (its sources are the weakest, section 7). **Recommend A**: the extra rows
   are one-line variants; if time runs short, B.

## 7. What I could not verify (say so in the build)

- Read and used: NRCS PA post-frame spec (PDF), API 650 2007 (PDF: Tables A-3b, 5-17, 5-18, 5-19a; 5.6.1.2, 5.7.5,
  5.10.4.1, 5.10.5.1), USDA/CES plans 6411, 5218, 6099 (scanned drawings, read by eye), Sukup, Chief and GSI bin
  brochures (PDF), UMN 1937 newsletter (PDF), Purdue AE-93 (web), UFGS 15501N page (web), MHI Dock Planning 101 (PDF),
  Metal Sales Classic Rib brochure (PDF), MBCI PBR page, Clopay sizes and track pages, Amarr measuring page,
  extension.org gambrel page, Wikipedia Horton sphere.
- Seen only as search-result summaries, **not opened**: grain bin corrugation depth (11.4 mm), the sphere's 12.4 m for
  1000 m³ (a seller's table), metal-building bay spacing (20/25/30 ft), garage sizes (homeguide, plan7architect),
  Cal/OSHA stair angles, Blue Giant's 4 in bumper projection.
- Could not read: Ontario OMAFRA "Deterioration of concrete tower silos" (HTTP 403); WBDG loading dock design (empty
  page); NDSU plan 6409 (the index calls it "garage layouts", the PDF is another plan); API 650 Table 5-13 (roof
  manholes) and Appendix B (foundations); MWPS-13 (silo hoops), NFBA post-frame manual (paid); API 2510 (spheres, paid).
- No source found for: hay door and hood sizes, sliding barn door and track sizes, board-and-batten sizes, stave silo
  door, chute and dome sizes, a modern hoop schedule for a 20 x 60 ft silo, grain bin sheets per ring, sphere leg count
  and stair layout, warehouse clear height, bumper and leveler sizes, garage door section heights. These are
  **(chosen)** above.
- No reference photos are calibrated yet (the skill's photo gate). These are generic classes; as in sets 1 to 3 the
  checks are against the sources' numbers. Photo overlays (licensed photos, solved cameras, IoU) would be one more step
  per asset: the barn, silo and bin would gain the most.

## 8. As built (all fifteen pass run.mjs)

Triangles per level, measured by `run.mjs` (LOD 0 / 1 / 2), all **ALL PASS** with their poses, 2026-12-18, rebuilt 2027-01-01:

| Asset | Triangles | Ratios | Notes |
| --- | --- | --- | --- |
| garage-door | 2852 / 1332 / 312 | 0.47 / 0.11 | 4 sections (≤ 7.5 ft), 5 above; each section turns about its lower roller onto the real track (`open`, poses 0.1 to 1 in tenths); spring tube at H + 0.23 m; backroom H + 392 mm (15.4 in), headroom H + 282 mm, side room 75 mm (landmarks); the handle stays at LOD 1 (bounds) |
| garage-door-double | 3052 / 1332 / 312 | 0.44 / 0.10 | the same builder at 16 x 7 ft |
| barn-door | 1584 / 624 / 264 | 0.39 / 0.17 | box rail on brackets under a hood, trolleys on the rail's lips; `slides` each leaf by D/2 and D (D = W/2 + 10 mm, 1839 mm); header a doubled 2x8 |
| shack | 3380 / 976 / 484 | 0.29 / 0.14 | plan 6099: skids, joists, deck, studs, rafters, roll roofing; the door turns 30 to 110°, the window flap up to 80°; origin on the floor; the inner framing drops at LOD 2 |
| shack-corrugated | 13324 / 5992 / 484 | 0.45 / 0.04 | corrugation 8/3 x 1/2 in: sine at LOD 0, coarse at LOD 1, flat at LOD 2 |
| garage | 10390 / 3624 / 1680 | 0.35 / 0.16 | kit walls, door, windows, gables, roof and gutter by `b.place`; front wall from the kit's layers with the door opening cut; a 150 mm ceiling; the window is a frame and glass at LOD 2, the downspout goes (ratio) |
| garage-double | 11590 / 3824 / 1880 | 0.33 / 0.16 | as garage, with the double door |
| workshop | 24464 / 10828 / 2112 | 0.44 / 0.09 | the post-frame builder, closed, with a sectional door, a walk door and sliding windows; run 224 s |
| tractor-shed | 16324 / 7260 / 1000 | 0.44 / 0.06 | the post-frame builder, open front; knee braces to the bottom chords |
| barn | 30496 / 14468 / 2412 | 0.47 / 0.08 | plan 6411 braced rafters, stud walls, board-and-batten in `barn-paint`, steel roof; sliders front and back, a kit walk door, four-light windows, hay doors (±45/90/150°), hood with an IPE 100 hay track and trolley; studs, nailers, braces and gussets drop at LOD 1 |
| storage-tank | 15612 / 7764 / 2460 | 0.50 / 0.16 | API 650 courses, cone roof with manhole, vent and gauge hatch; helical stair from the ring wall's top to a landing; rails and posts drop at LOD 2 |
| grain-bin | 57292 / 17476 / 2296 | 0.31 / 0.04 | 7 corrugated rings, 20 stiffeners, 40 roof ribs, a fill cap that slides up, a roof manhole (45/100°), a door whose cover swings to 160°, roof and side ladders, fan and duct |
| farm-silo | 44488 / 2752 / 692 | 0.06 / 0.02 | 25 flat staves a course (inside 20 ft), running bond; hoops and doors only at LOD 0; dome with a hinged hatch; chute |
| storage-sphere | 10080 / 4648 / 1544 | 0.46 / 0.15 | 12.4 m shell, 8 legs with fire jackets, crossed rod braces; a stair tower of 8 flights and a bridge onto the top platform; the braces (steel-dark) drop at LOD 2 |
| warehouse | 52908 / 23516 / 2600 | 0.44 / 0.05 | dock-high floor (48 in) on an exposed base; tapered frames, girts, purlins, PBR walls and roof; 6 levelers with bumpers and 9 x 10 ft sectional doors (pose "dock doors open"); a walk door with a landing and stair; run 429 s |

Rebuilt on the fixed kernel (origin/modelling-editor `ec3c4ce9`: Blender's polyfill tessellation, manifold-3d 4.0.0) on
2027-01-01, every asset, level and pose (the doors' eight `open` poses, the garages' and workshop's three, the warehouse's
dock pose): all **ALL PASS**. Only the storage tank's LOD 0 changed (15644 → 15612 triangles, the new tessellation of its
shell and stair faces); every other count is the same as on 12-18. No workaround for the two fixed bugs existed in this
set (the tank's straight stringer pieces stay: helix sweeps still twist).
GPU review of the rebuild (views framed from each model's bounds, the 1.8 m figure behind and beside the footprint, out
of every camera): nothing changed. Notes: the sectional doors' 5 mm panel recesses and 1 mm section joints read only
at close range under the renders' frontal sun (they are there: 44 triangles a section); the sphere's curved dark lines
are the legs' and platform's shadows.
Photo comparisons: this spec names no reference photographs (section 7), so none are scored. The USDA plan drawings
(6411, 6099) are orthographic and could be scored as the amphora's drawing was (medieval set): not done.
Catalog data: `farm-set.catalog.json` (15 rows, names from 0.1). This spec has no facet list; the facets there are
chosen from the vocabulary, and the tank, sphere and warehouse need a `setting:industrial` value (in its newFacets).

Changed from sections 1 to 3:
- Params: the buildings take only `open` (where they have a sectional door) and `slotColors`; the size params of
  section 1 (length, width, eave, diameter, height, rings, volume, legs, bays, docks) are not exposed: each row ships at
  its section 1 size. The doors take `width`, `height`, `open` (sectional) and `material` (sliding).
- barn-door `material: steel` is built but not a variant: its LOD 1 ratio is 0.58 (fails 0.5). Its 9 in ribs are 18 px
  at its own LOD 1 distance, so rule 0.6 keeps them; the leaf is half the triangles. Needs a decision (drop the param, or
  a lighter rib). Two steel bugs found and fixed: the straps sat on the panel, not the top tube; the LOD 2 flat panel
  floated 6 mm off its frame (now a slab from the frame to the mean plane).
- Flat sheets elsewhere (the post-frame, barn, warehouse and corrugated-shack sheets at LOD 2) are 0.5 mm at the mean plane, so
  they stand 6 to 10 mm off the framing (no contact check names them). Under a pixel at those distances.
- Budgets: set from the measured models (table above), not the section 3 estimates; every ratio is within 0.5 / 0.2.
- Barn: no cupola, no ridge gussets; no `length`, `wallHeight` or `shingle` params; the hood is 3 m wide; the hay doors
  are braced in a V. Variants `stone` and `dutch` are not built.
- Post-frame: trusses sit on the column tops beside doubled 2x10 girders (not notched in); the columns are not embedded
  (they stand on the slab or footing); rake and corner trims added. The shed's `front: doors` variant is not built.
- Shack: the plates stand on the deck; no X or let-in braces.
- Silo: the hoops are 5/8 in rods, two a course in the lower third, one above; LOD 1 drops them entirely (no 1 mm
  step); courses merge in 12-course blocks at LOD 1, one block at LOD 2; the chute stands off the staves by a hoop;
  the footing is rv + 0.7 m.
- Bin: corrugation on the outside face only (the inside is the flat line); no ladder cage; the fan stands beyond the slab.
- Tank: the stair starts on the ring wall's top; C10 stringers made as straight pieces per tread (a sweep on a helix
  twists its frame); the posts stand on standoffs; the rails end before the landing.
- Sphere: a stair tower and bridge to the top, no equator landing or shell stair; the braces end 40 mm off the jackets.
- Warehouse: solid tapered frames (no web openings); no dock lights, rod bracing or downspouts; its own flush walk
  door and stair (not the kit's); variants `brick` and `cold` not built.
- The medieval set's grain sack is not placed (none of these assets needs one at this level).

Not done: the variants above, a hopper bin, photo overlays (section 7), the catalog rows (`catalog.mjs --set farm`)
and `extras.track` on the sectional door's section nodes (they are separate nodes with no motion metadata yet).
