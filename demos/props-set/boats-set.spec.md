# Boats and ships (props set 12): spec

Eight craft and five pieces of deck gear for the inventory's Watercraft group (`sailing-ship` score 23, 9 genres;
`rowboat` 18; `fishing-boat`, `speedboat`, the boats of the marina and age-of-sail port layouts) and its Nautical props
(anchor, cannon, life ring). Built like sets 1 to 6 (demos/props-set: the modelling command API on the mesh kernel,
run.mjs checks, catalog.mjs export). Set id `boats`.

The truth is **measured offsets tables**, read online, never a hull sculpted by eye:
- the age of sail from David Steel, *The Shipwright's Vade-Mecum* (London, 1805): "Tables for forming the bodies" of a
  brig of 170 tons, a frigate of 36 guns and a coasting sloop of 60 tons, with the same book's table of dimensions and
  scantlings, and Steel's mast, yard and rigging rules (1797, 1806);
- the small craft from the Historic American Engineering Record (HAER, National Park Service, Library of Congress):
  laser-scanned or total-station lines with a table of offsets on the drawing, the data pages beside them.

Generic: each craft is a class (a 170-ton collier brig, a St. Lawrence skiff, a Columbia River bowpicker), no name,
no lettering, no logo. One exception, said here and in section 9: the runabout's only offsets are of one boat (a 1927
Baby Gar); the model takes its hull lines and nothing else (no name, badge, deck plate or Liberty engine label).

Every number has a source or is marked **(chosen)**. "Read" means I read the page, the PDF text or a page image at
readable resolution; "snippet" means a search summary only. Sources: section 8. Scratch notes and the downloaded
sheets: `/tmp/claude-0/s/766870173900/scratchpad/boats/` (notes-*.md; `dl/` holds the TIFF crops). **The transcribed
tables are in appendix A**: phase 2 copies them into `hull-kit/offsets.mjs` with the source of each table as a comment.

**Not in the set, and why.**
- *Galleon*: no offsets table found (Steel's tables start in the late 18th century). A later variant of the square-rig kit
  once a published 16th/17th-century body is found.
- *Viking longship*: HAER WA-216 "Nordic Spirit" (read) is a ~200-year-old Norwegian clinker boat with 1960s Volvo
  embellishments; its table's sheer and rabbet rows are constant (0-3-0, 0-2-0: mislabelled) and the sheet says the hull
  is twisted. Not usable as is (open question 7).
- *Kayak*: no free offsets table found. Guillemot's "Aleutesque" offsets (from Zimmerly's offsets of an 1845 Akun Island
  baidarka) ask not to be reproduced; Zimmerly's own tables were not found online (open question 3).
- *Open Canadian canoe*: WCHA forum (read): no original offsets of canvas or cedar-strip canoes are public. The HAER
  canoes found are a dugout (used) and a square-stern motor canoe (HAER MI-408: not the iconic shape).
