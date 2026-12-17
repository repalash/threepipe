# Procedural references: buildings, kits, structures, infrastructure, street, leisure, level kits, military

Tree: `tree-bld.txt` (353 assets in 59 groups). Brief: `BRIEF.md`. Machine-readable copy: `bld.json` (same content). Checked 2026-12-17.

## Summary

1. Buildings are a `generator` problem: footprint → floors → straight-skeleton roof (OSM S3DB shape names) → split-grammar facade (Müller 2006 CGA, Wonka 2003); port Streets GL / OSM2World roof builders (both MIT) and campskeleton (Apache) — the CGAL-based npm skeletons are GPL inside.
2. three.js r186+ now ships MIT city generators (CityGenerator, SkyscraperGenerator, street lights, signals, benches, bins, hydrants, sidewalks): the closest JS starting point for towers, street furniture and city blocks.
3. Roads/rail/bridges/utilities: OpenDRIVE geometry (libOpenDRIVE, Apache) + rotation-minimising-frame sweeps; OSM2World (MIT) already models bridges, rail, pylons, barriers, aeroways; US federal manuals (MUTCD, FAA, FRA, CPSC, OSHA, FM 5-103) give public-domain dimensions.
4. Kits and levels: CC0 Kenney/Quaternius kits for grid conventions and sources; layouts from rot.js (BSD), WFC (MIT ports), Sylves irregular grids (MIT); interiors from Infinigen Indoors (BSD) with Swiss Dwellings (CC-BY) for validation; avoid GPL/NC floor-plan nets and CubiCasa5K (NC).
5. Style consistency: one style sheet per era/culture built from public-domain plates (Fletcher 1905, Viollet-le-Duc, Owen Jones, Vignola, Palladio, Downing, Palliser, Sears, HABS/HAER) and the Ching global index; organise sets like AoE II (13 regional sets shared by civs) with era upgrade tiers like Anno/Civ.

Notes: "unverified" = page could not be opened from this container (several US-gov and ICC sites refuse it). Licence and status for GitHub repos come from a shallow clone (LICENSE file, last commit date, newest tag); npm from the registry. `Use` "source" means take the assets as they are (in `bld.json` `use` is the bare enum; any qualifier such as "source" or "offline only" is appended to `covers`).

## Buildings

### residential — Residential
Assets: house, mansion, log-cabin, townhouse, apartment-block, mobile-home, hut, yurt, treehouse, shack, garage.
Method: `generator` (+ `kit`). Footprint + floors + roof (S3DB params) + split-grammar facade; floor plan first for interiors. Hard: era-consistent detail, roofs on L/U footprints, windows that match rooms.
- Override **mobile-home**: `one-off`. Single extruded trailer body with few parameters. No refs needed.
- Override **yurt**: `generator`. Round lattice wall + crown ring + felt cover: a radial generator, not the box-house pipeline. No verified refs found; build from photos.
- Override **treehouse**: `one-off`. Bespoke platform on a host tree from the vegetation generators. Refs: building-tools.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Müller, Wonka, Haegler, Ulmer, Van Gool. Procedural Modeling of Buildings. ACM TOG 25(3), SIGGRAPH 2006 | paper | paper (c) ACM | algorithm | 2006; no open code (CityEngine is commercial; cgajs partial) | CGA shape grammar: mass models, component split, occlusion queries, snapping | port | https://doi.org/10.1145/1141911.1141931 |
| building_tools (Blender add-on) | library | MIT | Python (Blender bmesh) | v1.0.13; last commit 2025-05-16 | floorplan, floors, windows, doors, balconies, stairs, roofs, multigroups on a bmesh: maps onto our BMesh port | port | https://github.com/ranjian0/building_tools |
| OSM Simple 3D Buildings (+ roof:shape) | spec | wiki CC-BY-SA; tags free to use | OSM tags | page reachable 2026-12-17 | building/building:part, height, levels, roof:shape (flat, skillion, gabled, half-hipped, hipped, pyramidal, gambrel, mansard, dome, onion, round, saltbox), roof:orientation/direction | reference (adopt as our roof/massing parameter names) | https://wiki.openstreetmap.org/wiki/Simple_3D_Buildings |
| Kelly, Wonka. Interactive Architectural Modeling with Procedural Extrusions. ACM TOG 30(2), 2011 | paper | paper (c) ACM | algorithm | 2011; code: campskeleton (Apache-2.0) | per-edge profiles on a weighted straight skeleton: roofs, mansards, dormers | port | https://doi.org/10.1145/1944846.1944854 |
| Infinigen + Infinigen Indoors (Raistrick et al., CVPR 2024) | library | BSD-3-Clause | Python (Blender) | v2.0.0a1; last commit 2026-12-09 | floor-plan room graph from a probabilistic grammar, simulated annealing on plans, constraint DSL for furniture | port | https://github.com/princeton-vl/infinigen |
| Merrell, Schkufza, Koltun. Computer-Generated Residential Building Layouts. ACM TOG 29(6), SIGGRAPH Asia 2010 | paper | paper (c) ACM | algorithm | 2010; no open code | Bayesian network room program + stochastic optimisation of floor plans, then exterior | port | https://doi.org/10.1145/1882261.1866203 |
| Sears, Roebuck: Modern Homes / Honor Bilt catalogues (1908–1940) | book | public domain for pre-1931 issues (US) | — | 1922 issue on Internet Archive | kit houses with plans and elevations (bungalow, foursquare, colonial) | reference | https://archive.org/details/honorbiltmodernh00sear_1 |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### commercial — Commercial
Assets: shop, supermarket, mall, office-tower, office-low, restaurant, bar, hotel, gas-station, car-dealership, cinema, bank, kiosk, amusement-arcade, market-hall.
Method: `generator` (+ `kit`). Ground-floor shopfront + upper-floor split grammar; towers as base/shaft/crown. Hard: signage, glazing, shopfront variety.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| three.js city generators (CityGenerator, SkyscraperGenerator, Sidewalk/Streetlight/Trafficlight/Trashcan/Bench/Hydrant/StreetTree) | library | MIT | JS (three.js, WebGPU/TSL materials) | three r187 (0.187.0, 2026-10-30); in examples/jsm/generators since r186 | grid city layout, tower massing split into base/shaft/crown, floors and bays snapped to a masonry module; parametric street props | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |
| Müller, Wonka, Haegler, Ulmer, Van Gool. Procedural Modeling of Buildings. ACM TOG 25(3), SIGGRAPH 2006 | paper | paper (c) ACM | algorithm | 2006; no open code (CityEngine is commercial; cgajs partial) | CGA shape grammar: mass models, component split, occlusion queries, snapping | port | https://doi.org/10.1145/1141911.1141931 |
| Wonka, Wimmer, Sillion, Ribarsky. Instant Architecture. ACM TOG 22(3), SIGGRAPH 2003 | paper | paper (c) ACM | algorithm | 2003; no open code | split grammars + control grammar for facades, attribute matching for style consistency | port | https://doi.org/10.1145/882262.882324 |
| Esri CityEngine CGA Shape Grammar reference | spec | docs (c) Esri; cityengine-sdk repo Apache-2.0, PRT binaries under Esri terms | CGA language | SDK tag 3.5.12540; last commit 2026-11-11 | operation set to copy for our split grammar: extrude, split, repeat, comp, setback, offset, roofGable/Hip, insert | reference | https://esri.github.io/cityengine-sdk/html/cgaref/cgareference/cgaindex.html |
| cgajs | library | Apache-2.0 | JS (three.js, PegJS) | no releases; last commit 2017-04-03 (stale) | parser + interpreter for a subset of Esri CGA | reference | https://github.com/gromgull/cgajs |
| Neufert. Architects' Data, 5th ed. Wiley-Blackwell 2019 | book | in copyright | — | 5th ed. 2019 (unverified); 3rd ed. 2000 lending copy on Internet Archive | dimensions for every building type, rooms, stairs, farm, sport, transport | reference | https://archive.org/details/architectsdata0003neuf |
| 2010 ADA Standards for Accessible Design | spec | public domain (US gov) | — | 2010; page reachable | ramps 1:12, door clear width 32 in, handrails 34–38 in, reach ranges, counters, toilets | reference | https://www.ada.gov/law-and-regs/design-standards/2010-stds/ |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### industrial — Industrial
Assets: factory, warehouse, power-plant, refinery, cooling-tower, chimney-stack, storage-tank, silo, mine-headframe, sawmill, quarry, corrugated-shed, recycling-plant, data-center, workshop.
Method: `generator`. Sheds, tanks, silos, chimneys are simple parametric solids (box, cylinder, hyperboloid) plus trusses and pipes. Hard: pipe racks and believable process layout.
- Override **cooling-tower**: `generator`. Hyperboloid of revolution with lattice legs: pure math surface. Refs: habs-haer.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| HABS/HAER/HALS (Library of Congress) | dataset | public domain (US gov) | measured drawings (TIFF/PDF), photos | unverified (loc.gov 403 from here) | measured drawings of US houses, barns, mills, bridges, lighthouses, water towers, factories, mines | reference | https://www.loc.gov/pictures/collection/hh/ |
| OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | OSM to 3D: all S3DB roof shapes (+ sawtooth, side-hipped, spindle), bridges, tunnels, railways, power lines/towers, barriers, street furniture, aeroways, masts | port | https://github.com/tordanik/OSM2World |
| Neufert. Architects' Data, 5th ed. Wiley-Blackwell 2019 | book | in copyright | — | 5th ed. 2019 (unverified); 3rd ed. 2000 lending copy on Internet Archive | dimensions for every building type, rooms, stairs, farm, sport, transport | reference | https://archive.org/details/architectsdata0003neuf |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### civic — Civic
Assets: town-hall, police-station, fire-station, hospital, school, university, library, post-office, courthouse, prison, museum, station, capitol.
Method: `generator` (+ `one-off`). Same split grammar as commercial with civic presets (orders, porticoes, domes); capitol and station often one-off. Hard: symmetric classical composition.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Müller, Wonka, Haegler, Ulmer, Van Gool. Procedural Modeling of Buildings. ACM TOG 25(3), SIGGRAPH 2006 | paper | paper (c) ACM | algorithm | 2006; no open code (CityEngine is commercial; cgajs partial) | CGA shape grammar: mass models, component split, occlusion queries, snapping | port | https://doi.org/10.1145/1141911.1141931 |
| Schwarz, Müller. Advanced Procedural Modeling of Architecture. ACM TOG 34(4), SIGGRAPH 2015 | paper | paper (c) ACM | algorithm | 2015; no open code | CGA++: shape trees with context queries, events, generalised splits | reference | https://doi.org/10.1145/2766956 |
| Ware. The American Vignola (1904) | book | public domain | — | 1904 scan on Internet Archive | five classical orders as module ratios: columns, entablatures, arches, doors, windows, balustrades | port | https://archive.org/details/cu31924016228565 |
| Ching. A Visual Dictionary of Architecture, 2nd ed. Wiley 2011 | book | in copyright | — | 2nd ed. 2011/2012 | named parts of every building element: the vocabulary for kit pieces and parameters | reference | https://www.wiley-vch.de/en/areas-interest/engineering/a-visual-dictionary-of-architecture-978-0-470-64885-8 |
| HABS/HAER/HALS (Library of Congress) | dataset | public domain (US gov) | measured drawings (TIFF/PDF), photos | unverified (loc.gov 403 from here) | measured drawings of US houses, barns, mills, bridges, lighthouses, water towers, factories, mines | reference | https://www.loc.gov/pictures/collection/hh/ |
| 2010 ADA Standards for Accessible Design | spec | public domain (US gov) | — | 2010; page reachable | ramps 1:12, door clear width 32 in, handrails 34–38 in, reach ranges, counters, toilets | reference | https://www.ada.gov/law-and-regs/design-standards/2010-stds/ |

