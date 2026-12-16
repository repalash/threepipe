# Building kit (props set 2): spec

Twelve building-kit pieces that 12 or 13 genres of the asset inventory each need (doors, windows, walls, roofs, stairs:
inventory revision 4, `building-kits`). Built like set 1 (demos/props-set: the modelling command API on the mesh kernel,
run.mjs checks, catalog.mjs export). Generic: no product's design, no brand.

The sizes follow the US residential code (IRC) and its standard products, because most game settings that need these
are North American or generic modern. Every number has a source or is marked **(chosen)**.

## 0. Kit rules (the pieces must fit together)

- **Grid** **(chosen)**: 1 m. Wall panels are 2 m wide (a 1 m filler for odd lengths), one storey is 3.0 m floor to
  floor (homes are 3.0 to 3.6 m: Wikipedia, Storey). Walls are 0.2 m thick (a 2x6 stud wall with sheathing, siding and
  drywall is about 0.2 m).
- **Origin**: on the ground (or the floor), at the centre of the piece's footprint; for a wall piece, the centre of the
  wall's bottom edge on the wall's centre line. Front +z (the outside of a wall). Pieces never stick out of their
  footprint except where they must (a door's brickmould, a sill, an awning, a gutter).
- **Openings** are cut where the code's standard products fit, with their rough openings: a 36 x 80 in door needs
  38 x 82 in (Lowe's and Bob Vila listings, secondary); a 36 x 60 in window its maker's rough opening (Andersen sizing
  sheet).
- Same palette and LOD rules as set 1; new slots: `siding`, `trim` (white paint), `shingle`, `brick`, `mortar`, `glass`,
  `fabric`.
- **Kit check**: a test house assembled from the pieces (4 x 6 m, two storeys, a gable roof, a chimney, gutters, a
  balcony, stairs inside) must have every piece in contact with what holds it and nothing clashing (real intersections,
  as in set 1).

## 1. The pieces

### 1.1 wall-panel: exterior wall, 2 m (variants: plain, door, window; corner later)

| | Value | Source |
| --- | --- | --- |
| Size | 2.0 x 3.0 x 0.2 m | kit rules **(chosen)** |
| Door opening | 38 x 82 in rough (965 x 2083 mm), centred, on the floor | rough opening for a 36 x 80 door (Lowe's, Bob Vila) |
| Window opening | the window's rough opening, sill at 0.9 m **(chosen)** | Andersen sizing; Pella notes sills at most 44 in |

Parts: siding boards (lap siding, 6 in boards with 5 in exposure **(chosen)** as real steps), inner drywall face, a
top and bottom plate band, corner trim at the ends (when the variant says so). Tiles along x with a copy 2 m along.

### 1.2 door: exterior six-panel door, 36 x 80 in, in its frame

| | Value | Source |
| --- | --- | --- |
| Slab | 36 x 80 in (914 x 2032 mm), 1 3/4 in (44.5 mm) thick | standard exterior door (Bob Vila; Home Depot and Lowe's listings) |
| Six raised panels | a molded six-panel layout **(chosen proportions, after a maker's six-panel drawing)** | BC Millwork six-panel drawing (secondary) |
| Frame | jambs, head, sill and brickmould, fitting the 38 x 82 in rough opening | listings (secondary) |

Parts: slab with six raised panels, frame, threshold, three hinges, knob and deadbolt (generic round). The slab is a
moving part: hinged on the left jamb, 0 to 100°, checked against the frame and the wall.

### 1.3 window: double-hung window, 36 x 60 in

| | Value | Source |
| --- | --- | --- |
| Unit | 36 x 60 in (914 x 1524 mm) | standard double-hung size (Pella, Andersen) |
| Clear opening width | unit width minus 4.06 in | Andersen sizing sheet |
| Sashes | two equal sashes; stiles, rails and the meeting rail **(chosen widths)**; glass 3 mm in each | |

Parts: frame, sill (sloped, projecting), two sashes (the lower one slides up, a moving part: 0 to 0.7 m, checked),
glass, sash lock, exterior casing. Fits the wall panel's window opening.

### 1.4 shutter: louvred shutter pair for the window

Each leaf half the window's width and its full height (shutters are sized to close over the window: chosen rule),
stiles, rails, louvres at 45° **(chosen pitch 40 mm)**, two hinges each; the leaves are moving parts (0 to 180°).

### 1.5 roof: gable roof section, 2 m along the ridge

| | Value | Source |
| --- | --- | --- |
| Pitch | 6:12 (26.57°) **(chosen: a common residential pitch)** | |
| Span | the house depth, 6 m **(chosen)**, plus 0.3 m eaves each side | |
| Shingles | courses with 5 in (127 mm) exposure as real steps | the usual 3-tab exposure (verify in the build) |

Parts: two roof planes (sheathing + shingle courses), ridge cap, fascia and soffit at the eaves, rafter tails hidden.
Variants: section, gable end (with the triangular wall and rake trim). Tiles along the ridge.

### 1.6 chimney: masonry chimney stack

| | Value | Source |
| --- | --- | --- |
| Brick | modular, 3 5/8 x 2 1/4 x 7 5/8 in actual (92 x 57 x 194 mm) with 3/8 in joints | (to verify in the build: modular brick standard) |
| Height | 3 ft above where it leaves the roof and 2 ft above anything within 10 ft | IRC R1003.9 (the 3-2-10 rule) |
| Stack | 2 x 1 bricks on plan **(chosen: one flue)**, a concrete crown, a clay flue liner standing out | |

Bricks as real geometry at LOD 0 (running bond, recessed joints); a flat stack with the coursing in the material at
LOD 1 and 2. The chimney's base is cut to the roof's pitch so it sits on the roof plane.

### 1.7 gutter: K-style gutter run with a downspout

| | Value | Source |
| --- | --- | --- |
| Gutter | 5 in K-style | the standard for roofs under 5,500 sq ft (Angi, secondary) |
| Downspout | 2 x 3 in, with a drop outlet, two elbows and a kick-out at the bottom | the pairing with 5 in K-style (Angi; Amerimax parts) |
| Run | 2 m along the eaves, hangers every 600 mm **(chosen)**; an end cap variant | |

Tiles along x; the downspout is a separate piece placed down the wall.

### 1.8 stairs: straight flight, one storey

| | Value | Source |
| --- | --- | --- |
| Rise | 3.0 m in 17 risers of 176.5 mm (max 7 3/4 in = 196.9 mm) | IRC R311.7 (city stair guides: Timnath, Boulder) |
| Tread | 254 mm (min 10 in) plus a 25 mm nosing (3/4 to 1 1/4 in) | IRC R311.7 |
| Width | 914 mm clear (36 in) | IRC R311.7 |
| Handrail | 34 to 38 in above the nosings: 900 mm **(chosen within)** | IRC R311.7.8 |
| Headroom | 6 ft 8 in (2032 mm) above the nosing line | IRC R311.7.2 (checked in the kit house) |

Parts: two stringers, treads with nosings, risers, a handrail on brackets on the wall side, a guard on the open side
(balusters under the 4 in sphere rule).

### 1.9 ladder: fixed steel ladder

| | Value | Source |
| --- | --- | --- |
| Rungs | evenly spaced, 10 to 14 in: 12 in (305 mm) **(chosen within)** | OSHA 29 CFR 1910.23(b) |
| Clear width | 16 in (406 mm) minimum between the rails | OSHA 1910.23(d) |
| Rung | Ø 3/4 in (19 mm) **(chosen: OSHA sets no diameter for fixed ladders)** | |

Parts: two flat-bar side rails, rungs, wall brackets with standoff (7 in to the wall: **chosen**, to verify), a
height param (2 to 6 m).

### 1.10 railing: guard section, 2 m

| | Value | Source |
| --- | --- | --- |
| Height | 42 in (1067 mm) **(chosen: the commercial guard)**; 36 in residential as a variant | IRC R312 / IBC 1015 (via city guides) |
| Openings | a 4 in (102 mm) sphere must not pass: balusters at 100 mm clear | IRC R312.1.3 |

Parts: posts at the ends, top rail, bottom rail, square balusters. Variants: iron, wooden. Tiles along x (the post
is shared: one end post per section).

### 1.11 balcony: cantilevered balcony, 2 m

A concrete slab 2.0 x 1.2 m, 150 mm thick **(chosen)**, with a drip groove underneath and a sloped top (1%), the
railing (1.10) as a child model on its three open sides. It attaches to a wall panel at a floor line (3.0 m).

### 1.12 awning: fixed shop awning, 2 m

| | Value | Source |
| --- | --- | --- |
| Clearance | lowest part at least 7 ft (2134 mm) above the walk | IBC chapter 32 (DC adopts 8 ft) |
| Size | 2.0 m wide, 1.0 m projection, 0.25 m valance **(chosen)** | |

Parts: a steel tube frame (wall bracket, arms, front bar), striped fabric as a thin sheet with sag, the valance with
a scalloped edge. Mounted on a wall panel at 2.6 m (its valance bottom then at 2.3 m).

## 2. Checks (set 1's, plus)

- Every opening holds its product: the door's frame and the window's frame fill the wall panel's opening with the
  rough-opening clearance (gap 0 to 13 mm each side, measured).
- Stairs: every riser equal, every tread equal (within 0.5 mm), riser <= 196.9, tread >= 254, handrail height in 34 to
  38 in, headroom 2032 mm in the kit house.
- Ladder: rung spacing 305 equal, clear width >= 406.
- Railing: a 102 mm sphere passes no gap (max gap < 102), height 1067.
- Chimney: 3 ft above its roof penetration, 2 ft above the ridge within 10 ft in the kit house.
- Awning: lowest part >= 2134 mm when mounted at its default height.
- Moving parts: door, lower sash, shutter leaves through their range without clashes.
- Tiling: wall panels, roof sections, gutters and railings with a copy one step along.
- The kit house (section 0): contacts and no clashes across all its pieces.

## 3. LOD plan and budgets (to measure, as in set 1)

| Piece | LOD 0 | LOD 1 | LOD 2 |
| --- | --- | --- | --- |
| wall panel | 2k (siding steps) | 400 | 60 |
| door | 4k | 800 | 100 |
| window | 3k | 600 | 80 |
| shutter pair | 4k | 600 | 40 |
| roof section | 4k (shingle courses) | 600 | 60 |
| chimney | 10k (bricks) | 300 | 60 |
| gutter + downspout | 2k | 400 | 60 |
| stairs | 3k | 800 | 150 |
| ladder | 1.5k | 400 | 60 |
| railing | 1.5k | 300 | 40 |
| balcony | 2k (with railing) | 500 | 80 |
| awning | 3k | 600 | 80 |

LOD 2 of a wall panel keeps its opening (a hole reads at any distance); bricks, shingle courses and siding become flat
at LOD 1 (their relief is under a pixel at the LOD 1 distance; the material carries the pattern later).

## 4. Output

As set 1: builders in demos/props-set/<id>/, a report with the numbers, GPU sheets, then the catalog (GLBs, manifest,
previews, list). The kit house as a scene with `uses` links to its pieces.