- *Capstan*: brigs and sloops of the tables carry a **windlass** (Steel, scantlings, read); the capstan belongs to the
  frigate (barrel 1'10¼" only: not enough for a model yet).
- *Gandelow* (Shannon flat-bottomed working boat, offsets in text, Beautement 2015, read): a good flat-bottom later.

## 0. Rules for the whole set

### 0.1 Frame, origin, waterline
- Metres, y up, **bow toward +z**, the craft's left (port) is +x (lib.mjs convention: front +z, left +x).
- **Origin on the design waterline**: y = 0 is the design waterline (DWL) plane; x = 0 the centreline; z = 0 the middle of
  the hull's own bounds (`meta.originPart: 'hull'`, so a bowsprit or a boom does not move it). `meta.ground: false`
  (the min-y-on-the-ground row of run.mjs does not apply: the keel is under water).
- Where the source gives a waterline, it is used (brig and sloop: Steel's load draught; gillnetter: the painted WL;
  launch: the "Floating WL" drawn on HAER WA-180 sheet 2). Where it does not (skiff, canoe, runabout), the DWL is
  **solved**: the height at which the displaced volume of the outer skin equals a stated load (mass / water density:
  fresh water 1000 kg/m³ for the river craft, sea water 1025 for the rest). The loads are **(chosen)** and listed per
  craft; the solve is in JS (bisection on the lofted mesh) and checked by the kernel (section 5).
- A trimmed design waterline (the sloop: 7'0" forward, 9'0" aft) is made level by turning the whole craft about x
  before the origin is set; the turn is baked (`applyTransform`) before any measure (kernel bug: stale bounds).

### 0.2 The hull method (hull-kit, shared by all eight craft)
A new folder `hull-kit/` (like `rock-kit/`, no model in it): `hull-kit.mjs` (loft, shell, strakes, displacement),
`rig.mjs` (masts, spars, rope meshes, sails), `offsets.mjs` (appendix A as data). The hull is computed in JS and
brought in with the `import` command (OBJ), as `sack/sack.mjs` does.

1. **Parse** each table (ft-in-eighths; `+` adds 1/16 in; a leading `-` is below the datum) into metres, keyed by row:
   waterline half-breadths (y fixed), buttock heights (x fixed), sheer, chine, rabbet, keel, gunwale.
2. **Station section** (one half): gather the points of a station (keel/rabbet, buttock points, waterline points,
   chine, sheer) and order them from the keel to the sheer by their angle seen from the centreline point at sheer
   height (monotone for convex and moderately tumblehomed sections; a check fails if the ordered polyline crosses
   itself). Hard chines (runabout) split the section in two curves with a crease at the chine: the chine is a
   **feature line**, kept as a vertex row, never smoothed across.
3. **Fit and resample**: a monotone cubic (Fritsch–Carlson, craft.md) in girth through the ordered points, resampled
   to N points by girth; the feature points (rabbet, chine, wales' edges, sheer) are kept as exact vertex rows, so
   every station has the same N and the rings line up.
4. **Loft lengthwise**: for each girth row, a centripetal Catmull–Rom (lib `spline`) through the stations in (z, x, y),
   sampled at M sections. The ends close on the **stem and stern profiles**: the end entries of the table (sheer at
   stem / transom; Steel's stem height, rakes and sidings) plus the profile curve digitised from the lines sheet's
   orthographic sheer plan at its scale bar (a scaled orthographic drawing, not a photo; the digitised points go in
   offsets.mjs with the sheet and scale). A transom is its own closed panel from the transom offsets.
5. **Fairness, not fitting noise**: HAER lines are "drawn as is, not faired". The loft passes through the offsets;
   where a waterline or buttock then shows an inflection in the parallel middle body, that point is faired by at most
   its tolerance (section 5) and the change is written in "As built".
6. **Steel's bodies** are whole-moulded, not waterline tables. Each timber gives: the keel's upper rabbet; the length
   down each diagonal (a diagonal is the line from a point on the middle line at its "height up the middle line" to a
   point "on the base line" or "up the side line"; the hull point is that length along it); the main half-breadth,
   held vertical between the lower and upper heights of breadth; the top-timber half-breadth at its height
   (tumblehome); the topside line. These 7 to 9 points per timber are the section, then steps 3 and 4. Heights are from
   the upper edge of the rabbet of the keel; stations from the fore perpendicular (fore body) or the after
   perpendicular (after body), 76'3" apart for the brig, 52'0" for the sloop.
7. **Shell**: the outer skin, an inner skin offset by the plank thickness, a rim at the sheer: one closed solid
   (`hull`). The displacement solid (outer skin capped at the sheer) is a helper made only inside `b.verify`.
8. **Strakes and seams** follow lined-off planking: each station's girth from the rabbet to the sheer is divided in the
   same number of strakes (equal division at every station, **(chosen)**: the boatbuilder's lining-off), so plank lines
   converge at the ends and run fair. Lapstrake (skiff): each strake a closed band whose lower edge laps outside the one
   below (land 19 mm **(chosen)**, step = plank thickness): a shadow line at every land. Carvel: seams are 3 × 2 mm
   grooves at LOD 0 only **(chosen)**. Wales and rubbing strakes are proud bands on the same lines.

### 0.3 Rigs (rig.mjs: brig, frigate, sloop; the launch and runabout have none)
- Spars are lathes with their real taper (masts from the partners to the hounds, square heads; yards tapered from the
  slings to the arms), a **(chosen)** taper of 3/4 the given diameter at the ends unless Steel gives one.
- **Rake**: masts rake aft, **(chosen)**: fore 1°, main 3° (brig), sloop mast 2°; no source read gives a rule (section 9).
  Rake is applied by a turn about x at the partners and baked (stale-bounds bug) before measuring.
- Standing rigging (shrouds, stays, backstays, bowsprit shrouds and bobstays) and the main running lines (braces,
  halyards, sheets) are **rope meshes built in JS** (an n-sided tube along a polyline: straight for taut standing
  lines, a catenary for slack running lines **(chosen sag 1%)**), imported **grouped by function and side** (e.g.
  `shrouds-main-port`, `ratlines-main-port`) so the object count stays near 150, not 1500.
- Shrouds run from the masthead (round the head above the trestle-trees) to their deadeyes on the **channels**; their
  spread from the masthead is the "fan" that makes the ship read (section 2). Ratlines every 15 in **(chosen)**, seized
  to the shrouds.
- **Sails** are cambered closed solids 4 mm thick **(chosen; thin parts have thickness)**: a grid in the sail's own
  plane, displaced along its normal by a camber profile with the maximum draft at 45% of the chord from the luff
  (fore-and-aft sails) or at the middle (square sails), depth **10% of the chord (chosen)**; square sails belly forward
  from their yard and foot. Head, foot and leeches get a 25 mm bolt-rope as part of the sail mesh. Cloths (seams) are
  shallow ridges at LOD 0 only, 24 in apart **(chosen)**.
- **Poses** (`meta.poses`): `set` (default: sails set, yards square) and `furled` (sails as rolled bundles on top of
  their yards and booms, jibs stowed on the bowsprit). The pose changes sails only; spars and standing rigging stay.

### 0.4 Kernel bugs, planned around
- `join` misplaces rotated members: every turned part (raked masts, yards braced, guns at an angle) is baked with
  `applyTransform` before the export joins.
- No sweep follows a helix (rope lay is not modelled; ropes are JS meshes).
- Boolean cutters (gunports, scuppers, hawse holes, cockpit and hatch openings, the propeller aperture) are grown 2 mm
  past every face they share.
- `measure` bounds after a turn: applyTransform first (rake, trim, the rudder poses).
- Motion false clashes for face-to-face unions: moving parts (rudders, tillers, oars, the windlass) keep a 2 mm
  **(chosen)** gap to their hosts at the pivot; the pintles carry the contact.

### 0.5 Slots
Reused: `wood-raw`, `wood-end`, `rope`, `fabric-b` (sails: canvas override `#e2d6bb` **(chosen)**), `steel-dark`
(cast and wrought iron), `brass`, `paint-white`, `paint-red`, `door-paint` (per-model colour override), `glass`,
`plastic-orange`, `reflective`, `rubber`. New (lib.mjs, only inside `// boats and ships (set 12)`):

| Slot | Colour | Roughness | Metalness | For |
| --- | --- | --- | --- | --- |
| `tar` | `#1d1b18` | 0.6 | 0 | tarred wales, black topsides and bottoms of the age-of-sail hulls, the canoe's painted canvas |
| `rope-tarred` | `#2f2721` | 0.85 | 0 | standing rigging (tarred hemp); `rope` stays for running rigging |
| `paint-ochre` | `#b8862f` | 0.6 | 0 | the topside strake of the brig and frigate, the sloop's sheer strake |
| `wood-varnish` | `#6e3a1e` | 0.2 | 0 | varnished mahogany (runabout, skiff decks, launch brightwork) |
| `copper` | `#b06a3a` | 0.4 | 1 | copper sheathing (variant), oar tips, copper fastenings |
| `chrome` | `#d8dbde` | 0.12 | 1 | the runabout's and launch's plated fittings |
| `leather` | `#6a4a2c` | 0.7 | 0 | oar leathers, the parrels' leather (LOD 0 only, dropped with a stated reason) |

Colours are **(chosen)**. Sails use `fabric-b` with an override rather than a new slot (one word for one thing).

## 1. The craft

Ids are new folder ids (none exists in demos/props-set). Catalog names and facets in section 7.

### 1.1 brig: a collier brig of 170 tons (variants: `copper`, sails `set | furled`)

**Truth: Steel 1805, "Bodies of a brig collier of 170½ tons"** (archive.org `shipwrightsvade00steegoog`, PDF leaves
275-276, printed pp. 262-263; read at 500 dpi): 8 fore-body timbers (⊕ D F H K L M N) and 8 after-body timbers (4 to 22),
4 diagonals; appendix A.1. Principal dimensions (same book, "Table of the dimensions and scantlings", leaves 279-282,
323; read):

| | ft-in | m |
| --- | --- | --- |
| Length, stem to post at the wing transom (between perpendiculars) | 76-3 | 23.241 |
| Length extreme (taffrail to stem) | 83-0 | 25.298 |
| Keel for tonnage / tread of keel | 60-8 / 66-3 | 18.491 / 20.193 |
| Fore perpendicular to dead-flat ⊕ | 30-0 | 9.144 |
| Breadth moulded / extreme | 22-6 / 22-11 | 6.858 / 6.985 |
| Depth in hold | 10-0 | 3.048 |
| Load draught, afore and abaft | 10-9 / 10-9 | 3.277 (even keel) |
| Keel sided amidships / at the ends; deep; false keel | 1-0 / 0-9½; 0-11½; 0-3 | 0.305 / 0.241; 0.292; 0.076 |
| Stem: forepart above the rabbet of the keel; moulded; sided at head / keel | 20-1; 0-11; 0-10 / 0-9½ | 6.121; 0.279; 0.254 / 0.241 |
| Apron thick | 0-8 | 0.203 |
| Hawse holes, diameter after the pipes are let out (hawse pieces four a side) | 0-8 | 0.203 (one hole a side **(chosen)**) |
| Scuppers a side | three, 0-2 clear | 0.051 |
| Windlass: length; diameter middle / ends; abaft the foremast's centre; underside above deck | 14-10; 1-3½ / 0-11½; 2-0; 0-11 | 4.521; 0.394 / 0.292; 0.610; 0.279 |

Masts and spars by Steel's rules (*The Art of Making Masts, Yards…*, 1797, text read):
"BRIGS' MAIN-MASTS. The depth in the hold is added to the length and breadth, and one-half is the length of the main-mast".
Length = 76-3 (the deck: **(chosen)** the length between perpendiculars), breadth = 22-11 extreme:

| Spar | Rule (Steel 1797) | Length | Diameter (rule) |
| --- | --- | --- | --- |
| main mast | (L + B + D) / 2 | 16.637 m | 1 in per yard → 0.462 m |
| fore mast | 8/9 main | 14.788 | 9/10 of main → 0.416 |
| main topmast | 3/5 main mast | 9.982 | 1 in per yard of the fore topmast → 0.246 |
| fore topmast | 8/9 main topmast | 8.873 | 0.246 |
| main / fore topgallant mast | 1/2 topmast | 4.991 / 4.437 | 1 in per yard → 0.139 / 0.123 |
| bowsprit | 3/5 main mast | 9.982 | 50 guns and under: as the main mast → 0.462 |
| jib boom | the flying jib boom's 5/7 of the bowsprit **(chosen for the one boom)** | 7.130 | 7/8 in per yard → 0.173 |
| (main yard: basis only) | 8/9 main mast | 14.788 | — |
| fore yard | 7/8 main yard | 12.940 | 7/10 in per yard → 0.252 |
| main / fore topsail yard | 5/7 main yard; fore 7/8 of it | 10.563 / 9.243 | 5/8 in per yard → 0.183 / 0.160 |
| cross-jack yard (main, no course) | = fore topsail yard | 9.243 | 0.160 |
| main / fore topgallant yard | 3/5 of the topsail yards | 6.338 / 5.546 | 6/10 in per yard → 0.106 / 0.092 |
| main boom (brig's boom mainsail) | driver boom = main topsail yard | 10.563 | = fore topsail yard → 0.160 |
| main gaff | 5/8 of the boom | 6.602 | = boom → 0.160 |
| mastheads (head + hounds) | 6 in per yard of the mast; hounds 7/15 of it | main 2.773 (head 1.479); fore 2.465 (head 1.314) | — |
| tops | breadth 1/3 of the topmast, fore-and-aft 3/4 of the breadth; hole 2/5 × 13/14 | main 3.327 × 2.496; fore 2.958 × 2.218 | — |

Mast positions (Vade-Mecum, text p. ~170, read): "For Brigs … in full vessels, as the Colliers … [the fore-mast] about
one-seventh [of the length between perpendiculars abaft the foremost perpendicular]. The mainmast to be three-fifths":
fore mast at 3.320 m, main mast at 13.945 m abaft the fore perpendicular. Rig (Steel, *Art of Rigging*, 1806, read):
"The rigging of a brig is little different from the fore and main masts of a ship … They carry no main-yard, but a
cross-jack yard"; a boom mainsail on the main mast; "Brigs have four pair of shrouds forward"; the brig rigging table
(leaf 215): shrouds cabled 5 in round (Ø 40 mm), dead-eyes 8 in (Ø 0.203 m), 8 in number (4 a side), stay 7½ in
(Ø 61 mm), ratlines 1 in (Ø 8 mm). Sails: fore course, fore topsail, fore topgallant; main (boom) mainsail, main
topsail, main topgallant; fore topmast staysail, jib **(the staysails chosen as the usual set)**.

**Parts as built** (each on the one below or beside it):
- `keel` (sided 0.305 → 0.241 m at the ends, deep 0.292, with the false keel 0.076 under it), `stem` (moulded 0.279,
  sided 0.254 → 0.241, its forepart 6.121 m above the rabbet), `apron` inside it, `sternpost`; the `hull` shell on the
  keel's rabbet (touches), the planking lined off in strakes with seams; `wale-*` (the main wales and the channel wale,
  proud bands; their thickness and heights from the scantlings, leaves 290-293, phase 2 reads them), the ochre topside
  strake, the black (tar) bottom; `deck` (cambered, planked), `bulwark` with `rail` and stanchions, `scupper-*` (three a
  side, Ø 0.051, cut), `hawse-*` (Ø 0.203 holes through the bow, cut), `cathead-*`, `channel-fore-*`, `channel-main-*`
  (boards on the hull side at the wale, chain-plates down to the wale), `deadeye-*` (Ø 0.203) on the chain-plates.
- Deck gear: `windlass` (sub-model 1.12, its sizes from this table, 0.610 m abaft the foremast), `pump-*` beside the main
  mast, `hatch-*` with coamings, `galley-stack`, a `tiller` on the rudder head **(chosen: Steel's table gives a tiller
  entry; a wheel is a variant)**, `rudder` on pintles and gudgeons (a moving part, ±35° **(chosen)**), the `bowsprit`
  stepped against the windlass bitts (Steel's knight-heads: squared 0'10½" at the head, read), its `bobstay` and
  `bowsprit-shroud-*`.
- Masts: `fore-mast` and `main-mast` stepped on the keelson through the deck (allowed overlap at the partners: a hole),
  `trestle-trees` and `crosstrees`, `top-*` (platforms with their lubber's hole), `cap-*`, `topmast-*`, `topgallant-*`,
  `yard-*` slung at the slings (touching the mast through their parrels), `boom` and `gaff` on the main mast (jaws),
  `jib-boom`; the rope groups (0.3); `sail-*` per pose.
- Stern: square tuck with the wing transom (Steel's sternpost and wing transom heights, leaves 283-288, phase 2 reads
  them), three stern lights **(chosen)**, a plain billet head at the stem **(chosen: a collier carries no figure)**.

**What makes it read as a brig at a glance** (the GPU review checks each):
1. The **sheer**: rising toward both ends, more forward (the top-timber line: 16'4" at dead-flat, 17'8" at N forward,
   18'9½" at 22 aft): a gentle hog-free curve, never straight.
2. **Tumblehome**: the top-timber half-breadth (10'6") is 9 in inside the main half-breadth (11'3") at dead-flat: the
   sides fall in above the wales; the **full, bluff bow** of a collier (half-breadth still 8'1" at N, 4'5" from the
   perpendicular) and a finer **run** aft (diagonals shorten fast after timber 16).
3. The black **wales** and the ochre strake running fair with the sheer, converging at the stem and the tuck.
4. Two **raked masts** of nearly equal height (fore 8/9 of main), the mainmast just abaft the middle (3/5); the
   **main boom** reaching past the taffrail; square sails on both masts and **no main course** (the cross-jack yard
   bare): this is what separates a brig from a snow or a ship.
5. The **shroud fan**: four shrouds a side from each masthead spreading down to the channels, with ratlines; the
   topmast shrouds landing on the tops' edges (futtock shrouds under them); the stays running forward to the bowsprit.
6. **Camber**: square sails bellied forward, the boom mainsail and jibs with their draft forward of mid-chord.
7. Details at real size: 0.203 m deadeyes, 0.462 m mainmast at the partners, 8 in hawse holes, the windlass 4.5 m long.

**Reference images** (for the GPU review; compare the ratios below, solved camera only for photos):
- RMG NPD0931, *Unnamed 76ft Brig (circa 1805)*, sheer, body and half-breadth plans, 144 tons
  (https://www.rmg.co.uk/collections/objects/rmgc-object-531946, read): same length class. Compare: length on deck /
  moulded breadth 3.39; depth of hold / breadth 0.44; sheer rise forward ÷ aft.
- RMG ZAZ4648, *Sail plan for 18-gun Brigs*, 1:19.2, with a table of masts and yards
  (https://www.rmg.co.uk/collections/objects/rmgc-object-84439, read; 20th-century drawing): compare main truck height
  over the waterline / length (≈ 1.15 here), fore yard / breadth (1.85), the brig sail layout.
- Steel, *Art of Rigging* (1806), plate 10 "Snow, brig, bilander and ketch" (listed in its contents, read; the plate
  itself not yet viewed).

**Params**: `sails: set | furled` (pose), `copper: false | true` (copper sheathing to the load line: the bottom in
`copper`), `steering: tiller | wheel`, `seed` (only: sail fullness ±1%, the yards' bracing within ±2°, never the size).
**Slots**: `wood-raw` (deck, spars, oak weathered override), `wood-end`, `tar`, `paint-ochre`, `paint-white`
(the stern lights' frames **(chosen)**), `steel-dark`, `rope-tarred`, `rope`, `fabric-b`, `glass`, `copper` (variant).
**Waterline and origin**: DWL at 10'9" draught over the bottom of the false keel, i.e. 9'6½" (2.908 m) above the upper
edge of the rabbet (keel 0'11½" + false keel 0'3" taken off) **(derivation; the rabbet is taken as the keel's top)**.
Even keel (no trim).

### 1.2 frigate: a 36-gun frigate of 877 tons (same kit; variant `sails`)

**Truth: Steel 1805, "Bodies of the frigate of 36 guns and 877 tons"** (leaves 271-272, printed pp. 258-259, read at
400 dpi): fore-body timbers ⊕ C G L P T W X, after-body 7 to 30, six diagonals, plus the lengths of the lower and upper
breadth sweeps and the rising line (the frigate is whole-moulded by sweeps: the sweeps' radii are given and used as
the arcs between the diagonal points). Appendix A.2 holds what was transcribed (diagonals and the end timbers); phase 2
transcribes every cell from the same renders first (`dl/vp/f-271.png`, `f-272.png`, or a fresh 400-dpi render of the
leaves) and checks each column's main half-breadth against the moulded breadth.

| | ft-in | m |
| --- | --- | --- |
| Length on the gun deck (rabbet to rabbet) | 137-0 | 41.758 |
| Length extreme | 161-9 | 49.301 |
| Breadth moulded / extreme | 37-6 / 38-2 | 11.430 / 11.633 |
| Depth in hold | 13-4 | 4.064 |
| Load draught afore / abaft | 17-4 / 18-4 | 5.283 / 5.588 (trim by the stern) |
| Lower ports above water amidships | 7-8 | 2.337 |
| Main jear capstan barrel / abaft the main mast | 1-10¼ / 21-0 | 0.565 / 6.401 |

Rig: ship rig (three masts) by Steel's ship rules above: main mast (gun deck + extreme breadth)/2 = 87.58 ft
(26.695 m); fore 8/9; mizen 5/6 of the main for "forty-four guns to twenty"; topmasts 3/5, topgallants 1/2; yards as
1.1 with a main course; masts of 44 to 32 guns 9/10 in per yard. Positions (Vade-Mecum, read): fore mast 1/9 of the
length abaft the fore perpendicular (navy), main 5/9, mizen 4/26 of the length afore the after perpendicular
("in smaller ships, as frigates").

Parts: as the brig, plus the gun deck's ports (26 on the main deck **(chosen from the 36-gun rate: 26 × 18-pdr and 10
on the quarterdeck and forecastle; no source read gives the split)**) with port lids, `ship-cannon` sub-models (1.11)
at every port, quarterdeck and forecastle, the capstan **(barrel from the table; the drumhead chosen)**, stern
galleries kept plain **(chosen)**. Budget section 4. Reads as a frigate by: one continuous row of ports along the side
(at 7'8" over the water), the trim by the stern, three masts with the mizen gaff sail, the beam-to-length 3.6.

Reference images: RMG ship plans of 36-gun frigates (to be picked in phase 2 from RMG's "Lines" type; none opened
yet), plus the same brig sail plan for the rig's fan. Waterline: Steel's 17'4" / 18'4" draught, trim baked level
(0.1). Slots as 1.1 plus `steel-dark` guns.

### 1.3 coasting-sloop: a coasting sloop of 60 tons (gaff main, square topsails; `sails`)

**Truth: Steel 1805, "Bodies of a coasting sloop of 60 tons"** (leaves 277-278, printed pp. 264-265, read): fore-body
timbers ⊕ A C E F G, after-body 2 to 13, five diagonals, plus the rising line and the lower edge of the stem's rabbet;
appendix A.3. Dimensions (leaves 279-282, 323, read):

| | ft-in | m |
| --- | --- | --- |
| Length between perpendiculars / extreme | 52-0 / 56-1 | 15.850 / 17.094 |
| Keel for tonnage / tread | 40-6 / 44-6 | 12.344 / 13.564 |
| Fore perpendicular to dead-flat | 19-5 | 5.918 |
| Breadth moulded / extreme | 16-4 / 16-8 | 4.978 / 5.080 |
| Depth in hold | 9-8 | 2.946 |
| Load draught afore / abaft | 7-0 / 9-0 | 2.134 / 2.743 (keel with drag) |
| Keel sided amidships / ends; deep | 0-10 / 0-7; 0-10 | 0.254 / 0.178; 0.254 |
| Stem forepart above rabbet; moulded; sided head / keel | 13-3; 1-0; 0-10 / 0-7 | 4.039; 0.305; 0.254 / 0.178 |
| Windlass: length; diameter middle / ends; underside above deck | 13-0; 1-2 / 0-11; 0-11 | 3.962; 0.356 / 0.279; 0.279 |

Rig (Steel 1797, "Sloops, smacks and hoys", read): mast and topmast in one = 3¾ × the breadth (extreme **(chosen)**):
19.050 m; to the hounds 3/4 (14.288 m); to the topmast stop 40/41 (18.585 m); boom 2/3 of the mast (12.700); gaff 3/5
of the boom (7.620); spread-yard 5/8 of the mast (11.906); cross-jack yard 2/5 (7.620); topsail yard 4/5 of the
cross-jack (6.096); topgallant yard 5/6 of the topsail yard (5.080); bowsprit 5/9 of the mast (10.583). Diameters: mast
1/4 in per foot (0.397 m), boom 3/16 in/ft (0.198), gaff 1/4 in/ft (0.159), bowsprit 3/8 in/ft (0.331), spread-yard
1/7 in/ft (0.142), cross-jack and topsail yards 0.2 in/ft (0.127, 0.102), topgallant yard 1/8 in/ft (0.053). The
"topgallant mast to the rigging stop, four-sevenths of the length of the mast" reads oddly (10.9 m): taken as 4/7 of the
topmast part above the hounds (2.72 m) **(chosen reading; flagged, section 9)**. Mast centre "about one-third of the length
from forward" (Vade-Mecum, read): 5.283 m abaft the fore perpendicular. Shrouds: "four or five pairs" for one-masted
vessels (*Art of Rigging*, cutters, read): 4 a side **(chosen)**.

Parts: as 1.1 with one mast, a long horizontal bowsprit, gaff mainsail, a square topsail and topgallant on the
cross-jack and topsail yards (the spread-yard carries the square course in light airs: set in the `set` pose
**(chosen)**), fore staysail and jib, `windlass` (1.12), tiller, hatches. Reads as a sloop by: one mast a third aft, a
very long boom overhanging the stern, the high peak of the gaff, the deep heel (drag: 2 ft more aft), the bowsprit as
long as half the hull.

Reference images: RMG ZAZ6419, *Trial (1790)*, an 8-gun single-masted cutter, 1:48, body, sheer and half-breadth
(https://rmg.co.uk/collections/objects/rmgc-object-86210, read; sliding keels differ); Steel, *Art of Rigging* plate 11
"Schooner, lugger, cutter, &c." (leaf 135, viewed: small perspective sketches: silhouette only). Compare: boom length /
hull length 0.74; mast height over the waterline / length 1.0.

**Waterline**: 7'0" forward, 9'0" aft below the waterline over the false keel bottom; the craft is turned by the trim
(atan(2.0 ft / 52.0 ft) = 2.20° **(derived)**) so the DWL is level; origin on it.
Slots: as 1.1 (`paint-ochre` on the sheer strake).

### 1.4 river-skiff: a St. Lawrence River skiff, 15 ft (variants: oars `shipped | out`)

**Truth: HAER NY-561**, *St. Lawrence River Skiff, Accession No. 1980.004*, Antique Boat Museum, Clayton NY:
sheet 1 "Lines" with a table of offsets (Leica ScanStation point cloud, "drawn as is with minimal or no fairing",
sections 1'3", offsets to the outside of the skin; read from the 14400 px master TIFF), appendix A.4;
https://www.loc.gov/item/ny2433/ ;
https://tile.loc.gov/storage-services/master/pnp/habshaer/ny/ny2400/ny2433/sheet/00001a.tif . Data pages (read):
length 14'11⅞" (4.569 m), beam 3'3¼" (0.997 m); Skaneateles Boat and Canoe Co., ca. 1915, "Model 29 Special Light
River Skiff"; "clinker-style with cedar planking over oak ribs and sawn, one-piece stems with knees … two rowing
stations each fitted with tholepins"; "a double-ended, lap strake rowboat with a flat plank serving as its keel …
normally six or seven planking strakes from the keel to the gunwale … The sheer line curves gracefully where it is low
amidships"; 5/16" white cedar planking; "7-1/2′ oars with grips that overlap"; the Model No. 1 had "7 1/2′ spoon blade
oars that were leathered and tipped with copper"; "18′ skiffs generally weigh about 200 pounds".

Parts: `keel-plank` (the flat plank keel), `stem` and `sternpost` (sawn, one piece, with `knee-*`), `strake-1..7-port`
and `-stbd` (lapstrake bands, 7.9 mm thick, lined off), `rib-*` (steamed ribs 0.15 m apart **(chosen)**, 16 × 10 mm
**(chosen)**, inside the strakes and touching each land), `gunwale-*`, `deck-fore`, `deck-aft` (short decks at both ends:
`wood-varnish`), `coaming-*`, `thwart-1`, `thwart-2` (cypress seats on `riser-*`), `stern-seat`, `floorboard-*`,
`tholepin-*` (two pairs, one per rowing station), `oar-l`, `oar-r` (sub-model 1.9, 7'6"). Moving: the oars turn about
their tholepins (pose `out`: blades in the water at the DWL).

**Reads as a St. Lawrence skiff by**: the double-ended **low sheer amidships rising to both ends** (0.375 m amidships at
station 6, 0.533 m at the ends: a rise of 0.16 m over 2.3 m); the **lapstrake shadow lines** (6 or 7 strakes) converging
on the stems; the narrow beam (L/B 4.6); the short decks with coamings; the plumb, slightly rounded stems.

Reference images: HAER NY-561 photographs (LoC item page, 5 photos and 2 colour transparencies); sheet 1 lines (sheer
plan and body plan: orthographic, at 1½" = 1'-0"); sheet 2/3 (construction, not yet opened). Compare: L/B 4.6,
sheer rise ends/amidships 1.42, the body plan's flare.

**Waterline (solved)**: load 65 kg boat **(chosen: 200 lb at 18 ft scaled by length², 63 kg)** + 2 × 80 kg **(chosen)**
= 225 kg in fresh water: 0.225 m³. Slots: `wood-raw` (cedar override `#c79a68` **(chosen)**), `wood-varnish`,
`wood-end`, `copper` (oar tips, clench nails at LOD 0), `leather` (oar leathers, LOD 0).

### 1.5 dugout-canoe: a Northwest Coast dugout canoe, 15'7" (variant `paddles`)

**Truth: HAER (LoC item wa0865)**, *Salish Canoe*, The Center for Wooden Boats, Seattle: sheet 1 "Lines", table of
offsets (Leica TCR303 total station, MultiSurf 6.0, "drawn as is and not faired", stations 1'6", buttocks and
waterlines 3 in), appendix A.5; https://www.loc.gov/item/wa0865/ ;
https://tile.loc.gov/storage-services/master/pnp/habshaer/wa/wa0800/wa0865/sheet/00001a.tif . Data pages (read):
length 15'-7 1/16" (4.749 m), beam 2'-9 5/8" (0.854 m); "carved from a single cedar log that was later covered with
canvas"; "seventeen steam bent cedar ribs were added using clinch nails"; "thwart risers and thwarts amidships were
screwed"; "oak frames were later added".

Parts: `hull` (the dugout shell, wall 25 mm **(chosen)**, one closed solid), `gunwale-*` (the rail on the sheer: its own
rows in the table, gunwale top and bottom, outside the sheer), `rib-*` (17, inside, clench-nailed), `thwart-riser-*`,
`thwart-*` (2 **(chosen)**), and with `paddles`, two paddles **(chosen sizes)**. The canvas skin is the hull's outer face
(painted: `tar` black **(chosen; phase 2 checks the HAER photos' colour)**); interior bare cedar (`wood-raw`).
Generic: no carved or painted designs.

**Reads as a dugout by**: the **rising, overhanging bow** (gunwale top 1'1¾" at station 1 vs 0'4½" amidships) and the
lower, shorter stern rise; a shallow, flat-floored section with flared sides; one thick-walled shell (no strakes) with
thin ribs inside; the gunwale rail standing proud of the sheer.

Reference images: HAER wa0865 photographs (5) and sheet 1. Compare: L/B 5.56; bow sheer / midship sheer height.

**Waterline (solved)**: the drawing's WL0 is a datum, not a float line (the sheer is only 1 to 3 in above it amidships):
load 60 kg canoe **(chosen)** + 2 × 80 kg **(chosen)** in fresh water. Slots: `tar`, `wood-raw`, `wood-end`, `steel-dark`
(clench nails, LOD 0).

### 1.6 gillnet-boat: a Columbia River gillnet bowpicker, 27'8" (motor fishing boat)

**Truth: HAER OR-168**, *Gillnet Fishing Vessel ENDEAVOR* (1948, Gunnar Hermiston for the Columbia River Packers
Association; "a square-sterned bowpicker with V-8 engine"): sheet 2 "Lines", table of offsets (stations 2'3",
buttocks 8 1/16", waterlines 1', drawn as is, not faired; painted WL = WL 2'-9"), appendix A.6;
https://www.loc.gov/item/or0592/ ;
https://tile.loc.gov/storage-services/master/pnp/habshaer/or/or0500/or0592/sheet/00002a.tif . Sheet 3 and the data
pages (read): LOA 27'8" (8.433 m), beam 7'9" (2.362 m); planking cedar 3/4"; ribs oak 1½ × 1½ on 10 in centres; sheer
clamp oak 1¼ × 3; keel oak 5" wide amidships tapering to 3¼" at the ends; stern bearing post 3¾ → 3¼; Chrysler Marine
280 V-8 with reduction gear; twin wet exhausts through the transom; a protective cage round the propeller; hydraulic
net puller with a 24" drum on the starboard bow; net roller at the bow; fish locker; lifting strake; rub rail;
belaying pin socket; cabin with the helm, and a working helm forward with a tiller handle.

Parts: `keel`, `deadwood`, `stem`, `transom`, `hull` (carvel, 19 mm), `rib-*` (inside, LOD 0), `clamp`, `rub-rail-*`,
`lifting-strake-*`, `deck-fore`, `cockpit-*`, `cabin` (sides, windows in `glass`, roof), `net-roller` (at the bow, turns
about its axis), `net-drum` (Ø 0.610, on its stand), `fish-locker`, `exhaust-*` (two through the transom), `rudder`
(moving, ±35° **(chosen)**), `propeller` (3 blades **(chosen)**), `prop-cage` (bars round the propeller, from sheet 2's
profile), `belaying-pin`. Variant `net: off | on`: a net heap on the drum **(chosen)**.

**Reads as a bowpicker by**: the **high flared bow with the net roller** (sheer 5'11" at station 1 falling to 4'3"
amidships), the cabin set aft of amidships, the open fore deck for working the net, the wide square transom, the
caged propeller under the counter.

Reference images: HAER OR-168 sheet 1 (profile and plan), sheet 3 (cut-away views and photographs: stern, side, bow);
LoC photographs (4). Compare: L/B 3.57; bow sheer / midship sheer 1.39; cabin length / LOA.

**Waterline**: the painted WL, 2'9" (0.838 m) above the baseline (given). Slots: `paint-white` (topsides), `paint-red`
(bottom **(chosen; photos to confirm)**), `wood-raw`, `wood-end`, `steel-dark`, `glass`, `rubber` (the roller),
`brass` (prop).

### 1.7 runabout: a 1920s mahogany runabout, 33 ft (speedboat)

**Truth: HAER NY-549** (LoC item ny2456), *Baby Gar Runabout SNAIL* (1927; Gar Wood, Chris Smith, Nap Lisee): sheet 4
"Lines", table of offsets (Leica P40 laser scanner, MultiSurf, "drawn as is and not faired"; stations every 3 ft),
appendix A.7; https://www.loc.gov/item/ny2456/ ;
https://tile.loc.gov/storage-services/master/pnp/habshaer/ny/ny2400/ny2456/sheet/00004a.tif . Sheets and data pages
(read): length 33' (10.058 m; drawn 33'-1 7/16"), beam 6'11" (2.108 m); "mahogany planking over oak frames"; sawn oak
frames 24" (forward) and 18" (aft) on centre, bent oak ribs 6" on centre; engine midships (12-cylinder Liberty,
v-drive, one three-bladed propeller); a small passenger cockpit aft of the engine; "information forward of frame 5
conjectural; frames 1 and 2 derived from photographs". The table has a **hard chine** row (half-breadth and height) and a
transom wider at the chine (2'10⅛") than at the sheer (2'1"): **tumblehome at the transom**.

Generic: the hull lines of this one boat are the only plans found (section 9); the model leaves out the name, the
"Baby Gar" foot plate and any badge; the engine is a generic V-12 block under the hatch, unlabelled.

Parts: `keel`, `stem`, `transom` (curved, tumblehome), `hull` (double-planked mahogany 16 mm **(chosen)**, carvel seams
as fine grooves with a pale caulk line **(chosen)**), `chine-*` (the feature line), `deck` (king plank and covering boards,
seams), `cockpit-fore`, `cockpit-aft` (seats, coamings), `engine-hatch` (a moving part: hinged, 0 to 80° **(chosen)**),
`windscreen` (`glass` in a `chrome` frame), `steering-wheel`, `bow-light`, `flag-staff`, `cleat-*`, `rudder` (moving),
`strut`, `shaft`, `propeller` (3 blades), `exhaust-*` **(chosen: per the sheet 1 profile)**.

**Reads as a 1920s runabout by**: a **long, low, sharp-entried bow** (chine high forward: 1'2⅜" at station 1, falling
to 0'4⅜" aft), the **flat run aft** (buttock heights nearly constant from station 5), the varnished mahogany with pale
seams and a white boot-top, the raked windscreen, cockpits fore and aft of the engine hatch, the tumblehomed transom.

Reference images: HAER NY-549 sheet 1 (outboard and inboard profiles), sheet 3 (frame elevations, bow and stern
elevations); LoC photographs (7) and colour transparencies (3). Compare: L/B 4.77; freeboard at the bow / at the
transom; windscreen position from the bow / L.

**Waterline**: the boot-top line on sheet 1's outboard profile, measured at the scale bar (3/4" = 1'-0") in phase 2.
If it cannot be measured, solved for 2,700 kg **(chosen; no weight source read)**. Slots: `wood-varnish`, `paint-white`
(boot-top), `paint-red` (bottom **(chosen)**), `chrome`, `glass`, `door-paint` (upholstery, override **(chosen)**),
`steel-dark`, `brass`.

### 1.8 motor-launch: a 1920s cedar motor launch with a sedan top, 20 ft

**Truth: HAER WA-180** (LoC item wa0807), *Willits Launch*, Foss Waterway Seaport, Tacoma (1929, built by Earl and Floyd
Willits, canoe builders, for their own use): sheet 1 "Lines", table of offsets (Leica total station, MultiSurf; stations
2'0", buttocks and waterlines 6"; "drawn as is. Accuracy is +/- 1/2"; baseline = the scribed WL), appendix A.8;
https://www.loc.gov/item/wa0807/ ;
https://tile.loc.gov/storage-services/master/pnp/habshaer/wa/wa0800/wa0807/sheet/00001a.tif . Data pages (read):
"semi-displacement motor launch with sedan top"; length (oa) 20'-1½" (6.134 m); beam 63" (1.600 m); an inner layer of
3¾"-wide bent red cedar across the keel and an outer layer of spiled cedar strips; rub strips "along the sheer full
length and at the waterline in the stern"; a deck forward, two seats in a forward cockpit under a hard top, the engine
amidships under a cover, a bench seat aft; engine removed.

Parts: `keel`, `stem`, `transom`, `hull` (two layers: smooth outside, 16 mm **(chosen)**), `rub-strip-*`, `deck-fore`,
`hard-top` (on posts: `top-post-*`), `windscreen` (`glass`), `seat-fore-*`, `engine-box`, `bench-aft`, `floor`,
`rudder` (moving), `propeller`, `shaft`, `cleat-*`. Reads as a launch by: the plumb stem and a gently rising sheer
(1'10⅜" at station 1, 1'3½" aft), the narrow transom, the hard top over the forward cockpit, the rub strip at the stern
waterline.

Reference images: HAER WA-180 sheets 1 and 2 (lines; profile and plan with the scribed and floating waterlines);
LoC photographs (4) and transparencies (3). Compare: L/B 3.83; hard-top height / LOA.

**Waterline**: the "Floating WL" of sheet 2, measured at its scale bar (1½" = 1'-0") in phase 2 (it lies below the
scribed WL by a measured amount). Slots: `paint-white` (hull **(chosen)**), `wood-varnish` (deck, top, trim), `glass`,
`chrome`, `brass`, `steel-dark`.

## 1.9 to 1.13 Deck gear (each its own model, placed in the craft as a sub-model)

### 1.9 oar: a pair of 7'6" spoon-blade oars (variants: `straight` blade)
Truth: HAER NY-561 data pages (read): 7½' oars, "spoon blade oars that were leathered and tipped with copper"; the basic
model "a pair of straight blade oars". Length 2.286 m; loom Ø 45 mm, blade 0.60 × 0.14 m, handle Ø 32 mm, leather 0.40 m
long at the tholepins **(chosen; Steel's oar tables, 1797, were unreadable in the OCR: leaves to render in phase 2)**.
Parts: `handle`, `loom`, `blade` (spooned: cambered 15 mm **(chosen)**), `leather`, `tip` (copper). Origin at the leather's
centre (the pivot on the tholepin). Slots: `wood-raw` (spruce override), `leather`, `copper`.

### 1.10 ship-anchor: an Admiralty-pattern (long-shank) anchor with a wooden stock
Truth: RMG EQS0014, *Admiralty Pattern anchor*, c. 1750 (https://www.rmg.co.uk/collections/objects/rmgc-object-18191,
read): overall 4885 × 4220 × 2944 mm; "the stock (4.2 metres) has to be longer than the full arm width"; just under 3 m
across the arms; the stock "studded with iron nails to resist shipworm"; anchor models' description (RMG, snippet):
"straight arms … set at an angle approximately forty five degrees to the shank … flat triangular-shaped palms".
Param `shank` (default 2.70 m **(chosen: the brig's bower, scaled from the RMG proportions)**); every other size is the
RMG anchor's ratio to its 4.885 m. Parts: `ring`, `shank`, `crown`, `arm-l`, `arm-r`, `palm-l`, `palm-r` (iron),
`stock-l`, `stock-r` (two oak halves), `stock-band-*`, `nail-*` (LOD 0). Lying on the ground (`rest: flat`) or upright on
its crown and a palm **(chosen default: flat)**. Slots: `steel-dark`, `wood-raw`.

### 1.11 ship-cannon: a cast-iron 6-pounder on a truck carriage (param `pounds`: 3 to 32)
Truth: Manucy, *Artillery Through the Ages* (NPS 1949; Project Gutenberg 20483, read): Mueller's ship gun 15 calibres
long; proportions in 24ths of the shot: calibre 25, breech 24, breech to taper 49, at the vent 25, at the muzzle 12½;
Armstrong's reinforces (first 2/7 of the length, second 1/7 + 1 calibre, chase 4/7 − 1 calibre); trunnions about a
calibre, at 3/7 of the length; an English 9-pdr fired a 4.00 in ball (shot : bore 20 : 21); the 1750 English
four-wheeled carriage's cheek height 4⅔ shot diameters; "A 24-pounder fore truck was 18 inches in diameter. Rear trucks
were 16 inches"; ship carriages held by a breeching. Derived for 6 pounds: shot 4.00 × (6/9)^⅓ = 3.494 in (88.7 mm),
bore 3.640 in, gun 15 calibres = 54.6 in (1.387 m), cheek height 0.414 m, trucks scaled by shot (fore 0.288 m, rear
0.256 m). Mueller's length is short for a sea 6-pdr; param `length` (calibres, 15 to 22) **(chosen range)**.
Parts: `gun` (one lathe: cascabel, reinforces, chase, muzzle swell, bore 0.4 m deep **(chosen)**), `trunnion-*`,
`cheek-l/r`, `bed`, `transom`, `axletree-fore/rear`, `truck-*` (4), `quoin`, `capsquare-*`, `breeching` (rope, LOD 0 to 1),
`ring-bolt-*`. Motion: the gun slides back on its trucks 1.0 m in recoil **(chosen)**, clear. Slots: `steel-dark`,
`wood-raw` (elm, override), `rope`.

### 1.12 windlass: a brig's windlass (Steel)
Truth: Steel 1805 scantlings, leaf 323 (read): brig: length 14'10", Ø 1'3½" middle, 0'11½" ends, three iron spindles
(middle 4'0" long, Ø 3½"/2½"; ends 4'6", Ø 3"/2"), two pall hoops 2" thick, underside 0'11" above the deck; sloop: 13'0",
1'2"/0'11", two spindles, two pall hoops. Parts: `barrel` (8-sided **(chosen)**, whelps), `bitt-*` (cheeks at each end and
the carrick bitts, sizes **(chosen)**), `spindle-*`, `pall-hoop-*`, `pawl`, `handspike-*` (holes in the barrel). Moving:
the barrel turns about its axis. Variant `size: brig | sloop`. Slots: `wood-raw`, `steel-dark`.

### 1.13 life-ring: a SOLAS lifebuoy with a grabline
Truth: IMO LSA Code (Resolution MSC.48(66), 2.1.1, read): outer diameter not more than 800 mm, inner not less than
400 mm; mass not less than 2.5 kg; "a grabline not less than 9.5 mm in diameter and not less than 4 times the outside
diameter of the body of the buoy in length … secured at four equidistant points around the circumference of the buoy to
form four equal loops". Sizes: 750 / 440 mm **(chosen within)**, section round 155 mm; grabline Ø 9.5 mm, 3.0 m (4 ×
0.75); four retro-reflective bands 50 mm wide **(chosen)**. Parts: `ring` (lathe), `band-*` (reflective, proud 0.5 mm),
`grabline` (rope sweep in four loops), `clip-*` (4). Slots: `plastic-orange`, `reflective`, `rope`.

## 2. What the GPU review checks (per craft, from section 1's "reads as")
For each craft, the review renders (GPU host, never software): side, plan, body (bow and stern) orthographic views at
the reference sheets' scale, overlaid on the HAER lines sheet or on Steel's derived body plan; front and rear 3/4;
close-ups of the stem, the transom or tuck, a channel with its deadeyes, a masthead with its top and cap, a sail's camber
edge-on; the waterline at the water surface (a flat plane at y = 0). Pass: outline IoU ≥ 0.97 against the lines sheet's
sheer plan and half-breadth plan; feature-line distance (sheer, chine, rabbet, wales) ≤ 1 px at the sheet's scale.
A fresh reviewer gets the reference images and renders only and answers the "reads as" list as yes/no questions.

## 3. Checks (run.mjs, plus `b.verify`)

Every asset: run.mjs's common rows (commands, centred on `hull` (craft) or the origin (gear), no unexpected overlaps,
touches really only touch, closed outward parts, validate, budget, export) and across levels (bounds within a pixel,
same slots or a declared drop, LOD 1 ≤ 0.5 and LOD 2 ≤ 0.2). Craft use `meta.ground: false`.

| Check | How | Pass |
| --- | --- | --- |
| **Offsets** | for every table entry: a probe bar (1 mm × 1 mm, long across) at the station and waterline (half-breadth) or at the station and buttock (height), intersected with a copy of the hull's outer solid; the extent is the offset (`b.verify`) | HAER craft ±4 mm (the tables are to 1/8 in, 3.2 mm); Steel ±10 mm (¼ in printing, sweeps); every faired point listed. LOD 1 ±1 px at its switch distance, LOD 2 likewise |
| **Fairness** | count the sign changes of curvature along each waterline and buttock between the quarter points (JS, on the loft) | 0 in the middle body; ends free |
| **Displacement** | the kernel: the displacement solid ∩ a box below y = 0, `measure` topology volume; JS: the same from the loft | kernel = JS within 0.5%; brig and frigate and sloop: block coefficient C_B = V / (L_WL B_WL T) within 0.45 to 0.75 **(chosen band)**; solved DWLs: the volume equals the stated load within 0.5% |
| **Waterline** | L_WL and B_WL from probes at y = 0 | brig: B_WL = 6.858 ± 0.02 m (the breadth is held between the heights of breadth around the DWL); gillnetter: B_WL from the 2'9" WL row, 2 × 3-9-5+ = 2.321 m ± 4 mm; launch, runabout: as measured on the sheets, recorded |
| **Envelope** | the hull's own bounds | brig: extreme length 25.298 ± 0.03 m (taffrail to stem), moulded breadth 6.858 at dead-flat (+ plank to 6.985); sloop 17.094 / 5.080; frigate 49.301 / 11.633; lengths from the data pages and drawings: skiff 4.569, canoe 4.749, gillnetter 8.433, runabout 10.058 (drawn 10.093), launch 6.134 (drawn 6.160), ±5 mm; breadths from the tables (outside of skin): skiff 0.978 (sheer), canoe 0.851 (gunwale), gillnetter 2.407 (sheer), runabout 2.064 (sheer), launch 1.559 (sheer), ±4 mm; the data pages' beams (0.997, 0.854, 2.362, 2.108, 1.600) are recorded beside them |
| **Sheer** | landmarks on the sheer row (or the top-timber line for Steel) at each station | ±4 mm (HAER), ±10 mm (Steel) |
| **Spars** | landmarks: every mast and spar length and diameter (section 1 tables), masthead lengths, tops' size | ±5 mm; mast positions ±10 mm abaft the fore perpendicular; rake ±0.2° (measured from the baked mast's ends) |
| **Rigging** | each shroud touches its masthead and its deadeye; each deadeye touches its chain-plate, each chain-plate the channel and the wale; stays end on their collars; yards touch their masts at the slings (parrels); sails touch their yards/stays/gaffs (bent) and clash with nothing else | all touches < 1 mm³; `allowOverlap` only where a rope passes round a spar (stated) |
| **Contacts** | masts on the keelson; tops on the trestle-trees; caps on the mastheads; deck on the beams' line; deck gear on the deck; strakes lap their neighbours (allowed overlap = the land, stated); ribs on the strakes | run.mjs contacts ±0.1 mm |
| **Motion** | rudder ±35°, tiller with it; oars about the tholepins 0 to ±60° (`out` pose); engine hatch 0 to 80°; windlass barrel 0 to 360°; cannon slides 1.0 m | clear |
| **Openings** | hawse holes, scuppers, gunports (frigate), the propeller cage's aperture, the cockpits | opening probes as run.mjs |
| **Poses** | `set` and `furled` both built at LOD 0 and checked | all rows pass in both |
| **Camber** | max depth / chord of each sail from its mesh (JS) | 0.10 ± 0.005; draft position 45 ± 3% (fore-and-aft) |
| **Gear** | oar 2.286 ± 0.002; anchor stock > arms span and every ratio within 1% of RMG EQS0014's; cannon bore = 25/24 shot ± 0.5 mm, length = `length` calibres, trunnion axis at 3/7 from the breech ring; life ring outer ≤ 0.800, inner ≥ 0.400, grabline ≥ 4 × outer, 4 equal loops | as written |

Planted faults (review.md): move one waterline point 10 mm (the offsets check fails), lift a mast 5 mm (contact fails),
drop a shroud end 5 mm (touch fails), sink the hull 10 mm (displacement fails).

## 4. LOD budgets

Switch distances: max(6, 3 · diag) and max(18, 9 · diag); 1 px = 0.000863 × distance. Diagonals are estimates from the
envelopes (with spars); phase 2 records the measured ones.

| Asset | Diag (est.) | LOD 1 at (1 px) | LOD 2 at (1 px) | LOD 0 | LOD 1 | LOD 2 |
| --- | --- | --- | --- | --- | --- | --- |
| brig | 49 m (37 × 30 × 13) | 148 m (128 mm) | 445 m (384 mm) | 110k | 45k | 15k |
| frigate | 80 m | 240 m (207 mm) | 720 m (621 mm) | 160k | 64k | 22k |
| coasting-sloop | 36 m | 108 m (93 mm) | 324 m (280 mm) | 60k | 25k | 9k |
| river-skiff | 4.8 m | 14.4 m (12 mm) | 43 m (37 mm) | 25k | 10k | 3k |
| dugout-canoe | 4.8 m | 14.4 m (12 mm) | 43 m (37 mm) | 12k | 5k | 1.5k |
| gillnet-boat | 9.3 m | 28 m (24 mm) | 84 m (72 mm) | 35k | 14k | 5k |
| runabout | 10.4 m | 31 m (27 mm) | 94 m (81 mm) | 30k | 12k | 4k |
| motor-launch | 6.7 m | 20 m (17 mm) | 60 m (52 mm) | 22k | 9k | 3k |
| oar | 2.3 m | 6.9 m (6 mm) | 21 m (18 mm) | 1.5k | 600 | 200 |
| ship-anchor | 3.4 m | 10 m (9 mm) | 31 m (27 mm) | 3k | 1.2k | 400 |
| ship-cannon | 2.3 m | 6.9 m (6 mm) | 21 m (18 mm) | 6k | 2.5k | 800 |
| windlass | 4.6 m | 14 m (12 mm) | 41 m (36 mm) | 3k | 1.2k | 400 |
| life-ring | 0.75 m | 6 m (5 mm) | 18 m (16 mm) | 3k | 1.2k | 300 |

What each level keeps (identity anchors at every level: the sheer, the waterline, the wales and strake rhythm, the
masts' rake, the shroud fan, the sails' camber, the stems):
- **Hull**: loft rows and sections halve per level (`b.seg`); feature rows (rabbet, chine, sheer, wales' edges) stay at
  every level. Lapstrake lands stay at LOD 1 (an 8 mm step is 0.7 px at 14 m: a shadow line still reads); at LOD 2 the
  strakes merge into the shell with the lands as a normal crease (no geometry step). Carvel seams: LOD 0 only (3 mm is
  under a pixel at every craft's LOD 1 distance).
- **Rigging (no pop)**: a rope group stays at the next level if its diameter is ≥ 0.25 px at that switch distance, or it
  belongs to the **fan** (shrouds, stays, backstays, bowsprit rigging), which stays at every level as 3-sided straight
  tubes; ratlines (8 mm: 0.06 px at the brig's 148 m), lanyards, running-rigging details and blocks drop at LOD 1 (each
  under 0.3 px there). Ropes keep their end points at every level (same fan, fewer sides: 6 → 4 → 3).
- **Spars**: segments 16 → 8 → 6; tops, caps and trestle-trees stay to LOD 1, the tops as plates at LOD 2.
- **Sails**: grid 24 × 16 → 12 × 8 → 6 × 4 with the same camber function (same silhouette); cloth seams LOD 0 only;
  the bolt-rope merged into the sail edge at LOD 1.
- **Deck gear and fittings**: deadeyes keep their count to LOD 1 (0.203 m = 1.6 px at 148 m), become flat discs at LOD 2;
  pumps, stack, hatches stay as blocks to LOD 2; nails, bolts, clench nails LOD 0 only. The frigate's guns: LOD 1 a
  lathe of 8 sides on a box carriage; LOD 2 only the muzzles in the ports.
- **Dropped slots (stated)**: `leather` at LOD 1 (oar leathers and parrels under 1 px at 14 m and 148 m); `copper` on the
  skiff at LOD 2 (the oar tips, 25 mm, 0.7 px at 43 m) — the copper-sheathed brig keeps it (bottom colour).

## 5. Params, variants, poses (summary)
| Id | Variants (`meta.variants`) | Poses (`meta.poses`) |
| --- | --- | --- |
| brig | `copper`, `wheel` | `furled` (default `set`) |
| frigate | `copper` | `furled` |
| coasting-sloop | — | `furled` |
| river-skiff | — | `oars-out` (default shipped) |
| dugout-canoe | `paddles` | — |
| gillnet-boat | `net` | `rudder-over` |
| runabout | — | `hatch-open` |
| motor-launch | — | — |
| oar | `straight` | — |
| ship-anchor | `upright` | — |
| ship-cannon | `pounds-12`, `pounds-24` | `recoiled` |
| windlass | `sloop` | — |
| life-ring | — | — |

## 6. Needs from the shared tools
Kept minimal and additive; nothing changes for sets 1 to 11:
1. **lib.mjs**: the seven slots of 0.5, inside `// boats and ships (set 12)` only.
2. **run.mjs**: nothing. The waterline origin uses the existing `meta.ground: false` and `meta.originPart: 'hull'`; the
   offsets, displacement and waterline checks are `b.verify` commands (import a helper solid, boolean, measure, delete),
   which run.mjs already supports.
3. **catalog.mjs**: a `boats` entry in `SETS` (additive), written when the set is exported (not during the parallel build).
4. **facets.mjs** (master checkout): no era value fits 1915 to 1948 (open question 6). Until answered, the skiff,
   launch, runabout and gillnetter carry no era facet.
5. The set's shared code lives in its own folder `hull-kit/` (owned by this set, like `rock-kit/`), so no shared tool
   grows a hull loft. If a later set needs it, it moves to lib.mjs by agreement.

## 7. Catalog names and facets (scripts/sample-assets/facets.mjs values only)
| Id | Name | Facets |
| --- | --- | --- |
| brig | `brig` | category:vehicle, setting:coastal, setting:harbour, era:19th-century, palette:dark, material:wood, material:fabric |
| frigate | `frigate` | same |
| coasting-sloop | `coasting_sloop` | same |
| river-skiff | `rowing_skiff` | category:vehicle, setting:coastal, palette:warm, material:wood |
| dugout-canoe | `dugout_canoe` | category:vehicle, setting:forest, setting:coastal, palette:dark, material:wood |
| gillnet-boat | `gillnet_boat` | category:vehicle, setting:harbour, setting:coastal, palette:white, material:wood |
| runabout | `mahogany_runabout` | category:vehicle, setting:coastal, palette:warm, material:wood, material:metal |
| motor-launch | `motor_launch` | category:vehicle, setting:harbour, palette:white, material:wood |
| oar | `oar` | category:decoration, setting:coastal, palette:warm, material:wood |
| ship-anchor | `ship_anchor` | category:decoration, setting:harbour, era:19th-century, palette:dark, material:metal, material:wood |
| ship-cannon | `ship_cannon` | category:machine, setting:harbour, era:19th-century, palette:dark, material:metal, material:wood |
| windlass | `windlass` | category:machine, setting:harbour, era:19th-century, palette:warm, material:wood, material:metal |
| life-ring | `life_ring` | category:decoration, setting:harbour, era:modern, palette:saturated |

## 8. Sources

Read (text or page images):
- Steel, D., *The Shipwright's Vade-Mecum* (London, 1805): https://archive.org/details/shipwrightsvade00steegoog
  (PDF leaves 271-272 frigate bodies, 275-276 brig bodies, 277-278 sloop bodies, 279-282 and 323 dimensions and
  scantlings; text pp. ~170 on mast positions).
- Steel, D., *The Art of Making Masts, Yards, Gaffs, Booms, Blocks and Oars* (1797; reprint): https://archive.org/details/isbn_9781171459446
  (djvu text: proportions for masts, yards, booms, gaffs; sloops, smacks and hoys; long-boats; tops; mastheads).
- Steel, D., *The Art of Rigging* (1806): https://archive.org/details/artofriggingcont1806stee (text: rigging a brig;
  leaf 215 table of the rigging of brigs; leaf 135 plate 11).
- HAER NY-561, St. Lawrence River Skiff 1980.004: https://www.loc.gov/item/ny2433/ (sheet 1 TIFF; data pages PDF).
- HAER OR-168, Gillnet Fishing Vessel ENDEAVOR: https://www.loc.gov/item/or0592/ (sheets 1-3; data pages).
- HAER NY-549, Baby Gar Runabout SNAIL: https://www.loc.gov/item/ny2456/ (sheets 1-4; data pages).
- HAER WA-180, Willits Launch: https://www.loc.gov/item/wa0807/ (sheets 1-2; data pages).
- HAER (wa0865), Salish Canoe: https://www.loc.gov/item/wa0865/ (sheet 1; data pages).
- HAER WA-216 (wa0901), Viking Long Boat Nordic Spirit: https://www.loc.gov/item/wa0901/ (sheets 1-2; rejected, above).
- IMO Resolution MSC.48(66), LSA Code: https://wwwcdn.imo.org/localresources/en/KnowledgeCentre/IndexofIMOResolutions/MSCResolutions/MSC.48(66).pdf
- Manucy, A., *Artillery Through the Ages* (NPS 1949): https://www.gutenberg.org/ebooks/20483
- RMG EQS0014 anchor: https://www.rmg.co.uk/collections/objects/rmgc-object-18191 ; NPD0931 brig: …/rmgc-object-531946 ;
  ZAZ4648 brig sail plan: …/rmgc-object-84439 ; ZAZ6419 Trial cutter: https://rmg.co.uk/collections/objects/rmgc-object-86210
- Beautement, P., gandelow offsets extract (2015): https://www.woodenboat.com/sites/default/files/bonus-content/gandelow-plans-extract-of-a4-offsets.pdf
- Guillemot Kayaks, Aleutesque offsets page (specs only): https://www.guillemot-kayaks.com/Building/StripBuilt/Aleut/Offsets.html
- WCHA forum, "Chestnut canoe plans and offsets" (summary via search; on public canoe offsets).
- Asset inventory, Watercraft and Nautical props: https://files.threepipe.org/p/asset-inventory/index.md

Snippets only: RMG anchor models' descriptions (arm angle, palms); HAER guidelines for recording historic ships.

## 9. Open questions (recommendation first; taken unless the user says otherwise)
1. **Frigate scope.** (a) build it in this set on the shared kit, after the brig passes **(recommended: it reuses the
   loft, rig and cannon; the pirate and naval genres need a ship-rigged warship)**; (b) brig only now, frigate next set;
   (c) frigate instead of the brig.
2. **Hull fairing.** (a) pass through the HAER offsets, fairing only points that make an inflection, each listed
   **(recommended)**; (b) a least-squares fair surface within the tolerance everywhere (smoother, less true); (c) raw
   interpolation (the scans' noise shows in the highlights).
3. **Kayak.** (a) leave it out until a public offsets table is found, and ask the user whether one is at hand
   **(recommended)**; (b) digitise a kayak's lines from Adney & Chapelle's Smithsonian drawings (orthographic, scaled;
   not a table); (c) use the Aleutesque offsets despite their author's request.
4. **Runabout source.** (a) the Baby Gar lines without any name or mark, said in the catalog doc **(recommended)**;
   (b) drop the runabout until a generic runabout's offsets are found; (c) a hard-chine planing hull from a systematic
   series (Series 62) instead: generic but not a 1920s boat.
5. **Sails default.** (a) set, furled as a pose **(recommended: the iconic look; games show ships under sail)**;
   (b) furled by default (lighter, harbour scenes); (c) both as separate catalog models.
6. **Era facet for 1915 to 1948.** (a) add `early-20th-century` to FACETS on master **(recommended)**; (b) tag them
   `1950s` (wrong by 2 to 35 years); (c) no era facet.
7. **A Norse boat.** (a) not in this set; look for a Gokstad or færing table later **(recommended)**; (b) fair the
   Nordic Spirit table by eye-free rules (mirror, guess the mislabelled rows): unsafe.
8. **Masts' rake.** (a) fore 1°, main 3° (sloop 2°) **(chosen)**, then compared with the RMG brig sail plan on the GPU
   **(recommended)**; (b) upright masts until a source is found; (c) measure the rake on RMG ZAZ4648 now (it is a
   20th-century drawing for 18-gun brigs).

## 10. What I could not verify
- Mast rake, sail camber (10%), cloth width (24 in), ratline spacing, the oar's blade and loom sizes: no source read.
- Which brig size Steel's brig rigging table (1806, leaf 215) is for (its heading was not read), and whether "four pair
  of shrouds" means four or eight a side (the table's 8 deadeyes is read as four a side).
- The sloop's "topgallant-mast to the rigging-stop, four-sevenths of the length of the mast" (taken as 4/7 of the
  topmast part).
- Steel's brig and sloop wales, channels, wing transom and sternpost heights: located (leaves 283-293) but not yet read.
- The frigate's full table: diagonals and end timbers transcribed; the other cells only seen.
- The canoe's, runabout's and launch's float lines: to measure on the sheets in phase 2; no weights read.
- Colours of the HAER craft: the photos were not opened.
- Beams: the tables' sheer half-breadths give 0.978 m (skiff) against the data page's 0.997 (over the gunwales?), and
  2.407 m (gillnetter) against 7'9" = 2.362 m: the gillnetter's table is wider than its listed beam; not explained.
- Plate 10 (brig) of the *Art of Rigging*, and RMG plans of 36-gun frigates: not viewed.
- Steel's tables are printed to the ¼ in; two cells look misprinted (sloop after body, timber 4, third diagonal "7-4½"
  less than timber 6's 7-9; skiff station 8 WL 0-3-0 "1-10-6" for 0-10-6): faired and recorded.

## 11. As built

Phase 3, 2027-01-01, on the fixed kernel (tpme `claude/kernel-fixes` = modelling-editor ec3c4ce9, manifold-3d 4.0.0).
Every row below is from run.mjs's check reports (tmp/props-set/<id>/check-report.md), all **ALL PASS** at every level,
variant and pose listed. Triangles are LOD 0 / 1 / 2. GPU review: ANGLE Metal on the boats lane (sheet:
scratchpad glbrender/out-all1/sheet.png, 103 views; the 1.8 m figure off each footprint's front-left corner, clear of
every camera).

### 11.1 Built and passing gate 2's measured checks

| Asset | Triangles | Variants / poses | Key measured rows |
| --- | --- | --- | --- |
| brig | 63,356 / 29,828 / 12,348 | `copper` (65,818 / 31,340 / 13,112); pose sails furled (50,432) | 112 offsets (16 timbers, 4 diagonals) worst 1.0 mm; displacement 285.93 m³ kernel = JS (293 t); C_B 0.549; waterlines fair between the quarter points; 16 spars ±5 mm of Steel's rules; masts at 1/7 and 3/5, raked 1° and 3°; extreme length 25.298 ±0.03, moulded B_WL 6.858 ±0.02; sail camber 10 ± 0.5%; 22 resting pairs; ~680 box-overlapping pairs checked clear; rudder ±35° clear |
| gillnet-boat | 30,768 / 11,880 / 4,878 | `net` (31,150 / 11,998 / 4,924); pose rudder 35° | 118 offsets worst 3.2 mm; WL beam 2.318 m (2.321 ±4 mm); displacement 4.763 m³ kernel = JS; rudder ±35° clear; the net roller turns about its 25.5° axis (45-270°) clear |
| motor-launch | 14,122 / 6,746 / 2,630 | — | 86 offsets worst 1.4 mm; floating WL 0.175 ft under the scribed WL (sheet 2, measured); 0.776 m³ |
| runabout | 29,092 / 10,702 / 3,600 | pose engine hatch 80° | 131 offsets worst 1.0 mm (with the seams' grooves); DWL solved for 2.700 m³; 7 seams a side, grooves' floors 1.86-1.90 mm in; hatch 0-80° and rudder ±35° clear |
| dugout-canoe | 10,808 / 3,924 / 1,344 | `paddles` (10,928 / 4,012 / 1,400) | 78 offsets worst 3.3 mm; DWL solved for 0.220 m³ (−0.127 ft from WL0) |
| river-skiff | 21,704 / 7,242 / 2,946 | pose oars out (21,704) | 72 offsets worst 3.7 mm (on the lands' envelope); DWL solved for 0.225 m³; oars out: blades' middles on the WL, each oar ±35° clear, the pair's stroke clear at 15 angles |
| oar | 1,176 / 468 / 140 | `straight` | 2,286.0 mm; spoon 15 mm at the blade's end (mesh) |
| ship-anchor | 2,026 / 894 / 352 | — | length 2,700.0 mm; stock/length and span/length within 1% of RMG EQS0014 (mesh); arms 45.0° |
| ship-cannon | 4,484 / 2,092 / 792 | `pounds-12`, `pounds-24` | bore 25/24 shot (probes ±0.5 mm clear/meet); 15 calibres; trunnions at 3/7; cheek 4⅔ shot |
| windlass | 2,688 / 1,192 / 392 | `sloop` (2,212 / 1,076 / 308) | barrel 4,521 mm (14'10"); Ø 394 / 292 mm across the flats; spindles 1,372 / 1,219 mm; barrel turns 0-270° clear |
| coasting-sloop | 46,428 / 23,162 / 8,416 | pose sails furled (36,712) | 103 offsets (13 timbers, 5 diagonals) worst 1.2 mm; displacement 103.40 m³ kernel = JS (106 t); C_B 0.540 (mean draught 8 ft); waterlines at 2, 4, 5.5 ft fair above the rising line; 8 spars ±5 mm of Steel's sloop rules (mast 19.050, boom 12.700, bowsprit 10.583 m steeved 6.1°, derived), topgallant mast 2.721 m to its stop; mast 5.283 m abaft the fore perpendicular, raked 2.00° to the load line; extreme length 17.077 m (56-1 ±0.03); breadth 5.131 m over the planking; 15 resting pairs; rudder ±35° clear about the raked post; windlass barrel 0-270° clear |
| frigate | 151,646 / 61,948 / 18,836 | pose sails furled (133,910) | 139 offsets (17 timbers, 6 diagonals) worst 9.3 mm; displacement 1310.70 m³ kernel = JS (1343 t); C_B 0.497; waterlines at 6, 12, 16 ft fair above the rising line; 22 spars ±5 mm of Steel's ship rules (main mast 26.695 m); masts at 1/9, 5/9 and 4/26 from the after perpendicular, raked 1°, 3°, 4°; gun-port sills 7.666 ft over the water at dead-flat (Steel 7'8"); extreme length 49.301 m to the billet; breadth 11.684 m over the planking; 104 resting pairs (52 gun trucks on the deck among them); rudder ±35° clear |
| life-ring | 2,976 / 1,152 / 256 | — | OD 750 mm (≤ 800); ID probes 438 clear / 442 meet on the union of the body (no longer one probe per sector: the kernel's union is sound now, and the row checks the union keeps every part's volume); grabline 3.0 m in 4 equal loops; Ø 9.5 mm |

Changed by the kernel fix: gillnet −150 triangles, anchor −14 / −40, launch +10 / −8 / −2, runabout −158 before its
seams, skiff −6 / −126 / −22 (polyfill triangulation); no row changed from PASS.

### 11.2 The hull method as built (hull-kit/), and where it departs from section 0.2
- Sections: the ordering and centripetal Catmull-Rom of 0.2 step 2-3. A table point within one girth spacing of a piece's
  end (a chine's hook, a rabbet) takes the vertex next to that end, so the chord does not cut across it.
- Lengthwise (departure from step 4): the table is first **densified along its own rows** (each waterline's
  half-breadths and each buttock's heights through a monotone cubic along the stations: the battens), then lofted column
  by column with monotone cubics x(z), y(z). Centripetal Catmull-Rom along the girth rows put sub-millimetre humps between
  stations that showed as inflections; the batten loft has none and still passes through every table column.
- Fairing (step 5): `fairRow` nudges a station whose curvature reverses the middle body's, each point ≤ 3 mm, listed in
  each report ("faired points"). The **middle body** is the flat of the keel (the rabbet within 1 in of its lowest)
  **and** within the quarter points: the quarter points alone took in the gillnetter's run, where its WL 1-9 hollows into
  the deadwood by 5.5 mm in the table itself (beyond any fairing tolerance).
- Offsets (section 3): every table entry is probed by a 1 mm bar through the planking; the error counts **normal to the
  skin** (a waterline grazing a flat bottom reads far along the bar for a hair off the surface). Buttocks beyond a
  section's widest point are a rail's (the canoe's gunwale) and are probed on it.
- The skiff is lapstrake: the table is the lands' envelope; the strakes' lower lands lie on it and step in by the plank
  between lands, so its offsets are probed on the envelope (a helper solid made and deleted in the check) and the strakes
  touch each other only on the lands. Hand-faired: buttock 0-6-0 at station 9, −2.5 mm (it and WL 0-3-0's 0-6-2 cannot
  both lie on a bottom rising from the keel).
- Shells: the inner skin is clamped to the keel's and stem's sides and the rim cut level; parts fitted inside (decks,
  soles, clamps) are slabs cut by the kernel to the inner skin, so they share its triangles; quads are split on their
  shorter diagonal everywhere so two meshes on one surface triangulate it alike. Strips on the skin (rub rails, the
  lifting strake, chine strips) are made into the planking and have the hull's outer volume taken out of them.

### 11.3 Departures by asset (and why)
- **gillnet-boat**: the 24" net drum is not on the 2010 drawings (D on sheet 1 is the net roller): left out; `net` heaps
  the net on the forward sole. The net roller (D) was measured again on sheet 1 at 400 px/ft: its axis is 25.5° off the keel in plan (not 20°), its
  middle 1.40 ft to starboard at 5.03 ft, Ø 0.535 ft, 2.0 ft long, inside the forward cockpit's coaming on a stand of two
  cheek plates and a tie bar (the phase-2 roller sat 2.35 ft out, in the coaming: a real clash, which its boxes-only
  allowance hid; the new motion check found it). It turns about that axis, 45-270°, clear of everything. The stand on
  the sole and the roller's top 1 in over the coaming are chosen (the profile does not show it). Ribs and clamp at LOD 0
  only; the sole stops 25 mm inside the ribs on bearers. Bottom red, boot line 2 in over the painted WL (chosen).
- **motor-launch**: the sedan top's sides are open (the sheet shows the openings' outline, no glass); seats, engine box
  and bench are plain boxes fitted to the hull (sizes chosen); no seams (strip-planked, smooth).
- **runabout**: the printed transom sheer height 3-7-1 is read 2-7-1 (the drawn transom's top 2.78 ft at the crown;
  station 10's sheer 2-8-5+); the stem's rabbet is its face set 0.30 ft aft (the drawn inner line, measured at two
  heights) into the forefoot's knee; the raised house with three ports a side (sheet 1, 20.5-27.2 ft) is taken as the
  engine's hatch (the V-12 stands above the deck), the cockpits fore and aft of it. Phase 3: carvel seams on the varnished
  topsides at LOD 0: the girth from the chine to the sheer lined off in 8 equal strakes at every column (4.0 in amidships,
  sheet 1's outboard profile), each seam a 3 × 2 mm groove built into the skin (hull-kit grooveRows: each seam takes the
  place of one loft row, so the grooves follow the grid; no boolean) with a pale caulk wedge (`paint-white`) 0.5 mm under
  the surface; measured: each midship groove's floor 1.86-1.90 mm in (2.00 less the probe's box). The bottom's seams are
  painted over (none drawn). The first try with kernel-cut grooves added 9k triangles (over the 30k budget).
- **dugout-canoe**: canvas 2 mm over a 23 mm log wall (25 mm in all); the log's solid ends beyond where the canoe is
  0.25 ft wide at the sheer; the gunwale rail stops 0.25 / 0.20 ft short of the tips; the canvas black and the inside
  bare cedar (photos not checked).
- **river-skiff**: the keel plank 3¼ in wide amidships narrowing to 1½ in at the end stations (the table's 3 in waterline
  is 1⅜ in off the centre line there); the stems' rabbets set 0.15 ft in from their faces; decks 2.4 ft long; no coamings
  or stern seat; oars shipped on the thwarts. Phase 3, pose `oars out`: the oars at the forward rowing station, each
  leathered loom between its tholepins 1 mm over the outwale, the blade squared (spooned face aft) with its middle on the
  waterline (droop 11.5°). The tholepins are now 3¼ in apart (was 2½: the 49 mm leather did not fit between them), so
  the loom swings ±35° from square (1 mm clear at 38.9°); ±60° (section 3) would need 5 in between the pins, which cannot
  hold an oar: ±35° taken. The 7'6" oars' handles pass the centre line by 171 mm each (the pins 0.96 m apart), so the
  port oar leads by 13.3° (left hand ahead, as scullers row); the two oars swept together through the stroke (each
  within ±35° of square, 15 angles) stay clear (kernel), each oar's own sweep leaves the other out (`ignore`).
- **oar**: the leather is kept at every level (spec 4 dropped it at LOD 1 for its 2 mm thickness, but its colour over
  0.4 m is many pixels): corrected.
- **ship-anchor**: the `upright` variant is dropped: a wooden-stocked anchor has one stable rest (on its stock or ring and
  one bill, the crown up), which the model takes; standing it upright needs a stand.
- **ship-cannon**: the `recoiled` pose is dropped (no ship's side to rig the breeching to in a standalone model).
- **windlass**: spindles square (4-sided) at LOD 1-2; the hoops plain at LOD 2; the pawl hangs 30 mm clear of the teeth.
- **life-ring**: the body is a chain of sectors (orange, the 0.5 mm-proud bands, the 4 mm seizings) sharing faces;
  LOD 2 rests on its bands (no seizings).

- **brig** (phase 3; hull-kit/steel.mjs, rig.mjs): the moulded sections keel to rail: the rabbet, the deadwood's side up
  to the fin (the cutting-down less its least: the table gives no rising line, chosen), the diagonals' points, the
  breadth held vertical between its heights, the top timber, the rail (the topside line, or the top timber + 0.78 ft);
  every table point on a loft vertex at LOD 0 (the 1.3 ft girth spacing's chords sagged 13-21 mm before). The stem's
  rabbet a quarter ellipse from the keel 7 ft abaft the perpendicular to 14 ft, then raking 2 ft forward to the head; the
  square tuck with the wing transom at 14 ft (8.3 ft half-breadth) on a 1 ft post; the counter rakes aft 4.75 ft at the
  taffrail, derived from Steel's extreme length (83-0) less the head's rake; all chosen, the sheer draught not read.
  The deck 4'4" under the top-timber line at the side with a 6 in round-up; floors, keelson and mast steps inside. Wales
  (main 14 in, channel 8 in), the ochre strake, rail and taffrail, channels with 4 shrouds a side and backstay stools
  15-22 ft abaft each mast (so the backstays lead abaft the tops), deadeyes, lanyards and chain plates. Masts raked 1°
  and 3°; lower mastheads 6 in a yard (Steel), topmast heads 4 in a yard (chosen); lower yards 2 m under the trestle
  trees; topsail and topgallant feet roached to 0.4 m over the top (or trestle trees) and leaned 0.45 m forward there,
  clear of the tops and the stays (chosen: the foot's gore); the pose `sails furled` lowers the topsail and topgallant
  yards onto the caps (as they were to furl: a departure from 0.3's "spars stay"). The bowsprit steeved 30° bedded on
  the stem's head; the jib boom on its top; the fore topmast stay to the bowsprit's end beside the jib boom. The rudder
  and stock turn in a helm port through the counter, ±35° with the tiller. Not built: the stern lights, the hawse holes
  and scuppers, running rigging (braces, halyards, sheets), the bolt-ropes and cloths, the billet head, catheads' anchors.

- **coasting-sloop** (phase 3 finish; coasting-sloop/coasting-sloop.mjs): built square to the keel and turned by the keel's
  drag (steelHull `trim`: every mesh through W, the load line level at y = 0, the hull centred after the turn; the brig's
  result is byte-identical, 12 of 12 command and GLB files). Departures: after body timber 4, diagonal 3 printed 7-4½ read
  8-4½ (the other diagonals' steps); timber 2's main half-breadth faired out 1.5 mm (the battens from the dead-flat's
  maximum reverse 0.073 in there); the breadth row checks the table's 16'6" moulded + 2 in plank (16'10", 5.131 m), not the
  dimension table's 16'8" (the body table is 1 in a side wider than its 16'4" moulded; the frigate's likewise); the
  fairness row counts only above the rising line (below it a waterline runs into the floor's hollow against the deadwood;
  the brig's row label changed, its result did not); LOD 1 keeps LOD 0's floor-to-breadth vertices and the table points on
  vertices (with fewer, a 2 mm reversal at timber 2). A scan of every half foot finds one more reversal, 0.078 in at 3.5 ft,
  36.7 ft abaft the fore perpendicular: the run's hollow inside the after quarter point, left as the table gives it.
  Chosen: the stem's rabbet through the table's forefoot (E, F, G) meeting the keel 8.85 ft abaft the perpendicular; the
  wing transom 9 ft; the head raked 1 ft, so the counter overhangs 3.08 ft; the deck 9'8" over the ceiling at dead-flat,
  2 in under the top-timber line (a low rail: the table's topside is 4 in over the top timber); one wale high, 1 ft under
  the top-timber line (the brig's wale heights are at the sloop's load line) and the ochre sheer strake; the mast's taper;
  the stop trees, cap and topgallant mast's pole (1/3 of it); the yards' slings; the square sails' feet straight and leaned
  0.5 m forward (no roach); boom 4°, gaff 40°. Steel's sloop windlass (its bitts outside the barrel, 4.57 m) fits only
  where the deck is widest: it stands 14.0 ft abaft the perpendicular (LOD 2: 14.7), against the mast, squared to the
  deck's 5.5° slope, the rail notched round its bitts (the bitts against the side, as small craft had them); no fore
  hatch. The rail starts where the planking lies under its rim (at the stem's face the sections are thinner than the
  plank). Not built: running rigging, the cloths and bolt-ropes, hawse holes, scuppers, stern lights.
- **frigate** (phase 3 finish; frigate/frigate.mjs): the table transcribed in full (hull-kit/offsets.mjs FRIGATE, the
  renders in scratchpad boats/frig/). Read: the rising row is the floor's height at the rising half-breadth ("rising height
  is 12 feet at dead flat; above which all the other rising heights must be set off"); after body timber 29's lower height
  of breadth printed 22-9 (over its upper 22-6) read 22-3. The first diagonal at X and 30 (0'8" long) lies within the
  stem's and post's chosen siding: those two entries are on the deadwood and not probed (the offsets row's 139 are the rest). Timber 11's fifth diagonal faired out 3 mm. The sweeps' radii are not
  used (the section passes through the diagonals and breadths, as the brig's). The floor-to-breadth piece is resampled at 24
  with the points within two spacings of the fin taken onto vertices (hull-kit fitSection `nearEnd`; even spacing alone
  sagged 16 mm at timber 25); halfShell cuts a flared top level (the bow's topside leans out; the brig and sloop are
  unchanged). Breadth as the sloop's: the table's 37'8" + 4 in plank (11.684 m), not 38'2". Chosen: the stem (moulded 1'5",
  sided 1'2"-1'4", rabbet meeting the keel 8.2 ft abaft, head 33 ft, raked 2.5 ft); the wing transom 22 ft; the counter 6 ft;
  the knee of the head and a plain billet (no figure) reach the extreme 161'9"; the gun deck with its ports' sills 2'0"
  over it (so 7'8" over the water at dead-flat, Steel), 13 ports a side 2'9" x 2'8", 8'6" apart from 20 ft, the lids raised
  100°; the forecastle (to 32 ft) and quarterdeck (from 88 ft) 6'6" over the gun deck; the mizen topmast 3/5 of its mast;
  masts' rake fore 1°, main 3°, mizen 4° to the load line; 6 (mizen 5) shrouds a side; backstays on stools 18, 30 and 14 ft
  abaft their masts (the mizen's cannot go far enough aft: its topmast backstays bear on the top's after rim, an allowed
  overlap); topsail and topgallant yards lowered onto the caps when furled (the brig's departure). Guns: 26 eighteen-pounders
  (the cannon model, 20 calibres) run out at the gun-deck ports, each squared to the plane through three of its trucks on
  the deck as laid and 0.3 mm over it; at the frigate's LOD 0 and 1 they are the cannon's LOD 1 and 2 (26 guns at 4,484
  triangles would be 117k), at LOD 2 only the muzzles. Not built: the 10 quarterdeck and forecastle guns and their ports,
  the capstan's bars, the wheel (a tiller under the quarterdeck), stern galleries and lights, gangways, hammock nettings,
  running rigging, the spritsail yard.

### 11.4 Not done
- **Photo comparisons** (solved cameras, IoU, feature lines): not done. The ships' references are plans and their
  spec ratios (measured on the models, 2027-01-01): sloop boom / extreme length 0.743 (Trial 0.74); mast truck over the
  load line / length between perpendiculars 1.10 (topgallant truck 1.30; Trial 1.0); brig main truck / length 1.159
  (ZAZ4648 1.15), fore yard / breadth 1.85 (1.85); frigate gun-deck length / breadth 3.59 (spec 3.6). The HAER craft have
  LoC photographs (ny2433, or0592, ny2456, wa0807, wa0865) and the anchor RMG's object photo: none solved yet.
- (fixed) Brig `copper` variant: its LOD 2 / LOD 0 was 0.202 once run.mjs built every variant at every level; the brig's
  LOD 2 deck and fit-out now sample 12 stations, 2.2 m apart (was 16; the sheer's chord sag under a pixel at 445 m):
  LOD 2 12,348 (default) and 13,112 (copper, 0.199); LOD 0 and 1 unchanged.
- The era facet (question 6) is the parent's; the catalog data is in boats-set.catalog.json.

## Appendix A. Transcribed offsets (ft-in-eighths unless said; `+` = +1/16 in; `-` before = below the datum)

### A.1 Brig of 170½ tons (Steel 1805, leaves 275-276; ft-in, fractions of an inch)
Diagonals: 1st middle-line height 7-4, base 4-5½; 2d 12-3½, 7-5¾; 3d 17-5¼, 10-7½; 4th 19-8¾, up the side line 6-0.

| Fore body | ⊕ | D | F | H | K | L | M | N |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| station from fore perp | 30-0 | 22-5 | 18-5 | 14-5 | 10-5 | 8-5 | 6-5 | 4-5 |
| lower height of breadth | 9-7 | 9-10 | 10-3 | 10-9¼ | 11-8 | 12-2¼ | 12-10 | 13-9 |
| upper height of breadth | 12-1¼ | 12-1½ | 12-2¼ | 12-6 | 13-0 | 13-4¼ | 13-9 | 14-3¼ |
| top-timber height | 16-4 | 16-4½ | 16-6 | 16-8 | 16-11 | 17-1½ | 17-4 | 17-8 |
| topside | … | … | 17-3 | 17-5½ | 17-9 | 17-11¼ | 18-2¼ | 18-6 |
| cutting down | 1-2 | 1-2 | 1-3 | 1-6 | 2-2 | 2-11 | 4-4 | |
| main half-breadth | 11-3 | 11-3 | 11-3 | 11-1¼ | 10-8 | 10-2 | 9-5½ | 8-1 |
| top-timber half-breadth | 10-6 | 10-6 | 10-6 | 10-4½ | 10-2 | 9-11 | 9-4½ | 8-4½ |
| diagonal 1 | 8-1 | 7-11½ | 7-8¼ | 7-3 | 6-3½ | 5-6½ | 4-6 | 2-6½ |
| diagonal 2 | 13-3 | 13-0 | 12-8 | 11-11 | 10-9 | 9-9 | 8-6 | 6-6 |
| diagonal 3 | 17-7 | 17-5 | 17-0¼ | 16-2½ | 14-10 | 13-8¼ | 12-3½ | 10-3½ |
| diagonal 4 | 17-3½ | 17-2 | 16-11 | 16-4½ | 15-3¼ | 14-4 | 13-0¼ | 11-2 |

| After body | 4 | 8 | 12 | 14 | 16 | 18 | 20 | 22 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| station from after perp | 38-11 | 30-11 | 22-11 | 18-11 | 14-11 | 10-11 | 6-11 | 2-11 |
| lower height of breadth | 9-8 | 10-0¾ | 10-9 | 11-2¾ | 11-9½ | 12-6½ | 13-5¼ | 14-8¼ |
| upper height of breadth | 12-2 | 12-4½ | 12-10¼ | 13-2½ | 13-7½ | 14-1¾ | 14-9 | 15-6½ |
| top-timber height | 16-5 | 16-7¾ | 16-11¾ | 17-3 | 17-6½ | 17-10¾ | 18-3½ | 18-9½ |
| topside | … | 17-5¼ | 17-9 | 18-0½ | 18-4 | 18-8 | 19-0¾ | 19-7¼ |
| cutting down | 1-2½ | 1-4 | 1-7 | 1-10 | 2-3¼ | 2-11¼ | 4-4¼ | |
| main half-breadth | 11-2¾ | 11-1 | 10-10½ | 10-8¼ | 10-5½ | 10-2½ | 9-10½ | 9-5½ |
| top-timber half-breadth | 10-5¼ | 10-3½ | 10-0½ | 9-10 | 9-7½ | 9-4¼ | 9-0 | 8-7 |
| diagonal 1 | 7-11½ | 7-7½ | 6-10 | 6-3¼ | 5-6½ | 4-7½ | 3-2½ | 1-3 |
| diagonal 2 | 13-0½ | 12-6 | 11-4¼ | 10-7 | 9-7 | 8-3½ | 6-6½ | 3-9½ |
| diagonal 3 | 17-4½ | 16-10 | 15-7½ | 14-9 | 13-9 | 12-5 | 10-8 | 7-11 |
| diagonal 4 | 17-2 | 16-9½ | 16-1 | 15-5¼ | 14-9½ | 13-9¼ | 12-7¼ | 10-5 |

### A.2 Frigate of 36 guns (Steel 1805, leaves 271-272): transcribed in full in hull-kit/offsets.mjs FRIGATE (phase 3)
Diagonals: 1st middle 8-0, base 7-4; 2d 12-0, 13-2; 3d 15-8, 18-1; 4th 19-2½, side 3-8½; 5th 22-2, side 7-10½;
6th 28-0, side 11-8. Fore ⊕: station 61-7, lower/upper height of breadth 17-3 / 18-11, top-timber 27-0, main
half-breadth 18-10, top-timber half-breadth 16-9, diagonals 9-4, 13-11½, 17-0, 19-4, 20-10½. After timber 30: station
2-10, main half-breadth 13-7, top-timber half-breadth 12-2½. "Rising height is 12 feet at dead flat." The rest: phase 2.

### A.3 Coasting sloop of 60 tons (Steel 1805, leaves 277-278)
Diagonals: 1st middle 4-6, base 4-11½; 2d 5-10½, base 6-4½; 3d 7-7, side 0-10½; 4th 9-4, side 3-2½; 5th 12-3, side 4-9.

| Fore body | ⊕ | A | C | E | F | G |
| --- | --- | --- | --- | --- | --- | --- |
| station abaft fore perp | 19-5 | 15-8½ | 11-5½ | 7-3½ | 5-2 | 3-0¼ |
| lower height of breadth | 5-10 | 6-1½ | 6-7 | 7-4 | 7-11¾ | 8-9 |
| upper height of breadth | 7-2 | 7-4½ | 7-8 | 8-3 | 8-7 | 9-1 |
| top-timber height | 10-10 | 10-11½ | 11-2½ | 11-6 | 11-9 | 12-0½ |
| cutting down | 0-10 | 0-10¼ | 1-0¼ | 1-6 | | |
| rising line | 0-5 | 0-6½ | 0-11 | 1-11 | 2-9½ | 4-3½ |
| lower edge of stem rabbet | | | | 0-2½ | 1-2 | 3-4 |
| main half-breadth | 8-3 | 8-2½ | 7-11½ | 7-3 | 6-5 | 4-9 |
| top-timber half-breadth | 7-8 | 7-8 | 7-5 | 6-10 | 6-2 | 4-8 |
| diagonals 1 to 5 | 5-11, 7-5, 9-0, 9-10, 11-0 | 5-9½, 7-3½, 8-11, 9-9, 10-11½ | 5-2¾, 6-8½, 8-4, 9-3, 10-6 | 4-2¼, 5-7, 7-2¼, 8-2¼, 9-6 | 3-1½, 4-4, 6-0, 7-1, 8-5 | 1-1, 2-3, 3-8, 4-10, 6-2½ |

| After body | 2 | 4 | 6 | 8 | 10 | 12 | 13 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| station from after perp | 26-8 | 22-4 | 18-2½ | 13-11 | 9-10 | 5-7½ | 3-6 |
| lower height of breadth | 5-10½ | 6-0½ | 6-4 | 6-10¼ | 7-8 | 8-8½ | 9-4¼ |
| upper height of breadth | 7-2½ | 7-4 | 7-7 | 8-0 | 8-6 | 9-3 | 9-8¼ |
| top-timber height | 10-10 | 10-11½ | 11-2 | 11-5 | 11-9 | 12-3 | 12-7 |
| topside | | | 11-6 | 11-9 | 12-1 | 12-7 | 12-11 |
| cutting down | 0-10¼ | 0-11½ | 1-1½ | 1-6 | 2-2 | 3-8 | |
| rising line | 0-7¼ | 0-11½ | 1-6 | 2-6 | 3-11½ | 6-0 | 7-7 |
| main half-breadth | 8-1 | 7-11½ | 7-9¼ | 7-5 | 7-0 | 6-6 | 6-2 |
| top-timber half-breadth | 7-8 | 7-6 | 7-4 | 7-0¼ | 6-8 | 6-2 | 5-9½ |
| topside half-breadth | | | 7-3¼ | 6-11½ | 6-7½ | 6-1 | |
| diagonal 1 | 5-8 | 5-3 | 4-7 | 3-9 | 2-8 | 1-3½ | |
| diagonal 2 | 7-2 | 6-9 | 6-0 | 5-0 | 3-9 | 2-2 | 0-9 |
| diagonal 3 | 8-9 | 7-4½ (sic) | 7-9 | 6-8 | 5-5 | 3-7 | 1-10 |
| diagonal 4 | 9-7 | 9-4 | 8-11 | 8-1 | 7-2 | 5-5 | 3-8 |
| diagonal 5 | 10-10 | 10-8¼ | 10-4 | 9-9 | 9-0½ | 7-10 | 6-11 |

### A.4 St. Lawrence River Skiff (HAER NY-561, sheet 1)
Stations (x from the end at x = 0): 1 1-3-0, 2 2-6-0, 3 3-9-0, 4 5-0-1, 5 6-3-0, 6 7-6-0, 7 8-9-1, 8 10-0-0, 9 11-3-0,
10 12-5-7, 11 13-9-0. Ends: SHEER column (end heights).

| Row | end | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | end |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| B 0-6-0 ht | 1-9-0 | 1-2-5 | 0-4-4 | 0-2-6 | 0-1-6 | 0-1-3 | 0-1-3 | 0-1-5 | 0-2-1 | 0-3-1 | 0-5-4 | | 1-9-1 |
| B 1-0-0 ht | 1-6-2 | | | 0-6-2 | 0-3-5 | 0-2-5 | 0-2-4 | 0-2-5 | 0-3-6 | 0-6-6 | | | 1-6-3 |
| B 1-6-0 ht | 1-3-7 | | | | | 0-7-6 | 0-6-7 | 0-7-7 | | | | | 1-3-5 |
| sheer ht | | | | | | 1-3-1 | 1-2-6 | 1-3-0 | | | | | |
| WL 0-3-0 hb | | 0-1-6 | 0-4-3 | 0-7-1 | 0-11-0 | 1-1-3 | 1-2-2 | 1-1-3 | 1-10-6 (sic: 0-10-6) | 0-6-2 | 0-3-1 | 0-1-3 | |
| WL 0-6-0 hb | | 0-3-4 | 0-7-3 | 0-11-4 | 1-2-6 | 1-4-6 | 1-5-5 | 1-5-0 | 1-3-0 | 0-11-2 | 0-6-4 | 0-2-6 | |
| WL 0-9-0 hb | | 0-4-5 | 0-9-4 | 1-1-4 | 1-4-6 | 1-6-2 | 1-6-6 | 1-6-3 | 1-4-7 | 1-1-5 | 0-8-7 | 0-3-7 | |
| WL 1-0-0 hb | | 0-5-3 | 0-10-4 | 1-2-4 | 1-5-3 | | | | | | 0-10-2 | 0-5-0 | |
| sheer hb | | 0-6-0 | 0-10-7 | 1-3-0 | 1-5-3 | 1-7-1 | 1-7-2 | 1-6-7 | 1-5-1 | 1-2-4 | 0-10-4 | 0-5-6 | |

Sheer heights at stations 1-4 and 8-11 are not in the table: the sheer is a fair curve through the five given heights
(ends, 5, 6, 7) and the sheer plan's line digitised at its scale (1½" = 1'-0").

### A.5 Salish canoe (HAER wa0865, sheet 1); heights from WL0
Stations: 1 1-0-0, 2 2-6-0, 3 4-0-0, 4 5-6-0, 5 7-0-0, 6 8-6-0, 7 10-0-0, 8 11-6-0, 9 13-0-0, 10 14-6-0.

| Row | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| buttock 1 (3 in) | 0-10-3+ | -0-1-4 | -0-6-7+ | -0-7-7 | -0-8-1 | -0-8-1 | -0-8-0 | -0-7-2+ | -0-3-7 | 0-6-0 |
| buttock 2 (6 in) | | 0-3-4+ | -0-4-1 | -0-7-4+ | -0-8-0+ | -0-8-0 | -0-7-5+ | -0-6-0 | 0-0-1+ | |
| buttock 3 (9 in) | | 0-6-7 | -0-0-6+ | -0-5-5+ | -0-7-1 | -0-7-1+ | -0-6-3 | -0-3-0+ | 0-3-2+ | |
| buttock 4 (12 in) | | | 0-4-0 | -0-2-4+ | -0-4-5 | -0-4-6+ | -0-3-2+ | 0-0-7+ | | |
| buttock 5 (15 in) | | | | 0-3-4+ | 0-0-1+ | 0-0-0+ | 0-2-0 | | | |
| gunwale top | 1-1-6 | 0-10-0 | 0-7-3+ | 0-5-6 | 0-5-0+ | 0-4-4+ | 0-4-6 | 0-5-2+ | 0-6-5+ | 0-9-6+ |
| gunwale bottom | 1-0-3 | 0-7-6+ | 0-5-1+ | 0-3-5+ | 0-2-5+ | 0-2-1 | 0-1-6+ | 0-2-3+ | 0-4-1+ | 0-8-5+ |
| sheer | 0-11-5+ | 0-7-0 | 0-4-5+ | 0-3-2 | 0-2-2+ | 0-1-6 | 0-1-3 | 0-2-0 | 0-3-6+ | 0-8-1+ |
| rabbet | 0-7-3 | -0-5-7 | -0-7-1+ | -0-8-0 | -0-8-1 | -0-8-1+ | -0-8-2 | -0-7-4+ | -0-6-0+ | 0-2-2+ |
| WL 0 hb | | 0-3-6 | 0-9-5 | 1-1-3+ | 1-2-7+ | 1-3-0 | 1-2-0 | 0-11-3 | 0-5-7 | |
| WL -1 hb | | 0-2-4 | 0-7-0+ | 0-11-5+ | 1-1-2+ | 1-1-2+ | 1-0-2 | 0-9-0+ | 0-3-4+ | |
| WL -2 hb | | | 0-4-3 | 0-8-5 | 0-10-5 | 0-10-6+ | 0-9-4 | 0-6-0 | | |
| gunwale hb | 0-5-4 | 0-10-3 | 1-1-4 | 1-3-5 | 1-4-6 | 1-4-6 | 1-4-0 | 1-2-1+ | 0-11-2 | 0-5-7 |
| gunwale bottom hb | 0-5-0 | 0-9-6 | 1-0-7 | 1-3-0+ | 1-4-0+ | 1-3-7+ | 1-2-7 | 1-1-0 | 0-9-7+ | 0-5-0+ |
| sheer hb | 0-3-7+ | 0-9-0 | 1-0-4 | 1-2-6 | 1-3-7 | 1-3-6 | 1-2-5+ | 1-0-5+ | 0-9-4+ | 0-4-7 |
| rabbet hb | 0-0-3+ | 0-0-6+ | 0-0-7+ | 0-0-7 | 0-0-7 | 0-0-7+ | 0-0-7+ | 0-0-7+ | 0-0-7 | 0-0-4+ |

### A.6 Gillnetter ENDEAVOR (HAER OR-168, sheet 2); heights above the baseline
Stations: 1 1-9-0, 2 4-0-0, 3 6-3-0, 4 8-6-0, 5 10-9-0, 6 13-0-0, 7 15-3-0, 8 17-6-0, 9 19-9-0, 10 22-0-0, 11 24-3-0,
12 26-6-0, T (transom, 0'-10⅛" aft of 12).

| Row | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | T |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| B 0-8-0+ | 3-5-2 | 1-7-7 | 1-3-6+ | 1-2-6 | 1-2-5 | 1-2-4 | 1-2-0 | 1-2-3 | 1-4-4 | 1-7-1 | 1-8-5+ | 1-8-5 | 1-8-1 |
| B 1-4-0+ | 5-9-2 | 2-7-6 | 1-9-1+ | 1-6-1+ | 1-5-1 | 1-4-4+ | 1-4-2 | 1-4-5+ | 1-6-2+ | 1-8-0+ | 1-8-7+ | 1-8-7 | 1-8-6 |
| B 2-0-1 | | 3-11-6 | 2-3-5 | 1-9-6 | 1-7-6 | 1-6-6 | 1-6-4+ | 1-6-6+ | 1-8-2 | 1-9-1 | 1-9-5+ | 1-10-0+ | 1-10-1 |
| B 2-8-1+ | | | 3-4-7+ | 2-2-7+ | 1-10-6+ | 1-9-2 | 1-8-7 | 1-9-1+ | 1-10-2 | 1-10-5 | 1-11-3 | 2-1-0+ | 2-2-0 / 4-1-4+ |
| B 3-4-1+ | | | | 3-6-7 | 2-5-1+ | 2-1-3 | 2-0-3+ | 2-0-5 | 2-1-5 | 2-2-5 | 2-6-3+ | | |
| sheer | 5-11-0+ | 5-6-0 | 5-1-4+ | 4-9-7 | 4-7-2 | 4-5-3+ | 4-4-0+ | 4-3-3 | 4-3-1+ | 4-3-3+ | 4-3-7 | 4-4-4 | 4-4-6 |
| rabbet | 1-8-4 | 1-0-5+ | 1-0-1 | 1-0-5+ | 1-1-0+ | 1-1-4 | 1-1-0 | 1-0-7+ | 1-3-1 | 1-6-3+ | 1-8-4 | 1-8-2 | 1-7-5+ |
| keel | 1-3-7 | 0-9-6 | 0-10-4 | 0-10-6+ | 0-11-0+ | 0-11-2+ | 0-11-0+ | 0-10-7 | 0-9-7+ | 0-5-2 | 1-8-4 | 1-8-2 | 1-7-5+ |
| WL 1-9-0 hb | 0-2-0 | 0-8-7 | 1-3-6+ | 1-10-3+ | 2-3-5 | 2-7-3+ | 2-8-5 | 2-7-4 | 2-3-2 | 1-11-3+ | 1-5-5 | 1-5-0+ | 1-6-2 |
| WL 2-9-0 (DWL) hb | 0-5-6+ | 1-4-6+ | 2-4-0+ | 3-0-5+ | 3-6-0 | 3-8-5+ | 3-9-5+ | 3-9-5 | 3-9-3+ | 3-7-6 | 3-4-7+ | 3-1-3+ | 3-0-0 |
| WL 3-9-0 hb | 0-9-0 | 1-10-7 | 2-9-6+ | 3-4-6 | 3-8-3+ | 3-10-3+ | 3-11-0 | 3-10-4+ | 3-9-1+ | 3-6-6+ | 3-3-3 | 2-11-2 | 2-9-5 |
| WL 4-9-0 hb | 1-0-1+ | 2-4-0 | 3-2-1 | 3-7-5+ | | | | | | | | | |
| WL 5-9-0 hb | 1-4-0 | | | | | | | | | | | | |
| sheer hb | 1-4-3 | 2-7-0 | 3-3-4 | 3-7-7 | 3-10-0 | 3-11-1 | 3-11-3 | 3-10-5 | 3-8-5 | 3-5-4+ | 3-1-5 | 2-9-1 | 2-7-2 |
| rabbet hb | 0-1-5+ | 0-1-6+ | 0-2-1 | 0-2-3 | 0-2-4+ | 0-2-4 | 0-2-3+ | 0-2-3 | 0-2-1+ | 0-1-7+ | 0-1-5+ | 0-1-4+ | 0-1-5 |
| keel hb | 0-1-5+ | 0-1-6 | 0-2-1+ | 0-2-3 | 0-2-4+ | 0-2-4 | 0-2-3+ | 0-2-3 | 0-2-1+ | 0-1-7+ | 0-1-5+ | 0-1-4+ | 0-1-5 |

The keel heights at stations 10 to 12 (0-5-2, 1-8-4, 1-8-2) are the deadwood over the propeller aperture.

### A.7 Runabout (HAER NY-549, sheet 4); stations every 3 ft from x = 3-0-0 (1) to 30-0-0 (10)
| Row | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| B1 0-6-0 | 1-1-0+ | 0-5-4+ | 0-4-0+ | 0-3-0+ | 0-2-4+ | 0-2-2 | 0-1-7 | 0-1-6+ | 0-2-3 | 0-2-7+ |
| B2 1-0-0 | 2-11-5 | 0-10-3 | 0-7-3 | 0-5-4+ | 0-4-4+ | 0-3-7 | 0-3-3 | 0-3-0+ | 0-3-2 | 0-3-3 |
| B3 1-6-0 | | 2-1-7 | 0-9-5 | 0-7-2+ | 0-6-0+ | 0-5-1+ | 0-4-4+ | 0-4-1+ | 0-4-0+ | 0-3-6+ |
| B4 2-0-0 | | 3-0-3+ | 1-9-5 | 0-8-3+ | 0-7-0+ | 0-6-1+ | 0-5-4+ | 0-5-0+ | 0-4-6 | 0-4-1 |
| B5 2-6-0 | | | 2-10-0+ | 1-8-5 | 0-7-5+ | 0-6-7 | 0-6-1+ | 0-5-5+ | 0-5-1+ | 0-4-3+ |
| B6 3-0-0 | | | | 2-10-4 | 2-3-2+ | 1-8-0+ | 1-2-4+ | 1-2-2 | | |
| sheer ht | 3-6-3+ | 3-5-4+ | 3-4-5+ | 3-3-5+ | 3-2-7+ | 3-2-2 | 3-1-2+ | 3-0-0+ | 2-10-3+ | 2-8-5+ |
| keel ht | 0-0-0+ | 0-0-1 | 0-0-4+ | 0-0-5+ | 0-0-5+ | 0-0-5 | 0-0-5 | 0-0-7 | 0-1-3+ | 0-2-3+ |
| chine ht | 1-2-3+ | 1-0-2 | 0-10-3+ | 0-9-0 | 0-8-0 | 0-7-2 | 0-6-4+ | 0-6-0 | 0-5-2+ | 0-4-3+ |
| WL5 2-6-0 | 0-9-5 | 1-7-6 | 2-3-4 | 2-9-4+ | 3-0-7+ | 3-2-0+ | 3-1-6+ | 3-0-4 | 2-10-2 | 2-6-6 |
| WL4 2-0-0 | 0-8-1+ | 1-5-3 | 2-0-6+ | 2-7-0+ | 2-10-7+ | 3-0-6+ | 3-1-1 | 3-0-4 | 2-11-0+ | 2-8-6+ |
| WL3 1-6-0 | 0-7-2+ | 1-3-7+ | 1-10-7+ | 2-5-2 | 2-9-3 | 2-11-5 | 3-0-3+ | 3-0-2 | 2-11-3 | 2-10-0 |
| WL2 1-0-0 | 0-5-3 | 1-2-4 | 1-9-3+ | 2-3-6 | 2-8-0+ | 2-10-4 | 2-11-5+ | 2-11-6+ | 2-11-2 | 2-10-3+ |
| WL1 0-6-0 | 0-2-3 | 0-6-4 | 0-9-2 | 1-1-2 | 1-5-6+ | 1-10-5+ | 2-3-7 | 2-11-2+ | 2-11-1 | 2-10-4+ |
| sheer hb | 1-4-3 | 2-5-3 | 2-11-5+ | 3-3-4 | 3-4-5 | 3-3-7+ | 3-2-4 | 3-0-3 | 2-9-3 | 2-5-4 |
| chine hb | 0-6-7 | 1-2-5+ | 1-9-0 | 2-2-3+ | 2-6-2+ | 2-9-0 | 2-10-3+ | 2-11-0 | 2-10-7+ | 2-10-4+ |

Keel half-breadth 0 throughout. Transom: at the sheer height 3-7-1, half-breadth 2-1-0; at the chine height 0-3-2,
half-breadth 2-10-1.

### A.8 Willits launch (HAER WA-180, sheet 1); heights from the scribed WL; stations every 2 ft from 2-0-0 (1) to 18-0-0 (9)
| Row | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| B 0-6-0 | -0-3-1 | -0-8-7+ | -0-9-7 | -0-10-3 | -0-10-2 | -0-9-6 | -0-8-6 | -0-7-3 | -0-5-5+ |
| B 1-0-0 | 1-4-0 | -0-3-3+ | -0-7-3+ | -0-8-6 | -0-9-2 | -0-8-7 | -0-7-7 | -0-6-4 | -0-4-7 |
| B 1-6-0 | | 0-8-2 | -0-3-0+ | -0-6-1+ | -0-7-4+ | -0-7-5+ | -0-6-7 | -0-5-3 | -0-3-3 |
| B 2-0-0 | | | 0-7-5+ | -0-1-2 | -0-4-2 | -0-5-0+ | -0-4-4 | -0-2-5+ | |
| sheer ht | 1-10-3+ | 1-8-6 | 1-7-1 | 1-5-6+ | 1-4-6 | 1-4-0+ | 1-3-5 | 1-3-3+ | 1-3-4 |
| rabbet ht | -0-10-3 | -0-11-0 | -0-11-2 | -0-11-2 | -0-10-7+ | -0-10-2+ | -0-9-3 | -0-7-6+ | -0-6-0+ |
| keel ht | -1-0-3+ | -1-0-6 | -1-1-1 | -1-1-4 | -1-1-6+ | -1-2-1 | -1-2-4+ | -1-3-0 | |
| WL 1-0-0 hb | 0-10-6+ | 1-7-3 | 2-1-2+ | 2-4-6 | 2-6-3 | 2-6-2 | 2-4-6+ | 2-2-5 | 1-11-2 |
| WL 0-6-0 hb | 0-9-0+ | 1-5-0+ | 1-11-3 | 2-3-4 | 2-5-5 | 2-5-6 | 2-4-5 | 2-2-7+ | 1-11-7 |
| WL 0-0-0 hb | 0-7-1 | 1-2-1 | 1-8-2+ | 2-0-7 | 2-3-5 | 2-4-2+ | 2-3-4 | 2-1-6+ | 1-10-3+ |
| WL -0-6-0 hb | 0-4-6 | 0-9-6+ | 1-2-4 | 1-6-2+ | 1-9-3 | 1-10-3+ | 1-8-7+ | 1-3-1 | 0-2-4+ |
| sheer hb | 1-1-6+ | 1-10-2+ | 2-3-1 | 2-5-4+ | 2-6-5+ | 2-6-2+ | 2-4-6+ | 2-2-4+ | 1-10-5 |
| rabbet hb | 0-1-7 | 0-1-6 | 0-1-5+ | 0-1-5+ | 0-1-5+ | 0-1-3+ | 0-1-1 | 0-1-2+ | 0-1-6 |
| keel hb | 0-0-2+ | 0-1-5+ | 0-1-6+ | 0-1-5 | 0-1-4 | 0-1-3 | 0-1-1+ | 0-1-0 | |

Sheer at the stem: height 2-0-4, half-breadth 0-1-7; at the transom: height 1-3-5, half-breadth 1-5-2.