### religious — Religious
Assets: church, mosque, temple, pagoda, shrine, stupa, synagogue, monastery.
Method: `generator` (+ `one-off`). One generator per tradition (basilica, mosque, Chinese/Japanese hall, pagoda, stupa, Hindu temple). Hard: culture-correct proportions and ornament.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Dehio, von Bezold. Die kirchliche Baukunst des Abendlandes (1884–1901) | book | public domain | — | scans on Internet Archive | plates of Early Christian, Romanesque, Gothic church plans and sections | reference | https://archive.org/details/diekirchlicheba00bezogoog |
| Viollet-le-Duc. Dictionnaire raisonné de l'architecture française du XIe au XVIe siècle (1854–68) | book | public domain | — | full text on fr.wikisource | Romanesque/Gothic churches, castles, walls, towers, timber houses, with section drawings | reference | https://fr.wikisource.org/wiki/Dictionnaire_raisonn%C3%A9_de_l%E2%80%99architecture_fran%C3%A7aise_du_XIe_au_XVIe_si%C3%A8cle |
| Teoh. Generalized Descriptions for the Procedural Modeling of Ancient East Asian Buildings. CAe 2009 (Eurographics) | paper | paper (c) Eurographics | algorithm | 2009; no open code | generalised parameter description of East Asian buildings (halls, pagodas, curved roofs); abstract read only | port | https://diglib.eg.org/items/7eaa54ec-b2b4-49b7-b117-3f662e977914 |
| Trivedi. Hindu Temples: Models of a Fractal Universe. The Visual Computer 5(4), 1989 | paper | paper (c) Springer | algorithm | 1989 | self-similar shikhara towers (miniature repeats of the whole) | reference | https://doi.org/10.1007/BF02153753 |
| Kaplan, Salesin. Islamic Star Patterns in Absolute Geometry. ACM TOG 23(2), 2004 | paper | paper (c) ACM | algorithm | 2004 | star patterns from tilings (girih, jali screens, tile panels) | port | https://doi.org/10.1145/990002.990003 |
| Fletcher & Fletcher. A History of Architecture on the Comparative Method, 5th ed. 1905 (21st ed. 2019: Sir Banister Fletcher's Global History of Architecture) | book | public domain (1905 ed.) | — | 1905 scan on Internet Archive | plates comparing plans, sections, orders, roofs, ornament per style (Egyptian to Renaissance) | reference | https://archive.org/details/cu31924014452225 |
| Ching, Jarzombek, Prakash. A Global History of Architecture, 3rd ed. Wiley 2017 | book | in copyright | — | 3rd ed. 2017 | world architecture by period and region on one timeline: the era/culture index | reference | https://search.worldcat.org/title/A-global-history-of-architecture/oclc/953222244 |
| OSM Simple 3D Buildings (+ roof:shape) | spec | wiki CC-BY-SA; tags free to use | OSM tags | page reachable 2026-12-17 | building/building:part, height, levels, roof:shape (flat, skillion, gabled, half-hipped, hipped, pyramidal, gambrel, mansard, dome, onion, round, saltbox), roof:orientation/direction | reference (adopt as our roof/massing parameter names) | https://wiki.openstreetmap.org/wiki/Simple_3D_Buildings |

### historic — Historic
Assets: castle, timber-house, windmill, watermill, barracks, manor, longhouse, villa, amphitheatre, pyramid, ziggurat, colonnade.
Method: `generator` (+ `one-off`). Per-era generators (timber frame, Roman villa, longhouse, windmill); pyramid/ziggurat are simple stepped solids. Hard: structure detail (framing, sails, wheels).

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Viollet-le-Duc. Dictionnaire raisonné de l'architecture française du XIe au XVIe siècle (1854–68) | book | public domain | — | full text on fr.wikisource | Romanesque/Gothic churches, castles, walls, towers, timber houses, with section drawings | reference | https://fr.wikisource.org/wiki/Dictionnaire_raisonn%C3%A9_de_l%E2%80%99architecture_fran%C3%A7aise_du_XIe_au_XVIe_si%C3%A8cle |
| Vitruvius. The Ten Books on Architecture (Morgan trans. 1914) | book | public domain | — | Project Gutenberg #20239 | Roman temples, orders, theatres, basilicas, town planning, machines | reference | https://www.gutenberg.org/ebooks/20239 |
| Palladio. The Four Books of Architecture (Ware trans. 1738) | book | public domain | — | 1738 scan on Internet Archive | villa and palazzo plans, orders, proportion rules | reference | https://archive.org/details/gri_33125011569684 |
| Haegler, Müller, Van Gool. Procedural Modeling for Digital Cultural Heritage. EURASIP JIVP 2009 | paper | open access | algorithm | 2009 | CGA rule sets for Pompeii, Roman, Maya cities; workflow for era-consistent rule sets | reference | https://jivp-eurasipjournals.springeropen.com/articles/10.1155/2009/852392 |
| HABS/HAER/HALS (Library of Congress) | dataset | public domain (US gov) | measured drawings (TIFF/PDF), photos | unverified (loc.gov 403 from here) | measured drawings of US houses, barns, mills, bridges, lighthouses, water towers, factories, mines | reference | https://www.loc.gov/pictures/collection/hh/ |
| Fletcher & Fletcher. A History of Architecture on the Comparative Method, 5th ed. 1905 (21st ed. 2019: Sir Banister Fletcher's Global History of Architecture) | book | public domain (1905 ed.) | — | 1905 scan on Internet Archive | plates comparing plans, sections, orders, roofs, ornament per style (Egyptian to Renaissance) | reference | https://archive.org/details/cu31924014452225 |

### farm-buildings — Farm buildings
Assets: barn, farm-silo, greenhouse, tractor-shed, stable.
Method: `generator`. Barns and sheds are footprint + gambrel/gable roof + doors; greenhouse is a frame grid. Hard: timber framing and siding detail.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| HABS/HAER/HALS (Library of Congress) | dataset | public domain (US gov) | measured drawings (TIFF/PDF), photos | unverified (loc.gov 403 from here) | measured drawings of US houses, barns, mills, bridges, lighthouses, water towers, factories, mines | reference | https://www.loc.gov/pictures/collection/hh/ |
| OSM Simple 3D Buildings (+ roof:shape) | spec | wiki CC-BY-SA; tags free to use | OSM tags | page reachable 2026-12-17 | building/building:part, height, levels, roof:shape (flat, skillion, gabled, half-hipped, hipped, pyramidal, gambrel, mansard, dome, onion, round, saltbox), roof:orientation/direction | reference (adopt as our roof/massing parameter names) | https://wiki.openstreetmap.org/wiki/Simple_3D_Buildings |
| Neufert. Architects' Data, 5th ed. Wiley-Blackwell 2019 | book | in copyright | — | 5th ed. 2019 (unverified); 3rd ed. 2000 lending copy on Internet Archive | dimensions for every building type, rooms, stairs, farm, sport, transport | reference | https://archive.org/details/architectsdata0003neuf |
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |

### coastal-buildings — Coastal buildings
Assets: lighthouse, boathouse, beach-hut, lifeguard-tower, fish-market, harbour-office.
Method: `generator`. Lighthouse = tapered tower + lantern generator; huts/boathouses reuse the house generator on stilts. Hard: lantern room detail.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| HABS/HAER/HALS (Library of Congress) | dataset | public domain (US gov) | measured drawings (TIFF/PDF), photos | unverified (loc.gov 403 from here) | measured drawings of US houses, barns, mills, bridges, lighthouses, water towers, factories, mines | reference | https://www.loc.gov/pictures/collection/hh/ |
| OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | OSM to 3D: all S3DB roof shapes (+ sawtooth, side-hipped, spindle), bridges, tunnels, railways, power lines/towers, barriers, street furniture, aeroways, masts | port | https://github.com/tordanik/OSM2World |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |

### fantasy-buildings — Fantasy buildings
Assets: wizard-tower, elven-hall, dwarven-gate, goblin-hut, witch-hut, portal-gate.
Method: `one-off` (+ `generator`). Style presets of the house/tower generators (crooked, leaning, organic); hero pieces one-off. No specs exist; consistency comes from a shared style sheet.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |
| Buildify (Pavel Oliva) | tool | custom: free incl. commercial use, may not sell the graph or derivatives; redistribution not granted | Blender geometry nodes | 1.0 (2022, Blender 3.2) | GN building generator from part libraries on footprints, works with blender-osm | reference (test graph for our GN evaluator; do not ship) | https://paveloliva.gumroad.com/l/buildify |
| Viollet-le-Duc. Dictionnaire raisonné de l'architecture française du XIe au XVIe siècle (1854–68) | book | public domain | — | full text on fr.wikisource | Romanesque/Gothic churches, castles, walls, towers, timber houses, with section drawings | reference | https://fr.wikisource.org/wiki/Dictionnaire_raisonn%C3%A9_de_l%E2%80%99architecture_fran%C3%A7aise_du_XIe_au_XVIe_si%C3%A8cle |

### scifi-buildings — Scifi buildings
Assets: habitat-dome, colony-module, research-outpost, megablock, futuristic-tower.
Method: `generator` (+ `kit`). Domes, modules and towers from primitives + greebling kit. Hard: believable greeble placement.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| NASA Human Integration Design Handbook (NASA/SP-2010-3407) | spec | public domain (US gov) | — | page reachable 2026-12-17 | habitat volumes, hatches, corridors, handholds, crew quarters | reference | https://www.nasa.gov/organizations/ochmo/human-integration-design-handbook/ |
| three.js city generators (CityGenerator, SkyscraperGenerator, Sidewalk/Streetlight/Trafficlight/Trashcan/Bench/Hydrant/StreetTree) | library | MIT | JS (three.js, WebGPU/TSL materials) | three r187 (0.187.0, 2026-10-30); in examples/jsm/generators since r186 | grid city layout, tower massing split into base/shaft/crown, floors and bays snapped to a masonry module; parametric street props | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |

### ruins — Ruins
Assets: ruin-wall, broken-column, ruined-house, overgrown-temple, abandoned-building.
Method: `simulation` (+ `generator`). Run a building generator, then boolean damage (Manifold), fracture, rubble scatter and overgrowth from the vegetation tree. Hard: plausible collapse.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| three.js ConvexObjectBreaker | library | MIT | JS (three.js) | three r187 (0.187.0, 2026-10-30) | cuts convex meshes into fragments (ruins, rubble, broken columns) | port | https://github.com/mrdoob/three.js/blob/dev/examples/jsm/misc/ConvexObjectBreaker.js |
| Peytavie, Galin, Grosjean, Mérillou. Procedural Generation of Rock Piles using Aperiodic Tiling. CGF 28(7), PG 2009 | paper | paper (c) Wiley | algorithm | 2009 | packed stone volumes: drystone walls, rubble, scree | reference | https://doi.org/10.1111/j.1467-8659.2009.01557.x |
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |
| Viollet-le-Duc. Dictionnaire raisonné de l'architecture française du XIe au XVIe siècle (1854–68) | book | public domain | — | full text on fr.wikisource | Romanesque/Gothic churches, castles, walls, towers, timber houses, with section drawings | reference | https://fr.wikisource.org/wiki/Dictionnaire_raisonn%C3%A9_de_l%E2%80%99architecture_fran%C3%A7aise_du_XIe_au_XVIe_si%C3%A8cle |

### landmarks — Landmarks
Assets: clock-tower, tv-tower, observatory.
Method: `one-off` (+ `generator`). Few, iconic; parametric towers (clock, TV, observatory dome) with one-off detailing.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| HABS/HAER/HALS (Library of Congress) | dataset | public domain (US gov) | measured drawings (TIFF/PDF), photos | unverified (loc.gov 403 from here) | measured drawings of US houses, barns, mills, bridges, lighthouses, water towers, factories, mines | reference | https://www.loc.gov/pictures/collection/hh/ |
| OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | OSM to 3D: all S3DB roof shapes (+ sawtooth, side-hipped, spindle), bridges, tunnels, railways, power lines/towers, barriers, street furniture, aeroways, masts | port | https://github.com/tordanik/OSM2World |
| Ching. A Visual Dictionary of Architecture, 2nd ed. Wiley 2011 | book | in copyright | — | 2nd ed. 2011/2012 | named parts of every building element: the vocabulary for kit pieces and parameters | reference | https://www.wiley-vch.de/en/areas-interest/engineering/a-visual-dictionary-of-architecture-978-0-470-64885-8 |

## Building kits

### walls — Walls
Assets: wall-panel, glass-curtain-wall.
Method: `kit` (+ `generator`). Grid-snapped wall modules with openings cut by grammar; curtain wall as mullion grid generator. Hard: corner and trim pieces.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Wonka, Wimmer, Sillion, Ribarsky. Instant Architecture. ACM TOG 22(3), SIGGRAPH 2003 | paper | paper (c) ACM | algorithm | 2003; no open code | split grammars + control grammar for facades, attribute matching for style consistency | port | https://doi.org/10.1145/882262.882324 |
| building_tools (Blender add-on) | library | MIT | Python (Blender bmesh) | v1.0.13; last commit 2025-05-16 | floorplan, floors, windows, doors, balconies, stairs, roofs, multigroups on a bmesh: maps onto our BMesh port | port | https://github.com/ranjian0/building_tools |
| three.js city generators (CityGenerator, SkyscraperGenerator, Sidewalk/Streetlight/Trafficlight/Trashcan/Bench/Hydrant/StreetTree) | library | MIT | JS (three.js, WebGPU/TSL materials) | three r187 (0.187.0, 2026-10-30); in examples/jsm/generators since r186 | grid city layout, tower massing split into base/shaft/crown, floors and bays snapped to a masonry module; parametric street props | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |
| Neufert. Architects' Data, 5th ed. Wiley-Blackwell 2019 | book | in copyright | — | 5th ed. 2019 (unverified); 3rd ed. 2000 lending copy on Internet Archive | dimensions for every building type, rooms, stairs, farm, sport, transport | reference | https://archive.org/details/architectsdata0003neuf |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |

### floors — Floors
Assets: floor-tile, ceiling-panel.
Method: `kit`. Flat tiles on the kit grid; polygon floors via triangulation. Trivial geometry, value is in materials.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| earcut | library | ISC | JS | 3.2.5, 2026-12-15 | fast polygon triangulation with holes (floors, roofs, plazas) | wrap | https://github.com/mapbox/earcut |
| Neufert. Architects' Data, 5th ed. Wiley-Blackwell 2019 | book | in copyright | — | 5th ed. 2019 (unverified); 3rd ed. 2000 lending copy on Internet Archive | dimensions for every building type, rooms, stairs, farm, sport, transport | reference | https://archive.org/details/architectsdata0003neuf |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### roofs — Roofs
Assets: roof, dome, spire, tiered-roof.
Method: `generator`. Straight-skeleton roofs from any footprint + S3DB shape set; domes, spires, East Asian curved roofs as profile sweeps. Hard: robust skeletons on messy polygons, tiered curved eaves.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| OSM Simple 3D Buildings (+ roof:shape) | spec | wiki CC-BY-SA; tags free to use | OSM tags | page reachable 2026-12-17 | building/building:part, height, levels, roof:shape (flat, skillion, gabled, half-hipped, hipped, pyramidal, gambrel, mansard, dome, onion, round, saltbox), roof:orientation/direction | reference (adopt as our roof/massing parameter names) | https://wiki.openstreetmap.org/wiki/Simple_3D_Buildings |
| Streets GL | library | MIT | TypeScript (WebGL2) | v1.0.0; last commit 2025-08-21 | browser OSM renderer with one builder per S3DB roof shape (gabled, hipped, gambrel, mansard, onion, dome, round, saltbox, skillion, pyramidal) | port | https://github.com/StrandedKitty/streets-gl |
| OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | OSM to 3D: all S3DB roof shapes (+ sawtooth, side-hipped, spindle), bridges, tunnels, railways, power lines/towers, barriers, street furniture, aeroways, masts | port | https://github.com/tordanik/OSM2World |
| campskeleton (Tom Kelly) | library | Apache-2.0 | Java | tag 0.0.1; last commit 2023-10-03 | weighted straight skeleton = procedural extrusions (gables, mansards, overhangs per edge) | port | https://github.com/twak/campskeleton |
| Kelly, Wonka. Interactive Architectural Modeling with Procedural Extrusions. ACM TOG 30(2), 2011 | paper | paper (c) ACM | algorithm | 2011; code: campskeleton (Apache-2.0) | per-edge profiles on a weighted straight skeleton: roofs, mansards, dormers | port | https://doi.org/10.1145/1944846.1944854 |
| straight-skeleton (npm) | library | MIT wrapper; bundles CGAL Straight_skeleton_2 (GPL-3.0+) as Wasm: GPL if bundled | TypeScript + Wasm | 3.0.0, 2026-03-24 | straight skeleton of polygons with holes (hipped roofs, setbacks); v1 branch is pure TS | wrap (offline scripts only; do not bundle at runtime) | https://github.com/StrandedKitty/straight-skeleton |
| @matthewjacobson/str8 | library | MIT wrapper; CGAL 6.1 Straight_skeleton_2 inside (GPL-3.0+) | JS + Wasm (browser, Node) | 0.5.0, 2026-06-22 | interior/exterior straight skeleton with per-vertex height (roof height) | wrap (offline only; GPL core) | https://github.com/matthewjacobson/str8 |
| Teoh. Generalized Descriptions for the Procedural Modeling of Ancient East Asian Buildings. CAe 2009 (Eurographics) | paper | paper (c) Eurographics | algorithm | 2009; no open code | generalised parameter description of East Asian buildings (halls, pagodas, curved roofs); abstract read only | port | https://diglib.eg.org/items/7eaa54ec-b2b4-49b7-b117-3f662e977914 |

### openings — Openings
Assets: window, door, gate.
Method: `generator`. Frame + sash/leaf + trim profile generators with era presets; gothic/islamic panels from pattern math. Hard: tracery and screens.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| building_tools (Blender add-on) | library | MIT | Python (Blender bmesh) | v1.0.13; last commit 2025-05-16 | floorplan, floors, windows, doors, balconies, stairs, roofs, multigroups on a bmesh: maps onto our BMesh port | port | https://github.com/ranjian0/building_tools |
| Ware. The American Vignola (1904) | book | public domain | — | 1904 scan on Internet Archive | five classical orders as module ratios: columns, entablatures, arches, doors, windows, balustrades | port | https://archive.org/details/cu31924016228565 |
| Havemann, Fellner. Generative Parametric Design of Gothic Window Tracery. Shape Modeling International (SMI) 2004 | paper | paper | algorithm | 2004; no open code | Gothic tracery from circle/arc constructions with offsets | port | https://doi.org/10.1109/SMI.2004.1314525 |
| Kaplan, Salesin. Islamic Star Patterns in Absolute Geometry. ACM TOG 23(2), 2004 | paper | paper (c) ACM | algorithm | 2004 | star patterns from tilings (girih, jali screens, tile panels) | port | https://doi.org/10.1145/990002.990003 |
| ICC International Residential Code / International Building Code 2024 | spec | in copyright; free read-only online | — | 2024 editions; site 403 from here (unverified) | stairs (IRC riser ≤ 7¾ in, tread ≥ 10 in), guards 36/42 in, egress windows, door sizes, occupancy | reference | https://codes.iccsafe.org/content/IRC2024P1 |
| 2010 ADA Standards for Accessible Design | spec | public domain (US gov) | — | 2010; page reachable | ramps 1:12, door clear width 32 in, handrails 34–38 in, reach ranges, counters, toilets | reference | https://www.ada.gov/law-and-regs/design-standards/2010-stds/ |
| Neufert. Architects' Data, 5th ed. Wiley-Blackwell 2019 | book | in copyright | — | 5th ed. 2019 (unverified); 3rd ed. 2000 lending copy on Internet Archive | dimensions for every building type, rooms, stairs, farm, sport, transport | reference | https://archive.org/details/architectsdata0003neuf |

### stairs-ramps — Stairs ramps
Assets: stairs, ladder, ramp, escalator.
Method: `generator`. Code-driven: rise/run from total height (Blondel 2R+G), ramps at 1:12, ladders and escalators from profiles. Hard: landings, spiral stairs.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| ICC International Residential Code / International Building Code 2024 | spec | in copyright; free read-only online | — | 2024 editions; site 403 from here (unverified) | stairs (IRC riser ≤ 7¾ in, tread ≥ 10 in), guards 36/42 in, egress windows, door sizes, occupancy | reference | https://codes.iccsafe.org/content/IRC2024P1 |
| 2010 ADA Standards for Accessible Design | spec | public domain (US gov) | — | 2010; page reachable | ramps 1:12, door clear width 32 in, handrails 34–38 in, reach ranges, counters, toilets | reference | https://www.ada.gov/law-and-regs/design-standards/2010-stds/ |
| Neufert. Architects' Data, 5th ed. Wiley-Blackwell 2019 | book | in copyright | — | 5th ed. 2019 (unverified); 3rd ed. 2000 lending copy on Internet Archive | dimensions for every building type, rooms, stairs, farm, sport, transport | reference | https://archive.org/details/architectsdata0003neuf |
| building_tools (Blender add-on) | library | MIT | Python (Blender bmesh) | v1.0.13; last commit 2025-05-16 | floorplan, floors, windows, doors, balconies, stairs, roofs, multigroups on a bmesh: maps onto our BMesh port | port | https://github.com/ranjian0/building_tools |

### facade-details — Facade details
Assets: balcony, awning, fire-escape, chimney, gutter, ac-unit, satellite-dish, antenna, shutter, cornice, column, railing, porch, water-tank-roof.
Method: `kit` (+ `generator`). Small parametric attachments placed by the facade grammar (balconies, cornices from order ratios, AC units, dishes). Hard: placement rules, not geometry.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Müller, Wonka, Haegler, Ulmer, Van Gool. Procedural Modeling of Buildings. ACM TOG 25(3), SIGGRAPH 2006 | paper | paper (c) ACM | algorithm | 2006; no open code (CityEngine is commercial; cgajs partial) | CGA shape grammar: mass models, component split, occlusion queries, snapping | port | https://doi.org/10.1145/1141911.1141931 |
| Ware. The American Vignola (1904) | book | public domain | — | 1904 scan on Internet Archive | five classical orders as module ratios: columns, entablatures, arches, doors, windows, balustrades | port | https://archive.org/details/cu31924016228565 |
| Ching. A Visual Dictionary of Architecture, 2nd ed. Wiley 2011 | book | in copyright | — | 2nd ed. 2011/2012 | named parts of every building element: the vocabulary for kit pieces and parameters | reference | https://www.wiley-vch.de/en/areas-interest/engineering/a-visual-dictionary-of-architecture-978-0-470-64885-8 |
| Jones. The Grammar of Ornament (1856) | book | public domain | — | 1856 scan on Internet Archive | ornament plates per culture: Egyptian, Greek, Roman, Byzantine, Arabian, Moorish, Persian, Indian, Chinese, Celtic, Gothic, Renaissance | reference | https://archive.org/details/gri_33125008700086 |
| building_tools (Blender add-on) | library | MIT | Python (Blender bmesh) | v1.0.13; last commit 2025-05-16 | floorplan, floors, windows, doors, balconies, stairs, roofs, multigroups on a bmesh: maps onto our BMesh port | port | https://github.com/ranjian0/building_tools |
| ICC International Residential Code / International Building Code 2024 | spec | in copyright; free read-only online | — | 2024 editions; site 403 from here (unverified) | stairs (IRC riser ≤ 7¾ in, tread ≥ 10 in), guards 36/42 in, egress windows, door sizes, occupancy | reference | https://codes.iccsafe.org/content/IRC2024P1 |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### foundations — Foundations
Assets: plinth, stilts.
Method: `generator`. Plinth = offset extrusion of footprint; stilts = pile grid. Trivial.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Neufert. Architects' Data, 5th ed. Wiley-Blackwell 2019 | book | in copyright | — | 5th ed. 2019 (unverified); 3rd ed. 2000 lending copy on Internet Archive | dimensions for every building type, rooms, stairs, farm, sport, transport | reference | https://archive.org/details/architectsdata0003neuf |
| Ching. A Visual Dictionary of Architecture, 2nd ed. Wiley 2011 | book | in copyright | — | 2nd ed. 2011/2012 | named parts of every building element: the vocabulary for kit pieces and parameters | reference | https://www.wiley-vch.de/en/areas-interest/engineering/a-visual-dictionary-of-architecture-978-0-470-64885-8 |

## Structures

### fences — Fences
Assets: picket-fence, rail-fence, chain-link, iron-fence, drystone-wall, garden-wall, hedge, palisade, bamboo-fence, fence-gate, retaining-wall.
Method: `generator` (+ `kit`). Path-following generator (post spacing, rails, panels) with OSM fence_type presets; drystone via stone packing. Hard: terrain following, gates and corners.
- Override **hedge**: `generator`. Path sweep volume filled by the vegetation foliage generator. Refs: osm-tagging.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| OSM tag vocabularies: fence_type, barrier, power tower design, OpenRailwayMap | spec | wiki CC-BY-SA; tags free to use | OSM tags | pages reachable 2026-12-17 | variant lists for fences/walls, pylon designs (donau, barrel, delta...), rail infrastructure, signals | reference | https://wiki.openstreetmap.org/wiki/Key:fence_type |
| OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | OSM to 3D: all S3DB roof shapes (+ sawtooth, side-hipped, spindle), bridges, tunnels, railways, power lines/towers, barriers, street furniture, aeroways, masts | port | https://github.com/tordanik/OSM2World |
| Peytavie, Galin, Grosjean, Mérillou. Procedural Generation of Rock Piles using Aperiodic Tiling. CGF 28(7), PG 2009 | paper | paper (c) Wiley | algorithm | 2009 | packed stone volumes: drystone walls, rubble, scree | reference | https://doi.org/10.1111/j.1467-8659.2009.01557.x |
| ICC International Residential Code / International Building Code 2024 | spec | in copyright; free read-only online | — | 2024 editions; site 403 from here (unverified) | stairs (IRC riser ≤ 7¾ in, tread ≥ 10 in), guards 36/42 in, egress windows, door sizes, occupancy | reference | https://codes.iccsafe.org/content/IRC2024P1 |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### garden — Garden
Assets: gazebo, pergola, garden-arch, garden-shed, birdbath, raised-bed, planter-box, sundial, well, garden-gnome, bbq-grill, swing-hammock, clothesline.
Method: `generator` (+ `one-off`). Small parametric props (pergola grids, arches, beds, wells); gnome and BBQ one-off. Few dedicated refs exist.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Neufert. Architects' Data, 5th ed. Wiley-Blackwell 2019 | book | in copyright | — | 5th ed. 2019 (unverified); 3rd ed. 2000 lending copy on Internet Archive | dimensions for every building type, rooms, stairs, farm, sport, transport | reference | https://archive.org/details/architectsdata0003neuf |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |
| Poly Haven models | asset-pack | CC0-1.0 | glTF/blend | licence page reachable 2026-12-17 | scanned/modelled street and garden props (benches, bins, hydrants, lamps, barriers) | source | https://polyhaven.com/models |

### cemetery — Cemetery
Assets: gravestone, tomb, cemetery-gate.
Method: `generator` (+ `layout`). Gravestone profile generator (era presets) + row layout. Few refs; style from pattern books.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| Jones. The Grammar of Ornament (1856) | book | public domain | — | 1856 scan on Internet Archive | ornament plates per culture: Egyptian, Greek, Roman, Byzantine, Arabian, Moorish, Persian, Indian, Chinese, Celtic, Gothic, Renaissance | reference | https://archive.org/details/gri_33125008700086 |
| HABS/HAER/HALS (Library of Congress) | dataset | public domain (US gov) | measured drawings (TIFF/PDF), photos | unverified (loc.gov 403 from here) | measured drawings of US houses, barns, mills, bridges, lighthouses, water towers, factories, mines | reference | https://www.loc.gov/pictures/collection/hh/ |

### shelters — Shelters
Assets: pavilion, carport, lean-to.
Method: `generator`. Post-and-roof frames from a footprint; reuse roof generator. Trivial.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Neufert. Architects' Data, 5th ed. Wiley-Blackwell 2019 | book | in copyright | — | 5th ed. 2019 (unverified); 3rd ed. 2000 lending copy on Internet Archive | dimensions for every building type, rooms, stairs, farm, sport, transport | reference | https://archive.org/details/architectsdata0003neuf |
| Ching. A Visual Dictionary of Architecture, 2nd ed. Wiley 2011 | book | in copyright | — | 2nd ed. 2011/2012 | named parts of every building element: the vocabulary for kit pieces and parameters | reference | https://www.wiley-vch.de/en/areas-interest/engineering/a-visual-dictionary-of-architecture-978-0-470-64885-8 |
| OSM Simple 3D Buildings (+ roof:shape) | spec | wiki CC-BY-SA; tags free to use | OSM tags | page reachable 2026-12-17 | building/building:part, height, levels, roof:shape (flat, skillion, gabled, half-hipped, hipped, pyramidal, gambrel, mansard, dome, onion, round, saltbox), roof:orientation/direction | reference (adopt as our roof/massing parameter names) | https://wiki.openstreetmap.org/wiki/Simple_3D_Buildings |

### towers — Towers
Assets: watchtower, water-tower.
Method: `generator`. Tank on legs / timber tower: parametric frame + bracing.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| HABS/HAER/HALS (Library of Congress) | dataset | public domain (US gov) | measured drawings (TIFF/PDF), photos | unverified (loc.gov 403 from here) | measured drawings of US houses, barns, mills, bridges, lighthouses, water towers, factories, mines | reference | https://www.loc.gov/pictures/collection/hh/ |
| OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | OSM to 3D: all S3DB roof shapes (+ sawtooth, side-hipped, spindle), bridges, tunnels, railways, power lines/towers, barriers, street furniture, aeroways, masts | port | https://github.com/tordanik/OSM2World |
| Viollet-le-Duc. Dictionnaire raisonné de l'architecture française du XIe au XVIe siècle (1854–68) | book | public domain | — | full text on fr.wikisource | Romanesque/Gothic churches, castles, walls, towers, timber houses, with section drawings | reference | https://fr.wikisource.org/wiki/Dictionnaire_raisonn%C3%A9_de_l%E2%80%99architecture_fran%C3%A7aise_du_XIe_au_XVIe_si%C3%A8cle |

### monuments — Monuments
Assets: triumphal-arch, obelisk, statue, fountain.
Method: `one-off` (+ `source`, `generator`). Obelisk and arches are parametric (order ratios); statues are scans; fountains one-off.
- Override **statue**: `source`. Take CC0 scans; sculpting is not worth automating. Refs: smithsonian-3d.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Smithsonian Open Access 3D | dataset | CC0-1.0 (items marked CC0) | glTF/OBJ | unverified (site 403 from here) | scanned statues, monuments, architectural fragments | source | https://3d.si.edu/ |
| Ware. The American Vignola (1904) | book | public domain | — | 1904 scan on Internet Archive | five classical orders as module ratios: columns, entablatures, arches, doors, windows, balustrades | port | https://archive.org/details/cu31924016228565 |
| Vitruvius. The Ten Books on Architecture (Morgan trans. 1914) | book | public domain | — | Project Gutenberg #20239 | Roman temples, orders, theatres, basilicas, town planning, machines | reference | https://www.gutenberg.org/ebooks/20239 |
| Fletcher & Fletcher. A History of Architecture on the Comparative Method, 5th ed. 1905 (21st ed. 2019: Sir Banister Fletcher's Global History of Architecture) | book | public domain (1905 ed.) | — | 1905 scan on Internet Archive | plates comparing plans, sections, orders, roofs, ornament per style (Egyptian to Renaissance) | reference | https://archive.org/details/cu31924014452225 |
| Poly Haven models | asset-pack | CC0-1.0 | glTF/blend | licence page reachable 2026-12-17 | scanned/modelled street and garden props (benches, bins, hydrants, lamps, barriers) | source | https://polyhaven.com/models |

### construction — Construction
Assets: construction-site.
Method: `layout`. Composite of scaffolding, fences, crane, materials around a partial building.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| 29 CFR 1926 Subpart L Scaffolds (OSHA) | spec | public domain (US gov) | — | eCFR current, reachable | scaffold platforms, guardrails, planking, tube-and-coupler and frame scaffolds | reference | https://www.ecfr.gov/current/title-29/subtitle-B/chapter-XVII/part-1926/subpart-L |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

## Infrastructure

### roads — Roads
Assets: road-segment, intersection, highway-ramp, overpass, sidewalk, crosswalk, parking-lot, tunnel-portal, toll-booth.
Method: `generator` (+ `kit`, `layout`). Cross-section profile swept along OpenDRIVE-style reference lines (line/arc/clothoid), junction meshes from lane connections; kit tiles for grid games. Hard: junction surfaces, markings, terrain fit.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| libOpenDRIVE | library | Apache-2.0 | C++ (Wasm viewer odrviewer.io) | 0.5.0; last commit 2025-12-31 | parses OpenDRIVE, meshes lanes, road marks, junctions, road objects | wrap | https://github.com/pageldev/libOpenDRIVE |
| ASAM OpenDRIVE | spec | ASAM licence (free download; version not checked) | XML schema | page reachable 2026-12-17; version unverified | road reference lines (line, arc, clothoid, poly3), lanes, elevation, superelevation, junctions | reference | https://www.asam.net/standards/detail/opendrive/ |
| Galin, Peytavie, Maréchal, Guérin. Procedural Generation of Roads. CGF 29(2), Eurographics 2010 | paper | paper (c) Wiley | algorithm | 2010; no open code | terrain-aware road paths (anisotropic shortest path) with bridges and tunnels | port | https://doi.org/10.1111/j.1467-8659.2009.01612.x |
| FHWA MUTCD 11th edition (2023) | spec | public domain (US gov) | — | unverified (site unreachable from here) | sign shapes, sizes, colours, pavement markings, signals, work-zone devices (cones, barricades) | reference | https://mutcd.fhwa.dot.gov/ |
| NACTO Urban Street Design Guide | book | in copyright; free to read online | — | unverified (403 from here) | lane widths, intersections, crosswalks, curb extensions, street furniture zones | reference | https://nacto.org/publication/urban-street-design-guide/ |
| OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | OSM to 3D: all S3DB roof shapes (+ sawtooth, side-hipped, spindle), bridges, tunnels, railways, power lines/towers, barriers, street furniture, aeroways, masts | port | https://github.com/tordanik/OSM2World |
| CARLA simulator assets | asset-pack | code MIT; assets CC-BY (attribution) | Unreal Engine | last commit 2026-12-16 | towns with roads, signs, traffic lights, street props | source (CC-BY, credit) | https://github.com/carla-simulator/carla |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### rail — Rail
Assets: rail-track, level-crossing, platform, catenary, rail-signal, tram-stop, metro-entrance, monorail-track, engine-shed.
Method: `generator` (+ `kit`). Rail profile + sleepers swept along clothoid-eased curves with cant; catenary and signals placed along path. Hard: switches and crossings.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| 49 CFR Part 213 Track Safety Standards (FRA) | spec | public domain (US gov) | — | eCFR current, reachable | gauge, alignment, curvature/superelevation limits, crossties, rail joints | reference | https://www.ecfr.gov/current/title-49/subtitle-B/chapter-II/part-213 |
| OSM tag vocabularies: fence_type, barrier, power tower design, OpenRailwayMap | spec | wiki CC-BY-SA; tags free to use | OSM tags | pages reachable 2026-12-17 | variant lists for fences/walls, pylon designs (donau, barrel, delta...), rail infrastructure, signals | reference | https://wiki.openstreetmap.org/wiki/Key:fence_type |
| OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | OSM to 3D: all S3DB roof shapes (+ sawtooth, side-hipped, spindle), bridges, tunnels, railways, power lines/towers, barriers, street furniture, aeroways, masts | port | https://github.com/tordanik/OSM2World |
| Wang, Jüttler, Zheng, Liu. Computation of Rotation Minimizing Frames. ACM TOG 27(1), 2008 | paper | paper (c) ACM | algorithm | 2008 (double reflection method) | twist-free frames for sweeping rails, coaster track, roads, pipes, cables | port | https://doi.org/10.1145/1330511.1330513 |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |

### bridges — Bridges
Assets: beam-bridge, arch-bridge, girder-bridge, suspension-bridge, cable-stayed-bridge, truss-bridge, plank-bridge, drawbridge, footbridge, covered-bridge, viaduct.
Method: `generator`. One generator per structural type (beam, arch, truss, suspension, cable-stayed) spanning two anchors; catenary/parabola cables. Hard: member sizing that looks right.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| FHWA Bridge Inspector's Reference Manual | spec | public domain (US gov) | — | unverified (site unreachable from here) | bridge types and named members: beam, girder, truss, arch, suspension, cable-stayed, bearings, piers | reference | https://www.fhwa.dot.gov/bridge/inspection/ |
| HABS/HAER/HALS (Library of Congress) | dataset | public domain (US gov) | measured drawings (TIFF/PDF), photos | unverified (loc.gov 403 from here) | measured drawings of US houses, barns, mills, bridges, lighthouses, water towers, factories, mines | reference | https://www.loc.gov/pictures/collection/hh/ |
| OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | OSM to 3D: all S3DB roof shapes (+ sawtooth, side-hipped, spindle), bridges, tunnels, railways, power lines/towers, barriers, street furniture, aeroways, masts | port | https://github.com/tordanik/OSM2World |
| Galin, Peytavie, Maréchal, Guérin. Procedural Generation of Roads. CGF 29(2), Eurographics 2010 | paper | paper (c) Wiley | algorithm | 2010; no open code | terrain-aware road paths (anisotropic shortest path) with bridges and tunnels | port | https://doi.org/10.1111/j.1467-8659.2009.01612.x |

### utilities — Utilities
Assets: power-pole, pylon, substation, wind-turbine, solar-array, pipeline, cell-tower, sewage-plant, dam, canal-lock.
Method: `generator`. Lattice pylons from OSM design types, poles from RUS assemblies, wind turbines from reference data, dams/locks from section profiles. Hard: lattice bracing patterns.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| IEA 15 MW reference wind turbine | dataset | Apache-2.0 | YAML/CSV (windIO) | v1.1.18; last commit 2026-10-21 | blade airfoils, chord/twist, tower and nacelle dimensions | port | https://github.com/IEAWindTask37/IEA-15-240-RWT |
| OSM tag vocabularies: fence_type, barrier, power tower design, OpenRailwayMap | spec | wiki CC-BY-SA; tags free to use | OSM tags | pages reachable 2026-12-17 | variant lists for fences/walls, pylon designs (donau, barrel, delta...), rail infrastructure, signals | reference | https://wiki.openstreetmap.org/wiki/Key:fence_type |
| OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | OSM to 3D: all S3DB roof shapes (+ sawtooth, side-hipped, spindle), bridges, tunnels, railways, power lines/towers, barriers, street furniture, aeroways, masts | port | https://github.com/tordanik/OSM2World |
| USDA RUS Bulletin 1728F-804: distribution line construction drawings | spec | public domain (US gov) | — | unverified (403 from here) | wood pole assemblies: crossarms, insulators, transformers, guys | reference | https://www.rd.usda.gov/files/UEP_Bulletin_1728F-804.pdf |
| USBR Design of Small Dams, 3rd ed. (1987) | book | public domain (US gov) | — | unverified (site unreachable) | earth/rock/concrete dam sections, spillways, outlet works | reference | https://www.usbr.gov/tsc/techreferences/mands/mands-pdfs/SmallDams.pdf |
| USACE EM 1110-2-2602 Planning and Design of Navigation Locks (1995) | spec | public domain (US gov) | — | unverified (403 from here) | lock chamber, miter gates, walls, culverts | reference | https://www.publications.usace.army.mil/Portals/76/Publications/EngineerManuals/EM_1110-2-2602.pdf |

### ports — Ports
Assets: jetty, pier, quay-wall, container-crane, container-stack, bollard-mooring, buoy, breakwater, dry-dock, pontoon.
Method: `generator` (+ `kit`). Quay/breakwater sections swept along shore; containers exact ISO boxes; cranes parametric. Hard: crane truss detail.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| USACE Coastal Engineering Manual, Part VI Coastal Structure Design | spec | public domain (US gov) | — | 1997 DTIC scan on Internet Archive | breakwaters, jetties, seawalls, quay sections, armour units | reference | https://archive.org/details/DTIC_ADA327738 |
| ISO 668 Series 1 freight containers: classification and dimensions | spec | paywalled (dimensions widely published) | — | ISO 668:2020; unverified (403) | 20/40/45 ft container sizes, corner castings | reference | https://www.iso.org/standard/76912.html |
| HABS/HAER/HALS (Library of Congress) | dataset | public domain (US gov) | measured drawings (TIFF/PDF), photos | unverified (loc.gov 403 from here) | measured drawings of US houses, barns, mills, bridges, lighthouses, water towers, factories, mines | reference | https://www.loc.gov/pictures/collection/hh/ |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### airports — Airports
Assets: runway, control-tower, terminal, jet-bridge, windsock, radar-dish, helipad, hangar.
Method: `generator` (+ `layout`). Runways/markings from FAA dimensions; terminal and hangar from building generators. Hard: marking layout rules.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| FAA AC 150/5300-13B Airport Design | spec | public domain (US gov) | — | current AC page reachable | runway/taxiway widths, safety areas, aprons, heliport refs, windsock and marking refs | reference | https://www.faa.gov/airports/resources/advisory_circulars/index.cfm/go/document.current/documentNumber/150_5300-13 |
| OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | OSM to 3D: all S3DB roof shapes (+ sawtooth, side-hipped, spindle), bridges, tunnels, railways, power lines/towers, barriers, street furniture, aeroways, masts | port | https://github.com/tordanik/OSM2World |

### signage — Signage
Assets: road-sign, traffic-signal, sign-gantry, signpost, billboard, milestone.
Method: `generator`. Sign blank shapes + post/gantry + text/glyph faces from fonts. Hard: correct sign faces per country (SVG source).

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| FHWA MUTCD 11th edition (2023) | spec | public domain (US gov) | — | unverified (site unreachable from here) | sign shapes, sizes, colours, pavement markings, signals, work-zone devices (cones, barricades) | reference | https://mutcd.fhwa.dot.gov/ |
| UK Traffic Signs Manual | spec | OGL v3 (Crown copyright) | — | page reachable 2026-12-17 | UK/European sign families, sizes, mounting, road markings | reference | https://www.gov.uk/government/publications/traffic-signs-manual |
| opentype.js | library | MIT | JS | 2.0.2, 2026-12-12 | font glyph outlines to paths: extruded letters, neon tubes, engraved signs | wrap | https://github.com/opentypejs/opentype.js |
| troika-three-text | library | MIT | JS (three.js) | 0.54.0, 2026-11-25 | SDF text for runtime sign faces | wrap | https://github.com/protectwise/troika |
| three.js city generators (CityGenerator, SkyscraperGenerator, Sidewalk/Streetlight/Trafficlight/Trashcan/Bench/Hydrant/StreetTree) | library | MIT | JS (three.js, WebGPU/TSL materials) | three r187 (0.187.0, 2026-10-30); in examples/jsm/generators since r186 | grid city layout, tower massing split into base/shaft/crown, floors and bays snapped to a masonry module; parametric street props | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |
| OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | OSM to 3D: all S3DB roof shapes (+ sawtooth, side-hipped, spindle), bridges, tunnels, railways, power lines/towers, barriers, street furniture, aeroways, masts | port | https://github.com/tordanik/OSM2World |

## Street

### street-lighting — Street lighting
Assets: streetlight, lantern, neon-sign, string-lights, floodlight.
Method: `generator`. Pole + arm + luminaire profiles; neon from font outlines swept as tubes.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| three.js city generators (CityGenerator, SkyscraperGenerator, Sidewalk/Streetlight/Trafficlight/Trashcan/Bench/Hydrant/StreetTree) | library | MIT | JS (three.js, WebGPU/TSL materials) | three r187 (0.187.0, 2026-10-30); in examples/jsm/generators since r186 | grid city layout, tower massing split into base/shaft/crown, floors and bays snapped to a masonry module; parametric street props | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |
| opentype.js | library | MIT | JS | 2.0.2, 2026-12-12 | font glyph outlines to paths: extruded letters, neon tubes, engraved signs | wrap | https://github.com/opentypejs/opentype.js |
| OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | OSM to 3D: all S3DB roof shapes (+ sawtooth, side-hipped, spindle), bridges, tunnels, railways, power lines/towers, barriers, street furniture, aeroways, masts | port | https://github.com/tordanik/OSM2World |
| Poly Haven models | asset-pack | CC0-1.0 | glTF/blend | licence page reachable 2026-12-17 | scanned/modelled street and garden props (benches, bins, hydrants, lamps, barriers) | source | https://polyhaven.com/models |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### seating — Seating
Assets: park-bench, picnic-table, cafe-table-set.
Method: `generator`. Slat/frame generators; dimensions from accessibility rules.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| three.js city generators (CityGenerator, SkyscraperGenerator, Sidewalk/Streetlight/Trafficlight/Trashcan/Bench/Hydrant/StreetTree) | library | MIT | JS (three.js, WebGPU/TSL materials) | three r187 (0.187.0, 2026-10-30); in examples/jsm/generators since r186 | grid city layout, tower massing split into base/shaft/crown, floors and bays snapped to a masonry module; parametric street props | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |
| 2010 ADA Standards for Accessible Design | spec | public domain (US gov) | — | 2010; page reachable | ramps 1:12, door clear width 32 in, handrails 34–38 in, reach ranges, counters, toilets | reference | https://www.ada.gov/law-and-regs/design-standards/2010-stds/ |
| Poly Haven models | asset-pack | CC0-1.0 | glTF/blend | licence page reachable 2026-12-17 | scanned/modelled street and garden props (benches, bins, hydrants, lamps, barriers) | source | https://polyhaven.com/models |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### waste — Waste
Assets: litter-bin, dumpster, wheelie-bin, trash-bags.
Method: `generator` (+ `source`). Bins are lathe/box solids; trash bags better as soft-body or source.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| three.js city generators (CityGenerator, SkyscraperGenerator, Sidewalk/Streetlight/Trafficlight/Trashcan/Bench/Hydrant/StreetTree) | library | MIT | JS (three.js, WebGPU/TSL materials) | three r187 (0.187.0, 2026-10-30); in examples/jsm/generators since r186 | grid city layout, tower massing split into base/shaft/crown, floors and bays snapped to a masonry module; parametric street props | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |
| Poly Haven models | asset-pack | CC0-1.0 | glTF/blend | licence page reachable 2026-12-17 | scanned/modelled street and garden props (benches, bins, hydrants, lamps, barriers) | source | https://polyhaven.com/models |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### street-utilities — Street utilities
Assets: fire-hydrant, manhole, storm-drain, utility-box, parking-meter, phone-booth, mailbox, newspaper-box, vending-machine, atm, ev-charger, bike-rack, drinking-fountain, public-toilet, fuel-pump.
Method: `generator` (+ `one-off`). Hydrants, meters, boxes are lathe + box assemblies; vending/ATM one-off with screen decals.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| three.js city generators (CityGenerator, SkyscraperGenerator, Sidewalk/Streetlight/Trafficlight/Trashcan/Bench/Hydrant/StreetTree) | library | MIT | JS (three.js, WebGPU/TSL materials) | three r187 (0.187.0, 2026-10-30); in examples/jsm/generators since r186 | grid city layout, tower massing split into base/shaft/crown, floors and bays snapped to a masonry module; parametric street props | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |
| OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | OSM to 3D: all S3DB roof shapes (+ sawtooth, side-hipped, spindle), bridges, tunnels, railways, power lines/towers, barriers, street furniture, aeroways, masts | port | https://github.com/tordanik/OSM2World |
| 2010 ADA Standards for Accessible Design | spec | public domain (US gov) | — | 2010; page reachable | ramps 1:12, door clear width 32 in, handrails 34–38 in, reach ranges, counters, toilets | reference | https://www.ada.gov/law-and-regs/design-standards/2010-stds/ |
| Poly Haven models | asset-pack | CC0-1.0 | glTF/blend | licence page reachable 2026-12-17 | scanned/modelled street and garden props (benches, bins, hydrants, lamps, barriers) | source | https://polyhaven.com/models |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### traffic-control — Traffic control
Assets: traffic-cone, road-barrier, bollard, guard-rail, speed-bump.
Method: `generator`. Cones, barriers, guard rails from MUTCD dimensions; guard rail swept along road.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| FHWA MUTCD 11th edition (2023) | spec | public domain (US gov) | — | unverified (site unreachable from here) | sign shapes, sizes, colours, pavement markings, signals, work-zone devices (cones, barricades) | reference | https://mutcd.fhwa.dot.gov/ |
| OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | OSM to 3D: all S3DB roof shapes (+ sawtooth, side-hipped, spindle), bridges, tunnels, railways, power lines/towers, barriers, street furniture, aeroways, masts | port | https://github.com/tordanik/OSM2World |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| Poly Haven models | asset-pack | CC0-1.0 | glTF/blend | licence page reachable 2026-12-17 | scanned/modelled street and garden props (benches, bins, hydrants, lamps, barriers) | source | https://polyhaven.com/models |

### street-shelters — Street shelters
Assets: bus-shelter, market-stall, ticket-booth.
Method: `kit` (+ `generator`). Frame + roof + panels; market stall reuses awning generator.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| 2010 ADA Standards for Accessible Design | spec | public domain (US gov) | — | 2010; page reachable | ramps 1:12, door clear width 32 in, handrails 34–38 in, reach ranges, counters, toilets | reference | https://www.ada.gov/law-and-regs/design-standards/2010-stds/ |
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### street-signs — Street signs
Assets: shop-sign, street-name-sign, flagpole, info-board, street-clock.
Method: `generator`. Plate + post + text from fonts.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| opentype.js | library | MIT | JS | 2.0.2, 2026-12-12 | font glyph outlines to paths: extruded letters, neon tubes, engraved signs | wrap | https://github.com/opentypejs/opentype.js |
| troika-three-text | library | MIT | JS (three.js) | 0.54.0, 2026-11-25 | SDF text for runtime sign faces | wrap | https://github.com/protectwise/troika |
| FHWA MUTCD 11th edition (2023) | spec | public domain (US gov) | — | unverified (site unreachable from here) | sign shapes, sizes, colours, pavement markings, signals, work-zone devices (cones, barricades) | reference | https://mutcd.fhwa.dot.gov/ |
| UK Traffic Signs Manual | spec | OGL v3 (Crown copyright) | — | page reachable 2026-12-17 | UK/European sign families, sizes, mounting, road markings | reference | https://www.gov.uk/government/publications/traffic-signs-manual |

### street-misc — Street misc
Assets: scaffolding, construction-fence.
Method: `generator`. Scaffold grid wrapping a facade bbox; fence panels along path.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| 29 CFR 1926 Subpart L Scaffolds (OSHA) | spec | public domain (US gov) | — | eCFR current, reachable | scaffold platforms, guardrails, planking, tube-and-coupler and frame scaffolds | reference | https://www.ecfr.gov/current/title-29/subtitle-B/chapter-XVII/part-1926/subpart-L |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

## Leisure

### rides — Rides
Assets: coaster-track, coaster-car, ferris-wheel, carousel, drop-tower, swing-ride, bumper-cars, log-flume, pirate-ship-ride, water-slide, haunted-house.
Method: `generator` (+ `rigged`). Coaster/flume tracks swept along splines with twist-free frames; wheels and carousels are radial generators with animation. Hard: supports and banking.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| three.js RollerCoaster.js | library | MIT | JS (three.js) | three r187 (0.187.0, 2026-10-30) | track, lift and support geometry swept along a parametric curve | port | https://github.com/mrdoob/three.js/blob/dev/examples/jsm/misc/RollerCoaster.js |
| Wang, Jüttler, Zheng, Liu. Computation of Rotation Minimizing Frames. ACM TOG 27(1), 2008 | paper | paper (c) ACM | algorithm | 2008 (double reflection method) | twist-free frames for sweeping rails, coaster track, roads, pipes, cables | port | https://doi.org/10.1145/1330511.1330513 |
| OpenRCT2 | library | GPL-3.0 | C++ | v0.5.8; last commit 2026-12-17 | track element vocabulary (flat, slopes, banks, loops, helices) and ride types | reference (GPL; vocabulary only) | https://github.com/OpenRCT2/OpenRCT2 |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### park-facilities — Park facilities
Assets: food-stall, park-entrance, queue-barrier, restroom-block, balloon-stand.
Method: `generator` (+ `kit`). Stalls, gates, queue rails: small frame generators.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| 2010 ADA Standards for Accessible Design | spec | public domain (US gov) | — | 2010; page reachable | ramps 1:12, door clear width 32 in, handrails 34–38 in, reach ranges, counters, toilets | reference | https://www.ada.gov/law-and-regs/design-standards/2010-stds/ |
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |

### playground — Playground
Assets: swing-set, slide, seesaw, climbing-frame, sandbox, spring-rider.
Method: `generator`. Pipe-frame generators sized from CPSC dimensions.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| CPSC Public Playground Safety Handbook (Pub. 325) | spec | public domain (US gov) | — | PDF reachable | swings, slides, seesaws, climbers, spring rockers: dimensions, use zones | reference | https://www.cpsc.gov/s3fs-public/325.pdf |
| Poly Haven models | asset-pack | CC0-1.0 | glTF/blend | licence page reachable 2026-12-17 | scanned/modelled street and garden props (benches, bins, hydrants, lamps, barriers) | source | https://polyhaven.com/models |

### zoo — Zoo
Assets: enclosure-fence, habitat-rock, animal-shelter, viewing-platform, animal-toy.
Method: `generator` (+ `one-off`). Fences and shelters reuse structure generators; habitat rocks come from the environment tree. No dedicated refs.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| OSM tag vocabularies: fence_type, barrier, power tower design, OpenRailwayMap | spec | wiki CC-BY-SA; tags free to use | OSM tags | pages reachable 2026-12-17 | variant lists for fences/walls, pylon designs (donau, barrel, delta...), rail infrastructure, signals | reference | https://wiki.openstreetmap.org/wiki/Key:fence_type |
| Peytavie, Galin, Grosjean, Mérillou. Procedural Generation of Rock Piles using Aperiodic Tiling. CGF 28(7), PG 2009 | paper | paper (c) Wiley | algorithm | 2009 | packed stone volumes: drystone walls, rubble, scree | reference | https://doi.org/10.1111/j.1467-8659.2009.01557.x |

### beach-leisure — Beach leisure
Assets: beach-umbrella, sun-lounger, sandcastle.
Method: `generator` (+ `one-off`). Umbrella/lounger parametric; sandcastle as small CSG generator.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Poly Haven models | asset-pack | CC0-1.0 | glTF/blend | licence page reachable 2026-12-17 | scanned/modelled street and garden props (benches, bins, hydrants, lamps, barriers) | source | https://polyhaven.com/models |

## Level kits

### platformer-kit — Platformer kit
Assets: platform-block, floating-island, slope-block, pillar-block.
Method: `kit` (+ `generator`). Grid blocks with bevel presets; levels from rhythm/reachability generators.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |
| Smith, Whitehead, Mateas, Treanor, March, Cha. Launchpad: A Rhythm-Based Level Generator for 2-D Platformers. IEEE TCIAIG 3(1), 2011 | paper | paper (c) IEEE | algorithm | 2011 | rhythm groups to platform geometry, jump reachability | reference | https://doi.org/10.1109/TCIAIG.2010.2095855 |

### dungeon-kit — Dungeon kit
Assets: dungeon-floor, dungeon-wall, dungeon-arch, portcullis, sarcophagus, cobweb, bone-pile.
Method: `kit` (+ `layout`). Grid wall/floor/arch modules; layouts from BSP, rot.js or WFC; props one-off. Hard: socket rules so any layout meshes cleanly.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| rot.js | library | BSD-3-Clause | JS/TS | 2.2.1, 2024-11-13 | dungeon map generators (Digger, Uniform, Rogue, Cellular, mazes), FOV, pathfinding | wrap | https://github.com/ondras/rot.js |
| RogueBasin: Basic BSP Dungeon generation | spec | wiki (c) contributors | algorithm write-up | page reachable 2026-12-17 | BSP room/corridor layout step by step | reference | https://www.roguebasin.com/index.php/Basic_BSP_Dungeon_generation |
| dungeon-generation (AtTheMatinee) | library | MIT | Python | last commit 2017-05-26 | BSP tree, tunnelling, cellular automata, drunkard walk, messy BSP | port | https://github.com/AtTheMatinee/dungeon-generation |
| WaveFunctionCollapse (mxgmn) | library | MIT | C# | v1.00; last commit 2026-03-21 | overlapping and simple-tiled WFC, tileset XML format | port | https://github.com/mxgmn/WaveFunctionCollapse |
| MarkovJunior | library | MIT | C# | v1.0; last commit 2026-03-19 | rewrite-rule language: dungeons, mazes, 3D voxel buildings | reference | https://github.com/mxgmn/MarkovJunior |
| Dormans. Adventures in Level Design: Generating Missions and Spaces for Action Adventure Games. PCG Workshop 2010 | paper | paper (c) ACM | algorithm | 2010 | mission graph grammar then space grammar (lock-and-key dungeons) | reference | https://doi.org/10.1145/1814256.1814257 |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |

### castle-kit — Castle kit
Assets: curtain-wall, castle-tower, gatehouse, battlement.
Method: `kit`. Curtain wall, towers, gatehouse, crenellation modules on a grid or along a path.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Viollet-le-Duc. Dictionnaire raisonné de l'architecture française du XIe au XVIe siècle (1854–68) | book | public domain | — | full text on fr.wikisource | Romanesque/Gothic churches, castles, walls, towers, timber houses, with section drawings | reference | https://fr.wikisource.org/wiki/Dictionnaire_raisonn%C3%A9_de_l%E2%80%99architecture_fran%C3%A7aise_du_XIe_au_XVIe_si%C3%A8cle |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| Medieval Fantasy City Generator (TownGeneratorOS) | library | GPL-3.0 | Haxe | last commit 2019-04-07 (open-source snapshot; live site newer) | walled medieval towns: Voronoi wards, walls, gates, market, castle | reference (GPL) | https://github.com/watabou/TownGeneratorOS |
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |

### scifi-kit — Scifi kit
Assets: corridor, airlock, catwalk, vent.
Method: `kit`. Corridor/airlock modules with sockets; greeble kit. Dimensions from NASA habitability.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| NASA Human Integration Design Handbook (NASA/SP-2010-3407) | spec | public domain (US gov) | — | page reachable 2026-12-17 | habitat volumes, hatches, corridors, handholds, crew quarters | reference | https://www.nasa.gov/organizations/ochmo/human-integration-design-handbook/ |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |
| DeBroglie | library | MIT | C# | v2.0.0; last commit 2025-12-21 | WFC with constraints (path connectivity, borders, counts), 3D and hex grids | port | https://github.com/BorisTheBrave/DeBroglie |

### cave-kit — Cave kit
Assets: cave-wall, mine-support.
Method: `kit` (+ `simulation`). Noise-carved volumes meshed per tile; supports from timber framing refs.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| HABS/HAER/HALS (Library of Congress) | dataset | public domain (US gov) | measured drawings (TIFF/PDF), photos | unverified (loc.gov 403 from here) | measured drawings of US houses, barns, mills, bridges, lighthouses, water towers, factories, mines | reference | https://www.loc.gov/pictures/collection/hh/ |

### track-kit — Track kit
Assets: track-piece.
Method: `kit` (+ `generator`). Track pieces from a shared cross-section swept along standard arcs/slopes.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| OpenRCT2 | library | GPL-3.0 | C++ | v0.5.8; last commit 2026-12-17 | track element vocabulary (flat, slopes, banks, loops, helices) and ride types | reference (GPL; vocabulary only) | https://github.com/OpenRCT2/OpenRCT2 |
| Wang, Jüttler, Zheng, Liu. Computation of Rotation Minimizing Frames. ACM TOG 27(1), 2008 | paper | paper (c) ACM | algorithm | 2008 (double reflection method) | twist-free frames for sweeping rails, coaster track, roads, pipes, cables | port | https://doi.org/10.1145/1330511.1330513 |

### obstacle-kit — Obstacle kit
Assets: wobble-platform, spinning-disc, falling-tile, fan-blower, slime-pit.
Method: `generator`. Simple parametric solids with animation hooks; no dedicated refs.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### city-tiles — City tiles
Assets: city-block-tile.
Method: `kit` (+ `layout`). Road/lot tiles on a grid; assembled by WFC or the city generator.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| WaveFunctionCollapse (mxgmn) | library | MIT | C# | v1.00; last commit 2026-03-21 | overlapping and simple-tiled WFC, tileset XML format | port | https://github.com/mxgmn/WaveFunctionCollapse |
| wavefunctioncollapse (npm, kchapelier) | library | MIT | JS | 2.1.0, 2021-03-27 (stale) | JS port of mxgmn WFC (overlapping + simple tiled) | wrap | https://github.com/kchapelier/wavefunctioncollapse |
| Sylves | library | MIT | C# | v1.1.0; last commit 2026-11-02 | grid maths for square/hex/irregular/relaxed grids (Townscaper-style deformed quads), cell-to-mesh deformation | port | https://github.com/BorisTheBrave/sylves |
| Stålberg: How Townscaper works (Game Developer, 2021) | paper | article (c) publisher | talk/article | 2021 | irregular relaxed quad grid + WFC-style module matching on grid corners | reference | https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making |
| Infinite city WFC (marian42) | library | MIT | C# (Unity) | v0.2; last commit 2021-03-28 | 3D modular building blocks with WFC, infinite city, module socket authoring | reference | https://github.com/marian42/wavefunctioncollapse |
| Model Synthesis (Merrell 2007, I3D) | library | MIT | C++ | last commit 2024-02-25 | original 3D example-based model synthesis (WFC predecessor) for buildings | reference | https://github.com/merrell42/model-synthesis |
| Karth, Smith. WaveFunctionCollapse is Constraint Solving in the Wild. FDG 2017 | paper | paper (c) ACM | algorithm | 2017 | WFC as constraint solving; backtracking, global constraints | reference | https://doi.org/10.1145/3102071.3110566 |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### voxel-kit — Voxel kit
Assets: voxel-block.
Method: `generator`. Voxel volumes greedy-meshed; structures from rewrite rules.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| greedy-mesher (Lysenko) | library | MIT | JS | last commit 2016-02-12 (stable, small) | greedy meshing of voxel volumes | port | https://github.com/mikolalysenko/greedy-mesher |
| MarkovJunior | library | MIT | C# | v1.0; last commit 2026-03-19 | rewrite-rule language: dungeons, mazes, 3D voxel buildings | reference | https://github.com/mxgmn/MarkovJunior |

### test-chamber-kit — Test chamber kit
Assets: chamber-panel, puzzle-cube, laser-emitter.
Method: `kit`. Panel grid modules + emitter props; no dedicated refs beyond prototype kits.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

## Military

### fortifications — Fortifications
Assets: bunker, trench, sandbags, barbed-wire, tank-trap, checkpoint.
Method: `generator`. Trenches and sandbag walls along paths, bunkers from FM sections.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| US Army FM 5-103 Survivability (1985) | spec | public domain (US gov) | — | 1985 scan on Internet Archive | fighting positions, trenches, bunkers, sandbag walls, revetments, obstacles | reference | https://archive.org/details/fm-5-103-survivability-1985 |
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |

### military-base — Military base
Assets: military-tent, ammo-crate, fuel-drum, camo-net, searchlight.
Method: `one-off` (+ `source`). Small props; tents parametric.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |
| Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | City Kit (Roads/Commercial/Suburban/Industrial), Building Kit, Modular Buildings, Castle Kit, Fantasy Town Kit, Graveyard Kit, Modular Dungeon Kit, Mini Dungeon, Modular Cave Kit, Platformer Kit, Prototype Kit, Space Station Kit, Modular Space Kit, Coaster Kit, Racing Kit, Train Kit, Road Block Kit, Factory Kit, Watercraft Kit, Pirate Kit, Survival Kit, Retro Urban Kit, Furniture Kit, Brick Kit | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| US Army FM 5-103 Survivability (1985) | spec | public domain (US gov) | — | 1985 scan on Internet Archive | fighting positions, trenches, bunkers, sandbag walls, revetments, obstacles | reference | https://archive.org/details/fm-5-103-survivability-1985 |

### static-weapons — Static weapons
Assets: aa-gun, mounted-gun, missile-launcher.
Method: `one-off` (+ `rigged`). Bespoke models with a yaw/pitch pivot rig.

| Ref | Kind | Licence | Runtime/lang | Status | Covers | Use | URL |
|---|---|---|---|---|---|---|---|
| Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | Medieval Village MegaKit, Modular Medieval Buildings, Ultimate Modular Ruins, Modular Sci-Fi MegaKit, Modular Dungeon, Downtown City MegaKit, Modular Streets, Modular Train, Farm Buildings, Ultimate Fantasy RTS, Zombie Apocalypse Kit, Turret Pack, Modular Platformer, Pirate Kit | source | https://quaternius.com |

## New scene-scale assets

Composites not in any tree file. `uses` lists ids from `tree-bld.txt` only (trees, terrain, vehicles and furniture come from the other trees).

- **city-block** — City block — `layout` — refs: three-city-generators, parish-2001, muller-2006, clipper2-js, nacto-usdg, 3dstreet, streetmix. Block polygon from the road network, lot subdivision, setbacks, building per lot by zoning, then sidewalk furniture along curbs. Uses: road-segment, intersection, sidewalk, crosswalk, office-tower, office-low, shop, apartment-block, streetlight, park-bench, fire-hydrant, litter-bin, traffic-signal, bus-shelter. Variants: downtown, european-perimeter-block, suburban-strip, asian-dense.
- **road-network** — Road network / district plan — `layout` — refs: chen-2008, parish-2001, citygen, mapgenerator, procedural-cities, galin-2010, libopendrive. Tensor-field or L-system road growth over terrain, then OpenDRIVE-style geometry for meshing. Uses: road-segment, intersection, highway-ramp, overpass, tunnel-portal, beam-bridge. Variants: grid, organic-medieval, radial, suburban-cul-de-sac.
- **suburban-street** — Suburban street — `layout` — refs: sears-modern-homes, osm-s3db, nacto-usdg, three-city-generators. Lots along a street, one house generator preset per era, garages, fences, mailboxes, bins. Uses: house, garage, picket-fence, hedge, mailbox, wheelie-bin, streetlight, sidewalk, road-segment. Variants: victorian, 1920s-bungalow, 1950s-ranch, modern.
- **village-by-era** — Village by era and culture — `layout` + `generator` — refs: manor-lords, aoe2-arch-sets, aoe4, eglash-1999, towngenerator, viollet-le-duc. Road/footpath graph, plots along frontage, culture building set (houses, temple, well, market) chosen by era; one style sheet per culture. Uses: hut, house, timber-house, longhouse, barn, well, temple, church, market-stall, rail-fence, drystone-wall. Variants: medieval-european, viking, japanese-edo, west-african, maya, roman-vicus, indian.
- **city-by-era** — Town or city by era and culture — `layout` + `generator` — refs: civ-city-styles, anno-1800, haegler-2009, fletcher-1905, ching-global. Same pipeline as the city block, with era/culture building sets and street widths; upgrade tiers swap house presets. Uses: town-hall, church, mosque, temple, market-hall, house, townhouse, colonnade, fountain, road-segment. Variants: ancient-rome, medieval, renaissance, industrial-1800s, modern.
- **medieval-walled-town** — Medieval walled town — `layout` — refs: towngenerator, viollet-le-duc, kenney-3d. Voronoi wards inside a wall ring, gates on main roads, market square, castle and church as anchors. Uses: curtain-wall, castle-tower, gatehouse, timber-house, church, market-stall, well, castle. Variants: small-burg, trading-city, hill-town.
- **castle-compound** — Castle compound — `layout` + `kit` — refs: viollet-le-duc, kenney-3d, quaternius. Wall ring on terrain contour, towers at corners/turns, gatehouse, keep, inner buildings. Uses: castle, curtain-wall, castle-tower, gatehouse, battlement, barracks, stable, well, drawbridge. Variants: motte-and-bailey, concentric, japanese-castle, desert-kasbah.
- **market-square** — Market square — `layout` — refs: towngenerator, kenney-3d, nacto-usdg. Open polygon framed by civic buildings, stalls on a jittered grid, fountain/monument at centre. Uses: market-stall, market-hall, fountain, town-hall, church, street-clock, cafe-table-set, lantern, kiosk. Variants: medieval, souk, asian-night-market, modern-plaza.
- **harbour-front** — Harbour front — `layout` — refs: usace-cem, iso-668, kenney-3d. Quay line along shore, piers and jetties out, harbour buildings behind, cranes and containers for cargo ports. Uses: quay-wall, pier, jetty, pontoon, bollard-mooring, lighthouse, fish-market, harbour-office, boathouse, container-crane, container-stack, breakwater. Variants: fishing-village, container-port, historic-harbour.
- **industrial-estate** — Industrial estate — `layout` — refs: habs-haer, kenney-3d. Large lots on a grid road, sheds, tanks, silos, rail spur, yards. Uses: factory, warehouse, storage-tank, silo, chimney-stack, corrugated-shed, rail-track, container-stack, chain-link. Variants: 19th-century-mill-town, modern-logistics, refinery.
- **farmstead** — Farmstead — `layout` — refs: habs-haer, quaternius. House, barn, silo and sheds around a yard, fields and fences beyond. Uses: house, barn, farm-silo, stable, tractor-shed, greenhouse, rail-fence, well. Variants: american-midwest, european-courtyard, asian-rice-farm.
- **temple-precinct** — Temple precinct — `layout` — refs: teoh-2009, trivedi-1989, muller-2006-puuc, yingzao-fashi, jaanus, liang-sicheng. Axial or walled compound with gates, main hall, secondary halls and courtyards per tradition. Uses: temple, pagoda, shrine, stupa, colonnade, garden-wall. Variants: japanese-shrine, chinese-temple, hindu-temple, maya-plaza, greek-sanctuary.
- **rail-station-yard** — Rail station and yard — `layout` — refs: fra-213, osm-tagging, osm2world. Track layout with switches, platforms, catenary, signals, depot. Uses: station, platform, rail-track, catenary, rail-signal, engine-shed, level-crossing. Variants: country-halt, city-terminus, freight-yard.
- **airfield** — Airfield — `layout` — refs: faa-ac-5300-13, osm2world. Runway(s) by FAA rules, taxiways, apron, terminal, tower, hangars. Uses: runway, control-tower, terminal, hangar, windsock, radar-dish, helipad, jet-bridge. Variants: grass-strip, regional, international.
- **highway-interchange** — Highway interchange — `layout` + `generator` — refs: libopendrive, opendrive-spec, esmini, mutcd. Ramps and overpasses from OpenDRIVE geometry, signs and barriers along. Uses: highway-ramp, overpass, sign-gantry, guard-rail, road-segment, viaduct. Variants: diamond, cloverleaf, stack.
- **theme-park** — Theme park — `layout` — refs: openrct2, three-rollercoaster, kenney-3d. Paths from an entrance plaza to ride plots, queues, stalls, restrooms. Uses: coaster-track, ferris-wheel, carousel, log-flume, food-stall, park-entrance, queue-barrier, restroom-block. Variants: classic, water-park.
- **dungeon-level** — Dungeon level — `layout` + `kit` — refs: dormans-2010, rot-js, roguebasin-bsp, wfc-mxgmn, pcg-book. Mission graph then room/corridor layout (BSP, rot.js, WFC), meshed with the dungeon kit. Uses: dungeon-floor, dungeon-wall, dungeon-arch, portcullis, sarcophagus. Variants: crypt, cave-dungeon, sci-fi-base.
- **house-interior** — House interior (floor plan) — `layout` — refs: infinigen, merrell-2010, lopes-2010, swiss-dwellings, procthor, holodeck, houseganpp, house-diffusion, cubicasa5k. Room program, floor-plan growth/optimisation, doors and windows placed from rooms, then furniture from the props tree. Uses: wall-panel, floor-tile, ceiling-panel, door, window, stairs. Variants: apartment, detached-house, office-floor.
- **field-camp** — Military field camp — `layout` — refs: fm-5-103, quaternius. Perimeter wire and sandbags, tents in rows, checkpoint at entry. Uses: military-tent, sandbags, barbed-wire, checkpoint, watchtower, trench, ammo-crate. Variants: ww1-trench-line, modern-fob.
- **city-park** — City park — `layout` — refs: cpsc-325, ada-2010, poly-haven-models. Path network, lawns and trees from the vegetation tree, furniture along paths, playground and fountain. Uses: park-bench, fountain, statue, gazebo, streetlight, litter-bin, swing-set, slide, drinking-fountain. Variants: formal-garden, neighbourhood-park.
- **wind-farm** — Wind farm and power corridor — `layout` — refs: iea-15mw, osm-tagging. Turbines on ridges with spacing rules, substation, pylon line to the grid. Uses: wind-turbine, substation, pylon, power-pole, solar-array. Variants: onshore, solar-park.

## Eras and cultures

How to keep a set consistent: one **style sheet** per era/culture (module size, storey height, roof shape and pitch, opening proportions, order or bracket system, materials, ornament set), applied by every building generator, so a village or city by era is one parameter. Games organise sets the same way:

- **Age of Empires II DE**: 13 regional architecture sets shared by civilisations (African, Central Asian, Central European, East Asian, Eastern European, Mediterranean, Middle Eastern, Mesoamerican, North European, South American, South Asian, Southeast Asian, Western European); each set restyles every building per age. Cheapest model to copy: region set × age tier. (fan wiki, partly verified)
- **Age of Empires IV**: a full set per civilisation, restyled per age, plus unique landmarks (two choices per age). (unverified)
- **Civilization VI/VII**: regional city styles shared by groups of civs; Civ VII about six regional building styles plus a unique palace per civ. (fan notes, partly verified)
- **Anno 1800**: one set per region (Old World, New World, Arctic, Enbesa); houses upgrade per population tier. (unverified)
- **Manor Lords**: one regional medieval set; variety from burgage plot shape and backyard extensions, not from many models. (unverified)

General index: Ching, Jarzombek, Prakash *A Global History of Architecture* (periods × regions) and Fletcher 1905 (public domain plates); vocabulary: Ching *Visual Dictionary*; dimensions: Neufert, IRC/IBC, ADA.

| Era id | Name | Region | Period | Recognisable by | Refs |
|---|---|---|---|---|---|
| ancient-egyptian | Ancient Egyptian | Nile valley | c. 2700–30 BCE | Massive battered walls, pylons, hypostyle halls, lotus/papyrus capitals, pyramids and obelisks. | fletcher-1905, owen-jones, ching-global |
| mesopotamian | Mesopotamian | Iraq, Iran | c. 3500–539 BCE | Mud-brick ziggurats, buttressed walls with niches, glazed-brick gates. | fletcher-1905, ching-global |
| greek-classical | Greek classical | Greece, Aegean | c. 700–31 BCE | Doric/Ionic/Corinthian orders on stylobates, peripteral temples, theatres in hillsides. | american-vignola, vitruvius, fletcher-1905 |
| roman | Roman | Mediterranean | c. 500 BCE–476 CE | Arches, vaults, domes in concrete, atrium houses, insulae, amphitheatres, colonnaded streets. | vitruvius, haegler-2009, fletcher-1905 |
| byzantine | Byzantine | Eastern Mediterranean, Balkans | 330–1453 | Central domes on pendentives, brick-and-stone banding, mosaics. | fletcher-1905, owen-jones |
| romanesque | Romanesque | Western Europe | c. 1000–1150 | Thick walls, round arches, barrel vaults, small windows, twin towers. | dehio-bezold, viollet-le-duc |
| gothic | Gothic | Western Europe | c. 1140–1500 | Pointed arches, rib vaults, flying buttresses, tracery windows, spires. | viollet-le-duc, dehio-bezold, havemann-2004 |
| medieval-vernacular | Medieval vernacular (timber frame, longhouse) | Northern/Western Europe | c. 800–1600 | Timber framing with jettied upper floors, thatch or tile roofs, longhouses with turf or plank walls. | viollet-le-duc, manor-lords, aoe2-arch-sets |
| renaissance | Renaissance and Palladian | Italy, then Europe | c. 1400–1700 | Revived orders in strict proportion, symmetric facades, porticoes, domes. | palladio-ware, american-vignola |
| baroque | Baroque | Europe, Latin America | c. 1600–1750 | Curved facades, giant orders, domes, sculptural ornament. | fletcher-1905, ching-global |
| islamic | Islamic (Umayyad to Ottoman/Safavid) | Middle East, North Africa, Iberia, Central Asia | c. 650–1800 | Courtyards, iwans, domes, minarets, horseshoe/pointed arches, muqarnas, star-pattern tile and screens. | owen-jones, kaplan-2004, ching-global, aoe4 |
| indian-temple | Indian temple (Nagara, Dravida) | South Asia | c. 600–1300 | Stepped plinths, sanctum under a shikhara or vimana tower built of miniature repeats, gopuram gateways. | manasara, trivedi-1989, ching-global |
| mughal | Mughal and Indo-Islamic | South Asia | 1526–1857 | Bulbous domes, chhatris, red sandstone and marble, charbagh gardens, jali screens. | ching-global, owen-jones, kaplan-2004 |
| chinese-imperial | Chinese imperial | China | 960–1912 (Song to Qing) | Timber halls on platforms, dougong bracket sets, curved hip-and-gable roofs, axial walled courtyards. | yingzao-fashi, teoh-2009, liang-sicheng |
| japanese-traditional | Japanese traditional | Japan | 538–1868 (Asuka to Edo) | Ken grid, raised timber floors, deep eaves, irimoya roofs, torii and shrine styles, tatami module. | jaanus, engel-japanese-house, teoh-2009 |
| southeast-asian | Southeast Asian (Khmer, Burmese, Thai) | Southeast Asia | c. 800–1800 | Temple mountains and prangs, stupas, multi-tiered stilt houses with steep layered roofs. | ching-global, aoe2-arch-sets |
| mesoamerican | Mesoamerican (Maya, Aztec) | Mexico, Central America | c. 250–1521 | Stepped pyramids with temples on top, corbel vaults, Puuc mosaic friezes, plazas and ball courts. | muller-2006-puuc, proskouriakoff, haegler-2009 |
| sahelian | West African Sudano-Sahelian | West Africa | c. 1200–1900 | Mud-brick mosques with toron beams, buttress pinnacles, walled family compounds in fractal clusters. | eglash-1999, ching-global |
| georgian-colonial | Georgian and Colonial | Britain, North America | 1714–1830 | Symmetric brick facades, sash windows in a grid, pedimented doors, hipped roofs. | palladio-ware, american-vignola |
| victorian | Victorian | Britain, North America, colonies | 1837–1901 | Gothic Revival and Italianate cottages, bay windows, decorative bargeboards, porches, mixed materials. | downing-1850, palliser-1878, owen-jones |
| early-20th-american | Early 20th-century American (bungalow, foursquare) | North America | 1900–1940 | Low gabled bungalows with deep porches, square two-storey foursquares, kit-house catalogues. | sears-modern-homes |
| industrial | Industrial | Europe, North America | 1760–1914 | Brick mills with large window grids, iron trusses, sawtooth roofs, chimneys, water towers. | habs-haer, osm2world |
| modernist | Modernist | Global | 1920–1975 | Flat roofs, ribbon windows, pilotis, curtain walls, no ornament. | neufert, ching-vda |
| contemporary | Contemporary | Global | 1975–now | Glass towers, parametric facades, code-driven dimensions. | neufert, irc-ibc, three-city-generators |

Gaps: Nordic/Viking, Andean (Inca), Persian, Korean, Ottoman and Russian vernacular have no open measured-drawing source checked here; Japanese and Chinese sources in English are in copyright (use JAANUS terms and Teoh 2009 parameters). Fantasy and sci-fi sets have no specs: define their style sheets ourselves on top of real eras.

## All references

| Id | Ref | Kind | Licence | Runtime/lang | Status | Use | URL |
|---|---|---|---|---|---|---|---|
| three-city-generators | three.js city generators (CityGenerator, SkyscraperGenerator, Sidewalk/Streetlight/Trafficlight/Trashcan/Bench/Hydrant/StreetTree) | library | MIT | JS (three.js, WebGPU/TSL materials) | three r187 (0.187.0, 2026-10-30); in examples/jsm/generators since r186 | port | https://github.com/mrdoob/three.js/tree/dev/examples/jsm/generators |
| three-rollercoaster | three.js RollerCoaster.js | library | MIT | JS (three.js) | three r187 (0.187.0, 2026-10-30) | port | https://github.com/mrdoob/three.js/blob/dev/examples/jsm/misc/RollerCoaster.js |
| three-convex-breaker | three.js ConvexObjectBreaker | library | MIT | JS (three.js) | three r187 (0.187.0, 2026-10-30) | port | https://github.com/mrdoob/three.js/blob/dev/examples/jsm/misc/ConvexObjectBreaker.js |
| osm2world | OSM2World | library | MIT | Java | no release tags; last commit 2026-11-17 | port | https://github.com/tordanik/OSM2World |
| streets-gl | Streets GL | library | MIT | TypeScript (WebGL2) | v1.0.0; last commit 2025-08-21 | port | https://github.com/StrandedKitty/streets-gl |
| straight-skeleton | straight-skeleton (npm) | library | MIT wrapper; bundles CGAL Straight_skeleton_2 (GPL-3.0+) as Wasm: GPL if bundled | TypeScript + Wasm | 3.0.0, 2026-03-24 | wrap (offline scripts only; do not bundle at runtime) | https://github.com/StrandedKitty/straight-skeleton |
| str8 | @matthewjacobson/str8 | library | MIT wrapper; CGAL 6.1 Straight_skeleton_2 inside (GPL-3.0+) | JS + Wasm (browser, Node) | 0.5.0, 2026-06-22 | wrap (offline only; GPL core) | https://github.com/matthewjacobson/str8 |
| campskeleton | campskeleton (Tom Kelly) | library | Apache-2.0 | Java | tag 0.0.1; last commit 2023-10-03 | port | https://github.com/twak/campskeleton |
| cgajs | cgajs | library | Apache-2.0 | JS (three.js, PegJS) | no releases; last commit 2017-04-03 (stale) | reference | https://github.com/gromgull/cgajs |
| cga-reference | Esri CityEngine CGA Shape Grammar reference | spec | docs (c) Esri; cityengine-sdk repo Apache-2.0, PRT binaries under Esri terms | CGA language | SDK tag 3.5.12540; last commit 2026-11-11 | reference | https://esri.github.io/cityengine-sdk/html/cgaref/cgareference/cgaindex.html |
| building-tools | building_tools (Blender add-on) | library | MIT | Python (Blender bmesh) | v1.0.13; last commit 2025-05-16 | port | https://github.com/ranjian0/building_tools |
| buildify | Buildify (Pavel Oliva) | tool | custom: free incl. commercial use, may not sell the graph or derivatives; redistribution not granted | Blender geometry nodes | 1.0 (2022, Blender 3.2) | reference (test graph for our GN evaluator; do not ship) | https://paveloliva.gumroad.com/l/buildify |
| citygen | citygen (Parish & Müller roads) | library | MIT | JS | no releases; last commit 2026-03-17 | port | https://github.com/t-mw/citygen |
| mapgenerator | MapGenerator (probabletrain) | library | GPL-3.0 | TypeScript | no releases; last commit 2022-01-14 | reference (GPL) | https://github.com/probabletrain/MapGenerator |
| procedural-cities | procedural-cities (phiresky) | library | AGPL-3.0 | TypeScript | last commit 2020-11-12 | avoid (AGPL) | https://github.com/phiresky/procedural-cities |
| towngenerator | Medieval Fantasy City Generator (TownGeneratorOS) | library | GPL-3.0 | Haxe | last commit 2019-04-07 (open-source snapshot; live site newer) | reference (GPL) | https://github.com/watabou/TownGeneratorOS |
| libopendrive | libOpenDRIVE | library | Apache-2.0 | C++ (Wasm viewer odrviewer.io) | 0.5.0; last commit 2025-12-31 | wrap | https://github.com/pageldev/libOpenDRIVE |
| opendrive-spec | ASAM OpenDRIVE | spec | ASAM licence (free download; version not checked) | XML schema | page reachable 2026-12-17; version unverified | reference | https://www.asam.net/standards/detail/opendrive/ |
| esmini | esmini | library | MPL-2.0 | C++ | v3.12.2; last commit 2026-12-08 | reference | https://github.com/esmini/esmini |
| carla | CARLA simulator assets | asset-pack | code MIT; assets CC-BY (attribution) | Unreal Engine | last commit 2026-12-16 | source (CC-BY, credit) | https://github.com/carla-simulator/carla |
| 3dstreet | 3DStreet | tool | AGPL-3.0 | JS (A-Frame) | last commit 2026-12-14 | reference (AGPL) | https://github.com/3DStreet/3dstreet |
| streetmix | Streetmix | tool | AGPL-3.0 | JS | last commit 2026-12-11 | reference (AGPL) | https://github.com/streetmix/streetmix |
| clipper2-js | clipper2-js | library | BSL-1.0 | TypeScript | 1.2.4, 2024-01-01 | wrap | https://github.com/IRobot1/clipper2-ts |
| earcut | earcut | library | ISC | JS | 3.2.5, 2026-12-15 | wrap | https://github.com/mapbox/earcut |
| wfc-mxgmn | WaveFunctionCollapse (mxgmn) | library | MIT | C# | v1.00; last commit 2026-03-21 | port | https://github.com/mxgmn/WaveFunctionCollapse |
| wfc-js | wavefunctioncollapse (npm, kchapelier) | library | MIT | JS | 2.1.0, 2021-03-27 (stale) | wrap | https://github.com/kchapelier/wavefunctioncollapse |
| debroglie | DeBroglie | library | MIT | C# | v2.0.0; last commit 2025-12-21 | port | https://github.com/BorisTheBrave/DeBroglie |
| sylves | Sylves | library | MIT | C# | v1.1.0; last commit 2026-11-02 | port | https://github.com/BorisTheBrave/sylves |
| marian42-wfc | Infinite city WFC (marian42) | library | MIT | C# (Unity) | v0.2; last commit 2021-03-28 | reference | https://github.com/marian42/wavefunctioncollapse |
| markovjunior | MarkovJunior | library | MIT | C# | v1.0; last commit 2026-03-19 | reference | https://github.com/mxgmn/MarkovJunior |
| model-synthesis | Model Synthesis (Merrell 2007, I3D) | library | MIT | C++ | last commit 2024-02-25 | reference | https://github.com/merrell42/model-synthesis |
| rot-js | rot.js | library | BSD-3-Clause | JS/TS | 2.2.1, 2024-11-13 | wrap | https://github.com/ondras/rot.js |
| dungeon-generation-py | dungeon-generation (AtTheMatinee) | library | MIT | Python | last commit 2017-05-26 | port | https://github.com/AtTheMatinee/dungeon-generation |
| roguebasin-bsp | RogueBasin: Basic BSP Dungeon generation | spec | wiki (c) contributors | algorithm write-up | page reachable 2026-12-17 | reference | https://www.roguebasin.com/index.php/Basic_BSP_Dungeon_generation |
| greedy-mesher | greedy-mesher (Lysenko) | library | MIT | JS | last commit 2016-02-12 (stable, small) | port | https://github.com/mikolalysenko/greedy-mesher |
| infinigen | Infinigen + Infinigen Indoors (Raistrick et al., CVPR 2024) | library | BSD-3-Clause | Python (Blender) | v2.0.0a1; last commit 2026-12-09 | port | https://github.com/princeton-vl/infinigen |
| procthor | ProcTHOR (Deitke et al., NeurIPS 2022) | library | Apache-2.0 | Python | 0.0.1.dev2; last commit 2022-12-14 | reference | https://github.com/allenai/procthor |
| holodeck | Holodeck (Yang et al., CVPR 2024) | library | Apache-2.0 | Python (LLM-driven) | last commit 2024-08-26 | reference | https://github.com/allenai/Holodeck |
| houseganpp | House-GAN++ | library | GPL-3.0 | Python (PyTorch) | last commit 2021-11-18 | avoid (GPL, trained on RPLAN) | https://github.com/ennauata/houseganpp |
| house-diffusion | HouseDiffusion | library | non-commercial (code and weights) | Python (PyTorch) | last commit 2026-03-21 | avoid (non-commercial) | https://github.com/aminshabani/house_diffusion |
| swiss-dwellings | Swiss Dwellings v3.0.0 | dataset | CC-BY-4.0 | CSV/GeoJSON | v3.0.0, 2022-09-20 (Zenodo) | reference (statistics and validation for plan generators) | https://zenodo.org/records/7788422 |
| cubicasa5k | CubiCasa5K | dataset | CC-BY-NC-4.0 | SVG + images | last commit 2019-05-24 | avoid (non-commercial) | https://github.com/CubiCasa/CubiCasa5k |
| openrct2 | OpenRCT2 | library | GPL-3.0 | C++ | v0.5.8; last commit 2026-12-17 | reference (GPL; vocabulary only) | https://github.com/OpenRCT2/OpenRCT2 |
| opentype-js | opentype.js | library | MIT | JS | 2.0.2, 2026-12-12 | wrap | https://github.com/opentypejs/opentype.js |
| troika-three-text | troika-three-text | library | MIT | JS (three.js) | 0.54.0, 2026-11-25 | wrap | https://github.com/protectwise/troika |
| iea-15mw | IEA 15 MW reference wind turbine | dataset | Apache-2.0 | YAML/CSV (windIO) | v1.1.18; last commit 2026-10-21 | port | https://github.com/IEAWindTask37/IEA-15-240-RWT |
| kenney-3d | Kenney 3D kits | asset-pack | CC0-1.0 | GLB/FBX/OBJ | packs listed on kenney.nl 2026-12-17 | source (and grid/socket reference for our kits) | https://kenney.nl/assets/category:3D |
| quaternius | Quaternius packs | asset-pack | CC0-1.0 (free packs; check each pack page) | GLB/FBX/OBJ | site reachable 2026-12-17 | source | https://quaternius.com |
| poly-haven-models | Poly Haven models | asset-pack | CC0-1.0 | glTF/blend | licence page reachable 2026-12-17 | source | https://polyhaven.com/models |
| smithsonian-3d | Smithsonian Open Access 3D | dataset | CC0-1.0 (items marked CC0) | glTF/OBJ | unverified (site 403 from here) | source | https://3d.si.edu/ |
| muller-2006 | Müller, Wonka, Haegler, Ulmer, Van Gool. Procedural Modeling of Buildings. ACM TOG 25(3), SIGGRAPH 2006 | paper | paper (c) ACM | algorithm | 2006; no open code (CityEngine is commercial; cgajs partial) | port | https://doi.org/10.1145/1141911.1141931 |
| wonka-2003 | Wonka, Wimmer, Sillion, Ribarsky. Instant Architecture. ACM TOG 22(3), SIGGRAPH 2003 | paper | paper (c) ACM | algorithm | 2003; no open code | port | https://doi.org/10.1145/882262.882324 |
| schwarz-2015 | Schwarz, Müller. Advanced Procedural Modeling of Architecture. ACM TOG 34(4), SIGGRAPH 2015 | paper | paper (c) ACM | algorithm | 2015; no open code | reference | https://doi.org/10.1145/2766956 |
| kelly-2011 | Kelly, Wonka. Interactive Architectural Modeling with Procedural Extrusions. ACM TOG 30(2), 2011 | paper | paper (c) ACM | algorithm | 2011; code: campskeleton (Apache-2.0) | port | https://doi.org/10.1145/1944846.1944854 |
| parish-2001 | Parish, Müller. Procedural Modeling of Cities. SIGGRAPH 2001 | paper | paper (c) ACM | algorithm | 2001; open impl: citygen (MIT) | port | https://doi.org/10.1145/383259.383292 |
| chen-2008 | Chen, Esch, Wonka, Müller, Zhang. Interactive Procedural Street Modeling. ACM TOG 27(3), SIGGRAPH 2008 | paper | paper (c) ACM | algorithm | 2008; open impl: MapGenerator (GPL) | port | https://doi.org/10.1145/1360612.1360702 |
| galin-2010 | Galin, Peytavie, Maréchal, Guérin. Procedural Generation of Roads. CGF 29(2), Eurographics 2010 | paper | paper (c) Wiley | algorithm | 2010; no open code | port | https://doi.org/10.1111/j.1467-8659.2009.01612.x |
| merrell-2010 | Merrell, Schkufza, Koltun. Computer-Generated Residential Building Layouts. ACM TOG 29(6), SIGGRAPH Asia 2010 | paper | paper (c) ACM | algorithm | 2010; no open code | port | https://doi.org/10.1145/1882261.1866203 |
| lopes-2010 | Lopes, Tutenel, Smelik, de Kraker, Bidarra. A Constrained Growth Method for Procedural Floor Plan Generation. GAME-ON 2010 | paper | paper | algorithm | 2010; no open code | port | https://graphics.tudelft.nl/Publications-new/2010/LTSDB10a/ |
| karth-2017 | Karth, Smith. WaveFunctionCollapse is Constraint Solving in the Wild. FDG 2017 | paper | paper (c) ACM | algorithm | 2017 | reference | https://doi.org/10.1145/3102071.3110566 |
| stalberg-townscaper | Stålberg: How Townscaper works (Game Developer, 2021) | paper | article (c) publisher | talk/article | 2021 | reference | https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making |
| dormans-2010 | Dormans. Adventures in Level Design: Generating Missions and Spaces for Action Adventure Games. PCG Workshop 2010 | paper | paper (c) ACM | algorithm | 2010 | reference | https://doi.org/10.1145/1814256.1814257 |
| smith-2011-launchpad | Smith, Whitehead, Mateas, Treanor, March, Cha. Launchpad: A Rhythm-Based Level Generator for 2-D Platformers. IEEE TCIAIG 3(1), 2011 | paper | paper (c) IEEE | algorithm | 2011 | reference | https://doi.org/10.1109/TCIAIG.2010.2095855 |
| pcg-book | Shaker, Togelius, Nelson. Procedural Content Generation in Games. Springer 2016 | book | free online draft (c) authors | — | 2016; site reachable | reference | https://www.pcgbook.com/ |
| wang-2008-rmf | Wang, Jüttler, Zheng, Liu. Computation of Rotation Minimizing Frames. ACM TOG 27(1), 2008 | paper | paper (c) ACM | algorithm | 2008 (double reflection method) | port | https://doi.org/10.1145/1330511.1330513 |
| peytavie-2009 | Peytavie, Galin, Grosjean, Mérillou. Procedural Generation of Rock Piles using Aperiodic Tiling. CGF 28(7), PG 2009 | paper | paper (c) Wiley | algorithm | 2009 | reference | https://doi.org/10.1111/j.1467-8659.2009.01557.x |
| teoh-2009 | Teoh. Generalized Descriptions for the Procedural Modeling of Ancient East Asian Buildings. CAe 2009 (Eurographics) | paper | paper (c) Eurographics | algorithm | 2009; no open code | port | https://diglib.eg.org/items/7eaa54ec-b2b4-49b7-b117-3f662e977914 |
| muller-2006-puuc | Müller, Vereenooghe, Wonka, Paap, Van Gool. Procedural 3D Reconstruction of Puuc Buildings in Xkipché. VAST 2006 | paper | paper (c) Eurographics; PDF on author site | algorithm | 2006 | reference | https://peterwonka.net/Publications/pdfs/2006.VAST.Mueller.Xkipche.pdf |
| haegler-2009 | Haegler, Müller, Van Gool. Procedural Modeling for Digital Cultural Heritage. EURASIP JIVP 2009 | paper | open access | algorithm | 2009 | reference | https://jivp-eurasipjournals.springeropen.com/articles/10.1155/2009/852392 |
| havemann-2004 | Havemann, Fellner. Generative Parametric Design of Gothic Window Tracery. Shape Modeling International (SMI) 2004 | paper | paper | algorithm | 2004; no open code | port | https://doi.org/10.1109/SMI.2004.1314525 |
| kaplan-2004 | Kaplan, Salesin. Islamic Star Patterns in Absolute Geometry. ACM TOG 23(2), 2004 | paper | paper (c) ACM | algorithm | 2004 | port | https://doi.org/10.1145/990002.990003 |
| trivedi-1989 | Trivedi. Hindu Temples: Models of a Fractal Universe. The Visual Computer 5(4), 1989 | paper | paper (c) Springer | algorithm | 1989 | reference | https://doi.org/10.1007/BF02153753 |
| neufert | Neufert. Architects' Data, 5th ed. Wiley-Blackwell 2019 | book | in copyright | — | 5th ed. 2019 (unverified); 3rd ed. 2000 lending copy on Internet Archive | reference | https://archive.org/details/architectsdata0003neuf |
| irc-ibc | ICC International Residential Code / International Building Code 2024 | spec | in copyright; free read-only online | — | 2024 editions; site 403 from here (unverified) | reference | https://codes.iccsafe.org/content/IRC2024P1 |
| ada-2010 | 2010 ADA Standards for Accessible Design | spec | public domain (US gov) | — | 2010; page reachable | reference | https://www.ada.gov/law-and-regs/design-standards/2010-stds/ |
| ching-vda | Ching. A Visual Dictionary of Architecture, 2nd ed. Wiley 2011 | book | in copyright | — | 2nd ed. 2011/2012 | reference | https://www.wiley-vch.de/en/areas-interest/engineering/a-visual-dictionary-of-architecture-978-0-470-64885-8 |
| ching-global | Ching, Jarzombek, Prakash. A Global History of Architecture, 3rd ed. Wiley 2017 | book | in copyright | — | 3rd ed. 2017 | reference | https://search.worldcat.org/title/A-global-history-of-architecture/oclc/953222244 |
| fletcher-1905 | Fletcher & Fletcher. A History of Architecture on the Comparative Method, 5th ed. 1905 (21st ed. 2019: Sir Banister Fletcher's Global History of Architecture) | book | public domain (1905 ed.) | — | 1905 scan on Internet Archive | reference | https://archive.org/details/cu31924014452225 |
| vitruvius | Vitruvius. The Ten Books on Architecture (Morgan trans. 1914) | book | public domain | — | Project Gutenberg #20239 | reference | https://www.gutenberg.org/ebooks/20239 |
| palladio-ware | Palladio. The Four Books of Architecture (Ware trans. 1738) | book | public domain | — | 1738 scan on Internet Archive | reference | https://archive.org/details/gri_33125011569684 |
| american-vignola | Ware. The American Vignola (1904) | book | public domain | — | 1904 scan on Internet Archive | port | https://archive.org/details/cu31924016228565 |
| viollet-le-duc | Viollet-le-Duc. Dictionnaire raisonné de l'architecture française du XIe au XVIe siècle (1854–68) | book | public domain | — | full text on fr.wikisource | reference | https://fr.wikisource.org/wiki/Dictionnaire_raisonn%C3%A9_de_l%E2%80%99architecture_fran%C3%A7aise_du_XIe_au_XVIe_si%C3%A8cle |
| dehio-bezold | Dehio, von Bezold. Die kirchliche Baukunst des Abendlandes (1884–1901) | book | public domain | — | scans on Internet Archive | reference | https://archive.org/details/diekirchlicheba00bezogoog |
| owen-jones | Jones. The Grammar of Ornament (1856) | book | public domain | — | 1856 scan on Internet Archive | reference | https://archive.org/details/gri_33125008700086 |
| downing-1850 | Downing. The Architecture of Country Houses (1850) | book | public domain | — | 1850 scan on Internet Archive | reference | https://archive.org/details/mma_the_architecture_of_country_houses_348831 |
| palliser-1878 | Palliser's American Cottage Homes (1878) | book | public domain | — | 1878 scan on Internet Archive | reference | https://archive.org/details/palliser.cottagehomes.1878 |
| sears-modern-homes | Sears, Roebuck: Modern Homes / Honor Bilt catalogues (1908–1940) | book | public domain for pre-1931 issues (US) | — | 1922 issue on Internet Archive | reference | https://archive.org/details/honorbiltmodernh00sear_1 |
| habs-haer | HABS/HAER/HALS (Library of Congress) | dataset | public domain (US gov) | measured drawings (TIFF/PDF), photos | unverified (loc.gov 403 from here) | reference | https://www.loc.gov/pictures/collection/hh/ |
| yingzao-fashi | Li Jie. Yingzao Fashi (1103) | book | public domain (original); modern annotated editions in copyright | — | unverified (no scan opened) | reference | https://en.wikipedia.org/wiki/Yingzao_Fashi |
| liang-sicheng | Liang Sicheng. A Pictorial History of Chinese Architecture. MIT Press 1984 | book | in copyright | — | unverified | reference | https://search.worldcat.org/search?q=pictorial+history+of+chinese+architecture |
| jaanus | JAANUS: Japanese Architecture and Art Net Users System | dataset | (c) site, free to read | online dictionary | site reachable 2026-12-17 | reference | https://www.aisf.or.jp/~jaanus/ |
| engel-japanese-house | Engel. Measure and Construction of the Japanese House. Tuttle 1985 (and The Japanese House, 1964) | book | in copyright (lending copy) | — | 1985 printing on Internet Archive (borrow) | reference | https://archive.org/details/measureconstruct0000enge |
| manasara | Acharya. Architecture of Mānasāra (1933–34; Mānasāra series) | book | copyright status unclear (DLI scan) | — | scans on Internet Archive (DLI) | reference | https://archive.org/details/in.ernet.dli.2015.31242 |
| proskouriakoff | Proskouriakoff. An Album of Maya Architecture (1946) | book | in copyright (lending copy) | — | 1963 printing on Internet Archive (borrow) | reference | https://archive.org/details/albumofmayaarchi0000pros |
| eglash-1999 | Eglash. African Fractals: Modern Computing and Indigenous Design. Rutgers UP 1999 | book | in copyright | — | 1999 (unverified page) | reference | https://search.worldcat.org/search?q=african+fractals+eglash |
| osm-s3db | OSM Simple 3D Buildings (+ roof:shape) | spec | wiki CC-BY-SA; tags free to use | OSM tags | page reachable 2026-12-17 | reference (adopt as our roof/massing parameter names) | https://wiki.openstreetmap.org/wiki/Simple_3D_Buildings |
| osm-tagging | OSM tag vocabularies: fence_type, barrier, power tower design, OpenRailwayMap | spec | wiki CC-BY-SA; tags free to use | OSM tags | pages reachable 2026-12-17 | reference | https://wiki.openstreetmap.org/wiki/Key:fence_type |
| mutcd | FHWA MUTCD 11th edition (2023) | spec | public domain (US gov) | — | unverified (site unreachable from here) | reference | https://mutcd.fhwa.dot.gov/ |
| uk-tsm | UK Traffic Signs Manual | spec | OGL v3 (Crown copyright) | — | page reachable 2026-12-17 | reference | https://www.gov.uk/government/publications/traffic-signs-manual |
| nacto-usdg | NACTO Urban Street Design Guide | book | in copyright; free to read online | — | unverified (403 from here) | reference | https://nacto.org/publication/urban-street-design-guide/ |
| fra-213 | 49 CFR Part 213 Track Safety Standards (FRA) | spec | public domain (US gov) | — | eCFR current, reachable | reference | https://www.ecfr.gov/current/title-49/subtitle-B/chapter-II/part-213 |
| fhwa-bridge | FHWA Bridge Inspector's Reference Manual | spec | public domain (US gov) | — | unverified (site unreachable from here) | reference | https://www.fhwa.dot.gov/bridge/inspection/ |
| rus-1728f-804 | USDA RUS Bulletin 1728F-804: distribution line construction drawings | spec | public domain (US gov) | — | unverified (403 from here) | reference | https://www.rd.usda.gov/files/UEP_Bulletin_1728F-804.pdf |
| usbr-small-dams | USBR Design of Small Dams, 3rd ed. (1987) | book | public domain (US gov) | — | unverified (site unreachable) | reference | https://www.usbr.gov/tsc/techreferences/mands/mands-pdfs/SmallDams.pdf |
| usace-locks | USACE EM 1110-2-2602 Planning and Design of Navigation Locks (1995) | spec | public domain (US gov) | — | unverified (403 from here) | reference | https://www.publications.usace.army.mil/Portals/76/Publications/EngineerManuals/EM_1110-2-2602.pdf |
| usace-cem | USACE Coastal Engineering Manual, Part VI Coastal Structure Design | spec | public domain (US gov) | — | 1997 DTIC scan on Internet Archive | reference | https://archive.org/details/DTIC_ADA327738 |
| iso-668 | ISO 668 Series 1 freight containers: classification and dimensions | spec | paywalled (dimensions widely published) | — | ISO 668:2020; unverified (403) | reference | https://www.iso.org/standard/76912.html |
| faa-ac-5300-13 | FAA AC 150/5300-13B Airport Design | spec | public domain (US gov) | — | current AC page reachable | reference | https://www.faa.gov/airports/resources/advisory_circulars/index.cfm/go/document.current/documentNumber/150_5300-13 |
| osha-1926-l | 29 CFR 1926 Subpart L Scaffolds (OSHA) | spec | public domain (US gov) | — | eCFR current, reachable | reference | https://www.ecfr.gov/current/title-29/subtitle-B/chapter-XVII/part-1926/subpart-L |
| cpsc-325 | CPSC Public Playground Safety Handbook (Pub. 325) | spec | public domain (US gov) | — | PDF reachable | reference | https://www.cpsc.gov/s3fs-public/325.pdf |
| nasa-hidh | NASA Human Integration Design Handbook (NASA/SP-2010-3407) | spec | public domain (US gov) | — | page reachable 2026-12-17 | reference | https://www.nasa.gov/organizations/ochmo/human-integration-design-handbook/ |
| fm-5-103 | US Army FM 5-103 Survivability (1985) | spec | public domain (US gov) | — | 1985 scan on Internet Archive | reference | https://archive.org/details/fm-5-103-survivability-1985 |
| aoe2-arch-sets | Age of Empires II DE architecture sets | spec | game (c) Microsoft; fan wiki | — | fan wiki 403 from here; set list from search snippets (partly verified) | reference | https://ageofempires.fandom.com/wiki/Architecture_set_(Age_of_Empires_II) |
| aoe4 | Age of Empires IV civilisations | spec | game (c) Microsoft | — | unverified | reference | https://www.ageofempires.com/games/age-of-empires-iv/ |
| civ-city-styles | Civilization VI/VII city styles (CivFanatics notes) | spec | game (c) Firaxis; fan notes | — | fan forum, partly verified | reference | https://forums.civfanatics.com/threads/architecture.639601 |
| anno-1800 | Anno 1800 residence tiers and regions | spec | game (c) Ubisoft | — | unverified | reference | https://www.ubisoft.com/en-us/game/anno/1800 |
| manor-lords | Manor Lords burgage plots | spec | game (c) Slavic Magic | — | unverified | reference | https://store.steampowered.com/app/1363080/Manor_Lords/ |
