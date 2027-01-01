# Town buildings (props set 10): spec

Twelve town buildings that the asset inventory needs and that are not built yet (inventory revision 6, 2026-12-17, with
each asset's score: Buildings › Residential: mansion 24; Buildings › Commercial: shop 22, bar 20, gas station 17, office
tower 16; Buildings › Religious: church 15; Buildings › Commercial: bank 14). Built like sets 1 to 6 (demos/props-set:
the modelling command API, run.mjs checks, catalog.mjs export). Generic: no brand, no logo, no lettering; every signage
zone (fascia, sign board, canopy fascia, frieze panel) is a blank board in its real place and size. Where a maker's sheet
gives a size, only the size is used.

Every number has a source or is marked **(chosen)**. "Primary" means a code, a statute, a pattern book, a survey, an agency
standard or the maker; "secondary" a summary, a council leaflet quoting a statute, or a seller. Sources I saw only as a
search snippet say so (section 8).

Status: **draft for approval** (phase 1). No geometry yet.

**Lesson from set 4 (rocks):** every rock passed its checks and still looked wrong on the GPU. So each asset below has
a "Reads as real" list (the few things the eye checks at a glance: facade rhythm, mouldings, reveals, roofline, signage
zone) and 2 or 3 reference photos to set beside the GPU renders, with the proportions to compare.

## 0. Rules for the whole set

### 0.1 The assets (12 catalog rows, 9 variants)

| # | Folder id | What | Size (outside, m) | Key source |
| --- | --- | --- | --- | --- |
| 1 | `shop` | terraced shop, two flats over; variants `general`, `bakery`, `pharmacy` | plot 6.0 x 10.0, eaves 10.15 | UK shopfront guides (Bradford, Reading, Lewisham, Richmond), NYC LPC storefront guide |
| 2 | `shop-corner` | the same on a corner: splayed corner entrance, shopfront on both streets | plot 6.0 x 10.0 | same |
| 3 | `pub` | Victorian corner pub, three storeys; variant `tavern` (two storeys, render, tile roof) | plot 8.0 x 12.0 | same + Reading SPD (hanging signs, blinds) |
| 4 | `saloon` | Western false-front saloon of building-kit pieces, porch and balcony | 6.0 x 12.4 + porch 2.4, false front 8.6 | History Colorado (false-front type, snippet), kit (set 2) |
| 5 | `gas-station` | fuel canopy over 2 x 2 islands of set 3's `fuel-pump`, and a kiosk; variant `rural` (one island) | canopy 17.32 x 14.88, clearance 4.724 | AAFES Fuel System Standard Design (canopy, clearance, fascia, grid) |
| 6 | `church` | village church: nave, chancel, west tower, south porch; variants `spire`, `chapel` | 31.8 x 10.3, tower 17.0 | RCHME Buckinghamshire vol 2 (Twyford church, surveyed) |
| 7 | `mansion` | Georgian five-bay house, three storeys on a plinth, hipped roof | 16.46 x 10.67, eaves 11.26 | Benjamin, American Builder's Companion (1827) and Practice of Architecture (1833) |
| 8 | `villa-modern` | modern villa: two rendered boxes, flat roofs, glass walls | 18.0 x 12.0 x 7.4 | weak (section 8): kit balcony and railing, sliding-door maker (snippet) |
| 9 | `bank` | classical bank: Roman Doric tetrastyle portico, banking hall | 12.0 (13.8 at the cornice) x 24.2, 13.0 | Ware, The American Vignola (1904) |
| 10 | `office-tower` | glass curtain-wall tower, 20 storeys | 30.0 x 30.0 x 84.6 | BCO (1.5 m grid, 2.6-2.8 m clear), Kawneer 1600 (63.5 mm sightline) |
| 11 | `office-tower-deco` | art-deco setback tower: stone piers, recessed spandrels, stepped crown | lot 36.0 x 36.0, about 98 | NYC 1916 Zoning Resolution (2x district setbacks) |
| 12 | `office-tower-brutalist` | precast concrete tower on pilotis, deep window units | 30.0 x 30.0 x 84.6 | BCO grid; the rest **(chosen)** (weakest look sources, question 2) |

Not in this set, with the reason:
- `townhouse` and `hotel` are marked done in the inventory (old library models `street_facade`, `motel`). A terrace house is
  the `shop` builder with `ground: 'house'` later (one param), not a new builder.
- Bar variant `nightclub`, mansion variant `haunted manor`, shop variants `butcher`, `florist`, `hardware`: later presets of
  the same builders (colour, blind, window dressing); they add no new construction.
- Gas station variant `1950s`: its well-known shapes are oil companies' trade dress; a generic 1950s station needs its
  own design research. Later.

Ids: kebab-case, checked unique against demos/props-set on 2026-12-18 (no `shop*`, `pub`, `saloon`, `gas-station`,
`church`, `mansion`, `villa-*`, `bank`, `office-*` or `town` folder exists). If a set building in parallel (roads,
interior, gameplay, dwellings, boats) takes one of these ids first, this set renames its folder with a `town-` prefix. A shared folder `town/` (like `kit/`, `farm/`, `castle/`) holds this
set's helpers and the street test (`town/town.mjs`, id `town`, section 2); it is not a catalog row.

### 0.2 Frame and units

Metres in the model, mm or ft-in in this file. Y up, origin on the ground at the centre of the footprint, **front +z = the
street**: the side with the main entrance. The church's front is its south side with the porch (its tower at -x, the west;
its chancel at +x, the east), so its entrance faces the street like every other building.

Terraced buildings (shop, shop-corner, pub) are placed by their **plot**: the origin is the centre of the plot, the plot's
side lines are the party-wall centre lines, its front line (z = +D/2) is the building line (the face of the upper wall).
Shopfront projections (pilasters, cornice, blind box, hanging sign) stand in front of it, as in a real street. So their
check centres on the ground-floor slab (`meta.originPart: 'slab'`, as the farm garage).

### 0.3 The grid and the storeys

- Plots on the kit's **1 m grid** (kit-set.spec.md 0): shop and shop-corner 6 m wide, pub 8 m. US main-street buildings are
  "generally 20-40 feet wide" (6.1-12.2 m), with shared side walls (Virginia Main Street Design Guide 2025, primary).
- Upper storeys **3.0 m** floor to floor: the kit's storey (homes are 3.0-3.6 m: Wikipedia, Storey).
- Shop ground storey **4.0 m** floor to floor **(chosen)**, within "a ground floor up to 5 m" (Wikipedia, Storey), and tall
  enough for the shopfront proportions in 1.1.
- Ground floors of the shop, the corner shop and the pub stand **150 mm** above the pavement (a step) **(chosen: the
  historic shop step; question 7)**. Eaves of the terrace types all at 0.15 + 4.0 + 3.0 + 3.0 = **10.15 m**, so a terrace's
  eaves and cornices line up and its roofs meet at the party walls.
- Bricks: **215 x 102.5 x 65 mm with 10 mm joints**, co-ordinating size 225 x 112.5 x 75 (Brick Development Association
  guide via Taylor Maxwell; Wienerberger; Designing Buildings: snippets agree). Wall thicknesses in bricks: one brick 215,
  one and a half 327.5, two 440.

### 0.4 Party walls (how terrace units join)

A party wall stands on the plot line, half in each plot. Each terrace builder makes **its half**: a 107.5 mm half of a
one-brick (215) wall, from the plot line inward, from the ground to the roof (question 4). Two units side by side then meet
face to face on the plot line, and the joint is checked like the castle's walls (section 2: both sides fill the same
section). A unit at the end of a terrace takes `ends: {left: 'end'}` (or `right`): that side gets a full one-brick gable wall
inside its plot, with its outer face on the plot line, and a verge where the roof ends. The roofs, the eaves cornices, the
string courses and the chimney stacks follow the same rule: each unit builds up to the plot line, and the half stacks on a
party wall meet there.

### 0.5 How earlier sets are reused (read only; no edit of any set 2 file)

