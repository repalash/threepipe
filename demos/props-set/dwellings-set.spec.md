# Rustic and traditional dwellings (props set 11): spec

Status: **approved** (all recommended answers); phase 2 built, see section 5. Set id `dwellings`.

Nine assets from the asset inventory (revision 6), with their variants: 10 catalog rows plus variants. They serve
Buildings › Residential (log cabin, hut, yurt and tipi, treehouse: score 16 each, 14 genres) and Ruins and
abandoned (ruined house: score 16, 8 genres), plus Shelters › Lean-to (score 0, but survival games need it and it is
cheap). Genres: survival and crafting, fantasy RPG, RTS, city builder (historical), cozy life, open-world. Built like
sets 1 to 6 (demos/props-set: the modelling command API on the mesh kernel, run.mjs checks, catalog.mjs export).

The truth is ethnography, heritage bodies, government building manuals and building surveys. Generic: no heritage
building is copied. A named building (the Palmer-Epard cabin, Downie's Cottage, the Pitchford tree house) is a
source of sizes and a photo to compare proportions against, never a model to trace.

Every number has a source or is marked **(chosen)**. "Read" means I read the page or PDF text; "snippet" means only a
search summary. Sources: section 7. Scratch notes and downloaded texts:
`/tmp/claude-0/s/766870173900/scratchpad/dwellings/` (notes.md, dl/).

**Not in the set, and why.**
- Longhouse (Viking, Iroquois; inventory score 6): a large building with its own research (Trelleborg, Hofstaðir).
  A later set with the historic buildings.
- Sod house: not in the inventory; NPS gives only "at least 12 by 14 feet" (snippet). Later, from the log cabin's
  plan code.
- Lowland bamboo stilt house (bahay kubo): I found no measured source (section 9). The highland stilt house has one.
- Elven treehouse: fantasy; a later variant of the treehouse's platform code.
- Shack: done in set 6. Timber-frame house: done in set 5.

## 0. Rules for the whole set

### 0.1 The assets

| # | Folder id (catalog name) | What | Size (outside, approx.) | Key source |
| --- | --- | --- | --- | --- |
| 1 | `log-cabin` (log_cabin) | round-log cabin, saddle notches, crowns, daubed joints, purlin roof of shakes; variants `two-storey`, `hunting-lodge` | 6.1 x 7.9 x 4.8 m | USDA Misc. Pub. 579 *Building with Logs*; NPS Preservation Brief 26; USFS *Dovetails and Broadaxes* |
| 2 | `yurt` (mongol_ger) | Mongolian ger: lattice wall, 81 roof poles, crown ring, two pillars, felt and canvas | 5.8 m across, 2.3 m high | Ganbat & Yildirim 2019; Meng & Guo 2026 (41 measured yurts); Bogd Khaan Palace Museum ger |
| 3 | `tipi` (tipi) | Plains tipi, 18'6", three-pole base, 17 poles, canvas cover, smoke flaps; variants `hide`, `four-pole` | 5.6 m across, 6.7 m high | Plains Humanities encyclopedia; Laubin pattern (Mother Earth News 1970) |
| 4 | `igloo` (igloo) | snow-block igloo, a spiral of blocks on a catenary dome; variant `winter` (with entrance vaults) | 2.5 m across, 1.5 m high | Handy 1973 (*Arctic*); Boas 1888 (*The Central Eskimo*) |
| 5 | `round-hut` (round_hut) | cone-on-cylinder hut: earth walls, conical grass thatch; variant `wattle` (Iron Age roundhouse) | 6.9 m across, 5.1 m high | FAO 2011 *Rural structures in the tropics*; Butser Ancient Farm; Frescura (Wits) |
| 6 | `stilt-house` (stilt_house) | highland one-room house on four posts with rat guards, pyramidal thatch | 7.5 x 7.5 x 6.6 m | Bello 1965 (*Asian Studies*); UNIDO |
| 7 | `treehouse` (treehouse) | play hut on a platform in a host tree, bolted on; variants `platform` (survival), `posts` | 4.5 x 6.0 x 4.5 m | OSHA 1910.23 (ladder), IRC R312 (guards), treehouse bolt maker |
| 8 | `stone-cottage` (stone_cottage) | single-storey rubble cottage, masonry gables with flues, roped thatch | 9.9 x 6.1 x 6.0 m | Historic Environment Scotland, Refurbishment Case Study 22 |
| 9 | `ruined-house` (ruined_house) | the stone cottage built whole, then broken: roofless (default), `collapsed-roof`, `burnt` | 9.5 x 5.2 x 6.5 m | the same, and its record of a collapsed wall and a roofless byre |
| 10 | `lean-to` (lean_to) | survival lean-to of poles and boughs; variants `tarp`, `reflector` (fire wall) | 2.4 x 1.5 x 2.8 m | US Army FM 21-76, chapter 5 |

Ten folders, nine builders: `stone-cottage` and `ruined-house` share one builder (section 1.8). Ids are kebab-case
and unique: none of these folders exists in demos/props-set (checked against the 90 folders there; `shack` and
`timber-house` are other sets'). A shared module folder `dwellings/` (like `kit/`, `farm/`) holds this set's own
helpers; it is not a prop.

Why these nine: they are the five inventory assets of this set (log cabin, hut, yurt and tipi, treehouse, ruined
house), with the hut's four named variants made real (mud, thatched, stilt house, igloo: three folders, since an
igloo and a stilt house share no code with a round hut), and the tipi split from the yurt (a different structure).
The lean-to is the cheapest shelter and every survival game needs one.

### 0.2 Frame and units

Metres in the model; mm, ft or in in this file where the source uses them. Y up, origin on the ground at the centre
of the footprint, front +z. The front is the side with the main door. Round buildings (yurt, tipi, igloo, round hut)
have their origin on the axis of the round plan (`meta.originPart` = the wall or shell part), so a porch or an
entrance tunnel does not move it.

### 0.3 What makes these read as real (the lesson of set 4)

Set 4's rocks passed every check and looked like dough on the GPU. Checks measure size; they do not measure
character. So each asset in section 1 has a **"Reads as real"** list: the few details, at their real size, that a
person recognises at a glance. Each is real geometry, each has a check where a number exists, and each is a named
close-up in the GPU review (section 3). The GPU review compares each asset against the **reference photos** listed
with it, on the proportions named there. A model is not done until those proportions match within the stated
tolerance on a solved camera, or the gap is written down in "As built".

Rules for the whole set:
- **Nothing is a perfect primitive.** Logs taper and bow, poles taper, blocks are trapezoids, walls are not plumb to
  the mm. Every such deviation comes from a seeded draw within a stated range, never from noise on vertices.
- **Soft materials hang.** Felt, canvas, hide and tarp sag between their supports (a stated sag), are pulled in by
  ropes (a stated dent), and show their thickness at every free edge (hem, door, skirt).
- **Joints are real.** Notches, daub bands, lashings, pins, seams and snow joints are geometry at their real width.
- **Weathering is geometry or slot colour only.** No textures exist yet (kernel-pipeline.md, known limits). Wear is
  a seeded colour shift per part within the slot (as sets 1 to 6), and real form: checks (cracks) in logs, settled
  thatch at the eaves, fallen daub.

### 0.4 Soft shapes as real geometry (felt, canvas, hide, tarp, boughs)

The sack (set 5) showed the way: a mesh computed in the builder, brought in with the `import` command (OBJ), then
checked like any part (closed, outward, volume). This set uses the same route, through one helper in its own folder:
`dwellings/mesh.mjs` exports `importMesh(b, name, slot, {V, F}, opts)` (writes the OBJ, runs `import` with `name`,
`b.add`, sets the smooth angle) and small builders: `shell(surface, thickness)` (a closed sheet of thickness t from a
parametric surface: both faces and the rim), `sweepRing` (a tube along a computed path, for laths, poles and ropes,
with its frame computed in the helper, so no helix twist), and `stone(seed, size)` (a dressed rubble stone).

Every soft part is a **closed shell with its real thickness** (felt 20 mm, canvas 1.5 mm shown as 3 mm, hide 4 mm,
tarp 3 mm: section 1 gives the sources and choices), its surface computed from its supports:
- between two supports (roof poles, tipi poles) the sheet sags on a catenary, its depth a stated fraction of the gap;
- a rope round a sheet dents it by the rope's radius plus a stated pull;
- folds are a seeded sum of a few low-frequency waves in the region the real cloth folds (under ropes, at the
  door), never everywhere.

No cloth simulation and no new kernel op. Budgets: section 3.

### 0.5 Slots

Reused from SLOTS: `wood-raw`, `wood-end`, `mortar` (log daubing: clay-lime), `stone`, `plaster` (limewash; wattle
daub), `thatch`, `rope`, `shingle` (shakes and shingles, colour override), `fabric-a` (tarp), `fabric-b` (canvas),
`door-paint` (the ger's painted door, crown, poles and pillars, colour override), `snow`, `ice`, `glass`,
`steel-dark` (hinges, bolts, stove pipe).

New slots, added only inside the block `// rustic dwellings (set 11)` in lib.mjs:

| Slot | Colour | Roughness | Metalness | Why a new slot |
| --- | --- | --- | --- | --- |
| `felt` | `#d9d0c0` | 0.95 | 0 | wool felt of the ger (walls, roof, floor, door curtain); duller and greyer than canvas (`fabric-b`, 0.8) |
| `hide` | `#b08d64` | 0.8 | 0 | smoked buffalo hide of the tipi; no slot is a soft tan leather |
| `earth` | `#8c6a4a` | 0.95 | 0 | earth walls and floors (daga, cob, mud plaster) of the round hut; `plaster` is white limewash, `concrete` is grey |
| `bark` | `#5a4a3c` | 0.95 | 0 | the treehouse's host tree, the lean-to's unpeeled poles; distinct from sawn `wood-raw` on the same model |
| `charred` | `#1f1b18` | 0.85 | 0 | burnt roof timbers of the ruin; `coal` (0.45) and `fusion-crust` (0.55, metal 0.1) are glossy minerals |
| `foliage` | `#3f5a2c` | 0.9 | 0 | conifer boughs of the lean-to's cover; no green matte vegetation slot exists |

Per-model colour overrides (`meta.colors`), as the medieval set: weathered logs `#7a6650` on `wood-raw` (cabin);
oak grey `#6f5d48` (stilt house, cottage timbers); shakes `#6d6457` on `shingle`; ger orange `#c2461f` on
`door-paint`; heather thatch `#5e4a35`, cogon `#a68b5b`, wheat straw `#b59a62` on `thatch`.

### 0.6 LOD rules for the set

- Switch distances: max(6, 3 x diag) and max(18, 9 x diag); 1 px = 0.000863 x distance (fov 50°, 1080 px).
- LOD 1 ≤ 0.5 and LOD 2 ≤ 0.2 of LOD 0's triangles.
- Same slots at every level. A slot drops only with a reason next to `b.dropSlot` (always: under a pixel).
- **Repeated members never pop.** Logs, laths, poles, rafters, snow blocks, stones and balusters keep their count
  and their outline at every level where their gaps are 2 px or more at the switch distance; they lose sides and
  segments, not members. Where the gaps fall under 2 px they may merge into one part **at the mean plane** (farm
  set rule 0.6), so the bounds stay inside a pixel and the colour mix stays. Section 3 gives the numbers per asset.
- **Lattices** (the ger's khana, the treehouse rail) keep their openings at every level where the cells are 2 px or
  more: the khana's 0.23 m cells are 3.4 px at its LOD 2 distance, so the lattice stays a lattice at LOD 2
  (laths as outward ribbons, not closed bars).
- **Logs** keep their count at every level (they are the wall); the notches and crowns stay (identity); seasoning
  checks go at LOD 1; daub bands stay as recessed strips (they set the stripe rhythm of the wall).
- Interior (floors, beds, liners, the ger's felt floor) goes at LOD 2, except what an open door shows: a dark floor
  plane stays, so an open door shows depth, not a hole.

## 1. The assets

### 1.1 log-cabin: round-log cabin (variants `two-storey`, `hunting-lodge`; param `notch`)

The default is the western single-pen cabin of round, peeled logs with saddle notches and projecting crowns, its
door in the gable end under a porch (the Rocky Mountain cabin). The two variants are the other two inventory
variants, each a real type.

| | Value | Source |
| --- | --- | --- |
| Plan | single pen, 14 x 16 ft inside (4.27 x 4.88 m) | NPS, Palmer-Epard cabin (1867): "14 x 16 feet" (read). Single pens elsewhere "typically measure 20 by 18 feet" (NPS Trail of Tears guide, read): the `two-storey` size. USDA 579 (read): "the dimensions of a log building are the inside measurements" |
| Logs | round, peeled; top diameter 10 to 12 in (0.25 to 0.30 m), slight taper; larger logs at the bottom | USDA 579 (read): "Top diameters ... not less than 10 nor more than 12 inches", "the larger ones should be placed at the bottom of the walls". Seeded per log: mid diameter 0.27 to 0.31 m, taper 10 mm/m, bow up to 15 mm over the log, ovality ±4% **(chosen)** |
| Notch | saddle (round notch), cut from the **underside of the upper log only**, scribed to half the lower log's diameter | USDA 579 (read): "the material is taken out of the under side of the upper log without disturbing the top surface of the bottom log"; "The wing divider is now set for one-half the diameter of the side log". USFS 2015 fig. 153 (read): the same |
| Crowns | logs 6 ft longer than the inside size, so each crown projects (1.83 − 2 Ø) / 2 ≈ 0.63 m past the outer face; ends chopper-cut wedge-shaped, oriented at random | USDA 579 (read): "logs should be at least 6 feet longer than the inside dimensions"; USFS App. E (read): "Chopper-cut crown ends were wedge-shaped and oriented horizontally, vertically, alternately ... or randomly" |
| Courses | each wall's logs stand one log apart in height; the side walls run half a course above the end walls (the notch interleaves them); a daub band of 50 mm at the narrowest **(chosen)** between logs of a wall; 8 courses above the sill logs **(chosen)** | the half-course offset follows from the half-diameter notch (USDA 579). Band width chosen: USFS figs. E32, E33 show daub bands; no number read |
| Chinking and daubing | three parts: wood or stone blocking, soft packing, then daub (clay and lime) troweled outside, **sloped** to shed rain, set back 15 mm **(chosen)** from the logs' outer line | NPS PB 26 (read): "a three-part system ... daubing ... clay and lime"; USFS (read): "They often sloped daubing ... to protect the tops of logs and to shed rain" |
| Foundation | sill logs on flat stones or rubble piers, a flat face 2 to 3 in wide hewn under the sill log | PB 26 (read): "a continuous course of flat stones ... several piers"; USDA 579 (read): "Hew a flat face of 2 to 3 inches in width on the under side" |
| Floor | pole joists 4 to 8 in, hewed level on top, notched into the side sill logs; plank floor | USDA 579 (read) |
| Roof | gable roof framed with log purlins (gable walls run up in logs); purlins about 24 in apart; hand-split shakes 30 to 36 in long, 6 to 8 in wide, ¾ to 1¼ in thick, ends lapped at least 6 in, sides 1½ to 2 in, butts staggered 1 to 2 in; a pole ridge | USDA 579 (read): every figure here; PB 26 and USFS (read): "upper gable walls were completed with logs if the roof was constructed with purlins", "more typical of ... western cabins" |
| Pitch and eaves | ⅓ pitch (rise ⅓ of the span: 33.7°); eaves 1'6" (0.46 m) past the wall | USDA 579 fig. 30 (read): "angle X for ⅓ pitch", "overhang of eave will be 1 foot, 6 inches" |
| Entrance | door in the front gable end, under a porch made by running the roof 1.8 m **(chosen)** past the gable on two corner posts | PB 26 (read): "the entrance was placed in the gable end, and sometimes protected from roof slides by a porch supported by two corner posts created by an extension of the roof beyond the gable wall" |
| Door | opening 6'8" (2.03 m) x 2'8" (0.81 m) **(width chosen)**, jambs of logs 2 to 3 in larger than the wall logs, a settling gap of 2½ to 4 in over the head; a board-and-batten leaf on strap hinges | USDA 579 (read): "2½ to 4 inches for a door 6 feet 8 inches to 7 feet", "logs selected for the jamb material should be from 2 to 3 inches larger"; leaf **(chosen)** |
| Window | one per side wall, 0.6 x 0.9 m **(chosen)**, a four-light sash in a log-jamb frame | USDA 579 figs. 15, 16 (read: window frames in log jambs); size chosen |
| Chimney | a stove pipe through the roof **(chosen for the small cabin)** | PB 26 (read): later chimneys made "to accommodate wood stoves" |

Variant `two-storey` (the eastern hewn-log house): 20 x 18 ft inside (NPS Trail of Tears guide, read); logs hewn
flat both faces, 0.15 m thick **(chosen)**, heights seeded 0.28 to 0.36 m **(chosen)**; **half-dovetail** corners cut
flush (no crowns: USFS App. E, read: "seldom used extended crowns on buildings with dovetail or square notching";
half-dovetail "probably one of the most common", PB 26, read); wide daub joints over stone chinking (PB 26 fig. 12,
read); two storeys, loft joists 3 x 8 in or larger (Trail of Tears guide, read); plates 8 x 12 in hewn, carried on
the end walls' top logs cantilevered about 12 in front and back (same, read); a rafter roof with shingles, the
gables framed and weatherboarded (PB 26, read: "vertical or horizontal weatherboard sheathing was commonly used ...
to cover wood-framed gables"); a stone end chimney (Trail of Tears guide, read: "a chimney on one of the gable
ends"); stone piers. Pitch 40° **(chosen)**; plates at 5.2 m **(chosen)**; door under the eaves (PB 26, read: earlier
cabins had the door "beneath the eaves").

Variant `hunting-lodge` (the Rustic style): saddle notches, logs Ø 0.35 to 0.40 m **(chosen)**, crowns sawn and cut
progressively shorter towards the top, a buttress effect at the corners (USFS App. E and PB 26, read: "pronounced
or exaggerated crowns that people sometimes cut progressively shorter toward the top of the wall"); 20 x 28 ft
inside **(chosen)**; one and a half storeys (a loft over 3 knee-wall courses **(chosen)**); a porch along the front
eave side, 2.4 m deep **(chosen)**, on round log columns (PB 26 fig. 5 caption, read: "round log columns"); a stone
gable chimney.

Param `notch`: `saddle` (round logs) | `half-dovetail` (hewn logs); the variants set it. Param `seed`: log diameters,
bows, crown cuts, checks.

**Parts as built**, bottom up (each sits on the one below): `pier-*` (flat stones, on the ground) → `sill-l/r`
(sill logs, flat face down on the piers) → `joist-*` (notched into the sills) → `floor` → `log-<wall>-<k>` (every
course of every wall, each a computed mesh: the tapered, bowed log with its saddle scooped from its underside where it
crosses the log below, and its crowns; section 4 question 2) → `daub-<wall>-<k>` (the sloped band between two
logs of a wall, recessed) → `gable-log-*` (gable courses, cut to the roof line) → `purlin-*` and `ridge` (log
purlins resting on the gable logs' notches) → `shake-row-*` (one part per course of shakes: a row of individual
shakes with their staggered butts, as one computed mesh) → `porch-post-l/r` (on stones) → `jamb-*`, `door`,
`hinge-*`, `window-*` (frame, sash bars, `glass`) → `stovepipe`.

**Reads as real** (each a named close-up in the GPU review):
- the saddle corner: the upper log drapes over the lower one, no gap at the notch, the crown running on past it
  0.6 m with an axe-cut wedge end (crown length / log diameter ≈ 2.2);
- the stripes: round logs with light daub bands between them, each band sloped and set back, the bands of the side
  walls half a course off those of the end walls at every corner;
- logs that are not dowels: taper, bow, ovality, two or three seasoning checks (cracks 5 to 8 mm wide, 20 to 40 mm
  deep **(chosen)**) along the top quarter of each log at LOD 0;
- the shake roof: thick, irregular butts (19 to 32 mm) with 1 to 2 in stagger, not a flat sheet; the purlin ends
  showing under the eaves; a 0.46 m eave;
- the gable porch on two posts, the door under it.

**Reference photos** (proportions to compare on the GPU):
- NPS, Palmer-Epard cabin (photo on the page): https://www.nps.gov/places/1867-palmer-epard-cabin.htm — courses
  per wall height, door height / wall height.
- USFS *Dovetails and Broadaxes*, App. E figs. E17 to E20 (crown ends) and fig. 16 (saddle notch):
  https://www.fs.usda.gov/eng/pubs/pdfpubs/pdf15232802/Part12-Appendix_E-Pages-259-278.pdf — crown projection /
  log diameter; crown cut shapes.
- NPS Preservation Brief 26, fig. 9 (Walker Ranch, a Rocky Mountain cabin with the gable porch):
  https://www.nps.gov/orgs/1739/upload/preservation-brief-26-log-buildings.pdf — porch depth / cabin length, roof
  pitch. Wikimedia Commons, Category:Log cabins in Montana, for more views.

Moving parts: `door` turns 0 to 100° about its hinge line (straps attached). Slots: `wood-raw` (logs, weathered
override), `wood-end` (crown ends, cut faces), `mortar` (daub), `stone` (piers, chimney), `shingle` (shakes,
override), `glass`, `steel-dark` (hinges, stove pipe).

### 1.2 yurt: Mongolian ger, five walls (variants `skirt-down`, `frame`; params `khana`, `pitch`)

| | Value | Source |
| --- | --- | --- |
| Size | five lattice walls (khana); 5.80 m across; walls 1.50 m; 2.30 m to the top | Ganbat & Yildirim 2019 (read), quoting [8]: "A standard size yurt has five khanas with a diameter of 5.80m, a maximum height of 2.30m and a minimum one of 1.50m"; "The most common used one is GER with 5 'khana's" |
| Measured range | D 3131 to 6851 mm (mean 4671), khana 1072 to 1847 (mean 1341), toono 915 to 1752 (mean 1293), uni 1510 to 3007 (mean 2079), roof pitch cluster means 28° to 36° | Meng & Guo 2026, 41 Inner Mongolian yurts (read). Inner Mongolian roofs are steeper than the 5.8 m standard's (about 18°): param `pitch` 17° to 36° |
| Lattice | each khana an inner and an outer layer of laths pinned together with rawhide at every crossing; 15 heads per khana take the roof poles | White Rose paper (read, citing Andrews 1997): "an inner and outer layer of wooden laths pinned together with rawhide thongs"; Ganbat (read): "'Ikh khana' lattice wall sections receive ... 15 poles" |
| Lath grid | heads 0.227 m apart (17.0 m of lattice / 75 heads); laths at ±45° (a 90° crossing); lath 28 x 18 mm **(chosen)** | spacing derived; a builder's note gives 23 cm (snippet) and 90° (simplydifferently, read; secondary) |
| Roof poles (uni) | 81: 5 x 15 on the lattice heads + 6 on the door frame; straight, round at the wall end (Ø 40 mm **(chosen)**), squared into the crown's sockets (45 x 35 **(chosen)**), each tied to its head with a loop | Ganbat (read): "81 rafter pieces by multiplying 5 'khana's with 15 'uni's and adding 6 'uni's which lays on the door". The White Rose paper gives 88 (Gundegmaa 2013): 81 kept, it is the one with its count shown |
| Crown (toono) | Ø 1.24 m, a ring with spokes (parallel or fan) | Bogd Khaan Palace Museum ger (read): "Toono diameter: 124 cm"; White Rose (read, Andrews): "spokes that run in a parallel or fan formation"; ring section 0.10 x 0.08 m **(chosen)** |
| Pillars (bagana) | two, 2.27 m, 0.265 m wide at the head **(read as the pillar's size)**, under the crown | Bogd Khaan ger (read): "Pillar: 227 x 26.5 cm"; Ganbat (read): "The most common 5 wall section GER has 2 pillars" |
| Door | 1.05 x 1.34 m frame, double leaves, painted | Bogd Khaan ger (read): "Door: 105 x 134 cm", "double doors"; door to the south (Ganbat, read) |
| Cover | felt over the frame, white canvas outside, animal-hair ropes; felt pieces overlap at least 10 cm; felt 20 mm per layer **(chosen)**, one layer (summer) | UNESCO 2013 (read, via White Rose): "covers of white felt and canvas, animal-hair ropes"; White Rose (read): "overlap by at least 10 cm"; UPenn/UNICEF study (read): extra felt layers lose value after the first |
| Ropes | three girth ropes round the wall, Ø 15 mm **(chosen: count and size not found)** | UNESCO (read): "animal-hair ropes"; count from photos, not a source |
| Crown cover | a 1.40 x 1.40 m felt flap over the crown, pulled back by a rope | Bogd Khaan ger (read): "Roof opening cover: 140 x 140 cm" |
| Summer skirt | the wall felt raised 30 to 40 cm (default 0.35 m) | White Rose (read, Andrews 1997, p. 32): "the felt walls can be raised 30-40 cm in summer months" |

The default is the summer ger with its wall felt raised 0.35 m: the lattice shows all round at the base, which is
what makes it read as a ger and not a tent. Variants: `skirt-down` (winter: cover to the ground), `frame` (no cover:
the frame as it stands during building, the White Rose paper's fig. 3). Param `khana`: 4 to 8 (the diameter follows
at 15 heads x 0.227 m per khana plus the door; Meng & Guo found the diameter loosely tied to the count, so the
param scales the plan only).

**Parts as built**: `floor` (felt, on the ground: interior) → `door-frame` (on the ground) → `khana-<k>` (each
khana's laths as one computed mesh: every lath a strip following the cylinder through its crossings, inner and outer
layers touching at the crossings) and `pins-<k>` (rawhide knots at the crossings, LOD 0) → `band` (the tension band
round the lattice heads, a rope) → `bagana-l/r` (on the floor) → `toono` (ring and spokes, on the pillars) →
`uni-*` (each from its lattice head to its toono socket; `touches` both) → `felt-roof`, `felt-wall` (computed
shells over the poles and lattice: the roof sags 8 mm **(chosen)** between neighbouring poles at the eaves, fading
to 0 at the crown; the wall felt hangs from the heads to 0.35 m above the ground) → `canvas-roof`, `canvas-wall`
(3 mm shells on the felt) → `rope-*` (girth ropes, each denting the canvas by 6 mm **(chosen)**) → `toono-cover`
(the flap, a moving part) → `door-l/r` (moving).

**Reads as real**:
- the lattice band below the raised felt: diamonds 0.23 m wide, two layers of laths, a knot at each crossing;
- the roof: 81 poles radiating to a ring, seen as a fine ridge pattern through the canvas (the sag between poles);
- the crown ring standing proud of the roof cover, the cover flap folded back on it;
- the felt's thickness at its hem (20 mm), at the door, and round the crown opening;
- the three ropes pinching the wall in;
- the painted door, 1.34 m high, lower than a person (the ger's height ratio: door / wall 0.89).

**Reference photos**:
- Wikimedia Commons, File:Yurt-construction-2.JPG (a ger being built: uni, toono, bagana, khana; cited by the White
  Rose paper): https://commons.wikimedia.org/wiki/File:Yurt-construction-2.JPG — wall height / diameter (0.26),
  crown / diameter (0.21), pole count per khana.
- Bogd Khaan Palace Museum ger (Google Arts & Culture):
  https://artsandculture.google.com/asset/mongol-ger/5gEIZpimTpObow — door, crown and pillar sizes, painted parts.

Moving parts: `door-l`, `door-r` turn 0 to 100° outward about their frame lines **(chosen; a ger door opens
outward)**; `toono-cover` folds back 0 to 170° about the crown's back edge. Slots: `wood-raw` (lattice, natural
wood), `door-paint` (door, crown, poles, pillars: orange override), `felt`, `fabric-b` (canvas), `rope`.

### 1.3 tipi: Plains tipi, 18'6" (variants `hide`, `four-pole`; param `liner`)

| | Value | Source |
| --- | --- | --- |
| Size | 18'6" (5.64 m) across the base | Mother Earth News 1970, after the Laubins (read): "a diameter of approximately 18'6"" |
| Poles | 17 poles about 25 ft (7.62 m): 15 for the frame, 2 for the smoke flaps; 3 to 4 in thick at the butt, 2 in where they cross and tie; flap poles no thicker than 2 in | same (read). Plains Humanities (read): "fifteen to twenty-five poles, two to adjust the smoke flaps"; an 18 to 20 ft tipi uses 16 to 18 poles 22 to 25 ft long, "two to three inches in diameter where they crossed and three to six inches at the butts" |
| Foundation | three poles tied as a tripod (Sioux, Cheyenne); `four-pole` (Crow, Blackfoot) | Plains Humanities (read): "Most Siouan-speaking groups used a three-pole base ... the Crows and Blackfeet favored a four-pole base" |
| Shape | the back slightly steeper than the front; the floor plan slightly egg-shaped, the long and short axes within 10% | Plains Humanities (read): "The difference between the long and short axis is less than 10 percent" |
| Cover | a semicircle of radius 19'3" (5.87 m), close to the base diameter; so the cover's slant length is 5.87 m and its apex 5.15 m above the base (derived) | MEN 1970 (read): "a 19' 3" radius"; Plains Humanities (read): "The radius of the semicircle is close to the basal diameter" |
| Poles above the cover | 7.62 m poles at the cover's slant: they reach 6.68 m and fan out about 0.8 m past the tie (derived) | derived from the numbers above |
| Smoke flaps | two flaps beside the apex, with gores 39 x 39 x 7 in, 8 x 24 in extensions at their base, a pocket at each upper corner for its flap pole; a tie flap 6 x 8 in at the apex | MEN 1970 (read) |
| Front and door | the two edges lapped right over left, closed by lacing pins through paired holes every 7 in, from below the door to the flaps' base; the door two half-ovals 46 x 10 in (an oval 46 x 20 in), 12 in from the base | MEN 1970 (read): "The Laubins recommend a vertical spacing of 7"" ; "approximately 46" long by 10" deep and be located 12" in from the cover's outside radius" |
| Lacing pins | peeled sticks Ø 10 mm, 0.30 m long **(chosen)** | |
| Base | the cover pegged through loops, 0.10 m above the ground for air **(chosen)**, pegs 0.35 m **(chosen)**; in the past stones or sod | Plains Humanities (read): "Today, tipis are tied down with tent pegs ... stones or sod blocks" |
| Liner | 15 panels 6 ft tall inside the poles (param `liner`: interior, LOD 0 and 1) | MEN 1970 (read) |
| Lash rope | the rope that ties the tripod, wrapped round the pole bundle at the tie and running down inside to an anchor stake **(wraps chosen: 4)** | MEN 1970 (read): "fasten a short lash-rope" (quoted from Caleb Clark) |

Variant `hide`: 15'6" (4.72 m) across, a cover of 14 buffalo hides sewn together (Plains Humanities, read: "a
diameter of fifteen to sixteen feet required thirteen to sixteen buffalo hides"), in the `hide` slot; the hide
seams are raised ridges 6 mm high **(chosen)** following each hide's outline. Variant `four-pole`: four-pole base,
the poles extending higher above the cover (Plains Humanities, read: the Crows "used longer poles that extended
higher above the cover"): +1.0 m **(chosen)**.

**Parts as built**: `pole-*` (each a tapered computed tube from its butt on the ground to its tip, crossing the
others at the tie; the tripod first, then the others laid into the crotch, then the lifting pole at the back),
`lash` (the wrapped rope at the tie, computed so its frame does not twist) → `cover` (a computed canvas shell over
the poles: on each pole a ridge, between poles a sag of 1.5% of the gap **(chosen)**; the front edges lapped; the
door oval cut through; the smoke flaps as their own shells joined to it) → `flap-pole-l/r` (in the pockets) →
`pin-*` (through the lacing holes) → `peg-*` (through the loops into the ground) → `door-cover` (a canvas or hide
oval hung from a pin above the door: moving) → `liner` (param).

**Reads as real**:
- the hourglass of poles above the cover: 17 poles converging to the tie and fanning out 0.8 m above it, the lash
  rope wrapped at the waist;
- the cover tight over the poles, each pole showing as a ridge, the sag between them;
- the smoke flaps standing on their poles like wings, a gap of sky between them;
- the row of lacing pins up the front above and below the door, 7 in apart;
- the tilt: the back steeper than the front; the gap of 0.10 m under the cover's edge at the pegs;
- (`hide`) the seams of the hides.

**Reference photos**:
- Smithsonian NMAI, Lakota tipi, ca. 1890–1910 (20/7873, photo): https://si.edu/newsdesk/photos/lakota-tipi —
  pole length above the cover / cover height; flap length.
- Smithsonian NMAI, tipi cover 26/5460 (Kainai, canvas):
  https://americanindian.si.edu/collections-search/object/NMAI_281687 — the cover's flat shape (semicircle, flaps,
  door ovals).
- Mother Earth News 1970 drawings (the Laubin pattern), via https://www.simplydifferently.org/DL/tipi-howto-men.pdf
  — pin rows, flap gores, door position.

Moving parts: `door-cover` turns 0 to 80° about the pin above the door **(chosen)**; `flap-pole-l/r` and the flaps
turn about the flap's base to set the smoke opening (param `flaps`: closed, open, 0 to 30°). Slots: `wood-raw`
(poles, pins, pegs: peeled lodgepole), `fabric-b` (canvas), `hide` (variant), `rope`.

### 1.4 igloo: snow-block igloo (variant `winter`)

| | Value | Source |
| --- | --- | --- |
| Shape | a catenoid of revolution, y = a (cosh(x / a) − 1) turned over, not a hemisphere | Handy 1973 (read): "not a hemisphere as frequently depicted, but a catenoid of revolution" |
| Default size | base diameter 2.50 m, height 1.50 m (h/d = 0.6): an overnight camp | Handy 1973 (read): the Pond Inlet igloo "had h/d = 0.6", "the mean igloo base diameter ... 250"; "characteristic of an overnight or hunter's camp". Boas 1888 (read): a travelling camp "about five feet high and seven feet in diameter" |
| Blocks | 3 to 4 ft long, 2 ft high, 6 to 8 in thick (default 1.0 x 0.6 x 0.18 m, seeded within) | Boas (read): "blocks of about three feet or four feet in length, two feet in height, and from six inches to eight inches in thickness" |
| Laying | a first ring, then cut down so its top forms one thread of a spiral; each block leans on the last; blocks become trapezoids; the key block irregular, the last two often triangular | Boas (read): "the top of the row is slanted so as to form one thread of a spiral line", "the blocks receive the shape of almost regular trapezoids", "usually the last two blocks are triangular" |
| Joints | closed by cutting the edges down and pressing the scraps in: a V groove 15 mm wide, 10 mm deep **(chosen)** | Boas (read): "the joints between the blocks are closed up by cutting down the edges and pressing the scraps into the joints" |
| Door | a low arched door 0.60 x 0.70 m **(chosen)**, closed by a snow block | Wikipedia (read; uncited there): "Animal skins or a snow block can serve as the door" |
| Vent | a hole near the top | Boas (read): "Close to the top of the building a small hole (qangirn) is cut through the wall for ventilation"; Ø 0.08 m **(chosen)** |
| Snow | unit weight 0.43 g/cm³ (for the volume check) | Handy (read) |

Variant `winter` (winter quarters): 4.0 m across, 3.05 m high (Boas, read: "from ten to twelve feet high and twelve
to fifteen feet in diameter"; 4.0 m chosen within); an entrance of two vaults, the outer dome (uadling) about 6 ft
(1.83 m) high with a door 2½ ft (0.76 m) high, then a passage vault (igdluling) of the same height; a door about
3 ft (0.91 m) high into the main room, whose floor is 9 in (0.23 m) above the passage's; inside, a snow bank 2½ ft
(0.76 m) high for the bed and side benches, leaving a trench 5 ft wide and 6 ft long (1.52 x 1.83 m); a window over
the entrance, an ice slab in the `ice` slot; the vent near the top (all Boas, read). The side store vaults are
left out **(chosen)**.

**Parts as built**: `floor` (snow, the trench and benches in `winter`) → `block-*` (each a computed mesh: its outer
and inner faces on the catenoid offset by the block's thickness, its bed joints on the spiral, its head joints
radial, the edges cut down into the V of the joint) → `key` → `door-block` (moving) → in `winter`: `passage-*`,
`porch-*` blocks, `window` (ice, set in a cut block), `bench`.

**Reads as real**:
- the spiral: joint lines that climb round the dome, not level rings; blocks shrinking and tilting towards the top;
- a catenary outline (shoulders fuller than a hemisphere's, a flatter crown), h/d 0.6;
- the block thickness at the door's reveal (0.18 m) and at the vent;
- the joints as shallow V grooves filled with scraps, not dark gaps;
- the key block and the triangular last blocks at the top.

**Reference photos**:
- the cover of *Arctic* 26(4) (December 1973), the Pond Inlet igloo Handy measured:
  https://journalhosting.ucalgary.ca/index.php/arctic/article/view/65978 — h/d 0.6, block count per course.
- Boas 1888 figs. 491 to 493 (plan, sections, interior of a winter house), Project Gutenberg #42084:
  https://www.gutenberg.org/ebooks/42084 — the `winter` variant's entrance and bench layout.
- Wikimedia Commons, Category:Igloos: https://commons.wikimedia.org/wiki/Category:Igloos — the spiral of joints.

Moving parts: `door-block` slides 0.7 m out along +z (`b.slides`). Slots: `snow`, `ice` (`winter` window).

### 1.5 round-hut: cone-on-cylinder hut (variant `wattle`)

Default `mud`: the southern African cone-on-cylinder dwelling, an earth wall on a ring of posts, plastered, under a
conical grass thatch. Variant `wattle`: the Iron Age roundhouse as reconstructed at Butser Ancient Farm.

| | Value | Source |
| --- | --- | --- |
| Wall | posts about 600 mm apart round the wall, the gaps filled with stone or packed earth, plastered with daga (earth) inside and out | Frescura, Wits thesis (read, OCR poor): "approximately 600 mm ... the circumference of the wall", "daga plastering" (figure labels) |
| Diameter | 5.0 m inside **(chosen)**; wall 0.25 m **(chosen)**; wall 1.80 m high **(chosen)** | an encyclopedic source gives 5 to 7 m inside and 1.5 to 2.5 m walls (snippet; secondary, not used as a number) |
| Roof | conical; grass thatch at 45° | FAO 2011 (read), table 8.10: "Thatch of grass 45° 1:1"; "A steeply sloping roof frame of 45° or more should be used ... the roof shape should be conical" |
| Thatch | bundles laid from the eaves up, each layer over half to two-thirds of the one below; new thatch 15 to 20 cm thick (0.18 m) | FAO 2011 (read): "two to three layers in the finished thatch", "The thickness of the new thatch layers varies between 15 cm and 20 cm" |
| Eaves | low, 0.6 m past the wall **(chosen)**, so the eaves are 1.2 m above the ground | FAO (read): "The eaves should be low to offer protection for the walls" |
| Rafters | poles Ø 80 mm **(chosen)** from a wall-plate ring to the apex, carried by circular purlins | Frescura (read): rafters supported by circular purlins; FAO fig. 8.47 (read): "Main ring beam wall plate", "Secondary ring beam for fixing rafters" |
| Apex | a bound cap of thatch, Ø 0.4 m, 0.3 m high **(chosen)** | FAO fig. 8.51 (read: "Alternative ridge caps for thatch roofs") |
| Door | 0.80 x 1.75 m **(chosen)**, a plank leaf | |

Variant `wattle` (Butser, read): wall 1.50 m of hazel rods woven between upright posts and daubed (clay, earth,
straw, pig hair); posts set no more than 0.30 m into the ground and standing 0.20 m above the wall plate; the wall
plate three rows of hazel rods tied round; four main rafters 5.50 m into the fork of a central pole 4.50 m to the
notch; a ring beam about 1.50 m from the apex; the eave just under 1 m; door 1.5 m high; wheat-straw thatch in
yealms; roof 45° (Pimperne house, read: "Pitch: 45 degrees"). Diameter 6.0 m **(chosen: the excavated chalk floor was
"approx. 6m in diameter")**. The central pole stays (the reconstruction used one).

**Parts as built**: `plinth` (an earth step 0.15 m **(chosen)**) → `post-*` (in the wall; their tops show under the
eaves inside) → `wall` (one lathe-like computed shell: the plastered drum, slightly uneven, its top the wall plate)
→ `plate` → `rafter-*` (from the plate to the apex) → `purlin-*` (rings) → `thatch` (a lathe of the thatch section:
its eaves cut edge showing the butts, its surface stepped 15 mm at each course of bundles **(chosen)**, settled thinner
at the eaves) → `cap` → `door` (moving) and `lintel`.

**Reads as real**:
- the thatch thickness at the eaves (0.18 m, the cut butts), the low eaves shading the wall;
- courses of thatch as faint steps round the cone, tightening at the bound cap;
- a drum that is not a perfect cylinder: plaster bulging ±15 mm **(chosen)** between posts, a darker splash band at
  the foot (`earth` at a seeded colour shift);
- the door's reveal through a 0.25 m wall; the rafter ends showing under the eaves;
- (`wattle`) the woven wattle showing where daub has fallen (a seeded patch at LOD 0).

**Reference photos**:
- Butser Ancient Farm, Maiden Castle roundhouse: https://butser.org.uk/maidencastle.html — wall height / diameter,
  eave depth.
- Butser Ancient Farm, Pimperne house: https://butser.org.uk/pimperne.html — the 45° cone on its drum.
- Wikimedia Commons, Category:Rondavels: https://commons.wikimedia.org/wiki/Category:Rondavels — the `mud` default's
  drum and cap.

Moving parts: `door` turns 0 to 100° inward. Slots: `earth` (walls, plinth), `thatch` (override per variant),
`wood-raw` (posts, rafters, door), `plaster` (`wattle` daub, limewashed), `rope` (the cap's binding).

### 1.6 stilt-house: highland house on four posts

The one-room house of the Cordillera, raised on four posts with rat guards under a high pyramidal thatch.

| | Value | Source |
| --- | --- | --- |
| Frame | a one-room box on four posts about 5 ft (1.52 m) high; two transverse girders on the posts, three floor joists on the girders, floor boards fitted into the joists; no nails | Bello 1965 (read): "a one room box-like compartment raised from the ground by four or sometimes more wooden posts about five feet high"; "the posts of the house support two transverse girders which in turn support three floor joists"; "without the use of a single nail" |
| Rat guards | a wooden disc round the upper part of each post | Bello (read): "cylindrical wooden discs called halipan which are constructed toward the upper portion of the house posts"; Ø 0.60 m, 0.08 m thick **(chosen)** |
| Walls | hardwood boards rabbeted into a transverse beam at chest height, slanting outward to their tops | Bello (read): "The four walls, which are made of hard wood and rabbeted into a transverse beam at chest high, slant outwards toward the upper ends". Chest beam 1.2 m over the floor, walls 1.7 m, slant 15° **(chosen)** |
| Floor | 4.0 x 4.0 m (16 m²) **(chosen at the low end of 16 to 20 m²)** | UNIDO (read): "the Ifugao house on stilts is a hut measuring about 16 to 20 square meters" |
| Roof | high, pointed, pyramidal, mortised to the four upper corners of the walls; eaves down to about 4 ft (1.22 m) from the ground, so the roof hides the box; grass thatch | Bello (read): "The roof ... is high, pointed, and pyramidal in shape. The eaves hang low ... to about four feet from the ground"; UNIDO (read): "the roof with a steep pitch is made of layers of grass". Pitch 55° **(chosen)**; thatch 0.25 m **(chosen)** |
| Openings | a narrow doorway with a sliding door, no windows; a small smoke opening in the roof over the entrance | Bello (read) |
| Access | a detachable ladder | Bello (read): "a long and slender bamboo stair ... detachable" (a notched log or pole ladder **(chosen)**) |
| Under the house | open; benches along the sides | Bello (read): "The space under the house is usually not enclosed" |
| Footings | flat stones under the posts **(chosen)** | |

**Parts as built**: `footing-*` (stones) → `post-*` (four) → `guard-*` (rat guards round the posts, touching them) →
`girder-a/b` → `joist-*` (three) → `floor` (boards) → `sill-*`, `chest-beam-*`, `wall-*` (boards, lower vertical,
upper slanted) → `plate-*` (at the upper corners) → `rafter-*` (hip rafters to the apex, commons between) →
`thatch` (a computed pyramid shell with its thickness, its eaves cut edge, a seeded ragged hem ±40 mm
**(chosen)**) → `smoke-hood` (the opening over the door) → `door` (sliding) → `ladder` (leaning from the ground to
the doorway sill) → `bench-*` (under the house).

**Reads as real**:
- the dark space under the house, the four posts and their rat-guard discs;
- the roof's eaves coming down below the floor, the box hidden in its shadow;
- the walls flaring out above the chest beam;
- the deep thatch at the eaves, ragged; the smoke hood;
- the ladder: the only way up.

**Reference photos**:
- Wikimedia Commons, Category:Ifugao house: https://commons.wikimedia.org/wiki/Category:Ifugao_house — eave height /
  post height; roof width / box width.
- Bello 1965 (text; the house types it describes), *Asian Studies* 3(1):
  https://asj.upd.edu.ph/mediabox/archive/ASJ-03-01-1965/Bello.pdf.

Moving parts: `door` slides 0.6 m **(chosen)** sideways (`b.slides`). Slots: `wood-raw` (dark hardwood override),
`thatch` (cogon override), `stone` (footings), `rope` (lashings at the apex and the ladder).

### 1.7 treehouse: play hut in a host tree (variants `platform`, `posts`)

A modern backyard treehouse: a platform bolted to the trunk on one side and carried on posts on the other, a small
board hut with a shed roof, a guard round the deck, a ladder.

| | Value | Source |
| --- | --- | --- |
| Tree bolts | treehouse attachment bolts (TAB): a 1.25 in (32 mm) perch, a 3 in (76 mm) collar sunk 1 in into the trunk; a floating bracket on each bolt carries the beam | treehouse bolt maker's product pages (read: "1.25" perch diameter ... a 3" collar ... a recommended embedded collar depth of 1""); floating bracket (same pages) |
| Platform | 2.4 x 2.4 m, deck at 2.4 m **(chosen)**; two beams (2 x 2x10 **(chosen)**), joists 2x8 at 16 in **(chosen)**, decking 2x6 with 6 mm gaps **(chosen)** | nominal lumber sizes from modelling-parts `timber/board` (its standards table) |
| Supports | the trunk side on two TABs; the far side on two 4x4 posts **(chosen)** with knee braces | |
| Guard | 36 in (0.914 m) high; no opening passes a 4 in (102 mm) sphere | WAC 51-51-0312, Washington's adoption of IRC R312.1.2 and R312.1.3 (read, quoted in the search result): "not less than 36 inches (914 mm) in height"; "shall not have openings ... which allow passage of a sphere 4 inches in diameter" |
| Ladder | rungs 10 to 14 in apart (12 in), 16 in clear between the rails, the rails running 42 in above the deck | OSHA 29 CFR 1910.23 (read): "spaced not less than 10 inches ... and not more than 14 inches"; "16 inches ... for fixed ladders"; "The side rails ... extend at least 42 inches (1.1 m) above the top of the access level" |
| Hut | 1.8 x 1.8 m, 1.7 m at the low eave, shed roof at 15° **(chosen)**, board-and-batten walls, a door opening 0.6 x 1.3 m and a window 0.5 x 0.5 m **(chosen)** | |
| Tree | a broadleaf trunk Ø 0.60 m at 1.3 m, flaring to 1.0 m at the ground, forking at 3.2 m into three scaffold limbs reaching 6.0 m **(all chosen)**; bark ridges 10 mm deep **(chosen)**; no leaves (section 8, question 3) | |

Variants: `platform` (survival: the bare platform with a rope rail and a tarp lean-to on it, no hut); `posts` (no
tree: the platform on four posts with knee braces, for scenes that bring their own tree).

**Parts as built**: `trunk` (a computed mesh: the root flare, the bark ridges, the fork) → `limb-*` (computed tubes
from the fork, their bases blended into the trunk by a 50 mm overlap **(allowed, depth written)**) → `tab-*` (the
bolts, set into the trunk by the collar depth) → `bracket-*` → `beam-*` → `post-*` (on footings) → `brace-*` →
`joist-*` → `deck-*` → `guard-post-*`, `rail-*`, `baluster-*` → `hut` walls, `rafter-*`, `roof` (shingles) →
`ladder` (rails and rungs) → `hatch` (moving) / `door`.

**Reads as real**:
- the bolts: the steel collar and perch where the beam meets the tree, the beam on a bracket, not stuck into the
  bark;
- a deck that is boards with gaps; balusters at 4 in;
- the ladder's rails running up past the deck to a handhold;
- a tree with a flare at the ground and ridged bark, forking above the hut;
- the hut small (1.7 m eave: a child's height).

**Reference photos**:
- Historic England list entry 1052164, the Pitchford tree house (an old tree house in a lime), via
  https://britishlistedbuildings.co.uk/101052164-tree-house-approximately-100-metres-to-south-west-of-pitchford-hall-pitchford
  (photos page linked there) — platform height / trunk height; hut size against the trunk.
- the bolt maker's product photos (the collar and perch on a trunk):
  https://treehousesupplies.com/products/tab-powder-coated.

Moving parts: `door` turns 0 to 100°; `hatch` (the ladder's opening in the deck, `kids` only if the ladder comes up
through the deck: param `ladder: side | through`, default side **(chosen)**). Slots: `bark` (tree), `wood-raw`
(lumber), `steel-dark` (bolts, brackets), `shingle` (hut roof), `rope` (`platform`), `fabric-a` (`platform` tarp).

### 1.8 stone-cottage and ruined-house (one builder: `dwellings/cottage.mjs`)

The single-storey rubble cottage of the Highlands and Islands. `stone-cottage` builds it whole; `ruined-house`
builds the same cottage and then breaks it (inventory: "Run a building generator, then boolean damage (Manifold),
fracture, rubble scatter"). The intact cottage is a catalog row of its own: it costs one line (as set 6's
`shack-corrugated`) and it is the "before" of the ruin.

| | Value | Source |
| --- | --- | --- |
| Type | single storey, mortared rubble, both gables masonry, each with a flue and a hearth; two rooms with a small room and a stair between; attic sleeping space | HES Case Study 22, Downie's Cottage (read): "constructed of a single storey in mortared rubble stone. Both gables are masonry, one with an internal flue ... two principal rooms ... separated by a stair and smaller bedroom"; "Heating would have been provided by the two hearths, one on each gable" |
| Walls | 0.70 to 0.80 m thick (0.75), large boulders, some split to give a flat face; flush lime pointing, traces of limewash | HES CS 22 (read): "The solid masonry walls varied between 700-800mm thick, built of large glacial boulders, some split to give a flat face"; "flush pointed in lime, and traces of limewash survived" |
| Size | 9.5 x 5.5 m outside, wallhead 1.9 m **(chosen: the case study says the footprint is "very small", no size given)** | |
| Roof | heather thatch on couples, pitched 50° **(chosen; FAO's minimum for grass is 45°)**, 0.35 m thick **(chosen)**; held by a net of ropes weighted with stones hanging at the eaves | HES CS 22 (read): "The roof was originally a heather thatch"; HES blog (read): thatch "held by a lattice of ropes ... and weighted with stones" (Western Isles); a flagstone at the eaves (Shetland) |
| Openings | a door on the front, a small sash window each side of it, one at the back **(layout chosen)** | HES CS 22 (read): "a single sash window", "window fully open with a raised sash" |
| Chimneys | a stack on each gable, 0.9 x 0.6 m **(chosen)**, 0.6 m over the ridge **(chosen)** | |

**How the ruin is made** (`ruined-house`; seeded, every level the same draws):
1. The whole cottage is built (the same parts, same names).
2. The roof: `roofless` (default) removes thatch, couples and ropes, leaving two couple stubs in the wallhead
   **(chosen)**; `collapsed-roof` leaves the couples fallen in, each turned about its foot on one wallhead until it
   rests on the floor or the opposite wall (a measured rest, not a guess), the thatch gone; `burnt` the same with
   the timbers in `charred`, shortened by burning (seeded 20 to 60%).
3. The walls: the case study's own damage (read: "The rear wall had largely collapsed; the gable masonry was very
   fragile, with settlement in the corner"; a byre "standing to the eaves height") gives the pattern: the gables
   stand, the rear wall is broken down over a seeded span (2 to 4 m) to 0.4 to 1.0 m above the ground, a corner is
   lost, the wallheads step down. Each break is a boolean DIFFERENCE by a cutter whose edge steps by stone course
   (0.25 m **(chosen)**) and by stone length (0.3 to 0.6 m), so the broken top reads as masonry, not a smooth cut;
   cutters grown 2 mm past any face they share (kernel bug).
4. Lintels go: over each window the wall above falls into a V gap **(chosen)**.
5. Rubble: the removed wall volume times 1.3 for bulking **(chosen)** becomes loose stones (`dwellings/mesh.mjs`
   `stone`) heaped inside and outside the broken spans at a 35° slope **(chosen)**, every stone resting on the
   ground or on another (checked).
6. Stones stand proud on every broken wallhead and edge (the course and its stones as real blocks, 0.25 m high, set
   back seeded 0 to 40 mm), so the masonry shows where the face is broken.

**Parts as built** (intact): `footing` → `wall-front/back/gable-l/gable-r` (prisms of the 0.75 m section, lime
faces, quoins at the corners as stones 10 mm proud **(chosen)**) → `lintel-*` (stone) → `sill-*` → `window-*`
(frame, sash, `glass`) → `door` (planked, moving) → `chimney-l/r` (stacks with a cope) → `couple-*` (roof couples on
the wallheads) → `thatch` (a prism of the roof section with its eaves and gable verges, rounded at the ridge) →
`rope-*` (the net: ropes over the ridge every 0.5 m **(chosen)** and along the slope) → `weight-*` (stones hanging on
the ropes at the eaves) → `floor` (flags: interior).

**Reads as real**:
- (cottage) thick walls: the 0.75 m reveal at every window and the door; the low wallhead under a deep, rounded
  thatch; the rope net and its hanging stones;
- (ruin) gables standing to their full height, blank against the sky, the flue showing as a slot in the broken
  gable top; the rear wall fallen into a heap of stones with the courses showing in the break;
- (ruin) window openings that have lost their lintels; the fireplace on the gable inside;
- (burnt) black couples fallen at an angle across the room.

**Reference photos**:
- HES Refurbishment Case Study 22, Downie's Cottage, Braemar, figs. 4 and 5 (the cottage before repair, the
  thatch under planks) and the byre (standing to its eaves):
  https://hiberatlas.eurac.edu/smartedit/projects/32/refurb-case-study-22.pdf — wallhead / gable height, window size
  / wall.
- Wikimedia Commons, Category:Arnol Blackhouse (an HES property: roped thatch and weights):
  https://commons.wikimedia.org/wiki/Category:Arnol_Blackhouse — rope spacing, thatch depth at the eaves.

Moving parts: `door` turns 0 to 100° (`stone-cottage` only; the ruin's door is gone). Slots: `stone`, `plaster`
(limewash, the cottage's front), `thatch` (heather override), `rope`, `wood-raw` (couples, door, windows),
`glass`, `charred` (`burnt` only: a declared slot of that variant).

### 1.9 lean-to: field lean-to (variants `tarp`, `reflector`)

| | Value | Source |
| --- | --- | --- |
| Supports | two trees or upright poles about 2 m (7 ft) apart; without trees, a bipod of Y-shaped sticks at each end | FM 21-76 ch. 5 (read): "two trees (or upright poles) about 2 meters (7 feet) apart"; "If a standing tree is not available, construct a bipod using Y-shaped sticks" |
| Ridge | a pole about 2 m long, 2.5 cm (1 in) thick, tied at waist to chest height (1.2 m **(chosen)**) | FM 21-76 (read) |
| Beams | five to eight poles about 3 m (10 ft) long, 2.5 cm thick, from the ridge to the ground; 7 beams **(chosen)**; their tops 0.2 m past the ridge **(chosen)**, so they lie at 25° (derived) | FM 21-76 (read) |
| Cover | saplings or vines crisscrossed on the beams, then brush, leaves, needles or grass "starting at the bottom and working your way up like shingling"; bedding inside | FM 21-76 (read) |
| Back to the wind | the back faces the wind (+z is the open front) | FM 21-76 (read) |
| `reflector` | a fire reflector wall: four stakes 1.5 m long, two rows of stacked green logs, earth between, the stake tops bound; a drying rack of 2 cm poles from the ridge to the wall | FM 21-76 (read) |
| `tarp` | a tarp or poncho tied by its corner ropes waist high between the supports, its other edge staked down with three 30 cm stakes; drip sticks 10 cm, tied about 2.5 cm from the grommets | FM 21-76, poncho lean-to (read). Tarp 2.0 x 3.0 m **(chosen)** |

The supports are the bipods by default (freestanding, placeable anywhere); param `trees: true` puts two bare trunk
stubs (the treehouse's trunk code at Ø 0.25 m **(chosen)**) instead.

**Parts as built**: `bipod-l/r` (two Y-sticks each, crossing at the top, lashed) → `ridge` (lashed in the crotches)
→ `beam-*` (from the ground to over the ridge, `touches` it) → `lattice-*` (saplings across the beams) → `bough-*`
(shingled bough mats: each a computed shell, a flat fan of needles' outline 0.6 x 0.4 m **(chosen)**, 30 mm thick,
its edge ragged, laid in courses from the bottom up, each overlapping the one below by half) → `bed` (needles,
interior). `tarp`: `tarp` (a computed shell: tight along the ridge rope, sagging 3% of the span **(chosen)** to the
staked edge), `rope-*`, `stake-*`, `drip-stick-*`. `reflector`: `stake-*`, `log-*`, `fill`, `rack-*`.

**Reads as real**:
- thin poles (2.5 cm) lashed, not glued; the Y crotches carrying the ridge;
- the bough cover as overlapping courses with ragged edges and depth, not a green slab;
- (`tarp`) the tarp's sag and its tie-outs; the drip sticks hanging on the ropes;
- (`reflector`) the log wall with its stakes and earth fill, facing the open front.

**Reference photos**: FM 21-76 figs. 5-9 (field-expedient lean-to and fire reflector) and 5-1 (poncho lean-to), in
the text reproduction https://survivalmanual.github.io/05 — beam slope, cover depth, reflector distance.

Moving parts: none (`motion: none`: nothing on a lean-to moves). Slots: `bark` (unpeeled poles), `foliage`
(boughs), `rope` (lashings), `fabric-a` (`tarp`), `wood-raw` (`reflector` logs' cut ends use `wood-end`),
`earth` (`reflector` fill).

## 2. Checks and pass marks

Every asset: all of set 1's checks (envelope ±2 mm of the spec size, or ±5 mm where a seed moves a top; stands on
y = 0; centred or on its origin part; contacts ±0.1 mm; no unexpected overlaps; touching pairs really only touch;
closed and outward; validate; budget per level; LOD bounds within 1 px; same slots or a declared drop; export one
mesh per slot plus the moving parts). Every check is shown to fail on a planted fault before it is trusted
(review.md): one planted fault per asset, named below with a *†*.

| Asset | Check | Pass mark |
| --- | --- | --- |
| log-cabin | inside size between opposite walls' inner faces (at mid-height, `sectionWidth`) | 4.267 x 4.877 m ±0.03 (logs are seeded) |
| | every log rests on the log it crosses below (`restsOn`, Manifold within 1 mm) *† a log lifted 5 mm* | all |
| | no log intersects another more than 2 mm (the scribe's fit; `allowOverlap` with that depth) | all |
| | the side walls' courses are half a course above the end walls' (landmark per course) | ±10 mm |
| | crown projection past the outer face | 0.63 ±0.05 m (seeded) |
| | roof pitch from the purlins' tops | 33.7° ±0.3° |
| | eave overhang; porch depth | 0.46 ±0.01; 1.80 ±0.01 m |
| | door opening 2.03 m high; the door turns 30, 60, 100° clear | ±5 mm; clear |
| | a 1.8 m figure stands inside under the purlins and passes the door (probe) | clear |
| | `two-storey`: plates at 5.2 m, no crowns (logs end flush ±5 mm); `hunting-lodge`: crowns shorter each course up | as stated |
| yurt | lattice: 75 heads + door frame; head spacing 0.227 m (gaps); wall 1.500 m high | count; ±2 mm |
| | 81 uni; each touches its lattice head and its toono socket (`touches`) *† one pole 10 mm short* | all |
| | toono Ø 1.240 (`sectionWidth`); its top at 2.300 m (as built, with the cover) | ±2 mm |
| | pillars 2.27 m, on the floor and under the toono (contact) | ±2 mm |
| | felt and canvas: each a closed shell; the canvas touches the felt; neither cuts a pole or lath (real intersection) | all |
| | the felt's hem 0.35 m above the ground (default) | ±5 mm |
| | doors 1.05 x 1.34 m opening; leaves turn 30, 60, 100° clear; toono cover turns to 170° clear | ±2 mm; clear |
| tipi | base 5.64 m across (long axis), short axis ≥ 0.90 of it | ±10 mm |
| | cover apex 5.15 ±0.05 m; pole tips ≤ 6.70 m; every pole's butt on the ground | as stated |
| | the cover touches every pole it lies on and cuts none (real intersection under 1 mm) *† one pole 20 mm outside the cone* | all |
| | lacing pins every 0.178 m (7 in) up the front | ±2 mm |
| | door opening an oval 1.17 x 0.51 m, its bottom 0.30 m above the base edge | ±5 mm |
| | `hide`: 14 hides, every seam a closed loop on the cover | count |
| igloo | catenary: the outer profile within 15 mm of y = a (cosh(x / a) − 1) fitted to d and h (`verify` on the vertices) | ≤ 15 mm |
| | base diameter 2.50, height 1.50 (h/d 0.60) | ±10 mm |
| | blocks 0.9 to 1.2 m long, 0.6 high, 0.15 to 0.20 thick (from each block's own bounds) | all |
| | each block rests on the one below in the spiral and leans on the one before (`restsOn` both) *† one block lifted 5 mm* | all |
| | the bed joints rise one block height per turn (spiral pitch) | ±10 mm |
| | shell volume x 0.43 t/m³ = mass (reported, not a pass mark) | |
| | the door block slides out 0.7 m clear; with it in, the door is shut (probe) | clear; blocked |
| | `winter`: main floor 0.23 m above the passage; door 0.91 m high; bench 0.76 m; trench 1.52 x 1.83 | ±5 mm |
| round-hut | wall 1.80 m high, 5.00 m inside (`sectionWidth`) | ±5 mm |
| | roof 45.0° ±0.3° (thatch's underside); thatch 0.18 m thick normal to the slope | ±0.3°; ±5 mm |
| | eaves 1.20 m above the ground | ±10 mm |
| | every rafter touches the plate and the apex ring; the thatch rests on the rafters (`restsOn`) *† a rafter 10 mm off the plate* | all |
| | door opening 0.80 x 1.75 through the wall; the door turns clear | ±2 mm; clear |
| | `wattle`: wall 1.50; door 1.50 m high; central pole fork at 4.50 m | ±5 mm |
| stilt-house | posts 1.52 m to the girders' underside; the girders on the posts, joists on the girders, floor on the joists (contacts) | ±5 mm; all |
| | rat guards touch their posts; nothing else touches a post between the guard and the ground except the ladder (a rat's path) | as stated |
| | eaves 1.22 m above the ground; the roof covers the box in plan (the box's footprint inside the eaves) | ±10 mm |
| | floor 4.0 x 4.0 m; walls slant 15° above the chest beam | ±5 mm; ±0.5° |
| | the door slides 0.6 m clear; the ladder rests on the ground and the sill (`restsOn`) *† the ladder 10 mm short* | clear; all |
| treehouse | deck top 2.40 m; guard top 0.914 above the deck; no gap between balusters ≥ 102 mm (`gapsUnder`) *† one baluster removed* | ±5 mm; all |
| | ladder rungs 0.305 m apart, 0.406 m clear between the rails, the rails 1.07 m above the deck | ±2 mm |
| | each TAB enters the trunk by the collar's 25 mm (allowed, no more); each bracket rests on its bolt; each beam on its brackets | ±2 mm; all |
| | joists 0.406 m apart; decking gaps 6 mm | ±1 mm |
| | the hut sits on the deck; the door turns clear | all; clear |
| stone-cottage | wall thickness 0.75 at every reveal (opening depth) | ±2 mm |
| | wallhead 1.90; roof 50° ±0.3°; thatch 0.35 thick | as stated |
| | every rope weight hangs clear of the wall (gap > 20 mm) and its rope touches the thatch | all |
| | windows and the door are openings through the wall; the door turns clear | all |
| ruined-house | the gables stand to the intact cottage's height (landmark) ±1 course | as stated |
| | rubble volume (measured) = removed wall volume (measured, intact minus ruin) x 1.3 | ±10% |
| | every rubble stone rests on the ground or on another stone (`restsOn`) and no stone intersects another more than 5 mm *† one stone floating 10 mm* | all |
| | no broken edge is a single plane: the broken top has steps at least every 0.6 m along it (`verify` on the vertices) | all |
| | `collapsed-roof`, `burnt`: each fallen couple rests at its foot and its head (two contacts) | all |
| lean-to | ridge at 1.20 m, supports 2.0 m apart; beams 3.0 m, 7 of them, each touching the ridge and the ground | ±10 mm; all |
| | bough courses overlap by half (each course's lower edge below the one above's) | all |
| | `tarp`: the ridge edge at waist height, three stakes, sag 3% ±1% | as stated |
| | `reflector`: stakes 1.5 m, the wall's logs rest on each other | ±10 mm; all |

Review views (GPU host, never software rendering): the six orthographic views, front and rear 3/4 at eye height, a
survival-game view (1.7 m eye height at 12 m), an RTS view (30 m up, 45°), and per asset the close-ups named in its
"Reads as real" list; each reference photo's view with its camera solved (OpenCV PnP from 4 to 6 known points:
corners, door frame, apex), the outline overlaid and scored (IoU ≥ 0.85 **(chosen)**), and the proportions named with
the photo measured on the solved camera. LOD 0/1/2 side by side at their switch distances. Every moving part at both
ends of its travel.

## 3. LOD budgets (to measure)

| Asset | diag | LOD 1 at (1 px) | LOD 2 at (1 px) | LOD 0 | LOD 1 | LOD 2 | What reduces |
| --- | --- | --- | --- | --- | --- | --- | --- |
| log-cabin | 11.1 m | 33 m (29 mm) | 100 m (86 mm) | 20k | 8k | 3k | logs (280 mm: 3.3 px at LOD 2) keep their count; segments 16 → 10 → 6; seasoning checks (8 mm) at LOD 1; daub bands (50 mm: 1.7 px at LOD 1) stay as recessed strips at LOD 1, as flat strips at the mean plane at LOD 2 (0.6 px, colour kept); shakes as rows with butts at 0/1, a stepped strip per row at 2; hinges, window bars at 1 |
| log-cabin `two-storey` | 13.4 | 40 (35) | 121 (104) | 24k | 9k | 3k | as above; weatherboards (0.15 m: 1.4 px at 2) flat at 2 |
| log-cabin `hunting-lodge` | 16.8 | 50 (44) | 151 (130) | 35k | 14k | 5k | as above |
| yurt | 8.7 | 26 (22) | 78 (67) | 30k | 12k | 4k | laths (28 mm: 1.3 px at 1, 0.4 px at 2) keep their count; cells (0.23 m: 3.4 px at 2) stay open: laths 4-sided strips at 1, outward ribbons at 2 (`closed: false`), the lattice above the hem dropped at 2 (interior, behind felt); pins at 1; uni 8 → 4 sides, kept at 2 (the roof's ridge pattern comes from the cover's sag, which stays at 1 and goes at 2: 8 mm, under a pixel) |
| tipi | 10.6 | 32 (27) | 95 (82) | 12k | 5k | 1.5k | poles (50 to 90 mm) keep their count at every level (identity: the hourglass), 8 → 6 → 4 sides; lacing pins (10 mm) at 1; cover ridges kept at 1, cone of 17 facets at 2 (the facets are the ridges); pegs at 2 |
| igloo | 4.0 | 12 (10) | 36 (31) | 3k | 1.2k | 400 | joints (15 mm: 1.5 px at 1) kept at 1, a smooth shell at 2 with the same outline (0.5 px); blocks 4 x 3 grids → 2 x 2 |
| igloo `winter` | 9.4 | 28 (24) | 85 (73) | 9k | 3.5k | 1k | joints merged at 1 (0.6 px), the vaults as shells; bench and trench (interior) at 2 |
| round-hut | 11.0 | 33 (28) | 99 (85) | 8k | 3k | 1k | thatch steps (15 mm) at 1; rafters under the eaves at 2 (interior shade); segments 48 → 24 → 12 |
| stilt-house | 12.5 | 38 (32) | 113 (97) | 7k | 3k | 1k | wall boards (0.2 m: 2 px at 2) flat at 2; ladder rungs kept (identity) as 4-sided; rat guards kept (identity) 16 → 8 sides |
| treehouse | 9.0 | 27 (23) | 81 (70) | 25k | 10k | 3.5k | bark ridges at 1 (10 mm: 0.4 px); balusters (gaps 90 mm: 1.3 px at 2) one panel at the mean plane at 2; deck gaps (6 mm) at 1; bolts and brackets at 2 (`steel-dark` declared drop: 32 mm under a pixel at 81 m) |
| stone-cottage | 13.0 | 39 (34) | 117 (101) | 12k | 5k | 2k | rope net (12 mm) at 1, the weights stay (0.25 m stones, identity) as 6-sided; quoins at 1; window bars at 1 |
| ruined-house | 12.6 | 38 (33) | 113 (98) | 20k | 8k | 3k | rubble stones under 0.2 m merge into the heap's hull at 1; the broken-top course stones keep their count (they make the ruin's outline) with fewer faces |
| lean-to | 4.0 | 12 (10) | 36 (31) | 10k | 4k | 1.2k | boughs: needles' outline 24 → 12 → 6 points; poles 6 → 4 sides, kept (25 mm: 0.8 px at 2, but they are the outline); lashings at 1 (`rope` declared drop at 2) |

The LOD 0 figures are estimates; the ratios (≤ 0.5, ≤ 0.2) are the pass marks. Section 5 will hold the measured
numbers.

## 4. Build order (phase 2)

1. `dwellings/mesh.mjs` (computed meshes through `import`: shell, sweepRing, log, stone); prove it on one log and
   one felt panel (closed, outward, volume) before any asset.
2. lean-to (small, exercises poles, lashings, boughs) → igloo → tipi → yurt → round-hut → stilt-house →
   log-cabin (default, then `two-storey`, then `hunting-lodge`) → treehouse → stone-cottage → ruined-house.
3. Per asset: blockout at true size, checks with a planted fault, form, the "Reads as real" details, LODs, GPU sheets
   with the reference photos' solved views and numbers, the as-built record (section 5) and the catalog rows.

Kernel bugs planned around: `join` with rotations (every computed mesh is written in world space; nothing placed by
a rotation is joined before its transform is applied); helix sweeps (laths, the lash rope and every curved path are
computed in `sweepRing` with a rotation-minimising frame, not swept); boolean slivers (every cutter grown 2 mm past
faces it shares: notches, wall breaks, door cuts); stale `measure` bounds after a turn (`applyTransform` after every
turn: fallen couples, door poses); false motion clashes for face-to-face unions (moving leaves keep 3 mm gaps to
their frames, and parts attached to them do not touch other parts).

## 5. As built

Phase 2 (2026-12-31). Gate 2: run.mjs **ALL PASS** at every level and variant listed. GPU review and the solved-camera
photo comparisons are **not done**: the GPU host renders only in SwiftShader since its reboot (no desktop login), so no
sheets exist yet. Planted faults (review.md) were run with `DW_FAULT=<fault> node run.mjs <id> --variant fault --lods 0
--out tmp/props-set-fault` and each failed its check: lean-to `beam-lifted`, igloo `block-lifted`, tipi `pole-out`, yurt
`uni-short`, round-hut `rafter-off`, stilt-house `ladder-short`, log-cabin `log-lifted`, ruined-house `stone-float`.

| Asset (variant) | LOD 0 | LOD 1 | LOD 2 |
| --- | --- | --- | --- |
| lean-to | 11196 | 4136 | 1216 |
| lean-to `tarp` | 3144 | 1184 | 324 |
| lean-to `reflector` | 12196 | 4712 | 1552 |
| igloo | 8320 | 3814 | 640 |
| tipi | 11252 | 5482 | 1884 |
| tipi `hide` | 15966 | 7786 | 1884 |
| tipi `four-pole` | 11262 | 5492 | 1884 |
| yurt | 44980 | 21232 | 7204 |
| yurt `skirt-down` | 44980 | 21232 | 6564 |
| yurt `frame` | 28520 | 13616 | 4680 |
| round-hut (mud) | 9996 | 4564 | 1352 |
| round-hut `wattle` | 10498 | 4464 | 1368 |
| stilt-house | 7718 | 1954 | 1054 |
| log-cabin | 44876 | 16416 | 7692 |
| stone-cottage | 9724 | 2748 | 1588 |
| ruined-house (roofless) | 24670 | 3510 | 2662 |
| ruined-house `collapsed-roof`, `burnt` | 24682 | 3522 | 2674 |

Phase 3 (2027-01-01, kernel `ec3c4ce9`): every asset, level, variant and pose rebuilt: **ALL PASS**, triangles as
above except tipi `four-pole` LOD 1 5490 and ruined-house 24668/3508/2660 (`collapsed-roof`, `burnt` 24680/3520/2672).
The eight planted faults still fail. GPU review (ANGLE Metal, 81 shots, the 1.8 m figure now behind-right of each
footprint, the stilt house's 3/4 view at eye height): igloo, round hut, log cabin, stilt house, tipi and cottage read
as their types. Open from the review: the yurt's folded crown cover stands off the roof like a plate (a rigid slab
cannot drape); the ruin's rubble lies in visible rows (a grid, not a heap); the lean-to's bough cover reads thin and
the bed as a bright slab. Photo comparisons (solved cameras, IoU): not done.

Phase 4 (2027-01-01, second agent; GPU review of all 21 rows, 148 shots: `scratchpad/dw/render/all2.json`, tiles
`scratchpad/dw/v1.png` to `v3.png`). Gate 2 **ALL PASS** for every row below; the planted faults still fail (`stone-float`,
`beam-lifted`, new `baluster-removed`).

| Asset (variant) | LOD 0 | LOD 1 | LOD 2 |
| --- | --- | --- | --- |
| yurt (also `skirt-down`: LOD 2 6744) | 46728 | 21892 | 7384 |
| ruined-house (`collapsed-roof`, `burnt`: +12 each) | 20916 | 6252 | 3396 |
| lean-to | 10840 | 3800 | 1040 |
| lean-to `reflector` (`tarp` unchanged) | 11840 | 4376 | 1376 |
| treehouse | 9020 | 2836 | 1248 |
| treehouse `posts` | 7084 | 1860 | 812 |
| treehouse `platform` | 5556 | 1912 | 948 |

- Colour bug fixed: the `colors` of log-cabin, round-hut and yurt sat inside a `//` comment (pale defaults). Moved out; the
  GLBs now carry #7a6650 and #6d6457 (cabin), #a68b5b (hut), #c2461f (ger). Rebuilt ALL PASS, triangles unchanged.
- yurt: the crown cover is now soft felt lying on what is under it (the ring's top, a 45° bridge, then the roof cone by
  the cone's development: a flat sheet keeps its lengths), its free edge curled 12 mm. It is no longer a hinged moving
  part (felt folds, it does not turn rigid): param `flap` 0 (closed, a pose) or folded back (default), each checked as
  built. LOD 0 cap 45000 → 47000 (the draped cover is 1.7k triangles). Clearance 1 mm plus a cell's chord sag (4 mm at LOD 2).
- ruined-house: the rubble is heaped by `dwellings/heap.mjs`: stones (sizes 0.32-0.62 x 0.20-0.34 x 0.26-0.48 m, seeded
  turns and tilts) dropped one by one at each break's foot (inside and out, per the removed volume of each break), rolling
  on where they would lie steeper than 35°; each level drops its own volume-matched stones at the same plan places by the
  exact polyhedral contact (vertex-face both ways and edge-edge), sliding off contacts steeper than 60°. LOD 0 stones at
  seg 7 (168 triangles). The footprint grows to 11.1 x 9.4 m with the stray stones (up to 1.6 m out).
- lean-to: the cover is a layered bough thatch: boughs 0.6 m long, butt up, narrow at the butt, widest two thirds down,
  ragged sides and needle tips, domed 45 mm; every other bough in a course laps over its neighbours, so a course is two
  boughs deep (0.092 m) and each course's bed tilts 2D. The bed is a lumpy needle-litter mound (FM 21-76 bedding) in
  `thatch` with a per-model colour #7a5a3c (dry pine needles, chosen). Look: reads layered from behind; from the open
  front at a low angle the air wedges between courses show sky (open item).
- treehouse built (all three variants): beams 2 x 2x10 either side of the trunk on two TABs (collar 25 mm into the
  ridge line, landmark), floating U brackets, front posts with knee braces; joists 0.406 apart (landmarks ±1 mm),
  16 deck boards with 6 mm gaps; guard top 0.914 over the deck, baluster gaps all equal and under 102 mm (gapsUnder);
  ladder 406 mm clear, rungs every 0.305 m, rails 1.07 m over the deck; hut walls, battens, rafters, sheathing and
  shingle courses (riding 2t) at 15°, the door turns clear; three limbs lean back and to the sides, clear of the roof.
  Platform 2.33 x 2.47 m (16 boards, 7 joists). The hatch and param `ladder: through` are not built. Footprint 3.5 x 6.0 x 4.7 m.
- Review fixes (phase 4b): the tipi's smoke flaps are soft canvas or hide, sewn straight on their inner edge and held
  only at the pocket, bellying out 60 mm (chosen) with the free edge drooping in (tipi 11764 at LOD 0; all three tipi rows
  ALL PASS); the cabin's round logs shade smooth (smooth angle 60°; the 10-sided silhouette stays, LOD 0 budget unchanged;
  ALL PASS, 44876 / 16416 / 7692); the LOD-row views are centred and pulled back so all three levels are in the frame
  (`scratchpad/dw/render/views-dw.py`); the tipi door close-up is re-aimed, but the closed door cover is the same canvas
  hung 4 mm off the cover and does not read in the render (open: a pose with it turned aside, or a visible hem).
- Still open from the review: the bough thatch reads regular (scales); the lean-to sees through between courses from a
  low front view.
- Not done in phase 4: log-cabin `two-storey` and `hunting-lodge`, igloo `winter`, the photo comparisons, the round
  hut's splash band, the tipi liner, the lean-to `trees` param (phase 5 below).

Phase 5 (2027-01-01, third agent). Gate 2 **ALL PASS** for every row below, poses included; planted faults fail their
checks (`DW_FAULT=log-lifted` on new variants `fault-two-storey`, `fault-lodge`; `block-lifted` on `fault-winter`;
`beam-lifted` on the lean-to). The default cabin and igloo build byte-identical commands after the refactors (diffed).
GPU review on the host (ANGLE Metal): `scratchpad/dw/render/p5-*.json`.

| Asset (variant) | LOD 0 | LOD 1 | LOD 2 |
| --- | --- | --- | --- |
| log-cabin `two-storey` | 56698 | 16400 | 6896 |
| log-cabin `hunting-lodge` | 87552 | 33278 | 16326 |
| igloo `winter` | 40470 | 8084 | 2720 |
| lean-to (`reflector`; `tarp` unchanged) | 10844 (11844) | 5240 (5816) | 1040 (1376) |
| tipi (`hide`, `four-pole`) | 12596 (17310, 12606) | 6010 (8314, 6018) | 1884 |

- log-cabin `two-storey` (`dwellings/hewn-house.mjs`): 20 x 18 ft inside (measured 6096 x 5486 ±30); twelve courses of
  hewn logs 0.15 m thick, heights seeded 0.28 to 0.36 (sills 0.36), wane on their edges (3 points at LOD 0, a chamfer at
  1, the corner at 2); half-dovetail corners: at each corner the ends stack alternately half a course high (0.191 m),
  each end's top sloping 1 in 4 (chosen) down towards its end, the end above notched onto that plane (level along its
  own length), arrises eased 20 mm so the joints show as a V; ends cut flush within 4 mm (checked ±5 mm, no crowns);
  daub between the logs of a wall, sloped, set back 15 to 30 mm; loft joists 3 x 8 in housed in the eighth course
  (the ground floor 2.4 m clear); plates 8 x 12 in on the top gable logs' 12 in cantilevers, top at 5.20 m (landmark
  ±5 mm); rafters 3 x 6 in at 40.00° with a bird's mouth on the plate, tails 0.25 m, fly rafters at 0.15 m verges; laths
  under riven shingles (24 in, 7½ in to the weather, butts 10 to 16 mm, widths 0.08 to 0.25 m, each course lifted over
  the one below), two ridge boards cut plumb; gable studs and clapboards (wedge section, 0.125 m to the weather; one
  panel at LOD 2); a stone chimney (courses of boxed stones round a mortar core, stepped shoulders, a flue; one solid at
  LOD 1 and 2) 0.9 m over the ridge, free of the verge by 0.03 m; door 3 ft x 6 ft 6 in under the front eaves, six
  four-light windows. The Trail of Tears guide's stone chinking under the daub is not modelled (hidden); no fireplace
  opening or stair inside.
- log-cabin `hunting-lodge` (`dwellings/lodge.mjs`): 28 x 20 ft inside (chosen); round logs Ø 0.375 (seeded), saddle
  notches scribed (fit ≤ 2 mm at LOD 0), butts and tops alternating course to course (USDA 579; without it the 10.8 m
  logs' taper closed the 50 mm band); crowns sawn square, 0.90 m at the foot to 0.35 m at the top past the wall (checked:
  each shorter than the one under it); nine courses over the sills, loft joists Ø 0.24 through the eave walls at the
  seventh gable course (ends projecting 0.70 m in front), three knee-wall courses; log gables, purlins Ø 0.26 at 35.00°,
  a 0.6 m rake, shakes in rows between the purlins; the porch 2.40 m deep (axis + radius, ±10 mm) on a shed roof at 18°
  (chosen): ledger on the joists' ends, nine pole rafters scribed onto the ledger and the beam, four nailers, shakes; the
  beam on four round log columns Ø 0.28 standing on a plank deck at the door's floor (sleepers on stones) between the
  gables' crowns; stone chimney as the two-storey's. The lodge's spec budget (35k) was low: 87.6k at LOD 0 (the logs run
  10.8 m with notch rings at every crossing); the ratio marks hold (0.38, 0.19).
- igloo `winter`: the builder is refactored into `domeBlocks` / `domeChecks` (the default's commands unchanged). Main dome
  R 2.0, H 3.05 (measured 3996 x 3050, catenary within 3.8 mm over 720 outline points), a 72-step lattice with each
  block's step count fitted to its own mid-height (lengths 0.9 to 1.2 m), 12 blocks in the first ring; the outer dome
  R 1.125, H 1.83 (Boas "about six feet"), 56 steps, 7 in the first ring, a 0.30 m key, its catenary within 3.8 mm; the
  passage a barrel of blocks in 7 courses (1.0 m long, broken half a block), its outer section a semi-ellipse 1.85 m wide
  (fig. 491) and 1.60 m high (chosen: under the outer dome, fig. 492 c), its ends cut by each dome's solid (true face grown
  1 mm past its own chords), so it meets the domes with a gap of at most a chord and a groove; doors: 0.70 x 0.91 m into
  the main room (probed ±5 mm), 0.60 x 1.20 m passage to outer dome (chosen), 0.60 x 0.76 m outer door with the sliding
  block; main floor 0.23 m (landmark), the bank 0.76 m over it (landmark), the trench 1.52 x 1.83 m (probes 5 mm
  inside clear, 5 mm over blocked); window 0.45 x 0.50 m (chosen) over the passage with an 80 mm ice slab mid-wall; head
  joints that a doorway cuts away are reported, not checked (4 of the 57 + 21 blocks). LOD 1 and 2 are smooth shells (the
  15 mm joints are 0.6 px at 28 m), the bank dropped at LOD 2. Deviation: fig. 491 draws the passage's plan as an
  ellipse; it is built as a straight barrel (a long dome would stand too low at the main door). Store vaults not built.
- lean-to look fixes: the boughs are seeded (width 0.92 to 1.15 of 0.75 m, place, butt set, thickness 0.78 to 1.22 of
  45 mm, widest point) and soft: each bough's underside is draped on the highest thing under its grid point's
  neighbourhood (the saplings, the courses below, the boughs it laps), 4 mm clear, so no air lies between the courses;
  stems and sides thin. The overlap check now measures the lower edges down the slope on the courses' vertices (a draped
  course moves out along the roof's normal, not along z). GPU: from the low front no sky shows through but a few specks
  of under 1 cm; from outside the thatch still reads as smooth domed mats (open: needle tufts or a texture).
- tipi door: the door cover is now sewn on a willow hoop (Ø 12 mm, chosen) round its rim, which moves with it; the oval
  reads on the GPU. LOD 0 and 1 only.
- Photo comparisons (solved cameras, IoU, feature lines): **not done** in phase 5 (out of time). Downloaded and kept:
  the NPS Palmer-Epard cabin photo (a hewn-log cabin with a framed gable: it matches `two-storey`'s construction, not the
  default's round logs), Boas figs. 491 to 493, and HES Case Study 22's photos (Downie's Cottage under corrugated iron):
  `scratchpad/dw/photos/`. The solver used by the town set (`scratchpad/town/photos/solve.py`) fits these.
- Not done: photo comparisons; the round hut's splash band, the tipi liner, the lean-to `trees` param; catalog previews.

Shared: `dwellings/mesh.mjs` (computed meshes: tube with rotation-minimising frames, sheet, gridSolid, stone, lashLoop,
touchAllOverlaps: every pair of computed parts whose boxes overlap is checked by real intersection, none allowed by
its box alone), `dwellings/logs.mjs` (scribed logs), `dwellings/cottage.mjs` (cottage and ruin).

Deviations from the spec, and why:
- Budgets: the LOD 0 estimates were low for the yurt (45k: 216 laths with a ring at every crossing, 525 knots), log cabin
  (45k: 58 scribed logs) and ruin (25k: 117 rubble stones). The ratio pass marks (≤ 0.5, ≤ 0.2) hold everywhere.
- lean-to: the poles' ground ends are cut level on the ground; stakes and buried ends are modelled above ground only
  (no part below y = 0). `tarp` uses a poncho 1.42 x 2.29 m (FM 21-76's poncho lean-to) hung from a ridge rope: the
  spec's 2.0 m tarp edge equals the 2 m support spacing and leaves no rope for the drip sticks. Reflector stakes stand
  1.2 m (1.5 m, 0.3 driven). Param `trees` not done.
- igloo: blocks on a 48-step lattice with even spans so LOD 1 keeps the same blocks; joints cut 15 x 10 mm; the bed
  joints are cones through the floor's centre (flat facets, shared exactly). Variant `winter`: phase 5.
- tipi: the frame poles are the rulings of one hyperboloid (waist 0.18 m), so the bundle never clashes; the tie 0.15 m
  behind the centre (back steeper). Poles steeper than the cover's slant are cut to the 6.69 m tip height (spec: tips
  ≤ 6.70 m) rather than all 25 ft. Liner (param) and the lash rope's run down to the stake not done. No lap strip at the
  front seam (the pins lie across it).
- yurt: crown squared ends 40 x 32 mm (45 x 35 does not fit 81 round the 1.24 m crown); the crown cover folds back to
  160° (the roof falls 18°: 170° would cut it). The lattice above the hem is dropped at LOD 2 (interior, behind felt);
  laths are open ribbons there.
- round-hut: 28 rafters and posts (0.59 m apart); purlins and rings oriented to bear on the rafters' 45° lines; the mud
  hut's eaves reach 1.20 m 0.8 m past the wall (the roof's build-up lifts the thatch 0.22 m over the wallhead; the spec
  had 0.6 m). Wattle: the plate 0.04 m (3 rods) so the main rafters meet the pole's notch at 4.50 m; the posts stand
  0.17 m (not 0.20) over the plate to clear the 45° thatch. The darker splash band (per-part colour) is not supported by
  the slot system.
- stilt-house: walls, floor and boards merge into slabs at LOD 1 (4 to 6 mm joints: 0.13 px at 38 m); hips are backed
  (their upper faces in the roof's planes). The ragged hem is on the thatch's outer edge only.
- log-cabin: the sills are the side walls' first course, so the end walls run half a course above the side walls (the
  spec's sentence is reversed). Gable courses are 0.37 m (chosen so the fourth gable purlin is the ridge on the 1/3
  pitch); purlins 0.67 to 0.73 m apart along the slope, shakes 32 to 35 in. Shakes have 3 mm side gaps (no side lap);
  at LOD 1 and 2 each shake row is one strip. End-log crowns under the eaves are sawn short where they would meet the
  shakes. Seasoning checks (cracks) not done. Variants `two-storey` and `hunting-lodge`: phase 5.
- stone-cottage / ruined-house: the removed wall volume is counted on a 5 cm grid over the cutters (not measured by
  booleans); rubble stones are counted at one resolution and at LOD 1 and 2 are volume-matched blocks. The rear break,
  lost corner and window Vs are fixed in place (seeded span and height). No fireplace inside the gables.
- treehouse: built in phase 4 (above).
- Facet values and the catalog entry: for the parent (question 6).


## 6. Needs from the shared tools

Kept small; nothing changes for sets 1 to 10:
1. **lib.mjs**: six SLOTS entries (`felt`, `hide`, `earth`, `bark`, `charred`, `foliage`; section 0.5), only inside
   the block `// rustic dwellings (set 11)`. Before adding, check no other set 7 to 12 added one of these names
   meanwhile; if one did, use theirs (one word for one thing).
2. **catalog.mjs**: a `dwellings` entry in `SETS` with its list (section 6.1), additive lines only, as every set adds.
3. **run.mjs**: nothing. The computed-mesh helper lives in this set's folder (`dwellings/mesh.mjs`); the
   catenary, gap and rubble checks use `b.verify`; the probes use `castle/kit.mjs`'s `probe` and `restsOn` (read
   only, as the palisade and timber house do).

### 6.1 Catalog names and facets (facets.mjs values only; size from the bounds)

| Id | Catalog name | Facets |
| --- | --- | --- |
| log-cabin | `log_cabin` (+ `log_cabin_two_storey`, `hunting_lodge` variants) | category:building, setting:forest, setting:alpine, era:19th-century, palette:warm, material:wood, material:stone |
| yurt | `mongol_ger` | category:building, setting:rural, era:19th-century, palette:white, material:fabric, material:wood |
| tipi | `tipi` | category:building, setting:rural, era:19th-century, palette:warm, material:fabric, material:wood |
| igloo | `igloo` | category:building, setting:polar, era:19th-century, palette:white |
| round-hut | `round_hut` (+ `iron_age_roundhouse`) | category:building, setting:savanna (mud), setting:rural, era:19th-century (mud), era:ancient (wattle), palette:warm, material:plaster, material:wood |
| stilt-house | `stilt_house` | category:building, setting:forest, era:19th-century, palette:warm, material:wood |
| treehouse | `treehouse` | category:building, setting:forest, setting:garden, era:modern, palette:warm, material:wood |
| stone-cottage | `stone_cottage` | category:building, setting:rural, setting:coastal, era:19th-century, palette:neutral, material:stone |
| ruined-house | `ruined_house` | category:building, setting:rural, era:19th-century, palette:neutral, material:stone |
| lean-to | `lean_to` | category:structure, setting:forest, era:modern, palette:warm, material:wood, material:foliage |

The vocabulary has no steppe, plains or snow value: question 6.

## 7. Sources

Read (text fetched and quoted above):
- NPS, Preservation Brief 26, *The Preservation and Repair of Historic Log Buildings* (Bomberger):
  https://www.nps.gov/orgs/1739/upload/preservation-brief-26-log-buildings.pdf
- NPS and MTSU, *Restoration Guide for Historic Log Buildings on the Trail of Tears National Historic Trail*:
  https://www.nps.gov/trte/learn/historyculture/upload/Restoration-Guide-for-Historic-Log-Buildings-508.pdf
- USDA Forest Service, *Dovetails and Broadaxes: Hands-On Log Cabin Preservation* (Bickenheuser & Snodgrass, 2015),
  parts 1, 2, 5, 6 and Appendix E: https://www.fs.usda.gov/eng/pubs/pdfpubs/pdf15232802/
- Fickes, C. P. & Groben, W. E., *Building with Logs*, USDA Misc. Pub. 579 (Project Gutenberg #59380):
  https://gutenberg.org/cache/epub/59380/pg59380-images.html
- NPS, Palmer-Epard cabin: https://www.nps.gov/places/1867-palmer-epard-cabin.htm
- Meng, C. & Guo, D., Component-Scale Relationships and Morphological Types of Traditional Mongolian Yurts in Inner
  Mongolia, *Buildings* 16(20) 3985: https://www.mdpi.com/2075-5309/16/20/3985
- Ganbat, A. & Yildirim, M. T., Utilization of Mongolian traditional ger's spatial configuration in modern housings,
  GU J Sci Part B 7(3) 2019: https://dergipark.org.tr/en/download/article-file/826348
- White Rose eprint 110122, on the ger's inscription (citing Andrews 1997, Gundegmaa 2013 = the UNESCO nomination):
  https://eprints.whiterose.ac.uk/110122/1/Gers_IJHS_FINALassubmitted.pdf
- Bogd Khaan Palace Museum, Mongol ger (Google Arts & Culture):
  https://artsandculture.google.com/asset/mongol-ger/5gEIZpimTpObow
- UPenn / UNICEF, Mongolian ger year-two study:
  https://www.design.upenn.edu/sites/default/files/files/191011_YearTwo_MongolianGer_UNICEF_rev2.pdf
- Deaver, K. & Deaver, S., Tipis, *Encyclopedia of the Great Plains*:
  https://plainshumanities.unl.edu/encyclopedia/doc/egp.arc.048.html
- *The Plains Indian Tipi*, Mother Earth News 1 (1970), after the Laubins:
  https://www.simplydifferently.org/DL/tipi-howto-men.pdf
- Handy, R. L., The Igloo and the Natural Bridge as Ultimate Structures, *Arctic* 26(4) 1973:
  https://journalhosting.ucalgary.ca/index.php/arctic/article/view/65978
- Boas, F., *The Central Eskimo* (1888), Project Gutenberg #42084: https://www.gutenberg.org/ebooks/42084
- FAO, *Rural structures in the tropics: design and development* (2011), ch. 8:
  https://fao.org/4/i2433e/i2433e05.pdf
- Butser Ancient Farm, Maiden Castle house and Pimperne house: https://butser.org.uk/maidencastle.html ,
  https://butser.org.uk/pimperne.html
- Frescura, F., *The development of rural vernacular architecture in Southern Africa* (Wits, hdl 10539/16763; the
  PDF's OCR is poor: two facts used)
- Bello, M. C., Some notes on house styles in a Kankanai village, *Asian Studies* 3(1) 1965:
  https://asj.upd.edu.ph/mediabox/archive/ASJ-03-01-1965/Bello.pdf
- UNIDO document (housing in the Philippines): https://downloads.unido.org/ot/48/10/4810240/15001-20000_15600.pdf
- Historic Environment Scotland, Refurbishment Case Study 22, Downie's Cottage, Braemar:
  https://hiberatlas.eurac.edu/smartedit/projects/32/refurb-case-study-22.pdf
- HES blog, five thatched buildings: https://blog.historicenvironment.scot/2019/06/five-thatched-buildings-need-know/
- US Army FM 21-76, chapter 5 (text reproduction): https://survivalmanual.github.io/05
- OSHA 29 CFR 1910.23: https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.23
- Treehouse attachment bolt pages: https://treehousesupplies.com/products/tab-powder-coated (and the 1x9 and 3x9
  pages)
- Pitchford tree house listing (Historic England 1052164) via British Listed Buildings
- Wikipedia, Igloo (for the door; the rest it gives is uncited)

Snippets only (not read; not used as numbers): WAC 51-51-0312 (IRC R312 guard text, quoted in the search result);
an encyclopedic rondavel size range; a yurt builder's 23 cm and 68/81/98 pole counts; NPS sod-house 12 x 14 ft;
NLP 1994 monograph on the Ifugao house; Steyn on the rondavel. Blocked: Iranica "Tents" (403), British Museum yurt
parts (Cloudflare), Horniman 1979.109 (403), TU Delft bahay kubo chapter, iccsafe.org (403).

## 8. Open questions for the user

Each with my recommendation first; it is taken unless you say otherwise.

1. **Scope.** (a) all ten folders as listed, the cabin's `hunting-lodge` last **(recommended)**; (b) drop
   `hunting-lodge` and the igloo's `winter` variant (the two heaviest variants); (c) add the Viking longhouse now.
2. **Log notches.** (a) each log a computed mesh with its saddle and crowns built in (`dwellings/mesh.mjs`): exact
   scribed fit, no boolean slivers, fast **(recommended)**; (b) round logs cut by boolean DIFFERENCE with the logs
   they cross (as the timber house's bird's mouths): about 120 booleans, faceted notches; (c) half-lapped boxes (not
   how a log wall is built).
3. **Treehouse tree.** (a) a bare trunk with three scaffold limbs, leaves left to the vegetation generators later
   (the inventory's plan: "a host tree from the vegetation generators") **(recommended)**; (b) leaf clumps as
   shells now (the soft-dough risk of set 4); (c) only the `posts` variant.
4. **Ruin.** (a) `stone-cottage` and `ruined-house` as two rows from one builder, damage seeded **(recommended)**;
   (b) only `ruined-house`, the intact cottage as a param; (c) the ruin built from the log cabin (a burnt cabin).
5. **Ger default.** (a) summer: the wall felt raised 0.35 m so the lattice shows **(recommended)**; (b) winter, cover
   to the ground; (c) the bare frame.
6. **Facets.** (a) use the existing values (rural, polar, forest, savanna) **(recommended)**; (b) add `setting:steppe`
   and `material:snow` to facets.mjs first (a shared file, in the master checkout).
7. **Overlap with the town set (set 10).** (a) this set keeps the rural stone cottage; the town set keeps urban
   houses; if it plans a cottage, it uses this one **(recommended)**; (b) the town set builds the cottage and this
   set only breaks it.

## 9. What I could not verify

- Wall height of the log cabin (8 courses), its daub band width (50 mm), window size and porch depth are chosen: the
  sources give logs, notches, roof and door, not a measured western cabin's elevation. No HABS data page was read
  (loc.gov refused the requests).
- Felt thickness, rope count and lath section of the ger are chosen; Iranica and the British Museum's yurt parts were
  blocked. Uni count: 81 (Ganbat) against 88 (White Rose, citing the nomination); I used the one that shows its count.
- The 5.8 m "standard" ger and its 2.30 m height are a quotation inside Ganbat's paper; its roof (about 18°) is flatter
  than the 41 measured Inner Mongolian yurts (28° to 36°).
- Round hut: no measured southern African hut was read (Steyn's PDF came as images, Frescura's OCR is poor); its
  diameter, wall height and thickness are chosen.
- Stilt house: floor size (16 m²) is taken from a UNIDO line that may mean the whole hut; the roof pitch (55°) is
  chosen; no measured drawing was found. The lowland bamboo house had no source at all.
- Igloo block joint size and door size are chosen.
- Treehouse: platform height, hut and tree sizes are chosen; the guard rule is from a state code's copy of the IRC
  seen in a search result, not the ICC text.
- Stone cottage size, wallhead and pitch are chosen (the case study gives no plan size).
- No reference photo is calibrated yet: the camera solving is phase 2's GPU review.