| Piece | Used by | How |
| --- | --- | --- |
| `kit/kit.mjs`: `STOREY`, `T`, `SIDING_T`, `DRYWALL`, `sidingSection`, `DOOR`, `WINDOW`, `openingOf`, `railing()` | saloon, villa-modern, shop/pub back doors | imported. The saloon's false front is its own wall made of the kit's layers and siding section, so it matches the kit panels round it; `railing()` (with `slot: 'wood-raw'` or the default) makes the saloon balcony guard and the villa's roof-terrace guard |
| `wall-panel`, `wall-panel-window`, `wall-panel-door`, `window`, `door` | saloon | placed whole with `b.place`: side walls 6 panels a storey, back wall 3 panels a storey, kit windows upstairs and in the false front, the kit door at the side |
| `roof`, `roof-end`, `gable-wall`, `gutter`, `downspout` | saloon | placed whole: the saloon is 6.0 m wide (the kit roof's `HOUSE_D`), ridge along z (front to back), 6 roof sections, a roof end and a gable wall at the back; the front end of the roof stops on the false front's back face |
| layout of `kit/house.mjs` | saloon | the eave walls run between the gable walls' inner faces, so no corner piece is needed (as the farm garages) |
| `door` (36 x 80 in) | back doors of shop, shop-corner, pub; kiosk back door | placed whole. In a brick wall (215, the kit's frame is 200) its brickmould sits on the brick face and the host frames the kit's rough opening, as the farm set did in post-frame walls |
| `balcony` (2 m), `railing` | villa-modern | placed whole on the upper floor's glass wall |
| set 3 `fuel-pump` | gas-station | placed whole on the forecourt, 4 (or 1) times; the canopy columns stand on pads butted to each island's end (question 5) |
| set 3 `bus-shelter`, `bike-rack`, `bollard`, `street-name-sign`, `mailbox`, `wheelie-bin` | street test | placed whole on the pavement |
| `castle/kit.mjs`: `probe`, `finishProbes` | street test, gas station, saloon | imported (set 5, read only): clear / blocked boxes measured by Manifold |
| `farm/farm.mjs`: `px`, `switchAt`, `reliefMode` | every asset | imported (set 6, read only): the relief rule of 0.7 |

Kit gaps found (to `issues/open/props-set-catalog.md` in phase 2, not fixed here): the kit window is one size with no
glazing bars and a casing made for a 0.2 m frame wall, and the kit door is one size; neither fits a brick wall, a Georgian
sash or a mansion's door. This set makes its own sash window helper (`town/sash.mjs`, param sizes and bars) and offers it
to the kit later (question 8).

### 0.6 Interiors (question 1)

Recommended: **shells with what the glass shows**. Behind every glazed ground floor (shopfronts, the pub, the kiosk, the
office lobbies, the banking hall, the villa's glass walls) a room shell: floor finish, inner wall faces, ceiling, and one
simple fitting that says what the room is (a counter, a bar counter with a back bar, a reception desk, the teller line).
Behind upper windows: the floor and ceiling slabs and the inner face of the walls, so a window shows depth and a lit
ceiling, never a solid or a dark plane. No partitions, stairs or furniture (the home-interior set 8 makes those). The office
towers show slabs, ceilings, perimeter columns and the core through the glass, which is what makes a glass tower read as
a building and not a mirror box. The church shows its floor, plastered walls and the open king-post trusses (RCHME:
Twyford's nave roof has five king-post trusses) when the door is open.

### 0.7 Slots

Reused from SLOTS: `brick`, `stone` (dressings, the church, the bank; colour per building in `meta.colors`), `plaster`
(render, stucco, inner walls, ceilings), `trim` (white joinery: sashes, cornices on the shops), `door-paint` (shopfront
joinery and doors; colour per variant), `glass`, `concrete`, `steel-dark` (mullions, spandrels, beams), `steel-paint`,
`aluminium` (storefront frames, metal deck), `paint-white` (canopy fascia and deck), `wood-raw`, `siding` and `shingle`
(the saloon's kit pieces), `brass` (hardware; bank doors with a dark colour), `fabric-a`, `fabric-b` (blinds), `led`
(canopy lights, lanterns), and the fuel pump's and street furniture's own slots.

New slots (added only inside the block `// town buildings (set 10)` of lib.mjs):

| Slot | Colour | Roughness | Metalness | Opacity | Why |
| --- | --- | --- | --- | --- | --- |
| `slate` | `#4a4f57` | 0.7 | 0 | | natural slate is smoother and bluer than `shingle` (0.95, asphalt); every terrace and the mansion use it |
| `clay-tile` | `#9a4a32` | 0.85 | 0 | | clay plain tiles, ridge tiles and chimney pots (church, tavern, terrace ridges) |
| `glass-tint` | `#3f5560` | 0.05 | 0.1 | 0.6 | tinted, reflective curtain-wall glass reads dark at a distance; `glass` (0.35, pale) reads as a window pane |
| `glass-etched` | `#dfe4e4` | 0.5 | 0 | 0.8 | obscured pub glass below eye level and the kiosk's back-office glass |

### 0.8 LOD rules for the set (and why facade detail must not pop)

- Switch distances `max(6, 3 × diag)` and `max(18, 9 × diag)`; 1 px = 0.000863 × distance (fov 50°, 1080 px).
- LOD 1 ≤ 0.5 and LOD 2 ≤ 0.2 of LOD 0's triangles (pass marks); budgets in section 4 are estimates to measure.
- **Relief by its pitch on screen at the switch distance** (the farm set's rule 0.6, `reliefMode`): ≥ 3 px kept as built;
  2-3 px a coarser step of the same depth; under 2 px a flat face **at the profile's mean plane**, so the bounds stay within
  a pixel and the light and shade average stays. This applies to brick bed joints (75 mm), slate and tile courses, ashlar
  joints, flutes, siding and louvres.
- **What may never pop, at any level**: the roofline (eaves, ridges, parapets, battlements, chimneys, crowns), every
  opening with its reveal depth (a window is a recess with glass set back, never a flat face), the storey lines (string
  courses, cornices, spandrel bands), the shopfront's three bands (stallriser, glazing, fascia) and the blank signage zones,
  the portico and its columns. Mouldings lose profile steps, never their outline box: a cornice at LOD 2 is one box of its
  LOD 0 height and projection.
- Window joinery: glazing bars at LOD 0; at LOD 1 the sash frame (stiles, rails, meeting rail) stays as boxes in `trim`;
  at LOD 2 a frame ring in `trim` round glass recessed in the reveal. The `trim` share of a window's face (its colour at a
  distance) stays within 20% across levels (a `b.verify` of the trim parts' projected areas).
- A slot drops only with a reason next to `b.dropSlot`: `brass` (handles, knobs, knockers: under 2 px at LOD 2 on every
  building); `led` stays (lamps are identity at night).
- Interiors: fittings go at LOD 2; floor and ceiling slabs stay (they are what the glass shows); the church's trusses go
  at LOD 2 (unseen through a door at 338 m).
- Placed pieces (kit, fuel pump, street furniture) build at the host's level, clamped to the levels they ship.
- Known kernel bugs, planned around (not hacked): moving parts turned by `b.place` with a non-zero `rotY` are baked with
  `applyTransform` before the export join (the join misplaces rotated members; the measure of a turned object is stale until
  then); boolean cutters are grown 2 mm past every face they cut through (slivers otherwise); every door leaf keeps a 3 mm gap
  to its frame and stops, and its motion is checked at 30/60/90°, not 0° (the motion check reports false clashes for unions
  touching face to face; if one shows anyway it is filed in issues/open, not worked round); long repeated framing is merged
  per row with `join` of unrotated boxes before the checks (run time).

## 1. The assets

### 1.1 shop: terraced shop with two flats over (variants general, bakery, pharmacy)

| | Value | Source |
| --- | --- | --- |
| Plot | 6.0 m wide **(chosen on the grid; 20-40 ft is the US main-street range)** x 10.0 m deep **(chosen)** | Virginia Main Street Design Guide 2025 (primary) |
| Parts of the facade | roof cornice, upper facade with rhythmically placed windows, ground-floor storefront; shared side walls | same |
| Storeys | ground 4.0 **(chosen)**, upper 3.0 + 3.0 (kit), floor at +0.15 | 0.3 |
| Stallriser | 600 mm **(chosen within)**: at least 300, 450-700 preferred; not over 20% of the shopfront height; with a moulded projecting cill | Reading Shopfront SPD 2022 §4.11 (primary); Bradford Shopfront Design Guide 2007 §3.1 (primary) |
| Fascia | 600 mm **(chosen)**: "about 600 mm (2 ft), never more than 900"; not over 20% (Bradford) or one fifth (Richmond) of the shopfront height; between the corbels, under the first-floor sills, over the glazing | Lewisham SPD; Bradford §3.4; Richmond 2010 §5.3.1; Reading §4.13, 4.16 (all primary) |
| Shopfront height | 4.0 m from the pavement to the cornice top: stallriser 0-0.60, cill 0.60-0.66, display glass to 2.75, transom bar, transom lights to 3.25, fascia 3.25-3.85, cornice 3.85-4.0 **(chosen)** → fascia 600 / 4000 = 15% and stallriser 600 / 4000 = 15% (both ≤ 20%); the bressumer behind the fascia; the first floor at 4.15 | Bradford |
| Pilasters | 200 mm wide (150-200, never over 300), on a wider plinth, a console (corbel) at the top that ends the fascia; they mark the party wall | Bradford §3.3 |
| Cornice | moulded, with a lead flashing on top; returns or consoles at its ends | Reading §4.66; Bradford §3.4 |
| Glazing | set back ≥ 4 in (102 mm) behind the building line; vertical emphasis: mullions dividing the display glass into lights taller than wide | NYC LPC Guidelines for Storefront Design B.4 (primary); Bradford §3.1 |
| Entrance | recessed lobby 1.0 m deep **(chosen)**, returns splayed ≤ 45° (NYC LPC); door 914 x 2134 leaf **(chosen)**: ≥ 850, preferably 900 (Bradford, Richmond); 32 in (815) clear at 90° (ADA 404.2.3); its bottom panel's top level with the stallriser's cill (Lewisham); threshold ≤ 1/2 in (ADA 404.2.5); handle at 34-48 in (ADA 404.2.7) | as named |
| Side door | a second door at one side of the shopfront to the flats over (Reading Figure 37: a shop entrance and a flats entrance in one front) | Reading SPD |
| Blind | retractable, in a blind box under the cornice, the full fascia width, no side panels, 2.4 m headroom when out | Reading SPD, blinds and canopies (primary) |
| Hanging sign | a bracket at first-floor level with a blank board; its bottom ≥ 2.6 m over the pavement | Bradford, signs (primary) |
| Upper windows | 2 bays a storey; sash windows, first floor 0.95 x 1.85, second 0.95 x 1.55 **(chosen sizes)**, smaller upward as practice fixed (Benjamin 1833: first storey twice the breadth, the next "something less", the next "still less"); sash frames set back 4 in (102) behind the brick face and the sash box hidden behind the reveal | Benjamin, Practice of Architecture p. 86 (primary); 1709 and 1774 London Building Acts as summarised by Gwynedd and Hull councils' timber-window leaflets (secondary, snippets) |
| Walls | front upper wall one and a half bricks (327.5), back wall one brick, party walls one brick (halves of 107.5) **(chosen within 0.3)** | |
| Eaves cornice | 1/30 of the wall height: 10.15 / 30 = 0.34 m tall | Benjamin, American Builder's Companion, Plates XXVI-XXVII (primary) |
| Roof | slate, 35° **(chosen)**, ridge parallel to the street at mid-depth; half chimney stacks on the party walls at the ridge, 0.9 x 0.6 m whole **(chosen)**, top ≥ 2 ft over the ridge (IRC R1003.9, as the kit) | |

Parts as built (bottom up; each sits on the one before):
- `slab` (concrete, between the walls, 0 to 0.15) and `floor` (timber finish) on it.
- `party-l`, `party-r` (half walls, brick, from y = 0 to the roof line, cut to the roof's slopes at the top), or `gable-l/r`
  with `ends`. `back-wall` (one brick, two windows a storey, the kit door at the ground floor, framed). `bressumer` (a steel
  beam over the shopfront, hidden behind the fascia, bearing on the party walls) → `front-wall` (one and a half bricks,
  0.15 + 4.0 to the eaves) with the window openings (cutters grown 2 mm).
- Upper windows (`town/sash.mjs`): `frame` (box frame in the reveal, set back 102 mm), `sash-upper`, `sash-lower` (the lower
  one slides up, a moving part), glass, bars by `bars` (1-over-1 default; 2-over-2 and 6-over-6 for the variants), a stone
  `sill` with a drip, standing 50 mm out **(chosen)**, and a `head` (gauged brick flat arch with a stone keystone,
  **chosen**).
- `string-1` (a stone band at the first-floor line, 150 tall, 30 proud, **chosen**) and the `eaves-cornice` (moulded profile,
  1/30, with modillions at LOD 0 **(chosen)**), a cast-iron ogee `gutter` in front of the slates **(chosen)**.
- Roof: `rafters` are hidden; `roof-f`, `roof-b` (slate courses as steps, gauge 200 mm **(chosen)**), `ridge` (clay ridge
  tiles), `stack-l`, `stack-r` (half stacks of brick with a stone cap) with `pot-*` (clay, two a half stack).
- Shopfront (`town/shopfront.mjs`): `plinth-l/r` → `pilaster-l/r` → `console-l/r`; `stallriser` (panelled timber, `general`;
  glazed tiles in brick colours, `bakery`; **chosen**) with its `cill`; `mullion-*`, `transom`, `glass-*` (display and
  transom lights), the recessed `lobby` floor (tiled), `return-l/r` (splayed glazed returns), `door` (half-glazed, bottom
  panel = stallriser height; a moving part, inswing, 0-90°) with `handle`, `fanlight`; `side-door` (panelled, to the flats,
  moving); `fascia` (blank board, its ends on the consoles) → `cornice` (moulded, lead flashing) → `blind-box` with `blind`
  (fabric on a front bar and two arms; `blind` param 0 to 1 sets how far out, posed at 1); `sign-bracket` and `sign-board`
  (blank) at the first floor.
- Interior: `shop-ceiling`, `counter` (a box with a top, LOD 0-1), the upper floors' `floor-1`, `floor-2`, `ceiling-*`,
  plaster linings on the walls' inner faces.

Reads as real (the glance list):
- The three-band shopfront between two pilasters: a solid base (stallriser), tall glass divided vertically, a fascia that is
  long and thin over it, capped by a cornice whose consoles stop it at each end.
- The glass and the doors sit back in the front: the display glass 150 mm behind the pilaster faces, the door 1.0 m back in
  its lobby, so the front has shadow.
- Upper windows in deep reveals (102 mm to the sash) with stone sills and arched heads, smaller each storey up, in a
  steady rhythm (the upper bays line up with the shopfront's mullions or pilasters: layout fixed in phase 2).
- A heavy eaves cornice, slate roof, half stacks with pots on the party walls: the roofline repeats along a terrace.
- Real thickness everywhere you can see an edge: the cornice's projection, the fascia's board on its frame, the sills.

Reference photos (compare in the GPU review):
- [Victorian shopfronts, The Struet, Brecon (Commons)](https://commons.wikimedia.org/wiki/File:Victorian_shopfronts_-_The_Struet_-_geograph.org.uk_-_4253486.jpg):
  fascia depth over shopfront height (about 1/6), stallriser height, pilaster width over plot width.
- [Shopfront, Station Parade, Harrogate (Commons)](https://commons.wikimedia.org/wiki/File:Shopfront,_Station_Parade,_Harrogate_-_geograph.org.uk_-_1262037.jpg):
  consoles and cornice at the fascia ends, recessed door.
- [Two-storey Georgian or early Victorian building, 41 High Street, Chatham (Commons)](https://commons.wikimedia.org/wiki/File:Two-storey_Georgian_or_early_Victorian_building_with_pale_stucco_facade_and_green-painted_shopfront_at_41_High_Street,_Chatham,_Kent,_England,_at_night_-_15_October_2025.jpg):
  upper windows over the shopfront bays, sill line over the fascia.

Params: `ends: {left, right}` ('party' | 'end'), `bars` (1, 2 or 6 lights a sash), `blind` (0-1), `door` (0-90°),
`slotColors`. Variants (`meta.variants`): `general` (dark green joinery, panelled stallriser, no blind out), `bakery` (cream
joinery, tiled stallriser, striped blind `fabric-a`/`fabric-b`, 2-over-2 sashes), `pharmacy` (dark blue joinery, three tall
lights with arched heads to the transom, a blank projecting box sign on the bracket instead of a board). Slots: brick,
stone, slate, clay-tile, door-paint, trim, glass, plaster, concrete, steel-dark (bressumer, blind arms), fabric-a,
fabric-b, brass, aluminium (the kit door's threshold).
Motion: shop door, side door, back door (kit), lower sashes slide; blind out 0 to 1 (pose).

### 1.2 shop-corner: corner shop

The shop builder with `corner: 'left' | 'right'` **(chosen: one builder, the corner made as built, never a mirror)**: the
corner side has no neighbour, a full one-brick gable wall with a second shopfront along it (two bays), and the corner cut
by a 1.5 m splay **(chosen)** through all storeys, with the shop door in the splay (a corner entrance), stepped back in a
lobby like the front door. The fascia and cornice turn the corner on both splay angles; a pilaster stands at each
splay angle. Upper windows on the side wall follow the front's sill and head lines; one blind window on the splay at
each upper floor **(chosen)**. Sources and checks as 1.1.

Reads as real: the fascia and cornice running unbroken round the splay; the corner door under the splay; the side
elevation as finished as the front (a corner shop has two fronts).
Reference photos: the Struet photo above (its end unit), and
[Victorian commercial building, 37 High Street, Chatham (Commons)](https://commons.wikimedia.org/wiki/File:Victorian_commercial_building_at_37_High_Street_NMC_Accountants_%26_Tax_Advisors,_Chatham,_Kent,_England,_at_night,_featuring_a_brown_brick_facade_and_traditional_shopfront_-_15_October_2025.jpg):
pilaster spacing on a long front.
Params, variants and slots: as 1.1, plus `corner`.

### 1.3 pub: Victorian corner pub (variant tavern)

| | Value | Source |
| --- | --- | --- |
| Plot | 8.0 x 12.0 m **(chosen on the grid)**, corner at +x (`corner` param), party wall at -x | 0.3, 0.4 |
| Storeys | as the shop (4.0 + 3.0 + 3.0 over a 0.15 step), so it joins a terrace | 0.3 |
| Pub front | the shopfront rules of 1.1 (Bradford, Reading, Lewisham) for the stallriser, fascia (600) and pilasters; the fascia and cornice run round both street faces and the 1.5 m splay **(chosen)** | 1.1 |
| Openings | four bays on the front, three on the side **(chosen)**: two doors (the corner door and a side-street door), the rest windows; the lower 1.2 m of every window in obscured glass **(chosen: etched glass to eye level, the pub type)** | |
| Hanging sign | a wrought bracket at the corner, first-floor level, a blank board, bottom ≥ 2.6 m | Bradford, signs; Reading Figure 40 ("modest hanging sign" on a pub) |
| Lamps | two lanterns on brackets either side of the corner door, at 2.6 m **(chosen)** | |
| Upper floors | stucco window surrounds with cornices (triangular pediments on the first floor), a parapet with a cornice and a blank name panel over the corner **(chosen)**; a hipped slate roof behind it | |

Parts as built: as 1.1 for the walls, floors, roof (hipped, behind a `parapet`), stacks; the `pub-front` (pilasters of
polished stone **(chosen)**, `stone` dark), `fascia` round the corner, `cornice`, `window-*` with transoms (clear glass above,
`glass-etched` below), `door-corner` and `door-side` (pairs of half-glazed leaves, moving), `lantern-*` (bracket, cage, a
`led` globe), `sign-bracket` and `sign-board`; `surround-*`, `pediment-*` on the first floor, `parapet`, `name-panel`
(blank). Interior: floor, ceiling, `bar-counter` (an L along the back and party wall), `back-bar` (shelves as a box with a
mirror face in `glass`), both LOD 0-1.
Variant `tavern`: two storeys (4.0 + 3.0), no parapet: eaves cornice and a clay-tile roof at 45° **(chosen)**, rendered walls
(`plaster`), small-paned sashes (6-over-6), the hanging sign on a bracket at the corner, the doors as one pair at the
front. The same builder.

Reads as real: one continuous dark pub front of big windows round the corner with the obscured band below eye level; the
corner door under the splay with its lanterns; the hanging sign; upper floors richer than a shop's (window cornices,
parapet), the parapet hiding the roof.
Reference photos: [The Bull public house, Shooters Hill (Commons)](https://commons.wikimedia.org/wiki/File:The_Bull_public_house,_Shooters_Hill_-_geograph.org.uk_-_1133968.jpg)
(front height over the storey height, window bays), [Former Duke of Wellington public house, Bromley (Commons)](https://commons.wikimedia.org/wiki/File:Bromley,_Former_Duke_of_Wellington_public_house_-_geograph.org.uk_-_935818.jpg)
(corner, upper-floor surrounds), and the Reading SPD's Figure 40 (The Horn, 1979: fascia and hanging sign).
Params: `corner`, `ends`, doors 0-90°. Slots: as 1.1 + glass-etched, led, stone (front), plaster.
Motion: the two door pairs, the back door, lower sashes.

### 1.4 saloon: Western false-front saloon

| | Value | Source |
| --- | --- | --- |
| Type | wood frame, one to two storeys, rectangular plan, a front-gabled roof hidden behind a false front that rises above the roof | History Colorado architectural guide, "False Front Commercial" (primary; **seen only as a search snippet**, the page answered 403) |
| Size | 6.0 m wide (the kit roof's span) x 12.4 m deep **(chosen: the side walls are 6 kit panels between the gable walls' inner faces, 12.0 + 2 x 0.2)**; two kit storeys (3.0 + 3.0) on a timber floor at 0.45 **(chosen: the boardwalk height)** | kit-set.spec.md 0 |
| Roof | the kit's 6:12 gable roof, ridge 1.5 m over the eaves, ridge along z | kit (roof.mjs) |
| False front | 6.0 m wide, its top 8.6 m (cornice on brackets included) **(chosen: 0.3 m over the ridge cap, so the roof is hidden from the street)** | the type (above) |
| Porch | boardwalk 2.4 m deep **(chosen)** at the floor level, posts at 2 m, a balcony floor at the upper storey line, guard 42 in (1067) **(chosen: the kit's commercial guard)** | kit `railing()` |
| Batwing doors | a pair of double-acting leaves, each 0.6 x 1.2 m, bottom at 0.35 over the floor **(chosen)**, inside a pair of full doors folded back | |

Parts as built: `pier-*` (stone, on the ground) → `sill-*` → `floor` (boards) at 0.45; the kit's walls (`b.place`): sides
`wall-panel` and `wall-panel-window` with `window` (rotY ±1, baked: 0.8), back wall three panels a storey with a
`gable-wall` over, `wall-panel-door` and `door` at one side; `ceiling-1` between storeys; the false front `front-wall` (the
kit's layers: drywall, core, siding section) with the ground-floor openings (two display windows, 1.5 x 2.0 m, four lights,
**chosen**, own frames; the door opening 1.8 x 2.4 m **(chosen)**), two kit `window`s upstairs and a kit `door` onto the
balcony in its rough opening (the kit products fit because the wall is the kit's own layers); `cornice` on `bracket-*`;
`sign-board` (blank, 5.0 x 0.6 m, between the storeys); roof: 6 `roof` sections (rotY 1), `roof-end` at the back, `gutter`
runs on both eaves, a `downspout`; porch: `boardwalk` (boards on joists on piers), `post-*` (6x6, **chosen**), `beam`,
`balcony-deck`, the balcony guard (`railing()`), `steps` down to the street (two risers of 225 **(chosen)**), `hitch-rail` at
the boardwalk edge (LOD 0-1); `batwing-l/r` (moving ±90° about vertical hinges at the jambs), `door-l/r` (folded back,
moving 0-170°). Interior: `bar-counter`, `back-bar`, floor, ceiling.

Reads as real: the tall flat false front with its bracketed cornice standing clear above the roof's gable; lap siding on
every wall (kit); the porch roof as the balcony, on square posts; the batwing doors inside the open double doors; a
blank sign board across the front between the storeys.
Reference photos: [False-front building, Kittitas, WA (Commons)](https://commons.wikimedia.org/wiki/File:False-front_building_-_Kittitas,_WA.jpg)
(false-front height over the eaves), [False Front Building in Chesaw, WA (Commons)](https://commons.wikimedia.org/wiki/File:False_Front_Building_in_Chesaw_WA.jpg)
and [its side](https://commons.wikimedia.org/wiki/File:Side_of_a_False_Front_Building_in_Chesaw_WA.jpg) (the gable behind the
front), [False-Front Commercial Building, Custer County, ID (Commons)](https://commons.wikimedia.org/wiki/File:False-Front_Commercial_Building_NRHP_80001310_Custer_County,_ID.jpg).
Params: `doors` (open angle), `batwing` (pose ±60), `slotColors`. Slots: siding, shingle, trim, plaster, door-paint, glass,
brass, aluminium (the kit pieces' own), wood-raw (porch, boardwalk, counter), stone (piers), and any other slot the kit
pieces bring. Motion: batwings, front doors, kit door, kit sashes.

### 1.5 gas-station: fuel canopy, islands and kiosk (variant rural)

| | Value | Source |
| --- | --- | --- |
| Clearance | **15'-6" (4724 mm) above the highest point of the drive slab**; 13'-6" (4115) shown as a minimum | AAFES Fuel System Standard Design drawings (WBDG, primary; text read from the PDF) |
| Fascia | **4'-0" (1219 mm)**, white metal laminated fascia; white metal deck underneath | same |
| Grid | canopy 48'-10" x 120'-10" out to out of the gutter, for 8 islands: 12'-5" overhang + 24'-0" + 12'-5" by 12'-5" + 3 x 32'-0" + 12'-5"; pump island 12'-0"; two pipe guards per island | same (the grid is my reading of the repeated dimensions; it adds up both ways) |
| Our canopy | 2 x 2 islands: 12'-5" + 32'-0" + 12'-5" = **17.32 m** along x by 12'-5" + 24'-0" + 12'-5" = **14.88 m** along z; one column per island | the AAFES grid, two bays fewer |
| Islands | set 3's `fuel-pump` (its island 3.0 x 1.2 m, dispenser 2387 x 940 x 820, two bollards), long axis along x as AAFES's islands run along the 32 ft bays **(my reading)**, cars in the 24 ft lanes between the rows | street-set.spec.md 1.3 |
| Clearance range | maximum 15 ft (Franklin, TN), 16 ft (Pompano Beach, FL), 17 ft (Medford, OR), 6.0 m (Toronto); a canopy maker gives 14-16 ft typical | municipal codes (snippets), maker article (snippet) |
| Kiosk | 12.0 x 8.0 m, 4.0 m storey + 0.6 m parapet **(chosen)**, 6.0 m behind the canopy **(chosen)**; aluminium storefront with a door pair (36 x 84 in leaves, **chosen within** ADA 404.2.3) | |

Parts as built: `forecourt` (concrete slab 0-0.10 under the canopy, **chosen**) → 4 x `fuel-pump` (placed, y + 0.10) and
`pad-*` (0.6 x 1.2 x 0.15 m island extensions butted to each island's +x end, **chosen**, question 5) → `column-*` (steel
tube 300 mm square **(chosen)**, its base plate on the pad) → `girder-*` (2 steel beams along x on the columns, **chosen**
IPE 450 depth) → `purlin-*` (merged per row) → `deck` (white metal deck soffit, panel ribs as 1 mm steps at LOD 0) with
`light-*` (flush canopy lights, `led`, 0.6 x 0.6, two per bay **(chosen)**) → `fascia` (1219 tall all round, its bottom at
4724 + 0.10 over the ground, with a blank accent band `fascia-band` **(chosen colour param)**) and a `gutter` inside it, the
downpipes inside the columns (hidden). Kiosk: `kiosk-slab`, walls (`concrete`: split-face block **(chosen)**), `storefront`
(aluminium frames, glass, a door pair, moving), `kiosk-canopy` over the doors, `parapet` with a metal coping, `rtu` (a roof
unit box, **chosen**), the kit `door` at the back, `glass-etched` at the back-office window. Interior: `sales-counter`,
`shelf-*` (gondola boxes, LOD 0-1). A blank `pylon` sign (2.4 m, two blank panels, **chosen**) at the forecourt's front
corner.
Variant `rural`: one island, canopy 12'-5" + 12'-5" each way (7.57 x 7.57 m) on two columns **(chosen)**, kiosk 6 x 6 m.

Reads as real: a thin, wide, flat canopy whose deep white fascia is the strongest line in the view (fascia 1219 over a
4724 clearance: about a quarter of the canopy's height); slender columns standing in the island line; the bright deck
with its grid of lights; dispensers in rows with cars' lanes between; the low kiosk with its glass front behind.
Reference photos: [Petrol station forecourt, Hexham (Commons)](https://commons.wikimedia.org/wiki/File:Petrol_station_forecourt_across_from_the_Station_Hotel,_Hexham_-_geograph.org.uk_-_604699.jpg)
(fascia depth over clearance), [Gas pump canopy, World Golf Village (Commons)](https://commons.wikimedia.org/wiki/File:Buc-ees_@_World_Golf_Village;_Gas_Pump_Canopy.jpg)
(column and island rhythm only; its branding is not used), the AAFES elevation sheet (clearance and fascia, measured).
Params: `islands: [nx, nz]` (1-3, 1-2), `fascia` colour. Slots: concrete, paint-white, steel-paint, steel-dark, aluminium,
glass, glass-etched, led + the fuel pump's. Motion: kiosk doors, kit door.

### 1.6 church: village church (variants spire, chapel)

| | Value | Source |
| --- | --- | --- |
| Plan (inside) | chancel 29½ x 16½ ft (8.99 x 5.03 m), nave 50½ x 18 ft (15.39 x 5.49 m), west tower 11½ ft (3.51 m) square inside, south porch | RCHME, Inventory of the Historical Monuments in Buckinghamshire vol. 2 (1913), Twyford, parish church of the Assumption (primary survey, british-history.ac.uk) |
| Tower | two stages, diagonal buttresses at the west angles, embattled parapet with gargoyles at the corners; belfry windows of two trefoiled lights under a square head | same |
| Porch | embattled parapet; a two-centred archway of two moulded orders with a moulded label | same |
| Roofs | the nave tiled, the others lead; nave roof of four bays with five king-post trusses | same |
| Aisles | Twyford has a north aisle (6 ft) and a south aisle (15½ ft): **left out** in this model (an aisleless nave, the common village type; aisles are a later param) | same |
| Walls | 0.75 m nave and chancel, 0.9 m tower **(chosen; the survey gives inside sizes only)** | |
| Tower height | 17.0 m to the battlements' top **(chosen)**: the Somerset towers, the grandest type, are 70-158 ft (21-48 m), median 100 ft; a two-stage village tower stands lower | Wikipedia, List of Somerset towers (secondary) |
| Nave | eaves 6.0 m **(chosen)**, roof 50° **(chosen)** in clay tiles; chancel eaves 5.0, the same pitch **(chosen: Twyford's chancel is low-pitched lead; the steep tiled chancel is the commoner village look, question 9)** | |

Parts as built: `plinth` (a chamfered stone plinth round the walls, 0.4 m, **chosen**) → walls of rubble stone with ashlar
`quoin-*` and `dressing-*` round the openings: `nave-n`, `nave-s`, `chancel-*`, `tower-*` (walls built per stage, a
`string` course between the stages), `buttress-*` (diagonal at the tower's west angles, two set-offs **(chosen)**; the nave
and chancel corners get angle buttresses **(chosen)**) → windows: pointed two-centred arch openings cut with splayed inner
reveals, a stone frame with a mullion and simple tracery (two-light at LOD 0, **chosen** pattern), `label-*` hood moulds,
leaded glass set back 0.15 m; the east window three lights (RCHME); the belfry openings two trefoiled lights under a square
head (RCHME) with louvres → the tower `parapet` with `merlon-*` (embattled, 0.6 m merlons and crenels **(chosen)**) and
`gargoyle-*` at the corners (LOD 0); the tower `door` (west) → roofs: `nave-roof`, `chancel-roof` (tile courses as steps),
`ridge`, coping on the gables (`coping-*`), a cross finial on the east gable **(chosen)**; `porch` (walls, `porch-parapet`
embattled, the two-centred archway with its label) → `south-door` (boarded oak, moving 0-90°, in a two-centred arch, hinges
as straps). Interior: stone `floor`, plastered inner faces, five king-post `truss-*` in the nave (RCHME), the chancel arch
and tower arch openings.
Variants: `spire`: an octagonal broach spire 12.0 m **(chosen)** on the tower instead of the battlements, with lucarnes
(LOD 0-1); `chapel`: no tower, a bellcote on the west gable, nave and chancel only.

Reads as real: the low long nave and lower chancel stepping down to the east; the square tower at the west end, its
battlements and diagonal buttresses making its top edge and base read at any distance; pointed windows with hood moulds,
deep in thick walls; the gabled porch on the street side; rough rubble walls with crisp ashlar corners.
Reference photos: [Church of the Assumption, Twyford, from the south (Commons)](https://commons.wikimedia.org/wiki/File:Assumption,_Twyford,_Bucks_-_geograph.org.uk_-_333891.jpg)
(the surveyed church itself: tower height over its width, nave eaves), and the Commons category
[Twyford, Buckinghamshire](https://commons.wikimedia.org/wiki/Category:Twyford,_Buckinghamshire) for more views. These are
used to set the tower height and nave pitch, which the survey does not give: they are calibrated measurements in phase 2
(solved camera from the surveyed plan sizes), not eyeballed.
Params: `tower: 'battlements' | 'spire' | 'none'` (the variants), `door` (0-90°). Slots: stone, plaster, clay-tile, glass,
wood-raw (door, trusses), steel-dark (door straps, louvres' frame).
Motion: south door, tower door.

### 1.7 mansion: Georgian five-bay house

| | Value | Source |
| --- | --- | --- |
| Size | **54 x 35 ft (16.46 x 10.67 m)**: Benjamin's town-house plan (Plate LIII) | Benjamin, The American Builder's Companion (1827 ed., primary) |
| Storeys | plinth 0.9 m **(chosen: no basement windows; a basement would be below the model's ground)**; principal floor 12 ft rooms (Benjamin's parlour, 20 x 18 x 12 ft) + 0.3 m floor = 3.96 m; chamber 10 ft rooms + 0.3 = 3.35 m; upper 9 ft + 0.3 = 3.04 m **(the 12 and 10 ft rooms are Benjamin's; the 9 ft upper rooms and the floor depth are chosen)** → eaves 11.26 m | Benjamin, Practice of Architecture (1833) p. 86 (parlour); American Builder's Companion (doors for rooms "ten feet high") |
| Windows | 5 bays, sashes of Benjamin's glass: principal 12 lights of 12½ x 21 in (6-over-6), chamber 12 lights of 12½ x 20, upper 9 lights of 12½ x 19 (3-over-6); bars 22 mm, stiles 45 **(chosen)** → sashes 1.087 wide, 2.350 / 2.248 / 1.642 tall: the principal window 2.16 x its width ("twice their breadth"), less above | Benjamin 1827 Plate LIII; 1833 p. 86 |
| Piers | equal: (16.46 - 5 x 1.087) / 6 = 1.838 m; "piers between them nearly equal", windows not near the angles | Benjamin 1833 p. 85 |
| Sash setting | frames 4 in (102) behind the face, the box behind the reveal | 1709/1774 Acts (secondary, 1.1) |
| Front door | 4'-0" x 8'-0" (1.219 x 2.438 m): a large house's outside door 3'10" to 4'6" wide, never less than two widths high; a semicircular fanlight over it in a doorcase of Doric pilasters and a pediment (Vignola proportions, 1.9) | Benjamin 1827 (doors); Ware 1904 |
| Cornice | modillion cornice, 1/30 of the wall: 0.375 m | Benjamin 1827 Plates XXVI-XXVII |
| Roof | hipped, 30° **(chosen)**, slate; two end chimney stacks with stone caps and pots, top 0.9 m over the ridge **(chosen; ≥ 2 ft per IRC R1003.9)** | |
| Walls | brick, two bricks (0.44 m) **(chosen)**; stone quoins at the corners (alternating 450 / 300 long, 300 high, 15 mm proud), stone string courses at the first and second floor lines (200 tall, 40 proud), a stone water table on the plinth **(all chosen)**; gauged flat arches with stone keystones over the windows **(chosen)** | |
| Steps | 5 risers of 180 x 280 treads **(chosen; IRC riser ≤ 196.9)** to the door, with stone cheeks | kit (IRC R311.7) |

Parts as built: `plinth` (stone, rusticated at LOD 0) and `water-table` → `wall-f/b/l/r` (brick, bed joints per 0.8) with
the openings → `quoin-*`, `string-1`, `string-2` → 15 front and 15 back `win-*` (`town/sash.mjs` with Benjamin's panes: frame,
two sashes, bars, glass, stone `sill`, `arch` and `keystone`) → `doorcase` (pilasters, entablature, pediment), `fanlight`
(radial bars at LOD 0), `door` (six-panel leaf, moving 0-90°, brass `knob` and `knocker`), `steps` and `cheek-*` →
`cornice` (bed moulding, modillions at LOD 0, corona, cymatium) → `roof-*` (four hipped planes, slate courses) with `hip-*`
and `ridge` → `stack-l`, `stack-r` (inside the end walls, through the roof, `cap` and four `pot-*` each). Back: the same
window grid with a plain garden door. Interior: `floor-0..2`, `ceiling-*`, plaster linings (0.6).

Reads as real: five bays of tall sashes in a strict grid, the windows shorter each storey up; small panes (6-over-6, 3-over-6)
with fine white bars deep in the brick reveals; the strong eaves cornice and hipped slate roof with end stacks; stone
quoins and string courses framing the brick; the pedimented doorcase with its fanlight up a flight of steps, on the centre
axis.
Reference photos: [Kenmore House, Fredericksburg (Commons)](https://commons.wikimedia.org/wiki/File:Kenmore_House.JPG)
(five-bay brick front, end chimneys, modillion cornice: window height over pier width), the HABS photo
[Kenmore, HABS VA,89-FRED,1-1 (Commons)](https://commons.wikimedia.org/wiki/File:Kenmore,_1201_Washington_Avenue,_Fredericksburg,_Fredericksburg,_VA_HABS_VA,89-FRED,1-1.tif)
(a near-orthographic view for a solved camera), and the Commons category
[Hammond-Harwood House](https://commons.wikimedia.org/wiki/Category:Hammond-Harwood_House) (doorcase, cornice).
Params: `door` (0-90°), sashes (lower sash 0-0.7 open), `slotColors`. Slots: brick, stone, slate, clay-tile (pots), trim,
door-paint, glass, brass, plaster. Motion: front door, garden door, lower sashes (one per window, the same helper as 1.1).

### 1.8 villa-modern: modern villa

Weakest sources of the set (section 8, question 2): every size here is **(chosen)** unless named.

| | Value | Source |
| --- | --- | --- |
| Massing | two rendered boxes: ground 18.0 x 12.0 m, upper 14.0 x 10.0 m set across it so it cantilevers 2.0 m over the front terrace **(chosen)** | |
| Storeys | 3.3 + 3.0 m, flat roofs, parapets 0.3 m over the roof finish; the roof terrace guard 42 in (1067) | kit (`railing()`, the commercial guard) |
| Glass walls | multi-slide doors, panels 2.7 m tall **(chosen within "panels up to 12 feet tall")**, slim aluminium frames | Western Window Systems Series 600 listing on Archello (secondary, **snippet**) |
| Balcony | the kit's 2 m cantilevered concrete balcony with its railing, on the upper glass wall | kit |
| Entrance | a pivot door 1.2 x 2.7 m **(chosen)** in a recess under the cantilever | |

Parts: `slab`, `walls-0` (render on block, `plaster`), `glass-wall-*` (frames, panels: two panels slide, moving), `slab-1`
(the cantilever's edge a crisp 0.45 m fascia), `walls-1`, `roof-*` with `parapet-*`, `coping`, `railing` (roof terrace),
the kit `balcony`, `door` (pivot, moving), `canopy` (thin concrete over the door). Interior:
floor, ceiling, one `core` wall.
Reads as real: thin, sharp horizontal slabs and parapets; big glass with almost no frame; the deep shadow under the
cantilever; white render with no trim.
Reference photos (look to confirm at build: not checked against the model's sizes): [Villa Parolo, Bad Saarow
(Commons)](https://commons.wikimedia.org/wiki/File:Villa_Parolo_Bad_Saarow_2022CF.jpg), [Casa modernista de Villaralbo
(Commons)](https://commons.wikimedia.org/wiki/File:Casa_modernista_de_Villaralbo.jpg).
Slots: plaster, concrete, glass, aluminium, steel-dark + the kit balcony's. Motion: door, sliding panels (slide 0 to one
panel width).

### 1.9 bank: classical bank, Roman Doric portico

| | Value | Source |
| --- | --- | --- |
| Order | Vignola's Doric: column 8 diameters (D) with base and capital 0.5 D each; entablature one quarter of the column (2 D): architrave 0.5 D, frieze 0.75 D, cornice 0.75 D, cornice projection 1 D; upper diameter five sixths (diminution 1/6) | Ware, The American Vignola (1904), Plate II and the Tuscan and Doric plates (primary) |
| Triglyphs | 0.5 D wide, metopes 0.75 D, centres 1.25 D; a column under every triglyph, so column centres are multiples of 1.25 D | Ware, Doric Intercolumniations, Plate XVIII |
| Our portico | D = 0.9 m **(chosen)**; four columns (tetrastyle), centres 3.75 D (3.375 m) at the sides and 5 D (4.5 m) in the middle for the door **(chosen from the multiples)** → axis span 11.25 m, architrave 12.0 m wide, cornice 13.8 m | Ware |
| Pediment | the obtuse angle at the top within an arc of 90°: a slope of 22½° | Ware, Pediments, Plate XVII (after Vignola) |
| Flutes | 20 **(chosen: the common Doric count; Ware's flute plate not read)** | |
| Podium | 5 risers of 170 x 300 **(chosen; IBC riser ≤ 178)** to the portico floor at 0.85 m | IBC via references/proportions.md |
| Hall | 12.0 x 20.0 m behind the portico **(chosen)**, its walls as high as the columns and entablature | |
| Door | bronze pair 1.8 x 3.6 m **(chosen; ≥ 815 clear a leaf, ADA 404.2.3)** in an architrave with a cornice, a grille in the transom | |

Parts as built: `podium` and `step-*` (stone) → `column-1..4`: `base` (plinth and torus), `shaft` (fluted at LOD 0: a sweep of
the fluted section along y with the 5/6 taper; at LOD 1 a 20-sided lathe, the facets at the flute pitch; LOD 2 10-sided),
`capital` (necking, echinus, abacus) → `anta-l/r` (pilasters ending the side walls) → `architrave` (two fasciae) →
`frieze` with `triglyph-*` (three glyphs as grooves at LOD 0) and plain metopes → `mutule-*` (with guttae at LOD 0) →
`cornice` → `pediment` (tympanum, raking cornices) → `roof` (slate at 22½°, behind the pediment). Walls of ashlar
(`wall-*`, joints at 0.45 m courses as relief per 0.8 **(chosen)**), two tall windows each side with architraves
**(chosen)**, the `door-l/r` (moving), `transom-grille`. Interior: hall `floor`, `ceiling` (flat), `teller-counter` (a long box
with a top, LOD 0-1). The frieze has no inscription: its signage zone is the blank architrave fascia over the door.

Reads as real: the temple front: four fat Doric columns, their swell and taper, on a stepped podium; the triglyph
rhythm with a column under every triglyph; the deep cornice shadow and the shallow pediment; the giant door in the dark
portico.
Reference photos: [Second Bank of the United States, front (Commons)](https://commons.wikimedia.org/wiki/File:Second_Bank_of_the_United_States_front.jpg)
(a Greek Doric bank front; ours is Roman Doric, so compare only column height over entablature height), [Doric order schematic elevation (Commons)](https://commons.wikimedia.org/wiki/File:Doric-order-schematic-elevation.tif)
(the order's parts), [Commercial Bank and Trust Company, Bowling Green, OH (Commons)](https://commons.wikimedia.org/wiki/File:Commercial_Bank_and_Trust_Company_Building,_Main_Street,_Bowling_Green,_OH_-_52393511756.jpg)
(a small-town bank portico).
Params: `D` (0.7-1.1, everything follows), `door`. Slots: stone, slate, brass (doors, dark), glass, plaster, concrete.
Motion: door leaves.

### 1.10 office-tower: glass curtain-wall tower

| | Value | Source |
| --- | --- | --- |
| Grid | planning grid **1.5 x 1.5 m**; column grids 7.5, 9.0, 10.5, 12.0, 15.0 m | BCO Guide to Specification 2014 and 2019, as compared by Gardiner & Theobald (primary sheet of the BCO's figures; the guide itself is members only) |
| Clear height | 2.6-2.8 m (new build) | same |
| Plan depth | window to core 6-13.5 m (deep plan) | same |
| Floor to floor | 3.9 m | CTBUH Height Calculator's office formula (**snippet**, third-party copy); offices 3.9-4.6 m (Wikipedia, Storey) |
| Curtain wall | 2½ in (63.5 mm) sightline, 6 or 7½ in (152.4 / 190.5 mm) deep | Kawneer 1600 Wall System 3 architectural manual (maker, sizes only) |
| Our tower | 30.0 x 30.0 m (20 modules), core 12.0 x 12.0 m (window to core 9.0), columns on a 7.5 m grid set 0.6 m in from the glass, lobby 6.0 m, 19 floors of 3.9, roof plant screen 4.5 m **(chosen within)** → 84.6 m | |
| Floor build-up | slab 0.30 + raised floor 0.15 + clear 2.70 + ceiling void 0.75 = 3.90 **(chosen within BCO)** | BCO |
| Bands | vision glass from the raised floor to the ceiling (2.85 m), spandrel 1.05 m (shadow-box panel) | from the build-up |

Parts as built: `slab-0..20` (concrete) on `column-*` (merged per floor ring) round the `core` (concrete box with the lift
doors' recesses at LOD 0); `ceiling-*` (white, one per floor); curtain wall per face: `mullions-<face>` (20 continuous
verticals, 63.5 x 190.5, one merged object a face), `transoms-<face>` (two a floor, merged a face), `vision-<face>`
(`glass-tint`, one pane a module a floor at LOD 0, merged a face), `spandrel-<face>` (`steel-dark`); the lobby: full-height
glass with a deeper transom line at 3.0 m **(chosen)**, `entrance` door pair (moving) under a `canopy` (glass on steel
arms); `roof-slab`, the wall run up 1.1 m as a parapet, `plant-screen` (aluminium louvres at LOD 0, set back 1.5 m).
Interior as 0.6. Merging per face is meant to keep the run short (the warehouse's lesson); measured in phase 2.

Reads as real: an even 1.5 m grid of thin mullions, the floor lines as dark spandrel bands every 3.9 m, the taller lobby
at the base, a crown (the plant screen); through the glass, white ceilings, slab edges, columns and a solid core, so the
tower has depth and is not a mirror.
Reference photos: [Performance Court at 150 Elgin, Ottawa (Commons)](https://commons.wikimedia.org/wiki/File:Performance_Court_at_150_Elgin.jpg)
(21 storeys, glass curtain wall: floor bands over module width), [Infinity tower I curtain wall (Commons)](https://commons.wikimedia.org/wiki/File:The_Infinity_(300_Spear_Street)_tower_I_under_construction_and_its_curtainwall_glass_facade_March_2008.JPG)
(mullions and slabs seen through the glass).
Params: `floors` (6-40), `plan` (24-45 m in 1.5 m modules), `glassColor`. Slots: glass-tint, steel-dark, aluminium,
concrete, plaster (ceilings), glass (lobby). Motion: lobby doors.

### 1.11 office-tower-deco: art-deco setback tower

| | Value | Source |
| --- | --- | --- |
| Setbacks | in a "two times" height district no building above twice the street's width, but for each foot it sets back from the street line, 4 ft are added to the limit | NYC Building Zone Resolution 1916, height districts, clause (d) (primary; nyc.gov scan) |
| Tower | a tower of any height over a quarter of the lot | Skyscraper Museum on the 1916 resolution (**snippet**) |
| Ours | lot 36.0 x 36.0 m (24 modules), street 60 ft (18.29 m) **(chosen)** → limit at the street line 36.58 m: lobby 6.0 + 7 floors of 3.9 = 33.3, parapet to 34.4; then setbacks of 3.0 m all round (each adds 12.0 m to the limit): 3 floors to 45.0 (parapet 46.1 ≤ 48.58), 3 more to 56.7 (57.8 ≤ 60.58); the third setback leaves a tower 18.0 x 18.0 m (25% of the lot, no limit) of 8 floors to 87.9; a stepped crown of two tiers and a finial **(chosen)**: about 98 m, 22 floors | |
| Facade | stone piers at each 1.5 m module, continuous up each step; windows and spandrels recessed 150 mm between them, spandrels in dark metal with a chevron relief at LOD 0 **(chosen)** | grid as 1.10 |

Parts: as 1.10 for slabs, columns, core, ceilings; per face per step `piers-*` (merged), `spandrel-*`, `window-*` (steel
casements in the recess, `glass`), `coping-*` at each setback, the `crown` tiers and `finial`, an entrance with a tall
stone portal and bronze doors (moving).
Reads as real: the wedding-cake massing: a flat street wall, then the steps, then the tower; unbroken vertical stone piers
that make it look taller; dark recessed spandrels; a crown that ends the piers.
Reference photos: [120 Wall Street from Pier 11 (Commons)](https://commons.wikimedia.org/wiki/File:120_Wall_Street_from_Pier_11_(7236953458).jpg)
(setbacks on three sides: step height over step depth), the Commons category
[Art Deco architecture in Manhattan](https://commons.wikimedia.org/wiki/Category:Art_Deco_architecture_in_Manhattan).
Slots: stone, steel-dark, brass, glass, concrete, plaster.

### 1.12 office-tower-brutalist: precast concrete tower

Plan, floors and core as 1.10 (30 x 30 m, 1.5 m grid, 3.9 m floors). **(chosen)**: one precast window unit a module a floor
(1.5 x 3.9 m) with a 0.45 m deep splayed reveal round a window 1.0 x 2.2 m, a chunky sill; the ground floor recessed 3.0 m
behind exposed columns (pilotis) with a glazed lobby; a solid concrete crown floor (plant). Units merged per face per floor.
Reads as real: the deep, repeated shadow of the window units; the heavy crown and the open base; board-marked concrete is
a texture (later).
Reference photos: [Strom Thurmond Federal Building, Columbia, SC (Commons)](https://commons.wikimedia.org/wiki/File:Strom_Thurmond_Federal_Building_and_United_States_Courthouse,_Assembly_Street_and_Laurel_Street,_Columbia,_SC_-_53395917128.jpg)
(panel depth over module width), [CBR Building, Brussels (Commons)](https://commons.wikimedia.org/wiki/File:Exterior_of_the_CBR_building_in_Brussels.jpg)
(precast modules).
Slots: concrete, glass, steel-dark, plaster.

## 2. The street test (`town/town.mjs`, id `town`, LOD 0 only)

Like the test castle: the set's terrace pieces and the set 3 furniture placed with `b.place` on the 1 m grid, checked as
one model (`node demos/props-set/run.mjs town`). Every placement's `move` is a whole number of metres (the builder throws
otherwise).

Layout (front +z; the building line is z = 0; the pavement is z 0 to 3.5 **(chosen: Reading SPD asks 3 m clear where
footfall is high, 2 m elsewhere)**; y = 0 is the pavement: no kerb or road, that is the roads set's work):

| Plot (x) | Piece | Placement |
| --- | --- | --- |
| -15 to -9 | `shop-corner`, corner at -x (a side street beyond) | move [-12, 0, -5] |
| -9 to -3 | `shop`, variant bakery | move [-6, 0, -5] |
| -3 to 3 | `shop`, variant pharmacy | move [0, 0, -5] |
| 3 to 11 | `pub`, corner at +x | move [7, 0, -6] |
| 19 to 33 | `bank` (detached, across the side street x 11-19) | its steps' front edge on z = 0 |
| pavement | `bus-shelter` at x -6, `bike-rack` x 2, `bollard` x 9 and 10, `street-name-sign` x 11.5, `mailbox` x -1 | in the kerb zone z 2.5-3.5 (chosen) |

Checks (pass marks):
- **Party walls join**: at x = -9, -3 and 3, a 0.5 mm slice each side of the plot line from y = 0.001 to the eaves, the
  building's depth: both sides' parts fill the same section, areas equal within 1% and equal to the party wall's face
  (the shorter unit's depth x the eaves height: the halves have no openings) ±1%. The same above the eaves for the roofs
  (both roof sections meet: areas equal within 1%) and for the chimney half-stacks (equal within 1%).
- **Eaves and storey lines continue**: the four units' eaves cornices, string courses and fascia tops at equal heights
  (±1 mm), from their landmarks.
- **Nothing clashes**: every pair of parts from different buildings whose boxes overlap is intersected for real; each must
  only touch (< 1 mm³ or thinner than 0.01 mm). The neighbours' party halves, roofs, cornices and stacks are declared
  `touches`. Contacts of every placed piece as in its own run (they come with `b.place`).
- **Entrances face the street**: for each building, its entrance door leaf lies within 1.5 m behind the building line
  (z in [-1.5, 0]) and swings inward (its pivot's z < its leaf's front face); a clear probe 1.2 x 2.1 x 1.0 m in front of
  each entrance on the pavement touches nothing.
- **Pavement clear**: a 2.0 m wide, 2.3 m tall corridor along the whole street at z 0.35-2.35 is clear (2 m: Reading), with
  every shop's blind out (a pose, `blind: 1`), and every blind's lowest point ≥ 2.4 m (Reading).
- **Furniture stands on the pavement** (min y = 0 each) inside the kerb zone, and none blocks a door probe.
- Motion of the buildings' doors is checked in each building's own run; the street test clears the merged motion list
  (`b.checks.motion = []`, a line in its own builder with the reason) because a door against its own frame in a 60-building
  union adds hours and nothing new.

Run-time budget: the four terrace units at LOD 0 are about 250k triangles and 1500 parts; the bank 60k. Expected 5-10 min
(the warehouse took 7). If it passes 15 min, the bank leaves the street test (it joins nothing).

## 3. Checks and pass marks (all of set 1's, plus)

On every asset: envelope (±2 mm of the measured LOD 0 envelope once the spec size is met; ±5 mm on the towers); stands on
y = 0; centred (or `originPart: 'slab'` for the terrace types); contacts ±0.1 mm; no unexpected overlaps; touching pairs
intersect for real under 1 mm³; closed and outward; validate; budgets and ratios per level; LOD bounds within 1 px at the
switch distance; the same slots at every level (declared drops only); export one mesh per slot plus the moving parts.

| Asset | Check | Pass mark |
| --- | --- | --- |
| shop, shop-corner, pub | plot width between the party walls' outer faces | 6000 (8000) ±1 mm |
| | half party wall | 107.5 ±0.5 mm |
| | storey lines: floor 150, first floor 4150, second 7150, eaves 10150 | ±1 mm |
| | stallriser 600; fascia 600; each ≤ 20% of the shopfront height (4000) | ±1 mm; ratio |
| | pilaster 200 wide; display glass set back ≥ 102 from the building line | ±1 mm; ≥ |
| | door leaf 914 x 2134; clear width at 90° ≥ 815; threshold ≤ 13; bottom panel's top level with the cill | ±1 mm |
| | first-floor sills above the fascia top | > 0 |
| | sashes set back 102 behind the brick face; the box frame hidden behind the reveal (its outer face behind the face by ≥ 50) | ±1 mm |
| | window heights fall each storey up | h1 > h2 |
| | eaves cornice 1/30 of the eaves height | 338 ±2 mm |
| | blind out: lowest point ≥ 2400, width = fascia width; sign board bottom ≥ 2600 | ≥; ±1 mm |
| | chimney top ≥ ridge + 610 | ≥ |
| | tiles: a copy one plot along (`b.tile`, step 6.0 or 8.0) only touches (party halves meet) | < 1 mm³ or < 0.01 mm thick |
| | doors (shop, side, back) turn 30/60/90° clear; lower sashes slide 0.3/0.6/0.7 clear | clear |
| saloon | the kit fit check (every kit piece touches what holds it; no shared volume) | 0 clashes |
| | false front top over the roof's ridge cap | ≥ 300 mm |
| | floor at 450; eaves 6450; balcony guard 1067 | ±1 mm |
| | batwing leaves 600 x 1200, bottom at 800 over the ground (0.45 + 0.35); turn ±30/60/90 clear | ±1 mm; clear |
| gas-station | clearance from the forecourt top to the fascia's bottom and to the deck | ≥ 4724 (fascia), ±1 mm |
| | fascia height | 1219 ±1 mm |
| | canopy out to out | 17323 x 14884 ±2 mm |
| | column centres 9754 (x) and 7315 (z) | ±1 mm |
| | each dispenser wholly under the deck's footprint; columns touch no pump part | yes; touch only |
| | a car probe 2.0 x 1.6 x 5.0 m beside each island side (fuelling position) is clear; a 4.1 m (13'-6") tall truck probe along each lane is clear of the canopy | clear |
| church | nave inside 15392 x 5486; chancel 8992 x 5029; tower inside 3505 square | ±2 mm |
| | tower: 2 stages; battlement top 17000; diagonal buttresses at the west angles (count 2) | ±2 mm; count |
| | arches two-centred: each window's apex = springing + 0.866 x span (an equilateral arch, chosen) | ±2 mm |
| | south door turns 30/60/90 clear | clear |
| mansion | 16459 x 10668 (walls) | ±2 mm |
| | 5 bays; panes 12½ x 21, 12½ x 20, 12½ x 19 in (glass sizes) and counts 12/12/9 | ±1 mm; count |
| | principal window height / width | 2.16 ±0.02 |
| | piers equal | ±1 mm |
| | cornice 1/30 of the eaves height | 375 ±2 mm |
| | front door 1219 x 2438 | ±1 mm |
| | sashes 102 behind the face | ±1 mm |
| | steps: risers equal ≤ 196.9; door on the centre axis | ±0.5 mm |
| bank | column 8 D (7200) with base and capital 450 each; upper diameter 5/6 D (750) | ±1 mm |
| | entablature 2 D (1800): 450 / 675 / 675; cornice projection 900 | ±1 mm |
| | triglyphs 450 wide on 1125 centres; every column axis under a triglyph axis | ±1 mm |
| | pediment slope | 22.5° ±0.1° |
| | step risers equal ≤ 178 | ±0.5 mm |
| office towers | module 1500; mullion 63.5 x 190.5 | ±0.5 mm |
| | floor to floor 3900; clear height (raised floor to ceiling) 2700 within 2600-2800 | ±1 mm |
| | window to core 9000 within 6000-13500 | ±1 mm |
| | counts: floors, modules a face | count |
| deco | each tier's top (parapet included) ≤ 36576 + 4 x its setback from the street line; tower area ≤ 25% of the lot | ≤ |
| villa-modern | storeys 3300 / 3000; guard 1067; kit balcony's contacts | ±1 mm |
| | the cantilever: 2000 over the terrace, nothing under it but the door recess | ±1 mm; clear probe |
| all | lower sashes, doors and sliding panels at their poses: no clash | clear |

Every check is shown to fail on a planted fault before it is trusted (review.md): a party half 5 mm short, a window 5 mm
off its sill line, a triglyph 5 mm off its column, a pump 5 mm into a column.

Review views (GPU host, never software rendering): the 6 orthographic views, front and rear 3/4 at eye height (1.7 m at
15 m), a city-builder view (40 m up, 45°), an open-world street view (1.7 m eye height across a 12 m street); close-ups
(4x) of a shopfront's consoles, cornice and fascia ends, a sash in its reveal with sill and arch, a party wall line with the
stacks over it, the pub corner, the saloon's false front over its gable, a canopy column on its pad beside a pump, the
church tower's parapet and buttress, the mansion doorcase, the bank's triglyphs over a capital, a curtain-wall corner;
each building beside its reference photos in the photo's own (solved) camera; LOD 0/1/2 side by side at the switch
distances.

## 4. LOD budgets and switch distances (to measure)

| Asset | diag (m) | LOD 1 at | LOD 2 at | LOD 0 | LOD 1 | LOD 2 | What reduces |
| --- | --- | --- | --- | --- | --- | --- | --- |
| shop | 19.4 | 58 m (50 mm/px) | 175 m (151 mm/px) | 45k | 14k | 4k | brick bed joints (75: 1.5 px) flat at 1; slate courses (200: 4 px) coarse at 1, flat at 2 (1.3 px); glazing bars, modillions at 1; cornice profile to 3 steps at 1, a box at 2; counter at 2 |
| shop-corner | 19.5 | 59 m | 176 m | 55k | 17k | 5k | as shop |
| pub | 20.2 | 61 m | 182 m | 70k | 20k | 6k | as shop; lanterns kept (led), their cages simplify; window pediments a box at 2 |
| saloon | 18.4 | 55 m | 165 m | 35k | 10k | 3k | kit pieces at their levels (siding flat at 1); boardwalk boards one plane at 2 (gaps 1 px); brackets at 2 |
| gas-station | 34.2 | 103 m (89 mm/px) | 308 m (266 mm/px) | 40k | 12k | 3k | pumps at their levels; deck ribs at 1; purlins at 2 (behind the deck); shelves at 2 |
| church | 37.5 (spire 44.3) | 113 m (97 mm/px) | 338 m (291 mm/px) | 60k | 15k | 4k | tracery and gargoyles at 1 (window = arched opening, mullion, glass); tile courses flat at 1 (150: 1.5 px); merlons kept (600: 2 px at 2, silhouette); trusses at 2 |
| mansion | 26.0 | 78 m (67 mm/px) | 234 m (202 mm/px) | 60k | 18k | 5k | bars (22) and modillions at 1; quoins (300: 4.5 px at 1, 1.5 at 2) kept at 1, flat at 2 (their colour stays: stone faces flush in the wall); fanlight bars at 1 |
| villa-modern | 23.4 | 70 m | 211 m | 25k | 8k | 2k | panel frames at 2 (glass panels merged); kit balcony at its levels |
| bank | 30.7 | 92 m (80 mm/px) | 277 m (239 mm/px) | 60k | 15k | 4k | flutes (141 pitch: 1.8 px) as 20 facets at 1, 10 at 2; guttae, glyph grooves at 1; triglyphs kept as blocks to 2 (2 px: the rhythm); mutules at 2 |
| office-tower | 94.6 | 284 m (245 mm/px) | 852 m (735 mm/px) | 40k | 12k | 3k | panes merged a face at 1; mullions (63.5: 0.26 px) kept at 1 as thin boxes (they set the grid's tone), gone at 2 (vision and spandrel bands stay: 3.9 m = 5 px); louvres a box at 1; ceilings at 2 |
| office-tower-deco | about 102 | 306 m | 918 m | 60k | 15k | 4k | piers (1.5 m: 5 px at 1, 1.6 at 2) kept at 1, at 2 the recess becomes a flat band at the mean plane; chevrons at 1 |
| office-tower-brutalist | 94.6 | 284 m | 852 m | 50k | 12k | 3k | reveal splays (0.45 deep) kept at 1; at 2 one recess a module (box cut) |

The LOD 0 figures are estimates; the ratios (≤ 0.5, ≤ 0.2) are the pass marks, and budgets are set from the measured
models in the as-built record. A tall tower switches later than its diagonal suggests (lod.md): the towers' distances are
checked against the 1 px rule in the GPU review and changed with `lodDistances` only if a pop shows.

## 5. Build order (phase 2)

1. `town/` helpers: `brick.mjs` (walls with bed-joint relief by level, openings with grown cutters, half party walls,
   gables), `sash.mjs` (box-sash window with bars, sill, arch, by size and panes), `shopfront.mjs` (the three bands,
   pilasters, consoles, cornice, lobby, doors, blind), `cornice.mjs` (moulded profiles by level), `classical.mjs` (Vignola's
   Doric in D), `tower.mjs` (slabs, core, curtain wall, piers, precast units, setbacks).
2. `shop` (with its tile check) → `shop-corner` → `pub` → the street test `town` (party walls proven early) → `saloon` →
   `gas-station` → `mansion` → `church` → `bank` → `office-tower` → `office-tower-deco` → `office-tower-brutalist` →
   `villa-modern`.
3. Per asset: blockout at true size, checks, form, detail, LODs, GPU sheets with numbers beside the reference photos, then
   the as-built record (section 9 of this file) and the catalog rows.

## 6. Needs from the shared tools

All backward compatible; no existing prop's output changes (to prove: hash every existing prop's GLBs before and after
the slot edit).

| Tool | Addition | Why | Size |
| --- | --- | --- | --- |
| lib.mjs | SLOTS `slate`, `clay-tile`, `glass-tint`, `glass-etched` inside `// town buildings (set 10)` | 0.7 | 4 lines |
| catalog.mjs | `--set town` (the rows, as each set adds), and rows for `meta.variants` (catalog.mjs has no variant export yet: each variant one more GLB set and manifest row) | catalog export (step 6 of the workflow), not needed to build or check | about 40 lines; can wait until the catalog step |
| scripts/sample-assets/facets.mjs (master) | facet values `style:georgian`, `style:victorian`, `style:art-deco`, `style:brutalist`, `style:modernist` (the list has none of them; `old-town`, `desert-western`, `new-york` cover the rest) | the catalog rows' tags | 1 line, at the catalog step, outside this worktree |

Not needed: changes to lib.mjs's Builder, run.mjs, `b.place`, any kit (set 2) or set 3 file. `probe` is imported read only
from castle/kit.mjs (set 5). Run time: the towers and the street test are the long runs; repeated parts are merged per
row or face before the checks (0.8), so no tool change is expected.

Other sets build in the same worktree at the same time: this set touches only its own 12 folders, `town/` and this spec,
and the one shared slot edit (inside its block).

## 7. Open questions for the user (my recommendation first; it is taken unless you say otherwise)

1. **Interiors.** (A) shells where glass shows: room shells behind glazed ground floors with one fitting each, floor and
   ceiling slabs behind every upper window, the towers' slabs, ceilings, columns and core (0.6); (B) closed shells with dark
   glass; (C) A plus furniture. **Recommend A**: a window must show depth, and furniture belongs to the interior set.
2. **Scope.** (A) all 12 rows, built in the order of section 5, so the weakest-sourced (brutalist, villa) come last; (B) 10
   rows: drop `office-tower-brutalist` and `villa-modern` (their looks rest on chosen numbers); (C) 8 rows: also drop
   `saloon` and `office-tower-deco`. **Recommend A**; if time runs short, B.
3. **Brick and stone relief.** (A) bed joints as 5 mm grooves at LOD 0, flat at the mean plane from LOD 1 (0.8); (B) every
   brick (beds and perpends) as geometry at LOD 0 (about 10x the wall triangles); (C) flat walls until the stack has
   textures. **Recommend A**: the coursing catches grazing light close up at little cost; bonds come with textures.
4. **Party walls.** (A) each unit builds its half of a one-brick party wall to the plot line; neighbours meet face to face;
   `ends` makes a full gable at a terrace end (0.4); (B) each unit has its own full side walls (double walls side by side:
   simpler, not how terraces are built). **Recommend A.**
5. **Canopy columns at the pumps.** (A) each column on its own 0.6 m pad butted to the end of set 3's island (the island
   line becomes 3.6 m, near AAFES's 12 ft), set 3 untouched; (B) a param on set 3's `fuel-pump` for a longer island holding a
   column (an edit to a done set); (C) columns between the islands on separate pads. **Recommend A.**
6. **The office towers.** (A) three folders sharing `town/tower.mjs` (catalog rows per look; catalog.mjs exports no variants
   yet); (B) one folder with `meta.variants`. **Recommend A.**
7. **The step at shop doors.** (A) the historic 150 mm step for the shop, corner shop and pub; level entrances (ADA) for the
   kiosk, the towers and the villa, and steps for the bank and the mansion as their types; (B) every entrance level (a
   modern accessible street). **Recommend A**: it is how these fronts were built; a `level` param can come later.
8. **The sash window.** (A) a helper in `town/` now, offered to the kit as a piece later (issues/open); (B) a new catalog
   row `sash-window` in this set. **Recommend A**: the kit's own rules (wall layers, origin) need a kit decision first.
9. **Church roofs.** (A) steep clay-tile roofs on nave and chancel (the common village look); (B) Twyford as surveyed: a
   tiled nave and a low-pitched lead chancel behind a parapet (adds a `lead` slot). **Recommend A**, with B as a later
   variant.

## 8. What I could not verify (say so in the build)

- Read and used (text checked): Benjamin's Practice of Architecture (1833) and American Builder's Companion (1827)
  (archive.org text), Ware's American Vignola (1904) (archive.org text), RCHME Buckinghamshire vol. 2, Twyford (BHO),
  AAFES Fuel System Standard Design (WBDG PDF), Reading Shopfront SPD 2022, Bradford Shopfront Design Guide 2007, Lewisham
  and Richmond shopfront guides (PDFs), NYC LPC Guidelines for Storefront Design, Virginia Main Street Design Guide 2025, the
  2010 ADA Standards (access-board.gov), the BCO 2014/2019 comparison sheet (Gardiner & Theobald), Kawneer 1600 Wall System
  3 manual (PDF), the 1916 NYC Zoning Resolution (nyc.gov scan, poor OCR), Wikipedia's List of Somerset towers, the
  mkheritage page on Towcester's tower.
- Seen only as search snippets, **not opened**: History Colorado's false-front page (403), the Skyscraper Museum on the
  1916 tower rule, the CTBUH height calculator's 3.9 m (a third-party copy), the Archello listing of the sliding doors (12 ft
  panels), the 1709 and 1774 London Building Acts' window rules (council leaflets), brick sizes (BDA guide via Taylor
  Maxwell, Wienerberger, Designing Buildings), canopy clearance caps in four municipal codes and a canopy maker's "14-16 ft".
- Could not open: loc.gov HABS pages (403: Kenmore's measured data pages), the Western Window Systems brochure (served as
  HTML), Vignola's 1562 translation (connection reset), the Wikimedia Commons API (rate-limited from here: the reference
  photo links are from search results, their pages not opened).
- No source found for: a village church tower's height (17 m chosen; to calibrate on the Twyford photos), nave pitch and
  wall thickness, shop plot depth and ground storey height, upper sash sizes on shops, pub plot and bays, saloon sizes beyond
  the kit's, kiosk size, canopy structure sizes, every villa size, the brutalist units, Doric flute count, mansion roof pitch
  and floor depths. These are **(chosen)** above.
- The gas-station grid (12'-5" + 24' + 12'-5" by 12'-5" + 3 x 32' + 12'-5") and the island orientation are my reading of
  the AAFES drawing's repeated dimensions (they add up to its 48'-10" x 120'-10"), not a labelled table.
- Kawneer's depth (6 or 7½ in) is listed under System 3 with a note about compatibility with Systems 1 and 2; I use 7½ in.
- No reference photo is calibrated yet (the skill's photo gate). The church (tower height, nave pitch) and the mansion
  (Kenmore's HABS view) gain the most from solved cameras; that is phase 2 work, with the numbers in the as-built record.

## 9. As built (phase 2, 2027-01-01)

Status: **built; gate 2 (run.mjs at every level and variant) on the phase 3 kernel recorded below; GPU review on the town
lane (ANGLE Metal) and photo comparisons (9.5) done in phase 3.** The phase 2 sheets came out of SwiftShader and are
superseded. Views: `render.sh` + `town-final.json` (in `tmp/props-set/town-render/`): the corner shop's 3/4 and back
views turned to its shopfront corner (`side: -1`); the 1.8 m figure placed per model 0.5 m off its footprint where it
stands in no camera's line of sight (views.py tests every view); tall models get a distance factor (`dist`) so the 3/4,
front and back views hold the whole object; the lane waits for its own views.json and a newer shots.tgz before fetching.

### 9.1 Triangles and results (run.mjs on the phase 3 kernel, ec3c4ce9 + the shared run.mjs of 2027-01-01, LOD 0 / 1 / 2)

| Asset (variant) | LOD 0 | LOD 1 | LOD 2 | run.mjs |
| --- | --- | --- | --- | --- |
| shop | 16288 | 5716 | 2764 | ALL PASS |
| shop/bakery | 17328 | 6292 | 3076 | ALL PASS |
| shop/pharmacy | 16516 | 5800 | 2800 | ALL PASS |
| shop-corner | 25184 | 7628 | 3604 | ALL PASS |
| shop-corner/bakery | 25776 | 7628 | 3604 | ALL PASS |
| shop-corner/pharmacy | 25184 | 7628 | 3604 | ALL PASS |
| shop-corner/right | 25190 | 7638 | 3618 | ALL PASS |
| pub | 28680 | 10250 | 4606 | ALL PASS |
| pub/tavern | 12584 | 5948 | 2432 | ALL PASS |
| saloon | 26182 | 11464 | 5204 | ALL PASS |
| gas-station | 13804 | 5196 | 2196 | ALL PASS |
| gas-station/rural | 6486 | 2452 | 1244 | ALL PASS |
| church | 12844 | 5848 | 2248 | ALL PASS |
| church/spire | 12616 | 5668 | 2068 | ALL PASS |
| church/chapel | 9760 | 4108 | 1612 | ALL PASS |
| mansion | 56034 | 16990 | 5966 | ALL PASS |
| villa-modern | 6152 | 1980 | 964 | ALL PASS |
| bank | 13680 | 4204 | 2124 | ALL PASS |
| office-tower | 91280 | 12868 | 3268 | ALL PASS |
| office-tower-deco | 88700 | 16388 | 3940 | ALL PASS |
| office-tower-brutalist | 133544 | 46504 | 4072 | ALL PASS |
| town (street test with the bank, LOD 0 only) | 104708 | - | - | ALL PASS |

Budgets are set from these measurements (LOD 1 ≤ 0.5 and LOD 2 ≤ 0.2 of LOD 0 are the pass marks; every row meets them).
The section 4 estimates were high for the terrace types (shop 16k against 45k: walls are prisms, not bricks) and low for
the towers (the glass tower 91k at LOD 0: its stick system has a pane, a spandrel and two transoms a module a floor).

### 9.2 How they are built (new shared helpers in `town/`)

- `common.mjs`: the part registry (`Parts`: farm's `Near` with by-design overlaps kept out of the touch list); brick
  walls as prisms of a grooved section (bed joints 5 mm x 10 mm every 75 mm at LOD 0, flat at the mean plane from LOD 1,
  courses built in by recesses in the section, no boolean); moulded profiles by level; `WallFrame` (a wall's local frame).
- `sash.mjs`: the box sash (question 8) by panes or by height: box frame behind a 102 mm nib, two sashes with bars, stone
  sill with drip, gauged flat arch with radial joints (LOD 0) and keystone; blind windows; the trim's share of the face
  kept across levels by widening the members (a `verify` row on each building).
- `shopfront.mjs`: the three bands (stallriser 600 with its cill, glazing, fascia 600), pilasters with consoles, the
  shopfront cornice with its lead.
- `plan.mjs`: roofs of equal pitch over any eave polygon (each eave plane clipped to the plan region where it is lowest:
  gables, hips, the splay's facet and the ridge come out of one rule); walls cut by the region above the roof; mitres;
  turned local frames; ridge and hip rolls.
- `terrace.mjs` (shop), `corner.mjs` (shop-corner, pub, tavern), `tower.mjs` (three towers, question 6).
- `terrace-checks.mjs`: every closed part's soundness (a union with a far cube keeps its volume: the guard against the
  kernel bug below), the envelope from the parts' own numbers, the budget.
- `town.mjs`: the street test (section 2).

### 9.3 Deviations from the spec, and why

- Street test: the origin is the pharmacy's plot centre (its slab), so the building line is z = +5 (run.mjs centres on a
  part); the pavement is 5 m wide, not 3.5, so the 1.6 m deep bus shelter stands in the kerb zone clear of the 2 m
  corridor; the street-name sign stands at x 12, not 11.5 (placements are whole metres). The bank stands detached at x 26 across the side
  street; a whole-metre move puts its steps' front 0.625 m behind the building line (checked), and its entrance check is
  the pavement in front of its steps (its door is behind the portico). The roof-section equality is checked at x = -9 and -3 only: the pub is 12 m deep with its roof behind a
  parapet, so its roof section cannot match the 10 m shop's at x = 3 (the party walls up to the eaves do match there).
- Party pilasters are halves (100 mm) meeting a neighbour's on the plot line (the 0.4 rule), a full 200 at a terrace end;
  the check reads 100.
- The corner shop's and the pub's street walls (front, splay, side) are one and a half bricks (the side is a second
  front, not a gable); the roof is hipped round the corner (an eave on every street face, so the cornice and gutter run
  unbroken round the splay). The corner shop has no blind and no hanging sign (the shop's parts; time). The side
  shopfront's stallrisers are 107.5 deep so the slab (the origin part) is centred on the plot.
- Pub: the surrounds stand on the wall's face (no pockets); the stone dressings are stucco (the pub's `stone` is its dark
  polished pilasters); the box gutter behind the parapet is not modelled (hidden).
- Saloon: the sign board is on the false front over the upper windows (between the storeys it would be under the porch
  roof); the hitch rail stays at every level (it sets the footprint's front edge); at LOD 2 the false front is one layer
  (the LOD rule; 9.4) and the kit window a stand-in (as the farm garage); the full doors fold back 165°, hung flush with
  the inside face.
- Corner shop: its general joinery is dark green (`#24402f`, spec 1.1's `general`); phase 2 had a dark red that read as
  the brick.
- Gas station: columns in `paint-white` (the fuel pump's `steel-paint` colour is its own); flush canopy lights become
  2 mm panels at LOD 2; the canopy's tie rods, the roof unit's curb, the inside gutters and the column plates go at LOD 2.
- Church: rubble walls in set 4's `rock` slot with ashlar dressings in `stone`; the plinth is a flush ashlar course (a
  projecting one clashed with every abutting wall); Y-tracery (two sub-arches) at LOD 0, no cusping; no trefoils in the
  belfry lights; no lucarnes on the spire; the labels and mullions go at LOD 2. The origin is the nave's floor.
- Mansion: the doorcase's entablature 0.22 and pediment 0.32 m (to clear the first-floor string course); the upper
  3-over-6 sashes slide 0.3 / 0.5 m (their shorter sashes); quoins stop at the string courses; flush strips of the
  blocks' mean length at LOD 2; lead (`steel-dark`) hip rolls.
- Bank: the raking cornices are plain bands (no profile); the origin is the podium's centre. The GPU review (phase 3)
  found the teller counter outside the hall, behind the back wall and floating at the floor's height (a coordinate left
  from before the podium was centred; no check covered it): it now stands 3.4 m in front of the back wall's inside face,
  with a contact on the podium and a landmark.
- Street test: one GLB has one colour per material slot, so the bakery's cream and the pharmacy's blue joinery (and the
  pub's dark stone) take the street's shared slot colours; per-building slot colours need the catalog (a shared-tool need).
- Towers: the inner columns and the ceilings go at LOD 2 (the brutalist pilotis stay); the deco tower's piers go at LOD 2
  (their 1.5 m rhythm is 1.6 px); the brutalist windows at LOD 2 are one glass band a floor (the 0.5 m fins are 0.7 px).
  The towers' perimeter columns are on about 7.5 m centres, 0.6 m in from the skin.
- Villa: the entrance is under the cantilever with no separate canopy (the cantilever is its canopy); the total height is
  6.9 m, not 7.4.
- The kit's window and balcony ship one level; at LOD 2 the saloon and the villa use stand-ins in their slots.
- Sash windows at LOD 2: one straight cut through the wall (no box frame at LOD 2), the ring one box less the pane.
- Corner types at LOD 2: the angle piers stand on the step (slab uncut), the lantern base, the sign's stay and strut, the
  shopfront lead and the door bays' 50 mm bars go (the bars' area in the head); the tavern's render sills and its
  clay rolls (the roof's colour, 0.1 m proud) go. The tavern's LOD 2 is 0.193 of LOD 0 (plain render at LOD 0).

### 9.4 Kernel bugs found in phase 2, fixed in phase 3 (repros in tmp/props-set/town-render/, not in git)

- `repro-multicut/`: one DIFFERENCE with several overlapping, turned cutters left an unsound mesh (closed and outward,
  but a later union changed its volume, 2.37 to 1.35 m³). On the phase 3 kernel (modelling-editor ec3c4ce9, manifold-3d
  4.0.0) it keeps its volume (2.36683 -> 2.36683). The phase 2 work-round, one cutter a boolean (`cut1` in corner.mjs
  and church.mjs), is taken out: each wall is cut by all its cutters in one boolean (`cutWith`). The soundness check on
  every closed part stays (a check, not a work-round).
- `repro-motion-union/`: the motion check's union of all other parts gave false clashes (the gas station's kiosk doors,
  the saloon's batwings at LOD 2, `shop-corner:right`'s side sashes at LOD 0: an INTERSECT with a 14-part union made a
  105 cm³ tetrahedron in an empty window opening). Fixed by manifold-3d 4.0.0: `shop-corner:right` passes unchanged, and
  the kiosk's storefront members are joined again (`storefront-frame`), as built. The saloon's one-layer false front at
  LOD 2 stays: it is also the LOD rule (the siding flat, the drywall a fifteenth of a pixel) and half the LOD 2 ratio.

### 9.5 Photo comparisons (phase 3, 2027-01-01)

Method (`tmp/props-set/town-render/photos/`, not in git: the photos, `cases/*.json` with the picked points, `solve.py`, the overlays and
`*-cam.json`): the camera solved with OpenCV (SQPnP + Levenberg-Marquardt, focal length searched over a 22-64° lens;
with a street photo's four facade corners the eye height 1.6 m picks the focal length), the model's LOD 0 triangles
projected with it for the outline IoU (inside the photo unit's plot columns where neighbours stand beside it), and the
spec's named lines (fascia, sills, heads, eaves) scored as the distance of the photo's line from the model's projected
line, in % of the facade's height. A four-corner fit makes the facade's outline match by construction: the IoU scores
the roofline and returns, the lines score the proportions. Held-back photos were scored once, after the fits, with no
change made from them. The GPU overlays: `photo-*` views rendered with each solved camera on the town lane.

| Asset | Photo (licence) | Fit rms | IoU | Feature lines (% of facade height) | Reading |
| --- | --- | --- | --- | --- | --- |
| shop | Struet, Brecon, the white unit (CC BY-SA 2.0) | 2.1 px | 0.914 | fascia top 0.7, cill 1.7, 1st sills 0.6, 1st heads 2.0, 2nd sills 2.6, 2nd heads 1.3 | storey and shopfront lines agree; the photo unit is one bay, the model two |
| shop (held back) | 41 High St, Chatham (CC BY-SA 4.0) | 13.3 px | 0.941 | shopfront cornice 0.8, cill 1.0, 1st sills 2.9, 2nd sills 3.6 | agrees: a 2-bay, 3-storey stucco shop |
| pub/tavern | The Bull, Shooters Hill (CC BY-SA 2.0), mirrored | 1.2 px | 0.664 | fascia top 6.5, 1st sills 1.9, 1st heads 4.9, side eaves 14.5, side sills 9.5 | front agrees; the Bull's fascia sits just under the sills (ours 1 m lower, the shop's storeys) and its corner is wider than our 1.5 m splay, so the side foreshortens differently |
| pub/tavern (held back) | Duke of Wellington, Bromley (CC BY-SA 2.0), mirrored | 32.7 px | 0.573 | fascia top 9.9, sill band 14.3 | poor: its front is six bays on a longer plot, ours four on 8 m |
| saloon | Kittitas, WA (CC BY 4.0) | 63.4 px | 0.838 | upper floor 6.3 | poor fit: the photo's front is about 1.25 x wider for its height than our 6 m front (a wider building, no porch) |
| saloon (held back) | Chesaw, WA (CC BY 3.0) | 22.9 px | 0.869 | side eaves 11.5 | the front's proportion agrees (0.77 wide per height, ours 0.74); Chesaw is one storey, its eaves lower; false front over the eaves 0.49 of the eaves height (Kittitas 0.28, ours 0.44) |
| mansion | Kenmore House (CC BY-SA 3.0), ground storey only | 1.7 px | 0.988 | ground heads 3.5, ground sills 8.1, jambs 0.9 / 0.3 | bay rhythm agrees (window height over pier 1.30 photo, 1.28 model); Kenmore's principal floor stands higher on a basement (sills 2.0 m over grade, ours 1.59) |
| church | Twyford from the south (CC BY-SA 2.0) | - | - | tower height | calibrated (below) |
| bank | Second Bank of the US (CC BY-SA 4.0) | - | - | column over entablature: photo 3.2, model 4.0 | as the spec expects: Greek Doric against Vignola's Roman 8 D : 2 D |

Church: the nave's length (16.9 m) and the tower's width (5.3 m) give the same scale in the photo (20 px/m at the
south face); the tower stands 238 px from the ground line to its merlons: **11.9 m**. The model's tower is changed from
17.0 (chosen in phase 1) to **12.0 m** to the battlements' top; its stage string, belfry lights, west window and
buttress set-offs scale with it. The nave eaves read 6.2 m (ours 6.0: kept). Twyford's nave roof is low-pitched (about
25°); ours stays 50° (question 9, approved), so the tower now stands 1.6 m over our nave ridge where Twyford's stands
about 4 m over its own: a choice for the person (a lower pitch, or keep).

Not usable or not done: Harrogate (a close-up of a curved glass shopfront under a canopy: no known points); Kenmore HABS
VA-305 (trees hide the house); Hexham forecourt (the fascia and the column stand at different depths and no plan size
is known); Performance Court (the curtain wall reads as continuous dark glass: no floor bands to measure); 120 Wall
Street and the CBR and Strom Thurmond buildings (oblique, several setbacks or panels, no plan sizes in the spec: not
measured); Chatham 37 (a mid-terrace front, not a corner unit; the Struet end unit is cut off by the frame); the villa's
photos (the spec asks only a look); Chesaw's side, Custer County, Bowling Green, Buc-ee's and the Doric schematic (not scored).

### 9.6 Planted faults (spec 7: each check must fail on a fault)

| Fault | Check that failed |
| --- | --- |
| a fuel pump 5 mm into its pad (gas-station) | no unexpected overlaps: 1 found |
| the shop's right party half 5 mm short of the plot line | plot width: 2995.00 against 3000.00 ±0.50 |
| the bank's triglyph centres 0.5 mm long each | triglyphs on 1¼ D centres: axes off by 5 mm |

The faults were hooks in the builders for one run each, then taken out.

### 9.7 Not done

- Photo comparisons for the towers, the gas station, the corner shop and the villa (9.5: no usable photo or no plan sizes).
- Interior plaster linings on the street walls of the corner types and the church; the church's aisles (a later param).
- catalog.mjs rows and facets (the parent's step).
